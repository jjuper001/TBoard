// 달려라, 모찌! 숫자 모음. 길이는 화면 단위, 시간은 초. 땅 높이 = 0, 위로 갈수록 +
export const STEP = 1 / 60;
export const SPEED = { start: 330, more: 3.2, max: 620 };           // 처음 빠르기, 1초마다 빨라지는 정도, 한도
export const JUMP = { gravity: 2500, first: 850, again: 760, fall: -1100 }; // again = 공중에서 한 번 더, fall = 공중에서 미끄럼틀(빨리 내려오기)
export const BODY = { half: 13, tall: 46, low: 20, hand: 56 };       // 몸 반폭, 키, 미끄러질 때 키, 손이 닿는 높이
export const HP = { max: 100, drain: 2.1, drainMore: 0.012, hit: 16, fall: 22, potion: 30 }; // drain = 1초마다 줄어드는 체력 (시간이 갈수록 drainMore씩 더)
export const SAFE = 1.4;                                             // 부딪힌 뒤 안 맞는 시간
export const FEVER = { need: 70, sec: 5, speed: 1.55 };              // 별사탕을 모으면 달빛 질주
export const POWER = { magnet: { sec: 7, name: '자석' }, giant: { sec: 5, name: '왕떡' }, turbo: { sec: 3, name: '번개 질주' } };
export const STAGE_SEC = 32;
export const STAGES = [
  { name: '봄 들판', sky: ['#8fd8ff', '#e6f9ff'], far: '#a9dcb5', mid: '#7cc68d', ground: '#7a5238', top: '#69c25a', deco: 'flower' },
  { name: '노을 마을', sky: ['#ff9f7a', '#ffe3b0'], far: '#d98a86', mid: '#a9606f', ground: '#6d4650', top: '#e0905a', deco: 'house' },
  { name: '달빛 시장', sky: ['#1c1f4f', '#5a4a9a'], far: '#34336f', mid: '#28265a', ground: '#3b2f5e', top: '#7d6bd6', deco: 'lamp' },
  { name: '눈꽃 고개', sky: ['#a8c8f0', '#f4faff'], far: '#c4d8ee', mid: '#9fbcdc', ground: '#7088a8', top: '#ffffff', deco: 'pine' },
  { name: '구름 나라', sky: ['#7aa8ff', '#ffd6f2'], far: '#ffffff', mid: '#ffe9f7', ground: '#b9a6e8', top: '#ffffff', deco: 'cloud' },
];
/** 떡 친구들. 능력은 하나씩 */
export const HEROES = {
  mochi: { name: '모찌', desc: '말랑말랑 기본기가 좋아요. 부딪혀도 덜 아파요', body: '#fff7ee', cheek: '#ffb3b3', dust: '#f3e2cf', hit: 0.7 },
  ssuk: { name: '쑥떡', desc: '쑥쑥 힘이 나요. 체력이 25% 많아요', body: '#8cc27a', cheek: '#5d9a58', dust: '#cfe8bd', hp: 1.25 },
  injeol: { name: '인절미', desc: '콩고물을 날리며 공중에서 두 번 더 뛰어요', body: '#e9c27c', cheek: '#c98d3e', dust: '#f6e0ac', jumps: 3 },
  pat: { name: '팥떡', desc: '자석이 두 배로 오래가고, 처음부터 별사탕을 끌어당겨요', body: '#8d4a56', cheek: '#e08a8a', dust: '#c98a92', magnet: 2, pull: 70 },
  rainbow: { name: '무지개떡', desc: '달빛 질주가 빨리 차고 2초 더 달려요', body: '#ffd1e6', cheek: '#ff8fb8', dust: '#bfe6ff', fever: 0.75, feverSec: 2, stripes: ['#ffb3c7', '#ffe59a', '#b8ecc0', '#b6d9ff'] },
  honey: { name: '꿀떡', desc: '꿀단지를 먹으면 체력이 절반 더 차요', body: '#ffb84d', cheek: '#ff7b54', dust: '#ffe2a0', potion: 1.5 },
};
