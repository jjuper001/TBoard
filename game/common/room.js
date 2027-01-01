// 방 실시간 연결 (메시지 주고받기 + 접속자 목록)
// - 기본: Supabase Realtime (Broadcast로 메시지, Presence로 접속자 목록)
// - 주소에 ?local 이 있으면: 같은 브라우저의 탭끼리 BroadcastChannel로 연결 (서버 없이 테스트용)
//
// openRoom(channelName, me, handlers) → Promise<{ send(msg), close() }>
//   me: { id, name, joinedAt }
//   handlers.onMessage(msg)   다른 사람이 보낸 메시지 (msg.from = 보낸 사람 id). 내가 보낸 것은 오지 않는다
//   handlers.onPeers(list)    지금 방에 있는 사람들 (나 포함, 들어온 순서)
//   handlers.onStatus(s)      'connecting' | 'online' | 'offline'
//   handlers.onBytes(buf)     (선택) sendBytes(buf)로 보낸 바이트 묶음 (보낸 사람 표시는 없음)
// options.presence = false 면 접속자 목록을 쓰지 않는다 (서버의 접속자 목록 한도가 작아서: 한 사람이 30초에 5번)
import { getClient, isLocalMode } from './supabase.js?v=b15cab59';

// 들어온 순서로 정렬 (같은 시각이면 id 순)
const byJoin = (a, b) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1);

export function openRoom(channelName, me, handlers, { presence = true } = {}) {
  return isLocalMode() ? openLocal(channelName, me, handlers) : openSupabase(channelName, me, handlers, presence);
}

async function openSupabase(channelName, me, { onMessage, onPeers, onStatus, onBytes }, presence) {
  let joined = false;
  onStatus('connecting');
  const client = await getClient();
  const channel = client.channel(channelName, {
    config: { broadcast: { self: false }, ...(presence ? { presence: { key: me.id } } : {}) },
  });
  channel.on('broadcast', { event: 'm' }, ({ payload }) => onMessage(payload));
  if (onBytes) channel.on('broadcast', { event: 'b' }, ({ payload }) => { if (payload instanceof ArrayBuffer) onBytes(payload); });
  if (presence) channel.on('presence', { event: 'sync' }, () => {
    // 같은 사람(같은 id)이 탭·기기 여러 개로 들어와 있으면 그중 가장 먼저 들어온 기록을 쓴다
    // (metas[0]은 화면마다 받은 순서가 달라 사람 순서·판정 담당이 화면마다 달라질 수 있었음)
    const list = Object.values(channel.presenceState())
      .map((metas) => metas.filter((p) => p && typeof p.id === 'string' && Number.isFinite(p.joinedAt)).sort(byJoin)[0])
      .filter(Boolean);
    onPeers(list.sort(byJoin));
  });
  channel.subscribe(async (status) => {
    joined = status === 'SUBSCRIBED';
    if (joined) {
      if (presence) await channel.track({ id: me.id, name: me.name, joinedAt: me.joinedAt });
      onStatus('online');
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      onStatus('offline');
    }
  });
  return {
    send(msg) {
      channel.send({ type: 'broadcast', event: 'm', payload: { ...msg, from: me.id } });
    },
    sendBytes(buf) { if (joined) channel.send({ type: 'broadcast', event: 'b', payload: buf }); },
    close() {
      client.removeChannel(channel);
    },
  };
}

// 서버 없이 같은 브라우저의 탭끼리 (테스트용). 1초마다 신호를 보내고 3.5초 동안 없으면 나간 것으로 본다
async function openLocal(channelName, me, { onMessage, onPeers, onStatus, onBytes }) {
  const bc = new BroadcastChannel(channelName);
  const peers = new Map([[me.id, { ...me, seen: Infinity }]]);
  let last = '';
  const publish = () => {
    const now = Date.now();
    for (const [id, p] of peers) if (now - p.seen > 3500) peers.delete(id);
    const list = [...peers.values()].map(({ id, name, joinedAt }) => ({ id, name, joinedAt })).sort(byJoin);
    const key = JSON.stringify(list);
    if (key !== last) { last = key; onPeers(list); }
  };
  const ping = () => bc.postMessage({ type: '_ping', from: me.id, name: me.name, joinedAt: me.joinedAt });
  bc.onmessage = ({ data }) => {
    if (!data) return;
    if (data.type === '_bytes') { onBytes?.(data.buf); return; }
    if (data.from === me.id && data.type.startsWith('_')) return; // 같은 사람의 다른 탭. 글은 실제 서버처럼 받는다
    if (data.type === '_ping') {
      const isNew = !peers.has(data.from);
      peers.set(data.from, { id: data.from, name: data.name, joinedAt: data.joinedAt, seen: Date.now() });
      if (isNew) ping(); // 새로 온 사람에게 바로 나를 알림
      publish();
    } else if (data.type === '_bye') {
      peers.delete(data.from);
      publish();
    } else {
      onMessage(data);
    }
  };
  const timer = setInterval(() => { ping(); publish(); }, 1000);
  ping();
  publish();
  setTimeout(() => onStatus('online'), 0);
  return {
    send(msg) { bc.postMessage({ ...msg, from: me.id }); },
    sendBytes(buf) { bc.postMessage({ type: '_bytes', buf }); },
    close() {
      clearInterval(timer);
      bc.postMessage({ type: '_bye', from: me.id });
      bc.close();
    },
  };
}
