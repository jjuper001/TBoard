// 맞는 순간의 연출 (사용자 요청 2026-12-28 "이펙트좀 수정해줘 너무 밋밋해", 참고한 릴스의 느낌만 보고 새로 만듦. 남의 코드·파일은 쓰지 않음)
//   베인 자국 · 충격 고리 · 뒤로 휘청 · 색 갈라짐 · 튀는 조각 · 집중선. 보이는 것만이고 규칙·피해는 그대로. DOM 없음 (캔버스 c를 받아 그린다)
// 화면을 가리지 않게: 하나는 0.3초 안에 끝나고, 같은 자리는 잠깐 쉬고, 한꺼번에 나오는 수를 제한한다(기술이 많아지거나 느린 기기면 더 적게)
const TAU = Math.PI * 2;

/** 무기마다 맞는 모습: [모양, 색, 둘째 색]. 번호로 보내므로(codec.js) 새 것은 맨 뒤에 */
export const HITS = [
  ['ring', '#ffd257', '#7ff0c0'],   // 0 둔한 충격·그 밖
  ['slash', '#ffffff', '#ffe9b8'],  // 1 베기
  ['slash', '#eafff0', '#8dffb0'],  // 2 도적의 짧은 날
  ['ring', '#fff27a', '#8fd8ff'],   // 3 번개
  ['ring', '#ff9a2e', '#ff4b2b'],   // 4 불
  ['ring', '#bff0ff', '#5fb8ff'],   // 5 얼음
  ['ring', '#b6ff5c', '#4fbf4a'],   // 6 독
  ['ring', '#e6a8ff', '#8fa6ff'],   // 7 마법
  ['ring', '#fff3b0', '#ffd257'],   // 8 빛
];
const LOOK = { whip: 1, axe: 1, spear: 1, knife: 2, scythe: 2, bow: 2, bolt: 3, fire: 4, trail: 4, mine: 4, ice: 5, poison: 6, wand: 7, book: 7, beam: 7, spirit: 7, aura: 8, hammer: 0 };
export const hitLook = (id) => LOOK[id] ?? 0;
export const hasLook = (id) => Object.hasOwn(LOOK, id);

/** most = 한꺼번에 보이는 수 (기술이 가장 많을 때 few까지 준다), gap = 같은 자리를 쉬는 초, tilt = 휘청이는 각도(보통·정예·보스) */
export const HIT = { most: 16, few: 6, life: 0.3, gap: 0.26, tilt: [0.35, 0.2, 0.07], sway: 0.6, again: 0.4, split: 0.15, bits: 70 };

/** 휘청: 0.05초에 뒤로 젖혀졌다가 0.6초까지 흔들리며 바로 선다 (0~1에 각도를 곱한다) */
export const sway = (age) => (age < 0 || age >= HIT.sway ? 0 : age < 0.05 ? age / 0.05 : Math.cos((age - 0.05) * 20) * Math.exp(-(age - 0.05) * 6.5) * (1 - age / HIT.sway) ** 0.4);

export class Hits {
  constructor() { this.clear(); }
  clear() { this.list = []; this.bits = []; this.moves = new Map(); this.focus = null; this.split = 0; }

  /** 맞은 일 하나. load = 기술이 많은 정도(0~1), busy = 느린 기기 */
  hit({ x, y, r = 10, look = 0 }, load = 0, busy = false) {
    const most = Math.round((HIT.most + (HIT.few - HIT.most) * load) * (busy ? 0.6 : 1)); if (this.list.length >= most) return false;
    const cy = y + r; if (this.list.some((o) => o.age < HIT.gap && Math.abs(o.x - x) < 16 && Math.abs(o.y - cy) < 16)) return false;
    const [shape, color, second] = HITS[look] ?? HITS[0]; const size = Math.min(46, 13 + r * 1.15);
    this.list.push({ x: x + (Math.random() - 0.5) * r * 0.5, y: cy + (Math.random() - 0.5) * r * 0.5, size, shape, color, second, age: 0, a: (Math.random() < 0.5 ? 0.75 : 2.4) + (Math.random() - 0.5) * 0.7 }); return true;
  }
  /** 조각이 튄다 */
  burst(x, y, n, colors, power = 1) {
    for (let i = 0; i < n && this.bits.length < HIT.bits; i++) { const a = Math.random() * TAU; const v = (45 + Math.random() * 110) * power; this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - 50 * power, size: 2 + Math.random() * 2.6 * power, color: colors[i % colors.length], age: 0, life: 0.28 + Math.random() * 0.22 }); }
  }
  /** 집중선: 큰 것이 쓰러질 때 */
  lines(x, y, life) { if (!this.focus || this.focus.life - this.focus.age < life) this.focus = { x, y, age: 0, life }; }

  /** 몬스터 하나가 지금 어떻게 휘청이나: { rot, x 밀린 만큼, white 하얀 정도, split 색 갈라짐 0~1 }. px = 때린 쪽(내 자리) */
  move(e, px) {
    let m = this.moves.get(e.id); const hit = e.flash > 0;
    if (hit && !e.fixed && !(e.freeze > 0) && (!m || m.age > HIT.again)) { m = { age: 0, way: e.x >= px ? 1 : -1, split: !m || m.rest <= 0, rest: 0.9 }; if (!m.split) m.rest = this.moves.get(e.id).rest; this.moves.set(e.id, m); }
    if (!m) return hit ? { rot: 0, x: 0, white: 0.45, split: 0 } : null;
    const rot = sway(m.age) * HIT.tilt[e.boss ? 2 : e.elite ? 1 : 0] * m.way;
    return { rot, x: rot * 11 * (e.scale ?? 1), white: m.age < 0.05 ? 0.85 : hit ? 0.4 : 0, split: m.split && (e.boss || e.elite) ? Math.max(0, 1 - m.age / HIT.split) : 0 };
  }

  step(dt) {
    this.split = Math.max(0, this.split - dt);
    for (const o of this.list) o.age += dt; this.list = this.list.filter((o) => o.age < HIT.life);
    for (const b of this.bits) { b.age += dt; b.vy += 300 * dt; b.x += b.vx * dt; b.y += b.vy * dt; } this.bits = this.bits.filter((b) => b.age < b.life);
    for (const [id, m] of this.moves) { m.age += dt; m.rest -= dt; if (m.age > 1.2) this.moves.delete(id); }
    if (this.focus && (this.focus.age += dt) >= this.focus.life) this.focus = null;
  }

  /** 몬스터 위에 그린다 */
  draw(c) {
    for (const o of this.list) (o.shape === 'slash' ? slash : ring)(c, o, o.age / HIT.life);
    for (const b of this.bits) { c.globalAlpha = Math.min(1, 2 * (1 - b.age / b.life)); c.fillStyle = 'rgba(10,8,18,.7)'; c.fillRect(b.x - b.size / 2 - 0.8, b.y - b.size / 2 - 0.8, b.size + 1.6, b.size + 1.6); c.fillStyle = b.color; c.fillRect(b.x - b.size / 2, b.y - b.size / 2, b.size, b.size); } c.globalAlpha = 1;
  }
  /** 화면 좌표로, 맨 위에. 가운데(내 둘레)는 비워 둔다. 두 장면마다 다시 그은 듯이 떨린다 */
  drawLines(c, w, h, at) {
    const f = this.focus; if (!f) return; const { x, y } = at(f); const far = Math.hypot(w, h); const seed = Math.floor(f.age * 30); const near = Math.min(w, h) * 0.36;
    c.save(); c.globalAlpha = 0.8 * Math.min(1, 2.2 * (1 - f.age / f.life)); c.fillStyle = '#fff4d6'; c.beginPath();
    for (let i = 0; i < 14; i++) { const q = Math.abs(Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453) % 1; const a = ((i + (q - 0.5) * 0.7) / 14) * TAU; const wide = 0.018 + q * 0.03; const from = near * (1 + q * 0.45); c.moveTo(x + Math.cos(a) * from, y + Math.sin(a) * from); c.lineTo(x + Math.cos(a - wide) * far, y + Math.sin(a - wide) * far); c.lineTo(x + Math.cos(a + wide) * far, y + Math.sin(a + wide) * far); c.closePath(); }
    c.fill(); c.restore();
  }
}

/** 베인 자국: 순식간에 가로질러 그어지고 가늘어지며 사라진다 */
function slash(c, o, k) {
  const grow = Math.min(1, o.age / 0.04); const thin = (1 - k) ** 1.4; const L = o.size * 1.25; const from = -L; const to = -L + 2 * L * grow; const bow = o.size * 0.34;
  const arc = (wide) => { c.beginPath(); c.moveTo(from, 0); c.quadraticCurveTo((from + to) / 2, -bow - wide, to, 0); c.quadraticCurveTo((from + to) / 2, -bow + wide, from, 0); c.closePath(); };
  c.save(); c.translate(o.x, o.y + bow * 0.5); c.rotate(o.a); c.globalAlpha = Math.min(1, thin * 1.6); const w = o.size * 0.3 * thin;
  arc(w + 2.2); c.fillStyle = 'rgba(12,8,22,.6)'; c.fill(); arc(w + 0.9); c.fillStyle = o.second; c.fill(); arc(w * 0.6); c.fillStyle = o.color; c.fill();
  if (k > 0.1 && k < 0.75) for (const s of [-1, 1]) { const t = s * L * (0.5 + k * 0.7); c.fillStyle = o.color; c.fillRect(t - 1.3, -bow * 0.6 - k * 9, 2.6, 2.6); } // 끝에서 튀는 점
  c.restore();
}
/** 충격 고리: 처음엔 이어진 고리, 곧 네모난 점으로 흩어지며 퍼진다. 안쪽에 둘째 색 고리가 뒤따르고 바닥에 먼지 */
function ring(c, o, k) {
  const q = Math.min(1, o.age / 0.22); const R = o.size * (0.3 + 1.0 * Math.sqrt(q)); c.globalAlpha = Math.min(1, 1.7 * (1 - k));
  if (q < 0.4) { c.lineWidth = 5.2 * (1 - q); c.strokeStyle = 'rgba(12,8,22,.5)'; c.beginPath(); c.arc(o.x, o.y, R, 0, TAU); c.stroke(); c.lineWidth = 3.4 * (1 - q); c.strokeStyle = o.color; c.stroke(); } else dots(c, o.x, o.y, R, 18, 3.2 * (1.25 - k), o.color, o.a);
  if (q > 0.2) dots(c, o.x, o.y, R * 0.58, 11, 2.7 * (1.2 - k), o.second, o.a + 0.2);
  c.fillStyle = 'rgba(240,226,200,.75)'; for (const s of [-1, 1]) { c.globalAlpha = 0.7 * (1 - k); c.fillRect(o.x + s * o.size * (0.5 + k * 0.8) - 2, o.y + o.size * 0.62 - k * 4, 4 * (1 - k * 0.5), 2.6); } c.globalAlpha = 1;
}
function dots(c, x, y, r, n, size, color, turn) { c.fillStyle = color; for (let i = 0; i < n; i++) { const a = turn + (i / n) * TAU; c.fillRect(Math.round(x + Math.cos(a) * r - size / 2), Math.round(y + Math.sin(a) * r - size / 2), size, size); } }
