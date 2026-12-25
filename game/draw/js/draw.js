// ✏️ 그림 맞히기 규칙 (같이 하기 방 안, 네트워크·DOM 없음, 테스트에서도 import). 기획서 docs/design/draw/plan.md
// - 2~10명(11번째부터 구경). 차례 = 자리 순서대로 한 사람씩, 한 사람 turns번 (늦게 온 사람은 바로 맞히기, 그리는 차례는 맨 뒤에 추가)
// - 그리는 사람: 단어 3개 중 하나(10초, 안 고르면 첫 단어) → secs초 동안 그림. 모두 맞히면 바로 끝, 그리는 사람이 나가면 바로 끝(점수 없음)
// - 맞히기: 친 글에서 띄어쓰기를 빼고 소문자로 바꾼 글에 정답 단어가 들어 있으면 정답. 맞힌 순서대로 10·8·6·5·4…(최소 3), 그린 사람은 1명당 3점
// - 판정 담당이 시간(tick)·정답(guess)을 판정. 그림 선(ink)도 판정 담당을 거쳐 모두에게 (늦게 온 사람·동기화 단추는 상태의 strokes로 전체 그림)
// - 한계: 정답 단어가 상태에 들어 있어(채팅에 보내기 전에 ○○○로 가리려면 각자 화면이 알아야 함) 개발자 도구로 볼 수 있음 (친구끼리 용도)
import { COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=46c870ec';
import { wordPool, TURNS, SECS, isCat, cleanWord, WORD_MAX } from './words.js?v=46c870ec';

export const MAX_DRAWERS = 10;
export const PICK_MS = 10000;     // 단어 고르기
export const REVEAL_MS = 3000;    // 차례 끝 "정답은 ○○" 보여 주기
export const CHOICES = 3;
export const POINTS = [10, 8, 6, 5, 4];
export const MIN_POINTS = 3;
export const DRAWER_POINTS = 3;   // 맞힌 사람 1명당
export const INK_COLORS = ['#1f2328', '#e03131', '#f08c00', '#fcc419', '#2f9e44', '#1c7ed6', '#9c36b5', '#8d6e63'];
export const ERASER = INK_COLORS.length; // 지우개 = 색 번호 8 (흰색으로 그림)
export const WIDTHS = [4, 10, 22];       // 굵기 3개 (그림판 1000 기준)
export const MAX_POINTS = 6000;          // 한 그림의 점 수 상한 (상태가 너무 커지지 않게)
export const MAX_STROKES = 400;

/** 맞힌 순서(0부터) → 점수 */
export const pointsFor = (k) => POINTS[k] ?? MIN_POINTS;
/** 판정용 글 정리: 띄어쓰기 빼고 소문자 */
export const norm = (s) => String(s ?? '').normalize('NFC').replace(/\s+/g, '').toLowerCase();
/** 친 글에 정답 단어가 들어 있는지 */
export const isHit = (text, word) => !!word && norm(text).includes(norm(word));
/** 한 글자만 다른지 (같은 길이에서 한 글자, 또는 한 글자 더하거나 빠짐) → "가까워요!" */
export function isNear(text, word) {
  const a = norm(text), b = norm(word);
  if (!a || !b || a === b || a.includes(b)) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}
/** 채팅·입력 기록에 보낼 글: 정답 단어를 "○○○"로 (띄어쓰기를 넣어 쓴 것도) */
export function maskWord(text, word) {
  const w = norm(word);
  if (!w) return String(text ?? '');
  const chars = [...w].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp(chars.join('\\s*'), 'giu');
  return String(text ?? '').replace(re, '○○○');
}
/** 힌트: 처음엔 글자 수(_ _), 시간 절반이 지나면 첫 글자 */
export function hintOf(word, half) {
  const cs = [...String(word ?? '')];
  return cs.map((c, k) => (half && k === 0 ? c : '_')).join(' ');
}

const isInk = (s) => s && Number.isInteger(s.id) && s.id >= 0 && Number.isInteger(s.c) && s.c >= 0 && s.c <= ERASER
  && Number.isInteger(s.w) && s.w >= 0 && s.w < WIDTHS.length && Array.isArray(s.p) && s.p.length % 2 === 0 && s.p.length <= 2000
  && s.p.every((v) => Number.isInteger(v) && v >= 0 && v <= 1000);

function isValidEvent(e) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.seq) || !isId(e.player)) return false;
  switch (e.type) {
    case 'join': return cleanName(e.name) === e.name && typeof e.member === 'boolean';
    case 'pick': return typeof e.word === 'string' && cleanWord(e.word) === e.word;
    case 'ink': return Array.isArray(e.s) && e.s.length <= 20 && e.s.every(isInk);
    case 'undo': case 'clear': return true;
    case 'hit': return Number.isInteger(e.pts) && e.pts >= 0 && (e.done === undefined || typeof e.done === 'boolean');
    case 'say': return typeof e.text === 'string' && e.text.length <= 60;
    case 'end': return ['time', 'all', 'left'].includes(e.why);
    case 'next': return Number.isInteger(e.to) && e.to >= 0 && (e.choices === null || (Array.isArray(e.choices) && e.choices.length <= CHOICES && e.choices.every((w) => cleanWord(w) === w)));
    case 'again': return Array.isArray(e.queue) && Array.isArray(e.seats) && Array.isArray(e.choices) && Number.isInteger(e.game);
    default: return false;
  }
}

export class DrawGame {
  constructor(s = {}) {
    this.seq = s.seq ?? 0;
    this.round = s.round ?? 0;
    this.game = s.game ?? 1;
    this.startedAt = s.startedAt ?? 0;
    this.players = structuredClone(s.players ?? {}); // id → { name, color, member, score }
    this.order = (s.order ?? []).slice();
    this.seats = (s.seats ?? []).slice();      // 같이 하는 사람 (그리기·맞히기). 나머지는 구경
    this.turns = TURNS.includes(s.turns) ? s.turns : 2;
    this.secs = SECS.includes(s.secs) ? s.secs : 80;
    this.cat = isCat(s.cat) ? s.cat : 'all';
    this.words = (s.words ?? []).slice();      // 우리끼리 단어
    this.used = (s.used ?? []).slice();        // 이번 게임에 이미 나온 단어
    this.queue = (s.queue ?? []).slice();      // 그리는 차례 (id 목록)
    this.turn = s.turn ?? 0;                   // queue 안 지금 차례 번호
    this.phase = s.phase ?? 'pick';            // 'pick' 단어 고르기 | 'draw' 그리기 | 'reveal' 정답 공개 | 'over'
    this.choices = (s.choices ?? []).slice();  // 고를 단어 3개
    this.word = s.word ?? null;                // 지금 정답 단어
    this.hits = (s.hits ?? []).slice();        // 이번 차례에 맞힌 사람 (순서대로)
    this.gain = structuredClone(s.gain ?? {}); // 이번 차례 점수 id → 점수
    this.strokes = structuredClone(s.strokes ?? []); // 이번 그림 [{ id, c, w, p: [x, y, …] }] (0~1000 좌표)
    this.why = s.why ?? null;                  // 차례가 끝난 까닭 (time·all·left)
    this.log = structuredClone(s.log ?? []);   // 이번 차례 입력 기록 [{ id, text }] (정답은 안 들어감)
  }

  /** 새 게임 (시작한 사람 화면). seats: 방에 있는 사람 [{ id, name, color, member }], opts: { turns, secs, cat, words } */
  static create({ seats = [], opts = {}, round = 0, random = Math.random, now = Date.now() } = {}) {
    const g = new DrawGame({ round, turns: opts.turns, secs: opts.secs, cat: opts.cat, words: (opts.words ?? []).filter((w) => cleanWord(w) === w), startedAt: now });
    for (const p of seats.filter((x) => isId(x.id) && cleanName(x.name)).slice(0, MAX_DRAWERS)) g.#add(p.id, { name: cleanName(p.name), color: COLORS.includes(p.color) ? p.color : null, member: p.member === true });
    g.seats = g.order.slice();
    g.queue = DrawGame.makeQueue(g.seats, g.turns);
    g.choices = g.pickChoices(random);
    return g;
  }
  static makeQueue(seats, turns) {
    const q = [];
    for (let t = 0; t < turns; t++) q.push(...seats);
    return q;
  }

  #add(id, { name, color = null, member = false }) {
    if (!this.players[id]) {
      const used = new Set(Object.values(this.players).map((p) => p.color));
      const free = COLORS.find((c) => !used.has(c)) ?? COLORS[this.order.length % COLORS.length];
      this.players[id] = { name, color: color ?? free, member, score: 0 };
      this.order.push(id);
    } else Object.assign(this.players[id], { name, member });
  }

  /** 아직 안 나온 단어에서 3개 (모자라면 처음부터 다시) */
  pickChoices(random = Math.random) {
    let pool = wordPool(this.cat, this.words).filter((w) => !this.used.includes(w));
    if (pool.length < CHOICES) pool = wordPool(this.cat, this.words);
    const out = [];
    const p = pool.slice();
    while (out.length < CHOICES && p.length) out.push(p.splice(Math.floor(random() * p.length), 1)[0]);
    return out;
  }

  static isValidSnapshot(s) {
    if (!s || typeof s !== 'object' || !Number.isInteger(s.seq) || s.seq < 0) return false;
    if (!['pick', 'draw', 'reveal', 'over'].includes(s.phase)) return false;
    if (!Array.isArray(s.order) || !s.order.every((id) => isId(id) && isValidPlayer(s.players?.[id]) && Number.isInteger(s.players[id].score))) return false;
    if (!Array.isArray(s.seats) || !s.seats.every((id) => s.order.includes(id))) return false;
    if (!Array.isArray(s.queue) || !s.queue.every((id) => s.order.includes(id)) || !Number.isInteger(s.turn)) return false;
    if (s.word !== null && cleanWord(s.word) !== s.word) return false;
    if (!Array.isArray(s.strokes) || s.strokes.length > MAX_STROKES || !s.strokes.every((x) => isInk(x) || (x && Array.isArray(x.p) && x.p.length <= MAX_POINTS * 2))) return false;
    return Array.isArray(s.choices) && Array.isArray(s.hits) && Array.isArray(s.log);
  }
  static fromSnapshot(s) { return new DrawGame(s); }
  isNewer(s) { return s.seq > this.seq; }
  snapshot() {
    return {
      seq: this.seq, round: this.round, game: this.game, startedAt: this.startedAt,
      players: structuredClone(this.players), order: this.order.slice(), seats: this.seats.slice(),
      turns: this.turns, secs: this.secs, cat: this.cat, words: this.words.slice(), used: this.used.slice(),
      queue: this.queue.slice(), turn: this.turn, phase: this.phase, choices: this.choices.slice(), word: this.word,
      hits: this.hits.slice(), gain: structuredClone(this.gain), strokes: structuredClone(this.strokes), why: this.why, log: structuredClone(this.log),
    };
  }

  // ── 묻기 ──
  get over() { return this.phase === 'over'; }
  get drawer() { return this.queue[this.turn] ?? null; }
  isSeat(id) { return this.seats.includes(id); }
  guessed(id) { return this.hits.includes(id); }
  /** 맞힐 사람 (자리에 있고 그리는 사람이 아님) */
  guessers() { return this.seats.filter((id) => id !== this.drawer); }
  inkPoints() { return this.strokes.reduce((n, s) => n + s.p.length / 2, 0); }
  ranking() {
    return this.seats.map((id) => ({ id, name: this.players[id]?.name ?? '?', score: this.players[id]?.score ?? 0 }))
      .sort((a, b) => b.score - a.score);
  }

  // ── 판정 담당이 부름 ──
  // join · pick {word} · ink {s} · undo · clear (그리는 사람) · guess {text} (맞히는 사람) · say {text} (틀린 글 기록)
  // tick {present} (판정 담당만: 시간·모두 맞힘·그리는 사람 나감) · again {present}
  handle(from, req, { fromHost = false, random = Math.random, now = Date.now(), elapsed = 0 } = {}) {
    if (!req || typeof req !== 'object' || !isId(from)) return null;
    const drawing = this.phase === 'draw' && from === this.drawer;
    switch (req.type) {
      case 'join': {
        const name = cleanName(req.name);
        const member = req.member === true;
        const p = this.players[from];
        if (!name || (p && p.name === name && p.member === member)) return null;
        return this.#emit({ type: 'join', player: from, name, member });
      }
      case 'pick': {
        if (this.phase !== 'pick' || (from !== this.drawer && !fromHost)) return null;
        const word = this.choices.includes(req.word) ? req.word : (fromHost && req.auto ? this.choices[0] : null);
        if (!word) return null;
        return this.#emit({ type: 'pick', player: from, word });
      }
      case 'ink': {
        if (!drawing || !Array.isArray(req.s) || !req.s.length || req.s.length > 20 || !req.s.every(isInk)) return null;
        if (this.inkPoints() + req.s.reduce((n, s) => n + s.p.length / 2, 0) > MAX_POINTS) return null;
        return this.#emit({ type: 'ink', player: from, s: req.s });
      }
      case 'undo': case 'clear':
        if (!drawing || !this.strokes.length) return null;
        return this.#emit({ type: req.type, player: from });
      case 'guess': {
        if (this.phase !== 'draw' || !this.isSeat(from) || from === this.drawer || this.guessed(from)) return null;
        if (!isHit(req.text, this.word)) {
          const text = String(req.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
          return text ? this.#emit({ type: 'say', player: from, text }) : null;
        }
        const pts = pointsFor(this.hits.length);
        const done = this.guessers().every((id) => id === from || this.guessed(id) || (Array.isArray(req.present) && !req.present.includes(id)));
        return this.#emit({ type: 'hit', player: from, pts, ...(done ? { done: true } : {}) });
      }
      case 'tick': {
        if (!fromHost) return null;
        // 지금 단계가 된 지 얼마나 지났는지 (판정 담당 화면이 그 단계를 처음 본 때부터, 요청에 담아 옴)
        if (Number.isFinite(req.elapsed)) elapsed = req.elapsed;
        const present = new Set(Array.isArray(req.present) ? req.present : this.seats);
        // 그리는 사람이 나가면 그 차례 바로 끝 (점수 없음)
        if ((this.phase === 'pick' || this.phase === 'draw') && this.drawer && !present.has(this.drawer)) return this.#emit({ type: 'end', player: from, why: 'left' });
        if (this.phase === 'pick' && elapsed >= PICK_MS) return this.#emit({ type: 'pick', player: from, word: this.choices[0] });
        if (this.phase === 'draw') {
          if (elapsed >= this.secs * 1000) return this.#emit({ type: 'end', player: from, why: 'time' });
          const left = this.guessers().filter((id) => present.has(id) && !this.guessed(id));
          if (this.hits.length && !left.length) return this.#emit({ type: 'end', player: from, why: 'all' });
        }
        if (this.phase === 'reveal' && elapsed >= REVEAL_MS) {
          // 다음 차례 (나간 사람 차례는 건너뜀)
          let k = this.turn + 1;
          while (k < this.queue.length && !present.has(this.queue[k])) k++;
          if (k >= this.queue.length) return this.#emit({ type: 'next', player: from, to: k, choices: null });
          const saved = this.turn;
          this.turn = k; // 단어 고르기용으로 잠깐
          const choices = this.pickChoices(random);
          this.turn = saved;
          return this.#emit({ type: 'next', player: from, to: k, choices });
        }
        return null;
      }
      case 'again': {
        if (this.phase !== 'over' || !this.players[from]) return null;
        const present = new Set(Array.isArray(req.present) ? req.present : []);
        present.add(from);
        const seats = this.order.filter((id) => present.has(id)).slice(0, MAX_DRAWERS);
        if (!seats.length) return null;
        const queue = DrawGame.makeQueue(seats, this.turns);
        const saved = this.used;
        this.used = [];
        const choices = this.pickChoices(random);
        this.used = saved;
        return this.#emit({ type: 'again', player: from, seats, queue, choices, game: this.game + 1, at: now });
      }
      default:
        return null;
    }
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
    switch (e.type) {
      case 'join':
        if (!this.players[e.player]) {
          this.#add(e.player, { name: e.name, member: e.member });
          // 늦게 온 사람: 바로 맞히기, 그리는 차례는 맨 뒤에 (10명까지, 게임이 끝났으면 다음 게임부터)
          if (this.phase !== 'over' && this.seats.length < MAX_DRAWERS) {
            this.seats.push(e.player);
            for (let t = 0; t < this.turns; t++) this.queue.push(e.player);
          }
        } else this.#add(e.player, { name: e.name, member: e.member });
        break;
      case 'pick':
        this.phase = 'draw';
        this.word = e.word;
        this.used.push(e.word);
        this.choices = [];
        this.hits = [];
        this.gain = {};
        this.strokes = [];
        this.log = [];
        break;
      case 'ink':
        for (const s of e.s) {
          const old = this.strokes.find((x) => x.id === s.id);
          if (old) old.p.push(...s.p);
          else if (this.strokes.length < MAX_STROKES) this.strokes.push({ id: s.id, c: s.c, w: s.w, p: s.p.slice() });
        }
        break;
      case 'undo': this.strokes.pop(); break;
      case 'clear': this.strokes = []; break;
      case 'say':
        this.log.push({ id: e.player, text: e.text });
        if (this.log.length > 30) this.log.shift();
        break;
      case 'hit': {
        if (this.phase !== 'draw') return 'gap';
        this.hits.push(e.player);
        this.players[e.player].score += e.pts;
        this.gain[e.player] = (this.gain[e.player] ?? 0) + e.pts;
        const d = this.drawer;
        if (d && this.players[d]) { this.players[d].score += DRAWER_POINTS; this.gain[d] = (this.gain[d] ?? 0) + DRAWER_POINTS; }
        if (e.done) { this.phase = 'reveal'; this.why = 'all'; }
        break;
      }
      case 'end':
        if (e.why === 'left' && this.phase === 'pick') this.word = null;
        this.phase = 'reveal';
        this.why = e.why;
        this.choices = [];
        break;
      case 'next':
        this.turn = e.to;
        if (!e.choices) { this.phase = 'over'; break; }
        this.phase = 'pick';
        this.choices = e.choices.slice();
        this.word = null;
        this.hits = [];
        this.gain = {};
        this.strokes = [];
        this.log = [];
        this.why = null;
        break;
      case 'again':
        this.game = e.game;
        this.startedAt = e.at ?? 0;
        this.seats = e.seats.filter((id) => this.players[id]);
        this.queue = e.queue.filter((id) => this.players[id]);
        for (const id of this.order) this.players[id].score = 0;
        this.used = [];
        this.turn = 0;
        this.phase = 'pick';
        this.choices = e.choices.slice();
        this.word = null;
        this.hits = [];
        this.gain = {};
        this.strokes = [];
        this.log = [];
        this.why = null;
        break;
    }
    this.seq = e.seq;
    return 'ok';
  }
}

export { WORD_MAX };
