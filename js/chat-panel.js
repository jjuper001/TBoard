// 채팅 화면 한 벌 (방 이름·상태, 메시지 목록, 입력창)을 어디에나 붙이는 모듈 (2026-12-03, 작업 로그 27장, 설계 docs/09.post-type/design.md)
// - 채팅방 화면(#/room/3)과 게시판-채팅 글 아래가 같은 코드를 쓴다. 오락실 글·게임 화면(TGame)도 이것을 붙인다
// - 방 번호 = 채팅 고유번호 (글에 붙은 채팅이면 api.getPost()의 chatId, 서버 함수 post_chat_id)
// - 오락실 글 아래 채팅과 게임 화면(TGame) 아래 채팅은 같은 번호다: 게임 화면은 방 이름 → api.arcadeRoomChat(방 이름) → chatId (R0011 뒤 서버 함수 arcade_room_chat)
// - 모양은 css/chat.css 하나에 다 있다 (게임 화면은 그 파일만 불러오면 된다). 연동 규격: docs/09.post-type/design.md 5장
// - 서식 채팅(R0004 뒤): 서식 입력창(도구 막대·이모지·첨부), 메시지의 서식·사진·파일·이모지 반응, 방 상태 3단계
//   예전 방식(R0004 전): 일반 글자 입력, 열림/마감
// - 실시간: 방 정보(tboard_chat_rooms)가 바뀌었다는 알림을 받으면 서버 함수로 메시지를 다시 가져온다. 연결이 끊기면 5초마다 방 정보를 확인한다
//
// 쓰는 법
//   const panel = await mountChatPanel({
//     mount,        // 채팅을 그릴 빈 요소. 또는 ({ room, entry, rich }) => 요소 | null 인 함수 (방 정보를 보고 그릴 자리를 정할 때. null이면 그리지 않는다)
//     api,          // createApi(client) (js/api.js)
//     roomId,       // 채팅 고유번호 = 채팅방 번호
//     guest,        // () => ({ token, name }) 비회원 열쇠와 들어와 있는 이름 (회원이면 서버가 무시한다)
//     toast,        // (글) => 잠깐 보이는 알림
//     loginHref,    // 로그인 화면 주소 (글자 또는 () => 글자)
//     isCurrent,    // () => 아직 이 화면인지 (다른 화면으로 갔으면 늦게 온 응답을 버린다)
//     title,        // 방 이름 대신 보여 줄 제목 (글 아래에 붙일 때 '채팅'). 없으면 방 이름
//     headingTag,   // 제목 태그 ('h1' 기본, 글 아래에서는 'h2')
//     compact,      // 글 아래·게임 아래처럼 다른 내용과 함께 있을 때의 모양 (대화 상자 높이를 줄인다)
//     onGone,       // (글) => 보던 방이 마감·종료되어 더 볼 수 없게 됐을 때. 없으면 그 자리에 안내 글을 그린다
//     header,       // 방 이름·상태·참가자 수·연결 표시·상태 바꾸기 단추가 있는 머리 줄을 그릴지 (기본 true = 채팅방 화면)
//                   // false = 머리 줄 없이 대화와 입력창만 (댓글 대신 붙는 채팅: 게시판-채팅·오락실 글·게임 화면. 상태를 바꿀 단추가 없어 늘 열린 채로 쓴다 — 작업 로그 33장)
//     resizable,    // 대화 상자 아래 손잡이를 끌어(마우스·손가락, 키보드 ↑↓) 높이를 바꿀 수 있게 (기본 true, 두 번 누르면 처음 높이)
//     heightKey,    // 바꾼 높이를 이 기기에 기억할 이름 (기본 compact면 'compact', 아니면 'room'. null = 기억 안 함) → localStorage ttt-chat-height:<이름>
//                   // auto 켬/끔도 같은 이름으로 기억한다 → localStorage ttt-chat-auto:<이름> ('1'/'0', 없으면 켬)
//     headExtra,    // ({ slot, room, user }) => 머리 줄 오른쪽 끝 자리(slot)에 바깥에서 무엇을 붙일 때 (header가 true일 때만. 없으면 아무것도 안 함)
//                   // 예: Claude Chat 방(DOCS_CHAT_ID)에서 관리자에게 "🤖 Chat Api" 단추 (2026-12-07, 작업 로그 66장)
//     beforeSend,   // (글) => 보낼 글. 보내기 직전에 입력한 글을 바꿀 때 (TGame 그림 맞히기에서 정답 단어를 "○○○"로, 2026-12-12 TGame 부탁, 작업 로그 74장)
//                   // 문자열이 아니거나 빈 글이거나 오류면 원래 글 그대로. 글이 바뀌면 서식(html) 없이 바뀐 글자만 보낸다 (정답이 서식 쪽에 남지 않게). 없으면 지금 그대로
//     autoFit,      // 크기 조절 바 오른쪽 auto 단추 (2026-12-05 채팅오토스크롤, 작업 로그 48장, js/chat-fit.js). 기본 true = 단추를 두고 기억한 값이 없으면 켬
//                   // 'off' = 단추는 두되 기억한 값이 없으면 끔, false = 단추 없음(높이 한도만). resizable: false면 단추도 없다
//                   // 켬: 스크롤에 따라 채팅창 전체(입력칸 포함)가 화면에 들어오게 높이를 맞추고, 최소보다 작아지면 화면 아래 속보 띠로 새 글을 흘려 보인다
//   });
//   panel.destroy()  // 화면을 떠날 때 (실시간 연결·입력창·떠 있는 창 정리)
//   들어갈 수 없는 방(없음·마감·종료·볼 수 없는 게시판)이면 mountChatPanel이 오류를 던진다 (아무것도 그리지 않는다)
import { CHAT_PAGE_SIZE, LIMITS, isNimRoom, cleanNimModel } from './api.js';
import { ROOM_STATE_INFO, replySnippet, roomState } from './chat-rich.js';
import {
  closePopover, createComposer, createPlainEngine, fillImages, messageElement, messageSignature, openFileViewer, openLightbox, openReactionPicker, openStatePicker,
} from './chat-ui.js';
import { enableChatFit } from './chat-fit.js';

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);
const pad = (n) => String(n).padStart(2, '0');
const WEEKDAYS = '일월화수목금토';

// 비회원 아이콘 (작은 사람 모양). js/app.js의 것과 같다
const GUEST_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.4" r="2.6"/><path d="M3 13.6c.6-2.6 2.6-4.1 5-4.1s4.4 1.5 5 4.1"/></svg>';
const authorHtml = (name, isGuest) =>
  `${isGuest ? `<span class="guest-mark" title="비회원">${GUEST_ICON}<span class="sr-only">비회원</span></span>` : ''}${esc(name)}`;

export function formatChatTime(iso) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatChatDay(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일`;
}

// 방 상태 이름표. 서식 채팅(R0004 뒤)이면 3단계(입장·마감·종료), 아니면 예전 2단계(열림·마감)
export const roomBadge = (room, rich) => {
  const state = roomState(room);
  if (!rich) return state === 'open' ? '<span class="room-badge open">열림</span>' : '<span class="room-badge closed">🔒 마감</span>';
  return `<span class="room-badge ${state}">${esc(ROOM_STATE_INFO[state].badge)}</span>`;
};

export const liveStatusHtml = '<span class="chat-status" id="chat-status"><span class="dot"></span><span class="label">연결 중…</span></span>';

export function setLiveStatus(root, online) {
  const el = root?.querySelector('#chat-status');
  if (!el) return;
  el.classList.toggle('online', online);
  el.querySelector('.label').textContent = online ? '실시간 연결됨' : '연결이 끊겨 5초마다 확인 중';
}

// 실시간 연결 + 끊겼을 때 5초 확인을 묶어서 관리한다
// root: 연결 표시(#chat-status)가 있는 요소
// every: () => 밀리초. 실시간 알림이 오지 않는 사람(마감·종료 방의 비회원 참가자 등)이 연결과 상관없이 되풀이해 확인할 간격 (0이면 안 함)
export function watchRooms({ api, root, roomId, board, onChange, poll, every }) {
  let closed = false;
  let timer = null;
  let extra = null;
  const startPoll = () => { if (!timer) timer = setInterval(() => { if (!closed) poll().catch(() => {}); }, 5000); };
  const stopPoll = () => { clearInterval(timer); timer = null; };
  const scheduleExtra = () => {
    const ms = every?.() || 0;
    extra = setTimeout(async () => {
      if (closed) return;
      if (ms && !timer) await poll().catch(() => {});
      if (!closed) scheduleExtra();
    }, ms || 5000);
  };
  if (every) scheduleExtra();
  const unsubscribe = api.subscribeRooms({
    roomId,
    board,
    onChange: (row) => { if (!closed) onChange(row); },
    onStatus: (status) => {
      if (closed) return;
      if (status === 'SUBSCRIBED') {
        setLiveStatus(root, true);
        stopPoll();
        poll().catch(() => {}); // 연결되기 전에 바뀐 것 채우기
      } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
        setLiveStatus(root, false);
        startPoll();
      }
    },
  });
  return () => {
    closed = true;
    stopPoll();
    clearTimeout(extra);
    unsubscribe();
  };
}

// ── 채팅 상자 높이 조절 (2026-12-04 사용자 요청 "채팅방 영역의 사이즈를 드레그해서 높이 조절", 작업 로그 33장) ──
export const CHAT_HEIGHT_MIN = 160;
export const CHAT_HEIGHT_STEP = 40;
export const CHAT_HEIGHT_PREFIX = 'ttt-chat-height:';
// 가장 높게: 화면 높이의 90% (화면 높이를 모르면 1200px), 그래도 최소보다는 크게
export const chatHeightMax = (viewport = globalThis.innerHeight) => Math.max(CHAT_HEIGHT_MIN + 80, Math.round((Number(viewport) || 1200) * 0.9));
export const clampChatHeight = (h, viewport) => Math.min(chatHeightMax(viewport), Math.max(CHAT_HEIGHT_MIN, Math.round(Number(h) || 0)));
const storeGet = (k) => { try { return globalThis.localStorage?.getItem(k) ?? null; } catch { return null; } };
const storeSet = (k, v) => { try { if (v == null) globalThis.localStorage?.removeItem(k); else globalThis.localStorage?.setItem(k, v); } catch { /* 저장 못 해도 이번 화면에서는 바뀐다 */ } };

/**
 * 대화 상자(box) 아래 손잡이(handle)를 끌어 높이를 바꾼다. 마우스·손가락(pointer), 키보드 ↑↓(40px), 두 번 누르면 처음(CSS) 높이
 * key: 기억할 이름 (null이면 기억 안 함)
 * limits: () => { boxMin, boxMax } | null — 높이 한도 (js/chat-fit.js가 잰 값. 없으면 예전 한도 CHAT_HEIGHT_MIN ~ 화면의 90%)
 * onUser: 사람이 손으로 바꾸기 시작할 때 (끌기·키보드·두 번 누르기) — auto를 끄는 데 쓴다 (작업 로그 48장)
 * 돌려준 함수를 부르면 정리. 그 함수에 붙은 set(h)(기억하지 않고 높이만)·restore()(마지막으로 직접 정한 높이로)·saved()
 * 높이를 바꿀 때 대화를 맨 아래에서 보고 있었으면 바꾼 뒤에도 맨 아래를 보인다
 */
export function enableChatResize(box, handle, { key = null, onChange = () => {}, limits = null, onUser = () => {} } = {}) {
  if (!box || !handle) return Object.assign(() => {}, { set: () => {}, restore: () => {}, saved: () => null });
  const storeKey = key ? `${CHAT_HEIGHT_PREFIX}${key}` : null;
  const range = () => {
    const l = limits?.();
    return l ? { min: l.boxMin, max: Math.max(l.boxMin, l.boxMax) } : { min: CHAT_HEIGHT_MIN, max: chatHeightMax() };
  };
  const stored = storeKey ? Number(storeGet(storeKey)) : 0;
  let manual = stored > 0 ? stored : null; // 마지막으로 직접 정한 높이 (null = CSS 기본 높이)
  const apply = (h, { save = true } = {}) => {
    const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    const { min, max } = range();
    if (h == null) {
      box.style.removeProperty('height');
      box.style.removeProperty('min-height');
      if (save) { manual = null; if (storeKey) storeSet(storeKey, null); }
    } else {
      const v = Math.min(max, Math.max(min, Math.round(Number(h) || 0)));
      box.style.height = `${v}px`;
      box.style.minHeight = `${min}px`;
      if (save) { manual = v; if (storeKey) storeSet(storeKey, String(v)); }
    }
    if (stick) box.scrollTop = box.scrollHeight;
    handle.setAttribute('aria-valuemin', String(min));
    handle.setAttribute('aria-valuemax', String(max));
    handle.setAttribute('aria-valuenow', String(Math.round(box.getBoundingClientRect().height)));
    onChange();
  };
  if (manual) apply(manual, { save: false });
  else {
    const { min, max } = range();
    handle.setAttribute('aria-valuemin', String(min));
    handle.setAttribute('aria-valuemax', String(max));
  }

  let drag = null;
  const onDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    onUser();
    drag = { y: e.clientY, h: box.getBoundingClientRect().height, id: e.pointerId };
    try { handle.setPointerCapture?.(e.pointerId); } catch { /* 무시 */ }
    handle.classList.add('dragging');
  };
  const onMove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.preventDefault();
    apply(drag.h + (e.clientY - drag.y), { save: false });
  };
  const onUp = (e) => {
    if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
    drag = null;
    handle.classList.remove('dragging');
    apply(box.getBoundingClientRect().height);
  };
  const onKey = (e) => {
    const dir = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (e.key === 'Home' || e.key === 'Escape') { e.preventDefault(); onUser(); apply(null); return; }
    if (!dir) return;
    e.preventDefault();
    onUser();
    apply(box.getBoundingClientRect().height + dir * CHAT_HEIGHT_STEP);
  };
  const onDbl = () => { onUser(); apply(null); };
  handle.addEventListener('pointerdown', onDown);
  handle.addEventListener('pointermove', onMove);
  handle.addEventListener('pointerup', onUp);
  handle.addEventListener('pointercancel', onUp);
  handle.addEventListener('keydown', onKey);
  handle.addEventListener('dblclick', onDbl);
  const stop = () => {
    handle.removeEventListener('pointerdown', onDown);
    handle.removeEventListener('pointermove', onMove);
    handle.removeEventListener('pointerup', onUp);
    handle.removeEventListener('pointercancel', onUp);
    handle.removeEventListener('keydown', onKey);
    handle.removeEventListener('dblclick', onDbl);
  };
  return Object.assign(stop, {
    set: (h) => apply(h, { save: false }),
    restore: () => apply(manual, { save: false }),
    saved: () => manual,
  });
}

export async function mountChatPanel({
  mount, api, roomId, guest = () => ({ token: '', name: '' }), toast = () => {}, loginHref = '#/login', isCurrent = () => true,
  title = null, headingTag = 'h1', compact = false, onGone = null,
  header = true, resizable = true, heightKey, autoFit = true, headExtra = null, beforeSend = null,
} = {}) {
  const id = roomId;
  const chatGuest = () => guest() ?? { token: '', name: '' };
  const loginUrl = () => (typeof loginHref === 'function' ? loginHref() : loginHref);
  const user = await api.currentUser();
  const guestNameNow = user ? '' : String(chatGuest().name ?? '');
  const canSpeak = Boolean(user || guestNameNow); // 로그인했거나 비회원으로 들어왔는지

  // 들어갈 수 없는 방이면 여기서 오류가 난다 (부른 쪽이 안내를 그린다)
  let entry = await api.enterRoom(id, chatGuest());
  let room = entry.room;
  const first = await api.listChat(id, {}, chatGuest());
  const rich = api.chatRichReady();
  if (!isCurrent()) return null;
  const root = typeof mount === 'function' ? mount({ room, entry, rich }) : mount;
  if (!root) return null;

  let alive = true;
  const live = () => alive && isCurrent();
  const messages = new Map(); // 번호 → 메시지
  const drawn = new Map(); // 번호 → { sig, node } (그려 둔 메시지. 바뀌지 않았으면 다시 쓴다)
  let hasMore = first.length >= CHAT_PAGE_SIZE;
  let gone = false; // 방이 마감·종료되어 더 볼 수 없게 됨 (참가자가 아닌 방문자)
  let composer = null; // 서식 입력창
  let stopWatch = null;
  let fit = null; // 높이 한도·auto·속보 띠 (js/chat-fit.js)
  const add = (rows) => rows.forEach((m) => m?.id && messages.set(Number(m.id), m));
  add(first);

  const tag = headingTag === 'h2' ? 'h2' : 'h1';
  root.classList.add('chat-panel');
  root.classList.toggle('compact', Boolean(compact));
  root.classList.toggle('bare', !header);
  // 머리 줄이 없으면(댓글 대신 붙는 채팅) 대화 목록 이름에 제목을 담아 화면 읽기 프로그램이 알 수 있게 한다
  const listLabel = header ? '채팅 메시지' : `${title ?? room.name ?? '채팅'} 메시지`;
  const fitOn = resizable && autoFit !== false;
  root.innerHTML = `
    ${header ? `<div class="board-head chat-room-head">
      <${tag} class="board-title" id="room-title"></${tag}>
      <div class="chat-room-tools">
        ${liveStatusHtml}
        <span id="room-toggle-wrap"></span>
        ${headExtra ? '<span class="chat-room-extra" id="chat-room-extra"></span>' : ''}
      </div>
    </div>` : ''}
    ${isNimRoom(room) ? `<div class="chat-nim-note"><span>🤖 NVIDIA NIM 모델이 답하는 방이에요. 대화 내용이 NVIDIA로 전송돼요. 관리자만 대화할 수 있어요.</span>${user?.isAdmin ? '<label class="chat-nim-model">모델 <select id="chat-nim-model" aria-label="답할 NIM 모델"><option value="">기본 모델</option></select></label>' : ''}</div>` : ''}
    <div class="chat-box${rich ? ' rich' : ''}" id="chat-box">
      <div class="chat-more"><button class="btn btn-small" type="button" id="chat-more" hidden>이전 대화 더 보기</button></div>
      <ol class="chat-list" id="chat-list" role="log" aria-label="${esc(listLabel)}"></ol>
      <p class="chat-empty" id="chat-empty">아직 메시지가 없어요. 첫 인사를 남겨 보세요!</p>
      <p class="chat-nim-wait" id="chat-nim-wait" hidden role="status">NIM이 답하는 중…</p>
      <div class="chat-drop" id="chat-drop" hidden>여기에 놓으면 첨부돼요</div>
    </div>
    ${resizable ? `<div class="chat-resize-row"><div class="chat-resize" id="chat-resize" role="separator" aria-orientation="horizontal" aria-label="채팅 높이 조절 (끌거나 위아래 화살표, 두 번 누르면 처음 높이)" title="끌어서 높이 조절 (두 번 누르면 처음 높이)" tabindex="0"><span aria-hidden="true"></span></div><span class="chat-fit-tools">${fitOn ? '<button type="button" class="chat-auto" id="chat-auto" aria-pressed="true" aria-label="채팅창 높이 자동 맞춤 (auto)"><span class="chat-auto-label">auto</span><span class="chat-auto-track" aria-hidden="true"><span class="chat-auto-knob"></span></span></button>' : ''}</span></div>` : ''}
    <div id="chat-foot"></div>`;

  const extraSlot = root.querySelector('#chat-room-extra');
  if (extraSlot) headExtra({ slot: extraSlot, room, user });

  const box = root.querySelector('#chat-box');
  const list = root.querySelector('#chat-list');
  const moreBtn = root.querySelector('#chat-more');
  const foot = root.querySelector('#chat-foot');
  const nearBottom = () => box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const maxId = () => Math.max(0, ...messages.keys());
  const state = () => roomState(room);
  // 지금 글을 쓸 수 있는지: 참가자이고 종료가 아님 (예전 방식: 열린 방의 참가자)
  // NIM 봇 방(R0022)은 관리자만 쓴다 (봇을 부를 수 있는 사람이 관리자뿐이라서. 2026-12-09 사용자 결정 "나 혼자 쓸 거야")
  const nimBlocked = () => isNimRoom(room) && !user?.isAdmin;
  const canWrite = () => canSpeak && entry.joined && state() !== 'ended' && (rich || state() === 'open') && !nimBlocked();
  // 반응을 남길 수 있는지 (서식 채팅만): 입장 방은 말할 수 있는 누구나, 마감 방은 참가자
  const canReact = () => rich && canSpeak && (state() === 'open' || (state() === 'closed' && entry.joined));
  // 답글을 달 수 있는지 (서식 채팅에서 글을 쓸 수 있을 때)
  const canReply = (m) => rich && canWrite() && m.format !== 'system';
  const canDelete = (m) => (rich
    ? Boolean(user?.isAdmin) || (m.mine && m.format !== 'system' && state() !== 'ended')
    : m.mine && state() === 'open');

  const closedNote = () => {
    const s = state();
    if (nimBlocked() && s === 'open') return 'NIM 봇 방은 관리자만 대화할 수 있어요.';
    if (!rich) return `마감된 방이에요. 새로운 사람은 들어올 수 없고, 참가자는 대화를 볼 수만 있어요.${entry.joined ? ' 다시 대화하려면 “방 열기”를 눌러 주세요.' : ''}`;
    if (s === 'ended') return `종료된 방이에요. 참가자는 지난 대화를 볼 수만 있어요.${entry.can_manage ? ' 다시 대화하려면 “방 상태”에서 입장이나 마감으로 바꿔 주세요.' : ''}`;
    return '마감된 방이에요. 참가자만 대화할 수 있어요. 관리자는 대화를 볼 수 있지만, 참가자가 아니라서 쓸 수 없어요.';
  };

  // 첨부 올리기: 사진은 줄이고 메타 정보를 다시 넣은 JPEG로(글쓰기 편집기와 같은 방식), 일반 파일은 그대로
  async function uploadFile(file, { kind, name }) {
    if (kind === 'image') {
      const { prepareImage } = await import('./image-upload.js');
      const prepared = await prepareImage(file);
      const up = await api.uploadChatFile(prepared.blob, 'image');
      return { path: up.path, kind: 'image', name: `${name.replace(/\.[^.]*$/, '') || '사진'}.jpg`, width: prepared.width, height: prepared.height, size: prepared.bytes };
    }
    const up = await api.uploadChatFile(file, 'file');
    return { path: up.path, kind: 'file', name, size: file.size };
  }

  // 서식 입력창 만들기 (서식 편집기를 못 불러오면 일반 글상자로)
  async function mountComposer() {
    foot.innerHTML = '<p class="chat-closed chat-loading">입력창을 준비하는 중…</p>';
    let rich_ = null;
    try {
      rich_ = await import('./chat-composer.js');
    } catch { /* 일반 글상자로 */ }
    if (gone || !live() || !canWrite() || composer) return;
    const writerNode = document.createElement('strong');
    writerNode.innerHTML = user ? esc(user.name) : authorHtml(guestNameNow, true);
    composer = createComposer({
      writerNode,
      tools: rich_?.FORMAT_TOOLS ?? null,
      makeEngine: (opts) => (rich_ ? rich_.createRichEngine(opts) : createPlainEngine(opts)),
      upload: uploadFile,
      send: async ({ text, html, files, replyTo }) => {
        const content = await applyBeforeSend(text);
        await api.sendChat(id, { content, html: content === text ? html : null, files, replyTo }, chatGuest());
        await fetchNew();
        drawMessages({ stick: true });
        askNim();
      },
      toast,
    });
    // 마감 방이어도 입력창 위 안내 줄은 두지 않는다 (사용자 요청 2026-12-03 "채팅방 마감된 방 안내는 지워줘", 작업 로그 18장).
    // 마감은 방 머리의 🔒 마감 이름표와 "방을 마감했어요" 알림 줄로 알 수 있다
    foot.replaceChildren(composer.root);
  }
  function dropComposer() {
    composer?.destroy();
    composer = null;
  }

  // 방 이름·상태·상태 바꾸기 단추·입력창 (방 정보가 바뀔 때마다 다시 그림)
  function drawRoom() {
    const titleEl = root.querySelector('#room-title');
    if (titleEl) titleEl.innerHTML = `${esc(title ?? room.name)} ${roomBadge(room, rich)}<span class="board-total">참가자 ${room.participant_count}명</span>`;
    const wrap = root.querySelector('#room-toggle-wrap');
    if (!wrap) { /* 머리 줄 없음: 상태 바꾸기 단추도 없다 */ } else if (rich) {
      wrap.innerHTML = entry.can_manage
        ? '<button class="btn btn-small" type="button" id="room-state" aria-haspopup="menu">⚙ 방 상태</button>'
        : '';
    } else {
      wrap.innerHTML = entry.joined
        ? `<button class="btn btn-small" type="button" id="room-toggle">${state() === 'open' ? '🔒 방 닫기' : '방 열기'}</button>`
        : '';
    }
    const hadFocus = foot.contains(document.activeElement);
    if (!canWrite()) {
      dropComposer();
      foot.innerHTML = state() !== 'open' || nimBlocked()
        ? `<p class="chat-closed">${esc(closedNote())}</p>`
        : `<a class="comment-login" href="${esc(loginUrl())}">로그인하거나 비회원으로 들어와서 대화에 참여해 보세요 ›</a>`;
    } else if (rich) {
      if (!composer) mountComposer();
    } else if (!foot.querySelector('#chat-form')) {
      foot.innerHTML = `<form class="chat-form" id="chat-form" autocomplete="off">
          <span class="writer-info"><strong>${user ? esc(user.name) : authorHtml(guestNameNow, true)}</strong></span>
          <input class="input" name="content" maxlength="${LIMITS.chat}" placeholder="메시지를 입력하세요" aria-label="메시지" required>
          <button class="btn btn-primary" type="submit">보내기</button>
        </form>
        <p class="error" id="chat-error"></p>`;
      foot.querySelector('#chat-form').addEventListener('submit', onSend);
      if (hadFocus) foot.querySelector('input').focus();
    }
  }

  // 답글의 원글 찾기: 불러온 메시지에 없으면 서버에서 하나만 받아 둔다 (번호 → 메시지 | null(없음))
  const replyCache = new Map();
  const replyLoading = new Set();
  function replyInfo(replyId) {
    const n = Number(replyId);
    const found = messages.get(n) ?? replyCache.get(n);
    if (found) return { state: 'ok', author: found.author, snippet: replySnippet(found) };
    if (replyCache.has(n)) return { state: 'gone' };
    if (!replyLoading.has(n)) {
      replyLoading.add(n);
      api.getChatMessage(id, n, chatGuest())
        .then((m) => { replyCache.set(n, m ?? null); })
        .catch(() => { replyCache.set(n, null); })
        .finally(() => { replyLoading.delete(n); if (!gone && live()) drawMessages(); });
    }
    return { state: 'loading' };
  }

  const messageCtx = (m) => ({
    authorNode: (name, isGuest) => {
      const span = document.createElement('span');
      span.innerHTML = authorHtml(name, isGuest);
      return span;
    },
    timeText: formatChatTime,
    canDelete: canDelete(m),
    canReact: canReact() && m.format !== 'system',
    canReply: canReply(m),
    replyInfo,
  });

  // 메시지 목록을 그린다. 바뀌지 않은 메시지는 그려 둔 요소를 다시 쓴다 (사진이 깜빡이지 않게). stick이면 맨 아래로 내린다
  function drawMessages({ stick = false } = {}) {
    const rows = [...messages.values()].sort((a, b) => a.id - b.id);
    const nodes = [];
    const seen = new Set();
    let lastDay = '';
    for (const m of rows) {
      const day = formatChatDay(m.created_at);
      if (day !== lastDay) {
        const divider = document.createElement('li');
        divider.className = 'chat-day';
        divider.appendChild(Object.assign(document.createElement('span'), { textContent: day }));
        nodes.push(divider);
        lastDay = day;
      }
      const ctx = messageCtx(m);
      const sig = messageSignature(m, [ctx.canDelete, ctx.canReact, ctx.canReply, m.replyTo ? replyInfo(m.replyTo) : null]);
      let hit = drawn.get(m.id);
      if (!hit || hit.sig !== sig) {
        hit = { sig, node: messageElement(m, ctx) };
        drawn.set(m.id, hit);
      }
      seen.add(m.id);
      nodes.push(hit.node);
    }
    for (const key of [...drawn.keys()]) if (!seen.has(key)) drawn.delete(key);
    list.replaceChildren(...nodes);
    fit?.refresh(); // 한 줄 높이(최소 높이)가 바뀌었을 수 있다
    root.querySelector('#chat-empty').hidden = rows.length > 0;
    moreBtn.hidden = !hasMore;
    if (stick) box.scrollTop = box.scrollHeight;
    // 사진에 서명 주소를 넣는다 (볼 수 없는 사진은 자리 표시만)
    if (rich) fillImages(list, (paths) => api.chatFileUrls(paths), { local: (path) => api.localChatFile(path), fallback: (path) => api.downloadChatFile(path) }).then(() => { if (stick && live()) box.scrollTop = box.scrollHeight; }).catch(() => {});
  }

  // NIM 봇 방: 관리자가 보낸 뒤 봇의 답을 부른다. 답을 기다리는 동안은 다시 부르지 않는다
  // (보낸 글은 다음 부름 때 함께 읽히므로, 기다리는 동안 보낸 글도 답에 들어간다)
  // 모델 고르기 (관리자, 이 기기에 기억 ttt-nim-model). 목록은 함수가 NVIDIA에서 받아 온다
  const NIM_MODEL_KEY = 'ttt-nim-model';
  const modelSelect = root.querySelector('#chat-nim-model');
  const savedModel = () => { try { return cleanNimModel(localStorage.getItem(NIM_MODEL_KEY)); } catch { return ''; } };
  const pickedModel = () => cleanNimModel(modelSelect?.value ?? '');
  if (modelSelect) {
    const keep = savedModel();
    if (keep) modelSelect.add(new Option(keep.split('/').pop(), keep, true, true));
    modelSelect.addEventListener('change', () => {
      try { if (pickedModel()) localStorage.setItem(NIM_MODEL_KEY, pickedModel()); else localStorage.removeItem(NIM_MODEL_KEY); } catch { /* 기억 못 해도 지금 화면에서는 쓴다 */ }
    });
    api.nimModels(id).then(({ models, default: def }) => {
      if (!live() || !models.length) return;
      const now = pickedModel();
      modelSelect.replaceChildren(...models.map((m) => new Option(m === def ? `${m} (기본)` : m, m)));
      modelSelect.value = models.includes(now) ? now : def;
    }).catch((err) => { if (live()) modelSelect.title = err.message; });
  }

  let nimBusy = false;
  let nimAgain = false;
  async function askNim() {
    if (!isNimRoom(room) || !user?.isAdmin) return;
    if (nimBusy) { nimAgain = true; return; }
    nimBusy = true;
    const wait = root.querySelector('#chat-nim-wait');
    if (wait) wait.hidden = false;
    if (nearBottom()) box.scrollTop = box.scrollHeight;
    try {
      await api.askNim(id, pickedModel());
    } catch (err) {
      if (live()) toast(err.message);
    } finally {
      nimBusy = false;
      if (wait) wait.hidden = true;
    }
    if (gone || !live()) return;
    try { await fetchNew(); } catch { /* 실시간 알림으로도 온다 */ }
    if (nimAgain) { nimAgain = false; askNim(); }
  }

  // 마지막으로 받은 메시지 다음부터 새 메시지를 가져온다
  async function fetchNew() {
    const last = maxId();
    const rows = last ? await api.listChat(id, { afterId: last, limit: 500 }, chatGuest())
      : await api.listChat(id, {}, chatGuest());
    if (gone || !live() || !rows.length) return;
    const stick = nearBottom() || rows.some((m) => m.mine);
    add(rows);
    drawMessages({ stick });
    fit?.messages(rows); // 접혀 있으면 남이 새로 쓴 글을 속보 띠로
  }

  // 누가 메시지를 지웠거나 반응을 눌렀을 때: 보고 있던 범위를 다시 받아온다
  async function reloadLoaded() {
    const min = Math.min(...messages.keys());
    const rows = Number.isFinite(min)
      ? await api.listChat(id, { afterId: min - 1, limit: 500 }, chatGuest())
      : await api.listChat(id, {}, chatGuest());
    if (gone || !live()) return;
    const stick = nearBottom();
    messages.clear();
    replyCache.clear(); // 지워진 원글이 있을 수 있다
    add(rows);
    drawMessages({ stick });
  }

  // 답글의 원글로 가기: 불러오지 않은 옛 메시지면 원글부터 지금 보이는 곳까지 이어서 받아 온다 (최대 2000개)
  async function jumpTo(target) {
    const n = Number(target);
    if (!messages.has(n)) {
      let after = n - 1;
      const min = Math.min(...messages.keys());
      for (let i = 0; i < 4 && (!Number.isFinite(min) || after < min - 1); i += 1) {
        const rows = await api.listChat(id, { afterId: after, limit: 500 }, chatGuest());
        if (gone || !live()) return;
        if (!rows.length) break;
        add(rows);
        after = Math.max(...rows.map((m) => Number(m.id)));
        if (rows.length < 500) break;
      }
      hasMore = true; // 원글보다 오래된 대화가 더 있을 수 있다 ("이전 대화 더 보기"가 확인한다)
      drawMessages();
    }
    const node = list.querySelector(`.chat-msg[data-id="${n}"]`);
    if (!node) return toast('원글을 찾을 수 없어요. 삭제된 메시지일 수 있어요.');
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node.classList.remove('flash');
    void node.offsetWidth; // 같은 원글을 다시 눌러도 깜빡이게
    node.classList.add('flash');
    setTimeout(() => node.classList.remove('flash'), 2000);
  }

  const GONE_TEXT = '방이 마감되어 더 볼 수 없어요. 이미 참가한 사람만 들어갈 수 있어요.';
  function showGone() {
    gone = true;
    fit?.destroy();
    fit = null;
    stopWatch?.();
    stopWatch = null;
    dropComposer();
    closePopover();
    if (onGone) onGone(GONE_TEXT);
    else root.innerHTML = `<div class="empty"><p>${esc(GONE_TEXT)}</p></div>`;
  }

  // 방 정보가 바뀌었을 때 (실시간 알림 또는 되풀이 확인). nextEntry: 방금 서버에서 다시 받은 내 자격 (없으면 상태가 바뀔 때 다시 받는다)
  async function applyRoom(next, nextEntry) {
    if (gone) return;
    const prev = room;
    const prevState = roomState(prev);
    room = { ...room, ...next };
    // 알림에 상태 칸이 없으면(예전 방식) 열림 여부로 맞추고, 그것도 없으면 그대로 둔다
    room.state = next.state || next.is_open !== undefined ? roomState({ state: next.state, is_open: next.is_open }) : prevState;
    room.is_open = room.state === 'open';
    if (nextEntry) entry = nextEntry;
    else if (prevState !== room.state) {
      // 상태가 바뀌면 내 자격(쓸 수 있는지·볼 수 있는지)도 달라진다 → 서버에 다시 묻는다
      try {
        entry = await api.enterRoom(id, chatGuest());
        room = { ...room, ...entry.room };
      } catch (err) {
        if (/마감|종료|찾을 수 없/.test(err.message)) return showGone();
      }
      if (gone || !live()) return;
    }
    if (state() !== 'open' && !entry.joined && !entry.can_manage) return showGone(); // 참가자가 아닌 방문자가 보던 방이 마감·종료됨
    if (prevState !== state() || prev.participant_count !== room.participant_count || prev.name !== room.name) {
      drawRoom();
      if (prevState !== state()) {
        drawMessages(); // 삭제·반응 단추 보이기/숨기기
        toast(rich
          ? { open: '방이 다시 열렸어요. 누구나 들어올 수 있어요.', closed: '방이 마감됐어요. 새로운 사람은 들어올 수 없어요.', ended: '대화가 종료됐어요. 이제 읽기만 할 수 있어요.' }[state()]
          : state() === 'open' ? '방이 다시 열렸어요.' : '방이 마감됐어요. 이제 읽기만 할 수 있어요.');
      }
    }
    if (room.delete_version !== prev.delete_version) await reloadLoaded();
    if (room.last_message_id > maxId()) await fetchNew();
  }

  // 서버에서 방 정보와 내 자격을 다시 받아 맞춘다
  async function refreshRoom() {
    let next;
    try {
      next = await api.enterRoom(id, chatGuest());
    } catch (err) {
      if (!gone && live() && /마감|종료|찾을 수 없/.test(err.message)) showGone();
      return;
    }
    if (gone || !live()) return;
    await applyRoom(next.room, next);
  }

  drawRoom();
  drawMessages({ stick: true });

  stopWatch = watchRooms({
    api,
    root,
    roomId: id,
    onChange: (row) => applyRoom(row).catch(() => {}),
    poll: refreshRoom,
    // 회원이 아니면(비회원·방문자) 마감·종료 방의 실시간 알림을 받지 못한다 (서버 읽기 규칙) → 되풀이해 확인한다
    every: rich && !user ? () => (state() === 'open' ? 15000 : 5000) : null,
  });

  // 이전 대화 더 보기: 보고 있던 위치를 그대로 유지한다
  moreBtn.addEventListener('click', async () => {
    try {
      moreBtn.disabled = true;
      const older = await api.listChat(id, { beforeId: Math.min(...messages.keys()) }, chatGuest()).finally(() => { moreBtn.disabled = false; });
      if (gone || !live()) return;
      hasMore = older.length >= CHAT_PAGE_SIZE;
      const prevHeight = box.scrollHeight;
      add(older);
      drawMessages();
      box.scrollTop += box.scrollHeight - prevHeight;
    } catch (err) {
      toast(err.message);
    }
  });

  // 단추를 누른 뒤 서버 응답을 기다리는 동안 다시 누르지 못하게 한다
  const withBusy = async (button, fn) => {
    if (button) button.disabled = true;
    try { return await fn(); } finally { if (button) button.disabled = false; }
  };

  // 방 상태 바꾸기 (서식 채팅: 입장·마감·종료 가운데 고르기 / 예전 방식: 열기·닫기)
  root.querySelector('#room-toggle-wrap')?.addEventListener('click', async (e) => {
    const stateBtn = e.target.closest('#room-state');
    if (stateBtn) {
      openStatePicker(stateBtn, {
        current: state(),
        onPick: async (next) => {
          const ask = { closed: '방을 마감할까요?\n새로운 사람은 들어올 수 없고, 참가자는 계속 대화할 수 있어요.\n마감한 방은 참가자와 관리자에게만 보여요.', ended: '대화를 종료할까요?\n아무도 새 메시지를 보낼 수 없고, 참가자는 지난 대화를 볼 수만 있어요.\n나중에 다시 열 수 있어요.' }[next];
          if (ask && !confirm(ask)) return;
          try {
            await withBusy(stateBtn, () => api.setRoomState(id, next, chatGuest()));
            await refreshRoom();
          } catch (err) {
            toast(err.message);
          }
        },
      });
      return;
    }
    const btn = e.target.closest('#room-toggle');
    if (!btn) return;
    const open = state() !== 'open';
    if (!open && !confirm('방을 닫을까요?\n새로운 사람은 들어올 수 없고, 참가자도 대화를 볼 수만 있어요.')) return;
    try {
      await withBusy(btn, () => api.setRoomOpen(id, open, chatGuest()));
      await refreshRoom();
    } catch (err) {
      toast(err.message);
    }
  });

  // 메시지 안의 단추들: 삭제, 반응, 답글, 원글로 가기, 사진 크게 보기, 파일 보기
  list.addEventListener('click', async (e) => {
    const replyBtn = e.target.closest('[data-reply-open]');
    if (replyBtn) {
      const m = messages.get(Number(replyBtn.dataset.replyOpen));
      if (m && composer) composer.setReply({ id: m.id, author: m.author, snippet: replySnippet(m) });
      return;
    }
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      try { await jumpTo(jump.dataset.jump); } catch (err) { toast(err.message); }
      return;
    }
    const del = e.target.closest('[data-delete-chat]');
    if (del) {
      if (!confirm('이 메시지를 삭제할까요?')) return;
      const msgId = Number(del.dataset.deleteChat);
      try {
        await withBusy(del, () => api.deleteChat(msgId, chatGuest()));
        messages.delete(msgId);
        drawMessages();
      } catch (err) {
        toast(err.message);
      }
      return;
    }
    const react = async (msgId, emoji, btn) => {
      try {
        await withBusy(btn, () => api.reactChat(msgId, emoji, chatGuest()));
        await reloadLoaded();
      } catch (err) {
        toast(err.message);
      }
    };
    const chip = e.target.closest('[data-react]');
    if (chip) return react(Number(chip.dataset.id), chip.dataset.react, chip);
    const opener = e.target.closest('[data-react-open]');
    if (opener) return openReactionPicker(opener, (emoji) => react(Number(opener.dataset.reactOpen), emoji, null));
    const image = e.target.closest('[data-image]');
    if (image) {
      const img = image.querySelector('img');
      if (!img?.src || image.classList.contains('locked')) return;
      return openLightbox({ url: img.src, name: image.dataset.name, getBlob: () => api.downloadChatFile(image.dataset.image), from: image });
    }
    const file = e.target.closest('[data-file]');
    if (file) {
      openFileViewer({ name: file.dataset.name, size: Number(file.dataset.size) || 0, getBlob: () => api.downloadChatFile(file.dataset.file), from: file });
    }
  });

  // 파일을 대화 창에 끌어 놓으면 첨부한다 (서식 채팅에서 글을 쓸 수 있을 때만)
  if (rich) {
    const drop = root.querySelector('#chat-drop');
    const hasFiles = (e) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    box.addEventListener('dragover', (e) => {
      if (!hasFiles(e) || !composer) return;
      e.preventDefault();
      drop.hidden = false;
    });
    box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) drop.hidden = true; });
    box.addEventListener('drop', (e) => {
      drop.hidden = true;
      if (!hasFiles(e) || !composer) return;
      e.preventDefault();
      composer.addFiles(e.dataTransfer.files);
    });
  }

  // 대화 상자 높이 조절 (끌기·키보드). 바꾼 높이는 이 기기에 기억한다
  // 높이 한도(입력칸까지 포함한 채팅창 전체가 화면 안)·auto·속보 띠는 js/chat-fit.js (작업 로그 48장). 끌거나 키보드로 바꾸면 auto가 꺼진다
  const sizeKey = heightKey === undefined ? (compact ? 'compact' : 'room') : heightKey;
  const stopResize = resizable ? enableChatResize(box, root.querySelector('#chat-resize'), {
    key: sizeKey,
    limits: () => fit?.limits() ?? null,
    onUser: () => fit?.manual(),
    onChange: () => fit?.changed(),
  }) : () => {};
  if (resizable) {
    fit = enableChatFit({
      root, box, list, resize: stopResize, key: sizeKey,
      button: fitOn ? root.querySelector('#chat-auto') : null,
      autoDefault: autoFit !== 'off',
    });
  }

  // 보내기 직전에 바깥(게임)이 글을 바꿀 기회 (beforeSend). 게임 쪽 실수로 채팅이 막히지 않게 잘못되면 원래 글
  async function applyBeforeSend(text) {
    if (typeof beforeSend !== 'function' || typeof text !== 'string' || !text.trim()) return text;
    try {
      const out = await beforeSend(text);
      return typeof out === 'string' && out.trim() ? out : text;
    } catch { return text; }
  }

  // 보내기 — 예전 방식의 한 줄 입력창 (Enter 키로도 보내진다)
  async function onSend(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const input = form.elements.content;
    const errorEl = root.querySelector('#chat-error');
    try {
      await withBusy(form.querySelector('button[type=submit]'), async () => {
        await api.sendChat(id, { content: await applyBeforeSend(input.value) }, chatGuest());
        await fetchNew();
      });
      askNim();
      input.value = '';
      errorEl.textContent = '';
      drawMessages({ stick: true });
    } catch (err) {
      errorEl.textContent = err.message;
    }
    input.focus();
  }

  return {
    root,
    rich,
    room: () => room,
    entry: () => entry,
    fit: () => fit,
    destroy() {
      alive = false;
      fit?.destroy();
      fit = null;
      stopResize();
      stopWatch?.();
      stopWatch = null;
      dropComposer();
      closePopover();
    },
  };
}
