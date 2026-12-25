// 아이템을 먹었을 때의 번쩍임과 땅에 놓인 보스 보물. 그리기만 한다 (소리는 sound.js)
const TAU = Math.PI * 2;
/** 아이템 → [보이는 시간(초), 머리 위 글자, 글자 색] */
export const PICK_FX = {
  apple: [0.7, null, null], meat: [0.8, null, null], // 음식은 회복한 숫자가 이미 나온다
  vacuum: [0.9, '보석 끌어오기!', '#8fe3ff'], bomb: [0.8, '폭탄!', '#ffb04a'],
  chest: [0.9, '보물 상자!', '#ffd35a'], boss: [1.8, '보스의 보물!', '#fff0a0'],
};
const GEM = ['120,200,255', '120,255,150', '255,120,140'];
const rnd = (seed, i) => { const n = Math.sin(seed * 12.9 + i * 78.2) * 43758.5; return n - Math.floor(n); };

function ring(c, x, y, r, rgb, a, w) { c.strokeStyle = `rgba(${rgb},${a})`; c.lineWidth = w; c.beginPath(); c.arc(x, y, Math.max(0.5, r), 0, TAU); c.stroke(); }
/** 사방으로 튀었다가 떨어지는 조각 */
function burst(c, f, k, x, y, n, reach, colors, size, drop = 40) {
  c.globalAlpha = Math.min(1, (1 - k) * 2);
  for (let i = 0; i < n; i++) {
    const a = rnd(f.seed, i) * TAU; const d = reach * (0.4 + 0.6 * rnd(f.seed, i + 50)) * (1 - (1 - k) ** 2); const s = size * (0.6 + 0.8 * rnd(f.seed, i + 99));
    c.fillStyle = colors[i % colors.length]; c.fillRect(x + Math.cos(a) * d - s / 2, y + Math.sin(a) * d + drop * k * k - s / 2, s, s);
  }
  c.globalAlpha = 1;
}
/** 위로 떠오르는 더하기 표시 */
function pluses(c, f, k, x, y, n, color) {
  c.fillStyle = color; c.globalAlpha = 1 - k;
  for (let i = 0; i < n; i++) { const px = x + (rnd(f.seed, i) - 0.5) * 52; const py = y + 16 - k * (34 + 30 * rnd(f.seed, i + 9)); const s = 3 + 2 * rnd(f.seed, i + 5); c.fillRect(px - s, py - s / 3, s * 2, s * 0.66); c.fillRect(px - s / 3, py - s, s * 0.66, s * 2); }
  c.globalAlpha = 1;
}
/** 돌아가는 빛줄기 */
function rays(c, x, y, r, turn, rgb, a, n = 10) {
  const g = c.createRadialGradient(x, y, 4, x, y, r); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g;
  c.beginPath(); for (let i = 0; i < n; i++) { const t = turn + (i / n) * TAU; c.moveTo(x, y); c.lineTo(x + Math.cos(t - 0.13) * r, y + Math.sin(t - 0.13) * r); c.lineTo(x + Math.cos(t + 0.13) * r, y + Math.sin(t + 0.13) * r); c.closePath(); } c.fill();
}
/** 하늘에서 내려오는 빛기둥 */
function pillar(c, x, y, w, h, a) {
  const g = c.createLinearGradient(0, y - h, 0, y); g.addColorStop(0, 'rgba(255,220,110,0)'); g.addColorStop(1, `rgba(255,228,130,${a})`);
  c.fillStyle = g; c.fillRect(x - w / 2, y - h, w, h); c.fillRect(x - w / 5, y - h, w * 0.4, h);
}

/** 한 장면. (x, y) = 먹은 사람 자리, sprite(이름, x, y, 옵션) = 그림 그리기 */
export function drawPick(c, f, k, x, y, sprite) {
  const up = { scale: 0.85 + 0.5 * Math.sin(Math.min(1, k * 2) * Math.PI), alpha: Math.max(0, 1 - k * 1.6) };
  switch (f.kind) {
    case 'gem': ring(c, x, y, 8 + k * (12 + f.size * 7), GEM[f.size], 0.7 * (1 - k), 1.5 + f.size); if (f.size) burst(c, f, k, x, y, 3 + f.size * 4, 20 + f.size * 12, [`rgb(${GEM[f.size]})`, '#fff'], 3, 0); break;
    case 'apple': burst(c, f, k, x, y, 14, 40, ['#ff4a4a', '#ff8a80', '#fff3d6', '#6ddc5a'], 5); pluses(c, f, k, x, y, 5, '#7dff96'); sprite('apple', x, y - 30 - k * 20, up); break;
    case 'meat': ring(c, x, y, 12 + k * 46, '125,255,150', 0.9 * (1 - k), 5 * (1 - k) + 1); burst(c, f, k, x, y, 12, 46, ['#c8743a', '#8a4a22', '#ffe2b8'], 6); pluses(c, f, k, x, y, 11, '#7dff96'); sprite('meat', x, y - 30 - k * 20, { ...up, scale: up.scale * 1.15 }); break;
    case 'vacuum': // 밖에서 안으로 빨려 드는 고리와 소용돌이
      for (let i = 0; i < 4; i++) { const q = (k * 1.6 + i / 4) % 1; ring(c, x, y, 190 * (1 - q), '130,220,255', q * (1 - k), 1 + q * 4); }
      c.fillStyle = '#d8f6ff'; c.globalAlpha = 1 - k; for (let i = 0; i < 22; i++) { const q = Math.min(1, k * 1.3 + rnd(f.seed, i) * 0.35); const a = rnd(f.seed, i + 30) * TAU + q * 4; const r = 170 * (1 - q); c.fillRect(x + Math.cos(a) * r - 2, y + Math.sin(a) * r - 2, 4, 4); } c.globalAlpha = 1;
      sprite('vacuum', x, y - 34, { ...up, rot: k * 9 }); break;
    case 'bomb': // 화면을 쓸고 지나가는 불길
      ring(c, x, y, 20 + k * 420, '255,140,40', 0.9 * (1 - k), 26 * (1 - k) + 2); ring(c, x, y, 10 + k * 340, '255,235,150', 0.8 * (1 - k), 9 * (1 - k) + 1);
      burst(c, f, k, x, y, 30, 230, ['#ff7a1f', '#ffd35a', '#5a4a44', '#fff'], 9, 20); break;
    case 'chest': rays(c, x, y, 80, k * 2, '255,215,90', 0.7 * (1 - k)); ring(c, x, y, 14 + k * 62, '255,215,90', 1 - k, 5 * (1 - k) + 1); burst(c, f, k, x, y - 8, 18, 66, ['#ffd35a', '#fff0b0', '#d99a1c'], 6, 60); break;
    case 'boss': {
      const a = Math.min(1, k * 8) * (1 - k);
      pillar(c, x, y + 14, 100 * (1 - k * 0.6), 520, a); rays(c, x, y, 250, k * 3, '255,215,90', a, 14); rays(c, x, y, 170, -k * 4, '255,120,200', a * 0.7, 9);
      for (let i = 0; i < 3; i++) { const q = k * 1.7 - i * 0.18; if (q > 0 && q < 1) ring(c, x, y, 20 + q * 230, ['255,235,150', '255,150,210', '150,220,255'][i], 1 - q, 9 * (1 - q) + 1); }
      burst(c, f, k, x, y - 10, 60, 190, ['#ffd35a', '#fff0b0', '#ff7ac8', '#7ad8ff', '#8dff9a', '#ffb02e'], 9, 110); break;
    }
    case 'drop': pillar(c, x, y + 10, 70 * (1 - k), 460, 1 - k); ring(c, x, y, 16 + k * 120, '255,225,120', 1 - k, 8 * (1 - k) + 1); burst(c, f, k, x, y, 34, 110, ['#ffd35a', '#fff0b0', '#ff7ac8'], 8, 80); break;
  }
}

/** 땅에 놓인 보스 보물: 몬스터에 묻히지 않게 몬스터 위에 그리는 빛기둥과 이름표 */
export function drawTreasureGlow(c, x, y, time) {
  const beat = 0.75 + Math.sin(time * 5) * 0.25;
  pillar(c, x, y + 8, 46, 300, 0.42 * beat);
  c.fillStyle = '#fff6c8'; for (let i = 0; i < 9; i++) { const q = (time * 0.45 + i / 9) % 1; const s = 4 * (1 - q); c.fillRect(x + Math.sin(i * 2.4 + time) * 22 - s / 2, y - q * 110 - s / 2, s, s); }
  c.font = '900 13px system-ui, sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 4; c.strokeStyle = 'rgba(40,16,4,.95)';
  c.strokeText('보스의 보물', x, y + 40); c.fillStyle = '#ffe27a'; c.fillText('보스의 보물', x, y + 40);
}
/** 보스 보물 상자: 보통 상자보다 두 배 가까이 크고 왕관과 보석이 달렸다 */
export function drawTreasure(c, x, y, time) {
  rays(c, x, y, 74, time * 0.9, '255,215,90', 0.75, 12); ring(c, x, y, 34 + Math.sin(time * 5) * 3, '255,190,230', 0.7, 2.5);
  const box = (col, a, b, w, h) => { c.fillStyle = col; c.fillRect(x + a, y + b, w, h); };
  box('#1c0f06', -24, -17, 48, 36); box('#a3243f', -21, -14, 42, 13); box('#c2334f', -21, 1, 42, 15);
  box('#ffd35a', -21, -2, 42, 4); box('#ffd35a', -21, -14, 5, 30); box('#ffd35a', 16, -14, 5, 30); box('#fff0b0', -21, -14, 42, 2);
  box('#ffd35a', -6, -6, 12, 13); box('#7ad8ff', -3, -3, 6, 7); box('#fff', -2, -2, 2, 2);
  c.fillStyle = '#ffd35a'; c.strokeStyle = '#1c0f06'; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 13, y - 18); c.lineTo(x - 15, y - 32); c.lineTo(x - 6, y - 25); c.lineTo(x, y - 36); c.lineTo(x + 6, y - 25); c.lineTo(x + 15, y - 32); c.lineTo(x + 13, y - 18); c.closePath(); c.stroke(); c.fill();
  box('#ff5a8a', -2, -24, 4, 4);
}
