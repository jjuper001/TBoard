// 문서 게시판 화면 (게시판 종류 "문서", 설계 docs/board-types/design.md 3-3)
// 목록: #/board/<주소> — Docs/<docs_path>의 파일을 글 목록과 같은 카드로
// 보기: #/board/<주소>?file=<파일 이름> — 마크다운(정화)·HTML(sandbox iframe)·텍스트(pre)·PDF(Blob iframe)·이미지(img)
// 글쓰기·댓글·채팅은 없다. 내용은 DB가 아니라 파일 (규칙·주소는 js/docs-board.js, 저장소는 js/config.js의 DOCS_SOURCE)
import createDOMPurify from '../vendor/purify-3.5.0.js';
import {
  DOC_KINDS, DocsError, cleanDocsPath, createDocsSanitizer, docKind, docTitle, docsRawUrl, docsWebUrl, docsFullPath, formatSize,
  htmlDocSrcdoc, isSafeSegment, listDocs, markdownToHtml, readDocText, docsRawPrefix, docExt,
} from './docs-board.js';

let sanitizer = null;
const docsSanitizer = () => (sanitizer ??= createDocsSanitizer(createDOMPurify));
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fileHref = (slug, name) => `#/board/${encodeURIComponent(slug)}?file=${encodeURIComponent(name)}`;
const PUBLIC_NOTE = '이 게시판의 파일은 공개 저장소에 있어 게시판을 비공개로 해도 파일 내용은 누구나 볼 수 있어요.';
let pdfUrl = null; // 지난 PDF 보기의 Blob 주소 (다음 화면에서 풀어 준다)

function errorBox(err, retryId) {
  const ratelimit = err instanceof DocsError && err.kind === 'ratelimit';
  return `<div class="docs-error empty" role="alert" data-kind="${esc(err?.kind ?? 'error')}">
      <p>${ratelimit ? '⏳ ' : '⚠ '}${esc(err?.message ?? String(err))}</p>
      <button class="btn" type="button" id="${retryId}">↻ 다시 시도</button>
    </div>`;
}

// 문서 게시판 그리기 → 그 게시판 주소 (메뉴에서 강조)
export async function renderDocsBoard({ view, board, params, isCurrent, fetchFn = globalThis.fetch, force = false }) {
  if (pdfUrl) { URL.revokeObjectURL(pdfUrl); pdfUrl = null; }
  const file = params.get('file');
  if (file) return renderDocFile({ view, board, name: file, isCurrent, fetchFn });
  let path;
  try { path = cleanDocsPath(board.docsPath ?? ''); } catch (err) { path = null; view.innerHTML = `<div class="empty"><p>${esc(err.message)}</p></div>`; return board.slug; }
  const head = (extra = '') => `
    <div class="board-head">
      <h1 class="board-title"><span class="board-icon" aria-hidden="true">📄</span>${esc(board.name)}${extra}</h1>
    </div>
    <p class="docs-source">문서 폴더 <a href="${esc(docsWebUrl(path))}" target="_blank" rel="noopener noreferrer"><code>${esc(docsFullPath(path))}</code></a> · 글은 쓸 수 없어요</p>`;
  view.innerHTML = `${head()}<ul class="post-list docs-list" aria-busy="true"><li class="post-empty empty">문서 목록을 불러오는 중…</li></ul>`;
  let list;
  try {
    list = await listDocs(path, { fetch: fetchFn, force });
  } catch (err) {
    if (!isCurrent()) return board.slug;
    view.innerHTML = `${head()}${errorBox(err, 'docs-retry')}`;
    view.querySelector('#docs-retry').addEventListener('click', () => renderDocsBoard({ view, board, params, isCurrent, fetchFn, force: true }));
    return board.slug;
  }
  if (!isCurrent()) return board.slug;
  const rows = list.files.map((f) => {
    const kind = DOC_KINDS[f.kind];
    return `
    <li class="post-card doc-card" data-file="${esc(f.name)}">
      <div class="post-card-body">
        <div class="post-card-title">
          <span class="doc-kind" title="${esc(kind.label)}" aria-hidden="true">${kind.icon}</span>
          <a class="post-title-link" href="${esc(fileHref(board.slug, f.name))}">${esc(docTitle(f.name))}</a>
          ${docExt(f.name) ? `<span class="doc-ext">${esc(docExt(f.name))}</span>` : ''}
        </div>
        <div class="post-card-meta"><span class="meta-author">${esc(kind.label)}</span><span class="meta-size">${esc(formatSize(f.size))}</span><span class="meta-name">${esc(f.name)}</span></div>
      </div>
    </li>`;
  }).join('');
  view.innerHTML = `${head(`<span class="board-total">${list.files.length}개의 문서</span>`)}
    ${list.note ? `<p class="docs-note" role="status">${esc(list.note)} <button class="btn btn-small" type="button" id="docs-retry">↻ 다시 시도</button></p>` : ''}
    <ul class="post-list docs-list" aria-label="${esc(board.name)} 문서 목록">
      ${rows || '<li class="post-empty empty">이 폴더에는 아직 파일이 없어요.</li>'}
    </ul>
    ${list.dirs.length ? `<p class="docs-dirs">📁 하위 폴더 ${list.dirs.length}개(${list.dirs.map(esc).join(', ')})는 목록에 보이지 않아요. 보려면 그 폴더를 고른 문서 게시판을 따로 만들어요.</p>` : ''}
    <p class="docs-public-note">⚠ ${esc(PUBLIC_NOTE)}</p>`;
  view.querySelector('#docs-retry')?.addEventListener('click', () => renderDocsBoard({ view, board, params, isCurrent, fetchFn, force: true }));
  return board.slug;
}

async function renderDocFile({ view, board, name, isCurrent, fetchFn }) {
  let path;
  try { path = cleanDocsPath(board.docsPath ?? ''); } catch (err) { view.innerHTML = `<div class="empty"><p>${esc(err.message)}</p></div>`; return board.slug; }
  const back = `<a class="post-board" href="#/board/${encodeURIComponent(board.slug)}" id="doc-back">‹ ${esc(board.name)}</a>`;
  if (!isSafeSegment(name)) {
    view.innerHTML = `${back}<div class="empty"><p>파일 이름이 올바르지 않아요.</p></div>`;
    return board.slug;
  }
  const kind = docKind(name);
  const info = DOC_KINDS[kind];
  const web = docsWebUrl(path, name);
  const raw = docsRawUrl(path, name);
  const top = `${back}
    <article class="post doc-view" data-kind="${esc(kind)}">
      <header class="post-header">
        <h1 class="post-title"><span class="doc-kind" aria-hidden="true">${info.icon}</span>${esc(docTitle(name))}</h1>
        <div class="post-meta"><span>${esc(info.label)}</span><span>${esc(docsFullPath(path, name))}</span>
          <a href="${esc(web)}" target="_blank" rel="noopener noreferrer" id="doc-github">GitHub에서 보기 ↗</a></div>
      </header>
      <div class="doc-body" id="doc-body"><p class="empty">불러오는 중…</p></div>
    </article>`;
  view.innerHTML = top;
  const body = view.querySelector('#doc-body');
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
        body.innerHTML = `<p class="empty">파일이 커서(${esc(formatSize(blob.size))}) 여기서는 보이지 않아요. <a href="${esc(web)}" target="_blank" rel="noopener noreferrer">GitHub에서 보기</a></p>`;
      } else {
        pdfUrl = URL.createObjectURL(blob);
        body.innerHTML = `<iframe class="doc-pdf" src="${esc(pdfUrl)}" title="${esc(name)}"></iframe>`;
      }
    } else if (kind === 'other') {
      body.innerHTML = `<p class="empty">이 형식(${esc(docExt(name) || '확장자 없음')})은 미리 볼 수 없어요. <a href="${esc(web)}" target="_blank" rel="noopener noreferrer">GitHub에서 보기</a></p>`;
    } else {
      const text = await readDocText(path, name, { fetch: fetchFn });
      if (!isCurrent()) return board.slug;
      if (text.length > info.maxBytes) {
        body.innerHTML = `<p class="empty">파일이 커서 여기서는 보이지 않아요. <a href="${esc(web)}" target="_blank" rel="noopener noreferrer">GitHub에서 보기</a></p>`;
      } else if (kind === 'markdown') {
        const html = markdownToHtml(text, { rawBase: docsRawUrl(path), rawPrefix: docsRawPrefix(), linkFor: (file) => fileHref(board.slug, file) });
        body.innerHTML = `<div class="jb-rich doc-markdown">${docsSanitizer().sanitize(html)}</div>`;
      } else if (kind === 'html') {
        // 스크립트·폼·팝업·같은 출처 모두 금지 (sandbox=""), 내용은 srcdoc으로 (같은 사이트 주소로 열지 않는다)
        const frame = document.createElement('iframe');
        frame.className = 'doc-html';
        frame.setAttribute('sandbox', '');
        frame.setAttribute('referrerpolicy', 'no-referrer');
        frame.title = name;
        frame.srcdoc = htmlDocSrcdoc(text, docsRawUrl(path));
        body.replaceChildren(frame);
      } else {
        body.innerHTML = `<pre class="doc-text">${esc(text)}</pre>`;
      }
    }
  } catch (err) {
    fail(err);
  }
  return board.slug;
}

// 관리자 화면: Docs 아래 폴더 고르기 (폴더마다 GitHub API 1번, 5분 저장). 고르면 onPick(경로)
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
