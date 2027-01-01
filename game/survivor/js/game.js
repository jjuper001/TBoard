// 판타지 서바이벌 규칙: 움직임·몬스터·경험치·레벨 업 선택지·진화 (무기는 weapons.js, 기술은 skill.js, 보스 기술은 boss.js). DOM 없음 (테스트에서도 import)
// 화면은 world를 읽어 그리고, world.events에 쌓인 일(소리·숫자·번쩍임)을 매 장면 꺼내 간다.
//
// 사람은 world.players에 있다. 혼자 하기는 한 명, 같이 하기(coop)는 2~8명이고 빈자리는 봇(bot.js)이 채울 수 있다. 규칙은 판을 여는 한 사람의 기기에서만 돈다.
// - world.p = "지금 차례인 사람": 무기를 쏘거나 줍는 동안 as(사람, 할 일)로 바뀐다. 평소에는 첫 번째 사람
// - 혼자 하기: 레벨 업·상자를 고르는 동안 세상이 멈춘다 (world.phase)
// - 겨루기(pvp.js의 Arena)는 이 규칙 위에 구름·사람끼리 공격을 더한다. 여기서는 몇 군데(targets·scale·pace·near의 owner 등)만 바꿀 수 있게 열어 둔다
// - 같이 하기: 세상은 멈추지 않고 고르는 사람만 보호받는다 (사람마다 p.phase). 쓰러지면 친구가 옆에 서서 일으키고, 모두 쓰러지면 끝
import { COUNTER, threat, counter } from './counter.js?v=9b343815';
import {
  BASE_STATS, HEROES, WEAPONS, PASSIVES, ENEMIES, WAVES, BOSSES, bossesAt, BOSS_MORE, bossRest, REVIVE, reviveTime, MAX_LEVEL, SLOTS,
  MAX_PARTY, xpFor, crowdFor, party, packFor, gapFor, hpScale, speedScale, dmgScale, upText, statText, CLASS_BONUS, isMyClass, TOUR, WALK, FUSIONS, FUSE_BOOST, fusionsOf, GROWTH, SHIELD, BOTS, HARD, chargesAt,
} from './data.js?v=9b343815';
import { use, advance, canUse, dodges, skillOf } from './skill.js?v=9b343815';
import { footing, openLand } from './terrain.js?v=9b343815';
import { runMission } from './mission.js?v=9b343815';
import { ultimate } from './ultimate.js?v=9b343815';
import { runFx } from './skillfx.js?v=9b343815';
import { bossTurn, grown, runMarks, runWall } from './boss.js?v=9b343815';
import { detour } from './path.js?v=9b343815';
import { brain } from './bot.js?v=9b343815';
import { hitLook } from './hitfx.js?v=9b343815';
import { Props, chop, drink } from './props.js?v=9b343815';
import { runWeapon, moveShots, runZones } from './weapons.js?v=9b343815';

export const STEP = 1 / 60;
export const PLAYER_SPEED = WALK;
const PLAYER_R = 9;
const HURT_GAP = 0.6;       // 한 번 맞은 뒤 잠깐 안 맞는 시간
const PICK_RANGE = 46;
const MAX_GEMS = 260;       // 넘으면 가까운 보석에 합친다
const CELL = 40;
const TAU = Math.PI * 2;
export const PICK_SECONDS = 10;   // 같이 하기: 이 안에 안 고르면 첫 번째 것
export const TREASURE_SECONDS = 0.9; // 보스 보물을 먹고 창이 열리기까지
/** 보석 크기 0~2 (색·소리) */
export const gemSize = (v) => (v < 3 ? 0 : v < 12 ? 1 : 2);
export const CHEST_SECONDS = 6;   // 같이 하기: 상자 창이 저절로 닫힘
export const REVIVE_RANGE = 48;

/** 같이 하기 처음 자리: 첫 사람 둘레에 겹치지 않게 */
export const startAt = (i) => { const a = i * 2.1 + (i > 3 ? 1.05 : 0); return { x: i ? Math.cos(a) * 40 : 0, y: i ? Math.sin(a) * 40 : 0 }; };

/** 시드 난수 (같은 시드면 같은 판, 테스트용) */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class World {
  /**
   * @param {string|{id, name, color, hero}[]} who 캐릭터 이름(혼자 하기) 또는 같이 하는 사람들
   */
  constructor(who, { seed = (Math.random() * 2 ** 32) >>> 0, view = { w: 400, h: 700 }, max = MAX_PARTY, map = 'forest' } = {}) {
    const list = typeof who === 'string' ? [{ id: 'me', hero: who }] : who.slice(0, max);
    for (const x of list) if (!HEROES[x.hero]) throw new Error(`없는 캐릭터: ${x.hero}`);
    if (Props.on(map)) this.props = new Props(map); // 벽·나무·상자 (props.js)
    Object.assign(this, openLand(map)); // map = 지금 지역, order = 차례로 지나갈 지역들 (없으면 null)
    this.stage = 0; this.mission = null; this.missionAt = TOUR.first; this.ready = 0; // 특별 스테이지 (mission.js)
    this.coop = typeof who !== 'string';
    this.rand = rng(seed);
    this.t = 0;
    this.ended = null; // 'over' | 'win'
    this.level = 1;
    this.xp = 0;
    this.events = [];
    this.enemies = [];
    this.shots = [];
    this.zones = [];
    this.bullets = [];
    this.gems = [];
    this.grid = new Map(); // 몬스터 자리표 (첫 장면에 기술을 써도 되게 처음부터 둔다)
    this.items = [];
    this.marks = [];       // 보스 기술 안내 (boss.js)
    this.wall = null;      // 보스의 장벽 { x, y, r, on, t } (boss.js)
    this.maxGems = MAX_GEMS; this.maxItems = 12;
    this.later = [];       // 조금 뒤에 할 일 { at, run }
    this.nextId = 1;
    this.bossIndex = 0; const cast = rng(seed ^ 0x5b055); this.cast = BOSSES.map((_, i) => { const l = bossesAt(i); return l[Math.floor(cast() * l.length)]; }); // 이번 판에 나올 보스들
    this.calm = 0; this.pause = 0; // 보스 없이 지난 초, 보스를 잡은 뒤 쉬는 남은 초
    this.nextElite = 60;
    this.nextSwarm = 95;
    this.spawnIn = 0.4;
    this.itemIn = 25;
    this.players = list.map((x, index) => ({
      index, id: x.id, bot: x.bot ?? null, name: x.name ?? '', color: x.color ?? '#fff', hero: x.hero, view: { ...view },
      ...startAt(index), hp: 1, maxHp: 1, face: 1, dx: 1, dy: 0, moving: false, hurt: 0, walked: 0,
      phase: 'play',       // play | levelup | chest
      timer: 0,            // 같이 하기: 고르는 창이 저절로 끝날 때까지
      down: false, revive: 0, revives: 0, rested: 0, gone: false, cool: 0, charges: 1, shield: 0, safeFor: 0, act: null, ghost: 0, guard: 0,
      sum: { dmg: 0, xp: 0, downs: 0, backs: 0 }, // 결과 창: 준 피해·모은 경험치·쓰러진 횟수·부활한 횟수
      kills: 0, pendingLevels: 0, pendingChests: [], rerolls: 3, choices: [], chest: null, chestBoss: false, stats: null, aura: null,
      weapons: [],         // { id, level, evolved, timer, dealt }
      passives: [],        // { id, level }
      absorbed: [],        // 진화하며 무기에 합쳐진 짝 아이템 { id, level }: 칸은 비고 효과는 남는다
    }));
    this.p = this.players[0];
    for (const pl of this.players) this.as(pl, () => { this.addWeapon(HEROES[pl.hero].weapon); this.refresh(); pl.hp = this.stats.maxHp; });
  }

  // 지금 차례인 사람의 것을 짧게 부르기
  get me() { return this.players[0]; }
  get hero() { return this.p.hero; }
  get view() { return this.p.view; }
  set view(v) { this.p.view = v; }
  get stats() { return this.p.stats; }
  set stats(v) { this.p.stats = v; this.p.maxHp = v.maxHp; }
  get weapons() { return this.p.weapons; }
  set weapons(v) { this.p.weapons = v; }
  get passives() { return this.p.passives; }
  set passives(v) { this.p.passives = v; }
  get absorbed() { return this.p.absorbed; }
  get choices() { return this.p.choices; }
  get chest() { return this.p.chest; }
  get rerolls() { return this.p.rerolls; }
  get pendingLevels() { return this.p.pendingLevels; }
  set pendingLevels(v) { this.p.pendingLevels = v; }
  get kills() { return this.players.reduce((n, p) => n + p.kills, 0); }
  /** 'over' | 'win' | 'play', 혼자 하기는 고르는 동안 'levelup' | 'chest' */
  get phase() { return this.ended ?? (this.coop ? 'play' : this.p.phase); }

  /** 이 사람 차례로 바꿔서 할 일을 하고 되돌린다 */
  as(pl, run) { const before = this.p; this.p = pl; try { return run(); } finally { this.p = before; } }
  /** 지금 싸우고 있는 사람들 (쓰러짐·나감 빼고) */
  get alive() { return this.players.filter((p) => !p.down && !p.gone); }
  closest(x, y) {
    let best = null; let bd = Infinity;
    for (const p of this.players) {
      if (p.down || p.gone) continue;
      const d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  /** 사람 수에 따른 배율 (겨루기는 사람마다 따로 싸우니 늘 한 사람 몫) */
  get scale() { return party(this.size); }
  /** 몇 사람 몫인가: 봇은 세기에 따라 조금 덜 센다 */
  get size() { return this.players.reduce((n, p) => n + (p.bot === null ? 1 : BOTS[p.bot].worth), 0); }
  /** 몬스터가 세지는 시계 (겨루기는 한 판이 짧아 빨리 감는다) */
  get pace() { return this.t; }
  /** 후반에 몬스터가 더 세지는 배율: 시간이 흐를수록, 진화·합체가 많을수록 (겨루기는 그대로) */
  get hard() {
    const min = Math.max(0, this.t - HARD.from) / 60; let made = 0; for (const p of this.players) for (const w of p.weapons) made += w.parts ? HARD.fuse : w.evolved ? HARD.evo : 0;
    const more = 1 + made / this.players.length; return { hp: HARD.hp ** min * more, boss: HARD.boss ** min * more, dmg: HARD.dmg ** min, every: Math.max(HARD.least, HARD.haste ** min) };
  }
  /** 자동 공격이 노릴 수 있는 것들 */
  targets() { return this.enemies; }
  /** 같이 하기에서 고르는 중이면 맞지 않는다 */
  safe(p) { return this.coop && p.phase !== 'play'; }

  // ───── 능력치 ─────
  refresh() {
    const s = { ...BASE_STATS };
    const add = (k, v) => { s[k] += v; };
    for (const [k, v] of Object.entries(HEROES[this.hero].bonus)) add(k, v);
    for (const p of [...this.passives, ...this.absorbed]) add(PASSIVES[p.id].stat, PASSIVES[p.id].per * p.level);
    const { level } = this; for (const [k, v] of Object.entries(GROWTH[HEROES[this.hero].cls])) add(k, v * (level - 1)); // 레벨이 오를 때마다 조금씩
    if (this.p.bot !== null) { const { power } = BOTS[this.p.bot]; s.might *= power; s.maxHp *= power; }
    s.maxHp = Math.floor(s.maxHp); s.shield = Math.floor(s.shield); s.charges = chargesAt(level); this.p.grown = level; this.p.charges = s.charges;
    s.cooldown = Math.max(0.4, s.cooldown);
    const before = this.stats?.maxHp ?? s.maxHp;
    this.stats = s;
    if (s.maxHp > before) this.p.hp += s.maxHp - before;
    for (const w of this.weapons) for (const x of w.parts ?? [w]) x.now = this.weaponStats(x);
  }

  weaponStats(w) {
    const def = WEAPONS[w.id];
    const s = { ...def.base };
    for (const up of def.up.slice(0, w.level - 1)) for (const [k, v] of Object.entries(up)) s[k] += v;
    if (w.evolved) Object.assign(s, def.evo.set);
    const g = this.stats;
    s.dmg *= g.might;
    s.area *= g.area;
    s.speed *= g.speed;
    s.dur *= g.duration;
    s.cd *= g.cooldown;
    if (isMyClass(this.hero, w.id)) { s.dmg *= CLASS_BONUS.might; s.cd *= CLASS_BONUS.cooldown; }
    if (w.id !== 'aura') s.n += g.amount;
    if (w.fused) { s.dmg *= FUSE_BOOST.dmg; s.area *= FUSE_BOOST.area; }
    return s;
  }

  addWeapon(id) { this.weapons.push({ id, level: 1, evolved: false, timer: 0.25, dealt: 0, now: null, owner: this.p }); }
  weapon(id) { return this.weapons.find((w) => w.id === id); }
  /** 이 무기를 들고 있거나 합쳐진 무기 안에 있는가 */
  holds(id) { return this.weapons.some((w) => w.id === id || w.parts?.some((x) => x.id === id)); }
  /** 가진 보조 아이템. 무기에 합쳐진 것도 센다 */
  passive(id) { return this.passives.find((p) => p.id === id) ?? this.absorbed.find((p) => p.id === id); }
  /** 칸은 모두 12개(무기 6 + 아이템 6). 짝 아이템이 합쳐져 빈 칸에는 무기도 들어간다 */
  get room() { return this.weapons.length + this.passives.length < SLOTS * 2; }
  get weaponSlots() { return SLOTS + this.absorbed.length; }
  emit(type, data) { if (this.events.length < 400) this.events.push({ type, ...data }); }
  delay(sec, run) { const pl = this.p; this.later.push({ at: this.t + sec, run: () => this.as(pl, run) }); }

  // ───── 한 장면 ─────
  /** input = { x, y } (-1~1), 첫 번째 사람의 조작. 다른 사람은 자기 기기에서 움직인 자리를 받는다(place) */
  update(input, dt = STEP) {
    if (this.phase !== 'play') return;
    this.t += dt;
    const leap = !!this.p.act;
    for (const p of this.players) advance(p, dt, (p === this.p || p.bot !== null) && !this.safe(p));
    if (!leap && !this.p.down && !this.safe(this.p)) this.movePlayer(input, dt);
    for (const p of this.players) if (p.bot !== null) this.as(p, () => brain(this, p, dt));
    for (const p of this.players) p.hurt = Math.max(0, p.hurt - dt);
    if (this.later.length) {
      const due = this.later.filter((l) => l.at <= this.t);
      if (due.length) { this.later = this.later.filter((l) => l.at > this.t); for (const l of due) l.run(); }
    }
    if (this.props) { for (const p of this.alive) if (!p.act) this.props.push(this.map, p, PLAYER_R); drink(this); }
    this.spawn(dt);
    this.buildGrid();
    this.moveEnemies(dt);
    runWall(this, dt);
    for (const pl of this.alive) this.as(pl, () => { for (const w of this.weapons) runWeapon(this, w, dt); });
    moveShots(this, dt);
    runZones(this, dt);
    this.moveBullets(dt);
    runMarks(this, dt);
    runMission(this, dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.collect(dt);
    if (this.coop) this.tend(dt);
    if (this.ended) return;
    for (const pl of this.players) {
      this.as(pl, () => {
        if (pl.grown !== this.level) this.refresh();
        if (!pl.down && !pl.gone && this.stats.regen > 0) this.heal(this.stats.regen * dt, true);
        const { shield } = this.stats; pl.safeFor += dt; if (pl.down) pl.shield = 0; else if (pl.shield < shield && pl.safeFor > SHIELD.wait) pl.shield = Math.min(shield, pl.shield + (shield / SHIELD.fill) * dt);
        if (pl.phase === 'play' && pl.pendingChests.length) this.openChest(pl.pendingChests.shift());
        else if (pl.phase === 'play' && pl.pendingLevels > 0) this.openLevelUp();
      });
    }
  }

  /** 직업 스킬. dir = 달리던 방향(없으면 바라보던 쪽). 다른 기기 사람은 시계 차이를 조금 봐준다 */
  useSkill(pl = this.players[0], dir = pl, back = null) { // back = 다른 기기 사람이 반격으로 썼는가
    const own = pl === this.players[0] || pl.bot !== null;
    if (this.phase !== 'play' || this.safe(pl) || !canUse(pl, own ? 0 : 1) || ![dir.dx, dir.dy].every(Number.isFinite)) return false;
    if (this.countering && (back ?? pl === this.players[0])) {
      const late = back && this.t - (pl.struck ?? -9) < COUNTER.slack; // 소식이 늦어 방금 맞은 것은 돌려준다
      if (late || threat(this, pl, back ? COUNTER.slack : 0)) { if (late) pl.hp = Math.min(pl.maxHp, pl.hp + (pl.lost ?? 0)); pl.lost = 0; pl.struck = -9; counter(this, pl); return true; }
      if (back) return false;
    }
    const [from, ...rest] = use(pl, dir.dx, dir.dy, own, this.wall); for (const { type, ...e } of [from, ...rest]) this.emit(type, e);
    this.as(pl, () => runFx(this, skillOf(pl.hero), from));
    return true;
  }

  /** 다른 기기에서 움직이는 사람의 자리 */
  place(pl, { x, y, dx, dy, moving, walked, view }) {
    if (pl.down || ![x, y, dx, dy, walked].every(Number.isFinite)) return;
    Object.assign(pl, { x, y, moving: !!moving, walked });
    const l = Math.hypot(dx, dy);
    if (l > 0.1) { pl.dx = dx / l; pl.dy = dy / l; if (Math.abs(pl.dx) > 0.05) pl.face = pl.dx > 0 ? 1 : -1; }
    if (view && view.w > 100 && view.h > 100) pl.view = { w: Math.min(1400, view.w), h: Math.min(1400, view.h) };
  }

  /** 같이 하기: 저절로 고르기, 쓰러진 친구 일으키기 */
  tend(dt) {
    for (const pl of this.players) {
      if (pl.phase !== 'play' && (pl.timer -= dt) <= 0) this.as(pl, () => (pl.phase === 'chest' ? this.closeChest() : this.choose(0)));
      if (!pl.down && pl.revives && (pl.rested += dt) >= REVIVE.rest) { pl.rested = 0; pl.revives--; }
      if (!pl.down || pl.gone) continue;
      const helpers = this.alive.filter((o) => (o.x - pl.x) ** 2 + (o.y - pl.y) ** 2 < REVIVE_RANGE ** 2).length;
      pl.revive = Math.max(0, pl.revive + (helpers ? dt * (1 + REVIVE.team * (helpers - 1)) : -dt * 0.5));
      if (pl.revive >= reviveTime(pl.revives)) {
        pl.down = false; pl.revive = 0; pl.revives = Math.min(REVIVE.max, pl.revives + 1); pl.rested = 0; pl.sum.backs++; pl.hp = pl.maxHp * 0.5; pl.hurt = 2.5;
        this.emit('revive', { pl: pl.index, x: pl.x, y: pl.y });
      }
    }
    if (!this.alive.length && this.players.some((p) => !p.gone)) { this.ended = 'over'; this.emit('over'); }
  }

  movePlayer(input, dt) {
    const p = this.p;
    let { x = 0, y = 0 } = input ?? {};
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    p.moving = len > 0.08;
    if (!p.moving) return;
    const v = PLAYER_SPEED * this.stats.move * footing(this.map, p.x, p.y);
    p.x += x * v * dt;
    p.y += y * v * dt;
    p.walked += Math.min(1, len) * v * dt;
    p.dx = x / Math.hypot(x, y);
    p.dy = y / Math.hypot(x, y);
    if (Math.abs(x) > 0.05) p.face = x > 0 ? 1 : -1;
  }

  // ───── 몬스터 ─────
  /** 화면 바로 밖의 아무 자리 */
  edge(margin = 26) {
    const w = this.view.w / 2 + margin; const h = this.view.h / 2 + margin;
    const d = this.rand() * (4 * w + 4 * h);
    const { x, y } = this.p;
    if (d < 2 * w) return { x: x - w + d, y: y - h };
    if (d < 4 * w) return { x: x - w + (d - 2 * w), y: y + h };
    if (d < 4 * w + 2 * h) return { x: x - w, y: y - h + (d - 4 * w) };
    return { x: x + w, y: y - h + (d - 4 * w - 2 * h) };
  }

  addEnemy(id, pos, extra = {}) {
    const def = ENEMIES[id] ?? extra.def;
    const { hard } = this; const hp = def.hp * hard[extra.boss ? 'boss' : 'hp'] * hpScale(this.pace, this.level) * this.scale[extra.boss ? 'boss' : 'hp'] * (extra.hpMul ?? 1);
    const e = {
      id: this.nextId++, kind: id, x: pos.x, y: pos.y, hp, maxHp: hp, speed: def.speed * speedScale(this.pace) * (0.92 + this.rand() * 0.16), dmg: def.dmg,
      xp: def.xp ?? 0, r: def.r, scale: 1, flash: 0, slow: 0, freeze: 0, kx: 0, ky: 0, shoot: def.shoot ? def.shoot * (0.5 + this.rand()) : 0, face: 1,
      dead: false, ...extra,
    };
    e.dmg *= dmgScale(this.pace) * hard.dmg; if (e.boss) { e.fury = 1 + (Math.max(0, this.t - def.at) / 60) * HARD.fury; e.haste = hard.every; }
    this.enemies.push(e);
    return e;
  }

  /** 다른 사람 화면 안에 갑자기 나타나지 않는, 아무나의 화면 바로 밖 */
  spot(margin) {
    const list = this.alive; let at = null;
    for (let i = 0; i < 5; i++) {
      at = this.as(list[Math.floor(this.rand() * list.length)] ?? this.p, () => this.edge(margin));
      if (list.every((o) => Math.abs(o.x - at.x) > o.view.w / 2 || Math.abs(o.y - at.y) > o.view.h / 2)) break;
    }
    return at;
  }

  spawn(dt) {
    const minute = Math.min(WAVES.length - 1, Math.floor(this.t / 60));
    const wave = WAVES[minute];
    const crowd = Math.min(340, Math.round(crowdFor(this.t, this.level) * party(this.size).crowd));
    this.spawnIn -= dt;
    if (this.spawnIn <= 0) {
      this.spawnIn = gapFor(this.t, this.level);
      const lack = crowd - this.enemies.length;
      // 많이 모자라면 빨리 채운다
      const n = Math.min(lack, packFor(this.level) + Math.floor(Math.max(0, lack) / 18));
      for (let i = 0; i < n; i++) this.addEnemy(wave[Math.floor(this.rand() * wave.length)], this.spot());
    }
    if (this.t >= this.nextElite) {
      this.nextElite += 60;
      if (this.t % 180 > 5) { // 보스가 나오는 때는 건너뜀
        const id = wave[Math.floor(this.rand() * wave.length)];
        this.addEnemy(id, this.spot(), { elite: true, scale: 1.7, hpMul: 14, r: ENEMIES[id].r * 1.6, dmg: ENEMIES[id].dmg * 1.3, xp: 25 });
      }
    }
    if (this.t >= this.nextSwarm) { this.nextSwarm += 45 + this.rand() * 25; this.as(this.alive[Math.floor(this.rand() * this.alive.length)] ?? this.p, () => this.swarm(minute)); }
    this.nextBoss(dt);
  }

  /** 보스는 한 번에 하나만. 정해진 시각의 보스가 먼저이고, 그 사이에는 레벨이 높을수록 자주 이미 만난 보스가 나온다 */
  nextBoss(dt) {
    if (this.enemies.some((e) => e.boss && !e.dead)) { this.calm = 0; this.pause = BOSS_MORE.after; return; }
    this.calm += dt; this.pause = Math.max(0, this.pause - dt);
    const next = this.cast[this.bossIndex];
    if (next && this.t >= next.at) { if (!this.pause) { this.bossIndex++; this.callBoss(next); } return; }
    if (!next || !this.bossIndex || this.calm < bossRest(this.level) || next.at - this.t < BOSS_MORE.room || this.mission || this.ready) return; // 특별 스테이지 중에는 기다린다
    const met = bossesAt(Math.floor(this.rand() * this.bossIndex)); const def = met[Math.floor(this.rand() * met.length)];
    this.callBoss(def, Math.max(1, (this.cast[this.bossIndex - 1].hp * BOSS_MORE.hp) / def.hp));
  }
  callBoss(base, hpMul = 1) {
    const def = grown(base, this.t); this.addEnemy(def.id, this.spot(50), { def, boss: true, last: !!def.last, name: def.name, scale: def.scale, shots: def.shots, xp: 60, speed: def.speed, hpMul });
    this.emit('boss', { name: def.name });
  }

  /** 특별한 무리: 박쥐 떼가 가로지르거나, 가시덤불이 둘러싼다 */
  swarm(minute) {
    if (this.rand() < 0.6 || minute < 3) {
      const id = minute >= 11 ? 'firebat' : minute >= 8 ? 'flyskull' : 'bat';
      const from = this.edge(60);
      const a = Math.atan2(this.p.y - from.y, this.p.x - from.x);
      const n = 12 + Math.floor(this.level * 0.6);
      for (let i = 0; i < n; i++) {
        this.addEnemy(id, { x: from.x + (this.rand() - 0.5) * 130, y: from.y + (this.rand() - 0.5) * 130 },
          { rush: { x: Math.cos(a), y: Math.sin(a) }, speed: 150, life: 9 });
      }
      this.emit('swarm', { text: '무리가 몰려와요!' });
    } else {
      const n = 26; const rad = Math.min(this.view.w, this.view.h) * 0.46;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        this.addEnemy('thorn', { x: this.p.x + Math.cos(a) * rad, y: this.p.y + Math.sin(a) * rad }, { life: 14, fixed: true });
      }
      this.emit('swarm', { text: '가시덤불에 둘러싸였어요!' });
    }
  }

  buildGrid() {
    const g = new Map();
    for (const e of this.enemies) {
      if (e.dead) continue;
      const k = Math.floor(e.x / CELL) * 73856093 ^ Math.floor(e.y / CELL) * 19349663;
      const list = g.get(k);
      if (list) list.push(e); else g.set(k, [e]);
    }
    this.grid = g;
  }

  /** 원 안에 닿는 살아 있는 몬스터(겨루기는 owner가 아닌 사람도)마다 fn. fn이 false를 돌려주면 멈춤 */
  near(x, y, rad, fn, owner = this.p) {
    if (this.props) chop(this, x, y, rad);
    const reach = rad + 62; // 큰 몬스터(보스)까지
    const x0 = Math.floor((x - reach) / CELL); const x1 = Math.floor((x + reach) / CELL);
    const y0 = Math.floor((y - reach) / CELL); const y1 = Math.floor((y + reach) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const list = this.grid.get(cx * 73856093 ^ cy * 19349663);
        if (!list) continue;
        for (const e of list) {
          // 다른 칸이 같은 열쇠를 쓰는 드문 경우는 거리로 걸러진다
          if (e.dead || e.pl === owner) continue;
          const d = rad + e.r;
          if ((e.x - x) ** 2 + (e.y - y) ** 2 <= d * d && fn(e) === false) return;
        }
      }
    }
  }

  nearest(max = Infinity) {
    let best = null; let bd = max * max;
    for (const e of this.targets()) {
      if (e.dead) continue;
      const d = (e.x - this.p.x) ** 2 + (e.y - this.p.y) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  onScreen(e, pad = 10) {
    return Math.abs(e.x - this.p.x) < this.view.w / 2 + pad && Math.abs(e.y - this.p.y) < this.view.h / 2 + pad;
  }

  moveEnemies(dt) {
    for (const e of this.enemies) {
      if (e.dead) continue;
      const p = this.closest(e.x, e.y) ?? this.p;
      const more = e.boss && !this.pvp ? 900 : 220; const farX = p.view.w * 0.5 + more; const farY = p.view.h * 0.5 + more; // 보스는 멀리까지 돌진하므로 넉넉히
      e.flash = Math.max(0, e.flash - dt);
      e.slow = Math.max(0, e.slow - dt);
      if (e.life !== undefined && (e.life -= dt) <= 0) { e.dead = true; continue; }
      const dx = p.x - e.x; const dy = p.y - e.y; const d = Math.hypot(dx, dy) || 1;
      if (!e.rush && !e.fixed && !e.run && !e.leap && (Math.abs(dx) > farX || Math.abs(dy) > farY)) { Object.assign(e, this.spot(undefined, e)); continue; } // 멀리 뒤처지면 앞에서 다시
      const busy = e.boss && !this.pvp && bossTurn(this, e, p, dt);
      let way = null; // 벽에 막혔으면 돌아가는 쪽
      if (e.freeze > 0) e.freeze -= dt;
      else if (!e.fixed && !busy) {
        const v = e.speed * (e.slow > 0 ? 0.55 : 1) * (e.boss || e.rush || ENEMIES[e.kind].fly ? 1 : footing(this.map, e.x, e.y)) * dt;
        if (e.rush) { e.x += e.rush.x * v; e.y += e.rush.y * v; e.face = e.rush.x >= 0 ? 1 : -1; }
        else if (d > e.r) { if (this.props && !e.boss && !ENEMIES[e.kind].fly) way = detour(this, e, p, dt); e.x += (way ? way.x : dx / d) * v; e.y += (way ? way.y : dy / d) * v; if (Math.abs(dx) > 4) e.face = dx > 0 ? 1 : -1; }
      }
      if (busy) e.kx = e.ky = 0;
      if (e.kx || e.ky) {
        e.x += e.kx * dt; e.y += e.ky * dt;
        const f = Math.max(0, 1 - 9 * dt); e.kx *= f; e.ky *= f;
        if (Math.abs(e.kx) + Math.abs(e.ky) < 3) e.kx = e.ky = 0;
      }
      // 서로 겹치지 않게 밀어냄 (한 번에 한 칸 안만)
      if (!e.rush && !e.fixed) {
        const list = this.grid.get(Math.floor(e.x / CELL) * 73856093 ^ Math.floor(e.y / CELL) * 19349663);
        if (list) {
          let k = 0;
          for (const o of list) {
            if (o === e || o.dead || o.rush || ++k > 8) continue;
            const ox = e.x - o.x; const oy = e.y - o.y; const min = (e.r + o.r) * 0.85; const q = ox * ox + oy * oy;
            if (q < min * min && q > 0.01) {
              const l = Math.sqrt(q); const push = ((min - l) / l) * (e.boss ? 0.02 : 0.22);
              e.x += ox * push; e.y += oy * push;
            }
          }
        }
      }
      if (this.props && !e.fixed) { // 기물: 걷는 몬스터는 막히고, 나는 것은 넘고, 보스는 부순다
        if (e.boss) { if (!e.air) chop(this, e.x, e.y, e.r * 0.8, true); } else if (!e.rush && !ENEMIES[e.kind].fly) this.props.push(this.map, e, Math.min(12, e.r), way ? 0.1 : 0.7);
      }
      if (d < e.r + PLAYER_R && e.freeze <= 0 && !e.air && !e.run && e.dmg > 0) this.as(p, () => this.hurt(e.dmg, e.kind));
      if (this.phase !== 'play') return;
      if (e.shoot > 0 && !busy && e.freeze <= 0 && (e.shoot -= dt) <= 0) this.enemyShoot(e, dx / d, dy / d);
    }
  }

  enemyShoot(e, ux, uy) {
    if (e.boss) {
      e.shoot = e.def.shoot;
      const off = this.rand() * TAU;
      for (let i = 0; i < e.shots; i++) {
        const a = off + (i / e.shots) * TAU;
        this.bullets.push({ id: this.nextId++, x: e.x, y: e.y, vx: Math.cos(a) * 95, vy: Math.sin(a) * 95, r: 5, dmg: e.dmg * 0.55, life: 6 });
      }
    } else {
      e.shoot = ENEMIES[e.kind].shoot;
      if (this.alive.some((p) => this.as(p, () => this.onScreen(e)))) this.bullets.push({ id: this.nextId++, x: e.x, y: e.y, vx: ux * 110, vy: uy * 110, r: 4, dmg: e.dmg * 0.8, life: 6 });
    }
  }

  moveBullets(dt) {
    for (const b of this.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (this.props?.blocks(this.map, b.x, b.y, 2)) b.life = 0; // 벽 뒤에 숨을 수 있다
      for (const p of this.players) {
        if (p.down || p.gone || b.life <= 0) continue;
        if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (b.r + PLAYER_R - 2) ** 2) { b.life = 0; this.as(p, () => this.hurt(b.dmg, 'bullet')); }
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
  }

  hurt(dmg, from) {
    const p = this.p;
    const skill = from === 'boss'; // 보스 기술은 방금 졸병에게 맞았어도 맞는다 (일부러 맞아 피하지 못하게)
    if ((skill ? this.t - (p.struck ?? -9) < 0.5 : p.hurt > 0) || p.down || this.phase !== 'play' || this.safe(p) || dodges(p, from === 'bullet')) return;
    const n = Math.max(1, dmg - this.stats.armor * 1.5);
    const loss = this.soak(p, n); p.hp -= loss;
    p.hurt = HURT_GAP; if (skill) { p.struck = this.t; p.lost = loss; }
    this.emit('hurt', { pl: p.index, n, from });
    if (p.hp > 0) return;
    p.hp = 0;
    if (!this.coop) { this.ended = 'over'; this.emit('over'); return; }
    p.down = true; p.sum.downs++; p.revive = 0; p.moving = false;
    this.shots = this.shots.filter((b) => b.o !== p);
    this.emit('down', { pl: p.index, x: p.x, y: p.y });
  }

  /** 쉴드가 먼저 막고 남은 피해 */
  soak(p, n) { p.safeFor = 0; const k = Math.min(p.shield, n); p.shield -= k; return n - k; }

  heal(n, quiet = false) {
    const before = this.p.hp;
    this.p.hp = Math.min(this.stats.maxHp, this.p.hp + n);
    if (!quiet && this.p.hp > before) this.emit('heal', { pl: this.p.index, n: Math.round(this.p.hp - before) });
  }

  /** 몬스터 때리기. w = 때린 무기(결과 화면의 피해 합계) */
  hit(e, dmg, w, { knock = 0, fx = 0, fy = 0, slow = 0, freeze = 0 } = {}) {
    if (e.dead) return;
    const n = Math.max(1, dmg * (0.9 + this.rand() * 0.2));
    const real = Math.min(n, e.hp); if (w) w.dealt += real; (w?.owner ?? this.p).sum.dmg += real;
    e.hp -= n;
    e.flash = 0.09;
    this.emit('dmg', { x: e.x, y: e.y - e.r, n: Math.round(n), r: e.r, look: hitLook(w?.id) });
    if (knock && !e.fixed && !e.rush) {
      const l = Math.hypot(fx, fy) || 1; const k = knock * (e.boss ? 0.05 : e.elite ? 0.3 : 1) * 2.2;
      e.kx = (fx / l) * k; e.ky = (fy / l) * k;
    }
    if (slow && !e.boss) e.slow = Math.max(e.slow, slow);
    if (freeze && !e.boss) e.freeze = Math.max(e.freeze, freeze);
    if (e.hp <= 0) this.kill(e, w?.owner ?? this.p);
  }

  kill(e, who) {
    e.dead = true;
    who.kills++;
    this.emit('kill', { x: e.x, y: e.y, kind: e.kind, scale: e.scale, face: e.face });
    if (e.last) { this.ended = 'win'; this.emit('win'); return; }
    if (e.boss || e.elite) this.items.push({ id: this.nextId++, kind: 'chest', x: e.x, y: e.y, boss: !!e.boss });
    if (e.boss) this.emit('drop', { x: e.x, y: e.y });
    if (e.xp) this.dropGem(e.x, e.y, e.xp);
    if (!e.boss && !e.elite && this.rand() < 0.0035 * this.stats.luck) this.dropItem(e.x, e.y);
  }

  dropGem(x, y, v) {
    if (this.gems.length >= this.maxGems) { this.gems[Math.floor(this.rand() * this.gems.length)].v += v; return; }
    this.gems.push({ id: this.nextId++, x: x + (this.rand() - 0.5) * 8, y: y + (this.rand() - 0.5) * 8, v, pull: 0 });
  }

  dropItem(x, y) {
    const r = this.rand();
    this.items.push({ id: this.nextId++, kind: r < 0.5 ? 'apple' : r < 0.75 ? 'meat' : r < 0.9 ? 'vacuum' : 'bomb', x, y });
  }

  // ───── 줍기 ─────
  collect(dt) {
    // 체력이 낮을 때도 버틸 수 있게 음식이 가끔 가까운 곳에 놓인다 (사람이 많으면 더 자주)
    const list = this.alive;
    if (!list.length) return;
    this.itemIn -= dt * list.reduce((n, p) => n + p.stats.luck, 0);
    if (this.itemIn <= 0) {
      this.itemIn = this.props ? 60 : 24; // 기물에서도 나오므로 가끔만
      const p = list[Math.floor(this.rand() * list.length)];
      const a = this.rand() * TAU; const d = 120 + this.rand() * 90;
      if (this.items.length < this.maxItems) this.dropItem(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d);
    }
    const got = new Map(); const big = new Map(); // big = 이번에 주운 가장 큰 보석
    for (const g of this.gems) {
      if (!g.pull) {
        for (const p of list) if ((p.x - g.x) ** 2 + (p.y - g.y) ** 2 < (PICK_RANGE * p.stats.magnet * (p.bot === null || this.pvp ? 1 : BOTS[p.bot].gem[2])) ** 2) { g.pull = 120; g.to = p; break; }
      }
      if (!g.pull) continue;
      if (!g.to || g.to.down || g.to.gone) g.to = this.closest(g.x, g.y);
      const p = g.to; const dx = p.x - g.x; const dy = p.y - g.y; const d = Math.hypot(dx, dy);
      g.pull += 900 * dt;
      const v = g.pull * dt;
      if (d <= v + 8) { big.set(p, Math.max(big.get(p) ?? 0, gemSize(g.v))); got.set(p, (got.get(p) ?? 0) + g.v); g.v = 0; } else { g.x += (dx / d) * v; g.y += (dy / d) * v; }
    }
    if (got.size) {
      this.gems = this.gems.filter((g) => g.v > 0);
      for (const [p, v] of got) this.as(p, () => { p.sum.xp += v; this.gainXp(v); this.emit('gem', { pl: p.index, size: big.get(p) }); });
    }
    for (const p of list) this.as(p, () => this.pickItems());
    this.items = this.items.filter((it) => !it.taken);
  }

  pickItems() {
    const p = this.p;
    for (const it of this.items) {
      if (it.taken || (it.x - p.x) ** 2 + (it.y - p.y) ** 2 > 24 * 24 || this.phase !== 'play') continue;
      it.taken = true;
      if (it.kind !== 'chest' && it.kind !== 'bomb') this.emit('pick', { pl: p.index, kind: it.kind });
      if (it.kind === 'apple') this.heal(30);
      else if (it.kind === 'meat') this.heal(50);
      else if (it.kind === 'vacuum') { for (const g of this.gems) if (!g.pull && this.canPull(g)) { g.pull = 260; g.to = p; } }
      else if (it.kind === 'bomb') ultimate(this);
      else if (this.coop) this.giveChest(it.boss);
      else this.openChest(it.boss);
    }
  }

  /** 상자는 모두가 같이 연다 */
  giveChest(boss) { for (const o of this.players) if (!o.gone) o.pendingChests.push(boss); }
  canPull() { return true; }

  gainXp(v) {
    this.xp += v * this.stats.growth;
    while (this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed;
      this.level++;
      for (const p of this.players) p.pendingLevels++; // 경험치와 레벨은 함께 오른다
    }
  }
  get xpNeed() { return Math.round(xpFor(this.level) * this.scale.xp); }

  // ───── 레벨 업 선택지 ─────
  /** 지금 고를 수 있는 모든 것 */
  options() {
    const list = [];
    for (const w of this.weapons) if (!w.evolved && w.level < MAX_LEVEL) list.push({ type: 'weapon', id: w.id, level: w.level + 1, weight: 1.5 });
    for (const p of [...this.passives, ...this.absorbed]) if (p.level < PASSIVES[p.id].max) list.push({ type: 'passive', id: p.id, level: p.level + 1, weight: 1.2 });
    // 가진 무기와 합쳐지는 무기는 조금 더 잘 나온다
    if (this.room && this.weapons.length < this.weaponSlots) for (const id of Object.keys(WEAPONS)) if (!this.holds(id)) list.push({ type: 'weapon', id, level: 1, weight: fusionsOf(id).some((f) => this.weapon(f.mate)) ? 1.4 : 1 });
    if (this.room && this.passives.length < SLOTS) {
      for (const id of Object.keys(PASSIVES)) {
        // 가진 무기의 진화 짝은 조금 더 잘 나온다
        if (!this.passive(id)) list.push({ type: 'passive', id, level: 1, weight: this.weapons.some((w) => !w.evolved && WEAPONS[w.id].pair === id) ? 1.6 : 0.9 });
      }
    }
    return list;
  }

  rollChoices() {
    const pool = this.options();
    const n = this.rand() < (this.stats.luck - 1) * 0.6 + 0.1 ? 4 : 3;
    const out = [];
    while (out.length < n && pool.length) {
      let r = this.rand() * pool.reduce((s, o) => s + o.weight, 0);
      let i = 0;
      while (i < pool.length - 1 && (r -= pool[i].weight) > 0) i++;
      out.push(...pool.splice(i, 1));
    }
    if (!out.length) out.push({ type: 'heal', level: 0 });
    this.p.choices = out.map((o) => this.describe(o));
  }

  describe(o) {
    if (o.type === 'heal') return { ...o, icon: 'meat', name: '푸짐한 고기', text: '체력을 50 회복해요', tag: '' };
    if (o.type === 'weapon') {
      const w = WEAPONS[o.id];
      const have = !!this.passive(w.pair);
      return {
        ...o, cls: w.cls, bonus: isMyClass(this.hero, o.id), icon: o.id, name: w.name, text: o.level === 1 ? w.desc : upText(o.id, o.level), tag: o.level === 1 ? '새 무기' : `레벨 ${o.level}`,
        pair: { icon: `p_${w.pair}`, name: PASSIVES[w.pair].name, have, lv: this.passive(w.pair)?.level, to: `${o.id}2`, made: w.evo.name },
        mix: fusionsOf(o.id).filter((f) => this.weapon(f.mate)).map((f) => ({ icon: f.mate, name: WEAPONS[f.mate].name, lv: this.weapon(f.mate).level, to: f.id, made: FUSIONS[f.id].name })),
      };
    }
    const p = PASSIVES[o.id];
    const mates = Object.keys(WEAPONS).filter((id) => WEAPONS[id].pair === o.id); const mate = mates.find((id) => this.weapon(id)) ?? mates[0]; // 짝이 여럿이면 가진 무기부터
    return {
      ...o, icon: `p_${o.id}`, name: p.name, text: statText(p.stat, p.per), tag: o.level === 1 ? '새 아이템' : `레벨 ${o.level}`,
      pair: mate ? { icon: mate, name: WEAPONS[mate].name, have: !!this.weapon(mate), lv: this.weapon(mate)?.level, to: `${mate}2`, made: WEAPONS[mate].evo.name } : null,
    };
  }

  openLevelUp() {
    if (!this.options().length) { // 다 키웠으면 창을 띄우지 않고 바로 회복
      this.heal(20 * this.pendingLevels);
      this.pendingLevels = 0;
      this.p.phase = 'play';
      return;
    }
    this.p.phase = 'levelup';
    this.p.timer = PICK_SECONDS;
    this.rollChoices();
    this.emit('levelup', { pl: this.p.index });
  }

  reroll() {
    if (this.p.phase !== 'levelup' || this.rerolls <= 0) return false;
    this.p.rerolls--;
    this.rollChoices();
    return true;
  }

  choose(index) {
    const c = this.choices[index];
    if (this.p.phase !== 'levelup' || !c) return false;
    this.gain(c);
    this.pendingLevels--;
    this.p.choices = [];
    this.p.phase = 'play';
    this.p.hurt = Math.max(this.p.hurt, this.coop ? 1 : 0.4); // 고르고 나서 바로 맞지 않게
    if (this.pendingLevels > 0) this.openLevelUp();
    return true;
  }

  gain(c) {
    if (c.type === 'heal') this.heal(50);
    else if (c.type === 'weapon') {
      const w = this.weapon(c.id);
      if (w) w.level++; else this.addWeapon(c.id);
    } else {
      const p = this.passive(c.id);
      if (p) p.level++; else this.passives.push({ id: c.id, level: 1 });
    }
    this.refresh();
  }

  /** 진화할 수 있는 무기: 최고 레벨 + 짝 보조 아이템 */
  evolvable() { return this.weapons.find((w) => !w.evolved && w.level >= MAX_LEVEL && this.passive(WEAPONS[w.id].pair)); }

  /** 합칠 수 있는 무기 둘: 서로 어울리고 둘 다 최고 레벨. 여럿이면 무작위 */
  fusable() { const ready = (id) => (this.weapon(id)?.level ?? 0) >= MAX_LEVEL; const all = Object.keys(FUSIONS).filter((id) => FUSIONS[id].parts.every(ready)); return all[Math.floor(this.rand() * all.length)]; }

  /** 짝 아이템이 무기에 합쳐진다: 칸은 비고 효과는 그대로 */
  absorb(id) { const at = this.passives.findIndex((p) => p.id === id); if (at >= 0) this.absorbed.push(...this.passives.splice(at, 1)); }

  /** 무기 둘을 하나로 */
  fuse(id) {
    const parts = FUSIONS[id].parts.map((x) => this.weapon(x)); this.shots = this.shots.filter((s) => !parts.includes(s.w));
    for (const x of parts) Object.assign(x, { evolved: true, fused: true, timer: 0 });
    const one = { id, level: MAX_LEVEL, evolved: true, parts, timer: 0.5, owner: this.p, get dealt() { return parts[0].dealt + parts[1].dealt; } };
    this.weapons = this.weapons.flatMap((w) => (w === parts[0] ? [one] : w === parts[1] ? [] : [w]));
    this.refresh(); return one;
  }

  /** 상자: 진화 → 합체 → 가진 것 레벨 업 차례로 1~3개 */
  openChest(boss) {
    const got = [];
    const n = boss ? 3 : this.rand() < 0.2 * this.stats.luck ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const w = this.evolvable();
      if (w) {
        w.evolved = true;
        w.timer = 0;
        this.shots = this.shots.filter((s) => s.w !== w); this.absorb(WEAPONS[w.id].pair);
        got.push({ icon: `${w.id}2`, name: WEAPONS[w.id].evo.name, text: WEAPONS[w.id].evo.desc, tag: '진화!', evolved: true });
        this.refresh();
        continue;
      }
      const mix = this.fusable();
      if (mix) { this.fuse(mix); got.push({ icon: mix, name: FUSIONS[mix].name, text: FUSIONS[mix].desc, tag: '합체!', evolved: true, fused: true }); continue; }
      const own = this.options().filter((o) => o.level > 1);
      const c = own.length ? this.describe(own[Math.floor(this.rand() * own.length)]) : this.describe({ type: 'heal', level: 0 });
      this.gain(c);
      got.push(c);
    }
    this.p.chest = got; this.p.chestBoss = !!boss;
    this.p.phase = 'chest';
    this.p.timer = CHEST_SECONDS;
    this.emit('chest', { pl: this.p.index, evolved: got.some((g) => g.evolved), boss: !!boss });
  }

  closeChest() {
    if (this.p.phase !== 'chest') return;
    this.p.chest = null;
    this.p.phase = 'play';
    this.p.hurt = Math.max(this.p.hurt, this.coop ? 1 : 0.4);
  }
}
