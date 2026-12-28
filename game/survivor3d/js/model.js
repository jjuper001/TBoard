// 상자를 쌓아 만든 입체: 캐릭터·손에 든 무기·상자·번개. 색은 원래 캐릭터 그림에서 뽑는다. DOM·WebGL 없음
import { HEROES, WEAPONS } from '../../survivor/js/data.js?v=9320e38';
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
const dark = (c, k) => c.map((v) => v * k);
const SKIN = hex('#f0c08e'); const STEEL = hex('#dfe6f2'); const WOOD = hex('#8a5a2e'); const GOLD = hex('#ffcb52'); const INK = hex('#241a38');

/** 그림의 네모 안에서 가장 많이 쓴 색. pixels = 그림 한 장의 점(RGBA, 32×32) */
export function mainColor(pixels, x0, y0, x1, y1, vivid = 0) {
  const bins = new Map(); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * 32 + x) * 4; if (pixels[i + 3] < 128) continue; const c = [pixels[i], pixels[i + 1], pixels[i + 2]]; const hi = Math.max(...c); if (hi < 50) continue; const key = c.map((v) => v >> 5).join(); const b = bins.get(key) ?? { n: 0, s: [0, 0, 0] }; b.n += 1 + vivid * ((hi - Math.min(...c)) / 60); c.forEach((v, k) => { b.s[k] += v; }); b.k = (b.k ?? 0) + 1; bins.set(key, b); }
  const best = [...bins.values()].sort((a, b) => b.n - a.n)[0]; return best ? best.s.map((v) => v / best.k / 255) : [0.5, 0.45, 0.6];
}
export const lookOf = (pixels) => ({ hair: mainColor(pixels, 11, 1, 21, 6, 1), body: mainColor(pixels, 11, 12, 21, 20, 1), legs: mainColor(pixels, 11, 23, 21, 30), cape: mainColor(pixels, 5, 11, 27, 26, 3) });

/** 손에 든 것. 처음 무기의 모양을 따른다 */
function weapon(b, f, at, id, swing) {
  const put = (c, h, col, glow = 0) => b.add(f, [at[0] + c[0], at[1] + c[1], at[2] + c[2]], h, col, { swing, pivot: at[1], glow }); const cls = WEAPONS[id]?.cls;
  if (id === 'axe') { put([0, 9, 0], [0.9, 11, 0.9], WOOD); put([0, 17, 3], [0.8, 4, 4], STEEL); } else if (id === 'hammer') { put([0, 9, 0], [0.9, 11, 0.9], WOOD); put([0, 20, 0], [3, 3.4, 5], STEEL); } else if (id === 'spear') { put([0, 10, 0], [0.8, 20, 0.8], WOOD); put([0, 33, 0], [1.4, 4, 0.8], STEEL); }
  else if (cls === 'mage') { put([0, 8, 0], [0.9, 16, 0.9], WOOD); put([0, 26, 0], [2.6, 2.6, 2.6], id === 'fire' || id === 'trail' ? hex('#ff8a3c') : id === 'ice' ? hex('#9fe4ff') : hex('#d59bff'), 0.8); }
  else if (cls === 'rogue') { put([0, 0, 0], [0.9, 2.4, 0.9], WOOD); put([0, 3, 0], [2.4, 0.7, 1], GOLD); put([0, 9, 0], [1.2, 6, 0.6], STEEL); } else { put([0, 0, 0], [1, 3, 1], WOOD); put([0, 3.6, 0], [4, 0.9, 1.2], GOLD); put([0, 15, 0], [1.9, 11, 0.7], STEEL); }
}
/** 캐릭터 하나. f = 발밑의 틀, walk = 걸음(라디안), amp = 걷는 정도 0~1, hit = 휘두르는 정도 0~1 */
export function hero(b, f, id, look, { walk = 0, amp = 0, hit = 0, white = 0 } = {}) {
  const { cls, weapon: w } = HEROES[id]; const g = { glow: white }; const c = (v) => (white ? [1, 1, 1] : v); const s = Math.sin(walk) * 0.75 * amp; const up = Math.abs(Math.cos(walk)) * 1.2 * amp; const put = (at, h, col, more) => b.add(f, [at[0], at[1] + up, at[2]], h, c(col), { ...g, ...more });
  if (cls === 'mage') { put([0, 7, 0], [6, 6.6, 4.6], look.body); put([0, 1.6, 0], [6.8, 1.4, 5.2], dark(look.body, 0.75)); } else for (const [x, k] of [[-3, 1], [3, -1]]) { put([x, 6, 0], [2.4, 6, 2.6], look.legs, { swing: s * k, pivot: 12 + up }); put([x, 1, 0.8], [2.6, 1.4, 3.4], INK, { swing: s * k, pivot: 12 + up }); }
  put([0, 18, 0], [6, 6.2, 3.8], look.body); put([0, 12.6, 0], [6.3, 1, 4.1], cls === 'mage' ? GOLD : dark(look.legs, 0.6)); if (cls === 'warrior') for (const x of [-7.4, 7.4]) put([x, 22.6, 0], [2.8, 2.2, 3.6], STEEL);
  const arm = -hit * 2.2; put([-7.6, 17.6, 0], [1.8, 5.8, 2.2], look.body, { swing: -s, pivot: 23 + up }); put([-7.6, 11.6, 0], [1.8, 1.6, 2], SKIN, { swing: -s, pivot: 23 + up }); put([7.6, 17.6, 0], [1.8, 5.8, 2.2], look.body, { swing: arm + s, pivot: 23 + up }); put([7.6, 11.6, 0], [1.8, 1.6, 2], SKIN, { swing: arm + s, pivot: 23 + up });
  weapon(b, { ...f, o: f.o.map((v, i) => v + f.x[i] * 7.6 + f.y[i] * (13 + up + hit * 6) + f.z[i] * (3 + hit * 6)) }, [0, 0, 0], w, 0.35 + hit * 1.5);
  put([0, 17, -4.8], [6.2, cls === 'rogue' ? 6 : 9.4, 0.7], look.cape, { swing: -0.12 - amp * 0.22, pivot: 24 + up });
  put([0, 29, 0], [4.8, 4.8, 4.6], SKIN); for (const x of [-2, 2]) put([x, 29, 4.7], [0.8, 1.2, 0.3], INK);
  if (cls === 'mage') { put([0, 33.6, 0], [8.4, 0.8, 8], look.cape); put([0, 36.6, 0], [5, 2.6, 4.8], look.cape); put([0, 40.4, -0.8], [3.2, 2, 3], look.cape); put([0, 43.4, -2], [1.6, 1.6, 1.6], look.cape); put([0, 28, -4.6], [5, 4.4, 0.8], look.hair); }
  else if (cls === 'rogue') { put([0, 32.6, -0.6], [5.5, 2, 5.2], look.cape); put([0, 29, -4.4], [5.5, 5, 1.2], look.cape); for (const x of [-5.2, 5.2]) put([x, 29.4, -0.8], [0.7, 4.6, 4], look.cape); } else { put([0, 33, -0.2], [5.4, 1.8, 5], look.hair); put([0, 29.6, -4.2], [5.4, 4.6, 1.2], look.hair); for (const x of [-5, 5]) put([x, 30.4, -1.4], [0.7, 3, 3.2], look.hair); }
}
/** 일인칭에서 보이는 내 손과 무기 */
export const hand = (b, f, id, look, hit) => { const g = { ...f, o: f.o.map((v, i) => v + f.x[i] * -hit * 9 + f.y[i] * hit * 3 + f.z[i] * hit * 4) }; b.add(g, [0.6, -5, -4], [1.9, 1.9, 5], look.body, { swing: -0.35 }); b.add(g, [0, -1.5, 1.5], [1.9, 2.2, 1.9], SKIN); weapon(b, { ...g, x: g.x.map((v, i) => v * 0.94 + g.y[i] * 0.34), y: g.y.map((v, i) => v * 0.94 - g.x[i] * 0.34) }, [0, 0, 1.5], HEROES[id].weapon, 0.3 + hit * 1.3); };
export function crate(b, o, turn = 0) { const f = frame(o, turn); b.add(f, [0, 12, 0], [12, 12, 12], hex('#b9803f')); for (const x of [-11.6, 11.6]) for (const z of [-11.6, 11.6]) b.add(f, [x, 12, z], [1.8, 12.6, 1.8], hex('#7a4c24')); for (const y of [1.4, 22.8]) b.add(f, [0, y, 0], [12.7, 1.7, 12.7], hex('#8f5c2c')); }
export function chest(b, o, turn, boss) { const f = frame(o, turn, boss ? 1.6 : 1); b.add(f, [0, 6, 0], [11, 6, 8], hex(boss ? '#7a2f8a' : '#9a5b22')); b.add(f, [0, 14, 0], [11.4, 3, 8.4], hex(boss ? '#a04ab8' : '#b8722e')); for (const x of [-8, 8]) b.add(f, [x, 9, 0], [1.4, 8.4, 8.8], GOLD, { glow: 0.3 }); b.add(f, [0, 10.6, 0], [11.8, 1, 8.8], GOLD, { glow: 0.3 }); b.add(f, [0, 10, 8.6], [2.2, 2.6, 0.8], GOLD, { glow: 0.6 }); }
/** 두 점을 잇는 빛나는 막대 (번개·광선) */
export function ray(b, p, q, r, color) { const d = q.map((v, i) => v - p[i]); const len = Math.hypot(...d) || 1; const y = d.map((v) => v / len); const t = Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const cr = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]]; let x = cr(t, y); const l = Math.hypot(...x); x = x.map((v) => v / l); b.add({ o: p.map((v, i) => v + d[i] / 2), x, y, z: cr(x, y) }, [0, 0, 0], [r, len / 2, r], color, { glow: 1 }); }
