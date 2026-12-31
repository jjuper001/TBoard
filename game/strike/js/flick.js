// 위로 플릭(앞으로 빠르게 쭉 밀면서 바로 떼기)인지 가린다. 손가락으로 비행기를 끌고 다니는 것과 헷갈리지 않게 뗄 때의 빠르기까지 본다. DOM 없음
/** time 떼기 전 이만큼(ms) 동안, long 화면 높이의 이만큼(적어도 least 점)을 앞으로, still 멈췄다 떼면(ms) 아님, slant 옆으로 샌 만큼의 한도 */
export const FLICK = { time: 260, long: 0.16, least: 90, still: 70, slant: 0.6 };
export class Flick {
  constructor() { this.list = []; }
  start(t, x, y) { this.list = [{ t, x, y }]; }
  move(t, x, y) { this.list.push({ t, x, y }); while (this.list.length > 2 && t - this.list[0].t > FLICK.time) this.list.shift(); }
  /** 뗐을 때: 위로 플릭이면 그동안 움직인 만큼 { x, y }, 아니면 null */
  end(t, high) {
    const list = this.list.filter((o) => t - o.t <= FLICK.time); this.list = []; const last = list[list.length - 1]; if (list.length < 2 || t - last.t > FLICK.still) return null;
    const x = last.x - list[0].x; const y = last.y - list[0].y; return -y >= Math.max(FLICK.least, high * FLICK.long) && Math.abs(x) <= -y * FLICK.slant ? { x, y } : null;
  }
}
/** 두 손가락을 함께 같은 쪽으로 끌었는지: 둘 다 step만큼(점) 움직일 때마다 위 1, 아래 -1. 계속 끌면 이어서 또 나온다 */
export class Pair {
  constructor(step = 70) { this.step = step; this.list = new Map(); this.used = false; }
  get on() { return this.list.size === 2; }
  /** 하나만 남았을 때 그 손가락 { id, x, y } */
  get left() { if (this.list.size !== 1) return null; const [[id, o]] = this.list; return { id, x: o.x, y: o.y }; }
  clear() { this.list.clear(); this.used = false; }
  down(id, x, y) { if (this.list.size >= 2) return; this.list.set(id, { x, y }); this.mark(); }
  mark() { for (const o of this.list.values()) { o.x0 = o.x; o.y0 = o.y; } }
  move(id, x, y) {
    const o = this.list.get(id); if (!o) return 0; o.x = x; o.y = y; if (!this.on) return 0; const d = [...this.list.values()].map((q) => [q.x - q.x0, q.y0 - q.y]); const up = Math.sign(d[0][1]); const long = this.used ? this.step * 1.5 : this.step; // 한 번 바뀐 뒤에는 조금 더 끌어야 다음으로
    if (!d.every(([a, b]) => b * up >= long && Math.abs(a) < Math.abs(b))) return 0; this.used = true; this.mark(); return up;
  }
  up(id) { if (this.list.delete(id) && !this.list.size) this.used = false; }
}
