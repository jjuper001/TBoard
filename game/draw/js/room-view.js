// ✏️ 그림 맞히기 화면 (같이 하기 방 play/ 안에 들어가는 부품, 기획서 docs/design/draw/plan.md 3장)
// mountDraw(root, { channel, me, creating, seats, opts, round, leader, onFinish, chat })
//   creating: 내가 시작한 사람이면 true (seats = 방에 있는 사람, opts = { turns, secs, cat, words })
//   chat: 방 채팅 (play/js/room-chat.js). 채팅 모듈이 "보내기 전에 바꾸기"를 지원하면 채팅으로도 맞히고 정답 단어는 ○○○로 바뀌어 보내짐
// - 정답 칸: 그림판 바로 아래 (휴대폰에서 그림과 같이 보이게, 사용자 결정 그9의 뜻대로). 채팅 모듈 지원 전에도·임시 방에서도 맞힐 수 있게 늘 둠
// - 그림 선: 0~1000 좌표, 0.15초마다 모아서 판정 담당에게 → 모두에게 (늦게 온 사람·동기화는 상태의 그림 전체)
// - 시간: 각자 화면에서 그 단계를 처음 본 때부터 (판정 담당 화면이 tick {elapsed, present}로 시간·모두 맞힘·그리는 사람 나감을 판정)
// - 차례가 끝나면 각자 화면에서 그 그림을 작은 그림으로 모아 두고, 게임 끝 화면 "그림 받기"로 한 장(PNG)에 모아 내 기기에 저장 (DB 없음, 사용자 결정 그7)
import { DrawGame, PICK_MS, REVEAL_MS, INK_COLORS, ERASER, WIDTHS, isHit, isNear, maskWord, hintOf, MAX_DRAWERS } from './draw.js?v=7213fb1d';
import { CATS } from './words.js?v=7213fb1d';
import { esc } from '../../common/util.js?v=7213fb1d';
import { createSession } from '../../common/session.js?v=7213fb1d';
import { memberMark } from '../../common/identity.js?v=7213fb1d';
import { syncPlayerChips } from '../../common/rank-list.js?v=7213fb1d';
import { createFinisher, drawResult } from '../../play/js/results.js?v=7213fb1d';

export { MAX_DRAWERS };
const BATCH_MS = 150;
const TICK_MS = 400;

export function mountDraw(root, { channel, me, creating = false, seats = [], opts = {}, round = 0, leader = null, onFinish = null, chat = null }) {
  root.innerHTML = `
    <div class="play dr">
      <p class="status" id="status" role="status"></p>
      <ul class="players" id="players" aria-label="참가자 점수"></ul>
      <div class="dr-top" id="top"></div>
      <div class="dr-timer" id="timer"><i></i></div>
      <div class="dr-pick" id="pick" hidden></div>
      <div class="dr-board" id="board">
        <canvas id="canvas" aria-label="그림판"></canvas>
        <div class="dr-reveal" id="reveal" hidden></div>
      </div>
      <div class="dr-tools" id="tools" hidden>
        <div class="dr-colors">${INK_COLORS.map((c, k) => `<button type="button" data-c="${k}" style="--ink:${c}" aria-label="색 ${k + 1}"></button>`).join('')}
          <button type="button" data-c="${ERASER}" class="eraser" aria-label="지우개">🧽</button></div>
        <div class="dr-widths">${WIDTHS.map((w, k) => `<button type="button" data-w="${k}" aria-label="굵기 ${k + 1}"><i style="--d:${4 + k * 5}px"></i></button>`).join('')}
          <button type="button" data-a="undo">↶ 되돌리기</button><button type="button" data-a="clear">🗑️ 모두 지우기</button></div>
        <p class="dr-rule">글자·숫자는 쓰지 말아요</p>
      </div>
      <form class="dr-answer" id="answer" autocomplete="off">
        <input id="guess" maxlength="60" placeholder="정답을 쳐요 (방 채팅에 쳐도 돼요)" aria-label="정답">
        <button>맞히기</button>
      </form>
      <p class="dr-note" id="note" role="status"></p>
      <ul class="dr-log" id="log" aria-label="입력 기록"></ul>
      <section class="dr-over" id="over" hidden></section>
    </div>`;
  const $ = (sel) => root.querySelector(sel);
  const canvas = $('#canvas');
  let color = 0, width = 1;
  let gallery = [];           // 이 화면에서 본 그림 [{ key, word, drawer, color, url }]
  let lastKey = '';
  let noteTimer = 0;
  const seen = new Map();     // 단계 열쇠 → 내 화면에서 처음 본 시각
  // 그리는 사람: 내 선 (판정 담당 확인을 기다리지 않고 바로 보임)
  const local = new Map();    // 선 번호 → { c, w, p }
  let buffer = [];            // 보낼 점 [{ id, c, w, p }]
  let drawingId = null;

  const session = createSession({
    channel,
    me,
    Game: DrawGame,
    leader,
    create: () => (creating ? DrawGame.create({ seats, opts, round }) : null),
    hooks: {
      onEvent: (ev) => {
        if (ev.type === 'hit' && ev.player === me.id) note(`🎉 맞혔어요! +${ev.pts}점`);
        else if (ev.type === 'hit') note(`✔ ${nameOf(ev.player)} 님이 맞혔어요`);
        if (ev.type === 'again') { gallery = []; local.clear(); }
        render();
        finish(drawResult(session.game, channel));
      },
      onState: () => { render(); finish(drawResult(session.game, channel)); },
      onChange: () => render(),
    },
  });
  const finish = createFinisher(onFinish, () => session.amHost());
  const g0 = () => session.game;
  const nameOf = (id) => g0()?.players[id]?.name ?? '?';
  const colorOf = (id) => g0()?.players[id]?.color ?? '#888';
  const phaseKey = (g) => `${g.game}:${g.turn}:${g.phase}`;
  const since = (g) => { const k = phaseKey(g); if (!seen.has(k)) seen.set(k, Date.now()); return Date.now() - seen.get(k); };
  const amDrawer = () => g0()?.phase === 'draw' && g0()?.drawer === me.id;
  const present = () => (g0()?.seats ?? []).filter((id) => session.alive(id));

  function note(text) {
    $('#note').textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { $('#note').textContent = ''; }, 2500);
  }

  // ── 방 채팅으로 맞히기: 보내기 전에 정답 단어를 ○○○로 (채팅 모듈이 지원할 때) ──
  chat?.setBeforeSend?.((text) => {
    const g = g0();
    if (!g || g.phase !== 'draw' || !g.word) return text;
    if (g.isSeat(me.id) && g.drawer !== me.id && !g.guessed(me.id) && isHit(text, g.word)) session.request({ type: 'guess', text, present: present() });
    return maskWord(text, g.word);
  });

  // ── 그리기 ──
  function render() {
    const g = g0();
    renderStatus(g);
    if (!g) return;
    const key = phaseKey(g);
    if (key !== lastKey) {
      // 차례가 끝나 정답 공개로 넘어가면 지금 그림을 모아 둠
      if (g.phase === 'reveal' && g.word) keep(g);
      if (g.phase !== 'draw') { local.clear(); buffer = []; drawingId = null; }
      lastKey = key;
    }
    renderPlayers(g);
    renderTop(g);
    renderPick(g);
    paint();
    $('#tools').hidden = !amDrawer();
    root.querySelectorAll('[data-c]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.c) === color)));
    root.querySelectorAll('[data-w]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.w) === width)));
    const canGuess = g.phase === 'draw' && g.isSeat(me.id) && g.drawer !== me.id && !g.guessed(me.id);
    const input = $('#guess');
    input.disabled = !canGuess;
    $('#answer button').disabled = !canGuess;
    $('#answer').hidden = g.over || (g.drawer === me.id && g.phase !== 'reveal');
    input.placeholder = !g.isSeat(me.id) ? '구경 중이에요'
      : g.guessed(me.id) ? '맞혔어요! 다른 사람을 기다려요'
        : g.phase === 'draw' ? '정답을 쳐요 (방 채팅에 쳐도 돼요)' : '그림이 나오면 맞혀요';
    $('#log').innerHTML = g.log.slice(-4).map((l) => `<li><b style="color:${colorOf(l.id)}">${esc(nameOf(l.id))}</b> ${esc(l.text)}</li>`).join('')
      + g.hits.map((id) => `<li class="hit">✔ <b style="color:${colorOf(id)}">${esc(nameOf(id))}</b> 님이 맞혔어요</li>`).join('');
    renderReveal(g);
    renderOver(g);
    // 게임이 끝나면 그림판·입력 기록 대신 순위와 오늘의 그림
    $('#board').hidden = g.over;
    $('#log').hidden = g.over;
    $('#timer').hidden ||= g.over;
  }

  function renderStatus(g) {
    const el = $('#status');
    el.classList.toggle('bad', session.status === 'offline');
    if (session.status === 'offline') el.textContent = '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요.';
    else if (session.status === 'connecting') el.textContent = '연결하는 중…';
    else if (!g) el.textContent = session.lost ? '게임을 찾을 수 없어요. 대기실로 돌아가 다시 시작해 주세요.' : '게임 정보를 받는 중…';
    else {
      el.textContent = `✏️ 그림 맞히기 · ${CATS.find((c) => c.key === g.cat)?.name} · ${g.over ? '끝' : `${Math.min(g.turn + 1, g.queue.length)} / ${g.queue.length}차례`}`
        + (g.isSeat(me.id) ? '' : ' · 구경 중 (다음 게임부터)');
    }
  }

  function renderPlayers(g) {
    const ul = $('#players');
    syncPlayerChips(ul, g.seats.map((id) => ({ id, ...g.players[id] })), {
      me,
      online: (id) => session.online(id),
      value: (p) => `${p.score}`,
      nameHTML: (p) => (p.id === g.drawer && !g.over ? '✏️ ' : g.guessed(p.id) ? '✔ ' : '') + esc(p.name) + memberMark(p),
    });
  }

  function renderTop(g) {
    const el = $('#top');
    let html;
    if (g.over) html = '<b>🏁 게임 끝</b>';
    else {
      const d = g.drawer;
      if (g.phase === 'pick') html = d === me.id ? '<b>내 차례! 그릴 단어를 골라요</b>' : `<b style="color:${colorOf(d)}">${esc(nameOf(d))}</b> 님이 단어를 고르는 중…`;
      else if (g.phase === 'draw') {
        const half = since(g) >= (g.secs * 1000) / 2;
        html = d === me.id
          ? `내 단어 <b class="dr-word">${esc(g.word)}</b> <small>나만 보여요</small>`
          : `<b style="color:${colorOf(d)}">${esc(nameOf(d))}</b> 님 그림 · 힌트 <b class="dr-hint">${esc(hintOf(g.word, half))}</b> <small>(${[...g.word].length}글자)</small>`;
      } else html = `정답은 <b class="dr-word">${esc(g.word ?? '—')}</b>`;
    }
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  function renderPick(g) {
    const el = $('#pick');
    const show = g.phase === 'pick' && g.drawer === me.id;
    el.hidden = !show;
    if (!show) { el.innerHTML = ''; el.dataset.sig = ''; return; }
    const sig = g.choices.join();
    if (el.dataset.sig === sig) return;
    el.dataset.sig = sig;
    el.innerHTML = g.choices.map((w) => `<button type="button" data-word="${esc(w)}">${esc(w)}<small>${[...w].length}글자</small></button>`).join('');
  }

  function renderReveal(g) {
    const el = $('#reveal');
    const show = g.phase === 'reveal';
    el.hidden = !show;
    if (!show) return;
    const why = { all: '모두 맞혔어요!', time: '시간이 다 됐어요', left: '그리는 사람이 나가서 이 차례는 끝' }[g.why] ?? '';
    const gains = Object.entries(g.gain).sort((a, b) => b[1] - a[1]).map(([id, n]) => `<li><b style="color:${colorOf(id)}">${esc(nameOf(id))}</b> +${n}</li>`).join('');
    el.innerHTML = `<p>${why}</p><p class="big">정답은 <b>${esc(g.word ?? '—')}</b></p>${gains ? `<ul>${gains}</ul>` : '<p>아무도 못 맞혔어요</p>'}`;
  }

  function renderOver(g) {
    const el = $('#over');
    el.hidden = !g.over;
    if (!g.over) { el.innerHTML = ''; return; }
    const rows = g.ranking();
    const medal = ['🥇', '🥈', '🥉'];
    el.innerHTML = `
      <h2>🏆 ${esc(rows[0]?.name ?? '')} 우승!</h2>
      <ol class="dr-rank">${rows.map((r, k) => `<li style="--c:${colorOf(r.id)}"><span>${medal[k] ?? k + 1}</span><b>${esc(r.name)}</b><span>${r.score}점</span></li>`).join('')}</ol>
      ${gallery.length ? `<h3>🖼️ 오늘의 그림</h3><div class="dr-gallery">${gallery.map((p) => `<figure><img src="${p.url}" alt="${esc(p.drawer)}의 ${esc(p.word)}"><figcaption><b style="color:${p.color}">${esc(p.drawer)}</b> · ${esc(p.word)}</figcaption></figure>`).join('')}</div>
        <button class="secondary-btn" data-a="save">📥 그림 받기</button>` : ''}
      ${g.players[me.id] ? '<button class="primary-btn" data-a="again">한 판 더</button>' : ''}
      <p class="wait-note">대기실로 가려면 맨 위 ‹ 를 눌러요</p>`;
  }

  // ── 그림판 ──
  function strokesToPaint() {
    const g = g0();
    if (!g) return [];
    const list = g.strokes.map((s) => (local.has(s.id) && local.get(s.id).p.length > s.p.length ? { id: s.id, ...local.get(s.id) } : s));
    const known = new Set(g.strokes.map((s) => s.id));
    const maxId = g.strokes.reduce((m, s) => Math.max(m, s.id), -1);
    for (const [id, s] of local) if (!known.has(id) && id > maxId) list.push({ id, ...s });
    return list;
  }
  function paint() {
    const w = canvas.clientWidth || 320;
    const h = Math.round(w * 0.75);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    drawTo(canvas.getContext('2d'), canvas.width, canvas.height, strokesToPaint());
  }
  function drawTo(ctx, W, Hh, strokes) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, Hh);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokes) {
      ctx.strokeStyle = s.c === ERASER ? '#fff' : INK_COLORS[s.c] ?? '#000';
      ctx.lineWidth = (WIDTHS[s.w] / 1000) * W;
      ctx.beginPath();
      for (let k = 0; k < s.p.length; k += 2) {
        const x = (s.p[k] / 1000) * W, y = (s.p[k + 1] / 1000) * Hh;
        if (k === 0) { ctx.moveTo(x, y); ctx.lineTo(x + 0.01, y); } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  const pointOf = (e) => {
    const r = canvas.getBoundingClientRect();
    const x = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * 1000);
    const y = Math.round(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) * 1000);
    return [x, y];
  };
  function addPoint(e) {
    if (drawingId === null) return;
    const [x, y] = pointOf(e);
    const s = local.get(drawingId);
    const n = s.p.length;
    if (n >= 2 && Math.abs(s.p[n - 2] - x) + Math.abs(s.p[n - 1] - y) < 4) return; // 너무 가까운 점은 버림
    s.p.push(x, y);
    const b = buffer.find((q) => q.id === drawingId);
    if (b) b.p.push(x, y); else buffer.push({ id: drawingId, c: s.c, w: s.w, p: [x, y] });
    paint();
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!amDrawer()) return;
    e.preventDefault();
    try { canvas.setPointerCapture?.(e.pointerId); } catch {}
    const g = g0();
    const ids = [...g.strokes.map((s) => s.id), ...local.keys()];
    drawingId = (ids.length ? Math.max(...ids) : 0) + 1;
    local.set(drawingId, { c: color, w: width, p: [] });
    addPoint(e);
  });
  canvas.addEventListener('pointermove', (e) => { if (drawingId !== null) addPoint(e); });
  const endStroke = () => { drawingId = null; flush(); };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);
  function flush() {
    if (!buffer.length || !amDrawer()) { buffer = []; return; }
    const s = buffer.splice(0, 20).map((q) => ({ ...q, p: q.p.slice(0, 2000) }));
    session.request({ type: 'ink', s });
  }

  $('#tools').addEventListener('click', (e) => {
    const c = e.target.closest('[data-c]');
    const w = e.target.closest('[data-w]');
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (c) color = Number(c.dataset.c);
    if (w) width = Number(w.dataset.w);
    if (a === 'undo') {
      flush();
      const g = g0();
      const ids = [...(g?.strokes ?? []).map((s) => s.id), ...local.keys()];
      const last = ids.length ? Math.max(...ids) : null;
      if (last !== null) local.delete(last);
      session.request({ type: 'undo' });
    }
    if (a === 'clear') { local.clear(); buffer = []; session.request({ type: 'clear' }); }
    render();
  });
  $('#pick').addEventListener('click', (e) => {
    const w = e.target.closest('[data-word]')?.dataset.word;
    if (w) session.request({ type: 'pick', word: w });
  });
  $('#answer').addEventListener('submit', (e) => {
    e.preventDefault();
    const g = g0();
    const input = $('#guess');
    const text = input.value.trim();
    input.value = '';
    if (!text || !g || g.phase !== 'draw') return;
    if (isNear(text, g.word)) note('🤏 가까워요!'); // 본인에게만
    session.request({ type: 'guess', text, present: present() });
  });
  $('#over').addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'again') session.request({ type: 'again', present: (g0()?.order ?? []).filter((id) => session.alive(id)) });
    if (a === 'save') saveGallery();
  });

  // 차례가 끝날 때 그림을 작은 그림으로 (이 화면에만)
  function keep(g) {
    const key = `${g.game}:${g.turn}`;
    if (gallery.some((p) => p.key === key)) return;
    const c = document.createElement('canvas');
    c.width = 320; c.height = 240;
    drawTo(c.getContext('2d'), 320, 240, g.strokes);
    gallery.push({ key, word: g.word, drawer: nameOf(g.drawer), color: colorOf(g.drawer), url: c.toDataURL('image/png') });
  }
  // "그림 받기": 오늘의 그림을 한 장(PNG)에 모아 내 기기에 저장
  async function saveGallery() {
    const cols = 2, cw = 320, ch = 240, cap = 28;
    const rows = Math.ceil(gallery.length / cols);
    const c = document.createElement('canvas');
    c.width = cols * cw + (cols + 1) * 10;
    c.height = rows * (ch + cap + 10) + 50;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f6f3ec';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#1f2328';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('✏️ 오늘의 그림', 10, 28);
    for (const [k, p] of gallery.entries()) {
      const im = new Image();
      im.src = p.url;
      await im.decode().catch(() => {});
      const x = 10 + (k % cols) * (cw + 10), y = 40 + Math.floor(k / cols) * (ch + cap + 10);
      ctx.drawImage(im, x, y, cw, ch);
      ctx.fillStyle = '#1f2328';
      ctx.font = '16px sans-serif';
      ctx.fillText(`${p.drawer} · ${p.word}`, x + 4, y + ch + 20);
    }
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `draw-${new Date().toISOString().slice(0, 10)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  // ── 시간: 막대, 판정 담당이면 tick ──
  const batch = setInterval(flush, BATCH_MS);
  let lastTick = 0;
  const timer = setInterval(() => {
    const g = g0();
    if (!g) return;
    const el = since(g);
    const total = g.phase === 'pick' ? PICK_MS : g.phase === 'draw' ? g.secs * 1000 : g.phase === 'reveal' ? REVEAL_MS : 0;
    const bar = $('#timer');
    bar.hidden = !total;
    if (total) {
      const left = Math.max(0, 1 - el / total);
      bar.firstElementChild.style.width = `${left * 100}%`;
      bar.classList.toggle('low', left < 0.2);
    }
    if (g.phase === 'draw') renderTop(g); // 시간 절반이 지나면 첫 글자 힌트
    if (session.amHost() && !g.over && Date.now() - lastTick >= TICK_MS) {
      lastTick = Date.now();
      session.request({ type: 'tick', elapsed: el, present: present() });
    }
  }, 200);
  const onResize = () => paint();
  addEventListener('resize', onResize);

  render();
  return {
    stop() {
      clearInterval(timer);
      clearInterval(batch);
      clearTimeout(noteTimer);
      removeEventListener('resize', onResize);
      chat?.setBeforeSend?.(null);
      session.close();
    },
    refresh: () => render(),
    sync: () => session.refresh(),
  };
}
