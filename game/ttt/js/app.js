// 화면 그리기와 클릭 처리
import { SIZES, DEFAULT_WIN, emptyBoard, other, winner, bestMove, centerCell } from './game.js?v=58fccee1';

const boardEl = document.getElementById('board');
const statusEl = document.getElementById('status');
const sizeEl = document.getElementById('size');
const winEl = document.getElementById('win');
const ruleEl = document.getElementById('rule');
const score = { X: 0, O: 0, D: 0 };
const CPU = 'O'; // 컴퓨터 대전에서 컴퓨터는 O
const DELAY = 350;

let size = 3, win = 3;
let cells, cellEls = [], turn, over, vsCpu = true, starter = 'X', thinking = null;

// 버튼 묶음 그리기: 고른 값은 aria-pressed=true
function buttons(el, values, current, label, onPick) {
  el.innerHTML = values.map((v) =>
    `<button data-v="${v}" aria-pressed="${v === current}">${label(v)}</button>`).join('');
  el.onclick = (e) => {
    const b = e.target.closest('[data-v]');
    if (b) onPick(Number(b.dataset.v));
  };
}

function drawOptions() {
  buttons(sizeEl, SIZES, size, (v) => `${v}×${v}`, (v) => {
    if (v === size) return;
    size = v;
    win = DEFAULT_WIN[v];
    newMatch();
  });
  const wins = [];
  for (let w = 3; w <= size; w++) wins.push(w);
  buttons(winEl, wins, win, (v) => `${v}개`, (v) => {
    if (v === win) return;
    win = v;
    newMatch();
  });
  ruleEl.textContent = `가로·세로·대각선으로 ${win}개를 먼저 이으면 승리` +
    (vsCpu && size > 3 ? ' · 큰 판의 컴퓨터는 완벽하지 않아요' : '');
}

function drawBoard() {
  boardEl.style.setProperty('--n', size);
  boardEl.innerHTML = '';
  cellEls = Array.from({ length: size * size }, (_, i) => {
    const b = document.createElement('button');
    b.className = 'cell';
    b.setAttribute('aria-label', `${Math.floor(i / size) + 1}행 ${(i % size) + 1}열`);
    b.addEventListener('click', () => play(i, true));
    boardEl.appendChild(b);
    return b;
  });
}

function cpuTurn() {
  return vsCpu && turn === CPU;
}

function render() {
  const w = winner(cells, win);
  cellEls.forEach((el, i) => {
    el.textContent = cells[i] || '';
    el.className = 'cell' + (cells[i] ? ' ' + cells[i] : '') +
      (w && w.line && w.line.includes(i) ? ' win' : '');
    el.disabled = over || !!cells[i] || cpuTurn();
  });
  if (w) statusEl.textContent = w.p === 'D' ? '무승부입니다.' : `${w.p} 승리!`;
  else statusEl.textContent = cpuTurn() ? '컴퓨터가 생각 중…' : `${turn} 차례`;
  for (const k in score) document.getElementById('s-' + k).textContent = score[k];
}

// 컴퓨터 차례: "생각 중"이 먼저 보이도록 잠깐 기다린 뒤 계산한다
function cpuMove(first) {
  thinking = setTimeout(() => {
    thinking = null;
    play(first ? centerCell(size) : bestMove(cells, CPU, win), false);
  }, DELAY);
}

function play(i, human) {
  if (over || cells[i] || (human && cpuTurn())) return;
  cells[i] = turn;
  const w = winner(cells, win);
  if (w) { over = true; score[w.p]++; }
  else turn = other(turn);
  render();
  if (!over && cpuTurn()) cpuMove(false);
}

function reset() {
  clearTimeout(thinking);
  cells = emptyBoard(size);
  over = false;
  turn = starter;
  starter = other(starter); // 판마다 먼저 두는 사람을 바꾼다
  render();
  if (cpuTurn()) cpuMove(true); // 첫 수는 가운데
}

// 방식·판 크기·이을 개수를 바꾸면 점수를 0으로 하고 새로 시작
function newMatch() {
  score.X = score.O = score.D = 0;
  starter = 'X';
  drawOptions();
  drawBoard();
  reset();
}

function setMode(cpu) {
  vsCpu = cpu;
  document.getElementById('m-cpu').setAttribute('aria-pressed', cpu);
  document.getElementById('m-pvp').setAttribute('aria-pressed', !cpu);
  newMatch();
}

document.getElementById('m-cpu').onclick = () => setMode(true);
document.getElementById('m-pvp').onclick = () => setMode(false);
document.getElementById('reset').onclick = reset;
newMatch();
