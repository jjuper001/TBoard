// 달려라, 모찌! 그리기 (캔버스). 그림 파일 없이 모두 코드로 그린다. run을 읽기만 한다
import { STAGES, HEROES, BODY, FEVER } from './data.js?v=7213fb1d';
import { ropeEnd, REST } from './run.js?v=7213fb1d';

const TAU = Math.PI * 2;
const hash = (n) => { const k = Math.sin(n * 127.1) * 43758.5; return k - Math.floor(k); };
const mixHex = (a, b, k) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const x = p(a); const y = p(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`; };
const LINE = '#4a2f2a';

/** 떡 친구 한 명. pose: run | jump | slide | hang | hurt | idle. (0, 0) = 발밑 가운데, 위가 - */
export function drawHero(c, id, pose, t, { flash = false } = {}) {
  const h = HEROES[id]; const stride = Math.sin(t * 22); c.save(); c.lineJoin = c.lineCap = 'round'; c.lineWidth = 3; c.strokeStyle = LINE;
  const limb = (x0, y0, x1, y1, w = 5) => { c.lineWidth = w + 3; c.strokeStyle = LINE; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.lineWidth = w; c.strokeStyle = h.body; c.stroke(); c.lineWidth = 3; c.strokeStyle = LINE; };
  const wide = pose === 'slide' ? 25 : 19; const tall = pose === 'slide' ? 11 : 17; const cy = pose === 'slide' ? -13 : pose === 'hang' ? -22 : -27 - (pose === 'run' ? Math.abs(stride) * 3 : pose === 'idle' ? Math.sin(t * 4) * 1.5 : 0);
  if (pose === 'run') { limb(-6, cy + 12, -6 + stride * 11, -2 - Math.max(0, -stride) * 7); limb(6, cy + 12, 6 - stride * 11, -2 - Math.max(0, stride) * 7); limb(-15, cy, -22 - stride * 6, cy + 5 - stride * 7, 4); }
  else if (pose === 'jump') { limb(-7, cy + 12, -14, cy + 19); limb(7, cy + 12, 14, cy + 15); limb(-15, cy - 2, -25, cy - 13, 4); }
  else if (pose === 'hang') { const k = Math.sin(t * 9) * 5; limb(-6, cy + 13, -10 + k, cy + 25); limb(6, cy + 13, 4 + k, cy + 26); limb(-9, cy - 11, -4, -BODY.hand, 4); limb(9, cy - 11, 5, -BODY.hand, 4); }
  else if (pose === 'slide') { limb(14, cy + 6, 29, cy + 9); limb(8, cy + 8, 23, cy + 12); }
  else { limb(-7, cy + 12, -8, -2); limb(7, cy + 12, 8, -2); limb(-15, cy + 2, -22, cy + 9, 4); }
  // 몸: 말랑한 떡
  const squash = pose === 'run' ? 1 + stride * 0.04 : 1; c.beginPath(); c.ellipse(0, cy, wide * squash, tall / squash, 0, 0, TAU); c.fillStyle = flash ? '#fff' : h.body; c.fill();
  if (h.stripes && !flash) { c.save(); c.clip(); h.stripes.forEach((col, i) => { c.fillStyle = col; c.fillRect(-30, cy - tall + (i * tall * 2) / 4, 60, tall / 2 + 1); }); c.restore(); }
  c.beginPath(); c.ellipse(0, cy, wide * squash, tall / squash, 0, 0, TAU); c.stroke();
  c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.ellipse(-wide * 0.42, cy - tall * 0.48, wide * 0.26, tall * 0.18, -0.5, 0, TAU); c.fill();
  // 콩고물·잎·꿀 장식
  if (id === 'injeol') { c.fillStyle = '#fbe7b5'; for (let i = 0; i < 9; i++) c.fillRect(-14 + hash(i) * 28, cy - 13 + hash(i + 20) * 16, 2.5, 2.5); }
  if (id === 'ssuk') { c.fillStyle = '#4f9a4a'; c.beginPath(); c.ellipse(4, cy - tall - 5, 7, 3.6, -0.6, 0, TAU); c.fill(); c.lineWidth = 2; c.stroke(); }
  if (id === 'honey') { c.fillStyle = '#ffdf7a'; c.beginPath(); c.moveTo(-12, cy - tall + 3); c.quadraticCurveTo(0, cy - tall - 7, 12, cy - tall + 3); c.quadraticCurveTo(9, cy - 4, 6, cy - 9); c.quadraticCurveTo(1, cy - 1, -4, cy - 9); c.quadraticCurveTo(-9, cy - 4, -12, cy - tall + 3); c.fill(); }
  if (id === 'pat') { c.fillStyle = '#5b2a35'; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(-13 + i * 5, cy - 10 + (i % 2) * 4, 2, 0, TAU); c.fill(); } }
  // 얼굴
  const ex = pose === 'slide' ? 8 : 5; const ey = cy - 1; c.fillStyle = LINE;
  if (pose === 'hurt') { c.lineWidth = 2.4; for (const x of [ex - 6, ex + 7]) { c.beginPath(); c.moveTo(x - 3, ey - 3); c.lineTo(x + 3, ey + 3); c.moveTo(x + 3, ey - 3); c.lineTo(x - 3, ey + 3); c.stroke(); } c.beginPath(); c.arc(ex + 1, ey + 8, 3, Math.PI, 0); c.stroke(); }
  else { const blink = Math.sin(t * 1.7) > 0.985 ? 0.15 : 1; for (const x of [ex - 6, ex + 7]) { c.beginPath(); c.ellipse(x, ey, 2.5, 3.6 * blink, 0, 0, TAU); c.fill(); } c.fillStyle = '#fff'; for (const x of [ex - 7, ex + 6]) { c.beginPath(); c.arc(x + 0.6, ey - 1.4, 1, 0, TAU); c.fill(); }
    c.fillStyle = h.cheek; for (const x of [ex - 11, ex + 12]) { c.beginPath(); c.ellipse(x, ey + 5, 3.2, 2, 0, 0, TAU); c.fill(); } c.lineWidth = 2; c.beginPath(); if (pose === 'idle' || pose === 'run') { c.arc(ex + 0.5, ey + 3.5, 3, 0.2, Math.PI - 0.2); c.stroke(); } else { c.fillStyle = '#c4504f'; c.ellipse(ex + 0.5, ey + 6, 3, 3.6, 0, 0, TAU); c.fill(); c.stroke(); } }
  c.restore();
}

function star(c, x, y, r, n = 5, inner = 0.5, turn = -Math.PI / 2) { c.beginPath(); for (let i = 0; i < n * 2; i++) { const a = turn + (i / (n * 2)) * TAU; const q = i % 2 ? r * inner : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); }

export class Renderer {
  constructor(canvas) { this.canvas = canvas; this.c = canvas.getContext('2d', { alpha: false }); this.reset(); }
  reset() { this.time = 0; this.bits = []; this.words = []; this.shake = 0; this.trail = []; this.hurtFor = 0; this.lift = 0; }
  resize(w, h) { this.dpr = Math.min(2, window.devicePixelRatio || 1); this.w = w; this.h = h; this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr); this.zoom = h < w ? Math.min(w / 600, h / 360) : Math.min(w / 500, h / 560); this.floor = h < w ? h * 0.8 : h * 0.7; }

  puff(x, y, n, color, v = 90, life = 0.45, size = 5) { for (let i = 0; i < n && this.bits.length < 260; i++) { const a = Math.random() * TAU; const q = v * (0.3 + Math.random()); this.bits.push({ x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q + v * 0.4, age: 0, life: life * (0.6 + Math.random() * 0.8), color: Array.isArray(color) ? color[i % color.length] : color, size: size * (0.5 + Math.random()) }); } }
  word(text, x, y, color = '#fff', size = 22, life = 0.9) { this.words.push({ text, x, y, color, size, life, age: 0 }); }
  take(events, run) {
    const { dust } = run.h;
    for (const e of events) {
      if (e.type === 'jump') this.puff(e.x, 4, 7, dust, 80); else if (e.type === 'again') { this.puff(e.x, e.y + 6, 9, ['#fff', dust], 110); }
      else if (e.type === 'land') this.puff(e.x, 3, 5, dust, 60, 0.3); else if (e.type === 'candy') this.puff(e.x, e.y, 3, ['#fff3b0', '#ffc9de'], 70, 0.3, 4);
      else if (e.type === 'grab' || e.type === 'swing') { this.puff(e.x, e.y + BODY.hand, 8, '#fff', 90, 0.3, 4); } else if (e.type === 'perfect') { this.word('완벽해요!', e.x + 40, e.y + 80, '#fff27a', 28); this.puff(e.x, e.y + 30, 22, ['#fff27a', '#fff', '#ff9fc6'], 230, 0.6, 7); }
      else if (e.type === 'hit') { this.shake = 0.3; this.hurtFor = 0.45; this.puff(e.x, e.y + 25, 16, ['#ff6b6b', '#fff'], 200, 0.5, 7); } else if (e.type === 'fall') { this.shake = 0.25; }
      else if (e.type === 'smash') { this.shake = Math.max(this.shake, 0.12); this.puff(e.x, e.y, 18, ['#b98a62', '#fff', '#ffd35a'], 280, 0.6, 9); this.word('+100', e.x, 90, '#fff'); }
      else if (e.type === 'fever') { this.puff(e.x, e.y + 25, 50, ['#fff27a', '#ff9fc6', '#9fe0ff', '#fff'], 380, 0.9, 9); }
      else if (e.type === 'potion') { this.word('체력 회복!', e.x + 20, e.y + 50, '#9dffb0', 22); this.puff(e.x, e.y, 14, ['#9dffb0', '#fff'], 150); } else if (e.type === 'power') { this.word({ magnet: '자석!', giant: '왕떡!', turbo: '번개 질주!' }[e.kind], e.x + 40, e.y + 70, '#ffe27a', 28, 1.1); this.puff(e.x, e.y, 24, ['#ffe27a', '#fff'], 240, 0.6, 7); }
    }
  }

  back(run, cam) { // 하늘과 겹겹의 풍경 (멀수록 천천히)
    const { c, w, h, floor } = this; const n = STAGES.length; const at = run.t / 32; const i = Math.floor(at); const k = Math.max(0, (at - i - 0.93) / 0.07); const A = STAGES[i % n]; const B = STAGES[(i + 1) % n]; const col = (f) => mixHex(f(A), f(B), k); const now = k > 0.5 ? B : A;
    const g = c.createLinearGradient(0, 0, 0, floor); g.addColorStop(0, col((s) => s.sky[0])); g.addColorStop(1, col((s) => s.sky[1])); c.fillStyle = g; c.fillRect(0, 0, w, h);
    const night = now.deco === 'lamp'; c.fillStyle = night ? '#fff6cf' : 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(w * 0.78, floor * 0.24, night ? 34 : 28, 0, TAU); c.fill(); if (night) { c.fillStyle = '#fff'; for (let s = 0; s < 40; s++) { c.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(this.time * 2 + s)); c.fillRect(hash(s) * w, hash(s + 50) * floor * 0.6, 2, 2); } c.globalAlpha = 1; }
    c.fillStyle = 'rgba(255,255,255,.7)'; for (let s = 0; s < 6; s++) { const x = ((hash(s + 7) * w * 1.6 - cam * 0.05 * (1 + (s % 3) * 0.4)) % (w * 1.4) + w * 1.4) % (w * 1.4) - w * 0.2; const y = floor * (0.1 + hash(s + 3) * 0.4); const r = 14 + hash(s) * 14; for (const [dx, q] of [[-1.1, 0.7], [0, 1], [1.1, 0.75]]) { c.beginPath(); c.arc(x + dx * r, y, r * q, 0, TAU); c.fill(); } }
    const hill = (color, speed, base, amp, step) => { c.fillStyle = color; c.beginPath(); c.moveTo(0, floor + 4); for (let x = 0; x <= w + 12; x += 12) { const q = (x + cam * speed) / step; c.lineTo(x, floor - base - amp * (Math.sin(q) + 0.5 * Math.sin(q * 2.3 + 1))); } c.lineTo(w + 12, floor + 4); c.closePath(); c.fill(); };
    hill(col((s) => s.far), 0.12, floor * 0.2, floor * 0.07, 150); hill(col((s) => s.mid), 0.28, floor * 0.09, floor * 0.045, 95);
    const gap = 150; const off = cam * 0.5; const z = Math.max(0.8, this.zoom * 1.5); // 가까운 꾸미기
    for (let s = Math.floor(off / gap) - 1; s < (off + w) / gap + 1; s++) { const x = s * gap + hash(s) * 90 - off; c.save(); c.translate(x, floor); c.scale(z, z); this.deco(now.deco, s); c.restore(); }
    return { ground: col((s) => s.ground), top: col((s) => s.top) };
  }
  deco(kind, s) {
    const { c } = this; const q = hash(s + 11); c.lineWidth = 2;
    if (kind === 'flower') { c.fillStyle = '#5aa24f'; c.beginPath(); c.arc(0, -4, 20 + q * 14, Math.PI, 0); c.fill(); for (let i = 0; i < 4; i++) { const x = -18 + i * 12; const y = -12 - hash(s + i) * 12; c.fillStyle = ['#ff9fc6', '#fff27a', '#fff', '#ffb38a'][(i + s % 4 + 4) % 4]; for (let j = 0; j < 5; j++) { c.beginPath(); c.arc(x + Math.cos(j * 1.26) * 3.4, y + Math.sin(j * 1.26) * 3.4, 2.4, 0, TAU); c.fill(); } } }
    else if (kind === 'house') { c.fillStyle = '#7d4a55'; c.fillRect(-24, -40 - q * 14, 48, 40 + q * 14); c.fillStyle = '#5a333f'; c.beginPath(); c.moveTo(-34, -38 - q * 14); c.quadraticCurveTo(0, -62 - q * 14, 34, -38 - q * 14); c.closePath(); c.fill(); c.fillStyle = '#ffe08a'; c.fillRect(-14, -28 - q * 8, 10, 12); c.fillRect(5, -28 - q * 8, 10, 12); }
    else if (kind === 'lamp') { c.fillStyle = '#1b1940'; c.fillRect(-2, -78, 4, 78); c.fillRect(-2, -78, 26, 3); c.fillStyle = ['#ff7a6b', '#ffd35a', '#8fe3ff'][Math.abs(s) % 3]; c.shadowColor = c.fillStyle; c.shadowBlur = 16; c.beginPath(); c.ellipse(20, -62 + Math.sin(this.time * 2 + s) * 1.5, 9, 11, 0, 0, TAU); c.fill(); c.shadowBlur = 0; }
    else if (kind === 'pine') { c.fillStyle = '#5f8a8a'; for (const [y, r] of [[-14, 24], [-34, 19], [-52, 13]]) { c.fillStyle = '#5f8a8a'; c.beginPath(); c.moveTo(-r, y); c.lineTo(0, y - 26); c.lineTo(r, y); c.closePath(); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-r * 0.5, y - 12); c.lineTo(0, y - 26); c.lineTo(r * 0.5, y - 12); c.closePath(); c.fill(); } }
    else { c.fillStyle = '#fff'; for (const [x, y, r] of [[-20, -6, 16], [0, -12, 21], [21, -6, 15]]) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); } }
  }

  draw(run, dt) {
    this.time += dt; const { c, w, h, dpr, zoom, floor } = this; const { b } = run; this.shake = Math.max(0, this.shake - dt); this.hurtFor = Math.max(0, this.hurtFor - dt);
    const fast = run.rush; const cam = b.x - (w / zoom) * (w > h ? 0.2 : 0.17); this.lift += ((b.y > 130 ? (b.y - 130) * 0.6 : 0) - this.lift) * Math.min(1, dt * 6);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); if (this.shake) c.translate(Math.sin(this.time * 80) * 5 * this.shake * 3, Math.cos(this.time * 70) * 4 * this.shake * 3);
    const { ground, top } = this.back(run, cam * zoom);
    // 세상: 땅이 0, 위가 -
    c.save(); c.translate(0, floor + this.lift * zoom); c.scale(zoom, zoom); c.translate(-cam, 0); const right = cam + w / zoom; const deep = (h - floor) / zoom + 60; const seen = run.objs.filter((o) => o.x < right + 160 && o.x + (o.w ?? 0) > cam - 160);
    const pits = seen.filter((o) => o.kind === 'pit'); let from = cam - 20; const slab = (x0, x1) => { if (x1 <= x0) return; c.fillStyle = ground; c.fillRect(x0, 0, x1 - x0, deep); c.fillStyle = 'rgba(0,0,0,.1)'; for (let x = Math.floor(x0 / 46) * 46; x < x1; x += 46) { const y = 26 + hash(x) * 50; if (x > x0 + 6 && x < x1 - 22) { c.beginPath(); c.ellipse(x + 8, y, 9, 4, 0, 0, TAU); c.fill(); } } c.fillStyle = top; c.beginPath(); c.moveTo(x0, -1); c.lineTo(x1, -1); c.lineTo(x1, 11); for (let x = Math.floor(x1 / 16) * 16; x > x0; x -= 16) c.quadraticCurveTo(x + 8, 19, x, 11); c.lineTo(x0, 11); c.closePath(); c.fill(); };
    for (const o of pits) { slab(from, o.x); from = o.x + o.w; const g = c.createLinearGradient(0, 0, 0, deep); g.addColorStop(0, 'rgba(20,10,40,.35)'); g.addColorStop(1, 'rgba(20,10,40,.8)'); c.fillStyle = g; c.fillRect(o.x, 6, o.w, deep); if (fast || run.power.giant > 0) { c.fillStyle = 'rgba(255,242,150,.8)'; c.fillRect(o.x, 0, o.w, 5); } } slab(from, right + 40);
    for (const o of seen) this.thing(o, run);
    this.runner(run, fast);
    for (const p of this.bits) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 420 * dt; const k = p.age / p.life; if (k >= 1) continue; c.globalAlpha = 1 - k; c.fillStyle = p.color; c.beginPath(); c.arc(p.x, -p.y, p.size * (1 - k * 0.6), 0, TAU); c.fill(); } c.globalAlpha = 1; this.bits = this.bits.filter((p) => p.age < p.life);
    c.textAlign = 'center'; c.lineJoin = 'round'; for (const q of this.words) { q.age += dt; q.x += (run.speed * (run.rush ? 1.5 : 1)) * 0.75 * dt; const k = q.age / q.life; if (k >= 1) continue; c.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; c.font = `900 ${q.size * (1 + 0.4 * Math.max(0, 1 - k * 6))}px system-ui, sans-serif`; c.lineWidth = 6; c.strokeStyle = 'rgba(70,30,40,.9)'; c.strokeText(q.text, q.x, -q.y - k * 26); c.fillStyle = q.color; c.fillText(q.text, q.x, -q.y - k * 26); } c.globalAlpha = 1; this.words = this.words.filter((q) => q.age < q.life);
    c.restore();
    if (fast || run.boost > 0.2 || run.speed > 480) { c.strokeStyle = 'rgba(255,255,255,.55)'; const n = fast ? 22 : 9; for (let i = 0; i < n; i++) { const len = w * (0.12 + hash(i) * 0.2); const x = w - ((this.time * (900 + hash(i + 5) * 900) + hash(i + 9) * w * 2) % (w * 1.6)); c.lineWidth = 1 + hash(i + 2) * 2; const y = hash(i + 31) * floor; c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y); c.stroke(); } }
    if (run.feverLeft > 0) { const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7); g.addColorStop(0, 'rgba(255,240,140,0)'); g.addColorStop(1, `hsla(${(this.time * 140) % 360},90%,70%,.42)`); c.fillStyle = g; c.fillRect(0, 0, w, h); }
    if (!run.feverLeft && run.hp < run.maxHp * 0.25) { c.fillStyle = `rgba(255,40,60,${0.1 + 0.08 * Math.sin(this.time * 9)})`; c.fillRect(0, 0, w, h); }
  }

  runner(run, fast) {
    const { c } = this; const { b } = run; const pose = this.hurtFor > 0 ? 'hurt' : b.hang ? 'hang' : b.slide ? 'slide' : b.ground ? 'run' : 'jump'; const big = run.power.giant > 0 ? 1.7 : 1;
    this.trail.push({ x: b.x, y: b.y, pose }); if (this.trail.length > 12) this.trail.shift();
    if (fast || run.boost > 0.2) for (let i = 0; i < this.trail.length - 2; i += 3) { const p = this.trail[i]; c.save(); c.globalAlpha = 0.1 + i * 0.03; c.translate(p.x, -p.y); c.scale(big, big); drawHero(c, run.hero, p.pose, this.time, { flash: true }); c.restore(); }
    if (b.y > 2) { c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(b.x, 3, 18 * Math.max(0.3, 1 - b.y / 320), 4, 0, 0, TAU); c.fill(); }
    if (run.lift > 0) { c.strokeStyle = LINE; c.lineWidth = 2; for (const [dx, col] of [[-16, '#ff8fb8'], [0, '#8fd8ff'], [16, '#ffe27a']]) { c.beginPath(); c.moveTo(b.x, -b.y - 40); c.lineTo(b.x + dx, -b.y - 78); c.stroke(); c.fillStyle = col; c.beginPath(); c.ellipse(b.x + dx, -b.y - 92, 12, 15, 0, 0, TAU); c.fill(); c.stroke(); } }
    c.save(); c.translate(b.x, -b.y); if (b.hang?.kind === 'rope') { c.translate(0, -BODY.hand); c.rotate(-(REST + (0.95 - REST) * Math.sin(Math.min(1, b.swing) * Math.PI / 2)) * 0.7); c.translate(0, BODY.hand); } else if (pose === 'jump') { c.translate(0, -24); c.rotate(b.left < b.jumps - 1 && b.vy > -200 ? this.time * 14 : Math.max(-0.35, Math.min(0.35, -b.vy / 2200))); c.translate(0, 24); }
    c.scale(big, big); if (run.safe > 0 && !run.strong && Math.floor(this.time * 16) % 2) c.globalAlpha = 0.35;
    if (fast) { c.fillStyle = `hsla(${(this.time * 300) % 360},100%,75%,.45)`; c.beginPath(); c.arc(0, -26, 34 + Math.sin(this.time * 20) * 3, 0, TAU); c.fill(); }
    drawHero(c, run.hero, run.lift > 0 ? 'hang' : pose, this.time); c.restore();
    if (run.power.magnet > 0) { c.strokeStyle = 'rgba(255,120,120,.5)'; c.lineWidth = 2; for (let i = 0; i < 3; i++) { const k = (this.time * 1.4 + i / 3) % 1; c.beginPath(); c.arc(b.x, -b.y - 24, 90 * (1 - k) + 20, 0, TAU); c.stroke(); } }
  }

  thing(o, run) {
    const { c } = this; const t = this.time; const deco = STAGES[Math.floor(run.t / 32) % STAGES.length].deco; if (o.broken) return; c.lineJoin = c.lineCap = 'round'; c.strokeStyle = LINE; c.lineWidth = 3;
    if (o.kind === 'candy') { const y = -o.y + Math.sin(t * 5 + o.x * 0.02) * 2; star(c, o.x, y, 9, 6, 0.68, t * 1.5 + o.x); c.fillStyle = ['#fff3a0', '#ffc4dc', '#bdeaff'][o.id % 3]; c.fill(); c.lineWidth = 2; c.stroke(); c.fillStyle = 'rgba(255,255,255,.8)'; c.beginPath(); c.arc(o.x - 2.5, y - 2.5, 2, 0, TAU); c.fill(); }
    else if (o.kind === 'spike') { const col = { pine: '#dff4ff', cloud: '#ff9fc6', lamp: '#b18cff' }[deco] ?? '#ff8a5c'; c.fillStyle = col; c.beginPath(); c.moveTo(o.x - 17, 0); c.lineTo(o.x - 10, -24); c.lineTo(o.x - 5, -10); c.lineTo(o.x + 1, -36); c.lineTo(o.x + 7, -10); c.lineTo(o.x + 11, -22); c.lineTo(o.x + 17, 0); c.closePath(); c.fill(); c.stroke(); }
    else if (o.kind === 'wall') { c.fillStyle = deco === 'pine' ? '#a9cbe8' : '#c9825a'; for (let i = 0; i < 3; i++) { const z = 17 - i * 1.5; c.beginPath(); c.roundRect(o.x - z, -30 - i * 29, z * 2, 30, 7); c.fill(); c.stroke(); } c.fillStyle = LINE; for (const x of [-6, 6]) { c.beginPath(); c.arc(o.x + x, -74, 2.6, 0, TAU); c.fill(); } c.lineWidth = 2.4; c.beginPath(); c.moveTo(o.x - 11, -82); c.lineTo(o.x - 3, -79); c.moveTo(o.x + 11, -82); c.lineTo(o.x + 3, -79); c.moveTo(o.x - 5, -64); c.lineTo(o.x + 5, -64); c.stroke(); }
    else if (o.kind === 'bar') { c.fillStyle = '#8a5a44'; for (const x of [o.x + 14, o.x + o.w - 14]) c.fillRect(x - 3, -420, 6, 330); c.fillStyle = deco === 'lamp' ? '#6a55c4' : '#d8604f'; c.beginPath(); c.roundRect(o.x, -100, o.w, 66, 10); c.fill(); c.stroke(); c.fillStyle = 'rgba(255,255,255,.85)'; c.font = '900 22px system-ui, sans-serif'; c.textAlign = 'center'; for (let x = o.x + 26; x < o.x + o.w - 12; x += 46) c.fillText('▼', x, -58); c.fillStyle = '#fff'; for (let x = o.x + 10; x < o.x + o.w - 6; x += 18) { c.beginPath(); c.moveTo(x - 7, -35); c.lineTo(x, -28); c.lineTo(x + 7, -35); c.closePath(); c.fill(); } }
    else if (o.kind === 'wire') { c.fillStyle = '#8a5a44'; for (const [x, y] of [[o.x, o.y], [o.x + o.w, o.y1]]) { c.fillRect(x - 4, -y - 14, 8, y + 14 + 300 * (run.objs.some((p) => p.kind === 'pit' && x > p.x && x < p.x + p.w) ? 1 : 0)); c.fillStyle = '#ffd35a'; c.beginPath(); c.arc(x, -y - 14, 7, 0, TAU); c.fill(); c.stroke(); c.fillStyle = '#8a5a44'; } c.lineWidth = 7; c.beginPath(); c.moveTo(o.x, -o.y); c.lineTo(o.x + o.w, -o.y1); c.stroke(); c.lineWidth = 3; c.strokeStyle = '#ffe9a8'; c.setLineDash([12, 12]); c.lineDashOffset = -t * 90; c.stroke(); c.setLineDash([]); }
    else if (o.kind === 'rope') { const on = run.b.hang === o; const a = on ? REST + (0.95 - REST) * Math.sin(Math.min(1, run.b.swing) * Math.PI / 2) : run.b.let === o ? 0.95 * Math.cos(t * 4) : REST + Math.sin(t * 3 + o.id) * 0.04; const e = ropeEnd(o, a); c.lineWidth = 8; c.beginPath(); c.moveTo(o.x, -o.y); c.quadraticCurveTo((o.x + e.x) / 2, -(o.y + e.y) / 2 + 6, e.x, -e.y); c.stroke(); c.strokeStyle = '#6dbb58'; c.lineWidth = 4; c.stroke(); c.fillStyle = '#4f9a4a'; for (let i = 1; i < 5; i++) { const x = o.x + (e.x - o.x) * i / 5; const y = -(o.y + (e.y - o.y) * i / 5); c.beginPath(); c.ellipse(x + (i % 2 ? 7 : -7), y, 7, 3.4, i % 2 ? 0.5 : -0.5, 0, TAU); c.fill(); } c.strokeStyle = LINE; c.lineWidth = 3; c.fillStyle = on ? '#fff27a' : '#ffb3c7'; c.beginPath(); c.arc(e.x, -e.y, 9 + (on ? 0 : Math.sin(t * 8) * 1.5), 0, TAU); c.fill(); c.stroke(); c.fillStyle = '#6f9f57'; c.beginPath(); c.ellipse(o.x, -o.y - 2, 62, 16, 0, 0, TAU); c.fill(); c.stroke(); }
    else if (o.kind !== 'pit') { const y = -o.y - 4 + Math.sin(t * 4 + o.x) * 4; c.fillStyle = 'rgba(255,255,255,.45)'; c.beginPath(); c.arc(o.x, y, 25 + Math.sin(t * 6) * 2, 0, TAU); c.fill(); c.lineWidth = 3;
      if (o.kind === 'potion') { c.fillStyle = '#ffb02e'; c.beginPath(); c.roundRect(o.x - 13, y - 9, 26, 22, 8); c.fill(); c.stroke(); c.fillStyle = '#fff6da'; c.beginPath(); c.roundRect(o.x - 11, y - 16, 22, 8, 3); c.fill(); c.stroke(); c.fillStyle = '#ff5b6b'; c.beginPath(); c.moveTo(o.x, y + 9); c.bezierCurveTo(o.x - 11, y, o.x - 5, y - 7, o.x, y - 1); c.bezierCurveTo(o.x + 5, y - 7, o.x + 11, y, o.x, y + 9); c.fill(); }
      else if (o.kind === 'magnet') { for (const [w2, col] of [[13, LINE], [8, '#ff5b5b']]) { c.lineWidth = w2; c.strokeStyle = col; c.beginPath(); c.arc(o.x, y, 9, Math.PI, 0); c.lineTo(o.x + 9, y + 10); c.moveTo(o.x - 9, y); c.lineTo(o.x - 9, y + 10); c.stroke(); } c.fillStyle = '#fff'; c.fillRect(o.x - 13, y + 7, 8, 7); c.fillRect(o.x + 5, y + 7, 8, 7); }
      else if (o.kind === 'giant') { c.fillStyle = '#ffd1e6'; c.beginPath(); c.arc(o.x, y, 15, 0, TAU); c.fill(); c.stroke(); c.fillStyle = LINE; c.font = '900 17px system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('大', o.x, y + 6); }
      else { c.fillStyle = '#ffe14a'; c.beginPath(); c.moveTo(o.x + 5, y - 17); c.lineTo(o.x - 11, y + 3); c.lineTo(o.x - 1, y + 3); c.lineTo(o.x - 5, y + 17); c.lineTo(o.x + 12, y - 4); c.lineTo(o.x + 2, y - 4); c.closePath(); c.fill(); c.stroke(); } }
  }
}
