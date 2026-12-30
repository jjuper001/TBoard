// 이어지는 이펙트: 독·불·방패·날아가는 마법·보스의 둘레와 기술 준비·특별 스테이지·횃불·돌아다니는 동물. 한 번 나오는 것(fx.js의 Effects)과 함께 먼 것부터 늘어놓는다. DOM·WebGL 없음
// 하나 = 숫자 16개: 자리 3 · 몇째 장 · 그림 자리 4 · 너비·높이·진하기·0 · 뻗은 쪽 3 · 그것을 쓰는가
import { grow } from '../../survivor/js/codec.js?v=c8ab79b4';
import { BOSS_WALL } from '../../survivor/js/data.js?v=c8ab79b4';
import { MOVES } from '../../survivor/js/boss.js?v=c8ab79b4';
import { weakShot, weakZone, weakFx } from '../../survivor/js/crowd.js?v=c8ab79b4';
import { cut, middle, looping, sheetOf, styleOf, STYLE } from './fx.js?v=c8ab79b4';
import { height } from './camera.js?v=c8ab79b4';

const TAU = Math.PI * 2; const FALL = new Set(['missile', 'chase', 'cage']);
/** 날아가는 마법 → [pixelfx 그림, 크기, 카메라를 보고 서는가]. 무기는 arms.js */
export const FLYING = { s_flame: ['fireball', 0.6], s_flame2: ['fireball', 0.8], s_ice: ['lance', 0.5], s_dart: ['dart', 0.75], s_poison: ['venom', 0.6], s_spirit: ['soul', 0.5, true], s_spirit2: ['ghost', 0.8, true] };
const UPRIGHT = new Set(['xp', 'crystal', 'charge', 'void', 'soul', 'ball', 'leaf', 'disc']);
const LIFE = { butterfly: [22, 0.34], bird: [58, 0.6], frog: [0, 0.6], ghost: [6, 0.7], snake: [0, 0.6], wisp: [8, 0.6], camp: [0, 0.6], brazier: [0, 0.7] };

/** r = Renderer3D (camera·effects·art·time·solid·trails), seen = 보이는 사람들 */
export function collect(r, world, plan, seen, dt) {
  const { effects, camera: cam, time, art } = r; const top = cam.view === 'top'; const first = cam.view === 'first'; const { me: p } = world; const list = []; const busy = art.busy; effects.busy = busy; effects.step(dt); const front = cam.view === 'back' ? (cam.project(p.x, p.y, 16)?.w ?? 0) + 24 : 0;
  const put = (name, k, x, y, up, scale, { flip = false, alpha = 1, axis, long, mine = false, off = 0 } = {}) => { // mine = 나를 감싸는 것이라 옅게 하지 않는다. off = 바닥 언덕 대신 더할 높이
    if (Math.abs(x - p.x) > 760 || Math.abs(y - p.y) > 760) return; const w = top ? 1 : cam.project(x, y, up + 10)?.w ?? 0; if (w <= 0) return; let see = alpha; if (!top) see *= Math.min(1, Math.max(0, (w - 40) / 90)) * (w < front && Math.abs((x - p.x) * cam.right[0] + (y - p.y) * cam.right[2]) < 90 && !mine ? 0.38 : 1); if (see < 0.03) return;
    const [cx, cy] = middle(name); const [rx, ry, rw, rh] = cut(name, k); const s = flip ? -1 : 1; const h = height(x, y) + up + off; const page = sheetOf(name);
    if (axis) { const l = long ?? scale; list.push({ w, d: [x + axis[0] * cx * l, h + axis[1] * cx * l, y + axis[2] * cx * l, page, rx, ry, rw, rh, rw * l, rh * scale, see, 0, ...axis, 1] }); return; }
    const at = [0, 1, 2].map((i) => [x, h, y][i] + cam.right[i] * cx * s * scale + cam.upv[i] * cy * scale); list.push({ w, d: [...at, page, rx, ry, rw, rh, rw * scale * s, rh * scale, see, 0, 0, 0, 0, 0] });
  };
  for (const o of effects.list) { if (o.age < 0) continue; const who = o.follow === undefined ? null : world.players[o.follow]; if (who && !seen.includes(who)) continue; const k = o.age / o.life; if (o.follow === p.index && first && !['spin', 'firework', 'confetti'].includes(o.name)) continue; put(o.name, looping(o.name) ? o.age : k, who?.x ?? o.x, who?.y ?? o.y, o.up, o.scale, { flip: o.flip, alpha: o.alpha * Math.min(1, (1 - k) * 4) * (looping(o.name) ? Math.min(1, o.age * 8) : 1) * (plan.see ?? 1), axis: o.axis, mine: o.follow === p.index || ['slash', 'cleave', 'cast'].includes(o.name) }); }
  const near = (l, x, y, far, most) => l.map((o) => ({ o, d: Math.hypot(x(o) - p.x, y(o) - p.y) })).filter((o) => o.d < far).sort((a, b) => a.d - b.d).slice(0, most);

  // ── 풍경: 횃불과 촛불, 돌아다니는 것, 물과 늪 ──
  for (const { o: [x, y, up, size, n], d } of near(r.solid.fires, (o) => o[0], (o) => o[1], 620, busy ? 8 : 26)) put('flame', time + n * 0.37 + x, x, y, up, size, { alpha: Math.min(1, (620 - d) / 160) });
  for (const { o: [name, x, y, n], d } of near(r.solid.life, (o) => o[1], (o) => o[2], 660, busy ? 4 : 12)) { const [up, size] = LIFE[name]; const roam = name === 'butterfly' || name === 'bird' || name === 'ghost' || name === 'wisp'; const a = time * (name === 'bird' ? 0.55 : 0.32) + n; const far = name === 'bird' ? 90 : 34; const gx = roam ? Math.cos(a) * far : 0; const gy = roam ? Math.sin(a * 1.3) * far : 0; put(name, time + n * 0.21, x + gx, y + gy, up + (roam ? Math.sin(time * 1.7 + n) * 5 : 0), size, { flip: roam && -Math.sin(a) * cam.right[0] + Math.cos(a * 1.3) * cam.right[2] < 0, alpha: Math.min(1, (660 - d) / 180) }); }
  if (!busy) for (const { o: [x, y, size, map, q], d } of near(r.solid.pools, (o) => o[0], (o) => o[1], 560, 5)) { const alpha = Math.min(1, (560 - d) / 200); if (map === 'lake') { put('ripple', time + q, x + Math.cos(q) * size * 0.4, y + Math.sin(q) * size * 0.4, 1, 0.7, { alpha: alpha * 0.55 }); if (size > 170) put('whirl', time * 0.7 + q, x, y, 2, 0.8, { alpha: alpha * 0.5 }); } else if (map === 'dungeon') put('gas', time + q, x, y, 2, size / 110, { alpha: alpha * 0.55 }); else if (map === 'desert') put('tornado', time * 1.4 + q, x + Math.cos(time * 0.3 + q) * size * 0.4, y + Math.sin(time * 0.37 + q) * size * 0.4, 0, 0.42, { alpha: alpha * 0.35 }); else if (map === 'snow') put('crystal', time + q, x, y, 2, 0.55, { alpha: alpha * 0.8 }); }
  for (const o of r.solid.art) if (o.kind === 'spring' && Math.hypot(o.x - p.x, o.y - p.y) < 420) { put('ripple', time + o.id, o.x, o.y, 1, 0.55, { alpha: 0.6 }); put('heart', time + o.id, o.x, o.y, 42, 0.62); }

  // ── 내 편의 기술 ──
  for (const f of art.fx) if (f.type === 'beam' && !(plan.load && !plan.dim && weakFx(plan, f))) { const a = [Math.cos(f.a), 0, Math.sin(f.a)]; put('beam', time, f.x - a[0] * f.len * 0.5, f.y - a[2] * f.len * 0.5, 15, Math.max(0.35, f.wide / 26), { axis: a, long: f.len / 205, alpha: Math.min(1, (1 - f.age / f.life) * 2) }); }
  const zones = near(world.zones.filter((z) => !(plan.load && weakZone(plan, z) && !plan.dim)), (z) => z.x, (z) => z.y, 700, busy ? 10 : 22); for (const { o: z } of zones) { const alpha = Math.min(1, z.life * 2.5); if (z.look === 1) for (const i of z.r > 26 && !busy ? [0, 1] : [0]) put('flame', time + z.id * 0.37 + i, z.x + (i ? z.r * 0.45 : -z.r * 0.2), z.y + (i ? -z.r * 0.3 : z.r * 0.2), 0, Math.max(0.5, z.r / 38), { alpha }); else put('puddle', time + z.id * 0.31, z.x, z.y, 1, (z.r * 2) / 92, { alpha: alpha * 0.9 }); }
  for (const o of seen) {
    if (o.down) { put('blessing', time + o.index, o.x, o.y, 0, 0.6, { alpha: 0.5 + (o.revive > 0 ? 0.4 : 0), mine: true }); continue; } if (o === p && first) continue;
    { const q = r.parry.get(o.index); if (q?.cls === 'mage') { const a = Math.min(1, q.t / 0.08) * Math.min(1, (0.7 - q.t) / 0.2); put('rune', time, o.x, o.y, 1, 1.1, { alpha: a, mine: true }); put('shield', time * 2, o.x, o.y, -5, 0.95, { alpha: a, mine: true }); } } // 마법사의 반격 장벽
    if (o.aura) { put('shield', time, o.x, o.y, -4, 0.95 + (o.aura.evolved ? 0.2 : 0), { alpha: 0.45 }); if (o.aura.evolved) put('halo', time, o.x, o.y, 6, 0.9, { mine: true }); }
    if (o.guard > 0) { put('sun', time, o.x, o.y, 18, 0.9, { alpha: 0.5 }); put('halo', time, o.x, o.y, 6, 1, { mine: true }); } if (o.choosing) put('rune', time, o.x, o.y, 0, 0.5, { alpha: 0.6 });
  }
  for (const b of world.shots) {
    const weak = plan.load && weakShot(plan, b); if (weak && !plan.dim) continue; const alpha = weak ? plan.dim : 1; if (b.sprite.startsWith('mine')) { put('rune', time + b.id, b.x, b.y, 0, 0.34 * b.scale, { alpha: alpha * 0.9 }); continue; } const kind = FLYING[b.sprite]; if (!kind) continue; const [name, size, stand] = kind; if (stand) { put(name, time + b.id, b.x, b.y, 8, size * b.scale * grow(b), { alpha }); continue; }
    const last = r.trails.get(b.id); const v = Math.hypot(b.vx ?? 0, b.vy ?? 0); const a = v > 1 ? [b.vx / v, 0, b.vy / v] : last && (b.x !== last.x || b.y !== last.y) ? ((d) => [(b.x - last.x) / d, 0, (b.y - last.y) / d])(Math.hypot(b.x - last.x, b.y - last.y)) : last?.a ?? [1, 0, 0]; r.next.set(b.id, { x: b.x, y: b.y, a }); put(name, time + b.id * 0.13, b.x, b.y, 15, size * b.scale, { axis: a, alpha });
  }
  for (const f of art.fx) if (f.type === 'ult' && f.cls === 'warrior') { const o = world.players[f.pl]; if (o && seen.includes(o) && !(o === p && first)) put('tornado', time * 2, o.x, o.y, 0, 1.15, { alpha: 0.5, mine: true }); }

  // ── 보스와 몬스터 ──
  const boss = world.enemies.find((e) => e.boss); const style = boss ? styleOf(boss.kind) : null;
  if (boss) {
    const { aura } = style; const size = Math.min(1.5, boss.scale / 3); if (aura && !boss.air) for (const i of aura[0] === 'firetornado' && !busy ? [0, 1, 2] : [0]) { const ring = aura[0] === 'firetornado' ? boss.scale * 17 : 0; const a = time * 1.3 + (i / 3) * TAU; put(aura[0], time + i * 0.4, boss.x + Math.cos(a) * ring, boss.y + Math.sin(a) * ring, aura[0] === 'hole' || aura[0] === 'sun' ? 20 : 1, aura[1] * size, { alpha: aura[2] }); }
    if (boss.hp / boss.maxHp < 0.35) put('rage', time, boss.x, boss.y, 0, 1.1 * size * 1.6, { alpha: 0.85 });
  }
  for (const b of world.bullets) { const name = style?.ball ?? 'void'; if (UPRIGHT.has(name)) { const [, cy] = middle(name); put(name, time + b.x * 0.01, b.x, b.y, 15 - (name === 'void' ? 0 : cy * 0.45), 0.45); continue; } const key = `b${b.id ?? 0}`; const last = r.trails.get(key); const v = Math.hypot(b.vx ?? 0, b.vy ?? 0); const a = v > 1 ? [b.vx / v, 0, b.vy / v] : last && Math.hypot(b.x - last.x, b.y - last.y) > 0.2 ? unit(b.x - last.x, b.y - last.y) : last?.a ?? unit(p.x - b.x, p.y - b.y); r.next.set(key, { x: b.x, y: b.y, a }); put(name, time + b.x * 0.01, b.x, b.y, 15, 0.45, { axis: a }); }
  let bits = 0; const said = new Set(); for (const m of world.marks ?? []) {
    const k = Math.min(1, m.t / m.dur); const move = MOVES[m.name]; const st = style ?? STYLE.earth;
    if (!said.has(move) && boss && !busy) { said.add(move); if (k > 0.05 && k < 0.98) put('charge', time, boss.x, boss.y, 26 * boss.scale * 0.6, 0.9, { alpha: 0.35 + k * 0.5 }); } // 기운을 모은다
    if (FALL.has(move) && k > 0.45) { const up = ((1 - k) / 0.55) * 330; const big = 1.1 + m.p * 0.25; if (UPRIGHT.has(st.fall)) put(st.fall, time, m.x + up * 0.25, m.y, up + 8, big, {}); else put(st.fall, time, m.x + up * 0.25, m.y, up + 8, big, { axis: [-0.24, -0.97, 0] }); }
    else if (m.s === 2 && k > 0.62 && bits < 14) { const a = [Math.cos(m.a), 0, Math.sin(m.a)]; const g = (k - 0.62) / 0.38; bits++; const h = 14 + (boss?.scale ?? 2) * 4; if (UPRIGHT.has(st.breath)) for (let i = 1; i < 4; i++) put(st.breath, time + i, m.x + a[0] * i * 70 * g, m.y + a[2] * i * 70 * g, 6, 0.9 + i * 0.25, { alpha: 0.8 }); else for (const off of m.w > 40 && !busy ? [-0.42, 0, 0.42] : [0]) { const b = [Math.cos(m.a + off), 0, Math.sin(m.a + off)]; put(st.breath, time * 1.5 + off, m.x + b[0] * 12, m.y + b[2] * 12, h, 1.1, { axis: b, long: (m.r / 145) * g * 0.8, alpha: 0.85 }); } } // 입에서 새어 나오는 숨결
    else if (m.s === 0 && k > 0.3 && bits < 8 && !FALL.has(move)) { bits++; put('rune', time * 1.5, m.x, m.y, 1, m.r / 52, { alpha: 0.35 * k }); }
    if (m.p === 3 && m.s === 0) for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.5; put('hands', ((time * 0.6 + i * 0.27) % 1), m.x + Math.cos(a) * m.r * 0.55, m.y + Math.sin(a) * m.r * 0.55, 0, 1); }
  }
  let stars = 0; for (const e of world.enemies) if (!e.boss && e.slow > 0 && e.scale > 1.3 && stars++ < 5) put('stun', time + e.id, e.x, e.y, 22 * e.scale - 40, 0.8);
  if (world.wall) { const q = world.wall; const n = busy ? 16 : 26; const on = q.on ? 1 : Math.min(1, q.t / BOSS_WALL.ready); for (let i = 0; i < n * on; i++) { const a = (i / n) * TAU - TAU / 4; put('shadow', time + i * 0.23, q.x + Math.cos(a) * q.r, q.y + Math.sin(a) * q.r, 0, 0.95, { alpha: q.on ? 0.95 : 0.6 }); } }
  // ── 겨루기의 구름: 나에게 가까운 가장자리에 검은 불길 ──
  if (world.zone) { const z = world.zone; const mid = Math.atan2(p.y - z.y, p.x - z.x); const d = z.r - Math.hypot(p.x - z.x, p.y - z.y); if (d < 640) { const step = 46 / Math.max(46, z.r); const n = busy ? 8 : 16; for (let i = -n; i <= n; i++) { if (Math.abs(i * step) > Math.PI) continue; const a = Math.round(mid / step + i) * step; put('shadow', time + i * 0.31, z.x + Math.cos(a) * (z.r + 8), z.y + Math.sin(a) * (z.r + 8), 0, 1.5, { alpha: 0.9 }); } } }
  // ── 아이템과 특별 스테이지 ──
  for (const it of world.items) { if (it.boss) { put('loot', time, it.x, it.y, 0, 1.4); put('powerstar', time, it.x, it.y, 40, 0.8); } else if (it.kind === 'chest') put('powerstar', time + it.id, it.x, it.y, 26, 0.5); else if (it.kind === 'vacuum') put('xp', time, it.x, it.y, 8, 1); else if (it.kind === 'bomb') put('charge', time, it.x, it.y, 2, 0.45, { alpha: 0.7 }); }
  const m = world.mission; if (m) for (const o of m.points) { if (o.done) continue; if (m.kind === 'hold') { put('rune', time, o.x, o.y, 1, m.r / 48, { alpha: 0.95 }); put('blessing', time, o.x, o.y, 0, 1.5, { alpha: 0.65 }); } else if (m.kind === 'collect') { put('powerstar', time + o.x, o.x, o.y, 6, 1.1); put('blessing', time + o.x, o.x, o.y, 0, 0.8, { alpha: 0.5 }); } else { put('shard', time + o.x, o.x, o.y, 44, 0.9); put('blessing', time + o.x, o.x, o.y, 0, 0.9, { alpha: 0.5 }); } }
  r.trails = r.next; r.next = new Map(); list.sort((a, b) => b.w - a.w); return list.flatMap((o) => o.d);
}
const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, 0, y / l]; };
