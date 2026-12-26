// 판타지 서바이벌 화면 부품: 혼자 하기(app.js)와 같이 하기(room-view.js)가 같이 쓴다
import { HEROES, MAPS, MISSIONS, CLASSES, SKILL_COOLDOWN, WEAPONS, PASSIVES, BOSSES, SLOTS, FUSIONS, skillName, CLASS_BONUS_TEXT, GROWTH_TEXT, CHARGE_LEVELS, statText } from './data.js?v=316f1a7';
import { ATLAS, ATLAS_SIZE } from './atlas.js?v=316f1a7';
import { ATLAS_URL } from './render.js?v=316f1a7';
import { skillOf } from './skill.js?v=316f1a7';
import { esc } from '../../common/util.js?v=316f1a7';

export const clock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
/** 그림 한 칸을 글자처럼 넣는다 */
export function icon(name, size = 32) {
  if (FUSIONS[name]) { const [a, b] = FUSIONS[name].parts; return `<i class="fused" style="width:${size}px;height:${size}px">${icon(`${a}2`, size * 0.72)}${icon(`${b}2`, size * 0.72)}</i>`; } // 합체: 두 그림을 겹쳐서
  const [x, y, w, h] = ATLAS[name]; const k = size / Math.max(w, h);
  return `<i class="ico" style="width:${size}px;height:${size}px;background:url('${ATLAS_URL}') -${x * k}px -${y * k}px / ${ATLAS_SIZE[0] * k}px ${ATLAS_SIZE[1] * k}px"></i>`;
}

/** 게임 화면의 뼈대 (캔버스 · 조이스틱 · 위쪽 정보 · 창 · 알림) */
export const STAGE = `<canvas class="view" aria-label="게임 화면"></canvas>
  <div class="touch" hidden><i class="stick rest"><b></b></i></div>
  <div class="hud" hidden></div><div class="screen"></div><div class="toast" role="status"></div>`;

export function makeToast(el) {
  let timer;
  const show = (text, big) => {
    el.textContent = text; el.className = big ? 'toast show loud' : 'toast show';
    clearTimeout(timer); timer = setTimeout(show.hide, big ? 2600 : 1700);
  };
  show.hide = () => { el.className = 'toast'; };
  return show;
}

/** 무기 그림의 이름 */
const face = (w) => (FUSIONS[w.id] ? w.id : w.evolved ? `${w.id}2` : w.id);
/** 가진 무기·아이템 줄. b = { weapons, passives, absorbed } */
export function slots(b, size, levels) {
  const cell = (name, lv, evo) => `<span class="slot${evo ? ' evo' : ''}">${name ? icon(name, size) : ''}${name && levels ? `<em>${evo || lv}</em>` : ''}</span>`;
  const row = (list, f, room = SLOTS) => `<div>${Array.from({ length: Math.max(room, list.length) }, (_, i) => (list[i] ? f(list[i]) : levels ? cell() : '')).join('')}</div>`;
  return row(b.weapons, (w) => cell(face(w), w.level, FUSIONS[w.id] ? '합체' : w.evolved && '진화')) + row(b.passives, (p) => cell(`p_${p.id}`, p.level), Math.min(SLOTS, SLOTS * 2 - b.weapons.length)) // 칸은 모두 12개
    + (levels && b.absorbed?.length ? `<small class="merged">무기에 합쳐진 아이템 ${b.absorbed.map((p) => `${icon(`p_${p.id}`, 18)}${p.level}`).join(' ')}</small>` : '');
}

export function heroGrid(hero, best = {}) {
  return `<div role="radiogroup" aria-label="캐릭터">${Object.entries(CLASSES).map(([cls, k]) => `<h3 class="cls">${k.icon} ${k.name}</h3><div class="heroes">
    ${Object.entries(HEROES).filter(([, x]) => x.cls === cls).map(([id, x]) => `<button role="radio" aria-checked="${id === hero}" data-hero="${id}" class="hero${id === hero ? ' on' : ''}">
      ${best[id]?.win ? '<em title="이긴 캐릭터">👑</em>' : ''}<i title="${skillOf(id).name}">${skillOf(id).icon}</i>${icon(`${id}0`, 48)}<b>${x.name}</b></button>`).join('')}</div>`).join('')}
  </div>`;
}
/** 위쪽 한 줄: 지금 지역과 특별 스테이지 (혼자 하기·함께 버티기) */
export function tourText(world) {
  const m = world.mission; const { mark, name } = MAPS[world.map]; if (!m) return `${mark} ${name}`;
  return `${MISSIONS[m.kind].icon} ${MISSIONS[m.kind].name} ${Math.floor(m.got)}/${m.need}${m.kind === 'hold' ? '초' : ''} · 남은 시간 ${Math.ceil(m.left)}초`;
}
/** 모두에게 알리는 일 → [글, 크게] */
export const SAY = {
  boss: (e) => [`⚠️ ${e.name} 등장!`, true], swarm: (e) => [e.text],
  mission: (e) => [`특별 스테이지!\n${MISSIONS[e.kind].icon} ${MISSIONS[e.kind].say(e.need)}`, true], clear: (e) => [`성공! ${MAPS[e.map].mark} ${MAPS[e.map].name}(으)로 넘어가요`.replace('(으)', e.map === 'lake' ? '' : '으'), true], fail: () => ['시간이 다 됐어요. 조금 뒤에 다시 열려요'], ready: () => ['성공! 보스를 쓰러뜨리면 다음 지역으로 넘어가요', true],
};
export function heroInfo(hero, more = '') {
  const h = HEROES[hero]; const w = WEAPONS[h.weapon]; const k = CLASSES[h.cls]; const sk = skillOf(hero);
  return `<section class="info">
    <div class="who">${icon(`${hero}0`, 88)}<div><b>${h.name}</b><small>${k.name} · ${h.job}</small>
      <ul>${Object.entries(h.bonus).map(([k, v]) => `<li class="${(k === 'cooldown' ? v < 0 : v > 0) ? 'up' : 'down'}">${statText(k, v)}</li>`).join('')}</ul></div></div>
    <div class="arm">${icon(h.weapon, 40)}<div><b>${w.name}</b><small>${w.desc}</small></div></div>
    <div class="arm mine-cls"><i class="emo">${k.icon}</i><div><b>${k.name} 계열 보너스</b><small>${CLASS_BONUS_TEXT}</small><span>${Object.entries(WEAPONS).filter(([, x]) => x.cls === h.cls).map(([id]) => icon(id, 24)).join('')}</span></div></div>
    <div class="arm"><i class="emo">${sk.icon}</i><div><b>${sk.name}</b><small>${sk.desc}. 더블 클릭, ${SKILL_COOLDOWN}초마다. 레벨 ${CHARGE_LEVELS}마다 연달아 쓸 수 있는 횟수가 하나 늘어요</small></div></div>
    <div class="arm"><i class="emo">📈</i><div><b>${k.name}의 성장</b><small>레벨이 오를 때마다 ${GROWTH_TEXT[h.cls]}${h.cls === 'warrior' ? '이' : '가'} 아주 조금씩 올라요</small></div></div>${more}
  </section>`;
}
export const pairList = () => `<ul class="pairs">${Object.entries(WEAPONS).map(([id, x]) => `<li>${icon(id, 26)}<span>+</span>${icon(`p_${x.pair}`, 26)}<span>→</span>${icon(`${id}2`, 26)}<small>${CLASSES[x.cls].icon} ${x.name} + ${PASSIVES[x.pair].name} = <b>${x.evo.name}</b></small></li>`).join('')}</ul>`;

/** 서로 어울리는 무기 둘 → 합체. 같은 갈래끼리 */
export const fusionList = () => `<ul class="pairs">${Object.entries(FUSIONS).map(([id, f]) => `<li>${icon(f.parts[0], 26)}<span>+</span>${icon(f.parts[1], 26)}<span>→</span>${icon(id, 30)}<small>[${f.kin}] ${f.parts.map((x) => WEAPONS[x].name).join(' + ')} = <b>${f.name}</b></small></li>`).join('')}</ul>`;
const mixMark = (c, size) => (c.mix?.length ? `<small class="pair have">🔗 ${c.mix.slice(0, 3).map((m) => `${icon(m.icon, size)} ${m.name}`).join(' · ')}</small>` : '');

/** 겨루기: 움직이면서 고르게 아래쪽에 작게 놓는 창 */
/** 무기의 계열. 내 직업 계열이면 보너스 표시 */
const clsMark = (c) => (c.cls ? `<small class="cls${c.bonus ? ' on' : ''}">${CLASSES[c.cls].icon} ${CLASSES[c.cls].name} 계열${c.bonus ? ' 보너스' : ''}</small>` : '');
export const levelUpTray = (b, sec) => `${countdown(sec)}<div class="cards">${b.choices.map((c, i) => `<button data-pick="${i}" class="${c.level === 1 ? 'new' : ''}">
    ${icon(c.icon, 32)}<b>${c.name}</b><small>${c.text}</small>${c.bonus ? `<small class="cls on">${CLASSES[c.cls].icon} 보너스</small>` : ''}<em>${c.tag}${c.pair?.have ? ' · 짝' : ''}${c.mix?.length ? ' · 🔗' : ''}</em></button>`).join('')}</div>
  <button class="ghost" data-a="reroll" ${b.rerolls ? '' : 'disabled'}>🎲 다시 뽑기 (${b.rerolls})</button>`;
export const chestTray = (b, sec) => `${countdown(sec)}<div class="cards loot">${b.chest.map((c) => `<button data-a="close-chest" class="${c.evolved ? 'evolved' : ''}">${icon(c.icon, 32)}<b>${c.name}</b><small>${c.tag || c.text}</small></button>`).join('')}</div>`;

const countdown = (sec) => (sec ? `<div class="count"><i style="animation-duration:${sec}s"></i></div>` : '');
/** 레벨 업 창. sec을 주면 남은 시간 막대 */
export const levelUpPanel = (b, level, sec) => `<h2>레벨 ${level}!</h2><p class="sub">하나를 고르세요</p>${countdown(sec)}
  <div class="choices">${b.choices.map((c, i) => `<button data-pick="${i}" class="${c.level === 1 ? 'new' : ''}">
    ${icon(c.icon, 44)}<span><b>${c.name}</b><small>${c.text}</small>${clsMark(c)}
    ${c.pair ? `<small class="pair${c.pair.have ? ' have' : ''}">${icon(c.pair.icon, 16)} ${c.pair.have ? '진화 짝을 가지고 있어요' : `진화 짝: ${c.pair.name}`}</small>` : ''}${mixMark(c, 16)}</span>
    <em>${c.tag}</em></button>`).join('')}</div>
  <button class="ghost" data-a="reroll" ${b.rerolls ? '' : 'disabled'}>🎲 다시 뽑기 (${b.rerolls}번 남음)</button>
  <div class="mine">${slots(b, 24, true)}</div>`;
export const chestPanel = (b, sec) => `${b.chestBoss ? `<div class="treasure" aria-hidden="true"><i class="glory"></i><b>👑</b>${Array.from({ length: 16 }, (_, i) => `<s style="--a:${i * 22.5}deg;--d:${90 + (i * 37) % 80}px;animation-delay:${(i % 4) * 0.05}s"></s>`).join('')}</div><p class="sub">보스를 쓰러뜨린 보상</p>` : ''}<h2>${b.chestBoss ? '보스의 보물!' : b.chest.some((c) => c.fused) ? '무기가 하나로 합쳐졌어요!' : b.chest.some((c) => c.evolved) ? '무기가 진화했어요!' : '보물 상자!'}</h2>${countdown(sec)}
  <div class="choices loot${b.chestBoss ? ' royal' : ''}">${b.chest.map((c, i) => `<div class="${c.evolved ? 'evolved' : ''}" style="animation-delay:${i * 0.18}s">${icon(c.icon, 44)}<span><b>${c.name}</b><small>${c.text}</small></span><em>${c.tag}</em></div>`).join('')}</div>
  <button class="cta" data-a="close-chest">받기</button>`;
export const statList = (hp, s) => `<dl class="stats">${[['체력', `${Math.ceil(hp)} / ${s.maxHp}`], ['피해', `${Math.round(s.might * 100)}%`], ['범위', `${Math.round(s.area * 100)}%`],
  ['재사용 시간', `${Math.round(s.cooldown * 100)}%`], ['이동 속도', `${Math.round(s.move * 1000) / 10}%`], ['방어', Math.round(s.armor * 10) / 10], ...(s.shield ? [['쉴드', s.shield]] : [])].map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
export function dealtList(weapons) {
  const total = weapons.reduce((n, x) => n + x.dealt, 0) || 1;
  return `<ul class="dealt">${[...weapons].sort((a, b) => b.dealt - a.dealt).map((x) => `<li>${icon(face(x), 24)}<span>${skillName(x)}</span><i><u style="width:${(x.dealt / total) * 100}%"></u></i><b>${Math.round(x.dealt).toLocaleString()}</b></li>`).join('')}</ul>`;
}
/** 같이 하기 결과: 사람마다 한 줄. rows = [{ name, color, hero, kills, weapons: [{ id, evolved }] }] */
export const teamList = (rows) => `<ul class="team">${rows.map((r) => `<li style="--c:${r.color}">${icon(`${r.hero}0`, 44)}<span><b>${esc(r.name)}</b><small>${r.weapons.map((w) => icon(face(w), 20)).join('')}</small></span><em>💀 ${r.kills.toLocaleString()}</em></li>`).join('')}</ul>`;

/** 겨루기 결과: 1등부터. rows에 rank·ko가 더 있다 */
export const rankList = (rows) => `<ul class="team">${rows.map((r) => `<li class="${r.rank === 1 ? 'first' : ''}" style="--c:${r.color}"><strong>${r.rank === 1 ? '👑' : r.rank}</strong>${icon(`${r.hero}0`, 44)}<span><b>${esc(r.name)}</b><small>${r.weapons.map((w) => icon(face(w), 20)).join('')}</small></span><em>⚔ ${r.ko}<br>💀 ${r.kills.toLocaleString()}</em></li>`).join('')}</ul>`;

/** 위쪽 정보. 값이 바뀐 것만 고친다 */
export class Hud {
  constructor(el, menuLabel = '잠깐 멈추기', menuIcon = '⏸') {
    this.el = el; this.key = '';
    el.innerHTML = `<div class="xp"><i></i><b></b></div>
      <div class="top"><span class="kills"></span><span class="time"></span><button class="round" data-a="pause" aria-label="${menuLabel}">${menuIcon}</button></div>
      <div class="zone" hidden></div><div class="slots"></div><div class="boss" hidden><b></b><div><i></i></div></div>`;
    this.q = Object.fromEntries(['.xp i', '.xp b', '.time', '.kills', '.zone', '.slots', '.boss', '.boss b', '.boss i'].map((s) => [s, el.querySelector(s)]));
  }
  /** xp 0~1, boss = { kind, ratio } 또는 없음, build = { weapons, passives }, 겨루기: zone = 구름·남은 사람 한 줄, ko = 쓰러뜨린 사람 */
  draw({ xp, level, t, kills, boss, build, zone = '', ko }) {
    const { q } = this;
    q['.xp i'].style.width = `${Math.min(100, xp * 100)}%`;
    q['.xp b'].textContent = `레벨 ${level}`; q['.time'].textContent = clock(t); q['.kills'].textContent = `${ko === undefined ? '' : `⚔ ${ko}  `}💀 ${kills.toLocaleString()}`;
    if (q['.zone'].textContent !== zone) { q['.zone'].textContent = zone; q['.zone'].hidden = !zone; }
    const key = JSON.stringify([build.weapons.map((x) => [x.id, x.evolved]), build.passives.map((x) => x.id)]);
    if (key !== this.key) { this.key = key; q['.slots'].innerHTML = slots(build, 22); }
    q['.boss'].hidden = !boss;
    if (boss) { q['.boss b'].textContent = BOSSES.find((b) => b.id === boss.kind)?.name ?? ''; q['.boss i'].style.width = `${boss.ratio * 100}%`; }
  }
}

const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
const REACH = 46;
const TAP_MS = 250; const DOUBLE_MS = 350; const TAP_MOVE = 14; const DOUBLE_NEAR = 70;
/**
 * 손가락(아무 곳이나 누르고 끌기)과 방향키·WASD. active()일 때만 키를 받는다
 * onDouble: 짧게 두 번 누르기(더블 클릭) 또는 스페이스. 한 손가락으로 달리면서 다른 손가락으로 두 번 눌러도 된다
 */
export class Controls {
  constructor(touch, { active, onTouch = () => {}, onDouble = () => {} }) {
    const downs = new Map(); let last = null; // 짧게 누른 마지막 자리
    this.keys = new Set(); this.finger = null; this.input = { x: 0, y: 0 };
    this.stick = touch.querySelector('.stick'); this.knob = this.stick.firstElementChild;
    this.off = new AbortController(); const opt = { signal: this.off.signal };
    touch.addEventListener('pointerdown', (e) => {
      if (!active()) return;
      const now = performance.now(); const near = last && now - last.at < DOUBLE_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < DOUBLE_NEAR;
      last = null; if (near) onDouble();
      downs.set(e.pointerId, { x: e.clientX, y: e.clientY, at: now, near });
      if (this.finger) return;
      onTouch();
      this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { touch.setPointerCapture(e.pointerId); } catch {}
      this.stick.classList.remove('rest'); this.stick.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; this.knob.style.transform = '';
    }, opt);
    touch.addEventListener('pointermove', (e) => {
      if (this.finger?.id !== e.pointerId) return;
      let dx = e.clientX - this.finger.x; let dy = e.clientY - this.finger.y; const d = Math.hypot(dx, dy);
      if (d > REACH) { dx *= REACH / d; dy *= REACH / d; }
      const k = d < 6 ? 0 : 1 / Math.min(d, REACH); // 조금만 끌어도 제 속도로
      this.input = { x: dx * k, y: dy * k };
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
    }, opt);
    touch.addEventListener('pointerup', (e) => {
      const d = downs.get(e.pointerId); downs.delete(e.pointerId); const now = performance.now();
      if (d && !d.near && now - d.at < TAP_MS && Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP_MOVE) last = { x: d.x, y: d.y, at: now };
    }, opt);
    touch.addEventListener('pointercancel', (e) => downs.delete(e.pointerId), opt);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) touch.addEventListener(t, (e) => { if (this.finger?.id === e.pointerId) this.drop(); }, opt);
    touch.addEventListener('contextmenu', (e) => e.preventDefault(), opt);
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !active()) return;
      if (e.code === 'Space' && !e.target.closest?.('button')) { e.preventDefault(); if (!e.repeat) onDouble(); return; }
      if (!KEYS[e.code]) return;
      this.keys.add(e.code); e.preventDefault();
    }, opt);
    addEventListener('keyup', (e) => this.keys.delete(e.code), opt);
    addEventListener('blur', () => this.keys.clear(), opt);
  }
  /** 기술 게이지: 테두리의 초록 줄이 30초 동안 차오르고, 다 차면 배경색이 바뀐다. cool = 남은 초, 없으면(구경 중) 숨긴다 */
  /** cool = p.cool, max = 연달아 쓸 수 있는 횟수. 둘 이상이면 지금 쓸 수 있는 횟수를 가운데에 적는다 */
  gauge(cool, max = 1) {
    const key = cool === undefined ? 'none' : `${max}:${Math.ceil(cool * 10)}`; if (key === this.gaugeKey) return; this.gaugeKey = key;
    this.stick.hidden = cool === undefined; if (cool === undefined) return;
    const left = Math.max(0, max - Math.ceil(cool / SKILL_COOLDOWN - 1e-9));
    this.stick.classList.toggle('ready', left > 0); this.stick.style.setProperty('--fill', `${cool > 0 ? (1 - (cool % SKILL_COOLDOWN || SKILL_COOLDOWN) / SKILL_COOLDOWN) * 100 : 100}%`); this.knob.textContent = max > 1 ? left : '';
  }
  /** 손을 떼면 아래쪽 제자리에서 흐리게 게이지를 보여 준다 */
  drop() { this.finger = null; this.stick.classList.add('rest'); this.stick.style.transform = ''; this.knob.style.transform = ''; this.input = { x: 0, y: 0 }; }
  reset() { this.drop(); this.keys.clear(); }
  read() {
    if (!this.keys.size) return this.input;
    let x = 0; let y = 0;
    for (const k of this.keys) { x += KEYS[k][0]; y += KEYS[k][1]; }
    return { x: Math.sign(x), y: Math.sign(y) };
  }
  close() { this.off.abort(); }
}
