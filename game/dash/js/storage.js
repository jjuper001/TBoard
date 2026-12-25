// 달려라, 모찌! 기록·설정 (localStorage). 형식: { best: { score, distance, candy, hero }, hero, sound, music, runs }
const KEY = 'tgame-dash';
export function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && typeof d === 'object') return { best: d.best ?? null, hero: d.hero ?? 'mochi', sound: d.sound !== false, music: d.music !== false, runs: d.runs ?? 0 }; } catch {} return { best: null, hero: 'mochi', sound: true, music: true, runs: 0 }; }
export function save(patch) { try { localStorage.setItem(KEY, JSON.stringify({ ...load(), ...patch })); return true; } catch { return false; } }
/** 끝난 판을 적는다. 새 최고 기록이면 record: true */
export function finish(r) { const { best, runs } = load(); const record = !best || r.score > best.score; const ok = save({ runs: runs + 1, ...(record ? { best: r } : {}) }); return { record, ok }; }
