// 판타지 런 같이 달리기 규칙 (네트워크·DOM 없음, 시험에서도 import)
// 모두 같은 길(seed)을 각자 자기 기기에서 달리고, 더 멀리 간 사람이 이긴다. 서로 부딪히지 않는다
// phase: 'pick' 캐릭터 고르기·준비 → 'run' 달리는 중 → 'over' 결과 → (한 판 더) 'pick'
import { MAX_PLAYERS, COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=58fccee1';
import { HEROES } from './data.js?v=58fccee1';

export const MAX_RUNNERS = 8;
export const COUNT_SEC = 3.6; // 출발 전 3, 2, 1
const isHero = (h) => Object.hasOwn(HEROES, h);
const isIds = (a, max = MAX_PLAYERS) => Array.isArray(a) && a.length <= max && a.every(isId) && new Set(a).size === a.length;
const isInt = (n, max = 1e8) => Number.isInteger(n) && n >= 0 && n <= max;
/** 달린 기록: { distance m, score, out 도중에 나감 } */
const isMark = (m) => !!m && isInt(m.distance, 1e6) && isInt(m.score) && typeof m.out === 'boolean';

export class DashRace {
  constructor({ seq = 0, round = 1, phase = 'pick', seed = 0, players = {}, order = [], ready = [], seats = [], done = {}, at = 0 } = {}) {
    Object.assign(this, { seq, round, phase, seed, at, players: structuredClone(players), order: order.slice(), ready: ready.slice(), seats: seats.slice(), done: structuredClone(done) });
  }
  static create() { return new DashRace(); }
  snapshot() { const { seq, round, phase, seed, at, players, order, ready, seats, done } = this; return structuredClone({ seq, round, phase, seed, at, players, order, ready, seats, done }); }
  static fromSnapshot(s) { return new DashRace(s); }
  static isValidSnapshot(s) {
    return !!s && isInt(s.seq) && isInt(s.round) && ['pick', 'run', 'over'].includes(s.phase) && isInt(s.seed, 2 ** 32) && isInt(s.at, 1e14) && isIds(s.order) && isIds(s.ready) && isIds(s.seats, MAX_RUNNERS)
      && !!s.players && s.order.every((id) => isValidPlayer(s.players[id]) && isHero(s.players[id].hero)) && s.seats.every((id) => s.players[id])
      && !!s.done && Object.entries(s.done).every(([id, m]) => s.seats.includes(id) && isMark(m)) && (s.phase !== 'run' || s.seats.length > 0);
  }
  isNewer(s) { return s.seq > this.seq; }
  get full() { return this.order.length >= MAX_PLAYERS; }

  /** 순위: 멀리 간 순, 같으면 점수, 그다음 자리 순. 같은 거리·점수는 같은 등수 */
  ranking() {
    const list = this.seats.map((id) => ({ id, ...this.players[id], ...(this.done[id] ?? { distance: 0, score: 0, out: true }) })).sort((a, b) => b.distance - a.distance || b.score - a.score);
    list.forEach((p, i) => { const q = list[i - 1]; p.rank = q && q.distance === p.distance && q.score === p.score ? q.rank : i + 1; }); return list;
  }

  handle(id, req, { now = Date.now(), random = Math.random } = {}) {
    if (!req || typeof req !== 'object' || !isId(id)) return null; const p = this.players[id];
    if (req.type === 'join') {
      const name = cleanName(req.name); const member = req.member === true;
      return !name || (p && p.name === name && p.member === member) || (!p && this.full) ? null : this.#emit({ type: 'join', player: id, name, member });
    }
    if (!p) return null; const seated = this.phase === 'run' && this.seats.includes(id);
    switch (req.type) {
      case 'hero': return this.phase === 'pick' && isHero(req.hero) && req.hero !== p.hero && !this.ready.includes(id) ? this.#emit({ type: 'hero', player: id, hero: req.hero }) : null;
      case 'ready': return this.phase === 'pick' && typeof req.on === 'boolean' && req.on !== this.ready.includes(id) ? this.#emit({ type: 'ready', player: id, on: req.on }) : null;
      case 'go': // 준비한 사람이면 누구나. seats = 지금 있는 준비한 사람들
        return this.phase === 'pick' && isIds(req.seats, MAX_RUNNERS) && req.seats.includes(id) && req.seats.every((x) => this.ready.includes(x)) ? this.#emit({ type: 'go', player: id, seats: req.seats, seed: Math.floor(random() * 2 ** 32) }) : null;
      case 'done': return seated && !this.done[id] && isMark({ ...req, out: false }) ? this.#emit({ type: 'done', player: id, distance: req.distance, score: req.score, out: false, at: now }) : null;
      case 'drop': // 달리다 나간 사람: 남은 사람이 알린다. 마지막으로 본 거리까지
        return seated && this.seats.includes(req.id) && !this.done[req.id] && isInt(req.distance, 1e6) ? this.#emit({ type: 'done', player: req.id, distance: req.distance, score: 0, out: true, at: now }) : null;
      case 'again': return this.phase === 'over' ? this.#emit({ type: 'again', player: id }) : null;
      default: return null;
    }
  }
  #emit(ev) { ev.seq = this.seq + 1; this.apply(ev); return ev; }

  apply(e) {
    if (!e || !Number.isInteger(e.seq) || !isId(e.player) || e.seq <= this.seq) return 'old';
    if (e.seq > this.seq + 1) return 'gap'; const p = this.players[e.player];
    switch (e.type) {
      case 'join':
        if (cleanName(e.name) !== e.name || typeof e.member !== 'boolean') return 'gap';
        if (p) Object.assign(p, { name: e.name, member: e.member });
        else {
          const used = this.order.map((id) => this.players[id].color); const heroes = this.order.map((id) => this.players[id].hero); const names = Object.keys(HEROES);
          this.players[e.player] = { name: e.name, member: e.member, color: COLORS.find((c) => !used.includes(c)) ?? COLORS[0], hero: names.find((h) => !heroes.includes(h)) ?? names[0] }; this.order.push(e.player);
        }
        break;
      case 'hero': if (!p || !isHero(e.hero)) return 'gap'; p.hero = e.hero; break;
      case 'ready': if (!p) return 'gap'; this.ready = this.ready.filter((x) => x !== e.player); if (e.on) this.ready.push(e.player); break;
      case 'go': if (!isIds(e.seats, MAX_RUNNERS) || !e.seats.length || !e.seats.every((x) => this.players[x]) || !isInt(e.seed, 2 ** 32)) return 'gap'; Object.assign(this, { phase: 'run', seats: e.seats.slice(), seed: e.seed, done: {} }); break;
      case 'done':
        if (!this.seats.includes(e.player) || !isMark(e) || !isInt(e.at, 1e14)) return 'gap'; this.done[e.player] = { distance: e.distance, score: e.score, out: e.out };
        if (this.seats.every((id) => this.done[id])) { this.phase = 'over'; this.at = e.at; } break; // 모두 끝나면 결과
      case 'again': Object.assign(this, { phase: 'pick', ready: [], seats: [], done: {}, round: this.round + 1 }); break;
      default: return 'gap';
    }
    this.seq = e.seq; return 'ok';
  }
}
