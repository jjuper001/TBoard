// 방장이 심판인 방 동기화 (게임 규칙은 Game 클래스로 받는다)
//
// 방식
// - 방장 = 접속자 중 가장 먼저 들어온 사람. 방장이 나가면 다음 사람이 이어받는다 (모두 같은 상태를 갖고 있어서 가능)
// - 참가자는 요청(req)을 방장에게 보내고, 방장이 game.handle()로 판정해 이벤트(ev)를 만들어 모두에게 보낸다
// - 이벤트마다 일련번호(seq)가 있어서, 빠진 것이 있으면 전체 상태(state)를 다시 받는다
//
// 메시지: need(상태 요청) · state(전체 상태) · req(요청) · ev(이벤트) · nack(거절된 요청)
//
// Game이 가져야 할 것
//   static fromSnapshot(s), static isValidSnapshot(s)
//   snapshot(), isNewer(s), players: { id: { name, member, ... } }
//   handle(from, req, { fromHost }) → ev | null   방장만 부른다. ev를 바로 적용까지 한다
//   apply(ev) → 'ok' | 'old' | 'gap'
import { openRoom } from './room.js';

export function createSession({ channel, me, Game, create = null, open = openRoom, hooks = {} }) {
  const { onEvent = () => {}, onState = () => {}, onNack = () => {}, onChange = () => {} } = hooks;
  const self = { id: me.id, name: me.name, joinedAt: Date.now() };
  let conn = null;
  let closed = false;
  let status = 'connecting';
  let peers = [self];
  let game = null;
  let tries = 0;
  let timer = null;

  const amHost = () => peers[0]?.id === me.id;
  const send = (msg) => conn?.send(msg);

  // 방장이 만든 이벤트를 모두에게 보내고 내 화면에도 반영
  function broadcast(ev, mine) {
    if (!ev) return;
    send({ type: 'ev', ev });
    onEvent(ev, mine);
  }

  // 아직 참가자가 아니거나 이름이 바뀌었으면 참가 요청
  function ensureJoined() {
    const p = game?.players[me.id];
    if (!game || (p && p.name === me.name && p.member === me.member)) return;
    request({ type: 'join', name: me.name, member: me.member });
  }

  /** 요청 보내기 (내가 방장이면 바로 판정). 받아들여지지 않으면 onNack(req) */
  function request(req) {
    if (!game) return;
    if (amHost()) {
      const ev = game.handle(me.id, req, { fromHost: true });
      if (ev) broadcast(ev, true);
      else onNack(req);
    } else {
      send({ type: 'req', req });
    }
  }

  function loadState(snap) {
    const prev = game;
    game = Game.fromSnapshot(snap);
    onState(prev);
    ensureJoined();
  }

  /** 방장이 새 판으로 바꿀 때 */
  function replace(next) {
    if (!amHost()) return;
    loadState(next.snapshot());
    send({ type: 'state', snap: game.snapshot() });
  }

  /** 상태를 다시 받기 (기다리던 응답이 안 올 때) */
  function resync() {
    if (!amHost()) send({ type: 'need' });
  }

  function onMessage(msg) {
    if (!msg || typeof msg.type !== 'string' || typeof msg.from !== 'string') return;
    switch (msg.type) {
      case 'need':
        if (amHost() && game) send({ type: 'state', snap: game.snapshot() });
        break;
      case 'state':
        if (Game.isValidSnapshot(msg.snap) && (!game || game.isNewer(msg.snap))) loadState(msg.snap);
        break;
      case 'req':
        if (amHost() && game && msg.req && typeof msg.req === 'object') {
          const ev = game.handle(msg.from, msg.req, { fromHost: false });
          if (ev) broadcast(ev, false);
          else send({ type: 'nack', to: msg.from, req: msg.req });
        }
        break;
      case 'nack':
        if (msg.to === me.id) onNack(msg.req);
        break;
      case 'ev': {
        if (!game) { send({ type: 'need' }); break; }
        const r = game.apply(msg.ev);
        if (r === 'ok') onEvent(msg.ev, msg.ev.player === me.id);
        else if (r === 'gap') send({ type: 'need' });
        break;
      }
    }
  }

  function onPeers(list) {
    const wasHost = amHost();
    peers = list.some((p) => p.id === me.id) ? list : [...list, self];
    if (game && amHost() && !wasHost) ensureJoined(); // 방장이 나가서 내가 이어받음
    onChange();
  }

  function onStatus(s) {
    status = s;
    if (s === 'online' && !game) start();
    onChange();
  }

  // 연결된 뒤: 방을 만든 사람이면 새 판, 아니면 방장에게 상태 요청 (2초마다, 5번까지)
  function start() {
    const fresh = create?.();
    if (fresh) {
      game = fresh;
      onState(null);
      ensureJoined();
      return;
    }
    const ask = () => {
      if (game || closed) return;
      if (tries >= 5) { onChange(); return; }
      tries++;
      send({ type: 'need' });
      timer = setTimeout(ask, 2000);
    };
    ask();
  }

  // 연결은 한 박자 늦게 시작한다 (createSession이 끝나 화면 쪽에서 session을 쓸 수 있게 된 뒤)
  Promise.resolve()
    .then(() => open(channel, self, { onMessage, onPeers, onStatus }))
    .then((c) => { if (closed) c.close(); else conn = c; })
    .catch(() => { status = 'offline'; onChange(); });

  return {
    get game() { return game; },
    get peers() { return peers; },
    get status() { return status; },
    /** 방을 못 찾았는지 (상태 요청을 5번 했는데 응답 없음) */
    get lost() { return !game && tries >= 5; },
    amHost,
    online: (id) => peers.some((p) => p.id === id),
    request,
    replace,
    resync,
    close() {
      closed = true;
      clearTimeout(timer);
      conn?.close();
    },
  };
}
