// J-Fitness 화면 움직이기: 주소(#/탭/화면!팝업) → 그리기, 누르기 → 저장
import { h, icon, TABS, PARSE, setAt, at, btn, note, card } from './ui.js';
import { addDays, weekStart, kstDay, dow } from './rules/dates.js';
import { symptomFlags } from './rules/today.js';
import { moveItem } from './rules/week.js';
import * as model from './model.js';
import { slotAt, usual } from './meals.js';
import { homeView } from './views/home.js';
import { healthView, morningSheet, draftPatch, flowView, mealsView, mealSheet, monthView } from './views/health.js';
import { workoutView, preSheet, postSheet, stopSheet, weekView } from './views/workout.js';
import { historyView, oneView, trendView } from './views/history.js';
import { goalsView, checkView, coachText } from './views/goals.js';
import { meView, cardView, setupView, connectView, readCard, cardOk, bowlsOf, stepOk } from './views/me.js';
import { dashView, dashOne, dashEdit, wants } from './views/dash.js';
import { chosen, card as cardOf } from './rules/dash.js';
import { sampleStore, TIMES } from './sample.js';
import { remoteStore, session, login, sb } from './remote.js';

const root = document.getElementById('app'), $ = (s) => document.querySelector(s);
let store = null, S = null, ui = {}, screen = '', gate = { msg: '확인하는 중' };

const VIEWS = {
  home: ['오늘', homeView], health: ['건강', healthView], 'health/flow': ['몸 흐름', flowView, 'health'], 'health/meals': ['오늘의 식사', mealsView, 'health'], 'health/dash': ['대시보드', dashView, 'health'], 'health/dash/*': ['대시보드', dashOne, 'health/dash'], 'health/dash-edit': ['카드 고르기', dashEdit, 'health/dash'], 'health/month': ['이번 달 재기', monthView, 'health'],
  workout: ['운동', workoutView], 'workout/week': ['주간 계획', weekView, 'workout'], history: ['기록', historyView], 'history/trend': ['쌓인 변화', trendView, 'history'], 'history/*': ['운동 하나', oneView, 'history'],
  goals: ['목표', goalsView], 'goals/check': ['이번 주 점검', checkView, 'goals'], me: ['나', meView, 'home'], 'me/setup': ['목표와 생활', setupView, 'me'], 'me/card': ['건강 카드', cardView, 'me'], 'me/connect': ['연결과 내 자료', connectView, 'me'],
};
const SHEETS = { morning: ['아침 체크', morningSheet], pre: ['운동 전 5초', preSheet], post: ['어땠어요?', postSheet], meal: ['먹은 것 남기기', mealSheet], stop: ['멈춤', stopSheet] };
const copy = (x) => (x === undefined ? undefined : structuredClone(x));
const now = () => store.now(), today = () => kstDay(now());
function route() { const [p, sheet] = (location.hash.replace(/^#\/?/, '') || 'home').split('!'); const id = p.startsWith('history/') && p !== 'history/trend' ? decodeURIComponent(p.slice(8)) : null; const did = p.startsWith('health/dash/') ? p.slice(12) : null; const key = id ? 'history/*' : did ? 'health/dash/*' : VIEWS[p] ? p : 'home'; return { path: id || did ? p : key, key, id: id ?? did, sheet: SHEETS[sheet] ? sheet : null }; }
const go = (p) => { if (location.hash === `#/${p}`) draw(); else location.hash = `#/${p}`; };
const openSheet = (n) => go(`${route().path}!${n}`);
const closeSheet = (to) => go(to ?? route().path);

/** 화면마다 적는 중인 초안을 새로 만든다 */
function freshDraft(key, sheet, id) {
  const day = today(), r = S.days[day] ?? {};
  if (sheet === 'morning') return { morning: copy(r.morning) ?? {}, gi: r.gi, injury: r.injury, tags: copy(r.tags), symptoms: copy(r.symptoms) ?? {}, weight: r.weight ?? null, sleep: copy(r.sleep) ?? {} };
  if (sheet === 'pre') return { pre: copy(r.pre) ?? {}, symptoms: copy(r.symptoms) ?? {} };
  if (sheet === 'post') { ui.postDay ??= day; const p = S.days[ui.postDay] ?? {}; return { ...copy(p.post), halves: copy(p.post?.halves) ?? [], symptoms: ui.postDay === day ? copy(p.symptoms) ?? {} : {} }; }
  if (sheet === 'meal') return { slot: slotAt(new Date(now() + 9 * 3600000).getUTCHours()) };
  if (key === 'home') return { symptoms: copy(r.symptoms) ?? {} };
  if (key === 'health/month') { const m = S.months[`${day.slice(0, 7)}-01`]; return copy(m) ?? {}; }
  if (key === 'health/meals') return { avoid: S.settings.avoid?.length ? [...S.settings.avoid] : ['none'] };
  if (key === 'health/dash-edit') return copy(chosen(S.settings.dash));
  if (key === 'goals/check') { const c = S.weeks[weekStart(day)]?.check; return { reason: c?.reason ?? undefined, move: c?.move ?? true, coach: S.weeks[weekStart(day)]?.coach }; }
  const cardDraft = S.card ? { ...copy(S.card), injuries: S.card.injuries.length ? [...S.card.injuries] : ['none'] } : {};
  if (key === 'me/card') return { card: cardDraft };
  if (key === 'me/setup') return { s: copy(S.settings), d: Object.fromEntries((S.settings.races ?? []).map((x) => [x.kind, x.date])), card: cardDraft, bowl: copy(S.settings.bowl) ?? {}, step: S.settings.setupAt ? null : 0 };
  return {};
}

// ── 그리기
let lastScroll = {};
function draw() {
  if (!S) return drawGate();
  let R = route();
  if (!model.setupDone(S) && !['me/setup', 'me/connect', 'me'].includes(R.key)) R = { path: 'me/setup', key: 'me/setup', id: null, sheet: null };
  const name = `${R.path}!${R.sheet ?? ''}`, fresh = name !== screen;
  if (fresh) { ui.draft = freshDraft(R.key, R.sheet, R.id); ui.changing = ui.cutting = ui.wiping = false; ui.moreHist = false; ui.mode = 'last'; ui.dday = undefined; }
  ui.now = now(); ui.kcal = S.settings.kcal ?? 'show'; ui.coach = S.settings.coach ?? 'words';
  const H = model.homeModel(S, now()), ctx = { S, H, ui, store, id: R.id }, [title0, view, back] = VIEWS[R.key], title = R.key === 'health/dash/*' ? cardOf(R.id)?.name ?? title0 : title0, tab = R.key.split('/')[0];
  const keep = grab(fresh), done = model.setupDone(S);
  root.innerHTML = String(h`${store.sample ? h`<div class="demo"><b>견본</b><span>지어낸 자료예요</span><label class="sr" for="demo-time">견본 때</label><select id="demo-time" data-act-change="time">${TIMES.map(([t, v]) => h`<option value="${v}" ${v === now() ? h`selected` : ''}>${t}</option>`)}</select></div>` : ''}
  <div class="page" ${R.sheet ? h`inert` : ''}><header class="top">${back && done ? h`<a class="ib" href="#/${back}" aria-label="뒤로">${icon('back')}</a>` : OUT}<h1 tabindex="-1">${done || R.key !== 'me/setup' ? title : '첫 설정'}</h1>${tab !== 'me' && done ? h`<a class="ib me" href="#/me" aria-label="나, 설정">${icon('me')}</a>` : ''}</header><main class="t-${tab}">${view(ctx)}</main></div>
  ${done ? h`<nav class="tabs" ${R.sheet ? h`inert` : ''}>${TABS.map(([k, t]) => h`<a href="#/${k}" class="t-${k}" ${tab === k ? h`aria-current="page"` : ''}>${icon(k)}<span>${t}</span></a>`)}</nav>` : ''}
  ${R.sheet ? h`<div class="shade"></div><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-t"><header class="top"><h1 id="sheet-t" tabindex="-1">${SHEETS[R.sheet][0]}</h1><a class="ib" href="#/${R.path}" aria-label="닫기">${icon('close')}</a></header><div class="sbody t-${R.sheet === 'morning' || R.sheet === 'meal' ? 'health' : 'workout'}">${SHEETS[R.sheet][1](ctx)}</div></div>` : ''}`);
  screen = name; document.title = `${R.sheet ? SHEETS[R.sheet][0] : title} · J-Fitness`;
  restore(keep, fresh, R); root.dataset.drawn = location.hash; if (!R.sheet) load(R);
}
/** 화면이 필요로 하는 Garmin 기록을 달마다 읽는다. 먼저 그린 뒤에 채우고, 다 오면 한 번 더 그린다 */
let queue = 0;
async function load(R) {
  if (!store.raw) return; const mine = S, todo = [];
  for (const [k, ms] of wants(R.key, R.id, ui, today(), S)) for (const m of ms) if (!S.raw[k]?.[m]) todo.push([k, m]);
  const open = todo.filter(([k, m]) => !busy.has(`${k}/${m}`)); if (!open.length) return;
  open.forEach(([k, m]) => busy.add(`${k}/${m}`)); queue++; ui.loading = true; if (route().key === R.key) { const el = $('main'); if (el && !el.querySelector('.note.center')) draw(); }
  const got = [], raw = S.raw, one = async () => { for (let x; (x = open.shift());) { const [k, m] = x; try { got.push([k, m, await store.raw(k, m)]); } catch (e) { console.warn('Garmin 기록을 읽지 못함', k, m); got.push([k, m, []]); mine.rawFail = true; } finally { busy.delete(`${k}/${m}`); } } };
  await Promise.all(Array.from({ length: 6 }, one)); for (const [k, m, l] of got) (raw[k] ??= {})[m] = l;
  queue--; if (S !== mine) return; ui.loading = queue > 0; if (['home', 'health/dash', 'health/dash/*', 'history/*'].includes(route().key) && !route().sheet) draw();
}
const busy = new Set();
/** 다시 그려도 적던 글자·커서·펼침·자리를 지킨다. Garmin 키는 화면 칸에만 두고 변수·저장소에 옮기지 않는다 */
function grab(fresh) {
  const a = document.activeElement, scroller = $('.sbody');
  return { id: a?.id, val: 'value' in (a ?? {}) && a.dataset?.k ? a.value : null, sel: a?.selectionStart ?? null, y: scroller ? scroller.scrollTop : scrollY, open: [...document.querySelectorAll('details')].map((d) => d.open), key: fresh ? null : $('#garmin-key') };
}
function restore(k, fresh, R) {
  if (fresh) { if (R.sheet) $('#sheet-t').focus(); else { scrollTo(0, 0); if (k.id !== undefined && document.activeElement === document.body && lastScroll.on) $('.top h1').focus({ preventScroll: true }); } lastScroll.on = true; return; }
  const ds = [...document.querySelectorAll('details')]; if (ds.length === k.open.length) ds.forEach((d, i) => { d.open = k.open[i]; });
  const nk = $('#garmin-key'); if (nk && k.key) nk.replaceWith(k.key); // 적던 칸을 그대로 옮긴다
  const sc = $('.sbody'); if (sc) sc.scrollTop = k.y; else scrollTo(0, k.y);
  const el = k.id && document.getElementById(k.id);
  if (el) { if (k.val != null) el.value = k.val; el.focus({ preventScroll: true }); if (k.sel != null && el.type === 'text') try { el.setSelectionRange(k.sel, k.sel); } catch { /* 없음 */ } }
}
/** 첫 화면들의 <: 앱 밖 J-Board로. 안쪽 화면의 <는 앞 화면으로 간다. 앱이 게시판 아래 fitness/에 있어 한 칸 위가 J-Board다(개발·운영 서버 모두) */
const OUT = h`<a class="ib" href="../" aria-label="J-Board로 나가기">${icon('back')}</a>`;
function drawGate() {
  root.innerHTML = String(h`<main class="gate">${h`<div class="out">${OUT}</div>`}<div class="mark" aria-hidden="true"><img src="img/icon.svg" alt="" width="72" height="72"></div><h1>J-Fitness</h1><p>오늘 할 운동 하나와 먹을 양을 정해 주는 나만의 코치</p>
  ${gate.msg ? h`<p class="note" role="status">${gate.msg}</p>` : ''}
  ${gate.login ? h`<form id="login"><label for="lid">J-Board 아이디(이메일)</label><input id="lid" type="email" autocomplete="username" required><label for="lpw">비밀번호</label><input id="lpw" type="password" autocomplete="current-password" required><button class="btn" type="submit">로그인</button></form>` : ''}
  ${gate.retry ? btn('다시 시도', 'boot') : ''}${gate.msg === '확인하는 중' ? '' : btn('견본으로 둘러보기', 'demo', { cls: 'ghost' })}</main>`);
}
let toastT; function toast(t, bad) { let e = $('#toast'); if (!e) { e = document.createElement('div'); e.id = 'toast'; e.setAttribute('role', 'status'); document.body.append(e); } e.textContent = t; e.className = bad ? 'on bad' : 'on'; clearTimeout(toastT); toastT = setTimeout(() => { e.className = ''; }, bad ? 5000 : 2400); }

// ── 저장: 화면 값을 먼저 바꾸고, 실패하면 되돌린다
let saving = false, typing = false;
/** 할 일이 다 끝났나: 지금 주소의 화면을 그렸고, 저장·연결·적은 값 반영이 남아 있지 않다 (시험이 이것을 기다린다) */
window.jfSettled = () => root.dataset.drawn === location.hash && !saving && !typing && !ui.busy && !ui.loading;
async function save(change, puts, msg) {
  if (saving) return false; saving = true;
  const { nights, acts, garmin, raw, ...mine } = S, before = structuredClone(mine);
  try { change(); await Promise.all(puts().map((p) => p())); if (msg) toast(msg); return true; } catch (e) { console.error(e); Object.assign(S, before); toast(e.message || '저장하지 못했어요.', true); draw(); return false; } finally { saving = false; }
}
const setDay = (day, patch) => { const d = { ...S.days[day], ...patch }; for (const k of Object.keys(d)) if (d[k] === undefined || d[k] === null) delete d[k]; S.days[day] = d; const M = model.dayModel(S, day); d.level = M.live.level; };
const putDay = (day) => () => store.putDay(day), putSet = () => store.putSettings();
const lock = (d) => ({ level: d.level, label: d.label, kind: d.kind, name: d.name, min: d.min, hard: d.hard, why: d.why, softened: d.softened });
const tidy = (s) => (s?.list?.length ? { list: s.list, ...(s.list.some((x) => x === 'leg' || x === 'arm') ? { pain: s.pain ?? 'move' } : {}), at: now() } : null);
const danger = (s) => symptomFlags(s).danger;
const stopNow = (day) => { S.settings.stop = { day, at: now(), cleared: false }; };

const PRED = { long: ['뒤 절반이 앞 절반보다 5% 넘게 느려지지 않는다', 60], fast: ['힘든 정도 7 안에서 끝낸다', 75], easy: ['힘든 정도 4 안에서 끝낸다', 65] };
const ACT = {
  go: (v) => go(v), sheet: (v) => openSheet(v), close: () => closeSheet(), meal: () => openSheet('meal'), pre: () => openSheet('pre'), post: (v) => { ui.postDay = v; openSheet('post'); },
  boot, demo: () => { store = sampleStore(); start(); }, leave: () => { store = S = null; screen = ''; location.hash = ''; boot(); },
  pick: (v, el) => {
    const k = el.dataset.k, val = el.dataset.t === 'number' ? Number(v) : el.dataset.t === 'boolean' ? v === 'true' : v, t = ['period', 'week', 'sport', 'tsport', 'mode', 'kcal', 'coach', 'dspan', 'dgroup'].includes(k) && !(k === 'coach' && route().key === 'goals/check') ? ui : ui.draft;
    if (el.dataset.multi) { let a = [...(at(t, k) ?? [])]; const n = el.dataset.none; a = a.includes(val) ? a.filter((x) => x !== val) : val === n ? [n] : [...a.filter((x) => x !== n), val]; setAt(t, k, a); } else setAt(t, k, val);
    if (k === 'kcal' || k === 'coach') { save(() => { S.settings[k] = val; }, () => [putSet]).then(draw); return; }
    draw();
  },
  // 홈·아침
  skipMorning: async () => { const d = today(); await save(() => setDay(d, { skipMorning: true }), () => [putDay(d)]); draw(); },
  restSeen: async () => { const d = today(); await save(() => setDay(d, { restSeen: true }), () => [putDay(d)]); draw(); },
  strength: async () => { const d = today(); await save(() => setDay(d, { strength: true }), () => [putDay(d)], '근력을 기록했어요'); draw(); },
  saveSymptoms: async () => {
    const d = today(), s = tidy(ui.draft.symptoms), D = danger(s);
    if (await save(() => { if (D) stopNow(d); setDay(d, { symptoms: s }); }, () => [putDay(d), ...(D ? [putSet] : [])], D ? '' : '오늘 운동을 다시 정했어요')) { screen = ''; if (D) openSheet('stop'); else draw(); }
  },
  saveMorning: async () => {
    const d = today(), x = ui.draft, p = draftPatch(x), s = tidy(x.symptoms), D = danger(s);
    if (x.weight != null && !(x.weight >= 30 && x.weight <= 250)) return toast('체중을 다시 봐 주세요.', true);
    if (p.sleep && !(p.sleep.min > 0 && p.sleep.min < 1000)) return toast('잠든 시각과 깬 시각을 다시 봐 주세요.', true);
    if (await save(() => { if (D) stopNow(d); setDay(d, { ...p, morning: { ...x.morning, at: now() }, weight: x.weight, symptoms: s, tags: x.tags?.length ? x.tags : null }); }, () => [putDay(d), ...(D ? [putSet] : [])], D ? '' : '저장했어요')) closeSheet(D ? 'home!stop' : undefined);
  },
  // 운동 전·뒤
  start: async () => {
    const d = today(), x = ui.draft; let adv = null;
    const ok = await save(() => { setDay(d, { pre: { ...x.pre, at: now() }, symptoms: tidy(x.symptoms) }); const M = model.dayModel(S, d), p = PRED[M.dec.kind]; setDay(d, { locked: lock(M.dec), startedAt: now() }); if (M.dec.level === 0 && !M.dec.softened && p) adv = { kind: M.dec.kind, km: M.item.km ?? null, predict: p[0], chance: p[1], at: now(), rule: 1 }; }, () => [putDay(d), ...(adv ? [() => store.putAdvice(d, adv)] : [])], '잘 다녀오세요. 끝나면 10초만 기록해요');
    if (ok) closeSheet('home');
  },
  preRest: async () => { const d = today(), x = ui.draft; if (await save(() => setDay(d, { pre: { ...x.pre, at: now() }, symptoms: tidy(x.symptoms), restSeen: true }), () => [putDay(d)], '오늘은 쉬어요')) closeSheet('home'); },
  preStop: async () => { const d = today(), s = tidy(ui.draft.symptoms); if (await save(() => { if (danger(s)) stopNow(d); setDay(d, { symptoms: s }); }, () => [putDay(d), putSet])) closeSheet('home!stop'); },
  mark: async (v) => { const d = today(); if (await save(() => { setDay(d, { done: v, locked: S.days[d]?.locked ?? lock(model.dayModel(S, d).dec) }); }, () => [putDay(d)])) { ui.postDay = d; openSheet('post'); } },
  savePost: async () => {
    const day = ui.postDay, x = ui.draft, isToday = day === today(), s = isToday ? tidy(x.symptoms) : null, D = danger(s);
    if (x.km != null && !(x.km > 0 && x.km <= 300)) return toast('거리를 다시 봐 주세요.', true);
    if (x.min != null && !(x.min > 0 && x.min <= 1440)) return toast('시간을 다시 봐 주세요.', true);
    const post = { rpe: x.rpe, body: x.body, pain: x.pain, at: now() }, hurt = x.pain && x.pain !== 'none';
    if (hurt) { if (x.parts?.length) post.parts = x.parts; if (x.painKind) post.painKind = x.painKind; }
    for (const k of ['fuel', 'gi', 'km', 'min']) if (x[k] != null) post[k] = x[k];
    if (x.halves?.[0] > 0 && x.halves?.[1] > 0) post.halves = [x.halves[0], x.halves[1]];
    const ok = await save(() => { if (D) stopNow(day); setDay(day, { post: x.rpe ? post : null, ...(isToday ? { symptoms: s } : {}), locked: S.days[day]?.locked ?? lock(model.dayModel(S, day).dec) }); }, () => [putDay(day), ...(D ? [putSet] : [])], D ? '' : '기록했어요');
    if (!ok) return; if (D) return closeSheet('home!stop');
    const a = model.sessions(S).find((y) => y.day === day && y.planned && (y.km || y.min)); closeSheet(a ? `history/${a.id}` : 'home');
  },
  clearStop: async () => { const d = S.settings.stop?.day; if (await save(() => { S.settings.stop = { ...S.settings.stop, cleared: true, clearedAt: now() }; if (S.days[d]?.symptoms) setDay(d, { symptoms: null }); }, () => [putSet, ...(d && S.days[d] ? [putDay(d)] : [])], '운동 제안을 다시 켰어요')) closeSheet('home'); },
  swap: async (v) => {
    const d = today(), x = model.swaps(S, d).find((y) => y.id === v); if (!x) return;
    const mon = weekStart(d), nextMon = weekStart(addDays(d, 1));
    if (v === 'tomorrow' && mon === nextMon) await save(() => { S.weeks[mon] = moveItem(S.weeks[mon], d, addDays(d, 1)); setDay(d, { swap: null }); }, () => [() => store.putWeek(mon), putDay(d)], '내일 운동과 바꿨어요');
    else await save(() => setDay(d, { swap: x.swap ?? { kind: 'rest', min: 0, name: '쉼' } }), () => [putDay(d)], '오늘 운동을 바꿨어요');
    draw();
  },
  unswap: async () => { const d = today(); await save(() => setDay(d, { swap: null, restSeen: null }), () => [putDay(d)]); draw(); },
  // 주간
  confirmWeek: async (v) => { if (await save(() => { S.weeks[v] = { ...(S.weeks[v] ?? model.draftWeek(S, v)), confirmed: true }; }, () => [() => store.putWeek(v)], '확정했어요')) draw(); },
  moveMust: async (v) => { const mon = weekStart(v); await save(() => { const p = S.weeks[mon] ?? model.draftWeek(S, mon); S.weeks[mon] = moveItem(p, p.must, v); }, () => [() => store.putWeek(mon)], '요일을 바꿨어요'); draw(); },
  saveCheck: async () => {
    const mon = weekStart(today()), nx = addDays(mon, 7), x = ui.draft, B = model.betterLongDay(S, mon), move = B?.to != null && x.move !== false;
    if (await save(() => { S.weeks[mon] = { ...S.weeks[mon], check: { reason: x.reason ?? null, move: x.move, at: now() }, ...(move ? { nextLongDay: B.to } : {}), ...(x.coach ? { coach: x.coach.slice(0, 4000) } : {}) }; S.weeks[nx] = model.draftWeek(S, nx); }, () => [() => store.putWeek(mon), () => store.putWeek(nx)])) { ui.week = 'next'; go('workout/week'); }
  },
  copyCoach: async () => { try { await navigator.clipboard.writeText(coachText(S, today())); toast('요약을 복사했어요'); } catch { toast('복사하지 못했어요. 브라우저에서 복사를 허용해 주세요.', true); } },
  goalFirst: async (v) => { await save(() => { S.settings.goals = [v, ...S.settings.goals.filter((x) => x !== v)]; }, () => [putSet], '다음 주 계획부터 바뀌어요'); draw(); },
  // 먹기
  menuNext: async (v) => { const d = today(), m = { ...S.days[d]?.menu }; m[v] = (m[v] ?? 0) + 1; await save(() => setDay(d, { menu: m }), () => [putDay(d)]); draw(); },
  menuAte: async (v) => { const M = model.dayModel(S, today()), x = model.coachModel(S, M).menu?.slots[v]; if (!x) return; const m = { day: today(), slot: v, source: 'usual', data: { name: x.name, kcal: x.kcal, carb: x.c, protein: x.p, fat: x.f } }; let added; if (await save(() => {}, () => [async () => { added = await store.addMeal(m); }], '먹은 것으로 남겼어요')) { S.meals.push(added); draw(); } },
  saveAvoid: async () => { const a = ui.draft.avoid ?? []; if (await save(() => { S.settings.avoid = a.filter((x) => x !== 'none'); }, () => [putSet], '메뉴를 다시 골랐어요')) draw(); },
  addMeal: (v) => { const m = usual(S.meals)[Number(v)]; const { mine, ...data } = m; return addMeal('usual', data); },
  addAmount: (v) => addMeal('amount', { name: { less: '평소보다 덜', same: '평소만큼', more: '평소보다 더' }[v], amount: v }),
  addManual: () => { const x = ui.draft; if (!x.name) return toast('음식 이름을 적어 주세요.', true); if (x.kcal != null && !(x.kcal >= 0 && x.kcal <= 5000)) return toast('칼로리를 다시 봐 주세요.', true); return addMeal('manual', { name: x.name.slice(0, 60), ...Object.fromEntries(['kcal', 'carb', 'protein'].filter((k) => x[k] != null).map((k) => [k, x[k]])) }); },
  moreMeals: () => { ui.draft.more = true; draw(); },
  delMeal: async (v) => { await save(() => { S.meals = S.meals.filter((m) => String(m.id) !== v); }, () => [() => store.delMeal(v)], '지웠어요'); draw(); },
  saveMonth: async () => { const k = `${today().slice(0, 7)}-01`, x = ui.draft; if (x.waist != null && !(x.waist >= 40 && x.waist <= 200)) return toast('허리둘레를 다시 봐 주세요.', true); if (await save(() => { S.months[k] = JSON.parse(JSON.stringify(x)); }, () => [() => store.putMonth(k)], '저장했어요')) go('health'); },
  month: (v) => { const [y, m] = ui.month.split('-').map(Number), t = new Date(Date.UTC(y, m - 1 + Number(v), 1)).toISOString().slice(0, 7); ui.month = t; draw(); }, moreHist: () => { ui.moreHist = true; draw(); },
  // 대시보드
  dday: (v) => { const d = addDays(ui.dday ?? today(), Number(v)); if (d <= today()) { ui.dday = d; draw(); } },
  dashOff: (v) => { const d = ui.draft; d.on = d.on.filter((x) => x !== v); d.off.push(v); draw(); }, dashOn: (v) => { const d = ui.draft; d.off = d.off.filter((x) => x !== v); d.on.push(v); draw(); },
  dashTop: (v) => { ui.draft.on = [v, ...ui.draft.on.filter((x) => x !== v)]; draw(); }, dashUp: (v) => shift(v, -1), dashDown: (v) => shift(v, 1), dashReset: () => { ui.draft = chosen(null); draw(); },
  dashSave: async () => { const { on, off } = ui.draft; if (await save(() => { S.settings.dash = { on, off }; }, () => [putSet], '저장했어요')) go('health/dash'); },
  // 설정
  step: (v) => { ui.draft.step = Number(v); draw(); scrollTo(0, 0); $('.top h1').focus({ preventScroll: true }); },
  saveCard: async () => { if (await save(() => { S.card = readCard(ui.draft.card); }, () => [() => store.putCard()], '저장했어요')) go('me'); },
  saveSetup: async () => {
    const x = ui.draft, first = !S.settings.setupAt; if (![0, 1, 2].every((i) => stepOk(x, i))) return toast('꼭 적을 칸이 남았어요.', true);
    const names = Object.fromEntries((S.settings.races ?? []).map((r) => [r.kind + r.date, r.name])), races = Object.entries(x.d).filter(([, d]) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '')).map(([kind, date]) => ({ kind, date, ...(names[kind + date] ? { name: names[kind + date] } : {}) }));
    const mon = weekStart(today());
    if (await save(() => { S.card = readCard(x.card); Object.assign(S.settings, x.s, { races, bowl: x.bowl, restBowls: bowlsOf(x), setupAt: S.settings.setupAt ?? now() }); if (first) ensureWeek(); else replan(mon); }, () => [putSet, () => store.putCard(), () => store.putWeek(mon)], first ? '' : '저장했어요')) go(first ? (S.canGarmin && !S.garmin?.connected ? 'me/connect' : 'home') : 'me');
  },
  // Garmin
  garminConnect: async () => {
    const el = $('#garmin-key'), exp = ui.draft.exp; if (!el.value.trim()) return toast('키를 붙여 넣어 주세요.', true); if (!exp) return toast('키 기한을 골라 주세요.', true);
    const body = { key: el.value, expiresOn: addDays(kstDay(now()), Number(exp)) }; el.value = ''; // 보내자마자 화면에서 지운다
    await garmin('connect', body, (r) => (r?.later ? '키를 저장했어요. 값은 조금 뒤 다시 가져와 주세요' : '연결했어요')); ui.changing = false; draw();
  },
  garminLater: () => { if (S.settings.garminLater) return go('home'); return save(() => { S.settings.garminLater = true; }, () => [putSet], '나중에 넣어도 돼요').then((ok) => ok && go('home')); },
  garminSync: async () => { await garmin('sync', {}, (r) => (r?.more ? '새로 가져왔어요. 지난 기록은 서버가 이어서 받아요' : '새로 가져왔어요')); draw(); }, garminChange: () => { ui.changing = true; draw(); }, garminCancel: () => { ui.changing = false; draw(); },
  cutAsk: () => { ui.cutting = true; draw(); }, cutCancel: () => { ui.cutting = false; draw(); }, garminCut: async (v) => { await garmin('disconnect', { wipe: v === 'all' }, () => '연결을 끊고 키를 지웠어요'); ui.cutting = false; draw(); },
  wipeAsk: () => { ui.wiping = true; draw(); }, wipeCancel: () => { ui.wiping = false; draw(); },
  wipeAll: async () => { try { await store.deleteAll(); S = await store.load(); screen = ''; toast('모두 지웠어요'); go('me/setup'); } catch (e) { toast(e.message, true); } },
};
const shift = (v, n) => { const a = ui.draft.on, i = a.indexOf(v), j = i + n; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; draw(); };
async function addMeal(source, data) {
  const m = { day: today(), slot: ui.draft.slot, source, data }; let added;
  if (await save(() => {}, () => [async () => { added = await store.addMeal(m); }], '저장했어요')) { S.meals.push(added); closeSheet(); }
}
async function garmin(action, body, msg) { ui.busy = true; draw(); try { toast(msg(await store.garmin(action, body))); } catch (e) { toast(e.message, true); } finally { ui.busy = false; body.key = undefined; } }

/** 이번 주 계획이 없으면 만든다. 주 중간에 처음 시작하면 지난 요일은 비운다 */
function ensureWeek() {
  const day = today(), mon = weekStart(day); if (S.weeks[mon]) return false;
  const p = model.draftWeek(S, mon);
  if (!Object.keys(S.weeks).length) { p.items = p.items.map((x) => (x.day < day ? { day: x.day, kind: 'rest', min: 0, name: '쉼', strength: 0 } : x)); if (p.must < day) p.must = null; }
  S.weeks[mon] = p; return true;
}
/** 설정이 바뀌면 아직 안 한 날만 새 계획으로 */
function replan(mon) {
  const day = today(), old = S.weeks[mon]; if (!old) return void ensureWeek();
  const fresh = model.draftWeek(S, mon), fixed = (x) => x.day < day || model.doneOf(S, x.day) >= 0.5 || (x.day === day && S.days[day]?.startedAt), big = ['long', 'longswim', 'brick'], had = old.items.some((x) => fixed(x) && big.includes(x.kind));
  const items = old.items.map((x, i) => (fixed(x) ? x : had && big.includes(fresh.items[i].kind) ? { ...fresh.items[i], kind: 'easy', min: 45, name: '쉬운 조깅', km: undefined } : fresh.items[i]));
  S.weeks[mon] = { ...fresh, items, must: items.find((x) => x.kind === 'race' || big.includes(x.kind))?.day ?? null, check: old.check };
}

// ── 누르기·적기
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) { e.preventDefault(); ACT[b.dataset.act]?.(b.dataset.v, b); } });
// 그래프를 누르거나 문지르면 그 날의 값을 위에 적는다
for (const t of ['pointerdown', 'pointermove']) document.addEventListener(t, (e) => { const el = (e.pointerType === 'mouse' || t === 'pointerdown' ? e.target : document.elementFromPoint(e.clientX, e.clientY))?.closest?.('[data-tip]'); if (!el) return; const p = el.closest('.plot'); p.querySelector('.read').textContent = el.dataset.tip; p.querySelector('.hit.on')?.classList.remove('on'); el.classList.add('on'); });
let typeT, down = false;
addEventListener('pointerdown', () => { down = true; }, true); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { setTimeout(() => { down = false; }, 60); }, true);
const later = () => { typing = true; clearTimeout(typeT); typeT = setTimeout(() => { if (down) return later(); typing = false; draw(); }, 450); };
document.addEventListener('input', (e) => {
  const el = e.target, k = el.dataset?.k; if (!k || !ui.draft) return;
  const v = PARSE[el.dataset.kind](el.value); if (v === undefined) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  setAt(ui.draft, k, v ?? null); if (el.dataset.kind !== 'text') later(); // 글자 칸은 한글을 적는 중에 다시 그리지 않는다
});
document.addEventListener('change', (e) => { if (e.target.dataset?.actChange === 'time') { store.setNow(Number(e.target.value)); ensureWeek(); screen = ''; draw(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && route().sheet) closeSheet(); });
document.addEventListener('submit', async (e) => { if (e.target.id !== 'login') return; e.preventDefault(); const id = $('#lid').value.trim(), pw = $('#lpw').value; gate = { msg: '로그인하는 중' }; drawGate(); try { await login(id, pw); boot(); } catch (x) { gate = { msg: x.message, login: true }; drawGate(); } });
addEventListener('hashchange', draw);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S && !store.sample && !route().sheet) { if (ensureWeek()) store.putWeek(weekStart(today())).catch(() => {}); draw(); } });

async function start() {
  gate = { msg: '불러오는 중' }; S = null; drawGate();
  try {
    S = await store.load(); ui = {}; screen = '';
    if (model.setupDone(S) && ensureWeek()) await store.putWeek(weekStart(today()));
    draw();
    if (!store.sample && S.garmin?.connected && now() - (S.garmin.lastOkAt ?? 0) > 30 * 60000) store.garmin('sync').then(() => { if (!route().sheet) draw(); }).catch(() => {}); // 저장된 값을 먼저 보이고 뒤에서 새로 받는다
  } catch (e) { console.error(e); S = null; gate = { msg: e.kind === 'no_tables' ? '아직 기록을 저장할 곳이 준비되지 않았어요. 준비되면 이 화면에서 바로 시작할 수 있어요.' : e.message, retry: true }; drawGate(); }
}
async function boot() {
  if (window.JF_DEMO || new URLSearchParams(location.search).has('demo')) { store = sampleStore(); return start(); }
  gate = { msg: '확인하는 중' }; drawGate();
  const s = sb() ? await session().catch(() => null) : null;
  if (!s) { gate = sb() ? { msg: '', login: true } : { msg: '로그인 부품을 불러오지 못했어요.', retry: true }; return drawGate(); }
  store = remoteStore(s.user.id); return start();
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
