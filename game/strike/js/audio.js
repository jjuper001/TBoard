// 새 비행기 슈팅의 소리: 받은 파일(snd/, CC0)을 틀고, 파일이 없는 소리나 못 받은 소리는 1945 FF의 만든 소리(skies/js/sound.js)로 대신한다
import * as synth from '../../skies/js/sound.js?v=4bea1574';
/** 되풀이하는 곡: 이름(판의 music) → 파일과 한 바퀴 길이(초). 앞뒤로 PAD초씩 이어진 소리가 덧붙어 있어 가운데만 돌리면 틈이 없다 */
export const PAD = 0.3; export const LOOPS = { forest: { file: 'stage', length: 38.4, vol: 0.62 }, boss: { file: 'boss', length: 588000 / 44100, vol: 0.66 } };
/** 한 번 나는 소리: [파일, 크기, 가장 짧은 틈(초), 더할 것 { times 되풀이, step 되풀이 틈, cut 이만큼만, rate 높낮이, vary 높낮이 섞기, also 만든 소리도 함께 }] */
export const SHOTS = {
  vulcan: ['gun', 0.1, 0.095, { vary: 0.08 }], boom: ['boom', 0.62, 0.07, { vary: 0.16 }], burst: ['burst', 0.6, 0.25, { cut: 1.3, vary: 0.08 }], death: ['burst', 1.1, 1, {}],
  hurt: ['hurt', 1, 0.1, {}], hit: ['hurt', 0.06, 0.11, { rate: 1.35, vary: 0.12 }], /* 내 총이 적에 맞을 때: 내가 맞는 소리와 같은 파일을 아주 작고 조금 높게 */ pick: ['item', 0.6, 0.1, {}], big: ['bomb', 0.95, 0.3, { also: true }], special: ['special', 0.6, 0.3, {}],
  warn: ['alert', 0.62, 0.4, { times: 4, step: 0.36 }], clear: ['win', 0.9, 0.5, {}], down: ['over', 0.95, 0.5, {}], button: ['button', 0.7, 0.05, {}],
};
const FILES = [...new Set([...Object.values(LOOPS).map((l) => l.file), ...Object.values(SHOTS).map((s) => s[0])])];
const raw = {}; const bufs = {}; const last = {}; let on = true; let musicOn = true; let track = null; let warm = 0.5; let now = null;
/** 파일마다: 받는 중 → 받음 | 없음 */
export const state = Object.fromEntries(FILES.map((f) => [f, '받는 중']));
export function load() { for (const f of FILES) raw[f] ??= fetch(new URL(`../snd/${f}.mp3`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).catch(() => { state[f] = '없음'; tune(); return null; }); }
const decode = (f, ctx) => { bufs[f] ??= raw[f].then((d) => d && ctx.decodeAudioData(d)).then((b) => { if (!b) return; bufs[f] = b; state[f] = '받음'; tune(); }).catch(() => { state[f] = '없음'; tune(); }); };
const ready = (f) => (state[f] === '받음' ? bufs[f] : null);
export function unlock() { synth.unlock(); const g = synth.graph(); if (!g) return; load(); for (const f of FILES) decode(f, g.ctx); }
/** 틀어야 할 곡과 지금 나오는 곡을 맞춘다. 파일을 받는 중이면 조용히 기다리고, 못 받았으면 만든 곡 */
function tune() {
  const g = synth.graph(); const loop = LOOPS[track]; const own = loop && state[loop.file] !== '없음'; synth.playMusic(own ? null : track, warm); if (!g) return; const want = musicOn && own && ready(loop.file) ? track : null; if ((now?.name ?? null) === want) return; const { ctx } = g; const t = ctx.currentTime;
  if (now) { now.gain.gain.setTargetAtTime(0, t, 0.12); now.source.stop(t + 0.7); now = null; } if (!want) return;
  const source = ctx.createBufferSource(); const gain = ctx.createGain(); source.buffer = ready(loop.file); source.loop = true; source.loopStart = PAD / 2; source.loopEnd = PAD / 2 + loop.length; gain.gain.value = loop.vol; source.connect(gain).connect(g.musicOut); source.start(t, PAD); now = { name: want, source, gain };
}
/** 소리를 틀 수 있는데 아직 준비가 덜 됐나 */
export const pending = () => !!synth.graph() && Object.values(state).some((v) => v === '받는 중');
export const playing = () => now?.name ?? null; export const wanted = () => track; /** 시험용: 소리마다 부른 횟수 */ export const asked = {};
/** 경고음이 다 울리는 데 걸리는 시간(초): 그 뒤에 보스 음악을 튼다 (사용자 결정 2026-12-31) */
export const WARN = SHOTS.warn[3].times * SHOTS.warn[3].step + 0.06;
export const setSound = (v) => { on = v; synth.setSound(v); }; export const setMusic = (v) => { musicOn = v; synth.setMusic(v); tune(); };
export function playMusic(name, heat = 0.5) { warm = heat; if (track !== name) { track = name; tune(); } else if (!LOOPS[name] || state[LOOPS[name].file] === '없음') synth.playMusic(name, heat); }
/** 만든 소리로 대신할 때의 이름 */
const STAND = { burst: 'boom', death: 'big', special: 'soar', button: 'reload' };
export function play(e) {
  asked[e.type] = (asked[e.type] ?? 0) + 1;
  const s = SHOTS[e.type]; const g = synth.graph(); const buf = s && g && ready(s[0]); if (!buf) { synth.play(STAND[e.type] ? { ...e, type: STAND[e.type] } : e); return; } if (!on) return; const { ctx, out } = g; const t = ctx.currentTime; if (t - (last[e.type] ?? -9) < s[2]) return; last[e.type] = t; const [, vol, , { times = 1, step = 0, cut = 0, rate = 1, vary = 0, also }] = s; if (also) synth.play(e);
  for (let i = 0; i < times; i++) { const q = ctx.createBufferSource(); const v = ctx.createGain(); const at = t + i * step; q.buffer = buf; q.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary); v.gain.setValueAtTime(vol * Math.min(1, e.size ?? 1), at); if (cut) { v.gain.setValueAtTime(vol * Math.min(1, e.size ?? 1), at + cut * 0.45); v.gain.linearRampToValueAtTime(0, at + cut); } q.connect(v).connect(out); q.start(at); if (cut) q.stop(at + cut + 0.02); }
}
