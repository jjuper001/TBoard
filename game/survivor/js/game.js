// 밤의 생존자 규칙: 움직임·자동 공격·몬스터·경험치·레벨 업 선택지·진화. DOM 없음 (테스트에서도 import)
// 화면은 world를 읽어 그리고, world.events에 쌓인 일(소리·숫자·번쩍임)을 매 장면 꺼내 간다.
//
// 사람은 world.players에 있다. 혼자 하기는 한 명, 같이 하기(coop)는 2~6명이고 규칙은 판을 여는 한 사람의 기기에서만 돈다.
// - world.p = "지금 차례인 사람": 무기를 쏘거나 줍는 동안 as(사람, 할 일)로 바뀐다. 평소에는 첫 번째 사람
// - 혼자 하기: 레벨 업·상자를 고르는 동안 세상이 멈춘다 (world.phase)
// - 겨루기(pvp.js의 Arena)는 이 규칙 위에 구름·사람끼리 공격을 더한다. 여기서는 몇 군데(targets·scale·pace·near의 owner 등)만 바꿀 수 있게 열어 둔다
// - 같이 하기: 세상은 멈추지 않고 고르는 사람만 보호받는다 (사람마다 p.phase). 쓰러지면 친구가 옆에 서서 일으키고, 모두 쓰러지면 끝
import {
  BASE_STATS, HEROES, WEAPONS, PASSIVES, ENEMIES, WAVES, BOSSES, MAX_LEVEL, SLOTS,
  MAX_PARTY, xpFor, crowdFor, party, packFor, gapFor, hpScale, speedScale, dmgScale, upText, statText,
} from './data.js?v=35560f9';

export const STEP = 1 / 60;
export const PLAYER_SPEED = 112;
const PLAYER_R = 9;
const HURT_GAP = 0.6;       // 한 번 맞은 뒤 잠깐 안 맞는 시간
const PICK_RANGE = 46;
const MAX_GEMS = 260;       // 넘으면 가까운 보석에 합친다
const CELL = 40;
const TAU = Math.PI * 2;
export const PICK_SECONDS = 10;   // 같이 하기: 이 안에 안 고르면 첫 번째 것
export const CHEST_SECONDS = 6;   // 같이 하기: 상자 창이 저절로 닫힘
export const REVIVE_SECONDS = 3;  // 쓰러진 친구 옆에 서 있어야 하는 시간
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
  constructor(who, { seed = (Math.random() * 2 ** 32) >>> 0, view = { w: 400, h: 700 }, max = MAX_PARTY } = {}) {
    const list = typeof who === 'string' ? [{ id: 'me', hero: who }] : who.slice(0, max);
    for (const x of list) if (!HEROES[x.hero]) throw new Error(`없는 캐릭터: ${x.hero}`);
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
    this.items = [];
    this.maxGems = MAX_GEMS; this.maxItems = 12;
    this.later = [];       // 조금 뒤에 할 일 { at, run }
    this.nextId = 1;
    this.bossIndex = 0;
    this.nextElite = 60;
    this.nextSwarm = 95;
    this.spawnIn = 0.4;
    this.itemIn = 25;
    this.players = list.map((x, index) => ({
      index, id: x.id, name: x.name ?? '', color: x.color ?? '#fff', hero: x.hero, view: { ...view },
      ...startAt(index), hp: 1, maxHp: 1, face: 1, dx: 1, dy: 0, moving: false, hurt: 0, walked: 0,
      phase: 'play',       // play | levelup | chest
      timer: 0,            // 같이 하기: 고르는 창이 저절로 끝날 때까지
      down: false, revive: 0, gone: false, remote: false,
      kills: 0, pendingLevels: 0, pendingChests: [], rerolls: 3, choices: [], chest: null, stats: null, aura: null,
      weapons: [],         // { id, level, evolved, timer, dealt }
      passives: [],        // { id, level }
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
  get scale() { return party(this.players.length); }
  /** 몬스터가 세지는 시계 (겨루기는 한 판이 짧아 빨리 감는다) */
  get pace() { return this.t; }
  /** 자동 공격이 노릴 수 있는 것들 */
  targets() { return this.enemies; }
  /** 같이 하기에서 고르는 중이면 맞지 않는다 */
  safe(p) { return this.coop && p.phase !== 'play'; }

  // ───── 능력치 ─────
  refresh() {
    const s = { ...BASE_STATS };
    const add = (k, v) => { s[k] += v; };
    for (const [k, v] of Object.entries(HEROES[this.hero].bonus)) add(k, v);
    for (const p of this.passives) add(PASSIVES[p.id].stat, PASSIVES[p.id].per * p.level);
    s.cooldown = Math.max(0.4, s.cooldown);
    const before = this.stats?.maxHp ?? s.maxHp;
    this.stats = s;
    if (s.maxHp > before) this.p.hp += s.maxHp - before;
    for (const w of this.weapons) w.now = this.weaponStats(w);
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
    if (w.id !== 'aura') s.n += g.amount;
    return s;
  }

  addWeapon(id) { this.weapons.push({ id, level: 1, evolved: false, timer: 0.25, dealt: 0, now: null, owner: this.p }); }
  weapon(id) { return this.weapons.find((w) => w.id === id); }
  passive(id) { return this.passives.find((p) => p.id === id); }
  emit(type, data) { if (this.events.length < 400) this.events.push({ type, ...data }); }
  delay(sec, run) { const pl = this.p; this.later.push({ at: this.t + sec, run: () => this.as(pl, run) }); }

  // ───── 한 장면 ─────
  /** input = { x, y } (-1~1), 첫 번째 사람의 조작. 다른 사람은 자기 기기에서 움직인 자리를 받는다(place) */
  update(input, dt = STEP) {
    if (this.phase !== 'play') return;
    this.t += dt;
    if (!this.p.down && !this.safe(this.p)) this.movePlayer(input, dt);
    for (const p of this.players) p.hurt = Math.max(0, p.hurt - dt);
    if (this.later.length) {
      const due = this.later.filter((l) => l.at <= this.t);
      if (due.length) { this.later = this.later.filter((l) => l.at > this.t); for (const l of due) l.run(); }
    }
    this.spawn(dt);
    this.buildGrid();
    this.moveEnemies(dt);
    for (const pl of this.alive) this.as(pl, () => { for (const w of this.weapons) this.runWeapon(w, dt); });
    this.moveShots(dt);
    this.runZones(dt);
    this.moveBullets(dt);
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.collect(dt);
    if (this.coop) this.tend(dt);
    if (this.ended) return;
    for (const pl of this.players) {
      this.as(pl, () => {
        if (!pl.down && !pl.gone && this.stats.regen > 0) this.heal(this.stats.regen * dt, true);
        if (pl.phase === 'play' && pl.pendingChests.length) this.openChest(pl.pendingChests.shift());
        else if (pl.phase === 'play' && pl.pendingLevels > 0) this.openLevelUp();
      });
    }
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
      if (!pl.down || pl.gone) continue;
      const helper = this.alive.some((o) => (o.x - pl.x) ** 2 + (o.y - pl.y) ** 2 < REVIVE_RANGE ** 2);
      pl.revive = Math.max(0, pl.revive + (helper ? dt : -dt * 0.5));
      if (pl.revive >= REVIVE_SECONDS) {
        pl.down = false; pl.revive = 0; pl.hp = pl.maxHp * 0.5; pl.hurt = 2.5;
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
    const v = PLAYER_SPEED * this.stats.move;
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
    const hp = def.hp * hpScale(this.pace, this.level) * this.scale[extra.boss ? 'boss' : 'hp'] * (extra.hpMul ?? 1);
    const e = {
      id: this.nextId++, kind: id, x: pos.x, y: pos.y, hp, maxHp: hp, speed: def.speed * speedScale(this.pace) * (0.92 + this.rand() * 0.16), dmg: def.dmg,
      xp: def.xp ?? 0, r: def.r, scale: 1, flash: 0, slow: 0, freeze: 0, kx: 0, ky: 0, shoot: def.shoot ? def.shoot * (0.5 + this.rand()) : 0, face: 1,
      dead: false, ...extra,
    };
    e.dmg *= dmgScale(this.pace);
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
    const crowd = Math.min(340, Math.round(crowdFor(this.t, this.level) * party(this.players.length).crowd));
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
    const boss = BOSSES[this.bossIndex];
    if (boss && this.t >= boss.at) {
      this.bossIndex++;
      this.addEnemy(boss.id, this.spot(50), { def: boss, boss: true, last: !!boss.last, name: boss.name, scale: boss.scale, shots: boss.shots, xp: 60, speed: boss.speed });
      this.emit('boss', { name: boss.name });
    }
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
    const reach = rad + 40; // 큰 몬스터(보스)까지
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
      const farX = p.view.w * 0.5 + 220; const farY = p.view.h * 0.5 + 220;
      e.flash = Math.max(0, e.flash - dt);
      e.slow = Math.max(0, e.slow - dt);
      if (e.life !== undefined && (e.life -= dt) <= 0) { e.dead = true; continue; }
      const dx = p.x - e.x; const dy = p.y - e.y; const d = Math.hypot(dx, dy) || 1;
      if (!e.rush && !e.fixed && (Math.abs(dx) > farX || Math.abs(dy) > farY)) { Object.assign(e, this.spot(undefined, e)); continue; } // 멀리 뒤처지면 앞에서 다시
      if (e.freeze > 0) e.freeze -= dt;
      else if (!e.fixed) {
        const v = e.speed * (e.slow > 0 ? 0.55 : 1) * dt;
        if (e.rush) { e.x += e.rush.x * v; e.y += e.rush.y * v; e.face = e.rush.x >= 0 ? 1 : -1; }
        else if (d > e.r) { e.x += (dx / d) * v; e.y += (dy / d) * v; if (Math.abs(dx) > 4) e.face = dx > 0 ? 1 : -1; }
      }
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
      if (d < e.r + PLAYER_R && e.freeze <= 0) this.as(p, () => this.hurt(e.dmg, e.kind));
      if (this.phase !== 'play') return;
      if (e.shoot > 0 && e.freeze <= 0 && (e.shoot -= dt) <= 0) this.enemyShoot(e, dx / d, dy / d);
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
      for (const p of this.players) {
        if (p.down || p.gone || b.life <= 0) continue;
        if ((b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (b.r + PLAYER_R - 2) ** 2) { b.life = 0; this.as(p, () => this.hurt(b.dmg, 'bullet')); }
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
  }

  hurt(dmg, from) {
    const p = this.p;
    if (p.hurt > 0 || p.down || this.phase !== 'play' || this.safe(p)) return;
    const n = Math.max(1, dmg - this.stats.armor * 1.5);
    p.hp -= n;
    p.hurt = HURT_GAP;
    this.emit('hurt', { pl: p.index, n, from });
    if (p.hp > 0) return;
    p.hp = 0;
    if (!this.coop) { this.ended = 'over'; this.emit('over'); return; }
    p.down = true; p.revive = 0; p.moving = false;
    this.shots = this.shots.filter((b) => b.o !== p);
    this.emit('down', { pl: p.index, x: p.x, y: p.y });
  }

  heal(n, quiet = false) {
    const before = this.p.hp;
    this.p.hp = Math.min(this.stats.maxHp, this.p.hp + n);
    if (!quiet && this.p.hp > before) this.emit('heal', { pl: this.p.index, n: Math.round(this.p.hp - before) });
  }

  /** 몬스터 때리기. w = 때린 무기(결과 화면의 피해 합계) */
  hit(e, dmg, w, { knock = 0, fx = 0, fy = 0, slow = 0, freeze = 0 } = {}) {
    if (e.dead) return;
    const n = Math.max(1, dmg * (0.9 + this.rand() * 0.2));
    if (w) w.dealt += Math.min(n, e.hp);
    e.hp -= n;
    e.flash = 0.09;
    this.emit('dmg', { x: e.x, y: e.y - e.r, n: Math.round(n) });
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
      this.itemIn = 24;
      const p = list[Math.floor(this.rand() * list.length)];
      const a = this.rand() * TAU; const d = 120 + this.rand() * 90;
      if (this.items.length < this.maxItems) this.dropItem(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d);
    }
    const got = new Map();
    for (const g of this.gems) {
      if (!g.pull) {
        for (const p of list) if ((p.x - g.x) ** 2 + (p.y - g.y) ** 2 < (PICK_RANGE * p.stats.magnet) ** 2) { g.pull = 120; g.to = p; break; }
      }
      if (!g.pull) continue;
      if (!g.to || g.to.down || g.to.gone) g.to = this.closest(g.x, g.y);
      const p = g.to; const dx = p.x - g.x; const dy = p.y - g.y; const d = Math.hypot(dx, dy);
      g.pull += 900 * dt;
      const v = g.pull * dt;
      if (d <= v + 8) { got.set(p, (got.get(p) ?? 0) + g.v); g.v = 0; } else { g.x += (dx / d) * v; g.y += (dy / d) * v; }
    }
    if (got.size) {
      this.gems = this.gems.filter((g) => g.v > 0);
      for (const [p, v] of got) this.as(p, () => { this.gainXp(v); this.emit('gem', { pl: p.index }); });
    }
    for (const p of list) this.as(p, () => this.pickItems());
    this.items = this.items.filter((it) => !it.taken);
  }

  pickItems() {
    const p = this.p;
    for (const it of this.items) {
      if (it.taken || (it.x - p.x) ** 2 + (it.y - p.y) ** 2 > 24 * 24 || this.phase !== 'play') continue;
      it.taken = true;
      if (it.kind === 'apple') this.heal(30);
      else if (it.kind === 'meat') this.heal(50);
      else if (it.kind === 'vacuum') { for (const g of this.gems) if (!g.pull && this.canPull(g)) { g.pull = 260; g.to = p; } this.emit('vacuum', { pl: p.index }); }
      else if (it.kind === 'bomb') {
        this.emit('bomb', { pl: p.index });
        for (const e of this.enemies) if (!e.dead && this.onScreen(e)) this.hit(e, e.boss ? 300 + this.t : 200 + this.t * 2, null);
      } else if (this.coop) this.giveChest(it.boss);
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
    for (const p of this.passives) if (p.level < PASSIVES[p.id].max) list.push({ type: 'passive', id: p.id, level: p.level + 1, weight: 1.2 });
    if (this.weapons.length < SLOTS) for (const id of Object.keys(WEAPONS)) if (!this.weapon(id)) list.push({ type: 'weapon', id, level: 1, weight: 1 });
    if (this.passives.length < SLOTS) {
      for (const id of Object.keys(PASSIVES)) {
        // 가진 무기의 진화 짝은 조금 더 잘 나온다
        if (!this.passive(id)) list.push({ type: 'passive', id, level: 1, weight: this.weapons.some((w) => WEAPONS[w.id].pair === id) ? 1.6 : 0.9 });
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
        ...o, icon: o.id, name: w.name, text: o.level === 1 ? w.desc : upText(o.id, o.level), tag: o.level === 1 ? '새 무기' : `레벨 ${o.level}`,
        pair: { icon: `p_${w.pair}`, name: PASSIVES[w.pair].name, have },
      };
    }
    const p = PASSIVES[o.id];
    const mate = Object.keys(WEAPONS).find((id) => WEAPONS[id].pair === o.id);
    return {
      ...o, icon: `p_${o.id}`, name: p.name, text: statText(p.stat, p.per), tag: o.level === 1 ? '새 아이템' : `레벨 ${o.level}`,
      pair: mate ? { icon: mate, name: WEAPONS[mate].name, have: !!this.weapon(mate) } : null,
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

  /** 상자: 진화할 수 있으면 진화, 아니면 가진 것 1~3개 레벨 업 */
  openChest(boss) {
    const got = [];
    const n = boss ? 3 : this.rand() < 0.2 * this.stats.luck ? 3 : 1;
    for (let i = 0; i < n; i++) {
      const w = this.evolvable();
      if (w) {
        w.evolved = true;
        w.timer = 0;
        this.shots = this.shots.filter((s) => s.w !== w);
        got.push({ icon: `${w.id}2`, name: WEAPONS[w.id].evo.name, text: WEAPONS[w.id].evo.desc, tag: '진화!', evolved: true });
        this.refresh();
        continue;
      }
      const own = this.options().filter((o) => o.level > 1);
      const c = own.length ? this.describe(own[Math.floor(this.rand() * own.length)]) : this.describe({ type: 'heal', level: 0 });
      this.gain(c);
      got.push(c);
    }
    this.p.chest = got;
    this.p.phase = 'chest';
    this.p.timer = CHEST_SECONDS;
    this.emit('chest', { pl: this.p.index, evolved: got.some((g) => g.evolved) });
  }

  closeChest() {
    if (this.p.phase !== 'chest') return;
    this.p.chest = null;
    this.p.phase = 'play';
    this.p.hurt = Math.max(this.p.hurt, this.coop ? 1 : 0.4);
  }

  // ───── 무기 ─────
  runWeapon(w, dt) {
    const s = w.now;
    w.timer -= dt;
    if (w.timer > 0) return;
    if (w.id === 'book' && w.evolved && this.shots.filter((b) => b.w === w).length === s.n) { w.timer = 1; return; }
    w.timer = s.cd + (w.id === 'book' && !w.evolved ? s.dur : 0);
    this[`fire_${w.id}`](w, s);
  }

  shot(w, s, x, y, vx, vy, extra) {
    const b = {
      id: this.nextId++, o: this.p, w, x, y, vx, vy, r: 8 * s.area, dmg: s.dmg, pierce: s.pierce, life: s.dur, age: 0, knock: s.knock, sprite: 's_dart', scale: s.area, rot: Math.atan2(vy, vx), spin: 0,
      hits: new Map(), again: Infinity, ...extra,
    };
    this.shots.push(b);
    return b;
  }

  /** 가까운 적 쪽 방향. 적이 없으면 바라보는 쪽 */
  aim(from = this.p) {
    const e = this.nearest(600);
    return e ? Math.atan2(e.y - from.y, e.x - from.x) : Math.atan2(this.p.dy, this.p.dx);
  }

  fire_whip(w, s) {
    for (let i = 0; i < s.n; i++) {
      this.delay(i * 0.11, () => {
        const p = this.p; const side = i % 2 ? -p.face : p.face;
        const len = 92 * s.area; const half = 21 * s.area; const cy = p.y - Math.floor(i / 2) * 20;
        const cx = p.x + side * (len / 2 + 6);
        this.emit('slash', { pl: p.index, x: p.x, y: cy, dy: cy - p.y, side, len, half, evolved: w.evolved });
        this.near(cx, cy, len / 2 + 10, (e) => {
          if (Math.abs(e.y - cy) < half + e.r && Math.abs(e.x - cx) < len / 2 + e.r) {
            this.hit(e, s.dmg, w, { knock: s.knock, fx: side, fy: 0 });
            if (w.evolved) this.heal(0.25, true);
          }
        });
      });
    }
    this.emit('sfx', { pl: this.p.index, name: 'whip' });
  }

  fire_wand(w, s) {
    for (let i = 0; i < s.n; i++) {
      this.delay(i * 0.07, () => {
        const a = this.aim() + (i ? (this.rand() - 0.5) * 0.35 : 0);
        this.shot(w, s, this.p.x, this.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed, { spin: 9, scale: w.evolved ? 1.35 : 1, hue: w.evolved });
      });
    }
    this.emit('sfx', { pl: this.p.index, name: 'shoot' });
  }

  fire_knife(w, s) {
    for (let i = 0; i < s.n; i++) {
      this.delay(i * 0.06, () => {
        const { x, y, dx, dy } = this.p; const o = (this.rand() - 0.5) * 24;
        this.shot(w, s, x - dy * o, y + dx * o, dx * s.speed, dy * s.speed, { sprite: 's_knife', r: 7 * s.area, scale: 1.1 * s.area });
      });
    }
    this.emit('sfx', { pl: this.p.index, name: 'shoot' });
  }

  fire_axe(w, s) {
    for (let i = 0; i < s.n; i++) {
      if (w.evolved) {
        const a = (i / s.n) * TAU + this.t;
        this.shot(w, s, this.p.x, this.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed, { sprite: 's_axe', spin: 12, r: 12 * s.area, life: 2.6 });
      } else {
        this.delay(i * 0.12, () => this.shot(w, s, this.p.x, this.p.y, (this.rand() - 0.5) * 170 + this.p.face * 25, -s.speed, { sprite: 's_axe', spin: 11, r: 12 * s.area, scale: 1.2 * s.area, gravity: 520 }));
      }
    }
    this.emit('sfx', { pl: this.p.index, name: 'throw' });
  }

  fire_scythe(w, s) {
    const base = this.aim();
    for (let i = 0; i < s.n; i++) {
      const a = base + (i / s.n) * TAU;
      this.shot(w, s, this.p.x, this.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed,
        { sprite: w.evolved ? 'scythe2' : 'scythe', spin: 13, r: 15 * s.area, scale: 1.1 * s.area, back: { x: -Math.cos(a) * 420, y: -Math.sin(a) * 420 }, again: 0.45 });
    }
    this.emit('sfx', { pl: this.p.index, name: 'throw' });
  }

  fire_book(w, s) {
    this.shots = this.shots.filter((b) => b.w !== w);
    for (let i = 0; i < s.n; i++) {
      this.shot(w, s, this.p.x, this.p.y, 0, 0, { sprite: w.evolved ? 'book2' : 'book', orbit: { a: (i / s.n) * TAU, rad: 62 * s.area, v: s.speed }, r: 12, scale: 0.8, rot: 0, again: 0.5 });
    }
  }

  fire_fire(w, s) {
    for (let i = 0; i < s.n; i++) {
      this.delay(i * 0.1, () => {
        const seen = this.targets().filter((e) => !e.dead && this.onScreen(e));
        const e = i === 0 ? this.nearest(600) : seen[Math.floor(this.rand() * seen.length)];
        const a = e ? Math.atan2(e.y - this.p.y, e.x - this.p.x) : this.aim();
        this.shot(w, s, this.p.x, this.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed, { sprite: w.evolved ? 's_flame2' : 's_flame', spin: 5, r: 8, scale: w.evolved ? 1.7 : 1.3, burst: 36 * s.area });
      });
    }
    this.emit('sfx', { pl: this.p.index, name: 'fire' });
  }

  fire_aura(w, s) {
    w.radius = 48 * s.area; this.p.aura = { radius: w.radius, evolved: w.evolved };
    this.near(this.p.x, this.p.y, w.radius, (e) => {
      this.hit(e, s.dmg, w, { knock: s.knock, fx: e.x - this.p.x, fy: e.y - this.p.y });
      if (w.evolved && e.dead) this.heal(0.3, true);
    });
  }

  fire_poison(w, s) {
    const seen = this.targets().filter((e) => !e.dead && Math.hypot(e.x - this.p.x, e.y - this.p.y) < 190);
    for (let i = 0; i < s.n; i++) {
      let to;
      if (w.evolved) { const a = (i / s.n) * TAU + this.t; to = { x: this.p.x + Math.cos(a) * 75, y: this.p.y + Math.sin(a) * 75 }; }
      else if (seen.length) to = seen[Math.floor(this.rand() * seen.length)];
      else { const a = this.rand() * TAU; to = { x: this.p.x + Math.cos(a) * 80, y: this.p.y + Math.sin(a) * 80 }; }
      const { x, y } = to;
      this.delay(i * 0.12, () => this.zones.push({ id: this.nextId++, o: this.p, w, x, y, dx: x - this.p.x, dy: y - this.p.y, follow: w.evolved, r: 34 * s.area, dmg: s.dmg, life: s.dur, max: s.dur, tick: 0 }));
    }
    this.emit('sfx', { pl: this.p.index, name: 'glass' });
  }

  fire_bolt(w, s) {
    const seen = this.targets().filter((e) => !e.dead && this.onScreen(e, -6));
    for (let i = 0; i < s.n && seen.length; i++) {
      const e = seen.splice(Math.floor(this.rand() * seen.length), 1)[0];
      const strike = (x, y) => {
        this.emit('bolt', { x, y, r: 24 * s.area });
        this.near(x, y, 24 * s.area, (o) => { this.hit(o, s.dmg, w); });
      };
      this.delay(i * 0.05, () => { const { x, y } = e; strike(x, y); if (w.evolved) this.delay(0.25, () => strike(x, y)); });
    }
    this.emit('sfx', { pl: this.p.index, name: 'bolt' });
  }

  fan(w, s, spread, extra) {
    const base = this.aim();
    for (let i = 0; i < s.n; i++) {
      const a = spread === TAU ? base + (i / s.n) * TAU : base + (i - (s.n - 1) / 2) * spread;
      this.shot(w, s, this.p.x, this.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed, extra);
    }
  }

  fire_ice(w, s) {
    this.fan(w, s, w.evolved ? TAU : 0.2, { sprite: 's_ice', r: 9 * s.area, scale: 1.15 * s.area, slow: 1.6, freeze: w.evolved ? 0.7 : 0 });
    this.emit('sfx', { pl: this.p.index, name: 'ice' });
  }

  fire_bow(w, s) {
    this.fan(w, s, w.evolved ? 0.16 : 0.13, { sprite: w.evolved ? 's_poison' : 's_arrow', r: 8, scale: w.evolved ? 1.4 : 1.1 });
    this.emit('sfx', { pl: this.p.index, name: 'shoot' });
  }

  moveShots(dt) {
    for (const b of this.shots) {
      const p = b.o;
      b.age += dt; b.life -= dt;
      if (b.orbit) {
        b.orbit.a += b.orbit.v * dt;
        const grow = Math.min(1, b.age * 4, b.life > 1e6 ? 1 : b.life * 4);
        b.x = p.x + Math.cos(b.orbit.a) * b.orbit.rad * grow; b.y = p.y + Math.sin(b.orbit.a) * b.orbit.rad * grow;
      } else {
        if (b.gravity) b.vy += b.gravity * dt;
        if (b.back) { b.vx += b.back.x * dt; b.vy += b.back.y * dt; }
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (Math.abs(b.x - p.x) > p.view.w || Math.abs(b.y - p.y) > p.view.h) b.life = 0;
      }
      b.rot += b.spin * dt;
      if (b.life <= 0) continue;
      this.near(b.x, b.y, b.r, (e) => {
        const last = b.hits.get(e.id);
        if (last !== undefined && b.age - last < b.again) return;
        b.hits.set(e.id, b.age);
        if (b.burst) { this.explode(b); b.life = 0; return false; }
        const out = b.orbit ? { fx: e.x - p.x, fy: e.y - p.y } : { fx: b.vx, fy: b.vy };
        this.hit(e, b.dmg, b.w, { knock: b.knock, slow: b.slow, freeze: b.freeze, ...out });
        if (--b.pierce <= 0) { b.life = 0; return false; }
      }, b.o);
    }
    this.shots = this.shots.filter((b) => b.life > 0);
  }

  explode(b) {
    this.emit('boom', { x: b.x, y: b.y, r: b.burst });
    this.near(b.x, b.y, b.burst, (e) => { this.hit(e, b.dmg, b.w, { knock: b.knock, fx: e.x - b.x, fy: e.y - b.y }); }, b.o);
  }

  runZones(dt) {
    for (const z of this.zones) {
      z.life -= dt; z.tick -= dt;
      if (z.follow) { z.x = z.o.x + z.dx; z.y = z.o.y + z.dy; }
      if (z.tick <= 0) { z.tick = 0.4; this.near(z.x, z.y, z.r, (e) => { this.hit(e, z.dmg, z.w); }, z.o); }
    }
    this.zones = this.zones.filter((z) => z.life > 0);
  }
}
