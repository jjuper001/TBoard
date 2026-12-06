// 같이 하기 방(대기실)의 규칙 (네트워크·DOM 없음, 테스트에서도 import)
// - 대기실(phase 'wait'): 참가자 누구나 게임(스도쿠·퀸즈·잇다·사다리)과 난이도(스도쿠·퀸즈·잇다 공통 키), 잇다는 판수도 고르고 시작 (방장 개념 없음)
// - 진행(phase 'play'): 게임마다 따로 동기화 채널을 연다 → gameChannel(code, room)
// - 누구나 맨 위 화살표(↩)를 누르면 다시 대기실 (참가자 유지)
import { MAX_PLAYERS, COLORS, cleanName, isId, isValidPlayer } from '../../common/util.js?v=a90224b';
import { LEVELS } from '../../sudoku/js/sudoku.js?v=a90224b';
import { COUNTS, DEFAULT_COUNT, isCount } from '../../zip/js/race.js?v=a90224b';

export { COUNTS };

export const GAMES = {
  sudoku: { name: '스도쿠', emoji: '🔢', desc: '한 판을 같이 채우며 점수 대결' },
  queens: { name: '퀸즈', emoji: '👑', desc: '한 판을 같이 풀며 점수 대결' },
  zip: { name: '잇다', emoji: '〰️', desc: '같은 판들을 누가 먼저 다 푸나 스피드런' },
  ladder: { name: '사다리 타기', emoji: '🪜', desc: '각자 자리를 고르고 같이 공개' },
};
const isKind = (k) => Object.hasOwn(GAMES, k);
const isLevel = (l) => LEVELS.some((x) => x.key === l);

/** 진행 중인 게임의 채널 이름 (판마다 새 채널) */
export const gameChannel = (code, room) => `tgame-${room.kind}:${code}:${room.round}`;

function isValidEvent(e) {
  if (!e || typeof e !== 'object' || !Number.isInteger(e.seq) || !isId(e.player)) return false;
  switch (e.type) {
    case 'join': return cleanName(e.name) === e.name && typeof e.member === 'boolean';
    case 'choose': return isKind(e.kind) && isLevel(e.level) && (e.count === undefined || isCount(e.count));
    case 'start': return Number.isInteger(e.round) && e.round >= 1;
    case 'back': return true;
    default: return false;
  }
}

export class RoomMeta {
  constructor({ seq = 0, phase = 'wait', kind = 'sudoku', level = 'easy', count = DEFAULT_COUNT, round = 0, starter = null, players = {}, order = [] } = {}) {
    this.seq = seq;
    this.phase = phase;   // 'wait' 대기실 | 'play' 게임 중
    this.kind = kind;     // 'sudoku' | 'ladder' | 'queens'
    this.level = level;   // 난이도 (스도쿠·퀸즈·잇다가 같은 키 easy/normal/hard/expert를 씀)
    this.count = isCount(count) ? count : DEFAULT_COUNT; // 잇다 스피드런 판수
    this.round = round;   // 몇 번째 게임 (채널 이름에 씀)
    this.starter = starter; // 이번 게임을 시작한 사람 (게임 상태를 처음 만드는 사람)
    this.players = structuredClone(players); // id → { name, color, member }
    this.order = order.slice();
  }

  static create(kind = 'sudoku', level = 'easy', count = DEFAULT_COUNT) {
    return new RoomMeta({ kind: isKind(kind) ? kind : 'sudoku', level: isLevel(level) ? level : 'easy', count });
  }

  static isValidSnapshot(s) {
    if (!s || typeof s !== 'object') return false;
    if (!Number.isInteger(s.seq) || s.seq < 0 || !['wait', 'play'].includes(s.phase)) return false;
    if (!isKind(s.kind) || !isLevel(s.level) || !Number.isInteger(s.round) || s.round < 0) return false;
    if (s.count !== undefined && !isCount(s.count)) return false;
    if (s.starter !== null && !isId(s.starter)) return false;
    if (!Array.isArray(s.order) || s.order.length > MAX_PLAYERS || !s.order.every(isId)) return false;
    return !!s.players && typeof s.players === 'object' && s.order.every((id) => isValidPlayer(s.players[id]));
  }

  snapshot() {
    return {
      seq: this.seq, phase: this.phase, kind: this.kind, level: this.level, count: this.count, round: this.round,
      starter: this.starter, players: structuredClone(this.players), order: this.order.slice(),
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
        if (kind === this.kind && level === this.level && count === this.count) return null;
        return this.#emit({ type: 'choose', player: id, kind, level, count });
      }
      case 'start':
        if (!known || this.phase !== 'wait') return null;
        return this.#emit({ type: 'start', player: id, round: this.round + 1 });
      case 'back':
        if (!known || this.phase !== 'play') return null;
        return this.#emit({ type: 'back', player: id });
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
        break;
      case 'start':
        this.phase = 'play';
        this.round = e.round;
        this.starter = e.player;
        break;
      case 'back':
        this.phase = 'wait';
        break;
    }
    this.seq = e.seq;
    return 'ok';
  }
}
