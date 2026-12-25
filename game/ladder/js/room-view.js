// 같이 하는 사다리 화면 (같이 하기 방 play/ 안에 들어가는 부품)
// mountLadder(root, { channel, me, creating, leader, onFinish })
//   onFinish(result): 모든 줄이 공개되면 결과를 방 화면에 알림 (판정 담당 화면에서 한 번, 그 방의 오락실 글 아래 결과 목록 — play/js/results.js)
//   channel: 이번 게임의 동기화 채널, creating: 내가 시작한 사람이면 true (새 판을 만듦)
//   대기실로 돌아가기는 같이 하기 방 맨 위의 뒤로 가기(‹) 버튼 (play/js/app.js)
import { LadderRoom, MIN_LANES, MAX_LANES } from './ladder.js?v=58fccee1';
import { drawBoard, pickResult, slotHTML, resultHTML, summaryHTML, isWin } from './board.js?v=58fccee1';
import { MAX_PLAYERS, esc } from '../../common/util.js?v=58fccee1';
import { createSession } from '../../common/session.js?v=58fccee1';
import { createFinisher, ladderResult } from '../../play/js/results.js?v=58fccee1';
import { memberMark } from '../../common/identity.js?v=58fccee1';

export function mountLadder(root, { channel, me, creating = false, leader = null, onFinish = null }) {
  root.innerHTML = `
    <div class="play lad">
      <p class="status" id="status" role="status"></p>
      <ul class="players" id="players" aria-label="참가자"></ul>
      <p class="hint" id="hint"></p>
      <div class="lcard" id="board"></div>
      <div class="actions" id="actions"></div>
      <section class="summary" id="summary" hidden></section>
      <div class="actions after" id="after"></div>
    </div>`;
  const $ = (sel) => root.querySelector(sel);
  let board = null;
  // 판(사다리판)을 새로 그릴 때마다 1씩 늘어남. 예전 판의 애니메이션·자동 진행이 새 판에 끼어들지 않게
  let epoch = 0;
  const animating = new Map(); // 줄 → 내려가는 애니메이션이 끝나는 Promise

  const session = createSession({
    channel,
    me,
    Game: LadderRoom,
    leader,
    create: () => (creating ? LadderRoom.create() : null),
    hooks: {
      onEvent: (ev) => {
        const g = session.game;
        if (ev.type === 'auto') {
          renderActions();
          drive();
        } else if (ev.type === 'reveal' || ev.type === 'revealAll') {
          if (ev.auto) lastAuto = ev.lane;
          animateRevealed();
          renderActions();
          renderStatus();
        } else if (ev.type === 'join' && g.phase === 'play') {
          renderPlayers();
          renderStatus();
        } else {
          renderAll();
          drive(); // 판을 새로 그렸으면(번호가 바뀜) 진행 중이던 한 명씩 공개를 새 판에서 이어 감
        }
        finish(ladderResult(session.game, channel));
      },
      onState: () => { renderAll(); drive(); finish(ladderResult(session.game, channel)); },
      // 판정 담당이 바뀌면(나간 경우) 내가 이어서 자동 진행
      onChange: () => { renderStatus(); renderPlayers(); renderActions(); drive(); },
    },
  });

  // 모든 줄이 공개되면 결과 알리기 (판정 담당 화면에서만, 같은 판은 한 번)
  const finish = createFinisher(onFinish, () => session.amHost());

  const color = (id) => session.game?.players[id]?.color ?? '#999';
  const nameOf = (id) => session.game?.players[id]?.name ?? '';
  // 줄마다 내려가는 이름표: 사람이 있으면 그 사람 이름·색, 없으면 "3번"·회색
  const EMPTY_COLOR = '#8a8f98';
  const laneColor = (lane) => (session.game?.picks[lane] ? color(session.game.picks[lane]) : EMPTY_COLOR);
  const laneName = (lane) => (session.game?.picks[lane] ? nameOf(session.game.picks[lane]) : `${lane + 1}번`);

  function renderAll() {
    renderStatus();
    renderPlayers();
    renderBoard();
    renderActions();
  }

  function renderStatus() {
    const g = session.game;
    const el = $('#status');
    el.classList.toggle('bad', session.status === 'offline');
    if (session.status === 'offline') el.textContent = '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요.';
    else if (session.status === 'connecting') el.textContent = '연결하는 중…';
    else if (!g) el.textContent = session.lost ? '게임을 찾을 수 없어요. 대기실로 돌아가 다시 시작해 주세요.' : '게임 정보를 받는 중…';
    else if (!g.players[me.id] && g.full) el.textContent = `방이 가득 찼어요 (${MAX_PLAYERS}명). 구경만 할 수 있어요.`;
    else {
      const others = g.order.filter((id) => id !== me.id && session.online(id)).length;
      el.textContent = '사다리 타기' + (others ? ` · ${others}명과 함께` : '') +
        ` · ${g.lanes}줄` + (g.phase === 'play' ? ' · 공개 중' : ' · 준비 중');
    }
  }

  function renderPlayers() {
    const g = session.game;
    if (!g) { $('#players').innerHTML = ''; return; }
    $('#players').innerHTML = g.order.filter((id) => session.shown(id)).map((id) => {
      const p = g.players[id];
      const lane = g.laneOf(id);
      // 나는 "(나)" 글자 대신 흰 테두리 (사용자 지시 2026-12-06)
      return `<li class="${session.online(id) ? '' : 'away'}${id === me.id ? ' me' : ''}" style="--c:${p.color}">
        <span class="dot"></span><span>${esc(p.name)}${memberMark(p)}</span>
        ${lane >= 0 ? `<small>${lane + 1}번</small>` : ''}</li>`;
    }).join('');
  }

  function renderBoard() {
    const g = session.game;
    epoch += 1;
    animating.clear();
    if (!g) { $('#board').innerHTML = ''; return; }
    const can = !!g.players[me.id]; // 참가자면 누구나 설정·시작 (구경꾼은 보기만)
    const mine = g.laneOf(me.id);
    if (g.phase === 'setup') {
      // 다시 하기로 돌아오면 지난 판 결과 목록은 지운다
      $('#summary').hidden = true;
      $('#summary').innerHTML = '';
      $('#hint').textContent = g.players[me.id]
        ? (mine >= 0 ? '자리를 골랐어요. 다시 누르면 취소돼요.' : '위에서 내 자리를 골라요. 안 고르면 시작할 때 남은 자리에 무작위로 들어가요.') +
          ' 아래 결과 칸을 눌러 당첨·꽝을 정해요.'
        : '';
      board = drawBoard($('#board'), {
        lanes: g.lanes,
        ladder: null,
        cover: '시작을 누르면 사다리가 나타나요',
        top: g.picks.map((id, i) => id
          ? { html: slotHTML(nameOf(id), i + 1), color: color(id), cls: id === me.id ? 'mine' : 'taken' }
          : { html: slotHTML('', i + 1), cls: 'free', title: `${i + 1}번 자리 고르기` }),
        bottom: g.results.map((r) => ({ html: `<span class="rlabel">${esc(r)}</span>`, cls: (can ? 'editable' : '') + (isWin(r) ? ' win' : '') })),
        // 결과 칸을 누르면 당첨 / 꽝 / 직접 입력 (참가자 누구나)
        onBottom: can ? async (lane) => {
          const picked = await pickResult(`${lane + 1}번 결과`, g.results[lane]);
          const now = session.game;
          if (picked === null || !now || now.phase !== 'setup' || lane >= now.lanes) return;
          const results = now.results.slice();
          results[lane] = picked;
          session.request({ type: 'config', lanes: now.lanes, results });
        } : null,
        onTop: (lane) => {
          if (!g.players[me.id]) return;
          if (g.picks[lane] === me.id) session.request({ type: 'pick', lane: null });
          else if (!g.picks[lane]) session.request({ type: 'pick', lane });
        },
      });
    } else {
      $('#hint').textContent = playHint();
      board = drawBoard($('#board'), {
        lanes: g.lanes,
        ladder: g.ladder,
        top: g.picks.map((id, i) => id
          ? { html: slotHTML(nameOf(id), i + 1), color: color(id), cls: id === me.id ? 'mine' : 'taken' }
          : { html: slotHTML('', i + 1), cls: 'free open' }),
        bottom: g.results.map((r) => ({ html: resultHTML(r), cls: isWin(r) ? 'win' : '' })),
        // 위의 줄을 누르면 그 줄만 내려감 (사람이 없는 줄도, 참가자 누구나)
        onTop: (lane) => {
          if (!g.players[me.id] || g.revealed[lane]) return;
          session.request({ type: 'reveal', lane });
        },
      });
      // 이미 공개된 길은 바로 그린다
      doneLanes.clear();
      g.revealed.forEach((on, lane) => {
        if (on) {
          doneLanes.add(lane);
          board.drawPath(lane, laneColor(lane), false);
          addWho(lane);
        }
      });
      renderSummary();
    }
  }

  // 결과 보기 자동 진행: 판정 담당 화면만 돌린다. 한 명이 다 내려가면 0.5초 뒤 남은 사람 중 다음 한 명
  //   (그사이 이름을 누르거나 동시 보기를 누르면 남은 사람이 줄어들 뿐 자연스럽게 이어짐)
  //   애니메이션 끝을 기다리되 최대 3.3초까지만: 판정 담당 화면이 뒤로 가 있으면(다른 앱·다른 탭) 애니메이션이 멈춰
  //   끝이 오지 않아 한 명씩 공개가 멈추던 버그 (2026-12-06)
  //   진행 번호(driveId): 판이 바뀌거나 판정 담당이 바뀌어 새로 부르면 예전 진행은 스스로 멈추고 새 진행이 이어 감
  //   (예전엔 멈춘 진행이 "진행 중" 표시를 쥐고 있어 다시 시작되지 않았음)
  const AUTO_WAIT = 3300; // 한 줄 애니메이션(최대 3초) + 여유
  let driveId = 0;
  let driving = null; // 지금 돌고 있는 진행의 { id, ep }
  let lastAuto = -1; // 자동 진행으로 마지막에 내려보낸 줄
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function drive() {
    const ep = epoch;
    if (driving && driving.ep === ep) return; // 같은 판을 이미 돌리는 중
    const id = ++driveId;
    driving = { id, ep };
    const alive = () => driveId === id && ep === epoch;
    try {
      while (alive()) {
        const g = session.game;
        if (!g || !g.auto || g.phase !== 'play' || !session.amHost()) break;
        const before = g.seq;
        session.request({ type: 'revealNext' });
        const now = session.game;
        if (!now || now.seq === before) break; // 더 내려갈 사람이 없음
        await Promise.race([animating.get(lastAuto) ?? Promise.resolve(), wait(AUTO_WAIT)]);
        if (!alive()) break;
        await wait(500);
      }
    } finally {
      if (driving?.id === id) driving = null;
    }
  }
  const doneLanes = new Set(); // 애니메이션이 끝난 줄

  // 새로 공개된 줄을 애니메이션으로 그린다 (여러 줄이면 동시에)
  function animateRevealed() {
    const g = session.game;
    if (!board || g.phase !== 'play') return;
    const ep = epoch;
    g.revealed.forEach((on, lane) => {
      if (!on || board.drawn.has(lane)) return;
      const done = board.drawPath(lane, laneColor(lane), true, laneName(lane)).then(() => {
        if (ep !== epoch) return; // 그사이 판이 바뀜 (다시 하기 등)
        doneLanes.add(lane);
        addWho(lane);
        renderSummary();
      });
      animating.set(lane, done);
    });
    $('#hint').textContent = playHint();
  }

  function playHint() {
    const g = session.game;
    if (!g.players[me.id]) return '';
    return g.allRevealed ? '' : '위의 이름(빈 줄은 번호)을 누르면 그 줄이 내려가요.';
  }

  function addWho(lane) {
    const g = session.game;
    const who = root.querySelector(`.lresult[data-lane="${g.endOf(lane)}"] .who`);
    if (who) { who.style.setProperty('--c', laneColor(lane)); who.textContent = laneName(lane); who.classList.toggle('me', g.picks[lane] === me.id); } // 결과 칸 아래 그 사람 색 이름 상자
  }

  // 모두 공개되고 그려지면 결과 목록
  function renderSummary() {
    const g = session.game;
    const el = $('#summary');
    // 모든 줄(사람 없는 줄 포함)이 공개되고 다 내려간 뒤
    const done = g.phase === 'play' && g.allRevealed &&
      g.picks.every((_, lane) => board?.drawn.has(lane)) &&
      [...root.querySelectorAll('.who')].filter((w) => w.textContent).length === g.lanes;
    el.hidden = !done;
    if (!done) return;
    el.innerHTML = summaryHTML(g.picks.map((id, lane) => ({
      name: laneName(lane), color: laneColor(lane), result: g.results[g.endOf(lane)], me: id === me.id,
    })));
  }

  function renderActions() {
    const g = session.game;
    const el = $('#actions');
    if (!g) { el.innerHTML = ''; $('#after').innerHTML = ''; return; }
    const can = !!g.players[me.id]; // 참가자면 누구나 (구경꾼은 버튼 없음)
    let html = '';
    if (g.phase === 'setup') {
      if (can) {
        html = `
          <div class="lcount stepper"><span class="lbl">참가자 수<small>${MIN_LANES}~${MAX_LANES}줄</small></span><span class="pm">
            <button data-a="minus" class="rb" aria-label="참가자 수 빼기" ${g.lanes <= MIN_LANES ? 'disabled' : ''}>−</button><b>${g.lanes}</b>
            <button data-a="plus" class="rb on" aria-label="참가자 수 더하기" ${g.lanes >= MAX_LANES ? 'disabled' : ''}>+</button>
            <button data-a="fit" class="fit" title="참가자 수에 맞추기" aria-label="참가자 수(${g.order.length}명)에 맞추기" ${g.order.length < MIN_LANES ? 'disabled' : ''}>👥 ${g.order.length}</button></span></div>
          <button data-a="start" class="lbtn" ${g.picks.some(Boolean) || g.order.some((id) => session.online(id)) ? '' : 'disabled'}>시작</button>`;
      }
    } else {
      // 결과 보기: 남은 사람 중 무작위 한 명 / 동시 보기: 남은 사람 모두 (참가자 누구나)
      if (can && !g.allRevealed) {
        // 결과 보기 진행 중에도 동시 보기는 누를 수 있다 (남은 사람이 한꺼번에)
        html += `<div class="reveal-btns">
          <button data-a="one" class="lbtn" ${g.auto ? 'disabled' : ''}>${g.auto ? '공개하는 중…' : '한 명씩 공개'}</button>
          <button data-a="all" class="lbtn ghost">한 번에 공개</button></div>`;
      }
      // 아직 아무도 결과를 확인하지 않았으면 사다리를 새로 그릴 수 있다
      if (can && g.canRedraw) html += '<div class="llinks"><button data-a="redraw">↻ 다시 그리기</button></div>';
    }
    el.innerHTML = html;
    // 다시 하기는 몇 줄 아래, 결과 목록이 나오면 그 밑에
    $('#after').innerHTML = g.phase === 'play' && can ? `<button data-a="again" class="lbtn${g.allRevealed ? '' : ' ghost'}">한 판 더</button>` : '';
  }

  const onAction = (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    const g = session.game;
    if (!a || !g) return;
    const config = (lanes) => session.request({
      type: 'config', lanes, results: Array.from({ length: lanes }, (_, i) => g.results[i] ?? '꽝'),
    });
    if (a === 'minus') config(g.lanes - 1);
    if (a === 'plus') config(g.lanes + 1);
    if (a === 'fit') config(Math.max(MIN_LANES, Math.min(MAX_LANES, g.order.length)));
    if (a === 'start') session.request({ type: 'start', present: session.peers.map((p) => p.id) });
    if (a === 'one') session.request({ type: 'revealSeq' });
    if (a === 'redraw') session.request({ type: 'redraw' });
    if (a === 'all') session.request({ type: 'revealAll' });
    if (a === 'again') session.request({ type: 'again' });
  };
  $('#actions').addEventListener('click', onAction);
  $('#after').addEventListener('click', onAction);

  renderAll();
  return {
    sync: () => session.refresh(), // 동기화 단추: 판정 담당의 게임 상태로 덮어쓰기
    refresh: () => renderActions(),
    stop() { session.close(); },
  };
}
