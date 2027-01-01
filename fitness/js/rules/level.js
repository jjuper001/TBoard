// 카메라 기울기: 영상 속 문틀·벽·가구의 세로선(없으면 바닥의 가로선)이 화면에서 기운 만큼을 잰다
/** rgba(W×H)에서 person([x0, y0, x1, y1]) 밖의 선을 본다. { deg, by } 또는 null. deg는 위쪽이 오른쪽으로 기울면 + */
export function tiltOf(rgba, W, H, person = null) {
  const gray = new Float32Array(W * H); for (let i = 0; i < W * H; i++) gray[i] = rgba[i * 4] * 0.3 + rgba[i * 4 + 1] * 0.59 + rgba[i * 4 + 2] * 0.11;
  const STEP = 0.25, MAX = 15, N = MAX * 2 / STEP + 1, up = new Float64Array(N), flat = new Float64Array(N);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (person && x >= person[0] && x <= person[2] && y >= person[1] && y <= person[3]) continue;
    const i = y * W + x, gx = gray[i - W + 1] + 2 * gray[i + 1] + gray[i + W + 1] - gray[i - W - 1] - 2 * gray[i - 1] - gray[i + W - 1], gy = gray[i + W - 1] + 2 * gray[i + W] + gray[i + W + 1] - gray[i - W - 1] - 2 * gray[i - W] - gray[i - W + 1], m = Math.hypot(gx, gy); if (m < 80) continue;
    // 세로선의 밝기 변화 방향은 가로, 선이 시계 방향으로 기울면 변화 방향도 같은 만큼 돈다
    let a = Math.atan2(gy, gx) * 180 / Math.PI; a = ((a % 180) + 180) % 180;
    const v = a > 90 ? a - 180 : a, h = a - 90;
    if (Math.abs(v) <= MAX) up[Math.round((v + MAX) / STEP)] += m; else if (Math.abs(h) <= MAX) flat[Math.round((h + MAX) / STEP)] += m;
  }
  const pick = (hist) => {
    const s = hist.map((_, i) => (hist[i - 2] ?? 0) + 2 * (hist[i - 1] ?? 0) + 3 * hist[i] + 2 * (hist[i + 1] ?? 0) + (hist[i + 2] ?? 0)); let b = 0, all = 0, near = 0; for (let i = 0; i < N; i++) { if (s[i] > s[b]) b = i; all += hist[i]; }
    for (let i = Math.max(0, b - 4); i <= Math.min(N - 1, b + 4); i++) near += hist[i];
    return all > W * 100 && near / all > 0.3 ? Math.round((b * STEP - MAX) * 2) / 2 : null; // 선이 적거나 방향이 흩어지면 믿지 않는다
  };
  const a = pick(up); if (a != null) return { deg: a, by: 'wall' }; const b = pick(flat); return b == null ? null : { deg: b, by: 'floor' };
}
