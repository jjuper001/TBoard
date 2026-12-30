// 바다 판의 풍경: 바위·절벽·유적·석상을 길 양옆에 늘어놓고 소용돌이와 구름을 띄운다. 규칙에는 영향이 없다. DOM 없음
// 모형은 GLB(파일이 있으면 scene.js가 갈아 끼움)이고, 없으면 여기서 만든 간단한 것. 크기 1 = 32.6칸, 물에 닿는 높이가 0
import { Mesh } from '../../skies/js/models.js?v=b6a97c13';
const ROCK = ['#8f8ba8', '#6c6788', '#55506f']; const TOPC = ['#6fae4e', '#4f8f43', '#8cc45c']; const STONE = ['#b4b0be', '#8c879c']; const SAND = '#ecd8ac';
const rand = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** 모난 바위 기둥 하나. top = 꼭대기 색 */
function stack(m, x, z, r, h, seed, top = TOPC[seed % 3], sides = 7) {
  const ring = (y, k, j) => Array.from({ length: sides }, (_, i) => { const a = ((i + rand(seed + j) * 0.4) / sides) * Math.PI * 2; const q = r * k * (0.82 + rand(seed * 3 + i) * 0.34); return [x + Math.cos(a) * q, y + (j === 2 ? (rand(seed + i * 5) - 0.5) * h * 0.1 : 0), z + Math.sin(a) * q]; }); const rows = [ring(-13, 1.12, 0), ring(h * 0.45, 0.98, 1), ring(h, 0.76, 2)];
  for (let j = 0; j < 2; j++) for (let i = 0; i < sides; i++) { const n = (i + 1) % sides; m.quad(rows[j][n], rows[j][i], rows[j + 1][i], rows[j + 1][n], ROCK[(i * 2 + j + seed) % 3]); } const c = [x, h * 1.04, z]; for (let i = 0; i < sides; i++) m.tri(rows[2][(i + 1) % sides], rows[2][i], c, i % 3 ? top : TOPC[(seed + i) % 3]);
}
const make = (f) => { const m = new Mesh(); f(m); return m.data; };
export const PROPS = {
  rock_big: { reef: [[0, 0, 23]], data: () => make((m) => { stack(m, 0, 0, 19, 46, 3); stack(m, 17, 12, 9, 20, 5, ROCK[0]); stack(m, -16, 10, 8, 16, 8, ROCK[0]); }) },
  rock_mid: { reef: [[0, 0, 14]], data: () => make((m) => { stack(m, 0, 0, 11, 28, 11); stack(m, 9, 7, 6, 12, 14, ROCK[0]); }) },
  rock_small: { reef: [[0, 0, 7]], data: () => make((m) => { stack(m, 0, 0, 6, 10, 17, ROCK[0]); }) },
  cliff_a: { reef: [[-28, 4, 30], [26, 4, 30]], data: () => make((m) => { for (const [i, x, z, r, h] of [[1, -36, 2, 20, 42], [2, -12, -4, 22, 52], [3, 14, 0, 21, 46], [4, 38, -2, 19, 40], [6, -24, 18, 11, 26], [7, 6, 20, 12, 30], [9, 28, 18, 10, 22]]) stack(m, x, z, r, h, i); }) },
  cliff_b: { reef: [[-18, 0, 25], [18, 0, 27]], data: () => make((m) => { for (const [i, x, z, r, h] of [[12, -24, 0, 18, 44], [13, 2, -12, 18, 48], [15, 24, -2, 18, 38]]) stack(m, x, z, r, h, i); m.hull([[14, 13, 2.5, 0, SAND], [20, 17, 2.8, 0, SAND], [32, 9, 1.6, 0, SAND]], { sides: 8 }); }) },
  ruin_gate: { data: () => make((m) => { for (const x of [-15, 15]) { m.box([x, 4, 0], [7, 4, 6], STONE[1], STONE[0]); m.box([x, 20, 0], [4.4, 13, 4.4], STONE[1], STONE[0]); } m.box([-3, 35, 0], [20, 3.4, 5.6], STONE[1], STONE[0]); m.box([18, 4, 11], [6, 3, 4], STONE[1], STONE[0]); }) },
  shrine: { data: () => make((m) => { m.box([0, 3, 0], [10, 3, 10], STONE[1], STONE[0]); m.box([0, 9, 0], [7, 3, 7], STONE[1], STONE[0]); m.box([0, 21, 0], [4.4, 9, 4.4], STONE[1], STONE[0]); m.box([0, 32, 0], [6, 2, 6], STONE[1], TOPC[0]); }) },
  dragon_statue: { data: () => make((m) => { // 자리만 잡아 두는 석상: 받침, 굽은 목, 뿔 달린 머리
    m.box([0, 5, -4], [22, 5, 18], STONE[1], STONE[0]); const neck = [[0, 10, -14, 13], [0, 32, -16, 11], [0, 50, -8, 10], [0, 60, 6, 9]]; for (let i = 0; i + 1 < neck.length; i++) { const a = neck[i]; const b = neck[i + 1]; for (let k = 0; k < 3; k++) { const t = k / 3; m.box([0, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], [a[3] * (1 - t * 0.1), 5, a[3]], STONE[1], STONE[k % 2]); } }
    m.box([0, 62, 12], [10, 7, 11], STONE[1], STONE[0]); m.box([0, 58, 28], [6.4, 4.4, 9], STONE[1], STONE[0]); m.both((s) => { m.plate([[s * 6, 68, 8], [s * 20, 82, -14], [s * 9, 70, -4]], 1.6, [0, 1, 0], STONE[0], STONE[1]); m.plate([[s * 9, 62, 4], [s * 24, 66, -12], [s * 10, 58, -6]], 1.4, [0, 1, 0], STONE[0], STONE[1]); m.box([s * 8.6, 64, 18], [1.4, 1.6, 2.6], '#5cf0ff', '#5cf0ff'); }); }) },
};
export const cloudMesh = (seed) => make((m) => { const n = 20; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; const x = t * 128; const r = (6 + rand(seed * 7 + i) * 9) * (1.25 - Math.abs(t) * 1.5); const z = (rand(seed * 3 + i) - 0.5) * 44 * (1 - Math.abs(t)); const k = [-1, -0.75, -0.3, 0.3, 0.75, 1]; m.hull(k.map((q) => [z + q * r, Math.max(0.1, Math.sqrt(1 - q * q)) * r * 1.15, Math.max(0.1, Math.sqrt(1 - q * q)) * r * 0.6, 0, ['#ffffff', '#dfe6f6']]), { x, sides: 10 }); } });
const SEG = 74;
/** 앞뒤로 보이는 것. at = 카메라 자리, ahead·back = 앞뒤로 보이는 길이, wide = 화면이 넓은가 */
export function scenery(cam, ahead, back, wide) {
  const props = []; const swirls = []; const clouds = []; const first = Math.floor((cam.z - ahead) / SEG); const last = Math.ceil((cam.z + back) / SEG);
  for (let j = last; j >= first; j--) {
    const z = j * SEG; const r = (k) => rand(j * 13.7 + k * 3.1); const put = (name, x, dz, o = {}) => props.push({ name, x: cam.x0 + x, z: z + dz, yaw: (r(props.length % 17) - 0.5) * 0.5, scale: 1, ...o });
    for (const s of [-1, 1]) {
      const q = r(s + 5); const mouth = ((j % 11) + 11) % 11 === 5; if (mouth) { put('dragon_statue', s * 128, 0, { flip: s > 0, yaw: -s * 0.5, y: 30 }); put('cliff_a', s * 150, -6, { yaw: 0 }); }
      else if (q < 0.46) { put('cliff_a', s * (150 + r(s + 8) * 16), r(s + 9) * 20); if (r(s + 31) < 0.3) put('ruin_gate', s * 126, 26, { y: 2, reef: 18 }); } else if (q < 0.78) put('cliff_b', s * (146 + r(s + 10) * 12), r(s + 11) * 24); else { put('rock_big', s * (118 + r(s + 12) * 14), r(s + 13) * 30); if (r(s + 33) < 0.4) put('shrine', s * 96, -12, { reef: 13 }); }
      if (r(s + 14) < 0.42) put(r(s + 15) < 0.4 ? 'rock_big' : 'rock_mid', s * (88 + r(s + 16) * 26), 36, { scale: 0.75 + r(s + 17) * 0.35 }); if (r(s + 18) < 0.6) put('rock_small', s * (70 + r(s + 19) * 34), 52);
      if (wide) for (const x of [225, 300, 375]) put(r(x + s) < 0.6 ? 'cliff_a' : 'cliff_b', s * x, (r(x) - 0.5) * 30, { yaw: r(x + 1) - 0.5, scale: 1.1 }); if (r(s + 20) < 0.5) clouds.push({ x: cam.x0 + s * (165 + r(s + 21) * 40), y: 92 + r(s + 22) * 24, z: z + 20, seed: Math.floor(r(s + 23) * 3), scale: 0.8 + r(s + 24) * 0.5 });
    }
    if (((j % 5) + 5) % 5 === 2) swirls.push([cam.x0 + (r(40) - 0.5) * 80, z, 46 + r(41) * 16, 1]);
  }
  return { props, swirls, clouds };
}
