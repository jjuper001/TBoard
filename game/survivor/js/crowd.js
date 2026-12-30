// 기술이 많아지면 이펙트를 옅게, 약한 기술은 안 보이게 (사용자 요청 2026-12-26). 보이는 것만 바꾸고 피해는 그대로. DOM 없음
import { FUSIONS } from './data.js?v=6f6a9b96';

/**
 * start = 무기 힘의 합이 이만큼 될 때까지는 그대로, full = 이만큼 더 커지면 가장 옅게. strong = 끝까지 보이는 센 무기의 수,
 * thin = 가장 옅을 때 모든 기술이 옅어지는 정도, gone = 약한 기술이 이보다 옅어지면 그리지 않는다, friend = 같이 하는 사람 하나가 더하는 힘(내 힘에 대한 비율)
 */
export const CROWD = { start: 18, full: 54, strong: 3, thin: 0.4, gone: 0.12, friend: 0.35 };
/** 합체하면 더해지는 것이 어느 무기의 모습인가 (weapons.js EXTRA) */
const EXTRA_LOOK = { burst: 'fire', storm: 'bolt', frost: 'ice', quake: 'hammer', blades: 'knife', venom: 'poison', rays: 'beam' };
const SHOT = { s_dart: 'wand', s_knife: 'knife', s_axe: 'axe', scythe: 'scythe', scythe2: 'scythe', book: 'book', book2: 'book', s_flame: 'fire', s_flame2: 'fire', s_ice: 'ice', s_arrow: 'bow', s_poison: 'bow', s_spear: 'spear', s_spirit: 'spirit', s_spirit2: 'spirit', mine: 'mine', mine2: 'mine' };

export const powerOf = (w) => (FUSIONS[w.id] ? 24 : w.level + (w.evolved ? 6 : 0));

/** 내 무기로 정하는 이펙트의 진하기. load 0 그대로 ~ 1 가장 많음, see 모든 기술의 배율, dim 약한 기술에 더 곱하는 배율(0이면 안 그림) */
export function crowdPlan(weapons = [], people = 1, pvp = false) {
  const list = weapons.map((w) => ({ w, n: powerOf(w) })).sort((a, b) => b.n - a.n);
  const sum = list.reduce((n, x) => n + x.n, 0) * (1 + CROWD.friend * (people - 1));
  const load = pvp ? 0 : Math.max(0, Math.min(1, (sum - CROWD.start) / CROWD.full)); // 겨루기는 상대의 기술이 곧 위험이라 그대로
  const strong = new Set(list.slice(0, CROWD.strong).flatMap(({ w }) => { const f = FUSIONS[w.id]; return f ? [...f.parts, EXTRA_LOOK[f.extra]] : [w.id]; }));
  const dim = 1 - load;
  return { load, see: 1 - CROWD.thin * load, dim: dim < CROWD.gone ? 0 : dim, strong };
}

const weak = (plan, ...looks) => plan.load > 0 && !looks.some((x) => plan.strong.has(x));
export const weakShot = (plan, b) => weak(plan, SHOT[b.sprite]);
export const weakZone = (plan, z) => weak(plan, z.look === 1 ? 'trail' : 'poison');
export const weakAura = (plan) => weak(plan, 'aura');
/** 보스의 공격(foe)·필살기·더블 클릭 기술·쓰러지는 모습은 약한 기술로 치지 않는다 */
export function weakFx(plan, f) {
  if (f.foe || f.self || f.keep) return false;
  if (f.type === 'slash') return weak(plan, 'whip');
  if (f.type === 'bolt' || f.type === 'beam') return weak(plan, f.type);
  if (f.type === 'boom') return weak(plan, 'fire', 'mine');
  if (f.type === 'wave' && f.tone === 1) return weak(plan, 'hammer');
  if (f.type === 'wave' && f.tone === 2) return weak(plan, 'ice');
  return false;
}
