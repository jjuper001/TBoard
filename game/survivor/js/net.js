// 같이 하기: 휴대폰끼리 직접 연결 (WebRTC). 서버(Supabase 방 채널)는 처음 서로를 찾아 이을 때 짧은 글 두 번만 쓴다
// 모양은 별: 판을 여는 사람(가운데) ↔ 참가한 사람마다 하나씩
// 길 두 개: fast = 늦게 온 것은 버리는 길(위치) · sure = 빠짐없이 순서대로 가는 길(고르기·결과)
import { openRoom } from '../../common/room.js?v=46c870ec';

const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const TRY_MS = 9000;       // 이 안에 안 이어지면 다시
export const FAIL_TRIES = 3; // 이만큼 실패하면 화면에 안내 (그 뒤로도 계속 다시 해 본다)

/** 주소 후보를 모을 때까지 잠깐 기다렸다가 한 번에 보낸다 (서버 글 수를 줄이려고) */
function gathered(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((done) => {
    const t = setTimeout(done, 2000);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); done(); } });
  });
}

/**
 * @param {{channel, me, hostId: () => string|null, onMessage(id, data), onLinks()}} o data = ArrayBuffer(fast) 또는 객체(sure)
 */
export function openLinks({ channel, me, hostId, onMessage, onLinks }) {
  const links = new Map(); // 상대 id → { pc, fast, sure, open, n }
  let conn = null; let online = false; let closed = false; let tries = 0; let current = null; let started = 0; let count = 0;

  const drop = (id) => { const l = links.get(id); links.delete(id); if (l) { l.dead = true; try { l.pc.close(); } catch {} if (l.open) onLinks(); } };

  function wire(id, l, ch) {
    ch.binaryType = 'arraybuffer';
    l[ch.label] = ch;
    ch.onopen = () => { if (l.fast?.readyState === 'open' && l.sure?.readyState === 'open' && !l.open && !l.dead) { l.open = true; tries = 0; onLinks(); } };
    ch.onclose = () => { if (!l.dead && links.get(id) === l) drop(id); };
    ch.onmessage = ({ data }) => {
      if (l.dead) return;
      if (typeof data !== 'string') { onMessage(id, data); return; }
      let m; try { m = JSON.parse(data); } catch { return; }
      if (m && typeof m === 'object') onMessage(id, m);
    };
  }
  function make(id, n) {
    drop(id);
    const l = { pc: new RTCPeerConnection({ iceServers: ICE }), n, open: false };
    links.set(id, l);
    l.pc.onconnectionstatechange = () => { if (l.pc.connectionState === 'failed' && !l.dead && links.get(id) === l) drop(id); };
    return l;
  }

  // 참가한 사람: 가운데 사람에게 잇자고 한다
  async function call(host) {
    const n = `${Date.now().toString(36)}${count++}`; tries++; started = Date.now();
    const l = make(host, n);
    try {
      wire(host, l, l.pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }));
      wire(host, l, l.pc.createDataChannel('sure'));
      await l.pc.setLocalDescription(await l.pc.createOffer());
      await gathered(l.pc);
      if (!l.dead) conn?.send({ type: 'offer', to: host, n, sdp: l.pc.localDescription.sdp });
    } catch { drop(host); }
    onLinks();
  }
  async function answer(from, msg) {
    const l = make(from, msg.n);
    l.pc.ondatachannel = ({ channel: ch }) => { if (ch.label === 'fast' || ch.label === 'sure') { wire(from, l, ch); if (ch.readyState === 'open') ch.onopen(); } };
    try {
      await l.pc.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
      await l.pc.setLocalDescription(await l.pc.createAnswer());
      await gathered(l.pc);
      if (!l.dead) conn?.send({ type: 'answer', to: from, n: msg.n, sdp: l.pc.localDescription.sdp });
    } catch { drop(from); }
  }

  function onSignal(msg) {
    if (closed || msg?.to !== me.id || typeof msg.sdp !== 'string' || typeof msg.from !== 'string') return;
    if (msg.type === 'offer' && hostId() === me.id) answer(msg.from, msg);
    else if (msg.type === 'answer') {
      const l = links.get(msg.from);
      if (l && l.n === msg.n && l.pc.signalingState === 'have-local-offer') l.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp }).catch(() => drop(msg.from));
    }
  }

  openRoom(`${channel}:rtc`, { id: me.id, name: me.name, joinedAt: Date.now() }, { onMessage: onSignal, onPeers() {}, onStatus(s) { online = s === 'online'; } })
    .then((c) => { if (closed) c.close(); else conn = c; }).catch(() => {});

  const timer = setInterval(() => {
    if (!conn || !online) return;
    const host = hostId();
    if (host !== current) { for (const id of [...links.keys()]) drop(id); current = host; tries = 0; started = 0; }
    if (!host || host === me.id) return;
    const l = links.get(host);
    if (l?.open) return;
    if (!l || Date.now() - started > TRY_MS) call(host);
  }, 500);

  return {
    linked: (id) => id === me.id || !!links.get(id)?.open,
    /** 여러 번 해도 안 이어지는지 (참가한 사람 쪽) */
    get failing() { return tries > FAIL_TRIES; },
    fast(id, buf) { const l = links.get(id); if (l?.open && l.fast.bufferedAmount < 40000) try { l.fast.send(buf); return true; } catch {} return false; },
    sure(id, obj) { const l = links.get(id); if (l?.open) try { l.sure.send(JSON.stringify(obj)); return true; } catch {} return false; },
    close() { closed = true; clearInterval(timer); for (const id of [...links.keys()]) drop(id); conn?.close(); },
  };
}
