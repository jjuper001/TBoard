// 노을 비행단의 땅: 섬·산·숲을 숫자로 만든다. 한 장(8192)이 이어져 되풀이된다. DOM·WebGL 없음
// 그리기(gl.js)와 부딪힘(sim.js)이 같은 숫자를 쓴다
export const SIZE = 1024; export const CELL = 8; export const TILE = SIZE * CELL; export const TOP = 430; export const TREE = 13;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)); const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** 끝과 끝이 이어지는 부드러운 무작위. n = 한 바퀴에 들어가는 칸 수 */
function lattice(rnd, n) { const g = new Float32Array(n * n).map(() => rnd()); return (u, v) => { const x = u * n; const y = v * n; const i = Math.floor(x); const j = Math.floor(y); let a = x - i; let b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const i0 = i % n; const j0 = (j % n) * n; const i1 = (i0 + 1) % n; const j1 = ((j + 1) % n) * n; const p = g[j0 + i0]; const q = g[j1 + i0]; const s = p + (g[j0 + i1] - p) * a; return s + (q + (g[j1 + i1] - q) * a - s) * b; }; }
const fbm = (rnd, n, k) => { const list = Array.from({ length: k }, (_, i) => lattice(rnd, n << i)); return (u, v) => { let s = 0; let a = 0.5; let t = 0; for (const f of list) { s += f(u, v) * a; t += a; a *= 0.5; } return s / t; }; };

/** 칸마다 [높이(바다는 0 아래), 숲 0~1, 나무 빛깔 0~1, 땅의 얼룩 0~1] */
export function makeLand(seed = 7, size = SIZE) {
  const rnd = random(seed); const shape = fbm(rnd, 5, 6); const range = fbm(rnd, 9, 5); const wood = fbm(rnd, 14, 4); const hue = fbm(rnd, 11, 3); const spot = fbm(rnd, 40, 3); const data = new Float32Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = (i + 0.5) / size; const v = (j + 0.5) / size; const e = (shape(u, v) - 0.515) * 5; let h;
    if (e < 0) h = Math.max(-90, e * 95 - 1); else { const ridge = 1 - Math.abs(range(u, v) * 2 - 1); h = 2 + e * 46 + smooth(0.12, 0.75, e) * ridge ** 5 * 430; }
    const k = (j * size + i) * 4; data[k] = Math.min(TOP - TREE, h); data[k + 1] = h < 5 ? 0 : smooth(0.42, 0.48, wood(u, v)) * smooth(5, 12, h) * (1 - smooth(190, 260, h)); data[k + 2] = hue(u, v); data[k + 3] = spot(u, v);
  }
  return new Land(data, size);
}
export class Land {
  constructor(data, size) { this.data = data; this.size = size; }
  read(x, z, k = 0) { const { data, size } = this; const c = TILE / size; const u = x / c - 0.5; const v = z / c - 0.5; const i = Math.floor(u); const j = Math.floor(v); const a = u - i; const b = v - j; const w = (n) => ((n % size) + size) % size; const at = (p, q) => data[(w(q) * size + w(p)) * 4 + k]; return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b; }
  /** 부딪히는 높이: 바다는 0, 숲은 나무 높이까지 */
  ground(x, z) { return Math.max(0, this.read(x, z)) + this.read(x, z, 1) * TREE; }
  water(x, z) { return this.read(x, z) < -10; }
}
/** 나무 꼭대기 무늬 한 장: [둥근 높이, 나무마다의 번호]. 되풀이해서 깐다 */
export const CANOPY = 256; export const CANOPY_TILE = 384;
export function makeCanopy(seed = 3) {
  const rnd = random(seed); const n = 23; const c = CANOPY / n; const list = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) list.push([(i + rnd() * 0.9) * c, (j + rnd() * 0.9) * c, c * (0.5 + rnd() * 0.42), rnd(), 0.72 + rnd() * 0.28]);
  const d = new Uint8Array(CANOPY * CANOPY * 4); const best = new Float32Array(CANOPY * CANOPY);
  for (const [x, y, r, id, tall] of list) for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) { const q = ((i + 0.5 - x) ** 2 + (j + 0.5 - y) ** 2) / (r * r); if (q >= 1) continue; const h = Math.sqrt(1 - q) * tall; const k = ((j + CANOPY) % CANOPY) * CANOPY + ((i + CANOPY) % CANOPY); if (h > best[k]) { best[k] = h; d.set([h * 255, id * 255, 0, 255], k * 4); } }
  return d;
}
