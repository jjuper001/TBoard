// 판타지 서바이벌 소리: 소리 파일 없이 브라우저가 바로 만든다 (Web Audio). 효과음은 여기, 배경음악은 music.js
import { Music } from './music.js?v=9d5687ab';

const MUSIC_VOL = 0.34;
let ctx = null; let on = true; let out = null;
let music = null; let musicOut = null; let musicOn = true; let track = null; let quiet = false; let heat = 0;
const last = {};

/** 첫 누르기 안에서 불러야 휴대폰에서 소리가 난다 */
export function unlock() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext ?? window.webkitAudioContext)();
      const limit = ctx.createDynamicsCompressor(); limit.connect(ctx.destination); // 소리가 겹쳐도 찢어지지 않게
      out = ctx.createGain(); out.gain.value = 0.3; out.connect(limit);
      musicOut = ctx.createGain(); musicOut.gain.value = 0; musicOut.connect(limit);
      music = new Music(ctx, musicOut);
    }
    if (ctx.state !== 'running' && !document.hidden) ctx.resume();
    tune();
  } catch {}
}
export const setSound = (v) => { on = v; };

/** 지금 상황에 맞게 배경음악을 맞춘다 */
function tune() {
  if (!music) return;
  music.heat = heat;
  music.play(musicOn ? track : null);
  musicOut.gain.setTargetAtTime(MUSIC_VOL * (quiet ? 0.4 : 1), ctx.currentTime, 0.08);
}
export const setMusic = (v) => { musicOn = v; tune(); };
/** 곡 바꾸기: 'title' | 지역 이름 | 'boss' | null(멈춤) */
export function playMusic(name) { if (track !== name) { track = name; tune(); } }
/** 고르는 창·멈춤에서는 작게 */
export function hush(v) { if (quiet !== v) { quiet = v; tune(); } }
/** 0~1: 시간이 흐를수록 악기가 늘어난다 */
export function setHeat(v) { heat = v; if (music) music.heat = v; }

// 다른 앱으로 가거나 화면을 끄면 소리를 모두 멈춘다
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {});
});

function tone(type, f0, f1, dur, vol, delay = 0) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
}
let noiseBuf = null;
function noise(dur, vol, freq, delay = 0) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + delay; const s = ctx.createBufferSource(); const f = ctx.createBiquadFilter(); const g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(80, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + dur);
}
const chord = (list, step, dur = 0.25, type = 'square', vol = 0.16, delay = 0) => list.forEach((f, i) => tone(type, f, f, dur, vol, delay + i * step));
const bite = (delay, freq, vol) => noise(0.075, vol, freq, delay); // 베어 무는 소리

// 이름 → [다시 낼 수 있는 간격(초), 소리]
const SOUNDS = {
  shoot: [0.09, () => tone('square', 720, 340, 0.07, 0.05)],
  throw: [0.12, () => tone('triangle', 300, 560, 0.12, 0.12)],
  whip: [0.12, () => noise(0.09, 0.16, 5200)],
  fire: [0.15, () => noise(0.2, 0.15, 1400)],
  ice: [0.12, () => tone('sine', 1500, 900, 0.1, 0.09)],
  glass: [0.15, () => { tone('triangle', 1900, 700, 0.09, 0.08); noise(0.12, 0.07, 6000); }],
  bolt: [0.12, () => noise(0.25, 0.22, 3200)],
  boom: [0.1, () => noise(0.28, 0.26, 700)],
  kill: [0.05, () => tone('square', 190, 70, 0.06, 0.05)],
  // 보석은 클수록 높고 길게
  gem0: [0.045, () => tone('sine', 1050 + Math.random() * 250, 1500, 0.06, 0.09)],
  gem1: [0.08, () => chord([1175, 1568], 0.045, 0.1, 'sine', 0.13)],
  gem2: [0.12, () => chord([1319, 1760, 2349], 0.05, 0.16, 'triangle', 0.16)],
  // 먹은 아이템마다 다른 소리 (음식은 뒤에 회복 소리가 겹친다)
  apple: [0.1, () => { bite(0, 6500, 0.3); bite(0.11, 5200, 0.22); tone('triangle', 900, 1400, 0.08, 0.1, 0.02); }],
  meat: [0.1, () => { for (let i = 0; i < 3; i++) bite(i * 0.13, 1500 - i * 250, 0.4); chord([262, 330, 392], 0.09, 0.28, 'triangle', 0.2); }],
  vacuum: [0.3, () => { tone('sine', 160, 1500, 0.7, 0.2); tone('triangle', 240, 2200, 0.7, 0.1, 0.06); chord([1568, 1760, 2093, 2637], 0.07, 0.14, 'sine', 0.1); }],
// 직업별 필살기
  ult_warrior: [0.5, () => { for (let i = 0; i < 9; i++) { noise(0.16, 0.34, 2600 - i * 120, i * 0.2); tone('sawtooth', 130 + i * 16, 300 + i * 24, 0.16, 0.1, i * 0.2); } noise(0.6, 0.6, 1800, 1.84); tone('sine', 160, 30, 0.6, 0.5, 1.84); }],
  ult_rogue: [0.5, () => { for (let i = 0; i < 15; i++) { tone('triangle', 1500 + (i % 3) * 420, 500, 0.06, 0.12, 0.08 + i * 0.092); noise(0.05, 0.2, 7000, 0.08 + i * 0.092); } tone('square', 2400, 300, 0.3, 0.14, 1.56); noise(0.5, 0.55, 3200, 1.56); tone('sine', 140, 32, 0.5, 0.45, 1.56); }],
  ult_mage: [0.5, () => { tone('sine', 110, 880, 1.15, 0.2); chord([262, 330, 392, 523, 659, 784], 0.17, 0.5, 'triangle', 0.12); for (let i = 0; i < 6; i++) { noise(0.22, 0.24, 2200, 1.17 + i * 0.2); tone('sine', 900 - i * 60, 180, 0.2, 0.12, 1.17 + i * 0.2); } noise(0.9, 0.65, 2600, 2.39); tone('sine', 170, 26, 0.9, 0.55, 2.39); }],
  chest: [0.3, () => { noise(0.07, 0.25, 1800); chord([392, 523, 659, 784, 1047, 1319], 0.08); }],
  evolve: [0.5, () => { tone('sawtooth', 220, 1760, 0.55, 0.1, 0.35); chord([1047, 1319, 1568, 2093, 2637], 0.06, 0.4, 'sine', 0.16, 0.8); }],
  mission: [1, () => { chord([523, 784, 523, 1047], 0.11, 0.2, 'square', 0.13); tone('sine', 131, 131, 0.5, 0.3); }],
  star: [0.05, () => chord([1319, 1976, 2637], 0.05, 0.22, 'sine', 0.16)],
  clear: [1, () => { chord([523, 659, 784, 1047, 1319, 1568], 0.09, 0.35, 'square', 0.13); tone('sine', 200, 900, 0.9, 0.16, 0.3); }],
  fail: [1, () => chord([392, 330, 262], 0.16, 0.3, 'triangle', 0.2)],
  ready: [1, () => chord([523, 659, 784], 0.1, 0.25, 'triangle', 0.2)],
  // 보스 보물: 떨어질 때와 열 때
  drop: [0.5, () => { tone('sine', 110, 55, 0.4, 0.4); chord([784, 988, 1175, 1568], 0.09, 0.35, 'triangle', 0.18, 0.1); }],
  treasure: [0.8, () => {
    noise(0.35, 0.35, 900); tone('sine', 98, 49, 0.7, 0.42);
    chord([392, 392, 392, 523], 0.13, 0.2, 'square', 0.13); chord([262, 262, 262, 330], 0.13, 0.2, 'sawtooth', 0.08);
    for (const f of [523, 659, 784, 1047]) tone('square', f, f, 0.95, 0.09, 0.56);
    chord([1568, 2093, 2637, 3136, 2637, 3136, 4186], 0.075, 0.22, 'sine', 0.09, 0.66);
  }],
  hurt: [0.2, () => tone('sawtooth', 220, 70, 0.18, 0.2)],
  heal: [0.2, () => chord([523, 784], 0.07, 0.15, 'sine')],
  levelup: [0.3, () => chord([523, 659, 784, 1047], 0.07)],
  boss: [1, () => chord([110, 104, 98], 0.22, 0.4, 'sawtooth', 0.22)],
  counter: [0.2, () => { tone('triangle', 2090, 1980, 0.5, 0.34, 0.08); tone('triangle', 3140, 2960, 0.36, 0.2, 0.08); tone('square', 1240, 1180, 0.1, 0.12, 0.08); noise(0.09, 0.6, 5200, 0.08); tone('sine', 170, 60, 0.22, 0.4, 0.08); }],
  dash: [0.2, () => { noise(0.22, 0.3, 2600); tone('sawtooth', 150, 420, 0.18, 0.1); }],
  jump: [0.2, () => tone('sine', 260, 720, 0.22, 0.2)],
  blink: [0.2, () => chord([880, 1320, 1760], 0.035, 0.16, 'sine', 0.14)],
  warn0: [0.3, () => tone('triangle', 520, 520, 0.12, 0.16)],
  warn1: [0.3, () => { tone('square', 440, 440, 0.12, 0.1); tone('square', 440, 440, 0.12, 0.1, 0.18); }],
  warn3: [0.3, () => { for (let i = 0; i < 4; i++) { tone('sawtooth', 660, 220, 0.2, 0.17, i * 0.17); tone('square', 110, 80, 0.2, 0.14, i * 0.17); } }],
  warn2: [0.3, () => { for (let i = 0; i < 3; i++) tone('sawtooth', 330, 300, 0.16, 0.16, i * 0.2); }],
  stay: [0.2, () => chord([196, 294, 392], 0.05, 0.3, 'triangle', 0.22)],
  quake: [0.15, () => noise(0.3, 0.26, 500)],
  beam: [0.15, () => tone('sawtooth', 1200, 300, 0.16, 0.07)],
  chip: [0.12, () => noise(0.06, 0.12, 1400)],
  smash: [0.08, () => { noise(0.2, 0.22, 1100); tone('triangle', 190, 90, 0.14, 0.14); }],
  wave: [0.12, () => noise(0.22, 0.2, 900)],
  cloud: [1, () => { noise(0.55, 0.34, 420); tone('sawtooth', 70, 46, 0.9, 0.2); }],
  over: [1, () => chord([392, 330, 262, 196], 0.2, 0.4, 'triangle', 0.25)],
  win: [1, () => chord([523, 659, 784, 1047, 784, 1047, 1319], 0.12, 0.35)],
};

/** 게임에서 생긴 일 → 소리 이름들 */
export const soundsOf = (e) => {
  switch (e.type) {
    case 'sfx': return [e.name];
    case 'skill': case 'pick': return [e.kind];
    case 'ult': return [`ult_${e.cls}`];
    case 'warn': return [`warn${e.p}`];
    case 'gem': return [`gem${e.size}`];
    case 'chest': return [e.boss ? 'treasure' : 'chest', ...(e.evolved ? ['evolve'] : [])];
    default: return [e.type];
  }
};
export const has = (name) => name in SOUNDS;
export const playEvent = (e) => soundsOf(e).forEach(play);

export function play(name) {
  if (!on || !ctx || ctx.state !== 'running' || !SOUNDS[name]) return;
  const [gap, fn] = SOUNDS[name];
  if (ctx.currentTime - (last[name] ?? -9) < gap) return;
  last[name] = ctx.currentTime;
  try { fn(); } catch {}
}

/** 화면 시험용: 지금 나오는 곡 */
export const state = () => ({ track: music?.name ?? null, running: ctx?.state === 'running', volume: musicOut?.gain.value ?? 0 });
