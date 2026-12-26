// 걷는 모습: 서 있는 그림 한 장을 몸통·왼다리·오른다리로 나눠 한 걸음을 열두 장면으로 만든다 (사용자 요청 2026-12-26 "걷는 모습을 좀더 자연스럽게")
// 발은 앞으로 내밀 때 들리고 딛고 있을 때 뒤로 밀리며, 몸은 다리가 엇갈릴 때 올라간다. 긴 옷은 자락이 흔들리고 발끝만 번갈아 나온다
// 처음 쓸 때 캐릭터마다 한 번 만들어 둔다. 그림(atlas.png)은 바꾸지 않는다
const TAU = Math.PI * 2;
const N = 12; const K = 3; const PAD = 4; const SIZE = 32 + PAD * 2; const HIP = 22;
const STEP_LENGTH = 46; // 두 발을 한 번씩 딛는 동안 가는 거리
const AMPS = [0.5, 1];  // 걷기 시작·멈출 때는 작은 걸음
const ROBES = new Set(['iris', 'morga', 'elio', 'igni', 'sera', 'toxi', 'yuki', 'rina', 'nari', 'orion', 'selene', 'frey', 'ember']);

function pose(g, img, ax, ay, phase, amp, side, robe) {
  const bob = ((1 - Math.cos(phase * 2)) / 2) * 1.5 * amp;
  const put = (sx, sy, w, h, dx, dy) => g.drawImage(img, ax + sx, ay + sy, w, h, Math.round((PAD + sx + dx) * K), Math.round((PAD + sy + dy) * K), w * K, h * K + 1);
  for (let row = HIP; row < 32; row++) { // 아래에서 위로 갈수록 덜 움직인다. 자락과 든 무기는 조금만 흔들린다
    const t = (row - HIP + 1) / (32 - HIP); const rise = -bob * (1 - t); const sway = Math.sin(phase - row * 0.18) * amp * t;
    if (robe) { put(0, row, 32, 1, sway * 1.1, rise); continue; }
    put(0, row, 10, 1, sway * 0.7, rise); put(22, row, 10, 1, sway * 0.7, rise);
  }
  const leg = (from, to, x0, x1, f, reach, lift) => { for (let row = from; row < to; row++) { const t = (row - HIP + 1) / (32 - HIP); put(x0, row, x1 - x0, 1, Math.cos(f) * reach * amp * t, -bob * (1 - t) - Math.max(0, Math.sin(f)) * lift * amp * t); } };
  const [reach, lift] = side ? [2.8, 2.2] : [0.7, 3.2];
  if (robe) for (const [x0, x1, f] of [[10, 16, phase], [16, 22, phase + Math.PI]]) leg(29, 32, x0, x1, f, reach * 0.8, lift * 0.7);
  else for (const [x0, x1, f] of Math.sin(phase) > 0 ? [[10, 16, phase], [16, 22, phase + Math.PI]] : [[16, 22, phase + Math.PI], [10, 16, phase]]) leg(HIP, 32, x0, x1, f, reach, lift);
  put(0, 0, 32, HIP + 1, 0, -bob);
}

export class Gait {
  constructor(img, atlas) { this.img = img; this.atlas = atlas; this.sheets = new Map(); this.state = new Map(); }
  sheet(hero) {
    let o = this.sheets.get(hero); if (o) return o;
    o = document.createElement('canvas'); o.width = N * SIZE * K; o.height = AMPS.length * 2 * SIZE * K; const g = o.getContext('2d'); g.imageSmoothingEnabled = false; const [ax, ay] = this.atlas[`${hero}0`];
    AMPS.forEach((amp, i) => { for (const side of [0, 1]) for (let k = 0; k < N; k++) { g.save(); g.beginPath(); g.rect(k * SIZE * K, (i * 2 + side) * SIZE * K, SIZE * K, SIZE * K); g.clip(); g.translate(k * SIZE * K, (i * 2 + side) * SIZE * K); pose(g, this.img, ax, ay, (k / N) * TAU, amp, side, ROBES.has(hero)); g.restore(); } });
    this.sheets.set(hero, o); return o;
  }
  /** 이 사람의 지금 모습. time = 흐른 초. { still 서 있음, frame, row, turn 몸 돌리기 -1~1, lean 기울기 } */
  look(p, time) {
    const s = this.state.get(p.index) ?? { at: time, amp: 0, turn: p.face, side: 1 }; this.state.set(p.index, s); const dt = Math.min(0.1, Math.max(0, time - s.at)); s.at = time;
    s.amp += ((p.moving ? 1 : 0) - s.amp) * Math.min(1, dt * 14); s.turn += (p.face - s.turn) * Math.min(1, dt * 20); if (p.moving) s.side = Math.abs(p.dx ?? 1) > 0.45 ? 1 : 0;
    const phase = (((p.walked / STEP_LENGTH) % 1) + 1) % 1;
    return { still: s.amp < 0.25, frame: Math.floor(phase * N) % N, row: (s.amp < 0.7 ? 0 : 2) + s.side, turn: s.turn, lean: s.side * s.amp * 0.05 + Math.sin(phase * TAU) * 0.018 * s.amp };
  }
  draw(c, p, y, time, scale) {
    const a = this.look(p, time); const turn = Math.abs(a.turn) < 0.25 ? 0.25 * Math.sign(a.turn || 1) : a.turn; const breath = a.still ? 1 + Math.sin(time * 2.4 + p.index) * 0.014 : 1;
    c.save(); c.translate(p.x, y + 16 * scale); c.rotate(a.lean * Math.sign(turn)); c.scale(-turn * scale, scale * breath);
    if (a.still) { const [ax, ay, w, h] = this.atlas[`${p.hero}0`]; c.drawImage(this.img, ax, ay, w, h, -w / 2, -h, w, h); }
    else c.drawImage(this.sheet(p.hero), a.frame * SIZE * K, a.row * SIZE * K, SIZE * K, SIZE * K, -SIZE / 2, -32 - PAD, SIZE, SIZE);
    c.restore();
  }
}
