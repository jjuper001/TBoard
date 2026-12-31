// 땅: 지역(풀숲·사막·호수·설산·돌산·성 내부·지하 던전)마다 느려지는 곳과, 겨루기에서 지역이 이어지는 경계(강·수풀). DOM·네트워크 없음. 숫자는 data.js의 MAPS·MIX
// 자리는 좌표만으로 정해져 모든 기기에서 같다 (땅 이름만 주고받으면 된다)
//   땅 이름: 'forest' 같은 지역 하나 | 'tour:번호' 일곱 지역을 차례로(함께 버티기·혼자 하기) | 'mix:번호' 일곱 지역이 한 땅에(겨루기)
import { MAPS, MIX } from './data.js?v=e3136111';

const TAU = Math.PI * 2;
export const REGIONS = Object.keys(MAPS);
export const hash = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const part = (n, bits) => ((n >>> bits) % 1000) / 1000;
const seedOf = (land) => Number(land.slice(land.indexOf(':') + 1));
export const isMix = (map) => map.startsWith('mix:');
export const isLand = (s) => typeof s === 'string' && (/^(tour|mix):\d{1,6}$/.test(s) || Object.hasOwn(MAPS, s));
export const randomLand = (kind) => `${kind}:${Math.floor(Math.random() * 1e6)}`;
/** 번호로 섞은 지역 순서 */
function shuffled(seed) { const l = REGIONS.slice(); for (let i = l.length - 1; i > 0; i--) { const j = hash(seed + 17, i * 31 + 5) % (i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; }
/** 땅 이름을 푼다: 처음 지역과, 차례로 지나갈 지역들(없으면 null) */
export function openLand(land) { if (!land.startsWith('tour:')) return { map: land, order: null }; const order = shuffled(seedOf(land)); return { map: order[0], order }; }

// ───── 겨루기의 이어진 땅 ─────
const mixes = {};
const mixOf = (map) => (mixes[map] ??= { seed: seedOf(map), order: shuffled(seedOf(map)), sites: new Map(), ok: new Map() });
/** 큰 칸마다 지역의 가운데 하나. 옆 칸끼리는(대각선도) 늘 다른 지역이 된다 */
function siteIn(m, cx, cy) {
  const key = cx * 4096 + cy; let s = m.sites.get(key);
  if (!s) { const k = hash(cx * 19 + m.seed, cy * 23 - m.seed); s = { x: (cx + 0.5 + (part(k, 3) - 0.5) * 0.7) * MIX.cell, y: (cy + 0.5 + (part(k, 14) - 0.5) * 0.7) * MIX.cell, n: ((cx + 2 * cy) % REGIONS.length + REGIONS.length) % REGIONS.length, id: k }; s.map = m.order[s.n]; m.sites.set(key, s); }
  return s;
}
/** 이 자리의 지역(map), 가장 가까운 경계까지의 거리(edge), 그 경계가 강인지 수풀인지(kind)와 폭의 절반(half) */
export function mixAt(map, x, y) {
  const m = mixOf(map); const q = m.seed % 100;
  const wx = x + 80 * Math.sin(y / 210 + q) + 34 * Math.sin(y / 78 + q * 2) + 12 * Math.sin((x + y) / 37); const wy = y + 80 * Math.sin(x / 230 + q * 3) + 34 * Math.sin(x / 84 + q) + 12 * Math.sin((x - y) / 41); // 경계가 구불구불하게
  const cx = Math.floor(wx / MIX.cell); const cy = Math.floor(wy / MIX.cell); let a = null; let b = null; let da = Infinity; let db = Infinity;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const s = siteIn(m, cx + i, cy + j); const d = (s.x - wx) ** 2 + (s.y - wy) ** 2; if (d < da) { b = a; db = da; a = s; da = d; } else if (d < db) { b = s; db = d; } }
  const edge = (db - da) / (2 * Math.hypot(a.x - b.x, a.y - b.y)); const river = ((a.id ^ b.id) >>> 5) % 100 < MIX.river * 100;
  return { map: a.map, edge, kind: river ? 'river' : 'bush', half: (river ? MIX.riverHalf : MIX.bushHalf) + 9 * Math.sin((x + y) / 130) };
}
/** 이 자리의 지역 */
export const regionAt = (map, x, y) => (isMix(map) ? mixAt(map, x, y).map : map);

// ───── 느려지는 곳 ─────
const cache = {};
/** 큰 칸 하나에 많아야 하나: { x, y, r, p, q, map } (p·q = 울퉁불퉁한 모양) */
function patchIn(map, cx, cy) {
  const all = cache[map] ??= new Map(); const key = `${cx},${cy}`;
  if (all.has(key)) return all.get(key);
  const { cell, chance, r: [lo, hi], shift } = MAPS[map].patch;
  const k = hash(cx * 7 + 3, cy * 13 + 11); const j = hash(cy * 5 + 1, cx * 11 + 7);
  let out = null;
  if (part(k, 0) < chance) {
    out = { x: (cx + 0.5) * cell + (part(k, 10) - 0.5) * 2 * shift, y: (cy + 0.5) * cell + (part(k, 20) - 0.5) * 2 * shift, r: lo + part(j, 0) * (hi - lo), p: part(j, 10) * TAU, q: part(j, 20) * TAU, map };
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
  if (isMix(map)) { // 지역마다 자기 지역 안에 온전히 들어가는 것만
    const { ok } = mixOf(map);
    return REGIONS.flatMap((r) => patches(r, x0, y0, x1, y1)).filter((o) => { let fit = ok.get(o); if (fit === undefined) { const at = mixAt(map, o.x, o.y); fit = at.map === o.map && at.edge > o.r * 1.3 + at.half + 24; ok.set(o, fit); } return fit; });
  }
  const { patch } = MAPS[map]; if (!patch) return [];
  const out = []; const m = patch.r[1] * 1.3 + patch.shift;
  for (let cx = Math.floor((x0 - m) / patch.cell); cx <= Math.floor((x1 + m) / patch.cell); cx++) for (let cy = Math.floor((y0 - m) / patch.cell); cy <= Math.floor((y1 + m) / patch.cell); cy++) { const o = patchIn(map, cx, cy); if (o) out.push(o); }
  return out;
}
const over = (o, x, y, more) => Math.hypot(x - o.x, y - o.y) < edgeAt(o, Math.atan2(y - o.y, x - o.x)) + more;
/** 이 자리가 느려지는 곳 위인가. more = 둘레 여유 */
export const onPatch = (map, x, y, more = 0) => patches(map, x, y, x, y).some((o) => over(o, x, y, more));
/** 밟고 있는 것: 'river' | 'bush' | 느려지는 곳의 지역 이름 | null */
export function under(map, x, y) {
  if (isMix(map)) { const at = mixAt(map, x, y); if (at.edge < at.half) return at.kind; if (!MAPS[at.map].patch) return null; }
  else if (!MAPS[map].patch) return null;
  return patches(map, x, y, x, y).find((o) => over(o, x, y, 0))?.map ?? null;
}
/** 이 자리에서의 걷는 빠르기 (1 = 그대로) */
export function footing(map, x, y) { const u = under(map, x, y); return u === null ? 1 : u === 'river' ? MIX.riverSlow : u === 'bush' ? MIX.bushSlow : MAPS[u].patch.slow; }
