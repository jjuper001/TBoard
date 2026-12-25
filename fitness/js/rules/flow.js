// 흐름 읽기와 목표 (기획서 계산 규칙 4·7, 목표 탭)
import { addDays, diffDays, mean, sd } from './dates.js';
const window = (nights, end, n, key) => { const o = []; for (let i = 0; i < n; i++) { const v = nights[addDays(end, -i)]?.[key]; if (v != null) o.push(v); } return o; };
/** 지금·지난달·석 달 전의 28일 평균 (7일치도 없으면 비움) */
export function three(nights, day, key) {
  const at = (back) => { const w = window(nights, addDays(day, -back), 28, key); return w.length >= 7 ? mean(w) : null; };
  return { now: at(0), month: at(30), quarter: at(91) };
}
export const trend = (t, step) => (t.now == null || t.quarter == null ? null : t.now - t.quarter >= step ? 'up' : t.now - t.quarter <= -step ? 'down' : 'flat');
/** HRV가 천천히 내려가는 중인가: 28일 평균이 90일 평균보다 하룻밤 표준편차의 4분의 3만큼 낮음 */
export function hrvSinking(nights, day) { const a = window(nights, day, 28, 'hrv'), b = window(nights, day, 90, 'hrv'); return a.length >= 21 && b.length >= 60 ? mean(a) < mean(b) - 0.75 * sd(b) : null; }
/** 7일 동안 잠든 시각의 폭(분). bed = 자정 기준 분(전날 저녁이면 음수) */
export function bedSpread(nights, day) { const b = window(nights, day, 7, 'bed'); return b.length >= 5 ? Math.max(...b) - Math.min(...b) : null; }

/** 체중 흐름: 28일이 모이면 기울기로 판정. 오차는 28일 ±350kcal, 42일 ±190, 56일 ±125쯤 */
export function weightTrend(weights, day) { // weights: { day: kg }
  const span = (n) => Object.entries(weights).filter(([d]) => d <= day && diffDays(day, d) < n).map(([d, k]) => [diffDays(d, day), k]);
  const got = span(28);
  if (got.length < 28) return { n: got.length, need: 28, ready: false };
  const n = [56, 42, 28].find((k) => span(k).length === k), p = span(n), mx = mean(p.map((x) => x[0])), my = mean(p.map((x) => x[1]));
  const slope = p.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0) / p.reduce((a, [x]) => a + (x - mx) ** 2, 0);
  const kcal = slope * 7700, err = 350 * (28 / n) ** 1.5;
  return { n, need: 28, ready: true, perWeek: slope * 7, kcal: Math.round(kcal), err: Math.round(err), state: Math.abs(kcal) <= err ? 'even' : kcal > 0 ? 'more' : 'less' };
}

/** VDOT: 거리(m)와 시간(분)에서 (Daniels·Gilbert 공식) */
export function vdot(m, min) {
  const v = m / min, cost = -4.6 + 0.182258 * v + 0.000104 * v * v;
  return cost / (0.8 + 0.1894393 * Math.exp(-0.012778 * min) + 0.2989558 * Math.exp(-0.1932605 * min));
}
/** 역치 페이스(초/km): VDOT의 88% */
export function thresholdPace(vd) { const c = vd * 0.88 + 4.6; return 60000 / ((-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * c)) / (2 * 0.000104)); }

export const HALF_M = 21097.5, FULL_M = 42195;
/** 지금 뛰면(초): 하프 × 2.085(지수 1.06) ~ × 2.19. 하프가 없으면 10km에서 하프를 구한다 */
export function predictFull({ halfSec, tenSec }) {
  const h = halfSec || (tenSec ? tenSec * (HALF_M / 10000) ** 1.06 : null);
  return h ? { from: halfSec ? '하프' : '10km', lo: h * 2 ** 1.06, hi: h * 2.19 } : null;
}
/** 하프 기록으로 목표 정하기. 목표 4시간(서브4)의 1:50·1:55를 목표 시간에 맞춰 늘이고 줄인다 */
export function halfGate(goalSec) { const k = goalSec / (239 * 60), r = (m) => Math.round(m * k) * 60; return { go: r(110), maybe: r(115) }; }
export function halfVerdict(halfSec, goalSec) { if (!halfSec) return null; const g = halfGate(goalSec); return halfSec <= g.go ? 'go' : halfSec <= g.maybe ? 'maybe' : 'lower'; }

/** 덜 먹는 신호 */
export const fuelCount = (m) => (m?.fuel ? Object.values(m.fuel).filter((v) => v === 'yes').length : 0);
