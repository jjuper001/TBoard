// 게임 위에 뜨는 창과 소리 단추: 혼자 하기(app.js)와 같이 하기(room-view.js)가 같이 쓴다. 창의 내용(html)은 ui.js
import { TREASURE_SECONDS } from './game.js?v=8bcdac46';
import { levelUpPanel, chestPanel } from './ui.js?v=8bcdac46';
import { closeGuide } from './guide.js?v=8bcdac46';
import * as store from './storage.js?v=8bcdac46';
import * as sound from './sound.js?v=8bcdac46';

/** 배경음악·효과음 단추. 누르면 바꾸고 기기에 기억한다 */
export function makeSoundButtons() {
  const on = store.load(); // music·sound만 쓴다
  sound.setSound(on.sound); sound.setMusic(on.music);
  const music = () => `<button class="round${on.music ? '' : ' off'}" data-a="music" aria-label="배경음악 ${on.music ? '끄기' : '켜기'}">🎵</button>`;
  const effect = () => `<button class="round" data-a="sound" aria-label="효과음 ${on.sound ? '끄기' : '켜기'}">${on.sound ? '🔊' : '🔇'}</button>`;
  return {
    html: () => music() + effect(),
    /** 눌린 단추가 소리 단추면 처리하고 true */
    click(b) {
      if (b.dataset.a === 'music') { on.music = !on.music; sound.setMusic(on.music); store.save({ music: on.music }); b.outerHTML = music(); return true; }
      if (b.dataset.a === 'sound') { on.sound = !on.sound; sound.setSound(on.sound); store.save({ sound: on.sound }); b.outerHTML = effect(); return true; }
      return false;
    },
  };
}

export function makePanels({ screen, toast, controls, renderer }) {
  let shownAt = 0; let coming = null; // coming = 보스 보물의 빛이 터지는 동안 기다리는 창 { at, html }
  const put = (html) => { if (html) closeGuide(); coming = null; screen.innerHTML = html; shownAt = performance.now(); };
  const open = (html) => { toast.hide(); put(`<div class="shade"><div class="panel">${html}</div></div>`); controls.reset(); sound.hush(true); };
  const close = () => { put(''); controls.reset(); sound.hush(false); };
  return {
    open, close,
    /** 겨루기: 아래쪽 작은 창. 움직임을 막지 않는다 */
    openTray(html) { put(`<div class="tray">${html}</div>`); renderer.safeBottom = screen.firstElementChild.offsetHeight + 74; },
    closeTray() { put(''); renderer.safeBottom = undefined; },
    /** 고를 것(b.phase)에 맞는 창. 고를 것이 없으면 닫고 false. sec = 같이 하기의 남은 시간 { pick, chest } */
    choice(b, level, sec = {}) {
      if (b.phase === 'levelup') open(levelUpPanel(b, level, sec.pick));
      else if (b.phase === 'chest' && b.chestBoss) { // 보스 보물은 터지는 빛을 먼저 보여 주고 창을 연다
        close(); shownAt = Infinity; coming = { at: performance.now() + TREASURE_SECONDS * 1000, html: chestPanel(b, sec.chest && sec.chest - TREASURE_SECONDS) };
      } else if (b.phase === 'chest') open(chestPanel(b, sec.chest));
      else { close(); return false; }
      return true;
    },
    /** 매 장면 */
    tick() { if (coming && performance.now() >= coming.at) open(coming.html); },
    /** 창이 뜨고 조금 지났는가: 움직이던 손가락이 바로 고르지 않게 */
    settled: (ms = 350) => performance.now() - shownAt > ms,
  };
}
