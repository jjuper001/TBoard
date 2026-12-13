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
//                          // (붙이지 못한 동안은 모듈이 스스로도 다시 찾는다 — autoRetry, 작업 로그 32장)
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
//   header     머리 줄(제목·상태 이름표·참가자 수·연결 표시·방 상태 단추)을 그릴지. **기본 false** (2026-12-04 사용자 지시
//              "게시판의 채팅·오락실 글의 채팅·게임의 채팅은 댓글을 대신하는 것이라 상태 변경이 필요 없고 항상 열린 상태, 제목·참가자 수 등이 필요 없어",
//              작업 로그 33장). 머리 줄이 없으면 상태를 바꿀 단추가 없어 늘 열린 채로 쓴다. 제목(title)은 안내 글·화면 읽기 이름에만 쓴다.
//              채팅방처럼 머리 줄이 필요한 곳(채팅 글 화면)만 true
//   resizable  대화 상자 아래 손잡이로 높이 조절 (기본 true, 마우스·손가락 끌기·키보드 ↑↓·두 번 누르면 처음 높이)
//   heightKey  바꾼 높이·auto 켬/끔을 이 기기에 기억할 이름 (null = 기억 안 함). 기본: 게시판 화면이면 compact면 'compact', 아니면 'room'.
//              게시판 밖(사이트 맨 위가 아닌 곳, 예: 게임 화면 game/…)이면 'game'·'game-room' — 게시판 글 아래 채팅과 따로 기억한다 (2026-12-05, 작업 로그 48장)
//   headExtra  ({ slot, room, user }) => 머리 줄 오른쪽 끝 자리를 채움 (header: true일 때만, mountChatPanel에 그대로 넘김. 작업 로그 67장)
//   autoFit    크기 조절 바 오른쪽 auto 단추 (true: 단추를 두고 기억한 값이 없으면 켬, 'off': 단추는 두되 기본 끔, false: 단추 없음).
//              **기본값은 CHAT_AUTO_FIT_DEFAULT (지금 'off' = 단추는 보이고 기본 끔, 켜면 속보 띠도 다시 나옴)** — 2026-12-13 사용자 지시
//              "auto on/off랑 한 줄 표시 다시 설정할 수 있도록, auto는 기본 off" (그 전에는 false로 가려 둠, 기획 docs/board-redesign/design.md 3-6). 기억한 설정(ttt-chat-auto:*)이 있으면 그 값
//              켬이면 스크롤에 따라 채팅창 전체(입력칸 포함)가 화면에 들어오게 높이를 맞추고, 최소보다 작아지면 화면 아래 속보 띠로 새 글을 흘린다
//              (2026-12-05 채팅오토스크롤, 작업 로그 48장, js/chat-fit.js, 설계 docs/chat-autoscroll/design.md)
//   expandable 붙는 자리의 "⛶ 전체" 단추 (예전 이름 "크게 보기", 2026-12-13 사용자 지시로 이름을 바꾸고 크기 조절 줄의 auto 단추 옆으로 옮김. 그 줄이 없으면 상자 위) (기본: 머리 줄이 없을 때 = 글 아래·게임 채팅). 누르면 같은 대화를 화면 전체로 덮고
//              ✕·Esc·뒤로가기로 원래 자리로 돌아온다 (대화·게임은 끊기지 않음). J-Board 버전 2 기획 3-6
//   create     'arcade:' 키에서 글이 없으면 만들지 (기본 false)
//   css        chat.css를 불러올지 (기본 true. 이미 있으면 다시 넣지 않는다)
//   isCurrent  () => 아직 이 화면인지 (게시판 주소 이동용. 기본 늘 true)
//   texts      { loading, missing, unavailable, gone, goneLive, error } 안내 글 바꾸기 (goneLive: 보던 중에 마감·종료됐을 때, 없으면 패널이 준 글)
//   renderNote (box, 글, 상태) => 안내를 직접 그리기 (기본은 제목 + 안내 한 줄)
//   onBeforeSend (글) => 보낼 글. 보내기 직전에 글을 바꿈 (게임에서만 넘김: TGame 그림 맞히기 정답 → "○○○"). 잘못된 값·오류면 원래 글. 돌려준 값의 supportsBeforeSend = true (작업 로그 74장)
//   onState    (상태, { chatId, postId, text, room, stale }) => 상태가 바뀔 때마다
//   autoRetry  붙이지 못한 동안(missing·unavailable·error) 스스로 다시 찾기 (기본 true: 3·6·12·20·30초 뒤, 그 뒤 60초마다. 화면이 가려져 있으면 쉼)
//              false = 끔, 숫자 배열 = 기다릴 ms 목록(마지막 값을 되풀이). 'arcade:' 키가 하루 넘은 오락실 글(stale)에 붙었으면 60초마다
//              그 방 이름의 새 글이 생겼는지 보고 생겼으면 새 채팅으로 옮긴다 (작업 로그 32장)
//   theme      색 테마: 'board'(기본, 게시판 색 변수·지금 모양) | 'light' | 'dark' | 'auto'(기기 설정 따라) | 'game'(TGame 화면 변수 --bg·--panel·--ink·--accent… 따라)
//   colors     색 하나하나 덮어쓰기 { brand: '#2f6fd0', boxBg: '#16181c', … } → 상자에 --chat-brand 등으로 (CHAT_COLOR_KEYS, 설계 문서 5장)
import { createApi, arcadeRoomName } from './api.js';
import { mountChatPanel } from './chat-panel.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const CHAT_STATES = ['loading', 'ready', 'missing', 'unavailable', 'gone', 'error'];
// 스스로 다시 찾는 상태와 간격 (작업 로그 32장: 게임 화면이 "채팅 준비 중"에서 멈춰 있던 문제)
export const RETRY_STATES = ['missing', 'unavailable', 'error'];
export const RETRY_DELAYS = [3000, 6000, 12000, 20000, 30000, 60000];
export const STALE_RECHECK_MS = 60000;
// 색 테마 (css/chat.css의 [data-chat-theme])와 덮어쓸 수 있는 색 이름 (→ --chat-이름, 낙타 표기는 하이픈으로)
export const CHAT_THEMES = ['board', 'light', 'dark', 'auto', 'game'];
export const CHAT_COLOR_KEYS = ['bg', 'boxBg', 'surface', 'soft', 'text', 'textSub', 'textMid', 'line', 'lineStrong', 'brand', 'brandSoft', 'brandDark',
  'brandLine', 'onBrand', 'mineBg', 'mineText', 'replyBg', 'link', 'danger', 'radius'];
// 채팅 auto(높이 자동 맞춤)·속보 띠 기본값 (위 autoFit 설명). 단추는 보이고 기본 끔 = 'off'
// 화면 시험(tests/browser/chat-autoscroll.mjs)은 예전처럼 기본 켬으로 시험하려고 window.__tttChatAutoFit = true를 먼저 넣는다
export const CHAT_AUTO_FIT_DEFAULT = globalThis.__tttChatAutoFit === true ? true : 'off';
export const GUEST_TOKEN_KEY = 'ttt-guest-token';
export const GUEST_NAME_KEY = 'ttt-guest-name';

export const DEFAULT_TEXTS = {
  loading: '채팅을 불러오는 중…',
  missing: '채팅 준비 중이에요. 이 방의 오락실 글이 아직 없어요 (방 이름을 적어 만든 방이나 게임을 시작한 방에 채팅이 열려요).',
  retrying: '글이 생기면 저절로 채팅이 열려요 (잠시마다 다시 찾는 중).',
  retry: '다시 찾기',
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
  if (!k) return { state: 'error', chatId: null, postId: null, text: '채팅 키가 올바르지 않아요.', permanent: true };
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
    if (found?.chatId && !(create && found.stale)) {
      return { state: 'ready', chatId: found.chatId, postId: found.postId, room: k.room, ...(found.stale ? { stale: true } : {}) };
    }
    if (create) {
      const made = await api.arcadeRoomChat(k.room, guest?.());
      if (made?.chatId) return { state: 'ready', chatId: made.chatId, postId: made.postId, room: k.room };
    }
    if (found?.chatId) return { state: 'ready', chatId: found.chatId, postId: found.postId, room: k.room, stale: true };
    return { state: 'missing', chatId: null, postId: found?.postId ?? null, room: k.room };
  } catch (err) {
    return { state: 'error', chatId: null, postId: null, text: err?.message || DEFAULT_TEXTS.error };
  }
}

// ── 색 테마 ──
const colorProp = (key) => `--chat-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
const SAFE_COLOR = /^[#\w\s.,%()+-]{1,60}$/;
/**
 * 상자에 색 테마를 입힌다 (css/chat.css의 [data-chat-theme]와 --chat-* 변수). 돌려준 함수를 부르면 원래대로
 * theme: CHAT_THEMES 가운데 하나 ('board'·모르는 값은 테마 없음), colors: { brand: '#…', … } (CHAT_COLOR_KEYS만, 이상한 값은 버림)
 */
export function applyChatTheme(box, { theme = 'board', colors = null } = {}) {
  if (!box?.style) return () => {};
  const before = box.getAttribute?.('data-chat-theme') ?? null;
  const set = [];
  if (CHAT_THEMES.includes(theme) && theme !== 'board') box.setAttribute('data-chat-theme', theme);
  for (const [key, value] of Object.entries(colors ?? {})) {
    if (!CHAT_COLOR_KEYS.includes(key) || typeof value !== 'string' || !SAFE_COLOR.test(value.trim())) continue;
    box.style.setProperty(colorProp(key), value.trim());
    set.push(colorProp(key));
  }
  // 색만 준 경우에도 떠 있는 창이 같은 색을 물려받게 테마 표시를 둔다 (board = 테마 프리셋 없음)
  if (set.length && !box.hasAttribute('data-chat-theme')) box.setAttribute('data-chat-theme', 'board');
  return () => {
    for (const prop of set) box.style.removeProperty(prop);
    if (before == null) box.removeAttribute('data-chat-theme'); else box.setAttribute('data-chat-theme', before);
  };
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

// 높이·auto를 기억할 기본 이름: 게시판 화면(사이트 맨 위 index)이면 예전 그대로, 게시판 밖(게임 화면 등)이면 'game' (작업 로그 48장)
// 같은 출처라 저장소를 같이 써서, 예전에는 게임에서 바꾼 높이가 게시판 글 아래 채팅에도 따라갔다 (설계 docs/chat-autoscroll/design.md 4장)
export function defaultHeightKey(compact, here = globalThis.location?.pathname) {
  let inside = true;
  try {
    const site = new URL('../', import.meta.url).pathname;
    if (typeof here === 'string') inside = here.replace(/[^/]*$/, '') === site;
  } catch { inside = true; }
  if (inside) return compact ? 'compact' : 'room';
  return compact ? 'game' : 'game-room';
}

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

function defaultNote(box, text, state, { title, headingTag, sub = '', retryText = '', onRetry = null }) {
  const tag = headingTag === 'h1' ? 'h1' : 'h2';
  box.innerHTML = `${title ? `<${tag} class="comments-title chat-mount-title">${esc(title)}</${tag}>` : ''}<p class="post-chat-note chat-mount-note" data-state="${esc(state)}">${esc(text)}</p>`
    + (sub || onRetry ? `<p class="chat-mount-sub">${sub ? `<span>${esc(sub)}</span>` : ''}${onRetry ? `<button type="button" class="chat-mount-retry">↻ ${esc(retryText)}</button>` : ''}</p>` : '');
  if (onRetry) box.querySelector('.chat-mount-retry')?.addEventListener('click', onRetry);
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
    autoRetry = true, theme = 'board', colors = null,
    header = false, resizable = true, heightKey, autoFit = CHAT_AUTO_FIT_DEFAULT, headExtra = null, onBeforeSend = null,
    expandable = !header,
  } = opts;
  const sizeKey = heightKey === undefined ? defaultHeightKey(compact) : heightKey;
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
  let room = null;
  let stale = false;       // 'arcade:' 키가 하루 넘은 오락실 글에 붙음 → 같은 이름의 새 글이 생겼는지 가끔 본다
  let permanent = false;   // 다시 찾아도 소용없는 오류 (키가 틀림·연결 없음)
  let noteKey = '';        // 지금 그려 둔 안내 (같은 안내를 다시 그려 단추 초점이 사라지지 않게)
  let timer = 0;
  let tries = 0;
  let stopExpand = null; // 크게 보기 단추 떼기 (addExpand)
  let expandTo = null; // 크게 보기 켜고 끄기
  const live = () => !closed && isCurrent();
  const untheme = applyChatTheme(box, { theme, colors });
  const retryDelays = Array.isArray(autoRetry) && autoRetry.length ? autoRetry : RETRY_DELAYS;
  const canRetry = () => Boolean(autoRetry) && !permanent && RETRY_STATES.includes(state);

  const setState = (next, text) => {
    const same = next === state && next !== 'ready' && noteKey === `${next}|${text}`;
    state = next;
    if (same) return; // 스스로 다시 찾았는데 결과가 같음 → 안내도 알림도 그대로
    noteKey = next === 'ready' ? '' : `${next}|${text}`;
    if (next !== 'ready' && box?.isConnected !== false && live()) {
      if (renderNote) renderNote(box, text, next);
      else {
        const retryable = RETRY_STATES.includes(next) && !permanent;
        defaultNote(box, text, next, {
          title: header ? title : null, headingTag,
          sub: retryable && autoRetry ? T.retrying : '',
          retryText: T.retry,
          onRetry: retryable ? () => { tries = 0; handle.retry(); } : null,
        });
      }
    }
    try { onState?.(next, { chatId, postId, text, room, stale }); } catch { /* 부른 쪽 오류는 무시 */ }
  };

  // 스스로 다시 찾기 예약 (작업 로그 32장). 붙었으면(하루 넘은 글이 아니면)·마감되면·정리하면 멈춘다
  function schedule() {
    clearTimeout(timer);
    timer = 0;
    if (closed || !autoRetry) return;
    let ms;
    if (state === 'ready' && panel && stale) ms = STALE_RECHECK_MS;
    else if (canRetry()) ms = retryDelays[Math.min(tries, retryDelays.length - 1)];
    else return;
    tries += 1;
    timer = setTimeout(tick, ms);
    timer?.unref?.(); // node 시험에서 프로세스를 붙잡지 않게
  }
  function tick() {
    timer = 0;
    if (!live()) return;
    if (globalThis.document?.hidden) { // 화면이 가려져 있으면 쉬었다가 보이면 바로
      timer = setTimeout(tick, 5000);
      timer?.unref?.();
      return;
    }
    if (state === 'ready' && panel) recheck();
    else run({ quiet: true });
  }
  // 하루 넘은 오락실 글에 붙어 있을 때: 같은 방 이름의 새 글(새 채팅)이 생겼으면 옮겨 붙는다
  async function recheck() {
    if (!api || busy) return schedule();
    let got = null;
    try { got = await resolveChatKey(api, key, { create: false, guest }); } catch { got = null; }
    if (!live()) return;
    if (got?.state === 'ready' && got.chatId !== chatId) {
      try { stopExpand?.(); panel?.destroy(); } catch { /* 무시 */ }
      panel = null;
      tries = 0;
      run();
      return;
    }
    if (got?.state === 'ready') stale = Boolean(got.stale);
    schedule();
  }

  async function attempt({ quiet = false } = {}) {
    if (css) ensureChatCss();
    if (!api) {
      try { api = createApi(supabase ?? makeDefaultClient()); } catch (err) { permanent = true; setState('error', err.message || T.error); return state; }
    }
    if (state !== 'loading' && !quiet) setState('loading', T.loading);
    const got = await resolveChatKey(api, key, { create, guest });
    if (!live()) return state;
    postId = got.postId ?? postId;
    room = got.room ?? room;
    permanent = Boolean(got.permanent);
    if (got.state !== 'ready') {
      setState(got.state, got.state === 'error' ? (got.text || T.error) : T[got.state]);
      return state;
    }
    stale = Boolean(got.stale);
    chatId = got.chatId;
    try {
      const p = await mountChatPanel({
        mount: () => (live() && box?.isConnected !== false ? box : null),
        api, roomId: chatId, guest, toast: say, loginHref, isCurrent: live,
        title, headingTag, compact, header, resizable, heightKey: sizeKey, autoFit, headExtra, beforeSend: onBeforeSend,
        onGone: (text) => {
          clearTimeout(timer);
          timer = 0;
          stopExpand?.(); panel?.destroy();
          panel = null;
          if (onGone) onGone(text);
          setState('gone', T.goneLive || text || T.gone);
        },
      });
      if (!p) return state; // 그리는 사이 화면을 떠남
      if (!live()) { p.destroy(); return state; }
      panel = p;
      if (expandable) addExpand();
      setState('ready');
    } catch (err) {
      if (!live()) return state;
      const msg = String(err?.message ?? '');
      setState(/마감|종료/.test(msg) ? 'gone' : 'error', /마감|종료/.test(msg) ? T.gone : (msg || T.error));
    }
    return state;
  }

  const run = (o) => {
    if (busy) return busy;
    busy = attempt(o).catch((err) => { if (live()) setState('error', err?.message || T.error); return state; })
      .finally(() => {
        busy = null;
        if (state === 'ready' && !stale) tries = 0;
        schedule();
      });
    return busy;
  };

  const handle = () => handle.destroy();
  handle.destroy = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    timer = 0;
    try { stopExpand?.(); } catch { /* 무시 */ }
    try { panel?.destroy(); } catch { /* 무시 */ }
    panel = null;
    try { untheme(); } catch { /* 무시 */ }
  };
  // 붙어 있으면 아무것도 안 함. 다만 하루 넘은 오락실 글에 붙어 있으면 새 글이 생겼는지 본다 (방을 만든 사람이 arcade_room_post를 부른 뒤)
  handle.retry = () => {
    if (closed) return Promise.resolve(state);
    if (panel) return stale ? recheck().then(() => busy ?? state).then(() => state) : Promise.resolve(state);
    tries = 0;
    return run();
  };
  Object.defineProperties(handle, {
    state: { get: () => state },
    chatId: { get: () => chatId },
    postId: { get: () => postId },
    room: { get: () => room },
    stale: { get: () => stale },
    mounted: { get: () => Boolean(panel) },
    retrying: { get: () => Boolean(timer) },
    supportsBeforeSend: { value: true }, // onBeforeSend(보내기 직전 글 바꾸기)를 아는 모듈인지 (TGame 그림 맞히기, 작업 로그 74장)
  });
  if (box && live()) defaultOrCustomLoading();
  handle.ready = run();
  Object.defineProperty(handle, 'expanded', { get: () => Boolean(box?.classList?.contains('chat-full')) });
  handle.expand = (on = true) => expandTo?.(on);
  return handle;

  // "⛶ 전체": 상자(box)를 화면 전체로 덮는다 (같은 대화 그대로). 패널을 다시 붙이면(새 글로 옮김 등) 단추도 다시 단다
  // 단추 자리는 크기 조절 줄의 auto 단추 옆(.chat-fit-tools). 크기 조절 줄이 없는 채팅이면 예전처럼 상자 위 한 줄
  function addExpand() {
    stopExpand?.(); // 패널을 다시 붙였으면 예전 단추·이벤트를 먼저 뗀다
    const doc = box?.ownerDocument;
    if (!doc) return;
    const OPEN = '<span aria-hidden="true">⛶</span> 전체';
    const tools = box.querySelector('.chat-fit-tools');
    let row;
    if (tools) {
      row = doc.createElement('button');
      row.type = 'button';
      tools.append(row);
    } else {
      row = doc.createElement('div');
      row.className = 'chat-expand-row';
      row.innerHTML = '<button type="button"></button>';
      box.prepend(row);
    }
    const btn = row.tagName === 'BUTTON' ? row : row.querySelector('button');
    btn.className = 'chat-expand';
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-label', '채팅 전체 화면');
    btn.innerHTML = OPEN;
    const win = doc.defaultView;
    let pushed = false;
    const set = (on, { fromPop = false } = {}) => {
      const now = box.classList.contains('chat-full');
      if (on === now) return;
      box.classList.toggle('chat-full', on);
      doc.documentElement.classList.toggle('chat-full-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.innerHTML = on ? '<span aria-hidden="true">✕</span> 닫기' : OPEN;
      btn.setAttribute('aria-label', on ? '전체 화면 닫기' : '채팅 전체 화면');
      // 뒤로가기로 닫을 수 있게 방문 기록을 하나 넣는다 (주소는 그대로라 게시판 화면은 다시 그려지지 않는다)
      if (on && win?.history?.pushState) { try { win.history.pushState({ chatFull: true }, ''); pushed = true; } catch { pushed = false; } }
      if (!on && pushed && !fromPop) { pushed = false; try { win.history.back(); } catch { /* 무시 */ } }
      if (!on) pushed = false;
      const list = box.querySelector('.chat-box');
      if (list) list.scrollTop = list.scrollHeight;
      btn.focus?.({ preventScroll: true });
    };
    const onClick = () => set(!box.classList.contains('chat-full'));
    const onKey = (e) => { if (e.key === 'Escape' && box.classList.contains('chat-full') && !doc.querySelector('dialog[open]')) { e.preventDefault(); set(false); } };
    const onPop = () => { if (box.classList.contains('chat-full')) set(false, { fromPop: true }); };
    btn.addEventListener('click', onClick);
    doc.addEventListener('keydown', onKey);
    win?.addEventListener('popstate', onPop);
    expandTo = (on) => set(Boolean(on));
    stopExpand = () => {
      btn.removeEventListener('click', onClick);
      doc.removeEventListener('keydown', onKey);
      win?.removeEventListener('popstate', onPop);
      if (box.classList.contains('chat-full')) { box.classList.remove('chat-full'); doc.documentElement.classList.remove('chat-full-on'); }
      row.remove();
      stopExpand = null;
    };
  }

  function defaultOrCustomLoading() {
    if (renderNote) renderNote(box, T.loading, 'loading');
    else defaultNote(box, T.loading, 'loading', { title: header ? title : null, headingTag });
  }
}
