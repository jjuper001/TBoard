// 가르고 지나갈 길을 알려 주는 빨간 반투명 막과, 그 위를 흘러가는 도트 화살표 (사용자 요청 2026-12-31 "빨간색 반투명 막 … > > > 이런 도트 화살표가 오른쪽으로 계속 이동"). 3D 장면의 광선·베기·다리 휘두르기가 함께 쓴다
/** strip(k) = k(0~1) 자리의 화면 위 [위쪽 끝, 아래쪽 끝] 또는 null, ready = 0 → 1(닿는 순간), t = 흐르는 시각 */
export function drawFilm(pen, strip, ready, t, steps = 1) {
  const l = []; for (let i = 0; i <= steps; i++) { const q = strip(i / steps); if (q) l.push(q); } if (l.length < 2) return; const hot = ready > 0.72; const blink = hot && t % 0.14 < 0.07; pen.save();
  const path = (a, b) => { pen.beginPath(); l.forEach((q, i) => pen[i ? 'lineTo' : 'moveTo'](q[0][0] + (q[1][0] - q[0][0]) * a, q[0][1] + (q[1][1] - q[0][1]) * a)); for (const q of [...l].reverse()) pen.lineTo(q[0][0] + (q[1][0] - q[0][0]) * b, q[0][1] + (q[1][1] - q[0][1]) * b); pen.closePath(); };
  pen.fillStyle = `rgba(255, 38, 44, ${blink ? 0.62 : 0.2 + ready * 0.24})`; path(0, 1); pen.fill(); pen.fillStyle = `rgba(255, 96, 88, ${0.45 + ready * 0.4})`; path(0, 0.045); pen.fill(); path(0.955, 1); pen.fill();
  // 화살표: 띠의 가운데를 따라 같은 간격으로. 닿을 때가 가까울수록 빨리 흐른다
  const mid = l.map(([a, b]) => ({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, h: Math.hypot(b[0] - a[0], b[1] - a[1]) })); const far = [0]; for (let i = 1; i < mid.length; i++) far.push(far[i - 1] + Math.hypot(mid[i].x - mid[i - 1].x, mid[i].y - mid[i - 1].y)); const all = far.at(-1); const gap = Math.max(26, mid[Math.floor(mid.length / 2)].h * 0.95); const move = (t * (110 + ready * 190)) % gap; pen.fillStyle = blink ? 'rgb(150, 0, 14)' : `rgba(236, 0, 20, ${0.72 + ready * 0.28})`; /* 화살표도 빨강(사용자 요청) */
  for (let s = move; s < all; s += gap) { let i = 1; while (i < far.length - 1 && far[i] < s) i++; const e = (s - far[i - 1]) / (far[i] - far[i - 1] || 1); const [p, q] = [mid[i - 1], mid[i]]; const c = Math.max(1.5, (p.h + (q.h - p.h) * e) / 12.5); pen.save(); pen.translate(p.x + (q.x - p.x) * e, p.y + (q.y - p.y) * e); pen.rotate(Math.atan2(q.y - p.y, q.x - p.x)); for (let r = -4; r <= 4; r++) pen.fillRect((2 - Math.abs(r)) * c - c * 1.5, (r - 0.5) * c, c * 2.6, c * 1.04); pen.restore(); }
  pen.restore();
}
