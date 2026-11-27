// 화면 그리기와 주소(#/...) 처리
import { createApi, BOARDS, LIMITS, boardName } from './api.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const view = document.getElementById('view');
const PAGE_SIZE = 15;

// ── 도우미 ──────────────────────────────────────────────
const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[ch]);

const pad = (n) => String(n).padStart(2, '0');

// 비회원 아이콘 (작은 사람 모양). 비회원이 쓴 글·댓글 앞에 붙인다
const GUEST_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.4" r="2.6"/><path d="M3 13.6c.6-2.6 2.6-4.1 5-4.1s4.4 1.5 5 4.1"/></svg>';
const guestMark = (isGuest) =>
  isGuest ? `<span class="guest-mark" title="비회원">${GUEST_ICON}<span class="sr-only">비회원</span></span>` : '';
const authorHtml = (name, isGuest) => `${guestMark(isGuest)}${esc(name)}`;

// 비회원으로 들어온 이름 (이 브라우저에만 기억)
const GUEST_KEY = 'ttt-guest-name';
function guestName() {
  try { return localStorage.getItem(GUEST_KEY) ?? ''; } catch { return ''; }
}
function setGuestName(name) {
  try {
    if (name) localStorage.setItem(GUEST_KEY, name);
    else localStorage.removeItem(GUEST_KEY);
  } catch { /* 무시 */ }
}

// 비회원 글 수정: 비밀번호를 확인한 글 번호와 비밀번호를 잠시 기억 (새로고침하면 사라짐)
let guestEdit = null;

// 비밀번호 입력 창 (취소하면 null)
function askPassword(title) {
  const dialog = document.getElementById('password-dialog');
  const form = document.getElementById('password-form');
  const input = document.getElementById('password-input');
  const cancel = document.getElementById('password-cancel');
  document.getElementById('password-title').textContent = title;
  input.value = '';
  return new Promise((resolve) => {
    const finish = (value) => {
      form.removeEventListener('submit', onSubmit);
      cancel.removeEventListener('click', onCancel);
      dialog.removeEventListener('cancel', onCancel);
      if (dialog.open) dialog.close();
      resolve(value);
    };
    const onSubmit = (e) => { e.preventDefault(); finish(input.value); };
    const onCancel = (e) => { e.preventDefault(); finish(null); };
    form.addEventListener('submit', onSubmit);
    cancel.addEventListener('click', onCancel);
    dialog.addEventListener('cancel', onCancel);
    dialog.showModal();
    input.focus();
  });
}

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

// 버튼을 누른 뒤 서버 응답을 기다리는 동안 다시 누르지 못하게 한다
async function withBusy(button, fn) {
  if (button) button.disabled = true;
  try {
    return await fn();
  } finally {
    if (button) button.disabled = false;
  }
}

// ── 주소 해석 ───────────────────────────────────────────
// #/            → 전체글
// #/board/free?page=2&q=검색어
// #/post/12
// #/write?board=free
// #/edit/12
// #/login?next=…  #/signup?next=…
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

// 로그인 후 돌아갈 주소. 내부 주소(#/...)만 허용한다.
function safeNext(value) {
  return typeof value === 'string' && value.startsWith('#/') ? value : '#/';
}

function loginHref(next = location.hash || '#/') {
  return `#/login?next=${encodeURIComponent(next)}`;
}

// ── 상단 회원 메뉴 / 사이드바 ───────────────────────────
function renderAuthNav(user) {
  const nav = document.getElementById('auth-nav');
  const { name } = parseRoute();
  const here = name === 'login' || name === 'signup' ? '#/' : location.hash || '#/';
  const guest = user ? '' : guestName();
  if (user) {
    nav.innerHTML = `<span class="user-name">${esc(user.name)}님</span><span class="sep">|</span>
       <button type="button" id="btn-logout">로그아웃</button>`;
  } else if (guest) {
    nav.innerHTML = `<span class="user-name">${guestMark(true)}${esc(guest)}님</span><span class="sep">|</span>
       <a href="${loginHref(here)}">로그인</a><span class="sep">|</span>
       <button type="button" id="btn-guest-exit">나가기</button>`;
  } else {
    nav.innerHTML = `<a href="${loginHref(here)}">로그인</a><span class="sep">|</span>
       <a href="#/signup?next=${encodeURIComponent(here)}">회원가입</a>`;
  }
  nav.querySelector('#btn-logout')?.addEventListener('click', async (e) => {
    try {
      await withBusy(e.currentTarget, () => api.logout());
      toast('로그아웃했어요.');
    } catch (err) {
      toast(err.message);
    }
    render();
  });
  nav.querySelector('#btn-guest-exit')?.addEventListener('click', () => {
    setGuestName('');
    toast('비회원 이용을 마쳤어요. 쓴 글은 비밀번호로 수정·삭제할 수 있어요.');
    render();
  });
}

function renderSidebar(stats, activeBoard) {
  const counts = stats?.boards ?? {};
  const item = (slug, name, count, extra = '') => `
    <li class="${extra}">
      <a href="${boardHref(slug)}" class="${slug === activeBoard ? 'active' : ''}">
        <span>${esc(name)}</span><span class="count">${count ?? ''}</span>
      </a>
    </li>`;
  document.getElementById('board-menu').innerHTML =
    item('all', '전체글보기', stats?.posts, 'menu-all') +
    BOARDS.map((b) => item(b.slug, b.name, stats ? counts[b.slug] ?? 0 : '')).join('');

  const num = (n) => (stats ? n : '-');
  document.getElementById('cafe-stats').innerHTML = `
    <div><dt>회원</dt><dd>${num(stats?.users)}</dd></div>
    <div><dt>전체글</dt><dd>${num(stats?.posts)}</dd></div>
    <div><dt>댓글</dt><dd>${num(stats?.comments)}</dd></div>`;

  const write = document.querySelector('.btn-write');
  write.href = activeBoard && activeBoard !== 'all' ? `#/write?board=${activeBoard}` : '#/write';
}

// ── 목록 ────────────────────────────────────────────────
function postRow(post, { showBoard, notice = false }) {
  const label = notice ? '<span class="tag-notice">공지</span>' : post.id;
  return `
    <tr class="${notice ? 'notice' : ''}">
      <td class="col-no">${label}</td>
      <td class="col-title">
        ${showBoard && !notice ? `<span class="board-label">[${esc(boardName(post.board))}]</span>` : ''}
        ${guestMark(post.is_guest)}<a class="post-title-link" href="#/post/${post.id}">${esc(post.title)}</a>
        ${post.commentCount ? `<span class="comment-count">[${post.commentCount}]</span>` : ''}
        ${post.isNew ? '<span class="badge-new" title="새 글">N</span>' : ''}
        <div class="post-meta-mobile">
          ${notice ? '<span class="tag-notice">공지</span> ' : ''}${esc(post.author)} · ${formatListDate(post.created_at)} · 조회 ${post.views}
        </div>
      </td>
      <td class="col-author">${esc(post.author)}</td>
      <td class="col-date">${formatListDate(post.created_at)}</td>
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

async function renderList(slug, params, isCurrent) {
  const board = slug === 'all' || BOARDS.some((b) => b.slug === slug) ? slug : 'all';
  const q = params.get('q') ?? '';
  const result = await api.listPosts({ board, q, page: params.get('page'), pageSize: PAGE_SIZE });
  if (!isCurrent()) return board;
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
async function renderPost(id, isCurrent) {
  // 같은 글을 새로고침할 때마다 조회수가 오르지 않도록 브라우저 탭마다 한 번만 센다
  const seenKey = `ttt-seen-${id}`;
  let countView = true;
  try {
    countView = !sessionStorage.getItem(seenKey);
  } catch { /* 무시 */ }

  const [post, user] = await Promise.all([api.getPost(id, { countView }), api.currentUser()]);
  try { sessionStorage.setItem(seenKey, '1'); } catch { /* 무시 */ }
  if (!isCurrent()) return post.board;
  const guest = user ? '' : guestName();

  const commentDeleteButton = (c) => {
    if (c.canDelete) return `<button class="btn btn-small btn-ghost" type="button" data-delete-comment="${c.id}">삭제</button>`;
    if (c.guestDeletable) return `<button class="btn btn-small btn-ghost" type="button" data-guest-delete-comment="${c.id}">삭제</button>`;
    return '<span></span>';
  };

  const comments = post.comments.map((c) => `
    <li class="comment">
      <div class="avatar" aria-hidden="true">${esc(c.author.slice(0, 1))}</div>
      <div>
        <div class="comment-author">${authorHtml(c.author, c.is_guest)}${!c.is_guest && c.user_id === post.user_id ? ' <span class="tag-notice">작성자</span>' : ''}</div>
        <p class="comment-text">${esc(c.content)}</p>
        <div class="comment-date">${formatFullDate(c.created_at)}</div>
      </div>
      ${commentDeleteButton(c)}
    </li>`).join('');

  let commentForm;
  if (user) {
    commentForm = `<form class="comment-form" id="comment-form">
        <div class="writer-info"><strong>${esc(user.name)}</strong></div>
        <textarea class="input" name="content" placeholder="댓글을 남겨보세요" maxlength="${LIMITS.comment}" aria-label="댓글 내용" required></textarea>
        <p class="error" id="comment-error"></p>
        <div class="comment-form-foot"><button class="btn btn-primary btn-small" type="submit">등록</button></div>
      </form>`;
  } else if (guest) {
    commentForm = `<form class="comment-form" id="comment-form">
        <div class="comment-form-row">
          <span class="writer-info"><strong>${authorHtml(guest, true)}</strong></span>
          <input class="input" name="password" type="password" placeholder="비밀번호" title="댓글을 삭제할 때 필요해요" maxlength="${LIMITS.guestPasswordMax}" aria-label="댓글 비밀번호" autocomplete="new-password" required>
        </div>
        <textarea class="input" name="content" placeholder="댓글을 남겨보세요" maxlength="${LIMITS.comment}" aria-label="댓글 내용" required></textarea>
        <p class="error" id="comment-error"></p>
        <div class="comment-form-foot"><button class="btn btn-primary btn-small" type="submit">등록</button></div>
      </form>`;
  } else {
    commentForm = `<a class="comment-login" href="${loginHref()}">로그인하거나 비회원으로 들어와서 댓글을 남겨보세요 ›</a>`;
  }

  let actions = '';
  if (post.canEdit) {
    actions = `<div>
          <a class="btn" href="#/edit/${post.id}">수정</a>
          <button class="btn btn-danger" type="button" id="btn-delete-post">삭제</button>
        </div>`;
  } else if (post.guestEditable) {
    actions = `<div>
          <button class="btn" type="button" id="btn-guest-edit">수정</button>
          <button class="btn btn-danger" type="button" id="btn-guest-delete">삭제</button>
        </div>`;
  }

  view.innerHTML = `
    <article>
      <a class="post-board" href="${boardHref(post.board)}">${esc(boardName(post.board))} ›</a>
      <h1 class="post-title">${esc(post.title)}</h1>
      <div class="post-info">
        <span class="post-author"><span class="avatar" aria-hidden="true">${esc(post.author.slice(0, 1))}</span>${authorHtml(post.author, post.is_guest)}${post.canEdit ? '<span class="tag-me">내 글</span>' : ''}</span>
        <span>${formatFullDate(post.created_at)}${post.updated_at ? ' (수정됨)' : ''}</span>
        <span>조회 ${post.views}</span>
        <span>댓글 ${post.comments.length}</span>
      </div>
      <div class="post-body">${esc(post.content)}</div>
      <div class="post-actions">
        <div>
          <a class="btn" href="${boardHref(post.board)}">목록</a>
        </div>
        ${actions}
      </div>
    </article>

    <section class="comments" aria-labelledby="comments-title">
      <h2 class="comments-title" id="comments-title">댓글 <em>${post.comments.length}</em></h2>
      <ul class="comment-list">${comments}</ul>
      ${commentForm}
    </section>`;

  // 회원 글 삭제
  view.querySelector('#btn-delete-post')?.addEventListener('click', async (e) => {
    if (!confirm('이 글을 삭제할까요? 댓글도 함께 지워져요.')) return;
    try {
      await withBusy(e.currentTarget, () => api.deletePost(post.id));
      toast('글을 삭제했어요.');
      location.hash = boardHref(post.board);
    } catch (err) {
      toast(err.message);
    }
  });

  // 비회원 글 수정: 비밀번호를 먼저 확인하고 수정 화면으로
  view.querySelector('#btn-guest-edit')?.addEventListener('click', async (e) => {
    const pw = await askPassword('글 수정 — 비밀번호 확인');
    if (pw === null) return;
    try {
      await withBusy(e.currentTarget, () => api.guestCheckPostPassword(post.id, pw));
      guestEdit = { id: post.id, password: pw };
      location.hash = `#/edit/${post.id}`;
    } catch (err) {
      toast(err.message);
    }
  });

  // 비회원 글 삭제
  view.querySelector('#btn-guest-delete')?.addEventListener('click', async (e) => {
    const pw = await askPassword('글 삭제 — 비밀번호 확인');
    if (pw === null) return;
    try {
      await withBusy(e.currentTarget, () => api.guestDeletePost(post.id, pw));
      toast('글을 삭제했어요.');
      location.hash = boardHref(post.board);
    } catch (err) {
      toast(err.message);
    }
  });

  view.querySelectorAll('[data-delete-comment]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('이 댓글을 삭제할까요?')) return;
      try {
        await withBusy(btn, () => api.deleteComment(btn.dataset.deleteComment));
        toast('댓글을 삭제했어요.');
        render();
      } catch (err) {
        toast(err.message);
      }
    });
  });

  view.querySelectorAll('[data-guest-delete-comment]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pw = await askPassword('댓글 삭제 — 비밀번호 확인');
      if (pw === null) return;
      try {
        await withBusy(btn, () => api.guestDeleteComment(btn.dataset.guestDeleteComment, pw));
        toast('댓글을 삭제했어요.');
        render();
      } catch (err) {
        toast(err.message);
      }
    });
  });

  view.querySelector('#comment-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    try {
      await withBusy(form.querySelector('button[type=submit]'), () =>
        user ? api.addComment(post.id, data) : api.guestAddComment(post.id, { ...data, name: guest }));
      toast('댓글을 등록했어요.');
      render();
    } catch (err) {
      view.querySelector('#comment-error').textContent = err.message;
    }
  });

  document.title = `${post.title} - TTT 카페`;
  return post.board;
}

// ── 글쓰기 / 수정 ───────────────────────────────────────
// 글쓰기: 회원이면 그대로, 비회원이면 비밀번호를 같이 받는다
// 수정: 회원은 내 글만, 비회원 글은 글 화면에서 비밀번호를 확인한 경우만
async function renderForm({ editId, board }, isCurrent) {
  const user = await api.currentUser();
  if (!isCurrent()) return 'all';
  const editing = editId !== undefined;
  const guest = user ? '' : guestName();

  if (!editing && !user && !guest) {
    toast('글을 쓰려면 로그인하거나 비회원으로 들어와 주세요.');
    location.replace(loginHref());
    return 'all';
  }

  const post = editing ? await api.getPost(editId) : null;
  if (!isCurrent()) return 'all';

  // 어떤 방식으로 저장할지: 'member' | 'guest-new' | 'guest-edit'
  let mode;
  let guestPassword = null;
  if (editing) {
    if (post.canEdit) {
      mode = 'member';
    } else if (post.is_guest && guestEdit?.id === post.id) {
      mode = 'guest-edit';
      guestPassword = guestEdit.password;
    } else if (post.is_guest) {
      location.replace(`#/post/${post.id}`);
      toast('글 화면에서 수정 버튼을 눌러 비밀번호를 확인해 주세요.');
      return post.board;
    } else {
      throw new Error('내가 쓴 글만 수정할 수 있습니다.');
    }
  } else {
    mode = user ? 'member' : 'guest-new';
  }

  const selected = post?.board ?? (BOARDS.some((b) => b.slug === board) ? board : 'free');
  const writer = post
    ? authorHtml(post.author, post.is_guest)
    : user ? esc(user.name) : authorHtml(guest, true);

  view.innerHTML = `
    <h1 class="write-title">${editing ? '글 수정' : '카페 글쓰기'}</h1>
    <form class="form-grid" id="post-form" novalidate>
      <div class="form-row">
        <div class="field">
          <label for="f-board">게시판</label>
          <select class="input" id="f-board" name="board">
            ${BOARDS.map((b) => `<option value="${b.slug}" ${b.slug === selected ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>작성자</label>
          <div class="input writer-info" style="display:flex;align-items:center"><strong>${writer}</strong></div>
        </div>
      </div>
      <div class="field">
        <label for="f-title">제목</label>
        <input class="input" id="f-title" name="title" maxlength="${LIMITS.title}" value="${esc(post?.title)}" placeholder="제목을 입력해 주세요" required>
      </div>
      <div class="field">
        <label for="f-content">내용</label>
        <textarea class="input" id="f-content" name="content" maxlength="${LIMITS.content}" placeholder="내용을 입력하세요" required>${esc(post?.content)}</textarea>
      </div>
      ${mode === 'guest-new' ? `
      <div class="field">
        <label for="f-password">비밀번호 <span class="hint">글을 수정·삭제할 때 필요해요 (${LIMITS.guestPasswordMin}자 이상)</span></label>
        <input class="input" id="f-password" name="password" type="password" maxlength="${LIMITS.guestPasswordMax}" autocomplete="new-password" required>
      </div>` : ''}
      <p class="error" id="form-error"></p>
      <div class="form-actions">
        <a class="btn" href="${editing ? `#/post/${post.id}` : boardHref(selected)}">취소</a>
        <button class="btn btn-primary" type="submit">${editing ? '수정 완료' : '등록'}</button>
      </div>
    </form>`;

  const form = view.querySelector('#post-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const errorEl = view.querySelector('#form-error');
    errorEl.textContent = '';
    try {
      await withBusy(form.querySelector('button[type=submit]'), async () => {
        if (mode === 'member' && editing) {
          await api.updatePost(post.id, data);
        } else if (mode === 'guest-edit') {
          await api.guestUpdatePost(post.id, { ...data, password: guestPassword });
          guestEdit = null;
        } else {
          const id = mode === 'member'
            ? await api.createPost(data)
            : await api.guestCreatePost({ ...data, name: guest });
          toast('글을 등록했어요.');
          location.hash = `#/post/${id}`;
          return;
        }
        toast('글을 수정했어요.');
        location.hash = `#/post/${post.id}`;
      });
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });

  document.title = `${editing ? '글 수정' : '글쓰기'} - TTT 카페`;
  if (!editing) view.querySelector('#f-title').focus();
  return selected;
}

// ── 회원가입 / 로그인 ───────────────────────────────────
async function renderSignup(params, isCurrent) {
  const next = safeNext(params.get('next'));
  if (await api.currentUser()) {
    location.replace(next);
    return 'all';
  }
  if (!isCurrent()) return 'all';
  view.innerHTML = `
    <div class="auth-card">
      <h1 class="write-title">회원가입</h1>
      <form class="form-grid" id="signup-form" novalidate>
        <div class="field">
          <label for="s-email">이메일 <span class="hint">로그인 아이디로 써요</span></label>
          <input class="input" id="s-email" name="email" type="email" maxlength="${LIMITS.email}" autocomplete="email" required>
        </div>
        <div class="field">
          <label for="s-name">이름</label>
          <input class="input" id="s-name" name="name" maxlength="${LIMITS.name}" autocomplete="nickname" required>
        </div>
        <div class="field">
          <label for="s-password">비밀번호 <span class="hint">${LIMITS.passwordMin}자 이상</span></label>
          <input class="input" id="s-password" name="password" type="password" maxlength="${LIMITS.passwordMax}" autocomplete="new-password" required>
        </div>
        <div class="field">
          <label for="s-password2">비밀번호 확인</label>
          <input class="input" id="s-password2" name="password2" type="password" maxlength="${LIMITS.passwordMax}" autocomplete="new-password" required>
        </div>
        <p class="error" id="signup-error"></p>
        <button class="btn btn-primary btn-block" type="submit">가입하기</button>
      </form>
      <p class="auth-switch">이미 회원인가요? <a href="${loginHref(next)}">로그인</a></p>
    </div>`;

  const form = view.querySelector('#signup-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const errorEl = view.querySelector('#signup-error');
    errorEl.textContent = '';
    if (data.password !== data.password2) {
      errorEl.textContent = '비밀번호와 비밀번호 확인이 다릅니다.';
      return;
    }
    try {
      const result = await withBusy(form.querySelector('button[type=submit]'), () => api.signup(data));
      if (result.needsConfirmation) {
        view.innerHTML = `
          <div class="auth-card empty">
            <p>가입 확인 메일을 보냈어요.<br>메일의 링크를 누른 뒤 로그인해 주세요.</p>
            <a class="btn" href="${loginHref(next)}">로그인하러 가기</a>
          </div>`;
        return;
      }
      toast(`${result.user.name}님, 가입을 환영해요!`);
      location.hash = next;
      render(); // 같은 주소일 때도 화면을 새로 그린다
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });

  document.title = '회원가입 - TTT 카페';
  view.querySelector('#s-email').focus();
  return 'all';
}

async function renderLogin(params, isCurrent) {
  const next = safeNext(params.get('next'));
  if (await api.currentUser()) {
    location.replace(next);
    return 'all';
  }
  if (!isCurrent()) return 'all';
  view.innerHTML = `
    <div class="auth-card">
      <h1 class="write-title">로그인</h1>
      <form class="form-grid" id="login-form" novalidate>
        <div class="field">
          <label for="l-email">이메일</label>
          <input class="input" id="l-email" name="email" type="email" maxlength="${LIMITS.email}" autocomplete="username" required>
        </div>
        <div class="field">
          <label for="l-password">비밀번호</label>
          <input class="input" id="l-password" name="password" type="password" maxlength="${LIMITS.passwordMax}" autocomplete="current-password" required>
        </div>
        <p class="error" id="login-error"></p>
        <button class="btn btn-primary btn-block" type="submit">로그인</button>
      </form>
      <p class="auth-switch">아직 회원이 아닌가요? <a href="#/signup?next=${encodeURIComponent(next)}">회원가입</a></p>

      <div class="guest-box">
        <h2 class="guest-title">비회원으로 이용하기</h2>
        <p class="guest-help">이름만 입력하고 들어와요. 글·댓글을 쓸 때 비밀번호를 정하면
          나중에 그 비밀번호로 수정·삭제할 수 있어요.</p>
        <form class="guest-form" id="guest-form" novalidate>
          <input class="input" id="g-name" name="name" maxlength="${LIMITS.name}" placeholder="이름" aria-label="비회원 이름" value="${esc(guestName())}" required>
          <button class="btn" type="submit">비회원 입장</button>
        </form>
        <p class="error" id="guest-error"></p>
      </div>
    </div>`;

  const guestForm = view.querySelector('#guest-form');
  guestForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = String(new FormData(guestForm).get('name') ?? '').trim();
    const errorEl = view.querySelector('#guest-error');
    if (!name) {
      errorEl.textContent = '이름을 입력해 주세요.';
      return;
    }
    if (name.length > LIMITS.name) {
      errorEl.textContent = `이름은 ${LIMITS.name}자 이하로 입력해 주세요.`;
      return;
    }
    setGuestName(name);
    toast(`${name}님, 반가워요! (비회원)`);
    location.hash = next;
    render();
  });

  const form = view.querySelector('#login-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const errorEl = view.querySelector('#login-error');
    errorEl.textContent = '';
    try {
      const user = await withBusy(form.querySelector('button[type=submit]'), () => api.login(data));
      toast(`${user.name}님, 반가워요!`);
      location.hash = next;
      render();
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });

  document.title = '로그인 - TTT 카페';
  view.querySelector('#l-email').focus();
  return 'all';
}

// ── 시작 ────────────────────────────────────────────────
let api;
let renderSeq = 0;
let lastStats = null; // 직전 통계 (새 통계를 받기 전까지 메뉴를 비워 두지 않도록)

async function render() {
  // 서버 응답을 기다리는 사이 다른 화면으로 이동하면 늦게 온 응답은 버린다
  const seq = ++renderSeq;
  const isCurrent = () => seq === renderSeq;
  const { name, arg, params } = parseRoute();

  // 화면 전환 중 표시 (이전 화면이 남아 있으면 잠깐 흐리게)
  view.setAttribute('aria-busy', 'true');
  renderSidebar(lastStats, name === 'board' ? arg ?? 'all' : 'all');
  const statsPromise = api.stats().then((s) => (lastStats = s)).catch(() => lastStats);
  const userPromise = api.currentUser().catch(() => null);

  let active = 'all';
  try {
    if (name === 'post') active = await renderPost(arg, isCurrent);
    else if (name === 'write') active = await renderForm({ board: params.get('board') }, isCurrent);
    else if (name === 'edit') active = await renderForm({ editId: arg }, isCurrent);
    else if (name === 'login') active = await renderLogin(params, isCurrent);
    else if (name === 'signup') active = await renderSignup(params, isCurrent);
    else active = await renderList(name === 'board' ? arg ?? 'all' : 'all', params, isCurrent);
  } catch (err) {
    if (isCurrent()) {
      view.innerHTML = `
        <div class="empty">
          <p>${esc(err.message)}</p>
          <a class="btn" href="#/">전체글보기로 가기</a>
        </div>`;
    }
  }
  if (!isCurrent()) return;
  view.removeAttribute('aria-busy');
  renderAuthNav(await userPromise);
  renderSidebar(await statsPromise, active);
  if (isCurrent()) window.scrollTo(0, 0);
}

function start() {
  if (!window.supabase?.createClient) {
    view.innerHTML = '<div class="empty"><p>필요한 파일을 불러오지 못했어요. 새로고침해 주세요.</p></div>';
    return;
  }
  const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  api = createApi(client);
  api.onAuthChange(render); // 다른 탭에서 로그인·로그아웃해도 화면을 맞춘다
  window.addEventListener('hashchange', render);
  render();
}

start();
