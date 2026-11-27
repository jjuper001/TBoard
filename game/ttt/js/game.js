// 틱택토 게임 로직. DOM을 쓰지 않으므로 테스트에서도 import 할 수 있다.
// 보드는 길이 size×size 배열: 'X' | 'O' | null (왼쪽 위부터 행 순서)
// size: 판 크기(3~6), win: 몇 개를 이으면 이기는지(3~size)

export const SIZES = [3, 4, 5, 6];
export const DEFAULT_WIN = { 3: 3, 4: 4, 5: 4, 6: 4 }; // 판 크기를 바꿀 때 처음 고르는 값

export function emptyBoard(size = 3) {
  return Array(size * size).fill(null);
}

export function other(player) {
  return player === 'X' ? 'O' : 'X';
}

const sizeOf = (board) => Math.round(Math.sqrt(board.length));

// 이길 수 있는 줄(칸 번호 win개) 전부: 가로, 세로, 두 대각선 방향
const lineCache = new Map();
export function lines(size, win) {
  const key = `${size}-${win}`;
  if (!lineCache.has(key)) {
    const list = [];
    const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        for (const [dr, dc] of dirs) {
          const er = r + dr * (win - 1), ec = c + dc * (win - 1);
          if (er < 0 || er >= size || ec < 0 || ec >= size) continue;
          list.push(Array.from({ length: win }, (_, k) => (r + dr * k) * size + (c + dc * k)));
        }
      }
    }
    const through = Array.from({ length: size * size }, () => []);
    for (const line of list) for (const i of line) through[i].push(line);
    lineCache.set(key, { list, through });
  }
  return lineCache.get(key);
}

/** 3×3 판의 줄 8개 (예전 코드 호환) */
export const LINES = lines(3, 3).list;

// 결과: { p: 'X'|'O', line: [...] } 승리, { p: 'D' } 무승부, null 진행 중
export function winner(board, win = 3) {
  for (const line of lines(sizeOf(board), win).list) {
    const p = board[line[0]];
    if (p && line.every((i) => board[i] === p)) return { p, line };
  }
  return board.every(Boolean) ? { p: 'D' } : null;
}

// 방금 둔 칸 i를 지나는 줄만 확인 (탐색용으로 빠르게)
function wonAt(board, i, through) {
  const p = board[i];
  return through[i].some((line) => line.every((j) => board[j] === p));
}

const WIN_SCORE = 1e9;

/**
 * me 차례에서 둘 칸 번호를 돌려준다.
 * - 3×3: 끝까지 계산하므로 지지 않는다
 * - 더 큰 판: 몇 수 앞까지만 내다보고(알파-베타 탐색) 줄의 형세를 점수로 매긴다.
 *   이기는 수와 막아야 하는 수는 찾지만 완벽하지는 않다.
 * nodeLimit: 계산량 한도 (깊이를 하나씩 늘리다가 한도를 넘으면 멈춤). 기본값은 한 수에 1초 안쪽이 되게 판 크기별로 정함
 */
const NODE_LIMIT = { 3: 150000, 4: 100000, 5: 50000, 6: 30000 };
export function bestMove(board, me, win = 3, nodeLimit) {
  const size = sizeOf(board);
  nodeLimit ??= NODE_LIMIT[size] ?? 30000;
  const { list, through } = lines(size, win);
  const b = board.slice();
  const empties = b.filter((v) => !v).length;
  if (empties === 0) return -1;
  if (empties === b.length) return centerCell(size);

  const weight = [0, 1, 8, 64, 512, 4096, 32768];
  // turn 입장에서 본 형세 점수: 한쪽 돌만 있는 줄은 그쪽에 유리
  function evaluate(turn) {
    let score = 0;
    for (const line of list) {
      let t = 0, o = 0;
      for (const i of line) {
        if (b[i] === turn) t++;
        else if (b[i]) o++;
      }
      if (o === 0) score += weight[t];
      else if (t === 0) score -= weight[o] * 1.5; // 상대 차례가 다음이라 상대 줄이 더 위험
    }
    return score;
  }

  // 둘 만한 칸: 이미 놓인 돌 근처(2칸 안)의 빈칸. 칸이 지나는 줄의 가치로 정렬
  function candidates() {
    const near = new Set();
    for (let i = 0; i < b.length; i++) {
      if (!b[i]) continue;
      const r = Math.floor(i / size), c = i % size;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const rr = r + dr, cc = c + dc;
          if (rr >= 0 && rr < size && cc >= 0 && cc < size && !b[rr * size + cc]) near.add(rr * size + cc);
        }
      }
    }
    const value = (i) => {
      let v = 0;
      for (const line of through[i]) {
        let x = 0, y = 0;
        for (const j of line) { if (b[j] === 'X') x++; else if (b[j] === 'O') y++; }
        if (x === 0 || y === 0) v += 1 + weight[x] + weight[y];
      }
      return v;
    };
    return [...near].map((i) => [i, value(i)]).sort((p, q) => q[1] - p[1]).map((p) => p[0]);
  }

  let nodes = 0;
  let stop = false;
  // 네가맥스: turn 입장에서 가장 좋은 점수
  function search(turn, depth, alpha, beta, left) {
    if (++nodes > nodeLimit) { stop = true; return 0; }
    if (left === 0) return 0; // 판이 꽉 참: 무승부
    if (depth === 0) return evaluate(turn);
    let best = -Infinity;
    for (const i of candidates()) {
      b[i] = turn;
      const s = wonAt(b, i, through) ? WIN_SCORE + depth : -search(other(turn), depth - 1, -beta, -alpha, left - 1);
      b[i] = null;
      if (stop) return 0;
      if (s > best) best = s;
      if (s > alpha) alpha = s;
      if (alpha >= beta) break;
    }
    return best;
  }

  const moves = candidates();
  // 바로 이기는 수, 바로 막아야 하는 수는 탐색 없이 처리
  for (const p of [me, other(me)]) {
    for (const i of moves) {
      b[i] = p;
      const won = wonAt(b, i, through);
      b[i] = null;
      if (won) return i;
    }
  }

  // 깊이를 1부터 늘려 가며 탐색. 한도를 넘으면 마지막으로 끝까지 계산한 깊이의 결과를 쓴다
  let choice = moves[0];
  for (let depth = 1; depth <= empties; depth++) {
    let best = -Infinity, bestMove = moves[0];
    for (const i of moves) {
      b[i] = me;
      const s = -search(other(me), depth - 1, -Infinity, -best, empties - 1);
      b[i] = null;
      if (stop) break;
      if (s > best) { best = s; bestMove = i; }
    }
    if (stop) break;
    choice = bestMove;
    // 이기는 길을 찾았으면 더 볼 필요 없음
    if (best >= WIN_SCORE) break;
  }
  return choice;
}

/** 판 가운데 칸 (짝수 판이면 가운데 4칸 중 왼쪽 위) */
export function centerCell(size) {
  const m = Math.floor((size - 1) / 2);
  return m * size + m;
}
