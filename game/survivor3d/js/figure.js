// 도트 그림 한 장(32×32)을 입체로 세운다: 점 하나가 작은 상자 하나. 앞모습은 원래 그림 그대로, 가운데로 갈수록 두껍게. DOM·WebGL 없음
// 조각: 0 몸·머리 · 1 무기 든 손(그림의 왼쪽) · 2 반대 손·방패 · 3·4 다리 · 5 망토. 조각마다 따로 흔든다
import { HEROES } from '../../survivor/js/data.js?v=285da19';
export const PART = { body: 0, hand: 1, off: 2, legA: 3, legB: 4, cape: 5 };
export const PIVOT = [0, 21, 21, 11, 11, 21]; // 조각마다 흔들리는 축의 높이 (발바닥이 0)
const HIP = 21; const SIDE = [10, 22]; const MAX = 4.6;
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
/** 뒤에서 본 머리 색과 망토 색 (make-atlas.py의 차림에 맞춘 것. 망토가 없으면 null) */
export const BACK = {
  leon: ['#9a4a1a', '#a80c0c'], iris: ['#6a1fb0', null], kain: ['#5e5e5e', '#808080'], bron: ['#d9a01e', null], morga: ['#ecebe6', '#2a2a2a'], elio: ['#6e2c12', null], igni: ['#e2481a', '#94900a'], sera: ['#f0d21e', '#dadada'],
  toxi: ['#2b7d4c', '#2c6a24'], volt: ['#2b66cc', '#0c0c9c'], yuki: ['#26262e', '#0a9a9a'], silvi: ['#e6d61e', '#2c6a24'], gareth: ['#9c9ca4', '#0c0c9c'], toram: ['#7a3212', null], rina: ['#e23c1a', '#a80c0c'], aldo: ['#8c8c94', '#94900a'],
  zephy: ['#3c3c3c', '#2a2a2a'], miko: ['#b27a1a', null], loka: ['#c41c1c', '#94089a'], nari: ['#c8921e', '#94900a'], orion: ['#303030', '#0c0c9c'], selene: ['#e9e2dc', '#808080'], frey: ['#1f6a9c', '#dadada'], ember: ['#7a1414', '#a80c0c'],
};
const bright = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
/** 망토의 점인가: 색의 비율이 망토 색과 같은 것. 무채색 망토는 옷과 헷갈려 앞에서는 그대로 둔다 */
const isCloak = (c, k) => { const hi = Math.max(...k); if (hi - Math.min(...k) < 0.2) return false; const m = Math.max(...c); if (m < 0.1) return false; return c.every((v, i) => Math.abs(v / m - k[i] / hi) < 0.16); };

/** pixels = 그림의 점(RGBA) → { data 숫자 10개씩(자리 3·색 3·면의 방향 3·조각), count 점 수 } */
export function build(pixels, id) {
  const [hair, cloak] = (BACK[id] ?? ['#6a5040', null]).map((s) => s && hex(s)); const N = 32; const idx = (x, y) => y * N + x; const at = (x, y) => x >= 0 && y >= 0 && x < N && y < N && pixels[idx(x, y) * 4 + 3] > 127; const col = (x, y) => [0, 1, 2].map((k) => pixels[idx(x, y) * 4 + k] / 255);
  /** 망토의 검은 테두리: 둘레에 망토 점은 있고 몸의 점은 없다 */
  const cloakEdge = (x, y) => { if (!cloak || y < 15 || bright(col(x, y)) >= 0.09) return false; let near = 0; for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) if (at(x + i, y + j)) { const c = col(x + i, y + j); if (isCloak(c, cloak)) near++; else if (bright(c) >= 0.09 && Math.abs(i) + Math.abs(j) < 2) return false; } return near > 0; };
  // 무기·방패: 몸 바깥의 세로줄에서 손 높이와 이어진 점들 (모자챙은 빼려고 이어진 것만)
  const part = new Int8Array(N * N).fill(-1); for (const [p, inside] of [[1, (x) => x < SIDE[0]], [2, (x) => x >= SIDE[1]]]) { const todo = []; for (let y = 10; y < HIP + 3; y++) for (let x = 0; x < N; x++) if (inside(x) && at(x, y)) todo.push([x, y]); while (todo.length) { const [x, y] = todo.pop(); if (!inside(x) || !at(x, y) || part[idx(x, y)] >= 0) continue; if (cloak && y > 17 && (isCloak(col(x, y), cloak) || (x > 7 && x < 24 && cloakEdge(x, y)))) continue; part[idx(x, y)] = p; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) todo.push([x + i, y + j]); } }
  const cape = new Uint8Array(N * N); let L = N; let R = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (at(x, y) && part[idx(x, y)] < 0) { if (cloak && y > 14 && (isCloak(col(x, y), cloak) || cloakEdge(x, y))) { cape[idx(x, y)] = 1; continue; } part[idx(x, y)] = y < HIP ? 0 : x < 16 ? 3 : 4; if (y > 22) { L = Math.min(L, x); R = Math.max(R, x); } }
  // 두께: 테두리에서 멀수록 두껍다. 무기와 방패는 얇게
  const depth = new Float32Array(N * N); const solid = (x, y) => at(x, y) && !cape[idx(x, y)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (!solid(x, y)) continue; let d = 6; for (let i = -6; i < 7; i++) for (let j = -6; j < 7; j++) if (!solid(x + i, y + j)) d = Math.min(d, Math.hypot(i, j)); const p = part[idx(x, y)]; depth[idx(x, y)] = Math.round((p === 1 || p === 2 ? Math.min(1.5, 0.4 + d * 0.4) : Math.min(MAX, 0.2 + d * 1.15)) * 2) / 2; }
  const out = []; const quad = (a, b, c, d, color, n, p) => { for (const v of [a, b, c, a, c, d]) out.push(...v, ...color, ...n, p); };
  const X = (x) => 16 - x; const Y = (y) => 32 - y; // 그림의 왼쪽 = 캐릭터의 오른손 쪽
  const top = []; for (let x = 0; x < N; x++) for (let y = 0; y < 12; y++) if (part[idx(x, y)] === 0) { top[x] = y; break; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!solid(x, y)) continue; const t = depth[idx(x, y)]; const c = col(x, y); const p = part[idx(x, y)]; const x0 = X(x + 1); const x1 = X(x); const y0 = Y(y + 1); const y1 = Y(y); let side = c; if (bright(c) < 0.09) { let best = 9; for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) { const q = solid(x + i, y + j) && part[idx(x + i, y + j)] === p && col(x + i, y + j); const d = Math.hypot(i, j); if (q && bright(q) >= 0.09 && d < best) { best = d; side = q.map((v) => v * 0.5); } } } let back = side; // 검은 테두리는 앞에서만 검게, 옆과 뒤는 안쪽 색을 어둡게
    if (p === 0 && y < 12 && y > (top[x] ?? 0) + 1 && depth[idx(x, y)] > 1.5 && y > 4) { const k = 0.86 + ((x * 7 + y * 3) % 5) * 0.06; back = hair.map((v) => Math.min(1, v * k)); } // 뒤통수
    quad([x0, y0, t], [x1, y0, t], [x1, y1, t], [x0, y1, t], c, [0, 0, 1], p); quad([x1, y0, -t], [x0, y0, -t], [x0, y1, -t], [x1, y1, -t], back, [0, 0, -1], p);
    for (const [dx, dy, a, b, n] of [[-1, 0, [x1, y0], [x1, y1], [1, 0, 0]], [1, 0, [x0, y1], [x0, y0], [-1, 0, 0]], [0, -1, [x1, y1], [x0, y1], [0, 1, 0]], [0, 1, [x0, y0], [x1, y0], [0, -1, 0]]]) { const u = solid(x + dx, y + dy) && part[idx(x + dx, y + dy)] === p ? depth[idx(x + dx, y + dy)] : 0; if (u >= t) continue; quad([...a, t], [...a, u], [...b, u], [...b, t], side, n, p); quad([...a, -u], [...a, -t], [...b, -t], [...b, -u], back, n, p); }
  }
  if (cloak) { // 망토: 어깨에서 아래로 넓어지는 한 장. 세로 주름
    const mid = (L + R + 1) / 2; const wide = Math.max(6, (R - L + 1) / 2 + 1); const zAt = (y) => -3.4 - (y - 11) * 0.09 - Math.max(0, y - 25) * 0.12; const wAt = (y) => Math.round(3.4 + (wide - 3.4) * Math.sqrt(Math.min(1, (y - 11) / 15)));
    for (let y = 11; y < 31; y++) { const w = wAt(y); for (let i = -w; i < w; i++) { if (y === 30 && i % 3 === 0) continue; const x = mid + i; const edge = i === -w || i === w - 1 || y > 29; const fold = [1, 0.84, 0.66, 0.88][((i % 4) + 4) % 4] * (1.08 - (y - 11) * 0.012) * (edge ? 0.42 : 1); const c = cloak.map((v) => Math.min(1, v * fold)); const x0 = X(x + 1); const x1 = X(x); const y0 = Y(y + 1); const y1 = Y(y); const a = zAt(y + 1); const b = zAt(y); // 뒤·앞·양옆
      quad([x1, y0, a - 0.7], [x0, y0, a - 0.7], [x0, y1, b - 0.7], [x1, y1, b - 0.7], c, [0, 0, -1], 5); quad([x0, y0, a], [x1, y0, a], [x1, y1, b], [x0, y1, b], c.map((v) => v * 0.7), [0, 0, 1], 5); if (i === -w) quad([x1, y0, a], [x1, y0, a - 0.7], [x1, y1, b - 0.7], [x1, y1, b], c, [1, 0, 0], 5); if (i === w - 1) quad([x0, y0, a - 0.7], [x0, y0, a], [x0, y1, b], [x0, y1, b - 0.7], c, [-1, 0, 0], 5); } }
  }
  return { data: new Float32Array(out), count: out.length / 10, hand: handOf(part, at) };
}
/** 무기를 쥔 자리: 몸에 가장 가까운 손의 점 (일인칭에서 화면에 놓을 때) */
function handOf(part, at) { let n = 0; let s = 0; for (let y = 13; y < 21; y++) for (let x = 5; x < 10; x++) if (at(x, y) && part[y * 32 + x] === 1) { n++; s += y; } return [8, 32 - (n ? s / n : 17)]; }
/** 조각마다 흔드는 각도(+면 위쪽 끝이 앞으로). walk = 걸음, amp = 걷는 정도, hit = 휘두르는 정도 0~1 */
export function swings(id, { walk = 0, amp = 0, hit = 0, time = 0 } = {}) {
  const long = HEROES[id]?.cls === 'mage'; const s = Math.sin(walk) * amp; const breath = Math.sin(time * 2.4) * 0.02;
  return [amp * 0.05, hit * 1.7 + s * 0.22 + breath, -s * 0.22 - breath, s * (long ? 0.22 : 0.62), -s * (long ? 0.22 : 0.62), 0.03 + amp * 0.2 + Math.sin(walk * 2) * amp * 0.07 + breath];
}
