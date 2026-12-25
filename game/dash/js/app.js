// 판타지 런 혼자 하기 화면: 캐릭터 고르기 → 달리기(멈춤) → 결과
import { HEROES, STAGES, DEFAULT_HERO } from './data.js?v=58fccee1';
import { Run } from './run.js?v=58fccee1';
import { makeStage, STAGE_HTML, fmt } from './play.js?v=58fccee1';
import { heroGrid, heroInfo, paintFaces, soundButtons, soundClick, HOW } from './ui.js?v=58fccee1';
import * as store from './storage.js?v=58fccee1';
import * as sound from './sound.js?v=58fccee1';

const root = document.getElementById('dash'); root.innerHTML = `${STAGE_HTML}<div class="screen"></div>`;
const $ = (s) => root.querySelector(s); const screen = $('.screen'); const stage = makeStage(root, { onOver: over });
let hero = HEROES[store.load().hero] ? store.load().hero : DEFAULT_HERO; let shownAt = 0; let at = 'title';

function show(html) { screen.innerHTML = html ? `<div class="box">${html}</div>` : ''; shownAt = performance.now(); paintFaces(screen); }
function title() {
  at = 'title'; sound.music('title'); stage.idle(new Run(hero, { seed: 3 })); const { best } = store.load();
  show(`<header><a class="round" href="../" aria-label="게임 목록으로">‹</a>${soundButtons()}</header><h1>판타지 런</h1><p class="lead">괴물 떼에게 쫓기며 뛰고, 미끄러지고, 매달려 멀리멀리</p>${heroGrid(hero)}${heroInfo(hero)}
    <button class="cta" data-a="start">달리기!</button><p class="best">${best ? `최고 기록 ${fmt(best.score)}점 · ${fmt(best.distance)}m${HEROES[best.hero] ? ` (${HEROES[best.hero].name})` : ''}` : '아직 기록이 없어요'}</p>
    <a class="ghost" href="../play/">👥 친구와 같이 달리기</a><details><summary>하는 법</summary><ul>${HOW}</ul></details>`);
}
function start() { store.save({ hero }); at = 'run'; show(''); stage.start(new Run(hero)); if (history.state?.play !== true) history.pushState({ play: true }, ''); }
function pause() { if (!stage.pause()) return; const { run } = stage; show(`<h2>잠깐 멈춤</h2><p class="lead">${fmt(run.distance)}m · ${fmt(run.score)}점</p><button class="cta" data-a="resume">이어서 달리기</button><header style="justify-content:center;margin-top:14px">${soundButtons()}</header><button class="ghost" data-a="quit">그만하기</button>`); }
function resume() { show(''); stage.resume(); }
function over(run) {
  at = 'over'; stage.visible(false); sound.music(null); const r = { score: Math.floor(run.score), distance: run.distance, candy: run.candy, hero }; const { record, ok } = store.finish(r); const { best } = store.load(); if (record) setTimeout(() => sound.play({ type: 'record' }), 900);
  show(`<h2>${record ? '새 최고 기록!' : '괴물에게 따라잡혔어요'}</h2><div class="big">${fmt(r.score)}<small>점</small></div><p class="best">${record ? '<span class="new">지금까지 가장 멋진 달리기였어요</span>' : `최고 기록 ${fmt(best.score)}점`}</p><dl><div><dt>거리</dt><dd>${fmt(r.distance)}m</dd></div><div><dt>마나석</dt><dd>${fmt(r.candy)}</dd></div><div><dt>매달리기</dt><dd>${run.grabs}번</dd></div></dl><button class="cta" data-a="start">한 번 더!</button><button class="ghost" data-a="quit">캐릭터 고르기</button>${ok ? '' : '<p class="best">기록을 저장하지 못했어요</p>'}`);
}
root.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; sound.unlock(); if (at === 'title') sound.music('title'); if (soundClick(b)) return;
  if (b.dataset.hero) { hero = b.dataset.hero; const y = screen.scrollTop; title(); screen.scrollTop = y; $(`[data-hero="${hero}"]`).focus({ preventScroll: true }); return; }
  switch (b.dataset.a) { case 'start': if (at === 'title' || performance.now() - shownAt > 500) start(); break; case 'pause': pause(); break; case 'resume': resume(); break; case 'quit': leave(); break; default: }
});
addEventListener('keydown', (e) => { if (e.code === 'Escape' || e.code === 'KeyP') { if (stage.mode === 'pause') resume(); else pause(); } });
let leaving = false; function leave() { if (history.state?.play) { leaving = true; history.back(); } else title(); }
addEventListener('popstate', () => { if (leaving || at !== 'run') { leaving = false; title(); return; } history.pushState({ play: true }, ''); if (stage.mode !== 'pause') pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
if (history.state?.play) history.replaceState(null, ''); title();
if (new URLSearchParams(location.search).has('local')) window.__dash = { get run() { return stage.run; }, get mode() { return at === 'title' ? 'title' : stage.mode; }, renderer: stage.renderer, sound, STAGES };
