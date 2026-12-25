import { h, big, btn, link, card, row, note, pick, field, empty, hmText, hm, clock, n1, lineChart, mdw, md } from '../ui.js';
import { addDays, diffDays, mean, range } from '../rules/dates.js';
import { three, trend, hrvSinking, bedSpread, weightTrend, fuelCount } from '../rules/flow.js';
import { mealsOf, mealSum, nightsOf, weightsOf, preview, lastMonth, longRuns } from '../model.js';
import { SLOTS, usual } from '../meals.js';
import { LMH, TAGS, PARTS, nameOf, doText, whyText, foodText, foodNote, symptomFold, offNote, lockedCard } from './common.js';
import { band } from './home.js';

const showK = (S) => S.settings.kcal !== 'hide';
export function weightLine(S, day) {
  const t = weightTrend(weightsOf(S), day);
  if (!t.ready) return [`모으는 중 ${t.n} / 28일`, '28일이 모이면 많이 먹나 적게 먹나를 알려 줘요'];
  return [{ even: '큰 차이 없음', more: '늘고 있어요', less: '줄고 있어요' }[t.state], `하루 ${t.err}kcal보다 작은 차이는 알 수 없어요`];
}
export function healthView({ S, H }) {
  const { M, day } = H, n = nightsOf(S)[day] ?? {}, sum = mealSum(mealsOf(S, day)), f = M.food, [wt, wn] = weightLine(S, day), mon = lastMonth(S, day);
  const bad = [M.sig.sleepBad && '잠', M.sig.heartBad && '심장 신호'].filter(Boolean);
  return h`${card(`오늘 몸${Object.keys(n).length ? ` · ${bad.length ? `${bad.join('과 ')} 벗어남` : '평소 범위 안'}` : ''}`, h`${row('g', '수면 점수', n.sleepScore)}${row(n.byHand ? 'm' : 'g', '잔 시간', n.sleepMin && hmText(n.sleepMin))}${row('g', 'HRV, 7일 평균', M.sig.hrv.avg && Math.round(M.sig.hrv.avg), band(M))}${row('g', '안정시 심박', n.rhr, M.sig.rhr.base ? `평소 ${Math.round(M.sig.rhr.base)}` : '')}`, { to: 'health/flow' })}
  <div class="acts">${btn(M.rec.morning ? '아침 체크 고치기' : '아침 체크', 'sheet', { v: 'morning', cls: 'ghost' })}</div>
  ${card('오늘 먹기', M.foodOff ? h`${note(offNote)}${mealsOf(S, day).map((m) => row('m', nameOf(SLOTS, m.slot), m.data.name))}` : h`<p class="lead">${foodText(M)}</p>${showK(S) ? h`${row('c', '지금까지', sum.known ? `약 ${sum.kcal.toLocaleString('en')}kcal` : '기록 없음', sum.known ? `실제는 ${sum.lo.toLocaleString('en')}~${sum.hi.toLocaleString('en')} 사이일 수 있어요` : '')}${row('c', '탄수화물', h`${sum.carb}<span class="of"> / ${f.carb}g</span>`, '오늘 필요한 양까지')}${row('c', '단백질', h`${sum.protein}<span class="of"> / ${f.protein}g</span>`)}` : row('m', '남긴 끼니', `${sum.count}끼`)}`, { to: 'health/meals' })}
  <div class="acts">${btn('먹은 것 남기기', 'meal')}</div>
  ${card('체중', h`${row('m', '가장 최근', M.kg && `${n1(M.kg)}kg`)}${row('c', '체중 흐름', wt, wn)}`)}
  ${card('이번 달 재기', mon ? h`${row('c', '덜 먹는 신호', `${fuelCount(mon)}개`, '2개 이상이면 늘리지 않아요')}${S.settings.height && mon.waist ? row('c', '허리 ÷ 키', (mon.waist / S.settings.height).toFixed(2), '0.5 미만이 기준') : ''}` : note('매달 첫 주에 한 번, 3분이면 돼요.'), { to: 'health/month' })}`;
}

/** A2 아침 체크: 누르는 대로 아래 결과가 바뀐다 */
export function morningSheet({ S, H, ui }) {
  const d = ui.draft, { day } = H, n = S.nights[day], has = n?.sleepMin != null, P = preview(S, day, draftPatch(d)), ready = d.morning?.tired && d.morning?.legs;
  const off = P.sig.sleepBad || P.sig.heartBad, inj = S.card?.injuries ?? [];
  return h`${card('어젯밤', has ? h`${row('g', '수면 점수', n.sleepScore, '60 미만이면 신호')}${row('g', '잔 시간', hmText(n.sleepMin), `${n.bed != null && n.wake != null ? `${clock(n.bed)}~${clock(n.wake)}. ` : ''}6시간 이하면 신호`)}${row('g', 'HRV, 7일 평균', P.sig.hrv.avg && Math.round(P.sig.hrv.avg), band(P))}${row('g', '안정시 심박', n.rhr, P.sig.rhr.base ? `평소 ${Math.round(P.sig.rhr.base)}` : '')}` : h`${note('Garmin 잠이 아직 없어요. 느낌만으로 볼게요. 적으면 함께 볼게요.')}<div class="two">${field(d, 'sleep.bedAt', '잠든 시각', { kind: 'clock', ph: '23:40' })}${field(d, 'sleep.wakeAt', '깬 시각', { kind: 'clock', ph: '06:20' })}</div>`)}
  ${card('지금 몸', h`${pick(d, 'morning.tired', '피로, 평소보다', LMH)}${pick(d, 'morning.legs', '다리, 평소보다', LMH)}${n?.weight == null ? field(d, 'weight', '체중', { kind: 'num', unit: 'kg', hint: '안 재도 괜찮아요' }) : ''}${inj.length ? pick(d, 'injury', `${inj.map((x) => nameOf(PARTS, x)).join(', ')}은 어때요?`, [['ok', '괜찮음'], ['hurt', '아픔']]) : ''}${off ? pick(d, 'tags', '짚이는 것이 있나요?', TAGS, { multi: true, none: 'none', hint: '훈련 탓이 아닌 밤을 가려요' }) : ''}`)}
  <details class="fold" ${d.gi ? h`open` : ''}><summary>속이 불편해요</summary><div>${pick(d, 'gi', '속', [['ok', '편함'], ['bad', '더부룩함']])}</div></details>${symptomFold(ui, d)}
  <div aria-live="polite">${ready || d.symptoms?.list?.length ? h`${big('그래서 오늘 운동', doText(P.dec), whyText(P.dec))}${P.foodOff ? '' : card('그래서 오늘 식사', h`<p class="lead">${foodText(P)}</p>${note(foodNote(P))}`)}` : note('피로와 다리를 고르면 오늘 운동이 여기에 나와요.', 'center')}</div>
  <div class="acts end">${btn('저장', 'saveMorning', { off: !ready })}</div>`;
}
/** 아침 체크 초안을 하루 기록 모양으로 */
export function draftPatch(d) {
  const p = {}; if (d.morning?.tired || d.morning?.legs) p.morning = d.morning;
  for (const k of ['gi', 'injury', 'symptoms', 'weight', 'tags']) if (d[k] !== undefined) p[k] = d[k] ?? undefined;
  const s = d.sleep;
  if (s?.bedAt != null && s?.wakeAt != null) { const bed = s.bedAt > s.wakeAt ? s.bedAt - 1440 : s.bedAt; p.sleep = { bed, min: s.wakeAt - bed, bedAt: s.bedAt, wakeAt: s.wakeAt }; }
  return p;
}

const PERIOD = [['14', '2주'], ['182', '6개월'], ['365', '1년']];
export function flowView({ S, H, ui }) {
  const { M, day } = H, N = nightsOf(S), span = Number(ui.period ??= '182'), days = range(addDays(day, -span + 1), span), step = span > 60 ? 7 : 1;
  const series = (k) => { const o = []; for (let i = 0; i < days.length; i += step) { const v = days.slice(i, i + step).map((d) => N[d]?.[k]).filter((x) => x != null); if (v.length) o.push([days[Math.min(i + step - 1, days.length - 1)], mean(v)]); } return o; };
  const hrv = three(N, day, 'hrv'), sc = three(N, day, 'sleepScore'), sl = three(N, day, 'sleepMin'), rh = three(N, day, 'rhr'), b = M.sig.hrv, spread = bedSpread(N, day), sink = hrvSinking(N, day), r = (v) => v && Math.round(v), n = N[day] ?? {};
  const runs = longRuns(S, day).slice(-3).map((l) => ({ l, back: [1, 2, 3, 4].find((i) => b.low != null && N[addDays(l.day, i)]?.hrv >= b.low) })), slow = runs.filter((x) => x.back == null || x.back > 3).length;
  if (!Object.keys(S.nights).length) return card('밤 기록이 아직 없어요', h`${note('Garmin을 연결하면 잠, HRV, 안정시 심박이 저절로 쌓여요. 연결하지 않아도 아침 체크는 쓸 수 있어요.')}<div class="acts">${link('Garmin 연결하기', 'me/connect', 'btn')}</div>`);
  const [t, x] = M.fx.heartOff ? ['느낌으로 정하고 있어요', '심박에 영향 주는 약이 있거나 몰라서 심장 신호는 숫자만 보여요.'] : sink ? ['HRV가 천천히 내려가는 중', '이번 주는 늘리지 않아요. 이번 달 재기에서 덜 먹는 신호를 먼저 살펴봐요.'] : M.sig.heartBad ? ['오늘은 평소 범위를 벗어났어요', '하룻밤 신호만으로 운동을 줄이지는 않아요. 느낌도 무거우면 줄여요.'] : b.low == null ? ['평소 범위를 모으는 중', `28일 가운데 21밤이 모이면 나와요. 지금 ${b.nights}밤.`] : slow >= 2 ? ['장거리 뒤 회복이 늦어요', '최근 세 번 중 두 번이 사흘 넘게 걸렸어요. 장거리 다음 날은 쉬어 봐요.'] : ['평소 범위 안이에요', '계획을 그대로 둬요.'];
  return h`${pick(ui, 'period', '기간', PERIOD, { cls: 'seg' })}${big('한 줄로', t, x)}
  ${card('밤 HRV', h`${lineChart({ points: series('hrv'), band: b.low == null || M.fx.heartOff ? null : [b.low, b.high], label: '밤 HRV' })}${row('g', '지금', r(hrv.now), '28일 평균')}${row('g', '지난달', r(hrv.month))}${row('g', '석 달 전', r(hrv.quarter))}${b.low != null ? row('c', '목표', `${r(b.low)}~${r(b.high)} 지키기`, '높을수록 좋다고 쫓지 않아요') : ''}`)}
  ${card('잠', h`${lineChart({ points: series('sleepMin'), goal: 420, label: '잔 시간', fmt: hm })}${row('g', '지금', sl.now && `${r(sc.now) ?? '점수 없음'} · ${hm(sl.now)}`, '4주 평균, 점수와 시간')}${row('g', '지난달', sl.month && `${r(sc.month) ?? ''} · ${hm(sl.month)}`)}${row('g', '석 달 전', sl.quarter && `${r(sc.quarter) ?? ''} · ${hm(sl.quarter)}`, { up: '점수가 올랐어요', down: '점수가 내렸어요. 깨는 시각부터 지켜 봐요', flat: '점수는 그대로예요' }[trend(sc, 5)])}${row('c', '잠든 시각 차이, 7일', spread != null ? hmText(spread) : null, spread > 60 ? '1시간 넘게 흔들려요. 깨는 시각 하나부터 지켜 봐요' : '1시간 안쪽이면 좋아요')}`)}
  ${card('안정시 심박', h`${row('g', '오늘', n.rhr)}${row('g', '평소', r(M.sig.rhr.base), '28일 평균')}${row('g', '석 달 전', r(rh.quarter))}${M.sig.rhr.base ? row('c', '신호로 세는 선', `${Math.round(M.sig.rhr.base) + 5} 이상 이틀`) : ''}`)}
  ${runs.length ? card('장거리 뒤 돌아온 날', runs.map(({ l, back }) => row('c', `${md(l.day)} ${n1(l.km)}km`, back ? `${back}일` : '나흘 넘게'))) : ''}
  ${card('참고 · 판정에는 안 써요', h`${row('g', '바디배터리, 가장 높을 때', n.battery)}${row('g', '스트레스 평균', n.stress)}${row('g', '걸음', n.steps?.toLocaleString('en'))}`, { cls: 'dim' })}`;
}

export function mealsView({ S, H }) {
  const { M, day } = H, list = mealsOf(S, day), s = mealSum(list), f = M.food, k = showK(S) && !M.foodOff;
  return h`${M.foodOff ? note(offNote) : k ? big('지금까지', s.known ? `약 ${s.kcal.toLocaleString('en')}kcal` : '아직 기록이 없어요', s.known ? `실제는 ${s.lo.toLocaleString('en')}~${s.hi.toLocaleString('en')} 사이일 수 있어요. 하루 숫자로 많이 먹었다고 판정하지 않아요.` : '한 끼를 고르면 남은 끼니에 먹을 양을 알려 드려요.') : big('오늘 먹을 양', foodText(M), foodNote(M))}
  ${card('끼니', h`${SLOTS.map(([id, name]) => { const m = list.filter((x) => x.slot === id); return m.length ? m.map((x) => h`<div class="row"><span class="lab"><i class="src m" title="내가 적음">나</i>${name}<small>${x.data.name}</small></span><b class="val">${k ? (x.data.kcal ?? '숫자 없음') : ''}<button type="button" class="mini" data-act="delMeal" data-v="${x.id}" aria-label="${`${name} ${x.data.name} 지우기`}">지우기</button></b></div>`) : row('m', name, h`<span class="none">기록 없음</span>`); })}<div class="acts">${btn('먹은 것 남기기', 'meal')}</div>`)}
  ${k ? card('오늘 필요한 것까지', h`${row('c', '탄수화물', h`${s.carb}<span class="of"> / ${f.carb}g</span>`, `쉬는 날 ${f.base}${f.extraG ? ` + 운동분 ${f.extraG}` : ''}${f.fill ? ' + 채우기 35' : ''}`)}${row('c', '단백질', h`${s.protein}<span class="of"> / ${f.protein}g</span>`, '체중 1kg에 1.6g')}${row('c', '지방', `${s.fat}g`)}`) : ''}
  ${M.foodOff ? '' : card('저녁 제안', h`<p class="lead">${f.eve ? `평소보다 밥 ${({ 0.5: '반 공기', 1: '한 공기', 1.5: '한 공기 반' })[f.eve] ?? `${f.eve}공기`} 더` : '평소만큼'}</p>${note(k && s.protein >= f.protein * 0.75 ? '단백질은 거의 채웠어요. 채소와 과일을 곁들여요.' : '생선이나 두부, 달걀 같은 단백질 반찬 하나를 챙겨요.')}`)}
  ${lockedCard('사진으로 남기기', '아직 꺼 두었어요. 사진을 유료 AI 회사로 보내야 해서 허락을 받은 뒤에 열어요.')}`;
}
export function mealSheet({ S, H, ui }) {
  const d = ui.draft, all = usual(S.meals), list = d.more ? all : all.slice(0, 6), k = showK(S) && !H.M.foodOff;
  return h`${pick(d, 'slot', '언제', SLOTS, { cls: 'seg' })}
  ${card('늘 먹던 것', h`<div class="meals">${list.map((m, i) => h`<button type="button" class="meal" data-act="addMeal" data-v="${i}"><span>${m.name}${m.mine ? h`<small>자주 먹음</small>` : ''}</span>${k ? h`<b>${m.kcal}</b>` : ''}</button>`)}</div>${d.more ? '' : btn('더 보기', 'moreMeals', { cls: 'quiet' })}${k ? note('숫자는 모두 어림값이에요. 그릇 크기와 양념에 따라 30%쯤 다를 수 있어요.') : ''}`)}
  ${H.M.foodOff ? '' : card('고르기도 귀찮으면', h`<div class="chips three">${[['less', '덜'], ['same', '평소만큼'], ['more', '더']].map(([v, t]) => btn(t, 'addAmount', { v, cls: 'ghost' }))}</div>`)}
  ${card('직접 적기', h`${field(d, 'name', '음식 이름')}${k ? h`${field(d, 'kcal', '칼로리', { kind: 'num', unit: 'kcal', hint: '알 때만' })}<div class="two">${field(d, 'carb', '탄수화물', { kind: 'num', unit: 'g' })}${field(d, 'protein', '단백질', { kind: 'num', unit: 'g' })}</div>` : ''}<div class="acts">${btn('저장', 'addManual')}</div>`)}`;
}

const FUEL = [['ill', '자주 아프거나 다침'], ['mood', '잠이나 기분이 나빠짐'], ['hormone', '성욕이나 월경의 변화'], ['loss', '뜻하지 않게 살이 빠짐']];
export function monthView({ S, H, ui }) {
  const d = ui.draft, q = [1, 4, 7, 10].includes(Number(H.day.slice(5, 7))), cnt = fuelCount(d), all = FUEL.every(([k]) => d.fuel?.[k]);
  const bp = ['am', 'pm'].map((k) => d.bp?.[k]).map((v) => /^(\d{2,3})\s*\/\s*(\d{2,3})$/.exec(v ?? '')).filter(Boolean).map((m) => [+m[1], +m[2]]), hi = bp.length ? [mean(bp.map((x) => x[0])), mean(bp.map((x) => x[1]))] : null;
  return h`${card('허리둘레', h`${field(d, 'waist', '허리', { kind: 'num', unit: 'cm' })}${S.settings.height && d.waist ? row('c', '허리 ÷ 키', (d.waist / S.settings.height).toFixed(2), '0.5 미만이 기준') : ''}`)}
  ${card('요즘 이런 일이 있었나요?', h`${FUEL.map(([k, t]) => pick(d, `fuel.${k}`, t, [['no', '아니요'], ['yes', '네']]))}${note('검증된 검사지가 아니라, 덜 먹고 있지 않은지 살피려고 고른 질문이에요.')}`)}
  ${card('Garmin 앱을 보고 적기', h`${field(d, 'race.ten', '예상 기록, 10km', { kind: 'time', ph: '57:30' })}${field(d, 'race.half', '예상 기록, 하프', { kind: 'time', ph: '2:05:00' })}${field(d, 'race.full', '예상 기록, 마라톤', { kind: 'time', ph: '4:21:00' })}${field(d, 'vo2', 'VO2max', { kind: 'num', hint: '저절로 안 들어올 때' })}`)}
  ${q ? card('석 달에 한 번', h`${field(d, 'chair', '의자에서 5번 일어서기', { kind: 'num', unit: '초' })}${field(d, 'bp.am', '가정 혈압, 아침 평균', { ph: '120/75', hint: '1주일 재서 위/아래' })}${field(d, 'bp.pm', '가정 혈압, 저녁 평균', { ph: '120/75' })}${hi ? row('c', '1주일 평균', `${Math.round(hi[0])}/${Math.round(hi[1])}`, hi[0] >= 135 || hi[1] >= 85 ? '135/85 이상이에요. 진료를 받아 보세요' : '135/85 미만') : ''}`) : ''}
  ${all ? big('이번 달 결과', `덜 먹는 신호 ${cnt}개`, cnt >= 2 ? `거리와 횟수를 늘리지 않아요.${H.M.foodOff ? '' : ' 매일 밥 반 공기를 더해요.'} 이어지면 의사와 상의하세요.` : '거리를 계획대로 늘려요.') : ''}
  <div class="acts end">${btn('저장', 'saveMonth', { off: !all })}</div>`;
}
