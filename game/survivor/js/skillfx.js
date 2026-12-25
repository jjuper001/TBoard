// 더블 클릭 기술이 세상에 일으키는 일(피해·얼리기·끌어당기기·회복). 움직임은 skill.js, 숫자는 data.js의 SKILLS
// 규칙이 도는 기기(혼자 하기는 나, 같이 하기는 판을 연 사람)에서만 돈다. world.p = 기술을 쓴 사람
import { shot } from './weapons.js?v=7213fb1d';

const TAU = Math.PI * 2;

/** 레벨을 따라 세진다 */
const power = (w, dmg) => dmg * (1 + 0.12 * (w.level - 1)) * w.stats.might;
function blast(w, src, x, y, r, dmg, { tone = 0, ...how } = {}) {
  w.emit('wave', { x, y, r, tone });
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
    w.delay(spec.time, () => { const o = at(from, spec, 1); w.emit('wave', { ...o, r: 55, tone: 0 }); });
  },
  quake(w, src, from, spec) { w.delay(spec.time, () => { const o = at(from, spec, 1); blast(w, src, o.x, o.y, 125, 60, { knock: 120, slow: 2.5, tone: 1 }); }); },
  whirl(w, src, from, spec) { for (let i = 0; i <= 6; i++) w.delay((spec.time * i) / 6, () => { const o = at(from, spec, i / 6); blast(w, src, o.x, o.y, 72, 20, { knock: 50 }); }); },
  guard(w, src, from) { w.delay(0, () => blast(w, src, from.x, from.y, 170, 12, { knock: 260, slow: 1.5, tone: 2 })); },
  shadow(w, src, from, spec) { w.delay(0, () => { const o = at(from, spec, 1); for (let i = 0; i < 10; i++) throwOne(w, src, o.x, o.y, (i / 10) * TAU, 380, 26, { sprite: 's_knife', r: 8 }); }); },
  /** 구르며 폭탄 세 개를 흘린다 */
  bombs(w, src, from, spec) {
    for (let i = 0; i < 3; i++) w.delay((spec.time * i) / 2, () => { const o = at(from, spec, i / 2); throwOne(w, src, o.x, o.y, 0, 0, 1, { sprite: 'mine', scale: 0.8, r: 0, life: 0.8, pierce: 1e9 }); w.delay(0.75, () => { w.emit('boom', { ...o, r: 85 }); w.near(o.x, o.y, 85, (e) => { w.hit(e, power(w, 52), src, { knock: 110, fx: e.x - o.x, fy: e.y - o.y }); }); }); });
  },
  smoke(w, src, from) { w.delay(0, () => { blast(w, src, from.x, from.y, 110, 8, { slow: 4, tone: 3 }); w.zones.push({ id: w.nextId++, o: w.p, w: src, x: from.x, y: from.y, dx: 0, dy: 0, follow: false, r: 105, dmg: power(w, 11), life: 4, max: 4, tick: 0, look: 0 }); }); },
  fan(w, src, from, spec) { for (let k = 0; k < 2; k++) w.delay(spec.time * k, () => { const o = at(from, spec, k); for (let i = 0; i < 12; i++) throwOne(w, src, o.x, o.y, ((i + k / 2) / 12) * TAU, 420, 17, { sprite: 's_knife', r: 8 }); }); },
  meteor(w, src, from) {
    const x = from.x + from.dx * 150; const y = from.y + from.dy * 150;
    w.delay(0, () => w.emit('meteor', { x, y, r: 130 }));
    w.delay(0.7, () => { w.emit('boom', { x, y, r: 130 }); blast(w, src, x, y, 130, 95, { knock: 150, tone: 1 }); w.zones.push({ id: w.nextId++, o: w.p, w: src, x, y, dx: 0, dy: 0, follow: false, r: 80, dmg: power(w, 9), life: 2.4, max: 2.4, tick: 0.3, look: 1 }); });
  },
  /** 둘레의 몬스터를 빨아들이다가 터진다 */
  hole(w, src, from) {
    const x = from.x + from.dx * 130; const y = from.y + from.dy * 130;
    w.delay(0, () => w.zones.push({ id: w.nextId++, o: w.p, w: src, x, y, dx: 0, dy: 0, follow: false, r: 46, dmg: power(w, 10), life: 2.4, max: 2.4, tick: 0, look: 2 }));
    for (let i = 0; i < 24; i++) w.delay(i * 0.1, () => w.near(x, y, 210, (e) => { if (e.pl || e.boss || e.fixed) return; const d = Math.hypot(x - e.x, y - e.y) || 1; const v = Math.min(300, d * 5); e.kx = ((x - e.x) / d) * v; e.ky = ((y - e.y) / d) * v; }));
    w.delay(2.4, () => blast(w, src, x, y, 100, 60, { knock: 80, tone: 3 }));
  },
  freeze(w, src, from) { w.delay(0, () => blast(w, src, from.x, from.y, 200, 28, { freeze: 2.6, slow: 4, tone: 2 })); },
  /** 나와(함께 버티기에서는 가까운 친구도) 체력을 회복한다 */
  heal(w, src, from, spec) {
    w.delay(0, () => {
      const o = at(from, spec, 1); blast(w, src, o.x, o.y, 120, 24, { knock: 60, tone: 4 });
      for (const pl of w.alive) if (pl === w.p || (!w.pvp && Math.hypot(pl.x - o.x, pl.y - o.y) < 200)) w.as(pl, () => w.heal(pl.maxHp * 0.35));
    });
  },
};
export const runFx = (w, spec, from) => { if (spec.fx) FX[spec.fx](w, { id: 'skill', owner: w.p, dealt: 0 }, from, spec); };
