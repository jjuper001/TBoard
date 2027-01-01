// 1945 FFR의 장면: 규칙을 세상으로 옮기는 일은 1945 FF(strike/js/scene.js)가 하고, 여기서는 영화 같은 카메라와 불꽃만 바꾼다
import { Scene, StrikeCamera } from '../../strike/js/scene.js?v=b15cab59';
import { FX } from '../../survivor3d/js/fxsheet.js?v=b15cab59';
const smooth = (k) => k * k * (3 - 2 * k);

class RealCamera extends StrikeCamera {
  /** shot = 연출 카메라 { e 자리, to 보는 곳, w 0~1 } */
  goal(...a) { const g = super.goal(...a); if (!(this.shot?.w > 0)) return g; const was = this.film; this.film = this.shot; const n = this.watch(g); this.film = was; return n; }
}
/** 보스가 들어오는 동안(아직 싸우기 전이라 쏘지 않는다) 뒤로 내려가 보스를 보는가 */
export const arriving = (s) => !s.demo && s.mode === 'boss' && !!s.boss && !s.boss.entered && s.boss.t > 0.25 && s.boss.t < 2.5 && !s.over && !s.bullets.length && !s.missiles.length;

export class RealScene extends Scene {
  constructor(renderer) { super(renderer); const c = new RealCamera(); c.least = renderer.camera.least; renderer.camera = c; renderer.wisp = 0.5; this.cine = 0; this.end = 0; }
  setStage(plan, land) { if (this.r.stage !== plan.id || this.r.land !== land) this.r.setLook(plan.id); super.setStage(plan, land); }
  reset() { super.reset(); this.end = 0; this.r.camera.shot = null; }
  /** 그림 이펙트 자리에 진짜 불꽃을 */
  fx(name, at, scale = 0.25, o = {}) {
    const f = FX[name]; const { r } = this; const R = ((f?.w ?? 120) * scale) / 2; if (name === 'blast' || name === 'boom') { const size = Math.min(1.9, R / (name === 'blast' ? 42 : 48)); if (o.wait) { r.later.push({ wait: o.wait, x: at[0], y: at[1], z: at[2], size, calm: true }); return; } if (r.lamps.some((l) => l.age < 0.06 && Math.hypot(l.x - at[0], l.z - at[2]) < 30)) return; r.boom({ x: at[0], y: at[1], z: at[2], size, calm: true }); return; }
    if (name === 'spark') r.spark(at, 4 + R * 0.25, [5, 3.2, 1.4], 4); else if (name === 'crit') r.spark(at, 30, [8, 5, 2.4], 16); else if (name === 'stars') r.haze.push({ x: at[0], y: at[1], z: at[2], r: 30, life: 0.3, age: 0, color: [5, 4.6, 4], star: 1 }); else if (name === 'zap') r.spark(at, 7 + R * 0.3, [1.4, 3, 6], 5); else if (name === 'splash') { for (let i = 0; i < 9; i++) { const a = Math.random() * 6.3; r.puff(at[0], at[1], at[2], 4 + Math.random() * 4, 0.6, 'water', { v: [Math.cos(a) * 34, 46 + Math.random() * 40, Math.sin(a) * 34], grow: 2, lift: -80 }); } } else r.haze.push({ x: at[0], y: at[1], z: at[2], r: 40, life: 0.4, age: 0, color: [4, 3, 1.2], star: 1 });
  }
  /** 스치는 바람은 비행기 아래로 지나가는 옅은 구름(real.js weather)이 대신한다 */
  wind() {}
  /** 승리 장면에서는 뒤에서 보는 것과 같이 다룬다 (풍경을 멀리까지, 옆 그늘 없이) */
  get free() { return Math.max(super.free, this.end ?? 0); }
  draw(s, dt) {
    const arrive = arriving(s); const keep = this.look; if (arrive) this.look = Math.max(1, keep ?? 0); const win = s.mode === 'win' && s.boss && !s.over && !s.demo; this.end = Math.max(0, Math.min(1, this.end + (win && s.left < 3.9 && s.left > 0.35 ? dt / 0.7 : -dt / 0.5))); this.s = s; const c = this.r.camera;
    if (this.end > 0 && s.boss) { this.setSwing(); const b = this.out(this.boss().c); const form = s.boss.data.form; const wide = form ? Math.max(form.size[1][0], form.size[1][2]) * s.boss.unit : 90; const t = 4.2 - Math.min(4.2, s.left); const a = 0.5 + t * 0.26; const far = Math.max(150, Math.min(330, wide * 1.5 + 70)); const e = [b[0] + Math.sin(a) * far, b[1] + 46 + wide * 0.34, b[2] + Math.cos(a) * far]; e[1] = Math.max(e[1], s.land.ground(e[0], e[2]) + 40); c.shot = { e, to: b, w: smooth(this.end) }; } else c.shot = null;
    super.draw(s, dt); this.look = keep; const on = !s.demo && (arrive || this.end > 0.3 || s.intro > 0.9 || (s.three && this.r.camera.film?.w > 0.2)); if (on !== this.barred) { this.barred = on; this.r.canvas.parentElement?.classList.toggle('cine', on); }
  }
}
