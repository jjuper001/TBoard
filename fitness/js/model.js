// 저장된 자료(S)에서 화면이 쓸 값을 만든다. 저장소·화면을 모르는 순수 계산
import { addDays, diffDays, dow, weekStart, kstDay, kstHour, median } from './rules/dates.js';
import { cardEffects } from './rules/card.js';
import { signals } from './rules/signals.js';
import { decide, symptomFlags, KINDS } from './rules/today.js';
import { food } from './rules/food.js';
import { makeWeek, growth } from './rules/week.js';
import { matchPlan, scoreLong, SPORT_OF } from './rules/after.js';
import { fuelCount, weightTrend } from './rules/flow.js';
import { nowTask } from './rules/home.js';
import { recentLoad, hardYesterday } from './rules/load.js';
import { menu } from './rules/menu.js';
import { prescribe, because, weightPlan, roadmap } from './rules/coach.js';

export const empty = () => ({ settings: {}, card: null, days: {}, meals: [], weeks: {}, months: {}, acts: [], nights: {}, raw: {}, zones: null, garmin: null, canGarmin: false });
export const rec = (S, d) => S.days[d] ?? {};
export const heavy = (v) => v === 'heavy';
export const setupDone = (S) => !!S.settings.setupAt && !!S.card;

/** Garmin 밤 값에 손으로 적은 잠과 "짚이는 것"을 얹는다 */
export function nightsOf(S) {
  const out = { ...S.nights };
  for (const [d, r] of Object.entries(S.days)) {
    if (r.sleep?.min != null) out[d] = { ...out[d], sleepMin: r.sleep.min, bed: r.sleep.bed, sleepScore: null, byHand: true };
    if (r.tags?.some((t) => t !== 'none') && out[d]) out[d] = { ...out[d], excluded: true };
  }
  return out;
}
export function lastMonth(S, day) {
  const k = Object.keys(S.months).filter((m) => m <= day && diffDays(day, m) < 62).sort().pop();
  return k ? { month: k, ...S.months[k] } : null;
}
export const lowFuel = (S, day) => fuelCount(lastMonth(S, day)) >= 2;
export function weightsOf(S) {
  const w = {};
  for (const [d, n] of Object.entries(S.nights)) if (n.weight != null) w[d] = n.weight;
  for (const [d, r] of Object.entries(S.days)) if (r.weight != null) w[d] = r.weight; // 손으로 적은 값이 먼저
  return w;
}
export function weightAt(S, day) { const w = weightsOf(S), k = Object.keys(w).filter((d) => d <= day).sort().pop(); return k ? w[k] : S.settings.weight ?? null; }

export const planItem = (S, day) => S.weeks[weekStart(day)]?.items.find((x) => x.day === day) ?? null;
/** 그날 하기로 한 운동 (사용자가 바꿨으면 바꾼 것) */
export const itemOf = (S, day) => { const p = planItem(S, day), s = rec(S, day).swap; return s ? { day, strength: p?.strength ?? 0, ...s } : p; };
export const actOf = (S, day) => matchPlan(itemOf(S, day), S.acts);
/** 했나: 1 다 함, 0.5 일부, 0 안 함, null 셀 것 없음(쉬는 날, 앱이 쉬라고 한 날) */
export function doneOf(S, day) {
  const it = planItem(S, day), r = rec(S, day);
  if (!it || !it.min && it.kind !== 'race') return null;
  if (r.done === 'part') return 0.5;
  if (r.done || r.post || actOf(S, day)) return 1;
  if (r.swap?.kind === 'rest') return 0;
  if ((r.level ?? 0) >= 3) return null;
  return 0;
}
export const strengthDone = (S, day) => rec(S, day).strength === true || S.acts.some((a) => a.day === day && a.sport === 'strength');
export function weekStats(S, monday, until = addDays(monday, 6)) {
  const p = S.weeks[monday];
  if (!p) return null;
  const due = p.items.filter((x) => x.day <= until).map((x) => [x, doneOf(S, x.day)]).filter(([, v]) => v != null);
  return {
    total: p.items.filter((x) => x.min || x.kind === 'race').length, due: due.length, kept: due.reduce((a, [, v]) => a + v, 0),
    km: sessions(S).filter((a) => a.sport === 'run' && a.day >= monday && a.day <= addDays(monday, 6)).reduce((a, x) => a + (x.km || 0), 0),
    strength: p.items.filter((x) => strengthDone(S, x.day)).length, must: p.must ? doneOf(S, p.must) : null,
  };
}
/** 한 운동 전부: Garmin 활동 + 손으로 적은 운동. 종류(kind)와 그날의 답을 붙인다 */
export function sessions(S) {
  const nights = nightsOf(S), out = [], used = new Set();
  const more = (d) => { const r = rec(S, d); return { rpe: r.post?.rpe ?? null, post: r.post ?? null, pre: r.pre?.feel ?? null, sleepMin: nights[d]?.sleepMin ?? null }; };
  for (const w of Object.values(S.weeks)) for (const p of w.items) {
    const it = itemOf(S, p.day), a = actOf(S, p.day), r = rec(S, p.day);
    if (a) { used.add(a.id); out.push({ ...a, kind: SPORT_OF[it.kind] === 'run' && r.locked?.kind ? r.locked.kind : it.kind, planned: true, reps: it.reps, ...more(p.day) }); } else if (r.post && (r.post.min || r.post.km)) out.push({ id: `hand-${p.day}`, day: p.day, sport: SPORT_OF[r.locked?.kind ?? it.kind] ?? 'other', kind: r.locked?.kind ?? it.kind, km: r.post.km ?? null, min: r.post.min ?? null, hr: null, climb: null, byHand: true, planned: true, reps: it.reps, ...more(p.day) });
  }
  for (const a of S.acts) if (!used.has(a.id)) out.push({ ...a, kind: a.sport === 'run' ? (a.min >= 75 ? 'long' : 'easy') : a.sport, planned: false, sleepMin: nights[a.day]?.sleepMin ?? null });
  return out.sort((a, b) => b.day.localeCompare(a.day) || (b.start ?? 0) - (a.start ?? 0));
}
export function longest(S, before, days = 30, sport = 'run') { return Math.max(0, ...sessions(S).filter((a) => a.sport === sport && a.day < before && diffDays(before, a.day) <= days).map((a) => a.km || 0)); }
export function longRuns(S, before) { return sessions(S).filter((a) => a.kind === 'long' && a.planned && a.day < before && a.km).map((a) => ({ day: a.day, km: a.km, min: a.min, hit: scoreLong(a.post) })).reverse(); }

/** 그 주 계획 초안. 지난주 결과가 이번 주를 바꾼다 */
export function draftWeek(S, monday) {
  const st = S.settings, prev = S.weeks[addDays(monday, -7)], fx = cardEffects(S.card ?? {}), longs = longRuns(S, monday);
  const two = [7, 14].map((n) => weekStats(S, addDays(monday, -n))).filter(Boolean), due = two.reduce((a, x) => a + x.due, 0);
  const sig = signals(nightsOf(S), addDays(monday, -1), fx.heartOff);
  const g = growth({ longs, week: monday, lowFuel: lowFuel(S, monday), kept: due >= 4 ? two.reduce((a, x) => a + x.kept, 0) / due : null, signalHold: sig.heart7 || sig.both7, freezeUntil: prev?.freezeUntil });
  if (prev?.check?.reason === 'hurt') { g.hold = true; g.why.push('아파서 못 한 주라 늘리지 않아요.'); }
  const missed = prev?.items.find((x) => x.kind === 'long' && doneOf(S, x.day) === 0);
  const n = prev ? (prev.n ?? 0) + 1 : 0, paces = longs.slice(-3).filter((l) => l.min).map((l) => l.min * 60 / l.km);
  const pace = Math.min(600, Math.max(240, paces.length ? median(paces) : 420));
  const plan = makeWeek({
    week: monday, days: st.days, hours: st.hours, longDay: prev?.nextLongDay ?? st.longDay ?? 6, longest30: longest(S, monday) || st.recentLong || 5, lastLong: longs.at(-1)?.km,
    cycle: missed ? prev.cycle : prev ? (prev.cycle + 1) % 4 : 0, first: !prev, injuries: S.card?.injuries, hold: g.hold, fewer: g.fewer, repeatKm: missed && prev.cycle !== 3 ? missed.km : null,
    races: st.races ?? [], goals: st.goals, pace, fastReps: Math.min(6, 4 + Math.floor(n / 4)), longestSwim: longest(S, monday, 30, 'swim') * 1000, tri16: n % 2 === 1, brickRun: 15 + 5 * Math.min(6, Math.floor((prev?.lift === 'tri' ? prev.triN ?? 0 : 0) / 2)),
  });
  return { ...plan, n, pace, triN: plan.lift === 'tri' ? (prev?.triN ?? 0) + 1 : 0, hold: g.hold, holdWhy: g.why, freezeUntil: g.freezeUntil, confirmed: false };
}

/** 최근 운동량. 센 운동이나 장거리 날에만 판정에 쓴다 */
function loadOf(S, day, item) { if (item.kind !== 'fast' && item.kind !== 'long') return {}; const l = lately(S, day); return { loadHigh: recentLoad(l, day).high, hardYesterday: item.kind === 'fast' && hardYesterday(l, day) }; }
/** 최근 8주 운동만 (옛 기록이 많아도 빠르게) */
const lately = (S, day) => { const from = addDays(day, -63); return sessions({ ...S, weeks: Object.fromEntries(Object.entries(S.weeks).filter(([d]) => d >= from)), acts: S.acts.filter((a) => a.day >= from) }); };
/** 하루의 판정에 넣을 값 */
function inputs(S, day, item) {
  const r = rec(S, day), fx = cardEffects(S.card ?? {}), m = r.morning ?? {}, p = r.pre ?? {}, f = symptomFlags(r.symptoms), sig = signals(nightsOf(S), day, fx.heartOff);
  if (r.injury === 'hurt') { if (fx.injuries.includes('shoulder')) f.arm = true; if (fx.injuries.some((x) => x !== 'shoulder')) f.leg = true; }
  return { kind: item.kind === 'race' ? 'long' : item.kind, min: item.min, name: item.name, reps: item.reps, tired: heavy(m.tired ?? p.tired), legs: heavy(m.legs ?? p.legs), preHeavy: heavy(p.feel), ...f, sleepBad: sig.sleepBad, heartBad: sig.heartBad, both3: sig.both3, needCheck: fx.needCheck, ...loadOf(S, day, item), danger: f.danger || stopped(S), sig, fx };
}
export const stopped = (S) => !!S.settings.stop && !S.settings.stop.cleared;
const lowDay = (S, day) => { const i = inputs(S, day, { kind: 'easy', min: 60 }); return decide(i).low; };

export function dayModel(S, day) {
  const r = rec(S, day); let item = itemOf(S, day) ?? { day, kind: 'rest', min: 0, name: '쉼', strength: 0 };
  let i = inputs(S, day, item);
  if (item.kind === 'long' && (i.sig.both3 || i.loadHigh)) { // 지난 장거리보다 늘리지 않는다
    const l = longRuns(S, day).at(-1);
    if (l && l.km < item.km) { item = { ...item, km: l.km, min: Math.round(item.min * l.km / item.km), name: `장거리 ${l.km}km` }; i = inputs(S, day, item); }
  }
  const dec = decide({ ...i, heavy3: lowDay(S, addDays(day, -1)) && lowDay(S, addDays(day, -2)) });
  const shown = r.locked ? { ...dec, ...r.locked } : dec, kg = weightAt(S, day);
  const wp = weightOf(S, day, kg, i.fx.foodOff), tm = planItem(S, addDays(day, 1)), calm = !shown.hard && shown.min <= 75 && shown.level === 0 && !shown.low && !['long', 'race', 'brick', 'longswim'].includes(tm?.kind); // 덜기는 쉬운 날에만. 아프거나 무거운 날, 긴 운동 앞날에는 덜지 않는다
  const eve = (S.settings.races ?? []).some((x) => x.kind === 'marathon' && diffDays(x.date, day) >= 1 && diffDays(x.date, day) <= 2);
  return {
    weight: wp, eve, night: nightsOf(S)[day] ?? null, day, rec: r, item, sig: i.sig, fx: i.fx, dec: shown, live: dec, act: actOf(S, day), done: doneOf(S, day), kg, stopped: stopped(S),
    food: food({ min: shown.min, hard: shown.hard, kg, lowFuel: lowFuel(S, day), off: i.fx.foodOff, restBowls: S.settings.restBowls, cut: wp.on && calm, gain: wp.goal === 'gain', load: eve }), foodOff: i.fx.foodOff,
    strength: item.strength > 0 && dec.strengthOk,
  };
}
export const weightOf = (S, day, kg = weightAt(S, day), foodOff = cardEffects(S.card ?? {}).foodOff) => (S.settings.weightGoal === 'lose' ? weightPlan({ st: S.settings, kg, waist: lastMonth(S, day)?.waist, foodOff, lowFuel: lowFuel(S, day), trend: weightTrend(weightsOf(S), day), roadKm: S.weeks[weekStart(day)]?.items.find((x) => x.kind === 'long')?.km ?? 0, day }) : { goal: S.settings.weightGoal ?? 'keep', on: false, locks: [], to: S.settings.weightTo ?? null });
/** 화면에 보일 자세한 운동과 식사. 판정(dayModel)이 끝난 뒤에 그것을 풀어 쓴다 */
export function coachModel(S, M) {
  const day = M.day, list = lately(S, day), load = recentLoad(list, day), rx = prescribe(M.dec, { item: M.item, list, day, zones: S.zones ?? null, heartOff: M.fx.heartOff, settings: S.settings });
  const eaten = mealsOf(S, day).map((m) => ({ slot: m.slot, carb: m.data.carb ?? null, protein: m.data.protein ?? null }));
  return { load, rx, why: because(M, { load, hasMorning: !!M.rec.morning }), menu: M.dec.level === 5 ? null : menu({ food: M.food, day, long: M.dec.min > 75 || M.item.kind === 'race', gi: M.rec.gi, avoid: S.settings.avoid, pick: M.rec.menu, eaten }) };
}
export const roadOf = (S, day) => roadmap({ settings: S.settings, injuries: S.card?.injuries, plan: S.weeks[weekStart(day)], longest30: longest(S, day), pace: S.weeks[weekStart(day)]?.pace, day });
/** 아침 체크를 "넣어 본다면" 어떻게 되는지 (저장 전 미리 보기) */
export const preview = (S, day, patch) => dayModel({ ...S, days: { ...S.days, [day]: { ...rec(S, day), locked: undefined, ...patch } } }, day);

/** 운동 전에 "지금 몸"을 묻지 않아도 되는 날 */
export function skipPre(M, now) { const at = M.rec.morning?.at; return !!at && now - at < 2 * 3600000 && M.dec.level === 0 && !M.dec.askBefore; }
export const postMissing = (S, day) => { const r = rec(S, day), it = itemOf(S, day); return !!it && it.min > 0 && !r.post && (!!r.startedAt || !!r.done || !!actOf(S, day)); };

export function homeModel(S, now) {
  const day = kstDay(now), hour = kstHour(now), M = dayModel(S, day), y = addDays(day, -1), W = S.weeks[weekStart(day)];
  const post = postMissing(S, day) ? day : postMissing(S, y) ? y : null, rest = M.dec.min === 0;
  const monthKey = `${day.slice(0, 7)}-01`;
  const task = nowTask({
    stopped: M.stopped, morningDone: !!M.rec.morning, morningSkipped: !!M.rec.skipMorning, started: !!M.rec.startedAt, hour, sunday: dow(day) === 0, weekChecked: !!W?.check,
    monthDue: Number(day.slice(8)) <= 7 && !S.months[monthKey], postMissing: !!post, sessionDone: M.done >= 0.5 || (rest && (M.rec.restSeen || !M.strength || strengthDone(S, day))), resting: rest, dinnerDone: S.meals.some((m) => m.day === day && m.slot === 'dinner'),
  });
  return { day, hour, M, task, postDay: post, monthKey };
}
export const mealsOf = (S, day) => S.meals.filter((m) => m.day === day);
export function mealSum(list) {
  const n = list.filter((m) => m.data.kcal != null), s = (k) => Math.round(n.reduce((a, m) => a + (m.data[k] || 0), 0));
  return { count: list.length, known: n.length, kcal: s('kcal'), carb: s('carb'), protein: s('protein'), fat: s('fat'), lo: Math.round(s('kcal') * 0.7 / 10) * 10, hi: Math.round(s('kcal') * 1.3 / 10) * 10 };
}
/** 오늘 운동을 바꿀 때 고를 수 있는 것. 오늘 판정보다 센 것과 아픈 곳을 쓰는 것은 뺀다 */
export function swaps(S, day) {
  const M = dayModel({ ...S, days: { ...S.days, [day]: { ...rec(S, day), swap: undefined, locked: undefined } } }, day), out = [];
  if (M.dec.level >= 4 || M.rec.startedAt) return out;
  const cap = M.dec.level > 0 ? M.dec.min : 45;
  for (const kind of ['easy', 'swim']) {
    if (M.item.kind === kind && M.item.min <= 45) continue;
    const s = { kind, min: Math.min(45, M.item.min || 45), name: KINDS[kind].name }, d = decide(inputs(S, day, s));
    if (d.level >= 2 && d.kind !== kind) continue;
    if (d.min > 0 && d.min <= Math.max(cap, 0)) out.push({ id: kind, label: `${d.name} ${d.min}분`, swap: s });
  }
  if (M.item.min) {
    const t = addDays(day, 1), a = planItem(S, t), b = planItem(S, addDays(day, 2)), hard = (x) => x && ['fast', 'long', 'race', 'brick', 'longswim'].includes(x.kind);
    if (a && !hard(a) && !hard(b)) out.push({ id: 'tomorrow', label: '내일로 옮기기' });
    out.push({ id: 'rest', label: '오늘은 쉬기', swap: { kind: 'rest', min: 0, name: '쉼' } });
  }
  return out;
}
/** 지난 6주 동안 요일마다 긴 운동을 지킨 횟수 */
export function longByDow(S, monday) {
  const out = {};
  for (let w = 0; w < 6; w++) { const p = S.weeks[addDays(monday, -7 * w)], it = p?.items.find((x) => ['long', 'longswim', 'brick'].includes(x.kind)); if (!it) continue; const v = doneOf(S, it.day); if (v == null) continue; const o = (out[dow(it.day)] ??= { n: 0, kept: 0 }); o.n++; if (v >= 0.5) o.kept++; }
  return out;
}
/** 장거리를 못 한 주: 더 잘 지킨 요일이 있으면 옮기자고 한다 */
export function betterLongDay(S, monday) {
  const p = S.weeks[monday], miss = p?.items.find((x) => x.kind === 'long' && doneOf(S, x.day) === 0);
  if (!miss) return null;
  const by = longByDow(S, monday), now = dow(miss.day), rate = (d) => (by[d] ? by[d].kept / by[d].n : null);
  const best = (S.settings.days ?? [0, 1, 2, 3, 4, 5, 6]).filter((d) => d !== now && by[d]?.n >= 2 && rate(d) > (rate(now) ?? 0)).sort((a, b) => rate(b) - rate(a))[0];
  return { from: now, to: best ?? null, by };
}
