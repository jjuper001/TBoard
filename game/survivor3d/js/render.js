// 판타지 서바이벌 3D 그리기. 규칙(World)은 원래 게임 그대로이고 여기서는 읽기만 한다
// ① 풍경(하늘·언덕·나무·연기)을 작은 화면에 그려 도트처럼 키우고 ② 그 위에 캐릭터(상자 입체)와 몬스터(그림)를 깊이를 맞춰 얹고 ③ 글자·숫자는 맨 위 2D 화면에
// 바닥에 깔리는 것(그림자·보스 공격 자리·필살기의 어둠·마법진·구름…)은 원래 게임의 그리기로 512점짜리 한 장에 그려 언덕에 입힌다
import { Renderer, ATLAS_URL } from '../../survivor/js/render.js?v=ae5fc6fb';
import { ATLAS } from '../../survivor/js/atlas.js?v=ae5fc6fb';
import { grow, isMine } from '../../survivor/js/codec.js?v=ae5fc6fb';
import { gemSize } from '../../survivor/js/game.js?v=ae5fc6fb';
import { threat } from '../../survivor/js/counter.js?v=ae5fc6fb';
import { canUse } from '../../survivor/js/skill.js?v=ae5fc6fb';
import { crowdPlan, weakShot, weakFx } from '../../survivor/js/crowd.js?v=ae5fc6fb';
import { HITS } from '../../survivor/js/hitfx.js?v=ae5fc6fb';
import { isMix, regionAt } from '../../survivor/js/terrain.js?v=ae5fc6fb';
import { Camera, VIEWS, height, setHills, figureDot } from './camera.js?v=ae5fc6fb';
import { SHADERS, RAMP, rampPixels, program, batch, sphere, grid } from './gl.js?v=ae5fc6fb';
import { Boxes, frame, chest } from './model.js?v=ae5fc6fb';
import { LOOK3D, Field, SIZE, mood, blend } from './region.js?v=ae5fc6fb';
import { gather } from './scenery.js?v=ae5fc6fb';
import { collect, FLYING } from './glow.js?v=ae5fc6fb';
import { overlay } from './hud3d.js?v=ae5fc6fb';
import { build, slab, swings, waddle, topTurn, PIVOT, STRIDE } from './figure.js?v=ae5fc6fb';
import { relief, nearest, facing, pose } from './beast.js?v=ae5fc6fb';
import { ARMS, forge, hold } from './arms.js?v=ae5fc6fb';
import { Effects, HIT_ART, styleOf } from './fx.js?v=ae5fc6fb';
import { FX_SIZES, FX_VERSION } from './fxsheet.js?v=ae5fc6fb';
import { sunset } from './sunset.js?v=ae5fc6fb';

const TAU = Math.PI * 2; const GROUND = 512; const SPAN = 1024; const WIPE = 1.3; const PARRY = 0.7; // 지역이 바뀌는 장면(초)
const FX_URLS = ['../img/fx.webp', '../img/fx2.webp'].map((u) => `${new URL(u, import.meta.url).href.split('?')[0]}?v=${FX_VERSION}`);
const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const SOLID = new Set(['boom', 'bolt', 'kill', 'dark', 'blink', 'slash', 'beam', 'puff']); // 바닥이 아니라 세워서 그리는 것 (고리와 필살기는 바닥에도 자리를 보여 준다)
const FLY = new Set(['bat', 'firebat', 'ghost', 'eye', 'flyskull', 'wraith']); 
const TILT = 0.95; // 위에서 볼 때 캐릭터를 눕히는 각도
const lay = (f) => { const s = Math.sin(TILT); const c = Math.cos(TILT); for (const n of ['x', 'y', 'z']) f[n] = [f[n][0], f[n][1] * c + f[n][2] * s, f[n][2] * c - f[n][1] * s]; return f; };

/** 기술을 고르는 동안 안 맞는가 (혼자 하기는 세상이 멈춘다). 겨루기는 고르는 동안에도 맞으므로 아니다 */
export const picking = (world, o) => o.choosing || (o.phase ?? 'play') !== 'play' || (o === world.me && !!world.busy); const chosen = (world, o) => !world.pvp && !o.down && picking(world, o);
export class Renderer3D {
  constructor(canvas, over, view) { this.canvas = canvas; this.over = over; this.camera = new Camera(view); this.art = new Renderer(make(GROUND, GROUND)); this.flat = make(GROUND, GROUND); this.effects = new Effects(); this.field = new Field(); this.time = 0; this.reset(); } // flat = 바닥에 깔리는 한 장(비치는 곳이 있어야 해서 따로 둔다)

  async load() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('no-webgl2');
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); this.canvas.addEventListener('webglcontextrestored', () => { this.build(); this.lost = false; });
    await this.art.load(); const img = this.art.img; const lit = sunset(img, ATLAS); this.art.img = lit; this.art.shown = 'forest';
    // 그림 한 장: 원래 그림 + 보석
    this.sheet = make(img.width, img.height + 32); const g = this.sheet.getContext('2d'); g.drawImage(lit, 0, 0); this.where = { ...ATLAS }; this.art.gem.forEach((im, i) => { g.drawImage(im, i * 32, img.height); this.where[`gem${i}`] = [i * 32, img.height, im.width, im.height]; });
    this.pixels = make(img.width, img.height).getContext('2d', { willReadFrequently: true }); this.pixels.drawImage(img, 0, 0); this.build();
    this.fxArt = []; FX_URLS.reduce((before, url, i) => before.then(async () => { const im = new Image(); im.src = url; await im.decode(); this.fxArt[i] = im; this.fxTex[i] = this.texture(im); }), Promise.resolve()).catch(() => {}); // 이펙트 그림은 게임을 막지 않고 뒤에서 차례로 받는다
  }
  build() {
    const { gl } = this; this.figures = {}; this.beasts = {}; this.herd = []; this.p = Object.fromEntries(Object.entries(SHADERS).map(([k, s]) => [k, program(gl, s)])); this.empty = gl.createVertexArray();
    this.land = batch(gl, grid()); this.blobs = batch(gl, { ...sphere(), inst: 2 }); this.trees = batch(gl, { ...sphere(), inst: 2 }); this.quads = batch(gl, { base: new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), dim: 2, inst: 3 }); this.thin = batch(gl, { base: new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), dim: 2, inst: 3 }); this.shine = batch(gl, { base: new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), dim: 2, inst: 4 });
    const boxes = () => { const o = { vao: gl.createVertexArray(), buf: gl.createBuffer(), count: 0 }; gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, o.buf); for (const [i, n, at] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, at); } gl.bindVertexArray(null); return o; }; this.moving = boxes(); this.fixed = boxes(); // moving = 보물 상자, fixed = 장벽·나무 상자·촛대
    const tex = this.texture = (src, w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); if (src instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, src); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); this.near(); return t; };
    this.atlas = tex(this.sheet); const r = rampPixels(); this.ramps = tex(r.d, r.w, r.h); this.groundTex = tex(this.flat); this.fxTex = (this.fxArt ?? []).map((im) => tex(im)); this.fieldTex = tex(this.field.data, SIZE, SIZE); this.blank = tex(new Uint8Array(4), 1, 1); this.low = null; this.key = ''; if (this.w) this.resize(this.w, this.h);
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
    const { w: a, h: b } = this.camera.span; return { w: Math.max(a, 600), h: Math.max(b, 760) }; // 돌아보면 옆으로도 멀리 보이므로 넉넉히
  }
  reset() { this.art.reset(); this.art.shown = 'forest'; this.art.img ??= null; this.seen = new Map(); this.trails = new Map(); this.next = new Map(); this.effects?.clear(); this.swing = 0; this.parry = new Map(); this.turns = new Map(); this.key = ''; this.camera.cur = null; this.shown = null; this.wipe = 0; this.mood = null; this.bossId = null; }
  /** me = 화면의 주인공 번호 */
  take(events, me = 0) {
    const { art, effects } = this; const ult = art.fx.some((f) => f.type === 'ult'); const old = new Set(art.hits.list); art.take(events, me); if (art.propArt) art.propArt.bits = []; const { plan } = art; const o = { me, players: this.masked ?? [], right: this.camera.right, boss: this.boss ? styleOf(this.boss.kind) : null, evolved: new Set((this.weapons ?? []).filter((w) => w.evolved).map((w) => w.id)) };
    for (const e of events) { if (!isMine(e, me)) continue; if ((e.type === 'slash' || e.type === 'dmg') && this.swing <= 0) this.swing = 0.32; if (e.type === 'dmg' || (ult && e.type === 'kill' && e.scale <= 2)) continue; const weak = plan && ['slash', 'boom', 'bolt', 'wave', 'beam'].includes(e.type) && weakFx(plan, e); if (weak && !plan.dim) continue; effects.take(e, { ...o, see: weak ? plan.dim : 1 }); if (e.type === 'counter') { this.parry.set(e.pl, { t: 0, cls: e.cls, a: Math.atan2(e.dx, -e.dy) }) } }
    for (const h of art.hits.list) if (!old.has(h)) { const [name, size, more, moreSize] = HIT_ART[Math.max(0, HITS.findIndex(([, c, d]) => c === h.color && d === h.second))]; const other = more && Math.random() < 0.3; effects.play(other ? more : name, h.x, h.y, { up: other && (more === 'claw' || more === 'cross') ? 2 : 15, scale: (other ? moreSize : size) * Math.min(1.7, h.size / 24), flip: h.a > 1.5 }); } // 맞은 자리
  }
  /** 지금 서 있는 지역 (겨루기) */
  region(world) { return regionAt(world.map, world.me.x, world.me.y); }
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
    const out = []; this.solid = gather(world, this.field, cx * 160, cy * 160, (x, h, y, r, ramp, seed, flat) => out.push(x, h, y, r, RAMP[ramp], seed, 0, flat)); this.trees.put(out); this.loadParts(this.solid.parts);
  }
  loadParts(parts) { let n = 0; for (const q of parts) n += q.length; const all = new Float32Array(n); n = 0; for (const q of parts) { all.set(q, n); n += q.length; } this.load3(this.fixed, all, this.gl.STATIC_DRAW); }
  load3(o, list, how) { const { gl } = this; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, o.buf); gl.bufferData(gl.ARRAY_BUFFER, list instanceof Float32Array ? list : new Float32Array(list), how); o.count = list.length / 10; }
  /** 지역: 바뀌면 하얗게 덮였다가 새 지역이 나타난다. 겨루기는 걷는 동안 하늘과 공기가 서서히 바뀐다 */
  place(world, dt) {
    const mix = isMix(world.map); if (this.shown === null) this.shown = world.map; else if (this.shown !== world.map && !this.wipe) this.wipe = WIPE;
    if (this.wipe) { this.wipe = Math.max(0, this.wipe - dt); if (this.wipe < WIPE * 0.55 && this.shown !== world.map) { this.shown = world.map; this.mood = null; this.effects.list = this.effects.list.filter((o) => o.follow !== undefined || o.name === 'firework'); } }
    const here = this.here = mix ? this.region(world) : this.shown; this.art.shown = here; setHills(mix ? 1 : LOOK3D[here].hills); this.hills = mix ? 1 : LOOK3D[here].hills; const want = (this.moods ??= {})[`${here}${mix}`] ??= mood(here, !mix && !!LOOK3D[here].indoor); this.mood = this.mood && this.mood !== want ? blend(this.mood, want, 1 - Math.exp(-dt * 2.2)) : want;
    const { me: p } = world; if (this.field.move(this.shown, p.x, p.y)) { const { gl } = this; gl.bindTexture(gl.TEXTURE_2D, this.fieldTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, this.field.data); }
  }

  /** 바닥에 깔리는 한 장 (원래 게임의 그리기를 그대로 빌린다) */
  ground(world, dt, seen) {
    const a = this.art; const { me: p } = world; const left = this.left = Math.round(p.x / 2) * 2 - SPAN / 2; const top = this.top = Math.round(p.y / 2) * 2 - SPAN / 2; const c = this.flat.getContext('2d'); const k = GROUND / SPAN; a.c = c; a.w = a.h = GROUND; a.zoom = k; a.dpr = 1; a.time = this.time; a.box = { left, top, vw: SPAN, vh: SPAN };
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, GROUND, GROUND); c.setTransform(k, 0, 0, k, -left * k, -top * k); c.imageSmoothingEnabled = false;
    c.fillStyle = 'rgba(44,32,82,.42)'; const shade = (x, y, w, h) => { c.beginPath(); c.ellipse(x, y, w, h, 0, 0, TAU); c.fill(); };
    for (const s of this.solid.shade) if (Math.abs(s[0] - p.x) < 540 && Math.abs(s[1] - p.y) < 540) shade(...s);
    for (const e of world.enemies) shade(e.x + 5, e.y + 5, e.r * (e.boss ? 1.25 : 1.1), e.r * 0.8); for (const o of seen) shade(o.x + 5, o.y + 5, 12, 9); for (const it of world.items) shade(it.x + 3, it.y + 3, 12, 9);
    a.fx = a.fx.filter((f) => f.age < f.life); for (const f of a.fx) f.age += dt; const plan = a.plan = crowdPlan(a.weapons = this.weapons, world.players.length, !!world.pvp); const all = a.fx; const flat = all.filter((f) => !SOLID.has(f.type) && f.type !== 'pick' && f.type !== 'ring');
    for (const f of all) if (f.type === 'ult' && f.cls === 'rogue' && !f.path) { const o = world.players[f.pl] ?? p; f.path = world.enemies.slice(0, 14).map((e) => ({ x: e.x - o.x, y: e.y - o.y })); if (f.path.length < 2) f.path = [{ x: 60, y: 0 }, { x: -60, y: 20 }]; }
    const bare = Object.create(world, { players: { value: world.players.map((o) => (o.aura ? { ...o, aura: null } : o)) } }); // 방패는 바닥에 찍지 않고 people에서 띄운다. 바닥에는 옅은 빛만
    for (const o of seen) if (o.aura && !o.down) { const col = o.aura.evolved ? '255,190,70' : '255,240,150'; const r = o.aura.radius; const g = c.createRadialGradient(o.x, o.y, r * 0.3, o.x, o.y, r); g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(1, `rgba(${col},.26)`); c.fillStyle = g; c.beginPath(); c.arc(o.x, o.y, r, 0, TAU); c.fill(); c.strokeStyle = `rgba(${col},.6)`; c.lineWidth = 2.5; c.stroke(); }
    a.fx = flat; for (const faint of plan.load && plan.dim ? [true, false] : [false]) a.soften(world, left, top, () => { a.drawGround(bare, faint); a.drawFx(world, true, faint); a.drawFx(world, false, faint); }, plan.see * (faint ? plan.dim : 1), 0.8);
    if (flat.some((f) => f.type === 'ult')) a.soften(world, left, top, () => a.drawFx(world, false, false, true)); a.fx = all;
    if (world.mission) a.drawMission(world.mission); if (world.zone) a.drawCloud(world.zone, left, top, SPAN, SPAN); if (world.wall) a.drawWall(world.wall); if (world.marks?.length) a.drawMarks(world.marks);
    for (const o of seen) { c.strokeStyle = world.coop || world.pvp ? o.color ?? '#fff' : 'rgba(255,240,170,.9)'; c.lineWidth = o === p ? 3.4 : 2.4; c.beginPath(); c.arc(o.x, o.y, 17, 0, TAU); c.stroke(); if (o === p && this.edge) { c.strokeStyle = Math.floor(this.time * 16) % 2 ? '#ffffff' : '#ffd23c'; c.lineWidth = 6; c.beginPath(); c.arc(o.x, o.y, 23, 0, TAU); c.stroke(); } } // 발밑의 밝은 고리 (같이 하기는 사람마다 자기 색)
    for (const o of world.enemies) if (o.elite) { c.fillStyle = 'rgba(255,205,70,.5)'; c.beginPath(); c.arc(o.x, o.y, 17 * o.scale, 0, TAU); c.fill(); }
  }

  draw(world, dt, fxDt = dt, stick = { x: 0, y: 0 }) {
    this.time += dt; if (dt) this.lag = (this.lag ?? 0) * 0.96 + dt * 0.04; this.art.busy = this.lag > 0.03; const { gl, camera: cam, art } = this; if (!gl || this.lost || !this.low) return; const p = world.me; const top = cam.view === 'top'; this.place(world, fxDt || dt); const land = this.shown === world.map ? world : Object.create(world, { map: { value: this.shown } }); const seen = world.players.filter((o) => !o.gone && (o === p || !(world.pvp && (o.down || world.hides(o))))); this.masked = world.players.map((o) => (seen.includes(o) ? o : null)); // 겨루기에서 안 보이는 상대는 자리가 새지 않게
    const boss = world.enemies.find((e) => e.boss) ?? null; if (boss) { if (this.bossId !== boss.id && dt) { this.bossId = boss.id; this.effects.arrive(boss); } this.boss = boss; }
    cam.step(Math.max(dt, fxDt), p, stick, this.w / this.h); this.swing = Math.max(0, this.swing - dt); for (const [i, o] of this.parry) if ((o.t += dt) > PARRY) this.parry.delete(i); this.edge = !!world.countering && !p.down && canUse(p) && threat(world, p); art.shake = Math.max(0, art.shake - fxDt);
    this.scenery(land, p); this.ground(land, fxDt, seen); const ball = []; const pic = []; const near = new Boxes(); const cp = Math.cos(cam.cur.pitch); const first = cam.view === 'first'; const time = this.time;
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
    for (const o of this.solid.art) put(o.name, o.x, o.y, 4 + 15 * o.size * cp, o.size);
    // 날아가는 무기: 화면에서 가는 쪽으로 돌려 그린다
    const plan = art.plan;
    for (const b of world.shots) {
      if (plan.load && weakShot(plan, b) && !plan.dim) continue; if (b.sprite.startsWith('mine')) { lobe(b.x, b.y, 3, 5 * b.scale, 'fire', b.id, 0, 0.5); continue; }
      if (b.sprite.startsWith('book') || ARMS[b.sprite] || (FLYING[b.sprite] && this.fxTex[1])) continue; // people·glow에서 그린다
      const q = b.rot; const rot = top ? -q : Math.atan2(Math.cos(q) * cam.dir[0] + Math.sin(q) * cam.dir[2], Math.cos(q) * cam.right[0] + Math.sin(q) * cam.right[2]); put(b.sprite, b.x, b.y, 15, b.scale * grow(b), { rot, alpha: plan.load && weakShot(plan, b) ? plan.dim : 1 });
    }
    for (const b of world.bullets) { lobe(b.x, b.y, 15, 8 + Math.sin(time * 14), 'foe', 1); lobe(b.x, b.y, 15, 11, 'dark', 2, 0.6); }
    this.shine.put(collect(this, world, plan, seen, fxDt)); this.marks(world, lobe);
    // 사람
    const people = []; for (const o of seen) {
      const t = this.turns.get(o.index) ?? { yaw: 0, amp: 0 }; this.turns.set(o.index, t); const parry = this.parry.get(o.index); let want = parry ? parry.a : Math.atan2(o.dx, -o.dy); if (top) { const v = topTurn(want, t.up); t.up = v.up; want = v.yaw; } t.yaw += Math.atan2(Math.sin(want - t.yaw), Math.cos(want - t.yaw)) * Math.min(1, dt * 14); t.amp += ((o.moving ? 1 : 0) - t.amp) * Math.min(1, dt * 12); if (o === p && first) continue;
      const high = o.act?.kind === 'jump' ? Math.sin(Math.min(1, o.act.t / o.act.dur) * Math.PI) * 46 : 0; const walk = (o.walked / STRIDE) * TAU; const step = waddle(walk, t.amp); const f = frame([o.x, height(o.x, o.y) + high + step.up, o.y], t.yaw, 1.08); { const [x, y] = [f.x, f.y]; const c = Math.cos(step.roll); const s = Math.sin(step.roll); f.x = x.map((v, i) => v * c + y[i] * s); f.y = y.map((v, i) => v * c - x[i] * s); }
      if (top) { lay(f); f.o[2] += 12; } // 위에서 볼 때는 온몸이 보이게 눕힌다
      const roll = high ? (o.act.t / o.act.dur) * TAU : o.down ? -Math.PI / 2 : 0; if (roll) { const [y, z] = [f.y, f.z]; const mid = f.o.map((v, i) => v + y[i] * 16); f.y = y.map((v, i) => v * Math.cos(roll) + z[i] * Math.sin(roll)); f.z = z.map((v, i) => v * Math.cos(roll) - y[i] * Math.sin(roll)); f.o = mid.map((v, i) => v - f.y[i] * 16 - (o.down && i === 1 ? 12 : 0)); }
      const blink = (o.hurt > 0 || o.flash > 0) && Math.floor(time * 18) % 2 === 0; people.push({ id: o.hero, f, s: swings(o.hero, { walk, amp: t.amp, hit: parry ? (parry.cls === 'rogue' ? Math.abs(Math.sin((parry.t / PARRY) * TAU)) : 0.75) : o === p ? Math.sin((this.swing / 0.32) * Math.PI) : 0, time }), white: blink ? 1 : 0, only: -1, glow: chosen(world, o) });
      // 반격 (사용자가 고른 모습 2026-12-28 "이버전이 좋은거 같아"): 전사는 방패를 들고 도적은 단검을 휘두른다. 마법사의 장벽은 glow.js. 주인공만 한 크기로 두고 더 키우지 않는다
      if (parry?.cls === 'warrior') { const k = Math.min(1, parry.t / 0.12) * Math.min(1, (PARRY - parry.t) / 0.15); const d = 15 + 5 * k; const x = o.x + Math.sin(parry.a) * d; const y = o.y - Math.cos(parry.a) * d; people.push({ id: 'aura', f: (top ? lay : (v) => v)(frame([x, height(x, y) + 17, y], top ? t.yaw : parry.a, 1.25 * k + 0.05)), s: [0, 0, 0, 0, 0, 0, 0], white: parry.t < 0.1 ? 1 : 0, only: -1 }); }
      if (parry?.cls === 'rogue') { const k = Math.min(1, parry.t / 0.32); const a = parry.a - Math.PI / 2 + 1.5 - 3 * k * (2 - k); const d = 15; people.push({ id: `@${ARMS.s_knife[0]}`, f: hold([o.x + Math.cos(a) * d, height(o.x, o.y) + 17, o.y + Math.sin(a) * d], cam, 'fly', a, 2.1), s: [0, 0, 0, 0, 0, 0, 0], white: parry.t < 0.08 ? 1 : 0, only: -1 }); }
    }
    // 몸 둘레를 떠서 도는 방패와 책
    const float = (id, x, y, o, scale, k) => people.push({ id, f: (top ? lay : (f) => f)(frame([x, height(x, y) + 19 + Math.sin(time * 3 + k * 2) * 2.5, y], top ? Math.PI - Math.max(-0.7, Math.min(0.7, (x - o.x) / 90)) : Math.atan2(x - o.x, -(y - o.y)), scale)), s: [0, 0, 0, 0, 0, 0, 0], white: 0, only: -1 });
    for (const o of seen) if (o.aura && !o.down) for (let i = 0; i < 3; i++) { const t = time * 1.6 + (i / 3) * TAU; const r = o.aura.radius * 0.86; float(o.aura.evolved ? 'aura2' : 'aura', o.x + Math.cos(t) * r, o.y + Math.sin(t) * r, o, o.aura.evolved ? 0.8 : 0.68, i); }
    let flying = 0; for (const b of world.shots) { const arm = ARMS[b.sprite]; if (!arm || Math.hypot(b.x - p.x, b.y - p.y) > 700 || flying > 70) continue; const weak = plan.load && weakShot(plan, b); if (weak && !plan.dim) continue; const w = first ? cam.project(b.x, b.y, 15)?.w ?? 0 : 99; if (w < 48) continue; flying++; const [name, way, size] = arm; const close = Math.min(1, Math.max(0.35, Math.hypot(b.x - p.x, b.y - p.y) / (way === 'fly' ? 30 : 75))); // 막 던진 것은 작게: 나와 눈앞을 가리지 않게
      people.push({ id: `@${name}`, f: hold([b.x, height(b.x, b.y) + 15, b.y], cam, way, b.rot, b.scale * grow(b) * size * close * (weak ? 0.7 : 1)), s: [0, 0, 0, 0, 0, 0, 0], white: 0, only: -1 }); } // 날아가는 무기
    for (const b of world.shots) if (b.sprite.startsWith('book')) { const o = b.o ?? p; float(b.sprite, b.x, b.y, o, b.scale * grow(b) * 0.85, b.id); }
    if (first && !p.down) { const [x, y, z] = [cam.right, cam.upv, cam.dir]; const bob = Math.sin((p.walked / STRIDE) * TAU * 2) * 0.6; const hit = Math.sin((this.swing / 0.32) * Math.PI); const [hx, hy] = this.figure(p.hero).hand; const lean = 0.2; const X = x.map((v, i) => v * Math.cos(lean) + y[i] * Math.sin(lean)); const Y = y.map((v, i) => v * Math.cos(lean) - x[i] * Math.sin(lean)); const o = cam.eye.map((v, i) => v + x[i] * (Math.min(13, 17 / cam.f[0]) - hit * 6) + y[i] * (-9.5 + bob + hit * 3) + z[i] * 32 - X[i] * hx - Y[i] * hy); people.push({ id: p.hero, f: { o, x: X, y: Y, z }, s: [0, -0.12 + hit * 0.7, 0, 0, 0, 0, 0], pivot: hy, white: 0, only: 1 }); }
    this.people = people;
    this.blobs.put(ball); const whole = []; const thin = []; for (let i = 0; i < pic.length; i += 12) (pic[i + 11] > 0.98 ? whole : thin).push(...pic.slice(i, i + 12)); this.quads.put(whole); this.thin.put(thin); this.paint(near.list, top, p); overlay(this, world, seen, fxDt, top);
  }

  /** 한 번에 쓰러지는 자리의 구름 */
  marks(world, lobe) {
    for (const m of world.marks ?? []) if (m.p === 3 && m.s === 0) for (let i = 0; i < 6; i++) { const a = i * 2.4 + this.time * 0.3; const d = m.r * Math.sqrt((i + 0.5) / 6); lobe(m.x + Math.cos(a) * d, m.y + Math.sin(a) * d, 5, 17, 'dark', i, 0.5, 0.5); } // 맞으면 쓰러지는 자리의 검은 구름
  }

  paint(boxes, top, p) {
    const { gl, low, camera: cam, mood: air } = this; const Z = [(2600 + 3) / (2600 - 3), (-2 * 2600 * 3) / (2600 - 3)]; const use = ({ p: q, u }) => { gl.useProgram(q); if (u.M) gl.uniformMatrix4fv(u.M, false, cam.m); if (u.E) gl.uniform3fv(u.E, cam.eye); if (u.T) gl.uniform1f(u.T, this.time); if (u.HL) gl.uniform1f(u.HL, this.hills); if (u.HZ) gl.uniform4fv(u.HZ, air.haze); if (u.HF) gl.uniform2fv(u.HF, this.camera.view === 'top' ? [1e5, 2e5] : air.fog); return u; }; const tex = (i, t, at) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(at, i); };
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.groundTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.flat);
    gl.bindFramebuffer(gl.FRAMEBUFFER, low.fb); gl.viewport(0, 0, low.W, low.H); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    let u = use(this.p.sky); gl.uniform3fv(u.R, cam.right); gl.uniform3fv(u.U, cam.upv); gl.uniform3fv(u.D, cam.dir); gl.uniform2fv(u.F, cam.f); gl.uniform2fv(u.SU, air.sun); gl.uniform3fv(u['K[0]'], air.sky); gl.uniform3fv(u['A[0]'], air.air); gl.uniform3fv(u['B[0]'], air.wall); gl.uniform1i(u.I, air.inside); gl.bindVertexArray(this.empty); if (top) { gl.clearColor(...air.haze.slice(0, 3), 1); gl.clear(gl.COLOR_BUFFER_BIT); } else gl.drawArrays(gl.TRIANGLES, 0, 3);
    u = use(this.p.land); gl.uniform2f(u.C, p.x, p.y); gl.uniform2f(u.O, this.left, this.top); tex(0, this.groundTex, u.G); tex(1, this.fieldTex, u.W); this.land.draw();
    u = use(this.p.blob); tex(0, this.ramps, u.P); const me = cam.project(p.x, p.y, 16); const behind = cam.view === 'back' && me; gl.uniform4f(u.H, me ? (me.x * 0.5 + 0.5) * low.W : 0, me ? (me.y * 0.5 + 0.5) * low.H : 0, behind ? low.H * 0.15 : 0, me ? me.w - 6 : 0); this.trees.draw(); const hide = [me ? (me.x * 0.5 + 0.5) * low.W : 0, me ? (me.y * 0.5 + 0.5) * low.H : 0, behind ? low.H * 0.15 : 0, me ? me.w - 6 : 0];
    if (this.fixed.count) { u = use(this.p.box); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, 0); gl.uniform1f(u.FA, 1); gl.uniform4f(u.H, ...hide); gl.bindVertexArray(this.fixed.vao); gl.drawArrays(gl.TRIANGLES, 0, this.fixed.count); } u = use(this.p.blob); tex(0, this.ramps, u.P); // 장벽과 상자
    if (behind) gl.uniform4f(u.H, (me.x * 0.5 + 0.5) * low.W, (me.y * 0.5 + 0.5) * low.H, low.H * 0.12, me.w + 60); this.blobs.draw(); // 터지는 연기도 나를 가리지 않게
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); gl.depthFunc(gl.ALWAYS); u = use(this.p.copy); tex(0, low.color, u.A); tex(1, low.depth, u.B); gl.uniform1f(u.S, this.dot); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LEQUAL);
    const bias = top ? 70 : 8; u = use(this.p.sprite); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, bias); gl.uniform3fv(u.R, cam.right); gl.uniform3fv(u.U, cam.upv); gl.uniform2f(u.S, this.sheet.width, this.sheet.height); tex(0, this.atlas, u.A); this.quads.draw();
    if (this.herd.length) { u = use(this.p.figure); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, bias); gl.uniform3fv(u.D, cam.dir); gl.uniform1f(u.P, 1); gl.uniform1i(u.K, -1); gl.uniform2fv(u['S[0]'], new Float32Array(14)); for (const { body, f: { o, x, y, z }, white } of this.herd) { gl.uniformMatrix4fv(u.F, false, [...x, 0, ...y, 0, ...z, 0, ...o, 1]); gl.uniform1f(u.W, white); gl.bindVertexArray(body.vao); gl.drawArrays(gl.TRIANGLES, 0, body.count); } } // 보스와 가까운 몬스터
    u = use(this.p.box); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, top ? 150 : 6); gl.uniform1f(u.FA, 0); this.load3(this.moving, boxes, gl.DYNAMIC_DRAW); gl.bindVertexArray(this.moving.vao); gl.drawArrays(gl.TRIANGLES, 0, this.moving.count);
    if (this.thin.size) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); u = use(this.p.sprite); tex(0, this.atlas, u.A); this.thin.draw(); gl.depthMask(true); gl.disable(gl.BLEND); } // 나를 가려 비쳐 보여야 하는 것과 막 나타난 것
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sharp.fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    u = use(this.p.figure); gl.uniform1f(u.P, 0); gl.uniform1f(u.L, 1); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, top ? 150 : cam.view === 'back' ? 34 : 6); gl.uniform3fv(u.D, cam.dir); for (const { id, f: { o, x, y, z }, s, pivot, white, only, glow } of this.people) { const g = this.figure(id); gl.uniformMatrix4fv(u.F, false, [...x, 0, ...y, 0, ...z, 0, ...o, 1]); gl.uniform2fv(u['S[0]'], s.flatMap((a, i) => [a, pivot ?? PIVOT[i]])); gl.uniform1f(u.W, white); gl.uniform1f(u.G, glow ? 1 : 0); gl.uniform1i(u.K, only); gl.bindVertexArray(g.vao); gl.drawArrays(gl.TRIANGLES, 0, g.count); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); u = use(this.p.pixel); tex(0, this.sharp.color, u.A); tex(1, this.sharp.depth, u.B); gl.uniform1f(u.D, figureDot(cam.view, top ? cam.topFar(this.w / this.h, VIEWS.top.fov) : VIEWS.back.far, this.h)); gl.uniform1f(u.T, this.time); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE0); // 도트 칸으로 모아 화면에
    if (this.fxTex[0]) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); u = use(this.p.fx); gl.uniform2fv(u.Z, Z); gl.uniform1f(u.V, top ? 170 : 42); gl.uniform3fv(u.R, cam.right); gl.uniform3fv(u.U, cam.upv); gl.uniform2fv(u.S, FX_SIZES[0]); gl.uniform2fv(u.S2, FX_SIZES[1]); tex(0, this.fxTex[0], u.A); tex(1, this.fxTex[1] ?? this.blank, u.B); this.shine.draw(); gl.depthMask(true); gl.disable(gl.BLEND); } gl.bindVertexArray(null);
  }

  /** 다 썼을 때: 그래픽 기억을 돌려준다 (같이 하기는 판마다 새로 만든다) */
  dispose() { this.lost = true; this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); this.gl = null; }
  bar(c, x, y, w, r, o) { const chip = this.art.chip(o, r); const t = w > 60 ? 9 : 4; c.fillStyle = '#16080a'; c.fillRect(x - w / 2 - 1.5, y - 1.5, w + 3, t + 3); c.fillStyle = '#fff'; c.fillRect(x - w / 2, y, w * chip, t); c.fillStyle = r > 0.35 ? '#e2343f' : '#ff7b2e'; c.fillRect(x - w / 2, y, w * r, t); if (o.shield >= 1) { c.fillStyle = '#7ad8ff'; c.fillRect(x - w / 2, y - 4, w * Math.min(1, o.shield / o.maxHp), 2.5); } }
}
