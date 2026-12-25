// 같이 하는 잇다(스피드런) 화면 (같이 하기 방 play/ 안에 들어가는 부품)
// mountZip(root, { channel, me, level, count, leader, onFinish })
//   onFinish(result): 경기가 끝나면 결과를 방 화면에 알림 (판정 담당 화면에서, 그 방의 오락실 글 아래 결과 목록 — play/js/results.js)
//     끝 = 모두 완주. 모두 완주하기 전에 다시 하기·대기실로 가면(한 명이라도 완주했을 때) 그때까지의 순위
//   level·count: 내가 시작한 사람이면 난이도와 판수(새 경기를 만듦), 아니면 null
// - 3초 카운트다운 뒤 모두 같은 순서의 판을 각자 푼다. 한 판을 끝내면 바로 다음 판
// - 위에 참가자 이름표(다른 같이 하기 게임과 같은 모양), 판 아래에 실시간 순위: 순위 · 이름 · "2 / 5 ②"(5판 중 2번째 판, 2번까지 이음) · 진행률 막대 · %
//   둘 다 순위 순으로 바로바로 자리를 바꾸고, 추월하면 떠올랐다가 앞으로 나가는 애니메이션
import { levelOf, Board, LEVELS } from './zip.js?v=7213fb1d';
import { ZipRace, MAX_PLAYERS, COUNTS } from './race.js?v=7213fb1d';
import { boardHTML, paint, attachInput, stepCell } from './board-view.js?v=7213fb1d';
import { esc } from '../../common/util.js?v=7213fb1d';
import { createSession } from '../../common/session.js?v=7213fb1d';
import { createFinisher, zipResult } from '../../play/js/results.js?v=7213fb1d';
import { memberMark } from '../../common/identity.js?v=7213fb1d';
import { syncRanked, syncPlayerChips } from '../../common/rank-list.js?v=7213fb1d';

const clock = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const clockFine = (ms) => `${clock(ms)}.${String(Math.floor((ms % 1000) / 100))}`;

export function mountZip(root, { channel, me, level = null, count = null, leader = null, onFinish = null }) {
  let raceRound = 0;   // 지금 화면에 띄운 경기 번호
  let myK = -1;        // 내가 지금 푸는 판 (0부터). 완료를 보내면 바로 다음 판으로 (기다리지 않음)
  let board = null;
  let boardEl = null;
  let sentNum = 0;     // 마지막으로 보낸 이은 숫자
  let lastSend = 0;
  let sendTimer = null;
  let finishedAt = 0;  // 내가 완주한 시각 (내 화면 기준, 기록이 오기 전 잠깐 표시용)
  let pick = null;     // 다시 하기 전에 고른 난이도·판수 { level, count } (처음엔 지난 경기 그대로)
  let advancing = -1;  // 다 푼 판 번호: 0.35초 뒤 다음 판으로 넘어가는 동안 (그사이 완료 이벤트가 와도 바로 넘기지 않게)
  let lastResult = null; // 지금 경기의 마지막 순위 (한 명이라도 완주했을 때). 경기가 바뀌거나 화면을 닫을 때 아직 안 보냈으면 보냄

  root.innerHTML = `
    <div class="play zip race">
      <p class="coop-status" id="status" role="status"></p>
      <ul class="players" id="players" aria-label="참가자 (순위 순)"></ul>
      <div class="race-top"><span id="stage-no"></span><span class="race-clock" id="clock">0:00</span></div>
      <div class="race-wrap">
        <div id="board-wrap"></div>
        <div class="race-cover" id="cover" hidden></div>
      </div>
      <div id="mine"></div>
      <ol class="ranks" id="ranks" aria-label="실시간 순위"></ol>
    </div>`;

  const $ = (sel) => root.querySelector(sel);
  const statusEl = $('#status');
  const ranksEl = $('#ranks');
  const cover = $('#cover');

  const session = createSession({
    channel,
    me,
    Game: ZipRace,
    leader,
    create: () => (level ? ZipRace.create(level, count) : null),
    hooks: {
      onEvent: afterEvent,
      onState: () => { syncRace(); render(); },
      onChange: render,
    },
  });

  // 결과 알리기 (판정 담당 화면에서만, 같은 순위는 한 번)
  const finish = createFinisher(onFinish, () => session.amHost());
  function checkFinish(g) {
    if (g.round !== raceRound) return; // 아직 새 경기에 맞추기 전
    const r = zipResult(g, channel);
    if (!r) return;
    lastResult = r;
    if (g.allDone) finish(r);
  }

  const game = () => session.game;
  const isPlayer = () => !!game()?.players[me.id];
  const started = () => game() && Date.now() >= game().startAt;

  // 경기가 바뀌면(처음·다시 하기) 내 판 번호를 서버 상태에 맞춘다
  function syncRace() {
    const g = game();
    if (!g) return;
    const p = g.players[me.id];
    if (g.round !== raceRound) {
      // 지난 경기가 모두 완주하기 전에 끝났으면(다시 하기) 그때까지의 순위를 보낸다 (이미 보낸 것과 같으면 안 보냄)
      if (lastResult) finish(lastResult);
      lastResult = null;
      raceRound = g.round;
      myK = -1;
      pick = null;
      finishedAt = 0;
      advancing = -1;
    }
    // 내가 아는 판보다 서버가 앞서 있으면(다시 들어온 경우 등) 거기서부터
    const k = p ? (p.time != null ? g.count : p.k) : 0;
    // 방금 다 푼 판이면 0.35초 기다렸다 넘어감 (내가 판정 담당이면 완료 이벤트가 바로 와서 기다림이 없어지던 문제, 2026-12-06)
    if (advancing >= 0 && advancing === myK && k === myK + 1) return;
    if (k > myK) loadStage(k);
  }

  function loadStage(k) {
    const g = game();
    myK = k;
    sentNum = 0;
    if (k >= g.count) { board = null; $('#board-wrap').innerHTML = ''; boardEl = null; return; }
    const puzzle = g.puzzle(k);
    board = new Board(puzzle);
    $('#board-wrap').innerHTML = boardHTML(puzzle);
    boardEl = $('.zboard');
    const color = g.players[me.id]?.color;
    attachInput(boardEl, puzzle.size, {
      down: (i) => {
        if (!canPlay()) return false;
        board.touch(i);
        drawBoard();
        return true;
      },
      // 끄는 동안에도 바로바로: 이은 숫자·진행률을 보내고, 다 채우는 순간 완료
      move: (i) => { if (board.moveTo(i)) { drawBoard(); afterMove(); } },
      up: () => { if (board && !board.solved) afterMove(); },
      key: (dir) => {
        if (!canPlay()) return;
        if (!board.path.length) board.touch(board.start);
        else { const to = stepCell(puzzle.size, board.head, dir); if (to >= 0) board.moveTo(to); }
        drawBoard();
        afterMove();
      },
      back: () => {
        if (!canPlay() || board.path.length < 2) return;
        board.path.pop();
        drawBoard();
        afterMove();
      },
    });
    if (color) boardEl.style.setProperty('--zc', color);
    drawBoard();
  }

  const canPlay = () => board && isPlayer() && started() && !board.solved;

  function drawBoard() {
    if (!board || !boardEl) return;
    paint(boardEl, board.puzzle, board.path);
  }

  // 길을 그린 뒤: 다 채웠으면 완료를 보내고 바로 다음 판, 아니면 진행률 보내기
  function afterMove() {
    if (!board) return;
    if (board.solved) {
      const k = myK;
      const path = board.path.slice();
      boardEl.classList.add('win');
      clearTimeout(sendTimer);
      advancing = k; // 완료 요청보다 먼저 (내가 판정 담당이면 요청 안에서 바로 완료 이벤트가 옴)
      session.request({ type: 'solve', k, path });
      if (k + 1 >= game().count) finishedAt = Date.now();
      setTimeout(() => {
        if (advancing === k) advancing = -1;
        if (myK === k) { loadStage(k + 1); render(); }
      }, 350);
      render();
      return;
    }
    queueProgress();
    render();
  }

  // 지금 판의 진행: 채운 %와 이은 마지막 숫자 (잘못 이어 되돌리면 같이 내려감)
  const progressNow = () => ({ pct: Math.min(99, board.percent), num: board.path.length ? board.nextNumber - 1 : 0 });

  // 진행 보내기: 숫자 칸(동그라미)을 새로 잇거나 되돌려 끊을 때만 보낸다 (사용자 결정: Realtime 메시지 절약)
  // 숫자 없는 칸을 지날 때는 안 보냄. 보낼 때 그 순간의 채운 %도 같이 → 막대는 숫자 단위로 움직임
  // 숫자 위를 빠르게 왔다 갔다 하면 0.15초 안의 것은 마지막 값 하나로 합친다
  function queueProgress() {
    if (progressNow().num === sentNum) return;
    const wait = Math.max(0, lastSend + 150 - Date.now());
    clearTimeout(sendTimer);
    sendTimer = setTimeout(() => {
      if (!board || board.solved) return;
      const now = progressNow();
      if (now.num === sentNum) return;
      sentNum = now.num;
      lastSend = Date.now();
      session.request({ type: 'prog', k: myK, ...now });
    }, wait);
  }

  function afterEvent(ev) {
    if (ev.type === 'next') { syncRace(); }
    else if (ev.type === 'solve' && ev.player === me.id) syncRace();
    render();
  }

  // ── 그리기 ──
  function render() {
    const g = game();
    statusEl.textContent = statusText();
    statusEl.classList.toggle('bad', session.status === 'offline');
    if (!g) { ranksEl.innerHTML = ''; $('#players').innerHTML = ''; return; }
    if (myK < 0) syncRace();
    const l = levelOf(g.level);
    const done = g.finished(me.id) || myK >= g.count;
    $('#stage-no').classList.toggle('fin', done);
    $('#stage-no').innerHTML = done
      ? '<b>🏁 완주!</b>'
      : `<b>${Math.min(myK + 1, g.count)}</b> / ${g.count}판 · ${l.name} ${l.label}`;
    renderCover();
    renderMine();
    checkFinish(g);
    renderRanks();
  }

  function statusText() {
    const g = game();
    if (session.status === 'offline') return '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요.';
    if (session.status === 'connecting') return '연결하는 중…';
    if (!g) return session.lost ? '경기를 찾을 수 없어요. 대기실로 돌아가 다시 시작해 주세요.' : '경기 정보를 받는 중…';
    if (!isPlayer() && g.full) return `방이 가득 찼어요 (${MAX_PLAYERS}명). 구경만 할 수 있어요.`;
    return `잇다 스피드런 · ${g.round}번째 경기 · ${g.order.length}명`;
  }

  function renderCover() {
    const g = game();
    const left = g.startAt - Date.now();
    if (left > 0) {
      cover.hidden = false;
      cover.innerHTML = `<div><span class="big">${Math.ceil(left / 1000)}</span>모두 같은 ${g.count}판을 순서대로!</div>`;
    } else if (!isPlayer()) {
      cover.hidden = false;
      cover.textContent = '구경 중';
    } else cover.hidden = true;
  }

  function renderMine() {
    const g = game();
    const p = g.players[me.id];
    const el = $('#mine');
    if (!p || (p.time == null && myK < g.count)) { el.innerHTML = ''; return; }
    const rank = g.ranking().findIndex((r) => r.id === me.id) + 1;
    const waiting = p.time == null; // 완료를 보냈고 기록을 기다리는 중
    const ms = waiting ? finishedAt - g.startAt : p.time;
    // 다시 하기 전에 난이도·판수를 다시 고를 수 있음 (대기실과 같은 버튼 모양)
    pick ??= { level: g.level, count: g.count };
    el.innerHTML = `
      <div class="race-done">
        <span>${waiting ? '기록 확인 중…' : `${rank}위`}</span>
        <b>${clockFine(ms)}</b>
        ${waiting ? '' : `
        <div class="again-pick">
          <div class="level-pick" role="group" aria-label="다음 경기 난이도">
            ${LEVELS.map((l) => `<button data-level="${l.key}" class="level-${l.key}" aria-pressed="${l.key === pick.level}">${l.name}<small>${l.label}</small></button>`).join('')}
          </div>
          <div class="level-pick count-pick" role="group" aria-label="다음 경기 판수">
            ${COUNTS.map((c) => `<button data-count="${c}" aria-pressed="${c === pick.count}">${c}판</button>`).join('')}
          </div>
        </div>
        <button class="primary-btn" id="again">다시 하기 (${levelOf(pick.level).name} · ${pick.count}판)</button>
        <small class="wait-note">${g.allDone ? '모두 완주했어요' : '누르면 아직 푸는 사람도 새 경기로 바뀌어요'}</small>`}
      </div>`;
    el.querySelector('.again-pick')?.addEventListener('click', (e) => {
      const level = e.target.closest('[data-level]')?.dataset.level;
      const count = Number(e.target.closest('[data-count]')?.dataset.count) || null;
      if (!level && !count) return;
      pick = { level: level ?? pick.level, count: count ?? pick.count };
      renderMine();
    });
    el.querySelector('#again')?.addEventListener('click', () => {
      if (!g.allDone && !confirm('아직 푸는 사람이 있어요. 새 경기를 시작할까요?')) return;
      session.request({ type: 'next', level: pick.level, count: pick.count });
    });
  }

  // 순위 목록: 사람마다 줄 하나를 계속 쓰고 값만 바꾼다 (막대가 부드럽게 늘고 줄고, 순위가 바뀌면 추월 애니메이션)
  function renderRanks() {
    const g = game();
    // 나간 지 1분 넘은 사람은 숨김. 다만 완주한 사람은 기록이라 남김 (내 등수와 어긋나지 않게)
    const ranking = g.ranking().filter((p) => p.time != null || session.shown(p.id));
    const show = (p) => (p.time != null ? clock(p.time) : `${p.progress}%`);
    syncPlayerChips($('#players'), ranking, {
      me, online: session.online, value: show, nameHTML: (p) => esc(p.name) + memberMark(p),
    });
    syncRanked(ranksEl, ranking, {
      lift: 'x',
      create: () => {
        const li = document.createElement('li');
        li.innerHTML = `<span class="rk"></span><span class="nm"></span><span class="nb"><small></small><i></i></span>
          <span class="rbar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><span></span></span><span class="pc"></span>`;
        return li;
      },
      update: (li, p) => {
        const k = ranking.indexOf(p);
        const fin = p.time != null;
        li.className = `${session.online(p.id) ? '' : 'away'}${p.id === me.id ? ' me' : ''}${fin ? ' fin' : ''}`;
        li.style.setProperty('--c', p.color);
        li.querySelector('.rk').textContent = fin && k < 3 ? ['🥇', '🥈', '🥉'][k] : String(k + 1);
        const name = esc(p.name) + memberMark(p);
        const nm = li.querySelector('.nm');
        if (nm.innerHTML !== name) nm.innerHTML = name;
        // "2 / 5 ②": 몇 번째 판 / 판수 + 그 판에서 이은 마지막 숫자(동그라미). 완주하면 🏁
        const nb = li.querySelector('.nb');
        const playing = !fin && p.k < g.count;
        nb.classList.toggle('fin', !playing);
        nb.classList.toggle('zero', !p.num);
        nb.querySelector('small').textContent = playing ? `${p.k + 1} / ${g.count}` : '';
        nb.querySelector('i').textContent = playing ? String(p.num) : '🏁';
        nb.title = playing ? `${g.count}판 중 ${p.k + 1}번째 판, ${p.num}번까지 이음` : '완주';
        const bar = li.querySelector('.rbar');
        bar.setAttribute('aria-valuenow', String(p.progress));
        bar.setAttribute('aria-label', `${p.name} 진행률`);
        bar.firstElementChild.style.width = `${p.progress}%`;
        li.querySelector('.pc').textContent = show(p);
      },
    });
  }

  // 시계: 시작 전엔 카운트다운, 시작 뒤엔 걸린 시간 (내가 완주하면 멈춤)
  const ticker = setInterval(() => {
    const g = game();
    if (!g) return;
    const p = g.players[me.id];
    const now = Date.now();
    const end = p?.time != null ? g.startAt + p.time : finishedAt || now;
    $('#clock').textContent = clock(end - g.startAt);
    if (now - g.startAt < 1500) renderCover(); // 카운트다운 숫자 바꾸기
  }, 200);

  render();

  return {
    sync: () => session.refresh(), // 동기화 단추: 판정 담당의 게임 상태로 덮어쓰기
    refresh: render,
    stop() {
      // 대기실로 가서 닫힐 때: 끝나지 않은 경기라도 완주한 사람이 있으면 그때까지의 순위 (나중에 더 완주하면 서버가 새 순위로 바꿈)
      if (lastResult) finish(lastResult);
      clearInterval(ticker);
      clearTimeout(sendTimer);
      session.close();
    },
  };
}
