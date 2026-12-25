// 사다리 게임 규칙 (네트워크·DOM 없음, 테스트에서도 import)
// - 사다리: 세로줄(lanes)과 그 사이 가로줄(rungs). 같은 높이에서 가로줄이 붙어 있지 않게 만든다
// - 위에서 출발해 가로줄을 만나면 옆 줄로 건너가며 내려간다 → 출발점마다 도착점이 하나씩 (서로 겹치지 않음)
// - 같이 하기: LadderRoom (방장이 handle()로 판정, 모두가 apply()로 적용. 연결은 common/session.js)
import { MAX_PLAYERS, COLORS, cleanName, cleanText, isId, isValidPlayer, rng } from '../../common/util.js?v=7213fb1d';

export const MIN_LANES = 2;
export const MAX_LANES = MAX_PLAYERS; // 20
export const RESULT_MAX = 12; // 결과 글자 수
export const DEFAULT_LANES = 4;

/** 기본 결과: 당첨 1개 + 나머지 꽝 */
export function defaultResults(lanes) {
  return Array.from({ length: lanes }, (_, i) => (i === 0 ? '당첨' : '꽝'));
}

export const WIN = '당첨';
export const LOSE = '꽝';
const isWin = (t) => /^당첨\d*$/.test(t);

/** 당첨이 여러 개면 왼쪽부터 당첨1, 당첨2… 하나면 그냥 당첨 */
export function numberWins(results) {
  const wins = results.filter(isWin).length;
  let n = 0;
  return results.map((t) => (isWin(t) ? (wins > 1 ? `${WIN}${++n}` : WIN) : t));
}

/** 결과 목록을 줄 수에 맞추기 (모자라면 꽝으로 채움) + 당첨 번호 */
export function fitResults(results, lanes) {
  return numberWins(Array.from({ length: lanes }, (_, i) => cleanText(results?.[i], RESULT_MAX) ?? LOSE));
}

/** 결과를 seed로 섞고 당첨 번호를 왼쪽부터 다시 매긴다 */
export function shuffleResults(results, seed) {
  const out = results.map((t) => (isWin(t) ? WIN : t));
  const random = rng(seed ^ 0x9e3779b9);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return numberWins(out);
}

/**
 * 시작할 때 자리를 안 고른 사람들을 남은 자리에 무작위로 배치. 같은 seed면 같은 결과.
 * 자리가 모자라면 줄 수를 늘린다(최대 MAX_LANES). 돌려줌: { lanes, picks }
 */
export function assignSeats(picks, waiting, seed) {
  const lanes = Math.min(MAX_LANES, Math.max(picks.length, picks.filter(Boolean).length + waiting.length));
  const out = Array.from({ length: lanes }, (_, i) => picks[i] ?? null);
  const random = rng(seed ^ 0x5bd1e995);
  const free = out.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [free[i], free[j]] = [free[j], free[i]];
  }
  waiting.forEach((id, k) => { if (k < free.length) out[free[k]] = id; });
  return { lanes, picks: out };
}

/** 세로줄 수에 맞는 가로 칸(높이) 수 */
export const rowsFor = (lanes) => Math.min(24, 8 + lanes * 2);

/**
 * 사다리 만들기. 같은 seed면 항상 같은 사다리.
 * rungs[r][c] = r번째 높이에서 c번 줄과 c+1번 줄 사이에 가로줄이 있는지
 */
export function makeLadder(lanes, seed) {
  const random = rng(seed);
  const rows = rowsFor(lanes);
  const rungs = Array.from({ length: rows }, () => Array(lanes - 1).fill(false));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < lanes - 1; c++) {
      if (c > 0 && rungs[r][c - 1]) continue; // 바로 옆 가로줄과 붙지 않게
      rungs[r][c] = random() < 0.42;
    }
  }
  // 모든 칸 사이에 가로줄이 최소 2개는 있게 (안 섞이는 줄이 없도록)
  for (let c = 0; c < lanes - 1; c++) {
    let count = rungs.reduce((n, row) => n + (row[c] ? 1 : 0), 0);
    for (let tries = 0; count < 2 && tries < rows * 3; tries++) {
      const r = Math.floor(random() * rows);
      if (rungs[r][c] || (c > 0 && rungs[r][c - 1]) || (c < lanes - 2 && rungs[r][c + 1])) continue;
      rungs[r][c] = true;
      count++;
    }
  }
  return { lanes, rows, rungs };
}

/**
 * start번 줄에서 출발한 길. points: [줄, 높이] 목록 (높이 0 = 맨 위, rows+1 = 맨 아래)
 */
export function trace(ladder, start) {
  let lane = start;
  const points = [[lane, 0]];
  for (let r = 0; r < ladder.rows; r++) {
    const y = r + 1;
    if (lane < ladder.lanes - 1 && ladder.rungs[r][lane]) {
      points.push([lane, y], [lane + 1, y]);
      lane++;
    } else if (lane > 0 && ladder.rungs[r][lane - 1]) {
      points.push([lane, y], [lane - 1, y]);
      lane--;
    }
  }
  points.push([lane, ladder.rows + 1]);
  return { end: lane, points };
}

/** 출발점별 도착점 목록 */
export const outcomes = (ladder) => Array.from({ length: ladder.lanes }, (_, s) => trace(ladder, s).end);

// ── 같이 하기 ──

const isLane = (x, lanes) => Number.isInteger(x) && x >= 0 && x < lanes;
const isLanes = (n) => Number.isInteger(n) && n >= MIN_LANES && n <= MAX_LANES;
const isResults = (list, lanes) => Array.isArray(list) && list.length === lanes &&
  list.every((t) => cleanText(t, RESULT_MAX) === t);
const isSeed = (s) => Number.isInteger(s) && s >= 0 && s < 2 ** 32;

function isValidEvent(e) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.seq) || !isId(e.player)) return false;
  switch (e.type) {
    case 'join': return cleanName(e.name) === e.name && typeof e.member === 'boolean';
    case 'pick': return e.lane === null || Number.isInteger(e.lane);
    case 'config': return isLanes(e.lanes) && isResults(e.results, e.lanes);
    case 'start': return isSeed(e.seed) && isLanes(e.lanes) && isResults(e.results, e.lanes) &&
      Array.isArray(e.picks) && e.picks.length === e.lanes && e.picks.every((p) => p === null || isId(p));
    case 'reveal': return Number.isInteger(e.lane) && (e.auto === undefined || typeof e.auto === 'boolean');
    case 'auto': return true;
    case 'revealAll': case 'again': return true;
    case 'redraw': return isSeed(e.seed);
    default: return false;
  }
}

export class LadderRoom {
  constructor({
    seq = 0, phase = 'setup', lanes = DEFAULT_LANES, results, picks, seed = null, revealed, auto = false,
    players = {}, order = [],
  } = {}) {
    this.seq = seq;
    this.phase = phase; // 'setup' 준비 | 'play' 사다리 공개
    this.lanes = lanes;
    this.results = results ? results.slice() : defaultResults(lanes);
    this.picks = picks ? picks.slice() : Array(lanes).fill(null); // 줄마다 고른 사람 id
    this.seed = seed;
    this.revealed = revealed ? revealed.slice() : Array(lanes).fill(false);
    this.auto = auto; // 결과 보기 진행 중 (판정 담당이 한 명씩 차례로 내려보냄)
    this.players = structuredClone(players); // id → { name, color, member }
    this.order = order.slice();
    this.ladder = seed === null ? null : makeLadder(lanes, seed);
  }

  static create() { return new LadderRoom(); }

  static isValidSnapshot(s) {
    if (!s || typeof s !== 'object') return false;
    if (!Number.isInteger(s.seq) || s.seq < 0 || !['setup', 'play'].includes(s.phase)) return false;
    if (!isLanes(s.lanes) || !isResults(s.results, s.lanes)) return false;
    if (!Array.isArray(s.picks) || s.picks.length !== s.lanes) return false;
    if (!Array.isArray(s.revealed) || s.revealed.length !== s.lanes || !s.revealed.every((x) => typeof x === 'boolean')) return false;
    if (s.phase === 'play' ? !isSeed(s.seed) : s.seed !== null) return false;
    if (s.auto !== undefined && typeof s.auto !== 'boolean') return false;
    if (!Array.isArray(s.order) || s.order.length > MAX_PLAYERS || !s.order.every(isId)) return false;
    if (!s.players || typeof s.players !== 'object' || !s.order.every((id) => isValidPlayer(s.players[id]))) return false;
    return s.picks.every((p) => p === null || s.order.includes(p));
  }

  snapshot() {
    return {
      seq: this.seq, phase: this.phase, lanes: this.lanes, results: this.results.slice(),
      picks: this.picks.slice(), seed: this.seed, revealed: this.revealed.slice(), auto: this.auto,
      players: structuredClone(this.players), order: this.order.slice(),
    };
  }

  static fromSnapshot(s) { return new LadderRoom(s); }
  isNewer(s) { return s.seq > this.seq; }

  get full() { return this.order.length >= MAX_PLAYERS; }
  laneOf(id) { return this.picks.indexOf(id); }
  /** 사다리가 공개된 뒤 lane번 출발점의 도착점 */
  endOf(lane) { return this.ladder ? trace(this.ladder, lane).end : null; }
  /** 다시 그릴 수 있는지: 게임 중이고 아직 아무도 결과를 확인하지 않았을 때 */
  get canRedraw() { return this.phase === 'play' && !this.revealed.some(Boolean); }

  /** 아직 공개 안 된 줄 번호들 (사람이 없는 줄 포함) */
  get remaining() {
    return this.revealed.map((on, i) => (on ? -1 : i)).filter((i) => i >= 0);
  }

  /** 모든 줄이 공개됐는지 (사람이 없는 줄 포함) */
  get allRevealed() {
    return this.phase === 'play' && this.revealed.every(Boolean);
  }

  // ── 판정 담당(화면에 안 보이는 정리 역할)이 부름: 요청을 판정해 이벤트를 만들고 적용한 뒤 돌려준다 (안 되면 null)
  //    방장 개념 없음: 참가자면 누구나 설정·시작·공개·다시 하기 가능 (구경꾼은 못 함)
  handle(id, req) {
    if (!req || typeof req !== 'object' || !isId(id)) return null;
    const known = !!this.players[id];
    switch (req.type) {
      case 'join': {
        const name = cleanName(req.name);
        const member = req.member === true;
        const p = this.players[id];
        if (!name || (p && p.name === name && p.member === member) || (!p && this.full)) return null;
        return this.#emit({ type: 'join', player: id, name, member });
      }
      case 'pick': {
        if (!known || this.phase !== 'setup') return null;
        const lane = req.lane === null ? null : req.lane;
        if (lane !== null && (!isLane(lane, this.lanes) || (this.picks[lane] && this.picks[lane] !== id))) return null;
        if (lane === null && this.laneOf(id) < 0) return null;
        if (lane !== null && this.picks[lane] === id) return null;
        return this.#emit({ type: 'pick', player: id, lane });
      }
      case 'config': {
        if (!known || this.phase !== 'setup' || !isLanes(req.lanes)) return null;
        const results = fitResults(req.results, req.lanes);
        return this.#emit({ type: 'config', player: id, lanes: req.lanes, results });
      }
      case 'start': {
        // req.present: 지금 방에 있는 사람 id 목록 (시작을 누른 사람 화면이 알려 줌). 없으면 참가자 전원
        if (!known || this.phase !== 'setup') return null;
        const present = Array.isArray(req.present) ? req.present : this.order;
        const waiting = this.order.filter((p) => present.includes(p) && this.laneOf(p) < 0);
        if (this.picks.every((p) => p === null) && waiting.length === 0) return null;
        const seed = Number.isInteger(req.seed) ? req.seed >>> 0 : Math.floor(Math.random() * 2 ** 32);
        const { lanes, picks } = assignSeats(this.picks, waiting, seed);
        // 아래 결과(당첨·꽝)도 무작위로 섞는다 (seed로 정해져 모든 화면이 같음)
        return this.#emit({ type: 'start', player: id, seed, lanes, results: shuffleResults(fitResults(this.results, lanes), seed), picks });
      }
      // 공개는 참가자 누구나. 무작위로 누구를 내릴지는 판정 담당이 정해서 모두 같은 화면
      case 'reveal': {
        // 사람이 없는 줄도 공개할 수 있다 (줄 번호 이름표가 내려감)
        if (!known || this.phase !== 'play' || !isLane(req.lane, this.lanes) || this.revealed[req.lane]) return null;
        return this.#emit({ type: 'reveal', player: id, lane: req.lane });
      }
      // 결과 보기: 한 명씩 차례로 (auto를 켜면 판정 담당 화면이 한 명이 다 내려간 뒤 0.5초마다 revealNext를 보냄)
      // 그때그때 남은 사람 중에서 고르므로, 중간에 이름을 누르거나 동시 보기를 눌러도 자연스럽게 이어짐
      case 'revealSeq':
        if (!known || this.phase !== 'play' || this.auto || !this.remaining.length) return null;
        return this.#emit({ type: 'auto', player: id });
      case 'revealNext': {
        if (!known || this.phase !== 'play' || !this.auto) return null;
        const left = this.remaining;
        if (!left.length) return null;
        const r = typeof req.random === 'number' && req.random >= 0 && req.random < 1 ? req.random : Math.random();
        return this.#emit({ type: 'reveal', player: id, lane: left[Math.floor(r * left.length)], auto: true });
      }
      case 'revealAll':
        if (!known || this.phase !== 'play' || this.allRevealed) return null;
        return this.#emit({ type: 'revealAll', player: id });
      // 다시 그리기: 아직 아무도 결과를 확인하지 않았을 때만 새 사다리 (참가자 누구나)
      case 'redraw': {
        if (!known || !this.canRedraw) return null;
        const seed = Number.isInteger(req.seed) ? req.seed >>> 0 : Math.floor(Math.random() * 2 ** 32);
        if (seed === this.seed) return null;
        return this.#emit({ type: 'redraw', player: id, seed });
      }
      case 'again':
        if (!known || this.phase !== 'play') return null;
        return this.#emit({ type: 'again', player: id });
      default:
        return null;
    }
  }

  #grow(lanes) {
    this.results = fitResults(this.results, lanes);
    this.picks = Array.from({ length: lanes }, (_, i) => this.picks[i] ?? null);
    this.revealed = Array(lanes).fill(false);
    this.lanes = lanes;
  }

  #emit(event) {
    event.seq = this.seq + 1;
    this.apply(event);
    return event;
  }

  // ── 모두가 부르는 함수: 'ok' | 'old' | 'gap' ──
  apply(e) {
    if (!isValidEvent(e) || e.seq <= this.seq) return 'old';
    if (e.seq !== this.seq + 1) return 'gap';
    if (e.type !== 'join' && !this.players[e.player]) return 'gap';
    switch (e.type) {
      case 'join':
        if (this.players[e.player]) Object.assign(this.players[e.player], { name: e.name, member: e.member });
        else {
          this.players[e.player] = { name: e.name, color: COLORS[this.order.length % COLORS.length], member: e.member };
          this.order.push(e.player);
          // 준비 중에 사람이 줄 수보다 많아지면 줄을 늘린다 (최대 20)
          if (this.phase === 'setup' && this.order.length > this.lanes && this.lanes < MAX_LANES) this.#grow(Math.min(MAX_LANES, this.order.length));
        }
        break;
      case 'pick': {
        if (e.lane !== null && !isLane(e.lane, this.lanes)) return 'gap';
        const old = this.laneOf(e.player);
        if (old >= 0) this.picks[old] = null;
        if (e.lane !== null) this.picks[e.lane] = e.player;
        break;
      }
      case 'config': {
        const picks = Array(e.lanes).fill(null);
        this.picks.forEach((p, i) => { if (i < e.lanes) picks[i] = p; }); // 줄어든 쪽 선택은 취소
        this.lanes = e.lanes;
        this.results = e.results.slice();
        this.picks = picks;
        this.revealed = Array(e.lanes).fill(false);
        break;
      }
      case 'start':
        if (e.picks.some((p) => p !== null && !this.players[p])) return 'gap';
        this.phase = 'play';
        this.lanes = e.lanes;
        this.results = e.results.slice();
        this.picks = e.picks.slice();
        this.seed = e.seed;
        this.ladder = makeLadder(this.lanes, e.seed);
        this.revealed = Array(this.lanes).fill(false);
        this.auto = false;
        break;
      case 'reveal':
        if (!isLane(e.lane, this.lanes)) return 'gap';
        this.revealed[e.lane] = true;
        if (this.allRevealed) this.auto = false;
        break;
      case 'auto':
        if (this.phase !== 'play') return 'gap';
        this.auto = true;
        break;
      case 'revealAll':
        this.revealed = Array(this.lanes).fill(true);
        this.auto = false;
        break;
      case 'redraw':
        if (!this.canRedraw) return 'gap';
        this.auto = false;
        this.seed = e.seed;
        this.ladder = makeLadder(this.lanes, e.seed);
        break;
      case 'again':
        this.phase = 'setup';
        this.auto = false;
        this.seed = null;
        this.ladder = null;
        this.revealed = Array(this.lanes).fill(false);
        if (this.order.length > this.lanes) this.#grow(Math.min(MAX_LANES, this.order.length));
        break;
    }
    this.seq = e.seq;
    return 'ok';
  }
}
