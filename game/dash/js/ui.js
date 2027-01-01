// 판타지 런의 화면 조각: 캐릭터 고르기, 소리 단추 (혼자 하기와 같이 달리기가 같이 쓴다)
import { HEROES } from './data.js?v=9b343815';
import { drawHero, loadArt } from './render.js?v=9b343815';
import * as store from './storage.js?v=9b343815';
import * as sound from './sound.js?v=9b343815';

export const heroGrid = (hero) => `<div class="heroes" role="radiogroup" aria-label="캐릭터">${Object.entries(HEROES).map(([id, h]) => `<button role="radio" aria-checked="${id === hero}" data-hero="${id}" class="${id === hero ? 'on' : ''}">${face(id)}<b>${h.name}</b></button>`).join('')}</div>`;
export const heroInfo = (hero) => `<p class="desc"><b>${HEROES[hero].name}</b> <small>${HEROES[hero].job}</small><br>${HEROES[hero].desc}</p>`;
export const face = (id) => `<canvas data-face="${id}" width="112" height="112"></canvas>`;
/** face()로 넣은 자리에 캐릭터를 그린다 */
export function paintFaces(box) { loadArt().then(() => { for (const k of box.querySelectorAll('canvas[data-face]')) { const c = k.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, k.width, k.height); c.setTransform(1.85, 0, 0, 1.85, 56, 102); drawHero(c, k.dataset.face, 'idle', 0); } }).catch(() => {}); }

const on = (() => { const s = store.load(); return { sound: s.sound, music: s.music }; })(); sound.setSound(on.sound); sound.setMusic(on.music);
export const soundButtons = () => `<span class="sounds"><button class="round${on.music ? '' : ' off'}" data-a="music" aria-label="배경음악 ${on.music ? '끄기' : '켜기'}">🎵</button><button class="round" data-a="sound" aria-label="효과음 ${on.sound ? '끄기' : '켜기'}">${on.sound ? '🔊' : '🔇'}</button></span>`;
/** 소리 단추면 바꾸고 true */
export function soundClick(b) { const what = b.dataset.a; if (what !== 'music' && what !== 'sound') return false; on[what] = !on[what]; if (what === 'music') sound.setMusic(on.music); else sound.setSound(on.sound); store.save({ [what]: on[what] }); b.closest('.sounds').outerHTML = soundButtons(); return true; }

export const HOW = `<li>화면 <b>오른쪽을 누르면 뛰기</b>(공중에서 한 번 더), <b>왼쪽을 누르고 있으면 미끄러지기</b>예요. 컴퓨터는 스페이스·↑ / ↓</li><li>공중에서 <b>사슬이나 덩굴에 손이 닿으면 저절로 매달려요</b>. 뛰기를 누르면 놓아요. 덩굴이 앞으로 넘어갈 때 뛰면 "완벽해요!" 하며 더 빨라져요</li><li>체력은 달리는 동안 조금씩 줄어요. 고기를 먹으면 차요</li><li>마나석을 모으면 <b>달빛 질주</b>: 엄청 빨라지고 부딪혀도 괜찮아요</li><li>공중에서 미끄러지기를 누르면 빨리 내려와요</li><li><b>위쪽 길</b>에는 큰 마나석과 보물 상자가 있어요. 북을 밟으면 높이 튀어 올라요</li><li>배경이 바뀌기 전에 <b>큰 괴물이 습격</b>해요. <b>주황 불덩이는 뛰고, 보라 불덩이는 미끄러져</b> 피하세요. 한 번도 안 맞으면 상이 있어요</li>`;
