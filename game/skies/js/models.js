// 1945 FF의 입체 모형: 삼각형을 숫자로 쌓아 만든다 (실제 비행기나 다른 게임의 모양을 베끼지 않은 우리 것). DOM·WebGL 없음
// 모형의 앞은 -z, 오른쪽 +x, 위 +y. 점 하나 = [자리 3, 면의 방향 3, 색 3]
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
export class Mesh {
  constructor() { this.list = []; }
  tri(a, b, c, color) { const u = b.map((v, i) => v - a[i]); const w = c.map((v, i) => v - a[i]); const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n); if (l < 1e-9) return; for (const p of [a, b, c]) this.list.push(...p, ...n.map((v) => v / l), ...rgb(color)); }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  /** 앞에서 뒤로 단면을 이어 붙인 몸통. 단면 = [z, 반너비, 반높이, 가운데 높이, 색], x = 옆으로 옮긴 자리 */
  hull(cuts, { x = 0, sides = 8 } = {}) {
    const ring = ([z, w, h, y]) => Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2 + Math.PI / sides; return [x + Math.cos(a) * w, y + Math.sin(a) * h, z]; });
    for (let k = 0; k + 1 < cuts.length; k++) { const a = ring(cuts[k]); const b = ring(cuts[k + 1]); for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; const c = cuts[k + 1][4]; this.quad(a[i], a[j], b[j], b[i], typeof c === 'string' ? c : c[i < sides / 2 ? 0 : 1]); } }
    for (const [cut, flip] of [[cuts[0], 1], [cuts.at(-1), 0]]) { const r = ring(cut); const m = [x, cut[3], cut[0]]; for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; if (flip) this.tri(m, r[j], r[i], cut[4]?.[0]?.length > 1 ? cut[4][0] : cut[4]); else this.tri(m, r[i], r[j], cut[5] ?? (cut[4]?.[0]?.length > 1 ? cut[4][0] : cut[4])); } }
  }
  /** 얇은 판(날개): 둘레의 점들을 t 두께로. up = 두께의 방향 */
  plate(points, t, up, color, under = color) { const a = points.map((p) => p.map((v, i) => v + up[i] * t)); const b = points.map((p) => p.map((v, i) => v - up[i] * t)); const n = points.length; const c = points.reduce((s, p) => s.map((v, i) => v + p[i] / n), [0, 0, 0]); const e1 = points[1].map((v, i) => v - points[0][i]); const e2 = points[2].map((v, i) => v - points[0][i]); const f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const same = f[0] * up[0] + f[1] * up[1] + f[2] * up[2] > 0;
    for (let i = 1; i + 1 < n; i++) { if (same) { this.tri(a[0], a[i], a[i + 1], color); this.tri(b[0], b[i + 1], b[i], under); } else { this.tri(a[0], a[i + 1], a[i], color); this.tri(b[0], b[i], b[i + 1], under); } } for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (same) this.quad(b[i], b[j], a[j], a[i], color); else this.quad(a[i], a[j], b[j], b[i], color); } return c; }
  both(fn) { fn(1); fn(-1); }
  box([x, y, z], [w, h, d], color, top = color) { const p = (i, j, k) => [x + (i ? w : -w), y + (j ? h : -h), z + (k ? d : -d)]; this.quad(p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0), top); this.quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1), color); this.quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1), color); this.quad(p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), color); this.quad(p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), color); this.quad(p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0), color); }
  get data() { return new Float32Array(this.list); }
}
/** 전투기. 색 = [밝은 몸, 어두운 몸, 날개, 날개 끝, 덮개] */
function jet([light, dark, wing, tip, glass], { sweep = 6, span = 13, fins = 2, nose = 13 } = {}) {
  const m = new Mesh(); m.hull([[-nose, 0.15, 0.15, 0, light], [-nose + 4, 1.0, 0.95, 0.1, [light, light]], [-4, 1.6, 1.5, 0.2, [light, dark]], [2, 2.5, 1.5, 0.1, [light, dark]], [8, 2.3, 1.2, 0.1, [light, dark]], [10, 1.5, 0.8, 0.1, [dark, dark]]]);
  m.hull([[-7.6, 0.2, 0.2, 1.2, glass], [-5.4, 0.85, 1.0, 1.35, glass], [-2.6, 0.9, 1.05, 1.5, glass], [1, 0.3, 0.3, 1.45, light]], { sides: 6 });
  m.both((s) => { m.hull([[-3.4, 1.0, 1.0, -0.4, '#241f33'], [-2.8, 1.25, 1.2, -0.4, [light, dark]], [7, 1.2, 1.2, 0, [light, dark]], [11.2, 0.95, 0.95, 0, '#3a3348', '#1b1626']], { x: s * 2.3 });
    m.plate([[s * 2, 0.1, -2.5], [s * span * 0.72, -0.1, -2.5 + sweep * 0.72], [s * span * 0.72, -0.1, 6.2], [s * 2, 0.1, 5.5]], 0.16, [0, 1, 0], wing, dark); m.plate([[s * span * 0.72, -0.1, -2.5 + sweep * 0.72], [s * span, -0.2, -2.3 + sweep], [s * span, -0.2, 6.6], [s * span * 0.72, -0.1, 6.2]], 0.14, [0, 1, 0], tip, dark);
    m.plate([[s * 2.4, 0, 7], [s * 7, -0.1, 10.4], [s * 7, -0.1, 12.6], [s * 2.4, 0, 11.4]], 0.12, [0, 1, 0], wing, dark);
    if (fins === 2) { m.plate([[s * 2.4, 0.8, 4.6], [s * 3.3, 3.6, 8], [s * 3.3, 3.6, 10.8], [s * 2.4, 0.8, 10.4]], 0.14, [s, -0.25, 0], wing); m.plate([[s * 3.3, 3.6, 8], [s * 3.8, 5.6, 10], [s * 3.8, 5.6, 11.8], [s * 3.3, 3.6, 10.8]], 0.14, [s, -0.25, 0], tip); } m.box([s * span, -0.2, 4.4], [0.16, 0.22, 2.6], tip); });
  if (fins === 1) { m.plate([[0, 1, 3], [0, 5.4, 9], [0, 5.4, 11.6], [0, 1, 10.4]], 0.18, [1, 0, 0], tip); } return m.data;
}
/** 주인공 전투기: 회색 기체, 기운 쌍꼬리(끝만 빨강), 노란 덮개, 날개 아래와 끝의 미사일 */
function hero(body = '#e4e0e4', under = '#9a98ac', tip = '#ef4a2c', glass = '#f2b740') {
  const m = new Mesh(); const pod = (x, y, z, k) => { m.hull([[z - 5 * k, 0.05, 0.05, y, '#ffffff'], [z - 4 * k, 0.36, 0.36, y, '#f6f0ea'], [z + 3 * k, 0.36, 0.36, y, ['#f6f0ea', '#b8b0c0']], [z + 3.4 * k, 0.2, 0.2, y, '#4a4258']], { x, sides: 6 }); };
  m.hull([[-16.5, 0.1, 0.1, -0.2, under], [-13, 0.85, 0.75, -0.1, [body, under]], [-8.5, 1.35, 1.35, 0.15, [body, under]], [-3, 1.7, 1.4, 0.25, [body, under]], [3, 2.6, 1.15, 0.3, [body, under]], [9, 2.2, 0.8, 0.35, [body, under]], [12, 0.8, 0.35, 0.3, under]], { sides: 10 });
  m.hull([[-11, 0.2, 0.2, 1.1, glass], [-9, 0.85, 1.1, 1.6, glass], [-6, 1.05, 1.75, 1.9, glass], [-3.4, 0.9, 1.5, 1.8, glass], [-2.4, 0.8, 1.1, 1.6, body], [4, 0.4, 0.3, 1.3, body]], { sides: 8 });
  m.both((s) => {
    m.plate([[s * 1.1, 0.5, -9.5], [s * 3.6, 0.35, -2.6], [s * 3.6, 0.35, 4], [s * 1.1, 0.5, 4]], 0.16, [0, 1, 0], body, under); // 목에서 날개로 이어지는 판
    m.hull([[-4.2, 1.05, 1.15, -0.55, '#1c1830'], [-3.6, 1.35, 1.4, -0.5, [body, under]], [5, 1.5, 1.45, -0.2, [body, under]], [10.2, 1.4, 1.4, 0, [body, under]], [11, 1.5, 1.5, 0, '#8a8698'], [13, 1.25, 1.25, 0, '#565064', '#ff9a3c']], { x: s * 2.45, sides: 10 });
    m.plate([[s * 3, 0.35, -3.4], [s * 14, -0.15, 4], [s * 14, -0.15, 6], [s * 3, 0.35, 7]], 0.1, [0, 1, 0], body, under); m.box([s * 14.1, -0.15, 4.6], [0.16, 0.18, 2], under); pod(s * 14.2, -0.7, 4.2, 0.62);
    m.box([s * 8.4, -0.75, 3.4], [0.16, 0.6, 1.3], under); pod(s * 8.4, -1.55, 3, 0.8);
    m.plate([[s * 3.4, 0, 8.4], [s * 10, -0.35, 13.4], [s * 10, -0.35, 15], [s * 3.4, 0, 12.8]], 0.09, [0, 1, 0], body, under);
    const fin = (y) => [s * (2.9 + y * 0.42), 0.7 + y]; const at = (y, z) => [...fin(y), z]; m.plate([at(0, 3.6), at(5.2, 8.3), at(5.2, 12), at(0, 11.4)], 0.17, [s, -0.42, 0], body, under); m.plate([at(5.2, 8.3), at(7.6, 10.5), at(7.6, 12.6), at(5.2, 12)], 0.17, [s, -0.42, 0], tip);
  });
  return m.data;
}
function ship() { const m = new Mesh(); m.hull([[-44, 0.4, 1.5, 5, '#6d6380'], [-30, 5.5, 5, 2, ['#8d839c', '#4a3f5e']], [24, 7, 5, 1.5, ['#8d839c', '#4a3f5e']], [40, 5, 4.5, 1.5, ['#8d839c', '#4a3f5e']]], { sides: 6 }); m.box([0, 6.4, 0], [5.2, 0.5, 34], '#5a4f6c', '#a89cb0'); m.box([0, 11, 4], [3.8, 4.6, 8], '#7c7290', '#c8bcc4'); m.box([0, 17, 1], [3, 1.8, 4.6], '#3a3052', '#c8bcc4'); m.box([0, 23, 4], [0.4, 5, 0.4], '#3a3052'); m.box([0, 26, 4], [3, 0.3, 0.4], '#c8453f'); for (const z of [-24, -14, 22]) { m.box([0, 8.4, z], [2.4, 1.6, 2.8], '#6d6380', '#c8bcc4'); m.box([0, 9.2, z - 5], [0.4, 0.4, 3.4], '#3a3052'); } m.box([0, 7.2, 32], [4, 0.2, 4.2], '#c8453f', '#e8a04a'); return m.data; }
function fortress() { const m = new Mesh(); const c = ['#a5494f', '#5a2745']; m.hull([[-104, 1, 1, 0, '#e8a04a'], [-92, 13, 12, 0, ['#e8a04a', '#a85c38']], [-60, 25, 23, 0, c], [-16, 31, 28, 0, ['#c25a52', '#6b2d4c']], [34, 28, 26, 0, c], [78, 16, 15, 0, ['#c25a52', '#6b2d4c']], [98, 4, 4, 0, '#5a2745']], { sides: 12 });
  m.box([0, -31, -6], [9, 5, 34], '#3a2a4a', '#7c5a68'); m.box([0, -32, -42], [6, 3, 5], '#e8c060', '#e8c060'); m.both((s) => { m.plate([[s * 12, 0, 62], [s * 44, 2, 88], [s * 44, 2, 108], [s * 8, 0, 96]], 1, [0, 1, 0], '#e8a04a', '#a85c38'); m.plate([[0, s * 12, 62], [0, s * 40, 90], [0, s * 40, 108], [0, s * 8, 96]], 1, [1, 0, 0], '#e8a04a'); m.hull([[-26, 3, 3, -8, '#241a34'], [-22, 6, 6, -8, ['#7c5a68', '#3a2a4a']], [4, 6, 6, -8, ['#7c5a68', '#3a2a4a']], [14, 3, 3, -8, '#241a34']], { x: s * 42 }); m.plate([[s * 26, -4, -16], [s * 40, -8, -16], [s * 40, -8, -4], [s * 26, -4, -4]], 1, [0, 1, 0], '#5a2745'); for (const z of [-50, 0, 46]) m.box([s * 15, 19, z], [3.4, 3.4, 5], '#3a2a4a', '#c8bcc4'); }); return m.data; }
function rocket() { const m = new Mesh(); m.hull([[-4.4, 0.05, 0.05, 0, '#ffffff'], [-3.2, 0.5, 0.5, 0, '#e8543f'], [3, 0.5, 0.5, 0, ['#ffffff', '#b8aec8']], [3.6, 0.35, 0.35, 0, '#3a3052']], { sides: 6 }); m.both((s) => { m.plate([[0, 0, 1.4], [s * 1.7, 0, 3], [s * 1.7, 0, 3.8], [0, 0, 3.4]], 0.08, [0, 1, 0], '#8d839c'); m.plate([[0, 0, 1.4], [0, s * 1.7, 3], [0, s * 1.7, 3.8], [0, 0, 3.4]], 0.08, [1, 0, 0], '#8d839c'); }); return m.data; }
function crate(color) { const m = new Mesh(); m.box([0, 0, 0], [5, 5, 5], '#f4ead8', '#ffffff'); for (const [x, y, z] of [[0, 0, 5.2], [0, 0, -5.2]]) { m.box([x, y, z], [3.4, 1.1, 0.2], color); m.box([x, y, z], [1.1, 3.4, 0.2], color); } m.box([0, 5.2, 0], [3.4, 0.2, 1.1], color); m.box([0, 5.2, 0], [1.1, 0.2, 3.4], color); m.both((s) => { m.box([s * 5.2, 0, 0], [0.2, 1.1, 3.4], color); m.box([s * 5.2, 0, 0], [0.2, 3.4, 1.1], color); }); return m.data; }
export const MODELS = { me: () => hero(), fighter: () => jet(['#b48ac4', '#6a4c88', '#9a72b4', '#f0506a', '#ffd070'], { sweep: 9, span: 10.5, fins: 1, nose: 11 }), ace: () => jet(['#ff6a5c', '#94304c', '#e84c50', '#ffd257', '#3a2c4a'], { sweep: 3, span: 13.5, nose: 14 }), ship, boss: fortress, rocket, repair: () => crate('#2fae6a'), ammo: () => crate('#e8763a') };
