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
  S.canGarmin = true; S.rawAll = true; S.zones = [120, 133, 147, 161, 174]; S.settings.weightTo = null;
  return S;
}
/** Garmin이 준 것과 같은 모양의 지어낸 기록(공식 규격의 칸 이름). 달마다 */
export function sampleRaw(S, kind, ym, now) {
  const days = [], today = kstDay(now), r = rnd([...`${kind}${ym}`].reduce((a, c) => a * 31 + c.charCodeAt(0) & 0xffffff, 7)), n = (lo, hi) => lo + r() * (hi - lo), i = (lo, hi) => Math.round(n(lo, hi)); for (let d = `${ym}-01`; d.startsWith(ym) && d <= today; d = addDays(d, 1)) if (S.nights[d]) days.push(d);
  const N = (d) => S.nights[d], each = (f) => days.map((day) => ({ day, ref: '', calendarDate: day, ...f(N(day), day) }));
  if (kind === 'summary') return each((x) => ({ movement: { steps: { value: x.steps, goal: 8000, distanceInMeters: x.steps * 0.72 }, floorsAscended: { value: i(3, 18), goal: 10 }, floorsDescended: { value: i(3, 18) } }, calories: { burnedResting: 1560, burnedActive: x.kcal - 1560, burnedTotal: x.kcal }, heartRate: { restingValue: x.rhr, minValue: x.rhr - i(2, 5), maxValue: i(112, 168) }, intensityMinutes: { goal: 150, moderate: i(0, 35), vigorous: i(0, 40) }, stress: { avgLevel: x.stress, maxLevel: i(76, 96), restDurationInMillis: n(5, 9) * 36e5, lowStressDurationInMillis: n(4, 6) * 36e5, mediumStressDurationInMillis: n(1.5, 3) * 36e5, highStressDurationInMillis: n(0.2, 1.2) * 36e5 }, bodyBattery: { maxValue: x.battery, minValue: i(12, 30), chargedValue: i(45, 65), drainedValue: i(45, 65) }, respiration: { avgValue: i(13, 16), minValue: i(9, 11), maxValue: i(19, 23) }, pulseOx: { avgValue: i(95, 98), minValue: i(88, 93) } }));
  if (kind === 'sleep') return each((x) => { const deep = i(55, 90), rem = i(70, 105); return { sleepTimeSeconds: x.sleepMin * 60, napTimeSeconds: r() < 0.1 ? 1500 : 0, deepSleepSeconds: deep * 60, remSleepSeconds: rem * 60, lightSleepSeconds: (x.sleepMin - deep - rem) * 60, awakeSleepSeconds: i(6, 26) * 60, sleepScores: { overall: { value: x.sleepScore } }, sleepNeed: { baseline: 480, actual: i(465, 510), recommendedBedtimeStartMins: 1350, recommendedBedtimeEndMins: 1395 }, sleepAlignment: { optimalSleepWindowStartMins: -60, optimalSleepWindowEndMins: 420, optimalSleepWindowMidpointMins: 180, lastSleepMidpointMins: Math.round(x.bed + x.sleepMin / 2) }, averageRespirationValue: i(12, 15), averageSpO2Value: i(94, 97), avgHeartRate: x.rhr + i(3, 7), avgSleepStress: i(11, 22), awakeCount: i(0, 4) }; });
  if (kind === 'hrv') return each((x, d) => { const w = Array.from({ length: 7 }, (_, k) => S.nights[addDays(d, -k)]?.hrv).filter(Boolean), a = Math.round(w.reduce((p, y) => p + y, 0) / w.length); return { lastNightAvg: x.hrv, lastNight5MinHigh: x.hrv + i(12, 28), weeklyAvg: a, baseline: { lowUpper: 40, balancedLow: 43, balancedUpper: 54 }, status: a < 43 ? 'UNBALANCED' : 'BALANCED' }; });
  if (kind === 'vo2') return days.filter((d) => N(d).vo2 != null).map((day) => ({ day, ref: '', generic: { calendarDate: day, vo2MaxPreciseValue: N(day).vo2 } }));
  if (kind === 'weight') return days.filter((_, k) => k % 3 === 0).map((day) => ({ day, ref: '1', timestampGMT: 1, weight: i(64600, 65600), bmi: 22.5, bodyFat: Math.round(n(19, 21) * 10) / 10, muscleMass: i(29500, 30200), bodyWater: i(54, 57), boneMass: 3100, visceralFat: 7, metabolicAge: 38 }));
  if (kind === 'fitage') return days.slice(-1).map((day) => ({ day, ref: '', chronologicalAge: 44, fitnessAge: 40.4, achievableFitnessAge: 37 }));
  if (kind === 'dayfull') return each(() => ({ sedentarySeconds: i(480, 660) * 60, activeSeconds: i(60, 150) * 60, highlyActiveSeconds: i(20, 100) * 60 }));
  if (kind === 'wellness') return days.slice(-1).map((day) => ({ day, ref: '1', summaryTypeDataList: [{ summaryType: 'HEART_RATE', avgValue: 58 }, { summaryType: 'RMSSD_HRV', avgValue: 44 }, { summaryType: 'STRESS', avgValue: 21 }, { summaryType: 'RESPIRATION', avgValue: 14 }] }));
  if (kind === 'hr' || kind === 'battery') return days.map((day) => { const t0 = Date.parse(`${day}T00:00:00+09:00`), end = day === today ? Math.floor((now - t0) / 60000) : 1440, l = []; let b = 38; for (let m = 0; m < end; m += kind === 'hr' ? 4 : 15) { const s = m < 380, w = m > 430 && m < 490; b = Math.max(8, Math.min(100, b + (s ? 1.7 : w ? -4 : -0.55))); l.push(kind === 'hr' ? [t0 + m * 6e4, Math.round((s ? 52 : w ? 142 : 74) + n(-5, 6))] : [t0 + m * 6e4, Math.round(b)]); } return kind === 'hr' ? { day, ref: '', heartRateValues: l } : { day, ref: '', bodyBatteryValuesArray: l, bodyBatteryValueDescriptorDTOList: [{ bodyBatteryValueDescriptorIndex: 0, bodyBatteryValueDescriptorKey: 'timestamp' }, { bodyBatteryValueDescriptorIndex: 1, bodyBatteryValueDescriptorKey: 'bodyBatteryLevel' }] }; });
  if (kind === 'activities') return S.acts.filter((a) => a.day.startsWith(ym) && a.day <= today).map((a) => { const s = a.min * 60, run = a.sport === 'run', hard = a.hr > 156, long = a.min > 75, z = hard ? [0.1, 0.35, 0.15, 0.35, 0.05] : long ? [0.05, 0.6, 0.33, 0.02, 0] : [0.12, 0.74, 0.14, 0, 0], k = a.min / a.km * 60; return { day: a.day, ref: a.id, activityId: a.id, startTimeLocal: `${a.day} ${String(Math.floor(a.start / 60)).padStart(2, '0')}:00:00`, activityType: { typeKey: { run: 'running', swim: 'lap_swimming', bike: 'cycling' }[a.sport] }, distance: a.km * 1000, duration: s, averageHR: a.hr, maxHR: a.hr + i(9, 20), elevationGain: a.climb, activityTrainingLoad: Math.round(a.min * (hard ? 2.6 : long ? 1.6 : 1.3)), aerobicTrainingEffect: hard ? 3.8 : long ? 3.4 : 2.5, anaerobicTrainingEffect: hard ? 1.4 : 0.1, trainingEffectLabel: hard ? 'LACTATE_THRESHOLD' : 'AEROBIC_BASE', ...Object.fromEntries(z.map((v, j) => [`hrTimeInZone_${j + 1}`, v * s])), ...(run ? { averageRunningCadenceInStepsPerMinute: i(165, 172), avgStrideLength: n(82, 90), avgGroundContactTime: i(258, 272), avgVerticalOscillation: n(8, 9), avgVerticalRatio: n(9.6, 10.4), fastestSplit_1000: k * (hard ? 0.84 : 0.95), ...(a.km >= 5 ? { fastestSplit_5000: k * 5 * 0.96 } : {}), ...(a.km >= 10 ? { fastestSplit_10000: k * 10 * 0.98 } : {}) } : a.sport === 'swim' ? { averageSwolf: i(40, 45), avgStrokes: n(11, 13), fastestSplit_100: k / 10 * 0.9, fastestSplit_400: k * 0.4 * 0.96 } : { averageBikingCadenceInRevPerMinute: i(78, 86) }), ...(hard && r() < 0.4 ? { lactateThresholdBpm: 163 } : {}) }; });
  return [];
}
/** 저장소 모양은 remote.js와 같다. 모두 메모리에만 있다 */
export function sampleStore() {
  let S = sampleState();
  const wait = () => new Promise((r) => setTimeout(r, 250)); let now = TIMES[0][1];
  return {
    sample: true, now: () => now, raw: async (kind, ym) => { await new Promise((k) => setTimeout(k, 20)); return sampleRaw(S, kind, ym, now); }, setNow: (t) => { now = t; S.raw = {}; },
    load: async () => S, putSettings: async () => {}, putCard: async () => {}, putDay: async () => {}, addMeal: async (m) => ({ id: `n${Math.random()}`, ...m }), delMeal: async () => {}, putWeek: async () => {}, putAdvice: async () => {}, putMonth: async () => {},
    deleteAll: async () => { const g = S.canGarmin; S = empty(); S.canGarmin = g; },
    garmin: async (action, body) => { // 견본에서는 아무 데도 보내지 않는다
      await wait();
      if (action === 'connect') {
        const k = String(body.key).trim();
        if (k.length < 16) throw Object.assign(new Error('키 모양이 아니에요. Garmin 화면에서 복사한 글자를 그대로 붙여 넣어 주세요.'), { kind: 'key_shape' });
        S.garmin = { connected: true, last4: k.slice(-4), expiresOn: body.expiresOn, lastOkAt: now, lastError: null, seen: { sleep_min: kstDay(now), sleep_score: kstDay(now), hrv: kstDay(now), rhr: kstDay(now), vo2max: '2027-01-15', activities: '2027-01-17' }, past: { done: true, all: true, oldest: '2024-03-02', to: '2024-02-25', going: false, error: null, miss: [] } };
      } else if (action === 'sync') S.garmin.lastOkAt = now; else { S.garmin = { connected: false }; if (body.wipe) { S.nights = {}; S.acts = []; S.raw = {}; } }
    },
  };
}
