// 협동 스도쿠 화면
//   '#coop'       로비: 이름, 방 만들기(난이도), 방 코드로 들어가기
//   '#room-ABCD'  방: 같이 채우는 판, 참가자 점수, 결과
import { LEVELS, PEERS } from './sudoku.js';
import { CoopGame, POINTS, makeRoomCode, isRoomCode, cleanName, isValidSnapshot } from './coop.js';
import { openRoom, isLocalMode } from './net.js';

const NAME_KEY = 'tgame-sudoku-name';
const ID_KEY = 'tgame-sudoku-id';
const CREATE_KEY = 'tgame-sudoku-create';
const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const levelName = (key) => LEVELS.find((l) => l.key === key)?.name ?? key;

// 저장소는 막혀 있을 수 있어서 모두 try로 감싼다
function read(storage, key) { try { return storage.getItem(key); } catch { return null; } }
function write(storage, key, value) { try { value == null ? storage.removeItem(key) : storage.setItem(key, value); } catch {} }

const savedName = () => cleanName(read(localStorage, NAME_KEY));

// 탭마다 다른 id. 새로고침해도 같은 id라서 점수가 이어진다
function myId() {
  let id = read(sessionStorage, ID_KEY);
  if (!id) {
    id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    write(sessionStorage, ID_KEY, id);
  }
  return id;
}

const roomLink = (code) => `${location.origin}${location.pathname}${location.search}#room-${code}`;

// ── 로비 ──
export function showLobby(app) {
  app.innerHTML = `
    <header class="bar">
      <a class="back" href="#" aria-label="난이도 선택">‹</a>
      <h1>같이 하기</h1><span></span>
    </header>
    <main class="coop-lobby">
      <p class="coop-intro">한 판을 여럿이 같이 채워요. 맞는 숫자를 먼저 넣으면 <b>+${POINTS.hit}점</b>, 틀리면 <b>${POINTS.miss}점</b>.</p>
      <label class="field">내 이름
        <input id="name" maxlength="12" autocomplete="nickname" placeholder="예: 철수" value="${esc(savedName() ?? '')}">
      </label>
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
      <p class="coop-msg" id="msg" role="alert"></p>
    </main>`;

  const nameInput = app.querySelector('#name');
  const codeInput = app.querySelector('#code');
  const msg = app.querySelector('#msg');

  function takeName() {
    const name = cleanName(nameInput.value);
    if (!name) {
      msg.textContent = '이름을 먼저 적어 주세요.';
      nameInput.focus();
      return null;
    }
    write(localStorage, NAME_KEY, name);
    return name;
  }

  app.querySelector('.level-pick').addEventListener('click', (e) => {
    const b = e.target.closest('[data-level]');
    if (!b || !takeName()) return;
    const code = makeRoomCode();
    write(sessionStorage, CREATE_KEY, JSON.stringify({ code, level: b.dataset.level }));
    location.hash = `room-${code}`;
  });
  codeInput.addEventListener('input', () => { codeInput.value = codeInput.value.toUpperCase(); });
  app.querySelector('#join').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!takeName()) return;
    const code = codeInput.value.trim().toUpperCase();
    if (!isRoomCode(code)) {
      msg.textContent = '방 코드 4글자를 확인해 주세요.';
      codeInput.focus();
      return;
    }
    location.hash = `room-${code}`;
  });
  return null;
}

// ── 방 ──
export function showRoom(app, code) {
  // 링크로 바로 들어왔는데 이름이 없으면 이름부터 받는다
  if (!savedName()) {
    app.innerHTML = `
      <header class="bar"><a class="back" href="#coop" aria-label="같이 하기">‹</a><h1>방 ${esc(code)}</h1><span></span></header>
      <main class="coop-lobby">
        <form class="box" id="name-form">
          <label class="field">내 이름 <input id="name" maxlength="12" autocomplete="nickname" placeholder="예: 철수" required></label>
          <button class="primary">들어가기</button>
        </form>
      </main>`;
    const input = app.querySelector('#name');
    input.focus();
    app.querySelector('#name-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = cleanName(input.value);
      if (!name) return;
      write(localStorage, NAME_KEY, name);
      dispatchEvent(new HashChangeEvent('hashchange')); // 다시 그리기
    });
    return null;
  }

  let intent = null;
  try { intent = JSON.parse(read(sessionStorage, CREATE_KEY)); } catch {}
  const creating = intent?.code === code ? intent.level : null;
  write(sessionStorage, CREATE_KEY, null);

  const me = { id: myId(), name: savedName(), joinedAt: Date.now() };
  let conn = null;
  let closed = false;
  let status = 'connecting';
  let peers = [me];
  let game = null;
  let selected = null;
  let noteMode = false;
  let notes = Array(81).fill(0);
  const pending = new Map(); // 칸 → { d, at }: 방장의 채점을 기다리는 숫자
  let waitTimer = null;
  let tries = 0;

  const amHost = () => peers[0]?.id === me.id;
  const online = (id) => peers.some((p) => p.id === id);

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

  // ── 그리기 ──
  function render() {
    statusEl.textContent = statusText();
    statusEl.classList.toggle('bad', status === 'offline');
    renderPlayers();
    const focus = selected === null || !game ? 0 : game.values[selected];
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
      b.disabled = !game || left === 0;
      b.querySelector('small').textContent = left || '';
    });
    notesBtn.classList.toggle('active', noteMode);
    notesBtn.querySelector('.toggle').textContent = noteMode ? 'ON' : 'OFF';
  }

  function statusText() {
    if (status === 'offline') return '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요.';
    if (status === 'connecting') return '연결하는 중…';
    if (!game) return tries >= 5 ? '방을 찾을 수 없어요. 코드를 확인하거나 새 방을 만들어 주세요.' : '방 정보를 받는 중…';
    const others = peers.length - 1;
    return `${levelName(game.level)} · ${game.stage}단계 · ${game.round}번째 판` +
      (others ? ` · ${others}명과 함께` : ' · 친구에게 방 코드나 링크를 보내 주세요');
  }

  function renderPlayers() {
    if (!game) { playersEl.innerHTML = ''; return; }
    const host = peers[0]?.id;
    playersEl.innerHTML = game.ranking().map((p) => `
      <li class="${online(p.id) ? '' : 'away'}" style="--c:${p.color}" data-id="${esc(p.id)}">
        <span class="dot"></span>
        <span class="pname">${esc(p.name)}${p.id === me.id ? ' (나)' : ''}${p.id === host ? ' <span title="방장">👑</span>' : ''}</span>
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
    app.querySelector('#ranking').innerHTML = game.ranking().map((p, k) =>
      `<li style="--c:${p.color}"><span>${['🥇', '🥈', '🥉'][k] ?? `${k + 1}.`} ${esc(p.name)}${p.id === me.id ? ' (나)' : ''}</span><b>${p.score}점</b></li>`).join('');
    updateNext();
    dialog.showModal();
  }

  function updateNext() {
    app.querySelector('#next').hidden = !amHost();
    app.querySelector('#next-note').textContent = amHost() ? '' : '방장이 다음 판을 시작하면 이어서 해요.';
  }

  // ── 메시지 ──
  const send = (msg) => conn?.send(msg);

  function ensureJoined() {
    if (!game || game.players[me.id]?.name === me.name) return;
    if (amHost()) broadcast(game.join(me.id, me.name));
    else send({ type: 'join', name: me.name });
  }

  // 방장이 만든 이벤트를 모두에게 보내고 내 화면에도 반영
  function broadcast(ev) {
    if (!ev) return;
    send({ type: 'ev', ev });
    afterEvent(ev);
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
    if (game.done) showResult();
  }

  function loadState(snap) {
    const newRound = !game || snap.round !== game.round;
    game = CoopGame.fromSnapshot(snap);
    if (newRound) {
      notes = Array(81).fill(0);
      pending.clear();
      selected = null;
      if (dialog.open) dialog.close();
    } else {
      for (const i of pending.keys()) if (game.values[i]) pending.delete(i);
    }
    ensureJoined();
    render();
    if (game.done) showResult();
  }

  // 방장 쪽에서 시도 하나 처리 (내 시도도 같은 길로)
  function judge(from, i, d) {
    const ev = game.judge(from, i, d);
    if (ev) broadcast(ev);
    else if (from === me.id) { pending.delete(i); render(); }
    else send({ type: 'late', to: from, i });
  }

  function onMessage(msg) {
    if (!msg || typeof msg.type !== 'string' || typeof msg.from !== 'string') return;
    switch (msg.type) {
      case 'need': // 누군가 전체 상태를 달라고 함
        if (amHost() && game) send({ type: 'state', snap: game.snapshot() });
        break;
      case 'state':
        if (isValidSnapshot(msg.snap) && (!game || game.isNewer(msg.snap))) loadState(msg.snap);
        break;
      case 'join':
        if (amHost() && game) broadcast(game.join(msg.from, msg.name));
        break;
      case 'try':
        if (amHost() && game) judge(msg.from, msg.i, msg.d);
        break;
      case 'late': // 다른 사람이 먼저 채운 칸
        if (msg.to === me.id) { pending.delete(msg.i); render(); }
        break;
      case 'ev': {
        if (!game) { send({ type: 'need' }); break; }
        const r = game.apply(msg.ev);
        if (r === 'ok') afterEvent(msg.ev);
        else if (r === 'gap') send({ type: 'need' });
        break;
      }
    }
  }

  function onPeers(list) {
    const wasHost = amHost();
    peers = list.some((p) => p.id === me.id) ? list : [...list, me];
    if (game && amHost() && !wasHost) ensureJoined(); // 방장이 나가서 내가 이어받음
    if (dialog.open) updateNext();
    render();
  }

  function onStatus(s) {
    status = s;
    if (s === 'online' && !game) start();
    render();
  }

  // 연결된 뒤: 방을 만든 사람이면 새 판, 아니면 방장에게 상태 요청 (2초마다, 5번까지)
  function start() {
    if (creating) {
      game = CoopGame.create(creating, CoopGame.randomStage());
      ensureJoined();
      render();
      return;
    }
    const ask = () => {
      if (game || closed) return;
      if (tries >= 5) { render(); return; }
      tries++;
      send({ type: 'need' });
      waitTimer = setTimeout(ask, 2000);
    };
    ask();
  }

  // 방장 채점이 3초 안에 안 오면(방장이 나갔을 때 등) 기다리던 숫자를 지우고 상태를 다시 받는다
  const sweeper = setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [i, p] of pending) if (now - p.at > 3000) { pending.delete(i); changed = true; }
    if (changed) { send({ type: 'need' }); render(); }
  }, 1000);

  // ── 입력 ──
  function input(d) {
    if (!game || selected === null || game.values[selected] || pending.has(selected)) return;
    if (noteMode) {
      notes[selected] ^= 1 << d;
      render();
      return;
    }
    if (!game.players[me.id]) { ensureJoined(); return; }
    pending.set(selected, { d, at: Date.now() });
    render();
    if (amHost()) judge(me.id, selected, d);
    else send({ type: 'try', i: selected, d });
  }

  function move(dr, dc) {
    const i = selected ?? 40;
    selected = ((Math.floor(i / 9) + dr + 9) % 9) * 9 + (((i % 9) + dc + 9) % 9);
    cells[selected].focus();
    render();
  }

  app.querySelector('.board').addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    selected = Number(cell.dataset.i);
    render();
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
    if (!amHost() || !game) return;
    game = CoopGame.create(game.level, CoopGame.randomStage(), game);
    loadState(game.snapshot());
    send({ type: 'state', snap: game.snapshot() });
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
    else return;
    e.preventDefault();
  }
  document.addEventListener('keydown', onKey);

  render();
  openRoom(code, me, { onMessage, onPeers, onStatus })
    .then((c) => { if (closed) c.close(); else conn = c; })
    .catch(() => { status = 'offline'; render(); });

  return {
    save() {},
    stop() {
      closed = true;
      clearTimeout(waitTimer);
      clearInterval(sweeper);
      document.removeEventListener('keydown', onKey);
      conn?.close();
    },
  };
}

export { isLocalMode };
