// 판타지 서바이벌 배경음악: 이 게임을 위해 새로 지은 곡들을(처음 화면·보스 + 지역마다 하나) 브라우저가 바로 연주한다 (음악 파일 없음). DOM 없음
// 한 마디 = 8칸(8분음표). 가락은 음 이름, '-' 앞 음을 이어 감, '.' 쉼. chords는 마디마다 화음 하나
// kick·snare = 북을 치는 칸(한 마디 0~7), hat = 챙챙 소리의 크기, chop = 잘게 쪼갠 화음의 소리와 크기, bass = 낮은 음을 치는 칸

export const TRACKS = {
  // 처음 화면: 느리고 쓸쓸하게
  title: {
    bpm: 84, lead: 'triangle', leadVol: 0.2, drums: 0,
    chords: 'Am F C G Am F E E',
    melody: `
      E4 - - - A4 - B4 -   C5 - - - A4 - - -   G4 - - - E4 - G4 -   D5 - - - B4 - - -
      C5 - - - B4 - A4 -   F4 - - - A4 - - -   G#4 - - - B4 - - -  E4 - - - . . . .`,
  },
  // ── 지역마다 다른 전투 음악 (사용자 요청 2026-12-27). 이름은 data.js의 MAPS와 같다 ──
  // 풀숲: 빠르게 몰아침. 앞 8마디와 뒤 8마디가 번갈아 나온다
  forest: {
    bpm: 146, lead: 'square', leadVol: 0.085, drums: 1,
    chords: 'Am Am F G Am C Dm E  F G Em Am F G E E',
    melody: `
      A4 - C5 E5 - D5 C5 B4   C5 - A4 - E4 - A4 B4   C5 - F5 - E5 D5 C5 A4   B4 - D5 - G5 - F5 D5
      E5 - - C5 A4 - C5 E5    G5 - E5 - C5 - D5 E5   F5 - D5 - A4 - D5 F5    E5 - D5 - B4 - G#4 -
      A5 - G5 F5 - C5 F5 -    G5 - F5 D5 - B4 D5 -   E5 - G5 - B4 - E5 -     C5 - B4 A4 - . A4 C5
      F5 - E5 - C5 - A4 C5    D5 - G5 - F5 - D5 -    E5 - F5 E5 D5 - B4 -    G#4 - B4 - E5 - . .`,
  },
  // 사막: 한 음씩 미끄러지는 이국의 가락, 손북
  desert: {
    bpm: 132, lead: 'sawtooth', leadVol: 0.065, drums: 1, kick: [0, 3, 6], snare: [2, 5, 7], hat: 0.5, chop: ['triangle', 0.045], bass: [0, 3, 4, 6],
    chords: 'E E F E  Am F E E  E F G F  Dm F E E',
    melody: `
      E5 - F5 E5 D5 C5 B4 -    G#4 - B4 - D5 C5 B4 -    A4 - C5 F5 E5 - C5 A4   B4 - - - G#4 - E4 -
      A4 - B4 C5 D5 - C5 B4    A4 - F4 - A4 C5 B4 A4    G#4 - A4 B4 C5 - B4 A4  G#4 - - - . . B4 D5
      E5 - G#5 - A5 G#5 F5 E5  F5 - A5 - G5 F5 E5 D5    B4 - D5 - G5 F5 E5 D5   C5 - F5 E5 D5 C5 A4 -
      D5 - F5 - A5 G5 F5 E5    F5 E5 D5 C5 A4 - C5 -    B4 C5 B4 A4 G#4 - B4 -  E4 - - - . . . .`,
  },
  // 호수: 맑고 넘실거리는 장조
  lake: {
    bpm: 126, lead: 'triangle', leadVol: 0.2, drums: 1, kick: [0, 5], snare: [4], hat: 0.55, chop: ['sine', 0.075], bass: [0, 3, 6],
    chords: 'D A Bm G  D G A A  G A F#m Bm  G Em A D',
    melody: `
      F#4 - A4 - D5 - - E5      C#5 - A4 - E4 - A4 -      B4 - D5 - F#5 - E5 D5    B4 - - - G4 - B4 -
      A4 - D5 - F#5 - A5 -      G5 - F#5 - D5 - B4 -      E5 - - D5 C#5 - B4 -     A4 - - - . . A4 B4
      B4 - D5 - G5 - F#5 E5     E5 - C#5 - A4 - C#5 -     A4 - C#5 - F#5 - E5 C#5  D5 - - - B4 - F#4 -
      G4 - B4 - D5 - G5 -       E5 - G5 - F#5 - E5 -      C#5 - E5 - A5 - G5 E5    D5 - - - - - . .`,
  },
  // 설산: 종소리처럼 높고 차갑게
  snow: {
    bpm: 118, lead: 'sine', leadVol: 0.24, drums: 1, kick: [0, 4], snare: [6], hat: 0.8, chop: ['triangle', 0.06], bass: [0, 4],
    chords: 'Bm G D A  Bm G Em F#  G A Bm D  Em G F# F#',
    melody: `
      F#5 - - B5 - - F#5 -    D5 - - G5 - - D5 -      A5 - F#5 - D5 - F#5 -    E5 - - - C#5 - E5 -
      B5 - - A5 F#5 - D5 -    B4 - D5 - G5 - F#5 -    E5 - G5 - B5 - G5 -      F#5 - - - A#4 - C#5 -
      D5 - G5 - B5 - A5 G5    A5 - E5 - C#5 - E5 -    F#5 - D5 - B4 - D5 -     F#5 - A5 - - - F#5 -
      G5 - E5 - B4 - E5 -     D5 - B4 - G4 - B4 -     C#5 - E5 - A#5 - F#5 -   F#5 - - - . . . .`,
  },
  // 돌산: 무거운 발걸음, 낮은 가락
  rock: {
    bpm: 138, lead: 'square', leadVol: 0.09, drums: 1, kick: [0, 2, 4, 7], snare: [2, 6], hat: 0.4, chop: ['sawtooth', 0.018], bass: [0, 1, 2, 4, 5, 6],
    chords: 'Em Em C D  Em G D Em  Am Em C D  Am C D B',
    melody: `
      E4 E4 - G4 - E4 A4 -    G4 - E4 - D4 - E4 -     C4 - E4 G4 - C5 - B4    A4 - F#4 - D4 - F#4 -
      E4 E4 - G4 - B4 E5 -    D5 - B4 - G4 - B4 -     A4 - D5 - C5 B4 A4 F#4  E4 - - - . . E4 G4
      A4 A4 - C5 - A4 E5 -    G4 - B4 - E5 - D5 B4    C5 - G4 - E4 - G4 -     F#4 - A4 - D5 - C5 -
      C5 - A4 - E4 - A4 -     E5 - C5 - G4 - C5 -     D5 - A4 - F#4 - A4 -    B4 - D#5 - F#5 - . .`,
  },
  // 성 내부: 건반처럼 또각또각 달리는 옛 궁정풍
  castle: {
    bpm: 140, lead: 'square', leadVol: 0.07, drums: 1, kick: [0, 4], snare: [2, 6], hat: 0.35, chop: ['sawtooth', 0.02], bass: [0, 2, 4, 6],
    chords: 'Dm A Dm C  F C Gm A  Dm Gm C F  A# Gm A Dm',
    melody: `
      D5 E5 F5 D5 A5 - F5 D5    C#5 D5 E5 C#5 A4 - C#5 E5  F5 E5 D5 F5 A5 - D5 F5   E5 D5 C5 E5 G5 - C5 E5
      A5 G5 F5 A5 C5 - F5 A5    G5 F5 E5 G5 C5 - E5 G5     D5 G5 A#5 G5 D5 - G4 A#4 A4 C#5 E5 G5 E5 C#5 A4 -
      D5 A4 F4 A4 D5 F5 E5 D5   G5 D5 A#4 D5 G5 A5 G5 F5   E5 C5 G4 C5 E5 G5 F5 E5  F5 C5 A4 C5 F5 A5 G5 F5
      D5 F5 A#5 A5 G5 F5 E5 D5  A#4 D5 G5 F5 E5 D5 C5 A#4  A4 C#5 E5 A5 G5 E5 C#5 E5 D5 - - - . . . .`,
  },
  // 지하 던전: 느리고 음산하게, 반음씩 기어드는 가락
  dungeon: {
    bpm: 108, lead: 'triangle', leadVol: 0.21, drums: 1, kick: [0, 3], snare: [6], hat: 0.3, chop: ['sine', 0.06], bass: [0, 5],
    chords: 'Cm Cm G# G  Cm Fm C# G  Fm Cm G# G  C# Cm G Cm',
    melody: `
      C5 - - - D#5 - D5 C5    B4 - C5 - G4 - - -       G#4 - - C5 - - D#5 -   D5 - C#5 - B4 - G4 -
      C5 - D#5 - F#5 - G5 -   F5 - D#5 - C5 - G#4 -    C#5 - - F5 - - E5 D#5  D5 - - - B4 - . .
      G#4 - C5 - F5 - E5 F5   D#5 - D5 - C5 - B4 C5    G#4 - A4 - A#4 - B4 -  C5 - B4 - G4 - F#4 G4
      C#5 - F5 - G#5 - F5 -   G5 - F#5 - D#5 - C5 -    B4 - D5 - F5 - D5 B4   C5 - - - . . . .`,
  },
  // 보스: 더 빠르고 낮게 으르렁거림
  boss: {
    bpm: 168, lead: 'sawtooth', leadVol: 0.075, drums: 2,
    chords: 'Dm Dm A# A Dm Gm A# A',
    melody: `
      D5 D5 . D5 F5 - E5 D5   C#5 - D5 - A4 - . A4   A#4 - D5 - F5 - D5 -    E5 - C#5 - A4 - C#5 -
      D5 - A5 - G5 F5 E5 F5   G5 - F5 D5 - A#4 D5 -  F5 - E5 D5 - A#4 D5 F5  E5 - - - C#5 - A4 -`,
  },
};

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 음 이름 → 반음 번호 (A4 = 69) */
export function midi(name) {
  const m = /^([A-G])(#?)(\d)$/.exec(name);
  if (!m) throw new Error(`없는 음: ${name}`);
  return SEMI[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) + 1) * 12;
}
export const hz = (n) => 440 * 2 ** ((n - 69) / 12);

/** 글로 적은 곡을 칸마다의 음으로 */
export function compile(t) {
  const chords = t.chords.trim().split(/\s+/).map((c) => {
    const minor = c.endsWith('m'); const root = midi(`${minor ? c.slice(0, -1) : c}2`);
    return { root, notes: [0, minor ? 3 : 4, 7, 12] };
  });
  const cells = t.melody.trim().split(/\s+/); const notes = [];
  cells.forEach((c, i) => {
    if (c === '-' || c === '.') return;
    let len = 1; while (cells[i + len] === '-') len++;
    notes[i] = { note: midi(c), len };
  });
  return { ...t, chords, notes, steps: cells.length, stepSec: 30 / t.bpm };
}
const SONGS = Object.fromEntries(Object.entries(TRACKS).map(([k, t]) => [k, compile(t)]));

const noises = new WeakMap();
function noise(ctx) {
  if (!noises.has(ctx)) {
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noises.set(ctx, b);
  }
  return noises.get(ctx);
}
function tone(ctx, out, type, f, t, dur, vol, to = f) {
  const o = ctx.createOscillator(); const g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.setValueAtTime(vol, t + Math.max(0.009, dur * 0.55)); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.01);
}
function hiss(ctx, out, t, dur, vol, type, freq) {
  const s = ctx.createBufferSource(); const f = ctx.createBiquadFilter(); const g = ctx.createGain();
  s.buffer = noise(ctx); f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + dur);
}

/** 한 칸 연주. heat 0~1 = 게임이 흐를수록 악기가 늘어난다 */
export function playStep(ctx, out, name, index, t, heat = 1) {
  const s = SONGS[name]; const i = index % s.steps; const beat = i % 8; const sec = s.stepSec;
  const { root, notes } = s.chords[Math.floor(i / 8)];
  const lead = s.notes[i];
  if (lead) {
    const dur = lead.len * sec * 0.94;
    tone(ctx, out, s.lead, hz(lead.note), t, dur, s.leadVol);
    if (s.drums && heat > 0.55) tone(ctx, out, 'square', hz(lead.note - 12), t, dur, s.leadVol * 0.4);
  }
  if (!s.drums) { // 처음 화면: 하프처럼 흩어지는 화음
    if (beat === 0) tone(ctx, out, 'sine', hz(root), t, sec * 7.5, 0.22);
    tone(ctx, out, 'sine', hz(root + 24 + notes[[0, 1, 2, 3, 2, 1, 2, 1][beat]]), t, sec * 1.6, 0.07);
    return;
  }
  // 낮은 음: 둥둥둥둥
  if (!s.bass || s.bass.includes(beat)) tone(ctx, out, 'triangle', hz(root + (beat % 4 === 3 ? 12 : 0)), t, sec * 0.8, 0.26);
  // 잘게 쪼갠 화음 (한 칸에 두 번)
  const [voice, loud] = s.chop ?? ['square', 0.022];
  if (heat > 0.2) for (let k = 0; k < 2; k++) tone(ctx, out, voice, hz(root + 24 + notes[(beat * 2 + k) % 4]), t + (k * sec) / 2, sec * 0.38, loud);
  // 북
  const kick = s.kick ? s.kick.includes(beat) : s.drums === 2 ? beat % 2 === 0 : beat === 0 || beat === 4 || beat === 5;
  if (kick) tone(ctx, out, 'sine', 150, t, 0.13, 0.42, 42);
  if (s.snare ? s.snare.includes(beat) : beat === 2 || beat === 6) hiss(ctx, out, t, 0.13, 0.17, 'bandpass', 1900);
  if (heat > 0.35 || s.drums === 2) hiss(ctx, out, t, 0.035, (beat % 2 ? 0.075 : 0.045) * (s.hat ?? 1), 'highpass', 7500);
}

/** 곡을 이어서 연주하는 기계. 소리는 조금 앞서 예약해 화면이 바빠도 박자가 흔들리지 않는다 */
export class Music {
  constructor(ctx, out) {
    this.ctx = ctx; this.out = out; this.name = null; this.heat = 0; this.timer = null; this.bus = null;
  }

  play(name) {
    if (this.name === name) return;
    this.stop(0.35);
    if (!name) return;
    this.name = name; this.step = 0; this.next = this.ctx.currentTime + 0.12;
    this.bus = this.ctx.createGain(); this.bus.connect(this.out);
    this.timer = setInterval(() => this.fill(), 60);
    this.fill();
  }

  fill() {
    const now = this.ctx.currentTime; const sec = SONGS[this.name].stepSec;
    if (this.next < now - 0.05) this.next = now + 0.05; // 멈춰 있었으면 밀린 음을 한꺼번에 내지 않는다
    while (this.next < now + 0.28) { playStep(this.ctx, this.bus, this.name, this.step++, this.next, this.heat); this.next += sec; }
  }

  stop(fade = 0.2) {
    clearInterval(this.timer); this.name = null;
    const b = this.bus; this.bus = null;
    if (!b) return;
    const t = this.ctx.currentTime; b.gain.setValueAtTime(1, t); b.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => b.disconnect(), fade * 1000 + 400);
  }
}
