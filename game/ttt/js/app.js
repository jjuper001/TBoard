// 화면 그리기와 클릭 처리
import { emptyBoard, other, winner, bestMove } from './game.js';

const boardEl = document.getElementById('board');
const statusEl = document.getElementById('status');
const score = { X: 0, O: 0, D: 0 };
const CPU = 'O'; // 컴퓨터 대전에서 컴퓨터는 O
const DELAY = 350;

let cells, turn, over, vsCpu = true, starter = 'X';

const cellEls = Array.from({ length: 9 }, (_, i) => {
  const b = document.createElement('button');
  b.className = 'cell';
  b.setAttribute('aria-label', `${i + 1}번 칸`);
  b.addEventListener('click', () => play(i, true));
  boardEl.appendChild(b);
  return b;
});

function cpuTurn() {
  return vsCpu && turn === CPU;
}

function render() {
  const w = winner(cells);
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

function play(i, human) {
  if (over || cells[i] || (human && cpuTurn())) return;
  cells[i] = turn;
  const w = winner(cells);
  if (w) { over = true; score[w.p]++; }
  else turn = other(turn);
  render();
  if (!over && cpuTurn()) setTimeout(() => play(bestMove(cells, CPU), false), DELAY);
}

function reset() {
  cells = emptyBoard();
  over = false;
  turn = starter;
  starter = other(starter); // 판마다 먼저 두는 사람을 바꾼다
  render();
  if (cpuTurn()) setTimeout(() => play(4, false), DELAY); // 첫 수는 가운데
}

function setMode(cpu) {
  vsCpu = cpu;
  document.getElementById('m-cpu').setAttribute('aria-pressed', cpu);
  document.getElementById('m-pvp').setAttribute('aria-pressed', !cpu);
  score.X = score.O = score.D = 0;
  starter = 'X';
  reset();
}

document.getElementById('m-cpu').onclick = () => setMode(true);
document.getElementById('m-pvp').onclick = () => setMode(false);
document.getElementById('reset').onclick = reset;
reset();
