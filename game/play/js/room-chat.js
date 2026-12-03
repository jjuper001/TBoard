// 같이 하기 방 아래 "방 채팅" (글 형식 4단계, 사용자 요청 2026-12-03)
// - 채팅은 게임이 아니라 방에 속한다: 방 이름 → 오락실 글 → 그 글에 붙은 채팅방 번호(채팅 고유번호)
//   같은 방에서 게임을 바꿔도(대기실 ↔ 게임) 채팅 상자를 떼지 않고, 오락실 글(J-Board) 아래 채팅과 같은 대화다
// - 규격: claude/TBoard docs/post-type/design.md 5장. 게시판 파일(js/api.js, js/chat-panel.js, css/chat.css)은 복사하지 않고
//   사이트 맨 위(game/의 한 단계 위)에서 그대로 불러온다 → 게시판이 고치면 같이 바뀐다
// - 번호 알아보기는 "만들지 않고 찾기만" 한다: 로그인 정보 없는 연결(공개 키만)로 서버 함수 arcade_room_chat을 부른다
//   (그 함수는 같은 방 이름의 글이 있으면 누구나 번호를 주고, 없으면 회원·이름 있는 비회원일 때만 글을 만든다
//    → 로그인 없는 연결로 부르면 글을 만들지 않는다). 그래서 자동 이름 방·링크로 연 빈 방에는 예전처럼 오락실 글이 생기지 않고,
//   오락실 글이 있는 방(이름을 직접 적고 만든 방)에만 채팅이 붙는다. 글은 지금처럼 만든 사람의 arcade_room_post가 만든다
// - DB 변경 R0011(arcade_room_chat)이 없으면 아무것도 붙이지 않는다 (게임은 예전과 똑같이). 판단은 TBoard api.arcadeChatReady()
// - 이 파일의 createRoomChat은 화면 요소·불러오기를 밖에서 받는다 (tests/room-chat.test.js에서 가짜로 시험)

import { SUPABASE_URL, SUPABASE_KEY } from '../../common/config.js?v=6cd09cd';
import { getClient } from '../../common/supabase.js?v=6cd09cd';

// 사이트 맨 위 기준 게시판 파일 (이 파일 = game/play/js/room-chat.js → 세 단계 위가 사이트 맨 위)
// new URL로 만드는 것은 배포 도구(publish.sh)가 주소에 게임 버전(?v=)을 붙이지 않게 하려는 것:
// 게시판 모듈은 게시판이 쓰는 주소 그대로 불러와야 chat-panel.js가 부르는 api.js와 같은 모듈 하나가 된다
const TBOARD = {
  api: () => new URL('../../../js/api.js', import.meta.url).href,
  panel: () => new URL('../../../js/chat-panel.js', import.meta.url).href,
  css: () => new URL('../../../css/chat.css', import.meta.url).href,
};
export const LOGIN_HREF = '../../#/login';        // 게시판 로그인 화면 (비회원 탭이 먼저) — game/play/ 기준
export const postHref = (id) => `../../#/post/${id}`;
export const GUEST_TOKEN_KEY = 'ttt-guest-token';  // 비회원 기기 열쇠 (J-Board와 같은 키, TGame은 읽기만)
export const GUEST_NAME_KEY = 'ttt-guest-name';    // 들어와 있는 비회원 이름 (같음)

/** 이 화면에서 방 채팅을 쓰는지: 서버 없는 시험 모드(?local)에서는 끈다. 화면 시험만 ?local&chat 으로 켠다 */
export function roomChatEnabled(search = location.search) {
  const q = new URLSearchParams(search);
  return !q.has('local') || q.has('chat');
}

/** 비회원 열쇠·이름 (게시판과 같이 쓰는 값, 읽기만) */
export function guestOf(storage) {
  const read = (k) => { try { return storage?.getItem(k) ?? ''; } catch { return ''; } };
  return () => ({ token: read(GUEST_TOKEN_KEY), name: read(GUEST_NAME_KEY) });
}

/** arcade_room_chat 답 → { chatId, postId } 또는 null (번호가 이상하면 null) */
export function readChatAnswer(data) {
  const row = Array.isArray(data) ? data[0] : data;
  const chatId = Number(row?.chat_id);
  const postId = Number(row?.post_id);
  if (!Number.isSafeInteger(chatId) || chatId <= 0) return null;
  return { chatId, postId: Number.isSafeInteger(postId) && postId > 0 ? postId : null };
}

/**
 * 방 채팅 하나 (방 하나에 하나. 방을 나가면 destroy)
 * @param {object} o
 * @param {string} o.code 방 이름 (cleanRoomName 결과)
 * @param {() => Promise<null | {api, arcadeRoomName, mountChatPanel, probeRpc}>} o.loadEnv 게시판 모듈·연결 (없으면 null)
 * @param {() => {body: any, show: (on: boolean) => void, link: (href: string|null) => void, note: (text: string|null) => void, clear: () => void}} o.view 화면 자리
 * @param {() => {token: string, name: string}} o.guest
 * @param {(text: string) => void} [o.toast]
 * @param {() => void} [o.ensureCss] chat.css 불러오기
 */
export function createRoomChat({ code, loadEnv, view, guest, toast = () => {}, ensureCss = () => {} }) {
  let closed = false;
  let off = false;      // R0011이 없는 DB거나 게시판 파일이 없음 → 이 방에서는 다시 알아보지 않는다
  let busy = null;      // 알아보는 중 (겹쳐 부르지 않게)
  let panel = null;
  let chatId = null;
  let postId = null;
  let again = false;    // 알아보는 중에 또 요청이 오면 끝난 뒤 한 번 더

  async function attempt() {
    const env = await loadEnv();
    if (closed) return;
    if (!env) { off = true; return; }
    if (!(await env.api.arcadeChatReady())) { off = true; return; }
    if (closed) return;
    const name = env.arcadeRoomName(code);
    if (!name) { off = true; return; }
    // 찾기만 (로그인 없는 연결) → 오락실 글이 아직 없으면 오류(만들 수 없음) → 다음 기회(글을 만든 뒤·게임 시작 때)에 다시
    const res = await env.probeRpc('arcade_room_chat', { p_room: name, p_guest_token: null });
    if (closed || res?.error) return;
    const got = readChatAnswer(res?.data);
    if (!got) return;
    ({ chatId, postId } = got);
    ensureCss();
    view.show(true);
    try {
      const p = await env.mountChatPanel({
        mount: view.body,
        api: env.api,
        roomId: chatId,
        guest,
        toast,
        loginHref: LOGIN_HREF,
        isCurrent: () => !closed,
        title: '방 채팅',
        headingTag: 'h2',
        compact: true,
        onGone: (text) => { panel?.destroy(); panel = null; view.clear(); view.note(text); },
      });
      if (closed) { p?.destroy(); return; }
      panel = p;
      view.link(postId ? postHref(postId) : null);
    } catch {
      // 들어갈 수 없는 방(마감·종료·볼 수 없는 게시판) → 안내만, 게임은 그대로
      if (closed) return;
      view.clear();
      view.note('이 방의 채팅은 지금 볼 수 없어요.');
    }
  }

  const self = {
    /** 번호를 알아보고 붙인다 (이미 붙었거나 쓸 수 없으면 아무것도 안 함, 절대 throw하지 않음) */
    find() {
      if (closed || off || panel || chatId) return busy ?? Promise.resolve();
      if (busy) { again = true; return busy; }
      busy = attempt().catch(() => {}).finally(() => {
        busy = null;
        if (again && !closed && !off && !chatId) { again = false; self.find(); }
        again = false;
      });
      return busy;
    },
    get chatId() { return chatId; },
    get postId() { return postId; },
    get mounted() { return Boolean(panel); },
    get off() { return off; },
    /** 방을 나갈 때 (실시간 연결·입력창 정리) */
    destroy() {
      if (closed) return;
      closed = true;
      try { panel?.destroy(); } catch {}
      panel = null;
      view.clear();
      view.show(false);
    },
  };
  return self;
}

// ── 브라우저 쪽 (게시판 파일 불러오기, 화면 자리) ──

// 한 페이지에 한 번만 불러온다 (게시판 모듈·연결은 방을 바꿔도 같이 쓴다)
let envPromise = null;
export function loadTBoardEnv() {
  envPromise ??= (async () => {
    const client = await getClient();
    const [apiMod, panelMod] = await Promise.all([import(TBOARD.api()), import(TBOARD.panel())]);
    if (typeof apiMod.createApi !== 'function' || typeof panelMod.mountChatPanel !== 'function' || typeof apiMod.arcadeRoomName !== 'function') return null;
    const api = apiMod.createApi(client);
    // 로그인 정보 없는 연결 (찾기만 하려고). 로그인 정보를 저장하지 않고 다른 저장 키를 써서 게임·게시판 로그인과 섞이지 않는다
    let probe = null;
    const probeRpc = (fn, args) => {
      probe ??= window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'tgame-arcade-probe' },
      });
      return probe.rpc(fn, args);
    };
    return { api, arcadeRoomName: apiMod.arcadeRoomName, mountChatPanel: panelMod.mountChatPanel, probeRpc };
  })().catch(() => null);
  return envPromise;
}

function ensureChatCss() {
  if (document.getElementById('tboard-chat-css')) return;
  const link = document.createElement('link');
  link.id = 'tboard-chat-css';
  link.rel = 'stylesheet';
  link.href = TBOARD.css();
  document.head.appendChild(link);
}

let toastTimer = 0;
function showToast(text) {
  let el = document.getElementById('room-chat-toast');
  if (!el) {
    el = document.createElement('p');
    el.id = 'room-chat-toast';
    el.className = 'warn';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2500);
}

/** 같이 하기 방 화면에 방 채팅 붙이기. box = 빈 <section> (처음엔 숨김) */
export function mountRoomChat(box, code) {
  if (!roomChatEnabled()) return null;
  box.innerHTML = '<div class="room-chat-body"></div><p class="room-chat-foot" hidden></p>';
  const body = box.querySelector('.room-chat-body');
  const foot = box.querySelector('.room-chat-foot');
  const view = {
    body,
    show: (on) => { box.hidden = !on; },
    link: (href) => {
      foot.hidden = !href;
      foot.innerHTML = href ? `<a href="${href}" target="_blank" rel="noopener">📝 오락실 글에서 이 대화 보기</a>` : '';
    },
    note: (text) => {
      box.hidden = !text;
      foot.hidden = !text;
      foot.textContent = text ?? '';
    },
    clear: () => { body.replaceChildren(); foot.hidden = true; foot.textContent = ''; },
  };
  return createRoomChat({ code, loadEnv: loadTBoardEnv, view, guest: guestOf(localStorage), toast: showToast, ensureCss: ensureChatCss });
}

