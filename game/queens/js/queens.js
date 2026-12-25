// 퀸즈 로직: 판 생성, 풀이기, 한 판의 상태. DOM을 쓰지 않으므로 테스트에서도 import 할 수 있다.
// 규칙: N×N 판이 N개의 색 구역으로 나뉘어 있다. 각 행·각 열·각 색 구역에 퀸을 정확히 하나씩 놓는다.
//       퀸끼리는 서로 닿으면 안 된다 (대각선으로 붙는 것도 안 됨)
// 판(regions)은 길이 N×N 배열, 값은 구역 번호 0~N-1 (왼쪽 위부터 행 순서)
// 칸 표시(marks): 0 빈칸, 1 ✕(여기엔 없음), 2 퀸
import { rng } from '../../common/util.js?v=7213fb1d';

export const LEVELS = [
  { key: 'easy', name: '쉬움', size: 6, label: '6×6' },
  { key: 'normal', name: '보통', size: 7, label: '7×7' },
  { key: 'hard', name: '어려움', size: 8, label: '8×8' },
  { key: 'expert', name: '최상급', size: 9, label: '9×9' },
];
export const STAGES = 100; // 난이도마다 단계 수
export const HINTS = 2; // 한 판에 쓸 수 있는 힌트 수
export const EMPTY = 0, CROSS = 1, QUEEN = 2;

export const levelOf = (key) => LEVELS.find((l) => l.key === key);
export const isLevel = (key) => !!levelOf(key);

function hash(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/** 두 칸이 서로 닿는지 (가로·세로·대각선으로 붙음) */
export const touching = (n, a, b) =>
  a !== b && Math.abs(Math.floor(a / n) - Math.floor(b / n)) <= 1 && Math.abs((a % n) - (b % n)) <= 1;

/**
 * 칸 i에 퀸이 있으면 퀸을 놓을 수 없게 되는 칸들 (같은 행·열·구역, 닿는 칸)
 */
export function blockedBy(regions, n, i) {
  const r = Math.floor(i / n), c = i % n;
  const out = [];
  for (let j = 0; j < n * n; j++) {
    if (j === i) continue;
    if (Math.floor(j / n) === r || j % n === c || regions[j] === regions[i] || touching(n, i, j)) out.push(j);
  }
  return out;
}

/**
 * 해를 찾으며 onSolution(퀸 칸 목록)을 부른다. onSolution이 true를 돌려주면 멈춘다.
 * 행마다 퀸 하나: 위에서부터 열·구역이 안 겹치고 윗줄 퀸과 닿지 않는 칸을 고른다
 */
function search(regions, n, onSolution) {
  const colUsed = Array(n).fill(false);
  const regUsed = Array(n).fill(false);
  const picked = [];
  function step(r) {
    if (r === n) return onSolution(picked.map((c, k) => k * n + c));
    const prev = r > 0 ? picked[r - 1] : -9;
    for (let c = 0; c < n; c++) {
      const g = regions[r * n + c];
      if (colUsed[c] || regUsed[g] || Math.abs(c - prev) <= 1) continue;
      colUsed[c] = regUsed[g] = true;
      picked.push(c);
      if (step(r + 1)) return true;
      picked.pop();
      colUsed[c] = regUsed[g] = false;
    }
    return false;
  }
  step(0);
}

/** 해 하나 (퀸 칸 목록). 없으면 null */
export function solve(regions, n) {
  let found = null;
  search(regions, n, (s) => { found = s; return true; });
  return found;
}

/** 해들을 limit개까지 모은다 */
export function solutions(regions, n, limit = 2) {
  const list = [];
  search(regions, n, (s) => { list.push(s); return list.length >= limit; });
  return list;
}

const neighbors4 = (n, i) => {
  const r = Math.floor(i / n), c = i % n, out = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
};

/** 구역 g에서 칸 i를 빼도 나머지가 이어져 있는지 */
function staysConnected(regions, n, g, i) {
  const cells = [];
  for (let j = 0; j < n * n; j++) if (regions[j] === g && j !== i) cells.push(j);
  if (cells.length === 0) return false;
  const seen = new Set([cells[0]]);
  const stack = [cells[0]];
  while (stack.length) {
    const j = stack.pop();
    for (const k of neighbors4(n, j)) {
      if (k !== i && regions[k] === g && !seen.has(k)) { seen.add(k); stack.push(k); }
    }
  }
  return seen.size === cells.length;
}

// 서로 닿지 않는 퀸 배치를 무작위로 하나 (행마다 열 번호)
function randomQueens(n, random) {
  const cols = [];
  const used = Array(n).fill(false);
  function step(r) {
    if (r === n) return true;
    for (const c of shuffle([...Array(n).keys()], random)) {
      if (used[c] || (r > 0 && Math.abs(c - cols[r - 1]) <= 1)) continue;
      used[c] = true;
      cols.push(c);
      if (step(r + 1)) return true;
      cols.pop();
      used[c] = false;
    }
    return false;
  }
  step(0);
  return cols.map((c, r) => r * n + c);
}

// 퀸 칸에서 시작해 구역을 무작위로 넓혀 판 전체를 채운다
function growRegions(n, queens, random) {
  const regions = Array(n * n).fill(-1);
  queens.forEach((q, g) => { regions[q] = g; });
  let left = n * n - n;
  while (left > 0) {
    // 넓힐 수 있는 구역 중 하나를 고르고(큰 구역만 계속 커지지 않게 구역을 먼저 고름),
    // 그 구역에 붙은 빈 칸 하나를 무작위로 넣는다
    const edge = Array.from({ length: n }, () => []);
    for (let i = 0; i < n * n; i++) {
      if (regions[i] !== -1) continue;
      for (const k of neighbors4(n, i)) if (regions[k] !== -1) edge[regions[k]].push(i);
    }
    const open = edge.map((list, g) => g).filter((g) => edge[g].length);
    const g = open[Math.floor(random() * open.length)];
    regions[edge[g][Math.floor(random() * edge[g].length)]] = g;
    left--;
  }
  return regions;
}

/**
 * 답이 하나뿐인 판을 만든다. 같은 seed면 항상 같은 판.
 * 1) 서로 닿지 않는 퀸 배치를 정하고 2) 퀸마다 구역을 무작위로 넓힌 뒤
 * 3) 다른 답이 있으면, 그 답의 퀸 칸 하나를 옆 구역으로 옮겨 그 답을 깨뜨린다 (원래 답은 그대로 유지)
 * 여러 번 해도 하나가 안 되면 처음부터 다시
 */
export function generate(seed, n) {
  const random = rng(seed);
  for (;;) {
    const queens = randomQueens(n, random);
    const regions = growRegions(n, queens, random);
    const isQueen = new Set(queens);
    for (let fix = 0; fix < n * n; fix++) {
      const found = solutions(regions, n, 2);
      const other = found.find((s) => s.some((q) => !isQueen.has(q)));
      if (!other) return { regions, solution: queens.slice().sort((a, b) => a - b) };
      // 다른 답에서 원래 답에 없는 퀸 칸들 중, 옆 구역으로 옮길 수 있는 칸을 하나 고른다
      const moves = [];
      for (const q of shuffle(other.filter((q) => !isQueen.has(q)), random)) {
        for (const k of neighbors4(n, q)) {
          if (regions[k] !== regions[q] && staysConnected(regions, n, regions[q], q)) moves.push([q, regions[k]]);
        }
        if (moves.length) break;
      }
      if (!moves.length) break;
      const [q, g] = moves[Math.floor(random() * moves.length)];
      regions[q] = g;
    }
  }
}

/** 난이도 key와 단계 번호(1~100)로 판을 만든다 */
export function stagePuzzle(levelKey, stage) {
  const level = levelOf(levelKey);
  if (!level) throw new Error(`없는 난이도: ${levelKey}`);
  return { size: level.size, ...generate(hash(`tgame-queens:${levelKey}:${stage}`), level.size) };
}

// 구역 번호를 글자로 (저장할 때 판이 바뀌었는지 확인용)
export const toText = (regions) => regions.map((g) => String.fromCharCode(97 + g)).join('');

/**
 * 규칙이 어긋난 퀸들 (정답과 비교하지 않음): 같은 행·열·구역에 퀸이 둘 이상이거나 서로 닿는 퀸
 */
export function conflicts(regions, n, marks) {
  const qs = [];
  marks.forEach((m, i) => { if (m === QUEEN) qs.push(i); });
  const bad = new Set();
  for (let a = 0; a < qs.length; a++) {
    for (let b = a + 1; b < qs.length; b++) {
      const x = qs[a], y = qs[b];
      if (Math.floor(x / n) === Math.floor(y / n) || x % n === y % n || regions[x] === regions[y] || touching(n, x, y)) {
        bad.add(x);
        bad.add(y);
      }
    }
  }
  return bad;
}

/** 다 풀었는지: 퀸이 N개이고 규칙 위반이 없으면 (답이 하나라 곧 정답) */
export function isSolved(regions, n, marks) {
  return marks.filter((m) => m === QUEEN).length === n && conflicts(regions, n, marks).size === 0;
}

/** 칸마다 굵은 경계선이 필요한 쪽 (오른쪽·아래가 다른 구역이면) */
export function edges(regions, n) {
  return regions.map((g, i) => ({
    right: i % n < n - 1 && regions[i + 1] !== g,
    bottom: Math.floor(i / n) < n - 1 && regions[i + n] !== g,
  }));
}

/** 혼자 하는 한 판의 상태: 칸 표시, 실행취소 기록, 시간, 힌트 */
export class Board {
  #history = [];

  constructor({ size, regions, solution }, save) {
    this.n = size;
    this.regions = regions.slice();
    this.solution = solution.slice();
    this.marks = save ? save.marks.slice() : Array(size * size).fill(EMPTY);
    this.elapsed = save?.elapsed ?? 0; // 걸린 시간 (초)
    this.hintsUsed = save?.hintsUsed ?? 0; // 쓴 힌트 수 (실행취소해도 돌려받지 않음)
  }

  get hintsLeft() { return Math.max(0, HINTS - this.hintsUsed); }
  get canUndo() { return this.#history.length > 0; }
  get solved() { return isSolved(this.regions, this.n, this.marks); }
  get queens() { return this.marks.filter((m) => m === QUEEN).length; }
  conflicts() { return conflicts(this.regions, this.n, this.marks); }

  /** 실행취소 한 단위 시작 (끌어서 여러 칸을 표시해도 한 번에 되돌린다) */
  begin() { this.#history.push(this.marks.slice()); }

  /** 한 번 누르기: 빈칸 → ✕ → 퀸 → 빈칸 */
  cycle(i) {
    this.begin();
    this.marks[i] = (this.marks[i] + 1) % 3;
  }

  /** 끌어서 표시: 빈칸에 ✕ (mode 'mark') / ✕ 지우기 (mode 'unmark'). 퀸은 그대로 */
  drag(i, mode) {
    if (mode === 'mark' && this.marks[i] === EMPTY) this.marks[i] = CROSS;
    if (mode === 'unmark' && this.marks[i] === CROSS) this.marks[i] = EMPTY;
  }

  /** 모두 지우기 */
  clear() {
    if (this.marks.every((m) => m === EMPTY)) return;
    this.begin();
    this.marks.fill(EMPTY);
  }

  /**
   * 힌트: 아직 안 놓은 정답 퀸 하나를 놓고, 그 자리에 틀리게 놓인 퀸·✕는 정리한다.
   * 놓은 칸 번호. 힌트를 다 썼거나 놓을 곳이 없으면 -1
   */
  hint() {
    if (this.hintsLeft === 0) return -1;
    const target = this.solution.find((q) => this.marks[q] !== QUEEN);
    if (target === undefined) return -1;
    this.begin();
    this.marks[target] = QUEEN;
    // 힌트 퀸과 같은 줄·구역·주변의 퀸은 틀린 것이므로 ✕로 바꾼다
    for (const j of blockedBy(this.regions, this.n, target)) if (this.marks[j] === QUEEN) this.marks[j] = CROSS;
    this.hintsUsed++;
    return target;
  }

  undo() {
    const last = this.#history.pop();
    if (last) this.marks = last;
  }

  toSave() {
    return { marks: this.marks.slice(), elapsed: this.elapsed, hintsUsed: this.hintsUsed };
  }
}
