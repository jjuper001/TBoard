// 문서 게시판 (게시판 종류 "문서", 설계 docs/12.board-types/design.md 3-3, DB 변경 R0012)
// 게시판 내용은 DB가 아니라 공개 저장소의 파일이다 (DB에는 게시판의 폴더 경로 docs_path만).
//   목록: GitHub 공개 API (미인증, IP마다 시간당 60번 → 이 기기에 5분 저장 + ETag로 다시 묻기, 304는 한도를 쓰지 않는다)
//   내용: raw.githubusercontent.com (API 한도와 무관)
//   수정일: 파일마다 GitHub 공개 API 커밋 목록(path 필터, 1건)의 마지막 커밋 날짜 — 같은 한도를 쓴다.
//     이 기기에 파일 경로 + 목록의 sha(파일 내용이 바뀌면 바뀜)로 저장해 두고, sha가 같으면 다시 묻지 않는다 (작업 로그 44장)
// 이 파일은 DOM을 쓰지 않는다 (테스트에서도 import). 화면은 js/docs-view.js
import { DOCS_SOURCE } from './config.js';

export const DOCS_PATH_MAX = 200;
export const DOCS_LIST_MAX_AGE = 5 * 60 * 1000; // 목록을 다시 묻지 않는 시간 (5분)
export const DOCS_FILE_MAX_AGE = 5 * 60 * 1000;
export const DOCS_FILE_CACHE_MAX = 200 * 1024; // 이 탭에 저장해 두는 파일 내용의 최대 글자 수
export const DOCS_DATE_CONCURRENCY = 3; // 수정일을 한꺼번에 묻는 최대 수 (한 번에 몰리지 않게)
// 목록 저장 키. 2026-12-04 목록에 sha를 담기 시작해 키를 바꿨다 (예전 저장 목록에는 sha가 없어 수정일 저장과 맞출 수 없음)
const LIST_KEY = 'jb-docs-list2:';
const DATES_KEY = 'jb-docs-dates:';
const CREATED_KEY = 'jb-docs-created:'; // 문서 생성일(처음 올린 커밋)은 바뀌지 않으므로 sha와 상관없이 기억한다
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

// ── 문서 삭제 요청 (DB 변경 R0013 docs/13.doc-delete/tdba-request.md, 2026-12-04 작업 로그 45장) ──
// 관리자가 🗑 삭제 요청을 누르면 DB 표 tboard_docs_delete_requests에 저장소 안 경로(예: Docs/Apt/파일.html)만 적는다.
// 파일은 바로 지워지지 않고 TBoard 작업자가 "문서게시판 삭제 파일 정리해줘"를 받으면 지운다 (docs/13.doc-delete/cleanup-procedure.md)
export const DOC_DELETE_PATH_MAX = 300;
// DB 제약 tboard_docs_delete_requests_path_check와 같은 규칙: Docs/로 시작하고 그 뒤 조각마다 isSafeSegment (폴더 끝 '/'·'..'·'.github'·절대 경로 금지)
export function cleanDocDeletePath(value, src = DOCS_SOURCE) {
  const path = String(value ?? '').trim();
  const parts = path.split('/');
  if (path.length > DOC_DELETE_PATH_MAX || parts.length < 2 || parts[0] !== src.base || !parts.slice(1).every(isSafeSegment)) {
    throw new Error('삭제할 문서 경로가 올바르지 않아요. Docs/ 아래 파일 경로만 쓸 수 있어요 (.. · // · \\ · .으로 시작하는 이름은 쓸 수 없어요).');
  }
  return path;
}
// 문서 게시판 폴더(docs_path)와 파일 이름 → 삭제 요청에 적을 경로 (Docs/<폴더>/<파일>)
export function docDeletePath(path, name, src = DOCS_SOURCE) {
  if (!isSafeSegment(name)) throw new Error('파일 이름이 올바르지 않아요.');
  return cleanDocDeletePath(docsFullPath(cleanDocsPath(path), name, src), src);
}
// 대기 중인 삭제 요청 목록 → { 경로: 요청 } (화면이 카드마다 "삭제 예정"을 찾는 데 쓴다)
export function docDeleteIndex(items = []) {
  const map = new Map();
  for (const item of items ?? []) if (item?.path) map.set(item.path, item);
  return map;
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
// 화면은 이 순서를 그대로 쓰지 않고 sortDocs()로 다시 정렬한다 (수정일 최신순 하나로 고정, 작업 로그 44·49장)
// sha: 파일 내용의 해시 (내용이 바뀌면 바뀐다) — 수정일 저장을 다시 쓸지 정하는 데 쓴다
export function parseListing(json) {
  if (!Array.isArray(json)) throw new DocsError('문서 폴더가 아니에요. 관리자 화면에서 문서 폴더를 다시 골라 주세요.', { kind: 'notdir' });
  const files = [];
  const dirs = [];
  for (const item of json) {
    if (!item || !isSafeSegment(item.name)) continue;
    if (item.type === 'dir') dirs.push(item.name);
    else if (item.type === 'file') files.push({ name: item.name, size: Math.max(0, Number(item.size) || 0), kind: docKind(item.name), sha: typeof item.sha === 'string' ? item.sha : '' });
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

// ── 수정일 (마지막 커밋 날짜) — 2026-12-04 사용자 요청 "리스트를 수정일 최신순으로 정렬", 작업 로그 44장 ──
// 목록 파일(매니페스트)은 만들지 않는다: 호출 한도에 걸리면 그때 만들기로 함 (사용자 결정 2026-12-04, 설계 3-9)
// 파일 하나 = 커밋 목록 API 1번: /repos/<저장소>/commits?path=<Docs/폴더/파일>&sha=<브랜치>&per_page=1
export function docsCommitsUrl(path, name, src = DOCS_SOURCE) {
  return `https://api.github.com/repos/${encodeURIComponent(src.owner)}/${encodeURIComponent(src.repo)}/commits?path=${encodeURIComponent(docsFullPath(path, name, src))}&sha=${encodeURIComponent(src.branch)}&per_page=1`;
}
const validDate = (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v));
// GitHub Link 머리글에서 마지막 쪽 주소 (api.github.com 주소만)
export function lastPageUrl(link) {
  const m = /<(https:\/\/api\.github\.com\/[^>]+)>;\s*rel="last"/.exec(String(link ?? ''));
  return m ? m[1] : null;
}

// 이 기기에 저장해 둔 수정일 중 지금 목록과 sha가 같은 것만 → { dates: { 파일 이름: ISO 날짜 }, need: [다시 물을 파일] }
// sha가 없는 파일(예전 응답 등)은 저장한 날짜를 믿지 않고 다시 묻는다
// created: true면 수정일 대신 생성일(처음 올린 커밋 날짜, 2026-12-13 사용자 요청 "문서 생성일자 기준 정렬") — sha가 바뀌어도 그대로 쓴다
export function cachedDocDates(path, files, { storage = globalThis.localStorage, src = DOCS_SOURCE, created = false } = {}) {
  const clean = cleanDocsPath(path);
  const saved = readJson(storage, cacheKey(created ? CREATED_KEY : DATES_KEY, clean, src))?.files ?? {};
  const dates = {};
  const need = [];
  for (const f of files ?? []) {
    const c = saved[f.name];
    if (c && validDate(c.date) && (created || (f.sha && c.sha === f.sha))) dates[f.name] = c.date;
    else need.push(f);
  }
  return { dates, need };
}

// 파일마다 마지막 커밋 날짜를 가져온다 → { dates, missing: [날짜 없는 파일 이름], error: DocsError|null, calls: 실제로 부른 수 }
// - 저장해 둔 날짜(sha 같음)는 다시 묻지 않는다
// - 한꺼번에 concurrency개까지만 묻는다
// - 호출 한도에 걸리면 남은 파일은 묻지 않고 멈춘다 (나머지는 날짜 없음). 네트워크·그 밖 오류는 그 파일만 날짜 없음
// - 절대 throw하지 않는다: 날짜를 못 가져와도 목록은 그대로 보여야 한다
// created: true면 생성일 — 커밋 목록의 마지막 쪽(Link rel="last")을 한 번 더 물어 가장 오래된 커밋 날짜를 쓴다 (파일마다 1~2번)
export async function fetchDocDates(path, files, { fetch: fetchFn = globalThis.fetch, storage = globalThis.localStorage, concurrency = DOCS_DATE_CONCURRENCY, src = DOCS_SOURCE, created = false } = {}) {
  let clean;
  try { clean = cleanDocsPath(path); } catch (err) { return { dates: {}, missing: (files ?? []).map((f) => f.name), error: new DocsError(err.message, { kind: 'badpath' }), calls: 0 }; }
  const list = files ?? [];
  const label = created ? '생성일' : '수정일';
  const { dates, need } = cachedDocDates(clean, list, { storage, src, created });
  const fresh = {}; // 이번에 받은 { 이름: { sha, date } }
  let error = null;
  let stopped = false;
  let calls = 0;
  const queue = [...need];
  const worker = async () => {
    while (queue.length && !stopped) {
      const f = queue.shift();
      if (!isSafeSegment(f?.name)) continue;
      let res;
      calls += 1;
      try {
        res = await fetchFn(docsCommitsUrl(clean, f.name, src), { headers: { Accept: 'application/vnd.github+json' } });
        // 생성일: 첫 쪽이 최신 커밋이므로 마지막 쪽(가장 오래된 커밋)을 한 번 더 묻는다 (커밋이 하나뿐이면 Link가 없어 그대로)
        const last = created && res.ok ? lastPageUrl(res.headers?.get?.('link')) : null;
        if (last) { calls += 1; res = await fetchFn(last, { headers: { Accept: 'application/vnd.github+json' } }); }
      } catch {
        error ??= new DocsError(`${label}을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.`, { kind: 'network' });
        continue;
      }
      if (!res.ok) {
        const err = docsErrorFromResponse(res, clean);
        if (err.kind === 'ratelimit') {
          stopped = true; // 남은 파일은 묻지 않는다 (어차피 모두 거절됨)
          error = new DocsError(`${label} 조회 한도(이 인터넷 주소에서 시간당 60번)를 넘었어요.${err.resetAt ? ` ${hhmm(err.resetAt)}쯤 다시 시도해 주세요.` : ' 잠시 뒤 다시 시도해 주세요.'}`, { kind: 'ratelimit', resetAt: err.resetAt, status: err.status });
        } else if (!error || error.kind !== 'ratelimit') {
          error = new DocsError(`${label}을 불러오지 못했어요 (응답 ${res.status}).`, { kind: 'http', status: res.status });
        }
        continue;
      }
      let json;
      try { json = await res.json(); } catch { json = null; }
      const c = Array.isArray(json) ? json[0]?.commit : null;
      const date = c?.committer?.date ?? c?.author?.date ?? null;
      if (validDate(date)) {
        dates[f.name] = date;
        if (f.sha || created) fresh[f.name] = { sha: f.sha ?? null, date };
      }
    }
  };
  const n = Math.max(1, Math.min(Number(concurrency) || 1, queue.length || 1));
  await Promise.all(Array.from({ length: n }, worker));
  // 저장: 지금 목록에 있는 파일만 남긴다 (지운 파일의 날짜는 버림)
  const key = cacheKey(created ? CREATED_KEY : DATES_KEY, clean, src);
  const saved = readJson(storage, key)?.files ?? {};
  const keep = {};
  for (const f of list) {
    if (fresh[f.name]) keep[f.name] = fresh[f.name];
    else if (validDate(saved[f.name]?.date) && (created || (f.sha && saved[f.name]?.sha === f.sha))) keep[f.name] = saved[f.name];
  }
  if (need.length || Object.keys(saved).length !== Object.keys(keep).length) writeJson(storage, key, { files: keep });
  const missing = list.filter((f) => !dates[f.name]).map((f) => f.name);
  return { dates, missing, error: missing.length ? error : null, calls };
}

// 날짜를 못 가져온 문서가 있을 때 목록 위에 보일 짧은 안내 (없으면 '')
export function docDatesNote({ missing = [], error = null } = {}, label = '수정일') {
  if (!missing.length) return '';
  const head = error?.message ?? `일부 문서의 ${label}을 알 수 없어요.`;
  return `${head} ${label}이 없는 문서 ${missing.length}개는 목록 아래에 이름순으로 두었어요.`;
}

// 정렬은 수정일 최신순 하나로 고정한다 (정렬 단추 없음, 사용자 지시 2026-12-05, 작업 로그 49장)
const isReadme = (n) => /^readme(\.|$)/i.test(n);
const byName = (a, b) => (isReadme(b.name) - isReadme(a.name)) || a.name.localeCompare(b.name, 'ko', { numeric: true });
// files를 바꾸지 않고 정렬한 새 배열: 날짜가 있는 문서를 새것부터(같으면 이름순: README가 맨 위, 나머지는 가나다·숫자 차례), 날짜가 없는 문서는 그 아래에 이름순
export function sortDocs(files, dates = {}) {
  const list = [...(files ?? [])];
  const t = (f) => (validDate(dates?.[f.name]) ? Date.parse(dates[f.name]) : null);
  const dated = list.filter((f) => t(f) != null).sort((a, b) => (t(b) - t(a)) || byName(a, b));
  const rest = list.filter((f) => t(f) == null).sort(byName);
  return [...dated, ...rest];
}
// 목록에 보일 짧은 수정일: 올해면 12/04, 다른 해면 25/12/04 (이 기기 시간대)
export function formatDocDate(iso, now = Date.now()) {
  if (!validDate(iso)) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  const md = `${p(d.getMonth() + 1)}/${p(d.getDate())}`;
  return d.getFullYear() === new Date(now).getFullYear() ? md : `${String(d.getFullYear()).slice(2)}/${md}`;
}
// 마우스를 올리면 보일 전체 수정 시각: 2026-12-04 17:50
export function formatDocDateFull(iso) {
  if (!validDate(iso)) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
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
