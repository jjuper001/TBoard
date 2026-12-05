// 채팅창 높이 한도·auto(스크롤에 따라 높이 자동 맞춤)·속보 띠 (2026-12-05 "채팅오토스크롤 기능", 작업 로그 48장, 설계 docs/chat-autoscroll/design.md)
// - 높이의 기준은 입력칸까지 포함한 채팅창 전체(머리 줄·대화 상자·크기 조절 바·입력칸)다. 실제로 바꾸는 것은 대화 상자 높이이고
//   나머지(extra = 채팅창 전체 - 대화 상자)는 그때그때 재서 뺀다
//   최소 = 대화 한 줄(마지막 메시지 높이, 36~96px) + 입력칸, 최대 = 채팅창 전체가 보이는 화면(또는 감싼 스크롤 상자) 높이
// - auto 켬(기본): 스크롤·창 크기가 바뀔 때마다(한 화면 갱신에 한 번) 채팅창 위가 화면 안이면 그 아래 남은 높이로, 위가 화면 위로
//   지나갔으면 화면 전체 높이로 맞춘다 → 채팅창 아래 끝이 늘 화면 아래 끝에 붙는다 (계산이 스스로를 다시 부르지 않게: 채팅창 위쪽 내용은
//   그대로라서 높이를 바꿔도 채팅창 위치가 바뀌지 않는다)
//   남은 높이가 최소보다 작으면 "접힘": 대화 상자는 최소 + 12px 높이로 자리를 지키고(그 자리를 비우면 아래로 스크롤해 다시 펼 수 없다) 화면 아래에
//   속보 띠(.chat-ticker)를 띄운다. 공간이 최소 + 12px 이상 생기면 다시 펼친다 (경계에서 깜빡이지 않게)
//   글을 쓰는 중(입력칸에 초점)에는 접지 않는다. 화면을 확대(핀치)한 동안은 맞추지 않는다
// - auto 끔: 마지막으로 직접 정한 높이(없으면 CSS 기본 높이)를 쓰고, 화면 크기가 바뀌면 한도 안으로만 맞춘다
// - 크기 조절 바를 끌거나 키보드로 바꾸면 auto가 꺼진다. 켬/끔은 이 기기에 기억한다 (localStorage ttt-chat-auto:<heightKey>, 없으면 켬)
// - 속보 띠: 접힌 동안 남이 새로 쓴 글만(내 글·알림 줄 제외) "이름: 내용" 한 줄로 오른쪽에서 왼쪽으로 흐른다. 먼저 온 순서대로
//   간격을 두고 뒤따르며, 기다리는 글이 5개를 넘으면 오래된 것부터 건너뛰고 "…N개를 건너뛰었어요"를 먼저 보인다.
//   마우스를 올리거나 누르고 있거나 초점이 있는 동안 멈춘다. 누르면 채팅창 자리로 화면을 옮겨 펼친다.
//   움직임 줄이기(prefers-reduced-motion)면 흐르지 않고 3초마다 한 줄씩 바뀐다. 색은 --chat-* 변수(채팅 테마를 그대로 옮김)
// DOM을 쓰는 부분(enableChatFit·createChatTicker)과 계산(chatFitLimits·autoFitTarget·tickerItem·createTickerQueue)을 나눠 계산은 node 시험에서 바로 부른다
import { inheritChatTheme } from './chat-ui.js';

export const CHAT_AUTO_PREFIX = 'ttt-chat-auto:';
export const CHAT_LINE_FALLBACK = 56; // 메시지가 없을 때 대화 한 줄 높이 (이름 줄 + 풍선 한 줄)
export const CHAT_LINE_RANGE = [36, 96]; // 사진이 든 큰 메시지라도 "한 줄"은 이 안으로
export const FIT_HYSTERESIS = 12; // 접힌 뒤 다시 펼치려면 최소보다 이만큼 더 있어야 한다
export const TICKER_LIMIT = 5; // 띠에서 기다릴 수 있는 글 수
export const TICKER_SPEED = 90; // 흐르는 빠르기 (px/초)
export const TICKER_GAP = 56; // 앞 글 꼬리와 다음 글 머리 사이 (px)
export const TICKER_STEP_MS = 3000; // 움직임 줄이기: 한 줄씩 바뀌는 간격
export const TICKER_MAX_CHARS = 80; // 띠 한 줄 글자 수 (넘으면 …)

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const storeGet = (k) => { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } };
const storeSet = (k, v) => { try { globalThis.localStorage?.setItem(k, v); } catch { /* 저장 못 해도 이번 화면에서는 바뀐다 */ } };

/**
 * 높이 한도 (px). viewport = 채팅창이 보이는 곳의 높이, extra = 채팅창 전체 - 대화 상자, line = 대화 한 줄, pad = 대화 상자 위아래 여백·테두리
 * → { boxMin, boxMax, totalMin, totalMax, extra, viewport } (대화 상자 높이 한도와 채팅창 전체 한도)
 */
export function chatFitLimits({ viewport, extra = 0, line = CHAT_LINE_FALLBACK, pad = 0 } = {}) {
  const v = Math.max(0, num(viewport, 800));
  const ex = Math.max(0, num(extra));
  const ln = Math.min(CHAT_LINE_RANGE[1], Math.max(CHAT_LINE_RANGE[0], Math.round(num(line, CHAT_LINE_FALLBACK)) || CHAT_LINE_FALLBACK));
  const boxMin = Math.round(ln + Math.max(0, num(pad)));
  const boxMax = Math.max(boxMin, Math.floor(v - ex));
  return { boxMin, boxMax, totalMin: boxMin + ex, totalMax: boxMax + ex, extra: ex, viewport: v };
}

export const clampToLimits = (h, limits) => Math.min(limits.boxMax, Math.max(limits.boxMin, Math.round(num(h))));

/**
 * auto 계산. top = 채팅창 위 끝의 화면 안 위치(보이는 곳 위 끝 기준), viewport = 보이는 곳 높이
 * collapsed = 지금 접혀 있는지 (다시 펼 때 FIT_HYSTERESIS만큼 더 필요), typing = 글을 쓰는 중(접지 않음)
 * → { collapse, box } (box = 대화 상자 높이)
 */
export function autoFitTarget({ top, viewport, limits, collapsed = false, typing = false }) {
  const room = num(top) >= 0 ? num(viewport) - num(top) : num(viewport);
  const want = Math.floor(room - limits.extra);
  const need = limits.boxMin + (collapsed ? FIT_HYSTERESIS : 0);
  // 접힌 동안 대화 상자는 최소 + 여유(+1) 높이로 자리를 지킨다: 채팅창 아래에 아무것도 없는 화면(게임 화면 등)에서도
  // 끝까지 스크롤하면 다시 펼 공간(최소 + 여유)이 생긴다 (최소로만 두면 끝까지 내려도 여유가 모자라 영영 접혀 있다)
  if (want < need && !typing) return { collapse: true, box: Math.min(limits.boxMax, limits.boxMin + FIT_HYSTERESIS + 1) };
  return { collapse: false, box: clampToLimits(want, limits) };
}

/** auto 켬/끔 기억 (key가 없으면 기억하지 않고 기본값) */
export function readAutoPref(key, fallback = true) {
  if (!key) return fallback;
  const v = storeGet(`${CHAT_AUTO_PREFIX}${key}`);
  return v === '1' ? true : v === '0' ? false : fallback;
}
export function saveAutoPref(key, on) {
  if (key) storeSet(`${CHAT_AUTO_PREFIX}${key}`, on ? '1' : '0');
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };
const htmlText = (html) => String(html ?? '').replace(/<(br|\/p|\/li|\/div)[^>]*>/gi, ' ').replace(/<[^>]*>/g, '')
  .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, k) => ENTITIES[k]);

/**
 * 띠에 보일 한 줄 → { id, name, guest, text } | null (보이지 않을 글)
 * 남이 쓴 글만 (내 글·알림 줄 제외). 서식 글은 글자만, 글자 없이 사진·파일만이면 "사진을 보냈어요"·"파일을 보냈어요"
 */
export function tickerItem(m, max = TICKER_MAX_CHARS) {
  if (!m || m.mine || m.format === 'system') return null;
  const files = Array.isArray(m.files) ? m.files : [];
  let text = String(m.content ?? '').replace(/\s+/g, ' ').trim();
  // 사진·파일만 보낸 메시지에 서버가 넣어 두는 글자 ("(사진 2장)" 등)는 글로 치지 않는다 (chat-rich.js replySnippet과 같은 규칙)
  if (files.length && /^\((사진 \d+장|첨부파일 \d+개)\)$/.test(text)) text = '';
  if (!text && m.html) text = htmlText(m.html).replace(/\s+/g, ' ').trim();
  if (!text) {
    if (!files.length) return null;
    text = files.every((f) => f?.kind === 'image') ? '사진을 보냈어요' : '파일을 보냈어요';
  }
  const chars = [...text];
  if (chars.length > max) text = `${chars.slice(0, max).join('')}…`;
  return { id: m.id ?? null, name: String(m.author ?? '').trim() || '이름 없음', guest: Boolean(m.is_guest), text };
}

/** 띠 대기열: 먼저 온 순서대로. limit를 넘으면 오래된 것부터 버리고 다음 차례에 "…N개를 건너뛰었어요"를 먼저 준다 */
export function createTickerQueue({ limit = TICKER_LIMIT } = {}) {
  const items = [];
  let skipped = 0;
  return {
    push(item) {
      if (!item) return;
      items.push(item);
      while (items.length > Math.max(1, limit)) { items.shift(); skipped += 1; }
    },
    take() {
      if (skipped) {
        const count = skipped;
        skipped = 0;
        return { summary: true, count, text: `…새 메시지 ${count}개를 건너뛰었어요` };
      }
      return items.shift() ?? null;
    },
    clear() { items.length = 0; skipped = 0; },
    get size() { return items.length + (skipped ? 1 : 0); },
  };
}

// 비회원 아이콘 (chat-panel.js·app.js와 같은 모양)
const GUEST_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.4" r="2.6"/><path d="M3 13.6c.6-2.6 2.6-4.1 5-4.1s4.4 1.5 5 4.1"/></svg>';
const TICKER_HINT = '새 메시지가 오면 여기에 흘러가요 · 누르면 채팅으로 가요';

/**
 * 속보 띠 (body 바로 아래에 고정. 채팅 상자의 색 테마를 옮겨 받는다)
 * from = 채팅창(테마를 옮길 자리), onOpen = 눌렀을 때
 * → { show(), hide(), place({ left, width, bottom }), push(메시지), destroy(), el, get shown, get paused, get queued }
 */
export function createChatTicker({
  from, onOpen = () => {}, doc = globalThis.document,
  speed = TICKER_SPEED, gap = TICKER_GAP, step = TICKER_STEP_MS, limit = TICKER_LIMIT,
  reduced = () => Boolean(doc?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches),
} = {}) {
  const win = doc.defaultView ?? globalThis;
  const queue = createTickerQueue({ limit });
  const band = doc.createElement('button');
  band.type = 'button';
  band.className = 'chat-ticker';
  band.hidden = true;
  band.setAttribute('aria-label', '채팅으로 가기 (접힌 동안 새 채팅 메시지가 여기에 흘러가요)');
  band.innerHTML = `<span class="chat-ticker-label" aria-hidden="true">💬 채팅</span><span class="chat-ticker-track" aria-hidden="true"><span class="chat-ticker-hint">${TICKER_HINT}</span></span>`;
  inheritChatTheme(from, band);
  doc.body?.appendChild(band);
  const track = band.querySelector('.chat-ticker-track');
  const hint = band.querySelector('.chat-ticker-hint');

  let shown = false;
  const holds = new Set(); // 멈춘 까닭: hover·press·focus
  let running = []; // 흐르는 중 { node, anim, width }
  let stepNode = null;
  let stepTimer = 0;
  let raf = 0;
  const paused = () => holds.size > 0;
  const canAnimate = () => typeof band.animate === 'function' && !reduced();
  const showHint = () => { hint.hidden = running.length > 0 || Boolean(stepNode) || queue.size > 0; };

  const makeNode = (item) => {
    const node = doc.createElement('span');
    node.className = `chat-ticker-item${item.summary ? ' summary' : ''}`;
    if (item.summary) node.textContent = item.text;
    else {
      const name = doc.createElement('strong');
      name.innerHTML = item.guest ? `<span class="guest-mark" title="비회원">${GUEST_ICON}</span>` : '';
      name.append(item.name);
      node.append(name, `: ${item.text}`);
    }
    return node;
  };

  // 흐르기: 앞 글이 (자기 너비 + 간격)만큼 지나가면 다음 글을 띄운다
  function launch(item) {
    const node = makeNode(item);
    track.appendChild(node);
    const trackW = track.clientWidth || 300;
    const width = node.offsetWidth || 200;
    const anim = node.animate([{ transform: `translateX(${trackW}px)` }, { transform: `translateX(${-width}px)` }],
      { duration: ((trackW + width) / speed) * 1000, easing: 'linear', fill: 'forwards' });
    const entry = { node, anim, width };
    running.push(entry);
    anim.onfinish = () => { node.remove(); running = running.filter((r) => r !== entry); showHint(); pump(); };
    if (paused()) anim.pause();
  }
  function loop() {
    raf = 0;
    if (!shown || paused()) return;
    const last = running.at(-1);
    const traveled = last ? (num(last.anim.currentTime) / 1000) * speed : Infinity;
    if (queue.size && (!last || traveled >= last.width + gap)) launch(queue.take());
    showHint();
    if (queue.size) raf = win.requestAnimationFrame?.(loop) ?? 0;
  }
  // 움직임 줄이기 (또는 애니메이션을 못 쓰는 브라우저): 한 줄씩 바꿔 보인다
  function stepNext() {
    stepTimer = 0;
    stepNode?.remove();
    stepNode = null;
    if (!shown) return;
    const item = queue.take();
    if (item) {
      stepNode = makeNode(item);
      stepNode.classList.add('step');
      track.appendChild(stepNode);
      if (!paused()) stepTimer = win.setTimeout(stepNext, step);
    }
    showHint();
  }
  function pump() {
    if (!shown || paused()) return;
    if (canAnimate()) {
      if (stepNode) { win.clearTimeout(stepTimer); stepTimer = 0; stepNode.remove(); stepNode = null; }
      if (!raf && queue.size) raf = win.requestAnimationFrame?.(loop) ?? 0;
    } else if (!stepNode && !stepTimer && queue.size) stepNext();
    showHint();
  }
  const clearAll = () => {
    for (const r of running) { try { r.anim.cancel(); } catch { /* 무시 */ } r.node.remove(); }
    running = [];
    win.clearTimeout(stepTimer);
    stepTimer = 0;
    stepNode?.remove();
    stepNode = null;
    if (raf) win.cancelAnimationFrame?.(raf);
    raf = 0;
    queue.clear();
    showHint();
  };
  const hold = (why) => {
    if (holds.has(why)) return;
    holds.add(why);
    for (const r of running) r.anim.pause();
    if (stepTimer) { win.clearTimeout(stepTimer); stepTimer = 0; }
    band.classList.add('paused');
  };
  const release = (why) => {
    if (!holds.delete(why) || paused()) return;
    band.classList.remove('paused');
    for (const r of running) r.anim.play();
    if (stepNode && !stepTimer) stepTimer = win.setTimeout(stepNext, step);
    pump();
  };
  const onEnter = () => hold('hover');
  const onLeave = () => { release('hover'); release('press'); };
  const onDown = () => hold('press');
  const onUp = () => release('press');
  const onFocus = () => hold('focus');
  const onBlur = () => release('focus');
  const onClick = () => onOpen();
  band.addEventListener('pointerenter', onEnter);
  band.addEventListener('pointerleave', onLeave);
  band.addEventListener('pointerdown', onDown);
  band.addEventListener('pointerup', onUp);
  band.addEventListener('pointercancel', onUp);
  band.addEventListener('focus', onFocus);
  band.addEventListener('blur', onBlur);
  band.addEventListener('click', onClick);

  return {
    el: band,
    get shown() { return shown; },
    get paused() { return paused(); },
    get queued() { return queue.size; },
    get running() { return running.length + (stepNode ? 1 : 0); },
    show() {
      if (shown) return;
      shown = true;
      band.hidden = false;
      showHint();
    },
    hide() {
      if (!shown) return;
      const hadFocus = doc.activeElement === band;
      shown = false;
      band.hidden = true;
      holds.clear();
      band.classList.remove('paused');
      clearAll();
      if (hadFocus) band.blur();
    },
    place({ left, width, bottom }) {
      band.style.left = `${Math.round(left)}px`;
      band.style.width = `${Math.max(120, Math.round(width))}px`;
      band.style.top = `${Math.round(bottom - (band.offsetHeight || 34))}px`;
    },
    push(m) {
      if (!shown) return;
      const item = tickerItem(m);
      if (!item) return;
      queue.push(item);
      pump();
    },
    destroy() {
      shown = false;
      clearAll();
      band.remove();
    },
  };
}

// 채팅창을 감싼 스크롤 상자들 (게시판은 창 자체가 스크롤되어 보통 없다. 게임 화면 등이 안쪽 상자를 스크롤할 때)
function scrollParents(el) {
  const out = [];
  const win = el.ownerDocument.defaultView;
  for (let p = el.parentElement; p && p !== el.ownerDocument.body && p !== el.ownerDocument.documentElement; p = p.parentElement) {
    const oy = win.getComputedStyle?.(p)?.overflowY ?? '';
    if (/auto|scroll|overlay/.test(oy)) out.push(p);
  }
  return out;
}

/**
 * 채팅창에 높이 한도·auto·속보 띠를 붙인다 (js/chat-panel.js가 부른다)
 * root = 채팅창 전체(.chat-panel), box = 대화 상자, resize = enableChatResize가 돌려준 것(set·restore·refit),
 * button = auto 단추(없으면 auto 없음: 한도만), key = 기억 이름, autoDefault = 기억한 값이 없을 때 켬인지
 * → { limits(), messages(rows), refresh(), destroy(), get auto, get collapsed, ticker }
 */
export function enableChatFit({ root, box, resize, button = null, key = null, autoDefault = true, list = null }) {
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? globalThis;
  const raf = (fn) => (win.requestAnimationFrame ? win.requestAnimationFrame(fn) : setTimeout(fn, 16));
  const unraf = (id) => (win.cancelAnimationFrame ? win.cancelAnimationFrame(id) : clearTimeout(id));
  let alive = true;
  let auto = button ? readAutoPref(key, autoDefault) : false;
  let collapsed = false;
  let frame = 0;
  let needRefit = true; // 다음 계산에서 auto 끔일 때도 한도 안으로 맞출지 (창 크기가 바뀌었을 때·처음)
  let last = null; // 마지막으로 잰 한도
  const scrollers = scrollParents(root);
  const ticker = button ? createChatTicker({ from: root, onOpen: () => open(), doc }) : null;
  root.classList.add('chat-fit');

  // 보이는 곳 (레이아웃 뷰포트 좌표): 화면(확대·키보드를 뺀 visualViewport) ∩ 감싼 스크롤 상자
  function clip() {
    const vv = win.visualViewport;
    let top = vv ? vv.offsetTop : 0;
    let bottom = vv ? vv.offsetTop + vv.height : win.innerHeight;
    let left = vv ? vv.offsetLeft : 0;
    let right = vv ? vv.offsetLeft + vv.width : win.innerWidth;
    for (const s of scrollers) {
      if (s.scrollHeight <= s.clientHeight + 1) continue;
      const r = s.getBoundingClientRect();
      const ct = r.top + s.clientTop;
      const cl = r.left + s.clientLeft;
      top = Math.max(top, ct);
      bottom = Math.min(bottom, ct + s.clientHeight);
      left = Math.max(left, cl);
      right = Math.min(right, cl + s.clientWidth);
    }
    return { top, bottom: Math.max(top, bottom), left, right: Math.max(left, right) };
  }
  // 지금 크기 재기 (그려지지 않았으면 null)
  function measure() {
    if (!root.isConnected) return null;
    const rr = root.getBoundingClientRect();
    if (!rr.width && !rr.height) return null; // 숨겨져 있거나 node 시험(jsdom)
    const br = box.getBoundingClientRect();
    const cs = win.getComputedStyle?.(box);
    const pad = cs ? num(Number.parseFloat(cs.paddingTop)) + num(Number.parseFloat(cs.paddingBottom)) + num(Number.parseFloat(cs.borderTopWidth)) + num(Number.parseFloat(cs.borderBottomWidth)) : 0;
    // 마지막 메시지 (스크롤마다 부르므로 목록 끝에서 거꾸로 찾는다. 날짜 줄·알림 줄은 건너뜀)
    let lastMsg = (list ?? box).lastElementChild;
    while (lastMsg && !lastMsg.classList.contains('chat-msg')) lastMsg = lastMsg.previousElementSibling;
    const line = lastMsg ? lastMsg.offsetHeight + num(Number.parseFloat(win.getComputedStyle?.(lastMsg)?.marginTop)) : CHAT_LINE_FALLBACK;
    const c = clip();
    const limits = chatFitLimits({ viewport: c.bottom - c.top, extra: rr.height - br.height, line, pad });
    last = limits;
    return { limits, top: rr.top - c.top, rect: rr, clip: c, boxH: br.height };
  }
  // 글을 쓰는 중인지 (입력칸·글상자에 초점)
  const typing = () => {
    const a = doc.activeElement;
    return Boolean(a && root.contains(a) && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)));
  };
  const placeTicker = (m) => {
    if (!ticker?.shown || !m) return;
    const left = Math.max(m.clip.left + 4, m.rect.left);
    const right = Math.min(m.clip.right - 4, m.rect.right);
    ticker.place({ left, width: right - left, bottom: m.clip.bottom - 6 });
  };
  function setCollapsed(next, m) {
    if (next !== collapsed) {
      collapsed = next;
      root.classList.toggle('chat-collapsed', collapsed);
      root.dataset.chatCollapsed = collapsed ? 'true' : 'false';
      if (collapsed) ticker?.show(); else ticker?.hide();
    }
    placeTicker(m);
  }
  function update() {
    frame = 0;
    if (!alive) return;
    const m = measure();
    if (!m) { if (collapsed) setCollapsed(false, null); return; } // 채팅창이 숨겨지면 띠도 거둔다
    const refit = needRefit;
    needRefit = false;
    if (!auto) {
      setCollapsed(false, m);
      // 직접 정한 높이(또는 CSS 기본 높이)가 화면 크기가 바뀌어 한도를 벗어나면 맞춘다 (기억한 값은 바꾸지 않는다)
      if (refit && (m.boxH > m.limits.boxMax + 1 || m.boxH < m.limits.boxMin - 1)) resize.set(clampToLimits(m.boxH, m.limits));
      return;
    }
    const vv = win.visualViewport;
    if (vv && vv.scale > 1.05) return; // 손가락으로 확대한 동안은 그대로
    const t = autoFitTarget({ top: m.top, viewport: m.clip.bottom - m.clip.top, limits: m.limits, collapsed, typing: typing() });
    if (Math.abs(m.boxH - t.box) >= 1) resize.set(t.box);
    setCollapsed(t.collapse, m);
  }
  const schedule = () => { if (alive && !frame) frame = raf(update); };
  const onResize = () => { needRefit = true; schedule(); };
  // 채팅창 안(대화 상자·입력칸)의 스크롤과 띠는 무시한다
  const onScroll = (e) => { if (e.target instanceof win.Node && (root.contains(e.target) || ticker?.el.contains(e.target))) return; schedule(); };

  // 띠를 누름: 채팅창을 화면 위 끝으로 옮기고 크게 펼친다 (auto는 그대로 켬)
  function open() {
    const m = measure();
    if (!m) return;
    resize.set(m.limits.boxMax);
    setCollapsed(false, m);
    const r = root.getBoundingClientRect();
    const delta = r.top - clip().top;
    const sc = scrollers.find((s) => s.scrollHeight > s.clientHeight + 1);
    if (sc) sc.scrollTop += delta; else win.scrollBy?.(0, delta);
    const target = list ?? box;
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    try { target.focus({ preventScroll: true }); } catch { /* 무시 */ }
    update();
  }

  const drawButton = () => {
    if (!button) return;
    button.setAttribute('aria-pressed', auto ? 'true' : 'false');
    button.title = auto
      ? 'auto 켬: 스크롤하면 채팅창 높이가 화면에 맞춰져요. 눌러서 끄기'
      : 'auto 끔: 직접 정한 높이를 써요. 눌러서 켜기';
    root.dataset.chatFit = auto ? 'auto' : 'manual';
  };
  // restore: 끌 때 마지막으로 직접 정한 높이로 돌아갈지 (단추로 끔 = 돌아감(결정 2), 손으로 끌기 시작 = 지금 높이에서 이어서 끈다)
  const setAuto = (on, { save = true, restore = true } = {}) => {
    auto = on;
    if (save) saveAutoPref(key, on);
    drawButton();
    if (!on) {
      setCollapsed(false, null);
      if (restore) resize.restore(); // 마지막으로 직접 정한 높이 (없으면 CSS 기본 높이)
      needRefit = true;
    }
    schedule();
  };
  const onButton = () => setAuto(!auto);
  button?.addEventListener('click', onButton);
  if (button) root.dataset.chatFit = auto ? 'auto' : 'manual';
  else root.dataset.chatFit = 'manual';
  drawButton();

  win.addEventListener('scroll', onScroll, { capture: true, passive: true });
  win.addEventListener('resize', onResize);
  win.visualViewport?.addEventListener('resize', onResize);
  win.visualViewport?.addEventListener('scroll', schedule);
  root.addEventListener('focusin', schedule);
  root.addEventListener('focusout', schedule);
  // 채팅창 위쪽 내용(글 본문 사진 등)이 늦게 그려지거나 입력칸 높이가 바뀌면 다시 계산
  const ro = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(schedule) : null;
  ro?.observe(root);
  ro?.observe(doc.documentElement);
  schedule();

  return {
    ticker,
    get auto() { return auto; },
    get collapsed() { return collapsed; },
    // enableChatResize가 쓰는 대화 상자 높이 한도 (잰 적이 없으면 null → 예전 한도)
    limits: () => (last && alive ? last : null),
    // 손으로 크기를 바꾸기 시작함 → auto 끔 (결정 3)
    manual() { if (auto) setAuto(false, { save: true, restore: false }); },
    setAuto,
    messages(rows) { if (collapsed) for (const m of rows ?? []) ticker?.push(m); },
    refresh: schedule,
    // 높이가 바뀜 (손으로 처음 높이로 돌림 등) → 다음 계산에서 한도 안인지 다시 본다
    changed() { needRefit = true; schedule(); },
    open,
    destroy() {
      if (!alive) return;
      alive = false;
      if (frame) unraf(frame);
      win.removeEventListener('scroll', onScroll, { capture: true });
      win.removeEventListener('resize', onResize);
      win.visualViewport?.removeEventListener('resize', onResize);
      win.visualViewport?.removeEventListener('scroll', schedule);
      root.removeEventListener('focusin', schedule);
      root.removeEventListener('focusout', schedule);
      button?.removeEventListener('click', onButton);
      ro?.disconnect();
      ticker?.destroy();
      root.classList.remove('chat-fit', 'chat-collapsed');
    },
  };
}
