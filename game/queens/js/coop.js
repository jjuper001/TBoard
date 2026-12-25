// 같이 하는 퀸즈의 규칙 (네트워크·DOM 없음, 테스트에서도 import)
// - 같이 하기 방에서 시작하면 바로 진행 중. 한 판을 여럿이 같이 푼다
// - 맞는 자리에 퀸을 먼저 놓은 사람 +10점, 틀린 자리 -5점(퀸은 놓이지 않음)
// - ✕ 표시는 각자 화면에만 (보내지 않음). 단, 누가 틀린 칸은 모두에게 그 사람 색 ✕로 남고(missed) 다시 놓을 수 없다
// - 판정 담당(화면에 안 보이는 정리 역할)이 handle()로 판정해 이벤트를 만들고, 모두가 apply()로 같은 이벤트를 순서대로 적용한다
//   (연결·동기화는 common/session.js). 이벤트마다 seq(일련번호), 빠지면 전체 상태(snapshot)를 다시 받는다
import { stagePuzzle, blockedBy, STAGES, isLevel } from './queens.js?v=46c870ec';
import { MAX_PLAYERS, COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=46c870ec';

export { MAX_PLAYERS, COLORS };
export const POINTS = { hit: 10, miss: -5 };

const isStage = (n) => Number.isInteger(n) && n >= 1 && n <= STAGES;

function isValidEvent(e, cells) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.seq) || !Number.isInteger(e.round) || !isId(e.player)) return false;
  if (e.type === 'join') return cleanName(e.name) === e.name && typeof e.member === 'boolean';
  if (e.type === 'next') return isStage(e.stage);
  if (e.type === 'hit' || e.type === 'miss') return Number.isInteger(e.i) && e.i >= 0 && e.i < cells;
  return false;
}

export class CoopQueens {
  constructor({ level, stage, round = 1, owner, missed, players = {}, order = [], seq = 0 }) {
    this.round = round; // 같은 방에서 몇 번째 판인지
    this.#setPuzzle(level, stage);
    if (owner) this.owner = owner.slice(); // 칸마다 퀸을 놓은 사람 id (없으면 null)
    if (missed) this.missed = missed.slice(); // 칸마다 처음 틀린 사람 id (없으면 null)
    this.players = structuredClone(players); // id → { name, color, member, score }
    this.order = order.slice(); // 들어온 순서 (색깔 배정용)
    this.seq = seq;
  }

  #setPuzzle(level, stage) {
    const { size, regions, solution } = stagePuzzle(level, stage);
    this.level = level;
    this.stage = stage;
    this.n = size;
    this.regions = regions;
    this.solution = new Set(solution);
    this.owner = Array(size * size).fill(null);
    this.missed = Array(size * size).fill(null);
  }

  /** 새 판. 같은 방의 다음 판이면 참가자는 이어 가고 점수는 0으로 */
  static create(level, stage, previous) {
    const game = new CoopQueens({ level, stage, round: (previous?.round ?? 0) + 1 });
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
    if (!s || typeof s !== 'object' || !isLevel(s.level) || !isStage(s.stage)) return false;
    if (!Number.isInteger(s.round) || s.round < 1 || !Number.isInteger(s.seq) || s.seq < 0) return false;
    if (!Array.isArray(s.owner) || !s.owner.every((o) => o === null || isId(o))) return false;
    if (s.missed !== undefined && !(Array.isArray(s.missed) && s.missed.every((o) => o === null || isId(o)))) return false;
    if (!Array.isArray(s.order) || s.order.length > MAX_PLAYERS || !s.order.every(isId)) return false;
    if (!s.players || typeof s.players !== 'object') return false;
    return s.order.every((id) => isValidPlayer(s.players[id]) && Number.isInteger(s.players[id].score));
  }

  snapshot() {
    return {
      level: this.level, stage: this.stage, round: this.round, seq: this.seq, owner: this.owner.slice(), missed: this.missed.slice(),
      players: structuredClone(this.players), order: this.order.slice(),
    };
  }

  static fromSnapshot(s) {
    const game = new CoopQueens(s);
    // 판 크기와 다르거나 정답이 아닌 칸에 퀸이 있으면 받은 상태가 틀린 것: 퀸 정보는 버린다
    if (game.owner.length !== game.n * game.n || game.owner.some((o, i) => o && !game.solution.has(i))) {
      game.owner = Array(game.n * game.n).fill(null);
    }
    // 틀린 칸 표시도 같은 식으로 검사 (정답 칸에 틀림 표시가 있으면 버림)
    if (game.missed.length !== game.n * game.n || game.missed.some((o, i) => o && game.solution.has(i))) {
      game.missed = Array(game.n * game.n).fill(null);
    }
    return game;
  }

  /** snapshot이 지금 상태보다 새것인지 */
  isNewer(s) {
    return s.round > this.round || (s.round === this.round && s.seq > this.seq);
  }

  get placed() { return this.owner.filter(Boolean).length; }
  get done() { return this.placed === this.n; }
  get full() { return this.order.length >= MAX_PLAYERS; }
  hasQueen(i) { return this.owner[i] !== null; }
  /** 누가 이미 틀린 칸인지 (틀린 사람 id, 아니면 null) */
  missedBy(i) { return this.missed[i]; }

  /** 놓인 퀸 때문에 더는 퀸을 놓을 수 없는 칸들 */
  blocked() {
    const set = new Set();
    this.owner.forEach((o, i) => { if (o) for (const j of blockedBy(this.regions, this.n, i)) set.add(j); });
    return set;
  }

  /** 점수 순위 (같은 점수면 먼저 들어온 순서) */
  ranking() {
    return this.order.map((id) => ({ id, ...this.players[id] }))
      .sort((a, b) => b.score - a.score || this.order.indexOf(a.id) - this.order.indexOf(b.id));
  }

  // ── 판정 담당이 부르는 함수: 이벤트를 만들고 바로 적용한 뒤 돌려준다 (보낼 것이 없으면 null) ──

  /** 요청: { type: 'join', name, member } | { type: 'try', i } | { type: 'next', stage } (다 푼 뒤, 참가자 누구나) */
  handle(id, req) {
    if (req?.type === 'join') return this.join(id, req.name, req.member === true);
    if (req?.type === 'try') return this.judge(id, req.i);
    if (req?.type === 'next') {
      if (!this.players[id] || !this.done) return null;
      const stage = isStage(req.stage) ? req.stage : CoopQueens.randomStage();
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

  /** 칸 i에 퀸을 놓으려는 시도 채점. 이미 퀸이 있거나, 놓인 퀸 때문에 막혔거나, 누가 이미 틀린 칸이면 null */
  judge(id, i) {
    if (!this.players[id] || this.done) return null;
    if (!Number.isInteger(i) || i < 0 || i >= this.n * this.n) return null;
    if (this.hasQueen(i) || this.missed[i] || this.blocked().has(i)) return null;
    return this.#emit({ type: this.solution.has(i) ? 'hit' : 'miss', player: id, i });
  }

  #emit(event) {
    event.seq = this.seq + 1;
    event.round = this.round;
    this.apply(event);
    return event;
  }

  // ── 모두가 부르는 함수 ──

  /** 이벤트 적용. 결과: 'ok' 적용함, 'old' 이미 적용했거나 지난 판, 'gap' 중간 이벤트가 빠짐(전체 상태 필요) */
  apply(e) {
    if (!isValidEvent(e, this.n * this.n)) return 'old';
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
    } else if (e.type === 'next') {
      // 다음 판: 같은 난이도·새 단계, 점수 0, 판 번호 +1
      if (!this.done) return 'gap';
      this.round += 1;
      this.#setPuzzle(this.level, e.stage);
      for (const id of this.order) this.players[id].score = 0;
    } else if (e.type === 'hit') {
      if (this.hasQueen(e.i) || !this.solution.has(e.i)) return 'gap';
      this.owner[e.i] = e.player;
      this.players[e.player].score += POINTS.hit;
    } else if (e.type === 'miss') {
      if (this.solution.has(e.i)) return 'gap';
      if (!this.missed[e.i]) this.missed[e.i] = e.player;
      this.players[e.player].score += POINTS.miss;
    }
    this.seq = e.seq;
    return 'ok';
  }
}
