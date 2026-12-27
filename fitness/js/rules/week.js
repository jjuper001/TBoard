// 주간 계획 (기획서 계산 규칙 1). 목표에서 이번 주로 내려온다
import { addDays, diffDays, dow, weekStart } from './dates.js';
export const FILL = 0.9, GROW = 1.1, GROW_INJURED = 1.05, CUT = 0.7, LONG_CAP = 32, BASE_CAP = 22, BUILD_WEEKS = 16, FAST_MIN = 60, STRENGTH_MIN = 20;
const LEG = ['foot', 'calf', 'knee', 'thigh', 'back'];
const roundKm = (x) => (x >= 25 ? Math.floor(x + 1e-9) : Math.floor(x * 2 + 1e-9) / 2);

/** 이번 시기에 올릴 종목. 목표 순서와 대회 날짜로 정한다 */
export function season({ week, goals = ['marathon'], races = [] }) {
  const of = (kind) => races.filter((r) => r.kind === kind && r.date).sort((a, b) => a.date.localeCompare(b.date));
  const tri = of('tri').find((r) => r.date >= week && diffDays(r.date, week) <= 56);
  const full = of('marathon'), nextFull = full.find((r) => r.date >= week), lastFull = full.filter((r) => r.date < week).pop();
  if (nextFull && diffDays(nextFull.date, week) <= 112) return 'run'; // 대회 앞 16주는 달리기만
  if (tri) return 'tri';
  if (lastFull && !nextFull) return diffDays(week, lastFull.date) <= 14 ? 'recover' : goals.includes('swim') ? 'swim' : 'run';
  return goals[0] === 'swim' ? 'swim' : goals[0] === 'tri' ? 'tri' : 'run';
}

/** 장거리 거리(km). 3주 늘리고 1주 30% 줄인다. 최근 30일 최장의 110%까지 */
export function longKm({ longest30, lastLong, cycle = 0, injured = false, hold = false, both3 = false, first = false, repeatKm = null }) {
  const base = longest30 || 5;
  if (repeatKm) return { km: roundKm(Math.min(repeatKm, base * GROW, LONG_CAP)), why: '지난주에 못 한 거리를 늘리지 않고 다시 해요.' };
  if (cycle === 3) return { km: roundKm(base * CUT), why: '3주 늘린 뒤 줄이는 주예요.' };
  if (first) return { km: roundKm(Math.min(base, LONG_CAP)), why: '최근 30일 최장 거리에서 시작해요.' };
  if (hold || both3) return { km: roundKm(Math.min(lastLong || base, base, LONG_CAP)), why: '이번에는 늘리지 않고 같은 거리로 해요.' };
  return { km: roundKm(Math.min(base * (injured ? GROW_INJURED : GROW), LONG_CAP)), why: injured ? '부상 부위가 있어 5% 안에서만 늘려요.' : '최근 30일 최장의 110% 안에서 늘려요.' };
}

// 요일은 장거리 날에서 며칠 떨어졌는지로 놓는다 (장거리 토요일이면 빠른 달리기 화요일)
const TPL = {
  run: [['long', 0], ['fast', -4], ['easy', -2], ['swim', -3], ['bikejog', 1]],
  tri: [['brick', 0], ['swim', -4], ['easy', -2], ['bike', -3], ['swim', 1]],
  swim: [['longswim', 0], ['swim', -4], ['easy', -2], ['swim', -3], ['bikejog', 1]],
  recover: [['easy', 0], ['swim', -4], ['bike', -2]],
};
const pos = (d) => (d + 6) % 7; // 월요일 = 0

/**
 * o: { week(월요일), days:[0~6 요일], hours, longDay, longest30, lastLong, cycle, first, injuries, hold, fewer, races, goals, pace(초/km),
 *      fastReps, longestSwim, brickRun, tri16 }
 */
export function makeWeek(o) {
  const lift = season(o), pace = o.pace ?? 420, days = o.days?.length ? o.days : [0, 1, 2, 3, 4, 5, 6];
  const injured = (o.injuries ?? []).some((x) => LEG.includes(x)), notes = [];
  const race = (o.races ?? []).find((r) => r.date && r.date >= o.week && r.date <= addDays(o.week, 6));
  const full = (o.races ?? []).filter((r) => r.kind === 'marathon' && r.date >= o.week).sort((a, b) => a.date.localeCompare(b.date))[0];
  const toFull = full ? diffDays(weekStart(full.date), o.week) / 7 : null;
  let long = longKm({ ...o, injured });
  // 몇 달씩 30km 넘게 되풀이하지 않게: 16주 전까지는 22km, 8주 전까지는 29km (기획서 규칙 1의 1~3월과 7월 뒤 표에서)
  const roof = toFull == null || toFull > BUILD_WEEKS ? BASE_CAP : toFull > 8 ? 29 : LONG_CAP;
  if (long.km > roof) long = { km: roof, why: toFull == null ? '마라톤 날짜가 없어 22km까지만 해요. 날짜를 넣으면 16주 앞부터 더 늘려요.' : `마라톤 ${toFull > BUILD_WEEKS ? 16 : 8}주 전까지는 ${roof}km로 지켜요. 그 뒤에 더 늘려요.` };
  if (toFull === 2) long = { km: Math.min(25, roundKm(o.longest30 || 5)), why: '대회 2주 전이라 줄여요.' };
  if (toFull === 1) long = { km: Math.min(16, roundKm(o.longest30 || 5)), why: '대회 1주 전이라 줄여요.' };
  if (lift === 'tri') long = { km: Math.min(16, roundKm(o.longest30 || 5)), why: '철인 시기에는 장거리를 2주에 한 번만 지켜요.' };

  let longDay = days.includes(o.longDay) ? o.longDay : [6, 0].find((d) => days.includes(d)) ?? days[days.length - 1];
  if (race) longDay = dow(race.date);
  const reps = o.fastReps ?? 4;
  let list = TPL[lift].map(([kind, off]) => ({ kind, off }));
  if (lift === 'tri' && o.tri16) list = list.map((s) => (s.off === -2 ? { ...s, kind: 'easy' } : s.off === 1 ? { ...s, kind: 'long' } : s));
  if (lift === 'swim' && o.cycle % 2 === 1) list[0].kind = 'swim';
  if (race) list = list.filter((s) => s.off !== 0 && s.off !== 1 && s.kind !== 'fast');
  if (o.fewer && list.length > 2) { list = list.filter((s) => s.kind !== 'bikejog' && !(s.kind === 'bike' && lift !== 'tri')); notes.push('지난 2주에 60%를 못 지켜서 운동을 하나 줄였어요.'); }

  const size = {
    long: () => ({ km: long.km, min: Math.round(long.km * pace / 60), name: `장거리 ${long.km}km` }),
    fast: () => ({ min: FAST_MIN, reps, name: `1km 빠르게 ${reps}번` }),
    easy: () => ({ min: 45, name: '쉬운 조깅' }),
    swim: () => ({ min: 45, name: '수영' }),
    bike: () => ({ min: 60, name: '자전거' }),
    bikejog: () => ({ min: 95, bike: 50, jog: 45, name: '자전거와 조깅' }),
    brick: () => ({ min: 60 + (o.brickRun ?? 15), bike: 60, jog: o.brickRun ?? 15, name: '자전거 뒤 달리기' }),
    longswim: () => { const m = Math.floor((o.longestSwim || 1000) * GROW / 100) * 100; return { m, min: Math.round(m / 100 * 2.2), name: `긴 수영 ${m.toLocaleString('en')}m` }; },
  };
  const slots = {}, dist = (a, b) => Math.min((a - b + 7) % 7, (b - a + 7) % 7);
  if (race) slots[longDay] = { kind: 'race', min: 0, name: race.name || '대회', race: race.kind };
  const hardDays = () => Object.entries(slots).filter(([, s]) => ['long', 'fast', 'race', 'brick', 'longswim'].includes(s.kind)).map(([d]) => +d);
  for (const s of list) {
    const want = (longDay + s.off + 7) % 7;
    const free = days.filter((d) => !slots[d]).sort((a, b) => cost(a) - cost(b));
    function cost(d) {
      const near = hardDays().some((h) => dist(h, d) < 2);
      return dist(d, want) + (s.kind === 'fast' && near ? 20 : 0) + (race && pos(d) === pos(longDay) - 1 ? 10 : 0);
    }
    if (!free.length) { notes.push(`${size[s.kind]().name}은 놓을 요일이 없어 뺐어요.`); continue; }
    if (s.kind === 'fast' && cost(free[0]) >= 20) { slots[free[0]] = { kind: 'easy', ...size.easy() }; notes.push('장거리와 붙는 요일뿐이라 빠른 달리기를 쉬운 조깅으로 바꿨어요.'); continue; }
    slots[free[0]] = { kind: s.kind, ...size[s.kind]() };
  }
  // 근력 2번: 쉬는 날에 먼저, 없으면 센 운동이 아닌 날에. 대회 주에는 하지 않는다
  const strength = [];
  if (!race && toFull !== 1) {
    const order = [1, 5, 3, 2, 4, 0, 6].filter((d) => !hardDays().includes(d) && days.includes(d)).sort((a, b) => !!slots[a] - !!slots[b]);
    for (const d of order) if (strength.length < 2 && !strength.some((x) => dist(x, d) < 2)) strength.push(d);
  }
  const all = () => Object.values(slots), sum = () => all().reduce((a, s) => a + s.min, 0) + strength.length * STRENGTH_MIN;
  const cap = Math.round((o.hours || 8) * 60 * FILL);
  fit();
  /** 넘치면 자전거 → 쉬운 조깅 하나 → 수영 순서로 뺀다 */
  function fit() {
    const over = () => sum() - cap, find = (k) => Object.entries(slots).find(([, s]) => s.kind === k);
    const bj = find('bikejog')?.[1];
    if (over() > 0 && bj) {
      const cut = Math.ceil(over() / 5) * 5;
      bj.bike = bj.bike - cut >= 20 ? bj.bike - cut : 0; bj.min = bj.bike + bj.jog;
      if (!bj.bike) { bj.kind = 'easy'; bj.name = '쉬운 조깅'; }
    }
    if (over() > 0 && lift === 'run' && find('bike')) delete slots[find('bike')[0]];
    for (let i = 0; i < 2 && over() > 0; i++) {
      const e = Object.entries(slots).filter(([, s]) => s.kind === 'easy').sort((a, b) => dist(+a[0], longDay) - dist(+b[0], longDay))[0]; // 장거리 바로 다음 조깅부터
      if (!e) break;
      const cut = Math.ceil(over() / 5) * 5;
      if (e[1].min - cut >= 30) { e[1].min -= cut; delete e[1].bike; e[1].jog = e[1].min; } else delete slots[e[0]];
    }
    while (over() > 0 && find('swim')) delete slots[find('swim')[0]];
    if (over() > 0 && strength.length) strength.length = 0;
    if (over() > 0) { // 그래도 넘치면 긴 운동을 시간에 맞춘다
      const l = find('long')?.[1];
      if (l) { l.min = Math.max(30, l.min - over()); l.km = roundKm(l.min * 60 / pace); l.name = `장거리 ${l.km}km`; notes.push('쓸 수 있는 시간에 맞춰 장거리를 줄였어요.'); }
    }
  }
  const items = Array.from({ length: 7 }, (_, i) => {
    const day = addDays(o.week, i), d = dow(day);
    return { day, ...(slots[d] ?? { kind: 'rest', min: 0, name: '쉼' }), strength: strength.includes(d) ? STRENGTH_MIN : 0 };
  });
  const runKm = items.reduce((a, s) => a + (s.kind === 'long' ? s.km : s.kind === 'fast' ? 9 : (s.kind === 'easy' ? s.min : s.jog ?? 0) * 60 / pace), 0);
  const L = items.find((s) => s.kind === 'long'), must = items.find((s) => s.kind === 'race') ?? L ?? items.find((s) => ['brick', 'longswim'].includes(s.kind)) ?? items.find((s) => s.min);
  return { week: o.week, lift, cycle: o.cycle ?? 0, items, runKm: Math.round(runKm), min: sum(), cap, strength: strength.length, must: must ? must.day : null, longDay, why: long.why, notes };
}

/** 장거리만 다른 요일로. 그 요일에 있던 것과 맞바꾼다 */
export function moveItem(plan, fromDay, toDay) {
  const items = plan.items.map((x) => ({ ...x })), a = items.find((x) => x.day === fromDay), b = items.find((x) => x.day === toDay);
  if (!a || !b || a === b) return plan;
  [a.day, b.day] = [b.day, a.day];
  items.sort((x, y) => x.day.localeCompare(y.day));
  return { ...plan, items, must: plan.must === fromDay ? toDay : plan.must === toDay ? fromDay : plan.must };
}

/**
 * 늘리기를 멈출까 (규칙 1의 ①②③과 밤 신호 7일)
 * longs: 최근 긴 운동 [{ day, km, hit: true|false|null }] 최신이 뒤. null = 채점할 기록 없음
 */
export function growth({ longs = [], week, lowFuel = false, kept = null, signalHold = false, freezeUntil = null }) {
  const last = longs[longs.length - 1], five = longs.slice(-5).filter((l) => l.hit != null);
  const miss4 = five.length === 5 && five.filter((l) => !l.hit).length >= 4;
  const why = [];
  let freeze = freezeUntil && freezeUntil > week ? freezeUntil : null;
  if (!freeze && miss4 && diffDays(week, last.day) < 14) freeze = addDays(week, 21);
  if (freeze) why.push('최근 다섯 번 중 네 번 빗나가 늘리기를 3주 쉬어요.');
  if (last && last.hit !== true) why.push(last.hit === false ? '지난 장거리의 예측이 빗나가 같은 거리로 해요.' : '지난 장거리에 견줄 기록이 없어 같은 거리로 해요. 앞뒤 절반 시간을 적으면 늘릴지 정할 수 있어요.');
  if (lowFuel) why.push('덜 먹는 신호가 2개 이상이라 늘리지 않아요.');
  if (kept != null && kept < 0.6) why.push('지난 2주에 60%를 못 지켜 늘리지 않아요.');
  if (signalHold) why.push('심장 신호가 7일 넘게 벗어나 다음 주는 늘리지 않아요.');
  return { hold: why.length > 0, freezeUntil: freeze, fewer: kept != null && kept < 0.6, why };
}
