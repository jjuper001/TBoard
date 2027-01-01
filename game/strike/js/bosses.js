// 2~11판 보스의 설계: 모형에서 잰 숫자(forms.js)에 무기의 종류·체력·쏘는 법·움직임·3D 장면을 더한다. DOM 없음
// 돌리는 규칙은 boss.js의 Giant, 그리는 것은 scene.js. 새 보스는 여기에 한 덩어리만 더하면 된다
import { FORMS } from './forms.js?v=a870e0e0';
import { SWING } from './data.js?v=a870e0e0';
export const UNIT = 32.6; const EYE = 330; const ALT = 190;
/** 높이 y에 있는 것이 화면에서 보이는 배율 (나는 높이가 1) */
export const seen = (y) => EYE / (EYE + ALT - y);
/**
 * parts = [이름 규칙, 종류, 체력, 점수, 위에서 안 맞음(shut)]. 규칙에 처음 맞는 줄을 쓰고, 안 맞는 부품은 통째로 몸통에 붙어 있다
 * moves = 위에서 쏘는 법들(모두 함께 돈다). kind = 쏘는 부품(없으면 몸통 at에서), by = 이 부품이 살아 있는 만큼만(다 부서지면 멈춤), gate = 몇 번째 고비부터, act = 함께 하는 동작
 *   torpedo 문마다 어뢰를 떨어뜨려 바다에서 솟게
 *   shoot 부품마다 저마다 연달아 · turns 부품이 돌아가며 부채꼴 · ring 둥글게 · spiral 돌면서 이어서 · pillar 마디마다 차례로 불기둥과 함께 사방으로 · rain 표시가 뜬 뒤 터지는 자리 · ray 광선 · curtain 한 줄로 내려오는 벽(빈틈 둘)
 * rounds = 체력 줄마다의 3D: missile · wall · bars(가르는 광선) · crack(숨은 약점 부수기, view = 어느 쪽을 보이나 L R U(배) F(앞) B(뒤), pick = 부술 것)
 * chain = 끝에서부터 한 칸씩 떨어져 나가는 부품의 종류(설국장갑차의 칸, 지네의 마디). 그 칸의 위쪽 무기나 약점이 다 부서지거나, 몸통이 그만큼 깎이면 끊어진다
 * dive = [이만큼마다, 이만큼 동안] 물속으로 숨었다가 다른 자리에서 솟는다 (문어. 평소에는 몸의 3분의 1이 물에 잠겨 있다)
 * circle = 넓은 터의 제자리에서 우리를 바라보며 싸운다. 땅은 흐르지 않고 우리가 1초에 이만큼씩 둘레를 돈다(보스도 우리 쪽으로 몸을 돌린다). 앞으로 가는 땅 위에서 우리를 보면 뒤로 걷는 것처럼 보이기 때문이다
 * still = 제자리에 서 있고, 우리가 1초에 이만큼(라디안)씩 둘레를 옆으로 돈다 (사용자 요청 2026-12-31). rounds의 orbit = [얼마나, 빠르기] 3D에서도 옆으로 돈다
 * whip = still이지만 우리가 뒤쪽에 가면 몸을 홱 돌리며 앞다리를 휘두른다(WHIP). legs = 체력이 이만큼 남으면 떨어져 나가는 다리 [이름, 비율] (양쪽에 둘씩은 늘 남긴다. 사용자 결정)
 * rail = 우리와 같은 쪽으로 선로를 따라 달리며 칸마다 휜다 (판의 rail)
 * muzzle = 광선이 나오는 포구의 자리 { 부품: [x, y, z] } (모형의 laser_… 자리를 쏘는 동작에서 잰 것)
 * rise = 물속에서 떠오르며 나타난다
 * rounds의 swing = 보스가 도는 대신 우리가 그 초 동안 옆으로 날아간다, eye = 1인칭, until = 약점을 다 부숴야 끝난다 (시간제한 없음)
 * y = 모형의 가운데가 떠 있는 높이, lean = 위에서 볼 때 뒤로 젖힌 만큼, path = 움직임
 */
const CIRCLE = 0.16; // 제자리의 보스 둘레를 우리가 도는 빠르기(1초에 라디안)
const SIDE = 2.05; // 열차의 옆면을 비스듬히 뒤에서 보는 각 (π면 바로 뒤, π/2면 바로 옆)
const S = {
  sea_dragon: {
    name: '해룡', scale: 1.12, y: 14, water: true, hp: 11900, score: 30000, home: 0.62, path: ['sway', 30, 0.42, 0, 0], idle: 'Idle', lock: 'main', gates: [0.68, 0.36],
    parts: [[/^turret_[1-4]$/, 'main', 760, 2500], [/^turret_/, 'gun', 230, 1000], [/^tower$/, 'bridge', 900, 4000], [/^head$/, 'horn', 900, 4000], [/^weak_/, 'weak', 460, 2000, true]],
    moves: [{ do: 'turns', kind: 'main', every: 1.2, fan: 1, more: 1, step: 0.17, speed: 68, color: 'amber', r: 4.4 }, { do: 'shoot', kind: 'gun', burst: 4, gap: 0.13, every: 4.4, speed: 92 }, { do: 'rain', by: 'weak', every: 6, n: 3 }, { do: 'ring', kind: 'bridge', every: 6, n: 20, speed: 56 }, { do: 'fan', kind: 'horn', every: 4.6, fan: 2, step: 0.19, speed: 74 }],
    rise: true, circle: CIRCLE, rounds: ['L', 'R'].map((view) => ({ how: 'crack', view, pick: (p) => (view === 'L' ? p.at[0] > 0 : p.at[0] < 0), act: 'Open', hold: 0.35, swing: SWING.time, eye: true, until: true, far: 150 })),
  },
  red_scorpion: {
    name: '붉은 전갈', still: true, steer: 'tail', barrel: { claw: [0.03, -0.12, 1.9], tail: [0, 0, 1.7] }, scale: 0.86, y: 112, base: 138, walk: 'Walk', muzzle: { claw_l: [2.4, -0.9, 3.96], claw_r: [-2.4, -0.9, 3.96] }, hp: 15600, score: 32000, home: 0.58, path: ['sway', 24, 0.5, 10, 0.31], idle: 'Idle', lock: 'main', gates: [0.67, 0.34],
    parts: [[/^claw_/, 'claw', 1150, 5000], [/^cannon$/, 'tail', 1200, 6000], [/^turret_[1-4]$/, 'main', 520, 2000], [/^turret_/, 'gun', 260, 1000], [/^weak_[12]$/, 'weak', 620, 3000, true]],
    moves: [{ do: 'ray', kind: 'claw', every: 7.5, first: 3, aim: 'down', turn: 0.16, warn: 1.1, hold: 1.7, w: 6, color: 'green', act: 'ClawLaser' }, { do: 'shoot', kind: 'main', burst: 3, gap: 0.16, every: 3.4, speed: 84 }, { do: 'fan', kind: 'tail', every: 4.2, fan: 3, step: 0.16, speed: 72, color: 'amber', r: 4.2, act: 'TailStretch' }, { do: 'shoot', kind: 'gun', burst: 5, gap: 0.12, every: 4.8, speed: 96 }, { do: 'rain', by: 'weak', every: 7, n: 3, gate: 1 }],
    rounds: [{ how: 'bars', saber: 'cannon' }, { how: 'crack', view: 'U', tip: -0.62, saber: 'cannon', base: 52, up: 30, grow: 1.35, twist: [['tail_1', 1.1], ['tail_4', -0.6], ['tail_8', -0.5]], pick: () => true }],
  },
  snow_train: {
    name: '설국장갑차', scale: 1.2, y: 105, base: 132, rail: true, floor: false, hp: 17600, score: 42000, last: 0.8, dwell: 4.6, finale: 6.4, home: 0.3, aims: true, path: ['slide', 40], chain: 'car', idle: 'Idle', lock: 'main', gates: [0.76, 0.52],
    parts: [[/^turret_1$/, 'nose', 900, 4000], [/^turret_(4|7|10|11)$/, 'main', 620, 2200], [/^turret_/, 'gun', 330, 1300], [/^car_/, 'car', 1, 2500], [/^weak_/, 'weak', 120, 1500, true]],
    /* 칸마다 다른 무기 (사용자 요청 2027-01-01 "칸마다 특징이 있어야" "포탑이나 미사일이 더 많이"): [칸, 종류, 모형, 크기, 총신 길이, [x, y, z]들, 체력, 점수]. 모형은 쫄 모형의 포탑을 빌려 얹는다 */
    cars: { engine: '마지막! 거대 기관차', car_8: '기관포 칸', car_7: '미사일 칸', car_6: '레이저 칸', car_5: '대공포 칸', car_4: '곡사포 칸', car_3: '냉기 칸', car_2: '근위 포대 칸' },
    /* 마지막 기관차는 모형을 크고 길게 늘리고(rear 뒤끝, grow 옆·높이·길이) 포탑을 잔뜩 얹는다. 혼자 남으면(alone) 가장 어려운 공격 (사용자 요청 2027-01-01) */
    engine: { node: 'body', at: [0, 0.15, 13.63], grow: [1.75, 1.5, 2.6], rear: 11.13, front: 17.7, hide: 'turret_1', nose: { at: [0, 0.95, 14.02], model: 'snow_train:turret_1', grow: 1.9, len: 1.24 } },
    mounts: [
      [null, 'king', 's9_battleship_turret_2', 2, 1.5, [[0, 1.02, 12.15], [0, 0.98, 16.1]], 1050, 5000],
      [null, 'gatl2', 's4_flak_gun', 1.5, 0.57, [[0.74, 0.86, 12.9], [-0.74, 0.86, 12.9], [0.74, 0.86, 15.1], [-0.74, 0.86, 15.1]], 420, 2000],
      [null, 'rack2', 's4_missile_truck_launcher', 1.7, 0.6, [[0.72, 0.84, 11.6], [-0.72, 0.84, 11.6], [0.7, 0.84, 16.9], [-0.7, 0.84, 16.9]], 420, 2200],
      [null, 'prism2', 's5_hover_tank_turret', 2.1, 1.2, [[0.76, 0.98, 14], [-0.76, 0.98, 14]], 620, 3000],
      ['car_8', 'gatl', 's4_flak_gun', 1.25, 0.5, [[0.5, 0.62, -10.75], [-0.5, 0.62, -10.75]], 260, 1200],
      ['car_7', 'rack', 's4_missile_truck_launcher', 1.45, 0.5, [[0.5, 0.6, -6.95], [-0.5, 0.6, -6.95], [0.5, 0.6, -9.5], [-0.5, 0.6, -9.5]], 240, 1200],
      ['car_6', 'prism', 's5_hover_tank_turret', 1.9, 1.05, [[0.5, 0.72, -4.95], [-0.5, 0.72, -4.95]], 380, 1800],
      ['car_5', 'flak', 's4_flak_gun', 1.35, 0.52, [[0.5, 0.64, 0.05], [-0.5, 0.64, 0.05], [0.5, 0.64, -2.45], [-0.5, 0.64, -2.45]], 240, 1200],
      ['car_4', 'mortar', 's3_howitzer_gun', 1.3, 0.75, [[0.5, 0.72, 2.05], [-0.5, 0.72, 2.05], [0, 0.72, 3.65]], 300, 1500],
      ['car_3', 'frost', 's8_walker_turret', 1.7, 0.7, [[0.5, 0.62, 7.1], [-0.5, 0.62, 7.1], [0.5, 0.62, 4.55], [-0.5, 0.62, 4.55]], 240, 1200],
      ['car_2', 'guard', 's9_battleship_turret_1', 1.35, 0.95, [[0.48, 0.62, 9.05], [-0.48, 0.62, 9.05]], 420, 2000],
    ],
    // 우리와 같은 쪽으로 달리고 우리는 뒤에서 쫓는다(맨 뒤 칸부터). 옆면은 선로가 휘는 쪽으로 살짝 나가서 (사용자 요청 2026-12-31)
    moves: [{ do: 'shoot', kind: 'main', burst: 2, gap: 0.3, every: 4.4, speed: 66, spread: [-0.22, 0, 0.22], color: 'amber', r: 4.4 }, { do: 'shoot', kind: 'gun', burst: 4, gap: 0.13, every: 4.8, speed: 92 }, { do: 'shoot', kind: 'gatl', burst: 9, gap: 0.085, every: 3.4, speed: 106 }, { do: 'rain', kind: 'rack', by: 'rack', every: 3.6, first: 1.5, n: 3 }, { do: 'ray', kind: 'prism', every: 5.6, first: 1.6, aim: 'player', count: 2, turn: 0.13, warn: 1.05, hold: 1.3, w: 5, color: 'cyan' }, { do: 'turns', kind: 'flak', every: 0.95, fan: 1, step: 0.2, speed: 80 }, { do: 'rain', kind: 'mortar', by: 'mortar', every: 3, first: 1.2, n: 4 }, { do: 'spiral', kind: 'frost', every: 3.2, first: 1, hold: 2.1, arms: 3, step: 0.22, beat: 0.16, speed: 58, color: 'blue' }, { do: 'shoot', kind: 'guard', burst: 3, gap: 0.2, every: 2.8, speed: 84, spread: [-0.12, 0.12], color: 'amber', r: 4 }, { do: 'ring', kind: 'nose', every: 4.5, n: 18, speed: 58 }, { do: 'rain', by: 'weak', every: 6.5, n: 4 }, { do: 'curtain', every: 9, first: 6, speed: 52, gate: 1 },
      { alone: true, do: 'shoot', kind: 'king', burst: 3, gap: 0.24, every: 2.9, speed: 76, spread: [-0.26, 0, 0.26], color: 'amber', r: 4.6 }, { alone: true, do: 'shoot', kind: 'gatl2', burst: 9, gap: 0.085, every: 3.4, speed: 110 }, { alone: true, do: 'rain', kind: 'rack2', by: 'rack2', every: 3.4, first: 1.2, n: 5 }, { alone: true, do: 'ray', kind: 'prism2', every: 6.4, first: 3, aim: 'player', count: 2, turn: 0.2, warn: 1.1, hold: 1.7, w: 6, color: 'violet' }, { alone: true, do: 'spiral', kind: 'nose', every: 7.5, first: 5, hold: 2.6, arms: 5, step: 0.17, beat: 0.15, speed: 60, color: 'blue' }, { alone: true, do: 'ram', every: 9.5, first: 7 }, { alone: true, do: 'curtain', every: 11, first: 9.5, speed: 58 }],
    rounds: [{ how: 'crack', view: 'L', turn: -SIDE, pick: (p) => p.at[0] > 0, slide: 1, zoom: 2.2, swing: 1.3 }, { how: 'crack', view: 'R', turn: SIDE, pick: (p) => p.at[0] < 0, slide: 1, zoom: 2.2, swing: 1.3 }],
  },
  titan: {
    name: '거신', scale: 0.56, y: 98, lean: -0.62, still: true, steer: 'arm', base: 158, hp: 17800, score: 38000, home: 0.36, top: 134, path: ['sway', 0, 0.36, 0, 0.5], idle: 'Idle', lock: 'fist', gates: [0.7, 0.38],
    parts: [[/^forearm_/, 'fist', 1400, 6000], [/^pad_/, 'main', 900, 3500], [/^chimney_/, 'gun', 520, 2000], [/^head$/, 'head', 900, 4500], [/^weak_/, 'weak', 1500, 8000, true]],
    moves: [{ do: 'shoot', kind: 'fist', burst: 6, gap: 0.11, every: 3.1, speed: 96, act: 'Fire' }, { do: 'turns', kind: 'main', every: 1.9, fan: 2, more: 1, step: 0.2, speed: 64, color: 'amber', r: 4.2 }, { do: 'rain', kind: 'gun', by: 'gun', every: 5.4, n: 4 }, { do: 'spiral', at: [0, 3], every: 9, first: 5, hold: 2.6, arms: 3, step: 0.21, beat: 0.12, speed: 62, by: 'weak', gate: 1 }, { do: 'ray', kind: 'head', every: 8, first: 6, aim: 'player', turn: 0.2, warn: 1.1, hold: 1.4, w: 6, color: 'cyan' }],
    rounds: [{ how: 'missile', act: 'Fire', swing: 1, orbit: [1.5, 0.45] }, { how: 'crack', view: 'F', pick: () => true, act: 'OpenCover', hold: 0.5, far: 150, swing: 1.4, orbit: [0.6, 0.7] }],
  },
  iron_spider: {
    name: '무쇠 거미', still: 0.36, whip: true, stride: 1.7, legs: [['leg_3', 0.87], ['leg_6', 0.6], ['leg_2', 0.45], ['leg_7', 0.2]], scale: 0.72, y: 66, base: 128, walk: 'Walk', hp: 15400, score: 40000, home: 0.55, path: ['weave', 40, 0.55, 26, 0.41], idle: 'Idle', lock: 'main', gates: [0.67, 0.34], burst: 'poison',
    parts: [[/^turret_1[1-5]$/, 'main', 620, 2400], [/^turret_(9|10)$/, 'eye', 480, 2000], [/^turret_/, 'gun', 330, 1400], [/^weak_/, 'weak', 1500, 8000, true]],
    moves: [{ do: 'shoot', kind: 'gun', burst: 3, gap: 0.16, every: 4.2, speed: 82 }, { do: 'ring', kind: 'eye', every: 4.4, n: 14, speed: 60, color: 'amber' }, { do: 'rain', by: 'weak', every: 4.8, n: 2, stay: 1.8, r: 15 }, { do: 'turns', kind: 'main', every: 1.5, fan: 2, step: 0.18, speed: 70 }, { do: 'spiral', at: [0, 0], every: 8, first: 5, hold: 2.4, arms: 4, step: 0.17, beat: 0.14, speed: 58, gate: 1 }],
    rounds: [{ how: 'belly', eye: true, until: true, far: 225 }, { how: 'belly', eye: true, until: true, far: 225, last: true }],
  },
  sky_whale: {
    name: '하늘 고래', scale: 0.6, y: 168, sky: true, hp: 13200, score: 42000, home: 0.52, path: ['sway', 26, 0.36, 8, 0.23], idle: 'Idle', lock: 'main', gates: [0.67, 0.34], burst: 'bomb',
    parts: [[/^turret_(1|2|15|16)$/, 'main', 760, 2800], [/^turret_/, 'gun', 250, 1100], [/^weak_[1-4]$/, 'door', 420, 2500, true], [/^weak_/, 'engine', 760, 4000, true]],
    moves: [{ do: 'shoot', kind: 'gun', burst: 2, gap: 0.18, every: 6.2, speed: 80 }, { do: 'turns', kind: 'main', every: 1.3, fan: 1, more: 1, step: 0.16, speed: 72, color: 'amber', r: 4.4 }, { do: 'torpedo', by: 'door', every: 6.5, first: 2.5, act: 'OpenDoors' }, { do: 'rain', every: 8, n: 3, gate: 1 }, { do: 'ray', at: [0, 3.8], every: 10, first: 6, aim: 'player', turn: 0.22, warn: 1.3, hold: 1.9, w: 11, color: 'cyan', act: 'OpenMouth' }, { do: 'pull', every: 10, first: 4.6, hold: 1.6, force: 46 }, { do: 'ring', at: [0, 2], every: 6, n: 22, speed: 56, gate: 1 }],
    rounds: [{ how: 'crack', view: 'U', pick: (p) => p.kind === 'door', act: 'OpenDoors', hold: 1.4 }, { how: 'bars', act: 'OpenMouth' }],
  },
  lava_centipede: {
    name: '용암 지네', circle: CIRCLE, stride: 2.1, scale: 1, y: 52, base: 124, walk: 'Walk', hp: 18200, score: 44000, home: 0.4, path: ['weave', 46, 0.52, 34, 0.33], chain: 'seg', idle: 'Idle', lock: 'seg', gates: [0.67, 0.34], burst: 'fire',
    parts: [[/^seg_/, 'seg', 1, 2000], [/^jaw_/, 'jaw', 700, 3500], [/^weak_/, 'weak', 240, 1300, true]],
    moves: [{ do: 'shoot', kind: 'seg', burst: 2, gap: 0.2, every: 5, speed: 80 }, { do: 'pillar', kind: 'seg', every: 8.5, first: 2.5, n: 6, speed: 62, act: 'FirePillar' }, { do: 'rain', by: 'weak', every: 5.2, n: 4 }, { do: 'fan', kind: 'jaw', every: 3.6, fan: 2, step: 0.15, speed: 88 }, { do: 'curtain', every: 8, first: 5, speed: 56 }, { do: 'spiral', at: [0, 4], every: 9, first: 7, hold: 2.6, arms: 3, step: 0.24, beat: 0.11, speed: 66, color: 'amber', gate: 1 }],
    rounds: [{ how: 'crack', view: 'L', pick: (p) => p.at[0] > 0, slide: 0.5, zoom: 1.9, far: 180 }, { how: 'crack', view: 'R', pick: (p) => p.at[0] < 0, slide: 0.5, zoom: 1.9, far: 180 }],
  },
  storm_octopus: {
    name: '폭풍 문어', circle: CIRCLE, barrel: { tip: [0, 0, 0.88] }, scale: 0.6, y: 16, dive: [13, 3.4], muzzle: { tip_1: [4.83, 1.45, 7.12], tip_2: [6.21, 1.8, 5.77], tip_3: [6.1, 1.98, -4.86], tip_4: [5.77, 2.19, -5.74], tip_5: [-5.37, 1.97, 6.47], tip_6: [-5.99, 1.71, 6.1], tip_7: [-6.54, 1.46, -4.18], tip_8: [-5.64, 1.3, -5.44] }, water: true, hp: 19500, score: 48000, home: 0.6, path: ['sway', 22, 0.4, 14, 0.29], idle: 'Idle', lock: 'eye', gates: [0.67, 0.34], burst: 'bolt',
    parts: [[/^tip_/, 'tip', 620, 2600], [/^eye_/, 'eye', 1000, 5000], [/^weak_/, 'weak', 640, 3500, true]],
    moves: [{ do: 'ray', kind: 'tip', every: 8.5, first: 3, aim: 'down', count: 3, turn: 0.18, warn: 1.2, hold: 1.7, w: 5, color: 'cyan', act: 'TipLaser' }, { do: 'fan', kind: 'eye', every: 2.8, fan: 2, more: 1, step: 0.16, speed: 76 }, { do: 'rain', every: 4.2, n: 5, act: 'Slam' }, { do: 'spiral', at: [0, 0], every: 7, first: 4, hold: 2.6, arms: 4, step: 0.19, beat: 0.13, speed: 58, by: 'weak' }, { do: 'curtain', every: 10, first: 8, speed: 54, gate: 1 }],
    rounds: [{ how: 'bars', act: 'TipLaser' }, { how: 'crack', view: 'U', pick: () => true, far: 160 }],
  },
  black_knight: {
    name: '흑기사', model: 'black_knight_jet', deep: 'black_knight', scale: 0.68, y: 186, sky: true, hp: 16900, score: 52000, home: 0.5, path: ['dash', 52, 0.85, 22, 0.57], idle: 'Idle', lock: 'pod', gates: [0.72, 0.44, 0.2],
    parts: [[/^pod_/, 'pod', 1100, 5000], [/^wing_/, 'main', 1300, 5000], [/^nose$/, 'nose', 900, 4000], [/^canopy$/, 'canopy', 900, 5000], [/^fin_/, 'gun', 520, 2500]],
    hidden: { model: 'black_knight', re: /^weak_/, kind: 'weak', hp: 620, score: 4000 },
    moves: [{ do: 'shoot', kind: 'nose', burst: 7, gap: 0.09, every: 2.6, speed: 104 }, { do: 'shoot', kind: 'main', burst: 3, gap: 0.22, every: 3, speed: 70, spread: [-0.3, -0.1, 0.1, 0.3], color: 'amber', act: 'Missiles' }, { do: 'ring', kind: 'gun', every: 5, n: 14, speed: 62 }, { do: 'ray', at: [0, 0], every: 7, first: 5, aim: 'player', count: 2, turn: 0.26, warn: 1, hold: 1.2, w: 6, color: 'violet', by: 'weak' }, { do: 'spiral', at: [0, 0], every: 8, first: 4, hold: 3, arms: 5, step: 0.16, beat: 0.15, speed: 62, gate: 2 }, { do: 'curtain', every: 9, first: 7, speed: 60, gate: 1 }],
    rounds: [{ how: 'bars', act: 'Slash' }, { how: 'crack', view: 'B', pick: () => true, far: 130 }, { how: 'bars', act: 'Slash', fierce: true }], deepScale: 1.05,
  },
  sky_heart: {
    name: '천공의 심장', muzzle: { eye: [0, 1.19, 0.95], ...Object.fromEntries([[2.46, 5.94], [5.94, 2.46], [5.94, -2.46], [2.46, -5.94], [-2.46, -5.94], [-5.94, -2.46], [-5.94, 2.46], [-2.46, 5.94]].map(([x, z], i) => [`lance_${i + 1}`, [x, 0.48, z]])) }, scale: 0.44, y: 170, sky: true, hp: 19100, score: 80000, home: 0.5, path: ['spin', 10, 0.3, 6, 0.21], idle: 'Idle', lock: 'main', gates: [0.76, 0.52, 0.26], burst: 'meteor',
    parts: [[/^lance_/, 'lance', 620, 2600], [/^pod_/, 'main', 700, 2800], [/^turret_/, 'gun', 420, 1800], [/^eye$/, 'eye', 2600, 12000], [/^weak_5$/, 'core', 2200, 12000, true], [/^weak_/, 'weak', 700, 4000, true]],
    moves: [{ do: 'shoot', kind: 'gun', burst: 2, gap: 0.2, every: 4.4, speed: 80 }, { do: 'turns', kind: 'main', every: 0.95, fan: 1, more: 1, step: 0.18, speed: 74, color: 'amber' }, { do: 'ray', kind: 'lance', every: 9, first: 4, aim: 'out', count: 8, turn: 0.2, warn: 1.4, hold: 2, w: 4.5, color: 'cyan', by: 'weak', act: 'Barrage' }, { do: 'ring', kind: 'eye', every: 3.8, n: 20, speed: 60 }, { do: 'rain', every: 6, n: 5, gate: 1 }, { do: 'spiral', kind: 'eye', every: 8, first: 5, hold: 3.4, arms: 5, step: 0.15, beat: 0.13, speed: 60, gate: 1 }, { do: 'ray', kind: 'eye', every: 8, first: 6, aim: 'player', turn: 0.24, warn: 1.2, hold: 1.8, w: 9, color: 'violet', gate: 2 }],
    rounds: [{ how: 'crack', view: 'U', pick: (p) => p.kind === 'weak' }, { how: 'bars', fierce: true, act: 'Barrage' }, { how: 'crack', view: 'U', pick: (p) => p.kind === 'core', far: 150 }],
  },
};
const turnOf = { L: -Math.PI / 2, R: Math.PI / 2, U: 0, F: 0, B: Math.PI };
/** 부품 목록: 모형의 자리(at) 그대로. 화면 자리는 boss.js가 높이와 기울기를 보고 정한다 */
function make(id, s) {
  let form = FORMS[s.model ?? id]; if (s.engine) form = { ...form, size: [form.size[0], [form.size[1][0], form.size[1][1], s.engine.front]] }; const parts = []; const pickOf = (f, list, extra = {}) => { for (const [name, [x, y, z, r, on]] of Object.entries(f.parts)) { const k = list.find(([re]) => re.test(name)); if (k) parts.push({ id: name, kind: k[1], hp: k[2], score: k[3], shut: !!k[4], at: [x, y, z], size: r, on, ...extra }); } };
  pickOf(form, s.parts); if (s.engine) Object.assign(parts.find((p) => p.kind === 'nose'), s.engine.nose, { lone: true }); if (s.aims) for (const p of parts) if (p.id.startsWith('turret_')) p.len ??= { turret_1: 0.65, turret_11: 0.95, turret_12: 0.68, turret_13: 0.68 }[p.id] ?? 0.85; for (const [on, kind, model, grow, len, list, hp, score] of s.mounts ?? []) list.forEach((at, i) => parts.push({ id: `${kind}_${on}_${i}`, kind, hp, score, shut: false, at, size: 0.42, on: on ?? undefined, lone: !on, model: `foes:${model}`, grow, len })); if (s.hidden) pickOf(FORMS[s.hidden.model], [[s.hidden.re, s.hidden.kind, s.hidden.hp, s.hidden.score, true]], { deep: true });
  return { burst: 'water', lean: 0, enter: 130, damage: [0.8, 0.5, 0.22], ...s, id, form, file: s.model ?? id, parts, wreck: (n) => `wreck_${n}`, rounds: s.rounds.map((r) => ({ far: 170, hold: 0, ...r, turn: r.turn ?? turnOf[r.view] ?? 0, tip: r.tip ?? (r.view === 'U' ? -1.35 : 0) })) };
}
export const GIANTS = Object.fromEntries(Object.entries(S).map(([k, s]) => [k, make(k, s)]));
