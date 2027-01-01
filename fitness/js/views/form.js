// 자세 보기: 영상을 휴대폰 안에서만 분석해 뼈대를 겹쳐 보인다. 영상은 올리지도 저장하지도 않는다
import { h, icon } from '../ui.js';
import { tiltOf } from '../rules/level.js';
import { BONES, J, KEYS, LABEL, POINTS, ABOUT, BACK, backFromMask, running, squat, quality, coachForm, inOrder, fitAll, ratios, readyFrom, readyProblem, pointsOf, readGuide, numberGuide, schedule, poseAt } from '../rules/form.js';
const SEC = 10, FPS = 30, KINDS = [['squat', '맨몸 스쿼트'], ['run', '달리기'], ['other', '그 밖']]; // 테스트 앱은 스쿼트만 보인다
let F = null, engine = null;
const APP = globalThis.SquatApp; // 안드로이드 앱 안에서 열었을 때만 있다 (squat-android의 Bridge)
// 한국어 더빙: 앱은 휴대폰의 목소리를 소리 파일로 받아 영상에 같이 녹음한다. 브라우저의 읽어 주기는 녹음할 수 없어 보기에서만 쓴다
const DUB = typeof APP?.speak === 'function', waiting = new Map(), clips = new Map(); let audio = null, asked = 0;
globalThis.jfVoice = (id, data) => { waiting.get(String(id))?.(data); waiting.delete(String(id)); };
const spoken = (t) => t.replace(/[×xX]\s*(\d+)/g, ' $1세트').replace(/(\d)\s*~\s*(\d)/g, '$1에서 $2');
async function clip(text) {
  if (clips.has(text)) return clips.get(text);
  const id = String(++asked), data = await new Promise((ok) => { const t = setTimeout(() => { waiting.delete(id); ok(''); }, 20000); waiting.set(id, (x) => { clearTimeout(t); ok(x); }); APP.speak(id, spoken(text)); });
  if (!data) return null;
  const buf = await audio.decodeAudioData(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer).catch(() => null); if (buf) clips.set(text, buf); return buf;
}
const wait = (el, ev, ms = 8000) => new Promise((ok, no) => { const t = setTimeout(() => { el.removeEventListener(ev, f); no(new Error('영상을 읽지 못했어요. 다른 영상으로 해 주세요.')); }, ms), f = () => { clearTimeout(t); ok(); }; el.addEventListener(ev, f, { once: true }); });
/** 분석 부품은 이 화면을 처음 쓸 때만 받는다 (모두 우리 주소에 있음) */
async function load() {
  if (engine) return engine;
  const dir = new URL('../../vendor/mediapipe/', import.meta.url).href;
  try {
    const { PoseLandmarker } = await import(`${dir}vision_bundle.mjs`);
    engine = await PoseLandmarker.createFromOptions({ wasmLoaderPath: `${dir}vision_wasm_internal.js`, wasmBinaryPath: `${dir}vision_wasm_internal.wasm` }, { baseOptions: { modelAssetPath: `${dir}pose_landmarker_full.task`, delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1 });
  } catch (e) { console.warn(e); throw new Error('분석 부품을 불러오지 못했어요. 연결을 확인하고 다시 해 주세요.'); }
  return engine;
}
const make = (kinds) => { const el = document.createElement('div'); el.className = 'form'; el.innerHTML = String(h`
  <section class="now"><h2>${kinds.length > 1 ? '영상을 고르면 뼈대를 그려 드려요' : '준비 자세를 맞추고, 스쿼트를 봐요'}</h2><p>영상은 이 휴대폰 안에서만 봐요. 어디로도 보내지 않고 저장하지도 않아요.</p></section>
  <fieldset class="ask" ${kinds.length > 1 ? '' : h`hidden`}><legend>어떤 운동인가요</legend><div class="chips seg" role="radiogroup" aria-label="어떤 운동인가요">${KINDS.filter((k) => kinds.includes(k[0])).map(([v, t], i) => h`<button type="button" class="chip" role="radio" aria-checked="${i ? 'false' : 'true'}" data-f="kind" data-v="${v}">${t}</button>`)}</div></fieldset>
  <fieldset class="ask"><legend>어디에서 찍었나요</legend><div class="chips seg" role="radiogroup" aria-label="어디에서 찍었나요">${[['side', '옆', '앞뒤 자세, 깊이'], ['front', '앞', '좌우 균형']].map(([v, t, d], i) => h`<button type="button" class="chip" role="radio" aria-checked="${i ? 'false' : 'true'}" data-f="view" data-v="${v}">${t}<small>${d}</small></button>`)}</div></fieldset>
  <div class="acts"><label class="btn file">촬영하기<input type="file" accept="video/*" capture="environment" class="sr" id="form-film"></label><label class="btn ghost file">영상 고르기<input type="file" accept="video/*" class="sr" id="form-file"></label></div>
  <p class="note err warn" role="alert" hidden></p>
  <section class="card stage" hidden><div class="screen"><video muted playsinline preload="auto"></video><canvas></canvas><p class="cue" aria-live="polite" hidden></p></div>
    <input type="range" min="0" max="1000" value="0" aria-label="영상 자리"><div class="ctl"><button type="button" class="btn ghost" data-f="play">재생</button><button type="button" class="btn ghost" data-f="back" aria-label="한 장면 앞으로">‹</button><button type="button" class="btn ghost" data-f="next" aria-label="한 장면 뒤로">›</button><button type="button" class="btn ghost" data-f="slow" aria-pressed="false">천천히</button><button type="button" class="btn ghost" data-f="bare" aria-pressed="false" hidden>뼈대만</button><button type="button" class="btn ghost" data-f="big" aria-pressed="false" hidden>크게</button></div>
    <div class="acts end"><button type="button" class="btn" data-f="run">뼈대 그리기</button></div><p class="note guide"></p><p class="note status" role="status"></p><div class="edit" hidden></div></section>
  <div class="result"></div>
  <details class="fold"><summary>잘 찍는 법</summary><div><ul><li>휴대폰을 허리 높이에 세우고 찍어요. 앞뒤 자세는 바로 옆, 좌우 균형은 바로 앞에서 따로 찍어요.</li><li>휴대폰이 기울면 몸통 기울기도 그만큼 틀려요. 반듯하게 세워요.</li><li>머리부터 발끝까지, 한 사람만 나오게 해요. 4m 안에서 찍어요.</li>${kinds.includes('run') ? h`<li>러닝머신이면 10초면 충분해요. 밖에서는 화면을 지나가는 동안만 재서 덜 정확해요.</li>` : h`<li>서 있는 모습부터 찍기 시작해 2~3번 앉았다 일어나면 충분해요.</li>`}<li>몸에 붙는 옷이 더 잘 잡혀요.</li></ul></div></details>`); return el; };
export function mountForm(host, api, kinds = ['squat', 'run', 'other']) {
  if (!F) { F = { el: make(kinds), kind: kinds[0], frames: [], ready: null, view: 'side', guide: null, step: 'ready', edits: {}, undo: [], rep: 0, key: null, joint: null, url: null, busy: false, bare: false, slow: false, big: false, sound: DUB, about: {}, hideFace: true, tilt: 0, tiltNote: '' }; wire(api); }
  F.api = api; host.replaceWith(F.el); paint();
}
/** 화면을 떠나면 영상을 놓아 준다 */
export function leaveForm() { if (!F) return; stopGuide(); F.stop = true; F.el.querySelector('video').pause(); if (F.url) URL.revokeObjectURL(F.url); if (F.madeUrl) URL.revokeObjectURL(F.madeUrl); F = null; }
const $ = (s) => F.el.querySelector(s), say = (t) => { $('.status').textContent = t; }, fail = (t) => { const e = $('.err'); e.textContent = t ?? ''; e.hidden = !t; };

function wire() {
  const me = F, v = $('video'), slide = $('input[type=range]');
  for (const id of ['#form-file', '#form-film']) $(id).addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || me.busy) return; fail(); me.frames = []; me.ready = null; me.res = null; me.step = 'ready'; zoom(); clearEdits(); $('.result').innerHTML = ''; $('[data-f=bare]').hidden = true; me.bare = false; if (me.url) URL.revokeObjectURL(me.url);
    me.url = URL.createObjectURL(f); v.src = me.url; APP?.setWorking(true);
    try { if (v.readyState < 2) { const bad = new Promise((_, no) => v.addEventListener('error', () => no(new Error('이 영상은 브라우저가 열지 못해요. 다른 영상으로 해 주세요.')), { once: true })); await Promise.race([wait(v, 'loadeddata', 20000), bad]); } } catch (x) { if (F === me) { $('.stage').hidden = true; fail(x.message); } return; }
    if (F !== me) return; $('.stage').hidden = false; say(''); toReady(); paint();
  });
  slide.addEventListener('input', () => { if (me.busy) return; v.pause(); v.currentTime = slide.value / 1000 * v.duration; });
  for (const ev of ['seeked', 'play', 'pause', 'loadeddata']) v.addEventListener(ev, () => F === me && paint());
  dragging(); const fit = () => F === me && (zoom(), paint()); addEventListener('resize', fit);
  const tick = () => { if (F !== me) return; if (!v.paused && !me.busy) paint(); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  me.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-f]'); if (!b) return; const k = b.dataset.f;
    if (k === 'copy') { try { const t = coachForm(me.res, me.rep, me.ready, me.about); if (APP) { if (!APP.copy(t)) throw 0; } else await navigator.clipboard.writeText(t); me.api.toast('복사했어요. Claude에게 붙여 넣으세요'); } catch { me.api.toast('복사하지 못했어요. 아래 글을 직접 골라 복사해 주세요.', true); } return; }
    if (k === 'view') { if (me.busy || me.view === b.dataset.v) return; stopGuide(); me.view = b.dataset.v; for (const x of me.el.querySelectorAll('[data-f=view]')) x.setAttribute('aria-checked', String(x === b)); me.ready = null; if (me.url && !$('.stage').hidden) { toReady(); paint(); } return; }
    if (k === 'stop') return stopGuide();
    if (me.playing) stopGuide();
    if (k === 'watch' || k === 'watchnum') return playGuide(k === 'watchnum');
    if (k === 'make') return playGuide(!me.guide?.length, true);
    if (k === 'share') return share(F.made); if (k === 'keep') return keep(F.made); if (k === 'photoshare') return share(F.shot); if (k === 'photokeep') return keep(F.shot);
    if (k === 'cancel') { me.stop = true; return; } if (me.busy) return;
    if (k === 'photo') return photo();
    if (k === 'kind') { me.kind = b.dataset.v; for (const x of me.el.querySelectorAll('[data-f=kind]')) x.setAttribute('aria-checked', String(x === b)); me.key = null; me.joint = null; if (v.src && !me.frames.length) toReady(); if (me.frames.length) { result(); if (me.kind === 'squat') EDIT.key('bottom'); else paint(); } }
    if (k === 'play') { if (v.paused) { if (v.ended) v.currentTime = 0; v.play().catch(() => {}); } else v.pause(); }
    if (k === 'back' || k === 'next') { v.pause(); v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + (k === 'back' ? -1 : 1) / FPS)); }
    if (k === 'slow') { me.slow = !me.slow; v.playbackRate = me.slow ? 0.25 : 1; b.setAttribute('aria-pressed', String(me.slow)); }
    if (k === 'big') { me.big = !me.big; b.setAttribute('aria-pressed', String(me.big)); zoom(); paint(); }
    if (k === 'bare') { me.bare = !me.bare; b.setAttribute('aria-pressed', String(me.bare)); paint(); }
    if (k === 'run') { if (me.kind !== 'squat') return analyse(); if (me.step === 'ready') return me.ready ? analyse() : catchReady(); if (Object.keys(me.edits).length && !me.sure) { me.sure = true; b.textContent = '고친 것을 버리고 다시 하기'; return; } toReady(true); }
    if (k in EDIT) EDIT[k](b.dataset.v);
  });
}
/** 1단계: 서 있는 장면에서 관절을 맞춘다. keep이면 전에 맞춘 준비 자세에서 이어 간다 */
function toReady(keep) {
  const b = $('[data-f=run]'); F.step = 'ready'; F.frames = []; F.res = null; F.raw = null; clearEdits(); $('.result').innerHTML = ''; $('[data-f=bare]').hidden = true; F.bare = false; zoom(); if (F.kind !== 'squat') { F.ready = null; zoom(); b.textContent = '뼈대 그리기'; $('.guide').textContent = $('video').duration > SEC ? `영상이 길어서 지금 자리부터 ${SEC}초만 봐요. 막대를 움직여 시작할 곳을 고르세요.` : ''; return; }
  b.textContent = F.ready ? '이 비율로 스쿼트 보기' : '이 장면에서 뼈대 잡기'; $('.guide').textContent = F.ready ? '' : '1단계. 똑바로 서 있는 준비 자세를 막대로 찾은 뒤 누르세요. 거기부터 10초를 봐요.'; if (keep || F.ready) seek(F.ready.t); editor();
}
async function catchReady() {
  const me = F, v = $('video'), b = $('[data-f=run]'); me.busy = true; b.disabled = true; fail(); v.pause(); say(engine ? '관절을 찾는 중' : '처음 한 번은 분석 부품(약 24MB)을 받아요. 와이파이를 권해요.');
  try { const eng = await load(); if (me !== F) return; const t = v.currentTime, r = eng.detectForVideo(v, (me.clock = Math.max(me.clock ?? 0, performance.now()) + 1)), p = r.landmarks[0], a = wideOf(); me.ready = readyFrom({ t: Math.max(0, t - 0.001), p: p ? p.map((q) => [q.x * a, q.y, q.visibility ?? 1]) : null }, a, me.view === 'front' ? 'F' : null); say(''); } catch (x) { if (me === F) { say(''); fail(x.message); } } finally { if (me === F) { me.busy = false; b.disabled = false; toReady(); paint(); } }
}
async function analyse() {
  const me = F, v = $('video'), b = $('[data-f=run]'); me.busy = true; me.stop = false; clearEdits(); fail(); $('.guide').textContent = ''; v.pause(); b.textContent = '그만두기'; b.dataset.f = 'cancel';
  try {
    say(engine ? '준비하는 중' : '처음 한 번은 분석 부품(약 24MB)을 받아요. 와이파이를 권해요.');
    const eng = await load(); if (me !== F || me.stop) return;
    const start = me.kind === 'squat' ? me.ready.t : v.currentTime, from = me.kind === 'squat' || v.duration > SEC ? Math.min(start, Math.max(0, v.duration - 1)) : 0, n = Math.floor(Math.min(SEC, v.duration - from) * FPS), a = v.videoWidth / v.videoHeight, out = [];
    for (let i = 0; i < n; i++) {
      if (me !== F || me.stop) return; const t = from + i / FPS + 0.001;
      if (Math.abs(v.currentTime - t) > 1e-4) { const s = wait(v, 'seeked'); v.currentTime = t; await s; }
      const r = eng.detectForVideo(v, (me.clock = Math.max(me.clock ?? 0, performance.now()) + 1)), p = r.landmarks[0];
      out.push({ t: from + i / FPS, p: p ? p.map((q) => [q.x * a, q.y, q.visibility ?? 1]) : null }); me.frames = out; paint();
      if (i % 5 === 0) { say(`뼈대를 그리는 중 ${Math.round(i / n * 100)}%`); await new Promise((ok) => setTimeout(ok)); }
    }
    say(''); $('[data-f=bare]').hidden = false; v.currentTime = from; if (me.kind === 'squat') { const x = fitAll(out, me.ready); me.frames = x.frames; me.fixed = x.fixed; me.step = 'keys'; say('수평과 등 바깥선을 보는 중'); await findTilt(); if (me !== F || me.stop) return; await findBack(keyFrames()); if (me !== F || me.stop) return; say(''); v.currentTime = from; } result(); if (me.kind === 'squat') EDIT.key('bottom');
  } catch (x) { if (me === F) { say(''); fail(x.message); } } finally { if (me === F) { me.busy = false; b.dataset.f = 'run'; if (me.stop) { say('그만뒀어요.'); me.frames = []; } if (me.kind === 'squat' && me.step === 'ready') toReady(); else b.textContent = me.kind === 'squat' ? '준비 자세부터 다시' : me.frames.length ? '다시 그리기' : '뼈대 그리기'; paint(); } }
}
/** 서 있는 장면에서 문틀·벽·가구의 선으로 카메라 기울기를 잰다 */
async function findTilt() {
  const me = F, v = $('video'), s = wait(v, 'seeked').catch(() => {}); v.currentTime = me.ready.t + 0.001; await s; if (F !== me) return;
  const W = 480, H = Math.round(W * v.videoHeight / v.videoWidth), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(v, 0, 0, W, H);
  const P = PTS().map(([j]) => me.ready.auto[j]), xs = P.map((p) => p[0] * H), ys = P.map((p) => p[1] * H), m = H * 0.06, person = [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m];
  const t = tiltOf(g.getImageData(0, 0, W, H).data, W, H, person); me.tilt = t?.deg ?? 0; me.tiltNote = t ? `${t.by === 'floor' ? '바닥 선' : '벽·문틀·가구의 세로선'}으로 쟀어요.` : '수평을 잴 선을 못 찾았어요. 기울었으면 직접 맞춰 주세요.';
}
const keyFrames = () => { const r = squat(F.frames, F.edits, wideOf(), F.ready.side, F.tilt); return [...new Set(r.list.flatMap((x) => KEYS.map(([k]) => x.keys[k].i)))]; };
/** 옆모습의 지점 장면에서 사람 윤곽을 읽어 등 바깥선 세 점을 잡는다 */
async function findBack(list) {
  const me = F, v = $('video'); if (me.view !== 'side' || !engine) return; const dir = squat(me.frames, me.edits, wideOf(), me.ready.side).dir, back = v.currentTime;
  try {
    await engine.setOptions({ outputSegmentationMasks: true });
    for (const i of list) {
      const f = me.frames[i]; if (!f?.p || f.back !== undefined) continue; const s = wait(v, 'seeked').catch(() => {}); v.currentTime = f.t; await s; if (F !== me) return;
      const r = engine.detectForVideo(v, (me.clock = Math.max(me.clock ?? 0, performance.now()) + 1)), m = r.segmentationMasks?.[0]; f.back = null;
      if (m) { const d = m.getAsFloat32Array(), a = wideOf(), s2 = me.ready.side, k = { hip: f.p[J.hip[s2]], shoulder: f.p[J.shoulder[s2]] }; f.back = backFromMask(k, dir, (x, y) => { const px = Math.floor(x / a * m.width), py = Math.floor(y * m.height); return px >= 0 && py >= 0 && px < m.width && py < m.height && d[py * m.width + px] > 0.5; }); }
      for (const q of r.segmentationMasks ?? []) q.close();
    }
  } catch (e) { console.warn(e); } finally { await engine.setOptions({ outputSegmentationMasks: false }).catch(() => {}); if (F === me) v.currentTime = back; }
}
const clearEdits = () => { stopGuide(); F.guide = null; F.edits = {}; F.undo = []; F.rep = 0; F.key = null; F.joint = null; F.sure = false; const e = $('.edit'); e.hidden = true; e.innerHTML = ''; $('canvas').classList.remove('on'); };
const wideOf = () => { const v = $('video'); return v.videoWidth / v.videoHeight || 1; };
window.jfForm = () => structuredClone(keyNow()?.pts ?? null); window.jfMade = () => F?.made?.size ?? 0; // 시험이 점의 자리를 읽는다
const keyNow = () => (F.kind === 'squat' && F.step === 'ready' ? F.ready : F.res?.kind === 'squat' && F.key ? F.res.list[F.rep]?.keys[F.key] : null);
/** 지금 화면이 고치는 지점의 장면인가 */
const onKey = () => { const k = keyNow(); return !!k && $('video').paused && Math.abs($('video').currentTime - k.t) < 0.6 / FPS; };
const seek = (t) => { const v = $('video'); v.pause(); v.currentTime = t + 0.001; };
const remember = () => { F.undo.push(JSON.stringify([F.edits, F.ready])); if (F.undo.length > 40) F.undo.shift(); F.sure = false; if (F.step === 'keys') $('[data-f=run]').textContent = '준비 자세부터 다시'; };
const put = (patch) => { if (F.step === 'ready') { F.ready = { ...F.ready, pts: patch.pts, moved: patch.moved }; return; } const r = (F.edits[F.rep] ??= {}); r[F.key] = { ...r[F.key], ...patch }; };
/** 관절 하나를 옮긴다 (화면 밖으로는 못 나감) */
function moveJoint(j, x, y) { const k = keyNow(), pts = structuredClone(k.pts); pts[j] = [Math.max(0, Math.min(wideOf(), x)), Math.max(0, Math.min(1, y)), 1]; if (j.startsWith('back')) pts.backOk = true; put({ i: k.i, pts, moved: [...new Set([...k.moved, j])] }); }
/** 화면은 영상의 비율 그대로라 위아래가 잘리지 않는다. '크게'를 켰을 때만 준비 자세의 사람에게 맞춰 확대한다 */
function zoom() {
  const box = $('.screen'), v = $('video'), c = $('canvas'), can = F.kind === 'squat' && !!F.ready, P = can && F.big ? PTS().map(([j]) => F.ready.auto[j]) : null; $('[data-f=big]').hidden = !can; box.classList.toggle('zoom', !!P); box.style.aspectRatio = P ? `${v.videoWidth} / ${v.videoHeight}` : ''; F.z = 1;
  if (!P) { v.style.transform = c.style.transform = ''; return; }
  const ys = P.map((p) => p[1]), xs = P.map((p) => p[0]), tall = Math.max(...ys) - Math.min(...ys) + 0.06, h = v.offsetHeight, z = Math.max(1, Math.min(6, box.clientHeight * 0.9 / (tall * h), box.clientWidth / (tall * 0.95 * h))), cx = (Math.max(...xs) + Math.min(...xs)) / 2 * h, cy = ((Math.max(...ys) + Math.min(...ys)) / 2 - 0.015) * h;
  const T = `translate(${(box.clientWidth / 2 - v.offsetLeft - cx * z).toFixed(1)}px,${(box.clientHeight / 2 - v.offsetTop - cy * z).toFixed(1)}px) scale(${z.toFixed(3)})`; F.z = z; for (const e of [v, c]) e.style.transform = T;
}
const PTS = () => pointsOf(F.view === 'front' ? 'F' : 0);
/** 고칠 수 있는 점: 2단계 옆모습에서는 등 바깥선 세 점이 더해진다 */
const ALL = () => (F.step === 'keys' && F.view === 'side' ? [...PTS(), ...BACK] : PTS());
const again = () => (F.step === 'ready' ? editor() : result());
const EDIT = {
  rep: (v) => { F.rep = Number(v); F.joint = null; result(); EDIT.key(F.key ?? 'bottom'); },
  back2: () => { seek(F.ready.t); }, other: () => { F.ready = null; toReady(); catchReady(); },
  key: (v) => { F.key = v; F.joint = null; const k = keyNow(); if (k) seek(k.t); editor(); paint(); },
  here: () => { const v = $('video'), i = F.frames.reduce((b, f, n) => (Math.abs(f.t - v.currentTime) < Math.abs(F.frames[b].t - v.currentTime) ? n : b), 0), keys = F.res.list[F.rep].keys; if (i === keys[F.key].i) return; if (!inOrder(keys, F.key, i)) return F.api.toast('최소, 중간, 최대 순서로 와야 해요. 다른 장면을 골라 주세요.', true); remember(); F.edits[F.rep] = { ...F.edits[F.rep], [F.key]: { i } }; F.joint = null; result(); seek(F.frames[i].t); const me = F; me.busy = true; findBack([i]).finally(() => { if (F !== me) return; me.busy = false; result(); seek(me.frames[i].t); }); },
  side: () => { remember(); F.ready = readyFrom(F.ready.raw, wideOf(), 1 - F.ready.side); F.joint = null; again(); paint(); },
  joint: (v) => { F.joint = F.joint === v ? null : v; editor(); paint(); },
  nudge: (v) => { if (!F.joint || !onKey()) return; const [dx, dy] = v.split(',').map(Number), p = keyNow().pts[F.joint]; remember(); moveJoint(F.joint, p[0] + dx * 0.004, p[1] + dy * 0.004); again(); paint(); },
  undo: () => { if (!F.undo.length) return; [F.edits, F.ready] = JSON.parse(F.undo.pop()); again(); const k = keyNow(); if (k) seek(k.t); paint(); },
  reset: () => { if (F.step === 'ready') { remember(); F.ready = { ...F.ready, pts: structuredClone(F.ready.auto), moved: [] }; F.joint = null; again(); paint(); return; } if (!F.edits[F.rep]?.[F.key]) return; remember(); delete F.edits[F.rep][F.key]; if (!Object.keys(F.edits[F.rep]).length) delete F.edits[F.rep]; F.joint = null; result(); seek(keyNow().t); paint(); },
};
/** 세 지점 고치기 칸 */
function editor() {
  const e = $('.edit'), r = F.res, first = F.kind === 'squat' && F.step === 'ready', show = first ? !!F.ready : r?.kind === 'squat' && F.frames.length > 0; e.hidden = !show; $('canvas').classList.toggle('on', show && onKey()); if (!show) return;
  const x = first ? null : r.list[F.rep], k = keyNow(), here = onKey(), foc = document.activeElement?.closest?.('.edit [data-f]'), was = foc && [foc.dataset.f, foc.dataset.v ?? ''], weak = k ? ALL().filter(([j]) => !k.moved.includes(j) && k.pts[j][2] < 0.5) : [];
  e.innerHTML = String(h`${first ? h`<h2 class="ct">1단계. 준비 자세 맞추기</h2><p class="note">${F.view === 'front' ? '양쪽 어깨, 엉덩이, 무릎, 발목의 점을 관절 가운데에 맞추세요. 왼쪽·오른쪽은 찍힌 사람 기준이에요.' : '머리, 팔, 다리의 점이 관절 가운데에 오게 맞추세요. 여기서 잰 뼈 길이 비율로 모든 장면을 바로잡아요.'}</p>${readyProblem(k.pts) ? h`<p class="note warn">${readyProblem(k.pts)}</p>` : ''}` : h`<h2 class="ct">2단계. 세 지점 고치기</h2>${r.auto ? '' : h`<p class="note warn">스쿼트를 저절로 찾지 못했어요. 세 지점의 장면을 직접 골라 주세요.</p>`}`}
  ${!first && r.list.length > 1 ? h`<div class="chips seg" role="radiogroup" aria-label="몇 번째 스쿼트">${r.list.map((_, i) => h`<button type="button" class="chip" role="radio" aria-checked="${i === F.rep ? 'true' : 'false'}" data-f="rep" data-v="${i}">${i + 1}번째</button>`)}</div>` : ''}
  ${first ? '' : h`<div class="chips seg keys3" role="radiogroup" aria-label="고칠 지점">${KEYS.map(([id, n, sub]) => { const y = x.keys[id]; return h`<button type="button" class="chip" role="radio" aria-checked="${id === F.key ? 'true' : 'false'}" data-f="key" data-v="${id}">${n}<small>${y.moved.length || y.shifted ? '고침' : sub}</small></button>`; })}</div>`}
  ${!k ? '' : here ? h`<p class="note">점을 손가락으로 끌어 옮기세요. 작게 옮기려면 관절을 고르고 화살표를 누르세요.</p>${k.pts.guess && !k.moved.length ? h`<p class="note warn">이 장면에서는 뼈대를 못 찾아서 어림으로 놓았어요.</p>` : weak.length ? h`<p class="note warn">${weak.map(([, n]) => n).join(', ')}는 자신이 없는 점이에요. 맞는지 봐 주세요.</p>` : ''}
  <div class="chips joints ${F.view === 'front' ? 'pair' : ''}">${ALL().map(([j, n]) => h`<button type="button" class="chip" aria-pressed="${j === F.joint ? 'true' : 'false'}" data-f="joint" data-v="${j}">${n}${k.moved.includes(j) ? ' ·' : ''}</button>`)}</div>
  ${F.joint ? h`<div class="nudge">${[['-1,0', '←', '왼쪽으로'], ['0,-1', '↑', '위로'], ['0,1', '↓', '아래로'], ['1,0', '→', '오른쪽으로']].map(([v, t, l]) => h`<button type="button" class="btn ghost" data-f="nudge" data-v="${v}" aria-label="${l}">${t}</button>`)}</div>` : ''}`
    : first ? h`<div class="acts"><button type="button" class="btn ghost" data-f="back2">준비 자세 장면으로 돌아가기</button><button type="button" class="btn ghost" data-f="other">이 장면을 준비 자세로</button></div>`
    : h`<p class="note">막대나 ‹ › 로 맞는 장면을 찾은 뒤 누르세요.</p><div class="acts"><button type="button" class="btn" data-f="here">지금 장면을 ${KEYS.find((y) => y[0] === F.key)[1]} 지점으로</button><button type="button" class="btn ghost" data-f="key" data-v="${F.key}">원래 장면으로 돌아가기</button></div>`}
  ${!first && F.view === 'side' ? h`<p class="note">초록 선은 허리 굽음을 보는 등 바깥선이에요. 등 위·허리·꼬리뼈 점을 옷 겉선에 맞추세요.${k && !k.pts.backOk ? ' 지금은 윤곽을 못 읽어, 점을 옮겨야 숫자가 나와요.' : ''}</p>` : ''}
  ${first && F.view === 'side' ? h`<p class="note">뼈 길이 (다리를 100으로 봄): ${ratios(k.pts).map(([n, v]) => `${n} ${v}`).join(', ')}</p>` : ''}
  <div class="acts">${first && here && F.view === 'side' ? h`<button type="button" class="btn ghost" data-f="side">반대쪽 팔다리로</button>` : ''}<button type="button" class="btn ghost" data-f="undo" ${F.undo.length ? '' : h`disabled`}>되돌리기</button><button type="button" class="btn ghost" data-f="reset" ${k && (k.moved.length || k.shifted) ? '' : h`disabled`}>${first ? '처음대로' : '이 지점 처음대로'}</button></div>`);
  if (was) e.querySelector(`[data-f="${was[0]}"][data-v="${was[1]}"]`)?.focus({ preventScroll: true });
}
function result() {
  const q = quality(F.frames), sq = F.kind === 'squat', res = F.kind === 'other' ? { kind: 'other', q } : sq ? squat(F.frames, F.edits, wideOf(), F.ready.side, F.tilt) : running(F.frames); F.res = res;
  const x = sq ? res.list[F.rep] : null, good = sq ? !!x?.trust : q.ok, run = F.kind === 'run', none = h`<span class="none">못 구함</span>`, lab = (n, note) => h`<i class="src c" title="앱이 계산">계</i>${n}${note ? h`<small>${note}</small>` : ''}`;
  const nums = !good || res.kind === 'other' ? '' : run ? LABEL.run.map(([k, n, u, note]) => h`<div class="row"><span class="lab">${lab(n, note)}</span><b class="val">${res[k] == null ? none : `${res[k]}${u}`}</b></div>`)
    : h`<table class="nums"><thead><tr><th><span class="sr">숫자</span></th>${KEYS.map(([, n]) => h`<th scope="col">${n}</th>`)}</tr></thead><tbody>${LABEL[F.view === 'front' ? 'front' : 'squat'].map(([k, n, u, note]) => h`<tr><th scope="row">${n}<small>${note ?? ''}</small></th>${KEYS.map(([id]) => h`<td>${x.keys[id].n[k] == null ? none : `${Math.round(x.keys[id].n[k])}${u}`}</td>`)}</tr>`)}</tbody></table>${row2('내려가는 시간', x.down)}${row2('올라오는 시간', x.up)}`;
  function row2(n, v) { return h`<div class="row"><span class="lab">${lab(n)}</span><b class="val">${v == null ? none : `${v}초`}</b></div>`; }
  const txt = nums ? coachForm(res, F.rep, F.ready, F.about) : '';
  $('.result').innerHTML = String(h`<section class="card"><h2 class="ct">뼈대를 찾은 장면</h2><p class="lead">${`${q.total}장면 가운데 ${q.found}장면`}${sq && res.auto ? `, 스쿼트 ${res.count}번` : ''}</p>${sq && F.fixed ? h`<p class="note">${F.fixed}장면은 ${F.view === 'front' ? '준비 자세를 기준으로' : '뼈 길이가 준비 자세와 달라'} 바로잡았어요.</p>` : ''}${q.warn.filter((w) => F.kind !== 'other' || !w.startsWith('옆모습')).map((w) => h`<p class="note warn">${w}</p>`)}${sq && !good ? h`<p class="note">세 지점의 관절을 직접 맞추면 숫자가 나와요.</p>` : ''}</section>
  ${nums && sq ? h`<section class="card"><h2 class="ct">수평 맞추기</h2><p class="note">${F.tiltNote}</p><label class="ta" for="form-tilt">카메라 기울기 <b class="tv">${F.tilt}도</b></label><input type="range" id="form-tilt" min="-15" max="15" step="0.5" value="${F.tilt}"><p class="note">화면에서 위쪽이 오른쪽으로 기울면 +, 왼쪽이면 -</p></section>` : ''}
  ${nums ? h`<section class="card"><h2 class="ct">숫자로 보면${sq && res.list.length > 1 ? `, ${F.rep + 1}번째` : ''}${x?.touched ? ' (내가 고침)' : ''}</h2>${nums}<p class="note">한쪽에서 찍은 영상으로 어림한 값이에요. 좋고 나쁨을 정하지 않아요.${run && res.strides < 4 ? ' 걸음이 몇 번 안 나와 더 어림이에요.' : ''}</p></section>` : ''}
  ${txt ? h`<section class="card"><h2 class="ct">${sq ? '3단계. Claude에게 보내고 가이드 받기' : 'Claude에게 보낼 글'}</h2>${sq ? h`<details class="peek" ${Object.keys(F.about).length ? h`open` : ''}><summary>내 몸 정보 더하기 (선택, 분석이 더 정확해져요)</summary><p class="note">저장하지 않고 아래 글에만 담아요.</p>${ABOUT.map(([k, n]) => h`<label class="ta">${n}<input type="text" maxlength="80" data-about="${k}" value="${F.about[k] ?? ''}"></label>`)}</details>` : ''}<p class="note count">${count(txt)}</p><details class="peek"><summary>보낼 글 보기</summary><pre class="send">${txt}</pre></details><div class="acts"><button type="button" class="btn" data-f="copy">복사</button>${sq ? h`<button type="button" class="btn ghost" data-f="photo">분석용 장면 사진 만들기</button>` : ''}</div>${sq ? h`<label class="sound"><input type="checkbox" id="form-face" ${F.hideFace ? h`checked` : ''}> 사진에서 얼굴 가리기</label><div class="photo"></div>` : ''}
  ${sq ? h`<label class="ta" for="form-guide">Claude의 답 붙여넣기</label><textarea id="form-guide" rows="5" placeholder="[전체] ...">${F.guideText ?? ''}</textarea><p class="note got">${got()}</p>` : ''}</section>` : ''}
  ${txt && sq ? h`<section class="card"><h2 class="ct">4단계. 가이드 영상</h2><p class="note">느리게 재생하다가 가이드가 있는 순간에 멈춰서 보여 줘요. 영상 파일로 만들면 뼈대와 설명이 함께 들어가요.</p><div class="acts"><button type="button" class="btn" data-f="watch" ${F.guide?.length ? '' : h`disabled`}>가이드와 함께 보기</button><button type="button" class="btn ghost" data-f="watchnum">숫자와 함께 보기</button></div><div class="acts"><button type="button" class="btn" data-f="make">${makeLabel(F.guide?.length)}</button></div><div class="made"></div><label class="sound"><input type="checkbox" id="form-sound" ${F.sound ? h`checked` : ''}> ${DUB ? '한국어 음성 넣기' : '소리로 읽어 주기'}</label>${DUB ? '' : h`<p class="note">영상 파일에 목소리를 넣는 것은 J-Squat 앱에서 돼요.</p>`}</section>` : ''}`);
  const g = $('#form-guide'), me = F;
  for (const i of $('.result').querySelectorAll('[data-about]')) i.addEventListener('input', () => { me.about[i.dataset.about] = i.value; const t = coachForm(me.res, me.rep, me.ready, me.about); $('.send').textContent = t; $('.count').textContent = count(t); });
  $('#form-tilt')?.addEventListener('change', (e) => { me.tilt = Number(e.target.value); me.tiltNote = '직접 맞췄어요.'; result(); });
  $('#form-face')?.addEventListener('change', (e) => { me.hideFace = e.target.checked; $('.photo').innerHTML = ''; }); if (g) g.addEventListener('input', () => { me.guideText = g.value; me.guide = readGuide(g.value, me.view === 'front' ? 'F' : 0); $('.got').textContent = got(); $('[data-f=watch]').disabled = !me.guide.length; $('[data-f=make]').textContent = makeLabel(me.guide.length); }); $('#form-sound')?.addEventListener('change', (e) => { me.sound = e.target.checked; if (me.sound && !DUB && !voice()) { me.sound = e.target.checked = false; me.api.toast('이 휴대폰 안에 한국어 목소리가 없어요. 글로 보여 드릴게요.', true); } });
  editor();
}
/** 점 끌기: 손가락 위치가 아니라 움직인 만큼 옮겨서 점이 손가락에 가리지 않는다 */
function dragging() {
  const c = $('canvas'), me = F; let d = null;
  const at = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * wideOf(), (e.clientY - r.top) / r.height, r.height]; };
  c.addEventListener('pointerdown', (e) => { if (F !== me || me.busy || !onKey()) return; const [x, y, H] = at(e), k = keyNow(), near = ALL().map(([j]) => [j, Math.hypot(k.pts[j][0] - x, k.pts[j][1] - y)]).sort((a, b) => a[1] - b[1])[0]; if (near[1] * H > 40) return; e.preventDefault(); c.setPointerCapture(e.pointerId); d = { j: near[0], x, y, p: k.pts[near[0]], moved: false }; me.joint = d.j; me.loupe = d.j; paint(); });
  c.addEventListener('pointermove', (e) => { if (!d) return; const [x, y] = at(e); if (!d.moved) { if (Math.hypot(x - d.x, y - d.y) < 0.004) return; d.moved = true; remember(); } moveJoint(d.j, d.p[0] + x - d.x, d.p[1] + y - d.y); if (me.step === 'keys') me.res = squat(me.frames, me.edits, wideOf(), me.ready.side, me.tilt); paint(); });
  const up = () => { if (!d) return; d = null; me.loupe = null; again(); paint(); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
}
/** 지금 장면에 가장 가까운 뼈대를 영상 위에 그린다. 고치는 지점이면 카메라 쪽 관절만 크게 */
function paint() {
  const v = $('video'), c = $('canvas'); if (!v.videoWidth) return;
  const W = Math.min(1600, Math.max(960, v.videoWidth)), H = Math.round(W * v.videoHeight / v.videoWidth); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const g = c.getContext('2d'), sl = $('input[type=range]'); g.clearRect(0, 0, W, H); if (F.bare) { g.fillStyle = '#0d1a1d'; g.fillRect(0, 0, W, H); }
  if (document.activeElement !== sl || !v.paused) sl.value = Math.round(v.currentTime / (v.duration || 1) * 1000); { const pb = $('.ctl button'); pb.textContent = F.playing ? '그만' : v.paused ? '재생' : '멈춤'; }
  const X = (p) => p[0] * H, Y = (p) => p[1] * H, w = Math.max(1.5, H / 130 / Math.sqrt(F.z || 1)), px = W / (c.clientWidth || W) / (F.z || 1); g.lineCap = 'round';
  const line = (p, q, color, k = 1) => { for (const [col, m] of [['rgba(5,20,23,.7)', 1.9], [color, 1]]) { g.strokeStyle = col; g.lineWidth = w * m * k; g.beginPath(); g.moveTo(X(p), Y(p)); g.lineTo(X(q), Y(q)); g.stroke(); } };
  const edit = !F.busy && !F.playing && onKey(), k = keyNow(); if (F.edge !== edit) { F.edge = edit; if (F.res?.kind === 'squat' || (F.kind === 'squat' && F.step === 'ready')) editor(); }
  if (edit) {
    c.dataset.drawn = 'edit'; const P = k.pts; for (const [a, b] of F.view === 'front' ? [['shoulderL', 'shoulderR'], ['hipL', 'hipR'], ...['L', 'R'].flatMap((x) => [['shoulder' + x, 'hip' + x], ['hip' + x, 'knee' + x], ['knee' + x, 'ankle' + x]])] : [['head', 'shoulder'], ['shoulder', 'elbow'], ['elbow', 'wrist'], ['shoulder', 'hip'], ['hip', 'knee'], ['knee', 'ankle'], ['ankle', 'heel'], ['heel', 'toe'], ['ankle', 'toe']]) line(P[a], P[b], '#ff9a63');
    if (P.backM) line(P.backL, P.backM, '#7be36a'), line(P.backM, P.backU, '#7be36a');
    for (const [j] of ALL()) { const on = j === F.joint, r = (on ? 11 : 8) * px, weak = P[j][2] < 0.5 && !k.moved.includes(j); g.beginPath(); g.arc(X(P[j]), Y(P[j]), r, 0, 7); g.fillStyle = on ? '#5fe0d8' : weak ? 'rgba(255,255,255,.25)' : '#fff'; g.fill(); g.lineWidth = 2.5 * px; g.strokeStyle = '#0d1a1d'; g.setLineDash(weak ? [4 * px, 3 * px] : []); g.stroke(); g.setLineDash([]); }
    if (F.loupe) { // 손가락에 가린 곳을 크게 보인다
      const p = P[F.loupe], R = 52 * px, bx = $('.screen').getBoundingClientRect(), cb = c.getBoundingClientRect(), x0 = (bx.left - cb.left) / cb.width * W, x1 = (bx.right - cb.left) / cb.width * W, cx = X(p) < (x0 + x1) / 2 ? x1 - R - 8 * px : x0 + R + 8 * px, cy = Math.max(0, (bx.top - cb.top) / cb.height * H) + R + 8 * px, z = 2.2, s = R * 2 / z, sc = v.videoWidth / W; g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fillStyle = '#0d1a1d'; g.fill(); g.clip(); g.drawImage(v, (X(p) - s / 2) * sc, (Y(p) - s / 2) * sc, s * sc, s * sc, cx - R, cy - R, R * 2, R * 2); g.restore();
      g.lineWidth = 3 * px; g.strokeStyle = '#fff'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke(); g.lineWidth = 1.5 * px; g.strokeStyle = '#ff9a63'; g.beginPath(); g.moveTo(cx - 12 * px, cy); g.lineTo(cx + 12 * px, cy); g.moveTo(cx, cy - 12 * px); g.lineTo(cx, cy + 12 * px); g.stroke();
    }
    return;
  }
  const p = poseAt(F.frames, v.currentTime, F.res?.kind === 'squat' ? F.res.list[F.rep] : null, F.ready?.side ?? 0); c.dataset.drawn = p ? '1' : ''; if (p) skeleton(g, p, X, Y, w, px);
}
function skeleton(g, pose, X, Y, w, px) {
  const f = { p: pose }; g.lineCap = 'round'; const line = (p, q, color) => { for (const [col, m] of [['rgba(5,20,23,.7)', 1.9], [color, 1]]) { g.strokeStyle = col; g.lineWidth = w * m; g.beginPath(); g.moveTo(X(p), Y(p)); g.lineTo(X(q), Y(q)); g.stroke(); } };
  const left = (i) => i % 2 === 1; for (const [a, b] of BONES) { const p = f.p[a], q = f.p[b]; if (Math.min(p[2], q[2]) >= 0.3) line(p, q, left(a) !== left(b) ? '#f3f8f7' : left(a) ? '#5fe0d8' : '#ff9a63'); }
  if (F.kind === 'squat' && F.view === 'side' && F.ready) { const a = f.p[J.head[F.ready.side]], b = f.p[J.shoulder[F.ready.side]]; if (Math.min(a[2], b[2]) >= 0.3) line(a, b, '#ffd23f'); } // 목
  if (F.playing && F.mark?.length) for (const [j, , i] of PTS()) if (F.mark.includes(j)) { const p = f.p[i ?? J[j][F.ready.side]]; g.beginPath(); g.arc(X(p), Y(p), 18 * px, 0, 7); g.strokeStyle = '#ffd23f'; g.lineWidth = 4 * px; g.stroke(); }
  g.fillStyle = '#fff'; for (const i of Object.values(J).flat()) if (f.p[i][2] >= 0.3) { g.beginPath(); g.arc(X(f.p[i]), Y(f.p[i]), w * 0.95, 0, 7); g.fill(); }
}
const count = (t) => `영상 대신 이 글을 보내요. ${t.length.toLocaleString('en')}자예요. 장면 사진도 함께 붙이면 더 자세히 봐요.`;
const makeLabel = (guide) => `${guide ? '가이드' : '숫자'} 영상 ${APP ? '만들어 갤러리에 저장' : '파일 만들기'}`;
const got = () => (F.guide?.length ? `가이드 ${F.guide.length}개를 읽었어요: ${F.guide.map((g) => g.name).join(', ')}` : F.guideText?.trim() ? '가이드를 찾지 못했어요. [전체], [최대]처럼 시작하는 줄이 있어야 해요.' : '');
/** 휴대폰 안에 들어 있는 한국어 목소리만 쓴다 (글을 밖으로 보내지 않게) */
const voice = () => globalThis.speechSynthesis?.getVoices().find((v) => v.localService && v.lang?.toLowerCase().startsWith('ko')) ?? null;
globalThis.speechSynthesis?.getVoices();
function stopGuide() { if (!F?.playing) return; F.playing = false; F.mark = null; F.cue = null; F.src?.stop(); F.src = null; const v = $('video'), c = $('.cue'); v.pause(); v.playbackRate = F.slow ? 0.25 : 1; c.hidden = true; c.textContent = ''; $('.screen').classList.remove('live'); globalThis.speechSynthesis?.cancel(); const b = $('[data-f=stop]'); if (b) { b.dataset.f = 'play'; } paint(); }
/** 느리게 재생하면서 가이드가 있는 순간마다 멈추고, 읽을 만큼 보여 준 뒤 이어 간다 */
async function playGuide(numbers, record) {
  const note = (t) => { $('.status').textContent = t; }, me = F, v = $('video'), c = $('.cue'), x = me.res.list[me.rep], list = schedule(numbers ? numberGuide(me.res, me.rep) : me.guide, x); if (!list.length) return;
  const dub = DUB && me.sound; if (dub) { audio ??= new AudioContext(); audio.resume(); }
  let rec = null; if (record) { try { rec = recorder(dub); } catch { return me.api.toast('이 브라우저에서는 영상 파일을 만들지 못해요. 보기만 할 수 있어요.', true); } }
  me.playing = true; const id = (me.playId = (me.playId ?? 0) + 1), live = () => F === me && me.playing && me.playId === id, nap = (ms) => new Promise((ok) => setTimeout(ok, ms)); $('.screen').classList.add('live'); $('[data-f=play]').dataset.f = 'stop'; $('.stage').scrollIntoView({ block: 'start', behavior: 'smooth' });
  const say = async (g) => {
    c.textContent = ''; const b = document.createElement('b'); b.textContent = g.name; c.append(b, g.say); c.hidden = false; me.mark = g.joints; me.cue = g; paint(); const read = Math.min(9000, 1400 + g.say.length * 95), buf = dubbed.get(g.say), vo = !dub && !rec && me.sound && voice();
    if (buf) { const s = audio.createBufferSource(); s.buffer = buf; s.connect(audio.destination); if (rec?.sink) s.connect(rec.sink); me.src = s; s.start(); for (let t = 0; t < Math.max(1200, buf.duration * 1000 + 500) && live(); t += 100) await nap(100); }
    else if (vo) { const u = new SpeechSynthesisUtterance(g.say); u.voice = vo; u.lang = vo.lang; const end = new Promise((ok) => { u.onend = u.onerror = ok; }); speechSynthesis.cancel(); speechSynthesis.speak(u); await Promise.race([Promise.all([end, nap(1200)]), nap(read + 6000)]); } else for (let t = 0; t < read && live(); t += 100) await nap(100);
    if (live()) { c.hidden = true; me.mark = null; me.cue = null; }
  };
  const dubbed = new Map();
  if (dub) {
    note('목소리를 만드는 중');
    for (const g of list) { const b = await clip(g.say).catch(() => null); if (!live()) return rec?.drop(); if (!b) { dubbed.clear(); me.api.toast('이 휴대폰 안의 한국어 목소리를 쓰지 못해 글로만 보여 드려요. 휴대폰 설정의 글자 읽어주기에서 한국어를 받아 주세요.', true); break; } dubbed.set(g.say, b); }
    note('');
  }
  v.pause(); v.playbackRate = 0.5; const s0 = wait(v, 'seeked').catch(() => {}); v.currentTime = Math.max(0, list[0].t - 0.3) + 0.001; await s0; await nap(300); rec?.start();
  for (const g of list) { if (!live()) return rec?.drop(); if (v.currentTime < g.t - 0.02) { await v.play().catch(() => {}); while (live() && !v.ended && !v.paused && v.currentTime < g.t) await new Promise((ok) => requestAnimationFrame(ok)); v.pause(); } if (!live()) return rec?.drop(); if (Math.abs(v.currentTime - g.t) > 0.02) { const s = wait(v, 'seeked').catch(() => {}); v.currentTime = Math.min(v.duration, g.t + 0.001); await s; } if (!live()) return rec?.drop(); await say(g); }
  if (!live()) return rec?.drop(); if (rec) { const out = await rec.finish(); if (F !== me) return; stopGuide(); made(out); return; }
  if (live()) { stopGuide(); $('.result').lastElementChild?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}
// ── 가이드 영상 파일: 영상 전체(비율 그대로) + 뼈대 + 설명(과 목소리)을 캔버스에 겹쳐 그리며 녹화한다. 모두 휴대폰 안에서 한다
const VW = 720, CH = 260;
function recorder(dub) {
  const me = F, v = $('video'), c = document.createElement('canvas'), wide = wideOf(), VH = 2 * Math.round(Math.min(1280, VW / wide) / 2); c.width = VW; c.height = VH + CH; const g = c.getContext('2d', { alpha: false });
  const type = (dub ? ['video/mp4;codecs=avc1.42E028,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] : ['video/mp4;codecs=avc1.42E028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']).find((t) => MediaRecorder.isTypeSupported(t)); if (!type) throw new Error('no type');
  const k = Math.min(VW / wide, VH), X = (p) => VW / 2 + (p[0] - wide / 2) * k, Y = (p) => VH / 2 + (p[1] - 0.5) * k; let on = true;
  const x = me.res.list[me.rep];
  const frame = () => {
    if (!on) return; g.fillStyle = '#0d1a1d'; g.fillRect(0, 0, VW, VH + CH); g.save(); g.beginPath(); g.rect(0, 0, VW, VH); g.clip(); g.drawImage(v, X([0, 0]), Y([0, 0]), wide * k, k);
    const p = poseAt(me.frames, v.currentTime, x, me.ready.side); if (p) skeleton(g, p, X, Y, 5, 2); g.restore();
    const cue = me.cue; g.fillStyle = '#0d1a1d'; g.fillRect(0, VH, VW, CH); g.textBaseline = 'top'; const font = (w, z) => { g.font = `${w} ${z}px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif`; };
    if (cue) { font(700, 26); g.fillStyle = '#ffd23f'; g.fillText(cue.name, 32, VH + 24); let z = 36, lines; do { font(600, z); lines = wrap(g, cue.say, VW - 64); z -= 3; } while (lines.length * (z + 3) * 1.4 > CH - 80 && z > 20); g.fillStyle = '#fff'; lines.forEach((l, i) => g.fillText(l, 32, VH + 66 + i * (z + 3) * 1.4)); } else { font(600, 24); g.fillStyle = '#9db3b5'; g.fillText('J-Fitness 스쿼트 가이드 · 느리게 재생', 32, VH + 24); }
    requestAnimationFrame(frame);
  };
  const sink = dub ? audio.createMediaStreamDestination() : null, stream = c.captureStream(30); if (sink) stream.addTrack(sink.stream.getAudioTracks()[0]);
  const m = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 4e6, audioBitsPerSecond: 128000 }), parts = []; m.ondataavailable = (e) => e.data.size && parts.push(e.data);
  return { sink, start: () => { frame(); m.start(1000); }, drop: () => { on = false; if (m.state !== 'inactive') m.stop(); }, finish: () => new Promise((ok) => { m.onstop = () => { on = false; ok(new Blob(parts, { type: type.split(';')[0] })); }; m.stop(); }) };
}
/** 띄어쓰기에서 줄을 바꾸고, 한 낱말이 너무 길면 글자에서 바꾼다 */
function wrap(g, text, width) { const out = []; let l = ''; for (const w of text.split(' ')) { const t = l ? `${l} ${w}` : w; if (g.measureText(t).width <= width) { l = t; continue; } if (l) out.push(l); l = ''; for (const ch of w) { if (g.measureText(l + ch).width > width) { out.push(l); l = ''; } l += ch; } } if (l) out.push(l); return out; }
function made(blob) {
  if (F.madeUrl) URL.revokeObjectURL(F.madeUrl); F.made = blob; F.madeUrl = URL.createObjectURL(blob); const ext = blob.type.includes('mp4') ? 'mp4' : 'webm', name = `squat-guide.${ext}`, f = new File([blob], name, { type: blob.type }); F.file = f;
  $('.made').innerHTML = String(h`<p class="note">다 만들었어요. ${(blob.size / 1048576).toFixed(1)}MB${ext === 'webm' ? '. 이 브라우저는 webm 형식으로 만들어요. 안 열리는 앱이 있을 수 있어요' : ''}.</p><video controls playsinline src="${F.madeUrl}"></video><div class="acts">${APP ? h`<button type="button" class="btn" data-f="keep">갤러리에 저장</button>` : h`<a class="btn" href="${F.madeUrl}" download="${name}">휴대폰에 저장</a>`}${APP || navigator.canShare?.({ files: [f] }) ? h`<button type="button" class="btn ghost" data-f="share">공유</button>` : ''}</div>`); $('.made').scrollIntoView({ block: 'center', behavior: 'smooth' });
  if (APP) keep(blob);
}
/** 분석용 장면 사진: 고른 스쿼트의 세 지점을 영상 전체 + 뼈대로 나란히 그린다. Claude에게 글과 함께 붙인다 */
async function photo() {
  const me = F, v = $('video'), x = me.res.list[me.rep], back = v.currentTime, wide = wideOf(), W = 480, H = Math.round(W / wide), c = document.createElement('canvas'); c.width = W * 3; c.height = H + 56; const g = c.getContext('2d', { alpha: false }); me.busy = true;
  try {
    for (const [n, [id, name]] of KEYS.entries()) {
      const y = x.keys[id], s = wait(v, 'seeked').catch(() => {}); v.pause(); v.currentTime = y.t + 0.001; await s; if (F !== me) return;
      g.save(); g.translate(n * W, 0); g.beginPath(); g.rect(0, 0, W, H + 56); g.clip(); g.fillStyle = '#0d1a1d'; g.fillRect(0, 0, W, H + 56); g.drawImage(v, 0, 0, W, H);
      const p = poseAt(me.frames, y.t, x, me.ready.side), X = (q) => q[0] * H, Y = (q) => q[1] * H;
      if (p && me.hideFace) { const nose = p[0], neck = [(p[11][0] + p[12][0]) / 2, (p[11][1] + p[12][1]) / 2], at = [(nose[0] + p[7][0] + p[8][0]) / 3, (nose[1] + p[7][1] + p[8][1]) / 3]; g.beginPath(); g.arc(X(at), Y(at), Math.max(H / 22, Math.hypot(nose[0] - neck[0], nose[1] - neck[1]) * H * 0.6), 0, 7); g.fillStyle = '#5b6b6e'; g.fill(); }
      if (p) skeleton(g, p, X, Y, Math.max(2, H / 260), 1);
      if (y.pts.backOk) { g.strokeStyle = '#7be36a'; g.lineWidth = Math.max(2, H / 260); g.beginPath(); ['backL', 'backM', 'backU'].forEach((id, i) => g[i ? 'lineTo' : 'moveTo'](X(y.pts[id]), Y(y.pts[id]))); g.stroke(); }
      g.fillStyle = '#fff'; g.font = '600 22px -apple-system, "Noto Sans KR", sans-serif'; g.textBaseline = 'top'; g.fillText(`${name} · ${Math.round(y.t * 10) / 10}초`, 16, H + 16); g.restore();
    }
  } finally { if (F === me) { me.busy = false; v.currentTime = back; } }
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9)); if (F !== me || !blob) return;
  if (me.shotUrl) URL.revokeObjectURL(me.shotUrl); me.shot = blob; me.shotUrl = URL.createObjectURL(blob); const name = 'squat-keys.jpg';
  $('.photo').innerHTML = String(h`<img alt="세 지점 장면" src="${me.shotUrl}"><div class="acts">${APP ? h`<button type="button" class="btn" data-f="photokeep">갤러리에 저장</button>` : h`<a class="btn" href="${me.shotUrl}" download="${name}">휴대폰에 저장</a>`}${APP || navigator.canShare?.({ files: [new File([blob], name, { type: blob.type })] }) ? h`<button type="button" class="btn ghost" data-f="photoshare">Claude에 보내기·공유</button>` : ''}</div>`);
  paint(); if (APP) keep(blob);
}
/** 앱에 영상·사진을 조각으로 넘긴다. 같은 것은 한 번만 */
async function hand(b) {
  if (F.handed === b) return; const N = 3 << 18; if (!APP.begin(extOf(b))) throw 0;
  for (let i = 0; i < b.size; i += N) { const u = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b.slice(i, i + N)); }); if (!APP.append(u.slice(u.indexOf(',') + 1))) throw 0; }
  F.handed = b;
}
const extOf = (b) => (b.type.includes('jpeg') ? 'jpg' : b.type.includes('mp4') ? 'mp4' : 'webm');
async function keep(b) { try { await hand(b); const why = APP.save(); F.api.toast(why || '갤러리의 J-Squat 폴더에 저장했어요', !!why); } catch { F.api.toast('저장하지 못했어요. 남은 공간을 확인해 주세요.', true); } }
async function share(b) { if (APP) { try { await hand(b); if (!APP.share()) throw 0; } catch { F.api.toast('공유하지 못했어요. 저장한 뒤 보내 주세요.', true); } return; } try { await navigator.share({ files: [new File([b], `squat.${extOf(b)}`, { type: b.type })] }); } catch (e) { if (e.name !== 'AbortError') F.api.toast('공유하지 못했어요. 저장한 뒤 보내 주세요.', true); } }
