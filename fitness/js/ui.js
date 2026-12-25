// 화면 조각. h`…`는 넣는 값을 모두 안전한 글자로 바꾼다 (h로 만든 조각만 그대로)
import { DOW, dow } from './rules/dates.js';
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const put = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : v == null || v === false || v === true ? '' : esc(v));
export const h = (s, ...v) => new Raw(s.reduce((a, x, i) => a + x + (i < v.length ? put(v[i]) : ''), ''));

const I = {
  home: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', health: 'M3 12h4l2.5-6 4 12 2.5-6h5', workout: 'M3 9v6M6.5 6.5v11M17.5 6.5v11M21 9v6M6.5 12h11', history: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4M9 14h2M13 14h2', goals: 'M6 21V4M6 5h11l-2.5 3.5L17 12H6',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5c1-4 4-5.5 7.5-5.5s6.500 1.500 7.500 5.500', back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', go: 'M9 5l7 7-7 7', alert: 'M12 4 2.800 20h18.400zM12 10v4.500M12 17.300v.2', check: 'M5 12.500l4.500 4.500L19 7.500',
};
export const icon = (n, size = 22) => h`<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${I[n]}"/></svg>`;

export const TABS = [['home', '홈'], ['health', '건강'], ['workout', '운동'], ['history', '기록'], ['goals', '목표']];
/** 줄 하나: 이름, 값, 견주는 말. src = G(Garmin) · 계(앱이 계산) · 나(내가 적음) */
const SRC = { g: ['G', 'Garmin에서 옴'], c: ['계', '앱이 계산'], m: ['나', '내가 적음'] };
export const row = (src, label, value, note, cls = '') => h`<div class="row ${cls}"><span class="lab">${src ? h`<i class="src ${src}" title="${SRC[src][1]}">${SRC[src][0]}</i>` : ''}${label}${note ? h`<small>${note}</small>` : ''}</span><b class="val">${value ?? h`<span class="none">아직</span>`}</b></div>`;
export const card = (title, body, o = {}) => h`<section class="card ${o.cls ?? ''}">${title ? (o.to ? h`<a class="ct" href="#/${o.to}"><h2>${title}</h2>${icon('go', 18)}</a>` : h`<h2 class="ct">${title}</h2>`) : ''}${body}</section>`;
export const big = (kicker, title, body, actions) => h`<section class="now">${kicker ? h`<p class="kick">${kicker}</p>` : ''}<h2>${title}</h2>${body ? h`<p>${body}</p>` : ''}${actions ? h`<div class="acts">${actions}</div>` : ''}</section>`;
export const btn = (label, act, o = {}) => h`<button type="button" class="btn ${o.cls ?? ''}" data-act="${act}" ${o.v != null ? h`data-v="${o.v}"` : ''} ${o.off ? h`disabled` : ''}>${label}</button>`;
export const link = (label, to, cls = 'btn ghost') => h`<a class="${cls}" href="#/${to}">${label}</a>`;
export const note = (t, cls = '') => h`<p class="note ${cls}">${t}</p>`;
export const empty = (t) => h`<p class="emptyline">${t}</p>`;

export const at = (o, path) => path.split('.').reduce((a, k) => a?.[k], o);
export function setAt(o, path, v) { const ks = path.split('.'), last = ks.pop(); let t = o; for (const k of ks) t = t[k] ??= {}; t[last] = v; }
/** 고르기. opts: [[값, 이름], …]. multi면 여러 개, none은 "없음" 값 */
export function pick(draft, key, label, opts, o = {}) {
  const cur = at(draft, key), on = (v) => (o.multi ? (cur ?? []).includes(v) : cur === v);
  return h`<fieldset class="ask"><legend>${label}${o.req ? h`<em>꼭</em>` : ''}${o.hint ? h`<small>${o.hint}</small>` : ''}</legend><div class="chips ${o.cls ?? ''}" role="${o.multi ? 'group' : 'radiogroup'}">${opts.map(([v, t]) => h`<button type="button" id="${`p-${key}-${v}`}" class="chip" role="${o.multi ? 'checkbox' : 'radio'}" aria-checked="${on(v) ? 'true' : 'false'}" data-act="pick" data-k="${key}" data-v="${v}" data-t="${typeof v}" ${o.multi ? h`data-multi="1"` : ''} ${o.none ? h`data-none="${o.none}"` : ''}>${t}</button>`)}</div></fieldset>`;
}
/** 적는 칸 */
export function field(draft, key, label, o = {}) {
  const v = at(draft, key), id = `f-${key}`;
  return h`<div class="ask line"><label for="${id}">${label}${o.req ? h`<em>꼭</em>` : ''}${o.hint ? h`<small>${o.hint}</small>` : ''}</label><span class="inp"><input id="${id}" data-k="${key}" data-kind="${o.kind ?? 'text'}" type="${o.type ?? 'text'}" inputmode="${o.mode ?? (o.kind === 'num' ? 'decimal' : o.kind ? 'numeric' : 'text')}" value="${v == null ? '' : FMT[o.kind]?.(v) ?? v}" placeholder="${o.ph ?? ''}" autocomplete="off" ${o.err ? h`aria-invalid="true"` : ''}>${o.unit ? h`<span>${o.unit}</span>` : ''}</span></div>`;
}

// ── 읽는 모양
const p2 = (n) => String(n).padStart(2, '0');
export const hm = (min) => { const m = Math.round(min); return `${Math.floor(m / 60)}:${p2(m % 60)}`; };
export const hmText = (min) => { const m = Math.round(min), a = Math.floor(m / 60), b = m % 60; return a ? (b ? `${a}시간 ${b}분` : `${a}시간`) : `${b}분`; };
export const hms = (sec) => { const s = Math.round(sec), H = Math.floor(s / 3600), M = Math.floor(s % 3600 / 60); return H ? `${H}:${p2(M)}:${p2(s % 60)}` : `${M}:${p2(s % 60)}`; };
export const paceText = (s) => (s ? `${Math.floor(Math.round(s) / 60)}:${p2(Math.round(s) % 60)}` : null);
export const clock = (min) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${p2(Math.floor(m / 60))}:${p2(m % 60)}`; };
export const md = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
export const mdw = (d) => `${md(d)} (${DOW[dow(d)]})`;
export const when = (ms) => new Date(ms).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
export const n1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
export const kmText = (x) => (x == null ? null : `${n1(x)}km`);
// ── 적은 글자를 값으로: 시간은 "1:56:50"·"57:30"·"5730" 모두 받는다
export function toSec(t, short = false) {
  const s = String(t).trim(); if (!s) return null;
  let p = s.split(/[:\s시분초]+/).filter(Boolean).map(Number);
  if (p.length === 1 && /^\d{3,6}$/.test(s)) { const z = s.padStart(6, '0'); p = [z.slice(0, 2), z.slice(2, 4), z.slice(4)].map(Number); }
  if (p.some((x) => !Number.isFinite(x)) || p.length > 3) return undefined;
  if (p.length === 1) return short ? undefined : p[0] * 60;
  if (p.slice(1).some((x) => x > 59)) return undefined;
  return p.reduce((a, x) => a * 60 + x, 0);
}
export const toClock = (t) => { const m = /^(\d{1,2})\s*:?\s*(\d{2})$/.exec(String(t).trim()); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : String(t).trim() ? undefined : null; };
const FMT = { time: hms, clock, num: (v) => v };
export const PARSE = { text: (t) => t.trim() || null, num: (t) => { const s = t.trim().replace(',', '.'); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : undefined; }, time: (t) => toSec(t), clock: toClock };

// ── 그림: 선 하나와 평소 범위. points: [[날짜, 값]…]
export function lineChart({ points, band, goal, label, invert = false, fmt = (v) => n1(v), days }) {
  const p = points.filter(([, v]) => v != null);
  if (p.length < 2) return empty('그릴 값이 아직 모자라요.');
  const W = 320, H = 132, L = 8, R = 44, T = 12, B = 22, all = p.map((x) => x[1]).concat(band ?? [], goal ?? []), lo0 = Math.min(...all), hi0 = Math.max(...all), pad = (hi0 - lo0 || 1) * 0.12, lo = lo0 - pad, hi = hi0 + pad;
  const t0 = Date.parse(p[0][0]), t1 = Date.parse(p.at(-1)[0]), X = (d) => L + (Date.parse(d) - t0) / (t1 - t0 || 1) * (W - L - R), Y = (v) => T + (invert ? (v - lo) / (hi - lo) : 1 - (v - lo) / (hi - lo)) * (H - T - B), f = (n) => n.toFixed(1);
  const last = p.at(-1);
  return h`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${`${label}: ${md(p[0][0])} ${fmt(p[0][1])}에서 ${md(last[0])} ${fmt(last[1])}까지`}">${band ? h`<rect class="band" x="${L}" y="${f(Math.min(Y(band[0]), Y(band[1])))}" width="${W - L - R}" height="${f(Math.abs(Y(band[0]) - Y(band[1])))}"/>` : ''}${goal != null ? h`<line class="goal" x1="${L}" x2="${W - R}" y1="${f(Y(goal))}" y2="${f(Y(goal))}"/><text x="${W - R + 5}" y="${f(Y(goal) + 4)}">${fmt(goal)}</text>` : ''}<polyline points="${p.map(([d, v]) => `${f(X(d))},${f(Y(v))}`).join(' ')}"/><circle cx="${f(X(last[0]))}" cy="${f(Y(last[1]))}" r="4"/><text class="now-t" x="${W - R + 5}" y="${f(Math.max(12, Y(last[1]) - (goal != null && Math.abs(Y(goal) - Y(last[1])) < 13 ? 10 : -4)))}">${fmt(last[1])}</text><text x="${L}" y="${H - 5}">${md(p[0][0])}</text><text x="${W - R}" y="${H - 5}" text-anchor="end">${md(last[0])}</text></svg>`;
}
export function bars({ items, label }) { // items: [{ name, v, part }]
  const W = 320, H = 140, T = 18, B = 22, max = Math.max(1, ...items.map((x) => x.v)), w = W / items.length, Y = (v) => v / max * (H - T - B);
  return h`<svg class="chart bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="${`${label}: ${items.map((x) => `${x.name} ${Math.round(x.v)}`).join(', ')}`}">${items.map((x, i) => h`<rect x="${(i * w + w * 0.18).toFixed(1)}" y="${(H - B - Y(x.v)).toFixed(1)}" width="${(w * 0.64).toFixed(1)}" height="${Y(x.v).toFixed(1)}" rx="3"/><rect class="part" x="${(i * w + w * 0.18).toFixed(1)}" y="${(H - B - Y(x.part ?? 0)).toFixed(1)}" width="${(w * 0.64).toFixed(1)}" height="${Y(x.part ?? 0).toFixed(1)}" rx="3"/><text x="${(i * w + w / 2).toFixed(1)}" y="${(H - B - Y(x.v) - 5).toFixed(1)}" text-anchor="middle">${Math.round(x.v)}</text><text x="${(i * w + w / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle">${x.name}</text>`)}</svg>`;
}
