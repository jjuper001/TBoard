// 문서를 보고 뒤로 가기를 눌러도 앱이 꺼지지 않고 목록으로 가게 (2026-12-22 사용자 신고 "자료를 보고 뒤로 가기를 누르면 앱이 종료")
// 1) 설치한 앱(안드로이드)에서는 HTML 문서를 새 창이 아니라 같은 창에서 연다. 새 창은 앞 방문 기록이 없어 뒤로 가기가 앱을 끈다
// 2) 문서 보기 주소로 바로 들어왔거나 로그인을 거쳐 온 경우에는 그 아래에 목록 방문 기록을 하나 넣는다
// 3) 목록으로 돌아오면 누르기 전 스크롤 위치를 되살린다
const SCROLL_KEY = 'jb-doc-scroll';
let prevHash = null; // 바로 앞 화면의 주소 (null = 방금 켰다)
let behindIsList = false; // 지금 문서의 앞 방문 기록이 그 게시판 목록인지
let watcher = null;
let replaced = false; // 문서 속 링크로 방문 기록을 바꿔치기해 온 것인지

const dropWatcher = () => { watcher?.destroy?.(); watcher = null; };
globalThis.window?.addEventListener('hashchange', (e) => {
  try { prevHash = new URL(e.oldURL).hash; } catch { prevHash = ''; }
  dropWatcher();
});

// 설치한 앱(안드로이드)인지. 아이폰은 뒤로 가기 단추가 없어 지금처럼 새 창("완료" 단추가 있는 창)으로 둔다
export function opensInSameWindow(win = globalThis.window) {
  if (!/Android/i.test(win?.navigator?.userAgent ?? '')) return false;
  return ['standalone', 'minimal-ui'].some((mode) => Boolean(win.matchMedia?.(`(display-mode: ${mode})`).matches));
}

// 문서 속 다른 문서 링크: 방문 기록을 바꿔치기해 뒤로 가기 한 번이면 목록
export function replaceDoc(href) {
  replaced = true;
  location.replace(href);
}

// 문서 보기 화면의 앞 방문 기록 정리. prev(앞 화면 주소)가 없거나 로그인·가입 화면이면 목록을 넣어야 한다
export function docEntryPlan(state, prev, listHash, wasBehindList, wasReplaced = false) {
  if (state?.docEntry) return { insert: false, behindIsList: Boolean(state.behindIsList), inserted: Boolean(state.inserted) };
  if (prev === null || /^#\/(login|signup)\b/.test(prev)) return { insert: true, behindIsList: true, inserted: true };
  const [path, query = ''] = prev.split('?');
  const samePlace = path === listHash;
  const q = new URLSearchParams(query);
  const fromDoc = samePlace && (q.has('file') || q.has('read')); // 바꿔치기가 아니면 앞 기록은 그 문서다
  return { insert: false, behindIsList: samePlace && (!fromDoc || (wasReplaced && wasBehindList)), inserted: false };
}

// 문서 보기 화면을 그릴 때마다. onBack: 방문 기록 없이도 안드로이드 뒤로 가기를 받았을 때 (true를 주면 다시 기다린다)
export function arrangeDocBack(listHash, onBack) {
  const plan = docEntryPlan(history.state, prevHash, listHash, behindIsList, replaced);
  replaced = false;
  behindIsList = plan.behindIsList;
  const mark = { docEntry: true, behindIsList: plan.behindIsList, inserted: plan.inserted };
  try {
    if (plan.insert) {
      const here = location.href;
      history.replaceState(null, '', listHash);
      history.pushState(mark, '', here);
    } else {
      history.replaceState({ ...history.state, ...mark }, '', location.href);
    }
  } catch { return; }
  // 크롬은 화면을 한 번도 누르지 않고 넣은 방문 기록을 뒤로 가기에서 건너뛴다 → CloseWatcher로 첫 뒤로 가기를 직접 받는다
  if (plan.inserted && !watcher && /Android/i.test(navigator.userAgent) && window.CloseWatcher) arm(onBack);
}

function arm(onBack) {
  try {
    watcher = new window.CloseWatcher();
    watcher.onclose = () => {
      watcher = null;
      if (onBack?.()) arm(onBack); else history.back();
    };
  } catch { watcher = null; }
}

// "‹ 게시판" 단추: 앞 기록이 목록이면 뒤로 가기, 아니면 목록 주소로
export function goDocList(listHash) {
  if (history.state?.docEntry && history.state.behindIsList) history.back();
  else location.hash = listHash;
}

export function rememberDocScroll() {
  try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ hash: location.hash, y: window.scrollY })); } catch { /* 무시 */ }
}

// 화면을 그린 뒤: 문서를 누르기 전 그 목록이면 그때 위치, 아니면 0. 문서 보기 화면을 거치는 동안은 남겨 둔다
export function takeDocScroll(hash = location.hash) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? 'null');
    if (!saved) return 0;
    if (saved.hash === hash) { sessionStorage.removeItem(SCROLL_KEY); return Number(saved.y) || 0; }
    if (!/[?&](file|read)=/.test(hash)) sessionStorage.removeItem(SCROLL_KEY);
  } catch { /* 무시 */ }
  return 0;
}
