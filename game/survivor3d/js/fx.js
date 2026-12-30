// 이펙트: 게임에서 생긴 일 → pixelfx에서 뽑은 그림(fxsheet.js)을 언제·어디에·얼마나 크게 놓을지. DOM·WebGL 없음. 이어지는 것(독·불·날아가는 마법·보스 둘레…)은 glow.js
// 화면을 가리지 않게: 한꺼번에 놓는 수(MOST)와 같은 것끼리의 거리·시간을 제한하고, 약해진 기술(crowd.js)은 옅게
import { FX } from './fxsheet.js?v=f49a6482';
export const MOST = 78; const BUSY = 34;
/** 이름 → [보이는 초, 한꺼번에 많아야, 진하기] */
export const SHOW = {
  slash: [0.3, 4, 1], cleave: [0.5, 4, 1], spin: [0.36, 4, 1], flurry: [0.45, 6, 1], boom: [0.75, 8, 0.95], blast: [1.05, 3, 0.95], plasma: [0.8, 4, 0.9], spark: [0.2, 7, 1], crit: [0.32, 5, 1], blunt: [0.32, 6, 0.95], zap: [0.32, 4, 1], snow: [0.5, 5, 1], splash: [0.55, 7, 1],
  slam: [0.95, 4, 0.95], land: [0.45, 4, 0.9], spike: [1.2, 7, 1], poof: [0.42, 6, 0.75], bolt: [0.5, 9, 1], thunder: [0.55, 5, 0.95], nova: [1.05, 3, 0.95], cast: [1.9, 2, 0.9], stars: [1.6, 5, 1], level: [1.2, 1, 0.9], smite: [0.8, 3, 0.9], heal: [0.8, 2, 0.9], chest: [1, 2, 1], collect: [0.42, 4, 0.9], blink: [0.55, 3, 1], dark: [1.4, 3, 1], hands: [1.4, 7, 0.95],
  mana: [0.75, 6, 0.9], portal: [2.8, 1, 1], charge: [0.8, 2, 0.9], dirt: [0.9, 6, 0.95], firework: [1.5, 8, 1], implode: [0.9, 3, 0.95], smoke: [1.5, 4, 0.8], firering: [0.9, 7, 0.95], firetornado: [1, 5, 0.9], pillar: [0.9, 9, 0.95], revive: [2, 2, 1], sun: [0.9, 3, 0.85], feather: [1, 3, 0.95],
  blizzard: [1, 3, 0.8], freeze: [1.1, 6, 0.95], icespikes: [0.95, 9, 1], icicle: [0.8, 7, 1], parry: [0.4, 4, 1], block: [0.45, 2, 0.95], ball: [0.9, 5, 1], chain: [0.55, 5, 1], electro: [0.6, 4, 1], claw: [0.3, 5, 1], cross: [0.32, 4, 1], hammer: [0.75, 4, 0.95], reap: [0.6, 3, 1], bloom: [1.3, 3, 1], leaf: [0.9, 5, 0.9], quake: [0.9, 7, 0.95], roots: [1.1, 7, 1], spore: [1.1, 5, 0.9], thorns: [1, 9, 1], vine: [0.75, 7, 1],
  heart: [0.9, 2, 1], shard: [0.7, 4, 1], xp: [0.6, 2, 0.9], hole: [1.1, 3, 0.95], hex: [1.5, 2, 0.95], skulls: [1, 6, 0.95], tendril: [1.2, 8, 1], drain: [0.8, 3, 1], coins: [0.9, 3, 1], shatter: [0.8, 5, 1], soulrise: [1.1, 4, 0.8], gate: [1.5, 3, 1], summon: [1.9, 1, 1], geyser: [1, 7, 1], splashw: [0.7, 6, 1], whirl: [1.2, 3, 0.9], wave: [0.9, 5, 0.95], confetti: [1.8, 3, 1],
};
/** 맞는 모습(survivor/js/hitfx.js의 번호) → [그림, 크기, 가끔 나오는 다른 그림, 크기] */
export const HIT_ART = [['blunt', 0.62], ['spark', 0.75, 'cross', 0.5], ['spark', 0.6, 'claw', 0.75], ['zap', 0.55, 'electro', 0.6], ['blunt', 0.6], ['snow', 0.5, 'shatter', 0.4], ['splash', 0.5], ['collect', 0.62, 'mana', 0.4], ['crit', 0.42]];

/**
 * 보스의 성격 (사용자 요청 2026-12-28 "pixcelfx 이팩트 최대한 사용해서"): boom 터질 때(번갈아), slam 땅을 칠 때, ray 줄을 따라 솟는 것, fall 하늘에서 떨어지는 것, ball 쏘는 탄,
 * breath 숨결, aura 둘레를 도는 것 [그림, 크기, 진하기], cast 기술을 준비할 때, come 나타날 때
 */
export const STYLE = {
  nature: { boom: ['thorns', 'roots', 'spore'], slam: 'quake', ray: 'thorns', fall: 'leaf', ball: 'xp', breath: 'leaf', aura: ['leaf', 1.5, 0.5], cast: 'bloom', come: 'roots' },
  poison: { boom: ['splash', 'spore', 'hands'], slam: 'quake', ray: 'splash', fall: 'venom', ball: 'venom', breath: 'venom', aura: ['gas', 1, 0.6], cast: 'spore', come: 'gate' },
  arcane: { boom: ['plasma', 'mana', 'stars'], slam: 'nova', ray: 'mana', fall: 'dart', ball: 'charge', breath: 'soul', aura: ['rune', 1.5, 0.7], cast: 'hex', come: 'gate' },
  bone: { boom: ['skulls', 'pillar', 'boom'], slam: 'slam', ray: 'skulls', fall: 'soul', ball: 'soul', breath: 'breath', aura: ['skulls', 1.7, 0.45], cast: 'hex', come: 'summon' },
  blood: { boom: ['tendril', 'dark', 'hands'], slam: 'dark', ray: 'tendril', fall: 'void', ball: 'void', breath: 'soul', aura: ['hole', 1.2, 0.4], cast: 'hex', come: 'summon' },
  slime: { boom: ['splashw', 'splash', 'geyser'], slam: 'wave', ray: 'geyser', fall: 'venom', ball: 'xp', breath: 'venom', aura: ['ripple', 1.6, 0.7], cast: 'splashw', come: 'geyser' },
  earth: { boom: ['dirt', 'spike', 'quake'], slam: 'slam', ray: 'spike', fall: 'fireball', ball: 'void', breath: 'breath', aura: null, cast: 'quake', come: 'dirt' },
  swamp: { boom: ['geyser', 'splash', 'whirl'], slam: 'wave', ray: 'geyser', fall: 'venom', ball: 'venom', breath: 'venom', aura: ['gas', 1.3, 0.6], cast: 'splashw', come: 'geyser' },
  sun: { boom: ['firering', 'boom', 'sun'], slam: 'hammer', ray: 'firering', fall: 'fireball', ball: 'fireball', breath: 'breath', aura: ['sun', 1.5, 0.3], cast: 'sun', come: 'firetornado' },
  ice: { boom: ['icespikes', 'icicle', 'freeze'], slam: 'nova', ray: 'icespikes', fall: 'lance', ball: 'crystal', breath: 'frostbreath', aura: ['blizzard', 1.6, 0.5], cast: 'snow', come: 'freeze' },
  storm: { boom: ['thunder', 'bolt', 'ball'], slam: 'thunder', ray: 'bolt', fall: 'ball', ball: 'disc', breath: 'beam', aura: ['ball', 1.3, 0.8], cast: 'electro', come: 'thunder' },
  fire: { boom: ['pillar', 'firering', 'firetornado'], slam: 'blast', ray: 'pillar', fall: 'fireball', ball: 'fireball', breath: 'breath', aura: ['firetornado', 0.9, 0.55], cast: 'firering', come: 'summon' },
  shadow: { boom: ['tendril', 'reap', 'implode'], slam: 'dark', ray: 'tendril', fall: 'void', ball: 'soul', breath: 'soul', aura: ['hole', 1.1, 0.5], cast: 'implode', come: 'gate' },
};
export const KIND = { b_treant: 'nature', b_spider: 'poison', b_lich: 'arcane', b_dragon: 'bone', b_vampire: 'blood', b_jelly: 'slime', b_ettin: 'earth', b_hydra: 'swamp', b_manti: 'sun', b_frost: 'ice', b_eye: 'storm', b_balor: 'fire', b_reaper: 'shadow' };
export const styleOf = (kind) => STYLE[KIND[kind]] ?? STYLE.earth;

export class Effects {
  constructor() { this.busy = false; this.clear(); }
  clear() { this.list = []; this.turn = 0; }
  /** 하나 놓기. up = 바닥에서 띄운 높이, follow = 따라다닐 사람 번호, life = 보이는 초(없으면 표대로), wait = 이만큼 뒤에 */
  play(name, x, y, { up = 0, scale = 1, flip = false, alpha = 1, follow, axis, life, wait = 0, dx = 0, dy = 0 } = {}) {
    const [sec, many, see] = SHOW[name]; if (this.list.length >= (this.busy ? BUSY : MOST)) return null; let same = 0; for (const o of this.list) if (o.name === name && !wait) { if (++same >= (this.busy ? Math.ceil(many / 2) : many)) return null; if (o.age < 0.09 && o.follow === follow && Math.hypot(o.x - x, o.y - y) < 22 * scale) return null; }
    const o = { name, x, y, up, scale, flip, alpha: alpha * see, follow, axis, life: life ?? sec, age: -wait, dx, dy }; this.list.push(o); return o;
  }
  /** 생긴 일 하나. me = 내 번호, see = 약해진 기술의 진하기(1 = 그대로), players = 사람들(안 보이는 상대는 null), boss = 지금 보스의 성격, evolved = 진화한 무기 이름들 */
  take(e, { me = 0, see = 1, players = [], right = [1, 0, 0], boss = null, evolved = null } = {}) {
    const mine = e.pl === undefined || e.pl === me; const flipTo = (dx, dy) => dx * right[0] + dy * right[2] < 0; const at = { alpha: see }; const evo = (id) => !!evolved?.has(id) && see === 1; const style = e.foe ? boss ?? STYLE.earth : null; const p = players[e.pl] ?? null; const next = (list) => list[this.turn++ % list.length];
    switch (e.type) {
      case 'slash': { const o = p ?? e; const name = e.evolved ? 'cleave' : 'slash'; const scale = Math.max(0.8, Math.min(1.7, e.len / 95)); const q = this.play(name, o.x + e.side * e.len * (e.evolved ? 0.24 : 0.28), o.y, { ...at, up: e.evolved ? 0 : 18 - 42 * scale, scale, flip: flipTo(e.side, 0) }); if (q && e.evolved) { q.age = q.life * 0.2; this.play('reap', o.x - e.side * 20, o.y, { ...at, up: 14, scale: scale * 0.9, flip: flipTo(-e.side, 0), wait: 0.08 }); } return q; } // 휘두르는 가운데가 몸 높이에 오게. 진화한 것은 내려치는 순간부터
      case 'boom': if (style) return this.play(next(style.boom), e.x, e.y, { scale: Math.max(0.55, Math.min(1.7, e.r / 50)) }) ?? this.play('boom', e.x, e.y, { scale: Math.max(0.5, Math.min(1.5, e.r / 52)) });
        if (evo('fire') && this.turn++ % 3 === 0) this.play('pillar', e.x, e.y, { ...at, scale: 0.55 }); if (e.keep) this.play('smoke', e.x, e.y, { scale: 0.7, alpha: 0.6, wait: 0.25 });
        return e.r >= 80 ? this.play('blast', e.x, e.y, { ...at, scale: Math.min(1.5, e.r / 78) }) : this.play('boom', e.x, e.y, { ...at, scale: Math.max(0.5, Math.min(1.5, e.r / 52)) });
      case 'bolt': if (evo('bolt')) this.play(this.turn++ % 2 ? 'chain' : 'electro', e.x, e.y, { ...at, up: 6, scale: 0.8, flip: this.turn % 4 < 2 }); return this.play(e.r > 44 ? 'thunder' : 'bolt', e.x, e.y, { ...at, scale: Math.max(0.75, Math.min(1.25, e.r / 30)) });
      case 'beam': if (style) this.along(e, style.ray, players[me]); else if (e.evolved) this.play('mana', e.x, e.y, { ...at, up: 10, scale: 0.8 }); return null;
      case 'wave': return this.wave(e, at, style, evo, next);
      case 'kill': if (e.scale > 2) { this.play('implode', e.x, e.y, { up: 30, scale: 1.5 }); this.play('dark', e.x, e.y, { scale: 1.3, wait: 0.5 }); this.play('blast', e.x, e.y, { scale: 1.3, wait: 0.75 }); for (let i = 0; i < 4; i++) this.play('firework', e.x + (i - 1.5) * 90, e.y - 40 + (i % 2) * 60, { up: 110 + (i % 2) * 40, scale: 0.9, wait: 1.1 + i * 0.28 }); return this.play('coins', e.x, e.y, { scale: 1.6, wait: 0.9 }); }
        if (e.scale > 1.5) { this.play('coins', e.x, e.y, { scale: 0.8 }); this.play('shatter', e.x, e.y, { scale: 0.9 }); } return this.turn++ % 6 === 0 ? this.play('soulrise', e.x, e.y, { scale: 0.42 * e.scale }) : this.play('poof', e.x, e.y, { up: 3, scale: 0.42 * e.scale });
      case 'levelup': this.play('feather', 0, 0, { follow: me, up: 24, scale: 0.7, alpha: 0.7, wait: 0.35 }); return this.play('level', 0, 0, { follow: me }); case 'heal': if (!mine) return null; this.play('heart', 0, 0, { follow: me, up: 42, scale: 0.7 }); return this.play('heal', 0, 0, { follow: me, scale: 0.36 });
      case 'chest': if (e.boss) { this.play('confetti', 0, 0, { follow: me, scale: 1.1 }); this.play('coins', 0, 0, { follow: me, scale: 1.2, wait: 0.2 }); } if (e.evolved) this.play('mana', 0, 0, { follow: me, up: 14, scale: 1.2, wait: 0.3 }); return this.play(e.boss ? 'level' : 'chest', 0, 0, { follow: me, up: e.boss ? 0 : 30, scale: e.boss ? 1.3 : 1 });
      case 'drop': this.play('coins', e.x, e.y, { scale: 1.3, wait: 0.2 }); return this.play('stars', e.x, e.y); case 'star': this.play('mana', e.x, e.y, { up: 10, scale: 0.9 }); return this.play('collect', e.x, e.y, { up: 14, scale: 1.2 });
      case 'pick': if (!mine) return null; if (e.kind === 'vacuum') this.play('implode', 0, 0, { follow: me, up: 16, scale: 1.1 }); else if (e.kind === 'apple') this.play('heart', 0, 0, { follow: me, up: 40, scale: 0.7 }); else if (e.kind === 'meat') this.play('bloom', 0, 0, { follow: me, scale: 0.8 }); return this.play('collect', 0, 0, { follow: me, up: 18 });
      case 'gem': if (!mine || !(e.size > 0)) return null; if (e.size > 1) this.play('xp', 0, 0, { follow: me, up: 12, scale: 1.1 }); return this.play('collect', 0, 0, { follow: me, up: 16, scale: 0.35 + e.size * 0.18 });
      case 'chip': return this.play('spark', e.x, e.y, { up: 14, scale: 0.6 }); case 'smash': return e.kind === 'spring' ? this.play('splashw', e.x, e.y, { scale: 0.9 }) : e.kind === 'tree' ? this.play('leaf', e.x, e.y, { scale: 0.7, life: 0.7 }) : this.play('dirt', e.x, e.y, { scale: 0.5 });
      case 'skill': if (e.kind === 'blink') return this.play('blink', e.x, e.y, { scale: 0.85 }); if (e.kind === 'stay') return this.play('sun', e.x, e.y, { up: 16, scale: 1.1 }); if (e.kind === 'dash') this.play('parry', e.x, e.y, { up: 14, scale: 0.8 }); return this.play('land', e.x, e.y, { scale: 0.75 });
      case 'hurt': return mine && p?.shield >= 1 && e.from !== 'cloud' ? this.play('block', 0, 0, { follow: me, up: 2, scale: 0.8 }) : null;
      case 'down': { const o = p ?? e; return o.x === undefined ? null : this.play('soulrise', o.x, o.y, { scale: 0.8 }); } case 'revive': return this.play('revive', e.x, e.y, { scale: 0.9 });
      case 'clear': { const o = players[me] ?? { x: 0, y: 0 }; this.play('portal', o.x + 46, o.y, { scale: 0.9, alpha: 0.9 }); this.play('confetti', 0, 0, { follow: me, wait: 0.4 }); return this.party(o); } case 'win': return this.party(players[me] ?? { x: 0, y: 0 });
      case 'fail': return this.play('smoke', 0, 0, { follow: me, scale: 0.6 }); case 'cloud': return this.play('dark', 0, 0, { follow: me, scale: 0.8, alpha: 0.6 });
      case 'counter': { const to = (d, up = 14) => [e.x + e.dx * d, e.y + e.dy * d, { up }]; const go = (name, d, more) => { const [x, y, o] = to(d); return this.play(name, x, y, { ...o, ...more }); }; go('crit', 78, { scale: 1.5, wait: 0.16 }); // 반격: 맞부딪힌 빛은 보스 쪽에. 방패·무기·장벽이 보이게 나를 덮지 않는다
        if (e.cls === 'warrior') { go('hammer', 78, { up: 0, scale: 0.8, wait: 0.18 }); return go('spark', 34, { scale: 1.1, wait: 0.05 }); } if (e.cls === 'rogue') { go('claw', 70, { scale: 1.2, wait: 0.2, flip: flipTo(e.dx, e.dy) }); return go('cross', 50, { scale: 1.1, wait: 0.08 }); } go('plasma', 82, { scale: 0.6, wait: 0.12 }); return go('mana', 52, { scale: 0.9, wait: 0.05 }); }
      case 'ult': return this.ult(e, p ?? e); default: return null;
    }
  }
  /** 퍼지는 고리: tone 1 땅 · 2 얼음과 빛 · 3 독 · 4 빛의 일격 · 0 그 밖 */
  wave(e, at, style, evo, next) {
    if (style && e.tone !== 2) { const s = Math.min(1.9, Math.max(0.7, e.r / 88)); this.play(style.slam, e.x, e.y, { scale: s }); if (e.r > 90) this.play(next(style.boom), e.x, e.y, { scale: Math.min(1.7, e.r / 80), wait: 0.08 }); return null; }
    if (e.tone === 1) { if (evo('hammer')) this.play('quake', e.x, e.y, { ...at, scale: Math.min(1.4, e.r / 90) }); return this.play(e.keep ? 'slam' : e.r > 100 ? 'slam' : 'hammer', e.x, e.y, { ...at, scale: Math.min(1.8, e.r / (e.r > 100 ? 88 : 62)) }); }
    if (e.tone === 2) { if (evo('ice')) this.play('freeze', e.x, e.y, { ...at, scale: 0.9 }); return this.play(e.keep && e.r < 90 ? 'collect' : 'nova', e.x, e.y, { ...at, scale: e.keep && e.r < 90 ? 1 : Math.min(1.6, e.r / 112) }); }
    if (e.tone === 3) { if (e.keep) this.play('smoke', e.x, e.y, { scale: 1.2, alpha: 0.8 }); return this.play('splash', e.x, e.y, { ...at, scale: Math.min(2.4, e.r / 48) }); } if (e.tone === 4) return this.play('smite', e.x, e.y, { ...at, scale: Math.min(1.5, e.r / 70) }); return this.play('land', e.x, e.y, { ...at, scale: Math.min(1.6, e.r / 60) });
  }
  /** 보스의 줄 공격: 줄을 따라 솟는다. 나에게 가까운 곳부터 */
  along(e, name, who) {
    if (!SHOW[name]) return; const c = Math.cos(e.a); const s = Math.sin(e.a); const near = who ? Math.max(-e.len / 2, Math.min(e.len / 2, (who.x - e.x) * c + (who.y - e.y) * s)) : 0;
    for (let i = 0; i < 4; i++) { const u = near + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 72; if (Math.abs(u) <= e.len / 2) this.play(name, e.x + c * u, e.y + s * u, { scale: Math.max(0.6, Math.min(1.1, e.wide / 26)), wait: Math.ceil(i / 2) * 0.05 }); }
  }
  party(o) { for (let i = 0; i < 6; i++) { const a = -Math.PI * (0.15 + 0.14 * i); this.play('firework', o.x + Math.cos(a) * 190, o.y + Math.sin(a) * 190, { up: 90 + (i % 3) * 34, scale: 0.95, wait: 0.15 + i * 0.22 }); } return this.list.at(-1) ?? null; }
  /** 보스가 나타나는 순간 */
  arrive(boss) { const s = styleOf(boss.kind); this.play('gate', boss.x, boss.y, { scale: 1.6 }); this.play('thunder', boss.x, boss.y, { scale: 1.6, wait: 0.35 }); return this.play(s.come, boss.x, boss.y, { scale: 1.6, wait: 0.2 }); }
  /** 필살기: 전사 회오리 베기 · 도적 어둠 속의 난무 · 마법사 마법진과 별똥별 */
  ult(e, p) {
    const put = (name, dx, dy, wait, more) => this.play(name, p.x + dx, p.y + dy, { wait, ...more }); const follow = e.pl ?? 0;
    if (e.cls === 'warrior') { for (let i = 0; i < 10; i++) this.play('spin', 0, 0, { follow, up: 2 + (i % 3) * 9, scale: 1.25 + (i % 3) * 0.35, wait: i * 0.18, flip: i % 2 === 1 }); put('thunder', 0, 0, 1.75, { scale: 1.3 }); put('quake', 0, 0, 1.8, { scale: 1.5 }); put('sun', 0, 0, 1.8, { up: 30, scale: 1.6 }); }
    else if (e.cls === 'rogue') { for (let i = 0; i < 9; i++) { const a = i * 2.4; const r = 50 + ((i * 53) % 90); put(['flurry', 'cross', 'hands', 'claw', 'reap'][i % 5], Math.cos(a) * r, Math.sin(a) * r, i * 0.17, { up: i % 5 === 2 ? 0 : 8, scale: 1.1, flip: i % 2 === 1 }); } put('implode', 0, 0, 1.05, { up: 16, scale: 1.4 }); put('dark', 0, 0, 1.4, { scale: 0.9 }); }
    else { put('cast', 0, 0, 0, { scale: 1.35 }); put('hex', 0, 0, 0.1, { up: 18, scale: 1.3 }); for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.6; put('stars', Math.cos(a) * 95, Math.sin(a) * 95, 0.35 + i * 0.3, { scale: 1.15, flip: i % 2 === 1 }); put(['pillar', 'icespikes', 'bolt', 'mana'][i], Math.cos(a + 0.8) * 120, Math.sin(a + 0.8) * 120, 0.5 + i * 0.35, { scale: 0.9 }); } put('plasma', 0, 0, 2.05, { up: 20, scale: 1.2 }); }
    return null;
  }
  step(dt) { for (const o of this.list) { o.age += dt; o.x += o.dx * dt; o.y += o.dy * dt; } this.list = this.list.filter((o) => o.age < o.life); }
}
/** 그림 한 장의 자리. k = 0~1(한 번) 또는 흐른 초(되풀이) */
export function cut(name, k) { const f = FX[name]; const i = f.loop ? Math.floor(((((k / f.loop) % 1) + 1) % 1) * f.n) : Math.min(f.n - 1, Math.floor(k * f.n)); const [x, y] = f.at[i]; return [x, y, f.w, f.h]; }
export const looping = (name) => !!FX[name].loop; export const sheetOf = (name) => FX[name].s;
/** 놓는 점에서 그림 가운데까지 [오른쪽, 위] (점 단위) */
export const middle = (name) => { const f = FX[name]; return [f.w / 2 - f.ox, f.oy - f.h / 2]; };
