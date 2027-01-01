// 새 비행기 슈팅 게임의 규칙: 위에서 보며 싸우다가 보스전 중에 3D로 바뀌어 피한다. DOM·WebGL 없음, 시드가 같으면 같은 판
// 위에서 볼 때의 자리 u(오른쪽)·v(위)는 화면 기준. 3D에서는 x(오른쪽)·y(위)와 나까지의 거리 d
import { random } from '../../skies/js/land.js?v=a870e0e0';
import { EYE3, CREW, FIELD, SCROLL, RUSH, GRAZE, HELP, EXTEND, ALT, EYE, ME, JETS, ROCKET, SPECIAL, BOMB, EVADE, LOCK, AGAIN, GROW, TEMPO, FOES, STAGE1, DODGE, STRAFE, SWING, TORPEDO, RESPAWN, BARS, GRADE, SPOUT, ARMS, INBOUND, GAZE, VOLLEY, DRILL, HAIL, SPECIALS, DEEP, MORTAR, BELLY } from './data.js?v=a870e0e0';
import { BOSSES, homeOf } from './boss.js?v=a870e0e0';
import { bend } from './stages.js?v=a870e0e0';
import { GIANTS, seen } from './bosses.js?v=a870e0e0'; import { offBy, placeAt } from './navel.js?v=a870e0e0';
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)); const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)); const ease = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)); const W = FIELD.w; const SURFACE = EYE / (EYE + ALT); // 바다에 있는 것이 화면에서 보이는 배율

export class Stage {
  /** carry = 앞 판에서 가져온 { power, bombs, lives, nimble, score } */
  constructor({ land, seed = 1, H = 150, jet = 'star', plan = STAGE1, carry = {}, crew = 1, index = 0, intro = 0, jets = [] }) { // jets = 여럿일 때 자리마다의 비행기, crew = 사람 수, index = 이 화면의 사람
    Object.assign(this, { land, H, plan, t: 0, score: 0, kills: 0, combo: 0, comboLeft: 0, mode: 'fly', k3: 0, next: 0, id: 1, over: false, done: false, pace: SCROLL, help: HELP.first, helps: 0, ext: 0, intro }); this.rnd = random(seed); const crafts = Array.from({ length: crew }, (_, i) => (JETS[jets[i]] ? jets[i] : JETS[jet] ? jet : 'star')); this.craft = crafts[index]; this.jet = JETS[this.craft]; /* 이 화면의 비행기. 저마다의 것은 p.jet */
    this.foes = []; this.shots = []; this.rockets = []; this.bullets = []; this.missiles = []; this.items = []; this.threats = []; this.spouts = []; this.beams = []; this.events = []; this.heavy = []; this.glints = []; this.rays = []; this.sight = new Map(); this.grade = plan.grade ?? 0; this.best = GROW.find(([g]) => this.grade >= g)[1]; this.rate = 1 + this.grade * GRADE.pace; this.swift = 1 + this.grade * GRADE.swift; this.lockIn = LOCK.first; this.boss = null; this.count = AGAIN.from + 0.99; this.fell = 0; this.agains = 0;
    this.index = index; this.players = Array.from({ length: crew }, (_, i) => ({ i, craft: crafts[i], jet: JETS[crafts[i]], u: (i - (crew - 1) / 2) * 40, v: -H * 0.62, x: 0, y: 0, lives: ME.lives, bombs: JETS[crafts[i]].bombs ?? ME.bombs, power: 1, nimble: 0, cd: 0, fill: 1, press: 0, roll: null, side: 1, safe: 1.5, yaw: 0, gun: 0, wait: 1, bank: 0, pitch: 0, hurt: 0, points: 0, down: false, downs: 0, chute: null, loop: null, fresh: null, remote: false, to: null })); const { score = 0, ...rest } = carry; this.score = this.from = score; Object.assign(this.p, rest); this.cam = this.place(plan.path); this.x0 = this.cam.x; this.cam.x += bend(plan, this.cam.z); this.coast();
  }
  /** 보스와 싸울 빈 터가 시작되는 줄: 보스가 나올 때쯤 막 들어서게. plan.open이 'sea'면 거기서부터 넓은 바다가 된다 */
  coast() { const { land, plan } = this; if (!('shore' in land)) return; const { data } = GIANTS[plan.foe] ? { data: GIANTS[plan.foe] } : {}; const stay = data?.still || data?.circle; /* 제자리에 있는 보스는 땅이 멈추므로, 들어선 곳이 3D에서도 안 닿을 만큼 더 깊이 들어가서 만난다 */ land.mouth = plan.scene ? this.cam.z - SCROLL * Math.max(0, plan.boss - this.t + this.intro) + this.H * 1.6 + (stay ? 560 : 220) : null; land.hub = null; if (plan.scene?.city && data?.still) { const z = this.cam.z - SCROLL * Math.max(0, plan.boss - this.t + this.intro) - 200; land.hub = { stop: z, z: z - homeOf(data, this.H) / seen(data.y + 3) }; } /* 로터리: 땅이 멈추는 곳(stop)에서 보스가 딱 가운데에 선다 */ land.shore = plan.open ? land.mouth : null; land.plain = typeof plan.open === 'number' ? plan.open : null; }
  /** 바다와 숲이 번갈아 지나가는 길을 고른다 */
  place(path) { let best = null; let top = -1e9; for (let i = 0; i < 40; i++) { const x = Math.floor(this.rnd() * 8192); const z = Math.floor(this.rnd() * 8192); let sea = 0; let turn = 0; let was = null; let high = 0; for (let k = 0; k < 70; k++) { const h = this.land.ground(x, z - k * 80); const w = h < 1; if (w) sea++; if (was !== null && was !== w) turn++; was = w; high = Math.max(high, h); } if (path === 'sea') for (const q of [-150, -70, 70, 150]) for (let k = 0; k < 150; k += 3) if (!this.land.water(x + q, z - k * 80)) sea--; const s = path === 'sea' ? sea : turn * 3 - Math.abs(sea - 38) - Math.max(0, high - 110) * 0.5 + this.shine(x, z) * 0.9; if (s > top) { top = s; best = { x, z }; } } return best; }
  /** 출격 장면에서 볼 쪽(해가 있는 왼쪽 앞)에 물이 얼마나 있나 0~12 */
  shine(x, z) { let n = 0; for (const f of [0, 180, 360]) for (const d of [90, 220, 420, 700]) if (this.land.water(x - d * 0.75, z - f - d * 0.66)) n++; return n; }
  emit(type, o = {}) { this.events.push({ type, ...o }); }
  /** 이 화면의 비행기 */
  get p() { return this.players[this.index]; }
  get alive() { return this.players.filter((q) => !q.down && !q.away); } // away = 연결이 끊겼거나 다른 앱으로 간 사람: 노리지도 맞지도 않고, 돌아오면 이어서 한다
  /** 이 기기가 맞았는지 보는 비행기: 남의 것은 그 사람 기기가 본다 */
  get judged() { return this.over ? [] : this.players.filter((q) => !q.down && !q.remote && !q.away); }
  /** 사람 수에 맞춘 배율 */
  scale(k) { return 1 + (this.players.length - 1) * k; }
  /** 노리는 사람: 한 번 고르면 그 사람이 떨어질 때까지. o.who을 지우면 다시 고른다 */
  target(o) { const l = this.players; if (l.length === 1) return l[0]; if (o.who == null || l[o.who].down || l[o.who].away) { const a = this.alive; if (!a.length) return this.p; o.who = a[Math.floor(this.rnd() * a.length)].i; } return l[o.who]; }
  /** 앞으로 간다. 보스와 싸울 때는 더 빨리 */
  flow(dt) { if (this.boss?.entered && this.land.mouth && (this.three || this.land.mouth > this.cam.z + this.H * 1.6 + 150)) { this.land.mouth = 1e9; if (this.land.shore) this.land.shore = 1e9; } /* 들어선 곳이 화면 뒤로 다 지나가면, 이제부터는 어디를 봐도 빈 터 */ const side = this.three && this.round.show.swing; this.pace = ease(this.pace, side && this.round.show.eye ? SWING.pace : this.mode === 'fly' ? SCROLL : this.boss?.data.still || this.boss?.data.circle ? 0 : this.plan.rail ? RUSH * 2 : RUSH, side ? 1.6 : 0.8, dt); if (this.land.hub) this.pace = Math.min(SCROLL, Math.max(0, this.cam.z - this.land.hub.stop) * 0.8); this.cam.z -= this.pace * dt; if (this.plan.rail) this.cam.x = this.x0 + bend(this.plan, this.cam.z); /* 굽이치는 선로를 따라간다 */ } // 옆에서 볼 때는 보스가 뱃머리 쪽으로 가는 것으로 보이게
  /** 3D로 바뀌고 돌아오는 데 걸리는 시간 */
  get turning() { return this.round?.show.swing ?? DODGE.turn; }
  add(n, by) { this.score += n; if (by !== undefined) this.players[by].points += n; if (this.done || this.over || !(this.score - this.from >= EXTEND[this.ext] * this.scale(0.9))) return; this.ext++; for (const p of this.alive) p.lives = Math.min(6, p.lives + 1); this.emit('extend', { u: this.p.u, v: this.p.v }); }
  get three() { return this.mode === 'dodge'; }
  /** 땅 위의 것이 화면에서 보이는 자리 (높은 카메라에서 내려다본 만큼 가운데로 모인다) */
  /** 화면 자리 아래의 땅 높이 */
  floor(u, v) { const k = (EYE + ALT - 40) / EYE; return Math.max(0, this.land.read(this.cam.x + u * k, this.cam.z - v * k)); }
  onGround(f) { const g = Math.max(0, this.land.ground(f.gx, f.gz)); const k = EYE / (EYE + ALT - g); f.y = g; f.k = k; f.u = (f.gx - this.cam.x) * k; f.v = (this.cam.z - f.gz) * k; }

  /** 여럿이면 사람마다의 input을 차례로 담은 목록도 된다. input = { du, dv 손가락으로 끈 만큼, x, y 키보드 -1~1, bomb 필살기, evade 회피 기동 } */
  step(dt, input = {}) {
    if (this.over && !this.done && (this.fell += dt) > AGAIN.wait) { this.count = Math.max(0, this.count - dt); return; } // 이어하기를 기다리는 동안은 멈춰 있다
    if (this.intro > 0) { this.intro = Math.max(0, this.intro - dt); this.flow(dt); if (!this.intro) this.emit('sortie'); return; }
    this.t += dt; this.flow(dt); this.comboLeft -= dt; if (this.comboLeft <= 0) this.combo = 0; const inputs = Array.isArray(input) ? input : []; if (inputs !== input) inputs[this.index] = input; this.ticks(dt);
    const goal = this.three ? 1 : 0; this.k3 = goal ? Math.min(1, this.k3 + dt / this.turning) : Math.max(0, this.k3 - dt / this.turning);
    if (!this.over && !this.done && !this.mirror && !this.alive.length) { this.over = true; this.emit('down', { u: 0, v: 0, pl: this.index }); }
    if (!this.over) for (const p of this.alive) if (p.remote) this.glide(dt, p); else { this.press(dt, p, inputs[p.i]?.evade); this.ask(dt, p, inputs[p.i]?.bomb); this.pilot(dt, inputs[p.i], p); } if (this.three) { this.salvo(dt); this.dodge(dt); return; }
    if (this.k3 > 0) { this.boss?.idle(dt); return; } // 시점이 바뀌는 동안은 아무도 안 쏜다
    if (this.mode === 'fly') this.spawn(); if (!this.over && !this.done) for (const p of this.alive) this.guns(dt, p);
    this.loops(dt); this.locks(dt); this.helpers(dt); for (const f of this.foes) this.think(f, dt); this.boss?.step(dt); this.fly(dt); this.collect(dt); this.foes = this.foes.filter((f) => !f.dead);
    if (this.mode === 'win' && !this.done && (this.left -= dt) <= 0) this.clear();
  }
  /** 판이 갈수록 커지는 숫자 [1판, 마지막 판] */
  by([a, b]) { return a + (b - a) * this.grade; }
  /** 이어하기: 그 자리에서 목숨을 채워 다시. 점수는 0부터 */
  revive() {
    if (!this.over || this.done || this.count <= 0) return false; this.over = false; this.fell = 0; this.count = AGAIN.from + 0.99; this.agains++; this.score = this.from = 0; this.ext = 0; this.combo = 0; this.wipe(); if (this.three) this.threats = []; this.players.forEach((p, i) => Object.assign(p, { u: (i - (this.players.length - 1) / 2) * 40, v: -this.H * 0.62, x: (i - (this.players.length - 1) / 2) * 24, y: -4, lives: ME.lives, bombs: Math.max(ME.bombs, p.bombs), power: Math.max(this.best - 2, p.power), cd: 0, fill: 1, press: 0, ask: 0, salvo: 0, roll: null, loop: null, fresh: RESPAWN.gone, safe: AGAIN.safe, hurt: 0, points: 0, down: false, chute: null, to: null })); this.emit('revive', { u: this.p.u, v: this.p.v }); return true;
  }
  ticks(dt) { for (const p of this.players) { p.safe = Math.max(0, p.safe - dt); p.hurt = Math.max(0, p.hurt - dt); p.cd = Math.max(0, p.cd - dt); if (p.roll !== null && (p.roll += dt) >= EVADE.time) p.roll = null; if (p.fresh !== null && ((p.fresh += dt) >= RESPAWN.gone + RESPAWN.down || p.down)) p.fresh = null; p.fill = this.charge(p); } }
  /** 회피 게이지 0~1: 쿨타임이 찬 만큼. 나를 쫓는 유도 미사일이 있으면 그 미사일이 다가온 만큼도 함께 본다(둘 중 덜 찬 쪽). 기체 앞 게이지·단추 테두리·누를 수 있는지가 모두 이 값 하나를 쓴다 */
  charge(p) {
    // 미사일이 닿기까지 남은 시간으로 찬다: 빠르든 느리든 다 차는 순간이 늘 닿기 window초 전이다
    let come = this.three ? 1 : null; if (!this.three) for (const m of this.missiles) { if (m.who !== p.i || m.lost) continue; const left = Math.hypot(m.u - p.u, m.v - p.v) / Math.max(m.speed, this.by(LOCK.top) * m.k * 0.7); const last = this.by(EVADE.window); const o = this.sight.get(m.id) ?? { far: Math.max(left, last + 0.05), k: 0 }; o.k = Math.max(o.k, Math.min(1, (o.far - left) / (o.far - last))); this.sight.set(m.id, o); come = Math.max(come ?? 0, o.k); }
    if (this.sight.size > 40) this.sight = new Map([...this.sight].slice(-20)); return Math.min(1 - p.cd / this.rest(p), come ?? 1);
  }
  /** 회피를 누름: 조금 일찍 눌러도 다 차는 순간 나간다 */
  press(dt, p, want) { if (want) p.press = EVADE.early + dt; if (!(p.press > 0) || p.down || p.fresh !== null || (this.k3 > 0 && this.k3 < 1)) return; p.press -= dt; if (this.evade(p)) p.press = 0; }
  /** 필살기를 누름: 새 비행기가 내려오는 동안이나 시점이 바뀌는 동안 누른 것은 버리지 않고 기억했다가 되는 순간 나간다 */
  ask(dt, p, want) { if (want) p.ask = EVADE.hold + dt; if (!(p.ask > 0) || p.down) return; if (p.fresh !== null || (this.k3 > 0 && this.k3 < 1)) return; p.ask -= dt; const n = p.bombs; this.bomb(p); if (p.bombs < n) p.ask = 0; }
  /** 회피 쿨타임 */
  rest(p) { return Math.max(EVADE.least, EVADE.rest - p.nimble) * (p.jet.cool ?? 1); }
  /** 회피 기동: 가던 쪽으로 한 바퀴 구른다 */
  evade(p = this.p, side = null) {
    if (p.cd > 0 || (side === null && p.fill < 1) /* side = 참가한 사람이 자기 화면에서 이미 쓴 것 */ || p.loop !== null || p.down || this.over || this.done || (this.k3 > 0 && this.k3 < 1)) return false; p.cd = this.rest(p); p.fill = 0; p.roll = 0; p.side = side ?? (Math.abs(p.bank) > 0.08 ? Math.sign(p.bank) : (this.three ? p.x : p.u) > 0 ? -1 : 1); p.safe = Math.max(p.safe, EVADE.safe);
    for (const m of this.missiles) if (m.who === p.i && ((this.sight.get(m.id)?.k ?? 0) >= 1 || Math.hypot(m.u - p.u, m.v - p.v) < EVADE.near * 2)) m.lost = true; this.emit('evade', { u: p.u, v: p.v, pl: p.i, side: p.side }); return true;
  }
  pilot(dt, { du = 0, dv = 0, x = 0, y = 0, hold = false } = {}, p = this.p) {
    const l = Math.max(1, Math.hypot(x, y)); const sx = (x / l) * ME.speed * (p.jet.quick ?? 1) * dt + du + (p.roll !== null ? (p.side * EVADE.dash * dt) / EVADE.time : 0); const sy = (y / l) * ME.speed * (p.jet.quick ?? 1) * dt + dv; const old = [p.u, p.x, p.y];
    const b = this.boss; if (b?.sucks > 0 && !this.three && this.k3 === 0) { p.u += clamp(b.u - p.u, -1, 1) * 18 * dt; p.v += 42 * dt; } // 고래가 숨을 들이켠다
    if (this.k3 < 1 && !this.three) { p.u = clamp(p.u + sx, -W + FIELD.edge, W - FIELD.edge); p.v = clamp(p.v + sy, -this.H + 16, this.H - 22); p.x = ease(p.x, 0, 3, dt); p.y = ease(p.y, 0, 3, dt); } else { const belly = this.three && this.round?.how === 'belly'; /* 거미 둘레를 끝없이 돌 수 있다 */ const eye = this.three && this.round?.show.eye && !belly; const go = belly ? sx * 1.9 : eye ? this.gaze(p, sx * 0.85, dt, hold) : sx * 0.85; p.x = belly ? p.x + go : clamp(p.x + go, -DODGE.w, DODGE.w); p.y = clamp(p.y + sy * 0.85, -DODGE.h, DODGE.h); } if (!this.three) p.yaw = ease(p.yaw, 0, 6, dt);
    this.lean(dt, p, old);
  }
  /** 1인칭에서 기체 돌리기: 돌아가 있으면 먼저 되돌리고, 조준점이 끝에 닿은 뒤 더 민 만큼 돈다. 남은 만큼(조준점이 움직일 것)을 돌려준다 */
  gaze(p, sx, dt, hold) {
    let left = sx; if (p.yaw && sx && Math.sign(sx) !== Math.sign(p.yaw)) { const back = Math.min(Math.abs(p.yaw), Math.abs(sx) * GAZE.rate); p.yaw -= Math.sign(p.yaw) * back; left = sx - Math.sign(sx) * (back / GAZE.rate); if (Math.abs(p.yaw) < 1e-6) p.yaw = 0; }
    const over = Math.max(0, Math.abs(p.x + left) - DODGE.w); if (over > 0) { p.yaw = clamp(p.yaw + Math.sign(left) * Math.min(over * GAZE.rate, 3.2 * dt + 0.02), -GAZE.most, GAZE.most); } else if (!sx && !hold && p.yaw) p.yaw -= Math.sign(p.yaw) * Math.min(Math.abs(p.yaw), GAZE.back * dt); return left;
  }
  /** 지금 조준한 쪽이 겨눔 판의 어디인가 { x, y }. 기체를 돌린 만큼 옆으로 간다. 옆을 보고 있으면 null */
  sightOf(p, r = this.round) {
    if (!p.yaw) return { x: p.x, y: p.y }; const up = 6 + Math.sin(0.09) * r.far; const X = p.x * r.zoom; const c = Math.cos(p.yaw); const s = Math.sin(p.yaw); const deep = r.far * c - X * s; if (deep < r.far * 0.12) return null; const k = r.far / deep; return { x: ((X * c + r.far * s) * k) / r.zoom, y: ((p.y * r.zoom - up) * k + up) / r.zoom };
  }
  /** 조준한 쪽에 있는 것: 가장 가까이 온 미사일 먼저, 없으면 발사구. { missile } 또는 { port }, 없으면 null */
  lockOn(p) {
    const r = this.round; const a = r && this.sightOf(p, r); if (!a) return null; const near = (INBOUND.angle * r.far) / r.zoom; let best = null; if (r.show.eye) for (const m of this.threats) { if (m.kind !== 'missile' || m.dead || m.t < 0.12) continue; const q = this.inbound(m, r); if (Math.hypot(q.x - a.x, q.y - a.y) < near && (!best || q.d < best.d)) best = { missile: m, d: q.d }; } if (best) return best;
    const o = this.ports().filter((q) => !q.p.dead && Math.abs(q.x - a.x) < STRAFE.reach && Math.abs(q.y - a.y) < STRAFE.reach).sort((b, c) => Math.hypot(b.x - a.x, b.y - a.y) - Math.hypot(c.x - a.x, c.y - a.y))[0]; return o ? { port: o } : null;
  }
  /** 남의 비행기: 알려 온 자리로, 다음 소식까지는 가던 쪽으로 이어서 */
  glide(dt, p) {
    const { to } = p; if (!to) return; to.age += dt; const s = Math.min(to.age, 0.35); const old = [p.u, p.x, p.y]; for (const [k, v, m] of [['u', 'du', W - FIELD.edge], ['v', 'dv', this.H - 16], ['x', 'dx', this.round?.how === 'belly' ? 1e6 : DODGE.w], ['y', 'dy', DODGE.h]]) p[k] = ease(p[k], clamp(to[k] + to[v] * s, -m, m), 16, dt); p.yaw = ease(p.yaw, clamp(to.yaw ?? 0, -GAZE.most, GAZE.most), 12, dt); this.lean(dt, p, old);
  }
  lean(dt, p, old) {
    const go = (this.three ? p.x - old[1] : p.u - old[0]) / (dt || 1); p.bank = ease(p.bank, clamp(go / 150, -1, 1) * (this.three ? 0.9 : 0.75), 9, dt); p.pitch = ease(p.pitch, this.three ? clamp((p.y - old[2]) / (dt || 1) / 150, -1, 1) * 0.2 : 0, 8, dt);
  }
  guns(dt, p = this.p) {
    if (p.loop !== null || p.fresh !== null) return; const j = p.jet; p.gun -= dt; if (p.gun <= 0) { p.gun += j.every; if (p.gun < 0) p.gun = 0; const list = j.shots[p.power - 1]; if (j.gun === 'laser') this.laser(p, list); else for (const [o, a, m = 1] of list) { const t = j.gun === 'flame' ? a + Math.sin(this.t * 15 + o) * 0.11 : a; this.shots.push({ w: j.gun, u: p.u + o, v: p.v + 14, du: Math.sin(t) * j.speed, dv: Math.cos(t) * j.speed, damage: j.damage * m, by: p.i, t: 0, off: 0, wave: Math.sign(o) * (ARMS.wave.wide + Math.abs(o) * ARMS.wave.more), hits: [] }); } p.clack = (p.clack ?? 0) - j.every; if (p.clack <= 0) { p.clack = Math.max(0, 0.1 - j.every); this.emit('gun', { pl: p.i, gun: j.gun }); } }
    p.wait -= dt; const n = j.rockets[p.power - 1]; if (n && p.wait <= 0 && this.prey(p)) { p.wait = j.rest; for (let i = 0; i < n; i++) this.rocket(ROCKET.damage, (i % 2 ? 1 : -1) * (0.5 + i * 0.25), p); this.emit('launch', { u: p.u, v: p.v, ours: true }); }
  }
  /** 레이저: 줄기마다 앞에서 처음 만나는 것까지 바로 닿는다. p.beam = 그릴 줄기 { at 쏜 때, lines [[옆 자리, 닿은 v]] } */
  laser(p, list) {
    const lines = []; for (const [o, , m = 1] of list) {
      const u = p.u + o; const damage = p.jet.damage * m; let end = this.H + 10; let hit = null; for (const f of this.foes) if (!f.dead && !(f.delay > 0) && f.v > p.v + 8 && f.v < end && Math.abs(f.u - u) < f.r + ARMS.laser.w) { end = f.v; hit = f; }
      if (this.boss) for (let v = p.v + 14; v < end; v += 5) if (this.boss.touch({ u, v, damage, by: p.i })) { end = v; hit = null; break; } lines.push([o, end]); if (hit) { this.emit('hit', { u, v: end, y: hit.path === 'ground' ? hit.y : null }); this.harm(hit, damage, p.i); }
    } p.beam = { at: this.t, lines };
  }
  /** 우리 총알 하나가 쫄에 닿았다. 무기에 따라 뚫고 가거나 둘레까지 터진다 */
  strike(s, f) {
    s.hits.push(f.id); this.emit('hit', { u: s.u, v: s.v, y: f.path === 'ground' ? f.y : null }); this.harm(f, s.damage, s.by); if (s.w === 'flame' || s.w === 'lance' || (s.w === 'needle' && s.hits.length < ARMS.needle.through)) return; s.dead = true;
    if (s.w === 'shell') { this.emit('boom', { u: s.u, v: s.v, y: f.path === 'ground' ? f.y : null, size: 0.4, ours: true }); for (const o of this.foes) if (o !== f && !o.dead && !(o.delay > 0) && Math.hypot(o.u - s.u, o.v - s.v) < ARMS.shell.r + o.r) this.harm(o, s.damage * ARMS.shell.part, s.by); }
  }
  rocket(damage, a, p = this.p) { this.rockets.push({ id: this.id++, u: p.u + Math.sign(a) * 7, v: p.v, a, damage, life: ROCKET.life, by: p.i }); }
  /** 따라갈 것: 가까운 적, 보스는 살아 있는 부품 */
  prey(q = this.p) { let best = null; let low = 1e9; const list = [...this.foes.filter((f) => !(f.path === 'breach' && f.delay > 0) && f.v < this.H && f.v > -this.H), ...(this.boss?.open() ?? [])]; for (const f of list) { const d = Math.hypot(f.u - q.u, f.v - q.v) + (q.lives !== undefined ? 0 : this.rnd() * 30); if (d < low) { low = d; best = f; } } return best; }
  /** 필살기의 미사일 세례 */
  volley(p, damage = SPECIAL.damage) { for (let i = 0; i < SPECIAL.count; i++) this.rocket(damage, (i % 2 ? 1 : -1) * (0.3 + i * 0.2), p); }
  /** 1인칭으로 발사구를 부수는 동안인가: 여기서는 공중제비 없이 바로 앞으로 쏟아붓는다 */
  get seated() { const r = this.round; return this.three && this.k3 === 1 && r?.how === 'crack' && !!r.show.eye && r.t < r.time - 0.9; }
  /** 1인칭에서 필살기를 쓸 수 있으면 쓴 것으로 하고 true */
  unload(p) { if (!this.seated || this.over || p.down || (p.fresh !== null && !p.remote) || p.bombs < 1 || p.salvo > this.t) return false; p.bombs--; p.salvo = this.t + EYE3.end; p.safe = Math.max(p.safe, EYE3.end + 0.4); this.emit('loop', { u: p.u, v: p.v, pl: p.i, eye: true }); return true; }
  /** 1인칭 필살기의 한 걸음 */
  salvo(dt) {
    const k = EYE3; const of = (t) => Math.min(k.n, Math.max(0, Math.floor((t - k.start) / k.beat) + 1)); for (const o of this.heavy) { const was = o.t; o.t += dt; for (let i = of(was); i < of(o.t); i++) { this.emit('salvo', { i, pl: o.by }); if (this.mirror || !this.seated) continue; this.round.wait = Math.max(this.round.wait, 0.5); /* 퍼붓는 동안은 새로 못 쏜다 */ for (const m of this.threats) if (m.kind === 'missile' && !m.dead) { m.dead = true; this.emit('shot3', { id: m.id, x: m.x, y: m.y, d: Math.round(this.inbound(m).d) }); } for (const q of this.ports()) if (!q.p.dead) { this.boss.hurtPart(q.p, (q.p.maxHp * k.share * (this.players[o.by]?.jet.blast ?? 1)) / k.n / this.scale(CREW.boss), o.by); if (q.p.dead) this.emit('boom3', { x: q.X, y: q.Y, d: this.round.far - 6, size: 0.9 }); } } } this.heavy = this.heavy.filter((o) => o.t < k.end);
  }
  bomb(p = this.p) { if (this.three) { if (this.unload(p)) this.heavy.push({ id: this.id++, kind: p.jet.special, u0: 0, v0: 0, u: 0, v: 0, t: 0, by: p.i }); return; } if (this.k3 > 0 || this.over || this.done || this.mode === 'win' || (p.fresh !== null && !p.remote) || p.bombs < 1 || p.loop !== null || this.heavy.some((o) => o.by === p.i)) return; p.bombs--; p.loop = 0; p.safe = Math.max(p.safe, BOMB.loop + 0.9); this.emit('loop', { u: p.u, v: p.v, pl: p.i }); }
  /** 공중제비와 떨어지는 대형 폭탄 */
  loops(dt) {
    for (const p of this.players) { if (p.loop === null) continue; const was = p.loop; p.loop += dt; if (was < BOMB.drop && p.loop >= BOMB.drop && !this.mirror) { this.heavy.push({ id: this.id++, kind: p.jet.special, u0: p.u, v0: p.v, u: p.u * 0.6, v: clamp(p.v + BOMB.ahead, -this.H * 0.3, this.H * 0.45), t: 0, by: p.i }); if (p.jet.special === 'bomb') this.volley(p); this.emit('drop', { u: p.u, v: p.v, pl: p.i }); } if (p.loop >= BOMB.loop || p.down) p.loop = null; }
    for (const o of this.heavy) { const was = o.t; o.t += dt; if (o.kind !== 'bomb') this.special(o, was); else if (o.t >= BOMB.fall && !this.mirror) this.burst(o); } this.heavy = this.heavy.filter((o) => o.t < (SPECIALS[o.kind].end ?? BOMB.fall));
  }
  /** 비행기마다 다른 필살기의 한 걸음. 참가한 화면에서도 같이 돌지만 거기서는 피해가 없다(harm·blast) */
  special(o, was) {
    const k = SPECIALS[o.kind]; const p = this.players[o.by]; if (!p) return; const of = (t) => Math.min(k.n, Math.max(0, Math.floor((t - k.start) / (k.beat || 1)) + 1)); if (was < k.start && o.t >= k.start) { this.wipe(); for (const q of this.alive) q.safe = Math.max(q.safe, k.end - k.start + 0.5); } const hurt = (f, n) => { if (!f.dead && !(f.delay > 0) && f.v < this.H + 10) this.harm(f, n, o.by); }; const boss = (n) => this.boss?.blast(n * (p.jet.blast ?? 1), o.by);
    if (o.kind === 'bird') { const v = this.birdAt(o); if (o.t < k.start) return; this.bullets = this.bullets.filter((b) => b.v > v + 30 || Math.abs(b.u - o.u) > k.w); o.met ??= []; for (const f of this.foes) if (Math.abs(f.v - v) < 24 && Math.abs(f.u - o.u) < k.w + f.r && !o.met.includes(f.id)) { o.met.push(f.id); hurt(f, k.foe); } if (this.boss) for (let i = 0; i < 5; i++) if (v > this.boss.v - 40 + i * 20 && !o.met.includes(-i - 1)) { o.met.push(-i - 1); boss(k.boss / 5); } return; }
    for (let i = of(was); i < of(o.t); i++) {
      if (o.kind === 'lance') { boss(k.boss / k.n); for (let q = 0; q < k.fan; q++) { const a = ((q + (i % 2) * 0.5) / (k.fan - 1) - 0.5) * k.wide; this.shots.push({ w: 'lance', u: p.u, v: p.v + 10, du: Math.sin(a) * k.speed, dv: Math.cos(a) * k.speed, damage: k.damage, by: p.i, t: 0, off: 0, wave: 0, hits: [] }); } }
      else if (o.kind === 'swarm') for (let q = 0; q < k.each; q++) this.rocket(k.damage, (q % 2 ? 1 : -1) * (0.5 + ((i * 0.37 + q * 0.6) % 2)), p);
      else if (o.kind === 'carpet') { const [u, v] = this.carpetAt(o, i); this.wipe(); this.emit('boom', { u, v, size: 1.25, ours: true }); for (const f of this.foes) if (Math.hypot(f.u - u, f.v - v) < k.r + f.r) hurt(f, k.foe); boss(k.boss / k.n); }
      else { this.bullets = this.bullets.filter((b) => Math.abs(b.u - p.u) > k.w + 8 || b.v < p.v); for (const f of this.foes) if (f.v > p.v - 5 && Math.abs(f.u - p.u) < k.w + f.r) { hurt(f, k.foe); this.emit('hit', { u: f.u, v: f.v }); } const b = this.boss; if (b && (Math.abs(b.u - p.u) < k.w + 22 || b.open().some((q) => Math.abs(q.u - p.u) < k.w + 8))) { boss(k.boss / k.n); this.emit('hit', { u: p.u, v: b.v }); } }
    }
  }
  /** 융단 폭격의 i번째가 떨어지는 곳: 뒤에서 앞으로, 왼쪽 오른쪽 번갈아 */
  carpetAt(o, i) { const { n } = SPECIALS.carpet; return [i % 3 === 2 ? 0 : i % 3 ? 48 : -48, -this.H * 0.35 + ((i + 0.5) / n) * this.H * 1.15]; }
  /** 불새가 지금 있는 높이 */
  birdAt(o) { const { start, end } = SPECIALS.bird; const k = clamp((o.t - start) / (end - start), 0, 1); return -this.H - 20 + k * (this.H * 2 + 70); }
  burst(o) { this.wipe(); this.emit('bomb', { u: o.u, v: o.v, pl: o.by }); for (const q of this.alive) q.safe = Math.max(q.safe, 1); for (const f of this.foes) if (f.v < this.H) this.harm(f, BOMB.damage, o.by); this.boss?.blast(BOMB.boss * (this.players[o.by]?.jet.blast ?? 1), o.by); }
  /** 적의 총알과 미사일을 모두 지운다 */
  wipe() { for (const b of this.bullets.slice(0, 60)) this.emit('fade', { u: b.u, v: b.v }); this.bullets = []; this.missiles = []; this.spouts = []; this.glints = []; this.rays = []; }

  // ───── 적 ─────
  /** 물기둥: 표시가 뜨고 조금 뒤에 솟는다 */
  spout(u, v, wait = 0, { r = SPOUT.r, stay = 0, from = null } = {}) { if (this.spouts.length < 26) this.spouts.push({ id: this.id++, from /* 어디에서 쏘았나 [u, v, 높이] */, u: clamp(u, -W + 8, W - 8), v: clamp(v, -this.H + 14, this.H - 40), t: -wait, r, stay }); }
  /** 여러 곳에서 터진다: 사람마다 하나씩은 노리고 나머지는 아무 데나. smart = 가는 쪽을 미리 */
  rain(n, o) { const all = o?.lead === false ? [] : this.alive; for (let i = 0; i < n + all.length; i++) { const p = all[i]; this.spout(p ? p.u + clamp((p.u - (p.was ?? p.u)) * 0.5, -22, 22) : (this.rnd() * 2 - 1) * 84, p ? p.v : -this.H * (0.85 - this.rnd() * 1.1), i * 0.14, o); } }
  /** 곡사포 부대: 땅이면 전차, 물이면 배, 하늘이면 폭격기 하나가 나타나 포탄을 쏘아 올린다. shells = 한 번에 떨어지는 수 */
  battery(shells) {
    const { plan } = this; const sky = plan.scene?.float !== undefined; const n = this.foes.length; if (!sky) { this.form('ground', plan.open === 'sea' ? 'ship' : 'tank', 2); if (this.foes.length === n) this.form('ground', plan.open === 'sea' ? 'tank' : 'ship', 1); } if (this.foes.length === n) this.form('hover', 'bomber', (this.rnd() - 0.5) * 90);
    const l = this.foes.slice(n); l.forEach((f, i) => { f.mortar = { t: -i * 0.35, n: Math.max(1, Math.ceil(shells / l.length)), lead: i === 0 }; f.squad = (f.squad % 60) + 60; });
  }
  /** 곡사포의 한 걸음: 겨누고(포구가 반짝) → 쏘아 올린다. 첫 포가 사람을 노리고 나머지는 둘레에 */
  mortar(f, dt) {
    const m = f.mortar; if (f.v > this.H * MORTAR.top || f.v < -this.H * 0.55 || this.over) return; const was = m.t; m.t += dt; if (was < 0.2 && m.t >= 0.2) this.emit('muzzle', { id: f.id, u: f.u, v: f.v, y: f.path === 'ground' ? f.y : null }); if (m.t < MORTAR.aim) return; m.t = m.again ? -99 : MORTAR.aim - MORTAR.every; m.again = true; /* 두 번까지 */ const y = f.path === 'ground' ? f.y + 8 : ALT; this.rain(m.n, { from: [f.u, f.v, y], lead: m.lead }); this.emit('mortar', { u: f.u, v: f.v, y: f.path === 'ground' ? f.y + 8 : null });
  }
  /** 광선: 가는 줄이 warn초 뜬 뒤 hold초 동안 두껍게 나가며 turn만큼씩 돈다. part = 따라다닐 보스 부품의 차례(없으면 -1) */
  ray(o) { this.rays.push({ id: this.id++, part: -1, u: 0, v: 0, a: Math.PI, turn: 0, t: 0, warn: 1.2, hold: 1.6, w: 6, color: 'cyan', ...o }); this.emit('charge', {}); }
  spawn() {
    const { waves, boss } = this.plan; while (this.next < waves.length && waves[this.next][0] <= this.t) { const [, how, kind, a, b, gift] = waves[this.next++]; this.wave(how, kind, a, b, gift); }
    if (this.t > boss && !this.foes.some((f) => f.v > -this.H * 0.4)) { this.mode = 'boss'; this.foes = []; this.boss = new BOSSES[this.plan.foe](this); this.emit('warn'); }
  }
  /** 보스를 돕는 쫄: 번갈아 옆에서. 세 번에 한 번은 강화나 폭탄을 떨어뜨린다 */
  /** 고래의 어뢰: 살아 있는 문마다 하나. 솟아오를 자리는 화면 가운데쯤, 사람 바로 밑은 비켜서 */
  torpedoes(doors) {
    doors.forEach((d, i) => { const p = this.target({}); let u = 0; let v = 0; for (let n = 0; n < 12; n++) { u = ((i + 0.5) / doors.length) * 140 - 70 + (this.rnd() - 0.5) * 30; v = (this.rnd() * 0.45 - 0.2) * this.H; if (Math.hypot(u - p.u, v - p.v) > 62) break; } const drop = TORPEDO.wait + i * TORPEDO.step; this.foe('torpedo', { path: 'breach', part: this.boss.parts.indexOf(d), u, v, u0: d.u, v0: d.v, drop, delay: drop + TORPEDO.fall + TORPEDO.hide + TORPEDO.rise, yaw: Math.atan2(p.u - u, p.v - v) }); }); this.emit('launch', { u: this.boss.u, v: this.boss.v, torpedo: true });
  }
  helpers(dt) { const b = this.boss; if (this.mode !== 'boss' || !b?.entered || b.dead || this.over || b.stun > 0) return; if ((this.help -= dt) > 0) return; this.help = HELP.every; const n = this.helps++; this.wave('side', 'raider', n % 2 ? 1 : -1, HELP.count + Math.round(this.grade * GRADE.help), [null, 'evade', 'power', null, 'bomb'][n % 5]); }
  foe(kind, o) { const b = FOES[kind]; const hp = b.hp * this.scale(CREW.foes[kind] ?? 0) * (kind === 'raider' ? 1 : 1 + this.grade * GRADE.foes); const f = { id: this.id++, kind, hp, maxHp: hp, r: b.r, u: 0, v: this.H + 30, t: 0, wait: 0.4 + this.rnd() * 1.1, flash: 0, yaw: Math.PI, bank: 0, pitch: 0, squad: this.squad ?? 0, ...o }; this.foes.push(f); return f; }
  wave(how, kind, a, b, gift) { const from = this.foes.length; this.form(how, kind, a, b, gift); this.foes.slice(from).forEach((f, i) => { f.seat = i; if (f.kind === 'raider') f.wait = 0.7 + i * DRILL.step; }); }
  form(how, kind, a, b, gift) {
    const n = this.players.length; if (how === 'rain') { this.battery(a); return; } this.squad = ((this.squad ?? -1) + 1) % 60; /* 편대 번호: 색을 고를 때만 쓴다 */ if (how === 'ground') a += n - 1; else if (how === 'cross') b += n - 1; else if (how !== 'hover') b = Math.round(b * this.scale(CREW.flock));
    if (how === 'V') for (let i = 0; i < b; i++) { const s = i - (b - 1) / 2; this.foe(kind, { path: 'dive', u: a + s * 17, v: this.H + 26 + Math.abs(s) * 13, u0: a + s * 17, sway: 12, speed: 112, gift: i === Math.floor(b / 2) ? gift : null }); }
    else if (how === 'rush') for (let i = 0; i < b; i++) this.foe(kind, { path: 'dive', u: a, v: this.H + 26 + i * 21, u0: a, sway: 40, speed: 165, gift: i === b - 1 ? gift : null }); // 뱀처럼 줄지어 내리꽂힌다
    else if (how === 'side') for (let i = 0; i < b; i++) this.foe(kind, { path: 'side', s: a, delay: i * 0.32, u: -a * 125, v: this.H * 0.75, gift: i === b - 1 ? gift : null });
    else if (how === 'hover') this.foe(kind, { path: 'hover', u: a, u0: a, goal: this.H * (kind === 'ace' ? 0.5 : kind === 'bomber' ? 0.68 : 0.58), stay: kind === 'ace' ? 11 : kind === 'bomber' ? 9 : 6.5, gift });
    else if (how === 'darts') for (let i = 0; i < a; i++) this.foe(kind, { path: 'dart', delay: i * 0.38, u: ((i * 0.618 + this.rnd() * 0.1) % 1) * 150 - 75, goal: this.H * (0.62 + (i % 3) * 0.09), aim: null });
    else if (how === 'mines') for (let i = 0; i < a; i++) { const u = ((i + 0.5) / a) * 160 - 80; this.foe(kind, { path: 'dive', u, u0: u, v: this.H + 26 + (i % 2) * 40, sway: 8, speed: 46 }); }
    else if (how === 'cross') for (let i = 0; i < b; i++) { const f = this.foe(kind, { path: 'ground', cross: a, gx: this.cam.x - a * (175 + i * 34), gz: this.cam.z - this.H * (0.75 + (i % 2) * 0.12), yaw: a > 0 ? Math.PI / 2 : -Math.PI / 2, gift: i === b - 1 ? gift : null }); this.onGround(f); }
    else for (let n = 0, i = 0; i < 90 && n < a; i++) { const gx = this.cam.x + (this.rnd() - 0.5) * (this.plan.scene?.city ? 14 : 230); /* 도시에서는 길 위에 */ const gz = this.cam.z - (this.H + 40 + this.rnd() * 190) * 1.55; const water = this.land.water(gx, gz); const h = this.land.ground(gx, gz); if (FOES[kind].ground === 'water' ? !water || !this.land.water(gx + 40, gz) || !this.land.water(gx - 40, gz) : water || h > 90) continue; if (this.foes.some((f) => f.gx && Math.hypot(f.gx - gx, f.gz - gz) < 55)) continue; const f = this.foe(kind, { path: 'ground', gx, gz, yaw: Math.PI + (this.rnd() - 0.5) * 0.8 }); this.onGround(f); n++; }
  }
  /** 유도 미사일을 쏠 적을 골라 반짝이게 하고, 다 반짝이면 사람마다 한 발(보스는 두 발)씩 쏜다 */
  locks(dt) {
    for (const g of this.glints) { g.t += dt; if (g.t < LOCK.glint || g.o.dead) continue; g.o = { u: g.o.u, v: g.o.v, dead: true }; for (const p of this.alive) for (let i = 0; i < g.n; i++) this.guided({ u: g.o.u + i * 9, v: g.o.v }, p.i, (i - (g.n - 1) / 2) * 1.1); this.emit('fire', { u: g.o.u, v: g.o.v }); } this.glints = this.glints.filter((g) => !g.o.dead);
    if (this.over || this.done || this.mode === 'win' || (this.lockIn -= dt * (1 + (this.grade * GRADE.lock) / LOCK.every)) > 0) return; const b = this.boss; let list; if (this.mode === 'boss') { if (!b?.entered || b.stun > 0) return; list = b.alive(b.data.lock ?? 'hatch').filter((q) => Math.abs(q.v) < this.H - 6 && Math.abs(q.u) < W); } else { const seen = this.foes.filter((f) => !(f.delay > 0) && f.v > this.H * 0.1 && f.v < this.H - 12 && Math.abs(f.u) < W - 8); list = seen.filter((f) => f.kind !== 'raider'); if (!list.length) list = seen; }
    if (!list.length) { this.lockIn = this.mode === 'boss' ? LOCK.every : 0.5; return; } this.lockIn = LOCK.every; const o = list[Math.floor(this.rnd() * list.length)]; this.glints.push({ o, t: 0, n: this.mode === 'boss' ? 2 : 1 }); this.emit('glint', { u: o.u, v: o.v });
  }
  /** 끝까지 따라오는 미사일 */
  guided(q, who, turn = 0) { const p = this.players[who]; this.missiles.push({ id: this.id++, u: q.u, v: q.v, a: Math.atan2(p.u - q.u, p.v - q.v) + turn, k: 1 + (this.rnd() * 2 - 1) * this.by(LOCK.vary), speed: this.by(LOCK.speed), life: LOCK.life, who, lost: false }); }
  think(f, dt) {
    f.flash = Math.max(0, f.flash - dt); if (f.delay > 0) { if (f.path === 'breach') this.dive(f, dt); f.delay -= dt; return; } f.t += dt; const { u, v } = f; const { H } = this;
    if (f.path === 'dive') { f.v -= f.speed * dt; f.u = f.u0 + Math.sin(f.t * 1.7 + (f.sway > 20 ? f.v * 0.028 : 0)) * f.sway; }
    else if (f.path === 'side') { const k = f.t / 3.6; f.u = -f.s * 125 + f.s * 250 * k; f.v = H * 0.75 - Math.sin(Math.min(1, k) * Math.PI) * H * 0.55 + Math.max(0, k - 0.8) * 60; if (k > 1.05) f.gone = true; }
    else if (f.path === 'hover') { if (f.t < f.stay) f.v = ease(f.v, f.goal, 2, dt); else f.v += 95 * Math.min(1, f.t - f.stay) * dt; f.u = f.u0 + Math.sin(f.t * 0.9) * (f.kind === 'ace' ? 30 : 16); if (f.v > H + 34 && f.t > f.stay) f.gone = true; }
    else if (f.path === 'dart') { if (f.t < 0.95) { f.v = ease(f.v, f.goal, 4, dt); const p = this.alive[0] ?? this.p; f.face = Math.atan2(p.u - f.u, p.v - f.v); } else { f.aim ??= f.face ?? Math.PI; const s = clamp((f.t - 1.25) * 5, 0, 1) * 300; f.u += Math.sin(f.aim) * s * dt; f.v += Math.cos(f.aim) * s * dt; if (Math.abs(f.u) > W + 40) f.gone = true; } }
    else if (f.path === 'breach') { const p = this.target(f); if (f.t < TORPEDO.chase) f.yaw += clamp(wrap(Math.atan2(p.u - f.u, p.v - f.v) - f.yaw), -TORPEDO.turn * dt, TORPEDO.turn * dt); const s = Math.min(TORPEDO.speed[1], TORPEDO.speed[0] + f.t * 75) * this.swift; f.u += Math.sin(f.yaw) * s * dt; f.v += Math.cos(f.yaw) * s * dt; if (Math.abs(f.u) > W + 30 || f.v > H + 30) f.gone = true; }
    else { if (f.cross) { f.gx += f.cross * 62 * dt; f.gz -= (this.pace * 0.72) * dt; if (Math.abs(f.gx - this.cam.x) > 330) f.gone = true; } else if (f.kind === 'ship') f.gz += 7 * dt; this.onGround(f); }
    if (f.path !== 'ground' && f.path !== 'breach') { const du = (f.u - u) / (dt || 1); const dv = (f.v - v) / (dt || 1); if (f.path === 'side') f.yaw = Math.atan2(du, dv); else if (f.path === 'dart') f.yaw = f.aim ?? f.face ?? Math.PI; else f.yaw = f.kind === 'mine' ? f.t : Math.PI; f.bank = ease(f.bank, clamp(du / 90, -1, 1) * (f.path === 'side' ? 0.4 : -0.7), 5, dt); }
    if (f.gone || f.v < -H - 40) { f.dead = true; return; } if (f.path !== 'ground') for (const p of this.judged) if (Math.hypot(f.u - p.u, f.v - p.v) < f.r + 3 && p.safe <= 0) { this.harm(f, 60, p.i); this.hurt(p); }
    if (this.mirror) return; if (f.mortar) this.mortar(f, dt); else if (f.kind !== 'dart' && f.kind !== 'torpedo') this.drill(f, dt);
  }
  /** 쫄이 정해진 모양으로 쏜다: 쉬고 → 총구가 반짝이고 → 겨눈 쪽을 정한 채 한 묶음. 한꺼번에 쏘는 수와 화면의 총알 수에 끝이 있어 피할 길이 남는다 */
  drill(f, dt) {
    const p = this.target(f); const out = f.v > this.H - 6 || f.v < p.v + 34 || Math.abs(f.u) > W + 6 || this.over; const o = f.fire;
    if (o) {
      o.t += dt; if (o.t < 0) return; if (o.a === null) { if (out) { f.fire = null; return; } o.a = Math.atan2(p.u - f.u, p.v - f.v); }
      const { set } = o; if (set.ring) { for (let i = 0; i < set.ring; i++) this.bullet(f, ((i + (f.turns % 2) / 2) / set.ring) * Math.PI * 2, set.speed * o.k, set.color ?? 'red', (set.r ?? 3.6) * o.size); this.emit('foegun', { u: f.u, v: f.v }); f.fire = null; return; }
      while (o.n < set.shots.length && set.shots[o.n][0] <= o.t) { this.bullet(f, o.a + set.shots[o.n++][1], set.speed * o.k, set.color ?? 'red', (set.r ?? 3.4) * o.size); this.emit('foegun', { u: f.u, v: f.v }); } if (o.n >= set.shots.length) f.fire = null; return;
    }
    f.wait -= dt * this.scale(CREW.pace) * this.rate; if (f.wait > 0 || out) return; if (f.kind === 'raider') { const every = Math.round(this.by(DRILL.every)); if (f.seat === undefined || f.seat % every !== every - 1) { f.wait = 99; return; } }
    if (this.foes.filter((q) => q.fire && !q.dead).length >= DRILL.most + this.players.length - 1 || this.bullets.length >= this.by(DRILL.cap) * this.scale(0.3)) return; // 차례를 기다린다(먼저 온 것부터)
    const sets = VOLLEY[f.kind === 'fighter' && this.plan.gunship ? 'gunship' : f.kind]; if (!sets) return; f.turns = (f.turns ?? -1) + 1; const set = sets[(f.turns + (f.squad ?? 0)) % sets.length]; const [k, size] = this.tempo(); f.wait = set.rest; f.fire = { set, t: -DRILL.ready, a: null, n: 0, k, size }; this.emit('muzzle', { id: f.id, u: f.u, v: f.v, y: f.path === 'ground' ? f.y : null });
  }
  /** 아직 솟지 않은 어뢰: 떨어지기 전에는 문을 따라다니고(문이 부서지면 못 쏜다), 물에 들어갈 때와 솟을 때 물보라 */
  dive(f, dt) {
    const end = TORPEDO.fall + TORPEDO.hide + TORPEDO.rise; const was = f.delay; const now = was - dt; const past = (at) => was > at && now <= at; const d = this.boss?.parts[f.part]; if (now > end && d) { f.u0 = d.u; f.v0 = d.v; if (d.dead && !this.mirror) f.dead = true; }
    if (past(TORPEDO.hide + TORPEDO.rise)) { this.emit('splash', { u: f.u0 * 0.73, v: f.v0 * 0.73 }); /* 문의 높이에서 곧게 떨어지면 화면에서는 이만큼 가운데로 모인다 */ } else if (past(TORPEDO.rise)) this.emit('splash', { u: f.u * SURFACE, v: f.v * SURFACE, up: true });
  }
  /** 총알 한 발. a = 돌린 각 */
  bullet(q, a, speed, color = 'red', r = 3.4) { if (this.bullets.length < 260) { const s = speed * this.swift; this.bullets.push({ u: q.u, v: q.v, du: Math.sin(a) * s, dv: Math.cos(a) * s, r, color }); } }
  tempo() { let n = this.rnd() * TEMPO.reduce((a, t) => a + t[2], 0); return TEMPO.find((t) => (n -= t[2]) <= 0) ?? TEMPO[2]; }
  aim(q, speed, turn = 0, color = 'red', r = 3.4, way = null) { const p = this.target(q); const [k, size] = this.tempo(); this.bullet(q, (way ?? Math.atan2(p.u - q.u, p.v - q.v)) + turn, speed * k, color, r * size); this.emit('foegun', { u: q.u, v: q.v }); }
  ring(q, n, speed, color = 'blue', turn = 0) { for (let i = 0; i < n; i++) this.bullet(q, (i / n) * Math.PI * 2 + turn, speed * (i % 2 ? 0.7 : 1.15), color, i % 2 ? 3.9 : 3.2); this.emit('foegun', { u: q.u, v: q.v }); }

  // ───── 날아가는 것 ─────
  fly(dt) { this.flyShots(dt); this.flyFoes(dt); }
  /** 우리 총알과 미사일 */
  flyShots(dt) {
    const { H, boss } = this; const out = (o, m = 14) => Math.abs(o.u) > W + 40 || Math.abs(o.v) > H + m;
    for (const s of this.shots) { s.t += dt; s.u += s.du * dt; s.v += s.dv * dt; if (s.w === 'wave') { const off = s.wave * Math.sin(s.t * ARMS.wave.fast) * Math.min(1, s.t * 4); s.u += off - s.off; s.off = off; } if (s.v > H + 10 || (s.w === 'flame' && s.t > ARMS.flame.life)) { s.dead = true; continue; } const fat = s.w === 'flame' ? 2 + s.t * 7 : 0; for (const f of this.foes) if (!f.dead && !(f.delay > 0) && Math.abs(f.u - s.u) < f.r + fat && Math.abs(f.v - s.v) < f.r + 3 && !s.hits.includes(f.id)) { this.strike(s, f); if (s.dead) break; } if (!s.dead && boss?.touch(s.w === 'lance' ? { ...s, damage: 3 } : s)) { s.dead = true; if (s.w === 'shell') this.emit('boom', { u: s.u, v: s.v, size: 0.4, ours: true }); else if (s.w === 'lance') this.emit('hit', { u: s.u, v: s.v }); } }
    for (const m of this.rockets) { m.life -= dt; if (!m.goal || m.goal.dead) m.goal = this.prey(m); const g = m.goal; if (g) { const d = wrap(Math.atan2(g.u - m.u, g.v - m.v) - m.a); m.a += clamp(d, -ROCKET.turn * dt, ROCKET.turn * dt); } m.u += Math.sin(m.a) * ROCKET.speed * dt; m.v += Math.cos(m.a) * ROCKET.speed * dt; if (g && Math.hypot(g.u - m.u, g.v - m.v) < (g.r ?? 6) + 4) { m.life = 0; this.emit('boom', { u: m.u, v: m.v, size: 0.28, ours: true }); if (g.part === true) boss.hit(g, m.damage, m.by); else this.harm(g, m.damage, m.by); } }
    this.shots = this.shots.filter((o) => !o.dead); this.rockets = this.rockets.filter((o) => o.life > 0 && !out(o, 30));
  }
  /** 적의 총알·미사일·물기둥 */
  flyFoes(dt) {
    const { H } = this; const { judged } = this; const out = (o, m = 14) => Math.abs(o.u) > W + 40 || Math.abs(o.v) > H + m;
    for (const m of this.missiles) {
      m.life -= dt; const p = this.players[m.who]; if (!p || p.down || p.away) m.lost = true; if (!m.lost) { const d = Math.hypot(p.u - m.u, p.v - m.v); m.speed = Math.min(this.by(LOCK.top) * m.k, m.speed + this.by(LOCK.more) * m.k * dt); const turn = (4.4 + clamp(1 - d / 110, 0, 1) * 9) * dt; m.a += clamp(wrap(Math.atan2(p.u - m.u, p.v - m.v) - m.a), -turn, turn); if (p.remote && d < 6) m.lost = true; } else m.life = Math.min(m.life, 0.8); // 따돌리면 곧게 날아가 터진다
      m.u += Math.sin(m.a) * m.speed * dt; m.v += Math.cos(m.a) * m.speed * dt; if (!m.lost) for (const q of judged) if (!m.dead && q.i === m.who && Math.hypot(m.u - q.u, m.v - q.v) < 6) { m.dead = true; this.emit('boom', { u: m.u, v: m.v, size: 0.4 }); this.hurt(q); } if (m.life <= 0 && !m.dead) { m.dead = true; this.emit('boom', { u: m.u, v: m.v, size: 0.35 }); }
    }
    for (const o of this.spouts) { const was = o.t; o.t += dt; if (was < SPOUT.warn && o.t >= SPOUT.warn) this.emit('spout', { u: o.u, v: o.v }); if (o.t >= SPOUT.warn && o.t < SPOUT.warn + SPOUT.up * 0.7 + (o.stay ?? 0)) for (const p of judged) if (Math.hypot(o.u - p.u, o.v - p.v) < o.r - 2 + (p.jet.r ?? ME.r)) this.hurt(p); } this.spouts = this.spouts.filter((o) => o.t < SPOUT.warn + SPOUT.up + (o.stay ?? 0));
    for (const o of this.rays) { const was = o.t; o.t += dt; const q = o.part >= 0 ? this.boss?.parts[o.part] : null; if (o.part >= 0) { if (!q || q.dead || this.boss.under) { o.t = 1e9; continue; } [o.u, o.v] = this.boss.mouth(q); } if (o.t < o.warn) continue; if (was < o.warn) this.emit('ray', { u: o.u, v: o.v }); o.a += o.turn * dt; const s = Math.sin(o.a); const c = Math.cos(o.a); for (const p of judged) { const x = p.u - o.u; const y = p.v - o.v; if (x * s + y * c > 0 && Math.abs(x * c - y * s) < o.w + (p.jet.r ?? ME.r) - 1) this.hurt(p); } } this.rays = this.rays.filter((o) => o.t < o.warn + o.hold);
    for (const b of this.bullets) { b.u += b.du * dt; b.v += b.dv * dt; for (const p of judged) { if (b.dead || p.safe > 0) continue; const d = Math.hypot(b.u - p.u, b.v - p.v); if (d < b.r * 0.6 + (p.jet.r ?? ME.r)) { b.dead = true; this.hurt(p); } else if (d < GRAZE.near && !b.grazed && !(p.graze > this.t)) { b.grazed = true; p.graze = this.t + GRAZE.every; this.near(p); } } }
    this.missiles = this.missiles.filter((o) => !o.dead && !out(o, 40)); this.bullets = this.bullets.filter((o) => !o.dead && !out(o));
  }
  /** 스쳤다 */
  near(p) { this.add(GRAZE.score, p.i); p.cd = Math.max(0, p.cd - GRAZE.cut); this.emit('graze', { u: p.u, v: p.v, pl: p.i }); }
  harm(f, n, by = this.index) {
    if (f.dead) return; f.hp -= n; f.flash = 0.08; if (f.hp > 0) return; f.dead = true; this.kills++; this.combo++; this.comboLeft = 2.6; const score = Math.round((FOES[f.kind].score * (1 + Math.min(20, this.combo - 1) * 0.05)) / 10) * 10; this.add(score, by); const g = f.path === 'ground';
    this.emit('boom', { u: f.u, v: f.v, y: g ? f.y : null, size: { raider: 0.5, fighter: 0.75, ace: 1.3, tank: 0.6, ship: 1.3, boat: 0.7, dart: 0.55, bomber: 1.2, mine: 0.7, torpedo: 0.5 }[f.kind], water: f.kind === 'ship' || f.kind === 'boat' }); this.emit('kill', { u: f.u, v: f.v, score, kind: f.kind, combo: this.combo }); if (f.gift) this.items.push({ id: this.id++, kind: f.gift, u: clamp(f.u, -W + 12, W - 12), v: f.v, life: 14 });
  }
  collect(dt) { this.rescue(dt); for (const o of this.items) { o.life -= dt; o.v -= 26 * dt; const p = this.alive.sort((a, b) => Math.hypot(o.u - a.u, o.v - a.v) - Math.hypot(o.u - b.u, o.v - b.v))[0]; if (!p) continue; const d = Math.hypot(o.u - p.u, o.v - p.v); if (d < 46 && !this.over) { const k = Math.min(1, (150 * dt) / d); o.u += (p.u - o.u) * k; o.v += (p.v - o.v) * k; } if (d < 11 && !this.over) { o.life = 0; /* 누가 먹어도 모두 함께 받는다 */ let used = false; for (const q of this.alive) if (o.kind === 'power' && q.power < this.best) { q.power++; used = true; } else if (o.kind === 'bomb' && q.bombs < 5) { q.bombs++; used = true; } else if (o.kind === 'evade' && EVADE.rest - q.nimble > EVADE.least) { q.nimble++; q.cd = Math.max(0, q.cd - 1); used = true; } if (!used) this.add(1000, p.i); this.emit('pick', { kind: o.kind, u: o.u, v: o.v, pl: p.i }); } } this.items = this.items.filter((o) => o.life > 0 && o.v > -this.H - 20); }
  /** 떨어진 친구: 조금 뒤 낙하산이 펴지고, 다른 사람이 닿으면 목숨 하나로 돌아온다 */
  rescue(dt) {
    for (const p of this.players) { const c = p.chute; if (!c) continue; c.t += dt; if (c.t < 0) continue; c.u = clamp(c.u0 + Math.sin(c.t * 0.8) * 14, -W + 14, W - 14); c.v = ease(c.v, clamp(c.v0, -this.H * 0.5, this.H * 0.15), 1, dt); const q = this.alive.find((o) => Math.hypot(o.u - c.u, o.v - c.v) < CREW.reach); if (!q) continue; Object.assign(p, { u: c.u, v: c.v, x: 0, y: 0, lives: 1, down: false, chute: null, safe: ME.safe + 1, power: Math.max(2, p.power), to: null, hurt: 0 }); this.add(2000, q.i); this.emit('rescue', { pl: p.i, by: q.i, u: p.u, v: p.v }); }
  }
  hurt(p = this.p) {
    if (p.down || p.safe > 0 || this.over || this.done || this.mode === 'win') return false; p.lives--; p.hurt = 0.5; p.safe = ME.safe; p.fresh = 0; p.roll = null; this.combo = 0; this.emit('hurt', { u: p.u, v: p.v, pl: p.i }); if (this.three) this.round.hits++; else { p.power = Math.max(1, p.power - 1); p.bombs = Math.max(ME.bombs, p.bombs); this.bullets = this.bullets.filter((b) => Math.hypot(b.u - p.u, b.v - p.v) > 125); if (this.players.length > 1) this.missiles = this.missiles.filter((b) => Math.hypot(b.u - p.u, b.v - p.v) > 40); }
    if (p.lives <= 0) { p.lives = 0; p.down = true; p.downs++; p.chute = { u0: p.u, v0: p.v, u: p.u, v: p.v, t: -(CREW.save + (p.downs - 1) * CREW.more) }; if (!this.alive.length) this.over = true; this.emit('down', { u: p.u, v: p.v, pl: p.i }); } return true;
  }
  clear() { this.done = true; const b = this.boss; const bonus = { life: this.alive.reduce((n, p) => n + p.lives, 0) * 5000, bomb: this.alive.reduce((n, p) => n + p.bombs, 0) * 1000, parts: b.parts.filter((q) => q.dead).length * 500 + (b.parts.every((q) => q.dead) ? 10000 : 0) }; this.bonus = bonus; this.score += bonus.life + bonus.bomb + bonus.parts; this.emit('clear'); }

  // ───── 3D 피하기 ─────
  /** how = missile 피하기 · wall 총알 벽 · bars 가르는 광선 · crack 숨은 약점 부수기. show = 보스의 3D 장면(bosses.js의 rounds) */
  threeD(how, show = {}) {
    this.mode = 'dodge'; this.wipe(); this.shots = []; this.rockets = []; this.items = []; this.foes = []; this.heavy = []; this.threats = []; this.beams = []; this.players.forEach((p, i) => { p.loop = null; p.x = (i - (this.players.length - 1) / 2) * 24; p.y = -4; p.yaw = 0; p.to = null; });
    const crack = how === 'crack'; this.round = { how, show, no: this.boss.data.rounds?.indexOf(show) ?? -1, t: 0, wait: crack ? 1.4 : 0.3, hits: 0, count: 0, time: show.until ? 999 : crack ? STRAFE.time : DODGE.time, far: show.far ?? DODGE.far, gun: 0 }; if (crack) this.aimAt(); if (how === 'belly') { const n = show.last ? 1 : 0; Object.assign(this.round, { wait: 1.6, zoom: 1, cy: 0, face: 0, need: BELLY.need[n] * this.scale(CREW.boss) }); this.round.left = this.round.need; for (const p of this.players) p.y = 14; } this.emit('three', { how, side: show.eye ? 'eye' : show.slide ? 'side' : null });
  }
  /** 약점이 손 닿는 데 들어오게 겨눔의 배율과 가운데 높이를 정한다 */
  aimAt() { const r = this.round; const l = this.boss.weak(r, 0); const xs = l.map((q) => Math.abs(q.x)); const ys = l.map((q) => q.flat ?? q.y); /* flat = 멀고 가까움을 빼고 본 높이: 늘 같다 */ r.cy = (Math.min(...ys) + Math.max(...ys)) / 2; r.zoom = r.show.zoom ?? Math.max(1, Math.max(...xs) / STRAFE.w, (Math.max(...ys) - Math.min(...ys)) / 2 / STRAFE.h); }
  /** 부술 약점이 겨눔 판에서 보이는 자리 */
  ports() { const r = this.round; return this.boss.weak(r, r.t).map((q) => ({ p: q.p, X: q.x, Y: q.y, x: q.x / r.zoom, y: (q.y - r.cy) / r.zoom })).filter((q) => Math.abs(q.x) < DODGE.w + 8); }
  threat(kind, o) { this.threats.push({ id: this.id++, kind, x: 0, y: 0, d: this.round.far, all: 1.75, t: 0, r: 13, from: 0, ...o }); }
  dodge(dt) {
    this.boss.idle(dt); const r = this.round; if (this.k3 < 1) return; r.t += dt; r.wait -= dt * (1 + this.grade * 0.25); const last = r.time; if (r.how === 'crack') this.crack(dt, r); else if (r.how === 'belly') this.belly(dt, r); else this.barrage(dt, r); const any = () => this.rnd() * 2 - 1;
    if (r.wait <= 0 && r.t < last - (r.how === 'wall' ? HAIL.all + 0.15 : 1.8) && !this.over && !this.mirror && !(r.how === 'wall' && this.threats.length)) { // 앞 물결의 총알이 다 지나간 뒤에 다음 고리: 안 그러면 새 고리 안으로 앞 물결이 날아든다
      r.count++; const all = this.alive; const p = all[r.count % all.length]; const at = (x, y, o) => this.threat('missile', { x: clamp(x, -DODGE.w, DODGE.w), y: clamp(y, -DODGE.h, DODGE.h), ...o });
      if (r.how === 'crack') { const l = this.ports().filter((q) => !q.p.dead); const left = this.boss.weak(r, r.t).filter((q) => !q.p.dead).length; r.wait = 1.05 + (left < 3 ? 0.35 : 0); const o = () => ({ all: 1.7 * (0.85 + this.rnd() * 0.45), r: 12, from: l.length ? l[Math.floor(this.rnd() * l.length)].x / 60 : 0 }); if (left && r.show.saber && r.count % 3 === 0) { this.saber(p, r); r.wait += 0.35; } else if (left) { for (const q of all) at(q.x + any() * 5, q.y + any() * 5, o()); if (r.count % 3 === 0) at(any() * DODGE.w, any() * DODGE.h, o()); } }
      else if (r.how === 'belly') { r.wait = r.show.last ? 1.25 : 1.6; if (r.count % 4 === 3) { r.wait += 0.9; this.threat('bar', { x: p.x, y: clamp(p.y, -26, 26), from: 0, all: 1.7, r: BARS.r }); } else for (const q of all) for (let i = 0; i < (r.show.last ? 2 : 1); i++) this.threat('missile', { x: q.x + any() * 5 + (i ? (this.rnd() < 0.5 ? -44 : 44) : 0), y: clamp(q.y + any() * 5, -DODGE.h, DODGE.h), all: 1.75 * (0.9 + this.rnd() * 0.35), r: 13 }); }
      else if (r.how === 'missile') { r.wait = Math.max(0.36, 0.62 - r.t * 0.025); const o = () => ({ all: 1.75 * (0.82 + this.rnd() * 0.5), from: any() }); for (const q of all) at(q.x + any() * 4, q.y + any() * 4, o()); if (r.count % 2) at(any() * DODGE.w, any() * DODGE.h, o()); }
      else if (r.show.saber) { r.wait = BARS.every * 1.15; this.saber(p, r); if (r.count % 3 === 0) { this.saber(p, r, 40); r.wait += 0.45; } }
      else if (r.how === 'bars') { const fierce = r.show.fierce ? 1 : 0; r.wait = BARS.every * (fierce ? 0.9 : 1.1); const a = [0, Math.PI / 2, 0.7, -0.7][(r.count + fierce) % 4]; const o = { all: BARS.all * (0.95 + this.rnd() * 0.25), r: BARS.r }; this.threat('bar', { x: p.x, y: p.y, from: a, ...o }); if (fierce || r.count % 3 === 0) this.threat('bar', { x: p.x + Math.sin(a) * 40, y: p.y - Math.cos(a) * 40, from: a + (fierce && r.count % 2 ? 0.5 : 0), ...o, all: o.all + 0.25 }); }
      else { const show = r.count === 1 ? HAIL.show[1] : 0; r.wait = 2.05 + show; let x; let y; do { x = any() * (DODGE.w - 16); y = any() * (DODGE.h - 14); } while (Math.hypot(x - p.x, y - p.y) < 34 || Math.hypot(x, y) < HAIL.r + 11 /* 미사일이 벌어지는 한가운데는 비켜서 */); this.threat('wall', { x, y, d: DODGE.far, all: HAIL.all + show, r: HAIL.r }); }
      this.emit(r.how === 'wall' ? 'wall' : r.how === 'bars' ? 'charge' : 'launch', {});
    }
    for (const m of this.threats) {
      const was = m.t; m.t += dt; m.d = r.far * (1 - m.t / m.all); if (m.kind === 'wall') { this.hail(m); for (const o of m.pods) if (o.at > was && o.at <= m.t) this.emit('boom3', { x: o.x, y: o.y, d: r.far * (1 - HAIL.deep), size: 0.42 }); for (const q of m.hail) if (q.at > was && q.at <= m.t) for (const p of this.judged) if (Math.hypot(p.x - q.x, p.y - q.y) < HAIL.hit && Math.hypot(p.x - m.x, p.y - m.y) > m.r && this.hurt(p)) m.struck = true; if (m.t >= m.all && !m.dead) { m.dead = true; if (!m.struck) { this.score += 500; this.emit('through'); } } continue; } if (m.t < m.all || m.dead) continue; if (m.kind === 'bar' && r.show.saber) { /* 꼬리 광선이 길을 따라 긋고 지나간다: 지나가는 순간에만 맞는다 */ const go = (t) => -BARS.long + 2 * BARS.long * Math.min(1, Math.max(0, t - m.all) / BARS.cut); if (was < m.all) this.emit('saber', {}); const c = Math.cos(m.from); const n = Math.sin(m.from); for (const p of this.judged) { const x = p.x - m.x; const y = p.y - m.y; const a = x * c + y * n; if (a >= go(was) - 2 && a < go(m.t) && Math.abs(x * n - y * c) < m.r + 1) this.hurt(p); } if (m.t >= m.all + BARS.cut) m.dead = true; continue; } m.dead = true; const hit = this.judged.filter((p) => { if (m.kind === 'bar') return Math.abs((p.x - m.x) * Math.sin(m.from) - (p.y - m.y) * Math.cos(m.from)) < m.r + 1; const far = Math.hypot(p.x - m.x, p.y - m.y); return far < m.r - 2 + DODGE.r; });
      for (const p of hit) this.hurt(p); if (m.kind === 'bar') this.emit('slash', { x: m.x, y: m.y, a: m.from }); else if (m.kind === 'missile') this.emit('boom3', { x: m.x, y: m.y, size: hit.length ? 0.26 : 0.4, past: !hit.length });
    }
    this.threats = this.threats.filter((m) => !m.dead); if (this.over || this.mirror) return;
    const all = r.how === 'belly' ? r.left <= 0 : r.how === 'crack' && this.boss.weak(r, r.t).every((q) => q.p.dead); if (all && r.t < last - 0.9) r.t = last - 0.9;
    if (r.t >= last) { this.mode = 'boss'; this.threats = []; this.bullets = []; const clean = r.how === 'crack' || r.how === 'belly' ? all : r.hits === 0; if (r.how === 'belly') for (const p of this.players) { p.x = 0; p.y = 0; } if (clean) this.score += 5000; this.beams = []; this.heavy = []; this.boss.stun = DODGE.stun + this.turning; for (const p of this.players) { p.safe = this.turning + 0.8; p.to = null; } this.emit('back', { clean, how: r.how }); }
  }
  /** 꼬리 광선이 그을 길: 번갈아 다른 쪽으로. beside = 사람에게서 옆으로 비킨 만큼(그만큼 늦게) */
  saber(p, r, beside = 0) { const flip = r.count % 2 ? 0 : Math.PI; const a = [0, 0.75, Math.PI / 2, -0.75][r.count % 4] + flip; this.threat('bar', { x: p.x - Math.sin(a) * beside, y: p.y + Math.cos(a) * beside, from: a, r: BARS.r, all: BARS.all * 0.95 + (beside ? BARS.cut + 0.1 : 0) }); }
  /** 쏟아지는 총알 [{ x, y 닿는 자리, at 닿는 때, from 나온 때, pod 어느 미사일에서, r, c 색 }]과 산탄 미사일 m.pods [{ x, y 벌어지는 자리, at 벌어지는 때 }]. 번호로 정해져 모두의 화면에서 같다. 고리 안으로는 오지 않는다 */
  hail(m) {
    if (m.hail) return m.hail; let n = (m.id * 7919 + 17) >>> 0; const R = () => { n = (Math.imul(n ^ (n >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return ((n ^ (n >>> 13)) >>> 0) / 2 ** 32; }; const late = m.all > HAIL.all + 0.1 ? HAIL.show[0] : 0; const order = [1, 2, 0, 3]; const list = [];
    m.pods = Array.from({ length: HAIL.pods }, (_, i) => ({ x: (i - (HAIL.pods - 1) / 2) * 17 + (R() - 0.5) * 6, y: (i % 2 ? 13 : -9) + (R() - 0.5) * 8, at: HAIL.open + late + order[i % 4] * HAIL.step, turn: (R() - 0.5) * 0.5, roll: R() * 6.28 }));
    for (let i = 0; i < HAIL.count; i++) { const pod = Math.floor(R() * HAIL.pods); const q = { x: (R() * 2 - 1) * HAIL.w, y: (R() * 2 - 1) * HAIL.h, at: m.all - R() * HAIL.first, from: m.pods[pod].at + R() * HAIL.spill, pod, r: 2.6 + R() * 1.9, c: Math.floor(R() * 5) }; if (Math.hypot(q.x - m.x, q.y - m.y) > m.r + 5) list.push(q); } return (m.hail = list);
  }
  /** 거미의 배꼽: 둘레를 날며 조준한 쪽으로 총이 저절로 나간다. 거미는 우리 쪽으로 천천히 몸을 돌린다. 배꼽이 다 견디면(need) 끝난다 */
  belly(dt, r) {
    const b = this.boss; const all = this.alive; const near = all.map((p) => wrap(p.x / BELLY.R - r.face)).sort((x, y) => Math.abs(x) - Math.abs(y))[0] ?? 0; const go = BELLY.turn[r.show.last ? 1 : 0] * dt; r.face += clamp(near, -go, go);
    if (r.left > 0) this.fire3(dt, 0.1, (p, q) => this.beams.push({ ...q, x: p.x, y: p.y }));
    this.beams = this.beams.filter((q) => { q.d += q.fast * dt; if (q.d < r.far) return true; if (r.left <= 0) return false; const hit = offBy(q.x, q.y, r.face, q.w === 'rocket' ? 1.5 : 1).on; b.chip(q.damage * (hit ? 0.5 : 0.12), q.by); if (hit) { r.left -= q.damage; this.emit('navel', { left: r.left / r.need }); if (r.left <= 0 && !this.mirror) { r.left = 0; this.emit('burst3', {}); if (r.show.last) for (const p of b.parts) if (p.shut && !p.dead) b.hurtPart(p, 1e9, q.by); } } return false; });
  }
  /** 3D로 피하는 동안에도 총은 저절로 보스를 겨눠 나간다. 다음 체력 줄 아래로는 안 깎인다 */
  barrage(dt, r) {
    const b = this.boss; const [bx, by] = b.chest(); const wide = b.data.form ? clamp(b.data.form.size[1][0] * b.unit * 0.55, 34, 80) : 60; const tall = b.data.form ? clamp(b.data.form.size[1][1] * b.unit * 0.7, 22, 64) : 26; if (r.t < r.time - 0.4) this.fire3(dt, 0.14, (p, q) => { const wing = q.w === 'rocket' ? q.o : q.s * (8 + Math.abs(q.o) * 0.7); /* 날개 끝에서 나가 보스의 온몸으로: 가운데로만 쏘면 우리 비행기에 가려 안 보인다 */ this.beams.push({ ...q, x0: p.x + wing, y0: p.y, x: p.x + wing, y: p.y, tx: q.w === 'laser' ? bx + q.s * (wide * 0.55 + Math.abs(q.o) * 3) + Math.sin(r.t * 1.7) * wide * 0.35 : bx + q.s * (0.15 + this.rnd() * 0.85) * wide, ty: by + tall * (q.w === 'laser' ? 0.45 : this.rnd() * 1.1 - 0.1) }); });
    this.beams = this.beams.filter((q) => { q.d += q.fast * dt; const k = Math.min(1, q.d / r.far); q.x = q.x0 + (q.tx - q.x0) * k; q.y = q.y0 + (q.ty - q.y0) * k; if (k < 1) return true; this.emit('hit3', { x: q.x, y: q.y, d: r.far }); b.chip(q.damage, q.by); return false; });
  }
  /** 3D에서는 모두 같은 박자(내 총)로 쏘므로, 저마다의 총의 세기를 그 박자에 맞춘다 */
  gunner(p) { return p.jet.punch * 0.1; }
  /** 3D 장면의 총과 유도탄: 위에서 쏘던 무기 그대로(사용자 요청 2026-12-31 "갑자기 총알만 쏘는거 같아"). 힘의 합은 비행기의 punch대로이고 유도탄이 그 안에서 제 몫을 갖는다. o = 옆 자리, s = 어느 쪽 날개, n = 미사일을 맞힐 때 치는 수 */
  fire3(dt, every, put) {
    if (this.over) return; for (const p of this.alive) { if (p.fresh !== null) continue; const j = p.jet; const all = this.gunner(p) * (1 + (p.power - 1) * 0.35) * 2; const n = j.rockets[p.power - 1]; const slow = j.gun === 'shell' ? DEEP.slow : 1;
      p.gun3 = (p.gun3 ?? 0) - dt; if (p.gun3 <= 0) { p.gun3 = Math.max(0, p.gun3 + every * slow); const list = j.shots[p.power - 1]; const sum = list.reduce((k, [, , m = 1]) => k + m, 0); for (const [o, , m = 1] of list) { p.flip = -(p.flip ?? 1); put(p, { w: j.gun, o: clamp(o, -6, 6), s: Math.sign(o) || p.flip, d: 14, fast: STRAFE.speed, damage: (all * slow * (n ? 1 - DEEP.share : 1) * m) / sum, n: (2 * slow * m) / sum, by: p.i }); } this.emit('gun', { pl: p.i, gun: j.gun }); }
      p.wait = Math.min(p.wait, j.rest) - dt; if (n && p.wait <= 0) { p.wait = j.rest; for (let i = 0; i < n; i++) put(p, { w: 'rocket', id: this.id++, o: i % 2 ? 5 : -5, s: i % 2 ? 1 : -1, i, d: 14, fast: DEEP.rocket, damage: (all * DEEP.share * j.rest) / every / n, n: 0.5, by: p.i }); this.emit('launch', { u: p.u, v: p.v, ours: true }); } }
  }
  /** 1인칭에서 날아오는 미사일이 겨눔 판의 어디에 보이나 { x, y, d }. 보스에서 나와 눈앞(near)의 고리까지 곧게 온다(그리는 자리는 scene.js의 near) */
  inbound(m, r = this.round) { const k = m.t / m.all; const e = k * k * (3 - 2 * k); const n = INBOUND.near / r.far; const w = 1 - e + n * e; m.gun ??= this.ports().map((q) => [q.x, q.y]).sort((a, b) => Math.abs(a[0] - m.from * 60) - Math.abs(b[0] - m.from * 60))[0] ?? [m.from * 60, 0]; return { x: (m.gun[0] * (1 - e) + m.x * n * e) / w, y: (m.gun[1] * (1 - e) + m.y * n * e) / w, d: r.far * w }; } // gun = 쏘아 나온 발사구
  /** 쏘는 순간 조준한 쪽에 미사일이 있었으면(b.goal) 총알이 그 미사일까지 휘어 가서 맞는다 */
  intercept(b, r) {
    const m = this.threats.find((q) => q.id === b.goal); if (!m || m.dead) return false; if (b.d < this.inbound(m, r).d) return false; m.hits = (m.hits ?? 0) + (b.n ?? 1); if (m.hits >= INBOUND.hits && !this.mirror) { m.dead = true; this.score += INBOUND.score; if (this.players[b.by]) this.players[b.by].points += INBOUND.score; this.emit('shot3', { id: m.id, x: m.x, y: m.y, d: Math.round(this.inbound(m, r).d) }); } return true;
  }
  /** 3D에서 겨눈 곳으로 쏘아 약점을 부순다. 총알은 멀어질수록 겨눔의 배율만큼 벌어져 보이는 자리에 닿는다 */
  crack(dt, r) {
    if (r.t < r.time - 0.5) this.fire3(dt, 0.1, (p, q) => { const lock = r.show.eye ? this.lockOn(p) : null; const at = r.show.eye ? this.sightOf(p, r) : p; this.beams.push({ ...q, goal: lock?.missile?.id, aside: !at, yaw: p.yaw, px: p.x, x: (at?.x ?? 0) + (r.show.eye ? 0 : q.o), y: at?.y ?? 0, py: p.y }); });
    const ports = this.ports(); this.beams = this.beams.filter((b) => { b.d += b.fast * dt; if (r.show.eye && this.intercept(b, r)) return false; if (b.d < r.far) return true; const X = b.x * r.zoom; const Y = r.cy + b.y * r.zoom; if (b.aside) return false; const wide = STRAFE.reach * (b.w === 'rocket' ? 2 : 1); /* 유도탄은 겨눈 곳 가까이의 약점을 따라간다 */ const q = ports.filter((o) => !o.p.dead && Math.abs(o.x - b.x) < wide && Math.abs(o.y - b.y) < wide).sort((l, m) => Math.hypot(l.x - b.x, l.y - b.y) - Math.hypot(m.x - b.x, m.y - b.y))[0]; this.emit('hit3', { x: X, y: Y, d: r.far }); if (q) { this.boss.hurtPart(q.p, b.damage, b.by); if (q.p.dead) this.emit('boom3', { x: q.X, y: q.Y, d: r.far - 6, size: 0.9 }); } return false; });
  }
}
