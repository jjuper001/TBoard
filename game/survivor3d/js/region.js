// 지역 일곱 곳의 색과, 땅의 지도(어디가 물·늪·얼음이고 겨루기에서 어디가 어느 지역인지). DOM·WebGL 없음 (사용자 요청 2026-12-28 "나머지 스테이지랑 보스, 멀티 까지 다 만들어줘")
import { REGIONS, isMix, mixAt, patches, edgeAt } from '../../survivor/js/terrain.js?v=9b343815';
export { REGIONS };
/**
 * sky = 지평선에서 위로 7단계 · air = [줄구름, 짙은 구름, 밝은 구름, 해 위, 해 아래, 해 둘레, 먼 산 밝음, 먼 산 어두움, 가까운 숲 밝음·중간·어두움]
 * ground = 어두운 쪽부터 6단계 · litter = 땅에 흩어진 것 두 가지 × 밝음·중간·어두움 · much = 흩어진 것이 나오는 문턱(작을수록 많다)
 * patch = 느려지는 곳의 [둘레, 바닥, 깊은 곳, 반짝임] · haze = 먼 곳의 안개색 · sun = 해의 높이와 크기 · hills = 언덕의 높낮이 · indoor = 실내(하늘 대신 벽과 천장: 벽·벽 어두움·창·창 밝음·천장)
 * air2 = 떠다니는 것 [모양, 색, 수] · life = 돌아다니는 것(pixelfx)
 */
export const LOOK3D = {
  forest: { sky: ['#ffe08f', '#fac478', '#eda680', '#cc8a8f', '#a3759c', '#7a6196', '#5c4f87'], air: ['#ffd6a8', '#80699e', '#9e7da8', '#fff5d6', '#ffe6a8', '#ffdb8c', '#8a7099', '#705c8c', '#db855c', '#b36166', '#805275'], sun: [0.17, 0.115],
    ground: ['#565f63', '#66735c', '#7f8856', '#9f9f57', '#bfb25e', '#dcc972'], litter: ['#e38245', '#b85442', '#803d4d', '#e6b84f', '#c48f3d', '#8c5c40'], much: 0.93, patch: ['#565f63', '#66735c', '#7f8856', '#9f9f57'], haze: '#c78f99', hills: 1, drift: ['leaf', '#f08a3c', 26], life: ['butterfly', 'bird', 'butterfly', 'camp'] },
  desert: { sky: ['#fff0b8', '#ffd98a', '#ffbd6b', '#f49a5c', '#d0776a', '#a0607e', '#74508a'], air: ['#fff2cc', '#c98a78', '#eab08a', '#fffbe6', '#fff0b0', '#ffd98a', '#c98a6e', '#a86f68', '#e0a866', '#c4875a', '#98645c'], sun: [0.3, 0.15],
    ground: ['#8a6458', '#a87a56', '#c69459', '#deb067', '#efca7e', '#fce6a4'], litter: ['#f6d892', '#d2a066', '#9c704e', '#d8b080', '#b08458', '#80604e'], much: 0.96, patch: ['#8a5c2c', '#cfa05c', '#a87a42', '#f0cc86'], haze: '#f0ba86', hills: 1.25, drift: ['dust', '#ffe2a8', 34], life: ['snake', 'bird'] },
  lake: { sky: ['#fff2d4', '#ffe0bc', '#f4c4b4', '#cbaac4', '#98a0cf', '#748cc6', '#586fb4'], air: ['#fff4e2', '#93a4d2', '#c4c8e6', '#fffdf0', '#fff2c8', '#ffe8c0', '#8f9cc4', '#7688b8', '#6fa07c', '#4f8274', '#3c6470'], sun: [0.2, 0.1],
    ground: ['#38595e', '#43705c', '#5a885a', '#7aa45e', '#a0c06a', '#c8da84'], litter: ['#f9c0d6', '#dc82ae', '#8f6086', '#f6f2ac', '#cac668', '#7e8c56'], much: 0.95, patch: ['#cdbb7c', '#46a6b6', '#2b749c', '#d4f8ff'], haze: '#c6c8dc', hills: 0.8, drift: ['glow', '#fff6a0', 24], life: ['frog', 'butterfly'] },
  snow: { sky: ['#fbeef4', '#e6daf0', '#c6cae9', '#a0b4de', '#7c98cb', '#5b7ab4', '#446098'], air: ['#ffffff', '#8ea6d2', '#c2d2ee', '#ffffff', '#f4f6ff', '#e6ecff', '#a9bce0', '#8ca4d0', '#e8f2fc', '#a4bcdc', '#6c88b4'], sun: [0.14, 0.085],
    ground: ['#7686b4', '#93a6ce', '#b4c5e2', '#d3dff0', '#e9f1fa', '#ffffff'], litter: ['#e6f6ff', '#b4d6f4', '#88aedc', '#ffffff', '#cad9f2', '#9bb0d8'], much: 0.94, patch: ['#86aad4', '#aee0f6', '#80c4ec', '#ffffff'], haze: '#ccdaf0', hills: 1.35, drift: ['snow', '#ffffff', 70], life: ['wisp', 'camp'] },
  rock: { sky: ['#ffd8a8', '#ecb08c', '#c68c8c', '#9a7088', '#74597c', '#56486e', '#40385e'], air: ['#ffe2c0', '#6c5674', '#94748a', '#fff0d0', '#ffd8a0', '#ffc88c', '#7e6880', '#655470', '#9a7c74', '#74605e', '#504650'], sun: [0.12, 0.13],
    ground: ['#50475a', '#665a60', '#80716a', '#9c8b78', '#b9a88a', '#d5c6a4'], litter: ['#aa9680', '#766660', '#4c424c', '#94a26e', '#6c7656', '#4a5046'], much: 0.92, patch: ['#3e343e', '#70605c', '#5a4c54', '#b0a092'], haze: '#a4808c', hills: 1.5, drift: ['dust', '#d8c0a4', 26], life: ['bird', 'camp'] },
  castle: { sky: ['#a884c4', '#8468b0', '#66549a', '#4e4584', '#3c386e', '#2d2c58', '#212146'], air: ['#cbb0e6', '#3c3464', '#6a5690', '#fffbe8', '#f0e6d0', '#d8c8f0', '#5c4c80', '#483e6c', '#4e4468', '#3a3454', '#282640'], sun: [0.32, 0.08],
    ground: ['#3f394c', '#524b60', '#685f74', '#80778a', '#9b92a2', '#bab1be'], litter: ['#c8b8a0', '#8c7f86', '#5a5262', '#c8b8a0', '#8c7f86', '#5a5262'], much: 1.2, patch: ['#2e2836', '#5f5566', '#3e3646', '#92889a'], haze: '#6e5a8e', hills: 0.12, drift: ['spark', '#ffcf7a', 26], life: ['ghost', 'brazier'], indoor: { haze: '#241c34', wall: ['#5c5470', '#3a3450', '#5a86d8', '#ffe6a8', '#1c1828'] } },
  dungeon: { sky: ['#6a8c78', '#527064', '#3f5854', '#304448', '#24343c', '#1b2830', '#141e26'], air: ['#8cb498', '#26343c', '#46605a', '#e8ffe0', '#c0f0b8', '#90c8a0', '#3e5450', '#304442', '#34483c', '#26362e', '#1a2624'], sun: [0.24, 0.07],
    ground: ['#262836', '#323646', '#404558', '#50566a', '#62697e', '#787f94'], litter: ['#78a458', '#507848', '#32503a', '#6a9050', '#486a42', '#2e4836'], much: 0.92, patch: ['#18221c', '#467238', '#30522e', '#b4ea7c'], haze: '#46605c', hills: 0.12, drift: ['dust', '#a8f08a', 24], life: ['wisp', 'ghost'], indoor: { haze: '#0c1016', wall: ['#3c4254', '#23283a', '#0a0c14', '#ff9a3c', '#0e1018'] } },
};
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
export const flatColors = (list) => list.flatMap(rgb);
/** 하늘과 공기의 숫자 묶음. inside = 실내로 볼 것인가(차례로 가는 지역에서만) */
export function mood(name, inside) { const o = LOOK3D[name]; const d = inside ? o.indoor : null; return { sky: flatColors(o.sky), air: flatColors(o.air), wall: flatColors(d?.wall ?? LOOK3D.castle.indoor.wall), haze: [...rgb(d?.haze ?? o.haze), d ? 0.92 : 0.8], fog: d ? [260, 1150] : [500, 2300], sun: o.sun.slice(), inside: d ? (name === 'castle' ? 1 : 2) : 0 }; }
/** 두 분위기 사이. 실내인지는 가까운 쪽 */
export function blend(a, b, k) { const mix = (x, y) => x.map((v, i) => v + (y[i] - v) * k); return { sky: mix(a.sky, b.sky), air: mix(a.air, b.air), wall: mix(a.wall, b.wall), haze: mix(a.haze, b.haze), fog: mix(a.fog, b.fog), sun: mix(a.sun, b.sun), inside: k < 0.5 ? a.inside : b.inside }; }
/** 셰이더에 넣는 색 표 (지역 순서대로) */
export const glslTable = () => { const list = (key) => REGIONS.flatMap((r) => LOOK3D[r][key]).map((s) => `vec3(${rgb(s).map((v) => v.toFixed(3)).join(',')})`).join(','); const n = REGIONS.length; return `const vec3 GR[${n * 6}] = vec3[${n * 6}](${list('ground')});\nconst vec3 LT[${n * 6}] = vec3[${n * 6}](${list('litter')});\nconst vec3 PT[${n * 4}] = vec3[${n * 4}](${list('patch')});\nconst float MU[${n}] = float[${n}](${REGIONS.map((r) => LOOK3D[r].much.toFixed(2)).join(',')});`; };

/**
 * 땅의 지도: 한 칸(CELL)마다 [지역 번호, 느려지는 곳까지(128이 가장자리, 클수록 안쪽), 경계가 수풀이면 255, 지역 경계의 강·수풀까지(128이 가장자리)].
 * 내 둘레 SIZE칸만 갖고 있고, 움직이면 새로 들어온 칸만 채운다(고리처럼 이어 쓴다)
 */
export const CELL = 8; export const SIZE = 384;
const SOFT = 64; const byte = (v) => Math.max(0, Math.min(255, Math.round(128 + (v / SOFT) * 128)));
export class Field {
  constructor() { this.data = new Uint8Array(SIZE * SIZE * 4); this.map = null; this.x = 0; this.y = 0; }
  /** 가운데를 (x, y)로. 바뀐 것이 있으면 true */
  move(map, x, y, step = 4) {
    const cx = Math.round(x / CELL / step) * step - SIZE / 2; const cy = Math.round(y / CELL / step) * step - SIZE / 2; const dx = cx - this.x; const dy = cy - this.y;
    if (map === this.map && !dx && !dy) return false;
    if (map !== this.map || Math.abs(dx) >= SIZE || Math.abs(dy) >= SIZE) { this.map = map; this.x = cx; this.y = cy; this.fill(cx, cy, cx + SIZE, cy + SIZE); return true; }
    this.x = cx; this.y = cy; if (dx) this.fill(dx > 0 ? cx + SIZE - dx : cx, cy, dx > 0 ? cx + SIZE : cx - dx, cy + SIZE); if (dy) this.fill(cx, dy > 0 ? cy + SIZE - dy : cy, cx + SIZE, dy > 0 ? cy + SIZE : cy - dy); return true;
  }
  at(cx, cy) { return ((((cy % SIZE) + SIZE) % SIZE) * SIZE + (((cx % SIZE) + SIZE) % SIZE)) * 4; }
  /** 이 자리의 [지역 번호, 느려지는 곳까지, 수풀인가, 경계까지] (거리는 세계 단위, 안쪽이 +) */
  read(x, y) { const i = this.at(Math.floor(x / CELL), Math.floor(y / CELL)); const d = this.data; return [d[i], ((d[i + 1] - 128) / 128) * SOFT, d[i + 2] > 0, ((d[i + 3] - 128) / 128) * SOFT]; }
  fill(x0, y0, x1, y1) {
    const { data, map } = this; const mix = isMix(map); const one = REGIONS.indexOf(map);
    for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) { const i = this.at(cx, cy); if (mix) { const m = mixAt(map, (cx + 0.5) * CELL, (cy + 0.5) * CELL); data[i] = REGIONS.indexOf(m.map); data[i + 2] = m.kind === 'bush' ? 255 : 0; data[i + 3] = byte(m.half - m.edge); } else { data[i] = one; data[i + 2] = 0; data[i + 3] = 0; } data[i + 1] = 0; }
    for (const o of patches(map, x0 * CELL, y0 * CELL, x1 * CELL, y1 * CELL)) { const far = o.r * 1.3 + SOFT; for (let cy = Math.max(y0, Math.floor((o.y - far) / CELL)); cy < Math.min(y1, (o.y + far) / CELL); cy++) for (let cx = Math.max(x0, Math.floor((o.x - far) / CELL)); cx < Math.min(x1, (o.x + far) / CELL); cx++) { const dx = (cx + 0.5) * CELL - o.x; const dy = (cy + 0.5) * CELL - o.y; const i = this.at(cx, cy); data[i + 1] = Math.max(data[i + 1], byte(edgeAt(o, Math.atan2(dy, dx)) - Math.hypot(dx, dy))); } }
  }
}
