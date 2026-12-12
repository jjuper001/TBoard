// HTML 원문 글(content_format = 'page', DB 변경 R0025) 그리기 (2026-12-12 사용자 지시, 작업 로그 79장)
// 관리자가 붙여 넣은 HTML을 정화하지 않고 원본 모양 그대로 보여 준다. 대신 격리된 칸(sandbox iframe)에서 그린다:
//  - allow-same-origin을 주지 않는다 → 칸 안의 스크립트는 "이름 없는 출처"라 이 사이트의 로그인 정보(localStorage)·쿠키에 닿지 않는다
//    (그래서 칸 안에서 브라우저 저장소를 쓰는 기능 — 메모 저장 등 — 은 저장되지 않는다)
//  - 스크립트·폼·팝업(새 창 링크)은 허락한다 → 목록·단추·탭 같은 동작은 원본처럼 된다
//  - 위 창을 옮기는 것(top navigation)은 허락하지 않는다
// 높이: 칸 안에 넣은 짧은 스크립트가 내용 높이를 postMessage로 알려 주고, 이 모듈이 그 칸에서 온 알림만 받아 높이를 맞춘다

export const PAGE_SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals';
const MSG = 'jb-page-height';
const MAX_HEIGHT = 60000;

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
})();</` + `script>`;

// 붙여 넣은 HTML → 칸에 넣을 문서 (머리에 charset·viewport, 끝에 도우미)
export function pageSrcdoc(html) {
  const s = String(html ?? '');
  const head = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">';
  let doc;
  if (/<head[^>]*>/i.test(s)) doc = s.replace(/<head[^>]*>/i, (m) => m + head);
  else if (/<html[^>]*>/i.test(s)) doc = s.replace(/<html[^>]*>/i, (m) => `${m}<head>${head}</head>`);
  else doc = `<!doctype html><html><head>${head}</head><body>${s}</body></html>`;
  return /<\/body>/i.test(doc) ? doc.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${HELPER}</body>`) : doc + HELPER;
}

// 붙여 넣은 HTML의 <title> 글자 (글 제목으로 쓰려고). 없으면 ''
export function pageTitle(html) {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''));
  if (!m) return '';
  const t = m[1].replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  return t.replace(/\s+/g, ' ').trim();
}

// mount 안에 HTML 글 칸을 그린다. 돌려준 함수를 부르면 알림 듣기를 멈춘다
export function mountPage(mount, html, { title = 'HTML 글' } = {}) {
  const frame = document.createElement('iframe');
  frame.className = 'jb-page-frame';
  frame.setAttribute('sandbox', PAGE_SANDBOX);
  frame.setAttribute('title', title);
  frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.style.height = '480px';
  frame.srcdoc = pageSrcdoc(html);
  const onMessage = (e) => {
    if (e.source !== frame.contentWindow || e.data?.type !== MSG) return;
    const h = Math.round(Number(e.data.height));
    if (Number.isFinite(h) && h > 0) frame.style.height = `${Math.min(h, MAX_HEIGHT)}px`;
  };
  window.addEventListener('message', onMessage);
  mount.replaceChildren(frame);
  return () => window.removeEventListener('message', onMessage);
}
