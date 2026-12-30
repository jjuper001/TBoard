// 달리는 화면: 캔버스·위쪽 표시·누르기·장면 돌리기. 혼자 하기(app.js)와 같이 달리기(room-view.js)가 같이 쓴다
import { STEP, POWER, FEVER } from './data.js?v=b6a97c13';
import { Renderer } from './render.js?v=b6a97c13';
import * as sound from './sound.js?v=b6a97c13';

export const STAGE_HTML = `<canvas class="view" aria-label="게임 화면"></canvas><div class="touch" hidden></div>
<div class="hud" hidden><div class="row"><div class="bars"><div class="bar hp" role="img" aria-label="체력"><i></i></div><div class="bar fever" role="img" aria-label="달빛 질주 게이지"><i></i></div></div><button class="round" data-a="pause" aria-label="메뉴">❚❚</button></div>
  <div class="nums"><span class="score">0</span><span class="info"></span></div><div class="powers"></div></div>
<div class="banner" role="status"></div><div class="pads" hidden><b data-pad="slide">⬇ 미끄러지기</b><b data-pad="jump">⬆ 뛰기</b></div>`;
export const fmt = (n) => Math.floor(n).toLocaleString('ko-KR');
const KEYS = { Space: 'jump', ArrowUp: 'jump', KeyW: 'jump', ArrowDown: 'slide', KeyS: 'slide' };

/**
 * box 안에 STAGE_HTML이 있어야 한다. onOver(run) 끝났을 때, onStep(run, dt) 장면마다, others() 같이 달리는 친구들
 * mode: 'idle' 뒤에서 구경거리(demo) | 'count' 준비 | 'run' | 'pause' | 'over'
 */
export function makeStage(box, { onOver = () => {}, onStep = () => {}, others = () => [], active = () => true } = {}) {
  const $ = (s) => box.querySelector(s); const hud = $('.hud'); const pads = $('.pads'); const touch = $('.touch'); const renderer = new Renderer($('.view'));
  let run = null; let demo = null; let mode = 'idle'; let count = 0; let jump = false; let closed = false; const held = { slide: false }; const abort = new AbortController(); const on = (el, type, f, o = {}) => el.addEventListener(type, f, { signal: abort.signal, ...o });
  const visible = (v) => { hud.hidden = pads.hidden = touch.hidden = !v; };
  function banner(text) { const b = $('.banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
  function show() {
    const set = (s, w) => { $(s).style.width = `${Math.max(0, Math.min(100, w))}%`; }; set('.hp i', (run.hp / run.maxHp) * 100); $('.hp').classList.toggle('low', run.hp < run.maxHp * 0.25); set('.fever i', run.feverLeft > 0 ? (run.feverLeft / (FEVER.sec + (run.h.feverSec ?? 0))) * 100 : (run.fever / run.need) * 100);
    $('.score').textContent = `${fmt(run.distance)}m`; $('.info').textContent = `💎 ${fmt(run.candy)} · ${fmt(run.score)}점`;
    const list = Object.entries(run.power).filter(([, v]) => v > 0); const html = list.map(([k, v]) => `<span style="--left:${Math.round((v / (POWER[k].sec * (run.h.long?.[k] ?? 1))) * 20) * 5}%">${POWER[k].name}</span>`).join(''); if ($('.powers').dataset.key !== html) { $('.powers').dataset.key = html; $('.powers').innerHTML = html; }
  }
  const pad = (name) => pads.querySelector(`[data-pad="${name}"]`);
  function press(name, down) { if (name === 'jump') { if (down) jump = true; } else held.slide = down; pad(name).classList.toggle('on', down); }
  const release = () => { held.slide = jump = false; for (const b of pads.children) b.classList.remove('on'); };
  const fingers = new Map();
  on(touch, 'pointerdown', (e) => { e.preventDefault(); sound.unlock(); const name = e.clientX < innerWidth / 2 ? 'slide' : 'jump'; fingers.set(e.pointerId, name); press(name, true); });
  for (const t of ['pointerup', 'pointercancel']) on(window, t, (e) => { const name = fingers.get(e.pointerId); if (!name) return; fingers.delete(e.pointerId); if (![...fingers.values()].includes(name)) press(name, false); });
  on(touch, 'contextmenu', (e) => e.preventDefault());
  on(window, 'keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey || !active() || (mode !== 'run' && mode !== 'count') || !KEYS[e.code]) return; e.preventDefault(); if (!e.repeat) press(KEYS[e.code], true); });
  on(window, 'keyup', (e) => { if (KEYS[e.code]) press(KEYS[e.code], false); }); on(window, 'blur', () => { held.slide = false; });
  const resize = () => renderer.resize(innerWidth, innerHeight); on(window, 'resize', resize); resize();

  let before = performance.now(); let rest = 0;
  function frame(now) {
    if (closed) return; requestAnimationFrame(frame); const dt = Math.min(0.1, (now - before) / 1000); before = now;
    if (mode === 'idle') { if (demo) { for (let i = 0; i < Math.min(4, Math.round(dt / STEP)); i++) { demo.hp = demo.maxHp; demo.power.turbo = 1; demo.update({}); } demo.events = []; renderer.draw(demo, dt); } return; }
    if (mode === 'count') { const was = Math.ceil(count / 0.8); count -= dt; if (count <= 0) { mode = 'run'; rest = 0; jump = false; banner('출발!'); sound.play({ type: 'go' }); } else if (Math.ceil(count / 0.8) !== was) sound.play({ type: 'tick' }); renderer.draw(run, dt * 0.3, others()); return; }
    if (mode === 'run') {
      rest = Math.min(rest + dt, STEP * 5); while (rest >= STEP && !run.over) { run.update({ jump, slide: held.slide }); jump = false; rest -= STEP; }
      const { events } = run; run.events = []; renderer.take(events, run);
      for (const e of events) { sound.play(e); if (e.type === 'stage') banner(e.name); else if (e.type === 'fever') { sound.music('fever'); banner('달빛 질주!'); } else if (e.type === 'calm') sound.music(run.raid ? 'raid' : 'run'); else if (e.type === 'raid') { banner(`${e.name}의 습격!`); if (!run.feverLeft) sound.music('raid'); } else if (e.type === 'raidEnd') { if (!run.feverLeft) sound.music('run'); banner(e.clean ? '완벽하게 피했어요!' : '따돌렸어요!'); } }
      show(); onStep(run, dt); if (run.over) { mode = 'over'; release(); onOver(run); if (closed) return; }
    }
    renderer.draw(run, mode === 'run' ? dt : 0, others());
  }
  requestAnimationFrame(frame);
  return {
    renderer, banner, visible, get run() { return run; }, get mode() { return mode; },
    /** 처음 화면 뒤에서 저절로 달리는 모습 */
    idle(next) { demo = next; run = null; mode = 'idle'; renderer.reset(); visible(false); },
    start(next, sec = 2.4) { run = next; renderer.reset(); release(); mode = 'count'; count = sec; visible(true); sound.music('run'); banner('준비…'); sound.play({ type: 'tick' }); show(); },
    pause() { if (mode !== 'run' && mode !== 'count') return false; mode = 'pause'; release(); sound.music(null); return true; },
    resume() { mode = 'count'; count = 1.2; release(); sound.music(run.feverLeft > 0 ? 'fever' : run.raid ? 'raid' : 'run'); banner('준비…'); },
    stop() { closed = true; abort.abort(); sound.music(null); },
  };
}
