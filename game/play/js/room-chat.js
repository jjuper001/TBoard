// 같이 하기 방 아래 "방 채팅" (글 형식 4단계, 사용자 요청 2026-12-03 / 채팅 모듈로 바꿈 2026-12-03)
// - 채팅은 게임이 아니라 방에 속한다: 방 이름 → 오락실 글 → 그 글에 붙은 채팅방 번호(채팅 고유번호)
//   같은 방에서 게임을 바꿔도(대기실 ↔ 게임) 채팅 상자를 떼지 않고, 오락실 글(J-Board) 아래 채팅과 같은 대화다
// - 사용자 지시 "채팅창은 게시글 채팅방 게임에 들어갈 수 있기 때문에 하나의 모듈처럼 채팅키로 붙이수 있도록":
//   J-Board의 채팅 모듈 js/chat-mount.js(mountChat)에 채팅 키 'arcade:<방 이름>' 하나만 넘긴다
//   (설계 claude/TBoard docs/chat-module/design.md 3-2). 게시판 파일은 복사하지 않고 사이트 맨 위에서 그대로 불러온다
//   → 게시판이 고치면 게임도 같이 바뀐다
// - 모듈의 'arcade:' 키는 찾기만 한다 (글 테이블을 읽기만, DB 변경 R0011이 없어도·로그인 없이도 됨, 아무것도 만들지 않음)
//   → 자동 이름 방·링크로 연 빈 방에는 예전처럼 오락실 글이 생기지 않는다. 글은 지금처럼 만든 사람의 arcade_room_post가 만든다
// - 채팅을 붙일 수 없으면 상자를 숨기지 않고 모듈이 그 자리에 이유를 보여 준다 ("채팅 준비 중이에요…" 등)
//   (예전에는 R0011 검사에 막혀 아무 안내 없이 상자가 숨어 있었다 → "게임에 채팅창이 없다" 신고)
// - (2026-12-04 사용자 신고 "게임으로 들어가면 채팅이 준비 중이라고만 나오고 멈춰 있어") 오락실 글이 없는 방의 안내를
//   모듈 기본 글("채팅 준비 중…") 대신 이 방에서 왜 채팅이 없는지 알려 주는 글로 바꾼다 (renderNote, setContext — 아래 MISSING_TEXTS).
//   자동 이름 방·링크로 연 빈 방에 오락실 글을 만들지는 않는다 (create를 넘기지 않음, 전체 규칙의 사용자 결정 그대로)
// - 색은 게임 화면 변수를 따른다 (theme: 'game' → 게임이 밝을 때·어두울 때 같이 바뀜, 설계 docs/chat-module/design.md 5장)
// - 이 파일의 createRoomChat은 모듈 불러오기·연결·화면 자리를 밖에서 받는다 (tests/room-chat.test.js에서 가짜로 시험)

import { getClient } from '../../common/supabase.js?v=46c870ec';

// 사이트 맨 위의 채팅 모듈 (이 파일 = game/play/js/room-chat.js → 세 단계 위가 사이트 맨 위)
// new URL로 만드는 것은 배포 도구(publish.sh)가 주소에 게임 버전(?v=)을 붙이지 않게 하려는 것:
// 게시판이 쓰는 주소 그대로 불러와야 chat-mount.js가 부르는 api.js·chat-panel.js가 게시판과 같은 모듈 하나가 된다
export const MOUNT_URL = () => new URL('../../../js/chat-mount.js', import.meta.url).href;
export const LOGIN_HREF = '../../#/login';        // 게시판 로그인 화면 (비회원 탭이 먼저) — game/play/ 기준
export const postHref = (id) => `../../#/post/${id}`;
export const GUEST_TOKEN_KEY = 'ttt-guest-token';  // 비회원 기기 열쇠 (J-Board와 같은 키, TGame은 읽기만)
export const GUEST_NAME_KEY = 'ttt-guest-name';    // 들어와 있는 비회원 이름 (같음)
export const NO_MODULE_TEXT = '채팅을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.';
// 오락실 글이 없을 때(missing) 안내 — 이 화면이 아는 사정(context)에 따라 (setContext로 바꿈)
//   null: 모름 (링크·오락실 글로 들어온 참가자 등), posting: 내가 이름을 적어 새 방을 만들고 오락실 글을 올리는 중,
//   failed: 내 오락실 글 올리기가 실패, unnamed: 내가 이름을 적지 않고 새 방을 만듦(자동 이름 방·링크로 연 빈 방)
// 판단 (2026-12-04, 사용자가 바꿀 수 있음): 자동 이름 방에는 오락실 글·채팅을 만들지 않고 이유만 알린다
export const MISSING_TEXTS = {
  unknown: {
    text: '이 방에는 아직 채팅이 없어요. 채팅은 방 이름을 직접 적어 만든 방(오락실 게시판에 방 글이 있는 방)에만 열려요.',
    sub: '방 글이 생기면 저절로 채팅이 열려요 (잠시마다 다시 찾는 중).',
    retry: true,
  },
  posting: {
    text: '채팅을 여는 중이에요… (오락실 게시판에 방 글을 올리는 중)',
    sub: '',
    retry: false,
  },
  failed: {
    text: '오락실 게시판에 방 글을 올리지 못해 아직 채팅이 없어요.',
    sub: '비회원이면 J-Board에서 이름을 정한 뒤 다시 들어와 주세요. 방 글이 생기면 저절로 열려요.',
    retry: true,
  },
  unnamed: {
    text: '이름을 적어 만든 방에만 채팅이 있어요. 이 방은 이름을 적지 않고 만든 방(자동 이름·링크로 연 빈 방)이라 오락실 게시판 글과 채팅이 없어요.',
    sub: '채팅을 쓰려면 방 만들기 화면에서 방 이름을 적어 새 방을 만들어 주세요.',
    retry: false,
  },
};
export const CONTEXTS = ['posting', 'failed', 'unnamed'];
// 오락실 글이 없을 때 안내 없이 상자를 숨기는 사정 (임시 방: 이름을 적지 않고 만든 방, 링크로 들어와 사정을 모르는 방)
export const HIDDEN_CONTEXTS = new Set([null, 'unnamed']);
export const RETRY_TEXT = '다시 찾기';
export const RETRYING_TEXT = '잠시마다 다시 찾는 중이에요.';

/** 안내 한 줄 (상태, 모듈이 준 글, 이 화면의 사정) → { text, sub, retry } */
export function noticeFor(state, moduleText, context = null) {
  if (state === 'missing') return MISSING_TEXTS[CONTEXTS.includes(context) ? context : 'unknown'];
  const retryable = RETRY_STATES.has(state);
  return { text: moduleText, sub: retryable ? RETRYING_TEXT : '', retry: retryable };
}

// 다시 찾아볼 만한 상태 (붙었거나 마감·종료된 채팅은 다시 찾지 않는다)
const RETRY_STATES = new Set(['missing', 'unavailable', 'error']);

/** 이 화면에서 방 채팅을 쓰는지: 서버 없는 시험 모드(?local)에서는 끈다. 화면 시험만 ?local&chat 으로 켠다 */
export function roomChatEnabled(search = location.search) {
  const q = new URLSearchParams(search);
  return !q.has('local') || q.has('chat');
}

/** 채팅 키: 같이 하기 방 이름의 오락실 글에 붙은 채팅 */
export const roomChatKey = (code) => `arcade:${code}`;

/** 비회원 열쇠·이름 (게시판과 같이 쓰는 값, 읽기만) */
export function guestOf(storage) {
  const read = (k) => { try { return storage?.getItem(k) ?? ''; } catch { return ''; } };
  return () => ({ token: read(GUEST_TOKEN_KEY), name: read(GUEST_NAME_KEY) });
}

/**
 * 방 채팅 하나 (방 하나에 하나. 방을 나가면 destroy)
 * @param {object} o
 * @param {string} o.code 방 이름 (cleanRoomName 결과)
 * @param {() => Promise<null | {mountChat: Function}>} o.loadMount 채팅 모듈 (못 불러오면 null)
 * @param {() => Promise<any>} [o.getClient] 게임과 같이 쓰는 Supabase 연결 (로그인 정보를 같이 쓰려고 넘긴다)
 * @param {{body: any, show: (on: boolean) => void, note: (text: string) => void,
 *   notice: (n: {state: string, text: string, sub: string, retry: (() => void) | null, why: string}) => void, clear: () => void}} o.view 화면 자리
 * @param {() => {token: string, name: string}} o.guest
 * @param {(text: string) => void} [o.toast]
 */
export function createRoomChat({ code, loadMount, getClient: client = async () => null, view, guest, toast }) {
  let closed = false;
  let chat = null;      // mountChat이 돌려준 값
  let state = 'loading';
  let busy = null;      // 붙이는 중·다시 찾는 중 (겹쳐 부르지 않게)
  let again = false;    // 그동안 다시 찾아 달라는 요청이 오면 끝난 뒤 한 번 더
  let context = null;   // 이 화면이 아는 사정 (MISSING_TEXTS)
  let shown = null;     // 지금 그려 둔 안내 { state, text } (사정이 바뀌면 다시 그림)
  let beforeSend = null; // 게임이 넘긴 "보내기 전에 글 바꾸기" (그림 맞히기 중에만)

  // 상자는 채팅이 붙거나 보여 줄 안내가 있을 때만 보인다 (2026-12-05 사용자 요청 "임시 방에서 채팅이 안 된다는 메시지가 나오지 않게")
  //   오락실 글이 없는 방(missing)에서 사정이 '모름'·'unnamed'(자동 이름·링크로 연 임시 방)이면 안내 없이 상자를 숨긴다
  //   모듈은 계속 스스로 다시 찾으므로 나중에 글이 생겨 채팅이 붙으면 다시 보인다
  view.show(false);

  function onState(next, info) {
    state = next;
    if (closed) return;
    if (next === 'ready') { shown = null; view.show(true); }
  }

  // 모듈이 채팅 대신 안내를 그릴 때 (renderNote). 오락실 글이 없을 때 글은 이 화면의 사정에 따라
  function drawNotice() {
    if (closed || !shown) return;
    if (shown.state === 'missing' && HIDDEN_CONTEXTS.has(context)) {
      view.clear();
      view.show(false);
      return;
    }
    if (shown.state !== 'loading') view.show(true); // 찾는 중에는 보이게 하지 않는다 (임시 방에서 잠깐 보였다 사라지지 않게)
    const n = noticeFor(shown.state, shown.text, context);
    view.notice({
      state: shown.state,
      text: n.text,
      sub: n.sub,
      retry: n.retry ? () => { self.retry(); } : null,
      why: shown.state === 'missing' ? (context ?? 'unknown') : '',
    });
  }
  function renderNote(_box, text, noteState) {
    shown = { state: noteState, text };
    drawNotice();
  }

  async function start() {
    const mod = await loadMount().catch(() => null);
    if (closed) return state;
    if (typeof mod?.mountChat !== 'function') {
      // 게시판 파일(js/chat-mount.js)이 없는 사이트·불러오기 실패 → 안내만, 게임은 그대로
      state = 'error';
      view.show(true);
      view.note(NO_MODULE_TEXT);
      return state;
    }
    const supabase = await client().catch(() => null);
    if (closed) return state;
    chat = mod.mountChat(view.body, {
      chatKey: roomChatKey(code),
      ...(supabase ? { supabase } : {}),
      guest,
      ...(toast ? { toast } : {}),
      loginHref: LOGIN_HREF,
      title: '방 채팅',
      headingTag: 'h2',
      compact: true,
      theme: 'game', // 게임 화면 변수(--bg·--panel·--ink·--accent…)를 따름 (사용자 요청 "배경이랑 색 맞출 수 있으면")
      renderNote,
      onState,
      // 보내기 전에 글을 바꿀 기회 (✏️ 그림 맞히기: 정답 단어를 ○○○로, 기획서 docs/design/draw/plan.md 3장)
      //   채팅 모듈이 이 선택 사항을 지원해야 함 → TBoard에 부탁 (docs/design/draw/tboard-request.md). 지원 전에는 그냥 무시됨
      onBeforeSend: (text) => { try { return beforeSend ? beforeSend(text) : text; } catch { return text; } },
    });
    return chat.ready;
  }

  function track(p) {
    busy = Promise.resolve(p).catch(() => state).then(() => state).finally(() => {
      busy = null;
      if (again && !closed) { again = false; self.retry(); }
      again = false;
    });
    return busy;
  }

  const self = {
    /** 아직 채팅이 없으면 다시 찾아 붙인다 (오락실 글이 생긴 뒤·게임 시작 때). 붙어 있으면 아무것도 안 함, throw하지 않음 */
    // 하루 넘은 오락실 글의 채팅에 붙어 있으면(stale) 같은 이름의 새 글이 생겼는지 모듈이 본다 (방 만든 사람의 arcade_room_post 뒤 바로 옮기기)
    retry() {
      if (closed) return Promise.resolve(state);
      if (busy) { again = true; return busy; }
      if (chat?.mounted) return chat.stale ? track(chat.retry()) : Promise.resolve(state);
      if (!chat || !RETRY_STATES.has(state)) return Promise.resolve(state);
      return track(chat.retry());
    },
    /** 이 화면이 아는 사정을 알려 준다 (null·'posting'·'failed'·'unnamed') → 오락실 글이 없다는 안내가 그 사정에 맞게 바뀐다 */
    setContext(next) {
      context = CONTEXTS.includes(next) ? next : null;
      if (shown?.state === 'missing') drawNotice();
    },
    get context() { return context; },
    /** 보내기 전에 글 바꾸기 (게임이 그 동안만 넘김, null이면 그대로 보냄) */
    setBeforeSend(fn) { beforeSend = typeof fn === 'function' ? fn : null; },
    /** 처음 붙이기가 끝날 때까지 (시험용) */
    get ready() { return busy ?? Promise.resolve(state); },
    get state() { return state; },
    get chatId() { return chat?.chatId ?? null; },
    get postId() { return chat?.postId ?? null; },
    get mounted() { return Boolean(chat?.mounted); },
    /** 방을 나갈 때 (실시간 연결·입력창·떠 있는 창 정리) */
    destroy() {
      if (closed) return;
      closed = true;
      try { chat?.(); } catch { /* 무시 */ }
      view.clear();
      view.show(false);
    },
  };
  track(start());
  return self;
}

// ── 브라우저 쪽 (채팅 모듈 불러오기, 화면 자리) ──

// 한 페이지에 한 번만 불러온다 (방을 바꿔도 같이 쓴다). 실패하면 다음 방에서 다시 시도
let mountPromise = null;
export function loadChatMount() {
  mountPromise ??= import(MOUNT_URL()).catch(() => { mountPromise = null; return null; });
  return mountPromise;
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

/** 같이 하기 방 화면에 방 채팅 붙이기. box = 빈 <section> */
export function mountRoomChat(box, code) {
  if (!roomChatEnabled()) return null;
  box.innerHTML = '<div class="room-chat-body"></div>';
  const body = box.querySelector('.room-chat-body');
  const view = {
    body,
    show: (on) => { box.hidden = !on; },
    note: (text) => {
      body.innerHTML = '<h2 class="room-chat-title">방 채팅</h2><p class="room-chat-note"></p>';
      body.querySelector('.room-chat-note').textContent = text;
    },
    // 채팅 대신 안내 (모듈 안내와 같은 모양·클래스 → J-Board css/chat.css가 꾸밈)
    notice: ({ state, text, sub, retry, why }) => {
      body.innerHTML = '<h2 class="comments-title chat-mount-title">방 채팅</h2><p class="post-chat-note chat-mount-note"></p>';
      const note = body.querySelector('.chat-mount-note');
      note.dataset.state = state;
      if (why) note.dataset.why = why;
      note.textContent = text;
      if (sub || retry) {
        const line = document.createElement('p');
        line.className = 'chat-mount-sub';
        if (sub) { const span = document.createElement('span'); span.textContent = sub; line.append(span); }
        if (retry) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'chat-mount-retry';
          btn.textContent = `↻ ${RETRY_TEXT}`;
          btn.addEventListener('click', retry);
          line.append(btn);
        }
        body.append(line);
      }
    },
    clear: () => { body.replaceChildren(); },
  };
  return createRoomChat({ code, loadMount: loadChatMount, getClient, view, guest: guestOf(localStorage), toast: showToast });
}
