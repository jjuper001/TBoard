// 🦇 밤의 생존자 같이 하기 화면 (같이 하기 방 play/ 안에 들어가는 부품)
// mountSurvivor(root, { channel, me, creating, leader, onLeave, onFinish })
//   onFinish(result): 판이 끝나면 결과를 방 화면에 알림 (판정 담당 화면에서 한 번, 그 방의 오락실 글 아래 결과 목록 — play/js/results.js)
//   방식(함께 버티기 | 겨루기) 고르기 → 캐릭터 고르기·준비 → 싸움(화면 전체) → 결과 → 한 판 더
// - 준비·결과는 다른 게임처럼 방 동기화(session.js)로 맞춘다 (party.js)
// - 싸움은 판을 여는 사람(host) 기기에서만 돌고, 1초에 15번 각자 화면만큼 잘라 직접 연결(net.js)로 보낸다. 받은 사람은 replica.js로 이어 그린다
// - 자기 캐릭터는 각자 기기에서 바로 움직이고 자리만 알려 준다. 맞음·경험치·선택지는 host가 정한다
import { World, STEP, PICK_SECONDS, CHEST_SECONDS } from './game.js?v=35560f9';
import { Arena } from './pvp.js?v=35560f9';
import { Party, seatsMax, seatsMin } from './party.js?v=35560f9';
import { HEROES, PVP } from './data.js?v=35560f9';
import { Replica } from './replica.js?v=35560f9';
import { encode, decode, isMine, audible } from './codec.js?v=35560f9';
import { openLinks } from './net.js?v=35560f9';
import { Renderer } from './render.js?v=35560f9';
import { STAGE, clock, icon, slots, makeToast, heroGrid, heroInfo, levelUpPanel, chestPanel, levelUpTray, chestTray, statList, teamList, rankList, Hud, Controls } from './ui.js?v=35560f9';
import * as store from './storage.js?v=35560f9';
import * as sound from './sound.js?v=35560f9';
import { esc } from '../../common/util.js?v=35560f9';
import { createSession } from '../../common/session.js?v=35560f9';
import { createFinisher, survivorResult } from '../../play/js/results.js?v=35560f9';

const SEND = 1 / 15;         // 상태 보내기 간격 (보석은 세 번에 한 번)
const REPORT = 1 / 20;       // 내 자리 알리기 간격
const AWAY_MS = 6000;        // 이만큼 소식이 없으면 나간 것으로 (몬스터가 쫓지 않음, 다시 이어지면 돌아옴)
const LINK_MS = 12000;       // 준비 화면에서 친구와 이어지기를 기다리는 시간. 지나면 이어진 사람끼리 시작할 수 있다
const LOST_MS = 25000;       // 판을 여는 사람 소식이 이만큼 없으면 판을 끝냄

export function mountSurvivor(root, { channel, me, creating = false, leader = null, onLeave = () => {}, onFinish = null }) {
  root.innerHTML = '<div class="sv coop"><div class="lobby-box"></div><div class="stage" hidden></div></div>';
  const lobby = root.querySelector('.lobby-box'); const stage = root.querySelector('.stage');
  const saved = store.load(); let soundOn = saved.sound; let musicOn = saved.music;
  sound.setSound(soundOn); sound.setMusic(musicOn);
  let run = null; let closed = false; let lobbyKey = ''; let askedHero = false;

  const session = createSession({
    channel, me, Game: Party, leader,
    create: () => (creating ? Party.create() : null),
    hooks: { onEvent: () => sync(), onState: () => sync(), onChange: () => sync() },
  });
  const report = createFinisher(onFinish, () => session.amHost());
  // 준비하는 동안은 방의 판정 담당에게, 싸우는 동안은 판을 연 사람에게 잇는다
  const center = () => { const g = session.game; return !g ? null : g.phase === 'run' ? g.host : session.hostId(); };
  const links = openLinks({ channel, me, hostId: center, onMessage: (id, m) => run?.onMessage(id, m), onLinks: () => sync() });
  const present = () => (session.game?.order ?? []).filter((id) => session.alive(id));
  const amHost = () => session.amHost();
  // 아직 안 이어진 친구 → 처음 본 시각 (연결에 2~3초 걸리는데 그 전에 혼자 출발하지 않게)
  const linkingSince = new Map();
  function stillLinking(ids) {
    const now = Date.now(); let wait = 0;
    for (const id of ids) {
      if (links.linked(id)) { linkingSince.delete(id); continue; }
      if (!linkingSince.has(id)) linkingSince.set(id, now);
      wait = Math.max(wait, LINK_MS - (now - linkingSince.get(id)));
    }
    clearTimeout(linkTimer);
    if (wait > 0) linkTimer = setTimeout(sync, wait + 50);
    return wait > 0;
  }
  let linkTimer = 0;

  // ───── 준비 화면 ─────
  function sync() {
    if (closed) return;
    const g = session.game;
    if (!g) { lobby.innerHTML = `<p class="lead">${session.status === 'offline' ? '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요' : '불러오는 중…'}</p>`; lobbyKey = ''; return; }
    if (!askedHero && g.players[me.id]) { askedHero = true; if (HEROES[saved.hero] && g.phase === 'pick') session.request({ type: 'hero', hero: saved.hero }); }
    if (g.phase === 'run' && !run && g.seats.includes(me.id)) begin(g);
    if (g.phase !== 'run' && run) finish();
    if (g.phase === 'over') report(survivorResult(g, channel));
    const html = g.phase === 'over' ? overHTML(g) : g.phase === 'run' ? '<p class="lead">친구들이 싸우는 중이에요. 이번 판이 끝나면 같이 할 수 있어요</p>' : pickHTML(g);
    if (html !== lobbyKey) { lobbyKey = html; lobby.innerHTML = html; }
  }

  function pickHTML(g) {
    const pvp = g.mode === 'pvp'; const most = seatsMax(g.mode); const few = seatsMin(g.mode);
    const here = present(); const seats = here.slice(0, most); const mine = g.players[me.id]; const ready = g.ready.includes(me.id);
    const host = session.hostId(); const inSeat = seats.includes(me.id);
    const state = (id) => {
      const linked = amHost() ? links.linked(id) : id === me.id ? links.linked(host) : true;
      if (!linked) return `<small class="${id === me.id && links.failing ? 'bad' : ''}">${id === me.id && links.failing ? '연결 안 됨' : '잇는 중…'}</small>`;
      return g.ready.includes(id) ? '<small class="ok">✔ 준비</small>' : '<small>고르는 중</small>';
    };
    const all = seats.every((id) => g.ready.includes(id)); const linkedSeats = seats.filter((id) => links.linked(id));
    let go = '';
    if (inSeat && amHost()) {
      const wait = seats.length - linkedSeats.length;
      const linking = stillLinking(seats);
      const enough = (linking ? seats : linkedSeats).length >= few;
      const text = !enough ? `겨루기는 ${few}명부터 할 수 있어요` : !all ? '모두 준비하면 시작할 수 있어요' : linking ? '친구와 잇는 중…' : wait ? `이어진 ${linkedSeats.length}명만 시작하기` : `출발! (${seats.length}명)`;
      go = `<button class="cta" data-a="go" ${all && !linking && enough ? '' : 'disabled'}>${text}</button>`;
    } else if (inSeat && ready) go = `<p class="lead">모두 준비하면 ${esc(g.players[host]?.name ?? '')} 님이 시작해요</p>`;
    return `<h2>🦇 밤의 생존자</h2>
      <div class="modes" role="group" aria-label="방식">${[['coop', '🤝 함께 버티기', `2~${seatsMax('coop')}명`], ['pvp', '⚔️ 겨루기', `${PVP.min}~${PVP.max}명`]].map(([m, name, n]) => `<button data-mode="${m}" aria-pressed="${g.mode === m}" ${mine ? '' : 'disabled'}><b>${name}</b><small>${n}</small></button>`).join('')}</div>
      <p class="lead">${pvp ? '암흑의 구름이 땅을 좁혀 와요. 마지막까지 살아남으세요' : '함께 15분을 버티고 밤의 군주를 쓰러뜨리세요'}</p>
      <ul class="party" aria-label="같이 하는 사람">${Array.from({ length: most }, (_, i) => {
        const p = g.players[seats[i]];
        return p ? `<li style="--c:${p.color}">${icon(`${p.hero}0`, 48)}<b>${esc(p.name)}</b>${state(seats[i])}</li>` : '<li class="empty">빈자리</li>';
      }).join('')}</ul>
      ${!inSeat ? `<p class="lead">${most}명까지 같이 할 수 있어요. 자리가 나면 들어갈 수 있어요</p>` : `
      ${ready ? '' : `${heroGrid(mine.hero)}${heroInfo(mine.hero)}`}
      <button class="${ready ? 'ghost' : 'cta ready'}" data-a="ready">${ready ? '캐릭터 다시 고르기' : '준비 완료'}</button>${go}`}
      ${!amHost() && links.failing ? '<p class="alert">친구 기기와 직접 연결이 안 되고 있어요. 두 사람이 같은 와이파이를 쓰거나, 와이파이 ↔ 데이터를 바꿔 보세요. 계속 다시 시도하는 중이에요.</p>' : ''}
      ${pvp ? `<ul class="tips"><li>서로 멀리 떨어진 곳에서 시작해요. 몬스터를 잡아 각자 자라세요</li>
      <li>상대가 어디 있는지는 알려 주지 않아요. 화면 안에 들어와야 보이고, 내 무기는 상대도 맞혀요</li>
      <li>화살표와 숫자는 가장 가까운 암흑의 구름이에요. 구름 속에 있으면 체력이 계속 줄어요</li>
      <li>고르는 동안에도 움직일 수 있어요. 그동안에도 맞아요</li>
      <li>시작을 누른 사람의 기기에서 게임이 돌아요. 그 사람이 나가면 판이 끝나요</li></ul>` : `<ul class="tips"><li>경험치와 레벨은 함께 오르고, 무기는 각자 골라요. 고르는 ${PICK_SECONDS}초 동안은 맞지 않아요</li>
      <li>쓰러진 친구 옆에 3초 서 있으면 일으킬 수 있어요. 모두 쓰러지면 끝나요</li>
      <li>화면 밖 친구는 가장자리에 화살표로 보여요</li>
      <li>시작을 누른 사람의 기기에서 게임이 돌아요. 그 사람이 나가면 판이 끝나요</li></ul>`}`;
  }

  function overHTML(g) {
    const r = g.result;
    if (r.why === 'last') return `<h2>🏆 ${esc(r.rows[0].name)} 님이 살아남았어요!</h2><p class="lead">버틴 시간 <b>${clock(r.time)}</b> · ⚔ 쓰러뜨린 사람 · 💀 잡은 몬스터</p>
      ${rankList(r.rows)}<button class="cta" data-a="again">한 판 더</button>`;
    const title = { win: '아침이 밝았어요!', over: '모두 쓰러졌어요', lost: '판이 끊겼어요' }[r.why];
    return `<h2>${title}</h2><p class="lead">${r.why === 'lost' ? '판을 연 사람의 연결이 끊겨 끝났어요' : `버틴 시간 <b>${clock(r.time)}</b> · 레벨 <b>${r.level}</b>`}</p>
      ${teamList(r.rows)}<button class="cta" data-a="again">한 판 더</button>`;
  }

  lobby.addEventListener('click', (e) => {
    const b = e.target.closest('button'); const g = session.game; if (!b || !g) return;
    sound.unlock();
    if (b.dataset.mode) session.request({ type: 'mode', mode: b.dataset.mode });
    else if (b.dataset.hero) { store.save({ hero: b.dataset.hero }); session.request({ type: 'hero', hero: b.dataset.hero }); }
    else if (b.dataset.a === 'ready') session.request({ type: 'ready', on: !g.ready.includes(me.id) });
    else if (b.dataset.a === 'again') session.request({ type: 'again' });
    else if (b.dataset.a === 'go' && amHost()) {
      const seats = present().slice(0, seatsMax(g.mode)).filter((id) => links.linked(id));
      session.request({ type: 'go', seats: [me.id, ...seats.filter((id) => id !== me.id)] });
    }
  });

  // ───── 싸움 ─────
  function begin(g) {
    const roster = g.seats.map((id) => ({ id, name: g.players[id].name, color: g.players[id].color, hero: g.players[id].hero }));
    run = startRun({ pvp: g.mode === 'pvp', roster, index: g.seats.indexOf(me.id), hosting: g.host === me.id });
  }
  function finish() { run.stop(); run = null; linkingSince.clear(); }

  function startRun({ pvp, roster, index, hosting }) {
    stage.hidden = false; stage.innerHTML = STAGE;
    const $ = (s) => stage.querySelector(s);
    const screen = $('.screen'); const hudEl = $('.hud'); hudEl.hidden = false; $('.touch').hidden = false;
    const toast = makeToast($('.toast')); const hud = new Hud(hudEl, '메뉴', '☰'); const renderer = new Renderer($('.view'));
    let view = renderer.resize(innerWidth, innerHeight); let alive = true; let ready = false;
    const world = hosting ? new (pvp ? Arena : World)(roster, { view }) : new Replica(roster, index, pvp);
    let build = hosting ? world.players[0] : null;   // 내 무기·선택지
    let shown = ''; let menu = false; let shownAt = 0;
    const controls = new Controls($('.touch'), { active: () => alive && (pvp || !shown) && !menu, onTouch: sound.unlock });
    sound.setHeat(0); sound.playMusic('battle'); sound.hush(false);
    toast(pvp ? '모두 멀리 흩어졌어요. 마지막까지 살아남으세요!' : roster.length > 1 ? '친구와 멀어지지 마세요!' : '몬스터가 몰려옵니다!');
    let lock = null; const stayAwake = () => navigator.wakeLock?.request('screen').then((l) => { if (alive) lock = l; else l.release(); }).catch(() => {});
    stayAwake();
    renderer.load().then(() => { ready = true; }).catch(() => toast('그림을 불러오지 못했어요'));

    // ── 여는 사람: 받은 조작, 보낼 상태 ──
    const guests = hosting ? world.players.slice(1).map((pl) => ({ pl, heard: performance.now(), silent: 0, told: '', events: [] })) : [];
    let sendIn = 0; let round = 0; let ended = 0;
    const buildOf = (pl) => ({
      phase: pl.phase, weapons: pl.weapons.map(({ id, level, evolved }) => ({ id, level, evolved })), passives: pl.passives, choices: pl.choices, chest: pl.chest, rerolls: pl.rerolls, stats: pl.stats,
      level: (pl.level ?? world.level) - pl.pendingLevels + 1, slow: pl.slow > 0, down: pl.down, rank: pl.rank, watch: pl.watch?.index, key: `${pl.phase}:${pl.pendingLevels}:${pl.rerolls}:${pl.level ?? world.level}:${pl.pendingChests.length}`,
    });
    function broadcast() {
      round++;
      for (const o of guests) {
        const { pl } = o;
        if (!links.linked(pl.id)) { o.told = ''; o.events = []; continue; } // 다시 이어지면 처음부터 알려 준다
        const b = buildOf(pl); const text = JSON.stringify(b);
        if (text !== o.told && links.sure(pl.id, { type: 'build', b })) o.told = text;
        links.fast(pl.id, encode(world, pl, o.events, round % 3 === 0)); o.events = [];
      }
    }
    const SAY = { boss: (e) => [`⚠️ ${e.name} 등장!`, true], swarm: (e) => [e.text], down: (e) => [`${roster[e.pl].name} 님이 쓰러졌어요!`, true], revive: (e) => [`${roster[e.pl].name} 님이 일어났어요!`] };
    if (pvp) Object.assign(SAY, {
      cloud: (e) => [e.last ? '마지막 땅까지 구름이 덮쳐요!' : '암흑의 구름이 몰려와요!', true],
      down: (e) => { const n = roster[e.pl].name; const b = roster[e.by]?.name; return [`${b ? `${b} 님이 ${n} 님을 쓰러뜨렸어요` : `${n} 님이 ${{ cloud: '구름에 삼켜졌어요', monster: '몬스터에게 쓰러졌어요', left: '연결이 끊겨 빠졌어요' }[e.how] ?? '쓰러졌어요'}`}. ${e.left}명 남음`, e.pl === index || e.by === index]; },
    });

    // ── 참가한 사람: 받은 상태 ──
    let heardHost = performance.now(); let reportIn = 0;
    function onMessage(id, m) {
      if (!alive) return;
      if (hosting) {
        const o = guests.find((x) => x.pl.id === id); if (!o) return;
        o.heard = performance.now(); o.silent = 0; if (o.pl.gone) { o.pl.gone = false; o.told = ''; }
        if (m.type === 'at' && Array.isArray(m.p)) { const [x, y, dx, dy, moving, walked, w, h] = m.p; if (pvp || o.pl.phase === 'play') world.place(o.pl, { x, y, dx, dy, moving, walked, view: { w, h } }); }
        else if (m.key === buildOf(o.pl).key) world.as(o.pl, () => { if (m.type === 'pick') world.choose(m.i); else if (m.type === 'reroll') world.reroll(); else if (m.type === 'close') world.closeChest(); });
      } else if (id === roster[0].id) {
        heardHost = performance.now();
        if (m instanceof ArrayBuffer) world.push(decode(m));
        else if (m.type === 'build' && m.b) { build = m.b; world.move = build.stats.move * (build.slow ? PVP.slow : 1); world.busy = !pvp && build.phase !== 'play'; }
        else if (m.type === 'say') notice(m.e);
      }
    }
    function notice(e) { if (!SAY[e.type]) return; const [text, big] = SAY[e.type](e); toast(text, big); sound.play(e.type === 'down' ? 'hurt' : e.type === 'revive' ? 'heal' : e.type); }

    // ── 창 ──
    const openPanel = (html) => { toast.hide(); screen.innerHTML = `<div class="shade"><div class="panel">${html}</div></div>`; shownAt = performance.now(); controls.reset(); sound.hush(true); };
    const closePanel = () => { screen.innerHTML = ''; controls.reset(); sound.hush(false); };
    // 겨루기: 아래쪽 작은 창. 움직임을 막지 않는다
    const openTray = (html) => { screen.innerHTML = `<div class="tray">${html}</div>`; shownAt = performance.now(); renderer.safeBottom = screen.firstElementChild.offsetHeight + 74; };
    const closeTray = () => { screen.innerHTML = ''; renderer.safeBottom = undefined; };
    function panels() {
      if (!build) return;
      const b = hosting ? buildOf(build) : build;
      const want = b.phase === 'play' ? '' : b.key;
      if (pvp) {
        if (menu || want === shown) return; // 메뉴를 보는 동안에는 저절로 골라진다
        shown = want;
        if (b.phase === 'levelup') openTray(levelUpTray(b, PVP.pick)); else if (b.phase === 'chest') openTray(chestTray(b, PVP.chest)); else closeTray();
        return;
      }
      if (want === shown) return;
      shown = want; menu = false;
      if (b.phase === 'levelup') openPanel(levelUpPanel(b, b.level, PICK_SECONDS)); else if (b.phase === 'chest') openPanel(chestPanel(b, CHEST_SECONDS)); else closePanel();
    }
    const musicButton = () => `<button class="round${musicOn ? '' : ' off'}" data-a="music" aria-label="배경음악 ${musicOn ? '끄기' : '켜기'}">🎵</button>`;
    const soundButton = () => `<button class="round" data-a="sound" aria-label="효과음 ${soundOn ? '끄기' : '켜기'}">${soundOn ? '🔊' : '🔇'}</button>`;
    function openMenu() {
      if ((shown && !pvp) || !build) return;
      menu = true; shown = '';
      openPanel(`<h2>메뉴</h2><p class="sub">같이 하는 중이라 게임은 멈추지 않아요</p><div class="mine">${slots(build, 28, true)}</div>${statList(world.players[index].hp, build.stats)}
        <button class="cta" data-a="resume">이어서 하기</button><div class="row">${musicButton()}${soundButton()}<button class="ghost" data-a="leave">대기실로</button></div>`);
    }
    const tell = (type, more = {}) => {
      if (performance.now() - shownAt < 350) return; // 움직이던 손가락이 바로 고르지 않게
      if (!hosting) { links.sure(roster[0].id, { type, key: shown, ...more }); return; }
      world.as(build, () => { if (type === 'pick') world.choose(more.i); else if (type === 'reroll') world.reroll(); else world.closeChest(); });
      panels();
    };
    const click = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      sound.unlock();
      if (b.dataset.pick !== undefined) { tell('pick', { i: Number(b.dataset.pick) }); return; }
      switch (b.dataset.a) {
        case 'pause': openMenu(); break;
        case 'resume': menu = false; closePanel(); break;
        case 'leave': menu = false; closePanel(); onLeave(); break;
        case 'reroll': tell('reroll'); break;
        case 'close-chest': tell('close'); break;
        case 'music': musicOn = !musicOn; sound.setMusic(musicOn); store.save({ music: musicOn }); b.outerHTML = musicButton(); break;
        case 'sound': soundOn = !soundOn; sound.setSound(soundOn); store.save({ sound: soundOn }); b.outerHTML = soundButton(); break;
        default:
      }
    };
    screen.addEventListener('click', click); hudEl.addEventListener('click', click);
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(Digit|Numpad)[1-4]$/.test(e.code) && build?.phase === 'levelup') tell('pick', { i: Number(e.code.slice(-1)) - 1 });
      else if ((e.code === 'Enter' || e.code === 'Space') && build?.phase === 'chest') { e.preventDefault(); tell('close'); }
      else if (e.code === 'Escape') { if (menu) { menu = false; closePanel(); } else openMenu(); }
    };
    const onResize = () => { view = renderer.resize(innerWidth, innerHeight); if (hosting) world.view = view; };
    const onShow = () => { if (!document.hidden) stayAwake(); };
    addEventListener('keydown', onKey); addEventListener('resize', onResize); document.addEventListener('visibilitychange', onShow);

    // ── 매 장면 ──
    let before = performance.now(); let rest = 0; let waiting = null;
    function showWaiting(text) {
      if (text === waiting) return; waiting = text;
      stage.querySelector('.wait-host')?.remove();
      if (text) { const d = document.createElement('div'); d.className = 'wait-host'; d.textContent = text; stage.append(d); }
    }
    // 겨루기: 쓰러진 뒤 누구를 구경하는지
    let watching = '';
    function showWatching() {
      const b = hosting ? { down: build.down, rank: build.rank, watch: build.watch?.index } : build;
      const text = pvp && b?.down && roster[b.watch] ? `탈락 · ${b.rank}위 — ${roster[b.watch].name} 님을 구경하는 중${hosting ? '\n내 기기에서 판이 돌고 있어요. 끝날 때까지 나가지 말아 주세요' : ''}` : '';
      if (text === watching) return; watching = text;
      stage.querySelector('.sv-watching')?.remove();
      if (text) { const d = document.createElement('div'); d.className = 'sv-watching'; d.textContent = text; stage.append(d); }
    }
    const zoneText = () => {
      const z = world.zone; if (!z) return '';
      const left = world.players.filter((p) => !p.down && !p.gone).length;
      return `👥 ${left}명 남음 · ${z.moving ? '구름이 오는 중' : z.left > 0 ? '구름이 멈춤' : '온통 구름'}${z.left > 0 ? ` ${clock(Math.ceil(z.left))}` : ''}`;
    };
    function resultOf() {
      if (pvp && hosting) return { why: 'last', at: Date.now(), time: Math.floor(world.t), level: Math.max(...world.players.map((p) => p.level)), rows: world.ranking().map((p) => ({ ...roster[p.index], kills: p.kills, weapons: p.weapons.map(({ id, evolved }) => ({ id, evolved })), rank: p.rank, ko: p.ko })) };
      const rows = roster.map((r, i) => ({ ...r, kills: world.players[i].kills ?? 0, weapons: hosting ? world.players[i].weapons.map(({ id, evolved }) => ({ id, evolved })) : [] }));
      return { why: hosting ? world.ended : 'lost', at: Date.now(), time: Math.floor(world.t), level: world.level, rows };
    }
    function frame(now) {
      if (!alive) return;
      requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - before) / 1000); before = now;
      let events;
      if (hosting) {
        if (pvp) { for (const o of guests) if (!world.ended && !o.pl.down && (o.silent += dt) > PVP.away) world.fall(o.pl, 'left'); } // 판이 멈춰 있던 시간은 세지 않는다
        else for (const o of guests) o.pl.gone = now - o.heard > AWAY_MS;
        rest = Math.min(rest + dt, STEP * 4);
        while (rest >= STEP && !world.ended) { world.update(controls.read()); rest -= STEP; }
        events = world.events; world.events = [];
        for (const e of events) if (SAY[e.type]) for (const o of guests) links.sure(o.pl.id, { type: 'say', e });
        for (const o of guests) { o.events.push(...events); if (o.events.length > 300) o.events.splice(0, o.events.length - 300); }
        sendIn -= dt; if (sendIn <= 0) { sendIn = Math.max(sendIn + SEND, 0); broadcast(); }
        if (world.ended && !ended) { ended = now; sound.play(pvp ? 'win' : world.ended); } // 마지막 장면을 잠깐 보여 주고 결과로
        if (ended && now - ended > 1500) { ended = Infinity; session.request({ type: 'over', result: resultOf() }); }
      } else {
        world.update(controls.read(), dt);
        events = world.events; world.events = [];
        reportIn -= dt;
        if (reportIn <= 0 && world.time !== null && world.me === world.players[index]) {
          reportIn = REPORT; const m = world.me;
          links.fast(roster[0].id, JSON.stringify({ type: 'at', p: [+m.x.toFixed(1), +m.y.toFixed(1), +m.dx.toFixed(2), +m.dy.toFixed(2), m.moving ? 1 : 0, Math.round(m.walked), Math.round(view.w), Math.round(view.h)] }));
        }
        const quiet = now - heardHost;
        showWaiting(world.time === null ? '친구 화면을 불러오는 중…' : quiet > 1500 ? `${roster[0].name} 님을 기다리는 중…` : null);
        // 여는 사람이 방에서 나갔거나 오래 소식이 없으면 끝낸다
        if (!ended && (quiet > LOST_MS || (quiet > 4000 && !session.online(roster[0].id)))) { ended = now; session.request({ type: 'over', result: resultOf() }); }
        else if (ended && now - ended > 3000) ended = 0; // 못 갔으면 다시
      }
      const eye = world.me.index; events = hosting ? audible(world, events) : events;
      for (const e of events) { if (SAY[e.type]) { if (hosting) notice(e); } else if (isMine(e, eye)) sound.play(e.type === 'sfx' ? e.name : e.type); }
      renderer.take(events, eye);
      const boss = hosting ? world.enemies.find((e) => e.boss && !e.dead) : world.bosses[0];
      const final = world.zone?.stage >= PVP.stages.length - 2; // 땅이 아주 좁아지면 음악이 바뀐다
      sound.setHeat(Math.min(1, world.t / (pvp ? 200 : 420))); sound.playMusic(world.ended ? null : boss || final ? 'boss' : 'battle');
      const mine = pvp && hosting ? world.as(world.me, () => ({ xp: world.xp / world.xpNeed, level: world.level })) : { xp: hosting ? world.xp / world.xpNeed : world.xp, level: world.level };
      if (build) hud.draw({ ...mine, t: world.t, kills: pvp ? world.me.kills : world.kills, ko: pvp ? (hosting ? world.me.ko : world.ko) : undefined, zone: zoneText(), boss: boss && { kind: boss.kind, ratio: boss.ratio ?? boss.hp / boss.maxHp }, build });
      if (!world.ended) panels(); if (pvp) showWatching();
      if (ready) renderer.draw(world, dt);
    }
    requestAnimationFrame(frame);
    if (new URLSearchParams(location.search).has('local')) window.__survivor = { world, renderer, links, hosting, get build() { return build; } };

    return {
      onMessage,
      stop() {
        alive = false; controls.close(); lock?.release().catch(() => {});
        removeEventListener('keydown', onKey); removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onShow);
        sound.playMusic(null); sound.hush(false); stage.hidden = true; stage.innerHTML = '';
      },
    };
  }

  return {
    refresh: () => sync(),
    sync: () => session.refresh(),
    stop() { closed = true; clearTimeout(linkTimer); run?.stop(); run = null; links.close(); session.close(); root.innerHTML = ''; },
  };
}
