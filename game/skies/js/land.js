// 1945 FF의 땅: 섬·산·숲을 숫자로 만든다. 한 장(8192)이 이어져 되풀이된다. DOM·WebGL 없음
// 그리기(gl.js)와 부딪힘(sim.js)이 같은 숫자를 쓴다
export const SIZE = 1024; export const CELL = 8; export const TILE = SIZE * CELL; export const TOP = 430; export const TREE = 15; export const COAST = 260; /* 바닷가의 폭 */
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)); const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** 끝과 끝이 이어지는 부드러운 무작위. n = 한 바퀴에 들어가는 칸 수 */
function lattice(rnd, n) { const g = new Float32Array(n * n).map(() => rnd()); return (u, v) => { const x = u * n; const y = v * n; const i = Math.floor(x); const j = Math.floor(y); let a = x - i; let b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const i0 = i % n; const j0 = (j % n) * n; const i1 = (i0 + 1) % n; const j1 = ((j + 1) % n) * n; const p = g[j0 + i0]; const q = g[j1 + i0]; const s = p + (g[j0 + i1] - p) * a; return s + (q + (g[j1 + i1] - q) * a - s) * b; }; }
const fbm = (rnd, n, k) => { const list = Array.from({ length: k }, (_, i) => lattice(rnd, n << i)); return (u, v) => { let s = 0; let a = 0.5; let t = 0; for (const f of list) { s += f(u, v) * a; t += a; a *= 0.5; } return s / t; }; };

/** 칸마다 [높이(바다는 0 아래), 숲의 빽빽함 0~1(0.5면 나무 절반만 선다), 나무 빛깔 0~1, 땅의 얼룩 0~1] */
export function makeLand(seed = 7, size = SIZE, { high = 1, lift = 0, wood: lush = 1, flat = null } = {}) {
  const rnd = random(seed); const shape = fbm(rnd, 5, 6); const range = fbm(rnd, 9, 5); const wood = fbm(rnd, 14, 4); const hue = fbm(rnd, 11, 3); const spot = fbm(rnd, 40, 3); const grove = fbm(rnd, 52, 2); const data = new Float32Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = (i + 0.5) / size; const v = (j + 0.5) / size; const e = (shape(u, v) - 0.515) * 5; let h;
    if (e < 0) h = Math.max(-90, e * 95 - 1); else { const ridge = 1 - Math.abs(range(u, v) * 2 - 1); h = 2 + e * 46 + smooth(0.12, 0.75, e) * ridge ** 5 * 430; h *= 1 + (spot(u, v) - 0.5) * 1.1 * smooth(30, 190, h); }
    if (high !== 1 && h > 24) h = 24 + (h - 24) * high; // 위에서 보는 게임(strike)은 산을 낮게
    h += lift; if (flat) h = flat[0] + Math.max(-70, Math.min(190, h)) * flat[1]; // flat = [높이, 오르내림]: 물이 없는 너른 땅 (strike의 사막·설원·도시)
    // 270부터는 천천히 높아진다: 꼭대기가 잘려 평평해지지 않게
    const k = (j * size + i) * 4; data[k] = h < 270 ? h : 270 + (1 - Math.exp(-(h - 270) / 130)) * (TOP - TREE - 270); data[k + 1] = h < 5 ? 0 : smooth(0.40, 0.60, wood(u, v) * 0.6 + grove(u, v) * 0.4) * smooth(5, 14, h) * (1 - smooth(200, 285, h)) * lush; data[k + 2] = hue(u, v); data[k + 3] = spot(u, v);
  }
  // 가파른 비탈에는 나무가 드물다 (바위와 풀이 드러난다)
  const at = (i, j) => data[(((j + size) % size) * size + ((i + size) % size)) * 4]; const step = (TILE / size) * 2; for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const k = (j * size + i) * 4 + 1; if (data[k]) data[k] *= 1 - smooth(0.5, 0.95, Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / step); }
  return new Land(data, size);
}
export class Land {
  constructor(data, size) { this.data = data; this.size = size; }
  /** shore = 이 줄보다 앞(z가 작은 쪽)은 땅이 가라앉아 넓은 바다가 된다. gl.js의 land와 같은 식 (없으면 null) */
  shore = null;
  /** 이 줄보다 앞은 보스와 싸우는 빈 터: 풍경의 큰 것들을 놓지 않는다 (strike의 scenery.js. 없으면 null) */
  mouth = null;
  /** plain = 숫자면 바다가 되는 대신 이 높이의 너른 벌판이 된다 (나무도 없어진다) */
  plain = null;
  sunk(z) { return this.shore === null ? 0 : smooth(0, 1, (this.shore - z) / COAST); }
  read(x, z, k = 0) { const v = this.raw(x, z, k); const s = this.sunk(z); if (!s || k > 1) return v; if (this.plain === null) return k ? (s > 0.13 ? 0 : v) : v - s * 150; return k ? v * (1 - s) : v + (this.plain + clamp(v - this.plain, -60, 60) * 0.06 - v) * s; }
  raw(x, z, k) { const { data, size } = this; const c = TILE / size; const u = x / c - 0.5; const v = z / c - 0.5; const i = Math.floor(u); const j = Math.floor(v); const a = u - i; const b = v - j; const w = (n) => ((n % size) + size) % size; const at = (p, q) => data[(w(q) * size + w(p)) * 4 + k]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }
  /** 부딪히는 높이: 바다는 0, 숲은 나무 높이까지 */
  ground(x, z) { return Math.max(0, this.read(x, z)) + this.read(x, z, 1) * TREE; }
  water(x, z) { return this.read(x, z) < -10; }
}
/** 나무 꼭대기 무늬 두 장. 되풀이해서 깐다. d = [둥근 높이, 나무마다의 번호(0.8부터는 침엽수), 그 나무의 가운데까지 x·z(127 = 32칸)], turn = 빛을 받는 방향 x·z */
export const CANOPY = 512; export const CANOPY_TILE = 384;
export function makeCanopy(seed = 3) {
  const rnd = random(seed); const n = 27; const c = CANOPY / n; const list = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const id = rnd(); const pine = id > 0.8; const big = rnd(); list.push([(i + rnd() * 0.9) * c, (j + rnd() * 0.9) * c, c * (pine ? 0.42 + big * 0.2 : 0.46 + big * big * 0.5), id, pine ? 0.8 + rnd() * 0.2 : 0.6 + big * 0.36]); }
  const d = new Uint8Array(CANOPY * CANOPY * 4); for (let i = 0; i < d.length; i += 4) d.set([0, 100, 128, 128], i); const turn = new Uint8Array(CANOPY * CANOPY * 4).fill(128); const best = new Float32Array(CANOPY * CANOPY); const unit = CANOPY_TILE / CANOPY; const cut = (v) => Math.max(-1, Math.min(1, v));
  // 단풍나무는 큰 덩어리 하나에 작은 송이 여섯을 붙여 울퉁불퉁하게
  const lumps = []; for (const [x, y, r, id, tall] of list) { lumps.push([x, y, id > 0.8 ? r : r * 0.86, id, tall, x, y, r]); if (id <= 0.8) for (let i = 0; i < 7; i++) { const a = (i + rnd() * 0.8) * 0.9; const q = r * (0.42 + rnd() * 0.26); lumps.push([x + Math.cos(a) * q, y + Math.sin(a) * q, r * (0.36 + rnd() * 0.2), id, tall * (0.56 + rnd() * 0.34), x, y, r]); } }
  for (const [x, y, r, id, tall, X, Y, R] of lumps) for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) { const q = ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2) / (r * r); if (q >= 1) continue; const h = (id > 0.8 ? 1 - Math.sqrt(q) * 0.85 : 0.12 + 0.88 * Math.sqrt(1 - q)) * tall; const k = ((j + CANOPY) % CANOPY) * CANOPY + ((i + CANOPY) % CANOPY); if (h > best[k]) { best[k] = h; d.set([h * 255, id * 255, cut(((X - i - 0.5) * unit) / 32) * 127 + 128, cut(((Y - j - 0.5) * unit) / 32) * 127 + 128], k * 4); turn[k * 4] = (((i + 0.5 - x) / r) * 0.5 + cut((i + 0.5 - X) / R) * 0.5) * 127 + 128; turn[k * 4 + 1] = (((j + 0.5 - y) / r) * 0.5 + cut((j + 0.5 - Y) / R) * 0.5) * 127 + 128; } }
  return { d, turn };
}
