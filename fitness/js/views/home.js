import { h, big, btn, link, card, row, icon, note, mdw, n1 } from '../ui.js';
import { weekStart, diffDays, dow, DOW, mean } from '../rules/dates.js';
import { weekStats, mealsOf, planItem, strengthDone } from '../model.js';
import { doText, whyText, foodText, foodNote, symptomFields, offNote } from './common.js';
import { goalName } from './goals.js';

export function homeView({ S, H, ui }) {
  const { M, task, day } = H, n = S.nights[day], fourWeeks = (k) => { const v = Object.entries(S.nights).filter(([d]) => d < day && diffDays(day, d) <= 28).map(([, x]) => x[k]).filter((x) => x != null); return v.length >= 7 ? Math.round(mean(v)) : null; };
  const W = weekStats(S, weekStart(day)), wk = S.weeks[weekStart(day)], must = wk?.items.find((x) => x.day === wk.must), race = (S.settings.races ?? []).filter((r) => r.date >= day).sort((a, b) => a.date.localeCompare(b.date))[0];
  const tomorrow = planItem(S, nextDay(day));
  const T = {
    stop: () => big('지금 할 일', '진료 확인 전까지 운동을 쉬어요', '운동을 멈추고 119 또는 진료.', btn('멈춤 안내 보기', 'sheet', { v: 'stop' })),
    morning: () => big('지금 할 일', '아침 체크', M.foodOff ? '10초면 오늘 운동이 나와요.' : '10초면 오늘 운동과 먹을 양이 나와요.', [btn('시작', 'sheet', { v: 'morning' }), btn('오늘은 건너뛰기', 'skipMorning', { cls: 'quiet' })]),
    weekcheck: () => big('지금 할 일', '이번 주 점검', '3분이면 지난주를 돌아보고 다음 주를 정해요.', link('점검하기', 'goals/check', 'btn')),
    month: () => big('지금 할 일', '이번 달 재기', '매달 첫 주에 한 번, 3분이에요.', link('재기', 'health/month', 'btn')),
    post: () => big('지금 할 일', '어땠어요?', `${H.postDay === day ? '오늘' : '어제'} 운동 기록이 비었어요. 10초만요.`, btn('기록하기', 'post', { v: H.postDay })),
    session: () => big('지금 할 일', doText(M.dec), whyText(M.dec), [btn('운동 시작', 'pre'), btn('다른 걸로', 'go', { v: 'workout', cls: 'quiet' })]),
    rest: () => big('지금 할 일', M.dec.level >= 4 ? '오늘은 쉬어요' : M.strength ? '쉬는 날, 근력 20분만' : '오늘은 쉬는 날', whyText(M.dec), M.strength && !strengthDone(S, day) ? [btn('근력 했어요', 'strength'), btn('오늘은 안 할래요', 'restSeen', { cls: 'quiet' })] : btn('알겠어요', 'restSeen')),
    meal: () => big('지금 할 일', M.foodOff ? '저녁 먹기' : M.food?.eve ? `저녁, ${foodText({ ...M, food: { ...M.food, text: `밥 ${bowl(M.food.eve)} 더` } })}` : '저녁은 평소만큼', M.foodOff ? offNote : M.dec.min ? '운동한 날이니 줄이지 말고 드세요. 단백질 반찬 하나.' : '단백질 반찬 하나를 챙겨요.', btn('먹은 것 남기기', 'meal')),
    done: () => big('', '오늘은 끝', tomorrow ? `내일은 ${tomorrow.min ? `${tomorrow.name}${/km$/.test(tomorrow.name) ? '' : ` ${tomorrow.min}분`}` : '쉬는 날'}이에요.` : '푹 쉬어요.'),
  };
  return h`<p class="date">${mdw(day)}</p>${T[task]()}
  ${task !== 'stop' && M.food && task !== 'meal' && M.rec.morning ? card('먹기', h`<p class="lead">${foodText(M)}</p>${note(foodNote(M))}<div class="acts">${btn('먹은 것 남기기', 'meal', { cls: 'ghost' })}</div>`, { to: 'health/meals' }) : ''}
  ${task === 'morning' || !M.rec.morning ? card('어젯밤', n ? h`${row('g', '수면 점수', n.sleepScore, fourWeeks('sleepScore') ? `4주 평균 ${fourWeeks('sleepScore')}` : '')}${row('g', 'HRV, 7일 평균', n1(M.sig.hrv.avg) && Math.round(M.sig.hrv.avg), band(M))}` : note('Garmin 값이 아직 없어요. 느낌만으로 볼게요. 잠은 아침 체크에서 적을 수 있어요.'), { to: 'health/flow' }) : ''}
  ${card('이번 주', W ? h`${row('c', '달린 거리', h`${n1(W.km)}<span class="of"> / ${wk.runKm}km</span>`)}${row('c', '근력', h`${W.strength}<span class="of"> / ${wk.strength}회</span>`)}${must ? row('c', '이번 주 꼭 할 것', `${DOW[dow(must.day)]} ${must.name}`, W.must ? '했어요' : '나머지는 못 해도 괜찮아요') : ''}` : note('주간 계획이 아직 없어요.'), { to: 'workout/week' })}
  ${race ? card('목표', row('c', race.name || goalName(S, race.kind), `${Math.ceil(diffDays(race.date, day) / 7)}주 남음`, mdw(race.date)), { to: 'goals' }) : ''}
  ${S.canGarmin && !S.garmin?.connected ? card('Garmin 키 넣기', note('넣으면 잠, HRV, 운동이 저절로 들어와요. 준비되면 눌러서 넣어 주세요.'), { to: 'me/connect', cls: 'dim' }) : ''}
  <details class="fold alertfold" ${ui.homeSym ? h`open` : ''}><summary>${icon('alert', 18)}아픈 곳·이상 있어요</summary><div>${symptomFields(ui.draft)}<div class="acts">${btn('오늘 운동 다시 정하기', 'saveSymptoms')}</div></div></details>`;
}
const bowl = (b) => ({ 0.5: '반 공기', 1: '한 공기', 1.5: '한 공기 반', 2: '두 공기' }[b] ?? `${b}공기`);
const nextDay = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
export const band = (M) => (M.fx.heartOff ? '판정에는 안 써요' : M.sig.hrv.low == null ? `평소 범위를 모으는 중 (${M.sig.hrv.nights}/21밤)` : `평소 ${Math.round(M.sig.hrv.low)}~${Math.round(M.sig.hrv.high)}`);
