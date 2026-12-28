// 판타지 서바이벌 3D 그리기. 규칙(World)은 원래 게임 그대로이고 여기서는 읽기만 한다
// ① 풍경(하늘·언덕·나무·연기)을 작은 화면에 그려 도트처럼 키우고 ② 그 위에 캐릭터(상자 입체)와 몬스터(그림)를 깊이를 맞춰 얹고 ③ 글자·숫자는 맨 위 2D 화면에
// 바닥에 깔리는 것(그림자·보스 공격 자리·베기·독…)은 원래 게임의 그리기로 512점짜리 한 장에 그려 언덕에 입힌다
import { Renderer, ATLAS_URL } from '../../survivor/js/render.js?v=9320e38';
import { ATLAS } from '../../survivor/js/atlas.js?v=9320e38';
import { grow, isMine } from '../../survivor/js/codec.js?v=9320e38';
import { BOSS_MOVES, BOSS_POWER, BOSS_WALL } from '../../survivor/js/data.js?v=9320e38';
import { MOVES } from '../../survivor/js/boss.js?v=9320e38';
import { gemSize } from '../../survivor/js/game.js?v=9320e38';
import { crowdPlan, weakShot, weakFx } from '../../survivor/js/crowd.js?v=9320e38';
import { hash } from '../../survivor/js/terrain.js?v=9320e38';
import { Camera, height } from './camera.js?v=9320e38';
import { SHADERS, RAMP, rampPixels, program, batch, sphere, grid } from './gl.js?v=9320e38';
import { Boxes, frame, hero, hand, crate, chest, ray, lookOf } from './model.js?v=9320e38';
import { sunset } from './sunset.js?v=9320e38';

const TAU = Math.PI * 2; const GROUND = 512; const SPAN = 1024; const SEE = 1300;
const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const FALL = new Set(['missile', 'chase', 'cage']); const LEFT_ART = new Set(['s_arrow', 's_spear']); const FIRE = new Set(['s_flame', 's_flame2']);
const SOLID = new Set(['boom', 'bolt', 'kill', 'dark', 'blink']); // 바닥이 아니라 입체로 그리는 것
const FLY = new Set(['bat', 'firebat', 'ghost', 'eye', 'flyskull', 'wraith']); const TREES = ['red', 'orange', 'yellow', 'orange', 'red', 'green'];
const part = (n, b) => ((n >>> b) % 1000) / 1000;

export class Renderer3D {
  constructor(canvas, over, view) { this.canvas = canvas; this.over = over; this.camera = new Camera(view); this.art = new Renderer(make(GROUND, GROUND)); this.flat = make(GROUND, GROUND); this.time = 0; this.reset(); } // flat = 바닥에 깔리는 한 장(비치는 곳이 있어야 해서 따로 둔다)

  async load() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('no-webgl2');
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); this.canvas.addEventListener('webglcontextrestored', () => { this.build(); this.lost = false; });
    await this.art.load(); const img = this.art.img; const lit = sunset(img, ATLAS); this.art.img = lit; this.art.shown = 'forest';
    // 그림 한 장: 원래 그림 + 보석
    this.sheet = make(img.width, img.height + 32); const g = this.sheet.getContext('2d'); g.drawImage(lit, 0, 0); this.where = { ...ATLAS }; this.art.gem.forEach((im, i) => { g.drawImage(im, i * 32, img.height); this.where[`gem${i}`] = [i * 32, img.height, im.width, im.height]; });
    this.pixels = make(img.width, img.height).getContext('2d', { willReadFrequently: true }); this.pixels.drawImage(img, 0, 0); this.looks = {}; this.build();
  }
  build() {
    const { gl } = this; this.p = Object.fromEntries(Object.entries(SHADERS).map(([k, s]) => [k, program(gl, s)])); this.empty = gl.createVertexArray();
    this.land = batch(gl, grid()); this.blobs = batch(gl, { ...sphere(), inst: 2 }); this.trees = batch(gl, { ...sphere(), inst: 2 }); this.quads = batch(gl, { base: new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), dim: 2, inst: 3 });
    this.boxVao = gl.createVertexArray(); this.boxBuf = gl.createBuffer(); gl.bindVertexArray(this.boxVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.boxBuf); for (const [i, n, at] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, at); } gl.bindVertexArray(null);
    const tex = (src, w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); if (src instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); this.near(); return t; };
    this.atlas = tex(this.sheet); const r = rampPixels(); this.ramps = tex(r.d, r.w, r.h); this.groundTex = tex(this.flat); this.low = null; this.key = ''; if (this.w) this.resize(this.w, this.h);
  }
  near() { const { gl } = this; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }

  /** 화면 크기에 맞추고, 원래 게임이 보여 주던 세계 크기를 돌려준다 (몬스터가 나오는 거리에 쓴다) */
  resize(w, h) {
    this.w = w; this.h = h; this.dpr = Math.min(2, window.devicePixelRatio || 1); this.zoom = Math.max(Math.min(w, h) / 380, Math.max(w, h) / 860); this.camera.span = { w: w / this.zoom, h: h / this.zoom };
    this.dot = Math.max(2, Math.round(Math.max(w, h) / 480)); this.canvas.width = w; this.canvas.height = h; this.over.width = Math.round(w * this.dpr); this.over.height = Math.round(h * this.dpr);
    const { gl } = this; if (gl) {
      const W = Math.ceil(w / this.dot); const H = Math.ceil(h / this.dot); if (this.low) { gl.deleteFramebuffer(this.low.fb); gl.deleteTexture(this.low.color); gl.deleteTexture(this.low.depth); }
      const color = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, color); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H); this.near(); const depth = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, depth); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, W, H); this.near();
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); this.low = { fb, color, depth, W, H };
    }
    return { ...this.camera.span };
  }
  reset() { this.art.reset(); this.art.shown = 'forest'; this.art.img ??= null; this.seen = new Map(); this.trails = new Map(); this.falls = []; this.swing = 0; this.turns = new Map(); this.key = ''; this.camera.cur = null; }
  take(events, me = 0) { this.art.take(events, me); for (const e of events) if (isMine(e, me) && (e.type === 'slash' || e.type === 'dmg') && this.swing <= 0) this.swing = 0.32; }
  look(id) { return (this.looks[id] ??= lookOf(this.pixels.getImageData(...ATLAS[`${id}0`].slice(0, 2), 32, 32).data)); }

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
    a.fx = flat; for (const faint of plan.load && plan.dim ? [true, false] : [false]) a.soften(world, left, top, () => { a.drawGround(world, faint); a.drawFx(world, true, faint); a.drawFx(world, false, faint); }, plan.see * (faint ? plan.dim : 1), 0.8);
    if (flat.some((f) => f.type === 'ult')) a.soften(world, left, top, () => a.drawFx(world, false, false, true)); a.fx = all;
    if (world.wall) a.drawWall(world.wall); if (world.marks?.length) a.drawMarks(world.marks);
    c.strokeStyle = 'rgba(255,240,170,.9)'; c.lineWidth = 3; c.beginPath(); c.arc(p.x, p.y, 17, 0, TAU); c.stroke(); // 내 발밑의 밝은 고리
    for (const o of world.enemies) if (o.elite) { c.fillStyle = 'rgba(255,205,70,.5)'; c.beginPath(); c.arc(o.x, o.y, 17 * o.scale, 0, TAU); c.fill(); }
  }

  draw(world, dt, fxDt = dt, stick = { x: 0, y: 0 }) {
    this.time += dt; if (dt) this.lag = (this.lag ?? 0) * 0.96 + dt * 0.04; this.art.busy = this.lag > 0.03; const { gl, camera: cam, art } = this; if (!gl || this.lost || !this.low) return; const p = world.me; const top = cam.view === 'top'; cam.step(Math.max(dt, fxDt), p, stick, this.w / this.h); this.swing = Math.max(0, this.swing - dt); art.shake = Math.max(0, art.shake - fxDt);
    this.scenery(world, p); this.ground(world, fxDt); const ball = []; const pic = []; const near = new Boxes(); const cp = Math.cos(cam.cur.pitch); const first = cam.view === 'first'; const time = this.time;
    const lobe = (x, y, up, r, ramp, seed = 0, fade = 0, flat = 1) => ball.push(x, height(x, y) + up, y, r, RAMP[ramp], seed, fade, flat);
    const mine = cam.view === 'back' ? cam.project(p.x, p.y, 16)?.w - 14 : 0; const clear = (x, y, up) => { if (top) return 1; const q = cam.project(x, y, up)?.w ?? 0; return q < mine ? 0.42 * Math.max(0, Math.min(1, (q - 45) / 70)) : Math.max(0, (q - 14) / 34); }; // 카메라와 나 사이에 낀 것은 비쳐 보이게
    const put = (name, x, y, up, scale, { rot = 0, flip = false, white = 0, alpha = 1, sy = 1 } = {}) => { const a = this.where[name]; if (a) pic.push(x, height(x, y) + up, y, rot, a[0], a[1], a[2], a[3], a[2] * scale * (flip ? -1 : 1), a[3] * scale * sy, white, alpha * clear(x, y, up)); };
    // 몬스터: 처음 나타날 때는 점이 모이듯이
    const now = new Map();
    for (const e of world.enemies) {
      const born = this.seen.get(e.id) ?? time; now.set(e.id, born); const still = e.freeze > 0 || e.fixed; const wob = time * (e.speed / 9) + e.id; const fly = FLY.has(e.kind); const m = art.hits.move(e, p.x); const dir = ((p.x - e.x) * cam.right[0] + (p.y - e.y) * cam.right[2]) * (e.face && top ? 0 : 1); const flip = top ? e.face > 0 : dir > 0; const age = time - born;
      put(e.kind, e.x, e.y, 5 + 15 * e.scale * cp + (e.air ?? 0) * 150 + (still ? 0 : Math.abs(Math.sin(wob)) * (fly ? 7 : 2.5)) + (fly ? 8 * cp : 0), e.scale, { flip, rot: (still ? 0 : Math.sin(wob) * 0.08) - (m?.rot ?? 0), white: m?.white ? m.white * (e.boss ? 0.5 : 1) : e.freeze > 0 ? 0.25 : 0, alpha: Math.min(1, 0.15 + age * 3), sy: fly && !still ? 1 + Math.sin(wob * 2.2) * 0.12 : 1 });
      if (e.freeze > 0 && e.id % 3 === 0) lobe(e.x, e.y, 6, e.r * 0.7, 'smoke', e.id, 0.5);
    } this.seen = now;
    for (const g of world.gems) if (Math.abs(g.x - p.x) < 620 && Math.abs(g.y - p.y) < 620) put(`gem${gemSize(g.v)}`, g.x, g.y, 7 + Math.sin(time * 3 + g.x) * 1.5, 0.95);
    for (const it of world.items) { const o = [it.x, height(it.x, it.y) + Math.sin(time * 4 + it.x) * 1.5, it.y]; if (it.boss || it.kind === 'chest') { chest(near, o, top ? 0 : time * 0.6, it.boss); if (it.boss) ray(near, [o[0], o[1] + 26, o[2]], [o[0], o[1] + 260, o[2]], 2 + Math.sin(time * 6), [1, 0.85, 0.45]); } else put(it.kind, it.x, it.y, 5 + 13 * cp, 0.9); }
    for (const o of this.solid.crates) if (Math.hypot(o.x - p.x, o.y - p.y) < 900) crate(near, [o.x, height(o.x, o.y), o.y], (o.look % 5) * 0.12); for (const o of this.solid.art) put(o.name, o.x, o.y, 4 + 15 * o.size * cp, o.size);
    // 날아가는 무기: 화면에서 가는 쪽으로 돌려 그린다
    const trails = new Map(); const plan = art.plan;
    for (const b of world.shots) {
      if (plan.load && weakShot(plan, b) && !plan.dim) continue; if (b.sprite.startsWith('mine')) { lobe(b.x, b.y, 3, 6 * b.scale, 'fire', b.id, 0.3 + 0.3 * Math.sin(time * 8), 0.5); continue; }
      if (FIRE.has(b.sprite)) { const t = this.trails.get(b.id) ?? []; trails.set(b.id, t); const l = t.at(-1); t.forEach((q, i) => lobe(q.x, q.y, 14 + (t.length - i), 3 + i * 0.7, 'smoke', i, 0.65 * (1 - i / t.length))); if (!l || Math.hypot(l.x - b.x, l.y - b.y) > 7) { t.push({ x: b.x, y: b.y }); if (t.length > 7) t.shift(); } lobe(b.x, b.y, 15, b.sprite === 's_flame' ? 7 : 10, 'fire', b.id); continue; }
      const q = b.rot + (LEFT_ART.has(b.sprite) ? Math.PI : 0); const rot = top ? -q : Math.atan2(Math.cos(q) * cam.dir[0] + Math.sin(q) * cam.dir[2], Math.cos(q) * cam.right[0] + Math.sin(q) * cam.right[2]); put(b.sprite, b.x, b.y, 15, b.scale * grow(b), { rot, alpha: plan.load && weakShot(plan, b) ? plan.dim : 1 });
    } this.trails = trails;
    for (const b of world.bullets) { lobe(b.x, b.y, 15, 8 + Math.sin(time * 14), 'foe', 1); lobe(b.x, b.y, 15, 11, 'dark', 2, 0.6); }
    this.solids(world, art.fx, lobe, near, plan); this.marks(world, lobe);
    // 사람
    for (const o of world.players) {
      if (o.gone) continue; const t = this.turns.get(o.index) ?? { yaw: 0, amp: 0 }; this.turns.set(o.index, t); const want = Math.atan2(o.dx, -o.dy); t.yaw += Math.atan2(Math.sin(want - t.yaw), Math.cos(want - t.yaw)) * Math.min(1, dt * 14); t.amp += ((o.moving ? 1 : 0) - t.amp) * Math.min(1, dt * 12); if (o === p && first) continue;
      const high = o.act?.kind === 'jump' ? Math.sin(Math.min(1, o.act.t / o.act.dur) * Math.PI) * 46 : 0; const size = top ? 1.05 : 1; const f = frame([o.x, height(o.x, o.y) + high, o.y], t.yaw, size); if (high) { const q = (o.act.t / o.act.dur) * TAU; const [y, z] = [f.y, f.z]; f.y = y.map((v, i) => v * Math.cos(q) + z[i] * Math.sin(q)); f.z = z.map((v, i) => v * Math.cos(q) - y[i] * Math.sin(q)); f.o[1] += 18; f.o = f.o.map((v, i) => v - f.y[i] * 18); }
      const blink = (o.hurt > 0 || o.flash > 0) && Math.floor(time * 18) % 2 === 0; hero(near, f, o.hero, this.look(o.hero), { walk: (o.walked / 46) * TAU, amp: t.amp, hit: o === p ? Math.sin((this.swing / 0.32) * Math.PI) : 0, white: blink ? 1 : 0 });
    }
    if (first && !p.down) { const [x, y, z] = [cam.right, cam.upv, cam.dir]; const bob = Math.sin((p.walked / 46) * TAU * 2) * 0.6; hand(near, { o: cam.eye.map((v, i) => v + x[i] * 12 + y[i] * (-15 + bob) + z[i] * 36), x, y, z }, p.hero, this.look(p.hero), Math.sin((this.swing / 0.32) * Math.PI)); }
    this.blobs.put(ball); this.quads.put(pic); this.paint(near.list, top, p); this.top2d(world, fxDt, top);
  }

  /** 터짐·번개·쓰러짐: 입체로 */
  solids(world, fx, lobe, b, plan) {
    for (const f of fx) {
      if (!SOLID.has(f.type) || (plan.load && !plan.dim && weakFx(plan, f))) continue; const k = Math.min(1, f.age / f.life); const s = f.seed ?? f.x;
      if (f.type === 'boom') { const x = f.self ? world.me.x : f.x; const y = f.self ? world.me.y : f.y; const r = Math.min(f.r, 130); if (k < 0.45) lobe(x, y, r * 0.3, r * (0.35 + k * 0.6), 'fire', s % 50, Math.max(0, k * 2 - 0.4)); for (let i = 0, n = r > 70 ? 7 : 4; i < n; i++) { const a = (i / n) * TAU + s; const d = r * (0.3 + 0.55 * Math.sqrt(k)); lobe(x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.18 + k * r * 0.45 * (1 + (i % 3) * 0.3), r * (0.2 + 0.14 * k), k < 0.22 ? 'fire' : 'smoke', s % 40 + i, Math.max(0, k * 1.35 - 0.38)); } }
      else if (f.type === 'bolt') { const h = height(f.x, f.y); let q = [f.x + 26, h + 300, f.y - 10]; for (let i = 1; i <= 7; i++) { const e = i === 7 ? [f.x, h, f.y] : [f.x + 26 * (1 - i / 7) + Math.sin(s + i * 2.7 + Math.floor(k * 4)) * 15, h + 300 * (1 - i / 7), f.y + Math.cos(s + i * 1.9) * 12]; ray(b, q, e, 2.6 * (1 - k), i % 2 ? [1, 1, 1] : [0.72, 0.9, 1]); q = e; } for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + s; lobe(f.x + Math.cos(a) * f.r * k, f.y + Math.sin(a) * f.r * k, 6, 7 * (1 - k * 0.5), 'smoke', i, k); } }
      else if (f.type === 'kill') { for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + f.x; lobe(f.x + Math.cos(a) * 14 * k, f.y + Math.sin(a) * 14 * k, 9 + 14 * k, 7 * f.scale * (1 - k * 0.6), 'smoke', i, 0.2 + k * 0.7); } }
      else for (let i = 0, n = f.type === 'dark' ? 12 : 6; i < n; i++) { const a = (i / n) * TAU + k * 3; const r = f.type === 'dark' ? 20 + 80 * k : 26 * (f.arrive ? k : 1 - k); lobe(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r, 14 + (i % 4) * 9 + k * 26, (f.type === 'dark' ? 17 : 6) * (1 - k * 0.5), i % 3 ? 'magic' : 'dark', i, k * 0.9); }
    }
  }
  /** 하늘에서 떨어지는 보스의 공격, 장벽 */
  marks(world, lobe) {
    for (const m of world.marks ?? []) { const k = Math.min(1, m.t / m.dur); if (FALL.has(MOVES[m.name]) && k > 0.45) { const up = ((1 - k) / 0.55) * 330; lobe(m.x, m.y, up + 10, 13 + m.p * 3, 'fire', 3); for (let i = 1; i < 5; i++) lobe(m.x + i * 3, m.y, up + 10 + i * 17, 12 - i * 1.6, 'smoke', i, i * 0.17); } else if (m.p === 3 && m.s === 0) for (let i = 0; i < 9; i++) { const a = i * 2.4 + this.time * 0.3; const d = m.r * Math.sqrt((i + 0.5) / 9); lobe(m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, 5, 17, 'dark', i, 0.45, 0.5); } }
    if (world.wall) { const w = world.wall; const q = w.on ? 1 : Math.min(1, w.t / BOSS_WALL.ready); for (let i = 0; i < 40 * q; i++) { const a = (i / 40) * TAU - TAU / 4; lobe(w.x + Math.cos(a) * w.r, w.y + Math.sin(a) * w.r, 14 + Math.sin(this.time * 4 + i) * 4, 13, 'magic', i % 7, w.on ? 0.25 : 0.55, 1.9); } }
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
    u = use(this.p.box); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, top ? 150 : 6); gl.bindVertexArray(this.boxVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.boxBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(boxes), gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, boxes.length / 10); gl.bindVertexArray(null);
  }

  /** 맨 위 2D 화면: 숫자·맞은 자국·기술 이름·체력·뒤쪽 경고·보스 방향 */
  top2d(world, dt, top) {
    const c = this.over.getContext('2d'); const { w, h, dpr, art, camera: cam } = this; const p = world.me; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.textAlign = 'center'; c.lineJoin = 'round';
    const at = (x, y, up = 0) => { const q = cam.project(x, y, up); return q && { x: (q.x * 0.5 + 0.5) * w, y: (0.5 - q.y * 0.5) * h, k: (cam.f[1] * h * 0.5) / q.w }; }; const text = (s, x, y, size, color, alpha = 1) => { c.globalAlpha = alpha; c.font = `800 ${size}px system-ui, sans-serif`; c.lineWidth = Math.max(2.6, size / 5); c.strokeStyle = 'rgba(16,8,30,.88)'; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y); c.globalAlpha = 1; };
    // 맞은 자국 (원래 게임의 그림을 자리마다 하나씩)
    const { hits } = art; hits.step(dt); const all = hits.list; const bits = hits.bits; hits.bits = []; for (const o of all) { const q = at(o.x, o.y, 14); if (!q) continue; const k = Math.min(top ? 1.35 : 0.85, q.k); c.setTransform(dpr * k, 0, 0, dpr * k, (q.x - o.x * k) * dpr, (q.y - o.y * k) * dpr); hits.list = [o]; hits.draw(c); } hits.list = []; hits.bits = bits; const mid = at(p.x, p.y, 14); if (top && mid) { c.setTransform(dpr * mid.k, 0, 0, dpr * mid.k, (mid.x - p.x * mid.k) * dpr, (mid.y - p.y * mid.k) * dpr); hits.draw(c); } hits.list = all; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const n of art.nums) { n.age += dt; const k = n.age / (n.life ?? 0.55); if (k >= 1) continue; const q = n.self ? { x: w / 2, y: h * 0.5 + n.y } : at(n.x, n.y, 24); if (!q) continue; const num = typeof n.n === 'number'; const size = num ? Math.min(20, 9 + Math.log10(n.n + 1) * 2.6) * Math.max(0.75, Math.min(1.3, q.k ?? 1)) : n.size ?? 13; text(n.n, q.x, q.y - 16 * k, size, n.color, (k > 0.6 ? (1 - k) / 0.4 : 1) * (num ? 0.8 : 1)); } art.nums = art.nums.filter((n) => n.age < (n.life ?? 0.55));
    const said = new Set(); for (const m of world.marks ?? []) { if (said.has(m.name)) continue; said.add(m.name); const { color, word = color } = BOSS_POWER[m.p]; const far = m.s === 1 || m.s === 2 ? Math.min(150, m.r * 0.6) : 0; const q = at(m.x + (far ? Math.cos(m.a) * far : 0), m.y + (far ? Math.sin(m.a) * far : -m.r * 0.6), 30); if (q) text(BOSS_MOVES[MOVES[m.name]], Math.max(60, Math.min(w - 60, q.x)), Math.max(180, Math.min(h - 150, q.y)), 17, `rgb(${word})`); }
    for (const o of world.players) { const q = !o.gone && !(o === p && cam.view === 'first') && at(o.x, o.y, top ? 0 : 50); if (!q) continue; const r = Math.max(0, Math.min(1, o.hp / o.maxHp)); const y = q.y + (top ? 22 : 0); this.bar(c, q.x, y, 34, r, o); } if (cam.view === 'first') this.bar(c, w / 2, h - 168, 150, Math.max(0, p.hp / p.maxHp), p);
    if (cam.turning) { // 안 보이는 쪽에서 다가오는 것: 화면 가장자리가 붉어진다
      const near = { l: 0, r: 0, b: 0 }; for (const e of world.enemies) { const d = Math.hypot(e.x - p.x, e.y - p.y) - e.r; if (d > 150) continue; const a = cam.bearing(e.x, e.y, p); const k = 1 - d / 150; if (Math.abs(a) > 2.3) near.b = Math.max(near.b, k); else if (Math.abs(a) > 0.55) near[a < 0 ? 'l' : 'r'] = Math.max(near[a < 0 ? 'l' : 'r'], k); }
      for (const [s, k] of Object.entries(near)) if (k > 0.05) { const g = s === 'l' ? c.createLinearGradient(0, 0, 60, 0) : s === 'r' ? c.createLinearGradient(w, 0, w - 60, 0) : c.createLinearGradient(0, h, 0, h - 90); g.addColorStop(0, `rgba(255,50,60,${k * 0.42})`); g.addColorStop(1, 'rgba(255,50,60,0)'); c.fillStyle = g; c.fillRect(0, s === 'b' ? h - 90 : 0, w, h); }
    }
    for (const e of world.enemies) if (e.boss) { const q = at(e.x, e.y, 20); if (q && q.x > 0 && q.x < w && q.y > 0 && q.y < h) continue; const a = cam.bearing(e.x, e.y, p); const k = Math.min((w / 2 - 34) / Math.abs(Math.sin(a) || 1e-3), (h / 2 - 150) / Math.abs(Math.cos(a) || 1e-3)); c.save(); c.translate(w / 2 + Math.sin(a) * k, h / 2 - Math.cos(a) * k); c.rotate(a); c.fillStyle = '#ff5a3c'; c.strokeStyle = '#160824'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -20); c.lineTo(15, 12); c.lineTo(0, 4); c.lineTo(-15, 12); c.closePath(); c.stroke(); c.fill(); c.restore(); }
    hits.drawLines(c, w, h, (f) => at(f.x, f.y, 10) ?? { x: w / 2, y: h }); if (art.shake) { c.fillStyle = `rgba(210,20,30,${art.shake})`; c.fillRect(0, 0, w, h); }
  }
  bar(c, x, y, w, r, o) { const chip = this.art.chip(o, r); const t = w > 60 ? 9 : 4; c.fillStyle = '#16080a'; c.fillRect(x - w / 2 - 1.5, y - 1.5, w + 3, t + 3); c.fillStyle = '#fff'; c.fillRect(x - w / 2, y, w * chip, t); c.fillStyle = r > 0.35 ? '#e2343f' : '#ff7b2e'; c.fillRect(x - w / 2, y, w * r, t); if (o.shield >= 1) { c.fillStyle = '#7ad8ff'; c.fillRect(x - w / 2, y - 4, w * Math.min(1, o.shield / o.maxHp), 2.5); } }
}
