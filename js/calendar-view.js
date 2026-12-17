// 캘린더 게시판 화면 (R0032, 기획: TServiceDesigner 캘린더게시판기획서 v1.2 2장)
// 주소: #/board/<게시판>?v=month|week|list&m=2026-12&d=2026-12-17 (v 없으면 월 보기, 첫 화면 확정 ⑥)
//   월 보기 = 달력 + 고른 날 목록 (PC 오른쪽, 휴대폰 아래 = 네이버 "듀얼 뷰"), 주 보기 = 요일별 줄 목록, 목록 = 오늘부터 날짜별
// 일정 하나 = 글 하나 → 누르면 #/post/<글>?on=<회차 날짜>
import { addDays, kstToday, describeRule, WEEKDAY_NAMES, weekdayOf, parseDate, remindLabel, dotDate } from './rrule.js';
import { holidayName } from './holidays.js';
import {
  expandEvents, eventsOnDay, monthGrid, monthOf, shiftMonth, monthKey, parseMonthKey, weekDays, groupByDate, spanDays,
} from './calendar-model.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const MAX_CHIPS = 3;
const LIST_DAYS = 60;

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
const writeHref = (slug, date) => `#/write?board=${encodeURIComponent(slug)}${date ? `&date=${date}` : ''}`;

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
  return `<li><a class="cal-item${o.ev.allDay ? ' all-day' : ''}" href="${occHref(o)}">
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
  return `<span class="cal-chip${multi || o.ev.allDay ? ' bar' : ''}${multi && date !== o.date ? ' cont' : ''}" title="${esc(`${time} ${o.ev.post?.title ?? ''}`)}">${esc(o.ev.post?.title ?? '')}</span>`;
}

function monthHtml(expanded, { year, month, selected, today, slug }) {
  const grid = monthGrid(year, month);
  const head = WEEKDAY_NAMES.map((n, i) => `<div class="cal-wd${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}" aria-hidden="true">${n}</div>`).join('');
  const cells = grid.map((date) => {
    const d = parseDate(date);
    const items = eventsOnDay(expanded, date);
    const out = d.getUTCMonth() + 1 !== month;
    const hol = holidayName(date);
    const chips = items.slice(0, MAX_CHIPS).map((o) => chipHtml(o, date)).join('');
    const more = items.length > MAX_CHIPS ? `<span class="cal-more">+${items.length - MAX_CHIPS}</span>` : '';
    const label = `${dayLabel(date, today)}${hol ? ` ${hol}` : ''}, 일정 ${items.length}개`;
    return `<a class="cal-cell${out ? ' out' : ''}${date === today ? ' today' : ''}${date === selected ? ' sel' : ''}" href="${calHref(slug, { m: monthKey(year, month), d: date })}" data-date="${date}" aria-label="${esc(label)}"${date === selected ? ' aria-current="date"' : ''}>
        <span class="cal-num ${dayClass(date)}">${d.getUTCDate()}</span>${hol ? `<span class="cal-hol">${esc(hol)}</span>` : ''}
        <span class="cal-chips">${chips}${more}</span>
        ${items.length ? `<span class="cal-dots" aria-hidden="true">${items.slice(0, 3).map(() => '<i></i>').join('')}</span>` : ''}
      </a>`;
  }).join('');
  return `<div class="cal-month" role="group" aria-label="${year}년 ${month}월">${head}${cells}</div>`;
}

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
export async function renderCalendar({ view, api, board, params, isCurrent, canWrite, toast }) {
  const slug = board.slug;
  const today = kstToday();
  const v = ['week', 'list'].includes(params.get('v')) ? params.get('v') : 'month';
  const sel = parseDate(params.get('d')) ? params.get('d') : null;
  const mk = parseMonthKey(params.get('m')) ?? (sel ? monthOf(sel) : monthOf(today));
  let selected = sel ?? (monthKey(mk.year, mk.month) === today.slice(0, 7) ? today : `${monthKey(mk.year, mk.month)}-01`);

  let from; let to; let title; let prev; let next;
  if (v === 'month') {
    const grid = monthGrid(mk.year, mk.month);
    [from, to] = [grid[0], grid[41]];
    title = `${mk.year}년 ${mk.month}월`;
    const p = shiftMonth(mk.year, mk.month, -1); const n = shiftMonth(mk.year, mk.month, 1);
    prev = calHref(slug, { m: monthKey(p.year, p.month) });
    next = calHref(slug, { m: monthKey(n.year, n.month) });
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
  const events = await api.listEvents({ boards: [slug], from, to });
  if (!isCurrent()) return slug;
  const expanded = expandEvents(events, from, to);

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
    body = `<div class="cal-split">${monthHtml(expanded, { year: mk.year, month: mk.month, selected, today, slug })}
      <section class="cal-daylist" id="cal-daylist" aria-live="polite">${dayListHtml(expanded, selected, { slug, canWrite, today })}</section></div>`;
  } else if (v === 'week') {
    body = weekHtml(expanded, { days: weekDays(from), today, slug, canWrite });
  } else {
    body = listHtml(expanded, { from, to, today, slug });
  }
  view.querySelector('.cal').innerHTML = `
    <div class="cal-scrim" id="cal-scrim" hidden></div>
    <div class="cal-head" id="cal-drawer">
      <h1 class="cal-title"><span aria-hidden="true">🗓️</span> ${esc(board.name)}</h1>
      <nav class="cal-tabs" aria-label="보기">${tabs}</nav>
      <div class="cal-head-right">
        <a class="btn btn-small btn-ghost" href="#/board/${encodeURIComponent(slug)}?v=posts" title="날짜 없는 글·검색은 글 목록에서">글 목록</a>
        ${canWrite ? `<a class="btn btn-primary btn-small cal-write" href="${writeHref(slug, v === 'month' ? selected : null)}" id="cal-write">+ 일정 쓰기</a>` : ''}
      </div>
    </div>
    ${bar}
    ${body}
    ${canWrite ? `<a class="cal-fab" href="${writeHref(slug, v === 'month' ? selected : null)}" id="cal-fab" aria-label="일정 쓰기">+</a>` : ''}`;
  // 휴대폰: ☰를 누르면 보기·글 목록·알림이 오른쪽에서 나온다 (PC는 그대로 위쪽에 보임, CSS가 ☰를 숨김)
  const calRoot = view.querySelector('.cal');
  const setDrawer = (open) => {
    calRoot.classList.toggle('drawer-open', open);
    calRoot.querySelector('#cal-scrim').hidden = !open;
    calRoot.querySelector('#cal-menu')?.setAttribute('aria-expanded', String(open));
  };
  calRoot.querySelector('#cal-menu')?.addEventListener('click', () => setDrawer(!calRoot.classList.contains('drawer-open')));
  calRoot.querySelector('#cal-scrim').addEventListener('click', () => setDrawer(false));
  calRoot.querySelector('#cal-drawer').addEventListener('keydown', (e) => { if (e.key === 'Escape') setDrawer(false); });
  // 월 보기: 날짜를 누르면 다시 받지 않고 아래(옆) 목록만 바꾼다. 주소도 바꿔 두어 새로고침해도 그날 (방문 기록은 남기지 않음)
  if (v === 'month') {
    const root = view.querySelector('.cal');
    root.querySelector('.cal-month').addEventListener('click', (e) => {
      const cell = e.target.closest('.cal-cell');
      if (!cell || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      const date = cell.dataset.date;
      if (cell.classList.contains('out')) { location.hash = calHref(slug, { m: date.slice(0, 7), d: date }); return; }
      selected = date;
      root.querySelectorAll('.cal-cell.sel').forEach((c) => { c.classList.remove('sel'); c.removeAttribute('aria-current'); });
      cell.classList.add('sel');
      cell.setAttribute('aria-current', 'date');
      root.querySelector('#cal-daylist').innerHTML = dayListHtml(expanded, date, { slug, canWrite, today });
      for (const id of ['#cal-write', '#cal-fab']) { const a = root.querySelector(id); if (a) a.href = writeHref(slug, date); }
      history.replaceState(null, '', calHref(slug, { m: monthKey(mk.year, mk.month), d: date }));
      if (window.matchMedia?.('(max-width: 760px)').matches) root.querySelector('#cal-daylist').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    // 휴대폰: 옆으로 밀어 지난달·다음 달
    let sx = null; let sy = 0;
    const grid = root.querySelector('.cal-month');
    grid.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    grid.addEventListener('touchend', (e) => {
      if (sx === null) return;
      const dx = e.changedTouches[0].clientX - sx; const dy = e.changedTouches[0].clientY - sy;
      sx = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) location.hash = dx < 0 ? next : prev;
    }, { passive: true });
  }
  document.title = `${board.name} - J-Board`;
  return slug;
}
