// 1945 FF의 규칙: 내 비행기·적·총알·미사일·물결. DOM·WebGL 없음. 시드가 같으면 같은 판
// 자리: x 오른쪽, y 위, z 남쪽(화면 아래). yaw 0 = 북쪽(-z), 오른쪽으로 돌면 +
import { random } from './land.js?v=9b343815';

export const FLY = { speed: 115, boost: 205, turn: 1.15, climb: 0.85, ceiling: 780, hp: 100, tank: 5, refill: 7 }; // tank = 가속을 이어 쓸 수 있는 초, refill = 다시 차는 초
export const GUN = { every: 0.09, speed: 720, damage: 7, range: 720, cone: 0.13 };
export const MISSILE = { most: 4, reload: 3.2, speed: 390, turn: 3.2, damage: 70, life: 6, lock: 0.45, range: 1500, cone: 0.42 };
export const ROLL = { time: 0.75, rest: 2.2, slide: 85 }; // 회전하는 동안 안 맞고 따라오던 미사일이 놓친다
export const FOES = {
  fighter: { name: '적기', hp: 42, speed: 112, turn: 0.95, r: 16, score: 100 },
  ace: { name: '붉은 에이스', hp: 130, speed: 135, turn: 1.35, r: 17, score: 350 },
  ship: { name: '군함', hp: 110, speed: 13, turn: 0.2, r: 30, score: 250 },
  boss: { name: '공중 요새', hp: 620, speed: 46, turn: 0.22, r: 42, score: 2500 },
};
const TAU = Math.PI * 2; const clamp = (v, a, b) => Math.max(a, Math.min(b, v)); export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const heading = (yaw, pitch) => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const angle = (d, x, y, z) => { const l = Math.hypot(x, y, z) || 1; return Math.acos(clamp((d[0] * x + d[1] * y + d[2] * z) / l, -1, 1)); };
/** 물결마다 나오는 것. 다섯 번째마다 공중 요새 */
export function wave(n) { const boss = n % 5 === 0; return { fighter: Math.min(9, boss ? 1 + Math.floor(n / 5) : 2 + Math.floor(n * 0.8)), ace: n < 3 ? 0 : Math.min(3, Math.floor(n / 4) + (n === 3 ? 1 : 0)), ship: boss || n < 2 ? 0 : Math.min(4, Math.floor(n / 2)), boss: boss ? 1 : 0 }; }

export class Sky {
  constructor({ land, seed = 1 }) {
    this.land = land; this.rnd = random(seed); this.t = 0; this.wave = 0; this.rest = 2.5; this.score = 0; this.kills = 0; this.combo = 0; this.comboLeft = 0; this.over = false; this.nextId = 1;
    this.foes = []; this.bullets = []; this.shots = []; this.missiles = []; this.items = []; this.events = []; this.target = null; this.lock = 0;
    const p = this.p = { x: 0, y: 260, z: 0, yaw: 0, pitch: 0, bank: 0, speed: FLY.speed, hp: FLY.hp, tank: 1, missiles: MISSILE.most, reload: 0, gun: 0, roll: 0, rollDir: 1, rollRest: 0, safe: 0, hurt: 0, boosting: false };
    for (let i = 0; i < 400 && !(land.water(p.x, p.z) && land.water(p.x, p.z - 400)); i++) { p.x = this.rnd() * 8000; p.z = this.rnd() * 8000; } // 바다 위에서 시작
  }
  emit(type, o = {}) { this.events.push({ type, ...o }); }
  get dir() { return heading(this.p.yaw, this.p.pitch); }

  /** input = { x, y(위가 +), boost, top(위에서 보기: x·y가 가고 싶은 쪽) } */
  step(dt, input) {
    if (this.over) { this.t += dt; this.fall(dt); this.fly(dt); return; }
    this.t += dt; this.comboLeft -= dt; if (this.comboLeft <= 0) this.combo = 0;
    this.pilot(dt, input); this.aim(dt, input); this.guns(dt, input); for (const f of this.foes) this.think(f, dt); this.fly(dt); this.collect(dt);
    this.foes = this.foes.filter((f) => !f.dead);
    if (!this.foes.length) { this.rest -= dt; if (this.rest <= 0) this.next(); }
  }
  pilot(dt, { x = 0, y = 0, boost = false, top = false }) {
    const p = this.p; let turn = x; let climb = y;
    if (top) { const m = Math.hypot(x, y); turn = m > 0.15 ? clamp(wrap(Math.atan2(x, y) - p.yaw) * 2.4, -1, 1) : 0; const want = clamp(this.target ? this.target.y : 230, this.land.ground(p.x, p.z) + 70, FLY.ceiling); climb = clamp((want - p.y) / 130, -1, 1); }
    p.boosting = boost && p.tank > 0 && !p.dry; p.tank = clamp(p.tank + (p.boosting ? -dt / FLY.tank : dt / FLY.refill), 0, 1); if (p.tank <= 0) p.dry = true; if (p.tank > 0.25) p.dry = false;
    p.speed = ease(p.speed, p.boosting ? FLY.boost : FLY.speed, 2.2, dt); p.rate = ease(p.rate ?? 0, turn * FLY.turn, 5, dt); p.yaw = wrap(p.yaw + p.rate * dt);
    // 땅과 산이 다가오면 저절로 조금 든다
    const d = heading(p.yaw, 0); const clear = (x, z) => { const h = this.land.ground(x, z); return h + (h < 1 ? 17 : 34); }; let need = -9; for (const s of [25, 60, 110, 170, 240, 320, 420]) need = Math.max(need, Math.atan2(clear(p.x + d[0] * s, p.z + d[2] * s) - p.y, s)); const want0 = climb * FLY.climb; const lift = need > want0; let want = lift ? Math.min(1.25, need > 0 ? need * 1.12 : need) : want0; if (p.y > FLY.ceiling) want = Math.min(want, -0.12);
    p.pitch = ease(p.pitch, want, lift ? 5 : 2.6, dt); p.bank = ease(p.bank, clamp(p.rate / FLY.turn, -1, 1) * 1.12, 4.5, dt); p.hurt = Math.max(0, p.hurt - dt); p.safe = Math.max(0, p.safe - dt); p.rollRest = Math.max(0, p.rollRest - dt);
    const go = heading(p.yaw, p.pitch); p.x += go[0] * p.speed * dt; p.y += go[1] * p.speed * dt; p.z += go[2] * p.speed * dt;
    if (p.roll > 0) { p.roll = Math.max(0, p.roll - dt); p.x += Math.cos(p.yaw) * p.rollDir * ROLL.slide * dt; p.z += Math.sin(p.yaw) * p.rollDir * ROLL.slide * dt; }
    const ground = this.land.ground(p.x, p.z) + 8; if (p.y < ground) { p.y = ground; p.pitch = Math.max(p.pitch, 0.55); if (p.safe <= 0) { this.emit('scrape', { x: p.x, y: ground, z: p.z, water: this.land.water(p.x, p.z) }); this.hurt(12, true); p.safe = 1.2; } }
  }
  /** 옆으로 구르기 */
  roll(side = 0) { const p = this.p; if (this.over || p.roll > 0 || p.rollRest > 0) return false; p.roll = ROLL.time; p.rollRest = ROLL.rest; p.rollDir = side || (p.bank >= 0 ? 1 : -1); for (const m of this.missiles) if (!m.mine && gap(m, p) < 420) m.lost = true; this.emit('roll'); return true; }

  aim(dt) {
    const p = this.p; const d = this.dir; let best = null; let low = 1e9;
    for (const f of this.foes) { const x = f.x - p.x; const y = f.y - p.y; const z = f.z - p.z; const far = Math.hypot(x, y, z); if (far > MISSILE.range) continue; const a = angle(d, x, y, z); if (a > MISSILE.cone + (f.kind === 'ship' ? 0.12 : 0)) continue; const s = a * 900 + far * 0.35 - (f === this.target ? 90 : 0); if (s < low) { low = s; best = f; } }
    if (best !== this.target) { this.target = best; this.lock = 0; } if (best) { const was = this.lock; this.lock = Math.min(MISSILE.lock, this.lock + dt); if (was < MISSILE.lock && this.lock >= MISSILE.lock) this.emit('lock'); }
    if (p.missiles < MISSILE.most) { p.reload += dt; if (p.reload >= MISSILE.reload) { p.reload = 0; p.missiles++; this.emit('reload'); } }
  }
  /** 미사일 쏘기. 조준이 끝났으면 따라가고 아니면 곧게 */
  fire() { const p = this.p; if (this.over || p.missiles < 1) return false; p.missiles--; p.side = -(p.side ?? 1); const d = this.dir; const r = [Math.cos(p.yaw), Math.sin(p.yaw)]; this.missiles.push({ id: this.nextId++, mine: true, x: p.x + r[0] * p.side * 6, y: p.y - 3, z: p.z + r[1] * p.side * 6, d: [...d], speed: p.speed + 40, target: this.lock >= MISSILE.lock ? this.target : null, life: MISSILE.life }); this.emit('launch', { x: p.x, y: p.y, z: p.z }); return true; }
  /** 앞에 적이 있으면 기관포가 저절로 나간다 */
  guns(dt) {
    const p = this.p; p.gun -= dt; const f = this.target; p.shooting = false; if (!f) return; const x = f.x - p.x; const y = f.y - p.y; const z = f.z - p.z; const far = Math.hypot(x, y, z); const d = this.dir; if (far > GUN.range || angle(d, x, y, z) > GUN.cone + 22 / far) return; p.shooting = true; if (p.gun > 0) return; p.gun = GUN.every;
    const t = far / GUN.speed; const v = f.v ?? [0, 0, 0]; const e = () => (this.rnd() - 0.5) * 0.02; const q = [x + v[0] * t, y + v[1] * t, z + v[2] * t]; const l = Math.hypot(...q); p.side = -(p.side ?? 1); this.shots.push({ x: p.x + Math.cos(p.yaw) * p.side * 3 + d[0] * 9, y: p.y + d[1] * 9, z: p.z + Math.sin(p.yaw) * p.side * 3 + d[2] * 9, v: q.map((n) => (n / l + e()) * GUN.speed), life: far / GUN.speed + 0.25 }); this.emit('gun');
  }

  next() {
    this.wave++; this.rest = 3.2; const w = wave(this.wave); const p = this.p; const hard = 1 + (this.wave - 1) * 0.07; const r = this.rnd; this.emit('wave', { n: this.wave, boss: w.boss > 0 });
    const add = (kind, o) => { const b = FOES[kind]; const f = { id: this.nextId++, kind, yaw: p.yaw, pitch: 0, bank: 0, hp: b.hp * hard, maxHp: b.hp * hard, speed: b.speed, wait: 1.5 + r() * 2.5, burst: 0, mode: r() < 0.55 ? 'lead' : 'chase', mind: 3 + r() * 4, seed: r() * TAU, flash: 0, v: [0, 0, 0], ...o }; this.foes.push(f); return f; };
    const ahead = (far, spread) => { const a = p.yaw + (r() - 0.5) * spread; return { x: p.x + Math.sin(a) * far, z: p.z - Math.cos(a) * far }; };
    for (const kind of ['fighter', 'ace']) for (let i = 0; i < w[kind]; i++) { const q = ahead(700 + r() * 600 + i * 60, 1.6); add(kind, { ...q, y: clamp(p.y + (r() - 0.5) * 160, this.land.ground(q.x, q.z) + 90, 620), yaw: r() < 0.5 ? p.yaw : p.yaw + Math.PI }); }
    for (let i = 0; i < w.ship; i++) for (let k = 0; k < 60; k++) { const q = ahead(700 + r() * 1300 + k * 25, 2.4); if (!this.land.water(q.x, q.z)) continue; add('ship', { ...q, y: 5, yaw: r() * TAU }); break; }
    if (w.boss) { const q = ahead(1300, 0.5); add('boss', { ...q, y: Math.max(380, this.land.ground(q.x, q.z) + 170), yaw: p.yaw + 1.2, maxHp: FOES.boss.hp * hard, hp: FOES.boss.hp * hard }); }
  }
  think(f, dt) {
    const b = FOES[f.kind]; const p = this.p; f.flash = Math.max(0, f.flash - dt); const far = gap(f, p); const old = [f.x, f.y, f.z]; let turn = b.turn; let to;
    if (f.kind === 'ship') { const d = heading(f.yaw, 0); if (!this.land.water(f.x + d[0] * 60, f.z + d[2] * 60)) f.yaw += dt * 0.7; else { f.x += d[0] * b.speed * dt; f.z += d[2] * b.speed * dt; } if (far > 3200) { f.dead = true; } } else {
      f.mind -= dt; if (f.mind <= 0) { f.mode = this.rnd() < (f.kind === 'ace' ? 0.35 : 0.55) ? 'lead' : 'chase'; f.mind = 4 + this.rnd() * 5; } if (f.mode === 'chase' && far < 130) { f.mode = 'away'; f.mind = 2.4; }
      const s = Math.sin(this.t * 0.8 + f.seed); const c = Math.cos(this.t * 0.6 + f.seed * 2);
      if (f.kind === 'boss') to = [p.x + Math.sin(this.t * 0.09 + f.seed) * 620, 0, p.z - Math.cos(this.t * 0.09 + f.seed) * 620];
      else if (f.mode === 'lead') { const a = p.yaw + s * 0.45; to = [p.x + Math.sin(a) * 620, p.y + c * 70, p.z - Math.cos(a) * 620]; } // 내 앞에서 흔들며 달아난다
      else if (f.mode === 'away') to = [f.x + Math.sin(f.yaw + s) * 500, f.y + 90 * c, f.z - Math.cos(f.yaw + s) * 500]; else to = [p.x, p.y, p.z];
      const x = to[0] - f.x; const z = to[2] - f.z; const flat = Math.hypot(x, z) || 1; const off = wrap(Math.atan2(x, -z) - f.yaw); const rate = clamp(off * 2, -1, 1) * turn; f.yaw = wrap(f.yaw + rate * dt); f.bank = ease(f.bank, clamp(rate / turn, -1, 1) * (f.kind === 'boss' ? 0.08 : 1.1), 3, dt);
      const d0 = heading(f.yaw, 0); const floor = Math.max(this.land.ground(f.x, f.z), this.land.ground(f.x + d0[0] * 160, f.z + d0[2] * 160)) + (f.kind === 'boss' ? 170 : 60); const goal = f.kind === 'boss' ? Math.max(360, floor) : clamp(to[1], floor, 680); f.pitch = ease(f.pitch, clamp((goal - f.y) / Math.max(160, Math.min(flat, 400)), -0.7, 0.7), 1.8, dt);
      const speed = far > 1500 ? b.speed * 1.7 : f.mode === 'lead' && far > 500 ? b.speed * 0.72 : f.mode === 'lead' && far < 260 ? b.speed * 1.25 : b.speed; f.speed = ease(f.speed, speed, 1.4, dt); const d = heading(f.yaw, f.pitch); f.x += d[0] * f.speed * dt; f.y = Math.max(f.y + d[1] * f.speed * dt, floor - 45); f.z += d[2] * f.speed * dt;
    }
    if (dt > 0) f.v = [(f.x - old[0]) / dt, (f.y - old[1]) / dt, (f.z - old[2]) / dt]; this.attack(f, far, dt);
  }
  attack(f, far, dt) {
    const p = this.p; const hard = Math.min(1, this.wave / 14); f.wait -= dt; const shoot = (speed, spread, turnBy = 0, size = 1) => { const t = far / speed; const g = this.dir; const lead = 0.4 + hard * 0.45; let x = p.x + g[0] * p.speed * t * lead - f.x; const y = p.y + g[1] * p.speed * t * lead - f.y; let z = p.z + g[2] * p.speed * t * lead - f.z; const l = Math.hypot(x, y, z) || 1; const a = Math.atan2(x, -z) + turnBy; const h = Math.hypot(x, z); x = Math.sin(a) * h; z = -Math.cos(a) * h; const e = () => (this.rnd() - 0.5) * spread; this.bullets.push({ x: f.x, y: f.y + (f.kind === 'ship' ? 8 : 0), z: f.z, v: [(x / l + e()) * speed, (y / l + e()) * speed, (z / l + e()) * speed], life: 4, size }); };
    if (f.burst > 0) { f.tick -= dt; if (f.tick <= 0) { f.tick = 0.14; f.burst--; if (far < 1100) { shoot(300, 0.045); this.emit('foegun', { x: f.x, y: f.y, z: f.z }); } } return; } if (f.wait > 0) return;
    if (f.kind === 'boss') { f.wait = 2 - hard * 0.6; if (far < 1300) { f.count = (f.count ?? 0) + 1; if (f.count % 5 === 0) this.seek(f); else for (let i = -2; i <= 2; i++) shoot(215, 0.01, i * 0.15, 1.25); this.emit('foegun', { x: f.x, y: f.y, z: f.z }); } return; }
    if (f.kind === 'ship') { f.wait = 2.6 - hard; if (far < 1000) for (let i = 0; i < 3; i++) shoot(260, 0.09, 0, 1.3); return; }
    const facing = angle(heading(f.yaw, f.pitch), p.x - f.x, p.y - f.y, p.z - f.z) < 0.4; if (!facing || far > 850) { f.wait = 0.3; return; } const ace = f.kind === 'ace';
    if ((ace || this.wave >= 4) && far > 260 && this.rnd() < (ace ? 0.45 : 0.16) && !this.missiles.some((m) => !m.mine && !m.lost)) { this.seek(f); f.wait = 4; } else { f.burst = ace ? 6 : 4; f.tick = 0; f.wait = ace ? 1.6 : 2.6 + this.rnd(); }
  }
  /** 적의 미사일: 천천히 돌므로 구르거나 크게 꺾으면 놓친다 */
  seek(f) { this.missiles.push({ id: this.nextId++, mine: false, x: f.x, y: f.y - 4, z: f.z, d: heading(f.yaw, f.pitch), speed: 150, target: this.p, life: 7 }); this.emit('warn'); }

  fly(dt) {
    for (const s of this.shots) { s.life -= dt; s.x += s.v[0] * dt; s.y += s.v[1] * dt; s.z += s.v[2] * dt; for (const f of this.foes) if (!f.dead && this.touch(f, s, 5)) { s.life = 0; this.damage(f, GUN.damage, s); break; } }
    for (const s of this.bullets) { s.life -= dt; s.x += s.v[0] * dt; s.y += s.v[1] * dt; s.z += s.v[2] * dt; if (!this.over && gap(s, this.p) < 7 + s.size * 2) { s.life = 0; this.hurt(4 * s.size); } }
    for (const m of this.missiles) {
      m.life -= dt; m.speed = Math.min(m.mine ? MISSILE.speed : 235, m.speed + 420 * dt); const g = m.target; if (g && !g.dead && !m.lost) { const x = g.x - m.x; const y = g.y - m.y; const z = g.z - m.z; const l = Math.hypot(x, y, z) || 1; const a = angle(m.d, x, y, z); const k = Math.min(1, ((m.mine ? MISSILE.turn : 1.15) * dt) / (a || 1)); m.d = m.d.map((n, i) => n + ([x, y, z][i] / l - n) * k); const w = Math.hypot(...m.d); m.d = m.d.map((n) => n / w); if (!m.mine && a > 1.5) m.lost = true; }
      m.x += m.d[0] * m.speed * dt; m.y += m.d[1] * m.speed * dt; m.z += m.d[2] * m.speed * dt;
      if (m.mine) { for (const f of this.foes) if (!f.dead && this.touch(f, m, 14)) { m.life = 0; this.emit('boom', { x: m.x, y: m.y, z: m.z, size: 0.7 }); this.damage(f, MISSILE.damage, m); break; } } else if (!this.over && gap(m, this.p) < 15) { m.life = 0; this.emit('boom', { x: m.x, y: m.y, z: m.z, size: 0.7 }); this.hurt(20); }
      if (m.life > 0 && m.y < this.land.ground(m.x, m.z)) { m.life = 0; this.emit('boom', { x: m.x, y: m.y, z: m.z, size: 0.7, water: this.land.water(m.x, m.z) }); }
    }
    const live = (o) => o.life > 0; this.shots = this.shots.filter(live); this.bullets = this.bullets.filter(live); this.missiles = this.missiles.filter(live);
  }
  /** 닿았나. 요새와 군함은 길쭉해서 앞뒤로도 본다 */
  touch(f, s, more) { const r = FOES[f.kind].r + more; if (gap(f, s) < r) return true; const long = f.kind === 'boss' ? 62 : f.kind === 'ship' ? 26 : 0; if (!long) return false; const d = heading(f.yaw, 0); return [-1, 1].some((k) => Math.hypot(f.x + d[0] * long * k - s.x, f.y - s.y, f.z + d[2] * long * k - s.z) < r); }
  damage(f, n, at) {
    f.hp -= n; f.flash = 0.09; this.emit('hit', { x: at.x, y: at.y, z: at.z }); if (f.hp > 0 || f.dead) return; f.dead = true; const b = FOES[f.kind]; this.kills++; this.combo++; this.comboLeft = 5; const score = Math.round(b.score * (1 + Math.min(10, this.combo - 1) * 0.1)); this.score += score; this.emit('kill', { x: f.x, y: f.y, z: f.z, kind: f.kind, score, combo: this.combo }); this.emit('boom', { x: f.x, y: f.y, z: f.z, size: f.kind === 'boss' ? 3.4 : f.kind === 'ship' ? 1.8 : 1.2, water: f.kind === 'ship' });
    if (f.kind === 'boss' || f.kind === 'ace' || this.rnd() < 0.16) this.items.push({ id: this.nextId++, kind: this.rnd() < 0.6 ? 'repair' : 'ammo', x: f.x, y: f.y, z: f.z, life: 14 });
    if (!this.foes.some((o) => !o.dead)) { this.p.hp = Math.min(FLY.hp, this.p.hp + 22); this.p.missiles = MISSILE.most; this.score += 200 * this.wave; this.emit('clear', { n: this.wave }); }
  }
  collect(dt) { const p = this.p; for (const o of this.items) { o.life -= dt; const far = gap(o, p); const ground = this.land.ground(o.x, o.z) + 40; o.y = Math.max(ground, o.y - 9 * dt); if (far < 260) { const k = Math.min(1, (330 * dt) / far); o.x += (p.x - o.x) * k; o.y += (p.y - o.y) * k; o.z += (p.z - o.z) * k; } if (far < 26) { o.life = 0; if (o.kind === 'repair') p.hp = Math.min(FLY.hp, p.hp + 30); else { p.missiles = MISSILE.most; p.tank = 1; } this.emit('pick', { kind: o.kind }); } } this.items = this.items.filter((o) => o.life > 0); }
  hurt(n, ground = false) { const p = this.p; if (this.over || (!ground && p.roll > 0)) return; p.hp -= n; p.hurt = 0.35; this.emit('hurt', { n }); if (p.hp <= 0) { p.hp = 0; this.over = true; this.downAt = this.t; this.emit('down', { x: p.x, y: p.y, z: p.z }); this.emit('boom', { x: p.x, y: p.y, z: p.z, size: 1 }); } }
  /** 맞고 떨어지는 동안 */
  fall(dt) { const p = this.p; if (p.gone) return; p.pitch = ease(p.pitch, -0.7, 1.2, dt); p.bank += dt * 3.2; const d = this.dir; p.x += d[0] * p.speed * dt; p.y += d[1] * p.speed * dt; p.z += d[2] * p.speed * dt; if (p.y < this.land.ground(p.x, p.z)) { p.gone = true; this.emit('boom', { x: p.x, y: p.y, z: p.z, size: 2, water: this.land.water(p.x, p.z) }); } }
}
