import { h, big, btn, link, card, row, note, pick, empty, hmText, hms, paceText, kmText, n1, md, mdw, lineChart, bars } from '../ui.js';
import { addDays, weekStart, dow, DOW, diffDays, range } from '../rules/dates.js';
import { sessions, longest, weekStats } from '../model.js';
import { findPast, compare, pace, slowdown, scoreLong } from '../rules/after.js';
import { three, vdot } from '../rules/flow.js';
import { actMore } from './dash.js';
import { KIND_NAME, nameOf, LMH, lockedCard } from './common.js';
export const SPORTS = [['all', '전체'], ['run', '달리기'], ['swim', '수영'], ['bike', '자전거'], ['strength', '근력']];
const WORD = { better: '좋아짐', same: '비슷', worse: '느려짐' };
const sum = (a, k) => a.reduce((x, y) => x + (y[k] || 0), 0);
const swimPace = (a) => (a.km ? a.min * 60 / (a.km * 10) : null);
const speed = (a) => (a.sport === 'swim' ? swimPace(a) && `${paceText(swimPace(a))} /100m` : a.sport === 'run' && pace(a) ? `${paceText(pace(a))} /km` : null);
export function historyView({ S, H, ui }) {
  const f = (ui.sport ??= 'all'), mon = (ui.month ??= H.day.slice(0, 7)), all = sessions(S), list = all.filter((a) => f === 'all' || a.sport === f), first = `${mon}-01`, len = diffDays(addDays(first, 32).slice(0, 8) + '01', first), inM = list.filter((a) => a.day.startsWith(mon)), lead = (dow(first) + 6) % 7;
  const recent = list.filter((a) => a.day.slice(0, 7) <= mon).slice(0, ui.moreHist ? 60 : 8), strong = Object.keys(S.days).filter((d) => d.startsWith(mon) && S.days[d].strength).length;
  if (!all.length) return card('아직 운동 기록이 없어요', h`${note('운동 뒤 기록을 남기거나 Garmin을 연결하면 여기에 쌓여요.')}<div class="acts">${link('Garmin 연결하기', 'me/connect', 'btn')}</div>`);
  return h`${S.garmin?.oldFail ? note('한 달보다 오래된 Garmin 기록을 불러오지 못했어요. 앱을 다시 열어 주세요.', 'warn') : ''}${pick(ui, 'sport', '종목', SPORTS, { cls: 'seg' })}
  ${card('', h`<div class="mhead"><button type="button" class="mini" data-act="month" data-v="-12" aria-label="앞 해">«</button><button type="button" class="mini" data-act="month" data-v="-1" aria-label="앞 달">‹</button><b>${`${mon.slice(0, 4)}년 ${Number(mon.slice(5))}월`}</b><button type="button" class="mini" data-act="month" data-v="1" aria-label="다음 달" ${mon >= H.day.slice(0, 7) ? h`disabled` : ''}>›</button><button type="button" class="mini" data-act="month" data-v="12" aria-label="다음 해" ${`${Number(mon.slice(0, 4)) + 1}${mon.slice(4)}` > H.day.slice(0, 7) ? h`disabled` : ''}>»</button></div>
  <div class="cal" role="table" aria-label="운동 달력">${['월', '화', '수', '목', '금', '토', '일'].map((x) => h`<span class="ch">${x}</span>`)}${Array.from({ length: lead }, () => h`<span></span>`)}${range(first, len).map((d) => { const a = inM.filter((x) => x.day === d); return h`<span class="cd ${d === H.day ? 'today' : ''}" aria-label="${`${md(d)} ${a.map((x) => KIND_NAME[x.kind]).join(', ') || '없음'}`}">${Number(d.slice(8))}<i>${a.slice(0, 3).map((x) => h`<u class="${x.kind === 'long' ? 'long' : x.sport}"></u>`)}</i></span>`; })}</div>
  <p class="keys"><u class="run"></u>달리기 <u class="long"></u>장거리 <u class="swim"></u>수영 <u class="bike"></u>자전거</p>`)}
  ${card('이 달', h`${row('c', '달린 거리', `${n1(sum(inM.filter((a) => a.sport === 'run'), 'km'))}km`)}${row('c', '수영', `${Math.round(sum(inM.filter((a) => a.sport === 'swim'), 'km') * 1000).toLocaleString('en')}m`)}${row('c', '자전거', hmText(sum(inM.filter((a) => a.sport === 'bike'), 'min')))}${row('c', '근력', `${strong}회`)}`)}
  ${card('지난 운동', recent.length ? h`${recent.map((a) => { const p = findPast(all, a), c = p && compare(a, p); return h`<a class="act" href="#/history/${a.id}"><span><b>${KIND_NAME[a.kind] ?? '운동'}</b><small>${mdw(a.day)}${a.byHand ? ' · 직접 적음' : ''}</small></span><span class="r"><b>${kmText(a.km) ?? hmText(a.min)}</b><small>${speed(a) ?? hmText(a.min)}</small></span><em class="${c?.state ?? ''}">${c ? WORD[c.state] : ''}</em></a>`; })}${list.length > recent.length && !ui.moreHist ? btn('더 보기', 'moreHist', { cls: 'quiet' }) : ''}` : empty('이 종목의 기록이 없어요.'))}
  ${card('쌓인 변화', h`${row('c', '최장 거리', kmText(longest(S, addDays(H.day, 1)) || null), '최근 30일')}${row('g', 'VO2max', n1(three(S.nights, H.day, 'vo2').now ?? lastVo2(S, H.day)))}`, { to: 'history/trend' })}`;
}
export const lastVo2 = (S, day) => { const k = Object.keys(S.nights).filter((d) => d <= day && S.nights[d].vo2 != null).sort().pop(), m = Object.keys(S.months).filter((d) => d <= day && S.months[d].vo2).sort().pop(); return k ? S.nights[k].vo2 : m ? S.months[m].vo2 : null; };
const MODES = [['last', '지난번'], ['m3', '석 달 전'], ['best', '가장 잘한 날']];
export function oneView({ S, H, ui, id }) {
  const all = sessions(S), a = all.find((x) => String(x.id) === id); if (!a) return empty('이 운동을 찾지 못했어요.');
  const m = (ui.mode ??= 'last'), p = findPast(all, a, m), c = p && compare(a, p), P = a.post, two = (x, y) => h`<small class="was">${x ?? '없음'}</small> ${y ?? '없음'}`, s = slowdown(P?.halves), hit = a.kind === 'long' ? scoreLong(P) : undefined, prev = m === 'last' ? '지난번' : nameOf(MODES, m);
  const next = a.kind === 'long' ? (hit === true ? '예측이 맞았어요. 다음 장거리는 10% 안에서 늘려요.' : hit === false ? '예측이 빗나갔어요. 다음 장거리는 같은 거리로 해요.' : '견줄 기록이 없어 다음 장거리는 같은 거리로 해요.') : a.kind === 'fast' ? (c?.state === 'better' && !c.fair ? '조건이 달라 늘리는 근거로는 세지 않아요. 다음 주도 같은 횟수로.' : '다음 주도 같은 횟수로. 횟수는 4주마다 한 번만 늘려요.') : a.kind === 'easy' ? '빨라져도 쉬운 힘은 그대로 지켜요.' : '다음 주도 같은 크기로 지켜요.';
  return h`<p class="date">${mdw(a.day)} · ${KIND_NAME[a.kind]}</p>${pick(ui, 'mode', '무엇과 견줄까요', MODES, { cls: 'seg' })}
  ${c ? big(`${prev}보다`, c.state === 'same' ? `비슷해요${Math.abs(c.secs) >= 1 ? `, ${Math.abs(c.secs)}초 ${c.secs < 0 ? '빠름' : '느림'}` : ''}` : `${Math.abs(c.secs)}초 ${c.state === 'better' ? '빨라졌어요' : '느려졌어요'}`, `1km마다. ${c.fair ? '2% 안쪽은 비슷함으로 봐요.' : `비교하기 어려운 날이에요. ${c.notes.join(' ')}`}${m === 'last' ? '' : ' 이 비교는 판정에 쓰지 않아요.'}`) : big('', '견줄 운동이 아직 없어요', '같은 종류이고 거리가 15% 안쪽인 운동과만 견줘요.')}
  ${a.kind === 'long' && s != null ? card('앞 절반과 뒤 절반', h`${row('m', '시간', P.halves.map(hms).join(' / '))}${row('c', '느려진 정도', `${Math.round(s * 100)}%`, hit ? '예측 5% 안쪽이 맞았어요' : hit === false ? '예측 5% 안쪽이 빗나갔어요' : '통증이 있어 채점에서 뺐어요')}`) : ''}
  ${card(p ? `${prev} → 이번` : '이번 운동', h`${row(a.byHand ? 'm' : 'g', '거리', p ? two(kmText(p.km), kmText(a.km)) : kmText(a.km))}${row(a.byHand ? 'm' : 'g', '시간', p ? two(p.min && hms(p.min * 60), a.min && hms(a.min * 60)) : a.min && hms(a.min * 60))}${speed(a) ? row('c', '평균 페이스', p ? two(speed(p)?.split(' ')[0], speed(a)) : speed(a)) : ''}${a.hr ? row('g', '평균 심박', p ? two(p.hr, a.hr) : a.hr) : ''}${a.climb ? row('g', '오르막', p ? two(`${p.climb ?? 0}m`, `${a.climb}m`) : `${a.climb}m`) : ''}`)}
  ${card('그날의 조건', h`${row('m', '힘든 정도', p ? two(p.rpe, a.rpe) : a.rpe)}${row('m', '운동 전 몸', a.pre && { better: '나음', same: '같음', heavy: '무거움' }[a.pre])}${row('m', '운동 뒤 몸', P?.body && nameOf(LMH, P.body))}${row('g', '전날 잠', p ? two(p.sleepMin && hmText(p.sleepMin), a.sleepMin && hmText(a.sleepMin)) : a.sleepMin && hmText(a.sleepMin))}${row('m', '통증', P?.pain && { none: '없음', some: '조금', hurt: '아픔' }[P.pain])}`)}
  ${card('다음 한 걸음', h`<p class="lead small">${next}</p>`)}
  ${actMore(S, a.id)}${lockedCard('반복별 페이스', 'Garmin 활동 원본을 읽는 다음 버전에서 열려요.')}`;
}
const SP3 = SPORTS.slice(1, 4);
export function trendView({ S, H, ui }) {
  const sp = (ui.tsport ??= 'run'), day = H.day, all = sessions(S), mon = weekStart(day), S8 = Array.from({ length: 8 }, (_, i) => addDays(mon, -7 * (7 - i)));
  const top = pick(ui, 'tsport', '종목', SP3, { cls: 'seg' });
  if (sp !== 'run') {
    const l = all.filter((a) => a.sport === sp && diffDays(day, a.day) < 28);
    return h`${top}${big('한 줄로', l.length ? '유지하는 중' : '아직 기록이 없어요', l.length ? '올리는 종목은 한 번에 하나예요. 짧게 하되 끊기지 않게 지켜요.' : '')}${card('지난 4주', h`${row('c', '횟수', `${l.length}번`)}${sp === 'swim' ? h`${row('c', '거리', `${Math.round(sum(l, 'km') * 1000).toLocaleString('en')}m`, '시계 값 그대로. 길이 보정은 다음 버전')}${row('c', '100m 페이스', l.length ? paceText(sum(l, 'min') * 60 / (sum(l, 'km') * 10 || 1)) : null)}${row('c', '가장 긴 수영', l.length ? `${Math.round(Math.max(...l.map((a) => a.km || 0)) * 1000)}m` : null)}` : h`${row('c', '시간', hmText(sum(l, 'min')))}${row('g', '평균 심박', l.length ? Math.round(sum(l, 'hr') / l.length) : null)}`}`)}`;
  }
  const v = three(S.nights, day, 'vo2'), vs = Object.keys(S.nights).filter((d) => d <= day && diffDays(day, d) <= 400 && S.nights[d].vo2 != null).sort().map((d) => [d, S.nights[d].vo2]), g = S.settings.goalSec, ref = g ? vdot(42195, g / 60) : null;
  const near = (d) => vs.filter(([x]) => x <= d && diffDays(d, x) < 35).map((x) => x[1]).pop() ?? null, vn = near(day) ?? lastVo2(S, day), v3 = near(addDays(day, -91));
  const L = (d) => longest(S, d) || null, now = L(addDays(day, 1)), plan = S.weeks[mon]?.items.find((x) => x.kind === 'long')?.km, onTrack = now && plan ? now >= plan * 0.9 : null;
  const pairs = all.filter((a) => a.planned && a.pre && a.rpe != null && diffDays(day, a.day) < 91), okOf = (a) => (a.kind === 'long' ? scoreLong(a.post) : a.post?.pain === 'none' && a.rpe <= ({ fast: 7, easy: 4 }[a.kind] ?? 6)), grp = (f) => { const l = pairs.filter(f).filter((a) => okOf(a) != null); return `${l.filter(okOf).length} / ${l.length}번`; };
  const lk = weekStart(addDays(day, -7)), wkKm = (m) => sum(all.filter((a) => a.sport === 'run' && a.day >= m && a.day <= addDays(m, 6)), 'km'), avg4 = [1, 2, 3, 4].map((i) => wkKm(addDays(mon, -7 * i - 7))).reduce((a, b) => a + b, 0) / 4;
  return h`${top}${big('한 줄로', onTrack == null ? '모으는 중' : onTrack ? '계획대로 쌓이는 중' : '계획보다 늦는 중', onTrack === false ? '따라잡으려고 더 늘리지 않아요. 지금 최장 거리에서 계획선을 다시 그려요.' : onTrack ? '최장 거리가 이번 주 계획의 90%를 넘어요.' : '장거리를 한 번 하면 견줄 수 있어요.')}
  ${card('주간 거리', h`${bars({ label: '주간 달린 거리 km', items: S8.map((m) => ({ name: `${Number(m.slice(5, 7))}/${Number(m.slice(8))}`, v: wkKm(m), part: Math.max(0, ...all.filter((a) => a.kind === 'long' && a.day >= m && a.day <= addDays(m, 6)).map((a) => a.km || 0)) })) })}<p class="keys"><u class="long"></u>그 주의 가장 긴 달리기</p>${row('c', '지난주', `${n1(wkKm(lk))}km`, avg4 && wkKm(lk) > avg4 * 1.5 ? '갑자기 늘었어요' : avg4 ? `그 앞 4주 평균 ${n1(avg4)}km` : '')}`)}
  ${card('최장 거리', h`${row('c', '지금', kmText(now), '최근 30일')}${row('c', '지난달', kmText(L(addDays(day, -30))))}${row('c', '석 달 전', kmText(L(addDays(day, -91))))}${row('c', '이번 주 계획', kmText(plan))}`)}
  ${card('VO2max', h`${lineChart({ points: vs, goal: ref ? Math.round(ref * 10) / 10 : null, label: 'VO2max' })}${row('g', '지금', n1(vn))}${row('g', '석 달 전', n1(v3), vn && v3 ? (vn - v3 >= 2 ? '올랐어요' : vn - v3 <= -2 ? '내렸어요. 쉰 기간이나 더위가 있었나요?' : '그대로예요') : '')}${ref ? row('c', '참고선', n1(ref), '목표 시간에서 거꾸로 구한 값. 넘어도 장거리가 모자라면 안 돼요') : ''}`)}
  ${card('운동 전 몸 → 결과, 석 달', h`${row('c', '나음·같음', grp((a) => a.pre !== 'heavy'), '목표대로 한 횟수')}${row('c', '무거움', grp((a) => a.pre === 'heavy'), '목표대로 한 횟수')}`)}
  ${lockedCard('같은 심박의 페이스', 'Garmin 활동 원본을 읽는 다음 버전에서 열려요.')}`;
}
