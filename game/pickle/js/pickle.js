// 🥒 피클 규칙 (같이 하기 방 안 카드 게임, 네트워크·DOM 없음, 테스트에서도 import)
// 기획: docs/design/pickle/plan.md — 원작(Fünf Gurken) 규칙대로 (사용자 결정 2026-12-12 "원작 규칙대로 해줘")
// - 카드 1~15 × 4장 = 60장. 라운드마다 섞어 한 사람에 7장, 남은 카드는 안 씀
// - 한 판: 첫 사람은 아무 카드. 다음부터 지금 가장 큰 카드와 같거나 큰 카드, 아니면 내 손에서 가장 작은 카드 (낼 수 있어도 가장 작은 카드를 내도 됨)
// - 판 승자 = 가장 큰 카드 (같으면 나중에 낸 사람), 다음 판을 먼저 시작
// - 7번째 판 승자만 자기 카드의 피클 수를 받음. 마지막 판에 1이 한 장이라도 나왔으면 두 배
// - 피클 6개 이상이면 탈락. 끝: 한 명 남을 때까지(last, 기본) / 첫 탈락자가 나오면(first) — 대기실에서 고름
// - 다음 라운드 첫 사람 = 지난 라운드 피클을 받은 사람 (탈락했으면 그 다음 사람). 첫 라운드는 무작위
// 판정 담당(시작한 사람 화면)이 카드를 섞어 나누고(이벤트에 손패를 담음), 요청 play {card}를 확인해 이벤트로 모두에게
// 컴퓨터(🤖)·나간 사람의 차례는 판정 담당 화면이 대신 둔다 (play {card, as}, 판정 담당만). 차례 시간이 지나면 timeout → 가장 작은 카드
// 한계: 손패가 상태에 들어 있어 개발자 도구로 남의 손패를 볼 수 있음 (사용자 결정 2026-12-08 "친구끼리라 괜찮아")
import { COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=7213fb1d';

export const MIN_SEATS = 2;
export const MAX_SEATS = 8;       // 사람 + 컴퓨터 (9번째부터 구경)
export const HAND = 7;            // 한 사람 카드 수 = 한 라운드 판 수
export const TOP = 15;            // 카드 1~15
export const COPIES = 4;          // 숫자마다 4장
export const OUT_AT = 6;          // 피클 6개 이상이면 탈락
export const TURN_MS = 20000;     // 내 차례 20초 (사용자 결정 피1)
export const BOT_LEVELS = [
  { key: 'easy', name: '쉬움' },
  { key: 'normal', name: '보통' },
  { key: 'hard', name: '어려움' },
];
export const ENDS = [
  { key: 'last', name: '한 명 남을 때까지' },
  { key: 'first', name: '첫 탈락자가 나오면' },
];
export const isBotLevel = (k) => BOT_LEVELS.some((l) => l.key === k);
export const isEnd = (k) => ENDS.some((l) => l.key === k);
export const isCard = (c) => Number.isInteger(c) && c >= 1 && c <= TOP;
/** 컴퓨터 참가자 id (사람 id와 겹치지 않게) */
export const botId = (n) => `bot:${n}`;
export const isBotId = (id) => typeof id === 'string' && /^bot:\d{1,2}$/.test(id);
export const botName = (n) => `🤖 피클봇${n}`;

/** 카드의 피클 수: 1: 0개, 2~5: 1개, 6~9: 2개, 10~11: 3개, 12~14: 4개, 15: 5개 */
export function picklesOf(card) {
  if (card <= 1) return 0;
  if (card <= 5) return 1;
  if (card <= 9) return 2;
  if (card <= 11) return 3;
  if (card <= 14) return 4;
  return 5;
}

/** 새 카드 묶음 (60장) */
export function deck() {
  const d = [];
  for (let c = 1; c <= TOP; c++) for (let k = 0; k < COPIES; k++) d.push(c);
  return d;
}
function shuffle(a, random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
/** 섞어서 ids마다 7장 (작은 수부터 정렬) */
export function deal(ids, random = Math.random) {
  const d = shuffle(deck(), random);
  const hands = {};
  ids.forEach((id, k) => { hands[id] = d.slice(k * HAND, (k + 1) * HAND).sort((a, b) => a - b); });
  return hands;
}

/** 지금 판에서 가장 큰 카드 (없으면 0) */
export const topOf = (table) => table.reduce((m, t) => Math.max(m, t.card), 0);
/** 낼 수 있는 카드 (손에 있는 숫자, 중복 없이 오름차순): 첫 사람은 모두 / 가장 큰 카드 이상 + 가장 작은 카드 */
export function legalCards(hand, table) {
  const uniq = [...new Set(hand)].sort((a, b) => a - b);
  if (!uniq.length) return [];
  if (!table.length) return uniq;
  const top = topOf(table);
  return uniq.filter((c, k) => k === 0 || c >= top);
}
/** 판 승자 (가장 큰 카드, 같으면 나중에 낸 사람) */
export function trickWinner(table) {
  let best = null;
  for (const t of table) if (!best || t.card >= best.card) best = t;
  return best?.id ?? null;
}

const isHand = (h) => Array.isArray(h) && h.length <= HAND && h.every(isCard);
const isTable = (t) => Array.isArray(t) && t.length <= MAX_SEATS && t.every((x) => x && isId(x.id) && isCard(x.card));
const isCount = (n, max = 99) => Number.isInteger(n) && n >= 0 && n <= max;

function isValidEvent(e) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.seq) || !isId(e.player)) return false;
  switch (e.type) {
    case 'join': return cleanName(e.name) === e.name && typeof e.member === 'boolean';
    case 'play':
      return isId(e.who) && isCard(e.card) && (e.auto === undefined || ['bot', 'time'].includes(e.auto))
        && (e.deal === undefined || (e.deal && typeof e.deal === 'object' && Object.values(e.deal.hands ?? {}).every(isHand) && isId(e.deal.lead)));
    case 'again':
      return Array.isArray(e.seats) && e.seats.length >= MIN_SEATS && e.seats.length <= MAX_SEATS && e.seats.every(isId)
        && e.deal && Object.values(e.deal.hands ?? {}).every(isHand) && isId(e.deal.lead) && Number.isInteger(e.game);
    default: return false;
  }
}

export class PickleGame {
  constructor(s = {}) {
    this.seq = s.seq ?? 0;
    this.round = s.round ?? 0;              // 같이 하기 방의 판 번호 (채널 이름과 같음, 상태 표에 씀)
    this.game = s.game ?? 1;                // 이 방에서 몇 번째 게임인지 ("한 판 더"마다 +1)
    this.startedAt = s.startedAt ?? 0;      // 이 게임을 시작한 시각 (결과 열쇠)
    this.players = structuredClone(s.players ?? {}); // id → { name, color, member, bot? }
    this.order = (s.order ?? []).slice();    // 들어온 순서 (색깔)
    this.seats = (s.seats ?? []).slice();    // 이번 게임 자리 (차례 순서). 나머지는 구경
    this.bot = isBotLevel(s.bot) ? s.bot : 'normal';
    this.end = isEnd(s.end) ? s.end : 'last';
    this.phase = s.phase ?? 'play';         // 'play' | 'over'
    this.deal = s.deal ?? 1;                // 몇 번째 라운드
    this.hands = structuredClone(s.hands ?? {}); // id → 남은 카드
    this.trick = s.trick ?? 1;              // 이번 라운드 몇 번째 판 (1~7)
    this.table = structuredClone(s.table ?? []); // 이번 판에 나온 카드 [{ id, card }]
    this.lead = s.lead ?? null;             // 이번 판을 먼저 시작한 사람
    this.turn = s.turn ?? null;             // 지금 차례
    this.played = (s.played ?? []).slice(); // 이번 라운드에 지금까지 나온 카드 (지난 판들, 컴퓨터가 셈)
    this.pickles = structuredClone(s.pickles ?? {}); // id → 피클 수
    this.out = structuredClone(s.out ?? {});   // id → 탈락한 라운드
    this.lastTrick = structuredClone(s.lastTrick ?? null); // 바로 전 판 { table, winner }
    this.lastDeal = structuredClone(s.lastDeal ?? null);   // 바로 전 라운드 끝 { winner, card, gain, doubled, out }
  }

  /**
   * 새 게임 (시작한 사람 화면). seats: [{ id, name, color, member }] 방에 있는 사람(들어온 순서)
   * bots: 컴퓨터 수, bot: 실력, end: 끝 방식. 사람 + 컴퓨터가 2명이 안 되면 컴퓨터를 채움, 8명을 넘으면 사람이 먼저
   */
  static create({ seats = [], bots = 0, bot = 'normal', end = 'last', round = 0, random = Math.random, now = Date.now() } = {}) {
    const g = new PickleGame({ round, bot, end, startedAt: now });
    const humans = seats.filter((p) => isId(p.id) && !isBotId(p.id) && cleanName(p.name)).slice(0, MAX_SEATS);
    for (const p of humans) g.#add(p.id, { name: cleanName(p.name), color: COLORS.includes(p.color) ? p.color : null, member: p.member === true });
    const nBots = Math.max(MIN_SEATS - humans.length, Math.min(Math.max(0, bots | 0), MAX_SEATS - humans.length));
    for (let n = 1; n <= nBots; n++) g.#add(botId(n), { name: botName(n), member: false, bot: true });
    g.seats = [...humans.map((p) => p.id), ...Array.from({ length: nBots }, (_, k) => botId(k + 1))];
    g.#begin(PickleGame.dealFor(g.seats, null, random));
    return g;
  }

  /** 라운드 손패 + 첫 사람 (lead 없으면 무작위) */
  static dealFor(ids, lead, random = Math.random) {
    return { hands: deal(ids, random), lead: lead ?? ids[Math.floor(random() * ids.length)] };
  }

  #add(id, { name, color = null, member = false, bot = false }) {
    if (!this.players[id]) {
      // 색: 방에서 받은 색 그대로, 없으면(컴퓨터·나중에 온 사람) 아직 안 쓴 색
      const used = new Set(Object.values(this.players).map((p) => p.color));
      const free = COLORS.find((c) => !used.has(c)) ?? COLORS[this.order.length % COLORS.length];
      this.players[id] = { name, color: color ?? free, member, ...(bot ? { bot: true } : {}) };
      this.order.push(id);
    } else Object.assign(this.players[id], { name, member });
  }

  // 새 게임을 처음부터 (피클 0)
  #begin(d) {
    this.phase = 'play';
    this.deal = 1;
    this.pickles = Object.fromEntries(this.seats.map((id) => [id, 0]));
    this.out = {};
    this.lastTrick = null;
    this.lastDeal = null;
    this.#newDeal(d);
  }
  #newDeal(d) {
    this.hands = Object.fromEntries(this.alive().map((id) => [id, (d.hands[id] ?? []).slice()]));
    this.trick = 1;
    this.table = [];
    this.played = [];
    this.lead = d.lead;
    this.turn = d.lead;
  }

  static isValidSnapshot(s) {
    if (!s || typeof s !== 'object' || !Number.isInteger(s.seq) || s.seq < 0) return false;
    if (!['play', 'over'].includes(s.phase) || !Array.isArray(s.order) || !Array.isArray(s.seats)) return false;
    if (!s.order.every((id) => isId(id) && isValidPlayer(s.players?.[id]))) return false;
    if (s.seats.length > MAX_SEATS || !s.seats.every((id) => s.order.includes(id))) return false;
    if (!s.hands || typeof s.hands !== 'object' || !Object.values(s.hands).every(isHand)) return false;
    if (!isTable(s.table) || !Number.isInteger(s.trick) || s.trick < 1 || s.trick > HAND) return false;
    if (!s.pickles || !Object.values(s.pickles).every((n) => isCount(n))) return false;
    if (!Array.isArray(s.played) || !s.played.every(isCard)) return false;
    return (s.turn === null || isId(s.turn)) && isBotLevel(s.bot) && isEnd(s.end);
  }
  static fromSnapshot(s) { return new PickleGame(s); }
  isNewer(s) { return s.seq > this.seq; }
  snapshot() {
    return {
      seq: this.seq, round: this.round, game: this.game, startedAt: this.startedAt,
      players: structuredClone(this.players), order: this.order.slice(), seats: this.seats.slice(),
      bot: this.bot, end: this.end, phase: this.phase, deal: this.deal, hands: structuredClone(this.hands),
      trick: this.trick, table: structuredClone(this.table), lead: this.lead, turn: this.turn, played: this.played.slice(),
      pickles: structuredClone(this.pickles), out: structuredClone(this.out),
      lastTrick: structuredClone(this.lastTrick), lastDeal: structuredClone(this.lastDeal),
    };
  }

  // ── 묻기 ──
  get over() { return this.phase === 'over'; }
  /** 아직 탈락하지 않은 자리 (차례 순서) */
  alive() { return this.seats.filter((id) => this.out[id] === undefined); }
  isSeat(id) { return this.seats.includes(id); }
  isBot(id) { return !!this.players[id]?.bot; }
  handOf(id) { return this.hands[id] ?? []; }
  legal(id) { return this.turn === id ? legalCards(this.handOf(id), this.table) : []; }
  /** 이번 판에서 아직 안 낸 사람 수 (나 빼고) */
  waiting() { return Math.max(0, this.alive().length - this.table.length - 1); }
  /** 사람(컴퓨터 아님) 중 아직 탈락하지 않은 사람이 있는지 */
  humansAlive() { return this.alive().some((id) => !this.isBot(id)); }
  /** 자리 다음 사람 (탈락 빼고) */
  nextOf(id) {
    const live = this.alive();
    if (!live.length) return null;
    let k = this.seats.indexOf(id);
    for (let n = 0; n < this.seats.length; n++) {
      k = (k + 1) % this.seats.length;
      if (live.includes(this.seats[k])) return this.seats[k];
    }
    return null;
  }

  /** 순위: 남은 사람(피클 적은 순) → 늦게 탈락한 순(같은 라운드면 피클 적은 쪽) */
  ranking() {
    const rows = this.seats.map((id) => ({ id, name: this.players[id]?.name ?? '?', pickles: this.pickles[id] ?? 0, out: this.out[id] ?? null, bot: this.isBot(id) }));
    rows.sort((a, b) => {
      if ((a.out === null) !== (b.out === null)) return a.out === null ? -1 : 1;
      if (a.out !== b.out) return b.out - a.out;
      return a.pickles - b.pickles;
    });
    return rows;
  }

  // ── 판정 담당이 부름: 요청 → 이벤트 (안 되면 null) ──
  // play {card, as?}: as는 판정 담당만 (컴퓨터·나간 사람 대신) / timeout {}: 판정 담당만, 지금 차례의 가장 작은 카드
  // again {present}: 게임이 끝난 뒤 한 판 더 (자리에 있던 사람이나 구경꾼 누구나)
  handle(from, req, { fromHost = false, random = Math.random, now = Date.now() } = {}) {
    if (!req || typeof req !== 'object' || !isId(from)) return null;
    switch (req.type) {
      case 'join': {
        const name = cleanName(req.name);
        const member = req.member === true;
        const p = this.players[from];
        if (!name || isBotId(from) || (p && p.name === name && p.member === member)) return null;
        if (!p && this.order.length >= 40) return null;
        return this.#emit({ type: 'join', player: from, name, member });
      }
      case 'play':
      case 'timeout': {
        if (this.phase !== 'play' || !this.turn) return null;
        const who = req.type === 'timeout' || req.as !== undefined ? (fromHost ? (req.as ?? this.turn) : null) : from;
        if (who !== this.turn) return null;
        const hand = this.handOf(who);
        const card = req.type === 'timeout' ? Math.min(...hand) : req.card;
        if (!legalCards(hand, this.table).includes(card)) return null;
        const ev = { type: 'play', player: from, who, card };
        if (req.type === 'timeout') ev.auto = 'time';
        else if (req.as !== undefined) ev.auto = 'bot';
        // 이 카드로 라운드가 끝나고 게임이 계속되면 다음 라운드 손패를 이벤트에 담는다 (모두 같은 손패를 갖게)
        const after = this.#preview(who, card);
        if (after?.next) ev.deal = PickleGame.dealFor(after.next.alive, after.next.lead, random);
        return this.#emit(ev);
      }
      case 'again': {
        if (this.phase !== 'over' || !this.players[from]) return null;
        // 자리: 지금 방에 있는 사람(present, 들어온 순서) + 같은 수의 컴퓨터. 8명을 넘으면 사람이 먼저
        const present = new Set(Array.isArray(req.present) ? req.present : []);
        present.add(from);
        const humans = this.order.filter((id) => !this.isBot(id) && present.has(id)).slice(0, MAX_SEATS);
        const bots = this.seats.filter((id) => this.isBot(id));
        const nBots = Math.max(MIN_SEATS - humans.length, Math.min(bots.length, MAX_SEATS - humans.length));
        const seats = [...humans, ...Array.from({ length: nBots }, (_, k) => botId(k + 1))];
        return this.#emit({ type: 'again', player: from, seats, game: this.game + 1, at: now, deal: PickleGame.dealFor(seats, null, random) });
      }
      default:
        return null;
    }
  }

  // 카드 하나를 낸 뒤를 미리 계산 (라운드가 끝나는지, 다음 라운드 첫 사람·남은 자리)
  #preview(who, card) {
    if (this.table.length + 1 < this.alive().length || this.trick < HAND) return null;
    const table = [...this.table, { id: who, card }];
    const winner = trickWinner(table);
    const top = table.find((t) => t.id === winner && t.card === topOf(table)).card;
    const doubled = table.some((t) => t.card === 1);
    const gain = picklesOf(top) * (doubled ? 2 : 1);
    const total = (this.pickles[winner] ?? 0) + gain;
    const out = total >= OUT_AT;
    const alive = this.alive().filter((id) => !(out && id === winner));
    const over = out && (this.end === 'first' || alive.length <= 1);
    if (over) return { over: true };
    // 다음 라운드 첫 사람: 피클 받은 사람, 탈락했으면 그 다음 사람
    const lead = out ? this.#nextAfter(winner, alive) : winner;
    return { next: { alive, lead } };
  }
  #nextAfter(id, alive) {
    let k = this.seats.indexOf(id);
    for (let n = 0; n < this.seats.length; n++) {
      k = (k + 1) % this.seats.length;
      if (alive.includes(this.seats[k])) return this.seats[k];
    }
    return alive[0];
  }

  #emit(ev) {
    ev.seq = this.seq + 1;
    this.apply(ev);
    return ev;
  }

  // ── 모두: 'ok' | 'old' | 'gap' ──
  apply(e) {
    if (!isValidEvent(e) || e.seq <= this.seq) return 'old';
    if (e.seq !== this.seq + 1) return 'gap';
    if (e.type === 'join') {
      this.#add(e.player, { name: e.name, member: e.member });
    } else if (e.type === 'play') {
      if (this.phase !== 'play' || this.turn !== e.who) return 'gap';
      const hand = this.hands[e.who] ?? [];
      const k = hand.indexOf(e.card);
      if (k < 0) return 'gap';
      hand.splice(k, 1);
      this.table.push({ id: e.who, card: e.card });
      if (this.table.length < this.alive().length) {
        this.turn = this.nextOf(e.who);
      } else {
        // 판 끝: 가장 큰 카드(같으면 나중에 낸 사람)가 이김
        const winner = trickWinner(this.table);
        this.lastTrick = { table: this.table, winner, trick: this.trick };
        this.played.push(...this.table.map((t) => t.card));
        if (this.trick < HAND) {
          this.trick += 1;
          this.table = [];
          this.lead = winner;
          this.turn = winner;
        } else {
          // 라운드 끝: 마지막 판 승자만 피클 (1이 나왔으면 두 배)
          const card = this.table.find((t) => t.id === winner && t.card === topOf(this.table)).card;
          const doubled = this.table.some((t) => t.card === 1);
          const gain = picklesOf(card) * (doubled ? 2 : 1);
          this.pickles[winner] = (this.pickles[winner] ?? 0) + gain;
          const out = this.pickles[winner] >= OUT_AT;
          if (out) this.out[winner] = this.deal;
          this.lastDeal = { winner, card, gain, doubled, out, deal: this.deal };
          const live = this.alive();
          if (out && (this.end === 'first' || live.length <= 1)) {
            this.phase = 'over';
            this.turn = null;
            this.table = [];
          } else {
            if (!e.deal) return 'gap';
            this.deal += 1;
            this.#newDeal(e.deal);
          }
        }
      }
    } else if (e.type === 'again') {
      this.game = e.game;
      this.startedAt = e.at ?? 0;
      for (const id of e.seats) if (isBotId(id)) this.#add(id, { name: botName(Number(id.slice(4))), member: false, bot: true });
      this.seats = e.seats.filter((id) => this.players[id]);
      this.#begin(e.deal);
    }
    this.seq = e.seq;
    return 'ok';
  }
}
