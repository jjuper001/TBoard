// 몬스터를 입체로: 그림의 점마다 상자를 세워 두께만 준다. 앞은 원래 그림과 점마다 같은 색, 뒤는 둘레의 흔한 색. DOM·WebGL 없음
// 보스와 가까이 온 것만 입체로 그리고 나머지는 지금처럼 그림 한 장 (사용자 결정 2026-12-28 "보스와 가까운 것만")
export const NEAR = { far: 190, full: 115, most: 14, busy: 6, turn: 0.75 }; // far 안에 들어오면 입체, full보다 가까우면 끝까지 돈다. most·busy = 한꺼번에 입체로 그리는 수(느린 기기는 busy)
const WINGS = new Set(['bat', 'firebat']); // 날개가 뒤로 젖혀지는 것
const bright = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
const mul = (c, k) => c.map((v) => Math.min(1, v * k));

/** pixels = 그림의 점(RGBA) W×H → { data 숫자 10개씩(자리 3·색 3·면의 방향 3·조각 0), count }. 가운데가 0, 보는 쪽이 +z, 그림의 왼쪽이 +x */
export function relief(pixels, W, H, id = '') {
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && pixels[(y * W + x) * 4 + 3] > 127; const col = (x, y) => [0, 1, 2].map((k) => pixels[(y * W + x) * 4 + k] / 255);
  const wing = WINGS.has(id); const sweep = (x) => (wing ? -Math.max(0, Math.abs(x - W / 2) - 4) * 0.5 : 0); const depth = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(x, y)) { let d = 6; for (let i = -5; i < 6; i++) for (let j = -5; j < 6; j++) if (!at(x + i, y + j)) d = Math.min(d, Math.hypot(i, j)); const t = Math.min(5, 0.5 + (d - 1) * 1.15); depth[y * W + x] = Math.round((wing && Math.abs(x + 0.5 - W / 2) > 5 ? Math.min(t, 1) : t) * 2) / 2; }
  /** 둘레에서 가장 흔한 색 (눈이나 무늬처럼 드문 색은 뒤에 안 나오게) */
  const usual = (x, y) => { const l = []; for (let i = -4; i < 5; i += 2) for (let j = -4; j < 5; j += 2) if (at(x + i, y + j)) { const c = col(x + i, y + j); if (bright(c) > 0.12) l.push(c); } let best = 1e9; let m = col(x, y); for (const a of l) { let s = 0; for (const c of l) s += Math.abs(a[0] - c[0]) + Math.abs(a[1] - c[1]) + Math.abs(a[2] - c[2]); if (s < best) { best = s; m = a; } } return m; };
  const out = []; const quad = (a, b, c, d, color, n) => { for (const v of [a, b, c, a, c, d]) out.push(...v, ...color, ...n, 0); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!at(x, y)) continue; const t = depth[y * W + x]; const c = col(x, y); const k = usual(x, y); const side = bright(c) < 0.1 ? mul(k, 0.45) : mul(c, 0.85); const back = mul(k, 0.8); const x0 = W / 2 - x - 1; const x1 = W / 2 - x; const y0 = H / 2 - y - 1; const y1 = H / 2 - y; const l = sweep(x + 1); const r = sweep(x);
    quad([x0, y0, t + l], [x1, y0, t + r], [x1, y1, t + r], [x0, y1, t + l], c, [0, 0, 1]); quad([x1, y0, r - t], [x0, y0, l - t], [x0, y1, l - t], [x1, y1, r - t], back, [0, 0, -1]);
    for (const [dx, dy, p, q, zp, zq, n] of [[-1, 0, [x1, y0], [x1, y1], r, r, [1, 0, 0]], [1, 0, [x0, y1], [x0, y0], l, l, [-1, 0, 0]], [0, -1, [x1, y1], [x0, y1], r, l, [0, 1, 0]], [0, 1, [x0, y0], [x1, y0], l, r, [0, -1, 0]]]) { const u = at(x + dx, y + dy) ? depth[(y + dy) * W + x + dx] : 0; if (u >= t) continue; quad([...p, zp + t], [...p, zp + u], [...q, zq + u], [...q, zq + t], side, n); quad([...p, zp - u], [...p, zp - t], [...q, zq - t], [...q, zq - u], back, n); }
  }
  return { data: new Float32Array(out), count: out.length / 10 };
}

/** 입체로 그릴 것들: 보스는 언제나, 나머지는 가까운 것부터 → Map(번호 → 얼마나 돌아설지 0~1) */
export function nearest(enemies, p, busy = false) {
  const out = new Map(); const near = [];
  for (const e of enemies) { if (e.boss) { out.set(e.id, 0.8); continue; } const d = Math.hypot(e.x - p.x, e.y - p.y) - (e.r ?? 0); if (d < NEAR.far) near.push([d, e.id]); }
  near.sort((a, b) => a[0] - b[0]); for (const [d, id] of near.slice(0, busy ? NEAR.busy : NEAR.most)) out.set(id, Math.min(1, (NEAR.far - d) / (NEAR.far - NEAR.full))); return out;
}
/** 카메라에서 볼 때 나를 바라보도록 돌아서는 각도. 옆까지는 돌지 않는다(옆은 얇다). right·dir = 카메라의 오른쪽과 앞 */
export function facing(e, p, right, dir, amount) { const x = p.x - e.x; const y = p.y - e.y; const l = Math.hypot(x, y) || 1; const f = Math.hypot(dir[0], dir[2]) || 1; const side = (x * right[0] + y * right[2]) / l; const away = (x * dir[0] + y * dir[2]) / (l * f); return NEAR.turn * amount * side * (away > 0 ? 1 - away * 0.5 : 1); }
/** 그림 한 장이 놓이는 틀(카메라를 봄)에서 turn만큼 돌리고, roll만큼 기울이고, 뒤집고(flip), 키를 늘린(tall) 틀 */
export function pose(o, cam, { turn = 0, roll = 0, flip = false, scale = 1, tall = 1, deep = 1 }) {
  const { right, upv, dir } = cam; const c = Math.cos(turn); const s = Math.sin(turn); const cr = Math.cos(roll); const sr = Math.sin(roll);
  const z = right.map((v, i) => v * s - dir[i] * c); const x = right.map((v, i) => -(v * c + dir[i] * s)); // 그림의 왼쪽이 +x라서 화면 오른쪽의 반대
  const X = x.map((v, i) => v * cr - upv[i] * sr); const Y = upv.map((v, i) => v * cr + x[i] * sr); return { o, x: X.map((v) => v * scale * (flip ? -1 : 1)), y: Y.map((v) => v * scale * tall), z: z.map((v) => v * scale * deep) };
}
