import { h, big, btn, link, card, row, icon, note, mdw, n1 } from '../ui.js';
import { weekStart, diffDays, dow, DOW, addDays } from '../rules/dates.js';
import { weekStats, planItem, strengthDone, coachModel, roadOf } from '../model.js';
import { doText, whyText, foodText, symptomFields, offNote, effortTiles, mealLine } from './common.js';
import { restDay, stepText } from '../rules/coach.js';
import { SLOTS } from '../meals.js';
import { goalName } from './goals.js';
import { weekStrip } from './workout.js';
import { homeCards } from './dash.js';

/** 맨 위: 오늘 무슨 운동을 얼마나, 왜. 할 일이 이 운동이면 여기 단추가 곧 "지금 할 일"이다 */
function workoutHero({ S, H }, C) {
  const { M, task, day } = H, d = M.dec, did = M.done >= 0.5, now = task === 'session' || task === 'rest', strong = strengthDone(S, day), wait = task === 'morning';
  const acts = wait ? [btn('아침 체크', 'sheet', { v: 'morning' }), btn('오늘은 건너뛰기', 'skipMorning', { cls: 'quiet' })] : task === 'session' ? [btn('운동 시작', 'pre'), btn('다른 걸로', 'go', { v: 'workout', cls: 'quiet' })] : task === 'rest' ? (M.strength && !strong ? [btn('근력 했어요', 'strength'), btn('오늘은 안 할래요', 'restSeen', { cls: 'quiet' })] : btn('알겠어요', 'restSeen')) : '';
  const rest = !d.min, alt = rest ? restDay(d, { symptoms: M.rec.symptoms?.list, strength: M.strength, zones: S.zones, heartOff: M.fx.heartOff }) : [];
  const said = whyText(d), extra = d.level || d.softened || d.byCheck || d.noGrow || d.loadHigh || rest ? said : '';
  return h`<section class="now coach"><p class="kick">${now ? '지금 할 일 · 오늘의 운동' : did ? '오늘의 운동 · 했어요' : `오늘의 운동${wait ? ' · 지금 할 일은 아침 체크' : ''}`}</p><h2>${doText(d)}</h2>
  ${rest ? h`<ul class="alts">${alt.map(([a, b]) => h`<li><b>${a}</b> ${b}</li>`)}</ul>` : h`${effortTiles(C.rx)}${did ? '' : h`<p class="flow">${C.rx.steps.map((x) => `${stepText(x)} ${x[1].split(/[,.]/)[0]}`).join(' → ')}</p>`}`}
  <p class="why"><b>왜</b> ${extra} ${C.why.replace(' 아침 체크를 하면 느낌까지 넣어 다시 정해요.', '')}</p>${acts ? h`<div class="acts">${acts}</div>` : ''}${acts ? '' : h`<a class="more" href="#/workout">자세히 보기</a>`}</section>`;
}
function foodCard({ S, H }, C) {
  const { M } = H; if (M.foodOff) return card('오늘의 식사', note(offNote), { to: 'health/meals' });
  if (!C.menu) return card('오늘의 식사', note(M.dec.level === 5 ? '평소처럼 드세요. 못 먹겠으면 진료 때 함께 말하세요.' : '체중을 넣으면 끼니마다 먹을 것과 양이 나와요.'), { to: 'health/meals' });
  const k = S.settings.kcal !== 'hide', m = C.menu;
  return card('오늘의 식사', h`<p class="lead eatlead">${foodText(M)} <small>${M.dec.min ? `쉬는 날보다, 운동 ${M.dec.min}분 몫` : '쉬는 날 양'}</small></p><ul class="menu4">${SLOTS.map(([id, name]) => { const x = m.slots[id]; return x ? h`<li class="${x.eaten ? 'done' : ''}"><b>${name}</b><span>${x.name}<small>${x.eaten ? '남겼어요' : mealLine(x)}</small></span></li>` : ''; })}${M.food.perHour ? h`<li><b>운동 중</b><span>탄수화물 시간당 ${M.food.perHour}g<small>젤 하나를 ${Math.round(25 / M.food.perHour * 12) * 5}분마다, 물과 함께</small></span></li>` : ''}</ul>
  <p class="sum">${k ? `모두 약 ${m.total.kcal.toLocaleString('en')}kcal · ` : ''}탄수화물 ${m.total.c}g · 단백질 ${m.total.p}g</p><div class="acts">${link('메뉴와 바꿔 먹을 것', 'health/meals', 'btn')}${btn('먹은 것 남기기', 'meal', { cls: 'ghost' })}</div>`, { to: 'health/meals' });
}
/** 운동 말고 지금 할 일 하나 */
function taskStrip({ S, H }) {
  const { M, task, day } = H, one = (t, b, acts) => h`<section class="task"><p class="kick">지금 할 일</p><h2>${t}</h2>${b ? h`<p>${b}</p>` : ''}<div class="acts">${acts}</div></section>`, tomorrow = planItem(S, addDays(day, 1));
  return {
    weekcheck: () => one('이번 주 점검', '3분이면 지난주를 돌아보고 다음 주를 정해요.', link('점검하기', 'goals/check', 'btn')),
    month: () => one('이번 달 재기', '매달 첫 주에 한 번, 3분이에요.', link('재기', 'health/month', 'btn')),
    post: () => one('어땠어요?', `${H.postDay === day ? '오늘' : '어제'} 운동 기록이 비었어요. 10초만요.`, btn('기록하기', 'post', { v: H.postDay })),
    meal: () => one(M.foodOff ? '저녁 먹기' : M.food?.eve > (M.food?.cut ? 0.5 : 0) ? `저녁, 밥 ${bowl(M.food.eve - (M.food.cut ? 0.5 : 0))} 더` : M.food?.cut ? '저녁, 밥 반 공기 덜' : '저녁은 평소만큼', M.foodOff ? offNote : M.dec.min && !M.food?.cut ? '운동한 날이니 줄이지 말고 드세요.' : '단백질 반찬 하나를 챙겨요.', btn('먹은 것 남기기', 'meal')),
    done: () => one('오늘은 끝', tomorrow ? `내일은 ${tomorrow.min ? `${tomorrow.name}${/km$/.test(tomorrow.name) ? '' : ` ${tomorrow.min}분`}` : '쉬는 날'}이에요.` : '푹 쉬어요.', link('이번 주 계획', 'workout/week')),
  }[task]?.() ?? '';
}
export function homeView(ctx) {
  const { S, H, ui } = ctx, { M, task, day } = H, W = weekStats(S, weekStart(day)), wk = S.weeks[weekStart(day)], must = wk?.items.find((x) => x.day === wk.must), race = (S.settings.races ?? []).filter((r) => r.date >= day).sort((a, b) => a.date.localeCompare(b.date)), C = coachModel(S, M), road = race.length ? roadOf(S, day) : null, wp = M.weight;
  const peak = road && Math.max(...road.map((x) => x.km ?? 0));
  return h`<p class="date">${mdw(day)}</p>${task === 'stop' ? big('지금 할 일', '진료 확인 전까지 운동을 쉬어요', '운동을 멈추고 119 또는 진료.', btn('멈춤 안내 보기', 'sheet', { v: 'stop' })) : h`${workoutHero(ctx, C)}${task === 'done' ? '' : taskStrip(ctx)}`}
  ${foodCard(ctx, C)}${task === 'done' ? taskStrip(ctx) : ''}
  <details class="fold alertfold" ${ui.homeSym ? h`open` : ''}><summary>${icon('alert', 18)}아픈 곳·이상 있어요</summary><div>${symptomFields(ui.draft)}<div class="acts">${btn('오늘 운동 다시 정하기', 'saveSymptoms')}</div></div></details>
  ${card('이번 주', W ? h`${weekStrip(S, weekStart(day), day)}${row('c', '달린 거리', h`${n1(W.km)}<span class="of"> / ${wk.runKm}km</span>`)}${row('c', '근력', h`${W.strength}<span class="of"> / ${wk.strength}회</span>`)}${must ? row('c', '이번 주 꼭 할 것', `${DOW[dow(must.day)]} ${must.name}`, W.must ? '했어요' : '나머지는 못 해도 괜찮아요') : ''}` : note('주간 계획이 아직 없어요.'), { to: 'workout/week' })}
  ${race.length || wp.goal === 'lose' ? card('목표까지', h`${race.slice(0, 2).map((r) => row('c', r.name || goalName(S, r.kind), `${Math.ceil(diffDays(r.date, day) / 7)}주 남음`, mdw(r.date)))}${road ? row('c', '장거리', h`${n1(road[0].km) ?? '쉼'}<span class="of"> → ${peak}km</span>`, '이번 주 → 가장 길 때') : ''}${wp.goal === 'lose' && !M.foodOff ? row('c', '체중', h`${n1(M.kg)}<span class="of"> → ${n1(wp.to) ?? '?'}kg</span>`, wp.locks[0] ?? '쉬운 날에만 조금 덜어요') : ''}`, { to: 'goals' }) : ''}
  ${homeCards(ctx)}
  ${S.canGarmin && !S.garmin?.connected ? card('Garmin 키 넣기', note('넣으면 잠, HRV, 운동이 저절로 들어와요. 준비되면 눌러서 넣어 주세요.'), { to: 'me/connect', cls: 'dim' }) : ''}`;
}
const bowl = (b) => ({ 0.5: '반 공기', 1: '한 공기', 1.5: '한 공기 반', 2: '두 공기' }[b] ?? `${b}공기`);
export const band = (M) => (M.fx.heartOff ? '판정에는 안 써요' : M.sig.hrv.low == null ? `평소 범위를 모으는 중 (${M.sig.hrv.nights}/21밤)` : `평소 ${Math.round(M.sig.hrv.low)}~${Math.round(M.sig.hrv.high)}`);
