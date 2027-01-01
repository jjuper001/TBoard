// 같이 하기 방(대기실)의 규칙 (네트워크·DOM 없음, 테스트에서도 import)
// - 대기실(phase 'wait'): 참가자 누구나 게임(스도쿠·퀸즈·잇다·사다리)과 난이도(스도쿠·퀸즈·잇다 공통 키), 잇다는 판수도 고르고 시작 (방장 개념 없음)
// - 진행(phase 'play'): 게임마다 따로 동기화 채널을 연다 → gameChannel(code, room)
// - 누구나 뒤로(‹)를 누르면 대기실 이동 확인(vote): 확인한 사람이 과반수(절반 초과)가 되면 바로 대기실
//   (2명이면 2명, 3명이면 2명, 4명이면 3명. 사용자 결정 2026-12-12), 취소한 사람이 많아 과반수가 될 수 없으면 끝,
//   요청한 사람이 취소해도 끝, 30초 안에 과반수가 안 되면 끝(판정 담당 화면이 expire). 혼자면 바로 대기실 (참가자 유지, 사용자 요청 2026-12-07)
import { MAX_PLAYERS, COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=a870e0e0';
import { LEVELS } from '../../sudoku/js/sudoku.js?v=a870e0e0';
import { COUNTS, DEFAULT_COUNT, isCount } from '../../zip/js/race.js?v=a870e0e0';
import { isBotLevel, isEnd, MAX_SEATS } from '../../pickle/js/pickle.js?v=a870e0e0';
import { isDrawOpts, DRAW_DEFAULTS } from '../../draw/js/words.js?v=a870e0e0';

export { COUNTS };

// hidden: 아직 메뉴에 안 넣은 새 게임 (처음엔 관리자에게만 보였고 2026-12-13부터 모두에게, play/js/app.js NEW_MENU가 true면 모두에게)
// 결과 글에는 emoji + name이 그대로 적힌다 (title이 있으면 name 대신, play/js/results.js titleOf)
export const GAMES = {
  sudoku: { name: '스도쿠', emoji: '🔢', desc: '한 판을 같이 채우며 점수 대결' },
  queens: { name: '퀸즈', emoji: '👑', desc: '한 판을 같이 풀며 점수 대결' },
  zip: { name: '잇다', emoji: '〰️', desc: '같은 판들을 누가 먼저 다 푸나 스피드런' },
  ladder: { name: '사다리 타기', title: '사다리', emoji: '🪜', desc: '각자 자리를 고르고 같이 공개' },
  pickle: { name: '피클 다섯개', emoji: '🥒', desc: '2~8명 카드 · 마지막 판에 지면 이겨요', hidden: true },
  survivor: { name: '판타지 서바이벌', emoji: '🦇', desc: '1~8명 · 봇과도 · 함께 버티기 또는 겨루기' },
  survivor3d: { name: '판타지 서바이벌 3D', emoji: '🏔️', desc: '1~8명 · 봇과도 · 등 뒤에서 보는 입체 판' },
  strike: { name: '1945 FF', emoji: '🛩️', desc: '1~4명 · 함께 날아 보스를 쓰러뜨려요' },
  ffr: { name: '1945 FFR', emoji: '🎬', desc: '1~4명 · 영화 같은 실사 화면으로' },
  dash: { name: '판타지 런', emoji: '🏃', desc: '2~8명 · 같은 길을 누가 더 멀리 달리나' },
  draw: { name: '그림 맞히기', emoji: '✏️', desc: '2~10명 · 그리고 채팅으로 맞혀요', hidden: true },
};

/**
 * 게임별 대기실 설정 (opts). 피클: bots 컴퓨터 수 · bot 실력 · end 끝 방식 / 그림 맞히기: turns 한 사람 몇 번 · secs 초 · cat 분야 · words 우리끼리 단어
 * 받은 값은 하나씩 검사하고 모르는 키는 버림
 */
export const DEFAULT_OPTS = { bots: 0, bot: 'normal', end: 'last', ...DRAW_DEFAULTS };
export function cleanOpts(o, base = DEFAULT_OPTS) {
  const out = { ...base };
  if (!o || typeof o !== 'object') return out;
  if (Number.isInteger(o.bots) && o.bots >= 0 && o.bots < MAX_SEATS) out.bots = o.bots;
  if (isBotLevel(o.bot)) out.bot = o.bot;
  if (isEnd(o.end)) out.end = o.end;
  const d = { turns: o.turns ?? out.turns, secs: o.secs ?? out.secs, cat: o.cat ?? out.cat, words: o.words ?? out.words };
  if (isDrawOpts(d)) Object.assign(out, d);
  return out;
}
const isOpts = (o) => !!o && typeof o === 'object' && JSON.stringify(cleanOpts(o)) === JSON.stringify({ ...DEFAULT_OPTS, ...o });
const isKind = (k) => Object.hasOwn(GAMES, k);
/** 스도쿠 방식: 일반 / 아이템전 (아이템전은 아직 메뉴에 안 보임 — play/js/app.js의 itemMenuShown) */
export const MODES = ['normal', 'item'];
const isMode = (m) => MODES.includes(m);
const isLevel = (l) => LEVELS.some((x) => x.key === l);

/** 진행 중인 게임의 채널 이름 (판마다 새 채널) */
export const gameChannel = (code, room) => `tgame-${room.kind}:${code}:${room.round}`;

/** 대기실 이동 확인을 기다리는 시간 */
export const VOTE_MS = 30000;
/** 대기실로 가는 데 필요한 확인 수 = 과반수 (절반 초과) */
export const majority = (n) => Math.floor(n / 2) + 1;
const copyVote = (v) => ({ by: v.by, at: v.at, need: v.need.slice(), yes: v.yes.slice(), no: (v.no ?? []).slice() });
const WHY = ['no', 'cancel', 'expire'];
const isIds = (a) => Array.isArray(a) && a.length <= MAX_PLAYERS && a.every(isId) && new Set(a).size === a.length;
function isValidVote(v) {
  if (v === null || v === undefined) return true;
  return typeof v === 'object' && isId(v.by) && Number.isFinite(v.at) && isIds(v.need) && isIds(v.yes)
    && v.yes.every((id) => v.need.includes(id))
    && (v.no === undefined || (isIds(v.no) && v.no.every((id) => v.need.includes(id) && !v.yes.includes(id)))); // no 없는 예전 형식도 받음
}

function isValidEvent(e) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.seq) || !isId(e.player)) return false;
  switch (e.type) {
    case 'join': return cleanName(e.name) === e.name && typeof e.member === 'boolean';
    case 'choose': return isKind(e.kind) && isLevel(e.level) && (e.count === undefined || isCount(e.count)) && (e.mode === undefined || isMode(e.mode)) && (e.opts === undefined || isOpts(e.opts));
    case 'start': return Number.isInteger(e.round) && e.round >= 1;
    case 'back': return e.vote === undefined || typeof e.vote === 'boolean';
    case 'vote': return Number.isFinite(e.at) && isIds(e.need) && e.need.includes(e.player);
    case 'yes': return true;
    case 'no': return true;
    case 'unvote': return WHY.includes(e.why);
    default: return false;
  }
}

export class RoomMeta {
  constructor({ seq = 0, phase = 'wait', kind = 'sudoku', level = 'easy', count = DEFAULT_COUNT, mode = 'normal', opts = null, round = 0, starter = null, players = {}, order = [], vote = null } = {}) {
    this.seq = seq;
    this.phase = phase;   // 'wait' 대기실 | 'play' 게임 중
    this.kind = kind;     // 'sudoku' | 'ladder' | 'queens'
    this.level = level;   // 난이도 (스도쿠·퀸즈·잇다가 같은 키 easy/normal/hard/expert를 씀)
    this.count = isCount(count) ? count : DEFAULT_COUNT; // 잇다 스피드런 판수
    this.mode = isMode(mode) ? mode : 'normal'; // 스도쿠 방식 (normal 일반 | item 아이템전)
    this.opts = cleanOpts(opts);                 // 피클·그림 맞히기 설정
    this.round = round;   // 몇 번째 게임 (채널 이름에 씀)
    this.starter = starter; // 이번 게임을 시작한 사람 (게임 상태를 처음 만드는 사람)
    this.players = structuredClone(players); // id → { name, color, member }
    this.order = order.slice();
    // 대기실 이동 확인 중이면 { by: 요청한 사람, at: 요청 시각(판정 담당 시계), need: 확인할 사람들, yes: 확인한 사람들, no: 취소한 사람들 }
    this.vote = vote ? copyVote(vote) : null;
  }

  static create(kind = 'sudoku', level = 'easy', count = DEFAULT_COUNT) {
    return new RoomMeta({ kind: isKind(kind) ? kind : 'sudoku', level: isLevel(level) ? level : 'easy', count });
  }

  static isValidSnapshot(s) {
    if (!s || typeof s !== 'object') return false;
    if (!Number.isInteger(s.seq) || s.seq < 0 || !['wait', 'play'].includes(s.phase)) return false;
    if (!isKind(s.kind) || !isLevel(s.level) || !Number.isInteger(s.round) || s.round < 0) return false;
    if (s.count !== undefined && !isCount(s.count)) return false;
    if (s.mode !== undefined && !isMode(s.mode)) return false;
    if (s.opts !== undefined && s.opts !== null && !isOpts(s.opts)) return false;
    if (s.starter !== null && !isId(s.starter)) return false;
    if (!isValidVote(s.vote)) return false;
    if (!Array.isArray(s.order) || s.order.length > MAX_PLAYERS || !s.order.every(isId)) return false;
    return !!s.players && typeof s.players === 'object' && s.order.every((id) => isValidPlayer(s.players[id]));
  }

  snapshot() {
    return {
      seq: this.seq, phase: this.phase, kind: this.kind, level: this.level, count: this.count, mode: this.mode, opts: structuredClone(this.opts), round: this.round,
      starter: this.starter, players: structuredClone(this.players), order: this.order.slice(),
      vote: this.vote ? copyVote(this.vote) : null,
    };
  }

  static fromSnapshot(s) { return new RoomMeta(s); }
  isNewer(s) { return s.seq > this.seq; }
  get full() { return this.order.length >= MAX_PLAYERS; }

  // ── 판정 담당(화면에 안 보이는 정리 역할)이 부름: 요청 판정 → 이벤트 (안 되면 null). 참가자면 누구나 ──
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
      case 'choose': {
        if (!known || this.phase !== 'wait') return null;
        const kind = isKind(req.kind) ? req.kind : this.kind;
        const level = isLevel(req.level) ? req.level : this.level;
        const count = isCount(req.count) ? req.count : this.count;
        const mode = isMode(req.mode) ? req.mode : this.mode;
        const opts = cleanOpts(req.opts, this.opts);
        if (kind === this.kind && level === this.level && count === this.count && mode === this.mode && JSON.stringify(opts) === JSON.stringify(this.opts)) return null;
        return this.#emit({ type: 'choose', player: id, kind, level, count, mode, opts });
      }
      case 'start':
        if (!known || this.phase !== 'wait') return null;
        return this.#emit({ type: 'start', player: id, round: this.round + 1 });
      case 'back': {
        // 대기실로 가자는 요청: present = 요청한 사람 화면 기준 지금 방에 있는 사람. 나 말고 아무도 없으면 바로 대기실
        if (!known || this.phase !== 'play' || this.vote) return null;
        const present = Array.isArray(req.present) ? req.present.filter((p) => isId(p) && this.players[p]) : [];
        const need = [id, ...new Set(present.filter((p) => p !== id))].slice(0, MAX_PLAYERS);
        if (need.length === 1) return this.#emit({ type: 'back', player: id });
        return this.#emit({ type: 'vote', player: id, at: Date.now(), need });
      }
      case 'yes': {
        // 확인 (확인할 사람 명단에 없던 참가자도 확인할 수 있음 → 명단에 들어감, 취소했던 사람은 확인으로 바꿈).
        // 확인이 과반수가 되면 그 자리에서 대기실로
        const v = this.vote;
        if (!known || !v || v.yes.includes(id)) return null;
        const n = v.need.includes(id) ? v.need.length : v.need.length + 1;
        if (v.yes.length + 1 >= majority(n)) return this.#emit({ type: 'back', player: id, vote: true });
        return this.#emit({ type: 'yes', player: id });
      }
      case 'no': {
        // 취소. 요청한 사람이면 요청 끝, 아니면 취소로 표시하고 남은 사람이 모두 확인해도 과반수가 안 되면 요청 끝
        const v = this.vote;
        if (!known || !v || v.no?.includes(id)) return null;
        if (id === v.by) return this.#emit({ type: 'unvote', player: id, why: 'cancel' });
        const n = v.need.includes(id) ? v.need.length : v.need.length + 1;
        const no = (v.no?.length ?? 0) + 1;
        if (n - no < majority(n)) return this.#emit({ type: 'unvote', player: id, why: 'no' });
        return this.#emit({ type: 'no', player: id });
      }
      case 'expire':
        // 시간이 다 됨 (판정 담당 화면이 보냄)
        if (!known || !this.vote) return null;
        return this.#emit({ type: 'unvote', player: id, why: 'expire' });
      case 'finish': {
        // 확인하지 않은 사람이 방을 나가서, 남은 사람(나간 사람 중 확인한 사람은 셈) 기준으로 과반수가 된 경우
        // (판정 담당 화면이 present와 함께 보냄)
        const v = this.vote;
        if (!known || !v || !Array.isArray(req.present)) return null;
        const n = v.need.filter((p) => v.yes.includes(p) || req.present.includes(p)).length;
        if (v.yes.length < majority(n)) return null;
        return this.#emit({ type: 'back', player: id, vote: true });
      }
      default:
        return null;
    }
  }

  #emit(event) {
    event.seq = this.seq + 1;
    this.apply(event);
    return event;
  }

  // ── 모두: 'ok' | 'old' | 'gap' ──
  apply(e) {
    if (!isValidEvent(e) || e.seq <= this.seq) return 'old';
    if (e.seq !== this.seq + 1) return 'gap';
    switch (e.type) {
      case 'join':
        // 확인을 기다리는 중에 새로 들어온 사람도 확인할 사람 명단에
        if (this.vote && !this.vote.need.includes(e.player) && this.vote.need.length < MAX_PLAYERS) this.vote.need.push(e.player);
        if (this.players[e.player]) Object.assign(this.players[e.player], { name: e.name, member: e.member });
        else {
          this.players[e.player] = { name: e.name, color: COLORS[this.order.length % COLORS.length], member: e.member };
          this.order.push(e.player);
        }
        break;
      case 'choose':
        this.kind = e.kind;
        this.level = e.level;
        if (e.count !== undefined) this.count = e.count;
        if (e.mode !== undefined) this.mode = e.mode;
        if (e.opts !== undefined) this.opts = cleanOpts(e.opts);
        break;
      case 'start':
        this.phase = 'play';
        this.round = e.round;
        this.starter = e.player;
        this.vote = null;
        break;
      case 'back':
        this.phase = 'wait';
        this.vote = null;
        break;
      case 'vote':
        this.vote = { by: e.player, at: e.at, need: e.need.slice(), yes: [e.player], no: [] };
        break;
      case 'yes':
      case 'no': {
        const v = this.vote;
        if (!v) return 'gap';
        v.no ??= [];
        if (!v.need.includes(e.player)) v.need.push(e.player);
        const [to, from] = e.type === 'yes' ? [v.yes, v.no] : [v.no, v.yes];
        if (from.includes(e.player)) from.splice(from.indexOf(e.player), 1);
        if (!to.includes(e.player)) to.push(e.player);
        break;
      }
      case 'unvote':
        this.vote = null;
        break;
    }
    this.seq = e.seq;
    return 'ok';
  }
}
