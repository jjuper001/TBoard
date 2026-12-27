// 보스의 장벽 안에 머물게 하기: 걷기·대시·점프·점멸 모두 (규칙은 boss.js의 arena·runWall). DOM 없음
/** 장벽 밖으로 나갔으면 안쪽 끝으로 되돌린다. pad = 몸 반지름 */
export function hold(wall, p, pad = 9) {
  const dx = p.x - wall.x; const dy = p.y - wall.y; const d = Math.hypot(dx, dy); const far = wall.r - pad;
  if (d > far) { p.x = wall.x + (dx / d) * far; p.y = wall.y + (dy / d) * far; }
}
