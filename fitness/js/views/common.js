// 여러 화면이 같이 쓰는 조각과 말
import { h, card, pick, note } from '../ui.js';
import { SYMPTOMS, PAINS, explain } from '../rules/today.js';
import { SPORT_OF } from '../rules/after.js';
import { hrRange, paceRange, stepText } from '../rules/coach.js';
export const LMH = [['light', '가벼움'], ['same', '평소'], ['heavy', '무거움']];
export const YNU = [['no', '없음'], ['yes', '있음'], ['unknown', '모름']];
export const PARTS = [['foot', '발·발목'], ['calf', '종아리'], ['knee', '무릎'], ['thigh', '허벅지·엉덩이'], ['back', '허리'], ['shoulder', '어깨·팔']];
export const nameOf = (o, k) => o.find((x) => x[0] === k)?.[1];
export const TAGS = [['alcohol', '술'], ['sick', '아픔'], ['travel', '여행·고지대'], ['heat', '더위'], ['none', '없음']];
export const KIND_NAME = { easy: '쉬운 조깅', fast: '빠른 달리기', long: '장거리', swim: '수영', longswim: '긴 수영', bike: '자전거', bikejog: '자전거와 조깅', brick: '자전거 뒤 달리기', race: '대회', tri: '철인', strength: '근력', other: '그 밖', rest: '쉼' };
export const sportOf = (k) => SPORT_OF[k] ?? k;
export const isLong = (min) => min > 75;
/** "1km 빠르게 4번, 60분" */
export const doText = (d) => (d.level === 5 ? '오늘은 운동을 권하지 않아요' : d.level === 4 ? '오늘은 쉬어요' : !d.min ? '쉬는 날' : /km$/.test(d.name) && d.level === 0 ? d.name : `${d.name}, ${d.min}분`);
export const whyText = (d) => explain(d);
export const foodText = (M) => (M.foodOff ? null : M.dec.level === 5 ? '평소처럼 드세요' : M.food?.text);
export function foodNote(M) {
  const f = M.food; if (!f) return '';
  const b = { 0.5: '반 공기', 1: '한 공기', 1.5: '한 공기 반', 2: '두 공기' }, t = [];
  t.push('쉬는 날 기준보다.');
  if (f.bowls) t.push(f.noon ? `점심 ${b[f.noon] ?? `${f.noon}공기`}, 저녁 ${b[f.eve] ?? `${f.eve}공기`}.` : `저녁에 ${b[f.eve]}.`);
  if (f.perHour) t.push(`운동 중에는 시간당 탄수화물 ${f.perHour}g.`);
  t.push(M.dec.min ? `운동 뒤 한 시간 안에 단백질 ${f.perMeal}g쯤.` : `단백질은 한 끼 ${f.perMeal}g쯤.`);
  if (f.cut) t.push('체중을 줄이는 중이고 쉬운 날이라 저녁 밥 반 공기와 간식을 조금 덜었어요.');
  if (f.load) t.push('대회가 이틀 안이라 탄수화물을 넉넉히 넣었어요.');
  if (f.fill) t.push('덜 먹는 신호가 있어 반 공기를 더 넣었어요.');
  if (M.rec.gi === 'bad') t.push('속이 불편하니 흰밥·죽·바나나로 바꾸고 기름진 것은 쉬어요.');
  return t.join(' ');
}
export const symptomFields = (d, key = 'symptoms') => {
  const l = d[key]?.list ?? [], pain = l.includes('leg') || l.includes('arm');
  return h`${pick(d, `${key}.list`, '어디가 어떤가요', SYMPTOMS, { multi: true, hint: '여러 개 고를 수 있어요', cls: 'stack' })}${pain ? pick(d, `${key}.pain`, '통증이 어떤가요', PAINS) : ''}`;
};
export const symptomFold = (ui, d) => h`<details class="fold" ${ui.foldOpen ? h`open` : ''}><summary>아픈 곳·이상 있어요</summary><div>${symptomFields(d)}</div></details>`;
export const lockedCard = (title, text) => card(title, note(text), { cls: 'locked' });
export const offNote = '건강 카드에 따라 식사량 제안은 꺼 두었어요. 의사나 영양사와 정한 양을 따라 주세요.';

// ── 자세한 운동과 식사 조각 (홈·운동·먹기가 같이 쓴다)
/** 강도 한 줄: 심박, 페이스, 힘든 정도 */
export const effortTiles = (rx) => (rx ? h`<dl class="tiles">${[['심박', hrRange(rx), rx.hr ? rx.zone : ''], [rx.per ? '100m 페이스' : '페이스', paceRange(rx)?.split(' ')[0], rx.per ? '' : '1km마다'], ['힘든 정도', rx.effort, '10점 만점']].filter((x) => x[1]).map(([a, b, c]) => h`<div><dt>${a}</dt><dd>${b}</dd>${c ? h`<small>${c}</small>` : ''}</div>`)}</dl>` : '');
export const stepList = (rx) => h`<ol class="stepl">${rx.steps.map((x) => h`<li><b>${stepText(x)}</b><span>${x[1]}</span></li>`)}</ol>`;
export const mealLine = (m) => m.items.filter((x) => !['kimchi', 'veg', 'soup'].includes(x.k)).map((x) => `${x.name.replace(/\(.*\)/, '')} ${x.how || x.text}`).join(', ');
