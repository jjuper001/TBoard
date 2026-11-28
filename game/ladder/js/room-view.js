// 같이 하는 사다리 화면 (같이 하기 방 play/ 안에 들어가는 부품)
// mountLadder(root, { channel, me, creating, leader })
//   channel: 이번 게임의 동기화 채널, creating: 내가 시작한 사람이면 true (새 판을 만듦)
//   대기실로 돌아가기는 같이 하기 방 맨 위의 화살표 버튼 (play/js/app.js)
import { LadderRoom, MIN_LANES, MAX_LANES } from './ladder.js';
import { drawBoard, pickResult } from './board.js';
import { MAX_PLAYERS, esc } from '../../common/util.js';
import { createSession } from '../../common/session.js';
import { memberMark } from '../../common/identity.js';

export function mountLadder(root, { channel, me, creating = false, leader = null }) {
  root.innerHTML = `
    <div class="play">
      <p class="status" id="status" role="status"></p>
      <ul class="players" id="players" aria-label="참가자"></ul>
      <p class="hint" id="hint"></p>
      <div id="board"></div>
      <div class="actions" id="actions"></div>
      <ol class="summary" id="summary" hidden></ol>
    </div>`;
  const $ = (sel) => root.querySelector(sel);
  let board = null;

  const session = createSession({
    channel,
    me,
    Game: LadderRoom,
    leader,
    create: () => (creating ? LadderRoom.create() : null),
    hooks: {
      onEvent: (ev) => {
        const g = session.game;
        if (ev.type === 'revealSeq') {
          runSequence(ev.order);
          renderActions();
          renderStatus();
        } else if (ev.type === 'reveal' || ev.type === 'revealAll') {
          animateRevealed();
          renderActions();
          renderStatus();
        } else if (ev.type === 'join' && g.phase === 'play') {
          renderPlayers();
          renderStatus();
        } else {
          renderAll();
        }
      },
      onState: () => renderAll(),
      onChange: () => { renderStatus(); renderPlayers(); renderActions(); },
    },
  });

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
    $('#players').innerHTML = g.order.map((id) => {
      const p = g.players[id];
      const lane = g.laneOf(id);
      return `<li class="${session.online(id) ? '' : 'away'}" style="--c:${p.color}">
        <span class="dot"></span><span>${esc(p.name)}${memberMark(p)}${id === me.id ? ' (나)' : ''}</span>
        ${lane >= 0 ? `<small>${lane + 1}번</small>` : ''}</li>`;
    }).join('');
  }

  function renderBoard() {
    const g = session.game;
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
          ? { html: esc(nameOf(id)), color: color(id), cls: id === me.id ? 'mine' : 'taken' }
          : { html: `<span class="empty">${i + 1}번</span>`, cls: 'free', title: `${i + 1}번 자리 고르기` }),
        bottom: g.results.map((r) => ({ html: `<span class="rlabel">${esc(r)}</span>`, cls: can ? 'editable' : '' })),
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
          ? { html: esc(nameOf(id)), color: color(id), cls: id === me.id ? 'mine' : 'taken' }
          : { html: `<span class="empty">${i + 1}번</span>`, cls: 'free open' }),
        bottom: g.results.map((r) => ({ html: `<span class="rlabel">${esc(r)}</span><span class="who"></span>` })),
        // 위의 줄을 누르면 그 줄만 내려감 (사람이 없는 줄도, 참가자 누구나)
        onTop: (lane) => {
          if (!g.players[me.id] || g.revealed[lane]) return;
          session.request({ type: 'reveal', lane });
        },
      });
      // 이미 공개된 길은 바로 그린다
      g.revealed.forEach((on, lane) => {
        if (on && !queued.has(lane)) {
          board.drawPath(lane, laneColor(lane), false);
          addWho(lane);
        }
      });
      renderSummary();
    }
  }

  // 결과 보기: 정해진 순서대로 한 명씩 내려가고, 다 내려가면 0.5초 뒤 다음 사람
  const queued = new Set(); // 순서를 기다리는 줄 (동시 공개 애니메이션에서 빼려고)
  async function runSequence(order) {
    order.forEach((l) => queued.add(l));
    for (const lane of order) {
      const g = session.game;
      if (!board || !g || g.phase !== 'play') break;
      if (board.drawn.has(lane)) { queued.delete(lane); continue; } // 그사이 이름을 눌러 이미 내려감
      queued.delete(lane);
      await board.drawPath(lane, laneColor(lane), true, laneName(lane));
      addWho(lane);
      renderSummary();
      await new Promise((r) => setTimeout(r, 500));
    }
    order.forEach((l) => queued.delete(l));
  }

  // 새로 공개된 줄을 애니메이션으로 그린다 (순서를 기다리는 줄은 빼고)
  function animateRevealed() {
    const g = session.game;
    if (!board || g.phase !== 'play') return;
    g.revealed.forEach((on, lane) => {
      if (!on || board.drawn.has(lane) || queued.has(lane)) return;
      board.drawPath(lane, laneColor(lane), true, laneName(lane)).then(() => {
        addWho(lane);
        renderSummary();
      });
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
    if (who) who.innerHTML = `<span style="color:${laneColor(lane)}">${esc(laneName(lane))}</span>`;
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
    el.innerHTML = g.picks.map((id, lane) => `<li style="--c:${laneColor(lane)}"><span>${esc(laneName(lane))}${id === me.id ? ' (나)' : ''}</span><b>${esc(g.results[g.endOf(lane)])}</b></li>`).join('');
  }

  function renderActions() {
    const g = session.game;
    const el = $('#actions');
    if (!g) { el.innerHTML = ''; return; }
    const can = !!g.players[me.id]; // 참가자면 누구나 (구경꾼은 버튼 없음)
    let html = '';
    if (g.phase === 'setup') {
      if (can) {
        html = `
          <div class="stepper"><span>줄 수</span>
            <button data-a="minus" aria-label="줄 빼기" ${g.lanes <= MIN_LANES ? 'disabled' : ''}>−</button><b>${g.lanes}줄</b>
            <button data-a="plus" aria-label="줄 더하기" ${g.lanes >= MAX_LANES ? 'disabled' : ''}>+</button>
            <button data-a="fit" class="fit" title="참가자 수에 맞추기" aria-label="참가자 수(${g.order.length}명)에 맞추기" ${g.order.length < MIN_LANES ? 'disabled' : ''}>👥 ${g.order.length}</button></div>
          <button data-a="start" class="primary big" ${g.picks.some(Boolean) || g.order.some((id) => session.online(id)) ? '' : 'disabled'}>시작</button>`;
      }
    } else {
      // 결과 보기: 남은 사람 중 무작위 한 명 / 동시 보기: 남은 사람 모두 (참가자 누구나)
      if (can && !g.allRevealed) {
        html += `<div class="reveal-btns">
          <button data-a="one" class="primary big">결과 보기</button>
          <button data-a="all" class="primary big">동시 보기</button></div>`;
      }
      // 아직 아무도 결과를 확인하지 않았으면 사다리를 새로 그릴 수 있다
      if (can && g.canRedraw) html += '<button data-a="redraw">다시 그리기</button>';
      if (can) html += '<button data-a="again">다시 하기</button>';
    }
    el.innerHTML = html;
  }

  $('#actions').addEventListener('click', (e) => {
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
  });

  renderAll();
  return {
    refresh: () => renderActions(),
    stop() { session.close(); },
  };
}
