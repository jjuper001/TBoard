// 캘린더 게시판 일정 모델 (R0032, 기획 v1.2 3장 "반복 일정 — 저장 방식과 고치기·지우기 규칙")
// DOM을 쓰지 않는다 (시험에서도 import). DB 줄 ↔ 화면 모델, 입력 검사, "이 일정만 / 이후 / 모든" 나누기 계산
import {
  parseRRule, buildRRule, lastOccurrenceDate, countBefore, kstIso, kstParts, addDays, daysBetween, parseDate,
  occurrencesIn, occurrences, fmtDate,
} from './rrule.js';

export const EVENT_LIMITS = { location: 200, reminders: 5, exdates: 500, spanDays: 366, count: 999 };
export const SCOPES = [
  { value: 'one', label: '이 일정만' },
  { value: 'after', label: '이 일정 및 향후 일정' },
  { value: 'all', label: '모든 일정' },
];

// DB 줄(tboard_events) → 화면 모델
export function eventFromRow(row) {
  if (!row) return null;
  const s = kstParts(row.start_at);
  const e = kstParts(row.end_at);
  return {
    postId: Number(row.post_id),
    allDay: Boolean(row.all_day),
    startDate: s.date, startTime: row.all_day ? '' : s.time,
    endDate: e.date, endTime: row.all_day ? '' : e.time,
    rrule: row.rrule || null,
    rule: parseRRule(row.rrule, row.lunar),
    exdates: [...(row.exdates ?? [])].sort(),
    lastDate: row.last_date ?? null,
    lunar: Boolean(row.lunar),
    location: row.location ?? '',
    reminders: [...(row.remind_minutes ?? [])],
    originPostId: row.origin_post_id ? Number(row.origin_post_id) : null,
    originDate: row.origin_date ?? null,
  };
}

export function spanDays(ev) {
  return Math.max(0, daysBetween(ev.startDate, ev.endDate));
}

// 화면 모델 → DB에 넣을 값 (calendar_save_event의 p_event)
export function eventToRow(ev) {
  const span = spanDays(ev);
  const rrule = ev.rule ? buildRRule(ev.rule) : null;
  return {
    all_day: Boolean(ev.allDay),
    start_at: kstIso(ev.startDate, ev.allDay ? '00:00' : ev.startTime),
    end_at: kstIso(ev.endDate, ev.allDay ? '00:00' : ev.endTime),
    rrule,
    exdates: [...new Set(ev.exdates ?? [])].sort(),
    last_date: lastOccurrenceDate(ev.rule, ev.startDate, { spanDays: span }),
    lunar: Boolean(ev.rule?.lunar),
    location: (ev.location ?? '').trim() || null,
    remind_minutes: [...new Set(ev.reminders ?? [])].sort((a, b) => a - b),
    origin_post_id: ev.originPostId ?? null,
    origin_date: ev.originDate ?? null,
  };
}

// 입력 검사 (틀리면 한국어 오류)
export function validateEvent(ev) {
  if (!parseDate(ev.startDate)) throw new Error('시작 날짜를 골라 주세요.');
  if (!parseDate(ev.endDate)) throw new Error('끝 날짜를 골라 주세요.');
  if (!ev.allDay) {
    if (!/^\d{2}:\d{2}$/.test(ev.startTime ?? '')) throw new Error('시작 시각을 골라 주세요.');
    if (!/^\d{2}:\d{2}$/.test(ev.endTime ?? '')) throw new Error('끝 시각을 골라 주세요.');
  }
  const start = kstIso(ev.startDate, ev.allDay ? '00:00' : ev.startTime);
  const end = kstIso(ev.endDate, ev.allDay ? '00:00' : ev.endTime);
  if (new Date(end) < new Date(start)) throw new Error('끝이 시작보다 앞이에요. 끝 날짜·시각을 확인해 주세요.');
  if (spanDays(ev) > EVENT_LIMITS.spanDays) throw new Error('일정 하나는 1년까지 이어질 수 있어요.');
  if ((ev.location ?? '').trim().length > EVENT_LIMITS.location) throw new Error(`장소는 ${EVENT_LIMITS.location}자까지 쓸 수 있어요.`);
  if ((ev.reminders ?? []).length > EVENT_LIMITS.reminders) throw new Error(`알림은 ${EVENT_LIMITS.reminders}개까지 정할 수 있어요.`);
  if ((ev.exdates ?? []).length > EVENT_LIMITS.exdates) throw new Error('이 반복 일정에서 뺀 날이 너무 많아요. 새 일정으로 나눠 주세요.');
  const r = ev.rule;
  if (r) {
    if (r.count && (r.count < 1 || r.count > EVENT_LIMITS.count)) throw new Error(`반복 횟수는 1~${EVENT_LIMITS.count}회로 정해 주세요.`);
    if (r.until && r.until < ev.startDate) throw new Error('반복 끝 날짜가 시작 날짜보다 앞이에요.');
    if (r.freq === 'WEEKLY' && r.byday && !r.byday.length) throw new Error('반복할 요일을 하나 이상 골라 주세요.');
    if (!occurrences(r, ev.startDate).next().value) throw new Error('이 반복 규칙으로는 일정이 하루도 생기지 않아요. 시작 날짜와 반복을 확인해 주세요.');
  }
  return true;
}

// 한 회차의 시작·끝 (여러 날 일정은 시작 회차 날짜 + 기간)
export function occurrenceRange(ev, date) {
  return { startDate: date, endDate: addDays(date, spanDays(ev)) };
}

// [from, to] 안의 회차 펼치기 → [{ ev, date, endDate }]
export function expandEvents(events, from, to) {
  const out = [];
  for (const ev of events) {
    for (const o of occurrencesIn(ev.rule, ev.startDate, from, to, { exdates: ev.exdates, spanDays: spanDays(ev) })) {
      out.push({ ev, date: o.date, endDate: addDays(o.date, spanDays(ev)), index: o.index });
    }
  }
  // 같은 날: 종일 먼저, 그다음 시작 시각
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
    || (a.ev.allDay === b.ev.allDay ? 0 : a.ev.allDay ? -1 : 1)
    || String(a.ev.startTime).localeCompare(String(b.ev.startTime)));
  return out;
}
// 그날 걸친 회차 (여러 날 일정 포함)
export function eventsOnDay(expanded, date) {
  return expanded.filter((o) => o.date <= date && o.endDate >= date);
}

// 달력 칸: 일요일 시작 6주 (42칸)
export function monthGrid(year, month) {
  const first = `${year}-${String(month).padStart(2, '0')}-01`;
  const back = parseDate(first).getUTCDay();
  const start = addDays(first, -back);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}
export function monthOf(date) {
  const d = parseDate(date);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}
export function shiftMonth(year, month, n) {
  const t = year * 12 + (month - 1) + n;
  return { year: Math.floor(t / 12), month: (t % 12) + 1 };
}
export function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}
export function parseMonthKey(text) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(text ?? ''));
  if (!m || +m[2] < 1 || +m[2] > 12) return null;
  return { year: +m[1], month: +m[2] };
}
// 그 주(일요일 시작)의 7일
export function weekDays(date) {
  const start = addDays(date, -parseDate(date).getUTCDay());
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

// ── 반복 일정 고치기 (기획 3장 표) ──
// series: 원래 일정(모델), occ: 고친 회차 날짜, form: 화면에서 고친 일정(모델, 날짜는 그 회차 기준), scope: one|after|all
// → { newPost, event(모델), parent: null | { post_id, rrule, exdates, last_date } }
export function planEdit({ series, occ, form, scope }) {
  const isRepeat = Boolean(series.rule);
  if (!isRepeat || scope === 'all' || !occ) {
    let ev = { ...form, postId: series.postId, exdates: series.exdates, originPostId: series.originPostId, originDate: series.originDate };
    if (isRepeat && occ) {
      // 그 회차에서 옮긴 만큼 첫 회차도 옮긴다 (시각·기간·규칙은 고친 대로)
      const shift = daysBetween(occ, form.startDate);
      const startDate = addDays(series.startDate, shift);
      ev = { ...ev, startDate, endDate: addDays(startDate, spanDays(form)) };
      if (shift !== 0) ev.exdates = [];
    }
    if (!ev.rule) ev.exdates = [];
    return { newPost: false, event: ev, parent: null };
  }
  if (scope === 'one') {
    return {
      newPost: true,
      event: { ...form, rule: null, exdates: [], originPostId: series.postId, originDate: occ },
      parent: parentRow(series, { exdates: [...series.exdates, occ] }),
    };
  }
  // after: 원래는 그 전날까지, 그날부터 새 반복 일정
  const before = countBefore(series.rule, series.startDate, occ);
  let rule = form.rule ? { ...form.rule } : null;
  if (rule?.count && series.rule.count && form.rule.count === series.rule.count) rule.count = Math.max(1, series.rule.count - before);
  return {
    newPost: true,
    event: { ...form, rule, exdates: rule ? (series.exdates ?? []).filter((d) => d >= occ) : [], originPostId: series.postId, originDate: occ },
    parent: endSeriesBefore(series, occ),
  };
}

// 원래 반복 일정을 이 날짜 전날까지로 줄인 값
export function endSeriesBefore(series, occ) {
  const rule = { ...series.rule, count: null, until: addDays(occ, -1) };
  return parentRow({ ...series, rule }, { exdates: series.exdates.filter((d) => d < occ) });
}
function parentRow(series, { exdates }) {
  return {
    post_id: series.postId,
    rrule: buildRRule(series.rule),
    exdates: [...new Set(exdates)].sort(),
    last_date: lastOccurrenceDate(series.rule, series.startDate, { spanDays: spanDays(series) }),
  };
}

// 반복 일정 지우기 → { trash: true } | { parent }  (one: 그날만 제외, after: 그 전날까지로, all: 휴지통)
export function planDelete({ series, occ, scope }) {
  if (!series.rule || scope === 'all' || !occ || occ <= series.startDate && scope === 'after') return { trash: true };
  if (scope === 'one') return { parent: parentRow(series, { exdates: [...series.exdates, occ] }) };
  return { parent: endSeriesBefore(series, occ) };
}

// 고르는 범위: 첫 회차면 "이 일정 및 향후"가 "모든 일정"과 같아 둘만 (구글 방식), 반복 규칙을 바꾸면 "이 일정만"은 숨김
export function scopeChoices({ series, occ, ruleChanged = false }) {
  if (!series.rule || !occ) return [];
  const first = occ <= series.startDate;
  return SCOPES.filter((s) => !(first && s.value === 'after') && !(ruleChanged && s.value === 'one'));
}

// 오늘 기준 목록 보기: from부터 days일 동안의 회차를 날짜별로 묶음
export function groupByDate(expanded) {
  const groups = [];
  for (const o of expanded) {
    const last = groups[groups.length - 1];
    if (last && last.date === o.date) last.items.push(o);
    else groups.push({ date: o.date, items: [o] });
  }
  return groups;
}

export { fmtDate };
