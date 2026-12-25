// 잇다 로직 (링크드인 Zip 방식): 판 생성, 풀이기, 한 판의 상태. DOM을 쓰지 않으므로 테스트에서도 import 할 수 있다.
// 규칙: 1번 칸에서 시작해 한 줄로 모든 칸을 한 번씩 지나며, 숫자 칸은 1, 2, 3… 순서대로 지나고 마지막 숫자에서 끝난다.
//       가로·세로로만 움직이고, 벽이 있는 칸 사이는 지나갈 수 없다
// 판: numbers = 길이 N×N 배열 (0 또는 숫자 1~K), walls = [[a, b], …] (서로 붙은 두 칸 a < b 사이의 벽)
import { rng } from '../../common/util.js?v=7213fb1d';

export const LEVELS = [
  { key: 'easy', name: '쉬움', size: 5, label: '5×5', numbers: 8, walls: 2 },
  { key: 'normal', name: '보통', size: 6, label: '6×6', numbers: 9, walls: 3 },
  { key: 'hard', name: '어려움', size: 7, label: '7×7', numbers: 9, walls: 4 },
  { key: 'expert', name: '최상급', size: 8, label: '8×8', numbers: 10, walls: 5 },
];
export const STAGES = 1000; // 난이도마다 단계 수 (100 → 1000, 사용자 요청 2026-12-06. 1~100단계 판은 그대로)
export const HINTS = 2;    // 한 판에 쓸 수 있는 힌트 수
const NODE_LIMIT = 60000;  // 답이 하나인지 확인할 때 탐색 한도 (넘으면 확인 못 한 것으로 보고 숫자를 더함)

export const levelOf = (key) => LEVELS.find((l) => l.key === key);
export const isLevel = (key) => !!levelOf(key);

function hash(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** 가로·세로로 붙은 칸들 */
export function neighbors(n, i) {
  const r = Math.floor(i / n), c = i % n, out = [];
  if (r > 0) out.push(i - n);
  if (c < n - 1) out.push(i + 1);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  return out;
}

export const isAdjacent = (n, a, b) => neighbors(n, a).includes(b);
const wallKey = (a, b) => (a < b ? a * 1000 + b : b * 1000 + a);
export const wallSet = (walls) => new Set(walls.map(([a, b]) => wallKey(a, b)));
export const blockedBy = (set, a, b) => set.has(wallKey(a, b));

/** 숫자 칸의 위치 (cellOf[k] = 숫자 k가 있는 칸) */
function cellsOfNumbers(numbers) {
  const cellOf = [];
  numbers.forEach((k, i) => { if (k) cellOf[k] = i; });
  return cellOf;
}

/**
 * 해를 찾는다. onSolution(길)이 true를 돌려주면 멈춘다. 탐색 한도를 넘으면 false (끝까지 못 봄)
 * 가지치기: 숫자 순서, 남은 칸의 갈 수 있는 이웃 수(끝 칸이 아니면 2 이상), 남은 칸이 이어져 있는지
 */
function search({ size: n, numbers, walls }, onSolution, limit = NODE_LIMIT) {
  const total = n * n;
  const cellOf = cellsOfNumbers(numbers);
  const K = cellOf.length - 1;
  const end = cellOf[K];
  const wset = wallSet(walls);
  const nb = Array.from({ length: total }, (_, i) => neighbors(n, i).filter((j) => !blockedBy(wset, i, j)));
  const seen = new Uint8Array(total);
  const path = [cellOf[1]];
  seen[cellOf[1]] = 1;
  let nodes = 0;
  let stop = false;
  const queue = new Int16Array(total);
  const mark = new Uint32Array(total);
  let stamp = 0;

  // 남은 칸이 모두 head에서 이어져 있는지
  function connected(head, left) {
    stamp++;
    let qh = 0, qt = 0, count = 0;
    queue[qt++] = head;
    mark[head] = stamp;
    while (qh < qt) {
      const i = queue[qh++];
      for (const j of nb[i]) {
        if (seen[j] || mark[j] === stamp) continue;
        mark[j] = stamp;
        count++;
        queue[qt++] = j;
      }
    }
    return count === left;
  }

  // 칸 j의 갈 수 있는 이웃 수 (안 지난 칸 + 지금 머리)
  const freeDegree = (j, head) => nb[j].reduce((s, k) => s + (!seen[k] || k === head ? 1 : 0), 0);

  function step(cur, next) {
    if (stop) return;
    if (++nodes > limit) { stop = true; return; }
    if (path.length === total) {
      if (cur === end && onSolution(path.slice())) stop = true;
      return;
    }
    if (cur === end) return; // 끝 숫자는 맨 마지막에만
    for (const j of nb[cur]) {
      if (seen[j]) continue;
      const k = numbers[j];
      if (k && k !== next) continue;
      seen[j] = 1;
      path.push(j);
      const left = total - path.length;
      // cur는 이제 머리가 아니므로 cur의 이웃 중 남은 칸은 갈 길이 하나 줄었다
      let ok = true;
      for (const x of nb[cur]) {
        if (seen[x]) continue;
        if (freeDegree(x, j) < (x === end ? 1 : 2)) { ok = false; break; }
      }
      if (ok && (left === 0 || connected(j, left))) step(j, k ? next + 1 : next);
      path.pop();
      seen[j] = 0;
      if (stop) return;
    }
  }
  step(cellOf[1], 2);
  return nodes <= limit;
}

/** 해들을 limit개까지. { list, complete: 끝까지 확인했는지 } */
export function solutions(puzzle, limit = 2, nodeLimit = NODE_LIMIT) {
  const list = [];
  const complete = search(puzzle, (p) => { list.push(p); return list.length >= limit; }, nodeLimit);
  return { list, complete: complete || list.length >= limit };
}

// 무작위 한붓길: 뱀 모양 길에서 시작해 "끝을 물어 뒤집기(backbite)"를 여러 번 한다
function randomPath(n, random) {
  let path = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) path.push(r * n + (r % 2 ? n - 1 - c : c));
  }
  const pos = new Int16Array(n * n);
  const rounds = n * n * 30;
  for (let t = 0; t < rounds; t++) {
    if (random() < 0.5) path.reverse();
    path.forEach((cell, k) => { pos[cell] = k; });
    const end = path[path.length - 1];
    const options = neighbors(n, end).filter((v) => pos[v] !== path.length - 2);
    const v = options[Math.floor(random() * options.length)];
    const j = pos[v];
    path = path.slice(0, j + 1).concat(path.slice(j + 1).reverse());
  }
  return path;
}

function shuffle(list, random) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

/**
 * 답이 하나뿐인 판을 만든다. 같은 seed면 항상 같은 판.
 * 1) 무작위 한붓길 2) 시작·끝과 그 사이 몇 곳에 숫자 3) 길이 안 지나는 칸 사이에 벽 몇 개
 * 4) 다른 답이 있으면 그 답이 처음 갈라지는 곳에 벽을 세워 막는다 (벽이 많아지면 숫자를 하나 더)
 */
export function generate(seed, level) {
  const random = rng(seed);
  const n = level.size;
  const total = n * n;
  for (;;) {
    const path = randomPath(n, random);
    const used = new Set();
    for (let k = 1; k < total; k++) used.add(wallKey(path[k - 1], path[k]));
    // 숫자 자리: 길의 처음·끝 + 사이를 고르게 나눈 구간마다 하나씩(구간 안에서는 무작위)
    const marks = new Set([0, total - 1]);
    const inner = level.numbers - 2;
    const gap = (total - 1) / (inner + 1); // 숫자 사이 평균 칸 수
    for (let s = 1; s <= inner; s++) {
      const jitter = Math.floor((random() - 0.5) * gap * 0.6);
      marks.add(Math.min(total - 2, Math.max(1, Math.round(s * gap) + jitter)));
    }
    // 길이 안 쓰는 이웃 칸 사이에 벽 (보기 좋고 길을 정해 주는 역할)
    const free = [];
    for (let i = 0; i < total; i++) for (const j of neighbors(n, i)) if (i < j && !used.has(wallKey(i, j))) free.push([i, j]);
    const walls = shuffle(free, random).slice(0, level.walls);
    const maxWalls = level.walls * 3;

    const build = () => {
      const numbers = Array(total).fill(0);
      [...marks].sort((a, b) => a - b).forEach((k, idx) => { numbers[path[k]] = idx + 1; });
      return { size: n, numbers, walls: walls.map(([a, b]) => [Math.min(a, b), Math.max(a, b)]).sort((x, y) => x[0] - y[0] || x[1] - y[1]) };
    };

    for (let fix = 0; fix < 40; fix++) {
      const puzzle = build();
      const { list, complete } = solutions(puzzle, 2);
      const other = list.find((p) => p.some((c, k) => c !== path[k]));
      if (complete && !other) return { ...puzzle, solution: path.slice() };
      if (!other) {
        // 끝까지 확인을 못 했으면(너무 넓음) 숫자를 하나 더 넣어 좁힌다: 가장 긴 숫자 사이 구간의 가운데
        const sorted = [...marks].sort((a, b) => a - b);
        let best = 0;
        for (let k = 1; k < sorted.length; k++) if (sorted[k] - sorted[k - 1] > sorted[best + 1] - sorted[best]) best = k - 1;
        const mid = Math.floor((sorted[best] + sorted[best + 1]) / 2);
        if (marks.has(mid)) break;
        marks.add(mid);
        continue;
      }
      const t = other.findIndex((c, k) => c !== path[k]);
      if (walls.length < maxWalls) walls.push([path[t - 1], other[t]]);
      else marks.add(t);
    }
  }
}

/** 난이도 key와 단계 번호(1~STAGES)로 판을 만든다 (같은 판은 다시 만들지 않게 기억) */
const cache = new Map();
export function stagePuzzle(levelKey, stage) {
  const level = levelOf(levelKey);
  if (!level) throw new Error(`없는 난이도: ${levelKey}`);
  const key = `${levelKey}:${stage}`;
  if (!cache.has(key)) {
    if (cache.size > 64) cache.delete(cache.keys().next().value);
    cache.set(key, generate(hash(`tgame-zip:${levelKey}:${stage}`), level));
  }
  return cache.get(key);
}

/** 판을 글자로 (저장할 때 판이 바뀌었는지 확인용) */
export const toText = ({ numbers, walls }) => `${numbers.join(',')}|${walls.map((w) => w.join('-')).join(',')}`;

/** 마지막 숫자 */
export const lastNumber = (numbers) => Math.max(...numbers);

/**
 * 길이 규칙에 맞게 다 채워졌는지 (정답과 같은지는 따로 보지 않음: 규칙을 지켜 다 채우면 정답)
 */
export function isComplete(puzzle, path) {
  const { size: n, numbers, walls } = puzzle;
  if (!Array.isArray(path) || path.length !== n * n) return false;
  const wset = wallSet(walls);
  const seen = new Set();
  let next = 1;
  for (let k = 0; k < path.length; k++) {
    const c = path[k];
    if (!Number.isInteger(c) || c < 0 || c >= n * n || seen.has(c)) return false;
    if (k > 0 && (!isAdjacent(n, path[k - 1], c) || blockedBy(wset, path[k - 1], c))) return false;
    seen.add(c);
    if (numbers[c]) {
      if (numbers[c] !== next) return false;
      next++;
    }
  }
  // 숫자를 모두 순서대로 지났고, 마지막 숫자 칸에서 끝나야 한다
  return next === lastNumber(numbers) + 1 && numbers[path[path.length - 1]] === next - 1;
}

/** 혼자 하는 한 판의 상태: 그린 길, 실행취소 기록, 시간, 힌트 */
export class Board {
  #history = [];

  constructor(puzzle, save) {
    this.puzzle = puzzle;
    this.n = puzzle.size;
    this.wset = wallSet(puzzle.walls);
    this.start = puzzle.numbers.indexOf(1);
    this.last = lastNumber(puzzle.numbers);
    this.path = save?.path?.slice() ?? [];
    this.elapsed = save?.elapsed ?? 0;
    this.hintsUsed = save?.hintsUsed ?? 0;
  }

  get hintsLeft() { return Math.max(0, HINTS - this.hintsUsed); }
  get canUndo() { return this.#history.length > 0; }
  get solved() { return isComplete(this.puzzle, this.path); }
  /** 채운 비율 (0~100) */
  get percent() { return Math.round((this.path.length / (this.n * this.n)) * 100); }
  get head() { return this.path[this.path.length - 1]; }
  /** 다음에 지나야 할 숫자 */
  get nextNumber() { return this.path.reduce((s, c) => s + (this.puzzle.numbers[c] ? 1 : 0), 0) + 1; }
  has(i) { return this.path.includes(i); }

  /** 실행취소 한 단위 시작 (한 번 끌기 = 한 번) */
  begin() { this.#history.push(this.path.slice()); }

  /** 머리에서 칸 i로 한 칸 갈 수 있는지 */
  canStep(i) {
    if (this.path.length === 0) return i === this.start;
    const h = this.head;
    if (this.has(i) || !isAdjacent(this.n, h, i) || blockedBy(this.wset, h, i)) return false;
    if (this.puzzle.numbers[h] === this.last) return false; // 마지막 숫자에서 끝
    const k = this.puzzle.numbers[i];
    return !k || k === this.nextNumber;
  }

  /**
   * 칸 i로 길을 이어 간다 (끌기 중 부름). 바뀌었으면 true
   * - 이미 지난 칸이면 그 칸까지로 되돌린다
   * - 머리와 붙은 칸이면 한 칸 간다. 같은 줄로 몇 칸 떨어져 있으면(빠르게 끌었을 때) 사이 칸을 차례로 간다
   */
  moveTo(i) {
    // 다 채웠으면 그대로 둔다 (마지막 숫자에서 손을 정확히 멈추지 않고 더 끌어도 길이 지워지지 않게)
    if (this.solved) return false;
    const at = this.path.indexOf(i);
    if (at >= 0) {
      if (at === this.path.length - 1) return false;
      this.path.length = at + 1;
      return true;
    }
    if (this.canStep(i)) { this.path.push(i); return true; }
    if (!this.path.length) return false;
    const n = this.n, h = this.head;
    const dr = Math.floor(i / n) - Math.floor(h / n), dc = (i % n) - (h % n);
    if (dr && dc) return false;
    const stepBy = dr ? Math.sign(dr) * n : Math.sign(dc);
    const before = this.path.length;
    for (let c = h + stepBy; ; c += stepBy) {
      if (!this.canStep(c)) { this.path.length = before; return false; }
      this.path.push(c);
      if (c === i) return true;
    }
  }

  /** 칸 i를 눌렀을 때 (끌기 시작): 지난 칸이면 거기까지로, 1번이면 처음부터, 아니면 이어 가기 */
  touch(i) {
    if (this.solved) return false;
    if (i === this.start) { const changed = this.path.length !== 1; this.path = [i]; return changed; }
    return this.moveTo(i);
  }

  clear() {
    if (!this.path.length) return;
    this.begin();
    this.path = [];
  }

  undo() {
    const last = this.#history.pop();
    if (last) this.path = last;
  }

  /** 힌트: 맞게 그린 데까지 남기고, 정답 길을 따라 다음 숫자까지 이어 준다. 이어 준 칸 수 (못 쓰면 0) */
  hint() {
    if (this.hintsLeft === 0 || this.solved) return 0;
    const sol = this.puzzle.solution;
    let ok = 0;
    while (ok < this.path.length && this.path[ok] === sol[ok]) ok++;
    this.begin();
    this.path = sol.slice(0, Math.max(ok, 1));
    const from = this.path.length;
    let k = from;
    while (k < sol.length) {
      this.path.push(sol[k]);
      if (this.puzzle.numbers[sol[k++]]) break;
    }
    this.hintsUsed++;
    return k - from;
  }

  toSave() {
    return { path: this.path.slice(), elapsed: this.elapsed, hintsUsed: this.hintsUsed };
  }
}
