// 협동 스도쿠의 규칙 (네트워크·DOM 없음, 테스트에서도 import)
// - 한 판을 여럿이 같이 채운다. 맞는 숫자를 먼저 넣은 사람 +10점, 틀린 숫자 -5점(그 숫자는 놓이지 않음)
// - 방장(host)이 judge()로 채점해 이벤트를 만들고, 모두가 apply()로 같은 이벤트를 순서대로 적용한다
// - 이벤트마다 seq(일련번호)가 있어서, 빠진 이벤트가 있으면 전체 상태(snapshot)를 다시 받는다
import { stagePuzzle, toText, fromText, STAGES, LEVELS } from './sudoku.js';

export const POINTS = { hit: 10, miss: -5 };
export const MAX_PLAYERS = 6;
// 참가자 색깔 (빨간색 계열은 빼서 오류 표시와 헷갈리지 않게)
export const COLORS = ['#2f6fd0', '#c88a04', '#2b8a3e', '#8b3fd0', '#0c8599', '#8d6e63'];

// 방 코드: 헷갈리는 글자(0/O, 1/I/L)를 뺀 4글자
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeRoomCode(random = Math.random) {
  return Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(random() * CODE_CHARS.length)]).join('');
}
export const isRoomCode = (s) => typeof s === 'string' && new RegExp(`^[${CODE_CHARS}]{4}$`).test(s);

/** 이름 정리: 앞뒤 공백 제거, 12자까지. 비면 null */
export function cleanName(name) {
  const s = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 12);
  return s || null;
}

// 네트워크로 받은 데이터 검사 (다른 사람이 보낸 것이라 형식이 틀릴 수 있음)
const isId = (x) => typeof x === 'string' && x.length > 0 && x.length <= 40;
export function isValidSnapshot(s) {
  if (!s || typeof s !== 'object') return false;
  if (!LEVELS.some((l) => l.key === s.level)) return false;
  if (!Number.isInteger(s.stage) || s.stage < 1 || s.stage > STAGES) return false;
  if (!Number.isInteger(s.round) || s.round < 1 || !Number.isInteger(s.seq) || s.seq < 0) return false;
  if (typeof s.values !== 'string' || !/^[0-9]{81}$/.test(s.values)) return false;
  if (!Array.isArray(s.owner) || s.owner.length !== 81 || !s.owner.every((o) => o === null || isId(o))) return false;
  if (!Array.isArray(s.order) || s.order.length > MAX_PLAYERS || !s.order.every(isId)) return false;
  if (!s.players || typeof s.players !== 'object') return false;
  return s.order.every((id) => {
    const p = s.players[id];
    return p && cleanName(p.name) === p.name && COLORS.includes(p.color) && Number.isInteger(p.score);
  });
}

function isValidEvent(e) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.seq) || !Number.isInteger(e.round) || !isId(e.player)) return false;
  if (e.type === 'join') return cleanName(e.name) === e.name;
  if (e.type === 'hit' || e.type === 'miss') {
    return Number.isInteger(e.i) && e.i >= 0 && e.i <= 80 && Number.isInteger(e.d) && e.d >= 1 && e.d <= 9;
  }
  return false;
}

export class CoopGame {
  constructor({ level, stage, round = 1, values, owner, players = {}, order = [], seq = 0 }) {
    const { puzzle, solution } = stagePuzzle(level, stage);
    this.level = level;
    this.stage = stage;
    this.round = round; // 같은 방에서 몇 번째 판인지
    this.puzzle = puzzle;
    this.solution = solution;
    this.values = values ? values.slice() : puzzle.slice();
    this.owner = owner ? owner.slice() : Array(81).fill(null); // 칸을 채운 사람 id
    this.players = structuredClone(players); // id → { name, color, score }
    this.order = order.slice(); // 들어온 순서 (색깔 배정용)
    this.seq = seq;
  }

  /** 새 판. 같은 방의 다음 판이면 참가자는 이어 가고 점수는 0으로 */
  static create(level, stage, previous) {
    const game = new CoopGame({ level, stage, round: (previous?.round ?? 0) + 1 });
    if (previous) {
      for (const id of previous.order) {
        const p = previous.players[id];
        game.players[id] = { name: p.name, color: p.color, score: 0 };
        game.order.push(id);
      }
    }
    return game;
  }

  static randomStage(random = Math.random) {
    return 1 + Math.floor(random() * STAGES);
  }

  snapshot() {
    return {
      level: this.level, stage: this.stage, round: this.round, seq: this.seq,
      values: toText(this.values), owner: this.owner.slice(),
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
  get done() { return this.values.every((v) => v !== 0); }
  get full() { return this.order.length >= MAX_PLAYERS; }

  /** 점수 순위 (같은 점수면 먼저 들어온 순서) */
  ranking() {
    return this.order.map((id) => ({ id, ...this.players[id] }))
      .sort((a, b) => b.score - a.score || this.order.indexOf(a.id) - this.order.indexOf(b.id));
  }

  // ── 방장만 부르는 함수: 이벤트를 만들고 바로 적용한 뒤 돌려준다 (보낼 것이 없으면 null) ──

  /** 참가. 이미 있으면 이름만 바꾼다 */
  join(id, name) {
    name = cleanName(name);
    if (!name) return null;
    if (this.players[id]?.name === name) return null;
    if (!this.players[id] && this.full) return null;
    return this.#emit({ type: 'join', player: id, name });
  }

  /** 숫자 d를 칸 i에 넣으려는 시도 채점. 이미 찬 칸이면 null (늦게 온 시도) */
  judge(id, i, d) {
    if (!this.players[id] || this.done) return null;
    if (!Number.isInteger(i) || i < 0 || i > 80 || !Number.isInteger(d) || d < 1 || d > 9) return null;
    if (this.values[i] !== 0) return null;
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
      if (this.players[e.player]) this.players[e.player].name = e.name;
      else {
        this.players[e.player] = { name: e.name, color: COLORS[this.order.length % COLORS.length], score: 0 };
        this.order.push(e.player);
      }
    } else if (!this.players[e.player]) {
      return 'gap'; // 모르는 사람의 이벤트: 상태가 어긋남
    } else if (e.type === 'hit') {
      if (this.values[e.i] !== 0 || this.solution[e.i] !== e.d) return 'gap';
      this.values[e.i] = e.d;
      this.owner[e.i] = e.player;
      this.players[e.player].score += POINTS.hit;
    } else if (e.type === 'miss') {
      this.players[e.player].score += POINTS.miss;
    }
    this.seq = e.seq;
    return 'ok';
  }
}
