// 판타지 서바이벌 겨루기(PvP) 규칙: 멀리 떨어져 시작해 각자 자라고, 암흑의 구름이 땅을 좁혀 오면 마지막 한 사람이 남을 때까지 싸운다. DOM 없음
// 같이 하기와 다른 점만 여기에 있다 (몬스터·무기·레벨 업은 game.js 그대로). 숫자는 data.js의 PVP
// - 경험치·레벨·몬스터·상자는 사람마다 따로. 고르는 동안에도 움직이고 맞는다
// - 상대의 자리는 규칙에서부터 숨긴다: 화면 안에 들어온 상대만 보이고(sees), 자동 공격도 보이는 상대만 노린다
import { hitLook } from './hitfx.js?v=c8ab79b4';
import { World, STEP } from './game.js?v=c8ab79b4';
import { PVP, ENEMIES, WAVES, xpFor, crowdFor, packFor, gapFor, party } from './data.js?v=c8ab79b4';
import { dodges } from './skill.js?v=c8ab79b4';

const GROUND = new Set(['whip', 'aura', 'poison', 'hammer', 'trail', 'skill']); // 점프로 넘을 수 있는 무기
const TAU = Math.PI * 2;
export { PVP };

/** 안전한 땅이 줄어드는 계획: 단계마다 시작·끝 시각과 원 */
export function plan(rand) {
  let t = 0; let from = { x: 0, y: 0, r: PVP.radius };
  return PVP.stages.map((s) => {
    const a = rand() * TAU; const d = Math.sqrt(rand()) * PVP.drift * (from.r - s.r);
    const to = { x: from.x + Math.cos(a) * d, y: from.y + Math.sin(a) * d, r: s.r };
    const one = { from, to, wait: t, move: t + s.wait, end: t + s.wait + s.move, burn: s.burn, crowd: s.crowd };
    t = one.end; from = to;
    return one;
  });
}
/** 지금 안전한 땅: { x, y, r, stage, moving, left(다음 바뀜까지 초) } */
export function zoneAt(stages, t) {
  const i = stages.findIndex((s) => t < s.end); const stage = i < 0 ? stages.length - 1 : i; const s = stages[stage];
  const moving = t >= s.move && t < s.end; const k = Math.max(0, Math.min(1, (t - s.move) / (s.end - s.move)));
  const mix = (a, b) => a + (b - a) * k;
  return { x: mix(s.from.x, s.to.x), y: mix(s.from.y, s.to.y), r: mix(s.from.r, s.to.r), stage, moving, left: Math.max(0, (moving ? s.end : s.move) - t) };
}
/** 가장 가까운 구름까지: { d(구름 속이면 음수), a(구름 쪽 방향) } */
export function cloudFrom(zone, p) {
  const dx = p.x - zone.x; const dy = p.y - zone.y;
  return { d: zone.r - Math.hypot(dx, dy), a: Math.atan2(dy, dx) };
}

export class Arena extends World {
  constructor(who, opts = {}) {
    super(who, { ...opts, max: PVP.max });
    this.pvp = true;
    this.maxGems = 160 * this.players.length; this.maxItems = 8 * this.players.length;
    this.stages = plan(this.rand); this.zone = zoneAt(this.stages, 0);
    const spots = this.places(this.players.length);
    this.players.forEach((p, i) => Object.assign(p, spots[i], {
      spawnIn: 0.4, eliteAt: PVP.elite.every, budget: 0, flash: 0, slow: 0, burnIn: 0, by: null, byAt: -Infinity, ko: 0, rank: 0, watch: null,
      body: { id: this.nextId++, pl: p, x: 0, y: 0, r: 10, dead: false, rush: true, hp: 1, maxHp: 1 }, // 무기가 맞힐 수 있는 몸
    }));
    // 레벨을 사람마다 따로 세므로 처음 값을 넣는다
    for (const p of this.players) { p.level = 1; p.xp = 0; }
  }

  // 레벨과 경험치는 지금 차례인 사람의 것
  get level() { return this.p?.level ?? 1; }
  set level(v) { if (this.p) this.p.level = v; }
  get xp() { return this.p?.xp ?? 0; }
  set xp(v) { if (this.p) this.p.xp = v; }
  get xpNeed() { return xpFor(this.level); }
  get scale() { return party(1); }
  get hard() { return { hp: 1, boss: 1, dmg: 1, every: 1 }; }
  get pace() { return this.t * PVP.pace; }
  /** 화면의 주인공: 쓰러졌으면 구경하는 사람 */
  get me() { return this.players[0].watch ?? this.players[0]; }
  safe() { return false; }
  canPull(g) { return (g.x - this.p.x) ** 2 + (g.y - this.p.y) ** 2 < 500 ** 2; }
  giveChest(boss) { this.p.pendingChests.push(boss); }
  gainXp(v) {
    const p = this.p; p.xp += v * this.stats.growth * PVP.xp;
    while (p.xp >= this.xpNeed) { p.xp -= this.xpNeed; p.level++; p.pendingLevels++; }
  }
  delay(sec, run) { const pl = this.p; super.delay(sec, () => { if (!pl.down) run(); }); }

  /** 서로 멀리 떨어진 무작위 자리 */
  places(n) {
    const out = []; let gap = PVP.spawnGap * PVP.radius;
    for (let tries = 0; out.length < n; tries++) {
      const a = this.rand() * TAU; const d = Math.sqrt(this.rand()) * PVP.spawnRing * PVP.radius;
      const at = { x: Math.cos(a) * d, y: Math.sin(a) * d };
      if (out.every((o) => Math.hypot(o.x - at.x, o.y - at.y) >= gap)) out.push(at);
      if (tries % 60 === 59) { gap *= 0.94; out.length = 0; } // 안 들어가면 간격을 조금 줄여 처음부터
    }
    return out;
  }

  /** viewer의 화면에 o가 들어와 있나 (보이는 상대만 알려 주고, 노리고, 그린다) */
  sees(viewer, o, view = viewer.view) {
    if (viewer === o) return true;
    const m = Math.max(12, o.aura?.radius ?? 0);
    return !o.down && Math.abs(o.x - viewer.x) < view.w / 2 + m && Math.abs(o.y - viewer.y) < view.h / 2 + m;
  }
  hides(o) { return !this.sees(this.me, o, this.players[0].view); }

  // ───── 사람끼리 공격 ─────
  targets() { const me = this.p; return [...this.enemies, ...this.alive.filter((o) => o !== me && this.onScreen(o, 0)).map((o) => o.body)]; }
  buildGrid() {
    // 몬스터 칸에 사람의 몸도 함께 넣는다
    const monsters = this.enemies;
    this.enemies = [...monsters, ...this.alive.map((p) => Object.assign(p.body, { x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp }))];
    super.buildGrid();
    this.enemies = monsters;
  }
  hit(e, dmg, w, how = {}) { if (e.pl) this.strike(e.pl, dmg, w, how); else super.hit(e, dmg, w, how); }

  strike(pl, dmg, w, { slow = 0, freeze = 0 } = {}) {
    const by = w?.owner;
    if (!by || by === pl || by.down || pl.down || this.alive.length < 2 || dodges(pl, !GROUND.has(w.id))) return;
    const n = Math.min(pl.budget, PVP.hitScale * dmg ** PVP.hitPow * (1 - Math.min(0.4, pl.stats.armor * PVP.armor)));
    if (slow || freeze) pl.slow = Math.max(pl.slow, slow, freeze * 2);
    if (n < 0.2) return;
    pl.budget -= n; pl.hp -= this.soak(pl, n); w.dealt += n; by.sum.dmg += n; pl.by = by; pl.byAt = this.t;
    if (pl.flash <= 0) { pl.flash = 0.25; this.emit('hurt', { pl: pl.index, n, from: 'player' }); }
    this.emit('dmg', { x: pl.x, y: pl.y - 12, n: Math.max(1, Math.round(n)), r: 12, look: hitLook(w.id) });
    if (pl.hp <= 0) this.fall(pl, 'player');
  }

  /** 몬스터에게 맞음 */
  hurt(dmg, from) {
    const p = this.p;
    if (p.hurt > 0 || p.down || this.phase !== 'play' || dodges(p, from === 'bullet')) return;
    const n = Math.max(1, dmg - this.stats.armor * 1.5);
    p.hp -= this.soak(p, n); p.hurt = 0.6;
    this.emit('hurt', { pl: p.index, n, from });
    if (p.hp <= 0) this.fall(p, 'monster');
  }

  /** 탈락. how = player | monster | cloud | left. 마지막 한 사람은 쓰러지지 않는다 */
  fall(pl, how) {
    if (pl.down) return;
    const left = this.alive.length;
    if (left < 2) { pl.hp = Math.max(1, pl.hp); return; }
    const by = pl.by && !pl.by.down && this.t - pl.byAt < PVP.credit ? pl.by : null;
    if (by) by.ko++;
    Object.assign(pl, { hp: 0, down: true, act: null, moving: false, aura: null, rank: left, phase: 'play', pendingLevels: 0, pendingChests: [], choices: [], chest: null });
    this.shots = this.shots.filter((b) => b.o !== pl); this.zones = this.zones.filter((z) => z.o !== pl);
    for (const g of this.gems) if (g.to === pl) { g.pull = 0; g.to = null; }
    for (const e of this.enemies) if (e.home === pl) e.life = Math.min(e.life ?? Infinity, 6 + this.rand() * 4); // 이 사람을 쫓던 무리는 흩어진다
    if (how !== 'left') {
      const xp = xpFor(pl.level) * PVP.loot.xp; for (let i = 0; i < 8; i++) this.dropGem(pl.x + (this.rand() - 0.5) * 60, pl.y + (this.rand() - 0.5) * 60, xp / 8);
      for (const kind of ['chest', 'meat']) for (let i = 0; i < PVP.loot[kind]; i++) this.items.push({ id: this.nextId++, kind, x: pl.x + (this.rand() - 0.5) * 50, y: pl.y + (this.rand() - 0.5) * 50 });
    }
    // 어디에서 쓰러졌는지는 알리지 않는다
    this.emit('down', { pl: pl.index, by: by?.index ?? -1, how, left: left - 1 });
    for (const o of this.players) if (o === pl || o.watch === pl) this.watchNext(o, by);
  }
  /** 쓰러진 사람은 살아 있는 사람을 구경한다 */
  watchNext(pl, first) { if (pl.down) pl.watch = first && !first.down ? first : this.alive[0] ?? null; }

  // ───── 시간 ─────
  movePlayer(input, dt) {
    const s = this.stats; const { move } = s;
    if (this.p.slow > 0) s.move = move * PVP.slow;
    super.movePlayer(input, dt); s.move = move;
  }
  choose(i) { const { hurt } = this.p; const done = super.choose(i); this.p.hurt = hurt; return done; } // 고른 뒤의 보호도 없다
  closeChest() { const { hurt } = this.p; super.closeChest(); this.p.hurt = hurt; }
  openLevelUp() { super.openLevelUp(); this.p.timer = PVP.pick; }
  openChest(boss) { super.openChest(boss); this.p.timer = PVP.chest; }

  tend(dt) {
    const was = this.zone; this.zone = zoneAt(this.stages, this.t);
    if (this.zone.moving && !was.moving) this.emit('cloud', { last: this.zone.stage === this.stages.length - 1 });
    const { burn } = this.stages[this.zone.stage];
    const dying = [];
    for (const pl of this.alive) {
      pl.budget = Math.min(pl.maxHp * PVP.hitCap, pl.budget + pl.maxHp * PVP.hitCap * dt);
      pl.flash = Math.max(0, pl.flash - dt); pl.slow = Math.max(0, pl.slow - dt);
      if (pl.phase !== 'play' && (pl.timer -= dt) <= 0) this.as(pl, () => (pl.phase === 'chest' ? this.closeChest() : this.choose(0)));
      if (cloudFrom(this.zone, pl).d >= 0) { pl.burnIn = 0; continue; }
      pl.hp -= pl.maxHp * burn * dt;
      if ((pl.burnIn -= dt) <= 0) { pl.burnIn = 0.6; this.emit('hurt', { pl: pl.index, n: pl.maxHp * burn * 0.6, from: 'cloud' }); }
      if (pl.hp <= 0) dying.push(pl);
    }
    for (const pl of dying.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)) this.fall(pl, 'cloud'); // 함께 쓰러지면 덜 버틴 사람부터
    if (this.alive.length < 2) { for (const p of this.alive) p.rank = 1; this.ended = 'last'; }
  }

  // ───── 몬스터: 사람마다 자기 둘레에 ─────
  spawn(dt) {
    const wave = WAVES[Math.min(WAVES.length - 1, Math.floor(this.pace / 60))];
    const count = new Map(); for (const e of this.enemies) if (e.home && !e.dead) count.set(e.home, (count.get(e.home) ?? 0) + 1);
    for (const pl of this.alive) {
      this.as(pl, () => {
        const pick = () => wave[Math.floor(this.rand() * wave.length)];
        if ((pl.spawnIn -= dt) <= 0) {
          pl.spawnIn = gapFor(this.pace, this.level);
          const lack = Math.round(Math.min(PVP.crowdMax, crowdFor(this.pace, this.level)) * this.stages[this.zone.stage].crowd) - (count.get(pl) ?? 0);
          for (let i = Math.min(lack, packFor(this.level) + Math.floor(Math.max(0, lack) / 18)); i > 0; i--) this.addEnemy(pick(), this.spot(), { home: pl });
        }
        if (this.t >= pl.eliteAt) {
          pl.eliteAt += PVP.elite.every; const id = pick();
          this.addEnemy(id, this.spot(), { home: pl, elite: true, scale: 1.7, hpMul: PVP.elite.hp, r: ENEMIES[id].r * 1.6, dmg: ENEMIES[id].dmg * 1.3, xp: 25 });
        }
      });
    }
  }
  /** 지금 차례인 사람(뒤처진 몬스터는 원래 쫓던 사람)의 화면 바로 밖 */
  spot(margin, e) {
    const pl = e ? e.home : this.p;
    if (!pl || pl.down) { if (e) e.dead = true; return { x: e?.x ?? 0, y: e?.y ?? 0 }; }
    let at = null; const list = this.alive;
    for (let i = 0; i < 5; i++) {
      at = this.as(pl, () => this.edge(margin));
      if (list.every((o) => Math.abs(o.x - at.x) > o.view.w / 2 || Math.abs(o.y - at.y) > o.view.h / 2)) break;
    }
    return at;
  }

  /** 순위표 (1등부터) */
  ranking() { return [...this.players].sort((a, b) => (a.rank || 99) - (b.rank || 99)); }
}
export { STEP };
