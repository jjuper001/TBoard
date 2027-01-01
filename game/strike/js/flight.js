// 뒤에서 볼 때(3인칭·1인칭) 총알의 높이. 규칙은 위에서 본 자리 그대로이고, 여기서는 쏜 자리에서 노리는 것까지 곧은 줄이 되게 높이만 정한다. DOM 없음
// (사용자 요청 2027-01-01 "배에서 쏘는건 … 배에서 일자로 와야지 / 배로 쏘는건 … 아래로 쏴야지 / 중간에 쫄이 나오면 위로 쏘고")
import { ALT, EYE } from './data.js?v=b15cab59';
const TOP = EYE + ALT;
/** 위에서 본 자리는 카메라에서 본 것이라, 높이 대신 1/(카메라까지의 깊이)가 고르게 변해야 세상에서 곧은 줄이 된다 */
export const depth = (y) => 1 / (TOP - y); export const height = (q) => TOP - 1 / q;
const FLAT = depth(ALT); const LOW = depth(1.5); const HIGH = depth(ALT + 60);
const clampQ = (q) => Math.max(LOW, Math.min(HIGH, q));
/** 이 총알이 앞으로 맞힐 것. 길 위에 있는 가장 가까운 것, 없으면 길 옆의 낮은 것(거기로 숙여 쏜다). list = [{ u, v, y, r, dv, air, body }] */
export function prey(o, list, wide = 22) {
  let best = null; let first = 1e9; let body = null; let side = null; let past = 0; /* 비껴가는 총알은 가장 먼 낮은 것 쪽으로 숙인다: 가까운 것에 맞추면 곤두박질치다 꺾인다 */ let part = false;
  for (const t of list) {
    const way = o.dv - t.dv; if (t.front) { /* 몸통의 윤곽을 아는 보스: 정말 닿는 자리로 */ const x = o.u + o.du * Math.max(0, (t.v - o.v) / way); const at = t.front(x); if (at !== null && at > o.v) body = { t, T: (at - o.v) / way }; continue; }
    const T = (t.v - t.r - o.v) / way; if (!(T > 0)) continue; const miss = Math.abs(o.u + o.du * T - t.u) - t.r;
    if (t.body) { if (miss < 0) body = { t, T }; continue; } if (miss < 4) { part ||= !!t.part; if (T < first) { first = T; best = t; } } else if (!t.air && miss < wide && T > past) { past = T; side = t; }
  }
  if (body && !part && body.T < first) return body; return best ? { t: best, T: first } : side ? { t: side, T: past, side: true } : null;
}
export class Flight {
  constructor() { this.list = new Map(); this.wet = []; }
  clear() { this.list.clear(); this.wet = []; }
  /** 처음 본 적 총알이 나온 곳의 높이: 온 길을 거슬러 가서 가장 가까운 쏜 것 */
  source(b, list, back) {
    const l = Math.hypot(b.du, b.dv) || 1; const x = b.du / l; const y = b.dv / l; let best = null; let least = 7; let body = null;
    for (const t of list) { const d = Math.max(0, Math.min(back, (b.u - t.u) * x + (b.v - t.v) * y)); const miss = Math.hypot(b.u - x * d - t.u, b.v - y * d - t.v) - t.r; if (t.body) { if (miss < 70) body = t; } else if (miss < least) { least = miss; best = t; } } return (best ?? body)?.y ?? ALT;
  }
  /** s = 판, list = 높이가 있는 것들, goalOf(유도탄이 쫓는 것) → 높이 */
  step(s, list, goalOf, dt) {
    const old = this.list; const now = this.list = new Map(); const { p } = s; let lost = null; const fresh = (b, key) => {
      if (s.mirror) { /* 참가한 화면은 소식이 올 때마다 총알을 새로 받는다: 같은 쪽으로 가던 가까운 것을 잇는다 */ lost ??= [...old].filter(([k]) => typeof k === 'object').map(([, e]) => e); let best = null; let d0 = 30; for (const e of lost) { if (e.taken || Math.abs(e.du - b.du) > 0.2 || Math.abs(e.dv - b.dv) > 0.2) continue; const d = Math.hypot(e.u - b.u, e.v - b.v); if (d < d0) { d0 = d; best = e; } } if (best) { best.taken = true; return { ...best }; } }
      const y = this.source(b, list, Math.hypot(b.du, b.dv) * (s.mirror ? 0.5 : 0.06)); return { q: clampQ(depth(y)), flat: Math.abs(y - ALT) < 2, g: 0, least: 160, u: b.u, v: b.v, du: b.du, dv: b.dv, key };
    };
    // 적의 총알과 유도 미사일: 쏜 자리에서 나의 높이까지 곧게. 나를 지나칠 때는 늘 내 높이라서 보이는 대로 맞는다
    const foe = (b, key, du, dv) => { const e = old.get(key) ?? fresh({ u: b.u, v: b.v, du, dv }, key); const moved = Math.hypot(b.u - e.u, b.v - e.v); e.q += e.g * moved; e.least -= moved; e.u = b.u; e.v = b.v; e.q = clampQ(e.q); if (e.flat) { e.q = FLAT; e.g = 0; } else { const l = Math.hypot(du, dv) || 1; const ahead = ((p.u - b.u) * du + (p.v - b.v) * dv) / l; if (ahead <= 0 && e.least <= 0) { /* 지나친 뒤에도 가던 줄 그대로 */ now.set(key, e); return; } const miss = Math.abs((p.u - b.u) * dv - (p.v - b.v) * du) / l; const k = ahead < 0 ? 1 : Math.max(0, Math.min(1, (miss - 22) / 50)); /* 나를 비껴가는 총알은 길게 완만히 */ e.g = (FLAT - e.q) / Math.max(12, ahead + Math.max(0, e.least - ahead) * k); } now.set(key, e); };
    for (const b of s.bullets) foe(b, b, b.du, b.dv); for (const m of s.missiles) foe(m, `m${m.id}`, Math.sin(m.a), Math.cos(m.a));
    // 우리 총알: 길 위의 것을 겨눠 곧게. 배와 전차면 아래로, 중간에 쫄이 나오면 쫄의 높이로
    // 비껴가는 것은 처음 정한 줄 그대로 물까지 가고, 물에 닿으면 안 보인다(wet)
    this.wet = []; for (const o of s.shots) { const was = old.get(o); const e = was ?? { q: FLAT, g: 0, v: o.v, wet: false }; e.q = clampQ(e.q + e.g * (o.v - e.v)); e.v = o.v; now.set(o, e); if (e.wet) continue; const a = prey(o, list); if (a && (!was || !a.side)) { const left = a.T * o.dv; const want = (depth(a.t.y) - e.q) / Math.max(5, left); e.g = !was || left < 30 ? want : e.g + (want - e.g) * Math.min(1, dt * 14); } if (e.q <= LOW * 1.0001) { e.wet = true; this.wet.push(o); } }
    for (const m of s.rockets) { const e = old.get(m) ?? { q: FLAT, g: 0, u: m.u, v: m.v }; e.q = clampQ(e.q + e.g * Math.hypot(m.u - e.u, m.v - e.v)); e.u = m.u; e.v = m.v; const y = m.goal && goalOf(m.goal); e.g = m.goal ? (depth(y) - e.q) / Math.max(8, Math.hypot(m.goal.u - m.u, m.goal.v - m.v)) : 0; now.set(m, e); }
  }
  /** 물에 들어간 우리 총알인가 */
  sunk(o) { return !!this.list.get(o)?.wet; }
  /** 이 총알의 높이. d = 가는 쪽으로 d만큼 앞(뒤면 -) */
  of(key, d = 0) { const e = this.list.get(key); if (!e || (e.q === FLAT && !e.g)) return ALT; return height(Math.max(LOW, Math.min(Math.max(FLAT, e.q), e.q + e.g * d))); }
}
/** 한 번에 뻗는 줄기(레이저)가 v에서 end까지 갈 때의 끝: { v, y }. 낮은 것을 겨누면 거기로 숙인다 */
export function reach(u, v, end, list) { const a = prey({ u, v, du: 0, dv: 1e6 }, list); if (!a || a.t.air) return { v: end, y: ALT }; const at = v + a.T * 1e6; const g = (depth(a.t.y) - FLAT) / Math.max(6, at - v); const last = g < 0 ? v + (LOW - FLAT) / g : end; const to = Math.min(end, last); return { v: to, y: height(clampQ(FLAT + g * (to - v))) }; }
