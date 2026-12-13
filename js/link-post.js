// "주소만 있는 글" 규칙 (J-Board 버전 2 기획 1장, docs/board-redesign/design.md)
// - 본문에서 태그·빈칸을 빼면 http:// 또는 https:// 주소 하나만 남는 글 (편집기 글·글자 글). HTML 원문 글(page)은 제외
// - 사진·유튜브 칸(iframe)이 든 글은 제외 (2장 규칙: 글 보기에서 넘기기 칸으로 보여 준다)
// - 유튜브 주소 하나만 있는 글도 제외 (2장 규칙: 글 보기에서 바로 재생, 정할 것 2-5 초안)
// - **DB 자동 생성 칸 tboard_posts.link_url(R0028, docs/28.board-v2/R0028-apply.sql의 _tboard_link_url)과 같은 규칙**이다.
//   한쪽을 고치면 다른 쪽도 고친다 (tests/link-post.test.js가 같은 견본으로 확인, SQL 쪽은 tests/sql-rehearsal/run-r0028.sh)
// DOM을 쓰지 않는다 (시험에서도 import)

export const LINK_URL_MAX = 2000;
// 빈칸으로 보는 글자: 띄어쓰기·탭·줄바꿈·폼피드·세로탭·줄 안 바뀌는 빈칸(U+00A0) — SQL 쪽과 같은 목록
const SPACE = '[ \\t\\r\\n\\f\\v\\u00a0]';
const TRIM_RE = new RegExp(`^${SPACE}+|${SPACE}+$`, 'g');
const URL_RE = /^https?:\/\/[^ \t\r\n\f\v<>"' ]+$/i;
const MEDIA_RE = /<(img|iframe)\b|data-type="youtube"/i;
const YOUTUBE_HOST_RE = /^https?:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be|youtube-nocookie\.com)([/:?#]|$)/i;
const ENTITIES = [['&nbsp;', ' '], ['&lt;', '<'], ['&gt;', '>'], ['&quot;', '"'], ['&#39;', "'"], ['&amp;', '&']];

function decode(s) {
  let out = s;
  for (const [from, to] of ENTITIES) out = out.split(from).join(to);
  return out;
}

/** 주소만 있는 글이면 그 주소, 아니면 null */
export function postLinkUrl(content, format = 'text') {
  if (typeof content !== 'string') return null;
  let s;
  if (format === 'text') s = content;
  else if (format === 'html') {
    if (MEDIA_RE.test(content)) return null;
    s = decode(content.replace(/<[^>]*>/g, ' '));
  } else return null;
  s = s.replace(TRIM_RE, '');
  if (!s || s.length > LINK_URL_MAX || !URL_RE.test(s)) return null;
  if (YOUTUBE_HOST_RE.test(s)) return null;
  return s;
}

/** 화면에 쓸 안전한 주소인지 (http·https, 길이, 빈칸 없음). DB 칸 값도 다시 확인해서 쓴다 */
export function safeLinkUrl(value) {
  if (typeof value !== 'string' || value.length > LINK_URL_MAX || !URL_RE.test(value)) return null;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:' ? value : null;
  } catch { return null; }
}

/** 사이트 이름 (예: https://www.youtube.com/… → youtube.com). 모르면 빈 글자 */
export function linkSiteName(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch { return ''; }
}

// 유튜브 주소 → 영상 번호 (11자). 아니면 null. 글 보기에서 유튜브 주소만 있는 글을 바로 재생 칸으로 보여 줄 때 쓴다
const YT_ID = '[A-Za-z0-9_-]{11}';
export function youtubeIdOf(url) {
  if (typeof url !== 'string') return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.replace(/^(www\.|m\.)/i, '').toLowerCase();
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else {
      const m = /^\/(?:embed|shorts|live)\/([^/?#]+)/.exec(u.pathname);
      id = m?.[1] ?? null;
    }
  }
  return id && new RegExp(`^${YT_ID}$`).test(id) ? id : null;
}

/** 본문(편집기 글·글자 글)이 유튜브 주소 하나뿐이면 그 영상 번호 */
export function postYoutubeOnly(content, format = 'text') {
  if (typeof content !== 'string' || (format !== 'text' && format !== 'html')) return null;
  if (format === 'html' && MEDIA_RE.test(content)) return null;
  const s = (format === 'html' ? decode(content.replace(/<[^>]*>/g, ' ')) : content).replace(TRIM_RE, '');
  if (!URL_RE.test(s) || !YOUTUBE_HOST_RE.test(s)) return null;
  return youtubeIdOf(s);
}
