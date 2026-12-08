// 방장이 심판인 방 동기화 (게임 규칙은 Game 클래스로 받는다)
//
// 방식
// - 방장 = 접속자 중 가장 먼저 들어온 사람. 방장이 나가면 다음 사람이 이어받는다 (모두 같은 상태를 갖고 있어서 가능)
// - 방장은 3초마다 신호(beat)를 보낸다. 8초 동안 방장에게서 아무 소식이 없으면(휴대폰 화면을 끄고 나가서
//   접속자 목록에서 늦게 빠지는 경우 등) 그 사람을 건너뛰고 다음 사람이 바로 방장이 된다 → 방이 멈추지 않음
// - 참가자는 요청(req)을 방장에게 보내고, 방장이 game.handle()로 판정해 이벤트(ev)를 만들어 모두에게 보낸다
// - 이벤트마다 일련번호(seq)가 있어서, 빠진 것이 있으면 전체 상태(state)를 다시 받는다
//
// - 동기화 단추(refresh): 일련번호가 같아도 판정 담당의 상태로 덮어씀 (need·state에 force). 3초 안에 답이 없으면 연결을 다시 맺고 한 번 더
//
// 메시지: need(상태 요청) · state(전체 상태) · req(요청) · ev(이벤트) · nack(거절된 요청) · beat(방장 신호)
//
// Game이 가져야 할 것
//   static fromSnapshot(s), static isValidSnapshot(s)
//   snapshot(), isNewer(s), players: { id: { name, member, ... } }
//   handle(from, req, { fromHost }) → ev | null   방장만 부른다. ev를 바로 적용까지 한다
//   apply(ev) → 'ok' | 'old' | 'gap'
import { openRoom } from './room.js?v=77512b7';

// leader(): (선택) 판정 담당으로 삼고 싶은 사람 id
// autoCreate(): (선택) 아무도 없는 방이면 새 상태를 만든다 (방 이름으로 들어왔는데 처음인 경우)
//   여기서 "방장"은 요청 순서만 정하는 판정 담당이고 화면에 보이는 권한은 없다. 방장 기능은 제재가 필요해지면 그때 만든다
export function createSession({ channel, me, Game, create = null, open = openRoom, hooks = {}, leader = null, autoCreate = null }) {
  const { onEvent = () => {}, onState = () => {}, onNack = () => {}, onChange = () => {} } = hooks;
  // 새 판을 만드는 사람은 들어온 시각을 앞당겨 항상 첫 방장이 되게 한다
  // (여럿이 같은 순간에 들어오면 판이 없는 사람이 방장이 되어 서로 기다리며 멈출 수 있음)
  const fresh = create?.() ?? null;
  const self = { id: me.id, name: me.name, joinedAt: Date.now() - (fresh ? 5000 : 0) };
  let conn = null;
  let closed = false;
  let status = 'connecting';
  let peers = [self];
  let game = null;
  let tries = 0;
  let timer = null;
  let autoMade = false; // 빈 방이라 내가 자동으로 만들었는지
  let forced = null;    // 동기화 단추로 판정 담당의 상태를 기다리는 중 { resolve, timer }
  let opening = 0;      // 연결 번호 (다시 연결하면 예전 연결은 버림)

  const BEAT_MS = 3000;   // 방장 신호 간격
  const SILENT_MS = 8000; // 이만큼 소식이 없으면 방장이 나간 것으로 본다
  const heard = new Map(); // id → 마지막으로 메시지를 받은 시각
  const silent = new Set(); // 소식이 끊긴 사람 (다시 메시지를 보내면 빠짐)
  let hostSince = Date.now(); // 지금 방장이 방장이 된 시각 (내 화면 기준)
  let lastHost = null;
  let lastBeat = 0;

  /** 지금 방장 id: 들어온 순서대로, 소식이 끊긴 사람은 건너뜀 */
  const hostId = () => {
    const l = leader?.();
    if (l && (l === me.id || (peers.some((p) => p.id === l) && !silent.has(l)))) return l;
    return peers.find((p) => p.id === me.id || !silent.has(p.id))?.id ?? me.id;
  };
  const amHost = () => hostId() === me.id;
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
    heard.set(msg.from, Date.now());
    if (silent.delete(msg.from)) onChange();
    switch (msg.type) {
      case 'need':
        if (amHost() && game) send(msg.force ? { type: 'state', snap: game.snapshot(), force: true, to: msg.from } : { type: 'state', snap: game.snapshot() });
        break;
      case 'state':
        if (!Game.isValidSnapshot(msg.snap)) break;
        // 동기화 단추: 판정 담당이 보낸 상태면 일련번호가 같거나 낮아도 덮어쓴다 (to가 없으면 판정 담당이 모두에게 보낸 것)
        if (msg.force && (!msg.to || msg.to === me.id) && msg.from === hostId()) { loadState(msg.snap); settle(true); break; }
        // 두 사람이 동시에 빈 방을 만들었으면, 내가 만든 것을 버리고 판정 담당의 것을 따른다
        if (autoMade && !amHost() && msg.from === hostId()) { autoMade = false; loadState(msg.snap); break; }
        if (!game || game.isNewer(msg.snap)) loadState(msg.snap);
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
    for (const id of silent) if (!peers.some((p) => p.id === id)) silent.delete(id);
    if (!wasHost && amHost()) becameHost();
    onChange();
  }

  // 방장이 나가서 내가 이어받음: 참가 확인, 모두에게 지금 상태를 한 번 보내 맞춘다
  function becameHost() {
    if (!game) return;
    ensureJoined();
    send({ type: 'state', snap: game.snapshot() });
  }

  // 1초마다: 방장이면 신호 보내기, 아니면 방장 소식이 끊겼는지 확인
  //         아직 참가자 명단에 없으면 3초마다 참가 요청 다시 보내기 (요청이 중간에 사라졌을 때)
  let lastJoin = 0;
  const watch = setInterval(() => {
    if (closed || status !== 'online') return;
    const now = Date.now();
    if (game && !game.players[me.id] && !game.full && now - lastJoin >= 3000) {
      lastJoin = now;
      ensureJoined();
    }
    const h = hostId();
    if (h !== lastHost) { lastHost = h; hostSince = now; }
    if (h === me.id) {
      if (peers.length > 1 && now - lastBeat >= BEAT_MS) { lastBeat = now; send({ type: 'beat' }); }
      return;
    }
    if (now - Math.max(heard.get(h) ?? 0, hostSince) > SILENT_MS) {
      silent.add(h);
      if (amHost()) becameHost();
      onChange();
    }
  }, 1000);

  function onStatus(s) {
    status = s;
    if (s === 'online' && !game) start();
    if (s === 'online' && forced && game && !amHost()) send({ type: 'need', force: true }); // 다시 연결된 뒤 한 번 더
    onChange();
  }

  function settle(ok) {
    if (!forced) return;
    clearTimeout(forced.timer);
    const { resolve } = forced;
    forced = null;
    resolve(ok);
  }

  /** 동기화 단추: 판정 담당의 상태로 덮어쓰기. 내가 판정 담당이면 내 상태를 모두에게 다시 보냄 → Promise<true|false> */
  function refresh() {
    if (closed) return Promise.resolve(false);
    settle(false);
    if (amHost()) {
      if (game) send({ type: 'state', snap: game.snapshot(), force: true });
      onChange();
      return Promise.resolve(!!game);
    }
    return new Promise((resolve) => {
      forced = { resolve, timer: null };
      send({ type: 'need', force: true });
      // 3초 안에 답이 없으면 연결을 다시 맺고(연결되면 onStatus에서 한 번 더 요청), 4초 더 기다림
      forced.timer = setTimeout(() => {
        if (!forced) return;
        reconnect();
        forced.timer = setTimeout(() => settle(false), 4000);
      }, 3000);
    });
  }

  function connect() {
    const n = ++opening;
    Promise.resolve()
      .then(() => open(channel, self, { onMessage: (m) => { if (n === opening) onMessage(m); }, onPeers: (l) => { if (n === opening) onPeers(l); }, onStatus: (st) => { if (n === opening) onStatus(st); } }))
      .then((c) => { if (closed || n !== opening) c.close(); else conn = c; })
      .catch(() => { if (n === opening) { status = 'offline'; onChange(); } });
  }

  function reconnect() {
    if (closed) return;
    const old = conn;
    conn = null;
    old?.close();
    connect();
  }

  // 연결된 뒤: 방을 만든 사람이면 새 판, 아니면 방장에게 상태 요청 (2초마다, 5번까지)
  function start() {
    if (fresh && !game) {
      game = fresh;
      onState(null);
      ensureJoined();
      return;
    }
    const ask = () => {
      if (game || closed) return;
      // 한 번 물어봤는데 답이 없고, 지금 있는 사람 중 내가 첫 번째면 → 빈 방이므로 내가 만든다
      if (autoCreate && tries >= 1 && amHost()) {
        game = autoCreate();
        autoMade = true;
        onState(null);
        ensureJoined();
        send({ type: 'state', snap: game.snapshot() });
        return;
      }
      if (tries >= 5 && !autoCreate) { onChange(); return; }
      tries++;
      send({ type: 'need' });
      timer = setTimeout(ask, 2000);
    };
    ask();
  }

  // 연결은 한 박자 늦게 시작한다 (createSession이 끝나 화면 쪽에서 session을 쓸 수 있게 된 뒤)
  connect();

  return {
    get game() { return game; },
    get peers() { return peers; },
    get status() { return status; },
    /** 방을 못 찾았는지 (상태 요청을 5번 했는데 응답 없음) */
    get lost() { return !game && tries >= 5 && !autoCreate; },
    amHost,
    hostId,
    online: (id) => peers.some((p) => p.id === id),
    /** 방에 있고 소식도 끊기지 않은 사람인지 */
    alive: (id) => id === me.id || (peers.some((p) => p.id === id) && !silent.has(id)),
    request,
    replace,
    resync,
    refresh,
    close() {
      closed = true;
      settle(false);
      clearTimeout(timer);
      clearInterval(watch);
      conn?.close();
    },
  };
}
