// 오늘의 운동을 "무엇을, 얼마나, 어떤 힘으로"까지 풀어 쓴다. 판정은 today.js, 여기는 그 판정을 자세히 옮길 뿐 더 세게 만들지 않는다
import { addDays, diffDays, median, weekStart } from './dates.js';
import { vdot, thresholdPace, HALF_M } from './flow.js';
import { makeWeek } from './week.js';
import { pace } from './after.js';
const p2 = (n) => String(n).padStart(2, '0'), pt = (s) => `${Math.floor(Math.round(s) / 60)}:${p2(Math.round(s) % 60)}`, r5 = (x) => Math.round(x / 5) * 5;

/** Garmin에 설정된 심박 구간의 시작값 다섯 개. 달리기 구간 → 기본 구간 → 첫 번째 */
export function zoneFloors(raw) {
  const l = raw?.list ?? (Array.isArray(raw) ? raw : raw ? [raw] : []), z = l.find((x) => x?.sport === 'RUNNING') ?? l.find((x) => x?.sport === 'DEFAULT') ?? l[0];
  const f = [1, 2, 3, 4, 5].map((i) => z?.[`zone${i}Floor`]); return f.every((x, i) => x > 30 && x < 240 && (!i || x > f[i - 1])) ? f : null;
}
/** 역치 페이스(초/km): 적은 값 → 최근 하프·10km에서 (기획서 규칙 1). 없으면 null */
export function threshold(st) {
  if (st.thresholdSec > 0) return { sec: st.thresholdSec, from: '적어 둔 젖산역치 페이스' };
  const m = st.halfSec > 0 ? [HALF_M, st.halfSec, '최근 하프'] : st.tenSec > 0 ? [10000, st.tenSec, '최근 10km'] : null;
  return m ? { sec: thresholdPace(vdot(m[0], m[1] / 60)), from: `${m[2]} 기록` } : null;
}
const recent = (list, day, kinds, n) => list.filter((a) => a.day < day && diffDays(day, a.day) <= 56 && kinds.includes(a.kind) && pace(a)).slice(0, n); // list는 최신이 앞
// 종류마다 심박 구간 [아래 구간, 위 구간], 힘든 정도, 말로 재는 법
const HOW = { easy: [2, 2, '3~4', '옆 사람과 이야기할 수 있게'], long: [2, 3, '4~5', '짧게 말할 수 있게'], fast: [4, 4, '7', '한두 마디만 할 수 있게'], swim: [2, 3, '5', '숨이 차도 자세가 무너지지 않게'], longswim: [2, 3, '5', '끝까지 같은 속도로'], bike: [2, 2, '3~4', '이야기할 수 있게'], bikejog: [2, 2, '3~4', '이야기할 수 있게'], brick: [2, 3, '5', '내려서 첫 5분은 천천히'], race: [3, 4, '7~8', '처음 5km는 아끼며'] };

/** d: 오늘 판정, c: { item, list(지난 운동), day, zones, heartOff, settings } → { effort, hr, pace, talk, steps, tip } */
export function prescribe(d, c) {
  const k = d.kind; if (!d.min || k === 'rest' || d.level >= 4) return null;
  const [lo, hi, rpe, talk] = HOW[k] ?? HOW.easy, z = c.heartOff ? null : c.zones, m = d.min, trial = d.level === 3, wary = d.why.length > 0;
  const out = { effort: trial ? '2~3' : rpe, talk, hr: null, zone: lo === hi ? `${lo}구간` : `${lo}~${hi}구간`, pace: null, paceNote: '', steps: [], tip: '' };
  if (z && !/swim/.test(k)) out.hr = [z[lo - 1], hi === 5 ? null : z[hi] - 1]; // 수영 중 손목 심박은 쓰지 않는다
  if (k === 'easy') {
    const l = recent(c.list, c.day, ['easy'], 6), hr = median(l.map((a) => a.hr).filter(Boolean));
    if (l.length >= 3) {
      const p = median(l.map(pace)), fast = z && hr && hr >= z[2];
      out.pace = fast ? [r5(p + 15), r5(p + 40)] : [r5(p - 5), r5(p + 20)]; out.paceNote = fast ? `지난 쉬운 조깅은 심박이 ${Math.round(hr)}로 2구간을 넘었어요. 더 천천히 달려요` : '지난 쉬운 조깅에 맞춘 페이스';
    }
    out.steps = m >= 30 ? [[5, '걷다가 아주 천천히 달리기'], [m - 10, '쉬운 조깅'], [5, '걷기로 마무리']] : [[m, '아주 천천히 달리기, 힘들면 걷기']];
  } else if (k === 'long' || k === 'race') {
    const l = recent(c.list, c.day, ['long'], 3), km = d.level === 0 ? c.item?.km : null;
    if (k === 'long' && l.length) { const p = median(l.map(pace)); out.pace = [r5(p - 5), r5(p + 15)]; out.paceNote = '지난 장거리에 맞춘 페이스'; }
    if (km >= 8) out.steps = [['5km', '일부러 느리게'], [`${Math.round((km - 7) * 10) / 10}km`, '같은 힘으로'], ['2km', '힘이 남아도 더 빠르지 않게']]; else out.steps = [[m, '처음부터 끝까지 같은 힘으로']];
  } else if (k === 'fast') {
    const reps = Number(/(\d)번/.exec(d.name)?.[1] ?? 4), warm = reps > 4 ? 10 : 15, th = threshold(c.settings), each = th ? th.sec / 60 : 6, cool = Math.max(5, Math.round(m - warm - reps * each - (reps - 1) * 2));
    if (th) { const s = r5(th.sec) + (wary ? 5 : 0); out.pace = [s, s + 10]; out.paceNote = `${th.from}에서 구한 역치 페이스예요. 이보다 빠르게는 달리지 않아요`; } else out.paceNote = '최근 하프나 10km 기록을 넣으면 페이스가 나와요';
    out.steps = [[warm, '천천히 몸 풀기'], [`1km × ${reps}`, `빠르게${out.pace ? `, ${pt(out.pace[0])}~${pt(out.pace[1])}` : ''}. 사이마다 2분 걷기`], [cool, '천천히 마무리']]; out.tip = '마지막 한 번이 첫 번째보다 5% 넘게 느려지면 거기서 멈춰요.';
  } else if (k === 'swim') {
    const l = c.list.filter((a) => a.sport === 'swim' && a.day < c.day && a.km > 0 && diffDays(c.day, a.day) <= 56).slice(0, 4), p = l.length ? median(l.map((a) => a.min * 60 / (a.km * 10))) : null, arm = /발차기/.test(d.name);
    if (p) { out.pace = [r5(p - 3), r5(p + 5)]; out.per = '100m'; out.paceNote = '지난 수영에 맞춘 100m 페이스(쉰 시간 포함)'; }
    out.steps = arm ? [['200m', '천천히'], [m - 15, '다리 사이에 부표를 끼우고 팔로만'], [5, '천천히 마무리']] : [['200m', '천천히'], [m <= 35 ? '100m × 6' : '100m × 10', '조금 빠르게, 사이 20초 쉼'], ['남은 시간', '편한 영법으로']]; if (arm) out.tip = '벽을 찰 때도 아프면 바로 멈춰요.';
  } else if (k === 'longswim') out.steps = [['400m', '천천히'], ['끝까지', '쉬지 않고 같은 속도로, 20분마다 한 번 먹거나 마시기']];
  else if (k === 'bike') out.steps = [[10, '가볍게 돌리기'], [m - 15, '이야기할 수 있는 힘으로'], [5, '천천히 마무리']];
  else if (k === 'bikejog') { const it = c.item?.bike && d.min === c.item.min ? [c.item.bike, c.item.jog] : [Math.round(m / 2), m - Math.round(m / 2)]; out.steps = [[it[0], '자전거, 가볍게'], [it[1], '쉬운 조깅. 다른 때 따로 해도 돼요']]; }
  else if (k === 'brick') { const jog = c.item?.jog && d.min === c.item.min ? c.item.jog : 15; out.steps = [[m - jog, '자전거, 이야기할 수 있는 힘으로'], [jog, '내려서 바로 달리기. 첫 5분은 천천히']]; }
  if (trial) { out.steps = [[10, '아주 천천히. 평소의 60~70% 힘'], [10, '더 나빠지면 멈추고, 괜찮으면 이대로']]; out.pace = null; out.paceNote = ''; if (z) out.hr = [z[0], z[1] - 1]; out.zone = '1구간'; }
  if (d.level === 1) { out.pace &&= out.pace.map((x) => x + (out.per ? 5 : 10)); out.tip = '몸이 무거운 날이라 평소보다 느려도 돼요.'; }
  return out;
}
export const paceRange = (p) => (p?.pace ? `${pt(p.pace[0])}~${pt(p.pace[1])} /${p.per ?? 'km'}` : null);
export const hrRange = (p) => (p?.hr ? `${p.hr[0]}~${p.hr[1] ?? ''}` : null);
export const stepText = ([a]) => (typeof a === 'number' ? `${a}분` : a);

/** 쉬는 날·쉬어야 하는 날에 대신 할 것 */
export function restDay(d, { symptoms = [], strength = false, zones = null, heartOff = false } = {}) {
  if (d.level === 5) return [];
  const leg = symptoms.includes('leg'), arm = symptoms.includes('arm');
  if (d.level === 4) return [['운동 대신 쉬기', d.doctor ? '진료 전까지 운동은 하지 않아요' : '좋아질 때까지 하루씩 다시 봐요'], ['물 자주 마시기', '식사는 줄이지 않아요'], ['평소보다 일찍 자기', '잠이 가장 큰 회복이에요']];
  const out = []; if (!leg) out.push(['산책 20~30분', `이야기하며 걸을 만큼만${zones && !heartOff ? `, 심박 ${zones[1]} 아래` : ''}`]);
  out.push(['가볍게 늘리기 10분', `${leg ? '아픈 다리는 빼고' : arm ? '아픈 팔은 빼고' : '종아리, 허벅지 앞뒤, 엉덩이'} 한 곳에 30초씩, 아프지 않게`]);
  if (strength) out.push(['근력 20분', '아래 순서대로. 오늘 못 하면 건너뛰어도 돼요']); return out;
}
/** 집에서 하는 근력 20분. 부상 부위에 부담이 큰 것은 뺀다 (설계값) */
const MOVES = [['스쿼트', '10번 3세트', ['knee', 'back', 'thigh']], ['의자에 한 발씩 오르기', '한쪽 8번 3세트', ['knee', 'foot', 'calf']], ['까치발 들기', '15번 3세트', ['calf', 'foot']], ['엉덩이 들기(브리지)', '12번 3세트', ['back']], ['팔꿈치 플랭크', '30초 3번', ['shoulder', 'back']], ['옆으로 누워 다리 들기', '한쪽 12번 2세트', []], ['벽 짚고 팔굽혀펴기', '10번 3세트', ['shoulder']]];
export const strengthMoves = (injuries = []) => MOVES.filter((m) => !m[2].some((x) => injuries.includes(x))).slice(0, 5).map(([n, t]) => [n, t]);

/** 까닭 한 줄: 어떤 기록 때문에 이렇게 정했나 */
export function because(M, { load, hasMorning }) {
  const n = M.sig, t = [], d = M.dec, h = (m) => `${Math.floor(Math.round(m) / 60)}시간${Math.round(m) % 60 ? ` ${Math.round(m) % 60}분` : ''}`, bad = [], ok = [];
  if (M.night?.sleepMin != null) (n.sleepBad ? bad : ok).push(`잠 ${h(M.night.sleepMin)}`); else if (M.night?.sleepScore != null) (n.sleepBad ? bad : ok).push(`수면 점수 ${M.night.sleepScore}`);
  if (!M.fx.heartOff) {
    if (n.hrv.bad != null) (n.hrv.bad ? bad : ok).push(`HRV ${Math.round(n.hrv.avg)}(평소 ${Math.round(n.hrv.low)}~${Math.round(n.hrv.high)})`);
    if (n.rhr.bad === true || (n.rhr.bad != null && n.hrv.bad == null)) (n.rhr.bad ? bad : ok).push(`안정시 심박 ${n.rhr.now}(평소 ${Math.round(n.rhr.base)})`);
  }
  if (load?.ratio != null) (load.high ? bad : ok).push(`지난 7일 운동 ${h(load.week)}(그 앞 4주 평균의 ${load.ratio.toFixed(1)}배)`);
  const feel = d.why.filter((x) => /무거움/.test(x));
  if (d.level === 5) return ''; if (d.level >= 2) return '오늘 누른 증상 때문에 이렇게 정했어요.';
  if (feel.length || bad.length) t.push(`${[...feel, ...bad].join(', ')}${d.changed ? ' 때문에 바꿨어요.' : '. 이것 하나로는 줄이지 않아요.'}`);
  else if (ok.length) t.push(`${ok.join(', ')}. 걸리는 것이 없어 계획대로예요.`); else t.push('Garmin 밤 기록이 없어서 주간 계획대로 정했어요.');
  if (!hasMorning) t.push('아침 체크를 하면 느낌까지 넣어 다시 정해요.');
  return t.join(' ');
}

/** 대회까지의 길: 지금 거리에서 규칙대로 늘려 가면 주마다 장거리가 얼마인지 (못 지킨 주가 없을 때의 그림) */
export function roadmap({ settings: st, injuries, plan, longest30, pace: p, day }) {
  const race = (st.races ?? []).filter((r) => r.date >= day && ['marathon', 'half', 'tri'].includes(r.kind)).sort((a, b) => a.date.localeCompare(b.date)), end = (race.filter((r) => r.kind === 'marathon').pop() ?? race.at(-1))?.date; if (!end || diffDays(end, day) > 420) return null;
  const out = [], first = weekStart(day), km = [longest30 || st.recentLong || 5]; let cycle = plan?.cycle ?? 0, last = km[0];
  for (let i = 0, w = first; w <= end; i++, w = addDays(w, 7)) {
    const x = i === 0 && plan ? plan : makeWeek({ week: w, days: st.days, hours: st.hours, longDay: st.longDay ?? 6, longest30: Math.max(...km.slice(-4)), lastLong: last, cycle, injuries, races: st.races, goals: st.goals, pace: p, tri16: i % 2 === 1 });
    const l = x.items.find((y) => y.kind === 'long'), r = race.find((y) => y.date >= w && y.date <= addDays(w, 6));
    if (l) { km.push(l.km); last = l.km; } else if (r?.kind === 'half') km.push(21);
    out.push({ week: w, lift: x.lift, km: l?.km ?? null, cut: cycle === 3, race: r ?? null }); cycle = (cycle + 1) % 4;
  }
  return out;
}

/** 체중 목표 (기획서 규칙 4). 잠기는 까닭이 하나라도 있으면 덜지 않는다 */
export function weightPlan({ st, kg, waist, foodOff, lowFuel, trend, roadKm, day }) {
  const goal = st.weightGoal ?? 'keep', to = st.weightTo ?? null, bmi = kg && st.height ? kg / (st.height / 100) ** 2 : null, locks = [], race = (k, n) => (st.races ?? []).some((r) => r.kind === k && r.date >= day && diffDays(r.date, day) <= n);
  if (goal !== 'lose') return { goal, on: false, locks, to, bmi };
  if (foodOff) locks.push('건강 카드에 따라 체중 줄이기는 의사나 영양사와 정해요.');
  if (lowFuel) locks.push('덜 먹는 신호가 2개 이상이라 지금은 채우는 게 먼저예요.');
  if (bmi != null && bmi < 23 && !(waist && waist / st.height >= 0.5)) locks.push('지금 체중에서는 줄이기를 열지 않아요(체질량지수 23 미만).');
  if (race('tri', 42)) locks.push('철인 6주 전부터는 줄이지 않아요.');
  if (roadKm >= 27 || race('marathon', 56)) locks.push('마라톤 앞 긴 장거리 시기라 줄이지 않아요.');
  if (trend?.ready && kg && trend.perWeek < -0.005 * kg) locks.push('한 주에 체중의 0.5%보다 빠르게 줄고 있어서 덜기를 멈췄어요.');
  if (to != null && kg != null && kg <= to) locks.push('목표 체중에 닿았어요. 이제 지켜요.');
  return { goal, on: !locks.length, locks, to, bmi, left: to != null && kg != null ? Math.max(0, kg - to) : null, weeks: to != null && kg > to ? Math.ceil((kg - to) / 0.2) : null, limit: kg ? kg * 0.005 : null };
}
