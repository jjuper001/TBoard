// 판마다의 쫄·미사일 모습과 고를 수 있는 비행기의 모습. 모형은 img/mdl의 foes·missiles·jet_*.mdl (TGame_Model이 만든 것). 규칙에는 영향이 없다. DOM 없음
const base = { raider: ['raider'], fighter: ['fighter'], ace: ['ace'], bomber: ['s7_bomber'], dart: ['s8_stinger'], tank: ['tank'], ship: ['gunboat'], boat: ['s2_speedboat'], mine: ['mine_air'], torpedo: ['torpedo'], lock: 'missile_homing', shot: 'missile_homing', drop: null };
const by = {
  1: {}, 2: { ship: ['s2_submarine', 'gunboat'], mine: ['mine_sea'], lock: 'missile_shark', shot: 'torpedo' }, 3: { raider: ['s6_wasp'], tank: ['s3_heavy_tank', 's3_howitzer', 'tank'], lock: 'missile_drill', drop: 'missile_ballistic' },
  4: { raider: ['raider'], tank: ['s4_missile_truck', 's4_flak'], bomber: ['s7_bomber'], lock: 'missile_cruise', drop: 'bomb_ice' }, 5: { raider: ['s5_drone'], tank: ['s5_hover_tank'], lock: 'missile_plasma', shot: 'missile_plasma', drop: 'bomb_shock' },
  6: { raider: ['s6_wasp'], tank: ['s3_heavy_tank', 's3_howitzer'], lock: 'missile_dragon', shot: 'missile_dragon', drop: 'bomb_cluster' }, 7: { raider: ['s6_wasp'], fighter: ['s7_gunship', 'fighter'], bomber: ['s7_bomber'], lock: 'missile_twin', shot: 'missile_twin', drop: 'bomb_drop' },
  8: { raider: ['raider', 's8_stinger'], tank: ['s8_walker'], fighter: ['s7_gunship'], lock: 'missile_heavy', drop: 'bomb_fire' }, 9: { raider: ['raider'], ship: ['s9_destroyer', 's9_battleship'], boat: ['s9_missile_boat', 's9_hovercraft'], mine: ['mine_sea'], lock: 'missile_shark', shot: 'torpedo' },
  10: { raider: ['s10_bat'], bomber: ['s10_bat'], dart: ['s8_stinger'], lock: 'missile_cluster', shot: 'missile_heavy', drop: 'bomb_gravity' }, 11: { raider: ['s11_saucer', 's10_bat'], bomber: ['s11_saucer'], dart: ['s8_stinger'], lock: 'missile_ballistic', shot: 'missile_plasma', drop: 'bomb_timer' },
};
export const skinOf = (id) => ({ ...base, ...(by[id] ?? {}) });
/** 쫄의 크기: 날개나 몸길이의 절반이 이만큼(칸)이 되게. 땅·물의 것은 멀어서 작게 보이므로 크게 */
export const REACH = { raider: 14.5, fighter: 18, ace: 23, bomber: 32, dart: 13, tank: 17, ship: 40, boat: 20, mine: 9.5, torpedo: 13 };
/** 쫄로 쓰지 않는 것: s6_lancer는 청록 날개가 샛별과 헷갈려 뺐다 (사용자 의견 2026-12-31 "플레이용 비행기를 쫄로 쓴거 같은데") */
/** 저절로 도는 딸린 부품: 이름 끝 → [어느 축, 빠르기] */
export const spinOf = (n) => (/_rotor|_ring/.test(n) && !n.includes('tail') ? ['y', n.includes('ring') ? 1.6 : 26] : /_prop|_fan/.test(n) ? ['z', 30] : n.includes('tail_rotor') ? ['x', 30] : /_turret|_gun|_launcher/.test(n) ? ['aim', 0] : null);
/** 비행기 쫄의 몸통 색(모형 그림에서 잰 것). 이 색만 편대마다 다른 색으로 칠하고 무늬와 엔진은 그대로 둔다 */
const BODY = { raider: [0.62, 0.41, 0.65], fighter: [0.46, 0.39, 0.71], ace: [0.77, 0.27, 0.29], s7_bomber: [0.57, 0.6, 0.39], s8_stinger: [0.89, 0.41, 0.39], s6_wasp: [0.92, 0.77, 0.31], s5_drone: [0.91, 0.62, 0.34], s7_gunship: [0.49, 0.62, 0.42], s10_bat: [0.38, 0.38, 0.44], s11_saucer: [0.6, 0.61, 0.68] };
/** 판마다 쫄의 색 한 벌: 한 계열의 차분한 색 셋. 편대마다 돌아가며 쓴다 (사용자 요청 "너무 알록달록하지 않고 세트끼리 비슷한 색으로"). 땅에 묻히지 않게 땅과 다른 계열로, 샛별과 헷갈리는 흰색·청록은 쓰지 않는다 */
const COATS = { 1: '#7a6cb0 #655c9a #8f78b4', 2: '#b8584c #9c4a4a #c47050', 3: '#5c74a8 #4c6094 #7080ac', 4: '#985068 #80486c #a85c60', 5: '#cc9450 #b87c48 #d4a868', 6: '#5868a4 #4c5890 #6c74b0', 7: '#7c8c4c #687c48 #949454', 8: '#8098c0 #7088b4 #94a4c4', 9: '#c47c4c #b06848 #d09058', 10: '#c86c78 #b45c70 #d08478', 11: '#d0a858 #bc9050 #dcb874' };
/** 이 모형을 몇 번째 편대의 색으로: { from 원래 몸통 색, to 칠할 색과 세기 }. 비행기가 아니면 없음 */
const coats = new Map(); export const coatOf = (id, model, squad = 0) => { const from = BODY[model]; const list = COATS[id]?.split(' '); if (!from || !list) return undefined; const color = list[squad % list.length]; const key = `${model}:${color}`; if (!coats.has(key)) coats.set(key, { from, to: [...[1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255), 1] }); return coats.get(key); };
export const CRAFT = ['star', 'hawk', 'bear', 'owl', 'swallow', 'phoenix'];
/** 뼈대 하나를 통째로 굳혀 게임 쪽 방향(앞 -z)의 모형으로. 불꽃 자리도 알려 준다 */
export function bake(rig, unit = 32.6, skip = null) { // skip = 따로 그릴 부품(도는 프로펠러)
  rig.pose(null, 0); const list = []; const jets = []; rig.nodes.forEach((o, i) => { const m = rig.world.subarray(i * 16, i * 16 + 16); if (o.n.startsWith('Jet_')) jets.push([-m[12] * unit, -m[14] * unit]); if (rig.gone[i] || !o.g || skip?.test(o.n)) return; const d = rig.mesh(i); for (let k = 0; k < d.length; k += 9) { const [x, y, z, a, b, c] = d.subarray(k, k + 6); d[k] = -(m[0] * x + m[4] * y + m[8] * z + m[12]) * unit; d[k + 1] = (m[1] * x + m[5] * y + m[9] * z + m[13]) * unit; d[k + 2] = -(m[2] * x + m[6] * y + m[10] * z + m[14]) * unit; d[k + 3] = -(m[0] * a + m[4] * b + m[8] * c); d[k + 4] = m[1] * a + m[5] * b + m[9] * c; d[k + 5] = -(m[2] * a + m[6] * b + m[10] * c); } list.push(d); });
  const data = new Float32Array(list.reduce((n, d) => n + d.length, 0)); let at = 0; for (const d of list) { data.set(d, at); at += d.length; } return { data, jets };
}
/** 부품 하나만 제자리에서 도는 모형으로 (bake와 같은 방향, 가운데가 0) */
export function spun(rig, i, unit = 32.6) { const d = rig.mesh(i); for (let k = 0; k < d.length; k += 9) { for (const q of [0, 2, 3, 5]) d[k + q] *= -1; for (let q = 0; q < 3; q++) d[k + q] *= unit; } return d; }
/** 모형 둘레의 테두리: 한 겹 부풀린 납작한 모습, 스스로 빛나는 색(+2) */
export function outline(d, grow, [r, g, b]) { const o = new Float32Array(d.length); for (let k = 0; k < d.length; k += 9) { const l = Math.hypot(d[k], d[k + 2]) || 1; const n = Math.hypot(d[k + 3], d[k + 5]); o[k] = d[k] + (n > 0.2 ? d[k + 3] / n : d[k] / l) * grow; o[k + 1] = d[k + 1] * 0.2; o[k + 2] = d[k + 2] + (n > 0.2 ? d[k + 5] / n : d[k + 2] / l) * grow; o[k + 4] = 1; o[k + 6] = r + 2; o[k + 7] = g + 2; o[k + 8] = b + 2; } return o; }
