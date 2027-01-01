// 새 비행기 슈팅 게임의 숫자들 (2~11판의 땅·편대는 stages.js, 보스는 bosses.js). DOM 없음
import { LATER } from './stages.js?v=a870e0e0';
// 자리는 화면 자리로 센다: u 오른쪽, v 위쪽, 가운데가 0. 너비는 늘 ±FIELD.w, 높이는 화면에 따라(±H)
export const FIELD = { w: 94, edge: 7 };
export const SCROLL = 108; // 1초에 앞으로 가는 길이 (62는 느려서 박진감이 없었다. 사용자 의견 2026-12-30)
export const RUSH = 170; // 보스와 싸울 때
/** 적이 쏘는 빠르기를 섞는다: [배율, 크기 배율, 나올 비율]. 빠른 것은 작고 느린 것은 커서 보고 구별된다. 가장 빨라도 우리 비행기(ME.speed)보다 느리게 */
export const TEMPO = [[0.55, 1.3, 2.5], [0.78, 1.12, 2.5], [1, 1, 3], [1.25, 0.92, 2], [1.5, 0.82, 1]];
/** 총알을 아슬아슬하게 스치면(near칸 안) 회피 쿨타임이 cut초 줄어든다. every = 다시 셀 때까지 */
export const GRAZE = { near: 9, cut: 0.3, score: 50, every: 0.12 };
/** 모두의 점수가 여기에 닿으면 목숨 +1 (사람 수만큼 곱한다) */
export const EXTEND = [12000, 26000];
/** 보스와 싸우는 동안 every초마다 옆에서 들어오는 쫄 count대 */
export const HELP = { first: 5, every: 8, count: 4 };
/** 출격 장면(초): 옆에서 윤슬을 보며 날다가 마지막 rise초 동안 위로 올라가 시작한다 */
export const INTRO = { time: 3.6, rise: 1.1 };
export const ALT = 190; // 나는 높이
export const EYE = 330; // 위에서 볼 때 카메라까지의 높이
export const ME = { r: 2.3, speed: 175, lives: 3, bombs: 2, safe: 2 };
/** 맞으면: gone초 동안 터져 사라지고, 다음 down초 동안 새 비행기가 하늘에서 내려온다. 그동안 총은 멈춘다 (모두 ME.safe초의 무적 안에서. 사용자 요청 2026-12-31) */
export const RESPAWN = { gone: 0.6, down: 0.75 };
/** 고를 수 있는 비행기. shots = 세기마다 [옆 자리, 기울기], cool = 회피 쿨타임 배율, r = 맞는 자리, bombs = 처음 필살기, blast = 필살기 피해 배율, quick = 움직이는 빠르기(키보드) */
const STAR = [[[-3.4, 0], [3.4, 0]], [[-5, 0], [0, 0], [5, 0]], [[-6.5, -0.05], [-2.8, 0], [2.8, 0], [6.5, 0.05]], [[-8, -0.1], [-4.5, 0], [0, 0], [4.5, 0], [8, 0.1]], [[-10, -0.13], [-6, -0.02], [-2, 0], [2, 0], [6, 0.02], [10, 0.13]], [[-12, -0.18], [-8.5, -0.06], [-4.5, 0], [0, 0], [4.5, 0], [8.5, 0.06], [12, 0.18]]];
const fan = (k, squeeze = 1) => STAR.map((l) => l.map(([x, a]) => [x * squeeze, a * k + (k > 1 ? Math.sign(x) * 0.035 : 0)]));
/** 강철곰의 포탄: 적게 쏘고 하나하나가 크다 [옆 자리, 기울기, 피해 배율] */
const SHELLS = [[[0, 0, 1.35]], [[-5, 0], [5, 0]], [[-5, 0, 1.35], [5, 0, 1.35]], [[-9, -0.05, 1.1], [0, 0, 1.1], [9, 0.05, 1.1]], [[-9, -0.05, 1.35], [0, 0, 1.35], [9, 0.05, 1.35]], [[-12, -0.07, 1.2], [-4, 0, 1.2], [4, 0, 1.2], [12, 0.07, 1.2]]];
/** 밤부엉이의 레이저 줄기 */
const LASER = [[[0, 0]], [[0, 0, 1.5]], [[-4, 0], [4, 0]], [[-4, 0, 1.25], [4, 0, 1.25]], [[-7, 0], [0, 0], [7, 0]], [[-7, 0, 1.17], [0, 0, 1.17], [7, 0, 1.17]]];
/** 비행기마다 무기가 다르다 (사용자 요청 2026-12-31): gun = 무기 종류(rules.js guns), arm = 화면에 보이는 이름, punch = 3D에서 피하는 동안의 총 세기 */
export const JETS = {
  star: { special: 'bomb', name: '샛별', kind: '균형', gun: 'cannon', arm: '기관포', note: '곧게 나가는 기관포. 고르게 잘해요', every: 0.1, damage: 4, punch: 40, speed: 430, shots: STAR, rockets: [0, 0, 2, 4, 4, 6], rest: 1.1 },
  hawk: { special: 'lance', name: '붉은매', kind: '회피', gun: 'needle', arm: '관통탄', note: '적 셋까지 뚫고 나가요. 회피도 20% 빨리 차요', every: 0.092, damage: 3.5, punch: 41, speed: 560, shots: fan(0.5, 0.8), rockets: [0, 0, 2, 2, 4, 4], rest: 1.2, cool: 0.8, quick: 1.12 },
  bear: { special: 'carpet', name: '강철곰', kind: '화력', gun: 'shell', arm: '폭발 포탄', note: '맞은 자리에서 터져 둘레까지 아파요. 회피는 늦게 차요', every: 0.32, damage: 23, punch: 49, speed: 330, shots: SHELLS, rockets: [0, 0, 0, 2, 2, 4], rest: 1.4, cool: 1.15, quick: 0.94 },
  owl: { special: 'beam', name: '밤부엉이', kind: '은신', gun: 'laser', arm: '레이저', note: '끊기지 않는 레이저. 맞는 자리도 작아요', every: 0.05, damage: 3.5, punch: 37, speed: 430, shots: LASER, rockets: [0, 0, 2, 2, 4, 4], rest: 1.2, r: 1.5 },
  swallow: { special: 'swarm', name: '제비', kind: '넓게', gun: 'wave', arm: '물결탄', note: '출렁이며 넓게 훑어요. 유도탄도 많아요', every: 0.1, damage: 3.4, punch: 34, speed: 400, shots: fan(0.8, 1.1), rockets: [0, 2, 4, 4, 6, 8], rest: 1 },
  phoenix: { special: 'bird', name: '봉황', kind: '필살', gun: 'flame', arm: '화염', note: '짧지만 모두 태우는 불길. 필살기도 셋으로 시작하고 더 세요', every: 0.08, damage: 4.2, punch: 39, speed: 300, shots: fan(1.3, 0.8), rockets: [0, 0, 2, 2, 4, 4], rest: 1.2, bombs: 3, blast: 1.4 },
};
/** 무기의 숫자: 관통탄이 뚫는 수, 포탄이 터지는 넓이와 둘레의 피해, 물결의 너비와 빠르기, 불길이 이어지는 시간 */
export const ARMS = { needle: { through: 3 }, shell: { r: 21, part: 0.5 }, wave: { wide: 7, more: 1.3, fast: 9 }, flame: { life: 0.6 }, laser: { w: 1.5 } };
/** 여럿이 할 때(4명까지). 우리 총은 그대로 두고(쫄은 늘 시원하게 잡힌다) 쫄의 수·큰 적과 보스의 체력·쏘는 빠르기를 사람 수에 맞춰 올린다. 숫자는 한 사람이 늘 때마다 더하는 비율
 *  H = 모두 같은 넓이에서 싸우게 정해 둔 높이, save = 낙하산이 펴질 때까지 (떨어질 때마다 more초씩 길어짐) */
export const CREW = { max: 4, H: 200, flock: 0.28, foes: { fighter: 0.75, ace: 0.8, ship: 0.7, tank: 0.35, boat: 0.35, bomber: 0.75, dart: 0.3, mine: 0.3, torpedo: 0.3 }, boss: 0.92, pace: 0.4, save: 3, more: 5, reach: 15 };
/** 강화의 끝: 뒤로 갈수록 더 세질 수 있다 [어려움이 이만큼부터, 단계] */
export const GROW = [[0.65, 6], [0.25, 5], [0, 4]];
export const ROCKET = { damage: 15, speed: 250, turn: 5.5, life: 2.6 };
/** 회피 기동: 옆으로 구르며 time초 동안 dash만큼 비켜난다. safe초 동안 안 맞고, near칸 안의 유도 미사일을 따돌린다. 다시 쓰기까지 rest초, 보너스 E마다 1초씩 줄어 least초까지. 게이지(Stage.charge)가 다 차야 쓸 수 있고, early초 먼저 누른 것은 다 차는 순간 나간다. window = 미사일이 닿기 몇 초 전에 게이지가 다 차나 [1판, 마지막 판] */
export const EVADE = { time: 0.5, safe: 0.75, dash: 34, near: 125, window: [0.8, 0.5], rest: 5, least: 2, early: 0.2, hold: 0.35 };
/** 유도 미사일: 적이 glint초 반짝인 뒤 쏜다. 총으로 못 떨어뜨리고 회피 기동으로만 따돌린다. every는 회피 쿨타임(5초)보다 넉넉히 길어야 한다(시험이 봄). 반짝이는 동안 그 적을 잡으면 안 나온다. 두 숫자는 [1판, 마지막 판]: 뒤로 갈수록 빠르고 제각각이다 */
export const LOCK = { first: 11, every: 8.5, glint: 0.9, speed: [72, 105], more: [50, 130], top: [185, 250], vary: [0.05, 0.22], life: 9 };
/** 격추된 뒤 이어하기: wait초 뒤에 from부터 센다. 이어하면 점수는 0부터, 목숨·강화는 처음처럼 */
export const AGAIN = { wait: 1.3, from: 9, safe: 3 };
/** 비행기마다 다른 필살기 (사용자 요청 2026-12-31 "필살기도 기체 마자 다르게"). 모두 하늘로 한 바퀴 돈 다음에 나간다. start초 뒤부터 beat초마다 n번(그리는 곳은 scene.js specials), foe = 쫄에게 한 번의 피해, boss = 보스에게 모두 합친 피해, end = 끝나는 때 */
export const SPECIALS = {
  bomb: { name: '대형 폭탄' }, // 샛별: 화면을 덮는 폭탄 하나와 미사일(BOMB·SPECIAL)
  lance: { name: '관통탄 폭풍', start: 0.1, beat: 0.17, n: 7, fan: 13, wide: 1.25, damage: 70, boss: 880, speed: 620, end: 1.3 }, // 붉은매: 무엇이든 뚫는 큰 탄을 부채꼴로
  carpet: { name: '융단 폭격', start: 0.42, beat: 0.15, n: 9, r: 62, foe: 320, boss: 1000, end: 1.75 }, // 강철곰: 앞에서 뒤까지 차례로
  beam: { name: '초대형 레이저', start: 0.66, beat: 0.08, n: 20, w: 25, foe: 70, boss: 1000, end: 2.3 }, // 밤부엉이: 움직이면 따라 쓸린다
  swarm: { name: '유도탄 떼', start: 0.05, beat: 0.1, n: 11, each: 4, damage: 44, end: 1.2 }, // 제비
  bird: { name: '불사조', start: 0.1, beat: 0, n: 1, w: 82, foe: 420, boss: 940, end: 1.5 }, // 봉황: 불새가 화면을 훑고 올라간다
};
/** 해룡의 1인칭 장면에서 쓰는 필살기 (사용자 요청 2027-01-01): start초 뒤부터 beat초마다 n번 터지며 열린 발사구 모두의 체력을 합쳐 share만큼 깎고, 날아오던 미사일을 지운다 */
export const EYE3 = { start: 0.55, beat: 0.11, n: 10, end: 1.8, share: 0.75 };
/** 3D 장면에서도 위에서 쏘던 무기 그대로. share = 총 세기 가운데 유도탄의 몫, rocket = 유도탄의 빠르기 */
export const DEEP = { share: 0.35, rocket: 250, slow: 3 };
/** 필살기를 쏠 때 폭탄과 함께 나가는 미사일 */
export const SPECIAL = { count: 12, damage: 55 };
/** 필살기(아이템으로 모아 쓴다): 비행기가 하늘로 한 바퀴 돌고(loop초, 그동안 안 맞는다) drop초에 대형 폭탄을 떨어뜨려 fall초 뒤에 터진다. ahead = 앞쪽 어디에 */
export const BOMB = { damage: 300, boss: 620, loop: 1.25, drop: 0.62, fall: 0.62, ahead: 95 };
export const FOES = {
  raider: { hp: 10, r: 8, score: 100, size: 1.35 },
  fighter: { hp: 46, r: 10, score: 300, size: 1.5 },
  ace: { hp: 190, r: 12, score: 1200, size: 1.7 },
  tank: { hp: 34, r: 8, score: 200, size: 1.9, ground: 'land' },
  ship: { hp: 150, r: 15, score: 700, size: 1.5, ground: 'water' },
  boat: { hp: 60, r: 9, score: 300, size: 0.62, ground: 'water' },
  dart: { hp: 26, r: 8, score: 250, size: 1.15 }, // 노려보다가 내리꽂힌다
  bomber: { hp: 150, r: 14, score: 900, size: 1.3 }, // 느리고 큰 총알을 넓게
  torpedo: { hp: 26, r: 7, score: 150, size: 1 }, // 고래의 어뢰: 바다에서 솟아올라 날아온다
  mine: { hp: 34, r: 9, score: 250, size: 1.2 }, // 떠내려오며 둥글게 쏜다
};
/** 쫄이 쏘는 법: 종류마다 하나씩 정해진 모양 (사용자 요청 2026-12-31 "난사하는 경향이 있어 … 패턴을 가지고 공격했으면"). ready초 총구가 반짝인 뒤 쏘고 rest초 쉰다
 *  shots = 한 번에 나가는 것 [몇 초 뒤, 겨눈 쪽에서 돌린 각], ring = 둥글게 몇 발(쏠 때마다 반 칸씩 돌아감), color·r·speed. 한 번 쏘는 동안은 겨눈 쪽도 빠르기도 그대로라 모양이 흐트러지지 않는다 */
const burst = (n, gap, turn = 0) => Array.from({ length: n }, (_, i) => [i * gap, turn]); const spread = (n, wide) => Array.from({ length: n }, (_, i) => [0, (i - (n - 1) / 2) * wide]); const sweep = (n, gap, wide, side = 1) => Array.from({ length: n }, (_, i) => [i * gap, side * (i - (n - 1) / 2) * wide]);
export const VOLLEY = {
  raider: [{ shots: burst(1, 0), speed: 80, rest: 99 }], fighter: [{ shots: burst(3, 0.13), speed: 96, rest: 2.2 }], gunship: [{ shots: sweep(6, 0.1, 0.17), speed: 84, rest: 2.4 }, { shots: sweep(6, 0.1, 0.17, -1), speed: 84, rest: 2.4 }],
  tank: [{ shots: burst(1, 0), speed: 58, color: 'amber', r: 5.4, rest: 2.6 }], boat: [{ shots: burst(2, 0.2), speed: 76, color: 'amber', rest: 2.4 }], ship: [{ ring: 8, speed: 58, color: 'amber', rest: 2.6 }], bomber: [{ shots: spread(5, 0.27), speed: 58, color: 'amber', r: 4.8, rest: 2.6 }], mine: [{ ring: 6, speed: 54, rest: 3.2 }],
  ace: [{ shots: sweep(9, 0.07, 0.13), speed: 92, rest: 1.3 }, { ring: 12, speed: 64, color: 'blue', rest: 1.4 }, { shots: [...spread(3, 0.2), ...spread(3, 0.2).map(([, a]) => [0.22, a])], speed: 98, rest: 1.3 }],
};
/** ready = 총구가 반짝이는 시간, most = 한꺼번에 쏘는 쫄의 수(사람이 늘면 하나씩 더), cap = 쫄이 쏠 수 있는 화면의 총알 수 [1판, 마지막 판], every = 편대에서 몇 대마다 한 대가 쏘나 [1판, 마지막 판], step = 편대에서 차례로 쏘는 간격 */
export const DRILL = { ready: 0.32, most: 2, cap: [34, 62], every: [3, 2], step: 0.22 };
/** 1판 단풍 섬: [초, 무엇, 자리…]. V = 세모 편대, side = 옆에서 휘어 들어옴, hover = 앞에 머물며 쏨, cross = 물 위를 가로지름(1이면 오른쪽으로) */
export const STAGE1 = { id: 1, name: '단풍 섬', land: { seed: 7, high: 0.42 }, look: {}, path: 'mix', music: 'forest', boss: 70, foe: 'ironwing', warn: '폭격 요새 철익이 다가와요', waves: [
  // 숨 돌릴 틈은 2초쯤만: 떼(V·side·rush)가 이어지고 그 사이에 쏘는 적과 땅의 적이 겹친다
  [1.2, 'V', 'raider', -30, 7], [3, 'V', 'raider', 34, 7], [5, 'rush', 'raider', 0, 6], [7, 'side', 'raider', -1, 8, 'power'], [8.5, 'ground', 'tank', 3], [9.5, 'side', 'raider', 1, 8, 'evade'],
  [12, 'hover', 'fighter', -45, 0], [12.4, 'hover', 'fighter', 45, 0], [13.5, 'rush', 'raider', 0, 8], [16, 'V', 'raider', -50, 5], [17, 'V', 'raider', 50, 5, 'power'], [18, 'ground', 'ship', 2], [19.5, 'side', 'raider', -1, 7], [20.2, 'side', 'raider', 1, 7],
  [23, 'hover', 'ace', 0, 8, 'bomb'], [24, 'rush', 'raider', -45, 6], [25.5, 'rush', 'raider', 45, 6], [27, 'V', 'raider', 0, 9, 'evade'], [29, 'ground', 'tank', 4], [29.5, 'side', 'raider', 1, 10, 'power'], [32, 'rush', 'raider', 0, 10],
  [34, 'hover', 'fighter', -58, 0], [34.3, 'hover', 'fighter', 0, 0], [34.6, 'hover', 'fighter', 58, 0], [36, 'V', 'raider', -40, 7], [37.5, 'V', 'raider', 40, 7], [39.5, 'ground', 'ship', 2], [40, 'side', 'raider', -1, 9, 'power'], [41, 'rush', 'raider', 30, 8], [43, 'rush', 'raider', -30, 8, 'evade'],
  [45.5, 'hover', 'ace', -36, 0, 'bomb'], [46, 'hover', 'ace', 36, 0], [48, 'V', 'raider', 0, 9], [50, 'side', 'raider', 1, 9], [51, 'side', 'raider', -1, 9], [53, 'ground', 'tank', 5], [54, 'rush', 'raider', 0, 12, 'power'],
  [56.5, 'hover', 'fighter', -60, 0], [56.8, 'hover', 'fighter', -20, 0], [57.1, 'hover', 'fighter', 20, 0], [57.4, 'hover', 'fighter', 60, 0], [59, 'V', 'raider', -45, 7], [60, 'V', 'raider', 45, 7], [61.5, 'rush', 'raider', 0, 12, 'evade'], [63, 'side', 'raider', -1, 10], [63.6, 'side', 'raider', 1, 10, 'power'], [65, 'rush', 'raider', 0, 12], [67.5, 'V', 'raider', 0, 9],
] };

export const STAGES = [STAGE1, ...LATER];

/** 보스의 부품 자리는 모형(GLB)의 숫자 [오른쪽(x), 높이(y), 앞(z)]이고 SIZE배로 키운다. L = 보스의 왼쪽 = 화면의 오른쪽 */
export const SIZE = 32.6; const both = (n, k, q) => [['L', 1], ['R', -1]].map(([s, m]) => ({ id: `${k}_${s}${n}`, at: [q[0] * m, q[1], q[2]] })); const pair = (list, k, o) => list.flatMap((q, i) => both(i + 1, k, q).map((p) => ({ ...p, ...o })));
/** 부품의 화면 자리. see = 그 높이에 있는 것이 화면에서 보이는 배율(하늘 1, 바다 약 0.65) */
const place = (list, see = 1) => list.map((p) => ({ ...p, u: p.at[0] * SIZE * see, v: -p.at[2] * SIZE * see }));
export const IRONWING = {
  name: '철익', file: 'img/iron_wing.glb', hp: 10900, gates: [2 / 3, 1 / 3], damage: [0.8, 0.5, 0.22], score: 20000, home: 96, enter: 92,
  parts: place([{ id: 'Canopy', kind: 'canopy', at: [0, 0.298, 1.08], hp: 560, r: 6.5, score: 1500 }, { id: 'Turret_Main', kind: 'main', at: [0, 0.366, 0.33], hp: 850, r: 8, score: 3000 },
    ...pair([[0.5, 0.106, -0.2], [1.13, 0.094, -0.39], [1.835, 0.078, -0.8]], 'Turret', { kind: 'turret', hp: 400, r: 6.5, score: 1500 }), ...pair([[0.14, 0.343, -0.14], [0.14, 0.343, -0.44], [0.14, 0.334, -0.75]], 'Hatch', { kind: 'hatch', hp: 230, r: 4.8, score: 800 }), ...pair([[0.8, -0.012, 0.135], [1.467, -0.02, -0.295]], 'Engine', { kind: 'engine', hp: 660, r: 6, long: 13, score: 2000 })]),
  /** 부서진 짝의 이름 */
  wreck: (id) => id.replace(/^Turret_/, 'Wreck_').replace(/^(Hatch|Engine|Canopy)/, 'Wreck_$1'),
  /** 몸통의 앞 가장자리: 가운데에서 옆으로 d만큼 떨어진 곳. 없으면 null */
  front: (d) => (d < 11 ? -58 : d < 80 ? -30 + (d - 11) * 0.86 : null),
};
/** 3D 피하기. far = 보스까지, base = 3D에서 내가 나는 높이(하늘 보스는 ALT) */
export const DODGE = { turn: 0.9, time: 9, w: 56, h: 40, far: 270, r: 3.2, stun: 3 };
/** 3D 약점 부수기(crack): time초 동안 숨은 약점을 쏜다. base = 땅·바다의 보스와 싸울 때 나는 높이, w·h = 약점을 이 안에 들어오게 겨눔을 넓힌다 */
/** 1인칭 장면에서 날아오는 미사일: 쏘아 떨어뜨리기까지의 체력(사람마다), 맞은 것으로 보는 넓이, 점수 (사용자 요청 2026-12-31 "미사일을 맞추면 폭발하도록") */
/** 거미의 배꼽 장면: R = 도는 둘레, unit = 거미의 크기, low·high = 나는 높이, aim = 그때 조준하는 높이, reach = 맞는 폭, turn = 거미가 우리 쪽으로 몸을 돌리는 빠르기 [1차, 2차], need = 배꼽이 견디는 피해, at·foot = 배꼽의 자리와 발바닥까지(모형에서 잰 것) */
export const BELLY = { R: 225, unit: 31, low: 9, high: 100, aim: [18, 106], reach: [13, 10], turn: [0.42, 0.6], need: [900, 1250], at: [0, -0.72, -0.68], foot: 2.153 };
/** 거미가 뒤쪽의 우리에게 몸을 홱 돌리며 앞다리를 휘두르기: go = 이만큼 돌아갔을 때, warn 예고 → spin 휘두름 → back 제자리로, over = 지나쳐 도는 만큼, reach = 다리가 닿는 데(보스 아래로 H의 몇 배). 회피하거나 맨 뒤로 물러나면 안 맞는다 */
/** 기관차가 뒤로 들이받기: warn초 예고 뒤 out초에 화면 아래(reach = 화면 높이의 몇 배)까지 밀려왔다가 hold초 머물고 back초에 돌아간다 */
export const RAM = { warn: 1.25, out: 0.22, hold: 0.28, back: 0.9, reach: 0.62 };
export const WHIP = { go: Math.PI * 0.97, warn: 1.15, spin: 0.6, back: 0.55, rest: 0.7, over: 0.62, reach: 0.5, lunge: 30 };
export const INBOUND = { hits: 4, angle: 0.1, near: 40, score: 150 }; // 조준한 쪽이 angle(라디안, 약 6도) 안이면 맞은 것으로 본다. hits번(약 0.2초) 맞으면 터진다
/** 1인칭에서 기체 돌리기: 조준점이 끝에 닿은 뒤 더 밀면 rate만큼씩(라디안) 돌고 most까지. 손을 떼면 back(1초에) 돌아온다. apart = 나란히 나는 친구와의 거리 */
export const GAZE = { rate: 0.019, most: 1.5, back: 1.3, apart: 44, follow: 0.6 };
export const STRAFE = { time: 13, base: 62, speed: 430, reach: 12.5, w: 44, h: 28 };
/** 고래의 어뢰: wait초 뒤(문이 열리면) step초 간격으로 떨어지고, fall초 만에 바다에 들어가 hide초 숨었다가(물거품이 인다) rise초 동안 솟아오른다. 그다음 turn만큼씩 방향을 틀며 날아온다 */
export const TORPEDO = { wait: 0.75, step: 0.2, fall: 0.75, hide: 0.75, rise: 0.5, turn: 1.1, chase: 1.1, speed: [70, 150] };
/** 옆으로 날아가 1인칭으로 싸우는 장면(bosses.js의 swing): 옆으로 도는 데 걸리는 시간, 그동안 바다가 흐르는 빠르기 */
export const SWING = { time: 1.9, pace: -60 };
/** 가르는 광선(bars): 줄이 뜨고 all초 뒤에 번쩍인다. r = 두께의 절반 */
/** 3D에서 쏟아지는 총알(wall): 산탄 미사일 pods발이 날아오다 벌어지고, 거기서 count발이 저마다 다른 자리·빠르기·때에 온다. 초록 고리(r) 안만 안전하다 (사용자 요청 2026-12-31 "마구잡이로 … 너무 행렬이 맞자나" · "산탄 미사일 몇개 나가는 애니메이션 보여주고 3인칭 화면으로 시작")
 *  all = 마지막 총알이 닿는 때, first = 첫 총알이 그보다 몇 초 먼저, open = 벌어지는 때, step = 미사일마다의 사이, spill = 쏟아지는 동안, deep = 어디쯤에서 벌어지나(0 보스 ~ 1 나), w·h = 쏟아지는 넓이
 *  show = 첫 번째는 보스 앞을 비추는 장면이라 [벌어지는 때, 닿는 때]가 그만큼 늦다. cut = 그 장면에서 3인칭으로 물러나는 때 [시작, 끝] */
export const HAIL = { count: 130, all: 2.5, first: 0.85, pods: 4, open: 0.55, step: 0.1, spill: 0.35, deep: 0.4, w: 84, h: 62, r: 19, hit: 6, show: [0.65, 1.3], cut: [1.95, 2.55] };
export const BARS = { all: 1.25, r: 8, every: 1.05, cut: 0.36, long: 95 }; // cut = 꼬리 광선이 길을 그으며 지나가는 시간, long = 가운데에서 양쪽으로 긋는 길이
/** 전갈과 거신: 화면 옆 끝에 붙어 있으면 그쪽으로 돌아 보스 뒤까지 간다 (사용자 요청 2027-01-01). edge = 가운데에서 이만큼 벗어나면 돌기 시작해 full에서 가장 빠르게(1초에 rate 라디안), follow = 안 밀 때 보스가 천천히 우리를 향하는 빠르기. 뒤(behind)로 가면 warn초 예고 뒤 spin초 동안 휘두르고 돌아선다 */
export const STEER = { edge: 60, full: 78, rate: 0.66, follow: 0.13, snap: 5.5, behind: 2.5, side: 1.2, bored: 3.6, warn: 1.1, spin: 0.62, back: 0.5, rest: 1.6, wind: 1.5, over: 1 };
/** 판이 뒤로 갈수록(grade 0~1): 쏘는 빠르기, 총알 빠르기, 큰 적의 체력, 유도 미사일 간격, 보스를 돕는 떼 */
export const GRADE = { pace: 0.14, swift: 0.08, foes: 0.35, lock: 1.2, raid: 0.05, help: 2 };
/** 터지는 자리(물기둥·번개·독…): 동그라미가 뜨고 warn초 뒤에 터진다 */
/** 떨어지는 포탄을 쏘는 곡사포(물에서는 배, 하늘 판에서는 폭격기): 화면에 들어와 aim초 겨눈 뒤 쏘고 every초마다 다시. 쏘기 전에 부수면 안 떨어진다 (사용자 의견 2026-12-31 "아무 것도 없다가 나오는게 어색해") */
export const MORTAR = { aim: 0.75, every: 3.4, top: 0.82, arc: 150 };
export const SPOUT = { warn: 1.25, up: 0.55, r: 14 };
