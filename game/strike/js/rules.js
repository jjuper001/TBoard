// 새 비행기 슈팅 게임의 규칙: 위에서 보며 싸우다가 보스전 중에 3D로 바뀌어 피한다. DOM·WebGL 없음, 시드가 같으면 같은 판
// 위에서 볼 때의 자리 u(오른쪽)·v(위)는 화면 기준. 3D에서는 x(오른쪽)·y(위)와 나까지의 거리 d
import { random } from '../../skies/js/land.js?v=b6a97c13';
import { FIELD, SCROLL, ALT, EYE, ME, JETS, ROCKET, SPECIAL, BOMB, FOES, STAGE1, DODGE, STRAFE, SPOUT, SIZE } from './data.js?v=b6a97c13';
import { BOSSES } from './boss.js?v=b6a97c13';
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)); const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)); const W = FIELD.w;

export class Stage {
  /** carry = 앞 판에서 가져온 { power, bombs, lives, charge, score } */
  constructor({ land, seed = 1, H = 150, jet = 'star', plan = STAGE1, carry = {} }) {
    Object.assign(this, { land, H, plan, t: 0, score: 0, kills: 0, combo: 0, comboLeft: 0, mode: 'fly', k3: 0, next: 0, id: 1, over: false, done: false }); this.rnd = random(seed); this.jet = JETS[jet];
    this.foes = []; this.shots = []; this.rockets = []; this.bullets = []; this.missiles = []; this.items = []; this.threats = []; this.spouts = []; this.beams = []; this.events = []; this.boss = null;
    this.p = { u: 0, v: -H * 0.62, x: 0, y: 0, lives: ME.lives, bombs: ME.bombs, power: 1, charge: 0, safe: 1.5, gun: 0, wait: 1, bank: 0, pitch: 0, hurt: 0 }; const { score = 0, ...rest } = carry; this.score = score; Object.assign(this.p, rest); this.cam = this.place(plan.path);
  }
  /** 바다와 숲이 번갈아 지나가는 길을 고른다 */
  place(path) { let best = null; let top = -1e9; for (let i = 0; i < 40; i++) { const x = Math.floor(this.rnd() * 8192); const z = Math.floor(this.rnd() * 8192); let sea = 0; let turn = 0; let was = null; let high = 0; for (let k = 0; k < 70; k++) { const h = this.land.ground(x, z - k * 80); const w = h < 1; if (w) sea++; if (was !== null && was !== w) turn++; was = w; high = Math.max(high, h); } if (path === 'sea') for (const q of [-150, -70, 70, 150]) for (let k = 0; k < 150; k += 3) if (!this.land.water(x + q, z - k * 80)) sea--; const s = path === 'sea' ? sea : turn * 3 - Math.abs(sea - 38) - Math.max(0, high - 110) * 0.5; if (s > top) { top = s; best = { x, z }; } } return best; }
  emit(type, o = {}) { this.events.push({ type, ...o }); }
  get three() { return this.mode === 'dodge'; }
  /** 땅 위의 것이 화면에서 보이는 자리 (높은 카메라에서 내려다본 만큼 가운데로 모인다) */
  onGround(f) { const g = Math.max(0, this.land.ground(f.gx, f.gz)); const k = EYE / (EYE + ALT - g); f.y = g; f.k = k; f.u = (f.gx - this.cam.x) * k; f.v = (this.cam.z - f.gz) * k; }

  /** input = { du, dv 손가락으로 끈 만큼, x, y 키보드 -1~1, bomb, special } */
  step(dt, input = {}) {
    this.t += dt; this.cam.z -= SCROLL * dt; this.comboLeft -= dt; if (this.comboLeft <= 0) this.combo = 0; const p = this.p; p.safe = Math.max(0, p.safe - dt); p.hurt = Math.max(0, p.hurt - dt);
    const goal = this.three ? 1 : 0; this.k3 = goal ? Math.min(1, this.k3 + dt / DODGE.turn) : Math.max(0, this.k3 - dt / DODGE.turn);
    if (!this.over) this.pilot(dt, input); if (this.three) { this.dodge(dt); return; }
    if (this.k3 > 0) { this.boss?.idle(dt); return; } // 시점이 바뀌는 동안은 아무도 안 쏜다
    if (this.mode === 'fly') this.spawn(); if (!this.over && !this.done) { this.guns(dt); if (input.bomb) this.bomb(); if (input.special) this.special(); }
    for (const f of this.foes) this.think(f, dt); this.boss?.step(dt); this.fly(dt); this.collect(dt); this.foes = this.foes.filter((f) => !f.dead);
    if (this.mode === 'win' && !this.done && (this.left -= dt) <= 0) this.clear();
  }
  pilot(dt, { du = 0, dv = 0, x = 0, y = 0 }) {
    const p = this.p; const l = Math.max(1, Math.hypot(x, y)); const sx = (x / l) * ME.speed * dt + du; const sy = (y / l) * ME.speed * dt + dv; const old = [p.u, p.x, p.y];
    if (this.k3 < 1 && !this.three) { p.u = clamp(p.u + sx, -W + FIELD.edge, W - FIELD.edge); p.v = clamp(p.v + sy, -this.H + 16, this.H - 22); p.x = ease(p.x, 0, 3, dt); p.y = ease(p.y, 0, 3, dt); } else { p.x = clamp(p.x + sx * 0.85, -DODGE.w, DODGE.w); p.y = clamp(p.y + sy * 0.85, -DODGE.h, DODGE.h); }
    const go = (this.three ? p.x - old[1] : p.u - old[0]) / (dt || 1); p.bank = ease(p.bank, clamp(go / 150, -1, 1) * (this.three ? 0.9 : 0.75), 9, dt); p.pitch = ease(p.pitch, this.three ? clamp((p.y - old[2]) / (dt || 1) / 150, -1, 1) * 0.2 : 0, 8, dt);
  }
  guns(dt) {
    const p = this.p; const j = this.jet; p.gun -= dt; if (p.gun <= 0) { p.gun += j.every; if (p.gun < 0) p.gun = 0; for (const [o, a] of j.shots[p.power - 1]) this.shots.push({ u: p.u + o, v: p.v + 14, du: Math.sin(a) * j.speed, dv: Math.cos(a) * j.speed, damage: j.damage }); this.emit('gun'); }
    p.wait -= dt; const n = j.rockets[p.power - 1]; if (n && p.wait <= 0 && this.prey()) { p.wait = j.rest; for (let i = 0; i < n; i++) this.rocket(ROCKET.damage, (i % 2 ? 1 : -1) * (0.5 + i * 0.25)); this.emit('launch', { u: p.u, v: p.v }); }
  }
  rocket(damage, a) { this.rockets.push({ id: this.id++, u: this.p.u + Math.sign(a) * 7, v: this.p.v, a, damage, life: ROCKET.life }); }
  /** 따라갈 것: 가까운 적, 보스는 살아 있는 부품 */
  prey(q = this.p) { let best = null; let low = 1e9; const list = [...this.foes.filter((f) => f.v < this.H && f.v > -this.H), ...(this.boss?.open() ?? [])]; for (const f of list) { const d = Math.hypot(f.u - q.u, f.v - q.v) + (q === this.p ? 0 : this.rnd() * 30); if (d < low) { low = d; best = f; } } return best; }
  special() { const p = this.p; if (p.charge < 1) return; p.charge = 0; for (let i = 0; i < SPECIAL.count; i++) this.rocket(SPECIAL.damage, (i % 2 ? 1 : -1) * (0.3 + i * 0.16)); this.emit('special', { u: p.u, v: p.v }); }
  bomb() { const p = this.p; if (p.bombs < 1 || p.safe > ME.safe) return; p.bombs--; p.safe = Math.max(p.safe, 1.6); this.wipe(); this.emit('bomb', { u: p.u, v: p.v }); for (const f of this.foes) if (f.v < this.H) this.harm(f, BOMB.damage); this.boss?.blast(BOMB.boss); }
  /** 적의 총알과 미사일을 모두 지운다 */
  wipe() { for (const b of this.bullets.slice(0, 60)) this.emit('fade', { u: b.u, v: b.v }); this.bullets = []; this.missiles = []; this.spouts = []; }

  // ───── 적 ─────
  /** 물기둥: 표시가 뜨고 조금 뒤에 솟는다 */
  spout(u, v, wait = 0) { this.spouts.push({ id: this.id++, u: clamp(u, -W + 8, W - 8), v: clamp(v, -this.H + 14, this.H - 40), t: -wait, r: SPOUT.r }); }
  spawn() {
    const { waves, boss } = this.plan; while (this.next < waves.length && waves[this.next][0] <= this.t) { const [, how, kind, a, b, gift] = waves[this.next++]; this.wave(how, kind, a, b, gift); }
    if (this.t > boss && !this.foes.some((f) => f.v > -this.H * 0.4) && !this.bullets.length) { this.mode = 'boss'; this.foes = []; this.boss = new BOSSES[this.plan.foe](this); this.emit('warn'); }
  }
  foe(kind, o) { const b = FOES[kind]; const f = { id: this.id++, kind, hp: b.hp, maxHp: b.hp, r: b.r, u: 0, v: this.H + 30, t: 0, wait: 0.8 + this.rnd() * 1.2, flash: 0, yaw: Math.PI, bank: 0, pitch: 0, ...o }; this.foes.push(f); return f; }
  wave(how, kind, a, b, gift) {
    if (how === 'V') for (let i = 0; i < b; i++) { const s = i - (b - 1) / 2; this.foe(kind, { path: 'dive', u: a + s * 17, v: this.H + 26 + Math.abs(s) * 13, u0: a + s * 17, sway: 12, speed: 88, gift: i === Math.floor(b / 2) ? gift : null }); }
    else if (how === 'side') for (let i = 0; i < b; i++) this.foe(kind, { path: 'side', s: a, delay: i * 0.32, u: -a * 125, v: this.H * 0.75, gift: i === b - 1 ? gift : null });
    else if (how === 'hover') this.foe(kind, { path: 'hover', u: a, u0: a, goal: this.H * (kind === 'ace' ? 0.5 : 0.58), stay: kind === 'ace' ? 11 : 6.5, gift });
    else if (how === 'cross') for (let i = 0; i < b; i++) { const f = this.foe(kind, { path: 'ground', cross: a, gx: this.cam.x - a * (175 + i * 34), gz: this.cam.z - this.H * (0.75 + (i % 2) * 0.12), yaw: a > 0 ? Math.PI / 2 : -Math.PI / 2, gift: i === b - 1 ? gift : null }); this.onGround(f); }
    else for (let n = 0, i = 0; i < 90 && n < a; i++) { const gx = this.cam.x + (this.rnd() - 0.5) * 230; const gz = this.cam.z - (this.H + 40 + this.rnd() * 190) * 1.55; const water = this.land.water(gx, gz); const h = this.land.ground(gx, gz); if (FOES[kind].ground === 'water' ? !water || !this.land.water(gx + 40, gz) || !this.land.water(gx - 40, gz) : water || h > 90) continue; if (this.foes.some((f) => f.gx && Math.hypot(f.gx - gx, f.gz - gz) < 55)) continue; const f = this.foe(kind, { path: 'ground', gx, gz, yaw: Math.PI + (this.rnd() - 0.5) * 0.8 }); this.onGround(f); n++; }
  }
  think(f, dt) {
    f.flash = Math.max(0, f.flash - dt); if (f.delay > 0) { f.delay -= dt; return; } f.t += dt; const { u, v } = f; const { H, p } = this;
    if (f.path === 'dive') { f.v -= f.speed * dt; f.u = f.u0 + Math.sin(f.t * 1.7) * f.sway; }
    else if (f.path === 'side') { const k = f.t / 3.6; f.u = -f.s * 125 + f.s * 250 * k; f.v = H * 0.75 - Math.sin(Math.min(1, k) * Math.PI) * H * 0.55 + Math.max(0, k - 0.8) * 60; if (k > 1.05) f.gone = true; }
    else if (f.path === 'hover') { if (f.t < f.stay) f.v = ease(f.v, f.goal, 2, dt); else f.v += 95 * Math.min(1, f.t - f.stay) * dt; f.u = f.u0 + Math.sin(f.t * 0.9) * (f.kind === 'ace' ? 30 : 16); if (f.v > H + 34 && f.t > f.stay) f.gone = true; }
    else { if (f.cross) { f.gx += f.cross * 62 * dt; f.gz -= (SCROLL * 0.72) * dt; if (Math.abs(f.gx - this.cam.x) > 330) f.gone = true; } else if (f.kind === 'ship') f.gz += 7 * dt; this.onGround(f); }
    if (f.path !== 'ground') { const du = (f.u - u) / (dt || 1); const dv = (f.v - v) / (dt || 1); if (f.path === 'side') f.yaw = Math.atan2(du, dv); else f.yaw = Math.PI; f.bank = ease(f.bank, clamp(du / 90, -1, 1) * (f.path === 'side' ? 0.4 : -0.7), 5, dt); }
    if (f.gone || f.v < -H - 40) { f.dead = true; return; } if (!this.over && Math.hypot(f.u - p.u, f.v - p.v) < f.r + 3 && f.path !== 'ground' && p.safe <= 0) { this.harm(f, 60); this.hurt(); }
    f.wait -= dt; if (f.wait > 0 || f.v > H - 6 || f.v < p.v + 34 || Math.abs(f.u) > W + 6 || this.over) return;
    if (f.kind === 'raider') { f.wait = 9; if (this.rnd() < 0.55) this.aim(f, 72); } else if (f.kind === 'fighter') { f.wait = 1.7; for (const a of [-0.2, 0, 0.2]) this.aim(f, 80, a); } else if (f.kind === 'tank' || f.kind === 'boat') { f.wait = 2.4; this.aim(f, 70, 0, 'amber'); }
    else if (f.kind === 'ship') { f.wait = 2.8; for (let i = -2; i <= 2; i++) this.aim(f, 62, i * 0.24, 'amber'); } else { f.n = (f.n ?? 0) + 1; f.wait = f.n % 3 ? 0.9 : 1.7; if (f.n % 3) for (const a of [-0.1, 0.1]) this.aim(f, 98, a); else this.ring(f, 14, 62, 'blue'); }
  }
  /** 총알 한 발. a = 돌린 각 */
  bullet(q, a, speed, color = 'red', r = 3.4) { if (this.bullets.length < 260) this.bullets.push({ u: q.u, v: q.v, du: Math.sin(a) * speed, dv: Math.cos(a) * speed, r, color }); }
  aim(q, speed, turn = 0, color = 'red', r) { this.bullet(q, Math.atan2(this.p.u - q.u, this.p.v - q.v) + turn, speed, color, r); this.emit('foegun', { u: q.u, v: q.v }); }
  ring(q, n, speed, color = 'blue', turn = 0) { for (let i = 0; i < n; i++) this.bullet(q, (i / n) * Math.PI * 2 + turn, speed, color); this.emit('foegun', { u: q.u, v: q.v }); }
  /** 따라오는 미사일. 쏘아 맞힐 수 있다 */
  seek(q) { this.missiles.push({ id: this.id++, u: q.u, v: q.v, a: Math.PI + (this.rnd() - 0.5) * 2.4, hp: 8, life: 6, chase: 3 }); }

  // ───── 날아가는 것 ─────
  fly(dt) {
    const { H, p, boss } = this; const out = (o, m = 14) => Math.abs(o.u) > W + 40 || Math.abs(o.v) > H + m;
    for (const s of this.shots) { s.u += s.du * dt; s.v += s.dv * dt; if (s.v > H + 10) { s.dead = true; continue; } const m = this.missiles.find((o) => !o.dead && Math.hypot(o.u - s.u, o.v - s.v) < 6); if (m) { s.dead = true; m.hp -= s.damage; if (m.hp <= 0) { m.dead = true; this.score += 50; this.emit('boom', { u: m.u, v: m.v, size: 0.3 }); } continue; } for (const f of this.foes) if (!f.dead && !(f.delay > 0) && Math.abs(f.u - s.u) < f.r && Math.abs(f.v - s.v) < f.r + 3) { s.dead = true; this.emit('hit', { u: s.u, v: s.v, y: f.path === 'ground' ? f.y : null }); this.harm(f, s.damage); break; } if (!s.dead && boss?.touch(s)) s.dead = true; }
    for (const m of this.rockets) { m.life -= dt; if (!m.goal || m.goal.dead) m.goal = this.prey(m); const g = m.goal; if (g) { const d = wrap(Math.atan2(g.u - m.u, g.v - m.v) - m.a); m.a += clamp(d, -ROCKET.turn * dt, ROCKET.turn * dt); } m.u += Math.sin(m.a) * ROCKET.speed * dt; m.v += Math.cos(m.a) * ROCKET.speed * dt; if (g && Math.hypot(g.u - m.u, g.v - m.v) < (g.r ?? 6) + 4) { m.life = 0; this.emit('boom', { u: m.u, v: m.v, size: 0.28 }); if (g.part) boss.hit(g, m.damage); else this.harm(g, m.damage); } }
    for (const m of this.missiles) { m.life -= dt; m.chase -= dt; if (m.chase > 0) m.a += clamp(wrap(Math.atan2(p.u - m.u, p.v - m.v) - m.a), -1.9 * dt, 1.9 * dt); m.u += Math.sin(m.a) * 78 * dt; m.v += Math.cos(m.a) * 78 * dt; if (Math.hypot(m.u - p.u, m.v - p.v) < 5.5) { m.dead = true; this.hurt(); } if (m.life <= 0) { m.dead = true; this.emit('boom', { u: m.u, v: m.v, size: 0.25 }); } }
    for (const o of this.spouts) { const was = o.t; o.t += dt; if (was < SPOUT.warn && o.t >= SPOUT.warn) this.emit('spout', { u: o.u, v: o.v }); if (o.t >= SPOUT.warn && o.t < SPOUT.warn + SPOUT.up * 0.7 && Math.hypot(o.u - p.u, o.v - p.v) < o.r - 2 + ME.r) this.hurt(); } this.spouts = this.spouts.filter((o) => o.t < SPOUT.warn + SPOUT.up);
    for (const b of this.bullets) { b.u += b.du * dt; b.v += b.dv * dt; if (Math.hypot(b.u - p.u, b.v - p.v) < b.r * 0.6 + ME.r && !this.over) { if (p.safe <= 0) { b.dead = true; this.hurt(); } } }
    this.shots = this.shots.filter((o) => !o.dead); this.rockets = this.rockets.filter((o) => o.life > 0 && !out(o, 30)); this.missiles = this.missiles.filter((o) => !o.dead && !out(o, 40)); this.bullets = this.bullets.filter((o) => !o.dead && !out(o));
  }
  gain(n) { this.p.charge = Math.min(1, this.p.charge + n / SPECIAL.need); }
  harm(f, n) {
    if (f.dead) return; f.hp -= n; f.flash = 0.08; this.gain(n); if (f.hp > 0) return; f.dead = true; this.kills++; this.combo++; this.comboLeft = 2.4; const score = Math.round((FOES[f.kind].score * (1 + Math.min(20, this.combo - 1) * 0.05)) / 10) * 10; this.score += score; const g = f.path === 'ground';
    this.emit('boom', { u: f.u, v: f.v, y: g ? f.y : null, size: { raider: 0.5, fighter: 0.75, ace: 1.3, tank: 0.6, ship: 1.3, boat: 0.7 }[f.kind], water: f.kind === 'ship' || f.kind === 'boat' }); this.emit('kill', { u: f.u, v: f.v, score, kind: f.kind }); if (f.gift) this.items.push({ id: this.id++, kind: f.gift, u: clamp(f.u, -W + 12, W - 12), v: f.v, life: 14 });
  }
  collect(dt) { const { p } = this; for (const o of this.items) { o.life -= dt; o.v -= 26 * dt; const d = Math.hypot(o.u - p.u, o.v - p.v); if (d < 46 && !this.over) { const k = Math.min(1, (150 * dt) / d); o.u += (p.u - o.u) * k; o.v += (p.v - o.v) * k; } if (d < 11 && !this.over) { o.life = 0; if (o.kind === 'power' && p.power < ME.power) p.power++; else if (o.kind === 'bomb' && p.bombs < 5) p.bombs++; else this.score += 1000; this.emit('pick', { kind: o.kind, u: o.u, v: o.v }); } } this.items = this.items.filter((o) => o.life > 0 && o.v > -this.H - 20); }
  hurt() {
    const p = this.p; if (p.safe > 0 || this.over || this.done || this.mode === 'win') return false; p.lives--; p.hurt = 0.5; p.safe = ME.safe; this.combo = 0; this.emit('hurt', { u: p.u, v: p.v }); if (!this.three) { p.power = Math.max(1, p.power - 1); p.bombs = Math.max(ME.bombs, p.bombs); this.bullets = this.bullets.filter((b) => Math.hypot(b.u - p.u, b.v - p.v) > 70); }
    if (p.lives <= 0) { p.lives = 0; this.over = true; this.emit('down', { u: p.u, v: p.v }); } return true;
  }
  clear() { this.done = true; const b = this.boss; const bonus = { life: this.p.lives * 5000, bomb: this.p.bombs * 1000, parts: b.parts.filter((q) => q.dead).length * 500 + (b.parts.every((q) => q.dead) ? 10000 : 0) }; this.bonus = bonus; this.score += bonus.life + bonus.bomb + bonus.parts; this.emit('clear'); }

  // ───── 3D 피하기 ─────
  /** how = missile 피하기 · wall 총알 벽 · strafe 배 옆구리(side)의 발사구 부수기 */
  threeD(how, side) { this.mode = 'dodge'; this.wipe(); this.shots = []; this.rockets = []; this.items = []; this.foes = []; this.threats = []; this.p.x = 0; this.p.y = -4; this.round = { how, side, t: 0, wait: how === 'strafe' ? 1.4 : 0.3, hits: 0, count: 0, time: how === 'strafe' ? STRAFE.time : DODGE.time, far: how === 'strafe' ? STRAFE.far : DODGE.far, gun: 0 }; this.beams = []; this.emit('three', { how }); }
  /** 옆구리의 발사구가 3D에서 보이는 자리 */
  ports() { const { side, t } = this.round; const x = Math.sin(t * 0.5) * STRAFE.drift; return this.boss.parts.filter((p) => p.shut && p.id.includes(`_${side}`)).map((p) => ({ p, x: x + p.at[2] * SIZE * (side === 'L' ? -1 : 1), y: p.at[1] * SIZE - STRAFE.base })); }
  dodge(dt) {
    this.boss.idle(dt); const r = this.round; const p = this.p; if (this.k3 < 1) return; r.t += dt; r.wait -= dt; const last = r.time; if (r.how === 'strafe') this.strafe(dt, r);
    if (r.wait <= 0 && r.t < last - (r.how === 'wall' ? 2.6 : 1.8) && !this.over) {
      r.count++; if (r.how === 'strafe') { const l = this.ports().filter((q) => !q.p.dead); r.wait = 0.8 + (4 - l.length) * 0.35; const at = (x, y) => this.threats.push({ id: this.id++, kind: 'missile', x: clamp(x, -DODGE.w, DODGE.w), y: clamp(y, -DODGE.h, DODGE.h), d: r.far, all: 1.7, t: 0, r: 12, from: l.length ? l[Math.floor(this.rnd() * l.length)].x / 60 : 0 }); if (l.length) { at(this.p.x + (this.rnd() - 0.5) * 10, Math.max(-DODGE.h + 10, this.p.y + (this.rnd() - 0.5) * 8)); if (r.count % 3 === 0) at((this.rnd() * 2 - 1) * DODGE.w, -DODGE.h + 10 + this.rnd() * 40); } }
      else if (r.how === 'missile') { r.wait = Math.max(0.36, 0.62 - r.t * 0.025); const at = (x, y) => this.threats.push({ id: this.id++, kind: 'missile', x: clamp(x, -DODGE.w, DODGE.w), y: clamp(y, -DODGE.h, DODGE.h), d: DODGE.far, all: 1.75, t: 0, r: 13, from: this.rnd() * 2 - 1 }); at(p.x + (this.rnd() - 0.5) * 8, p.y + (this.rnd() - 0.5) * 8); if (r.count % 2) at((this.rnd() * 2 - 1) * DODGE.w, (this.rnd() * 2 - 1) * DODGE.h); }
      else { r.wait = 2.05; let x; let y; do { x = (this.rnd() * 2 - 1) * (DODGE.w - 16); y = (this.rnd() * 2 - 1) * (DODGE.h - 14); } while (Math.hypot(x - p.x, y - p.y) < 34); this.threats.push({ id: this.id++, kind: 'wall', x, y, d: DODGE.far, all: 2.35, t: 0, r: 19 }); }
      this.emit(r.how === 'wall' ? 'wall' : 'launch', {});
    }
    for (const m of this.threats) { m.t += dt; m.d = r.far * (1 - m.t / m.all); if (m.t < m.all || m.dead) continue; m.dead = true; const far = Math.hypot(p.x - m.x, p.y - m.y); if (m.kind === 'missile' ? far < m.r - 2 + DODGE.r : far > m.r - 1) { if (this.hurt()) r.hits++; if (m.kind === 'missile') this.emit('boom3', { x: m.x, y: m.y, size: 0.5 }); } else if (m.kind === 'missile') this.emit('boom3', { x: m.x, y: m.y, size: 0.4, past: true }); else { this.score += 500; this.emit('through'); } }
    this.threats = this.threats.filter((m) => !m.dead); if (this.over) return;
    const all = r.how === 'strafe' && this.ports().every((q) => q.p.dead); if (all && r.t < last - 0.9) r.t = last - 0.9;
    if (r.t >= last) { this.mode = 'boss'; this.threats = []; this.bullets = []; const clean = r.how === 'strafe' ? all : r.hits === 0; if (clean) this.score += 5000; this.beams = []; this.boss.stun = DODGE.stun + DODGE.turn; this.p.safe = DODGE.turn + 0.8; this.emit('back', { clean, how: r.how }); }
  }
  /** 3D에서 곧게 앞으로 쏘아 발사구를 부순다 */
  strafe(dt, r) {
    const p = this.p; r.gun -= dt; if (r.gun <= 0 && !this.over && r.t < r.time - 0.5) { r.gun += this.jet.every; for (const o of [-3.4, 3.4]) this.beams.push({ x: p.x + o, y: p.y, d: 14, damage: this.jet.damage * (1 + (p.power - 1) * 0.35) }); this.emit('gun'); }
    const ports = this.ports(); for (const b of this.beams) { b.d += STRAFE.speed * dt; if (b.d < r.far) continue; b.dead = true; const q = ports.find((o) => !o.p.dead && Math.abs(o.x - b.x) < STRAFE.reach && Math.abs(o.y - b.y) < STRAFE.reach); this.emit('hit3', { x: b.x, y: b.y, d: r.far }); if (q) { this.gain(b.damage); const was = q.p.dead; this.boss.hurtPart(q.p, b.damage); if (q.p.dead && !was) this.emit('boom3', { x: q.x, y: q.y, d: r.far - 6, size: 0.9 }); } } this.beams = this.beams.filter((b) => !b.dead);
  }
}
