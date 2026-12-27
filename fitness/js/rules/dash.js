// 대시보드: 받아 둔 Garmin 기록(raw)을 하루 값으로 펴고, 카드와 자세한 화면이 쓸 목록을 만든다. 저장소·화면을 모르는 순수 계산
// 칸 이름은 Garmin 공식 개인 API 규격. 규격에 없는 Garmin 점수(훈련 준비도 등)는 비슷하게 만들지 않는다. src: g = Garmin이 준 값, c = 앱이 계산
import { addDays, diffDays, mean, range, weekStart } from './dates.js';
const n = (v) => { const x = typeof v === 'object' && v ? v.value ?? v.parsedValue : v; return typeof x === 'number' && Number.isFinite(x) ? x : null; }, pos = (v) => { const x = n(v); return x != null && x > 0 ? x : null; }, min = (s) => (n(s) == null ? null : n(s) / 60), ms = (v) => (n(v) == null ? null : n(v) / 60000);
const add = (...v) => (v.every((x) => x == null) ? null : v.reduce((a, x) => a + (x ?? 0), 0)), kg = (g) => (pos(g) == null ? null : g / 1000);

/** 종류마다 줄 하나 → 하루 값 */
const FLAT = {
  summary: (x) => { const s = x.stress ?? {}, b = x.bodyBattery ?? {}, m = x.movement ?? {}, c = x.calories ?? {}, i = x.intensityMinutes ?? {}, h = x.heartRate ?? {}, r = x.respiration ?? {}, o = x.pulseOx ?? {}, w = x.hydration ?? {}, st = m.steps, fl = m.floorsAscended;
    return { rhr: pos(h.restingValue), hrMin: pos(h.minValue), hrMax: pos(h.maxValue), steps: pos(st), stepGoal: pos(st?.goal), dist: pos(st?.distanceInMeters) && st.distanceInMeters / 1000, floors: n(fl), floorGoal: pos(fl?.goal), floorsDown: n(m.floorsDescended), kcal: pos(c.burnedTotal), kcalActive: n(c.burnedActive), kcalRest: pos(c.burnedResting), eaten: pos(c.consumedValue),
      moderate: n(i.moderate), vigorous: n(i.vigorous), im: i.moderate == null && i.vigorous == null ? null : (n(i.moderate) ?? 0) + 2 * (n(i.vigorous) ?? 0), imGoal: pos(i.goal), stress: s.avgLevel > 0 ? s.avgLevel : null, stressMax: s.maxLevel > 0 ? s.maxLevel : null, stRest: ms(s.restDurationInMillis), stLow: ms(s.lowStressDurationInMillis), stMid: ms(s.mediumStressDurationInMillis), stHigh: ms(s.highStressDurationInMillis),
      bbMax: pos(b.maxValue), bbMin: pos(b.minValue), bbUp: n(b.chargedValue), bbDown: n(b.drainedValue), bbNow: pos(b.latestValue) ?? pos(b.endOfDayValue), resp: pos(r.avgValue), respMin: pos(r.minValue), respMax: pos(r.maxValue), spo2: pos(o.avgValue), spo2Min: pos(o.minValue), waterGoal: pos(w.goalInMl) ?? pos(w.goalInFractionalMl), water: pos(w.consumedInFractionalMl) }; },
  sleep: (x) => { const sc = x.sleepScores ?? {}, need = x.sleepNeed ?? {}; return { sleep: min(pos(x.sleepTimeSeconds)), nap: min(pos(x.napTimeSeconds)), deep: min(x.deepSleepSeconds), light: min(x.lightSleepSeconds), rem: min(x.remSleepSeconds), awake: min(x.awakeSleepSeconds), sleepScore: pos(sc.overall), sleepNeed: pos(typeof need === 'object' ? need.actual ?? need.baseline : need), sleepResp: pos(x.averageRespirationValue), sleepSpo2: pos(x.averageSpO2Value), sleepSpo2Min: pos(x.lowestSpO2Value), sleepHr: pos(x.avgHeartRate), sleepStress: pos(x.avgSleepStress), wakes: n(x.awakeCount), bedFrom: n(need?.recommendedBedtimeStartMins), bedTo: n(need?.recommendedBedtimeEndMins), alignFrom: n(x.sleepAlignment?.optimalSleepWindowStartMins), alignTo: n(x.sleepAlignment?.optimalSleepWindowEndMins), align: n(x.sleepAlignment?.lastSleepMidpointMins) == null || n(x.sleepAlignment?.optimalSleepWindowMidpointMins) == null ? null : x.sleepAlignment.lastSleepMidpointMins - x.sleepAlignment.optimalSleepWindowMidpointMins }; },
  hrv: (x) => ({ hrvNight: pos(x.lastNightAvg), hrvWeek: pos(x.weeklyAvg), hrvLow: pos(x.baseline?.balancedLow), hrvHigh: pos(x.baseline?.balancedUpper), hrvStatus: typeof x.status === 'string' ? x.status : null, hrvPeak: pos(x.lastNight5MinHigh) }),
  vo2: (x) => ({ vo2: pos(x.generic?.vo2MaxPreciseValue) ?? pos(x.generic?.vo2MaxValue), vo2bike: pos(x.cycling?.vo2MaxPreciseValue) ?? pos(x.cycling?.vo2MaxValue), vo2row: pos(x.rowing?.vo2MaxPreciseValue) ?? pos(x.rowing?.vo2MaxValue) }),
  weight: (x) => ({ weight: kg(x.weight), fat: pos(x.bodyFat), muscle: kg(x.muscleMass), bodyWater: pos(x.bodyWater), bone: kg(x.boneMass), bmi: pos(x.bmi), visceral: pos(x.visceralFat), metAge: pos(x.metabolicAge) }),
  hydration: (x) => ({ water: pos(x.valueInML), waterGoal: pos(x.goalInML) }),
  fitage: (x) => ({ fitAge: pos(x.fitnessAge), realAge: pos(x.chronologicalAge), bestAge: pos(x.achievableFitnessAge) }),
  dayfull: (x) => ({ sit: min(pos(x.sedentarySeconds)), move: min(pos(x.activeSeconds)), moveHard: min(pos(x.highlyActiveSeconds)), sleeping: min(pos(x.sleepingSeconds)), rhr7: pos(x.lastSevenDaysAvgRestingHeartRate) }),
  food: (x) => { const c = x.dailyNutritionContent ?? {}, g = x.dailyNutritionGoals ?? {}; return { foodKcal: pos(c.calories), foodCarb: pos(c.carbs), foodProtein: pos(c.protein), foodFat: pos(c.fat), foodGoal: pos(g.adjustedCalories) ?? pos(g.calories) }; },
};
/** raw: { 종류: { '2027-01': [줄…] } } → { 날짜: { 칸: 값 } }. 하루에 여러 번 온 것은 뒤의 것이 이기고, 빈 칸은 덮지 않는다 */
export function flatten(raw) {
  const out = {};
  for (const [k, f] of Object.entries(FLAT)) for (const l of Object.values(raw[k] ?? {})) for (const x of [...l].sort((a, b) => ((a.timestampGMT ?? 0) - (b.timestampGMT ?? 0)) || (a.day < b.day ? -1 : 1))) { const o = (out[x.day] ??= {}), v = f(x); for (const c in v) if (v[c] != null) o[c] = v[c]; }
  return out;
}
const sportOf = (t) => { t = String(t ?? ''); return /multi|triathlon|duathlon/.test(t) ? 'tri' : /run/.test(t) ? 'run' : /swim/.test(t) ? 'swim' : /cycl|bik|ride/.test(t) ? 'bike' : /strength/.test(t) ? 'strength' : /walk|hik/.test(t) ? 'walk' : 'other'; };
const zones = (x, k) => { const z = [1, 2, 3, 4, 5].map((i) => n(x[`${k}_${i}`])); return z.some((v) => v > 0) ? z.map((v) => (v ?? 0) / 60) : null; };
/** 활동 하나의 자세한 값 */
export const actOf = (x) => ({
  id: String(x.ref ?? x.activityId), day: x.day, start: String(x.startTimeLocal ?? ''), sport: sportOf(x.activityType?.typeKey), type: x.activityType?.typeKey ?? null, km: pos(x.distance) && x.distance / 1000, min: min(pos(x.duration)), hr: pos(x.averageHR), hrMax: pos(x.maxHR), kcal: pos(x.calories), climb: pos(x.elevationGain),
  load: pos(x.activityTrainingLoad), aero: pos(x.aerobicTrainingEffect), anaero: pos(x.anaerobicTrainingEffect), label: x.trainingEffectLabel ?? null, z: zones(x, 'hrTimeInZone'), pz: zones(x, 'powerTimeInZone'), cadence: pos(x.averageRunningCadenceInStepsPerMinute), stride: pos(x.avgStrideLength), ground: pos(x.avgGroundContactTime), bounce: pos(x.avgVerticalOscillation), ratio: pos(x.avgVerticalRatio),
  power: pos(x.avgPower), np: pos(x.normPower), bikeCad: pos(x.averageBikingCadenceInRevPerMinute), swolf: pos(x.averageSwolf), strokes: pos(x.avgStrokes), strokeDist: pos(x.avgStrokeDistance), lthr: pos(x.lactateThresholdBpm), ftp: pos(x.maxFtp), sets: pos(x.activeSets) ?? pos(x.totalSets), reps: pos(x.totalReps), sweat: pos(x.waterEstimated), stamina: null, bb: n(x.differenceBodyBattery), resp: pos(x.avgRespirationRate), temp: n(x.maxTemperature), gap: pos(x.avgGradeAdjustedSpeed), steps: pos(x.steps),
  best: Object.fromEntries(RECORDS.map(([k]) => [k, pos(x[`fastestSplit_${k}`])]).filter(([, v]) => v)), watts: Object.fromEntries(WATTS.map(([k]) => [k, pos(x[`maxAvgPower_${k}`])]).filter(([, v]) => v)),
});
export const RECORDS = [['1000', '1km', 'run'], ['1609', '1마일', 'run'], ['5000', '5km', 'run'], ['10000', '10km', 'run'], ['21098', '하프', 'run'], ['42195', '마라톤', 'run'], ['100', '100m', 'swim'], ['400', '400m', 'swim'], ['750', '750m', 'swim'], ['1500', '1,500m', 'swim'], ['40000', '40km', 'bike']];
export const WATTS = [['5', '5초'], ['60', '1분'], ['300', '5분'], ['1200', '20분'], ['3600', '1시간']];
export function activities(raw) { const m = new Map(); for (const l of Object.values(raw.activities ?? {})) for (const x of l) m.set(String(x.ref ?? x.activityId), actOf(x)); return [...m.values()].sort((a, b) => (a.day + a.start < b.day + b.start ? 1 : -1)); }

/** 활동 효과 이름 → 세 갈래. Garmin의 "부하 초점" 점수가 아니라 활동마다 받은 이름과 부하를 더한 것 */
export const EFFECT = [['low', '가벼운 유산소', /RECOVERY|AEROBIC_BASE/], ['high', '센 유산소', /TEMPO|LACTATE_THRESHOLD|VO2MAX/], ['ana', '무산소', /ANAEROBIC_CAPACITY|SPEED/]];
export const effectOf = (label) => EFFECT.find((e) => e[2].test(String(label ?? '')))?.[0] ?? null;

/** 하루마다의 활동 합계를 하루 값에 얹는다 */
export function withActs(days, acts) {
  const out = { ...days }; for (const a of acts) { const o = (out[a.day] = { ...out[a.day] }); o.actMin = (o.actMin ?? 0) + (a.min ?? 0); if (a.load) o.load = (o.load ?? 0) + a.load; if (a.sport === 'run' && a.km) o.runKm = (o.runKm ?? 0) + a.km; if (a.sport === 'bike' && a.km) o.bikeKm = (o.bikeKm ?? 0) + a.km; if (a.sport === 'swim' && a.km) o.swimM = (o.swimM ?? 0) + a.km * 1000; }
  return out;
}

// ── 카드 목록. key: 큰 숫자가 되는 칸, sum: 이번 주 합으로 보임, kinds: 읽을 종류, goal: 목표 칸, chart: line·bar, low: 낮을수록 좋음이라는 뜻이 아니라 축을 뒤집지 않음
const f0 = (v) => Math.round(v).toLocaleString('en'), f1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, ''), hm = (v) => { const m = Math.round(v), a = Math.floor(m / 60), b = m % 60; return a ? (b ? `${a}시간 ${b}분` : `${a}시간`) : `${b}분`; };
const at = (v) => { const m = ((Math.round(v) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const C = (id, group, name, key, o) => ({ id, group, name, key, src: 'g', unit: '', chart: 'line', back: 7, fmt: f0, kinds: ['summary'], ...o });
export const GROUPS = [['body', '몸 상태'], ['sleep', '잠'], ['move', '움직임'], ['train', '운동'], ['perf', '능력과 훈련']];
export const CARDS = [
  C('hr', 'body', '심박', 'rhr', { unit: '회', sub: (d) => (d.hrMin && d.hrMax ? `하루 ${d.hrMin}~${d.hrMax}` : ''), label: '안정시', curve: 'hr', what: '하루 동안 가장 낮고 높았던 심박과 안정시 심박이에요.', use: '안정시 심박이 이틀 이어 평소보다 5회 넘게 높으면 오늘 운동을 정할 때 봐요.' }),
  C('battery', 'body', '바디 배터리', 'bbMax', { label: '높을 때', sub: (d) => (d.bbMin ? `낮을 때 ${d.bbMin}` : ''), curve: 'battery', what: 'Garmin이 심박 변이, 스트레스, 잠, 활동으로 어림한 남은 힘이에요.', use: '참고만 해요. 잠과 HRV로 만든 값이라 운동을 정할 때 두 번 세지 않아요.', rows: [['bbUp', '채운 양'], ['bbDown', '쓴 양']] }),
  C('stress', 'body', '스트레스', 'stress', { label: '하루 평균', sub: (d) => (d.stressMax ? `높을 때 ${d.stressMax}` : ''), parts: [['stRest', '쉼'], ['stLow', '낮음'], ['stMid', '중간'], ['stHigh', '높음']], what: '심박 변이로 어림한 0~100 값이에요. 마음의 스트레스만 뜻하지 않아요.', use: '참고만 해요.' }),
  C('hrv', 'body', 'HRV 상태', 'hrvWeek', { kinds: ['hrv'], label: '7일 평균', unit: 'ms', sub: (d) => HRV[d.hrvStatus] ?? '', band: ['hrvLow', 'hrvHigh'], rows: [['hrvNight', '어젯밤 평균', 'ms'], ['hrvPeak', '어젯밤 5분 최고', 'ms']], what: '밤사이 심장 박동 간격이 흔들린 정도예요. 상태와 평소 범위는 Garmin이 준 값이에요.', use: '앱은 따로 구한 평소 범위로 오늘 운동을 정해요(건강 → 몸 흐름).' }),
  C('resp', 'body', '호흡', 'resp', { label: '하루 평균', unit: '회/분', fmt: f0, sub: (d) => (d.respMin && d.respMax ? `${f0(d.respMin)}~${f0(d.respMax)}` : ''), rows: [['sleepResp', '잘 때 평균', '회/분']], kinds: ['summary', 'sleep'], what: '1분에 숨 쉰 횟수예요.', use: '참고만 해요.' }),
  C('spo2', 'body', '산소포화도', 'spo2', { label: '하루 평균', unit: '%', kinds: ['summary', 'sleep'], sub: (d) => (d.spo2Min ? `낮을 때 ${f0(d.spo2Min)}%` : ''), rows: [['sleepSpo2', '잘 때 평균', '%']], what: '손목에서 어림한 값이라 병원 검사와 다를 수 있어요.', use: '참고만 해요. 숨이 차거나 불편하면 숫자와 상관없이 진료를 받으세요.' }),
  C('weight', 'body', '체중', 'weight', { back: 45, kinds: ['weight'], unit: 'kg', fmt: f1, sub: (d) => (d.bmi ? `체질량지수 ${f1(d.bmi)}` : ''), what: 'Garmin에 적거나 체중계로 잰 값이에요.', use: '4주가 모이면 많이 먹나 적게 먹나를 봐요.' }),
  C('bodyfat', 'body', '몸 구성', 'fat', { back: 45, kinds: ['weight'], label: '체지방', unit: '%', fmt: f1, rows: [['muscle', '근육량', 'kg'], ['bodyWater', '수분', '%'], ['bone', '뼈', 'kg'], ['visceral', '내장지방 등급', ''], ['metAge', '대사 나이', '살']], what: '체중계가 전기로 어림한 값이에요. 물을 마신 것만으로도 바뀌어요.', use: '참고만 해요. 오차가 커서 흐름만 봐요.' }),
  C('fitage', 'body', '체력 나이', 'fitAge', { back: 45, kinds: ['fitage'], unit: '살', fmt: f0, sub: (d) => (d.realAge ? `실제 ${f0(d.realAge)}살` : ''), rows: [['bestAge', '닿을 수 있는 나이', '살']], what: 'Garmin이 심박, 활동, 몸 구성으로 어림한 나이예요.', use: '참고만 해요.' }),
  C('water', 'body', '마신 물', 'water', { kinds: ['summary', 'hydration'], unit: 'ml', chart: 'bar', goal: 'waterGoal', what: 'Garmin에 적은 물의 양이에요. 적지 않으면 비어 있어요.', use: '참고만 해요. 목마른 만큼 마셔요.' }),
  C('snap', 'body', '건강 스냅샷', null, { kinds: ['wellness'], list: 'snap', what: '시계에서 2분 동안 가만히 잰 심박, HRV, 스트레스, 호흡이에요.', use: '참고만 해요.' }),
  C('sleep', 'sleep', '수면 점수', 'sleepScore', { kinds: ['sleep'], unit: '점', sub: (d) => (d.sleep ? hm(d.sleep) : ''), rows: [['sleep', '잔 시간', hm], ['nap', '낮잠', hm], ['sleepHr', '잘 때 심박', '회'], ['sleepStress', '잘 때 스트레스', ''], ['wakes', '깬 횟수', '번']], what: '잔 시간과 질을 Garmin이 100점으로 매긴 값이에요.', use: '60점 아래거나 6시간 아래로 자면 오늘 운동을 정할 때 봐요.' }),
  C('stages', 'sleep', '잔 시간과 단계', 'sleep', { kinds: ['sleep'], fmt: hm, parts: [['deep', '깊은 잠'], ['rem', '렘수면'], ['light', '얕은 잠'], ['awake', '깸']], stack: true, sub: (d) => (d.deep != null ? `깊은 잠 ${hm(d.deep)}` : ''), what: '손목 시계의 단계 구분은 병원 검사와 자주 달라요. 잔 시간을 먼저 보세요.', use: '잔 시간만 써요. 단계는 참고예요.' }),
  C('need', 'sleep', '필요한 잠', 'sleepNeed', { kinds: ['sleep'], fmt: hm, sub: (d) => (d.sleep ? `어젯밤 ${hm(d.sleep)}` : ''), rows: [['bedFrom', '권하는 잠드는 시각, 부터', at], ['bedTo', '까지', at]], what: 'Garmin이 최근 잠과 활동으로 어림한 오늘 밤 필요한 잠이에요.', use: '참고만 해요.' }),
  C('align', 'sleep', '잠 시간대', 'align', { kinds: ['sleep'], fmt: (v) => (Math.abs(v) < 1 ? '맞음' : `${hm(Math.abs(v))} ${v > 0 ? '늦음' : '이름'}`), rows: [['alignFrom', '알맞은 시간대, 부터', at], ['alignTo', '까지', at]], what: '몸 시계에 맞는 잠 시간대와 어젯밤 잠의 한가운데가 얼마나 어긋났는지예요. 시간대는 Garmin이 준 값이에요.', use: '참고만 해요. 앱은 잠든 시각이 흔들리는 폭을 봐요.' }),
  C('steps', 'move', '걸음', 'steps', { chart: 'bar', goal: 'stepGoal', sub: (d) => (d.dist ? `${f1(d.dist)}km` : ''), what: '하루 걸음 수예요. 목표는 Garmin에 설정된 값이에요.', use: '참고만 해요.' }),
  C('floors', 'move', '오른 층', 'floors', { unit: '층', chart: 'bar', goal: 'floorGoal', rows: [['floorsDown', '내려간 층', '층']], what: '시계가 기압으로 센 층수예요.', use: '참고만 해요.' }),
  C('im', 'move', '강도 시간', 'im', { unit: '분', chart: 'bar', sum: true, goalWeek: 'imGoal', rows: [['moderate', '중간 강도', '분'], ['vigorous', '높은 강도', '분']], label: '이번 주', what: '숨이 조금 차는 움직임의 시간이에요. 높은 강도는 두 배로 세요.', use: '참고만 해요.' }),
  C('kcal', 'move', '쓴 칼로리', 'kcal', { unit: 'kcal', chart: 'bar', sub: (d) => (d.kcalActive != null ? `활동 ${f0(d.kcalActive)}` : ''), rows: [['kcalRest', '가만히 있을 때', 'kcal'], ['kcalActive', '활동', 'kcal']], food: true, what: '하루 소모량의 어림이에요. 오차가 커요.', use: '먹을 양을 정하는 데 쓰지 않아요. 먹을 양은 운동 시간과 강도로 정해요.' }),
  C('sit', 'move', '앉아 있는 시간', 'sit', { kinds: ['dayfull'], fmt: hm, chart: 'bar', rows: [['move', '움직인 시간', hm], ['moveHard', '많이 움직인 시간', hm]], what: '깨어 있는데 거의 움직이지 않은 시간이에요.', use: '참고만 해요.' }),
  C('eaten', 'move', 'Garmin에 적은 음식', 'foodKcal', { kinds: ['food'], unit: 'kcal', chart: 'bar', goal: 'foodGoal', food: true, rows: [['foodCarb', '탄수화물', 'g'], ['foodProtein', '단백질', 'g'], ['foodFat', '지방', 'g']], what: 'Garmin의 음식 기록을 쓸 때만 들어와요.', use: '참고만 해요.' }),
  C('last', 'train', '마지막 운동', null, { kinds: ['activities'], list: 'last', what: '가장 최근에 들어온 활동이에요.', use: '운동 뒤 기록과 다음 계획에 써요.' }),
  C('acts', 'train', '운동 시간', 'actMin', { kinds: ['activities'], src: 'c', fmt: hm, chart: 'bar', sum: true, label: '이번 주', what: '들어온 활동의 시간을 더한 값이에요.', use: '지난 7일이 그 앞 4주 평균의 1.5배를 넘으면 센 운동을 쉬운 운동으로 바꿔요.' }),
  C('run', 'train', '달린 거리', 'runKm', { kinds: ['activities'], src: 'c', unit: 'km', fmt: f1, chart: 'bar', sum: true, label: '이번 주', what: '들어온 달리기의 거리를 더한 값이에요.', use: '주간 계획과 견줘요.' }),
  C('bike', 'train', '자전거 거리', 'bikeKm', { kinds: ['activities'], src: 'c', unit: 'km', fmt: f1, chart: 'bar', sum: true, label: '이번 주', what: '들어온 자전거의 거리를 더한 값이에요.', use: '참고만 해요.' }),
  C('swim', 'train', '수영 거리', 'swimM', { kinds: ['activities'], src: 'c', unit: 'm', chart: 'bar', sum: true, label: '이번 주', what: '시계가 센 길이를 더한 값이에요. 길이를 잘못 셀 수 있어요.', use: '주간 계획과 견줘요.' }),
  C('zones', 'train', '심박 구간 시간', null, { kinds: ['activities'], src: 'c', list: 'zones', what: '활동마다 Garmin이 준 구간별 시간을 더한 값이에요.', use: '쉬운 날을 정말 쉽게 했는지 봐요.' }),
  C('vo2', 'perf', 'VO2max, 달리기', 'vo2', { back: 45, kinds: ['vo2'], fmt: f1, what: '몸이 산소를 쓰는 힘의 어림이에요. 값보다 오르내림을 봐요.', use: '목표 탭의 참고선과 견줘요.' }),
  C('vo2bike', 'perf', 'VO2max, 자전거', 'vo2bike', { back: 45, kinds: ['vo2'], fmt: f1, what: '파워미터가 있을 때만 들어와요.', use: '참고만 해요.' }),
  C('load', 'perf', '활동 부하 합', 'load', { kinds: ['activities'], src: 'c', chart: 'bar', sum: true, label: '이번 주', what: '활동마다 Garmin이 준 부하를 앱이 더한 값이에요. Garmin 앱의 "급성 부하"와는 계산이 달라요.', use: '참고만 해요. 판정에는 운동 시간을 써요.' }),
  C('focus', 'perf', '부하 나눠 보기', null, { kinds: ['activities'], src: 'c', list: 'focus', what: '활동마다 받은 훈련 효과 이름으로 부하를 셋으로 나눠 더했어요. Garmin 앱의 "훈련 부하 초점"과는 다른 값이에요.', use: '참고만 해요.' }),
  C('effect', 'perf', '훈련 효과', null, { kinds: ['activities'], list: 'effect', what: '활동 하나가 유산소·무산소 능력에 준 자극을 Garmin이 0~5로 매긴 값이에요.', use: '참고만 해요.' }),
  C('form', 'perf', '달리기 자세', null, { kinds: ['activities'], list: 'form', what: '발걸음 수, 보폭, 땅에 닿는 시간, 위아래 흔들림이에요. 시계나 센서에 따라 비어 있을 수 있어요.', use: '참고만 해요.' }),
  C('records', 'perf', '가장 빠른 구간', null, { kinds: ['activities'], src: 'c', list: 'records', what: '받아 둔 활동의 가장 빠른 구간에서 앱이 고른 값이에요. Garmin 앱의 "개인 기록"과 다를 수 있어요.', use: '참고만 해요.' }),
  C('power', 'perf', '파워', null, { kinds: ['activities'], src: 'c', list: 'power', what: '활동마다의 최고 파워에서 가장 큰 값을 골랐어요. 파워가 있는 활동만 세요.', use: '참고만 해요.' }),
  C('lactate', 'perf', '젖산역치 심박', null, { kinds: ['activities'], list: 'lactate', what: '활동에서 Garmin이 찾아낸 값이에요. 드물게 들어와요.', use: '빠른 달리기의 심박을 견줄 때 봐요.' }),
  C('swolf', 'perf', '수영 효율', null, { kinds: ['activities'], list: 'swolf', what: 'SWOLF는 한 길이의 시간(초)과 스트로크 수를 더한 값이라 낮을수록 효율이 좋아요.', use: '참고만 해요.' }),
];
export const HRV = { BALANCED: '균형', UNBALANCED: '균형 벗어남', LOW: '낮음', POOR: '나쁨', NONE: '모으는 중' };
/** 규격에 없어 못 보여 주는 Garmin 항목 (docs/coach-dashboard/dashboard.md의 표와 같다) */
export const MISSING = ['훈련 준비도', '훈련 상태', '급성 부하와 부하 비율', '훈련 부하 초점', '회복 시간', '예상 기록(레이스 예측)', '지구력 점수', '언덕 점수', '달리기 경제성', '달리기 내성', '사이클링 능력', '더위·고도 적응', '시차 도우미', '배지·챌린지·장비'];
export const card = (id) => CARDS.find((c) => c.id === id);
/** 볼 카드와 순서: 고른 적이 없으면 모두. 새로 생긴 카드는 감추지 않고 맨 뒤에 */
export function chosen(saved) { const all = [...HOME_DEFAULT, ...CARDS.map((c) => c.id).filter((x) => !HOME_DEFAULT.includes(x))], on = (saved?.on ?? all).filter((x) => all.includes(x)), off = (saved?.off ?? []).filter((x) => all.includes(x)); return { on: [...on, ...all.filter((x) => !on.includes(x) && !off.includes(x))], off }; }
export const HOME_DEFAULT = ['sleep', 'hrv', 'battery', 'hr', 'stress', 'steps'];

/** 카드 하나의 오늘 값: 오늘 것이 아직 없으면 7일 안의 가장 최근 값 */
export function latest(days, key, day, back = 7) { for (let i = 0; i <= back; i++) { const d = addDays(day, -i); if (days[d]?.[key] != null) return { day: d, v: days[d][key], all: days[d] }; } return null; }
export const weekSum = (days, key, monday, until) => { const v = range(monday, 7).filter((d) => d <= until).map((d) => days[d]?.[key]).filter((x) => x != null); return v.length ? v.reduce((a, x) => a + x, 0) : null; };
/** 기간 그래프의 점. 반년이 넘으면 한 주 평균(합으로 보는 값은 한 주 합) */
export function series(days, c, day, span) {
  const from = addDays(day, -span + 1); if (span <= 31) return range(from, span).map((d) => ({ d, v: days[d]?.[c.key] ?? null }));
  const out = []; for (let w = weekStart(from); w <= day; w = addDays(w, 7)) { const v = range(w, 7).filter((d) => d >= from && d <= day).map((d) => days[d]?.[c.key]).filter((x) => x != null); out.push({ d: w, v: v.length ? (c.sum ? v.reduce((a, x) => a + x, 0) : mean(v)) : null }); } return out;
}
export function stats(days, c, day, span) {
  const get = (a, b) => range(a, diffDays(b, a) + 1).map((d) => [d, days[d]?.[c.key]]).filter(([, v]) => v != null), now = get(addDays(day, -span + 1), day), was = get(addDays(day, -2 * span + 1), addDays(day, -span)), m = (l) => (l.length ? mean(l.map((x) => x[1])) : null), hi = now.reduce((a, x) => (!a || x[1] > a[1] ? x : a), null), lo = now.reduce((a, x) => (!a || x[1] < a[1] ? x : a), null);
  return { n: now.length, avg: m(now), sum: now.reduce((a, x) => a + x[1], 0), hi, lo, was: was.length >= Math.max(3, span * 0.3) || (c.sum && was.length) ? m(was) : null, wasSum: was.reduce((a, x) => a + x[1], 0) };
}
/** 하루 곡선: hr은 [시각(ms), 심박], battery는 [시각, …, 값]. → [[자정부터 분, 값]] */
export function curve(kind, row) {
  const l = kind === 'hr' ? row?.heartRateValues : row?.bodyBatteryValuesArray; if (!Array.isArray(l)) return [];
  const i = kind === 'hr' ? 1 : Math.max(1, (row.bodyBatteryValueDescriptorDTOList ?? []).findIndex((x) => /bodyBatteryLevel/i.test(x?.bodyBatteryValueDescriptorKey))), day = Date.parse(`${row.day}T00:00:00+09:00`), local = Date.parse(`${String(row.startTimestampLocal?.date ?? row.startTimestampLocal ?? '').slice(0, 19)}Z`), gmt = Date.parse(`${String(row.startTimestampGMT?.date ?? row.startTimestampGMT ?? '').slice(0, 19)}Z`), base = Number.isFinite(local) && Number.isFinite(gmt) && local !== gmt ? /* 그 고장 자정. 두 시각이 같게 오면 시차를 알 수 없어 한국 시간으로 */ Date.parse(`${row.day}T00:00:00Z`) - (local - gmt) : day;
  return l.map((x) => (Array.isArray(x) && typeof x[0] === 'number' && typeof x[i] === 'number' && x[i] > 0 ? [Math.round((x[0] - base) / 60000), x[i]] : null)).filter((x) => x && x[0] >= 0 && x[0] < 1500);
}
/** 화면이 필요로 하는 달. 가장 최근 달이 맨 앞 */
export function months(day, span) { const o = []; for (let m = day.slice(0, 7), end = addDays(day, -span).slice(0, 7); m >= end; m = addDays(`${m}-01`, -1).slice(0, 7)) o.push(m); return o; }
