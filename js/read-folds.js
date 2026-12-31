// 문서 읽어주기의 접기·탭 (2026-12-31 사용자 요청): 읽을 차례가 되면 접힌 곳을 연다.
// 문서 속 스크립트는 실행하지 않으므로, 스크립트로 여닫는 접기·탭은 문서의 표시(탭·aria·class)를 보고 바깥에서 숨김을 푼다.
// 여는 기준은 좁다: 여닫는 조작과 짝이 확인되는 덩어리만. 화면 읽기 전용·인쇄용·창(대화상자)·그냥 숨긴 글자는 열지 않는다

const OPEN_ATTR = 'data-jb-open';
export const FOLD_STYLE = `
[${OPEN_ATTR}] { visibility: visible !important; opacity: 1 !important; content-visibility: visible !important; }
[${OPEN_ATTR}~="display"] { display: revert !important; }
[${OPEN_ATTR}~="grow"] { height: auto !important; max-height: none !important; grid-template-rows: none !important; }
html, body { overflow-anchor: none !important; }`;

const PANEL_CLASS = /^(pane|tab[-_]?(pane|panel|content)|tabpanel|accordion[-_](body|content|panel|collapse)|collapse|collapsible([-_](body|content))?)$/i;
const NOT_CLASS = /(^|[-_\s])(sr[-_]?only|visually[-_]?hidden|screen[-_]?reader|print)([-_\s]|$)/i;
const NOT_INSIDE = 'dialog, [popover], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="tooltip"], [role="alert"], [role="status"]';
const NOT_TAG = /^(THEAD|NAV|TEMPLATE|SCRIPT|STYLE|SELECT|DIALOG|HEAD)$/;
const MORE = /(더\s?보기|펼치|펴기|접기|접고|자세히)/;
const TOGGLES = 'button, [role="button"], [role="tab"], a[href^="#"], [aria-controls], [aria-expanded], [data-target], [data-bs-target], [onclick]';

export function ensureFoldStyle(doc) {
  if (doc.getElementById('jb-fold-style')) return;
  const tag = doc.createElement('style');
  tag.id = 'jb-fold-style';
  tag.textContent = FOLD_STYLE;
  (doc.head ?? doc.documentElement).appendChild(tag);
}

const isTab = (el) => el.getAttribute('role') === 'tab' || Boolean(el.closest('[role="tablist"], nav'));

function allowed(el) {
  if (!el || NOT_TAG.test(el.tagName.toUpperCase()) || el === el.ownerDocument.body) return false;
  if (el.closest(NOT_INSIDE) || NOT_CLASS.test(el.getAttribute('class') ?? '')) return false;
  return el.ownerDocument.defaultView.getComputedStyle(el).position !== 'fixed';
}

// 조작 요소 하나가 여닫는 덩어리들
export function targetsOf(control) {
  const doc = control.ownerDocument;
  if (control.hasAttribute('aria-haspopup')) return [];
  const found = new Set();
  const byId = (id) => { const el = id && doc.getElementById(id); if (el) found.add(el); };
  for (const id of (control.getAttribute('aria-controls') ?? '').split(/\s+/)) byId(id);
  const selector = control.getAttribute('data-bs-target') ?? control.getAttribute('data-target');
  if (selector?.startsWith('#') || selector?.startsWith('.')) {
    try { doc.querySelectorAll(selector).forEach((el) => found.add(el)); } catch { /* 선택자가 아닌 값 */ }
  }
  const href = control.getAttribute('href') ?? '';
  const toggle = control.getAttribute('data-bs-toggle') ?? control.getAttribute('data-toggle');
  if (href.startsWith('#') && href.length > 1 && (isTab(control) || toggle || control.hasAttribute('aria-expanded'))) {
    try { byId(decodeURIComponent(href.slice(1))); } catch { byId(href.slice(1)); }
  }
  // 탭 단추의 data-* 값과 끝이 같은 id (예: data-v="games" → id="v-games")
  if (!found.size && (control.getAttribute('role') === 'tab' || control.closest('[role="tablist"]'))) {
    for (const { name, value } of control.attributes) {
      if (!name.startsWith('data-') || !/^[\w-]+$/.test(value)) continue;
      doc.querySelectorAll(`[id="${value}"], [id$="-${value}"], [id$="_${value}"]`).forEach((el) => found.add(el));
    }
  }
  return [...found].filter((el) => !el.contains(control) && allowed(el));
}

// "더 보기" 같은 단추 바로 뒤의 덩어리
function followsToggle(el) {
  let prev = el.previousElementSibling;
  if (!prev) return false;
  if (/^H[1-6]$/.test(prev.tagName)) prev = prev.querySelector('button, [role="button"]') ?? prev;
  if (!prev.matches('button, [role="button"], a[href="#"], [aria-expanded], [onclick]') || prev.hasAttribute('aria-haspopup')) return false;
  return prev.hasAttribute('aria-expanded') || MORE.test(prev.textContent);
}

// 문서에서 여닫는 덩어리를 모두 찾는다 (지금 열려 있는 것도 들어갈 수 있다)
export function findPanels(doc) {
  const panels = new Set();
  const body = doc?.body;
  if (!body) return panels;
  for (const control of body.querySelectorAll(TOGGLES)) for (const el of targetsOf(control)) panels.add(el);
  for (const el of body.querySelectorAll('[role="tabpanel"], [class]')) {
    const tabpanel = el.getAttribute('role') === 'tabpanel';
    if ((tabpanel || [...el.classList].some((c) => PANEL_CLASS.test(c))) && allowed(el)) panels.add(el);
  }
  const view = doc.defaultView;
  for (const el of body.querySelectorAll('button ~ *, [role="button"] ~ *, [aria-expanded] ~ *, [onclick] ~ *, h1 + *, h2 + *, h3 + *, h4 + *, h5 + *, h6 + *')) {
    if (panels.has(el) || !followsToggle(el) || !allowed(el)) continue;
    if ((el.hidden || view.getComputedStyle(el).display === 'none') && el.textContent.trim().length >= 10) panels.add(el);
  }
  return panels;
}

const isShut = (el) => {
  const view = el.ownerDocument.defaultView;
  return el.hidden || view.getComputedStyle(el).display === 'none' || view.getComputedStyle(el).visibility === 'hidden';
};

// 높이를 0으로 접어 둔 덩어리
function collapsed(el) {
  const s = el.ownerDocument.defaultView.getComputedStyle(el);
  if (/^(inline|contents)/.test(s.display)) return false;
  if (s.maxHeight === '0px') return true;
  return el.clientHeight === 0 && el.scrollHeight > 0 && el.getClientRects().length > 0;
}

// 덩어리를 연다. 돌려준 함수는 처음 모양으로 되돌린다
export function openPanel(el) {
  const hidden = el.getAttribute('hidden');
  const before = el.getAttribute(OPEN_ATTR);
  if (hidden !== null) el.removeAttribute('hidden');
  const tokens = [];
  if (el.ownerDocument.defaultView.getComputedStyle(el).display === 'none') tokens.push('display', 'grow');
  else if (collapsed(el)) tokens.push('grow');
  el.setAttribute(OPEN_ATTR, tokens.join(' '));
  return () => {
    if (hidden !== null) el.setAttribute('hidden', hidden);
    if (before === null) el.removeAttribute(OPEN_ATTR); else el.setAttribute(OPEN_ATTR, before);
  };
}

// 읽기 화면에서 여닫기를 맡는다. 사용자가 손으로 접은 곳은 읽던 동안 다시 열지 않는다
export function createFolds(doc, panels = findPanels(doc)) {
  const closedByUser = new Set();
  const restores = new Map();
  const chain = (el) => {
    const list = [];
    for (let e = el; e && e !== doc.body; e = e.parentElement) list.unshift(e);
    return list;
  };
  const open = (el) => {
    if (el.tagName === 'DETAILS') { el.open = true; return; }
    if (panels.has(el) && isShut(el)) { if (!restores.has(el)) restores.set(el, openPanel(el)); }
    else if (collapsed(el) && !restores.has(el)) restores.set(el, openPanel(el));
  };
  return {
    panels,
    reveal(target) {
      if (!target) return;
      for (const e of closedByUser) if (!e.contains(target)) closedByUser.delete(e);
      for (const e of chain(target)) {
        if (closedByUser.has(e)) continue;
        // 제목(summary)만 읽을 때는 그 접기를 열지 않는다
        if (e.tagName === 'DETAILS' && target.tagName === 'SUMMARY' && target.parentElement === e) continue;
        open(e);
      }
    },
    // 사용자가 직접 이동하면(이전·다음·목차·문단 누르기) 접어 둔 기억을 지운다
    forget() { closedByUser.clear(); },
    userClosed(el) { closedByUser.add(el); },
    isOpen(el) { return el.tagName === 'DETAILS' ? el.open : !isShut(el) && !collapsed(el); },
    open,
    // 손으로 접기: 우리가 연 것은 되돌리고, 문서에서 처음부터 열려 있던 것은 숨긴다
    close(el) {
      closedByUser.add(el);
      const restore = restores.get(el);
      restores.delete(el);
      if (restore) restore();
      if (!isShut(el)) el.style.display = 'none'; // hidden 속성은 문서 CSS가 덮을 수 있다
    },
  };
}
