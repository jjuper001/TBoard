// 주인공 비행기 "샛별": 각진 스텔스 몸통, 꺾인 큰 날개, 벌어진 꼬리 둘, 꽃잎 분사구, 청록 불빛 줄. 우리가 지은 모양. 앞은 -z
import { Mesh } from '../../skies/js/models.js?v=9d5687ab';
const BODY = '#f3f4fa'; const SOFT = '#cfd3e2'; const LINE = '#8a90aa'; const DARK = '#39405f'; const INK = '#1a1c30'; const UNDER = '#9aa1bc'; const TEAL = '#12b8a8'; const GOLD = '#ffb93a'; const RED = '#ff5340'; const LIT = '#5cffe9'; const HOT = '#ffb050';
/** 빛나는 색은 셰이더가 그늘을 안 입히게 2를 더한다 */
const glow = (data, ...hex) => { const set = hex.map((s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255)); for (let i = 6; i < data.length; i += 9) if (set.some((c) => c.every((v, k) => Math.abs(v - data[i + k]) < 1e-3))) for (let k = 0; k < 3; k++) data[i + k] += 2; return data; };
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255); const blend = (a, b, k) => `#${rgb(a).map((v, i) => Math.round((v + (rgb(b)[i] - v) * k) * 255).toString(16).padStart(2, '0')).join('')}`; const light = (c) => blend(c, '#ffffff', 0.55);
/** 색을 바꿔 칠한다. pairs = [[전, 뒤]…] */
const paint = (data, pairs) => { const l = pairs.map(([a, b]) => [rgb(a), rgb(b)]); for (let i = 6; i < data.length; i += 9) for (const [a, b] of l) if (a.every((v, k) => Math.abs(v - data[i + k]) < 1e-3)) { for (let k = 0; k < 3; k++) data[i + k] = b[k]; break; } };
const UP = [0, 1, 0];
/** accent = 여럿이 할 때 띠와 불빛의 색(#rrggbb). 없으면 청록 */
export function starfighter(accent = null) {
  const m = new Mesh(); const plate = (l, t, c, u = c) => m.plate(l, t, UP, c, u);
  // 몸통: 납작하고 모서리가 선 단면. [z, 반너비, 위 높이, 아래 높이]
  const cuts = [[-21, 0.12, 0.08, 0.08], [-18.6, 0.75, 0.42, 0.34], [-14.5, 1.55, 0.95, 0.62], [-10, 2.2, 1.5, 0.85], [-5, 2.75, 1.85, 1.05], [1, 3.3, 1.75, 1.2], [7, 3.5, 1.45, 1.1], [12, 3.1, 1.05, 0.8]]; const ring = ([z, w, h, d]) => [[-w, 0, z], [-w * 0.55, h * 0.72, z], [-w * 0.2, h, z], [w * 0.2, h, z], [w * 0.55, h * 0.72, z], [w, 0, z], [w * 0.5, -d, z], [-w * 0.5, -d, z]];
  for (let k = 0; k + 1 < cuts.length; k++) { const a = ring(cuts[k]); const b = ring(cuts[k + 1]); const c = k === 0 ? [DARK, DARK, DARK, DARK, DARK, DARK, DARK, DARK] : [SOFT, BODY, k < 2 ? BODY : SOFT, BODY, SOFT, UNDER, UNDER, UNDER]; for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; m.quad(a[j], a[i], b[i], b[j], c[i]); } } { const b = ring(cuts.at(-1)); for (let i = 1; i < 7; i++) m.tri(b[0], b[i], b[i + 1], INK); }
  // 덮개: 어두운 받침, 금빛 유리, 창살
  m.hull([[-14.6, 0.2, 0.2, 0.9, DARK], [-13, 1.0, 0.9, 1.1, DARK], [-8, 1.35, 1.2, 1.45, DARK], [-3, 1.0, 0.8, 1.6, DARK], [0.5, 0.3, 0.3, 1.6, DARK]], { sides: 10 }); m.hull([[-13.9, 0.2, 0.2, 1.3, GOLD], [-12.2, 0.78, 0.9, 1.45, GOLD], [-9.4, 1.08, 1.3, 1.75, '#ffd070'], [-6.6, 1.0, 1.2, 1.85, GOLD], [-4.2, 0.5, 0.6, 1.9, '#e8902a']], { sides: 10 }); for (const [z, w, h] of [[-11.2, 1.0, 2.62], [-8, 1.12, 3.04]]) m.hull([[z - 0.13, w, h - 1.6, 1.6, INK], [z + 0.13, w, h - 1.6, 1.6, INK]], { sides: 10 });
  // 등줄기와 공기 브레이크, 가운데의 빛
  plate([[-0.55, 1.95, -3], [0.55, 1.95, -3], [0.7, 1.6, 10], [-0.7, 1.6, 10]], 0.12, DARK); plate([[-0.18, 2.12, -1.5], [0.18, 2.12, -1.5], [0.18, 1.85, 7], [-0.18, 1.85, 7]], 0.05, LIT); for (const z of [2.2, 4.4, 6.6]) m.box([0, 1.9, z], [1.0, 0.08, 0.12], INK, INK);
  m.both((s) => {
    const p = (l) => l.map(([x, y, z]) => [s * x, y, z]);
    // 목에서 날개로 이어지는 넓은 판
    plate(p([[1.3, 0.35, -15.5], [4.6, 0.25, -5], [4.8, 0.2, 6], [2.6, 0.35, 6]]), 0.2, BODY, UNDER); plate(p([[1.5, 0.6, -14.6], [2.0, 0.6, -14], [4.7, 0.5, -5.2], [4.2, 0.5, -5.2]]), 0.06, TEAL);
    // 공기 구멍: 비스듬한 상자
    m.hull([[-7.2, 0.75, 0.85, -0.45, INK], [-6.9, 0.95, 1.05, -0.45, DARK], [-6, 1.15, 1.2, -0.4, SOFT], [4, 1.35, 1.25, -0.2, [SOFT, UNDER]], [10, 1.45, 1.3, 0, [SOFT, UNDER]]], { x: s * 3.3, sides: 8 }); m.box([s * 3.3, 0.95, -4.6], [0.7, 0.08, 1.1], DARK, DARK);
    // 날개: 안쪽 판, 꺾인 바깥 판, 끝
    plate(p([[4.2, 0.2, -5.2], [11.5, 0.0, 3.2], [11.5, 0.0, 8.2], [4.2, 0.2, 9.6]]), 0.22, BODY, UNDER); plate(p([[11.5, 0.0, 3.2], [16.4, 0.25, 9.4], [16.0, 0.25, 11.4], [11.5, 0.0, 8.2]]), 0.17, SOFT, UNDER); plate(p([[15.0, 0.22, 7.7], [16.4, 0.25, 9.4], [16.0, 0.25, 11.4], [14.6, 0.2, 10.4]]), 0.24, TEAL);
    plate(p([[4.4, 0.36, -5.3], [5.2, 0.36, -5.3], [12.0, 0.16, 2.9], [16.5, 0.36, 9.0], [16.3, 0.36, 9.6], [11.6, 0.16, 3.9]]), 0.13, DARK); // 앞 가장자리
    plate(p([[5.0, 0.36, 7.3], [11.2, 0.12, 6.4], [11.2, 0.12, 6.7], [5.0, 0.36, 7.6]]), 0.1, LINE); for (const [x, a, b] of [[7.3, -1.2, 7.1], [9.4, 1.4, 6.8]]) m.box([s * x, 0.33 - (x - 4) * 0.02, (a + b) / 2], [0.07, 0.06, (b - a) / 2], LINE, LINE); plate(p([[6.2, 0.4, 1.0], [8.8, 0.33, 4.0], [8.8, 0.33, 5.0], [6.2, 0.4, 3.4]]), 0.07, TEAL); plate(p([[6.2, 0.4, 4.0], [8.8, 0.33, 5.5], [8.8, 0.33, 5.8], [6.2, 0.4, 4.4]]), 0.07, RED);
    // 날개 뿌리의 기관포
    m.hull([[-9.6, 0.3, 0.3, 0.5, INK], [-9.4, 0.42, 0.42, 0.5, DARK], [-4, 0.5, 0.5, 0.55, DARK], [0, 0.2, 0.2, 0.6, DARK]], { x: s * 3.9, sides: 6 });
    // 날개 밑의 미사일
    for (const [x, z] of [[7.6, 1.2], [10.6, 4]]) { m.box([s * x, -0.45, z + 0.6], [0.14, 0.4, 1.3], DARK); m.hull([[z - 4.4, 0.05, 0.05, -1.05, RED], [z - 3.2, 0.42, 0.42, -1.05, RED], [z + 2.4, 0.42, 0.42, -1.05, ['#ffffff', LINE]], [z + 2.8, 0.28, 0.28, -1.05, INK]], { x: s * x, sides: 6 }); }
    m.hull([[5.6, 0.05, 0.05, 0.25, RED], [6.8, 0.32, 0.32, 0.25, '#ffffff'], [12, 0.32, 0.32, 0.25, ['#ffffff', LINE]], [12.4, 0.2, 0.2, 0.25, INK]], { x: s * 16.6, sides: 6 });
    // 수평 꼬리
    plate(p([[4.2, 0, 10], [9.6, -0.15, 14.6], [9.4, -0.15, 17], [4.2, 0, 15.2]]), 0.15, BODY, UNDER); plate(p([[8.3, -0.1, 13.5], [9.6, -0.15, 14.6], [9.4, -0.15, 17], [8.2, -0.1, 16.6]]), 0.2, TEAL);
    // 바깥으로 누운 꼬리날개
    const at = (y, z) => [s * (3.4 + y * 0.62), 1.0 + y, z]; const n = [s, -0.62, 0]; m.plate([at(0, 4.6), at(4.6, 9.4), at(4.6, 13.8), at(0, 13)], 0.17, n, BODY, SOFT); m.plate([at(4.6, 9.4), at(6.9, 11.9), at(6.9, 14.4), at(4.6, 13.8)], 0.18, n, TEAL); m.plate([at(0.3, 4.6), at(6.9, 11.6), at(6.9, 12.3), at(0.3, 5.6)], 0.24, n, DARK); m.plate([at(1.2, 11.2), at(4.4, 11.9), at(4.4, 12.2), at(1.2, 11.5)], 0.22, n, LINE);
    // 분사구: 꽃잎과 뜨거운 속
    m.hull([[9.6, 1.5, 1.4, 0.1, SOFT], [11.8, 1.62, 1.5, 0.1, DARK], [12.6, 1.7, 1.6, 0.1, DARK], [15.4, 1.28, 1.2, 0.1, LINE, HOT]], { x: s * 2.05, sides: 12 }); m.hull([[15.3, 0.95, 0.9, 0.1, HOT], [15.6, 0.7, 0.66, 0.1, '#fff0b0', '#fff0b0']], { x: s * 2.05, sides: 12 }); for (let i = 0; i < 12; i += 1) { const a = (i / 12) * Math.PI * 2; m.box([s * 2.05 + Math.cos(a) * 1.55, 0.1 + Math.sin(a) * 1.45, 13.7], [0.1, 0.1, 1.4], INK, INK); }
    m.box([s * 16.2, 0.55, 9.8], [0.16, 0.14, 0.4], s > 0 ? LIT : HOT); m.box([s * 2.9, 0.62, -12.4], [0.05, 0.3, 0.9], LIT); // 불빛
  });
  const data = m.data; if (accent) paint(data, [[TEAL, accent], [LIT, light(accent)], [SOFT, blend(SOFT, accent, 0.45)], [LINE, blend(LINE, accent, 0.6)]]); return glow(data, accent ? light(accent) : LIT, HOT, '#fff0b0');
}
export const STAR_JETS = [[-2.05, 15.4], [2.05, 15.4]];
