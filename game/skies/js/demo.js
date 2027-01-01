// 1945 FF 인트로: 시작하기 전 화면에서 비행기가 저절로 싸운다. DOM 없음. 규칙은 sim.js 그대로이고 여기서는 조종만 한다
import { Sky, FLY, MISSILE, wrap } from './sim.js?v=b15cab59';
const clamp = (v) => Math.max(-1, Math.min(1, v));
/** 장면마다 보는 곳. film = 비행기 둘레를 천천히 돌며 */
const SHOTS = [['film', 7], ['back', 8], ['film', 6], ['top', 7], ['back', 8]];
export class Demo {
  constructor(land, seed = 5) { this.land = land; this.seed = seed; this.t = 0; this.shot = 0; this.left = SHOTS[0][1]; this.open(); }
  open() { this.sky = new Sky({ land: this.land, seed: this.seed++ }); this.sky.wave = 1; this.sky.rest = 0.4; this.wait = 2; }
  get view() { return SHOTS[this.shot][0]; }
  /** 가까운 적을 쫓아가는 조종 */
  input() {
    const { sky } = this; const p = sky.p; let best = null; let low = 1e9; for (const f of sky.foes) { const x = f.x - p.x; const z = f.z - p.z; const far = Math.hypot(x, z); const s = far + Math.abs(wrap(Math.atan2(x, -z) - p.yaw)) * 260 + (f.kind === 'ship' ? 500 : 0); if (s < low) { low = s; best = { f, far }; } }
    if (!best) return { x: Math.sin(this.t * 0.4) * 0.3, y: clamp((240 - p.y) / 200) }; const { f, far } = best; const t = far / 720; const x = f.x + f.v[0] * t - p.x; const z = f.z + f.v[2] * t - p.z; const y = Math.max(f.y, this.land.ground(f.x, f.z) + 40) + f.v[1] * t - p.y;
    return { x: clamp(wrap(Math.atan2(x, -z) - p.yaw) * 1.7), y: far < 90 ? 0.5 : clamp((Math.atan2(y, Math.hypot(x, z)) - p.pitch) * 1.8 + p.pitch), boost: far > 800 };
  }
  /** 한 걸음. 장면이 바뀌면 true */
  step(dt) {
    const { sky } = this; this.t += dt; this.wait -= dt; sky.step(dt, { ...this.input(), top: false }); sky.p.hp = FLY.hp; // 인트로에서는 떨어지지 않는다
    if (sky.missiles.some((m) => !m.mine && !m.lost && Math.hypot(m.x - sky.p.x, m.y - sky.p.y, m.z - sky.p.z) < 200)) sky.roll(); else if (this.wait <= 0 && sky.lock >= MISSILE.lock && sky.fire()) this.wait = 2.2;
    if (sky.wave > 5 || sky.t > 90) this.open(); this.left -= dt; if (this.left > 0) return false; this.shot = (this.shot + 1) % SHOTS.length; this.left = SHOTS[this.shot][1]; return true;
  }
}
