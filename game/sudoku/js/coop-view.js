// 협동 스도쿠 화면
//   '#coop'       로비: 입장(회원/비회원) → 방 만들기(난이도), 방 코드로 들어가기
//   '#room-ABCD'  방: 입장(로그인돼 있으면 바로) → 같이 채우는 판, 참가자 점수, 결과
import { LEVELS, PEERS } from './sudoku.js';
import { CoopGame, POINTS, MAX_PLAYERS } from './coop.js';
import { makeRoomCode, isRoomCode, esc } from '../../common/util.js';
import { createSession } from '../../common/session.js';
import { resolveIdentity, identityBar, memberMark } from '../../common/identity.js';
import { makeTapper, toggleGuide } from './guide.js';

const CREATE_KEY = 'tgame-sudoku-create';
const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
const levelName = (key) => LEVELS.find((l) => l.key === key)?.name ?? key;
const roomLink = (code) => `${location.origin}${location.pathname}${location.search}#room-${code}`;
const rerender = () => dispatchEvent(new HashChangeEvent('hashchange'));

function readCreate() {
  try {
    const v = JSON.parse(sessionStorage.getItem(CREATE_KEY));
    sessionStorage.removeItem(CREATE_KEY);
    return v;
  } catch { return null; }
}

// ── 로비 ──
export function showLobby(app) {
  app.innerHTML = `
    <header class="bar">
      <a class="back" href="#" aria-label="난이도 선택">‹</a>
      <h1>같이 하기</h1><span></span>
    </header>
    <main class="coop-lobby" id="lobby"></main>`;
  const main = app.querySelector('#lobby');
  const stop = resolveIdentity(main, {
    title: '같이 하기',
    subtitle: `한 판을 최대 ${MAX_PLAYERS}명이 같이 채워요`,
    onReady: (me) => drawLobby(main, me),
  });
  return { save() {}, stop };
}

function drawLobby(main, me) {
  main.innerHTML = `
    <p class="coop-intro">한 판을 최대 ${MAX_PLAYERS}명이 같이 채워요. 맞는 숫자를 먼저 넣으면 <b>+${POINTS.hit}점</b>, 틀리면 <b>${POINTS.miss}점</b>.</p>
    <section class="box">
      <h2>방 만들기</h2>
      <div class="level-pick">
        ${LEVELS.map((l) => `<button data-level="${l.key}" class="level-${l.key}">${l.name}</button>`).join('')}
      </div>
    </section>
    <section class="box">
      <h2>방 들어가기</h2>
      <form class="join" id="join">
        <input id="code" maxlength="4" autocapitalize="characters" autocomplete="off" placeholder="방 코드 4글자" aria-label="방 코드">
        <button>들어가기</button>
      </form>
    </section>
    <p class="coop-msg" id="msg" role="alert"></p>`;
  main.prepend(identityBar(me, rerender));
  const codeInput = main.querySelector('#code');
  main.querySelector('.level-pick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-level]');
    if (!b) return;
    const code = makeRoomCode();
    try { sessionStorage.setItem(CREATE_KEY, JSON.stringify({ code, level: b.dataset.level })); } catch {}
    location.hash = `room-${code}`;
  });
  codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.toUpperCase(); });
  main.querySelector('#join').addEventListener('submit', (e) => {
    e.preventDefault();
    const code = codeInput.value.trim().toUpperCase();
    if (!isRoomCode(code)) {
      main.querySelector('#msg').textContent = '방 코드 4글자를 확인해 주세요.';
      codeInput.focus();
      return;
    }
    location.hash = `room-${code}`;
  });
}

// ── 방 ──
export function showRoom(app, code) {
  const intent = readCreate();
  const creating = intent?.code === code ? intent.level : null;
  app.innerHTML = `
    <header class="bar"><a class="back" href="#coop" aria-label="같이 하기">‹</a><h1>방 <span class="code">${esc(code)}</span></h1><span></span></header>
    <main class="coop-lobby" id="entry"></main>`;
  let room = null;
  const stop = resolveIdentity(app.querySelector('#entry'), {
    title: `방 ${code} 입장`,
    subtitle: '같이 하는 스도쿠',
    onReady: (me) => { room = openRoomView(app, code, me, creating); },
  });
  return {
    save() {},
    stop() { stop(); room?.stop(); },
  };
}

function openRoomView(app, code, me, creating) {
  let selected = null;
  let noteMode = false;
  let guide = 0; // 가이드 숫자: 판에서 같은 숫자를 강조 (0이면 없음)
  let notes = Array(81).fill(0);
  const pending = new Map(); // 칸 → { d, at }: 방장의 채점을 기다리는 숫자

  app.innerHTML = `
    <header class="bar">
      <a class="back" href="#coop" aria-label="나가기">‹</a>
      <h1>방 <span class="code">${esc(code)}</span></h1>
      <button class="share" id="share">링크 복사</button>
    </header>
    <main class="play coop">
      <p class="coop-status" id="status" role="status"></p>
      <ul class="players" id="players" aria-label="참가자 점수"></ul>
      <div class="board" role="grid" aria-label="스도쿠 판">
        ${Array.from({ length: 81 }, (_, i) => `<button class="cell" data-i="${i}"></button>`).join('')}
      </div>
      <div class="tools tools-2">
        <button data-tool="erase"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>메모 지우기</button>
        <button data-tool="notes"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z"/><path d="m15 5 4 4"/></svg>메모 <b class="toggle"></b></button>
      </div>
      <div class="pad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button data-d="${d}">${d}<small></small></button>`).join('')}
      </div>
    </main>
    <dialog class="done" id="result">
      <h2>완료!</h2>
      <ol class="ranking" id="ranking"></ol>
      <p class="done-time" id="next-note"></p>
      <div class="done-actions">
        <a class="secondary" href="#coop">나가기</a>
        <button id="next">다음 판</button>
      </div>
    </dialog>`;

  const cells = [...app.querySelectorAll('.cell')];
  const pad = [...app.querySelectorAll('[data-d]')];
  const statusEl = app.querySelector('#status');
  const playersEl = app.querySelector('#players');
  const notesBtn = app.querySelector('[data-tool="notes"]');
  const dialog = app.querySelector('#result');

  const session = createSession({
    channel: `tgame-sudoku:${code}`,
    me,
    Game: CoopGame,
    create: () => (creating ? CoopGame.create(creating, CoopGame.randomStage()) : null),
    hooks: {
      onEvent: afterEvent,
      onState: (prev) => {
        const game = session.game;
        if (!prev || prev.round !== game.round) {
          notes = Array(81).fill(0);
          pending.clear();
          selected = null;
          guide = 0;
          if (dialog.open) dialog.close();
        } else {
          for (const i of pending.keys()) if (game.values[i]) pending.delete(i);
        }
        render();
        if (game.done) showResult();
      },
      onNack: (req) => {
        if (req?.type === 'try') { pending.delete(req.i); render(); }
      },
      onChange: () => { if (dialog.open) updateNext(); render(); },
    },
  });

  // ── 그리기 ──
  function render() {
    const game = session.game;
    statusEl.textContent = statusText();
    statusEl.classList.toggle('bad', session.status === 'offline');
    renderPlayers();
    const focus = guide;
    cells.forEach((cell, i) => {
      const v = game ? game.values[i] : 0;
      const wait = pending.get(i);
      const cls = cell.classList;
      cls.toggle('given', !!game && game.isGiven(i));
      cls.toggle('selected', i === selected);
      cls.toggle('peer', selected !== null && PEERS[selected].includes(i));
      cls.toggle('same', focus !== 0 && v === focus);
      cls.toggle('pending', !v && !!wait);
      cell.style.color = v && game && !game.isGiven(i) ? game.players[game.owner[i]]?.color ?? '' : '';
      cell.disabled = !game;
      if (v) cell.textContent = String(v);
      else if (wait) cell.textContent = String(wait.d);
      else if (notes[i]) {
        cell.innerHTML = `<span class="notes">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) =>
          `<span class="${notes[i] & (1 << d) ? (d === focus ? 'on same' : 'on') : ''}">${d}</span>`).join('')}</span>`;
      } else cell.textContent = '';
      const who = game?.owner[i] ? game.players[game.owner[i]]?.name : null;
      cell.setAttribute('aria-label', `${Math.floor(i / 9) + 1}행 ${(i % 9) + 1}열 ${v || '빈칸'}${who ? ` (${who})` : ''}`);
    });
    pad.forEach((b, k) => {
      const left = game ? 9 - game.values.filter((v) => v === k + 1).length : 9;
      b.disabled = !game || left === 0; // 다 놓은 숫자는 흐리게 (자리는 그대로)
      b.classList.toggle('guide', guide === k + 1);
      b.setAttribute('aria-pressed', String(guide === k + 1));
      b.querySelector('small').textContent = left;
    });
    notesBtn.classList.toggle('active', noteMode);
    notesBtn.querySelector('.toggle').textContent = noteMode ? 'ON' : 'OFF';
  }

  function statusText() {
    const game = session.game;
    if (session.status === 'offline') return '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요.';
    if (session.status === 'connecting') return '연결하는 중…';
    if (!game) return session.lost ? '방을 찾을 수 없어요. 코드를 확인하거나 새 방을 만들어 주세요.' : '방 정보를 받는 중…';
    if (!game.players[me.id] && game.full) return `방이 가득 찼어요 (${MAX_PLAYERS}명). 구경만 할 수 있어요.`;
    // 참가자 중 지금 접속한 사람 (나 빼고), 참가자가 아닌 접속자는 구경꾼
    const others = game.order.filter((id) => id !== me.id && session.online(id)).length;
    const watchers = session.peers.filter((p) => !game.players[p.id]).length;
    return `${levelName(game.level)} · ${game.stage}단계 · ${game.round}번째 판` +
      (others ? ` · ${others}명과 함께` : ' · 친구에게 방 코드나 링크를 보내 주세요') +
      (watchers ? ` · 구경 ${watchers}명` : '');
  }

  function renderPlayers() {
    const game = session.game;
    if (!game) { playersEl.innerHTML = ''; return; }
    const host = session.peers[0]?.id;
    playersEl.innerHTML = game.ranking().map((p) => `
      <li class="${session.online(p.id) ? '' : 'away'}" style="--c:${p.color}" data-id="${esc(p.id)}">
        <span class="dot"></span>
        <span class="pname">${esc(p.name)}${memberMark(p)}${p.id === me.id ? ' (나)' : ''}${p.id === host ? ' <span title="방장">👑</span>' : ''}</span>
        <b class="pscore">${p.score}</b>
      </li>`).join('');
  }

  // 점수가 바뀐 사람 표시 (+10 / -5가 잠깐 떠오름)
  function popScore(id, points) {
    const li = [...playersEl.children].find((el) => el.dataset.id === id);
    if (!li) return;
    const tag = document.createElement('span');
    tag.className = `pop ${points > 0 ? 'up' : 'down'}`;
    tag.textContent = points > 0 ? `+${points}` : String(points);
    li.appendChild(tag);
    setTimeout(() => tag.remove(), 900);
  }

  function shake(i) {
    const cell = cells[i];
    cell.classList.remove('miss');
    void cell.offsetWidth; // 애니메이션 다시 시작
    cell.classList.add('miss');
  }

  function showResult() {
    if (dialog.open) return;
    app.querySelector('#ranking').innerHTML = session.game.ranking().map((p, k) =>
      `<li style="--c:${p.color}"><span>${['🥇', '🥈', '🥉'][k] ?? `${k + 1}.`} ${esc(p.name)}${memberMark(p)}${p.id === me.id ? ' (나)' : ''}</span><b>${p.score}점</b></li>`).join('');
    updateNext();
    dialog.showModal();
  }

  function updateNext() {
    app.querySelector('#next').hidden = !session.amHost();
    app.querySelector('#next-note').textContent = session.amHost() ? '' : '방장이 다음 판을 시작하면 이어서 해요.';
  }

  function afterEvent(ev) {
    if (ev.type === 'hit') {
      pending.delete(ev.i);
      notes[ev.i] = 0;
      for (const j of PEERS[ev.i]) notes[j] &= ~(1 << ev.d);
      render();
      popScore(ev.player, POINTS.hit);
    } else if (ev.type === 'miss') {
      if (ev.player === me.id) {
        pending.delete(ev.i);
        shake(ev.i);
      }
      render();
      popScore(ev.player, POINTS.miss);
    } else {
      render();
    }
    if (session.game.done) showResult();
  }

  // 방장 채점이 3초 안에 안 오면(방장이 나갔을 때 등) 기다리던 숫자를 지우고 상태를 다시 받는다
  const sweeper = setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [i, p] of pending) if (now - p.at > 3000) { pending.delete(i); changed = true; }
    if (changed) { session.resync(); render(); }
  }, 1000);

  // ── 입력 ──
  // 숫자 입력. 고른 칸이 없거나 이미 찬 칸이면 가이드 숫자만 바꾼다
  function input(d) {
    const game = session.game;
    if (!game) return;
    if (selected === null || game.values[selected]) {
      guide = toggleGuide(guide, d);
      render();
      return;
    }
    if (pending.has(selected)) return;
    if (noteMode) {
      notes[selected] ^= 1 << d;
      render();
      return;
    }
    if (!game.players[me.id]) return; // 구경꾼
    pending.set(selected, { d, at: Date.now() });
    guide = d;
    render();
    session.request({ type: 'try', i: selected, d });
  }

  // 칸 한 번 누르기: 고르기 (이미 고른 칸이면 해제). 숫자가 있는 칸이면 그 숫자가 가이드
  function tapCell(i) {
    const v = session.game?.values[i];
    if (selected === i) selected = null;
    else {
      selected = i;
      if (v) guide = v;
    }
    render();
  }

  // 칸 두 번 누르기: 빈칸이고 가이드 숫자가 있으면 그 숫자를 넣는다
  function doubleCell(i) {
    selected = i;
    if (session.game && !session.game.values[i] && guide) input(guide);
    else render();
  }
  const tapper = makeTapper(tapCell, doubleCell);

  function move(dr, dc) {
    const i = selected ?? 40;
    selected = ((Math.floor(i / 9) + dr + 9) % 9) * 9 + (((i % 9) + dc + 9) % 9);
    if (session.game?.values[selected]) guide = session.game.values[selected];
    cells[selected].focus();
    render();
  }

  app.querySelector('.board').addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (cell) tapper(Number(cell.dataset.i));
  });
  app.querySelector('.pad').addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]');
    if (b) input(Number(b.dataset.d));
  });
  app.querySelector('.tools').addEventListener('click', (e) => {
    const tool = e.target.closest('[data-tool]')?.dataset.tool;
    if (tool === 'notes') noteMode = !noteMode;
    if (tool === 'erase' && selected !== null) notes[selected] = 0;
    render();
  });
  app.querySelector('#next').addEventListener('click', () => {
    const game = session.game;
    if (!session.amHost() || !game) return;
    session.replace(CoopGame.create(game.level, CoopGame.randomStage(), game));
  });
  app.querySelector('#share').addEventListener('click', async (e) => {
    const link = roomLink(code);
    try {
      await navigator.clipboard.writeText(link);
      e.target.textContent = '복사했어요';
    } catch {
      prompt('이 링크를 친구에게 보내 주세요', link);
    }
    setTimeout(() => { e.target.textContent = '링크 복사'; }, 1500);
  });

  function onKey(e) {
    if (dialog.open || e.altKey || e.metaKey || e.ctrlKey) return;
    if (/^[1-9]$/.test(e.key)) input(Number(e.key));
    else if (['Backspace', 'Delete', '0'].includes(e.key)) { if (selected !== null) notes[selected] = 0; render(); }
    else if (e.key === 'n' || e.key === 'N') { noteMode = !noteMode; render(); }
    else if (ARROWS[e.key]) move(...ARROWS[e.key]);
    else if (e.key === 'Escape') { selected = null; render(); }
    else return;
    e.preventDefault();
  }
  document.addEventListener('keydown', onKey);
  render();

  return {
    stop() {
      clearInterval(sweeper);
      document.removeEventListener('keydown', onKey);
      session.close();
    },
  };
}
