// 판타지 런 규칙: 달리기·뛰기·미끄러지기·매달리기, 부딪힘, 아이템. DOM 없음 (시험에서도 import)
// 화면은 run을 읽어 그리고, run.events에 쌓인 일(소리·번쩍임)을 매 장면 꺼내 간다
import { STEP, JUMP, BODY, HP, SAFE, FEVER, POWER, STAGES, STAGE_SEC, HEROES, DEFAULT_HERO, speedAt, timeAt } from './data.js?v=f49a6482';
import { PATTERNS, RAIDS, raid } from './patterns.js?v=f49a6482';

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 움직임만 따로: 시험에서 길이 있는지 찾아볼 때도 쓴다 */
export const newBody = (jumps = 2) => ({ x: 0, y: 0, vy: 0, left: jumps, jumps, slide: false, ground: true, floor: 0, hang: null, swing: 0, let: null });
const ROPE = { len: 150, wide: 0.95, arc: 215 }; // 덩굴: 길이, 흔들리는 각도, 흔들리는 길의 길이 (달리던 빠르기로 지나간다)
export const ropeEnd = (o, a) => ({ x: o.x + Math.sin(a) * ROPE.len, y: o.y - Math.cos(a) * ROPE.len });
/** 덩굴은 가만히 있을 때 다가오는 쪽으로 기울어 있다 */
export const REST = -0.5;
const PAD = 1090; // 북을 밟았을 때 튀어 오르는 빠르기
/**
 * 움직이는 장애물이 지금 있는 곳. 시간이 아니라 달리는 사람과의 거리로 정한다 → 누가 어떻게 달려도 같은 박자로 만난다
 * 어느 것이나 거리가 0일 때(만날 때) 놓인 자리에 있다
 */
export function placeOf(o, bx) {
  const d = o.x - bx;
  if (o.kind === 'shot') return { x: o.x + d * 0.7, y: o.y };
  if (o.kind === 'bat') return { x: o.x + d * 0.35, y: o.y + Math.sin(d / 62) * 34 * Math.max(0, Math.min(1, (Math.abs(d) - 70) / 260)) };
  if (o.kind === 'icicle') return { x: o.x, y: Math.max(0, Math.min(1, (d - 130) / 150)) ** 0.6 * 250 };
  return { x: o.x, y: o.base ?? 0 };
}

/**
 * 한 걸음. input = { jump: 방금 눌렀나, slide: 누르고 있나 }, solid = 구덩이를 땅처럼 (질주 중)
 * @returns {string[]} 이번에 한 일: jump again land grab swing off perfect slide
 */
export function move(b, input, objs, speed, dt, solid = false) {
  const did = [];
  if (b.hang?.kind === 'rope') {
    b.swing += (speed * 1.1 * dt) / ROPE.arc; const a = REST + (ROPE.wide - REST) * Math.sin(Math.min(1, b.swing) * Math.PI / 2); const at = ropeEnd(b.hang, a);
    b.x = Math.max(b.x, at.x); b.y = at.y - BODY.hand;
    if (input.jump || b.swing >= 1) { const good = input.jump && b.swing > 0.5; b.vy = input.jump ? (good ? JUMP.first * 1.08 : JUMP.again) : 560; b.left = 1; b.let = b.hang; b.hang = null; b.ground = false; did.push(good ? 'perfect' : 'off'); }
    return did;
  }
  if (b.hang?.kind === 'wire') {
    b.x += speed * 1.22 * dt; const o = b.hang; const q = (b.x - o.x) / o.w; b.y = o.y + (o.y1 - o.y) * q - BODY.hand;
    if (input.jump) { b.vy = JUMP.again; b.left = b.jumps - 1; b.let = o; b.hang = null; did.push('off'); } else if (q >= 1) { b.vy = 330; b.left = b.jumps - 1; b.let = o; b.hang = null; did.push('off'); } else if (input.slide) { b.vy = -200; b.let = o; b.hang = null; b.left = b.jumps - 1; }
    b.ground = false; return did;
  }
  b.x += speed * dt;
  const hole = !solid && objs.some((o) => o.kind === 'pit' && b.x > o.x && b.x < o.x + o.w);
  if (b.ground) for (const o of objs) if (o.kind === 'pad' && b.floor === 0 && Math.abs(b.x - o.x) < 24) { b.vy = PAD; b.ground = false; b.slide = false; b.left = b.jumps - 1; did.push('spring'); }
  if (b.ground && b.floor > 0 && !objs.some((o) => o.kind === 'ledge' && o.y === b.floor && b.x > o.x - 8 && b.x < o.x + o.w + 8)) { b.ground = false; b.floor = 0; b.left = Math.min(b.left, b.jumps - 1); b.vy = 0; } // 발판 끝
  if (b.ground && b.floor === 0 && hole) { b.ground = false; b.left = Math.min(b.left, b.jumps - 1); b.vy = 0; }
  if (input.jump && b.left > 0) { did.push(b.ground ? 'jump' : 'again'); b.vy = b.ground ? JUMP.first : JUMP.again; b.left--; b.ground = false; b.slide = false; }
  if (!b.ground) {
    if (input.slide && b.vy < 420) b.vy = Math.min(b.vy, JUMP.fall);
    b.vy -= JUMP.gravity * dt; const from = b.y; b.y += b.vy * dt;
    if (b.vy < 0) for (const o of objs) if (o.kind === 'ledge' && from >= o.y && b.y <= o.y && b.x > o.x - 8 && b.x < o.x + o.w + 8) { b.y = o.y; b.vy = 0; b.ground = true; b.floor = o.y; b.left = b.jumps; b.let = null; did.push('land'); return slideOn(b, input, did); }
    if (b.y <= 0 && from > -14 && !hole) { b.y = 0; b.floor = 0; b.vy = 0; b.ground = true; b.left = b.jumps; b.let = null; did.push('land'); }
    if (b.y > 0) for (const o of objs) { // 손이 닿으면 저절로 매달린다
      if (o === b.let) continue; const hand = b.y + BODY.hand;
      if (o.kind === 'wire' && !input.slide && b.x > o.x && b.x < o.x + o.w - 12 && Math.abs(hand - (o.y + ((o.y1 - o.y) * (b.x - o.x)) / o.w)) < 20 + Math.abs(b.vy) * dt) { b.hang = o; did.push('grab'); break; }
      if (o.kind === 'rope' && !input.slide) { const e = ropeEnd(o, REST); if (b.x > e.x - 24 && b.x < e.x + 40 && hand > e.y - 26 && hand < e.y + 70) { b.hang = o; b.swing = 0; did.push('swing'); break; } }
    }
  }
  return slideOn(b, input, did);
}
function slideOn(b, input, did) { const low = b.ground && !!input.slide; if (low && !b.slide) did.push('slide'); b.slide = low; return did; }

export const BOX = { spike: { half: 11, y0: 0, y1: 30 }, wall: { half: 12, y0: 0, y1: 84 }, bar: { half: 0, y0: 30, y1: 300 }, shot: { half: 11, y0: -14, y1: 12 }, bat: { half: 11, y0: -14, y1: 12 }, icicle: { half: 9, y0: 0, y1: 34 } };
/** 부딪힌 장애물. big = 거인이면 몸이 크다 */
export function hits(b, objs, big = 1) {
  const top = b.y + (b.slide ? BODY.low : BODY.tall) * big;
  for (const o of objs) { const q = BOX[o.kind]; if (!q || o.broken) continue; const at = placeOf(o, b.x); const x0 = at.x - q.half; const x1 = at.x + (o.w ?? 0) + q.half; if (b.x + BODY.half * big > x0 && b.x - BODY.half * big < x1 && top > at.y + q.y0 && b.y < at.y + q.y1) return o; }
  return null;
}
/** 구간 하나를 x부터 놓는다 */
export function lay(pattern, x, speed, id = () => 0) {
  const out = []; pattern[3]((kind, at, v = {}) => { const o = { id: id(), kind, x: x + at * speed, ...v }; if (v.w) o.w = v.w * speed; if (kind === 'rope') o.y = 262; out.push(o); }); return out;
}

const LOOT = ['candy', 'ruby', 'chest', 'potion', 'magnet', 'giant', 'turbo'];
/** 배경 하나(STAGE_SEC초)의 흐름: 숨 고르기 → 점점 빽빽하게, 갈림길 둘 → 습격 → 보물길 */
const FLOW = { easy: 0.1, forks: [0.22, 0.46], raid: 0.63 };

export class Run {
  constructor(hero = DEFAULT_HERO, { seed = (Math.random() * 2 ** 32) >>> 0 } = {}) {
    this.hero = hero; const h = HEROES[hero]; this.h = h; this.rand = rng(seed); this.nextId = 1;
    this.b = newBody(h.jumps ?? 2); this.objs = []; this.madeTo = 700; this.recent = []; this.plan = { stage: -1, forks: 0, raid: false };
    this.raid = null; this.draft = false; this.drafted = 0; this.chests = 0; this.raids = 0; // raid = 지금 겪는 습격 { from, to, boss, name, hurt }, draft = 친구 바로 뒤(같이 달리기)
    this.t = 0; this.speed = speedAt(0); this.boost = 0; this.maxHp = HP.max * (h.hp ?? 1); this.hp = this.maxHp; this.safe = 0;
    this.score = 0; this.candy = 0; this.combo = 0; this.fever = 0; this.feverLeft = 0; this.power = { magnet: 0, giant: 0, turbo: 0 }; this.potionAt = 9; this.powerAt = 14;
    this.stage = 0; this.over = false; this.events = []; this.lift = 0; this.falls = 0; this.hitCount = 0; this.grabs = 0;
    this.make();
  }
  emit(type, data = {}) { if (this.events.length < 200) this.events.push({ type, x: this.b.x, y: this.b.y, ...data }); }
  get rush() { return this.feverLeft > 0 || this.power.turbo > 0; }
  get strong() { return this.rush || this.power.giant > 0; }
  get distance() { return Math.floor(this.b.x / 50); }
  get need() { return Math.round(FEVER.need * (this.h.fever ?? 1)); }

  /** 지금 자리가 몇 번째 배경인지 (0부터) */
  get place() { return timeAt(this.b.x) / STAGE_SEC; }

  /** 앞길을 이어 붙인다. 자리만 보고 정해서 같은 시드면 누가 달려도 같은 길이다 */
  make() {
    while (this.madeTo < this.b.x + 2600) {
      const eta = timeAt(this.madeTo); const level = Math.floor(eta / STAGE_SEC); const part = eta / STAGE_SEC - level; const here = level % STAGES.length; const speed = speedAt(this.madeTo);
      if (this.plan.stage !== level) this.plan = { stage: level, forks: 0, raid: false };
      const p = this.next(level, part, here); this.recent = [p[0], ...this.recent].slice(0, 3); const objs = lay(p, this.madeTo, speed, () => this.nextId++);
      if (p[0] === '습격') { const calm = objs.findIndex((o) => o.kind === 'calm'); const [end] = objs.splice(calm, 1); objs.push({ id: this.nextId++, kind: 'raid', x: this.madeTo, w: end.x - this.madeTo, ...RAIDS[here] }); }
      const spot = objs.filter((o) => o.kind === 'candy');
      if (spot.length && eta > this.potionAt) { this.potionAt = eta + 12 + this.rand() * 4; const o = spot[Math.floor(spot.length / 2)]; o.kind = 'potion'; }
      else if (spot.length && eta > this.powerAt) { this.powerAt = eta + 13 + this.rand() * 8; const o = spot[Math.floor(spot.length / 2)]; o.kind = ['magnet', 'giant', 'turbo'][Math.floor(this.rand() * 3)]; }
      this.objs.push(...objs); this.madeTo += (p[2] + Math.max(0.1, 0.5 - level * 0.05 - part * 0.45)) * speed;
    }
    const back = this.b.x - 700; if (this.objs[0] && this.objs[0].x + (this.objs[0].w ?? 0) < back) this.objs = this.objs.filter((o) => o.x + (o.w ?? 0) > back);
  }

  /** 다음 구간 고르기 */
  next(level, part, here) {
    const { plan } = this; const pick = (list) => { const fresh = list.filter((p) => !this.recent.includes(p[0])); const from = fresh.length ? fresh : list; return from[Math.floor(this.rand() * from.length)]; }; const can = PATTERNS.filter((p) => p[1] <= level);
    if (!plan.raid && part >= FLOW.raid) { plan.raid = true; return raid(here, Math.floor(this.rand() * 2)); }
    if (part < FLOW.easy || plan.raid) return this.rand() < 0.5 ? pick(can.filter((p) => p[4]?.calm)) : pick(can.filter((p) => !p[4] && p[1] === 0));
    if (plan.forks < 2 && part >= FLOW.forks[plan.forks]) { plan.forks++; return pick(can.filter((p) => p[4]?.fork)); }
    const home = this.rand() < 0.6; return pick(can.filter((p) => (home ? p[4]?.home === here : !p[4]))); // 열에 여섯은 이 배경에만 있는 것
  }

  update(input = {}, dt = STEP) {
    if (this.over) return; const { b } = this;
    this.t += dt; this.safe = Math.max(0, this.safe - dt); this.boost *= Math.max(0, 1 - 2.2 * dt);
    for (const k of Object.keys(this.power)) this.power[k] = Math.max(0, this.power[k] - dt);
    this.speed = speedAt(b.x); const rate = (this.feverLeft > 0 ? FEVER.speed : this.power.turbo > 0 ? 1.7 : 1) + this.boost + (this.draft ? 0.12 : 0); if (this.draft) this.drafted += dt;
    const near = this.objs.filter((o) => o.x < b.x + 160 && o.x + (o.w ?? 0) > b.x - 160); this.siege();
    if (this.lift > 0) { // 구덩이에 빠지면 박쥐들이 건너편으로 옮겨 준다
      this.lift -= dt; b.x += this.speed * 1.3 * dt; b.y += (120 - b.y) * Math.min(1, dt * 7); b.vy = 0; b.ground = false; b.left = b.jumps; if (this.lift <= 0) this.lift = this.objs.some((o) => o.kind === 'pit' && b.x > o.x - 20 && b.x < o.x + o.w + 40) ? 0.05 : 0;
    } else {
      for (const what of move(b, input, near, this.speed * rate, dt, this.rush || this.power.giant > 0)) { if (what === 'perfect') { this.boost = 0.7; this.score += 300; } if (what === 'grab' || what === 'swing') this.grabs++; this.emit(what); }
      if (b.y < -130) { this.falls++; this.hurt(HP.fall); b.hang = null; b.let = null; b.y = -40; this.lift = 0.5; this.emit('fall'); }
    }
    const big = this.power.giant > 0 ? 1.7 : 1; const o = this.lift > 0 ? null : hits(b, near, big);
    if (o) { if (this.strong) { o.broken = true; this.score += 100; this.emit('smash', { x: o.x, y: 30, kind: o.kind }); } else if (!this.safe) { this.hitCount++; this.hurt(HP.hit); this.boost = -0.35; this.emit('hit'); } }
    this.collect(dt, big);
    this.score += this.speed * rate * dt * 0.1;
    if (this.feverLeft > 0) { this.feverLeft -= dt; if (this.feverLeft <= 0) { this.feverLeft = 0; this.safe = SAFE; this.emit('calm'); } }
    else this.hp -= (HP.drain + this.t * HP.drainMore) * dt;
    const stage = Math.floor(this.place); if (stage > this.stage) { this.stage = stage; this.emit('stage', { name: STAGES[stage % STAGES.length].name }); }
    if (this.hp <= 0) { this.hp = 0; this.over = true; this.emit('over'); return; }
    this.make();
  }
  /** 습격: 들어서면 알리고, 한 번도 안 맞고 넘기면 상을 준다 */
  siege() {
    const { b } = this; if (this.raid) { if (b.x > this.raid.to) { const clean = this.raid.hurt === this.hitCount + this.falls; this.raids++; if (clean) { this.score += 500; this.hp = Math.min(this.maxHp, this.hp + 6); } this.emit('raidEnd', { clean }); this.raid = null; } return; }
    const o = this.objs.find((q) => q.kind === 'raid' && b.x > q.x && b.x < q.x + q.w); if (o) { this.raid = { from: o.x, to: o.x + o.w, boss: o.boss, name: o.name, hurt: this.hitCount + this.falls }; this.emit('raid', { name: o.name }); }
  }
  hurt(n) { this.hp -= n * (this.h.hit ?? 1); this.safe = SAFE; this.combo = 0; }

  charge(n) { if (this.feverLeft) return; this.fever += n; if (this.fever >= this.need) { this.fever = 0; this.feverLeft = FEVER.sec + (this.h.feverSec ?? 0); this.b.hang = null; this.lift = 0; this.emit('fever'); } }

  collect(dt, big) {
    const { b } = this; const pull = this.power.magnet > 0 || this.rush ? 330 : this.h.pull ?? 0; const cy = b.y + 24;
    let gone = false;
    for (const o of this.objs) {
      if (!LOOT.includes(o.kind)) continue; const dx = b.x - o.x; if (dx > 200 || dx < -360) continue; const dy = cy - o.y; const d = Math.hypot(dx, dy);
      if (pull && d < pull) { const v = Math.min(d, (760 + this.speed) * dt); o.x += (dx / (d || 1)) * v; o.y += (dy / (d || 1)) * v; }
      if (Math.hypot(b.x - o.x, cy - o.y) > (o.kind === 'chest' ? 42 : 32) * big + 6) continue;
      o.got = true; gone = true;
      if (o.kind === 'candy') {
        this.candy++; this.combo++; this.score += 10 + Math.min(40, Math.floor(this.combo / 10) * 2); this.emit('candy', { x: o.x, y: o.y, n: this.combo });
        this.charge(1);
      } else if (o.kind === 'ruby') { this.candy += 5; this.combo++; this.score += 60; this.emit('ruby', { x: o.x, y: o.y }); this.charge(2);
      } else if (o.kind === 'chest') { this.chests++; this.candy += 10; this.score += 400; this.emit('chest', { x: o.x, y: o.y }); this.charge(4);
      } else if (o.kind === 'potion') { this.hp = Math.min(this.maxHp, this.hp + HP.potion * (this.h.potion ?? 1)); this.score += 50; this.emit('potion', { x: o.x, y: o.y }); }
      else { this.power[o.kind] = POWER[o.kind].sec * (this.h.long?.[o.kind] ?? 1); if (o.kind === 'turbo') b.hang = null; this.emit('power', { kind: o.kind, x: o.x, y: o.y }); }
    }
    if (gone) this.objs = this.objs.filter((o) => !o.got);
  }
}
