// 잇다 화면: 주소(#)에 따라 난이도 선택 → 단계 목록 → 게임 화면을 그린다
//   ''            난이도 선택
//   '#normal'     보통 단계 목록
//   '#normal-12'  보통 12단계 게임
import { LEVELS, STAGES, Board, stagePuzzle, toText, levelOf } from './zip.js?v=46c870ec';
import * as records from './storage.js?v=46c870ec';
import { boardHTML, paint, attachInput, stepCell } from './board-view.js?v=46c870ec';

const app = document.getElementById('app');
let active = null; // 진행 중인 게임 { save, stop }

const time = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const ICONS = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  erase: '<path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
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
  if (levelOf(key) && Number.isInteger(stage) && stage >= 1 && stage <= STAGES) showGame(key, stage);
  else if (levelOf(key)) showList(key);
  else showLevels();
  scrollTo(0, 0);
}

function showLevels() {
  app.innerHTML = `
    <header class="bar">
      <a class="back" href="../" aria-label="게임 목록">‹</a>
      <h1>잇다</h1><span></span>
    </header>
    <main class="levels">
      <p class="q-rule"><b>1</b>에서 끌어서 <b>한 줄</b>로 <b>모든 칸</b>을 지나요.<br>
        숫자는 <b>순서대로</b>, 굵은 벽은 못 지나가요.</p>
      ${LEVELS.map(({ key, name, label }) => {
        const done = records.stageStates(key, STAGES).filter((s) => s === 'done').length;
        return `
          <a class="level level-${key}" href="#${key}">
            <span class="level-name">${name}<small>${label} 판</small></span>
            <span class="level-count">${done} / ${STAGES}</span>
            <span class="meter"><span style="width:${done}%"></span></span>
          </a>`;
      }).join('')}
      <a class="level level-coop" href="../play/">
        <span class="level-name">🏁 같이 하기<small>같은 판들을 누가 먼저 다 푸나 스피드런</small></span>
        <span class="level-count">›</span>
      </a>
    </main>`;
}

// 단계 목록: 맨 위 "N단계 이어서 하기" + 100단계씩 구간 (사용자 요청 2026-12-06, 단계가 1000개라 한 화면에 다 놓으면 너무 김)
const SECTION = 100;
const lastSection = {}; // 난이도마다 마지막으로 본 구간 (0부터). 게임에서 목록으로 돌아오면 그 단계의 구간
const sectionOf = (stage) => Math.floor((stage - 1) / SECTION);

function showList(key, section) {
  const states = records.stageStates(key, STAGES);
  // 이어서 하기 = 아직 안 푼 첫 단계 (다 풀었으면 단추 없음)
  const nextIdx = states.findIndex((st) => st !== 'done');
  const next = nextIdx + 1;
  const sections = Math.ceil(STAGES / SECTION);
  const sec = Math.min(sections - 1, Math.max(0, section ?? lastSection[key] ?? (nextIdx >= 0 ? sectionOf(next) : 0)));
  lastSection[key] = sec;
  const from = sec * SECTION;
  const doneIn = (k) => states.slice(k * SECTION, (k + 1) * SECTION).filter((st) => st === 'done').length;
  app.innerHTML = `
    <header class="bar">
      <a class="back" href="#" aria-label="난이도 선택">‹</a>
      <h1>${levelOf(key).name} · ${levelOf(key).label}</h1>
      <span class="side">${states.filter((st) => st === 'done').length} / ${STAGES}</span>
    </header>
    <main class="stages">
      ${nextIdx >= 0 ? `<a class="continue" href="#${key}-${next}">▶ <b>${next}단계</b> 이어서 하기</a>` : ''}
      <div class="sections" role="tablist" aria-label="단계 구간">
        ${Array.from({ length: sections }, (_, k) => `<button role="tab" data-sec="${k}" aria-selected="${k === sec}"
          class="${doneIn(k) === Math.min(SECTION, STAGES - k * SECTION) ? 'full' : ''}">${k * SECTION + 1}~${Math.min(STAGES, (k + 1) * SECTION)}<small>${doneIn(k)}</small></button>`).join('')}
      </div>
      ${states.slice(from, from + SECTION).map((st, k) => `<a class="stage ${st ?? ''}" href="#${key}-${from + k + 1}">${from + k + 1}</a>`).join('')}
    </main>`;
  app.querySelector('.sections').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sec]');
    if (b) showList(key, Number(b.dataset.sec));
  });
}

function showGame(key, stage) {
  lastSection[key] = sectionOf(stage); // 목록으로 돌아가면 이 단계의 구간
  const puzzle = stagePuzzle(key, stage);
  const n = puzzle.size;
  const id = records.id(key, stage);
  const text = toText(puzzle);
  const board = new Board(puzzle, records.getSave(id, text));
  const prevBest = records.bestTime(id);

  app.innerHTML = `
    <header class="bar">
      <a class="back" href="#${key}" aria-label="단계 목록">‹</a>
      <h1>${levelOf(key).name} · ${stage}단계</h1>
      <span class="side timer"></span>
    </header>
    <main class="play zip">
      <p class="q-count" id="count"></p>
      ${boardHTML(puzzle)}
      <div class="tools tools-3">
        <button data-tool="undo">${icon('undo')}실행취소</button>
        <button data-tool="clear">${icon('erase')}모두 지우기</button>
        <button data-tool="hint">${icon('hint')}힌트 <b class="toggle hint-left"></b></button>
      </div>
      <p class="q-help">1에서 끌어서 그려요 · 지난 칸으로 가면 거기까지 지워져요</p>
    </main>
    <dialog class="done">
      <h2>완료! 🎉</h2>
      <p class="done-time"></p>
      <div class="done-actions">
        <a class="secondary" href="#${key}">목록</a>
        ${stage < STAGES ? `<a href="#${key}-${stage + 1}" autofocus>다음 단계</a>` : ''}
      </div>
    </dialog>`;

  const boardEl = app.querySelector('.zboard');
  const timer = app.querySelector('.timer');
  const countEl = app.querySelector('#count');
  const undoBtn = app.querySelector('[data-tool="undo"]');
  const hintBtn = app.querySelector('[data-tool="hint"]');
  const dialog = app.querySelector('dialog');

  function render() {
    paint(boardEl, puzzle, board.path);
    countEl.textContent = `${board.percent}%`;
    undoBtn.disabled = !board.canUndo;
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
    render();
    boardEl.classList.add('win');
    dialog.querySelector('.done-time').textContent = `기록 ${time(board.elapsed)}` +
      (prevBest !== undefined ? ` · 최고 ${time(best)}` : '');
    setTimeout(() => dialog.showModal(), 700);
  }

  let before = null; // 끌기 시작할 때의 길 (바뀐 게 없으면 실행취소 기록을 남기지 않음)
  attachInput(boardEl, n, {
    down: (i) => {
      if (board.solved) return false;
      before = board.path.join();
      board.begin();
      board.touch(i);
      render();
      return true;
    },
    // 다 채우는 순간 바로 완료 (손을 떼기를 기다리지 않음)
    move: (i) => { if (board.moveTo(i)) { render(); if (board.solved) changed(); } },
    up: () => {
      if (board.solved) return; // 끄는 중에 이미 완료 처리함
      if (board.path.join() === before) board.undo(); // 아무것도 안 바뀐 누르기는 기록에서 뺌
      changed();
    },
    key: (dir) => {
      if (board.solved) return;
      if (!board.path.length) { board.begin(); board.touch(board.start); changed(); return; }
      const to = stepCell(n, board.head, dir);
      if (to < 0) return;
      board.begin();
      if (board.moveTo(to)) changed(); else board.undo();
    },
    back: () => {
      if (board.solved || board.path.length < 2) return;
      board.begin();
      board.path.pop();
      changed();
    },
  });

  app.querySelector('.tools').addEventListener('click', (e) => {
    const tool = e.target.closest('[data-tool]')?.dataset.tool;
    if (!tool || board.solved) return;
    if (tool === 'undo') board.undo();
    if (tool === 'clear') board.clear();
    if (tool === 'hint') board.hint();
    changed();
  });

  function onKey(e) {
    if (dialog.open || e.altKey || e.metaKey) return;
    if (e.ctrlKey && e.key === 'z') { board.undo(); changed(); e.preventDefault(); }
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
