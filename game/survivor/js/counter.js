// 반격 (사용자 요청 2026-12-28): 보스의 공격이 닿기 직전에 더블 클릭 기술을 쓰면 횟수가 줄지 않고 막아 내며 되받아친다. DOM·네트워크 없음
// world.countering이 켜진 게임에서만 (지금은 판타지 서바이벌 3D). 겨루기에는 보스가 없어 일어나지 않는다
import { MOVES, inside } from './boss.js?v=b6a97c13';
import { BOSS_CHARGE, HEROES } from './data.js?v=b6a97c13';

/** window = 닿기 전 이만큼(초)부터 · run = 돌진은 달려오는 동안도 · guard = 막아 내는 동안 · stun = 보스가 비틀거리는 초 · share = 보스 최대 체력의 몫 · slack = 기기 사이의 늦음 */
export const COUNTER = { window: 0.45, run: 0.8, guard: 0.9, stun: 1.4, share: 0.04, dmg: 100, r: 120, slack: 0.35 };
const RUNS = new Set(['charge', 'rush'].map((n) => MOVES.indexOf(n)));

/** 지금 이 사람에게 곧 닿을 보스의 공격이 있나 */
export function threat(w, p, slack = 0) {
  for (const m of w.marks ?? []) if (m.dur - m.t <= (RUNS.has(m.name) ? COUNTER.run : COUNTER.window) + slack && inside(m, p)) return true;
  for (const e of w.enemies) if (e.run) { const dx = p.x - e.x; const dy = p.y - e.y; const u = dx * e.run.dx + dy * e.run.dy; if (u > -e.r && u < Math.min(e.run.left, BOSS_CHARGE.speed * COUNTER.run) + e.r && Math.abs(dy * e.run.dx - dx * e.run.dy) < e.r + 14) return true; }
  return false;
}
export const bossOf = (w) => w.enemies.find((e) => e.boss && !e.dead) ?? null;
/** 보여 줄 일. 보스 쪽을 향한다 */
export function counterEvent(w, p) { const e = bossOf(w); const dx = e ? e.x - p.x : p.dx; const dy = e ? e.y - p.y : p.dy; const l = Math.hypot(dx, dy) || 1; return { type: 'counter', keep: true, pl: p.index, x: p.x, y: p.y, dx: dx / l, dy: dy / l, cls: HEROES[p.hero].cls }; }
/** 막아 내고 되받아친다. 보스는 하던 기술을 멈추고 비틀거린다 (장벽에 가둔 동안은 멈추지 않는다: 장벽이 남지 않게) */
export function counter(w, p) {
  p.guard = Math.max(p.guard ?? 0, COUNTER.guard); const { type, ...ev } = counterEvent(w, p); w.emit(type, ev); const e = bossOf(w);
  w.as(p, () => {
    const src = { id: 'skill', owner: p, dealt: 0 }; const dmg = COUNTER.dmg * (1 + 0.12 * (w.level - 1)) * w.stats.might; w.near(p.x, p.y, COUNTER.r, (o) => { if (o !== e) w.hit(o, dmg, src, { knock: 220, fx: o.x - p.x, fy: o.y - p.y }); });
    if (!e) return; if (w.wall?.e !== e) { if (e.leap) { e.leap = null; e.air = 0; } e.run = null; e.again = null; e.plan = []; w.marks = w.marks.filter((m) => m.e !== e); e.busy = COUNTER.stun; } w.hit(e, Math.max(dmg, e.maxHp * COUNTER.share), src, {});
  });
}
