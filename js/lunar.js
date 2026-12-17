// 음력 ↔ 양력 변환 — 한국천문연구원(KARI) 기준 표(korean-lunar-calendar 0.4.0, MIT, 같은 폴더 .mjs)
// DOM을 쓰지 않는다. 화면·시험·서버 함수(supabase/functions/push-send)가 같은 파일을 쓴다 → 고치면 서버 함수도 다시 배포한다
// 범위: 양력 1000-02-13 ~ 2050-12-31. 범위 밖이면 null
import KoreanLunarCalendar from './korean-lunar-calendar.mjs';

const pad = (n) => String(n).padStart(2, '0');
export const LUNAR_MAX_YEAR = 2050;

// 양력 'YYYY-MM-DD' → { year, month, day, leap } (음력) 또는 null
export function solarToLunar(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date ?? ''));
  if (!m) return null;
  const c = new KoreanLunarCalendar();
  if (!c.setSolarDate(+m[1], +m[2], +m[3])) return null;
  const l = c.getLunarCalendar();
  return { year: l.year, month: l.month, day: l.day, leap: Boolean(l.intercalation) };
}

// 음력 → 양력 'YYYY-MM-DD' 또는 null (그 달에 없는 날이면 null)
export function lunarToSolar(year, month, day, leap = false) {
  const c = new KoreanLunarCalendar();
  if (!c.setLunarDate(year, month, day, Boolean(leap))) return null;
  const s = c.getSolarCalendar();
  return `${s.year}-${pad(s.month)}-${pad(s.day)}`;
}

// 음력 그 달의 마지막 날(29 또는 30). 달이 없으면 null
export function lunarMonthLength(year, month, leap = false) {
  if (lunarToSolar(year, month, 30, leap)) return 30;
  if (lunarToSolar(year, month, 29, leap)) return 29;
  return null;
}

// 음력 달·날을 양력으로. 30일이 없는 달이면 그 달 마지막 날로 (제사·생일을 건너뛰지 않는다)
export function lunarToSolarClamped(year, month, day, leap = false) {
  const hit = lunarToSolar(year, month, day, leap);
  if (hit) return hit;
  const len = lunarMonthLength(year, month, leap);
  return len ? lunarToSolar(year, month, Math.min(day, len), leap) : null;
}
