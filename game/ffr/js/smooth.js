// 받은 모형은 면마다 각져 있다. 이어진 면끼리 꺾인 각이 작으면 빛을 받는 방향을 부드럽게 이어 진짜 금속판처럼 보이게 한다. DOM 없음
/**
 * @param {Float32Array} d 점 하나 = [자리 3, 방향 3, 색 3], 셋이 한 면
 * @param {number} crease 이보다 많이 꺾이면(cos) 모서리를 살린다
 * @returns {Float32Array} 방향만 바꾼 새 배열
 */
export function soften(d, crease = 0.72) {
  const n = d.length / 9; const out = Float32Array.from(d); if (!n) return out;
  const lo = [1e9, 1e9, 1e9]; const hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < d.length; i += 9) for (let k = 0; k < 3; k++) { if (d[i + k] < lo[k]) lo[k] = d[i + k]; if (d[i + k] > hi[k]) hi[k] = d[i + k]; }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1; const q = 60000 / size; // 같은 자리인지 보는 눈금
  const face = new Float32Array(n); const first = new Map(); const next = new Int32Array(n).fill(-1); // 면마다의 방향(넓이만큼 무겁게)은 N에
  const N = new Float32Array(n * 3); const U = new Float32Array(n * 3);
  for (let t = 0; t + 2 < n; t += 3) {
    const a = t * 9; const b = a + 9; const c = a + 18; const ax = d[b] - d[a]; const ay = d[b + 1] - d[a + 1]; const az = d[b + 2] - d[a + 2]; const bx = d[c] - d[a]; const by = d[c + 1] - d[a + 1]; const bz = d[c + 2] - d[a + 2];
    let x = ay * bz - az * by; let y = az * bx - ax * bz; let z = ax * by - ay * bx; const l = Math.hypot(x, y, z); if (x * d[a + 3] + y * d[a + 4] + z * d[a + 5] < 0) { x = -x; y = -y; z = -z; } // 적힌 방향 쪽이 앞
    for (let k = 0; k < 3; k++) { const i = (t + k) * 3; const s = l || 1; N[i] = x; N[i + 1] = y; N[i + 2] = z; U[i] = x / s; U[i + 1] = y / s; U[i + 2] = z / s; face[t + k] = l; }
  }
  for (let i = 0; i < n; i++) { const o = i * 9; const key = (Math.round((d[o] - lo[0]) * q) * 65536 + Math.round((d[o + 1] - lo[1]) * q)) * 65536 + Math.round((d[o + 2] - lo[2]) * q); const was = first.get(key); next[i] = was ?? -1; first.set(key, i); }
  const list = []; for (const head of first.values()) {
    list.length = 0; for (let i = head; i >= 0; i = next[i]) list.push(i); if (list.length > 64) continue;
    for (const i of list) { if (!face[i]) continue; let x = 0; let y = 0; let z = 0; for (const j of list) { if (U[i * 3] * U[j * 3] + U[i * 3 + 1] * U[j * 3 + 1] + U[i * 3 + 2] * U[j * 3 + 2] < crease) continue; x += N[j * 3]; y += N[j * 3 + 1]; z += N[j * 3 + 2]; } const l = Math.hypot(x, y, z); if (!l) continue; out[i * 9 + 3] = x / l; out[i * 9 + 4] = y / l; out[i * 9 + 5] = z / l; }
  }
  return out;
}
