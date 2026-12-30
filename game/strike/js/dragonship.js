// 해룡의 간단한 모형: TGame_Model의 GLB가 오기 전까지 쓴다. 부품 이름과 자리는 data.js DRAGON과 같다. 앞은 -z, 물에 닿는 높이가 0
import { Mesh } from '../../skies/js/models.js?v=b6a97c13';
import { DRAGON, SIZE } from './data.js?v=b6a97c13';
const HULL = '#6d7f9c'; const SIDE = '#46536f'; const DECK = '#525a72'; const DARK = '#262c44'; const GOLD = '#eab24a'; const GOLD2 = '#b07c2e'; const RED = '#e8503c'; const BURN = '#2c2430'; const ASH = '#4a3c42'; const LIT = '#ffa63c'; const HOT = '#ff7a30';
const glow = (d, ...hex) => { for (let i = 6; i < d.length; i += 9) for (const h of hex) if ([1, 3, 5].every((k, j) => Math.abs(parseInt(h.slice(k, k + 2), 16) / 255 - d[i + j]) < 1e-3)) { d[i] += 2; d[i + 1] += 2; d[i + 2] += 2; break; } return d; };
const make = (f) => { const m = new Mesh(); f(m); return glow(m.data, LIT, HOT); };
const main = (m) => { m.hull([[-9, 5, 2.4, 0, SIDE], [-6, 9, 3.4, 0, [HULL, SIDE]], [6, 9, 3.4, 0, [HULL, SIDE]], [10, 5, 2.4, 0, SIDE]], { sides: 8 }); m.box([0, 3.6, 1], [4, 0.6, 4], RED, RED); for (const s of [-3.2, 3.2]) { m.hull([[-27, 1, 1, 1, DARK], [-24, 1.4, 1.4, 1, HULL], [-7, 1.6, 1.6, 0.6, HULL]], { x: s, sides: 6 }); } };
const small = (m) => { m.hull([[-3.5, 3, 2.4, 0, SIDE], [3.5, 3.4, 2.6, 0, [HULL, SIDE]]], { sides: 7 }); for (const s of [-1.2, 1.2]) m.box([s, 1, -7], [0.5, 0.5, 4], DARK, HULL); m.box([0, 2.6, 0.5], [1.4, 0.4, 1.4], RED, RED); };
const port = (m, c, open) => { m.box([0, 0, 0], [2.2, 5.6, 8.2], DARK, DARK); if (open) for (const y of [-2.4, 2.4]) for (const z of [-4.6, 0, 4.6]) m.hull([[z - 1.7, 1.4, 1.7, y, c], [z + 1.7, 1.4, 1.7, y, c]], { x: 1.6, sides: 6 }); else m.box([1.2, 0, 0], [1.6, 4.2, 6.8], c, c); };
const scrap = (r, tall = 1) => (m) => { m.hull([[-r, r * 0.8, r * 0.22, 0, BURN], [r, r * 0.8, r * 0.22, 0, BURN]], { sides: 8 }); for (let i = 0; i < 5; i++) { const a = i * 1.7; m.plate([[Math.cos(a) * r * 0.8, 0, Math.sin(a) * r * 0.8], [Math.cos(a + 0.6) * r * 0.7, 0, Math.sin(a + 0.6) * r * 0.7], [Math.cos(a + 0.2) * r * 0.5, r * (0.5 + (i % 3) * 0.2) * tall, Math.sin(a + 0.2) * r * 0.5]], 0.5, [Math.cos(a), 0, Math.sin(a)], i % 2 ? ASH : BURN); } m.box([0, r * 0.2, 0], [r * 0.32, r * 0.14, r * 0.32], HOT, HOT); };
/** glb.js와 같은 꼴로 돌려준다 */
export function dragonship() {
  const parts = []; const add = (name, data, at = [0, 0, 0], hidden = false) => { const pivot = [-at[0] * SIZE, at[1] * SIZE, -at[2] * SIZE]; const d = Float32Array.from(data); for (let i = 0; i < d.length; i += 9) for (let k = 0; k < 3; k++) d[i + k] += pivot[k]; parts.push({ name, data: d, pivot, hidden }); };
  add('Hull', make((m) => {
    m.hull([[-104, 1.5, 7, 9, HULL], [-88, 10, 12, 8, [HULL, SIDE]], [-55, 20, 16, 6, [HULL, SIDE]], [0, 24, 18, 4, [HULL, SIDE]], [60, 22, 17, 5, [HULL, SIDE]], [98, 12, 13, 8, [HULL, SIDE]], [108, 5, 8, 10, SIDE]], { sides: 10 });
    m.plate([[0, 20.5, -96], [14, 20.5, -62], [18, 20.5, 0], [16, 20.5, 62], [8, 20.5, 100], [-8, 20.5, 100], [-16, 20.5, 62], [-18, 20.5, 0], [-14, 20.5, -62]], 1.2, [0, 1, 0], DECK, SIDE); m.box([0, 23, 6], [13, 3, 34], SIDE, '#7d8cab'); m.box([0, 30, 34], [5, 8, 6], SIDE, DARK); m.box([0, 38.4, 34], [5.6, 1, 6.6], RED, DARK);
    m.both((s) => { m.plate([[s * 8, 20, 74], [s * 34, 40, 96], [s * 38, 42, 116], [s * 26, 33, 108], [s * 10, 20, 102]], 1.3, [0, 1, 0], GOLD, GOLD2); m.plate([[s * 14, 24.5, 84], [s * 33, 39.5, 98], [s * 34, 40, 101], [s * 13, 24.5, 88]], 1.6, [0, 1, 0], GOLD2); });
    // 용 머리
    m.hull([[-132, 2, 2, 17, GOLD], [-124, 6, 4, 18, [GOLD, GOLD2]], [-110, 9, 8, 20, [GOLD, GOLD2]], [-92, 10, 9, 19, [GOLD, GOLD2]], [-80, 5, 5, 19, GOLD2]], { sides: 8 }); m.box([0, 9, -112], [5, 1.6, 12], GOLD2, RED); m.both((s) => { m.plate([[s * 4, 27, -106], [s * 13, 40, -78], [s * 8, 28, -90]], 1.2, [0, 1, 0], GOLD, GOLD2); m.plate([[s * 8, 20, -100], [s * 21, 25, -80], [s * 9, 16, -88]], 1.1, [0, 1, 0], GOLD, GOLD2); m.box([s * 6.8, 24, -114], [1, 1.2, 2], HOT, HOT); });
  }));
  for (const p of DRAGON.parts) {
    const side = Math.sign(p.at[0]); const flip = (d) => { if (side <= 0) return d; const o = Float32Array.from(d); for (let i = 0; i < o.length; i += 9) { o[i] *= -1; o[i + 3] *= -1; } return o; }; if (p.kind === 'main') add(p.id, make(main), p.at); else if (p.kind === 'gun') add(p.id, make(small), p.at); else if (p.kind === 'bridge') add(p.id, make((m) => { m.box([0, 2, 0], [8, 8, 9], SIDE, HULL); m.box([0, 14, -1], [6, 5, 6.4], SIDE, HULL); m.box([0, 15, -7.6], [6.4, 1.6, 0.8], RED, RED); m.box([0, 21, -1], [8, 1.4, 7], SIDE, HULL); m.box([0, 28, 0], [1, 7, 1], DARK); m.box([0, 32, 0], [6, 0.8, 1], GOLD, GOLD); }), p.at); else { add(p.id, flip(make((m) => port(m, LIT))), p.at); add(`Open_${p.id}`, flip(make((m) => port(m, HOT, true))), p.at, true); }
    add(DRAGON.wreck(p.id), p.kind === 'launcher' ? flip(make((m) => { m.box([0, 0, 0], [2.4, 6, 8.6], BURN, BURN); m.plate([[1, -4, -6], [5, 5, -2], [3, 1, 5]], 0.5, [1, 0, 0], ASH); m.box([1.8, -1, 1], [1.2, 1.4, 2], HOT, HOT); })) : make(scrap(p.kind === 'main' ? 9 : p.kind === 'bridge' ? 9 : 4, p.kind === 'bridge' ? 1.5 : 1)), p.at, true);
  }
  for (let i = 1; i <= 3; i++) add(`Damage_${i}`, make((m) => { for (let k = 0; k < 4 + i * 2; k++) { const z = -70 + rnd(k + i * 9) * 150; const x = (rnd(k * 3 + i) - 0.5) * 22; m.box([x, 22.1 + i * 0.1, z], [1.4 + rnd(k) * i * 1.4, 0.3, 1.4 + rnd(k + 4) * i * 1.4], BURN, BURN); if (i === 3 && k % 3 === 0) m.box([x, 22.6, z], [1, 0.3, 1], HOT, HOT); } }), [0, 0, 0], true);
  return { parts, pictures: [] };
}
function rnd(n) { const x = Math.sin(n * 91.7 + 17.3) * 43758.5; return x - Math.floor(x); }
