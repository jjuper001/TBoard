// 같이 하기에서 참가한 사람의 세상: 받은 상태 두 개 사이를 이어 부드럽게 보여 주고, 내 캐릭터는 기다리지 않고 바로 움직인다
// (DOM·네트워크 없음. render.js가 World와 똑같이 읽는다)
import { Props } from './props.js?v=4bea1574';
import { PLAYER_SPEED, startAt } from './game.js?v=4bea1574';
import { hold } from './wall.js?v=4bea1574';
import { footing, openLand } from './terrain.js?v=4bea1574';
import { COUNTER, threat, counterEvent } from './counter.js?v=4bea1574';
import { use, advance, canUse, skillOf } from './skill.js?v=4bea1574';

const DELAY = 0.12;     // 이만큼 지난 모습을 그린다 (늦게 온 상태를 기다릴 여유). 서버를 거치면 소식이 뜸해 더 길게 (wait)
const mix = (a, b, k) => a + (b - a) * k;
const TAU = Math.PI * 2;

export class Replica {
  /** roster = [{ id, name, color, hero }] (판을 연 사람이 첫 번째), index = 나 */
  constructor(roster, index, pvp = false, map = 'forest') {
    if (Props.on(map)) this.props = new Props(map);
    Object.assign(this, openLand(map)); this.stage = 0; this.mission = null;
    this.coop = true;
    this.roster = roster; this.index = index;
    this.pvp = pvp; this.eye = index; this.zone = null; this.ko = 0; // 겨루기: eye = 화면의 주인공 (쓰러지면 구경하는 사람)
    this.queue = []; this.time = null; this.events = []; this.gemsAt = null; this.gemsBefore = null;
    this.t = 0; this.level = 1; this.xp = 0; this.bosses = [];
    this.players = roster.map((p, i) => ({ ...p, index: i, ...startAt(i), hp: 1, maxHp: 1, face: 1, dx: 1, dy: 0, moving: false, walked: 0, hurt: 0, kills: 0, sum: { dmg: 0, xp: 0, downs: 0, backs: 0 }, revive: 0, revives: 0, aura: null, down: false, gone: false, cool: 0, charges: 1, shield: 0, act: null, ghost: 0, guard: 0 }));
    this.enemies = []; this.shots = []; this.zones = []; this.bullets = []; this.items = []; this.gems = []; this.marks = []; this.wall = null;
    this.delay = DELAY;
    this.move = 1;      // 내 이동 속도 배율 (build로 받음)
    this.busy = false;  // 고르는 중이면 움직이지 않는다
    this.ended = null;
  }

  /** 소식이 오는 간격(밀리초, 직접 연결은 0)에 맞춰 얼마나 늦춰 그릴지 */
  wait(gap) { this.delay = gap ? Math.min(0.75, DELAY + (gap / 1000) * 1.3) : DELAY; }
  get me() { return this.players[this.eye]; }
  /** 겨루기: 화면 밖 상대는 자리를 받지 못한다 */
  hides(o) { return !!o.hidden; }
  get kills() { return this.players.reduce((n, p) => n + p.kills, 0); }

  /** 직업 스킬: 내 캐릭터는 기다리지 않고 바로. 쓴 방향을 돌려준다 (여는 사람에게 알릴 것) */
  useSkill() {
    const me = this.players[this.index];
    if (this.eye !== this.index || this.busy || this.time === null || !canUse(me)) return null;
    const dir = { dx: me.dx, dy: me.dy }; if (this.countering && threat(this, me)) { me.guard = COUNTER.guard; this.events.push(counterEvent(this, me)); return { ...dir, counter: true }; } this.events.push(...use(me, me.dx, me.dy, true, this.wall)); return dir;
  }
  /** 받은 일. 내 스킬은 이미 보여 줬고, 남의 스킬은 그 사람의 몸짓으로 */
  take(events, eye) {
    for (const e of events) {
      e.pl ??= eye; // 회복·줍기·소리처럼 나에게만 오는 일에는 누구 것인지가 따로 안 적혀 온다
      if (e.type === 'skill') {
        if (e.pl === this.index) continue;
        const p = this.players[e.pl]; if (p) p.guard = skillOf(p.hero).guard ?? 0;
        if (p && (e.kind === 'dash' || e.kind === 'jump')) { const { time, dist } = skillOf(p.hero); p.act = { kind: e.kind, t: 0, dur: time, dist, dx: e.dx, dy: e.dy }; }
      }
      if (e.type === 'counter' && e.pl === this.index) continue; // 내 반격은 이미 보여 줬다
      this.events.push(e);
    }
  }

  push(s) {
    if (!s || s.players.length !== this.players.length || !!s.zone !== this.pvp) return;
    const last = this.queue.at(-1);
    if (last && s.t <= last.t) { if (s.t > last.t - 5) this.take(s.events, s.eye ?? this.index); return; } // 순서가 뒤바뀐 것은 일만 챙긴다
    this.queue.push(s);
    if (this.queue.length > 24) this.queue.shift();
    this.take(s.events, s.eye ?? this.index);
    if (this.events.length > 400) this.events.splice(0, this.events.length - 400);
    if (s.gems) { this.gemsBefore = this.gemsAt; this.gemsAt = { t: s.t, gems: s.gems }; }
    if (this.pvp) {
      this.ko = s.ko;
      if (s.eye !== this.eye) { this.eye = s.eye; this.queue = [s]; this.time = s.t; Object.assign(this.me, s.players[s.eye]); } // 구경 시작: 화면을 옮긴다
      if (this.eye !== this.index) return;
    }
    // 내 체력·쓰러짐은 가장 새 것을 바로
    const mine = s.players[this.index]; const me = this.me; const wasDown = me.down;
    Object.assign(me, { hp: mine.hp, maxHp: mine.maxHp, shield: mine.shield, charges: mine.charges, down: mine.down, gone: mine.gone, hurt: mine.hurt, revive: mine.revive, revives: mine.revives, kills: mine.kills, sum: mine.sum ?? me.sum, aura: mine.aura });
    // 보스의 장벽: 막 갇혔으면 불려 온 자리로 옮긴다
    if (!this.pvp) { const { wall } = s; if (wall?.on && !(this.wall?.on && Math.hypot(this.wall.x - wall.x, this.wall.y - wall.y) < 2)) { me.act = null; me.x = mine.x; me.y = mine.y; } this.wall = wall; }
    if (this.time === null || (mine.down && !wasDown)) { me.x = mine.x; me.y = mine.y; }
  }

  update(input, dt) {
    const me = this.me;
    const l = Math.hypot(input.x, input.y); const x = l > 1 ? input.x / l : input.x; const y = l > 1 ? input.y / l : input.y;
    const own = this.eye === this.index; // 구경하는 동안은 받은 대로 움직인다
    const leap = !!this.players[this.index].act;
    for (const p of this.players) advance(p, dt, own && p === me && !this.busy);
    if (own) me.moving = !leap && l > 0.08 && !me.down && !this.busy && this.time !== null;
    if (own && me.moving) {
      const v = PLAYER_SPEED * this.move * footing(this.map, me.x, me.y);
      me.x += x * v * dt; me.y += y * v * dt; me.walked += Math.min(1, l) * v * dt;
      me.dx = x / Math.hypot(x, y); me.dy = y / Math.hypot(x, y);
      if (Math.abs(x) > 0.05) me.face = x > 0 ? 1 : -1;
    }
    if (own && !leap && !me.down && this.time !== null) this.props?.push(this.map, me, 9);
    if (own && this.wall?.on) hold(this.wall, me);
    const last = this.queue.at(-1); if (!last) return;
    // 그리는 시각: 받은 것보다 조금 뒤. 멀어지면 천천히 따라가고, 크게 벌어지면 바로 맞춘다
    const want = last.t - this.delay;
    if (this.time === null || Math.abs(want - this.time) > 0.6) this.time = want;
    else this.time = Math.min(last.t, this.time + dt * (1 + Math.max(-0.3, Math.min(0.3, (want - this.time) * 2))));
    this.sample();
  }

  sample() {
    const q = this.queue; const t = this.time;
    while (q.length > 2 && q[1].t <= t) q.shift();
    const a = q[0]; const b = q[1] ?? a;
    const k = b === a ? 1 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
    for (const id of b.broken) this.props?.broken.add(id);
    this.t = mix(a.t, b.t, k); this.level = b.level; this.xp = b.xp; this.bosses = b.bosses.map((o, i) => { const q = a.bosses[i]; return q?.kind === o.kind && o.x !== undefined && Math.hypot(q.x - o.x, q.y - o.y) < 400 ? { ...o, x: mix(q.x, o.x, k), y: mix(q.y, o.y, k) } : o; });
    b.players.forEach((p, i) => {
      if (i === this.index && this.eye === this.index) return;
      if (p.hidden) { Object.assign(this.players[i], p, { aura: null }); return; }
      const o = a.players[i].hidden ? p : a.players[i]; const far = Math.hypot(p.x - o.x, p.y - o.y) > 200;
      Object.assign(this.players[i], p, { x: far ? p.x : mix(o.x, p.x, k), y: far ? p.y : mix(o.y, p.y, k), walked: Math.abs(p.walked - o.walked) > 200 ? p.walked : mix(o.walked, p.walked, k) });
    });
    if (!this.pvp) { this.map = b.map; this.stage = b.stage; this.mission = b.mission && { ...b.mission, left: Math.max(0, b.mission.left - (t - b.t)) }; }
    // 보스 기술 안내: 받은 뒤 흐른 만큼 더 채운다. 많이 늦춰 그릴 때는 피할 틈이 줄지 않게 가장 새 것을 바로 보여 준다
    const slow = this.delay > 0.2; const c = slow ? q.at(-1) : b; const more = slow ? Math.max(0, t + this.delay - c.t) : t - b.t;
    this.marks = c.marks.map((m) => ({ ...m, t: Math.min(m.dur, Math.max(0, m.t + more)) }));
    if (b.zone) { const f = a.zone; const g = b.zone; this.zone = { ...g, x: mix(f.x, g.x, k), y: mix(f.y, g.y, k), r: mix(f.r, g.r, k) }; }
    const place = (o) => { if (o.owner >= 0) { const p = this.players[o.owner]; if (p) { o.x = p.x + o.dx; o.y = p.y + o.dy; } } return o; };
    const blend = (from, to, kk = k) => {
      if (from === to) return to.map((o) => place({ ...o }));
      const old = new Map(from.map((o) => [o.id, o])); const out = [];
      for (const o of to) {
        const p = old.get(o.id);
        if (!p) { if (kk > 0.5) out.push(place({ ...o })); continue; }
        const n = { ...o };
        if (Math.abs(o.x - p.x) + Math.abs(o.y - p.y) < 160) { n.x = mix(p.x, o.x, kk); n.y = mix(p.y, o.y, kk); }
        if (o.owner >= 0) { n.dx = mix(p.dx, o.dx, kk); n.dy = mix(p.dy, o.dy, kk); }
        if (o.rot !== undefined) { let d = o.rot - p.rot; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; n.rot = p.rot + d * kk; }
        out.push(place(n));
      }
      return out;
    };
    for (const name of ['enemies', 'shots', 'zones', 'bullets', 'items']) this[name] = blend(a[name], b[name]);
    // 보석은 가끔만 온다
    const g = this.gemsAt; const h = this.gemsBefore;
    if (g) this.gems = h ? blend(h.gems, g.gems, Math.max(0, Math.min(1, (t + this.delay - g.t) / Math.max(0.05, g.t - h.t)))) : g.gems;
  }
}
