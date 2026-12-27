// 끼니별 메뉴 예: 오늘 필요한 탄수화물·단백질에 맞춰 밥과 단백질 반찬의 양을 정한다. 칼로리를 채우는 계산이 아니다
// 100g당 [단백질, 지방, 탄수화물]g. 농촌진흥청 식품성분표 제7개정판(2006) 원표의 값. 채소 반찬과 국은 어림. 출처와 번호: docs/coach-dashboard/coach.md
import { diffDays } from './dates.js';
const F = {
  rice: ['밥', [3.0, 0.1, 33.2]], porridge: ['흰죽', [1.4, 0, 15.6]], bread: ['식빵', [8.3, 5.2, 51.1]], oat: ['오트밀(마른 것)', [13.7, 5.7, 69.1]], sweet: ['찐 고구마', [1.5, 0, 31.3]], potato: ['찐 감자', [3.0, 0, 15.3]], tteok: ['가래떡', [4.1, 0.8, 52.5]], noodle: ['칼국수 생면', [3.5, 1.0, 29.6]], banana: ['바나나', [1.2, 0.2, 21.1]], apple: ['사과', [0.3, 0.1, 15.8]], tangerine: ['귤', [1.0, 0.1, 10.8]],
  egg: ['삶은 달걀', [12.2, 8.7, 2.7]], tofu: ['두부', [9.3, 5.6, 1.4]], soft: ['순두부', [4.7, 3.2, 1.1]], chicken: ['구운 닭가슴살', [34.7, 1.3, 1.3]], mackerel: ['고등어구이', [25.8, 17.1, 0.4]], samchi: ['삼치구이', [23.6, 10.8, 0.1]], salmon: ['연어구이', [29.3, 7.9, 0.1]], pork: ['돼지 안심 구이', [29.9, 8.1, 0]], beef: ['소고기 우둔(익히기 전)', [21.9, 4.5, 0.1]], shrimp: ['익힌 새우', [20.9, 1.1, 0]], tuna: ['참치 통조림(국물 뺌)', [27.8, 2.8, 0.3]],
  milk: ['우유', [3.2, 3.2, 4.7]], yogurt: ['무가당 떠먹는 요구르트', [5.2, 0.8, 6.9]], soymilk: ['두유', [4.4, 3.6, 4.7]], almond: ['아몬드', [18.6, 54.2, 19.7]], kimchi: ['김치', [2.0, 0.5, 3.9]], veg: ['채소 반찬', [2, 2, 5]], soup: ['맑은 국', [1, 0.5, 1.5]],
};
/** 안 먹는 것 → 뺄 재료 */
export const AVOID = [['egg', '달걀', ['egg']], ['milk', '우유·유제품', ['milk', 'yogurt']], ['fish', '생선', ['mackerel', 'samchi', 'salmon', 'tuna']], ['shell', '새우', ['shrimp']], ['pork', '돼지고기', ['pork']], ['beef', '소고기', ['beef']], ['chicken', '닭고기', ['chicken']], ['soy', '콩·두부', ['tofu', 'soft', 'soymilk']], ['wheat', '밀가루', ['bread', 'noodle']], ['nut', '견과', ['almond']]];
// 한 단위: [g, 부르는 말]
const half = { 0.5: '반 공기', 1: '한 공기', 1.5: '한 공기 반', 2: '두 공기', 2.5: '두 공기 반' }, one = (u, n1) => (n) => (n === 1 ? n1 : `${n}${u}`);
const UNIT = {
  rice: [105, (n) => half[n / 2] ?? `${n / 2}공기`], porridge: [125, (n) => half[n / 2] ?? `${n / 2}공기`], bread: [35, (n) => `${n}장`], oat: [20, (n) => `${n * 2}숟갈`], sweet: [75, (n) => `${n / 2 >= 1 ? (n % 2 ? `${Math.floor(n / 2)}개 반` : `${n / 2}개`) : '반 개'}`], tteok: [50, (n) => (n === 1 ? '반 줄' : n % 2 ? `${Math.floor(n / 2)}줄 반` : `${n / 2}줄`)], noodle: [50, () => ''], banana: [50, (n) => (n === 1 ? '반 개' : n % 2 ? `${Math.floor(n / 2)}개 반` : `${n / 2}개`)],
  egg: [50, (n) => `${n}개`], tofu: [75, (n) => ({ 1: '4분의 1모', 2: '반 모', 3: '4분의 3모', 4: '한 모' })[n]], soft: [100, () => ''], chicken: [10, () => ''], mackerel: [10, () => ''], samchi: [10, () => ''], salmon: [10, () => ''], pork: [10, () => ''], beef: [10, () => ''], shrimp: [10, () => ''], tuna: [10, () => ''], milk: [200, one('컵', '한 컵')], soymilk: [190, one('팩', '한 팩')], yogurt: [100, one('통', '한 통')], almond: [10, () => '열 알쯤'], apple: [100, (n) => (n === 1 ? '반 개' : n % 2 ? `${Math.floor(n / 2)}개 반` : `${n / 2}개`)], tangerine: [80, (n) => `${n}개`], kimchi: [40, () => ''], veg: [70, () => '한 접시'], soup: [200, () => '한 그릇'], potato: [100, (n) => `${n}개`],
};
const item = (k, n) => { const g = UNIT[k][0] * n, [p, f, c] = F[k][1].map((x) => x * g / 100); return { k, n, name: F[k][0], g, how: UNIT[k][1](n), p, f, c }; };
const amountText = (x) => (['kimchi', 'veg', 'soup'].includes(x.k) ? x.how || '조금' : `${x.how ? `${x.how}, ` : ''}${x.g}${x.k === 'milk' || x.k === 'soymilk' ? 'ml' : 'g'}`);

// 메뉴: [id, 이름, 밥 자리(양을 맞춤), 단백질 자리(양을 맞춤), 그대로 두는 것 {재료: 단위 수}, 꼬리표]. gentle = 속이 불편한 날, pre = 긴 운동 전 아침(기름과 섬유가 적음)
const M = {
  breakfast: [
    ['b1', '밥과 달걀, 두부', 'rice', 'egg', { tofu: 1, veg: 1, kimchi: 1 }], ['b2', '토스트와 달걀, 우유', 'bread', 'egg', { milk: 1, tangerine: 1 }, 'pre'], ['b3', '바나나 오트밀', 'oat', 'egg', { milk: 1, banana: 1 }], ['b4', '고구마와 달걀, 요구르트', 'sweet', 'egg', { yogurt: 1, apple: 1 }], ['b5', '밥과 순두부찌개', 'rice', 'soft', { egg: 1, kimchi: 1 }], ['b6', '흰밥과 참치', 'rice', 'tuna', { soup: 1 }, 'pre'], ['b7', '흰죽과 달걀', 'porridge', 'egg', { banana: 1 }, 'gentle pre'], ['b8', '밥과 두부구이', 'rice', 'tofu', { veg: 1, soup: 1 }, 'plain'], ['b9', '떡과 두유', 'tteok', 'soymilk', { banana: 1 }, 'pre plain'],
  ],
  lunch: [
    ['l1', '닭가슴살 덮밥', 'rice', 'chicken', { veg: 1, kimchi: 1 }], ['l2', '소불고기 백반', 'rice', 'beef', { veg: 2, soup: 1 }], ['l3', '연어구이 백반', 'rice', 'salmon', { veg: 1, soup: 1 }], ['l4', '두부조림 백반', 'rice', 'tofu', { veg: 2, kimchi: 1 }, 'plain'], ['l5', '달걀 비빔밥', 'rice', 'beef', { veg: 2, egg: 1 }], ['l6', '참치 주먹밥과 국', 'rice', 'tuna', { veg: 1, soup: 1 }], ['l7', '닭 칼국수', 'noodle', 'chicken', { veg: 1, kimchi: 1 }], ['l8', '새우볶음밥', 'rice', 'shrimp', { veg: 1, egg: 1 }], ['l9', '흰죽과 닭가슴살', 'porridge', 'chicken', { banana: 1 }, 'gentle'],
  ],
  dinner: [
    ['d1', '고등어구이 백반', 'rice', 'mackerel', { veg: 1, soup: 1, kimchi: 1 }], ['d2', '돼지 안심 구이와 쌈', 'rice', 'pork', { veg: 2, kimchi: 1 }], ['d3', '순두부찌개 백반', 'rice', 'soft', { egg: 1, veg: 1, kimchi: 1 }], ['d4', '소고기뭇국과 밥', 'rice', 'beef', { soup: 1, veg: 1, kimchi: 1 }], ['d5', '삼치구이 백반', 'rice', 'samchi', { veg: 2, soup: 1 }], ['d6', '닭가슴살과 채소볶음', 'rice', 'chicken', { veg: 2, soup: 1 }], ['d7', '연어 덮밥', 'rice', 'salmon', { veg: 2 }], ['d8', '두부김치와 밥', 'rice', 'tofu', { kimchi: 2, veg: 1 }, 'plain'], ['d9', '달걀찜과 흰밥', 'rice', 'egg', { soup: 1, banana: 1 }, 'gentle'],
  ],
  snack: [
    ['s1', '요구르트와 바나나', 'banana', 'yogurt', { almond: 1 }], ['s2', '고구마와 우유', 'sweet', 'milk', {}], ['s3', '달걀과 귤', 'tangerine', 'egg', {}], ['s4', '떡과 두유', 'tteok', 'soymilk', {}, 'plain'], ['s5', '닭가슴살과 사과', 'apple', 'chicken', {}], ['s6', '바나나와 우유', 'banana', 'milk', {}, 'gentle'], ['s7', '바나나와 두유', 'banana', 'soymilk', {}, 'gentle plain'],
  ],
};
const MAXS = { rice: 4, porridge: 5, bread: 5, oat: 5, sweet: 5, tteok: 5, noodle: 7, banana: 6, tangerine: 4, apple: 3 }, MAXP = { egg: 3, tofu: 4, soft: 4, milk: 2, soymilk: 2, yogurt: 2, chicken: 14, mackerel: 15, samchi: 15, salmon: 14, pork: 14, beef: 18, shrimp: 16, tuna: 13 }, MINP = { tofu: 2, soft: 2, chicken: 4, mackerel: 6, samchi: 6, salmon: 6, pork: 6, beef: 7, shrimp: 6, tuna: 5 };
const clamp = (x, a, b) => Math.max(a, Math.min(b, Math.round(x)));
function build(m, slot, C, P) {
  const [id, name, st, pr, fix, tag = ''] = m, fixed = Object.entries(fix).map(([k, n]) => item(k, n)), fc = fixed.reduce((a, x) => a + x.c, 0), fp = fixed.reduce((a, x) => a + x.p, 0), S1 = item(st, 1), P1 = item(pr, 1);
  let s = 1, p = 1;
  for (let i = 0; i < 3; i++) { p = clamp((P - fp - S1.p * s) / P1.p, MINP[pr] ?? 1, MAXP[pr]); s = clamp((C - fc - P1.c * p) / S1.c, 1, MAXS[st]); } // 서로 조금씩 들어 있어 몇 번 되풀이한다
  const items = [item(st, s), item(pr, p), ...fixed], sum = (k) => items.reduce((a, x) => a + x[k], 0), c = sum('c'), pp = sum('p'), f = sum('f');
  return { id, slot, name, tag, staple: st, main: pr, items: items.map((x) => ({ ...x, text: amountText(x) })), c: Math.round(c), p: Math.round(pp), f: Math.round(f), kcal: Math.round((c * 4 + pp * 4 + f * 9) / 10) * 10 };
}
/** 바꿔 먹기: 같은 탄수화물·단백질이 되는 다른 재료의 양 */
export function swapsOf(meal, ban = new Set()) {
  const r10 = (x) => Math.round(x / 10) * 10, st = meal.items[0], s = st.k === 'rice' && st.n > 2 ? item('rice', 2) : st, p = meal.items[1]; // 밥이 많으면 한 공기만큼만 견준다
  s.text ??= amountText(s);
  const list = (ks, v, i, step) => ks.filter((k) => k !== s.k && k !== p.k && !ban.has(k)).map((k) => { const g = v / F[k][1][i] * 100, n = step[k] ? Math.max(1, Math.round(g / UNIT[k][0])) : 0; return `${F[k][0]} ${n ? `${UNIT[k][1](n)}(${n * UNIT[k][0]}g)` : `${r10(g)}g`}`; });
  return { staple: { from: `${s.name} ${s.text}`, to: list(['rice', 'sweet', 'bread', 'tteok', 'potato'], s.c, 2, { rice: 1, sweet: 1, bread: 1, tteok: 1, potato: 1 }).slice(0, 4) }, main: { from: `${p.name} ${p.text}`, to: list(['chicken', 'egg', 'tofu', 'mackerel', 'pork', 'beef', 'tuna'], p.p, 0, { egg: 1, tofu: 1 }).filter((x) => !/달걀 [4-9]개|undefined/.test(x)).slice(0, 4) } };
}
const SHARE = { breakfast: 0.25, lunch: 0.3, dinner: 0.3, snack: 0.15 };
/**
 * o: { food(rules/food.js), day, long(오늘이 75분 넘는 운동), gi, avoid:[안 먹는 것], pick:{끼니:번째}, eaten:[{slot, carb, protein}] }
 * 남긴 끼니가 적었으면 남은 끼니에 조금 더하기만 하고, 많이 먹었다고 줄이지는 않는다
 */
export function menu(o) {
  const f = o.food; if (!f) return null;
  const ban = new Set(AVOID.filter(([k]) => o.avoid?.includes(k)).flatMap((x) => x[2])), rest = f.base + (f.fill ? 35 : 0), bowl = 70;
  const target = { breakfast: rest * SHARE.breakfast, lunch: rest * SHARE.lunch + f.noon * bowl, dinner: rest * SHARE.dinner + f.eve * bowl, snack: rest * SHARE.snack };
  if (f.fill) for (const k of ['noon', 'eve']) { const s = k === 'noon' ? 'lunch' : 'dinner'; if (f[k] >= 0.5) { target[s] -= 35; break; } } // 채우기 반 공기는 f.noon·f.eve에 이미 들어 있다
  if (f.cut) { target.dinner -= 35; target.snack -= f.cut - 35; }
  if (f.gain) target.snack += 20;
  const over = target.dinner - 135; if (over > 0) { target.dinner -= over; target.breakfast += over / 2; target.snack += over / 2; } // 한 끼 밥 두 공기까지만
  const lo = target.lunch - 135; if (lo > 0) { target.lunch -= lo; target.snack += lo; }
  const done = new Map(); for (const e of o.eaten ?? []) { const d = done.get(e.slot) ?? { c: 0, p: 0, known: true }; if (e.carb == null || e.protein == null) d.known = false; d.c += e.carb || 0; d.p += e.protein || 0; done.set(e.slot, d); }
  let owe = [0, 0], short = 0; // 반 공기 단위로 맞추다 남거나 모자란 양은 다음 끼니로 넘긴다
  for (const [s, d] of done) if (d.known) short += Math.max(0, target[s] - d.c);
  const seed = Math.abs(diffDays(o.day, '2026-01-05')), slots = {};
  for (const [i, s] of ['breakfast', 'lunch', 'dinner', 'snack'].entries()) {
    const ok = M[s].filter((m) => ![m[2], m[3], ...Object.keys(m[4])].some((k) => ban.has(k))), tag = (t) => ok.filter((m) => (m[5] ?? '').split(' ').includes(t));
    let list = o.gi === 'bad' ? tag('gentle') : s === 'breakfast' && o.long ? tag('pre') : ok.filter((m) => !/gentle/.test(m[5] ?? ''));
    if (!list.length) list = ok.length ? ok : M[s].filter((m) => ![m[2], m[3]].some((k) => ban.has(k)));
    if (s === 'dinner' && slots.lunch) { const l = list.filter((m) => m[3] !== slots.lunch.main); if (l.length) list = l; }
    if (!list.length) { slots[s] = null; continue; }
    const add = !done.has(s) && short >= 25 && (s === 'dinner' || s === 'snack') ? Math.min(35, short) : 0; if (add) short -= add;
    const T = Math.max(15, target[s] + add + owe[0]), P = f.protein / 4 + owe[1], all = list.map((m) => build(m, s, T, P)), off = (x) => Math.abs(x.c - T) + 1.5 * Math.abs(x.p - P), fit = all.filter((x) => Math.abs(x.c - T) <= 14 && Math.abs(x.p - P) <= 7), can = fit.length >= 2 ? fit : [...all].sort((x, y) => off(x) - off(y)).slice(0, 3); // 양이 맞는 메뉴 가운데서 날마다 돌린다
    slots[s] = { ...can[(seed + i * 2 + (o.pick?.[s] ?? 0)) % can.length], eaten: done.has(s), added: add > 0, choices: can.length }; slots[s].swaps = swapsOf(slots[s], ban); owe = [T - slots[s].c, P - slots[s].p];
  }
  const l = Object.values(slots).filter(Boolean), t = (k) => l.reduce((a, x) => a + x[k], 0);
  return { slots, total: { c: t('c') + f.during, p: t('p'), f: t('f'), kcal: t('kcal') + f.during * 4 }, bowls: l.reduce((a, x) => a + x.items.filter((y) => y.k === 'rice').reduce((b, y) => b + y.n / 2, 0), 0) };
}
/** 운동 앞·중·뒤에 먹는 것 (AND/DC/ACSM 2016). 숫자는 큰 틀이고 훈련에서 먼저 시험한다 */
export function around(food, { min, kg }) {
  if (!food || !min) return [];
  const out = [];
  if (min > 60) out.push(['운동 전', `2~3시간 전에 탄수화물 ${Math.round(kg)}~${Math.round(kg * 2)}g`, '밥 한 공기나 토스트 두 장에 바나나. 기름진 것과 섬유 많은 것은 피해요']); else out.push(['운동 전', '한 시간 넘게 비었으면 바나나 하나', '아니면 물만']);
  if (food.perHour) { const every = Math.round(25 / food.perHour * 60 / 5) * 5; out.push(['운동 중', `시간당 탄수화물 ${food.perHour}g`, `젤 하나(약 25g)를 ${every}분마다. 물은 시간당 400~800ml, 목마른 만큼`]); }
  out.push(['운동 뒤 한 시간 안', `단백질 ${food.perMeal}g쯤`, '아래 간식이나 다음 끼니로 채워요']);
  return out;
}
export { SHARE, F as FOODS };
