// 상자를 쌓아 만든 입체: 나무 상자·보물 상자·번개. 캐릭터는 figure.js. DOM·WebGL 없음
const FACES = [[0, 1, 1], [0, 1, -1], [1, 1, 1], [1, 1, -1], [2, 1, 1], [2, 1, -1]].map(([axis, , s]) => { const n = [0, 0, 0]; n[axis] = s; const u = (axis + 1) % 3; const v = (axis + 2) % 3; const at = (a, b) => { const q = [0, 0, 0]; q[axis] = s; q[u] = a; q[v] = b; return q; }; return { n, q: [at(-1, -1), at(1, -1), at(1, 1), at(-1, -1), at(1, 1), at(-1, 1)] }; });

/** 상자들을 모으는 곳. 자리마다 숫자 10개(자리 3·색 3·면의 방향 3·스스로 빛남) */
export class Boxes {
  constructor() { this.list = []; }
  /** at = [오른쪽, 위, 앞] 축 셋과 원점 o. c = 가운데, h = 크기의 절반, swing = 위쪽 끝(pivot)을 축으로 앞뒤로 흔드는 각도 */
  add({ o, x, y, z }, c, h, color, { swing = 0, pivot = 0, glow = 0 } = {}) {
    const cs = Math.cos(swing); const sn = Math.sin(swing); const turn = ([a, b, d]) => [a, b * cs - d * sn, b * sn + d * cs];
    const out = (p) => [0, 1, 2].map((i) => o[i] + x[i] * p[0] + y[i] * p[1] + z[i] * p[2]);
    for (const f of FACES) { const n = turn(f.n); const N = [0, 1, 2].map((i) => x[i] * n[0] + y[i] * n[1] + z[i] * n[2]); for (const q of f.q) { const r = turn([c[0] + q[0] * h[0], c[1] + q[1] * h[1] - pivot, c[2] + q[2] * h[2]]); r[1] += pivot; this.list.push(...out(r), ...color, ...N, glow); } }
  }
}
export const frame = (o, yaw, size = 1) => ({ o, x: [Math.cos(yaw) * size, 0, Math.sin(yaw) * size], y: [0, size, 0], z: [Math.sin(yaw) * size, 0, -Math.cos(yaw) * size] });
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
const GOLD = hex('#ffcb52');

export function crate(b, o, turn = 0) { const f = frame(o, turn); b.add(f, [0, 12, 0], [12, 12, 12], hex('#b9803f')); for (const x of [-11.6, 11.6]) for (const z of [-11.6, 11.6]) b.add(f, [x, 12, z], [1.8, 12.6, 1.8], hex('#7a4c24')); for (const y of [1.4, 22.8]) b.add(f, [0, y, 0], [12.7, 1.7, 12.7], hex('#8f5c2c')); }
export function chest(b, o, turn, boss) { const f = frame(o, turn, boss ? 1.6 : 1); b.add(f, [0, 6, 0], [11, 6, 8], hex(boss ? '#7a2f8a' : '#9a5b22')); b.add(f, [0, 14, 0], [11.4, 3, 8.4], hex(boss ? '#a04ab8' : '#b8722e')); for (const x of [-8, 8]) b.add(f, [x, 9, 0], [1.4, 8.4, 8.8], GOLD, { glow: 0.3 }); b.add(f, [0, 10.6, 0], [11.8, 1, 8.8], GOLD, { glow: 0.3 }); b.add(f, [0, 10, 8.6], [2.2, 2.6, 0.8], GOLD, { glow: 0.6 }); }
/** 두 점을 잇는 빛나는 막대 (번개·광선) */
export function ray(b, p, q, r, color) { const d = q.map((v, i) => v - p[i]); const len = Math.hypot(...d) || 1; const y = d.map((v) => v / len); const t = Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const cr = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]]; let x = cr(t, y); const l = Math.hypot(...x); x = x.map((v) => v / l); b.add({ o: p.map((v, i) => v + d[i] / 2), x, y, z: cr(x, y) }, [0, 0, 0], [r, len / 2, r], color, { glow: 1 }); }
