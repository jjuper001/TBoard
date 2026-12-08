// 스도쿠 아이템전의 아이템 정의와 미니게임 상태 (네트워크·DOM 없음, 테스트에서도 import)
// 기획: docs/design/sudoku-item/plan.md
// - 아이템 6개: 물뿌리기·얼음·폭탄·두더지·풍선(나를 뺀 모두에게) + 방패(나에게)
// - 판정(선물 칸·지급·사용·+1점)은 coop.js의 CoopGame이 하고, 여기 Effects는 "맞은 사람 화면"에서만 도는 미니게임 상태다
//   (시각 now와 난수 random을 밖에서 받아서 테스트에서 시간을 마음대로 돌릴 수 있다)
import { PEERS } from './sudoku.js?v=1b15db8';

export const ITEMS = {
  water: { name: '물뿌리기', emoji: '🪣', desc: '판이 물에 젖어 흐려져요. 문질러 닦아요', ms: 10000 },
  ice: { name: '얼음', emoji: '🧊', desc: '상자 9개가 얼어요. 세 번 두드려 깨요', ms: 15000 },
  bomb: { name: '폭탄', emoji: '💣', desc: '폭탄 3개가 날아와요. 눌러서 쳐내요', ms: 0 },
  mole: { name: '두더지', emoji: '🐹', desc: '두더지가 4번 나와요. 때려요', ms: 0 },
  balloon: { name: '풍선', emoji: '🎈', desc: '큰 풍선 8개가 판을 가려요. 터뜨려요', ms: 10000 },
  shield: { name: '방패', emoji: '🛡️', desc: '걸린 효과를 모두 풀고 10초 동안 막아요', ms: 10000 },
};
export const ITEM_KINDS = Object.keys(ITEMS);
export const isItem = (k) => typeof k === 'string' && Object.hasOwn(ITEMS, k);
/** 나를 뺀 모두에게 쓰는 아이템인지 (방패만 나에게) */
export const isAttack = (k) => isItem(k) && k !== 'shield';

/** 선물 칸 비율: 그 판 빈칸의 25% */
export const GIFT_RATE = 0.25;
/** 미니게임에서 +1점을 받을 수 있는 횟수 (폭탄 3개, 두더지 4번, 풍선 8개) */
export const BONUS = { bomb: 3, mole: 4, balloon: 8 };

// 미니게임 시간 (밀리초)
export const ICE_TAPS = 3;          // 세 번째 두드림에 깨짐
export const BOMB_FLY_MS = 2600;    // 폭탄 하나가 날아오는 시간
export const BOMB_GAP_MS = 700;     // 폭탄 사이 간격
export const SOOT_MS = 5000;        // 못 막은 폭탄의 그을음
export const MOLE_UP_MS = 1300;     // 두더지가 나와 있는 시간
export const MOLE_GAP_MS = 500;     // 두더지 사이 간격
export const HOLE_MS = 8000;        // 놓친 두더지 구멍
export const BALLOONS = 8;

export function randomItem(random = Math.random) {
  return ITEM_KINDS[Math.floor(random() * ITEM_KINDS.length) % ITEM_KINDS.length];
}

/** 선물 칸 고르기: 빈칸(puzzle에서 0)의 25%를 무작위로 (적어도 1칸). 칸 번호 오름차순 */
export function pickGifts(puzzle, random = Math.random) {
  const blanks = [];
  puzzle.forEach((v, i) => { if (v === 0) blanks.push(i); });
  const n = blanks.length ? Math.max(1, Math.round(blanks.length * GIFT_RATE)) : 0;
  for (let k = blanks.length - 1; k > 0; k--) {
    const j = Math.floor(random() * (k + 1));
    [blanks[k], blanks[j]] = [blanks[j], blanks[k]];
  }
  return blanks.slice(0, n).sort((a, b) => a - b);
}

/** 가방(아이템 → 개수)을 [{ kind, n }] 목록으로 (정의 순서) */
export function bagList(bag = {}) {
  return ITEM_KINDS.filter((k) => bag[k] > 0).map((k) => ({ kind: k, n: bag[k] }));
}

export const boxOf = (i) => Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3);
/** 상자 b(0~8)의 칸 9개 */
export const boxCells = (b) => {
  const r0 = Math.floor(b / 3) * 3, c0 = (b % 3) * 3;
  const out = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push((r0 + r) * 9 + c0 + c);
  return out;
};

/**
 * 내 화면에 걸린 효과들 (맞은 사람 화면에서만 진행)
 * - hit(kind, now, { empty }) 효과 걸기. 같은 효과가 또 오면 시간만 처음부터. 방패가 켜져 있으면 막고 'blocked'
 * - tick(now) 시간이 지나 바뀐 것 처리 → 일어난 일 목록 [{ type: 'land'|'miss'|'end', ... }]
 * - 누르기: wipe(i) 물 닦기, tapIce(b) 얼음 두드리기, hitBomb(k), hitMole(), popBalloon(k) → +1점이면 true
 * - canSelect(i) / hides(i): 그 칸을 고를 수 있는지, 숫자를 가리는지
 */
export class Effects {
  constructor(random = Math.random) {
    this.random = random;
    this.clear();
    this.shieldUntil = 0;
  }

  clear() {
    this.water = null;    // { until, wet: Set(칸) }
    this.ice = null;      // { until, taps: [상자마다 두드린 횟수] }
    this.bombs = [];      // [{ k, at(날기 시작), land(떨어지는 시각), box, x, done }]
    this.soot = new Map(); // 상자 → 사라지는 시각
    this.mole = null;     // { left(남은 횟수), cell, upAt, downAt, nextAt, empty() }
    this.holes = new Map(); // 칸 → 메워지는 시각
    this.balloons = null; // { until, list: [{ k, x, popped }] }
    this.seq = 0;
  }

  shielded(now) { return now < this.shieldUntil; }

  /** 걸려 있는 효과가 있는지 */
  active() {
    return !!(this.water || this.ice || this.bombs.some((b) => !b.done) || this.soot.size || this.mole || this.holes.size || this.balloons);
  }

  /**
   * 효과 걸기. empty: 지금 판의 빈칸 목록을 돌려주는 함수 (두더지가 나올 칸)
   * 결과: 'ok' 걸림 | 'blocked' 방패로 막음 | 'shield' 방패 켬
   */
  hit(kind, now, { empty = () => [] } = {}) {
    if (kind === 'shield') {
      this.clear();
      this.shieldUntil = now + ITEMS.shield.ms;
      return 'shield';
    }
    if (!isAttack(kind)) return 'blocked';
    if (this.shielded(now)) return 'blocked';
    const r = this.random;
    if (kind === 'water') {
      this.water = { until: now + ITEMS.water.ms, wet: new Set(Array.from({ length: 81 }, (_, i) => i)) };
    } else if (kind === 'ice') {
      // 같은 효과가 또 오면 시간만 처음부터 (이미 깬 상자는 다시 얼림)
      this.ice = { until: now + ITEMS.ice.ms, taps: Array(9).fill(0) };
    } else if (kind === 'bomb') {
      const start = Math.max(now, ...this.bombs.filter((b) => !b.done).map((b) => b.at + BOMB_GAP_MS));
      for (let k = 0; k < BONUS.bomb; k++) {
        const at = start + k * BOMB_GAP_MS;
        this.bombs.push({ k: ++this.seq, at, land: at + BOMB_FLY_MS, box: Math.floor(r() * 9), x: r(), done: false });
      }
    } else if (kind === 'mole') {
      this.mole = { left: BONUS.mole, cell: null, upAt: 0, downAt: 0, nextAt: now + 300, empty };
    } else if (kind === 'balloon') {
      this.balloons = {
        until: now + ITEMS.balloon.ms,
        list: Array.from({ length: BALLOONS }, (_, k) => ({ k: ++this.seq, x: (k + r() * 0.8) / BALLOONS, delay: Math.floor(r() * 600), popped: false })),
      };
    }
    return 'ok';
  }

  /** 시간 진행. 일어난 일 목록 */
  tick(now) {
    const out = [];
    if (this.water && now >= this.water.until) { this.water = null; out.push({ type: 'end', kind: 'water' }); }
    if (this.ice && now >= this.ice.until) { this.ice = null; out.push({ type: 'end', kind: 'ice' }); }
    if (this.balloons && now >= this.balloons.until) { this.balloons = null; out.push({ type: 'end', kind: 'balloon' }); }
    for (const b of this.bombs) {
      if (!b.done && now >= b.land) {
        b.done = true;
        this.soot.set(b.box, now + SOOT_MS);
        out.push({ type: 'land', kind: 'bomb', box: b.box, k: b.k });
      }
    }
    this.bombs = this.bombs.filter((b) => !b.done);
    for (const [box, until] of this.soot) if (now >= until) { this.soot.delete(box); out.push({ type: 'end', kind: 'soot', box }); }
    for (const [i, until] of this.holes) if (now >= until) { this.holes.delete(i); out.push({ type: 'end', kind: 'hole', i }); }
    const m = this.mole;
    if (m) {
      if (m.cell !== null && now >= m.downAt) {
        // 놓침: 그 칸에 구멍
        this.holes.set(m.cell, now + HOLE_MS);
        out.push({ type: 'miss', kind: 'mole', i: m.cell });
        m.cell = null;
        m.left -= 1;
        m.nextAt = now + MOLE_GAP_MS;
      }
      if (m.left <= 0) { this.mole = null; out.push({ type: 'end', kind: 'mole' }); }
      else if (m.cell === null && now >= m.nextAt) {
        const spots = m.empty().filter((i) => !this.holes.has(i));
        if (spots.length) {
          m.cell = spots[Math.floor(this.random() * spots.length)];
          m.upAt = now;
          m.downAt = now + MOLE_UP_MS;
          out.push({ type: 'up', kind: 'mole', i: m.cell });
        } else { this.mole = null; out.push({ type: 'end', kind: 'mole' }); } // 빈칸이 없으면 끝
      }
    }
    if (this.shieldUntil && now >= this.shieldUntil) { this.shieldUntil = 0; out.push({ type: 'end', kind: 'shield' }); }
    return out;
  }

  /** 물 닦기 (누르든 끌든). 닦았으면 true */
  wipe(i) {
    if (!this.water || !this.water.wet.has(i)) return false;
    this.water.wet.delete(i);
    if (!this.water.wet.size) this.water = null;
    return true;
  }

  /** 얼음 두드리기. 결과: 두드린 횟수(1, 2), 깨지면 3, 얼음이 없으면 0 */
  tapIce(b) {
    if (!this.ice || !(b >= 0 && b < 9) || this.ice.taps[b] >= ICE_TAPS) return 0;
    const n = ++this.ice.taps[b];
    if (this.ice.taps.every((t) => t >= ICE_TAPS)) this.ice = null;
    return n;
  }
  iceAt(b) { return this.ice ? this.ice.taps[b] : ICE_TAPS; }

  /** 날아오는 폭탄 쳐내기 → +1점이면 true */
  hitBomb(k, now) {
    const b = this.bombs.find((x) => x.k === k && !x.done);
    if (!b || now < b.at || now >= b.land) return false;
    b.done = true;
    this.bombs = this.bombs.filter((x) => !x.done);
    return true;
  }

  /** 두더지 때리기 → +1점이면 true */
  hitMole(now) {
    const m = this.mole;
    if (!m || m.cell === null || now >= m.downAt) return false;
    m.cell = null;
    m.left -= 1;
    m.nextAt = now + MOLE_GAP_MS;
    if (m.left <= 0) this.mole = null;
    return true;
  }

  /** 풍선 터뜨리기 → +1점이면 true */
  popBalloon(k) {
    const b = this.balloons?.list.find((x) => x.k === k);
    if (!b || b.popped) return false;
    b.popped = true;
    if (this.balloons.list.every((x) => x.popped)) this.balloons = null;
    return true;
  }

  /** 칸 i의 숫자를 가리는지 (두더지 구멍·그을음) */
  hides(i) { return this.holes.has(i) || this.soot.has(boxOf(i)); }

  /** 칸 i를 고를 수 있는지 (젖은 칸·얼어 있는 상자·그을음·구멍은 못 고름) */
  canSelect(i) {
    if (this.water?.wet.has(i)) return false;
    if (this.ice && this.ice.taps[boxOf(i)] < ICE_TAPS) return false;
    return !this.hides(i);
  }
}

export { PEERS };
