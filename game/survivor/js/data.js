// 판타지 서바이벌: 캐릭터·무기·보조 아이템·몬스터·시간표. 규칙(game.js)과 화면이 같이 읽는다. DOM 없음

export const MAX_LEVEL = 8;      // 무기 최고 레벨
/**
 * 쓰러진 친구 일으키기 (사용자 요청 2026-12-27). base = 처음 걸리는 초, 일으켜질 때마다 횟수가 1 쌓여 more초씩 길어진다(횟수는 max까지).
 * 쓰러지지 않고 rest초를 버틸 때마다 횟수가 1 줄어든다
 */
// team = 옆에 선 사람이 하나 늘 때마다 더 빨라지는 비율 (사용자 요청 2026-12-27, 봇도 센다)
export const REVIVE = { base: 3, more: 2, max: 6, rest: 60, team: 0.2 };
export const reviveTime = (count) => REVIVE.base + REVIVE.more * Math.min(count, REVIVE.max);
export const WALK = 112;       // 사람이 1초에 걷는 거리
export const SLOTS = 6;          // 무기·보조 아이템을 각각 몇 개까지 들 수 있나
export const GAME_SECONDS = 900; // 15분에 마지막 보스

/** 능력치 기본값. 1은 100%, 0은 더하기 */
export const BASE_STATS = {
  maxHp: 100, regen: 0, armor: 0, move: 1, might: 1, area: 1, speed: 1, duration: 1, cooldown: 1, amount: 0, magnet: 1, luck: 1, growth: 1, shield: 0,
};
export const STAT_NAMES = {
  maxHp: '최대 체력', regen: '초당 회복', armor: '방어', move: '이동 속도', might: '피해', area: '범위', speed: '투사체 속도',
  duration: '지속 시간', cooldown: '재사용 시간', amount: '개수', magnet: '줍는 거리', luck: '행운', growth: '경험치', shield: '쉴드',
};
const FLAT = new Set(['maxHp', 'regen', 'armor', 'amount', 'shield']);
export const statText = (key, v) => `${STAT_NAMES[key]} ${v > 0 ? '+' : '−'}${FLAT.has(key) ? Math.abs(v) : `${Math.round(Math.abs(v) * 100)}%`}`;

/**
 * 직업과 더블 클릭 스킬 (사용자 요청 2026-12-25). 보스 기술을 피하는 데 쓰는 것이라 모두 피하는 움직임이나 무적이 있어야 한다. dist = 가는 거리(16 = 1m), time = 걸리는 초
 * dash 대시: 가는 동안 아무것도 안 맞음 / jump 점프: 몬스터와 땅 위의 것, 보스 기술을 넘음(날아오는 탄에는 맞음) / blink 점멸: 바로 옮겨 감
 */
export const SKILL_COOLDOWN = 30;
/** 기술을 연달아 쓸 수 있는 횟수: 레벨 50마다 하나씩 는다 (사용자 요청 2026-12-26 "50랩 마다 돌진 큐가 하나씩") */
export const CHARGE_LEVELS = 50;
export const chargesAt = (level) => 1 + Math.floor(level / CHARGE_LEVELS);
/** 레벨이 하나 오를 때마다 직업별로 아주 조금씩 (사용자 요청 2026-12-26 "정말 조금씩"): 전사 체력·방어·재생, 도적 이동 속도, 마법사 쉴드 */
export const GROWTH = { warrior: { maxHp: 0.6, armor: 0.02, regen: 0.004 }, rogue: { move: 0.0015 }, mage: { shield: 0.5 } };
export const GROWTH_TEXT = { warrior: '체력·방어·초당 회복', rogue: '이동 속도', mage: '피해를 대신 막는 쉴드' };
/** 쉴드: 맞지 않고 wait초가 지나면 fill초 동안 다시 찬다 */
export const SHIELD = { wait: 6, fill: 4 };
export const CLASSES = {
  warrior: { name: '전사', icon: '🛡️', skill: { kind: 'dash', name: '무적 대시', icon: '💨', dist: 170, time: 0.32, desc: '달리던 방향으로 돌진해요. 그동안 맞지 않아요' } },
  rogue: { name: '도적', icon: '🗡️', skill: { kind: 'jump', name: '점프', icon: '🤸', dist: 210, time: 0.6, desc: '달리던 방향으로 몬스터와 보스 기술을 뛰어넘어요. 날아오는 탄에는 맞아요' } },
  mage: { name: '마법사', icon: '🔮', skill: { kind: 'blink', name: '점멸', icon: '✨', dist: 260, time: 0, desc: '달리던 방향으로 멀리 순간 이동해요' } },
};

/**
 * 더한 기술 (사용자 요청 2026-12-25 "케릭터랑 기술도 많이 추가해줘"). kind·dist·time은 위와 같고 stay = 제자리, fx = skillfx.js의 효과, guard = 무적 초
 * 캐릭터에 skill이 적혀 있으면 직업의 기본 기술 대신 이것을 쓴다
 */
export const SKILLS = {
  charge: { kind: 'dash', name: '방패 돌진', icon: '🐂', dist: 230, time: 0.42, fx: 'charge', desc: '맞지 않고 돌진하며 앞의 몬스터를 들이받아요' },
  quake: { kind: 'jump', name: '대지 강타', icon: '🌋', dist: 130, time: 0.5, fx: 'quake', desc: '뛰어올라 내려찍어요. 둘레가 다치고 느려져요' },
  whirl: { kind: 'dash', name: '회전 베기', icon: '🌀', dist: 200, time: 0.8, fx: 'whirl', desc: '맞지 않고 빙글빙글 돌며 둘레를 계속 베어요' },
  guard: { kind: 'stay', name: '수호의 함성', icon: '📣', dist: 0, time: 0, guard: 2.5, fx: 'guard', desc: '둘레를 밀쳐 내고 2.5초 동안 맞지 않아요' },
  shadow: { kind: 'blink', name: '그림자 습격', icon: '🌑', dist: 190, time: 0, fx: 'shadow', desc: '순간 이동한 자리에서 단검을 사방으로 던져요' },
  bombs: { kind: 'jump', name: '폭탄 구르기', icon: '🧨', dist: 190, time: 0.5, fx: 'bombs', desc: '뛰어넘으며 폭탄 세 개를 떨어뜨려요' },
  smoke: { kind: 'jump', name: '독 연막', icon: '☁️', dist: 200, time: 0.5, fx: 'smoke', desc: '뛰어 빠져나가며 독 연기를 남겨요' },
  fan: { kind: 'jump', name: '칼날 꽃', icon: '🌸', dist: 180, time: 0.6, fx: 'fan', desc: '뛰어오를 때와 내릴 때 칼날이 사방으로 피어나요' },
};

/**
 * 지역 (사용자 요청 2026-12-25). patch = 느려지는 땅: cell 칸 크기마다 chance 확률로 하나, 반지름 r, slow = 걷는 빠르기(나는 몬스터·보스와 스킬은 그대로)
 * 고르지 않고 무작위로 나온다: 혼자 하기·함께 버티기는 차례로(TOUR), 겨루기는 한 땅에 이어서(MIX)
 */
export const MAPS = {
  forest: { name: '풀숲', mark: '🌿' },
  desert: { name: '사막', mark: '🏜️', patch: { cell: 460, chance: 0.6, r: [60, 120], shift: 110, slow: 0.55 } },
  lake: { name: '호수', mark: '🌊', patch: { cell: 620, chance: 0.75, r: [120, 230], shift: 90, slow: 0.65 } },
  snow: { name: '설산', mark: '❄️', patch: { cell: 520, chance: 0.6, r: [70, 150], shift: 110, slow: 0.7 } },
  rock: { name: '돌산', mark: '⛰️', patch: { cell: 440, chance: 0.6, r: [50, 105], shift: 100, slow: 0.65 } },
  // 실내 (사용자 요청 2026-12-27): 무너진 바닥, 고인 늪이 느려지는 곳
  castle: { name: '성 내부', mark: '🏰', patch: { cell: 460, chance: 0.6, r: [55, 105], shift: 100, slow: 0.7 } },
  dungeon: { name: '지하 던전', mark: '🗝️', patch: { cell: 470, chance: 0.6, r: [55, 115], shift: 100, slow: 0.6 } },
};
/**
 * 기물 (사용자 요청 2026-12-26). cell 크기의 칸마다 많아야 한 무리. chance = 그 칸에 나올 확률, n = 몇 개, r = 막는 반지름, gap = 무리 사이 거리
 * hp = 몇 번 때리면 부서지는가(없으면 보스만 부순다), drop = 부서지면 나오는 것과 확률. gap(바깥) = 한 번 맞고 다시 맞을 때까지 초, spring = 샘이 채우는 체력의 비율
 */
export const PROPS = {
  cell: 240, clear: 150, gap: 0.16, spring: 0.3,
  kinds: {
    wall: { chance: 0.13, n: [3, 5], r: 15 }, // 지역마다 모습이 다르고(propfx.js) 모양은 props.js의 SHAPES. n은 한 줄짜리의 길이
    statue: { chance: 0.1, n: [1, 1], r: 17 },
    tree: { chance: 0.27, n: [1, 3], r: 13, gap: 52, hp: 4, drop: { apple: 0.14, gems: 0.16, vacuum: 0.03 } },
    crate: { chance: 0.13, n: [1, 2], r: 13, gap: 34, hp: 2, drop: { apple: 0.3, meat: 0.12, vacuum: 0.16, bomb: 0.05, gems: 0.37 } },
    spring: { chance: 0.025, n: [1, 1], r: 16 },
  },
};
/** 겨루기 땅: 지역 하나의 크기, 경계가 강일 확률, 강·수풀 폭의 절반과 그 안에서의 빠르기 */
export const MIX = { cell: 1250, river: 0.55, riverHalf: 46, bushHalf: 40, riverSlow: 0.65, bushSlow: 0.85 };
/** 지역 넘어가기: first초에 첫 특별 스테이지, 그 뒤로 every초마다. 못 깨면 retry초 뒤 다시. 깨면 heal만큼 회복, 다음 것까지 적어도 rest초. 보스와 싸우는 동안에는 열리지도 넘어가지도 않고, 잡고 나서 after초 뒤에 */
export const TOUR = { first: 80, every: 120, retry: 35, rest: 60, heal: 0.3, after: 3 };
/** 특별 스테이지. sec = 제한 시간, need = 채울 것 (hunt는 지역마다 more씩 늘고 사람 수를 따라 많아진다) */
export const MISSIONS = {
  hunt: { icon: '⚔️', name: '토벌', sec: 45, need: 45, more: 20, say: (n) => `몬스터 ${n}마리를 잡으세요` },
  hold: { icon: '🔯', name: '마법진', sec: 45, need: 12, r: 78, say: (n) => `마법진 안에서 ${n}초 버티세요` },
  break: { icon: '💎', name: '수정', sec: 50, need: 3, away: [190, 330], say: (n) => `수정 ${n}개를 부수세요` },
  collect: { icon: '⭐', name: '별 조각', sec: 45, need: 6, away: [180, 420], say: (n) => `별 조각 ${n}개를 모으세요` },
};

/** 전멸 아이템(🔮)을 먹으면 나가는 직업별 필살기 (사용자 요청 2026-12-25). sec = 이어지는 시간, 그동안 무적. 색은 캐릭터의 처음 무기에서 (ultimate.js·ultfx.js) */
export const ULTS = { warrior: { name: '윈드밀!', sec: 2 }, rogue: { name: '그림자 난무!', sec: 1.7 }, mage: { name: '대마법진!', sec: 2.6 } };
export const ULT_COLOR = { whip: '255,90,110', axe: '255,170,80', aura: '255,225,120', bolt: '140,190,255', spear: '190,215,255', hammer: '255,150,70', knife: '225,235,255', scythe: '190,120,255', poison: '130,255,110', mine: '255,140,60', bow: '170,255,120', wand: '240,130,255', book: '110,160,255', fire: '255,130,40', ice: '130,225,255', beam: '255,120,230', spirit: '110,255,215', trail: '255,100,50' };

/** 캐릭터: 직업(cls) + 처음 무기 하나 + 타고난 능력 */
export const HEROES = {
  leon:  { name: '레온', cls: 'warrior', job: '붉은 망토 검사', weapon: 'whip', bonus: { maxHp: 20, regen: 0.2 } },
  iris:  { name: '이리스', cls: 'mage', job: '견습 마법사', weapon: 'wand', bonus: { cooldown: -0.1 } },
  kain:  { name: '카인', cls: 'rogue', job: '그림자 도적', weapon: 'knife', bonus: { move: 0.15, maxHp: -10 } },
  bron:  { name: '브론', cls: 'warrior', job: '드워프 전사', weapon: 'axe', bonus: { might: 0.15, armor: 1, move: -0.05 } },
  morga: { name: '모르가', cls: 'rogue', job: '밤의 수확자', weapon: 'scythe', bonus: { luck: 0.3, area: 0.1, maxHp: -10 } },
  elio:  { name: '엘리오', cls: 'mage', job: '떠돌이 사서', weapon: 'book', bonus: { growth: 0.15 } },
  igni:  { name: '이그니', cls: 'mage', job: '불꽃 술사', weapon: 'fire', bonus: { might: 0.2, maxHp: -10 } },
  sera:  { name: '세라', cls: 'warrior', job: '빛의 성기사', weapon: 'aura', bonus: { regen: 0.5, armor: 1 } },
  toxi:  { name: '톡시', cls: 'rogue', job: '독 암살자', weapon: 'poison', bonus: { duration: 0.2, magnet: 0.25 } },
  volt:  { name: '볼트', cls: 'warrior', job: '천둥 기사', weapon: 'bolt', bonus: { area: 0.2, maxHp: 10 } },
  yuki:  { name: '유키', cls: 'mage', job: '서리 무녀', weapon: 'ice', bonus: { speed: 0.2, armor: 1 } },
  gareth: { name: '가렛', cls: 'warrior', job: '왕실 창기사', weapon: 'spear', skill: 'charge', bonus: { armor: 1, maxHp: 10 } },
  toram: { name: '토람', cls: 'warrior', job: '대지의 수문장', weapon: 'hammer', skill: 'quake', bonus: { maxHp: 30, move: -0.05 } },
  rina:  { name: '리나', cls: 'warrior', job: '쌍검 투사', weapon: 'whip', skill: 'whirl', bonus: { might: 0.1, move: 0.05 } },
  aldo:  { name: '알도', cls: 'warrior', job: '황금 성전사', weapon: 'aura', skill: 'guard', bonus: { armor: 2, move: -0.05 } },
  zephy: { name: '제피', cls: 'rogue', job: '그림자 닌자', weapon: 'knife', skill: 'shadow', bonus: { move: 0.12, maxHp: -10 } },
  miko:  { name: '미코', cls: 'rogue', job: '폭탄 장인', weapon: 'mine', skill: 'bombs', bonus: { area: 0.15 } },
  loka:  { name: '로카', cls: 'rogue', job: '연막 자객', weapon: 'poison', skill: 'smoke', bonus: { duration: 0.15, luck: 0.15 } },
  nari:  { name: '나리', cls: 'rogue', job: '바람 도둑', weapon: 'scythe', skill: 'fan', bonus: { speed: 0.15, magnet: 0.25 } },
  orion: { name: '오리온', cls: 'mage', job: '별 점성술사', weapon: 'beam', bonus: { area: 0.1, luck: 0.1 } },
  selene: { name: '셀렌', cls: 'mage', job: '영혼 인도자', weapon: 'spirit', bonus: { duration: 0.2, maxHp: -10 } },
  frey:  { name: '프레이', cls: 'mage', job: '빙결 현자', weapon: 'ice', bonus: { cooldown: -0.08 } },
  ember: { name: '엠버', cls: 'mage', job: '불꽃 무녀', weapon: 'trail', bonus: { regen: 0.4, might: 0.1 } },
  silvi: { name: '실비', cls: 'rogue', job: '숲의 궁수', weapon: 'bow', bonus: { move: 0.1, speed: 0.15 } },
};

/**
 * 직업 보너스 (사용자 요청 2026-12-25 "전사는 전사 계열기술에, 도적은 도적 계열, 마법사는 마법 계열 기술에 기술 보너스"): 내 직업 계열(WEAPONS의 cls) 무기에 곱한다
 * 캐릭터의 처음 무기는 언제나 자기 계열이다
 */
export const CLASS_BONUS = { might: 1.2, cooldown: 0.9 };
export const CLASS_BONUS_TEXT = '피해 +20%, 10% 더 빨리';
export const isMyClass = (hero, weapon) => HEROES[hero].cls === WEAPONS[weapon].cls;

/**
 * 무기. cls 계열, base = 1레벨 수치, up = 2~8레벨에서 더해지는 것, pair = 진화에 필요한 보조 아이템, evo = 진화했을 때 바뀌는 수치
 * dmg 피해, cd 재사용(초), n 개수, area 범위 배율, speed 속도, dur 지속(초), pierce 꿰뚫는 수, knock 밀치기
 */
export const WEAPONS = {
  whip: {
    name: '기사의 대검', cls: 'warrior', desc: '바라보는 쪽을 크게 베어요. 개수가 늘면 뒤쪽도 베어요', pair: 'heart',
    base: { dmg: 14, cd: 1.25, n: 1, area: 1, speed: 1, dur: 0.18, pierce: 999, knock: 60 },
    up: [{ n: 1 }, { dmg: 5 }, { dmg: 5, area: 0.1 }, { dmg: 5 }, { area: 0.15, cd: -0.1 }, { dmg: 6 }, { dmg: 8, area: 0.15 }],
    evo: { name: '핏빛 대검', desc: '벨 때마다 체력을 조금 훔쳐요', set: { dmg: 58, cd: 1.0, n: 2, area: 1.65 } },
  },
  wand: {
    name: '마법 지팡이', cls: 'mage', desc: '가장 가까운 적에게 마법탄을 쏴요', pair: 'tome',
    base: { dmg: 10, cd: 1.1, n: 1, area: 1, speed: 260, dur: 2.2, pierce: 1, knock: 30 },
    up: [{ n: 1 }, { cd: -0.15 }, { n: 1 }, { dmg: 8 }, { n: 1 }, { pierce: 1 }, { dmg: 8, cd: -0.1 }],
    evo: { name: '무지개 지팡이', desc: '쉬지 않고 마법탄을 쏟아내요', set: { dmg: 27, cd: 0.42, n: 4, pierce: 2, speed: 330 } },
  },
  knife: {
    name: '투척 단검', cls: 'rogue', desc: '바라보는 방향으로 빠르게 던져요', pair: 'glove',
    base: { dmg: 12, cd: 0.9, n: 2, area: 1, speed: 400, dur: 1.4, pierce: 1, knock: 25 },
    up: [{ n: 1 }, { dmg: 4 }, { n: 1 }, { pierce: 1 }, { n: 1 }, { dmg: 5 }, { pierce: 1, n: 1 }],
    evo: { name: '천 개의 칼날', desc: '틈 없이 칼날이 날아가요', set: { dmg: 23, cd: 0.32, n: 4, pierce: 3, speed: 470 } },
  },
  axe: {
    name: '손도끼', cls: 'warrior', desc: '위로 높이 던져 떨어지며 여러 적을 꿰뚫어요', pair: 'candle',
    base: { dmg: 24, cd: 1.9, n: 1, area: 1, speed: 330, dur: 3, pierce: 4, knock: 50 },
    up: [{ n: 1 }, { dmg: 12 }, { pierce: 2 }, { n: 1 }, { dmg: 12 }, { pierce: 3, area: 0.2 }, { dmg: 16, n: 1 }],
    evo: { name: '재앙의 도끼', desc: '사방으로 회전하며 모든 것을 꿰뚫어요', set: { dmg: 72, cd: 1.9, n: 9, pierce: 999, area: 1.7, speed: 190 } },
  },
  scythe: {
    name: '회전 낫', cls: 'rogue', desc: '적에게 날아갔다가 되돌아오며 두 번 베어요', pair: 'clover',
    base: { dmg: 13, cd: 1.7, n: 1, area: 1, speed: 330, dur: 2.6, pierce: 999, knock: 35 },
    up: [{ dmg: 7 }, { n: 1 }, { area: 0.15, speed: 40 }, { dmg: 8 }, { n: 1 }, { cd: -0.2 }, { dmg: 10, area: 0.2 }],
    evo: { name: '사신의 낫', desc: '거대한 낫 네 자루가 사방을 휩쓸어요', set: { dmg: 56, cd: 1.35, n: 4, area: 1.9, speed: 400 } },
  },
  book: {
    name: '수호의 책', cls: 'mage', desc: '내 둘레를 돌며 다가오는 적을 밀쳐내요', pair: 'spell',
    base: { dmg: 11, cd: 3.4, n: 2, area: 1, speed: 2.7, dur: 3, pierce: 999, knock: 110 },
    up: [{ n: 1 }, { area: 0.2, speed: 0.4 }, { dmg: 7, dur: 0.5 }, { n: 1 }, { area: 0.15, speed: 0.4 }, { dmg: 8, dur: 0.5 }, { n: 1 }],
    evo: { name: '금단의 서', desc: '책이 사라지지 않고 계속 돌아요', set: { dmg: 40, cd: 1, n: 7, area: 1.5, speed: 3.6, dur: 1e9 } },
  },
  fire: {
    name: '화염구', cls: 'mage', desc: '맞으면 터져서 둘레의 적까지 태워요', pair: 'might',
    base: { dmg: 19, cd: 2, n: 1, area: 1, speed: 210, dur: 2.5, pierce: 1, knock: 50 },
    up: [{ dmg: 9 }, { n: 1 }, { area: 0.2 }, { dmg: 10, cd: -0.2 }, { n: 1 }, { area: 0.25 }, { dmg: 15, cd: -0.2 }],
    evo: { name: '지옥불', desc: '화면을 뒤덮는 큰 폭발을 일으켜요', set: { dmg: 78, cd: 1.35, n: 4, area: 2, speed: 240 } },
  },
  aura: {
    name: '성기사의 방패', cls: 'warrior', desc: '방패의 빛이 내 둘레의 적을 계속 태워요', pair: 'regen',
    base: { dmg: 5, cd: 0.5, n: 1, area: 1, speed: 1, dur: 1, pierce: 999, knock: 14 },
    up: [{ area: 0.25 }, { dmg: 3 }, { area: 0.2 }, { dmg: 3, cd: -0.05 }, { area: 0.2 }, { dmg: 4 }, { dmg: 4, area: 0.25 }],
    evo: { name: '태양의 방패', desc: '빛 안에서 쓰러뜨리면 체력을 회복해요', set: { dmg: 30, cd: 0.38, area: 2.5 } },
  },
  poison: {
    name: '독병', cls: 'rogue', desc: '가까운 땅에 깨뜨려 독 웅덩이를 만들어요', pair: 'magnet',
    base: { dmg: 7, cd: 3.4, n: 1, area: 1, speed: 1, dur: 2.6, pierce: 999, knock: 0 },
    up: [{ n: 1, area: 0.15 }, { dmg: 5, dur: 0.4 }, { area: 0.2 }, { n: 1 }, { dmg: 5, dur: 0.4 }, { area: 0.2 }, { n: 1, dmg: 6 }],
    evo: { name: '죽음의 안개', desc: '독 안개가 나를 따라 움직이며 번져요', set: { dmg: 28, cd: 2.4, n: 5, area: 1.9, dur: 4.2 } },
  },
  bolt: {
    name: '천둥 검', cls: 'warrior', desc: '검을 치켜들어 화면 안 아무 적에게나 벼락을 내려요', pair: 'ring',
    base: { dmg: 21, cd: 2.3, n: 2, area: 1, speed: 1, dur: 0.25, pierce: 999, knock: 0 },
    up: [{ n: 1 }, { dmg: 10, area: 0.2 }, { n: 1 }, { dmg: 12 }, { n: 1, area: 0.2 }, { dmg: 14 }, { n: 2 }],
    evo: { name: '천둥의 심판', desc: '같은 자리에 벼락이 두 번 떨어져요', set: { dmg: 78, cd: 1.7, n: 9, area: 1.9 } },
  },
  ice: {
    name: '고드름', cls: 'mage', desc: '적을 꿰뚫고 느리게 만들어요', pair: 'armor',
    base: { dmg: 13, cd: 1.5, n: 1, area: 1, speed: 310, dur: 1.6, pierce: 4, knock: 15 },
    up: [{ n: 1 }, { dmg: 6 }, { pierce: 3 }, { n: 1 }, { dmg: 7, area: 0.15 }, { n: 1 }, { dmg: 8, pierce: 4 }],
    evo: { name: '영원한 겨울', desc: '사방으로 퍼지며 맞은 적을 얼려요', set: { dmg: 40, cd: 1.3, n: 12, pierce: 999, area: 1.4, speed: 330 } },
  },
  spear: {
    name: '기사의 창', cls: 'warrior', desc: '가까운 적 쪽으로 창을 길게 내질러요', pair: 'crown',
    base: { dmg: 19, cd: 1.35, n: 1, area: 1, speed: 640, dur: 0.34, pierce: 6, knock: 70 },
    up: [{ n: 1 }, { dmg: 7 }, { pierce: 4 }, { n: 1 }, { dmg: 9 }, { cd: -0.2 }, { dmg: 12, n: 1 }],
    evo: { name: '용의 창', desc: '다섯 갈래의 창이 모든 것을 꿰뚫어요', set: { dmg: 50, cd: 0.8, n: 5, pierce: 999, area: 1.5, dur: 0.48 } },
  },
  hammer: {
    name: '지진 망치', cls: 'warrior', desc: '땅을 내리쳐 둘레의 적을 모두 밀쳐내요', pair: 'armor',
    base: { dmg: 16, cd: 2, n: 1, area: 1, speed: 1, dur: 0.3, pierce: 999, knock: 120 },
    up: [{ area: 0.15 }, { dmg: 8 }, { cd: -0.2 }, { dmg: 8, area: 0.15 }, { cd: -0.2 }, { dmg: 10 }, { dmg: 12, area: 0.2 }],
    evo: { name: '산을 부수는 망치', desc: '땅울림이 연달아 멀리 퍼져요', set: { dmg: 60, cd: 1.3, n: 2, area: 1.9 } },
  },
  mine: {
    name: '폭발 덫', cls: 'rogue', desc: '발밑에 놓은 덫을 적이 밟으면 터져요', pair: 'might',
    base: { dmg: 24, cd: 1.9, n: 1, area: 1, speed: 1, dur: 7, pierce: 1, knock: 60 },
    up: [{ n: 1 }, { dmg: 9 }, { area: 0.2 }, { n: 1 }, { dmg: 12 }, { area: 0.2, cd: -0.3 }, { n: 1, dmg: 14 }],
    evo: { name: '지뢰밭', desc: '커다란 덫이 사방에 깔려요', set: { dmg: 72, cd: 1.3, n: 5, area: 1.8 } },
  },
  beam: {
    name: '별의 광선', cls: 'mage', desc: '빛줄기가 한 줄의 적을 모두 태워요', pair: 'candle',
    base: { dmg: 15, cd: 1.7, n: 1, area: 1, speed: 1, dur: 0.2, pierce: 999, knock: 10 },
    up: [{ dmg: 7 }, { area: 0.15 }, { n: 1 }, { dmg: 8 }, { cd: -0.25 }, { n: 1 }, { dmg: 12, area: 0.15 }],
    evo: { name: '은하수', desc: '여덟 갈래의 빛이 사방을 가로질러요', set: { dmg: 46, cd: 1.1, n: 8, area: 1.6 } },
  },
  spirit: {
    name: '떠도는 혼령', cls: 'mage', desc: '혼령이 적을 따라가 부딪혀요', pair: 'spell',
    base: { dmg: 13, cd: 1.7, n: 2, area: 1, speed: 200, dur: 3.2, pierce: 1, knock: 20 },
    up: [{ n: 1 }, { dmg: 5 }, { n: 1 }, { pierce: 1 }, { dmg: 6 }, { n: 1 }, { dmg: 8, pierce: 1 }],
    evo: { name: '혼령의 행진', desc: '혼령 떼가 끝까지 쫓아가요', set: { dmg: 32, cd: 1, n: 6, pierce: 5, speed: 280 } },
  },
  trail: {
    name: '불꽃 발자국', cls: 'mage', desc: '지나간 자리에 불길이 남아요', pair: 'boots',
    base: { dmg: 8, cd: 0.5, n: 1, area: 1, speed: 1, dur: 2.2, pierce: 999, knock: 0 },
    up: [{ dmg: 3 }, { area: 0.2 }, { dur: 0.5 }, { dmg: 4 }, { area: 0.2 }, { dur: 0.6 }, { dmg: 6 }],
    evo: { name: '불의 길', desc: '넓은 불길이 오래 타올라요', set: { dmg: 24, cd: 0.4, n: 1, area: 2.1, dur: 3.6 } },
  },
  bow: {
    name: '사냥꾼의 활', cls: 'rogue', desc: '가까운 적 쪽으로 화살을 부채꼴로 쏴요', pair: 'boots',
    base: { dmg: 14, cd: 1.35, n: 2, area: 1, speed: 370, dur: 1.5, pierce: 2, knock: 35 },
    up: [{ dmg: 5 }, { n: 1 }, { cd: -0.15 }, { n: 1 }, { dmg: 6 }, { pierce: 2 }, { n: 2 }],
    evo: { name: '황금 태양궁', desc: '독화살이 폭풍처럼 쏟아져요', set: { dmg: 34, cd: 0.75, n: 8, pierce: 6, speed: 440 } },
  },
};

const UP_NAMES = { dmg: '피해', n: '개수', pierce: '꿰뚫기', cd: '재사용', area: '범위', speed: '속도', dur: '지속' };
/** 다음 레벨(2~8)에서 좋아지는 점 */
export function upText(id, level) {
  const w = WEAPONS[id];
  return Object.entries(w.up[level - 2]).map(([k, v]) => {
    const name = UP_NAMES[k];
    if (k === 'cd') return `${name} ${v}초`.replace('-', '−');
    if (k === 'dur') return `${name} +${v}초`;
    if (k === 'area') return `${name} +${Math.round(v * 100)}%`;
    if (k === 'speed') return `${name} +${Math.round((v / w.base.speed) * 100)}%`;
    return `${name} +${v}`;
  }).join(', ');
}

/** 보조 아이템: 레벨마다 능력이 더해진다. icon = 그림 이름 */
export const PASSIVES = {
  heart:  { name: '붉은 심장', stat: 'maxHp', per: 20, max: 5 },
  tome:   { name: '빈 책', stat: 'cooldown', per: -0.07, max: 5 },
  glove:  { name: '강철 장갑', stat: 'speed', per: 0.12, max: 5 },
  candle: { name: '밤의 등불', stat: 'area', per: 0.1, max: 5 },
  clover: { name: '행운의 부적', stat: 'luck', per: 0.15, max: 5 },
  spell:  { name: '주문 묶음', stat: 'duration', per: 0.12, max: 5 },
  might:  { name: '힘의 검', stat: 'might', per: 0.1, max: 5 },
  regen:  { name: '생명의 돌', stat: 'regen', per: 0.3, max: 5 },
  magnet: { name: '끌어당기는 고리', stat: 'magnet', per: 0.35, max: 5 },
  ring:   { name: '복제 반지', stat: 'amount', per: 1, max: 2 },
  armor:  { name: '판금 갑옷', stat: 'armor', per: 1, max: 5 },
  boots:  { name: '바람 장화', stat: 'move', per: 0.08, max: 5 },
  crown:  { name: '지혜의 투구', stat: 'growth', per: 0.1, max: 5 },
};

/**
 * 기술의 힘 1~5: 합체의 단계(테두리 모양)를 정하고, 결합 공식이 많을 때 센 것부터 보여 주는 데만 쓴다. 화면에 등급으로 드러내지 않는다 (사용자 요청 2026-12-27)
 * 무기 = 레벨 8로 혼자 싸우게 해 잰 1초 피해가 바탕. 제자리에서 재면 유리한 것(불꽃 발자국·폭발 덫)은 하나 낮추고, 느리게 하는 고드름은 하나 올림
 */
const POWER_LISTS = [[], ['wand', 'knife', 'spirit', 'bow', 'p_magnet', 'p_clover'], ['axe', 'book', 'ice', 'p_glove', 'p_spell', 'p_boots', 'p_regen'], ['aura', 'whip', 'beam', 'spear', 'p_heart', 'p_armor', 'p_crown'], ['trail', 'mine', 'poison', 'hammer', 'p_tome', 'p_candle'], ['fire', 'bolt', 'scythe', 'p_might', 'p_ring']];
/** 그림 이름(무기 id, 아이템 p_id) → 힘. 없으면 0 */
export const powerOf = (name) => Math.max(0, POWER_LISTS.findIndex((l) => l.includes(name)));
/**
 * 합체: 서로 어울리는 무기 둘을 모두 최고 레벨까지 키우고 상자를 열면 하나로 합쳐진다 (사용자 요청 2026-12-26 "연관되 기술끼리 복합").
 * 둘 다 진화한 힘으로 함께 나가고(FUSE_BOOST배) extra가 더해진다(every초마다, 피해 dmg). 무기 칸이 하나 비어 새 기술을 배울 수 있다
 * extra = weapons.js의 EXTRA: burst 폭발 · storm 벼락 · frost 얼음 · blades 칼날 · venom 독 · rays 빛 · quake 땅울림
 */
export const FUSE_BOOST = { dmg: 1.2, area: 1.1 };
export const FUSIONS = {
  f_inferno: { name: '지옥불 행진', kin: '불', parts: ['fire', 'trail'], extra: 'burst', every: 2.4, dmg: 70, desc: '화염구와 불길에 큰 폭발이 더해져요' },
  f_volcano: { name: '화산 덫', kin: '불', parts: ['fire', 'mine'], extra: 'burst', every: 2, dmg: 75, desc: '밟으면 터지는 덫과 화염구가 화산처럼 터져요' },
  f_lava: { name: '용암 지대', kin: '불', parts: ['mine', 'trail'], extra: 'quake', every: 2.6, dmg: 80, desc: '불길이 깔린 땅이 갈라지며 터져요' },
  f_blades: { name: '칼날 폭풍', kin: '칼날', parts: ['knife', 'scythe'], extra: 'blades', every: 1.6, dmg: 45, desc: '단검과 낫이 사방으로 휘몰아쳐요' },
  f_reaper: { name: '처형자의 원무', kin: '칼날', parts: ['axe', 'scythe'], extra: 'blades', every: 1.8, dmg: 50, desc: '도끼와 낫이 큰 원을 그리며 돌아요' },
  f_armory: { name: '무기고 개방', kin: '칼날', parts: ['knife', 'axe'], extra: 'blades', every: 1.6, dmg: 45, desc: '던질 수 있는 것은 모두 던져요' },
  f_thornlance: { name: '검창 난무', kin: '전투', parts: ['whip', 'spear'], extra: 'blades', every: 1.8, dmg: 48, desc: '베고 찌르는 틈에 칼날이 날아가요' },
  f_giant: { name: '거인의 분노', kin: '전투', parts: ['axe', 'hammer'], extra: 'quake', every: 2.2, dmg: 90, desc: '도끼를 던지고 땅을 뒤흔들어요' },
  f_crusade: { name: '성기사의 돌격', kin: '전투', parts: ['spear', 'aura'], extra: 'rays', every: 2.2, dmg: 60, desc: '방패를 앞세우고 빛나는 창을 내질러요' },
  f_hunter: { name: '바람 사냥꾼', kin: '사냥', parts: ['knife', 'bow'], extra: 'blades', every: 1.4, dmg: 42, desc: '화살과 단검이 바람처럼 쏟아져요' },
  f_pierce: { name: '꿰뚫는 별', kin: '사냥', parts: ['spear', 'bow'], extra: 'rays', every: 2, dmg: 58, desc: '창과 화살이 빛줄기가 되어 꿰뚫어요' },
  f_thunder: { name: '천둥 망치', kin: '벼락', parts: ['bolt', 'hammer'], extra: 'storm', every: 1.8, dmg: 70, desc: '땅을 칠 때 하늘에서 벼락이 쏟아져요' },
  f_stormlance: { name: '뇌창', kin: '벼락', parts: ['bolt', 'spear'], extra: 'storm', every: 1.8, dmg: 66, desc: '창끝에서 벼락이 갈라져 나가요' },
  f_tempest: { name: '폭풍 전선', kin: '벼락', parts: ['bolt', 'ice'], extra: 'frost', every: 2.4, dmg: 60, desc: '눈보라가 얼리고 벼락이 내리쳐요' },
  f_frostwand: { name: '서리 마탄', kin: '얼음', parts: ['ice', 'wand'], extra: 'frost', every: 2.2, dmg: 55, desc: '얼어붙은 마법탄이 둘레를 얼려요' },
  f_prism: { name: '얼음 프리즘', kin: '얼음', parts: ['ice', 'beam'], extra: 'rays', every: 1.9, dmg: 58, desc: '고드름에 꺾인 빛이 사방으로 뻗어요' },
  f_archmage: { name: '대마도서', kin: '마법', parts: ['wand', 'book'], extra: 'burst', every: 2.2, dmg: 62, desc: '책장이 넘어갈 때마다 마법이 터져요' },
  f_starfall: { name: '별빛 포화', kin: '마법', parts: ['wand', 'beam'], extra: 'rays', every: 1.8, dmg: 56, desc: '마법탄과 빛줄기를 쉬지 않고 쏴요' },
  f_heaven: { name: '천상의 빛', kin: '빛', parts: ['aura', 'beam'], extra: 'rays', every: 1.8, dmg: 60, desc: '빛나는 방패에서 빛기둥이 뻗어 나가요' },
  f_scripture: { name: '성스러운 경전', kin: '빛', parts: ['aura', 'book'], extra: 'rays', every: 2.2, dmg: 60, desc: '빛나는 책과 방패가 나를 지켜요' },
  f_curse: { name: '저주의 안개', kin: '죽음', parts: ['poison', 'spirit'], extra: 'venom', every: 2.4, dmg: 26, desc: '독 안개 속에서 혼령이 쫓아가요' },
  f_harvest: { name: '사신의 부름', kin: '죽음', parts: ['scythe', 'spirit'], extra: 'blades', every: 1.8, dmg: 48, desc: '낫이 지나간 자리에서 혼령이 일어나요' },
  f_plague: { name: '역병 지뢰', kin: '독', parts: ['poison', 'mine'], extra: 'venom', every: 2.2, dmg: 28, desc: '덫이 터진 자리에 독이 고여요' },
  f_viper: { name: '독사의 화살', kin: '독', parts: ['poison', 'bow'], extra: 'venom', every: 2.2, dmg: 27, desc: '화살이 꽂힌 자리에 독이 번져요' },
};
/** 합체의 단계 1~3: 두 무기의 힘을 더해서 (5까지 1단계, 7까지 2단계, 그 위 3단계). 테두리 모양이 점점 화려해진다 */
export const fuseStep = (id) => { const n = FUSIONS[id].parts.reduce((t, x) => t + powerOf(x), 0); return n <= 5 ? 1 : n <= 7 ? 2 : 3; };
/** 이 무기와 합쳐지는 것들: [{ id 합체, mate 짝 무기 }] */
export const fusionsOf = (id) => Object.entries(FUSIONS).filter(([, f]) => f.parts.includes(id)).map(([key, f]) => ({ id: key, mate: f.parts[f.parts[0] === id ? 1 : 0] }));
export const skillName = (w) => FUSIONS[w.id]?.name ?? (w.evolved ? WEAPONS[w.id].evo.name : WEAPONS[w.id].name);

/** 몬스터. r = 몸 반지름, xp = 경험치, fly = 배경 위를 난다(통통 튀지 않음), shoot = 총알 쏘는 간격(초) */
export const ENEMIES = {
  bat:       { hp: 6, speed: 62, dmg: 5, xp: 1, r: 9, fly: true },
  jelly:     { hp: 11, speed: 38, dmg: 6, xp: 1, r: 10 },
  zrat:      { hp: 14, speed: 56, dmg: 6, xp: 1, r: 9 },
  skel:      { hp: 22, speed: 46, dmg: 8, xp: 2, r: 9 },
  spider:    { hp: 18, speed: 64, dmg: 7, xp: 2, r: 9 },
  mush:      { hp: 52, speed: 32, dmg: 10, xp: 3, r: 12 },
  zhound:    { hp: 34, speed: 72, dmg: 9, xp: 3, r: 11 },
  ghost:     { hp: 32, speed: 58, dmg: 9, xp: 3, r: 10, fly: true },
  skelw:     { hp: 66, speed: 48, dmg: 12, xp: 4, r: 11 },
  wolf:      { hp: 48, speed: 86, dmg: 11, xp: 4, r: 11 },
  eye:       { hp: 44, speed: 40, dmg: 10, xp: 5, r: 9, fly: true, shoot: 4.5 },
  ghoul:     { hp: 88, speed: 56, dmg: 13, xp: 5, r: 11 },
  mummy:     { hp: 150, speed: 38, dmg: 16, xp: 7, r: 13 },
  flyskull:  { hp: 62, speed: 84, dmg: 12, xp: 5, r: 10, fly: true },
  imp:       { hp: 80, speed: 76, dmg: 13, xp: 6, r: 10 },
  wraith:    { hp: 110, speed: 64, dmg: 14, xp: 7, r: 11, fly: true },
  lich:      { hp: 140, speed: 42, dmg: 14, xp: 9, r: 11, shoot: 4 },
  firebat:   { hp: 90, speed: 96, dmg: 14, xp: 7, r: 11, fly: true },
  hellhound: { hp: 150, speed: 88, dmg: 16, xp: 9, r: 13 },
  golem:     { hp: 380, speed: 34, dmg: 22, xp: 14, r: 15 },
  devil:     { hp: 200, speed: 70, dmg: 18, xp: 11, r: 12 },
  dknight:   { hp: 290, speed: 60, dmg: 20, xp: 14, r: 13 },
  crystal:   { hp: 46, speed: 0, dmg: 0, xp: 6, r: 16 }, // 특별 스테이지의 수정 (안 움직이고 안 아프다)
  thorn:     { hp: 60, speed: 0, dmg: 9, xp: 3, r: 13 },
};

/** 1분마다 나오는 몬스터 (앞에 여러 번 적을수록 자주) */
export const WAVES = [
  ['bat', 'bat', 'jelly'],
  ['bat', 'jelly', 'zrat', 'zrat'],
  ['zrat', 'skel', 'skel', 'bat'],
  ['skel', 'spider', 'spider', 'mush'],
  ['spider', 'zhound', 'mush', 'skel'],
  ['zhound', 'ghost', 'ghost', 'skelw'],
  ['skelw', 'wolf', 'ghost', 'eye'],
  ['wolf', 'skelw', 'ghoul', 'eye'],
  ['ghoul', 'mummy', 'flyskull', 'flyskull'],
  ['flyskull', 'imp', 'ghoul', 'lich'],
  ['imp', 'wraith', 'mummy', 'imp'],
  ['wraith', 'firebat', 'lich', 'golem'],
  ['firebat', 'hellhound', 'wraith', 'golem'],
  ['hellhound', 'devil', 'devil', 'firebat'],
  ['devil', 'dknight', 'hellhound', 'dknight'],
];

/** 보스 기술의 세기 0 약 · 1 중 · 2 강 · 3 즉사 (화면에는 글자로 쓰지 않고 색만): wind = 안내가 차오르는 초(셀수록 길다), dmg = 보스 공격력의 배수 */
export const BOSS_POWER = [
  { color: '255,225,80', wind: 0.8, hit: 0.16 },
  { color: '255,150,40', wind: 1.1, hit: 0.28 },
  { color: '255,55,55', wind: 1.6, hit: 0.45 },
  { color: '130,0,14', word: '255,96,96', wind: 1.9, hit: 1 }, // 체력·방어와 상관없이 한 방. 검붉은 바닥에 검은 구름 (사용자 요청 2026-12-27)
];
/** 기술 이름. 순서가 번호라서(codec.js) 새 기술은 맨 뒤에 넣는다 (16개까지) */
/**
 * 봇의 세기 0 상 · 1 중 · 2 하 (사용자 요청 2026-12-26). react = 보스 안내를 알아채기까지 초, think = 다시 생각하는 간격(초), see = 안내를 알아챌 확률,
 * 함께 버티기의 성격(사용자 요청 2026-12-27, 상이 가장 든든하고 하로 갈수록 반감): gem = 경험치 보석을 찾는 거리·욕심·줍는 거리의 배율, item = 도움 아이템 욕심(0이면 사람에게 양보하고 비켜 감),
 * eat = 체력이 이 비율 아래면 먹으러 감, near·far = 사람에게서 떨어지는 거리(화면 수, near부터 돌아오고 far면 다른 일을 멈추고 옴), roam = 혼자 돌아다니는 거리(화면 수),
 * help = 쓰러진 친구를 알아채기까지 초와 살리려는 마음, hurry = 멀어졌거나 살리러 갈 때 걸음의 배율
 * wits = 무기를 고르는 눈(1이면 합체·진화·내 계열을 노림), worth = 몬스터를 늘릴 때 몇 사람 몫인가, power = 피해와 체력의 배율
 */
export const BOTS = [
  { name: '상', react: 0.2, think: 0.09, see: 1, wits: 1, worth: 1, power: 1.12, gem: [460, 8, 1.8], item: 0, eat: 0.35, near: 0.7, far: 1.2, roam: 0, help: [0, 16], hurry: 1.4 },
  { name: '중', react: 0.45, think: 0.16, see: 0.8, wits: 0.5, worth: 0.8, power: 0.9, gem: [230, 1.6, 0.75], item: 2.2, eat: 0.55, near: 0.9, far: 1.9, roam: 1.2, help: [1.5, 9], hurry: 1.2 },
  { name: '하', react: 0.8, think: 0.3, see: 0.5, wits: 0, worth: 0.55, power: 0.68, gem: [0, 0, 0.35], item: 5, eat: 1.1, near: 2.4, far: 4, roam: 3, help: [3, 10], hurry: 1.15 },
];
/** 봇의 이름표 */
export const botName = (hero, level) => `🤖 ${HEROES[hero].name}·${BOTS[level].name}`;
export const BOSS_MOVES = {
  slam: '내려찍기', charge: '돌진', jump: '점프 공격', missile: '미사일', breath: '숨결',
  // 도망만 다녀서는 못 피하는 기술 (사용자 요청 2026-12-26)
  ring: '고리 폭발', chase: '추격 폭격', cross: '회전 광선', rake: '줄 세례', cage: '포위', rush: '연속 돌진',
  arena: '장벽 소환',
  star: '오망성', spin: '회전 숨결', // 사용자 요청 2026-12-27
};
/**
 * 장벽 소환 (사용자 요청 2026-12-27): 모두를 한자리에 불러 모아 장벽에 가두고, 보스는 밖에서 기술을 쓴다. 장벽은 기술로도 못 넘는다.
 * r = 장벽 반지름(지름이 화면 긴 쪽의 절반쯤, 사용자 요청 2026-12-27. 255까지), ready = 불러오기 전에 바닥에 그려지는 시간, lane = 줄 너비 절반, slow = 고리와 가운데 폭발의 안내가 더 천천히 차는 배율(넓어진 만큼 걸어 나올 시간). 이 기술을 쓰는 보스는 덩치가 크다
 */
export const BOSS_WALL = { r: 220, ready: 1, lane: 32, slow: 1.7 };
/** 오망성: 화면을 거의 채우는 별과 둘레가 바닥에 그려지고 그 줄 위가 터진다. 줄 사이의 좁은 빈 곳으로 들어가야 한다. r = 반지름, w = 줄 너비 절반, ring = 둘레 띠의 두께 */
export const BOSS_STAR = { r: 300, w: 38, ring: 70 };
/** 회전 숨결: 보스 둘레를 한 바퀴 도는 불길. n = 나눈 조각, step = 조각 사이 초, r = 닿는 거리(화면 전체), half = 조각 각도의 절반(라디안×100). 가까우면 불길 뒤로 넘어가거나 같이 돌아 피하지만, 멀수록 폭이 넓어 피하기 어렵다 */
export const BOSS_SPIN = { n: 18, step: 0.17, r: 760, half: 21 };
/**
 * 보스의 진화 (사용자 요청 2026-12-27 "기믹이 다양해지고 마지막에는 한방에 죽는 기술로 진화해서").
 * rage = 체력이 이 비율 아래로 내려가면 분노해 모든 기술이 한 단계 세진다, late = 제 시각보다 이만큼(초) 늦게 다시 나올 때마다 한 단계 더 세지고 learn의 기술을 하나 더 배운다,
 * top = 이 시각(초) 전에는 진화해도 이 단계까지 [시각, 단계]. 그 뒤로는 한 방(3)까지. dash = 바짝 붙어 있으면 걸어서 못 피하므로 진화해도 한 방이 되지 않는 기술
 */
export const BOSS_GROW = { rage: 0.35, late: 200, learn: ['cross', 'star', 'spin', 'cage'], top: [[720, 1]], dash: ['rush', 'charge'] };
/** 돌진: 적어도 min만큼, 멀리 있으면 그 사람을 over만큼 지나칠 때까지 (max까지). speed = 1초에 달리는 거리 */
export const BOSS_CHARGE = { min: 820, over: 320, max: 1250, speed: 950 };
/**
 * 보스. every = 기술 사이 초, moves = [기술, 세기 0 약·1 중·2 강·3 즉사]. at = 나오는 시각(초). 마지막 보스를 잡으면 이긴다
 * rage = 뒤로 갈수록 어렵게 (사용자 요청 2026-12-25): hit 아픔·area 범위·wind 안내가 차는 시간의 배율.
 * r = 몸 반지름(부딪히고 맞는 크기), core = 기술의 넓이를 재는 몸 크기(없으면 r. 덩치만 크고 기술은 피할 수 있게), scale = 그림 크기
 * 안내를 보고 0.25초 뒤에 움직여도 기본 걸음으로 피할 길이 있어야 한다 (tests/survivor-boss.test.js가 길을 찾아본다)
 */
export const BOSSES = [
  { at: 180, id: 'b_treant', name: '성난 고목', hp: 900, speed: 38, dmg: 14, r: 46, core: 28, scale: 4.4, shoot: 3.8, shots: 7, every: 4, rage: { hit: 0.6, area: 1, wind: 1 }, moves: [['slam', 0], ['missile', 0], ['jump', 1], ['charge', 0], ['rake', 0], ['arena', 0]] },
  { at: 360, id: 'b_spider', name: '거미 여왕', hp: 3800, speed: 54, dmg: 19, r: 30, scale: 2.6, shoot: 3.4, shots: 9, every: 3.6, rage: { hit: 0.8, area: 1.05, wind: 0.96 }, moves: [['jump', 1], ['rush', 0], ['cage', 1], ['chase', 0], ['missile', 1], ['cross', 0]] },
  { at: 540, id: 'b_lich', name: '고대의 리치', hp: 10500, speed: 50, dmg: 26, r: 30, scale: 2.6, shoot: 2.4, shots: 14, every: 3.3, rage: { hit: 1.2, area: 1.1, wind: 0.92 }, moves: [['cross', 1], ['breath', 2], ['ring', 2], ['chase', 1], ['charge', 1], ['missile', 1], ['star', 1]] },
  { at: 720, id: 'b_dragon', name: '뼈의 용', hp: 22000, speed: 66, dmg: 32, r: 60, core: 38, scale: 5.6, shoot: 2.4, shots: 16, every: 3, rage: { hit: 1.7, area: 1.15, wind: 0.88 }, moves: [['rush', 1], ['breath', 3], ['jump', 3], ['rake', 2], ['ring', 2], ['chase', 1], ['slam', 1], ['arena', 2], ['spin', 1], ['star', 1]] },
  { at: GAME_SECONDS, id: 'b_vampire', name: '밤의 군주', hp: 34000, speed: 74, dmg: 38, r: 36, scale: 3.2, shoot: 1.8, shots: 20, every: 2.6, rage: { hit: 2, area: 1.25, wind: 0.8 }, moves: [['rush', 2], ['cage', 2], ['jump', 3], ['cross', 2], ['ring', 3], ['chase', 1], ['breath', 3], ['rake', 2], ['star', 2], ['spin', 2], ['missile', 2]], last: true },
];

/**
 * 자리마다 바꿔 나오는 보스 (사용자 요청 2026-12-27 "보스도 다양하게"): slot = BOSSES의 몇 번째 자리를 대신하는가. 적지 않은 숫자는 그 자리의 보스와 같다.
 * 판마다 자리 하나에 셋 가운데 하나가 무작위로 나온다. 마지막은 언제나 밤의 군주. 새 보스는 맨 뒤에 넣는다(순서가 번호)
 */
const OTHERS = [
  { slot: 0, id: 'b_jelly', name: '황금 젤리왕', hp: 1050, speed: 34, r: 30, core: 28, scale: 2.8, shoot: 3, shots: 9, moves: [['jump', 1], ['slam', 0], ['missile', 0], ['chase', 0], ['cage', 1]] },
  { slot: 0, id: 'b_ettin', name: '쌍두 거인', hp: 950, speed: 46, r: 30, core: 28, scale: 2.8, shoot: 9, shots: 5, moves: [['charge', 0], ['slam', 1], ['rake', 0], ['rush', 0], ['ring', 0]] },
  { slot: 1, id: 'b_hydra', name: '늪의 히드라', hp: 4100, speed: 42, r: 47, core: 30, scale: 4.2, shoot: 2.6, shots: 11, moves: [['breath', 2], ['cross', 0], ['missile', 1], ['spin', 0], ['arena', 0], ['slam', 0]] },
  { slot: 1, id: 'b_manti', name: '저주받은 만티코어', hp: 3500, speed: 64, r: 30, scale: 2.8, shoot: 2.8, shots: 7, moves: [['rush', 1], ['jump', 1], ['chase', 0], ['slam', 0], ['ring', 0]] },
  { slot: 2, id: 'b_frost', name: '서리 거인', hp: 11500, speed: 44, r: 46, core: 32, scale: 4.2, shoot: 3.4, shots: 10, moves: [['slam', 1], ['ring', 2], ['rake', 1], ['cage', 2], ['arena', 1], ['jump', 2]] },
  { slot: 2, id: 'b_eye', name: '핏빛 눈', hp: 9800, speed: 52, r: 32, core: 30, scale: 3, shoot: 2, shots: 16, moves: [['spin', 1], ['cross', 1], ['star', 1], ['chase', 1], ['missile', 1]] },
  { slot: 3, id: 'b_balor', name: '불의 마왕', hp: 23000, speed: 68, r: 40, core: 36, scale: 3.8, shoot: 2.6, shots: 14, moves: [['breath', 3], ['spin', 1], ['missile', 1], ['jump', 3], ['rush', 1], ['star', 1]] },
  { slot: 3, id: 'b_reaper', name: '죽음의 사신', hp: 20000, speed: 76, r: 36, core: 34, scale: 3.4, shoot: 2.2, shots: 18, moves: [['cross', 2], ['star', 1], ['charge', 1], ['cage', 2], ['jump', 3], ['ring', 2]] },
].map((b) => { const { core, ...base } = BOSSES[b.slot]; return { ...base, ...b }; });
export const ALL_BOSSES = [...BOSSES, ...OTHERS];
/** 이 자리에 나올 수 있는 보스들 */
export const bossesAt = (slot) => [BOSSES[slot], ...OTHERS.filter((b) => b.slot === slot)];

/**
 * 정해진 시각의 보스 사이에 더 나오는 보스 (사용자 요청 2026-12-26 "레벨이 올라갈수록 보스가 자주", "동시에 나오면 안 됨").
 * 보스를 잡고 bossRest(레벨)초를 쉬면 이미 만난 보스 하나가 다시 나온다. 체력은 가장 최근 보스의 hp배까지는 된다.
 * room = 정해진 보스가 이만큼 안에 나오면 양보한다(초), after = 보스를 잡은 뒤 정해진 보스도 이만큼은 쉰다
 */
export const BOSS_MORE = { rest: 150, per: 2, min: 45, hp: 0.6, room: 35, after: 5 };
export const bossRest = (level) => Math.max(BOSS_MORE.min, BOSS_MORE.rest - (level - 1) * BOSS_MORE.per);

/** 다음 레벨까지 필요한 경험치 */
export const xpFor = (level) => {
  if (level < 20) return 5 + (level - 1) * 8;
  if (level < 40) return 157 + (level - 19) * 25;
  return 657 + (level - 39) * 60 + Math.round((level - 39) ** 2 * 2.5);
};

/** 몬스터 공격력 배율 (처음 몇 분은 조금 약하다) */
export const dmgScale = (seconds) => Math.min(1.1, 0.75 + (seconds / 60) * 0.035);
/** 몬스터 이동 속도 배율 (후반에는 걸어서 떼어 내기 어렵다) */
export const speedScale = (seconds) => 1 + (seconds / 60) * 0.018;

/** 화면에 채워 둘 몬스터 수: 시간이 지날수록, 그리고 내 레벨이 오를수록 많아진다 */
export const crowdFor = (seconds, level) => Math.min(340, Math.round(14 + (seconds / 60) * 8 + (level - 1) * 3.2));
/** 한 번에 몰려나오는 수와 간격(초)도 레벨을 따라간다 */
export const packFor = (level) => 2 + Math.floor(level / 4);
export const gapFor = (seconds, level) => Math.max(0.22, 1.1 - seconds / 1500 - level * 0.012);
/** 몬스터 체력 배율 */
export const hpScale = (seconds, level) => 1 + (seconds / 60) * 0.07 + (level - 1) * 0.02;

/**
 * 기술이 진화하고 합쳐질수록 몬스터와 보스도 계속 세진다 (사용자 요청 2026-12-27 "계속 쌔져야되 … 클리어가 힘들어야"). 혼자 하기·함께 버티기만.
 * from초부터 1분마다 hp·boss(보스 체력)·dmg배씩 곱해진다(끝이 없다). evo·fuse = 한 사람이 가진 진화·합체 하나마다 더해지는 체력 비율,
 * fury = 보스가 제 시각보다 늦게 나올수록 1분마다 기술이 아파지는 비율, haste = from 뒤 1분마다 보스 기술 사이가 짧아지는 배율(least까지)
 */
export const HARD = { from: 360, hp: 1.07, boss: 1.03, dmg: 1.02, evo: 0.02, fuse: 0.05, fury: 0.08, haste: 0.97, least: 0.65 };

/** 같이 하기 최대 인원과, 사람 수에 따른 배율: 몬스터 수 · 체력 · 보스 체력 · 필요한 경험치 */
export const MAX_PARTY = 8;
export const party = (n) => ({ crowd: 1 + 0.4 * (n - 1), hp: 1 + 0.15 * (n - 1), boss: 1 + 0.75 * (n - 1), xp: 1 + 0.5 * (n - 1) });

/**
 * 겨루기(PvP) 숫자는 모두 여기. 바꾸고 싶으면 이것만 고치면 된다 (거리: 16 = 1m, 걷는 속도는 1초에 7m)
 * stages: 암흑의 구름 단계. wait초 멈춰 있다가 move초 동안 안전한 땅의 반지름이 r까지 줄어든다.
 *         burn = 구름 속에서 1초마다 잃는 최대 체력의 비율, crowd = 그 단계의 몬스터 수 배율(끝으로 갈수록 사람끼리 싸우게)
 */
export const PVP = {
  min: 2, max: 8,          // 사람 수
  radius: 3200,            // 처음 안전한 땅의 반지름 (200m)
  spawnRing: 0.85,         // 처음 자리는 반지름의 이 비율 안
  spawnGap: 1.3,           // 처음 자리끼리 떨어질 거리(반지름의 배수). 사람이 많아 안 들어가면 조금씩 줄인다
  drift: 0.6,              // 다음 땅의 가운데가 옮겨지는 정도(줄어드는 길이의 비율). 1보다 작아야 어디 서 있어도 구름이 가까워진다
  stages: [
    { wait: 50, move: 50, r: 2100, burn: 0.02, crowd: 1 },
    { wait: 30, move: 45, r: 1300, burn: 0.03, crowd: 1 },
    { wait: 25, move: 40, r: 750, burn: 0.05, crowd: 0.8 },
    { wait: 20, move: 35, r: 380, burn: 0.08, crowd: 0.55 },
    { wait: 15, move: 30, r: 160, burn: 0.12, crowd: 0.3 },
    { wait: 10, move: 30, r: 0, burn: 0.2, crowd: 0.1 },
  ],
  pace: 1.2,               // 몬스터가 세지는 시계의 빠르기
  xp: 2.2,                 // 경험치 배율
  crowdMax: 45,            // 한 사람 둘레의 몬스터 수 한도
  elite: { every: 60, hp: 8 }, // 사람마다 정예가 나오는 간격(초)과 체력 배율
  hitScale: 1, hitPow: 0.55, // 사람에게 주는 피해 = hitScale × (무기 피해 ^ hitPow). 센 무기 하나로 바로 쓰러지지 않게 눌러 준다
  armor: 0.05,             // 방어 1마다 사람에게 받는 피해 감소 비율 (최대 40%)
  hitCap: 0.25,            // 사람에게 1초에 잃을 수 있는 최대 체력의 비율
  slow: 0.7,               // 고드름에 맞은 사람의 이동 속도
  credit: 8,               // 사람에게 맞고 이 시간(초) 안에 몬스터·구름에 쓰러져도 때린 사람의 공
  loot: { chest: 1, meat: 1, xp: 0.6 }, // 쓰러진 사람이 떨어뜨리는 것 (xp = 그 레벨에 필요한 경험치의 배수)
  pick: 10, chest: 2.5,    // 고르기·상자 창 시간(초)
  away: 15,                // 소식이 끊기고 이만큼 지나면 탈락(초). 그동안 캐릭터는 그 자리에 서 있고 맞는다
};
