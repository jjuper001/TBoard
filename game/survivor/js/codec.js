// 같이 하기: 판을 여는 기기의 세상을 받는 사람 화면만큼 잘라 작은 바이트로 묶고 푼다. DOM·네트워크 없음
// 자리는 받는 사람을 가운데로 한 상대 위치(1/8 단위)라 어디까지 걸어가도 2바이트면 된다
import { ENEMIES, ALL_BOSSES, CLASSES, PROPS, reviveTime } from './data.js?v=a870e0e0';
import { KINDS as SKILLS } from './skill.js?v=a870e0e0';
import { KINDS as MISSIONS } from './mission.js?v=a870e0e0';
import { REGIONS } from './terrain.js?v=a870e0e0';

const VERSION = 17; const VERSION_PVP = 18; // 겨루기는 뒤에 구름 정보가 더 붙는다
export const KINDS = [...Object.keys(ENEMIES), ...ALL_BOSSES.map((b) => b.id)];
const KIND_ID = Object.fromEntries(KINDS.map((k, i) => [k, i]));
export const SPRITES = ['s_dart', 's_knife', 's_axe', 'scythe', 'scythe2', 'book', 'book2', 's_flame', 's_flame2', 's_ice', 's_arrow', 's_poison', 's_spear', 's_spirit', 's_spirit2', 'mine', 'mine2'];
const ITEMS = ['apple', 'meat', 'vacuum', 'bomb', 'chest'];
const SFX = ['whip', 'shoot', 'throw', 'fire', 'glass', 'bolt', 'ice', 'quake', 'beam'];
/** 화면에 보일 일. 나에게 생긴 것만 받는 것(own)과 가까이에서 생기면 받는 것 */
const EVENTS = ['dmg', 'kill', 'boom', 'bolt', 'slash', 'heal', 'hurt', 'levelup', 'pick', 'gem', 'chest', 'sfx', 'skill', 'wave', 'beam', 'warn', 'drop', 'star', 'ult', 'chip', 'smash', 'counter'];
const PROP = Object.keys(PROPS.kinds);
const CLS = Object.keys(CLASSES);
const OWN = new Set(['heal', 'hurt', 'levelup', 'pick', 'gem', 'chest', 'sfx']);
const MAX = { enemies: 300, shots: 170, zones: 80, bullets: 120, gems: 220, items: 20, events: 90 };
const MARGIN = 90;
const TAU = Math.PI * 2;

/** 이 사람에게 들리고 보일 일인가 (판을 여는 기기에서도 같은 기준을 쓴다) */
export const isMine = (e, index) => !OWN.has(e.type) || e.pl === index;

class Writer {
  constructor() { this.buf = new ArrayBuffer(16384); this.v = new DataView(this.buf); this.i = 0; }
  u8(n) { this.v.setUint8(this.i, Math.max(0, Math.min(255, Math.round(n)))); this.i += 1; }
  u16(n) { this.v.setUint16(this.i, Math.max(0, Math.min(65535, Math.round(n)))); this.i += 2; }
  u32(n) { this.v.setUint32(this.i, n); this.i += 4; }
  id(n) { this.v.setUint16(this.i, n & 65535); this.i += 2; }
  i16(n) { this.v.setInt16(this.i, Math.max(-32768, Math.min(32767, Math.round(n)))); this.i += 2; }
  f32(n) { this.v.setFloat32(this.i, n); this.i += 4; }
  at(x, y) { this.i16((x - this.cx) * 8); this.i16((y - this.cy) * 8); }
  done() { return this.buf.slice(0, this.i); }
}
class Reader {
  constructor(buf) { this.v = new DataView(buf); this.i = 0; }
  u8() { return this.v.getUint8(this.i++); }
  u16() { const n = this.v.getUint16(this.i); this.i += 2; return n; }
  u32() { const n = this.v.getUint32(this.i); this.i += 4; return n; }
  i16() { const n = this.v.getInt16(this.i); this.i += 2; return n; }
  f32() { const n = this.v.getFloat32(this.i); this.i += 4; return n; }
  at(o) { o.x = this.cx + this.i16() / 8; o.y = this.cy + this.i16() / 8; return o; }
}
const bits = (...list) => list.reduce((n, b, i) => n | (b ? 1 << i : 0), 0);

/** 화면(view) 안에서 생긴 일인가 */
const near = (o, eye, view, m) => Math.abs(o.x - eye.x) < view.w / 2 + m && Math.abs(o.y - eye.y) < view.h / 2 + m;
/** 겨루기: 판을 여는 기기에서도 화면 밖에서 생긴 일은 듣지도 보지도 않게 거른다 */
export const audible = (world, events) => (world.pvp ? events.filter((e) => e.x === undefined || near(e, world.me, world.players[0].view, 0)) : events);

/** to = 받는 사람. 겨루기에서 쓰러졌으면 구경하는 사람(watch) 둘레를 보낸다. 겨루기에서는 화면 밖 상대의 자리를 아예 보내지 않는다 */
export function encode(world, to, events = [], withGems = true) {
  const w = new Writer(); const pl = to.watch ?? to; const { view } = to; const { pvp } = world;
  const inView = (o, m = MARGIN) => near(o, pl, view, m);
  const hidden = world.players.map((p) => !!pvp && !world.sees(pl, p, view));
  const list = (name, all, write) => {
    const l = []; for (const o of all) { if (l.length >= MAX[name]) break; if (inView(o)) l.push(o); }
    w.u16(l.length); for (const o of l) write(o);
  };
  w.u8(pvp ? VERSION_PVP : VERSION); w.f32(world.t); w.f32(pl.x); w.f32(pl.y); w.cx = pl.x; w.cy = pl.y;
  world.as(pl, () => { w.u16(world.level); w.u8((world.xp / world.xpNeed) * 255); }); w.u8(world.players.length);
  for (const p of world.players) {
    if (pvp) w.u8(bits(hidden[p.index], p.down, p.gone));
    if (hidden[p.index]) continue;
    w.f32(p.x); w.f32(p.y); w.u16(Math.ceil(p.hp)); w.u16(p.maxHp); w.u16(p.shield); w.u8(p.charges); w.u16(p.kills);
    w.u8(bits(p.face > 0, p.moving, p.down, p.gone, (p.hurt > 0 || p.flash > 0) && !p.down, p.phase !== 'play', p.aura?.evolved));
    w.u16(p.walked % 65536); w.u8(p.revives ?? 0); w.u8((p.revive / reviveTime(p.revives ?? 0)) * 255); w.u16(p.aura?.radius ?? 0);
    if (!pvp) { w.f32(p.sum.dmg); w.f32(p.sum.xp); w.u8(Math.min(255, p.sum.downs)); w.u8(Math.min(255, p.sum.backs)); } // 결과 창에 쓰는 합계
  }
  const bosses = world.enemies.filter((e) => e.boss && !e.dead && (!pvp || inView(e))).slice(0, 4);
  w.u8(bosses.length); for (const b of bosses) { w.u8(KIND_ID[b.kind]); w.u16((b.hp / b.maxHp) * 65535); if (!pvp) { w.f32(b.x); w.f32(b.y); } } // 화면 밖이어도 어디 있는지
  list('enemies', world.enemies, (e) => {
    w.id(e.id); w.u8(KIND_ID[e.kind]); w.at(e.x, e.y);
    w.u8(bits(e.face > 0, e.flash > 0, e.slow > 0, e.freeze > 0, e.elite, e.fixed));
    if (e.boss) w.u8((e.air ?? 0) * 255);
  });
  list('shots', world.shots, (b) => {
    const rel = b.orbit && !hidden[b.o.index] ? b.o : null; // 책은 주인을 따라 돌게 주인에 대한 자리로
    w.id(b.id); w.u8(SPRITES.indexOf(b.sprite)); w.u8(rel ? rel.index + 1 : 0);
    if (rel) { w.i16((b.x - rel.x) * 8); w.i16((b.y - rel.y) * 8); } else w.at(b.x, b.y);
    w.u8((((b.rot % TAU) + TAU) % TAU / TAU) * 255); w.u8(b.scale * grow(b) * 32);
  });
  list('zones', world.zones, (z) => {
    w.id(z.id); const rel = z.follow && !hidden[z.o.index]; w.u8((rel ? z.o.index + 1 : 0) | ((z.look ?? 0) << 4));
    if (rel) { w.i16(z.dx * 8); w.i16(z.dy * 8); } else w.at(z.x, z.y);
    w.u16(z.r); w.u8(z.life * 100);
  });
  list('bullets', world.bullets, (b) => { w.id(b.id); w.at(b.x, b.y); });
  list('items', world.items, (it) => { w.id(it.id); w.u8(ITEMS.indexOf(it.kind)); w.u8(it.boss ? 1 : 0); w.at(it.x, it.y); });
  w.u8(withGems ? 1 : 0);
  if (withGems) list('gems', world.gems, (g) => { w.id(g.id); w.at(g.x, g.y); w.u8(g.v < 3 ? 0 : g.v < 12 ? 1 : 2); });
  const evs = events.filter((e) => EVENTS.includes(e.type) && isMine(e, pl.index) && (e.x === undefined || inView(e, pvp ? 0 : MARGIN))).slice(0, MAX.events);
  w.u8(evs.length);
  for (const e of evs) {
    w.u8(EVENTS.indexOf(e.type)); w.at(e.x ?? pl.x, e.y ?? pl.y);
    if (e.type === 'dmg') { w.u16(e.n); w.u8(Math.min(255, e.r ?? 10)); w.u8(e.look ?? 0); } else if (e.type === 'heal') w.u16(e.n);
    else if (e.type === 'kill') { w.u8(KIND_ID[e.kind]); w.u8(e.scale * 32); w.u8(e.face > 0 ? 1 : 0); }
    else if (e.type === 'boom' || e.type === 'bolt') w.u16(far(e));
    else if (e.type === 'slash') { w.u8(hidden[e.pl] ? 255 : e.pl); w.u8(bits(e.side > 0, e.evolved)); w.u16(e.len); w.u16(e.half); w.i16(e.dy); }
    else if (e.type === 'ult') { w.u8(hidden[e.pl] ? 255 : e.pl); w.u8(CLS.indexOf(e.cls)); }
    else if (e.type === 'counter') { w.u8(e.pl); w.u8(CLS.indexOf(e.cls)); w.i16(e.dx * 1000); w.i16(e.dy * 1000); }
    else if (e.type === 'pick') w.u8(ITEMS.indexOf(e.kind)); else if (e.type === 'gem') w.u8(e.size); else if (e.type === 'chest') w.u8(bits(e.evolved, e.boss));
    else if (e.type === 'sfx') w.u8(SFX.indexOf(e.name));
    else if (e.type === 'wave') { w.u16(far(e)); w.u8(e.tone); } else if (e.type === 'warn') w.u8(e.p); else if (e.type === 'smash') w.u8(PROP.indexOf(e.kind));
    else if (e.type === 'beam') { w.i16(e.a * 1000); w.u16(e.len); w.u8(e.wide); w.u8(bits(e.evolved, e.foe || e.keep)); }
    else if (e.type === 'skill') { w.u8(hidden[e.pl] ? 255 : e.pl); w.u8(SKILLS.indexOf(e.kind)); w.u8(e.arrive ? 1 : 0); w.i16(e.dx * 1000); w.i16(e.dy * 1000); }
  }
  const gone = []; world.props?.each(world.map, pl.x - view.w / 2 - MARGIN, pl.y - view.h / 2 - MARGIN, pl.x + view.w / 2 + MARGIN, pl.y + view.h / 2 + MARGIN, (o) => { if (gone.length < 90 && world.props.broken.has(o.id)) gone.push(o.id); }, true); // 부서진 기물
  w.u8(gone.length); for (const id of gone) w.u32(id);
  if (!pvp) { // 보스 기술 안내
    const marks = world.marks.filter((m) => inView(m, m.r)).slice(0, 40); w.u8(marks.length);
    for (const m of marks) { w.u8(m.s | (m.p << 2) | (m.name << 4)); w.at(m.x, m.y); w.u16(m.r); w.i16(Math.atan2(Math.sin(m.a), Math.cos(m.a)) * 1000); w.u16(m.w); w.u8((m.t / m.dur) * 255); w.u8(m.dur * 50); }
    const f = world.wall; w.u8(f ? (f.on ? 2 : 1) : 0); if (f) { w.at(f.x, f.y); w.u8(f.r); w.u16(f.t * 1000); }
    const q = world.mission; w.u8(REGIONS.indexOf(world.map)); w.u8(world.stage); w.u8(q ? MISSIONS.indexOf(q.kind) + 1 : 0); // 지역과 특별 스테이지
    if (q) { w.u16(q.need); w.u16(q.got * 10); w.u16(q.left * 100); w.u8(q.r); w.u8(q.points.length); for (const o of q.points) { w.at(o.x, o.y); w.u8(o.done ? 1 : 0); } }
  }
  if (pvp) { const z = world.zone; w.u8(pl.index); w.f32(z.x); w.f32(z.y); w.f32(z.r); w.u8(z.stage); w.u8(z.moving ? 1 : 0); w.u16(z.left * 10); w.u8(pl.ko); }
  return w.done();
}

/** 반지름의 맨 윗자리: 약한 기술로 치지 않는 이펙트 (crowd.js) */
const far = (e) => Math.min(0x7fff, Math.round(e.r)) | (e.foe || e.keep ? 0x8000 : 0);
const reach = (e, n) => { e.r = n & 0x7fff; if (n & 0x8000) e.keep = true; };

/** 책이 나타나고 사라질 때 커지고 작아지는 정도 */
export const grow = (b) => (b.orbit ? Math.max(0, Math.min(1, b.age * 4, b.life > 1e6 ? 1 : b.life * 4)) : 1);
const BOSS = Object.fromEntries(ALL_BOSSES.map((b) => [b.id, b]));

/** 묶은 것을 푼다. 모양이 맞지 않으면 null */
export function decode(buf) {
  try {
    const r = new Reader(buf);
    const version = r.u8(); if (version !== VERSION && version !== VERSION_PVP) return null; const pvp = version === VERSION_PVP;
    const s = { t: r.f32() }; r.cx = r.f32(); r.cy = r.f32();
    const list = (fn, n = r.u16()) => Array.from({ length: n }, fn);
    s.level = r.u16(); s.xp = r.u8() / 255;
    s.players = list((_, index) => {
      if (pvp) { const h = r.u8(); if (h & 1) return { index, hidden: true, down: !!(h & 2), gone: !!(h & 4) }; }
      const p = { index, x: r.f32(), y: r.f32(), hp: r.u16(), maxHp: r.u16(), shield: r.u16(), charges: r.u8(), kills: r.u16() };
      const f = r.u8();
      Object.assign(p, { face: f & 1 ? 1 : -1, moving: !!(f & 2), down: !!(f & 4), gone: !!(f & 8), hurt: f & 16 ? 0.3 : 0, choosing: !!(f & 32), walked: r.u16(), revives: r.u8() }); p.revive = (r.u8() / 255) * reviveTime(p.revives);
      const radius = r.u16(); p.aura = radius ? { radius, evolved: !!(f & 64) } : null; if (pvp) p.hidden = false; else p.sum = { dmg: r.f32(), xp: r.f32(), downs: r.u8(), backs: r.u8() };
      return p;
    }, r.u8());
    s.bosses = list(() => ({ kind: KINDS[r.u8()], ratio: r.u16() / 65535, ...(pvp ? {} : { x: r.f32(), y: r.f32() }) }), r.u8());
    s.enemies = list(() => {
      const e = { id: r.u16(), kind: KINDS[r.u8()] }; r.at(e); const f = r.u8(); const boss = BOSS[e.kind];
      const def = boss ?? ENEMIES[e.kind]; if (boss) e.air = r.u8() / 255;
      return Object.assign(e, { face: f & 1 ? 1 : -1, flash: f & 2 ? 1 : 0, slow: f & 4 ? 1 : 0, freeze: f & 8 ? 1 : 0, elite: !!(f & 16), fixed: !!(f & 32), boss: !!boss, speed: def.speed, scale: boss ? boss.scale : f & 16 ? 1.7 : 1, r: f & 16 ? def.r * 1.6 : def.r });
    });
    const owned = (o) => { const n = r.u8(); o.owner = (n & 15) - 1; o.look = n >> 4; if (o.owner >= 0) { o.dx = r.i16() / 8; o.dy = r.i16() / 8; o.x = o.y = 0; } else r.at(o); return o; };
    s.shots = list(() => { const b = { id: r.u16(), sprite: SPRITES[r.u8()] }; owned(b); b.rot = (r.u8() / 255) * TAU; b.scale = r.u8() / 32; return b; });
    s.zones = list(() => { const z = { id: r.u16() }; owned(z); z.r = r.u16(); z.life = r.u8() / 100; z.max = z.id; return z; });
    s.bullets = list(() => r.at({ id: r.u16() }));
    s.items = list(() => r.at({ id: r.u16(), kind: ITEMS[r.u8()], boss: !!r.u8() }));
    s.gems = r.u8() ? list(() => { const g = r.at({ id: r.u16() }); g.v = [1, 5, 20][r.u8()]; return g; }) : null;
    s.events = list(() => {
      const e = r.at({ type: EVENTS[r.u8()] });
      if (e.type === 'dmg') { e.n = r.u16(); e.r = r.u8(); e.look = r.u8(); } else if (e.type === 'heal') e.n = r.u16();
      else if (e.type === 'kill') { e.kind = KINDS[r.u8()]; e.scale = r.u8() / 32; e.face = r.u8() ? 1 : -1; }
      else if (e.type === 'boom' || e.type === 'bolt') reach(e, r.u16());
      else if (e.type === 'slash') { e.pl = r.u8(); const f = r.u8(); e.side = f & 1 ? 1 : -1; e.evolved = !!(f & 2); e.len = r.u16(); e.half = r.u16(); e.dy = r.i16(); }
      else if (e.type === 'ult') { e.pl = r.u8(); e.cls = CLS[r.u8()]; }
      else if (e.type === 'counter') { e.keep = true; e.pl = r.u8(); e.cls = CLS[r.u8()]; e.dx = r.i16() / 1000; e.dy = r.i16() / 1000; }
      else if (e.type === 'pick') e.kind = ITEMS[r.u8()]; else if (e.type === 'gem') e.size = r.u8(); else if (e.type === 'chest') { const f = r.u8(); e.evolved = !!(f & 1); e.boss = !!(f & 2); }
      else if (e.type === 'sfx') e.name = SFX[r.u8()];
      else if (e.type === 'wave') { reach(e, r.u16()); e.tone = r.u8(); } else if (e.type === 'warn') e.p = r.u8(); else if (e.type === 'smash') e.kind = PROP[r.u8()];
      else if (e.type === 'beam') { e.a = r.i16() / 1000; e.len = r.u16(); e.wide = r.u8(); const f = r.u8(); e.evolved = !!(f & 1); if (f & 2) e.keep = true; }
      else if (e.type === 'skill') { e.pl = r.u8(); e.kind = SKILLS[r.u8()]; e.arrive = !!r.u8(); e.dx = r.i16() / 1000; e.dy = r.i16() / 1000; }
      return e;
    }, r.u8());
    s.broken = list(() => r.u32(), r.u8());
    s.marks = pvp ? [] : list(() => { const f = r.u8(); const m = r.at({ s: f & 3, p: (f >> 2) & 3, name: f >> 4 }); m.r = r.u16(); m.a = r.i16() / 1000; m.w = r.u16(); const k = r.u8() / 255; m.dur = r.u8() / 50; m.t = k * m.dur; return m; }, r.u8());
    if (!pvp) {
      const f = r.u8(); s.wall = f ? r.at({ on: f === 2 }) : null; if (f) { s.wall.r = r.u8(); s.wall.t = r.u16() / 1000; }
      s.map = REGIONS[r.u8()]; s.stage = r.u8(); const k = r.u8(); if (!s.map || k > MISSIONS.length) return null;
      s.mission = k ? { kind: MISSIONS[k - 1], need: r.u16(), got: r.u16() / 10, left: r.u16() / 100, r: r.u8(), points: list(() => { const o = r.at({}); o.done = !!r.u8(); return o; }, r.u8()) } : null;
    }
    if (pvp) {
      s.eye = r.u8(); s.zone = { x: r.f32(), y: r.f32(), r: r.f32(), stage: r.u8(), moving: !!r.u8(), left: r.u16() / 10 }; s.ko = r.u8();
      if (!s.players[s.eye] || s.players[s.eye].hidden) return null;
    }
    // 그림에 없는 이름이 섞였으면 버린다
    if ([...s.enemies, ...s.bosses].some((e) => !e.kind) || s.shots.some((b) => !b.sprite) || s.items.some((i) => !i.kind) || !s.players.length) return null;
    return s;
  } catch { return null; }
}
