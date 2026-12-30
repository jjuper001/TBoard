// 직업 스킬 (더블 클릭): 전사 무적 대시 · 도적 점프 · 마법사 점멸가 기본이고, 캐릭터마다 다른 기술도 있다. DOM·네트워크 없음
// 여기는 움직임과 무적만. 피해 같은 효과는 skillfx.js. 숫자는 data.js의 CLASSES·SKILLS
// p.cool = 모두 다시 찰 때까지 남은 초(한 번에 SKILL_COOLDOWN), p.charges = 연달아 쓸 수 있는 횟수, p.act = 쓰는 중 { kind, t, dur, dist, dx, dy } (점멸는 바로 끝난다)
import { hold } from './wall.js?v=6f6a9b96';
import { CLASSES, SKILLS, SKILL_COOLDOWN, HEROES } from './data.js?v=6f6a9b96';

export const KINDS = ['dash', 'jump', 'blink', 'stay'];
const GRACE = 0.15; // 끝난 뒤 잠깐은 안 맞는다 (몬스터 위에 내려도 바로 맞지 않게, 기기 사이 지연도 덮는다)
export const skillOf = (hero) => SKILLS[HEROES[hero].skill] ?? CLASSES[HEROES[hero].cls].skill;

export const canUse = (p, slack = 0) => p.cool <= SKILL_COOLDOWN * ((p.charges ?? 1) - 1) + slack && !p.act && !p.down && !p.gone;
/** 달리던 방향으로 시작. own = 이 기기에서 움직이는 사람(남의 자리는 그 기기가 알려 준다). 생긴 일을 돌려준다 */
export function use(p, dx, dy, own = true, wall = null) {
  const { kind, dist, time, guard = 0 } = skillOf(p.hero); const l = Math.hypot(dx, dy);
  if (!(l > 0)) { dx = p.face; dy = 0; } else { dx /= l; dy /= l; }
  const from = { type: 'skill', pl: p.index, kind, x: p.x, y: p.y, dx, dy, arrive: false };
  p.cool += SKILL_COOLDOWN; p.guard = Math.max(p.guard ?? 0, guard);
  if (kind === 'stay') return [from];
  if (kind !== 'blink') { p.act = { kind, t: 0, dur: time, dist, dx, dy }; return [from]; }
  const to = { x: p.x + dx * dist, y: p.y + dy * dist }; if (wall?.on) hold(wall, to); // 점멸도 보스의 장벽은 못 넘는다
  if (own) Object.assign(p, to);
  return [from, { ...from, ...to, arrive: true }];
}
/** 시간 보내기. own이면 자리도 옮긴다 */
export function advance(p, dt, own) {
  if (p.cool > 0) p.cool = Math.max(0, p.cool - dt);
  if (p.ghost > 0) p.ghost = Math.max(0, p.ghost - dt);
  if (p.guard > 0) p.guard = p.down ? 0 : Math.max(0, p.guard - dt);
  const a = p.act; if (!a) return;
  if (p.down) { p.act = null; return; }
  const step = Math.min(dt, a.dur - a.t); a.t += dt;
  if (own) { p.x += a.dx * a.dist * step / a.dur; p.y += a.dy * a.dist * step / a.dur; }
  if (a.t >= a.dur - 1e-9) { p.act = null; p.ghost = GRACE; }
}
/** 지금 안 맞는가. shot = 날아오는 것(총알·투사체): 점프는 땅의 것만 피한다 */
export const dodges = (p, shot = false) => p.ghost > 0 || p.guard > 0 || p.act?.kind === 'dash' || (p.act?.kind === 'jump' && !shot);
