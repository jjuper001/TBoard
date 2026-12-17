// 종합 게시판 캘린더 규칙 (2026-12-17 사용자 요청, 기획 v1.8). DOM 없음 — 시험에서도 import
// 종합 게시판 아래 캘린더 게시판의 일정을 한 달력에 모으고, 게시판마다 색을 준다.

// 색 8가지 (기획 v1.8 2-C-3): 1번은 J-Board 바다 파랑, 일요일·공휴일 빨강과 겹치지 않게 빨강 대신 분홍. 흰 글자 막대용 밝은 화면 색
export const CAL_COLORS = ['#2474c4', '#d55e00', '#1b8a5a', '#c2478a', '#8a6d00', '#6a4fb3', '#0f8b9c', '#5b6770'];
// 어두운 화면(밤바다, 아직 없음 — `:root[data-theme="dark"]`가 생기면 css가 이 값을 쓴다): 같은 순서, 어두운 바탕에서 보이게 밝힘 (막대 글자는 어두운 색)
export const CAL_COLORS_DARK = ['#6fb1f0', '#f0985a', '#5fcf9a', '#ef86bd', '#d9b94a', '#a995ee', '#5fd0e0', '#aab4bd'];

// 하위 캘린더 [{slug}] → { slug: 색 } (목록 순서대로, 8개를 넘으면 처음부터 다시)
export function assignColors(boards, palette = CAL_COLORS) {
  const out = {};
  boards.forEach((b, i) => { out[b.slug] = palette[i % palette.length]; });
  return out;
}

// 끈 게시판 모음을 바꾼다 (원래 모음은 그대로, 새 Set을 준다). 마지막 하나를 끄면 아무것도 안 보이므로 허용하지 않는다
export function toggleHidden(hidden, slug, all) {
  const next = new Set(hidden);
  if (next.has(slug)) { next.delete(slug); return next; }
  const shown = all.filter((s) => !next.has(s));
  if (shown.length <= 1 && shown.includes(slug)) return next; // 마지막 하나는 끄지 않는다
  next.add(slug);
  return next;
}

// 모두 켠다 ("모두 보기")
export const showAll = () => new Set();

// 지금 없는 게시판(지워짐·못 봄)은 끈 목록에서 뺀다
export function cleanHidden(hidden, all) {
  return new Set([...hidden].filter((s) => all.includes(s)));
}

const KEY = (slug) => `ttt-cal-hide:${slug}`;
export function loadHidden(slug, all, storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem(KEY(slug)) ?? '[]');
    const hidden = cleanHidden(new Set(Array.isArray(raw) ? raw : []), all);
    return hidden.size >= all.length ? new Set() : hidden; // 모두 꺼져 있으면 모두 켠다
  } catch { return new Set(); }
}
export function saveHidden(slug, hidden, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY(slug), JSON.stringify([...hidden])); } catch { /* 저장 못 해도 화면은 동작 */ }
}

// 일정 쓰기 대상: 하위 캘린더 중 이 사람이 글을 쓸 수 있는 것만 ([{slug}] 두 목록의 교집합, 원래 순서)
export function writableTargets(calendars, writable) {
  const ok = new Set(writable.map((b) => b.slug));
  return calendars.filter((b) => ok.has(b.slug));
}
// 쓰기 대상 기본값: 마지막에 쓴 곳(기기에 기억)이 아직 고를 수 있으면 그곳, 아니면 첫 번째
const LAST_KEY = (agg) => `ttt-cal-last:${agg}`;
export function defaultTarget(agg, targets, storage = globalThis.localStorage) {
  let last = null;
  try { last = storage?.getItem(LAST_KEY(agg)); } catch { /* 없음 */ }
  return targets.find((b) => b.slug === last)?.slug ?? targets[0]?.slug ?? null;
}
export function rememberTarget(agg, slug, storage = globalThis.localStorage) {
  try { storage?.setItem(LAST_KEY(agg), slug); } catch { /* 저장 못 해도 됨 */ }
}
