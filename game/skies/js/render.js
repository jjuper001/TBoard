// 노을 비행단 그리기: 작은 화면에 땅·바다·비행기·폭발을 모두 그린 뒤 크게 늘려 도트처럼 보이게 한다. 규칙(sim.js)은 읽기만 한다
import { SHADERS, RAMP, program, batch, sphere } from './gl.js?v=85c81603';
import { MODELS } from './models.js?v=85c81603';
import { Camera, basis } from './camera.js?v=85c81603';
import { CANOPY, makeCanopy } from './land.js?v=85c81603';
import { ROLL } from './sim.js?v=85c81603';

const QUAD = { base: new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), dim: 2 };
const EDGE = '#1d1430';
export class Renderer {
  constructor(canvas, view) { this.canvas = canvas; this.camera = new Camera(view); this.time = 0; this.reset(); }
  reset() { this.puffs = []; this.rings = []; this.bits = []; this.wings = [[], []]; this.tails = new Map(); this.later = []; this.flash = 0; this.camera.yaw = null; this.camera.pitch = undefined; this.camera.from = null; this.camera.blend = 1; }
  load(land) {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('no-webgl2'); this.land = land;
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); this.canvas.addEventListener('webglcontextrestored', () => { this.build(); this.lost = false; }); this.build();
  }
  build() {
    const { gl, land } = this; this.p = Object.fromEntries(Object.entries(SHADERS).map(([k, s]) => [k, program(gl, s)])); this.empty = gl.createVertexArray(); this.low = null;
    const set = (min, mag) => { for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v); };
    this.landTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.landTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, land.size, land.size, 0, gl.RGBA, gl.FLOAT, land.data); set(gl.LINEAR, gl.LINEAR);
    this.leaf = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.leaf); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, CANOPY, CANOPY, 0, gl.RGBA, gl.UNSIGNED_BYTE, makeCanopy()); gl.generateMipmap(gl.TEXTURE_2D); set(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    this.models = Object.fromEntries(Object.entries(MODELS).map(([k, make]) => { const data = make(); const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12); } gl.bindVertexArray(null); return [k, { vao, count: data.length / 9 }]; }));
    this.blobs = batch(gl, { ...sphere(8, 5), inst: 2 }); this.lines = batch(gl, { ...QUAD, inst: 3 }); this.hoops = batch(gl, { ...QUAD, inst: 3 }); if (this.w) this.resize(this.w, this.h);
  }
  resize(w, h) {
    this.w = w; this.h = h; this.dot = Math.max(2, Math.round(Math.max(w, h) / 440)) + (this.coarse ?? 0); this.canvas.width = w; this.canvas.height = h; const { gl } = this; if (!gl) return; if (this.low) { gl.deleteFramebuffer(this.low.fb); gl.deleteTexture(this.low.color); gl.deleteRenderbuffer(this.low.depth); }
    const W = Math.ceil(w / this.dot); const H = Math.ceil(h / this.dot); const color = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, color); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); const depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth); this.low = { fb, color, depth, W, H };
  }

  // ───── 생긴 일 → 연기·불·고리 ─────
  puff(x, y, z, r, life, ramp, { v = [0, 0, 0], grow = 1.6, wait = 0, dim = 0 } = {}) { if (this.puffs.length < (this.coarse ? 220 : 420)) this.puffs.push({ x, y, z, r, life, age: -wait, ramp: RAMP[ramp], v, grow, dim, seed: Math.random() * 40 }); }
  ring(x, y, z, r, life, n, color, thick = 0.16, wait = 0) { if (this.rings.length < 26) this.rings.push({ x, y, z, r, life, age: -wait, n, color, thick }); }
  boom({ x, y, z, size = 1, water = false }) {
    const R = () => Math.random() * 2 - 1; const s = size; for (let i = 0; i < 9; i++) this.puff(x + R() * 9 * s, y + R() * 9 * s, z + R() * 9 * s, (7 + Math.random() * 9) * s, 0.55 + Math.random() * 0.4, 'fire', { v: [R() * 30 * s, R() * 30 * s + 6, R() * 30 * s] }); this.puff(x, y, z, 15 * s, 0.3, 'glow', { grow: 2 });
    for (let i = 0; i < 8; i++) this.puff(x + R() * 16 * s, y + R() * 12 * s, z + R() * 16 * s, (8 + Math.random() * 9) * s, 1.5 + Math.random() * 1.3, i % 3 ? 'dark' : 'smoke', { v: [R() * 14, 12 + R() * 9, R() * 14], wait: 0.12 + Math.random() * 0.25, grow: 1.9 }); for (let i = 0; i < 10 * s; i++) this.bits.push({ x, y, z, v: [R() * 130, R() * 90 + 50, R() * 130], age: 0, life: 0.9 + Math.random() * 0.6 });
    this.ring(x, y, z, 78 * s, 0.6, null, [1, 0.95, 0.84], 0.14); this.ring(x, y, z, 48 * s, 0.75, null, [1, 0.78, 0.46], 0.2, 0.1); if (water || y < 30) this.splash(x, z, 1.3 * s); const d = Math.hypot(x - this.eye[0], y - this.eye[1], z - this.eye[2]); this.camera.shake = Math.max(this.camera.shake, Math.min(1, (190 * s) / Math.max(60, d)) * 0.75);
  }
  splash(x, z, s) { const y = Math.max(0, this.land.ground(x, z)); if (this.land.water(x, z)) { for (let i = 0; i < 8; i++) this.puff(x + (Math.random() - 0.5) * 16 * s, y + 3, z + (Math.random() - 0.5) * 16 * s, (4 + Math.random() * 5) * s, 0.9 + Math.random() * 0.5, 'water', { v: [(Math.random() - 0.5) * 26, 34 + Math.random() * 50, (Math.random() - 0.5) * 26], grow: 1.3 }); this.ring(x, y + 1.5, z, 70 * s, 1.1, [0, 1, 0], [0.95, 1, 1], 0.1); } }
  take(events, sky) {
    const p = sky.p; for (const e of events) {
      if (e.type === 'boom') this.boom(e); else if (e.type === 'hit') { this.puff(e.x, e.y, e.z, 3.4, 0.18, 'glow'); }
      else if (e.type === 'scrape') { this.camera.shake = 0.8; if (e.water) this.splash(e.x, e.z, 0.8); else for (let i = 0; i < 6; i++) this.puff(e.x + Math.random() * 12 - 6, e.y, e.z + Math.random() * 12 - 6, 5, 0.8, 'dark', { v: [0, 20, 0] }); }
      else if (e.type === 'hurt') { this.flash = 1; this.camera.shake = Math.max(this.camera.shake, 0.45); } else if (e.type === 'kill' && e.kind === 'boss') for (let i = 0; i < 9; i++) this.later.push({ wait: 0.2 + i * 0.22, x: e.x + (Math.random() - 0.5) * 170, y: e.y + (Math.random() - 0.5) * 60 - i * 6, z: e.z + (Math.random() - 0.5) * 170, size: 1 + Math.random() }); else if (e.type === 'pick') { this.ring(p.x, p.y, p.z, 26, 0.5, null, e.kind === 'repair' ? [0.5, 1, 0.66] : [1, 0.8, 0.4], 0.2); }
    }
  }
  move(sky, dt) {
    const p = sky.p; for (const o of this.puffs) { o.age += dt; if (o.age < 0) continue; const k = Math.exp(-dt * 1.6); o.x += o.v[0] * dt; o.y += o.v[1] * dt; o.z += o.v[2] * dt; o.v = o.v.map((n) => n * k); } this.puffs = this.puffs.filter((o) => o.age < o.life); for (const o of this.rings) o.age += dt; this.rings = this.rings.filter((o) => o.age < o.life);
    for (const o of this.bits) { o.age += dt; o.v[1] -= 120 * dt; o.x += o.v[0] * dt; o.y += o.v[1] * dt; o.z += o.v[2] * dt; } this.bits = this.bits.filter((o) => o.age < o.life); for (const o of this.later) if ((o.wait -= dt) <= 0) this.boom(o); this.later = this.later.filter((o) => o.wait > 0); this.flash = Math.max(0, this.flash - dt * 3);
    // 날개 끝의 흰 줄
    const spin = p.roll > 0 ? (1 - p.roll / ROLL.time) * Math.PI * 2 * p.rollDir : 0; const me = this.me = basis(p.yaw, p.pitch, p.bank + spin); this.wings.forEach((w, i) => { const s = i ? 13 : -13; w.push([p.x + me.r[0] * s - me.f[0] * 3, p.y + me.r[1] * s - me.f[1] * 3, p.z + me.r[2] * s - me.f[2] * 3, Math.min(1, Math.abs(p.bank) * 0.9 + (p.boosting ? 0.6 : 0) + 0.12)]); if (w.length > 56) w.shift(); });
    // 미사일의 꼬리는 땅을 스치면 물보라가 인다
    const live = new Set(); for (const m of sky.missiles) { live.add(m.id); const t = this.tails.get(m.id) ?? { list: [], mine: m.mine, left: 0 }; t.left -= dt; if (t.left <= 0) { t.left = 0.03; t.list.push([m.x, m.y, m.z, 0]); this.tails.set(m.id, t); } } for (const [id, t] of this.tails) { for (const q of t.list) q[3] += dt; t.list = t.list.filter((q) => q[3] < 1.5); if (!t.list.length && !live.has(id)) this.tails.delete(id); }
    if (p.y < 26 && this.land.water(p.x, p.z) && !sky.over) { this.wake = (this.wake ?? 0) - dt; if (this.wake <= 0) { this.wake = 0.05; for (const s of [-7, 7]) this.puff(p.x + me.r[0] * s, 1, p.z + me.r[2] * s, 2.4, 0.7, 'water', { v: [0, 16, 0] }); } }
    if (p.hp < 35 && !p.gone) { this.smoke = (this.smoke ?? 0) - dt; if (this.smoke <= 0) { this.smoke = 0.07; this.puff(p.x - me.f[0] * 14, p.y - me.f[1] * 14, p.z - me.f[2] * 14, 2.6, 0.9, 'dark', { grow: 2.4 }); } } for (const f of sky.foes) if (f.hp < f.maxHp * 0.4 && Math.random() < dt * 14) this.puff(f.x, f.y, f.z, f.kind === 'boss' ? 14 : 4, 1.1, 'dark', { v: [0, 10, 0], grow: 2.2 });
  }

  draw(sky, dt) {
    const { gl } = this; if (!gl || this.lost || !this.low) return; this.time += dt; this.eye = this.camera.now?.e ?? [sky.p.x, sky.p.y, sky.p.z]; if (dt) { this.lag = (this.lag ?? 0.016) * 0.97 + dt * 0.03; if (this.lag > 0.036 && this.time > 3 && (this.coarse ?? 0) < 2 && !this.steady) { this.coarse = (this.coarse ?? 0) + 1; this.lag = 0.016; this.time = 0; this.resize(this.w, this.h); } }
    if (dt) this.move(sky, dt); const { low, camera: cam } = this; const p = sky.p; cam.step(dt, p, this.land, this.w / this.h); const c = cam.now; this.eye = c.e; const seat = cam.view === 'seat' && cam.blend > 0.75; const use = (k) => { const { p: q, u } = this.p[k]; gl.useProgram(q); if (u.M) gl.uniformMatrix4fv(u.M, false, cam.m); if (u.E) gl.uniform3fv(u.E, c.e); return u; };
    gl.bindFramebuffer(gl.FRAMEBUFFER, low.fb); gl.viewport(0, 0, low.W, low.H); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.ALWAYS); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    let u = use('world'); gl.uniform3fv(u.R, c.r); gl.uniform3fv(u.U, c.u); gl.uniform3fv(u.D, c.f); gl.uniform2fv(u.F, cam.lens); gl.uniform2fv(u.Z, cam.z); gl.uniform1f(u.T, this.time0 = (this.time0 ?? 0) + dt); [[this.landTex, u.L], [this.leaf, u.C]].forEach(([t, at], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(at, i); }); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LEQUAL);
    // 비행기·배·미사일. 어두운 테두리는 조금 키운 뒷면으로
    const things = []; const put = (name, o, b, scale = 1, white = 0) => things.push({ model: this.models[name], w: [...b.r.map((n) => n * scale), 0, ...b.u.map((n) => n * scale), 0, ...b.f.map((n) => -n * scale), 0, o.x, o.y, o.z, 1], white, far: Math.hypot(o.x - c.e[0], o.y - c.e[1], o.z - c.e[2]), size: name === 'boss' ? 100 : name === 'ship' ? 40 : 12 });
    if (!seat && !p.gone) put('me', p, this.me ?? basis(p.yaw, p.pitch, p.bank), 1, p.hurt > 0.25 ? 0.8 : 0); for (const f of sky.foes) put(f.kind, f.kind === 'ship' ? { ...f, y: f.y + Math.sin(this.time * 1.4 + f.id) * 1.2 - 4 } : f, basis(f.yaw, f.pitch, f.bank), cam.view === 'top' && f.kind !== 'boss' ? 1.25 : 1, f.flash > 0 ? (f.kind === 'boss' ? 0.22 : 0.75) : 0);
    for (const m of sky.missiles) { const yaw = Math.atan2(m.d[0], -m.d[2]); put('rocket', m, basis(yaw, Math.asin(Math.max(-1, Math.min(1, m.d[1]))), this.time * 5), 1.5); } for (const o of sky.items) put(o.kind, { ...o, y: o.y + Math.sin(this.time * 3 + o.id) * 2 }, basis(this.time * 1.6, 0, 0), 1.5);
    u = use('mesh'); for (const o of things) { gl.uniformMatrix4fv(u.W, false, o.w); gl.uniform1f(u.H, o.white); gl.bindVertexArray(o.model.vao); gl.drawArrays(gl.TRIANGLES, 0, o.model.count); }
    // 연기와 불 덩어리는 사라질 때 작아진다
    const list = []; for (const o of this.puffs) { if (o.age < 0) continue; const k = o.age / o.life; const r = o.r * (0.55 + (o.grow - 0.55) * Math.min(1, k * 1.7)) * (k > 0.5 ? 1 - (k - 0.5) / 0.5 : 1); const near = Math.hypot(o.x - c.e[0], o.y - c.e[1], o.z - c.e[2]); if (near < 24) continue; list.push(o.x, o.y, o.z, Math.min(r, near * 0.3), o.ramp, o.seed, o.ramp === RAMP.fire ? 0.6 - k * 2.6 : 0.2, 0); }
    for (const t of this.tails.values()) t.list.forEach((q, i) => { const k = q[3] / 1.5; const far = Math.hypot(q[0] - c.e[0], q[1] - c.e[1], q[2] - c.e[2]); if (far > 26 && (i % 2 || far < 900)) list.push(q[0], q[1], q[2], Math.min(far * 0.045, (t.mine ? 1.3 : 1.8) + (k < 0.6 ? k * 4 : (1 - k) * 6)), RAMP[t.mine ? 'smoke' : 'dark'], i * 3.1, 0.25, 0); });
    const flame = (o, b, size, side) => { for (let i = 0; i < 3; i++) list.push(o.x - b.f[0] * (12.4 + i * 1.9 * size) + b.r[0] * side, o.y - b.f[1] * (12.4 + i * 1.9 * size) + b.r[1] * side, o.z - b.f[2] * (12.4 + i * 1.9 * size) + b.r[2] * side, (1.0 - i * 0.26) * (0.85 + size * 0.28) * (0.9 + Math.random() * 0.2), RAMP.glow, i, 0.3 - i * 1.2, 0); }; if (!seat && !p.gone && this.me && !sky.over) for (const s of [-2.3, 2.3]) flame(p, this.me, p.boosting ? 2.1 : 1, s); for (const f of sky.foes) if (f.kind === 'fighter' || f.kind === 'ace') { const b = basis(f.yaw, f.pitch, f.bank); for (const s of [-2.3, 2.3]) flame(f, b, 0.9, s); }
    for (const s of sky.bullets) list.push(s.x, s.y, s.z, 2.4 * s.size, RAMP.glow, 1, 0.1, 0); this.blobs.put(list); use('blob'); this.blobs.draw();
    // 줄
    const line = []; if (!seat) for (const w of this.wings) for (let i = 1; i < w.length; i++) { const a = w[i - 1]; const b = w[i]; const k = (i / w.length) * b[3]; if (k > 0.1) line.push(a[0], a[1], a[2], 0.22 * k, b[0], b[1], b[2], 0.22 * k, 1, 0.98, 0.94, 1); } for (const s of sky.shots) line.push(s.x, s.y, s.z, 0.45, s.x - s.v[0] * 0.022, s.y - s.v[1] * 0.022, s.z - s.v[2] * 0.022, 0.45, 1, 0.9, 0.5, 1); for (const s of sky.bullets) line.push(s.x, s.y, s.z, 0.9 * s.size, s.x - s.v[0] * 0.05, s.y - s.v[1] * 0.05, s.z - s.v[2] * 0.05, 0.3, 1, 0.36, 0.3, 1); for (const o of this.bits) line.push(o.x, o.y, o.z, 0.7, o.x - o.v[0] * 0.03, o.y - o.v[1] * 0.03, o.z - o.v[2] * 0.03, 0.2, 1, 0.72, 0.36, 1);
    if (sky.p.shooting && Math.random() < 0.6 && !seat && this.me) { const b = this.me; line.push(p.x + b.f[0] * 13, p.y + b.f[1] * 13, p.z + b.f[2] * 13, 1.1, p.x + b.f[0] * 18, p.y + b.f[1] * 18, p.z + b.f[2] * 18, 0.4, 1, 0.94, 0.66, 1); } this.lines.put(line); u = use('line'); gl.uniform2f(u.S, low.W, low.H); this.lines.draw();
    const hoop = []; for (const o of this.rings) { if (o.age < 0) continue; const k = o.age / o.life; const n = o.n ?? c.f; const r = o.r * (1 - (1 - k) ** 2.4); hoop.push(o.x, o.y, o.z, r, n[0], n[1], n[2], o.thick * (1 - k) + 0.02, ...o.color, Math.min(1, (1 - k) * 1.8)); } if (hoop.length) { this.hoops.put(hoop); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); use('ring'); this.hoops.draw(); gl.depthMask(true); gl.disable(gl.BLEND); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); gl.disable(gl.DEPTH_TEST); u = use('copy'); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, low.color); gl.uniform1i(u.A, 0); gl.uniform1f(u.S, this.dot); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }
}
