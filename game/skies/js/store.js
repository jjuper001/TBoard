// 1945 FF 기록·설정 (localStorage). 형식: { best: { score, wave, kills }, view, sound, music }
const KEY = 'tgame-skies'; export function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && typeof d === 'object') return { best: d.best ?? null, view: d.view ?? 'back', sound: d.sound !== false, music: d.music !== false }; } catch {} return { best: null, view: 'back', sound: true, music: true }; }
export function save(patch) { try { localStorage.setItem(KEY, JSON.stringify({ ...load(), ...patch })); return true; } catch { return false; } }
export function finish(r) { const { best } = load(); const record = r.score > 0 && (!best || r.score > best.score); return { record, ok: record ? save({ best: r }) : true }; }
