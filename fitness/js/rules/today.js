// 오늘의 제안 (기획서 계산 규칙 2). 해당하는 줄을 모두 보고 가장 조심스러운 것을 고른다
// 조심 단계: 5 멈춤, 4 쉼, 3 시험, 2 바꿈, 1 줄임, 0 그대로
export const KINDS = {
  rest: { name: '쉬는 날', uses: [], hard: false },
  easy: { name: '쉬운 조깅', uses: ['leg'], hard: false },
  fast: { name: '빠른 달리기', uses: ['leg'], hard: true },
  long: { name: '장거리', uses: ['leg'], hard: false },
  swim: { name: '수영', uses: ['arm'], hard: false },
  bike: { name: '자전거', uses: ['leg'], hard: false },
  bikejog: { name: '자전거와 조깅', uses: ['leg'], hard: false },
  brick: { name: '자전거 뒤 달리기', uses: ['leg'], hard: false },
  longswim: { name: '긴 수영', uses: ['arm'], hard: false },
};
export const LEVELS = ['그대로', '줄임', '바꿈', '시험', '쉼', '멈춤'];
const r5 = (x) => Math.round(x / 5) * 5;

/** i: { kind, min, name?, tired, legs, preHeavy, sleepBad, heartBad, both3, heavy3, cold, fever, arm, leg, painStop, danger, needCheck } */
export function decide(i) {
  const k = KINDS[i.kind], m0 = i.kind === 'rest' ? 0 : i.min;
  const sleep = !!(i.sleepBad || i.both3), heart = !!(i.heartBad || i.both3);
  const why = [i.tired && '피로 무거움', i.legs && '다리 무거움', i.preHeavy && '운동 전에 아침보다 무거움', sleep && '잠 모자람', heart && 'HRV나 안정시 심박이 평소를 벗어남'].filter(Boolean);
  const feel = !!(i.tired || i.legs || i.preHeavy), n = why.length, low = n > 1 && feel, heavy3 = !!i.heavy3 && low;
  let hard = k.hard, kind = i.kind, name = i.name ?? k.name;
  const soften = () => { if (hard) { hard = false; kind = 'easy'; name = KINDS.easy.name; } };
  const swappedCheck = k.hard && !!i.needCheck, swappedNight = k.hard && !!i.both3, swappedLoad = k.hard && !!(i.loadHigh || i.hardYesterday); // 최근 운동량(THealth 추천안 2026-12-27): 더 쉬운 쪽으로만 바꾼다
  if (swappedCheck || swappedNight || swappedLoad) soften();
  const hit = m0 > 0 && ((i.leg && k.uses.length > 0) || (i.arm && k.uses.includes('arm')));
  const level = i.danger ? 5
    : (i.fever || i.painStop || heavy3 || (i.cold && (i.leg || i.arm)) || (i.leg && i.arm)) ? 4
      : !m0 ? 0 : i.cold ? 3 : hit ? 2 : low ? 1 : 0;
  let min = m0;
  const wasFast = k.hard;
  if (level > 3) { min = 0; hard = false; } else if (level === 3) { soften(); min = 20; } else if (level === 2) {
    hard = false; min = Math.min(45, m0); if (low) min = r5(min * 0.75);
    if (i.leg) { kind = 'swim'; name = '발차기 없이 수영'; } else { kind = 'easy'; name = KINDS.easy.name; }
  } else if (level === 1) { soften(); min = r5(m0 * 0.75); }
  const onlyHeart = n === 1 && heart;
  const changed = level > 0 || (wasFast && !hard);
  return {
    level, label: LEVELS[level], kind: level > 3 ? 'rest' : kind, name, min, hard, why, low, feel, planned: { kind: i.kind, min: m0, name: i.name ?? k.name },
    changed, softened: level === 0 && wasFast && !hard, byCheck: swappedCheck, byNight: swappedNight, byLoad: swappedLoad ? (i.hardYesterday ? 'yesterday' : 'week') : null,
    // 센 운동만 바꾼 날과 그대로인 날: 운동 전에 다시 물을까 (심장 신호 하나만이면 알려만 준다)
    askBefore: level === 0 && m0 > 0 && !i.preHeavy && n > 0 && !onlyHeart,
    warmFirst: level === 0 && m0 > 0 && n === 1 && !!i.preHeavy,
    noGrow: !!i.both3, loadHigh: !!i.loadHigh, onlyHeart: onlyHeart && level === 0,
    doctor: !!(i.fever || i.painStop || i.danger), heavy3,
    // 근력 20분: 쉬거나 아픈 날, 몸이 무거운 날은 뺀다 (설계값)
    strengthOk: level === 0 && !low && !i.leg && !i.arm && !i.cold,
  };
}

export const SYMPTOMS = [
  ['cold', '코·목 감기'], ['leg', '다리·발 통증'], ['arm', '어깨·팔 통증'], ['fever', '열·온몸 통증·심한 피로'], ['danger', '가슴 통증·실신·혼란·물속 숨참'],
];
export const PAINS = [['move', '움직일 때만'], ['limp', '절뚝거림'], ['bone', '뼈 한 점이 아픔'], ['rest', '쉴 때도 아픔']];
export const symptomFlags = (s) => {
  const l = s?.list ?? [], pain = l.includes('leg') || l.includes('arm');
  return { cold: l.includes('cold'), leg: l.includes('leg'), arm: l.includes('arm'), fever: l.includes('fever'), danger: l.includes('danger'), painStop: pain && ['limp', 'bone', 'rest'].includes(s?.pain) };
};

/** 판정을 사람 말로 */
export function explain(d) {
  const w = d.why.join(', ');
  if (d.level === 5) return '운동을 멈추고 119 또는 진료.';
  if (d.level === 4) return d.doctor ? '쉬고, 진료를 받아 보세요.' : d.heavy3 ? `무거운 날이 3일째예요. 요즘 덜 먹고 있지는 않나요? (${w})` : '아픈 것이 겹친 날은 쉬어요. 심해지거나 7일 넘게 가면 진료를 받으세요.';
  if (d.planned.kind === 'rest') return '계획대로 쉬어요.';
  if (d.level === 3) return '평소의 60~70% 힘으로 해 보고 다시 물을게요. 괜찮으면 쉽게 30분까지만.';
  if (d.level === 2) return `아픈 곳을 쓰는 운동은 멈추고 바꿨어요.${d.low ? ` 몸도 무거워서(${w}) 25% 더 줄였어요.` : ''} 이것도 아프면 쉬어요.`;
  if (d.level === 1) return `빠른 구간은 빼고 시간을 25% 줄였어요. ${w}.`;
  if (d.byCheck) return '센 운동은 최근 1년 안에 의료 확인을 받은 뒤에 열려요.' + (d.askBefore ? ` 운동 전에 한 번 더 물을게요. (${w})` : '');
  if (d.noGrow) return `잠과 심장 신호가 함께 3일째 벗어났어요.${d.softened ? ' 센 운동만 쉬운 운동으로 바꿨어요.' : d.planned.kind === 'long' ? ' 지난 장거리보다 늘리지 마세요.' : ''}${d.askBefore ? ' 운동 전에 꼭 한 번 더 물을게요.' : ''}`;
  if (d.byLoad) return `${d.byLoad === 'yesterday' ? '어제 세거나 긴 운동을 해서' : '지난 7일 운동 시간이 그 앞 4주 평균의 1.5배를 넘어서'} 빠른 운동은 쉬운 조깅으로 바꿨어요.${d.askBefore ? ' 운동 전에 한 번 더 물을게요.' : ''}`;
  if (d.loadHigh && d.planned.kind === 'long') return '지난 7일 운동 시간이 그 앞 4주 평균의 1.5배를 넘어서, 장거리는 지난번보다 늘리지 않아요.';
  if (d.onlyHeart) return 'HRV나 안정시 심박이 평소를 벗어났어요. 이것만으로는 바꾸지 않아요.';
  if (d.warmFirst) return '아침에는 괜찮았으니 첫 10분을 천천히 해 보고, 계속 무거우면 쉬운 조깅으로 바꿔요.';
  if (d.askBefore) return `계획은 그대로예요. 운동 전에 한 번 더 물을게요. (${w})`;
  return '몸 상태가 평소와 같아요.';
}
