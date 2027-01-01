// 1945 FFR의 나무: 땅(land.js)의 숲 지도를 따라 한 그루씩 세운다. 자리는 땅의 번호로 정해져 늘 같다. DOM·WebGL 없음
import { sphere } from '../../survivor3d/js/gl.js?v=a870e0e0';
const rand = (x, z, k) => { const n = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return n - Math.floor(n); };
/** 잎이 무성한 나무. 너비 1, 높이 1.8쯤. many = 잎 덩이의 수(먼 나무는 1) */
export function broad(cols, rows, many = 6) {
  const s = sphere(cols, rows); const n = s.base.length / 3; const d = new Float32Array(s.base.length * many); const index = new Uint16Array(s.index.length * many);
  for (let k = 0; k < many; k++) {
    const a = k * 2.4; const top = k === 0; const r = many === 1 ? 1 : top ? 0.68 : 0.44 + rand(k, 2, 1) * 0.2; const far = top ? 0 : 0.5 + rand(k, 5, 2) * 0.14; const y = many === 1 ? 0.85 : top ? 1.06 : 0.5 + rand(k, 7, 3) * 0.55;
    for (let i = 0; i < n; i++) { const v = [s.base[i * 3], s.base[i * 3 + 1], s.base[i * 3 + 2]]; const q = r * (0.86 + 0.3 * rand(Math.round(v[0] * 9), Math.round(v[2] * 9) + k * 13, Math.round(v[1] * 9))); d.set([v[0] * q + Math.cos(a) * far, y + v[1] * q * 0.92, v[2] * q + Math.sin(a) * far], (k * n + i) * 3); } for (let i = 0; i < s.index.length; i++) index[k * s.index.length + i] = s.index[i] + k * n;
  } return { base: d, dim: 3, index };
}
/** 바늘잎나무: 들쭉날쭉한 원뿔 넷 */
export function pine() {
  const v = []; const i = []; const N = 14; for (let t = 0; t < 4; t++) { const y = 0.25 + t * 0.55; const r = 0.86 * (1 - t * 0.21); const tip = v.length / 3; v.push(0, y + 1.05 - t * 0.08, 0); for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2 + t * 0.4; const q = r * (k % 2 ? 1 : 0.62); v.push(Math.cos(a) * q, y - (k % 2 ? 0.12 : 0), Math.sin(a) * q); } for (let k = 0; k < N; k++) i.push(tip, tip + 1 + ((k + 1) % N), tip + 1 + k); } return { base: new Float32Array(v), dim: 3, index: new Uint16Array(i) };
}
export const CHUNK = 126; const SPOTS = 12; const GAP = CHUNK / SPOTS;
export class Forest {
  constructor() { this.clear(); }
  clear() { this.chunks = new Map(); this.key = ''; }
  /** 땅 한 칸의 나무들: [x, 높이, z, 크기, 서는 데 필요한 빽빽함, 빛깔, 바늘잎?, 무늬, 높이 배율, 숲의 빽빽함] */
  chunk(land, i, j, look) {
    const id = `${i},${j}`; let c = this.chunks.get(id); if (c) return c; c = []; const raw = (x, z, k) => land.raw(x, z, k); const pines = look.pines ?? (look.white ? 1 : look.rain ? 0.6 : 0.16);
    for (let b = 0; b < SPOTS; b++) for (let a = 0; a < SPOTS; a++) { const X = i * SPOTS + a; const Z = j * SPOTS + b; const x = (X + 0.1 + rand(X, Z, 1) * 0.8) * GAP; const z = (Z + 0.1 + rand(X, Z, 2) * 0.8) * GAP; const g = raw(x, z, 1); const need = 0.08 + rand(X, Z, 3) * 0.7; if (g < need) continue; const sharp = rand(X, Z, 4) < pines; c.push([x, raw(x, z, 0), z, sharp ? 4.6 + rand(X, Z, 5) * 2.4 : 4.6 + rand(X, Z, 5) ** 1.6 * 4.2, need, Math.max(0, Math.min(1, raw(x, z, 2) * 0.75 + rand(X, Z, 6) * 0.45 - 0.1)), sharp, rand(X, Z, 7) * 9, sharp ? 1.15 + rand(X, Z, 8) * 0.5 : 0.85 + rand(X, Z, 8) * 0.35, g]); }
    if (this.chunks.size > 900) this.chunks.clear(); this.chunks.set(id, c); return c;
  }
  /** 보이는 나무들. fresh = 지난번과 달라졌나. a·b = 가까운 것과 먼 것, c = 바늘잎 */
  near(land, cam, top, far, look) {
    const { e, f } = cam; const list = []; const I = Math.floor(e[0] / CHUNK); const J = Math.floor(e[2] / CHUNK); const n = Math.ceil(far / CHUNK); const wide = top ? 2 : n; for (let j = J - n; j <= J + n; j++) for (let i = I - wide; i <= I + wide; i++) { const x = (i + 0.5) * CHUNK - e[0]; const z = (j + 0.5) * CHUNK - e[2]; const d = Math.hypot(x, z); if (d > far) continue; if (!top) { const go = x * f[0] + z * f[2]; const l = Math.hypot(f[0], f[2]) || 1; if (go / l < -CHUNK * 1.6) continue; if (d > CHUNK * 3 && go / l < d * 0.25) continue; } list.push([i, j, d]); }
    const key = `${land.seedId ?? ''}${land.shore}|${land.plain}|${list.map((o) => `${o[0]},${o[1]},${o[2] < 380 ? 1 : 0}`).join(';')}`; if (key === this.key) return { ...this.last, fresh: false }; this.key = key; const out = { a: [], b: [], c: [] };
    for (const [i, j, d] of list) for (const t of this.chunk(land, i, j, look)) { const s = land.sunk(t[2]); if (t[9] * (1 - s) < t[4] || s > 0.5) continue; const y = s ? land.read(t[0], t[2]) : t[1]; if (y < 4 && !(look.floor === 'none')) continue; (t[6] ? out.c : top || d < 380 ? out.a : out.b).push(t[0], y - 1.5, t[2], t[3], t[7], t[5], t[7], t[8]); }
    this.last = out; return { ...out, fresh: true };
  }
}
