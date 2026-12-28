// 판타지 서바이벌 3D 기록·설정 (localStorage). 저장할 수 없는 환경에서도 게임은 계속된다
// 형식: { best: { leon: { time, kills, level, win } }, hero: 'leon', sound: true, music: true, view: 'top' | 'back' | 'first' }

const KEY = 'tgame-survivor3d';

export function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && typeof d === 'object') return { best: d.best ?? {}, hero: d.hero ?? 'leon', sound: d.sound !== false, music: d.music !== false, view: d.view ?? 'back' };
  } catch {}
  return { best: {}, hero: 'leon', sound: true, music: true, view: 'back' };
}

export function save(patch) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...load(), ...patch })); return true; } catch { return false; }
}

/** 더 나은 기록인가: 이긴 판이 먼저, 이긴 판끼리는 빨리 이긴 것, 진 판끼리는 오래 버틴 것 */
export function better(a, b) {
  if (!b) return true;
  if (a.win !== b.win) return a.win;
  return a.win ? a.time < b.time : a.time > b.time;
}

/** 끝난 판을 기록. 새 최고 기록이면 record: true */
export function finish(hero, result) {
  const { best } = load();
  const record = better(result, best[hero]);
  const ok = record ? save({ best: { ...best, [hero]: result } }) : true;
  return { record, ok };
}
