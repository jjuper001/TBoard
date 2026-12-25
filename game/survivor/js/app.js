// 밤의 생존자 혼자 하기 화면: 캐릭터 고르기 → 게임(레벨 업·상자·멈춤) → 결과
import { World, STEP } from './game.js?v=deca080';
import { HEROES, BOSSES, MAX_LEVEL, SLOTS, GAME_SECONDS } from './data.js?v=deca080';
import { Renderer } from './render.js?v=deca080';
import { STAGE, clock, icon, slots, makeToast, heroGrid, heroInfo, pairList, levelUpPanel, chestPanel, statList, dealtList, Hud, Controls } from './ui.js?v=deca080';
import * as store from './storage.js?v=deca080';
import * as sound from './sound.js?v=deca080';

const root = document.getElementById('sv');
root.innerHTML = STAGE;
const $ = (s) => root.querySelector(s);
const screen = $('.screen'); const hudEl = $('.hud'); const touch = $('.touch');
const renderer = new Renderer($('.view'));
const toast = makeToast($('.toast'));
const saved = store.load();
let hero = HEROES[saved.hero] ? saved.hero : 'leon';
let soundOn = saved.sound; let musicOn = saved.music;
sound.setSound(soundOn); sound.setMusic(musicOn);
let world = null; let hud = null; let paused = false; let shownAt = 0; let view = { w: 400, h: 700 };
const controls = new Controls(touch, { active: () => world?.phase === 'play' && !paused, onTouch: sound.unlock });

const soundButton = () => `<button class="round" data-a="sound" aria-label="효과음 ${soundOn ? '끄기' : '켜기'}">${soundOn ? '🔊' : '🔇'}</button>`;
const musicButton = () => `<button class="round${musicOn ? '' : ' off'}" data-a="music" aria-label="배경음악 ${musicOn ? '끄기' : '켜기'}">🎵</button>`;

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
    <header><a class="round" href="../" aria-label="게임 목록으로">‹</a><h1>밤의 생존자</h1><span class="sounds">${musicButton()}${soundButton()}</span></header>
    <p class="lead">15분 동안 몰려오는 괴물을 버티고 밤의 군주를 쓰러뜨리세요</p>
    ${heroGrid(hero, best)}
    ${heroInfo(hero, `<p class="best">${b ? `최고 기록 ${b.win ? '👑 승리 ' : ''}${clock(b.time)} · 레벨 ${b.level} · ${b.kills.toLocaleString()}마리` : '아직 기록이 없어요'}</p>`)}
    <button class="cta" data-a="start">시작하기</button>
    <a class="ghost together" href="../play/">👥 친구와 같이 하기 (2~4명)</a>
    <details><summary>하는 법</summary><ul>
      <li>화면 아무 곳이나 누른 채 끌면 움직여요 (컴퓨터는 방향키나 WASD)</li>
      <li>공격은 저절로 나가요. 보석을 주워 레벨을 올리고 무기나 아이템을 하나 고르세요</li>
      <li>무기 ${SLOTS}개, 아이템 ${SLOTS}개까지 들 수 있어요</li>
      <li>무기를 레벨 ${MAX_LEVEL}까지 키우고 짝이 되는 아이템을 들고 상자를 열면 무기가 진화해요</li>
      <li>레벨이 오를수록 괴물도 많아져요. ${BOSSES.map((x) => x.at / 60).join('·')}분에 보스가 나와요</li></ul>
      <h2>무기와 짝 아이템</h2>${pairList()}
    </details>
    <p class="credit">그림: Dungeon Crawl Stone Soup 타일 (CC0)</p>
  </div>`;
}

// ───── 게임 ─────
function start() {
  sound.setHeat(0); sound.playMusic('battle'); sound.hush(false);
  store.save({ hero });
  renderer.reset();
  world = new World(hero, { view });
  paused = false; controls.reset();
  screen.innerHTML = ''; hudEl.hidden = false; touch.hidden = false; root.classList.add('playing');
  hud = new Hud(hudEl);
  if (history.state?.play !== true) history.pushState({ play: true }, '');
  toast('몬스터가 몰려옵니다!');
}

function drawHud() {
  const w = world; const boss = w.enemies.find((e) => e.boss && !e.dead);
  sound.setHeat(Math.min(1, w.t / 420)); sound.playMusic(boss ? 'boss' : 'battle');
  hud.draw({ xp: w.xp / w.xpNeed, level: w.level, t: w.t, kills: w.kills, boss: boss && { kind: boss.kind, ratio: boss.hp / boss.maxHp }, build: w });
}

function openPanel(html) { toast.hide(); screen.innerHTML = `<div class="shade"><div class="panel">${html}</div></div>`; shownAt = performance.now(); controls.reset(); sound.hush(true); }
const showLevelUp = () => openPanel(levelUpPanel(world.p, world.level - world.pendingLevels + 1));
const showChest = () => openPanel(chestPanel(world.p));

function pause() {
  if (!world || paused || world.phase !== 'play') return;
  paused = true;
  openPanel(`<h2>잠깐 멈춤</h2><div class="mine">${slots(world, 28, true)}</div>${statList(world.p.hp, world.stats)}
    <button class="cta" data-a="resume">이어서 하기</button>
    <div class="row">${musicButton()}${soundButton()}<button class="ghost" data-a="quit">그만하기</button></div>`);
}
function resume() { paused = false; sound.hush(false); screen.innerHTML = ''; controls.reset(); }

function showResult() {
  const w = world; const win = w.phase === 'win';
  sound.playMusic(null);
  const { record, ok } = store.finish(hero, { time: Math.floor(w.t), kills: w.kills, level: w.level, win });
  openPanel(`<h2 class="${win ? 'win' : 'lose'}">${win ? '아침이 밝았어요!' : '쓰러졌어요'}</h2>
    <p class="sub">${win ? '밤의 군주를 쓰러뜨렸어요' : w.t >= GAME_SECONDS ? '밤의 군주까지 만났어요. 조금만 더!' : '다음에는 더 오래 버틸 수 있어요'}${record ? ' · <b>새 최고 기록!</b>' : ''}</p>
    <div class="score"><div>${icon(`${hero}0`, 64)}</div><dl><div><dt>버틴 시간</dt><dd>${clock(w.t)}</dd></div><div><dt>레벨</dt><dd>${w.level}</dd></div><div><dt>쓰러뜨린 몬스터</dt><dd>${w.kills.toLocaleString()}</dd></div></dl></div>
    ${dealtList(w.weapons)}
    <button class="cta" data-a="start">다시 하기</button><button class="ghost" data-a="title">캐릭터 고르기</button>`);
  if (!ok) toast('기록을 저장하지 못했어요');
}

const tap = (e) => performance.now() - shownAt > (e?.detail === 0 ? 120 : 350); // 움직이던 손가락이 바로 고르지 않게
screen.addEventListener('click', act); hudEl.addEventListener('click', act);
function act(ev) {
  const b = ev.target.closest('button'); if (!b) return;
  sound.unlock(); // 휴대폰은 누른 다음부터 소리를 낼 수 있다
  if (b.dataset.hero) { hero = b.dataset.hero; const y = scrollY; drawTitle(); scrollTo(0, y); $(`[data-hero="${hero}"]`).focus({ preventScroll: true }); return; }
  if (b.dataset.pick !== undefined) { if (tap(ev)) pick(Number(b.dataset.pick)); return; }
  switch (b.dataset.a) {
    case 'start': if (!world || tap(ev)) start(); break;
    case 'pause': pause(); break;
    case 'resume': resume(); break;
    case 'quit': case 'title': leave(); break;
    case 'reroll': if (tap(ev) && world.reroll()) showLevelUp(); break;
    case 'close-chest': if (tap(ev)) { world.closeChest(); afterChoice(); } break;
    case 'sound': soundOn = !soundOn; sound.setSound(soundOn); store.save({ sound: soundOn }); b.outerHTML = soundButton(); break;
    case 'music': musicOn = !musicOn; sound.setMusic(musicOn); store.save({ music: musicOn }); b.outerHTML = musicButton(); break;
    default:
  }
}
function pick(i) { if (world?.phase === 'levelup' && world.choose(i)) afterChoice(); }
function afterChoice() {
  if (world.phase === 'levelup') showLevelUp(); else if (world.phase === 'chest') showChest(); else resume();
}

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
  else if (e.code === 'Escape' || e.code === 'KeyP') { if (paused) resume(); else pause(); }
  else if ((e.code === 'Enter' || e.code === 'Space') && world.phase === 'chest') { e.preventDefault(); if (tap({ detail: 0 })) { world.closeChest(); afterChoice(); } }
});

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
    while (rest >= STEP && world.phase === 'play') { world.update(controls.read()); rest -= STEP; }
    const events = world.events; world.events = [];
    renderer.take(events);
    for (const e of events) {
      if (e.type === 'sfx') sound.play(e.name); else sound.play(e.type);
      if (e.type === 'boss') toast(`⚠️ ${e.name} 등장!`, true);
      else if (e.type === 'swarm') toast(e.text);
    }
    drawHud();
    if (world.phase === 'levelup') showLevelUp(); else if (world.phase === 'chest') showChest();
    else if (world.phase === 'over' || world.phase === 'win') showResult();
  }
  renderer.draw(world, live ? dt : 0);
}

resize();
if (history.state?.play) history.replaceState(null, ''); // 게임 중 새로고침
showTitle();
renderer.load().then(() => requestAnimationFrame((t) => { before = t; frame(t); }), () => {
  screen.innerHTML = '<div class="menu"><p class="lead">그림을 불러오지 못했어요. 연결을 확인하고 새로고침해 주세요</p></div>';
});
// 화면 시험용 (?local)
if (new URLSearchParams(location.search).has('local')) window.__survivor = { get world() { return world; }, renderer, sound };
