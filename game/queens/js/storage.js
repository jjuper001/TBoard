// 퀸즈 기록을 localStorage에 저장한다 (스도쿠와 같은 형식, 키만 다름)
// 형식: { solved: { 'easy-1': 초 }, saves: { 'easy-1': { puzzle, marks, elapsed, hintsUsed } } }
// 저장할 수 없는 환경(시크릿 모드, 용량 초과)에서도 게임은 계속되고, 저장 실패 여부를 돌려준다.

const KEY = 'tgame-queens';

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (data && data.solved && data.saves) return data;
  } catch {}
  return { solved: {}, saves: {} };
}

/** 저장에 성공하면 true */
function store(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export const id = (level, stage) => `${level}-${stage}`;

export const bestTime = (key) => load().solved[key];

/** 이어 할 기록. 판이 바뀌었으면(생성 방식 변경 등) 버린다 */
export function getSave(key, puzzleText) {
  const save = load().saves[key];
  return save && save.puzzle === puzzleText && Array.isArray(save.marks) && save.marks.length === puzzleText.length ? save : null;
}

/** 난이도의 단계별 상태: 'done' | 'playing' | undefined */
export function stageStates(level, count) {
  const { solved, saves } = load();
  return Array.from({ length: count }, (_, n) => {
    const key = id(level, n + 1);
    return key in solved ? 'done' : key in saves ? 'playing' : undefined;
  });
}

export function writeSave(key, puzzleText, save) {
  const data = load();
  data.saves[key] = { puzzle: puzzleText, ...save };
  return store(data);
}

/** 완료 기록. 최고 기록(초)과 저장 성공 여부를 돌려준다 */
export function markSolved(key, seconds) {
  const data = load();
  data.solved[key] = Math.min(seconds, data.solved[key] ?? Infinity);
  delete data.saves[key];
  return { best: data.solved[key], ok: store(data) };
}
