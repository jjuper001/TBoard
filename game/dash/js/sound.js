// 판타지 런 소리: 소리 파일 없이 브라우저가 바로 만든다 (Web Audio). 음악은 새로 지은 짧은 곡 둘(달리기·달빛 질주)
let ctx = null; let out = null; let musicOut = null; let on = true; let musicOn = true; let song = null; let next = 0; let beat = 0; let timer = null; const last = {};
export function unlock() { try { if (!ctx) { ctx = new (window.AudioContext ?? window.webkitAudioContext)(); const lim = ctx.createDynamicsCompressor(); lim.connect(ctx.destination); out = ctx.createGain(); out.gain.value = 0.3; out.connect(lim); musicOut = ctx.createGain(); musicOut.gain.value = 0.2; musicOut.connect(lim); } if (ctx.state !== 'running' && !document.hidden) ctx.resume(); } catch {} }
export const setSound = (v) => { on = v; }; export const setMusic = (v) => { musicOn = v; if (!v) stop(); else if (song) start(); };
document.addEventListener('visibilitychange', () => { if (ctx) (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {}); });
function tone(type, f0, f1, dur, vol, delay = 0, to = out, at = ctx.currentTime) { const t = at + delay; const o = ctx.createOscillator(); const g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(g).connect(to); o.start(t); o.stop(t + dur + 0.02); }
let buf = null; function noise(dur, vol, freq, delay = 0, to = out, at = ctx.currentTime) { if (!buf) { buf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate); const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const t = at + delay; const s = ctx.createBufferSource(); const f = ctx.createBiquadFilter(); const g = ctx.createGain(); s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(f).connect(g).connect(to); s.start(t); s.stop(t + dur); }
const run = (list, step, type = 'triangle', vol = 0.2, dur = 0.16) => list.forEach((f, i) => tone(type, f, f, dur, vol, i * step));
export const SOUNDS = {
  jump: [0.05, () => tone('sine', 330, 720, 0.16, 0.28)], again: [0.05, () => { tone('sine', 480, 1080, 0.15, 0.26); tone('triangle', 960, 1500, 0.1, 0.08, 0.04); }], land: [0.1, () => tone('sine', 170, 90, 0.07, 0.16)], slide: [0.2, () => noise(0.28, 0.3, 1400)],
  grab: [0.1, () => { tone('triangle', 700, 1000, 0.08, 0.24); noise(0.3, 0.14, 3200, 0.05); }], swing: [0.1, () => { tone('triangle', 520, 880, 0.12, 0.24); noise(0.35, 0.16, 900, 0.05); }], off: [0.1, () => tone('sine', 420, 820, 0.14, 0.22)], perfect: [0.2, () => run([784, 988, 1319, 1760], 0.05, 'square', 0.13)],
  candy: [0.035, (e) => { const f = [523, 587, 659, 784, 880, 1047, 1175, 1319][Math.min(7, Math.floor(((e.n ?? 1) % 40) / 5))]; tone('sine', f * 1.5, f * 1.6, 0.07, 0.13); }],
  potion: [0.1, () => run([523, 659, 784, 1047], 0.06, 'sine', 0.22)], power: [0.1, () => run([392, 523, 659, 784, 1047], 0.05, 'square', 0.12)], smash: [0.06, () => { noise(0.22, 0.5, 500); tone('square', 190, 60, 0.16, 0.16); }], hit: [0.2, () => { tone('sawtooth', 320, 90, 0.24, 0.24); noise(0.14, 0.3, 700); }], fall: [0.3, () => tone('sine', 700, 110, 0.45, 0.26)],
  spring: [0.1, () => { tone('sine', 180, 900, 0.28, 0.34); tone('triangle', 360, 1400, 0.2, 0.12, 0.03); }], ruby: [0.05, () => run([1047, 1568], 0.05, 'triangle', 0.2)], chest: [0.3, () => run([659, 880, 1109, 1319, 1760], 0.06, 'square', 0.13, 0.22)],
  raid: [1, () => { tone('sawtooth', 95, 48, 0.8, 0.34); noise(0.6, 0.4, 260); tone('square', 220, 110, 0.4, 0.1, 0.2); }], raidEnd: [1, () => run([523, 659, 784, 1047, 1319], 0.08, 'triangle', 0.22, 0.26)], pass: [0.6, () => run([784, 1175], 0.07, 'square', 0.12)],
  fever: [1, () => { run([523, 659, 784, 1047, 1319, 1568, 2093], 0.055, 'square', 0.13, 0.24); tone('sawtooth', 110, 880, 0.6, 0.1); }], calm: [0.5, () => run([1047, 784, 523], 0.07, 'sine', 0.18)], stage: [1, () => run([659, 784, 988, 1319], 0.09, 'triangle', 0.22, 0.26)], over: [1, () => run([523, 466, 392, 330, 262], 0.15, 'triangle', 0.26, 0.3)], record: [1, () => run([523, 659, 784, 1047, 784, 1047, 1319], 0.1, 'square', 0.14, 0.26)], tick: [0.1, () => tone('square', 660, 660, 0.09, 0.14)], go: [0.1, () => tone('square', 1047, 1047, 0.26, 0.16)],
};
export function play(e) { const s = SOUNDS[e.type]; if (!on || !ctx || ctx.state !== 'running' || !s) return; if (ctx.currentTime - (last[e.type] ?? -9) < s[0]) return; last[e.type] = ctx.currentTime; try { s[1](e); } catch {} }

// 음악: 단조로 지은 짧은 가락을 되풀이한다. 숫자 = 도에서 반음 몇 개 위인지 (9 = 라), null = 쉼
const NOTE = (n) => 261.63 * 2 ** (n / 12);
export const SONGS = {
  run: { bpm: 156, bass: [9, 5, 0, 4], lead: [21, null, 16, 12, 21, null, 24, 23, 21, null, 17, 12, 17, null, 21, 19, 16, null, 12, 7, 12, null, 16, 19, 23, null, 20, 16, 20, null, 23, 26] },
  fever: { bpm: 180, bass: [5, 7, 9, 9], lead: [17, 21, 24, 21, 29, 24, 21, 24, 19, 23, 26, 23, 31, 26, 23, 26, 21, 24, 28, 24, 33, 28, 24, 28, 33, 28, 24, 21, 24, 28, 33, 28] },
  raid: { bpm: 168, bass: [9, 9, 8, 4], lead: [21, 21, null, 20, 21, null, 16, null, 21, 21, null, 24, 23, null, 21, null, 20, 20, null, 23, 20, null, 17, null, 16, null, 20, null, 23, 26, 28, null] },
  title: { bpm: 100, bass: [9, 5, 0, 4], lead: [21, null, null, 16, null, null, 24, null, 21, null, null, 17, null, null, 12, null, 19, null, null, 16, null, null, 24, null, 23, null, null, 20, null, null, 16, null] },
};
function start() { if (timer) return; next = 0; timer = setInterval(() => {
  if (!ctx || ctx.state !== 'running' || !song) return; if (next < ctx.currentTime) next = ctx.currentTime + 0.05; const s = SONGS[song]; const step = 30 / s.bpm;
  while (next < ctx.currentTime + 0.25) { const i = beat % 32; const chord = s.bass[Math.floor(i / 8)]; const at = next; const n = s.lead[i]; if (n !== null) { tone('triangle', NOTE(n), NOTE(n), step * 1.5, 0.3, 0, musicOut, at); tone('square', NOTE(n), NOTE(n), step * 0.7, 0.05, 0, musicOut, at); } if (i % 2 === 0) tone('triangle', NOTE(chord - 24 + (i % 4 ? 12 : 0)), NOTE(chord - 24 + (i % 4 ? 12 : 0)), step * 1.2, 0.42, 0, musicOut, at); if (song !== 'title') { if (i % 4 === 0) tone('sine', 150, 45, 0.12, 0.6, 0, musicOut, at); if (i % 4 === 2) noise(0.1, 0.4, 1900, 0, musicOut, at); noise(0.03, 0.12, 8000, 0, musicOut, at); } if (i % 8 === 4) for (const k of [0, 4, 7]) tone('sine', NOTE(chord + (k === 4 && [9, 4].includes(chord) ? 3 : k)), NOTE(chord + (k === 4 && [9, 4].includes(chord) ? 3 : k)), step * 3, 0.08, 0, musicOut, at); next += step; beat++; }
}, 60); }
function stop() { clearInterval(timer); timer = null; }
/** 'title' | 'run' | 'raid' | 'fever' | null */
export function music(name) { if (song === name) return; song = name; beat = 0; if (name && musicOn) start(); else stop(); }
export const state = () => ({ song, playing: !!timer, running: ctx?.state === 'running' });
