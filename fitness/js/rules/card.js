// 건강 카드에서 켜고 끄는 것 (화면구성 S2). "모름"은 "있음"과 같게 다룬다
const yes = (v) => v !== 'no'; // 답이 비어 있어도 조심스러운 쪽
export function cardEffects(card = {}) {
  const diagnosis = yes(card.heart) || yes(card.metabolic);
  return {
    needCheck: diagnosis && card.checked !== true, // 센 운동은 의료 확인 뒤에
    foodOff: yes(card.metabolic) || yes(card.foodAvoid), // 의료 확인을 받아도 계속 꺼짐
    heartOff: yes(card.meds), // 심박 기준·HRV 판정 끔
    injuries: card.injuries ?? [],
  };
}
export const CARD_DONE = (c) => !!c && ['heart', 'metabolic', 'foodAvoid', 'meds'].every((k) => ['no', 'yes', 'unknown'].includes(c[k])) && Array.isArray(c.injuries);
