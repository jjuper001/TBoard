// 사다리 게임 화면
//   ''            처음: 혼자 하기 / 같이 하기
//   '#solo'       혼자 하기: 이름·결과 정하기 → 사다리 → 공개
//   '#coop'       같이 하기 로비: 입장(회원/비회원) → 방 만들기, 방 코드로 들어가기
//   '#room-ABCD'  같이 하기 방
import {
  LadderRoom, makeLadder, MIN_LANES, MAX_LANES, RESULT_MAX, DEFAULT_LANES, defaultResults, numberWins, fitResults,
} from './ladder.js';
import { drawBoard, pickResult } from './board.js';
import { COLORS, MAX_PLAYERS, NAME_MAX, makeRoomCode, isRoomCode, esc, cleanText } from '../../common/util.js';
import { createSession } from '../../common/session.js';
import { resolveIdentity, identityBar, memberMark } from '../../common/identity.js';

const app = document.getElementById('app');
const SOLO_KEY = 'tgame-ladder-solo';
const CREATE_KEY = 'tgame-ladder-create';
let active = null;

const rerender = () => dispatchEvent(new HashChangeEvent('hashchange'));
const roomLink = (code) => `${location.origin}${location.pathname}${location.search}#room-${code}`;

function route() {
  active?.stop?.();
  active = null;
  const [key, n] = location.hash.slice(1).split('-');
  if (key === 'solo') active = showSolo();
  else if (key === 'coop') active = showLobby();
  else if (key === 'room' && isRoomCode(n)) active = showRoom(n);
  else showHome();
  scrollTo(0, 0);
}

function header(title, back, side = '<span></span>') {
  return `<header class="bar"><a class="back" href="${back}" aria-label="뒤로">‹</a><h1>${title}</h1>${side}</header>`;
}

// ── 처음 화면 ──
function showHome() {
  app.innerHTML = `
    ${header('사다리 타기', '../')}
    <main class="home">
      <div class="hero" aria-hidden="true">
        <svg viewBox="0 0 300 120"><g>
          <line x1="40" y1="0" x2="40" y2="120"/><line x1="110" y1="0" x2="110" y2="120"/>
          <line x1="190" y1="0" x2="190" y2="120"/><line x1="260" y1="0" x2="260" y2="120"/>
          <line x1="40" y1="30" x2="110" y2="30"/><line x1="190" y1="22" x2="260" y2="22"/>
          <line x1="110" y1="60" x2="190" y2="60"/><line x1="40" y1="88" x2="110" y2="88"/><line x1="190" y1="96" x2="260" y2="96"/>
        </g><polyline class="hero-path" points="110,0 110,30 40,30 40,88 110,88 110,120"/></svg>
      </div>
      <a class="mode-card" href="#solo"><span class="emoji" aria-hidden="true">🙋</span><span><b>혼자 하기</b><small>이름과 결과를 적고 한 화면에서 사다리 타기</small></span></a>
      <a class="mode-card" href="#coop"><span class="emoji" aria-hidden="true">👥</span><span><b>같이 하기</b><small>링크로 친구를 불러 각자 자리를 고르고 같이 공개 · 최대 ${MAX_PLAYERS}명</small></span></a>
    </main>`;
}

// ── 혼자 하기 ──
function loadSolo() {
  try {
    const s = JSON.parse(localStorage.getItem(SOLO_KEY));
    if (s && Number.isInteger(s.lanes) && s.lanes >= MIN_LANES && s.lanes <= MAX_LANES) return s;
  } catch {}
  return { lanes: DEFAULT_LANES, names: [], results: defaultResults(DEFAULT_LANES) };
}
function saveSolo(s) { try { localStorage.setItem(SOLO_KEY, JSON.stringify(s)); } catch {} }

function showSolo() {
  const s = loadSolo();
  drawSoloSetup(s);
  return null;
}

function drawSoloSetup(s) {
  const rows = Array.from({ length: s.lanes }, (_, i) => `
    <li style="--c:${COLORS[i % COLORS.length]}">
      <span class="num">${i + 1}</span>
      <input data-name="${i}" maxlength="${NAME_MAX}" placeholder="참가자 ${i + 1}" value="${esc(s.names[i] ?? '')}" aria-label="${i + 1}번 이름">
      <button class="rbtn" data-result="${i}" aria-label="${i + 1}번 결과 바꾸기">${esc(s.results[i] ?? '꽝')}</button>
    </li>`).join('');
  app.innerHTML = `
    ${header('혼자 하기', '#')}
    <main class="setup">
      <div class="stepper" aria-label="인원">
        <span>인원</span>
        <button data-step="-1" aria-label="한 명 빼기">−</button>
        <b>${s.lanes}명</b>
        <button data-step="1" aria-label="한 명 더하기">+</button>
      </div>
      <p class="hint">이름을 적고, 결과 칸을 눌러 당첨 · 꽝 · 직접 입력 중에 골라요. 결과는 사다리로 섞여요.</p>
      <div class="cols-head"><span></span><span>이름</span><span>결과</span></div>
      <ol class="solo-list">${rows}</ol>
      <button class="primary big" id="go">사다리 만들기</button>
    </main>`;
  const read = () => {
    s.names = [...app.querySelectorAll('[data-name]')].map((el) => el.value);
  };
  app.querySelector('.solo-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-result]');
    if (!b) return;
    const i = Number(b.dataset.result);
    const picked = await pickResult(`${i + 1}번 결과`, s.results[i]);
    if (picked === null) return;
    read();
    s.results[i] = picked;
    s.results = numberWins(s.results);
    saveSolo(s);
    drawSoloSetup(s);
  });
  app.querySelector('.stepper').addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    read();
    const lanes = Math.max(MIN_LANES, Math.min(MAX_LANES, s.lanes + Number(b.dataset.step)));
    if (lanes === s.lanes) return;
    s.results = fitResults(s.results, lanes);
    s.lanes = lanes;
    saveSolo(s);
    drawSoloSetup(s);
  });
  app.querySelector('#go').addEventListener('click', () => {
    read();
    saveSolo(s);
    drawSoloPlay(s, Math.floor(Math.random() * 2 ** 32));
  });
}

function drawSoloPlay(s, seed) {
  const names = Array.from({ length: s.lanes }, (_, i) => cleanText(s.names[i], NAME_MAX) ?? `참가자 ${i + 1}`);
  const results = Array.from({ length: s.lanes }, (_, i) => cleanText(s.results[i], RESULT_MAX) ?? '꽝');
  const ladder = makeLadder(s.lanes, seed);
  const ends = Array(s.lanes).fill(null); // 출발점 → 도착점 (공개된 것만)
  app.innerHTML = `
    ${header('사다리 타기', '#solo')}
    <main class="play">
      <p class="hint">이름을 누르면 길이 나타나요.</p>
      <div id="board"></div>
      <div class="actions">
        <button id="all" class="primary">모두 공개</button>
        <button id="shuffle">다시 섞기</button>
        <button id="edit">고치기</button>
      </div>
      <ol class="summary" id="summary" hidden></ol>
    </main>`;
  const board = drawBoard(app.querySelector('#board'), {
    lanes: s.lanes,
    ladder,
    top: names.map((n, i) => ({ html: esc(n), color: COLORS[i % COLORS.length] })),
    bottom: results.map((r) => ({ html: `<span class="rlabel">${esc(r)}</span><span class="who"></span>` })),
    onTop: (lane) => reveal(lane),
  });
  async function reveal(lane) {
    const end = await board.drawPath(lane, COLORS[lane % COLORS.length], true, names[lane]);
    if (ends[lane] !== null) return;
    ends[lane] = end;
    addWho(end, names[lane], COLORS[lane % COLORS.length]);
    if (ends.every((x) => x !== null)) showSummary();
  }
  function addWho(end, name, color) {
    const who = app.querySelector(`.lresult[data-lane="${end}"] .who`);
    if (who) who.innerHTML = `<span style="color:${color}">${esc(name)}</span>`;
  }
  function showSummary() {
    const el = app.querySelector('#summary');
    el.innerHTML = names.map((n, i) => `<li style="--c:${COLORS[i % COLORS.length]}"><span>${esc(n)}</span><b>${esc(results[ends[i]])}</b></li>`).join('');
    el.hidden = false;
  }
  app.querySelector('#all').addEventListener('click', () => names.forEach((_, i) => reveal(i)));
  app.querySelector('#shuffle').addEventListener('click', () => drawSoloPlay(s, Math.floor(Math.random() * 2 ** 32)));
  app.querySelector('#edit').addEventListener('click', () => drawSoloSetup(s));
}

// ── 같이 하기: 로비 ──
function showLobby() {
  app.innerHTML = `${header('같이 하기', '#')}<main class="setup" id="lobby"></main>`;
  const main = app.querySelector('#lobby');
  const stop = resolveIdentity(main, {
    title: '같이 하는 사다리',
    subtitle: `링크로 친구를 불러요 · 최대 ${MAX_PLAYERS}명`,
    onReady: (me) => {
      main.innerHTML = `
        <section class="box">
          <h2>방 만들기</h2>
          <p class="hint">방을 만들고 링크를 보내면 친구들이 각자 자리를 골라요.</p>
          <button class="primary big" id="create">새 방 만들기</button>
        </section>
        <section class="box">
          <h2>방 들어가기</h2>
          <form class="join" id="join">
            <input id="code" maxlength="4" autocapitalize="characters" autocomplete="off" placeholder="방 코드 4글자" aria-label="방 코드">
            <button>들어가기</button>
          </form>
          <p class="msg" id="msg" role="alert"></p>
        </section>`;
      main.prepend(identityBar(me, rerender));
      main.querySelector('#create').addEventListener('click', () => {
        const code = makeRoomCode();
        try { sessionStorage.setItem(CREATE_KEY, code); } catch {}
        location.hash = `room-${code}`;
      });
      const codeInput = main.querySelector('#code');
      codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.toUpperCase(); });
      main.querySelector('#join').addEventListener('submit', (e) => {
        e.preventDefault();
        const code = codeInput.value.trim().toUpperCase();
        if (!isRoomCode(code)) {
          main.querySelector('#msg').textContent = '방 코드 4글자를 확인해 주세요.';
          return;
        }
        location.hash = `room-${code}`;
      });
    },
  });
  return { stop };
}

// ── 같이 하기: 방 ──
function showRoom(code) {
  let creating = false;
  try {
    creating = sessionStorage.getItem(CREATE_KEY) === code;
    sessionStorage.removeItem(CREATE_KEY);
  } catch {}
  app.innerHTML = `${header(`방 <span class="code">${esc(code)}</span>`, '#coop')}<main class="setup" id="entry"></main>`;
  let room = null;
  const stop = resolveIdentity(app.querySelector('#entry'), {
    title: `방 ${code} 입장`,
    subtitle: '같이 하는 사다리',
    onReady: (me) => { room = openRoomView(code, me, creating); },
  });
  return { stop() { stop(); room?.stop(); } };
}

function openRoomView(code, me, creating) {
  app.innerHTML = `
    ${header(`방 <span class="code">${esc(code)}</span>`, '#coop', '<button class="share" id="share">링크 복사</button>')}
    <main class="play">
      <p class="status" id="status" role="status"></p>
      <ul class="players" id="players" aria-label="참가자"></ul>
      <p class="hint" id="hint"></p>
      <div id="board"></div>
      <div class="actions" id="actions"></div>
      <ol class="summary" id="summary" hidden></ol>
    </main>`;
  const $ = (sel) => app.querySelector(sel);
  let board = null;

  const session = createSession({
    channel: `tgame-ladder:${code}`,
    me,
    Game: LadderRoom,
    create: () => (creating ? LadderRoom.create() : null),
    hooks: {
      onEvent: (ev) => {
        const g = session.game;
        if (ev.type === 'reveal' || ev.type === 'revealAll') {
          animateRevealed();
          renderActions();
          renderStatus();
        } else if (ev.type === 'join' && g.phase === 'play') {
          renderPlayers();
          renderStatus();
        } else {
          renderAll();
        }
      },
      onState: () => renderAll(),
      onChange: () => { renderStatus(); renderPlayers(); renderActions(); },
    },
  });

  const color = (id) => session.game?.players[id]?.color ?? '#999';
  const nameOf = (id) => session.game?.players[id]?.name ?? '';

  function renderAll() {
    renderStatus();
    renderPlayers();
    renderBoard();
    renderActions();
  }

  function renderStatus() {
    const g = session.game;
    const el = $('#status');
    el.classList.toggle('bad', session.status === 'offline');
    if (session.status === 'offline') el.textContent = '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요.';
    else if (session.status === 'connecting') el.textContent = '연결하는 중…';
    else if (!g) el.textContent = session.lost ? '방을 찾을 수 없어요. 코드를 확인하거나 새 방을 만들어 주세요.' : '방 정보를 받는 중…';
    else if (!g.players[me.id] && g.full) el.textContent = `방이 가득 찼어요 (${MAX_PLAYERS}명). 구경만 할 수 있어요.`;
    else {
      const others = g.order.filter((id) => id !== me.id && session.online(id)).length;
      el.textContent = (others ? `${others}명과 함께` : '친구에게 방 코드나 링크를 보내 주세요') +
        ` · ${g.lanes}줄` + (g.phase === 'play' ? ' · 공개 중' : ' · 준비 중');
    }
  }

  function renderPlayers() {
    const g = session.game;
    if (!g) { $('#players').innerHTML = ''; return; }
    const host = session.peers[0]?.id;
    $('#players').innerHTML = g.order.map((id) => {
      const p = g.players[id];
      const lane = g.laneOf(id);
      return `<li class="${session.online(id) ? '' : 'away'}" style="--c:${p.color}">
        <span class="dot"></span><span>${esc(p.name)}${memberMark(p)}${id === me.id ? ' (나)' : ''}${id === host ? ' 👑' : ''}</span>
        ${lane >= 0 ? `<small>${lane + 1}번</small>` : ''}</li>`;
    }).join('');
  }

  function renderBoard() {
    const g = session.game;
    if (!g) { $('#board').innerHTML = ''; return; }
    const host = session.amHost();
    const mine = g.laneOf(me.id);
    if (g.phase === 'setup') {
      $('#hint').textContent = g.players[me.id]
        ? (mine >= 0 ? '자리를 골랐어요. 다시 누르면 취소돼요.' : '위에서 내 자리를 골라요. 안 고르면 시작할 때 남은 자리에 무작위로 들어가요.') +
          (host ? ' 아래 결과 칸을 눌러 당첨·꽝을 정해요.' : '')
        : '';
      board = drawBoard($('#board'), {
        lanes: g.lanes,
        ladder: null,
        cover: host ? '시작을 누르면 사다리가 나타나요' : '방장이 시작하면 사다리가 나타나요',
        top: g.picks.map((id, i) => id
          ? { html: esc(nameOf(id)), color: color(id), cls: id === me.id ? 'mine' : 'taken' }
          : { html: `<span class="empty">${i + 1}번</span>`, cls: 'free', title: `${i + 1}번 자리 고르기` }),
        bottom: g.results.map((r) => ({ html: `<span class="rlabel">${esc(r)}</span>`, cls: host ? 'editable' : '' })),
        // 방장만: 결과 칸을 누르면 당첨 / 꽝 / 직접 입력
        onBottom: host ? async (lane) => {
          const picked = await pickResult(`${lane + 1}번 결과`, g.results[lane]);
          const now = session.game;
          if (picked === null || !now || now.phase !== 'setup' || lane >= now.lanes) return;
          const results = now.results.slice();
          results[lane] = picked;
          session.request({ type: 'config', lanes: now.lanes, results });
        } : null,
        onTop: (lane) => {
          if (!g.players[me.id]) return;
          if (g.picks[lane] === me.id) session.request({ type: 'pick', lane: null });
          else if (!g.picks[lane]) session.request({ type: 'pick', lane });
        },
      });
    } else {
      $('#hint').textContent = mine >= 0 && !g.revealed[mine] ? '내 이름을 누르면 길이 나타나요.' : '';
      board = drawBoard($('#board'), {
        lanes: g.lanes,
        ladder: g.ladder,
        top: g.picks.map((id, i) => id
          ? { html: esc(nameOf(id)), color: color(id), cls: id === me.id ? 'mine' : 'taken' }
          : { html: `<span class="empty">${i + 1}번</span>`, cls: 'free' }),
        bottom: g.results.map((r) => ({ html: `<span class="rlabel">${esc(r)}</span><span class="who"></span>` })),
        onTop: (lane) => {
          if (!g.picks[lane] || g.revealed[lane]) return;
          if (g.picks[lane] === me.id || host) session.request({ type: 'reveal', lane });
        },
      });
      // 이미 공개된 길은 바로 그린다
      g.revealed.forEach((on, lane) => {
        if (on && g.picks[lane]) {
          board.drawPath(lane, color(g.picks[lane]), false);
          addWho(lane);
        }
      });
      renderSummary();
    }
  }

  // 새로 공개된 줄을 애니메이션으로 그린다
  function animateRevealed() {
    const g = session.game;
    if (!board || g.phase !== 'play') return;
    g.revealed.forEach((on, lane) => {
      if (!on || !g.picks[lane] || board.drawn.has(lane)) return;
      board.drawPath(lane, color(g.picks[lane]), true, nameOf(g.picks[lane])).then(() => {
        addWho(lane);
        renderSummary();
      });
    });
    const mine = g.laneOf(me.id);
    $('#hint').textContent = mine >= 0 && !g.revealed[mine] ? '내 이름을 누르면 길이 나타나요.' : '';
  }

  function addWho(lane) {
    const g = session.game;
    const id = g.picks[lane];
    const who = app.querySelector(`.lresult[data-lane="${g.endOf(lane)}"] .who`);
    if (who && id) who.innerHTML = `<span style="color:${color(id)}">${esc(nameOf(id))}</span>`;
  }

  // 모두 공개되고 그려지면 결과 목록
  function renderSummary() {
    const g = session.game;
    const el = $('#summary');
    const done = g.phase === 'play' && g.allRevealed &&
      g.picks.every((id, lane) => !id || board?.drawn.has(lane)) &&
      [...app.querySelectorAll('.who')].filter((w) => w.textContent).length === g.picks.filter(Boolean).length;
    el.hidden = !done;
    if (!done) return;
    el.innerHTML = g.picks.map((id, lane) => id ? { id, lane } : null).filter(Boolean)
      .map(({ id, lane }) => `<li style="--c:${color(id)}"><span>${esc(nameOf(id))}${id === me.id ? ' (나)' : ''}</span><b>${esc(g.results[g.endOf(lane)])}</b></li>`).join('');
  }

  function renderActions() {
    const g = session.game;
    const el = $('#actions');
    if (!g) { el.innerHTML = ''; return; }
    const host = session.amHost();
    const mine = g.laneOf(me.id);
    let html = '';
    if (g.phase === 'setup') {
      if (host) {
        html = `
          <div class="stepper"><span>줄 수</span>
            <button data-a="minus" aria-label="줄 빼기" ${g.lanes <= MIN_LANES ? 'disabled' : ''}>−</button><b>${g.lanes}줄</b>
            <button data-a="plus" aria-label="줄 더하기" ${g.lanes >= MAX_LANES ? 'disabled' : ''}>+</button></div>
          <button data-a="fit" ${g.order.length < MIN_LANES ? 'disabled' : ''}>참가자 수(${g.order.length}명)에 맞추기</button>
          <button data-a="start" class="primary big" ${g.picks.some(Boolean) || g.order.some((id) => session.online(id)) ? '' : 'disabled'}>시작</button>`;
      }
    } else {
      if (mine >= 0 && !g.revealed[mine]) html += '<button data-a="mine" class="primary big">내 결과 보기</button>';
      if (host) {
        if (!g.allRevealed) html += '<button data-a="all">모두 공개</button>';
        html += '<button data-a="again">다시 하기</button>';
      }
    }
    el.innerHTML = html;
  }

  $('#actions').addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    const g = session.game;
    if (!a || !g) return;
    const config = (lanes) => session.request({
      type: 'config', lanes, results: Array.from({ length: lanes }, (_, i) => g.results[i] ?? '꽝'),
    });
    if (a === 'minus') config(g.lanes - 1);
    if (a === 'plus') config(g.lanes + 1);
    if (a === 'fit') config(Math.max(MIN_LANES, Math.min(MAX_LANES, g.order.length)));
    if (a === 'start') session.request({ type: 'start', present: session.peers.map((p) => p.id) });
    if (a === 'mine') session.request({ type: 'reveal', lane: g.laneOf(me.id) });
    if (a === 'all') session.request({ type: 'revealAll' });
    if (a === 'again') session.request({ type: 'again' });
  });

  $('#share').addEventListener('click', async (e) => {
    const link = roomLink(code);
    try {
      await navigator.clipboard.writeText(link);
      e.target.textContent = '복사했어요';
    } catch {
      prompt('이 링크를 친구에게 보내 주세요', link);
    }
    setTimeout(() => { e.target.textContent = '링크 복사'; }, 1500);
  });

  renderAll();
  return { stop() { session.close(); } };
}

addEventListener('hashchange', route);
route();
