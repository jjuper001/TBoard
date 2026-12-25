// 직업별 필살기의 모습: 전사 = 윈드밀(커다란 무기를 휘두르며 회전), 도적 = 그림자 난무(화면을 가로지르며 베기), 마법사 = 대마법진. 그리기만 한다
// 색은 캐릭터의 처음 무기를 따른다 (data.js의 ULT_COLOR). 피해는 ultimate.js
const TAU = Math.PI * 2;
const rnd = (seed, i) => { const n = Math.sin(seed * 12.9 + i * 78.2) * 43758.5; return n - Math.floor(n); };
const ease = (k) => 1 - (1 - Math.max(0, Math.min(1, k))) ** 3;
const CUTS = 15; // 도적이 가로지르는 횟수

function ring(c, x, y, r, rgb, a, w) { if (a <= 0) return; c.strokeStyle = `rgba(${rgb},${a})`; c.lineWidth = w; c.beginPath(); c.arc(x, y, Math.max(1, r), 0, TAU); c.stroke(); }
function glow(c, x, y, r, rgb, a) { if (a <= 0 || r <= 1) return; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.35, `rgba(${rgb},${a * 0.7})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
/** 마지막에 터지는 빛. q = 0~1 */
function finish(c, x, y, R, rgb, q, seed) {
  glow(c, x, y, R * (0.5 + 0.7 * q), rgb, (1 - q) * 0.95); ring(c, x, y, R * ease(q) * 1.15, '255,255,255', 1 - q, 16 * (1 - q) + 1); ring(c, x, y, R * ease(q) * 0.85, rgb, 1 - q, 26 * (1 - q) + 1);
  for (let i = 0; i < 44; i++) { const a = rnd(seed, i) * TAU; const d = R * (0.3 + 0.9 * rnd(seed, i + 60)) * ease(q); const s = (3 + 5 * rnd(seed, i + 90)) * (1 - q); c.fillStyle = i % 3 ? `rgb(${rgb})` : '#fff'; c.fillRect(x + Math.cos(a) * d - s / 2, y + Math.sin(a) * d - s / 2, s, s); }
}

/** 도적이 지금 있는 자리와 지나온 자리들 (먹은 자리에서 잰 거리) */
export function blitz(f, k, vw, vh) {
  const at = (i) => { if (i <= 0 || i >= CUTS) return { x: 0, y: 0 }; const side = i % 2 ? 1 : -1; const up = i % 4 < 2 ? 1 : -1; return i % 3 === 0 ? { x: (rnd(f.seed, i) - 0.5) * vw * 0.85, y: side * vh * (0.3 + 0.14 * rnd(f.seed, i + 20)) } : { x: side * vw * (0.3 + 0.16 * rnd(f.seed, i)), y: up * vh * 0.4 * rnd(f.seed, i + 20) }; };
  const t = Math.min(1, k / 0.88) * CUTS; const i = Math.min(CUTS - 1, Math.floor(t)); const q = k >= 0.88 ? 1 : ease((t - i) * 1.5); const a = at(i); const b = at(i + 1);
  return { x: a.x + (b.x - a.x) * q, y: a.y + (b.y - a.y) * q, i, left: b.x < a.x, at };
}

/** (x, y) = 쓴 사람 자리, sprite = 그림 그리기, icon = 무기 그림, hero = 캐릭터 이름 */
export function drawUlt(c, f, k, x, y, { sprite, icon, hero, rgb, vw, vh, time }) {
  const R = Math.hypot(vw, vh) * 0.52; const on = Math.min(1, k * 9) * Math.min(1, (1 - k) * 7); const last = 0.9;
  c.save(); c.fillStyle = `rgba(8,6,22,${0.5 * on})`; c.fillRect(x - vw, y - vh, vw * 2, vh * 2); c.lineCap = 'round'; c.lineJoin = 'round';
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
    c.globalAlpha = 1; sprite(`${hero}${Math.floor(time * 20) % 3}`, x, y - 6, { scale: 1.25, flip: Math.floor(time * 18) % 2 === 0 });
  } else if (f.cls === 'rogue') {
    const now = blitz(f, k, vw, vh); const cut = Math.max(0, (k - 0.88) / 0.12); // 다 베고 나면 칼자국이 한꺼번에 빛난다
    for (let i = 0; i <= now.i; i++) {
      const a = now.at(i); const b = i === now.i ? now : now.at(i + 1); const fresh = Math.max(0, 1 - (now.i - i) / 4); const w = 2 + fresh * 9 + cut * 12 * (1 - cut) * 2; c.globalAlpha = Math.min(1, 0.4 + fresh + cut) * Math.min(1, (1 - k) * 12);
      c.strokeStyle = `rgba(${rgb},.75)`; c.lineWidth = w; c.beginPath(); c.moveTo(x + a.x, y + a.y); c.lineTo(x + b.x, y + b.y); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = w * 0.35; c.stroke();
    }
    for (let j = 5; j >= 0; j--) { const p = blitz(f, Math.max(0, k - j * 0.012), vw, vh); c.globalAlpha = j ? 0.5 * (1 - j / 6) : 1; sprite(`${hero}1`, x + p.x, y + p.y, { scale: 1.15, flip: p.left }); } // 잔상
    c.globalAlpha = 1; if (k < 0.88) { sprite(icon, x + now.x + (now.left ? -24 : 24), y + now.y, { scale: 1.5, rot: time * 26 }); glow(c, x + now.x, y + now.y, 46, rgb, 0.55); }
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
    c.globalAlpha = 1; sprite(`${hero}0`, x, y - 10 * Math.min(1, k * 6) * Math.min(1, (1 - k) * 8), { scale: 1.2 }); glow(c, x, y, 60 + 22 * Math.sin(time * 14), rgb, 0.35 * on);
  }
  c.globalAlpha = 1; if (k > last) finish(c, x, y, R, rgb, (k - last) / (1 - last), f.seed);
  c.restore();
}
