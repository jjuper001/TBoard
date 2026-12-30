// 맨 위 2D 화면: 피해 숫자·기술 이름·체력·친구 이름과 살리기·화면 밖 화살표(보스·친구·목표·구름)·떠다니는 눈과 잎·지역이 바뀌는 빛
import { BOSS_MOVES, BOSS_POWER, reviveTime } from '../../survivor/js/data.js?v=6f6a9b96';
import { MOVES } from '../../survivor/js/boss.js?v=6f6a9b96';
import { cloudFrom } from '../../survivor/js/pvp.js?v=6f6a9b96';
import { LOOK3D } from './region.js?v=6f6a9b96';
import { height } from './camera.js?v=6f6a9b96';
import { picking } from './render.js?v=6f6a9b96';

const TAU = Math.PI * 2; const INK = 'rgba(16,8,30,.88)';
/** 떠다니는 것: [x·y·높이 흐름, 크기, 흔들림] */
const DRIFT = { leaf: [18, 9, -22, 3.2, 14], dust: [70, 16, -3, 2, 6], glow: [5, 4, 3, 2.4, 20], snow: [14, 10, -46, 2.8, 9], spark: [4, 3, 16, 2, 8] };

/** r = Renderer3D, seen = 보이는 사람들(나 포함) */
export function overlay(r, world, seen, dt, top) {
  const c = r.over.getContext('2d'); const { w, h, dpr, art, camera: cam, time } = r; const p = world.me; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h); c.textAlign = 'center'; c.lineJoin = 'round';
  const at = (x, y, up = 0) => { const q = cam.project(x, y, up); return q && { x: (q.x * 0.5 + 0.5) * w, y: (0.5 - q.y * 0.5) * h, k: (cam.f[1] * h * 0.5) / q.w }; };
  const text = (s, x, y, size, color, alpha = 1) => { c.globalAlpha = alpha; c.font = `800 ${size}px system-ui, sans-serif`; c.lineWidth = Math.max(2.6, size / 5); c.strokeStyle = INK; c.strokeText(s, x, y); c.fillStyle = color; c.fillText(s, x, y); c.globalAlpha = 1; };
  drift(r, c, p, at, time);
  const { hits } = art; hits.step(dt); const mid = at(p.x, p.y, 14); if (top && mid) { const all = hits.list; hits.list = []; c.setTransform(dpr * mid.k, 0, 0, dpr * mid.k, (mid.x - p.x * mid.k) * dpr, (mid.y - p.y * mid.k) * dpr); hits.draw(c); hits.list = all; c.setTransform(dpr, 0, 0, dpr, 0, 0); } // 튀는 조각만. 맞은 자국은 effects에서
  let many = 0; for (const n of art.nums) if (typeof n.n === 'number' && !n.self) many++; let skip = many - 16; // 숫자는 새것 16개까지만
  for (const n of art.nums) { n.age += dt; if (typeof n.n === 'number' && !n.self && skip-- > 0) continue; const k = n.age / (n.life ?? 0.55); if (k >= 1) continue; const q = n.self ? { x: w / 2, y: h * 0.5 + n.y } : at(n.x, n.y, 24); if (!q) continue; const num = typeof n.n === 'number'; const size = num ? Math.min(20, 9 + Math.log10(n.n + 1) * 2.6) * Math.max(0.75, Math.min(1.3, q.k ?? 1)) : n.size ?? 13; text(n.n, q.x, q.y - 16 * k, size, n.color, (k > 0.6 ? (1 - k) / 0.4 : 1) * (num ? 0.8 : 1)); } art.nums = art.nums.filter((n) => n.age < (n.life ?? 0.55));
  const said = new Set(); for (const m of world.marks ?? []) { if (said.has(m.name)) continue; said.add(m.name); const { color, word = color } = BOSS_POWER[m.p]; const far = m.s === 1 || m.s === 2 ? Math.min(150, m.r * 0.6) : 0; const q = at(m.x + (far ? Math.cos(m.a) * far : 0), m.y + (far ? Math.sin(m.a) * far : -m.r * 0.6), 30); const move = MOVES[m.name]; if (q) text(m.s === 3 && move !== 'star' ? `${BOSS_MOVES[move]} · 안쪽은 안전` : BOSS_MOVES[move], Math.max(60, Math.min(w - 60, q.x)), Math.max(180, Math.min(h - 150, q.y)), 17, `rgb(${word})`); }
  for (const o of seen) {
    if (o === p && cam.view === 'first') continue; const q = at(o.x, o.y, top ? 0 : 46); if (!q) continue; const y = q.y + (top ? 22 : !o.down && picking(world, o) ? -Math.max(0, 16 * sand(q.k) - 8 * q.k) : 0); const mine = o === p;
    if (!o.down && picking(world, o)) { const v = top ? at(o.x, o.y - 23, 0) : at(o.x, o.y, 37); if (v) hourglass(c, v.x, v.y - 7 * sand(v.k), sand(v.k), time); }
    if (o.down) { const need = reviveTime(o.revives); c.lineWidth = 6; c.strokeStyle = INK; c.beginPath(); c.arc(q.x, y, 20, 0, TAU); c.stroke(); c.lineWidth = 4; c.strokeStyle = '#7fe08a'; c.beginPath(); c.arc(q.x, y, 20, -TAU / 4, -TAU / 4 + (o.revive / need) * TAU); c.stroke(); text(`${Math.ceil(need - o.revive)}`, q.x, y + 5, 14, '#b8ffc0'); text(mine ? '친구가 옆에 서면 일어나요' : `${o.name} · 옆에 서서 일으켜 주세요`, q.x, y - 28, 13, '#ffd0d0'); if (o.revives) text(`부활 ${o.revives}회`, q.x, y + 36, 11, '#b8ffc0'); continue; }
    r.bar(c, q.x, y, 34, Math.max(0, Math.min(1, o.hp / o.maxHp)), o); if (!mine) text(world.pvp ? `⚔ ${o.name}` : o.name, q.x, y - (top ? -20 : 7), 12, world.pvp ? '#ffb3b3' : o.color ?? '#fff');
  }
  if (cam.view === 'first' && !p.down) r.bar(c, w / 2, 112, 150, Math.max(0, p.hp / p.maxHp), p); if (cam.view === 'first' && p.down) text('친구가 옆에 서면 일어나요', w / 2, h * 0.42, 18, '#ffd0d0');
  if (cam.turning) { // 안 보이는 쪽에서 다가오는 것: 화면 가장자리가 붉어진다
    const near = { l: 0, r: 0, b: 0 }; for (const e of world.enemies) { const d = Math.hypot(e.x - p.x, e.y - p.y) - (e.r ?? 10); if (d > 150) continue; const a = cam.bearing(e.x, e.y, p); const k = 1 - d / 150; if (Math.abs(a) > 2.3) near.b = Math.max(near.b, k); else if (Math.abs(a) > 0.55) near[a < 0 ? 'l' : 'r'] = Math.max(near[a < 0 ? 'l' : 'r'], k); }
    for (const [s, k] of Object.entries(near)) if (k > 0.05) { const g = s === 'l' ? c.createLinearGradient(0, 0, 60, 0) : s === 'r' ? c.createLinearGradient(w, 0, w - 60, 0) : c.createLinearGradient(0, h, 0, h - 90); g.addColorStop(0, `rgba(255,50,60,${k * 0.42})`); g.addColorStop(1, 'rgba(255,50,60,0)'); c.fillStyle = g; c.fillRect(0, s === 'b' ? h - 90 : 0, w, h); }
  }
  arrows(r, c, world, p, at, text, time);
  hits.drawLines(c, w, h, (f) => at(f.x, f.y, 10) ?? { x: w / 2, y: h }); if (art.shake) { c.fillStyle = `rgba(210,20,30,${art.shake})`; c.fillRect(0, 0, w, h); }
  if (r.wipe > 0) { c.fillStyle = `rgba(255,250,235,${Math.min(1, r.wipe < 0.7 ? r.wipe / 0.7 : (1.3 - r.wipe) / 0.4)})`; c.fillRect(0, 0, w, h); } // 지역이 바뀌는 빛
}

/** 모래시계의 도트 한 칸: 머리만 하게 (머리 높이 약 11을 14칸으로) */
const sand = (k) => Math.max(0.8, (k * 11) / 14);
/** 기술을 고르는 동안 머리 위의 작은 모래시계 (사용자 요청 2026-12-28). 1.6초마다 모래가 다 떨어지고 뒤집힌다. u = 도트 한 칸 */
function hourglass(c, x, y, u, time) {
  const k = (time % 2) / 1.6; const turn = k > 1 ? ((k - 1) / 0.25) * Math.PI : 0; const run = Math.min(1, k); c.save(); c.globalAlpha = 0.85; c.translate(x, y); c.rotate(turn); const b = (i, j, w, h, color) => { c.fillStyle = color; c.fillRect(i * u, j * u, w * u, h * u); };
  b(-5, -8, 10, 4, INK); b(-5, 4, 10, 4, INK); [4, 3, 2, 1.6, 1.6, 2, 3, 4].forEach((w, i) => b(-w - 0.8, i - 4, w * 2 + 1.6, 1.1, INK)); b(-4, -7, 8, 2, '#c98a3c'); b(-4, 5, 8, 2, '#c98a3c'); b(-4, -7, 8, 0.8, '#ffd98a'); const glass = [3, 3, 2, 1, 0.5, 0.5, 1, 2, 3, 3]; glass.forEach((w, i) => b(-w, i - 5, w * 2, 1, '#cfe8f4')); const upper = Math.round((1 - run) * 4); const lower = Math.round(run * 4);
  for (let i = 0; i < upper; i++) { const w = glass[3 - i]; b(-w, -2 - i, w * 2, 1, '#ffc23c'); } for (let i = 0; i < lower; i++) { const w = glass[9 - i]; b(-w, 4 - i, w * 2, 1, '#ffc23c'); } if (run < 1) b(-0.5, -1, 1, 5, '#ffc23c'); c.restore();
}

/** 화면 밖에 있는 것의 방향. 보스는 방향만, 친구는 얼굴·이름·거리, 목표와 구름은 하늘색·보라색 */
function arrows(r, c, world, p, at, text, time) {
  const { w, h, camera: cam, art } = r; const list = []; const add = (x, y, o) => { const q = at(x, y, 16); if (q && q.x > 8 && q.x < w - 8 && q.y > 70 && q.y < h - 20) return; list.push({ a: cam.bearing(x, y, p), x, y, ...o }); };
  for (const e of world.bosses ?? world.enemies.filter((e) => e.boss && !e.dead)) add(e.x, e.y, { color: '#ff5a3c', big: 1.25 });
  if (!world.pvp) for (const o of world.players) if (o !== p && !o.gone) add(o.x, o.y, { color: o.down ? '#ff4d5e' : o.color, who: o });
  for (const o of world.mission?.points ?? []) if (!o.done) add(o.x, o.y, { color: '#7fe0ff', big: 0.9 });
  const used = []; for (const o of list) {
    const ux = Math.sin(o.a); const uy = -Math.cos(o.a); const cx = w / 2; const cy = h / 2; const t = 190; const b = r.safeBottom ? r.safeBottom + 40 : 150; const k = Math.min((cx - 38) / Math.abs(ux || 1e-3), (uy < 0 ? cy - t : cy - b) / Math.abs(uy || 1e-3)); let x = cx + ux * k; let y = cy + uy * k; const side = Math.abs(x - cx) > cx - 42; const need = o.who ? 62 : 34;
    for (const n of [0, 1, -1, 2, -2, 3, -3, 4, -4]) { const X = side ? x : x + n * need; const Y = side ? y + n * need : y; if (X > 30 && X < w - 30 && Y > t - 30 && Y < h - b + 40 && used.every((q) => Math.hypot(q.x - X, q.y - Y) > (o.who || q.who ? 56 : 30))) { x = X; y = Y; break; } } used.push({ x, y, who: o.who });
    c.save(); c.translate(x, y); c.save(); c.rotate(o.a); if (o.who) c.translate(0, -12); c.scale(o.big ?? 1, o.big ?? 1); c.fillStyle = o.color; c.strokeStyle = '#160824'; c.lineWidth = 4; c.beginPath(); if (o.who) { c.moveTo(0, -21); c.lineTo(11, -6); c.lineTo(-11, -6); } else { c.moveTo(0, -18); c.lineTo(14, 11); c.lineTo(0, 4); c.lineTo(-14, 11); } c.closePath(); c.stroke(); c.fill(); c.restore();
    if (o.who) { const f = o.who; c.beginPath(); c.arc(0, 0, 18, 0, TAU); c.fillStyle = f.down && Math.floor(time * 4) % 2 ? '#7c1713' : '#1c2440ee'; c.fill(); c.lineWidth = 3; c.strokeStyle = o.color; c.stroke(); c.save(); c.beginPath(); c.arc(0, 0, 16, 0, TAU); c.clip(); c.imageSmoothingEnabled = false; const old = art.c; art.c = c; art.sprite(`${f.hero}0`, 0, 8, { scale: 1.3, alpha: f.down ? 0.6 : 1 }); art.c = old; c.restore(); r.bar(c, 0, 21, 32, Math.max(0, Math.min(1, f.hp / f.maxHp)), f); const name = f.name.length > 6 ? `${f.name.slice(0, 5)}…` : f.name; text(f.down ? '도와줘요!' : `${name} ${Math.round(Math.hypot(f.x - p.x, f.y - p.y) / 16)}m`, 0, 38, 11, f.down ? '#ff9aa2' : '#ffe9a8'); }
    c.restore();
  }
  if (world.zone) { // 가장 가까운 구름. 구름 속이면 안전한 땅 쪽
    const { d, a: out } = cloudFrom(world.zone, p); const inside = d < 0; const dir = inside ? out + Math.PI : out; const a = cam.bearing(p.x + Math.cos(dir) * 100, p.y + Math.sin(dir) * 100, p); const R = Math.min(w, h - 260) * 0.36; const x = w / 2 + Math.sin(a) * R; const y = h * 0.47 - Math.cos(a) * R; const hot = inside || (world.zone.moving && Math.floor(time * 3) % 2 === 0); const color = inside ? '#7fe08a' : hot ? '#d79bff' : '#a06be0';
    c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = color; c.strokeStyle = '#0b1020'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -22); c.lineTo(13, 8); c.lineTo(0, 1); c.lineTo(-13, 8); c.closePath(); c.stroke(); c.fill(); c.restore(); text(inside ? '안전한 땅' : world.zone.moving ? '구름이 다가와요' : '암흑의 구름', x, y + 24, 11, '#fff'); const away = `${(Math.abs(d) / 16).toFixed(1)}m`; text(away, x, y + 41, 15, inside ? '#b8ffc0' : '#ecd2ff'); r.cloudMark = { a, d, inside, text: away };
  }
}

/** 눈·잎·반딧불·먼지: 내 둘레의 상자 안을 떠다니며 이어진다 */
function drift(r, c, p, at, time) {
  const look = LOOK3D[r.here]; if (!look) return; const [kind, color, n] = look.drift; const [vx, vy, vz, size, sway] = DRIFT[kind]; const R = 300; const H = 210; const ground = height(p.x, p.y); c.fillStyle = color; const many = r.art.busy ? n >> 1 : n;
  for (let i = 0; i < many; i++) { const s = (i * 7919) % 1000; const q = (i * 104729) % 997; const wrap = (v, m) => ((v % m) + m) % m; const x = p.x - R + wrap(s * 0.6 + time * vx * (0.7 + (i % 5) * 0.15) - p.x + R + Math.sin(time * 1.3 + i) * sway, R * 2); const y = p.y - R + wrap(q * 0.6 + time * vy - p.y + R + Math.cos(time * 1.1 + i) * sway, R * 2); const up = wrap(s * 0.37 + q * 0.21 + time * vz * (0.8 + (i % 4) * 0.12), H); const g = at(x, y, ground + up - height(x, y)); if (!g || g.k > 9) continue; const d = Math.max(1, Math.round(size * Math.min(2.6, g.k * 0.9))); const a = kind === 'glow' || kind === 'spark' ? 0.35 + 0.6 * Math.abs(Math.sin(time * 2 + i * 1.7)) : 0.8; c.globalAlpha = a * Math.min(1, up / 24, (H - up) / 24); c.fillRect(Math.round(g.x), Math.round(g.y), kind === 'dust' ? d * 2.2 : d, kind === 'leaf' ? Math.max(1, d * (0.4 + 0.6 * Math.abs(Math.sin(time * 4 + i)))) : d); }
  c.globalAlpha = 1;
}
