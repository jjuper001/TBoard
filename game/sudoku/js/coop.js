// 협동 스도쿠의 규칙 (네트워크·DOM 없음, 테스트에서도 import)
// - 대기실(phase 'wait')에서 난이도·단계를 고르고 시작하면(phase 'play') 숫자가 보인다 (참가자 누구나)
// - 한 판을 여럿이 같이 채운다. 맞는 숫자를 먼저 넣은 사람 +10점, 틀린 숫자 -5점(그 숫자는 놓이지 않음)
// - 틀린 숫자는 그 칸에 틀린 사람 이름으로 남아 모두에게 보이고(wrong), 같은 칸에 같은 숫자는 다시 넣을 수 없다
// - 판정 담당(화면에 안 보이는 정리 역할)이 handle()로 판정해 이벤트를 만들고, 모두가 apply()로 같은 이벤트를 순서대로 적용한다
//   (연결·동기화는 common/session.js)
// - 이벤트마다 seq(일련번호)가 있어서, 빠진 이벤트가 있으면 전체 상태(snapshot)를 다시 받는다
// - 아이템전(items: true, 기획 docs/design/sudoku-item/plan.md): 들어올 때 무작위 아이템 1개, 숨은 선물 칸(빈칸의 25%)을
//   맞히면 1개 더. 쓰면(use) 나를 뺀 모두에게 미니게임(방패만 나에게). 미니게임에서 쳐내기·때리기·터뜨리기는 +1점(bonus)
//   선물 칸·아이템 종류는 판정 담당이 정해 이벤트에 담는다. 미니게임 진행은 맞은 사람 화면에서만 (items.js의 Effects)
//   맞은 사람 화면은 지금 당하고 있는 효과 목록이 바뀔 때만 알린다(fx) → 상태 fx에 담겨 모두의 이름표 아래에 보임
import { stagePuzzle, toText, fromText, STAGES, LEVELS } from './sudoku.js?v=7213fb1d';
import { MAX_PLAYERS, COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=7213fb1d';
import { isItem, isAttack, randomItem, pickGifts, BONUS, PRIZE, PRIZE_MAX, isFxList } from './items.js?v=7213fb1d';

export { MAX_PLAYERS, COLORS };
export const POINTS = { hit: 10, miss: -5, bonus: 1 }; // bonus는 n이 없을 때(예전 이벤트) 기본값
/** 한 사람이 받을 수 있는 +1점 횟수의 상한 (쌓이기만 하는 것을 막음) */
const CREDIT_MAX = 200;
const isPrize = (n) => Number.isInteger(n) && n >= 1 && n <= PRIZE_MAX;

const isCell = (i) => Number.isInteger(i) && i >= 0 && i <= 80;
const isGiftList = (g) => Array.isArray(g) && g.length <= 81 && g.every(isCell) && new Set(g).size === g.length;
const isBag = (b) => !!b && typeof b === 'object' && !Array.isArray(b)
  && Object.entries(b).every(([k, n]) => isItem(k) && Number.isInteger(n) && n >= 0 && n <= 999);

const isStage = (n) => Number.isInteger(n) && n >= 1 && n <= STAGES;

function isValidEvent(e) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.seq) || !Number.isInteger(e.round) || !isId(e.player)) return false;
  if (e.type === 'join') return cleanName(e.name) === e.name && typeof e.member === 'boolean' && (e.item === undefined || isItem(e.item));
  if (e.type === 'setup') return LEVELS.some((l) => l.key === e.level) && isStage(e.stage);
  if (e.type === 'start') return true;
  if (e.type === 'next') {
    if (!isStage(e.stage)) return false;
    if (e.gifts !== undefined && !isGiftList(e.gifts)) return false;
    return e.give === undefined || (!!e.give && typeof e.give === 'object' && Object.entries(e.give).every(([id, k]) => isId(id) && isItem(k)));
  }
  if (e.type === 'hit' || e.type === 'miss') {
    if (e.item !== undefined && (e.type !== 'hit' || !isItem(e.item))) return false;
    return Number.isInteger(e.i) && e.i >= 0 && e.i <= 80 && Number.isInteger(e.d) && e.d >= 1 && e.d <= 9;
  }
  if (e.type === 'use') return isItem(e.item);
  if (e.type === 'bonus') return e.n === undefined || isPrize(e.n);
  if (e.type === 'fx') return isFxList(e.list);
  return false;
}

export class CoopGame {
  constructor({ level, stage, round = 1, phase = 'wait', values, owner, wrong, players = {}, order = [], seq = 0, items = false, gifts, bags, credit, fx }) {
    this.round = round; // 같은 방에서 몇 번째 판인지
    this.phase = phase; // 'wait' 대기실 | 'play' 진행 중
    this.items = items === true; // 아이템전인지
    this.#setPuzzle(level, stage);
    if (gifts) this.gifts = new Set(gifts); // 아직 아무도 맞히지 않은 숨은 선물 칸
    this.bags = structuredClone(bags ?? {});     // id → { 아이템: 개수 } (화면에는 본인 것만 보임)
    this.credit = structuredClone(credit ?? {}); // id → 미니게임에서 더 받을 수 있는 +1점 횟수
    this.fx = structuredClone(fx ?? {});         // id → 지금 당하고 있는 효과 목록 (걸린 순서, 이름표 아래)
    if (values) this.values = values.slice();
    if (owner) this.owner = owner.slice(); // 칸을 채운 사람 id
    if (wrong) for (const [i, d, id] of wrong) this.wrong.set(i * 10 + d, id); // 틀린 숫자: 칸×10+숫자 → 틀린 사람 id
    this.players = structuredClone(players); // id → { name, color, member, score }
    this.order = order.slice(); // 들어온 순서 (색깔 배정용)
    this.seq = seq;
  }

  #setPuzzle(level, stage) {
    const { puzzle, solution } = stagePuzzle(level, stage);
    this.level = level;
    this.stage = stage;
    this.puzzle = puzzle;
    this.solution = solution;
    this.values = puzzle.slice();
    this.owner = Array(81).fill(null);
    this.wrong = new Map();
    this.gifts = new Set();
  }

  /** 새 판 (phase: 'wait' 대기실부터 | 'play' 바로 시작). 같은 방의 다음 판이면 참가자는 이어 가고 점수는 0으로 */
  /** items: 아이템전이면 true (선물 칸을 정하고, 이어 가는 참가자에게 아이템 1개씩) */
  static create(level, stage, previous, phase = 'wait', { items = false, random = Math.random } = {}) {
    const game = new CoopGame({ level, stage, round: (previous?.round ?? 0) + 1, phase, items });
    if (game.items) game.gifts = new Set(pickGifts(game.puzzle, random));
    if (previous) {
      for (const id of previous.order) {
        game.players[id] = { ...previous.players[id], score: 0 };
        game.order.push(id);
        if (game.items) game.bags[id] = { [randomItem(random)]: 1 };
      }
    }
    return game;
  }

  static randomStage(random = Math.random) {
    return 1 + Math.floor(random() * STAGES);
  }

  /** 네트워크로 받은 상태 검사 (다른 사람이 보낸 것이라 형식이 틀릴 수 있음) */
  static isValidSnapshot(s) {
    if (!s || typeof s !== 'object') return false;
    if (!LEVELS.some((l) => l.key === s.level)) return false;
    if (!Number.isInteger(s.stage) || s.stage < 1 || s.stage > STAGES) return false;
    if (!Number.isInteger(s.round) || s.round < 1 || !Number.isInteger(s.seq) || s.seq < 0) return false;
    if (!['wait', 'play'].includes(s.phase)) return false;
    if (typeof s.values !== 'string' || !/^[0-9]{81}$/.test(s.values)) return false;
    if (!Array.isArray(s.owner) || s.owner.length !== 81 || !s.owner.every((o) => o === null || isId(o))) return false;
    if (s.wrong !== undefined && !(Array.isArray(s.wrong) && s.wrong.length <= 81 * 9 && s.wrong.every((w) =>
      Array.isArray(w) && Number.isInteger(w[0]) && w[0] >= 0 && w[0] <= 80 && Number.isInteger(w[1]) && w[1] >= 1 && w[1] <= 9 && isId(w[2])))) return false;
    if (!Array.isArray(s.order) || s.order.length > MAX_PLAYERS || !s.order.every(isId)) return false;
    if (!s.players || typeof s.players !== 'object') return false;
    if (s.items !== undefined && typeof s.items !== 'boolean') return false;
    if (s.gifts !== undefined && !isGiftList(s.gifts)) return false;
    if (s.bags !== undefined && !(s.bags && typeof s.bags === 'object' && Object.entries(s.bags).every(([id, b]) => isId(id) && isBag(b)))) return false;
    if (s.credit !== undefined && !(s.credit && typeof s.credit === 'object' && Object.entries(s.credit).every(([id, n]) => isId(id) && Number.isInteger(n) && n >= 0 && n <= CREDIT_MAX))) return false;
    if (s.fx !== undefined && !(s.fx && typeof s.fx === 'object' && !Array.isArray(s.fx) && Object.entries(s.fx).every(([id, l]) => isId(id) && isFxList(l)))) return false;
    return s.order.every((id) => isValidPlayer(s.players[id]) && Number.isInteger(s.players[id].score));
  }

  snapshot() {
    return {
      level: this.level, stage: this.stage, round: this.round, phase: this.phase, seq: this.seq,
      values: toText(this.values), owner: this.owner.slice(),
      wrong: [...this.wrong].map(([k, id]) => [Math.floor(k / 10), k % 10, id]),
      players: structuredClone(this.players), order: this.order.slice(),
      ...(this.items ? { items: true, gifts: [...this.gifts].sort((a, b) => a - b), bags: structuredClone(this.bags), credit: structuredClone(this.credit), fx: structuredClone(this.fx) } : {}),
    };
  }

  static fromSnapshot(s) {
    return new CoopGame({ ...s, values: fromText(s.values) });
  }

  /** snapshot이 지금 상태보다 새것인지 */
  isNewer(s) {
    return s.round > this.round || (s.round === this.round && s.seq > this.seq);
  }

  isGiven(i) { return this.puzzle[i] !== 0; }

  /** 칸 i에서 이미 틀린 숫자인지 (틀린 사람 id, 아니면 undefined) */
  wrongBy(i, d) { return this.wrong.get(i * 10 + d); }

  /** 칸 i의 틀린 숫자들: { d: 틀린 사람 id } */
  wrongsAt(i) {
    const out = {};
    for (let d = 1; d <= 9; d++) { const id = this.wrong.get(i * 10 + d); if (id) out[d] = id; }
    return out;
  }
  get playing() { return this.phase === 'play'; }
  get done() { return this.playing && this.values.every((v) => v !== 0); }
  get full() { return this.order.length >= MAX_PLAYERS; }

  /** 내 가방 { 아이템: 개수 } */
  bagOf(id) { return this.bags[id] ?? {}; }
  /** 아이템 개수 */
  countOf(id, item) { return this.bags[id]?.[item] ?? 0; }
  /** 그 사람이 지금 당하고 있는 효과 목록 (걸린 순서) */
  fxOf(id) { return this.fx[id] ?? []; }

  /** 점수 순위 (같은 점수면 먼저 들어온 순서) */
  ranking() {
    return this.order.map((id) => ({ id, ...this.players[id] }))
      .sort((a, b) => b.score - a.score || this.order.indexOf(a.id) - this.order.indexOf(b.id));
  }

  // ── 판정 담당이 부르는 함수: 이벤트를 만들고 바로 적용한 뒤 돌려준다 (보낼 것이 없으면 null) ──

  /**
   * 요청 판정: { type: 'join', name, member } | { type: 'try', i, d }
   *   참가자 누구나: { type: 'setup', level, stage } (대기실에서 난이도·단계) | { type: 'start' }
   *                  { type: 'next', stage } (다 채운 뒤 같은 난이도로 다음 판)
   */
  handle(id, req) {
    if (req?.type === 'join') return this.join(id, req.name, req.member === true);
    if (req?.type === 'try') return this.judge(id, req.i, req.d);
    if (req?.type === 'setup') {
      if (!this.players[id] || this.playing || !LEVELS.some((l) => l.key === req.level) || !isStage(req.stage)) return null;
      if (req.level === this.level && req.stage === this.stage) return null;
      return this.#emit({ type: 'setup', player: id, level: req.level, stage: req.stage });
    }
    if (req?.type === 'start') {
      if (this.playing || !this.players[id]) return null;
      return this.#emit({ type: 'start', player: id });
    }
    if (req?.type === 'next') {
      if (!this.players[id] || !this.done) return null;
      const stage = isStage(req.stage) ? req.stage : CoopGame.randomStage();
      const ev = { type: 'next', player: id, stage };
      if (this.items) {
        // 아이템전 다음 판: 새 선물 칸, 가방은 비우고 모두에게 처음 아이템 1개씩
        ev.gifts = pickGifts(stagePuzzle(this.level, stage).puzzle);
        ev.give = Object.fromEntries(this.order.map((p) => [p, randomItem()]));
      }
      return this.#emit(ev);
    }
    if (req?.type === 'use') {
      // 아이템 쓰기: 가지고 있어야 함, 진행 중일 때만
      if (!this.items || !this.players[id] || !this.playing || this.done || !isItem(req.item) || this.countOf(id, req.item) < 1) return null;
      return this.#emit({ type: 'use', player: id, item: req.item });
    }
    if (req?.type === 'bonus') {
      // 미니게임 점수: 맞은 아이템이 준 점수만큼만 (얼음 9·폭탄 3×2·두더지 4·풍선 8·물 5)
      const n = req.n ?? POINTS.bonus;
      if (!isPrize(n)) return null;
      if (!this.items || !this.players[id] || !this.playing || !((this.credit[id] ?? 0) >= n)) return null;
      return this.#emit({ type: 'bonus', player: id, n });
    }
    if (req?.type === 'fx') {
      // 내 화면의 효과 목록이 바뀜 (맞은 사람 화면이 바뀔 때만 보냄). 같은 목록이면 무시
      if (!this.items || !this.players[id] || !isFxList(req.list)) return null;
      if (this.fxOf(id).join() === req.list.join()) return null;
      return this.#emit({ type: 'fx', player: id, list: req.list.slice() });
    }
    return null;
  }

  /** 참가. 이미 있으면 이름·회원 여부만 바꾼다 */
  join(id, name, member = false) {
    name = cleanName(name);
    if (!name || !isId(id)) return null;
    const p = this.players[id];
    if (p && p.name === name && p.member === member) return null;
    if (!p && this.full) return null;
    const ev = { type: 'join', player: id, name, member };
    if (this.items && !p) ev.item = randomItem(); // 아이템전: 처음 들어오면 무작위 1개
    return this.#emit(ev);
  }

  /** 숫자 d를 칸 i에 넣으려는 시도 채점. 이미 찬 칸이거나 이미 틀린 숫자면 null */
  judge(id, i, d) {
    if (!this.players[id] || !this.playing || this.done) return null;
    if (!Number.isInteger(i) || i < 0 || i > 80 || !Number.isInteger(d) || d < 1 || d > 9) return null;
    if (this.values[i] !== 0 || this.wrongBy(i, d)) return null;
    const ev = { type: this.solution[i] === d ? 'hit' : 'miss', player: id, i, d };
    if (ev.type === 'hit' && this.items && this.gifts.has(i)) ev.item = randomItem(); // 숨은 선물 칸
    return this.#emit(ev);
  }

  #give(id, item) {
    if (!isItem(item)) return;
    const bag = this.bags[id] ?? (this.bags[id] = {});
    bag[item] = (bag[item] ?? 0) + 1;
  }

  #emit(event) {
    event.seq = this.seq + 1;
    event.round = this.round;
    this.apply(event);
    return event;
  }

  // ── 모두가 부르는 함수 ──

  /**
   * 이벤트 적용. 결과: 'ok' 적용함, 'old' 이미 적용했거나 지난 판, 'gap' 중간 이벤트가 빠짐(전체 상태 필요)
   */
  apply(e) {
    if (!isValidEvent(e)) return 'old';
    if (e.round !== this.round || e.seq <= this.seq) return e.round > this.round ? 'gap' : 'old';
    if (e.seq !== this.seq + 1) return 'gap';
    if (e.type === 'join') {
      if (this.players[e.player]) Object.assign(this.players[e.player], { name: e.name, member: e.member });
      else {
        this.players[e.player] = { name: e.name, color: COLORS[this.order.length % COLORS.length], member: e.member, score: 0 };
        this.order.push(e.player);
        if (this.items && e.item) this.#give(e.player, e.item);
      }
    } else if (!this.players[e.player]) {
      return 'gap'; // 모르는 사람의 이벤트: 상태가 어긋남
    } else if (e.type === 'setup') {
      if (this.playing) return 'gap';
      this.#setPuzzle(e.level, e.stage);
    } else if (e.type === 'start') {
      this.phase = 'play';
    } else if (e.type === 'next') {
      // 다음 판: 같은 난이도·새 단계, 점수 0, 판 번호 +1
      if (!this.done) return 'gap';
      this.round += 1;
      this.#setPuzzle(this.level, e.stage);
      for (const id of this.order) this.players[id].score = 0;
      this.phase = 'play';
      if (this.items) {
        this.gifts = new Set(e.gifts ?? []);
        this.bags = {};
        this.credit = {};
        this.fx = {};
        for (const [id, item] of Object.entries(e.give ?? {})) if (this.players[id]) this.#give(id, item);
      }
    } else if (e.type === 'hit') {
      if (!this.playing || this.values[e.i] !== 0 || this.solution[e.i] !== e.d) return 'gap';
      this.values[e.i] = e.d;
      this.owner[e.i] = e.player;
      this.players[e.player].score += POINTS.hit;
      if (this.items) {
        this.gifts.delete(e.i);
        if (e.item) this.#give(e.player, e.item);
      }
    } else if (e.type === 'miss') {
      if (this.solution[e.i] === e.d) return 'gap';
      if (!this.wrongBy(e.i, e.d)) this.wrong.set(e.i * 10 + e.d, e.player);
      this.players[e.player].score += POINTS.miss;
    } else if (e.type === 'use') {
      if (!this.items || this.countOf(e.player, e.item) < 1) return 'gap';
      this.bags[e.player][e.item] -= 1;
      if (!this.bags[e.player][e.item]) delete this.bags[e.player][e.item];
      // 공격 아이템: 맞은 사람들이 미니게임에서 받을 수 있는 점수 (횟수 × 한 번 점수)
      if (isAttack(e.item) && BONUS[e.item]) {
        const gain = BONUS[e.item] * (PRIZE[e.item] ?? 1);
        for (const id of this.order) {
          if (id !== e.player) this.credit[id] = Math.min(CREDIT_MAX, (this.credit[id] ?? 0) + gain);
        }
      }
    } else if (e.type === 'bonus') {
      const n = e.n ?? POINTS.bonus;
      if (!this.items || !((this.credit[e.player] ?? 0) >= n)) return 'gap';
      this.credit[e.player] -= n;
      this.players[e.player].score += n;
    } else if (e.type === 'fx') {
      if (!this.items) return 'gap';
      if (e.list.length) this.fx[e.player] = e.list.slice();
      else delete this.fx[e.player];
    }
    this.seq = e.seq;
    return 'ok';
  }
}
