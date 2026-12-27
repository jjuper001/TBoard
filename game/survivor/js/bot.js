// 봇: 빈자리를 채우는 컴퓨터. 판을 여는 기기에서만 돈다. DOM·네트워크 없음. 세기는 data.js의 BOTS
// 사람과 같은 규칙으로 움직이고(걷는 속도·기술·고르기 모두 같음), 화면에 보이는 안내와 몬스터만 보고 피한다
import { inside } from './boss.js?v=2a985c5';
import { hold } from './wall.js?v=2a985c5';
import { BOTS, BOSS_CHARGE, WALK } from './data.js?v=2a985c5';
import { canUse, skillOf } from './skill.js?v=2a985c5';
import { footing } from './terrain.js?v=2a985c5';

const TAU = Math.PI * 2;
const DIRS = Array.from({ length: 16 }, (_, i) => ({ x: Math.cos((i / 16) * TAU), y: Math.sin((i / 16) * TAU) }));
const PLANS = [{ x: 0, y: 0, go: 0 }, ...[22, 50, 95, 150, 230].flatMap((go) => DIRS.map((d) => ({ ...d, go })))];

/** 이 길로 가면 보스 기술에 얼마나 맞는가. plan = { x, y 방향, go 거리 }, marks = 알아챈 안내 */
export function danger(marks, bosses, p, plan, v, wall = null) {
  const at = (t) => { const d = Math.min(plan.go, v * t); const o = { x: p.x + plan.x * d, y: p.y + plan.y * d }; if (wall?.on) hold(wall, o); return o; };
  let sum = 0;
  for (const m of marks) {
    const left = Math.max(0, m.dur - m.t); const cost = 4 ** m.p;
    if (inside(m, at(left))) sum += 10 * cost;
    else if (inside({ ...m, r: m.r + 7, w: m.s === 0 || m.s === 2 ? m.w : m.s === 3 ? m.w - 7 : m.w + 7 }, at(left))) sum += 2 * cost; // 아슬아슬한 자리
    if (m.s === 1 && m.run) for (const t of [0.2, 0.45, 0.7]) if (t * BOSS_CHARGE.speed < m.r + 100 && inside({ ...m, w: m.w + 6 }, at(left + t))) sum += 6 * cost;
  }
  for (const e of bosses) if (e.run) { const m = { s: 1, x: e.x, y: e.y, r: e.run.left, a: Math.atan2(e.run.dy, e.run.dx), w: (e.def?.core ?? e.r) * 1.25 + 8 }; for (const t of [0.05, 0.2, 0.4]) if (inside(m, at(t))) sum += 10 * 4 ** e.run.p; }
  return sum;
}
/** 보스 기술만 보고 가장 안전한 길 */
export function dodge(marks, bosses, p, v = WALK, wall = null) {
  let best = PLANS[0]; let low = Infinity;
  for (const plan of PLANS) { const c = danger(marks, bosses, p, plan, v, wall) + plan.go * 0.004; if (c < low) { low = c; best = plan; } }
  return { ...best, cost: low };
}

// ───── 생각하기 ─────
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** 지금 가고 싶은 곳 { x, y, pull 세기, stop 이만큼 가까우면 됨 } 또는 null */
function wish(w, p, level) {
  const hurt = p.hp / p.maxHp; const list = [];
  const want = (o, pull, stop = 0) => { if (o) list.push({ x: o.x, y: o.y, pull, stop }); };
  if (w.zone) { const d = near(p, w.zone); if (d > w.zone.r - 170) return { x: w.zone.x, y: w.zone.y, pull: 9, stop: Math.max(0, w.zone.r - 260) }; } // 겨루기: 구름보다 먼저
  const items = w.items.filter((it) => near(it, p) < 420).sort((a, b) => near(a, p) - near(b, p));
  if (hurt < 0.55) { want(items.find((it) => it.kind === 'apple' || it.kind === 'meat'), 5); if (w.props) { let spring = null; w.props.each(w.map, p.x - 260, p.y - 260, p.x + 260, p.y + 260, (o) => { if (o.kind === 'spring') spring ??= o; }); want(spring, 4, 20); } }
  if (!w.pvp) {
    const down = w.players.filter((o) => o.down && !o.gone && near(o, p) < 700).sort((a, b) => near(a, p) - near(b, p))[0]; if (down && hurt > 0.3) want(down, 7, 16);
    const lead = w.players.filter((o) => o.bot === null && !o.down && !o.gone).sort((a, b) => near(a, p) - near(b, p))[0]; if (lead && near(lead, p) > 260) want(lead, near(lead, p) > 480 ? 8 : 3.5, 150); // 사람 곁을 지킨다
    const m = w.mission; if (m && level < 2) { const left = m.points.filter((o) => !o.done).sort((a, b) => near(a, p) - near(b, p)); if (m.kind === 'hold') want(left[0], 4, m.r * 0.6); else if (left.length) want(left[m.kind === 'collect' ? p.index % left.length : 0], 3.5, m.kind === 'break' ? 70 : 8); }
  } else {
    const foe = w.alive.filter((o) => o !== p && w.sees(p, o)).sort((a, b) => near(a, p) - near(b, p))[0];
    if (foe) { const mine = p.hp * (4 + p.level); const his = foe.hp * (4 + foe.level); if (mine > his * 0.85) want(foe, 4, 80); else want({ x: p.x * 2 - foe.x, y: p.y * 2 - foe.y }, 5); }
  }
  want(items.find((it) => it.kind === 'chest'), 4); want(items[0], 2.4);
  let gem = null; let best = 0; for (const g of w.gems) { const d = near(g, p); if (d < 230 && !g.pull) { const s = (1 + g.v) / (40 + d); if (s > best) { best = s; gem = g; } } } want(gem, 1.8);
  return list.sort((a, b) => b.pull - a.pull)[0] ?? null;
}
/** 갈 길 하나 고르기: 보스 안내 > 몬스터·탄 > 벽 > 가고 싶은 곳 */
function steer(w, p, ai) {
  const v = WALK * p.stats.move * footing(w.map, p.x, p.y); const goal = wish(w, p, p.bot); const bosses = w.enemies.filter((e) => e.boss && !e.dead);
  const marks = w.marks.filter((m) => { const s = ai.seen.get(m); return s && !s.missed && w.t - s.at >= BOTS[p.bot].react; }); const look = marks.length || bosses.some((e) => e.run);
  const foes = []; for (const e of w.enemies) if (!e.dead && e.dmg > 0 && Math.abs(e.x - p.x) < 170 && Math.abs(e.y - p.y) < 170) foes.push(e); if (foes.length > 40) foes.length = 40;
  const shots = w.bullets.filter((b) => Math.abs(b.x - p.x) < 150 && Math.abs(b.y - p.y) < 150);
  let best = PLANS[0]; let low = Infinity;
  for (const plan of look ? PLANS : PLANS.slice(0, 1 + 16 * 3)) {
    let cost = look ? danger(marks, bosses, p, plan, v, w.wall) : 0;
    for (const t of [0.15, 0.45]) {
      const d = Math.min(plan.go, v * t); const x = p.x + plan.x * d; const y = p.y + plan.y * d;
      for (const e of foes) { const l = near(p, e) || 1; const step = Math.min(e.speed * t, l); const q = Math.hypot(e.x + ((p.x - e.x) / l) * step - x, e.y + ((p.y - e.y) / l) * step - y) - e.r - 9; cost += q < 4 ? 3 : q < 60 ? 0.5 * (1 - q / 60) : 0; }
      for (const b of shots) if (Math.hypot(b.x + b.vx * t - x, b.y + b.vy * t - y) < 17) cost += 2.5;
    }
    if (w.props && plan.go && w.props.blocks(w.map, p.x + plan.x * 26, p.y + plan.y * 26, 8)) cost += 2.5;
    if (goal) { const d = Math.min(plan.go, v * 0.5); const now = Math.max(0, near(p, goal) - goal.stop); const then = Math.max(0, Math.hypot(p.x + plan.x * d - goal.x, p.y + plan.y * d - goal.y) - goal.stop); cost += ((then - now) / 56) * goal.pull; }
    if (plan.x * ai.dir.x + plan.y * ai.dir.y > 0.9) cost -= 0.12; // 갈팡질팡하지 않게
    if (cost < low) { low = cost; best = plan; }
  }
  // 걸어서는 못 피하면 직업 기술로
  if (p.bot < 2 && canUse(p) && (low >= 10 || (p.hp < p.maxHp * 0.35 && foes.length > 7))) { const { kind } = skillOf(p.hero); const soon = marks.some((m) => inside(m, p) && m.dur - m.t < 0.3); if (kind === 'blink' || kind === 'jump' || soon || low < 10) w.useSkill(p, best.go ? best : p); }
  return best.go ? { x: best.x, y: best.y } : { x: 0, y: 0 };
}
/** 레벨 업에서 고르기 */
function pick(w, p) {
  const { wits } = BOTS[p.bot]; const value = (c) => {
    if (c.type === 'heal') return 0; let n = w.rand() * (1 - wits) * 6;
    if (c.type === 'weapon') n += (c.level > 1 ? 3 + c.level * 0.25 : p.weapons.length < 4 ? 2.6 : 1.4) + (c.bonus ? 0.8 : 0) + (c.mix?.length ? 1.2 : 0) + (c.pair?.have ? 0.6 : 0);
    else n += (c.pair?.have ? 2.8 : 0.8) + ({ might: 1, tome: 1, heart: 0.8, ring: 1.4, armor: 0.7, boots: 0.5 }[c.id] ?? 0) - (c.level > 1 && c.pair?.have ? 1.6 : 0);
    return n;
  };
  let at = 0; let top = -1; p.choices.forEach((c, i) => { const n = value(c); if (n > top) { top = n; at = i; } }); return at;
}

/** 봇 한 장면 (이 사람 차례에서 부른다) */
export function brain(w, p, dt) {
  if (p.down || p.gone) return;
  const ai = p.ai ??= { seen: new Map(), think: 0, dir: { x: 0, y: 0 }, wait: 0 }; const def = BOTS[p.bot];
  if (p.phase !== 'play') { if ((ai.wait += dt) > (p.phase === 'chest' ? 0.8 : 0.5 + p.index * 0.12)) { ai.wait = 0; if (p.phase === 'chest') w.closeChest(); else w.choose(pick(w, p)); } if (!w.pvp) return; } else ai.wait = 0;
  if (w.marks.length) { for (const m of w.marks) if (!ai.seen.has(m)) ai.seen.set(m, { at: w.t, missed: w.rand() > def.see }); } else if (ai.seen.size) ai.seen.clear();
  if ((ai.think -= dt) <= 0) { ai.think = def.think * (0.8 + w.rand() * 0.4); ai.dir = steer(w, p, ai); }
  if (!p.act) w.movePlayer(ai.dir, dt);
}
