// 캘린더 일정 상자·반복 설정·범위 고르기·일정 카드 (R0032, 기획 v1.2 2-3·2-4·2-5)
// 글쓰기 화면 위에 "일정 상자"(종일·시작·끝·반복·장소·알림)를 얹는다. 본문·사진은 기존 편집기 그대로
import {
  addDays, kstToday, describeRule, WEEKDAYS, WEEKDAY_NAMES, weekdayOf, weekdayPosition, parseDate, daysInMonth,
  nthName, occurrences, dotDate, REMIND_CHOICES, remindLabel, daysBetween,
} from './rrule.js';
import { spanDays, EVENT_LIMITS } from './calendar-model.js';
import { solarToLunar } from './lunar.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const pad = (n) => String(n).padStart(2, '0');
const FREQ_LABELS = [['', '안 함'], ['DAILY', '매일'], ['WEEKLY', '매주'], ['MONTHLY', '매월'], ['YEARLY', '매년']];
const UNIT = { DAILY: '일', WEEKLY: '주', MONTHLY: '개월', YEARLY: '년' };
export const DEFAULT_REMIND = { timed: [10], allDay: [-540] };

function addMinutes(date, time, minutes) {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + minutes;
  const days = Math.floor(total / 1440);
  const rest = ((total % 1440) + 1440) % 1440;
  return { date: addDays(date, days), time: `${pad(Math.floor(rest / 60))}:${pad(rest % 60)}` };
}
function nextHalfHour(now = new Date()) {
  const kst = new Date(now.getTime() + 9 * 3_600_000);
  let mins = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  mins = Math.ceil((mins + 1) / 30) * 30;
  return mins >= 1440 ? '09:00' : `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;
}

// 매월 고르기 칸: 시작 날짜에서 만든다 (19일 / 셋째 주 토요일 / 마지막 토요일 / 마지막 날)
export function monthlyChoices(start) {
  const d = parseDate(start);
  const pos = weekdayPosition(start);
  const wd = WEEKDAY_NAMES[pos.wd];
  const out = [{ value: 'day', label: `매월 ${d.getUTCDate()}일` }];
  if (pos.n <= 4) out.push({ value: 'nth', label: `매월 ${nthName(pos.n)} 주 ${wd}요일` });
  if (pos.last) out.push({ value: 'last', label: `매월 마지막 ${wd}요일` });
  if (d.getUTCDate() === daysInMonth(d.getUTCFullYear(), d.getUTCMonth() + 1)) out.push({ value: 'lastday', label: '매월 마지막 날' });
  return out;
}
function monthlyKind(rule) {
  if (!rule || rule.freq !== 'MONTHLY') return 'day';
  if (rule.nth === -1) return 'last';
  if (rule.nth) return 'nth';
  if (rule.bymonthday === -1) return 'lastday';
  return 'day';
}

// 일정 상자 붙이기 → { read(): 모델(검사 전), focus() }
// opts: { event: 기존 모델(고칠 때, 날짜는 그 회차 기준), date: 새 일정 날짜, occ }
export function mountEventBox(mount, { event = null, date = null } = {}) {
  const today = kstToday();
  const start0 = event?.startDate ?? (parseDate(date) ? date : today);
  const startTime0 = event?.startTime || nextHalfHour();
  const end0 = event ? { date: event.endDate, time: event.endTime || addMinutes(start0, startTime0, 60).time } : addMinutes(start0, startTime0, 60);
  const state = {
    allDay: event?.allDay ?? false,
    rule: event?.rule ? { ...event.rule } : null,
    reminders: event ? [...event.reminders] : [...DEFAULT_REMIND.timed],
    remindTouched: Boolean(event),
  };

  mount.innerHTML = `
    <fieldset class="ev-box" id="ev-box">
      <legend class="sr-only">일정</legend>
      <label class="ev-allday"><input type="checkbox" id="ev-allday"${state.allDay ? ' checked' : ''}> 하루 종일</label>
      <div class="ev-row"><span class="ev-label" id="ev-start-l">시작</span>
        <input class="input ev-date" type="date" id="ev-start-date" value="${start0}" aria-labelledby="ev-start-l" required>
        <input class="input ev-time" type="time" id="ev-start-time" value="${startTime0}" step="300" aria-label="시작 시각"></div>
      <div class="ev-row"><span class="ev-label" id="ev-end-l">끝</span>
        <input class="input ev-date" type="date" id="ev-end-date" value="${end0.date}" aria-labelledby="ev-end-l" required>
        <input class="input ev-time" type="time" id="ev-end-time" value="${end0.time}" step="300" aria-label="끝 시각"></div>
      <div class="ev-row ev-repeat-row"><span class="ev-label">반복</span>
        <button type="button" class="ev-repeat-btn" id="ev-repeat-btn" aria-expanded="false" aria-controls="ev-repeat"><span id="ev-repeat-text"></span> ›</button></div>
      <div class="ev-repeat" id="ev-repeat" hidden>
        <div class="ev-freq" role="radiogroup" aria-label="반복 주기">${FREQ_LABELS.map(([v, l]) => `<label><input type="radio" name="ev-freq" value="${v}"> <span>${l}</span></label>`).join('')}</div>
        <div class="ev-sub" id="ev-interval-row"><label>간격 <input class="input ev-num" type="number" id="ev-interval" min="1" max="99" value="1"> <span id="ev-unit">주</span>마다</label></div>
        <div class="ev-sub" id="ev-days-row"><span class="ev-sub-label">요일 (여러 개)</span>
          <div class="ev-days">${WEEKDAYS.map((d, i) => `<label class="ev-day${i === 0 ? ' sun' : i === 6 ? ' sat' : ''}"><input type="checkbox" value="${d}"><span>${WEEKDAY_NAMES[i]}</span></label>`).join('')}</div></div>
        <div class="ev-sub" id="ev-monthly-row"><label class="ev-sub-label" for="ev-monthly">매월 어느 날</label> <select class="input" id="ev-monthly"></select></div>
        <div class="ev-sub" id="ev-lunar-row" hidden><label><input type="checkbox" id="ev-lunar"> 음력으로 반복 <small>(시작 날짜의 음력 날짜 기준 · 제사·생일)</small></label></div>
        <div class="ev-sub ev-ends" id="ev-end-row"><span class="ev-sub-label">끝</span>
          <label><input type="radio" name="ev-end" value="never"> 계속 반복</label>
          <label><input type="radio" name="ev-end" value="until"> 날짜까지 <input class="input ev-date" type="date" id="ev-until" aria-label="반복 끝 날짜"></label>
          <label><input type="radio" name="ev-end" value="count"> 횟수 <input class="input ev-num" type="number" id="ev-count" min="1" max="${EVENT_LIMITS.count}" value="10" aria-label="반복 횟수"> 회</label></div>
        <p class="ev-preview" id="ev-preview" aria-live="polite"></p>
        <p class="ev-preview-note">31일처럼 없는 날이 있는 달은 건너뛰어요.</p>
      </div>
      <div class="ev-row"><label class="ev-label" for="ev-location">장소</label>
        <input class="input" id="ev-location" maxlength="${EVENT_LIMITS.location}" placeholder="장소 (선택)" value="${esc(event?.location ?? '')}" autocomplete="off"></div>
      <div class="ev-row ev-remind-row"><span class="ev-label">알림</span>
        <div class="ev-reminds"><span id="ev-remind-list"></span>
          <select class="input ev-remind-add" id="ev-remind-add" aria-label="알림 추가"></select></div></div>
      <p class="ev-note">알림은 <a href="#/account?s=push">회원 정보 › 알림 설정</a>에서 이 기기 알림을 켠 회원에게 가요 (이 게시판을 볼 수 있는 회원).</p>
    </fieldset>`;

  const $ = (sel) => mount.querySelector(sel);
  const startDate = $('#ev-start-date'); const startTime = $('#ev-start-time');
  const endDate = $('#ev-end-date'); const endTime = $('#ev-end-time');
  const allDay = $('#ev-allday');
  let duration = Math.max(0, (Date.parse(`${end0.date}T${end0.time}Z`) - Date.parse(`${start0}T${startTime0}Z`)) / 60000);
  let dayGap = Math.max(0, daysBetween(start0, end0.date));

  const syncAllDay = () => {
    state.allDay = allDay.checked;
    startTime.hidden = state.allDay; endTime.hidden = state.allDay;
    if (!state.remindTouched) state.reminders = [...(state.allDay ? DEFAULT_REMIND.allDay : DEFAULT_REMIND.timed)];
    drawReminders();
  };
  // 시작을 옮기면 끝도 같이 옮긴다 (기간 유지)
  const onStart = () => {
    if (!parseDate(startDate.value)) return;
    if (state.allDay || !startTime.value) {
      endDate.value = addDays(startDate.value, dayGap);
    } else {
      const e = addMinutes(startDate.value, startTime.value, duration);
      endDate.value = e.date; endTime.value = e.time;
    }
    drawRepeat();
  };
  const onEnd = () => {
    if (!parseDate(startDate.value) || !parseDate(endDate.value)) return;
    dayGap = Math.max(0, daysBetween(startDate.value, endDate.value));
    if (startTime.value && endTime.value) duration = Math.max(0, (Date.parse(`${endDate.value}T${endTime.value}Z`) - Date.parse(`${startDate.value}T${startTime.value}Z`)) / 60000);
  };
  startDate.addEventListener('change', onStart); startTime.addEventListener('change', onStart);
  endDate.addEventListener('change', onEnd); endTime.addEventListener('change', onEnd);
  allDay.addEventListener('change', syncAllDay);

  // ── 반복 ──
  const panel = $('#ev-repeat'); const btn = $('#ev-repeat-btn');
  btn.addEventListener('click', () => { panel.hidden = !panel.hidden; btn.setAttribute('aria-expanded', String(!panel.hidden)); drawRepeat(); });
  const readRule = () => {
    const freq = mount.querySelector('[name=ev-freq]:checked')?.value || '';
    if (!freq) return null;
    const rule = { freq, interval: Math.max(1, Math.min(99, Number($('#ev-interval').value) || 1)), byday: null, nth: null, bymonth: null, bymonthday: null, count: null, until: null, lunar: false };
    const sd = startDate.value;
    if (freq === 'WEEKLY') {
      rule.byday = [...mount.querySelectorAll('.ev-days input:checked')].map((i) => i.value);
      if (!rule.byday.length && parseDate(sd)) rule.byday = [WEEKDAYS[weekdayOf(sd)]];
    }
    if (freq === 'MONTHLY' && parseDate(sd)) {
      const kind = $('#ev-monthly').value;
      const pos = weekdayPosition(sd);
      if (kind === 'nth') { rule.nth = pos.n; rule.byday = [WEEKDAYS[pos.wd]]; }
      else if (kind === 'last') { rule.nth = -1; rule.byday = [WEEKDAYS[pos.wd]]; }
      else if (kind === 'lastday') rule.bymonthday = -1;
    }
    // 음력: 매년·매월일 때만. 시작 날짜의 음력 날짜(월·일)를 기준으로 반복한다
    if ((freq === 'YEARLY' || (freq === 'MONTHLY' && !rule.nth && rule.bymonthday !== -1)) && $('#ev-lunar').checked && parseDate(sd)) {
      const l = solarToLunar(sd);
      if (l) {
        rule.lunar = true;
        if (freq === 'YEARLY') rule.bymonth = l.month;
        rule.bymonthday = l.day;
      }
    }
    const end = mount.querySelector('[name=ev-end]:checked')?.value ?? 'never';
    if (end === 'count') rule.count = Math.max(1, Math.min(EVENT_LIMITS.count, Number($('#ev-count').value) || 1));
    if (end === 'until' && parseDate($('#ev-until').value)) rule.until = $('#ev-until').value;
    return rule;
  };
  const setRuleUi = (rule) => {
    mount.querySelector(`[name=ev-freq][value="${rule?.freq ?? ''}"]`).checked = true;
    $('#ev-interval').value = rule?.interval ?? 1;
    $('#ev-lunar').checked = Boolean(rule?.lunar);
    const days = rule?.freq === 'WEEKLY' ? (rule.byday ?? []) : [WEEKDAYS[weekdayOf(startDate.value)]];
    mount.querySelectorAll('.ev-days input').forEach((i) => { i.checked = days.includes(i.value); });
    const end = rule?.count ? 'count' : rule?.until ? 'until' : 'never';
    mount.querySelector(`[name=ev-end][value="${end}"]`).checked = true;
    if (rule?.count) $('#ev-count').value = rule.count;
    $('#ev-until').value = rule?.until ?? addDays(startDate.value, 180);
    state.monthly = monthlyKind(rule);
  };
  function drawRepeat() {
    const freq = mount.querySelector('[name=ev-freq]:checked')?.value || '';
    const sd = parseDate(startDate.value) ? startDate.value : today;
    $('#ev-interval-row').hidden = !freq;
    $('#ev-days-row').hidden = freq !== 'WEEKLY';
    $('#ev-monthly-row').hidden = freq !== 'MONTHLY';
    $('#ev-end-row').hidden = !freq;
    $('#ev-lunar-row').hidden = !(freq === 'YEARLY' || (freq === 'MONTHLY' && ['day', ''].includes($('#ev-monthly').value || state.monthly || 'day')));
    $('#ev-unit').textContent = UNIT[freq] ?? '';
    const sel = $('#ev-monthly');
    const keep = sel.value || state.monthly || 'day';
    const choices = monthlyChoices(sd);
    sel.innerHTML = choices.map((c) => `<option value="${c.value}"${c.value === keep ? ' selected' : ''}>${esc(c.label)}</option>`).join('');
    state.rule = readRule();
    $('#ev-repeat-text').textContent = state.rule ? describeRule(state.rule, sd) : '안 함';
    if (state.rule) {
      const next = [];
      for (const o of occurrences(state.rule, sd)) { next.push(o.date); if (next.length >= 5) break; }
      let last = null;
      if (state.rule.count || state.rule.until) for (const o of occurrences(state.rule, sd)) last = o.date;
      $('#ev-preview').textContent = `${describeRule(state.rule, sd)}${last ? ` (마지막 ${dotDate(last)})` : ''} · 다음: ${next.map((d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}(${WEEKDAY_NAMES[weekdayOf(d)]})`).join(' · ')}${next.length >= 5 ? ' …' : ''}`;
    } else {
      $('#ev-preview').textContent = '';
    }
  }
  // 횟수·날짜 칸을 만지면 그 끝 조건을 고른 것으로
  for (const [id, value] of [['#ev-count', 'count'], ['#ev-until', 'until']]) {
    $(id).addEventListener('focus', () => { mount.querySelector(`[name=ev-end][value="${value}"]`).checked = true; drawRepeat(); });
  }
  panel.addEventListener('change', drawRepeat);
  panel.addEventListener('input', (e) => { if (e.target.type === 'number') drawRepeat(); });
  setRuleUi(state.rule);
  drawRepeat();

  // ── 알림 ──
  function drawReminders() {
    const list = $('#ev-remind-list');
    const choices = state.allDay ? REMIND_CHOICES.allDay : REMIND_CHOICES.timed;
    list.innerHTML = state.reminders.length
      ? state.reminders.map((m) => `<span class="ev-remind">🔔 ${esc(remindLabel(m, state.allDay))}<button type="button" data-remove="${m}" aria-label="${esc(remindLabel(m, state.allDay))} 알림 빼기">✕</button></span>`).join('')
      : '<span class="ev-remind none">알림 없음</span>';
    const add = $('#ev-remind-add');
    const left = choices.filter((c) => !state.reminders.includes(c.value));
    add.innerHTML = `<option value="">+ 알림 추가</option>${left.map((c) => `<option value="${c.value}">${esc(c.label)}</option>`).join('')}`;
    add.disabled = state.reminders.length >= EVENT_LIMITS.reminders || !left.length;
  }
  $('#ev-remind-list').addEventListener('click', (e) => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    state.remindTouched = true;
    state.reminders = state.reminders.filter((m) => m !== Number(b.dataset.remove));
    drawReminders();
  });
  $('#ev-remind-add').addEventListener('change', (e) => {
    if (e.target.value === '') return;
    state.remindTouched = true;
    state.reminders = [...state.reminders, Number(e.target.value)].sort((a, b) => a - b);
    drawReminders();
  });
  syncAllDay();
  state.remindTouched = Boolean(event);

  return {
    read() {
      const rule = readRule();
      return {
        allDay: allDay.checked,
        startDate: startDate.value, startTime: allDay.checked ? '' : startTime.value,
        endDate: endDate.value, endTime: allDay.checked ? '' : endTime.value,
        rule, location: $('#ev-location').value.trim(), reminders: [...state.reminders],
        exdates: [], lunar: Boolean(rule?.lunar),
      };
    },
    focus() { startDate.focus(); },
  };
}

// 반복 규칙이 바뀌었는지 (주기·간격·요일·끝) — 바뀌면 "이 일정만"을 숨긴다
export function ruleChanged(a, b) {
  const key = (r) => (r ? JSON.stringify([r.freq, r.interval, [...(r.byday ?? [])].sort(), r.nth, r.bymonth, r.bymonthday, r.count, r.until, Boolean(r.lunar)]) : '');
  return key(a) !== key(b);
}

// ── 범위 고르기 대화상자 (이 일정만 / 이 일정 및 향후 / 모든 일정) → 고른 값 또는 null ──
export function askScope({ title, message, choices, okLabel = '확인', danger = false, details = {} }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'cal-dialog-back';
    wrap.innerHTML = `
      <div class="cal-dialog" role="dialog" aria-modal="true" aria-labelledby="cal-dlg-title">
        <h2 id="cal-dlg-title">${esc(title)}</h2>
        <p>${esc(message)}</p>
        <div class="cal-scopes" role="radiogroup" aria-label="범위">
          ${choices.map((c, i) => `<label class="cal-scope"><input type="radio" name="cal-scope" value="${c.value}"${i === 0 ? ' checked' : ''}>
            <span><strong>${esc(c.label)}</strong>${details[c.value] ? `<small>${esc(details[c.value])}</small>` : ''}</span></label>`).join('')}
        </div>
        <div class="cal-dialog-actions">
          <button type="button" class="btn" data-act="cancel">취소</button>
          <button type="button" class="btn ${danger ? 'btn-danger-fill' : 'btn-primary'}" data-act="ok">${esc(okLabel)}</button>
        </div>
      </div>`;
    const done = (value) => {
      wrap.remove();
      document.removeEventListener('keydown', onKey, true);
      prev?.focus?.();
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) return done(null);
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'cancel') done(null);
      if (act === 'ok') done(wrap.querySelector('[name=cal-scope]:checked')?.value ?? null);
    });
    document.addEventListener('keydown', onKey, true);
    document.body.append(wrap);
    wrap.querySelector('[name=cal-scope]:checked')?.focus();
  });
}

// 되돌리기 알림 (몇 초 안에 누르면 onUndo)
export function undoBar(message, onUndo, ms = 7000) {
  document.querySelector('.cal-undo')?.remove();
  const bar = document.createElement('div');
  bar.className = 'cal-undo';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `<span>${esc(message)}</span><button type="button" class="cal-undo-btn">되돌리기</button>`;
  const timer = setTimeout(() => bar.remove(), ms);
  bar.querySelector('button').addEventListener('click', async () => {
    clearTimeout(timer);
    bar.remove();
    await onUndo();
  });
  document.body.append(bar);
}

// ── 글 보기 위 일정 카드 (기획 2-5) ──
export function eventCardHtml(ev, { on = null, originTitle = '' } = {}) {
  const date = on ?? ev.startDate;
  const end = addDays(date, spanDays(ev));
  const d = (s) => `${Number(s.slice(5, 7))}월 ${Number(s.slice(8))}일 (${WEEKDAY_NAMES[weekdayOf(s)]})`;
  let when;
  if (ev.allDay) when = spanDays(ev) ? `${d(date)} – ${d(end)} · 하루 종일` : `${d(date)} · 하루 종일`;
  else when = spanDays(ev) ? `${d(date)} ${ev.startTime} – ${d(end)} ${ev.endTime}` : `${d(date)} ${ev.startTime} – ${ev.endTime}`;
  const lines = [`<p class="ev-when">🗓️ ${esc(when)}</p>`];
  if (ev.rule) {
    const ex = ev.exdates.length ? ` · ${ev.exdates.slice(0, 3).map((x) => `${Number(x.slice(5, 7))}월 ${Number(x.slice(8))}일`).join(', ')}${ev.exdates.length > 3 ? ` 외 ${ev.exdates.length - 3}` : ''} 제외` : '';
    lines.push(`<p class="ev-rule">↻ ${esc(describeRule(ev.rule, ev.startDate))}${esc(ex)}${on && on !== ev.startDate ? ` <small>(첫 회차 ${esc(dotDate(ev.startDate))})</small>` : ''}</p>`);
  }
  if (ev.location) lines.push(`<p class="ev-loc">📍 ${esc(ev.location)}</p>`);
  if (ev.reminders.length) lines.push(`<p class="ev-rem">🔔 ${ev.reminders.map((m) => esc(remindLabel(m, ev.allDay))).join(', ')}</p>`);
  if (ev.originPostId) lines.push(`<p class="ev-origin"><a href="#/post/${ev.originPostId}${ev.originDate ? `?on=${ev.originDate}` : ''}">반복 일정${originTitle ? ` ‘${esc(originTitle)}’` : ''}의 ${esc(ev.originDate ? dotDate(ev.originDate) : '')} 회차에서 바꾼 일정 ›</a></p>`);
  return `<section class="ev-card" id="ev-card" aria-label="일정">${lines.join('')}</section>`;
}
