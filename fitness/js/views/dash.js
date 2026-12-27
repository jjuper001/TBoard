// 대시보드: 카드 모음, 카드 하나 자세히, 카드 고르기. 그림과 짜임새는 이 앱의 것이다(Garmin의 화면을 베끼지 않는다)
import { h, btn, link, card as box, row, note, pick, empty, hmText, hms, paceText, n1, md, mdw } from '../ui.js';
import { addDays, diffDays, range, weekStart } from '../rules/dates.js';
import { CARDS, GROUPS, MISSING, HRV, EFFECT, RECORDS, WATTS, card, chosen, latest, weekSum, series, stats, curve, months, flatten, withActs, activities, effectOf } from '../rules/dash.js';
import { chart, spark, stacked, hbars, dayCurve } from './charts.js';

const SPORT = { run: '달리기', swim: '수영', bike: '자전거', tri: '철인', strength: '근력', walk: '걷기', other: '그 밖' }, PERIOD = [['7', '7일'], ['28', '4주'], ['182', '6개월'], ['365', '1년']];
const LONG = ['records', 'power', 'lactate', 'effect', 'form', 'swolf', 'last'];
/** 화면마다 읽어야 할 [종류, 달들] */
export function wants(key, id, ui, day, S) {
  if (!S.garmin?.past && !S.rawAll) return []; const of = (c, span) => c.kinds.map((k) => [k, months(day, span)]), on = chosen(S.settings.dash).on;
  if (key === 'home') return merge(on.slice(0, 6).flatMap((x) => of(card(x), 14)));
  if (key === 'health/dash') return merge(on.flatMap((x) => { const c = card(x); return of(c, c.list && LONG.includes(x) ? 84 : c.back > 7 ? 45 : 28); }));
  if (key === 'health/dash/*') { const c = card(id); if (!c) return []; const span = Number(ui.dspan ?? 28); return merge([...of(c, Math.max(span * 2, c.back, LONG.includes(id) ? 365 : 0)), ...(c.curve ? [[c.curve, [ui.dday ?? day, day].map((d) => d.slice(0, 7))]] : [])]); }
  if (key === 'history/*') { const a = S.acts.find((x) => String(x.id) === id); return a ? [['activities', [a.day.slice(0, 7)]]] : []; }
  return [];
}
const merge = (l) => { const m = new Map(); for (const [k, ms] of l) m.set(k, [...new Set([...(m.get(k) ?? []), ...ms])]); return [...m]; };

let memo = {};
/** raw를 하루 값으로. 읽은 달이 늘었을 때만 다시 만든다 */
export function data(S) { const sig = Object.entries(S.raw).map(([k, m]) => k + Object.keys(m).length).join(); if (memo.raw !== S.raw || memo.sig !== sig) { const acts = activities(S.raw); memo = { raw: S.raw, sig, acts, days: withActs(flatten(S.raw), acts) }; } return memo; }
const hide = (c, ctx) => c.food && (ctx.H.M.foodOff || ctx.S.settings.kcal === 'hide');
const U = (c) => (v) => `${c.fmt(v)}${c.unit}`;
const dayName = (d, day) => (d === day ? '' : diffDays(day, d) === 1 ? '어제' : md(d));

// ── 목록으로 보이는 카드: 짧은 값과 자세한 화면
const topOf = (acts, key, k) => acts.filter((a) => a[key][k]).sort((a, b) => a[key][k] - b[key][k]);
const inSpan = (acts, day, span) => acts.filter((a) => a.day <= day && diffDays(day, a.day) < span);
const LIST = {
  last: { brief: (D) => { const a = D.acts[0]; return a && { v: a.km ? `${n1(a.km)}km` : hmText(a.min), sub: SPORT[a.sport], day: a.day }; },
    full: (D) => h`${['run', 'bike', 'swim', 'strength', 'walk', 'tri', 'other'].map((s) => { const a = D.acts.find((x) => x.sport === s); return a ? box(`마지막 ${SPORT[s]}`, h`${note(mdw(a.day))}${actRows(a)}`) : ''; })}` },
  zones: { brief: (D, day) => { const z = sumZ(inSpan(D.acts, day, 28), 'z'), t = z?.reduce((a, x) => a + x, 0); return t && { v: `${Math.round((z[0] + z[1]) / t * 100)}%`, sub: '4주, 1~2구간' }; },
    full: (D, day, span) => { const l = inSpan(D.acts, day, span), z = sumZ(l, 'z'), p = sumZ(l, 'pz'); return h`${box('심박 구간', z ? zoneBars(z) : empty('이 기간에 심박이 있는 활동이 없어요.'))}${p ? box('파워 구간', zoneBars(p)) : ''}`; } },
  focus: { brief: (D, day) => { const s = focus(inSpan(D.acts, day, 28)); return s.t && { v: `${Math.round(s.v[0] / s.t * 100)}%`, sub: '4주, 가벼운 유산소' }; },
    full: (D, day, span) => { const s = focus(inSpan(D.acts, day, span)); return box('훈련 효과 이름별 부하', s.t ? h`${hbars(EFFECT.map(([, n], i) => [n, s.v[i], `${Math.round(s.v[i])}`]))}${s.none ? note(`이름이 없는 활동의 부하 ${Math.round(s.none)}은 넣지 않았어요.`) : ''}` : empty('이 기간에 부하가 있는 활동이 없어요.')); } },
  effect: { brief: (D) => { const a = D.acts.find((x) => x.aero || x.anaero); return a && { v: n1(a.aero ?? 0), sub: `유산소 · 무산소 ${n1(a.anaero ?? 0)}`, day: a.day }; },
    full: (D, day, span) => box('활동마다', actList(inSpan(D.acts, day, span).filter((a) => a.aero || a.anaero), (a) => [`${n1(a.aero ?? 0)} / ${n1(a.anaero ?? 0)}`, a.load ? `부하 ${Math.round(a.load)}` : '유산소 / 무산소'])) },
  form: { brief: (D) => { const a = D.acts.find((x) => x.cadence); return a && { v: Math.round(a.cadence), unit: '걸음/분', sub: a.stride ? `보폭 ${Math.round(a.stride)}cm` : '', day: a.day }; },
    full: (D, day, span) => { const l = inSpan(D.acts, day, span).filter((a) => a.sport === 'run'), one = (k, n, u, d = 0) => { const p = [...l].reverse().filter((a) => a[k]).map((a) => ({ d: a.day, v: a[k] })), fm = (v) => `${d ? n1(v) : Math.round(v)}${u}`; return p.length ? box(n, h`${chart(p, { type: 'line', fmt: fm, label: n })}${row('c', '이 기간 평균', fm(p.reduce((a, x) => a + x.v, 0) / p.length))}`) : ''; }, all = [one('cadence', '1분 걸음 수', '걸음'), one('stride', '보폭', 'cm'), one('ground', '땅에 닿는 시간', 'ms'), one('bounce', '위아래 흔들림', 'cm', 1), one('ratio', '흔들림 ÷ 보폭', '%', 1)]; return all.some(Boolean) ? h`${all}` : box('', empty('이 기간에 자세 값이 있는 달리기가 없어요.')); } },
  records: { brief: (D) => { const r = ['5000', '10000', '1000'].map((k) => [k, topOf(D.acts, 'best', k)[0]]).find((x) => x[1]); return r && { v: hms(r[1].best[r[0]]), sub: RECORDS.find((x) => x[0] === r[0])[1], day: r[1].day }; },
    full: (D) => { const l = RECORDS.map(([k, n, s]) => [n, topOf(D.acts, 'best', k)[0], k, s]).filter((x) => x[1]); return h`${['run', 'swim', 'bike'].map((s) => { const m = l.filter((x) => x[3] === s); return m.length ? box(SPORT[s], m.map(([n, a, k]) => row('c', n, hms(a.best[k]), mdw(a.day)))) : ''; })}${l.length ? '' : box('', empty('구간 기록이 있는 활동이 아직 없어요.'))}`; } },
  power: { brief: (D) => { const a = D.acts.filter((x) => x.watts['1200']).sort((x, y) => y.watts['1200'] - x.watts['1200'])[0]; return a && { v: Math.round(a.watts['1200']), unit: 'W', sub: '20분 최고', day: a.day }; },
    full: (D) => { const l = WATTS.map(([k, n]) => [n, D.acts.filter((a) => a.watts[k]).sort((a, b) => b.watts[k] - a.watts[k])[0], k]).filter((x) => x[1]), t = D.acts.find((a) => a.ftp); return h`${box('최고 파워', l.length ? h`${hbars(l.map(([n, a, k]) => [n, a.watts[k], `${Math.round(a.watts[k])}W`]))}` : empty('파워가 있는 활동이 아직 없어요.'))}${t ? box('FTP', row('g', 'Garmin이 찾은 값', `${Math.round(t.ftp)}W`, mdw(t.day))) : ''}`; } },
  lactate: { brief: (D) => { const a = D.acts.find((x) => x.lthr); return a && { v: Math.round(a.lthr), unit: '회', sub: '심박', day: a.day }; }, full: (D) => box('찾아낸 날', actList(D.acts.filter((a) => a.lthr).slice(0, 12), (a) => [`${Math.round(a.lthr)}회`, ''])) },
  swolf: { brief: (D) => { const a = D.acts.find((x) => x.swolf); return a && { v: Math.round(a.swolf), sub: 'SWOLF, 낮을수록 좋음', day: a.day }; }, full: (D, day, span) => { const l = inSpan(D.acts, day, span).filter((a) => a.swolf); return h`${box('SWOLF', chart([...l].reverse().map((a) => ({ d: a.day, v: a.swolf })), { type: 'line', fmt: (v) => `${Math.round(v)}`, label: 'SWOLF' }))}${box('활동마다', actList(l, (a) => [`${Math.round(a.swolf)}`, a.strokes ? `길이당 ${n1(a.strokes)}번` : '']))}`; } },
  snap: { brief: (D, day, S) => { const x = snaps(S)[0]; return x && { v: x.list.find((y) => /HEART/.test(y[0]))?.[1] ?? '—', unit: '회', sub: '잰 값의 평균 심박', day: x.day }; }, full: (D, day, span, S) => { const l = snaps(S).slice(0, 8); return l.length ? h`${l.map((x) => box(mdw(x.day), x.list.map(([k, v]) => row('g', SNAP[k] ?? k, Math.round(v)))))}` : box('', empty('시계에서 건강 스냅샷을 잰 적이 없어요.')); } },
};
const SNAP = { HEART_RATE: '심박', WRIST_HEART_RATE: '심박', STRESS: '스트레스', RESPIRATION: '호흡', SPO2: '산소포화도', RMSSD_HRV: 'HRV (RMSSD)', SDRR_HRV: 'HRV (SDRR)' };
const snaps = (S) => Object.values(S.raw.wellness ?? {}).flat().map((x) => ({ day: x.day, list: (x.summaryTypeDataList ?? []).filter((y) => y?.avgValue > 0).map((y) => [y.summaryType, y.avgValue]) })).filter((x) => x.list.length).sort((a, b) => (a.day < b.day ? 1 : -1));
const sumZ = (l, k) => { const z = l.map((a) => a[k]).filter(Boolean); return z.length ? z.reduce((a, x) => a.map((v, i) => v + x[i]), [0, 0, 0, 0, 0]) : null; };
export const zoneBars = (z) => { const t = z.reduce((a, x) => a + x, 0) || 1; return hbars(z.map((v, i) => [`${i + 1}구간`, v, `${hmText(v)} · ${Math.round(v / t * 100)}%`]).reverse()); };
const focus = (l) => { const v = [0, 0, 0]; let none = 0; for (const a of l) if (a.load) { const i = EFFECT.findIndex((e) => e[0] === effectOf(a.label)); if (i < 0) none += a.load; else v[i] += a.load; } return { v, none, t: v.reduce((a, x) => a + x, 0) }; };
const actList = (l, f) => (l.length ? l.slice(0, 30).map((a) => { const [v, s] = f(a); return row('g', `${md(a.day)} ${SPORT[a.sport]}`, v, s); }) : empty('이 기간에는 값이 없어요.'));
/** 활동 하나의 Garmin 값. 온 것만 보인다 */
export function actRows(a) {
  const r = (n, v, s) => (v == null || v === '' ? '' : row('g', n, v, s)), p = a.km && a.min ? a.min * 60 / a.km : null;
  return h`${r('거리', a.km && (a.sport === 'swim' ? `${Math.round(a.km * 1000).toLocaleString('en')}m` : `${n1(a.km)}km`))}${r('시간', a.min && hmText(a.min))}${a.sport === 'run' ? r('평균 페이스', p && `${paceText(p)} /km`) : a.sport === 'swim' ? r('100m 페이스', p && paceText(p / 10)) : a.sport === 'bike' ? r('평균 속도', p && `${n1(3600 / p)}km/h`) : ''}${r('평균 심박', a.hr && Math.round(a.hr), a.hrMax && `가장 높을 때 ${Math.round(a.hrMax)}`)}${r('오르막', a.climb && `${Math.round(a.climb)}m`)}${r('활동 부하', a.load && Math.round(a.load))}${r('훈련 효과', a.aero != null ? `${n1(a.aero)} / ${n1(a.anaero ?? 0)}` : null, '유산소 / 무산소, 5점 만점')}
  ${r('1분 걸음 수', a.sport === 'run' && a.cadence ? Math.round(a.cadence) : null)}${r('보폭', a.sport === 'run' && a.stride ? `${Math.round(a.stride)}cm` : null)}${r('땅에 닿는 시간', a.ground && `${Math.round(a.ground)}ms`)}${r('위아래 흔들림', a.bounce && `${n1(a.bounce)}cm`)}${r('평균 파워', a.power && `${Math.round(a.power)}W`, a.np ? `보정 ${Math.round(a.np)}W` : '')}${r('페달 회전', a.bikeCad && `${Math.round(a.bikeCad)}회/분`)}${r('SWOLF', a.swolf && Math.round(a.swolf))}${r('세트와 반복', a.sets && `${a.sets}세트${a.reps ? `, ${a.reps}번` : ''}`)}${r('바디 배터리', a.bb != null && a.bb !== 0 ? `${a.bb > 0 ? '+' : ''}${a.bb}` : null)}`;
}
/** 기록 → 운동 하나에 더하는 Garmin의 자세한 값 */
export function actMore(S, id) { const a = data(S).acts.find((x) => x.id === String(id)); return a ? h`${box('Garmin의 자세한 값', actRows({ ...a, km: null, min: null, hr: null, climb: null }))}${a.z ? box('심박 구간', zoneBars(a.z)) : ''}` : ''; }

// ── 카드
function tile(ctx, c) {
  const { S, H } = ctx, D = data(S), day = H.day, src = h`<i class="src ${c.src}">${c.src === 'g' ? 'G' : '계'}</i>`, wrap = (v, unit, sub, when, pic) => h`<a class="tile" href="#/health/dash/${c.id}"><span class="tn">${src}${c.name}</span><b>${v}${unit ? h`<small>${unit}</small>` : ''}</b><span class="ts">${[when, sub].filter(Boolean).join(' · ')}</span>${pic ?? ''}</a>`;
  if (c.list) { const b = LIST[c.id].brief(D, day, S); return b ? wrap(b.v, b.unit, b.sub, b.day ? dayName(b.day, day) || '오늘' : '') : null; }
  const pts = series(D.days, { ...c, sum: false }, day, 14);
  if (c.sum) { const mon = weekStart(day), v = weekSum(D.days, c.key, mon, day); if (v == null && !pts.some((p) => p.v != null)) return null; const g = c.goalWeek && latest(D.days, c.goalWeek, day)?.v; return wrap(c.fmt(v ?? 0), c.unit, g ? `이번 주 · 목표 ${c.fmt(g)}` : '이번 주', '', spark(pts, true)); }
  const l = latest(D.days, c.key, day, c.back); if (!l) return null;
  return wrap(c.fmt(l.v), c.unit, [c.label, c.sub?.(l.all)].filter(Boolean).join(' · '), dayName(l.day, day), spark(c.back > 7 ? series(D.days, c, day, 28) : pts, c.chart === 'bar', c.back > 7));
}
const status = (S, ui) => h`${ui.loading ? note('Garmin 기록을 불러오는 중이에요.', 'center') : ''}${S.rawFail ? note('일부 기록을 불러오지 못했어요. 연결을 확인하고 앱을 다시 열어 주세요.', 'warn') : ''}`;
const linked = (S) => !!S.garmin?.past || !!S.rawAll;
export function homeCards(ctx) {
  const { S, ui } = ctx; if (!linked(S)) return '';
  const l = chosen(S.settings.dash).on.slice(0, 6).map(card).filter((c) => !hide(c, ctx)).map((c) => [c, tile(ctx, c)]);
  return h`<section class="dsec"><a class="ct" href="#/health/dash"><h2>대시보드</h2><span class="all">모두 보기 ${CARDS.length}</span></a>${status(S, ui)}<div class="grid">${l.map(([c, t]) => t ?? blank(c, ui))}</div></section>`;
}
const blank = (c, ui) => h`<a class="tile no" href="#/health/dash/${c.id}"><span class="tn">${c.name}</span><b>–</b><span class="ts">${ui.loading ? '불러오는 중' : '기록 없음'}</span></a>`;
export function dashView(ctx) {
  const { S, ui } = ctx, g = (ui.dgroup ??= 'all'); if (!linked(S)) return box('대시보드', h`${note(S.garmin?.connected ? '서버가 아직 자세한 기록을 주지 않아요. Garmin 연결 화면에서 "지금 가져오기"를 한 번 눌러 주세요.' : 'Garmin을 연결하면 심박, 잠, 바디 배터리, 훈련 부하 같은 카드가 여기에 나와요.')}<div class="acts">${link('Garmin 연결하기', 'me/connect', 'btn')}</div>`);
  const on = chosen(S.settings.dash).on.map(card).filter((c) => !hide(c, ctx) && (g === 'all' || c.group === g)), t = on.map((c) => [c, tile(ctx, c)]), full = t.filter((x) => x[1]), none = t.filter((x) => !x[1]);
  return h`${pick(ui, 'dgroup', '묶음', [['all', '모두'], ...GROUPS.map(([k, n]) => [k, n.split(' ')[0] === '능력과' ? '능력' : n.split(' ')[0]])], { cls: 'seg' })}${status(S, ui)}<div class="grid">${full.map((x) => x[1])}</div>
  ${none.length ? box('기록이 없는 카드', h`<nav class="menu">${none.map(([c]) => h`<a href="#/health/dash/${c.id}"><span>${c.name}</span><small>${ui.loading ? '불러오는 중' : '최근 기록 없음'}</small></a>`)}</nav>${note('시계가 재지 않거나, Garmin에 적지 않았거나, 아직 받는 중이면 비어 있어요.')}`) : ''}
  <div class="acts">${link('카드 고르고 순서 바꾸기', 'health/dash-edit')}</div>
  <details class="fold"><summary>Garmin 앱에는 있지만 여기 없는 것</summary><div>${note('Garmin이 개인 API로 주지 않는 값이에요. 비슷하게 지어내지 않고 비워 두었어요. Garmin 앱에서 봐 주세요.')}<ul>${MISSING.map((x) => h`<li>${x}</li>`)}</ul></div></details>
  ${note('G는 Garmin이 준 값, 계는 앱이 계산한 값이에요. 참고 자료이며 진단이 아니에요.')}`;
}
export function dashOne(ctx) {
  const { S, H, ui, id } = ctx, c = card(id), D = data(S), day = H.day; if (!c || hide(c, ctx)) return empty('이 카드를 찾지 못했어요.');
  const span = Number(ui.dspan ??= '28'), top = pick(ui, 'dspan', '기간', PERIOD, { cls: 'seg' }), about = h`${box('무슨 값인가요', h`${note(c.what)}${row('', '이 앱에서', '', c.use)}${row('', '온 곳', c.src === 'g' ? 'Garmin이 준 값' : '앱이 계산한 값')}`)}`;
  if (c.list) return h`${['last', 'records', 'power', 'lactate', 'snap'].includes(c.id) ? '' : top}${status(S, ui)}${LIST[c.id].full(D, day, span, S)}${['records', 'power'].includes(c.id) ? note('최근 1년 활동에서 골랐어요.') : ''}${about}`;
  const u = U(c), l = latest(D.days, c.key, day, Math.max(c.back, 7)), p = series(D.days, c, day, span), st = stats(D.days, c, day, span), g = c.goal && latest(D.days, c.goal, day)?.v, week = span > 31, gw = c.goalWeek && latest(D.days, c.goalWeek, day)?.v, wk = c.sum ? weekSum(D.days, c.key, weekStart(day), day) : null, change = st.was != null && st.avg != null ? (c.sum ? st.sum - st.wasSum : st.avg - st.was) : null;
  const rows = (c.rows ?? []).map(([k, n, x]) => { const v = latest(D.days, k, day, Math.max(c.back, 7)); return v ? row('g', n, typeof x === 'function' ? x(v.v) : `${n1(v.v)}${x ?? ''}`, dayName(v.day, day)) : ''; }), ps = c.parts && range(addDays(day, -Math.min(span, 28) + 1), Math.min(span, 28)).map((d) => ({ d, v: c.parts.some(([k]) => D.days[d]?.[k] != null) ? c.parts.map(([k]) => D.days[d][k] ?? 0) : null }));
  const band = c.band && !week ? p.map((x) => { const b = D.days[x.d]; return b?.[c.band[0]] && b[c.band[1]] ? [b[c.band[0]], b[c.band[1]]] : null; }) : null, dd = ui.dday ?? day, cv = c.curve && (S.raw[c.curve]?.[dd.slice(0, 7)] ?? []).find((x) => x.day === dd);
  return h`${top}${status(S, ui)}<section class="now dnow"><p class="kick">${c.sum ? '이번 주' : l ? dayName(l.day, day) || '오늘' : '최근'}${c.label && !c.sum ? ` · ${c.label}` : ''}</p><h2>${c.sum ? u(wk ?? 0) : l ? u(l.v) : '기록 없음'}</h2>${!c.sum && l && c.sub?.(l.all) ? h`<p>${c.sub(l.all)}</p>` : ''}${gw ? h`<p>한 주 목표 ${u(gw)}</p>` : g ? h`<p>목표 ${u(g)}</p>` : ''}</section>
  ${box(week ? (c.sum ? '한 주마다의 합' : '한 주마다의 평균') : '날마다', h`${chart(p, { type: c.chart, fmt: u, goal: week ? (c.sum ? gw : null) : g, band, label: c.name, week, bridge: c.back > 7 })}${band?.some(Boolean) ? note('옅은 띠는 Garmin이 준 평소 범위예요.') : ''}
  ${st.n ? h`${c.sum ? row('c', '이 기간 합', u(st.sum)) : row('c', '평균', u(st.avg), `${st.n}일의 기록`)}${change != null ? row('c', '바로 앞 같은 기간과', (c.id === 'align' ? Math.abs(change) < 0.5 : u(Math.abs(change)) === u(0)) ? '같음' : `${change > 0 ? '+' : '−'}${c.id === 'align' ? hmText(Math.abs(change)) : u(Math.abs(change))}`) : ''}${row('c', '가장 높은 날', u(st.hi[1]), mdw(st.hi[0]))}${row('c', '가장 낮은 날', u(st.lo[1]), mdw(st.lo[0]))}` : ''}`)}
  ${c.curve ? box('하루 곡선', h`<div class="mhead"><button type="button" class="mini" data-act="dday" data-v="-1" aria-label="앞날">‹</button><b>${mdw(dd)}</b><button type="button" class="mini" data-act="dday" data-v="1" aria-label="다음 날" ${dd >= day ? h`disabled` : ''}>›</button></div>${dayCurve(curve(c.curve, cv), { label: `${mdw(dd)} ${c.name}`, gap: c.curve === 'hr' ? 20 : 60 })}`) : ''}
  ${ps?.some((x) => x.v) ? box(c.stack ? '단계' : '나눠 보기', stacked(ps, c.parts.map((x) => x[1]), { fmt: hmText, label: `${c.name} 나눠 보기` })) : ''}
  ${rows.some(Boolean) ? box('함께 보기', rows) : ''}
  ${st.n ? h`<details class="fold"><summary>표로 보기</summary><div><table class="nums"><thead><tr><th>${week ? '주' : '날짜'}</th><th>값</th></tr></thead><tbody>${[...p].reverse().map((x) => h`<tr><th>${week ? `${md(x.d)}부터` : mdw(x.d)}</th><td>${x.v == null ? '없음' : u(x.v)}</td></tr>`)}</tbody></table></div></details>` : ''}${about}`;
}
/** 카드 고르기와 순서 */
export function dashEdit({ ui }) {
  const d = ui.draft, li = (id, i) => { const c = card(id); return h`<li><button type="button" class="chk" role="checkbox" aria-checked="true" data-act="dashOff" data-v="${id}" aria-label="${`${c.name} 숨기기`}">✓</button><span>${c.name}${i < 6 ? h`<small>홈에도 나와요</small>` : ''}</span><button type="button" class="mini" data-act="dashTop" data-v="${id}" aria-label="${`${c.name} 맨 위로`}" ${i ? '' : h`disabled`}>맨 위</button><button type="button" class="mini" data-act="dashUp" data-v="${id}" aria-label="${`${c.name} 위로`}" ${i ? '' : h`disabled`}>↑</button><button type="button" class="mini" data-act="dashDown" data-v="${id}" aria-label="${`${c.name} 아래로`}" ${i < d.on.length - 1 ? '' : h`disabled`}>↓</button></li>`; };
  return h`${note('맨 위 여섯 개는 홈에도 나와요.')}<div class="acts end">${btn('저장', 'dashSave', { off: !d.on.length })}${btn('처음대로', 'dashReset', { cls: 'ghost' })}</div>${box('보이는 카드', h`<ul class="edl">${d.on.map(li)}</ul>`)}${d.off.length ? box('숨긴 카드', h`<div class="chips">${d.off.map((id) => btn(`+ ${card(id).name}`, 'dashOn', { v: id, cls: 'ghost' }))}</div>`) : ''}`;
}
