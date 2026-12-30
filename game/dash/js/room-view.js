// 🏃 판타지 런 같이 달리기 화면 (같이 하기 방 play/ 안에 들어가는 부품)
// mountDash(root, { channel, me, creating, leader, onLeave, onFinish })
// - 준비·출발·결과는 다른 게임처럼 방 동기화(session.js)로 맞춘다 (race.js)
// - 달리기는 각자 자기 기기에서 돈다. 길은 시드가 같아 모두 같고, 서로 부딪히지 않는다
// - 친구의 자리는 기기끼리 직접 연결(survivor/js/net.js)로 1초에 10번. 연결이 안 돼도 게임과 결과는 그대로 되고, 친구 모습만 안 보인다
import { HEROES } from './data.js?v=b6a97c13';
import { Run } from './run.js?v=b6a97c13';
import { DashRace, MAX_RUNNERS, COUNT_SEC } from './race.js?v=b6a97c13';
import { makeStage, STAGE_HTML, fmt } from './play.js?v=b6a97c13';
import { poseOf } from './render.js?v=b6a97c13';
import { Ghost, Trail, POSES, SAMPLE_MS } from './ghost.js?v=b6a97c13';
import { heroGrid, heroInfo, face, paintFaces, soundButtons, soundClick, HOW } from './ui.js?v=b6a97c13';
import * as store from './storage.js?v=b6a97c13';
import * as sound from './sound.js?v=b6a97c13';
import { openLinks } from '../../survivor/js/net.js?v=b6a97c13';
import { netPanel, takenHTML } from '../../survivor/js/net-view.js?v=b6a97c13';
import { esc } from '../../common/util.js?v=b6a97c13';
import { createSession } from '../../common/session.js?v=b6a97c13';
import { createFinisher, dashResult } from '../../play/js/results.js?v=b6a97c13';

const DRAFT = { near: 30, far: 190, hold: 700 }; // 바람 타기: 친구 바로 뒤 이 거리(화면 단위)에 이만큼(밀리초) 붙어 있으면 조금 빨라진다
const GONE_MS = 10000;     // 방에서 이만큼 안 보이면 거기까지 달린 것으로
const STUCK_MS = 30000;    // 한 자리에 이만큼 서 있으면(다른 앱으로 감) 거기까지
const QUIET_MS = 240000;   // 연결이 안 돼 소식을 모르는 사람을 기다리는 시간
const AWAY_MS = 20000;     // 내가 다른 앱에 이만큼 다녀오면 내 달리기는 끝

export function mountDash(root, { channel, me, creating = false, leader = null, onLeave = () => {}, onFinish = null }) {
  root.innerHTML = '<div class="dash race"><div class="dash-lobby"></div><div class="stage" hidden></div></div>';
  const lobby = root.querySelector('.dash-lobby'); const box = root.querySelector('.stage'); let game = null; let closed = false; let shown = ''; let asked = false;

  const session = createSession({ channel, me, Game: DashRace, leader, create: () => (creating ? DashRace.create() : null), hooks: { onEvent: () => sync(), onState: () => sync(), onChange: () => sync() } });
  const report = createFinisher(onFinish, () => session.amHost());
  const links = openLinks({ channel, me, hostId: () => (session.game ? session.hostId() : null), onMessage, onLinks: () => {}, onTaken: () => taken(), maxRelay: MAX_RUNNERS - 1 });
  const present = () => (session.game?.order ?? []).filter((id) => session.alive(id));

  const others = () => { const g = session.game; const host = session.hostId(); return !g ? [] : (host === me.id ? present().filter((id) => id !== me.id) : [host]).filter((id) => g.players[id]).map((id) => ({ id, name: g.players[id].name })); };
  const panel = netPanel(links, others, () => session.hostId() === me.id); lobby.after(panel.el);
  /** 같은 계정으로 다른 화면에 들어옴: 이 화면은 멈춘다 */
  function taken() { if (closed) return; stop(); root.innerHTML = `<div class="dash race"><div class="dash-lobby">${takenHTML}</div></div>`; root.querySelector('[data-a="here"]').addEventListener('click', () => location.reload()); }

  // ───── 준비·결과 화면 ─────
  function sync() {
    if (closed) return; const g = session.game;
    if (!g) { shown = ''; lobby.innerHTML = `<p class="lead">${session.status === 'offline' ? '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요' : '불러오는 중…'}</p>`; return; }
    if (!asked && g.players[me.id]) { asked = true; const { hero } = store.load(); if (HEROES[hero] && g.phase === 'pick') session.request({ type: 'hero', hero }); }
    if (g.phase === 'run' && !game && g.seats.includes(me.id) && !g.done[me.id]) begin(g);
    if (game && (g.phase !== 'run' || game.round !== g.round)) { game.stop(); game = null; }
    if (g.phase === 'over') report(dashResult(g, channel));
    game?.sync();
    const html = g.phase === 'over' ? overHTML(g) : g.phase === 'run' ? '<h2>🏃 판타지 런</h2><p class="lead">친구들이 달리는 중이에요. 이번 판이 끝나면 같이 할 수 있어요</p>' : pickHTML(g);
    if (html !== shown) { shown = html; lobby.innerHTML = html; paintFaces(lobby); }
  }
  function pickHTML(g) {
    const here = present(); const mine = g.players[me.id]; const ready = g.ready.includes(me.id); const go = here.filter((id) => g.ready.includes(id)); const wait = here.length - go.length; const list = here.slice(0, 12);
    return `<h2>🏃 판타지 런</h2><p class="lead">모두 같은 길을 달려요. 가장 멀리 간 사람이 이겨요 (${MAX_RUNNERS}명까지)</p>
      <ul class="party" aria-label="같이 달리는 사람">${list.map((id) => `<li style="--c:${g.players[id].color}">${face(g.players[id].hero)}<b>${esc(g.players[id].name)}</b>${g.ready.includes(id) ? '<small class="ok">✔ 준비</small>' : '<small>고르는 중</small>'}</li>`).join('')}</ul>
      ${!mine ? '' : `${ready ? '' : `${heroGrid(mine.hero)}${heroInfo(mine.hero)}`}
      ${ready ? `<button class="cta" data-a="go">출발! (${Math.min(go.length, MAX_RUNNERS)}명)</button>${wait ? `<p class="lead" style="margin-top:8px">아직 고르는 사람이 ${wait}명 있어요. 지금 출발하면 다음 판부터 같이 달려요</p>` : ''}` : ''}
      <button class="${ready ? 'ghost' : 'cta ready'}" data-a="ready">${ready ? '캐릭터 다시 고르기' : '준비 완료'}</button>`}
      <ul class="tips">${HOW}<li>친구는 반투명한 잔상으로 보이고 서로 부딪히지 않아요. 화면 밖이면 가장자리에 거리가 나와요</li><li>친구 <b>바로 뒤에 붙으면 바람을 타고</b> 조금 빨라져요</li></ul>`;
  }
  const ranksHTML = (list) => `<ol class="ranks">${list.map((p) => `<li style="--c:${p.color}" class="${p.rank === 1 ? 'first' : ''}"><i>${['🥇', '🥈', '🥉'][p.rank - 1] ?? p.rank}</i>${face(p.hero)}<b>${esc(p.name)}${p.id === me.id ? ' (나)' : ''}</b><span>${fmt(p.distance)}m<small>${p.out ? '도중에 나감' : `${fmt(p.score)}점`}</small></span></li>`).join('')}</ol>`;
  function overHTML(g) { const list = g.ranking(); return `<h2>🏆 ${esc(list[0].name)} 님이 가장 멀리 갔어요!</h2>${ranksHTML(list)}${g.players[me.id] ? '<button class="cta" data-a="again">한 판 더</button>' : ''}`; }

  lobby.addEventListener('click', (e) => {
    const b = e.target.closest('button'); const g = session.game; if (!b || !g) return; sound.unlock();
    if (b.dataset.hero) { store.save({ hero: b.dataset.hero }); session.request({ type: 'hero', hero: b.dataset.hero }); }
    else if (b.dataset.a === 'ready') session.request({ type: 'ready', on: !g.ready.includes(me.id) });
    else if (b.dataset.a === 'again') session.request({ type: 'again' });
    else if (b.dataset.a === 'go') session.request({ type: 'go', seats: [me.id, ...present().filter((id) => id !== me.id && g.ready.includes(id))].slice(0, MAX_RUNNERS) });
  });

  // ───── 친구의 자리: 모두 → 방의 판정 담당 → 모두 ─────
  // 글 = [판 번호, 끝났나, 자취(ghost.js)]. 서버를 거치면 글 수는 그대로 두고 그동안의 자취를 한꺼번에 담는다
  const news = new Map(); // id → Ghost
  const trails = new Map(); // id → Trail (나, 그리고 판정 담당이면 모두에게 전할 친구들의 자취)
  let newsRound = 0;
  const trailOf = (id) => { let t = trails.get(id); if (!t) trails.set(id, t = new Trail()); return t; };
  function fresh(round) { if (newsRound !== round) { news.clear(); trails.clear(); newsRound = round; } }
  function hear(id, d) {
    const g = session.game; if (!g || g.phase !== 'run' || !Array.isArray(d) || d[0] !== g.round || !g.seats.includes(id) || id === me.id || !Array.isArray(d[2])) return;
    fresh(g.round); const ghost = news.get(id) ?? new Ghost(); const samples = d[2].slice(0, 24); if (ghost.push(samples, performance.now(), !!d[1]) || ghost.last) news.set(id, ghost); if (session.hostId() === me.id) for (const q of samples) if (ghost.list.includes(q)) trailOf(id).add(q);
  }
  function onMessage(from, m) {
    if (closed || !m || typeof m !== 'object') return;
    if (m.type === 'me') hear(from, m.d); else if (m.type === 'all' && from === session.hostId() && Array.isArray(m.list)) for (const it of m.list) if (Array.isArray(it) && typeof it[0] === 'string') hear(it[0], it[1]);
  }
  const sender = setInterval(() => {
    const g = session.game; if (closed || !g || g.phase !== 'run') return; fresh(g.round); const run = game?.stage.run; const host = session.hostId();
    if (run?.t > 0) trailOf(me.id).add([Math.round(run.t * 1000), Math.round(run.b.x), Math.round(run.b.y), POSES.indexOf(poseOf(run))]);
    const tell = (to, ids) => {
      if (!links.ready(to)) return; const list = ids.map((id) => [id, [g.round, (id === me.id ? run?.over : news.get(id)?.over) ? 1 : 0, trails.get(id)?.since(to) ?? []]]).filter(([, d]) => d[1] || d[2].length); if (!list.length) return;
      if (links.fast(to, JSON.stringify(host === me.id ? { type: 'all', list } : { type: 'me', d: list[0][1] }))) for (const id of ids) trails.get(id)?.mark(to);
    };
    if (host !== me.id) { if (run) tell(host, [me.id]); } else for (const to of present()) if (to !== me.id) tell(to, g.seats.filter((id) => id !== to && trails.has(id)));
  }, SAMPLE_MS);
  // 나갔거나 멈춘 사람은 거기까지: 남아 있는 첫 번째 사람이 알린다
  const missing = new Map(); let began = 0;
  const watcher = setInterval(() => {
    const g = session.game; if (closed || !g || g.phase !== 'run') { missing.clear(); began = 0; return; } const now = performance.now(); began ||= now; if (g.seats.find((id) => session.alive(id)) !== me.id) return;
    for (const id of g.seats) {
      if (id === me.id || g.done[id]) continue; const n = newsRound === g.round ? news.get(id) : null; if (session.alive(id)) missing.delete(id); else if (!missing.has(id)) missing.set(id, now);
      if (now - (missing.get(id) ?? now) > GONE_MS || (n && now - n.moved > STUCK_MS) || (!n && now - began > QUIET_MS)) session.request({ type: 'drop', id, distance: Math.max(0, Math.floor((n?.last?.[1] ?? 0) / 50)) });
    }
  }, 1000);

  // ───── 달리기 ─────
  function begin(g) {
    const round = g.round; const { hero } = g.players[me.id]; let menu = false; let hiddenAt = 0; let told = 0; let key = ''; let behind = 0; const ahead = new Map(); let calledAt = 0;
    box.hidden = false; box.innerHTML = `${STAGE_HTML}<ol class="rivals" aria-label="지금 순서"></ol><div class="screen"></div>`; const screen = box.querySelector('.screen'); const rivals = box.querySelector('.rivals');
    /** 화면에 그릴 친구들. 끝난 사람은 끝난 자리에 남는다 */
    const friends = () => {
      const now = session.game; if (!now || newsRound !== round) return []; const t = performance.now(); const list = []; let lead = stage.run.b.x; let first = null;
      for (const id of now.seats) { const n = news.get(id); if (id === me.id || !n || n.x === null) continue; const p = now.players[id]; const done = now.done[id]; const over = n.over || !!done; if (!over && n.x > lead) { lead = n.x; first = id; } list.push({ id, name: p.name, color: p.color, hero: p.hero, x: over && done ? Math.max(n.last[1], done.distance * 50) : n.x, y: n.y, was: n.was, pose: n.pose, over, out: !!done?.out, fade: over ? 0 : Math.max(0, Math.min(1, (n.quiet(t) - 1800) / 1500)) }); }
      for (const o of list) o.first = o.id === first; return list;
    };
    function glide(run, dt) {
      const t = performance.now(); let close = false;
      for (const [id, n] of news) {
        n.was = [n.y, n.was?.[0] ?? n.y]; n.step(t, dt); if (n.x === null || n.over || session.game.done[id] || n.quiet(t) > 1800) { ahead.delete(id); continue; }
        const gap = n.x - run.b.x; if (gap > DRAFT.near && gap < DRAFT.far) close = true;
        // 앞지르기: 두 걸음쯤 확실히 벌어졌을 때만, 자주 바뀌면 조용히
        const was = ahead.get(id); const is = gap > 60 ? 1 : gap < -60 ? -1 : was; if (was && is !== was && t - calledAt > 2500 && run.t > 3 && !run.raid) { calledAt = t; stage.banner(is < 0 ? `${session.game.players[id].name} 님을 앞질렀어요!` : `${session.game.players[id].name} 님이 앞서가요`); sound.play({ type: 'pass' }); } if (is) ahead.set(id, is);
      }
      behind = close ? behind + dt * 1000 : 0; run.draft = behind > DRAFT.hold;
    }
    const stage = makeStage(box, { others: friends, onOver: end, active: () => !menu, onStep: (run, dt) => { glide(run, dt); table(run); } });
    const rows = (run) => { const now = session.game; return now.seats.map((id) => { const p = now.players[id]; const done = now.done[id]; const n = newsRound === round ? news.get(id) : null; return { id, name: p.name, color: p.color, hero: p.hero, over: !!done || (id === me.id ? run.over : !!n?.over), distance: done?.distance ?? (id === me.id ? run.distance : n?.last ? Math.floor(n.reach(performance.now()) / 50) : null) }; }).sort((a, b) => (b.distance ?? -1) - (a.distance ?? -1)); };
    const line = (p) => `<li style="--c:${p.color}" class="${p.id === me.id ? 'me' : ''} ${p.over ? 'end' : ''}"><b>${esc(p.name)}</b><span>${p.distance === null ? '달리는 중' : `${p.over ? '🏁 ' : ''}${fmt(p.distance)}m`}</span></li>`;
    function table(run) { const html = `${rows(run).map(line).join('')}${run.draft ? '<li class="wind">💨 바람 타는 중</li>' : ''}`; if (html !== key) { key = html; rivals.innerHTML = html; } }
    function end(run) { stage.visible(false); rivals.innerHTML = ''; menu = false; sound.music(null); tell(run); wait(); }
    const tell = (run) => { told = performance.now(); store.finish({ score: Math.floor(run.score), distance: run.distance, candy: run.candy, hero }); session.request({ type: 'done', distance: run.distance, score: Math.floor(run.score) }); };
    let waitKey = '';
    function wait() { const { run } = stage; const html = `<h2>${fmt(run.distance)}m 달렸어요!</h2><p class="lead">친구들이 모두 끝나면 결과가 나와요</p><ol class="ranks">${rows(run).map((p) => `<li style="--c:${p.color}"><i>${p.over ? '🏁' : '🏃'}</i>${face(p.hero)}<b>${esc(p.name)}</b><span>${p.distance === null ? '달리는 중' : `${fmt(p.distance)}m`}</span></li>`).join('')}</ol><button class="ghost" data-a="leave">대기실로</button>`; if (html !== waitKey) { waitKey = html; screen.innerHTML = `<div class="box">${html}</div>`; paintFaces(screen); } }
    const slow = setInterval(() => { // 끝난 뒤: 친구들 거리를 갱신하고, 내 결과가 사라졌으면 다시 보낸다
      const { run } = stage; if (!run?.over || !session.game) return; for (const n of news.values()) n.step(performance.now(), 0.5); wait(); if (!session.game.done[me.id] && performance.now() - told > 2500) { told = performance.now(); session.request({ type: 'done', distance: run.distance, score: Math.floor(run.score) }); }
    }, 500);
    const openMenu = () => { if (stage.run.over) return; menu = true; screen.innerHTML = `<div class="box"><h2>메뉴</h2><p class="lead">달리기는 멈추지 않아요!</p><button class="cta" data-a="close">계속 달리기</button><header style="justify-content:center;margin-top:14px">${soundButtons()}</header><button class="ghost" data-a="leave">대기실로</button></div>`; };
    const closeMenu = () => { menu = false; screen.innerHTML = ''; };
    const click = (e) => { const b = e.target.closest('button'); if (!b) return; sound.unlock(); if (soundClick(b)) return; if (b.dataset.a === 'pause') openMenu(); else if (b.dataset.a === 'close') closeMenu(); else if (b.dataset.a === 'leave') { if (!stage.run.over) closeMenu(); onLeave(); } };
    const hide = () => { const { run } = stage; if (document.hidden) hiddenAt = performance.now(); else if (hiddenAt && performance.now() - hiddenAt > AWAY_MS && !run.over) { run.hp = 0; hiddenAt = 0; } };
    box.addEventListener('click', click); document.addEventListener('visibilitychange', hide);
    let lock = null; let alive = true; navigator.wakeLock?.request('screen').then((l) => { if (alive) lock = l; else l.release(); }).catch(() => {});
    stage.start(new Run(hero, { seed: g.seed }), COUNT_SEC);
    game = { round, stage, sync() { if (stage.run?.over) wait(); }, stop() { alive = false; clearInterval(slow); stage.stop(); lock?.release?.(); box.removeEventListener('click', click); document.removeEventListener('visibilitychange', hide); box.innerHTML = ''; box.hidden = true; } };
  }

  function stop() { closed = true; clearInterval(sender); clearInterval(watcher); panel.stop(); game?.stop(); game = null; links.close(); session.close(); }
  sync();
  if (new URLSearchParams(location.search).has('local')) window.__dashRace = { session, links, news, get game() { return game; } };
  return {
    sync: () => { links.reset(); return session.refresh(); },
    stop,
  };
}
