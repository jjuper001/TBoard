// 달려라, 모찌! 화면: 떡 친구 고르기 → 달리기(멈춤) → 결과
import { STEP, HEROES, STAGES, POWER, FEVER } from './data.js?v=46c870ec';
import { Run } from './run.js?v=46c870ec';
import { Renderer, drawHero } from './render.js?v=46c870ec';
import * as store from './storage.js?v=46c870ec';
import * as sound from './sound.js?v=46c870ec';

const root = document.getElementById('dash');
root.innerHTML = `<canvas class="view" aria-label="게임 화면"></canvas><div class="touch" hidden></div>
<div class="hud" hidden><div class="row"><div class="bars"><div class="bar hp" role="img" aria-label="체력"><i></i></div><div class="bar fever" role="img" aria-label="달빛 질주 게이지"><i></i></div></div><button class="round" data-a="pause" aria-label="잠깐 멈추기">❚❚</button></div>
  <div class="nums"><span class="score">0</span><span class="info"></span></div><div class="powers"></div></div>
<div class="banner" role="status"></div><div class="pads" hidden><b data-pad="slide">⬇ 미끄러지기</b><b data-pad="jump">⬆ 뛰기</b></div><div class="screen"></div>`;
const $ = (s) => root.querySelector(s); const screen = $('.screen'); const hud = $('.hud'); const pads = $('.pads'); const touch = $('.touch'); const renderer = new Renderer($('.view'));
const saved = store.load(); let hero = HEROES[saved.hero] ? saved.hero : 'mochi'; const on = { sound: saved.sound, music: saved.music }; sound.setSound(on.sound); sound.setMusic(on.music);
let run = null; let mode = 'title'; let shownAt = 0; let count = 0; let demo = new Run(hero, { seed: 3 }); // demo = 처음 화면 뒤에서 달리는 모습
const held = { slide: false }; let jump = false; const fmt = (n) => Math.floor(n).toLocaleString();

const buttons = () => `<button class="round${on.music ? '' : ' off'}" data-a="music" aria-label="배경음악 ${on.music ? '끄기' : '켜기'}">🎵</button><button class="round" data-a="sound" aria-label="효과음 ${on.sound ? '끄기' : '켜기'}">${on.sound ? '🔊' : '🔇'}</button>`;
function show(html) { screen.innerHTML = html ? `<div class="box">${html}</div>` : ''; shownAt = performance.now(); for (const k of screen.querySelectorAll('canvas[data-face]')) { const c = k.getContext('2d'); c.setTransform(2.2, 0, 0, 2.2, 88, 146); drawHero(c, k.dataset.face, 'idle', 0); } }
function title() {
  mode = 'title'; run = null; hud.hidden = pads.hidden = touch.hidden = true; sound.music('title'); demo = new Run(hero, { seed: 3 }); renderer.reset(); const { best } = store.load();
  show(`<header><a class="round" href="../" aria-label="게임 목록으로">‹</a><span>${buttons()}</span></header><h1>달려라, 모찌!</h1><p class="lead">뛰고, 미끄러지고, 매달려서 멀리멀리 달려요</p>
    <div class="heroes" role="radiogroup" aria-label="떡 친구">${Object.entries(HEROES).map(([id, h]) => `<button role="radio" aria-checked="${id === hero}" data-hero="${id}" class="${id === hero ? 'on' : ''}"><canvas data-face="${id}" width="176" height="176"></canvas>${h.name}</button>`).join('')}</div>
    <p class="desc">${HEROES[hero].desc}</p><button class="cta" data-a="start">달리기!</button><p class="best">${best ? `최고 기록 ${fmt(best.score)}점 · ${fmt(best.distance)}m (${HEROES[best.hero]?.name ?? ''})` : '아직 기록이 없어요'}</p>
    <details><summary>하는 법</summary><ul><li>화면 <b>오른쪽을 누르면 뛰기</b>(공중에서 한 번 더), <b>왼쪽을 누르고 있으면 미끄러지기</b>예요. 컴퓨터는 스페이스·↑ / ↓</li><li>공중에서 <b>줄이나 덩굴에 손이 닿으면 저절로 매달려요</b>. 뛰기를 누르면 놓아요. 덩굴이 앞으로 넘어갈 때 뛰면 "완벽해요!" 하며 더 빨라져요</li><li>체력은 달리는 동안 조금씩 줄어요. 🍯 꿀단지를 먹으면 차요</li><li>별사탕을 모으면 <b>달빛 질주</b>: 엄청 빨라지고 부딪혀도 괜찮아요</li><li>공중에서 미끄러지기를 누르면 빨리 내려와요</li></ul></details>`);
}
function start() {
  store.save({ hero }); run = new Run(hero); renderer.reset(); show(''); mode = 'count'; count = 2.4; held.slide = jump = false; hud.hidden = pads.hidden = touch.hidden = false; sound.music('run'); if (history.state?.play !== true) history.pushState({ play: true }, ''); banner('준비…'); sound.play({ type: 'tick' }); draw();
}
function pause() { if (mode !== 'run' && mode !== 'count') return; mode = 'pause'; sound.music(null); show(`<h2>잠깐 멈춤</h2><p class="lead">${fmt(run.score)}점 · ${fmt(run.distance)}m</p><button class="cta" data-a="resume">이어서 달리기</button><header style="margin-top:14px"><span>${buttons()}</span></header><button class="ghost" data-a="quit">그만하기</button>`); }
function resume() { show(''); mode = 'count'; count = 1.2; held.slide = jump = false; sound.music(run.feverLeft > 0 ? 'fever' : 'run'); banner('준비…'); }
function over() {
  mode = 'over'; pads.hidden = touch.hidden = true; sound.music(null); const r = { score: Math.floor(run.score), distance: run.distance, candy: run.candy, hero }; const { record, ok } = store.finish(r); const { best } = store.load(); if (record) setTimeout(() => sound.play({ type: 'record' }), 900);
  show(`<h2>${record ? '새 최고 기록!' : '수고했어요!'}</h2><div class="big">${fmt(r.score)}<small style="font-size:1.2rem">점</small></div><p class="best">${record ? '<span class="new">지금까지 가장 멋진 달리기였어요</span>' : `최고 기록 ${fmt(best.score)}점`}</p><dl><div><dt>거리</dt><dd>${fmt(r.distance)}m</dd></div><div><dt>별사탕</dt><dd>${fmt(r.candy)}</dd></div><div><dt>매달리기</dt><dd>${run.grabs}번</dd></div></dl><button class="cta" data-a="start">한 번 더!</button><button class="ghost" data-a="quit">친구 고르기</button>${ok ? '' : '<p class="best">기록을 저장하지 못했어요</p>'}`);
}
function banner(text) { const b = $('.banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
function draw() {
  const set = (s, w) => { $(s).style.width = `${Math.max(0, Math.min(100, w))}%`; }; set('.hp i', (run.hp / run.maxHp) * 100); $('.hp').classList.toggle('low', run.hp < run.maxHp * 0.25); set('.fever i', run.feverLeft > 0 ? (run.feverLeft / (FEVER.sec + (run.h.feverSec ?? 0))) * 100 : (run.fever / run.need) * 100);
  $('.score').textContent = fmt(run.score); $('.info').textContent = `⭐ ${fmt(run.candy)} · ${fmt(run.distance)}m`;
  const list = Object.entries(run.power).filter(([, v]) => v > 0); const html = list.map(([k, v]) => `<span style="--left:${Math.round((v / (POWER[k].sec * (k === 'magnet' ? run.h.magnet ?? 1 : 1))) * 20) * 5}%">${POWER[k].name}</span>`).join(''); if ($('.powers').dataset.key !== html) { $('.powers').dataset.key = html; $('.powers').innerHTML = html; }
}

// ───── 누르기 ─────
root.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; sound.unlock(); if (mode === 'title') sound.music('title');
  if (b.dataset.hero) { hero = b.dataset.hero; const y = screen.scrollTop; title(); screen.scrollTop = y; $(`[data-hero="${hero}"]`).focus({ preventScroll: true }); return; }
  switch (b.dataset.a) {
    case 'start': if (mode === 'title' || performance.now() - shownAt > 500) start(); break; case 'pause': pause(); break; case 'resume': resume(); break; case 'quit': leave(); break;
    case 'music': on.music = !on.music; sound.setMusic(on.music); store.save({ music: on.music }); b.outerHTML = buttons().slice(0, buttons().indexOf('</button>') + 9); break;
    case 'sound': on.sound = !on.sound; sound.setSound(on.sound); store.save({ sound: on.sound }); b.outerHTML = buttons().slice(buttons().indexOf('</button>') + 9); break; default:
  }
});
const fingers = new Map(); const pad = (name) => pads.querySelector(`[data-pad="${name}"]`);
function press(name, down) { if (name === 'jump') { if (down) jump = true; } else held.slide = down; pad(name).classList.toggle('on', down); }
touch.addEventListener('pointerdown', (e) => { e.preventDefault(); sound.unlock(); const name = e.clientX < innerWidth / 2 ? 'slide' : 'jump'; fingers.set(e.pointerId, name); press(name, true); });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => { const name = fingers.get(e.pointerId); if (!name) return; fingers.delete(e.pointerId); if (![...fingers.values()].includes(name)) press(name, false); });
touch.addEventListener('contextmenu', (e) => e.preventDefault());
const KEYS = { Space: 'jump', ArrowUp: 'jump', KeyW: 'jump', ArrowDown: 'slide', KeyS: 'slide' };
addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'pause') resume(); else pause(); return; } if ((mode === 'run' || mode === 'count') && KEYS[e.code]) { e.preventDefault(); if (!e.repeat) press(KEYS[e.code], true); } });
addEventListener('keyup', (e) => { if (KEYS[e.code]) press(KEYS[e.code], false); }); addEventListener('blur', () => { held.slide = false; });
let leaving = false; function leave() { if (history.state?.play) { leaving = true; history.back(); } else title(); }
addEventListener('popstate', () => { if (leaving || mode === 'over' || mode === 'title') { leaving = false; title(); return; } history.pushState({ play: true }, ''); if (mode === 'pause') return; pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

// ───── 돌리기 ─────
const resize = () => renderer.resize(innerWidth, innerHeight); addEventListener('resize', resize); resize();
let before = performance.now(); let rest = 0;
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - before) / 1000); before = now;
  if (mode === 'title') { for (let i = 0; i < Math.min(4, Math.round(dt / STEP)); i++) { demo.hp = demo.maxHp; demo.power.turbo = 1; demo.update({}); } demo.events = []; renderer.draw(demo, dt); return; }
  if (mode === 'count') { const was = Math.ceil(count / 0.8); count -= dt; if (count <= 0) { mode = 'run'; rest = 0; jump = false; banner('출발!'); sound.play({ type: 'go' }); } else if (Math.ceil(count / 0.8) !== was) sound.play({ type: 'tick' }); renderer.draw(run, dt * 0.3); return; }
  if (mode === 'run') {
    rest = Math.min(rest + dt, STEP * 5); while (rest >= STEP && !run.over) { run.update({ jump, slide: held.slide }); jump = false; rest -= STEP; }
    const { events } = run; run.events = []; renderer.take(events, run);
    for (const e of events) { sound.play(e); if (e.type === 'stage') banner(e.name); else if (e.type === 'fever') { sound.music('fever'); banner('달빛 질주!'); } else if (e.type === 'calm') sound.music('run'); }
    draw(); if (run.over) { over(); }
  }
  renderer.draw(run, mode === 'pause' ? 0 : mode === 'over' ? 0 : dt);
}
if (history.state?.play) history.replaceState(null, ''); title(); requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('local')) window.__dash = { get run() { return run; }, get mode() { return mode; }, renderer, sound, STAGES };
