// 같이 하는 퀸즈 화면 (같이 하기 방 play/ 안에 들어가는 부품)
// mountQueens(root, { channel, me, level, leader, onFinish })
//   onFinish(result): 다 풀었을 때 결과를 방 화면에 알림 (판정 담당 화면에서 한 번, 그 방의 오락실 글 아래 결과 목록 — play/js/results.js)
//   channel: 이번 게임의 동기화 채널, level: 내가 시작한 사람이면 난이도(새 판을 만듦), 아니면 null
// 조작: 한 번 누르면 ✕(내 화면에만), ✕를 다시 누르면 퀸 놓기(채점), 끌면 ✕를 여러 칸에
// 누가 틀린 칸은 모두에게 그 사람 색 ✕로 보이고, 다시 누를 수 없다
import { levelOf, EMPTY, CROSS, QUEEN } from './queens.js?v=46c870ec';
import { CoopQueens, POINTS, MAX_PLAYERS } from './coop.js?v=46c870ec';
import { boardHTML, paint, attachInput } from './board-view.js?v=46c870ec';
import { esc } from '../../common/util.js?v=46c870ec';
import { createSession } from '../../common/session.js?v=46c870ec';
import { createFinisher, queensResult } from '../../play/js/results.js?v=46c870ec';
import { memberMark } from '../../common/identity.js?v=46c870ec';
import { syncPlayerChips } from '../../common/rank-list.js?v=46c870ec';

const BLOCK_MS = 500; // 틀린 뒤 이만큼 퀸 놓기를 막음 (연타로 감점이 쌓이지 않게)

export function mountQueens(root, { channel, me, level = null, leader = null, onFinish = null }) {
  let crosses = [];            // 내 ✕ 표시 (칸마다 true/false)
  const pending = new Map();   // 칸 → 시각: 채점을 기다리는 퀸
  let blockedUntil = 0;
  let boardRound = 0;          // 지금 그린 판의 판 번호
  let cells = [];
  let boardEl = null;

  root.innerHTML = `
    <div class="play coop queens">
      <p class="coop-status" id="status" role="status"></p>
      <ul class="players" id="players" aria-label="참가자 점수"></ul>
      <div class="playarea">
        <p class="go" id="go" aria-hidden="true">시작!</p>
        <p class="q-count" id="count"></p>
        <div id="board-wrap"></div>
        <p class="q-help">한 번 누르면 ✕(내 화면만) · ✕를 또 누르면 👑<br>끌면 ✕ 여러 칸 · 맞으면 +${POINTS.hit}, 틀리면 ${POINTS.miss}</p>
      </div>
    </div>
    <dialog class="done" id="result">
      <h2>완료! 👑</h2>
      <ol class="ranking" id="ranking"></ol>
      <p class="done-time" id="next-note"></p>
      <div class="done-actions"><button id="next">다음 판</button></div>
    </dialog>`;

  const $ = (sel) => root.querySelector(sel);
  const statusEl = $('#status');
  const playersEl = $('#players');
  const dialog = $('#result');

  const session = createSession({
    channel,
    me,
    Game: CoopQueens,
    leader,
    // 시작한 사람이 바로 판을 만든다 (단계는 무작위)
    create: () => (level ? CoopQueens.create(level, CoopQueens.randomStage()) : null),
    hooks: {
      onEvent: afterEvent,
      onState: (prev) => {
        const game = session.game;
        if (!prev || prev.round !== game.round) {
          newBoard();
          if (prev) showGo();
        } else {
          for (const i of pending.keys()) if (game.hasQueen(i)) pending.delete(i);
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

  // 다 풀면 결과 알리기 (판정 담당 화면에서만, 같은 판은 한 번)
  const finish = createFinisher(onFinish, () => session.amHost());

  // 판이 바뀌면(첫 판·다음 판) 판을 새로 그린다
  function newBoard() {
    const game = session.game;
    boardRound = game.round;
    crosses = Array(game.n * game.n).fill(false);
    pending.clear();
    if (dialog.open) dialog.close();
    $('#board-wrap').innerHTML = boardHTML(game.regions, game.n);
    boardEl = $('.qboard');
    cells = [...boardEl.querySelectorAll('.qcell')];
    attachInput(boardEl, {
      tap,
      dragStart: (i) => {
        const g = session.game;
        if (!g || g.hasQueen(i) || g.missedBy(i) || pending.has(i)) return null;
        return crosses[i] ? 'unmark' : 'mark';
      },
      dragOver: (i, mode) => {
        const g = session.game;
        if (!g || g.hasQueen(i) || g.missedBy(i) || pending.has(i)) return;
        crosses[i] = mode === 'mark';
        render();
      },
    });
  }

  // ── 그리기 ──
  function render() {
    const game = session.game;
    statusEl.textContent = statusText();
    statusEl.classList.toggle('bad', session.status === 'offline');
    renderPlayers();
    if (!game || game.round !== boardRound) return;
    const blocked = game.blocked();
    paint(cells, game.n, (i) => {
      const o = game.owner[i];
      const x = !o && game.missedBy(i); // 누가 틀린 칸
      return {
        mark: o ? QUEEN : x || crosses[i] ? CROSS : EMPTY,
        color: o ? game.players[o]?.color : null,
        missColor: x ? game.players[x]?.color ?? 'var(--q-bad)' : null,
        who: o ? game.players[o]?.name : x ? game.players[x]?.name : null,
        dim: !o && blocked.has(i),
        pending: !o && pending.has(i),
      };
    });
    $('#count').textContent = `👑 ${game.placed} / ${game.n}`;
  }

  function statusText() {
    const game = session.game;
    if (session.status === 'offline') return '연결이 끊겼어요. 잠시 뒤 다시 들어와 주세요.';
    if (session.status === 'connecting') return '연결하는 중…';
    if (!game) return session.lost ? '게임을 찾을 수 없어요. 대기실로 돌아가 다시 시작해 주세요.' : '게임 정보를 받는 중…';
    if (!game.players[me.id] && game.full) return `방이 가득 찼어요 (${MAX_PLAYERS}명). 구경만 할 수 있어요.`;
    const others = game.order.filter((id) => id !== me.id && session.online(id)).length;
    const watchers = session.peers.filter((p) => !game.players[p.id]).length;
    const l = levelOf(game.level);
    return `퀸즈 ${l.name} ${l.label} · ${game.round}번째 판` +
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

  // 틀렸을 때: 그 칸은 흔들리고, 같은 행·열·구역이 붉은빛으로 두 번 깜빡인다
  function shake(i) {
    const game = session.game;
    const zone = new Set([i]);
    for (let j = 0; j < game.n * game.n; j++) {
      if (Math.floor(j / game.n) === Math.floor(i / game.n) || j % game.n === i % game.n || game.regions[j] === game.regions[i]) zone.add(j);
    }
    for (const j of zone) {
      const cell = cells[j];
      cell.classList.remove('miss', 'miss-zone');
      void cell.offsetWidth; // 애니메이션 다시 시작
      cell.classList.add(j === i ? 'miss' : 'miss-zone');
    }
  }

  function showGo() {
    const go = $('#go');
    go.classList.remove('show');
    void go.offsetWidth;
    go.classList.add('show');
  }

  function showResult() {
    finish(queensResult(session.game, channel));
    if (dialog.open) return;
    boardEl?.classList.add('win');
    $('#ranking').innerHTML = session.game.ranking().map((p, k) =>
      `<li style="--c:${p.color}"><span>${['🥇', '🥈', '🥉'][k] ?? `${k + 1}.`} ${esc(p.name)}${memberMark(p)}${p.id === me.id ? ' (나)' : ''}</span><b>${p.score}점</b></li>`).join('');
    updateNext();
    setTimeout(() => { if (session.game?.done && !dialog.open) dialog.showModal(); }, 700);
  }

  function updateNext() {
    const can = !!session.game?.players[me.id]; // 참가자면 누구나
    $('#next').hidden = !can;
    $('#next-note').textContent = can ? '' : '누군가 다음 판을 시작하면 이어서 봐요.';
  }

  function afterEvent(ev) {
    const game = session.game;
    if (ev.type === 'hit') {
      pending.delete(ev.i);
      // 새 퀸 때문에 막힌 칸의 ✕는 그대로 둬도 되지만, 퀸 자리의 ✕는 지운다
      crosses[ev.i] = false;
      render();
      popScore(ev.player, POINTS.hit);
    } else if (ev.type === 'miss') {
      if (ev.player === me.id) {
        pending.delete(ev.i);
        render(); // 틀린 자리는 모두에게 내 색 ✕로 남음 (다른 사람이 틀린 칸도 그 사람 색으로)
        shake(ev.i);
        blockedUntil = Date.now() + BLOCK_MS;
        boardEl.classList.add('cool');
        setTimeout(() => boardEl?.classList.remove('cool'), BLOCK_MS);
      } else render();
      popScore(ev.player, POINTS.miss);
    } else if (ev.type === 'next') {
      newBoard();
      render();
      showGo();
    } else {
      render();
    }
    if (game.done) showResult();
  }

  // 채점이 3초 안에 안 오면(판정 담당이 나갔을 때 등) 기다리던 퀸을 지우고 상태를 다시 받는다
  const sweeper = setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [i, at] of pending) if (now - at > 3000) { pending.delete(i); changed = true; }
    if (changed) { session.resync(); render(); }
  }, 1000);

  // ── 입력 ──
  // 한 번 누르기: 빈칸 → ✕, ✕ → 퀸 놓기(채점 요청). 놓인 퀸·막힌 칸·기다리는 칸은 그대로
  function tap(i) {
    const game = session.game;
    if (!game || game.done || game.hasQueen(i) || game.missedBy(i) || pending.has(i)) return;
    if (!crosses[i]) { crosses[i] = true; render(); return; }
    if (game.blocked().has(i)) { crosses[i] = false; render(); return; } // 막힌 칸은 ✕만 껐다 켰다
    if (!game.players[me.id]) return; // 구경꾼
    if (Date.now() < blockedUntil) return; // 방금 틀렸으면 잠깐 막음
    crosses[i] = false;
    pending.set(i, Date.now());
    render();
    session.request({ type: 'try', i });
  }

  $('#next').addEventListener('click', () => {
    // 같은 난이도·새 단계로 다음 판 (참가자 누구나)
    session.request({ type: 'next', stage: CoopQueens.randomStage() });
  });

  render();
  showGo();

  return {
    sync: () => session.refresh(), // 동기화 단추: 판정 담당의 게임 상태로 덮어쓰기
    stop() {
      clearInterval(sweeper);
      if (dialog.open) dialog.close();
      session.close();
    },
  };
}

