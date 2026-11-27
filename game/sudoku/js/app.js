// 스도쿠 화면: 주소(#)에 따라 난이도 선택 → 단계 목록 → 게임 화면을 그린다
//   ''            난이도 선택
//   '#normal'     보통 단계 목록
//   '#normal-12'  보통 12단계 게임
//   '#coop', '#room-ABCD'  같이 하기 (coop-view.js)
import { LEVELS, STAGES, PEERS, Board, stagePuzzle, toText } from './sudoku.js';
import * as records from './storage.js';
import { showLobby, showRoom } from './coop-view.js';
import { isRoomCode } from '../../common/util.js';
import { makeTapper, toggleGuide } from './guide.js';

const app = document.getElementById('app');
const byKey = Object.fromEntries(LEVELS.map((l) => [l.key, l]));
const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

let active = null; // 진행 중인 게임 { save, stop }

const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const ICONS = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  erase: '<path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
  notes: '<path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z"/><path d="m15 5 4 4"/>',
  hint: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5A6 6 0 1 0 7.5 11.5c.8.8 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// 저장 실패 알림 (한 번만)
let warned = false;
function checkSaved(ok) {
  if (ok || warned) return;
  warned = true;
  const note = document.createElement('p');
  note.className = 'warn';
  note.textContent = '이 브라우저에서는 기록을 저장할 수 없어요. (시크릿 모드이거나 저장 공간이 가득 참)';
  document.body.appendChild(note);
}

function route() {
  active?.stop();
  active = null;
  const [key, n] = location.hash.slice(1).split('-');
  const stage = Number(n);
  if (key === 'coop') active = showLobby(app);
  else if (key === 'room' && isRoomCode(n)) active = showRoom(app, n);
  else if (byKey[key] && Number.isInteger(stage) && stage >= 1 && stage <= STAGES) showGame(key, stage);
  else if (byKey[key]) showList(key);
  else showLevels();
  scrollTo(0, 0);
}

function showLevels() {
  app.innerHTML = `
    <header class="bar">
      <a class="back" href="../" aria-label="게임 목록">‹</a>
      <h1>스도쿠</h1><span></span>
    </header>
    <main class="levels">
      ${LEVELS.map(({ key, name, label }) => {
        const done = records.stageStates(key, STAGES).filter((s) => s === 'done').length;
        return `
          <a class="level level-${key}" href="#${key}">
            <span class="level-name">${name}<small>주어진 숫자 ${label}</small></span>
            <span class="level-count">${done} / ${STAGES}</span>
            <span class="meter"><span style="width:${done}%"></span></span>
          </a>`;
      }).join('')}
      <a class="level level-coop" href="#coop">
        <span class="level-name">👥 같이 하기<small>친구와 한 판을 같이 채우고 점수 대결</small></span>
        <span class="level-count">›</span>
      </a>
    </main>`;
}

function showList(key) {
  const states = records.stageStates(key, STAGES);
  app.innerHTML = `
    <header class="bar">
      <a class="back" href="#" aria-label="난이도 선택">‹</a>
      <h1>${byKey[key].name}</h1>
      <span class="side">${states.filter((s) => s === 'done').length} / ${STAGES}</span>
    </header>
    <main class="stages">
      ${states.map((s, k) => `<a class="stage ${s ?? ''}" href="#${key}-${k + 1}">${k + 1}</a>`).join('')}
    </main>`;
}

function showGame(key, stage) {
  const { puzzle, solution } = stagePuzzle(key, stage);
  const id = records.id(key, stage);
  const text = toText(puzzle);
  const board = new Board(puzzle, solution, records.getSave(id, text));
  const prevBest = records.bestTime(id);
  let selected = null;
  let noteMode = false;
  let guide = 0; // 가이드 숫자: 판에서 같은 숫자를 강조 (0이면 없음)

  app.innerHTML = `
    <header class="bar">
      <a class="back" href="#${key}" aria-label="단계 목록">‹</a>
      <h1>${byKey[key].name} · ${stage}단계</h1>
      <span class="side timer"></span>
    </header>
    <main class="play">
      <div class="board" role="grid" aria-label="스도쿠 판">
        ${puzzle.map((_, i) => `<button class="cell" data-i="${i}"></button>`).join('')}
      </div>
      <div class="tools">
        <button data-tool="undo">${icon('undo')}실행취소</button>
        <button data-tool="erase">${icon('erase')}지우기</button>
        <button data-tool="notes">${icon('notes')}메모 <b class="toggle"></b></button>
        <button data-tool="hint">${icon('hint')}힌트 <b class="toggle hint-left"></b></button>
      </div>
      <div class="pad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button data-d="${d}">${d}<small></small></button>`).join('')}
      </div>
    </main>
    <dialog class="done">
      <h2>완료!</h2>
      <p class="done-time"></p>
      <div class="done-actions">
        <a class="secondary" href="#${key}">목록</a>
        ${stage < STAGES ? `<a href="#${key}-${stage + 1}" autofocus>다음 단계</a>` : ''}
      </div>
    </dialog>`;

  const cells = [...app.querySelectorAll('.cell')];
  const pad = [...app.querySelectorAll('[data-d]')];
  const timer = app.querySelector('.timer');
  const undoBtn = app.querySelector('[data-tool="undo"]');
  const notesBtn = app.querySelector('[data-tool="notes"]');
  const hintBtn = app.querySelector('[data-tool="hint"]');
  const dialog = app.querySelector('dialog');

  function render() {
    const focus = guide;
    const conflicts = board.conflicts();
    cells.forEach((cell, i) => {
      const v = board.values[i];
      const cls = cell.classList;
      cls.toggle('given', board.isGiven(i));
      cls.toggle('wrong', conflicts.has(i));
      cls.toggle('selected', i === selected);
      cls.toggle('peer', selected !== null && PEERS[selected].includes(i));
      cls.toggle('same', focus !== 0 && v === focus);
      cell.setAttribute('aria-label', `${Math.floor(i / 9) + 1}행 ${(i % 9) + 1}열 ${v || '빈칸'}`);
      cell.innerHTML = v
        ? String(v)
        : board.notes[i]
          ? `<span class="notes">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) =>
              `<span class="${board.hasNote(i, d) ? (d === focus ? 'on same' : 'on') : ''}">${d}</span>`).join('')}</span>`
          : '';
    });
    pad.forEach((b, k) => {
      const left = board.remaining(k + 1);
      b.disabled = left === 0; // 다 놓은 숫자는 흐리게 (자리는 그대로)
      b.classList.toggle('guide', guide === k + 1);
      b.setAttribute('aria-pressed', String(guide === k + 1));
      b.querySelector('small').textContent = left;
    });
    undoBtn.disabled = !board.canUndo;
    notesBtn.classList.toggle('active', noteMode);
    notesBtn.querySelector('.toggle').textContent = noteMode ? 'ON' : 'OFF';
    hintBtn.disabled = board.hintsLeft === 0;
    hintBtn.querySelector('.hint-left').textContent = `${board.hintsLeft}번 남음`;
    timer.textContent = time(board.elapsed);
  }

  const save = () => board.solved || checkSaved(records.writeSave(id, text, board.toSave()));

  function changed() {
    if (!board.solved) {
      save();
      render();
      return;
    }
    clearInterval(ticker);
    const { best, ok } = records.markSolved(id, board.elapsed);
    checkSaved(ok);
    selected = null;
    guide = 0;
    render();
    dialog.querySelector('.done-time').textContent = `기록 ${time(board.elapsed)}` +
      (prevBest !== undefined ? ` · 최고 ${time(best)}` : '');
    dialog.showModal();
  }

  // 숫자 입력. 고른 칸이 없거나 처음부터 있던 칸이면 가이드 숫자만 바꾼다
  function input(d) {
    if (selected === null || board.isGiven(selected)) {
      guide = toggleGuide(guide, d);
      render();
      return;
    }
    if (noteMode) board.toggleNote(selected, d);
    else {
      board.setValue(selected, d);
      guide = d;
    }
    changed();
  }

  // 칸 한 번 누르기: 고르기 (이미 고른 칸이면 해제). 숫자가 있는 칸이면 그 숫자가 가이드
  function tapCell(i) {
    if (selected === i) selected = null;
    else {
      selected = i;
      if (board.values[i]) guide = board.values[i];
    }
    render();
  }

  // 칸 두 번 누르기: 빈칸이고 가이드 숫자가 있으면 그 숫자를 넣는다
  function doubleCell(i) {
    selected = i;
    if (!board.values[i] && guide) input(guide);
    else render();
  }
  const tapper = makeTapper(tapCell, doubleCell);

  function tool(name) {
    if (name === 'undo') board.undo();
    if (name === 'erase' && selected !== null) board.erase(selected);
    if (name === 'notes') noteMode = !noteMode;
    if (name === 'hint') {
      const filled = board.hint(selected);
      if (filled >= 0) {
        selected = filled;
        guide = board.values[filled];
      }
    }
    changed();
  }

  function move(dr, dc) {
    const i = selected ?? 40;
    const r = (Math.floor(i / 9) + dr + 9) % 9;
    const c = ((i % 9) + dc + 9) % 9;
    selected = r * 9 + c;
    if (board.values[selected]) guide = board.values[selected];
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
    const b = e.target.closest('[data-tool]');
    if (b) tool(b.dataset.tool);
  });

  function onKey(e) {
    if (dialog.open || e.altKey || e.metaKey) return;
    if (e.ctrlKey) {
      if (e.key === 'z') { tool('undo'); e.preventDefault(); }
      return;
    }
    if (/^[1-9]$/.test(e.key)) input(Number(e.key));
    else if (['Backspace', 'Delete', '0'].includes(e.key)) tool('erase');
    else if (e.key === 'n' || e.key === 'N') tool('notes');
    else if (ARROWS[e.key]) move(...ARROWS[e.key]);
    else if (e.key === 'Escape') { selected = null; render(); }
    else return;
    e.preventDefault();
  }
  document.addEventListener('keydown', onKey);

  // 화면이 가려진 동안(다른 앱, 다른 탭)은 시간이 흐르지 않는다
  const ticker = setInterval(() => {
    if (document.hidden || dialog.open) return;
    board.elapsed += 1;
    timer.textContent = time(board.elapsed);
    if (board.elapsed % 10 === 0) save();
  }, 1000);

  active = {
    save,
    stop() {
      clearInterval(ticker);
      document.removeEventListener('keydown', onKey);
      save();
    },
  };
  render();
}

addEventListener('hashchange', route);
document.addEventListener('visibilitychange', () => document.hidden && active?.save());
route();
