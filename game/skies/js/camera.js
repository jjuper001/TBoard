// 1945 FF의 시점: 등 뒤 · 조종석 · 위에서. DOM 없음
import { heading, wrap } from './sim.js?v=9b343815';
export const VIEWS = { back: { name: '등 뒤에서', icon: '✈️' }, seat: { name: '조종석', icon: '🎛️' }, top: { name: '위에서', icon: '🦅' } }; export const ORDER = Object.keys(VIEWS); export const nextView = (v) => ORDER[(ORDER.indexOf(v) + 1) % ORDER.length];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((n) => n / l); }; const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k); const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 비행기의 틀: 오른쪽·위·앞 */
export function basis(yaw, pitch, bank) { const f = heading(yaw, pitch); const r = [Math.cos(yaw), 0, Math.sin(yaw)]; const u = cross(r, f); const c = Math.cos(bank); const s = Math.sin(bank); return { r: r.map((v, i) => v * c - u[i] * s), u: u.map((v, i) => v * c + r[i] * s), f }; }
export const NEAR = 1.5; export const DEEP = 30000;
export class Camera {
  constructor(view = 'back') { this.view = VIEWS[view] ? view : 'back'; this.now = null; this.shake = 0; this.yaw = null; }
  set(v) { if (VIEWS[v] && v !== this.view) { this.view = v; this.from = this.now; this.blend = 0; } }
  goal(p, land, aspect, dt) {
    const slow = 1 - Math.exp(-dt * 5); this.yaw = this.yaw === null ? p.yaw : wrap(this.yaw + wrap(p.yaw - this.yaw) * slow); this.pitch = (this.pitch ?? p.pitch) + (p.pitch - (this.pitch ?? p.pitch)) * slow; const tall = aspect < 1; const fast = Math.max(0, (p.speed - 115) / 90);
    if (this.view === 'seat') { const b = basis(p.yaw, p.pitch, p.bank * 0.85); return { e: [p.x + b.f[0] * 6 + b.u[0] * 2, p.y + b.f[1] * 6 + b.u[1] * 2, p.z + b.f[2] * 6 + b.u[2] * 2], ...b, fov: (tall ? 1.2 : 0.95) + fast * 0.1 }; }
    if (this.view === 'film') { this.film = (this.film ?? 0.6) + dt * 0.22; const a = this.yaw + this.film; const far = tall ? 78 : 60; const e = [p.x + Math.sin(a) * far, p.y + 14 + Math.sin(this.film * 0.7) * 10, p.z - Math.cos(a) * far]; e[1] = Math.max(e[1], land.ground(e[0], e[2]) + 9); const f = norm([p.x - e[0], p.y - e[1], p.z - e[2]]); const r = norm([-f[2], 0, f[0]]); return { e, f, r, u: cross(r, f), fov: tall ? 1.05 : 0.85 }; } // 인트로: 비행기 둘레를 돈다
    if (this.view === 'top') return { e: [p.x, p.y + (tall ? 330 : 270), p.z + 6], r: [1, 0, 0], u: [0, 0, -1], f: [0, -1, 0], fov: 1.05 };
    const b = basis(this.yaw, this.pitch * 0.8, p.bank * 0.28); const far = (tall ? 56 : 56) + fast * 9; const e = [p.x - b.f[0] * far + b.u[0] * 15, p.y - b.f[1] * far + b.u[1] * 15, p.z - b.f[2] * far + b.u[2] * 15]; e[1] = Math.max(e[1], land.ground(e[0], e[2]) + 9); return { e, ...b, fov: (tall ? 1.22 : 0.98) + fast * 0.14 };
  }
  step(dt, p, land, aspect) {
    const g = this.goal(p, land, aspect, dt); this.blend = Math.min(1, (this.blend ?? 1) + dt / 0.55); const k = this.blend * this.blend * (3 - 2 * this.blend); let n = g; if (k < 1 && this.from) { const a = this.from; const f = norm(mix(a.f, g.f, k)); let r = mix(a.r, g.r, k); r = norm(r.map((v, i) => v - f[i] * dot(r, f))); n = { e: mix(a.e, g.e, k), f, r, u: cross(r, f), fov: a.fov + (g.fov - a.fov) * k }; }
    this.shake = Math.max(0, this.shake - dt * 2.2); const s = this.shake * this.shake * 5; if (s) { this.beat = (this.beat ?? 0) + dt * 60; n = { ...n, e: n.e.map((v, i) => v + Math.sin(this.beat * (1.1 + i * 0.37) + i * 2) * s) }; }
    this.now = n; const y = Math.tan(n.fov / 2); const x = y * aspect; this.lens = [x, y]; this.z = [(DEEP + NEAR) / (DEEP - NEAR), (2 * DEEP * NEAR) / (DEEP - NEAR)]; const { r, u, f, e } = n; const [A, B] = this.z;
    this.m = new Float32Array([r[0] / x, u[0] / y, A * f[0], f[0], r[1] / x, u[1] / y, A * f[1], f[1], r[2] / x, u[2] / y, A * f[2], f[2], -dot(r, e) / x, -dot(u, e) / y, -A * dot(f, e) - B, -dot(f, e)]);
  }
  /** 화면 자리 -1~1. w가 0 아래면 뒤쪽 */
  project(x, y, z) { const m = this.m; const w = m[3] * x + m[7] * y + m[11] * z + m[15]; const k = Math.abs(w) || 1; return { x: (m[0] * x + m[4] * y + m[8] * z + m[12]) / k, y: (m[1] * x + m[5] * y + m[9] * z + m[13]) / k, w }; }
}
