// 판타지 런 숫자 모음. 길이는 화면 단위, 시간은 초. 땅 높이 = 0, 위로 갈수록 +
import { HEROES as CAST } from '../../survivor/js/data.js?v=9b343815';

export const STEP = 1 / 60;
export const SPEED = { start: 330, more: 3.2, max: 620 };           // 처음 빠르기, 1초 달릴 때마다 빨라지는 정도, 한도
/** 빠르기는 달린 거리로 정한다 → 같은 길이면 누가 어떻게 달려도 길과 박자가 같다 (같이 달리기) */
const FULL = (SPEED.max ** 2 - SPEED.start ** 2) / (2 * SPEED.more); // 가장 빨라지는 자리
export const speedAt = (x) => (x >= FULL ? SPEED.max : Math.sqrt(SPEED.start ** 2 + 2 * SPEED.more * Math.max(0, x)));
/** 한 번도 안 부딪히고 달렸을 때 그 자리에 오는 시각(초). 배경과 구간의 어려움에 쓴다 */
export const timeAt = (x) => (speedAt(x) - SPEED.start) / SPEED.more + Math.max(0, x - FULL) / SPEED.max;
export const JUMP = { gravity: 2500, first: 850, again: 760, fall: -1100 }; // again = 공중에서 한 번 더, fall = 공중에서 미끄러지기(빨리 내려오기)
export const BODY = { half: 13, tall: 46, low: 20, hand: 56 };       // 몸 반폭, 키, 미끄러질 때 키, 손이 닿는 높이
export const HP = { max: 100, drain: 2.1, drainMore: 0.012, hit: 16, fall: 22, potion: 30 }; // drain = 1초마다 줄어드는 체력 (시간이 갈수록 drainMore씩 더)
export const SAFE = 1.4;                                             // 부딪힌 뒤 안 맞는 시간
export const FEVER = { need: 125, sec: 5, speed: 1.55 };              // 마나석을 모으면 달빛 질주
export const POWER = { magnet: { sec: 7, name: '자석 반지' }, giant: { sec: 5, name: '거인의 힘' }, turbo: { sec: 3, name: '바람 장화' } };
export const STAGE_SEC = 32;
/** tile = 땅 그림, deco = 길가의 그림들 [이름, 크기], far = 먼 풍경 모양 */
export const STAGES = [
  { name: '달빛 숲', sky: ['#0b1030', '#35508a'], far: '#1b2a55', mid: '#152043', edge: '#7fd06a', shade: 'rgba(8,14,40,.42)', tile: ['g0', 'g1', 'g2', 'g4'], deco: [['d0', 3.4], ['d2', 3.4], ['d7', 1.8], ['d1', 3], ['d3', 1.8]], view: 'trees' },
  { name: '붉은 사막', sky: ['#2a0f33', '#d0603a'], far: '#6a2a3c', mid: '#451c30', edge: '#f0c070', shade: 'rgba(60,14,20,.34)', tile: ['sand1', 'sand2', 'sand3', 'sand4'], deco: [['e0', 1.9], ['e2', 2.2], ['e3', 2.3], ['e5', 2.3], ['e4', 2.2]], view: 'dunes' },
  { name: '안개 호수', sky: ['#06222f', '#3f8f96'], far: '#1a4a58', mid: '#113641', edge: '#9fe8dc', shade: 'rgba(4,30,44,.4)', tile: ['g3', 'g1', 'g5', 'g2'], deco: [['l0', 3.2], ['d7', 1.8], ['l1', 2], ['l2', 2], ['d0', 3]], view: 'trees' },
  { name: '서리 산', sky: ['#0f1c46', '#88a8dc'], far: '#4a639c', mid: '#33487c', edge: '#ffffff', shade: 'rgba(20,40,96,.34)', tile: ['snow0', 'snow1', 'snow2', 'snow3'], deco: [['n0', 3.4], ['n1', 3.4], ['n2', 1.9], ['n4', 1.9]], view: 'peaks' },
  { name: '마왕의 성', sky: ['#12061f', '#6b1f4e'], far: '#2b1038', mid: '#1d0a28', edge: '#c06bff', shade: 'rgba(26,6,40,.42)', tile: ['rock0', 'rock1', 'rock2', 'rock3'], deco: [['m0', 3], ['m3', 2.3], ['m2', 2.3], ['d4', 2], ['m1', 2]], view: 'castle' },
];

/** 판타지 서바이벌과 같은 캐릭터. 능력은 하나씩 (hit 덜 아픔 · hp 체력 · jumps 뛰는 횟수 · pull 마나석 끌어당김 · long 아이템 시간 · fever/feverSec 달빛 질주 · potion 고기) */
const RUNNERS = {
  leon: { desc: '단단한 검사. 부딪혀도 30% 덜 아파요', hit: 0.7 },
  bron: { desc: '튼튼한 드워프. 체력이 25% 많아요', hp: 1.25 },
  sera: { desc: '빛의 축복. 고기를 먹으면 체력이 절반 더 차요', potion: 1.5 },
  volt: { desc: '우렁찬 천둥 기사. 거인의 힘이 두 배로 오래가요', long: { giant: 2 } },
  kain: { desc: '날렵한 도적. 공중에서 두 번 더 뛰어요', jumps: 3 },
  morga: { desc: '밤의 수확자. 마나석을 넓게 끌어당겨요', pull: 90 },
  toxi: { desc: '독 암살자. 자석 반지가 두 배로 오래가요', long: { magnet: 2 }, pull: 40 },
  silvi: { desc: '숲의 궁수. 바람 장화를 신으면 두 배로 오래 달려요', long: { turbo: 2 } },
  iris: { desc: '견습 마법사. 달빛 질주가 25% 빨리 차요', fever: 0.75 },
  elio: { desc: '떠돌이 사서. 모든 아이템이 40% 오래가요', long: { magnet: 1.4, giant: 1.4, turbo: 1.4 } },
  igni: { desc: '불꽃 술사. 달빛 질주를 2.5초 더 달려요', feverSec: 2.5 },
  yuki: { desc: '서리 무녀. 체력이 15% 많고 15% 덜 아파요', hp: 1.15, hit: 0.85 },
};
export const HEROES = Object.fromEntries(Object.entries(RUNNERS).map(([id, r]) => [id, { name: CAST[id].name, job: CAST[id].job, ...r }]));
export const DEFAULT_HERO = 'leon';
