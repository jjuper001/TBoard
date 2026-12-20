// 캘린더 게시판 화면 (R0032, 기획: TServiceDesigner 캘린더게시판기획서 v1.2 2장)
// 주소: #/board/<게시판>?v=month|week|list&m=2026-12&d=2026-12-17 (v 없으면 월 보기, 첫 화면 확정 ⑥)
//   월 보기 = 달력 + 고른 날 목록 (PC 오른쪽, 휴대폰 아래 = 네이버 "듀얼 뷰"), 주 보기 = 요일별 줄 목록, 목록 = 오늘부터 날짜별
// 일정 하나 = 글 하나 → 누르면 #/post/<글>?on=<회차 날짜>
import { addDays, kstToday, describeRule, WEEKDAY_NAMES, weekdayOf, parseDate, remindLabel, dotDate } from './rrule.js';
import { holidayName } from './holidays.js';
import { LINE_ICONS } from './sidebar.js';
import { attachSwipe, playEnter } from './calendar-swipe.js';
import {
  expandEvents, eventsOnDay, monthGrid, monthOf, shiftMonth, monthKey, parseMonthKey, weekDays, groupByDate, spanDays,
} from './calendar-model.js';
import { assignColors, CAL_COLORS_DARK, loadHidden, showAll, saveHidden, toggleHidden, writableTargets, defaultTarget } from './calendar-multi.js';

let keepDrawer = false; // 캘린더를 켜고 끈 뒤 다시 그릴 때 ☰ 창을 이어서 연다
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const MAX_CHIPS = 3;
const LIST_DAYS = 60;
const MONTHS_SIDE = 6; // 월 보기: 보는 달 앞뒤로 6개월씩 13개월을 미리 그려 둔다 (2026-12-18 사용자 요청)

export function dayLabel(date, today = kstToday()) {
  const d = parseDate(date);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${WEEKDAY_NAMES[d.getUTCDay()]})${date === today ? ' · 오늘' : ''}`;
}
function dayClass(date) {
  const wd = weekdayOf(date);
  return holidayName(date) || wd === 0 ? 'sun' : wd === 6 ? 'sat' : '';
}
export function calHref(slug, { v, m, d, from } = {}) {
  const p = new URLSearchParams();
  if (v && v !== 'month') p.set('v', v);
  if (m) p.set('m', m);
  if (d) p.set('d', d);
  if (from) p.set('from', from);
  const qs = p.toString();
  return `#/board/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`;
}
const occHref = (o) => `#/post/${o.ev.postId}?on=${o.date}`;
// 종합 게시판 달력(2026-12-17)이면 MULTI가 있다: 일정마다 하위 게시판 색, 쓰기는 어느 캘린더에 넣을지 고르는 글쓰기 화면으로
let MULTI = null;
const writeHref = (slug, date) => (MULTI
  ? `#/write?board=${encodeURIComponent(MULTI.target)}&agg=${encodeURIComponent(slug)}${date ? `&date=${date}` : ''}`
  : `#/write?board=${encodeURIComponent(slug)}${date ? `&date=${date}` : ''}`);
const colorOf = (o) => MULTI?.colors[o.ev.post?.board] ?? null;
const colorStyle = (o) => { const c = colorOf(o); return c ? ` style="--c-l:${c};--c-d:${MULTI.dark[o.ev.post.board]}"` : ''; };

function timeText(o, date) {
  if (o.ev.allDay) return '하루 종일';
  if (spanDays(o.ev) > 0) {
    if (date === o.date) return `${o.ev.startTime} 시작`;
    if (date === o.endDate) return `~${o.ev.endTime}`;
    return '종일';
  }
  return `${o.ev.startTime}<br><span class="cal-end">${o.ev.endTime}</span>`;
}
// 그날 목록의 한 줄
function itemHtml(o, date) {
  const meta = [];
  if (o.ev.rule) meta.push(`↻ ${esc(describeRule(o.ev.rule, o.ev.startDate).replace(/, 계속 반복$/, ''))}`);
  if (spanDays(o.ev) > 0) meta.push(`${dotDate(o.date)}~${dotDate(o.endDate)}`);
  if (o.ev.location) meta.push(`📍 ${esc(o.ev.location)}`);
  if (o.ev.reminders.length) meta.push(`🔔 ${esc(remindLabel(o.ev.reminders[0], o.ev.allDay))}${o.ev.reminders.length > 1 ? ` 외 ${o.ev.reminders.length - 1}` : ''}`);
  if (o.ev.post?.author) meta.push(esc(o.ev.post.author));
  // 색만으로 구분하지 않도록 종합 달력에서는 게시판 이름도 글자로 적는다
  if (MULTI) meta.unshift(`<b class="cal-from">${esc(MULTI.names[o.ev.post?.board] ?? '')}</b>`);
  return `<li><a class="cal-item${o.ev.allDay ? ' all-day' : ''}${MULTI ? ' colored' : ''}" href="${occHref(o)}"${colorStyle(o)}>
      <span class="cal-time">${timeText(o, date)}</span>
      <span class="cal-what"><strong>${esc(o.ev.post?.title ?? '(제목 없음)')}</strong>${meta.length ? `<small>${meta.join(' · ')}</small>` : ''}</span>
    </a></li>`;
}
function dayListHtml(expanded, date, { slug, canWrite, today }) {
  const items = eventsOnDay(expanded, date);
  const hol = holidayName(date);
  return `
    <h2 class="cal-day-title"><span class="${dayClass(date)}">${esc(dayLabel(date, today))}</span>${hol ? ` <span class="cal-hol">${esc(hol)}</span>` : ''}<small>일정 ${items.length}개</small></h2>
    ${items.length ? `<ul class="cal-items">${items.map((o) => itemHtml(o, date)).join('')}</ul>` : '<p class="cal-none">일정이 없어요.</p>'}
    ${canWrite ? `<a class="cal-add" href="${writeHref(slug, date)}">+ ${esc(dayLabel(date, '').replace(/ \(.\)$/, ''))}에 일정 추가</a>` : ''}`;
}

function chipHtml(o, date) {
  const multi = spanDays(o.ev) > 0;
  // 칸이 좁아 시각은 title(마우스 올림)과 그날 목록에서 보이고, 칩에는 제목만 (시간 일정은 왼쪽 파란 줄)
  const time = o.ev.allDay ? '하루 종일' : o.ev.startTime;
  const where = MULTI ? `[${MULTI.names[o.ev.post?.board] ?? ''}] ` : '';
  return `<span class="cal-chip${multi || o.ev.allDay ? ' bar' : ''}${multi && date !== o.date ? ' cont' : ''}"${colorStyle(o)} title="${esc(`${where}${time} ${o.ev.post?.title ?? ''}`)}">${esc(o.ev.post?.title ?? '')}</span>`;
}

function monthHtml(expanded, { year, month, selected, today, slug }) {
  const grid = monthGrid(year, month);
  const head = WEEKDAY_NAMES.map((n, i) => `<div class="cal-wd${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}" aria-hidden="true">${n}</div>`).join('');
  const cells = grid.map((date) => {
    const d = parseDate(date);
    const items = eventsOnDay(expanded, date);
    const out = d.getUTCMonth() + 1 !== month;
    const isSel = date === selected && !out;
    const hol = holidayName(date);
    const chips = items.slice(0, MAX_CHIPS).map((o) => chipHtml(o, date)).join('');
    const more = items.length > MAX_CHIPS ? `<span class="cal-more">+${items.length - MAX_CHIPS}</span>` : '';
    const label = `${dayLabel(date, today)}${hol ? ` ${hol}` : ''}, 일정 ${items.length}개`;
    return `<a class="cal-cell${out ? ' out' : ''}${date === today ? ' today' : ''}${isSel ? ' sel' : ''}" href="${calHref(slug, { m: monthKey(year, month), d: date })}" data-date="${date}" aria-label="${esc(label)}"${isSel ? ' aria-current="date"' : ''}>
        <span class="cal-num ${dayClass(date)}">${d.getUTCDate()}</span>${hol ? `<span class="cal-hol">${esc(hol)}</span>` : ''}
        <span class="cal-chips">${chips}${more}</span>
        ${items.length ? `<span class="cal-dots" aria-hidden="true">${items.slice(0, 3).map(() => '<i></i>').join('')}</span>` : ''}
      </a>`;
  }).join('');
  return `<div class="cal-month" data-month="${monthKey(year, month)}" role="group" aria-label="${year}년 ${month}월">${head}${cells}</div>`;
}

const monthsHtml = (expanded, center, selected, today, slug) => {
  const out = [];
  for (let i = -MONTHS_SIDE; i <= MONTHS_SIDE; i += 1) {
    const m = shiftMonth(center.year, center.month, i);
    out.push(monthHtml(expanded, { year: m.year, month: m.month, selected: i === 0 ? selected : null, today, slug }));
  }
  return out.join('');
};
const monthTitle = (m) => `<button type="button" class="cal-year" id="cal-year" aria-haspopup="dialog" title="연도 고르기">${m.year}년</button> ${m.month}월`;
const monthHref = (slug, m, delta) => { const n = shiftMonth(m.year, m.month, delta); return calHref(slug, { m: monthKey(n.year, n.month) }); };

function weekHtml(expanded, { days, today, slug, canWrite }) {
  return `<ol class="cal-week">${days.map((date) => {
    const items = eventsOnDay(expanded, date);
    const hol = holidayName(date);
    return `<li class="cal-week-day${date === today ? ' today' : ''}">
        <div class="cal-week-date"><span class="${dayClass(date)}"><b>${parseDate(date).getUTCDate()}</b> ${WEEKDAY_NAMES[weekdayOf(date)]}</span>${hol ? `<span class="cal-hol">${esc(hol)}</span>` : ''}</div>
        <div class="cal-week-items">${items.length ? `<ul class="cal-items">${items.map((o) => itemHtml(o, date)).join('')}</ul>` : ''}
          ${canWrite ? `<a class="cal-week-add" href="${writeHref(slug, date)}" aria-label="${esc(dayLabel(date, ''))}에 일정 추가">+</a>` : ''}</div>
      </li>`;
  }).join('')}</ol>`;
}

function listHtml(expanded, { from, to, today, slug }) {
  const groups = groupByDate(expanded.filter((o) => o.date >= from && o.date <= to));
  return `
    <div class="cal-list">
      <a class="btn btn-small cal-past" href="${calHref(slug, { v: 'list', from: addDays(from, -LIST_DAYS) })}">↑ 지난 일정 보기</a>
      ${groups.length ? groups.map((g) => `
        <section class="cal-list-day${g.date === today ? ' today' : ''}">
          <h3 class="${dayClass(g.date)}">${esc(dayLabel(g.date, today))}${holidayName(g.date) ? ` <span class="cal-hol">${esc(holidayName(g.date))}</span>` : ''}</h3>
          <ul class="cal-items">${g.items.map((o) => itemHtml(o, g.date)).join('')}</ul>
        </section>`).join('') : `<p class="cal-none">${dotDate(from)}~${dotDate(to)}에 일정이 없어요.</p>`}
      <p class="cal-list-range">${dotDate(from)} ~ ${dotDate(to)}</p>
    </div>`;
}


// 화면 그리기. ctx: { view, api, board, params, isCurrent, canWrite }
// 종합 게시판 달력이면 calendars(하위 캘린더 목록 [{slug,name}])와 writable(이 사람이 쓸 수 있는 게시판 목록)을 같이 준다
export async function renderCalendar({ view, api, board, params, isCurrent, canWrite, toast, calendars = null, writable = [], others = [], preloaded = null }) {
  const slug = board.slug;
  const allSlugs = calendars?.map((b) => b.slug) ?? [slug];
  let hidden = new Set();
  MULTI = null;
  if (calendars?.length) {
    hidden = loadHidden(slug, allSlugs);
    const targets = writableTargets(calendars, writable);
    MULTI = {
      colors: assignColors(calendars), dark: assignColors(calendars, CAL_COLORS_DARK), others: others.map((b) => b.name), names: Object.fromEntries(calendars.map((b) => [b.slug, b.name])),
      target: defaultTarget(slug, targets), canWrite: targets.length > 0,
    };
    canWrite = Boolean(canWrite) && MULTI.canWrite;
  }
  const today = kstToday();
  const v = ['week', 'list'].includes(params.get('v')) ? params.get('v') : 'month';
  const sel = parseDate(params.get('d')) ? params.get('d') : null;
  const mk = parseMonthKey(params.get('m')) ?? (sel ? monthOf(sel) : monthOf(today));
  let selected = sel ?? (monthKey(mk.year, mk.month) === today.slice(0, 7) ? today : `${monthKey(mk.year, mk.month)}-01`);

  let from; let to; let title; let prev; let next;
  if (v === 'month') {
    // 앞뒤 6개월까지 한 번에 받아 그려 둔다 → 옆으로 밀면 바로 넘어간다
    const first = shiftMonth(mk.year, mk.month, -MONTHS_SIDE); const last = shiftMonth(mk.year, mk.month, MONTHS_SIDE);
    from = monthGrid(first.year, first.month)[0]; to = monthGrid(last.year, last.month)[41];
    title = monthTitle(mk);
    prev = monthHref(slug, mk, -1); next = monthHref(slug, mk, 1);
  } else if (v === 'week') {
    const days = weekDays(sel ?? today);
    [from, to] = [days[0], days[6]];
    const a = parseDate(from); const b = parseDate(to);
    title = `${a.getUTCMonth() + 1}월 ${a.getUTCDate()}일 – ${a.getUTCMonth() === b.getUTCMonth() ? '' : `${b.getUTCMonth() + 1}월 `}${b.getUTCDate()}일`;
    prev = calHref(slug, { v, d: addDays(from, -7) });
    next = calHref(slug, { v, d: addDays(from, 7) });
  } else {
    from = parseDate(params.get('from')) ? params.get('from') : today;
    to = addDays(from, LIST_DAYS - 1);
    title = '다가오는 일정';
  }

  view.innerHTML = `<div class="cal" data-view="${v}"><p class="loading">일정을 불러오는 중…</p></div>`;
  let events = preloaded ?? await api.listEvents({ boards: allSlugs, from, to });
  if (!isCurrent()) return slug;
  if (events.length >= 1000) toast?.('일정이 많아 일부만 보여요. 달이나 켠 캘린더를 줄여 보세요.');
  let expanded = expandEvents(events.filter((e) => !hidden.has(e.post?.board)), from, to);

  const tabs = [['month', '월'], ['week', '주'], ['list', '목록']].map(([key, label]) => `<a class="cal-tab${key === v ? ' on' : ''}" href="${calHref(slug, { v: key, d: key === 'week' ? selected : undefined })}"${key === v ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  const bar = v === 'list' ? `<div class="cal-bar"><button type="button" class="cal-menu-btn" id="cal-menu" aria-label="메뉴 열기" aria-expanded="false">☰</button><strong class="cal-range">${title}</strong></div>` : `
      <div class="cal-bar">
        <button type="button" class="cal-menu-btn" id="cal-menu" aria-label="메뉴 열기" aria-expanded="false">☰</button>
        <a class="cal-nav" href="${prev}" aria-label="이전">‹</a>
        <strong class="cal-range">${title}</strong>
        <a class="cal-nav" href="${next}" aria-label="다음">›</a>
        <a class="btn btn-small cal-today" href="${calHref(slug, { v, d: v === 'week' ? today : undefined })}">오늘</a>
      </div>`;
  let body;
  if (v === 'month') {
    body = `<div class="cal-split"><div class="cal-months" id="cal-months">${monthsHtml(expanded, mk, selected, today, slug)}</div>
      <section class="cal-daylist" id="cal-daylist" aria-live="polite">${dayListHtml(expanded, selected, { slug, canWrite, today })}</section></div>`;
  } else if (v === 'week') {
    body = weekHtml(expanded, { days: weekDays(from), today, slug, canWrite });
  } else {
    body = listHtml(expanded, { from, to, today, slug });
  }
  view.querySelector('.cal').innerHTML = `
    <div class="cal-scrim" id="cal-scrim" hidden></div>
    <div class="cal-head" id="cal-drawer">
      <h1 class="cal-title"><span class="cal-title-icon" aria-hidden="true">${LINE_ICONS.calendar}</span> ${esc(board.name)}</h1>
      <div class="cal-pop" id="cal-pop">
        <nav class="cal-tabs" aria-label="보기">${tabs}</nav>
      ${MULTI ? `<div class="cal-drawer-cals"><h2>캘린더</h2>${calendars.map((b) => `<button type="button" class="cal-check${hidden.has(b.slug) ? ' off' : ''}" data-board="${esc(b.slug)}" role="checkbox" aria-checked="${hidden.has(b.slug) ? 'false' : 'true'}" style="--c-l:${MULTI.colors[b.slug]};--c-d:${MULTI.dark[b.slug]}"><i aria-hidden="true">${hidden.has(b.slug) ? '' : '✓'}</i>${esc(b.name)}</button>`).join('')}${hidden.size ? '<button type="button" class="btn btn-small" data-show-all>모두 보기</button>' : ''}${MULTI.others.length ? `<p class="cal-legend-note">${esc(MULTI.others.join(', '))} 글은 글 목록에서</p>` : ''}<p>색은 메뉴 순서대로 정해져요. 알림은 회원 정보 › 알림 설정에서 켜요.</p></div>` : ''}
      </div>
      <div class="cal-head-right">
        <a class="btn btn-small btn-ghost" href="#/board/${encodeURIComponent(slug)}?v=posts" title="날짜 없는 글·검색은 글 목록에서">글 목록</a>
        ${canWrite ? `<a class="btn btn-primary btn-small cal-write" href="${writeHref(slug, v === 'month' ? selected : null)}" id="cal-write">+ 일정 쓰기</a>` : ''}
      </div>
    </div>
    ${bar}
    ${body}
    ${canWrite ? `<a class="cal-fab" href="${writeHref(slug, v === 'month' ? selected : null)}" id="cal-fab" aria-label="일정 쓰기">+</a>` : ''}`;
  // 휴대폰: ☰를 누르면 보기·글 목록·알림이 왼쪽에서 나온다 (PC도 ☰ 아래 창으로 같은 내용)
  const calRoot = view.querySelector('.cal');
  calRoot.classList.toggle('multi', !!MULTI);
  const reopen = keepDrawer; keepDrawer = false; // 종합 달력: PC에도 ☰ (캘린더 고르기 창)
  const setDrawer = (open) => {
    // PC: ☰ 바로 아래에 창으로 띄운다 (휴대폰은 오른쪽 서랍)
    const panel = calRoot.querySelector('#cal-pop');
    const btn = calRoot.querySelector('#cal-menu');
    if (open && panel && btn && !window.matchMedia?.('(max-width: 760px)').matches) {
      const r = btn.getBoundingClientRect();
      panel.style.top = `${Math.round(r.bottom + 6)}px`; panel.style.left = `${Math.max(8, Math.round(r.left))}px`;
    }
    calRoot.classList.toggle('drawer-open', open);
    calRoot.querySelector('#cal-scrim').hidden = !open;
    calRoot.querySelector('#cal-menu')?.setAttribute('aria-expanded', String(open));
  };
  // 범례: 게시판 이름을 눌러 그 일정을 켜고 끈다 (기기에 기억, 다시 받지 않고 그린다)
  // 범례(PC·휴대폰 줄)와 ☰ 서랍의 캘린더 목록이 같은 일을 한다
  const onToggle = (e) => {
    const btn = e.target.closest('[data-board], [data-show-all]');
    if (!btn) return;
    hidden = btn.hasAttribute('data-show-all') ? showAll() : toggleHidden(hidden, btn.dataset.board, allSlugs);
    saveHidden(slug, hidden);
    keepDrawer = true; // 고른 뒤에도 창을 열어 둔다 (여러 개를 이어서 고름)
    renderCalendar({ view, api, board, params: curParams(), isCurrent, canWrite, toast, calendars, writable, others, preloaded: v === 'month' ? undefined : events });
  };
  for (const sel of ['.cal-drawer-cals']) calRoot.querySelector(sel)?.addEventListener('click', onToggle);
  if (reopen && MULTI) setDrawer(true);
  calRoot.querySelector('#cal-menu')?.addEventListener('click', () => setDrawer(!calRoot.classList.contains('drawer-open')));
  calRoot.querySelector('#cal-scrim').addEventListener('click', () => setDrawer(false));
  calRoot.querySelector('#cal-drawer').addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });
  // 월 보기: 13개월이 옆으로 이어져 있고 밀면 달이 넘어간다(스크롤 스냅). 날짜를 누르면 다시 받지 않고 아래(옆) 목록만 바꾼다.
  // 보는 달·날짜는 주소에 바꿔 두어 새로고침해도 그대로 (방문 기록은 남기지 않음)
  let cur = { ...mk };
  const curParams = () => (v === 'month' ? new URLSearchParams({ m: monthKey(cur.year, cur.month), d: selected }) : params);
  if (v === 'month') {
    const root = view.querySelector('.cal');
    const track = root.querySelector('#cal-months');
    let keys = [...track.children].map((el) => el.dataset.month);
    const idxOf = (key) => keys.indexOf(key);
    const curIdx = () => Math.max(0, Math.min(keys.length - 1, Math.round(track.scrollLeft / Math.max(track.clientWidth, 1))));
    const setSelected = (date) => {
      selected = date;
      root.querySelectorAll('.cal-cell.sel').forEach((c) => { c.classList.remove('sel'); c.removeAttribute('aria-current'); });
      const cell = track.querySelector(`.cal-month[data-month="${monthKey(cur.year, cur.month)}"] .cal-cell[data-date="${date}"]:not(.out)`);
      cell?.classList.add('sel');
      cell?.setAttribute('aria-current', 'date');
      root.querySelector('#cal-daylist').innerHTML = dayListHtml(expanded, date, { slug, canWrite, today });
      for (const id of ['#cal-write', '#cal-fab']) { const a = root.querySelector(id); if (a) a.href = writeHref(slug, date); }
      history.replaceState(null, '', calHref(slug, { m: monthKey(cur.year, cur.month), d: date }));
    };
    // 보이는 달이 바뀌면 제목·‹ ›·고른 날(오늘이 있는 달이면 오늘, 아니면 1일)을 맞춘다
    const onMonth = (key, date) => {
      const m = parseMonthKey(key);
      if (!m) return;
      const changed = key !== monthKey(cur.year, cur.month);
      cur = { ...m };
      root.querySelector('.cal-range').innerHTML = monthTitle(cur);
      root.querySelector('.cal-nav[aria-label="이전"]').href = monthHref(slug, cur, -1);
      root.querySelector('.cal-nav[aria-label="다음"]').href = monthHref(slug, cur, 1);
      if (changed || date) setSelected(date ?? (key === today.slice(0, 7) ? today : `${key}-01`));
    };
    // 달 칸으로 옮긴다. 13개월 밖이면 그 달을 가운데로 다시 그린다
    let goal = null; // 단추로 미끄러지는 동안에는 지나가는 달을 따라가지 않는다
    const goMonth = (key, date, smooth = true) => {
      const i = idxOf(key);
      if (i < 0) { location.hash = calHref(slug, { m: key, d: date }); return; }
      const left = i * track.clientWidth;
      goal = i; setTimeout(() => { if (goal === i) goal = null; }, 800);
      if (smooth && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) track.scrollTo({ left, behavior: 'smooth' });
      else track.scrollLeft = left;
      onMonth(key, date);
      setTimeout(recenter, 900);
    };
    track.scrollLeft = idxOf(monthKey(mk.year, mk.month)) * track.clientWidth;
    // 끝에서 한 달 안으로 가까워지면 지금 달을 가운데로 앞뒤 6개월을 다시 받아 같은 자리에서 몰래 바꿔 끼운다 (깜빡임·새로고침 없음)
    let loading = false;
    const recenter = async () => {
      if (loading) return;
      const idx = idxOf(monthKey(cur.year, cur.month));
      if (idx > 1 && idx < keys.length - 2) return;
      loading = true;
      const at = { ...cur };
      try {
        const f = shiftMonth(at.year, at.month, -MONTHS_SIDE); const l = shiftMonth(at.year, at.month, MONTHS_SIDE);
        const rf = monthGrid(f.year, f.month)[0]; const rt = monthGrid(l.year, l.month)[41];
        const ev = await api.listEvents({ boards: allSlugs, from: rf, to: rt });
        if (!isCurrent() || !track.isConnected || monthKey(cur.year, cur.month) !== monthKey(at.year, at.month)) return;
        events = ev;
        expanded = expandEvents(ev.filter((e) => !hidden.has(e.post?.board)), rf, rt);
        track.innerHTML = monthsHtml(expanded, at, selected, today, slug);
        keys = [...track.children].map((el) => el.dataset.month);
        track.style.scrollSnapType = 'none';
        track.scrollLeft = idxOf(monthKey(at.year, at.month)) * track.clientWidth;
        requestAnimationFrame(() => { track.style.scrollSnapType = ''; });
      } catch { /* 못 받으면 지금 그려 둔 달만 보인다 */ } finally { loading = false; }
    };
    let timer = null;
    // 밀고 있는 동안: 다음(이전) 달이 화면의 3/5을 넘게 보이면 바로 그 달로 년월을 바꾼다 (2026-12-20 사용자 요청)
    // 2/5~3/5 사이에서는 지금 달을 그대로 둬서 왔다 갔다 하지 않게
    let frame = 0;
    const liveMonth = () => {
      frame = 0;
      if (goal !== null) return;
      const p = track.scrollLeft / Math.max(track.clientWidth, 1);
      const base = Math.floor(p);
      const frac = p - base;
      const now = idxOf(monthKey(cur.year, cur.month));
      let idx = now;
      if (frac >= 0.6) idx = base + 1;
      else if (frac <= 0.4) idx = base;
      else if (now !== base && now !== base + 1) idx = frac < 0.5 ? base : base + 1;
      idx = Math.max(0, Math.min(keys.length - 1, idx));
      if (idx !== now && keys[idx]) onMonth(keys[idx]);
    };
    track.addEventListener('scroll', () => {
      if (!frame) frame = requestAnimationFrame(liveMonth);
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (goal !== null) { if (curIdx() === goal) goal = null; return; }
        liveMonth(); // 멈춘 뒤에도 같은 3/5 기준 (스냅이 끝나면 한 달에 딱 맞는다)
        recenter(); }, 90);
    }, { passive: true });
    window.addEventListener('resize', () => { track.scrollLeft = idxOf(monthKey(cur.year, cur.month)) * track.clientWidth; }, { passive: true });
    // ‹ › 오늘: 13개월 안이면 미끄러져 가고 밖이면 그 달을 가운데로 다시 그린다
    root.querySelector('.cal-bar').addEventListener('click', (e) => {
      const a = e.target.closest('a.cal-nav, a.cal-today');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const key = a.classList.contains('cal-today') ? today.slice(0, 7) : new URLSearchParams(a.getAttribute('href').split('?')[1] ?? '').get('m');
      if (!key || idxOf(key) < 0) return; // 밖이면 링크대로 다시 그림
      e.preventDefault();
      goMonth(key, a.classList.contains('cal-today') ? today : undefined);
    });
    track.addEventListener('click', (e) => {
      const cell = e.target.closest('.cal-cell');
      if (!cell || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      const date = cell.dataset.date;
      if (cell.classList.contains('out')) { goMonth(date.slice(0, 7), date); return; }
      setSelected(date);
      if (window.matchMedia?.('(max-width: 760px)').matches) root.querySelector('#cal-daylist').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  } else if (v === 'week') {
    attachSwipe(view.querySelector('.cal-week'), (dir) => { location.hash = dir === 'next' ? next : prev; });
    playEnter(view.querySelector('.cal-week'));
  }
  // 월 보기: 연도를 누르면 연도 고르기 창 → 고른 해의 같은 달로
  calRoot.querySelector('.cal-bar')?.addEventListener('click', (e) => {
    if (!e.target.closest('#cal-year')) return;
    openYearPicker(cur.year, (year) => { location.hash = calHref(slug, { m: monthKey(year, cur.month) }); });
  });
  document.title = `${board.name} - J-Board`;
  return slug;
}

// 연도 고르기 창: 한 번에 해를 고른다 (Esc·바깥 누름·닫기로 닫힘)
// 보고 있는 해를 기준으로 과거 10개 · 앞으로 5개 (고른 해에서 다시 누르면 그 해 기준으로 다시 나온다)
const YEARS_BEFORE = 10;
const YEARS_AFTER = 5;
function openYearPicker(current, onPick) {
  const prev = document.activeElement;
  const years = [];
  for (let y = current - YEARS_BEFORE; y <= current + YEARS_AFTER; y += 1) years.push(y);
  const wrap = document.createElement('div');
  wrap.className = 'cal-dialog-back';
  wrap.innerHTML = `<div class="cal-dialog cal-year-dialog" role="dialog" aria-modal="true" aria-label="연도 고르기">
    <h2>연도 고르기</h2>
    <div class="cal-year-grid">${years.map((y) => `<button type="button" class="cal-year-item${y === current ? ' on' : ''}" data-year="${y}"${y === current ? ' aria-current="true"' : ''}>${y}</button>`).join('')}</div>
    <div class="cal-dialog-actions"><button type="button" class="btn btn-small btn-ghost" data-close>닫기</button></div>
  </div>`;
  const close = () => { document.removeEventListener('keydown', onKey, true); wrap.remove(); prev?.focus?.(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) { close(); return; }
    const b = e.target.closest('[data-year]');
    if (!b) return;
    const year = Number(b.dataset.year);
    close();
    if (year !== current) onPick(year);
  });
  document.body.appendChild(wrap);
  const on = wrap.querySelector('.cal-year-item.on');
  on?.focus();
  on?.scrollIntoView({ block: 'center' });
}
