// 본문 HTML 정화 규칙 (편집기로 쓴 글을 보여 주기 전에 반드시 거친다)
// - 누구나 API로 아무 HTML이나 저장할 수 있으므로 "보여 줄 때" 정화하는 것이 보안의 기준선이다 (저장할 때도 한 번 더 한다)
// - DOMPurify 인스턴스를 밖에서 받는다 → 브라우저(window)와 테스트(jsdom)가 같은 규칙을 쓴다
// - style 속성과 class는 모두 버린다. 색·콜아웃 같은 꾸밈은 정해진 data-* 값으로만 표현하고 CSS가 그린다
//
// 허용 범위 (사용자 결정·임시작업자 추천안 2026-12-01)
//   링크   : http(s)·mailto, 그리고 사이트 안 글·게시판 주소(#/post/12, #/board/free)만
//   iframe : 유튜브 embed(youtube.com / youtube-nocookie.com)만
//   img    : 이 사이트의 Supabase Storage 공개 버킷(tboard-images) 주소만.
//            바깥 주소 그림을 막는 이유: 글을 보는 사람의 접속 주소가 바깥 서버에 남는 것(추적 그림)과 남의 서버 그림 끌어다 쓰기를 막기 위해

export const IMAGE_BUCKET = 'tboard-images';

// 글자색·배경색 이름 (Notion과 같은 9가지). 실제 색은 css/editor.css가 정한다
export const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
export const CALLOUT_KINDS = ['info', 'ok', 'warn', 'danger', 'note', 'claude', 'answer']; // claude = 클로드 상자, answer = 클로드 답변 (TQna가 Claude 질문에 답할 때, 2026-12-13 사용자 요청)
const DATA_TYPES = ['taskList', 'taskItem', 'callout', 'toggle-body', 'math', 'math-block', 'date', 'post-link', 'youtube'];

const YOUTUBE_ID = '[A-Za-z0-9_-]{11}';
const YOUTUBE_EMBED_RE = new RegExp(`^https://www\\.youtube(?:-nocookie)?\\.com/embed/(${YOUTUBE_ID})(?:\\?start=(\\d{1,6}))?$`);
const INTERNAL_LINK_RE = /^#\/(?:post\/\d{1,12}|board\/[a-z0-9-]{2,20})$/;
const EXTERNAL_LINK_RE = /^(?:https?:\/\/|mailto:)[^\s]+$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 이 사이트가 올린 이미지 주소인지 가리는 식
// 경로 규칙(TDba 요청서와 같게): 회원 u/<회원 id>/<YYYYMM>/<32자리 16진수>.jpg, 비회원 g/<YYYYMM>/<32자리 16진수>.jpg
export function imageUrlPattern(supabaseUrl) {
  const base = escapeRe(String(supabaseUrl).replace(/\/+$/, ''));
  return new RegExp(`^${base}/storage/v1/object/public/${IMAGE_BUCKET}/(?:u/[0-9a-f-]{36}|g)/\\d{6}/[0-9a-f]{32}\\.jpg$`);
}

// ── 목록 썸네일 (작업 로그 10장, TDba 요청서 docs/02.list-thumb/tdba-request.md) ──
// 버킷 안 경로 모양 (위 imageUrlPattern의 경로 부분과 같다)
export const IMAGE_PATH_RE = /^(?:u\/[0-9a-f-]{36}|g)\/\d{6}\/[0-9a-f]{32}\.jpg$/;

// 목록에서 받은 썸네일 경로를 검사한다. 모양이 맞지 않으면 null (썸네일 없이 그린다)
export function cleanImagePath(path) {
  return typeof path === 'string' && IMAGE_PATH_RE.test(path) ? path : null;
}

// 본문 HTML에서 첫 번째 사진(<img src="…/tboard-images/경로">)의 주소와 경로를 찾는다. 없으면 null
// - DB 자동 생성 칸 thumb_path(요청서)와 같은 식이다. 그 칸이 생기기 전에만 쓴다
// - 주소의 앞부분(서버 주소)은 부르는 쪽이 확인한다 (api.js가 getPublicUrl(경로)와 같은지 본다)
const FIRST_IMAGE_RE = new RegExp(`<img[^>]*\\ssrc="(https://[^"/]+/storage/v1/object/public/${IMAGE_BUCKET}/((?:u/[0-9a-f-]{36}|g)/[0-9]{6}/[0-9a-f]{32}\\.jpg))"`);
export function firstImage(html) {
  const m = FIRST_IMAGE_RE.exec(String(html ?? ''));
  return m ? { src: m[1], path: m[2] } : null;
}

// 유튜브 주소(보기·짧은 주소·쇼츠·embed)에서 영상 번호와 시작 시각을 꺼낸다. 유튜브 주소가 아니면 null
export function parseYoutube(input) {
  let url;
  try { url = new URL(String(input ?? '').trim()); } catch { return null; }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] === 'watch') id = url.searchParams.get('v');
    else if (['embed', 'shorts', 'live', 'v'].includes(parts[0])) id = parts[1];
  }
  if (!id || !new RegExp(`^${YOUTUBE_ID}$`).test(id)) return null;
  const t = url.searchParams.get('start') ?? url.searchParams.get('t') ?? '';
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
  const start = m && t ? (Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) : 0;
  return { id, start: start > 0 && start < 1000000 ? start : 0 };
}

// 본문에 넣는 유튜브 주소 (쿠키를 덜 쓰는 nocookie 주소로 통일)
export function youtubeEmbedUrl(id, start = 0) {
  return `https://www.youtube-nocookie.com/embed/${id}${start ? `?start=${start}` : ''}`;
}

// 일반 텍스트(옛 글)를 편집기에 열 수 있게 문단 HTML로 바꾼다
export function textToHtml(text) {
  const esc = (v) => v.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  return String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map((line) => `<p>${esc(line)}</p>`).join('');
}

const ALLOWED_TAGS = [
  'p', 'br', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'hr', 'pre', 'code',
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'a', 'span', 'mark', 'div', 'time',
  'details', 'summary', 'table', 'colgroup', 'col', 'thead', 'tbody', 'tr', 'th', 'td',
  'img', 'iframe', 'label', 'input',
];
const ALLOWED_ATTR = [
  'href', 'src', 'alt', 'width', 'height', 'colspan', 'rowspan', 'start', 'type', 'checked', 'datetime', 'open',
  'data-type', 'data-checked', 'data-color', 'data-bg', 'data-callout', 'data-latex',
];

const intAttr = (node, name, min, max) => {
  if (!node.hasAttribute(name)) return;
  const n = Number(node.getAttribute(name));
  if (Number.isInteger(n) && n >= min && n <= max) node.setAttribute(name, String(n));
  else node.removeAttribute(name);
};
const listAttr = (node, name, list) => {
  if (node.hasAttribute(name) && !list.includes(node.getAttribute(name))) node.removeAttribute(name);
};

// DOMPurify: 브라우저에서는 vendor/purify-*.js의 기본 내보내기, 테스트에서는 같은 파일에 jsdom window를 넣어 만든 것
export function createSanitizer(DOMPurify, { supabaseUrl }) {
  // 다른 곳의 설정과 섞이지 않게 따로 만든 인스턴스를 쓴다
  const purify = typeof DOMPurify === 'function' && DOMPurify.sanitize && globalThis.window ? DOMPurify(globalThis.window) : DOMPurify;
  const imageRe = imageUrlPattern(supabaseUrl);

  purify.addHook('afterSanitizeAttributes', (node) => {
    if (!node.tagName) return;
    const tag = node.tagName.toLowerCase();
    // open(펼침)은 토글(details)에만, 값 없는 불리언 속성으로 남긴다 (TGame 게임 결과 날짜 토글, 2026-12-05)
    if (node.hasAttribute('open')) {
      if (tag === 'details') node.setAttribute('open', '');
      else node.removeAttribute('open');
    }

    if (tag === 'a') {
      const href = node.getAttribute('href') ?? '';
      if (INTERNAL_LINK_RE.test(href)) {
        node.removeAttribute('target');
        node.removeAttribute('rel');
      } else if (EXTERNAL_LINK_RE.test(href)) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer nofollow ugc');
        if (node.getAttribute('data-type') === 'post-link') node.removeAttribute('data-type');
      } else {
        node.removeAttribute('href'); // javascript:, data:, 상대 주소 등은 링크가 아닌 글자로만 남긴다
        node.removeAttribute('data-type');
      }
    } else if (tag === 'img') {
      if (!imageRe.test(node.getAttribute('src') ?? '')) { node.remove(); return; }
      intAttr(node, 'width', 1, 10000);
      intAttr(node, 'height', 1, 10000);
      if (!node.hasAttribute('alt')) node.setAttribute('alt', '');
      node.setAttribute('loading', 'lazy');
      node.setAttribute('decoding', 'async');
    } else if (tag === 'iframe') {
      const m = YOUTUBE_EMBED_RE.exec(node.getAttribute('src') ?? '');
      if (!m) { node.remove(); return; }
      for (const attr of [...node.attributes]) if (attr.name !== 'src') node.removeAttribute(attr.name);
      node.setAttribute('src', youtubeEmbedUrl(m[1], Number(m[2] || 0)));
      node.setAttribute('title', '유튜브 동영상');
      node.setAttribute('loading', 'lazy');
      node.setAttribute('allowfullscreen', '');
      node.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      node.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox');
    } else if (tag === 'input') {
      // 할 일 목록의 체크 상자만 (누를 수 없게)
      if (node.getAttribute('type') !== 'checkbox') { node.remove(); return; }
      node.setAttribute('disabled', '');
    } else if (tag === 'time') {
      if (!DATE_RE.test(node.getAttribute('datetime') ?? '')) node.removeAttribute('datetime');
    }

    if (tag !== 'a' && tag !== 'iframe' && tag !== 'img') node.removeAttribute('href');
    if (tag !== 'img' && tag !== 'iframe') { node.removeAttribute('src'); node.removeAttribute('width'); node.removeAttribute('height'); }
    if (tag !== 'input') { node.removeAttribute('type'); node.removeAttribute('checked'); }
    listAttr(node, 'data-type', DATA_TYPES);
    listAttr(node, 'data-color', COLORS);
    listAttr(node, 'data-bg', COLORS);
    listAttr(node, 'data-callout', CALLOUT_KINDS);
    listAttr(node, 'data-checked', ['true', 'false']);
    intAttr(node, 'colspan', 1, 50);
    intAttr(node, 'rowspan', 1, 200);
    intAttr(node, 'start', 0, 1000000);
    if (node.hasAttribute('data-latex') && node.getAttribute('data-latex').length > 2000) node.removeAttribute('data-latex');
  });

  const config = {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    // 주소처럼 생긴 값은 http(s)·mailto만 통과시킨다 (javascript:, data:, tel: 등은 탈락).
    // 이 식은 모든 속성 값에 적용되므로 "주소 모양이 아닌 값"(숫자, callout 같은 낱말)은 통과시켜야 한다 — DOMPurify 기본 식과 같은 구조
    // 상대 주소·#주소는 여기서는 통과하고, 위 훅이 a·img·iframe마다 허용 범위를 다시 확인한다
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
    FORBID_ATTR: ['style', 'class', 'id', 'name', 'srcset', 'srcdoc'],
    KEEP_CONTENT: true,
  };

  return {
    // 정화한 HTML 글자를 돌려준다
    sanitize(html) {
      return purify.sanitize(String(html ?? ''), config);
    },
    // 정화한 결과를 DOM 조각으로 돌려준다 (화면에 바로 붙일 때)
    sanitizeToFragment(html) {
      return purify.sanitize(String(html ?? ''), { ...config, RETURN_DOM_FRAGMENT: true });
    },
    isOwnImage: (url) => imageRe.test(String(url ?? '')),
  };
}
