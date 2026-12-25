// 같이 하는 잇다: 스피드런 규칙 (네트워크·DOM 없음, 테스트에서도 import)
// - 시작한 사람이 난이도와 판수를 정하면 무작위 단계 목록(stages)이 정해지고, 모두 같은 순서로 푼다
// - 각자 자기 화면에서 풀고, 진행률(prog: 채운 %와 이은 숫자)과 한 판 완료(solve, 그린 길 포함)를 보낸다
//   잘못 이어 다시 그리면 진행률·숫자도 그대로 내려간다
//   판정 담당은 완료한 길이 맞는지 확인하고 이벤트로 알린다 → 모두의 화면에 순위·진행률이 실시간으로
// - 마지막 판까지 끝내면 기록(시작부터 걸린 시간)이 정해진다. 순위: 완주한 사람(빠른 순) → 진행률 높은 순
// - 판정 담당(코드 이름 host)은 화면에 안 보인다 (common/session.js)
import { stagePuzzle, isComplete, isLevel, STAGES } from './zip.js?v=46c870ec';
import { MAX_PLAYERS, COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=46c870ec';

export { MAX_PLAYERS, COLORS };
export const COUNTS = [1, 3, 5, 10];   // 고를 수 있는 판수
export const DEFAULT_COUNT = 5;
export const COUNTDOWN_MS = 3000;      // 시작 전 3, 2, 1
export const isCount = (c) => COUNTS.includes(c);

const isStage = (n) => Number.isInteger(n) && n >= 1 && n <= STAGES;
const isStages = (list) => Array.isArray(list) && list.length >= 1 && list.length <= Math.max(...COUNTS) && list.every(isStage);
const isPct = (p) => Number.isInteger(p) && p >= 0 && p <= 99;
const isNum = (n) => Number.isInteger(n) && n >= 0 && n <= 99; // 지금 판에서 이은 마지막 숫자 (0 = 아직 없음)

/** 1~STAGES(1000)에서 서로 다른 단계 count개를 무작위로 */
export function randomStages(count, random = Math.random) {
  const pool = Array.from({ length: STAGES }, (_, k) => k + 1);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

function isValidEvent(e, count) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.seq) || !Number.isInteger(e.round) || !isId(e.player)) return false;
  switch (e.type) {
    case 'join': return cleanName(e.name) === e.name && typeof e.member === 'boolean';
    case 'prog': return Number.isInteger(e.k) && e.k >= 0 && e.k < count && isPct(e.pct) && isNum(e.num);
    case 'solve': return Number.isInteger(e.k) && e.k >= 0 && e.k < count && (e.time === null || (Number.isInteger(e.time) && e.time >= 0));
    case 'next': return isStages(e.stages) && Number.isInteger(e.startAt) && (e.level === undefined || isLevel(e.level));
    default: return false;
  }
}

export class ZipRace {
  constructor({ level, stages, startAt, round = 1, players = {}, order = [], seq = 0 }) {
    this.level = level;
    this.stages = stages.slice();   // 모두 같은 순서로 풀 단계 번호들
    this.startAt = startAt;         // 시작 시각 (ms, 판 만든 사람 기준. 3초 카운트다운 뒤)
    this.round = round;             // 같은 방에서 몇 번째 경기인지
    this.players = structuredClone(players); // id → { name, color, member, k: 끝낸 판 수, pct: 지금 판 진행률, num: 지금 판에서 이은 숫자, time: 기록 ms | null }
    for (const p of Object.values(this.players)) p.num ??= 0; // 예전 형식
    this.order = order.slice();
    this.seq = seq;
  }

  /** 새 경기. 이전 경기가 있으면 참가자는 이어 가고 기록은 0으로 */
  static create(level, count, { previous = null, now = Date.now(), random = Math.random } = {}) {
    const race = new ZipRace({
      level, stages: randomStages(count, random), startAt: now + COUNTDOWN_MS, round: (previous?.round ?? 0) + 1,
    });
    if (previous) {
      for (const id of previous.order) {
        race.players[id] = { ...previous.players[id], k: 0, pct: 0, num: 0, time: null };
        race.order.push(id);
      }
    }
    return race;
  }

  static isValidSnapshot(s) {
    if (!s || typeof s !== 'object' || !isLevel(s.level) || !isStages(s.stages) || !Number.isInteger(s.startAt)) return false;
    if (!Number.isInteger(s.round) || s.round < 1 || !Number.isInteger(s.seq) || s.seq < 0) return false;
    if (!Array.isArray(s.order) || s.order.length > MAX_PLAYERS || !s.order.every(isId)) return false;
    if (!s.players || typeof s.players !== 'object') return false;
    return s.order.every((id) => {
      const p = s.players[id];
      return isValidPlayer(p) && Number.isInteger(p.k) && p.k >= 0 && p.k <= s.stages.length && isPct(p.pct) && (p.num === undefined || isNum(p.num))
        && (p.time === null || (Number.isInteger(p.time) && p.time >= 0));
    });
  }

  snapshot() {
    return {
      level: this.level, stages: this.stages.slice(), startAt: this.startAt, round: this.round, seq: this.seq,
      players: structuredClone(this.players), order: this.order.slice(),
    };
  }

  static fromSnapshot(s) { return new ZipRace(s); }

  isNewer(s) {
    return s.round > this.round || (s.round === this.round && s.seq > this.seq);
  }

  get count() { return this.stages.length; }
  get full() { return this.order.length >= MAX_PLAYERS; }
  /** k번째(0부터) 판 */
  puzzle(k) { return stagePuzzle(this.level, this.stages[k]); }
  finished(id) { return this.players[id]?.time != null; }
  /** 모든 참가자가 완주했는지 */
  get allDone() { return this.order.length > 0 && this.order.every((id) => this.finished(id)); }

  /** 전체 진행률 (0~100): 끝낸 판 + 지금 판 진행률 */
  progress(id) {
    const p = this.players[id];
    if (!p) return 0;
    if (p.time != null) return 100;
    return Math.min(99, Math.floor(((p.k + p.pct / 100) / this.count) * 100));
  }

  /** 순위: 완주한 사람(기록 빠른 순) → 진행률 높은 순 → 들어온 순 */
  ranking() {
    return this.order.map((id) => ({ id, ...this.players[id], progress: this.progress(id) }))
      .sort((a, b) => {
        if ((a.time != null) !== (b.time != null)) return a.time != null ? -1 : 1;
        if (a.time != null) return a.time - b.time;
        return b.progress - a.progress || this.order.indexOf(a.id) - this.order.indexOf(b.id);
      });
  }

  // ── 판정 담당이 부름: 이벤트를 만들고 바로 적용한 뒤 돌려준다 (보낼 것이 없으면 null) ──

  /**
   * 요청: { type: 'join', name, member } | { type: 'prog', k, pct, num } | { type: 'solve', k, path } | { type: 'next', level?, count? }
   * now: 판정 담당 기준 지금 시각 (테스트에서 넣음)
   */
  handle(id, req, _opts, now = Date.now()) {
    if (!req || typeof req !== 'object') return null;
    if (req.type === 'join') return this.join(id, req.name, req.member === true);
    const p = this.players[id];
    if (!p) return null;
    if (req.type === 'prog') {
      // 지난 판의 진행률이 늦게 온 것이면 무시
      const num = isNum(req.num) ? req.num : p.num;
      if (p.time != null || req.k !== p.k || !isPct(req.pct) || (req.pct === p.pct && num === p.num)) return null;
      return this.#emit({ type: 'prog', player: id, k: p.k, pct: req.pct, num });
    }
    if (req.type === 'solve') {
      if (p.time != null || req.k !== p.k || now < this.startAt) return null;
      if (!isComplete(this.puzzle(p.k), req.path)) return null; // 길이 맞는지 확인
      const last = p.k + 1 === this.count;
      return this.#emit({ type: 'solve', player: id, k: p.k, time: last ? Math.max(0, now - this.startAt) : null });
    }
    if (req.type === 'next') {
      // 다시 하기: 완주한 사람만, 새 단계들. 난이도·판수를 다시 고를 수 있음 (안 주면 지난 경기 그대로)
      if (p.time == null) return null;
      const count = isCount(req.count) ? req.count : this.count;
      const level = isLevel(req.level) ? req.level : this.level;
      return this.#emit({ type: 'next', player: id, level, stages: randomStages(count), startAt: now + COUNTDOWN_MS });
    }
    return null;
  }

  join(id, name, member = false) {
    name = cleanName(name);
    if (!name || !isId(id)) return null;
    const p = this.players[id];
    if (p && p.name === name && p.member === member) return null;
    if (!p && this.full) return null;
    return this.#emit({ type: 'join', player: id, name, member });
  }

  #emit(event) {
    event.seq = this.seq + 1;
    event.round = this.round;
    this.apply(event);
    return event;
  }

  // ── 모두: 'ok' | 'old' | 'gap' ──
  apply(e) {
    if (!isValidEvent(e, e?.type === 'next' ? Infinity : this.count)) return 'old';
    if (e.round !== this.round || e.seq <= this.seq) return e.round > this.round ? 'gap' : 'old';
    if (e.seq !== this.seq + 1) return 'gap';
    if (e.type === 'join') {
      if (this.players[e.player]) Object.assign(this.players[e.player], { name: e.name, member: e.member });
      else {
        this.players[e.player] = { name: e.name, color: COLORS[this.order.length % COLORS.length], member: e.member, k: 0, pct: 0, num: 0, time: null };
        this.order.push(e.player);
      }
    } else {
      const p = this.players[e.player];
      if (!p) return 'gap';
      if (e.type === 'prog') {
        if (e.k !== p.k) return 'gap';
        p.pct = e.pct;
        p.num = e.num;
      } else if (e.type === 'solve') {
        if (e.k !== p.k || (e.time !== null) !== (e.k + 1 === this.count)) return 'gap';
        p.k += 1;
        p.pct = 0;
        p.num = 0;
        if (e.time !== null) p.time = e.time;
      } else if (e.type === 'next') {
        this.round += 1;
        if (e.level) this.level = e.level;
        this.stages = e.stages.slice();
        this.startAt = e.startAt;
        for (const id of this.order) Object.assign(this.players[id], { k: 0, pct: 0, num: 0, time: null });
      }
    }
    this.seq = e.seq;
    return 'ok';
  }
}
