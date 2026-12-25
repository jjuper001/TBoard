// 식사량 (기획서 계산 규칙 3). 운동이 정하고 밥 공기로 말한다
export const BOWL_G = 70, SIDE_G = 85; // 밥 한 공기 탄수화물, 하루 반찬·과일·간식 탄수화물(예시 기준)
/** 쉬는 날 기준 탄수화물(g). 정한 밥 공기가 없으면 임시로 체중 1kg에 4g. 하루 3g/kg 아래로는 내리지 않는다 */
export function restCarb(kg, bowls = null) {
  if (!kg) return null;
  const g = bowls == null ? kg * 4 : bowls * BOWL_G + SIDE_G;
  return Math.round(Math.max(g, kg * 3));
}
export const halfBowl = (g) => Math.round(Math.max(0, g) / BOWL_G * 2) / 2;
export const bowlText = (b) => ({ 0: '', 0.5: '반 공기', 1: '한 공기', 1.5: '한 공기 반', 2: '두 공기', 2.5: '두 공기 반', 3: '세 공기' }[b] ?? `${b}공기`);
/** 오늘 먹을 양. 식사가 꺼진 사람은 null */
export function food({ min, hard, kg, lowFuel = false, off = false, restBowls = null }) {
  if (off || !kg) return null;
  const perKg = min <= 20 ? 0 : min <= 75 ? (hard ? 1.5 : 1) : min <= 120 ? 2 : 3;
  const perHour = min > 120 ? 60 : min > 75 ? 45 : 0;
  const during = Math.round(perHour * min / 60);
  const bowls = halfBowl(perKg * kg - during) + (lowFuel ? 0.5 : 0);
  const base = restCarb(kg, restBowls), protein = Math.round(kg * 1.6);
  const dinner = Math.ceil(bowls) / 2 === bowls / 2 ? bowls / 2 : Math.ceil(bowls) / 2; // 저녁에 더 많이
  const eve = Math.min(bowls, Math.round(dinner * 2) / 2), noon = bowls - eve;
  return {
    bowls, noon, eve, perHour, during, fill: lowFuel, base, carb: Math.round(base + perKg * kg + (lowFuel ? 35 : 0)), extraG: Math.round(perKg * kg), protein, perMeal: Math.round(protein / 4),
    text: bowls ? `밥 ${bowlText(bowls)} 더` : '쉬는 날 기준과 같게',
  };
}
