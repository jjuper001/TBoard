// 더블 클릭 기술이 세상에 일으키는 일(피해·밀치기·느려지기). 움직임은 skill.js, 숫자는 data.js의 SKILLS
// 규칙이 도는 기기(혼자 하기는 나, 같이 하기는 판을 연 사람)에서만 돈다. world.p = 기술을 쓴 사람
import { shot } from './weapons.js?v=76d7adb6';

const TAU = Math.PI * 2;

/** 레벨을 따라 세진다 */
const power = (w, dmg) => dmg * (1 + 0.12 * (w.level - 1)) * w.stats.might;
function blast(w, src, x, y, r, dmg, { tone = 0, ...how } = {}) {
  w.emit('wave', { keep: true, x, y, r, tone });
  w.near(x, y, r, (e) => { w.hit(e, power(w, dmg), src, { ...how, fx: e.x - x, fy: e.y - y }); });
}
/** 날아가는 것 하나 (무기의 shot과 같은 모양) */
function throwOne(w, src, x, y, a, speed, dmg, extra) {
  shot(w, src, { area: 1, dmg: power(w, dmg), pierce: 3, dur: 0.9, knock: 40 }, x, y, Math.cos(a) * speed, Math.sin(a) * speed, extra);
}
const at = (from, spec, k) => ({ x: from.x + from.dx * spec.dist * k, y: from.y + from.dy * spec.dist * k });

export const FX = {
  /** 지나가는 길의 몬스터를 들이받는다 */
  charge(w, src, from, spec) {
    const seen = new Set();
    for (let i = 0; i <= 8; i++) w.delay((spec.time * i) / 8, () => { const o = at(from, spec, i / 8); w.near(o.x, o.y, 34, (e) => { if (seen.has(e.id)) return; seen.add(e.id); w.hit(e, power(w, 45), src, { knock: 190, fx: from.dx, fy: from.dy }); }); });
    w.delay(spec.time, () => { const o = at(from, spec, 1); w.emit('wave', { keep: true, ...o, r: 55, tone: 0 }); });
  },
  quake(w, src, from, spec) { w.delay(spec.time, () => { const o = at(from, spec, 1); blast(w, src, o.x, o.y, 125, 60, { knock: 120, slow: 2.5, tone: 1 }); }); },
  whirl(w, src, from, spec) { for (let i = 0; i <= 6; i++) w.delay((spec.time * i) / 6, () => { const o = at(from, spec, i / 6); blast(w, src, o.x, o.y, 72, 20, { knock: 50 }); }); },
  guard(w, src, from) { w.delay(0, () => blast(w, src, from.x, from.y, 170, 12, { knock: 260, slow: 1.5, tone: 2 })); },
  shadow(w, src, from, spec) { w.delay(0, () => { const o = at(from, spec, 1); for (let i = 0; i < 10; i++) throwOne(w, src, o.x, o.y, (i / 10) * TAU, 380, 26, { sprite: 's_knife', r: 8 }); }); },
  /** 구르며 폭탄 세 개를 흘린다 */
  bombs(w, src, from, spec) {
    for (let i = 0; i < 3; i++) w.delay((spec.time * i) / 2, () => { const o = at(from, spec, i / 2); throwOne(w, src, o.x, o.y, 0, 0, 1, { sprite: 'mine', scale: 0.8, r: 0, life: 0.8, pierce: 1e9 }); w.delay(0.75, () => { w.emit('boom', { keep: true, ...o, r: 85 }); w.near(o.x, o.y, 85, (e) => { w.hit(e, power(w, 52), src, { knock: 110, fx: e.x - o.x, fy: e.y - o.y }); }); }); });
  },
  smoke(w, src, from) { w.delay(0, () => { blast(w, src, from.x, from.y, 110, 8, { slow: 4, tone: 3 }); w.zones.push({ id: w.nextId++, o: w.p, w: src, x: from.x, y: from.y, dx: 0, dy: 0, follow: false, r: 105, dmg: power(w, 11), life: 4, max: 4, tick: 0, look: 0 }); }); },
  fan(w, src, from, spec) { for (let k = 0; k < 2; k++) w.delay(spec.time * k, () => { const o = at(from, spec, k); for (let i = 0; i < 12; i++) throwOne(w, src, o.x, o.y, ((i + k / 2) / 12) * TAU, 420, 17, { sprite: 's_knife', r: 8 }); }); },
};
export const runFx = (w, spec, from) => { if (spec.fx) FX[spec.fx](w, { id: 'skill', owner: w.p, dealt: 0 }, from, spec); };
