// 맵의 땅: 사막의 흐르는 모래, 호수의 물. DOM·네트워크 없음. 숫자는 data.js의 MAPS
// 자리는 좌표만으로 정해져 모든 기기에서 같다 (맵 이름만 주고받으면 된다)
import { MAPS } from './data.js?v=e1eaf3b';

const TAU = Math.PI * 2;
export const hash = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const cache = {};

/** 큰 칸 하나에 많아야 하나: { x, y, r, p, q } (p·q = 울퉁불퉁한 모양) */
function patchIn(map, cx, cy) {
  const all = cache[map] ??= new Map(); const key = `${cx},${cy}`;
  if (all.has(key)) return all.get(key);
  const { cell, chance, r: [lo, hi], shift } = MAPS[map].patch;
  const k = hash(cx * 7 + 3, cy * 13 + 11); const j = hash(cy * 5 + 1, cx * 11 + 7); const part = (n, bits) => ((n >>> bits) % 1000) / 1000;
  let out = null;
  if (part(k, 0) < chance) {
    out = { x: (cx + 0.5) * cell + (part(k, 10) - 0.5) * 2 * shift, y: (cy + 0.5) * cell + (part(k, 20) - 0.5) * 2 * shift, r: lo + part(j, 0) * (hi - lo), p: part(j, 10) * TAU, q: part(j, 20) * TAU };
    if (Math.hypot(out.x, out.y) < out.r * 1.3 + 120) out = null; // 처음 서 있는 자리는 비워 둔다
  }
  if (all.size > 4000) all.clear();
  all.set(key, out);
  return out;
}
/** 방향마다 다른 반지름 */
export const edgeAt = (o, a) => o.r * (1 + 0.17 * Math.sin(2 * a + o.p) + 0.1 * Math.sin(3 * a + o.q));
/** 이 네모에 걸치는 것들 */
export function patches(map, x0, y0, x1, y1) {
  const { patch } = MAPS[map]; if (!patch) return [];
  const out = []; const m = patch.r[1] * 1.3 + patch.shift;
  for (let cx = Math.floor((x0 - m) / patch.cell); cx <= Math.floor((x1 + m) / patch.cell); cx++) for (let cy = Math.floor((y0 - m) / patch.cell); cy <= Math.floor((y1 + m) / patch.cell); cy++) { const o = patchIn(map, cx, cy); if (o) out.push(o); }
  return out;
}
/** 이 자리가 물·흐르는 모래 위인가. more = 둘레 여유 */
export const onPatch = (map, x, y, more = 0) => patches(map, x, y, x, y).some((o) => Math.hypot(x - o.x, y - o.y) < edgeAt(o, Math.atan2(y - o.y, x - o.x)) + more);
/** 이 자리에서의 걷는 빠르기 (1 = 그대로) */
export const footing = (map, x, y) => (MAPS[map].patch && onPatch(map, x, y) ? MAPS[map].patch.slow : 1);
