// 같이 하기 방 (스도쿠·사다리 공통 대기실)
//   ''       입장(회원/비회원) → 새 방 만들기
//   '#ABCD'  방: 입장 → 대기실(게임·난이도 고르기, 초대 링크) → 게임
// 방 상태는 채널 tgame-room:<코드>, 게임은 판마다 채널 tgame-<게임>:<코드>:<판 번호> (room.js의 gameChannel)
import { RoomMeta, GAMES, gameChannel } from './room.js';
import { LEVELS } from '../../sudoku/js/sudoku.js';
import { makeRoomCode, isRoomCode, esc, MAX_PLAYERS } from '../../common/util.js';
import { createSession } from '../../common/session.js';
import { resolveIdentity, identityBar, memberMark } from '../../common/identity.js';
import { mountSudoku } from '../../sudoku/js/coop-view.js';
import { mountLadder } from '../../ladder/js/room-view.js';

const app = document.getElementById('app');
const CREATE_KEY = 'tgame-room-create';   // 이 탭에서 방금 만든 방 코드 (sessionStorage)
const CHOICE_KEY = 'tgame-room-choice';   // 마지막으로 고른 게임·난이도 (localStorage)
let active = null;

const rerender = () => dispatchEvent(new HashChangeEvent('hashchange'));
const roomLink = (code) => `${location.origin}${location.pathname}${location.search}#${code}`;
const levelName = (key) => LEVELS.find((l) => l.key === key)?.name ?? key;

function lastChoice() {
  try {
    const c = JSON.parse(localStorage.getItem(CHOICE_KEY));
    if (c && GAMES[c.kind] && LEVELS.some((l) => l.key === c.level)) return c;
  } catch {}
  return { kind: 'sudoku', level: 'easy' };
}
function saveChoice(c) { try { localStorage.setItem(CHOICE_KEY, JSON.stringify(c)); } catch {} }

function header(side = '<span></span>') {
  return `<header class="bar"><a class="back" href="../" aria-label="게임 목록">‹</a><h1>같이 하기</h1>${side}</header>`;
}

function route() {
  active?.stop();
  active = null;
  const code = location.hash.slice(1).toUpperCase();
  if (isRoomCode(code)) active = showRoom(code);
  else active = showLobby();
  scrollTo(0, 0);
}

// ── 처음: 새 방 만들기 ──
function showLobby() {
  app.innerHTML = `${header()}<main class="lobby" id="lobby"></main>`;
  const main = app.querySelector('#lobby');
  const stop = resolveIdentity(main, {
    title: '같이 하기',
    subtitle: `스도쿠 · 사다리 타기 · 최대 ${MAX_PLAYERS}명`,
    onReady: (me) => {
      main.innerHTML = `
        <section class="box">
          <p class="intro">방을 만들고 <b>초대 링크</b>를 보내요.<br>다 모이면 대기실에서 게임을 고르고 시작해요.</p>
          <button class="primary-btn big" id="create">새 방 만들기</button>
        </section>`;
      main.prepend(identityBar(me, rerender));
      main.querySelector('#create').addEventListener('click', () => {
        const code = makeRoomCode();
        try { sessionStorage.setItem(CREATE_KEY, code); } catch {}
        location.hash = code;
      });
    },
  });
  return { stop };
}

// ── 방 ──
function showRoom(code) {
  let creating = false;
  try {
    creating = sessionStorage.getItem(CREATE_KEY) === code;
    sessionStorage.removeItem(CREATE_KEY);
  } catch {}
  app.innerHTML = `${header('<button class="share" id="share">🔗 링크 복사</button>')}<main class="lobby" id="entry"></main>`;
  app.querySelector('#share').addEventListener('click', (e) => copyLink(code, e.currentTarget));
  let room = null;
  const stop = resolveIdentity(app.querySelector('#entry'), {
    title: '같이 하기 입장',
    subtitle: '친구가 보낸 방에 들어가요',
    onReady: (me) => { room = openRoom(code, me, creating); },
  });
  return { stop() { stop(); room?.stop(); } };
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

function openRoom(code, me, creating) {
  const main = app.querySelector('#entry');
  main.innerHTML = `
    <section class="wait-room room-wait" id="wait"></section>
    <div class="hostbar" id="hostbar" hidden><button data-a="back">↩ 대기실로 돌아가기</button></div>
    <div id="game"></div>`;
  const waitEl = main.querySelector('#wait');
  const hostbar = main.querySelector('#hostbar');
  hostbar.addEventListener('click', () => {
    if (confirm('게임을 끝내고 모두 대기실로 돌아갈까요?')) meta.request({ type: 'back' });
  });
  const gameEl = main.querySelector('#game');
  let game = null;        // 지금 띄운 게임 화면 { stop, refresh? }
  let gameRound = 0;      // 띄운 게임의 판 번호
  let startedByMe = 0;    // 내가 시작 버튼을 눌러 시작한 판 번호 (그 판의 상태를 내가 만든다)

  const meta = createSession({
    channel: `tgame-room:${code}`,
    me,
    Game: RoomMeta,
    create: () => (creating ? RoomMeta.create(lastChoice().kind, lastChoice().level) : null),
    hooks: {
      onEvent: (ev, mine) => {
        if (ev.type === 'start' && ev.player === me.id) startedByMe = ev.round;
        sync();
      },
      onState: () => sync(),
      onChange: () => { sync(); game?.refresh?.(); },
    },
  });

  // 이 방의 참가자인지 (참가자면 누구나 모든 버튼을 쓸 수 있다. 정원이 차서 못 들어온 사람은 구경만)
  const isPlayer = () => !!meta.game?.players[me.id];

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
        canBack: isPlayer,
        onBack: () => meta.request({ type: 'back' }),
        // 게임 안 판정 담당(화면엔 안 보임): 시작을 누른 사람(게임 자료를 만든 사람). 그 사람이 나가면 방의 판정 담당
        leader: () => (meta.game && meta.alive(meta.game.starter) ? meta.game.starter : meta.hostId()),
      };
      game = m.kind === 'sudoku'
        ? mountSudoku(gameEl, { ...opts, level: startedByMe === m.round ? m.level : null })
        : mountLadder(gameEl, { ...opts, creating: startedByMe === m.round });
    } else if (!playing && game) {
      game.stop();
      game = null;
      gameRound = 0;
      gameEl.innerHTML = '';
    }
    waitEl.hidden = playing;
    hostbar.hidden = !(playing && isPlayer()); // 게임 중 참가자 누구나
    if (!playing) renderWait();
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
      <ul class="wait-list" aria-label="참가자">
        ${m.order.map((id) => {
          const p = m.players[id];
          return `<li class="${meta.online(id) ? '' : 'away'}" style="--c:${p.color}"><span class="dot"></span>${esc(p.name)}${memberMark(p)}${id === me.id ? ' (나)' : ''}</li>`;
        }).join('')}
      </ul>
      <button class="invite" data-a="invite">🔗 초대 링크 복사</button>
      <h3>게임</h3>
      <div class="game-pick" role="group" aria-label="게임">
        ${Object.entries(GAMES).map(([k, g]) => `
          <button class="game-card" data-kind="${k}" aria-pressed="${m.kind === k}" ${can ? '' : 'disabled'}>
            <span class="emoji" aria-hidden="true">${g.emoji}</span><b>${g.name}</b><small>${g.desc}</small>
          </button>`).join('')}
      </div>
      ${m.kind === 'sudoku' ? `
        <h3>난이도</h3>
        <div class="level-pick" role="group" aria-label="난이도">
          ${LEVELS.map((l) => `<button data-level="${l.key}" class="level-${l.key}" aria-pressed="${l.key === m.level}" ${can ? '' : 'disabled'}>${l.name}</button>`).join('')}
        </div>` : ''}
      ${can
        ? `<button class="primary-btn big" data-a="start">시작하기 (${online.length}명)</button>
           <p class="wait-note">누구나 게임을 고르고 시작할 수 있어요</p>`
        : ''}
      ${!m.players[me.id] && m.full ? `<p class="wait-note">방이 가득 찼어요 (${MAX_PLAYERS}명). 구경만 할 수 있어요.</p>` : ''}`;
  }

  waitEl.addEventListener('click', (e) => {
    const m = meta.game;
    if (!m) return;
    if (e.target.closest('[data-a="invite"]')) { copyLink(code, e.target.closest('button')); return; }
    if (!isPlayer() || m.phase !== 'wait') return;
    const kind = e.target.closest('[data-kind]')?.dataset.kind;
    const level = e.target.closest('[data-level]')?.dataset.level;
    if (kind || level) {
      const next = { kind: kind ?? m.kind, level: level ?? m.level };
      saveChoice(next);
      meta.request({ type: 'choose', ...next });
    } else if (e.target.closest('[data-a="start"]')) {
      meta.request({ type: 'start' });
    }
  });

  sync();
  return {
    stop() {
      game?.stop();
      meta.close();
    },
  };
}

addEventListener('hashchange', route);
route();
