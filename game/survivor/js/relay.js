// 직접 연결이 막힌 사람과 서버(Supabase 방 채널)를 거쳐 주고받는 길. DOM·네트워크 없음 (net.js가 쓴다)
// 서버는 글 수에 한도가 있다(무료: 1초에 100개, 한 달 200만 개. 보낸 것 하나 + 받은 사람마다 하나, 게시판 채팅·다른 게임과 같이 씀)
// → 둘만 쓰는 채널로 주고받고(한 번에 2개), 한 방 전체가 1초에 ROOM_BUDGET개를 넘지 않게 사람 수로 나눈다
// 묶음 하나 = 빠른 소식(가장 새 것만) + 빠짐없이 가야 하는 글(답이 올 때까지 다시) + 받았다는 표시. 글을 따로 보내지 않는다

export const ROOM_BUDGET = 36;
/** n명이 서버를 거칠 때 한 사람에게 1초에 몇 번 (down 판을 연 사람 → 참가한 사람, up 반대로) */
export const ratesFor = (n) => ({ down: Math.min(6, 10 / Math.max(1, n)), up: Math.min(4, 8 / Math.max(1, n)) });

const RESEND_MS = 1200;  // 받았다는 표시가 이만큼 안 오면 다시 보낸다
const ACK_MS = 400;      // 따로 보낼 것이 없어도 받았다는 표시는 이 안에
const IDLE_MS = 4000;    // 아무 일이 없으면 이만큼마다 살아 있다는 신호
const HELLO_MS = 800;    // 아직 상대 소식을 못 받았을 때
export const DEAD_MS = 13000; // 이만큼 소식이 없으면 끊긴 것
const text = new TextEncoder(); const plain = new TextDecoder();

/** 글(객체)과 빠른 소식(ArrayBuffer 또는 문자열)을 한 묶음으로 */
export function pack(head, fast = null) {
  const h = text.encode(JSON.stringify(head)); const f = fast === null ? null : typeof fast === 'string' ? text.encode(fast) : new Uint8Array(fast);
  const out = new Uint8Array(3 + h.length + (f?.length ?? 0));
  out[0] = f === null ? 0 : typeof fast === 'string' ? 1 : 2; out[1] = h.length >> 8; out[2] = h.length & 255; out.set(h, 3); if (f) out.set(f, 3 + h.length);
  return out.buffer;
}
export function unpack(buf) {
  try {
    const b = new Uint8Array(buf); const end = 3 + (b[1] << 8 | b[2]); if (b[0] > 2 || end > b.length) return null;
    const head = JSON.parse(plain.decode(b.subarray(3, end))); if (!head || typeof head !== 'object') return null;
    return { head, fast: b[0] === 0 ? null : b[0] === 1 ? plain.decode(b.subarray(end)) : b.slice(end).buffer };
  } catch { return null; }
}

export class Pipe {
  /** n = 이 연결의 번호(양쪽이 같아야 함), hz = 1초에 보내는 수 */
  constructor({ n, hz, send, onFast, onSure, onOpen = () => {}, now = () => performance.now() }) {
    Object.assign(this, { n, hz, send, onFast, onSure, onOpen, now });
    this.open = false; this.born = now(); this.heard = this.born; this.rtt = null; this.peerHz = null; // 상대에게 바라는 보내기 수
    this.queue = []; this.seq = 0; this.got = 0; this.owe = 0; this.next = 0; this.last = -Infinity; this.echo = null; this.sent = 0; this.gap = 200; this.fastAt = null; // gap = 빠른 소식이 오는 간격(밀리초)
  }
  /** 지금 빠른 소식을 보내도 되는 때인가 */
  get due() { return this.open && this.now() >= this.next; }
  fast(data) { if (!this.due) return false; this.#flush(data); return true; }
  sure(obj) { this.queue.push({ s: ++this.seq, o: obj, at: -Infinity }); return true; }
  /** 아직 상대가 받았다고 하지 않은 글 */
  get pending() { return this.queue.map((q) => q.o); }
  get dead() { return this.now() - this.heard > DEAD_MS; }

  #flush(fast = null) {
    const now = this.now(); const list = []; let size = 0;
    for (const q of this.queue) { if (now - q.at < RESEND_MS) continue; const l = JSON.stringify(q.o).length * 3; if (list.length && size + l > 40000) break; size += l; q.at = now; list.push([q.s, q.o]); }
    const head = { n: this.n, a: this.got, p: Math.round(now) }; if (list.length) head.s = list; if (this.peerHz) head.r = this.peerHz; if (this.echo) head.e = [this.echo.p, Math.round(now - this.echo.at)];
    const gap = 1000 / this.hz; this.next = Math.max(this.next + gap, now + gap / 2); this.last = now; this.owe = 0; this.sent++;
    this.send(pack(head, fast));
  }
  /** 자주(0.1초마다) 부른다: 빠른 소식이 없을 때도 보낼 것을 보낸다 */
  tick() {
    const now = this.now(); if (now < this.next) return;
    if (!this.open) { if (now - this.last >= HELLO_MS) this.#flush(); return; }
    if (this.queue.some((q) => now - q.at >= RESEND_MS) || (this.owe && now - this.owe >= ACK_MS) || now - this.last >= IDLE_MS) this.#flush();
  }
  receive(buf) {
    const m = unpack(buf); if (!m || m.head.n !== this.n) return;
    const { head } = m; const now = this.now(); this.heard = now;
    if (Number.isFinite(head.r) && head.r > 0) this.hz = Math.min(6, head.r);
    if (Number.isFinite(head.p)) this.echo = { p: head.p, at: now };
    if (Array.isArray(head.e)) { const r = now - head.e[0] - head.e[1]; if (r >= 0 && r < 60000) this.rtt = this.rtt === null ? r : this.rtt * 0.7 + r * 0.3; }
    if (Number.isInteger(head.a)) this.queue = this.queue.filter((q) => q.s > head.a);
    // 상대도 나를 들었다는 표시(e)가 있어야 이어진 것
    if (!this.open && Array.isArray(head.e)) { this.open = true; this.owe ||= now - ACK_MS; this.onOpen(); }
    else if (!this.open) this.last = Math.min(this.last, now - HELLO_MS); // 바로 답한다
    if (Array.isArray(head.s)) for (const it of head.s) {
      if (!Array.isArray(it)) continue; this.owe ||= now;
      if (it[0] === this.got + 1) { this.got++; if (it[1] && typeof it[1] === 'object') this.onSure(it[1]); }
    }
    if (m.fast === null) return;
    if (this.fastAt !== null && now - this.fastAt < 1500) this.gap = this.gap * 0.9 + Math.max(50, Math.min(600, now - this.fastAt)) * 0.1;
    this.fastAt = now; this.onFast(m.fast);
  }
}
