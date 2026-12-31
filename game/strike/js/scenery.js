// 2~11판의 풍경: 받은 무대 모형(img/mdl/stage*.mdl)을 길을 따라 끝없이 늘어놓는다. 자리는 판과 칸 번호로 정해져 늘 같다. 규칙에는 영향이 없다. DOM 없음
import { Mesh } from '../../skies/js/models.js?v=e3136111';
import { SIZES } from './forms.js?v=e3136111';
import { bend, slope } from './stages.js?v=e3136111';
export const UNIT = 32.6; const rand = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }; const make = (f) => { const m = new Mesh(); f(m); return m.data; };
export const cloudMesh = (seed) => make((m) => { const n = 20; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; const x = t * 128; const r = (6 + rand(seed * 7 + i) * 9) * (1.25 - Math.abs(t) * 1.5); const z = (rand(seed * 3 + i) - 0.5) * 44 * (1 - Math.abs(t)); const k = [-1, -0.75, -0.3, 0.3, 0.75, 1]; m.hull(k.map((q) => [z + q * r, Math.max(0.1, Math.sqrt(1 - q * q)) * r * 1.15, Math.max(0.1, Math.sqrt(1 - q * q)) * r * 0.6, 0, ['#ffffff', '#dfe6f6']]), { x, sides: 10 }); } });

/** 5판 빌딩 숲: 네거리(2×2)와 도로(1×2)를 이어 붙이고 그 사이를 빌딩으로 빈틈없이 채운다. 칸 하나 = 가로 네거리 + 도로 한 조각, 세로 네거리 + 도로 세 조각 */
const BIG = 1.5 * UNIT; const CROSS = 2 * BIG; const BLOCK = { x: CROSS * 2, z: CROSS * 4 }; const ROADY = 5;
function city({ x0, z, t }, ahead, back, half, mouth) {
  const PLAZA = 118; /* 보스와 싸우는 광장의 절반 너비: 이 안에는 빌딩이 없다 */ const props = []; const put = (name, x, Z, o = {}) => props.push({ name, x: x0 + x, y: ROADY, z: Z, yaw: 0, scale: BIG, kit: true, wide: 36, ...o }); const cols = Math.ceil((half + 40) / BLOCK.x); const near = (Z, r) => Z > z - ahead - r && Z < z + back + r;
  for (let j = Math.ceil((z + back) / BLOCK.z); j >= Math.floor((z - ahead) / BLOCK.z) - 1; j--) for (let i = -cols; i <= cols; i++) {
    const X = i * BLOCK.x; const Z = j * BLOCK.z; if (near(Z, CROSS)) { put('road_cross', X, Z, { flat: true }); put('road_straight', X + CROSS, Z, { flat: true, yaw: Math.PI / 2 }); } for (let k = 1; k <= 3; k++) if (near(Z + k * CROSS, CROSS)) put('road_straight', X, Z + k * CROSS, { flat: true });
    // 네 줄 × 두 칸의 빌딩. 같은 것이 나란히 서지 않게
    for (let a = 0; a < 2; a++) for (let b = 0; b < 4; b++) { const bz = Z + BIG * 0.5 + (BLOCK.z - BIG) * ((b + 0.5) / 4); const X0 = X + BIG * 0.5 + (BLOCK.x - BIG) * ((a + 0.5) / 2); if (!near(bz, 60) || (bz < mouth && Math.abs(X0) < PLAZA)) continue; const r = (k) => rand(j * 31.7 + i * 7.3 + a * 3.1 + b * 1.7 + k * 5.9); const n = 1 + ((Math.floor(r(1) * 4) * 2 + a + b * 3 + j * 5 + i * 3) % 8 + 8) % 8; put(`tower_${n}`, X0, bz, { scale: BIG * (0.93 + r(2) * 0.05), tall: (0.8 + r(3) * 0.22) * (bz < mouth ? 0.55 : 1), /* 광장 둘레는 낮은 건물: 옆으로 돌 때 앞을 안 가리게 */ yaw: Math.floor(r(4) * 4) * Math.PI / 2 }); }
  }
  // 달리는 자동차: 오른쪽 길은 앞으로, 왼쪽 길은 뒤로. 가로 길에도
  const L = 1700; for (let i = 0; i < 26; i++) { const s = i % 2 ? 1 : -1; const go = 55 + rand(i) * 60; const Z = z - ahead + ((((rand(i + 40) * L - s * t * go - z) % L) + L) % L); if (Z < z + back && (Z > mouth || i % 3 !== 1)) put(`car_${(i % 3) + 1}`, ((i % 3) - 1) * BLOCK.x + s * BIG * 0.2, Z, { y: ROADY + 2.6, yaw: s > 0 ? Math.PI : 0, flat: true, scale: BIG * 1.15 }); }
  for (let j = Math.ceil((z + back) / BLOCK.z); j >= Math.floor((z - ahead) / BLOCK.z); j--) for (let k = 0; k < 3; k++) { const s = k % 2 ? 1 : -1; const W = BLOCK.x * 3; const x = ((((rand(j * 3 + k) * W + s * t * 62) % W) + W) % W) - W / 2; if (j * BLOCK.z > mouth || Math.abs(x) > PLAZA) put(`car_${k + 1}`, x, j * BLOCK.z + s * BIG * 0.2, { y: ROADY + 2.6, yaw: (s * Math.PI) / 2, flat: true, scale: BIG * 1.15 }); }
  return { props, swirls: [], clouds: [] };
}

/** 앞뒤로 보이는 것. cam = { x0, z, t }, ahead·back = 앞뒤로 보이는 길이, half = 옆으로 보이는 절반 */
export function scenery(plan, land, cam, ahead, back, half) {
  const { scene } = plan; if (scene.city) return city(cam, ahead, back, half, (land.mouth ?? -1e9) - 40); const props = []; const swirls = []; const clouds = []; const { step } = scene; const size = SIZES[scene.kit]; const mod = (a, n) => ((a % n) + n) % n; const mid0 = (z) => (cam.base ?? cam.x0) + bend(plan, z); // 길의 가운데
  const put = (name, x, z, scale, o = {}) => { const X = mid0(z) + x; const wide = (size[name]?.[0] ?? 1) * scale * UNIT; const y = scene.float !== undefined ? scene.float + rand(X * 0.7 + z) * 26 : o.wet ? 0 : Math.max(0, land.read(X, z)); props.push({ name, x: X, y, z, scale: scale * UNIT, yaw: 0, kit: true, wide, reef: o.wet || y < 2 ? wide * 0.8 : 0, ...o }); };
  for (let j = Math.ceil((cam.z + back) / step); j >= Math.floor((cam.z - ahead) / step); j--) {
    const Z = j * step; const r = (k) => rand(j * 13.7 + k * 3.1 + plan.id * 71); let mid = false; let left = false; let right = false; const cloud = (s, q) => { if (scene.clouds && q(40) < scene.clouds) clouds.push({ x: mid0(Z) + s * (90 + q(41) * (half + 20)), y: 96 + q(42) * 26, z: Z + 20, seed: Math.floor(q(43) * 3), scale: 0.8 + q(44) * 0.6 }); };
    // 보스와 싸우는 터(land.mouth 앞쪽)에는 가운데에 아무것도 놓지 않는다. 자리로 정하므로 보스가 움직여도 생기거나 사라지지 않는다. 넓은 터(plan.open)에는 절벽도 없고, 들어서는 곳에 큰 것 둘이 문처럼 선다. 하늘의 터에는 보스보다 훨씬 낮은 작은 섬만 남긴다
    const mouth = (land.mouth ?? -1e9) - 40; const field = Z < mouth; if (field && plan.open) { // 넓은 터: 큰 것은 보스와 우리가 둘레를 돌아도 닿지 않는 먼 곳에만(scene.far). 선로 옆은 열차에서 떨어진 곳에
      for (const s of [-1, 1]) { const q = (k) => r(k + (s > 0 ? 50 : 0)); if (plan.id === 2) cloud(s, q); if (scene.far) for (let n = 0; n < 3; n++) { const x = scene.far * (1 + n * 0.42 + q(80 + n) * 0.3); if (x > half + 160) break; const l = scene.small ? scene.mid.filter((o) => scene.small.includes(o[0])) : scene.mid; const m = l[Math.floor(q(84 + n) * l.length)]; put(m[0], s * x, Z + (q(88 + n) - 0.5) * step, m[2] * (0.9 + q(92 + n) * 0.5), { yaw: q(96 + n) * 6.28 }); } } continue; } if (field && scene.float !== undefined) { for (const s of [-1, 1]) { const q = (k) => r(k + (s > 0 ? 50 : 0)); cloud(s, q); if (scene.low && q(80) < 0.6) put(scene.low, s * (50 + q(81) * 150), Z + (q(82) - 0.5) * step, 1.5, { yaw: q(83) * 6.28, y: 4 + q(84) * 14 }); } continue; } else if (Z - step < mouth && scene.gate) { for (const s of [-1, 1]) put(scene.gate, s * 104, Z, 1.8, { yaw: s * 0.35, big: true }); mid = left = right = true; }
    for (const [name, every, x, scale] of field ? [] : scene.big ?? []) { if (mod(j, every) !== Math.floor(every / 2)) continue; const s = x === 0 ? 0 : mod(Math.floor(j / every), 2) ? 1 : -1; if ((s === 0 && mid) || (s < 0 && left) || (s > 0 && right)) continue; const X = x < 0 ? x * -s : x * s; put(name, X, Z, scale, { yaw: Math.abs(x) > 90 && !scene.float ? -s * 0.5 : Math.atan(slope(plan, Z)), big: true }); if (s === 0) mid = left = right = true; else if (s < 0) left = true; else right = true; }
    for (const s of [-1, 1]) {
      const q = (k) => r(k + (s > 0 ? 50 : 0)); if (scene.walls) for (let x = scene.wall + (field ? 30 : 0); x < half + 150; x += 118) put(scene.walls[Math.floor(q(x) * scene.walls.length)], s * (x + q(x + 1) * 12), Z + (q(x + 2) - 0.5) * 20, scene.scale * (0.94 + q(x + 3) * 0.16), { yaw: -s * Math.PI * 0.5 + (q(x + 4) - 0.5) * 0.24, wall: true });
      if (s < 0 ? left : right) { cloud(s, q); continue; } const inner = scene.line || scene.big?.some(([, , x]) => x === 0) ? 46 : 30; const outer = (scene.wall ?? half + 40) - (scene.walls ? 62 : 0); const spots = [[inner + (outer - inner) * (0.62 + q(3) * 0.38), -step * 0.22], [inner + (outer - inner) * q(4) * 0.5, step * 0.26]]; if (!scene.walls && half > 200) spots.push([outer * (0.5 + q(5) * 0.5), step * 0.45]);
      spots.forEach(([x, dz], n) => { let pick = q(10 + n) * scene.mid.reduce((a, m) => a + m[1], 0) * 1.55; const m = scene.mid.find((o) => (pick -= o[1]) <= 0); if (!m) return; const small = (size[m[0]]?.[0] ?? 1) < 0.6; if (!small && n && scene.walls && (size[m[0]]?.[0] ?? 1) > 1.1) return; put(m[0], s * x, Z + dz, m[2] * (0.88 + q(20 + n) * 0.28), { yaw: small || /rock|pine|maple|island|asteroid|moon|crystal$/.test(m[0]) ? q(30 + n) * 6.28 : (q(30 + n) - 0.5) * 0.3, wet: !!m[3] }); });
      cloud(s, q);
    }
    if (scene.swirl && !field && mod(j, scene.swirl) === 2) swirls.push([mid0(Z) + (r(60) - 0.5) * 90, Z, 46 + r(61) * 18, 1]);
  }
  if (scene.line) { const [name, long, scale, broad = 1] = scene.line; const L = long * scale * UNIT * 0.985; for (let j = Math.ceil((cam.z + back) / L); j >= Math.floor((cam.z - ahead) / L); j--) props.push({ name, x: mid0(j * L), y: 30, z: j * L, scale: scale * UNIT, broad, yaw: Math.PI / 2 + Math.atan(slope(plan, j * L)), kit: true, wide: 20, line: true, reef: 0 }); }
  return { props, swirls, clouds };
}
