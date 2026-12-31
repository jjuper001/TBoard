// 새 비행기 슈팅 게임의 화면 부품: 조작·글자·소리·모형 받기. 혼자(app.js)와 같이(room-view.js)가 같이 쓴다
import { makeLand } from '../../skies/js/land.js?v=9d5687ab';
import { Renderer } from '../../skies/js/render.js?v=9d5687ab';
import * as sound from './audio.js?v=9d5687ab';
import { Rig } from './rig.js?v=9d5687ab';
import { GIANTS } from './bosses.js?v=9d5687ab';
import { CRAFT } from './skins.js?v=9d5687ab';
import { FX_SIZES } from '../../survivor3d/js/fxsheet.js?v=9d5687ab';
import { esc, isTypingTarget } from '../../common/util.js?v=9d5687ab';
import { Scene, light } from './scene.js?v=9d5687ab';
import { Cabin } from './cabin.js?v=9d5687ab';
import { readGlb, picture } from './glb.js?v=9d5687ab';
import { Flick, Pair } from './flick.js?v=9d5687ab';
import { STAGE1, IRONWING, SIZE, DODGE, FIELD, JETS } from './data.js?v=9d5687ab';
import * as store from './store.js?v=9d5687ab';

export const NAME = '새 비행기 슈팅';
export const TEST = new URLSearchParams(location.search).has('local'); export const isOpen = (p) => TEST || p.ready !== false;
/** 샛별의 날개 끝까지(모형 칸) */
const SPAN = 16.5;
export const HOW = `<ul><li><b>휴대폰</b>: 화면을 누른 채 끌면 비행기가 그만큼 움직여요. 총은 저절로 나가요</li><li><b>컴퓨터</b>: 마우스를 따라가요. 방향키·WASD로도 돼요. 스페이스 = 회피 기동, X = 필살기</li><li>화면을 <b>두 번 빠르게</b> 눌러도(더블클릭) 회피 기동이 나가요</li><li>앞으로 <b>빠르게 쭉 밀면서 바로 떼면</b>(위로 플릭) 필살기가 나가요</li><li><b>두 손가락</b>을 함께 위로 끌면 보는 자리가 위 → 3인칭 → 1인칭으로 바뀌고, 아래로 끌면 거꾸로 돌아와요 (컴퓨터는 V)</li><li><b>비행기마다 무기가 달라요</b>: 기관포 · 관통탄 · 폭발 포탄 · 레이저 · 물결탄 · 화염</li><li><b>P</b> = 총이 세져요 · <b>B</b> = 필살기 +1 · <b>E</b> = 회피 기동을 더 자주(쿨타임 5초 → 2초까지)</li><li>💣 <b>필살기</b>: 하늘로 한 바퀴 돌며 <b>대형 폭탄</b>과 미사일을 퍼부어요. 도는 동안은 안 맞고, 터지면 화면의 총알도 지워져요</li><li>🌀 <b>회피 기동</b>: 옆으로 구르며 잠깐 안 맞아요. 적이 <b>반짝</b>이면 유도 미사일이 와요. 총으로 못 떨어뜨리고, 비행기 앞의 <b>노란 게이지</b>가 다 차는 순간 회피 기동으로만 따돌릴 수 있어요. 단추 테두리의 게이지도 똑같이 차요. 반짝이는 적을 먼저 잡으면 안 나와요</li><li>맞는 자리는 비행기 <b>한가운데 작은 점</b>뿐이에요. 총알을 아슬아슬하게 스치면 회피 쿨타임이 줄어요</li><li>보스는 <b>무기를 하나씩 부술 수 있어요</b>. 부서진 무기는 더 쏘지 못해요</li><li>해룡과 싸울 때는 <b>옆으로 날아가 조종석에서</b> 봐요. 끌어서 조준기를 발사구에 맞추고, 조준점이 화면 끝에 닿은 뒤 <b>더 밀면 기체가 돌아서</b> 옆을 볼 수 있어요(같이 하면 나란히 나는 친구가 보여요). 손을 떼면 앞으로 돌아와요. 날아오는 미사일은 조준점을 겹치기만 하면 <b>쏘아서 터뜨리거나</b>, 붉은 고리가 다가오면 조준기를 옮겨 피해요</li><li>보스가 큰 기술을 쓰면 <b>뒤에서 보는 3D</b>로 바뀌어요. 미사일과 쏟아지는 총알을 피해 버티면 보스가 멈칫해요</li></ul>`;
/** 비행기 여섯을 그림으로 고르는 단추들 (혼자·같이 공통). 그림은 img/jets.webp 한 장, CRAFT 순서 */
export const jetPicker = (now, off = false) => `<div class="jets" role="group" aria-label="비행기 고르기">${CRAFT.map((n, i) => `<button data-jet="${n}" aria-pressed="${n === now}" ${off ? 'disabled' : ''}>${jetIcon(i)}<small>${JETS[n].name}</small></button>`).join('')}</div>`;
export const jetIcon = (i) => `<i class="jet-pic" style="--i:${i}" aria-hidden="true"></i>`;
/** 소리·음악 단추와 누르기 */
export const sounds = () => { const s = store.load(); return `<button data-a="music" aria-pressed="${s.music}" aria-label="배경음악">${s.music ? '🎵' : '🔇'}</button><button data-a="sound" aria-pressed="${s.sound}" aria-label="효과음">${s.sound ? '🔊' : '🔈'}</button>`; };
export function soundClick(root, a) { if (a !== 'sound' && a !== 'music') return false; const v = !store.load()[a]; store.save({ [a]: v }); (a === 'sound' ? sound.setSound : sound.setMusic)(v); for (const b of root.querySelectorAll(`[data-a="${a}"]`)) { b.textContent = a === 'sound' ? (v ? '🔊' : '🔈') : v ? '🎵' : '🔇'; b.setAttribute('aria-pressed', v); } return true; }
const LOAD_MS = 45000; /** 받는 동안의 화면 */
export const loadingHTML = (p) => `<div class="menu loading"><h1>${p.id}판</h1><p class="best">${p.name}</p><p>출격 준비 중…</p><div class="load" role="progressbar" aria-label="준비"><i></i></div></div>`;
const lands = new Map(); export const landReady = (p) => lands.has(p.id); export const landOf = (p) => { if (!lands.has(p.id)) lands.set(p.id, makeLand(p.land.seed, undefined, p.land)); return lands.get(p.id); };
/**
 * @param {HTMLElement} root .strike 상자
 * @param {{ stage: () => Stage, active: () => boolean, onMenu(), least?: number }} o least = 화면 높이의 절반이 적어도 몇 칸(여럿이면 모두 같은 넓이)
 */
export function makeView(root, { stage, active, onMenu, least = 150, menu = '⏸', menuName = '멈춤' }) {
root.innerHTML = `<canvas class="view"></canvas><canvas class="over"></canvas><div class="touch"></div><div class="hud" hidden><div class="top"><span class="lives"></span><span class="score">0</span><button data-a="pause" aria-label="${menuName}">${menu}</button></div><div class="mates"></div><div class="combo" hidden><b></b><small>연속 격추</small></div><div class="boss" hidden><span></span><small></small><div class="bar"><i></i></div></div><div class="say" role="status"></div><div class="power"></div><div class="keys"><button data-a="bomb">💣<small></small></button><button data-a="evade">🌀<small></small></button></div></div><div class="screen"></div>`;
const $ = (s) => root.querySelector(s); const over = $('.over'); const pen = over.getContext('2d'); const renderer = new Renderer($('.view'), 'top'); const settings = store.load(); sound.setSound(settings.sound); sound.setMusic(settings.music); let scene = null; let said = 0; let drums = 0; /* 보스 음악까지 남은 시간 */ let fallen = false; let full = 1; let flash = 0; let alarm = 0; let white = 0; let told = 0; let dives = 0; let pops = []; let names = []; let fx = '기다림'; let wing = '기다림'; let closed = false;
const push = { du: 0, dv: 0, bomb: false, evade: false }; const keys = new Set(); let finger = null; let mouse = null; const quit = new AbortController(); const on = (t, type, f) => t.addEventListener(type, f, { signal: quit.signal });

// ───── 조작: 끄는 만큼 움직인다 ─────
const unit = () => { const a = innerWidth / innerHeight; const top = (2 * view.H) / innerHeight; const deep = (2 * Math.max((DODGE.w + 8) / a, DODGE.h + 20)) / innerHeight; return stage().three ? deep / 0.85 : top; };
const touch = $('.touch'); touch.addEventListener('contextmenu', (e) => e.preventDefault());
const flick = new Flick(); let held = null; /** 위로 플릭 = 필살기. 미느라 앞으로 나간 만큼은 되돌려 적에게 부딪히지 않게 한다 */ const thrown = (e) => { const f = flick.end(e.timeStamp, root.clientHeight || innerHeight); if (!f || !active() || !(stage().p.bombs > 0) || stage().p.loop !== null) return; push.bomb = true; if (e.pointerType !== 'mouse') { const k = unit() * 1.2; push.du -= f.x * k; push.dv += f.y * k; } };
/** 두 손가락으로 함께 위로 끌면 위에서 → 3인칭 → 1인칭, 아래로 끌면 거꾸로 (사용자 요청 2026-12-31). 알아본 순간 그동안 비행기가 끌려간 만큼은 되돌리고, 손가락을 뗄 때까지 비행기는 안 움직인다 */
const LOOKS = ['위에서 보기', '3인칭', '1인칭']; const pair = new Pair(); const down = new Set(); let drawn = null; const turn = (n) => { if (!active()) return; const to = Math.max(0, Math.min(2, (scene.look ?? 0) + n)); if (to === scene.look) return; scene.look = to; say(LOOKS[to], '', '', 1.1); sound.play({ type: 'button' }); };
let tap = { t: -1e9, x: 0, y: 0 }; touch.addEventListener('pointerdown', (e) => { view.tapped = true; /* 두 번 빠르게 누르면 회피 기동 (휴대폰·마우스) */ if (e.pointerType !== 'mouse') { pair.down(e.pointerId, e.clientX, e.clientY); if (pair.on) { held = null; flick.start(0, 0, 0); drawn = { du: 0, dv: 0 }; } } const near = !down.has(tap.id) /* 두 손가락을 함께 댄 것은 아니다 */ && e.timeStamp - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 70; if (near && active()) push.evade = true; down.add(e.pointerId); tap = { t: near ? -1e9 : e.timeStamp, x: e.clientX, y: e.clientY, id: e.pointerId }; if (held === null && !pair.on) { held = e.pointerId; flick.start(e.timeStamp, e.clientX, e.clientY); } if (e.pointerType === 'mouse') return; if (finger) return; finger = { id: e.pointerId, x: e.clientX, y: e.clientY }; touch.setPointerCapture?.(e.pointerId); });
touch.addEventListener('pointermove', (e) => { if (held === e.pointerId) flick.move(e.timeStamp, e.clientX, e.clientY); if (e.pointerType === 'mouse') { mouse = { x: e.clientX, y: e.clientY }; return; } const step = pair.move(e.pointerId, e.clientX, e.clientY); if (step) { if (drawn) { push.du -= drawn.du; push.dv -= drawn.dv; drawn = null; } turn(step); } if (finger?.id !== e.pointerId) return; const k = unit() * 1.2; const du = (e.clientX - finger.x) * k; const dv = (finger.y - e.clientY) * k; finger.x = e.clientX; finger.y = e.clientY; if (pair.used) return; if (pair.on && drawn) { drawn.du += du; drawn.dv += dv; } push.du += du; push.dv += dv; }); for (const t of ['pointerup', 'pointercancel']) on(window, t, (e) => { down.delete(e.pointerId); pair.up(e.pointerId); if (held === e.pointerId) { held = null; if (t === 'pointerup') thrown(e); } if (finger?.id === e.pointerId) { const o = pair.left; finger = o ? { id: o.id, x: o.x, y: o.y } : null; } });
on(window, 'keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return; keys.add(e.code); if (e.repeat) return; if (e.code === 'Escape' || e.code === 'KeyP') { onMenu(); return; } if (!active()) return; if (e.code === 'KeyV') turn(scene.look === 2 ? -2 : 1); if (e.code === 'Space') { e.preventDefault(); push.evade = true; } else if (['KeyX', 'KeyZ', 'KeyB'].includes(e.code)) push.bomb = true; if (e.code.startsWith('Arrow')) { e.preventDefault(); mouse = null; } }); on(window, 'keyup', (e) => keys.delete(e.code)); on(window, 'blur', () => keys.clear());
function read() {
  const s = stage();  const k = (...l) => l.some((c) => keys.has(c)); const o = { x: k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA'), y: k('ArrowUp', 'KeyW') - k('ArrowDown', 'KeyS'), du: push.du, dv: push.dv, bomb: push.bomb, evade: push.evade, hold: !!finger }; push.du = push.dv = 0; push.bomb = push.evade = false;
  if (mouse && !o.x && !o.y) { const n = unit(); const { p } = s; const u = (mouse.x - innerWidth / 2) * n; const v = (innerHeight / 2 - mouse.y) * n; const [a, b] = s.three ? [u - p.x, v - p.y] : [u - p.u, v - p.v]; const l = Math.hypot(a, b); const m = Math.min(1, 7 / (l || 1)); o.du += a * m; o.dv += b * m; } return o;
}

const say = (text, small = '', kind = '', time = 1.8) => { const e = $('.say'); e.className = `say ${kind}`; e.innerHTML = `${text}${small ? `<small>${small}</small>` : ''}`; said = time; };
for (const a of ['bomb', 'evade']) $(`[data-a="${a}"]`).addEventListener('pointerdown', (e) => { e.preventDefault(); if (active()) push[a] = true; });
const resize = () => { if (!scene) return; view.H = renderer.camera.high(innerWidth / innerHeight); renderer.resize(innerWidth, innerHeight); const d = Math.min(2, devicePixelRatio || 1); over.width = innerWidth * d; over.height = innerHeight * d; pen.setTransform(d, 0, 0, d, 0, 0); }; on(window, 'resize', resize);

// ───── 생긴 일 → 말·소리·점수 글자 ─────
const PART = { turret: '포탑', main: '큰 포탑', hatch: '발사구', engine: '엔진', canopy: '조종석', gun: '작은 포', bridge: '지휘탑', weak: '약점', door: '폭탄 창', core: '심장', horn: '머리', claw: '집게', tail: '꼬리 포', nose: '기수 포', fist: '주먹 포', head: '머리', eye: '눈', jaw: '턱', tip: '다리 끝 포', pod: '미사일 통', lance: '광선 창', car: '열차 칸', seg: '지네 마디' };
const smooth = (k) => k * k * (3 - 2 * k);
function hear(events) {
  const s = stage(); const plan = s.plan; const who = (i) => names[i]?.name ?? '친구'; const mine = (e) => e.pl === undefined || e.pl === s.index;
  for (const e of events) {
    if (e.type === 'gun' && mine(e)) sound.play({ type: 'vulcan' }); else if (e.type === 'graze' && mine(e)) { sound.play({ type: 'near' }); pops.push({ u: e.u, v: e.v + 6, text: '스침!', t: 0.3 }); } else if (e.type === 'boom' && e.size >= 0.5) sound.play({ type: e.size >= 1.2 ? 'burst' : 'boom', size: e.size }); else if (['launch', 'warn', 'hit', 'hurt', 'down', 'pick', 'clear'].includes(e.type)) { if (e.type === 'down') { /* 떨어질 때는 맞은 소리만(방금 hurt로 났으면 다시 안 낸다). 게임 오버 소리는 모두 떨어졌을 때 한 번(board) */ if (mine(e) && !(s.p.hurt > 0)) sound.play({ type: 'hurt' }); } else if (mine(e) || e.type !== 'hurt') sound.play(e); } else if (e.type === 'break' || e.type === 'shot3') sound.play({ type: 'burst' }); else if (e.type === 'bomb') { sound.play({ type: 'big' }); white = 0.22; view.stop = 0.09; } else if (e.type === 'loop') sound.play({ type: 'special' }); else if (e.type === 'drop') sound.play({ type: 'whistle' }); else if (e.type === 'sortie') { $('.hud').classList.remove('intro'); sound.play({ type: 'soar' }); say(`${plan.id}판`, plan.name); } else if (e.type === 'evade') { if (mine(e)) sound.play({ type: 'roll' }); } else if (e.type === 'glint') { sound.play({ type: 'lock' }); if (told++ < 2) say('유도 미사일!', '노란 게이지가 다 차는 순간 회피를 누르세요', 'bad', 2.2); } else if (e.type === 'fire') sound.play({ type: 'launch' }); else if (e.type === 'charge') sound.play({ type: 'lock' }); else if (e.type === 'ray' || e.type === 'slash') sound.play({ type: 'special' }); else if (e.type === 'splash') { if (e.up) sound.play({ type: 'boom', size: 0.5 }); } else if (e.type === 'spout') sound.play({ type: 'boom', size: 0.5 }); else if (e.type === 'fight' || e.type === 'back') sound.play({ type: 'wave' }); else if (e.type === 'three') sound.play({ type: 'warn' }); else if (e.type === 'through') sound.play({ type: 'reload' });
    if (e.type === 'down' && s.players.length > 1) { if (mine(e)) say('격추됐어요', '낙하산이 펴지면 친구가 와서 구해 줄 거예요', 'bad', 3.4); else say(`${esc(who(e.pl))} 님이 떨어졌어요`, '낙하산에 닿으면 구할 수 있어요', 'bad', 2.6); } else if (e.type === 'rescue') { sound.play({ type: 'reload' }); say(mine(e) ? '돌아왔어요!' : `${esc(who(e.pl))} 님이 돌아왔어요!`, '', 'good', 1.6); }
    if ((e.type === 'kill' && ['ace', 'ship'].includes(e.kind)) || (e.type === 'break' && !s.three)) view.stop = 0.055;
    if (e.type === 'kill' && e.kind === 'boss') { sound.play({ type: 'death' }); sound.playMusic(null); drums = 0; }
    if (e.type === 'hurt' && mine(e)) { sound.play({ type: 'burst' }); view.stop = 0.08; }
    if (e.type === 'revive') { $('.say').textContent = ''; say('다시 출격!', '', 'good', 1.6); sound.play({ type: 'soar' }); if (s.boss && !drums) sound.playMusic('boss', 0.8); }
    if (e.type === 'launch' && e.torpedo && dives++ < 2) say('어뢰!', '물거품이 이는 자리에서 솟아올라요', 'bad', 2.4);
    if (e.type === 'extend') { sound.play({ type: 'pick' }); say('목숨 +1', '점수를 많이 올렸어요', 'good', 1.6); }
    if (e.type === 'warn') { alarm = 2.6; say('위험!', plan.warn, 'bad', 3); sound.playMusic(null); drums = sound.WARN; /* 경고음이 다 울린 뒤에 보스 음악 */ } else if (e.type === 'three') say(...({ wall: ['산탄 미사일!', '총알이 마구 쏟아져요. 초록 고리 안은 안전해요'], missile: ['피하세요!', '붉은 고리가 겹치면 맞아요'], bars: ['줄을 피하세요!', '줄이 붉어지면 번쩍여요'], crack: e.side === 'eye' ? ['옆으로 돌아요!', '열린 발사구를 모두 조준해 부수세요'] : e.side ? ['옆면을 노려요!', '흰 점을 초록 고리에 맞추면 부서져요'] : ['숨은 약점이에요!', '흰 점을 초록 고리에 맞추면 부서져요'] })[e.how], 'bad', 3); else if (e.type === 'back') say(e.clean ? (e.how === 'crack' ? '약점을 모두 부쉈어요! +5,000' : '한 번도 안 맞았어요! +5,000') : '버텼어요!', '보스가 멈칫한 동안 두 배로 아파요', 'good', 2.4); else if (e.type === 'break' && s.three) sound.play({ type: 'pick' }); else if (e.type === 'break') { pops.push({ u: e.u, v: e.v, text: `${PART[e.kind]} 파괴 +${e.score.toLocaleString()}`, t: 0, big: true }); if (e.all) say('무기를 모두 부쉈어요!', '', 'good'); } else if (e.type === 'kill') pops.push({ u: e.u, v: e.v, text: e.score.toLocaleString(), t: 0, big: e.kind === 'boss' }); else if (e.type === 'pick') pops.push({ u: e.u, v: e.v, text: { power: '강화!', bomb: '필살기 +1', evade: '회피가 빨라졌어요' }[e.kind], t: 0, big: true });
  }
}
let shown = ''; let mates = ''; function board(dt) {
  const st = stage(); if (drums > 0 && (drums -= dt) <= 0) { drums = 0; if (!st.done) sound.playMusic('boss', 0.8); } if (st.over !== fallen) { fallen = st.over; if (fallen) sound.play({ type: 'down' }); } /* 이어하기 화면이 뜨기 전에 */ const { p, boss, score } = st; if (st.players.length > 1) { const t = st.players.filter((q) => q !== p).map((q) => `<span style="--c:${light(names[q.i]?.color ?? '#888888', 0.3)}" class="${q.down ? 'down' : ''}"><i></i>${esc(names[q.i]?.name ?? '친구')} ${q.down ? '🪂' : `×${q.lives}`}</span>`).join(''); if (t !== mates) { mates = t; $('.mates').innerHTML = t; } } const s = `${p.lives}|${score}|${p.bombs}|${p.power}|${p.cd.toFixed(1)}|${p.nimble}|${boss ? Math.ceil(boss.hp) : ''}|${boss?.entered}`; if (s !== shown) { shown = s; $('.lives').textContent = `✈️ ×${p.lives}`; $('.score').textContent = score.toLocaleString(); const b = $('[data-a="bomb"]'); b.lastChild.textContent = `필살 ${p.bombs}`; b.classList.toggle('no', !p.bombs); b.classList.toggle('hot', p.bombs > 0); b.setAttribute('aria-label', `필살기 ${p.bombs}개`); const k = $('[data-a="evade"]'); const rest = st.rest(p); k.lastChild.textContent = p.cd > 0 ? `${p.cd.toFixed(1)}초` : '회피'; k.setAttribute('aria-label', `회피 기동, 쿨타임 ${rest}초`); $('.power').innerHTML = `강화 ${Array.from({ length: st.best }, (_, i) => `<i class="${i < p.power ? 'on' : ''}"></i>`).join('')} <span>🌀 ${st.rest(p)}초</span>`; const box = $('.boss'); box.hidden = !boss?.entered || boss.dead; if (boss) { box.children[0].textContent = boss.data.name; box.children[1].textContent = `무기 ${boss.parts.filter((q) => !q.dead).length}개 남음`; const bar = $('.bar'); bar.innerHTML ||= '<i></i>'; bar.firstChild.style.transform = `scaleX(${boss.hp / boss.maxHp})`; } }
  const at = st.k3 < 0.5 && scene.free < 0.5 ? [p.u, p.v] : [9e9, 0]; const n = innerHeight / (2 * view.H); for (const [a, side] of [['evade', 1], ['bomb', -1]]) $(`[data-a="${a}"]`).classList.toggle('near', Math.abs(innerWidth / 2 + at[0] * n - (side > 0 ? innerWidth - 47 : 47)) < 66 && innerHeight / 2 - at[1] * n > innerHeight - 175);
  const c = $('.combo'); const hot = st.combo >= 5 && st.comboLeft > 0 && !st.three; c.hidden = !hot; if (hot && c.dataset.n !== String(st.combo)) { c.dataset.n = st.combo; c.firstChild.textContent = st.combo; c.classList.toggle('big', st.combo >= 30); } if (hot) c.style.setProperty('--left', Math.min(1, st.comboLeft / 2.6));
  /* 단추 테두리의 노란 게이지: 기체 앞 게이지(gauge)와 같은 값 */ const e = $('[data-a="evade"]'); e.style.setProperty('--k', p.fill.toFixed(3)); e.classList.toggle('hot', p.fill >= 1); e.classList.toggle('now', p.fill >= 1 && chased(st));
  if (st.intro <= 0) $('.hud').classList.remove('intro');
  if (said > 0 && (said -= dt) <= 0) $('.say').textContent = '';
}
/** 점수 글자, 옆의 그늘, 맞았을 때 붉은 테 */
function ink(dt, playing = true) {
  const st = stage(); const w = innerWidth; const h = innerHeight; pen.clearRect(0, 0, w, h); const k = h / (2 * view.H); const side = w / 2 - (FIELD.w + 4) * k; const free = scene.free; const spot = (u, v) => (free > 0 ? scene.point(u, v, w, h) : [w / 2 + u * k, h / 2 - v * k]); const flat = st.intro > 0 ? 0 : (1 - st.k3) * (1 - Math.min(1, free * 2)); if (side > 4 && flat > 0) { for (const s of [0, 1]) { const g = pen.createLinearGradient(s ? w - side : side, 0, s ? w : 0, 0); g.addColorStop(0, 'rgba(28,20,48,0)'); g.addColorStop(0.12, `rgba(28,20,48,${0.45 * flat})`); g.addColorStop(1, `rgba(28,20,48,${0.75 * flat})`); pen.fillStyle = g; pen.fillRect(s ? w - side : 0, 0, side, h); } }
  if (st.p.hurt > 0 && playing) { const g = pen.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.62); g.addColorStop(0, 'rgba(232,50,40,0)'); g.addColorStop(1, `rgba(232,50,40,${st.p.hurt})`); pen.fillStyle = g; pen.fillRect(0, 0, w, h); }
  if (white > 0 && playing) { pen.fillStyle = `rgba(255,246,220,${Math.min(0.85, white * 3.2)})`; pen.fillRect(0, 0, w, h); white -= dt; }
  if (alarm > 0 && playing) { alarm -= dt; const g = pen.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.6); g.addColorStop(0, 'rgba(255,40,30,0)'); g.addColorStop(1, `rgba(255,40,30,${0.25 + 0.25 * Math.sin(alarm * 9)})`); pen.fillStyle = g; pen.fillRect(0, 0, w, h); }
  const inside = Math.max(scene.eye, smooth(scene.cab)); if (inside > 0 && playing) cabin.draw(pen, st, scene, w, h, inside); if (!playing) return; pen.textAlign = 'center'; pen.lineJoin = 'round'; if (st.intro > 0) { pops = []; return; } if (st.players.length > 1) tags(st, w, h, k, spot); const top = gauge(st, w, h, dt); if (top !== null && chased(st) && st.p.fill >= 1 && st.k3 < 0.05) { pen.font = '900 20px system-ui, sans-serif'; pen.lineWidth = 5; pen.strokeStyle = '#1c1430'; const x = free > 1.5 ? w / 2 : (spot(st.p.u, st.p.v) ?? [w / 2])[0]; const y = top - 10; pen.strokeText('회피!', x, y); pen.fillStyle = '#ff6a55'; pen.fillText('회피!', x, y); } for (const o of pops) { o.t += dt; if (st.k3 > 0.1) continue; pen.globalAlpha = Math.min(1, (1.1 - o.t) * 3); pen.font = `800 ${o.big ? 15 : 12}px system-ui, sans-serif`; const at = spot(o.u, o.v); if (!at) continue; const x = Math.max(60, Math.min(w - 60, at[0])); const y = at[1] - 16 - o.t * 26; pen.lineWidth = 4; pen.strokeStyle = '#1c1430'; pen.strokeText(o.text, x, y); pen.fillStyle = o.big ? '#ffe07a' : '#ffffff'; pen.fillText(o.text, x, y); } pen.globalAlpha = 1; pops = pops.filter((o) => o.t < 1.1).slice(-14);
}
/** 유도 미사일이 회피로 따돌릴 만큼 가까운가 */
function chased(st) { return !st.p.down && !st.three && st.missiles.some((m) => m.who === st.index && !m.lost); }
/** 기체 앞의 회피 게이지: 기체 너비만 한 투명한 막대에 노란색이 차오르고, 다 차는 순간 번쩍인다 */
function gauge(st, w, h, dt) {
  const { p } = st; const c = scene.r.camera; if (p.down || st.over || st.mode === 'win' || p.loop !== null || p.fresh !== null || (st.k3 > 0 && st.k3 < 1)) return null; const deep = st.k3 > 0.5; if (scene.eye > 0.5) { const q = c.project(...scene.out(scene.sightAt(p))); const x = (q.x * 0.5 + 0.5) * w; const y = (0.5 - q.y * 0.5) * h; return bar(x - 38, y - 40, 76, dt, p, false); } if (scene.free > 1.5) return bar(w / 2 - 38, h * 0.56, 76, dt, p, chased(st)); const flat = 1 - Math.min(1, scene.free); const [x, y, z] = scene.out(scene.me()); const half = SPAN * scene.size(); const at = (s) => { const q = c.project(x + s * half, y + (deep ? 11 : 11 * (1 - flat)), z - (deep ? 0 : 17 * flat)); return [(q.x * 0.5 + 0.5) * w, (0.5 - q.y * 0.5) * h]; }; const [a, b] = [at(-1), at(1)]; return bar(a[0], a[1], b[0] - a[0], dt, p, chased(st));
}
function bar(l, t, n, dt, p, hot) {
  if (p.fill >= 1 && full < 1) flash = 0.35; full = p.fill; flash = Math.max(0, flash - dt); const done = p.fill >= 1; const H = 6; pen.save(); pen.globalAlpha = done && !hot && !flash ? 0.45 : 1; pen.lineWidth = 3; pen.strokeStyle = '#1c1430'; pen.beginPath(); pen.roundRect(l, t - H, n, H, 3); pen.stroke(); pen.fillStyle = 'rgba(255,255,255,.22)'; pen.fill();
  pen.fillStyle = flash > 0 || (hot && done && Math.floor(performance.now() / 90) % 2) ? '#fffbe0' : '#ffd21f'; pen.beginPath(); pen.roundRect(l, t - H, n * p.fill, H, 3); pen.fill(); if (flash > 0) { pen.lineWidth = 2; pen.strokeStyle = `rgba(255,240,150,${flash * 2.8})`; pen.beginPath(); pen.roundRect(l - 4, t - H - 4, n + 8, H + 8, 6); pen.stroke(); } pen.restore(); return t - H;
}
/** 친구 비행기의 이름표와 낙하산의 남은 시간. 3D에서는 앞을 가리지 않게 작게 */
function tags(st, w, h, k, spot) {
  const put = (t, x, y, color, size = 12) => { pen.font = `800 ${size}px system-ui, sans-serif`; pen.lineWidth = 4; pen.strokeStyle = '#1c1430'; pen.strokeText(t, x, y); pen.fillStyle = color; pen.fillText(t, x, y); };
  for (const p of st.players) { const n = names[p.i]; if (!n || st.k3 > 0.05) continue; const c = p.chute; const at = c ? spot(c.u, c.v) : spot(p.u, p.v); if (!at) continue; const lift = scene.free > 0.5 ? 30 : 0; if (c) { if (p === st.p || c.t < 0) { put(`${p === st.p ? '나' : n.name} ${c.t < 0 ? Math.ceil(-c.t) : '구해 주세요!'}`, at[0], at[1] - (c.t < 0 ? 0 : 22), '#ffe07a', 13); } else put(`${n.name} · 닿아서 구하기`, at[0], at[1] - 22, '#ffe07a', 13); } else if (!p.down && p !== st.p) put(n.name, at[0], at[1] + (lift ? -lift : 21 * k), light(n.color, 0.5)); }
}

/** 이펙트 그림과 보스 모형은 뒤에서 받는다. 못 받으면 이펙트 그림 없이, 보스는 간단한 모형으로 */
function fetchArt() {
  const pic = new Image(); pic.onload = () => { if (closed) return; if (pic.width === FX_SIZES[0][0]) renderer.sheet(pic); fx = '받음'; }; pic.onerror = () => { fx = '못 받음'; }; pic.src = new URL('../../survivor3d/img/fx.webp', import.meta.url).href;
  const get = async (left) => { try { const r = await fetch(new URL(`../${IRONWING.file}`, import.meta.url)); if (!r.ok) throw new Error(String(r.status)); const m = await readGlb(await r.arrayBuffer(), picture, { scale: SIZE, art: true }); if (closed) return; scene.setBoss('ironwing', m); wing = '받음'; } catch (e) { if (closed) return; if (left) setTimeout(() => get(left - 1), 3000); else { wing = '못 받음'; console.error(e); } } }; get(3);
}
/** 판의 모형(쫄·미사일·풍경·보스)을 한꺼번에 받아 올린다. 몇 번 다시 해 보고, 끝내 못 받으면 그 모형 없이 한다 */
const kits = {}; const filesOf = (plan) => { const g = GIANTS[plan.foe]; return ['foes', 'missiles', plan.scene?.kit, g?.file, g?.deep].filter(Boolean); }; const urlOf = (f) => new URL(`../img/mdl/${f}.mdl`, import.meta.url);
async function fetchKit(f) {
  if (scene.rigs[f] || kits[f] === '받는 중') return; kits[f] = '받는 중';
  for (let left = 4; left >= 0; left--) try { const r = await fetch(urlOf(f)); if (!r.ok) throw new Error(String(r.status)); const rig = new Rig(await r.arrayBuffer()); const pic = await createImageBitmap(new Blob([rig.pic], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); if (closed) return; if (scene.want.has(f)) await scene.setRig(f, rig, pic, () => new Promise((r) => setTimeout(r, 0))); kits[f] = scene.rigs[f] ? '받음' : null; return; } catch (e) { if (closed) return; if (left) await new Promise((r) => setTimeout(r, 1500)); else { kits[f] = '못 받음'; console.error(e); } }
}
function fetchStage(plan) { const files = filesOf(plan); scene.want = new Set(files); for (const f of files) fetchKit(f); }
/** 이어하기: 9부터 세는 숫자와 단추. n이 null이면 닫는다. 숫자가 바뀔 때만 고친다 */
const cabin = new Cabin(); let coin = null; function again(n, stop = '그만하기') { if (n === coin) return; if (n === null) { coin = null; screenOf().innerHTML = ''; return; } const first = coin === null; coin = n; if (first) screenOf().innerHTML = `<div class="shade"><div class="panel coin"><h2>이어하기?</h2><b class="count" role="timer"></b><button class="cta" data-a="revive">이어하기</button><p>그 자리에서 바로 이어져요. 점수는 0부터 다시 세요</p><button data-a="give">${stop}</button></div></div>`; const b = $('.count'); b.textContent = n; b.style.animation = 'none'; void b.offsetWidth; b.style.animation = ''; sound.play({ type: 'button' }); } const screenOf = () => $('.screen');
/** 비행기 모형을 받는다. 못 받으면 코드로 만든 샛별로 */
const jetsGot = new Set(); function fetchJets(list) { for (const n of list) { if (jetsGot.has(n)) continue; jetsGot.add(n); (async () => { const r = await fetch(new URL(`../img/mdl/jet_${n}.mdl`, import.meta.url)); if (!r.ok) throw new Error(String(r.status)); const rig = new Rig(await r.arrayBuffer()); const pic = await createImageBitmap(new Blob([rig.pic], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); if (!closed) scene.setJet(n, rig, pic); })().catch((e) => { jetsGot.delete(n); console.error(e); }); } }
/** 판에 쓰는 것을 모두 받아 그래픽 장치에까지 올려 둔다: 게임 도중에 받거나 올리면 화면이 끊긴다 (사용자 의견 2026-12-31). step(받은 수, 모두) · 인터넷이 나쁘면 LOAD_MS까지만 기다리고 나머지는 하면서 받는다 */
async function prepare(plan, jets, step = () => {}) {
  const rest = () => new Promise((r) => setTimeout(r, 0)); const land = landOf(plan); await rest(); scene.setStage(plan, land); await rest(); fetchStage(plan); fetchJets(jets); sound.load(); const files = filesOf(plan); const jobs = [...files.map((f) => () => !!scene.rigs[f] || kits[f] === '못 받음'), ...[...new Set(jets)].map((n) => () => !!scene.crafts[n] || !jetsGot.has(n)), () => fx !== '기다림', () => !sound.pending(), ...(plan.foe === 'ironwing' ? [() => wing !== '기다림'] : [])]; const until = performance.now() + LOAD_MS;
  for (;;) { const done = jobs.filter((f) => f()).length; step(done, jobs.length); if (closed || done === jobs.length || performance.now() > until) break; await new Promise((r) => setTimeout(r, 60)); } if (closed) return; for (const part of renderer.warm()) { part(); await rest(); if (closed) return; }
}
const view = {
  prepare,
  /** 판의 모형을 받기 시작한다 */
  load: (plan) => fetchStage(plan),
  /** 다음 판의 것을 미리 받아 둔다(브라우저가 기억한다) */
  ahead(plan) { if (plan) for (const f of filesOf(plan)) if (!scene.rigs[f]) fetch(urlOf(f)).then((r) => r.arrayBuffer()).catch(() => {}); },
  /** 혼자 탈 비행기 */
  craft(n) { scene.craft = n; fetchJets([n]); },
  H: least, tapped: false, stop: 0, /* 큰 것이 터질 때 잠깐 멈칫하는 시간(혼자 할 때만) */ renderer, screen: $('.screen'), hud: $('.hud'), say, hear, board, again, ink, read, $, get scene() { return scene; }, get ready() { return { fx, wing, kits }; },
  /** WebGL을 켠다 (안 되면 오류를 던진다) */
  open() { renderer.load(landOf(STAGE1)); scene = new Scene(renderer); renderer.camera.least = least; resize(); fetchArt(); setTimeout(() => { if (!closed) sound.load(); }, 1200); },
  /** 새 판. crew = [{ name, color }] 자리 순서대로 */
  begin(plan, crew = [], intro = false) { names = crew; mates = shown = ''; $('.mates').innerHTML = ''; scene.setStage(plan, landOf(plan)); fetchStage(plan); scene.setCrew(crew.map((c) => c.color), crew.map((c) => c.jet)); fetchJets(crew.length ? crew.map((c) => c.jet) : [scene.craft]); scene.reset(); pops = []; full = 1; flash = 0; alarm = 0; white = 0; drums = 0; fallen = false; view.stop = 0; view.hud.hidden = false; $('.boss').hidden = true; view.drop(); if (!intro) say(`${plan.id}판`, plan.name); view.hud.classList.toggle('intro', intro); },
  /** 쌓인 조작을 버린다 */
  drop() { Object.assign(push, { du: 0, dv: 0, bomb: false, evade: false }); finger = null; held = null; drawn = null; pair.clear(); down.clear(); },
  /** 이번에 못 쓴 조작을 돌려놓는다 */
  keep(o) { push.du += o.du; push.dv += o.dv; push.bomb ||= o.bomb; push.evade ||= o.evade; },
  close() { closed = true; quit.abort(); renderer.dispose(); },
};
return view;
}
export { sound, store };
