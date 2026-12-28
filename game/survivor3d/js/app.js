// 판타지 서바이벌 3D (시험판): 규칙·창·소리는 판타지 서바이벌 것을 그대로 쓰고, 그리기와 시점만 다르다. 지금은 풀숲 한 곳
import { World, STEP } from '../../survivor/js/game.js?v=9320e38';
import { HEROES, BOSSES, MAX_LEVEL, SLOTS, GAME_SECONDS, CLASS_BONUS_TEXT } from '../../survivor/js/data.js?v=9320e38';
import { Renderer3D } from './render.js?v=9320e38';
import { VIEWS, nextView } from './camera.js?v=9320e38';
import { STAGE, clock, icon, slots, makeToast, SAY, heroGrid, openHero, statList, dealtList, sums, sumKey, Hud, Controls } from '../../survivor/js/ui.js?v=9320e38';
import { makePanels, makeSoundButtons } from '../../survivor/js/panels.js?v=9320e38';
import { guideButton, openGuide } from '../../survivor/js/guide.js?v=9320e38';
import { randomLand } from '../../survivor/js/terrain.js?v=9320e38';
import * as store from './store.js?v=9320e38';
import * as sound from '../../survivor/js/sound.js?v=9320e38';

const root = document.getElementById('sv');
root.innerHTML = STAGE; root.querySelector('.view').insertAdjacentHTML('afterend', '<canvas class="over"></canvas>'); root.insertAdjacentHTML('beforeend', '<button class="eye" data-a="view"></button>');
const $ = (s) => root.querySelector(s);
const screen = $('.screen'); const hudEl = $('.hud'); const touch = $('.touch');
const toast = makeToast($('.toast'));
const saved = store.load(); const renderer = new Renderer3D($('.view'), $('.over'), saved.view); const camera = renderer.camera; const eye = $('.eye');
const drawEye = () => { const v = VIEWS[camera.view]; eye.innerHTML = `<i>${v.icon}</i>${v.name}`; eye.setAttribute('aria-label', `시점 바꾸기 (지금 ${v.name})`); };
function turnView() { camera.set(nextView(camera.view)); drawEye(); store.save({ view: camera.view }); }
let hero = HEROES[saved.hero] ? saved.hero : 'leon';
const sounds = makeSoundButtons();
let world = null; let hud = null; let paused = false; let view = { w: 400, h: 700 };
const controls = new Controls(touch, { active: () => world?.phase === 'play' && !paused, onTouch: sound.unlock, onDouble: () => { aim(); world?.useSkill(); } });
const panels = makePanels({ screen, toast, controls, renderer });


// ───── 처음 화면 ─────
function showTitle() {
  world = null; hudEl.hidden = true; touch.hidden = true; root.classList.remove('playing');
  sound.playMusic('title'); sound.hush(false);
  drawTitle();
}
function drawTitle() {
  const { best } = store.load(); const b = best[hero];
  screen.innerHTML = `
  <div class="menu">
    <header><a class="round" href="../" aria-label="게임 목록으로">‹</a><h1>판타지 서바이벌 3D</h1><span class="sounds">${sounds.html()}</span></header>
    <p class="test">🧪 <b>시험판</b>이에요. 풀숲 한 곳에서 혼자 하기만 돼요. 오른쪽 위 단추(컴퓨터는 V)로 시점을 바꿔 보세요: 🦅 위에서 → 🏃 등 뒤에서 → 👁️ 일인칭</p>
    <p class="lead">15분 동안 몰려오는 괴물을 버티고 밤의 군주를 쓰러뜨리세요</p>
    ${guideButton()}
    ${heroGrid(hero, best, `<p class="best">${b ? `최고 기록 ${b.win ? '👑 승리 ' : ''}${clock(b.time)} · 레벨 ${b.level} · ${b.kills.toLocaleString()}마리` : '아직 기록이 없어요'}</p>`)}
    <button class="cta" data-a="start">시작하기</button>
    <details><summary>하는 법</summary><ul>
      <li>화면 아무 곳이나 누른 채 끌면 움직여요 (컴퓨터는 방향키나 WASD)</li>
      <li>등 뒤·일인칭에서는 위로 밀면 앞으로 가고, 옆으로 밀면 그쪽으로 돌아요. 달리면서 다른 손가락으로 끌면(컴퓨터는 마우스 오른쪽 단추, Q·E) 둘러볼 수 있어요. 안 보이는 쪽에서 괴물이 다가오면 화면 가장자리가 붉어져요</li>
      <li><b>더블 클릭</b>(두 번 빠르게 누르기, 컴퓨터는 스페이스도)하면 달리던 방향으로 그 캐릭터의 기술을 써요. 조이스틱 테두리의 초록 게이지가 다 차면 다시 쓸 수 있어요 (30초)</li>
      <li>공격은 저절로 나가요. 보석을 주워 레벨을 올리고 무기나 아이템을 하나 고르세요</li>
      <li>무기는 전사·도적·마법사 계열이 있어요. 내 직업과 같은 계열이면 더 세요 (${CLASS_BONUS_TEXT})</li>
      <li>무기 ${SLOTS}개, 아이템 ${SLOTS}개까지 들 수 있어요</li>
      <li>무기를 레벨 ${MAX_LEVEL}까지 키우고 짝이 되는 아이템을 들고 상자를 열면 무기가 진화해요. 짝 아이템은 무기에 합쳐져 효과만 남고, 빈 칸에는 새 무기나 아이템을 더 넣을 수 있어요</li>
      <li><b>합체</b>: 서로 어울리는 무기 둘을 모두 레벨 ${MAX_LEVEL}까지 키우고 상자를 열면 하나로 합쳐져 더 세지고 칸이 하나 비어요. 고르는 창의 🔗가 합쳐지는 무기예요</li>
      <li>나무와 상자를 부수면 체력·보석·자석이 나올 수 있어요. 벽 뒤에서는 날아오는 탄이 막혀요. 보스는 모두 부수며 지나가요</li>
      <li>레벨이 오를수록 괴물도 많아져요. ${BOSSES.map((x) => x.at / 60).join('·')}분에 보스가 나오고, 레벨이 높으면 그 사이에도 더 자주 나와요. 보스는 한 번에 하나만 나와요</li>
      <li>기술이 많아지면 이펙트가 옅어지고 약한 기술은 안 보여요. 안 보여도 피해는 그대로예요</li>
      <li>보스가 기술을 쓰기 전에 바닥에 표시가 차올라요. <b>검은 구름이 낀 검붉은 바닥은 맞으면 한 방에 쓰러져요</b>. 뒤로 갈수록 넓고 빨라져요. 더블 클릭 기술로 피하세요. 다 차기 전에 벗어나세요</li></ul>
    </details>
    <p class="credit">그림: Dungeon Crawl Stone Soup 타일 (CC0) · 이펙트 일부: pixelfx (MIT)</p>
  </div>`;
}

// ───── 게임 ─────
function start() {
  store.save({ hero });
  renderer.reset();
  world = new World(hero, { view, map: randomLand('tour') }); world.map = 'forest'; world.order = ['forest']; // 풀숲 한 곳만
  camera.yaw = 0; world.p.dx = 0; world.p.dy = -1; drawEye();
  sound.setHeat(0); sound.playMusic(world.map);
  paused = false; panels.close();
  hudEl.hidden = false; touch.hidden = false; root.classList.add('playing');
  hud = new Hud(hudEl);
  if (history.state?.play !== true) history.pushState({ play: true }, '');
  toast('몬스터가 몰려옵니다!');
}

function drawHud() {
  const w = world; const boss = w.enemies.find((e) => e.boss && !e.dead);
  sound.setHeat(Math.min(1, w.t / 420)); sound.playMusic(boss ? 'boss' : w.map);
  hud.draw({ xp: w.xp / w.xpNeed, level: w.level, t: w.t, kills: w.kills, boss: boss && { kind: boss.kind, ratio: boss.hp / boss.maxHp }, build: w, zone: '' }); controls.gauge(w.p.cool, w.p.charges);
}

const showChoice = () => panels.choice(world.p, world.level - world.pendingLevels + 1);

function pause() {
  if (!world || paused || world.phase !== 'play') return;
  paused = true;
  panels.open(`<h2>잠깐 멈춤</h2><div class="mine">${slots(world, 28, true)}</div>${statList(world.p.hp, world.stats)}
    <button class="cta" data-a="resume">이어서 하기</button>${guideButton()}
    <div class="row">${sounds.html()}<button class="ghost" data-a="quit">그만하기</button></div>`);
}
function resume() { paused = false; panels.close(); }

function showResult() {
  const w = world; const win = w.phase === 'win';
  sound.playMusic(null);
  const { record, ok } = store.finish(hero, { time: Math.floor(w.t), kills: w.kills, level: w.level, win });
  panels.open(`<h2 class="${win ? 'win' : 'lose'}">${win ? '아침이 밝았어요!' : '쓰러졌어요'}</h2>
    <p class="sub">${win ? '밤의 군주를 쓰러뜨렸어요' : w.t >= GAME_SECONDS ? '밤의 군주까지 만났어요. 조금만 더!' : '다음에는 더 오래 버틸 수 있어요'}${record ? ' · <b>새 최고 기록!</b>' : ''}</p>
    <div class="score"><div>${icon(`${hero}0`, 64)}</div><dl><div><dt>버틴 시간</dt><dd>${clock(w.t)}</dd></div><div><dt>레벨</dt><dd>${w.level}</dd></div><div><dt>쓰러뜨린 몬스터</dt><dd>${w.kills.toLocaleString()}</dd></div></dl></div>
    ${sums(w.p.sum, true)}${sumKey(false, true)}
    ${dealtList(w.weapons)}
    <button class="cta" data-a="start">다시 하기</button><button class="ghost" data-a="title">캐릭터 고르기</button>`);
  if (!ok) toast('기록을 저장하지 못했어요');
}

const tap = (e) => panels.settled(e?.detail === 0 ? 120 : 350); // 키보드는 조금 빨리
eye.addEventListener('click', () => { if (world) turnView(); }); screen.addEventListener('click', act); hudEl.addEventListener('click', act);
function act(ev) {
  const b = ev.target.closest('button'); if (!b) return;
  sound.unlock(); // 휴대폰은 누른 다음부터 소리를 낼 수 있다
  if (sounds.click(b)) return;
  if (b.dataset.a === 'guide') { openGuide(root); return; }
  if (b.dataset.hero) { if (hero !== b.dataset.hero) { hero = b.dataset.hero; openHero(screen, hero, drawTitle, 84); } return; } // 84 = 아래에 떠 있는 시작하기 단추
  if (b.dataset.pick !== undefined) { if (tap(ev)) pick(Number(b.dataset.pick)); return; }
  switch (b.dataset.a) {
    case 'start': if (!world || tap(ev)) start(); break;
    case 'pause': pause(); break;
    case 'resume': resume(); break;
    case 'quit': case 'title': leave(); break;
    case 'reroll': if (tap(ev) && world.reroll()) showChoice(); break;
    case 'close-chest': if (tap(ev)) { world.closeChest(); showChoice(); } break;
    default:
  }
}
function pick(i) { if (world?.phase === 'levelup' && world.choose(i)) showChoice(); }

// 뒤로 가기: 게임 중이면 멈춤 창, 끝났으면 캐릭터 고르기
function leave() { if (history.state?.play) { leaving = true; history.back(); } else showTitle(); }
let leaving = false;
addEventListener('popstate', () => {
  if (leaving || !world || world.phase === 'over' || world.phase === 'win') { leaving = false; showTitle(); return; }
  history.pushState({ play: true }, '');
  pause();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

addEventListener('keydown', (e) => {
  if (!world || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^(Digit|Numpad)[1-4]$/.test(e.code) && world.phase === 'levelup') { if (tap({ detail: 0 })) pick(Number(e.code.slice(-1)) - 1); }
  else if (e.code === 'KeyV' && !e.repeat) turnView();
  else if (e.code === 'Escape' || e.code === 'KeyP') { if (paused) resume(); else pause(); }
  else if ((e.code === 'Enter' || e.code === 'Space') && world.phase === 'chest') { e.preventDefault(); if (tap({ detail: 0 })) { world.closeChest(); showChoice(); } }
});

// ───── 둘러보기: 달리는 손가락 말고 다른 손가락, 마우스 오른쪽 단추, Q·E ─────
const held = new Set(); addEventListener('keydown', (e) => held.add(e.code)); addEventListener('keyup', (e) => held.delete(e.code)); addEventListener('blur', () => held.clear());
let drag = null;
touch.addEventListener('pointerdown', (e) => { if (e.button === 2 || controls.finger?.id !== e.pointerId) { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; if (e.button === 2 && controls.finger?.id === e.pointerId) controls.drop(); } });
touch.addEventListener('pointermove', (e) => { if (drag?.id !== e.pointerId) return; camera.look((e.clientX - drag.x) * 0.007, (e.clientY - drag.y) * 0.004); drag.x = e.clientX; drag.y = e.clientY; });
for (const t of ['pointerup', 'pointercancel']) touch.addEventListener(t, (e) => { if (drag?.id === e.pointerId) drag = null; });
/** 멈춰 선 채 기술을 쓰면 바라보는 쪽으로 */
function aim() { const p = world?.p; if (!p || !camera.turning || p.moving) return; const d = camera.steer({ x: 0, y: -1 }); p.dx = d.x; p.dy = d.y; }

// ───── 돌리기 ─────
function resize() { view = renderer.resize(innerWidth, innerHeight); if (world) world.view = view; }
addEventListener('resize', resize);
let before = 0; let rest = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - before) / 1000); before = now;
  if (!world) return;
  const live = world.phase === 'play' && !paused;
  if (live) {
    rest = Math.min(rest + dt, STEP * 4); // 느린 기기에서는 건너뛰지 않고 느려진다
    while (rest >= STEP && world.phase === 'play') { world.update(camera.steer(controls.read())); rest -= STEP; }
    const events = world.events; world.events = [];
    renderer.take(events);
    for (const e of events) {
      sound.playEvent(e);
      if (SAY[e.type]) toast(...SAY[e.type](e));
    }
    drawHud();
    if (world.phase === 'levelup' || world.phase === 'chest') showChoice();
    else if (world.phase === 'over' || world.phase === 'win') showResult();
  }
  panels.tick();
  renderer.weapons = world.weapons; if (live && camera.turning) camera.look((held.has('KeyE') - held.has('KeyQ')) * dt * 2.2, 0); renderer.draw(world, live ? dt : 0, live || world.phase === 'chest' ? dt : 0, live ? controls.read() : { x: 0, y: 0 });
}

resize();
if (history.state?.play) history.replaceState(null, ''); // 게임 중 새로고침
showTitle();
renderer.load().then(() => requestAnimationFrame((t) => { before = t; frame(t); }), (e) => {
  screen.innerHTML = `<div class="menu"><p class="lead">${e?.message === 'no-webgl2' ? '이 브라우저에서는 3D를 그릴 수 없어요. 다른 브라우저로 열어 주세요' : '그림을 불러오지 못했어요. 연결을 확인하고 새로고침해 주세요'}</p><a class="ghost" href="../survivor/">판타지 서바이벌 하러 가기</a></div>`;
});
// 화면 시험용 (?local)
if (new URLSearchParams(location.search).has('local')) window.__survivor = { get world() { return world; }, renderer, sound };
