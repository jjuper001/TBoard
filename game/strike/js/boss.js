// 보스: 무기를 하나씩 부술 수 있다. DOM 없음. 자리와 숫자는 data.js. 1판 철익은 Ironwing, 2~11판은 Giant가 bosses.js의 설계를 돌린다
import { IRONWING, CREW, STRAFE, DODGE, ALT, WHIP, BELLY, STEER, RAM } from './data.js?v=9b343815';
import { GIANTS, UNIT, seen } from './bosses.js?v=9b343815';
import { bend } from './stages.js?v=9b343815';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)); const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
class Boss {
  constructor(stage, data) {
    const hard = stage.scale(CREW.boss); Object.assign(this, { stage, data, hp: data.hp * hard, maxHp: data.hp * hard, u: 0, v: stage.H + data.enter, t: 0, stun: 0, gate: 0, bank: 0, flash: 0, nose: 2, entered: false, dead: false });
    /** 3D 장면이 시작되는 체력. 정해진 곳에서 앞뒤로 5%씩(10% 폭) 판마다 무작위 → 언제 나올지 모르게 에너지 바에도 표시하지 않는다 (사용자 요청 2026-12-31) */
    this.gates = data.gates.map((g) => g + (stage.rnd() - 0.5) * 0.1);
    this.parts = data.parts.map((p, i) => ({ ...p, part: true, hp: p.hp * hard, maxHp: p.hp * hard, big: p.hp > 600, dead: false, flash: 0, wait: 1 + (i % 5) * 0.45, yaw: 0, du: p.u, dv: p.v })); this.seat();
  }
  get home() { return this.stage.H - this.data.home; }
  /** 몸통 손상 단계 0~3 */
  get wounds() { return this.data.damage.filter((k) => this.hp < this.maxHp * k).length; }
  /** 부품의 화면 자리를 몸통에 맞춘다 */
  seat() { for (const p of this.parts) { p.u = this.u + p.du; p.v = this.v + p.dv; } }
  alive(kind) { return this.parts.filter((p) => p.kind === kind && !p.dead); }
  /** 미사일이 따라갈 수 있는 것 (위에서 안 보이는 shut은 빼고) */
  open() { if (!this.entered || this.dead) return []; const l = this.parts.filter((p) => !p.dead && !p.shut); return l.length ? l : [{ part: true, body: true, u: this.u, v: this.v, r: 14 }]; }
  tick(dt) { this.t += dt; this.stun = Math.max(0, this.stun - dt); this.flash = Math.max(0, this.flash - dt); for (const p of this.parts) p.flash = Math.max(0, p.flash - dt); }
  /** 3D에 있는 동안과 시점이 바뀌는 동안 */
  idle(dt) { this.tick(dt); this.sway(dt); this.seat(); }
  step(dt) {
    const s = this.stage; if (this.dead && this.data.finale) { this.crumble(dt); return; } if (this.dead) { this.t += dt; this.sink(dt); this.fall -= dt; if (this.fall <= 0) { this.fall = 0.17; const a = s.rnd() * 2 - 1; const [w, h] = this.wreckage; s.emit('boom', { u: this.u + a * w, v: this.v + (s.rnd() * 2 - 1) * h, size: 0.6 + s.rnd() * 0.8 }); } this.seat(); return; }
    if (!this.entered) { this.v = ease(this.v, this.home - 4, 1.7, dt); this.t += dt; this.seat(); if (this.v <= this.home || this.t > 3.4) { this.entered = true; this.t = 0; s.emit('fight'); } return; }
    this.tick(dt); this.sway(dt); this.v = ease(this.v, this.home, 2, dt); this.seat(); if (this.stun > 0 || s.over) return; this.fire(dt);
  }
  /** 총알 하나가 닿았나. 살아 있는 부품 위를 지나면 부품에, 아니면 몸통에 */
  touch(s) {
    if (!this.entered || this.dead) return false; const x = s.u - this.u; const y = s.v - this.v; const d = Math.abs(x); const from = this.data.front(d); if (from === null || y < from) return false; let ahead = false;
    for (const p of this.parts) { if (p.dead || p.shut || Math.abs(p.du - x) > p.r) continue; const l = p.long ?? 0; if (Math.abs(p.dv - y) < p.r + l) { this.hit(p, s.damage, s.by); this.stage.emit('hit', { u: s.u, v: s.v }); return true; } if (p.dv > y) ahead = true; }
    if (ahead || y < from + 10) return false; this.hit(null, s.damage, s.by); this.stage.emit('hit', { u: s.u, v: s.v }); return true;
  }
  /** 맞은 부품(없으면 몸통). 부품이 받은 피해는 몸통에도 간다 */
  hit(p, n, by) {
    if (this.dead || !this.entered) return; const s = this.stage; if (this.stun > 0) n *= 2; if (p?.body) p = null;
    if (p && !p.dead) this.hurtPart(p, n, by); else this.flash = 0.06;
    const gate = this.gates[this.gate]; this.hp -= n; if (gate && this.hp <= this.maxHp * gate) { this.hp = this.maxHp * gate; if (s.over || this.late?.()) return; this.three(this.gate++); return; } if (this.hp <= 0) this.die();
  }
  /** 3D로 피하는 동안 맞은 것: 무기와 몸통이 깎이지만 다음 체력 줄에서 멈춘다 */
  chip(n, by) { if (this.dead) return; const l = this.parts.filter((p) => !p.dead && !p.shut); if (l.length) this.hurtPart(l[Math.floor(this.stage.rnd() * l.length)], n, by); const gate = this.gates[this.gate]; this.hp = Math.max(gate ? this.maxHp * gate + 1 : 1, this.hp - n); this.flash = 0.05; }
  hurtPart(p, n, by) { const s = this.stage; p.hp -= n; p.flash = 0.07; if (p.hp > 0) return; p.dead = true; s.add(p.score, by); s.emit('break', { id: p.id, kind: p.kind, u: p.u, v: p.v, score: p.score, all: this.parts.every((q) => q.dead) }); s.emit('boom', { u: p.u, v: p.v, size: p.big ? 0.9 : 0.6 }); }
  blast(n, by) { if (this.dead || !this.entered || this.under) return; const l = this.parts.filter((p) => !p.dead && !p.shut); for (const p of l) if (this.stage.mode === 'boss') this.hit(p, (n * 2) / l.length, by); if (!l.length) this.hit(null, n, by); }
  die() { this.hp = 0; this.dead = true; this.fall = 0; const s = this.stage; s.mode = 'win'; s.left = this.data.finale ?? 4.2; s.score += this.data.score; s.wipe(); s.emit('kill', { u: this.u, v: this.v, score: this.data.score, kind: 'boss' }); }
}
export class Ironwing extends Boss {
  constructor(stage) { super(stage, IRONWING); this.wreckage = [70, 35]; }
  sway(dt) { const l = this.alive('engine'); const e = l.length / 4; const u = this.u; this.u = Math.sin(this.t * (0.32 + e * 0.26)) * 17; const lean = l.reduce((n, p) => n + Math.sign(p.du), 0); this.bank = ease(this.bank, clamp((this.u - u) / (dt || 1) / 40, -1, 1) * -0.16 - lean * 0.05, 2, dt); }
  sink(dt) { this.v -= 7 * dt; this.bank += dt * 0.05; }
  three(i) { this.stage.threeD(i ? 'wall' : 'missile'); }
  chest() { return [this.u * 0.8, 60]; }
  weak() { return []; }
  mouth(p) { return [p.u, p.v]; }
  fire(dt) {
    const s = this.stage; const fast = dt * (0.94 + this.gate * 0.2) * s.scale(CREW.pace); const blind = this.alive('canopy').length ? 0 : 0.35; const miss = () => (s.rnd() - 0.5) * blind; // 조종석이 부서지면 조준이 흐트러진다
    for (const t of this.parts) {
      if (t.dead) continue; const p = s.target(t); if (t.kind === 'turret') { t.yaw = Math.atan2(p.u - t.u, p.v - t.v) - Math.PI; t.wait -= fast; if (t.wait <= 0) { t.left = (t.left ?? 3) - 1; s.aim(t, 86, miss()); if (t.left > 0) t.wait = 0.16; else { t.left = 3; t.wait = 3 + s.rnd() * 0.9; t.who = null; } } }
      else if (t.kind === 'main') { t.yaw = Math.atan2(p.u - t.u, p.v - t.v) - Math.PI; t.wait -= fast; if (t.wait <= 0) { t.wait = 3.4; t.n = (t.n ?? 0) + 1; s.ring(t, 18 + this.gate * 3, 58, 'blue', t.n * 0.17); } }
    }
    // 포탑이 모두 부서지면 기수의 총이 나선다
    this.nose -= fast; if (this.nose <= 0) { const bare = !this.alive('turret').length && !this.alive('main').length; this.nose = bare ? 1.25 : 4.6; const q = { u: this.u, v: this.v - 50 }; const n = bare ? 3 : 2; for (let i = -n; i <= n; i++) s.aim(q, 74, i * 0.2 + miss(), 'amber'); }
  }
}
/** 회전: 기울임(bank, 앞뒤 축) → 젖힘(tip, 옆 축) → 돌아섬(turn, 위 축) */
export function rotate([x, y, z], turn = 0, tip = 0, bank = 0) { let c = Math.cos(bank); let s = Math.sin(bank); [x, y] = [x * c - y * s, x * s + y * c]; c = Math.cos(tip); s = Math.sin(tip); [y, z] = [y * c - z * s, y * s + z * c]; c = Math.cos(turn); s = Math.sin(turn); return [x * c + z * s, y, z * c - x * s]; }
/** 제자리에 선 보스(still)의 자세: 몸이 먼저 제 축으로 돌고, 눕히는 쪽은 늘 화면 기준이다. 거꾸로 하면(rotate) 눕힌 그림이 시곗바늘처럼 방향만 돌고 옆모습·뒷모습이 안 보인다 (사용자 의견 2026-12-31) */
export const stand = (v, turn = 0, tip = 0, bank = 0) => rotate(rotate(v, turn), 0, tip, bank);
/** 보스가 머무는 높이. 긴 화면에서는 위쪽 가까이(top = 화면 위에서 몸 가운데까지) */
export const homeOf = (data, H) => Math.max(H * data.home, H - (data.top ?? 118));
/** 2~11판의 보스: 설계(bosses.js) 한 덩어리로 돌아간다 */
export class Giant extends Boss {
  constructor(stage, data) {
    super(stage, { ...data, parts: data.parts.map((p) => ({ ...p, u: 0, v: 0, r: 6 })), front: null }); this.turn = 0; this.orbit = 0; this.unit = UNIT * data.scale; this.act = null; this.spins = []; this.pillars = []; this.clocks = data.moves.map((m) => ({ wait: m.first ?? 1.4 + stage.rnd() * 1.2, n: 0 })); this.wreckage = [data.form.size[1][0] * this.unit * 0.55, 60]; this.high = data.y; if (data.rail) { this.turn = Math.PI; this.v = stage.H * 1.25 - this.rearOf(data.form.size[0][2]); }
    for (const p of this.parts) { p.r = clamp(p.size * this.unit * seen(data.y), 5, 11); p.up = p.on ? this.parts.find((q) => q.id === p.on) : null; p.big = p.maxHp > 900; } this.long = (data.form.size[1][2] - data.form.size[0][2]) / 2; this.links = data.chain ? this.parts.filter((p) => p.kind === data.chain).sort((a, b) => a.at[2] - b.at[2]) : []; for (const p of this.links) p.link = true; /* 끝(꼬리) 칸부터 */ this.seat();
  }
  /** 남아 있는 몸의 뒤쪽 끝(모형 자리) */
  get rear() { const l = this.links.find((p) => !p.dead); const [lo, hi] = this.data.form.size; return !this.links.length ? lo[2] : l ? l.at[2] - (l.at[2] - lo[2] < 2 ? l.at[2] - lo[2] : 1.8) : this.data.engine?.rear ?? hi[2] - 4; }
  /** 칸이 모두 떨어지고 머리만 남았나 */
  get alone() { return this.links.length > 0 && this.links.every((p) => p.dead); }
  /** 끝 칸이 끊어질 때가 됐나 보고 떼어 낸다 */
  shed(by) {
    if (this.data.dwell) { if (!this.alone) this.hp = Math.max(this.hp, this.maxHp * (1 - this.data.last)); if (this.t - (this.tailAt ?? 0) < this.data.dwell) return; } /* 칸마다 제 무기를 쓸 시간은 준다 */ const total = this.links.length; for (let i = 0; i < total; i++) { const p = this.links[i]; if (p.dead) continue; const own = this.parts.filter((q) => q.up === p); const gone = (shut) => { const l = own.filter((q) => q.shut === shut); return l.length > 0 && l.every((q) => q.dead); }; if (this.hp > this.maxHp * (1 - ((i + 1) / (total + 1)) * (this.data.last ?? 0.95)) && !gone(true) && !gone(false)) return; p.dead = true; this.tailAt = this.t; for (const q of own) q.dead = true; const s = this.stage; s.add(p.score, by); s.emit('break', { id: p.id, kind: p.kind, u: p.u, v: p.v, score: p.score, all: this.parts.every((q) => q.dead) }); s.emit('boom', { u: p.u, v: Math.min(p.v, s.H - 6), size: 1 }); if (this.data.dwell) return; }
  }
  hit(p, n, by) { if (p?.link) { p.flash = 0.07; p = null; } super.hit(p, n, by); if (this.data.legs && !this.dead) this.lose(by); if (this.links.length && !this.dead) this.shed(by); }
  chip(n, by) { super.chip(n, by); if (this.links.length) this.shed(by); if (this.data.legs) this.lose(by); }
  /** 광선이 나오는 자리 */
  mouth(p) { if (p.len) { const q = this.muzzle(p); return [q.u, q.v]; } const m = this.data.muzzle?.[p.id]; return m && !p.deep ? this.spot(m) : [p.u, p.v]; }
  /** 모형의 앞뒤 자리 z가 화면에서 가운데보다 얼마나 위인가 (선로 위의 보스는 앞이 위) */
  rearOf(z) { return z * this.unit * seen(this.high); }
  /** 선로를 따라 휜 만큼: 모형의 z에 있는 칸이 가운데보다 옆으로 가 있는 길이 */
  sag(z) { if (!this.data.rail) return 0; const { plan, cam } = this.stage; const c = cam.z - this.v / seen(this.high); return bend(plan, c - z * this.unit) - bend(plan, c); }
  /** 그릴 때 세상을 얼마나 돌리나 (turn = 지금 그리는 몸의 방향). still은 몸이 세상에 서 있고 화면에서 돌아 보이고, circle은 화면에서 늘 우리를 보며 세상 쪽에서 몸을 돌린다. swing = 우리가 옆으로 나간 장면 */
  spin(turn, swing) { if (this.data.steer) return -this.orbit - Math.atan2(Math.sin(turn - this.turn), Math.cos(turn - this.turn)); /* 3D에서 몸이 돌면 세상도 함께(우리가 돈다) */ return this.data.whip ? -this.orbit : this.data.still ? -turn : (this.wheel ?? 0) - (swing ? turn - this.turn : 0); }
  /** 옆으로 나갈 때인가: 선로가 그 약점이 있는 쪽으로 휘고 있을 때. 처음에는 휘는 쪽을 고르고, 두 번째는 조금 기다린다 */
  get heading() { const { plan, cam } = this.stage; return bend(plan, cam.z - 260) < bend(plan, cam.z) ? 0 : 1; }
  late() { if (!this.data.rail || this.side === undefined || this.heading !== this.side) return false; this.asked ??= this.t; return this.t - this.asked < 5; }
  /** 물속에서 떠오르며 나타난다 */
  step(dt) { if (this.data.rail && !this.entered && !this.dead) { this.t += dt; this.sway(dt); this.seat(); if (this.v <= this.home + 6 || this.t > 4) { this.entered = true; this.t = 0; this.stage.emit('fight'); } return; } /* 열차는 들어올 때도 선로 위로 */ if (!this.data.rise || this.entered || this.dead) { super.step(dt); return; } const s = this.stage; const was = this.t; this.t += dt; const k = Math.min(1, this.t / 2.6); this.v = this.home + 20 * (1 - k); this.high = this.data.y - (1 - k) ** 2 * 95; this.seat(); if (!s.mirror && Math.floor(was * 7) !== Math.floor(this.t * 7) && k < 0.95) { const n = Math.floor(this.t * 7); s.emit('splash', { u: this.u + (n % 2 ? 1 : -1) * (12 + (n % 3) * 9), v: this.v + 80 - ((n * 47) % 160) }); } if (k >= 1) { this.entered = true; this.t = 0; this.high = this.data.y; s.emit('fight'); } }
  get home() { const { H } = this.stage; if (this.data.rail) return H * (0.04 + 0.08 * Math.sin(this.t * 0.4)) - this.rearOf(this.rear); if (this.data.path[0] === 'slide') { const k0 = this.unit * seen(this.high); const l = this.data.form.size[1][2] * k0; const back = this.rear * k0; const k = 0.5 - 0.5 * Math.cos((this.t / this.data.path[1]) * Math.PI * 2); return H * 0.12 + l + (Math.min(H * 0.12 + l, H * 0.62 + back) - (H * 0.12 + l)) * (this.entered ? k : 0); } return homeOf(this.data, H) - (this.lash?.k === 1 ? WHIP.lunge : 0); }
  /** 모형 자리 → 화면 자리 (높이와 기울기를 본다) */
  /** 모형의 점을 화면 쪽 자세로 */
  pose(at, turn = this.turn, tip = this.data.lean, bank = 0) { return (this.data.still ? stand : rotate)(at, turn, tip, bank); }
  spot(at) { const { unit } = this; const [x, y, z] = this.pose(at); const k = seen(this.high + y * unit); const k0 = seen(this.high); return [(this.u / k0 + x * unit + this.sag(at[2])) * k, (this.v / k0 - z * unit) * k]; }
  seat() { if (!this.unit) return; for (const p of this.parts) if (!p.deep) [p.u, p.v] = this.spot(p.at); }
  /** 물속에 숨어 있나: 숨은 동안은 안 맞고, 물 밑에서 물기둥만 올린다 */
  get under() { return (this.sunk ?? 0) > 0.55; }
  diving(dt) { const [every, long] = this.data.dive; const s = this.stage; const want = this.entered && !this.dead && !(this.stun > 0) && s.mode === 'boss' && s.k3 === 0 && this.t % every > every - long; const was = this.sunk ?? 0; this.sunk = clamp(was + (want ? dt : -dt) / 0.8, 0, 1); if ((was > 0.5) !== (this.sunk > 0.5)) { for (let i = 0; i < 6; i++) s.emit('spout', { u: this.u + Math.cos(i * 1.05) * 40, v: this.v + Math.sin(i * 1.05) * 34 }); if (want) s.rain(2 + Math.round(s.grade * 3)); } const k = this.sunk; this.high = this.data.y - k * k * (3 - 2 * k) * 120; }
  open() { if (this.under) return []; const l = super.open(); if (l[0]?.body) return l; const { H } = this.stage; const near = l.filter((p) => p.v < H - 4 && p.v > -H && (!p.lone || this.alone)); return near.length ? near : [{ part: true, body: true, u: this.u, v: Math.min(this.v, H - 20), r: 14 }]; }
  sway(dt) {
    if (this.data.circle && this.entered && this.stage.mode === 'boss' && this.stage.k3 === 0) this.wheel = (this.wheel ?? 0) + this.data.circle * dt * Math.min(1, this.t / 3); // 3D에 있는 동안은 멈춘다
    const [kind, a, w, b = 0, w2 = 0] = this.data.path; const { t } = this; const u = this.u; if (this.data.rail) { const { cam, plan, x0 } = this.stage; this.v = ease(this.v - (this.pushed ?? 0), this.home, 1.3, dt); this.ramming(dt); this.v += this.pushed; this.u = (x0 + bend(plan, cam.z - this.v / seen(this.high)) - cam.x) * seen(this.high); } else if (kind === 'slide') { this.v = ease(this.v, this.home, 3, dt); this.u = Math.sin(t * 0.21) * 9; } else { this.u = kind === 'dash' ? Math.sin(t * w) * a + Math.sin(t * w * 2.7) * a * 0.22 : Math.sin(t * w) * a; this.v += Math.cos(t * w2) * b * w2 * dt; }
    if (this.data.aims) this.looking(dt); if (this.data.cars && this.entered && !this.dead) { const last = this.links.find((p) => !p.dead)?.id ?? 'engine'; if (last !== this.tail) { this.tail = last; this.stage.emit('car', { name: this.data.cars[last], u: this.u, v: this.v }); } }
    if (this.data.dive) this.diving(dt); if (kind === 'weave' && !this.data.whip) this.turn = Math.cos(t * w) * 0.3; if (this.data.sky && kind !== 'spin') this.bank = ease(this.bank, clamp((this.u - u) / (dt || 1) / 60, -1, 1) * -0.4, 3, dt);
    if (this.data.whip) this.whipping(t); else if (this.data.steer) this.steering(dt); else if (this.data.still) { const k = Math.max(0, t - 1.2); this.turn = this.data.still * (k - 1.5 * (1 - Math.exp(-k / 1.5))); } this.sucks = Math.max(0, (this.sucks ?? 0) - dt); if (this.act && (this.act.t += dt) > (this.act.len ?? 2)) this.act = null; if (this.data.floor !== false && !this.data.sky && !this.data.water) { const { plan } = this.stage; const g = this.stage.floor(this.u, this.v); this.high = ease(this.high, typeof plan.open === 'number' ? g - this.data.form.size[0][1] * this.unit : this.data.y + g * 0.75 + (this.data.still ? Math.max(0, this.stage.pace - 8) * 0.9 : 0), 2.2, dt); /* 서 있는 보스는 땅이 멈추는 동안 위에서 내려앉는다: 건물이나 자동차 위를 끌려가지 않게 */ } // 너른 벌판에서는 발이 땅에 딱 닿게
  }
  /** 뒤쪽까지 돌아간 다음 몸을 돌리며 휘두르기. 시각만으로 정해져 모두의 화면에서 같다. orbit = 우리가 돌아간 만큼(세상), turn = 화면에서 보이는 몸의 방향 */
  whipping(t) {
    const k = Math.max(0, t - 1.2); const { go, warn, spin, back, rest, over } = WHIP; const T = go / this.data.still; const all = T + warn + spin + back + rest; const n = Math.floor(k / all); const p = k - n * all; const full = Math.PI * 2; const s = Math.min(1, p / T); const a = go * (s - Math.sin(s * full) / full * 0.6); const E = (q) => q * q * (3 - 2 * q); this.orbit = n * go + a; const was = this.lash?.k ?? null; this.lash = null; let turn = a;
    if (p >= T) { const q = p - T; if (q < warn) { turn = go + Math.sin(t * 46) * 0.025 * (q / warn); this.lash = { k: 0, ready: q / warn }; } else if (q < warn + spin) { const e = (q - warn) / spin; turn = go + (full + over - go) * E(e); this.lash = { k: 1, e }; } else turn = full + over * (1 - E(Math.min(1, (q - warn - spin) / back))); }
    const old = this.turn; this.turn = turn; if (this.stage.mode !== 'boss' || this.stage.k3 > 0 || !this.entered || this.dead) return; const l = this.lash; if (l && was === null) this.stage.emit('whip', {}); if (l?.k === 1 && was === 0) this.stage.emit('lash', { u: this.u, v: this.v });
    if (l?.k === 1 && was === 1) for (const q of this.stage.judged) { const du = q.u - this.u; const dv = q.v - this.v; const g = ((Math.atan2(du, -dv) - old) % full + full) % full; if (g < Math.max(0, turn - old) && Math.hypot(du, dv) < this.long2) this.stage.hurt(q); }
  }
  /** 화면 옆 끝으로 미는 만큼 우리가 보스 둘레를 돈다. orbit = 우리가 돌아간 만큼, face = 보스가 보고 있는 쪽, turn = 화면에서 보이는 몸의 방향(0이면 우리를 본다) */
  steering(dt) {
    const s = this.stage; if (s.mode !== 'boss' || s.k3 > 0 || !this.entered || this.dead) { this.lash = null; this.swung = null; this.turn = Math.atan2(Math.sin(this.turn), Math.cos(this.turn)); this.face = this.orbit - this.turn; return; }
    const K = STEER; const before = this.turn; const beams = s.rays.filter((r) => r.part >= 0); const aiming = this.snap || beams.some((r) => r.t < r.warn); /* 광선은 앞으로만 쏜다: 쏘기 전에 우리 쪽으로 휙 돌아선다 (사용자 요청 2027-01-01) */ const ride = () => { const d = Math.atan2(Math.sin(this.turn - before), Math.cos(this.turn - before)); for (const r of beams) r.a -= d; /* 나가는 동안은 몸과 함께 돈다 */ };
    const list = s.alive; const push = list.reduce((n, p) => n + Math.sign(p.u) * clamp((Math.abs(p.u) - K.edge) / (K.full - K.edge), 0, 1), 0) / (list.length || 1); const o = this.swung; this.rate = ease(this.rate ?? 0, o && o.t > K.warn ? 0 : -push * K.rate, 4, dt); this.orbit += this.rate * dt; this.face ??= 0; this.calm = Math.max(0, (this.calm ?? 0) - dt);
    if (o) { this.swinging(dt, o); return; } let turn = Math.atan2(Math.sin(this.orbit - this.face), Math.cos(this.orbit - this.face)); if (aiming) { turn -= clamp(turn, -K.snap * dt, K.snap * dt); if (Math.abs(turn) < 0.06) this.snap = false; } else if (this.stun <= 0 && !beams.length && Math.abs(push) < 0.15) turn -= clamp(turn, -K.follow * dt, K.follow * dt); this.turn = turn; this.face = this.orbit - turn; this.lash = null; ride(); if (aiming || beams.length) { this.bored = 0; return; }
    this.bored = Math.abs(turn) > K.side ? (this.bored ?? 0) + dt : 0; if (s.mirror || this.stun > 0 || this.calm > 0 || (Math.abs(turn) < K.behind && this.bored < K.bored)) return;
    this.swung = { t: 0, x: 0, d: 0 }; this.bored = 0; if (this.data.steer === 'tail') this.play('TailStretch', K.warn + K.spin + K.back); s.emit('whip', { who: this.data.steer }); this.swinging(0, this.swung);
  }
  /** 뒤로 간 우리에게 꼬리(전갈)나 팔(거신)을 휘두르며 돌아선다. at = 휘두르는 것이 가리키는 쪽(0이 우리) */
  swinging(dt, o) {
    const K = STEER; const s = this.stage; const full = Math.PI * 2; const tail = this.data.steer === 'tail'; const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); const back = tail ? Math.PI : 0; const E = (q) => q * q * (3 - 2 * q); const was = o.t; o.t += dt; if (!o.d) { o.x = wrap(this.turn + back); o.d = o.x > 0 ? -1 : 1; if (!tail && Math.abs(o.x) > 3) o.x = -o.d * Math.abs(o.x); }
    const from = tail ? -o.d * K.wind : o.x - o.d * 0.3; const to = tail ? o.d * Math.PI : o.d * K.over; const old = o.at ?? o.x; let at; if (o.t < K.warn) { at = o.x + (from - o.x) * E(o.t / K.warn) + Math.sin(this.t * 46) * 0.02; this.lash = { k: 0, ready: o.t / K.warn, from, to, at }; } else if (o.t < K.warn + K.spin) { const e = (o.t - K.warn) / K.spin; at = from + (to - from) * E(e); this.lash = { k: 1, e, from, to, at }; } else { const e = Math.min(1, (o.t - K.warn - K.spin) / K.back); at = tail ? to : to * (1 - E(e)); this.lash = null; }
    o.at = at; this.turn = at - back; this.face = this.orbit - this.turn; if (was < K.warn && o.t >= K.warn) s.emit('lash', { u: this.u, v: this.v });
    if (this.lash?.k === 1) for (const q of s.judged) { const du = q.u - this.u; const dv = q.v - this.v; if (Math.hypot(du, dv) > this.long2) continue; const a = Math.atan2(du, -dv); const [lo, hi] = [Math.min(old, at), Math.max(old, at)]; const n = Math.ceil((lo - a) / full); if (a + n * full <= hi) s.hurt(q); }
    if (o.t >= K.warn + K.spin + K.back) { this.swung = null; this.calm = K.rest; this.turn = wrap(this.turn); this.face = this.orbit - this.turn; }
  }
  /** 휘두른 다리가 닿는 길이 */
  get long2() { return homeOf(this.data, this.stage.H) + this.stage.H * WHIP.reach; }
  /** 지금까지 떨어져 나간 다리의 이름 */
  get lost() { return (this.data.legs ?? []).filter(([, k]) => this.hp <= this.maxHp * k).map(([n]) => n); }
  /** 새로 떨어져 나간 다리: 거기 달린 포탑도 함께 */
  lose(by) { const l = this.lost; for (const n of l.slice(this.gone ?? 0)) { const q = this.parts.find((p) => p.on === n || p.id === n.replace('leg', 'turret')); if (q && !q.dead) super.hurtPart(q, 1e9, by); this.stage.score += 1500; this.stage.emit('legoff', { id: n, u: q?.u ?? this.u, v: q?.v ?? this.v }); } this.gone = l.length; }
  /** 마지막 기관차의 최후: 앞뒤로 잇달아 터지고, 선로를 벗어나며 달아올랐다가(넘어짐), 한 번에 크게 터진다 */
  crumble(dt) {
    const s = this.stage; this.t += dt; const age = this.data.finale - s.left; this.sway(dt); this.bank = Math.sin(age * 23) * 0.05 * Math.min(1, age) + Math.max(0, age - 2.6) ** 2 * 0.09; this.seat(); if (s.left <= 1.5) { if (!this.gone2) { this.gone2 = true; const [u, v] = this.spot([0, 0, (this.rear + this.data.engine.front) / 2]); s.emit('finale', { u, v: Math.min(v, s.H * 0.5), y: this.high }); } return; }
    this.fall -= dt * (1 + age * 0.55); if (this.fall > 0) return; this.fall = 0.16; const z = this.rear + s.rnd() * (this.data.engine.front - this.rear); const [u, v] = this.spot([(s.rnd() - 0.5) * 2.2, 0.6, z]); s.emit('boom', { u, v: Math.min(v, s.H - 8), size: 0.7 + s.rnd() * 0.9 + age * 0.12 }); this.fall = Math.max(0.05, 0.2 - age * 0.03);
  }
  /** 가라앉거나 떨어진다 */
  sink(dt) { this.v -= 5 * dt; this.deep = (this.deep ?? 0) + dt * (this.data.sky ? 26 : 9); this.bank += dt * 0.07; }
  touch(s) {
    if (!this.entered || this.dead || this.under) return false; const k = this.unit * seen(this.high); const x = s.u - this.u; let from; if (this.data.rail) { const z = (s.v - this.v) / k; from = this.v + this.rearOf(this.rear); if (s.v < from || Math.abs(s.u - this.spot([0, 0, z])[0]) > (z > (this.data.engine?.rear ?? 99) ? 1.02 : 0.95) * k) return false; } else if (this.data.whip) { const R = 1.9 * k; if (Math.abs(x) > R) return false; from = this.v - Math.sqrt(R * R - x * x); if (s.v < from) return false; } else if (this.data.still && !this.data.lean) { /* 납작 엎드린 보스: 돌아선 몸의 발자국 안인가 */ const [[, , lz], [hx, , hz]] = this.data.form.size; const c = Math.cos(this.turn); const n = Math.sin(this.turn); const inside = (y) => { const X = x / k; const Z = -(y - this.v) / k; const a = X * c - Z * n; const b = Z * c + X * n; return Math.abs(a) < hx * (b > 1 ? 0.9 : 0.42) && b > lz * 0.72 && b < hz * 0.8; }; if (!inside(s.v)) return false; from = inside(s.v - 10) ? -1e9 : s.v; } else if (this.data.still) { const [[lx, , lz], [hx, hy, hz]] = this.data.form.size; const wide = (Math.abs(Math.cos(this.turn)) * (hx - lx) + Math.abs(Math.sin(this.turn)) * (hz - lz)) * 0.35; const Z = -(s.v - this.v) / k; const long = hy * Math.sin(Math.abs(this.data.lean)); from = s.v - 12; if (Math.abs(x / k) > wide || Z > 1.2 || Z < -long * 0.85) return false; } else { const [first, list] = this.data.form.edge; const at = (dx) => list[Math.round(dx / k / 0.2) - first]; const z = Math.max(at(x) ?? -99, at(x + 5) ?? -99, at(x - 5) ?? -99); from = this.v - z * k; if (z < -90 || s.v < this.v - z * k * (this.data.lean ? 0.8 : 1)) return false; } let ahead = false;
    for (const p of this.parts) { if (p.dead || p.shut || p.deep || (p.lone && !this.alone) || Math.abs(p.u - s.u) > p.r) continue; if (Math.abs(p.v - s.v) < p.r) { this.hit(p, s.damage, s.by); this.stage.emit('hit', { u: s.u, v: s.v }); return true; } if (p.v > s.v && p.v < this.stage.H) ahead = true; }
    if (ahead || s.v < from + 10) return false; this.hit(null, s.damage, s.by); this.stage.emit('hit', { u: s.u, v: s.v }); return true;
  }
  /** 기관차가 급히 멈추며 뒤의 우리를 들이받는다. pushed = 밀려 내려온 만큼 */
  ramming(dt) {
    const o = this.slam; this.pushed = 0; if (!o) return; const K = RAM; const s = this.stage; if (s.mode !== 'boss' || this.dead) { this.slam = null; return; } o.t += dt; const t = o.t - K.warn; const E = (q) => q * q * (3 - 2 * q); const far = -(this.v + this.rearOf(this.rear) + s.H * K.reach); if (t > 0) this.pushed = far * (t < K.out ? E(t / K.out) : t < K.out + K.hold ? 1 : Math.max(0, 1 - E(Math.min(1, (t - K.out - K.hold) / K.back)))); if (t > K.out + K.hold + K.back) { this.slam = null; return; }
    if (t > 0 && t < K.out + K.hold) { if (t - dt <= 0) s.emit('lash', { u: this.u, v: this.v }); const from = this.v + this.pushed + this.rearOf(this.rear); for (const q of s.judged) if (q.v > from - 5 && Math.abs(q.u - this.spot([0, 0, this.rear])[0]) < this.unit * seen(this.high) * 1.02) s.hurt(q); }
  }
  /** 겨누는 포탑들(aims): 저마다 나를 향해 돌고, 총알은 총신이 가리키는 쪽으로 총구에서 나간다 (사용자 의견 2027-01-01 "포탑에서 공격하는 것도 아니고 … 아무 대서나 총일이 나와") */
  looking(dt) { const s = this.stage; const full = Math.PI * 2; this.parts.forEach((t, i) => { if (!t.len || t.dead) return; const ray = s.rays.find((o) => o.part === i); const p = s.target(t); const to = ray ? ray.a : Math.atan2(p.u - t.u, p.v - t.v); t.look ??= Math.PI; const d = ((to - t.look + Math.PI) % full + full) % full - Math.PI; t.look += ray ? d : clamp(d, -3.4 * dt, 3.4 * dt); }); }
  muzzle(t) { if (!t.len) return t; const L = t.len * this.unit * seen(this.high); return { u: t.u + Math.sin(t.look) * L, v: t.v + Math.cos(t.look) * L, who: t.who }; }
  /** 부품 하나가 쏜다 */
  gun(t, m, a) { this.stage.aim(this.muzzle(t), m.speed, a, m.color, m.r, t.len ? t.look : null); }
  /** 큰 부품이 부서지면 거기 달린 것도 함께 */
  hurtPart(p, n, by) { if (p.link) { p.flash = 0.07; return; } super.hurtPart(p, n, by); if (p.dead && this.links.length) this.shed(by); if (p.dead) for (const q of this.parts) if (q.up === p && !q.dead) { q.hp = 0; super.hurtPart(q, 1, by); } }
  three(i) { if (this.data.rail) { i = this.side === undefined ? this.heading : 1 - this.side; this.side ??= i; } const r = this.data.rounds[i]; this.stage.threeD(r.how, r); if (r.act) this.play(r.act, 9e9); }
  play(name, len) { const l = this.data.form.anims[name]; this.act = { name, t: 0, len: len ?? l ?? 2 }; }
  // ───── 3D에서의 자세와 약점 ─────
  /** 발이 닿은 땅의 높이 */
  get ground() { return this.high + this.data.form.size[0][1] * this.unit; }
  /** 3D에서 나는 높이: 하늘 보스는 그대로, 물 위는 낮게, 땅 위는 언덕에 안 닿게 */
  get base() { const d = this.data; const show = this.stage.k3 > 0 ? this.stage.round?.show : null; if (show?.base) return show.base; return d.sky ? ALT : d.base ?? STRAFE.base; }
  /** 3D에서 보스의 가운데(카메라 앞의 나는 자리 기준)와 자세 */
  stance(r = this.stage.round, t = r?.t ?? 0) {
    const d = this.data; const show = r?.show ?? {}; const base = this.base; if (r?.how === 'belly') return { c: [0, this.ground - base + BELLY.foot * BELLY.unit, -BELLY.R], turn: r.face ?? 0, tip: 0, unit: BELLY.unit, base }; const crack = r?.how === 'crack'; const unit = UNIT * (d.deepScale && show.how && d.deep ? d.deepScale : d.scale) * (show.grow ?? 1); const front = d.engine?.rear ?? d.form.size[1][2]; /* 약점은 칸에만 있다 */ const along = crack && show.slide ? ((front + this.rear) / 2 + ((t / STRAFE.time) * 2 - 1) * ((front - this.rear) / 2) * show.slide) * unit : 0; const slide = along ? -along * Math.sin(show.turn) : crack ? Math.sin(t * 0.5) * 12 : this.u * 0.8;
    const up = crack ? (show.up ?? (show.view === 'U' ? 4 : d.sky ? 6 : this.high - base)) : d.sky ? 52 : this.high - base + 8; return { c: [slide, up + Math.sin(this.t * 1.1) * 2, -(r?.far ?? DODGE.far) - (show.view === 'U' ? 20 : 0) - (along ? along * Math.cos(show.turn) : 0)], turn: (show.turn ?? 0) + (show.orbit ? show.orbit[0] * Math.sin(t * show.orbit[1]) : 0), tip: show.tip ?? 0, unit, base };
  }
  chest() { const { c } = this.stance(); return [c[0], clamp(c[1] + 6, -45, 70)]; }
  /** 이번 3D에서 부술 약점들의 자리 */
  weak(r, t) { const s = this.stance(r, t); const pick = this.data.rounds[r.no]?.pick ?? (() => false); return this.parts.filter((p) => p.shut && !!p.deep === !!this.data.deep && pick(p)).map((p) => { const [x, y, z] = this.pose(p.at, s.turn, s.tip); let X = s.c[0] + x * s.unit; const Y = s.c[1] + y * s.unit; if (!r.show.swing) return { p, x: X, y: Y }; let Z = s.c[2] + r.far + z * s.unit; const dx = this.sag(p.at[2]); if (dx) { const [a, , b] = rotate([dx, 0, 0], s.turn - this.turn); X += a; Z += b; } /* 앞뒤로 깊은 보스: 가까운 것은 벌어지고 먼 것은 모여 보이는 자리로 (눈까지의 거리와 높이는 scene.js의 카메라) */ const eye = r.show.eye; const D = r.far + (eye ? 0 : 150); const k = D / Math.max(40, D - Z); return { p, flat: eye ? undefined : Y, x: X * k, y: eye ? Y - 19.5 * (k - 1) : 31 + (Y - 31) * k }; }); }
  // ───── 쏘기 ─────
  fire(dt) {
    if (this.sunk > 0.05) return; const s = this.stage; const fast = dt * (0.94 + this.gate * 0.16) * s.scale(CREW.pace) * s.rate; for (const p of s.players) p.was = p.was === undefined ? p.u : p.was + (p.u - p.was) * Math.min(1, dt * 2); const seen2 = (p) => p.v < s.H - 4 && p.v > -s.H * 0.5 && Math.abs(p.u) < 100; const live = this.parts.filter((p) => !p.dead && !p.shut && !p.deep);
    this.data.moves.forEach((m, i) => {
      const c = this.clocks[i]; if ((m.gate ?? 0) > this.gate || !!m.alone > this.alone || (this.slam && m.do !== 'shoot')) return; const guns = m.kind ? live.filter((p) => p.kind === m.kind && seen2(p)) : null; if (guns && !guns.length) return; let more = 1; if (m.by) { const all = this.parts.filter((p) => p.kind === m.by); const left = all.filter((p) => !p.dead).length; if (!left) return; more = left / all.length; }
      if (m.do === 'shoot') { for (const t of guns) { t.wait -= fast; if (t.wait > 0) continue; t.left = (t.left ?? m.burst) - 1; for (const a of m.spread ?? [0]) this.gun(t, m, a); if (t.left > 0) t.wait = m.gap; else { t.left = m.burst; t.wait = m.every * (0.85 + s.rnd() * 0.35) * (0.6 + guns.length * 0.09); t.who = null; if (m.act && !this.act) this.play(m.act); } } return; }
      c.wait -= fast; if (c.wait > 0) return; if (m.do === 'ray' && this.data.steer && guns) { if (this.swung) return; if (Math.abs(this.turn) > 0.12) { this.snap = true; return; } } c.n++; c.wait = m.every; const from = () => { if (guns) return guns[c.n % guns.length]; const [u, v] = this.spot([m.at?.[0] ?? 0, 0, m.at?.[1] ?? 0]); return { u, v }; }; if (m.act) this.play(m.act);
      if (m.do === 'turns' || m.do === 'fan') { const t = from(); const n = m.fan + (m.more ? Math.min(m.more, this.gate) : 0); if (m.do === 'turns') c.wait = m.every * (1 + (1 - Math.min(1, guns.length / 4)) * 0.8); for (let k = -n; k <= n; k++) this.gun(t, m, k * m.step); if (t.who !== undefined) t.who = null; }
      else if (m.do === 'ring') { for (const t of guns ? guns.slice(0, 2) : [from()]) s.ring(t, m.n + this.gate * 2, m.speed, m.color ?? 'blue', c.n * 0.17); }
      else if (m.do === 'spiral') this.spins.push({ m, from: guns ? from() : null, t: 0, beat: 0, a: s.rnd() * 6.28, dir: c.n % 2 ? 1 : -1 });
      else if (m.do === 'pillar') this.pillars.push(...this.links.filter((p) => !p.dead).reverse().map((from, k) => ({ from, m, wait: 0.55 + k * 0.27 })));
      else if (m.do === 'rain') { const own = this.parts.filter((p) => !p.dead && !p.shut && (m.kind ? p.kind === m.kind : m.by ? p.kind === m.by : false)); const q = own.length ? own[Math.floor(s.rnd() * own.length)] : null; const g = q && this.muzzle(q); const from = [q ? g.u : this.u, Math.min(q ? g.v : this.v, s.H + 20), this.high + 6]; s.emit('mortar', { u: from[0], v: from[1], y: null }); s.rain(Math.max(1, Math.round((m.n + s.grade * 2) * more)), { r: m.r, stay: m.stay, from }); s.emit('launch', { u: this.u, v: Math.min(this.v, s.H - 10) }); }
      else if (m.do === 'ram') { this.slam = { t: 0 }; s.emit('ram', {}); }
      else if (m.do === 'torpedo') s.torpedoes(this.parts.filter((p) => p.kind === m.by && !p.dead));
      else if (m.do === 'ray') { const list = guns ? guns.sort((a, b) => a.v - b.v).slice(0, m.count ?? 9) : Array.from({ length: m.count ?? 1 }, () => from()); list.forEach((t, k) => { const p = s.target(t); const [mu, mv] = t.id ? this.mouth(t) : [t.u, t.v]; const to = Math.atan2(p.u - mu, p.v - mv); const side = k % 2 ? 1 : -1; const a = m.aim === 'player' ? to + (list.length > 1 ? side * 0.5 : side * 0.3) : m.aim === 'out' ? Math.atan2(t.u - this.u, t.v - this.v) : Math.PI + (t.u > this.u ? 1 : -1) * 0.12; s.ray({ part: guns ? this.parts.indexOf(t) : -1, u: mu, v: mv, a, turn: m.turn * (m.aim === 'out' ? 1 : m.aim === 'player' ? -side : t.u > this.u ? 1 : -1) * (c.n % 2 || m.aim === 'player' ? 1 : -1), warn: m.warn, hold: m.hold, w: m.w, color: m.color }); if (t.who !== undefined) t.who = null; }); }
      else if (m.do === 'curtain') { const hole = [s.rnd() * 60 - 72, s.rnd() * 60 + 12]; for (let u = -92; u <= 92; u += 11.5) if (hole.every((h) => Math.abs(u - h) > 17)) s.bullet({ u, v: s.H * 0.9 }, Math.PI, m.speed, 'blue', 3.8); }
      else if (m.do === 'pull') { this.sucks = m.hold; s.emit('charge', {}); }
    });
    for (const q of this.spins) { q.t += dt; q.beat -= dt; if (q.beat > 0) continue; q.beat += q.m.beat; q.a += q.m.step * q.dir; const f = q.from?.dead ? null : q.from ?? (() => { const [u, v] = this.spot([q.m.at[0], 0, q.m.at[1]]); return { u, v }; })(); if (!f) { q.t = 99; continue; } const g = q.from ? this.muzzle(f) : f; for (let k = 0; k < q.m.arms; k++) s.bullet(g, q.a + (k / q.m.arms) * Math.PI * 2, q.m.speed, q.m.color ?? 'red'); } this.spins = this.spins.filter((q) => q.t < q.m.hold);
    for (const q of this.pillars) { if ((q.wait -= dt) > 0) continue; if (!q.from.dead && q.from.v < s.H) { for (let k = 0; k < q.m.n; k++) s.bullet(q.from, (k / q.m.n) * Math.PI * 2 + q.from.at[2], q.m.speed * (k % 2 ? 0.75 : 1.1), k % 2 ? 'red' : 'amber', 3.6); s.emit('ray', { u: q.from.u, v: q.from.v, soft: true }); } } this.pillars = this.pillars.filter((q) => q.wait > 0);
    // 무기가 거의 부서지면 몸통이 나선다
    this.nose -= fast; if (this.nose <= 0) { this.nose = 1.5; if (live.length < 3) for (let k = -3; k <= 3; k++) s.aim({ u: this.u, v: Math.min(this.v, s.H * 0.7) }, 74, k * 0.19 + Math.sin(this.t) * 0.12, 'red'); }
  }
}
export const BOSSES = { ironwing: Ironwing, ...Object.fromEntries(Object.entries(GIANTS).map(([k, d]) => [k, class extends Giant { constructor(stage) { super(stage, d); } }])) };
