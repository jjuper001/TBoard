// 🥒 피클 화면 (같이 하기 방 play/ 안에 들어가는 부품, 기획서 docs/design/pickle/plan.md 3장·3-2)
// mountPickle(root, { channel, me, creating, seats, opts, round, leader, onFinish })
//   creating: 내가 시작한 사람이면 true (seats = 방에 있는 사람, opts = { bots, bot, end }로 새 게임을 만듦)
//   onFinish(result): 게임이 끝나면 결과를 방 화면에 알림 (판정 담당 화면에서 한 번 — play/js/results.js)
// - 판정 담당 화면이 컴퓨터(🤖)·나간 사람(1분)의 차례를 대신 두고(생각하는 척 0.8~1.5초, 사람이 모두 탈락하면 0.3초),
//   사람 차례가 20초를 넘으면 가장 작은 카드를 내게 함 (timeout). 남은 시간은 각자 화면에서 그 차례를 처음 본 때부터
// - 판이 끝나면 그 판 카드를 1.2초 보여 주고, 라운드가 끝나면 3초 동안 "○○ 🥒 +5" 창
// - 🙈 가리기: 내 카드를 모두 뒷면으로, 누르고 있는 동안만 앞면. 위로 밀거나 두 번 누르면 냄 (localStorage tgame-pickle-hide)
// - 📳 내 차례 알림: 진동(짧게 두 번), 진동이 안 되는 기기(아이폰)는 "띵" 소리, 탭 제목 앞 🔔 (localStorage tgame-pickle-buzz, 처음 켜짐)
import { PickleGame, TURN_MS, HAND, picklesOf, topOf, trickWinner, BOT_LEVELS, ENDS, legalCards } from './pickle.js?v=7213fb1d';
import { chooseCard, botContext } from './bot.js?v=7213fb1d';
import { openPickleGuide, autoGuide } from './guide.js?v=7213fb1d';
import { esc } from '../../common/util.js?v=7213fb1d';
import { createSession } from '../../common/session.js?v=7213fb1d';
import { memberMark } from '../../common/identity.js?v=7213fb1d';
import { syncPlayerChips } from '../../common/rank-list.js?v=7213fb1d';
import { createFinisher, pickleResult } from '../../play/js/results.js?v=7213fb1d';

const HIDE_KEY = 'tgame-pickle-hide';
const BUZZ_KEY = 'tgame-pickle-buzz';
const TRICK_SHOW_MS = 1200;  // 판이 끝나면 그 판 카드를 보여 주는 시간
const DEAL_SHOW_MS = 3000;   // 라운드 끝 창
const getFlag = (k, def) => { try { const v = localStorage.getItem(k); return v === null ? def : v === '1'; } catch { return def; } };
const setFlag = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch {} };
const pk = (n) => '🥒'.repeat(Math.min(n, 5));

/** 카드 한 장 (크림색, 큰 숫자, 아래 피클 수) */
export function cardHTML(card, cls = '', attrs = '') {
  const n = picklesOf(card);
  return `<span class="pk-card ${cls}" ${attrs}><b>${card}</b><small aria-label="피클 ${n}개">${n ? pk(n) : '·'}</small></span>`;
}

export function mountPickle(root, { channel, me, creating = false, seats = [], opts = {}, round = 0, leader = null, onFinish = null }) {
  root.innerHTML = `
    <div class="play pk">
      <p class="status" id="status" role="status"></p>
      <div class="pk-tools">
        <button type="button" data-t="guide">📖 설명</button>
        <button type="button" data-t="buzz" aria-pressed="true">📳 알림</button>
      </div>
      <ul class="players" id="players" aria-label="참가자"></ul>
      <section class="pk-table" id="table" aria-label="이번 판"></section>
      <p class="pk-hint" id="hint"></p>
      <div class="pk-timer" id="timer" hidden><i></i></div>
      <div class="pk-hand-bar">
        <button type="button" class="pk-switch" data-t="hide" aria-pressed="false" aria-label="내 카드 가리기"><span class="pk-switch-label">🙈 가리기</span><span class="pk-switch-track" aria-hidden="true"><span class="pk-switch-knob"></span></span></button>
      </div>
      <div class="pk-hand" id="hand" aria-label="내 카드"></div>
      <section class="pk-over" id="over" hidden></section>
      <div class="pk-flash" id="flash" hidden></div>
    </div>`;
  const $ = (sel) => root.querySelector(sel);
  let hide = getFlag(HIDE_KEY, false);
  let buzz = getFlag(BUZZ_KEY, true);
  let selected = null;         // 고른 카드 (한 번 누르면 고름, 다시 누르면 냄)
  let pending = null;          // 보내고 이벤트를 기다리는 카드 { key, at }
  let trickUntil = 0;          // 끝난 판 카드를 보여 주는 동안
  let dealUntil = 0;           // 라운드 끝 창을 보여 주는 동안
  let lastTurnKey = '';
  const seen = new Map();      // 차례 열쇠 → 내 화면에서 처음 본 시각
  const botPlan = new Map();   // 차례 열쇠 → 판정 담당 화면이 대신 낼 시각
  const asked = new Set();     // 시간 넘김을 보낸 차례
  const baseTitle = document.title;

  const session = createSession({
    channel,
    me,
    Game: PickleGame,
    leader,
    create: () => (creating ? PickleGame.create({ seats, bots: opts.bots ?? 0, bot: opts.bot, end: opts.end, round }) : null),
    hooks: {
      onEvent: (ev) => {
        const g = session.game;
        if (ev.type === 'play') {
          pending = null;
          selected = null;
          // 판이 끝났으면 그 판 카드를 잠깐, 라운드가 끝났으면 피클 창
          if (g.lastTrick && g.table.length === 0 && ev.who === g.lastTrick.table.at(-1)?.id && g.lastTrick.table.length) trickUntil = Date.now() + TRICK_SHOW_MS;
          if (ev.deal || g.over) { dealUntil = Date.now() + DEAL_SHOW_MS; flashDeal(); }
        } else if (ev.type === 'again') {
          trickUntil = 0; dealUntil = 0; selected = null; pending = null;
          $('#flash').hidden = true;
        }
        render();
        finish(pickleResult(g, channel));
      },
      onState: () => { render(); finish(pickleResult(session.game, channel)); },
      onNack: () => { pending = null; render(); },
      onChange: () => render(),
    },
  });
  const finish = createFinisher(onFinish, () => session.amHost());

  const g0 = () => session.game;
  const nameOf = (id) => g0()?.players[id]?.name ?? '?';
  const colorOf = (id) => g0()?.players[id]?.color ?? '#888';
  const turnKey = (g) => `${g.game}:${g.deal}:${g.trick}:${g.table.length}:${g.turn}`;
  const seenAt = (key) => { if (!seen.has(key)) seen.set(key, Math.max(Date.now(), trickUntil, dealUntil)); return seen.get(key); };
  // 나간 사람(1분 넘게 접속자 목록에 없음)은 컴퓨터(보통)가 대신 둠 (사용자 결정 피7)
  const isAway = (id) => !g0()?.isBot(id) && !session.shown(id);

  // ── 그리기 ──
  function render() {
    const g = g0();
    renderStatus(g);
    if (!g) { $('#players').innerHTML = ''; $('#table').innerHTML = ''; $('#hand').innerHTML = ''; return; }
    renderPlayers(g);
    renderTable(g);
    renderHand(g);
    renderOver(g);
    root.querySelector('[data-t="hide"]').setAttribute('aria-pressed', String(hide));
    const b = root.querySelector('[data-t="buzz"]');
    b.setAttribute('aria-pressed', String(buzz));
    b.textContent = buzz ? '📳 알림 켜짐' : '📳 알림 꺼짐';
    notifyTurn(g);
  }

  function renderStatus(g) {
    const el = $('#status');
    el.classList.toggle('bad', session.status === 'offline');
    if (session.status === 'offline') el.textContent = '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요.';
    else if (session.status === 'connecting') el.textContent = '연결하는 중…';
    else if (!g) el.textContent = session.lost ? '게임을 찾을 수 없어요. 대기실로 돌아가 다시 시작해 주세요.' : '게임 정보를 받는 중…';
    else {
      const lv = BOT_LEVELS.find((l) => l.key === g.bot)?.name;
      const bots = g.seats.filter((id) => g.isBot(id)).length;
      el.textContent = `🥒 피클 다섯개 · ${g.seats.length}명${bots ? ` (🤖 ${bots} · ${lv})` : ''} · ${ENDS.find((e) => e.key === g.end)?.name}`
        + (g.isSeat(me.id) ? '' : ' · 구경 중 (다음 게임부터 같이 해요)');
    }
  }

  function renderPlayers(g) {
    const ul = $('#players');
    const list = g.seats.map((id) => ({ id, ...g.players[id] }));
    syncPlayerChips(ul, list, {
      me,
      online: (id) => g.isBot(id) || session.online(id),
      value: (p) => `🥒 ${g.pickles[p.id] ?? 0}`,
      nameHTML: (p) => esc(p.name) + memberMark(p),
    });
    for (const li of ul.children) {
      const id = li.dataset.id;
      li.classList.toggle('pk-turn', g.phase === 'play' && g.turn === id);
      li.classList.toggle('pk-out', g.out[id] !== undefined);
    }
  }

  function renderTable(g) {
    const now = Date.now();
    const showLast = now < trickUntil && g.lastTrick;
    const table = showLast ? g.lastTrick.table : g.table;
    const trick = showLast ? g.lastTrick.trick : g.trick;
    const win = showLast ? g.lastTrick.winner : null;
    const top = topOf(table);
    const lastTrick = trick === HAND && g.phase === 'play';
    // 아직 안 낸 사람 자리: 낼 순서대로 (지금 차례부터 자리 순서로 돌아감, 사용자 요청 2026-12-12 "앞으로 낼 순서대로")
    const waiting = [];
    if (!showLast && !g.over && g.turn) {
      const left = g.alive().filter((id) => !table.some((t) => t.id === id));
      for (let id = g.turn; id && left.includes(id) && !waiting.includes(id); id = g.nextOf(id)) waiting.push(id);
      for (const id of left) if (!waiting.includes(id)) waiting.push(id); // 혹시 빠진 사람
    }
    const ord = (k) => `<i class="pk-ord" aria-label="${k + 1}번째">${k + 1}</i>`;
    const lead = table.length ? trickWinner(table) : null;
    let msg = '';
    if (g.over) msg = '🏁 게임 끝';
    else if (showLast) msg = `${esc(nameOf(win))} 님이 이 판을 가져가요`;
    else if (lastTrick && lead) {
      const doubled = table.some((t) => t.card === 1);
      const gain = picklesOf(top) * (doubled ? 2 : 1);
      msg = `지금 가장 큰 카드: ${esc(nameOf(lead))} ${top} → 이대로면 ${esc(nameOf(lead))} 님이 🥒×${gain}${doubled ? ' (1이 나와서 두 배)' : ''}`;
    }
    const el = $('#table');
    el.classList.toggle('pk-last', lastTrick && !showLast);
    el.innerHTML = `
      <header><b>${lastTrick && !showLast ? '🔥 마지막 판' : '판'} ${trick} / ${HAND}</b><span>라운드 ${g.deal}</span></header>
      <div class="pk-played">
        ${table.map((t, k) => `<figure class="${t.card === top && (showLast ? t.id === win : t.id === lead) ? 'top' : ''}">
          ${ord(k)}${cardHTML(t.card)}<figcaption style="--c:${colorOf(t.id)}">${esc(nameOf(t.id))}</figcaption></figure>`).join('')}
        ${waiting.map((id, k) => `<figure class="wait${id === g.turn ? ' now' : ''}">${ord(table.length + k)}<span class="pk-card back"></span><figcaption style="--c:${colorOf(id)}">${esc(nameOf(id))}</figcaption></figure>`).join('')}
      </div>
      ${msg ? `<p class="pk-msg">${msg}</p>` : ''}`;
  }

  function renderHand(g) {
    const hand = g.handOf(me.id);
    const el = $('#hand');
    const mine = g.phase === 'play' && g.turn === me.id && Date.now() >= trickUntil && !pending;
    const legal = mine ? legalCards(hand, g.table) : [];
    if (selected !== null && !legal.includes(selected)) selected = null;
    el.classList.toggle('hidden-cards', hide);
    el.classList.toggle('mine', mine);
    el.innerHTML = hand.map((c, k) => cardHTML(c, `${legal.includes(c) && !hide ? 'up' : ''}${!mine || legal.includes(c) ? '' : ' no'}${selected === c && k === hand.indexOf(c) ? ' sel' : ''}`,
      `role="button" tabindex="0" data-card="${c}" aria-label="${c} 카드 (피클 ${picklesOf(c)}개)${legal.includes(c) ? ', 낼 수 있음' : ''}"`)).join('');
    const hint = $('#hint');
    if (!g.isSeat(me.id)) hint.textContent = '구경 중이에요. 이 게임이 끝나면 "한 판 더"로 같이 해요';
    else if (g.out[me.id] !== undefined && g.phase === 'play') hint.textContent = `탈락했어요 (🥒 ${g.pickles[me.id]}). 남은 사람의 게임을 구경해요`;
    else if (g.over) hint.textContent = '';
    else if (!mine) hint.textContent = g.turn ? `${nameOf(g.turn)} 님 차례예요` : '';
    else if (hide) hint.textContent = '🙈 카드를 누르고 있으면 보여요. 위로 밀거나 두 번 누르면 내요';
    else if (!g.table.length) hint.textContent = '내 차례! 아무 카드나 낼 수 있어요 (한 번 눌러 고르고, 다시 누르면 내요)';
    else if (legal.length === 1 && legal[0] < topOf(g.table)) hint.textContent = `${topOf(g.table)} 이상이 없어요 → 가장 작은 카드를 내요`;
    else hint.textContent = `${topOf(g.table)} 이상을 내거나, 가장 작은 카드를 내요`;
  }

  function renderOver(g) {
    const el = $('#over');
    el.hidden = !g.over;
    if (!g.over) { el.innerHTML = ''; return; }
    const rows = g.ranking();
    const medal = ['🥇', '🥈', '🥉'];
    el.innerHTML = `
      <h2>🏆 ${esc(rows[0]?.name ?? '')} 우승!</h2>
      <ol class="pk-rank">${rows.map((r, k) => `<li style="--c:${colorOf(r.id)}"><span>${medal[k] ?? `${k + 1}`}</span><b>${esc(r.name)}</b><span>🥒 ${r.pickles}${r.out !== null ? ' · 탈락' : ''}</span></li>`).join('')}</ol>
      ${g.players[me.id] ? '<button class="primary-btn" data-t="again">한 판 더</button>' : ''}
      <p class="wait-note">대기실로 가려면 맨 위 ‹ 를 눌러요</p>`;
  }

  // 라운드 끝 창: "철수 🥒 +5" + 점수표
  function flashDeal() {
    const g = g0();
    const d = g?.lastDeal;
    const el = $('#flash');
    if (!d) return;
    el.hidden = false;
    el.innerHTML = `<div class="pk-flash-card">
      ${cardHTML(d.card, 'big')}
      <p><b style="color:${colorOf(d.winner)}">${esc(nameOf(d.winner))}</b> 🥒 +${d.gain}${d.doubled ? ' <small>(1이 나와서 두 배)</small>' : ''}</p>
      ${d.out ? `<p class="pk-outmsg">${esc(nameOf(d.winner))} 님 탈락 (🥒 ${g.pickles[d.winner]})</p>` : ''}
      <ul>${g.seats.map((id) => `<li class="${g.out[id] !== undefined ? 'out' : ''}"><span style="--c:${colorOf(id)}">${esc(nameOf(id))}</span><b>🥒 ${g.pickles[id] ?? 0}</b></li>`).join('')}</ul>
    </div>`;
    // 피클이 그 사람 이름표로 날아감
    const chip = [...$('#players').children].find((li) => li.dataset.id === d.winner);
    if (chip && d.gain) {
      const a = el.querySelector('.pk-card').getBoundingClientRect(), b = chip.getBoundingClientRect();
      const fly = document.createElement('span');
      fly.className = 'pk-fly';
      fly.textContent = '🥒';
      fly.style.left = `${a.left + a.width / 2}px`;
      fly.style.top = `${a.top + a.height / 2}px`;
      fly.style.setProperty('--dx', `${b.left + b.width / 2 - (a.left + a.width / 2)}px`);
      fly.style.setProperty('--dy', `${b.top + b.height / 2 - (a.top + a.height / 2)}px`);
      document.body.appendChild(fly);
      setTimeout(() => fly.remove(), 1000);
    }
    clearTimeout(flashDeal.t);
    flashDeal.t = setTimeout(() => { el.hidden = true; render(); }, DEAL_SHOW_MS);
  }

  // ── 내 차례 알림 (📳) ──
  function notifyTurn(g) {
    const mine = g.phase === 'play' && g.turn === me.id;
    const key = mine ? turnKey(g) : '';
    if (key && key !== lastTurnKey && buzz) {
      try {
        if (navigator.vibrate && navigator.vibrate([80, 60, 80])) { /* 진동 됨 (안드로이드) */ } else beep();
      } catch { beep(); }
    }
    lastTurnKey = key;
    document.title = mine ? `🔔 ${baseTitle}` : baseTitle;
  }
  let audio = null;
  function beep() {
    // 아이폰은 웹 진동이 안 돼서 짧은 "띵" 소리 (사용자 결정 피5)
    try {
      audio ??= new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(), v = audio.createGain();
      o.frequency.value = 880;
      v.gain.setValueAtTime(0.15, audio.currentTime);
      v.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.25);
      o.connect(v).connect(audio.destination);
      o.start();
      o.stop(audio.currentTime + 0.25);
    } catch {}
  }

  // ── 카드 내기 ──
  function play(card) {
    const g = g0();
    if (!g || g.turn !== me.id || pending || Date.now() < trickUntil) return;
    if (!legalCards(g.handOf(me.id), g.table).includes(card)) return;
    pending = { key: turnKey(g), at: Date.now() };
    selected = null;
    session.request({ type: 'play', card });
    render();
  }
  const handEl = $('#hand');
  let press = null; // 🙈 가린 동안: 누르고 있는 카드 { card, y, at }
  let lastTap = { card: null, at: 0 };
  handEl.addEventListener('pointerdown', (e) => {
    const c = Number(e.target.closest('[data-card]')?.dataset.card);
    if (!hide) return;
    handEl.classList.add('peek'); // 누르고 있는 동안만 앞면
    press = c ? { card: c, y: e.clientY } : null;
  });
  handEl.addEventListener('pointermove', (e) => {
    if (hide && press && press.y - e.clientY > 40) { const c = press.card; press = null; handEl.classList.remove('peek'); play(c); } // 위로 밀면 냄
  });
  const endPeek = () => { handEl.classList.remove('peek'); press = null; };
  addEventListener('pointerup', endPeek);
  addEventListener('pointercancel', endPeek);
  handEl.addEventListener('click', (e) => {
    const c = Number(e.target.closest('[data-card]')?.dataset.card);
    if (!c) return;
    if (hide) {
      // 두 번 누르면 냄
      if (lastTap.card === c && Date.now() - lastTap.at < 400) { lastTap = { card: null, at: 0 }; play(c); } else lastTap = { card: c, at: Date.now() };
      return;
    }
    if (selected === c) play(c);
    else { selected = c; render(); }
  });
  handEl.addEventListener('keydown', (e) => {
    const c = Number(e.target.closest('[data-card]')?.dataset.card);
    if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); play(c); }
  });

  for (const bar of root.querySelectorAll('.pk-tools, .pk-hand-bar')) bar.addEventListener('click', (e) => {
    const t = e.target.closest('[data-t]')?.dataset.t;
    if (t === 'guide') openPickleGuide();
    else if (t === 'hide') { hide = !hide; setFlag(HIDE_KEY, hide); render(); }
    else if (t === 'buzz') { buzz = !buzz; setFlag(BUZZ_KEY, buzz); if (buzz) beep(); render(); }
  });
  $('#over').addEventListener('click', (e) => {
    if (!e.target.closest('[data-t="again"]')) return;
    const g = g0();
    const present = (g?.order ?? []).filter((id) => !g.isBot(id) && session.alive(id));
    session.request({ type: 'again', present });
  });

  // ── 0.2초마다: 남은 시간 막대, 판정 담당이면 컴퓨터·나간 사람 차례와 시간 넘김 ──
  const timer = setInterval(() => {
    const g = g0();
    if (!g) return;
    const now = Date.now();
    const bar = $('#timer');
    if (g.phase !== 'play' || !g.turn) { bar.hidden = true; return; }
    const key = turnKey(g);
    const start = seenAt(key);
    const human = !g.isBot(g.turn) && !isAway(g.turn);
    bar.hidden = !human || now < start;
    if (human) {
      const left = Math.max(0, 1 - (now - start) / TURN_MS);
      bar.firstElementChild.style.width = `${left * 100}%`;
      bar.classList.toggle('low', left < 0.25);
      bar.classList.toggle('mine', g.turn === me.id);
    }
    // 끝난 판 보여 주기가 끝나면 다시 그림
    if (trickUntil && now >= trickUntil) { trickUntil = 0; render(); }
    if (pending && now - pending.at > 3000) { pending = null; session.resync(); render(); }
    if (!session.amHost()) return;
    if (!human) {
      if (!botPlan.has(key)) {
        const think = g.humansAlive() ? 800 + Math.random() * 700 : 300; // 컴퓨터끼리만 남으면 빠르게 (사용자 결정 피9)
        botPlan.set(key, Math.max(start, now) + think);
      }
      if (now >= botPlan.get(key) && !asked.has(key)) {
        asked.add(key);
        const level = g.isBot(g.turn) ? g.bot : 'normal';
        const card = chooseCard(level, botContext(g, g.turn));
        session.request({ type: 'play', card, as: g.turn });
      }
    } else if (now - start > TURN_MS + 300 && !asked.has(key)) {
      asked.add(key);
      session.request({ type: 'timeout' });
    }
  }, 200);

  render();
  if (g0()?.isSeat?.(me.id) !== false) autoGuide();

  return {
    stop() {
      clearInterval(timer);
      clearTimeout(flashDeal.t);
      removeEventListener('pointerup', endPeek);
      removeEventListener('pointercancel', endPeek);
      document.title = baseTitle;
      document.querySelector('dialog.pk-guide')?.remove();
      session.close();
    },
    refresh: () => render(),
    sync: () => session.refresh(),
  };
}
