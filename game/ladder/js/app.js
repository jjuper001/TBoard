// 사다리 게임 화면
//   ''            처음: 혼자 하기 / 같이 하기
//   '#solo'       혼자 하기: 이름·결과 정하기 → 사다리 → 공개
//   같이 하기는 통합 방(../play/)에서 (예전 주소 '#coop', '#room-…'은 그쪽으로 보냄)
import {
  makeLadder, shuffleResults, MIN_LANES, MAX_LANES, RESULT_MAX, DEFAULT_LANES, defaultResults, numberWins, fitResults,
} from './ladder.js?v=14364a4';
import { drawBoard, pickResult } from './board.js?v=14364a4';
import { COLORS, MAX_PLAYERS, NAME_MAX, esc, cleanText } from '../../common/util.js?v=14364a4';

const app = document.getElementById('app');
const SOLO_KEY = 'tgame-ladder-solo';
let active = null;


function route() {
  active?.stop?.();
  active = null;
  const [key, n] = location.hash.slice(1).split('-');
  if (key === 'solo') active = showSolo();
  else if (key === 'coop' || key === 'room') location.replace('../play/' + location.search);
  else showHome();
  scrollTo(0, 0);
}

function header(title, back, side = '<span></span>') {
  return `<header class="bar"><a class="back" href="${back}" aria-label="뒤로">‹</a><h1>${title}</h1>${side}</header>`;
}

// ── 처음 화면 ──
function showHome() {
  app.innerHTML = `
    ${header('사다리 타기', '../')}
    <main class="home">
      <div class="hero" aria-hidden="true">
        <svg viewBox="0 0 300 120"><g>
          <line x1="40" y1="0" x2="40" y2="120"/><line x1="110" y1="0" x2="110" y2="120"/>
          <line x1="190" y1="0" x2="190" y2="120"/><line x1="260" y1="0" x2="260" y2="120"/>
          <line x1="40" y1="30" x2="110" y2="30"/><line x1="190" y1="22" x2="260" y2="22"/>
          <line x1="110" y1="60" x2="190" y2="60"/><line x1="40" y1="88" x2="110" y2="88"/><line x1="190" y1="96" x2="260" y2="96"/>
        </g><polyline class="hero-path" points="110,0 110,30 40,30 40,88 110,88 110,120"/></svg>
      </div>
      <a class="mode-card" href="#solo"><span class="emoji" aria-hidden="true">🙋</span><span><b>혼자 하기</b><small>이름과 결과를 적고 한 화면에서 사다리 타기</small></span></a>
      <a class="mode-card" href="../play/"><span class="emoji" aria-hidden="true">👥</span><span><b>같이 하기</b><small>링크로 친구를 불러 각자 자리를 고르고 같이 공개 · 최대 ${MAX_PLAYERS}명</small></span></a>
    </main>`;
}

// ── 혼자 하기 ──
function loadSolo() {
  try {
    const s = JSON.parse(localStorage.getItem(SOLO_KEY));
    if (s && Number.isInteger(s.lanes) && s.lanes >= MIN_LANES && s.lanes <= MAX_LANES) return s;
  } catch {}
  return { lanes: DEFAULT_LANES, names: [], results: defaultResults(DEFAULT_LANES) };
}
function saveSolo(s) { try { localStorage.setItem(SOLO_KEY, JSON.stringify(s)); } catch {} }

function showSolo() {
  const s = loadSolo();
  drawSoloSetup(s);
  return null;
}

function drawSoloSetup(s) {
  const rows = Array.from({ length: s.lanes }, (_, i) => `
    <li style="--c:${COLORS[i % COLORS.length]}">
      <span class="num">${i + 1}</span>
      <input data-name="${i}" maxlength="${NAME_MAX}" placeholder="참가자 ${i + 1}" value="${esc(s.names[i] ?? '')}" aria-label="${i + 1}번 이름">
      <button class="rbtn" data-result="${i}" aria-label="${i + 1}번 결과 바꾸기">${esc(s.results[i] ?? '꽝')}</button>
    </li>`).join('');
  app.innerHTML = `
    ${header('혼자 하기', '#')}
    <main class="setup">
      <div class="stepper" aria-label="인원">
        <span>인원</span>
        <button data-step="-1" aria-label="한 명 빼기">−</button>
        <b>${s.lanes}명</b>
        <button data-step="1" aria-label="한 명 더하기">+</button>
      </div>
      <p class="hint">이름을 적고, 결과 칸을 눌러 당첨 · 꽝 · 직접 입력 중에 골라요. 결과는 사다리로 섞여요.</p>
      <div class="cols-head"><span></span><span>이름</span><span>결과</span></div>
      <ol class="solo-list">${rows}</ol>
      <button class="primary big" id="go">사다리 만들기</button>
    </main>`;
  const read = () => {
    s.names = [...app.querySelectorAll('[data-name]')].map((el) => el.value);
  };
  app.querySelector('.solo-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-result]');
    if (!b) return;
    const i = Number(b.dataset.result);
    const picked = await pickResult(`${i + 1}번 결과`, s.results[i]);
    if (picked === null) return;
    read();
    s.results[i] = picked;
    s.results = numberWins(s.results);
    saveSolo(s);
    drawSoloSetup(s);
  });
  app.querySelector('.stepper').addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    read();
    const lanes = Math.max(MIN_LANES, Math.min(MAX_LANES, s.lanes + Number(b.dataset.step)));
    if (lanes === s.lanes) return;
    s.results = fitResults(s.results, lanes);
    s.lanes = lanes;
    saveSolo(s);
    drawSoloSetup(s);
  });
  app.querySelector('#go').addEventListener('click', () => {
    read();
    saveSolo(s);
    drawSoloPlay(s, Math.floor(Math.random() * 2 ** 32));
  });
}

function drawSoloPlay(s, seed) {
  const names = Array.from({ length: s.lanes }, (_, i) => cleanText(s.names[i], NAME_MAX) ?? `참가자 ${i + 1}`);
  // 결과(당첨·꽝)는 사다리를 만들 때마다 무작위로 섞는다
  const results = shuffleResults(Array.from({ length: s.lanes }, (_, i) => cleanText(s.results[i], RESULT_MAX) ?? '꽝'), seed);
  const ladder = makeLadder(s.lanes, seed);
  const ends = Array(s.lanes).fill(null); // 출발점 → 도착점 (공개된 것만)
  app.innerHTML = `
    ${header('사다리 타기', '#solo')}
    <main class="play">
      <p class="hint">위의 이름을 누르면 그 사람이 내려가요.</p>
      <div id="board"></div>
      <div class="actions">
        <div class="reveal-btns">
          <button id="one" class="primary big">결과 보기</button>
          <button id="all" class="primary big">동시 보기</button>
        </div>
        <button id="shuffle">다시 그리기</button>
        <button id="edit">고치기</button>
      </div>
      <ol class="summary" id="summary" hidden></ol>
    </main>`;
  const board = drawBoard(app.querySelector('#board'), {
    lanes: s.lanes,
    ladder,
    top: names.map((n, i) => ({ html: esc(n), color: COLORS[i % COLORS.length] })),
    bottom: results.map((r) => ({ html: `<span class="rlabel">${esc(r)}</span><span class="who"></span>` })),
    onTop: (lane) => reveal(lane),
  });
  async function reveal(lane) {
    const end = await board.drawPath(lane, COLORS[lane % COLORS.length], true, names[lane]);
    if (ends[lane] !== null) return;
    ends[lane] = end;
    addWho(end, names[lane], COLORS[lane % COLORS.length]);
    if (ends.every((x) => x !== null)) showSummary();
  }
  function addWho(end, name, color) {
    const who = app.querySelector(`.lresult[data-lane="${end}"] .who`);
    if (who) who.innerHTML = `<span style="color:${color}">${esc(name)}</span>`;
  }
  function showSummary() {
    const el = app.querySelector('#summary');
    el.innerHTML = names.map((n, i) => `<li style="--c:${COLORS[i % COLORS.length]}"><span>${esc(n)}</span><b>${esc(results[ends[i]])}</b></li>`).join('');
    el.hidden = false;
  }
  // 결과 보기: 남은 사람을 무작위 순서로 한 명씩 (다 내려가면 0.5초 뒤 다음 사람, 모두 내려갈 때까지)
  // 동시 보기: 남은 사람 모두 한꺼번에
  const left = () => names.map((_, i) => i).filter((i) => !board.drawn.has(i));
  let running = false;
  app.querySelector('#one').addEventListener('click', async () => {
    if (running) return;
    running = true;
    const order = left();
    for (let i = order.length - 1; i > 0; i--) { // 고르게 섞기
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (const lane of order) {
      if (!app.querySelector('#one')) break; // 다른 화면으로 나감
      if (board.drawn.has(lane)) continue; // 그사이 이름을 눌러 이미 내려감
      await reveal(lane);
      await new Promise((r) => setTimeout(r, 500));
    }
    running = false;
  });
  app.querySelector('#all').addEventListener('click', () => left().forEach((i) => reveal(i)));
  // 다시 그리기: 아직 아무도 내려가지 않았을 때만 (한 명이라도 내려가면 버튼 숨김)
  const redrawBtn = app.querySelector('#shuffle');
  redrawBtn.addEventListener('click', () => drawSoloPlay(s, Math.floor(Math.random() * 2 ** 32)));
  app.querySelector('.ltop').addEventListener('click', () => { redrawBtn.hidden = true; });
  app.querySelector('#one').addEventListener('click', () => { redrawBtn.hidden = true; });
  app.querySelector('#all').addEventListener('click', () => { redrawBtn.hidden = true; });
  app.querySelector('#edit').addEventListener('click', () => drawSoloSetup(s));
}

addEventListener('hashchange', route);
route();
