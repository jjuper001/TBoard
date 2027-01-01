// 캐릭터를 장난감 블록 인형으로 만든다: 둥근 원통 머리, 어깨가 좁은 몸통, 둥근 팔과 주먹, 네모난 다리. 옷 무늬와 무기는 원래 도트 그림(32×32)에서 옮긴다. DOM·WebGL 없음
// 조각: 0 몸·머리 · 1 무기 든 팔(그림의 왼쪽) · 2 반대 팔·방패 · 3·4 다리 · 5 망토 · 6 무기 든 쪽 소매(손과 같이 흔들리지만 일인칭에서는 무기를 가려 안 그린다). 조각마다 따로 흔든다
import { HEROES } from '../../survivor/js/data.js?v=a870e0e0';
export const PART = { body: 0, hand: 1, off: 2, legA: 3, legB: 4, cape: 5, sleeve: 6 };
export const PIVOT = [0, 20, 20, 11, 11, 21, 20]; // 조각마다 흔들리는 축의 높이 (발바닥이 0)
export const STRIDE = 40; // 두 걸음에 가는 거리
const HEAD_SIZE = 2 / 3; // 머리 크기 (사용자 요청 2026-12-28 "머리 크기 2/3 로 줄여줘")
const N = 32; const HIP = 21; const NECK = 21; // 다리가 시작하는 줄, 목의 높이
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
/** 뒤에서 본 머리 색과 망토 색 (make-atlas.py의 차림에 맞춘 것. 망토가 없으면 null) */
export const BACK = {
  leon: ['#9a4a1a', '#a80c0c'], iris: ['#6a1fb0', null], kain: ['#5e5e5e', '#808080'], bron: ['#d9a01e', null], morga: ['#ecebe6', '#2a2a2a'], elio: ['#6e2c12', null], igni: ['#e2481a', '#94900a'], sera: ['#f0d21e', '#dadada'],
  toxi: ['#2b7d4c', '#2c6a24'], volt: ['#2b66cc', '#0c0c9c'], yuki: ['#26262e', '#0a9a9a'], silvi: ['#e6d61e', '#2c6a24'], gareth: ['#9c9ca4', '#0c0c9c'], toram: ['#7a3212', null], rina: ['#e23c1a', '#a80c0c'], aldo: ['#8c8c94', '#94900a'],
  zephy: ['#3c3c3c', '#2a2a2a'], miko: ['#b27a1a', null], loka: ['#c41c1c', '#94089a'], nari: ['#c8921e', '#94900a'], orion: ['#303030', '#0c0c9c'], selene: ['#e9e2dc', '#808080'], frey: ['#1f6a9c', '#dadada'], ember: ['#7a1414', '#a80c0c'],
};
/** 머리: 살색(없으면 보통), 눈 색, 쓰거나 난 것들 [모양, 색, 둘째 색]. 원래 그림의 머리를 보고 정함 */
export const HEAD = {
  leon: { on: [['hair', '#b4581a']] }, iris: { on: [['nape', '#f0e020'], ['witch', '#5a16a0', '#8a3ae0'], ['lock', '#f0e020']] }, kain: { on: [['hood', '#5e5e5e']] }, bron: { on: [['nape', '#d8681c'], ['cap', '#e8b020'], ['horns', '#dcdcdc'], ['beard', '#d8681c']] },
  morga: { skin: '#f0e0d8', on: [['hair', '#ecebe6'], ['band', '#e02020'], ['lock', '#ecebe6']] }, elio: { on: [['long', '#6e2c12']] }, igni: { on: [['hair', '#e8501a'], ['buns', '#e8501a']] }, sera: { on: [['long', '#f0d21e'], ['lock', '#f0e020']] },
  toxi: { skin: '#8c8c8c', on: [['hood', '#2b7d4c']] }, volt: { on: [['nape', '#7a4a22'], ['cap', '#2b86f0'], ['horns', '#e8b020']] }, yuki: { on: [['long', '#26262e'], ['hat', '#1f6ad0', '#c03030']] }, silvi: { on: [['long', '#e6d61e'], ['hat', '#2c7a24', '#e8e8e8']] },
  gareth: { on: [['helm', '#a4a4ac'], ['plume', '#d01818']] }, toram: { skin: '#7a3212', eye: '#f0c020', on: [['hair', '#4a1c0c']] }, rina: { on: [['long', '#e23c1a'], ['lock', '#e23c1a']] }, aldo: { on: [['helm', '#8c8c94', '#e8b020']] },
  zephy: { on: [['hair', '#3c3c3c'], ['tail', '#3c3c3c']] }, miko: { skin: '#d86a58', on: [['cap', '#b28a1a'], ['tail', '#b28a1a']] }, loka: { skin: '#2a1010', eye: '#f0c020', on: [['hood', '#c41c1c', '#e8a818']] }, nari: { on: [['nape', '#f0d020'], ['cap', '#b28a1a'], ['tail', '#b28a1a'], ['lock', '#f0e020']] },
  orion: { on: [['nape', '#4a3a30'], ['hat', '#343434', '#e8a818']] }, selene: { skin: '#f0d8c8', on: [['long', '#e9e2dc'], ['crown', '#f0c020']] }, frey: { on: [['nape', '#2a3a4a'], ['witch', '#1f6ab0', '#30b040']] }, ember: { skin: '#2a1212', eye: '#ff3020', on: [['cap', '#ecebe6'], ['horns', '#ecebe6']] },
};
/** 장식: 어깨 갑옷 pad · 장갑 glove(없으면 맨손) · 소매 끝 cuff · 신발 boot · 허리띠 belt와 고리 buckle · 가슴 보석 gem · 어깨끈 strap · 복면 mask · 표정 mood(smile·grin·calm·angry) · more(glasses·goggles·pouch·vials·spikes) */
export const GEAR = {
  leon: { pad: '#b8b8c4', glove: '#8a8a96', boot: '#6a6a76', belt: '#8a4a1a', mood: 'smile' }, iris: { cuff: '#8a3ae0', boot: '#3a0a70', belt: '#c030d0', gem: '#f070ff', mood: 'smile' }, kain: { glove: '#3a3a3e', boot: '#2e2e32', belt: '#6a4a2a', strap: '#6a4a2a', mask: '#3c3c42', more: 'pouch' },
  bron: { pad: '#8c8c96', glove: '#6a4a2a', boot: '#5a3a1a', belt: '#5a3a1a', mood: 'angry' }, morga: { glove: '#2a2a2e', boot: '#1e1e22', belt: '#701010', mood: 'calm' }, elio: { cuff: '#e8e8e8', boot: '#5a2410', belt: '#c89020', mood: 'smile', more: 'glasses' },
  igni: { cuff: '#f0b020', boot: '#b07810', belt: '#f0b020', gem: '#ffe060', mood: 'grin' }, sera: { pad: '#d8c890', glove: '#b0a070', boot: '#8a8a96', belt: '#8a6a2a', gem: '#f0d040', mood: 'smile' }, toxi: { glove: '#5a3a2a', boot: '#1c3a1c', belt: '#6a4a2a', strap: '#6a4a2a', mask: '#1c5a34', more: 'vials' },
  volt: { pad: '#3a78e0', glove: '#c8ccd8', boot: '#a8acb8', belt: '#f0c020', gem: '#80e0ff', mood: 'grin' }, yuki: { cuff: '#1fa0a0', boot: '#1f6ad0', belt: '#1fa0a0', gem: '#a0f0ff', mood: 'calm' }, silvi: { glove: '#6a4a1a', boot: '#5a4a14', belt: '#6a4a1a', strap: '#8a6424', mood: 'smile', more: 'pouch' },
  gareth: { pad: '#b4b4be', glove: '#8a8a96', boot: '#6a6a76', belt: '#2050b0' }, toram: { pad: '#70707c', glove: '#4a4a54', boot: '#4a4a54', belt: '#6a4a2a', mood: 'angry' }, rina: { pad: '#3a3a44', glove: '#3a3a3e', boot: '#3a3a3e', belt: '#8a2a1a', mood: 'grin', more: 'spikes' }, aldo: { pad: '#e8b020', glove: '#c89020', boot: '#6a6a76', belt: '#8a5a10', gem: '#4080f0' },
  zephy: { glove: '#2a2a30', boot: '#2a2a30', belt: '#d8d8d8', mask: '#2a2a30' }, miko: { glove: '#5a3410', boot: '#4a1e10', belt: '#3a2410', strap: '#5a3410', mood: 'grin', more: 'goggles' }, loka: { glove: '#4a1030', boot: '#3a1828', belt: '#e8a818', more: 'vials' }, nari: { glove: '#7a4a1a', boot: '#5a4a14', belt: '#e8a818', mood: 'smile', more: 'pouch' },
  orion: { cuff: '#e8a818', boot: '#4a2410', belt: '#e8a818', gem: '#ffe060', mood: 'calm' }, selene: { cuff: '#f4f0ea', boot: '#b8b0b8', belt: '#f0c020', gem: '#c0a0ff', mood: 'calm' }, frey: { cuff: '#e8f0f0', boot: '#1f70e0', belt: '#2030d0', gem: '#80f0ff', mood: 'smile' }, ember: { cuff: '#f0b020', boot: '#7a1010', belt: '#f0b020', gem: '#ff5020', mood: 'angry' },
};
/** 방패나 책: 그림에서 오려 낼 자리 [왼쪽, 위, 아래] */
const SHIELD = { sera: [21, 6, 25], gareth: [21, 11, 26], aldo: [21, 11, 26], elio: [19, 11, 21] };
const bright = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
/** 망토의 점인가: 색의 비율이 망토 색과 같은 것. 무채색 망토는 옷과 헷갈려 앞에서는 그대로 둔다 */
const isCloak = (c, k) => { const hi = Math.max(...k); if (hi - Math.min(...k) < 0.2) return false; const m = Math.max(...c); if (m < 0.1) return false; return c.every((v, i) => Math.abs(v / m - k[i] / hi) < 0.16); };
const isSkin = (c) => c[0] > 0.7 && c[1] > 0.4 && c[1] < c[0] * 0.9 && c[2] > 0.3 && c[2] < c[1] * 0.98;
const mul = (c, k) => c.map((v) => Math.min(1, v * k));
/** 가운데 색 (밝기로 줄 세워서) */
const middle = (list, other) => list.length ? [...list].sort((a, b) => bright(a) - bright(b))[list.length >> 1] : other;

/** pixels = 그림의 점(RGBA) → { data 숫자 10개씩(자리 3·색 3·면의 방향 3·조각), count 점 수, hand 무기 쥔 자리 } */
export function build(pixels, id) {
  const cloak = BACK[id]?.[1] ? hex(BACK[id][1]) : null; const look = HEAD[id] ?? { on: [] }; const gear = GEAR[id] ?? {}; const tone = (k) => gear[k] && hex(gear[k]); const skin = hex(look.skin ?? '#e8b088'); const long = HEROES[id]?.cls === 'mage';
  const at = (x, y) => x >= 0 && y >= 0 && x < N && y < N && pixels[(y * N + x) * 4 + 3] > 127; const col = (x, y) => [0, 1, 2].map((k) => pixels[(y * N + x) * 4 + k] / 255); const lit = (x, y) => at(x, y) && bright(col(x, y)) >= 0.09;
  const out = []; let bend = null; // bend = 지금 놓는 상자를 휘는 방법 { at(x, y, z) → 자리, n(자리, 원래 방향) → 방향 }. 휠 때는 면을 잘게 나눈다
  const quad = (a, b, c, d, color, n, p) => {
    if (!bend) { for (const v of [a, b, c, a, c, d]) out.push(...v, ...color, ...n, p); return; }
    const size = (u, v) => Math.max(1, Math.ceil(Math.hypot(...u.map((k, i) => k - v[i])) / 1.4)); const I = size(a, b); const J = size(a, d); const pt = (i, j) => { const q = a.map((_, k) => (a[k] * (1 - i / I) + b[k] * (i / I)) * (1 - j / J) + (d[k] * (1 - i / I) + c[k] * (i / I)) * (j / J)); const w = bend.at(...q); return [...w, ...color, ...(bend.n?.(w, n) ?? n), p]; };
    for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) { const [A, B, C, D] = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)]; out.push(...A, ...B, ...C, ...A, ...C, ...D); } };
  /** 네모 단면을 (cx, cz)를 지나는 원기둥으로 감는다 */
  const roll = (cx, cz, more = () => 1) => ({ at: (x, y, z) => { const u = x - cx; const v = z - cz; const l = Math.hypot(u, v); const k = (l > 1e-6 ? Math.max(Math.abs(u), Math.abs(v)) / l : 1) * more(y); return [cx + u * k, y, cz + v * k]; }, n: (w, n) => { if (Math.abs(n[1]) > 0.5) return n; const u = w[0] - cx; const v = w[2] - cz; const l = Math.hypot(u, v) || 1; const g = u * n[0] + v * n[2] < 0 ? -1 : 1; return [(u / l) * g, 0, (v / l) * g]; } });
  const chestBend = { at: (x, y, z) => [x * (y > 11 ? 1.06 - ((Math.min(y, 21) - 11) / 10) * 0.24 : 1.06), y, z] }; // 어깨 쪽이 좁은 몸통
  const box = (p, x0, x1, y0, y1, z0, z1, c, { back = c, side = c } = {}) => { // 캐릭터가 보는 쪽이 +z, 캐릭터의 오른손 쪽이 +x
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c, [0, 0, 1], p); quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], back, [0, 0, -1], p); quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], side, [1, 0, 0], p); quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], side, [-1, 0, 0], p);
    quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], c, [0, 1, 0], p); quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], mul(c, 0.7), [0, -1, 0], p); };
  /** 그림의 몇 줄을 상자의 앞면에 옮긴다. 줄마다 xs = 옮길 점들, 뒤와 옆은 그 줄의 가운데 색 */
  const cloth = (p, x0, x1, y1, z0, z1, rows, n) => { let last = null; const all = rows.map(({ y, xs }) => (last = xs.length > 1 ? Array.from({ length: n }, (_, i) => col(xs[Math.round((i / (n - 1)) * (xs.length - 1))], y)) : last)); const first = all.find(Boolean) ?? Array.from({ length: n }, () => [0.2, 0.18, 0.22]); const w = (x1 - x0) / n; all.forEach((r, i) => { const row = r ?? first; const plain = mul(middle(row), 0.88); row.forEach((c, k) => box(p, x1 - (k + 1) * w, x1 - k * w, y1 - i - 1, y1 - i, z0, z1, c, { back: plain, side: plain })); }); };
  const line = (y, from, to) => { const xs = []; for (let x = from; x < to; x++) if (lit(x, y) && !(cloak && y > 14 && isCloak(col(x, y), cloak))) xs.push(x); return { y, xs }; }; const lines = (a, b, from, to) => Array.from({ length: b - a }, (_, i) => line(a + i, from, to));
  // 몸통·긴 옷의 치마·다리
  bend = chestBend;
  cloth(0, -5.2, 5.2, NECK, -3, 3, lines(11, HIP, 11, 21), 10); if (long) cloth(0, -5.7, 5.7, 11, -3.4, 3.4, lines(HIP, 27, 9, 23), 11);
  bend = null; cloth(3, 0.2, 5, 11, -2.7, 2.7, lines(HIP, N, 8, 16), 5); cloth(4, -5, -0.2, 11, -2.7, 2.7, lines(HIP, N, 16, 24), 5);
  // 팔: 소매 색은 그림의 팔에서
  const sleeve = (from) => { const list = []; for (let y = 12; y < 16; y++) for (let x = from; x < from + 3; x++) if (lit(x, y) && !(cloak && isCloak(col(x, y), cloak))) list.push(col(x, y)); return middle(list, [0.4, 0.4, 0.45]); };
  for (const [p, s, from] of [[1, 1, 8], [2, -1, 21]]) { const c = sleeve(from); const x = [5.3 * s, 8.7 * s].sort((a, b) => a - b); const tube = roll(7 * s, 0, (y) => (y > 19.6 && y < 21 ? 1 - (y - 19.6) * 0.16 : 1)); const slant = (y) => -s * Math.max(0, y - 14) * 0.13; bend = { at: (X, Y, Z) => { const w = tube.at(X, Y, Z); w[0] += slant(Y); return w; }, n: (w, n) => tube.n([w[0] - slant(w[1]), w[1], w[2]], n) }; // 팔은 둥글고, 어깨에서 아래로 벌어진다
    const q = p === 1 ? 6 : p; box(q, x[0], x[1], 15.4, 20.8, -1.9, 1.9, c, { back: mul(c, 0.85), side: mul(c, 0.92) }); const glove = tone('glove'); const cuff = tone('cuff'); const arm = bend; bend = { at: (X, Y, Z) => { const u = X - 7 * s; const v = Y - 14.2; const l = Math.hypot(u, v); const k = l > 1e-6 ? Math.max(Math.abs(u), Math.abs(v)) / l : 1; return [7 * s + u * k, 14.2 + v * k, Z]; }, n: (w, n) => { if (Math.abs(n[2]) > 0.5) return n; const u = w[0] - 7 * s; const v = w[1] - 14.2; const l = Math.hypot(u, v) || 1; return [u / l, v / l, 0]; } }; // 둥근 주먹
    box(p, 7 * s - 1.7, 7 * s + 1.7, 12.5, 15.9, -1.3, 3.3, glove ?? skin); box(p, 7 * s - 0.9, 7 * s + 0.9, 13.3, 15.1, 3.3, 3.6, mul(glove ?? skin, 0.8)); bend = arm;
    if (glove) box(q, x[0] - 0.25, x[1] + 0.25, 15.2, 16.8, -2.1, 2.2, mul(glove, 1.18)); if (cuff) { box(q, x[0] - 0.4, x[1] + 0.4, 15, 16.2, -2.4, 2.5, cuff); box(q, x[0] - 0.15, x[1] + 0.15, 16.2, 17.4, -2.1, 2.2, mul(c, 1.12)); }
    const pad = tone('pad'); if (pad) { box(q, x[0] - (s < 0 ? 0.7 : 0.1), x[1] + (s > 0 ? 0.7 : 0.1), 18.6, 20.6, -2.6, 2.7, pad, { back: mul(pad, 0.85), side: mul(pad, 0.92) }); box(q, x[0], x[1], 20.6, 21.6, -2, 2, mul(pad, 1.15)); box(q, x[0] - (s < 0 ? 0.9 : 0), x[1] + (s > 0 ? 0.9 : 0), 18, 18.7, -2.8, 2.9, mul(pad, 0.62)); box(q, s * 7 - 0.5, s * 7 + 0.5, 19.1, 20.1, 2.7, 3.1, mul(pad, 1.4)); if (gear.more === 'spikes') box(q, s * 7.4 - 0.6, s * 7.4 + 0.6, 21.6, 23.4, -0.6, 0.6, [0.85, 0.85, 0.9]); } }
  bend = null;
  // 신발·허리띠·옷깃·가슴의 장식
  const boot = tone('boot'); if (boot) for (const [p, x0, x1] of [[3, 0.05, 5.2], [4, -5.2, -0.05]]) { box(p, x0, x1, 0.7, 3.2, -2.9, 3.9, boot, { back: mul(boot, 0.8), side: mul(boot, 0.88) }); box(p, x0, x1, 0, 0.7, -3, 4.1, mul(boot, 0.45)); box(p, x0 - 0.1, x1 + 0.1, 3.2, 4.3, -3, 3.1, mul(boot, 1.35)); box(p, (x0 + x1) / 2 - 0.8, (x0 + x1) / 2 + 0.8, 1.6, 2.4, 3.9, 4.15, mul(boot, 1.6)); }
  bend = chestBend; const belt = tone('belt'); if (belt) { box(0, -5.45, 5.45, 11, 12.7, -3.25, 3.25, belt, { back: mul(belt, 0.8), side: mul(belt, 0.9) }); const gold = bright(belt) > 0.5 ? [0.62, 0.4, 0.12] : [0.95, 0.75, 0.25]; box(0, -1.4, 1.4, 10.8, 12.9, 3.25, 3.7, gold); box(0, -0.7, 0.7, 11.4, 12.3, 3.7, 3.85, mul(belt, 0.6)); if (gear.more === 'pouch') for (const x of [2.6, -4.8]) { box(0, x, x + 2.2, 10, 12.2, 3.2, 4.5, mul(belt, 1.25)); box(0, x, x + 2.2, 11.4, 12.4, 3.3, 4.7, mul(belt, 0.8)); }
    if (gear.more === 'vials') [[2.2, [0.4, 1, 0.35]], [3.7, [0.9, 0.35, 0.95]], [-3.4, [0.35, 0.85, 1]], [-4.9, [1, 0.8, 0.25]]].forEach(([x, c]) => { box(0, x, x + 1.1, 10.4, 12, 3.3, 4.3, c); box(0, x + 0.2, x + 0.9, 12, 12.9, 3.5, 4.1, [0.55, 0.36, 0.2]); }); }
  const strap = tone('strap'); if (strap) for (let i = 0; i < 8; i++) { const x = 4.4 - i * 1.15; box(0, x - 1, x + 0.6, 19.6 - i, 20.8 - i, -3.2, 3.25, i === 4 ? [0.85, 0.68, 0.25] : strap); }
  const gem = tone('gem'); if (gem) { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) box(0, s * (3.2 - i) - 0.4, s * (3.2 - i) + 0.4, 19.6 - i * 0.7, 20.5 - i * 0.7, 3, 3.35, [0.95, 0.75, 0.25]); box(0, -1.2, 1.2, 16.5, 18.7, 3, 3.45, [0.8, 0.58, 0.18]); box(0, -0.75, 0.75, 16.95, 18.25, 3.45, 3.95, gem); box(0, 0.05, 0.5, 17.6, 18.05, 3.95, 4.05, [1, 1, 1]); }
  if (cloak) { for (const s of [-1, 1]) box(0, s * 4.3 - 0.8, s * 4.3 + 0.8, 19.2, 20.8, 2.9, 3.6, [0.95, 0.75, 0.25]); box(0, -5, 5, 20.2, 21.3, -3.9, -2.8, mul(cloak, 1.15)); }
  bend = null;
  // 무기와 방패: 그림의 점을 그대로. 검은 테두리는 무기에 붙은 것만, 옆 점의 색을 어둡게 해서
  const thing = (p, own, z, move) => { const keep = new Set(); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (lit(x, y) && own(x, y) && !(cloak && y > 17 && isCloak(col(x, y), cloak))) keep.add(y * N + x); if (keep.size < 10) return; const dx = move(keep); const inner = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([i, j]) => x + i >= 0 && x + i < N && keep.has((y + j) * N + x + i)).length; // 안쪽 점일수록 두껍고 밝게
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (!at(x, y)) continue; let c = null; let t = 0.5; if (!keep.has(y * N + x)) { if (lit(x, y)) continue; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!c && x + i >= 0 && x + i < N && keep.has((y + j) * N + x + i)) c = mul(col(x + i, y + j), 0.5); if (!c) continue; } if (!c) { const n = inner(x, y); t = [0.8, 0.8, 1, 1.15, 1.4][n]; c = mul(col(x, y), n > 3 ? 1.12 : 1); } box(p, 15 - x + dx, 16 - x + dx, 31 - y, 32 - y, z + 0.8 - t, z + 0.8 + t, c, { back: mul(c, 0.85), side: mul(c, 0.8) }); } };
  const held = (keep) => { let far = -1; for (const i of keep) if (i >= 14 * N && i < 19 * N) far = Math.max(far, i % N); return far < 0 ? 0 : Math.min(0, 7.6 - (16 - far)); }; // 손 높이에서 몸에 가장 가까운 점이 손 안에 오게
  thing(1, (x, y) => (y > 9 && y < 22 ? x < 7 : x < 11 && y < 30) && !(y > 9 && isSkin(col(x, y))) && !(y < 10 && x > 9) && !(y > 21 && x > 7), 1.2, held);
  const cut = SHIELD[id]; if (cut) thing(2, (x, y) => x >= cut[0] && y >= cut[1] && y < cut[2] && !isSkin(col(x, y)) && (id !== 'elio' || (col(x, y)[1] > 0.3 && col(x, y)[2] > 0.7)), 3, () => 1); else thing(2, (x, y) => x > 23 && y > 5 && y < 21 && !isSkin(col(x, y)), 1.2, () => 1.5);
  // 머리
  const y0 = NECK; let top = 9; const round = roll(0, 0, (y) => (y < y0 + 1 && y >= y0 ? 0.9 + (y - y0) * 0.1 : y > y0 + top ? 1 - Math.min(0.4, ((y - y0 - top) / 2.4) ** 2 * 0.4) : 1)); bend = { at: (x, y, z) => { const w = round.at(x, y, z); const r = HEAD_SIZE + (1 - HEAD_SIZE) * Math.max(0, Math.min(1, (y0 - y) / 1.2)); return [w[0] * r, y0 + (y - y0) * HEAD_SIZE, w[2] * r]; }, n: round.n }; // 머리에 붙는 것도 모두 HEAD_SIZE배. 목 아래로 내려온 머리카락·수염은 어깨 밖으로 나오게 둘레를 줄이지 않는다
  // 머리는 원통. top 위로는 둥글게 오므린다
  box(0, -2.6, 2.6, y0 - 0.6, y0, -2.6, 2.6, mul(skin, 0.85)); box(0, -4.4, 4.4, y0, y0 + 9, -4.4, 4.4, skin); const eye = hex(look.eye ?? '#1a1016'); const hairy = look.on.find(([k]) => ['hair', 'long', 'beard', 'nape'].includes(k)); const brow = mul(hex(hairy?.[1] ?? '#5a3a24'), 0.6); const F = (x0, x1, a, e, c, out = 0.15) => box(0, x0, x1, y0 + a, y0 + e, 4.4, 4.4 + out, c); const mood = gear.mood; const helm = look.on.some(([k]) => k === 'helm');
  if (!helm) {
    for (const s of [-1, 1]) { const at = (a, b) => (s > 0 ? [a, b] : [-b, -a]); if (look.eye) F(...at(1.1, 3.1), 3.9, 5.4, eye, 0.2); else { F(...at(1.1, 3.2), 3.5, 5.7, [0.97, 0.96, 0.94], 0.1); F(...at(1.2, 2.5), 3.5, 5.6, eye, 0.18); F(...at(1.3, 1.8), 4.9, 5.4, [1, 1, 1], 0.24); F(...at(2.7, 4), 2.3, 3.1, [Math.min(1, skin[0] * 1.02), skin[1] * 0.78, skin[2] * 0.74], 0.08); }
      const [bx, bw] = at(1, 3.4); if (mood === 'angry') { F(...at(0.8, 2.1), 5.6, 6.4, brow, 0.35); F(...at(2.1, 3.4), 6.1, 6.9, brow, 0.35); } else F(bx, bw, mood === 'calm' ? 5.9 : 6.2, mood === 'calm' ? 6.5 : 6.9, brow, 0.35); }
    F(-0.55, 0.55, 2.7, 3.9, mul(skin, 0.88), 0.7); // 코
    const lip = mul(skin, 0.5); if (mood === 'grin') { F(-1.8, 1.8, 0.9, 2.1, [0.35, 0.1, 0.1]); F(-1.5, 1.5, 1.5, 2.1, [1, 1, 1], 0.22); } else if (mood === 'smile') { F(-1.2, 1.2, 1.1, 1.6, lip); for (const s of [-1, 1]) F(s * 1.5 - 0.35, s * 1.5 + 0.35, 1.5, 2, lip); } else if (mood) F(-1.2, 1.2, 1.3, 1.8, lip);
    const mask = tone('mask'); if (mask) { box(0, -4.7, 4.7, y0 - 0.2, y0 + 3.1, -4.7, 4.7, mask); box(0, -4.75, 4.75, y0 + 1.2, y0 + 1.6, -4.8, 4.8, mul(mask, 0.75)); }
    if (gear.more === 'glasses') { for (const s of [-1, 1]) { const g = [0.9, 0.72, 0.25]; const c = s * 2.15; F(c - 1.5, c + 1.5, 5.8, 6.2, g, 0.6); F(c - 1.5, c + 1.5, 3, 3.4, g, 0.6); F(c - 1.5, c - 1.1, 3, 6.2, g, 0.6); F(c + 1.1, c + 1.5, 3, 6.2, g, 0.6); } F(-0.7, 0.7, 4.8, 5.2, [0.9, 0.72, 0.25], 0.6); }
  }
  const b = (x0, x1, a, e, z0, z1, c) => box(0, x0, x1, y0 + a, y0 + e, z0, z1, c, { back: mul(c, 0.88), side: mul(c, 0.92) }); const both = (x0, x1, ...r) => { b(x0, x1, ...r); b(-x1, -x0, ...r); };
  /** 머리카락: 가닥마다 길이와 밝기가 조금씩 다르게 */
  const strands = (c, low, front, fringe = true) => { const n = 8; const w = 10 / n; for (let i = 0; i < n; i++) { const x = -5 + i * w; const k = mul(c, [1, 0.86, 1.1, 0.92, 1.06, 0.84, 1.12, 0.9][i]); const j = ((i * 5) % 3) * 0.55; if (fringe) b(x, x + w, 8.4, 10 + j * 0.8, -4.8, 4.9, k); b(x, x + w, low + j, fringe ? 8.6 : 7.4, -4.9 - (i % 2) * 0.3, -3.6, k); if (fringe) b(x, x + w, 7.6 - (i < 5 ? j + 0.3 : j * 0.4), 8.6, 3.9, 4.9, k); } for (let i = 0; i < 4; i++) { const z = -4.6 + i * ((front + 4.6) / 4); both(4.4, 5.3, (low < 3 ? 1 : 4.2) + (i % 2) * 0.9, fringe ? 9 : 7.4, z, z + (front + 4.6) / 4, mul(c, [0.9, 1.08, 0.86, 1.04][i])); } };
  const cover = (c, low, front) => { b(-5, 5, 8.6, 10.6, -4.8, 4.8, c); b(-5, 5, low, 8.6, -4.8, -3.6, c); both(4.4, 5.1, low < 3 ? 1.5 : 4.5, 8.6, -4.8, front, c); b(-5, 5, 7, 8.6, 3.8, 4.8, c); };
  const DRESS = {
    nape: (c) => strands(c, 0, 0.6, false), hair: (c) => strands(c, 3, 2), long: (c) => strands(c, -4, 2.6), cap: (c) => { cover(c, 5, 1); b(-5.3, 5.3, 6.8, 8, -5, 5.1, mul(c, 0.72)); b(-0.7, 0.7, 8, 10.9, -4.9, 5, mul(c, 1.2)); if (gear.more === 'goggles') for (const s of [-1, 1]) { b(s * 2.2 - 1.6, s * 2.2 + 1.6, 7.2, 9.8, 4.9, 5.9, [0.35, 0.22, 0.12]); b(s * 2.2 - 1, s * 2.2 + 1, 7.7, 9.3, 5.9, 6.1, [0.5, 0.9, 1]); } },
    hood: (c, d) => { cover(c, -1, 4.8); b(-1.6, 1.6, 7.6, 10, -6.2, -4.4, c); b(-0.9, 0.9, 6.2, 8.6, -7.2, -5.8, mul(c, 0.85)); b(-0.35, 0.35, 5, 10.8, -4.95, 4.95, mul(c, 0.8)); b(-5.4, 5.4, -1, 0.8, -4.9, 4.9, d ?? mul(c, 0.8)); },
    witch: (c, d) => { b(-7.6, 7.6, 7.6, 8.8, -7.2, 7.2, c); b(-4.8, 4.8, 8.8, 10.2, -4.6, 4.6, d); b(-4.5, 4.5, 10.2, 12, -4.3, 4.3, c); b(-3, 3, 12, 14.2, -3.6, 2.4, c); b(-1.6, 1.6, 14.2, 16, -3.6, -0.4, c); cover(mul(c, 0.8), 3, -2); },
    hat: (c, d) => { b(-6.8, 6.8, 7.8, 8.9, -6.4, 6.4, c); b(-4.7, 4.7, 8.9, 9.9, -4.5, 4.5, d); b(-4.5, 4.5, 9.9, 12, -4.2, 4.2, c); b(4, 5, 9.4, 14, -2, 0, d); },
    helm: (c, d) => { b(-5, 5, 5.9, 10.4, -4.8, 4.8, c); b(-5, 5, 0, 3.5, -4.8, 4.8, c); b(-5, 5, 3.5, 5.9, -4.8, 2.4, mul(c, 0.9)); b(-4.5, 4.5, 3.5, 5.9, 2, 4.6, [0.07, 0.06, 0.1]); b(-0.6, 0.6, 0.5, 10.4, 4.6, 5.1, d ?? mul(c, 1.2)); if (d) b(-5.1, 5.1, 6, 7.4, -4.9, 4.95, d); },
    plume: (c) => { b(-1, 1, 10.4, 13.6, -4, 2.6, c); b(-1, 1, 6, 12.6, -6.4, -4, c); }, horns: (c) => { both(4.6, 6.8, 7, 8.8, -1, 1, c); both(5.8, 7, 8.8, 12, -0.8, 0.8, c); }, crown: (c) => { b(-4.9, 4.9, 9.6, 11.4, -4.7, 4.7, c); both(3, 4.9, 11.4, 13, 3.4, 4.7, c); both(3, 4.9, 11.4, 13, -4.7, -3.4, c); b(-1, 1, 11.4, 13.6, 3.4, 4.7, c); },
    band: (c) => b(-5.5, 5.5, 6.2, 7.6, -5.5, 5.5, c), beard: (c) => { for (let i = 0; i < 6; i++) { const x = -4.6 + i * 1.535; b(x, x + 1.535, [-1, -2.6, -4, -3.6, -2.4, -0.8][i], 2.4, 3.2, 5 + (i % 2) * 0.3, mul(c, [0.9, 1.08, 0.94, 1.1, 0.88, 1.04][i])); } b(-2.4, 2.4, 2, 2.9, 4, 5.4, mul(c, 1.15)); both(4.2, 4.9, 0, 5, -1, 4.6, c); }, lock: (c) => { for (let i = 0; i < 6; i++) b(2.8 + (i % 2) * 0.3, 4.6 + (i % 2) * 0.3, -5 + i * 2.05, -3 + i * 2.05, 3.9, 5, mul(c, i % 2 ? 0.86 : 1.06)); }, buns: (c) => both(4.8, 7.4, 4.6, 8.6, -1.8, 1.8, c), tail: (c) => { b(-1.2, 1.2, 5.6, 7.4, -7, -4.6, c); b(1, 3, 2.6, 6.4, -7.2, -5.6, c); },
  };
  for (const [kind, c, d] of look.on) { top = ['hair', 'long', 'cap', 'helm', 'hood', 'nape'].includes(kind) ? 8.6 : 99; DRESS[kind](hex(c), d && hex(d)); }
  bend = null;
  if (cloak) for (let i = 0; i < 11; i++) { // 망토: 어깨에서 엉덩이까지(걷는 다리가 등 뒤에서 보이게) 뻣뻣한 한 장. 세로 주름
    const w = Math.round(9 + Math.min(3, i * 0.35)) / 2; const z = -3.5 - i * 0.12; for (let k = 0; k < w * 2; k++) { const c = mul(cloak, [1, 0.86, 0.7, 0.88][k % 4] * (i > 9 ? 1.35 : 1)); box(5, k - w, k - w + 1, 20 - i, 21 - i, z - 0.9, z, c); } }
  return { data: new Float32Array(out), count: out.length / 10, hand: [8, 14.5] };
}
/** 떠다니는 방패·책: 그림 한 장을 도톰한 판으로 세운다 (가운데가 0) */
export function slab(pixels) {
  const out = []; const at = (x, y) => x >= 0 && y >= 0 && x < N && y < N && pixels[(y * N + x) * 4 + 3] > 127; const quad = (a, b, c, d, color, n) => { for (const v of [a, b, c, a, c, d]) out.push(...v, ...color, ...n, 0); }; const t = 1.6;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (at(x, y)) { const c = [0, 1, 2].map((k) => pixels[(y * N + x) * 4 + k] / 255); const x0 = 15 - x; const x1 = 16 - x; const y0 = 15 - y; const y1 = 16 - y; const e = mul(c, 0.7); quad([x0, y0, t], [x1, y0, t], [x1, y1, t], [x0, y1, t], c, [0, 0, 1]); quad([x1, y0, -t], [x0, y0, -t], [x0, y1, -t], [x1, y1, -t], mul(c, 0.8), [0, 0, -1]);
    if (!at(x - 1, y)) quad([x1, y0, t], [x1, y0, -t], [x1, y1, -t], [x1, y1, t], e, [1, 0, 0]); if (!at(x + 1, y)) quad([x0, y0, -t], [x0, y0, t], [x0, y1, t], [x0, y1, -t], e, [-1, 0, 0]); if (!at(x, y - 1)) quad([x0, y1, t], [x1, y1, t], [x1, y1, -t], [x0, y1, -t], c, [0, 1, 0]); if (!at(x, y + 1)) quad([x0, y0, -t], [x1, y0, -t], [x1, y0, t], [x0, y0, t], e, [0, -1, 0]); }
  return { data: new Float32Array(out), count: out.length / 10, hand: [0, 0] };
}
/** 조각마다 흔드는 각도(+면 위쪽 끝이 앞으로). walk = 걸음, amp = 걷는 정도, hit = 휘두르는 정도 0~1. 레고처럼 몸은 꼿꼿하고 팔다리만 어긋나게 */
export function swings(id, { walk = 0, amp = 0, hit = 0, time = 0 } = {}) {
  const long = HEROES[id]?.cls === 'mage'; const s = Math.sin(walk) * amp; const breath = Math.sin(time * 2.4) * 0.02; const leg = s * (long ? 0.52 : 0.72);
  return [0, hit * 1.7 + s * 0.32 + breath, -s * 0.5 - breath, -leg, leg, 0.04 + amp * 0.12 + breath, hit * 1.7 + s * 0.32 + breath];
}
/** 걸을 때 몸 전체: 디딜 때마다 톡톡 튀고(up) 디딘 발 쪽으로 기우뚱(roll) */
export const waddle = (walk, amp) => ({ up: Math.abs(Math.cos(walk)) * 1.2 * amp, roll: Math.cos(walk) * 0.03 * amp });
/** 위에서 볼 때 서는 방향: 위로 가면 뒷모습, 아래와 옆은 앞모습(옆은 비스듬히). a = 가는 쪽(0 = 위), up = 지금 뒷모습인지 */
export function topTurn(a, up) { const r = Math.atan2(Math.sin(a), Math.cos(a)); const away = Math.abs(r) < (up ? 1.3 : 1.05); return { up: away, yaw: away ? r * 0.7 : Math.sign(r || 1) * (Math.PI - Math.min(0.75, (Math.PI - Math.abs(r)) * 0.7)) }; }
