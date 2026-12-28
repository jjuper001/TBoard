// 이펙트: 게임에서 생긴 일 → pixelfx에서 뽑은 그림(fxsheet.js)을 언제·어디에·얼마나 크게 놓을지. DOM·WebGL 없음
// 화면을 가리지 않게: 한꺼번에 놓는 수(MOST)와 같은 것끼리의 거리·시간을 제한하고, 약해진 기술(crowd.js)은 옅게
import { FX } from './fxsheet.js?v=285da19';
export const MOST = 46;
/** 이름 → [보이는 초, 한꺼번에 많아야, 진하기] */
export const SHOW = {
  slash: [0.3, 4, 1], cleave: [0.5, 4, 1], spin: [0.36, 4, 1], flurry: [0.45, 6, 1], boom: [0.75, 8, 0.95], blast: [1.05, 3, 0.95], plasma: [0.8, 2, 0.9], spark: [0.2, 7, 1], crit: [0.32, 5, 1], blunt: [0.32, 6, 0.95], zap: [0.32, 4, 1], snow: [0.5, 5, 1], splash: [0.55, 5, 1],
  slam: [0.95, 4, 0.95], land: [0.45, 4, 0.9], spike: [1.2, 4, 1], poof: [0.42, 6, 0.75], bolt: [0.5, 8, 1], thunder: [0.55, 3, 0.95], nova: [1.05, 3, 0.95], cast: [1.9, 2, 0.9], stars: [1.6, 4, 1], level: [1.2, 1, 0.9], smite: [0.8, 3, 0.9], heal: [0.8, 2, 0.9], chest: [1, 2, 1], collect: [0.42, 4, 0.9], blink: [0.55, 3, 1], dark: [1.4, 2, 1], hands: [1.4, 6, 0.95],
};
/** 맞는 모습(survivor/js/hitfx.js의 번호) → [그림, 크기] */
export const HIT_ART = [['blunt', 0.62], ['spark', 0.75], ['spark', 0.6], ['zap', 0.55], ['blunt', 0.6], ['snow', 0.5], ['splash', 0.5], ['collect', 0.62], ['crit', 0.42]];

export class Effects {
  constructor() { this.list = []; }
  clear() { this.list = []; }
  /** 하나 놓기. up = 바닥에서 띄운 높이, follow = 따라다닐 사람 번호, life = 보이는 초(없으면 표대로), wait = 이만큼 뒤에 */
  play(name, x, y, { up = 0, scale = 1, flip = false, alpha = 1, follow, axis, life, wait = 0, dx = 0, dy = 0 } = {}) {
    const [sec, many, see] = SHOW[name]; if (this.list.length >= MOST) return null; let same = 0; for (const o of this.list) if (o.name === name && !wait) { if (++same >= many) return null; if (o.age < 0.09 && Math.hypot(o.x - x, o.y - y) < 22 * scale) return null; }
    const o = { name, x, y, up, scale, flip, alpha: alpha * see, follow, axis, life: life ?? sec, age: -wait, dx, dy }; this.list.push(o); return o;
  }
  /** 생긴 일 하나. me = 내 번호, see = 약해진 기술의 진하기(1 = 그대로), players = 사람들 */
  take(e, { me = 0, see = 1, players = [], right = [1, 0, 0] } = {}) {
    const mine = e.pl === undefined || e.pl === me; const flipTo = (dx, dy) => dx * right[0] + dy * right[2] < 0; const at = { alpha: see };
    switch (e.type) {
      case 'slash': { const p = players[e.pl] ?? e; const name = e.evolved ? 'cleave' : 'slash'; const scale = Math.max(0.8, Math.min(1.7, e.len / 95)); const o = this.play(name, p.x + e.side * e.len * (e.evolved ? 0.24 : 0.28), p.y, { ...at, up: e.evolved ? 0 : 18 - 42 * scale, scale, flip: flipTo(e.side, 0) }); if (o && e.evolved) o.age = o.life * 0.2; return o; } // 휘두르는 가운데가 몸 높이에 오게. 진화한 것은 내려치는 순간부터
      case 'boom': return e.r >= 80 && !e.foe ? this.play('blast', e.x, e.y, { ...at, scale: Math.min(1.5, e.r / 78) }) : this.play('boom', e.x, e.y, { ...at, scale: Math.max(0.5, Math.min(1.5, e.r / 52)) });
      case 'bolt': return this.play(e.r > 44 ? 'thunder' : 'bolt', e.x, e.y, { ...at, scale: Math.max(0.75, Math.min(1.25, e.r / 30)) });
      case 'wave': if (e.tone === 1) { if (e.foe && e.r > 90) this.play('spike', e.x, e.y, { scale: Math.min(1.7, e.r / 95) }); return this.play(e.r > 70 ? 'slam' : 'land', e.x, e.y, { ...at, scale: Math.min(1.8, e.r / (e.r > 70 ? 88 : 60)) }); }
        if (e.tone === 2) return this.play(e.keep && e.r < 90 ? 'collect' : 'nova', e.x, e.y, { ...at, scale: e.keep && e.r < 90 ? 1 : Math.min(1.6, e.r / 112) }); if (e.tone === 3) return this.play('splash', e.x, e.y, { ...at, scale: Math.min(2.4, e.r / 48) }); if (e.tone === 4) return this.play('smite', e.x, e.y, { ...at, scale: Math.min(1.5, e.r / 70) }); return this.play('land', e.x, e.y, { ...at, scale: Math.min(1.6, e.r / 60) });
      case 'kill': if (e.scale > 2) { this.play('dark', e.x, e.y, { scale: 1.3 }); return this.play('blast', e.x, e.y, { scale: 1.3, wait: 0.35 }); } return this.play('poof', e.x, e.y, { up: 3, scale: 0.42 * e.scale });
      case 'levelup': return this.play('level', 0, 0, { follow: me }); case 'heal': return mine ? this.play('heal', 0, 0, { follow: me, scale: 0.36 }) : null;
      case 'chest': return this.play(e.boss ? 'level' : 'chest', 0, 0, { follow: me, up: e.boss ? 0 : 30, scale: e.boss ? 1.3 : 1 }); case 'drop': return this.play('stars', e.x, e.y, { scale: 1 }); case 'star': return this.play('collect', e.x, e.y, { up: 14, scale: 1.2 });
      case 'pick': return mine ? this.play('collect', 0, 0, { follow: me, up: 18, scale: 1 }) : null; case 'gem': return mine && e.size > 0 ? this.play('collect', 0, 0, { follow: me, up: 16, scale: 0.35 + e.size * 0.18 }) : null; case 'smash': return this.play('land', e.x, e.y, { scale: 0.7 });
      case 'skill': return e.kind === 'blink' ? this.play('blink', e.x, e.y, { scale: 0.85 }) : this.play('land', e.x, e.y, { scale: 0.75 });
      case 'ult': return this.ult(e, players[e.pl] ?? e); default: return null;
    }
  }
  /** 필살기: 전사 회오리 베기 · 도적 어둠 속의 난무 · 마법사 마법진과 별똥별 */
  ult(e, p) {
    const put = (name, dx, dy, wait, more) => this.play(name, p.x + dx, p.y + dy, { wait, ...more });
    if (e.cls === 'warrior') { for (let i = 0; i < 10; i++) this.play('spin', 0, 0, { follow: p.index ?? 0, up: 2 + (i % 3) * 9, scale: 1.25 + (i % 3) * 0.35, wait: i * 0.18, flip: i % 2 === 1 }); put('thunder', 0, 0, 1.75, { scale: 1.3 }); }
    else if (e.cls === 'rogue') { for (let i = 0; i < 6; i++) { const a = i * 2.4; const r = 50 + ((i * 53) % 90); put(i % 3 === 2 ? 'hands' : 'flurry', Math.cos(a) * r, Math.sin(a) * r, i * 0.25, { up: i % 3 === 2 ? 0 : 6, scale: 1.1, flip: i % 2 === 1 }); } put('dark', 0, 0, 1.3, { scale: 0.9 }); }
    else { put('cast', 0, 0, 0, { scale: 1.35 }); for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.6; put('stars', Math.cos(a) * 95, Math.sin(a) * 95, 0.35 + i * 0.3, { scale: 1.15, flip: i % 2 === 1 }); } put('plasma', 0, 0, 2.05, { up: 20, scale: 1.2 }); }
    return null;
  }
  step(dt) { for (const o of this.list) { o.age += dt; o.x += o.dx * dt; o.y += o.dy * dt; } this.list = this.list.filter((o) => o.age < o.life); }
}
/** 그림 한 장의 자리. k = 0~1(한 번) 또는 흐른 초(되풀이) */
export function cut(name, k) { const f = FX[name]; const i = f.loop ? Math.floor(((((k / f.loop) % 1) + 1) % 1) * f.n) : Math.min(f.n - 1, Math.floor(k * f.n)); const [x, y] = f.at[i]; return [x, y, f.w, f.h]; }
/** 놓는 점에서 그림 가운데까지 [오른쪽, 위] (점 단위) */
export const middle = (name) => { const f = FX[name]; return [f.w / 2 - f.ox, f.oy - f.h / 2]; };
