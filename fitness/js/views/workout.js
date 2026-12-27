import { h, big, btn, link, card, row, note, pick, field, hmText, hms, hm, paceText, kmText, n1, md } from '../ui.js';
import { addDays, weekStart, dow, DOW, diffDays } from '../rules/dates.js';
import { swaps, weekStats, doneOf, actOf, itemOf, strengthDone, preview, skipPre, sessions, draftWeek, rec, coachModel } from '../model.js';
import { findPast, pace, slowdown, scoreLong } from '../rules/after.js';
import { LEVELS, PAINS } from '../rules/today.js';
import { food, bowlText } from '../rules/food.js';
import { LMH, PARTS, doText, whyText, symptomFold, nameOf, KIND_NAME, isLong, sportOf, effortTiles, stepList } from './common.js';
import { restDay, strengthMoves } from '../rules/coach.js';
import { around } from '../rules/menu.js';

const GOAL = { fast: '기본 속도 올리기', long: '오래 달리는 힘', easy: '몸을 풀며 거리 쌓기', swim: '수영 감각 지키기', bike: '다리를 쉬게 하며 지구력 지키기', bikejog: '다리를 쉬게 하며 지구력 지키기', brick: '자전거 뒤에 달리는 다리 만들기', longswim: '쉬지 않고 가는 거리 늘리기', rest: '회복' };

export const weekStrip = (S, monday, day) => h`<ol class="strip">${S.weeks[monday].items.map((x) => { const v = doneOf(S, x.day), it = itemOf(S, x.day); return h`<li class="${x.day === day ? 'today' : ''} ${v >= 0.5 ? 'did' : v === 0 && x.day < day ? 'miss' : ''}"><b>${DOW[dow(x.day)]}</b><span>${{ rest: '쉼', easy: '조깅', fast: '빠름', long: n1(it.km), swim: '수영', bike: '자전거', bikejog: '자전거', brick: '이어서', longswim: '긴수영', race: '대회' }[it.kind]}</span><i>${v >= 0.5 ? '했음' : x.strength ? (strengthDone(S, x.day) ? '근력 함' : '근력') : ''}</i></li>`; })}</ol>`;

export function workoutView({ S, H }) {
  const { M, day } = H, d = M.dec, mon = weekStart(day), W = weekStats(S, mon), wk = S.weeks[mon], sw = swaps(S, day), m = M.rec.morning ?? {}, r = M.rec, on = d.min > 0, open = on && !r.post, C = coachModel(S, M), alts = restDay(d, { symptoms: r.symptoms?.list, strength: M.strength, zones: S.zones, heartOff: M.fx.heartOff });
  return h`${big('오늘의 운동', doText(d), whyText(d), M.stopped ? btn('멈춤 안내 보기', 'sheet', { v: 'stop' }) : !on ? (M.strength ? (strengthDone(S, day) ? h`<span class="did-t">근력 했어요</span>` : btn('근력 했어요', 'strength')) : '') : r.post ? btn('기록 고치기', 'post', { v: day, cls: 'quiet' }) : r.startedAt || M.act || r.done ? btn('어땠어요? 기록하기', 'post', { v: day }) : btn('운동 시작', 'pre'))}
  ${on ? card('이렇게 해요', h`${effortTiles(C.rx)}${stepList(C.rx)}${note([`${C.rx.talk}.`, C.rx.paceNote && `${C.rx.paceNote}.`, C.rx.tip].filter(Boolean).join(' '))}${!C.rx.hr && !M.fx.heartOff && sportOf(d.kind) !== 'swim' ? note('Garmin 심박 구간이 들어오면 심박 범위도 보여요.') : ''}`) : ''}
  ${!on && alts.length ? card('쉬는 날에는 이렇게', alts.map(([a, t]) => row('c', a, '', t))) : ''}
  ${M.strength && !strengthDone(S, day) ? card('근력 20분', h`${strengthMoves(S.card?.injuries).map(([n, t]) => row('c', n, t))}${note('아프면 그 동작은 빼요. 마지막 두 번이 조금 힘들 만큼만.')}`) : ''}
  ${on && !M.foodOff && M.food ? card('이 운동의 먹기', around(M.food, { min: d.min, kg: M.kg }).map(([a, b, c]) => h`<div class="eat"><b>${a}</b><p>${b}<small>${c}</small></p></div>`), { to: 'health/meals' }) : ''}
  ${card('왜 이 운동인가', h`${note(C.why)}${row('c', '목적', GOAL[d.kind])}${row('m', '피로', m.tired && nameOf(LMH, m.tired))}${row('m', '다리', m.legs && nameOf(LMH, m.legs))}${row('g', '잠', M.sig.noData ? '값 없음' : M.sig.sleepBad ? '모자람' : '평소')}${row('g', '심장 신호', M.fx.heartOff ? '판정에서 뺌' : M.sig.hrv.bad == null && M.sig.rhr.bad == null ? '모으는 중' : M.sig.heartBad ? '벗어남' : '평소', 'HRV와 안정시 심박')}${row('c', '최근 운동량', C.load.ratio == null ? '모으는 중' : C.load.high ? '많이 늘었음' : '평소', C.load.ratio == null ? '견줄 주가 셋 넘게 있어야 해요' : `지난 7일 ${hmText(C.load.week)}, 그 앞 4주 평균 ${hmText(C.load.avg)}`)}${row('c', '판정', d.softened ? '센 운동만 바꿈' : LEVELS[d.level])}`)}
  ${wk ? card('이번 주', h`${weekStrip(S, mon, day)}${row('c', '달린 거리', h`${n1(W.km)}<span class="of"> / ${wk.runKm}km</span>`)}${row('c', '근력', h`${W.strength}<span class="of"> / ${wk.strength}회</span>`)}`, { to: 'workout/week' }) : ''}
  ${open && !r.startedAt && sw.length ? card('오늘 바꾸기', h`<div class="chips">${sw.map((x) => btn(x.label, 'swap', { v: x.id, cls: 'ghost' }))}</div>${r.swap ? btn('원래 계획으로', 'unswap', { cls: 'quiet' }) : ''}`) : r.swap && !r.post ? h`<div class="acts">${btn('원래 계획으로', 'unswap', { cls: 'ghost' })}</div>` : ''}
  ${open && !M.act ? card('Garmin에 안 올라왔나요?', h`<div class="chips">${[['all', '했어요'], ['part', '일부만 했어요'], ['other', '다른 운동을 했어요']].map(([v, t]) => btn(t, 'mark', { v, cls: 'ghost' }))}</div>`) : ''}
  ${M.act ? card('들어온 활동', h`${row('g', KIND_NAME[M.act.sport] ?? { run: '달리기' }[M.act.sport], h`${kmText(M.act.km) ?? ''} ${hmText(M.act.min)}`)}${r.unlink ? '' : note('이 계획과 짝지었어요.')}`) : ''}`;
}

/** B2 운동 전 체크 */
export function preSheet({ S, H, ui }) {
  const d = ui.draft, { M, day } = H, no = !M.rec.morning, P = preview(S, day, { pre: d.pre, symptoms: d.symptoms }), skip = skipPre(M, ui.now), list = sessions(S);
  const past = findPast(list, { id: 'now', day, kind: M.dec.kind, km: M.item.km ?? list.find((x) => x.kind === M.dec.kind && x.day < day)?.km ?? 0 }), ready = P.dec.level >= 4 || ((skip || d.pre?.feel) && (!no || (d.pre?.tired && d.pre?.legs)));
  return h`${past ? card('지난번 같은 운동', h`${row('g', '평균 페이스', past.sport === 'run' ? `${paceText(pace(past))} /km` : hmText(past.min))}${row('m', '힘든 정도', past.rpe)}${row('m', '운동 전 몸', { better: '나음', same: '같음', heavy: '무거움' }[past.pre])}`) : ''}
  ${no ? card('아침을 건너뛰었어요', h`${pick(d, 'pre.tired', '피로, 평소보다', LMH)}${pick(d, 'pre.legs', '다리, 평소보다', LMH)}`) : ''}
  ${skip ? note('아침 체크를 막 했고 걸린 것이 없어서 묻지 않을게요.', 'center') : card('지금 몸', pick(d, 'pre.feel', '아침보다', [['better', '나음'], ['same', '같음'], ['heavy', '무거움']]))}
  ${symptomFold(ui, d)}
  <div aria-live="polite">${big('이렇게 해요', doText(P.dec), whyText(P.dec))}</div>
  ${P.dec.min && !M.foodOff ? card('먹기', h`${row('c', '간식', '바나나 하나', '한 시간 넘게 비었으면')}${P.food?.perHour ? row('c', '운동 중', `시간당 탄수화물 ${P.food.perHour}g`) : ''}${row('c', '물', '챙기기')}`) : ''}
  <div class="acts end">${P.dec.level === 5 ? btn('멈춤 안내 보기', 'preStop') : P.dec.level === 4 || !P.dec.min ? btn('오늘은 쉴게요', 'preRest') : btn('시작', 'start', { off: !ready })}</div>`;
}

/** B3 운동 뒤 기록 */
export function postSheet({ S, H, ui }) {
  const d = ui.draft, day = ui.postDay, it = itemOf(S, day), a = actOf(S, day), r = rec(S, day), k = r.locked?.kind ?? it?.kind, long = isLong(a?.min ?? d.min ?? r.locked?.min ?? it?.min ?? 0), swim = sportOf(k) === 'swim', pain = d.pain && d.pain !== 'none';
  const s = slowdown(d.halves), bad = pain && ['limp', 'bone', 'rest'].includes(d.painKind);
  return h`${a ? card('Garmin에서 왔어요', h`${row('g', '거리', kmText(a.km))}${row('g', '시간', a.min >= 60 ? hms(a.min * 60) : hmText(a.min))}${a.sport === 'run' ? row('g', '평균 페이스', `${paceText(pace(a))} /km`) : ''}${row('g', '평균 심박', a.hr)}`) : card('얼마나 했나요', h`<div class="two">${field(d, 'km', '거리', { kind: 'num', unit: 'km' })}${field(d, 'min', '시간', { kind: 'num', unit: '분' })}</div>`)}
  ${card('10초만', h`${pick(d, 'rpe', '힘든 정도 (0~10)', [[3, '~3'], [4, '4'], [5, '5'], [6, '6'], [7, '7'], [8, '8+']], { cls: 'six' })}${pick(d, 'body', '지금 몸', LMH)}${pick(d, 'pain', swim ? '어깨·팔' : '아픈 곳', [['none', '없음'], ['some', '조금'], ['hurt', '아픔']])}${pain ? h`${pick(d, 'parts', '부위', PARTS, { multi: true })}${pick(d, 'painKind', '통증이 어떤가요', PAINS)}` : ''}${bad ? note('쉬고, 진료를 받아 보세요. 다음 운동은 통증이 가라앉은 뒤에 해요.', 'warn') : pain ? note('이번 결과는 채점에서 빼고, 다음 장거리는 같은 거리로 해요.') : ''}`)}
  ${long ? card('긴 운동이라 조금 더', h`${H.M.foodOff ? '' : pick(d, 'fuel', '운동 중 먹은 것', [['water', '물만'], ['gel1', '젤 1'], ['gel2', '젤 2'], ['gel3', '젤 3 이상']])}${pick(d, 'gi', '속', [['ok', '편함'], ['bad', '더부룩함']])}${swim ? '' : h`<div class="two">${field(d, 'halves.0', '앞 절반 시간', { kind: 'time', ph: '57:30' })}${field(d, 'halves.1', '뒤 절반 시간', { kind: 'time', ph: '59:20' })}</div>${s != null ? row('c', '느려진 정도', `${Math.round(s * 100)}%`, '예측 5% 안쪽') : note('시계의 1km 기록에서 앞뒤 절반을 더해 적어요. 비워 두면 다음 장거리는 늘지 않아요.')}`}`) : ''}
  ${symptomFold(ui, d)}<div class="acts end">${btn('저장', 'savePost', { off: !(d.rpe && d.body && d.pain) && !d.symptoms?.list?.includes('danger') })}</div>`;
}

export function stopSheet({ S }) {
  const s = S.settings.stop;
  return h`<section class="now stop"><h2>운동을 멈추고 119 또는 진료.</h2><div class="acts"><a class="btn" href="tel:119">119 전화</a></div></section>
  ${card('누른 증상', row('m', '가슴 통증·실신·혼란·물속 숨참', s ? md(s.day) : ''))}
  ${card('그동안', h`${row('c', '운동 제안', '쉼')}${row('c', '식사', '평소처럼')}`)}
  <div class="acts end">${btn('진료 확인했어요', 'clearStop', { cls: 'ghost' })}${btn('아직이에요', 'close')}</div>${note('이 앱은 병을 판단하지 않아요. 안내 문구는 의료인 확인을 받기 전이라 한 문장만 보여요.')}`;
}

export function weekView({ S, H, ui }) {
  const now = weekStart(H.day), which = (ui.week ??= 'this'), mon = which === 'this' ? now : addDays(now, 7), p = S.weeks[mon] ?? draftWeek(S, mon), saved = !!S.weeks[mon], must = p.items.find((x) => x.day === p.must);
  const EFF = { easy: '심박 2구간, 이야기할 수 있게', fast: '심박 4구간, 힘든 정도 7', long: '심박 2~3구간, 짧게 말할 수 있게', swim: '100m씩 끊어 조금 빠르게', longswim: '쉬지 않고 같은 속도', bike: '심박 2구간, 가볍게', bikejog: '심박 2구간, 가볍게', brick: '내려서 바로 달리기', race: '', rest: '산책이나 늘리기' }, eat = (it) => { if (H.M.foodOff) return ''; const f = food({ min: it.min || 0, hard: it.kind === 'fast', kg: H.M.kg, restBowls: S.settings.restBowls, lowFuel: H.M.food?.fill }); return f ? (f.bowls ? `밥 ${bowlText(f.bowls)} 더${f.perHour ? `, 운동 중 시간당 ${f.perHour}g` : ''}` : '밥은 기준만큼') : ''; };
  return h`${pick(ui, 'week', '주', [['this', '이번 주'], ['next', '다음 주']], { cls: 'seg' })}
  ${must ? big('이 주에 꼭 할 것 하나', must.name, `${DOW[dow(must.day)]}요일. 나머지는 못 해도 괜찮아요. ${p.why}`) : big('', '쉬어 가는 주', p.why)}
  ${p.holdWhy?.length || p.notes?.length ? card('이렇게 정한 까닭', h`<ul>${[...(p.holdWhy ?? []), ...(p.notes ?? [])].map((x) => h`<li>${x}</li>`)}</ul>`) : ''}
  ${card('요일별', h`${p.items.map((x) => { const v = saved ? doneOf(S, x.day) : null, it = saved ? itemOf(S, x.day) : x; return row('c', h`<span class="dowb">${DOW[dow(x.day)]}</span>${it.name}`, it.min ? (it.kind === 'long' ? hmText(it.min) : `${it.min}분`) : '', [EFF[it.kind], x.strength && `근력 ${x.strength}분`, eat(it), it.kind === 'bikejog' && it.bike && `자전거 ${it.bike}분 + 조깅 ${it.jog}분`, v >= 0.5 && '했어요'].filter(Boolean).join(' · '), x.day === p.must ? 'must' : ''); })}${note(H.M.foodOff ? '그날 아침 몸 상태에 따라 더 쉽게 바뀔 수 있어요.' : '밥은 쉬는 날 기준보다 더하는 양이에요. 그날 아침 몸 상태에 따라 운동이 쉬워지면 밥도 함께 바뀌어요.')}`)}
  ${card('합계', h`${row('c', '달리는 거리', `${p.runKm}km`)}${row('c', '쓰는 시간', hmText(p.min), `쓸 수 있는 시간의 90%인 ${hmText(p.cap)}까지`)}${row('c', '근력', `${p.strength}회`)}${row('c', '늘리기', p.cycle === 3 ? '줄이는 주' : `${(p.cycle % 4) + 1}주째`, '3주 늘리고 1주 줄여요')}`)}
  ${must && ['long', 'longswim', 'brick'].includes(must.kind) && must.day >= H.day ? h`<details class="fold"><summary>요일 바꾸기</summary><div><p class="note">꼭 할 것을 어느 날로 옮길까요? 그날 운동과 맞바꿔요.</p><div class="chips seven">${p.items.filter((x) => x.day >= H.day).map((x) => btn(DOW[dow(x.day)], 'moveMust', { v: x.day, cls: x.day === must.day ? 'on ghost' : 'ghost' }))}</div></div></details>` : ''}
  ${p.confirmed ? note('확정한 계획이에요.', 'center') : h`<div class="acts end">${btn('이대로 확정', 'confirmWeek', { v: mon })}</div>`}`;
}
