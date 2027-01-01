// 같이 하기 게임 결과 → J-Board 오락실 게시판의 그 방 글 본문 아래 "🏆 게임 결과" 목록 (R0016으로 바뀜, 예전 R0015는 날짜별 게임 결과 게시판 글) (DOM·네트워크 없음, 테스트에서도 import)
// 사용자 요청 2026-12-05: "임시방 아니면 게임끝날때 마다 결과를 게시판 글로 작성해줘. 날짜 기준으로 끊어서 정리하고 날짜별로 순번이 들어가고
//   순번 게임명 1위 닉네임 점수 이렇게 나오고 펼치기 하면 모든 등수가 나올수 있게" / "최신 판이 제일 위로 올라오게 역순으로"
// - 게임이 끝나면 그 게임의 판정 담당(화면에 안 보이는 정리 역할) 화면 하나만 결과를 서버 함수 tgame_result_post로 보낸다 (reportResult)
// - 그 방의 오락실 글을 찾아 본문 아래 목록 그리기·순번 매기기·최신 판을 맨 위로·펼치기(<details>)는 서버 함수가 한다 (DB 요청 R0015·R0016, docs/15.game-results/·docs/16.arcade-results/)
// - 임시 방(오락실 게시판에 방 글이 없는 방 = 게임 화면 아래 채팅이 숨는 방)인지는 서버가 판단해 적지 않는다 (null을 돌려줌)
// - 같은 판을 여러 번 보내도(판정 담당이 바뀜·다시 그림) 서버가 열쇠(key)로 한 줄로 합친다. 나중에 온 등수로 바꾼다
// - 오류(함수 없음 PGRST202 = R0015 적용 전, 연결 실패 등)는 조용히 넘어간다 → R0015 전에도 같이 하기는 그대로
import { LEVELS } from '../../sudoku/js/sudoku.js?v=a870e0e0';
import { LEVELS as QUEENS_LEVELS } from '../../queens/js/queens.js?v=a870e0e0';
import { LEVELS as ZIP_LEVELS } from '../../zip/js/zip.js?v=a870e0e0';
import { GAMES } from './room.js?v=a870e0e0';

export const RESULT_RPC = 'tgame_result_post';
export const MAX_RANKS = 20;   // 서버 검사와 같다
export const NAME_MAX = 30;    // 서버 검사와 같다 (실제 이름은 20자까지)
export const SCORE_MAX = 30;
export const DETAIL_MAX = 40;
export const KEY_MAX = 120;
export const TITLE_MAX = 30;

/** 결과 글에 적힐 게임 이름 "🎬 1945 FFR" (R0050: 서버는 받은 이름을 그대로 적는다 → 새 게임은 GAMES에만 넣으면 된다) */
export const titleOf = (game) => (Object.hasOwn(GAMES, game) ? [...`${GAMES[game].emoji} ${GAMES[game].title ?? GAMES[game].name}`].slice(0, TITLE_MAX).join('') : null);

const levelName = (list, key) => list.find((l) => l.key === key)?.name ?? '';
const clip = (s, n) => String(s ?? '').trim().slice(0, n);

/** 시간(ms) → "1:23.4" */
export function clockFine(ms) {
  const t = Math.max(0, Math.floor(ms));
  const s = Math.floor(t / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${Math.floor((t % 1000) / 100)}`;
}

/**
 * 순서대로 정렬된 목록 → 등수 줄 [{ rank, name, score }]
 * 같은 값(same)이면 같은 등수, 다음 사람은 그만큼 건너뜀 (1, 1, 3)
 */
export function rankRows(list, { score, same }) {
  const rows = [];
  list.slice(0, MAX_RANKS).forEach((p, k) => {
    const rank = k > 0 && same(list[k - 1], p) ? rows[k - 1].rank : k + 1;
    rows.push({ rank, name: clip(p.name, NAME_MAX) || '?', score: clip(score(p), SCORE_MAX) });
  });
  return rows;
}

const pack = (game, channel, tail, detail, ranks) =>
  (ranks.length ? { game, key: clip(`${channel}#${tail}`, KEY_MAX), detail: clip(detail, DETAIL_MAX) || null, ranks } : null);

/** 협동 스도쿠(CoopGame): 다 채웠을 때만. 점수 순 */
export function sudokuResult(game, channel) {
  if (!game?.done) return null;
  const ranks = rankRows(game.ranking(), { score: (p) => `${p.score}점`, same: (a, b) => a.score === b.score });
  return pack('sudoku', channel, `${game.round}:${game.stage}`, levelName(LEVELS, game.level) + (game.items ? ' · 아이템전' : ''), ranks);
}

/** 같이 하는 퀸즈(CoopQueens): 다 풀었을 때만. 점수 순 */
export function queensResult(game, channel) {
  if (!game?.done) return null;
  const lv = QUEENS_LEVELS.find((l) => l.key === game.level);
  const ranks = rankRows(game.ranking(), { score: (p) => `${p.score}점`, same: (a, b) => a.score === b.score });
  return pack('queens', channel, `${game.round}:${game.stage}`, lv ? `${lv.name} · ${lv.label}` : '', ranks);
}

/**
 * 잇다 스피드런(ZipRace): 한 명이라도 완주했을 때. 완주한 사람은 기록, 아직 푸는 사람은 진행률(%)
 * (모두 완주하면 끝. 완주하기 전에 다시 하기·대기실로 가면 그때까지의 순위 — 화면이 부를 때를 정한다)
 */
export function zipResult(race, channel) {
  if (!race || !race.order?.some((id) => race.finished(id))) return null;
  const ranks = rankRows(race.ranking(), {
    score: (p) => (p.time != null ? clockFine(p.time) : `미완주 ${p.progress}%`),
    same: (a, b) => (a.time != null ? a.time === b.time : b.time == null && a.progress === b.progress),
  });
  return pack('zip', channel, `${race.round}:${race.startAt}`, `${levelName(ZIP_LEVELS, race.level)} · ${race.count}판`, ranks);
}

/**
 * 같이 하는 사다리(LadderRoom): 모든 줄이 공개됐을 때. 사람이 있는 줄만
 * 순위가 없는 게임이라 '당첨'으로 시작하는 결과가 1등(여럿이면 같은 등수), 나머지는 그다음 등수로 같이 둔다. 점수 칸은 결과 글자
 */
export function ladderResult(room, channel) {
  if (!room?.allRevealed) return null;
  const rows = room.picks
    .map((id, lane) => (id && room.players[id] ? { name: room.players[id].name, result: String(room.results[room.endOf(lane)] ?? ''), lane } : null))
    .filter(Boolean);
  const win = (p) => p.result.startsWith('당첨');
  rows.sort((a, b) => Number(win(b)) - Number(win(a)) || a.lane - b.lane);
  const ranks = rankRows(rows, { score: (p) => p.result, same: (a, b) => win(a) === win(b) });
  return pack('ladder', channel, String(room.seed), `${room.lanes}줄`, ranks);
}

/**
 * 🥒 피클(PickleGame): 게임이 끝났을 때. 남은 사람 → 늦게 탈락한 순 (같은 라운드면 피클 적은 쪽). 컴퓨터도 넣음 (사용자 결정 피12)
 * 점수 칸 "🥒 3" / "🥒 7 탈락". 같은 등수 = 같은 라운드에 탈락(또는 둘 다 남음) + 피클 같음
 * (게임 이름 pickle은 DB 요청 R0026/D0021로 서버가 받음)
 */
export function pickleResult(game, channel) {
  if (!game?.over) return null;
  const ranks = rankRows(game.ranking(), {
    score: (p) => `🥒 ${p.pickles}${p.out !== null ? ' 탈락' : ''}`,
    same: (a, b) => a.out === b.out && a.pickles === b.pickles,
  });
  const bots = game.seats.filter((id) => game.isBot(id)).length;
  const lv = { easy: '쉬움', normal: '보통', hard: '어려움' }[game.bot] ?? '';
  const end = game.end === 'first' ? '첫 탈락까지' : '한 명 남을 때까지';
  return pack('pickle', channel, `${game.game}:${game.startedAt}`, `${game.seats.length}명${bots ? ` · 🤖 ${lv}` : ''} · ${end}`, ranks);
}

/**
 * ✏️ 그림 맞히기(DrawGame): 모든 차례가 끝났을 때. 점수 순 (게임 이름 draw는 DB 요청 R0026/D0021로 서버가 받음)
 */
export function drawResult(game, channel) {
  if (!game?.over) return null;
  const ranks = rankRows(game.ranking(), { score: (p) => `${p.score}점`, same: (a, b) => a.score === b.score });
  const cat = { all: '전체', animal: '동물', food: '음식', thing: '물건', place: '장소' }[game.cat] ?? '';
  return pack('draw', channel, `${game.game}:${game.startedAt}`, `${game.seats.length}명 · ${game.turns}바퀴 · ${game.secs}초 · ${cat}`, ranks);
}

/**
 * 🦇 판타지 서바이벌(Party): 판이 끝났을 때. 겨루기는 살아남은 순서, 함께 버티기는 몬스터를 많이 잡은 순 (한 팀이라 승패는 설명 칸에)
 * game = 게임 열쇠 (판타지 서바이벌 3D는 'survivor3d')
 * 연결이 끊겨 끝난 판(lost)은 남기지 않는다. (게임 이름 survivor는 DB 요청 R0039/D0038로 서버가 받음)
 */
export function survivorResult(party, channel, game = 'survivor') {
  const r = party?.phase === 'over' ? party.result : null;
  if (!r || r.why === 'lost') return null;
  const pvp = r.why === 'last'; const n = (v) => v.toLocaleString('ko-KR');
  const list = pvp ? r.rows : [...r.rows].sort((a, b) => b.kills - a.kills);
  const ranks = rankRows(list, { score: (p) => (pvp ? `⚔ ${p.ko} · 💀 ${n(p.kills)}` : `💀 ${n(p.kills)}`), same: (a, b) => (pvp ? a.rank === b.rank : a.kills === b.kills) });
  const time = `${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`;
  const detail = [pvp ? '겨루기' : '함께 버티기', `${r.rows.length}명`, time, ...(pvp ? [] : [`레벨 ${r.level}`, r.why === 'win' ? '승리' : '모두 쓰러짐'])].join(' · ');
  return pack(game, channel, `${party.round}:${r.at ?? 0}`, detail, ranks);
}

/**
 * 결과 보내기 → 그날 결과 글 번호, 또는 null (임시 방·실패. 절대 throw하지 않음)
 * @param {(fn: string, args: object) => Promise<{data: any, error: any}>} rpc Supabase client.rpc 모양
 * @param {string} room cleanRoomName 결과 그대로 (방 이름)
 * @param {{game, key, detail, ranks}} result 위의 *Result 함수가 만든 것
 * @param {() => Promise<number|null>} [revive] 서버가 그 방의 (하루 안의) 오락실 글을 못 찾았을 때 글을 새로 만드는 일. 만들어지면 한 번만 다시 보낸다
 *   링크·새로고침으로 들어온 이름 있는 방에서 글이 하루 넘으면 결과가 조용히 버려지던 문제 (사용자 신고 2026-12-27 "테스트방에는 전적 왜 안나와?")
 */
export async function reportResult({ rpc, room, result, revive = null }) {
  try {
    if (!result || !room) return null;
    const { data, error } = await rpc(RESULT_RPC, {
      p_room: room, p_game: result.game, p_detail: result.detail, p_key: result.key, p_ranks: result.ranks, p_title: titleOf(result.game),
    });
    if (error) return null;
    if (data == null && revive) return (await revive()) ? await reportResult({ rpc, room, result }) : null;
    const id = Number(data);
    return data != null && Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

/**
 * 게임 화면마다 하나: 같은 결과(열쇠·등수가 같음)는 한 번만 보내고, 판정 담당 화면에서만 보낸다
 * @param {(result) => void} send 방 화면이 넘겨준 onFinish (없으면 아무것도 안 함)
 * @param {() => boolean} amHost 이 게임의 판정 담당인지
 */
export function createFinisher(send, amHost) {
  const sent = new Map(); // 열쇠 → 보낸 등수 글자
  return (result) => {
    if (!send || !result || !amHost()) return false;
    const sig = JSON.stringify(result.ranks);
    if (sent.get(result.key) === sig) return false;
    sent.set(result.key, sig);
    try { send(result); } catch {}
    return true;
  };
}

/** 🏃 판타지 런(DashRace): 모두 끝났을 때, 멀리 간 순. 도중에 나간 사람도 거기까지 */
export function dashResult(race, channel) {
  if (race?.phase !== 'over') return null; const list = race.ranking(); const n = (v) => v.toLocaleString('ko-KR');
  return pack('dash', channel, `${race.round}:${race.at}`, `${list.length}명`, rankRows(list, { score: (p) => `${n(p.distance)}m${p.out ? ' (나감)' : ` · ${n(p.score)}점`}`, same: (a, b) => a.rank === b.rank }));
}

/**
 * 🛩️ 1945 FF(Squad): 함께 하는 판이라 승패는 설명 칸에, 등수는 저마다 올린 점수 순. 연결이 끊겨 끝난 판은 안 남긴다
 */
export function strikeResult(squad, channel, game = 'strike') { // game = 게임 열쇠 (1945 FFR은 'ffr')
  const r = squad?.phase === 'over' ? squad.result : null; if (!r || r.why === 'lost') return null; const n = (v) => v.toLocaleString('ko-KR'); const list = [...r.rows].sort((a, b) => b.points - a.points); const time = `${Math.floor(r.time / 60)}:${String(r.time % 60).padStart(2, '0')}`;
  return pack(game, channel, `${squad.round}:${r.at}`, `${r.stage}판 · ${r.rows.length}명 · ${time} · ${r.why === 'win' ? '승리' : '모두 격추'}`, rankRows(list, { score: (p) => `${n(p.points)}점`, same: (a, b) => a.points === b.points }));
}
