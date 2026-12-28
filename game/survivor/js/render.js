// 판타지 서바이벌 그리기 (캔버스). world(혼자·판을 여는 사람은 World, 참가한 사람은 Replica)를 읽기만 하고, 생긴 일로 번쩍임·숫자를 만든다
import { grow, isMine } from './codec.js?v=ad8ddc6f';
import { ATLAS, ATLAS_VERSION } from './atlas.js?v=ad8ddc6f';
import { cloudFrom } from './pvp.js?v=ad8ddc6f';
import { gemSize } from './game.js?v=ad8ddc6f';
import { BOSS_POWER, BOSS_MOVES, BOSS_WALL, reviveTime, HEROES, ULTS, ULT_COLOR } from './data.js?v=ad8ddc6f';
import { drawUlt, drawUltHero, route } from './ultfx.js?v=ad8ddc6f';
import { PFX, PFX_VERSION } from './pfx.js?v=ad8ddc6f';
import { Gait } from './gait.js?v=ad8ddc6f';
import { PropArt, LOW_DECO } from './propfx.js?v=ad8ddc6f';
import { MOVES } from './boss.js?v=ad8ddc6f';
import { PICK_FX, drawPick, drawTreasure, drawTreasureGlow } from './pickfx.js?v=ad8ddc6f';
import { boomLife, drawBoom, drawFireball, drawBurning, drawTrap } from './firefx.js?v=ad8ddc6f';
import { Hits } from './hitfx.js?v=ad8ddc6f';
import { crowdPlan, weakShot, weakZone, weakAura, weakFx } from './crowd.js?v=ad8ddc6f';
import { hash, patches, edgeAt, onPatch, under, isMix, mixAt, regionAt, REGIONS } from './terrain.js?v=ad8ddc6f';

const TAU = Math.PI * 2;
const PFX_URL = `${new URL('../img/pfx.webp', import.meta.url).href.split('?')[0]}?v=${PFX_VERSION}`;
/** 기술 이펙트의 진하기. 아무리 겹쳐도 이보다 진해지지 않는다. 겨루기는 상대의 기술이 곧 위험이라 조금 진하게 */
export const FX_SEE = { solo: 0.6, pvp: 0.8 };
/** 땅에서 일어나는 것은 몬스터 아래, 나머지(번개·불·베기…)는 몬스터 위에 옅게 */
const LOW_FX = new Set(['wave', 'puff']); const PICK_TYPES = new Set(['pick', 'ring']);
const BOSS_RIM = '#ff3d4a'; const ITEM_RIM = '#fff3b0'; // 이펙트에 덮여도 보이게 그 위에 그리는 테두리
const waveLife = (e) => (e.tone === 1 ? 0.8 : e.tone === 2 && e.r > 80 ? 0.95 : 0.38);
export const ATLAS_URL = `${new URL('../img/atlas.png', import.meta.url).href.split('?')[0]}?v=${ATLAS_VERSION}`;
const FIREBALL = { s_flame: 8, s_flame2: 11 }; const TRAPS = new Set(['mine', 'mine2']); // 불 이펙트로 그리는 것
const LEFT_ART = new Set(['s_arrow', 's_spear']); // 왼쪽을 보고 그려진 화살
/** 맵마다 땅 타일(k = 0~39 무작위), 느려지는 땅 그림, 꾸미기 [그림, 크기] */
const LOOK = {
  forest: { tile: (k) => (k < 3 ? `g${3 + k}` : `g${k % 3}`), tint: 'rgba(120,170,90,.16)', deco: [0, 0, 2, 2, 7, 7, 7, 1, 9, 3, 4, 5, 6, 8].map((n) => [`d${n}`, n < 3 || n === 9 ? 1.9 : 1.25]), many: 46 },
  desert: { tile: (k) => (k < 4 ? `sand${5 + k}` : `sand${1 + (k % 4)}`), tint: 'rgba(150,95,30,.2)', deco: [['e0', 1.3], ['e0', 1.3], ['e0', 1.1], ['e1', 1.2], ['e1', 1.2], ['d3', 1.3], ['d4', 1.4], ['e3', 1.5], ['e5', 1.5], ['e2', 1.4], ['e4', 1.4]], many: 30, patch: { fill: ['quick0', 'quick1'], deep: null, rim: 'rgba(92,60,18,.75)', foam: 'rgba(214,176,104,.55)' } },
  lake: { tile: (k) => (k < 5 ? `g${3 + (k % 3)}` : `g${k % 3}`), tint: 'rgba(90,190,140,.16)', deco: [['d0', 1.9], ['d2', 1.9], ['l0', 1.9], ['d7', 1.25], ['d7', 1.25], ['d7', 1.1], ['l1', 1.4], ['l2', 1.4], ['d3', 1.25]], many: 44, patch: { fill: ['water0', 'water1', 'water2', 'water3'], deep: ['deep0', 'deep1', 'deep2', 'deep3'], rim: 'rgba(196,176,112,.95)', foam: 'rgba(235,255,255,.8)' } },
};
LOOK.snow = { tile: (k) => `snow${k % 4}`, tint: 'rgba(150,190,240,.12)', deco: [['n0', 1.9], ['n0', 1.7], ['n1', 1.9], ['n1', 1.6], ['n2', 1.25], ['n2', 1.2], ['n4', 1.5], ['n4', 1.2], ['d3', 1.25], ['m2', 1.4]], many: 44, patch: { fill: ['iced0', 'iced1', 'iced2', 'iced3'], deep: null, rim: 'rgba(120,160,205,.9)', foam: 'rgba(240,252,255,.9)' } };
LOOK.rock = { tile: (k) => `rock${k % 4}`, tint: 'rgba(90,70,40,.12)', deco: [['m0', 2.6], ['m0', 2.1], ['m0', 1.6], ['boulder', 2.4], ['boulder', 1.7], ['e0', 1.2], ['m1', 1.4], ['d4', 1.4], ['m3', 1.5]], many: 46, patch: { fill: ['rubble0', 'rubble1', 'rubble2', 'rubble3'], deep: null, rim: 'rgba(48,38,28,.85)', foam: 'rgba(170,150,120,.5)' } };
// 성 내부: 대리석 바닥에 붉은 융단이 길게. 지하 던전: 어두운 돌바닥에 쇠창살 배수구와 녹색 늪
LOOK.castle = { tile: (k) => `hall${k % 4}`, tint: 'rgba(40,24,40,.22)', over: carpet, deco: [['d3', 1.2], ['d4', 1.3]], many: 0, patch: { fill: ['ruin0', 'ruin1', 'ruin2', 'ruin3'], deep: null, still: true, rim: 'rgba(40,30,38,.85)', foam: 'rgba(190,178,170,.45)' } };
LOOK.dungeon = { tile: (k) => `cell${k % 4}`, tint: 'rgba(12,14,34,.1)', over: drains, deco: [['b1', 1]], many: 0, patch: { fill: ['murk0', 'murk1', 'murk2', 'murk3'], deep: null, rim: 'rgba(14,22,14,.9)', foam: 'rgba(150,230,110,.5)' } };
function carpet(g) { // 세로 융단 둘과 가장자리의 금실, 돌바닥의 어두운 무늬 칸
  g.fillStyle = 'rgba(20,14,34,.2)'; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if ((x + y) % 2) g.fillRect(x * 32, y * 32, 32, 32);
  g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(188, 0, 104, 512); g.fillStyle = '#7a1f2b'; g.fillRect(192, 0, 96, 512); g.fillStyle = '#8f2a35'; g.fillRect(208, 0, 64, 512);
  g.fillStyle = '#c99a3e'; g.fillRect(196, 0, 4, 512); g.fillRect(280, 0, 4, 512); for (let y = 0; y < 512; y += 64) { for (const [r, col] of [[15, '#c99a3e'], [10, '#7a1f2b'], [4, '#c99a3e']]) { g.fillStyle = col; g.beginPath(); g.moveTo(240, y + 32 - r); g.lineTo(240 + r, y + 32); g.lineTo(240, y + 32 + r); g.lineTo(240 - r, y + 32); g.fill(); } }
}
function drains(g) {
  for (const [x, y] of [[96, 64], [352, 320]]) { g.fillStyle = '#4b4e63'; g.fillRect(x, y, 64, 64); g.fillStyle = '#0b0d18'; g.fillRect(x + 5, y + 5, 54, 54); g.fillStyle = '#6d718a'; for (let i = 0; i < 4; i++) g.fillRect(x + 12 + i * 12, y + 5, 4, 54); g.fillStyle = '#565a72'; g.fillRect(x + 5, y + 30, 54, 4); }
  g.strokeStyle = 'rgba(8,10,20,.5)'; g.lineWidth = 2; for (const [x, y] of [[250, 90], [60, 300], [420, 190], [210, 430]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + 18, y + 14); g.lineTo(x + 14, y + 30); g.lineTo(x + 34, y + 44); g.stroke(); }
}
const RIVER = LOOK.lake.patch; const CHUNK = 512; // 겨루기 땅은 이 크기로 잘라 한 번 그려 두고 다시 쓴다
const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

const WIPE = 1.3; // 지역이 바뀌는 장면(초)

/** 공격 자리의 모양(원·줄·부채꼴). f = 차오른 만큼 */
function outline(c, m, f) { c.beginPath?.(); if (m.s === 0) c.arc(0, 0, m.r * f, 0, TAU); else if (m.s === 1) c.rect(0, -m.w, m.r * f, m.w * 2); else if (m.s === 3) { c.arc(0, 0, m.r, 0, TAU); c.arc(0, 0, m.r - (m.r - m.w) * f, 0, TAU, true); } else { c.moveTo(0, 0); c.arc(0, 0, m.r * f, -m.w / 100, m.w / 100); c.closePath(); } }

/** 달려오는 기술 · 하늘에서 떨어지는 기술 · 한꺼번에 여러 자리에 놓이는 기술 */
const RUSH = new Set(['charge', 'rush']); const FALL = new Set(['missile', 'chase', 'cage']); const MANY = new Set(['missile', 'chase', 'cage', 'cross', 'rake', 'arena', 'star', 'spin']);

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.c = canvas.getContext('2d', { alpha: false });
    this.fx = []; this.nums = []; this.hits = new Hits(); this.chips = new Map(); this.shake = 0; this.flash = 0; this.paths = new Map(); this.shown = null; this.wipe = 0;
    this.time = 0;
  }

  async load() {
    const img = new Image();
    img.src = ATLAS_URL;
    await img.decode();
    this.img = img;
    // 맞았을 때 번쩍이는 하얀 그림
    this.white = make(img.width, img.height);
    const w = this.white.getContext('2d');
    w.drawImage(img, 0, 0); w.globalCompositeOperation = 'source-in'; w.fillStyle = '#fff'; w.fillRect(0, 0, img.width, img.height);
    this.gait = new Gait(img, ATLAS); this.propArt = new PropArt((...a) => this.sprite(...a));
    this.lands = {}; this.chunks = new Map(); // 지역마다 처음 그릴 때 만든다
    // 암흑의 구름 한 덩이 (겨루기, 직접 그림)
    this.puffs = ['28,12,48', '58,28,92'].map((rgb) => {
      const o = make(96, 96); const q = o.getContext('2d'); const d = q.createRadialGradient(48, 48, 4, 48, 48, 48);
      d.addColorStop(0, `rgba(${rgb},.95)`); d.addColorStop(0.55, `rgba(${rgb},.7)`); d.addColorStop(1, `rgba(${rgb},0)`);
      q.fillStyle = d; q.fillRect(0, 0, 96, 96); return o;
    });
    // 즉사하는 자리의 검은 구름: 뭉게뭉게 여러 덩이를 한 장으로
    this.soot = make(128, 128); const soot = this.soot.getContext('2d');
    for (const [x, y, r] of [[64, 70, 44], [36, 74, 30], [92, 76, 30], [50, 46, 30], [80, 44, 28], [64, 94, 26], [24, 60, 18], [106, 58, 18]]) { const q = soot.createRadialGradient(x, y - r * 0.2, r * 0.1, x, y, r); q.addColorStop(0, 'rgba(20,8,12,.62)'); q.addColorStop(0.6, 'rgba(6,2,6,.5)'); q.addColorStop(1, 'rgba(6,2,6,0)'); soot.fillStyle = q; soot.fillRect(x - r, y - r, r * 2, r * 2); }
    // 이펙트 그림(pixelfx)은 크므로 게임을 막지 않고 뒤에서 받는다. 받기 전·못 받으면 코드로 그린 이펙트
    const fx = new Image(); fx.src = PFX_URL; fx.decode().then(() => { this.pfx = fx; }, () => {});
    this.gem = ['#4aa3ff', '#46d160', '#ff4d5e'].map((color, i) => {
      const s = 10 + i * 2; const o = make(s, s + 3); const q = o.getContext('2d');
      const path = (m) => { q.beginPath(); q.moveTo(s / 2, m); q.lineTo(s - m, (s + 3) / 2); q.lineTo(s / 2, s + 3 - m); q.lineTo(m, (s + 3) / 2); q.closePath(); };
      path(0); q.fillStyle = '#0b1020'; q.fill(); path(1.6); q.fillStyle = color; q.fill();
      q.fillStyle = 'rgba(255,255,255,.75)'; q.fillRect(s / 2 - 1.5, 3.5, 2, 3);
      return o;
    });
  }

  /** 타일 16×16칸을 한 장으로 */
  sheet(name, tint) {
    const o = make(512, 512); const g = o.getContext('2d');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const [sx, sy, sw, sh] = ATLAS[name(hash(x + 5, y + 9) % 40)]; g.drawImage(this.img, sx, sy, sw, sh, x * 32, y * 32, 32, 32); }
    if (tint) { g.fillStyle = tint; g.fillRect(0, 0, 512, 512); }
    return o;
  }
  land(map) {
    if (this.lands[map]) return this.lands[map];
    const { tile, tint, patch, over } = LOOK[map]; const fill = (list) => list && this.c.createPattern(this.sheet((k) => list[k % list.length]), 'repeat');
    const ground = this.sheet(tile, tint); over?.(ground.getContext('2d'));
    return (this.lands[map] = { ground, floor: this.c.createPattern(ground, 'repeat'), fill: fill(patch?.fill), deep: fill(patch?.deep) });
  }

  /** 물·흐르는 모래: 울퉁불퉁한 웅덩이 */
  drawPatches(map, left, top, vw, vh) {
    const { c } = this;
    const path = (o, k, more = 0) => { c.beginPath(); for (let i = 0; i <= 44; i++) { const a = (i / 44) * TAU; const r = edgeAt(o, a) * k + more; c.lineTo(o.x + Math.cos(a) * r, o.y + Math.sin(a) * r); } c.closePath(); };
    for (const o of patches(map, left, top, left + vw, top + vh)) {
      const look = LOOK[o.map].patch; const land = this.land(o.map); const still = look.still ?? (o.map === 'snow' || o.map === 'rock'); const wave = still ? 0 : Math.sin(this.time * 1.6 + o.p); c.lineJoin = 'round';
      path(o, 1, 7); c.fillStyle = look.rim; c.fill();
      path(o, 1); c.fillStyle = land.fill; c.fill();
      if (land.deep) { path(o, 0.62); c.globalAlpha = 0.5; c.fillStyle = land.deep; c.fill(); path(o, 0.42); c.fill(); c.globalAlpha = 1; }
      c.strokeStyle = look.foam; c.lineWidth = 2.4 + wave * 0.8; path(o, 1, -2 + wave * 1.5); c.stroke(); if (still) continue;
      const k = (this.time * 0.22 + o.q) % 1; c.globalAlpha = (land.deep ? 1 - k : k) * 0.5; c.lineWidth = 1.5; path(o, land.deep ? 0.55 + k * 0.4 : 0.9 - k * 0.7); c.stroke(); c.globalAlpha = 1; // 물결은 밖으로, 모래는 안으로
    }
  }

  /** 겨루기 땅 한 조각: 지역마다 바닥을 깔고, 경계에 강이나 수풀을 놓는다. 경계 둘레만 촘촘히(4) 본다 */
  chunk(map, cx, cy) {
    const key = `${map}/${cx},${cy}`; let o = this.chunks.get(key);
    if (o) { this.chunks.delete(key); this.chunks.set(key, o); return o; }
    const x0 = cx * CHUNK; const y0 = cy * CHUNK; const im = make(CHUNK, CHUNK); const g = im.getContext('2d'); const cells = {}; const wet = { rim: [], water: [], deep: [] }; const glints = [];
    const put = (x, y, n) => { const at = mixAt(map, x0 + x + n / 2, y0 + y + n / 2); if (n > 4 && at.edge < at.half + 34) { for (let i = 0; i < n; i += n / 4) for (let j = 0; j < n; j += n / 4) put(x + i, y + j, n / 4); return; }
      (cells[at.map] ??= []).push([x, y, n]);
      if (at.kind === 'river' && at.edge < at.half + 7) { wet.rim.push([x, y, n]); if (at.edge < at.half) wet.water.push([x, y, n]); if (at.edge < at.half * 0.55) wet.deep.push([x, y, n]); } };
    for (let y = 0; y < CHUNK; y += 16) for (let x = 0; x < CHUNK; x += 16) put(x, y, 16);
    const paint = (list, style, alpha = 1) => { if (!list?.length) return; g.fillStyle = style; g.globalAlpha = alpha; g.beginPath(); for (const [x, y, n] of list) g.rect(x, y, n, n); g.fill(); g.globalAlpha = 1; };
    for (const r of REGIONS) if (cells[r]) paint(cells[r], this.land(r).floor);
    const { fill, deep } = this.land('lake'); paint(wet.rim, RIVER.rim); paint(wet.water, fill); paint(wet.deep, deep, 0.55);
    for (let y = -24; y < CHUNK + 24; y += 19) for (let x = -24; x < CHUNK + 24; x += 19) { // 수풀은 옆 조각에 걸친 것도 그려야 이어진다
      const wx = Math.floor((x0 + x) / 19) * 19; const wy = Math.floor((y0 + y) / 19) * 19; const at = mixAt(map, wx, wy); const k = hash(wx, wy);
      if (at.kind === 'bush' && at.edge < at.half - 4) { const [ax, ay, w, h] = ATLAS[['b0', 'd7', 'b1', 'b0'][k % 4]]; const z = 1 + (k % 7) * 0.05; g.drawImage(this.img, ax, ay, w, h, wx - x0 + (k >>> 8) % 9 - 16 * z, wy - y0 + (k >>> 12) % 9 - 18 * z, 32 * z, 32 * z); }
      else if (at.kind === 'river' && at.edge < at.half * 0.8 && k % 3 === 0 && x >= 0 && y >= 0 && x < CHUNK && y < CHUNK) glints.push([wx, wy, k % 63 / 10]);
    }
    o = { im, glints }; this.chunks.set(key, o); if (this.chunks.size > 30) this.chunks.delete(this.chunks.keys().next().value);
    return o;
  }
  drawMix(map, left, top, vw, vh) {
    const { c } = this; const x1 = Math.floor((left + vw) / CHUNK); const y1 = Math.floor((top + vh) / CHUNK); const drawn = [];
    for (let cx = Math.floor(left / CHUNK); cx <= x1; cx++) for (let cy = Math.floor(top / CHUNK); cy <= y1; cy++) { const o = this.chunk(map, cx, cy); c.drawImage(o.im, cx * CHUNK, cy * CHUNK, CHUNK + 0.5, CHUNK + 0.5); drawn.push(o); }
    c.fillStyle = 'rgba(235,255,255,.75)'; for (const o of drawn) for (const [x, y, f] of o.glints) { const k = (this.time * 0.35 + f) % 1; c.globalAlpha = Math.sin(k * Math.PI) * 0.7; c.fillRect(x - 6 + k * 12, y, 7, 1.6); } c.globalAlpha = 1; // 반짝이는 물결
    // 걸어가기 전에 둘레를 한 장면에 하나씩 미리 만들어 둔다
    for (let cx = Math.floor((left - 260) / CHUNK); cx <= Math.floor((left + vw + 260) / CHUNK); cx++) for (let cy = Math.floor((top - 260) / CHUNK); cy <= Math.floor((top + vh + 260) / CHUNK); cy++) if (!this.chunks.has(`${map}/${cx},${cy}`)) { this.chunk(map, cx, cy); return; }
  }

  /** 화면 크기에 맞추고, 보이는 세계 크기를 돌려준다 */
  resize(w, h) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.zoom = Math.max(Math.min(w, h) / 380, Math.max(w, h) / 860);
    return { w: w / this.zoom, h: h / this.zoom };
  }

  reset() { this.fx = []; this.nums = []; this.hits = new Hits(); this.chips = new Map(); this.shake = 0; this.flash = 0; this.paths = new Map(); this.shown = null; this.wipe = 0; }

  sprite(name, x, y, { scale = 1, rot = 0, flip = false, white = false, alpha = 1, sy = 1 } = {}) {
    const a = ATLAS[name]; const c = this.c; const [ax, ay, w, h] = a;
    c.save();
    c.translate(x, y);
    if (rot) c.rotate(rot);
    c.scale(flip ? -scale : scale, scale * sy);
    if (alpha !== 1) c.globalAlpha = alpha;
    c.drawImage(white ? this.white : this.img, ax, ay, w, h, -w / 2, -h / 2, w, h);
    c.restore();
  }

  /** 뽑아 둔 이펙트 한 장. k = 0~1(한 번) 또는 흐른 초(되풀이). 아직 못 받았으면 false */
  effect(name, k, x, y, { scale = 1, alpha = 1 } = {}) {
    if (!this.pfx) return false; const f = PFX[name]; const i = f.loop ? Math.floor(((k / f.loop) % 1) * f.n) : Math.min(f.n - 1, Math.floor(k * f.n)); const [sx, sy] = f.at[i]; const { c } = this;
    c.globalAlpha = Math.max(0, Math.min(1, alpha)); c.drawImage(this.pfx, sx, sy, f.w, f.h, x - f.ox * scale, y - f.oy * scale, f.w * scale, f.h * scale); c.globalAlpha = 1; return true;
  }

  /** 옆에서 본 얼음을 작게 나눠 위에서 본 원 안 곳곳에서 솟게 한다 (가운데부터 바깥으로, 뒤에서 앞으로) */
  frost(k, x, y, r) {
    const n = this.busy ? 7 : 15; const list = Array.from({ length: n }, (_, i) => { const d = Math.sqrt((i + 0.4) / n); const a = i * 2.4; return [x + Math.cos(a) * d * r * 0.86, y + Math.sin(a) * d * r * 0.86 + 8, d, i]; }).sort((a, b) => a[1] - b[1]);
    for (const [px, py, d, i] of list) { const q = (k - d * 0.16) / 0.84; if (q > 0 && q < 1) this.effect('frost', q, px, py, { scale: (0.85 + (i % 3) * 0.2) * Math.min(1, 0.4 + q * 6), alpha: 1 }); }
  }

  /** 이번 장면에 생긴 일 → 번쩍임·숫자 */
  /** me = 내 번호. 회복·맞음 같은 내 일은 나에게만 보인다 */
  take(events, me = 0) {
    const ult = this.fx.some((f) => f.type === 'ult') || events.some((e) => e.type === 'ult'); // 필살기 동안은 피해 숫자가 화면을 가리지 않게
    for (const e of events) {
      if (!isMine(e, me)) continue;
      if (e.type === 'kill' && !ult) { const big = e.scale > 1.5; const boss = e.scale > 2; this.hits.burst(e.x, e.y, boss ? 34 : big ? 14 : this.busy || this.plan?.load > 0.5 ? 2 : 5, boss ? ['#ffd257', '#ffffff', '#ff5a3c'] : big ? ['#ffd257', '#ffffff'] : ['#ffffff', '#ffd9a0', '#c9b8ff'], boss ? 2 : big ? 1.4 : 1); if (big) this.hits.lines(e.x, e.y, boss ? 0.42 : 0.2); }
      if (e.type === 'dmg') { if (!ult) this.hits.hit(e, this.plan?.load, this.busy); if (this.nums.length < 45 && !ult) this.nums.push({ x: e.x + (Math.random() - 0.5) * 12, y: e.y, n: e.n, age: 0, color: '#fff' }); }
      else if (e.type === 'heal') this.nums.push({ self: true, x: 0, y: -24, n: `+${e.n}`, age: 0, color: '#6dff8a' });
      else if (e.type === 'hurt') { this.shake = 0.18; if (e.from !== 'cloud') this.hits.split = 0.15; }
      else if (e.type === 'gem') { if (this.fx.length < 160) this.addPick('gem', { size: e.size, life: 0.22 + e.size * 0.12 }); }
      else if (e.type === 'pick') this.addPick(e.kind);
      else if (e.type === 'ult') { const { name, sec } = ULTS[e.cls]; this.fx.push({ ...e, age: 0, life: sec * 1.06, seed: Math.random() * 100, self: e.pl === me }); if (e.pl === me) this.nums.push({ self: true, x: 0, y: -64, n: name, age: 0, life: 1.4, size: 26, color: '#fff0a0' }); }
      else if (e.type === 'chest') { if (e.boss) this.shake = 0.3; this.addPick(e.boss ? 'boss' : 'chest'); }
      else if (e.type === 'drop') this.fx.push({ type: 'pick', kind: 'drop', x: e.x, y: e.y, age: 0, life: 1.1, seed: Math.random() * 100 }, { type: 'dark', x: e.x, y: e.y, age: 0, life: 1.3 });
      else if (e.type === 'star') this.fx.push({ type: 'pick', kind: 'gem', size: 0, x: e.x, y: e.y, age: 0, life: 0.5, seed: Math.random() * 100 }, { type: 'wave', x: e.x, y: e.y, r: 70, tone: 2, keep: true, age: 0, life: 0.45 });
      else if (e.type === 'chip' || e.type === 'smash') this.propArt.add(e, this.shown);
      else if (e.type === 'levelup') this.fx.push({ type: 'ring', self: true, age: 0, life: 1.1 });
      else if (e.type === 'skill' && e.kind === 'stay') this.fx.push({ ...e, type: 'wave', r: 46, tone: 4, age: 0, life: 0.3 });
      else if (e.type === 'skill') this.fx.push({ ...e, type: e.kind === 'blink' ? 'blink' : 'puff', age: 0, life: e.kind === 'blink' ? 0.6 : 0.35 });
      else if (['slash', 'boom', 'bolt', 'kill', 'wave', 'beam'].includes(e.type) && this.fx.length < 160) {
        if (this.plan && !this.plan.dim && weakFx(this.plan, e)) continue; // 안 그릴 것이 센 기술의 자리를 차지하지 않게
        this.fx.push({ ...e, age: 0, life: { slash: 0.2, boom: boomLife(e.r), bolt: 0.42, kill: 0.22, wave: waveLife(e), beam: 0.24 }[e.type], seed: Math.random() * 1000 });
      }
    }
  }

  /** 아이템을 먹은 번쩍임. 먹은 사람(나)을 따라다닌다 */
  addPick(kind, more = {}) {
    const [life, text, color] = PICK_FX[kind] ?? [];
    this.fx.push({ type: 'pick', kind, self: true, age: 0, life, seed: Math.random() * 100, ...more });
    if (text) this.nums.push({ self: true, x: 0, y: kind === 'boss' ? -52 : -40, n: text, age: 0, life: kind === 'boss' ? 1.6 : 1, size: kind === 'boss' ? 22 : 15, color });
  }

  /** fxDt = 번쩍임만 흐르는 시간 (상자 창이 열려 세상이 멈춘 동안에도 번쩍임은 끝까지 보여 준다) */
  draw(world, dt, fxDt = dt) {
    this.time += dt; if (dt) this.lag = (this.lag ?? 0) * 0.96 + dt * 0.04; // 느린 기기에서는 불 이펙트를 간단히
    this.busy = this.lag > 0.027 || (this.busy && this.lag > 0.021);
    const { c, dpr, zoom, w, h } = this; const p = world.me;
    this.shake = Math.max(0, this.shake - fxDt); this.flash = Math.max(0, this.flash - fxDt);
    const vw = w / zoom; const vh = h / zoom;
    c.setTransform(dpr * zoom, 0, 0, dpr * zoom, 0, 0);
    c.imageSmoothingEnabled = false;
    const left = p.x - vw / 2 + (this.shake ? Math.sin(this.time * 90) * 3 : 0); const top = p.y - vh / 2;
    c.translate(-left, -top); this.box = { left, top, vw, vh };

    // 지역이 바뀌면 하얗게 덮였다가 새 지역이 나타난다
    if (this.shown === null) this.shown = world.map; else if (this.shown !== world.map && !this.wipe) this.wipe = WIPE;
    if (this.wipe) { this.wipe = Math.max(0, this.wipe - fxDt); if (this.wipe < WIPE * 0.55) this.shown = world.map; }
    const map = this.shown; const mix = isMix(map);
    if (mix) this.drawMix(map, left, top, vw, vh);
    else { const { ground } = this.land(map); for (let gx = Math.floor(left / 512) * 512; gx < left + vw; gx += 512) for (let gy = Math.floor(top / 512) * 512; gy < top + vh; gy += 512) c.drawImage(ground, gx, gy, 512.5, 512.5); }
    this.drawPatches(map, left, top, vw, vh);
    // 나무·기둥 (자리는 좌표로 정해져 늘 같다, 부딪히지 않음)
    const D = 150;
    for (let cx = Math.floor((left - 40) / D); cx <= (left + vw + 40) / D; cx++) for (let cy = Math.floor((top - 40) / D); cy <= (top + vh + 40) / D; cy++) {
      const k = hash(cx, cy); if (!cx && !cy) continue; const x = cx * D + (k >>> 12) % 110; const y = cy * D + (k >>> 20) % 110;
      let look = LOOK[map]; if (mix) { const at = mixAt(map, x, y); if (at.edge < at.half + 20) continue; look = LOOK[at.map]; }
      if (k % 100 > look.many) continue; const [name, scale] = look.deco[(k >>> 8) % look.deco.length]; if (world.props && !LOW_DECO.has(name)) continue;
      if (!look.patch || !onPatch(map, x, y, 14)) this.sprite(name, x, y, { scale, alpha: 0.92 });
    }
    this.propArt.draw(c, world, map, left, top, vw, vh, this.time, fxDt);
    if (world.mission) this.drawMission(world.mission);

    // 순서(아래 → 위): 땅의 이펙트 → 아이템 → 몬스터 → 보스 → 하늘의 이펙트(옅게) → 아이템·보스 테두리 → 사람 → 몬스터의 공격 자리
    this.fx = this.fx.filter((f) => f.age < f.life); for (const f of this.fx) f.age += fxDt;
    for (const f of this.fx) if (f.type === 'ult' && f.cls === 'rogue' && !f.path) { const o = world.players[f.pl] ?? p; f.path = route(world.enemies.map((e) => ({ x: e.x - o.x, y: e.y - o.y })), vw, vh); }
    const plan = this.plan = crowdPlan(this.weapons, world.players.length, !!world.pvp); // 기술이 많아지면 옅게
    if (plan.load && plan.dim) this.soften(world, left, top, () => { this.drawGround(world, true); this.drawFx(world, true, true); }, plan.see * plan.dim);
    this.soften(world, left, top, () => { this.drawGround(world, false); this.drawFx(world, true, false); }, plan.see);
    const seen = (o, m = 40) => o.x > left - m && o.x < left + vw + m && o.y > top - m && o.y < top + vh + m;
    if (world.marks?.length) this.drawMarks(world.marks);
    this.drawPicks(p);
    for (const it of world.items) if (it.boss && seen(it, 60)) { this.effect('beam', this.time, it.x, it.y + 10, { scale: 1.5 }); drawTreasureGlow(c, it.x, it.y, this.time); }
    for (const g of world.gems) if (seen(g, 10)) { const im = this.gem[gemSize(g.v)]; c.drawImage(im, g.x - im.width / 2, g.y - im.height / 2); }
    for (const it of world.items) {
      if (!seen(it)) continue;
      const up = Math.sin(this.time * 4 + it.x) * 2;
      if (it.boss) drawTreasure(c, it.x, it.y + up, this.time); else if (it.kind === 'chest') this.chest(it.x, it.y + up); else this.sprite(it.kind, it.x, it.y + up, { scale: 0.85 });
    }

    // 아래쪽에 있는 것이 앞에 오게, 보스는 일반 몬스터보다 앞에
    const list = world.enemies.filter((e) => seen(e, e.boss ? 130 : 70));
    const people = [...world.players.filter((o) => o !== p && !o.gone && !(world.pvp && (o.down || world.hides(o)))), p]; // 나를 맨 나중에
    list.sort((a, b) => !!a.boss - !!b.boss || a.y - b.y);
    for (const e of list) {
      const wob = this.time * (e.speed / 9) + e.id;
      const still = e.freeze > 0 || e.fixed;
      const fly = e.kind === 'bat' || e.kind === 'firebat' || e.kind === 'ghost' || e.kind === 'eye' || e.kind === 'flyskull' || e.kind === 'wraith';
      const o = { scale: e.scale, flip: e.face > 0, rot: still ? 0 : Math.sin(wob) * (fly ? 0.05 : 0.1), sy: fly && !still ? 1 + Math.sin(wob * 2.2) * 0.12 : 1 };
      const lift = (e.air ?? 0) * 150; if (e.boss) { c.fillStyle = `rgba(0,0,0,${0.34 - (e.air ?? 0) * 0.14})`; c.beginPath(); c.ellipse(e.x, e.y + e.r * 0.9, e.r * (1.1 - (e.air ?? 0) * 0.4), e.r * 0.42, 0, 0, TAU); c.fill(); }
      const y = e.y - lift - (still ? 0 : Math.abs(Math.sin(wob)) * (fly ? 4 : 2.5)) - (e.scale - 1) * 8;
      if (e.elite) { c.fillStyle = 'rgba(255,205,70,.28)'; c.beginPath(); c.ellipse(e.x, e.y + 6 * e.scale + 7, 17 * e.scale, 7 * e.scale, 0, 0, TAU); c.fill(); }
      const m = this.hits.move(e, p.x); const x = e.x + (m?.x ?? 0); if (m) o.rot += m.rot; // 맞으면 뒤로 휘청
      if (e.boss) e.at = { x, y, o }; if (m?.split) this.split(e.kind, x, y, o, m.split * 5); this.sprite(e.kind, x, y, o); if (m?.white) this.sprite(e.kind, x, y, { ...o, white: true, alpha: m.white * (e.boss ? 0.5 : 1) }); // 하얗게는 아주 잠깐, 그 뒤로는 모습이 보일 만큼만
      if (e.freeze > 0 || e.slow > 0) { c.fillStyle = e.freeze > 0 ? 'rgba(150,220,255,.3)' : 'rgba(120,190,255,.14)'; c.beginPath(); c.ellipse(e.x, e.y, e.r * 1.1, e.r * 1.25, 0, 0, TAU); c.fill(); }
    }

    const paths = new Map(); // 불덩이가 지나온 자리 (꼬리를 그린다)
    if (!plan.load) this.drawShots(world, seen, paths, false, world.pvp ? 1 : 0.85);
    else for (const faint of [true, false]) { const k = plan.see * (faint ? plan.dim : 1); if (k && world.shots.some((b) => weakShot(plan, b) === faint)) this.soften(world, left, top, () => this.drawShots(world, seen, paths, faint, 1), k, 0.85); }
    this.paths = paths;
    const high = (test) => this.fx.some((f) => !LOW_FX.has(f.type) && !PICK_TYPES.has(f.type) && test(f));
    if (plan.dim && high((f) => weakFx(plan, f))) this.soften(world, left, top, () => this.drawFx(world, false, true), plan.see * plan.dim);
    if (high((f) => f.type !== 'ult' && !weakFx(plan, f))) this.soften(world, left, top, () => this.drawFx(world, false, false), plan.see);
    if (high((f) => f.type === 'ult')) this.soften(world, left, top, () => this.drawFx(world, false, false, true)); // 필살기는 늘 진하게
    for (const it of world.items) if (seen(it) && !it.boss) { const y = it.y + Math.sin(this.time * 4 + it.x) * 2; if (it.kind === 'chest') { c.strokeStyle = ITEM_RIM; c.lineWidth = 1.6; c.strokeRect(it.x - 14, y - 11, 28, 22); } else this.rim(it.kind, it.x, y, { scale: 0.85 }, ITEM_RIM); }
    for (const e of list) if (e.boss) { this.sprite(e.kind, e.at.x, e.at.y, { ...e.at.o, alpha: 0.45 }); this.rim(e.kind, e.at.x, e.at.y, e.at.o, BOSS_RIM); }
    this.hits.step(fxDt); this.hits.draw(c); this.propArt.drawBits(c, fxDt);
    if (world.zone) this.drawCloud(world.zone, left, top, vw, vh);
    this.drawNums(p, fxDt);
    for (const o of people) this.hero(world, o);
    if (world.wall) this.drawWall(world.wall);
    if (world.marks?.length) this.drawMarkTop(world.marks);
    for (const b of world.bullets) this.drawBullet(b);

    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.flash) { c.fillStyle = `rgba(255,255,255,${this.flash * 1.8})`; c.fillRect(0, 0, w, h); }
    if (world.mission) this.drawGoals(world.mission, left, top, vw, vh);
    if (this.wipe) { const k = this.wipe / WIPE; c.fillStyle = `rgba(240,248,255,${k > 0.55 ? (1 - k) / 0.45 : k / 0.55})`; c.fillRect(0, 0, w, h); }
    if (world.zone) this.drawCloudMark(world); else if (!world.pvp) this.drawFar(world, left, top);
    this.hits.drawLines(c, w, h, (f) => ({ x: Math.max(0, Math.min(w, (f.x - left) * zoom)), y: Math.max(0, Math.min(h, (f.y - top) * zoom)) }));
    if (this.shake) { c.fillStyle = `rgba(210,20,30,${this.shake})`; c.fillRect(0, 0, w, h); }
  }

  /** 기술 이펙트를 따로 한 장에 다 그린 뒤 옅게 덮는다. 번개 여럿이 겹쳐도 그 아래가 비쳐 보인다 */
  soften(world, left, top, draw, k = 1, see = world.pvp ? FX_SEE.pvp : FX_SEE.solo) {
    const { c: main, w, h, zoom } = this; const o = (this.layer ??= make(1, 1));
    if (o.width !== Math.ceil(w) || o.height !== Math.ceil(h)) { o.width = Math.ceil(w); o.height = Math.ceil(h); }
    const c = o.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, o.width, o.height); c.setTransform(zoom, 0, 0, zoom, -left * zoom, -top * zoom); c.imageSmoothingEnabled = false;
    this.c = c;
    draw();
    this.c = main; main.globalAlpha = see * k; main.drawImage(o, left, top, o.width / zoom, o.height / zoom); main.globalAlpha = 1;
  }

  /** 땅에 깔리는 것: 독·불·방패의 빛·폭발 덫 */
  drawGround(world, faint) {
    const { c, plan } = this;
    const burning = world.zones.reduce((n, z) => n + (z.look === 1), 0) > 6 || this.busy; // 불이 많으면 하나하나는 간단히
    for (const z of world.zones) {
      if (weakZone(plan, z) !== faint) continue;
      const a = Math.min(1, z.life * 2.5) * 0.62; const s = (z.r * 2) / 30;
      const [one, two] = [['c_poison', 'c_poison2'], ['c_fire', 'c_fire2']][z.look ?? 0];
      if (z.look === 1) { drawBurning(c, z, a / 0.62, this.time, burning); continue; }
      this.sprite(Math.floor(this.time * 5 + z.max) % 2 ? one : two, z.x, z.y, { scale: s, alpha: a });
    }
    if (weakAura(plan) === faint) for (const o of world.players) {
      if (!o.aura || o.down || o.gone || (world.pvp && world.hides(o))) continue;
      const r = o.aura.radius * (1 + Math.sin(this.time * 5) * 0.02);
      const g = c.createRadialGradient(o.x, o.y, r * 0.2, o.x, o.y, r);
      const col = o.aura.evolved ? '255,190,70' : '255,240,150';
      g.addColorStop(0, `rgba(${col},.08)`); g.addColorStop(0.85, `rgba(${col},.26)`); g.addColorStop(1, `rgba(${col},.05)`);
      c.fillStyle = g; c.beginPath(); c.arc(o.x, o.y, r, 0, TAU); c.fill();
      c.strokeStyle = `rgba(${col},.55)`; c.lineWidth = 1.5; c.stroke();
      for (let i = 0; i < 3; i++) { const t = this.time * 1.6 + (i / 3) * TAU; this.sprite(o.aura.evolved ? 'aura2' : 'aura', o.x + Math.cos(t) * r * 0.86, o.y + Math.sin(t) * r * 0.86, { scale: o.aura.evolved ? 0.9 : 0.7 }); } // 빛의 가장자리를 도는 방패
    }
    for (const b of world.shots) if (TRAPS.has(b.sprite) && weakShot(plan, b) === faint) drawTrap(c, b.x, b.y, 22 * b.scale + 8, this.time);
  }

  /** 색 갈라짐: 주황과 민트로 물든 그림을 양옆으로. far = 벌어진 거리 */
  split(name, x, y, o, far) {
    if (!ATLAS[name] || far < 0.4) return; const [ax, ay, w, h] = ATLAS[name]; const { c } = this;
    for (const [color, s] of [['#ff7a3c', -1], ['#4dffc3', 1]]) {
      const key = name + color; let im = (this.rims ??= new Map()).get(key);
      if (!im) { im = make(w, h); const g = im.getContext('2d'); g.drawImage(this.white, ax, ay, w, h, 0, 0, w, h); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, w, h); this.rims.set(key, im); }
      c.save(); c.globalAlpha = 0.75; c.translate(x + s * far, y); if (o.rot) c.rotate(o.rot); c.scale(o.flip ? -o.scale : o.scale, o.scale * (o.sy ?? 1)); c.drawImage(im, -w / 2, -h / 2); c.restore();
    }
  }
  /** 그림의 테두리만 그린다. 처음 쓸 때 만들어 둔다 */
  rim(name, x, y, { scale = 1, rot = 0, flip = false, sy = 1 }, color) {
    if (!ATLAS[name]) return; const [ax, ay, w, h] = ATLAS[name]; const key = name + color; let o = (this.rims ??= new Map()).get(key);
    if (!o) {
      o = make(w + 4, h + 4); const g = o.getContext('2d'); const put = (im, dx, dy) => g.drawImage(im, ax, ay, w, h, 2 + dx, 2 + dy, w, h);
      for (let i = 0; i < 8; i++) put(this.white, Math.round(Math.cos(i * TAU / 8)), Math.round(Math.sin(i * TAU / 8)));
      g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, w + 4, h + 4); g.globalCompositeOperation = 'destination-out'; put(this.white, 0, 0); this.rims.set(key, o);
    }
    const { c } = this; c.save(); c.translate(x, y); if (rot) c.rotate(rot); c.scale(flip ? -scale : scale, scale * sy); c.drawImage(o, -o.width / 2, -o.height / 2); c.restore();
  }

  /** 날아가는 무기 */
  drawShots(world, seen, paths, faint, alpha) {
    const { c } = this;
    for (const b of world.shots) {
      if (!seen(b) || weakShot(this.plan, b) !== faint) continue;
      if (FIREBALL[b.sprite]) {
        const path = this.paths.get(b.id) ?? []; paths.set(b.id, path); const end = path.at(-1);
        drawFireball(c, b.x, b.y, FIREBALL[b.sprite], path, this.time); if (!end || Math.hypot(b.x - end.x, b.y - end.y) > 5) { path.push({ x: b.x, y: b.y }); if (path.length > 9) path.shift(); }
        continue;
      }
      this.sprite(b.sprite, b.x, b.y, { scale: b.scale * grow(b), rot: b.rot + (LEFT_ART.has(b.sprite) ? Math.PI : 0), alpha });
    }
  }

  /** 몬스터가 쏜 탄: 어디서나 보이게 어두운 바탕과 빨간 테두리 */
  drawBullet(b) {
    const { c } = this; c.fillStyle = 'rgba(40,0,10,.75)'; c.strokeStyle = '#ff4338'; c.lineWidth = 2.2; c.beginPath(); c.arc(b.x, b.y, 9.5 + Math.sin(this.time * 14), 0, TAU); c.fill(); c.stroke();
    this.sprite('s_orb', b.x, b.y, { scale: 0.62, rot: this.time * 4 });
  }

  /** 특별 스테이지: 버틸 마법진, 모을 별 조각, 수정 아래의 빛 */
  drawMission(m) {
    const { c } = this; const beat = 0.75 + Math.sin(this.time * 5) * 0.25;
    for (const o of m.points) {
      if (o.done) continue;
      if (m.kind === 'hold') {
        const k = m.got / m.need; c.fillStyle = `rgba(110,190,255,${0.14 + beat * 0.08})`; c.beginPath(); c.arc(o.x, o.y, m.r, 0, TAU); c.fill();
        c.save(); c.translate(o.x, o.y); c.strokeStyle = '#a9dcff'; for (const [n, r, t] of [[5, 0.92, 1], [3, 0.6, -1.4]]) { c.rotate(this.time * 0.5 * t); c.lineWidth = 2; c.globalAlpha = 0.8; c.beginPath(); for (let i = 0; i <= n; i++) { const a = ((i * 2) / n) * TAU; c.lineTo(Math.cos(a) * m.r * r, Math.sin(a) * m.r * r); } c.stroke(); } c.restore();
        c.lineWidth = 5; c.strokeStyle = 'rgba(10,20,50,.6)'; c.beginPath(); c.arc(o.x, o.y, m.r, 0, TAU); c.stroke(); c.strokeStyle = '#7fe0ff'; c.beginPath(); c.arc(o.x, o.y, m.r, -TAU / 4, -TAU / 4 + k * TAU); c.stroke();
      } else {
        const g = c.createRadialGradient(o.x, o.y, 2, o.x, o.y, 38); g.addColorStop(0, `rgba(150,230,255,${0.6 * beat})`); g.addColorStop(1, 'rgba(120,200,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(o.x, o.y, 38, 0, TAU); c.fill();
        if (m.kind === 'collect') this.sprite('star', o.x, o.y + Math.sin(this.time * 4 + o.x) * 3, { scale: 1.05 });
      }
    }
  }
  /** 화면 밖에 있는 목표는 가장자리의 화살표로 */
  drawGoals(m, left, top, vw, vh) {
    const { c, w, h, zoom } = this; const cx = w / 2; const cy = h / 2;
    for (const o of m.points) {
      if (o.done || (o.x > left + 14 && o.x < left + vw - 14 && o.y > top + 70 && o.y < top + vh - 14)) continue;
      const dx = (o.x - left) * zoom - cx; const dy = (o.y - top) * zoom - cy; const k = Math.min((cx - 30) / Math.abs(dx || 1), (dy < 0 ? cy - 128 : cy - 40) / Math.abs(dy || 1)); const x = cx + dx * k; const y = cy + dy * k;
      c.save(); c.translate(x, y); c.rotate(Math.atan2(dy, dx)); c.fillStyle = '#7fe0ff'; c.strokeStyle = '#0b1020'; c.lineWidth = 3; c.lineJoin = 'round'; c.beginPath(); c.moveTo(17, 0); c.lineTo(-9, -12); c.lineTo(-3, 0); c.lineTo(-9, 12); c.closePath(); c.stroke(); c.fill(); c.restore();
    }
  }
  /** 겨루기에서 지금 서 있는 지역 */
  region(world) { return regionAt(world.map, world.me.x, world.me.y); }

  hero(world, p) {
    const ult = this.fx.find((f) => f.type === 'ult' && f.pl === p.index); if (ult) { drawUltHero(this.c, ult, Math.min(1, ult.age / ult.life), p.x, p.y, this.ultLook(p)); return; }
    const { c } = this; const mine = p === world.me; const { act } = p; const high = act?.kind === 'jump' ? Math.sin(Math.min(1, act.t / act.dur) * Math.PI) * 46 : 0;
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(p.x, p.y + 14, 10 - high * 0.08, 3.5 - high * 0.03, 0, 0, TAU); c.fill();
    // 몬스터 사이에서도 바로 보이게 발밑에 밝은 고리 (같이 하기는 사람마다 자기 색)
    c.strokeStyle = world.coop ? p.color : 'rgba(255,240,170,.85)'; c.lineWidth = mine ? 2.2 : 1.6; c.beginPath(); c.ellipse(p.x, p.y + 14, 15, 6, 0, 0, TAU); c.stroke();
    const foot = high ? null : under(this.shown, p.x, p.y + 12); if (foot && foot !== 'bush') { const k = (this.time * 1.4 + p.index * 0.3) % 1; c.strokeStyle = (LOOK[foot]?.patch ?? RIVER).foam; c.globalAlpha = 1 - k; c.lineWidth = 1.8; c.beginPath(); c.ellipse(p.x, p.y + 14, 9 + k * 15, 4 + k * 6, 0, 0, TAU); c.stroke(); c.globalAlpha = 1; }
    if (p.down) {
      this.sprite(`${p.hero}0`, p.x, p.y + 6, { rot: Math.PI / 2, alpha: 0.75 });
      c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.arc(p.x, p.y, 26, 0, TAU); c.stroke();
      c.strokeStyle = '#7fe08a'; c.beginPath(); c.arc(p.x, p.y, 26, -Math.PI / 2, -Math.PI / 2 + (p.revive / reviveTime(p.revives)) * TAU); c.stroke();
      this.label(`${Math.ceil(reviveTime(p.revives) - p.revive)}초${p.revives ? ` · 부활 ${p.revives}회` : ''}`, p.x, p.y + 42, '#b8ffc0');
      this.label(mine ? '친구가 옆에 서면 일어나요' : '옆에 서서 일으켜 주세요', p.x, p.y - 32, '#ffd0d0');
    } else {
      if (act?.kind === 'dash') for (let i = 4; i > 0; i--) this.sprite(`${p.hero}1`, p.x - act.dx * i * 15, p.y - act.dy * i * 15, { flip: p.face > 0, white: true, alpha: 0.42 - i * 0.08, scale: 1.08 });
      if (act?.kind === 'dash') { c.strokeStyle = 'rgba(150,215,255,.9)'; c.lineWidth = 2.5; c.beginPath(); c.arc(p.x, p.y, 22, 0, TAU); c.stroke(); }
      if (p.guard > 0) { c.fillStyle = 'rgba(255,225,120,.2)'; c.strokeStyle = `rgba(255,225,120,${0.55 + Math.sin(this.time * 12) * 0.3})`; c.lineWidth = 3; c.beginPath(); c.arc(p.x, p.y, 27, 0, TAU); c.fill(); c.stroke(); }
      if (mine && this.hits.split) this.split(`${p.hero}0`, p.x, p.y - high, { scale: 1.08, flip: p.face > 0 }, (this.hits.split / 0.15) * 6);
      const blink = (p.hurt > 0 || p.flash > 0) && Math.floor(this.time * 18) % 2 === 0;
      if (high || blink) this.sprite(`${p.hero}0`, p.x, p.y - high, { flip: p.face > 0, white: blink, rot: high ? (act.t / act.dur) * TAU * (act.dx < 0 ? -1 : 1) : 0, scale: 1.08 + high * 0.005 });
      else this.gait.draw(c, p, p.y, this.time, 1.08);
      const w = 30; const r = Math.max(0, Math.min(1, p.hp / p.maxHp));
      c.fillStyle = '#16080a'; c.fillRect(p.x - w / 2 - 1, p.y + 19, w + 2, 5);
      const chip = this.chip(p, r); if (chip > r) { c.fillStyle = '#fff'; c.fillRect(p.x - w / 2 + w * r, p.y + 20, w * (chip - r), 3); } // 방금 깎인 만큼 하얗게 남았다가 줄어든다
      c.fillStyle = r > 0.35 ? '#e2343f' : '#ff7b2e'; c.fillRect(p.x - w / 2, p.y + 20, w * r, 3);
      if (p.shield >= 1) { const k = Math.min(1, p.shield / 25); c.fillStyle = '#7ad8ff'; c.fillRect(p.x - w / 2, p.y + 17, w * Math.min(1, p.shield / p.maxHp), 2); c.fillStyle = `rgba(120,210,255,${0.08 + k * 0.1})`; c.strokeStyle = `rgba(150,225,255,${0.25 + k * 0.3})`; c.lineWidth = 1.4; c.beginPath(); c.ellipse(p.x, p.y, 17, 20, 0, 0, TAU); c.fill(); c.stroke(); }
    }
    if (!mine && !p.down) this.label(world.pvp ? `⚔ ${p.name}` : p.choosing ? `${p.name} · 고르는 중` : p.name, p.x, p.y - 21, world.pvp ? '#ffb3b3' : '#fff');
  }

  /** 체력 막대에 하얗게 남은 끝 (0.15초 머물다 줄어든다) */
  chip(p, r) {
    const o = this.chips.get(p.index) ?? { v: r, r, at: 0 }; this.chips.set(p.index, o); if (r < o.r - 0.004) o.at = this.time; o.r = r; const dt = Math.min(0.1, this.time - (o.t ?? this.time)); o.t = this.time;
    if (r >= o.v) o.v = r; else if (this.time - o.at > 0.15) o.v = Math.max(r, o.v - dt * Math.max(0.35, (o.v - r) * 5)); return o.v;
  }

  label(text, x, y, color) {
    const { c } = this;
    c.font = '700 10px system-ui, sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = 'rgba(8,10,20,.85)';
    c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y);
  }

  /** 화면 밖 보스와 친구: 가장자리에 화살표와 얼굴. 보스는 붉은색으로 방향만, 친구는 그 사람 색에 이름·거리·체력까지 */
  drawFar(world, left, top) {
    const { c, w, h, zoom } = this;
    const pad = { x: 40, top: this.safeTop ?? 128, bottom: 78 };
    const cx = w / 2; const cy = h / 2; this.marks = [];
    const bosses = (world.bosses ?? world.enemies.filter((e) => e.boss && !e.dead)).map((e) => ({ boss: true, id: 'boss', x: e.x, y: e.y, face: e.kind, color: '#ff5a3c' })); // 보스부터 자리를 잡는다
    for (const p of [...bosses, ...world.players]) {
      if (p === world.me || p.gone) continue;
      const sx = (p.x - left) * zoom; const sy = (p.y - top) * zoom;
      if (sx > 6 && sx < w - 6 && sy > 6 && sy < h - 6) continue;
      const a = Math.atan2(sy - cy, sx - cx); const ux = Math.cos(a); const uy = Math.sin(a);
      const k = Math.min(ux ? (cx - pad.x) / Math.abs(ux) : Infinity, uy ? (uy < 0 ? cy - pad.top : h - pad.bottom - cy) / Math.abs(uy) : Infinity);
      let x = cx + ux * k; let y = cy + uy * k;
      // 겹치면 가장자리를 따라 가장 가까운 빈 자리로 (다섯 명이 한쪽에 몰려도 모두 보이게)
      const side = Math.abs(ux) * (cy - pad.top) > Math.abs(uy) * (cx - pad.x); const gap = side ? 84 : 70;
      const free = (px, py) => px >= pad.x && px <= w - pad.x && py >= pad.top && py <= h - pad.bottom && this.marks.every((m) => Math.abs(m.x - px) >= 66 || Math.abs(m.y - py) >= 80);
      const spots = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5].map((n) => (side ? [x, y + n * gap] : [x + n * gap, y]));
      for (const row of [1, 2]) for (const n of [0, 1, -1, 2, -2]) spots.push(side ? [x - Math.sign(ux) * row * 70, y + n * gap] : [x + n * gap, y - Math.sign(uy) * row * 84]); // 줄이 꽉 차면 한 줄 안쪽
      const spot = spots.find(([px, py]) => free(px, py)); if (spot) [x, y] = spot;
      const alarm = p.down && Math.floor(this.time * 4) % 2 === 0;
      c.save(); c.translate(x, y);
      c.save(); c.rotate(a); c.fillStyle = p.down ? '#ff4d5e' : p.color; c.strokeStyle = '#0b1020'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(34, 0); c.lineTo(20, -10); c.lineTo(20, 10); c.closePath(); c.fill(); c.stroke(); c.restore();
      c.beginPath(); c.arc(0, 0, 20, 0, TAU); c.fillStyle = alarm ? '#7c1713' : '#1c2440ee'; c.fill(); c.lineWidth = 3; c.strokeStyle = p.down ? '#ff4d5e' : p.color; c.stroke();
      c.save(); c.beginPath(); c.arc(0, 0, 18, 0, TAU); c.clip(); this.sprite(p.boss ? p.face : `${p.hero}0`, 0, p.boss ? 0 : 8, { scale: p.boss ? 1.1 : 1.35, alpha: p.down ? 0.6 : 1 }); c.restore();
      this.marks.push({ x, y, id: p.id }); if (p.boss) { c.restore(); continue; } // 보스는 방향만 (사용자 요청 2026-12-27)
      c.fillStyle = '#16080a'; c.fillRect(-17, 21, 34, 5); c.fillStyle = '#e2343f'; c.fillRect(-16, 22, 32 * Math.max(0, Math.min(1, p.hp / p.maxHp)), 3);
      const near = Math.round(Math.hypot(p.x - world.me.x, p.y - world.me.y) / 16);
      c.font = '800 11px system-ui, sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = 'rgba(8,10,20,.9)';
      const name = p.name.length > 6 ? `${p.name.slice(0, 5)}…` : p.name;
      for (const [text, yy, col] of [[name, -26, '#fff'], [p.down ? '도와줘요!' : `${near}m`, 38, p.down ? '#ff9aa2' : '#ffe9a8']]) { c.strokeText(text, 0, yy); c.fillStyle = col; c.fillText(text, 0, yy); }
      c.restore();
    }
  }

  /** 암흑의 구름: 안전한 원 바깥을 덮고, 가장자리에서 뭉게뭉게 */
  drawCloud(z, left, top, vw, vh) {
    const { c, time } = this;
    const far = Math.max(...[[left, top], [left + vw, top], [left, top + vh], [left + vw, top + vh]].map(([x, y]) => Math.hypot(x - z.x, y - z.y)));
    if (far < z.r - 70) return;
    const puff = (x, y, size, i, alpha) => { if (x < left - size || x > left + vw + size || y < top - size || y > top + vh + size) return; c.globalAlpha = alpha; c.drawImage(this.puffs[i & 1], x - size, y - size, size * 2, size * 2); };
    c.imageSmoothingEnabled = true;
    c.fillStyle = 'rgba(20,9,36,.6)'; c.beginPath(); c.rect(left - 10, top - 10, vw + 20, vh + 20); if (z.r > 1) c.arc(z.x, z.y, z.r + 16, 0, TAU, true); c.fill('evenodd');
    const D = 92;
    for (let gx = Math.floor(left / D) - 1; gx <= (left + vw) / D + 1; gx++) for (let gy = Math.floor(top / D) - 1; gy <= (top + vh) / D + 1; gy++) {
      const k = hash(gx, gy); const x = gx * D + (k % 60) + Math.sin(time * 0.5 + k) * 16; const y = gy * D + ((k >>> 8) % 60) + Math.cos(time * 0.4 + k) * 16;
      if (Math.hypot(x - z.x, y - z.y) > z.r + 46) puff(x, y, 62 + (k >>> 16) % 30, k, 0.4);
    }
    const n = Math.floor((TAU * z.r) / 40);
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; const k = hash(i, 7); const r = z.r + 18 + (k % 34) + Math.sin(time * 1.3 + k) * 9; puff(z.x + Math.cos(a) * r, z.y + Math.sin(a) * r, 30 + (k >>> 9) % 34, k >>> 5, 0.8); }
    c.globalAlpha = 1; c.imageSmoothingEnabled = false;
  }

  /** 가장 가까운 구름의 방향과 거리. 구름 속이면 안전한 땅 쪽 */
  drawCloudMark(world) {
    const { c, w, h, zoom } = this; const { d, a: out } = cloudFrom(world.zone, world.me); const inside = d < 0; const a = inside ? out + Math.PI : out;
    const pad = { x: 52, top: 204, bottom: this.safeBottom ?? 84 }; const ux = Math.cos(a); const uy = Math.sin(a); const cx = w / 2; const cy = h / 2;
    const edge = Math.min(ux ? (cx - pad.x) / Math.abs(ux) : Infinity, uy ? (uy < 0 ? cy - pad.top : h - pad.bottom - cy) / Math.abs(uy) : Infinity);
    const k = Math.min(edge, Math.max(76, Math.abs(d) * zoom - 44)); const x = cx + ux * k; const y = cy + uy * k;
    const hot = inside || (world.zone.moving && Math.floor(this.time * 3) % 2 === 0); const color = inside ? '#7fe08a' : hot ? '#d79bff' : '#a06be0';
    const text = `${(Math.abs(d) / 16).toFixed(1)}m`;
    c.save(); c.translate(x, y);
    c.save(); c.rotate(a); c.fillStyle = color; c.strokeStyle = '#0b1020'; c.lineWidth = 2; c.beginPath(); c.moveTo(36, 0); c.lineTo(21, -11); c.lineTo(21, 11); c.closePath(); c.fill(); c.stroke(); c.restore();
    c.beginPath(); c.arc(0, 0, 21, 0, TAU); c.fillStyle = '#170a26ee'; c.fill(); c.lineWidth = 3; c.strokeStyle = color; c.stroke();
    c.fillStyle = inside ? '#7fe08a' : '#8d63c9'; c.beginPath();
    if (inside) { c.moveTo(-9, 2); c.lineTo(0, -9); c.lineTo(9, 2); c.lineTo(6, 2); c.lineTo(6, 9); c.lineTo(-6, 9); c.lineTo(-6, 2); }
    else { c.arc(-6, 3, 6, 0, TAU); c.arc(1, -3, 7.5, 0, TAU); c.arc(7, 3, 5.5, 0, TAU); c.rect(-6, 3, 13, 6); }
    c.fill();
    c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 3.5; c.strokeStyle = 'rgba(8,10,20,.92)';
    for (const [t, yy, size, col] of [[inside ? '안전한 땅' : world.zone.moving ? '구름이 다가와요' : '암흑의 구름', -28, 11, '#fff'], [text, 40, 16, inside ? '#b8ffc0' : '#ecd2ff']]) { c.font = `800 ${size}px system-ui, sans-serif`; c.strokeText(t, 0, yy); c.fillStyle = col; c.fillText(t, 0, yy); }
    c.restore();
    this.cloudMark = { x, y, a, d, text, inside };
  }

  /** 보스의 장벽: 불러오기 전에는 바닥에 원이 그려지고, 갇히면 빛나는 기둥이 둘러싼다 */
  drawWall(m) {
    const { c } = this; const k = m.on ? 1 : Math.min(1, m.t / BOSS_WALL.ready); const n = 36; const beat = 0.75 + 0.25 * Math.sin(this.time * 6);
    c.save(); c.translate(m.x, m.y);
    if (m.on) { c.fillStyle = 'rgba(12,4,30,.34)'; c.beginPath(); c.arc(0, 0, 1400, 0, TAU); c.arc(0, 0, m.r, 0, TAU, true); c.fill(); } // 밖은 어둡게
    else { c.fillStyle = 'rgba(150,80,255,.16)'; c.beginPath(); c.arc(0, 0, m.r * k, 0, TAU); c.fill(); c.textAlign = 'center'; c.font = '900 16px system-ui, sans-serif'; c.lineWidth = 3.5; c.strokeStyle = 'rgba(10,8,16,.9)'; c.strokeText(BOSS_MOVES.arena, 0, -34); c.fillStyle = '#d9b8ff'; c.fillText(BOSS_MOVES.arena, 0, -34); }
    c.strokeStyle = `rgba(178,107,255,${0.35 * beat})`; c.lineWidth = 16; c.beginPath(); c.arc(0, 0, m.r, -Math.PI / 2, -Math.PI / 2 + TAU * k); c.stroke();
    c.strokeStyle = '#efe0ff'; c.lineWidth = 2.5; c.stroke();
    if (m.on) for (let i = 0; i < n; i++) { // 기둥: 뒤쪽부터 앞쪽으로
      const a = -Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) / n * TAU; const x = Math.cos(a) * m.r; const y = Math.sin(a) * m.r; const h = 26 + 7 * Math.sin(this.time * 5 + i * 1.7);
      const g = c.createLinearGradient(0, y - h, 0, y + 4); g.addColorStop(0, 'rgba(178,107,255,0)'); g.addColorStop(1, 'rgba(206,150,255,.85)'); c.fillStyle = g; c.fillRect(x - 5, y - h, 10, h + 4); c.fillStyle = '#fff'; c.fillRect(x - 1, y - h * 0.55, 2, h * 0.55);
    }
    c.restore();
  }

  /** 보스 기술 안내: 넓은 자리를 옅게, 차오르는 만큼 진하게. 테두리 줄은 긋지 않는다 (사용자 요청 2026-12-26) */
  drawMarks(marks) {
    const { c } = this; this.drawDoom(marks.filter((m) => m.p === 3), 1);
    for (const m of marks) {
      if (m.p === 3) continue; const { color } = BOSS_POWER[m.p]; const k = Math.min(1, m.t / m.dur);
      c.save(); c.translate(m.x, m.y); if (m.s) c.rotate(m.a);
      outline(c, m, 1); c.fillStyle = `rgba(${color},.3)`; c.fill(); outline(c, m, k); c.fillStyle = `rgba(${color},.42)`; c.fill();
      c.restore();
    }
  }
  /** 맞으면 즉사하는 자리: 검붉은 바닥에 검은 구름이 떠다닌다 (사용자 요청 2026-12-27). 여러 자리는 하나로 이어 한 번에 그린다 */
  drawDoom(marks, see) {
    if (!marks.length) return; const { c, box: { left, top, vw, vh }, time } = this; const all = new Path2D();
    for (const m of marks) { const one = new Path2D(); outline(one, m, 1); all.addPath(one, new DOMMatrix().translate(m.x, m.y).rotate(m.s ? (m.a * 180) / Math.PI : 0)); }
    c.save(); c.globalAlpha = see; c.fillStyle = 'rgba(112,0,14,.8)'; c.fill(all); c.save(); c.clip(all);
    c.imageSmoothingEnabled = true; // 자욱하게: 넓게 깔린 구름 위로 작은 구름이 다른 빠르기로 흐른다
    for (const [D, big, dark, speed] of this.busy ? [[58, 54, 0.8, 0.9]] : [[62, 56, 0.62, 0.6], [50, 34, 0.66, -1.3]]) for (let gx = Math.floor(left / D) - 2; gx <= (left + vw) / D + 1; gx++) for (let gy = Math.floor(top / D) - 2; gy <= (top + vh) / D + 1; gy++) {
      const n = hash(gx * 3 + D, gy); const size = big + (n >>> 6) % 18 + Math.sin(time * 1.4 + n) * 4; const x = gx * D + (n >>> 3) % D + Math.sin(time * speed + n) * 16; const y = gy * D + (n >>> 9) % D + Math.cos(time * speed * 0.8 + n) * 11;
      c.globalAlpha = see * (dark + 0.16 * Math.sin(time * 1.9 + n)); c.drawImage(this.soot, x - size, y - size * 0.8, size * 2, size * 1.6);
    }
    c.globalAlpha = see;
    for (const m of marks) { c.save(); c.translate(m.x, m.y); if (m.s) c.rotate(m.a); outline(c, m, Math.min(1, m.t / m.dur)); c.fillStyle = 'rgba(205,14,30,.3)'; c.fill(); c.restore(); } // 차오르는 만큼 붉어진다
    c.restore(); c.restore();
  }
  /** 몬스터와 이펙트에 덮여도 자리가 보이게 옅게 한 번 더, 그리고 글자와 떨어지는 미사일 */
  drawMarkTop(marks) {
    const { c } = this; const said = new Set();
    this.drawDoom(marks.filter((m) => m.p === 3), 0.16);
    c.textAlign = 'center'; c.lineJoin = 'round';
    for (const m of marks) {
      const { color, word = color } = BOSS_POWER[m.p]; const move = MOVES[m.name]; const k = Math.min(1, m.t / m.dur); const beat = m.p >= 2 ? 0.75 + 0.25 * Math.sin(this.time * 22) : 1;
      c.save(); c.translate(m.x, m.y); if (m.s) c.rotate(m.a);
      if (m.p < 3) { outline(c, m, 1); c.fillStyle = `rgba(${color},${0.13 * beat})`; c.fill(); outline(c, m, k); c.fillStyle = `rgba(${color},${0.2 * beat})`; c.fill(); }
      if (RUSH.has(move)) { c.strokeStyle = `rgba(${color},.9)`; c.lineWidth = 4; for (let i = 60 + ((this.time * 260) % 70); i < m.r; i += 70) { c.beginPath(); c.moveTo(i - 12, -m.w * 0.45); c.lineTo(i + 6, 0); c.lineTo(i - 12, m.w * 0.45); c.stroke(); } } // 달려오는 쪽
      c.restore();
      if (FALL.has(move) && k > 0.45) { const f = (1 - k) / 0.55; const at = (n) => ({ x: m.x + 60 * (f + n * 0.05), y: m.y - 320 * (f + n * 0.05) }); drawFireball(c, at(0).x, at(0).y, 12 + m.p * 3, this.busy || marks.length > 14 ? [2, 1].map(at) : [7, 6, 5, 4, 3, 2, 1].map(at), this.time); }
      if (said.has(m.name) && MANY.has(move)) continue; said.add(m.name); // 여러 자리인 기술은 이름을 한 번만
      const far = RUSH.has(move) ? Math.min(230, m.r * 0.8) : move === 'cross' || move === 'spin' ? 130 : move === 'rake' || (move === 'arena' && m.s === 1) ? m.r / 2 : m.r * 0.82; // 내 캐릭터와 보스를 가리지 않게
      const line = m.s === 1 || m.s === 2; const x = line ? m.x + Math.cos(m.a) * far : m.x; const y = line ? m.y + Math.sin(m.a) * far : m.s === 3 ? m.y + m.w + 22 : m.y - m.r + (FALL.has(move) ? 8 : 26); const text = m.s === 3 && move !== 'star' ? `${BOSS_MOVES[move]} · 안쪽은 안전` : BOSS_MOVES[move];
      c.font = '900 14px system-ui, sans-serif'; c.lineWidth = 3.5; c.strokeStyle = 'rgba(10,8,16,.9)'; c.strokeText(text, x, y + 12); c.fillStyle = `rgb(${word})`; c.fillText(text, x, y + 12); // 세기(약·중·강·즉사)는 글자로 쓰지 않는다 (사용자 요청 2026-12-26)
    }
  }

  chest(x, y) {
    const { c } = this;
    c.fillStyle = `rgba(255,215,90,${0.25 + Math.sin(this.time * 6) * 0.1})`; c.beginPath(); c.arc(x, y, 20, 0, TAU); c.fill();
    c.fillStyle = '#1c0f06'; c.fillRect(x - 13, y - 10, 26, 20);
    c.fillStyle = '#9a5b22'; c.fillRect(x - 11, y - 8, 22, 7); c.fillRect(x - 11, y, 22, 8);
    c.fillStyle = '#ffd35a'; c.fillRect(x - 11, y - 1.5, 22, 2); c.fillRect(x - 3, y - 4, 6, 7); c.fillRect(x - 11, y - 8, 3, 16); c.fillRect(x + 8, y - 8, 3, 16);
    c.fillStyle = '#1c0f06'; c.fillRect(x - 1, y - 2, 2, 3);
  }

  ultLook({ hero }) { const { weapon } = HEROES[hero]; return { sprite: (...a) => this.sprite(...a), icon: weapon, hero, rgb: ULT_COLOR[weapon], vw: this.w / this.zoom, vh: this.h / this.zoom, time: this.time }; }
  drawFx(world, low, faint, ult = false) {
    const { c } = this; const p = world.me; let bolts = 0; const booms = this.fx.filter((f) => f.type === 'boom').length;
    for (const f of this.fx) {
      if (LOW_FX.has(f.type) !== low || PICK_TYPES.has(f.type) || (f.type === 'ult') !== ult || weakFx(this.plan, f) !== faint) continue; const k = Math.min(1, f.age / f.life);
      if (f.type === 'slash') {
        let who = world.players[f.pl]; if (!who || (world.pvp && world.hides(who))) who = { x: f.x, y: f.y - f.dy }; const x = who.x + f.side * 6; const reach = f.len * Math.min(1, k * 2.4);
        c.save(); c.translate(x, who.y + f.dy); c.scale(f.side, 1); c.globalAlpha = 1 - k * k;
        c.beginPath(); c.moveTo(0, 6); c.quadraticCurveTo(reach * 0.55, -f.half * 1.5, reach, -f.half * 0.1); c.quadraticCurveTo(reach * 0.6, -f.half * 0.3, 0, 6); c.closePath();
        c.fillStyle = f.evolved ? '#ff4a5a' : '#fff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = f.evolved ? '#7d0d1c' : '#8fb7ff'; c.stroke();
        c.beginPath(); c.moveTo(0, 6); c.quadraticCurveTo(reach * 0.6, f.half * 1.5, reach * 0.95, f.half * 0.2); c.quadraticCurveTo(reach * 0.55, f.half * 0.6, 0, 6);
        c.globalAlpha *= 0.6; c.fill(); c.restore();
      } else if (f.type === 'boom') { if (f.self) { f.x = p.x; f.y = p.y; } drawBoom(c, f, k, this.busy || (booms > 14 && f.r < 80));
      } else if (f.type === 'bolt' && !(this.busy && ++bolts > 4) && this.effect('bolt', k, f.x, f.y, { scale: Math.max(0.8, Math.min(1.35, f.r / 30)) })) {
      } else if (f.type === 'bolt') {
        c.globalAlpha = 1 - k; c.lineJoin = 'round';
        for (const [lw, col] of [[7, 'rgba(90,150,255,.45)'], [2.4, '#e9fbff']]) {
          c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(f.x + 20, f.y - 260);
          for (let i = 1; i < 8; i++) c.lineTo(f.x + 20 * (1 - i / 8) + Math.sin(f.seed + i * 2.7) * 13, f.y - 260 + (260 * i) / 8);
          c.lineTo(f.x, f.y); c.stroke();
        }
        c.fillStyle = 'rgba(160,220,255,.4)'; c.beginPath(); c.ellipse(f.x, f.y, f.r, f.r * 0.55, 0, 0, TAU); c.fill(); c.globalAlpha = 1;
      } else if (f.type === 'kill') this.sprite(f.kind, f.x, f.y - k * 8, { scale: f.scale * (1 - k * 0.4), flip: f.face > 0, white: true, alpha: 0.8 * (1 - k) });
      else if (f.type === 'wave') { // 퍼지는 고리: 흰·갈색(땅)·하늘(얼음)·초록(독)·금색(빛)
        const rgb = ['255,255,255', '255,190,110', '150,220,255', '170,255,130', '255,225,120'][f.tone] ?? '255,255,255'; if (f.life > 0.5 && f.tone === 1) this.effect('slam', k, f.x, f.y + f.r * 0.12, { scale: (f.r * 2.1) / PFX.slam.w, alpha: 0.92 }); else if (f.life > 0.5) this.frost(k, f.x, f.y, f.r); const w = Math.min(1, f.age / 0.38); if (w >= 1) continue; const rr = f.r * (0.25 + 0.75 * Math.sqrt(w));
        c.fillStyle = `rgba(${rgb},${0.2 * (1 - w)})`; c.beginPath(); c.arc(f.x, f.y, rr, 0, TAU); c.fill(); if (f.tone === 3) continue; c.strokeStyle = `rgba(${rgb},${1 - w})`; c.lineWidth = 5 * (1 - w) + 1; c.stroke(); // 독은 테두리 없이
      } else if (f.type === 'beam') {
        c.save(); c.translate(f.x, f.y); c.rotate(f.a); const h = f.wide * (1 - k * 0.7);
        for (const [m, col] of [[1.7, f.evolved ? 'rgba(255,190,90,.35)' : 'rgba(200,110,255,.35)'], [0.9, f.evolved ? 'rgba(255,225,150,.8)' : 'rgba(235,170,255,.8)'], [0.35, '#fff']]) { c.globalAlpha = 1 - k; c.fillStyle = col; c.fillRect(-f.len / 2, -h * m, f.len, h * m * 2); }
        c.restore();
      }
      else if (f.type === 'puff') { // 땅을 박차는 먼지
        c.fillStyle = `rgba(235,225,200,${0.5 * (1 - k)})`; for (let i = 0; i < 5; i++) { const a = Math.atan2(-f.dy, -f.dx) + (i - 2) * 0.45; c.beginPath(); c.arc(f.x + Math.cos(a) * k * 34, f.y + 12 + Math.sin(a) * k * 20, 7 * (1 - k * 0.5), 0, TAU); c.fill(); }
      } else if (f.type === 'blink' && this.effect('blink', f.arrive ? k : 1 - k, f.x, f.y + 16, { scale: 1.15 })) {
      } else if (f.type === 'dark') { this.effect('dark', k, f.x, f.y + 20, { scale: 1.25 });
      } else if (f.type === 'blink') { // 사라지고 나타나는 빛
        const r = f.arrive ? 8 + k * 34 : 34 * (1 - k); c.strokeStyle = `rgba(190,150,255,${1 - k})`; c.lineWidth = 4; c.beginPath(); c.arc(f.x, f.y, Math.max(1, r), 0, TAU); c.stroke();
        c.fillStyle = `rgba(235,215,255,${1 - k})`; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + k * 2; c.fillRect(f.x + Math.cos(a) * r * 1.2 - 2, f.y + Math.sin(a) * r * 1.2 - 2 - k * 14, 4, 4); }
      }
      else if (f.type === 'ult') { const who = world.players[f.pl]; const seenBy = who && !(world.pvp && world.hides(who)) ? who : null; if (seenBy) { f.x = who.x; f.y = who.y; } if (seenBy) drawUlt(c, f, k, f.x, f.y, this.ultLook(who)); if (f.self && k > 0.88) this.shake = Math.max(this.shake, 0.04); }
    }
  }

  /** 아이템을 먹은 이펙트와 레벨 업: 기술 이펙트보다 위, 몬스터보다 아래 */
  drawPicks(p) {
    const { c } = this;
    for (const f of this.fx) {
      const k = Math.min(1, f.age / f.life);
      if (f.type === 'pick') { if (f.kind === 'chest' || f.kind === 'boss') this.effect('chest', Math.min(1, k * 1.15), p.x, p.y - 34, { scale: f.kind === 'boss' ? 1.5 : 1.05 }); drawPick(c, f, k, f.self ? p.x : f.x, f.self ? p.y : f.y, (...a) => this.sprite(...a)); }
      else if (f.type === 'ring' && this.effect('level', k, p.x, p.y + 16, { alpha: 1.6 * (1 - k * 0.6) })) {}
      else if (f.type === 'ring') { c.strokeStyle = `rgba(255,225,120,${1 - k})`; c.lineWidth = 4; c.beginPath(); c.arc(p.x, p.y, 14 + k * 70, 0, TAU); c.stroke(); }
    }
  }

  drawNums(p, dt) {
    const { c } = this;
    c.textAlign = 'center'; c.lineWidth = 2.6; c.strokeStyle = 'rgba(10,10,20,.85)'; c.lineJoin = 'round';
    for (const n of this.nums) {
      n.age += dt; const k = n.age / (n.life ?? 0.55); if (k >= 1) continue;
      const x = n.self ? p.x : n.x; const y = (n.self ? p.y + n.y : n.y) - 14 * k;
      const size = typeof n.n === 'number' ? Math.min(14, 8 + Math.log10(n.n + 1) * 2.2) : n.size ?? 13;
      c.font = `800 ${size}px system-ui, sans-serif`; c.globalAlpha = (k > 0.6 ? (1 - k) / 0.4 : 1) * (typeof n.n === 'number' ? 0.7 : 1);
      c.strokeText(n.n, x, y); c.fillStyle = n.color; c.fillText(n.n, x, y);
    }
    c.globalAlpha = 1;
    this.nums = this.nums.filter((n) => n.age < (n.life ?? 0.55));
  }
}
