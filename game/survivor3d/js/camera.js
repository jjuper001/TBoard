// 시점: 위에서 · 등 뒤에서 · 일인칭. DOM·WebGL 없음 (시험에서도 씀)
// 자리: 게임의 (x, y)가 바닥의 (x, z), 높이가 y. yaw = 바라보는 쪽(0이면 게임의 위쪽, 화면 위 = -z)
export const VIEWS = {
  top: { name: '위에서', icon: '🦅', pitch: 1.22, far: 0, up: 8, fov: 0.62 },   // far 0 = 화면에 보이는 넓이로 정한다
  back: { name: '등 뒤에서', icon: '🏃', pitch: 0.47, far: 250, up: 28, fov: 0.95 },
  first: { name: '일인칭', icon: '👁️', pitch: 0.06, far: 0.1, up: 31, fov: 1.2 },
};
/** 캐릭터의 도트 한 칸이 화면의 몇 점인가: 몬스터 그림의 한 점과 같은 크기로 (사용자 의견 2026-12-28 "몬스터 보다 해상도가 떨어지는거 같아"). far = 카메라까지, h = 화면 높이 */
export const figureDot = (view, far, h) => (view === 'first' ? Math.max(3, Math.round(h / 200)) : Math.max(1, Math.round(h / 2 / Math.tan(VIEWS[view].fov / 2) / far)));
export const ORDER = Object.keys(VIEWS);
export const nextView = (v) => ORDER[(ORDER.indexOf(v) + 1) % ORDER.length];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const mix = (a, b, k) => a + (b - a) * k;

/** 완만한 언덕. 보이는 것만이고 규칙은 평평한 땅 그대로. 그림자 계산과 땅 모양이 같은 식을 쓴다. hills = 지역마다의 높낮이(region.js) */
let hills = 1;
export const setHills = (k) => { hills = k; };
export function height(x, y) {
  return hills * (13 * Math.sin(x / 173 + 1.3) * Math.cos(y / 211) + 8 * Math.sin((x + y) / 97) + 4 * Math.sin(x / 53 - y / 71 + 2));
}

export class Camera {
  constructor(view = 'top') { this.view = VIEWS[view] ? view : 'top'; this.yaw = 0; this.tilt = 0; this.cur = null; }
  get turning() { return this.view !== 'top'; }
  set(view) { if (VIEWS[view]) { this.view = view; this.tilt = 0; } }
  /** 끌어서 둘러보기 (라디안) */
  look(dx, dy) { if (!this.turning) return; this.yaw = wrap(this.yaw + dx); this.tilt = Math.max(-0.35, Math.min(0.6, this.tilt + dy)); }

  /** 조이스틱(화면 기준) → 게임의 방향. 위쪽 = 바라보는 쪽 */
  steer({ x, y }) { if (!this.turning) return { x, y }; const c = Math.cos(this.yaw); const s = Math.sin(this.yaw); return { x: x * c - y * s, y: x * s + y * c }; }

  /** 한 장면. stick = 조이스틱, 옆으로 밀면 그쪽으로 천천히 돈다. 뒤로 당기면 돌지 않고 뒷걸음 */
  step(dt, p, stick, aspect) {
    if (this.turning) { if (stick.x) this.yaw = wrap(this.yaw + stick.x * dt * (stick.y > 0.3 ? 0.9 : 1.7)); } else this.yaw = wrap(this.yaw * Math.exp(-dt * 6));
    const v = VIEWS[this.view]; const far = this.view === 'top' ? this.topFar(aspect, v.fov) : v.far;
    const want = { pitch: v.pitch + (this.turning ? this.tilt : 0), far, up: v.up, fov: v.fov, ground: height(p.x, p.y) };
    if (!this.cur) this.cur = want; else { const k = 1 - Math.exp(-dt * 6); for (const n of Object.keys(want)) this.cur[n] = mix(this.cur[n], want[n], n === 'ground' ? 1 - Math.exp(-dt * 12) : k); }
    const { pitch, far: d, up, ground } = this.cur; const cp = Math.cos(pitch); const sp = Math.sin(pitch);
    this.dir = [Math.sin(this.yaw) * cp, -sp, -Math.cos(this.yaw) * cp]; this.right = [Math.cos(this.yaw), 0, Math.sin(this.yaw)];
    this.upv = [Math.sin(this.yaw) * sp, cp, -Math.cos(this.yaw) * sp]; this.at = [p.x, ground + up, p.y];
    this.eye = this.at.map((n, i) => n - this.dir[i] * d); if (this.view !== 'top') this.eye[1] = Math.max(this.eye[1], height(this.eye[0], this.eye[2]) + 9);
    const near = 3; const farthest = 2600; const f = 1 / Math.tan(this.cur.fov / 2); const fx = aspect > 1 ? f / aspect : f / Math.max(aspect, 0.62); const fy = aspect > 1 ? f : fx * aspect; this.f = [fx, fy];
    const r = this.right; const u = this.upv; const n = this.dir; const e = this.eye; const dot = (a) => a[0] * e[0] + a[1] * e[1] + a[2] * e[2];
    const a = (farthest + near) / (farthest - near); const b = (-2 * farthest * near) / (farthest - near);
    this.m = new Float32Array([fx * r[0], fy * u[0], n[0] * a, n[0], fx * r[1], fy * u[1], n[1] * a, n[1], fx * r[2], fy * u[2], n[2] * a, n[2], -fx * dot(r), -fy * dot(u), -dot(n) * a + b, -dot(n)]);
  }
  /** 위에서 볼 때: 원래 게임과 비슷한 넓이가 보이는 거리 */
  topFar(aspect, fov) { const f = 1 / Math.tan(fov / 2); return ((this.span?.h ?? 820) / 2) * (aspect > 1 ? f : (f / Math.max(aspect, 0.62)) * aspect); }

  /** 화면 자리(-1~1)와 거리. 뒤에 있으면 null */
  project(x, y, up = 0) {
    const { m } = this; const h = height(x, y) + up; const w = m[3] * x + m[7] * h + m[11] * y + m[15]; if (w < 3) return null;
    return { x: (m[0] * x + m[4] * h + m[8] * y + m[12]) / w, y: (m[1] * x + m[5] * h + m[9] * y + m[13]) / w, w };
  }
  /** 바라보는 쪽에서 얼마나 돌아가 있나 (-π~π, 오른쪽이 +) */
  bearing(x, y, p) { return wrap(Math.atan2(x - p.x, -(y - p.y)) - this.yaw); }
}
