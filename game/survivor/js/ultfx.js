// 직업별 필살기의 모습: 전사 = 윈드밀(커다란 무기를 휘두르며 회전), 도적 = 그림자 난무(몬스터 사이를 옮겨 다니며 베기, 잔상), 마법사 = 대마법진. 그리기만 한다
// 색은 캐릭터의 처음 무기를 따른다 (data.js의 ULT_COLOR). 피해는 ultimate.js
const TAU = Math.PI * 2;
const rnd = (seed, i) => { const n = Math.sin(seed * 12.9 + i * 78.2) * 43758.5; return n - Math.floor(n); };
const ease = (k) => 1 - (1 - Math.max(0, Math.min(1, k))) ** 3;
const CUTS = 11; // 도적이 옮겨 다니며 베는 횟수

function ring(c, x, y, r, rgb, a, w) { if (a <= 0) return; c.strokeStyle = `rgba(${rgb},${a})`; c.lineWidth = w; c.beginPath(); c.arc(x, y, Math.max(1, r), 0, TAU); c.stroke(); }
function glow(c, x, y, r, rgb, a) { if (a <= 0 || r <= 1) return; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.35, `rgba(${rgb},${a * 0.7})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
/** 마지막에 터지는 빛. q = 0~1 */
function finish(c, x, y, R, rgb, q, seed) {
  glow(c, x, y, R * (0.5 + 0.7 * q), rgb, (1 - q) * 0.95); ring(c, x, y, R * ease(q) * 1.15, '255,255,255', 1 - q, 16 * (1 - q) + 1); ring(c, x, y, R * ease(q) * 0.85, rgb, 1 - q, 26 * (1 - q) + 1);
  for (let i = 0; i < 44; i++) { const a = rnd(seed, i) * TAU; const d = R * (0.3 + 0.9 * rnd(seed, i + 60)) * ease(q); const s = (3 + 5 * rnd(seed, i + 90)) * (1 - q); c.fillStyle = i % 3 ? `rgb(${rgb})` : '#fff'; c.fillRect(x + Math.cos(a) * d - s / 2, y + Math.sin(a) * d - s / 2, s, s); }
}

/** 도적이 옮겨 다닐 자리(쓴 사람에게서 잰 거리). 화면 안의 몬스터를 무작위로 골라 다녀서 쓸 때마다 다르다 */
export function route(foes, vw, vh, rand = Math.random) {
  const list = [{ x: 0, y: 0 }]; let back = null; const near = foes.filter((e) => Math.abs(e.x) < vw * 0.44 && Math.abs(e.y) < vh * 0.38);
  while (list.length < CUTS) {
    const from = list.at(-1); let best = null; let score = -1;
    for (let i = 0; i < 8; i++) { // 여덟 자리 가운데 너무 가깝지 않고 온 길로 되돌아가지 않는 곳
      const e = near.length && rand() < 0.7 ? near[Math.floor(rand() * near.length)] : { x: (rand() - 0.5) * vw * 0.84, y: (rand() - 0.5) * vh * 0.7 };
      const a = Math.atan2(e.y - from.y, e.x - from.x); const v = Math.min(1, Math.hypot(e.x - from.x, e.y - from.y) / (vw * 0.4)) * (back === null ? 1 : 1.15 - Math.cos(a - back)) * (0.4 + rand() * 0.6); if (v > score) { score = v; best = { x: e.x, y: e.y }; }
    }
    if (Math.hypot(best.x - from.x, best.y - from.y) < 40) { const to = from.x > 0 ? -1 : 1; best = { x: from.x + to * 60, y: from.y }; } // 드물게 여덟 자리가 모두 바로 옆이면 반대쪽으로
    back = Math.atan2(from.y - best.y, from.x - best.x); list.push(best);
  }
  return [...list, { x: 0, y: 0 }];
}
const RUN = 0.86; const DASH = 0.6; // 이 만큼까지 뛰어다닌다. 한 번에 앞쪽 60%는 달리고 나머지는 벤다
/** k(0~1)일 때 도적의 자리. i = 몇 번째 */
export function blitz(path, k) {
  const t = Math.min(CUTS - 1e-6, Math.max(0, k / RUN) * CUTS); const i = Math.floor(t); const u = Math.min(1, (t - i) / DASH); const q = u * u * (3 - 2 * u); const a = path[i]; const b = path[i + 1];
  return { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, i, right: b.x > a.x, going: u < 1, a: Math.atan2(b.y - a.y, b.x - a.x) };
}
/** 초승달 모양의 베기 한 번. q = 0~1 */
function crescent(c, x, y, a, size, rgb, q) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(0.7 + 0.5 * q, 1); c.globalAlpha = (1 - q) ** 1.3;
  for (const [s, col] of [[1, `rgb(${rgb})`], [0.72, '#fff']]) { const r = size * s; c.fillStyle = col; c.beginPath(); c.moveTo(0, -r); c.quadraticCurveTo(r * 1.05, 0, 0, r); c.quadraticCurveTo(r * 0.5, 0, 0, -r); c.fill(); }
  c.restore();
}

/** (x, y) = 쓴 사람 자리, sprite = 그림 그리기, icon = 무기 그림, hero = 캐릭터 이름 */
export function drawUlt(c, f, k, x, y, { sprite, icon, rgb, vw, vh, time }) {
  const R = Math.hypot(vw, vh) * 0.52; const on = Math.min(1, k * 9) * Math.min(1, (1 - k) * 7); const last = 0.9;
  c.save(); if (f.self) { c.fillStyle = `rgba(8,6,22,${0.3 * on})`; c.fillRect(x - vw, y - vh, vw * 2, vh * 2); } // 주변이 어두워지는 것은 쓴 사람 화면에서만 (사용자 요청 2026-12-27)
  c.lineCap = 'round'; c.lineJoin = 'round';
  if (f.cls === 'warrior') {
    const turn = time * 19; const r = Math.min(vw, vh) * (0.2 + 0.36 * ease(k * 1.4)); const live = k < last ? on : 0;
    if (live) {
      for (let b = 0; b < 3; b++) { // 바람을 가르는 큰 칼날 셋
        const a = turn + (b / 3) * TAU; const g = c.createRadialGradient(x, y, r * 0.35, x, y, r * 1.12); g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(0.7, `rgba(${rgb},.5)`); g.addColorStop(0.95, 'rgba(255,255,255,.95)'); g.addColorStop(1, `rgba(${rgb},0)`);
        for (let j = 0; j < 5; j++) { c.globalAlpha = live * (1 - j / 5) * 0.8; c.fillStyle = g; c.beginPath(); c.moveTo(x, y); c.arc(x, y, r * 1.12, a - 0.26 * (j + 1), a - 0.26 * j); c.closePath(); c.fill(); }
        c.globalAlpha = live; sprite(icon, x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86, { scale: 2.7, rot: a + Math.PI / 4 });
      }
      for (let i = 0; i < 9; i++) { const q = (time * 1.7 + i / 9) % 1; const a = i * 2.4 + time * 7; c.globalAlpha = (1 - q) * live * 0.8; c.strokeStyle = i % 2 ? '#fff' : `rgb(${rgb})`; c.lineWidth = 3; c.beginPath(); c.arc(x, y, r * (0.7 + q * 1.5), a, a + 1.1); c.stroke(); } // 퍼져 나가는 바람
      c.globalAlpha = 1; ring(c, x, y, r * 1.14, '255,255,255', 0.5 * live, 2);
    }
  } else if (f.cls === 'rogue') {
    const now = blitz(f.path, k); const per = (f.life * RUN) / CUTS; // 긴 줄은 남기지 않는다: 지나온 자리마다 짧은 베기만
    for (let i = 0; i < CUTS; i++) { const q = (f.age - per * (i + DASH * 0.8)) / 0.26; if (q <= 0 || q >= 1) continue; const p = f.path[i + 1]; const a = Math.atan2(p.y - f.path[i].y, p.x - f.path[i].x) + (i % 2 ? 0.7 : -0.7); crescent(c, x + p.x, y + p.y, a, 46 + 16 * rnd(f.seed, i), rgb, q); crescent(c, x + p.x, y + p.y, a + Math.PI * 0.85, 34, rgb, Math.min(1, q * 1.3)); }
    if (k < RUN && now.going) { const ux = Math.cos(now.a); const uy = Math.sin(now.a); c.fillStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 6; i++) { const d = 16 + 34 * rnd(f.seed + now.i, i); const o = (i - 2.5) * 6; c.save(); c.translate(x + now.x - ux * d - uy * o, y + now.y - uy * d + ux * o); c.rotate(now.a); c.fillRect(-9, -0.8, 18, 1.6); c.restore(); } } // 바람
    const cut = (k - RUN) / (1 - RUN); if (cut > 0) for (let i = 1; i < CUTS; i++) { const p = f.path[i]; for (const a of [0.8, 2.35]) crescent(c, x + p.x, y + p.y, a + rnd(f.seed, i), 58, rgb, Math.min(1, cut * 1.1)); } // 다 베고 돌아오면 칼자국이 한꺼번에 터진다
  } else {
    const r = Math.min(vw, vh) * 0.62; const grow = ease(k / 0.42); c.save(); c.translate(x, y); // 세 겹 마법진이 차례로 그려진다
    for (const [n, size, spin, from] of [[7, 1, 0.5, 0], [5, 0.66, -0.9, 0.12], [3, 0.34, 1.5, 0.24]]) {
      const q = ease((k - from * 0.42) / 0.3); if (q <= 0) continue; const s = r * size * (0.6 + 0.4 * grow); c.save(); c.rotate(time * spin * 1.6 + f.seed); c.globalAlpha = on;
      for (const [w, col] of [[8, `rgba(${rgb},.35)`], [2.2, '#fff']]) { c.lineWidth = w; c.strokeStyle = col; for (const m of [1, 0.88]) { c.beginPath(); c.arc(0, 0, s * m, 0, TAU * q); c.stroke(); } c.beginPath(); const step = n > 3 ? Math.floor(n / 2) : 1; for (let i = 0; i <= n * q; i++) { const a = ((i * step) / n) * TAU; c.lineTo(Math.cos(a) * s * 0.88, Math.sin(a) * s * 0.88); } c.stroke(); }
      for (let i = 0; i < n * 2 * q; i++) { const a = (i / (n * 2)) * TAU; c.save(); c.translate(Math.cos(a) * s * 0.94, Math.sin(a) * s * 0.94); c.rotate(a); c.fillStyle = '#fff'; c.fillRect(-3, -5, 6, 2); c.fillRect(-1, -5, 2, 10); c.fillRect(-4, 3, 8, 2); c.restore(); }
      c.restore();
    }
    c.restore();
    if (k < 0.45) for (let i = 0; i < 26; i++) { const q = (k * 2.6 + rnd(f.seed, i)) % 1; const a = rnd(f.seed, i + 40) * TAU + q * 2; const d = R * (1 - q); c.globalAlpha = q; c.fillStyle = i % 2 ? '#fff' : `rgb(${rgb})`; c.fillRect(x + Math.cos(a) * d - 2.5, y + Math.sin(a) * d - 2.5, 5, 5); } // 모여드는 마력
    else for (let i = 0; i < 16; i++) { // 하늘에서 내리꽂는 빛기둥
      const q = (k - 0.45 - (i / 16) * 0.4) / 0.13; if (q < 0 || q > 1) continue; const a = i * 2.4 + f.seed; const d = Math.sqrt((i + 1) / 16) * r * 1.15; const px = x + Math.cos(a) * d; const py = y + Math.sin(a) * d * (vh > vw ? 1.35 : 1); const w = 30 * (1 - q); const g = c.createLinearGradient(px - w, 0, px + w, 0); g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(0.5, '#fff'); g.addColorStop(1, `rgba(${rgb},0)`); c.globalAlpha = 1 - q * 0.5; c.fillStyle = g; c.fillRect(px - w, y - vh, w * 2, py - y + vh); c.globalAlpha = 1; glow(c, px, py, 70 * (0.6 + q * 0.6), rgb, 1 - q); ring(c, px, py, 12 + q * 58, rgb, 1 - q, 4); if (q < 0.5) sprite(icon, px, py - 60 * (0.5 - q), { scale: 1.8, rot: q * 9 });
    }
    c.globalAlpha = 1; glow(c, x, y, 60 + 22 * Math.sin(time * 14), rgb, 0.35 * on);
  }
  c.globalAlpha = 1; if (k > last) finish(c, x, y, R, rgb, (k - last) / (1 - last), f.seed);
  c.restore();
}

/** 필살기를 쓰는 사람: 이펙트와 달리 몬스터 위에 또렷하게 그린다 */
export function drawUltHero(c, f, k, x, y, { sprite, icon, hero, time }) {
  if (f.cls === 'warrior') sprite(`${hero}${Math.floor(time * 20) % 3}`, x, y - 6, { scale: 1.25, flip: Math.floor(time * 18) % 2 === 0 });
  else if (f.cls === 'mage') sprite(`${hero}0`, x, y - 10 * Math.min(1, k * 6) * Math.min(1, (1 - k) * 8), { scale: 1.2 });
  else {
    const now = blitz(f.path, k); const per = (f.life * RUN) / CUTS; c.save(); // 지나온 길의 잔상: 뛰어간 사이사이에 남았다가 차례로 사라진다
    for (let i = Math.max(0, now.i - 3); i <= now.i; i++) for (let j = 0; j < 5; j++) {
      const when = per * (i + DASH * (0.1 + j * 0.19)); const old = (f.age - when) / 0.24; if (old <= 0 || old >= 1) continue; const g = blitz(f.path, when / f.life); sprite(`${hero}${1 + (j % 2)}`, x + g.x, y + g.y, { scale: 1.12, flip: g.right, alpha: 0.6 * (1 - old), white: j % 2 === 0, rot: g.right ? 0.2 : -0.2 });
    }
    c.restore(); sprite(`${hero}${now.going && k < RUN ? 1 + (Math.floor(time * 30) % 2) : 0}`, x + now.x, y + now.y, { scale: 1.2, flip: now.right, rot: now.going && k < RUN ? (now.right ? 0.28 : -0.28) : 0 });
    if (k < RUN) sprite(icon, x + now.x + (now.right ? 20 : -20), y + now.y, { scale: 1.4, rot: now.going ? now.a + Math.PI / 4 : time * 40 });
  }
}
