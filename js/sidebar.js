// 반투명 유리 사이드바 (2026-12-20 사용자 요청, 기획 TServiceDesigner 「반투명사이드바시안 v1.0」, 작업 로그 「유리 사이드바」 장)
// - PC: 왼쪽에 떠 있는 유리 판. 펼침(이름까지) ↔ 접힘(아이콘만). 접은 상태는 이 기기에 기억한다
// - 휴대폰: ☰를 누르면 접힌 레일이 위에서 스르르 내려오고, 오른쪽으로 끌면 펼쳐진다 (왼쪽으로 끌면 접힘, 접힌 채 왼쪽이면 닫힘)
// - 접힘·펼침 어느 쪽이든 판의 높이는 같다 (위아래 끝이 화면에 붙어 있다)
// - 유리 색은 정해 두지 않는다: 뒤 그림을 흐리게 비추고, 그림 밝기를 재서 글씨를 짙게/희게 고른다 (그림을 바꿔도 그대로 쓰게)
// 계산 함수(glassInk·todayCount 등)는 DOM 없이 시험에서 부른다

// ── 지난번 메뉴 (2027-01-01 사용자 요청 "메뉴 바로 뜨게") ──
// 서버 답을 기다리는 동안 이 기기에 기억해 둔 메뉴를 먼저 그린다. 같은 회원일 때만 (비공개 게시판 이름이 남에게 보이지 않게)
// 오늘 글 숫자는 지난 값이라 비워 둔다
export const MENU_KEY = 'jb-menu';

// supabase-js가 저장해 둔 로그인에서 회원 번호. 로그인하지 않았으면 null
export function storedUserId(url, storage = globalThis.localStorage) {
  try {
    const ref = new URL(url).hostname.split('.')[0];
    return JSON.parse(storage.getItem(`sb-${ref}-auth-token`))?.user?.id ?? null;
  } catch { return null; }
}

export function saveMenu(menu, uid, storage = globalThis.localStorage) {
  try {
    if (!uid || !menu?.children.length) { storage.removeItem(MENU_KEY); return; }
    const copy = menu.cloneNode(true);
    copy.querySelectorAll('.count').forEach((el) => { el.textContent = ''; });
    storage.setItem(MENU_KEY, JSON.stringify({ uid, html: copy.innerHTML }));
  } catch { /* 저장하지 않는다 */ }
}

export function restoreMenu(menu, uid, storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(MENU_KEY));
    if (!menu || !uid || saved?.uid !== uid) { storage.removeItem(MENU_KEY); return false; }
    menu.innerHTML = saved.html;
    return true;
  } catch { return false; }
}

// ── 계산 (DOM 없음) ──

// sRGB 0~255 → 상대 휘도 (WCAG)
export function luminance(r, g, b) {
  const ch = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}
export function contrast(l1, l2) {
  const [a, b] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (a + 0.05) / (b + 0.05);
}
const DARK_INK = luminance(16, 38, 63); // #10263f
// 뒤 그림의 평균 휘도(0~1)와 유리에 섞는 흰빛의 세기(0~1) → 'dark'(짙은 글씨) 또는 'light'(흰 글씨)
export function glassInk(imageLum, tintAlpha = 0.16) {
  const l = Number.isFinite(imageLum) ? imageLum : 0.5;
  const a = Math.min(1, Math.max(0, Number(tintAlpha) || 0));
  const behind = a * 1 + (1 - a) * l; // 흰빛을 섞은 바탕 (휘도 근사)
  return contrast(1, behind) >= contrast(DARK_INK, behind) ? 'light' : 'dark';
}

// 한국 시간 오늘 0시 이후 글 [{ board, post_type }] → { boards: { 게시판: 글 수 }, chat: 새 채팅방 수, arcade: 새 오락실 글 수 }
// 채팅방이 붙는 글 = 채팅·게시글-채팅 형식, 오락실 = 오락실 형식 (모아 보기 게시판의 숫자)
export function todayFromPosts(rows, { trash = 'trash' } = {}) {
  const out = { boards: {}, chat: 0, arcade: 0 };
  for (const r of rows ?? []) {
    if (!r || !r.board || r.board === trash) continue;
    out.boards[r.board] = (out.boards[r.board] ?? 0) + 1;
    if (r.post_type === 'chat' || r.post_type === 'board_chat') out.chat += 1;
    if (r.post_type === 'arcade') out.arcade += 1;
  }
  return out;
}

// 메뉴 숫자 = 오늘 새 글 수 (캘린더는 오늘 일정 수). 0이면 숨기므로 ''를 돌려준다
// boards: [{ slug, parent, type }], today: { boards, chat, arcade, calendars }, collection: 모아 보기 게시판인지(slug → bool)
export function todayCount(slug, { boards, today, collection = () => false, chatSlug = 'chat', arcadeSlug = 'arcade', trashSlug = 'trash' } = {}) {
  if (!today || slug === trashSlug) return '';
  const list = boards ?? [];
  const count = (s, seen) => {
    if (seen.has(s) || s === trashSlug) return 0;
    seen.add(s);
    const b = list.find((x) => x.slug === s);
    if (collection(s) && s === chatSlug) return Number(today.chat) || 0;
    if (collection(s) && s === arcadeSlug) return Number(today.arcade) || 0;
    const type = b?.type ?? 'normal';
    if (type === 'calendar') return Number(today.calendars?.[s]) || 0;
    // 폴더·종합: 하위 게시판 숫자를 더한다
    if (type === 'folder' || type === 'aggregate') return list.filter((x) => x.parent === s).reduce((n, k) => n + count(k.slug, seen), 0);
    return Number(today.boards?.[s]) || 0;
  };
  const n = count(slug, new Set());
  return n > 0 ? n : '';
}

// 끌기 끝 → 펼칠지 (가로로 움직인 거리, 시작 상태). 24px 넘게 끌면 그 방향으로
export function dragDecision(dx, folded, threshold = 24) {
  if (folded && dx > threshold) return 'expand';
  if (!folded && dx < -threshold) return 'fold';
  if (folded && dx < -threshold) return 'close';
  return null;
}

// ── 화면 ──
const FOLD_KEY = 'ttt-side-folded';
const FOLD_KEY_PHONE = 'ttt-side-folded-phone'; // 휴대폰 서랍: 한 번 펼치면 다른 화면에서 열 때도 펼친 채로 (2026-12-20 사용자 요청)
// 판 너비 (css/style.css --side-full·--side-rail과 같게)
const SIDE_FULL = 252;
const SIDE_RAIL = 72;
const PHONE = '(max-width: 760px)';
const isPhone = () => typeof matchMedia === 'function' && matchMedia(PHONE).matches;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// PC는 처음 펼침, 휴대폰은 처음 접힘. 사람이 바꾼 것은 기기마다 기억한다
function readFolded() {
  try {
    const v = localStorage.getItem(isPhone() ? FOLD_KEY_PHONE : FOLD_KEY);
    return isPhone() ? v !== '0' : v === '1';
  } catch { return isPhone(); }
}
function saveFolded(v) { try { localStorage.setItem(isPhone() ? FOLD_KEY_PHONE : FOLD_KEY, v ? '1' : '0'); } catch { /* 무시 */ } }

let side = null;
export function sideFolded() { return Boolean(side?.classList.contains('folded')); }

// 접기·펼치기. 사람이 바꾸면 기억한다 (PC·휴대폰 따로)
export function setFolded(folded, { remember = true } = {}) {
  if (!side) return;
  side.classList.toggle('folded', folded);
  document.body.classList.toggle('side-folded', folded);
  const btn = document.getElementById('side-fold');
  if (btn) {
    btn.setAttribute('aria-expanded', String(!folded));
    btn.querySelector('.mi-name').textContent = folded ? '사이드바 펼치기' : '사이드바 접기';
    btn.title = folded ? '사이드바 펼치기' : '사이드바 접기';
  }
  if (remember) saveFolded(folded);
  hideTip();
}

export function openDrawer() {
  if (!side) return;
  setFolded(readFolded(), { remember: false }); // 처음에는 접힌 채로, 전에 펼쳤으면 펼친 채로 내려온다
  document.body.classList.add('side-drawer');
  document.getElementById('side-open')?.setAttribute('aria-expanded', 'true');
  document.getElementById('side-scrim').hidden = false;
  setTimeout(() => side.querySelector('#board-menu a, .menu a')?.focus({ preventScroll: true }), reduced() ? 0 : 200);
}
export function closeDrawer({ focus = false } = {}) {
  if (!document.body.classList.contains('side-drawer')) return;
  document.body.classList.remove('side-drawer');
  document.getElementById('side-open')?.setAttribute('aria-expanded', 'false');
  document.getElementById('side-scrim').hidden = true;
  hideTip();
  if (focus) document.getElementById('side-open')?.focus();
}

// 접힌 레일의 이름표 (마우스를 올리거나 키보드로 옮겨 갈 때). 판 안은 밀어 내리는 칸이라 이름표를 body에 띄운다
let tip = null;
function showTip(el) {
  if (!sideFolded() || !el) return;
  const name = el.querySelector('.mi-name')?.textContent?.trim();
  if (!name) return;
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'side-tip';
    tip.setAttribute('role', 'tooltip');
    document.body.appendChild(tip);
  }
  const count = el.querySelector('.count')?.textContent?.trim();
  tip.textContent = count ? `${name} · 오늘 ${count}` : name;
  const r = el.getBoundingClientRect();
  tip.style.left = `${Math.round(r.right + 10)}px`;
  tip.style.top = `${Math.round(r.top + r.height / 2)}px`;
  tip.hidden = false;
}
function hideTip() { if (tip) tip.hidden = true; }

// 유리 글씨색: 뒤 그림 밝기를 재서 고른다. <html data-glass-ink="dark|light" data-glass-fixed>면 재지 않는다
const inkCache = new Map();
export function updateGlassInk() {
  const root = document.documentElement;
  if (root.hasAttribute('data-glass-fixed') || !side) return;
  const layer = side.querySelector('.side-glass');
  const bg = layer ? getComputedStyle(layer).backgroundImage : '';
  const url = /url\(["']?([^"')]+)["']?\)/.exec(bg)?.[1];
  if (!url) return;
  const tint = parseFloat(getComputedStyle(root).getPropertyValue('--glass-tint-alpha')) || 0.16;
  const apply = (lum) => { root.dataset.glassInk = glassInk(lum, tint); };
  if (inkCache.has(url)) { apply(inkCache.get(url)); return; }
  const img = new Image();
  img.decoding = 'async';
  try { if (new URL(url, location.href).origin !== location.origin) img.crossOrigin = 'anonymous'; } catch { /* 무시 */ } // 메인화면 관리 그림(Supabase 저장소)도 밝기를 잴 수 있게
  img.onload = () => {
    try {
      // 그림 왼쪽 40%(사이드바가 놓이는 쪽)를 작게 줄여 평균 휘도를 잰다
      const w = 24;
      const h = 24;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, img.naturalWidth * 0.4, img.naturalHeight, 0, 0, w, h);
      const d = ctx.getImageData(0, 0, w, h).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += luminance(d[i], d[i + 1], d[i + 2]);
      const lum = sum / (d.length / 4);
      inkCache.set(url, lum);
      apply(lum);
    } catch { /* 그림을 못 읽으면 CSS 기본값 */ }
  };
  img.src = url;
}

// onCollapsedGroup(slug): 접힌 레일에서 하위가 있는 게시판을 누르면 (판을 펼치고 그 묶음을 연다)
export function initSidebar({ onCollapsedGroup, onOpenGroup } = {}) {
  side = document.getElementById('side');
  if (!side) return;
  setFolded(readFolded(), { remember: false });
  document.getElementById('side-open')?.addEventListener('click', () => (document.body.classList.contains('side-drawer') ? closeDrawer() : openDrawer()));
  document.getElementById('side-scrim')?.addEventListener('click', () => closeDrawer({ focus: true }));
  document.getElementById('side-fold')?.addEventListener('click', () => setFolded(!sideFolded()));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('side-drawer') && !document.getElementById('bell-pop')) closeDrawer({ focus: true }); });
  if (typeof matchMedia === 'function') {
    matchMedia(PHONE).addEventListener?.('change', () => { closeDrawer(); setFolded(readFolded(), { remember: false }); });
  }

  // 접힌 레일: 하위가 있는 게시판을 누르면 펼쳐서 그 묶음을 연다. 휴대폰에서 게시판을 고르면 서랍이 닫힌다
  side.addEventListener('click', (e) => {
    const parent = e.target.closest('#board-menu li.has-sub > a');
    if (parent && sideFolded()) {
      e.preventDefault();
      setFolded(false);
      onCollapsedGroup?.(parent.parentElement.dataset.slug);
      return;
    }
    // 하위가 있는 게시판: 접혀 있으면 첫 누름은 하위를 열고, 열린 뒤 누르면 그 게시판으로 간다 (2026-12-20 사용자 요청)
    if (parent && parent.parentElement.classList.contains('closed')) {
      e.preventDefault();
      onOpenGroup?.(parent.parentElement.dataset.slug);
      return;
    }
    if (isPhone() && e.target.closest('a[href]')) closeDrawer();
  });
  // 이름표는 마우스와 키보드에만 (손가락 기기에는 없다, 시안 7장)
  side.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const el = e.target.closest('.menu a, .side-row'); if (el) showTip(el); else hideTip(); });
  side.addEventListener('pointerleave', hideTip);
  side.addEventListener('focusin', (e) => { if (e.target.matches?.(':focus-visible') && !isPhone()) showTip(e.target.closest('.menu a, .side-row')); });
  side.addEventListener('focusout', hideTip);
  side.querySelector('.side-inner')?.addEventListener('scroll', hideTip, { passive: true });

  // 끌어서 접기·펼치기: 오른쪽으로 끌면 펼침, 왼쪽이면 접힘(접힌 휴대폰 서랍은 닫힘). 끄는 동안 폭이 손을 따라온다
  let drag = null;
  // 링크·그림을 끌면 브라우저가 끌어 놓기를 시작해 끌기가 끊기므로 막는다
  side.addEventListener('dragstart', (e) => e.preventDefault());
  side.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('input, select, textarea')) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, w: side.getBoundingClientRect().width, folded: sideFolded(), moving: false };
  });
  side.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moving) {
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) { if (Math.abs(dy) > 12) drag = null; return; }
      drag.moving = true;
      side.setPointerCapture?.(e.pointerId);
      side.classList.add('dragging');
      hideTip();
    }
    const full = isPhone() ? Math.min(window.innerWidth * 0.82, 300) : SIDE_FULL;
    const rail = SIDE_RAIL;
    side.style.width = `${Math.round(Math.min(full, Math.max(rail - 30, drag.w + dx)))}px`;
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.moving) return;
    side.classList.remove('dragging');
    side.style.width = '';
    const what = dragDecision(e.clientX - d.x, d.folded);
    if (what === 'expand') setFolded(false);
    else if (what === 'fold') setFolded(true);
    else if (what === 'close' && isPhone()) closeDrawer({ focus: true });
    suppressClickUntil = Date.now() + 400; // 끈 뒤에 따라오는 누름(링크 이동)은 막는다
  };
  let suppressClickUntil = 0;
  side.addEventListener('click', (ev) => { if (Date.now() < suppressClickUntil) { ev.preventDefault(); ev.stopPropagation(); } }, { capture: true });
  side.addEventListener('pointerup', end);
  side.addEventListener('pointercancel', (e) => { if (drag?.moving) { side.classList.remove('dragging'); side.style.width = ''; } if (drag && e.pointerId === drag.id) drag = null; });

  updateGlassInk();
}

// ── 선 아이콘 (참고 그림처럼, 결정 ⑤) — 색은 글씨색을 따른다 ──
const svg = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
export const LINE_ICONS = {
  plain: svg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 12.5h8M8 16h5"/>'), // 일반 게시판: 글 목록 (2026-12-20 사용자 요청으로 바꿈)
  chat: svg('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8"/>'),
  folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  aggregate: svg('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'),
  docs: svg('<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z"/><path d="M12 6.5v13"/>'), // 문서 게시판: 펼친 책 (2026-12-20 사용자 요청으로 바꿈)
  calendar: svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  arcade: svg('<rect x="3" y="8" width="18" height="10" rx="5"/><path d="M8 11v4M6 13h4"/><circle cx="15.5" cy="12" r="1"/><circle cx="17.5" cy="14.5" r="1"/>'),
  trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
  admin: svg('<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'),
  bell: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'), // 톱니바퀴 (게시판 관리)
  logout: svg('<path d="M10 5H5v14h5"/><path d="M14 8l4 4-4 4M18 12H9"/>'),
  login: svg('<path d="M14 5h5v14h-5"/><path d="M10 8l4 4-4 4M14 12H4"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/>'),
  image: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/>'),
  server: svg('<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/><path d="M8 7.5h.01M8 16.5h.01M12 7.5h4M12 16.5h4"/>'), // 서버 관리
  fitness: svg('<path d="M7 6v12M17 6v12M4 9v6M20 9v6M7 12h10"/>'), // J-Fitness: 아령
  bus: svg('<rect x="5" y="4" width="14" height="14" rx="3"/><path d="M5 11h14M8 18v2M16 18v2"/><circle cx="8.5" cy="14.5" r=".8"/><circle cx="15.5" cy="14.5" r=".8"/>'), // J-Transit: 버스
  summon: svg('<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"/>'), // TSummon: 별
  fold: svg('<path d="M15 6l-6 6 6 6"/>'),
  lock: '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
};

// 하위 메뉴를 아래로 스르르 열고 닫는다 (높이를 0 ↔ 내용 높이로). 움직임 줄이기면 바로
export function animateSub(ul, open) {
  if (!ul) return;
  const finish = () => { ul.style.height = ''; ul.style.overflow = ''; ul.style.transition = ''; ul.style.opacity = ''; if (!open) ul.hidden = true; };
  if (reduced()) { ul.hidden = !open; return; }
  ul.hidden = false;
  const full = ul.scrollHeight;
  ul.style.overflow = 'hidden';
  ul.style.height = `${open ? 0 : full}px`;
  ul.style.opacity = open ? '0' : '1';
  void ul.offsetHeight; // 처음 높이를 먼저 그리게
  ul.style.transition = 'height .3s cubic-bezier(.2, .8, .2, 1), opacity .25s ease';
  ul.style.height = `${open ? full : 0}px`;
  ul.style.opacity = open ? '1' : '0';
  let done = false;
  const end = () => { if (!done) { done = true; finish(); } };
  ul.addEventListener('transitionend', (e) => { if (e.target === ul && e.propertyName === 'height') end(); });
  setTimeout(end, 450);
}
