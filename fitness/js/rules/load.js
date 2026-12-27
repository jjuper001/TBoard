// 최근 운동량 읽기. Garmin의 "급성 부하"와는 다른, 앱이 운동한 시간으로 계산한 값이다
import { addDays, diffDays } from './dates.js';
export const LOAD_UP = 1.5, LOAD_MIN = 150, HARD_MIN = 90, HARD_RPE = 8;
/** acts: [{day, min, sport}], 오늘은 빼고 센다. ratio = 지난 7일 ÷ 그 앞 4주의 한 주 평균 */
export function recentLoad(acts, day) {
  const week = [0, 0, 0, 0, 0]; // 0 = 지난 7일, 1~4 = 그 앞 네 주
  for (const a of acts) { const n = diffDays(day, a.day); if (n >= 1 && n <= 35) week[Math.floor((n - 1) / 7)] += a.min || 0; }
  const had = week.slice(1).filter((x) => x > 0).length, avg = week.slice(1).reduce((a, x) => a + x, 0) / 4;
  const ratio = had >= 3 && avg > 0 ? week[0] / avg : null; // 견줄 주가 셋보다 적으면 말하지 않는다
  return { week: Math.round(week[0]), avg: Math.round(avg), ratio, high: ratio != null && ratio > LOAD_UP && week[0] >= LOAD_MIN };
}
/** 어제 센 운동이나 긴 운동을 했나. list: model.sessions */
export function hardYesterday(list, day) {
  const y = addDays(day, -1), l = list.filter((a) => a.day === y);
  return l.some((a) => a.rpe >= HARD_RPE || ['fast', 'long', 'race', 'brick', 'longswim'].includes(a.kind)) || l.reduce((s, a) => s + (a.min || 0), 0) >= HARD_MIN;
}
