// 기물 그리기: 벽과 상자는 코드로 직접 그리고, 나무·동상·샘은 그림 한 장(atlas)에서. 부서질 때 조각이 튄다
const TAU = Math.PI * 2;
const LOOKS = {
  forest: { tree: [['d0', 1.9], ['d1', 1.8], ['d2', 1.9], ['d9', 1.8]], statue: [['d5', 1.5], ['d6', 1.5]], wall: ['#8a8f86', '#5c625a', '#3a4039'], leaf: '#5fae4a' },
  desert: { tree: [['e0', 1.7], ['e1', 1.7]], statue: [['e2', 1.5], ['e3', 1.6], ['e4', 1.5]], wall: ['#d9b978', '#a98549', '#6e5228'], leaf: '#8f9a4c' },
  lake: { tree: [['d0', 1.9], ['l0', 1.9], ['d2', 1.9]], statue: [['l1', 1.5], ['l2', 1.5]], wall: ['#8fa3a0', '#5d7472', '#394b4b'], leaf: '#4fa56a' },
  snow: { tree: [['n0', 1.9], ['n1', 1.9]], statue: [['m2', 1.5]], wall: ['#d6ecfb', '#90b6d6', '#5b82a6'], leaf: '#dff2ff' },
  rock: { tree: [['m0', 2.3], ['mine', 2.2]], statue: [['m3', 1.5], ['m1', 1.6]], wall: ['#a3937f', '#6f6151', '#433a30'], leaf: '#a09484' },
};
const DUST = { wall: '#b9b2a4', statue: '#b8bcc4', crate: '#c08a45', spring: '#ff8d8d' };

function block(c, x, y, [top, face, line]) {
  c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x - 15, y + 13, 31, 6);
  c.fillStyle = line; c.fillRect(x - 15, y - 20, 30, 36); c.fillStyle = top; c.fillRect(x - 13.5, y - 18.5, 27, 13); c.fillStyle = face; c.fillRect(x - 13.5, y - 4.5, 27, 19);
  c.fillStyle = line; c.fillRect(x - 13.5, y + 4, 27, 1.6); c.fillRect(x - 3, y - 4.5, 1.6, 8.5); c.fillRect(x + 5, y + 5.5, 1.6, 9); c.fillRect(x - 8, y + 5.5, 1.6, 9);
  c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(x - 13.5, y - 18.5, 27, 2);
}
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
    const color = DUST[e.kind] ?? LOOKS[map]?.leaf ?? '#8a6'; const n = this.bits.length > 90 ? 4 : 11;
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU; const v = 30 + Math.random() * 95; this.bits.push({ x: e.x, y: e.y - 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - 70, age: 0, size: 2 + Math.random() * 4, color: i % 3 ? color : '#5a4126' }); }
  }
  draw(c, world, map, left, top, vw, vh, time, dt) {
    this.shakes = this.shakes.filter((s) => (s.age += dt) < 0.25); if (!world.props) return; const list = [];
    world.props.each(map, left - 20, top - 20, left + vw + 20, top + vh + 40, (o) => { list.push(o); }); list.sort((a, b) => a.y - b.y);
    for (const o of list) {
      const s = this.shakes.find((q) => Math.abs(q.x - o.x) < 1 && Math.abs(q.y - o.y) < 1); const x = o.x + (s ? Math.sin(s.age * 90) * 3 * (1 - s.age * 4) : 0); const look = LOOKS[o.map] ?? LOOKS.forest;
      if (o.kind === 'wall') { block(c, x, o.y, look.wall); continue; }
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
