// 저절로 하는 조종: 처음 화면의 인트로와 시험에서 쓴다. DOM 없음
import { FIELD, DODGE, ME, SPOUT, EVADE } from './data.js?v=c8ab79b4';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)); const WAYS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
/** p = 누구의 비행기를 (여럿이면 저마다) */
export function drive(s, p = s.p) {
  if (s.three || s.k3 > 0.5) return dodge(s, p);
  // 갈 수 있는 아홉 쪽마다 0.7초 뒤까지 총알이 얼마나 가까워지는지 보고 고른다
  const prey = s.boss?.open().sort((a, b) => a.v - b.v)[0] ?? s.foes.filter((f) => f.v > p.v + 20 && f.v < s.H && !(f.delay > 0)).sort((a, b) => a.v - b.v)[0]; const lost = s.players.find((q) => q.chute?.t > 0)?.chute; const item = lost ?? s.items[0]; const goal = [item ? item.u : clamp(prey?.u ?? 0, -80, 80), item ? Math.min(item.v, s.H * 0.2) : -s.H * (s.demo ? 0.12 : 0.55)]; let best = null; let low = 1e9;
  const near = s.bullets.filter((b) => Math.hypot(b.u - p.u, b.v - p.v) < 95); const jets = s.spouts.map((o) => ({ u: o.u, v: o.v, in: SPOUT.warn - o.t })); const body = [...s.foes.filter((f) => f.path !== 'ground' && !(f.delay > 0)), ];
  for (const [x, y] of WAYS) { let bad = 0; for (const t of [0.08, 0.18, 0.3, 0.45, 0.62]) { const u = clamp(p.u + x * ME.speed * t, -FIELD.w + 7, FIELD.w - 7); const v = clamp(p.v + y * ME.speed * t, -s.H + 16, s.H - 22); for (const b of near) { const d = Math.hypot(b.u + b.du * t - u, b.v + b.dv * t - v); if (d < 12) bad += (12 - d) * (1 - t) * 6; } for (const f of body) { const d = Math.hypot(f.u - u, f.v - 60 * t * (f.path ? 1 : 0.6) - v); if (d < 24) bad += (24 - d) * 3; } } for (const o of jets) if (o.in < 0.75) { const d = Math.hypot(clamp(p.u + x * 40, -FIELD.w + 7, FIELD.w - 7) - o.u, p.v + y * 40 - o.v); if (d < 24) bad += (24 - d) * 4; } const u = p.u + x * 30; const v = p.v + y * 30; const c = bad * 10 + Math.abs(u - goal[0]) * 0.9 + Math.abs(v - goal[1]) * 0.6; if (c < low) { low = c; best = [x, y]; } }
  if (best[0] === 0 && best[1] === 0) best = [clamp((goal[0] - p.u) / 12, -1, 1) * 0.5, 0]; return { x: best[0], y: best[1], bomb: near.filter((b) => Math.hypot(b.u - p.u, b.v - p.v) < 22).length > 4 || (p.bombs > 2 && !!s.boss?.entered && s.boss.stun <= 0), evade: chased(s, p) || (!s.glints.length && s.lockIn > s.rest(p) && !s.missiles.length && near.some((b) => Math.hypot(b.u - p.u, b.v - p.v) < 9)) };
}
/** 유도 미사일이 가까이 왔나 */
const chased = (s, p) => s.missiles.some((m) => m.who === p.i && !m.lost && Math.hypot(m.u - p.u, m.v - p.v) < EVADE.near * 0.8);
function dodge(s, p) {
  const wall = s.threats.filter((m) => m.kind === 'wall').sort((a, b) => a.d - b.d)[0]; if (wall) return { x: clamp((wall.x - p.x) / 6, -1, 1), y: clamp((wall.y - p.y) / 6, -1, 1) }; const port = s.round?.how === 'strafe' && s.k3 === 1 ? s.ports().filter((q) => !q.p.dead).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0] : null; let best = [0, 0]; let low = 1e9;
  for (const [x, y] of WAYS) { let c = 0; for (const m of s.threats) { const t = Math.max(0.05, m.all - m.t); const go = Math.min(t, 0.5) * ME.speed * 0.85; const d = Math.hypot(clamp(p.x + x * go, -DODGE.w, DODGE.w) - m.x, clamp(p.y + y * go, -DODGE.h, DODGE.h) - m.y); if (d < 23) c += (23 - d) * (2.2 - t); } c += port ? Math.hypot(p.x + x * 5 - port.x, p.y + y * 5 - port.y) * 0.5 : Math.hypot(p.x + x * 20, p.y + y * 20) * 0.05; if (c < low) { low = c; best = [x, y]; } } return { x: best[0], y: best[1] };
}
