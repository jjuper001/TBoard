// 같이 하기: 기기끼리 잇기. 먼저 직접 연결(WebRTC)을 해 보고, 막히면 서버(Supabase 방 채널)를 거쳐 잇는다 (relay.js)
// 모양은 별: 가운데 사람(판을 여는 사람) ↔ 참가한 사람마다 하나씩
// 길 두 개: fast = 늦게 온 것은 버리는 길(위치) · sure = 빠짐없이 순서대로 가는 길(고르기·결과)
//
// 서로 찾는 글(<채널>:rtc): offer·answer·ice(늦게 나온 주소) · relay(서버로 이어 주세요) · full(서버 자리가 없음) · here(내가 이 화면에 있음)
// - 참가한 사람이 부른다. 글이 빠졌을 수 있어 답이 없으면 같은 글을 다시 보낸다
// - RELAY_AFTER 안에 직접 안 이어지면 서버로 잇고, 직접 연결도 가끔 다시 해 본다 (되면 그쪽으로 옮긴다)
// - 같은 사람(같은 계정)이 두 화면으로 들어와 있으면 나중에 연 화면만 쓴다. 안 그러면 엉뚱한 화면이 답해서 한쪽만 이어진다
import { openRoom } from '../../common/room.js?v=9d5687ab';
import { Pipe, ratesFor } from './relay.js?v=9d5687ab';

const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const NET = 2;             // 주고받는 방식 번호. 다르면 어느 한쪽이 옛 화면
const GATHER_MS = 1500;    // 주소 후보를 이만큼 모아 한 번에 보내고, 늦게 나온 것은 따로 보낸다
const AGAIN_MS = 3000;     // 답이 없으면 같은 글을 다시
const TRY_MS = 10000;      // 직접 연결 한 번에 쓰는 시간
const RELAY_AFTER = 7000;  // 직접 안 이어지면 서버로
const FAIL_AFTER = 20000;  // 이만큼 지나도 안 이어지면 까닭을 보여 준다 (그 뒤로도 계속 해 본다)
const LOST_MS = 4000;      // 직접 연결이 흔들린 채로 이만큼이면 끊긴 것

function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((done) => {
    const t = setTimeout(done, GATHER_MS);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); done(); } });
  });
}
/** 주소의 종류만 센다. 주소 자체는 어디에도 남기지 않는다 */
const kinds = (sdp) => { const n = { host: 0, srflx: 0 }; for (const [, k] of String(sdp).matchAll(/ typ (host|srflx)/g)) n[k]++; return n; };

/**
 * maxRelay = 서버로 이어 줄 수 있는 사람 수
 * @param {{channel, me, hostId: () => string|null, onMessage(id, data), onLinks(), onTaken()}} o data = ArrayBuffer(fast) 또는 객체(sure)
 */
export function openLinks({ channel, me, hostId, onMessage, onLinks, onTaken = () => {}, maxRelay = 3 }) {
  const inst = Math.random().toString(36).slice(2, 10); const born = Date.now();
  const links = new Map();  // 상대 id → 직접 연결 { pc, fast, sure, open, n, at }
  const relays = new Map(); // 상대 id → 서버를 거친 연결 { pipe, conn, n }
  const info = new Map();   // 상대 id → 화면에 보여 줄 것 { since 못 이은 때부터, tries, heard, old, full, ice, mine, theirs, token }
  let conn = null; let online = false; let closed = false; let current = null; let count = 0; let nextTry = 0; let nextAsk = 0; let askN = null; let shown = '';
  const of = (id) => { let i = info.get(id); if (!i) info.set(id, i = { since: Date.now(), tries: 0, heard: 0, old: false, full: false, ice: '', mine: null, theirs: null, token: 0, was: null }); return i; };
  const linked = (id) => id === me.id || !!links.get(id)?.open || !!relays.get(id)?.pipe.open;
  const signal = (type, to, more = {}) => conn?.send({ type, to, v: NET, inst, at: born, ...more });

  function changed(id) {
    const i = of(id); if (linked(id)) { i.since = null; i.token++; i.full = false; i.was = links.get(id)?.open ? 'direct' : 'relay'; } else i.since ??= Date.now();
    onLinks();
  }
  function heard(id, data) {
    if (closed) return;
    if (typeof data !== 'string') { onMessage(id, data); return; }
    let m; try { m = JSON.parse(data); } catch { return; }
    if (m && typeof m === 'object') onMessage(id, m);
  }

  // ── 직접 연결 ──
  const drop = (id) => { const l = links.get(id); if (!l) return; links.delete(id); l.dead = true; clearTimeout(l.shaky); try { l.pc.close(); } catch {} if (l.open) changed(id); };
  function wire(id, l, ch) {
    ch.binaryType = 'arraybuffer';
    l[ch.label] = ch;
    ch.onopen = () => {
      if (l.fast?.readyState !== 'open' || l.sure?.readyState !== 'open' || l.open || l.dead) return;
      l.open = true; l.openAt = Date.now(); of(id).tries = 0;
      for (const o of relays.get(id)?.pipe.pending ?? []) try { l.sure.send(JSON.stringify(o)); } catch {} // 서버로 가던 글을 옮겨 보낸다
      changed(id);
    };
    ch.onclose = () => { if (!l.dead && links.get(id) === l) drop(id); };
    ch.onmessage = ({ data }) => { if (!l.dead) heard(id, data); };
  }
  function make(id, n) {
    drop(id);
    const pc = new RTCPeerConnection({ iceServers: ICE }); const l = { pc, n, open: false, at: Date.now(), late: [] };
    links.set(id, l); const i = of(id);
    pc.onicecandidate = ({ candidate }) => { // 처음 글을 보낸 뒤에 나온 주소
      if (!l.told || !candidate?.candidate || l.dead) return;
      l.late.push(candidate.toJSON()); l.lateTimer ??= setTimeout(() => { l.lateTimer = null; if (!l.dead) signal('ice', id, { n, list: l.late.splice(0) }); }, 400);
    };
    pc.onconnectionstatechange = () => {
      if (l.dead || links.get(id) !== l) return; const s = pc.connectionState; i.ice = s; clearTimeout(l.shaky);
      if (s === 'failed') drop(id); else if (s === 'disconnected') l.shaky = setTimeout(() => { if (!l.dead) drop(id); }, LOST_MS);
    };
    return l;
  }
  const tell = (id, l, type) => { const sdp = l.pc.localDescription.sdp; of(id).mine = kinds(sdp); l.told = Date.now(); signal(type, id, { n: l.n, sdp }); };
  const addIce = (l, list) => { for (const c of list) l.pc.addIceCandidate(c).catch(() => {}); };
  const settle = (l) => { l.ready = true; addIce(l, l.early ?? []); l.early = []; };

  // 참가한 사람: 가운데 사람에게 잇자고 한다
  async function call(host) {
    const i = of(host); i.tries++; let l = null; nextTry = Date.now() + TRY_MS;
    try {
      l = make(host, `${Date.now().toString(36)}${inst}${count++}`);
      wire(host, l, l.pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }));
      wire(host, l, l.pc.createDataChannel('sure'));
      await l.pc.setLocalDescription(await l.pc.createOffer());
      await gathered(l.pc);
      if (!l.dead) tell(host, l, 'offer');
    } catch { if (l) { if (links.get(host) === l) drop(host); } else i.ice = 'unsupported'; } // 직접 연결 기능이 없는 화면도 있다 → 서버로
  }
  async function answer(from, msg) {
    const old = links.get(from); if (old?.n === msg.n) { if (old.told) tell(from, old, 'answer'); return; } // 답이 빠졌던 것 → 다시
    let l = null;
    try {
      l = make(from, msg.n);
      l.pc.ondatachannel = ({ channel: ch }) => { if (ch.label === 'fast' || ch.label === 'sure') { wire(from, l, ch); if (ch.readyState === 'open') ch.onopen(); } };
      await l.pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp }); settle(l);
      await l.pc.setLocalDescription(await l.pc.createAnswer());
      await gathered(l.pc);
      if (!l.dead) tell(from, l, 'answer');
    } catch { if (l && links.get(from) === l) drop(from); }
  }

  // ── 서버를 거친 연결 ──
  const dropRelay = (id) => { const r = relays.get(id); if (!r) return; relays.delete(id); r.dead = true; r.conn?.close(); if (r.pipe.open && !links.get(id)?.open) changed(id); share(); };
  /** 가운데 사람: 서버를 거치는 사람 수에 맞춰 보내는 횟수를 나눈다 */
  function share() { if (current !== me.id) return; const { down, up } = ratesFor(relays.size); for (const r of relays.values()) { r.pipe.hz = down; r.pipe.peerHz = up; } }
  function openRelay(id, n, guest) {
    dropRelay(id);
    const r = { n, conn: null, at: Date.now(), dead: false };
    r.pipe = new Pipe({
      n, hz: ratesFor(1)[guest ? 'up' : 'down'], send: (buf) => r.conn?.sendBytes(buf),
      onFast: (d) => { if (!r.dead) heard(id, d); }, onSure: (o) => { if (!closed && !r.dead) onMessage(id, o); }, onOpen: () => changed(id),
    });
    relays.set(id, r); share();
    openRoom(`${channel}:relay:${guest ? me.id : id}`, me, { onMessage() {}, onPeers() {}, onStatus() {}, onBytes: (b) => { if (!r.dead) r.pipe.receive(b); } }, { presence: false })
      .then((c) => { if (r.dead) c.close(); else r.conn = c; }).catch(() => {});
  }

  function onSignal(msg) {
    if (closed || typeof msg?.from !== 'string') return;
    if (msg.from === me.id) { // 같은 사람의 다른 화면: 나중에 연 쪽만 남는다
      if (typeof msg.inst !== 'string' || msg.inst === inst || !Number.isFinite(msg.at)) return;
      if (msg.at > born || (msg.at === born && msg.inst > inst)) { close(); onTaken(); } else if (msg.type === 'here' && !msg.back) signal('here', me.id, { back: true });
      return;
    }
    if (msg.to !== me.id) return;
    const { from } = msg; const i = of(from); i.heard = Date.now(); i.old = msg.v !== NET; const l = links.get(from);
    if (msg.type === 'ice') { if (l?.n === msg.n && Array.isArray(msg.list)) { const list = msg.list.slice(0, 20); if (l.ready) addIce(l, list); else (l.early ??= []).push(...list); } return; }
    if (typeof msg.sdp === 'string') i.theirs = kinds(msg.sdp);
    if (hostId() === me.id) {
      if (msg.type === 'offer' && typeof msg.sdp === 'string') answer(from, msg);
      else if (msg.type === 'relay' && typeof msg.n === 'string') {
        if (relays.get(from)?.n === msg.n) return;
        if (!relays.has(from) && relays.size >= maxRelay) { i.full = true; signal('full', from); onLinks(); return; }
        current = me.id; i.full = false; openRelay(from, msg.n, false);
      }
    } else if (from === hostId()) {
      if (msg.type === 'answer' && l && l.n === msg.n && l.pc.signalingState === 'have-local-offer') l.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp }).then(() => settle(l)).catch(() => drop(from));
      else if (msg.type === 'full') { i.full = true; dropRelay(from); nextAsk = Date.now() + 10000; onLinks(); }
    }
  }

  openRoom(`${channel}:rtc`, me, { onMessage: onSignal, onPeers() {}, onStatus(s) { online = s === 'online'; if (online && conn) signal('here', me.id); } }, { presence: false })
    .then((c) => { if (closed) c.close(); else { conn = c; if (online) signal('here', me.id); } }).catch(() => {});

  const pump = setInterval(() => { for (const r of relays.values()) if (r.conn) r.pipe.tick(); }, 100);
  const timer = setInterval(() => {
    const now = Date.now(); const host = hostId();
    if (host !== current) { for (const id of [...links.keys()]) drop(id); for (const id of [...relays.keys()]) dropRelay(id); info.clear(); current = host; nextTry = nextAsk = 0; askN = null; }
    for (const [id, r] of [...relays]) {
      if (links.get(id)?.open && now - links.get(id).openAt > LOST_MS) dropRelay(id); // 직접 이어졌으면 서버 길은 접는다
      else if (r.pipe.dead) { dropRelay(id); askN = null; }
    }
    if (conn && online && host && host !== me.id) {
      const i = of(host); const l = links.get(host); const r = relays.get(host);
      if (!l?.open) {
        if (l && !l.ready && l.told && now - l.told > AGAIN_MS) tell(host, l, 'offer');
        if (now >= nextTry) {
          if (l) drop(host);
          // 서버로 이어져 있으면 직접 연결은 가끔만 다시 해 본다
          if (r?.pipe.open && i.tries >= 2) { nextTry = now + 60000; i.tries = 0; } else call(host);
        }
        if (!r?.pipe.open && i.since !== null && (i.was === 'relay' || i.ice === 'unsupported' || now - i.since > RELAY_AFTER) && now >= nextAsk) {
          nextAsk = now + AGAIN_MS + 1000;
          if (!r) { askN = `r${now.toString(36)}${inst}`; openRelay(host, askN, true); }
          signal('relay', host, { n: askN });
        }
      }
    }
    const key = [online, ...[...info.keys()].map((id) => state(id))].join(); if (key !== shown) { shown = key; onLinks(); }
  }, 500);

  /** 안 이어진 연결을 처음부터 다시 (이어진 것은 그대로) */
  function reset() {
    for (const id of [...links.keys()]) if (!links.get(id).open) drop(id); for (const id of [...relays.keys()]) if (!relays.get(id).pipe.open) dropRelay(id);
    for (const [id] of [...info]) if (!linked(id)) info.delete(id); nextTry = nextAsk = 0; askN = null;
  }
  /** 'direct' 직접 | 'relay' 서버를 거침 | 'linking' 잇는 중 | 'fail' 안 됨 */
  function state(id) {
    if (id === me.id || links.get(id)?.open) return 'direct'; if (relays.get(id)?.pipe.open) return 'relay';
    const i = of(id); return i.full || Date.now() - (i.since ?? Date.now()) > FAIL_AFTER ? 'fail' : 'linking';
  }
  function close() {
    if (closed) return; closed = true; clearInterval(timer); clearInterval(pump);
    for (const l of links.values()) { l.dead = true; clearTimeout(l.shaky); try { l.pc.close(); } catch {} } links.clear();
    for (const r of relays.values()) { r.dead = true; r.conn?.close(); } relays.clear(); conn?.close();
  }

  return {
    linked, state, get online() { return online; },
    /** 안 이어진 까닭: 'offline' 방 채널에 못 붙음 | 'old' 옛 화면 | 'full' 서버 자리 없음 | 'silent' 상대가 답하지 않음 | 'blocked' 두 길 모두 막힘 */
    why(id) { const i = of(id); return !online ? 'offline' : i.full ? 'full' : i.heard && i.old ? 'old' : !i.heard ? 'silent' : 'blocked'; },
    /** 이어질 때마다 달라지는 번호. 바뀌면 처음부터 다시 알려 준다 */
    token: (id) => of(id).token,
    /** 지금 빠른 소식을 보내도 되는가 (서버를 거치면 1초에 몇 번만) */
    ready: (id) => (links.get(id)?.open ? true : !!relays.get(id)?.pipe.due),
    /** 서버를 거치는 사람에게서 소식이 오는 간격(밀리초). 직접 이어졌으면 0 */
    gap: (id) => (links.get(id)?.open ? 0 : relays.get(id)?.pipe.gap ?? 0),
    fast(id, buf) { const l = links.get(id); if (!l?.open) return relays.get(id)?.pipe.fast(buf) ?? false; if (l.fast.bufferedAmount < 40000) try { l.fast.send(buf); return true; } catch {} return false; },
    sure(id, obj) { const l = links.get(id); if (!l?.open) { const p = relays.get(id)?.pipe; return p?.open ? p.sure(obj) : false; } try { l.sure.send(JSON.stringify(obj)); return true; } catch {} return false; },
    /** 연결 상태 (화면에 보여 줄 것). 주소는 넣지 않는다 */
    report: (id) => { const i = of(id); const r = relays.get(id)?.pipe; return { state: state(id), online, tries: i.tries, ice: i.ice, mine: i.mine, theirs: i.theirs, old: !!i.heard && i.old, heard: !!i.heard, rtt: r?.open && r.rtt !== null ? Math.round(r.rtt) : null }; },
    reset, close,
  };
}
