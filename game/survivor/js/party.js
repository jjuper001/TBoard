// 같이 하기 준비·결과 규칙 (네트워크·DOM 없음). 싸움 자체는 여기에 없다: 판을 여는 사람(host)의 기기에서 game.js의 World가 돈다
// phase: 'pick' 캐릭터 고르기 → 'run' 싸우는 중 → 'over' 결과 → (한 판 더) 'pick'
import { MAX_PLAYERS, COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=6f6a9b96';
import { isLand, randomLand } from './terrain.js?v=6f6a9b96';
import { HEROES, WEAPONS, FUSIONS, MAX_PARTY, SLOTS, PVP, BOTS, botName } from './data.js?v=6f6a9b96';

export { MAX_PARTY };
/** 방식: coop 함께 버티기 | pvp 겨루기 (마지막 한 사람) */
export const MODES = ['coop', 'pvp'];
export const seatsMax = (mode) => (mode === 'pvp' ? PVP.max : MAX_PARTY);
export const seatsMin = (mode) => (mode === 'pvp' ? PVP.min : 1);
const MOST = Math.max(MAX_PARTY, PVP.max);
const isRank = (n) => Number.isInteger(n) && n >= 1 && n <= MOST;
const isHero = (h) => Object.hasOwn(HEROES, h);
const isBot = (b, most = MOST) => !!b && Number.isInteger(b.cell) && b.cell >= 0 && b.cell < most && Number.isInteger(b.level) && !!BOTS[b.level] && isHero(b.hero);
const isBots = (a) => Array.isArray(a) && a.length < MOST && a.every((b) => isBot(b)) && new Set(a.map((b) => b.cell)).size === a.length;
/**
 * 준비 화면의 자리: 칸마다 { id } 사람 | { bot } 봇 | null 빈자리. 봇은 고른 칸에 있고 사람은 남은 칸에 앞에서부터.
 * 봇으로 꽉 찼는데 사람이 들어오면 맨 뒤의 봇이 빠지고 그 자리에 사람이 들어간다 (사용자 요청 2026-12-26)
 */
export function seating(people, bots, most) {
  const cells = Array(most).fill(null); const stay = [...bots].filter((b) => b.cell < most).sort((a, b) => a.cell - b.cell); stay.length = Math.max(0, Math.min(stay.length, most - Math.min(people.length, most)));
  for (const bot of stay) cells[bot.cell] = { bot };
  for (const id of people) { const at = cells.indexOf(null); if (at < 0) break; cells[at] = { id }; }
  return cells;
}
const isIds = (a, max = MAX_PLAYERS) => Array.isArray(a) && a.length <= max && a.every(isId) && new Set(a).size === a.length;
/** 결과 줄의 합계 (없어도 된다) */
const isSum = (s) => s === undefined || (!!s && ['dmg', 'xp', 'downs', 'backs'].every((k) => isNum(s[k], 1e12)));
const isNum = (n, max = 1e9) => Number.isFinite(n) && n >= 0 && n <= max;

/** 결과: { why: 'win'|'over'|'lost'|'last'(겨루기: 한 사람이 남음, 줄마다 rank·ko), at(끝난 시각, 결과 글의 열쇠), time, level, rows: [{ id, name, color, hero, kills, sum: { dmg 준 피해, xp 모은 경험치, downs 쓰러진 횟수, backs 부활한 횟수 }, weapons: [{ id, evolved }] }] } */
export function isResult(r) {
  return !!r && ['win', 'over', 'lost', 'last'].includes(r.why) && isNum(r.time) && isNum(r.level) && (r.at === undefined || isNum(r.at, 1e14)) && Array.isArray(r.rows) && r.rows.length <= MOST
    && r.rows.every((p) => p && isId(p.id) && cleanName(p.name) === p.name && COLORS.includes(p.color) && isHero(p.hero) && isNum(p.kills) && isSum(p.sum) && (r.why !== 'last' || (isRank(p.rank) && isNum(p.ko, MOST)))
      && Array.isArray(p.weapons) && p.weapons.length <= SLOTS * 2 && p.weapons.every((w) => w && (Object.hasOwn(WEAPONS, w.id) || Object.hasOwn(FUSIONS, w.id)) && typeof w.evolved === 'boolean'));
}

export class Party {
  constructor({ seq = 0, round = 1, phase = 'pick', mode = 'coop', map = null, players = {}, order = [], ready = [], seats = [], host = null, result = null, lead = null, led = [], bots = [], crew = [] } = {}) {
    // bots = 빈자리에 고른 봇 [{ cell, level 0 상·1 중·2 하, hero }], crew = 이번 판에 싸우는 봇
    // lead = 판을 열 사람 (없으면 방의 판정 담당), led = 저절로 바꿔 보는 동안 이미 해 본 사람
    Object.assign(this, { seq, round, phase, mode, map, players: structuredClone(players), order: order.slice(), ready: ready.slice(), seats: seats.slice(), host, result: structuredClone(result), lead, led: led.slice(), bots: structuredClone(bots), crew: structuredClone(crew) });
  }
  static create() { return new Party(); }
  snapshot() {
    const { seq, round, phase, mode, map, players, order, ready, seats, host, result, lead, led, bots, crew } = this;
    return structuredClone({ seq, round, phase, mode, map, players, order, ready, seats, host, result, lead, led, bots, crew });
  }
  static fromSnapshot(s) { return new Party(s); }
  static isValidSnapshot(s) {
    return !!s && Number.isInteger(s.seq) && s.seq >= 0 && Number.isInteger(s.round) && ['pick', 'run', 'over'].includes(s.phase) && MODES.includes(s.mode ?? 'coop') && (!s.map || isLand(s.map))
      && isIds(s.order) && isIds(s.ready) && isIds(s.seats, seatsMax(s.mode)) && (s.host === null || isId(s.host)) && (s.lead == null || isId(s.lead)) && isIds(s.led ?? []) && isBots(s.bots ?? []) && isBots(s.crew ?? []) && (s.result === null || isResult(s.result))
      && !!s.players && s.order.every((id) => isValidPlayer(s.players[id]) && isHero(s.players[id].hero))
      && s.seats.every((id) => s.players[id]) && (s.phase !== 'run' || (s.seats.length > 0 && s.seats[0] === s.host));
  }
  isNewer(s) { return s.seq > this.seq; }
  get full() { return this.order.length >= MAX_PLAYERS; }

  handle(id, req) {
    if (!req || typeof req !== 'object' || !isId(id)) return null;
    const p = this.players[id];
    if (req.type === 'join') {
      const name = cleanName(req.name); const member = req.member === true;
      if (!name || (p && p.name === name && p.member === member) || (!p && this.full)) return null;
      return this.#emit({ type: 'join', player: id, name, member });
    }
    if (!p) return null;
    switch (req.type) {
      case 'hero': return this.phase === 'pick' && isHero(req.hero) && req.hero !== p.hero && !this.ready.includes(id) ? this.#emit({ type: 'hero', player: id, hero: req.hero }) : null;
      case 'mode': return this.phase === 'pick' && MODES.includes(req.mode) && req.mode !== this.mode ? this.#emit({ type: 'mode', player: id, mode: req.mode }) : null;
      case 'bot': { // 빈자리를 누를 때마다 상 → 중 → 하 → 없음
        if (this.phase !== 'pick' || !Number.isInteger(req.cell) || req.cell < 0 || req.cell >= seatsMax(this.mode)) return null;
        const now = this.bots.find((b) => b.cell === req.cell); const level = now ? now.level + 1 : 0; if (!now && this.bots.length >= seatsMax(this.mode) - 1) return null;
        if (level >= BOTS.length) return this.#emit({ type: 'bot', player: id, bot: null, cell: req.cell });
        const used = new Set([...this.bots.map((b) => b.hero), ...this.order.map((x) => this.players[x].hero)]); const free = Object.keys(HEROES).filter((h) => !used.has(h)); const hero = now?.hero ?? free[Math.floor(Math.random() * free.length)] ?? 'leon';
        return this.#emit({ type: 'bot', player: id, cell: req.cell, bot: { cell: req.cell, level, hero } });
      }
      case 'ready': return this.phase === 'pick' && typeof req.on === 'boolean' && req.on !== this.ready.includes(id) ? this.#emit({ type: 'ready', player: id, on: req.on }) : null;
      case 'lead': // 판을 열 사람 바꾸기: 누구나. auto = 이어지지 않아 저절로 (같은 사람에게 두 번 가지 않는다)
        if (this.phase !== 'pick' || !this.players[req.id] || req.id === this.lead || (req.auto && this.led.includes(req.id)) || (req.from && !this.players[req.from])) return null;
        return this.#emit({ type: 'lead', player: id, lead: req.id, led: req.auto ? [...new Set([...this.led, ...(req.from ? [req.from] : []), req.id])] : [] });
      case 'go': { // 판을 여는 사람만. seats = 이어진 사람들 (여는 사람이 첫 번째)
        if (this.phase !== 'pick' || !isIds(req.seats, seatsMax(this.mode)) || !isBots(req.crew ?? []) || req.seats.length + (req.crew ?? []).length < seatsMin(this.mode) || req.seats.length + (req.crew ?? []).length > seatsMax(this.mode) || req.seats[0] !== id || !req.seats.every((x) => this.players[x])) return null;
        return this.#emit({ type: 'go', player: id, seats: req.seats, crew: (req.crew ?? []).map(({ cell, level, hero }) => ({ cell, level, hero })), map: randomLand(this.mode === 'pvp' ? 'mix' : 'tour') }); // 땅은 무작위
      }
      case 'over': // 여는 사람이 결과를 알리거나, 여는 사람이 나갔을 때(lost) 아무나
        if (this.phase !== 'run' || !isResult(req.result) || (id !== this.host && req.result.why !== 'lost')) return null;
        return this.#emit({ type: 'over', player: id, result: req.result });
      case 'again': return this.phase === 'over' ? this.#emit({ type: 'again', player: id }) : null;
      default: return null;
    }
  }
  /** 이번 판에 싸우는 모두: 사람(여는 사람이 첫 번째) 다음에 봇 */
  roster() {
    const people = this.seats.map((id) => ({ id, name: this.players[id].name, color: this.players[id].color, hero: this.players[id].hero })); const used = new Set(people.map((p) => p.color));
    return [...people, ...this.crew.map((b, i) => { const color = COLORS.find((c) => !used.has(c)) ?? COLORS[i]; used.add(color); return { id: `bot:${i + 1}`, name: botName(b.hero, b.level), color, hero: b.hero, bot: b.level }; })];
  }
  #emit(ev) { ev.seq = this.seq + 1; this.apply(ev); return ev; }

  apply(e) {
    if (!e || !Number.isInteger(e.seq) || !isId(e.player)) return 'old';
    if (e.seq <= this.seq) return 'old';
    if (e.seq > this.seq + 1) return 'gap';
    const p = this.players[e.player];
    switch (e.type) {
      case 'join':
        if (cleanName(e.name) !== e.name || typeof e.member !== 'boolean') return 'gap';
        if (p) Object.assign(p, { name: e.name, member: e.member });
        else {
          const used = this.order.map((id) => this.players[id].color); const heroes = this.order.map((id) => this.players[id].hero);
          const names = Object.keys(HEROES);
          this.players[e.player] = { name: e.name, member: e.member, color: COLORS.find((c) => !used.includes(c)) ?? COLORS[0], hero: names.find((h) => !heroes.includes(h)) ?? names[0] };
          this.order.push(e.player);
        }
        break;
      case 'hero': if (!p || !isHero(e.hero)) return 'gap'; p.hero = e.hero; break;
      case 'mode': if (!MODES.includes(e.mode)) return 'gap'; this.mode = e.mode; this.ready = []; break; // 방식이 바뀌면 다시 준비
      case 'bot': if (!Number.isInteger(e.cell) || (e.bot !== null && (!isBot(e.bot) || e.bot.cell !== e.cell))) return 'gap'; this.bots = this.bots.filter((b) => b.cell !== e.cell); if (e.bot) this.bots.push(structuredClone(e.bot)); break;
      case 'ready': this.ready = this.ready.filter((x) => x !== e.player); if (e.on) this.ready.push(e.player); break;
      case 'lead': if (!this.players[e.lead] || !isIds(e.led)) return 'gap'; this.lead = e.lead; this.led = e.led.slice(); break;
      case 'go': if (!isIds(e.seats, seatsMax(this.mode)) || !e.seats.every((x) => this.players[x]) || !isLand(e.map) || !isBots(e.crew ?? [])) return 'gap'; Object.assign(this, { phase: 'run', map: e.map, seats: e.seats.slice(), crew: structuredClone(e.crew ?? []), host: e.player, result: null }); break;
      case 'over': if (!isResult(e.result)) return 'gap'; Object.assign(this, { phase: 'over', result: structuredClone(e.result) }); break;
      case 'again': Object.assign(this, { phase: 'pick', ready: [], seats: [], crew: [], host: null, result: null, round: this.round + 1 }); break;
      default: return 'gap';
    }
    this.seq = e.seq;
    return 'ok';
  }
}
