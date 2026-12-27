// 📖 기술 가이드: 진화와 합체 공식을 모은 팝업. 처음 화면·준비 화면·멈춤 창의 단추(data-a="guide")로 연다. 내용은 data.js에서 저절로 만든다
import { WEAPONS, PASSIVES, FUSIONS, CLASSES, MAX_LEVEL, GRADES, gradeOf, FUSE_STEPS, fuseStep } from './data.js?v=2a985c5';
import { icon } from './ui.js?v=2a985c5';

export const guideButton = (cls = '') => `<button class="ghost ${cls}" data-a="guide">📖 기술 가이드 <small>진화·합체 공식</small></button>`;

const row = (a, b, to, name, desc) => `<li><span>${icon(a.icon, 34)}<b>${a.name}</b></span><i>+</i><span>${icon(b.icon, 34)}<b>${b.name}</b></span><i>=</i><span class="to">${icon(to, 38)}<b>${name}</b></span><small>${desc}</small></li>`;
const weapon = (id) => ({ icon: id, name: WEAPONS[id].name });
const list = (title, rows) => `<h3>${title}</h3><ul>${rows.join('')}</ul>`;

const evolutions = () => Object.entries(CLASSES).map(([cls, k]) => list(`${k.icon} ${k.name} 계열`, Object.entries(WEAPONS).filter(([, w]) => w.cls === cls)
  .map(([id, w]) => row(weapon(id), { icon: `p_${w.pair}`, name: PASSIVES[w.pair].name }, `${id}2`, w.evo.name, w.evo.desc)))).join('');
const fusions = () => [...new Set(Object.values(FUSIONS).map((f) => f.kin))].map((kin) => list(`${kin} 갈래`, Object.entries(FUSIONS).filter(([, f]) => f.kin === kin)
  .map(([id, f]) => row(weapon(f.parts[0]), weapon(f.parts[1]), id, f.name, f.desc)))).join('');

const chips = (all) => `<div class="chips">${all.map(([id, name]) => `<span>${icon(id, 34)}<b>${name}</b></span>`).join('')}</div>`;
const skills = [...Object.entries(WEAPONS).map(([id, w]) => [id, w.name]), ...Object.entries(PASSIVES).map(([id, p]) => [`p_${id}`, p.name])];
const grades = () => GRADES.map((name, g) => (g ? `<h3>${g}등급 ${name}</h3>${chips(skills.filter(([id]) => gradeOf(id) === g))}` : '')).reverse().join('')
  + FUSE_STEPS.map((name, n) => (n ? `<h3>${name}</h3>${chips(Object.entries(FUSIONS).filter(([id]) => fuseStep(id) === n).map(([id, f]) => [id, f.name]))}` : '')).join('');

const TABS = {
  evo: { name: '⬆️ 진화', count: Object.keys(WEAPONS).length, how: `무기를 레벨 ${MAX_LEVEL}까지 키우고, 짝 아이템을 가진 채 상자를 열면 진화해요. 짝 아이템은 레벨이 낮아도 돼요`, body: evolutions },
  mix: { name: '🔗 합체', count: Object.keys(FUSIONS).length, how: `무기 둘을 모두 레벨 ${MAX_LEVEL}까지 키우고 상자를 열면 하나로 합쳐져요. 무기 칸도 하나 비어요`, body: fusions },
  rank: { name: '🏅 등급', count: '', how: '테두리 색이 기술의 등급이에요. 진화하면 여덟모 테두리로, 합체하면 특별한 모양으로 바뀌어요', body: grades },
};

let opened = null;
export function closeGuide() { opened?.close(); }
export function openGuide(root) {
  closeGuide();
  const el = document.createElement('dialog'); el.className = 'guide'; el.setAttribute('aria-label', '기술 가이드');
  const draw = (tab) => {
    el.innerHTML = `<header><h2>📖 기술 가이드</h2><button class="round" data-x aria-label="닫기">✕</button>
      <div class="tabs">${Object.entries(TABS).map(([id, t]) => `<button data-tab="${id}" aria-pressed="${id === tab}">${t.name}${t.count && ` ${t.count}`}</button>`).join('')}</div></header>
      <div class="list"><p>${TABS[tab].how}</p>${TABS[tab].body()}</div>`;
  };
  draw('evo');
  el.addEventListener('click', (e) => {
    e.stopPropagation(); // 뒤에 있는 게임 화면은 누르지 않은 것으로
    const tab = e.target.closest('[data-tab]')?.dataset.tab;
    if (tab) { draw(tab); el.querySelector(`[data-tab="${tab}"]`).focus(); } else if (e.target === el || e.target.closest('[data-x]')) el.close();
  });
  el.addEventListener('keydown', (e) => e.stopPropagation()); // Esc·숫자키가 게임에 들어가지 않게
  el.addEventListener('close', () => { el.remove(); if (opened === el) opened = null; });
  root.append(el); opened = el; el.showModal();
}
