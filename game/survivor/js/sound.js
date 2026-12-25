// 밤의 생존자 소리: 소리 파일 없이 브라우저가 바로 만든다 (Web Audio). 효과음은 여기, 배경음악은 music.js
import { Music } from './music.js?v=35560f9';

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
/** 곡 바꾸기: 'title' | 'battle' | 'boss' | null(멈춤) */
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
function noise(dur, vol, freq) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime; const s = ctx.createBufferSource(); const f = ctx.createBiquadFilter(); const g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(80, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + dur);
}
const chord = (list, step, dur = 0.25, type = 'square', vol = 0.16) => list.forEach((f, i) => tone(type, f, f, dur, vol, i * step));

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
  gem: [0.045, () => tone('sine', 1050 + Math.random() * 250, 1500, 0.06, 0.09)],
  hurt: [0.2, () => tone('sawtooth', 220, 70, 0.18, 0.2)],
  heal: [0.2, () => chord([523, 784], 0.07, 0.15, 'sine')],
  levelup: [0.3, () => chord([523, 659, 784, 1047], 0.07)],
  chest: [0.3, () => chord([392, 523, 659, 784, 1047, 1319], 0.08)],
  boss: [1, () => chord([110, 104, 98], 0.22, 0.4, 'sawtooth', 0.22)],
  cloud: [1, () => { noise(0.55, 0.34, 420); tone('sawtooth', 70, 46, 0.9, 0.2); }],
  over: [1, () => chord([392, 330, 262, 196], 0.2, 0.4, 'triangle', 0.25)],
  win: [1, () => chord([523, 659, 784, 1047, 784, 1047, 1319], 0.12, 0.35)],
};

export function play(name) {
  if (!on || !ctx || ctx.state !== 'running' || !SOUNDS[name]) return;
  const [gap, fn] = SOUNDS[name];
  if (ctx.currentTime - (last[name] ?? -9) < gap) return;
  last[name] = ctx.currentTime;
  try { fn(); } catch {}
}

/** 화면 시험용: 지금 나오는 곡 */
export const state = () => ({ track: music?.name ?? null, running: ctx?.state === 'running', volume: musicOut?.gain.value ?? 0 });
