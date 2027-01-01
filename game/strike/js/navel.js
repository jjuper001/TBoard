// 거미의 배꼽 장면(6판 1차·2차): 1인칭으로 거미 둘레를 자유롭게 날며 배 밑의 약점을 조준한다 (사용자 요청 2026-12-31). 자리와 맞히기의 셈만. DOM 없음
// 자리는 거미가 선 땅의 가운데가 0. p.x = 둘레를 따라 날아간 길이(끝없이 돌 수 있다), p.y = 높이(±DODGE.h)
import { BELLY, DODGE } from './data.js?v=b15cab59';
import { rotate } from './boss.js?v=b15cab59';
const mix = (a, b, k) => a + (b - a) * k; const high = (y) => (y + DODGE.h) / (DODGE.h * 2);
/** (x, y)로 날 때의 자리. in = 가운데 쪽으로 다가간 만큼 */
export const placeAt = (x, y, near = 0) => { const a = x / BELLY.R; const r = BELLY.R - near; return [Math.sin(a) * r, mix(BELLY.low, BELLY.high, high(y)), Math.cos(a) * r]; };
/** 그때 바라보는(조준하는) 곳: 거미의 한가운데 기둥에서 이 높이. 낮게 날면 낮은 곳을 본다 */
export const lookAt = (y) => [0, mix(...BELLY.aim, high(y)), 0];
/** 배꼽의 자리 (face = 거미가 보는 쪽) */
export const navelAt = (face) => { const [x, y, z] = rotate(BELLY.at.map((n) => n * BELLY.unit), face); return [x, y + BELLY.foot * BELLY.unit, z]; };
/** 조준한 곳이 배꼽에서 얼마나 벗어났나: { dx 옆, dy 위아래, on 맞았나 } */
export const offBy = (x, y, face, more = 1) => { const a = x / BELLY.R; const [nx, ny, nz] = navelAt(face); const dx = nx * Math.cos(a) - nz * Math.sin(a); const dy = ny - lookAt(y)[1]; return { dx, dy, on: Math.abs(dx) < BELLY.reach[0] * more && Math.abs(dy) < BELLY.reach[1] * more }; };
/** 배꼽을 정면으로 맞힐 수 있는 높이 */
export const bestY = () => ((navelAt(0)[1] - BELLY.aim[0]) / (BELLY.aim[1] - BELLY.aim[0])) * DODGE.h * 2 - DODGE.h;
