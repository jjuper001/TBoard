// 운동 뒤: 채점과 지난번 비교 (기획서 계산 규칙 6·7)
import { addDays, diffDays } from './dates.js';
export const SLOW_LIMIT = 0.05, SAME = 0.02;
/** 뒤 절반이 앞 절반보다 얼마나 느려졌나 */
export const slowdown = (h) => (h && h[0] > 0 && h[1] > 0 ? h[1] / h[0] - 1 : null);
/** 긴 운동 채점: true 맞음, false 빗나감, null 채점에서 뺌(통증이 있었거나 값이 없음) */
export function scoreLong(post) {
  if (!post || (post.pain && post.pain !== 'none')) return null;
  const s = slowdown(post.halves);
  if (s == null) return post.rpe >= 8 ? false : null;
  return s <= SLOW_LIMIT + 1e-9;
}
export const pace = (a) => (a && a.km > 0 && a.min > 0 ? a.min * 60 / a.km : null); // 초/km
const HR = (a) => a.hr ?? null;
/** 견줄 지난 운동 찾기. mode: last | m3 | best */
export function findPast(list, now, mode = 'last') {
  const same = list.filter((a) => a.id !== now.id && a.day < now.day && a.kind === now.kind && a.km > 0 && now.km > 0 && Math.abs(a.km / now.km - 1) <= 0.15 && pace(a)).sort((a, b) => b.day.localeCompare(a.day));
  if (mode === 'last') return same.find((a) => diffDays(now.day, a.day) <= 56) ?? null;
  if (mode === 'm3') return same.filter((a) => Math.abs(diffDays(addDays(now.day, -91), a.day)) <= 21).sort((a, b) => Math.abs(diffDays(addDays(now.day, -91), a.day)) - Math.abs(diffDays(addDays(now.day, -91), b.day)))[0] ?? null;
  return [...same].sort((a, b) => pace(a) - pace(b))[0] ?? null;
}
export function compare(now, past) {
  const a = pace(past), b = pace(now);
  if (!a || !b) return null;
  const d = b / a - 1, notes = [];
  const short = (x) => x.sleepMin != null && x.sleepMin <= 360;
  if (now.sleepMin != null && past.sleepMin != null && short(now) !== short(past)) notes.push(`${short(past) ? '지난번' : '이번'}은 덜 잔 날이에요.`);
  const [u, v] = [now.climb ?? 0, past.climb ?? 0];
  if (Math.max(u, v) > 30 && Math.max(u, v) > 2 * Math.min(u, v)) notes.push('오르막이 두 배 넘게 달라요.');
  return {
    state: Math.abs(d) <= SAME ? 'same' : d < 0 ? 'better' : 'worse', secs: Math.round(b - a), pct: d,
    hr: HR(now) != null && HR(past) != null ? HR(now) - HR(past) : null, notes, fair: notes.length === 0,
  };
}
/** 같은 종류가 세 번 이어 2% 넘게 느려졌나 */
export function slowing3(list) {
  let n = 0;
  for (const a of [...list].sort((x, y) => y.day.localeCompare(x.day))) { const p = findPast(list, a); const c = p && compare(a, p); if (c?.state !== 'worse') break; n++; }
  return n >= 3;
}
/** 활동을 그날 계획과 짝짓기: 같은 날, 같은 종목 묶음 */
export const SPORT_OF = { easy: 'run', fast: 'run', long: 'run', race: 'run', swim: 'swim', longswim: 'swim', bike: 'bike', bikejog: 'bike', brick: 'bike' };
export function matchPlan(item, acts) {
  if (!item || item.kind === 'rest') return null;
  const a = acts.filter((x) => x.day === item.day && x.sport === SPORT_OF[item.kind] && x.planLink !== 'none');
  if (!a.length) return null;
  return a.sort((x, y) => Math.abs((x.min ?? 0) - item.min) - Math.abs((y.min ?? 0) - item.min))[0];
}
