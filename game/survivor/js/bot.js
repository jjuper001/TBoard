// 봇: 빈자리를 채우는 컴퓨터. 판을 여는 기기에서만 돈다. DOM·네트워크 없음. 세기는 data.js의 BOTS
// 사람과 같은 규칙으로 움직이고(걷는 속도·기술·고르기 모두 같음), 화면에 보이는 안내와 몬스터만 보고 피한다
import { inside } from './boss.js?v=b6a97c13';
import { hold } from './wall.js?v=b6a97c13';
import { BOTS, BOSS_CHARGE, WALK } from './data.js?v=b6a97c13';
import { canUse, skillOf } from './skill.js?v=b6a97c13';
import { footing } from './terrain.js?v=b6a97c13';
import { detour } from './path.js?v=b6a97c13';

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
/** 사람 p에게서 몇 화면 떨어져 있는가 (가로·세로 가운데 큰 쪽) */
export const screens = (p, o) => Math.max(Math.abs(p.x - o.x) / o.view.w, Math.abs(p.y - o.y) / o.view.h);
/** 가까운 사람 (쓰러진 사람도). 봇끼리만이면 없음 */
const leader = (w, p) => w.players.filter((o) => o.bot === null && !o.gone && o !== p).sort((a, b) => a.down - b.down || near(a, p) - near(b, p))[0] ?? null;

/** 함께 버티기: 상은 사람 곁에서 보석을 챙기고 바로 살리러 오고, 하는 멀리 돌아다니며 도움 아이템부터 먹는다 (숫자는 BOTS) */
function follow(w, p, ai) {
  const def = BOTS[p.bot]; const list = []; const want = (o, pull, stop = 0) => { if (o) list.push({ x: o.x, y: o.y, pull, stop, who: o.hero ? o : null }); };
  const lead = leader(w, p); const away = lead ? screens(p, lead) : 0; ai.hurry = lead && away > def.near * 1.6;
  // 쓰러진 친구: 사람 먼저. 누구나 살리러 오지만 늦게 알아챈다
  for (const o of w.players) if (!o.down || o.gone) ai.fallen.delete(o.index); else if (!ai.fallen.has(o.index)) ai.fallen.set(o.index, w.t);
  const down = w.players.filter((o) => o.down && !o.gone && w.t - ai.fallen.get(o.index) >= def.help[0]).sort((a, b) => (a.bot !== null) - (b.bot !== null) || near(a, p) - near(b, p))[0];
  if (down) { ai.hurry = true; return { x: down.x, y: down.y, pull: def.help[1], stop: 26, who: down }; }
  if (lead && away > def.far) { ai.roam = null; return { x: lead.x, y: lead.y, pull: 11, stop: 60, who: lead }; }
  const reach = (o) => !lead || screens(o, lead) < def.far * 0.85; // 사람에게서 너무 먼 것은 포기
  if (p.hp < p.maxHp * def.eat) { want(w.items.filter((it) => (it.kind === 'apple' || it.kind === 'meat') && near(it, p) < 420 && reach(it)).sort((a, b) => near(a, p) - near(b, p))[0], 5); let spring = null; w.props?.each(w.map, p.x - 260, p.y - 260, p.x + 260, p.y + 260, (o) => { if (o.kind === 'spring') spring ??= o; }); if (p.hp < p.maxHp * 0.55) want(spring, 4, 20); }
  if (lead && away > def.near) want(lead, 3 + (away - def.near) * 6, 90);
  const m = w.mission; if (m && p.bot < 2) { const left = m.points.filter((o) => !o.done).sort((a, b) => near(a, p) - near(b, p)); if (m.kind === 'hold') want(left[0], 4, m.r * 0.6); else if (left.length) want(left[m.kind === 'collect' ? p.index % left.length : 0], 3.5, m.kind === 'break' ? 70 : 8); }
  const close = w.items.filter((it) => near(it, p) < (def.item > 3 ? 900 : 420) && reach(it)).sort((a, b) => near(a, p) - near(b, p));
  want(close.find((it) => it.kind === 'chest'), 4); if (def.item) want(close.find((it) => it.kind !== 'chest' && (def.item > 3 || near(it, p) < 130)), def.item); // 상자는 모두에게 좋은 것
  const [far, pull] = def.gem; let gem = null; let best = 0; for (const g of w.gems) { const d = near(g, p); if (d < far && !g.pull && reach(g)) { const n = (1 + g.v) / (40 + d); if (n > best) { best = n; gem = g; } } } want(gem, pull);
  if (def.roam && lead) { // 딴 길로 새기: 멀리 갔다가 잠깐 쉬고 또 간다. 가는 동안에는 도움 아이템 말고는 돌아보지 않는다
    if (!ai.roam || w.t > ai.roam.until) { const a = w.rand() * TAU; const d = def.roam * (0.55 + w.rand() * 0.45); ai.roam = { x: lead.x + Math.cos(a) * d * lead.view.w, y: lead.y + Math.sin(a) * d * lead.view.h, until: w.t + 9 + w.rand() * 5, done: false }; }
    if (near(p, ai.roam) < 50) ai.roam.done = true; if (!ai.roam.done) want(ai.roam, p.bot === 2 ? 4.5 : 1.6);
  }
  return list.sort((a, b) => b.pull - a.pull)[0] ?? null;
}

/** 지금 가고 싶은 곳 { x, y, pull 세기, stop 이만큼 가까우면 됨 } 또는 null */
function wish(w, p, ai) {
  if (!w.pvp) return follow(w, p, ai);
  const hurt = p.hp / p.maxHp; const list = [];
  const want = (o, pull, stop = 0) => { if (o) list.push({ x: o.x, y: o.y, pull, stop }); };
  if (w.zone) { const d = near(p, w.zone); if (d > w.zone.r - 170) return { x: w.zone.x, y: w.zone.y, pull: 9, stop: Math.max(0, w.zone.r - 260) }; } // 겨루기: 구름보다 먼저
  const items = w.items.filter((it) => near(it, p) < 420).sort((a, b) => near(a, p) - near(b, p));
  if (hurt < 0.55) { want(items.find((it) => it.kind === 'apple' || it.kind === 'meat'), 5); if (w.props) { let spring = null; w.props.each(w.map, p.x - 260, p.y - 260, p.x + 260, p.y + 260, (o) => { if (o.kind === 'spring') spring ??= o; }); want(spring, 4, 20); } }
  const foe = w.alive.filter((o) => o !== p && w.sees(p, o)).sort((a, b) => near(a, p) - near(b, p))[0];
  if (foe) { const mine = p.hp * (4 + p.level); const his = foe.hp * (4 + foe.level); if (mine > his * 0.85) want(foe, 4, 80); else want({ x: p.x * 2 - foe.x, y: p.y * 2 - foe.y }, 5); }
  want(items.find((it) => it.kind === 'chest'), 4); want(items[0], 2.4);
  let gem = null; let best = 0; for (const g of w.gems) { const d = near(g, p); if (d < 230 && !g.pull) { const s = (1 + g.v) / (40 + d); if (s > best) { best = s; gem = g; } } } want(gem, 1.8);
  return list.sort((a, b) => b.pull - a.pull)[0] ?? null;
}
/** 사람에게 가는 길이 벽에 막혔으면 돌아가는 쪽을 먼저 노린다 */
function around(w, p, ai, goal) {
  if (!goal?.who || !w.props || w.pvp) return goal;
  const still = ai.feet && Math.hypot(ai.feet.x - p.x, ai.feet.y - p.y) < 1.5; const feet = Object.assign(ai.feet ??= { id: p.index }, { x: p.x, y: p.y }); let way = detour(w, feet, goal.who, BOTS[p.bot].think);
  if (!way && feet.stuck) { const d = near(goal, p) || 1; way = { x: (goal.x - p.x) / d, y: (goal.y - p.y) / d }; } // 너무 멀어 길을 못 구했다
  if (way && still && w.t > (ai.slip?.until ?? 0)) ai.slip = { until: w.t + 0.7, turn: ai.slip?.turn === 1 ? -1 : 1 }; // 벽에 붙어 제자리면 번갈아 옆으로 비켜 본다
  if (way && w.t < (ai.slip?.until ?? 0)) way = { x: -way.y * ai.slip.turn, y: way.x * ai.slip.turn };
  return way ? { ...goal, x: p.x + way.x * 60, y: p.y + way.y * 60, stop: 0, pull: Math.max(goal.pull, 5), way } : goal;
}
/** 갈 길 하나 고르기: 보스 안내 > 몬스터·탄 > 벽 > 가고 싶은 곳 */
function steer(w, p, ai) {
  const v = WALK * p.stats.move * footing(w.map, p.x, p.y); const goal = around(w, p, ai, wish(w, p, ai)); const shy = !w.pvp && !BOTS[p.bot].item && p.hp > p.maxHp * BOTS[p.bot].eat ? w.items.filter((it) => it.kind !== 'chest' && near(it, p) < 130) : []; const bosses = w.enemies.filter((e) => e.boss && !e.dead);
  const marks = w.marks.filter((m) => { const s = ai.seen.get(m); return s && !s.missed && w.t - s.at >= BOTS[p.bot].react; }); const look = marks.length || bosses.some((e) => e.run);
  const foes = []; for (const e of w.enemies) if (!e.dead && e.dmg > 0 && Math.abs(e.x - p.x) < 170 && Math.abs(e.y - p.y) < 170) foes.push(e); if (foes.length > 40) foes.length = 40;
  const shots = w.bullets.filter((b) => Math.abs(b.x - p.x) < 150 && Math.abs(b.y - p.y) < 150);
  let best = PLANS[0]; let low = Infinity;
  for (const plan of look ? PLANS : PLANS.slice(0, 1 + 16 * 3)) {
    let cost = look ? danger(marks, bosses, p, plan, v, w.wall) : 0;
    for (const t of [0.15, 0.45]) {
      const d = Math.min(plan.go, v * t); const x = p.x + plan.x * d; const y = p.y + plan.y * d;
      for (const e of foes) { const l = near(p, e) || 1; const step = Math.min(e.speed * t, l); const q = Math.hypot(e.x + ((p.x - e.x) / l) * step - x, e.y + ((p.y - e.y) / l) * step - y) - e.r - 9; cost += q < 4 ? 3 : q < 60 ? 0.5 * (1 - q / 60) : 0; }
      for (const it of shy) if (Math.hypot(it.x - x, it.y - y) < 44) cost += 0.8; // 도움 아이템은 사람이 먹게 비켜 간다
      for (const b of shots) if (Math.hypot(b.x + b.vx * t - x, b.y + b.vy * t - y) < 17) cost += 2.5;
    }
    if (goal?.way) { if (plan.go && plan.x * goal.way.x + plan.y * goal.way.y < 0.9) cost += 1.5; } else if (w.props && plan.go && w.props.blocks(w.map, p.x + plan.x * 26, p.y + plan.y * 26, 8)) cost += 2.5;
    if (goal) { const d = Math.min(plan.go, v * 0.5); const now = Math.max(0, near(p, goal) - goal.stop); const then = Math.max(0, Math.hypot(p.x + plan.x * d - goal.x, p.y + plan.y * d - goal.y) - goal.stop); cost += ((then - now) / 56) * goal.pull; }
    if (plan.x * ai.dir.x + plan.y * ai.dir.y > 0.9) cost -= 0.12; // 갈팡질팡하지 않게
    if (cost < low) { low = cost; best = plan; }
  }
  // 걸어서는 못 피하면 직업 기술로
  if (p.bot < 2 && canUse(p) && (low >= 10 || (p.hp < p.maxHp * 0.35 && foes.length > 7))) { const { kind } = skillOf(p.hero); const soon = marks.some((m) => inside(m, p) && m.dur - m.t < 0.3); if (kind === 'blink' || kind === 'jump' || soon || low < 10) w.useSkill(p, best.go ? best : p); }
  // 멀어졌거나 살리러 갈 때는 직업 기술로도 따라붙는다
  if (!w.pvp && p.bot < 2 && ai.hurry && goal && low < 8 && near(p, goal) > 330 && canUse(p)) w.useSkill(p, { dx: goal.x - p.x, dy: goal.y - p.y });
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
  const ai = p.ai ??= { seen: new Map(), think: 0, dir: { x: 0, y: 0 }, wait: 0, fallen: new Map(), roam: null, hurry: false }; const def = BOTS[p.bot];
  if (p.phase !== 'play') { if ((ai.wait += dt) > (p.phase === 'chest' ? 0.8 : 0.5 + p.index * 0.12)) { ai.wait = 0; if (p.phase === 'chest') w.closeChest(); else w.choose(pick(w, p)); } if (!w.pvp) return; } else ai.wait = 0;
  if (w.marks.length) { for (const m of w.marks) if (!ai.seen.has(m)) ai.seen.set(m, { at: w.t, missed: w.rand() > def.see }); } else if (ai.seen.size) ai.seen.clear();
  if ((ai.think -= dt) <= 0) { ai.think = def.think * (0.8 + w.rand() * 0.4); ai.dir = steer(w, p, ai); }
  if (!p.act) w.movePlayer(ai.dir, dt * (!w.pvp && ai.hurry ? def.hurry : 1));
}
