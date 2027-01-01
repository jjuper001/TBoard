// 새 비행기 슈팅 같이 하기 화면 (같이 하기 방 play/ 안에 들어가는 부품, 4명까지)
// mountStrike(root, { channel, me, creating, leader, onLeave, onFinish })
// - 준비·결과는 다른 게임처럼 방 동기화(session.js)로 맞춘다 (squad.js)
// - 판은 여는 사람(host) 기기에서 돌고 1초에 15번 상태를 보낸다(막히면 서버를 거쳐 몇 번). 받은 사람은 mirror.js로 이어 돌린다
// - 자기 비행기와 맞았는지는 각자 기기에서 바로 (mirror.js)
import { Stage } from './rules.js?v=a870e0e0';
import { Squad, MAX_SQUAD } from './squad.js?v=a870e0e0';
import { Mirror, encode, decode, snap, worth, vital, hearGuest } from './mirror.js?v=a870e0e0';
import { STAGES, JETS, CREW, INTRO, AGAIN, SPECIALS } from './data.js?v=a870e0e0';
import { makeView, landOf, isOpen, loadingHTML, jetPicker, jetIcon, soundClick, qualityClick, sounds, sound, store, KIT, TEST } from './play.js?v=a870e0e0';
import { CRAFT } from './skins.js?v=a870e0e0';
import { drive } from './bot.js?v=a870e0e0';
import { openLinks } from '../../survivor/js/net.js?v=a870e0e0';
import { stateText, whyText, netPanel, takenHTML } from '../../survivor/js/net-view.js?v=a870e0e0';
import { esc } from '../../common/util.js?v=a870e0e0';
import { createSession } from '../../common/session.js?v=a870e0e0';
import { createFinisher, strikeResult } from '../../play/js/results.js?v=a870e0e0';

const STEP = 1 / 60; const SEND = 1 / 15; const REPORT = 1 / 20;
const LINK_MS = 15000;  // 준비 화면에서 친구와 이어지기를 기다리는 시간
const AWAY_MS = 6000;   // 이만큼 소식이 없는 사람은 자리를 비운 것으로 (맞지도 않고 노리지도 않음, 돌아오면 이어서)
const GATHER_MS = 25000; // 판을 여는 사람이 친구들이 다 받기를 기다리는 시간
const LOST_MS = 25000;  // 판을 여는 사람 소식이 이만큼 없으면 판을 끝냄

export function mountStrike(root, { channel, me, creating = false, leader = null, onLeave = () => {}, onFinish = null, kit = KIT }) {
  store.use(kit.key);
  root.innerHTML = `<div class="strike-room"><div class="squad-lobby"></div><div class="strike ${kit.box ?? ''}" hidden></div></div>`; const lobby = root.querySelector('.squad-lobby'); const box = root.querySelector('.strike');
  let run = null; let closed = false; let liked = false; let shown = ''; let opened = 0; let breaking = 0; let linkTimer = 0; let view = null;
  const session = createSession({ channel, me, Game: Squad, leader, create: () => (creating ? Squad.create() : null), hooks: { onEvent: () => sync(), onState: () => sync(), onChange: () => sync() } });
  const report = createFinisher(onFinish, () => session.amHost());
  const present = () => (session.game?.order ?? []).filter((id) => session.alive(id));
  /** 준비하는 동안은 판을 열 사람, 싸우는 동안은 연 사람 */
  const center = () => { const g = session.game; return !g ? null : g.phase === 'run' ? g.host : g.lead && session.alive(g.lead) ? g.lead : session.hostId(); }; const amHost = () => center() === me.id;
  const links = openLinks({ channel, me, hostId: center, onMessage: (id, m) => run?.onMessage(id, m), onLinks: () => sync(), onTaken: () => taken(), maxRelay: MAX_SQUAD - 1 });
  const others = () => { const g = session.game; const host = center(); return !g || !host ? [] : (host === me.id ? present().filter((id) => id !== me.id) : [host]).filter((id) => g.players[id]).map((id) => ({ id, name: g.players[id].name })); };
  const panel = netPanel(links, others, amHost); lobby.after(panel.el);
  function taken() { if (closed) return; stop(); root.innerHTML = `<div class="strike-room"><div class="squad-lobby">${takenHTML}</div></div>`; root.querySelector('[data-a="here"]').addEventListener('click', () => location.reload()); }
  const since = new Map(); // 아직 안 이어진 친구 → 처음 본 시각
  function stillLinking(ids) { const now = Date.now(); let wait = 0; for (const id of ids) { if (links.linked(id)) { since.delete(id); continue; } if (links.state(id) === 'fail') continue; if (!since.has(id)) since.set(id, now); wait = Math.max(wait, LINK_MS - (now - since.get(id))); } clearTimeout(linkTimer); if (wait > 0) linkTimer = setTimeout(sync, wait + 50); return wait > 0; }
  const nextLead = (skip = []) => { const list = present().slice(0, MAX_SQUAD); const i = list.indexOf(center()); return [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))].find((id) => !skip.includes(id)); };
  // 판을 열 사람과 아무도 안 이어지면 다른 사람이 열어 본다 (한 사람에게 한 번씩)
  const helper = setInterval(() => { const g = session.game; if (closed || !g || g.phase !== 'pick') return; const host = center(); const list = present().slice(0, MAX_SQUAD).filter((id) => id !== host); if (!list.length) return; const stuck = host === me.id ? list.every((id) => links.state(id) === 'fail') : list[0] === me.id && links.state(host) === 'fail' && links.why(host) === 'silent'; if (!stuck || !links.online) return; const id = nextLead(g.led); if (id) session.request({ type: 'lead', id, from: host, auto: true }); }, 1500);

  // ───── 준비·결과 화면 ─────
  function sync() {
    if (closed) return; const g = session.game; if (!g) { shown = ''; lobby.innerHTML = `<p class="lead">${session.status === 'offline' ? '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요' : '불러오는 중…'}</p>`; return; }
    if (!liked && g.phase === 'pick' && g.players[me.id]) { liked = true; const { jet } = store.load(); if (jet && jet !== 'star' && !g.jets[me.id]) session.request({ type: 'jet', jet }); } // 혼자 할 때 고른 비행기로
    if (g.phase === 'run' && !run && g.seats.includes(me.id)) { if (g.host === me.id && opened !== g.round) broken(g); else begin(g); } if (g.phase !== 'run' && run) { run.stop(); run = null; since.clear(); } if (g.phase !== 'run') { clearInterval(breaking); breaking = 0; }
    if (g.phase === 'over') report(strikeResult(g, channel, kit.game)); const html = g.phase === 'over' ? overHTML(g) : g.phase === 'run' ? `<h2>${kit.icon} ${kit.name}</h2><p class="lead">친구들이 싸우는 중이에요. 이번 판이 끝나면 같이 할 수 있어요</p>` : pickHTML(g); if (html !== shown) { shown = html; lobby.innerHTML = html; }
  }
  /** 판을 연 사람이 도중에 새로고침: 판이 사라졌으니 끝낸다 */
  function broken(g) { if (breaking) return; const at = Date.now(); breaking = setInterval(() => { for (const id of g.seats) if (id !== me.id) links.sure(id, { type: 'broken' }); if (Date.now() - at > 5000) session.request({ type: 'over', result: { why: 'lost', at: Date.now(), stage: g.stage, time: 0, score: 0, rows: g.crew().map((p) => ({ ...p, points: 0, downs: 0 })) } }); }, 700); }
  function pickHTML(g) {
    const seats = present().slice(0, MAX_SQUAD); const mine = g.players[me.id]; const ready = g.ready.includes(me.id); const host = center(); const inSeat = seats.includes(me.id); const joined = seats.filter((id) => links.linked(id)); const plans = STAGES.filter(isOpen);
    const state = (id) => { const s = amHost() ? links.state(id) : id === me.id ? links.state(host) : 'direct'; if (s === 'linking' || s === 'fail') return `<small class="${s === 'fail' ? 'bad' : ''}">${stateText[s]}</small>`; return `${g.ready.includes(id) ? '<small class="ok">✔ 준비</small>' : '<small>준비 전</small>'}${s === 'relay' ? `<small>${stateText.relay}</small>` : ''}`; };
    let go = ''; if (inSeat && amHost()) { const all = seats.every((id) => g.ready.includes(id)); const linking = stillLinking(seats); const text = !all ? '모두 준비하면 출격할 수 있어요' : linking ? '친구와 잇는 중…' : joined.length < seats.length ? `이어진 ${joined.length}명만 출격하기` : `출격! (${seats.length}명)`; go = `<button class="cta" data-a="go" ${all && !linking ? '' : 'disabled'}>${text}</button>`; } else if (inSeat && ready) go = `<p class="lead">모두 준비하면 ${esc(g.players[host]?.name ?? '')} 님이 출격해요</p>`;
    return `<h2>${kit.icon} ${kit.name}</h2><p class="lead">${MAX_SQUAD}명까지 함께 날아 보스를 쓰러뜨려요</p>
      ${plans.length > 1 ? `<div class="plans" role="group" aria-label="판">${plans.map((p) => `<button data-stage="${p.id}" aria-pressed="${p.id === g.stage}" ${mine ? '' : 'disabled'}><b>${p.id}판</b>${p.name}</button>`).join('')}</div>` : `<p class="plan"><b>${plans[0].id}판</b> ${plans[0].name}</p>`}
      <ul class="party" aria-label="같이 하는 사람">${Array.from({ length: MAX_SQUAD }, (_, i) => { const id = seats[i]; if (!id) return '<li class="empty"><small>빈자리</small></li>'; const p = g.players[id]; return `<li style="--c:${p.color}">${jetIcon(CRAFT.indexOf(g.jetOf(id, i)))}<b>${id === host ? '👑 ' : ''}${esc(p.name)}</b>${state(id)}</li>`; }).join('')}</ul>
      ${inSeat ? `${jetPicker(g.jetOf(me.id, seats.indexOf(me.id)))}<p class="lead">${JETS[g.jetOf(me.id, seats.indexOf(me.id))].name} · ${JETS[g.jetOf(me.id, seats.indexOf(me.id))].note} · 💣 ${SPECIALS[JETS[g.jetOf(me.id, seats.indexOf(me.id))].special].name}</p>` : ''}
      ${!inSeat ? `<p class="lead">${MAX_SQUAD}명까지 같이 할 수 있어요. 자리가 나면 들어갈 수 있어요</p>` : `<button class="${ready ? 'ghost' : 'cta ready'}" data-a="ready">${ready ? '준비 취소' : '준비 완료'}</button>${go}`}
      ${(amHost() ? seats.filter((id) => id !== me.id) : [host]).filter((id) => links.state(id) === 'fail').slice(0, 2).map((id) => `<p class="alert">${whyText(links.why(id), esc(g.players[id]?.name ?? '친구'), amHost())}</p>`).join('')}
      ${mine && seats.length > 1 ? `<button class="ghost small" data-a="lead">👑 판 여는 사람 바꾸기 (지금 ${esc(g.players[host]?.name ?? '')})</button>` : ''}
      <ul class="tips"><li>화면을 누른 채 끌면 비행기가 그만큼 움직이고, 총은 저절로 나가요. 컴퓨터는 마우스·방향키, 스페이스 = 회피 기동, X = 필살기. 두 번 빠르게 눌러도 회피 기동, 앞으로 빠르게 쭉 밀면서 바로 떼도 필살기. 두 손가락을 함께 위·아래로 끌면 보는 자리가 바뀌어요(컴퓨터는 V)</li><li><b>P</b>·<b>B</b>·<b>E</b>는 누가 먹어도 모두 함께 받아요</li><li>목숨을 다 쓴 친구는 <b>낙하산</b>으로 떠 있어요. 가서 닿으면 돌아와요. 모두 떨어지면 끝나요</li><li>사람이 많을수록 적이 많이 나오고 보스가 튼튼해져요. 총의 세기는 그대로예요</li><li>비행기는 저마다 골라요. 같은 것을 여럿이 골라도 돼요</li><li>👑 표시된 사람의 기기에서 게임이 돌아요. 그 사람이 나가거나 새로고침하면 판이 끝나요</li></ul>`;
  }
  function overHTML(g) {
    const r = g.result; const rows = [...r.rows].sort((a, b) => b.points - a.points); const title = { win: `${r.stage}판을 깼어요!`, over: '모두 격추됐어요', lost: '판이 끊겼어요' }[r.why]; const time = `${Math.floor(r.time / 60)}:${String(r.time % 60).padStart(2, '0')}`;
    return `<h2>${r.why === 'win' ? '🏆 ' : ''}${title}</h2><p class="lead">${r.why === 'lost' ? '판을 연 사람의 연결이 끊겨 끝났어요' : `모두의 점수 <b>${r.score.toLocaleString()}</b> · ${time}`}</p><ol class="ranks">${rows.map((p) => `<li style="--c:${p.color}"><i aria-hidden="true">✈</i><b>${esc(p.name)}${p.id === me.id ? ' (나)' : ''}</b><span>${p.points.toLocaleString()}점<small>${p.downs ? `격추 ${p.downs}번` : '한 번도 안 떨어짐'}</small></span></li>`).join('')}</ol>${g.players[me.id] ? '<button class="cta" data-a="again">한 판 더</button>' : ''}`;
  }
  lobby.addEventListener('click', (e) => {
    const b = e.target.closest('button'); const g = session.game; if (!b || !g) return; sound.unlock(); const { a } = b.dataset; sound.play({ type: 'button' });
    if (b.dataset.jet) { store.save({ jet: b.dataset.jet }); session.request({ type: 'jet', jet: b.dataset.jet }); } else if (b.dataset.stage) session.request({ type: 'stage', stage: Number(b.dataset.stage) }); else if (a === 'ready') session.request({ type: 'ready', on: !g.ready.includes(me.id) }); else if (a === 'lead') { const id = nextLead(); if (id) session.request({ type: 'lead', id }); } else if (a === 'again') session.request({ type: 'again' });
    else if (a === 'go' && amHost()) { opened = g.round; session.request({ type: 'go', seats: [me.id, ...present().slice(0, MAX_SQUAD).filter((id) => id !== me.id && links.linked(id) && g.ready.includes(id))] }); }
  });

  // ───── 싸움 ─────
  function begin(g) {
    const crew = g.crew(); const index = g.seats.indexOf(me.id); const hosting = index === 0; const plan = STAGES.find((s) => s.id === g.stage); const more = { land: null, seed: g.seed, H: CREW.H, plan, crew: crew.length, jets: crew.map((c) => c.jet), index, intro: INTRO.time };
    let stage = null; let alive = true; let menu = false; let auto = false; let before = 0; let rest = 0; let sendIn = 0; let reportIn = 0; let ended = 0; let heard = performance.now(); let asked = false; let waiting = null; let lock = null;
    box.hidden = false; const early = []; run = { onMessage: (id, m) => { if (hosting || m?.type === 'broken') early.push([id, m]); }, stop: () => { alive = false; box.hidden = true; } };
    setTimeout(async () => { // 땅과 색을 만드는 동안 화면이 멈추므로 안내를 먼저 보여 준다
      if (!alive) return; try { view ??= (() => { const v = makeView(box, { kit, stage: () => stage, active: () => alive && !!stage && !menu && !stage.over && !stage.done && !stage.p.down, onMenu: () => (menu ? shut() : openMenu()), least: CREW.H, menu: '☰', menuName: '메뉴' }); v.open(); return v; })(); } catch (e) { console.error(e); box.innerHTML = '<div class="shade"><div class="panel"><p>이 기기에서는 화면을 준비하지 못했어요. 다른 브라우저로 열어 주세요</p><button data-a="leave">대기실로</button></div></div>'; box.querySelector('[data-a="leave"]').addEventListener('click', () => onLeave()); return; }
      // 저마다 모두 받아 놓고, 여는 사람은 친구들도 다 받을 때까지(GATHER_MS까지) 기다렸다가 함께 시작한다
      view.screen.innerHTML = loadingHTML(plan); const beat = setInterval(() => { if (hosting) for (const c of crew.slice(1)) links.sure(c.id, { type: 'loading' }); }, 1000); await view.prepare(plan, crew.map((c) => c.jet), (n, all) => { const bar = view.screen.querySelector('.load i'); if (bar) bar.style.transform = `scaleX(${n / all})`; });
      if (hosting && alive) { const until = performance.now() + GATHER_MS; const here = (c) => early.some(([id, m]) => id === c.id && m?.type === 'loaded'); while (alive && performance.now() < until && crew.slice(1).some((c) => links.linked(c.id) && !here(c))) { const p = view.screen.querySelector('.loading p:not(.best)'); if (p) p.textContent = '친구를 기다리는 중…'; await new Promise((r) => setTimeout(r, 100)); } } clearInterval(beat); if (!alive) return; view.screen.innerHTML = ''; let told = 0;
      more.land = landOf(plan); stage = hosting ? new Stage(more) : new Mirror(more); if (plan.id > 1) for (const p of stage.players) p.power = plan.id > 7 ? 4 : Math.min(3, plan.id); const { scene } = view; view.begin(plan, crew, true);
      const guests = hosting ? stage.players.slice(1).map((p) => ({ p, id: crew[p.i].id, heard: performance.now(), events: [] })) : []; for (const o of guests) o.p.remote = true;
      const { screen } = view; const listen = new AbortController(); const on = (t, type, f) => t.addEventListener(type, f, { signal: listen.signal });
      function openMenuNow() { menu = true; screen.innerHTML = `<div class="shade"><div class="panel"><h2>메뉴</h2><p>같이 하는 중이라 게임은 멈추지 않아요</p><button class="cta" data-a="resume">이어서 하기</button><div class="row">${sounds(kit)}<button data-a="leave">대기실로</button></div></div></div>`; }
      openMenu = openMenuNow; shut = () => { menu = false; screen.innerHTML = ''; }; on(box, 'click', (e) => { const a = e.target.closest('button')?.dataset.a; if (!a) return; sound.unlock(); if (a !== 'bomb' && a !== 'evade') sound.play({ type: 'button' }); if (soundClick(box, a) || qualityClick(box, a, kit, view.renderer)) return; if (a === 'revive') { menu = false; /* 메뉴를 연 채로 떨어졌다가 이어 하면 메뉴가 열린 것으로 남아 단추가 모두 안 먹던 것 */ view.again(null); if (hosting) stage.revive(); else links.sure(crew[0].id, { type: 'revive' }); } else if (a === 'give') { view.again(null); onLeave(); } else if (a === 'pause') openMenu(); else if (a === 'resume') shut(); else if (a === 'leave') { shut(); onLeave(); } });
      const stay = () => navigator.wakeLock?.request('screen').then((l) => { if (alive) lock = l; else l.release(); }).catch(() => {}); stay(); on(document, 'visibilitychange', () => { if (!document.hidden) stay(); });
      const resultOf = (why) => ({ why, at: Date.now(), stage: plan.id, time: Math.max(0, Math.floor(stage.t)), score: Math.max(0, Math.round(stage.score)), rows: crew.map((p, i) => ({ ...p, points: Math.max(0, Math.round(stage.players[i].points)), downs: stage.players[i].downs })) });
      const end = (why) => session.request({ type: 'over', result: resultOf(why) });
      function onMessage(id, m) {
        if (!alive || !m) return; if (hosting) { const o = guests.find((x) => x.id === id); if (!o) return; o.heard = performance.now(); try { if (typeof m.type === 'string') hearGuest(stage, o.p, m); } catch (e) { console.error(e); } }
        else if (id === crew[0].id) { heard = performance.now(); if (m instanceof ArrayBuffer) { const s = decode(m); if (s) try { stage.apply(s); } catch (e) { console.error(e); } } else if (m.type === 'ev') stage.happen(m.list); else if (m.type === 'broken' && !asked) { asked = true; end('lost'); } }
      }
      function wait(text) { if (text === waiting) return; waiting = text; box.querySelector('.waiting')?.remove(); if (text) { const d = document.createElement('div'); d.className = 'waiting'; d.textContent = text; box.append(d); } }
      const input = () => (auto ? drive(stage) : menu || stage.p.down ? (view.drop(), {}) : view.read());
      function frame(now) {
        if (!alive) return; requestAnimationFrame(frame); const dt = Math.min(0.1, (now - before) / 1000); before = now; const slow = stage.mode === 'win' && stage.left > 3.2 ? 0.35 : 1; let first = input();
        if (hosting) {
          for (const o of guests) { const gone = now - o.heard > AWAY_MS; if (o.p.away && !gone) { o.p.safe = Math.max(o.p.safe, 2); } o.p.away = gone; }
          rest = Math.min(rest + dt * slow, STEP * 6); while (rest >= STEP) { rest -= STEP; stage.step(STEP, first); first = { ...first, du: 0, dv: 0, bomb: false, evade: false }; } if (first.du || first.dv || first.bomb || first.evade) view.keep(first);
          const news = stage.events.filter(worth); const sure = news.filter(vital); for (const o of guests) { if (sure.length) links.sure(o.id, { type: 'ev', list: sure }); o.events.push(...news.filter((e) => !vital(e))); if (o.events.length > 80) o.events.splice(0, o.events.length - 80); }
          sendIn -= dt; if (sendIn <= 0) { sendIn = Math.max(sendIn + SEND, 0); const to = guests.filter((o) => links.ready(o.id)); if (to.length) { const body = snap(stage); for (const o of to) { links.fast(o.id, encode(stage, body, o.events)); o.events = []; } } }
          if (stage.over && !stage.done) { if (stage.count <= 0 && (!ended || now - ended > 1900)) { ended = now; end('over'); } } else if (stage.done && !ended) ended = now; if (stage.done && now - ended > 900) { ended = now; end('win'); }
        } else {
          rest = Math.min(rest + dt * slow, STEP * 6); while (rest >= STEP) { rest -= STEP; stage.step(STEP, first); first = { ...first, du: 0, dv: 0, bomb: false, evade: false }; } if (first.du || first.dv || first.bomb || first.evade) view.keep(first); const host = crew[0].id; if (stage.clock === null && now - told > 700) { told = now; links.sure(host, { type: 'loaded' }); }
          for (const o of stage.out.splice(0)) links.sure(host, o); reportIn += dt; if (reportIn >= (stage.p.down ? 1 : REPORT) && stage.clock !== null && links.ready(host)) { links.fast(host, JSON.stringify(stage.p.down ? { type: 'here' } : { type: 'at', p: stage.report(reportIn) })); reportIn = 0; }
          const quiet = now - heard; wait(stage.clock === null ? '친구 화면을 불러오는 중…' : quiet > 1500 && !stage.done && !stage.over ? `${crew[0].name} 님을 기다리는 중…` : null); if (quiet > LOST_MS || (quiet > 4000 && !session.online(host))) { if (!asked) { asked = true; end('lost'); setTimeout(() => { asked = false; }, 3000); } }
        }
        scene.s = stage; const ev = stage.events; stage.events = []; scene.take(ev); view.hear(ev); if (stage.mode === 'fly') sound.playMusic(plan.music, Math.min(1, 0.45 + stage.t / 60)); if (stage.over && !stage.done && stage.count > 0 && stage.count < AGAIN.from + 0.95) { if (menu) menu = false; view.again(Math.min(AGAIN.from, Math.floor(stage.count)), '대기실로'); } else if (!menu) view.again(null); view.board(dt); if (hosting || stage.clock !== null) scene.draw(stage, dt * slow); view.ink(dt);
      }
      run.onMessage = onMessage; heard = performance.now(); for (const m of early) onMessage(...m); before = performance.now(); requestAnimationFrame(frame);
      run.stop = () => { alive = false; listen.abort(); lock?.release?.().catch?.(() => {}); shut(); wait(null); view.hud.hidden = true; box.hidden = true; sound.playMusic(null); };
      if (TEST) window.__strikeRoom = { stage, links, session, crew, hosting, view, set auto(v) { auto = v; } };
    }, 40); if (!view) box.innerHTML = '<div class="menu"><p>하늘과 섬을 만드는 중…</p></div>';
  }
  let openMenu = () => {}; let shut = () => {};
  function stop() { closed = true; clearTimeout(linkTimer); clearInterval(breaking); clearInterval(helper); panel.stop(); run?.stop(); run = null; view?.close(); view = null; links.close(); session.close(); root.innerHTML = ''; }
  sync(); return { refresh: () => sync(), sync: () => { links.reset(); return session.refresh(); }, stop };
}
