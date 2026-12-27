// 대시보드 그림. 색은 이름표와 함께만 쓰고, 막대·점을 누르면 위의 글자가 그 값으로 바뀐다(app.js의 [data-tip])
import { h, empty, md, mdw } from '../ui.js';
const W = 320, f = (x) => x.toFixed(1);
/** 카드 안의 작은 흐름 */
export function spark(pts, bar, bridge) {
  const v = pts.map((p) => p.v), ok = v.filter((x) => x != null); if (ok.length < 2) return h`<svg class="spark" viewBox="0 0 120 30" aria-hidden="true"></svg>`;
  const lo = bar ? 0 : Math.min(...ok), hi = Math.max(...ok), Y = (x) => 27 - (x - lo) / (hi - lo || 1) * 23, w = 120 / v.length, X = (i) => i * w + w / 2, last = v.findLastIndex((x) => x != null);
  if (bar) return h`<svg class="spark" viewBox="0 0 120 30" aria-hidden="true">${v.map((x, i) => (x == null ? '' : h`<rect class="${i === last ? 'on' : ''}" x="${f(i * w + 1)}" y="${f(Y(x))}" width="${f(w - 2)}" height="${f(Math.max(1, 28 - Y(x)))}" rx="1.5"/>`))}</svg>`;
  return h`<svg class="spark" viewBox="0 0 120 30" aria-hidden="true">${segs(v, bridge).map((s) => h`<polyline points="${s.map((i) => `${f(X(i))},${f(Y(v[i]))}`).join(' ')}"/>`)}<circle cx="${f(X(last))}" cy="${f(Y(v[last]))}" r="3"/></svg>`;
}
/** 빈 날이 있으면 선을 잇지 않는다. bridge: 체중처럼 띄엄띄엄 재는 값은 잰 날끼리 잇는다 */
function segs(v, bridge) { if (bridge) return [v.map((x, i) => (x == null ? null : i)).filter((i) => i != null)]; const o = []; let c = []; v.forEach((x, i) => { if (x != null) c.push(i); else if (c.length) { o.push(c); c = []; } }); if (c.length) o.push(c); return o; }
const plot = (read, svg) => h`<div class="plot"><p class="read" aria-live="polite">${read}</p>${svg}</div>`;
/** 기간 그래프. o: { type, fmt(단위 포함), goal, band:[[lo,hi]…점마다], label, week, bridge } */
export function chart(pts, o) {
  const v = pts.map((p) => p.v), ok = v.filter((x) => x != null); if (ok.length < (o.type === 'bar' ? 1 : 2)) return empty('이 기간에는 그릴 값이 모자라요.');
  const H = 150, T = 10, B = 22, bandV = (o.band ?? []).filter(Boolean).flat(), all = [...ok, ...(o.goal ? [o.goal] : []), ...bandV], bar = o.type === 'bar', hi0 = Math.max(...all), lo0 = bar ? 0 : Math.min(...all), pad = (hi0 - lo0 || Math.abs(hi0) * 0.1 || 1) * 0.1, lo = bar ? 0 : lo0 - pad, hi = hi0 + pad, w = W / v.length, X = (i) => i * w + w / 2, Y = (x) => T + (1 - (x - lo) / (hi - lo)) * (H - T - B), last = v.findLastIndex((x) => x != null), name = (p) => (o.week ? `${md(p.d)}부터 한 주` : mdw(p.d)), tip = (i) => `${name(pts[i])} ${v[i] == null ? '기록 없음' : o.fmt(v[i])}`;
  const b = o.band?.map((x, i) => (x ? [i, ...x] : null)).filter(Boolean) ?? [];
  return plot(tip(last), h`<svg class="chart dash" viewBox="0 0 ${W} ${H}" role="img" aria-label="${`${o.label}: ${name(pts[0])}부터 ${name(pts.at(-1))}까지, 마지막 값 ${o.fmt(v[last])}`}"><line class="base" x1="0" x2="${W}" y1="${H - B}" y2="${H - B}"/>
  ${b.length > 1 ? h`<polygon class="band" points="${[...b.map(([i, , y]) => `${f(X(i))},${f(Y(y))}`), ...b.reverse().map(([i, y]) => `${f(X(i))},${f(Y(y))}`)].join(' ')}"/>` : ''}
  ${bar ? v.map((x, i) => (x == null ? '' : h`<rect x="${f(i * w + Math.min(1, w * 0.1))}" width="${f(Math.min(26, w - Math.min(2, w * 0.2)))}" y="${f(Y(x))}" height="${f(Math.max(0.5, H - B - Y(x)))}" rx="${f(Math.min(3, w / 4))}"/>`)) : h`${segs(v, o.bridge).map((s) => (s.length > 1 ? h`<polyline points="${s.map((i) => `${f(X(i))},${f(Y(v[i]))}`).join(' ')}"/>` : h`<circle cx="${f(X(s[0]))}" cy="${f(Y(v[s[0]]))}" r="2.5"/>`))}<circle cx="${f(X(last))}" cy="${f(Y(v[last]))}" r="4"/>`}
  ${o.goal ? h`<line class="goal" x1="0" x2="${W}" y1="${f(Y(o.goal))}" y2="${f(Y(o.goal))}"/><text x="${W}" y="${f(Y(o.goal) - 4)}" text-anchor="end">목표 ${o.fmt(o.goal)}</text>` : ''}
  <text x="0" y="${H - 6}">${md(pts[0].d)}</text><text x="${W}" y="${H - 6}" text-anchor="end">${md(pts.at(-1).d)}</text>${v.map((x, i) => h`<rect class="hit" x="${f(i * w)}" y="0" width="${f(w)}" height="${H - B}" data-tip="${tip(i)}"/>`)}</svg>`);
}
/** 쌓은 막대. rows: [{d, v:[…]}], names: 갈래 이름 */
export function stacked(rows, names, o) {
  const H = 150, T = 8, B = 22, max = Math.max(1, ...rows.map((r) => (r.v ?? []).reduce((a, x) => a + (x ?? 0), 0))), w = W / rows.length, S = (x) => x / max * (H - T - B), text = (r) => `${mdw(r.d)} ${r.v ? names.map((n, i) => `${n} ${o.fmt(r.v[i] ?? 0)}`).join(', ') : '기록 없음'}`, last = rows.findLast((r) => r.v);
  if (!last) return empty('이 기간에는 그릴 값이 모자라요.');
  return h`${plot(text(last), h`<svg class="chart dash" viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.label}">${rows.map((r, i) => { let y = H - B; return r.v ? r.v.map((x, k) => { const t = S(x ?? 0); y -= t; return t > 0.5 ? h`<rect class="s${k}" x="${f(i * w + 1)}" width="${f(Math.min(26, w - 2))}" y="${f(y + 1)}" height="${f(Math.max(0.5, t - 1))}" rx="1.5"/>` : ''; }) : ''; })}<line class="base" x1="0" x2="${W}" y1="${H - B}" y2="${H - B}"/><text x="0" y="${H - 6}">${md(rows[0].d)}</text><text x="${W}" y="${H - 6}" text-anchor="end">${md(rows.at(-1).d)}</text>${rows.map((r, i) => h`<rect class="hit" x="${f(i * w)}" y="0" width="${f(w)}" height="${H - B}" data-tip="${text(r)}"/>`)}</svg>`)}${legend(names)}`;
}
export const legend = (names) => h`<p class="keys lg">${names.map((n, i) => h`<span><u class="s${i}"></u>${n}</span>`)}</p>`;
/** 가로 막대 하나씩: [[이름, 값, 글자]] */
export const hbars = (l) => { const max = Math.max(1, ...l.map((x) => x[1] ?? 0)); return h`<ul class="hb">${l.map(([n, v, t]) => h`<li><span>${n}</span><i><b style="width:${f((v ?? 0) / max * 100)}%"></b></i><em>${t}</em></li>`)}</ul>`; };
/** 하루 곡선: [[자정부터 분, 값]] */
export function dayCurve(pts, o) {
  if (pts.length < 2) return empty('이날의 곡선이 아직 없어요.');
  const H = 140, T = 8, B = 22, ys = pts.map((p) => p[1]), lo = Math.min(...ys) - 3, hi = Math.max(...ys) + 3, X = (m) => m / 1440 * W, Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B), t = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, lines = [[pts[0]]]; for (let i = 1; i < pts.length; i++) (pts[i][0] - pts[i - 1][0] > (o.gap ?? 30) ? lines[lines.push([]) - 1] : lines.at(-1)).push(pts[i]);
  const hits = Array.from({ length: 48 }, (_, i) => { const l = pts.filter((p) => p[0] >= i * 30 && p[0] < i * 30 + 30); return l.length ? `${t(i * 30)}쯤 ${Math.round(l.reduce((a, p) => a + p[1], 0) / l.length)}` : `${t(i * 30)}쯤 기록 없음`; }), mx = pts.reduce((a, p) => (p[1] > a[1] ? p : a)), mn = pts.reduce((a, p) => (p[1] < a[1] ? p : a));
  return plot(`가장 높음 ${mx[1]} (${t(mx[0])}), 가장 낮음 ${mn[1]} (${t(mn[0])})`, h`<svg class="chart dash thin" viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.label}"><line class="base" x1="0" x2="${W}" y1="${H - B}" y2="${H - B}"/>${lines.map((l) => h`<polyline points="${l.map((p) => `${f(X(p[0]))},${f(Y(p[1]))}`).join(' ')}"/>`)}${[0, 6, 12, 18, 24].map((x) => h`<text x="${f(X(x * 60))}" y="${H - 6}" text-anchor="${x === 0 ? 'start' : x === 24 ? 'end' : 'middle'}">${x}시</text>`)}${hits.map((x, i) => h`<rect class="hit" x="${f(i * W / 48)}" y="0" width="${f(W / 48)}" height="${H - B}" data-tip="${x}"/>`)}</svg>`);
}
