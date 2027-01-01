// 같이 하기 방 (스도쿠·퀸즈·잇다·사다리 공통 대기실)
//   ''       입장(회원/비회원) → 새 방 만들기
//   '#이름'   방: # 뒤 글자가 방 이름. 같은 이름으로 들어온 사람끼리 모이고, 아무도 없으면 그 이름으로 방이 새로 생김
//            입장 → 대기실(게임·난이도 고르기, 초대 링크) → 게임
// 방 상태는 채널 tgame-room:<코드>, 게임은 판마다 채널 tgame-<게임>:<코드>:<판 번호> (room.js의 gameChannel)
import { RoomMeta, GAMES, COUNTS, gameChannel, VOTE_MS, majority } from './room.js?v=b15cab59';
import { mountPickle } from '../../pickle/js/room-view.js?v=b15cab59';
import { openPickleGuide } from '../../pickle/js/guide.js?v=b15cab59';
import { BOT_LEVELS, ENDS, MAX_SEATS as PICKLE_SEATS } from '../../pickle/js/pickle.js?v=b15cab59';
import { mountDraw, MAX_DRAWERS } from '../../draw/js/room-view.js?v=b15cab59';
import { CATS, TURNS, SECS, cleanWords, MY_WORDS_MAX } from '../../draw/js/words.js?v=b15cab59';
import { LEVELS } from '../../sudoku/js/sudoku.js?v=b15cab59';
import { makeRoomCode, isRoomCode, cleanRoomName, esc, MAX_PLAYERS, ROOM_NAME_MAX } from '../../common/util.js?v=b15cab59';
import { createSession } from '../../common/session.js?v=b15cab59';
import { resolveIdentity, identityBar, memberMark, hostMark } from '../../common/identity.js?v=b15cab59';
import { isAdmin } from '../../common/auth.js?v=b15cab59';
import { getClient } from '../../common/supabase.js?v=b15cab59';
import { markNamed, takeNamed, createRoomPost, postHref } from './arcade.js?v=b15cab59';
import { mountRoomChat, roomChatEnabled } from './room-chat.js?v=b15cab59';
import { reportResult } from './results.js?v=b15cab59';
import { mountSudoku } from '../../sudoku/js/coop-view.js?v=b15cab59';
import { mountLadder } from '../../ladder/js/room-view.js?v=b15cab59';
import { mountQueens } from '../../queens/js/coop-view.js?v=b15cab59';
import { LEVELS as QUEENS_LEVELS } from '../../queens/js/queens.js?v=b15cab59';
import { mountDash } from '../../dash/js/room-view.js?v=b15cab59';
import { mountSurvivor } from '../../survivor/js/room-view.js?v=b15cab59';
import { mountStrike } from '../../strike/js/room-view.js?v=b15cab59';
import { mountFFR } from '../../ffr/js/room.js?v=b15cab59';
import { mountSurvivor3D } from '../../survivor3d/js/room.js?v=b15cab59';
import { mountZip } from '../../zip/js/race-view.js?v=b15cab59';
import { LEVELS as ZIP_LEVELS } from '../../zip/js/zip.js?v=b15cab59';

const app = document.getElementById('app');
const CHOICE_KEY = 'tgame-room-choice';   // 마지막으로 고른 게임·난이도 (localStorage)
// 스도쿠 아이템전 고르기(일반 / 아이템전)를 대기실에 보일지. 아직 메뉴에 넣지 않음 (사용자 요청 2026-12-08 "메뉴에는 아직 넣지마")
//   → 관리자 계정(서버 is_admin())에게만 보인다 (사용자 요청 2026-12-08 "관리자에게만 보이게 올려줘").
//   → 2026-12-13 모두에게 보이게 함 (사용자 요청 "관리자가 아니여도 모두가 볼수 있도록"). 다시 관리자에게만 하려면 false로
const ITEM_MENU = true;
// 새 게임(🥒 피클 · ✏️ 그림 맞히기)도 처음엔 관리자에게만 보인다 (사용자 결정 2026-12-12 공2 "관리자에게만 먼저, 해 보고 모두에게")
//   → 2026-12-13 모두에게 보이게 함 (사용자 요청 "관리자가 아니여도 모두가 볼수 있도록"). 다시 관리자에게만 하려면 false로 (room.js GAMES의 hidden 게임)
const NEW_MENU = true;
let active = null;

const rerender = () => dispatchEvent(new HashChangeEvent('hashchange'));
const roomLink = (code) => `${location.origin}${location.pathname}${location.search}#${encodeURIComponent(code)}`;
const levelName = (key) => LEVELS.find((l) => l.key === key)?.name ?? key;

function lastChoice() {
  try {
    const c = JSON.parse(localStorage.getItem(CHOICE_KEY));
    if (c && GAMES[c.kind] && LEVELS.some((l) => l.key === c.level)) return c;
  } catch {}
  return { kind: 'sudoku', level: 'easy' };
}
function saveChoice(c) { try { localStorage.setItem(CHOICE_KEY, JSON.stringify(c)); } catch {} }

// 뒤로 가기(‹): 직전 화면으로. 게임 중 → 대기실, 대기실 → 방 만들기 화면, 방 만들기 화면 → 게임 목록
let onBack = () => { location.href = '../'; };
function header(side = '<span></span>') {
  return `<header class="bar"><button class="back" id="back" aria-label="뒤로 가기">‹</button><h1>같이 하기</h1>${side}</header>`;
}
document.addEventListener('click', (e) => { if (e.target.closest('#back')) onBack(); });

// 대기실에서 뒤로 가기(‹·브라우저 뒤로 모두)로 방 만들기 화면(#없음)으로 나가려 할 때 갈 오락실 글 주소를 돌려주는 함수 (openRoom이 정함)
let leaveToPost = null;

function route() {
  // 대기실에서 뒤로 가서 방을 떠나는 경우: 그 방의 오락실 게시판 글이 있으면 방 만들기 화면 대신 그 글로 (사용자 요청 2026-12-04)
  const postUrl = !location.hash.slice(1) && leaveToPost ? leaveToPost() : null;
  leaveToPost = null;
  if (postUrl) { active?.stop(); active = null; location.replace(postUrl); return; }
  active?.stop();
  active = null;
  onBack = () => { location.href = '../'; };
  const raw = location.hash.slice(1);
  const code = cleanRoomName(raw);
  if (code && encodeURIComponent(code) !== raw) { location.replace('#' + encodeURIComponent(code)); return; } // 주소를 정리된 이름으로
  if (code) active = showRoom(code);
  else active = showLobby();
  scrollTo(0, 0);
}

// ── 처음: 새 방 만들기 ──
function showLobby() {
  app.innerHTML = `${header()}<main class="lobby" id="lobby"></main>`;
  const main = app.querySelector('#lobby');
  const stop = resolveIdentity(main, {
    title: '같이 하기',
    subtitle: `스도쿠 · 퀸즈 · 잇다 · 사다리 타기 · 최대 ${MAX_PLAYERS}명`,
    onReady: (me) => {
      main.innerHTML = `
        <section class="box">
          <p class="intro">방 이름으로 들어가요. <b>같은 이름</b>으로 들어온 사람끼리 모이고,<br>처음 쓰는 이름이면 새 방이 생겨요.</p>
          <form class="room-form" id="room-form">
            <input id="room-name" maxlength="${ROOM_NAME_MAX}" autocomplete="off" placeholder="방 이름 (비우면 자동)" aria-label="방 이름">
            <button class="primary-btn big">방 들어가기</button>
          </form>
        </section>`;
      main.prepend(identityBar(me, rerender));
      main.querySelector('#room-form').addEventListener('submit', (e) => {
        e.preventDefault();
        // 이름을 비우면 자동 이름. 같은 이름의 방에 사람이 있으면 거기로, 없으면 새로 생긴다
        const typed = cleanRoomName(main.querySelector('#room-name').value);
        const code = typed ?? makeRoomCode();
        // 직접 적은 이름이면 표시를 남긴다 → 그 이름으로 새 방을 만들게 되면 오락실 게시판에 방 글 (arcade.js)
        markNamed(sessionStorage, typed);
        location.hash = encodeURIComponent(code);
      });
    },
  });
  return { stop };
}

// ── 방 ──
function showRoom(code) {
  // 머리글 오른쪽: 🔄 동기화(방에 들어간 뒤 보임) + 🔗 링크 복사 (사용자 요청 2026-12-07)
  app.innerHTML = `${header('<span class="room-tools"><button class="share" id="sync" hidden>🔄 동기화</button><button class="share" id="share">🔗 링크</button></span>')}<main class="lobby" id="entry"></main>`;
  onBack = () => { location.hash = ''; }; // 입장 화면·대기실에서 뒤로 → 방 만들기 화면
  app.querySelector('#share').addEventListener('click', (e) => copyLink(code, e.currentTarget));
  const named = takeNamed(sessionStorage, code); // 방 만들기 화면에서 이 이름을 직접 적고 들어왔는지 (한 번만)
  let room = null;
  const stop = resolveIdentity(app.querySelector('#entry'), {
    title: '같이 하기 입장',
    subtitle: '친구가 보낸 방에 들어가요',
    onReady: (me) => { room = openRoom(code, me, named); },
  });
  return { stop() { stop(); room?.stop(); } };
}

// 방 화면 위쪽 알림 (2.5초 뒤 사라짐). kind 'bad'면 빨간 테두리, color면 그 색 테두리
function roomToast(parent) {
  const el = document.createElement('div');
  el.className = 'room-toast';
  el.setAttribute('role', 'status');
  el.hidden = true;
  parent.append(el);
  let timer = null;
  const show = (text, kind = null, color = null) => {
    el.textContent = text;
    el.className = `room-toast${kind ? ` ${kind}` : ''}`;
    el.style.setProperty('--c', color || '');
    el.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => { el.hidden = true; }, 2500);
  };
  show.stop = () => clearTimeout(timer);
  return show;
}

async function copyLink(code, btn) {
  const link = roomLink(code);
  const label = btn.textContent;
  try {
    await navigator.clipboard.writeText(link);
    btn.textContent = '✅ 복사했어요';
  } catch {
    prompt('이 링크를 친구에게 보내 주세요', link);
  }
  setTimeout(() => { btn.textContent = label; }, 1500);
}

// 오락실 게시판에 방 글 만들기 (기다리지 않음, 실패하면 조용히 넘어감) → 글 번호가 오면 done(번호)
// 실패하면(함수 없음·비회원 이름 없음·연결 실패 등) fail() — 방 채팅 안내를 그 사정으로 바꾸려고
function postToArcade(code, me, done, fail = () => {}) {
  // ?local 시험 모드에서는 만들지 않는다 (방 채팅 화면 시험 ?local&chat 만 가짜 서버로 부른다)
  if (!roomChatEnabled()) { console.info('[오락실 글] 서버 없는 시험 모드라 만들지 않음:', code); return; }
  getClient()
    .then((client) => createRoomPost({ rpc: (fn, args) => client.rpc(fn, args), room: code, me, storage: localStorage }))
    .then((id) => { if (id) done(id); else fail(); })
    .catch(() => fail());
}

// 게임 결과를 J-Board 오락실 게시판의 그 방 글 본문 아래에 올리기 (기다리지 않음, 실패하면 조용히 넘어감 — results.js)
// 게임 화면이 판정 담당 화면에서만 부른다. 오락실 글이 없으면 서버 함수가 적지 않는다
// → 이름 있는 방이면 그때 글을 만들고 다시 보낸다(made(글 번호)). 자동 이름 방은 그대로 글도 결과도 없음
function postResult(code, result, me, made) {
  // ?local 시험 모드에서는 보내지 않는다 (방 채팅 화면 시험 ?local&chat 만 가짜 서버로 보낸다)
  if (!roomChatEnabled()) { console.info('[게임 결과] 서버 없는 시험 모드라 보내지 않음:', code, result); return; }
  getClient()
    .then((client) => {
      const rpc = (fn, args) => client.rpc(fn, args);
      const revive = isRoomCode(code) ? null : async () => { const id = await createRoomPost({ rpc, room: code, me, storage: localStorage }); if (id) made(id); return id; };
      return reportResult({ rpc, room: code, result, revive });
    })
    .catch(() => {});
}

// named: 방 만들기 화면에서 이 이름을 직접 적고 들어왔는지 → 그러면 오락실 게시판에 방 글 (새 방이든 사람이 있는 방이든)
function openRoom(code, me, named = false) {
  const main = app.querySelector('#entry');
  main.innerHTML = `
    <section class="wait-room room-wait" id="wait"></section>
    <div id="game"></div>
    <section class="room-chat" id="room-chat" aria-label="방 채팅" hidden></section>
    <div class="vote-layer" id="vote" hidden></div>`;
  const waitEl = main.querySelector('#wait');
  const voteEl = main.querySelector('#vote');
  // 뒤로 가기(‹): 게임 중이면 대기실 이동 확인을 모두에게 (참가자 누구나, 혼자면 바로 대기실), 대기실이면 방 만들기 화면으로
  onBack = () => {
    if (meta.game?.phase === 'play' && isPlayer()) {
      if (!meta.game.vote) meta.request({ type: 'back', present: present() });
    } else {
      location.hash = '';
    }
  };
  const gameEl = main.querySelector('#game');
  let game = null;        // 지금 띄운 게임 화면 { stop, refresh? }
  let gameRound = 0;      // 띄운 게임의 판 번호
  let startedByMe = 0;    // 내가 시작 버튼을 눌러 시작한 판 번호 (그 판의 상태를 내가 만든다)
  let postId = null;      // 내가 만든 오락실 게시판 방 글 번호 (대기실에 링크)
  let closed = false;
  // 관리자 여부 (아이템전 고르기를 보일지). 확인되면 대기실을 다시 그린다
  let admin = false;
  const itemMenuShown = () => ITEM_MENU || admin;
  const newMenuShown = () => NEW_MENU || admin;
  isAdmin().then((yes) => {
    if (!yes || closed || admin) return;
    admin = true;
    if (meta.game && meta.game.phase !== 'play') renderWait();
  });
  // 방 채팅 (글 형식 4단계): 게임이 아니라 방에 붙는다 → 대기실·게임 화면 아래에 계속 있고, 게임을 바꿔도 떼지 않는다
  // J-Board 채팅 모듈에 채팅 키 arcade:<방 이름>으로 붙인다 (찾기만 하고 만들지 않음). 오락실 글이 없으면 상자에 "채팅 준비 중" 안내 (room-chat.js)
  const chat = mountRoomChat(main.querySelector('#room-chat'), code);
  // 이름을 직접 적고 들어왔으면 방에 사람이 있어도 오락실 글을 올린다 (사용자 결정 2026-12-12 "그렇게 고쳐줘":
  //   예전엔 아무도 없는 새 방일 때만 → 글이 지워졌거나 옮겨진 방에 다른 사람이 먼저 있으면 글·채팅이 다시 안 생겼다).
  //   하루 안에 같은 이름의 글이 있으면 서버가 그 글 번호를 돌려주므로 글이 겹쳐 생기지 않는다
  if (named) {
    chat?.setContext('posting');
    postToArcade(code, me, (id) => {
      if (closed) return;
      postId = id;
      chat?.setContext(null);
      chat?.retry(); // 하루 넘은 같은 이름 글의 채팅에 붙어 있었어도 새 글로 옮긴다 (모듈이 판단)
      if (meta.game && meta.game.phase !== 'play') renderWait();
    }, () => { if (!closed) chat?.setContext('failed'); });
  }
  // 대기실에서 뒤로 가기 → 이 방의 오락실 게시판 글 (채팅이 붙은 글 번호, 없으면 내가 만든 글 번호). 글 번호를 모르면 예전처럼 방 만들기 화면
  leaveToPost = () => {
    if (meta.game?.phase === 'play') return null;
    const id = chat?.postId ?? postId;
    return id ? postHref(id) : null;
  };
  let chatPhase = null;
  const voteSeen = new Map(); // 대기실 이동 확인 → 내 화면에서 처음 본 시각 (남은 시간은 기기 시계 차이 없이 이것으로)
  const toast = roomToast(main);

  // 🔄 동기화 단추: 방 상태와 게임 상태를 판정 담당에게서 다시 받아 덮어쓴다
  const syncBtn = app.querySelector('#sync');
  syncBtn.hidden = false;
  syncBtn.addEventListener('click', async () => {
    if (syncBtn.disabled) return;
    syncBtn.disabled = true;
    syncBtn.textContent = '🔄 맞추는 중…';
    const results = await Promise.all([meta.refresh(), game?.sync?.() ?? true]);
    if (closed) return;
    syncBtn.disabled = false;
    syncBtn.textContent = '🔄 동기화';
    toast(results.every(Boolean) ? '🔄 방과 게임을 최신 상태로 맞췄어요' : '연결이 불안정해요. 잠시 뒤 다시 눌러 주세요', results.every(Boolean) ? null : 'bad');
  });

  const meta = createSession({
    channel: `tgame-room:${code}`,
    me,
    Game: RoomMeta,
    // 방은 항상 이름으로만 정해진다: 같은 이름에 사람이 있으면 그 방으로, 아무도 없으면 이 이름으로 새 방
    // 오락실 글은 위에서(이름을 직접 적고 들어왔으면) 이미 올렸다. 이름을 적지 않고 새 방을 만들면 글·채팅 없음 (자동 이름 방, 사용자 결정 그대로)
    autoCreate: () => {
      if (!named) chat?.setContext('unnamed');
      return RoomMeta.create(lastChoice().kind, lastChoice().level, lastChoice().count);
    },
    hooks: {
      onEvent: (ev, mine) => {
        if (ev.type === 'start' && ev.player === me.id) startedByMe = ev.round;
        voteNotice(ev);
        sync();
      },
      onState: () => sync(),
      onChange: () => { sync(); game?.refresh?.(); },
    },
  });

  // 이 방의 참가자인지 (참가자면 누구나 모든 버튼을 쓸 수 있다. 정원이 차서 못 들어온 사람은 구경만)
  const isPlayer = () => !!meta.game?.players[me.id];
  // 지금 방에 있는 참가자 (소식이 끊긴 사람 빼고)
  const present = () => (meta.game?.order ?? []).filter((id) => meta.alive(id));
  const nameOf = (id) => esc(meta.game?.players[id]?.name ?? '');

  // ── 대기실 이동 확인 (사용자 요청 2026-12-07: 모두 확인하면 이동, 한 명이라도 취소하면 끝, 30초) ──
  const voteKey = (v) => `${v.by}:${v.at}`;
  function voteLeft(v) {
    const k = voteKey(v);
    if (!voteSeen.has(k)) voteSeen.set(k, Date.now());
    return Math.max(0, VOTE_MS - (Date.now() - voteSeen.get(k)));
  }
  // 세는 사람: 확인할 사람 중 지금 방에 있거나 이미 확인한 사람
  const voteCount = (v) => v.need.filter((id) => v.yes.includes(id) || meta.alive(id));

  function renderVote() {
    const m = meta.game;
    const v = m?.phase === 'play' ? m.vote : null;
    voteEl.hidden = !v;
    if (!v) { voteEl.innerHTML = ''; return; }
    const who = voteCount(v);
    const goal = majority(who.length); // 과반수가 확인하면 바로 대기실
    const mine = v.by === me.id;
    const yes = v.yes.includes(me.id);
    const no = v.no?.includes(me.id);
    const sec = Math.ceil(voteLeft(v) / 1000);
    const chips = who.map((id) => {
      const ok = v.yes.includes(id);
      const nay = v.no?.includes(id);
      return `<li class="${ok ? 'ok' : nay ? 'nay' : 'wait'}" style="--c:${m.players[id]?.color ?? 'var(--muted)'}">${ok ? '✔' : nay ? '✕' : '…'} ${nameOf(id)}${id === me.id ? '<span class="sr-only"> (나)</span>' : ''}</li>`;
    }).join('');
    let body;
    if (!isPlayer()) body = '<p>참가자들이 확인하는 중이에요</p>';
    else if (mine) body = '<div class="vote-btns"><button class="vote-no" data-v="no">요청 취소</button></div>';
    else if (yes) body = '<p>확인했어요. 남은 사람을 기다리는 중…</p><div class="vote-btns"><button class="vote-no" data-v="no">취소로 바꾸기</button></div>';
    else if (no) body = '<p>취소했어요. 과반수가 확인하면 대기실로 가요</p><div class="vote-btns"><button class="vote-ok" data-v="yes">확인으로 바꾸기</button></div>';
    else body = '<div class="vote-btns"><button class="vote-no" data-v="no">취소</button><button class="vote-ok" data-v="yes">확인</button></div>';
    voteEl.innerHTML = `
      <div class="vote-card" role="alertdialog" aria-modal="true" aria-labelledby="vote-title">
        <h2 id="vote-title">${mine ? '🏠 대기실로 갈까요?' : `<b>${nameOf(v.by)}</b> 님이<br>대기실 이동을 요청했어요`}</h2>
        ${mine ? `<p>과반수(${goal}명)가 확인하면 다 같이 대기실로 가요</p>` : ''}
        <div class="vote-count">${v.yes.length} / ${goal}명 확인 <small>(${who.length}명 중 과반수)</small></div>
        <div class="vote-bar"><i style="width:${Math.min(100, Math.round((v.yes.length / goal) * 100))}%"></i></div>
        <ul class="vote-who" aria-label="확인한 사람">${chips}</ul>
        ${body}
        <small class="vote-time">${voteTime(mine, sec)}</small>
      </div>`;
  }
  voteEl.addEventListener('click', (e) => {
    const a = e.target.closest('[data-v]')?.dataset.v;
    if (a && meta.game?.vote && isPlayer()) meta.request({ type: a });
  });
  const voteTime = (mine, sec) => (mine ? `${sec}초 안에 과반수가 확인하지 않으면 요청이 취소돼요` : `남은 시간 ${sec}초`);
  // 1초마다: 남은 시간 표시. 판정 담당 화면이면 시간이 다 됐는지, 확인 안 한 사람이 나가서 남은 사람이 모두 확인했는지 확인
  const voteTick = setInterval(() => {
    const v = meta.game?.phase === 'play' ? meta.game.vote : null;
    if (!v) return;
    const left = voteLeft(v);
    const t = voteEl.querySelector('.vote-time');
    if (t) t.textContent = voteTime(v.by === me.id, Math.ceil(left / 1000));
    if (!meta.amHost()) return;
    if (left <= 0) meta.request({ type: 'expire' });
    else if (v.yes.length >= majority(voteCount(v).length)) meta.request({ type: 'finish', present: present() }); // 나간 사람을 빼면 과반수
  }, 1000);

  // 확인 결과 알림
  function voteNotice(ev) {
    if (ev.type === 'unvote') {
      const text = { no: `✕ 취소한 사람이 많아 계속 게임해요`, cancel: `${nameOf(ev.player)} 님이 대기실 이동 요청을 취소했어요`, expire: '30초 안에 과반수가 확인하지 않아 요청이 취소됐어요' }[ev.why];
      toast(text, null, ev.why === 'no' ? meta.game?.players[ev.player]?.color : null);
    } else if (ev.type === 'back' && ev.vote) {
      toast('🏠 과반수가 확인해서 대기실로 왔어요');
    }
  }

  // 방 상태에 맞게 대기실 / 게임 화면을 바꾼다
  function sync() {
    const m = meta.game;
    const playing = m?.phase === 'play';
    if (playing && gameRound !== m.round) {
      game?.stop();
      gameRound = m.round;
      const opts = {
        channel: gameChannel(code, m),
        me,
        // 게임 안 판정 담당(화면엔 안 보임): 시작을 누른 사람(게임 자료를 만든 사람). 그 사람이 나가면 방의 판정 담당
        leader: () => (meta.game && meta.alive(meta.game.starter) ? meta.game.starter : meta.hostId()),
        // 게임이 끝나면 결과를 그 방의 오락실 글 본문 아래에 (판정 담당 화면에서 한 번, 임시 방은 서버가 적지 않음)
        onFinish: (result) => { if (!closed) postResult(code, result, me, (id) => { if (closed) return; postId = id; chat?.setContext(null); chat?.retry(); }); },
      };
      const mine = startedByMe === m.round; // 내가 시작한 판이면 내가 게임 상태를 처음 만든다
      // 피클·그림 맞히기: 시작할 때 방에 있는 사람이 자리 (그 뒤에 온 사람은 구경하다 다음 게임부터)
      const seats = present().map((id) => ({ id, ...m.players[id] }));
      if (m.kind === 'pickle') game = mountPickle(gameEl, { ...opts, creating: mine, seats, opts: m.opts, round: m.round });
      else if (m.kind === 'draw') game = mountDraw(gameEl, { ...opts, creating: mine, seats, opts: m.opts, round: m.round, chat });
      else if (m.kind === 'survivor') game = mountSurvivor(gameEl, { ...opts, creating: mine, onLeave: () => onBack() });
      else if (m.kind === 'survivor3d') game = mountSurvivor3D(gameEl, { ...opts, creating: mine, onLeave: () => onBack() });
      else if (m.kind === 'ffr') game = mountFFR(gameEl, { ...opts, creating: mine, onLeave: () => onBack() });
      else if (m.kind === 'strike') game = mountStrike(gameEl, { ...opts, creating: mine, onLeave: () => onBack() });
      else if (m.kind === 'dash') game = mountDash(gameEl, { ...opts, creating: mine, onLeave: () => onBack() });
      else if (m.kind === 'sudoku') game = mountSudoku(gameEl, { ...opts, level: mine ? m.level : null, items: m.mode === 'item' });
      else if (m.kind === 'queens') game = mountQueens(gameEl, { ...opts, level: mine ? m.level : null });
      else if (m.kind === 'zip') game = mountZip(gameEl, { ...opts, level: mine ? m.level : null, count: m.count });
      else game = mountLadder(gameEl, { ...opts, creating: mine });
    } else if (!playing && game) {
      game.stop();
      game = null;
      gameRound = 0;
      gameEl.innerHTML = '';
    }
    waitEl.hidden = playing;
    if (!playing) renderWait();
    renderVote();
    // 아직 채팅이 없으면 대기실 ↔ 게임이 바뀔 때(게임 시작 등) 다시 찾는다 (내가 들어온 뒤에 다른 사람이 오락실 글을 만든 경우)
    // 처음 방 상태를 받을 때는 이미 붙이는 중이라 부르지 않는다
    if (m && chatPhase !== m.phase) { const first = chatPhase === null; chatPhase = m.phase; if (!first) chat?.retry(); }
  }

  function renderWait() {
    const m = meta.game;
    if (meta.status === 'offline') { waitEl.innerHTML = '<p class="wait-note bad">연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요.</p>'; return; }
    if (!m) {
      waitEl.innerHTML = meta.lost
        ? `<div class="lost"><h2>방을 찾을 수 없어요</h2><p class="wait-note">모두 나가서 방이 닫혔거나 링크가 잘못됐어요.</p><a class="primary-btn" href="#">새 방 만들기</a></div>`
        : '<p class="wait-note">방에 들어가는 중…</p>';
      return;
    }
    const can = isPlayer(); // 참가자면 누구나 고르고 시작 (방장 개념 없음)
    const online = m.order.filter((id) => meta.online(id));
    waitEl.innerHTML = `
      <h2>대기실</h2>
      <p class="room-name">방 이름 <b>${esc(code)}</b></p>
      ${postId ? `<p class="room-post"><a href="${postHref(postId)}" target="_blank" rel="noopener">📝 오락실 게시판에 올린 방 글 보기</a></p>` : ''}
      <ul class="wait-list" aria-label="참가자">
        ${m.order.filter((id) => meta.shown(id)).map((id) => {
          const p = m.players[id];
          return `<li class="${meta.online(id) ? '' : 'away'}" style="--c:${p.color}"><span class="dot"></span>${esc(p.name)}${memberMark(p)}${hostMark(id === meta.hostId())}${id === me.id ? ' (나)' : ''}</li>`;
        }).join('')}
      </ul>
      <button class="invite" data-a="invite">🔗 초대 링크 복사</button>
      <h3>게임</h3>
      <div class="game-pick" role="group" aria-label="게임">
        ${Object.entries(GAMES).filter(([k, g]) => !g.hidden || newMenuShown() || m.kind === k).map(([k, g]) => `
          <button class="game-card" data-kind="${k}" aria-pressed="${m.kind === k}" ${can ? '' : 'disabled'}>
            <span class="emoji" aria-hidden="true">${g.emoji}</span><b>${g.name}</b><small>${g.desc}</small>
          </button>`).join('')}
      </div>
      ${!['ladder', 'pickle', 'draw', 'survivor', 'survivor3d', 'strike', 'ffr', 'dash'].includes(m.kind) ? `
        <h3>난이도</h3>
        <div class="level-pick" role="group" aria-label="난이도">
          ${({ queens: QUEENS_LEVELS, zip: ZIP_LEVELS }[m.kind] ?? LEVELS).map((l) => `<button data-level="${l.key}" class="level-${l.key}" aria-pressed="${l.key === m.level}" ${can ? '' : 'disabled'}>${l.name}${l.size ? `<small>${l.label}</small>` : ''}</button>`).join('')}
        </div>` : ''}
      ${m.kind === 'sudoku' && itemMenuShown() ? `
        <h3>방식</h3>
        <div class="level-pick mode-pick" role="group" aria-label="방식">
          <button data-mode="normal" aria-pressed="${m.mode !== 'item'}" ${can ? '' : 'disabled'}>일반</button>
          <button data-mode="item" aria-pressed="${m.mode === 'item'}" ${can ? '' : 'disabled'}>🎁 아이템전</button>
        </div>` : ''}
      ${m.kind === 'sudoku' && m.mode === 'item' ? '<p class="mode-note">🎁 아이템전: 선물 칸을 맞혀 아이템을 모으고 던져요</p>' : ''}
      ${m.kind === 'pickle' ? pickleOptions(m, can, online.length) : ''}
      ${m.kind === 'draw' ? drawOptions(m, can, online.length) : ''}
      ${m.kind === 'zip' ? `
        <h3>판수 <small class="wait-note">모두 같은 판을 같은 순서로</small></h3>
        <div class="level-pick count-pick" role="group" aria-label="판수">
          ${COUNTS.map((c) => `<button data-count="${c}" aria-pressed="${c === m.count}" ${can ? '' : 'disabled'}>${c}판</button>`).join('')}
        </div>` : ''}
      ${can
        ? `<button class="primary-btn big" data-a="start">시작하기 (${online.length}명)</button>
           <p class="wait-note">누구나 게임을 고르고 시작할 수 있어요</p>`
        : ''}
      ${!m.players[me.id] && m.full ? `<p class="wait-note">방이 가득 찼어요 (${MAX_PLAYERS}명). 구경만 할 수 있어요.</p>` : ''}`;
  }

  // 🥒 피클 대기실 설정: 컴퓨터 수(사람 + 컴퓨터 8명까지)·실력·끝 방식, 📖 게임 설명
  function pickleOptions(m, can, people) {
    const o = m.opts;
    const dis = can ? '' : 'disabled';
    const maxBots = Math.max(0, PICKLE_SEATS - Math.min(people, PICKLE_SEATS));
    const bots = Math.min(o.bots, maxBots);
    const total = Math.min(people, PICKLE_SEATS) + bots;
    return `
      <button class="invite guide-btn" data-a="pickle-guide">📖 게임 설명 · 카드와 피클 수 보기</button>
      <h3>🤖 컴퓨터 <small class="wait-note">사람 + 컴퓨터 ${PICKLE_SEATS}명까지</small></h3>
      <div class="level-pick bot-pick" role="group" aria-label="컴퓨터 수">
        <button data-opt="bots" data-v="${Math.max(0, bots - 1)}" ${dis} aria-label="컴퓨터 빼기">− 빼기</button>
        <span class="bot-count" aria-live="polite">🤖 ${bots}명</span>
        <button data-opt="bots" data-v="${Math.min(maxBots, bots + 1)}" ${dis} aria-label="컴퓨터 추가">+ 추가</button>
      </div>
      ${bots ? `<div class="level-pick" role="group" aria-label="컴퓨터 실력" style="grid-template-columns: repeat(${BOT_LEVELS.length}, 1fr)">
        ${BOT_LEVELS.map((l) => `<button data-opt="bot" data-v="${l.key}" aria-pressed="${o.bot === l.key}" ${dis}>${l.name}</button>`).join('')}
      </div>` : ''}
      <h3>끝</h3>
      <div class="level-pick end-pick" role="group" aria-label="끝 방식">
        ${ENDS.map((l) => `<button data-opt="end" data-v="${l.key}" aria-pressed="${o.end === l.key}" ${dis}>${l.name}</button>`).join('')}
      </div>
      <p class="mode-note">${total < 2 ? '혼자면 시작할 때 🤖 컴퓨터 1명이 같이 해요' : `🥒 ${total}명이 같이 해요${people > PICKLE_SEATS ? ` (${PICKLE_SEATS}명을 넘는 사람은 구경)` : ''}`}</p>`;
  }

  // ✏️ 그림 맞히기 대기실 설정: 한 사람 몇 번·시간·분야·우리끼리 단어 (그 방 그 판에만, 저장 안 함)
  function drawOptions(m, can, people) {
    const o = m.opts;
    const dis = can ? '' : 'disabled';
    return `
      <h3>한 사람 그리는 횟수</h3>
      <div class="level-pick" role="group" aria-label="그리는 횟수" style="grid-template-columns: repeat(${TURNS.length}, 1fr)">
        ${TURNS.map((t) => `<button data-opt="turns" data-v="${t}" aria-pressed="${o.turns === t}" ${dis}>${t}번</button>`).join('')}
      </div>
      <h3>그리는 시간</h3>
      <div class="level-pick" role="group" aria-label="그리는 시간" style="grid-template-columns: repeat(${SECS.length}, 1fr)">
        ${SECS.map((t) => `<button data-opt="secs" data-v="${t}" aria-pressed="${o.secs === t}" ${dis}>${t}초</button>`).join('')}
      </div>
      <h3>단어 분야</h3>
      <div class="level-pick cat-pick" role="group" aria-label="단어 분야" style="grid-template-columns: repeat(${CATS.length}, 1fr)">
        ${CATS.map((c) => `<button data-opt="cat" data-v="${c.key}" aria-pressed="${o.cat === c.key}" ${dis}>${c.name}</button>`).join('')}
      </div>
      <h3>우리끼리 단어 <small class="wait-note">이 방 이번 게임에만 · 쉼표로 나눠 ${MY_WORDS_MAX}개까지 · 저장 안 함</small></h3>
      <form class="my-words" data-a="words">
        <input name="w" maxlength="400" autocomplete="off" placeholder="예: 우리반, 담임쌤, 급식" value="${esc(o.words.join(', '))}" ${dis} aria-label="우리끼리 단어">
        <button ${dis}>적용</button>
      </form>
      ${o.words.length ? `<p class="mode-note">우리끼리 단어 ${o.words.length}개가 섞여 나와요</p>` : ''}
      <p class="mode-note">${people > MAX_DRAWERS ? `${MAX_DRAWERS}명까지 같이 해요 (넘는 사람은 구경)` : '정답은 방 채팅에 쳐요. 정답 단어는 ○○○로 가려져요'}</p>`;
  }
  waitEl.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-a="words"]');
    if (!f) return;
    e.preventDefault();
    const m = meta.game;
    if (!m || !isPlayer() || m.phase !== 'wait') return;
    meta.request({ type: 'choose', kind: m.kind, level: m.level, count: m.count, mode: m.mode, opts: { ...m.opts, words: cleanWords(f.elements.w.value) } });
  });

  waitEl.addEventListener('click', (e) => {
    const m = meta.game;
    if (!m) return;
    if (e.target.closest('[data-a="invite"]')) { copyLink(code, e.target.closest('button')); return; }
    if (e.target.closest('[data-a="pickle-guide"]')) { openPickleGuide(); return; }
    if (!isPlayer() || m.phase !== 'wait') return;
    const opt = e.target.closest('[data-opt]');
    if (opt) {
      const k = opt.dataset.opt;
      const v = ['bots', 'turns', 'secs'].includes(k) ? Number(opt.dataset.v) : opt.dataset.v;
      meta.request({ type: 'choose', kind: m.kind, level: m.level, count: m.count, mode: m.mode, opts: { ...m.opts, [k]: v } });
      return;
    }
    const kind = e.target.closest('[data-kind]')?.dataset.kind;
    const level = e.target.closest('[data-level]')?.dataset.level;
    const count = Number(e.target.closest('[data-count]')?.dataset.count) || null;
    const mode = e.target.closest('[data-mode]')?.dataset.mode ?? null;
    if (kind || level || count || mode) {
      const next = { kind: kind ?? m.kind, level: level ?? m.level, count: count ?? m.count };
      saveChoice(next); // 방식(아이템전)은 기억하지 않음 (메뉴에 아직 없어서 새 방에 저절로 켜지지 않게)
      meta.request({ type: 'choose', ...next, mode: mode ?? m.mode });
    } else if (e.target.closest('[data-a="start"]')) {
      meta.request({ type: 'start' });
    }
  });

  sync();
  return {
    stop() {
      closed = true;
      clearInterval(voteTick);
      toast.stop();
      game?.stop();
      chat?.destroy();
      meta.close();
    },
  };
}

addEventListener('hashchange', route);
route();
