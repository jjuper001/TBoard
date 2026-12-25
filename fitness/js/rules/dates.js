// 날짜 계산. 날짜는 모두 한국 시간 'YYYY-MM-DD' 글자로 다룬다
export const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const toUtc = (d) => { const [y, m, n] = d.split('-').map(Number); return Date.UTC(y, m - 1, n); };
export const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((toUtc(a) - toUtc(b)) / 86400000); // a - b
export const dow = (d) => new Date(toUtc(d)).getUTCDay(); // 0 = 일요일
export const weekStart = (d) => addDays(d, -((dow(d) + 6) % 7)); // 월요일
export const kstDay = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
export const kstHour = (ms) => new Date(ms + 9 * 3600000).getUTCHours();
export const range = (from, n) => Array.from({ length: n }, (_, i) => addDays(from, i));
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const sd = (a) => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
export const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };
