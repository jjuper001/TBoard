// 보스: 무기를 하나씩 부술 수 있다. DOM 없음. 자리와 숫자는 data.js. 새 보스는 Boss를 이어받아 fire(무엇을 쏘나)와 three(체력 줄마다 어떤 3D)만 정한다
import { IRONWING, DRAGON, SPOUT, CREW } from './data.js?v=c8ab79b4';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)); const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
class Boss {
  constructor(stage, data) {
    const hard = stage.scale(CREW.boss); Object.assign(this, { stage, data, hp: data.hp * hard, maxHp: data.hp * hard, u: 0, v: stage.H + data.enter, t: 0, stun: 0, gate: 0, bank: 0, flash: 0, nose: 2, entered: false, dead: false });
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
    const s = this.stage; if (this.dead) { this.t += dt; this.sink(dt); this.fall -= dt; if (this.fall <= 0) { this.fall = 0.17; const a = s.rnd() * 2 - 1; const [w, h] = this.wreckage; s.emit('boom', { u: this.u + a * w, v: this.v + (s.rnd() * 2 - 1) * h, size: 0.6 + s.rnd() * 0.8 }); } this.seat(); return; }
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
    const gate = this.data.gates[this.gate]; this.hp -= n; if (gate && this.hp <= this.maxHp * gate) { this.hp = this.maxHp * gate; if (s.over) return; this.three(this.gate++); return; } if (this.hp <= 0) this.die();
  }
  /** 3D로 피하는 동안 맞은 것: 무기와 몸통이 깎이지만 다음 체력 줄에서 멈춘다 */
  chip(n, by) { if (this.dead) return; const l = this.parts.filter((p) => !p.dead && !p.shut); if (l.length) this.hurtPart(l[Math.floor(this.stage.rnd() * l.length)], n, by); const gate = this.data.gates[this.gate]; this.hp = Math.max(gate ? this.maxHp * gate + 1 : 1, this.hp - n); this.flash = 0.05; }
  hurtPart(p, n, by) { const s = this.stage; p.hp -= n; p.flash = 0.07; if (p.hp > 0) return; p.dead = true; s.add(p.score, by); s.emit('break', { id: p.id, kind: p.kind, u: p.u, v: p.v, score: p.score, all: this.parts.every((q) => q.dead) }); s.emit('boom', { u: p.u, v: p.v, size: p.big ? 0.9 : 0.6 }); }
  blast(n, by) { if (this.dead || !this.entered) return; const l = this.parts.filter((p) => !p.dead && !p.shut); for (const p of l) if (this.stage.mode === 'boss') this.hit(p, (n * 2) / l.length, by); if (!l.length) this.hit(null, n, by); }
  die() { this.hp = 0; this.dead = true; this.fall = 0; const s = this.stage; s.mode = 'win'; s.left = 4.2; s.score += this.data.score; s.wipe(); s.emit('kill', { u: this.u, v: this.v, score: this.data.score, kind: 'boss' }); }
}
export class Ironwing extends Boss {
  constructor(stage) { super(stage, IRONWING); this.wreckage = [70, 35]; }
  sway(dt) { const l = this.alive('engine'); const e = l.length / 4; const u = this.u; this.u = Math.sin(this.t * (0.32 + e * 0.26)) * 17; const lean = l.reduce((n, p) => n + Math.sign(p.du), 0); this.bank = ease(this.bank, clamp((this.u - u) / (dt || 1) / 40, -1, 1) * -0.16 - lean * 0.05, 2, dt); }
  sink(dt) { this.v -= 7 * dt; this.bank += dt * 0.05; }
  three(i) { this.stage.threeD(i ? 'wall' : 'missile'); }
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
/** 해룡: 큰 포 넷이 번갈아 부채꼴로, 작은 포는 연달아, 발사구의 유도탄은 물기둥으로 떨어진다. 옆구리 발사구는 3D에서만 부순다 */
export class Dragon extends Boss {
  constructor(stage) { super(stage, DRAGON); this.turnOf = 0; this.salvo = 2; this.rain = 3.2; this.helm = 4; this.wreckage = [16, 70]; }
  sway() { this.u = Math.sin(this.t * 0.42) * 34; this.v += Math.cos(this.t * 0.6) * 0.03; this.bank = Math.sin(this.t * 1.1) * 0.03; }
  sink(dt) { this.v -= 4 * dt; this.bank += dt * 0.09; this.deep = (this.deep ?? 0) + dt * 5; }
  three(i) { this.stage.threeD('strafe', i ? 'R' : 'L'); }
  fire(dt) {
    const s = this.stage; const fast = dt * (1 + this.gate * 0.25) * s.scale(CREW.pace); const main = this.alive('main'); for (const t of main) { const p = s.target(t); t.yaw = Math.atan2(p.u - t.u, p.v - t.v) - Math.PI; }
    this.salvo -= fast; if (this.salvo <= 0 && main.length) { const t = main[(this.turnOf++) % main.length]; this.salvo = 1.15 + (4 - main.length) * 0.35; const n = 1 + Math.min(1, this.gate); for (let i = -n; i <= n; i++) s.aim(t, 68, i * 0.17, 'amber', 4.4); t.who = null; }
    for (const t of this.alive('gun')) { const p = s.target(t); t.yaw = Math.atan2(p.u - t.u, p.v - t.v) - Math.PI; t.wait -= fast; if (t.wait <= 0) { t.left = (t.left ?? 4) - 1; s.aim(t, 92); if (t.left > 0) t.wait = 0.13; else { t.left = 4; t.wait = 4.2 + s.rnd() * 1.2; t.who = null; } } }
    // 물기둥: 살아 있는 발사구만큼. 지휘탑이 살아 있으면 가는 쪽을 미리 노린다
    this.rain -= fast; const l = this.alive('launcher').length; if (this.rain <= 0 && l) { this.rain = 6; const smart = this.alive('bridge').length; const all = s.alive; const n = Math.ceil(l / 3) + all.length; for (let i = 0; i < n; i++) { const p = all[i]; s.spout(p ? p.u + (smart ? clamp((p.u - (p.was ?? p.u)) * 0.5, -22, 22) : 0) : (s.rnd() * 2 - 1) * 82, p ? p.v : -s.H * (0.15 + s.rnd() * 0.7), i * 0.16); } s.emit('launch', { u: this.u, v: this.v }); } for (const p of s.players) p.was = p.was === undefined ? p.u : p.was + (p.u - p.was) * Math.min(1, dt * 2);
    this.helm -= fast; const b = this.alive('bridge')[0]; if (b && this.helm <= 0) { this.helm = 6; this.n = (this.n ?? 0) + 1; s.ring(b, 20 + this.gate * 4, 56, 'blue', this.n * 0.2); }
    // 포가 모두 부서지면 용 머리가 불을 뿜는다
    this.nose -= fast; if (this.nose <= 0) { const bare = !main.length && !this.alive('gun').length; this.nose = bare ? 1.5 : 5; const q = { u: this.u, v: this.v - 70 }; const n = bare ? 3 : 2; for (let i = -n; i <= n; i++) s.aim(q, 74, i * 0.19 + (bare ? Math.sin(this.t) * 0.12 : 0), 'red'); }
  }
}
export const BOSSES = { ironwing: Ironwing, dragon: Dragon }; export { SPOUT };
