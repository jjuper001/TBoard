// 불 이펙트: 하얗게 타는 중심 → 노랑 → 주황 → 빨강으로 번지는 빛, 마법진, 튀는 불티. 그림 파일 없이 코드로만 그린다
// 빛은 겹칠수록 밝아지게(lighter) 그린다. 번지는 빛은 느려서 매번 만들지 않고 처음 한 번 작은 그림으로 만들어 둔다
const TAU = Math.PI * 2;
const rnd = (seed, i) => { const n = Math.sin(seed * 12.9 + i * 78.2) * 43758.5; return n - Math.floor(n); };
const HOT = ['#fffbe0', '#ffd95e', '#ffa526', '#ff5f14'];

let art = null;
function make(w, h, draw) { const el = Object.assign(document.createElement('canvas'), { width: w, height: h }); draw(el.getContext('2d')); return el; }
const glow = (stops) => make(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [at, col] of stops) g.addColorStop(at, col); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
/** 도트 불꽃 한 장. 위로 갈수록 가늘고 붉다 */
const tongue = (n) => make(14, 22, (c) => {
  for (let y = 0; y < 22; y++) for (let x = 0; x < 14; x++) {
    const up = (21 - y) / 21; const mid = 6.5 + Math.sin(up * 5 + n * 1.57) * 2.6 * up; const half = 6 * (1 - up) ** 0.75 * (0.75 + 0.35 * Math.sin(up * 9 + n * 2.1)) * (y > 19 ? 0.7 : 1);
    const d = Math.abs(x - mid) / Math.max(0.3, half); if (d > 1) continue;
    const heat = (1 - d) * 0.75 + (1 - up) * 0.45; c.fillStyle = heat > 1.02 ? HOT[0] : heat > 0.82 ? HOT[1] : heat > 0.52 ? '#ff9420' : heat > 0.3 ? HOT[3] : '#d93a10'; c.fillRect(x, y, 1, 1);
  }
});
/** 마법진: 두 겹 원, 눈금, 별 */
const circle = () => make(256, 256, (c) => {
  c.translate(128, 128); c.strokeStyle = '#ffcf70'; c.lineCap = 'round';
  for (const [r, w] of [[122, 3], [104, 2], [58, 1.6]]) { c.lineWidth = w; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); }
  c.lineWidth = 2; for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; const q = i % 3 ? 116 : 108; c.beginPath(); c.moveTo(Math.cos(a) * 121, Math.sin(a) * 121); c.lineTo(Math.cos(a) * q, Math.sin(a) * q); c.stroke(); }
  c.lineWidth = 2.4; c.beginPath(); for (let i = 0; i <= 7; i++) { const a = ((i * 3) / 7) * TAU; c.lineTo(Math.cos(a) * 103, Math.sin(a) * 103); } c.stroke();
});
const arts = () => (art ??= {
  white: glow([[0, 'rgba(255,255,240,1)'], [0.22, 'rgba(255,240,170,.95)'], [0.45, 'rgba(255,170,50,.55)'], [0.72, 'rgba(255,90,20,.18)'], [1, 'rgba(200,30,0,0)']]),
  ember: glow([[0, 'rgba(255,180,70,.85)'], [0.4, 'rgba(255,100,20,.5)'], [1, 'rgba(150,20,0,0)']]),
  smoke: glow([[0, 'rgba(70,55,55,.5)'], [0.6, 'rgba(60,48,50,.28)'], [1, 'rgba(50,40,45,0)']]),
  // 그을린 바닥: 밝은 풀밭·모래 위에서도 불빛이 제 색으로 보이게 먼저 어둡게 깐다
  scorch: glow([[0, 'rgba(38,12,6,.85)'], [0.55, 'rgba(48,16,8,.6)'], [1, 'rgba(50,20,10,0)']]),
  pillar: glow([[0, 'rgba(255,252,225,1)'], [0.35, 'rgba(255,225,120,.95)'], [0.65, 'rgba(255,130,30,.7)'], [1, 'rgba(230,50,0,0)']]),
  tongues: [0, 1, 2, 3].map(tongue), circle: circle(),
});
function spot(c, im, x, y, r, a) { if (a <= 0.01 || r <= 0.5) return; c.globalAlpha = Math.min(1, a); c.drawImage(im, x - r, y - r, r * 2, r * 2); }
function flame(c, x, y, scale, a, frame) { const im = arts().tongues[frame & 3]; if (a <= 0.01) return; c.globalAlpha = Math.min(1, a); c.drawImage(im, x - 7 * scale, y - 20 * scale, 14 * scale, 22 * scale); }
function rune(c, x, y, r, turn, a) { if (a <= 0.01) return; c.save(); c.translate(x, y); c.rotate(turn); c.globalAlpha = Math.min(1, a); c.imageSmoothingEnabled = true; c.drawImage(arts().circle, -r, -r, r * 2, r * 2); c.restore(); }
/** 사방으로 튀는 불티. 빠를수록 길고, 식으면서 붉어진다 */
function sparks(c, seed, k, x, y, n, reach) {
  const out = 1 - (1 - k) ** 2.4; c.globalAlpha = Math.min(1, (1 - k) * 2.2);
  for (let i = 0; i < n; i++) {
    const a = rnd(seed, i) * TAU; const far = reach * (0.45 + 0.75 * rnd(seed, i + 40)); const d = far * out; const len = far * 0.2 * (1 - k); const ux = Math.cos(a); const uy = Math.sin(a);
    c.fillStyle = HOT[Math.min(3, Math.floor(k * 3 + rnd(seed, i + 70) * 1.6))]; const s = 1.6 + 1.8 * rnd(seed, i + 90); const lift = 16 * k * k;
    for (let j = 0; j < 2; j++) c.fillRect(x + ux * (d - len * j) - s / 2, y + uy * (d - len * j) - lift - s / 2, s, s);
  }
}

/** 터지는 불이 보이는 시간(초). 큰 것일수록 오래 */
export const boomLife = (r) => (r >= 80 ? 0.85 : 0.5);
/** 터지는 불. busy = 한꺼번에 많이 터지는 중이라 간단히 */
export function drawBoom(c, f, k, busy = false) {
  const { x, y, r, seed } = f; const A = arts(); const big = r >= 80; const hot = Math.max(0, 1 - k * (big ? 2.4 : 2)); const fade = 1 - k * k;
  c.save(); spot(c, A.scorch, x, y, r * 1.2, fade * (big ? 0.95 : 0.8));
  if (!busy && k > 0.25) for (let i = 0; i < (big ? 6 : 2); i++) { const a = rnd(seed, i + 7) * TAU; spot(c, A.smoke, x + Math.cos(a) * r * 0.6 * k, y + Math.sin(a) * r * 0.5 * k - k * 30, r * (0.35 + 0.3 * k), Math.sin(k * Math.PI) * 0.8); }
  if (big) rune(c, x, y, r * (0.75 + 0.35 * Math.min(1, k * 3)), seed + k * 1.6, Math.min(1, (1 - k) * 2.4));
  c.globalCompositeOperation = 'lighter'; spot(c, A.ember, x, y, r * (1 + 0.3 * k), (1 - k) * 0.95);
  if (big) for (let i = 0; i < 5; i++) for (let j = busy ? 2 : 0; j < 4; j++) { // 소용돌이치는 불길 다섯 갈래
    const q = j / 3; const a = (i / 5) * TAU + seed - k * 3.4 + q * 1.5; const d = r * (0.18 + 0.8 * q) * Math.min(1, 0.35 + k * 1.6); spot(c, q < 0.5 ? A.white : A.ember, x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.38 - 0.18 * q) * (1 - k * 0.4), (1 - k) * 0.85);
  }
  c.globalCompositeOperation = 'source-over';
  for (let i = 0, n = busy ? 3 : big ? 12 : 6; i < n; i++) { const a = (i / n) * TAU + seed; const d = r * (big ? 0.6 : 0.42) * (0.7 + 0.5 * k); flame(c, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8 + 7, (big ? 2.1 : 1.35) * Math.sin(Math.min(1, 0.15 + k * 1.05) * Math.PI) * (0.8 + 0.4 * rnd(seed, i)), 1.4 * (1 - k * 0.6), Math.floor(k * 14) + i); }
  if (big && k < 0.6) { // 솟는 불기둥: 옅어지지 않고 가늘어지며 사라진다
    const t = k / 0.6; const h = r * 1.5 * Math.sin((0.15 + t * 0.85) * Math.PI) ** 0.6; const w = r * 0.36 * (1 - t ** 1.5) * (1 + Math.sin(k * 60) * 0.1);
    c.globalAlpha = 1; c.drawImage(A.pillar, x - w, y - h, w * 2, h * 1.25); for (let i = 0; i < 4; i++) flame(c, x + (i - 1.5) * w * 0.5, y - h * (0.45 + 0.13 * (i % 3)), 1.9 * (1 - t), 1, Math.floor(k * 16) + i);
  }
  c.globalCompositeOperation = 'lighter';
  spot(c, A.white, x, y, r * (0.6 + 0.4 * Math.min(1, k * 6)), hot); spot(c, A.white, x, y, r * 0.55 * (1 - k * 0.6), (1 - k) * 1.2);
  c.globalCompositeOperation = 'source-over';
  sparks(c, seed, k, x, y, busy ? 5 : big ? 34 : 14, r * (big ? 1.5 : 1.35));
  c.globalAlpha = (1 - k) ** 1.4; c.strokeStyle = k < 0.35 ? '#ffe9b0' : '#ff9a3c'; c.lineWidth = (big ? 4 : 2.2) * (1 - k) + 0.5; c.beginPath(); c.arc(x, y, r * (0.45 + 0.65 * Math.sqrt(k)), 0, TAU); c.stroke();
  c.restore();
}

/** 날아가는 불덩이. path = 지나온 자리들(옛것부터) */
export function drawFireball(c, x, y, size, path, time) {
  const A = arts(); c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < path.length; i++) { const q = (i + 1) / path.length; const p = path[i]; const j = Math.sin(time * 40 + i * 2) * size * 0.12; spot(c, A.ember, p.x + j, p.y - j, size * (0.45 + 0.75 * q), 0.6 * q); if (i % 2 === 0) { c.globalAlpha = q; c.fillStyle = HOT[3 - Math.floor(q * 2.9)]; c.fillRect(p.x + Math.sin(i * 9 + time * 12) * size * 0.8, p.y - (1 - q) * 10, 2, 2); } }
  spot(c, A.ember, x, y, size * 2.3, 0.75); spot(c, A.white, x, y, size * (1.25 + Math.sin(time * 34) * 0.1), 1); spot(c, A.white, x, y, size * 0.7, 1);
  c.restore();
}

/** 땅에서 타는 불. a = 진하기 */
export function drawBurning(c, z, a, time, many = false) {
  const A = arts(); c.save(); spot(c, A.scorch, z.x, z.y, z.r * 1.15, a * (many ? 0.5 : 0.9)); c.globalCompositeOperation = 'lighter';
  spot(c, A.ember, z.x, z.y, z.r * 1.25, (many ? 0.45 : 1) * a * (0.62 + Math.sin(time * 9 + z.max) * 0.08));
  c.globalCompositeOperation = 'source-over'; const n = many ? 4 : Math.max(5, Math.min(12, Math.round(z.r / 6))); const seed = (z.id ?? 1) % 97;
  const list = Array.from({ length: n }, (_, i) => { const t = (i / n) * TAU + seed; const d = z.r * (i % 3 ? 0.72 : 0.28); return [z.x + Math.cos(t) * d, z.y + Math.sin(t) * d, i]; }).sort((p, q) => p[1] - q[1]);
  for (const [x, y, i] of list) flame(c, x, y + 5, (1 + 0.45 * rnd(seed, i)) * (0.9 + 0.18 * Math.sin(time * 11 + i * 2)), a * 1.6, Math.floor(time * 10) + i);
  c.globalCompositeOperation = 'lighter'; c.fillStyle = HOT[1]; for (let i = 0; i < (many ? 1 : 4); i++) { const q = (time * 0.9 + rnd(seed, i + 3)) % 1; c.globalAlpha = a * (1 - q); c.fillRect(z.x + (rnd(seed, i + 20) - 0.5) * z.r * 1.4 + Math.sin(time * 5 + i) * 3, z.y - q * 34, 2, 2); }
  c.restore();
}

/** 땅에 놓인 폭발 룬 아래의 작은 마법진 */
export function drawRune(c, x, y, r, time) {
  c.save(); spot(c, arts().scorch, x, y, r * 1.3, 0.8); spot(c, arts().ember, x, y, r * 1.3, 0.5 + Math.sin(time * 6 + x) * 0.2); rune(c, x, y, r, time * 1.3 + x, 0.85); c.restore();
}

/** 떨어지는 운석: 땅의 마법진이 차오르고 불덩이가 비스듬히 내려온다 */
export function drawMeteor(c, f, k, time) {
  const A = arts(); c.save(); spot(c, A.scorch, f.x, f.y, f.r * 1.15, Math.min(0.8, k * 2));
  rune(c, f.x, f.y, f.r * (0.6 + 0.4 * Math.min(1, k * 2.5)), time * 1.4, 0.35 + k * 0.65); spot(c, A.ember, f.x, f.y, f.r * k, 0.9 * k); c.restore();
  const q = 1 - k * k; const at = (n) => ({ x: f.x - 170 * (q + n * 0.05), y: f.y - 470 * (q + n * 0.05) });
  const ball = at(0); drawFireball(c, ball.x, ball.y, 30, [9, 8, 7, 6, 5, 4, 3, 2, 1].map(at), time);
}
