// 특별 스테이지: 혼자 하기·함께 버티기에서 깨면 다음 지역으로 넘어간다. 숫자는 data.js의 MISSIONS·TOUR. DOM·네트워크 없음
// w.mission = { kind, need, got, left, r, points: [{ x, y, done }] } 또는 null. 판을 여는 기기에서만 돌고 상태로 함께 보낸다 (codec.js)
import { MISSIONS, TOUR, party } from './data.js?v=1880db7a';

export const KINDS = Object.keys(MISSIONS);
const TAU = Math.PI * 2;

function start(w) {
  if (!w.missionBag?.length) w.missionBag = KINDS.slice(); // 네 가지가 고루 나오게
  const kind = w.missionBag.splice(Math.floor(w.rand() * w.missionBag.length), 1)[0]; const def = MISSIONS[kind];
  const list = w.alive; const near = (lo, hi, turn = w.rand()) => { const p = list[Math.floor(w.rand() * list.length)]; const a = turn * TAU; const d = lo + w.rand() * (hi - lo); return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, done: false }; };
  const m = { kind, need: def.need, got: 0, left: def.sec, r: 0, points: [] }; const turn = w.rand();
  if (kind === 'hunt') { m.need = Math.round((def.need + w.stage * def.more) * party(w.size).crowd); m.base = w.kills; }
  else if (kind === 'hold') { m.r = def.r; m.points.push(near(170, 260)); }
  else for (let i = 0; i < def.need; i++) m.points.push(near(...def.away, turn + (i + w.rand() * 0.5) / def.need));
  if (kind === 'break') m.crystals = m.points.map((at) => w.addEnemy('crystal', at, { fixed: true, scale: 1.5, r: 20 }));
  w.mission = m; w.emit('mission', { kind, need: m.need });
}

function clear(w) {
  w.stage++; w.map = w.order[w.stage]; w.mission = null; w.missionAt = Math.max(w.t + TOUR.rest, TOUR.first + TOUR.every * w.stage);
  for (const e of w.enemies) if (!e.boss && !e.elite) e.dead = true; // 새 지역에서 잠깐 숨을 돌린다
  w.bullets = [];
  for (const g of w.gems) if (!g.pull) { g.to = w.closest(g.x, g.y); if (g.to) g.pull = 260; }
  for (const p of w.alive) w.as(p, () => w.heal(p.maxHp * TOUR.heal));
  const p = w.alive[0] ?? w.p; w.items.push({ id: w.nextId++, kind: 'chest', x: p.x + 46, y: p.y, boss: false });
  w.emit('clear', { map: w.map });
}

function fail(w) { for (const e of w.mission.crystals ?? []) e.dead = true; w.mission = null; w.missionAt = w.t + TOUR.retry; w.emit('fail', {}); }

export function runMission(w, dt) {
  const fight = w.enemies.some((e) => e.boss && !e.dead);
  if (w.ready) { // 깼지만 보스가 남아 있었다: 잡고 나서 조금 뒤에 넘어간다
    if (w.ended || !w.alive.length) return;
    if (fight) w.ready = TOUR.after; else if ((w.ready -= dt) <= 0) { w.ready = 0; clear(w); }
    return;
  }
  if (!w.order || w.stage >= w.order.length - 1 || w.ended || !w.alive.length) return;
  const m = w.mission; if (!m) { if (fight) w.missionAt = Math.max(w.missionAt, w.t + TOUR.after); else if (w.t >= w.missionAt) start(w); return; }
  m.left -= dt;
  if (m.kind === 'hunt') m.got = Math.min(m.need, w.kills - m.base);
  else if (m.kind === 'hold') { const n = w.alive.filter((p) => Math.hypot(p.x - m.points[0].x, p.y - m.points[0].y) < m.r).length; if (n) m.got = Math.min(m.need, m.got + dt * (1 + (n - 1) * 0.4)); }
  else {
    m.points.forEach((o, i) => { if (!o.done && (m.crystals ? m.crystals[i].dead : w.alive.some((p) => Math.hypot(p.x - o.x, p.y - o.y) < 34))) { o.done = true; w.emit('star', { x: o.x, y: o.y }); } });
    m.got = m.points.filter((o) => o.done).length;
  }
  if (m.got >= m.need && fight) { w.mission = null; w.ready = TOUR.after; w.emit('ready', {}); } else if (m.got >= m.need) clear(w); else if (m.left <= 0) fail(w);
}
