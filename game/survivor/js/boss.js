// 보스 기술: 쓰기 전에 바닥에 안내(marks)가 차오르고, 다 차면 나간다. DOM 없음. 숫자는 data.js의 BOSS_POWER·BOSS_MOVES·BOSSES·BOSS_CHARGE
// mark = { s 모양(0 원 · 1 줄 · 2 부채꼴 · 3 고리), p 세기(0 약 · 1 중 · 2 강 · 3 즉사), x, y, r 반지름·길이, a 방향,
//          w 줄 너비 절반·부채 각도 절반(라디안×100)·고리 안쪽 반지름(255까지), t, dur, name 기술 번호, e 보스, fire() }
// 도망만 다녀서는 못 피하게: 가는 쪽을 미리 노리거나(ahead) 바깥이 위험하고 안쪽이 안전한 기술을 섞는다
import { BOSS_POWER, BOSS_MOVES, BOSS_CHARGE, BOSS_WALL, BOSS_STAR, BOSS_SPIN, BOSS_GROW, WALK } from './data.js?v=b6a97c13';
import { hold } from './wall.js?v=b6a97c13';
import { chop } from './props.js?v=b6a97c13';

export const MOVES = Object.keys(BOSS_MOVES);
const R = 9; // 사람 몸
const TAU = Math.PI * 2;
/** 안내 안에 있는가 */
export function inside(m, p) {
  const dx = p.x - m.x; const dy = p.y - m.y; const d = Math.hypot(dx, dy);
  if (m.s === 0) return d < m.r + R * 0.5;
  if (m.s === 3) return d < m.r + R * 0.5 && d > m.w - R * 0.5;
  if (m.s === 1) { const u = dx * Math.cos(m.a) + dy * Math.sin(m.a); return u > -R && u < m.r + R && Math.abs(dy * Math.cos(m.a) - dx * Math.sin(m.a)) < m.w + R * 0.5; }
  const off = Math.atan2(Math.sin(Math.atan2(dy, dx) - m.a), Math.cos(Math.atan2(dy, dx) - m.a)); return d < m.r + R * 0.5 && (Math.abs(off) < m.w / 100 || d < 24);
}
const NORMAL = { hit: 1, area: 1, wind: 1 };
const rage = (e) => e.def.rage ?? NORMAL;
/** 안내가 차는 시간 */
const windOf = (e, p) => BOSS_POWER[p].wind * rage(e).wind;
/** 맞으면 잃는 체력: 최대 체력에 대한 비율이라 체력을 키워도 아프다. 즉사는 방어도 소용없다 */
export const pain = (e, p, who) => (p === 3 ? who.maxHp + 999 : who.maxHp * Math.min(0.9, BOSS_POWER[p].hit * rage(e).hit * (e.fury ?? 1)));
/** 안에 있는 사람 모두 맞는다. 대시·점프로 피할 수 있다 */
function strike(w, m) { for (const p of w.alive) if (inside(m, p)) w.as(p, () => w.hurt(pain(m.e, m.p, p), 'boss')); }

/** 사람마다 어느 쪽으로 얼마나 빨리 가고 있는지 지켜본다 */
function watch(w, e, dt) {
  e.seen ??= new Map();
  for (const p of w.alive) {
    const o = e.seen.get(p.index); if (!o) { e.seen.set(p.index, { x: p.x, y: p.y, vx: 0, vy: 0 }); continue; }
    let vx = (p.x - o.x) / dt; let vy = (p.y - o.y) / dt; const v = Math.hypot(vx, vy); if (v > 210) { vx *= 210 / v; vy *= 210 / v; } // 대시·점멸은 걸음으로 치지 않는다
    const k = Math.min(1, dt * 8); o.vx += (vx - o.vx) * k; o.vy += (vy - o.vy) * k; o.x = p.x; o.y = p.y;
  }
}
/** 이대로 가면 sec초 뒤에 있을 자리 */
const ahead = (e, p, sec) => { const o = e.seen?.get(p.index); return { x: p.x + (o?.vx ?? 0) * sec, y: p.y + (o?.vy ?? 0) * sec }; };
/** 반은 지금 자리를, 반은 가는 쪽을 노린다 (한 가지 버릇으로는 다 피할 수 없게) */
const guess = (w, e, p, sec) => (w.rand() < 0.5 ? { x: p.x, y: p.y } : ahead(e, p, sec));
const later = (e, at, go) => { (e.plan ??= []).push({ at, go }); };
const boom = (w, m) => { w.emit('boom', { foe: true, x: m.x, y: m.y, r: m.r }); strike(w, m); };
const ray = (w, m) => { w.emit('beam', { foe: true, x: m.x + (Math.cos(m.a) * m.r) / 2, y: m.y + (Math.sin(m.a) * m.r) / 2, a: m.a, len: m.r, wide: m.w * 0.7, evolved: true }); strike(w, m); };

/** 기술의 넓이를 재는 몸 크기 */
const core = (e) => e.def.core ?? e.r;

/** 돌진 한 번. 안내가 차는 시간을 돌려준다 */
function charge(w, e, to, mk, p, dur) {
  const at = guess(w, e, to, dur + 0.15); const a = Math.atan2(at.y - e.y, at.x - e.x);
  const len = Math.min(BOSS_CHARGE.max, Math.max(BOSS_CHARGE.min, Math.hypot(at.x - e.x, at.y - e.y) + BOSS_CHARGE.over)); e.face = Math.cos(a) >= 0 ? 1 : -1;
  mk({ s: 1, run: true, x: e.x, y: e.y, r: len, a, w: core(e) * rage(e).area + R * 0.5, dur, fire() { e.run = { dx: Math.cos(a), dy: Math.sin(a), left: len, hit: new Set(), p }; } });
  return dur;
}

/** 기술마다 안내를 놓고, 다 끝날 때까지의 시간을 돌려준다. d = 안내가 차는 시간 */
const CAST = {
  /** 제자리 내려찍기 */
  slam(w, e, to, mk, p, d0) { const d = p < 2 ? d0 * 1.15 : d0; mk({ s: 0, dur: d, x: e.x, y: e.y, r: (core(e) + 95) * rage(e).area, fire(m) { w.emit('wave', { foe: true, x: m.x, y: m.y, r: m.r, tone: 1 }); chop(w, m.x, m.y, m.r * 0.8, true); strike(w, m); } }); return d; },
  /** 돌진: 줄로 보여 준 만큼 멀리 달린다 */
  charge(w, e, to, mk, p, d) { return charge(w, e, to, mk, p, d); },
  /** 연속 돌진: 멈춘 자리에서 다시 노리고 달린다 (이어지는 것은 bossTurn에서) */
  rush(w, e, to, mk, p, d) { e.again = { left: p ? 2 : 1, mk, p }; return charge(w, e, to, mk, p, d); },
  /** 점프: 떠올라 표시한 자리에 떨어진다 */
  jump(w, e, to, mk, p, d0) {
    const d = p < 2 ? d0 * 1.2 : d0;
    const at = guess(w, e, to, d * 0.8);
    const m = mk({ s: 0, dur: d, x: at.x, y: at.y, r: (core(e) + 72) * rage(e).area, fire() { e.leap = null; e.air = 0; e.x = m.x; e.y = m.y; w.emit('wave', { foe: true, x: m.x, y: m.y, r: m.r, tone: 1 }); chop(w, m.x, m.y, m.r * 0.8, true); strike(w, m); } });
    e.leap = { x: e.x, y: e.y, m }; return d;
  },
  /** 미사일: 사람마다 한 발씩, 나머지는 둘레에 흩어져 차례로 떨어진다 */
  missile(w, e, to, mk, p, d) {
    const n = [4, 7, 11, 11][p] + w.alive.length - 1; let last = 0;
    for (let i = 0; i < n; i++) {
      const who = w.alive[i % w.alive.length]; const a = w.rand() * TAU; const far = i < w.alive.length ? 0 : 50 + w.rand() * 170; last = i * 0.13;
      mk({ s: 0, x: who.x + Math.cos(a) * far, y: who.y + Math.sin(a) * far, r: [40, 46, 54, 54][p] * rage(e).area, dur: d + last, fire: (m) => boom(w, m) });
    }
    return d + last * 0.5;
  },
  /** 부채꼴 숨결 */
  breath(w, e, to, mk, p, d) {
    const a = Math.atan2(to.y - e.y, to.x - e.x);
    mk({ s: 2, x: e.x, y: e.y, r: 270 * rage(e).area, a, w: 58, fire(m) { for (let k = 1; k <= 3; k++) for (let i = -1; i <= 1; i++) { const b = a + i * 0.38; w.emit('boom', { foe: true, x: m.x + Math.cos(b) * k * m.r * 0.3, y: m.y + Math.sin(b) * k * m.r * 0.3, r: 26 + k * 12 }); } strike(w, m); } });
    return d;
  },
  /** 고리 폭발: 바깥이 터지고 보스 바로 곁이 안전하다. 강부터는 바로 내려찍기가 이어져 다시 나와야 한다. 넓이는 안팎 어느 쪽으로든 걸어 나갈 수 있는 만큼 */
  ring(w, e, to, mk, p, d) {
    const dur = d * 1.35; const hole = core(e) + 95;
    mk({ s: 3, x: e.x, y: e.y, w: hole, r: hole + 2 * WALK * (dur - 0.25) * 0.72, dur, fire(m) { const mid = (m.w + m.r) / 2; for (let i = 0; i < 12; i++) w.emit('boom', { foe: true, x: m.x + Math.cos((i / 12) * TAU) * mid, y: m.y + Math.sin((i / 12) * TAU) * mid, r: (m.r - m.w) * 0.36 }); strike(w, m); } });
    if (p < 2) return dur;
    const next = windOf(e, 1) * 1.65; later(e, dur, () => mk({ s: 0, p: 1, name: MOVES.indexOf('slam'), x: e.x, y: e.y, r: (core(e) + 95) * rage(e).area, dur: next, fire(m) { w.emit('wave', { foe: true, x: m.x, y: m.y, r: m.r, tone: 1 }); strike(w, m); } }));
    return dur + next;
  },
  /** 추격 폭격: 가던 쪽 앞과 지금 자리에 번갈아 떨어진다. 곧게 도망쳐도 서 있어도 맞고, 방향을 바꾸면 빗나간다 */
  chase(w, e, to, mk, p, d) {
    const n = 4 + p; const dur = Math.max(1, d); const one = (i) => { const list = w.alive; if (!list.length) return; for (const who of i % 2 || list.length === 1 ? [list[i % list.length]] : list.slice(0, 2)) mk({ s: 0, ...(i % 2 ? { x: who.x, y: who.y } : ahead(e, who, dur)), r: 42 * rage(e).area, dur, fire: (m) => boom(w, m) }); };
    one(0); for (let i = 1; i < n; i++) later(e, i * 0.55, () => one(i));
    return (n - 1) * 0.55 + dur * 0.6;
  },
  /** 회전 광선: 보스에게서 여러 줄로 뻗고, 다음에는 그 사이로 돌아 뻗는다. 줄 사이로 비켜서야 한다 */
  cross(w, e, to, mk, p, d) {
    const n = [4, 5, 6, 6][p]; const steps = p < 2 ? 2 : 3; const from = Math.atan2(to.y - e.y, to.x - e.x); const gap = d * 0.8;
    const one = (k) => { for (let i = 0; i < n; i++) mk({ s: 1, x: e.x, y: e.y, r: 480, a: from + ((i + k / 2) / n) * TAU, w: 15 * rage(e).area, dur: k ? gap : d, fire: (m) => ray(w, m) }); };
    one(0); for (let k = 1; k < steps; k++) later(e, d + gap * (k - 1), () => one(k));
    return d + gap * (steps - 1);
  },
  /** 줄 세례: 나란한 줄이 온 땅을 긁고, 곧이어 빈 줄을 긁는다. 터진 줄로 들어가야 한다 */
  rake(w, e, to, mk, p, d) {
    const a = w.rand() * Math.PI; const half = 32; const long = 900; const c = { x: to.x, y: to.y }; const gap = d * 0.8;
    const one = (k) => { for (let i = -3; i <= 3; i++) { const o = (i * 4 + k * 2) * half; mk({ s: 1, x: c.x - Math.cos(a) * long / 2 - Math.sin(a) * o, y: c.y - Math.sin(a) * long / 2 + Math.cos(a) * o, r: long, a, w: half, dur: k ? gap : d, fire: (m) => ray(w, m) }); } };
    one(0); later(e, d, () => one(1)); if (p >= 2) later(e, d + gap, () => one(2));
    return d + gap * (p >= 2 ? 2 : 1);
  },
  /** 포위: 둘레를 빙 둘러 떨어진다(안에 있으면 안전). 곧이어 한가운데가 터진다 */
  cage(w, e, to, mk, p, d) {
    const far = 125; const n = 12; const c = { x: to.x, y: to.y };
    for (let i = 0; i < n; i++) mk({ s: 0, x: c.x + Math.cos((i / n) * TAU) * far, y: c.y + Math.sin((i / n) * TAU) * far, r: 46, fire: (m) => boom(w, m) });
    later(e, d, () => { const who = w.closest(c.x, c.y); if (who) mk({ s: 0, x: who.x, y: who.y, r: 72 * rage(e).area, fire: (m) => boom(w, m) }); });
    return d * 2;
  },
  /** 오망성: 노린 사람이 줄 위에 서게 별을 그린다. 강부터는 뒤집힌 별이 한 번 더 */
  star(w, e, to, mk, p, d) {
    const { r, w: half, ring } = BOSS_STAR; const wide = 2 * r * Math.sin(0.4 * Math.PI); const dur = Math.max(1.2, d);
    const one = () => {
      const who = w.closest(to.x, to.y); if (!who) return; const turn = w.rand() * TAU; const pick = Math.floor(w.rand() * 5); const along = wide * (0.3 + w.rand() * 0.4);
      const lines = Array.from({ length: 5 }, (_, i) => { const from = turn + (i / 5) * TAU; const on = from + 0.4 * TAU; const x = Math.cos(from) * r; const y = Math.sin(from) * r; return { x, y, a: Math.atan2(Math.sin(on) * r - y, Math.cos(on) * r - x) }; });
      const c = { x: who.x - lines[pick].x - Math.cos(lines[pick].a) * along, y: who.y - lines[pick].y - Math.sin(lines[pick].a) * along };
      for (const l of lines) mk({ s: 1, x: c.x + l.x, y: c.y + l.y, r: wide, a: l.a, w: half, dur, fire: (m) => ray(w, m) });
      mk({ s: 3, ...c, w: r - 8, r: r - 8 + ring, dur, fire(m) { for (let i = 0; i < 14; i++) w.emit('boom', { foe: true, x: m.x + Math.cos((i / 14) * TAU) * r, y: m.y + Math.sin((i / 14) * TAU) * r, r: ring * 0.6 }); strike(w, m); } });
    };
    one(); if (p < 2) return dur; later(e, dur, one); return dur * 2;
  },
  /** 회전 숨결: 등 뒤에서 시작해 한 바퀴. 안내가 먼저 돌고 불길이 뒤따른다. 강부터는 거꾸로 한 바퀴 더 */
  spin(w, e, to, mk, p, d) {
    const { n, step, r, half } = BOSS_SPIN; const back = Math.atan2(to.y - e.y, to.x - e.x) + Math.PI; const way = w.rand() < 0.5 ? 1 : -1; const lead = Math.max(1, d * 0.8);
    const one = (i, dir) => mk({ s: 2, x: e.x, y: e.y, r, a: back + dir * (i / n) * TAU, w: half, dur: lead, fire(m) { for (let k = 1; k <= 5; k++) w.emit('boom', { foe: true, x: m.x + Math.cos(m.a) * k * 80, y: m.y + Math.sin(m.a) * k * 80, r: 18 + k * 15 }); strike(w, m); } });
    const round = n * step; for (let t = 0; t < (p < 2 ? 1 : 2); t++) for (let i = 0; i < n; i++) { const at = t * (round + 0.5) + i * step; if (at) later(e, at, () => one(i, t ? -way : way)); else one(i, way); }
    return lead + round * (p < 2 ? 1 : 2) + (p < 2 ? 0 : 0.5);
  },
  /** 장벽 소환: 모두를 한자리에 불러 가두고 밖에서 줄 → 빈 줄 → 고리 → 가운데 차례로. 강부터는 방향을 바꿔 두 번 */
  arena(w, e, to, mk, p, d) {
    const { r, ready, lane, slow } = BOSS_WALL; const wide = d * slow; const step = WALK * (wide - 0.25) * 0.78; const c = { x: to.x, y: to.y };
    const wall = w.wall = { ...c, r, on: false, t: 0, e };
    const tall = to.view.h >= to.view.w; const out = tall ? { x: 0, y: -1 } : { x: w.rand() < 0.5 ? -1 : 1, y: 0 }; // 화면에 보이는 쪽에 선다
    const from = Math.atan2(-out.y, -out.x);
    const lanes = (k, a) => { for (let i = -3; i <= 3; i++) { const o = (i * 4 + k * 2) * lane; const near = Math.max(0, Math.abs(o) - lane); if (near >= r) continue; const far = Math.sqrt(r * r - near * near); mk({ s: 1, x: c.x - Math.cos(a) * far - Math.sin(a) * o, y: c.y - Math.sin(a) * far + Math.cos(a) * o, r: far * 2, a, w: lane, fire: (m) => ray(w, m) }); } };
    const ring = () => mk({ s: 3, ...c, w: Math.max(80, r - step), r: r + 6, dur: wide, fire(m) { const mid = (m.w + m.r) / 2; for (let i = 0; i < 16; i++) w.emit('boom', { foe: true, x: m.x + Math.cos((i / 16) * TAU) * mid, y: m.y + Math.sin((i / 16) * TAU) * mid, r: (m.r - m.w) * 0.45 }); strike(w, m); } });
    const burst = () => mk({ s: 0, ...c, r: Math.min(r * 0.62, step), dur: wide, fire: (m) => boom(w, m) });
    later(e, ready, () => {
      wall.on = true; w.bullets = w.bullets.filter((b) => Math.hypot(b.x - c.x, b.y - c.y) > r); chop(w, c.x, c.y, r, true);
      const all = w.players.filter((o) => !o.gone); all.forEach((o, i) => { const a = (i / all.length) * TAU; const far = all.length > 1 ? 34 : 0; o.act = null; o.x = c.x + Math.cos(a) * far; o.y = c.y + Math.sin(a) * far; });
      e.x = c.x + out.x * (r + e.r * 0.8 + 12); e.y = c.y + out.y * (r + e.r * 0.8 + 12); e.face = c.x >= e.x ? 1 : -1;
      w.emit('wave', { foe: true, ...c, r, tone: 2 }); w.emit('swarm', { text: '장벽에 갇혔어요! 안에서 피하세요' });
    });
    let at = ready + 0.5; const go = (run, sec) => { later(e, at, run); at += sec + 0.12; };
    for (let n = 0; n < (p < 2 ? 1 : 2); n++) { const a = from + (n * Math.PI) / 2; go(() => lanes(0, a), d); go(() => lanes(1, a), d); go(ring, wide); go(burst, wide); }
    later(e, at, () => { if (w.wall === wall) w.wall = null; });
    return at;
  },
};
/** 장벽 한 장면: 사람은 못 나가고 몬스터와 탄은 못 들어온다. 보스가 쓰러지면 사라진다 */
export function runWall(w, dt) {
  const { wall } = w; if (!wall) return;
  if (wall.e.dead || !w.enemies.includes(wall.e)) { w.wall = null; return; }
  wall.t += dt; if (!wall.on) return;
  for (const p of w.players) if (!p.gone) hold(wall, p);
  for (const o of w.enemies) if (!o.boss && !o.dead) { const dx = o.x - wall.x; const dy = o.y - wall.y; const d = Math.hypot(dx, dy) || 1; const far = wall.r + o.r; if (d < far) { o.x = wall.x + (dx / d) * far; o.y = wall.y + (dy / d) * far; } }
  w.bullets = w.bullets.filter((b) => (b.x - wall.x) ** 2 + (b.y - wall.y) ** 2 > wall.r ** 2);
}
/** 이 거리 안에서만 쓰는 기술. 없는 것은 어디서나 (돌진·점프로 따라붙거나, 사람 자리에 바로 떨어진다) */
const REACH = { slam: (e) => (core(e) + 95) * rage(e).area + 60, breath: (e) => 270 * rage(e).area + 30, ring: (e) => 330 * rage(e).area, cross: () => 420, arena: () => 460, spin: () => 420 };

/** 다시 나온 보스는 늦게 나올수록 새 기술을 배우고(moves) 세진다(up) */
export function grown(def, t) {
  const up = Math.floor(Math.max(0, t - def.at) / BOSS_GROW.late); const more = BOSS_GROW.learn.filter((m) => !def.moves.some(([x]) => x === m)).slice(0, up).map((m) => [m, 1]);
  return { ...def, up, moves: [...def.moves, ...more] };
}
/** 지금 이 기술의 세기: 다시 나온 만큼, 분노한 만큼 올라가고 시각에 따른 한도가 있다 */
export function powerNow(w, e, p, name) {
  const top = BOSS_GROW.top.find(([at]) => w.t < at)?.[1] ?? (BOSS_GROW.dash.includes(name) ? 2 : 3); return Math.max(p, Math.min(top, p + (e.def.up ?? 0) + (e.angry ? 1 : 0)));
}
/** 체력이 줄면 한 번 분노한다 */
function anger(w, e) {
  if (e.angry || e.hp > e.maxHp * BOSS_GROW.rage) return; e.angry = true; w.emit('wave', { foe: true, x: e.x, y: e.y, r: core(e) + 120, tone: 1 }); w.emit('swarm', { text: `${e.def.name}의 분노! 기술이 더 강해져요` });
}
/** 가진 기술을 섞어 한 바퀴씩 고루 쓴다. 지금 거리에서 쓸 수 있는 것 중 첫 번째 */
function choose(w, e, far) {
  const { moves } = e.def; const can = (i) => far < (REACH[moves[i][0]]?.(e) ?? 1300);
  if (!e.bag?.some(can)) { const all = moves.map((_, i) => i); for (let i = all.length - 1; i > 0; i--) { const k = Math.floor(w.rand() * (i + 1)); [all[i], all[k]] = [all[k], all[i]]; } if (all.length > 1 && all[0] === e.lastMove) all.push(all.shift()); e.bag = [...all, ...(e.bag ?? []).filter((i) => !all.includes(i))]; }
  const at = e.bag.findIndex(can); if (at < 0) return -1;
  return e.bag.splice(at, 1)[0];
}

/** 보스 한 장면. 기술 때문에 평소처럼 걷거나 쏘지 않으면 true */
export function bossTurn(w, e, target, dt) {
  watch(w, e, dt); anger(w, e);
  if (e.plan?.length) { const due = []; e.plan = e.plan.filter((o) => { o.at -= dt; if (o.at <= 0) due.push(o); return o.at > 0; }); for (const o of due) o.go(); }
  if (e.run) {
    const { run } = e; const step = Math.min(run.left, BOSS_CHARGE.speed * dt); e.x += run.dx * step; e.y += run.dy * step; run.left -= step; e.face = run.dx >= 0 ? 1 : -1;
    for (const p of w.alive) if (!run.hit.has(p) && Math.hypot(p.x - e.x, p.y - e.y) < core(e) * rage(e).area + R) { run.hit.add(p); w.as(p, () => w.hurt(pain(e, run.p, p), 'boss')); }
    if (run.left <= 0) {
      e.run = null; w.emit('wave', { foe: true, x: e.x, y: e.y, r: core(e) + 30, tone: 0 }); const { again } = e;
      if (again?.left > 0) { again.left--; e.busy = charge(w, e, target, again.mk, again.p, windOf(e, again.p) * 0.75) + 0.35; w.emit('warn', { x: e.x, y: e.y, p: again.p }); }
    }
    return true;
  }
  if (e.leap) { const { x, y, m } = e.leap; const k = Math.max(0, (m.t / m.dur - 0.35) / 0.65); e.x = x + (m.x - x) * k; e.y = y + (m.y - y) * k; e.air = Math.sin(Math.min(1, k) * Math.PI); return true; }
  if (e.busy > 0) { e.busy -= dt; return true; }
  const far = Math.hypot(target.x - e.x, target.y - e.y);
  e.next = (e.next ?? e.def.every * 0.6) - dt * (far > 460 ? 1.6 : 1); // 멀어지면 더 빨리 다음 기술로 따라붙는다
  if (e.next > 0 || !e.def.moves.length) return false;
  const i = choose(w, e, far); if (i < 0) return false;
  e.lastMove = i; const [name, base] = e.def.moves[i]; const p = powerNow(w, e, base, name); const d = windOf(e, p); e.face = target.x >= e.x ? 1 : -1; e.again = null;
  const mk = (m) => { const o = { a: 0, w: 0, t: 0, dur: d, p, name: MOVES.indexOf(name), e, ...m }; w.marks.push(o); return o; };
  e.busy = CAST[name](w, e, target, mk, p, d) + 0.35; e.next = e.def.every * (e.haste ?? 1);
  w.emit('warn', { x: e.x, y: e.y, p });
  return true;
}
/** 안내를 채우고, 다 찬 것을 내보낸다 */
export function runMarks(w, dt) {
  if (!w.marks.length) return;
  for (const m of w.marks) { if (m.e.dead) { m.done = true; continue; } m.t += dt; if (m.t >= m.dur) { m.done = true; m.fire(m); if (w.ended) break; } }
  w.marks = w.marks.filter((m) => !m.done);
}
