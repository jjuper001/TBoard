// 문서 게시판 (게시판 종류 "문서", 설계 docs/board-types/design.md 3-3, DB 변경 R0012)
// 게시판 내용은 DB가 아니라 공개 저장소의 파일이다 (DB에는 게시판의 폴더 경로 docs_path만).
//   목록: GitHub 공개 API (미인증, IP마다 시간당 60번 → 이 기기에 5분 저장 + ETag로 다시 묻기, 304는 한도를 쓰지 않는다)
//   내용: raw.githubusercontent.com (API 한도와 무관)
// 이 파일은 DOM을 쓰지 않는다 (테스트에서도 import). 화면은 js/docs-view.js
import { DOCS_SOURCE } from './config.js';

export const DOCS_PATH_MAX = 200;
export const DOCS_LIST_MAX_AGE = 5 * 60 * 1000; // 목록을 다시 묻지 않는 시간 (5분)
export const DOCS_FILE_MAX_AGE = 5 * 60 * 1000;
export const DOCS_FILE_CACHE_MAX = 200 * 1024; // 이 탭에 저장해 두는 파일 내용의 최대 글자 수
const LIST_KEY = 'jb-docs-list:';
const FILE_KEY = 'jb-docs-file:';

// 경로 한 조각: 비어 있지 않고 '.'으로 시작하지 않으며 '/'·'\'·제어 문자가 없다 (DB 제약 tboard_boards_docs_path_check와 같은 규칙)
// → '..'·'.'·숨은 이름·절대 경로·'//'·Docs 밖으로 나가기가 모두 막힌다
// eslint-disable-next-line no-control-regex
const SEGMENT_RE = /^[^/\\.\u0000-\u001f\u007f][^/\\\u0000-\u001f\u007f]*$/;
export function isSafeSegment(name) {
  return typeof name === 'string' && SEGMENT_RE.test(name);
}

// 관리자가 적은 문서 폴더 경로 → 저장할 경로 ('' = Docs 바로 아래). 앞뒤 빈칸·'/'를 뗀다. 쓸 수 없으면 오류
export function cleanDocsPath(value) {
  const path = String(value ?? '').trim().replace(/^\/+|\/+$/g, '');
  if (path.length > DOCS_PATH_MAX) throw new Error(`문서 폴더 경로는 ${DOCS_PATH_MAX}자까지 쓸 수 있어요.`);
  if (path === '') return '';
  if (!path.split('/').every(isSafeSegment)) {
    throw new Error('문서 폴더 경로가 올바르지 않아요. Docs 아래 폴더 이름을 /로 이어 적어 주세요 (.. · // · \\ · .으로 시작하는 이름은 쓸 수 없어요).');
  }
  return path;
}

// 조각마다 인코딩한 주소 경로 (빈 조각은 뺀다)
export function encodePath(path) {
  return String(path ?? '').split('/').filter(Boolean).map(encodeURIComponent).join('/');
}
// 저장소 안의 전체 경로: Docs/<폴더>/<파일>
export function docsFullPath(path, name = '', src = DOCS_SOURCE) {
  return [src.base, path, name].filter((p) => p !== '' && p != null).join('/');
}
export function docsApiUrl(path, src = DOCS_SOURCE) {
  return `https://api.github.com/repos/${encodeURIComponent(src.owner)}/${encodeURIComponent(src.repo)}/contents/${encodePath(docsFullPath(path, '', src))}?ref=${encodeURIComponent(src.branch)}`;
}
// 파일 내용 주소 (raw). 폴더 주소(끝에 /)는 name 없이
export function docsRawUrl(path, name = '', src = DOCS_SOURCE) {
  const full = encodePath(docsFullPath(path, name, src));
  return `https://raw.githubusercontent.com/${encodeURIComponent(src.owner)}/${encodeURIComponent(src.repo)}/${encodeURIComponent(src.branch)}/${full}${name ? '' : '/'}`;
}
export function docsRawPrefix(src = DOCS_SOURCE) {
  return `https://raw.githubusercontent.com/${encodeURIComponent(src.owner)}/${encodeURIComponent(src.repo)}/${encodeURIComponent(src.branch)}/${encodePath(src.base)}/`;
}
// 이 사이트에 올라간 문서의 주소 (사이트 기준 상대 주소: 개발 서버·운영 서버 각자 자기 사이트의 Docs/…)
// HTML 문서의 ⛶ 전체 화면이 새 창으로 연다 (2026-12-04 사용자 지시, 작업 로그 42장). iframe에는 쓰지 않는다
export function docSiteHref(path, name, src = DOCS_SOURCE) {
  if (!isSafeSegment(name)) throw new Error('파일 이름이 올바르지 않아요.');
  return encodePath(docsFullPath(cleanDocsPath(path), name, src));
}
// GitHub 화면 주소 (원본 보기·새 창). 같은 사이트의 Docs/ 주소로 열지 않는다 (HTML의 스크립트가 이 사이트 로그인 정보에 닿지 않게)
export function docsWebUrl(path, name = '', src = DOCS_SOURCE) {
  return `https://github.com/${encodeURIComponent(src.owner)}/${encodeURIComponent(src.repo)}/${name ? 'blob' : 'tree'}/${encodeURIComponent(src.branch)}/${encodePath(docsFullPath(path, name, src))}`;
}

// 파일 종류 (확장자로). maxBytes: 미리 보기로 받는 최대 크기 (넘으면 미리 보지 않음)
export const DOC_KINDS = {
  markdown: { label: '마크다운', icon: '📝', exts: ['md', 'markdown'], maxBytes: 2 * 1024 * 1024 },
  html: { label: 'HTML', icon: '🌐', exts: ['html', 'htm'], maxBytes: 2 * 1024 * 1024 },
  text: { label: '텍스트', icon: '📄', exts: ['txt', 'text', 'csv', 'log', 'json', 'yml', 'yaml'], maxBytes: 2 * 1024 * 1024 },
  pdf: { label: 'PDF', icon: '📕', exts: ['pdf'], maxBytes: 20 * 1024 * 1024 },
  image: { label: '이미지', icon: '🖼️', exts: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'], maxBytes: 20 * 1024 * 1024 },
  other: { label: '파일', icon: '📎', exts: [], maxBytes: 0 },
};
export function docExt(name) {
  const m = /\.([A-Za-z0-9]{1,10})$/.exec(String(name ?? ''));
  return m ? m[1].toLowerCase() : '';
}
export function docKind(name) {
  const ext = docExt(name);
  return Object.keys(DOC_KINDS).find((k) => DOC_KINDS[k].exts.includes(ext)) ?? 'other';
}
// 목록에 보일 제목: 확장자를 뗀 이름 (밑줄은 빈칸으로)
export function docTitle(name) {
  const s = String(name ?? '');
  const ext = docExt(s);
  return (ext ? s.slice(0, -(ext.length + 1)) : s).replace(/_/g, ' ');
}
export function formatSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)}KB`;
  return `${(n / 1024 / 1024).toFixed(1)}MB`;
}

// GitHub 목록 응답 → { files: [{ name, size, kind }], dirs: [이름] }. 이상한 이름은 뺀다
// 정렬: README가 맨 위, 나머지는 이름 내림차순 (날짜로 시작하는 이름이면 새 파일이 위 — 목록 API에는 날짜가 없다)
export function parseListing(json) {
  if (!Array.isArray(json)) throw new DocsError('문서 폴더가 아니에요. 관리자 화면에서 문서 폴더를 다시 골라 주세요.', { kind: 'notdir' });
  const files = [];
  const dirs = [];
  for (const item of json) {
    if (!item || !isSafeSegment(item.name)) continue;
    if (item.type === 'dir') dirs.push(item.name);
    else if (item.type === 'file') files.push({ name: item.name, size: Math.max(0, Number(item.size) || 0), kind: docKind(item.name) });
  }
  const readme = (n) => /^readme(\.|$)/i.test(n);
  files.sort((a, b) => (readme(b.name) - readme(a.name)) || b.name.localeCompare(a.name, 'ko', { numeric: true }));
  dirs.sort((a, b) => a.localeCompare(b, 'ko', { numeric: true }));
  return { files, dirs };
}

export class DocsError extends Error {
  constructor(message, { kind = 'error', resetAt = null, status = 0 } = {}) {
    super(message);
    this.kind = kind;
    this.resetAt = resetAt;
    this.status = status;
  }
}
const hhmm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

// 실패한 GitHub 응답 → 안내 오류. 호출 한도: 403·429 + X-RateLimit-Remaining 0 (풀리는 시각 X-RateLimit-Reset, 초)
export function docsErrorFromResponse(res, path) {
  const h = (k) => (typeof res?.headers?.get === 'function' ? res.headers.get(k) : null);
  if ((res.status === 403 || res.status === 429) && (h('x-ratelimit-remaining') === '0' || res.status === 429)) {
    const reset = Number(h('x-ratelimit-reset')) * 1000 || null;
    return new DocsError(`문서 목록 조회 한도(이 인터넷 주소에서 시간당 60번)를 넘었어요.${reset ? ` ${hhmm(reset)}쯤 다시 시도해 주세요.` : ' 잠시 뒤 다시 시도해 주세요.'}`, { kind: 'ratelimit', resetAt: reset, status: res.status });
  }
  if (res.status === 404) return new DocsError(`문서 폴더를 찾을 수 없어요 (${docsFullPath(path)}). 관리자 화면에서 문서 폴더를 다시 골라 주세요.`, { kind: 'notfound', status: 404 });
  return new DocsError(`목록을 불러오지 못했어요 (응답 ${res.status}). 잠시 뒤 다시 시도해 주세요.`, { kind: 'http', status: res.status });
}

const readJson = (storage, key) => {
  try { const v = storage?.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; }
};
const writeJson = (storage, key, value) => {
  try { storage?.setItem(key, JSON.stringify(value)); } catch { /* 저장 공간이 없으면 저장하지 않는다 */ }
};
const cacheKey = (prefix, path, src) => `${prefix}${src.owner}/${src.repo}@${src.branch}:${docsFullPath(path, '', src)}`;

// 문서 폴더 목록 → { files, dirs, cachedAt, fromCache, stale, note }
// - 5분 안에 받은 목록은 다시 묻지 않는다 (fromCache)
// - 5분이 지나면 If-None-Match(ETag)로 묻는다: 바뀌지 않았으면 304 = 한도를 쓰지 않음
// - 실패했는데 저장한 목록이 있으면 그것을 돌려주고 stale·note(안내 글)를 붙인다. 없으면 DocsError
// force: 저장한 목록이 5분 안이어도 다시 묻는다 (↻ 다시 시도)
export async function listDocs(path, { fetch: fetchFn = globalThis.fetch, storage = globalThis.localStorage, now = Date.now, force = false, src = DOCS_SOURCE } = {}) {
  const clean = cleanDocsPath(path);
  const key = cacheKey(LIST_KEY, clean, src);
  const cached = readJson(storage, key);
  const t = now();
  if (cached?.data && !force && t - cached.at < DOCS_LIST_MAX_AGE) return { ...cached.data, cachedAt: cached.at, fromCache: true, stale: false, note: '' };
  const fallback = (err) => {
    if (!cached?.data) throw err;
    return { ...cached.data, cachedAt: cached.at, fromCache: true, stale: true, note: `${err.message} ${hhmm(cached.at)}에 받아 둔 목록을 보여 줘요.` };
  };
  let res;
  try {
    res = await fetchFn(docsApiUrl(clean, src), { headers: { Accept: 'application/vnd.github+json', ...(cached?.etag ? { 'If-None-Match': cached.etag } : {}) } });
  } catch {
    return fallback(new DocsError('목록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.', { kind: 'network' }));
  }
  if (res.status === 304 && cached?.data) {
    writeJson(storage, key, { ...cached, at: t });
    return { ...cached.data, cachedAt: t, fromCache: true, stale: false, note: '' };
  }
  if (!res.ok) return fallback(docsErrorFromResponse(res, clean));
  let json;
  try { json = await res.json(); } catch { return fallback(new DocsError('목록을 읽지 못했어요.', { kind: 'http', status: res.status })); }
  const data = parseListing(json);
  writeJson(storage, key, { at: t, etag: res.headers?.get?.('etag') ?? null, data });
  return { ...data, cachedAt: t, fromCache: false, stale: false, note: '' };
}

// 글자 파일(마크다운·HTML·텍스트) 내용. 이 탭에 5분 저장 (작은 파일만)
export async function readDocText(path, name, { fetch: fetchFn = globalThis.fetch, storage = globalThis.sessionStorage, now = Date.now, src = DOCS_SOURCE } = {}) {
  const clean = cleanDocsPath(path);
  if (!isSafeSegment(name)) throw new DocsError('파일 이름이 올바르지 않아요.', { kind: 'badname' });
  const key = `${FILE_KEY}${src.owner}/${src.repo}@${src.branch}:${docsFullPath(clean, name, src)}`;
  const cached = readJson(storage, key);
  if (cached && now() - cached.at < DOCS_FILE_MAX_AGE && typeof cached.text === 'string') return cached.text;
  let res;
  try {
    res = await fetchFn(docsRawUrl(clean, name, src));
  } catch {
    throw new DocsError('파일을 받지 못했어요. 인터넷 연결을 확인해 주세요.', { kind: 'network' });
  }
  if (res.status === 404) throw new DocsError('파일을 찾을 수 없어요. 지워졌거나 이름이 바뀌었을 수 있어요.', { kind: 'notfound', status: 404 });
  if (!res.ok) throw new DocsError(`파일을 받지 못했어요 (응답 ${res.status}). 잠시 뒤 다시 시도해 주세요.`, { kind: 'http', status: res.status });
  const text = await res.text();
  if (text.length <= DOCS_FILE_CACHE_MAX) writeJson(storage, key, { at: now(), text });
  return text;
}

// ── 마크다운 → HTML (작은 변환기) ──
// 먼저 모든 글자를 이스케이프하고, 정해진 문법(제목·문단·목록·표·코드·인용·구분선·굵게·기울임·취소선·코드·링크·그림)만 태그로 만든다.
// 화면은 이 결과를 다시 DOMPurify(createDocsSanitizer)로 정화한다 (두 겹)
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 링크 주소 정하기: http(s)는 그대로(새 창), 같은 폴더의 다른 문서는 게시판 안 주소(linkFor), 그 밖의 상대 주소는 raw 주소, 나머지(javascript: 등)는 링크 없음
function resolveHref(href, { rawBase, linkFor }) {
  const h = String(href ?? '').trim();
  if (/^https?:\/\//i.test(h)) return { href: h, external: true };
  if (!h || h.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(h) || h.startsWith('//') || h.startsWith('/')) return null;
  const clean = h.split('#')[0].split('?')[0];
  let decoded = clean;
  try { decoded = decodeURIComponent(clean); } catch { /* 그대로 */ }
  const segs = decoded.replace(/^\.\//, '').split('/');
  if (!segs.every(isSafeSegment)) return null;
  if (segs.length === 1 && linkFor) return { href: linkFor(segs[0]), external: false };
  return rawBase ? { href: rawBase + segs.map(encodeURIComponent).join('/'), external: true } : null;
}
function resolveSrc(src, { rawBase, rawPrefix }) {
  const s = String(src ?? '').trim();
  if (/^https:\/\//i.test(s)) return rawPrefix && s.startsWith(rawPrefix) ? s : null; // 바깥 그림은 받지 않는다 (보는 사람 정보가 새지 않게)
  const r = resolveHref(s, { rawBase });
  return r && rawPrefix && r.href.startsWith(rawPrefix) ? r.href : null;
}

const INLINE_RE = /(`+)([\s\S]*?[^`])\1(?!`)|!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[((?:[^[\]]|\[[^\]]*\])+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|~~([\s\S]+?)~~|\*([^*\s](?:[^*]*[^*\s])?)\*|<(https?:\/\/[^>\s]+)>/g;
function inline(text, opts) {
  let out = '';
  let last = 0;
  INLINE_RE.lastIndex = 0;
  const re = new RegExp(INLINE_RE.source, 'g');
  let m;
  while ((m = re.exec(text))) {
    out += escHtml(text.slice(last, m.index));
    last = re.lastIndex;
    if (m[1]) out += `<code>${escHtml(m[2])}</code>`;
    else if (m[4] !== undefined) {
      const src = resolveSrc(m[4], opts);
      out += src ? `<img src="${escHtml(src)}" alt="${escHtml(m[3])}">` : escHtml(m[3] || '(그림)');
    } else if (m[6] !== undefined) {
      const link = resolveHref(m[6], opts);
      const label = inline(m[5], opts);
      out += link ? `<a href="${escHtml(link.href)}"${link.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a>` : label;
    } else if (m[7] !== undefined) out += `<strong>${inline(m[7], opts)}</strong>`;
    else if (m[8] !== undefined) out += `<strong>${inline(m[8], opts)}</strong>`;
    else if (m[9] !== undefined) out += `<del>${inline(m[9], opts)}</del>`;
    else if (m[10] !== undefined) out += `<em>${inline(m[10], opts)}</em>`;
    else if (m[11] !== undefined) out += `<a href="${escHtml(m[11])}" target="_blank" rel="noopener noreferrer">${escHtml(m[11])}</a>`;
  }
  return out + escHtml(text.slice(last));
}

const splitRow = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
const isTableSep = (line) => /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line) && line.includes('-');
const LIST_RE = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;

// opts: { rawBase: 그 폴더의 raw 주소(끝 /), rawPrefix: 저장소 Docs의 raw 주소, linkFor(파일 이름) → 게시판 안 주소 }
export function markdownToHtml(md, opts = {}) {
  const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const para = [];
  const flush = () => {
    if (!para.length) return;
    out.push(`<p>${para.map((l) => inline(l.trim(), opts)).join('<br>')}</p>`);
    para.length = 0;
  };
  while (i < lines.length) {
    const line = lines[i];
    const fence = /^\s*(```|~~~)(.*)$/.exec(line);
    if (fence) {
      flush();
      const body = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) { body.push(lines[i]); i += 1; }
      i += 1;
      out.push(`<pre><code>${escHtml(body.join('\n'))}</code></pre>`);
      continue;
    }
    if (!line.trim()) { flush(); i += 1; continue; }
    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) { flush(); const n = Math.min(h[1].length + 1, 6); out.push(`<h${n}>${inline(h[2], opts)}</h${n}>`); i += 1; continue; }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { flush(); out.push('<hr>'); i += 1; continue; }
    if (/^\s{0,3}>/.test(line)) {
      flush();
      const inner = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) { inner.push(lines[i].replace(/^\s{0,3}>\s?/, '')); i += 1; }
      out.push(`<blockquote>${markdownToHtml(inner.join('\n'), opts)}</blockquote>`);
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      flush();
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(splitRow(lines[i])); i += 1; }
      out.push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${inline(c, opts)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, k) => `<td>${inline(r[k] ?? '', opts)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    const li = LIST_RE.exec(line);
    if (li) {
      flush();
      const ordered = /\d/.test(li[2]);
      const items = [];
      while (i < lines.length) {
        const m = LIST_RE.exec(lines[i]);
        if (m && /\d/.test(m[2]) === ordered) { items.push({ depth: Math.min(Math.floor(m[1].replace(/\t/g, '  ').length / 2), 3), text: m[3] }); i += 1; }
        else if (lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && items.length) { items[items.length - 1].text += ` ${lines[i].trim()}`; i += 1; }
        else break;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>${items.map((it) => `<li${it.depth ? ` class="md-depth-${it.depth}"` : ''}>${inline(it.text, opts)}</li>`).join('')}</${tag}>`);
      continue;
    }
    para.push(line);
    i += 1;
  }
  flush();
  return out.join('\n');
}

// 마크다운 결과를 한 번 더 정화하는 DOMPurify 설정 (허용 태그·속성만, 링크는 http(s)·게시판 안 주소만, 그림은 저장소 raw 주소만)
export const DOCS_ALLOWED_TAGS = ['p', 'br', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'del', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'hr', 'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div'];
export function createDocsSanitizer(DOMPurify, { rawPrefix = docsRawPrefix() } = {}) {
  const purify = typeof DOMPurify === 'function' && DOMPurify.sanitize && globalThis.window ? DOMPurify(globalThis.window) : DOMPurify;
  purify.addHook('afterSanitizeAttributes', (node) => {
    const tag = node.tagName?.toLowerCase();
    if (tag === 'a') {
      const href = node.getAttribute('href') ?? '';
      if (/^#\/board\/[a-z0-9-]{2,20}\?file=[^"<>\s]+$/.test(href)) {
        node.removeAttribute('target'); node.removeAttribute('rel');
      } else if (/^https?:\/\//i.test(href)) {
        node.setAttribute('target', '_blank'); node.setAttribute('rel', 'noopener noreferrer');
      } else {
        node.removeAttribute('href'); node.removeAttribute('target'); node.removeAttribute('rel');
      }
    } else if (tag === 'img') {
      if (!(node.getAttribute('src') ?? '').startsWith(rawPrefix)) { node.remove(); return; }
      node.setAttribute('loading', 'lazy');
      node.setAttribute('referrerpolicy', 'no-referrer');
    } else if (tag === 'div' && node.getAttribute('class') !== 'table-wrap') node.removeAttribute('class');
    else if (tag === 'li' && !/^md-depth-[1-3]$/.test(node.getAttribute('class') ?? '')) node.removeAttribute('class');
  });
  const config = { ALLOWED_TAGS: DOCS_ALLOWED_TAGS, ALLOWED_ATTR: ['href', 'target', 'rel', 'src', 'alt', 'class'], ALLOW_DATA_ATTR: false };
  return { sanitize: (html) => purify.sanitize(String(html ?? ''), config) };
}

// (2026-12-04부터 화면에서는 쓰지 않음 — HTML 문서는 목록에서 처음부터 새 창으로 열린다, 작업 로그 43장. 단위 시험이 있어 남겨 둔다)
// HTML 문서를 sandbox iframe의 srcdoc으로: 스크립트 금지 정책 + 상대 주소(그림)는 raw 폴더 주소로, 링크는 새 창
// (iframe에는 sandbox=""를 붙여 스크립트·폼·팝업·같은 출처를 모두 막는다 — 이 함수는 두 번째 겹)
export function htmlDocSrcdoc(html, baseHref) {
  const head = `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https://raw.githubusercontent.com data:; style-src 'unsafe-inline'; font-src data:"><base href="${escHtml(baseHref)}" target="_blank">`;
  const s = String(html ?? '');
  if (/<head[^>]*>/i.test(s)) return s.replace(/<head[^>]*>/i, (m) => m + head);
  if (/<html[^>]*>/i.test(s)) return s.replace(/<html[^>]*>/i, (m) => `${m}<head>${head}</head>`);
  return `<!doctype html><html><head>${head}</head><body>${s}</body></html>`;
}
