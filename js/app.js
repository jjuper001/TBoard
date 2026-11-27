// 화면 그리기와 주소(#/...) 처리
import { BoardStore, BOARDS, LIMITS, boardName, memoryStorage } from './store.js';

const view = document.getElementById('view');
const PAGE_SIZE = 15;

// ── 도우미 ──────────────────────────────────────────────
const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);

const pad = (n) => String(n).padStart(2, '0');

function formatListDate(iso) {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}.`;
}

function formatFullDate(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}. ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2400);
}

function openStorage() {
  try {
    const key = '__ttt_test__';
    localStorage.setItem(key, '1');
    localStorage.removeItem(key);
    return { storage: localStorage, persistent: true };
  } catch {
    return { storage: memoryStorage(), persistent: false };
  }
}

async function loadSeed() {
  const res = await fetch('data/seed.json', { cache: 'no-store' });
  if (!res.ok) throw new Error('seed.json을 불러오지 못했습니다.');
  return res.json();
}

// 비밀번호 입력 창 (취소하면 null)
function askPassword(title) {
  const dialog = document.getElementById('password-dialog');
  const form = document.getElementById('password-form');
  const input = document.getElementById('password-input');
  document.getElementById('password-title').textContent = title;
  input.value = '';
  return new Promise((resolve) => {
    const finish = (value) => {
      form.removeEventListener('submit', onSubmit);
      document.getElementById('password-cancel').removeEventListener('click', onCancel);
      dialog.removeEventListener('cancel', onCancel);
      if (dialog.open) dialog.close();
      resolve(value);
    };
    const onSubmit = (e) => { e.preventDefault(); finish(input.value); };
    const onCancel = (e) => { e.preventDefault(); finish(null); };
    form.addEventListener('submit', onSubmit);
    document.getElementById('password-cancel').addEventListener('click', onCancel);
    dialog.addEventListener('cancel', onCancel);
    dialog.showModal();
    input.focus();
  });
}

// 작성자 이름 기억 (편의 기능)
const AUTHOR_KEY = 'ttt-board-author';
function rememberedAuthor() {
  try { return localStorage.getItem(AUTHOR_KEY) ?? ''; } catch { return ''; }
}
function rememberAuthor(name) {
  try { localStorage.setItem(AUTHOR_KEY, name); } catch { /* 무시 */ }
}

// ── 주소 해석 ───────────────────────────────────────────
// #/            → 전체글
// #/board/free?page=2&q=검색어
// #/post/12
// #/write?board=free
// #/edit/12
function parseRoute() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = hash.split('?');
  const params = new URLSearchParams(query);
  const parts = path.split('/').filter(Boolean);
  return { name: parts[0] ?? 'board', arg: parts[1], params };
}

function boardHref(slug, { page, q } = {}) {
  const params = new URLSearchParams();
  if (page && page > 1) params.set('page', page);
  if (q) params.set('q', q);
  const qs = params.toString();
  return `#/board/${slug}${qs ? `?${qs}` : ''}`;
}

// ── 사이드바 ────────────────────────────────────────────
function renderSidebar(store, activeBoard) {
  const counts = store.boardCounts();
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const item = (slug, name, count, extra = '') => `
    <li class="${extra}">
      <a href="${boardHref(slug)}" class="${slug === activeBoard ? 'active' : ''}">
        <span>${esc(name)}</span><span class="count">${count}</span>
      </a>
    </li>`;
  document.getElementById('board-menu').innerHTML =
    item('all', '전체글보기', total, 'menu-all') +
    BOARDS.map((b) => item(b.slug, b.name, counts[b.slug])).join('');

  const s = store.stats();
  document.getElementById('cafe-stats').innerHTML = `
    <div><dt>전체글</dt><dd>${s.posts}</dd></div>
    <div><dt>댓글</dt><dd>${s.comments}</dd></div>
    <div><dt>새글</dt><dd>${s.today}</dd></div>`;

  const write = document.querySelector('.btn-write');
  write.href = activeBoard && activeBoard !== 'all' ? `#/write?board=${activeBoard}` : '#/write';
}

// ── 목록 ────────────────────────────────────────────────
function postRow(post, { showBoard, notice = false }) {
  const label = notice
    ? '<span class="tag-notice">공지</span>'
    : post.id;
  return `
    <tr class="${notice ? 'notice' : ''}">
      <td class="col-no">${label}</td>
      <td class="col-title">
        ${showBoard && !notice ? `<span class="board-label">[${esc(boardName(post.board))}]</span>` : ''}
        <a class="post-title-link" href="#/post/${post.id}">${esc(post.title)}</a>
        ${post.commentCount ? `<span class="comment-count">[${post.commentCount}]</span>` : ''}
        ${post.isNew ? '<span class="badge-new" title="새 글">N</span>' : ''}
        <div class="post-meta-mobile">
          ${notice ? '<span class="tag-notice">공지</span> ' : ''}${esc(post.author)} · ${formatListDate(post.createdAt)} · 조회 ${post.views}
        </div>
      </td>
      <td class="col-author">${esc(post.author)}</td>
      <td class="col-date">${formatListDate(post.createdAt)}</td>
      <td class="col-views">${post.views}</td>
    </tr>`;
}

function pagination(slug, page, totalPages, q) {
  if (totalPages <= 1) return '';
  const blockSize = 10;
  const start = Math.floor((page - 1) / blockSize) * blockSize + 1;
  const end = Math.min(start + blockSize - 1, totalPages);
  let html = '';
  if (start > 1) html += `<a href="${boardHref(slug, { page: start - 1, q })}" aria-label="이전">‹ 이전</a>`;
  for (let i = start; i <= end; i++) {
    html += i === page
      ? `<span class="current" aria-current="page">${i}</span>`
      : `<a href="${boardHref(slug, { page: i, q })}">${i}</a>`;
  }
  if (end < totalPages) html += `<a href="${boardHref(slug, { page: end + 1, q })}" aria-label="다음">다음 ›</a>`;
  return `<nav class="pagination" aria-label="페이지">${html}</nav>`;
}

function renderList(store, slug, params) {
  const board = slug === 'all' || BOARDS.some((b) => b.slug === slug) ? slug : 'all';
  const q = params.get('q') ?? '';
  const result = store.listPosts({ board, q, page: params.get('page'), pageSize: PAGE_SIZE });
  const title = board === 'all' ? '전체글보기' : boardName(board);
  const showBoard = board === 'all';

  const rows = [
    ...result.notices.map((p) => postRow(p, { showBoard, notice: true })),
    ...result.posts.map((p) => postRow(p, { showBoard })),
  ].join('');

  view.innerHTML = `
    <div class="board-head">
      <h1 class="board-title">${esc(title)}<span class="board-total">${result.total}개의 글</span></h1>
      <form class="search" id="search-form" role="search">
        <input class="input" name="q" type="search" placeholder="제목·내용·작성자 검색" value="${esc(q)}" aria-label="검색어">
        <button class="btn" type="submit">검색</button>
      </form>
    </div>
    <table class="post-table">
      <thead>
        <tr>
          <th class="col-no" scope="col">번호</th>
          <th scope="col">제목</th>
          <th class="col-author" scope="col">작성자</th>
          <th class="col-date" scope="col">작성일</th>
          <th class="col-views" scope="col">조회</th>
        </tr>
      </thead>
      <tbody>
        ${rows || `<tr><td colspan="5" class="empty">${q ? `‘${esc(q)}’에 대한 검색 결과가 없어요.` : '아직 글이 없어요. 첫 글을 남겨 보세요!'}</td></tr>`}
      </tbody>
    </table>
    <div class="list-foot">
      <a class="btn btn-primary" href="#/write${board !== 'all' ? `?board=${board}` : ''}">글쓰기</a>
    </div>
    ${pagination(board, result.page, result.totalPages, q)}`;

  view.querySelector('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const keyword = new FormData(e.currentTarget).get('q').toString().trim();
    location.hash = boardHref(board, { q: keyword });
  });
  document.title = `${title} - TTT 카페`;
  return board;
}

// ── 글 보기 ─────────────────────────────────────────────
function renderPost(store, id) {
  // 같은 글을 새로고침할 때마다 조회수가 오르지 않도록 세션당 한 번만 센다
  const seenKey = `ttt-seen-${id}`;
  let countView = true;
  try {
    countView = !sessionStorage.getItem(seenKey);
    sessionStorage.setItem(seenKey, '1');
  } catch { /* 무시 */ }

  const post = store.getPost(id, { countView });
  const initial = esc(post.author.slice(0, 1));

  const comments = post.comments.map((c) => `
    <li class="comment">
      <div class="avatar" aria-hidden="true">${esc(c.author.slice(0, 1))}</div>
      <div>
        <div class="comment-author">${esc(c.author)}${c.author === post.author ? ' <span class="tag-notice">작성자</span>' : ''}</div>
        <p class="comment-text">${esc(c.content)}</p>
        <div class="comment-date">${formatFullDate(c.createdAt)}</div>
      </div>
      <button class="btn btn-small btn-ghost" type="button" data-delete-comment="${c.id}">삭제</button>
    </li>`).join('');

  view.innerHTML = `
    <article>
      <a class="post-board" href="${boardHref(post.board)}">${esc(boardName(post.board))} ›</a>
      <h1 class="post-title">${esc(post.title)}</h1>
      <div class="post-info">
        <span class="post-author"><span class="avatar" aria-hidden="true">${initial}</span>${esc(post.author)}</span>
        <span>${formatFullDate(post.createdAt)}${post.updatedAt ? ' (수정됨)' : ''}</span>
        <span>조회 ${post.views}</span>
        <span>댓글 ${post.comments.length}</span>
      </div>
      <div class="post-body">${esc(post.content)}</div>
      <div class="post-actions">
        <div>
          <a class="btn" href="${boardHref(post.board)}">목록</a>
        </div>
        <div>
          <a class="btn" href="#/edit/${post.id}">수정</a>
          <button class="btn btn-danger" type="button" id="btn-delete-post">삭제</button>
        </div>
      </div>
    </article>

    <section class="comments" aria-labelledby="comments-title">
      <h2 class="comments-title" id="comments-title">댓글 <em>${post.comments.length}</em></h2>
      <ul class="comment-list">${comments}</ul>
      <form class="comment-form" id="comment-form">
        <div class="comment-form-row">
          <input class="input" name="author" placeholder="닉네임" maxlength="${LIMITS.author}" value="${esc(rememberedAuthor())}" aria-label="닉네임" required>
          <input class="input" name="password" type="password" placeholder="비밀번호" maxlength="${LIMITS.passwordMax}" aria-label="비밀번호" autocomplete="new-password" required>
        </div>
        <textarea class="input" name="content" placeholder="댓글을 남겨보세요" maxlength="${LIMITS.comment}" aria-label="댓글 내용" required></textarea>
        <p class="error" id="comment-error"></p>
        <div class="comment-form-foot"><button class="btn btn-primary btn-small" type="submit">등록</button></div>
      </form>
    </section>`;

  view.querySelector('#btn-delete-post').addEventListener('click', async () => {
    const pw = await askPassword('글 삭제');
    if (pw === null) return;
    try {
      await store.deletePost(post.id, pw);
      toast('글을 삭제했어요.');
      location.hash = boardHref(post.board);
    } catch (err) {
      toast(err.message);
    }
  });

  view.querySelectorAll('[data-delete-comment]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pw = await askPassword('댓글 삭제');
      if (pw === null) return;
      try {
        await store.deleteComment(post.id, btn.dataset.deleteComment, pw);
        toast('댓글을 삭제했어요.');
        render();
      } catch (err) {
        toast(err.message);
      }
    });
  });

  view.querySelector('#comment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    try {
      await store.addComment(post.id, data);
      rememberAuthor(data.author.trim());
      render();
      toast('댓글을 등록했어요.');
    } catch (err) {
      view.querySelector('#comment-error').textContent = err.message;
    }
  });

  document.title = `${post.title} - TTT 카페`;
  return post.board;
}

// ── 글쓰기 / 수정 ───────────────────────────────────────
function renderForm(store, { editId, board }) {
  const editing = editId !== undefined;
  const post = editing ? store.getPost(editId) : null;
  const selected = post?.board ?? (BOARDS.some((b) => b.slug === board) ? board : 'free');

  view.innerHTML = `
    <h1 class="write-title">${editing ? '글 수정' : '카페 글쓰기'}</h1>
    <form class="form-grid" id="post-form" novalidate>
      <div class="field">
        <label for="f-board">게시판</label>
        <select class="input" id="f-board" name="board">
          ${BOARDS.map((b) => `<option value="${b.slug}" ${b.slug === selected ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="f-title">제목</label>
        <input class="input" id="f-title" name="title" maxlength="${LIMITS.title}" value="${esc(post?.title)}" placeholder="제목을 입력해 주세요" required>
      </div>
      <div class="field">
        <label for="f-content">내용</label>
        <textarea class="input" id="f-content" name="content" maxlength="${LIMITS.content}" placeholder="내용을 입력하세요" required>${esc(post?.content)}</textarea>
      </div>
      ${editing ? '' : `
      <div class="form-row">
        <div class="field">
          <label for="f-author">닉네임</label>
          <input class="input" id="f-author" name="author" maxlength="${LIMITS.author}" value="${esc(rememberedAuthor())}" required>
        </div>
        <div class="field">
          <label for="f-password">비밀번호 <span class="hint">수정·삭제할 때 필요해요 (${LIMITS.passwordMin}자 이상)</span></label>
          <input class="input" id="f-password" name="password" type="password" maxlength="${LIMITS.passwordMax}" autocomplete="new-password" required>
        </div>
      </div>`}
      <p class="error" id="form-error"></p>
      <div class="form-actions">
        <a class="btn" href="${editing ? `#/post/${post.id}` : boardHref(selected)}">취소</a>
        <button class="btn btn-primary" type="submit">${editing ? '수정 완료' : '등록'}</button>
      </div>
    </form>`;

  view.querySelector('#post-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const errorEl = view.querySelector('#form-error');
    errorEl.textContent = '';
    try {
      if (editing) {
        const pw = await askPassword('글 수정');
        if (pw === null) return;
        await store.updatePost(post.id, { ...data, password: pw });
        toast('글을 수정했어요.');
        location.hash = `#/post/${post.id}`;
      } else {
        const id = await store.createPost(data);
        rememberAuthor(data.author.trim());
        toast('글을 등록했어요.');
        location.hash = `#/post/${id}`;
      }
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });

  document.title = `${editing ? '글 수정' : '글쓰기'} - TTT 카페`;
  if (!editing) view.querySelector('#f-title').focus();
  return selected;
}

// ── 백업 (JSON 내보내기 / 가져오기 / 초기화) ───────────
function setupBackup(store) {
  document.getElementById('btn-export').addEventListener('click', () => {
    const d = new Date();
    const name = `ttt-board-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
    const url = URL.createObjectURL(new Blob([store.exportJSON()], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`${name} 파일로 내보냈어요.`);
  });

  const fileInput = document.getElementById('file-import');
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    if (!confirm('지금 있는 글을 모두 지우고 이 파일의 내용으로 바꿀까요?')) return;
    try {
      store.importJSON(await file.text());
      toast('JSON 파일을 불러왔어요.');
      location.hash = '#/';
      render();
    } catch (err) {
      toast(err.message);
    }
  });

  document.getElementById('btn-reset').addEventListener('click', async () => {
    if (!confirm('이 브라우저에 저장된 글을 모두 지우고 기본 글로 되돌릴까요?')) return;
    await store.reset(loadSeed);
    toast('기본 상태로 되돌렸어요.');
    location.hash = '#/';
    render();
  });
}

// ── 시작 ────────────────────────────────────────────────
let store;

function render() {
  const { name, arg, params } = parseRoute();
  let active = 'all';
  try {
    if (name === 'post') active = renderPost(store, arg);
    else if (name === 'write') active = renderForm(store, { board: params.get('board') });
    else if (name === 'edit') active = renderForm(store, { editId: arg });
    else active = renderList(store, name === 'board' ? arg ?? 'all' : 'all', params);
  } catch (err) {
    view.innerHTML = `
      <div class="empty">
        <p>${esc(err.message)}</p>
        <a class="btn" href="#/">전체글보기로 가기</a>
      </div>`;
  }
  renderSidebar(store, active);
  window.scrollTo(0, 0);
}

async function start() {
  const { storage, persistent } = openStorage();
  store = await BoardStore.load(storage, loadSeed);
  setupBackup(store);
  if (!persistent) {
    document.querySelector('.topbar-note').textContent =
      '이 브라우저는 저장소를 쓸 수 없어 새로고침하면 글이 사라져요';
  }
  window.addEventListener('hashchange', render);
  render();
}

start();
