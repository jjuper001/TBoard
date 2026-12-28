// 판타지 서바이벌 3D 그리기. 규칙(World)은 원래 게임 그대로이고 여기서는 읽기만 한다
// ① 풍경(하늘·언덕·나무·연기)을 작은 화면에 그려 도트처럼 키우고 ② 그 위에 캐릭터(상자 입체)와 몬스터(그림)를 깊이를 맞춰 얹고 ③ 글자·숫자는 맨 위 2D 화면에
// 바닥에 깔리는 것(그림자·보스 공격 자리·베기·독…)은 원래 게임의 그리기로 512점짜리 한 장에 그려 언덕에 입힌다
import { Renderer, ATLAS_URL } from '../../survivor/js/render.js?v=6e14160';
import { ATLAS } from '../../survivor/js/atlas.js?v=6e14160';
import { grow, isMine } from '../../survivor/js/codec.js?v=6e14160';
import { BOSS_MOVES, BOSS_POWER, BOSS_WALL } from '../../survivor/js/data.js?v=6e14160';
import { MOVES } from '../../survivor/js/boss.js?v=6e14160';
import { gemSize } from '../../survivor/js/game.js?v=6e14160';
import { crowdPlan, weakShot, weakZone, weakFx } from '../../survivor/js/crowd.js?v=6e14160';
import { HITS } from '../../survivor/js/hitfx.js?v=6e14160';
import { hash } from '../../survivor/js/terrain.js?v=6e14160';
import { Camera, height, figureDot } from './camera.js?v=6e14160';
import { SHADERS, RAMP, rampPixels, program, batch, sphere, grid } from './gl.js?v=6e14160';
import { Boxes, frame, crate, chest } from './model.js?v=6e14160';
import { build, slab, swings, waddle, topTurn, PIVOT, STRIDE } from './figure.js?v=6e14160';
import { relief, nearest, facing, pose } from './beast.js?v=6e14160';
import { ARMS, forge, hold } from './arms.js?v=6e14160';
import { Effects, HIT_ART, cut, middle } from './fx.js?v=6e14160';
import { FX_SIZE, FX_VERSION } from './fxsheet.js?v=6e14160';
import { sunset } from './sunset.js?v=6e14160';

const TAU = Math.PI * 2; const GROUND = 512; const SPAN = 1024; const SEE = 1300;
const FX_URL = `${new URL('../img/fx.webp', import.meta.url).href.split('?')[0]}?v=${FX_VERSION}`;
const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const FALL = new Set(['missile', 'chase', 'cage']); 
/** 날아가는 마법 → [pixelfx 그림, 크기]. 나머지 무기는 원래 그림 */
const FLYING = { s_flame: ['fireball', 0.6], s_flame2: ['fireball', 0.8], s_ice: ['lance', 0.5], s_dart: ['dart', 0.75], s_poison: ['venom', 0.6], s_spirit: ['soul', 0.5], s_spirit2: ['soul', 0.65] };
const SOLID = new Set(['boom', 'bolt', 'kill', 'dark', 'blink', 'slash', 'beam', 'puff']); // 바닥이 아니라 세워서 그리는 것 (고리와 필살기는 바닥에도 자리를 보여 준다)
const FLY = new Set(['bat', 'firebat', 'ghost', 'eye', 'flyskull', 'wraith']); const TREES = ['red', 'orange', 'yellow', 'orange', 'red', 'green'];
const TILT = 0.95; // 위에서 볼 때 캐릭터를 눕히는 각도
const lay = (f) => { const s = Math.sin(TILT); const c = Math.cos(TILT); for (const n of ['x', 'y', 'z']) f[n] = [f[n][0], f[n][1] * c + f[n][2] * s, f[n][2] * c - f[n][1] * s]; return f; };
const part = (n, b) => ((n >>> b) % 1000) / 1000;

export class Renderer3D {
  constructor(canvas, over, view) { this.canvas = canvas; this.over = over; this.camera = new Camera(view); this.art = new Renderer(make(GROUND, GROUND)); this.flat = make(GROUND, GROUND); this.effects = new Effects(); this.time = 0; this.reset(); } // flat = 바닥에 깔리는 한 장(비치는 곳이 있어야 해서 따로 둔다)

  async load() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('no-webgl2');
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); this.canvas.addEventListener('webglcontextrestored', () => { this.build(); this.lost = false; });
    await this.art.load(); const img = this.art.img; const lit = sunset(img, ATLAS); this.art.img = lit; this.art.shown = 'forest';
    // 그림 한 장: 원래 그림 + 보석
    this.sheet = make(img.width, img.height + 32); const g = this.sheet.getContext('2d'); g.drawImage(lit, 0, 0); this.where = { ...ATLAS }; this.art.gem.forEach((im, i) => { g.drawImage(im, i * 32, img.height); this.where[`gem${i}`] = [i * 32, img.height, im.width, im.height]; });
    this.pixels = make(img.width, img.height).getContext('2d', { willReadFrequently: true }); this.pixels.drawImage(img, 0, 0); this.build();
    const art = new Image(); art.src = FX_URL; art.decode().then(() => { this.fxArt = art; this.fxTex = this.texture(art); }, () => {}); // 이펙트 그림은 게임을 막지 않고 뒤에서 받는다
  }
  build() {
    const { gl } = this; this.figures = {}; this.beasts = {}; this.herd = []; this.p = Object.fromEntries(Object.entries(SHADERS).map(([k, s]) => [k, program(gl, s)])); this.empty = gl.createVertexArray();
    this.land = batch(gl, grid()); this.blobs = batch(gl, { ...sphere(), inst: 2 }); this.trees = batch(gl, { ...sphere(), inst: 2 }); this.quads = batch(gl, { base: new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), dim: 2, inst: 3 }); this.shine = batch(gl, { base: new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), dim: 2, inst: 4 });
    this.boxVao = gl.createVertexArray(); this.boxBuf = gl.createBuffer(); gl.bindVertexArray(this.boxVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.boxBuf); for (const [i, n, at] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, at); } gl.bindVertexArray(null);
    const tex = this.texture = (src, w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); if (src instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); this.near(); return t; };
    this.atlas = tex(this.sheet); const r = rampPixels(); this.ramps = tex(r.d, r.w, r.h); this.groundTex = tex(this.flat); this.fxTex = this.fxArt ? tex(this.fxArt) : null; this.low = null; this.key = ''; if (this.w) this.resize(this.w, this.h);
  }
  near() { const { gl } = this; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }

  /** 화면 크기에 맞추고, 원래 게임이 보여 주던 세계 크기를 돌려준다 (몬스터가 나오는 거리에 쓴다) */
  resize(w, h) {
    this.w = w; this.h = h; this.dpr = Math.min(2, window.devicePixelRatio || 1); this.zoom = Math.max(Math.min(w, h) / 380, Math.max(w, h) / 860); this.camera.span = { w: w / this.zoom, h: h / this.zoom };
    this.dot = Math.max(2, Math.round(Math.max(w, h) / 480)); this.canvas.width = w; this.canvas.height = h; this.over.width = Math.round(w * this.dpr); this.over.height = Math.round(h * this.dpr);
    const { gl } = this; if (gl) {
      const W = Math.ceil(w / this.dot); const H = Math.ceil(h / this.dot); if (this.low) { gl.deleteFramebuffer(this.low.fb); gl.deleteTexture(this.low.color); gl.deleteTexture(this.low.depth); gl.deleteFramebuffer(this.sharp.fb); gl.deleteTexture(this.sharp.color); gl.deleteTexture(this.sharp.depth); }
      const frameOf = (W, H) => { const color = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, color); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H); this.near(); const depth = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, depth); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, W, H); this.near();
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); return { fb, color, depth, W, H }; }; this.low = frameOf(W, H); this.sharp = frameOf(w, h); // sharp = 캐릭터만 따로 그리는 곳
    }
    return { ...this.camera.span };
  }
  reset() { this.art.reset(); this.art.shown = 'forest'; this.art.img ??= null; this.seen = new Map(); this.trails = new Map(); this.next = new Map(); this.effects?.clear(); this.swing = 0; this.turns = new Map(); this.key = ''; this.camera.cur = null; }
  take(events, me = 0) {
    const { art, effects } = this; const ult = art.fx.some((f) => f.type === 'ult'); const old = new Set(art.hits.list); art.take(events, me); const { plan } = art; const o = { me, players: this.players ?? [], right: this.camera.right };
    for (const e of events) { if (!isMine(e, me)) continue; if ((e.type === 'slash' || e.type === 'dmg') && this.swing <= 0) this.swing = 0.32; if (e.type === 'dmg' || (ult && e.type === 'kill' && e.scale <= 2)) continue; const weak = plan && ['slash', 'boom', 'bolt', 'wave', 'beam'].includes(e.type) && weakFx(plan, e); if (weak && !plan.dim) continue; effects.take(e, { ...o, see: weak ? plan.dim : 1 }); }
    for (const h of art.hits.list) if (!old.has(h)) { const [name, size] = HIT_ART[Math.max(0, HITS.findIndex(([, c, d]) => c === h.color && d === h.second))]; effects.play(name, h.x, h.y, { up: 15, scale: size * Math.min(1.7, h.size / 24), flip: h.a > 1.5 }); } // 맞은 자리
  }
  /** 캐릭터의 입체. 처음 쓸 때 한 번 만든다 */
  figure(id) {
    if (this.figures[id]) return this.figures[id]; const { gl } = this; const arm = id.startsWith('@'); const thing = !ATLAS[`${id}0`]; const px = !arm && this.pixels.getImageData(...ATLAS[thing ? id : `${id}0`].slice(0, 2), 32, 32).data; const f = arm ? forge(id.slice(1)) : thing ? slab(px) : build(px, id); const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, f.data, gl.STATIC_DRAW);
    for (const [i, n, at] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, at); } gl.bindVertexArray(null); return (this.figures[id] = { vao, count: f.count, hand: f.hand });
  }

  /** 몬스터의 입체. 한 장면에 하나씩만 만들어 끊기지 않게 하고, 만들기 전에는 null(그림 한 장으로 그린다) */
  beast(kind) {
    if (this.beasts[kind]) return this.beasts[kind]; const a = this.where[kind]; if (this.building || !a) return null; this.building = true; const { gl } = this; const f = relief(this.sheet.getContext('2d').getImageData(...a).data, a[2], a[3], kind); const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, f.data, gl.STATIC_DRAW);
    for (const [i, n, at] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, at); } gl.bindVertexArray(null); return (this.beasts[kind] = { vao, count: f.count });
  }

  /** 나무·덤불·장벽: 자리가 바뀌거나 부서졌을 때만 다시 모은다 */
  scenery(world, p) {
    const cx = Math.round(p.x / 160); const cy = Math.round(p.y / 160); const key = `${world.map}${cx},${cy},${world.props?.broken.size ?? 0}`; if (key === this.key) return; this.key = key;
    const out = []; this.solid = { crates: [], art: [], shade: [] }; const lobe = (x, y, z, r, ramp, seed, flat = 0.86) => out.push(x, y, z, r, RAMP[ramp], seed, 0, flat); const X = cx * 160; const Y = cy * 160;
    world.props?.each(world.map, X - SEE, Y - SEE, X + SEE, Y + SEE, (o) => {
      const h = height(o.x, o.y); const n = o.look; const far = Math.hypot(o.x - X, o.y - Y);
      if (o.kind === 'tree') { const ramp = TREES[n % TREES.length]; const big = 1 + (n % 3) * 0.16; lobe(o.x, h + 18, o.y, 7 * big, 'dark', n, 2.7); lobe(o.x, h + 58 * big, o.y, 25 * big, ramp, n); for (let i = 0, m = far > 700 ? 3 : 6; i < m; i++) { const a = (i / m) * TAU + n; lobe(o.x + Math.cos(a) * 21 * big, h + (42 + ((i * 7 + n) % 4) * 4) * big, o.y + Math.sin(a) * 21 * big, (15 + ((i * 5 + n) % 4) * 2) * big, ramp, n + i * 3.1); } this.solid.shade.push([o.x + 13, o.y + 13, 38 * big, 32 * big]); }
      else if (o.kind === 'wall') { const ramp = n % 3 ? 'orange' : 'red'; lobe(o.x, h + 10, o.y, 18, ramp, n); lobe(o.x + (n % 5) - 2, h + 25, o.y - (n % 3), 14.5, ramp, n + 5); this.solid.shade.push([o.x + 8, o.y + 8, 22, 19]); }
      else if (o.kind === 'crate') { this.solid.crates.push(o); this.solid.shade.push([o.x + 5, o.y + 5, 17, 15]); } else { this.solid.art.push({ ...o, name: o.kind === 'spring' ? 'd8' : n % 2 ? 'd5' : 'd6', size: o.kind === 'spring' ? 1.35 : 1.6 }); this.solid.shade.push([o.x + 4, o.y + 5, 18, 12]); }
    });
    const D = 118; for (let i = Math.floor((X - 1000) / D); i <= (X + 1000) / D; i++) for (let j = Math.floor((Y - 1000) / D); j <= (Y + 1000) / D; j++) { const k = hash(i, j); if (k % 100 > 58) continue; const x = (i + part(k, 7)) * D; const y = (j + part(k, 17)) * D; const r = 5 + (k >>> 5) % 5; const ramp = TREES[(k >>> 9) % 6]; lobe(x, height(x, y) + r * 0.5, y, r, ramp, k % 77); lobe(x + r, height(x, y) + r * 0.3, y + r * 0.4, r * 0.7, ramp, k % 61); this.solid.shade.push([x + 4, y + 4, r * 1.7, r * 1.4]); } // 밟고 지나가는 덤불
    this.trees.put(out);
  }

  /** 바닥에 깔리는 한 장 (원래 게임의 그리기를 그대로 빌린다) */
  ground(world, dt) {
    const a = this.art; const { me: p } = world; const left = this.left = Math.round(p.x / 2) * 2 - SPAN / 2; const top = this.top = Math.round(p.y / 2) * 2 - SPAN / 2; const c = this.flat.getContext('2d'); const k = GROUND / SPAN; a.c = c; a.w = a.h = GROUND; a.zoom = k; a.dpr = 1; a.time = this.time; a.box = { left, top, vw: SPAN, vh: SPAN };
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, GROUND, GROUND); c.setTransform(k, 0, 0, k, -left * k, -top * k); c.imageSmoothingEnabled = false;
    c.fillStyle = 'rgba(44,32,82,.42)'; const shade = (x, y, w, h) => { c.beginPath(); c.ellipse(x, y, w, h, 0, 0, TAU); c.fill(); };
    for (const s of this.solid.shade) if (Math.abs(s[0] - p.x) < 540 && Math.abs(s[1] - p.y) < 540) shade(...s);
    for (const e of world.enemies) shade(e.x + 5, e.y + 5, e.r * (e.boss ? 1.25 : 1.1), e.r * 0.8); for (const o of world.players) if (!o.gone) shade(o.x + 5, o.y + 5, 12, 9); for (const it of world.items) shade(it.x + 3, it.y + 3, 12, 9);
    a.fx = a.fx.filter((f) => f.age < f.life); for (const f of a.fx) f.age += dt; const plan = a.plan = crowdPlan(a.weapons = this.weapons, world.players.length, !!world.pvp); const all = a.fx; const flat = all.filter((f) => !SOLID.has(f.type) && f.type !== 'pick' && f.type !== 'ring');
    for (const f of all) if (f.type === 'ult' && f.cls === 'rogue' && !f.path) { const o = world.players[f.pl] ?? p; f.path = world.enemies.slice(0, 14).map((e) => ({ x: e.x - o.x, y: e.y - o.y })); if (f.path.length < 2) f.path = [{ x: 60, y: 0 }, { x: -60, y: 20 }]; }
    const bare = Object.create(world, { players: { value: world.players.map((o) => (o.aura ? { ...o, aura: null } : o)) } }); // 방패는 바닥에 찍지 않고 people에서 띄운다. 바닥에는 옅은 빛만
    for (const o of world.players) if (o.aura && !o.down && !o.gone) { const col = o.aura.evolved ? '255,190,70' : '255,240,150'; const r = o.aura.radius; const g = c.createRadialGradient(o.x, o.y, r * 0.3, o.x, o.y, r); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},.26)`); c.fillStyle = g; c.beginPath(); c.arc(o.x, o.y, r, 0, TAU); c.fill(); c.strokeStyle = `rgba(${col},.6)`; c.lineWidth = 2.5; c.stroke(); }
    a.fx = flat; for (const faint of plan.load && plan.dim ? [true, false] : [false]) a.soften(world, left, top, () => { a.drawGround(bare, faint); a.drawFx(world, true, faint); a.drawFx(world, false, faint); }, plan.see * (faint ? plan.dim : 1), 0.8);
    if (flat.some((f) => f.type === 'ult')) a.soften(world, left, top, () => a.drawFx(world, false, false, true)); a.fx = all;
    if (world.wall) a.drawWall(world.wall); if (world.marks?.length) a.drawMarks(world.marks);
    c.strokeStyle = 'rgba(255,240,170,.9)'; c.lineWidth = 3; c.beginPath(); c.arc(p.x, p.y, 17, 0, TAU); c.stroke(); // 내 발밑의 밝은 고리
    for (const o of world.enemies) if (o.elite) { c.fillStyle = 'rgba(255,205,70,.5)'; c.beginPath(); c.arc(o.x, o.y, 17 * o.scale, 0, TAU); c.fill(); }
  }

  draw(world, dt, fxDt = dt, stick = { x: 0, y: 0 }) {
    this.time += dt; if (dt) this.lag = (this.lag ?? 0) * 0.96 + dt * 0.04; this.art.busy = this.lag > 0.03; const { gl, camera: cam, art } = this; if (!gl || this.lost || !this.low) return; const p = world.me; const top = cam.view === 'top'; cam.step(Math.max(dt, fxDt), p, stick, this.w / this.h); this.swing = Math.max(0, this.swing - dt); art.shake = Math.max(0, art.shake - fxDt);
    this.scenery(world, p); this.ground(world, fxDt); const ball = []; const pic = []; const near = new Boxes(); const cp = Math.cos(cam.cur.pitch); const first = cam.view === 'first'; const time = this.time;
    const lobe = (x, y, up, r, ramp, seed = 0, fade = 0, flat = 1) => ball.push(x, height(x, y) + up, y, r, RAMP[ramp], seed, fade, flat);
    const mine = cam.view === 'back' ? cam.project(p.x, p.y, 16)?.w - 6 : 0; const clear = (x, y, up) => { if (top) return 1; const q = cam.project(x, y, up)?.w ?? 0; return q < mine ? (Math.abs((x - p.x) * cam.right[0] + (y - p.y) * cam.right[2]) < 60 ? 0.12 : 0.3) * Math.max(0, Math.min(1, (q - 45) / 70)) : Math.max(0, (q - 14) / 34); }; // 카메라와 나 사이에 낀 것은 비쳐 보이게
    const put = (name, x, y, up, scale, { rot = 0, flip = false, white = 0, alpha = 1, sy = 1 } = {}) => { const a = this.where[name]; if (a) pic.push(x, height(x, y) + up, y, rot, a[0], a[1], a[2], a[3], a[2] * scale * (flip ? -1 : 1), a[3] * scale * sy, white, alpha * clear(x, y, up)); };
    // 몬스터: 처음 나타날 때는 점이 모이듯이
    const now = new Map(); this.herd = []; this.building = false; const solid = top ? new Map() : nearest(world.enemies, p, art.busy);
    for (const e of world.enemies) {
      const born = this.seen.get(e.id) ?? time; now.set(e.id, born); const still = e.freeze > 0 || e.fixed; const wob = time * (e.speed / 9) + e.id; const fly = FLY.has(e.kind); const m = art.hits.move(e, p.x); const dir = ((p.x - e.x) * cam.right[0] + (p.y - e.y) * cam.right[2]) * (e.face && top ? 0 : 1); const flip = top ? e.face > 0 : dir > 0; const age = time - born;
      const up = 5 + 15 * e.scale * cp + (e.air ?? 0) * 150 + (still ? 0 : Math.abs(Math.sin(wob)) * (fly ? 7 : 2.5)) + (fly ? 8 * cp : 0); const body = solid.has(e.id) && age > 0.3 && clear(e.x, e.y, up) >= 1 ? this.beast(e.kind) : null; // 비쳐 보여야 하는 것(카메라 앞을 막는 것)은 그림 한 장으로
      if (body) this.herd.push({ body, white: m?.white ? m.white * (e.boss ? 0.5 : 1) : e.freeze > 0 ? 0.25 : 0, f: pose([e.x, height(e.x, e.y) + up, e.y], cam, { turn: facing(e, p, cam.right, cam.dir, solid.get(e.id)), roll: (still ? 0 : Math.sin(wob) * 0.08) - (m?.rot ?? 0), flip, scale: e.scale, tall: fly && !still ? 1 + Math.sin(wob * 2.2) * 0.12 : 1, deep: fly && !still ? 1 + Math.sin(wob * 2.2) * 0.5 : 1 }) });
      else put(e.kind, e.x, e.y, up, e.scale, { flip, rot: (still ? 0 : Math.sin(wob) * 0.08) - (m?.rot ?? 0), white: m?.white ? m.white * (e.boss ? 0.5 : 1) : e.freeze > 0 ? 0.25 : 0, alpha: Math.min(1, 0.15 + age * 3), sy: fly && !still ? 1 + Math.sin(wob * 2.2) * 0.12 : 1 });
      if (e.freeze > 0 && e.id % 3 === 0) lobe(e.x, e.y, 6, e.r * 0.7, 'smoke', e.id, 0.5);
    } this.seen = now;
    for (const g of world.gems) if (Math.abs(g.x - p.x) < 620 && Math.abs(g.y - p.y) < 620) put(`gem${gemSize(g.v)}`, g.x, g.y, 7 + Math.sin(time * 3 + g.x) * 1.5, 0.95);
    for (const it of world.items) { const o = [it.x, height(it.x, it.y) + Math.sin(time * 4 + it.x) * 1.5, it.y]; if (it.boss || it.kind === 'chest') { chest(near, o, top ? 0 : time * 0.6, it.boss); } else put(it.kind, it.x, it.y, 5 + 13 * cp, 0.9); }
    for (const o of this.solid.crates) if (Math.hypot(o.x - p.x, o.y - p.y) < 900) crate(near, [o.x, height(o.x, o.y), o.y], (o.look % 5) * 0.12); for (const o of this.solid.art) put(o.name, o.x, o.y, 4 + 15 * o.size * cp, o.size);
    // 날아가는 무기: 화면에서 가는 쪽으로 돌려 그린다
    const plan = art.plan;
    for (const b of world.shots) {
      if (plan.load && weakShot(plan, b) && !plan.dim) continue; if (b.sprite.startsWith('mine')) { lobe(b.x, b.y, 3, 6 * b.scale, 'fire', b.id, 0.3 + 0.3 * Math.sin(time * 8), 0.5); continue; }
      if (b.sprite.startsWith('book') || ARMS[b.sprite] || (FLYING[b.sprite] && this.fxTex)) continue; // people·glow에서 그린다
      const q = b.rot; const rot = top ? -q : Math.atan2(Math.cos(q) * cam.dir[0] + Math.sin(q) * cam.dir[2], Math.cos(q) * cam.right[0] + Math.sin(q) * cam.right[2]); put(b.sprite, b.x, b.y, 15, b.scale * grow(b), { rot, alpha: plan.load && weakShot(plan, b) ? plan.dim : 1 });
    }
    for (const b of world.bullets) { lobe(b.x, b.y, 15, 8 + Math.sin(time * 14), 'foe', 1); lobe(b.x, b.y, 15, 11, 'dark', 2, 0.6); }
    this.players = world.players; this.glow(world, plan, fxDt); this.marks(world, lobe);
    // 사람
    const people = []; for (const o of world.players) {
      if (o.gone) continue; const t = this.turns.get(o.index) ?? { yaw: 0, amp: 0 }; this.turns.set(o.index, t); let want = Math.atan2(o.dx, -o.dy); if (top) { const v = topTurn(want, t.up); t.up = v.up; want = v.yaw; } t.yaw += Math.atan2(Math.sin(want - t.yaw), Math.cos(want - t.yaw)) * Math.min(1, dt * 14); t.amp += ((o.moving ? 1 : 0) - t.amp) * Math.min(1, dt * 12); if (o === p && first) continue;
      const high = o.act?.kind === 'jump' ? Math.sin(Math.min(1, o.act.t / o.act.dur) * Math.PI) * 46 : 0; const walk = (o.walked / STRIDE) * TAU; const step = waddle(walk, t.amp); const f = frame([o.x, height(o.x, o.y) + high + step.up, o.y], t.yaw, 1.08); { const [x, y] = [f.x, f.y]; const c = Math.cos(step.roll); const s = Math.sin(step.roll); f.x = x.map((v, i) => v * c + y[i] * s); f.y = y.map((v, i) => v * c - x[i] * s); }
      if (top) { lay(f); f.o[2] += 12; } // 위에서 볼 때는 온몸이 보이게 눕힌다
      const roll = high ? (o.act.t / o.act.dur) * TAU : o.down ? -Math.PI / 2 : 0; if (roll) { const [y, z] = [f.y, f.z]; const mid = f.o.map((v, i) => v + y[i] * 16); f.y = y.map((v, i) => v * Math.cos(roll) + z[i] * Math.sin(roll)); f.z = z.map((v, i) => v * Math.cos(roll) - y[i] * Math.sin(roll)); f.o = mid.map((v, i) => v - f.y[i] * 16 - (o.down && i === 1 ? 12 : 0)); }
      const blink = (o.hurt > 0 || o.flash > 0) && Math.floor(time * 18) % 2 === 0; people.push({ id: o.hero, f, s: swings(o.hero, { walk, amp: t.amp, hit: o === p ? Math.sin((this.swing / 0.32) * Math.PI) : 0, time }), white: blink ? 1 : 0, only: -1 });
    }
    // 몸 둘레를 떠서 도는 방패와 책
    const float = (id, x, y, o, scale, k) => people.push({ id, f: (top ? lay : (f) => f)(frame([x, height(x, y) + 19 + Math.sin(time * 3 + k * 2) * 2.5, y], top ? Math.PI - Math.max(-0.7, Math.min(0.7, (x - o.x) / 90)) : Math.atan2(x - o.x, -(y - o.y)), scale)), s: [0, 0, 0, 0, 0, 0, 0], white: 0, only: -1 });
    for (const o of world.players) if (o.aura && !o.down && !o.gone) for (let i = 0; i < 3; i++) { const t = time * 1.6 + (i / 3) * TAU; const r = o.aura.radius * 0.86; float(o.aura.evolved ? 'aura2' : 'aura', o.x + Math.cos(t) * r, o.y + Math.sin(t) * r, o, o.aura.evolved ? 0.8 : 0.68, i); }
    let flying = 0; for (const b of world.shots) { const arm = ARMS[b.sprite]; if (!arm || Math.hypot(b.x - p.x, b.y - p.y) > 700 || flying > 70) continue; const weak = plan.load && weakShot(plan, b); if (weak && !plan.dim) continue; const w = first ? cam.project(b.x, b.y, 15)?.w ?? 0 : 99; if (w < 48) continue; flying++; const [name, way, size] = arm; const close = Math.min(1, Math.max(0.35, Math.hypot(b.x - p.x, b.y - p.y) / (way === 'fly' ? 30 : 75))); // 막 던진 것은 작게: 나와 눈앞을 가리지 않게
      people.push({ id: `@${name}`, f: hold([b.x, height(b.x, b.y) + 15, b.y], cam, way, b.rot, b.scale * grow(b) * size * close * (weak ? 0.7 : 1)), s: [0, 0, 0, 0, 0, 0, 0], white: 0, only: -1 }); } // 날아가는 무기
    for (const b of world.shots) if (b.sprite.startsWith('book')) { const o = b.o ?? p; float(b.sprite, b.x, b.y, o, b.scale * grow(b) * 0.85, b.id); }
    if (first && !p.down) { const [x, y, z] = [cam.right, cam.upv, cam.dir]; const bob = Math.sin((p.walked / STRIDE) * TAU * 2) * 0.6; const hit = Math.sin((this.swing / 0.32) * Math.PI); const [hx, hy] = this.figure(p.hero).hand; const lean = 0.2; const X = x.map((v, i) => v * Math.cos(lean) + y[i] * Math.sin(lean)); const Y = y.map((v, i) => v * Math.cos(lean) - x[i] * Math.sin(lean)); const o = cam.eye.map((v, i) => v + x[i] * (Math.min(13, 17 / cam.f[0]) - hit * 6) + y[i] * (-9.5 + bob + hit * 3) + z[i] * 32 - X[i] * hx - Y[i] * hy); people.push({ id: p.hero, f: { o, x: X, y: Y, z }, s: [0, -0.12 + hit * 0.7, 0, 0, 0, 0, 0], pivot: hy, white: 0, only: 1 }); }
    this.people = people;
    this.blobs.put(ball); this.quads.put(pic); this.paint(near.list, top, p); this.top2d(world, fxDt, top);
  }

  /** pixelfx의 그림들: 한 번 나오는 것(effects)과 이어지는 것(독·불·방패·날아가는 마법…)을 모아 먼 것부터 */
  glow(world, plan, dt) {
    const { effects, camera: cam, time, art } = this; const top = cam.view === 'top'; const { me: p } = world; const list = []; effects.step(dt); const front = !top && cam.view === 'back' ? (cam.project(p.x, p.y, 16)?.w ?? 0) + 24 : 0;
    const put = (name, k, x, y, up, scale, { flip = false, alpha = 1, axis, long, mine = false } = {}) => { // mine = 나를 감싸는 것이라 옅게 하지 않는다
      if (Math.abs(x - p.x) > 700 || Math.abs(y - p.y) > 700) return; const w = top ? 1 : cam.project(x, y, up + 10)?.w ?? 0; if (w <= 0) return; const [cx, cy] = middle(name); const [rx, ry, rw, rh] = cut(name, k); const s = flip ? -1 : 1; const h = height(x, y) + up; let at; let see = alpha; if (!top) see *= Math.min(1, Math.max(0, (w - 40) / 90)) * (w < front && Math.abs((x - p.x) * cam.right[0] + (y - p.y) * cam.right[2]) < 90 && !mine ? 0.38 : 1); if (see < 0.03) return;
      if (axis) { const l = long ?? scale; at = [x + axis[0] * cx * l, h + axis[1] * cx * l, y + axis[2] * cx * l]; list.push({ w, d: [...at, 0, rx, ry, rw, rh, rw * l, rh * scale, see, 0, ...axis, 1] }); return; }
      at = [0, 1, 2].map((i) => [x, h, y][i] + cam.right[i] * cx * s * scale + cam.upv[i] * cy * scale); list.push({ w, d: [...at, 0, rx, ry, rw, rh, rw * scale * s, rh * scale, see, 0, 0, 0, 0, 0] });
    };
    for (const o of effects.list) { if (o.age < 0) continue; const who = o.follow === undefined ? null : world.players[o.follow]; const k = o.age / o.life; if (o.follow === p.index && cam.view === 'first' && o.name !== 'spin') continue; put(o.name, k, who?.x ?? o.x, who?.y ?? o.y, o.up, o.scale, { flip: o.flip, alpha: o.alpha * Math.min(1, (1 - k) * 4) * (plan.see ?? 1), axis: o.axis, mine: o.follow === p.index || ['slash', 'cleave', 'cast'].includes(o.name) }); }
    // 광선
    for (const f of art.fx) if (f.type === 'beam' && !(plan.load && !plan.dim && weakFx(plan, f))) { const a = [Math.cos(f.a), 0, Math.sin(f.a)]; put('beam', time, f.x - a[0] * f.len * 0.5, f.y - a[2] * f.len * 0.5, 15, Math.max(0.35, f.wide / 26), { axis: a, long: f.len / 205, alpha: Math.min(1, (1 - f.age / f.life) * 2) }); }
    // 바닥의 독과 불 (가까운 것부터)
    const zones = world.zones.filter((z) => !(plan.load && weakZone(plan, z) && !plan.dim)).map((z) => ({ z, d: Math.hypot(z.x - p.x, z.y - p.y) })).sort((a, b) => a.d - b.d).slice(0, art.busy ? 10 : 22); for (const { z } of zones) { const alpha = Math.min(1, z.life * 2.5); if (z.look === 1) for (const i of z.r > 26 && !art.busy ? [0, 1] : [0]) put('flame', time + z.id * 0.37 + i, z.x + (i ? z.r * 0.45 : -z.r * 0.2), z.y + (i ? -z.r * 0.3 : z.r * 0.2), 0, Math.max(0.5, z.r / 38), { alpha }); else put('puddle', time + z.id * 0.31, z.x, z.y, 1, (z.r * 2) / 92, { alpha: alpha * 0.9 }); }
    for (const o of world.players) if (o.aura && !o.down && !o.gone && !(o === p && cam.view === 'first')) put('shield', time, o.x, o.y, -4, 0.95 + (o.aura.evolved ? 0.2 : 0), { alpha: 0.5 });
    // 날아가는 마법
    for (const b of world.shots) { const kind = FLYING[b.sprite]; if (!kind) continue; const weak = plan.load && weakShot(plan, b); if (weak && !plan.dim) continue; const [name, size] = kind; const alpha = (weak ? plan.dim : 1); if (name === 'soul') { put(name, time + b.id, b.x, b.y, 8, size * b.scale, { alpha }); continue; } const last = this.trails.get(b.id); const v = Math.hypot(b.vx ?? 0, b.vy ?? 0); const a = v > 1 ? [b.vx / v, 0, b.vy / v] : last && (b.x !== last.x || b.y !== last.y) ? ((d) => [(b.x - last.x) / d, 0, (b.y - last.y) / d])(Math.hypot(b.x - last.x, b.y - last.y)) : last?.a ?? [1, 0, 0]; this.next.set(b.id, { x: b.x, y: b.y, a }); put(name, time + b.id * 0.13, b.x, b.y, 15, size * b.scale, { axis: a, alpha }); }
    this.trails = this.next; this.next = new Map();
    for (const b of world.bullets) put('void', time + b.x * 0.01, b.x, b.y, 15, 0.4);
    for (const m of world.marks ?? []) { const k = Math.min(1, m.t / m.dur); if (FALL.has(MOVES[m.name]) && k > 0.45) { const up = ((1 - k) / 0.55) * 330; put('fireball', time, m.x + up * 0.25, m.y, up + 8, 1.1 + m.p * 0.25, { axis: [-0.24, -0.97, 0] }); } else if (m.p === 3 && m.s === 0) for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.5; put('hands', ((time * 0.6 + i * 0.27) % 1), m.x + Math.cos(a) * m.r * 0.55, m.y + Math.sin(a) * m.r * 0.55, 0, 1); } }
    if (world.wall) { const q = world.wall; const n = art.busy ? 16 : 26; const on = q.on ? 1 : Math.min(1, q.t / BOSS_WALL.ready); for (let i = 0; i < n * on; i++) { const a = (i / n) * TAU - TAU / 4; put('shadow', time + i * 0.23, q.x + Math.cos(a) * q.r, q.y + Math.sin(a) * q.r, 0, 0.95, { alpha: q.on ? 0.95 : 0.6 }); } }
    for (const it of world.items) if (it.boss) put('loot', time, it.x, it.y, 0, 1.4);
    for (const f of art.fx) if (f.type === 'ult' && f.cls === 'warrior') { const o = world.players[f.pl]; if (o && !(o === p && cam.view === 'first')) put('tornado', time * 2, o.x, o.y, 0, 1.15, { alpha: 0.5, mine: true }); }
    list.sort((a, b) => b.w - a.w); this.shine.put(list.flatMap((o) => o.d));
  }
  /** 한 번에 쓰러지는 자리의 구름 */
  marks(world, lobe) {
    for (const m of world.marks ?? []) if (m.p === 3 && m.s === 0) for (let i = 0; i < 6; i++) { const a = i * 2.4 + this.time * 0.3; const d = m.r * Math.sqrt((i + 0.5) / 6); lobe(m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, 5, 17, 'dark', i, 0.5, 0.5); } // 맞으면 쓰러지는 자리의 검은 구름
  }

  paint(boxes, top, p) {
    const { gl, low, camera: cam } = this; const Z = [(2600 + 3) / (2600 - 3), (-2 * 2600 * 3) / (2600 - 3)]; const use = ({ p: q, u }) => { gl.useProgram(q); if (u.M) gl.uniformMatrix4fv(u.M, false, cam.m); if (u.E) gl.uniform3fv(u.E, cam.eye); if (u.T) gl.uniform1f(u.T, this.time); return u; }; const tex = (i, t, at) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(at, i); };
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.groundTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.flat);
    gl.bindFramebuffer(gl.FRAMEBUFFER, low.fb); gl.viewport(0, 0, low.W, low.H); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    let u = use(this.p.sky); gl.uniform3fv(u.R, cam.right); gl.uniform3fv(u.U, cam.upv); gl.uniform3fv(u.D, cam.dir); gl.uniform2fv(u.F, cam.f); gl.bindVertexArray(this.empty); if (top) { gl.clearColor(0.4, 0.33, 0.55, 1); gl.clear(gl.COLOR_BUFFER_BIT); } else gl.drawArrays(gl.TRIANGLES, 0, 3);
    u = use(this.p.land); gl.uniform2f(u.C, p.x, p.y); gl.uniform2f(u.O, this.left, this.top); tex(0, this.groundTex, u.G); this.land.draw();
    u = use(this.p.blob); tex(0, this.ramps, u.P); const me = cam.project(p.x, p.y, 16); const behind = cam.view === 'back' && me; gl.uniform4f(u.H, me ? (me.x * 0.5 + 0.5) * low.W : 0, me ? (me.y * 0.5 + 0.5) * low.H : 0, behind ? low.H * 0.15 : 0, me ? me.w - 6 : 0); this.trees.draw(); if (behind) gl.uniform4f(u.H, (me.x * 0.5 + 0.5) * low.W, (me.y * 0.5 + 0.5) * low.H, low.H * 0.12, me.w + 60); this.blobs.draw(); // 터지는 연기도 나를 가리지 않게
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); gl.depthFunc(gl.ALWAYS); u = use(this.p.copy); tex(0, low.color, u.A); tex(1, low.depth, u.B); gl.uniform1f(u.S, this.dot); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LEQUAL);
    const bias = top ? 70 : 8; u = use(this.p.sprite); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, bias); gl.uniform3fv(u.R, cam.right); gl.uniform3fv(u.U, cam.upv); gl.uniform2f(u.S, this.sheet.width, this.sheet.height); tex(0, this.atlas, u.A); this.quads.draw();
    if (this.herd.length) { u = use(this.p.figure); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, bias); gl.uniform3fv(u.D, cam.dir); gl.uniform1f(u.P, 1); gl.uniform1i(u.K, -1); gl.uniform2fv(u['S[0]'], new Float32Array(14)); for (const { body, f: { o, x, y, z }, white } of this.herd) { gl.uniformMatrix4fv(u.F, false, [...x, 0, ...y, 0, ...z, 0, ...o, 1]); gl.uniform1f(u.W, white); gl.bindVertexArray(body.vao); gl.drawArrays(gl.TRIANGLES, 0, body.count); } } // 보스와 가까운 몬스터
    u = use(this.p.box); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, top ? 150 : 6); gl.bindVertexArray(this.boxVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.boxBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(boxes), gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, boxes.length / 10);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sharp.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    u = use(this.p.figure); gl.uniform1f(u.P, 0); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, top ? 150 : cam.view === 'back' ? 34 : 6); gl.uniform3fv(u.D, cam.dir); for (const { id, f: { o, x, y, z }, s, pivot, white, only } of this.people) { const g = this.figure(id); gl.uniformMatrix4fv(u.F, false, [...x, 0, ...y, 0, ...z, 0, ...o, 1]); gl.uniform2fv(u['S[0]'], s.flatMap((a, i) => [a, pivot ?? PIVOT[i]])); gl.uniform1f(u.W, white); gl.uniform1i(u.K, only); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, g.count); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); u = use(this.p.pixel); tex(0, this.sharp.color, u.A); tex(1, this.sharp.depth, u.B); gl.uniform1f(u.D, figureDot(cam.view, this.dot)); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0); // 도트 칸으로 모아 화면에
    if (this.fxTex) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); u = use(this.p.fx); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, top ? 170 : 42); gl.uniform3fv(u.R, cam.right); gl.uniform3fv(u.U, cam.upv); gl.uniform2fv(u.S, FX_SIZE); tex(0, this.fxTex, u.A); this.shine.draw(); gl.depthMask(true); gl.disable(gl.BLEND); } gl.bindVertexArray(null);
  }

  /** 맨 위 2D 화면: 숫자·맞은 자국·기술 이름·체력·뒤쪽 경고·보스 방향 */
  top2d(world, dt, top) {
    const c = this.over.getContext('2d'); const { w, h, dpr, art, camera: cam } = this; const p = world.me; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.textAlign = 'center'; c.lineJoin = 'round';
    const at = (x, y, up = 0) => { const q = cam.project(x, y, up); return q && { x: (q.x * 0.5 + 0.5) * w, y: (0.5 - q.y * 0.5) * h, k: (cam.f[1] * h * 0.5) / q.w }; }; const text = (s, x, y, size, color, alpha = 1) => { c.globalAlpha = alpha; c.font = `800 ${size}px system-ui, sans-serif`; c.lineWidth = Math.max(2.6, size / 5); c.strokeStyle = 'rgba(16,8,30,.88)'; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y); c.globalAlpha = 1; };
    const { hits } = art; hits.step(dt); const mid = at(p.x, p.y, 14); if (top && mid) { const all = hits.list; hits.list = []; c.setTransform(dpr * mid.k, 0, 0, dpr * mid.k, (mid.x - p.x * mid.k) * dpr, (mid.y - p.y * mid.k) * dpr); hits.draw(c); hits.list = all; c.setTransform(dpr, 0, 0, dpr, 0, 0); } // 튀는 조각만. 맞은 자국은 effects에서
    let many = 0; for (const n of art.nums) if (typeof n.n === 'number' && !n.self) many++; let skip = many - 16; // 숫자는 새것 16개까지만
    for (const n of art.nums) { n.age += dt; if (typeof n.n === 'number' && !n.self && skip-- > 0) continue; const k = n.age / (n.life ?? 0.55); if (k >= 1) continue; const q = n.self ? { x: w / 2, y: h * 0.5 + n.y } : at(n.x, n.y, 24); if (!q) continue; const num = typeof n.n === 'number'; const size = num ? Math.min(20, 9 + Math.log10(n.n + 1) * 2.6) * Math.max(0.75, Math.min(1.3, q.k ?? 1)) : n.size ?? 13; text(n.n, q.x, q.y - 16 * k, size, n.color, (k > 0.6 ? (1 - k) / 0.4 : 1) * (num ? 0.8 : 1)); } art.nums = art.nums.filter((n) => n.age < (n.life ?? 0.55));
    const said = new Set(); for (const m of world.marks ?? []) { if (said.has(m.name)) continue; said.add(m.name); const { color, word = color } = BOSS_POWER[m.p]; const far = m.s === 1 || m.s === 2 ? Math.min(150, m.r * 0.6) : 0; const q = at(m.x + (far ? Math.cos(m.a) * far : 0), m.y + (far ? Math.sin(m.a) * far : -m.r * 0.6), 30); if (q) text(BOSS_MOVES[MOVES[m.name]], Math.max(60, Math.min(w - 60, q.x)), Math.max(180, Math.min(h - 150, q.y)), 17, `rgb(${word})`); }
    for (const o of world.players) { const q = !o.gone && !(o === p && cam.view === 'first') && at(o.x, o.y, top ? 0 : 46); if (!q) continue; const r = Math.max(0, Math.min(1, o.hp / o.maxHp)); const y = q.y + (top ? 22 : 0); this.bar(c, q.x, y, 34, r, o); } if (cam.view === 'first') this.bar(c, w / 2, h - 168, 150, Math.max(0, p.hp / p.maxHp), p);
    if (cam.turning) { // 안 보이는 쪽에서 다가오는 것: 화면 가장자리가 붉어진다
      const near = { l: 0, r: 0, b: 0 }; for (const e of world.enemies) { const d = Math.hypot(e.x - p.x, e.y - p.y) - e.r; if (d > 150) continue; const a = cam.bearing(e.x, e.y, p); const k = 1 - d / 150; if (Math.abs(a) > 2.3) near.b = Math.max(near.b, k); else if (Math.abs(a) > 0.55) near[a < 0 ? 'l' : 'r'] = Math.max(near[a < 0 ? 'l' : 'r'], k); }
      for (const [s, k] of Object.entries(near)) if (k > 0.05) { const g = s === 'l' ? c.createLinearGradient(0, 0, 60, 0) : s === 'r' ? c.createLinearGradient(w, 0, w - 60, 0) : c.createLinearGradient(0, h, 0, h - 90); g.addColorStop(0, `rgba(255,50,60,${k * 0.42})`); g.addColorStop(1, 'rgba(255,50,60,0)'); c.fillStyle = g; c.fillRect(0, s === 'b' ? h - 90 : 0, w, h); }
    }
    for (const e of world.enemies) if (e.boss) { const q = at(e.x, e.y, 20); if (q && q.x > 0 && q.x < w && q.y > 0 && q.y < h) continue; const a = cam.bearing(e.x, e.y, p); const k = Math.min((w / 2 - 34) / Math.abs(Math.sin(a) || 1e-3), (h / 2 - 150) / Math.abs(Math.cos(a) || 1e-3)); c.save(); c.translate(w / 2 + Math.sin(a) * k, h / 2 - Math.cos(a) * k); c.rotate(a); c.fillStyle = '#ff5a3c'; c.strokeStyle = '#160824'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -20); c.lineTo(15, 12); c.lineTo(0, 4); c.lineTo(-15, 12); c.closePath(); c.stroke(); c.fill(); c.restore(); }
    hits.drawLines(c, w, h, (f) => at(f.x, f.y, 10) ?? { x: w / 2, y: h }); if (art.shake) { c.fillStyle = `rgba(210,20,30,${art.shake})`; c.fillRect(0, 0, w, h); }
  }
  bar(c, x, y, w, r, o) { const chip = this.art.chip(o, r); const t = w > 60 ? 9 : 4; c.fillStyle = '#16080a'; c.fillRect(x - w / 2 - 1.5, y - 1.5, w + 3, t + 3); c.fillStyle = '#fff'; c.fillRect(x - w / 2, y, w * chip, t); c.fillStyle = r > 0.35 ? '#e2343f' : '#ff7b2e'; c.fillRect(x - w / 2, y, w * r, t); if (o.shield >= 1) { c.fillStyle = '#7ad8ff'; c.fillRect(x - w / 2, y - 4, w * Math.min(1, o.shield / o.maxHp), 2.5); } }
}
