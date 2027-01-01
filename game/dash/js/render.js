// 판타지 런 그리기 (캔버스). 캐릭터·땅·나무·괴물 그림은 판타지 서바이벌의 그림 한 장(survivor/img/atlas.png)을 같이 쓴다. run을 읽기만 한다
import { STAGES, BODY } from './data.js?v=9b343815';
import { ropeEnd, REST, placeOf } from './run.js?v=9b343815';
import { ATLAS, ATLAS_VERSION } from '../../survivor/js/atlas.js?v=9b343815';

const TAU = Math.PI * 2;
const ATLAS_URL = `${new URL('../../survivor/img/atlas.png', import.meta.url).href.split('?')[0]}?v=${ATLAS_VERSION}`;
const hash = (n) => { const k = Math.sin(n * 127.1) * 43758.5; return k - Math.floor(k); };
const mixHex = (a, b, k) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const x = p(a); const y = p(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`; };
const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const LINE = '#0d0a18'; const GEM = [['#4aa3ff', '#bfe0ff'], ['#46d160', '#c9ffd3'], ['#ff4d7a', '#ffd0dc']]; const CHASE = ['zhound', 'skel', 'imp', 'ghoul', 'wolf'];

/** 그림 한 장을 받아 둔다 (처음 화면과 게임이 같이 씀) */
let art = null; let loading = null;
export function loadArt() {
  loading ??= (async () => { const img = new Image(); img.src = ATLAS_URL; await img.decode(); const white = make(img.width, img.height); const w = white.getContext('2d'); w.drawImage(img, 0, 0); w.globalCompositeOperation = 'source-in'; w.fillStyle = '#fff'; w.fillRect(0, 0, img.width, img.height); art = { img, white, ground: new Map() }; })();
  loading.catch(() => { loading = null; }); return loading;
}
function sprite(c, name, x, y, { scale = 1, rot = 0, flip = false, white = false } = {}) {
  if (!art) return; const [sx, sy, w, h] = ATLAS[name]; c.save(); c.imageSmoothingEnabled = false; c.translate(x, y); if (rot) c.rotate(rot); c.scale(flip ? -scale : scale, scale); c.drawImage(white ? art.white : art.img, sx, sy, w, h, -w / 2, -h / 2, w, h); c.restore();
}
/** 땅 무늬: 타일 네 장을 이어 붙이고 아래로 갈수록 어둡게 */
function groundOf(i) {
  let g = art.ground.get(i); if (g) return g; const s = STAGES[i]; const o = make(192, 192); const c = o.getContext('2d'); c.imageSmoothingEnabled = false;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const [sx, sy, w, h] = ATLAS[s.tile[Math.floor(hash(x * 7 + y * 13 + i) * 4)]]; c.drawImage(art.img, sx, sy, w, h, x * 48, y * 48, 48, 48); }
  c.fillStyle = s.shade; c.fillRect(0, 0, 192, 192); g = o; art.ground.set(i, g); return g;
}

/** 캐릭터 한 명. pose: run | jump | slide | hang | hurt | idle. (0, 0) = 발밑 가운데, 위가 - */
export function drawHero(c, id, pose, t, { white = false } = {}) {
  const frame = pose === 'run' ? [0, 1, 0, 2][Math.floor(t * 16) % 4] : pose === 'jump' || pose === 'hang' ? 1 : 0; const bob = pose === 'run' ? Math.abs(Math.sin(t * 25)) * 3 : pose === 'idle' ? Math.sin(t * 4) * 1 : 0;
  const o = { scale: 1.75, flip: true, white };
  if (pose === 'slide') { sprite(c, `${id}1`, 2, -15, { ...o, scale: 1.55, rot: -1.2 }); return; }
  if (pose === 'hang') { for (const x of [-4, 6]) { c.lineCap = 'round'; for (const [w, col] of [[7, LINE], [4, white ? '#fff' : '#e8bd92']]) { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.moveTo(x * 1.4, -34); c.lineTo(x, -BODY.hand); c.stroke(); } } }
  sprite(c, `${id}${frame}`, 0, -25 - bob, { ...o, rot: pose === 'run' ? 0.1 : pose === 'hang' ? Math.sin(t * 7) * 0.12 : pose === 'hurt' ? -0.35 : 0 });
}

export class Renderer {
  constructor(canvas) { this.canvas = canvas; this.c = canvas.getContext('2d', { alpha: false }); this.reset(); loadArt().catch(() => {}); }
  reset() { this.time = 0; this.bits = []; this.words = []; this.shake = 0; this.trail = []; this.hurtFor = 0; this.lift = 0; this.chase = 0; this.boss = { id: null, k: 0 }; }
  resize(w, h) { this.dpr = Math.min(2, window.devicePixelRatio || 1); this.w = w; this.h = h; this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr); this.zoom = h < w ? Math.min(w / 600, h / 360) : Math.min(w / 500, h / 560); this.floor = h < w ? h * 0.8 : h * 0.7; }

  puff(x, y, n, color, v = 90, life = 0.45, size = 5) { for (let i = 0; i < n && this.bits.length < 260; i++) { const a = Math.random() * TAU; const q = v * (0.3 + Math.random()); this.bits.push({ x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q + v * 0.4, age: 0, life: life * (0.6 + Math.random() * 0.8), color: Array.isArray(color) ? color[i % color.length] : color, size: size * (0.5 + Math.random()) }); } }
  word(text, x, y, color = '#fff', size = 22, life = 0.9) { this.words.push({ text, x, y, color, size, life, age: 0 }); }
  take(events, run) {
    const dust = STAGES[Math.floor(run.place) % STAGES.length].edge;
    for (const e of events) {
      if (e.type === 'jump') this.puff(e.x, 4, 7, dust, 80); else if (e.type === 'again') { this.puff(e.x, e.y + 6, 9, ['#fff', '#9fc8ff'], 110); }
      else if (e.type === 'land') this.puff(e.x, 3, 5, dust, 60, 0.3); else if (e.type === 'candy') this.puff(e.x, e.y, 3, ['#dff0ff', '#8fd0ff'], 70, 0.3, 4);
      else if (e.type === 'grab' || e.type === 'swing') { this.puff(e.x, e.y + BODY.hand, 8, ['#fff', '#ffd35a'], 90, 0.3, 4); } else if (e.type === 'perfect') { this.word('완벽해요!', e.x + 40, e.y + 80, '#ffe27a', 28); this.puff(e.x, e.y + 30, 22, ['#ffe27a', '#fff', '#c08bff'], 230, 0.6, 7); }
      else if (e.type === 'hit') { this.shake = 0.3; this.hurtFor = 0.45; this.puff(e.x, e.y + 25, 16, ['#ff3d4a', '#fff'], 200, 0.5, 7); } else if (e.type === 'fall') { this.shake = 0.25; }
      else if (e.type === 'smash') { this.shake = Math.max(this.shake, 0.12); this.puff(e.x, e.y, 18, ['#8b8798', '#fff', '#ffd35a'], 280, 0.6, 9); this.word('+100', e.x, 90, '#fff'); }
      else if (e.type === 'fever') { this.puff(e.x, e.y + 25, 50, ['#cfe4ff', '#8f7bff', '#ffe27a', '#fff'], 380, 0.9, 9); }
      else if (e.type === 'spring') { this.puff(e.x, 20, 14, ['#ffd35a', '#fff', '#ff8a4a'], 200, 0.45, 6); }
      else if (e.type === 'ruby') this.puff(e.x, e.y, 8, ['#ff9ab8', '#fff'], 130, 0.4, 5); else if (e.type === 'chest') { this.word('보물! +400', e.x + 40, e.y + 50, '#ffe27a', 26, 1.1); this.puff(e.x, e.y, 30, ['#ffe27a', '#ffb14a', '#fff'], 280, 0.8, 7); }
      else if (e.type === 'raidEnd' && e.clean) { this.word('한 번도 안 맞았어요! +500', e.x + 90, e.y + 110, '#7fe08a', 24, 1.6); this.puff(e.x, e.y + 25, 30, ['#7fe08a', '#fff', '#ffe27a'], 300, 0.8, 7); }
      else if (e.type === 'potion') { this.word('체력 회복!', e.x + 20, e.y + 50, '#7fe08a', 22); this.puff(e.x, e.y, 14, ['#7fe08a', '#fff'], 150); } else if (e.type === 'power') { this.word({ magnet: '자석 반지!', giant: '거인의 힘!', turbo: '바람 장화!' }[e.kind], e.x + 40, e.y + 70, '#ffe27a', 28, 1.1); this.puff(e.x, e.y, 24, ['#ffe27a', '#fff'], 240, 0.6, 7); }
    }
  }

  back(run, cam) { // 하늘과 겹겹의 풍경 (멀수록 천천히)
    const { c, w, h, floor } = this; const n = STAGES.length; const at = run.place; const i = Math.floor(at); const k = Math.max(0, (at - i - 0.93) / 0.07); const A = STAGES[i % n]; const B = STAGES[(i + 1) % n]; const col = (f) => mixHex(f(A), f(B), k); const index = (k > 0.5 ? i + 1 : i) % n; const now = STAGES[index]; const small = Math.min(w, h);
    const g = c.createLinearGradient(0, 0, 0, floor); g.addColorStop(0, col((s) => s.sky[0])); g.addColorStop(1, col((s) => s.sky[1])); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff'; for (let s = 0; s < 46; s++) { c.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(this.time * 1.6 + s)); const q = s % 7 ? 1.5 : 2.5; c.fillRect(hash(s) * w, hash(s + 50) * floor * 0.62, q, q); } c.globalAlpha = 1;
    const mx = w * 0.76; const my = floor * 0.26; const mr = small * 0.1; const red = now.view === 'castle' || now.view === 'dunes'; const halo = c.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 3.2); halo.addColorStop(0, red ? 'rgba(255,120,110,.5)' : 'rgba(210,228,255,.5)'); halo.addColorStop(1, 'rgba(160,180,255,0)'); c.fillStyle = halo; c.fillRect(mx - mr * 3.3, my - mr * 3.3, mr * 6.6, mr * 6.6); // 큰 달
    c.fillStyle = red ? '#ffb7a0' : '#f3f1dc'; c.beginPath(); c.arc(mx, my, mr, 0, TAU); c.fill(); c.fillStyle = red ? 'rgba(190,70,70,.35)' : 'rgba(150,150,170,.3)'; for (const [dx, dy, q] of [[-0.35, -0.2, 0.22], [0.3, 0.3, 0.17], [0.15, -0.45, 0.12], [-0.2, 0.45, 0.13]]) { c.beginPath(); c.arc(mx + dx * mr, my + dy * mr, q * mr, 0, TAU); c.fill(); }
    for (let s = 0; s < 5; s++) { const x = ((hash(s + 7) * w * 1.6 - cam * 0.04 * (1 + (s % 3) * 0.4)) % (w * 1.5) + w * 1.5) % (w * 1.5) - w * 0.25; const y = floor * (0.12 + hash(s + 3) * 0.42); const r = 40 + hash(s) * 60; c.fillStyle = 'rgba(200,210,255,.09)'; for (const q of [1, 0.7]) { c.beginPath(); c.ellipse(x, y, r * q * 1.6, 7 * q + 3, 0, 0, TAU); c.fill(); } }
    this.range(now.view, col((s) => s.far), cam * 0.1, floor * 0.3, 1); this.range(now.view === 'castle' ? 'peaks' : now.view, col((s) => s.mid), cam * 0.24, floor * 0.17, 2);
    const fog = c.createLinearGradient(0, floor * 0.6, 0, floor); fog.addColorStop(0, 'rgba(180,200,255,0)'); fog.addColorStop(1, now.view === 'dunes' ? 'rgba(255,170,120,.22)' : 'rgba(170,195,255,.2)'); c.fillStyle = fog; c.fillRect(0, floor * 0.6, w, floor * 0.4 + 6);
    const gap = 170; const off = cam * 0.5; const z = Math.max(0.75, this.zoom * 1.25); // 길가의 나무와 돌
    for (let s = Math.floor(off / gap) - 1; s < (off + w) / gap + 1; s++) { const [name, scale] = now.deco[Math.floor(hash(s + 11) * now.deco.length)]; const x = s * gap + hash(s) * 90 - off; const size = scale * z * (0.85 + hash(s + 4) * 0.4); c.globalAlpha = 0.42; sprite(c, name, x, floor + 5 * z - 15 * size, { scale: size, flip: hash(s + 9) > 0.5 }); } c.globalAlpha = 1;
    return { index, edge: col((s) => s.edge) };
  }
  /** 먼 풍경의 그림자: 숲 · 모래 언덕 · 산 · 성 */
  range(kind, color, cam, tall, seed) {
    const { c, w, floor } = this; c.fillStyle = color; const step = kind === 'trees' ? 34 : kind === 'castle' ? 62 : 120; const base = floor + 4;
    if (kind === 'dunes') { c.beginPath(); c.moveTo(0, base); for (let x = 0; x <= w + 12; x += 12) { const q = (x + cam) / 130; c.lineTo(x, base - tall * (0.55 + 0.35 * Math.sin(q + seed) + 0.12 * Math.sin(q * 2.3))); } c.lineTo(w + 12, base); c.fill(); }
    else c.fillRect(0, base - tall * 0.3, w, tall * 0.3 + 4);
    for (let s = Math.floor(cam / step) - 2; s < (cam + w) / step + 2; s++) {
      const x = s * step - cam + hash(s * 3 + seed) * step * 0.5; const q = hash(s + seed * 31); c.fillStyle = color;
      if (kind === 'trees') { const r = 15 + q * 13; const y = base - tall * (0.5 + q * 0.5); for (let j = 0; j < 3; j++) { c.beginPath(); c.moveTo(x - r * (0.6 + j * 0.3), y + (j + 1) * tall * 0.19); c.lineTo(x, y + j * tall * 0.12 - 8); c.lineTo(x + r * (0.6 + j * 0.3), y + (j + 1) * tall * 0.19); c.fill(); } c.fillRect(x - 2.5, y + tall * 0.3, 5, base - y); }
      else if (kind === 'peaks') { const y = base - tall * (0.65 + q * 0.5); const r = 90 + q * 60; c.beginPath(); c.moveTo(x - r, base); c.lineTo(x, y); c.lineTo(x + r, base); c.fill(); if (seed === 1) { c.fillStyle = 'rgba(235,244,255,.55)'; c.beginPath(); c.moveTo(x - r * 0.24, y + (base - y) * 0.24); c.lineTo(x, y); c.lineTo(x + r * 0.24, y + (base - y) * 0.24); c.lineTo(x + r * 0.08, y + (base - y) * 0.17); c.lineTo(x - r * 0.06, y + (base - y) * 0.27); c.fill(); } }
      else if (kind === 'castle') { const wide = 22 + q * 16; const y = base - tall * (0.6 + q * 0.8); c.fillRect(x - wide / 2, y, wide, base - y); c.beginPath(); c.moveTo(x - wide * 0.7, y + 2); c.lineTo(x, y - 34 - q * 16); c.lineTo(x + wide * 0.7, y + 2); c.fill(); c.fillStyle = '#ffb14a'; for (let j = 0; j < 3; j++) if (hash(s * 5 + j) > 0.35) c.fillRect(x - 2.5, y + 16 + j * 24, 5, 9); }
      else if (kind === 'dunes' && seed === 1 && s % 4 === 0) { const r = 44 + q * 40; c.beginPath(); c.moveTo(x - r, base - tall * 0.4); c.lineTo(x, base - tall * 0.4 - r * 1.1); c.lineTo(x + r, base - tall * 0.4); c.fill(); }
    }
  }

  /** others = 같이 달리는 친구 [{ id, name, color, hero, x, y, pose, over }] */
  draw(run, dt, others = []) {
    this.time += dt; const { c, w, h, dpr, zoom, floor } = this; const { b } = run; this.shake = Math.max(0, this.shake - dt); this.hurtFor = Math.max(0, this.hurtFor - dt);
    if (!art) { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#0b1030'; c.fillRect(0, 0, w, h); return; }
    const fast = run.rush; const cam = b.x - (w / zoom) * (w > h ? 0.24 : 0.22); this.cam = cam; this.lift += ((b.y > 130 ? (b.y - 130) * 0.6 : 0) - this.lift) * Math.min(1, dt * 6);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); if (this.shake) c.translate(Math.sin(this.time * 80) * 5 * this.shake * 3, Math.cos(this.time * 70) * 4 * this.shake * 3);
    const { index, edge } = this.back(run, cam * zoom); this.view = STAGES[index].view;
    // 세상: 땅이 0, 위가 -
    c.save(); c.translate(0, floor + this.lift * zoom); c.scale(zoom, zoom); c.translate(-cam, 0); const right = cam + w / zoom; const deep = (h - floor) / zoom + 60; const seen = run.objs.filter((o) => o.x < right + 160 && o.x + (o.w ?? 0) > cam - 160);
    const ground = c.createPattern(groundOf(index), 'repeat'); const dark = c.createLinearGradient(0, 0, 0, deep); dark.addColorStop(0, 'rgba(6,4,20,0)'); dark.addColorStop(1, 'rgba(6,4,20,.8)'); c.imageSmoothingEnabled = false;
    const slab = (x0, x1) => { if (x1 <= x0) return; c.fillStyle = ground; c.fillRect(x0, 0, x1 - x0, deep); c.fillStyle = dark; c.fillRect(x0, 0, x1 - x0, deep); c.fillStyle = edge; c.fillRect(x0, -2, x1 - x0, 5); c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(x0, 3, x1 - x0, 3); };
    let from = cam - 20; for (const o of seen) { if (o.kind !== 'pit') continue; slab(from, o.x); from = o.x + o.w; this.pit(o, deep, fast || run.power.giant > 0); } slab(from, right + 40);
    this.hunters(run, dt, cam); this.giant(run, dt, cam, right);
    for (const o of seen) if (o.kind === 'ledge') this.ledge(o, deep);
    this.friends(others, cam, right); // 친구는 장애물과 나보다 뒤에 그린다
    for (const o of seen) if (o.kind !== 'ledge') this.thing(o, run);
    this.runner(run, fast);
    for (const p of this.bits) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 420 * dt; const k = p.age / p.life; if (k >= 1) continue; c.globalAlpha = 1 - k; c.fillStyle = p.color; const s = p.size * (1 - k * 0.6) * 1.5; c.fillRect(p.x - s / 2, -p.y - s / 2, s, s); } c.globalAlpha = 1; this.bits = this.bits.filter((p) => p.age < p.life);
    c.textAlign = 'center'; c.lineJoin = 'round'; for (const q of this.words) { q.age += dt; q.x += (run.speed * (run.rush ? 1.5 : 1)) * 0.75 * dt; const k = q.age / q.life; if (k >= 1) continue; c.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; c.font = `900 ${q.size * (1 + 0.4 * Math.max(0, 1 - k * 6))}px system-ui, sans-serif`; c.lineWidth = 6; c.strokeStyle = 'rgba(13,8,28,.92)'; c.strokeText(q.text, q.x, -q.y - k * 26); c.fillStyle = q.color; c.fillText(q.text, q.x, -q.y - k * 26); } c.globalAlpha = 1; this.words = this.words.filter((q) => q.age < q.life);
    c.restore(); this.edges(run, others, cam, right);
    if (fast || run.boost > 0.2 || run.speed > 480) { c.strokeStyle = 'rgba(210,225,255,.5)'; const n = fast ? 22 : 9; for (let i = 0; i < n; i++) { const len = w * (0.12 + hash(i) * 0.2); const x = w - ((this.time * (900 + hash(i + 5) * 900) + hash(i + 9) * w * 2) % (w * 1.6)); c.lineWidth = 1 + hash(i + 2) * 2; const y = hash(i + 31) * floor; c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y); c.stroke(); } }
    const veil = (rgb, a, inner) => { const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * inner, w / 2, h / 2, Math.max(w, h) * 0.72); g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(1, `rgba(${rgb},${a})`); c.fillStyle = g; c.fillRect(0, 0, w, h); };
    if (run.feverLeft > 0) veil('150,120,255', 0.5 + 0.1 * Math.sin(this.time * 8), 0.3); else if (run.hp < run.maxHp * 0.25) veil('200,10,40', 0.5 + 0.2 * Math.sin(this.time * 9), 0.25); else veil('4,3,16', 0.42, 0.42);
  }

  pit(o, deep, bridge) {
    const { c } = this; const lake = this.view === 'trees' && STAGES[2]; const g = c.createLinearGradient(0, 0, 0, deep); g.addColorStop(0, 'rgba(10,4,26,.82)'); g.addColorStop(1, 'rgba(4,2,12,.96)'); c.fillStyle = g; c.fillRect(o.x, 0, o.w, deep);
    c.fillStyle = lake ? '#5d6f96' : '#7c7488'; for (let x = o.x + 6; x < o.x + o.w - 8; x += 17) { const t = 20 + hash(Math.round(x)) * 14; c.beginPath(); c.moveTo(x - 6, 74); c.lineTo(x + 2, 74 - t); c.lineTo(x + 10, 74); c.fill(); } c.fillStyle = 'rgba(4,2,12,.8)'; c.fillRect(o.x, 74, o.w, deep);
    if (bridge) { c.fillStyle = 'rgba(190,200,255,.85)'; c.fillRect(o.x, -2, o.w, 5); }
  }
  /** 뒤에서 쫓아오는 괴물들: 체력이 줄수록 바짝 다가온다 (맞지는 않는다) */
  hunters(run, dt, cam) {
    const want = run.rush ? -150 : 4 + (1 - run.hp / run.maxHp) * 46; this.chase += (want - this.chase) * Math.min(1, dt * 2); const { c } = this; const t = this.time;
    for (let i = 0; i < 5; i++) { const x = cam + this.chase - (i % 3) * 24 + Math.sin(t * 2 + i) * 6 + 14; const hop = Math.abs(Math.sin(t * 13 + i * 1.3)) * 7; const pit = run.objs.some((o) => o.kind === 'pit' && x > o.x && x < o.x + o.w); sprite(c, pit ? 'bat' : CHASE[i], x, -20 - hop - (pit ? 40 : 0), { scale: 1.55, flip: true, rot: Math.sin(t * 13 + i) * 0.12 }); }
    for (let i = 0; i < 4; i++) sprite(c, i % 2 ? 'firebat' : 'bat', cam + this.chase - i * 14 + 22, -96 - i * 34 + Math.sin(t * 6 + i * 2) * 14, { scale: 1.25, flip: true, rot: Math.sin(t * 16 + i) * 0.25 });
  }

  runner(run, fast) {
    const { c } = this; const { b } = run; const pose = this.hurtFor > 0 ? 'hurt' : poseOf(run); const big = run.power.giant > 0 ? 1.7 : 1;
    this.trail.push({ x: b.x, y: b.y, pose }); if (this.trail.length > 12) this.trail.shift();
    if (fast || run.boost > 0.2 || run.draft) for (let i = 0; i < this.trail.length - 2; i += 3) { const p = this.trail[i]; c.save(); c.globalAlpha = 0.12 + i * 0.03; c.translate(p.x, -p.y); c.scale(big, big); drawHero(c, run.hero, p.pose, this.time, { white: true }); c.restore(); }
    if (b.y > 2) { c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(b.x, 3, 18 * Math.max(0.3, 1 - b.y / 320), 4, 0, 0, TAU); c.fill(); }
    if (run.lift > 0) for (const dx of [-17, 17]) sprite(c, 'bat', b.x + dx, -b.y - 74 + Math.sin(this.time * 20 + dx) * 4, { scale: 1.4, rot: Math.sin(this.time * 24 + dx) * 0.2 }); // 박쥐들이 붙잡아 옮겨 준다
    c.save(); c.translate(b.x, -b.y); if (b.hang?.kind === 'rope') { c.translate(0, -BODY.hand); c.rotate(-(REST + (0.95 - REST) * Math.sin(Math.min(1, b.swing) * Math.PI / 2)) * 0.7); c.translate(0, BODY.hand); } else if (pose === 'jump') { c.translate(0, -24); c.rotate(b.left < b.jumps - 1 && b.vy > -200 ? this.time * 14 : Math.max(-0.35, Math.min(0.35, -b.vy / 2200))); c.translate(0, 24); }
    c.scale(big, big);
    const glow = c.createRadialGradient(0, -26, 4, 0, -26, fast ? 52 : 38); glow.addColorStop(0, fast ? 'rgba(200,190,255,.75)' : 'rgba(255,236,170,.34)'); glow.addColorStop(1, 'rgba(160,140,255,0)'); c.fillStyle = glow; c.fillRect(-54, -80, 108, 108); // 어두운 배경에서도 바로 보이게
    if (run.safe > 0 && !run.strong && Math.floor(this.time * 16) % 2) c.globalAlpha = 0.35;
    drawHero(c, run.hero, run.lift > 0 ? 'hang' : pose, this.time); c.restore();
    if (run.power.magnet > 0) { c.strokeStyle = 'rgba(140,200,255,.6)'; c.lineWidth = 2; for (let i = 0; i < 3; i++) { const k = (this.time * 1.4 + i / 3) % 1; c.beginPath(); c.arc(b.x, -b.y - 24, 90 * (1 - k) + 20, 0, TAU); c.stroke(); } }
  }
  /** 같이 달리는 친구의 잔상: 반투명하게, 뒤로 옅은 그림자 둘. 이름은 겹치면 위로 쌓는다. fade = 소식이 끊겨 옅어진 정도 */
  friends(others, cam, right) {
    const { c } = this; const tags = [];
    for (const o of others) {
      if (o.x < cam - 60 || o.x > right + 60) continue; const down = o.over; const pose = down ? 'hurt' : o.pose; const dim = (down ? 0.5 : 0.46) * (1 - (o.fade ?? 0) * 0.65);
      if (!down) for (const i of [2, 1]) { c.save(); c.globalAlpha = dim * (0.34 / i); c.translate(o.x - i * 17, -(o.y + (o.was?.[i - 1] ?? o.y)) / 2); drawHero(c, o.hero, pose, this.time - i * 0.05, { white: true }); c.restore(); }
      c.save(); c.globalAlpha = dim; c.translate(o.x, -(down ? 0 : o.y)); drawHero(c, o.hero, pose, this.time + o.x * 0.0001); c.restore();
      let y = -o.y - 68; for (const q of tags) if (Math.abs(q.x - o.x) < 84 && Math.abs(q.y - y) < 19) y = q.y - 19; tags.push({ x: o.x, y });
      const text = o.out ? `${o.name} 나감` : down ? `${o.name} 여기까지` : o.fade > 0.5 ? `${o.name} …` : `${o.first ? '👑 ' : ''}${o.name}`;
      c.save(); c.globalAlpha = 0.9 - (o.fade ?? 0) * 0.3; c.font = '800 13px system-ui, sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = 'rgba(13,8,28,.85)'; c.strokeText(text, o.x, y); c.fillStyle = '#fff'; c.fillText(text, o.x, y); c.fillStyle = o.color; c.fillRect(o.x - 12, y + 4, 24, 3); c.restore();
    }
  }
  /** 화면 밖 친구: 가장자리에 얼굴 색과 얼마나 차이 나는지. 한쪽에 셋까지, 나머지는 몇 명인지만 */
  edges(run, others, cam, right) {
    const { c, w, floor } = this; const far = others.filter((o) => !o.over && (o.x < cam - 10 || o.x > right + 10)); this.marks = [];
    for (const side of [-1, 1]) {
      const list = far.filter((o) => (o.x > run.b.x ? 1 : -1) === side).sort((a, b) => Math.abs(a.x - run.b.x) - Math.abs(b.x - run.b.x)); if (!list.length) continue;
      const rows = list.slice(0, 3).map((o) => ({ color: o.color, text: `${[...o.name].slice(0, 5).join('')} ${Math.max(1, Math.round(Math.abs(o.x - run.b.x) / 50))}m`, fade: o.fade ?? 0 })); if (list.length > 3) rows.push({ color: '#a9b3d0', text: `${list.length - 3}명 더`, fade: 0 });
      rows.forEach((q, i) => {
        c.font = '800 12px system-ui, sans-serif'; const wide = c.measureText(q.text).width + 26; const x = side < 0 ? 6 : w - 6 - wide; const y = floor * 0.6 + i * 25; this.marks.push({ side, text: q.text, x, y, wide });
        c.globalAlpha = 0.85 - q.fade * 0.4; c.fillStyle = 'rgba(11,16,32,.72)'; c.beginPath(); c.roundRect(x, y, wide, 21, 6); c.fill(); c.fillStyle = q.color; const ax = side < 0 ? x + 6 : x + wide - 6; c.beginPath(); c.moveTo(ax, y + 10.5); c.lineTo(ax - side * 8, y + 4.5); c.lineTo(ax - side * 8, y + 16.5); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(q.text, side < 0 ? x + 19 : x + 7, y + 11.5); c.textBaseline = 'alphabetic';
      });
    }
    c.globalAlpha = 1;
  }

  /** 습격하는 큰 괴물: 오른쪽 위에서 앞서 날아가며 던진다 */
  giant(run, dt, cam, right) {
    const { c, boss } = this; const now = run.raid; if (now) boss.id = now.boss; boss.k += ((now ? 1 : 0) - boss.k) * Math.min(1, dt * 3); if (!boss.id || boss.k < 0.02) return;
    const next = run.objs.filter((o) => o.kind === 'shot' && o.x > run.b.x).reduce((m, o) => Math.min(m, Math.abs(placeOf(o, run.b.x).x - right)), 1e9); const throwing = now && next < 60 ? 1 : 0;
    const x = right + 90 - boss.k * 168; const y = -128 - Math.sin(this.time * 3) * 12; const g = c.createRadialGradient(x, y, 10, x, y, 110); g.addColorStop(0, `rgba(255,70,90,${0.45 * boss.k})`); g.addColorStop(1, 'rgba(255,60,90,0)'); c.fillStyle = g; c.fillRect(x - 110, y - 110, 220, 220); sprite(c, boss.id, x - throwing * 10, y, { scale: 3.6, rot: throwing * -0.16 + Math.sin(this.time * 2) * 0.05 });
  }
  /** 올라설 수 있는 발판. 연잎은 물 위에 */
  ledge(o, deep) {
    const { c } = this; c.lineJoin = 'round'; c.strokeStyle = LINE; c.lineWidth = 3;
    if (o.leaf) { const m = o.x + o.w / 2; c.strokeStyle = '#2f6b46'; c.lineWidth = 6; c.beginPath(); c.moveTo(m, -o.y + 6); c.quadraticCurveTo(m + 14, 40, m - 4, Math.min(deep, 90)); c.stroke(); c.strokeStyle = LINE; c.lineWidth = 3; c.fillStyle = '#4fae62'; c.beginPath(); c.ellipse(m, -o.y + 6, o.w / 2 + 8, 11, 0, 0, TAU); c.fill(); c.stroke(); c.fillStyle = '#8fe08a'; c.beginPath(); c.ellipse(m, -o.y + 3, o.w / 2, 5, 0, 0, TAU); c.fill(); return; }
    const y = -o.y; c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(o.x + 8, y + 18, o.w - 16, 5); c.fillStyle = '#5c5570'; c.beginPath(); c.roundRect(o.x - 6, y, o.w + 12, 18, 7); c.fill(); c.stroke(); c.fillStyle = '#ffd35a'; c.fillRect(o.x, y + 1, o.w, 4); c.fillStyle = 'rgba(13,10,24,.4)'; for (let x = o.x + 24; x < o.x + o.w - 8; x += 34) c.fillRect(x, y + 6, 3, 10);
  }

  thing(o, run) {
    const { c } = this; const t = this.time; if (o.broken || o.kind === 'pit' || o.kind === 'raid') return; const lifted = o.base ?? 0; if (lifted) { c.save(); c.translate(0, -lifted); this.thing({ ...o, base: 0 }, run); c.restore(); return; } c.lineJoin = c.lineCap = 'round'; c.strokeStyle = LINE; c.lineWidth = 3;
    if (o.kind === 'candy') { const y = -o.y + Math.sin(t * 5 + o.x * 0.02) * 2; const [col, light] = GEM[o.id % 3]; c.beginPath(); c.moveTo(o.x, y - 11); c.lineTo(o.x + 7.5, y); c.lineTo(o.x, y + 11); c.lineTo(o.x - 7.5, y); c.closePath(); c.fillStyle = col; c.fill(); c.lineWidth = 2.4; c.stroke(); c.fillStyle = light; c.beginPath(); c.moveTo(o.x, y - 8); c.lineTo(o.x - 4.5, y); c.lineTo(o.x, y + 1); c.closePath(); c.fill(); }
    else if (o.kind === 'ruby') { const y = -o.y + Math.sin(t * 5 + o.x * 0.02) * 3; const k = 1 + Math.sin(t * 7 + o.id) * 0.06; c.fillStyle = 'rgba(255,120,160,.25)'; c.beginPath(); c.arc(o.x, y, 22, 0, TAU); c.fill(); c.beginPath(); for (const [i, [dx, dy]] of [[-13, -5], [-7, -13], [7, -13], [13, -5], [0, 14]].entries()) c[i ? 'lineTo' : 'moveTo'](o.x + dx * k, y + dy * k); c.closePath(); c.fillStyle = '#ff4d7a'; c.fill(); c.stroke(); c.fillStyle = '#ffd0dc'; c.beginPath(); c.moveTo(o.x - 8, y - 6); c.lineTo(o.x - 4, y - 10); c.lineTo(o.x + 2, y - 10); c.lineTo(o.x - 3, y + 2); c.closePath(); c.fill(); }
    else if (o.kind === 'chest') { const y = -o.y + 4; const g = c.createRadialGradient(o.x, y, 6, o.x, y, 46); g.addColorStop(0, 'rgba(255,220,110,.75)'); g.addColorStop(1, 'rgba(255,220,110,0)'); c.fillStyle = g; c.fillRect(o.x - 46, y - 46, 92, 92); c.fillStyle = '#8a5526'; c.beginPath(); c.roundRect(o.x - 18, y - 4, 36, 20, 4); c.fill(); c.stroke(); c.fillStyle = '#b5712f'; c.beginPath(); c.roundRect(o.x - 19, y - 16, 38, 14, [9, 9, 2, 2]); c.fill(); c.stroke(); c.fillStyle = '#ffd35a'; c.fillRect(o.x - 4, y - 8, 8, 11); c.fillRect(o.x - 17, y - 5, 34, 2.5); c.strokeRect(o.x - 4, y - 8, 8, 11); }
    else if (o.kind === 'pad') { const near = Math.max(0, 1 - Math.abs(o.x - run.b.x) / 60); c.fillStyle = '#a2432f'; c.beginPath(); c.roundRect(o.x - 24, -20 + near * 7, 48, 22 - near * 7, 6); c.fill(); c.stroke(); c.fillStyle = '#f4dfb4'; c.beginPath(); c.ellipse(o.x, -20 + near * 8, 25, 7, 0, 0, TAU); c.fill(); c.stroke(); c.fillStyle = '#ffd35a'; const y = -44 - Math.abs(Math.sin(t * 6)) * 8; c.beginPath(); c.moveTo(o.x, y - 9); c.lineTo(o.x + 9, y); c.lineTo(o.x - 9, y); c.closePath(); c.fill(); c.stroke(); }
    else if (o.kind === 'shot') { const at = placeOf(o, run.b.x); const low = o.y < 40; const [col, light] = low ? ['#ff6a2a', '#ffe27a'] : ['#8a4dff', '#e6d4ff']; const y = -at.y; const g = c.createRadialGradient(at.x, y, 4, at.x, y, 34); g.addColorStop(0, low ? 'rgba(255,150,60,.8)' : 'rgba(160,110,255,.8)'); g.addColorStop(1, 'rgba(255,120,80,0)'); c.fillStyle = g; c.fillRect(at.x - 34, y - 34, 68, 68); c.fillStyle = col; for (const [dx, r] of [[30, 4], [19, 7]]) { c.beginPath(); c.arc(at.x + dx + Math.sin(t * 30 + dx) * 2, y + Math.sin(t * 22 + dx) * 3, r, 0, TAU); c.fill(); } c.beginPath(); c.arc(at.x, y, 13, 0, TAU); c.fill(); c.stroke(); c.fillStyle = light; c.beginPath(); c.arc(at.x - 3, y - 2, 6, 0, TAU); c.fill(); }
    else if (o.kind === 'bat') { const at = placeOf(o, run.b.x); c.fillStyle = 'rgba(255,60,80,.28)'; c.beginPath(); c.arc(at.x, -at.y, 21, 0, TAU); c.fill(); sprite(c, 'bat', at.x, -at.y, { scale: 1.7, rot: Math.sin(t * 18 + o.id) * 0.25 }); }
    else if (o.kind === 'icicle') { const at = placeOf(o, run.b.x); const y = -at.y; const shake = at.y > 0 && at.y < 249 ? 0 : at.y ? Math.sin(t * 40) * 1.5 : 0; if (at.y) { c.fillStyle = 'rgba(255,61,74,.5)'; c.beginPath(); c.ellipse(o.x, 2, 15, 4, 0, 0, TAU); c.fill(); } // 떨어질 자리
      c.beginPath(); if (at.y) { c.moveTo(o.x - 11 + shake, y - 40); c.lineTo(o.x + 11 + shake, y - 40); c.lineTo(o.x + shake, y); } else { c.moveTo(o.x - 13, 0); c.lineTo(o.x - 8, -22); c.lineTo(o.x - 2, -14); c.lineTo(o.x + 2, -36); c.lineTo(o.x + 8, -16); c.lineTo(o.x + 13, 0); } c.closePath(); c.fillStyle = '#bfe6ff'; c.fill(); c.stroke(); c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(o.x - 5 + shake, y - (at.y ? 36 : 14)); c.lineTo(o.x + shake, y - (at.y ? 36 : 28)); c.lineTo(o.x - 1 + shake, y - (at.y ? 14 : 4)); c.closePath(); c.fill(); }
    else if (o.kind === 'spike') { for (const [x, tall] of [[-10, 25], [10, 23], [0, 37]]) { c.beginPath(); c.moveTo(o.x + x - 7, 0); c.lineTo(o.x + x, -tall); c.lineTo(o.x + x + 7, 0); c.closePath(); c.fillStyle = '#c9d2e6'; c.fill(); c.stroke(); c.fillStyle = '#ff3d4a'; c.beginPath(); c.moveTo(o.x + x - 2.6, -tall * 0.62); c.lineTo(o.x + x, -tall); c.lineTo(o.x + x + 2.6, -tall * 0.62); c.closePath(); c.fill(); } }
    else if (o.kind === 'wall') { // 눈이 빛나는 돌 석상
      for (let i = 0; i < 3; i++) { const z = 18 - i * 1.5; const g = c.createLinearGradient(o.x - z, 0, o.x + z, 0); g.addColorStop(0, '#a9a4bd'); g.addColorStop(1, '#5e586f'); c.fillStyle = g; c.beginPath(); c.roundRect(o.x - z, -30 - i * 29, z * 2, 30, 4); c.fill(); c.stroke(); }
      c.fillStyle = `rgba(255,60,74,${0.8 + 0.2 * Math.sin(t * 8)})`; for (const x of [-7, 7]) { c.beginPath(); c.moveTo(o.x + x - 5, -77); c.lineTo(o.x + x + 5, -73 - Math.sign(x) * -2); c.lineTo(o.x + x, -69); c.closePath(); c.fill(); } c.lineWidth = 2; c.strokeStyle = 'rgba(13,10,24,.7)'; c.beginPath(); c.moveTo(o.x - 8, -20); c.lineTo(o.x - 2, -12); c.lineTo(o.x + 7, -16); c.moveTo(o.x + 4, -48); c.lineTo(o.x + 9, -39); c.stroke(); }
    else if (o.kind === 'bar') { // 쇠사슬에 매달린 쇠창살
      c.lineWidth = 5; c.strokeStyle = '#6d6a80'; c.setLineDash([9, 5]); for (const x of [o.x + 14, o.x + o.w - 14]) { c.beginPath(); c.moveTo(x, -430); c.lineTo(x, -100); c.stroke(); } c.setLineDash([]); c.strokeStyle = LINE; c.lineWidth = 3;
      c.fillStyle = '#4b4860'; c.beginPath(); c.roundRect(o.x, -104, o.w, 58, 5); c.fill(); c.stroke(); c.fillStyle = '#2c2940'; for (let x = o.x + 12; x < o.x + o.w - 14; x += 24) c.fillRect(x, -94, 12, 38); c.fillStyle = '#ffb14a'; for (const x of [o.x + 7, o.x + o.w - 7]) { c.beginPath(); c.arc(x, -96, 3, 0, TAU); c.fill(); }
      for (let x = o.x + 8; x < o.x + o.w - 4; x += 16) { c.beginPath(); c.moveTo(x - 7, -47); c.lineTo(x, -29); c.lineTo(x + 7, -47); c.closePath(); c.fillStyle = '#d5dcec'; c.fill(); c.lineWidth = 2; c.stroke(); c.fillStyle = '#ff3d4a'; c.beginPath(); c.moveTo(x - 2.6, -36); c.lineTo(x, -29); c.lineTo(x + 2.6, -36); c.closePath(); c.fill(); } }
    else if (o.kind === 'wire') { // 굵은 사슬
      c.fillStyle = '#6b5a72'; for (const [x, y] of [[o.x, o.y], [o.x + o.w, o.y1]]) { const inPit = run.objs.some((p) => p.kind === 'pit' && x > p.x && x < p.x + p.w); c.fillStyle = '#6b5a72'; c.fillRect(x - 5, -y - 14, 10, y + 14 + (inPit ? 300 : 0)); c.strokeRect(x - 5, -y - 14, 10, y + 14 + (inPit ? 300 : 0)); c.fillStyle = '#ffd35a'; c.beginPath(); c.moveTo(x, -y - 34); c.lineTo(x + 9, -y - 20); c.lineTo(x, -y - 8); c.lineTo(x - 9, -y - 20); c.closePath(); c.fill(); c.stroke(); }
      const line = (w, col, dash) => { c.lineWidth = w; c.strokeStyle = col; c.setLineDash(dash); c.beginPath(); c.moveTo(o.x, -o.y); c.lineTo(o.x + o.w, -o.y1); c.stroke(); }; c.lineCap = 'butt'; line(10, LINE, []); line(6, '#e0b64c', [11, 6]); c.setLineDash([]); }
    else if (o.kind === 'rope') { const on = run.b.hang === o; const a = on ? REST + (0.95 - REST) * Math.sin(Math.min(1, run.b.swing) * Math.PI / 2) : run.b.let === o ? 0.95 * Math.cos(t * 4) : REST + Math.sin(t * 3 + o.id) * 0.04; const e = ropeEnd(o, a);
      c.lineWidth = 9; c.beginPath(); c.moveTo(o.x, -o.y); c.quadraticCurveTo((o.x + e.x) / 2, -(o.y + e.y) / 2 + 6, e.x, -e.y); c.stroke(); c.strokeStyle = '#6fbf57'; c.lineWidth = 5; c.stroke(); c.fillStyle = '#9be07c'; for (let i = 1; i < 5; i++) { const x = o.x + (e.x - o.x) * i / 5; const y = -(o.y + (e.y - o.y) * i / 5); c.beginPath(); c.ellipse(x + (i % 2 ? 7 : -7), y, 7, 3.4, i % 2 ? 0.5 : -0.5, 0, TAU); c.fill(); }
      c.strokeStyle = LINE; c.lineWidth = 3; c.fillStyle = on ? '#ffe27a' : '#c08bff'; c.beginPath(); c.arc(e.x, -e.y, 10 + (on ? 0 : Math.sin(t * 8) * 1.5), 0, TAU); c.fill(); c.stroke(); sprite(c, 'd0', o.x, -o.y - 16, { scale: 4.2 }); }
    else { const y = -o.y - 4 + Math.sin(t * 4 + o.x) * 4; const heal = o.kind === 'potion'; const g = c.createRadialGradient(o.x, y, 4, o.x, y, 34); g.addColorStop(0, heal ? 'rgba(140,255,160,.75)' : 'rgba(255,220,110,.8)'); g.addColorStop(1, 'rgba(255,220,110,0)'); c.fillStyle = g; c.fillRect(o.x - 36, y - 36, 72, 72);
      c.strokeStyle = heal ? '#7fe08a' : '#e0b64c'; c.lineWidth = 2.5; c.fillStyle = 'rgba(20,14,40,.75)'; c.beginPath(); c.arc(o.x, y, 22 + Math.sin(t * 6) * 1.5, 0, TAU); c.fill(); c.stroke(); sprite(c, { potion: 'meat', magnet: 'p_magnet', giant: 'p_might', turbo: 'p_boots' }[o.kind], o.x, y, { scale: 1.15 }); }
  }
}
/** 달리는 모습의 이름 (같이 달리는 친구에게도 이것을 보낸다) */
export const poseOf = (run) => (run.lift > 0 || run.b.hang ? 'hang' : run.b.slide ? 'slide' : run.b.ground ? 'run' : 'jump');
