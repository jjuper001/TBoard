// 기록·설정 (localStorage). 형식: { best: 점수, cleared: 깬 판 수, sound, music }
const KEY = 'tgame-strike'; export function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && typeof d === 'object') return { best: Number(d.best) || 0, cleared: Number(d.cleared) || 0, sound: d.sound !== false, music: d.music !== false }; } catch {} return { best: 0, cleared: 0, sound: true, music: true }; }
export function save(patch) { try { localStorage.setItem(KEY, JSON.stringify({ ...load(), ...patch })); return true; } catch { return false; } }
export function finish(score, cleared) { const old = load(); const record = score > old.best; return { record, ok: save({ best: Math.max(score, old.best), cleared: Math.max(cleared, old.cleared) }) }; }
