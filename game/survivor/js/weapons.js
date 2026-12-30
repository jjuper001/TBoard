// 판타지 서바이벌 무기: 무기마다 쏘는 방법(FIRE)과 날아가는 것·땅에 남는 것의 움직임. DOM 없음
// g = 세상(World), w = 무기, s = 지금 레벨·능력치를 더한 무기 숫자(g.weaponStats). 숫자는 data.js의 WEAPONS
// 새 무기: data.js의 WEAPONS에 숫자를 넣고 여기 FIRE에 같은 이름으로 쏘는 방법을 넣는다
import { FUSIONS } from './data.js?v=6f6a9b96';

const TAU = Math.PI * 2;

export function runWeapon(g, w, dt) {
  if (w.parts) { // 합체: 두 무기가 함께 나가고 하나가 더해진다
    for (const x of w.parts) runWeapon(g, x, dt);
    const def = FUSIONS[w.id]; const [x] = w.parts; w.timer -= dt;
    if (w.timer <= 0) { w.timer = def.every * g.stats.cooldown; EXTRA[def.extra](g, x, def.dmg * g.stats.might, g.stats.area); }
    return;
  }
  const s = w.now;
  w.timer -= dt;
  if (w.timer > 0) return;
  if (w.id === 'book' && w.evolved && g.shots.filter((b) => b.w === w).length === s.n) { w.timer = 1; return; }
  w.timer = s.cd + (w.id === 'book' && !w.evolved ? s.dur : 0);
  FIRE[w.id](g, w, s);
}

export function shot(g, w, s, x, y, vx, vy, extra) {
  const b = {
    id: g.nextId++, o: g.p, w, x, y, vx, vy, r: 8 * s.area, dmg: s.dmg, pierce: s.pierce, life: s.dur, age: 0, knock: s.knock, sprite: 's_dart', scale: s.area, rot: Math.atan2(vy, vx), spin: 0,
    hits: new Map(), again: Infinity, ...extra,
  };
  g.shots.push(b);
  return b;
}

/** 가까운 적 쪽 방향. 적이 없으면 바라보는 쪽 */
function aim(g, from = g.p) {
  const e = g.nearest(600);
  return e ? Math.atan2(e.y - from.y, e.x - from.x) : Math.atan2(g.p.dy, g.p.dx);
}

function fan(g, w, s, spread, extra) {
  const base = aim(g);
  for (let i = 0; i < s.n; i++) {
    const a = spread === TAU ? base + (i / s.n) * TAU : base + (i - (s.n - 1) / 2) * spread;
    shot(g, w, s, g.p.x, g.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed, extra);
  }
}

// ───── 무기마다 쏘는 방법 ─────
export const FIRE = {
  whip(g, w, s) {
    for (let i = 0; i < s.n; i++) {
      g.delay(i * 0.11, () => {
        const p = g.p; const side = i % 2 ? -p.face : p.face;
        const len = 92 * s.area; const half = 21 * s.area; const cy = p.y - Math.floor(i / 2) * 20;
        const cx = p.x + side * (len / 2 + 6);
        g.emit('slash', { pl: p.index, x: p.x, y: cy, dy: cy - p.y, side, len, half, evolved: w.evolved });
        g.near(cx, cy, len / 2 + 10, (e) => {
          if (Math.abs(e.y - cy) < half + e.r && Math.abs(e.x - cx) < len / 2 + e.r) {
            g.hit(e, s.dmg, w, { knock: s.knock, fx: side, fy: 0 });
            if (w.evolved) g.heal(0.25, true);
          }
        });
      });
    }
    g.emit('sfx', { pl: g.p.index, name: 'whip' });
  },

  wand(g, w, s) {
    for (let i = 0; i < s.n; i++) {
      g.delay(i * 0.07, () => {
        const a = aim(g) + (i ? (g.rand() - 0.5) * 0.35 : 0);
        shot(g, w, s, g.p.x, g.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed, { spin: 9, scale: w.evolved ? 1.35 : 1, hue: w.evolved });
      });
    }
    g.emit('sfx', { pl: g.p.index, name: 'shoot' });
  },

  knife(g, w, s) {
    for (let i = 0; i < s.n; i++) {
      g.delay(i * 0.06, () => {
        const { x, y, dx, dy } = g.p; const o = (g.rand() - 0.5) * 24;
        shot(g, w, s, x - dy * o, y + dx * o, dx * s.speed, dy * s.speed, { sprite: 's_knife', r: 7 * s.area, scale: 1.1 * s.area });
      });
    }
    g.emit('sfx', { pl: g.p.index, name: 'shoot' });
  },

  axe(g, w, s) {
    for (let i = 0; i < s.n; i++) {
      if (w.evolved) {
        const a = (i / s.n) * TAU + g.t;
        shot(g, w, s, g.p.x, g.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed, { sprite: 's_axe', spin: 12, r: 12 * s.area, life: 2.6 });
      } else {
        g.delay(i * 0.12, () => shot(g, w, s, g.p.x, g.p.y, (g.rand() - 0.5) * 170 + g.p.face * 25, -s.speed, { sprite: 's_axe', spin: 11, r: 12 * s.area, scale: 1.2 * s.area, gravity: 520 }));
      }
    }
    g.emit('sfx', { pl: g.p.index, name: 'throw' });
  },

  scythe(g, w, s) {
    const base = aim(g);
    for (let i = 0; i < s.n; i++) {
      const a = base + (i / s.n) * TAU;
      shot(g, w, s, g.p.x, g.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed,
        { sprite: w.evolved ? 'scythe2' : 'scythe', spin: 13, r: 15 * s.area, scale: 1.1 * s.area, back: { x: -Math.cos(a) * 420, y: -Math.sin(a) * 420 }, again: 0.45 });
    }
    g.emit('sfx', { pl: g.p.index, name: 'throw' });
  },

  book(g, w, s) {
    g.shots = g.shots.filter((b) => b.w !== w);
    for (let i = 0; i < s.n; i++) {
      shot(g, w, s, g.p.x, g.p.y, 0, 0, { sprite: w.evolved ? 'book2' : 'book', orbit: { a: (i / s.n) * TAU, rad: 62 * s.area, v: s.speed }, r: 12, scale: 0.8, rot: 0, again: 0.5 });
    }
  },

  fire(g, w, s) {
    for (let i = 0; i < s.n; i++) {
      g.delay(i * 0.1, () => {
        const seen = g.targets().filter((e) => !e.dead && g.onScreen(e));
        const e = i === 0 ? g.nearest(600) : seen[Math.floor(g.rand() * seen.length)];
        const a = e ? Math.atan2(e.y - g.p.y, e.x - g.p.x) : aim(g);
        shot(g, w, s, g.p.x, g.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed, { sprite: w.evolved ? 's_flame2' : 's_flame', spin: 5, r: 8, scale: w.evolved ? 1.7 : 1.3, burst: 36 * s.area });
      });
    }
    g.emit('sfx', { pl: g.p.index, name: 'fire' });
  },

  aura(g, w, s) {
    w.radius = 48 * s.area; g.p.aura = { radius: w.radius, evolved: w.evolved };
    g.near(g.p.x, g.p.y, w.radius, (e) => {
      g.hit(e, s.dmg, w, { knock: s.knock, fx: e.x - g.p.x, fy: e.y - g.p.y });
      if (w.evolved && e.dead) g.heal(0.3, true);
    });
  },

  poison(g, w, s) {
    const seen = g.targets().filter((e) => !e.dead && Math.hypot(e.x - g.p.x, e.y - g.p.y) < 190);
    for (let i = 0; i < s.n; i++) {
      let to;
      if (w.evolved) { const a = (i / s.n) * TAU + g.t; to = { x: g.p.x + Math.cos(a) * 75, y: g.p.y + Math.sin(a) * 75 }; }
      else if (seen.length) to = seen[Math.floor(g.rand() * seen.length)];
      else { const a = g.rand() * TAU; to = { x: g.p.x + Math.cos(a) * 80, y: g.p.y + Math.sin(a) * 80 }; }
      const { x, y } = to;
      g.delay(i * 0.12, () => g.zones.push({ id: g.nextId++, o: g.p, w, x, y, dx: x - g.p.x, dy: y - g.p.y, follow: w.evolved, r: 34 * s.area, dmg: s.dmg, life: s.dur, max: s.dur, tick: 0 }));
    }
    g.emit('sfx', { pl: g.p.index, name: 'glass' });
  },

  bolt(g, w, s) {
    const seen = g.targets().filter((e) => !e.dead && g.onScreen(e, -6));
    for (let i = 0; i < s.n && seen.length; i++) {
      const e = seen.splice(Math.floor(g.rand() * seen.length), 1)[0];
      const strike = (x, y) => {
        g.emit('bolt', { x, y, r: 24 * s.area });
        g.near(x, y, 24 * s.area, (o) => { g.hit(o, s.dmg, w); });
      };
      g.delay(i * 0.05, () => { const { x, y } = e; strike(x, y); if (w.evolved) g.delay(0.25, () => strike(x, y)); });
    }
    g.emit('sfx', { pl: g.p.index, name: 'bolt' });
  },

  spear(g, w, s) {
    fan(g, w, s, w.evolved ? 0.22 : 0.26, { sprite: 's_spear', r: 13 * s.area, scale: 1.7 * s.area });
    g.emit('sfx', { pl: g.p.index, name: 'throw' });
  },

  hammer(g, w, s) {
    for (let i = 0; i < s.n; i++) g.delay(i * 0.28, () => {
      const { x, y } = g.p; const r = 88 * s.area * (1 + i * 0.25);
      g.emit('wave', { x, y, r, tone: 1 }); g.near(x, y, r, (e) => { g.hit(e, s.dmg, w, { knock: s.knock, fx: e.x - x, fy: e.y - y }); });
    });
    g.emit('sfx', { pl: g.p.index, name: 'quake' });
  },

  mine(g, w, s) {
    for (let i = 0; i < s.n; i++) g.delay(i * 0.12, () => {
      const a = g.rand() * TAU; const d = i ? 30 + g.rand() * 60 * s.area : 0;
      shot(g, w, s, g.p.x + Math.cos(a) * d, g.p.y + 8 + Math.sin(a) * d, 0, 0, { sprite: w.evolved ? 'mine2' : 'mine', scale: 0.7 * s.area, r: 12 * s.area, rot: 0, burst: 58 * s.area });
    });
  },

  beam(g, w, s) {
    const base = aim(g); const len = 300 * s.area; const wide = 9 * s.area;
    for (let i = 0; i < s.n; i++) {
      const a = w.evolved ? base + (i / s.n) * TAU : base + (i - (s.n - 1) / 2) * 0.3;
      g.delay(i * (w.evolved ? 0 : 0.08), () => {
        const ux = Math.cos(a); const uy = Math.sin(a); const x = g.p.x + (ux * len) / 2; const y = g.p.y + (uy * len) / 2;
        g.emit('beam', { x, y, a, len, wide, evolved: w.evolved });
        g.near(x, y, len / 2, (e) => { const dx = e.x - x; const dy = e.y - y; if (Math.abs(dx * ux + dy * uy) < len / 2 + e.r && Math.abs(dy * ux - dx * uy) < wide + e.r) g.hit(e, s.dmg, w, { knock: s.knock, fx: ux, fy: uy }); });
      });
    }
    g.emit('sfx', { pl: g.p.index, name: 'beam' });
  },

  spirit(g, w, s) {
    const base = g.rand() * TAU;
    for (let i = 0; i < s.n; i++) { const a = base + (i / s.n) * TAU; shot(g, w, s, g.p.x, g.p.y, Math.cos(a) * s.speed, Math.sin(a) * s.speed, { sprite: w.evolved ? 's_spirit2' : 's_spirit', spin: 4, r: 10 * s.area, scale: 0.75 * s.area, homing: true, again: 0.5 }); }
    g.emit('sfx', { pl: g.p.index, name: 'ice' });
  },

  trail(g, w, s) {
    const { x, y, dx, dy } = g.p; const r = 26 * s.area;
    for (let i = 0; i < s.n; i++) { const o = (i - (s.n - 1) / 2) * r * 1.4; g.zones.push({ id: g.nextId++, o: g.p, w, x: x - dy * o, y: y + 10 + dx * o, dx: 0, dy: 0, follow: false, r, dmg: s.dmg, life: s.dur, max: s.dur, tick: 0, look: 1 }); }
  },

  ice(g, w, s) {
    fan(g, w, s, w.evolved ? TAU : 0.2, { sprite: 's_ice', r: 9 * s.area, scale: 1.15 * s.area, slow: 1.6, freeze: w.evolved ? 0.7 : 0 });
    g.emit('sfx', { pl: g.p.index, name: 'ice' });
  },

  bow(g, w, s) {
    fan(g, w, s, w.evolved ? 0.16 : 0.13, { sprite: w.evolved ? 's_poison' : 's_arrow', r: 8, scale: w.evolved ? 1.4 : 1.1 });
    g.emit('sfx', { pl: g.p.index, name: 'shoot' });
  },
};

// ───── 합체하면 더해지는 것 ─────  d = 피해, a = 범위 배율, w = 피해를 셀 무기
const some = (g, n) => { const seen = g.targets().filter((e) => !e.dead && g.onScreen(e, -6)); return Array.from({ length: Math.min(n, seen.length) }, () => seen.splice(Math.floor(g.rand() * seen.length), 1)[0]).map(({ x, y }) => ({ x, y })); };
export const EXTRA = {
  burst(g, w, d, a) { some(g, 5).forEach(({ x, y }, i) => g.delay(i * 0.09, () => { g.emit('boom', { x, y, r: 60 * a }); g.near(x, y, 60 * a, (e) => { g.hit(e, d, w, { knock: 40, fx: e.x - x, fy: e.y - y }); }); })); g.emit('sfx', { pl: g.p.index, name: 'fire' }); },
  storm(g, w, d, a) { some(g, 7).forEach(({ x, y }, i) => g.delay(i * 0.06, () => { g.emit('bolt', { x, y, r: 30 * a }); g.near(x, y, 30 * a, (e) => { g.hit(e, d, w); }); })); g.emit('sfx', { pl: g.p.index, name: 'bolt' }); },
  frost(g, w, d, a) { const { x, y } = g.p; const r = 135 * a; g.emit('wave', { x, y, r, tone: 2 }); g.near(x, y, r, (e) => { g.hit(e, d, w, { slow: 2, freeze: 0.8 }); }); g.emit('sfx', { pl: g.p.index, name: 'ice' }); },
  quake(g, w, d, a) { const { x, y } = g.p; const r = 140 * a; g.emit('wave', { x, y, r, tone: 1 }); g.near(x, y, r, (e) => { g.hit(e, d, w, { knock: 150, fx: e.x - x, fy: e.y - y }); }); g.emit('sfx', { pl: g.p.index, name: 'quake' }); },
  blades(g, w, d, a) {
    const s = { dmg: d, area: a, pierce: 6, dur: 1.1, knock: 40 }; const from = g.rand() * TAU;
    for (let i = 0; i < 12; i++) { const t = from + (i / 12) * TAU; shot(g, w, s, g.p.x, g.p.y, Math.cos(t) * 380, Math.sin(t) * 380, { sprite: 's_knife', r: 9 * a, scale: 1.4 * a }); }
    g.emit('sfx', { pl: g.p.index, name: 'throw' });
  },
  venom(g, w, d, a) {
    const at = some(g, 4); while (at.length < 2) { const t = g.rand() * TAU; at.push({ x: g.p.x + Math.cos(t) * 70, y: g.p.y + Math.sin(t) * 70 }); }
    for (const { x, y } of at) g.zones.push({ id: g.nextId++, o: g.p, w, x, y, dx: 0, dy: 0, follow: false, r: 50 * a, dmg: d, life: 3, max: 3, tick: 0 });
    g.emit('sfx', { pl: g.p.index, name: 'glass' });
  },
  rays(g, w, d, a) {
    const from = aim(g); const len = 260 * a; const wide = 8 * a;
    for (let i = 0; i < 6; i++) {
      const t = from + (i / 6) * TAU; const ux = Math.cos(t); const uy = Math.sin(t); const x = g.p.x + (ux * len) / 2; const y = g.p.y + (uy * len) / 2;
      g.emit('beam', { x, y, a: t, len, wide, evolved: true });
      g.near(x, y, len / 2, (e) => { const dx = e.x - x; const dy = e.y - y; if (Math.abs(dx * ux + dy * uy) < len / 2 + e.r && Math.abs(dy * ux - dx * uy) < wide + e.r) g.hit(e, d, w, { knock: 30, fx: ux, fy: uy }); });
    }
    g.emit('sfx', { pl: g.p.index, name: 'beam' });
  },
};

// ───── 날아가는 것 ─────
export function moveShots(g, dt) {
  for (const b of g.shots) {
    const p = b.o;
    b.age += dt; b.life -= dt;
    if (b.orbit) {
      b.orbit.a += b.orbit.v * dt;
      const grow = Math.min(1, b.age * 4, b.life > 1e6 ? 1 : b.life * 4);
      b.x = p.x + Math.cos(b.orbit.a) * b.orbit.rad * grow; b.y = p.y + Math.sin(b.orbit.a) * b.orbit.rad * grow;
    } else {
      if (b.homing) home(g, b, dt);
      if (b.gravity) b.vy += b.gravity * dt;
      if (b.back) { b.vx += b.back.x * dt; b.vy += b.back.y * dt; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (Math.abs(b.x - p.x) > p.view.w || Math.abs(b.y - p.y) > p.view.h) b.life = 0;
    }
    b.rot += b.spin * dt;
    if (b.life <= 0) continue;
    g.near(b.x, b.y, b.r, (e) => {
      const last = b.hits.get(e.id);
      if (last !== undefined && b.age - last < b.again) return;
      b.hits.set(e.id, b.age);
      if (b.burst) { explode(g, b); b.life = 0; return false; }
      const out = b.orbit ? { fx: e.x - p.x, fy: e.y - p.y } : { fx: b.vx, fy: b.vy };
      g.hit(e, b.dmg, b.w, { knock: b.knock, slow: b.slow, freeze: b.freeze, ...out });
      if (--b.pierce <= 0) { b.life = 0; return false; }
    }, b.o);
  }
  g.shots = g.shots.filter((b) => b.life > 0);
}

/** 가까운 적 쪽으로 조금씩 방향을 튼다 */
function home(g, b, dt) {
  let e = null; let far = 260 ** 2;
  for (const o of g.as(b.o, () => g.targets())) { const q = (o.x - b.x) ** 2 + (o.y - b.y) ** 2; if (!o.dead && q < far) { far = q; e = o; } }
  if (!e) return;
  const v = Math.hypot(b.vx, b.vy); const a = Math.atan2(b.vy, b.vx); let d = Math.atan2(e.y - b.y, e.x - b.x) - a; d = Math.atan2(Math.sin(d), Math.cos(d));
  const n = a + Math.max(-7 * dt, Math.min(7 * dt, d)); b.vx = Math.cos(n) * v; b.vy = Math.sin(n) * v;
}

function explode(g, b) {
  g.emit('boom', { x: b.x, y: b.y, r: b.burst });
  g.near(b.x, b.y, b.burst, (e) => { g.hit(e, b.dmg, b.w, { knock: b.knock, fx: e.x - b.x, fy: e.y - b.y }); }, b.o);
}

// ───── 땅에 남는 것 ─────
export function runZones(g, dt) {
  for (const z of g.zones) {
    z.life -= dt; z.tick -= dt;
    if (z.follow) { z.x = z.o.x + z.dx; z.y = z.o.y + z.dy; }
    if (z.tick <= 0) { z.tick = 0.4; g.near(z.x, z.y, z.r, (e) => { g.hit(e, z.dmg, z.w); }, z.o); }
  }
  g.zones = g.zones.filter((z) => z.life > 0);
}
