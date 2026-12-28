// 3D 무대: 그리는 화면·시점 단추·둘러보기. 혼자 하기(app.js)와 같이 하기 방(room.js → survivor/js/room-view.js)이 같이 쓴다
import { Renderer3D } from './render.js?v=85c81603';
import { VIEWS, nextView } from './camera.js?v=85c81603';
import * as store from './store.js?v=85c81603';

/** box = 무대(STAGE가 들어 있는 곳), person() = 내 캐릭터(없으면 아직), controls() = 조이스틱 */
export function makeStage(box, { person, controls }) {
  const $ = (s) => box.querySelector(s); $('.view').insertAdjacentHTML('afterend', '<canvas class="over"></canvas>'); box.insertAdjacentHTML('beforeend', '<button class="eye" data-a="view"></button>');
  const eye = $('.eye'); const touch = $('.touch'); const renderer = new Renderer3D($('.view'), $('.over'), store.load().view); const { camera } = renderer;
  const label = () => { const v = VIEWS[camera.view]; eye.innerHTML = `<i>${v.icon}</i>${v.name}`; eye.setAttribute('aria-label', `시점 바꾸기 (지금 ${v.name})`); };
  const turn = () => { if (!person()) return; camera.set(nextView(camera.view)); label(); store.save({ view: camera.view }); };
  // 둘러보기: 달리는 손가락 말고 다른 손가락, 마우스 오른쪽 단추, Q·E
  const held = new Set(); let drag = null; const off = new AbortController(); const on = (el, type, fn) => el.addEventListener(type, fn, { signal: off.signal });
  on(eye, 'click', turn); on(window, 'keydown', (e) => { held.add(e.code); if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA)$/.test(e.target?.tagName) && !e.target?.isContentEditable) turn(); }); on(window, 'keyup', (e) => held.delete(e.code)); on(window, 'blur', () => held.clear());
  on(touch, 'pointerdown', (e) => { const c = controls(); if (e.button === 2 || c.finger?.id !== e.pointerId) { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; if (e.button === 2 && c.finger?.id === e.pointerId) c.drop(); } });
  on(touch, 'pointermove', (e) => { if (drag?.id !== e.pointerId) return; camera.look((e.clientX - drag.x) * 0.007, (e.clientY - drag.y) * 0.004); drag.x = e.clientX; drag.y = e.clientY; });
  for (const t of ['pointerup', 'pointercancel']) on(touch, t, (e) => { if (drag?.id === e.pointerId) drag = null; });
  label();
  return {
    renderer, camera,
    /** 조이스틱(화면 기준) → 게임의 방향 */
    steer: (stick) => camera.steer(stick),
    /** 멈춰 선 채 기술을 쓰면 바라보는 쪽으로 */
    aim() { const p = person(); if (!p || !camera.turning || p.moving) return; const d = camera.steer({ x: 0, y: -1 }); p.dx = d.x; p.dy = d.y; },
    /** 한 장면. live = 움직이는 중인가 */
    draw(world, dt, fxDt, live = true) { if (live && camera.turning) camera.look((held.has('KeyE') - held.has('KeyQ')) * dt * 2.2, 0); renderer.draw(world, dt, fxDt, live ? controls().read() : { x: 0, y: 0 }); },
    stop() { off.abort(); renderer.dispose(); },
  };
}
