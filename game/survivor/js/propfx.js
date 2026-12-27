// 기물 그리기: 장벽과 상자는 코드로 직접 그리고, 나무·동상·샘은 그림 한 장(atlas)에서. 부서질 때 조각이 튄다
const TAU = Math.PI * 2;
const LOOKS = {
  forest: { tree: [['d0', 1.9], ['d1', 1.8], ['d2', 1.9], ['d9', 1.8]], statue: [['d5', 1.5], ['d6', 1.5]], leaf: '#5fae4a' },
  desert: { tree: [['e0', 1.7], ['e1', 1.7]], statue: [['e2', 1.5], ['e3', 1.6], ['e4', 1.5]], leaf: '#8f9a4c' },
  lake: { tree: [['d0', 1.9], ['l0', 1.9], ['d2', 1.9]], statue: [['l1', 1.5], ['l2', 1.5]], leaf: '#4fa56a' },
  snow: { tree: [['n0', 1.9], ['n1', 1.9]], statue: [['m2', 1.5]], leaf: '#dff2ff' },
  rock: { tree: [['m0', 2.3], ['boulder', 2.2]], statue: [['m3', 1.5], ['m1', 1.6]], leaf: '#a09484' },
  castle: { tree: [['k0', 1.45]], statue: [['k1', 1.5], ['k2', 1.5], ['k3', 1.5], ['e3', 1.6]], leaf: '#c07a3c' },
  dungeon: { tree: [['e5', 1.5], ['d3', 1.5]], statue: [['u0', 1.5], ['u1', 1.5], ['u2', 1.5]], leaf: '#b8a27a' },
};
const DUST = { statue: '#b8bcc4', crate: '#c08a45', spring: '#ff8d8d' };

// ───── 지역마다 다른 장벽 (사용자 요청 2026-12-27 "갑자기 성벽"): 하나하나가 이어져 보이게 폭 32쯤, 밑동은 y + 14
const poly = (c, color, ...pts) => { c.fillStyle = color; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
/** 울퉁불퉁한 돌 하나: 어두운 테두리 → 몸 → 빛 받는 윗면 */
function stone(c, x, y, w, h, [top, face, line], lean = 0) {
  const at = (g) => [[x - w - g, y], [x - w * 0.8 - g * 0.7, y - h * 0.62 - g * 0.5], [x - w * 0.25 + lean, y - h - g], [x + w * 0.5 + lean, y - h * 0.88 - g], [x + w + g, y - h * 0.4], [x + w * 0.85 + g * 0.6, y + g]];
  poly(c, line, ...at(1.6)); poly(c, face, ...at(0)); poly(c, top, [x - w * 0.78, y - h * 0.6], [x - w * 0.25 + lean, y - h], [x + w * 0.5 + lean, y - h * 0.88], [x + w * 0.2, y - h * 0.52]);
}
const shade = (c, x, y) => { c.fillStyle = 'rgba(0,0,0,.26)'; c.beginPath(); c.ellipse(x, y + 14, 18, 6, 0, 0, TAU); c.fill(); };
const WALLS = {
  /** 돌산: 돌무더기 */
  rock(c, x, y, n) { const col = ['#a3937f', '#6f6151', '#332b23']; const m = n % 2 ? 1 : -1; stone(c, x - 7 * m, y + 6, 11, 21 + (n % 4) * 3, col, 2 * m); stone(c, x + 8 * m, y + 11, 10, 17 + (n % 3) * 3, ['#b5a590', '#7d6e5c', '#332b23']); stone(c, x - 6 * m, y + 15, 8, 10, col); },
  /** 설산: 얼음 장벽 */
  snow(c, x, y, n) {
    const m = n % 2 ? 1 : -1; const spike = (sx, w, h, lean) => { poly(c, '#3f6f9c', [sx - w - 1.5, y + 15], [sx + lean, y - h - 2.5], [sx + w + 1.5, y + 15]); poly(c, '#8cc8ee', [sx - w, y + 14], [sx + lean, y - h], [sx + w, y + 14]); poly(c, '#d9f3ff', [sx - w, y + 14], [sx + lean, y - h], [sx - w * 0.1, y + 14]); poly(c, '#ffffff', [sx - w * 0.55, y + 4], [sx + lean, y - h], [sx - w * 0.3, y + 4]); };
    spike(x - 8 * m, 8, 17 + (n % 4) * 3, -3 * m); spike(x + 9 * m, 7, 13 + (n % 3) * 3, 4 * m); spike(x + m, 10, 22 + (n % 5) * 2, m); c.fillStyle = '#f4fbff'; c.beginPath(); c.ellipse(x, y + 14, 17, 4.5, 0, 0, TAU); c.fill();
  },
  /** 풀숲: 끝을 깎은 통나무 울타리, 덩굴 */
  forest(c, x, y, n) {
    for (let i = 0; i < 3; i++) { const lx = x - 11 + i * 11; const h = 20 + ((n + i * 5) % 4) * 2.5; poly(c, '#2f1c0c', [lx - 6, y + 15], [lx - 6, y - h], [lx, y - h - 9], [lx + 6, y - h], [lx + 6, y + 15]); c.fillStyle = '#8a5a2e'; c.fillRect(lx - 4.6, y - h, 9.2, h + 14); poly(c, '#d9a868', [lx - 4.6, y - h], [lx, y - h - 7], [lx + 4.6, y - h]); c.fillStyle = '#ab7540'; c.fillRect(lx - 4.6, y - h, 2.6, h + 14); }
    c.fillStyle = '#2f1c0c'; c.fillRect(x - 17, y - 9, 34, 5); c.fillStyle = '#c9a063'; c.fillRect(x - 17, y - 8, 34, 2.6);
    if (n % 3 === 0) { c.fillStyle = '#4f9a3c'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(x - 12 + i * 6, y + 6 - ((i * 7 + n) % 5) * 3, 3.6, 0, TAU); c.fill(); } }
  },
  /** 사막: 바람에 깎인 층층 사암, 가끔 선인장 */
  desert(c, x, y, n) {
    if (n % 4 === 1) { const arm = n % 2 ? 1 : -1; c.lineCap = 'round'; for (const [w, col] of [[12, '#1f4a22'], [8.5, '#5f9c48']]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x, y + 12); c.lineTo(x, y - 20); c.stroke(); c.lineWidth = w - 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 11 * arm, y - 3); c.lineTo(x + 11 * arm, y - 13); c.moveTo(x, y + 5); c.lineTo(x - 10 * arm, y + 3); c.lineTo(x - 10 * arm, y - 6); c.stroke(); } c.lineCap = 'butt'; c.fillStyle = '#ffd1e0'; c.fillRect(x - 2.5, y - 27, 5, 4); return; }
    let w = 17; const cols = ['#a8703a', '#d39a55', '#b97f45', '#e2b26c']; let top = y + 15; for (let i = 0; i < 4; i++) { const h = 8 + ((n + i * 3) % 3) * 1.6; const off = ((n * (i + 2)) % 5) - 2; c.fillStyle = '#5e3a1a'; c.fillRect(x - w - 1.4 + off, top - h - 1.4, w * 2 + 2.8, h + 2.8); c.fillStyle = cols[i]; c.fillRect(x - w + off, top - h, w * 2, h); c.fillStyle = 'rgba(255,240,200,.35)'; c.fillRect(x - w + off, top - h, w * 2, 2); top -= h; w -= 2 + (n % 2); }
  },
  /** 호수: 이끼 낀 쓰러진 통나무와 갈대 */
  lake(c, x, y, n) {
    c.strokeStyle = '#4c7a3a'; c.lineWidth = 2; for (let i = 0; i < 4; i++) { const lx = x - 12 + i * 8; const h = 22 + ((n + i * 7) % 4) * 3; c.beginPath(); c.moveTo(lx, y + 6); c.lineTo(lx + (i % 2 ? 2 : -2), y - h); c.stroke(); c.fillStyle = '#7a4a24'; c.fillRect(lx + (i % 2 ? 2 : -2) - 2, y - h - 3, 4, 9); }
    for (const [ly, r, off] of [[y + 8, 7.5, 0], [y - 4, 6.5, n % 2 ? 3 : -3]]) { c.fillStyle = '#2b1d12'; c.fillRect(x - 17 + off, ly - r - 1.4, 34, r * 2 + 2.8); c.fillStyle = '#7b5a3a'; c.fillRect(x - 17 + off, ly - r, 34, r * 2); c.fillStyle = '#6fae55'; c.fillRect(x - 17 + off, ly - r, 34, 4.4); c.fillStyle = '#c9a57a'; c.beginPath(); c.ellipse(x + 14 + off, ly, 4, r, 0, 0, TAU); c.fill(); c.strokeStyle = '#7b5a3a'; c.lineWidth = 1.2; c.beginPath(); c.ellipse(x + 14 + off, ly, 2, r * 0.5, 0, 0, TAU); c.stroke(); }
  },
  /** 성 내부: 요철이 있는 돌벽, 금실 두른 붉은 깃발 */
  castle(c, x, y, n) {
    c.fillStyle = '#1d1a26'; c.fillRect(x - 16.5, y - 20, 33, 36); c.fillRect(x - 16.5, y - 28, 12, 10); c.fillRect(x + 4.5, y - 28, 12, 10); c.fillStyle = '#8d8a99'; c.fillRect(x - 15, y - 18.5, 30, 33); c.fillRect(x - 15, y - 26.5, 9, 9); c.fillRect(x + 6, y - 26.5, 9, 9);
    c.fillStyle = '#b6b3c2'; c.fillRect(x - 15, y - 26.5, 9, 2.6); c.fillRect(x + 6, y - 26.5, 9, 2.6); c.fillRect(x - 6, y - 18.5, 12, 2.4); c.fillStyle = '#5b5868'; for (let i = 0; i < 3; i++) { c.fillRect(x - 15, y - 8 + i * 8, 30, 1.6); c.fillRect(x + (i % 2 ? -7 : 3), y - 15 + i * 8, 1.6, 7); }
    if (n % 3 === 0) { poly(c, '#5a0f18', [x - 8, y - 17], [x + 8, y - 17], [x + 8, y + 9], [x, y + 3], [x - 8, y + 9]); poly(c, '#b32634', [x - 6.6, y - 16], [x + 6.6, y - 16], [x + 6.6, y + 6], [x, y + 1], [x - 6.6, y + 6]); c.fillStyle = '#e3b750'; c.fillRect(x - 8, y - 18, 16, 2.4); c.beginPath(); c.arc(x, y - 8, 3, 0, TAU); c.fill(); }
  },
  /** 지하 던전: 거칠고 이끼 낀 벽돌, 쇠창살, 횃불 */
  dungeon(c, x, y, n, time = 0) {
    c.fillStyle = '#0d0e18'; c.fillRect(x - 16.5, y - 24, 33, 40); c.fillStyle = '#4f5268'; c.fillRect(x - 15, y - 22.5, 30, 37); c.fillStyle = '#6e728c'; c.fillRect(x - 15, y - 22.5, 30, 4);
    if (n % 3 === 1) { c.fillStyle = '#0a0b13'; c.fillRect(x - 10, y - 15, 20, 24); c.fillStyle = '#8b8fa6'; for (let i = 0; i < 4; i++) c.fillRect(x - 8.5 + i * 5, y - 15, 2.4, 24); c.fillRect(x - 10, y - 5, 20, 2.2); }
    else { c.fillStyle = '#2c2e40'; for (let i = 0; i < 4; i++) { c.fillRect(x - 15, y - 13 + i * 7.5, 30, 1.8); c.fillRect(x + ((i + n) % 2 ? -8 : 4), y - 19 + i * 7.5, 1.8, 7); } }
    c.fillStyle = '#5c8f45'; for (let i = 0; i < 4; i++) c.fillRect(x - 15 + ((i * 9 + n * 5) % 27), y - 22.5, 4, 3 + ((i + n) % 3) * 2);
    if (n % 5 === 0) { const f = Math.sin(time * 11 + n + x) * 1.5; c.fillStyle = `rgba(255,150,50,${0.2 + f * 0.02})`; c.beginPath(); c.arc(x, y - 14, 24 + f, 0, TAU); c.fill(); c.fillStyle = '#3b2412'; c.fillRect(x - 2, y - 10, 4, 14); poly(c, '#ff7a1e', [x - 5, y - 9], [x + f, y - 24 - f], [x + 5, y - 9]); poly(c, '#ffe27a', [x - 2.6, y - 9], [x + f * 0.5, y - 17 - f], [x + 2.6, y - 9]); }
  },
};
const WALL_DUST = { castle: '#b6b3c2', dungeon: '#6e728c', rock: '#a3937f', snow: '#d9f3ff', forest: '#ab7540', desert: '#d39a55', lake: '#7b5a3a' };
function crate(c, x, y) {
  c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(x, y + 13, 15, 5, 0, 0, TAU); c.fill();
  c.fillStyle = '#2b1808'; c.fillRect(x - 13, y - 13, 26, 27); c.fillStyle = '#c58f4a'; c.fillRect(x - 11.5, y - 11.5, 23, 7); c.fillStyle = '#9b6630'; c.fillRect(x - 11.5, y - 3.5, 23, 16);
  c.strokeStyle = '#d9a760'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(x - 10, y - 2); c.lineTo(x + 10, y + 11); c.moveTo(x + 10, y - 2); c.lineTo(x - 10, y + 11); c.stroke(); c.strokeStyle = '#2b1808'; c.lineWidth = 1; c.strokeRect(x - 11.5, y - 3.5, 23, 16);
}

export class PropArt {
  constructor(sprite) { this.sprite = sprite; this.shakes = []; this.bits = []; }
  /** 맞거나 부서진 일 */
  add(e, map) {
    if (e.type === 'chip') { this.shakes.push({ x: e.x, y: e.y, age: 0 }); return; }
    const color = DUST[e.kind] ?? (e.kind === 'wall' ? WALL_DUST[map] ?? '#b9b2a4' : LOOKS[map]?.leaf) ?? '#8a6'; const n = this.bits.length > 90 ? 4 : 11;
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU; const v = 30 + Math.random() * 95; this.bits.push({ x: e.x, y: e.y - 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - 70, age: 0, size: 2 + Math.random() * 4, color: i % 3 ? color : '#5a4126' }); }
  }
  draw(c, world, map, left, top, vw, vh, time, dt) {
    this.shakes = this.shakes.filter((s) => (s.age += dt) < 0.25); if (!world.props) return; const list = [];
    world.props.each(map, left - 20, top - 20, left + vw + 20, top + vh + 40, (o) => { list.push(o); }); list.sort((a, b) => a.y - b.y);
    for (const o of list) {
      const s = this.shakes.find((q) => Math.abs(q.x - o.x) < 1 && Math.abs(q.y - o.y) < 1); const x = o.x + (s ? Math.sin(s.age * 90) * 3 * (1 - s.age * 4) : 0); const look = LOOKS[o.map] ?? LOOKS.forest;
      if (o.kind === 'wall') { shade(c, x, o.y); (WALLS[o.map] ?? WALLS.forest)(c, x, o.y, o.look, time); continue; }
      if (o.kind === 'crate') { crate(c, x, o.y); continue; }
      const [name, scale] = o.kind === 'spring' ? ['d8', 1.35] : look[o.kind][o.look % look[o.kind].length]; const up = 32 * scale * 0.5 - o.r; // 밑동이 막히는 자리에 오게
      if (o.kind === 'spring') { c.fillStyle = `rgba(255,120,130,${0.2 + 0.1 * Math.sin(time * 4)})`; c.beginPath(); c.arc(o.x, o.y, 30, 0, TAU); c.fill(); }
      c.fillStyle = 'rgba(0,0,0,.26)'; c.beginPath(); c.ellipse(x, o.y + o.r * 0.7, o.r * 1.15, o.r * 0.5, 0, 0, TAU); c.fill(); this.sprite(name, x, o.y - up, { scale });
      if (o.kind === 'spring') { c.fillStyle = '#ffe3e3'; c.fillRect(x - 5, o.y - 36 + Math.sin(time * 3) * 2, 10, 3.4); c.fillRect(x - 1.7, o.y - 39.3 + Math.sin(time * 3) * 2, 3.4, 10); }
    }
  }
  /** 튀는 조각 (몬스터 위) */
  drawBits(c, dt) {
    this.bits = this.bits.filter((b) => (b.age += dt) < 0.55);
    for (const b of this.bits) { b.vy += 320 * dt; b.x += b.vx * dt; b.y += b.vy * dt; c.globalAlpha = 1 - b.age / 0.55; c.fillStyle = b.color; c.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size); } c.globalAlpha = 1;
  }
}
/** 기물이 있는 땅에서는 부딪힐 것처럼 보이는 나무·동상을 바닥 장식에서 뺀다 */
export const LOW_DECO = new Set(['d7', 'e1', 'n2', 'n4', 'm0', 'b0', 'b1']);
