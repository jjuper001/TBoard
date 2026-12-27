// 길 찾기: 걷는 몬스터가 벽·나무·동상에 막히면 돌아온다 (사용자 요청 2026-12-27). DOM 없음
// 사람마다 둘레를 작은 칸으로 나눠 "여기서 그 사람까지 가는 길"을 한 번에 구해 두고, 막힌 몬스터들이 같이 쓴다. 앞이 트여 있으면 곧장 간다
const CELL = 24; const HALF = 28; const N = HALF * 2 + 1; // 사람에게서 672까지
const BODY = 11;    // 몬스터 몸 (기물에 막히는 크기, game.js의 min(12, r)과 비슷하게)
const FRESH = 0.3;  // 길을 다시 구하는 간격(초)
const LOOK = 0.25;  // 몬스터가 앞을 다시 살피는 간격(초)
const AHEAD = 80;   // 이만큼 앞이 막혔으면 돌아간다
const STEPS = [[1, 0, 5], [-1, 0, 5], [0, 1, 5], [0, -1, 5], [1, 1, 7], [1, -1, 7], [-1, 1, 7], [-1, -1, 7]];
const FAR = 1e9;

/** (ax, ay)에서 (bx, by)까지 곧장 갈 수 있는가. pad = 몸 */
export function clear(props, map, ax, ay, bx, by, pad = BODY) {
  const dx = bx - ax; const dy = by - ay; const q = dx * dx + dy * dy || 1; let open = true;
  props.each(map, Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), (o) => {
    if (o.kind === 'spring') return true; const t = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.y - ay) * dy) / q));
    if ((ax + dx * t - o.x) ** 2 + (ay + dy * t - o.y) ** 2 < (o.r + pad) ** 2) { open = false; return false; } return true;
  });
  return open;
}

/** 한 사람 둘레의 길. cost = 그 사람까지의 거리(칸 하나 5) */
function field(props, map, p, old) {
  const f = old ?? { cost: new Int32Array(N * N), wall: new Uint8Array(N * N) }; const { cost, wall } = f; cost.fill(FAR); wall.fill(0);
  const cx = Math.floor(p.x / CELL) - HALF; const cy = Math.floor(p.y / CELL) - HALF; Object.assign(f, { cx, cy });
  const mid = (i, j) => [(cx + i + 0.5) * CELL, (cy + j + 0.5) * CELL];
  props.each(map, cx * CELL, cy * CELL, (cx + N) * CELL, (cy + N) * CELL, (o) => {
    if (o.kind === 'spring') return; const r = o.r + BODY; const i0 = Math.max(0, Math.floor((o.x - r) / CELL) - cx); const i1 = Math.min(N - 1, Math.floor((o.x + r) / CELL) - cx); const j0 = Math.max(0, Math.floor((o.y - r) / CELL) - cy); const j1 = Math.min(N - 1, Math.floor((o.y + r) / CELL) - cy);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const [x, y] = mid(i, j); if ((x - o.x) ** 2 + (y - o.y) ** 2 < r * r) wall[j * N + i] = 1; }
  });
  const queue = Array.from({ length: 64 }, () => []); let left = 0; const add = (k, c) => { cost[k] = c; queue[c % 64].push(k); left++; };
  for (let i = HALF - 2; i <= HALF + 2; i++) for (let j = HALF - 2; j <= HALF + 2; j++) { const [x, y] = mid(i, j); if (!wall[j * N + i] && clear(props, map, p.x, p.y, x, y, 0)) add(j * N + i, Math.round((Math.hypot(x - p.x, y - p.y) / CELL) * 5)); } // 벽에 붙어 서 있어도 벽 건너편에서 시작하지 않게
  for (let c = 0; left > 0; c++) {
    const list = queue[c % 64]; for (let n = 0; n < list.length; n++) {
      left--; const k = list[n]; if (cost[k] !== c) continue; const i = k % N; const j = (k - i) / N;
      for (const [dx, dy, d] of STEPS) {
        const a = i + dx; const b = j + dy; if (a < 0 || b < 0 || a >= N || b >= N) continue; const to = b * N + a;
        if (wall[to] || cost[to] <= c + d || (d === 7 && (wall[j * N + a] || wall[b * N + i]))) continue; add(to, c + d); // 모서리는 가로지르지 않는다
      }
    }
    list.length = 0;
  }
  return f;
}

/** 이 자리에서 다음에 갈 칸의 가운데. 길이 없거나 너무 멀면 null */
function next(f, x, y) {
  const i = Math.floor(x / CELL) - f.cx; const j = Math.floor(y / CELL) - f.cy; if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) return null;
  const here = j * N + i; let best = f.wall[here] ? FAR : f.cost[here]; let to = null;
  for (const [dx, dy, d] of STEPS) { const k = (j + dy) * N + i + dx; if (f.wall[k] || f.cost[k] >= FAR || (d === 7 && !f.wall[here] && (f.wall[j * N + i + dx] || f.wall[(j + dy) * N + i]))) continue; if (f.cost[k] < best) { best = f.cost[k]; to = [i + dx, j + dy]; } }
  return to && { x: (f.cx + to[0] + 0.5) * CELL, y: (f.cy + to[1] + 0.5) * CELL };
}

/** 몬스터 e가 사람 p에게 가려면 지금 어느 쪽으로 걸을까. 앞이 트여 있으면 null(곧장) */
export function detour(w, e, p, dt) {
  const d = Math.hypot(p.x - e.x, p.y - e.y) || 1;
  e.look = (e.look ?? (e.id % 8) * (LOOK / 8)) - dt;
  if (e.look <= 0) { e.look = LOOK; const s = Math.min(1, AHEAD / d); e.stuck = !clear(w.props, w.map, e.x, e.y, e.x + (p.x - e.x) * s, e.y + (p.y - e.y) * s, 8); }
  if (!e.stuck) return null;
  p.way ??= { at: -9, f: null }; if (w.t - p.way.at >= FRESH || p.way.map !== w.map) { p.way.at = w.t; p.way.map = w.map; p.way.f = field(w.props, w.map, p, p.way.f); }
  const to = next(p.way.f, e.x, e.y); if (!to) return null;
  const l = Math.hypot(to.x - e.x, to.y - e.y) || 1; return { x: (to.x - e.x) / l, y: (to.y - e.y) / l };
}
