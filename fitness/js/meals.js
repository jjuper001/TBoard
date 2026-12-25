// 흔한 한 끼 20개. 모두 어림값이다(그릇 크기·양념에 따라 30%쯤 다를 수 있음). 식약처 자료로 바꾸기 전까지의 시작값
// [이름, kcal, 탄수화물, 단백질, 지방]
export const COMMON = [
  ['된장찌개 백반', 560, 88, 24, 12], ['김치찌개 백반', 600, 86, 26, 16], ['닭가슴살 덮밥', 580, 82, 38, 11], ['김밥 한 줄 + 달걀', 550, 74, 21, 19], ['비빔밥', 620, 96, 20, 17],
  ['생선구이 백반', 580, 78, 34, 14], ['제육덮밥', 720, 92, 31, 24], ['불고기 백반', 680, 86, 34, 22], ['순두부찌개 백반', 570, 80, 25, 16], ['국밥', 600, 78, 30, 17],
  ['칼국수', 560, 98, 20, 9], ['라면 + 밥 반 공기', 660, 110, 14, 18], ['짜장면', 790, 125, 21, 22], ['돈가스', 850, 90, 34, 38], ['샌드위치 + 우유', 520, 58, 23, 21],
  ['토스트 + 달걀', 400, 42, 16, 18], ['고구마 + 우유', 330, 56, 11, 7], ['샐러드 + 닭가슴살', 330, 18, 34, 13], ['바나나 + 요구르트', 220, 44, 6, 3], ['삶은 달걀 두 개', 150, 1, 13, 10],
].map(([name, kcal, carb, protein, fat]) => ({ name, kcal, carb, protein, fat }));
export const SLOTS = [['breakfast', '아침'], ['lunch', '점심'], ['dinner', '저녁'], ['snack', '간식']];
export const slotAt = (h) => (h < 10 ? 'breakfast' : h < 15 ? 'lunch' : h < 17 ? 'snack' : 'dinner');
/** 늘 먹던 것: 내가 자주 넣은 것 먼저, 모자라면 흔한 것 */
export function usual(meals) {
  const by = new Map();
  for (const m of meals) if (m.source !== 'amount' && m.data.name) { const o = by.get(m.data.name) ?? { n: 0, d: m.data }; o.n++; o.d = m.data; by.set(m.data.name, o); }
  const mine = [...by.values()].filter((o) => o.n >= 2).sort((a, b) => b.n - a.n).slice(0, 8).map((o) => ({ ...o.d, mine: true }));
  return [...mine, ...COMMON.filter((c) => !mine.some((m) => m.name === c.name))];
}
