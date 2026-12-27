import { h, big, btn, link, card, row, note, pick, hms, hm, kmText, n1, mdw, md } from '../ui.js';
import { addDays, diffDays, weekStart, dow, DOW } from '../rules/dates.js';
import { predictFull, halfGate, halfVerdict, vdot } from '../rules/flow.js';
import { roadOf, weekStats, longest, longByDow, betterLongDay, doneOf, draftWeek, dayModel, nightsOf } from '../model.js';
import { KIND_NAME, lockedCard } from './common.js';
import { lastVo2 } from './history.js';
export const GOALS = [['marathon', '마라톤'], ['tri', '철인'], ['swim', '오픈워터 10km']];
export const goalName = (S, k) => (k === 'marathon' ? `마라톤${S.settings.goalSec ? ` ${hms(S.settings.goalSec).replace(/:\d\d$/, '')} 안에` : ''}` : k === 'tri' ? '철인, 무리 없이' : k === 'half' ? '하프' : '오픈워터 10km');
const nextRace = (S, k, day) => (S.settings.races ?? []).filter((r) => r.kind === k && r.date >= day).sort((a, b) => a.date.localeCompare(b.date))[0];
export function goalsView({ S, H }) {
  const st = S.settings, day = H.day, goals = st.goals ?? ['marathon'], p = predictFull({ halfSec: st.halfSec, tenSec: st.tenSec }), g = st.goalSec, full = nextRace(S, 'marathon', day), half = (st.races ?? []).filter((r) => r.kind === 'half' && r.date >= day && (!full || r.date < full.date)).pop(), gate = g && halfGate(g), wk = S.weeks[weekStart(day)], must = wk?.items.find((x) => x.day === wk.must), ver = g && halfVerdict(st.halfSec, g), left = p && g ? [p.lo - g, p.hi - g] : null;
  const f = (s) => hms(s).replace(/:\d\d$/, '');
  return h`${goals.includes('marathon') ? h`${big(goalName(S, 'marathon'), p ? `지금 뛰면 ${f(p.lo)}~${f(p.hi)}` : '지금 뛰면 얼마일까요', p ? `최근 ${p.from} 기록으로 어림한 범위예요. ${left && left[1] > 0 ? `목표까지 ${Math.max(0, Math.round(left[0] / 60))}~${Math.round(left[1] / 60)}분 남았어요.` : '목표 안쪽이에요.'}` : '하프나 10km 기록을 넣으면 열려요.', p ? '' : link('기록 넣기', 'me/setup', 'btn'))}
  ${card('길잡이', h`${full ? row('c', '대회까지', `${Math.ceil(diffDays(full.date, day) / 7)}주`, `${full.name || '마라톤'}, ${mdw(full.date)}`) : row('c', '대회', h`<a href="#/me/setup">날짜 넣기</a>`)}${row('c', '최장 거리', kmText(longest(S, addDays(day, 1)) || null), '계획선은 32km까지. 바뀔 수 있어요')}${g ? row('g', 'VO2max', h`${n1(lastVo2(S, day)) ?? '아직'}<span class="of"> → ${n1(vdot(42195, g / 60))}</span>`, '참고선') : ''}${gate ? row('c', '도전할지 정하는 날', half ? md(half.date) : '하프 한 번', `${hms(gate.go).replace(/:00$/, '')} 안쪽 도전 / ${hms(gate.maybe).replace(/:00$/, '')}까지 조건부 / 넘으면 낮춤`) : ''}`)}
  ${ver === 'lower' && full && diffDays(full.date, day) < 60 ? note('최근 하프로 보면 이번에는 목표를 낮추는 편이 나아요. 도전은 다음 대회로.', 'warn') : ''}` : ''}
  ${roadCard(S, day)}${weightCard(H.M)}
  ${must ? card('다음 한 걸음', h`<p class="lead small">${DOW[dow(must.day)]}요일 ${must.name}. 이번 주에 꼭 할 것은 이것 하나예요.</p>`, { to: 'workout/week' }) : ''}
  ${card('목표 순서', h`${goals.map((k, i) => { const r = nextRace(S, k, day); return row('', `${i + 1}. ${goalName(S, k)}`, r ? md(r.date) : k === 'marathon' ? '' : '날짜 없음', i === 0 ? '올해 먼저' : ''); })}${goals.length > 1 ? h`<div class="chips">${goals.slice(1).map((k) => btn(`${GOALS.find((x) => x[0] === k)[1]} 먼저`, 'goalFirst', { v: k, cls: 'ghost' }))}</div>` : ''}${note('한 시기에 한 종목만 올려요. 순서를 바꾸면 다음 주 계획부터 달라져요.')}`)}
  ${card('이번 주 점검', note('일요일에 3분. 못 한 까닭 하나만 고르면 다음 주가 바뀌어요.'), { to: 'goals/check' })}
  ${lockedCard('기본 속도와 후반 처짐 나누기, 시간 나누기, 대회 카드, 조언이 맞았나', '활동 원본과 기록이 쌓인 다음 버전에서 열려요.')}`;
}
/** 대회까지 주마다의 장거리. 계획을 지켰을 때의 그림이라 실제에 따라 다시 그린다 */
function roadCard(S, day) {
  const r = roadOf(S, day); if (!r?.length) return ''; const peak = Math.max(...r.map((x) => x.km ?? 0)), end = r.at(-1), W = 320, Hh = 124, B = 20, T = 14, w = W / r.length, y = (v) => v / (peak || 1) * (Hh - B - T), pk = r.findIndex((x) => x.km === peak), races = r.filter((x) => x.race), txt = `${r.length}주 동안 주마다의 장거리. 이번 주 ${r[0].km ?? 0}km, 가장 길 때 ${peak}km, 마지막 주 ${end.race?.name || '대회'}`;
  return card('대회까지의 길', h`<svg class="chart road" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="${txt}">${r.map((x, i) => h`<rect class="${x.race ? 'race' : i === 0 ? 'on' : x.cut ? 'cut' : ''}" x="${(i * w + 0.5).toFixed(1)}" width="${Math.max(1.5, w - 2).toFixed(1)}" y="${(Hh - B - (x.race ? Hh - B - T : y(x.km ?? 0))).toFixed(1)}" height="${(x.race ? Hh - B - T : y(x.km ?? 0)).toFixed(1)}" rx="1.5"/>`)}<text x="0" y="${Hh - 5}">이번 주 ${r[0].km ?? 0}km</text><text x="${W}" y="${Hh - 5}" text-anchor="end">${md(end.race?.date ?? end.week)}</text><text x="${Math.max(30, Math.min(W - 40, pk * w)).toFixed(1)}" y="${T - 4}" text-anchor="middle">${peak}km</text></svg><p class="keys"><u class="r"></u>대회 <u class="k"></u>줄이는 주</p>
  ${races.map((x) => row('c', x.race.name || goalName(S, x.race.kind), `${Math.ceil(diffDays(x.race.date, day) / 7)}주 뒤`, mdw(x.race.date)))}${row('c', '16주 준비', (() => { const m = races.filter((x) => x.race.kind === 'marathon').pop(); return m ? `${md(addDays(m.week, -112))}부터` : '마라톤 날짜를 넣으면'; })(), '그 전까지 장거리는 22km까지만')}${note('계획을 모두 지켰을 때의 그림이에요. 못 한 주나 아픈 주가 있으면 거기서 다시 그려요. 따라잡으려고 더 늘리지 않아요.')}`);
}
function weightCard(M) {
  const w = M.weight; if (w.goal === 'keep' || M.foodOff) return ''; if (w.goal === 'gain') return card('체중 늘리기', note('날마다 간식을 조금 더해요. 근력 주 2번과 함께 해요.'));
  return card('체중 목표', h`${row('c', '지금 → 목표', h`${n1(M.kg)}<span class="of"> → ${n1(w.to) ?? '?'}kg</span>`, w.on && w.weeks ? `한 주 0.2kg쯤이면 ${w.weeks}주쯤` : '')}${w.on ? note('쉬운 날에만 조금 덜고, 세거나 긴 운동 날에는 다 먹어요. 한 주에 체중의 0.5%보다 빨리 줄면 멈춰요.') : w.locks.map((x) => note(x, 'warn'))}`, { to: 'health/meals' });
}
const WHY = [['work', '야근'], ['tired', '피곤'], ['hurt', '아픔'], ['weather', '날씨'], ['dislike', '싫었음'], ['unknown', '모르겠음']];
export function checkView({ S, H, ui }) {
  const mon = weekStart(H.day), p = S.weeks[mon], d = ui.draft; if (!p) return note('주간 계획이 아직 없어요.');
  const W = weekStats(S, mon, H.day), must = p.items.find((x) => x.day === p.must), missed = p.items.filter((x) => x.day <= H.day && doneOf(S, x.day) === 0), mm = must && missed.includes(must), B = betterLongDay(S, mon), move = B?.to != null && d.move !== false, by = B?.by ?? longByDow(S, mon);
  const sim = { ...S, weeks: { ...S.weeks, [mon]: { ...p, check: { reason: d.reason ?? null }, nextLongDay: move ? B.to : undefined } } }, nx = draftWeek(sim, addDays(mon, 7)), nl = nx.items.find((x) => x.day === nx.must);
  return h`${card('이번 주', h`${row('c', '지킨 운동', h`${W.kept}<span class="of"> / ${W.due}개</span>`)}${row('c', '달린 거리', h`${n1(W.km)}<span class="of"> / ${p.runKm}km</span>`)}${row('c', '근력', h`${W.strength}<span class="of"> / ${p.strength}회</span>`)}${must ? row('c', `꼭 할 것, ${must.name}`, must.day > H.day ? '아직' : mm ? '못 함' : '함') : ''}`)}
  ${missed.length ? card(mm ? `꼭 할 것을 못 했어요, ${must.name}` : '못 한 운동이 있어요', pick(d, 'reason', '까닭 하나만', WHY)) : ''}
  ${Object.keys(by).length ? card('지난 6주, 긴 운동을 지킨 횟수', Object.entries(by).map(([k, v]) => row('c', `${DOW[k]}요일`, `${v.n}번 중 ${v.kept}번`))) : ''}
  ${big('그래서 다음 주는', nl ? `${DOW[dow(nl.day)]}요일 ${nl.name}` : '쉬어 가는 주', [nx.why, ...nx.holdWhy].join(' '))}
  ${B?.to != null ? card('요일을 옮길까요', h`<p class="lead small">장거리를 ${DOW[B.from]}요일에서 ${DOW[B.to]}요일로. 더 잘 지킨 요일이에요</p>${pick(d, 'move', '', [[true, '옮기기'], [false, '그대로']], { cls: 'seg' })}`) : ''}
  ${nl && nl.kind === 'long' ? card('비가 많이 오면', h`<p class="lead small">${DOW[(dow(nl.day) + 1) % 7]}요일 같은 시간에</p>`) : ''}
  ${card('코치와 주고받기', h`<div class="acts">${btn('코치에게 줄 요약 복사', 'copyCoach', { cls: 'ghost' })}</div><label class="ta" for="f-coach">코치 글 붙여넣기</label><textarea id="f-coach" data-k="coach" data-kind="text" rows="4">${d.coach ?? ''}</textarea>${note('요약에는 건강 카드와 체중을 넣지 않아요.')}`)}
  <div class="acts end">${btn('다음 주 계획 보기', 'saveCheck', { off: mm && !d.reason })}</div>`;
}
/** 코치에게 줄 요약. 위치·건강 카드·체중은 넣지 않는다. 잠과 심장 신호는 고른 만큼만 */
export function coachText(S, day) {
  const mon = weekStart(day), p = S.weeks[mon], W = weekStats(S, mon, day), N = nightsOf(S), nums = S.settings.coach === 'numbers', L = [`[J-Fitness 주간 요약] ${mon}부터`];
  L.push(`지킨 운동 ${W.kept}/${W.due}, 달린 거리 ${n1(W.km)}/${p.runKm}km, 근력 ${W.strength}/${p.strength}회`);
  for (const x of p.items) {
    if (x.day > day) break;
    const M = dayModel(S, x.day), r = M.rec, t = [`${DOW[dow(x.day)]}: ${x.name}`]; const v = doneOf(S, x.day);
    if (v != null) t.push(v >= 1 ? '함' : v ? '일부' : '못 함');
    if (r.post) t.push(`힘든 정도 ${r.post.rpe}`, r.post.pain !== 'none' ? '통증 있음' : '');
    const n = N[x.day]; if (n) t.push(nums ? `잠 ${n.sleepMin ? hm(n.sleepMin) : '-'}, HRV ${n.hrv ?? '-'}, 안정시 ${n.rhr ?? '-'}` : `잠 ${M.sig.sleepBad ? '모자람' : '평소'}, 심장 신호 ${M.sig.heartBad ? '벗어남' : '평소'}`);
    L.push(t.filter(Boolean).join(' · '));
  }
  return L.join('\n');
}
