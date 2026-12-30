// 기물: 벽·동상(걸어서는 막히고 직업 기술로는 넘는다, 보스가 부수며 지나감) · 나무·상자(막힘, 때리면 부서지고 아이템) · 샘(다가가면 한 번 회복). DOM·네트워크 없음
// 자리는 땅 번호와 좌표만으로 정해져 모든 기기에서 같다. 부서진 것(broken)만 여는 기기가 알려 준다 (codec.js). 숫자는 data.js의 PROPS
import { PROPS } from './data.js?v=6f6a9b96';
import { REGIONS, hash, isMix, mixAt, onPatch } from './terrain.js?v=6f6a9b96';

const CELL = PROPS.cell;
const part = (n, bits) => ((n >>> bits) % 1000) / 1000;

/**
 * 장벽의 모양 (사용자 요청 2026-12-27): [x, y, 곧은 벽이면 1 가로 · 0 세로]를 27 간격으로. 8개까지(번호가 8칸), 빈틈은 사람이 지나갈 만큼 넓거나 아예 없게
 * 한 줄 말고 ㄱ자·휜 것·비스듬한 것·지그재그·가운데가 트인 것
 */
const STEP = 27; const bow = (n, r) => Array.from({ length: n }, (_, i) => { const a = ((i - (n - 1) / 2) * STEP) / r; return [Math.sin(a) * r, r * 0.55 - Math.cos(a) * r]; });
const SHAPES = [
  [[-54, 27, 1], [-27, 27, 1], [0, 27, 1], [27, 27], [27, 0, 0], [27, -27, 0]],
  bow(6, 62), bow(5, 48),
  [[-48, -29], [-24, -14.5], [0, 0], [24, 14.5], [48, 29]],
  [[-60, 8], [-36, -6], [-12, 8], [12, -6], [36, 8], [60, -6]],
  [[-74, 0, 1], [-47, 0, 1], [47, 0, 1], [74, 0, 1]],
  [[-27, -27, 1], [0, -27], [0, 0, 0], [0, 27], [27, 27, 1]],
];
/** 무작위 숫자 둘로 모양 하나: 셋에 하나는 한 줄, 나머지는 SHAPES를 좌우·위아래로 뒤집거나 눕혀서 */
function shape(n, k, j) {
  const flat = (j >>> 21) & 1; if (k % 3 === 0) return Array.from({ length: n }, (_, i) => { const o = (i - (n - 1) / 2) * STEP; return flat ? [o, 0, 1] : [0, o, 0]; });
  const sx = (j >>> 22) & 1 ? 1 : -1; const sy = (j >>> 23) & 1 ? 1 : -1;
  return SHAPES[(k >>> 5) % SHAPES.length].map(([x, y, f]) => (flat ? [x * sx, y * sy, f] : [y * sy, x * sx, f === undefined ? f : 1 - f]));
}

export class Props {
  /** land = 'tour:번호' | 'mix:번호'. 그 밖(시험용 땅)에는 기물이 없다 */
  constructor(land) { this.seed = Number(land.split(':')[1]) || 0; this.cells = new Map(); this.broken = new Set(); this.hurt = new Map(); }
  static on(land) { return /^(tour|mix):/.test(land ?? ''); }

  /** 큰 칸 하나에 있는 기물들 */
  cell(map, cx, cy) {
    const mix = isMix(map); const region = mix ? 7 : REGIONS.indexOf(map); const key = region * 2 ** 20 + ((cx + 512) & 1023) * 1024 + ((cy + 512) & 1023);
    let out = this.cells.get(key); if (out) return out;
    out = []; if (this.cells.size > 3000) this.cells.clear(); this.cells.set(key, out);
    const own = this.seed + (mix ? 0 : region * 7919); const k = hash(cx * 11 + own * 3 + 1, cy * 17 - own * 5); const j = hash(cy * 29 + own, cx * 23 + 7); const x = (cx + 0.24 + part(k, 7) * 0.52) * CELL; const y = (cy + 0.24 + part(k, 17) * 0.52) * CELL;
    let roll = part(j, 3); const kind = Object.keys(PROPS.kinds).find((name) => (roll -= PROPS.kinds[name].chance) < 0); if (!kind) return out;
    const def = PROPS.kinds[kind]; const count = def.n[0] + ((j >>> 11) % (def.n[1] - def.n[0] + 1));
    const spots = kind === 'wall' ? shape(count, k, j) : Array.from({ length: count }, (_, i) => (i ? [Math.cos(i * 2.3 + k) * def.gap, Math.sin(i * 2.3 + k) * def.gap] : [0, 0]));
    for (let i = 0; i < spots.length; i++) {
      const [ox, oy, flat] = spots[i]; const o = { id: key * 8 + i, kind, r: def.r, x: x + ox, y: y + oy, look: hash(k + i * 7, j + i) % 12, flat, map };
      if (Math.hypot(o.x, o.y) < PROPS.clear) continue; // 처음 서 있는 자리는 비워 둔다
      if (mix) { const at = mixAt(map, o.x, o.y); if (at.edge < at.half + 26) continue; o.map = at.map; }
      if (!onPatch(map, o.x, o.y, def.r + 8)) out.push(o);
    }
    return out;
  }
  /** 이 네모에 있는, 아직 멀쩡한 기물마다 fn. fn이 false면 멈춤 */
  each(map, x0, y0, x1, y1, fn, all = false) {
    const m = 60; for (let cx = Math.floor((x0 - m) / CELL); cx <= Math.floor((x1 + m) / CELL); cx++) for (let cy = Math.floor((y0 - m) / CELL); cy <= Math.floor((y1 + m) / CELL); cy++) for (const o of this.cell(map, cx, cy)) if ((all || !this.broken.has(o.id)) && fn(o) === false) return;
  }
  /** 막힌 곳에서 밀어낸다. 똑바로 부딪히면 옆으로 미끄러지게 조금 돌린다 */
  push(map, o, r, slide = 0) {
    for (let i = slide ? 1 : 3; i > 0; i--) this.each(map, o.x, o.y, o.x, o.y, (p) => {
      if (p.kind === 'spring') return; const dx = o.x - p.x; const dy = o.y - p.y; const min = p.r + r; const q = dx * dx + dy * dy; if (q >= min * min) return;
      if (p.flat !== undefined && Math.abs(p.flat ? dx : dy) <= 13.6) { if (p.flat) { o.y = p.y + (dy < 0 ? -min : min); o.x += slide; } else { o.x = p.x + (dx < 0 ? -min : min); o.y += slide; } return; } // 곧은 벽은 옆으로 곧게 밀어낸다 (안에 내려도 빠져나온다)
      const d = Math.sqrt(q) || 0.01; const ux = d < 0.02 ? 1 : dx / d; const uy = d < 0.02 ? 0 : dy / d; const turn = (p.id + (o.id ?? 0)) % 2 ? 1 : -1; o.x = p.x + ux * min - uy * slide * turn; o.y = p.y + uy * min + ux * slide * turn;
    });
  }
  /** 이 원에 닿는 막힌 기물이 있는가 */
  blocks(map, x, y, r) { let hit = null; this.each(map, x, y, x, y, (p) => { if (p.kind !== 'spring' && (p.x - x) ** 2 + (p.y - y) ** 2 < (p.r + r) ** 2) { hit = p; return false; } return true; }); return hit; }
}

/** 부수기: 때린 횟수로 센다. force면 한 번에(보스) */
export function chop(w, x, y, r, force = false) {
  const { props } = w; if (!props) return;
  props.each(w.map, x - r, y - r, x + r, y + r, (o) => {
    const def = PROPS.kinds[o.kind]; if (o.kind === 'spring' || (!def.hp && !force) || (o.x - x) ** 2 + (o.y - y) ** 2 > (r + o.r) ** 2) return;
    const h = props.hurt.get(o.id) ?? { hp: def.hp, at: -9 }; if (!force && w.t - h.at < PROPS.gap) return; h.at = w.t; h.hp--; props.hurt.set(o.id, h);
    if (h.hp > 0 && !force) { w.emit('chip', { x: o.x, y: o.y }); return; }
    props.broken.add(o.id); props.hurt.delete(o.id); w.emit('smash', { x: o.x, y: o.y, kind: o.kind }); spill(w, o, def);
  });
}
/** 부서진 자리에 아이템 */
function spill(w, o, def) {
  if (!def.drop || w.items.length >= w.maxItems) return; let roll = w.rand();
  const what = Object.keys(def.drop).find((k) => (roll -= def.drop[k]) < 0); if (!what) return;
  if (what === 'gems') for (let i = 0; i < 6; i++) w.dropGem(o.x + (w.rand() - 0.5) * 36, o.y + (w.rand() - 0.5) * 36, 2 + Math.floor(w.t / 90));
  else w.items.push({ id: w.nextId++, kind: what, x: o.x, y: o.y });
}
/** 샘: 가까이 가면 한 번 회복하고 마른다. 체력이 가득하면 남겨 둔다 */
export function drink(w) {
  if (!w.props) return;
  for (const p of w.alive) w.props.each(w.map, p.x, p.y, p.x, p.y, (o) => {
    if (o.kind !== 'spring' || p.hp > p.maxHp * 0.95 || (o.x - p.x) ** 2 + (o.y - p.y) ** 2 > (o.r + 20) ** 2) return;
    w.props.broken.add(o.id); w.as(p, () => w.heal(p.maxHp * PROPS.spring)); w.emit('smash', { x: o.x, y: o.y, kind: 'spring' });
  });
}
