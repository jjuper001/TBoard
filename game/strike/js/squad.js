// 같이 하기의 준비·결과 규칙 (네트워크·DOM 없음). 판 자체는 여는 사람(host) 기기에서 rules.js의 Stage가 돈다
// phase: 'pick' 준비 → 'run' 싸우는 중 → 'over' 결과 → (한 판 더) 'pick'
import { MAX_PLAYERS, COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=76d7adb6';
import { CREW, JETS, STAGES } from './data.js?v=76d7adb6';

export const MAX_SQUAD = CREW.max; const WHY = ['win', 'over', 'lost'];
const isInt = (n, max = 1e9) => Number.isInteger(n) && n >= 0 && n <= max; const isPlan = (n) => STAGES.some((s) => s.id === n);
const isIds = (a, max = MAX_PLAYERS) => Array.isArray(a) && a.length <= max && a.every(isId) && new Set(a).size === a.length;
/** 결과: { why, at 끝난 시각, stage, time 초, score 모두의 점수, rows: [{ id, name, color, points, downs }] } */
export const isResult = (r) => !!r && WHY.includes(r.why) && isInt(r.at, 1e14) && isPlan(r.stage) && isInt(r.time, 1e6) && isInt(r.score) && Array.isArray(r.rows) && r.rows.length > 0 && r.rows.length <= MAX_SQUAD && r.rows.every((p) => p && isId(p.id) && cleanName(p.name) === p.name && COLORS.includes(p.color) && isInt(p.points) && isInt(p.downs, 1e4));
const KEYS = ['seq', 'round', 'phase', 'stage', 'seed', 'players', 'order', 'ready', 'seats', 'host', 'result', 'lead', 'led', 'jets'];
const CRAFTS = Object.keys(JETS); const isJets = (o) => !!o && typeof o === 'object' && Object.entries(o).every(([id, n]) => isId(id) && CRAFTS.includes(n));

export class Squad {
  constructor(o = {}) { Object.assign(this, { seq: 0, round: 1, phase: 'pick', stage: 1, seed: 0, players: {}, order: [], ready: [], seats: [], host: null, result: null, lead: null, led: [], jets: {} }, structuredClone(o)); } // lead = 판을 열 사람(없으면 방의 판정 담당), jets = 저마다 고른 비행기(안 골랐으면 자리마다 다른 것), led = 저절로 바꿔 보는 동안 해 본 사람
  static create() { return new Squad(); }
  snapshot() { return structuredClone(Object.fromEntries(KEYS.map((k) => [k, this[k]]))); }
  static fromSnapshot(s) { return new Squad(Object.fromEntries(KEYS.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]))); }
  static isValidSnapshot(s) {
    return !!s && isInt(s.seq) && isInt(s.round) && ['pick', 'run', 'over'].includes(s.phase) && isPlan(s.stage) && isInt(s.seed, 2 ** 32) && isIds(s.order) && isIds(s.ready) && isIds(s.seats, MAX_SQUAD) && isIds(s.led) && (s.jets === undefined || isJets(s.jets)) && (s.host === null || isId(s.host)) && (s.lead === null || isId(s.lead)) && (s.result === null || isResult(s.result))
      && !!s.players && s.order.every((id) => isValidPlayer(s.players[id])) && s.seats.every((id) => s.players[id]) && (s.phase !== 'run' || (s.seats.length > 0 && s.seats[0] === s.host)) && (s.phase !== 'over' || !!s.result);
  }
  isNewer(s) { return s.seq > this.seq; }
  get full() { return this.order.length >= MAX_PLAYERS; }
  /** 이번 판의 자리 순서대로 */
  crew() { return this.seats.map((id, i) => ({ id, name: this.players[id].name, color: this.players[id].color, jet: this.jetOf(id, i) })); }
  jetOf(id, seat) { return this.jets[id] ?? CRAFTS[seat % CRAFTS.length]; }

  handle(id, req, { random = Math.random } = {}) {
    if (!req || typeof req !== 'object' || !isId(id)) return null; const p = this.players[id];
    if (req.type === 'join') { const name = cleanName(req.name); const member = req.member === true; return !name || (p && p.name === name && p.member === member) || (!p && this.full) ? null : this.#emit({ type: 'join', player: id, name, member }); }
    if (!p) return null; const pick = this.phase === 'pick';
    switch (req.type) {
      case 'stage': return pick && isPlan(req.stage) && req.stage !== this.stage ? this.#emit({ type: 'stage', player: id, stage: req.stage }) : null;
      case 'jet': return pick && CRAFTS.includes(req.jet) && this.jets[id] !== req.jet ? this.#emit({ type: 'jet', player: id, jet: req.jet }) : null;
      case 'ready': return pick && typeof req.on === 'boolean' && req.on !== this.ready.includes(id) ? this.#emit({ type: 'ready', player: id, on: req.on }) : null;
      case 'lead': { // 저절로 바꾸는 것(auto)은 지금 여는 사람이 from일 때만, 한 사람에게 한 번씩
        if (!pick || !this.players[req.id] || req.id === this.lead) return null; if (req.auto && this.lead !== null && this.lead !== req.from) return null; if (req.auto && this.led.includes(req.id)) return null;
        return this.#emit({ type: 'lead', player: id, lead: req.id, led: req.auto ? [...new Set([...this.led, ...(isId(req.from) ? [req.from] : []), req.id])].slice(-MAX_PLAYERS) : [] });
      }
      case 'go': return pick && isIds(req.seats, MAX_SQUAD) && req.seats[0] === id && req.seats.every((x) => this.ready.includes(x)) ? this.#emit({ type: 'go', player: id, seats: req.seats, seed: Math.floor(random() * 2 ** 32) }) : null; // 첫 자리 = 판을 여는 사람
      case 'over': return this.phase === 'run' && this.seats.includes(id) && isResult(req.result) && (id === this.host || req.result.why === 'lost') ? this.#emit({ type: 'over', player: id, result: req.result }) : null;
      case 'again': return this.phase === 'over' ? this.#emit({ type: 'again', player: id }) : null;
      default: return null;
    }
  }
  #emit(ev) { ev.seq = this.seq + 1; this.apply(ev); return ev; }
  apply(e) {
    if (!e || !Number.isInteger(e.seq) || !isId(e.player) || e.seq <= this.seq) return 'old'; if (e.seq > this.seq + 1) return 'gap'; const p = this.players[e.player]; if (!p && e.type !== 'join') return 'gap';
    switch (e.type) {
      case 'join': if (cleanName(e.name) !== e.name || typeof e.member !== 'boolean') return 'gap'; if (p) Object.assign(p, { name: e.name, member: e.member }); else { const used = this.order.map((id) => this.players[id].color); this.players[e.player] = { name: e.name, member: e.member, color: COLORS.find((c) => !used.includes(c)) ?? COLORS[0] }; this.order.push(e.player); } break;
      case 'stage': if (!isPlan(e.stage)) return 'gap'; this.stage = e.stage; this.ready = []; break;
      case 'jet': if (!CRAFTS.includes(e.jet)) return 'gap'; this.jets[e.player] = e.jet; break;
      case 'ready': this.ready = this.ready.filter((x) => x !== e.player); if (e.on) this.ready.push(e.player); break;
      case 'lead': if (!this.players[e.lead] || !isIds(e.led)) return 'gap'; this.lead = e.lead; this.led = e.led.slice(); break;
      case 'go': if (!isIds(e.seats, MAX_SQUAD) || !e.seats.length || !e.seats.every((x) => this.players[x]) || !isInt(e.seed, 2 ** 32)) return 'gap'; Object.assign(this, { phase: 'run', seats: e.seats.slice(), host: e.seats[0], seed: e.seed, result: null }); break;
      case 'over': if (!isResult(e.result)) return 'gap'; Object.assign(this, { phase: 'over', result: structuredClone(e.result) }); break;
      case 'again': Object.assign(this, { phase: 'pick', ready: [], seats: [], host: null, result: null, round: this.round + 1 }); break;
      default: return 'gap';
    }
    this.seq = e.seq; return 'ok';
  }
}
