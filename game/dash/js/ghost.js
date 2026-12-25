// 같이 달리는 친구의 잔상: 드문드문 오는 자취를 이어 부드럽게 움직인다. DOM·네트워크 없음
// 자취 하나 = [시각(그 사람 기기의 밀리초), x, y, 동작]. 0.1초마다 적어 모았다가 한꺼번에 보낸다 → 서버를 거쳐 1초에 한두 번만 와도 뛰는 모습이 그대로 보인다
// 몸짓은 조금 늦춰 되풀이하고(소식이 오는 간격만큼), 앞뒤 거리는 늦은 만큼 앞으로 밀어 지금 있을 자리에 맞춘다
export const POSES = ['run', 'jump', 'slide', 'hang'];
export const SAMPLE_MS = 100; const KEEP = 60; const LOST = 1500; // 소식이 끊기면 이만큼까지만 가던 대로 달린다
const mix = (a, b, k) => a + (b - a) * k;

/** 보낼 자취를 모아 두고, 받는 사람마다 아직 안 보낸 것만 꺼낸다 (빠져도 이어지게 두 개는 겹쳐서) */
export class Trail {
  constructor() { this.list = []; this.sent = new Map(); }
  add(s) { const last = this.list.at(-1); if (last && s[0] <= last[0]) return; this.list.push(s); if (this.list.length > KEEP) this.list.shift(); }
  since(who) { const t = this.sent.get(who) ?? -1; const i = this.list.findIndex((s) => s[0] > t); return i < 0 ? [] : this.list.slice(Math.max(0, i - 2)).slice(-16); }
  mark(who) { const last = this.list.at(-1); if (last) this.sent.set(who, last[0]); }
}
export const isSample = (s) => Array.isArray(s) && s.length === 4 && s.every(Number.isFinite) && s[0] >= 0 && s[1] >= 0 && s[1] < 1e8 && Math.abs(s[2]) < 2000 && s[3] >= 0 && s[3] < POSES.length;

export class Ghost {
  constructor() { this.list = []; this.offset = null; this.late = 250; this.at = 0; this.v = 330; this.x = null; this.y = 0; this.pose = 'run'; this.over = false; this.moved = 0; this.play = null; }
  get last() { return this.list.at(-1); }
  /** 받은 자취. 옛것·겹친 것은 버린다 */
  push(samples, now, over = false) {
    const fresh = samples.filter((s) => isSample(s) && (!this.last || (s[0] > this.last[0] && s[1] >= this.last[1]))); if (over) this.over = true; if (!fresh.length) return false;
    const before = this.last; const end = fresh.at(-1); if (!before || end[1] > before[1]) this.moved = now;
    if (this.at) this.late = mix(this.late, Math.min(1400, now - this.at), now - this.at > this.late ? 0.5 : 0.1); // 소식 사이가 벌어지면 얼른, 좁아지면 천천히 따라간다
    const offset = now - end[0]; this.offset = this.offset === null || offset < this.offset || offset - this.offset > 700 ? offset : this.offset + (offset - this.offset) * 0.08; // 가장 빨리 온 소식 기준의 시계 차이. 크게 벌어지면(그 사람 화면이 멈췄다 옴) 다시 맞춘다
    this.at = now; this.list.push(...fresh); this.list.splice(0, Math.max(0, this.list.length - KEEP)); return true;
  }
  /** 지금 있을 자리 (순위와 거리) */
  reach(now) { const { last } = this; return !last ? 0 : this.over ? last[1] : last[1] + this.v * Math.min(LOST, Math.max(0, now - this.offset - last[0])) / 1000; }
  /** 한 장면. 화면에 그릴 x, y, pose를 맞춰 둔다 */
  step(now, dt) {
    const { list, last } = this; if (!last) return; const want = now - this.offset - (this.over ? 0 : this.late * 1.15 + 60);
    this.play = this.play === null || Math.abs(want - this.play) > 1500 ? want : this.play + dt * 1000 * (1 + Math.max(-0.4, Math.min(0.4, (want - this.play) / 400)));
    let i = list.findIndex((s) => s[0] > this.play); let y; let pose;
    if (i < 0) { y = this.over ? last[2] : Math.max(0, last[2] - (this.play - last[0]) * 0.5); pose = y > 2 ? last[3] : last[3] === 2 && this.play - last[0] < 300 ? 2 : 0; }
    else { i = Math.max(1, i); const a = list[i - 1]; const b = list[i] ?? a; const k = b === a ? 0 : Math.max(0, Math.min(1, (this.play - a[0]) / (b[0] - a[0]))); y = mix(a[2], b[2], k); pose = (k < 0.5 ? a : b)[3]; }
    const p = list[Math.max(0, list.length - 6)]; if (last[0] > p[0]) this.v = mix(this.v, Math.min(1500, (last[1] - p[1]) / ((last[0] - p[0]) / 1000)), Math.min(1, dt * 4));
    const goal = this.over ? last[1] : this.reach(now);
    if (this.x === null || goal - this.x > 900) this.x = goal; else { const run = this.over ? 0 : this.v * dt; this.x += Math.max(0, run + (goal - this.x - run) * Math.min(1, dt * 5)); } // 가던 빠르기로 달리며 조금씩 맞춘다. 뒤로는 가지 않는다
    this.y = y; this.pose = POSES[pose];
  }
  /** 소식이 끊긴 지 얼마나 됐나 (밀리초) */
  quiet(now) { return now - this.at; }
}
