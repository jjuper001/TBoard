// 규칙(rules.js)을 1945 FF의 그리기(skies/js/render.js)에 맞춰 옮긴다: 화면 자리 → 세상 자리, 보스 부품, 이펙트, 3D로 바뀌는 카메라. 규칙은 읽기만 한다
import { Camera, basis } from '../../skies/js/camera.js?v=c8ab79b4';
import { RAMP } from '../../skies/js/gl.js?v=c8ab79b4';
import { FX } from '../../survivor3d/js/fxsheet.js?v=c8ab79b4';
import { ALT, EYE, FIELD, FOES, IRONWING, DRAGON, DODGE, STRAFE, SPOUT, BOMB, EVADE, LOCK, INTRO } from './data.js?v=c8ab79b4';
import { PROPS, cloudMesh, scenery } from './sea.js?v=c8ab79b4';
import { ironwing, raider, tank } from './jets.js?v=c8ab79b4';
import { Mesh } from '../../skies/js/models.js?v=c8ab79b4';
import { starfighter, STAR_JETS } from './star.js?v=c8ab79b4';
export const light = (hex, k) => `#${[1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (255 - v) * k).toString(16).padStart(2, '0'); }).join('')}`;
const mix = (a, b, k) => a + (b - a) * k; const smooth = (k) => k * k * (3 - 2 * k); const COLOR = { red: [1, 0.32, 0.42], blue: [0.3, 0.72, 1], amber: [0.86, 0.42, 1] }; const SMALL = 0.72; const NEAR = 1; /* 우리 비행기의 크기: 위에서 볼 때 · 3D에서 (사용자 요청 2026-12-30 "1/2 로", 전에는 1.45) */ const BACK = 150; // 3D에서 카메라와 나 사이
/** 위에서 보다가 나의 뒤로 내려가는 카메라 */
export class StrikeCamera extends Camera {
  constructor() { super('top'); this.k = 0; this.least = 150; }
  goal(p, land, aspect) {
    if (this.side) return this.beside(aspect); const { x, z, px, py, base = ALT } = this.at ?? { x: 0, z: 0, px: 0, py: 0 }; const top = { e: [x, ALT + EYE, z], r: [1, 0, 0], u: [0, 0, -1], f: [0, -1, 0], fov: 2 * Math.atan(this.high(aspect) / EYE) }; const k = smooth(this.k); if (!k) return top; const a = k * (Math.PI / 2 - 0.17); // 아래를 보다가 앞을 본다
    const f = [0, -Math.cos(a), -Math.sin(a)]; const y = Math.max((DODGE.w + 8) / aspect, DODGE.h + 20) / BACK; return { e: [x + px * 0.45 * k, mix(ALT + EYE, base + 31 + py * 0.5, k), z + mix(0, BACK, k)], r: [1, 0, 0], u: [0, Math.sin(a), -Math.cos(a)], f, fov: mix(top.fov, 2 * Math.atan(y), k) };
  }
  /** 출격 장면: 비행기 옆 뒤에서 해가 비치는 물 쪽을 보다가 위로 올라간다. side = { b 1 옆 → 0 위, p 비행기 자리, x, z 위에서 볼 때의 가운데, t } */
  beside(aspect) {
    const { b, p, x, z, t } = this.side; const wide = Math.min(1, aspect); const yaw = -0.86 * b; const down = mix(Math.PI / 2, 0.1, b); const c = Math.cos(down); const s = Math.sin(down); const f = [Math.sin(yaw) * c, -s, -Math.cos(yaw) * c]; const r = [Math.cos(yaw), 0, Math.sin(yaw)]; const u = [Math.sin(yaw) * s, c, -Math.cos(yaw) * s]; const far = mix(EYE, 96 + t * 4, b); const to = [x, ALT, z].map((v, i) => mix(v, p[i] + (u[i] * 12 - r[i] * 5) * b, Math.min(1, b * 1.6))); const e = to.map((v, i) => v - f[i] * far); // 올라가는 동안에도 비행기가 화면에 남는다
    return { e, r, u, f, fov: mix(2 * Math.atan(this.high(aspect) / EYE), 0.95 - wide * 0.1, b) };
  }
  /** 화면 높이의 절반이 몇 칸인가: 좁은 화면이면 너비에 맞춘다 */
  high(aspect) { return Math.max(FIELD.w / aspect, this.least); }
}
const crate = (letter, color) => { const list = []; const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255); const box = (x, y, z, w, h, d, c) => { const C = rgb(c); const p = (i, j, k) => [x + (i ? w : -w), y + (j ? h : -h), z + (k ? d : -d)]; for (const [n, q] of [[[0, 1, 0], [p(0, 1, 1), p(1, 1, 1), p(1, 1, 0), p(0, 1, 0)]], [[0, 0, 1], [p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1)]], [[0, 0, -1], [p(1, 0, 0), p(0, 0, 0), p(0, 1, 0), p(1, 1, 0)]], [[1, 0, 0], [p(1, 0, 1), p(1, 0, 0), p(1, 1, 0), p(1, 1, 1)]], [[-1, 0, 0], [p(0, 0, 0), p(0, 0, 1), p(0, 1, 1), p(0, 1, 0)]]]) for (const i of [0, 1, 2, 0, 2, 3]) list.push(...q[i], ...n, ...C.map((v) => v + (c === '#ffffff' ? 2 : 0))); }; box(0, 0, 0, 6, 3, 6, '#fff0c8'); box(0, 1, 0, 5, 2.8, 5, color); letter.forEach((row, j) => [...row].forEach((v, i) => { if (v === '#') box((i - 1.5) * 1.7, 4, (j - 2) * 1.7, 0.87, 0.5, 0.87, '#ffffff'); })); return new Float32Array(list); };
export const ITEMS = { power: crate(['###.', '#..#', '###.', '#...', '#...'], '#e8482f'), bomb: crate(['###.', '#..#', '###.', '#..#', '###.'], '#2f7ae8'), evade: crate(['####', '#...', '###.', '#...', '####'], '#1f9d55') };

/** 낙하산: 위에서 보면 색이 번갈아 나오는 둥근 우산 */
const chute = (color) => { const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255); const [A, B] = [rgb(color), rgb('#ffffff')]; const list = []; const N = 12; const at = (i, r, y) => { const a = (i / N) * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; }; for (let i = 0; i < N; i++) { const c = i % 2 ? A : B; const m = ((i + 0.5) / N) * Math.PI * 2; const n = [Math.cos(m) * 0.4, 0.92, Math.sin(m) * 0.4]; for (const q of [[0, 7, 0], at(i + 1, 7, 5), at(i, 7, 5), at(i, 7, 5), at(i + 1, 7, 5), at(i + 1, 11.5, 0), at(i, 7, 5), at(i + 1, 11.5, 0), at(i, 11.5, 0)]) list.push(...q, ...n, ...c); } return new Float32Array(list); };
/** 대형 폭탄: 통통한 몸통, 붉은 코, 노란 띠, 꼬리날개 넷 */
const bigbomb = () => { const m = new Mesh(); m.hull([[-11, 0.2, 0.2, 0, '#e8432f'], [-9.4, 2.3, 2.3, 0, '#e8432f'], [-7, 3.7, 3.7, 0, '#d63a2c'], [-6.2, 3.95, 3.95, 0, '#ffcf4a'], [-5, 4.1, 4.1, 0, '#4b5468'], [2, 4.1, 4.1, 0, '#5f6a82'], [3.2, 3.9, 3.9, 0, '#ffcf4a'], [6.5, 2.6, 2.6, 0, '#4b5468'], [10, 1.3, 1.3, 0, '#39405a']], { sides: 12 }); for (const s of [-1, 1]) { m.plate([[0, 0, 5], [s * 5.4, 0, 9], [s * 5.4, 0, 12.5], [0, 0, 11]], 0.3, [0, 1, 0], '#8d97b0'); m.plate([[0, 0, 5], [0, s * 5.4, 9], [0, s * 5.4, 12.5], [0, 0, 11]], 0.3, [1, 0, 0], '#8d97b0'); } return m.data; };
/** 공중제비: 하늘로 솟았다가 뒤집혀 돌아온다. 카메라 쪽으로 다가와서 커 보인다 */
const SOAR = 78; export const looping = (p) => { if (p.loop === null || p.loop === undefined) return { up: 0, ahead: 0, turn: 0 }; const k = Math.min(1, p.loop / BOMB.loop); const a = (k * k * (3 - 2 * k) * 0.6 + k * 0.4) * Math.PI * 2; return { up: (1 - Math.cos(a)) * SOAR, ahead: Math.sin(a) * 34, turn: a }; };
/** 회피 기동: 한 바퀴 구른다 */
const spin = (p) => (p.roll === null || p.roll === undefined ? 0 : p.side * Math.PI * 2 * Math.min(1, p.roll / EVADE.time));
export class Scene {
  constructor(renderer) { this.r = renderer; renderer.camera = new StrikeCamera(); renderer.rim = 420; renderer.wisp = 0.38; renderer.clean = true; this.sprites = []; this.time = 0; this.sets = {}; renderer.add({ name: 'item-power', data: ITEMS.power, brush: 0 }); renderer.add({ name: 'item-bomb', data: ITEMS.bomb, brush: 0 }); renderer.add({ name: 'item-evade', data: ITEMS.evade, brush: 0 }); renderer.add({ name: 'bigbomb', data: bigbomb(), brush: 0 }); renderer.add({ name: 'star', data: starfighter(), brush: 0 }); renderer.add({ name: 'raider', data: raider(), brush: 0 }); renderer.add({ name: 'tank', data: tank(), brush: 0.3 }); renderer.add({ name: 'plainwing', data: ironwing(), brush: 0.16 }); }
  /** 여럿이면 저마다의 색으로 칠한 비행기와 낙하산. 비면 혼자 */
  setCrew(colors) { this.colors = colors.map((c) => light(c, 0.12)); this.colors.forEach((c, i) => { this.r.add({ name: `star${i}`, data: starfighter(c), brush: 0 }); this.r.add({ name: `chute${i}`, data: chute(c), brush: 0 }); }); }
  /** 비행기 모형의 이름 */
  jet(i) { return this.colors?.length > 1 ? `star${i}` : 'star'; }
  reset() { this.sprites = []; this.r.reset(); this.r.camera.k = 0; this.smoke = 0; }
  /** 보스 모형: 부품마다 하나씩. 회전할 수 있게 저마다의 중심으로 옮겨 둔다 */
  setBoss(foe, { parts, pictures }) { const set = this.sets[foe] = { parts: {}, body: [] }; const own = new Set((foe === 'dragon' ? DRAGON : IRONWING).parts.map((p) => p.id)); for (const p of parts) { const d = p.data; for (let i = 0; i < d.length; i += 9) for (let k = 0; k < 3; k++) d[i + k] -= p.pivot[k]; const name = `${foe}-${p.name}`; if (!p.hidden && !own.has(p.name) && !p.name.startsWith('Flame_')) set.body.push(p.name); this.r.add({ name, data: d, pic: pictures[0], brush: 0 }); set.parts[p.name] = { name, pivot: p.pivot, hidden: p.hidden }; } }
  /** 판을 바꾼다: 땅과 색, 바다 판이면 풍경 모형 */
  setStage(plan, land) { this.plan = plan; if (this.r.land !== land) this.r.restyle(land, plan.look); if (plan.scenery && !this.props) { this.props = {}; for (const [k, p] of Object.entries(PROPS)) this.setProp(k, p.data()); for (let i = 0; i < 3; i++) this.r.add({ name: `cloud${i}`, data: cloudMesh(i + 1), brush: 0 }); } }
  /** 풍경 모형 하나. GLB를 받으면 같은 이름으로 갈아 끼운다 */
  setProp(k, data, pic) { this.r.add({ name: `prop-${k}`, data, pic, brush: 0 }); (this.props ??= {})[k] = true; }
  /** 3D에서 나는 높이: 바다의 보스면 물 가까이 */
  get base() { return this.s.boss?.data.water ? STRAFE.base : ALT; }
  get parts() { return this.sets[this.s?.plan.foe]?.parts; }
  k() { return smooth(this.s.k3); }
  /** 화면 자리 → 세상 자리 */
  world(u, v, y = ALT) { const { cam } = this.s; const k = y === ALT ? 1 : (EYE + ALT - y) / EYE; return [cam.x + u * k, y, cam.z - v * k]; }
  boss() { const { s } = this; const b = s.boss; const k = this.k(); if (b.data.water) { const a = this.world(b.u, b.v, 0); const r = s.round; const y = -(b.deep ?? 0) + Math.sin(this.time * 1.2) * 1.2; return { c: [mix(a[0], s.cam.x + (r ? Math.sin(r.t * 0.5) * STRAFE.drift : 0), k), y, mix(a[2], s.cam.z - STRAFE.far, k)], b: basis(Math.PI + (r?.side === 'R' ? -1 : 1) * (Math.PI / 2) * k, Math.sin(this.time * 0.9) * 0.012 + (b.deep ?? 0) * 0.008, b.bank) }; } const a = this.world(b.u, b.v, ALT); return { c: [mix(a[0], s.cam.x + b.u * 0.8, k), mix(ALT, ALT + 62 + Math.sin(b.t * 1.3) * 4, k), mix(a[2], s.cam.z - DODGE.far, k)], b: basis(Math.PI, b.dead ? -Math.min(0.5, (4.2 - s.left) * 0.1) : 0, b.bank * (k > 0.5 ? 1.6 : 1)) }; }
  spot(B, [x, y, z]) { return [0, 1, 2].map((i) => B.c[i] + B.b.r[i] * x + B.b.u[i] * y - B.b.f[i] * z); }
  fx(name, at, scale = 0.25, o = {}) { if (FX[name] && FX[name].s === 0 && this.sprites.length < 60) this.sprites.push({ f: FX[name], at, scale, age: 0, fps: 18, rot: 0, ...o }); }

  /** 생긴 일 → 폭발과 그림 이펙트 */
  take(events) {
    const { r, s } = this; const at = (e) => (this.k() > 0.5 && e.id && this.parts?.[e.id] ? this.spot(this.boss(), this.parts[e.id].pivot) : this.k() > 0.5 && s.boss ? this.spot(this.boss(), [-(e.u - s.boss.u), 6, e.v - s.boss.v]) : this.world(e.u, e.v, e.y ?? ALT)); const boom = (q, size, water) => r.boom({ x: q[0], y: q[1], z: q[2], size, water, calm: true });
    for (const e of events) {
      if (e.type === 'boom') { const q = at(e); boom(q, e.size * (e.y !== undefined && e.y !== null ? 1.4 : 1), e.water); if (e.size >= 0.6) this.fx(e.size > 1 ? 'blast' : 'boom', q, 0.24 + e.size * 0.12, { fps: 20 }); }
      else if (e.type === 'boom3') { const q = [s.cam.x + e.x, this.base + e.y, s.cam.z - (e.d ?? 0)]; if (e.past) this.fx('spark', [q[0], q[1], q[2] + 6], 0.2); else boom(q, e.size); }
      else if (e.type === 'hit3') { if (Math.random() < 0.5) this.fx('spark', [s.cam.x + e.x, this.base + e.y, s.cam.z - e.d + 30], 0.24, { fps: 30 }); }
      else if (e.type === 'spout') { const q = this.world(e.u, e.v, ALT - 14); this.fx('splash', q, 0.5, { fps: 14 }); r.ring(...q, 34, 0.6, null, [0.85, 1, 1], 0.12); for (let i = 0; i < 12; i++) { const a = Math.random() * 6.3; const d = Math.random() * 9; r.puff(q[0] + Math.cos(a) * d, q[1], q[2] + Math.sin(a) * d, 3 + Math.random() * 4, 0.55 + Math.random() * 0.4, 'water', { v: [Math.cos(a) * 30, 18, Math.sin(a) * 30], grow: 1.4 }); } }
      else if (e.type === 'hit') { if (Math.random() < 0.35) this.fx('spark', at(e), 0.16, { fps: 30, rot: Math.random() * 6 }); }
      else if (e.type === 'break') { const q = at(e); this.fx('crit', q, 0.34); this.fx(e.kind === 'engine' ? 'blast' : 'boom', q, 0.36, { fps: 16 }); r.camera.shake = Math.max(r.camera.shake, 0.55); }
      else if (e.type === 'graze') { this.fx('zap', this.me(s.players[e.pl] ?? s.p), 0.12, { fps: 30 }); }
      else if (e.type === 'kill' && ['ace', 'ship', 'fighter'].includes(e.kind)) r.camera.shake = Math.max(r.camera.shake, e.kind === 'fighter' ? 0.4 : 0.7);
      else if (e.type === 'fade') { if (Math.random() < 0.6) this.fx('zap', at(e), 0.13, { fps: 26 }); }
      else if (e.type === 'bomb') { const q = at(e); r.ring(...q, 250, 0.5, null, [1, 0.72, 0.3], 0.07); r.ring(...q, 180, 0.4, null, [1, 0.96, 0.8], 0.05, 0.05); boom(q, 2.3); this.fx('blast', q, 1.15, { fps: 15 }); for (let i = 0; i < 9; i++) { const a = i * 2.4; const d = 38 + i * 9; const w = this.world(e.u + Math.cos(a) * d, e.v + Math.sin(a) * d * 1.1); this.fx(i % 3 ? 'boom' : 'blast', w, 0.5 + (i % 3) * 0.08, { wait: 0.06 + i * 0.05, fps: 18 }); if (i % 2 === 0) r.later.push({ wait: 0.1 + i * 0.06, x: w[0], y: w[1], z: w[2], size: 0.9, calm: true }); } r.camera.shake = 1; }
      else if (e.type === 'loop') { const q = this.me(s.players[e.pl] ?? s.p); r.ring(...q, 40, 0.4, null, [1, 0.9, 0.6], 0.14); for (let i = 0; i < 8; i++) r.puff(q[0] + (Math.random() - 0.5) * 12, q[1] - 6, q[2] + 8 + Math.random() * 10, 3, 0.5, 'smoke', { v: [0, 0, 40], grow: 1.6 }); }
      else if (e.type === 'evade') { const q = this.me(s.players[e.pl] ?? s.p); r.ring(...q, 26, 0.35, null, [0.7, 1, 0.8], 0.16); for (let i = 0; i < 6; i++) r.puff(q[0] - e.side * i * 3, q[1] - 2, q[2] + (Math.random() - 0.5) * 8, 2.2, 0.35, 'smoke', { v: [-e.side * 30, 0, 20], grow: 1.4 }); }
      else if (e.type === 'glint') this.fx('stars', at(e), 0.3, { fps: 14 });
      else if (e.type === 'pick') { this.fx('collect', at(e), 0.42, { fps: 18 }); r.ring(...at(e), 26, 0.45, null, { power: [1, 0.6, 0.4], bomb: [0.5, 0.75, 1], evade: [0.5, 1, 0.65] }[e.kind], 0.2); }
      else if (e.type === 'hurt' || e.type === 'down') { const p = s.players[e.pl] ?? s.p; const q = p.down && this.k() < 0.5 ? at(e) : this.me(p); boom(q, e.type === 'down' ? 1.2 : 0.5); if (p === s.p) { r.camera.shake = 0.9; r.flash = 1; } }
      else if (e.type === 'rescue') { const q = at(e); this.fx('level', q, 0.34, { fps: 18 }); r.ring(...q, 60, 0.6, null, [1, 0.9, 0.5], 0.2); }
      else if (e.type === 'three' || e.type === 'back') { r.puffs = []; r.blasts = []; r.bits = []; r.tails.clear(); const q = this.me(); r.ring(...q, 90, 0.8, null, [1, 0.9, 0.6], 0.14); }
    }
  }
  me(p = this.s.p) { const { s } = this; const k = this.k(); const o = looping(p); const a = this.world(p.u, p.v + o.ahead, ALT + o.up); /* 높이 올라가도 화면에서는 제자리 가까이 */ return [mix(a[0], s.cam.x + p.x, k), mix(a[1], this.base + p.y, k), mix(a[2], s.cam.z, k)]; }

  /** 한 장 그리기 */
  draw(s, dt) {
    this.s = s; const { r } = this; this.time += dt; const cam = r.camera; const p = s.p; const k = this.k(); const q = this.me(); cam.k = s.k3; cam.at = { x: s.cam.x, z: s.cam.z, px: p.x, py: p.y, base: this.base }; const lead = s.intro > 0 ? smooth(Math.min(1, s.intro / INTRO.rise)) : 0; cam.side = lead ? { b: lead, p: q, x: s.cam.x, z: s.cam.z, t: Math.max(0, INTRO.time - s.intro) } : null; cam.view = s.k3 < 0.5 && lead < 0.5 ? 'top' : 'back'; cam.blend = 1; if (dt > 0) r.trail = s.k3 > 0.9 || lead > 0.9 ? Math.max(2, Math.round(0.2 / dt)) : 0; // 날개 뒤 흰 줄은 0.2초어치만(장면 수로 정하면 느린 기기에서 화면 끝까지 뻗는다)
   
    const blink = p.safe > 0 && p.loop === null && !s.intro && !s.over && s.t % 0.16 < 0.06 && s.k3 === 0; const me = { x: q[0], y: q[1], z: q[2], yaw: 0, pitch: p.pitch + looping(p).turn, bank: p.bank + spin(p), roll: 0, rollDir: 1, speed: 115, hp: 100, hurt: p.hurt > 0.35 ? 0.3 : 0, gone: s.over || p.down || blink, jet: this.jet(p.i), size: mix(SMALL, NEAR, Math.max(k, lead)), fill: p.loop === null ? 0.3 * Math.max(k, lead) : 0.34, jets: STAR_JETS.map(([x, z]) => [x * mix(SMALL, NEAR, k), z * mix(SMALL, NEAR, k), mix(0.75, 1, k)]), shooting: false, boosting: s.k3 > 0.5 || lead > 0 };
    const sky = { p: me, foes: [], missiles: [], items: [], bullets: [], shots: [], extra: [], orbs: [], lines: [], marks: [], sprites: [], over: s.over, land: s.land }; if (s.plan.scenery) this.sea(sky, s, k);
    if (s.players.length > 1) this.friends(sky, s, k); for (const f of s.foes) { if (f.delay > 0) continue; const g = f.path === 'ground'; const w = this.world(f.u, f.v, g ? f.y + (f.kind === 'ship' || f.kind === 'boat' ? 0 : 1) : ALT); sky.extra.push({ model: f.kind === 'boat' ? 'ship' : f.kind, x: w[0], y: w[1], z: w[2], yaw: f.yaw, bank: f.bank, scale: FOES[f.kind].size, white: f.flash > 0 ? 0.45 : 0 }); }
    for (const o of s.items) { const w = this.world(o.u, o.v); sky.extra.push({ model: `item-${o.kind}`, x: w[0], y: w[1], z: w[2], yaw: Math.sin(this.time * 2 + o.id) * 0.35, scale: 1 + Math.sin(this.time * 6) * 0.05 }); }
    const line = (a, b, w, c, e = 1) => sky.lines.push([...a, w, ...b, w * e, ...c, 1]); for (const o of s.shots) { const a = this.world(o.u, o.v); const b = this.world(o.u - o.du * 0.02, o.v - o.dv * 0.02); if (o.by !== s.index) { line(a, b, 1.5, this.tint[o.by] ?? [0.2, 0.6, 0.7], 0.4); continue; } line(a, b, 2.5, [1, 0.52, 0.12], 0.8); line(a, b, 1.35, [1, 0.95, 0.6], 0.8); }
    for (const [list, mine] of [[s.rockets, true], [s.missiles, false]]) for (const m of list) { const w = this.world(m.u, m.v); sky.missiles.push({ id: m.id, mine, x: w[0], y: w[1], z: w[2], d: [Math.sin(m.a), 0, -Math.cos(m.a)] }); }
    if (k < 0.4 && !lead) { this.wind(line, s); this.alarms(sky, s, line); } for (const o of s.heavy) this.falling(sky, o); const beat = 1 + Math.sin(this.time * 14) * 0.08; for (const b of s.bullets) { const w = this.world(b.u, b.v); sky.orbs.push({ x: w[0], y: w[1], z: w[2], r: b.r * beat, color: COLOR[b.color] }); }
    for (const o of s.spouts) { if (o.t < 0 || o.t > SPOUT.warn) continue; const e = o.t / SPOUT.warn; const w = this.world(o.u, o.v); const c = e > 0.6 ? [1, 0.35, 0.3] : [0.75, 0.97, 1]; sky.marks.push({ x: w[0], y: w[1], z: w[2], r: o.r, color: c, thick: 0.13 }, { x: w[0], y: w[1], z: w[2], r: o.r * (1.9 - e * 0.9), color: c, thick: 0.07 }); }
    if (s.boss) this.wing(sky, s, dt); this.threats(sky, s); if (s.three && s.round.how !== 'strafe') for (const q of s.beams) { const f = (d) => { const e = Math.min(1, Math.max(0, d / s.round.far)); return [s.cam.x + q.x0 + (q.tx - q.x0) * e, this.base + q.y0 + (q.ty - q.y0) * e, s.cam.z - d]; }; line(f(q.d), f(q.d - 24), 1.5, [1, 0.52, 0.12], 0.8); line(f(q.d), f(q.d - 24), 0.8, [1, 0.95, 0.6], 0.8); } if (s.round?.how === 'strafe' && s.k3 > 0.9) this.ports(sky, s, line);
    for (const o of this.sprites) { if (o.wait > 0) { o.wait -= dt; continue; } o.age += dt; const i = Math.floor(o.age * o.fps); const { f } = o; if (i >= f.n) { o.done = true; continue; } const c = o.scale; const [ax, ay] = f.at[i]; sky.sprites.push([...o.at, o.rot, (o.rot || o.mid !== false ? -f.w / 2 : -f.ox) * c, (o.rot || o.mid !== false ? f.h / 2 : f.oy) * c, f.w * c, f.h * c, ax, ay, f.w, f.h]); } this.sprites = this.sprites.filter((o) => !o.done);
    r.draw(sky, dt);
  }
  /** 친구의 비행기와 낙하산 */
  friends(sky, s, k) {
    this.tint = this.colors.map((c) => [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) * 0.85));
    for (const p of s.players) {
      const c = p.chute; if (c && c.t >= 0 && k < 0.5) { const w = this.world(c.u, c.v); sky.extra.push({ model: `chute${p.i}`, x: w[0], y: w[1] + 4, z: w[2], yaw: Math.sin(this.time * 1.3) * 0.5, scale: 1.05 + Math.sin(this.time * 3) * 0.05, fill: 0.1 }); }
      if (p === s.p || p.down || s.over || (p.safe > 0 && p.loop === null && !s.intro && s.t % 0.16 < 0.06 && s.k3 === 0)) continue; const q = this.me(p); sky.extra.push({ model: this.jet(p.i), x: q[0], y: q[1] - 1, z: q[2] - k * 14, b: basis(0, p.pitch + looping(p).turn, p.bank + spin(p)), scale: mix(SMALL, 0.85, k), fill: p.loop === null ? 0.3 * k : 0.34, white: p.hurt > 0.25 ? 0.4 : 0, flames: STAR_JETS.map(([x, z]) => [x * mix(SMALL, 0.85, k), z * mix(SMALL, 0.85, k), 0.75]) });
    }
  }
  /** 유도 미사일: 쏘기 전의 반짝임(하얀 별)과 나를 조여 오는 붉은 고리 */
  alarms(sky, s, line) {
    for (const g of s.glints) { const e = Math.min(1, g.t / LOCK.glint); const l = 9 + 15 * Math.abs(Math.sin(g.t * 13)); for (const [a, n] of [[0, 1], [Math.PI / 2, 1], [Math.PI / 4, 0.5], [-Math.PI / 4, 0.5]]) { const x = Math.cos(a) * l * n; const y = Math.sin(a) * l * n; line(this.world(g.o.u - x, g.o.v - y, ALT + 12), this.world(g.o.u + x, g.o.v + y, ALT + 12), 1.9, [1, 1, 0.92]); } const w = this.world(g.o.u, g.o.v, ALT + 12); sky.marks.push({ x: w[0], y: w[1], z: w[2], r: 26 - e * 14, color: [1, 0.35, 0.3], thick: 0.12 }); }
    if (s.p.down || s.over) return; let near = 1e9; for (const m of s.missiles) if (m.who === s.index && !m.lost) near = Math.min(near, Math.hypot(m.u - s.p.u, m.v - s.p.v)); if (near > 400) return; const hot = near < EVADE.near; const w = this.me(); sky.marks.push({ x: w[0], y: w[1], z: w[2], r: 13 + Math.min(60, near * 0.3), color: hot ? [1, 0.2, 0.2] : [1, 0.62, 0.3], thick: hot ? 0.16 : 0.08 }); if (hot) sky.marks.push({ x: w[0], y: w[1], z: w[2], r: 13, color: [1, 0.2, 0.2], thick: 0.2 });
  }
  /** 떨어지는 대형 폭탄과 떨어질 자리 */
  falling(sky, o) { const e = Math.min(1, o.t / BOMB.fall); const y = mix(ALT + SOAR * 2, ALT - 30, e * e); const w = this.world(mix(o.u0, o.u, e), mix(o.v0, o.v, e), y); sky.extra.push({ model: 'bigbomb', x: w[0], y, z: w[2], b: basis(0, -mix(0.1, 1.15, e), this.time * 5), scale: 1.5, fill: 0.12 }); const t = this.world(o.u, o.v); sky.marks.push({ x: t[0], y: t[1], z: t[2], r: 64 * (1.5 - e * 0.5), color: [1, 0.82, 0.35], thick: 0.06 }, { x: t[0], y: t[1], z: t[2], r: 18, color: [1, 0.45, 0.25], thick: 0.14 }); }
  /** 스쳐 지나가는 바람: 빠르게 난다는 느낌. 총알과 헷갈리지 않게 가늘고 우리 비행기보다 아래 */
  wind(line, s) { const L = s.H * 2 + 120; for (let i = 0; i < 9; i++) { const fast = 520 + ((i * 97) % 5) * 90; const v = s.H + 60 - ((this.time * fast * (0.6 + s.pace / 270) + i * 211) % L); const u = (((i * 73) % 188) - 94) * 1.02; const a = this.world(u, v, ALT - 40); line(a, this.world(u, v + 18 + (i % 3) * 9, ALT - 40), 0.42, [0.8, 0.88, 0.96], 0.2); } }
  /** 철익: 멀쩡한 부품과 부서진 짝을 골라 그린다 */
  wing(sky, s, dt) {
    const b = s.boss; const B = this.boss(); if (b.dead && s.left < 0.9) return; const put = (name, white = 0, yaw = 0, grow = 1) => { const m = this.parts?.[name]; if (!m) return; const w = this.spot(B, m.pivot); let { r, u, f } = B.b; if (yaw) { const c = Math.cos(yaw); const n = Math.sin(yaw); [r, f] = [r.map((v, i) => v * c + f[i] * -n), f.map((v, i) => v * c + r[i] * n)]; } sky.extra.push({ model: m.name, x: w[0], y: w[1], z: w[2], b: { r, u, f }, scale: grow, white, fill: 0.16 * this.k() }); };
    const { data } = b; if (!this.parts) { sky.extra.push({ model: 'plainwing', x: B.c[0], y: B.c[1], z: B.c[2], b: B.b, white: b.flash > 0 ? 0.15 : 0 }); return; }
    const stun = b.stun > 0 && s.k3 === 0 ? 0.12 + Math.sin(this.time * 18) * 0.12 : 0; for (const n of this.sets[s.plan.foe].body) put(n, Math.max(stun, b.flash > 0 ? 0.12 : 0)); for (let i = 1; i <= b.wounds; i++) put(`Damage_${i}`);
    for (const p of b.parts) { const open = p.shut && !p.dead && s.mode === 'dodge' && s.round.side === p.id.slice(-2, -1) && this.parts[`Open_${p.id}`]; put(open ? `Open_${p.id}` : p.dead ? data.wreck(p.id) : p.id, p.flash > 0 ? 0.55 : stun, p.dead || !p.yaw ? 0 : p.yaw); if (p.kind === 'engine' && !p.dead) put(p.id.replace('Engine', 'Flame'), 0, 0, 0.9 + Math.random() * 0.25); }
    // 부서진 자리의 불과 연기
    this.smoke = (this.smoke ?? 0) - dt; if (dt && this.smoke <= 0) { this.smoke = 0.07; const l = b.parts.filter((p) => p.dead); for (let i = 0; i < Math.min(2, l.length); i++) { const p = l[Math.floor(Math.random() * l.length)]; const m = this.parts[p.id]; const w = this.spot(B, m ? [m.pivot[0], m.pivot[1] + 4, m.pivot[2]] : [0, 0, 0]); const far = this.k() > 0.5; this.r.puff(...w, p.kind === 'hatch' ? 2.4 : 3.4, 0.9, Math.random() < 0.4 ? 'fire' : 'dark', { v: far ? [0, 12, 0] : [0, 6, -34], grow: 2.1 }); } }
  }
  /** 옆구리 부수기: 내 총알, 겨냥하는 자리, 부술 발사구의 고리 */
  ports(sky, s, line) {
    const { x, z } = s.cam; const Y = this.base; const D = STRAFE.far - 32; for (const b of s.beams) { const c = [x + b.x, Y + b.y]; line([...c, z - b.d], [...c, z - b.d + 26], 1.7, [1, 0.52, 0.12], 0.7); line([...c, z - b.d], [...c, z - b.d + 26], 0.8, [1, 0.95, 0.6], 0.7); }
    for (const q of s.ports()) if (!q.p.dead) sky.marks.push({ x: x + q.x, y: Y + q.y, z: z - D, r: 11 + Math.sin(this.time * 7) * 1.2, color: [0.55, 1, 0.74], thick: 0.16 }); sky.marks.push({ x: x + s.p.x, y: Y + s.p.y, z: z - D, r: 4.5, color: [1, 1, 1], thick: 0.3 });
  }
  /** 바다 판의 바위·절벽·석상·구름·소용돌이. 3D에서는 배가 지나갈 길을 비운다 */
  sea(sky, s, k) {
    const { cam } = s; const { props, swirls, clouds } = scenery({ x0: cam.x, z: cam.z }, mix(s.H * 1.6 + 60, 1000, k), mix(s.H * 1.6 + 60, 40, k), this.r.w / this.r.h > 0.7); sky.swirls = swirls.filter((o) => k < 0.5 || o[1] < cam.z - 90).sort((a, b) => Math.abs(a[1] - cam.z) - Math.abs(b[1] - cam.z)); const reefs = [];
    for (const o of props) { const near = Math.abs(o.x - cam.x) < 172; const down = near ? k * 120 : 0; if (down > 110) continue; const c = Math.cos(o.yaw); const n = Math.sin(o.yaw); const b = basis(Math.PI + o.yaw, 0, 0); if (o.flip) b.r = b.r.map((v) => -v); sky.extra.push({ model: `prop-${o.name}`, x: o.x, y: (o.y ?? 0) - down, z: o.z, b, scale: o.scale, fill: 0.2 }); if (k > 0.3 && near) continue; for (const [x, z, r] of PROPS[o.name].reef ?? (o.reef ? [[0, 0, o.reef]] : [])) reefs.push([o.x + (x * c - z * n) * o.scale, o.z + (x * n + z * c) * o.scale, r * o.scale, 0]); }
    sky.reefs = reefs.sort((a, b) => Math.abs(a[1] - cam.z) - Math.abs(b[1] - cam.z)); if (k < 0.5) for (const c of clouds) sky.extra.push({ model: `cloud${c.seed}`, x: c.x + Math.sin(this.time * 0.1 + c.z) * 8, y: c.y, z: c.z, scale: c.scale * (1 - k * 2), fill: 0.04, b: basis(0, 0, 0) });
  }
  /** 3D에서 다가오는 것: 미사일과 지나갈 자리의 고리, 총알 벽과 빈자리 */
  threats(sky, s) {
    if (!s.threats.length) return; const b0 = s.boss.data.water; const B = this.boss(); const { x, z } = s.cam; const Y = this.base; for (const m of s.threats) {
      const k = m.t / m.all; if (m.kind === 'missile') { const start = [B.c[0] + m.from * 60, B.c[1] + (b0 ? 14 : 0), B.c[2] + (b0 ? 26 : 0)]; const e = k * k * (3 - 2 * k); const at = [mix(start[0], x + m.x, e) + Math.sin(k * 9 + m.id) * 10 * (1 - k), mix(start[1], Y + m.y, e) + Math.cos(k * 8 + m.id) * 9 * (1 - k), z - m.d]; const o = m.last ?? at; const d = at.map((v, i) => v - o[i]); m.last = at; sky.missiles.push({ id: m.id, mine: false, x: at[0], y: at[1], z: at[2], d: Math.hypot(...d) > 1e-6 ? d : [0, 0, 1] }); const hot = m.all - m.t < 0.6; const far = s.players.length > 1 && Math.hypot(m.x - s.p.x, m.y - s.p.y) > m.r + 12; /* 친구를 노린 고리는 가늘고 어둡게 */ sky.marks.push({ x: x + m.x, y: Y + m.y, z, r: m.r * (1 + (1 - k) * (far ? 0 : 0.7)), color: far ? [0.62, 0.55, 0.66] : hot ? [1, 0.25, 0.25] : [1, 0.85, 0.4], thick: far ? 0.06 : hot ? 0.2 : 0.13 }); }
      else { const gap = 15; for (let i = -5; i <= 5; i++) for (let j = -4; j <= 4; j++) { const u = i * gap; const v = j * gap; if (Math.hypot(u - m.x, v - m.y) < m.r + 3) continue; const e = Math.min(1, k * 1.8); sky.orbs.push({ x: mix(B.c[0], x + u, e), y: mix(B.c[1], Y + v, e), z: z - m.d, r: 3.6, color: COLOR.red }); } sky.marks.push({ x: x + m.x, y: Y + m.y, z: z - m.d, r: m.r, color: [0.45, 1, 0.65], thick: 0.14 }); }
    }
    if (s.round?.how === 'wall') sky.orbs.sort((a, b) => a.z - b.z);
  }
}
export { RAMP };
