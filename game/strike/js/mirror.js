// 여럿이 할 때 참가한 사람의 화면. 판은 여는 사람 기기에서 돌고(rules.js의 Stage), 여기서는 받은 상태를 그 자리에서 이어 돌린다. DOM·네트워크 없음
// - 총알·적·보스는 움직이는 법이 정해져 있어서, 소식이 1초에 몇 번뿐이어도 같은 규칙으로 이어 그리면 부드럽다
// - 내 비행기는 내 기기에서 바로 움직이고, 내가 맞았는지도 내 화면으로 본다(늦은 소식 때문에 억울하게 맞지 않게) → out에 담아 여는 사람에게 알린다
// - 우리 총알은 모든 기기가 저마다 그린다. 피해는 여는 사람 기기의 것만 친다
import { ME, GRAZE, FOES, DODGE, BOMB, AGAIN, SPECIALS } from './data.js?v=9b343815';
import { Stage, clamp } from './rules.js?v=9b343815';
import { BOSSES } from './boss.js?v=9b343815';

const STEP = 1 / 60; const KINDS = Object.keys(FOES); const PATHS = ['dive', 'side', 'hover', 'ground', 'dart', 'breach']; const THREATS = ['missile', 'wall', 'bar']; const RAYS = ['cyan', 'green', 'violet', 'red']; const MODES = ['fly', 'boss', 'dodge', 'win']; const COLORS = ['red', 'blue', 'amber']; const KITS = Object.keys(SPECIALS); const ITEMS = ['power', 'bomb', 'evade'];
const r1 = (n) => Math.round((n ?? 0) * 10) / 10; const r2 = (n) => Math.round((n ?? 0) * 100) / 100; const r3 = (n) => Math.round((n ?? 0) * 1000) / 1000;
/** 보내지 않는 일: 저마다의 화면에서 만드는 것 */
const OWN = new Set(['hit', 'navel', 'hit3', 'gun', 'foegun', 'fade', 'boom3', 'through', 'graze', 'salvo', 'saber', 'car']);
/** 쫄의 끝(열한 번째)에 편대 번호를 붙인다 */
const tail = (l, n) => { while (l.length < 10) l.push(0); l.push(n); return l; };
export const worth = (e) => !OWN.has(e.type) && !e.ours;

/** 놓치면 안 되는 일: 빠짐없이 가는 길로 보낸다 (나머지는 상태와 함께) */
export const vital = (e) => ['loop', 'drop', 'evade', 'glint', 'fire', 'warn', 'fight', 'three', 'back', 'down', 'rescue', 'bomb', 'break', 'pick', 'clear', 'extend', 'sortie', 'revive', 'whip', 'lash', 'legoff', 'burst3', 'ram', 'finale'].includes(e.type);

/** 상태를 글자로 (모두에게 같은 부분). 자리의 빠르기는 앞에 부른 때와 견준다 */
export function snap(s) {
  const speed = (p) => { const o = p.told; const n = { t: s.t, u: p.u, v: p.v, x: p.x, y: p.y }; p.told = n; const dt = o ? s.t - o.t : 0; return dt > 0.01 && dt < 0.6 ? ['u', 'v', 'x', 'y'].map((k) => Math.round(clamp((n[k] - o[k]) / dt, -400, 400))) : [0, 0, 0, 0]; };
  const b = s.boss; const r = s.round;
  return JSON.stringify({
    t: r3(s.t), c: [r2(s.cam.x), r2(s.cam.z)], m: MODES.indexOf(s.mode), y: r2(s.intro), k: r3(s.k3), s: s.score, o: s.over ? 1 : 0, d: s.done ? 1 : 0, l: r2(s.left), n: s.bonus ?? null, x: [s.combo, r2(Math.max(0, s.comboLeft))],
    p: s.players.map((p) => [r1(p.u), r1(p.v), r1(p.x), r1(p.y), ...speed(p), p.lives, p.bombs, p.power, r2(p.cd), r2(p.safe), p.down || p.away ? 1 : 0, Math.round(p.points), p.chute ? [r1(p.chute.u), r1(p.chute.v), r2(p.chute.t)] : 0, p.nimble, r2(p.yaw)]),
    f: s.foes.map((f) => tail([f.id, KINDS.indexOf(f.kind), PATHS.indexOf(f.path), r1(f.u), r1(f.v), r3(f.t), r2(f.yaw), ...(f.path === 'dive' ? [r1(f.u0), f.sway, f.speed] : f.path === 'side' ? [f.s, r2(f.delay)] : f.path === 'hover' ? [r1(f.u0), r1(f.goal), f.stay] : f.path === 'dart' ? [r1(f.goal), f.aim === null || f.aim === undefined ? null : r3(f.aim), r2(f.delay)] : f.path === 'breach' ? [r1(f.u0), r1(f.v0), r3(f.delay)] : [f.cross ?? 0, r1(f.gx), r1(f.gz)])], f.squad ?? 0)),
    b: b && [r3(b.t), r2(b.u), r2(b.v), Math.round(b.hp), r2(b.stun), b.gate, b.entered ? 1 : 0, b.dead ? 1 : 0, r3(b.bank), r2(b.deep), b.parts.map((p) => (p.dead ? 1 : 0)).join(''), b.act ? [b.act.name, r2(b.act.t), Math.min(99, r2(b.act.len))] : 0, r2(b.sucks), r1(b.high), r3(b.wheel), b.data.steer ? [r3(b.orbit), r3(b.rate), r3(b.face), r2(b.calm), b.swung ? [r3(b.swung.t), r3(b.swung.x), b.swung.d, r3(b.swung.at)] : 0] : b.slam ? [r3(b.slam.t)] : 0], j: r2(s.count), e: s.rays.map((o) => [o.id, o.part, r1(o.u), r1(o.v), r3(o.a), r3(o.turn), r3(o.t), o.warn, o.hold, o.w, RAYS.indexOf(o.color)]),
    q: s.missiles.map((m) => [m.id, r1(m.u), r1(m.v), r2(m.a), r2(m.life), Math.round(m.speed), m.who, m.lost ? 1 : 0, r2(m.k)]), g: s.glints.map((g) => [r1(g.o.u), r1(g.o.v), r2(g.t)]), z: s.heavy.map((o) => [o.id, r1(o.u0), r1(o.v0), r1(o.u), r1(o.v), r3(o.t), KITS.indexOf(o.kind), o.by]), i: s.items.map((o) => [o.id, ITEMS.indexOf(o.kind), r1(o.u), r1(o.v)]), w: s.spouts.map((o) => [o.id, r1(o.u), r1(o.v), r2(o.t), o.r, o.stay ?? 0, o.from ? o.from.map(r1) : 0]),
    h: s.threats.map((m) => [m.id, THREATS.indexOf(m.kind), r1(m.x), r1(m.y), r2(m.all), r3(m.t), m.r, r3(m.from)]), r: r && [r.how, r.no, r3(r.t), r.time, r.far, r3(r.face ?? 0), r1(r.left ?? 0), r1(r.need ?? 0)],
  });
}
const text = new TextEncoder(); const plain = new TextDecoder();
/** [글자 길이][상태][일 길이][생긴 일][총알 다섯 칸씩] */
export function encode(s, body, events) {
  const a = text.encode(body); const e = text.encode(JSON.stringify(events, (k, v) => (typeof v === 'number' ? r2(v) : v))); const head = 8 + a.length + e.length; const at = head + (head % 2); const out = new ArrayBuffer(at + s.bullets.length * 10); const v = new DataView(out);
  v.setUint32(0, a.length); v.setUint32(4, e.length); new Uint8Array(out).set(a, 8); new Uint8Array(out).set(e, 8 + a.length); const n = new Int16Array(out, at); s.bullets.forEach((b, i) => { n.set([b.u * 10, b.v * 10, b.du * 10, b.dv * 10, COLORS.indexOf(b.color) * 1000 + Math.round(b.r * 10)], i * 5); }); return out;
}
export function decode(buf) {
  try {
    const v = new DataView(buf); const a = v.getUint32(0); const e = v.getUint32(4); const head = 8 + a + e; const at = head + (head % 2); if (at > buf.byteLength) return null; const u8 = new Uint8Array(buf); const s = JSON.parse(plain.decode(u8.subarray(8, 8 + a))); s.events = JSON.parse(plain.decode(u8.subarray(8 + a, head)));
    const n = new Int16Array(buf, at); s.bullets = []; for (let i = 0; i + 4 < n.length; i += 5) s.bullets.push({ u: n[i] / 10, v: n[i + 1] / 10, du: n[i + 2] / 10, dv: n[i + 3] / 10, color: COLORS[Math.floor(n[i + 4] / 1000)] ?? 'red', r: (n[i + 4] % 1000) / 10 }); return Array.isArray(s.p) && Array.isArray(s.f) && Array.isArray(s.events) && Number.isFinite(s.t) ? s : null;
  } catch { return null; }
}

export class Mirror extends Stage {
  constructor(o) { super(o); this.mirror = true; this.id = 1e6; this.clock = null; this.quiet = false; this.out = []; for (const p of this.players) p.remote = p.i !== this.index; }
  /** 이 화면에서 만드는 일만 (나머지는 여는 사람이 보내 준다) */
  emit(type, o = {}) { if (!this.quiet && (OWN.has(type) || o.ours || ['hurt', 'loop', 'evade'].includes(type))) this.events.push({ type, ...o }); }
  get judged() { return this.quiet ? [] : super.judged; }
  harm(f) { f.flash = 0.08; } helpers() {} near(p) { p.cd = Math.max(0, p.cd - GRAZE.cut); this.out.push({ type: 'graze' }); this.emit('graze', { u: p.u, v: p.v, pl: p.i }); } add() {} clear() {} rescue() {} spawn() {}
  hurt(p = this.p) { if (p.down || p.safe > 0 || this.over || this.done || this.mode === 'win') return false; p.safe = ME.safe; p.hurt = 0.5; p.fresh = 0; p.roll = null; this.out.push({ type: 'hurt' }); this.emit('hurt', { u: p.u, v: p.v, pl: p.i }); if (!this.three) this.bullets = this.bullets.filter((b) => Math.hypot(b.u - p.u, b.v - p.v) > 125); return true; }
  bomb(p = this.p) { if (this.three) { if (this.unload(p)) this.out.push({ type: 'bomb' }); return; } if (this.k3 > 0 || this.over || this.done || this.mode === 'win' || p.fresh !== null || p.bombs < 1 || p.loop !== null || this.heavy.some((o) => o.by === p.i)) return; p.bombs--; p.loop = 0; p.safe = Math.max(p.safe, BOMB.loop + 0.9); this.out.push({ type: 'bomb' }); this.emit('loop', { u: p.u, v: p.v, pl: p.i }); }
  evade(p = this.p) { if (!super.evade(p)) return false; this.out.push({ type: 'evade', side: p.side }); return true; }
  barrage(dt, r) { if (!this.quiet) super.barrage(dt, r); }
  locks(dt) { for (const g of this.glints) g.t += dt; }
  collect(dt) { for (const o of this.items) o.v -= 26 * dt; }

  step(dt, input = {}) {
    if (this.clock === null || (this.over && !this.done && this.count < AGAIN.from + 0.9)) return; this.clock += dt; if (this.intro > 0) { this.intro = Math.max(0, this.intro - dt); this.flow(dt); return; } this.ticks(dt); this.press(dt, this.p, input.evade); this.ask(dt, this.p, input.bomb);
    if (!this.over) for (const p of this.alive) if (p.remote) this.glide(dt, p); else this.pilot(dt, input, p); if (this.three) this.salvo(dt);
    this.world(dt); if (this.three || this.k3 > 0) return; this.loops(dt); if (!this.over && !this.done) { for (const p of this.alive) this.guns(dt, p); } this.flyShots(dt);
  }
  /** 비행기와 우리 총알을 뺀 나머지를 한 걸음 */
  world(dt) {
    this.t += dt; this.flow(dt); this.left -= dt; this.comboLeft -= dt; this.k3 = clamp(this.k3 + (this.three ? dt : -dt) / this.turning, 0, 1); if (this.three) { this.dodge(dt); return; } if (this.k3 > 0) { this.boss?.idle(dt); return; }
    for (const f of this.foes) this.think(f, dt); this.boss?.step(dt); this.locks(dt); this.flyFoes(dt); this.collect(dt); this.foes = this.foes.filter((f) => !f.dead); for (const p of this.players) if (p.chute) p.chute.t += dt;
  }
  crack(dt, r) { if (!this.quiet) super.crack(dt, r); }
  /** 보스는 움직임만: 쏘기와 체력은 받은 대로 */
  rival() {
    const b = new BOSSES[this.plan.foe](this); b.hit = (p) => { if (p && !p.body && !p.dead) p.flash = 0.07; else b.flash = 0.06; }; b.chip = () => { b.flash = 0.05; }; b.hurtPart = (p) => { p.flash = 0.07; }; b.three = () => {}; b.die = () => {}; b.fall = 0;
    b.fire = () => { for (const t of b.parts) if (!t.dead && ['turret', 'main', 'gun'].includes(t.kind)) { const p = this.alive.sort((x, y) => Math.hypot(x.u - t.u, x.v - t.v) - Math.hypot(y.u - t.u, y.v - t.v))[0]; if (p) t.yaw = Math.atan2(p.u - t.u, p.v - t.v) - Math.PI; } }; return b;
  }

  /** 받은 상태로 바꾸고, 그 상태가 떠난 뒤로 지난 시간만큼 앞으로 감는다 */
  apply(s) {
    const first = this.clock === null; this.happen(s.events); if (!first && s.t < this.heardT) return; this.heardT = s.t; // 늦게 온 것은 버린다
    if (first || s.t > this.clock || s.t < this.clock - 0.6) this.clock = s.t; else if (s.t < this.clock - 0.02) this.clock -= 0.003;
    const mode = MODES[s.m] ?? 'fly'; const turned = mode === 'dodge' && this.mode !== 'dodge'; if (turned || (mode !== 'dodge' && this.mode === 'dodge')) { this.shots = []; this.rockets = []; this.beams = []; for (const p of this.players) p.loop = null; }
    Object.assign(this, { t: s.t, mode, k3: s.k, score: s.s, over: !!s.o, done: !!s.d, left: s.l, bonus: s.n, intro: s.y, combo: s.x[0], comboLeft: s.x[1], count: s.j }); this.cam = { x: s.c[0], z: s.c[1] };
    s.p.forEach((a, i) => {
      const p = this.players[i]; if (!p) return; const [u, v, x, y, du, dv, dx, dy, lives, bombs, power, cd, safe, down, points, chute, nimble, yaw = 0] = a; const back = p.down && !down && !!p.chute; /* 구조된 때만. 잠깐 끊겼다 돌아온 것이면 있던 자리 그대로 */ Object.assign(p, { lives, bombs, power, nimble, down: !!down, points, chute: chute ? { u: chute[0], v: chute[1], t: chute[2] } : null });
      if (p.remote || first) p.cd = cd; if (p.remote) { p.safe = safe; p.to = { u, v, x, y, du, dv, dx, dy, yaw: Number(yaw) || 0, age: 0 }; if (first || back || turned) Object.assign(p, { u, v, x, y }); } else { p.safe = Math.max(p.safe, safe); if (first || back) Object.assign(p, { u, v }); if (turned || first) Object.assign(p, { x, y }); }
    });
    const old = new Map(this.foes.map((f) => [f.id, f])); this.foes = s.f.flatMap(([id, k, path, u, v, t, yaw, a, b, c, squad = 0]) => { const kind = KINDS[k]; if (!kind || !PATHS[path]) return []; const f = { id, kind, path: PATHS[path], r: FOES[kind].r, u, v, t, yaw, squad: Number.isInteger(squad) && squad >= 0 ? squad : 0, bank: old.get(id)?.bank ?? 0, pitch: 0, flash: old.get(id)?.flash ?? 0 }; Object.assign(f, f.path === 'dive' ? { u0: a, sway: b, speed: c } : f.path === 'side' ? { s: a, delay: b } : f.path === 'hover' ? { u0: a, goal: b, stay: c } : f.path === 'dart' ? { goal: a, aim: b, delay: c } : f.path === 'breach' ? { u0: a, v0: b, delay: c, part: -1 } : { cross: a, gx: b, gz: c }); if (f.path === 'ground') this.onGround(f); return [f]; });
    if (s.b) { const b = this.boss ??= this.rival(); const [t, u, v, hp, stun, gate, entered, dead, bank, deep, parts, act, sucks, high, wheel, steer] = s.b; Object.assign(b, { t, u, v, hp, stun, gate, entered: !!entered, dead: !!dead, bank, deep, sucks, high, wheel, act: act ? { name: act[0], t: act[1], len: act[2] } : null }); b.parts.forEach((p, i) => { p.dead = parts[i] === '1'; }); if (!b.data.steer) b.slam = Array.isArray(steer) ? { t: steer[0] } : null; else if (Array.isArray(steer)) { const [orbit, rate, face, calm, o] = steer; Object.assign(b, { orbit, rate, face, calm, swung: o ? { t: o[0], x: o[1], d: o[2], at: o[3] } : null }); b.turn = o ? o[3] - (b.data.steer === 'tail' ? Math.PI : 0) : Math.atan2(Math.sin(orbit - face), Math.cos(orbit - face)); } b.seat(); } else this.boss = null;
    this.bullets = s.bullets; this.missiles = s.q.map(([id, u, v, a, life, speed, who, lost, k]) => ({ id, u, v, a, life, speed, who, k, lost: !!lost || (who === this.index && this.p.roll !== null) })); this.glints = s.g.map(([u, v, t]) => ({ o: { u, v }, t })); { const old = new Map(this.heavy.map((o) => [o.id, o])); this.heavy = s.z.map(([id, u0, v0, u, v, t, kind = 0, by = 0]) => { const o = old.get(id); return o ? { ...o, u, v } : { id, u0, v0, u, v, by, kind: KITS[kind] ?? 'bomb', t: t + this.clock - s.t }; }); } this.items = s.i.map(([id, k, u, v]) => ({ id, kind: ITEMS[k] ?? 'power', u, v })); this.spouts = s.w.map(([id, u, v, t, r, stay, from]) => ({ id, u, v, t, r, stay, from: Array.isArray(from) && from.length === 3 ? from.map(Number) : null })); this.rays = s.e.map(([id, part, u, v, a, turn, t, warn, hold, w, c]) => ({ id, part, u, v, a, turn, t, warn, hold, w, color: RAYS[c] ?? 'cyan' }));
    const was = new Map(this.threats.map((m) => [m.id, m])); this.threats = s.h.map(([id, kind, x, y, all, t, r, from]) => ({ id, kind: THREATS[kind] ?? 'missile', x, y, all, t, r, from, d: 0, last: was.get(id)?.last }));
    if (s.r) { const [how, no, t, time, far, face = 0, left = 0, need = 0] = s.r; this.round = { gun: this.round?.gun ?? 0, how, no, zoom: 1, cy: 0, face, left, need, show: this.boss?.data.rounds?.[no] ?? {}, t, time, far, hits: 0, count: 0, wait: 9 }; if (how === 'crack' && this.boss) this.aimAt(); }
    if (this.intro > 0) this.clock = s.t; this.quiet = true; for (let n = Math.min(36, Math.round((this.clock - s.t) / STEP)); n > 0; n--) this.world(STEP); this.quiet = false;
  }
  /** 여는 사람 기기에서 생긴 일 */
  happen(list) {
    if (!Array.isArray(list)) return; for (const e of list) { if (typeof e?.type !== 'string' || (['hurt', 'loop', 'evade'].includes(e.type) && e.pl === this.index)) continue; if (e.type === 'three' || e.type === 'back') this.deep = e.type === 'three'; else if (e.type === 'boom' && this.deep) continue; /* 3D로 바뀐 뒤에 늦게 온 위쪽 폭발은 카메라 앞을 가린다 */ this.events.push(e); const p = this.players[e.pl]; if (e.type === 'loop' && p && !e.eye) p.loop = 0; if (e.type === 'hurt' && p) p.fresh = 0; if (e.type === 'drop' && p?.jet.special === 'bomb') this.volley(p, 0); if (e.type === 'evade' && p) Object.assign(p, { roll: 0, side: e.side < 0 ? -1 : 1 }); }
  }
  /** 여는 사람에게 알릴 내 자리 */
  report(dt) { const { p } = this; const o = this.sentAt; this.sentAt = { u: p.u, v: p.v, x: p.x, y: p.y }; return ['u', 'v', 'x', 'y'].map((k) => r1(p[k])).concat(['u', 'v', 'x', 'y'].map((k) => (o && dt > 0 && dt < 1 ? Math.round(clamp((p[k] - o[k]) / dt, -400, 400)) : 0)), r2(p.yaw)); }
}

/** 여는 사람 쪽: 참가한 사람의 소식을 판에 넣는다 */
export function hearGuest(s, p, m) {
  if (m.type === 'at' && Array.isArray(m.p) && (m.p.length === 8 || m.p.length === 9) && m.p.every(Number.isFinite)) { if (p.down) return; const [u, v, x, y, du, dv, dx, dy, yaw = 0] = m.p; p.to = { u, v, x, y, du, dv, dx, dy, yaw, age: 0 }; } // 자리는 glide에서 화면 안으로 맞춘다
  else if (m.type === 'hurt') { if (p.safe < 0.6) { p.safe = 0; s.hurt(p); } } else if (m.type === 'graze') { if (!p.down && !(p.graze > s.t)) { p.graze = s.t + 0.1; s.near(p); } } else if (m.type === 'evade') { if (p.cd < 0.8) p.cd = 0; s.evade(p, m.side < 0 ? -1 : 1); } else if (m.type === 'bomb' && !p.down && (s.seated || (!s.three && s.k3 === 0)) && !s.over && !s.done && s.mode !== 'win') s.bomb(p); else if (m.type === 'revive') s.revive();
}
