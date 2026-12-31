// 지역마다 다른 나무·장벽·동상·장식을 모은다: 둥근 덩어리(lobe)·상자(box)·그림(art)·이펙트(life·fire). DOM·WebGL 없음
// 부딪히는 자리와 부서지는 것은 원래 게임의 규칙(survivor/js/props.js) 그대로이고, 여기서는 모습만
import { hash, patches } from '../../survivor/js/terrain.js?v=76d7adb6';
import { LOOK3D, REGIONS } from './region.js?v=76d7adb6';
import { Boxes, frame, crate } from './model.js?v=76d7adb6';
import { height } from './camera.js?v=76d7adb6';

const TAU = Math.PI * 2; export const SEE = 1300;
const part = (n, b) => ((n >>> b) % 1000) / 1000; const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
const LEAVES = ['red', 'orange', 'yellow', 'orange', 'red', 'green'];
/** 동상 (원래 게임 propfx.js의 LOOKS와 같은 그림) */
const STATUES = { forest: ['d5', 'd6'], desert: ['e2', 'e3', 'e4'], lake: ['l1', 'l2'], snow: ['m2'], rock: ['m3', 'm1'], castle: ['k1', 'k2', 'k3', 'e3'], dungeon: ['u0', 'u1', 'u2'] };
const C = Object.fromEntries(Object.entries({ iron: '#4a4660', gold: '#e8b84c', wax: '#f4ecd8', stone: '#8d889c', stoneLight: '#b6b1c4', stoneDark: '#5c586c', red: '#b02836', brick: '#51566e', brickLight: '#747a94', brickDark: '#30344a', moss: '#648f4a', bark: '#7a5638', barkLight: '#a87c50', reed: '#5c8a48', cattail: '#7a4a28', sand1: '#a8703c', sand2: '#d49c58', sand3: '#ba8248', sand4: '#e6b872', flower: '#ff9cc0', ice: '#a8dcf6', iceLight: '#e4f8ff', tomb: '#c8a04c', tombDark: '#7c5c2c', bone: '#e4dcc4' }).map(([k, v]) => [k, hex(v)]));

/** 큰 것 하나하나. b = 상자 모으는 곳, lobe(x, y, 높이, 반지름, 색 줄, 씨앗, 납작함), o = 기물, h = 땅의 높이, n = 모습 번호, s = { shade, fire } */
const TREES = {
  forest(b, lobe, o, h, n, s, far) { const ramp = LEAVES[n % 6]; const big = 1 + (n % 3) * 0.16; lobe(o.x, o.y, 18, 7 * big, 'dark', n, 2.7); lobe(o.x, o.y, 58 * big, 25 * big, ramp, n); for (let i = 0, m = far > 700 ? 3 : 6; i < m; i++) { const a = (i / m) * TAU + n; lobe(o.x + Math.cos(a) * 21 * big, o.y + Math.sin(a) * 21 * big, (42 + ((i * 7 + n) % 4) * 4) * big, (15 + ((i * 5 + n) % 4) * 2) * big, ramp, n + i * 3.1); } s.shade(13, 13, 38 * big, 32 * big); },
  /** 선인장, 가끔 바위기둥 */
  desert(b, lobe, o, h, n, s) {
    if (n % 4 === 3) { for (let i = 0; i < 4; i++) lobe(o.x + ((n * (i + 3)) % 5) - 2, o.y + ((n * (i + 5)) % 5) - 2, 8 + i * 15, 17 - i * 2.4, 'sand', n + i, 0.72); s.shade(10, 10, 26, 22); return; }
    const tall = 26 + (n % 3) * 5; lobe(o.x, o.y, tall, 10, 'cactus', n, tall / 10); const a = n * 0.9; for (const [k, up, len] of [[1, 24, 16], [-1, 32, 13]]) { const x = Math.cos(a) * k; const y = Math.sin(a) * k; lobe(o.x + x * 10, o.y + y * 10, up, 6, 'cactus', n + k, 0.9); lobe(o.x + x * len, o.y + y * len, up + 11, 5.6, 'cactus', n + k * 2, 2.1); } lobe(o.x, o.y, tall * 2 + 1, 4, 'pink', n, 0.8); s.shade(9, 9, 22, 17);
  },
  /** 늘어진 버드나무 */
  lake(b, lobe, o, h, n, s, far) { const ramp = n % 5 === 0 ? 'pink' : 'willow'; const big = 1 + (n % 3) * 0.13; lobe(o.x, o.y, 22, 7.5 * big, 'dark', n, 3); lobe(o.x, o.y, 66 * big, 24 * big, ramp, n, 0.8); for (let i = 0, m = far > 700 ? 4 : 8; i < m; i++) { const a = (i / m) * TAU + n; lobe(o.x + Math.cos(a) * 25 * big, o.y + Math.sin(a) * 25 * big, (45 + ((i * 7 + n) % 3) * 4) * big, 10 * big, ramp, n + i * 2.3, 2.2); } s.shade(14, 14, 40 * big, 34 * big); },
  /** 눈 덮인 전나무 */
  snow(b, lobe, o, h, n, s, far) { const big = 1 + (n % 3) * 0.16; lobe(o.x, o.y, 9, 6 * big, 'dark', n, 1.8); for (let i = 0; i < 4; i++) { const r = (27 - i * 6) * big; const up = (22 + i * 19) * big; lobe(o.x, o.y, up, r, 'pine', n + i, 0.62); if (far < 900) lobe(o.x, o.y, up + r * 0.34, r * 0.8, 'frost', n + i * 2.2, 0.42); } lobe(o.x, o.y, 95 * big, 6 * big, 'frost', n, 1.5); s.shade(12, 12, 32 * big, 27 * big); },
  /** 쌓인 바위 */
  rock(b, lobe, o, h, n, s) { lobe(o.x, o.y, 13, 21, 'cliff', n, 0.8); lobe(o.x + 9, o.y - 5, 31, 14, 'cliff', n + 3, 0.9); lobe(o.x - 11, o.y + 6, 9, 13, 'cliff', n + 5, 0.75); if (n % 3 === 0) lobe(o.x + 3, o.y - 1, 48, 9, 'cliff', n + 8, 1); s.shade(9, 9, 27, 22); },
  /** 큰 촛대 */
  castle(b, lobe, o, h, n, s) { const f = frame([o.x, h, o.y], n * 0.5); b.add(f, [0, 2, 0], [9, 2, 9], C.iron); b.add(f, [0, 5, 0], [6, 1.6, 6], C.gold); b.add(f, [0, 24, 0], [1.9, 20, 1.9], C.iron); b.add(f, [0, 26, 0], [3, 2, 3], C.gold); b.add(f, [0, 43, 0], [15, 1.5, 1.5], C.gold); b.add(f, [0, 43, 0], [1.5, 1.5, 15], C.gold); for (const [x, z] of [[0, 0], [14, 0], [-14, 0], [0, 14], [0, -14]]) { b.add(f, [x, 48, z], [2.4, 4.5, 2.4], C.wax); const c = Math.cos(n * 0.5); const q = Math.sin(n * 0.5); if (!x || n % 2) s.fire(o.x + x * c + z * q, o.y + x * q - z * c, 52, 0.26); } s.shade(5, 5, 15, 12); },
  /** 서 있는 관, 부러진 기둥, 뼈 더미 */
  dungeon(b, lobe, o, h, n, s) {
    const f = frame([o.x, h, o.y], (n % 5) * 0.35 - 0.7);
    if (n % 3 === 0) { b.add(f, [0, 2.5, 0], [13, 2.5, 10], C.brickDark); b.add(f, [0, 25, 0], [10, 20, 6], C.tomb); b.add(f, [0, 48, 0], [7, 4.5, 5.6], C.tomb); for (const y of [12, 20, 28]) b.add(f, [0, y, 6.2], [8, 1, 0.6], C.tombDark); b.add(f, [0, 38, 6.2], [4, 4, 0.8], C.gold); for (const x of [-1.8, 1.8]) b.add(f, [x, 38.6, 7], [0.8, 0.9, 0.4], [0.4, 1, 0.6], { glow: 1 }); }
    else if (n % 3 === 1) { b.add(f, [0, 3, 0], [13, 3, 13], C.brickDark); for (let i = 0; i < 4 + (n % 3); i++) b.add(f, [((n * i) % 3) - 1, 10 + i * 8, ((n + i) % 3) - 1], [9 - (i % 2), 3.7, 9 - (i % 2)], i % 2 ? C.brick : C.brickLight); lobe(o.x + 14, o.y + 7, 4, 6, 'cliff', n, 0.8); lobe(o.x, o.y, 6, 13, 'moss', n, 0.3); }
    else { for (let i = 0; i < 6; i++) { const a = i * 2.4; lobe(o.x + Math.cos(a) * 9, o.y + Math.sin(a) * 9, 3 + (i % 3) * 5, 5.5 - (i % 2), 'bone', n + i, 0.85); } for (const x of [-5, 5]) b.add(frame([o.x + x, h, o.y], x), [0, 13, 0], [1, 9, 1], C.bone); lobe(o.x, o.y, 20, 6.5, 'bone', n, 1); for (const x of [-2.4, 2.4]) b.add(f, [x, 21, 5.8], [1.2, 1.4, 1.2], [0.08, 0.05, 0.1]); }
    s.shade(6, 6, 17, 14);
  },
};
const WALLS = {
  forest(b, lobe, o, h, n) { const ramp = n % 3 ? 'orange' : 'red'; lobe(o.x, o.y, 10, 18, ramp, n); lobe(o.x + (n % 5) - 2, o.y - (n % 3), 25, 14.5, ramp, n + 5); },
  /** 바람에 깎인 층층 사암 */
  desert(b, lobe, o, h, n, s, f) { let y = 0; const col = [C.sand1, C.sand2, C.sand3, C.sand4]; for (let i = 0; i < 4; i++) { const t = 4.6 + ((n + i * 3) % 3); const w = 15.5 - i * 1.2; b.add(f, [((n * (i + 2)) % 5) - 2, y + t, ((n * (i + 1)) % 3) - 1], [w, t, 11 - i * 1.1], col[(i + n) % 4]); y += t * 2; } },
  /** 이끼 낀 통나무와 갈대 */
  lake(b, lobe, o, h, n, s, f) { for (const [y, r, x, z] of [[8, 8, 0, 3], [8, 7, 1, -10], [21, 7, n % 2 ? 2 : -2, -3]]) { b.add(f, [x, y, z], [16, r, r * 0.72], C.bark); b.add(f, [x, y, z], [16.1, r * 0.72, r], C.bark); b.add(f, [x, y, z], [16.6, r * 0.5, r * 0.5], C.barkLight); b.add(f, [x, y + r * 0.94, z], [15.4, 1.2, r * 0.55], C.moss); } for (let i = 0; i < 3; i++) { const x = -11 + i * 10 + (n % 4); const t = 17 + ((n + i * 5) % 4) * 3; b.add(f, [x, t, 11 - (i % 2) * 22], [0.8, t, 0.8], C.reed); b.add(f, [x, t * 2 - 2, 11 - (i % 2) * 22], [1.8, 4.6, 1.8], C.cattail); } },
  /** 얼음 장벽: 뾰족한 얼음 여럿 */
  snow(b, lobe, o, h, n, s, f) { const m = n % 2 ? 1 : -1; const spike = (x, z, w, t) => { for (let i = 0; i < 4; i++) b.add(f, [x + i * m * 0.8, (t * (i + 0.5)) / 4, z], [w * (1 - i * 0.23), t / 8, w * (0.8 - i * 0.18)], i % 2 ? C.ice : C.iceLight, { glow: 0.45 }); }; spike(0, 0, 9, 42 + (n % 4) * 5); spike(-9 * m, 5, 7.5, 27 + (n % 3) * 5); spike(9 * m, -4, 7, 22 + (n % 5) * 3); lobe(o.x, o.y, 2, 16, 'frost', n, 0.36); },
  rock(b, lobe, o, h, n) { const m = n % 2 ? 1 : -1; lobe(o.x - 5 * m, o.y - 3, 14, 17, 'cliff', n, 1.05); lobe(o.x + 8 * m, o.y + 5, 10, 13, 'cliff', n + 4, 0.95); lobe(o.x, o.y, 28, 10 + (n % 3), 'cliff', n + 7, 1); },
  /** 요철 있는 돌벽과 붉은 깃발 */
  castle(b, lobe, o, h, n, s, f) { b.add(f, [0, 18, 0], [13.8, 18, 9], C.stone); b.add(f, [0, 2.6, 0], [14.6, 2.6, 10.4], C.stoneDark); b.add(f, [0, 34, 0], [14.6, 2, 10.4], C.stoneLight); for (const x of [-9.4, 9.4]) b.add(f, [x, 41, 0], [4.2, 5, 9.6], C.stoneLight); for (const y of [12, 23]) b.add(f, [0, y, 0], [14, 0.7, 9.3], C.stoneDark); if (n % 3 === 0) for (const z of [9.8, -9.8]) { b.add(f, [0, 21, z], [6.6, 11, 0.6], C.red); b.add(f, [0, 32, z], [8, 1.2, 1], C.gold); b.add(f, [0, 23, z * 1.03], [2.4, 2.4, 0.7], C.gold); b.add(f, [0, 9.4, z], [6.6, 0.9, 0.8], C.gold); } },
  /** 거칠고 이끼 낀 벽돌, 쇠창살, 횃불 */
  dungeon(b, lobe, o, h, n, s, f) { b.add(f, [0, 20, 0], [13.8, 20, 9], C.brick); for (const y of [9, 19, 29]) b.add(f, [0, y, 0], [14, 0.8, 9.3], C.brickDark); b.add(f, [0, 40, 0], [14.4, 2, 9.8], C.brickLight); b.add(f, [((n * 5) % 13) - 6, 42.4, 0], [6, 0.9, 9.9], C.moss); if (n % 3 === 1) for (const z of [9.2, -9.2]) { b.add(f, [0, 21, z], [8.5, 11, 0.5], [0.04, 0.04, 0.08]); for (const x of [-6, -2, 2, 6]) b.add(f, [x, 21, z * 1.03], [0.9, 11, 0.7], C.brickLight); } if (n % 5 === 0) { b.add(f, [0, 26, 10.6], [1.4, 5, 1.6], C.bark); s.fire(o.x + f.z[0] * 11.5, o.y + f.z[2] * 11.5, 30, 0.42); s.fire(o.x - f.z[0] * 11.5, o.y - f.z[2] * 11.5, 30, 0.42); } },
};
/** 밟고 지나가는 작은 것 */
const BITS = {
  forest(lobe, x, y, k) { const r = 5 + (k >>> 5) % 5; const ramp = LEAVES[(k >>> 9) % 6]; lobe(x, y, r * 0.5, r, ramp, k % 77); lobe(x + r, y + r * 0.4, r * 0.3, r * 0.7, ramp, k % 61); return r * 1.7; },
  desert(lobe, x, y, k) { const r = 3.5 + (k >>> 5) % 5; if (k % 3) { lobe(x, y, r * 0.3, r, 'sand', k % 77, 0.6); lobe(x + r * 1.3, y + 3, r * 0.2, r * 0.6, 'sand', k % 61, 0.6); } else for (let i = 0; i < 4; i++) lobe(x + Math.cos(i * 1.7) * 3, y + Math.sin(i * 1.7) * 3, 5, 2, 'cactus', k % 77 + i, 3); return r * 1.4; },
  lake(lobe, x, y, k, wet) { if (wet > 14) { const r = 7 + (k >>> 5) % 5; lobe(x, y, 0.8, r, 'willow', k % 77, 0.12); lobe(x + r * 1.5, y + 5, 0.8, r * 0.7, 'willow', k % 61, 0.12); if (k % 3 === 0) lobe(x, y, 3.4, 3, 'pink', k % 9, 0.8); return 0; } const r = 4 + (k >>> 5) % 4; lobe(x, y, r * 0.5, r, 'willow', k % 77); if (k % 2) for (let i = 0; i < 3; i++) lobe(x + Math.cos(i * 2.1) * r * 1.4, y + Math.sin(i * 2.1) * r * 1.4, 5.5, 1.9, i % 2 ? 'yellow' : 'pink', i, 0.8); return r * 1.6; },
  snow(lobe, x, y, k) { const r = 8 + (k >>> 5) % 9; lobe(x, y, 0, r, 'frost', k % 77, 0.4); if (k % 4 === 0) lobe(x + r * 0.7, y, 3, 5, 'pine', k % 61, 0.9); return 0; },
  rock(lobe, x, y, k) { const r = 4 + (k >>> 5) % 7; lobe(x, y, r * 0.3, r, 'cliff', k % 77, 0.7); lobe(x - r, y + r * 0.8, r * 0.15, r * 0.55, 'cliff', k % 61, 0.7); if (k % 5 === 0) lobe(x + r, y - 3, 3, 4, 'moss', k % 7, 0.8); return r * 1.5; },
  castle(lobe, x, y, k) { if (k % 4) return 0; const r = 3 + (k >>> 5) % 3; lobe(x, y, 1.5, r, 'stone', k % 77, 0.7); lobe(x + 6, y + 3, 1, r * 0.6, 'stone', k % 61, 0.7); return r * 1.4; },
  dungeon(lobe, x, y, k) { const r = 3 + (k >>> 5) % 4; if (k % 3 === 0) { lobe(x, y, 5, 1.6, 'bone', k % 5, 3); lobe(x, y, 10.5, 5, 'magic', k % 9, 0.6); lobe(x + 7, y + 3, 3, 1.2, 'bone', k % 5, 2.4); lobe(x + 7, y + 3, 6, 3.2, 'magic', k % 9, 0.6); return 6; } if (k % 3 === 1) { lobe(x, y, 1, r * 2.2, 'moss', k % 77, 0.25); return 0; } lobe(x, y, 2, r, 'bone', k % 77, 0.8); lobe(x + 6, y + 4, 1.4, r * 0.6, 'bone', k % 61, 0.8); return r * 1.4; },
};

/** 한 번 만든 나무·장벽·상자의 모양. 걸을 때마다 다시 만들면 느린 기기에서 끊긴다 (새로 보이는 것만 만든다) */
const made = { map: null, list: new Map() };
function shape(o, far) {
  const boxes = new Boxes(); const out = { lobes: [], shade: [], fires: [], art: null, boxes: null }; const h = height(o.x, o.y); const n = o.look; const lobe = (x, y, up, r, ramp, seed, flat = 0.86) => out.lobes.push([x, height(x, y) + up, y, r, ramp, seed, flat]);
  const s = { shade: (dx, dy, w, d) => out.shade.push([o.x + dx, o.y + dy, w, d]), fire: (x, y, up, size) => out.fires.push([x, y, up, size, n]) }; const some = far ? { add: (f, c, q, ...more) => { if (q[0] * q[1] * q[2] > 260) boxes.add(f, c, q, ...more); } } : boxes; // 먼 것은 큰 상자만
  if (o.kind === 'tree') TREES[o.map](some, lobe, o, h, n, s, far ? 701 : 0);
  else if (o.kind === 'wall') { WALLS[o.map](some, lobe, o, h, n, s, frame([o.x, h, o.y], o.flat === 0 ? Math.PI / 2 : o.flat === undefined ? 0.7 : 0)); s.shade(8, 8, 22, 19); }
  else if (o.kind === 'crate') { crate(boxes, [o.x, h, o.y], (n % 5) * 0.12); s.shade(5, 5, 17, 15); }
  else { const list = STATUES[o.map]; out.art = { ...o, name: o.kind === 'spring' ? 'd8' : list[n % list.length], size: o.kind === 'spring' ? 1.35 : 1.65 }; s.shade(4, 5, 18, 12); }
  out.boxes = new Float32Array(boxes.list); return out;
}

/** (px, py) 둘레의 모든 것. parts = 상자 묶음들. field = 땅의 지도. lobe(x, 높이, y, 반지름, 색 줄, 씨앗, 납작함)로 덩어리를 받는다 */
export function gather(world, field, px, py, put) {
  const out = { parts: [], crates: [], art: [], shade: [], fires: [], life: [], pools: [] }; const lobe = (x, y, up, r, ramp, seed, flat = 0.86) => put(x, height(x, y) + up, y, r, ramp, seed, flat);
  if (made.map !== world.map || made.list.size > 4000) { made.map = world.map; made.list.clear(); }
  world.props?.each(world.map, px - SEE, py - SEE, px + SEE, py + SEE, (o) => {
    const far = Math.hypot(o.x - px, o.y - py) > 560; const key = `${o.id}${far ? 'f' : ''}`; let q = made.list.get(key); if (!q) made.list.set(key, q = shape(o, far));
    if (q.boxes.length) out.parts.push(q.boxes); for (const l of q.lobes) put(...l); out.shade.push(...q.shade); out.fires.push(...q.fires); if (q.art) out.art.push(q.art); if (o.kind === 'crate') out.crates.push(o);
  });
  const D = 118; for (let i = Math.floor((px - 1000) / D); i <= (px + 1000) / D; i++) for (let j = Math.floor((py - 1000) / D); j <= (py + 1000) / D; j++) { const k = hash(i, j); if (k % 100 > 62) continue; const x = (i + part(k, 7)) * D; const y = (j + part(k, 17)) * D; const [r, wet, , edge] = field.read(x, y); if (edge > -14 || (wet > -8 && r !== 2) || (wet > -8 && wet < 14)) continue; const w = BITS[REGIONS[r]](lobe, x, y, k, wet); if (w) out.shade.push([x + 4, y + 4, w, w * 0.82]); }
  if (world.map.startsWith('mix:')) for (let x = Math.floor((px - 900) / 21) * 21; x < px + 900; x += 21) for (let y = Math.floor((py - 900) / 21) * 21; y < py + 900; y += 21) { const [, , bush, edge] = field.read(x, y); if (!bush || edge < 4) continue; const k = hash(x, y); lobe(x + k % 9, y + (k >>> 4) % 9, 5, 9 + (k >>> 8) % 5, k % 3 ? 'willow' : 'green', k % 77, 0.9); } // 지역 사이의 수풀
  const G = 330; for (let i = Math.floor((px - 700) / G); i <= (px + 700) / G; i++) for (let j = Math.floor((py - 700) / G); j <= (py + 700) / G; j++) { const k = hash(i * 7 + 3, j * 5 - 1); if (k % 100 > 58) continue; const x = (i + part(k, 6)) * G; const y = (j + part(k, 16)) * G; const [r, wet, , edge] = field.read(x, y); if (edge > -20) continue; const look = LOOK3D[REGIONS[r]]; const name = look.life[(k >>> 9) % look.life.length]; if (name === 'frog' ? wet < 8 && wet > -20 : wet > -10) continue; out.life.push([name, x, y, k % 97]); }
  for (const o of patches(world.map, px - 700, py - 700, px + 700, py + 700)) out.pools.push([o.x, o.y, o.r, o.map, o.p]);
  return out;
}
