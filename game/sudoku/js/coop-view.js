// 협동 스도쿠 화면 (같이 하기 방 play/ 안에 들어가는 부품)
// mountSudoku(root, { channel, me, level, leader, onFinish, items })
//   items: 내가 시작한 사람이고 아이템전이면 true (판에 아이템전 표시가 담겨 다른 사람에게도 전해짐, item-view.js)
//   onFinish(result): 다 채웠을 때 결과를 방 화면에 알림 (판정 담당 화면에서 한 번, 그 방의 오락실 글 아래 결과 목록 — play/js/results.js)
//   channel: 이번 게임의 동기화 채널, level: 내가 시작한 사람이면 난이도(새 판을 만듦), 아니면 null
//   대기실로 돌아가기는 같이 하기 방 맨 위의 화살표 버튼 (play/js/app.js)
import { PEERS, LEVELS } from './sudoku.js?v=46c870ec';
import { CoopGame, POINTS, MAX_PLAYERS } from './coop.js?v=46c870ec';
import { esc, isTypingTarget } from '../../common/util.js?v=46c870ec';
import { createSession } from '../../common/session.js?v=46c870ec';
import { createFinisher, sudokuResult } from '../../play/js/results.js?v=46c870ec';
import { memberMark } from '../../common/identity.js?v=46c870ec';
import { syncPlayerChips } from '../../common/rank-list.js?v=46c870ec';
import { makeTapper, toggleGuide } from './guide.js?v=46c870ec';
import { createItemView } from './item-view.js?v=46c870ec';

const ARROWS = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
const levelName = (key) => LEVELS.find((l) => l.key === key)?.name ?? key;

export function mountSudoku(root, { channel, me, level = null, leader = null, onFinish = null, items = false }) {
  let selected = null;
  let noteMode = false;
  let guide = 0; // 가이드 숫자: 판에서 같은 숫자를 강조 (0이면 없음)
  let notes = Array(81).fill(0);
  const pending = new Map(); // 칸 → { d, at }: 채점을 기다리는 숫자

  root.innerHTML = `
    <div class="play coop">
      <p class="coop-status" id="status" role="status"></p>
      <ul class="players" id="players" aria-label="참가자 점수"></ul>
      <div class="playarea" id="playarea">
        <p class="go" id="go" aria-hidden="true">시작!</p>
        <div class="board-wrap">
          <div class="board" role="grid" aria-label="스도쿠 판">
            ${Array.from({ length: 81 }, (_, i) => `<button class="cell" data-i="${i}"></button>`).join('')}
          </div>
        </div>
        <div class="tools tools-2">
          <button data-tool="erase"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 21-4.3-4.3a2.4 2.4 0 0 1 0-3.4l9.6-9.6a2.4 2.4 0 0 1 3.4 0l5.6 5.6a2.4 2.4 0 0 1 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>메모 지우기</button>
          <button data-tool="notes"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8l-1.3 4.4a.5.5 0 0 0 .6.6l4.4-1.3a2 2 0 0 0 .8-.5z"/><path d="m15 5 4 4"/></svg>메모 <b class="toggle"></b></button>
        </div>
        <div class="pad">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => `<button data-d="${d}">${d}<small></small></button>`).join('')}
        </div>
      </div>
    </div>
    <dialog class="done" id="result">
      <h2>완료!</h2>
      <ol class="ranking" id="ranking"></ol>
      <p class="done-time" id="next-note"></p>
      <div class="done-actions">
        <button id="next">다음 판</button>
      </div>
    </dialog>`;

  const $ = (sel) => root.querySelector(sel);
  const cells = [...root.querySelectorAll('.cell')];
  const pad = [...root.querySelectorAll('[data-d]')];
  const statusEl = $('#status');
  const playersEl = $('#players');
  const notesBtn = $('[data-tool="notes"]');
  const dialog = $('#result');

  // 아이템전 부품 (아이템전이 아니면 아무것도 보이지 않음)
  const itemView = createItemView({
    root: $('#playarea'), wrap: $('.board-wrap'), cells, me, players: playersEl,
    game: () => session.game, request: (req) => session.request(req),
  });

  const session = createSession({
    channel,
    me,
    Game: CoopGame,
    leader,
    // 시작한 사람이 바로 진행 중인 판을 만든다 (단계는 무작위)
    create: () => (level ? CoopGame.create(level, CoopGame.randomStage(), null, 'play', { items }) : null),
    hooks: {
      onEvent: afterEvent,
      onState: (prev) => {
        const game = session.game;
        if (!prev || prev.round !== game.round) {
          notes = Array(81).fill(0);
          pending.clear();
          selected = null;
          guide = 0;
          if (dialog.open) dialog.close();
          itemView.reset();
          if (prev) showGo();
        } else {
          for (const i of pending.keys()) if (game.values[i]) pending.delete(i);
        }
        render();
        if (game.done) showResult();
      },
      onNack: (req) => {
        if (req?.type === 'try') { pending.delete(req.i); render(); }
      },
      onChange: () => { if (dialog.open) updateNext(); render(); },
    },
  });

  // 다 채우면 결과 알리기 (판정 담당 화면에서만, 같은 판은 한 번)
  const finish = createFinisher(onFinish, () => session.amHost());

  // ── 그리기 ──
  function render() {
    const game = session.game;
    statusEl.textContent = statusText();
    statusEl.classList.toggle('bad', session.status === 'offline');
    renderPlayers();
    const focus = guide;
    cells.forEach((cell, i) => {
      const v = game ? game.values[i] : 0;
      const wait = pending.get(i);
      const cls = cell.classList;
      cls.toggle('given', !!game && game.isGiven(i));
      cls.toggle('selected', i === selected);
      cls.toggle('peer', selected !== null && PEERS[selected].includes(i));
      cls.toggle('same', focus !== 0 && v === focus);
      cls.toggle('pending', !v && !!wait);
      cell.style.color = v && game && !game.isGiven(i) ? game.players[game.owner[i]]?.color ?? '' : '';
      cell.disabled = !game;
      // 틀린 숫자(누가 틀렸는지 모두에게 보임): 메모 자리에 틀린 사람 색 + 사선
      const wrongs = !v && game ? game.wrongsAt(i) : {};
      if (v) cell.textContent = String(v);
      else if (wait) cell.textContent = String(wait.d);
      else if (notes[i] || Object.keys(wrongs).length) {
        cell.innerHTML = `<span class="notes">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
          if (wrongs[d]) return `<span class="bad" style="--c:${game.players[wrongs[d]]?.color ?? 'var(--wrong)'}">${d}</span>`;
          return `<span class="${notes[i] & (1 << d) ? (d === focus ? 'on same' : 'on') : ''}">${d}</span>`;
        }).join('')}</span>`;
      } else cell.textContent = '';
      const who = game?.owner[i] ? game.players[game.owner[i]]?.name : null;
      cell.setAttribute('aria-label', `${Math.floor(i / 9) + 1}행 ${(i % 9) + 1}열 ${v || '빈칸'}${who ? ` (${who})` : ''}`);
    });
    // 고른 빈칸에서 이미 틀린 숫자는 숫자판에서도 누를 수 없게
    const wrongHere = game && selected !== null && !game.values[selected] ? game.wrongsAt(selected) : {};
    pad.forEach((b, k) => {
      const left = game ? 9 - game.values.filter((v) => v === k + 1).length : 9;
      b.disabled = !game || left === 0 || !!wrongHere[k + 1]; // 다 놓은 숫자·이 칸에서 틀린 숫자는 흐리게 (자리는 그대로)
      b.classList.toggle('nope', !!wrongHere[k + 1]);
      b.classList.toggle('guide', guide === k + 1);
      b.setAttribute('aria-pressed', String(guide === k + 1));
      b.querySelector('small').textContent = left;
    });
    notesBtn.classList.toggle('active', noteMode);
    notesBtn.querySelector('.toggle').textContent = noteMode ? 'ON' : 'OFF';
    itemView.render();
  }

  function statusText() {
    const game = session.game;
    if (session.status === 'offline') return '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요.';
    if (session.status === 'connecting') return '연결하는 중…';
    if (!game) return session.lost ? '게임을 찾을 수 없어요. 대기실로 돌아가 다시 시작해 주세요.' : '게임 정보를 받는 중…';
    if (!game.players[me.id] && game.full) return `방이 가득 찼어요 (${MAX_PLAYERS}명). 구경만 할 수 있어요.`;
    const others = game.order.filter((id) => id !== me.id && session.online(id)).length;
    const watchers = session.peers.filter((p) => !game.players[p.id]).length;
    return `스도쿠 ${levelName(game.level)}${game.items ? ' · 🎁 아이템전' : ''} · ${game.round}번째 판` +
      (others ? ` · ${others}명과 함께` : '') + (watchers ? ` · 구경 ${watchers}명` : '');
  }

  function renderPlayers() {
    const game = session.game;
    if (!game) { playersEl.innerHTML = ''; return; }
    // 순위 순으로, 자리가 바뀌면 추월 애니메이션 (요소를 다시 만들지 않아 +10/-5 표시도 유지)
    syncPlayerChips(playersEl, game.ranking().filter((p) => session.shown(p.id)), {
      me, online: session.online, value: (p) => String(p.score), nameHTML: (p) => esc(p.name) + memberMark(p),
    });
  }

  // 점수가 바뀐 사람 표시 (+10 / -5가 잠깐 떠오름)
  function popScore(id, points) {
    const li = [...playersEl.children].find((el) => el.dataset.id === id);
    if (!li) return;
    const tag = document.createElement('span');
    tag.className = `pop ${points > 0 ? 'up' : 'down'}`;
    tag.textContent = points > 0 ? `+${points}` : String(points);
    li.appendChild(tag);
    setTimeout(() => tag.remove(), 900);
  }

  // 틀렸을 때: 그 칸은 흔들리고, 같은 행·열·3×3 상자가 붉은빛으로 두 번 깜빡인다
  function shake(i) {
    for (const j of [i, ...PEERS[i]]) {
      const cell = cells[j];
      cell.classList.remove('miss', 'miss-zone');
      void cell.offsetWidth; // 애니메이션 다시 시작
      cell.classList.add(j === i ? 'miss' : 'miss-zone');
    }
  }

  // 방금 틀린 숫자는 0.5초 동안 입력 막기: 숫자 → 풀리는 시각. 숫자판 버튼도 그동안 흐리게
  const BLOCK_MS = 500;
  const blocked = {};
  function block(d) {
    blocked[d] = Date.now() + BLOCK_MS;
    const btn = pad[d - 1];
    btn.classList.add('cool');
    setTimeout(() => { btn.classList.remove('cool'); }, BLOCK_MS);
  }

  // 시작하면 "시작!" 글자가 잠깐 떠오른다
  function showGo() {
    const go = $('#go');
    go.classList.remove('show');
    void go.offsetWidth;
    go.classList.add('show');
  }

  function showResult() {
    finish(sudokuResult(session.game, channel));
    if (dialog.open) return;
    $('#ranking').innerHTML = session.game.ranking().map((p, k) =>
      `<li style="--c:${p.color}"><span>${['🥇', '🥈', '🥉'][k] ?? `${k + 1}.`} ${esc(p.name)}${memberMark(p)}${p.id === me.id ? ' (나)' : ''}</span><b>${p.score}점</b></li>`).join('');
    updateNext();
    dialog.showModal();
  }

  function updateNext() {
    const can = !!session.game?.players[me.id]; // 참가자면 누구나
    $('#next').hidden = !can;
    $('#next-note').textContent = can ? '' : '누군가 다음 판을 시작하면 이어서 봐요.';
  }

  function afterEvent(ev) {
    if (ev.type === 'bonus') popScore(ev.player, ev.n ?? POINTS.bonus);
    if (ev.type === 'hit') {
      pending.delete(ev.i);
      notes[ev.i] = 0;
      for (const j of PEERS[ev.i]) notes[j] &= ~(1 << ev.d);
      render();
      popScore(ev.player, POINTS.hit);
    } else if (ev.type === 'miss') {
      notes[ev.i] &= ~(1 << ev.d); // 틀린 숫자는 내 메모에서도 지움 (틀림 표시로 바뀜)
      if (ev.player === me.id) {
        pending.delete(ev.i);
        shake(ev.i);
        block(ev.d);
      }
      render();
      popScore(ev.player, POINTS.miss);
    } else if (ev.type === 'next') {
      // 다음 판: 메모·선택 초기화, 결과 창 닫고 "시작!"
      notes = Array(81).fill(0);
      pending.clear();
      selected = null;
      guide = 0;
      if (dialog.open) dialog.close();
      render();
      showGo();
    } else {
      render();
    }
    itemView.onEvent(ev);
    if (session.game.done) showResult();
  }

  // 채점이 3초 안에 안 오면(판정 담당이 나갔을 때 등) 기다리던 숫자를 지우고 상태를 다시 받는다
  const sweeper = setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [i, p] of pending) if (now - p.at > 3000) { pending.delete(i); changed = true; }
    if (changed) { session.resync(); render(); }
  }, 1000);

  // ── 입력 ──
  // 숫자 입력. 고른 칸이 없거나 이미 찬 칸이면 가이드 숫자만 바꾼다
  function input(d) {
    const game = session.game;
    if (!game) return;
    if (selected === null || game.values[selected]) {
      // 고른 칸이 없거나 이미 찬 칸이면 가이드 숫자만 바꾸고 선택은 푼다
      guide = toggleGuide(guide, d);
      selected = null;
      render();
      return;
    }
    if (pending.has(selected)) return;
    if (!itemView.canSelect(selected)) return; // 아이템전: 젖은·얼어붙은·가려진 칸에는 못 넣음
    if (game.wrongBy(selected, d)) return; // 이 칸에서 누가 이미 틀린 숫자는 다시 넣을 수 없음 (메모도 안 됨)
    if (!noteMode && Date.now() < (blocked[d] ?? 0)) return; // 방금 틀린 숫자는 0.5초 동안 막음 (연타 감점 방지)
    if (noteMode) {
      notes[selected] ^= 1 << d;
      render();
      return;
    }
    if (!game.players[me.id]) return; // 구경꾼
    pending.set(selected, { d, at: Date.now() });
    guide = d;
    render();
    session.request({ type: 'try', i: selected, d });
  }

  // 칸 한 번 누르기: 고르기 (이미 고른 칸이면 해제). 숫자가 있는 칸이면 그 숫자가 가이드
  function tapCell(i) {
    if (!itemView.canSelect(i)) return;
    const v = session.game?.values[i];
    if (selected === i) selected = null;
    else {
      selected = i;
      if (v) guide = v;
    }
    render();
  }

  // 칸 두 번 누르기: 빈칸이고 가이드 숫자가 있으면 그 숫자를 넣는다
  function doubleCell(i) {
    if (!itemView.canSelect(i)) return;
    selected = i;
    if (session.game && !session.game.values[i] && guide) input(guide);
    else render();
  }
  const tapper = makeTapper(tapCell, doubleCell);

  function move(dr, dc) {
    const i = selected ?? 40;
    selected = ((Math.floor(i / 9) + dr + 9) % 9) * 9 + (((i % 9) + dc + 9) % 9);
    if (session.game?.values[selected]) guide = session.game.values[selected];
    cells[selected].focus();
    render();
  }

  $('.board').addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    if (itemView.intercept(Number(cell.dataset.i))) return; // 아이템전: 물 닦기 등 미니게임이 가져간 누르기
    tapper(Number(cell.dataset.i));
  });
  $('.pad').addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]');
    if (b) input(Number(b.dataset.d));
  });
  $('.tools').addEventListener('click', (e) => {
    const tool = e.target.closest('[data-tool]')?.dataset.tool;
    if (tool === 'notes') noteMode = !noteMode;
    if (tool === 'erase' && selected !== null) notes[selected] = 0;
    render();
  });
  $('#next').addEventListener('click', () => {
    // 같은 난이도·새 단계로 다음 판 (참가자 누구나)
    session.request({ type: 'next', stage: CoopGame.randomStage() });
  });

  function onKey(e) {
    if (dialog.open || e.altKey || e.metaKey || e.ctrlKey) return;
    if (isTypingTarget(e.target)) return; // 입력 칸·방 채팅에서 쓰는 글자는 게임에 안 씀
    if (/^[1-9]$/.test(e.key)) input(Number(e.key));
    else if (['Backspace', 'Delete', '0'].includes(e.key)) { if (selected !== null) notes[selected] = 0; render(); }
    else if (e.key === 'n' || e.key === 'N') { noteMode = !noteMode; render(); }
    else if (ARROWS[e.key]) move(...ARROWS[e.key]);
    else if (e.key === 'Escape') { selected = null; render(); }
    else return;
    e.preventDefault();
  }
  document.addEventListener('keydown', onKey);
  render();
  showGo();

  return {
    sync: () => session.refresh(), // 동기화 단추: 판정 담당의 게임 상태로 덮어쓰기
    stop() {
      clearInterval(sweeper);
      itemView.stop();
      document.removeEventListener('keydown', onKey);
      if (dialog.open) dialog.close();
      session.close();
    },
  };
}
