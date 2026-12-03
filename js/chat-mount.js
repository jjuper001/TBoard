// 채팅 모듈: 채팅 키 하나로 어디에나 채팅창을 붙인다 (2026-12-03 사용자 지시 "채팅창은 게시글·채팅방·게임에 들어갈 수 있기 때문에
// 하나의 모듈처럼 채팅키로 붙일 수 있도록", 작업 로그 31장, 설계 docs/chat-module/design.md)
// - 채팅 화면 자체(방 이름·상태, 메시지, 서식 입력창·첨부·이모지·답글, 방 상태 3단계, 실시간)는 js/chat-panel.js의 mountChatPanel이 그린다.
//   이 파일은 그 앞뒤를 맡는다: 채팅 키 → 채팅 고유번호 찾기, Supabase 연결·비회원 정보·알림·로그인 주소의 기본값,
//   css/chat.css 불러오기, 그리고 **채팅을 붙일 수 없을 때 그 자리에 이유를 보여 주기** (조용히 사라지지 않는다)
// - 게시판 화면(js/app.js)과 게임 화면(TGame, 개발 서버 game/)이 같은 파일을 쓴다. 게임은 사이트 맨 위의 이 파일을 그대로 import한다
//   (복사하지 않는다 → 게시판이 고치면 게임도 같이 바뀐다). 그래서 이 파일과 여기서 부르는 파일은 게시판 화면의 전역 상태·주소 이동에 기대지 않는다
//
// 채팅 키 (chatKey)
//   12, '12', 'chat:12'   채팅 고유번호(= 채팅방 번호) 그대로
//   'post:34'             글 34에 붙은 채팅 (서버 post_chat_id, DB 변경 R0009 뒤)
//   'arcade:TETRIS1'      같이 하기 방 이름의 오락실 글에 붙은 채팅 (오락실 글 아래 채팅 = 게임 화면 아래 채팅, 같은 고유번호)
//                         기본은 찾기만 한다 (api.findArcadeChat: 글 테이블을 읽기만 → R0011 없이도, 로그인 없이도 됨).
//                         create: true면 없을 때 오락실 글을 만든다 (api.arcadeRoomChat: 회원·이름 있는 비회원만)
//
// 쓰는 법
//   import { mountChat } from '<사이트 맨 위>/js/chat-mount.js';
//   const chat = mountChat(box, { chatKey: 'arcade:TETRIS1', supabase: client, title: '방 채팅', compact: true });
//   await chat.ready;      // → 'ready' | 'missing' | 'unavailable' | 'gone' | 'error' (던지지 않는다)
//   chat.retry();          // 'missing'이었으면 다시 찾아 붙인다 (예: 게임이 시작돼 오락실 글이 생긴 뒤). 붙어 있으면 아무것도 안 함
//   chat();                // = chat.destroy() 정리 (실시간 연결·입력창·떠 있는 창). 여러 번 불러도 된다
//   chat.state / chat.chatId / chat.postId
//
// 선택 인자 (모두 생략할 수 있다)
//   chatKey | chatId | postId | arcadeRoom   어느 채팅인지 (chatKey가 우선)
//   api        createApi(client) 결과 (게시판처럼 이미 있으면). 없으면 supabase로 만든다
//   supabase   supabase-js 연결 (createClient 결과). api도 supabase도 없으면 window.supabase + js/config.js로 하나 만든다
//   guest      () => ({ token, name }) 비회원 기기 열쇠와 들어와 있는 이름. 기본은 게시판과 같은 localStorage 값을 읽기만
//              (ttt-guest-token, ttt-guest-name — 비회원 이름은 게시판 로그인 화면에서 정한다)
//   toast      (글) => 잠깐 보이는 알림. 기본은 화면 아래 작은 알림 (.chat-mount-toast)
//   loginHref  로그인 화면 주소 (글자 또는 () => 글자). 기본은 게시판 로그인 화면(사이트 맨 위 #/login, 비회원 탭이 먼저)
//   title, headingTag('h2' 기본), compact(true 기본), onGone   → mountChatPanel에 그대로
//   create     'arcade:' 키에서 글이 없으면 만들지 (기본 false)
//   css        chat.css를 불러올지 (기본 true. 이미 있으면 다시 넣지 않는다)
//   isCurrent  () => 아직 이 화면인지 (게시판 주소 이동용. 기본 늘 true)
//   texts      { loading, missing, unavailable, gone, goneLive, error } 안내 글 바꾸기 (goneLive: 보던 중에 마감·종료됐을 때, 없으면 패널이 준 글)
//   renderNote (box, 글, 상태) => 안내를 직접 그리기 (기본은 제목 + 안내 한 줄)
//   onState    (상태, { chatId, postId, text }) => 상태가 바뀔 때마다
import { createApi, arcadeRoomName } from './api.js';
import { mountChatPanel } from './chat-panel.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const CHAT_STATES = ['loading', 'ready', 'missing', 'unavailable', 'gone', 'error'];
export const GUEST_TOKEN_KEY = 'ttt-guest-token';
export const GUEST_NAME_KEY = 'ttt-guest-name';

export const DEFAULT_TEXTS = {
  loading: '채팅을 불러오는 중…',
  missing: '채팅 준비 중이에요. 이 방의 오락실 글이 아직 없어요 (방 이름을 적어 만든 방이나 게임을 시작한 방에 채팅이 열려요).',
  unavailable: '채팅 준비 중이에요. 아직 이 사이트에서 글에 붙는 채팅을 쓸 수 없어요 (DB 변경 R0009·R0010 적용 뒤에 열려요).',
  gone: '이 채팅은 마감되었거나 종료됐어요. 이미 참가한 사람만 볼 수 있어요.',
  error: '채팅을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.',
};

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);

/**
 * 채팅 키 → { kind: 'chat'|'post'|'arcade', id?, room? } (알 수 없으면 null)
 * 숫자·'chat:N'·'post:N'·'arcade:방 이름'. 방 이름은 같이 하기 방 이름 규칙(arcadeRoomName)으로 다듬는다
 */
export function parseChatKey(key) {
  if (key == null) return null;
  if (typeof key === 'object') {
    if (key.chatId != null) return parseChatKey(`chat:${key.chatId}`);
    if (key.postId != null) return parseChatKey(`post:${key.postId}`);
    if (key.arcadeRoom != null) return parseChatKey(`arcade:${key.arcadeRoom}`);
    return null;
  }
  const s = String(key).trim();
  const m = /^(?:(chat|post|arcade):)?(.*)$/s.exec(s);
  const kind = m[1] ?? 'chat';
  const rest = m[2].trim();
  if (kind === 'arcade') {
    const room = arcadeRoomName(rest);
    return room ? { kind, room } : null;
  }
  if (!/^\d{1,15}$/.test(rest)) return null;
  const id = Number(rest);
  return id > 0 ? { kind, id } : null;
}

/**
 * 채팅 키 → { state, chatId, postId, room } (던지지 않는다)
 * state: 'ready'(번호 있음) | 'missing'(그 글·방의 채팅이 아직 없음) | 'unavailable'(글에 붙는 채팅을 못 쓰는 DB) | 'error'
 */
export async function resolveChatKey(api, key, { create = false, guest } = {}) {
  const k = parseChatKey(key);
  if (!k) return { state: 'error', chatId: null, postId: null, text: '채팅 키가 올바르지 않아요.' };
  try {
    if (k.kind === 'chat') return { state: 'ready', chatId: k.id, postId: null };
    if (k.kind === 'post') {
      if (!(await api.postTypesCheck())) return { state: 'unavailable', chatId: null, postId: k.id };
      const chatId = await api.postChatId(k.id);
      return chatId ? { state: 'ready', chatId, postId: k.id } : { state: 'missing', chatId: null, postId: k.id };
    }
    // arcade: 찾기만 → 없고 create면 만든다
    if (!(await api.postTypesCheck())) return { state: 'unavailable', chatId: null, postId: null, room: k.room };
    const found = await api.findArcadeChat(k.room);
    if (found?.chatId) return { state: 'ready', chatId: found.chatId, postId: found.postId, room: k.room };
    if (create) {
      const made = await api.arcadeRoomChat(k.room, guest?.());
      if (made?.chatId) return { state: 'ready', chatId: made.chatId, postId: made.postId, room: k.room };
    }
    return { state: 'missing', chatId: null, postId: found?.postId ?? null, room: k.room };
  } catch (err) {
    return { state: 'error', chatId: null, postId: null, text: err?.message || DEFAULT_TEXTS.error };
  }
}

// ── 기본값 ──

// 게시판과 같은 비회원 값 (읽기만. 열쇠·이름은 게시판 로그인 화면이 만든다)
export function storageGuest(storage = globalThis.localStorage) {
  const read = (k) => { try { return storage?.getItem(k) ?? ''; } catch { return ''; } };
  return () => ({ token: read(GUEST_TOKEN_KEY), name: read(GUEST_NAME_KEY) });
}

// 사이트 맨 위 기준 주소 (이 파일 = <사이트>/js/chat-mount.js)
export const siteUrl = (path) => new URL(`../${path}`, import.meta.url).href;
export const defaultLoginHref = () => siteUrl('#/login');

let defaultClient = null;
function makeDefaultClient() {
  if (defaultClient) return defaultClient;
  const sb = globalThis.window?.supabase;
  if (!sb?.createClient) throw new Error('Supabase 연결이 없어요 (supabase 또는 api를 넘겨 주세요).');
  defaultClient = sb.createClient(SUPABASE_URL, SUPABASE_KEY);
  return defaultClient;
}

// chat.css를 한 번만 넣는다 (게시판 index.html처럼 이미 있으면 그대로)
export function ensureChatCss(doc = globalThis.document) {
  if (!doc?.head) return;
  const href = siteUrl('css/chat.css');
  const has = [...doc.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === href || l.id === 'tboard-chat-css');
  if (has) return;
  const link = doc.createElement('link');
  link.id = 'tboard-chat-css';
  link.rel = 'stylesheet';
  link.href = href;
  doc.head.appendChild(link);
}

function defaultToast(doc = globalThis.document) {
  let timer = 0;
  return (text) => {
    if (!doc?.body) return;
    let el = doc.querySelector('.chat-mount-toast');
    if (!el) {
      el = doc.createElement('p');
      el.className = 'chat-mount-toast';
      el.setAttribute('role', 'status');
      doc.body.appendChild(el);
    }
    el.textContent = text;
    el.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { el.hidden = true; }, 2500);
  };
}

function defaultNote(box, text, state, { title, headingTag }) {
  const tag = headingTag === 'h1' ? 'h1' : 'h2';
  box.innerHTML = `${title ? `<${tag} class="comments-title chat-mount-title">${esc(title)}</${tag}>` : ''}<p class="post-chat-note chat-mount-note" data-state="${esc(state)}">${esc(text)}</p>`;
}

/**
 * 채팅창 붙이기. box = 채팅을 그릴 빈 요소
 * 돌려주는 값: 정리 함수 (부르면 destroy). 속성 ready(Promise<상태>)·retry()·destroy()·state·chatId·postId
 */
export function mountChat(box, opts = {}) {
  const {
    chatKey, chatId: givenChatId, postId: givenPostId, arcadeRoom,
    supabase = null, guest = storageGuest(), toast = null, loginHref = defaultLoginHref,
    title = '채팅', headingTag = 'h2', compact = true, onGone = null,
    create = false, css = true, isCurrent = () => true, texts = {}, renderNote = null, onState = null,
  } = opts;
  const key = chatKey ?? (givenChatId != null ? { chatId: givenChatId } : givenPostId != null ? { postId: givenPostId } : arcadeRoom != null ? { arcadeRoom } : null);
  const T = { ...DEFAULT_TEXTS, ...texts };
  const say = toast ?? defaultToast();
  let api = opts.api ?? null;
  let closed = false;
  let panel = null;
  let busy = null;
  let state = 'loading';
  let chatId = null;
  let postId = givenPostId ?? null;
  const live = () => !closed && isCurrent();

  const setState = (next, text) => {
    state = next;
    if (next !== 'ready' && box?.isConnected !== false && live()) {
      if (renderNote) renderNote(box, text, next);
      else defaultNote(box, text, next, { title, headingTag });
    }
    try { onState?.(next, { chatId, postId, text }); } catch { /* 부른 쪽 오류는 무시 */ }
  };

  async function attempt() {
    if (css) ensureChatCss();
    if (!api) {
      try { api = createApi(supabase ?? makeDefaultClient()); } catch (err) { setState('error', err.message || T.error); return state; }
    }
    if (state !== 'loading') setState('loading', T.loading);
    const got = await resolveChatKey(api, key, { create, guest });
    if (!live()) return state;
    postId = got.postId ?? postId;
    if (got.state !== 'ready') {
      setState(got.state, got.state === 'error' ? (got.text || T.error) : T[got.state]);
      return state;
    }
    chatId = got.chatId;
    try {
      const p = await mountChatPanel({
        mount: () => (live() && box?.isConnected !== false ? box : null),
        api, roomId: chatId, guest, toast: say, loginHref, isCurrent: live,
        title, headingTag, compact,
        onGone: (text) => {
          panel?.destroy();
          panel = null;
          if (onGone) onGone(text);
          setState('gone', T.goneLive || text || T.gone);
        },
      });
      if (!p) return state; // 그리는 사이 화면을 떠남
      if (!live()) { p.destroy(); return state; }
      panel = p;
      setState('ready');
    } catch (err) {
      if (!live()) return state;
      const msg = String(err?.message ?? '');
      setState(/마감|종료/.test(msg) ? 'gone' : 'error', /마감|종료/.test(msg) ? T.gone : (msg || T.error));
    }
    return state;
  }

  const run = () => {
    if (busy) return busy;
    busy = attempt().catch((err) => { if (live()) setState('error', err?.message || T.error); return state; })
      .finally(() => { busy = null; });
    return busy;
  };

  const handle = () => handle.destroy();
  handle.destroy = () => {
    if (closed) return;
    closed = true;
    try { panel?.destroy(); } catch { /* 무시 */ }
    panel = null;
  };
  handle.retry = () => (closed || panel ? Promise.resolve(state) : run());
  Object.defineProperties(handle, {
    state: { get: () => state },
    chatId: { get: () => chatId },
    postId: { get: () => postId },
    mounted: { get: () => Boolean(panel) },
  });
  if (box && live()) defaultOrCustomLoading();
  handle.ready = run();
  return handle;

  function defaultOrCustomLoading() {
    if (renderNote) renderNote(box, T.loading, 'loading');
    else defaultNote(box, T.loading, 'loading', { title, headingTag });
  }
}
