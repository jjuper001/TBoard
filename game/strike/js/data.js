// 새 비행기 슈팅 게임의 숫자들. DOM 없음
// 자리는 화면 자리로 센다: u 오른쪽, v 위쪽, 가운데가 0. 너비는 늘 ±FIELD.w, 높이는 화면에 따라(±H)
export const FIELD = { w: 94, edge: 7 };
export const SCROLL = 62; // 1초에 앞으로 가는 길이
export const ALT = 190; // 나는 높이
export const EYE = 330; // 위에서 볼 때 카메라까지의 높이
export const ME = { r: 2.3, speed: 175, lives: 3, bombs: 2, safe: 2.6, power: 4 };
/** 비행기. shots = 세기마다 [옆 자리, 기울기] */
export const JETS = {
  star: { name: '샛별', kind: '균형형', every: 0.1, damage: 4, speed: 430, shots: [[[-3.4, 0], [3.4, 0]], [[-5, 0], [0, 0], [5, 0]], [[-6.5, -0.05], [-2.8, 0], [2.8, 0], [6.5, 0.05]], [[-8, -0.1], [-4.5, 0], [0, 0], [4.5, 0], [8, 0.1]]], rockets: [0, 0, 2, 4], rest: 1.1 },
};
/** 여럿이 할 때(4명까지). 우리 총은 그대로 두고(쫄은 늘 시원하게 잡힌다) 쫄의 수·큰 적과 보스의 체력·쏘는 빠르기를 사람 수에 맞춰 올린다. 숫자는 한 사람이 늘 때마다 더하는 비율
 *  H = 모두 같은 넓이에서 싸우게 정해 둔 높이, save = 낙하산이 펴질 때까지 (떨어질 때마다 more초씩 길어짐) */
export const CREW = { max: 4, H: 200, flock: 1.5, foes: { fighter: 0.75, ace: 0.8, ship: 0.7, tank: 0.35, boat: 0.35 }, boss: 0.85, pace: 0.28, save: 3, more: 5, reach: 15 };
export const ROCKET = { damage: 15, speed: 250, turn: 5.5, life: 2.6 };
export const SPECIAL = { need: 4200, count: 16, damage: 60 }; // 준 피해가 need만큼 쌓이면 필살기 한 번
export const BOMB = { damage: 220, boss: 420 };
export const FOES = {
  raider: { hp: 10, r: 8, score: 100, size: 1.35 },
  fighter: { hp: 46, r: 10, score: 300, size: 1.5 },
  ace: { hp: 190, r: 12, score: 1200, size: 1.7 },
  tank: { hp: 34, r: 8, score: 200, size: 1.9, ground: 'land' },
  ship: { hp: 150, r: 15, score: 700, size: 1.5, ground: 'water' },
  boat: { hp: 60, r: 9, score: 300, size: 0.62, ground: 'water' },
};
/** 1판 단풍 섬: [초, 무엇, 자리…]. V = 세모 편대, side = 옆에서 휘어 들어옴, hover = 앞에 머물며 쏨, cross = 물 위를 가로지름(1이면 오른쪽으로) */
export const STAGE1 = { id: 1, name: '단풍 섬', land: { seed: 7, high: 0.42 }, look: {}, path: 'mix', music: 'forest', boss: 78, foe: 'ironwing', warn: '폭격 요새 철익이 다가와요', waves: [
  [2, 'V', 'raider', -30, 5], [6, 'V', 'raider', 34, 5], [10, 'side', 'raider', -1, 6, 'power'], [13.5, 'ground', 'tank', 3], [15, 'side', 'raider', 1, 6],
  [19, 'hover', 'fighter', -45, 0], [19.6, 'hover', 'fighter', 45, 0], [24, 'V', 'raider', 0, 7, 'power'], [27, 'ground', 'ship', 2], [28, 'side', 'raider', -1, 5], [29, 'side', 'raider', 1, 5],
  [34, 'hover', 'ace', 0, 8, 'bomb'], [36, 'V', 'raider', -55, 3], [39, 'V', 'raider', 55, 3], [43, 'ground', 'tank', 4], [45, 'side', 'raider', 1, 8, 'power'],
  [49, 'hover', 'fighter', -58, 0], [49.5, 'hover', 'fighter', 0, 0], [50, 'hover', 'fighter', 58, 0], [54, 'ground', 'ship', 2], [55, 'V', 'raider', 30, 7], [58, 'V', 'raider', -30, 7, 'power'],
  [62, 'hover', 'ace', -34, 0], [62.8, 'hover', 'ace', 34, 0, 'bomb'], [66, 'side', 'raider', -1, 8], [68, 'side', 'raider', 1, 8, 'power'],
] };

/** 2판 해룡의 소용돌이 해협 */
// ready: false = 아직 준비 중(사용자 결정 2026-12-30 "스테이지 1부터 완료해서 배포해줘"). ?local 시험에서만 열린다. 해룡 모형이 오면 지운다
export const STAGE2 = { ready: false, id: 2, name: '해룡의 소용돌이 해협', land: { seed: 12, high: 0.1, lift: -26, wood: 0 }, path: 'sea', scenery: 'strait', music: 'lake', boss: 80, foe: 'dragon', warn: '요새 전함 해룡이 떠올라요',
  look: { sky: ['#e8f6f4', '#bfe6f0', '#8cccec', '#5ea8e0', '#4288d0', '#3068b4'], streak: ['#ffffff', '#e0f2fa'], cloud: ['#a8c4dc', '#cfe2ee', '#f2fafc', '#ffffff'], hill: ['#6a94b8', '#90b4c8'], disk: ['#ffffff', '#fff8d8', '#fff0b0'], air: ['#a8cce0', '#d8ecec'], sand: ['#c8a47c', '#ecd09c', '#fff0c4'], sea: ['#8ff0e4', '#35b8d0', '#1a7fc0', '#1460a6', '#0f4688'] },
  waves: [
    [2, 'V', 'raider', 28, 6], [5, 'cross', 'boat', 1, 3], [8, 'V', 'raider', -30, 6, 'power'], [12, 'cross', 'boat', -1, 3], [13, 'side', 'raider', 1, 6], [17, 'hover', 'fighter', -40, 0], [17.5, 'hover', 'fighter', 40, 0], [20, 'ground', 'ship', 2],
    [24, 'side', 'raider', -1, 8, 'power'], [27, 'cross', 'boat', 1, 4], [28, 'cross', 'boat', -1, 4], [32, 'hover', 'ace', 0, 0, 'bomb'], [35, 'V', 'raider', -52, 5], [37, 'V', 'raider', 52, 5], [41, 'ground', 'ship', 3], [44, 'side', 'raider', 1, 7, 'power'],
    [48, 'hover', 'fighter', -60, 0], [48.4, 'hover', 'fighter', -20, 0], [48.8, 'hover', 'fighter', 20, 0], [49.2, 'hover', 'fighter', 60, 0], [54, 'cross', 'boat', 1, 5], [57, 'V', 'raider', 0, 9], [60, 'ground', 'ship', 2], [61, 'cross', 'boat', -1, 5],
    [65, 'hover', 'ace', -40, 0, 'power'], [65.6, 'hover', 'ace', 40, 0], [70, 'side', 'raider', -1, 8], [71, 'side', 'raider', 1, 8, 'bomb'],
  ] };
export const STAGES = [STAGE1, STAGE2];

/** 보스의 부품 자리는 모형(GLB)의 숫자 [오른쪽(x), 높이(y), 앞(z)]이고 SIZE배로 키운다. L = 보스의 왼쪽 = 화면의 오른쪽 */
export const SIZE = 32.6; const both = (n, k, q) => [['L', 1], ['R', -1]].map(([s, m]) => ({ id: `${k}_${s}${n}`, at: [q[0] * m, q[1], q[2]] })); const pair = (list, k, o) => list.flatMap((q, i) => both(i + 1, k, q).map((p) => ({ ...p, ...o })));
/** 부품의 화면 자리. see = 그 높이에 있는 것이 화면에서 보이는 배율(하늘 1, 바다 약 0.65) */
const place = (list, see = 1) => list.map((p) => ({ ...p, u: p.at[0] * SIZE * see, v: -p.at[2] * SIZE * see }));
export const IRONWING = {
  name: '철익', file: 'img/iron_wing.glb', hp: 13500, gates: [2 / 3, 1 / 3], damage: [0.8, 0.5, 0.22], score: 20000, home: 96, enter: 92,
  parts: place([{ id: 'Canopy', kind: 'canopy', at: [0, 0.298, 1.08], hp: 560, r: 6.5, score: 1500 }, { id: 'Turret_Main', kind: 'main', at: [0, 0.366, 0.33], hp: 850, r: 8, score: 3000 },
    ...pair([[0.5, 0.106, -0.2], [1.13, 0.094, -0.39], [1.835, 0.078, -0.8]], 'Turret', { kind: 'turret', hp: 400, r: 6.5, score: 1500 }), ...pair([[0.14, 0.343, -0.14], [0.14, 0.343, -0.44], [0.14, 0.334, -0.75]], 'Hatch', { kind: 'hatch', hp: 230, r: 4.8, score: 800 }), ...pair([[0.8, -0.012, 0.135], [1.467, -0.02, -0.295]], 'Engine', { kind: 'engine', hp: 660, r: 6, long: 13, score: 2000 })]),
  /** 부서진 짝의 이름 */
  wreck: (id) => id.replace(/^Turret_/, 'Wreck_').replace(/^(Hatch|Engine|Canopy)/, 'Wreck_$1'),
  /** 몸통의 앞 가장자리: 가운데에서 옆으로 d만큼 떨어진 곳. 없으면 null */
  front: (d) => (d < 11 ? -58 : d < 80 ? -30 + (d - 11) * 0.86 : null),
};
/** 2판 보스 해룡: 물 위의 전함. 발사구(shut)는 옆구리에 있어 위에서는 못 맞히고 3D에서 부순다 */
const SEE = 0.655;
export const DRAGON = {
  name: '해룡', file: null, water: true, hp: 14500, gates: [0.68, 0.36], damage: [0.8, 0.5, 0.22], score: 30000, home: 118, enter: 110, see: SEE,
  parts: place([...[['F1', 1.66], ['F2', 1.02], ['B1', -1.52], ['B2', -2.11]].map(([n, z]) => ({ id: `Turret_${n}`, kind: 'main', at: [0, n === 'F2' || n === 'B1' ? 0.95 : 0.78, z], hp: 780, r: 8.5, score: 2500 })), { id: 'Bridge', kind: 'bridge', at: [0, 1.1, -0.1], hp: 1100, r: 8.5, score: 4000 },
    ...pair([[0.5, 0.75, 0.52], [0.55, 0.75, -0.35], [0.5, 0.75, -0.95]], 'Gun', { kind: 'gun', hp: 260, r: 5, score: 1000 }), ...pair([[0.8, 0.42, 0.97], [0.8, 0.42, 0.32], [0.8, 0.42, -0.32], [0.8, 0.42, -0.97]], 'Launcher', { kind: 'launcher', hp: 330, r: 8, score: 2000, shut: true })], SEE),
  wreck: (id) => `Wreck_${id.replace(/^Turret_/, '')}`, front: (d) => (d < 17 ? -74 + d * 1.7 : null),
};
/** 3D 피하기. far = 보스까지, base = 3D에서 내가 나는 높이(하늘 보스는 ALT) */
export const DODGE = { turn: 1.1, time: 12, w: 56, h: 40, far: 270, r: 3.2, stun: 3 };
/** 3D 옆구리 부수기: 배와 나란히 날며 발사구를 쏜다 */
export const STRAFE = { time: 17, far: 170, base: 46, drift: 14, speed: 430, reach: 9 };
/** 물기둥: 물 위에 동그라미가 뜨고 warn초 뒤에 솟는다 */
export const SPOUT = { warn: 1.25, up: 0.55, r: 14 };
