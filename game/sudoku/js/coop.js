// 협동 스도쿠의 규칙 (네트워크·DOM 없음, 테스트에서도 import)
// - 대기실(phase 'wait')에서 난이도·단계를 고르고 시작하면(phase 'play') 숫자가 보인다 (참가자 누구나)
// - 한 판을 여럿이 같이 채운다. 맞는 숫자를 먼저 넣은 사람 +10점, 틀린 숫자 -5점(그 숫자는 놓이지 않음)
// - 틀린 숫자는 그 칸에 틀린 사람 이름으로 남아 모두에게 보이고(wrong), 같은 칸에 같은 숫자는 다시 넣을 수 없다
// - 판정 담당(화면에 안 보이는 정리 역할)이 handle()로 판정해 이벤트를 만들고, 모두가 apply()로 같은 이벤트를 순서대로 적용한다
//   (연결·동기화는 common/session.js)
// - 이벤트마다 seq(일련번호)가 있어서, 빠진 이벤트가 있으면 전체 상태(snapshot)를 다시 받는다
import { stagePuzzle, toText, fromText, STAGES, LEVELS } from './sudoku.js?v=9c42c49';
import { MAX_PLAYERS, COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=9c42c49';

export { MAX_PLAYERS, COLORS };
export const POINTS = { hit: 10, miss: -5 };

const isStage = (n) => Number.isInteger(n) && n >= 1 && n <= STAGES;

function isValidEvent(e) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.seq) || !Number.isInteger(e.round) || !isId(e.player)) return false;
  if (e.type === 'join') return cleanName(e.name) === e.name && typeof e.member === 'boolean';
  if (e.type === 'setup') return LEVELS.some((l) => l.key === e.level) && isStage(e.stage);
  if (e.type === 'start') return true;
  if (e.type === 'next') return isStage(e.stage);
  if (e.type === 'hit' || e.type === 'miss') {
    return Number.isInteger(e.i) && e.i >= 0 && e.i <= 80 && Number.isInteger(e.d) && e.d >= 1 && e.d <= 9;
  }
  return false;
}

export class CoopGame {
  constructor({ level, stage, round = 1, phase = 'wait', values, owner, wrong, players = {}, order = [], seq = 0 }) {
    this.round = round; // 같은 방에서 몇 번째 판인지
    this.phase = phase; // 'wait' 대기실 | 'play' 진행 중
    this.#setPuzzle(level, stage);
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
  }

  /** 새 판 (phase: 'wait' 대기실부터 | 'play' 바로 시작). 같은 방의 다음 판이면 참가자는 이어 가고 점수는 0으로 */
  static create(level, stage, previous, phase = 'wait') {
    const game = new CoopGame({ level, stage, round: (previous?.round ?? 0) + 1, phase });
    if (previous) {
      for (const id of previous.order) {
        game.players[id] = { ...previous.players[id], score: 0 };
        game.order.push(id);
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
    return s.order.every((id) => isValidPlayer(s.players[id]) && Number.isInteger(s.players[id].score));
  }

  snapshot() {
    return {
      level: this.level, stage: this.stage, round: this.round, phase: this.phase, seq: this.seq,
      values: toText(this.values), owner: this.owner.slice(),
      wrong: [...this.wrong].map(([k, id]) => [Math.floor(k / 10), k % 10, id]),
      players: structuredClone(this.players), order: this.order.slice(),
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
      return this.#emit({ type: 'next', player: id, stage });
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
    return this.#emit({ type: 'join', player: id, name, member });
  }

  /** 숫자 d를 칸 i에 넣으려는 시도 채점. 이미 찬 칸이거나 이미 틀린 숫자면 null */
  judge(id, i, d) {
    if (!this.players[id] || !this.playing || this.done) return null;
    if (!Number.isInteger(i) || i < 0 || i > 80 || !Number.isInteger(d) || d < 1 || d > 9) return null;
    if (this.values[i] !== 0 || this.wrongBy(i, d)) return null;
    return this.#emit({ type: this.solution[i] === d ? 'hit' : 'miss', player: id, i, d });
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
    } else if (e.type === 'hit') {
      if (!this.playing || this.values[e.i] !== 0 || this.solution[e.i] !== e.d) return 'gap';
      this.values[e.i] = e.d;
      this.owner[e.i] = e.player;
      this.players[e.player].score += POINTS.hit;
    } else if (e.type === 'miss') {
      if (this.solution[e.i] === e.d) return 'gap';
      if (!this.wrongBy(e.i, e.d)) this.wrong.set(e.i * 10 + e.d, e.player);
      this.players[e.player].score += POINTS.miss;
    }
    this.seq = e.seq;
    return 'ok';
  }
}
