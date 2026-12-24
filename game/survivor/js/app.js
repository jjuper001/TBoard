// 밤의 생존자 화면: 캐릭터 고르기 → 게임(HUD·레벨 업·상자·멈춤) → 결과
import { World, STEP } from './game.js?v=1515bc6';
import { HEROES, WEAPONS, PASSIVES, BOSSES, MAX_LEVEL, SLOTS, GAME_SECONDS, xpFor, statText } from './data.js?v=1515bc6';
import { ATLAS, ATLAS_SIZE } from './atlas.js?v=1515bc6';
import { Renderer, ATLAS_URL } from './render.js?v=1515bc6';
import * as store from './storage.js?v=1515bc6';
import * as sound from './sound.js?v=1515bc6';

const $ = (s) => document.querySelector(s);
const screen = $('#screen'); const hud = $('#hud'); const touch = $('#touch'); const stick = $('#stick');
const renderer = new Renderer($('#view'));
const saved = store.load();
let hero = HEROES[saved.hero] ? saved.hero : 'leon';
let soundOn = saved.sound; let musicOn = saved.music;
sound.setSound(soundOn); sound.setMusic(musicOn);
let world = null; let paused = false; let input = { x: 0, y: 0 }; let shownAt = 0; let view = { w: 400, h: 700 };

const clock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
/** 그림 한 칸을 글자처럼 넣는다 */
function icon(name, size = 32) {
  const [x, y, w, h] = ATLAS[name]; const k = size / Math.max(w, h);
  return `<i class="ico" style="width:${size}px;height:${size}px;background:url('${ATLAS_URL}') -${x * k}px -${y * k}px / ${ATLAS_SIZE[0] * k}px ${ATLAS_SIZE[1] * k}px"></i>`;
}
let toastTimer;
function toast(text, big) {
  const t = $('#toast'); t.textContent = text; t.className = big ? 'show big' : 'show';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, big ? 2600 : 1700);
}
const soundButton = () => `<button class="round" data-a="sound" aria-label="효과음 ${soundOn ? '끄기' : '켜기'}">${soundOn ? '🔊' : '🔇'}</button>`;
const musicButton = () => `<button class="round${musicOn ? '' : ' off'}" data-a="music" aria-label="배경음악 ${musicOn ? '끄기' : '켜기'}">🎵</button>`;

// ───── 처음 화면 ─────
function showTitle() {
  world = null; hud.hidden = true; touch.hidden = true; document.body.className = 'title';
  sound.playMusic('title'); sound.hush(false);
  drawTitle();
}
function drawTitle() {
  const { best } = store.load(); const h = HEROES[hero]; const w = WEAPONS[h.weapon]; const b = best[hero];
  screen.innerHTML = `
  <div class="menu">
    <header><a class="round" href="../" aria-label="게임 목록으로">‹</a><h1>밤의 생존자</h1><span class="sounds">${musicButton()}${soundButton()}</span></header>
    <p class="lead">15분 동안 몰려오는 괴물을 버티고 밤의 군주를 쓰러뜨리세요</p>
    <div class="heroes" role="radiogroup" aria-label="캐릭터">
      ${Object.entries(HEROES).map(([id, x]) => `<button role="radio" aria-checked="${id === hero}" data-hero="${id}" class="hero${id === hero ? ' on' : ''}">
        ${best[id]?.win ? '<em title="이긴 캐릭터">👑</em>' : ''}${icon(`${id}0`, 56)}<b>${x.name}</b></button>`).join('')}
    </div>
    <section class="info">
      <div class="who">${icon(`${hero}0`, 88)}<div><b>${h.name}</b><small>${h.job}</small>
        <ul>${Object.entries(h.bonus).map(([k, v]) => `<li class="${(k === 'cooldown' ? v < 0 : v > 0) ? 'up' : 'down'}">${statText(k, v)}</li>`).join('')}</ul></div></div>
      <div class="arm">${icon(h.weapon, 40)}<div><b>${w.name}</b><small>${w.desc}</small></div></div>
      <p class="best">${b ? `최고 기록 ${b.win ? '👑 승리 ' : ''}${clock(b.time)} · 레벨 ${b.level} · ${b.kills.toLocaleString()}마리` : '아직 기록이 없어요'}</p>
    </section>
    <button class="go" data-a="start">시작하기</button>
    <details><summary>하는 법</summary><ul>
      <li>화면 아무 곳이나 누른 채 끌면 움직여요 (컴퓨터는 방향키나 WASD)</li>
      <li>공격은 저절로 나가요. 보석을 주워 레벨을 올리고 무기나 아이템을 하나 고르세요</li>
      <li>무기 ${SLOTS}개, 아이템 ${SLOTS}개까지 들 수 있어요</li>
      <li>무기를 레벨 ${MAX_LEVEL}까지 키우고 짝이 되는 아이템을 들고 상자를 열면 무기가 진화해요</li>
      <li>레벨이 오를수록 괴물도 많아져요. ${BOSSES.map((x) => x.at / 60).join('·')}분에 보스가 나와요</li></ul>
      <h2>무기와 짝 아이템</h2>
      <ul class="pairs">${Object.entries(WEAPONS).map(([id, x]) => `<li>${icon(id, 26)}<span>+</span>${icon(`p_${x.pair}`, 26)}<span>→</span>${icon(`${id}2`, 26)}<small>${x.name} + ${PASSIVES[x.pair].name} = <b>${x.evo.name}</b></small></li>`).join('')}</ul>
    </details>
    <p class="credit">그림: Dungeon Crawl Stone Soup 타일 (CC0)</p>
  </div>`;
}

// ───── 게임 ─────
function start() {
  sound.setHeat(0); sound.playMusic('battle'); sound.hush(false);
  sound.unlock();
  store.save({ hero });
  renderer.reset();
  world = new World(hero, { view });
  paused = false; input = { x: 0, y: 0 }; keys.clear(); dropStick();
  screen.innerHTML = ''; hud.hidden = false; touch.hidden = false; document.body.className = 'playing';
  hud.innerHTML = `<div class="xp"><i></i><b></b></div>
    <div class="top"><span class="kills"></span><span class="time"></span><button class="round" data-a="pause" aria-label="잠깐 멈추기">⏸</button></div>
    <div class="slots"></div><div class="boss" hidden><b></b><div><i></i></div></div>`;
  slotKey = '';
  if (history.state?.play !== true) history.pushState({ play: true }, '');
  toast('몬스터가 몰려옵니다!');
}

let slotKey = '';
function drawHud() {
  const w = world;
  hud.querySelector('.xp i').style.width = `${Math.min(100, (w.xp / xpFor(w.level)) * 100)}%`;
  hud.querySelector('.xp b').textContent = `레벨 ${w.level}`;
  hud.querySelector('.time').textContent = clock(w.t);
  hud.querySelector('.kills').textContent = `💀 ${w.kills.toLocaleString()}`;
  const key = JSON.stringify([w.weapons.map((x) => [x.id, x.level, x.evolved]), w.passives]);
  if (key !== slotKey) { slotKey = key; hud.querySelector('.slots').innerHTML = slots(22); }
  const boss = w.enemies.find((e) => e.boss && !e.dead);
  sound.setHeat(Math.min(1, w.t / 420)); sound.playMusic(boss ? 'boss' : 'battle'); const bar = hud.querySelector('.boss');
  bar.hidden = !boss;
  if (boss) { bar.querySelector('b').textContent = boss.name; bar.querySelector('i').style.width = `${(boss.hp / boss.maxHp) * 100}%`; }
}
function slots(size, levels) {
  const cell = (name, lv, evo) => `<span class="slot${evo ? ' evo' : ''}">${name ? icon(name, size) : ''}${name && levels ? `<em>${evo ? '진화' : lv}</em>` : ''}</span>`;
  const row = (list, f) => `<div>${Array.from({ length: SLOTS }, (_, i) => (list[i] ? f(list[i]) : levels ? cell() : '')).join('')}</div>`;
  return row(world.weapons, (w) => cell(w.evolved ? `${w.id}2` : w.id, w.level, w.evolved)) + row(world.passives, (p) => cell(`p_${p.id}`, p.level));
}

function openPanel(html) { $('#toast').className = ''; screen.innerHTML = `<div class="shade"><div class="panel">${html}</div></div>`; shownAt = performance.now(); dropStick(); sound.hush(true); }

function showLevelUp() {
  openPanel(`<h2>레벨 ${world.level - world.pendingLevels + 1}!</h2><p class="sub">하나를 고르세요</p>
    <div class="choices">${world.choices.map((c, i) => `<button data-pick="${i}" class="${c.level === 1 ? 'new' : ''}">
      ${icon(c.icon, 44)}<span><b>${c.name}</b><small>${c.text}</small>
      ${c.pair ? `<small class="pair${c.pair.have ? ' have' : ''}">${icon(c.pair.icon, 16)} ${c.pair.have ? '진화 짝을 가지고 있어요' : `진화 짝: ${c.pair.name}`}</small>` : ''}</span>
      <em>${c.tag}</em></button>`).join('')}</div>
    <button class="ghost" data-a="reroll" ${world.rerolls ? '' : 'disabled'}>🎲 다시 뽑기 (${world.rerolls}번 남음)</button>
    <div class="mine">${slots(24, true)}</div>`);
}

function showChest() {
  const evo = world.chest.some((c) => c.evolved);
  openPanel(`<h2>${evo ? '무기가 진화했어요!' : '보물 상자!'}</h2>
    <div class="choices loot">${world.chest.map((c, i) => `<div class="${c.evolved ? 'evolved' : ''}" style="animation-delay:${i * 0.18}s">${icon(c.icon, 44)}<span><b>${c.name}</b><small>${c.text}</small></span><em>${c.tag}</em></div>`).join('')}</div>
    <button class="go" data-a="close-chest">받기</button>`);
}

function pause() {
  if (!world || paused || world.phase !== 'play') return;
  paused = true;
  const s = world.stats;
  openPanel(`<h2>잠깐 멈춤</h2><div class="mine">${slots(28, true)}</div>
    <dl class="stats">${[['체력', `${Math.ceil(world.p.hp)} / ${s.maxHp}`], ['피해', `${Math.round(s.might * 100)}%`], ['범위', `${Math.round(s.area * 100)}%`],
      ['재사용 시간', `${Math.round(s.cooldown * 100)}%`], ['이동 속도', `${Math.round(s.move * 100)}%`], ['방어', s.armor]].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <button class="go" data-a="resume">이어서 하기</button>
    <div class="row">${musicButton()}${soundButton()}<button class="ghost" data-a="quit">그만하기</button></div>`);
}
function resume() { paused = false; sound.hush(false); screen.innerHTML = ''; input = { x: 0, y: 0 }; keys.clear(); }

function showResult() {
  const w = world; const win = w.phase === 'win';
  sound.playMusic(null);
  const { record, ok } = store.finish(hero, { time: Math.floor(w.t), kills: w.kills, level: w.level, win });
  const total = w.weapons.reduce((s, x) => s + x.dealt, 0) || 1;
  openPanel(`<h2 class="${win ? 'win' : 'lose'}">${win ? '아침이 밝았어요!' : '쓰러졌어요'}</h2>
    <p class="sub">${win ? '밤의 군주를 쓰러뜨렸어요' : w.t >= GAME_SECONDS ? '밤의 군주까지 만났어요. 조금만 더!' : '다음에는 더 오래 버틸 수 있어요'}${record ? ' · <b>새 최고 기록!</b>' : ''}</p>
    <div class="score"><div>${icon(`${hero}0`, 64)}</div><dl><div><dt>버틴 시간</dt><dd>${clock(w.t)}</dd></div><div><dt>레벨</dt><dd>${w.level}</dd></div><div><dt>쓰러뜨린 몬스터</dt><dd>${w.kills.toLocaleString()}</dd></div></dl></div>
    <ul class="dealt">${[...w.weapons].sort((a, b) => b.dealt - a.dealt).map((x) => `<li>${icon(x.evolved ? `${x.id}2` : x.id, 24)}<span>${x.evolved ? WEAPONS[x.id].evo.name : WEAPONS[x.id].name}</span><i><u style="width:${(x.dealt / total) * 100}%"></u></i><b>${Math.round(x.dealt).toLocaleString()}</b></li>`).join('')}</ul>
    <button class="go" data-a="start">다시 하기</button><button class="ghost" data-a="title">캐릭터 고르기</button>`);
  if (!ok) toast('기록을 저장하지 못했어요');
}

const tap = (e) => performance.now() - shownAt > (e?.detail === 0 ? 120 : 350); // 움직이던 손가락이 바로 고르지 않게
screen.addEventListener('click', act); hud.addEventListener('click', act);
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

// ───── 조작 ─────
const keys = new Set();
const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
addEventListener('keydown', (e) => {
  if (!world || e.ctrlKey || e.metaKey || e.altKey) return;
  if (KEYS[e.code] && world.phase === 'play' && !paused) { keys.add(e.code); e.preventDefault(); }
  else if (/^(Digit|Numpad)[1-4]$/.test(e.code) && world.phase === 'levelup') { if (tap({ detail: 0 })) pick(Number(e.code.slice(-1)) - 1); }
  else if (e.code === 'Escape' || e.code === 'KeyP') { if (paused) resume(); else pause(); }
  else if ((e.code === 'Enter' || e.code === 'Space') && world.phase === 'chest') { e.preventDefault(); if (tap({ detail: 0 })) { world.closeChest(); afterChoice(); } }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

let finger = null;
const REACH = 46;
function dropStick() { finger = null; stick.hidden = true; input = { x: 0, y: 0 }; }
touch.addEventListener('pointerdown', (e) => {
  if (finger || !world) return;
  sound.unlock();
  finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
  try { touch.setPointerCapture(e.pointerId); } catch {}
  stick.hidden = false; stick.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; stick.firstElementChild.style.transform = '';
});
touch.addEventListener('pointermove', (e) => {
  if (finger?.id !== e.pointerId) return;
  let dx = e.clientX - finger.x; let dy = e.clientY - finger.y; const d = Math.hypot(dx, dy);
  if (d > REACH) { dx *= REACH / d; dy *= REACH / d; }
  // 조금만 끌어도 제 속도로
  const k = d < 6 ? 0 : 1 / Math.min(d, REACH);
  input = { x: dx * k, y: dy * k };
  stick.firstElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
});
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) touch.addEventListener(t, (e) => { if (finger?.id === e.pointerId) dropStick(); });
touch.addEventListener('contextmenu', (e) => e.preventDefault());

function move() {
  if (!keys.size) return input;
  let x = 0; let y = 0;
  for (const k of keys) { x += KEYS[k][0]; y += KEYS[k][1]; }
  return { x: Math.sign(x), y: Math.sign(y) };
}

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
    while (rest >= STEP && world.phase === 'play') { world.update(move()); rest -= STEP; }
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
