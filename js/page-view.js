// HTML 원문 글(content_format = 'page', DB 변경 R0025) 그리기 (2026-12-12 사용자 지시, 작업 로그 79장)
// 관리자가 붙여 넣은 HTML을 정화하지 않고 원본 모양 그대로 보여 준다. 대신 격리된 칸(sandbox iframe)에서 그린다:
//  - allow-same-origin을 주지 않는다 → 칸 안의 스크립트는 "이름 없는 출처"라 이 사이트의 로그인 정보(localStorage)·쿠키에 닿지 않는다
//    (그래서 칸 안에서 브라우저 저장소를 쓰는 기능 — 메모 저장 등 — 은 저장되지 않는다)
//  - 스크립트·폼·팝업(새 창 링크)은 허락한다 → 목록·단추·탭 같은 동작은 원본처럼 된다
//  - 위 창을 옮기는 것(top navigation)은 허락하지 않는다
// 높이: 칸 안에 넣은 짧은 스크립트가 내용 높이를 postMessage로 알려 주고, 이 모듈이 그 칸에서 온 알림만 받아 높이를 맞춘다
// 작은 값 저장 (2026-12-13, 작업 로그 84장, T육아 요청): 칸 안 스크립트는 저장소를 못 쓰므로 jbPageState.get/set/remove/all을 준다.
//  칸에서 온 요청만 받아 이 모듈이 바깥(사이트) localStorage의 "글마다 한 칸"(ttt-page-state:<글 번호>)에 대신 읽고 쓴다.
//  그 글의 값만 다루고(다른 글·로그인 정보에는 닿지 않음), 이름·크기를 제한한다. 값은 그 기기 브라우저에만 남는다(다른 기기·사람과 나누지 않음)

export const PAGE_SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals';
const MSG = 'jb-page-height';
const MAX_HEIGHT = 60000;
const STATE_MSG = 'jb-page-state';
export const PAGE_STATE_LIMITS = { keys: 200, value: 2000, total: 20000 };
const STATE_KEY_RE = /^[A-Za-z0-9_.:-]{1,64}$/;

// 저장 요청 처리 (DOM 없음, 시험에서 부른다): store = 지금 값 객체 → { store: 새 값(바뀌지 않으면 같은 객체), result, error }
export function pageStateApply(store, req) {
  const cur = store && typeof store === 'object' ? store : {};
  const op = req?.op;
  if (op === 'all') return { store: cur, result: { ...cur } };
  const key = req?.key;
  if (typeof key !== 'string' || !STATE_KEY_RE.test(key)) return { store: cur, error: '이름은 영문·숫자·_.:- 1~64자예요.' };
  if (op === 'get') return { store: cur, result: Object.prototype.hasOwnProperty.call(cur, key) ? cur[key] : null };
  if (op === 'remove') { const next = { ...cur }; delete next[key]; return { store: next, result: true }; }
  if (op === 'set') {
    if (typeof req.value !== 'string') return { store: cur, error: '값은 글자로만 저장할 수 있어요.' };
    if (req.value.length > PAGE_STATE_LIMITS.value) return { store: cur, error: `값은 ${PAGE_STATE_LIMITS.value}자까지예요.` };
    const next = { ...cur, [key]: req.value };
    if (Object.keys(next).length > PAGE_STATE_LIMITS.keys) return { store: cur, error: `값은 ${PAGE_STATE_LIMITS.keys}개까지예요.` };
    if (JSON.stringify(next).length > PAGE_STATE_LIMITS.total) return { store: cur, error: `글 하나에 ${PAGE_STATE_LIMITS.total}자까지 저장할 수 있어요.` };
    return { store: next, result: true };
  }
  return { store: cur, error: '모르는 요청이에요.' };
}

// 칸 안에 넣을 도우미: 높이 알리기 + 바깥 주소 링크는 새 창으로 (칸 안에서 다른 사이트로 바뀌지 않게)
const HELPER = `<script>(function(){
  // 문서 전체(scrollHeight)는 칸 높이보다 작아지지 않아 칸이 줄지 않는다 → 본문(body)의 실제 높이 + 위아래 여백으로 잰다
  function h(){ var b=document.body; if (!b) return; var cs=getComputedStyle(b), r=b.getBoundingClientRect();
    var v=Math.ceil(Math.max(r.bottom + window.scrollY, r.height) + (parseFloat(cs.marginBottom) || 0));
    try { parent.postMessage({ type: '${MSG}', height: v }, '*'); } catch (e) {} }
  addEventListener('load', h); addEventListener('resize', h);
  try { new ResizeObserver(h).observe(document.documentElement); } catch (e) { setInterval(h, 1000); }
  document.addEventListener('click', function(e){
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return; var href = a.getAttribute('href') || '';
    if (/^(https?:)?\\/\\//i.test(href) && !a.target) a.target = '_blank';
  }, true);
  setTimeout(h, 0);
  // 작은 값 저장: jbPageState.get(이름) / set(이름, 글자) / remove(이름) / all() → Promise
  var seq = 0, wait = {};
  addEventListener('message', function(e){
    var d = e.data; if (e.source !== parent || !d || d.type !== '${STATE_MSG}-reply' || !wait[d.id]) return;
    var w = wait[d.id]; delete wait[d.id];
    if (d.error) w[1](new Error(d.error)); else w[0](d.result);
  });
  function call(op, key, value){ return new Promise(function(ok, no){
    var id = ++seq; wait[id] = [ok, no];
    try { parent.postMessage({ type: '${STATE_MSG}', id: id, op: op, key: key, value: value }, '*'); } catch (e) { delete wait[id]; no(e); }
    setTimeout(function(){ if (wait[id]) { delete wait[id]; no(new Error('저장소가 답하지 않아요.')); } }, 5000);
  }); }
  window.jbPageState = {
    get: function(k){ return call('get', k); }, set: function(k, v){ return call('set', k, v); },
    remove: function(k){ return call('remove', k); }, all: function(){ return call('all'); }
  };
})();</` + `script>`;

// 붙여 넣은 HTML → 칸에 넣을 문서 (머리에 charset·viewport·도우미)
export function pageSrcdoc(html) {
  const s = String(html ?? '');
  // 도우미는 머리(head) 맨 앞에 넣는다 → 글 본문의 스크립트가 처음부터 jbPageState를 쓸 수 있다
  const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${HELPER}`;
  let doc;
  if (/<head[^>]*>/i.test(s)) doc = s.replace(/<head[^>]*>/i, (m) => m + head);
  else if (/<html[^>]*>/i.test(s)) doc = s.replace(/<html[^>]*>/i, (m) => `${m}<head>${head}</head>`);
  else doc = `<!doctype html><html><head>${head}</head><body>${s}</body></html>`;
  return doc;
}

// 붙여 넣은 HTML의 <title> 글자 (글 제목으로 쓰려고). 없으면 ''
export function pageTitle(html) {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''));
  if (!m) return '';
  const t = m[1].replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return t.replace(/\s+/g, ' ').trim();
}

// mount 안에 HTML 글 칸을 그린다. 돌려준 함수를 부르면 알림 듣기를 멈춘다
// stateId: 글 번호 — 있으면 jbPageState 값을 localStorage ttt-page-state:<글 번호>에 남기고, 없으면(미리 보기) 이 화면에서만 기억한다
export function mountPage(mount, html, { title = 'HTML 글', stateId = null } = {}) {
  const frame = document.createElement('iframe');
  frame.className = 'jb-page-frame';
  frame.setAttribute('sandbox', PAGE_SANDBOX);
  frame.setAttribute('title', title);
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.style.height = '480px';
  frame.srcdoc = pageSrcdoc(html);
  const storeKey = stateId != null && /^\d+$/.test(String(stateId)) ? `ttt-page-state:${stateId}` : null;
  let memory = {};
  const load = () => {
    if (!storeKey) return memory;
    try { const v = JSON.parse(localStorage.getItem(storeKey) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
  };
  const save = (v) => {
    if (!storeKey) { memory = v; return true; }
    try {
      if (Object.keys(v).length) localStorage.setItem(storeKey, JSON.stringify(v)); else localStorage.removeItem(storeKey);
      return true;
    } catch { return false; }
  };
  const onMessage = (e) => {
    if (e.source !== frame.contentWindow) return;
    if (e.data?.type === STATE_MSG) {
      const before = load();
      const out = pageStateApply(before, e.data);
      let error = out.error;
      if (!error && out.store !== before && !save(out.store)) error = '이 브라우저에 저장할 수 없어요.';
      const reply = { type: `${STATE_MSG}-reply`, id: e.data.id, ...(error ? { error } : { result: out.result }) };
      try { frame.contentWindow.postMessage(reply, '*'); } catch { /* 칸이 사라짐 */ }
      return;
    }
    if (e.data?.type !== MSG) return;
    const h = Math.round(Number(e.data.height));
    if (Number.isFinite(h) && h > 0) frame.style.height = `${Math.min(h, MAX_HEIGHT)}px`;
  };
  window.addEventListener('message', onMessage);
  mount.replaceChildren(frame);
  return () => window.removeEventListener('message', onMessage);
}
