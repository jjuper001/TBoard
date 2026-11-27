// 스도쿠 로직: 풀이기, 퍼즐 생성, 한 판의 상태. DOM을 쓰지 않으므로 테스트에서도 import 할 수 있다.
// 판은 길이 81 배열, 빈칸은 0, 숫자는 1~9 (왼쪽 위부터 행 순서)

export const LEVELS = [
  // clues: 남길 숫자 개수 목표, label: 화면에 보이는 개수 (최상급은 더 지울 수 없어 24~27개가 남음)
  { key: 'easy', name: '쉬움', clues: 42, label: '42개' },
  { key: 'normal', name: '보통', clues: 34, label: '34개' },
  { key: 'hard', name: '어려움', clues: 28, label: '28개' },
  { key: 'expert', name: '최상급', clues: 24, label: '24~27개' },
];
export const STAGES = 100; // 난이도마다 단계 수
export const HINTS = 2; // 한 판에 쓸 수 있는 힌트 수

const ALL = 0x3fe; // 1~9 비트 (비트 d가 1이면 숫자 d 사용 가능)

export const rowOf = (i) => Math.floor(i / 9);
export const colOf = (i) => i % 9;
export const boxOf = (i) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

// 칸마다 같은 행·열·상자에 있는 다른 칸 20개
export const PEERS = Array.from({ length: 81 }, (_, i) => {
  const list = [];
  for (let j = 0; j < 81; j++) {
    if (j !== i && (rowOf(j) === rowOf(i) || colOf(j) === colOf(i) || boxOf(j) === boxOf(i))) list.push(j);
  }
  return list;
});

const bits = (m) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };

// 같은 시드면 항상 같은 수열을 내는 난수 (mulberry32)
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

// 해를 찾으며 onSolution(판)을 부른다. onSolution이 true를 돌려주면 멈춘다.
// random이 있으면 숫자를 무작위 순서로 넣는다 (꽉 찬 판 만들기용).
function search(grid, onSolution, random) {
  const g = grid.slice();
  const row = Array(9).fill(0), col = Array(9).fill(0), box = Array(9).fill(0);
  for (let i = 0; i < 81; i++) {
    const d = g[i];
    if (!d) continue;
    const m = 1 << d;
    if ((row[rowOf(i)] | col[colOf(i)] | box[boxOf(i)]) & m) return; // 규칙 위반: 해 없음
    row[rowOf(i)] |= m; col[colOf(i)] |= m; box[boxOf(i)] |= m;
  }
  function step() {
    // 후보가 가장 적은 빈칸부터 채운다
    let best = -1, bestMask = 0, bestCount = 10;
    for (let i = 0; i < 81; i++) {
      if (g[i]) continue;
      const mask = ALL & ~(row[rowOf(i)] | col[colOf(i)] | box[boxOf(i)]);
      const n = bits(mask);
      if (n < bestCount) { best = i; bestMask = mask; bestCount = n; if (n <= 1) break; }
    }
    if (best < 0) return onSolution(g.slice());
    if (bestCount === 0) return false;
    let digits = [];
    for (let d = 1; d <= 9; d++) if (bestMask & (1 << d)) digits.push(d);
    if (random) digits = shuffle(digits, random);
    const r = rowOf(best), c = colOf(best), b = boxOf(best);
    for (const d of digits) {
      const m = 1 << d;
      g[best] = d; row[r] |= m; col[c] |= m; box[b] |= m;
      if (step()) return true;
      g[best] = 0; row[r] &= ~m; col[c] &= ~m; box[b] &= ~m;
    }
    return false;
  }
  step();
}

/** 해 하나를 돌려준다. 없으면 null */
export function solve(grid) {
  let found = null;
  search(grid, (s) => { found = s; return true; });
  return found;
}

/** 해의 개수 (limit개까지만 센다) */
export function countSolutions(grid, limit = 2) {
  let n = 0;
  search(grid, () => ++n >= limit);
  return n;
}

/**
 * 답이 하나뿐인 퍼즐을 만든다. 같은 seed면 항상 같은 퍼즐.
 * 꽉 찬 판을 무작위로 만든 뒤, 답이 하나로 유지되는 동안 칸을 지워 clues개까지 줄인다.
 * (더 지울 수 없으면 clues보다 조금 많이 남을 수 있다)
 */
export function generate(seed, clues) {
  const random = rng(seed);
  let full;
  search(Array(81).fill(0), (s) => { full = s; return true; }, random);
  const puzzle = full.slice();
  let left = 81;
  for (const i of shuffle([...Array(81).keys()], random)) {
    if (left <= clues) break;
    const keep = puzzle[i];
    puzzle[i] = 0;
    if (countSolutions(puzzle) === 1) left--;
    else puzzle[i] = keep;
  }
  return { puzzle, solution: full };
}

/** 난이도 key와 단계 번호(1~100)로 퍼즐을 만든다 */
export function stagePuzzle(levelKey, stage) {
  const level = LEVELS.find((l) => l.key === levelKey);
  if (!level) throw new Error(`없는 난이도: ${levelKey}`);
  return generate(hash(`tgame-sudoku:${levelKey}:${stage}`), level.clues);
}

export const toText = (grid) => grid.join('');
export const fromText = (text) => [...text].map(Number);

/** 한 판의 상태: 입력한 숫자, 메모, 실행취소 기록 */
export class Board {
  #givens; #answer; #history = [];

  constructor(puzzle, solution, save) {
    this.#givens = puzzle.slice();
    this.#answer = solution.slice();
    this.values = save ? save.values.slice() : puzzle.slice();
    this.notes = save ? save.notes.slice() : Array(81).fill(0); // 비트 d가 1이면 메모 d
    this.elapsed = save?.elapsed ?? 0; // 걸린 시간 (초)
    this.hintsUsed = save?.hintsUsed ?? 0; // 쓴 힌트 수 (실행취소해도 돌려받지 않음)
  }

  isGiven(i) { return this.#givens[i] !== 0; }
  get hintsLeft() { return Math.max(0, HINTS - this.hintsUsed); }

  /**
   * 규칙이 어긋난 칸들 (정답과 비교하지 않음).
   * 내가 넣은 숫자가 같은 행·열·상자의 다른 숫자와 같으면 그 칸을 표시한다.
   * 내가 넣은 숫자끼리 겹치면 양쪽 모두, 처음부터 있던 숫자와 겹치면 내가 넣은 쪽만 표시된다.
   */
  conflicts() {
    const set = new Set();
    for (let i = 0; i < 81; i++) {
      const v = this.values[i];
      if (!v || this.isGiven(i)) continue;
      if (PEERS[i].some((j) => this.values[j] === v)) set.add(i);
    }
    return set;
  }
  hasNote(i, d) { return (this.notes[i] & (1 << d)) !== 0; }
  get solved() { return this.values.every((v, i) => v === this.#answer[i]); }
  get canUndo() { return this.#history.length > 0; }

  /** 숫자 d를 몇 개 더 놓을 수 있는지 (판에 놓인 개수 기준. 정답 여부는 알려 주지 않음) */
  remaining(d) {
    return Math.max(0, 9 - this.values.filter((v) => v === d).length);
  }

  setValue(i, d) {
    if (this.isGiven(i) || this.values[i] === d) return;
    this.#save();
    this.values[i] = d;
    this.notes[i] = 0;
    // 같은 행·열·상자의 같은 메모를 지운다 (맞든 틀리든 지워서 정답 여부가 드러나지 않게)
    for (const j of PEERS[i]) this.notes[j] &= ~(1 << d);
  }

  toggleNote(i, d) {
    if (this.isGiven(i) || this.values[i] !== 0) return;
    this.#save();
    this.notes[i] ^= 1 << d;
  }

  erase(i) {
    if (this.isGiven(i) || (this.values[i] === 0 && this.notes[i] === 0)) return;
    this.#save();
    this.values[i] = 0;
    this.notes[i] = 0;
  }

  /**
   * 칸 i에 정답을 넣는다. i가 이미 맞으면 아직 안 맞은 첫 칸에 넣는다.
   * 채운 칸 번호를 돌려준다. 힌트를 다 썼거나 채울 칸이 없으면 -1
   */
  hint(i) {
    if (this.hintsLeft === 0) return -1;
    const target = i != null && this.values[i] !== this.#answer[i]
      ? i
      : this.values.findIndex((v, j) => v !== this.#answer[j]);
    if (target < 0) return -1;
    this.setValue(target, this.#answer[target]);
    this.hintsUsed++;
    return target;
  }

  undo() {
    const last = this.#history.pop();
    if (last) ({ values: this.values, notes: this.notes } = last);
  }

  toSave() {
    return { values: this.values.slice(), notes: this.notes.slice(), elapsed: this.elapsed, hintsUsed: this.hintsUsed };
  }

  #save() {
    this.#history.push({ values: this.values.slice(), notes: this.notes.slice() });
  }
}
