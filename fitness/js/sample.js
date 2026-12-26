// 견본 자료: 지어낸 사람이다. 실제 기록이 아니다. 이 브라우저에도 저장하지 않고, 새로 고치면 처음으로 돌아간다
import { addDays, dow, kstDay, weekStart } from './rules/dates.js';
import { empty, draftWeek } from './model.js';
import { COMMON } from './meals.js';
const T = (d, h, m = 0) => Date.parse(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`);
export const TIMES = [['화 아침', T('2027-01-19', 7)], ['화 낮', T('2027-01-19', 12, 30)], ['화 저녁', T('2027-01-19', 19, 30)], ['토 아침', T('2027-01-23', 7)], ['일요일', T('2027-01-24', 9)], ['다음 달 1일', T('2027-02-01', 7)]];
const rnd = (seed) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

export function sampleState() {
  const S = empty(), r = rnd(7), today = '2027-01-19', w0 = weekStart(today), n = (lo, hi) => lo + r() * (hi - lo);
  S.settings = { setupAt: 1, goals: ['marathon', 'tri', 'swim'], races: [{ kind: 'half', date: '2027-03-28', name: '봄 하프 (예시)' }, { kind: 'marathon', date: '2027-10-17', name: '가을 마라톤 (예시)' }], goalSec: 4 * 3600 + 10 * 60, halfSec: 2 * 3600 + 4 * 60, recentLong: 9, days: [0, 1, 2, 3, 4, 5, 6], hours: 8, longDay: 6, height: 170, weight: 65, weightGoal: 'keep', restBowls: 2.5, kcal: 'show', coach: 'words' };
  S.card = { heart: 'no', metabolic: 'no', foodAvoid: 'no', meds: 'no', injuries: [], checked: false };
  for (let i = 125; i >= 0; i--) {
    const d = addDays(today, -i), up = (125 - i) / 125, sat = dow(d) === 0; // 장거리 다음 날 밤
    const bed = Math.round(n(-50, 10) + (dow(d) === 6 ? 25 : 0)), min = Math.round(n(375, 420) + up * 10 - (sat ? 15 : 0));
    S.nights[d] = { sleepMin: min, sleepScore: Math.round(n(66, 76) + up * 3), bed, wake: bed + min + 12, hrv: Math.round(n(41, 51) + up * 3 - (sat ? 5 : 0)), rhr: Math.round(n(50, 53) - up + (sat ? 2 : 0)), vo2: i % 7 ? null : Math.round((34 + up * 2) * 10) / 10, steps: Math.round(n(5000, 11000)), stress: Math.round(n(25, 37)), battery: Math.round(n(62, 84)), kcal: Math.round(n(2250, 2750)) };
  }
  let id = 100;
  const act = (day, sport, km, min, hr, climb = 10, start = 420) => S.acts.push({ id: `s${++id}`, day, sport, km, min, hr, climb, start });
  for (let w = 9; w >= 1; w--) {
    const mon = addDays(w0, -7 * w), p = draftWeek(S, mon); p.confirmed = true; p.check = { reason: null, at: 1 }; S.weeks[mon] = p;
    for (const x of p.items) {
      const f = (9 - w) / 9, day = x.day, rec = (S.days[day] = { weight: Math.round((65.3 - f * 0.3 + n(-0.4, 0.4)) * 10) / 10 });
      rec.morning = { tired: r() < 0.1 ? 'heavy' : r() < 0.25 ? 'light' : 'same', legs: 'same', at: T(day, 7) };
      if (x.strength && r() < 0.9) rec.strength = true;
      if (!x.min || (w === 6 && x.kind === 'swim') || (w === 3 && x.kind === 'fast') || (x.kind === 'bikejog' && w % 4 === 2)) continue;
      const slow = n(0.01, 0.045), rpe = { long: 5, fast: 7, easy: 3, swim: 4, bikejog: 4 }[x.kind] ?? 4;
      rec.pre = { feel: r() < 0.2 ? 'better' : r() < 0.15 ? 'heavy' : 'same', at: T(day, 7) }; rec.post = { rpe: rec.pre.feel === 'heavy' && r() < 0.6 ? 8 : rpe, body: r() < 0.2 ? 'heavy' : 'same', pain: 'none', at: T(day, 9) };
      if (x.kind === 'long') { const pace = 436 - f * 12 + n(-4, 4), min = x.km * pace / 60; act(day, 'run', x.km, Math.round(min * 10) / 10, Math.round(n(146, 150)), Math.round(n(40, 65))); const a = min * 30 / (1 + slow / 2); rec.post.halves = [Math.round(a), Math.round(a * (1 + slow))]; rec.post.fuel = 'gel1'; rec.post.gi = 'ok'; }
      if (x.kind === 'fast') act(day, 'run', 9, Math.round((60.5 - f * 1.5 + n(-0.4, 0.4)) * 10) / 10, Math.round(n(158, 162)));
      if (x.kind === 'easy') act(day, 'run', Math.round((6 + f * 0.4 + n(-0.1, 0.1)) * 100) / 100, 45, Math.round(n(143, 146)));
      if (x.kind === 'swim') act(day, 'swim', 1, Math.round(n(20.2, 21) * 10) / 10, Math.round(n(120, 130)), 0);
      if (x.kind === 'bikejog') { act(day, 'bike', Math.round(n(20, 21.5) * 10) / 10, 50, Math.round(n(126, 130)), 30); act(day, 'run', 6.3, 45, 145, 12, 480); }
    }
  }
  S.weeks[w0] = { ...draftWeek(S, w0), confirmed: true };
  S.days['2027-01-18'] = { morning: { tired: 'same', legs: 'same', at: T('2027-01-18', 7) }, strength: true, weight: 65.1 };
  const meal = (day, slot, i) => S.meals.push({ id: `m${++id}`, day, slot, source: 'usual', data: { ...COMMON[i] } });
  for (let i = 6; i >= 1; i--) { const d = addDays(today, -i); meal(d, 'breakfast', 15); meal(d, 'lunch', i % 3); meal(d, 'dinner', 5 + (i % 3)); }
  S.months = { '2026-12-01': { waist: 80, fuel: { ill: 'no', mood: 'no', hormone: 'no', loss: 'no' } }, '2027-01-01': { waist: 80, fuel: { ill: 'no', mood: 'no', hormone: 'no', loss: 'no' } } };
  S.canGarmin = true;
  return S;
}
/** 저장소 모양은 remote.js와 같다. 모두 메모리에만 있다 */
export function sampleStore() {
  let S = sampleState();
  const wait = () => new Promise((r) => setTimeout(r, 250)); let now = TIMES[0][1];
  return {
    sample: true, now: () => now, setNow: (t) => { now = t; },
    load: async () => S, putSettings: async () => {}, putCard: async () => {}, putDay: async () => {}, addMeal: async (m) => ({ id: `n${Math.random()}`, ...m }), delMeal: async () => {}, putWeek: async () => {}, putAdvice: async () => {}, putMonth: async () => {},
    deleteAll: async () => { const g = S.canGarmin; S = empty(); S.canGarmin = g; },
    garmin: async (action, body) => { // 견본에서는 아무 데도 보내지 않는다
      await wait();
      if (action === 'connect') {
        const k = String(body.key).trim();
        if (k.length < 16) throw Object.assign(new Error('키 모양이 아니에요. Garmin 화면에서 복사한 글자를 그대로 붙여 넣어 주세요.'), { kind: 'key_shape' });
        S.garmin = { connected: true, last4: k.slice(-4), expiresOn: body.expiresOn, lastOkAt: now, lastError: null, seen: { sleep_min: kstDay(now), sleep_score: kstDay(now), hrv: kstDay(now), rhr: kstDay(now), vo2max: '2027-01-15', activities: '2027-01-17' }, past: { done: true, all: true, oldest: '2024-03-02', to: '2024-02-25', going: false, error: null, miss: [] } };
      } else if (action === 'sync') S.garmin.lastOkAt = now; else { S.garmin = { connected: false }; if (body.wipe) { S.nights = {}; S.acts = []; } }
    },
  };
}
