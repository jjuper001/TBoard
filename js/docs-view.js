// 문서 게시판 화면 (게시판 종류 "문서", 설계 docs/12.board-types/design.md 3-3)
// 목록: #/board/<주소> — Docs/<docs_path>의 파일을 글 목록과 같은 카드로
//   생성일(처음 올린 커밋 날짜, 2026-12-13 사용자 요청 — 예전에는 수정일) 최신순 하나로 고정, 정렬 단추 없음. 카드마다 수정일(예 12/04) (2026-12-04 작업 로그 44장, 정렬 단추는 2026-12-05 사용자 지시로 없앰 — 작업 로그 49장)
//   목록을 먼저 그리고(저장해 둔 수정일로), 모자란 수정일을 받아 온 뒤 다시 정렬한다. 못 받으면 그 문서는 아래에 이름순 + 짧은 안내
// 보기: #/board/<주소>?file=<파일 이름> — 마크다운(정화)·텍스트(pre)·PDF(Blob iframe)·이미지(img)
// HTML 문서는 화면 안에서 보지 않는다: 목록에서 누르면 처음부터 원래 주소(이 사이트의 Docs/…, 상대 주소)를 새 창으로 연다
//   (2026-12-04 사용자 결정, 작업 로그 43장. 화면 안 sandbox iframe은 스크립트가 안 돌아 문서가 깨져 보여서 없앴다).
//   예전 링크 #/board/<주소>?file=<HTML 파일>로 들어오면 새 창 열기 링크만 보여 준다
// 전체 화면: 보기 화면의 "전체 화면" 단추 → 앱 틀 없이 문서만 화면 가득 (2026-12-04 사용자 지시, 작업 로그 40장) — 마크다운·텍스트·이미지·PDF
// 화면에는 안내 멘트·주소 글자·바깥 링크를 두지 않는다 (2026-12-04 사용자 지시 "글은 쓸 수 없어요 멘트 빼줘", "문서로 들어가면 링크가 나오는데 이것도 빼줘")
// 삭제 요청 (DB 변경 R0013, 작업 로그 45장): 카드의 🗑 삭제 요청 단추는 2026-12-05 사용자 지시로 지웠다 (작업 로그 49장).
//   이미 DB에 걸려 있는 대기 요청은 관리자에게만 "삭제 예정" + ↩ 취소로 남아 있다. 일반 회원·비회원에게는 표시가 없다.
//   R0013 전 DB(함수 없음)에서는 안내 없이 그리지 않는다 (api.docDeleteRequests().ready)
// 글쓰기 (2026-12-13 사용자 요청 "문서 게시판에도 글쓰기", DB R0030): 목록 위 글쓰기 단추(writeHref), 그 게시판의 글을 파일과 섞어
//   문서 생성일(처음 올린 커밋)·글 작성일 최신순으로 보인다. 글 줄은 일반 목록과 같은 모양(postRow). 문서 내용은 DB가 아니라 파일
//   (규칙·주소는 js/docs-board.js, 저장소는 js/config.js의 DOCS_SOURCE)
import createDOMPurify from '../vendor/purify-3.5.0.js';
import {
  DOC_KINDS, DocsError, cleanDocsPath, createDocsSanitizer, docKind, docTitle, docsRawUrl, docsFullPath, formatSize,
  docSiteHref, isSafeSegment, listDocs, markdownToHtml, readDocText, docsRawPrefix, docExt,
  cachedDocDates, docDeletePath, docDeleteIndex, docDatesNote, fetchDocDates, formatDocDate, formatDocDateFull, sortDocs,
} from './docs-board.js';
import { BOARDS } from './api.js';
import { openReader, readerSrcdoc, unlockSpeech } from './read-view.js';
import { PRIVATE_SHELL, privateHref } from './private-docs.js';
import { arrangeDocBack, goDocList, opensInSameWindow, rememberDocScroll, replaceDoc } from './doc-back.js';

let sanitizer = null;
const docsSanitizer = () => (sanitizer ??= createDocsSanitizer(createDOMPurify));
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fileHref = (slug, name) => `#/board/${encodeURIComponent(slug)}?file=${encodeURIComponent(name)}`;
const readHref = (slug, name) => `#/board/${encodeURIComponent(slug)}?read=${encodeURIComponent(name)}`;
// 읽어 주기: HTML·마크다운·글(txt). 표·설정 파일(csv·json·yml·log)은 읽지 않는다
export const canRead = (name) => ['html', 'htm', 'md', 'markdown', 'txt', 'text'].includes(docExt(name));
// 목록 카드의 작은 "읽기" 단추. 카드를 누르는 동작(문서 열기)은 그대로
export function docReadLink(slug, name) {
  if (!canRead(name) || !isSafeSegment(name)) return '';
  return `<button class="doc-read" type="button" data-read="${esc(readHref(slug, name))}" aria-label="${esc(docTitle(name))} 읽어 주기">🔊 읽기</button>`;
}
let pdfUrl = null; // 지난 PDF 보기의 Blob 주소 (다음 화면에서 풀어 준다)
let listSeq = 0; // 목록 그리기 차례 (늦게 도착한 수정일이 새 화면을 덮지 않게)

function errorBox(err, retryId) {
  const ratelimit = err instanceof DocsError && err.kind === 'ratelimit';
  return `<div class="docs-error empty" role="alert" data-kind="${esc(err?.kind ?? 'error')}">
      <p>${ratelimit ? '⏳ ' : '⚠ '}${esc(err?.message ?? String(err))}</p>
      <button class="btn" type="button" id="${retryId}">↻ 다시 시도</button>
    </div>`;
}

// HTML 문서를 여는 곳: 설치한 앱(안드로이드)은 같은 창(뒤로 가기 = 목록), 그 밖은 새 창
const htmlTarget = () => (opensInSameWindow() ? '' : ' target="_blank" rel="noopener noreferrer"');

// 목록의 문서 제목 링크. HTML은 처음부터 원래 주소(사이트 기준 상대 주소)를 새 창으로, 나머지는 게시판 안 보기 화면
export function docLink(board, path, f) {
  if (f.kind === 'html') {
    try {
      return `<a class="post-title-link doc-newwin" href="${esc(docSiteHref(path, f.name))}"${htmlTarget()}>${esc(docTitle(f.name))}</a>`;
    } catch { /* 이름이 안전하지 않으면 보기 화면의 안내로 */ }
  }
  return `<a class="post-title-link" href="${esc(fileHref(board.slug, f.name))}">${esc(docTitle(f.name))}</a>`;
}

// 관리자 카드 오른쪽: 이미 걸린 삭제 요청의 "삭제 예정" 표시·↩ 취소 (del: { ready, map }). 🗑 삭제 요청 단추는 없다 — 관리자가 아니거나 R0013 전이거나 대기 요청이 없으면 빈 글자
function docDeleteActions(del, docPath, name) {
  if (!del?.ready || !docPath) return '';
  const req = del.map.get(docPath);
  if (!req) return '';
  const devDone = Boolean(req.devDeletedAt);
  const title = devDone ? '개발 서버에서는 지웠고 운영 서버 정리를 기다려요' : `${req.requestedBy ?? '관리자'}님이 삭제 요청함 · 정리할 때 지워져요`;
  return `<div class="doc-actions">
        <span class="doc-del-mark" title="${esc(title)}">삭제 예정</span>
        ${devDone ? '' : `<button class="btn doc-del-btn doc-del-cancel" type="button" data-del-cancel="${esc(name)}" aria-label="${esc(name)} 삭제 요청 취소">↩ 취소</button>`}
      </div>`;
}

// 관리자 카드 오른쪽: "확인완료" 작은 단추 (R0036, 2026-12-20 사용자 요청) — 누르면 확인완료 게시판 폴더로 옮겨 달라는 요청.
// 요청이 걸려 있으면 "확인완료 예정" + ↩ 취소. 실제로 옮기는 것은 TBoard 작업자("기획서 정리해줘", docs/36.doc-checked/move-procedure.md)
function docMoveActions(mv, checked, docPath, name) {
  if (!checked || !mv?.ready || !docPath) return '';
  const req = mv.map.get(docPath);
  if (!req) return `<button class="btn doc-check-btn" type="button" data-move-req="${esc(name)}" title="${esc(checked.name)}(으)로 옮기기" aria-label="${esc(name)} 확인완료 (${esc(checked.name)}로 옮기기)">확인완료</button>`;
  if (req.devMovedAt) return '<span class="doc-check-mark" title="옮겼어요 (목록을 새로 읽으면 사라져요)">확인완료됨</span>';
  return `<span class="doc-check-mark" title="${esc(`${req.requestedBy ?? '관리자'}님이 요청함 · 정리할 때 ${checked.name}(으)로 옮겨져요`)}">확인완료 예정</span>
        <button class="btn doc-check-btn doc-check-cancel" type="button" data-move-cancel="${esc(name)}" aria-label="${esc(name)} 확인완료 취소">↩ 취소</button>`;
}

// 문서 게시판 그리기 → 그 게시판 주소 (메뉴에서 강조)
// api: 대기 중인 삭제 요청을 읽고 취소하는 화면의 api (없으면 삭제 표시 없이 그린다)
// writeHref: 글쓰기 단추 주소(쓸 수 없으면 null), postRow: 글 한 줄 HTML, afterRows: 목록을 그린 뒤 부르는 것(썸네일·주소 글 등)
// checked: { to: 'Docs/Plan/Checked', name } — 확인완료 게시판이 있으면 파일마다 "확인완료" 단추 (관리자, R0036 뒤)
export async function renderDocsBoard({ view, board, params, isCurrent, fetchFn = globalThis.fetch, force = false, api = null, writeHref = null, postRow = null, afterRows = null, checked = null }) {
  closeDocFullscreen({ fromRoute: true });
  if (pdfUrl) { URL.revokeObjectURL(pdfUrl); pdfUrl = null; }
  const read = params.get('read');
  if (read) return renderDocRead({ view, board, name: read, fetchFn });
  const file = params.get('file');
  if (file) return renderDocFile({ view, board, name: file, isCurrent, fetchFn });
  const again = (opts = {}) => renderDocsBoard({ view, board, params, isCurrent, fetchFn, api, writeHref, postRow, afterRows, checked, ...opts });
  let path;
  try { path = cleanDocsPath(board.docsPath ?? ''); } catch (err) { path = null; view.innerHTML = `<div class="empty"><p>${esc(err.message)}</p></div>`; return board.slug; }
  const head = (extra = '') => `
    <div class="board-head">
      <h1 class="board-title"><span class="board-icon" aria-hidden="true">📄</span>${esc(board.name)}${extra}</h1>
    </div>
    ${writeHref ? `<a class="write-fab list-write" id="write-fab" href="${esc(writeHref)}" aria-label="글쓰기" title="글쓰기">+</a>` : ''}`;
  view.innerHTML = `${head()}<ul class="post-list docs-list" aria-busy="true"><li class="post-empty empty">문서 목록을 불러오는 중…</li></ul>`;
  // 이 게시판의 글 (R0030 뒤에만 있다. 못 읽으면 문서만)
  const postsP = postRow && api?.listPosts
    ? api.listPosts({ board: board.slug, page: 1, pageSize: 100 }).then((r) => r?.posts ?? [], () => [])
    : Promise.resolve([]);
  let list;
  try {
    list = await listDocs(path, { fetch: fetchFn, force });
  } catch (err) {
    if (!isCurrent()) return board.slug;
    view.innerHTML = `${head()}${errorBox(err, 'docs-retry')}`;
    view.querySelector('#docs-retry').addEventListener('click', () => again({ force: true }));
    return board.slug;
  }
  if (!isCurrent()) return board.slug;
  const posts = await postsP;
  if (!isCurrent()) return board.slug;
  const seq = ++listSeq;
  const current = () => isCurrent() && seq === listSeq;
  const state = { dates: cachedDocDates(path, list.files, { created: true }).dates, loading: false, note: '', del: { ready: false, map: new Map() }, mv: { ready: false, map: new Map() }, delNote: '', busy: false };
  const delPath = (name) => { try { return docDeletePath(path, name); } catch { return null; } };
  view.innerHTML = `${head(`<span class="board-total">${posts.length ? `문서 ${list.files.length}개 · 글 ${posts.length}개` : `${list.files.length}개의 문서`}</span>`)}
    ${list.note ? `<p class="docs-note" role="status">${esc(list.note)} <button class="btn btn-small" type="button" id="docs-retry">↻ 다시 시도</button></p>` : ''}
    ${list.files.length ? `<div class="docs-sort"><span class="docs-sort-status" id="docs-dates-status" aria-live="polite"></span></div>` : ''}
    <div id="docs-dates-note"></div>
    <p class="docs-note docs-del-note" id="docs-del-note" role="alert" hidden></p>
    <ul class="post-list docs-list" aria-label="${esc(board.name)} 문서 목록"></ul>`;
  const ul = view.querySelector('.docs-list');
  const draw = () => {
    const docHtml = (f) => {
      const kind = DOC_KINDS[f.kind];
      const date = state.dates[f.name];
      const pending = state.del.ready && state.del.map.has(delPath(f.name));
      const moveHtml = pending ? '' : docMoveActions(state.mv, checked, delPath(f.name), f.name);
      const actions = docDeleteActions(state.del, delPath(f.name), f.name) || (moveHtml ? `<div class="doc-actions">${moveHtml}</div>` : '');
      return `
    <li class="post-card doc-card${actions ? ' has-actions' : ''}${pending ? ' doc-pending-delete' : ''}" data-file="${esc(f.name)}"${date ? ` data-date="${esc(date)}"` : ''}>
      <div class="post-card-body">
        <div class="post-card-title">
          <span class="doc-kind" title="${esc(kind.label)}" aria-hidden="true">${kind.icon}</span>
          ${docLink(board, path, f)}
          ${docExt(f.name) ? `<span class="doc-ext">${esc(docExt(f.name))}</span>` : ''}
        </div>
        <div class="post-card-meta">${date ? `<span class="meta-date" title="${esc(formatDocDateFull(date))} 처음 올림">${esc(formatDocDate(date))}</span>` : ''}<span class="meta-author">${esc(kind.label)}</span><span class="meta-size">${esc(formatSize(f.size))}</span><span class="meta-name">${esc(f.name)}</span></div>
      </div>
      ${docReadLink(board.slug, f.name)}
      ${actions}
    </li>`;
    };
    // 문서(생성일)와 글(작성일)을 새것부터 섞고, 날짜를 모르는 문서는 맨 아래 이름순 (sortDocs와 같은 규칙)
    const sortedDocs = sortDocs(list.files, state.dates);
    const at = (v) => { const n = Date.parse(v ?? ''); return Number.isNaN(n) ? null : n; };
    const dated = [
      ...sortedDocs.filter((f) => at(state.dates[f.name]) != null).map((f) => ({ t: at(state.dates[f.name]), html: () => docHtml(f) })),
      ...posts.map((p) => ({ t: at(p.created_at) ?? 0, html: () => postRow(p) })),
    ].sort((a, b) => b.t - a.t);
    const rows = [...dated, ...sortedDocs.filter((f) => at(state.dates[f.name]) == null).map((f) => ({ html: () => docHtml(f) }))].map((r) => r.html()).join('');
    ul.innerHTML = rows || '<li class="post-empty empty">이 폴더에는 아직 파일이 없어요.</li>';
    if (posts.length) afterRows?.(ul);
    const status = view.querySelector('#docs-dates-status');
    if (status) status.textContent = state.loading ? '생성일 확인 중…' : '';
    const noteBox = view.querySelector('#docs-dates-note');
    noteBox.innerHTML = state.note
      ? `<p class="docs-note docs-dates-note" role="status">${esc(state.note)} <button class="btn btn-small" type="button" id="docs-dates-retry">↻ 다시 시도</button></p>`
      : '';
    noteBox.querySelector('#docs-dates-retry')?.addEventListener('click', () => loadDates());
    const delNote = view.querySelector('#docs-del-note');
    delNote.hidden = !state.delNote;
    delNote.textContent = state.delNote;
    ul.querySelectorAll('.doc-del-btn, .doc-check-btn').forEach((b) => { b.disabled = state.busy; });
  };
  ul.addEventListener('click', (e) => { if (e.target.closest('.doc-card a.post-title-link')) rememberDocScroll(); });
  // 관리자: 대기 중인 확인완료(이동) 요청 읽기 (R0036 전이거나 관리자가 아니면 단추 없음)
  const loadMoves = async () => {
    if (!checked || !api?.docMoveRequests) return;
    let res;
    try { res = await api.docMoveRequests(); } catch { res = { ready: false, items: [] }; }
    if (!current()) return;
    state.mv = { ready: Boolean(res?.ready), map: new Map((res?.items ?? []).map((r) => [r.path, r])) };
    draw();
  };
  ul.addEventListener('click', async (e) => {
    const req = e.target.closest('[data-move-req]');
    const cancel = e.target.closest('[data-move-cancel]');
    if ((!req && !cancel) || state.busy || !api) return;
    e.preventDefault();
    const name = (req ?? cancel).dataset.moveReq ?? cancel.dataset.moveCancel;
    const docPath = delPath(name);
    if (!docPath) return;
    if (req && !confirm(`「${docTitle(name)}」을(를) ${checked.name}(으)로 옮길까요?\n정리할 때 옮겨져요.`)) return;
    state.busy = true;
    state.delNote = '';
    draw();
    try {
      if (req) await api.requestDocMove(docPath, checked.to); else await api.cancelDocMove(docPath);
    } catch (err) {
      state.delNote = `⚠ ${req ? '확인완료 요청' : '확인완료 취소'}를 하지 못했어요: ${err?.message ?? err}`;
    }
    state.busy = false;
    if (!current()) return;
    await loadMoves();
    draw();
  });
  // 관리자: 대기 중인 삭제 요청 읽기 (관리자가 아니거나 R0013 전이면 ready: false → 단추 없음, 안내도 없음)
  const loadDeletes = async () => {
    if (!api?.docDeleteRequests) return;
    let res;
    try { res = await api.docDeleteRequests(); } catch { res = { ready: false, items: [] }; }
    if (!current()) return;
    state.del = { ready: Boolean(res?.ready), map: docDeleteIndex(res?.items) };
    draw();
  };
  // ↩ 삭제 요청 취소 (카드 단추, 목록에 한 번만 걸어 둔다). 🗑 삭제 요청 단추는 없다
  ul.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-cancel]');
    if (!btn || state.busy || !api) return;
    e.preventDefault();
    const docPath = delPath(btn.dataset.delCancel);
    if (!docPath) return;
    state.busy = true;
    state.delNote = '';
    draw();
    try {
      await api.cancelDocDelete(docPath);
    } catch (err) {
      state.delNote = `⚠ 삭제 요청을 취소하지 못했어요: ${err?.message ?? err}`;
    }
    state.busy = false;
    if (!current()) return;
    await loadDeletes();
    draw();
  });
  // 모자란 수정일 받기 (저장해 둔 것은 묻지 않음). 실패해도 목록은 그대로
  const loadDates = async () => {
    if (!list.files.length || cachedDocDates(path, list.files, { created: true }).need.length === 0) { state.note = ''; draw(); return; }
    state.loading = true;
    state.note = '';
    draw();
    let result;
    try { result = await fetchDocDates(path, list.files, { fetch: fetchFn, created: true }); } catch (err) { result = { dates: state.dates, missing: [], error: err }; }
    if (!current()) return;
    state.loading = false;
    state.dates = { ...state.dates, ...result.dates };
    state.note = docDatesNote(result, '생성일');
    draw();
  };
  view.querySelector('#docs-retry')?.addEventListener('click', () => again({ force: true }));
  draw();
  loadDates();
  loadDeletes();
  loadMoves();
  return board.slug;
}

async function renderDocFile({ view, board, name, isCurrent, fetchFn }) {
  let path;
  try { path = cleanDocsPath(board.docsPath ?? ''); } catch (err) { view.innerHTML = `<div class="empty"><p>${esc(err.message)}</p></div>`; return board.slug; }
  // 목록으로 돌아가기: 링크 글자 대신 단추 (사용자 지시로 문서 보기 화면에 링크 모양을 두지 않는다)
  const back = `<button class="btn btn-small doc-back" type="button" id="doc-back">‹ ${esc(board.name)}</button>`;
  const listHash = `#/board/${encodeURIComponent(board.slug)}`;
  const bindBack = () => view.querySelector('#doc-back')?.addEventListener('click', () => goDocList(listHash));
  // 뒤로 가기가 앱을 끄지 않게. 전체 화면이 열려 있으면 그것만 닫는다
  arrangeDocBack(listHash, () => { if (!docFullscreenOpen()) return false; closeDocFullscreen(); return true; });
  if (!isSafeSegment(name)) {
    view.innerHTML = `<div class="doc-toolbar">${back}</div><div class="empty"><p>파일 이름이 올바르지 않아요.</p></div>`;
    bindBack();
    return board.slug;
  }
  const kind = docKind(name);
  const info = DOC_KINDS[kind];
  const readButton = canRead(name) ? '<button class="btn btn-small doc-read-open" type="button" id="doc-read">🔊 읽기</button>' : '';
  const bindRead = () => view.querySelector('#doc-read')?.addEventListener('click', () => { unlockSpeech(); location.hash = readHref(board.slug, name); });
  const raw = docsRawUrl(path, name);
  // 파일 경로(Docs/폴더/파일) 글자는 주소처럼 보여 빼고 종류만 남긴다. 미리 볼 수 없는 형식·HTML에는 전체 화면 단추가 없다
  // HTML 문서는 화면 안에서 보지 않는다(작업 로그 43장): 예전 링크로 들어온 경우 새 창 열기 링크만 보여 준다
  if (kind === 'html') {
    let href = null;
    try { href = docSiteHref(path, name); } catch { /* 위 isSafeSegment가 걸러서 오지 않음 */ }
    document.title = `${docTitle(name)} - ${board.name} - J-Board`;
    view.innerHTML = `
    <div class="doc-toolbar">${back}${readButton}</div>
    <article class="post doc-view" data-kind="html">
      <header class="post-header">
        <h1 class="post-title"><span class="doc-kind" aria-hidden="true">${info.icon}</span>${esc(docTitle(name))}</h1>
        <div class="post-meta"><span>${esc(info.label)}</span></div>
      </header>
      <div class="doc-body" id="doc-body"><a class="btn doc-open-new" id="doc-open-new" href="${esc(href)}"${htmlTarget()}>${opensInSameWindow() ? '문서 열기' : '새 창에서 열기'}</a></div>
    </article>`;
    bindBack();
    bindRead();
    return board.slug;
  }
  const fsButton = kind === 'other' ? ''
    : `<button class="btn btn-small doc-fs-open" type="button" id="doc-fs-open" aria-label="문서 전체 화면으로 보기">⛶ 전체 화면</button>`;
  const top = `
    <div class="doc-toolbar">${back}
      ${readButton}
      ${fsButton}
    </div>
    <article class="post doc-view" data-kind="${esc(kind)}">
      <header class="post-header">
        <h1 class="post-title"><span class="doc-kind" aria-hidden="true">${info.icon}</span>${esc(docTitle(name))}</h1>
        <div class="post-meta"><span>${esc(info.label)}</span></div>
      </header>
      <div class="doc-body" id="doc-body"><p class="empty">불러오는 중…</p></div>
      <button class="doc-fs-close" type="button" id="doc-fs-close" aria-label="전체 화면 닫기" title="전체 화면 닫기" hidden>✕</button>
    </article>`;
  view.innerHTML = top;
  bindBack();
  bindRead();
  const article = view.querySelector('.doc-view');
  view.querySelector('#doc-fs-open')?.addEventListener('click', (e) => openDocFullscreen(article, e.currentTarget));
  view.querySelector('#doc-fs-close').addEventListener('click', () => closeDocFullscreen());
  const body = view.querySelector('#doc-body');
  // 문서 속 다른 문서 링크는 방문 기록을 바꿔치기한다 (뒤로 가기 한 번이면 목록)
  body.addEventListener('click', (e) => {
    const a = e.target.closest('.doc-markdown a[href^="#/board/"]');
    if (!a || !a.getAttribute('href').startsWith(`${listHash}?file=`)) return;
    e.preventDefault();
    replaceDoc(a.getAttribute('href'));
  });
  document.title = `${docTitle(name)} - ${board.name} - J-Board`;
  const fail = (err) => {
    if (!isCurrent()) return;
    body.innerHTML = errorBox(err, 'doc-retry');
    body.querySelector('#doc-retry').addEventListener('click', () => renderDocFile({ view, board, name, isCurrent, fetchFn }));
  };
  try {
    if (kind === 'image') {
      body.innerHTML = `<img class="doc-image" src="${esc(raw)}" alt="${esc(name)}" referrerpolicy="no-referrer">`;
      body.querySelector('img').addEventListener('error', () => fail(new DocsError('그림을 받지 못했어요. 지워졌거나 이름이 바뀌었을 수 있어요.', { kind: 'notfound' })), { once: true });
    } else if (kind === 'pdf') {
      let res;
      try { res = await fetchFn(raw); } catch { throw new DocsError('파일을 받지 못했어요. 인터넷 연결을 확인해 주세요.', { kind: 'network' }); }
      if (!res.ok) throw new DocsError(res.status === 404 ? '파일을 찾을 수 없어요.' : `파일을 받지 못했어요 (응답 ${res.status}).`, { kind: res.status === 404 ? 'notfound' : 'http', status: res.status });
      const blob = new Blob([await res.arrayBuffer()], { type: 'application/pdf' });
      if (!isCurrent()) return board.slug;
      if (blob.size > info.maxBytes) {
        body.innerHTML = `<p class="empty">파일이 커서(${esc(formatSize(blob.size))}) 여기서는 보이지 않아요.</p>`;
      } else {
        pdfUrl = URL.createObjectURL(blob);
        body.innerHTML = `<iframe class="doc-pdf" src="${esc(pdfUrl)}" title="${esc(name)}"></iframe>`;
      }
    } else if (kind === 'other') {
      body.innerHTML = `<p class="empty">이 형식(${esc(docExt(name) || '확장자 없음')})은 미리 볼 수 없어요.</p>`;
    } else {
      const text = await readDocText(path, name, { fetch: fetchFn });
      if (!isCurrent()) return board.slug;
      if (text.length > info.maxBytes) {
        body.innerHTML = `<p class="empty">파일이 커서 여기서는 보이지 않아요.</p>`;
      } else if (kind === 'markdown') {
        const html = markdownToHtml(text, { rawBase: docsRawUrl(path), rawPrefix: docsRawPrefix(), linkFor: (file) => fileHref(board.slug, file) });
        body.innerHTML = `<div class="jb-rich doc-markdown">${docsSanitizer().sanitize(html)}</div>`;
      } else {
        body.innerHTML = `<pre class="doc-text">${esc(text)}</pre>`;
      }
    }
  } catch (err) {
    fail(err);
  }
  return board.slug;
}

// 읽어 주기 화면 (#/board/<주소>?read=<파일>): HTML은 이 사이트의 원래 문서를, 마크다운·글은 보기 화면과 같은 방식으로 바꿔 띄운다
function renderDocRead({ view, board, name, fetchFn }) {
  // 로그인 뒤 내용을 받는 비공개 문서 껍데기: 문서 목록을 골라 읽는 화면으로 (js/private-docs.js)
  try {
    if (`${cleanDocsPath(board.docsPath ?? '')}/${name}` === PRIVATE_SHELL) { location.replace(privateHref()); return board.slug; }
  } catch { /* 경로 오류는 아래에서 알린다 */ }
  const listHash = `#/board/${encodeURIComponent(board.slug)}`;
  arrangeDocBack(listHash, () => false);
  // 앞 방문 기록(목록·보기 화면)으로. 방문 기록을 못 쓰는 경우만 목록 주소로
  const close = () => { if (history.state?.docEntry) history.back(); else location.hash = listHash; };
  document.title = `${docTitle(name)} 읽기 - ${board.name} - J-Board`;
  openReader({
    host: view, title: docTitle(name), docKey: `${board.slug}/${name}`, onClose: close,
    // 문서 속 다른 문서 링크: 그 폴더의 문서 게시판에서 이어 읽는다 (없으면 false → 새 창)
    onLink: (to) => {
      const folderOf = (b) => { try { return b.docsPath ? cleanDocsPath(b.docsPath) : null; } catch { return null; } };
      const target = to.slug ? BOARDS.find((b) => b.slug === to.slug)
        : [board, ...BOARDS].find((b) => folderOf(b) === to.folder);
      if (!target || !isSafeSegment(to.name) || !canRead(to.name)) return false;
      unlockSpeech();
      location.hash = readHref(target.slug, to.name);
      return true;
    },
    load: async () => {
      const path = cleanDocsPath(board.docsPath ?? '');
      if (!isSafeSegment(name) || !canRead(name)) throw new DocsError('읽어 줄 수 없는 파일이에요.', { kind: 'badname' });
      const kind = docKind(name);
      if (kind === 'html') {
        const src = new URL(docSiteHref(path, name), document.baseURI).href;
        let res;
        try { res = await fetchFn(src); } catch { throw new DocsError('파일을 받지 못했어요. 인터넷 연결을 확인해 주세요.', { kind: 'network' }); }
        if (!res.ok) throw new DocsError(res.status === 404 ? '이 사이트에는 아직 그 문서가 없어요.' : `파일을 받지 못했어요 (응답 ${res.status}).`, { kind: 'http', status: res.status });
        return { src, open: { href: docSiteHref(path, name), same: opensInSameWindow() } };
      }
      const text = await readDocText(path, name, { fetch: fetchFn });
      if (text.length > DOC_KINDS[kind].maxBytes) throw new DocsError('파일이 커서 읽어 줄 수 없어요.');
      if (kind === 'markdown') {
        const html = markdownToHtml(text, { rawBase: docsRawUrl(path), rawPrefix: docsRawPrefix(), linkFor: (file) => fileHref(board.slug, file) });
        return { srcdoc: readerSrcdoc(docsSanitizer().sanitize(html)) };
      }
      return { srcdoc: readerSrcdoc(text.split(/\n\s*\n/).map((p) => `<p style="white-space:pre-wrap">${esc(p)}</p>`).join('')) };
    },
  });
  return board.slug;
}

// ── 전체 화면 (2026-12-04 사용자 지시 "전체화면 버튼 만들어서 우리 프레임 없이 전체 화면으로 볼 수 있도록") ──
// 기본은 앱 안 전체 화면: 문서 상자(.doc-view)를 화면 전체에 덮고(position: fixed; inset: 0) 앱 틀(위 메뉴·사이드 메뉴·하단·제목줄)은 가린다.
// 휴대폰(iOS Safari처럼 요소 전체 화면이 없는 곳)에서도 되도록 이것을 기본으로 하고, 브라우저가 되면 Fullscreen API도 덧붙인다(실패해도 앱 안 모드로 계속).
// 나오기: ✕ 단추·Esc·뒤로가기. 닫으면 원래 스크롤 위치·문서 상태 그대로 (문서를 다시 그리지 않는다).
// HTML 문서의 sandbox="" iframe은 그대로 옮기지 않고 그 자리에서 크기만 바뀐다 → 보안 규칙(sandbox·srcdoc)이 그대로다.
let fs = null; // { article, opener, scrollY, pushed, onKey, onPop, onFsChange }

const fsElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

export function docFullscreenOpen() { return !!fs; }

export function openDocFullscreen(article, opener = null) {
  if (fs || !article) return;
  const state = { article, opener, scrollY: window.scrollY, pushed: false };
  fs = state;
  // 뒤로가기로 닫기: 같은 주소로 방문 기록을 하나 넣는다 (주소가 같아 hashchange·다시 그리기는 일어나지 않는다).
  // 스크롤을 막기 전에 넣어야 지금 스크롤 위치가 그 기록에 남는다
  try { history.pushState({ docFullscreen: true }, '', location.href); state.pushed = true; } catch { /* 방문 기록을 못 쓰면 뒤로가기만 안 된다 */ }
  article.classList.add('doc-fs');
  document.documentElement.classList.add('doc-fs-on');
  const close = article.querySelector('#doc-fs-close');
  if (close) close.hidden = false;
  article.setAttribute('role', 'dialog');
  article.setAttribute('aria-modal', 'true');
  article.setAttribute('aria-label', '문서 전체 화면');
  state.onPop = () => { if (fs === state) { state.pushed = false; closeDocFullscreen(); } };
  state.onKey = (e) => { if (e.key === 'Escape' && fs === state) { e.preventDefault(); closeDocFullscreen(); } };
  // 브라우저 전체 화면을 Esc 등으로 빠져나오면 앱 안 전체 화면도 닫는다
  state.onFsChange = () => {
    if (fs !== state) return;
    if (fsElement()) state.native = true;
    else if (state.native) closeDocFullscreen();
  };
  window.addEventListener('popstate', state.onPop);
  document.addEventListener('keydown', state.onKey);
  document.addEventListener('fullscreenchange', state.onFsChange);
  document.addEventListener('webkitfullscreenchange', state.onFsChange);
  const req = article.requestFullscreen ?? article.webkitRequestFullscreen;
  if (req) {
    try {
      const p = req.call(article);
      if (p && typeof p.then === 'function') p.then(() => { if (fs === state) state.native = true; }, () => { /* 막혀도 앱 안 전체 화면으로 계속 */ });
      else state.native = !!fsElement();
    } catch { /* 지원하지 않으면 앱 안 전체 화면만 */ }
  }
  (close ?? article).focus?.({ preventScroll: true });
}

// fromRoute: 다른 화면으로 넘어가며 정리할 때 (방문 기록을 되돌리지 않고 스크롤도 건드리지 않는다)
export function closeDocFullscreen({ fromRoute = false } = {}) {
  const state = fs;
  if (!state) return;
  fs = null;
  window.removeEventListener('popstate', state.onPop);
  document.removeEventListener('keydown', state.onKey);
  document.removeEventListener('fullscreenchange', state.onFsChange);
  document.removeEventListener('webkitfullscreenchange', state.onFsChange);
  const { article } = state;
  article.classList.remove('doc-fs');
  document.documentElement.classList.remove('doc-fs-on');
  article.removeAttribute('role');
  article.removeAttribute('aria-modal');
  article.removeAttribute('aria-label');
  const close = article.querySelector('#doc-fs-close');
  if (close) close.hidden = true;
  if (fsElement()) {
    const exit = document.exitFullscreen ?? document.webkitExitFullscreen;
    try { const p = exit?.call(document); p?.catch?.(() => {}); } catch { /* 무시 */ }
  }
  if (fromRoute) return;
  // ✕·Esc로 닫으면 넣어 둔 방문 기록을 하나 되돌린다 (주소가 같아 화면은 다시 그려지지 않는다)
  const y = state.scrollY;
  if (state.pushed && history.state?.docFullscreen) {
    window.addEventListener('popstate', () => window.scrollTo(0, y), { once: true });
    history.back();
  }
  // 브라우저가 방문 기록의 스크롤을 되살리며 덮어쓸 수 있어 한 번 더 맞춘다
  window.scrollTo(0, y);
  requestAnimationFrame(() => window.scrollTo(0, y));
  setTimeout(() => window.scrollTo(0, y), 50);
  if (state.opener?.isConnected) state.opener.focus({ preventScroll: true });
}

// 관리자 화면: Docs 아래 폴더 고르기 (폴더마다 목록 조회 1번, 5분 저장). 고르면 onPick(경로)
// box: 고르는 창을 그릴 곳
export async function openDocsPicker(box, { start = '', onPick, fetchFn = globalThis.fetch }) {
  const show = async (path, force = false) => {
    box.hidden = false;
    box.innerHTML = `<p class="admin-help">불러오는 중… <code>${esc(docsFullPath(path))}</code></p>`;
    let list;
    try {
      list = await listDocs(path, { fetch: fetchFn, force });
    } catch (err) {
      box.innerHTML = errorBox(err, 'docs-pick-retry');
      box.querySelector('#docs-pick-retry').addEventListener('click', () => show(path, true));
      return;
    }
    const up = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    box.innerHTML = `
      <div class="docs-picker-head"><strong><code>${esc(docsFullPath(path))}</code></strong>
        <button class="btn btn-small btn-primary" type="button" data-pick="${esc(path)}">이 폴더 고르기</button>
        ${path ? `<button class="btn btn-small" type="button" data-open="${esc(up)}">‹ 위로</button>` : ''}</div>
      ${list.note ? `<p class="admin-help">${esc(list.note)}</p>` : ''}
      <ul class="docs-picker-list">
        ${list.dirs.map((d) => { const p = path ? `${path}/${d}` : d; return `<li><button class="btn btn-small" type="button" data-open="${esc(p)}">📁 ${esc(d)}</button></li>`; }).join('') || '<li class="admin-help">하위 폴더가 없어요.</li>'}
      </ul>
      <p class="admin-help">이 폴더의 파일 ${list.files.length}개</p>`;
    box.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => show(b.dataset.open)));
    box.querySelector('[data-pick]').addEventListener('click', (e) => { onPick(e.currentTarget.dataset.pick); box.hidden = true; });
  };
  let first = '';
  try { first = cleanDocsPath(start); } catch { first = ''; }
  await show(first);
}
