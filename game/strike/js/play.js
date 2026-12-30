// 새 비행기 슈팅 게임의 화면 부품: 조작·글자·소리·모형 받기. 혼자(app.js)와 같이(room-view.js)가 같이 쓴다
import { makeLand } from '../../skies/js/land.js?v=6f6a9b96';
import { Renderer } from '../../skies/js/render.js?v=6f6a9b96';
import * as sound from '../../skies/js/sound.js?v=6f6a9b96';
import { FX_SIZES } from '../../survivor3d/js/fxsheet.js?v=6f6a9b96';
import { esc, isTypingTarget } from '../../common/util.js?v=6f6a9b96';
import { Scene, light } from './scene.js?v=6f6a9b96';
import { readGlb, picture } from './glb.js?v=6f6a9b96';
import { STAGE1, IRONWING, SIZE, DODGE, FIELD, ME } from './data.js?v=6f6a9b96';
import { dragonship } from './dragonship.js?v=6f6a9b96';
import * as store from './store.js?v=6f6a9b96';

export const NAME = '새 비행기 슈팅';
export const TEST = new URLSearchParams(location.search).has('local'); export const isOpen = (p) => TEST || p.ready !== false;
export const HOW = `<ul><li><b>휴대폰</b>: 화면을 누른 채 끌면 비행기가 그만큼 움직여요. 총은 저절로 나가요</li><li><b>컴퓨터</b>: 마우스를 따라가요. 방향키·WASD로도 돼요. 스페이스 = 필살, X = 폭탄</li><li><b>P</b>를 먹으면 총이 세지고, <b>B</b>를 먹으면 폭탄이 늘어요. 폭탄은 화면의 총알도 지워요</li><li>맞는 자리는 비행기 <b>한가운데 작은 점</b>뿐이에요</li><li>보스는 <b>무기를 하나씩 부술 수 있어요</b>. 부서진 무기는 더 쏘지 못해요</li><li>보스가 큰 기술을 쓰면 <b>뒤에서 보는 3D</b>로 바뀌어요. 고리와 벽을 피해 버티면 보스가 멈칫해요</li></ul>`;
/** 소리·음악 단추와 누르기 */
export const sounds = () => { const s = store.load(); return `<button data-a="music" aria-pressed="${s.music}" aria-label="배경음악">${s.music ? '🎵' : '🔇'}</button><button data-a="sound" aria-pressed="${s.sound}" aria-label="효과음">${s.sound ? '🔊' : '🔈'}</button>`; };
export function soundClick(root, a) { if (a !== 'sound' && a !== 'music') return false; const v = !store.load()[a]; store.save({ [a]: v }); (a === 'sound' ? sound.setSound : sound.setMusic)(v); for (const b of root.querySelectorAll(`[data-a="${a}"]`)) { b.textContent = a === 'sound' ? (v ? '🔊' : '🔈') : v ? '🎵' : '🔇'; b.setAttribute('aria-pressed', v); } return true; }
const lands = new Map(); export const landReady = (p) => lands.has(p.id); export const landOf = (p) => { if (!lands.has(p.id)) lands.set(p.id, makeLand(p.land.seed, undefined, p.land)); return lands.get(p.id); };
/**
 * @param {HTMLElement} root .strike 상자
 * @param {{ stage: () => Stage, active: () => boolean, onMenu(), least?: number }} o least = 화면 높이의 절반이 적어도 몇 칸(여럿이면 모두 같은 넓이)
 */
export function makeView(root, { stage, active, onMenu, least = 150, menu = '⏸', menuName = '멈춤' }) {
root.innerHTML = `<canvas class="view"></canvas><canvas class="over"></canvas><div class="touch"></div><div class="hud" hidden><div class="top"><span class="lives"></span><span class="score">0</span><button data-a="pause" aria-label="${menuName}">${menu}</button></div><div class="mates"></div><div class="boss" hidden><span></span><small></small><div class="bar"><i></i></div></div><div class="say" role="status"></div><div class="power"></div><div class="keys"><button data-a="special">⚡<small>필살</small></button><button data-a="bomb">💣<small></small></button></div></div><div class="screen"></div>`;
const $ = (s) => root.querySelector(s); const over = $('.over'); const pen = over.getContext('2d'); const renderer = new Renderer($('.view'), 'top'); const settings = store.load(); sound.setSound(settings.sound); sound.setMusic(settings.music); let scene = null; let said = 0; let pops = []; let names = []; let fx = '기다림'; let wing = '기다림'; let closed = false;
const push = { du: 0, dv: 0, bomb: false, special: false }; const keys = new Set(); let finger = null; let mouse = null; const quit = new AbortController(); const on = (t, type, f) => t.addEventListener(type, f, { signal: quit.signal });

// ───── 조작: 끄는 만큼 움직인다 ─────
const unit = () => { const a = innerWidth / innerHeight; const top = (2 * view.H) / innerHeight; const deep = (2 * Math.max((DODGE.w + 8) / a, DODGE.h + 20)) / innerHeight; return stage().three ? deep / 0.85 : top; };
const touch = $('.touch'); touch.addEventListener('contextmenu', (e) => e.preventDefault());
touch.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; if (finger) return; finger = { id: e.pointerId, x: e.clientX, y: e.clientY }; touch.setPointerCapture?.(e.pointerId); });
touch.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { mouse = { x: e.clientX, y: e.clientY }; return; } if (finger?.id !== e.pointerId) return; const k = unit() * 1.2; push.du += (e.clientX - finger.x) * k; push.dv -= (e.clientY - finger.y) * k; finger.x = e.clientX; finger.y = e.clientY; }); for (const t of ['pointerup', 'pointercancel']) on(window, t, (e) => { if (finger?.id === e.pointerId) finger = null; });
on(window, 'keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return; keys.add(e.code); if (e.repeat) return; if (e.code === 'Escape' || e.code === 'KeyP') { onMenu(); return; } if (!active()) return; if (e.code === 'Space' || e.code === 'KeyZ') { e.preventDefault(); push.special = true; } else if (e.code === 'KeyX' || e.code === 'KeyB') push.bomb = true; if (e.code.startsWith('Arrow')) { e.preventDefault(); mouse = null; } }); on(window, 'keyup', (e) => keys.delete(e.code)); on(window, 'blur', () => keys.clear());
function read() {
  const s = stage();  const k = (...l) => l.some((c) => keys.has(c)); const o = { x: k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA'), y: k('ArrowUp', 'KeyW') - k('ArrowDown', 'KeyS'), du: push.du, dv: push.dv, bomb: push.bomb, special: push.special }; push.du = push.dv = 0; push.bomb = push.special = false;
  if (mouse && !o.x && !o.y) { const n = unit(); const { p } = s; const u = (mouse.x - innerWidth / 2) * n; const v = (innerHeight / 2 - mouse.y) * n; const [a, b] = s.three ? [u - p.x, v - p.y] : [u - p.u, v - p.v]; const l = Math.hypot(a, b); const m = Math.min(1, 7 / (l || 1)); o.du += a * m; o.dv += b * m; } return o;
}

const say = (text, small = '', kind = '', time = 1.8) => { const e = $('.say'); e.className = `say ${kind}`; e.innerHTML = `${text}${small ? `<small>${small}</small>` : ''}`; said = time; };
for (const a of ['bomb', 'special']) $(`[data-a="${a}"]`).addEventListener('pointerdown', (e) => { e.preventDefault(); if (active()) push[a] = true; });
const resize = () => { if (!scene) return; view.H = renderer.camera.high(innerWidth / innerHeight); renderer.resize(innerWidth, innerHeight); const d = Math.min(2, devicePixelRatio || 1); over.width = innerWidth * d; over.height = innerHeight * d; pen.setTransform(d, 0, 0, d, 0, 0); }; on(window, 'resize', resize);

// ───── 생긴 일 → 말·소리·점수 글자 ─────
const PART = { turret: '포탑', main: '큰 포탑', hatch: '발사구', engine: '엔진', canopy: '조종석', gun: '작은 포', bridge: '지휘탑', launcher: '발사구' };
function hear(events) {
  const s = stage(); const plan = s.plan; const who = (i) => names[i]?.name ?? '친구'; const mine = (e) => e.pl === undefined || e.pl === s.index;
  for (const e of events) {
    if (e.type === 'boom' && e.size >= 0.5) sound.play({ type: 'boom', size: e.size }); else if (['launch', 'warn', 'hit', 'hurt', 'down', 'pick', 'clear'].includes(e.type)) { if (mine(e) || !['hurt', 'down'].includes(e.type)) sound.play(e); } else if (e.type === 'break') sound.play({ type: 'boom', size: 1.3 }); else if (e.type === 'bomb') sound.play({ type: 'boom', size: 1.4 }); else if (e.type === 'special') { sound.play({ type: 'lock' }); sound.play({ type: 'launch' }); } else if (e.type === 'fight' || e.type === 'back') sound.play({ type: 'wave' }); else if (e.type === 'three') sound.play({ type: 'warn' }); else if (e.type === 'through') sound.play({ type: 'reload' });
    if (e.type === 'down' && s.players.length > 1) { if (mine(e)) say('격추됐어요', '낙하산이 펴지면 친구가 와서 구해 줄 거예요', 'bad', 3.4); else say(`${esc(who(e.pl))} 님이 떨어졌어요`, '낙하산에 닿으면 구할 수 있어요', 'bad', 2.6); } else if (e.type === 'rescue') { sound.play({ type: 'reload' }); say(mine(e) ? '돌아왔어요!' : `${esc(who(e.pl))} 님이 돌아왔어요!`, '', 'good', 1.6); }
    if (e.type === 'warn') { say('위험!', plan.warn, 'bad', 3); sound.playMusic('boss', 0.8); } else if (e.type === 'three') say(...({ wall: ['초록 고리로!', '총알 벽의 빈자리를 지나가세요'], missile: ['피하세요!', '붉은 고리가 겹치면 맞아요'], strafe: ['옆구리를 노려요!', '흰 점을 초록 고리에 맞추면 발사구가 부서져요'] })[e.how], 'bad', 3); else if (e.type === 'back') say(e.clean ? (e.how === 'strafe' ? '발사구를 모두 부쉈어요! +5,000' : '한 번도 안 맞았어요! +5,000') : '버텼어요!', '보스가 멈칫한 동안 두 배로 아파요', 'good', 2.4); else if (e.type === 'break' && s.three) sound.play({ type: 'pick' }); else if (e.type === 'break') { pops.push({ u: e.u, v: e.v, text: `${PART[e.kind]} 파괴 +${e.score.toLocaleString()}`, t: 0, big: true }); if (e.all) say('무기를 모두 부쉈어요!', '', 'good'); } else if (e.type === 'kill') pops.push({ u: e.u, v: e.v, text: e.score.toLocaleString(), t: 0, big: e.kind === 'boss' }); else if (e.type === 'pick') pops.push({ u: e.u, v: e.v, text: e.kind === 'power' ? '강화!' : '폭탄 +1', t: 0, big: true });
  }
}
let shown = ''; let mates = ''; function board(dt) {
  const st = stage(); const { p, boss, score } = st; if (st.players.length > 1) { const t = st.players.filter((q) => q !== p).map((q) => `<span style="--c:${light(names[q.i]?.color ?? '#888888', 0.3)}" class="${q.down ? 'down' : ''}"><i></i>${esc(names[q.i]?.name ?? '친구')} ${q.down ? '🪂' : `×${q.lives}`}</span>`).join(''); if (t !== mates) { mates = t; $('.mates').innerHTML = t; } } const s = `${p.lives}|${score}|${p.bombs}|${p.power}|${p.charge.toFixed(2)}|${boss ? Math.ceil(boss.hp) : ''}|${boss?.entered}`; if (s !== shown) { shown = s; $('.lives').textContent = `✈️ ×${p.lives}`; $('.score').textContent = score.toLocaleString(); const b = $('[data-a="bomb"]'); b.lastChild.textContent = p.bombs; b.classList.toggle('no', !p.bombs); b.setAttribute('aria-label', `폭탄 ${p.bombs}개`); const k = $('[data-a="special"]'); k.style.setProperty('--k', p.charge); k.classList.toggle('hot', p.charge >= 1); $('.power').innerHTML = `강화 ${Array.from({ length: ME.power }, (_, i) => `<i class="${i < p.power ? 'on' : ''}"></i>`).join('')}`; const box = $('.boss'); box.hidden = !boss?.entered || boss.dead; if (boss) { box.children[0].textContent = boss.data.name; box.children[1].textContent = `무기 ${boss.parts.filter((q) => !q.dead).length}개 남음`; const bar = $('.bar'); bar.innerHTML ||= '<i></i>'; if (bar.dataset.of !== boss.data.name) { bar.dataset.of = boss.data.name; bar.innerHTML = `<i></i>${boss.data.gates.map((g) => `<b style="left:${g * 100}%"></b>`).join('')}`; } bar.firstChild.style.transform = `scaleX(${boss.hp / boss.maxHp})`; } }
  const at = st.k3 < 0.5 ? [p.u, p.v] : [9e9, 0]; const n = innerHeight / (2 * view.H); for (const [a, side] of [['bomb', 1], ['special', -1]]) $(`[data-a="${a}"]`).classList.toggle('near', Math.abs(innerWidth / 2 + at[0] * n - (side > 0 ? innerWidth - 47 : 47)) < 66 && innerHeight / 2 - at[1] * n > innerHeight - 175);
  if (said > 0 && (said -= dt) <= 0) $('.say').textContent = '';
}
/** 점수 글자, 옆의 그늘, 맞았을 때 붉은 테 */
function ink(dt, playing = true) {
  const st = stage(); const w = innerWidth; const h = innerHeight; pen.clearRect(0, 0, w, h); const k = h / (2 * view.H); const side = w / 2 - (FIELD.w + 4) * k; const flat = 1 - st.k3; if (side > 4 && flat > 0) { for (const s of [0, 1]) { const g = pen.createLinearGradient(s ? w - side : side, 0, s ? w : 0, 0); g.addColorStop(0, 'rgba(28,20,48,0)'); g.addColorStop(0.12, `rgba(28,20,48,${0.45 * flat})`); g.addColorStop(1, `rgba(28,20,48,${0.75 * flat})`); pen.fillStyle = g; pen.fillRect(s ? w - side : 0, 0, side, h); } }
  if (st.p.hurt > 0 && playing) { const g = pen.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.62); g.addColorStop(0, 'rgba(232,50,40,0)'); g.addColorStop(1, `rgba(232,50,40,${st.p.hurt})`); pen.fillStyle = g; pen.fillRect(0, 0, w, h); }
  if (!playing) return; pen.textAlign = 'center'; pen.lineJoin = 'round'; if (st.players.length > 1) tags(st, w, h, k); for (const o of pops) { o.t += dt; if (st.k3 > 0.1) continue; pen.globalAlpha = Math.min(1, (1.1 - o.t) * 3); pen.font = `800 ${o.big ? 15 : 12}px system-ui, sans-serif`; const x = Math.max(60, Math.min(w - 60, w / 2 + o.u * k)); const y = h / 2 - o.v * k - 16 - o.t * 26; pen.lineWidth = 4; pen.strokeStyle = '#1c1430'; pen.strokeText(o.text, x, y); pen.fillStyle = o.big ? '#ffe07a' : '#ffffff'; pen.fillText(o.text, x, y); } pen.globalAlpha = 1; pops = pops.filter((o) => o.t < 1.1).slice(-14);
}
/** 친구 비행기의 이름표와 낙하산의 남은 시간. 3D에서는 앞을 가리지 않게 작게 */
function tags(st, w, h, k) {
  const put = (t, x, y, color, size = 12) => { pen.font = `800 ${size}px system-ui, sans-serif`; pen.lineWidth = 4; pen.strokeStyle = '#1c1430'; pen.strokeText(t, x, y); pen.fillStyle = color; pen.fillText(t, x, y); };
  for (const p of st.players) { const n = names[p.i]; if (!n || st.k3 > 0.05) continue; const c = p.chute; if (c) { if (p === st.p || c.t < 0) { put(`${p === st.p ? '나' : n.name} ${c.t < 0 ? Math.ceil(-c.t) : '구해 주세요!'}`, w / 2 + c.u * k, h / 2 - c.v * k - (c.t < 0 ? 0 : 22), '#ffe07a', 13); } else put(`${n.name} · 닿아서 구하기`, w / 2 + c.u * k, h / 2 - c.v * k - 22, '#ffe07a', 13); } else if (!p.down && p !== st.p) put(n.name, w / 2 + p.u * k, h / 2 - p.v * k + 21 * k, light(n.color, 0.5)); }
}

/** 이펙트 그림과 보스 모형은 뒤에서 받는다. 못 받으면 이펙트 그림 없이, 보스는 간단한 모형으로 */
function fetchArt() {
  const pic = new Image(); pic.onload = () => { if (closed) return; if (pic.width === FX_SIZES[0][0]) renderer.sheet(pic); fx = '받음'; }; pic.onerror = () => { fx = '못 받음'; }; pic.src = new URL('../../survivor3d/img/fx.webp', import.meta.url).href;
  const get = async (left) => { try { const r = await fetch(new URL(`../${IRONWING.file}`, import.meta.url)); if (!r.ok) throw new Error(String(r.status)); const m = await readGlb(await r.arrayBuffer(), picture, { scale: SIZE, art: true }); if (closed) return; scene.setBoss('ironwing', m); wing = '받음'; } catch (e) { if (closed) return; if (left) setTimeout(() => get(left - 1), 3000); else { wing = '못 받음'; console.error(e); } } }; get(3);
}
const view = {
  H: least, renderer, screen: $('.screen'), hud: $('.hud'), say, hear, board, ink, read, $, get scene() { return scene; }, get ready() { return { fx, wing }; },
  /** WebGL을 켠다 (안 되면 오류를 던진다) */
  open() { renderer.load(landOf(STAGE1)); scene = new Scene(renderer); renderer.camera.least = least; scene.setBoss('dragon', dragonship()); resize(); fetchArt(); },
  /** 새 판. crew = [{ name, color }] 자리 순서대로 */
  begin(plan, crew = []) { names = crew; mates = shown = ''; $('.mates').innerHTML = ''; scene.setStage(plan, landOf(plan)); scene.setCrew(crew.map((c) => c.color)); scene.reset(); pops = []; view.hud.hidden = false; $('.boss').hidden = true; view.drop(); say(`${plan.id}판`, plan.name); },
  /** 쌓인 조작을 버린다 */
  drop() { Object.assign(push, { du: 0, dv: 0, bomb: false, special: false }); finger = null; },
  /** 이번에 못 쓴 조작을 돌려놓는다 */
  keep(o) { push.du += o.du; push.dv += o.dv; push.bomb ||= o.bomb; push.special ||= o.special; },
  close() { closed = true; quit.abort(); renderer.dispose(); },
};
return view;
}
export { sound, store };
