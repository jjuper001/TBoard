// 틱택토 게임 로직. DOM을 쓰지 않으므로 테스트에서도 import 할 수 있다.
// 보드는 길이 9인 배열: 'X' | 'O' | null (왼쪽 위부터 0~8)

export const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // 가로
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // 세로
  [0, 4, 8], [2, 4, 6],            // 대각선
];

export function emptyBoard() {
  return Array(9).fill(null);
}

export function other(player) {
  return player === 'X' ? 'O' : 'X';
}

// 결과: { p: 'X'|'O', line: [...] } 승리, { p: 'D' } 무승부, null 진행 중
export function winner(board) {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { p: board[a], line };
    }
  }
  return board.every(Boolean) ? { p: 'D' } : null;
}

// 미니맥스: me 차례에서 가장 좋은 칸 번호를 돌려준다 (지지 않는 수)
export function bestMove(board, me) {
  const b = board.slice();
  function score(turn, depth) {
    const w = winner(b);
    if (w) return w.p === me ? 10 - depth : w.p === 'D' ? 0 : depth - 10;
    let best = turn === me ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = turn;
      const s = score(other(turn), depth + 1);
      b[i] = null;
      best = turn === me ? Math.max(best, s) : Math.min(best, s);
    }
    return best;
  }
  let move = -1, top = -Infinity;
  for (let i = 0; i < 9; i++) {
    if (b[i]) continue;
    b[i] = me;
    const s = score(other(me), 1);
    b[i] = null;
    if (s > top) { top = s; move = i; }
  }
  return move;
}
