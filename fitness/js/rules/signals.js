// Garmin 밤 신호 읽기 (기획서 계산 규칙 2 "Garmin 신호를 읽는 법")
import { addDays, mean, sd } from './dates.js';
export const SLEEP_MIN = 360, SLEEP_SCORE = 60, BASE_DAYS = 28, BASE_NIGHTS = 21, WEEK_NIGHTS = 5, HRV_SD = 0.75, RHR_UP = 5;

// nights: { 'YYYY-MM-DD': { sleepMin, sleepScore, hrv, rhr, excluded } } — 깬 날 기준
const pick = (nights, from, n, key, base) => {
  const out = [];
  for (let i = 0; i < n; i++) {
    const v = nights[addDays(from, -i)];
    if (v && v[key] != null && !(base && v.excluded)) out.push(v[key]);
  }
  return out;
};

export function hrvState(nights, day) {
  const week = pick(nights, day, 7, 'hrv'), base = pick(nights, addDays(day, -7), BASE_DAYS, 'hrv', true);
  const avg = week.length >= WEEK_NIGHTS ? mean(week) : null;
  if (base.length < BASE_NIGHTS) return { avg, low: null, high: null, bad: null, nights: base.length };
  const m = mean(base), s = sd(base) * HRV_SD;
  return { avg, low: m - s, high: m + s, bad: avg == null ? null : avg < m - s, nights: base.length };
}
export function rhrState(nights, day) {
  const now = nights[day]?.rhr ?? null, prev = nights[addDays(day, -1)]?.rhr ?? null;
  const base = pick(nights, addDays(day, -2), BASE_DAYS, 'rhr', true);
  if (base.length < BASE_NIGHTS) return { now, base: null, bad: null, nights: base.length };
  const m = mean(base);
  return { now, base: m, bad: now == null || prev == null ? null : now >= m + RHR_UP && prev >= m + RHR_UP, nights: base.length };
}
export function sleepState(n) {
  if (!n || (n.sleepMin == null && n.sleepScore == null)) return null;
  return (n.sleepMin != null && n.sleepMin <= SLEEP_MIN) || (n.sleepScore != null && n.sleepScore < SLEEP_SCORE);
}
const one = (nights, day, heartOff) => {
  const h = hrvState(nights, day), r = rhrState(nights, day);
  return { sleep: sleepState(nights[day]) === true, heart: !heartOff && (h.bad === true || r.bad === true), hasNight: !!nights[day], h, r };
};
export function signals(nights, day, heartOff = false) {
  const t = one(nights, day, heartOff);
  const run = (f) => { let n = 0; while (n < 7) { const s = one(nights, addDays(day, -n), heartOff); if (!s.hasNight || !f(s)) break; n++; } return n; }; // 빈 밤은 이어짐을 끊는다
  const both = run((s) => s.sleep && s.heart), heart = run((s) => s.heart);
  return {
    sleepBad: t.sleep, heartBad: t.heart, both3: both >= 3, both7: both >= 7, heart7: heart >= 7,
    noData: !t.hasNight, hrv: t.h, rhr: t.r,
  };
}
