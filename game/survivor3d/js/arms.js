// 날아가는 무기: 상자로 빚은 단검·도끼·낫·화살·창 (사용자 요청 2026-12-28 "발싸 되는 무기도 그려줘"). DOM·WebGL 없음
// 날아가는 것은 끝이 +x, 도는 것은 xy 면에서 돈다. 마법(불·얼음·독·혼령·마탄)은 fx의 그림이라 여기 없다
/** 게임의 그림 이름 → [무기, 도는 방법: fly 가는 쪽으로 · chop 세워서 빙글 · whirl 눕혀서 빙글, 크기] */
export const ARMS = { s_knife: ['knife', 'fly', 1.25], s_arrow: ['arrow', 'fly', 1.15], s_spear: ['spear', 'fly', 0.75], s_axe: ['axe', 'chop', 0.95], scythe: ['scythe', 'whirl', 0.95], scythe2: ['scythe2', 'whirl', 1.05] };
const STEEL = [0.74, 0.78, 0.86]; const SHINE = [0.97, 0.98, 1]; const DARK = [0.42, 0.45, 0.55]; const WOOD = [0.52, 0.31, 0.15]; const GOLD = [0.95, 0.74, 0.22]; const RED = [0.85, 0.16, 0.16];
const SHAPE = {
  knife: (b) => { [[0, 7, 2.3], [7, 9.6, 1.6], [9.6, 11.8, 0.8]].forEach(([x0, x1, h]) => { b(x0, x1, 0, h, 0.7, STEEL); b(x0, x1, -h, 0, 0.7, SHINE); }); b(0.5, 7, -0.3, 0.3, 1, DARK); b(-1.4, 0, -3.2, 3.2, 1.2, GOLD); b(-6.6, -1.4, -1.1, 1.1, 1, WOOD); b(-5, -4, -1.2, 1.2, 1.1, DARK); b(-3, -2.2, -1.2, 1.2, 1.1, DARK); b(-8, -6.6, -1.5, 1.5, 1.3, GOLD); },
  arrow: (b) => { b(-11, 8, -0.7, 0.7, 0.7, WOOD); [[8, 9.6, 2.4], [9.6, 11.4, 1.6], [11.4, 13.4, 0.8]].forEach(([x0, x1, h]) => { b(x0, x1, 0, h, 0.7, STEEL); b(x0, x1, -h, 0, 0.7, SHINE); }); b(7, 8, -1.2, 1.2, 1.2, GOLD); for (const [x, h] of [[-12, 2.4], [-10.4, 3], [-8.8, 2.4], [-7.2, 1.4]]) { b(x, x + 1.6, -h, h, 0.35, RED); b(x, x + 1.6, -0.35, 0.35, h, [1, 0.45, 0.35]); } },
  spear: (b) => { b(-24, 10, -0.9, 0.9, 0.9, WOOD); for (let x = -20; x < 6; x += 6) b(x, x + 1.4, -1.1, 1.1, 1.1, DARK); b(-26, -24, -1.4, 1.4, 1.4, GOLD); b(9, 11, -1.8, 1.8, 1.8, GOLD); b(5.5, 9, -2.2, 2.2, 2, RED); [[11, 13, 2.4], [13, 17, 3.6], [17, 20, 2.6], [20, 22.4, 1.6], [22.4, 24.6, 0.8]].forEach(([x0, x1, h]) => { b(x0, x1, 0, h, 0.8, STEEL); b(x0, x1, -h, 0, 0.8, SHINE); }); b(11, 20, -0.4, 0.4, 1.2, DARK); },
  axe: (b) => { b(-1.1, 1.1, -11, 9, 1.1, WOOD); b(-1.3, 1.3, -11.6, -10, 1.4, GOLD); for (let y = -8; y < -2; y += 2) b(-1.2, 1.2, y, y + 0.9, 1.2, DARK); b(-2, 2, 2.6, 8.4, 1.7, DARK); [[2, 4, 2.4], [4, 6, 3.4], [6, 8, 4.8]].forEach(([x0, x1, h]) => b(x0, x1, 5.5 - h, 5.5 + h, 0.9, STEEL)); b(8, 9.4, -0.2, 11.2, 0.5, SHINE); b(-3.6, -2, 4, 7, 1, STEEL); b(-5.4, -3.6, 4.8, 6.2, 0.7, STEEL); },
  scythe: (b, wood = WOOD, blade = STEEL, edge = SHINE, trim = DARK) => { b(-1, 1, -15, 11, 1, wood); for (const y of [-14, -5, 3]) b(-1.3, 1.3, y, y + 1.3, 1.3, trim); b(-2.2, 2.2, 9, 12, 1.6, trim); for (let i = 0; i < 9; i++) { const x = 1.5 + i * 1.9; const y = 11.6 - i * i * 0.2; const h = 3.6 - i * 0.34; b(x, x + 2, y - h * 0.45, y, 0.8, blade); b(x, x + 2, y - h, y - h * 0.45, 0.5, edge); } },
  scythe2: (b) => SHAPE.scythe(b, [0.6, 0.1, 0.14], [0.9, 0.2, 0.2], [1, 0.86, 0.8], GOLD),
};
/** 무기 하나의 입체 → { data 숫자 10개씩, count } */
export function forge(name) {
  const out = []; const quad = (a, b, c, d, color, n) => { for (const v of [a, b, c, a, c, d]) out.push(...v, ...color, ...n, 0); }; const mul = (c, k) => c.map((v) => v * k);
  SHAPE[name]((x0, x1, y0, y1, z, c) => { quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], c, [0, 0, 1]); quad([x1, y0, -z], [x0, y0, -z], [x0, y1, -z], [x1, y1, -z], c, [0, 0, -1]); quad([x1, y0, z], [x1, y0, -z], [x1, y1, -z], [x1, y1, z], mul(c, 0.85), [1, 0, 0]); quad([x0, y0, -z], [x0, y0, z], [x0, y1, z], [x0, y1, -z], mul(c, 0.85), [-1, 0, 0]); quad([x0, y1, z], [x1, y1, z], [x1, y1, -z], [x0, y1, -z], c, [0, 1, 0]); quad([x0, y0, -z], [x1, y0, -z], [x1, y0, z], [x0, y0, z], mul(c, 0.7), [0, -1, 0]); });
  return { data: new Float32Array(out), count: out.length / 10, hand: [0, 0] };
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
/** 놓는 틀. way = 도는 방법, rot = 게임의 각도(가는 쪽 또는 돈 만큼). 납작한 면이 늘 카메라 쪽으로 보이게 한다 */
export function hold(o, cam, way, rot, scale) {
  let x; let y; let z; const back = cam.dir.map((v) => -v);
  if (way === 'fly') { const d = [Math.cos(rot), 0, Math.sin(rot)]; const away = d[0] * cam.dir[0] + d[2] * cam.dir[2]; x = unit(d.map((v, i) => v + cam.upv[i] * away * 0.9)); /* 멀어지거나 다가올 때 끝만 보이지 않게 들어 준다 */ const eye = unit(back.map((v, i) => v + (i === 1 ? 0.35 : 0))); y = unit(cross(eye, x)); z = cross(x, y); }
  else { z = way === 'chop' ? unit(back.map((v, i) => v + cam.right[i] * 0.35)) : unit(back.map((v, i) => v * 0.55 + (i === 1 ? 0.8 : 0))); const u = unit(cross([0, 1, 0], z)); const a = Math.hypot(...cross([0, 1, 0], z)) < 1e-3 ? cam.right : u; const b = cross(z, a); x = a.map((v, i) => v * Math.cos(rot) - b[i] * Math.sin(rot)); y = a.map((v, i) => v * Math.sin(rot) + b[i] * Math.cos(rot)); }
  return { o, x: x.map((v) => v * scale), y: y.map((v) => v * scale), z: z.map((v) => v * scale) };
}
