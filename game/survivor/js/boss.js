// 보스 기술: 쓰기 전에 바닥에 안내(marks)가 차오르고, 다 차면 나간다. DOM 없음. 숫자는 data.js의 BOSS_POWER·BOSS_MOVES·BOSSES
// mark = { s 모양(0 원 · 1 줄 · 2 부채꼴), p 세기(0 약 · 1 중 · 2 강 · 3 즉사), x, y, r 반지름·길이, a 방향, w 줄 너비 절반·부채 각도 절반(라디안×100), t, dur, name 기술 번호, e 보스, fire() }
import { BOSS_POWER, BOSS_MOVES } from './data.js?v=46c870ec';

export const MOVES = Object.keys(BOSS_MOVES);
const R = 9; // 사람 몸
/** 안내 안에 있는가 */
export function inside(m, p) {
  const dx = p.x - m.x; const dy = p.y - m.y; const d = Math.hypot(dx, dy);
  if (m.s === 0) return d < m.r + R * 0.5;
  if (m.s === 1) { const u = dx * Math.cos(m.a) + dy * Math.sin(m.a); return u > -R && u < m.r + R && Math.abs(dy * Math.cos(m.a) - dx * Math.sin(m.a)) < m.w + R * 0.5; }
  const off = Math.atan2(Math.sin(Math.atan2(dy, dx) - m.a), Math.cos(Math.atan2(dy, dx) - m.a)); return d < m.r + R * 0.5 && (Math.abs(off) < m.w / 100 || d < 24);
}
const NORMAL = { hit: 1, area: 1, wind: 1 };
const rage = (e) => e.def.rage ?? NORMAL;
/** 맞으면 잃는 체력: 최대 체력에 대한 비율이라 체력을 키워도 아프다. 즉사는 방어도 소용없다 */
export const pain = (e, p, who) => (p === 3 ? who.maxHp + 999 : who.maxHp * Math.min(0.9, BOSS_POWER[p].hit * rage(e).hit));
/** 안에 있는 사람 모두 맞는다. 대시·점프로 피할 수 있다 */
function strike(w, m) { for (const p of w.alive) if (inside(m, p)) w.as(p, () => w.hurt(pain(m.e, m.p, p), 'boss')); }

const CAST = {
  /** 제자리 내려찍기 */
  slam(w, e, to, mk) { mk({ s: 0, x: e.x, y: e.y, r: (e.r + 95) * rage(e).area, fire(m) { w.emit('wave', { x: m.x, y: m.y, r: m.r, tone: 1 }); strike(w, m); } }); },
  /** 돌진: 줄로 보여 준 만큼 달린다 */
  charge(w, e, to, mk) {
    const a = Math.atan2(to.y - e.y, to.x - e.x); const len = 340;
    const m = mk({ s: 1, x: e.x, y: e.y, r: len, a, w: e.r * 0.9 * rage(e).area, fire() { e.run = { dx: Math.cos(a), dy: Math.sin(a), left: len, hit: new Set(), p: m.p }; } });
    return len / 620;
  },
  /** 점프: 떠올라 표시한 자리에 떨어진다 */
  jump(w, e, to, mk) {
    const m = mk({ s: 0, x: to.x, y: to.y, r: (e.r + 72) * rage(e).area, fire() { e.leap = null; e.air = 0; e.x = m.x; e.y = m.y; w.emit('wave', { x: m.x, y: m.y, r: m.r, tone: 1 }); strike(w, m); } });
    e.leap = { x: e.x, y: e.y, m };
  },
  /** 미사일: 사람마다 한 발씩, 나머지는 둘레에 흩어져 차례로 떨어진다 */
  missile(w, e, to, mk, p) {
    const n = [4, 7, 11, 11][p] + w.alive.length - 1; let last = 0;
    for (let i = 0; i < n; i++) {
      const who = w.alive[i % w.alive.length]; const a = w.rand() * Math.PI * 2; const d = i < w.alive.length ? 0 : 50 + w.rand() * 170; last = i * 0.13;
      mk({ s: 0, x: who.x + Math.cos(a) * d, y: who.y + Math.sin(a) * d, r: [40, 46, 54, 54][p] * rage(e).area, late: last, fire(m) { w.emit('boom', { x: m.x, y: m.y, r: m.r }); strike(w, m); } });
    }
    return last * 0.5;
  },
  /** 부채꼴 숨결 */
  breath(w, e, to, mk) {
    const a = Math.atan2(to.y - e.y, to.x - e.x);
    mk({ s: 2, x: e.x, y: e.y, r: 270 * rage(e).area, a, w: 58, fire(m) { for (let k = 1; k <= 3; k++) for (let i = -1; i <= 1; i++) { const b = a + i * 0.38; w.emit('boom', { x: m.x + Math.cos(b) * k * m.r * 0.3, y: m.y + Math.sin(b) * k * m.r * 0.3, r: 26 + k * 12 }); } strike(w, m); } });
  },
};

/** 보스 한 장면. 기술 때문에 평소처럼 걷거나 쏘지 않으면 true */
export function bossTurn(w, e, target, dt) {
  if (e.run) {
    const { run } = e; const step = Math.min(run.left, 620 * dt); e.x += run.dx * step; e.y += run.dy * step; run.left -= step; e.face = run.dx >= 0 ? 1 : -1;
    for (const p of w.alive) if (!run.hit.has(p) && Math.hypot(p.x - e.x, p.y - e.y) < e.r * rage(e).area + R) { run.hit.add(p); w.as(p, () => w.hurt(pain(e, run.p, p), 'boss')); }
    if (run.left <= 0) { e.run = null; w.emit('wave', { x: e.x, y: e.y, r: e.r + 30, tone: 0 }); }
    return true;
  }
  if (e.leap) { const { x, y, m } = e.leap; const k = Math.max(0, (m.t / m.dur - 0.35) / 0.65); e.x = x + (m.x - x) * k; e.y = y + (m.y - y) * k; e.air = Math.sin(Math.min(1, k) * Math.PI); return true; }
  if (e.busy > 0) { e.busy -= dt; return true; }
  e.next = (e.next ?? e.def.every * 0.6) - dt;
  if (e.next > 0 || Math.hypot(target.x - e.x, target.y - e.y) > 460) return false;
  let i = Math.floor(w.rand() * e.def.moves.length); if (i === e.lastMove && e.def.moves.length > 1) i = (i + 1) % e.def.moves.length; // 같은 기술을 잇달아 쓰지 않는다
  e.lastMove = i; const [name, p] = e.def.moves[i]; const wind = BOSS_POWER[p].wind * rage(e).wind; e.face = target.x >= e.x ? 1 : -1;
  const mk = ({ late = 0, ...m }) => { const o = { a: 0, w: 0, t: 0, dur: wind + late, p, name: MOVES.indexOf(name), e, ...m }; w.marks.push(o); return o; };
  const more = CAST[name](w, e, target, mk, p) ?? 0;
  w.emit('warn', { x: e.x, y: e.y, p });
  e.busy = wind + (name === 'charge' ? 0 : more) + 0.35; e.next = e.def.every;
  return true;
}
/** 안내를 채우고, 다 찬 것을 내보낸다 */
export function runMarks(w, dt) {
  if (!w.marks.length) return;
  for (const m of w.marks) { if (m.e.dead) { m.done = true; continue; } m.t += dt; if (m.t >= m.dur) { m.done = true; m.fire(m); if (w.ended) break; } }
  w.marks = w.marks.filter((m) => !m.done);
}
