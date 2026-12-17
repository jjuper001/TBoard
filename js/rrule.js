// 반복 일정 규칙 (RFC 5545 RRULE의 일부) — 캘린더 게시판 (기획: TServiceDesigner 캘린더게시판기획서 v1.2 3장, R0032)
// DOM을 쓰지 않는다. 화면·시험·서버 함수(supabase/functions/push-send)가 같은 파일을 쓴다 → 고치면 서버 함수도 다시 배포한다
// 날짜는 'YYYY-MM-DD' 글자, 시각은 'HH:MM' 글자. 시간대는 한국 시간(KST, +09:00) 고정
// 음력: 규칙에 lunar=true이면 YEARLY(매년 음력 M월 D일)·MONTHLY(매월 음력 D일)를 음력 날짜로 펼쳐 양력 날짜를 낸다 (js/lunar.js, KARI 표, 2050년까지. 30일이 없는 달은 그 달 마지막 날)
// 지원 범위(1단계): FREQ=DAILY|WEEKLY|MONTHLY|YEARLY, INTERVAL, BYDAY(매주 요일 여러 개 / 매월 N번째·마지막 요일),
//                  BYMONTHDAY(매월 N일·마지막 날 -1), COUNT, UNTIL(날짜). 없는 날(31일·2월 29일)은 건너뛴다(표준과 같음)

import { solarToLunar, lunarToSolarClamped } from './lunar.js';

export const WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
export const WEEKDAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
export const FREQS = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const NTH_NAMES = { 1: '첫째', 2: '둘째', 3: '셋째', 4: '넷째', 5: '다섯째', '-1': '마지막' };
const KST_MS = 9 * 3_600_000;
const DAY_MS = 86_400_000;
const MAX_STEPS = 20_000; // 펼치기 안전장치

const pad = (n) => String(n).padStart(2, '0');

// ── 날짜 계산 (UTC 자정으로 바꿔 더하고 뺀다: 날짜만 다루므로 시간대 영향 없음) ──
export function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 ? d : null;
}
export function fmtDate(d) {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export function addDays(s, n) {
  return fmtDate(new Date(parseDate(s).getTime() + n * DAY_MS));
}
export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / DAY_MS);
}
export function weekdayOf(s) {
  return parseDate(s).getUTCDay();
}
export function daysInMonth(y, m) { // m: 1~12
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function ymd(y, m, d) { // m: 1~12, 없는 날이면 null
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}
// 한국 시간 날짜·시각 ↔ ISO
export function kstIso(date, time = '00:00') {
  return `${date}T${time}:00+09:00`;
}
export function kstParts(iso) {
  const d = new Date(new Date(iso).getTime() + KST_MS);
  return { date: fmtDate(d), time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
}
export function kstToday(now = Date.now()) {
  return fmtDate(new Date(now + KST_MS));
}
export function kstMs(date, time = '00:00') {
  return new Date(kstIso(date, time)).getTime();
}

// 그 달의 n번째(1~5, 마지막은 -1) 요일 날짜. 없으면 null
export function nthWeekday(y, m, wd, n) {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const day = 1 + ((wd - first + 7) % 7) + (n - 1) * 7;
    return ymd(y, m, day);
  }
  const lastDay = daysInMonth(y, m);
  const last = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay();
  return ymd(y, m, lastDay - ((last - wd + 7) % 7) + (n + 1) * 7);
}
// 이 날짜가 그 달의 몇 번째 요일인지 (1~5), 마지막 주인지
export function weekdayPosition(s) {
  const d = parseDate(s);
  const day = d.getUTCDate();
  const n = Math.ceil(day / 7);
  const last = day + 7 > daysInMonth(d.getUTCFullYear(), d.getUTCMonth() + 1);
  return { n, last, wd: d.getUTCDay() };
}

// ── 규칙 글자 ↔ 규칙 ──
// 규칙: { freq, interval, byday: ['MO','WE'] | null, nth: 3 | -1 | null (매월 N번째 요일), bymonthday: 19 | -1 | null, count, until }
export function parseRRule(text, lunar = false) {
  if (!text) return null;
  const parts = Object.fromEntries(String(text).replace(/^RRULE:/i, '').split(';').filter(Boolean).map((p) => {
    const [k, v = ''] = p.split('=');
    return [k.toUpperCase(), v.toUpperCase()];
  }));
  if (!FREQS.includes(parts.FREQ)) return null;
  const rule = { freq: parts.FREQ, interval: Math.max(1, Math.min(999, Number(parts.INTERVAL) || 1)), byday: null, nth: null, bymonth: null, bymonthday: null, count: null, until: null, lunar: Boolean(lunar) };
  if (parts.BYDAY) {
    const days = parts.BYDAY.split(',');
    const m = /^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(days[0]);
    if (m && m[1] && days.length === 1) {
      rule.nth = Number(m[1]);
      rule.byday = [m[2]];
    } else {
      rule.byday = days.map((d) => d.replace(/^[+-]?\d/, '')).filter((d) => WEEKDAYS.includes(d));
    }
  }
  if (parts.BYSETPOS && rule.byday?.length === 1) rule.nth = Number(parts.BYSETPOS);
  if (parts.BYMONTH) rule.bymonth = Number(parts.BYMONTH.split(',')[0]) || null;
  if (parts.BYMONTHDAY) rule.bymonthday = Number(parts.BYMONTHDAY.split(',')[0]) || null;
  if (parts.COUNT) rule.count = Math.max(1, Math.min(9999, Number(parts.COUNT) || 1));
  if (parts.UNTIL) {
    const u = /^(\d{4})(\d{2})(\d{2})/.exec(parts.UNTIL);
    if (u) rule.until = `${u[1]}-${u[2]}-${u[3]}`;
  }
  return rule;
}

export function buildRRule(rule) {
  if (!rule || !FREQS.includes(rule.freq)) return null;
  const out = [`FREQ=${rule.freq}`];
  if (rule.interval > 1) out.push(`INTERVAL=${Math.floor(rule.interval)}`);
  if (rule.freq === 'WEEKLY' && rule.byday?.length) {
    out.push(`BYDAY=${WEEKDAYS.filter((d) => rule.byday.includes(d)).join(',')}`);
  } else if ((rule.freq === 'MONTHLY') && rule.nth && rule.byday?.length === 1) {
    out.push(`BYDAY=${rule.nth}${rule.byday[0]}`);
  } else if (rule.freq === 'MONTHLY' && rule.bymonthday) {
    out.push(`BYMONTHDAY=${rule.bymonthday}`);
  } else if (rule.freq === 'YEARLY') {
    // 매년: 몇 월 (+ 며칠 또는 N번째 요일). 음력이면 음력 월·일
    if (rule.bymonth) out.push(`BYMONTH=${rule.bymonth}`);
    if (rule.nth && rule.byday?.length === 1) out.push(`BYDAY=${rule.nth}${rule.byday[0]}`);
    else if (rule.bymonthday) out.push(`BYMONTHDAY=${rule.bymonthday}`);
  }
  if (rule.count) out.push(`COUNT=${Math.floor(rule.count)}`);
  else if (rule.until) out.push(`UNTIL=${rule.until.replace(/-/g, '')}`);
  return out.join(';');
}

// ── 펼치기 ──
// 첫 회차 날짜(start)부터 순서대로 회차 날짜를 낸다 (COUNT는 제외 날짜를 빼기 전 기준: RFC 5545와 같음)
// opts: { to: 이 날짜까지만, exdates: [], max: 최대 개수 } → [{ date, index }] (index = 0부터 몇 번째 회차)
export function* occurrences(rule, start, { to = null, exdates = [] } = {}) {
  if (!parseDate(start)) return;
  const ex = new Set(exdates);
  if (!rule) {
    if (!ex.has(start) && (!to || start <= to)) yield { date: start, index: 0 };
    return;
  }
  const interval = rule.interval || 1;
  const s = parseDate(start);
  const sy = s.getUTCFullYear(); const sm = s.getUTCMonth() + 1; const sd = s.getUTCDate();
  let index = 0;
  let lunarBase = null;
  const emit = function* (date) {
    if (date < start) return false;
    if (rule.until && date > rule.until) return true;
    if (to && date > to) return true;
    if (!ex.has(date)) yield { date, index };
    index += 1;
    return rule.count && index >= rule.count;
  };
  for (let k = 0; k < MAX_STEPS; k += 1) {
    let dates = [];
    if (rule.freq === 'DAILY') {
      dates = [addDays(start, k * interval)];
    } else if (rule.freq === 'WEEKLY') {
      // 주는 월요일 시작 (RFC 기본 WKST=MO)
      const monday = addDays(start, -((weekdayOf(start) + 6) % 7) + k * 7 * interval);
      const days = rule.byday?.length ? rule.byday : [WEEKDAYS[weekdayOf(start)]];
      dates = days.map((d) => addDays(monday, (WEEKDAYS.indexOf(d) + 6) % 7)).sort();
    } else if (rule.lunar && (rule.freq === 'YEARLY' || rule.freq === 'MONTHLY')) {
      const base = lunarBase ??= solarToLunar(start);
      if (!base) return;
      let date = null;
      if (rule.freq === 'YEARLY') {
        date = lunarToSolarClamped(base.year + k * interval, rule.bymonth || base.month, rule.bymonthday || base.day);
      } else {
        const total = base.month - 1 + k * interval;
        date = lunarToSolarClamped(base.year + Math.floor(total / 12), (total % 12) + 1, rule.bymonthday || base.day);
      }
      if (!date) return; // 표의 끝(2050년)을 넘으면 멈춘다
      dates = [date];
    } else if (rule.freq === 'MONTHLY') {
      const total = sm - 1 + k * interval;
      const y = sy + Math.floor(total / 12); const m = (total % 12) + 1;
      let date;
      if (rule.nth && rule.byday?.length === 1) date = nthWeekday(y, m, WEEKDAYS.indexOf(rule.byday[0]), rule.nth);
      else if (rule.bymonthday === -1) date = ymd(y, m, daysInMonth(y, m));
      else date = ymd(y, m, rule.bymonthday || sd);
      dates = date ? [date] : [];
    } else if (rule.freq === 'YEARLY') {
      const y = sy + k * interval;
      const month = rule.bymonth || sm;
      const date = rule.nth && rule.byday?.length === 1
        ? nthWeekday(y, month, WEEKDAYS.indexOf(rule.byday[0]), rule.nth)
        : ymd(y, month, rule.bymonthday || sd);
      dates = date ? [date] : [];
    }
    for (const date of dates) {
      const done = yield* emit(date);
      if (done) return;
    }
  }
}

// [from, to] 안의 회차 (여러 날 일정은 spanDays만큼 앞에서 시작한 회차도 포함)
export function occurrencesIn(rule, start, from, to, { exdates = [], spanDays = 0 } = {}) {
  const out = [];
  const lower = addDays(from, -spanDays);
  for (const o of occurrences(rule, start, { to, exdates })) {
    if (o.date >= lower) out.push(o);
  }
  return out;
}

// 마지막 회차 날짜 (계속 반복이면 null). 여러 날 일정이면 끝나는 날까지
export function lastOccurrenceDate(rule, start, { exdates = [], spanDays = 0 } = {}) {
  if (!rule) return addDays(start, spanDays);
  if (!rule.count && !rule.until) return null;
  let last = null;
  for (const o of occurrences(rule, start, { exdates: [] })) last = o.date;
  // 제외 날짜는 무시하고 규칙상 마지막 (단순·안전: 조회 범위가 조금 넓어질 뿐)
  void exdates;
  return last ? addDays(last, spanDays) : start;
}

// 이 날짜 앞에 있는 회차 수 (제외 날짜도 센다) — "이 일정 및 향후 수정"에서 남은 횟수 계산
export function countBefore(rule, start, date) {
  let n = 0;
  for (const o of occurrences(rule, start)) {
    if (o.date >= date) break;
    n += 1;
  }
  return n;
}

// 이 날짜가 규칙의 회차인지
export function isOccurrence(rule, start, date, exdates = []) {
  for (const o of occurrences(rule, start, { to: date, exdates })) if (o.date === date) return true;
  return false;
}

// ── 한국어 설명 ──
export function nthName(n) { return NTH_NAMES[n] ?? `${n}번째`; }
export function dotDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return `${y}.${m}.${d}`;
}
export function describeRule(rule, start) {
  if (!rule) return '반복 안 함';
  const iv = rule.interval || 1;
  const s = parseDate(start);
  let text;
  if (rule.freq === 'DAILY') text = iv === 1 ? '매일' : `${iv}일마다`;
  else if (rule.freq === 'WEEKLY') {
    const days = (rule.byday?.length ? rule.byday : [WEEKDAYS[s.getUTCDay()]]);
    const names = WEEKDAYS.filter((d) => days.includes(d)).map((d) => WEEKDAY_NAMES[WEEKDAYS.indexOf(d)]);
    text = `${iv === 1 ? '매주' : `${iv}주마다`} ${names.join('·')}요일`;
  } else if (rule.freq === 'MONTHLY') {
    const head = iv === 1 ? '매월' : `${iv}개월마다`;
    if (rule.nth && rule.byday?.length === 1) text = `${head} ${nthName(rule.nth)} 주 ${WEEKDAY_NAMES[WEEKDAYS.indexOf(rule.byday[0])]}요일`;
    else if (rule.bymonthday === -1) text = `${head} 마지막 날`;
    else if (rule.lunar) text = `${head} 음력 ${rule.bymonthday || solarToLunar(start)?.day || '?'}일`;
    else text = `${head} ${rule.bymonthday || s.getUTCDate()}일`;
  } else if (rule.lunar) {
    const l = solarToLunar(start);
    text = `${iv === 1 ? '매년' : `${iv}년마다`} 음력 ${rule.bymonth || l?.month || '?'}월 ${rule.bymonthday || l?.day || '?'}일`;
  } else if (rule.nth && rule.byday?.length === 1) {
    text = `${iv === 1 ? '매년' : `${iv}년마다`} ${rule.bymonth || s.getUTCMonth() + 1}월 ${nthName(rule.nth)} 주 ${WEEKDAY_NAMES[WEEKDAYS.indexOf(rule.byday[0])]}요일`;
  } else {
    text = `${iv === 1 ? '매년' : `${iv}년마다`} ${rule.bymonth || s.getUTCMonth() + 1}월 ${rule.bymonthday || s.getUTCDate()}일`;
  }
  if (rule.count) text += `, ${rule.count}회`;
  else if (rule.until) text += `, ${dotDate(rule.until)}까지`;
  else text += ', 계속 반복';
  return text;
}

// ── 알림 시각 ──
// remind_minutes: 회차 시작 몇 분 전 (종일 일정은 그날 0시 기준. -540 = 당일 오전 9시, 900 = 전날 오전 9시)
export const REMIND_CHOICES = {
  timed: [
    { value: 0, label: '일정 시작 시간' },
    { value: 5, label: '5분 전' },
    { value: 10, label: '10분 전' },
    { value: 15, label: '15분 전' },
    { value: 30, label: '30분 전' },
    { value: 60, label: '1시간 전' },
    { value: 120, label: '2시간 전' },
    { value: 1440, label: '1일 전' },
    { value: 2880, label: '2일 전' },
    { value: 10080, label: '1주 전' },
  ],
  allDay: [
    { value: -540, label: '당일 오전 9시' },
    { value: 0, label: '당일 0시' },
    { value: 900, label: '1일 전 오전 9시' },
    { value: 2340, label: '2일 전 오전 9시' },
    { value: 9540, label: '1주 전 오전 9시' },
  ],
};
export function remindLabel(minutes, allDay) {
  const list = allDay ? REMIND_CHOICES.allDay : REMIND_CHOICES.timed;
  const hit = list.find((c) => c.value === minutes);
  if (hit) return hit.label;
  if (minutes < 0) return `시작 ${-minutes}분 뒤`;
  if (minutes % 1440 === 0) return `${minutes / 1440}일 전`;
  if (minutes % 60 === 0) return `${minutes / 60}시간 전`;
  return `${minutes}분 전`;
}

// 일정(DB 줄)에서 [fromMs, toMs] 사이에 울릴 알림 → [{ at, date, minutes }]
// ev: { all_day, start_at, end_at, rrule, lunar, exdates, remind_minutes }
export function dueReminders(ev, fromMs, toMs) {
  const mins = (ev.remind_minutes ?? []).filter((m) => Number.isFinite(m));
  if (!mins.length) return [];
  const { date: start, time } = kstParts(ev.start_at);
  const t = ev.all_day ? '00:00' : time;
  const rule = parseRRule(ev.rrule, ev.lunar);
  const maxBefore = Math.max(...mins);
  const minBefore = Math.min(...mins);
  // 회차 시작이 [from + 최소, to + 최대] 안이어야 알림이 이 구간에 든다
  const lastDate = fmtDate(new Date(toMs + maxBefore * 60_000 + KST_MS));
  const firstDate = fmtDate(new Date(fromMs + Math.min(0, minBefore) * 60_000 + KST_MS - DAY_MS));
  const out = [];
  for (const o of occurrences(rule, start, { to: lastDate, exdates: ev.exdates ?? [] })) {
    if (o.date < firstDate) continue;
    const startMs = kstMs(o.date, t);
    for (const m of mins) {
      const at = startMs - m * 60_000;
      if (at > fromMs && at <= toMs) out.push({ at, date: o.date, minutes: m });
    }
  }
  return out;
}
