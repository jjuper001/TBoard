// 🦇 판타지 서바이벌 같이 하기 화면 (같이 하기 방 play/ 안에 들어가는 부품)
// mountSurvivor(root, { channel, me, creating, leader, onLeave, onFinish })
//   onFinish(result): 판이 끝나면 결과를 방 화면에 알림 (판정 담당 화면에서 한 번, 그 방의 오락실 글 아래 결과 목록 — play/js/results.js)
//   kit = 다른 무대로 그릴 때(판타지 서바이벌 3D, survivor3d/js/room.js): { title, game, tip, failed(오류), stage(box, { person, controls }) → { renderer, steer, aim, draw, stop } }. 없으면 이 게임 그대로
//   방식(함께 버티기 | 겨루기) 고르기 → 캐릭터 고르기·준비 → 싸움(화면 전체) → 결과 → 한 판 더
// - 준비·결과는 다른 게임처럼 방 동기화(session.js)로 맞춘다 (party.js)
// - 싸움은 판을 여는 사람(host) 기기에서만 돌고, 1초에 15번 각자 화면만큼 잘라 직접 연결(net.js)로 보낸다. 받은 사람은 replica.js로 이어 그린다
// - 자기 캐릭터는 각자 기기에서 바로 움직이고 자리만 알려 준다. 맞음·경험치·선택지는 host가 정한다
import { World, STEP, PICK_SECONDS, CHEST_SECONDS } from './game.js?v=a870e0e0';
import { Arena } from './pvp.js?v=a870e0e0';
import { Party, seatsMax, seatsMin, seating } from './party.js?v=a870e0e0';
import { HEROES, MAPS, PVP, BOTS, CHARGE_LEVELS, SKILL_COOLDOWN, CLASS_BONUS_TEXT, REVIVE } from './data.js?v=a870e0e0';
import { Replica } from './replica.js?v=a870e0e0';
import { encode, decode, isMine, audible } from './codec.js?v=a870e0e0';
import { openLinks } from './net.js?v=a870e0e0';
import { stateText, whyText, netPanel, takenHTML } from './net-view.js?v=a870e0e0';
import { Renderer } from './render.js?v=a870e0e0';
import { STAGE, clock, icon, slots, makeToast, heroGrid, openHero, tourText, SAY as SAYS, levelUpTray, chestTray, statList, teamList, rankList, sumKey, Hud, Controls } from './ui.js?v=a870e0e0';
import { makePanels, makeSoundButtons } from './panels.js?v=a870e0e0';
import { guideButton, openGuide, closeGuide } from './guide.js?v=a870e0e0';
import * as store from './storage.js?v=a870e0e0';
import * as sound from './sound.js?v=a870e0e0';
import { esc } from '../../common/util.js?v=a870e0e0';
import { createSession } from '../../common/session.js?v=a870e0e0';
import { createFinisher, survivorResult } from '../../play/js/results.js?v=a870e0e0';

const SEND = 1 / 15;         // 상태 보내기 간격 (보석은 세 번에 한 번)
const REPORT = 1 / 20;       // 내 자리 알리기 간격
const AWAY_MS = 6000;        // 이만큼 소식이 없으면 나간 것으로 (몬스터가 쫓지 않음, 다시 이어지면 돌아옴)
const LINK_MS = 15000;       // 준비 화면에서 친구와 이어지기를 기다리는 시간. 지나면 이어진 사람끼리 시작할 수 있다
const LOST_MS = 25000;       // 판을 여는 사람 소식이 이만큼 없으면 판을 끝냄

export function mountSurvivor(root, { channel, me, creating = false, leader = null, onLeave = () => {}, onFinish = null, kit = null }) {
  root.innerHTML = '<div class="sv coop"><div class="lobby-box"></div><div class="stage" hidden></div></div>';
  const lobby = root.querySelector('.lobby-box'); const stage = root.querySelector('.stage');
  const saved = store.load(); const sounds = makeSoundButtons();
  let run = null; let closed = false; let lobbyKey = ''; let askedHero = false;

  const session = createSession({
    channel, me, Game: Party, leader,
    create: () => (creating ? Party.create() : null),
    hooks: { onEvent: () => sync(), onState: () => sync(), onChange: () => sync() },
  });
  const report = createFinisher(onFinish, () => session.amHost());
  // 준비하는 동안은 판을 열 사람(정하지 않았으면 방의 판정 담당)에게, 싸우는 동안은 판을 연 사람에게 잇는다
  const center = () => { const g = session.game; return !g ? null : g.phase === 'run' ? g.host : g.lead && session.alive(g.lead) ? g.lead : session.hostId(); };
  const links = openLinks({ channel, me, hostId: center, onMessage: (id, m) => run?.onMessage(id, m), onLinks: () => sync(), onTaken: () => taken() });
  // 연결 상태 (펼쳐 보는 작은 칸): 여는 사람은 모두, 참가한 사람은 여는 사람과의 연결
  const others = () => { const g = session.game; const host = center(); return !g || !host ? [] : (host === me.id ? present().filter((id) => id !== me.id) : [host]).filter((id) => g.players[id]).map((id) => ({ id, name: g.players[id].name })); };
  const panel = netPanel(links, others, () => center() === me.id); lobby.after(panel.el);
  /** 같은 계정으로 다른 화면에 들어옴: 두 화면이 서로 답을 가로채지 않게 이 화면은 멈춘다 */
  function taken() { if (closed) return; stop(); root.innerHTML = `<div class="sv coop"><div class="lobby-box">${takenHTML}</div></div>`; root.querySelector('[data-a="here"]').addEventListener('click', () => location.reload()); }
  const present = () => (session.game?.order ?? []).filter((id) => session.alive(id));
  const amHost = () => center() === me.id;
  // 아직 안 이어진 친구 → 처음 본 시각 (연결에 2~3초 걸리는데 그 전에 혼자 출발하지 않게)
  const linkingSince = new Map();
  function stillLinking(ids) {
    const now = Date.now(); let wait = 0;
    for (const id of ids) {
      if (links.linked(id)) { linkingSince.delete(id); continue; }
      if (links.state(id) === 'fail') continue; // 안 되는 것이 확실하면 기다리지 않는다
      if (!linkingSince.has(id)) linkingSince.set(id, now);
      wait = Math.max(wait, LINK_MS - (now - linkingSince.get(id)));
    }
    clearTimeout(linkTimer);
    if (wait > 0) linkTimer = setTimeout(sync, wait + 50);
    return wait > 0;
  }
  let linkTimer = 0;
  // 판을 열 사람과 아무도 이어지지 않으면 다른 사람이 열어 본다 (한 사람에게 한 번씩만. 단추로 바꾸면 처음부터)
  const nextLead = (skip = []) => { const g = session.game; const list = present().slice(0, seatsMax(g.mode)); const i = list.indexOf(center()); return [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))].find((id) => !skip.includes(id)); };
  const helper = setInterval(() => {
    const g = session.game; if (closed || !g || g.phase !== 'pick') return; const host = center(); const list = present().slice(0, seatsMax(g.mode)).filter((id) => id !== host); if (!list.length) return;
    const stuck = host === me.id ? list.every((id) => links.state(id) === 'fail') : list[0] === me.id && links.state(host) === 'fail' && links.why(host) === 'silent';
    if (!stuck || !links.online) return; const id = nextLead(g.led); if (id) session.request({ type: 'lead', id, from: host, auto: true });
  }, 1500);

  // ───── 준비 화면 ─────
  function sync() {
    if (closed) return;
    const g = session.game;
    if (!g) { lobby.innerHTML = `<p class="lead">${session.status === 'offline' ? '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요' : '불러오는 중…'}</p>`; lobbyKey = ''; return; }
    if (!askedHero && g.players[me.id]) { askedHero = true; if (HEROES[saved.hero] && g.phase === 'pick') session.request({ type: 'hero', hero: saved.hero }); }
    if (g.phase === 'run' && !run && g.seats.includes(me.id)) { if (g.host === me.id && opened !== g.round) broken(g); else begin(g); }
    if (g.phase !== 'run' && run) finish();
    if (g.phase !== 'run') { clearInterval(breaking); breaking = 0; }
    if (g.phase === 'over') report(survivorResult(g, channel, kit?.game));
    const html = g.phase === 'over' ? overHTML(g) : g.phase === 'run' ? '<p class="lead">친구들이 싸우는 중이에요. 이번 판이 끝나면 같이 할 수 있어요</p>' : pickHTML(g);
    if (html !== lobbyKey) {
      lobbyKey = html; const mine = g.players[me.id]?.hero; const shown = lobby.querySelector('.hero.on')?.dataset.hero;
      const draw = () => { lobby.innerHTML = html; };
      if (shown && mine && shown !== mine) openHero(lobby, mine, draw); else draw();
    }
  }

  // 판을 연 사람이 도중에 새로고침: 세상이 사라져 이어 갈 수 없다. 친구 화면에 남은 기록으로 끝내고, 답이 없으면 빈 기록으로
  let opened = 0; let breaking = 0;
  function broken(g) {
    if (breaking) return; const at = Date.now();
    breaking = setInterval(() => {
      for (const id of g.seats) if (id !== me.id) links.sure(id, { type: 'broken' });
      if (Date.now() - at > 6000) session.request({ type: 'over', result: { why: 'lost', at: Date.now(), time: 0, level: 1, rows: g.roster().map(({ bot, ...r }) => ({ ...r, kills: 0, weapons: [] })) } });
    }, 700);
  }

  function pickHTML(g) {
    const pvp = g.mode === 'pvp'; const most = seatsMax(g.mode); const few = seatsMin(g.mode);
    const here = present(); const seats = here.slice(0, most); const mine = g.players[me.id]; const ready = g.ready.includes(me.id);
    const host = center(); const inSeat = seats.includes(me.id);
    const state = (id) => {
      const s = amHost() ? links.state(id) : id === me.id ? links.state(host) : 'direct';
      if (s === 'linking' || s === 'fail') return `<small class="${s === 'fail' ? 'bad' : ''}">${stateText[s]}</small>`;
      return `${g.ready.includes(id) ? '<small class="ok">✔ 준비</small>' : '<small>고르는 중</small>'}${s === 'relay' ? `<small>${stateText.relay}</small>` : ''}`;
    };
    const cells = seating(seats, g.bots, most); const crew = cells.filter((c) => c?.bot).length;
    const all = seats.every((id) => g.ready.includes(id)); const linkedSeats = seats.filter((id) => links.linked(id));
    let go = '';
    if (inSeat && amHost()) {
      const wait = seats.length - linkedSeats.length;
      const linking = stillLinking(seats);
      const enough = (linking ? seats : linkedSeats).length + crew >= few;
      const text = !enough ? `겨루기는 ${few}명부터 할 수 있어요. 빈자리를 눌러 봇을 넣어도 돼요` : !all ? '모두 준비하면 시작할 수 있어요' : linking ? '친구와 잇는 중…' : wait ? `이어진 ${linkedSeats.length}명만 시작하기` : `출발! (${seats.length}명${crew ? ` + 봇 ${crew}` : ''})`;
      go = `<button class="cta" data-a="go" ${all && !linking && enough ? '' : 'disabled'}>${text}</button>`;
    } else if (inSeat && ready) go = `<p class="lead">모두 준비하면 ${esc(g.players[host]?.name ?? '')} 님이 시작해요</p>`;
    return `<h2>${kit?.title ?? '🦇 판타지 서바이벌'}</h2>
      <div class="modes" role="group" aria-label="방식">${[['coop', '🤝 함께 버티기', `2~${seatsMax('coop')}명`], ['pvp', '⚔️ 겨루기', `${PVP.min}~${PVP.max}명`]].map(([m, name, n]) => `<button data-mode="${m}" aria-pressed="${g.mode === m}" ${mine ? '' : 'disabled'}><b>${name}</b><small>${n}</small></button>`).join('')}</div>
      <p class="lead">${pvp ? '암흑의 구름이 땅을 좁혀 와요. 마지막까지 살아남으세요' : '함께 15분을 버티고 밤의 군주를 쓰러뜨리세요'}</p>
      ${guideButton()}
      <ul class="party" aria-label="같이 하는 사람">${cells.map((c, i) => {
        if (c?.bot) return `<li class="bot b${c.bot.level}"><button data-cell="${i}" aria-label="봇 ${BOTS[c.bot.level].name}, 누르면 바뀌어요" ${mine ? '' : 'disabled'}>${icon(`${c.bot.hero}0`, 48)}<b>🤖 ${HEROES[c.bot.hero].name}</b><small>봇 ${BOTS[c.bot.level].name}</small></button></li>`;
        if (!c) return `<li class="empty"><button data-cell="${i}" ${mine ? '' : 'disabled'}><b>빈자리</b><small>눌러서 봇 넣기</small></button></li>`;
        const p = g.players[c.id]; return `<li style="--c:${p.color}">${icon(`${p.hero}0`, 48)}<b>${c.id === host ? '👑 ' : ''}${esc(p.name)}</b>${state(c.id)}</li>`;
      }).join('')}</ul>
      <p class="hint">빈자리를 누를 때마다 봇이 상 → 중 → 하 → 없음으로 바뀌어요. 자리가 꽉 찼을 때 사람이 들어오면 봇 하나가 비켜 줘요</p>
      ${!inSeat ? `<p class="lead">${most}명까지 같이 할 수 있어요. 자리가 나면 들어갈 수 있어요</p>` : `
      ${ready ? '' : heroGrid(mine.hero)}
      <button class="${ready ? 'ghost' : 'cta ready'}" data-a="ready">${ready ? '캐릭터 다시 고르기' : '준비 완료'}</button>${go}`}
      ${(amHost() ? seats.filter((id) => id !== me.id) : [host]).filter((id) => links.state(id) === 'fail').slice(0, 2).map((id) => `<p class="alert">${whyText(links.why(id), esc(g.players[id]?.name ?? '친구'), amHost())}</p>`).join('')}
      ${mine && seats.length > 1 ? `<button class="ghost small" data-a="lead">👑 판 여는 사람 바꾸기 (지금 ${esc(g.players[host]?.name ?? '')})</button>` : ''}
      <ul class="tips">${kit ? `<li>${kit.tip}</li>` : ''}<li><b>더블 클릭</b>하면 달리던 방향으로 그 캐릭터의 기술을 써요. 조이스틱 테두리의 초록 게이지가 다 차면 다시 쓸 수 있어요 (${SKILL_COOLDOWN}초). 레벨 ${CHARGE_LEVELS}마다 연달아 쓸 수 있는 횟수가 하나 늘어요</li>
      <li>나무와 상자를 부수면 체력·보석·자석이 나올 수 있어요. 벽 뒤에서는 날아오는 탄이 막혀요. 보스는 모두 부수며 지나가요</li>
      <li>어울리는 무기 둘을 최고 레벨까지 키우고 상자를 열면 하나로 합쳐져요(🔗)</li>
      <li>내 직업과 같은 계열의 무기는 더 세요 (${CLASS_BONUS_TEXT})</li></ul>
      ${pvp ? `<ul class="tips"><li>서로 멀리 떨어진 곳에서 시작해요. 몬스터를 잡아 각자 자라세요</li>
      <li>상대가 어디 있는지는 알려 주지 않아요. 화면 안에 들어와야 보이고, 내 무기는 상대도 맞혀요</li>
      <li>풀숲부터 성 내부·지하 던전까지 일곱 지역이 이어진 땅이에요. 지역 사이의 강과 수풀은 건널 수 있지만 조금 느려져요</li>
      <li>화살표와 숫자는 가장 가까운 암흑의 구름이에요. 구름 속에 있으면 체력이 계속 줄어요</li>
      <li>고르는 동안에도 움직일 수 있어요. 그동안에도 맞아요</li>
      <li>👑 표시된 사람의 기기에서 게임이 돌아요. 그 사람이 나가거나 새로고침하면 판이 끝나요</li></ul>` : `<ul class="tips"><li>경험치와 레벨은 함께 오르고, 무기는 각자 골라요. 고르는 ${PICK_SECONDS}초 동안은 맞지 않아요</li>
      <li>중간에 열리는 <b>특별 스테이지</b>를 함께 깨면 다음 지역으로 넘어가요(보스와 싸우는 중이면 잡은 뒤에). 하늘색 화살표가 목표를 가리켜요</li>
      <li>보스 기술은 바닥에 먼저 표시돼요. 검은 구름이 낀 검붉은 바닥은 맞으면 한 방에 쓰러져요. 더블 클릭 기술로 피하세요</li>
      <li>쓰러진 친구 옆에 ${REVIVE.base}초 서 있으면 일으킬 수 있어요. 여럿이 함께 서면 한 명마다 ${REVIVE.team * 100}%씩 빨라져요. 일으켜질 때마다 다음에는 ${REVIVE.more}초씩 더 걸리고, 쓰러지지 않고 ${REVIVE.rest}초를 버티면 하나씩 줄어요. 모두 쓰러지면 끝나요</li>
      <li>화면 밖 친구와 보스는 가장자리에 화살표로 보여요</li>
      <li>👑 표시된 사람의 기기에서 게임이 돌아요. 그 사람이 나가거나 새로고침하면 판이 끝나요</li></ul>`}`;
  }

  function overHTML(g) {
    const r = g.result;
    if (r.why === 'last') return `<h2>🏆 ${esc(r.rows[0].name)} 님이 살아남았어요!</h2><p class="lead">버틴 시간 <b>${clock(r.time)}</b></p>
      ${rankList(r.rows)}${sumKey(true)}<button class="cta" data-a="again">한 판 더</button>`;
    const title = { win: '아침이 밝았어요!', over: '모두 쓰러졌어요', lost: '판이 끊겼어요' }[r.why];
    return `<h2>${title}</h2><p class="lead">${r.why === 'lost' ? '판을 연 사람의 연결이 끊겨 끝났어요' : `버틴 시간 <b>${clock(r.time)}</b> · 레벨 <b>${r.level}</b>`}</p>
      ${teamList(r.rows)}${r.why === 'lost' && !r.time ? '' : sumKey()}<button class="cta" data-a="again">한 판 더</button>`;
  }

  lobby.addEventListener('click', (e) => {
    const b = e.target.closest('button'); const g = session.game; if (!b || !g) return;
    sound.unlock();
    if (b.dataset.a === 'guide') openGuide(lobby.parentElement);
    else if (b.dataset.mode) session.request({ type: 'mode', mode: b.dataset.mode });
    else if (b.dataset.cell !== undefined) session.request({ type: 'bot', cell: Number(b.dataset.cell) });
    else if (b.dataset.hero) { store.save({ hero: b.dataset.hero }); session.request({ type: 'hero', hero: b.dataset.hero }); }
    else if (b.dataset.a === 'ready') session.request({ type: 'ready', on: !g.ready.includes(me.id) });
    else if (b.dataset.a === 'lead') { const id = nextLead(); if (id) session.request({ type: 'lead', id }); }
    else if (b.dataset.a === 'again') session.request({ type: 'again' });
    else if (b.dataset.a === 'go' && amHost()) {
      const seats = present().slice(0, seatsMax(g.mode)).filter((id) => links.linked(id));
      opened = g.round; session.request({ type: 'go', seats: [me.id, ...seats.filter((id) => id !== me.id)], crew: seating(present(), g.bots, seatsMax(g.mode)).flatMap((c) => (c?.bot ? [c.bot] : [])) });
    }
  });

  // ───── 싸움 ─────
  function begin(g) {
    closeGuide();
    const roster = g.roster();
    run = startRun({ pvp: g.mode === 'pvp', map: g.map, roster, index: g.seats.indexOf(me.id), hosting: g.host === me.id });
  }
  function finish() { run.stop(); run = null; linkingSince.clear(); }

  function startRun({ pvp, map, roster, index, hosting }) {
    stage.hidden = false; stage.innerHTML = STAGE;
    const $ = (s) => stage.querySelector(s);
    const screen = $('.screen'); const hudEl = $('.hud'); hudEl.hidden = false; $('.touch').hidden = false;
    const toast = makeToast($('.toast')); const hud = new Hud(hudEl, '메뉴', '☰'); const theater = kit?.stage(stage, { person: () => world?.players[index], controls: () => controls }); const renderer = theater?.renderer ?? new Renderer($('.view'));
    let view = renderer.resize(innerWidth, innerHeight); let alive = true; let ready = false;
    const world = hosting ? new (pvp ? Arena : World)(roster, { view, map }) : new Replica(roster, index, pvp, map); world.countering = !!kit?.counter;
    let build = hosting ? world.players[0] : null;   // 내 무기·선택지
    let shown = ''; let menu = false;
    const controls = new Controls($('.touch'), { active: () => alive && (pvp || !shown) && !menu, onTouch: sound.unlock, onDouble: () => useSkill() });
    const panels = makePanels({ screen, toast, controls, renderer });
    // 직업 스킬: 참가한 사람은 바로 움직이고 여는 사람에게 알린다 (무적·쿨타임은 여는 사람이 본다)
    const stick = () => { const s = controls.read(); return theater ? theater.steer(s) : s; };
    function useSkill() {
      theater?.aim();
      if (hosting) { world.useSkill(); return; }
      const dir = world.useSkill(); if (dir) links.sure(roster[0].id, { type: 'skill', ...dir });
    }
    sound.setHeat(0); sound.hush(false);
    toast(pvp ? '모두 멀리 흩어졌어요. 마지막까지 살아남으세요!' : roster.length > 1 ? '친구와 멀어지지 마세요!' : '몬스터가 몰려옵니다!');
    if (!hosting && links.state(roster[0].id) === 'relay') setTimeout(() => { if (alive) toast('서버를 거쳐 이어졌어요. 조금 늦게 움직일 수 있어요'); }, 3500);
    let lock = null; const stayAwake = () => navigator.wakeLock?.request('screen').then((l) => { if (alive) lock = l; else l.release(); }).catch(() => {});
    stayAwake();
    renderer.load().then(() => { ready = true; }).catch((e) => toast(kit?.failed(e) ?? '그림을 불러오지 못했어요'));

    // ── 여는 사람: 받은 조작, 보낼 상태 ──
    const guests = hosting ? world.players.slice(1).filter((pl) => pl.bot === null).map((pl) => ({ pl, heard: performance.now(), silent: 0, told: '', events: [], token: 0, sent: 0, at: null })) : [];
    let sendIn = 0; let round = 0; let ended = 0;
    const buildOf = (pl) => ({
      phase: pl.phase, weapons: pl.weapons.map(({ id, level, evolved }) => ({ id, level, evolved })), passives: pl.passives, absorbed: pl.absorbed, choices: pl.choices, chest: pl.chest, chestBoss: pl.chestBoss, rerolls: pl.rerolls, stats: pl.stats,
      level: (pl.level ?? world.level) - pl.pendingLevels + 1, slow: pl.slow > 0, down: pl.down, rank: pl.rank, watch: pl.watch?.index, key: `${pl.phase}:${pl.pendingLevels}:${pl.rerolls}:${pl.level ?? world.level}:${pl.pendingChests.length}`,
    });
    function broadcast() {
      round++;
      for (const o of guests) {
        const { pl } = o;
        const token = links.token(pl.id);
        if (!links.linked(pl.id) || token !== o.token) { o.token = token; o.told = ''; if (!links.linked(pl.id)) { o.events = []; continue; } } // 다시 이어지면 처음부터 알려 준다
        const b = buildOf(pl); const text = JSON.stringify(b);
        if (text !== o.told && links.sure(pl.id, { type: 'build', b })) o.told = text;
        if (!links.ready(pl.id)) continue; // 서버를 거치면 1초에 몇 번만. 그동안 생긴 일은 모았다가 한 번에
        links.fast(pl.id, encode(world, pl, o.events, links.gap(pl.id) ? ++o.sent % 2 === 0 : round % 3 === 0)); o.events = [];
      }
    }
    const SAY = { ...SAYS, down: (e) => [`${roster[e.pl].name} 님이 쓰러졌어요!`, true], revive: (e) => [`${roster[e.pl].name} 님이 일어났어요!`] };
    if (pvp) Object.assign(SAY, {
      cloud: (e) => [e.last ? '마지막 땅까지 구름이 덮쳐요!' : '암흑의 구름이 몰려와요!', true],
      down: (e) => { const n = roster[e.pl].name; const b = roster[e.by]?.name; return [`${b ? `${b} 님이 ${n} 님을 쓰러뜨렸어요` : `${n} 님이 ${{ cloud: '구름에 삼켜졌어요', monster: '몬스터에게 쓰러졌어요', left: '연결이 끊겨 빠졌어요' }[e.how] ?? '쓰러졌어요'}`}. ${e.left}명 남음`, e.pl === index || e.by === index]; },
    });

    // ── 참가한 사람: 받은 상태 ──
    let heardHost = performance.now(); let reportIn = 0; let broke = false; let was = null; let stillAt = 0;
    /** 서버를 거치는 친구는 소식이 뜸하다: 다음 소식까지 가던 쪽으로 이어서 움직여 준다 (자리는 소식이 오면 그 자리로) */
    function carry(now) {
      for (const { pl, at } of guests) {
        if (!at?.moving || !links.gap(pl.id) || pl.act || pl.down || (!pvp && pl.phase !== 'play') || ![at.vx, at.vy].every((v) => Math.abs(v) < 400)) continue;
        const s = Math.min(0.45, (now - at.time) / 1000); world.place(pl, { ...at, x: at.x + at.vx * s, y: at.y + at.vy * s, walked: at.walked + Math.hypot(at.vx, at.vy) * s });
      }
    }
    function onMessage(id, m) {
      if (!alive) return;
      if (hosting) {
        const o = guests.find((x) => x.pl.id === id); if (!o) return;
        o.heard = performance.now(); o.silent = 0; if (o.pl.gone) { o.pl.gone = false; o.told = ''; }
        if (m.type === 'at' && Array.isArray(m.p)) { const [x, y, dx, dy, moving, walked, w, h, vx, vy] = m.p; if (pvp || o.pl.phase === 'play') { world.place(o.pl, { x, y, dx, dy, moving, walked, view: { w, h } }); o.at = { x, y, dx, dy, moving, walked, vx, vy, time: performance.now() }; } }
        else if (m.type === 'skill') world.useSkill(o.pl, { dx: m.dx, dy: m.dy }, !!m.counter);
        else if (m.key === buildOf(o.pl).key) world.as(o.pl, () => { if (m.type === 'pick') world.choose(m.i); else if (m.type === 'reroll') world.reroll(); else if (m.type === 'close') world.closeChest(); });
      } else if (id === roster[0].id) {
        heardHost = performance.now();
        if (m instanceof ArrayBuffer) world.push(decode(m));
        else if (m.type === 'build' && m.b) { build = m.b; world.move = build.stats.move * (build.slow ? PVP.slow : 1); world.busy = !pvp && build.phase !== 'play'; }
        else if (m.type === 'say') { notice(m.e); theater?.renderer.take([m.e], index); }
        else if (m.type === 'broken' && !broke) { broke = true; session.request({ type: 'over', result: resultOf() }); }
      }
    }
    function notice(e) { if (!SAY[e.type]) return; const [text, big] = SAY[e.type](e); toast(text, big); sound.play(e.type === 'down' ? 'hurt' : e.type === 'revive' ? 'heal' : e.type); }

    // ── 창 ──
    const lines = () => { const list = others().filter((o) => roster.some((r) => r.id === o.id)); return list.length ? `<br>연결: ${list.map((o) => `${esc(o.name)} ${stateText[links.state(o.id)]}`).join(' · ')}` : ''; };
    function showChoice() {
      if (!build) return;
      const b = hosting ? buildOf(build) : build;
      const want = b.phase === 'play' ? '' : b.key;
      if (pvp) {
        if (menu || want === shown) return; // 메뉴를 보는 동안에는 저절로 골라진다
        shown = want;
        if (b.phase === 'levelup') panels.openTray(levelUpTray(b, PVP.pick)); else if (b.phase === 'chest') panels.openTray(chestTray(b, PVP.chest)); else panels.closeTray();
        return;
      }
      if (want === shown) return;
      shown = want; menu = false;
      panels.choice(b, b.level, { pick: PICK_SECONDS, chest: CHEST_SECONDS });
    }
    function openMenu() {
      if ((shown && !pvp) || !build) return;
      menu = true; shown = '';
      panels.open(`<h2>메뉴</h2><p class="sub">같이 하는 중이라 게임은 멈추지 않아요${lines()}</p><div class="mine">${slots(build, 28, true)}</div>${statList(world.players[index].hp, build.stats)}
        <button class="cta" data-a="resume">이어서 하기</button>${guideButton()}<div class="row">${sounds.html()}<button class="ghost" data-a="leave">대기실로</button></div>`);
    }
    const tell = (type, more = {}) => {
      if (!panels.settled()) return;
      if (!hosting) { links.sure(roster[0].id, { type, key: shown, ...more }); return; }
      world.as(build, () => { if (type === 'pick') world.choose(more.i); else if (type === 'reroll') world.reroll(); else world.closeChest(); });
      showChoice();
    };
    const click = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      sound.unlock(); if (sounds.click(b)) return;
      if (b.dataset.a === 'guide') { openGuide(lobby.parentElement); return; }
      if (b.dataset.pick !== undefined) { tell('pick', { i: Number(b.dataset.pick) }); return; }
      switch (b.dataset.a) {
        case 'pause': openMenu(); break;
        case 'resume': menu = false; panels.close(); break;
        case 'leave': menu = false; panels.close(); onLeave(); break;
        case 'reroll': tell('reroll'); break;
        case 'close-chest': tell('close'); break;
        default:
      }
    };
    screen.addEventListener('click', click); hudEl.addEventListener('click', click);
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(Digit|Numpad)[1-4]$/.test(e.code) && build?.phase === 'levelup') tell('pick', { i: Number(e.code.slice(-1)) - 1 });
      else if ((e.code === 'Enter' || (e.code === 'Space' && !pvp)) && build?.phase === 'chest') { e.preventDefault(); tell('close'); }
      else if (e.code === 'Escape') { if (menu) { menu = false; panels.close(); } else openMenu(); }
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
    let region = null; const tune = { now: null, want: null, for: 0 }; // 겨루기에서 지금 서 있는 지역
    const zoneText = () => {
      const z = world.zone; if (!z) return pvp ? '' : tourText(world);
      const left = world.players.filter((p) => !p.down && !p.gone).length;
      return `👥 ${left}명 남음 · ${z.moving ? '구름이 오는 중' : z.left > 0 ? '구름이 멈춤' : '온통 구름'}${z.left > 0 ? ` ${clock(Math.ceil(z.left))}` : ''}`;
    };
    /** 지금 지역의 곡. 겨루기에서 경계를 들락거려도 곡이 자꾸 바뀌지 않게 새 지역에 4초 머물러야 바꾼다 */
    const tuneOf = (dt) => { if (!pvp) return world.map; const at = region; tune.now ??= at; if (at !== tune.want) Object.assign(tune, { want: at, for: 0 }); else if ((tune.for += dt) > 4) tune.now = at; return tune.now; };
    const person = (i) => { const { bot, ...r } = roster[i]; const { sum } = world.players[i]; return { ...r, sum: { dmg: Math.round(sum.dmg), xp: Math.round(sum.xp), downs: sum.downs, backs: sum.backs } }; };
    function resultOf() {
      if (pvp && hosting) return { why: 'last', at: Date.now(), time: Math.floor(world.t), level: Math.max(...world.players.map((p) => p.level)), rows: world.ranking().map((p) => ({ ...person(p.index), kills: p.kills, weapons: p.weapons.map(({ id, evolved }) => ({ id, evolved })), rank: p.rank, ko: p.ko })) };
      const rows = roster.map((_, i) => ({ ...person(i), kills: world.players[i].kills ?? 0, weapons: hosting ? world.players[i].weapons.map(({ id, evolved }) => ({ id, evolved })) : [] }));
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
        carry(now); rest = Math.min(rest + dt, STEP * 4);
        const quick = pvp && !world.alive.some((p) => p.bot === null) ? 6 : 1; // 사람이 모두 쓰러지고 봇만 남으면 빨리 감는다
        while (rest >= STEP && !world.ended) { for (let i = 0; i < quick && !world.ended; i++) world.update(stick()); rest -= STEP; }
        events = world.events; world.events = [];
        for (const e of events) if (SAY[e.type]) for (const o of guests) links.sure(o.pl.id, { type: 'say', e });
        for (const o of guests) { o.events.push(...events); if (o.events.length > 300) o.events.splice(0, o.events.length - 300); }
        sendIn -= dt; if (sendIn <= 0) { sendIn = Math.max(sendIn + SEND, 0); broadcast(); }
        if (world.ended && !ended) { ended = now; sound.play(pvp ? 'win' : world.ended); } // 마지막 장면을 잠깐 보여 주고 결과로
        if (ended && now - ended > 1500) { ended = Infinity; session.request({ type: 'over', result: resultOf() }); }
      } else {
        world.wait(links.gap(roster[0].id)); world.update(stick(), dt);
        events = world.events; world.events = [];
        reportIn -= dt;
        const m = world.players[index]; const v = was && !m.act && dt > 0 ? [(m.x - was[0]) / dt, (m.y - was[1]) / dt].map(Math.round) : [0, 0]; was = [m.x, m.y];
        // 서버를 거치면 가만히 있는 동안은 1초에 한 번만 (글 수 아끼기)
        const idle = !m.moving && !m.act && links.gap(roster[0].id) && now - stillAt < 1000;
        if (reportIn <= 0 && world.time !== null && world.me === m && !idle && links.ready(roster[0].id)) {
          reportIn = REPORT; stillAt = m.moving || m.act ? 0 : now;
          links.fast(roster[0].id, JSON.stringify({ type: 'at', p: [+m.x.toFixed(1), +m.y.toFixed(1), +m.dx.toFixed(2), +m.dy.toFixed(2), m.moving ? 1 : 0, Math.round(m.walked), Math.round(view.w), Math.round(view.h), ...v] }));
        }
        const quiet = now - heardHost;
        showWaiting(world.time === null ? '친구 화면을 불러오는 중…' : quiet > 1500 ? `${roster[0].name} 님을 기다리는 중…` : null);
        // 여는 사람이 방에서 나갔거나 오래 소식이 없으면 끝낸다
        if (!ended && (quiet > LOST_MS || (quiet > 4000 && !session.online(roster[0].id)))) { ended = now; session.request({ type: 'over', result: resultOf() }); }
        else if (ended && now - ended > 3000) ended = 0; // 못 갔으면 다시
      }
      const eye = world.me.index; events = hosting ? audible(world, events) : events;
      for (const e of events) { if (SAY[e.type]) { if (hosting) notice(e); } else if (isMine(e, eye)) sound.playEvent(e); }
      renderer.take(events, eye);
      const boss = hosting ? world.enemies.find((e) => e.boss && !e.dead) : world.bosses[0];
      const final = world.zone?.stage >= PVP.stages.length - 2; // 땅이 아주 좁아지면 음악이 바뀐다
      sound.setHeat(Math.min(1, world.t / (pvp ? 200 : 420))); sound.playMusic(world.ended ? null : boss || final ? 'boss' : tuneOf(dt));
      const mine = pvp && hosting ? world.as(world.me, () => ({ xp: world.xp / world.xpNeed, level: world.level })) : { xp: hosting ? world.xp / world.xpNeed : world.xp, level: world.level };
      controls.gauge(eye === index && !world.players[index].down ? world.players[index].cool : undefined, world.players[index].charges);
      if (pvp && ready && !world.ended) { const r = renderer.region(world); if (r !== region) { if (region) toast(`${MAPS[r].mark} ${MAPS[r].name}`); region = r; } }
      if (build) hud.draw({ ...mine, t: world.t, kills: pvp ? world.me.kills : world.kills, ko: pvp ? (hosting ? world.me.ko : world.ko) : undefined, zone: zoneText(), boss: boss && { kind: boss.kind, ratio: boss.ratio ?? boss.hp / boss.maxHp }, build });
      panels.tick(); if (!world.ended) showChoice(); if (pvp) showWatching();
      renderer.weapons = build?.weapons; if (ready) { if (theater) theater.draw(world, dt, dt); else renderer.draw(world, dt); }
    }
    requestAnimationFrame(frame);
    if (new URLSearchParams(location.search).has('local')) window.__survivor = { world, renderer, links, hosting, get build() { return build; } };

    return {
      onMessage,
      stop() {
        alive = false; controls.close(); theater?.stop(); lock?.release().catch(() => {});
        removeEventListener('keydown', onKey); removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onShow);
        sound.playMusic(null); sound.hush(false); stage.hidden = true; stage.innerHTML = '';
      },
    };
  }

  function stop() { closed = true; clearTimeout(linkTimer); clearInterval(breaking); clearInterval(helper); panel.stop(); run?.stop(); run = null; links.close(); session.close(); root.innerHTML = ''; }
  return {
    refresh: () => sync(),
    sync: () => { links.reset(); return session.refresh(); }, // 🔄 동기화 단추: 안 이어진 연결도 처음부터 다시
    stop,
  };
}
