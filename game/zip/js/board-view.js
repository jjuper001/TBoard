// 잇다 판 그리기와 끌기 입력 (혼자·같이 하기 공용)
// 판 = 칸 배경(지난 칸 색칠) + 그 위 SVG(길 → 벽 → 숫자 동그라미 순서로 겹침)

/** 판 HTML */
export function boardHTML(puzzle) {
  const n = puzzle.size;
  const walls = puzzle.walls.map(([a, b]) => {
    const r = Math.floor(a / n), c = a % n;
    // 가로로 붙은 칸(b = a + 1)이면 세로 벽, 세로로 붙은 칸이면 가로 벽
    return b === a + 1
      ? `<line x1="${c + 1}" y1="${r}" x2="${c + 1}" y2="${r + 1}"/>`
      : `<line x1="${c}" y1="${r + 1}" x2="${c + 1}" y2="${r + 1}"/>`;
  }).join('');
  const nums = puzzle.numbers.map((k, i) => (k
    ? `<g class="znum" data-k="${k}"><circle cx="${(i % n) + 0.5}" cy="${Math.floor(i / n) + 0.5}" r="0.3"/><text x="${(i % n) + 0.5}" y="${Math.floor(i / n) + 0.5}">${k}</text></g>`
    : '')).join('');
  return `<div class="zboard" style="--n:${n}" role="application" aria-label="잇다 판: 1번에서 끌어서 길을 그려요">
    <div class="zcells">${puzzle.numbers.map((_, i) => `<div class="zcell" data-i="${i}"></div>`).join('')}</div>
    <svg class="zsvg" viewBox="0 0 ${n} ${n}" aria-hidden="true">
      <polyline class="zpath" points=""/>
      <circle class="zdot" r="0.18" cx="-1" cy="-1"/>
      <g class="zwalls">${walls}</g>
      <g class="znums">${nums}</g>
    </svg>
  </div>`;
}

/** 길 그리기. path = 칸 번호 목록 */
export function paint(boardEl, puzzle, path, { color } = {}) {
  const n = puzzle.size;
  const pt = (i) => `${(i % n) + 0.5},${Math.floor(i / n) + 0.5}`;
  const line = boardEl.querySelector('.zpath');
  line.setAttribute('points', path.map(pt).join(' '));
  if (color) boardEl.style.setProperty('--zc', color);
  // 한 칸만 있을 때는 선이 안 보이므로 점으로
  const dot = boardEl.querySelector('.zdot');
  const [x, y] = path.length ? pt(path[path.length - 1]).split(',') : [-1, -1];
  dot.setAttribute('cx', x);
  dot.setAttribute('cy', y);
  const on = new Set(path);
  boardEl.querySelectorAll('.zcell').forEach((cell, i) => cell.classList.toggle('on', on.has(i)));
  // 지난 숫자는 진하게
  const passed = new Set(path.map((i) => puzzle.numbers[i]).filter(Boolean));
  boardEl.querySelectorAll('.znum').forEach((g) => g.classList.toggle('passed', passed.has(Number(g.dataset.k))));
}

/**
 * 끌기 입력
 *   down(i) → true면 끌기 시작 (이어 그리기), move(i): 끌며 지나간 칸, up(): 끌기 끝
 *   key(dir): 화살표 키 ('up'·'down'·'left'·'right'), back(): Backspace
 * 판을 끌어도 화면이 밀리지 않게 CSS에서 touch-action: none
 */
export function attachInput(boardEl, n, { down, move, up, key = () => {}, back = () => {} }) {
  let dragging = false;
  let last = -1;
  const cellAt = (e) => {
    const r = boardEl.getBoundingClientRect();
    const c = Math.floor(((e.clientX - r.left) / r.width) * n);
    const row = Math.floor(((e.clientY - r.top) / r.height) * n);
    return c >= 0 && c < n && row >= 0 && row < n ? row * n + c : -1;
  };
  boardEl.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    const i = cellAt(e);
    if (i < 0) return;
    e.preventDefault();
    dragging = down(i);
    last = i;
    if (dragging) try { boardEl.setPointerCapture(e.pointerId); } catch {}
  });
  boardEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const i = cellAt(e);
    if (i < 0 || i === last) return;
    last = i;
    move(i);
  });
  const end = () => { if (dragging) { dragging = false; up(); } };
  boardEl.addEventListener('pointerup', end);
  boardEl.addEventListener('pointercancel', end);
  boardEl.tabIndex = 0;
  boardEl.addEventListener('keydown', (e) => {
    const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
    if (dir) { key(dir); e.preventDefault(); }
    else if (e.key === 'Backspace') { back(); e.preventDefault(); }
  });
}

/** 화살표 방향으로 한 칸 옆 칸 (판 밖이면 -1) */
export function stepCell(n, from, dir) {
  const r = Math.floor(from / n), c = from % n;
  if (dir === 'up') return r > 0 ? from - n : -1;
  if (dir === 'down') return r < n - 1 ? from + n : -1;
  if (dir === 'left') return c > 0 ? from - 1 : -1;
  return c < n - 1 ? from + 1 : -1;
}
