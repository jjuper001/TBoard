// 자세 보기: 영상을 휴대폰 안에서만 분석해 뼈대를 겹쳐 보인다. 영상은 올리지도 저장하지도 않는다
import { h, icon } from '../ui.js';
import { BONES, J, KEYS, LABEL, POINTS, running, squat, quality, coachForm, inOrder, fitAll, ratios, readyFrom, readyProblem } from '../rules/form.js';
const SEC = 10, FPS = 30, KINDS = [['squat', '맨몸 스쿼트'], ['run', '달리기'], ['other', '그 밖']]; // 테스트 앱은 스쿼트만 보인다
let F = null, engine = null;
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
  <div class="acts"><label class="btn file">영상 고르기<input type="file" accept="video/*" class="sr" id="form-file"></label></div>
  <p class="note err warn" role="alert" hidden></p>
  <section class="card stage" hidden><div class="screen"><video muted playsinline preload="auto"></video><canvas></canvas></div>
    <input type="range" min="0" max="1000" value="0" aria-label="영상 자리"><div class="ctl"><button type="button" class="btn ghost" data-f="play">재생</button><button type="button" class="btn ghost" data-f="back" aria-label="한 장면 앞으로">‹</button><button type="button" class="btn ghost" data-f="next" aria-label="한 장면 뒤로">›</button><button type="button" class="btn ghost" data-f="slow" aria-pressed="false">천천히</button><button type="button" class="btn ghost" data-f="bare" aria-pressed="false" hidden>뼈대만</button></div>
    <div class="acts end"><button type="button" class="btn" data-f="run">뼈대 그리기</button></div><p class="note guide"></p><p class="note status" role="status"></p><div class="edit" hidden></div></section>
  <div class="result"></div>
  <details class="fold"><summary>잘 찍는 법</summary><div><ul><li>휴대폰을 허리 높이에 세우고 바로 옆에서 찍어요.</li><li>휴대폰이 기울면 몸통 기울기도 그만큼 틀려요. 반듯하게 세워요.</li><li>머리부터 발끝까지, 한 사람만 나오게 해요. 4m 안에서 찍어요.</li>${kinds.includes('run') ? h`<li>러닝머신이면 10초면 충분해요. 밖에서는 화면을 지나가는 동안만 재서 덜 정확해요.</li>` : h`<li>서 있는 모습부터 찍기 시작해 2~3번 앉았다 일어나면 충분해요.</li>`}<li>몸에 붙는 옷이 더 잘 잡혀요.</li></ul></div></details>`); return el; };
export function mountForm(host, api, kinds = ['squat', 'run', 'other']) {
  if (!F) { F = { el: make(kinds), kind: kinds[0], frames: [], ready: null, step: 'ready', edits: {}, undo: [], rep: 0, key: null, joint: null, url: null, busy: false, bare: false, slow: false }; wire(api); }
  F.api = api; host.replaceWith(F.el); paint();
}
/** 화면을 떠나면 영상을 놓아 준다 */
export function leaveForm() { if (!F) return; F.stop = true; F.el.querySelector('video').pause(); if (F.url) URL.revokeObjectURL(F.url); F = null; }
const $ = (s) => F.el.querySelector(s), say = (t) => { $('.status').textContent = t; }, fail = (t) => { const e = $('.err'); e.textContent = t ?? ''; e.hidden = !t; };

function wire() {
  const me = F, v = $('video'), slide = $('input[type=range]');
  $('#form-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || me.busy) return; fail(); me.frames = []; me.ready = null; me.res = null; me.step = 'ready'; zoom(); clearEdits(); $('.result').innerHTML = ''; $('[data-f=bare]').hidden = true; me.bare = false; if (me.url) URL.revokeObjectURL(me.url);
    me.url = URL.createObjectURL(f); v.src = me.url;
    try { if (v.readyState < 2) { const bad = new Promise((_, no) => v.addEventListener('error', () => no(new Error('이 영상은 브라우저가 열지 못해요. 다른 영상으로 해 주세요.')), { once: true })); await Promise.race([wait(v, 'loadeddata', 20000), bad]); } } catch (x) { if (F === me) { $('.stage').hidden = true; fail(x.message); } return; }
    if (F !== me) return; $('.stage').hidden = false; say(''); toReady(); paint();
  });
  slide.addEventListener('input', () => { if (me.busy) return; v.pause(); v.currentTime = slide.value / 1000 * v.duration; });
  for (const ev of ['seeked', 'play', 'pause', 'loadeddata']) v.addEventListener(ev, () => F === me && paint());
  dragging(); const fit = () => F === me && (zoom(), paint()); addEventListener('resize', fit);
  const tick = () => { if (F !== me) return; if (!v.paused && !me.busy) paint(); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  me.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-f]'); if (!b) return; const k = b.dataset.f;
    if (k === 'copy') { try { await navigator.clipboard.writeText(coachForm(me.res, me.rep, me.ready)); me.api.toast('복사했어요. Claude에게 붙여 넣으세요'); } catch { me.api.toast('복사하지 못했어요. 아래 글을 직접 골라 복사해 주세요.', true); } return; }
    if (k === 'cancel') { me.stop = true; return; } if (me.busy) return;
    if (k === 'kind') { me.kind = b.dataset.v; for (const x of me.el.querySelectorAll('[data-f=kind]')) x.setAttribute('aria-checked', String(x === b)); me.key = null; me.joint = null; if (v.src && !me.frames.length) toReady(); if (me.frames.length) { result(); if (me.kind === 'squat') EDIT.key('bottom'); else paint(); } }
    if (k === 'play') { if (v.paused) { if (v.ended) v.currentTime = 0; v.play().catch(() => {}); } else v.pause(); }
    if (k === 'back' || k === 'next') { v.pause(); v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + (k === 'back' ? -1 : 1) / FPS)); }
    if (k === 'slow') { me.slow = !me.slow; v.playbackRate = me.slow ? 0.25 : 1; b.setAttribute('aria-pressed', String(me.slow)); }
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
  try { const eng = await load(); if (me !== F) return; const t = v.currentTime, r = eng.detectForVideo(v, (me.clock = Math.max(me.clock ?? 0, performance.now()) + 1)), p = r.landmarks[0], a = wideOf(); me.ready = readyFrom({ t: Math.max(0, t - 0.001), p: p ? p.map((q) => [q.x * a, q.y, q.visibility ?? 1]) : null }, a); say(''); } catch (x) { if (me === F) { say(''); fail(x.message); } } finally { if (me === F) { me.busy = false; b.disabled = false; toReady(); paint(); } }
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
    say(''); $('[data-f=bare]').hidden = false; v.currentTime = from; if (me.kind === 'squat') { const x = fitAll(out, me.ready); me.frames = x.frames; me.fixed = x.fixed; me.step = 'keys'; } result(); if (me.kind === 'squat') EDIT.key('bottom');
  } catch (x) { if (me === F) { say(''); fail(x.message); } } finally { if (me === F) { me.busy = false; b.dataset.f = 'run'; if (me.stop) { say('그만뒀어요.'); me.frames = []; } if (me.kind === 'squat' && me.step === 'ready') toReady(); else b.textContent = me.kind === 'squat' ? '준비 자세부터 다시' : me.frames.length ? '다시 그리기' : '뼈대 그리기'; paint(); } }
}
const clearEdits = () => { F.edits = {}; F.undo = []; F.rep = 0; F.key = null; F.joint = null; F.sure = false; const e = $('.edit'); e.hidden = true; e.innerHTML = ''; $('canvas').classList.remove('on'); };
const wideOf = () => { const v = $('video'); return v.videoWidth / v.videoHeight || 1; };
window.jfForm = () => structuredClone(keyNow()?.pts ?? null); // 시험이 점의 자리를 읽는다
const keyNow = () => (F.kind === 'squat' && F.step === 'ready' ? F.ready : F.res?.kind === 'squat' && F.key ? F.res.list[F.rep]?.keys[F.key] : null);
/** 지금 화면이 고치는 지점의 장면인가 */
const onKey = () => { const k = keyNow(); return !!k && $('video').paused && Math.abs($('video').currentTime - k.t) < 0.6 / FPS; };
const seek = (t) => { const v = $('video'); v.pause(); v.currentTime = t + 0.001; };
const remember = () => { F.undo.push(JSON.stringify([F.edits, F.ready])); if (F.undo.length > 40) F.undo.shift(); F.sure = false; if (F.step === 'keys') $('[data-f=run]').textContent = '준비 자세부터 다시'; };
const put = (patch) => { if (F.step === 'ready') { F.ready = { ...F.ready, pts: patch.pts, moved: patch.moved }; return; } const r = (F.edits[F.rep] ??= {}); r[F.key] = { ...r[F.key], ...patch }; };
/** 관절 하나를 옮긴다 (화면 밖으로는 못 나감) */
function moveJoint(j, x, y) { const k = keyNow(), pts = structuredClone(k.pts); pts[j] = [Math.max(0, Math.min(wideOf(), x)), Math.max(0, Math.min(1, y)), 1]; put({ i: k.i, pts, moved: [...new Set([...k.moved, j])] }); }
/** 준비 자세의 사람이 화면에 가득 차게 확대한다. 앉거나 팔을 뻗어도 들어오게 옆을 넉넉히 둔다 */
function zoom() {
  const box = $('.screen'), v = $('video'), c = $('canvas'), P = F.kind === 'squat' && F.ready ? POINTS.map(([j]) => F.ready.auto[j]) : null; box.classList.toggle('zoom', !!P); F.z = 1;
  if (!P) { v.style.transform = c.style.transform = ''; return; }
  const ys = P.map((p) => p[1]), xs = P.map((p) => p[0]), tall = Math.max(...ys) - Math.min(...ys) + 0.06, h = v.offsetHeight, z = Math.max(1, Math.min(6, box.clientHeight * 0.9 / (tall * h), box.clientWidth / (tall * 0.95 * h))), cx = (Math.max(...xs) + Math.min(...xs)) / 2 * h, cy = ((Math.max(...ys) + Math.min(...ys)) / 2 - 0.015) * h;
  const T = `translate(${(box.clientWidth / 2 - v.offsetLeft - cx * z).toFixed(1)}px,${(box.clientHeight / 2 - v.offsetTop - cy * z).toFixed(1)}px) scale(${z.toFixed(3)})`; F.z = z; for (const e of [v, c]) e.style.transform = T;
}
const again = () => (F.step === 'ready' ? editor() : result());
const EDIT = {
  rep: (v) => { F.rep = Number(v); F.joint = null; result(); EDIT.key(F.key ?? 'bottom'); },
  back2: () => { seek(F.ready.t); }, other: () => { F.ready = null; toReady(); catchReady(); },
  key: (v) => { F.key = v; F.joint = null; const k = keyNow(); if (k) seek(k.t); editor(); paint(); },
  here: () => { const v = $('video'), i = F.frames.reduce((b, f, n) => (Math.abs(f.t - v.currentTime) < Math.abs(F.frames[b].t - v.currentTime) ? n : b), 0), keys = F.res.list[F.rep].keys; if (i === keys[F.key].i) return; if (!inOrder(keys, F.key, i)) return F.api.toast('최소, 중간, 최대 순서로 와야 해요. 다른 장면을 골라 주세요.', true); remember(); F.edits[F.rep] = { ...F.edits[F.rep], [F.key]: { i } }; F.joint = null; result(); seek(F.frames[i].t); },
  side: () => { remember(); F.ready = readyFrom(F.ready.raw, wideOf(), 1 - F.ready.side); F.joint = null; again(); paint(); },
  joint: (v) => { F.joint = F.joint === v ? null : v; editor(); paint(); },
  nudge: (v) => { if (!F.joint || !onKey()) return; const [dx, dy] = v.split(',').map(Number), p = keyNow().pts[F.joint]; remember(); moveJoint(F.joint, p[0] + dx * 0.004, p[1] + dy * 0.004); again(); paint(); },
  undo: () => { if (!F.undo.length) return; [F.edits, F.ready] = JSON.parse(F.undo.pop()); again(); const k = keyNow(); if (k) seek(k.t); paint(); },
  reset: () => { if (F.step === 'ready') { remember(); F.ready = { ...F.ready, pts: structuredClone(F.ready.auto), moved: [] }; F.joint = null; again(); paint(); return; } if (!F.edits[F.rep]?.[F.key]) return; remember(); delete F.edits[F.rep][F.key]; if (!Object.keys(F.edits[F.rep]).length) delete F.edits[F.rep]; F.joint = null; result(); seek(keyNow().t); paint(); },
};
/** 세 지점 고치기 칸 */
function editor() {
  const e = $('.edit'), r = F.res, first = F.kind === 'squat' && F.step === 'ready', show = first ? !!F.ready : r?.kind === 'squat' && F.frames.length > 0; e.hidden = !show; $('canvas').classList.toggle('on', show && onKey()); if (!show) return;
  const x = first ? null : r.list[F.rep], k = keyNow(), here = onKey(), foc = document.activeElement?.closest?.('.edit [data-f]'), was = foc && [foc.dataset.f, foc.dataset.v ?? ''], weak = k ? POINTS.filter(([j]) => !k.moved.includes(j) && k.pts[j][2] < 0.5) : [];
  e.innerHTML = String(h`${first ? h`<h2 class="ct">1단계. 준비 자세 맞추기</h2><p class="note">머리, 팔, 다리의 점이 관절 가운데에 오게 맞추세요. 여기서 잰 뼈 길이 비율로 모든 장면을 바로잡아요.</p>${readyProblem(k.pts) ? h`<p class="note warn">${readyProblem(k.pts)}</p>` : ''}` : h`<h2 class="ct">2단계. 세 지점 고치기</h2>${r.auto ? '' : h`<p class="note warn">스쿼트를 저절로 찾지 못했어요. 세 지점의 장면을 직접 골라 주세요.</p>`}`}
  ${!first && r.list.length > 1 ? h`<div class="chips seg" role="radiogroup" aria-label="몇 번째 스쿼트">${r.list.map((_, i) => h`<button type="button" class="chip" role="radio" aria-checked="${i === F.rep ? 'true' : 'false'}" data-f="rep" data-v="${i}">${i + 1}번째</button>`)}</div>` : ''}
  ${first ? '' : h`<div class="chips seg keys3" role="radiogroup" aria-label="고칠 지점">${KEYS.map(([id, n, sub]) => { const y = x.keys[id]; return h`<button type="button" class="chip" role="radio" aria-checked="${id === F.key ? 'true' : 'false'}" data-f="key" data-v="${id}">${n}<small>${y.moved.length || y.shifted ? '고침' : sub}</small></button>`; })}</div>`}
  ${!k ? '' : here ? h`<p class="note">점을 손가락으로 끌어 옮기세요. 작게 옮기려면 관절을 고르고 화살표를 누르세요.</p>${k.pts.guess && !k.moved.length ? h`<p class="note warn">이 장면에서는 뼈대를 못 찾아서 어림으로 놓았어요.</p>` : weak.length ? h`<p class="note warn">${weak.map(([, n]) => n).join(', ')}는 자신이 없는 점이에요. 맞는지 봐 주세요.</p>` : ''}
  <div class="chips joints">${POINTS.map(([j, n]) => h`<button type="button" class="chip" aria-pressed="${j === F.joint ? 'true' : 'false'}" data-f="joint" data-v="${j}">${n}${k.moved.includes(j) ? ' ·' : ''}</button>`)}</div>
  ${F.joint ? h`<div class="nudge">${[['-1,0', '←', '왼쪽으로'], ['0,-1', '↑', '위로'], ['0,1', '↓', '아래로'], ['1,0', '→', '오른쪽으로']].map(([v, t, l]) => h`<button type="button" class="btn ghost" data-f="nudge" data-v="${v}" aria-label="${l}">${t}</button>`)}</div>` : ''}`
    : first ? h`<div class="acts"><button type="button" class="btn ghost" data-f="back2">준비 자세 장면으로 돌아가기</button><button type="button" class="btn ghost" data-f="other">이 장면을 준비 자세로</button></div>`
    : h`<p class="note">막대나 ‹ › 로 맞는 장면을 찾은 뒤 누르세요.</p><div class="acts"><button type="button" class="btn" data-f="here">지금 장면을 ${KEYS.find((y) => y[0] === F.key)[1]} 지점으로</button><button type="button" class="btn ghost" data-f="key" data-v="${F.key}">원래 장면으로 돌아가기</button></div>`}
  ${first ? h`<p class="note">뼈 길이 (다리를 100으로 봄): ${ratios(k.pts).map(([n, v]) => `${n} ${v}`).join(', ')}</p>` : ''}
  <div class="acts">${first && here ? h`<button type="button" class="btn ghost" data-f="side">반대쪽 팔다리로</button>` : ''}<button type="button" class="btn ghost" data-f="undo" ${F.undo.length ? '' : h`disabled`}>되돌리기</button><button type="button" class="btn ghost" data-f="reset" ${k && (k.moved.length || k.shifted) ? '' : h`disabled`}>${first ? '처음대로' : '이 지점 처음대로'}</button></div>`);
  if (was) e.querySelector(`[data-f="${was[0]}"][data-v="${was[1]}"]`)?.focus({ preventScroll: true });
}
function result() {
  const q = quality(F.frames), sq = F.kind === 'squat', res = F.kind === 'other' ? { kind: 'other', q } : sq ? squat(F.frames, F.edits, wideOf(), F.ready.side) : running(F.frames); F.res = res;
  const x = sq ? res.list[F.rep] : null, good = sq ? !!x?.trust : q.ok, run = F.kind === 'run', none = h`<span class="none">못 구함</span>`, lab = (n, note) => h`<i class="src c" title="앱이 계산">계</i>${n}${note ? h`<small>${note}</small>` : ''}`;
  const nums = !good || res.kind === 'other' ? '' : run ? LABEL.run.map(([k, n, u, note]) => h`<div class="row"><span class="lab">${lab(n, note)}</span><b class="val">${res[k] == null ? none : `${res[k]}${u}`}</b></div>`)
    : h`<table class="nums"><thead><tr><th><span class="sr">숫자</span></th>${KEYS.map(([, n]) => h`<th scope="col">${n}</th>`)}</tr></thead><tbody>${LABEL.squat.map(([k, n, u, note]) => h`<tr><th scope="row">${n}<small>${note ?? ''}</small></th>${KEYS.map(([id]) => h`<td>${x.keys[id].n[k] == null ? none : `${Math.round(x.keys[id].n[k])}${u}`}</td>`)}</tr>`)}</tbody></table>${row2('내려가는 시간', x.down)}${row2('올라오는 시간', x.up)}`;
  function row2(n, v) { return h`<div class="row"><span class="lab">${lab(n)}</span><b class="val">${v == null ? none : `${v}초`}</b></div>`; }
  const txt = nums ? coachForm(res, F.rep, F.ready) : '';
  $('.result').innerHTML = String(h`<section class="card"><h2 class="ct">뼈대를 찾은 장면</h2><p class="lead">${`${q.total}장면 가운데 ${q.found}장면`}${sq && res.auto ? `, 스쿼트 ${res.count}번` : ''}</p>${sq && F.fixed ? h`<p class="note">${F.fixed}장면은 뼈 길이가 준비 자세와 달라 바로잡았어요.</p>` : ''}${q.warn.filter((w) => F.kind !== 'other' || !w.startsWith('옆모습')).map((w) => h`<p class="note warn">${w}</p>`)}${sq && !good ? h`<p class="note">세 지점의 관절을 직접 맞추면 숫자가 나와요.</p>` : ''}</section>
  ${nums ? h`<section class="card"><h2 class="ct">숫자로 보면${sq && res.list.length > 1 ? `, ${F.rep + 1}번째` : ''}${x?.touched ? ' (내가 고침)' : ''}</h2>${nums}<p class="note">한쪽에서 찍은 영상으로 어림한 값이에요. 좋고 나쁨을 정하지 않아요.${run && res.strides < 4 ? ' 걸음이 몇 번 안 나와 더 어림이에요.' : ''}</p></section>` : ''}
  ${txt ? h`<section class="card"><h2 class="ct">Claude에게 보낼 글</h2><p class="note">${`영상 대신 이 글만 보내요. ${txt.length.toLocaleString('en')}자예요.`}</p><pre class="send">${txt}</pre><div class="acts"><button type="button" class="btn" data-f="copy">복사</button></div></section>` : ''}`);
  editor();
}
/** 점 끌기: 손가락 위치가 아니라 움직인 만큼 옮겨서 점이 손가락에 가리지 않는다 */
function dragging() {
  const c = $('canvas'), me = F; let d = null;
  const at = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * wideOf(), (e.clientY - r.top) / r.height, r.height]; };
  c.addEventListener('pointerdown', (e) => { if (F !== me || me.busy || !onKey()) return; const [x, y, H] = at(e), k = keyNow(), near = POINTS.map(([j]) => [j, Math.hypot(k.pts[j][0] - x, k.pts[j][1] - y)]).sort((a, b) => a[1] - b[1])[0]; if (near[1] * H > 40) return; e.preventDefault(); c.setPointerCapture(e.pointerId); d = { j: near[0], x, y, p: k.pts[near[0]], moved: false }; me.joint = d.j; me.loupe = d.j; paint(); });
  c.addEventListener('pointermove', (e) => { if (!d) return; const [x, y] = at(e); if (!d.moved) { if (Math.hypot(x - d.x, y - d.y) < 0.004) return; d.moved = true; remember(); } moveJoint(d.j, d.p[0] + x - d.x, d.p[1] + y - d.y); if (me.step === 'keys') me.res = squat(me.frames, me.edits, wideOf(), me.ready.side); paint(); });
  const up = () => { if (!d) return; d = null; me.loupe = null; again(); paint(); }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
}
/** 지금 장면에 가장 가까운 뼈대를 영상 위에 그린다. 고치는 지점이면 카메라 쪽 관절만 크게 */
function paint() {
  const v = $('video'), c = $('canvas'); if (!v.videoWidth) return;
  const W = Math.min(1600, Math.max(960, v.videoWidth)), H = Math.round(W * v.videoHeight / v.videoWidth); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const g = c.getContext('2d'), sl = $('input[type=range]'); g.clearRect(0, 0, W, H); if (F.bare) { g.fillStyle = '#0d1a1d'; g.fillRect(0, 0, W, H); }
  if (document.activeElement !== sl || !v.paused) sl.value = Math.round(v.currentTime / (v.duration || 1) * 1000); $('[data-f=play]').textContent = v.paused ? '재생' : '멈춤';
  const X = (p) => p[0] * H, Y = (p) => p[1] * H, w = Math.max(1.5, H / 130 / Math.sqrt(F.z || 1)), px = W / (c.clientWidth || W) / (F.z || 1); g.lineCap = 'round';
  const line = (p, q, color, k = 1) => { for (const [col, m] of [['rgba(5,20,23,.7)', 1.9], [color, 1]]) { g.strokeStyle = col; g.lineWidth = w * m * k; g.beginPath(); g.moveTo(X(p), Y(p)); g.lineTo(X(q), Y(q)); g.stroke(); } };
  const edit = !F.busy && onKey(), k = keyNow(); if (F.edge !== edit) { F.edge = edit; if (F.res?.kind === 'squat' || (F.kind === 'squat' && F.step === 'ready')) editor(); }
  if (edit) {
    c.dataset.drawn = 'edit'; const P = k.pts; for (const [a, b] of [['head', 'shoulder'], ['shoulder', 'elbow'], ['elbow', 'wrist'], ['shoulder', 'hip'], ['hip', 'knee'], ['knee', 'ankle'], ['ankle', 'heel'], ['heel', 'toe'], ['ankle', 'toe']]) line(P[a], P[b], '#ff9a63');
    for (const [j] of POINTS) { const on = j === F.joint, r = (on ? 11 : 8) * px, weak = P[j][2] < 0.5 && !k.moved.includes(j); g.beginPath(); g.arc(X(P[j]), Y(P[j]), r, 0, 7); g.fillStyle = on ? '#5fe0d8' : weak ? 'rgba(255,255,255,.25)' : '#fff'; g.fill(); g.lineWidth = 2.5 * px; g.strokeStyle = '#0d1a1d'; g.setLineDash(weak ? [4 * px, 3 * px] : []); g.stroke(); g.setLineDash([]); }
    if (F.loupe) { // 손가락에 가린 곳을 크게 보인다
      const p = P[F.loupe], R = 52 * px, bx = $('.screen').getBoundingClientRect(), cb = c.getBoundingClientRect(), x0 = (bx.left - cb.left) / cb.width * W, x1 = (bx.right - cb.left) / cb.width * W, cx = X(p) < (x0 + x1) / 2 ? x1 - R - 8 * px : x0 + R + 8 * px, cy = Math.max(0, (bx.top - cb.top) / cb.height * H) + R + 8 * px, z = 2.2, s = R * 2 / z, sc = v.videoWidth / W; g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fillStyle = '#0d1a1d'; g.fill(); g.clip(); g.drawImage(v, (X(p) - s / 2) * sc, (Y(p) - s / 2) * sc, s * sc, s * sc, cx - R, cy - R, R * 2, R * 2); g.restore();
      g.lineWidth = 3 * px; g.strokeStyle = '#fff'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke(); g.lineWidth = 1.5 * px; g.strokeStyle = '#ff9a63'; g.beginPath(); g.moveTo(cx - 12 * px, cy); g.lineTo(cx + 12 * px, cy); g.moveTo(cx, cy - 12 * px); g.lineTo(cx, cy + 12 * px); g.stroke();
    }
    return;
  }
  let f = null; for (const x of F.frames) if (Math.abs(x.t - v.currentTime) < 0.05 && (!f || Math.abs(x.t - v.currentTime) < Math.abs(f.t - v.currentTime))) f = x;
  c.dataset.drawn = f?.p ? '1' : ''; if (!f?.p) return;
  const left = (i) => i % 2 === 1; for (const [a, b] of BONES) { const p = f.p[a], q = f.p[b]; if (Math.min(p[2], q[2]) >= 0.3) line(p, q, left(a) !== left(b) ? '#f3f8f7' : left(a) ? '#5fe0d8' : '#ff9a63'); }
  g.fillStyle = '#fff'; for (const i of Object.values(J).flat()) if (f.p[i][2] >= 0.3) { g.beginPath(); g.arc(X(f.p[i]), Y(f.p[i]), w * 0.95, 0, 7); g.fill(); }
}
