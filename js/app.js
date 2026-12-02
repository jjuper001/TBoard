// 화면 그리기와 주소(#/...) 처리
import { createApi, BOARDS, LIMITS, CHAT_PAGE_SIZE, NOTICE_BOARD, boardName } from './api.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { renderRich } from './rich-view.js';

const view = document.getElementById('view');
const PAGE_SIZE = 15;
const IMAGE_MAX_SIDE = 1600; // 안내 글용 (실제 값은 js/image-upload.js의 IMAGE_RULES.maxSide)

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

// 비회원 이름은 두 가지를 기억한다
//   ttt-guest-nick: 이 기기에 고정된 이름 (서버에 등록됨, 다른 사람과 겹치지 않음). "수정"을 눌러야 바뀐다
//   ttt-guest-name: 지금 비회원으로 들어와 있는지 (들어와 있으면 고정 이름과 같음). "나가기"하면 지움
const GUEST_KEY = 'ttt-guest-name';
const GUEST_NICK_KEY = 'ttt-guest-nick';
function guestNick() {
  try { return localStorage.getItem(GUEST_NICK_KEY) ?? ''; } catch { return ''; }
}
function setGuestNick(name) {
  try {
    if (name) localStorage.setItem(GUEST_NICK_KEY, name);
    else localStorage.removeItem(GUEST_NICK_KEY);
  } catch { /* 무시 */ }
}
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
  const adminMenu = document.getElementById('admin-menu');
  if (adminMenu) adminMenu.hidden = !user?.isAdmin;
  if (user) {
    nav.innerHTML = `<span class="user-name">${esc(user.name)}님${user.isAdmin ? '<span class="tag-admin">관리자</span>' : ''}</span><span class="sep">|</span>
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
    setGuestName(''); // 고정 이름(ttt-guest-nick)은 남겨 둔다
    toast('비회원 이용을 마쳤어요. 이름은 이 기기에 그대로 남아 있어요.');
    render();
  });
}

function renderSidebar(stats, activeBoard) {
  const counts = stats?.boards ?? {};
  const item = (slug, name, count, extra = '') => `
    <li class="${extra}">
      <a href="${boardHref(slug)}" class="${slug === activeBoard ? 'active' : ''}">
        <span>${esc(name)}${extra.includes('private') ? '<span class="lock" title="비공개 게시판">🔒</span>' : ''}</span><span class="count">${count ?? ''}</span>
      </a>
    </li>`;
  document.getElementById('board-menu').innerHTML =
    item('all', '전체글보기', stats?.posts, 'menu-all') +
    BOARDS.map((b) => item(b.slug, b.name, stats ? counts[b.slug] ?? 0 : '', b.isPrivate ? 'private' : '')).join('');

  const num = (n) => (stats ? n : '-');
  document.getElementById('cafe-stats').innerHTML = `
    <div><dt>회원</dt><dd>${num(stats?.users)}</dd></div>
    <div><dt>전체글</dt><dd>${num(stats?.posts)}</dd></div>
    <div><dt>댓글</dt><dd>${num(stats?.comments)}</dd></div>`;

  const write = document.querySelector('.btn-write');
  write.href = BOARDS.some((b) => b.slug === activeBoard) ? `#/write?board=${activeBoard}` : '#/write';
  document.getElementById('chat-link')?.classList.toggle('active', activeBoard === 'chat');
  document.getElementById('admin-link')?.classList.toggle('active', activeBoard === 'admin');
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
  document.title = `${title} - J-Board`;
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
        <span class="post-author"><span class="avatar" aria-hidden="true">${esc(post.author.slice(0, 1))}</span>${authorHtml(post.author, post.is_guest)}${post.isMine ? '<span class="tag-me">내 글</span>' : ''}</span>
        <span>${formatFullDate(post.created_at)}${post.updated_at ? ' (수정됨)' : ''}</span>
        <span>조회 ${post.views}</span>
        <span>댓글 ${post.comments.length}</span>
      </div>
      <div class="post-body" id="post-body">${post.content_format === 'html' ? '' : esc(post.content)}</div>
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

  // 편집기로 쓴 글(html)은 정화한 뒤에 그린다. 옛 글(text)은 위에서 이스케이프해 넣은 그대로다
  if (post.content_format === 'html') renderRich(view.querySelector('#post-body'), post.content);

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
        user ? api.addComment(post.id, data) : api.guestAddComment(post.id, { ...data, name: guest, guestToken: guestToken() }));
      toast('댓글을 등록했어요.');
      render();
    } catch (err) {
      view.querySelector('#comment-error').textContent = err.message;
    }
  });

  document.title = `${post.title} - J-Board`;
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

  const fallback = BOARDS.find((b) => b.slug === 'free')?.slug ?? BOARDS.find((b) => b.slug !== NOTICE_BOARD)?.slug ?? BOARDS[0]?.slug;
  const selected = post?.board ?? (BOARDS.some((b) => b.slug === board) ? board : fallback);
  const writer = post
    ? authorHtml(post.author, post.is_guest)
    : user ? esc(user.name) : authorHtml(guest, true);

  view.innerHTML = `
    <h1 class="write-title">${editing ? '글 수정' : '글쓰기'}</h1>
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
        <label id="f-content-label">내용</label>
        <div id="f-editor" aria-labelledby="f-content-label"><p class="loading">편집기를 불러오는 중…</p></div>
        <p class="jb-ed-note">사진은 긴 쪽 ${IMAGE_MAX_SIDE}px로 줄여서 올라가요 (글 하나에 ${LIMITS.images}장까지). <strong>사진의 촬영 위치·기기 정보가 함께 올라갑니다.</strong></p>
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
  const errorEl = view.querySelector('#form-error');

  // 편집기는 글쓰기 화면에서만 불러온다 (파일이 커서 다른 화면에서는 받지 않는다)
  // 옛 글(text)은 문단으로 바꿔 편집기에 열고, 저장하면 html 형식이 된다
  let postEditor = null;
  try {
    const { createPostEditor } = await import('./editor.js');
    if (!isCurrent()) return selected;
    postEditor = createPostEditor({
      mount: view.querySelector('#f-editor'),
      content: post?.content ?? '',
      format: post ? post.content_format : 'html',
      uploadImage: (blob) => api.uploadImage(blob),
      searchPosts: (q) => api.searchPostTitles(q),
      limits: { chars: LIMITS.content, images: LIMITS.images },
      toast,
    });
    editorCleanup = () => postEditor.destroy();
  } catch (err) {
    console.error(err);
    view.querySelector('#f-editor').innerHTML = '<p class="error">편집기를 불러오지 못했어요. 새로고침해 주세요.</p>';
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.textContent = '';
    if (!postEditor) { errorEl.textContent = '편집기를 불러오지 못했어요. 새로고침해 주세요.'; return; }
    if (postEditor.isUploading()) { errorEl.textContent = '사진을 올리는 중이에요. 다 올라간 뒤에 눌러 주세요.'; return; }
    const data = { ...Object.fromEntries(new FormData(form)), content: postEditor.getHTML(), contentFormat: 'html' };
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
            : await api.guestCreatePost({ ...data, name: guest, guestToken: guestToken() });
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
  // 제목에서 Enter를 누르면 글이 등록되지 않고 본문으로 넘어간다
  view.querySelector('#f-title').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); postEditor?.focus(); }
  });

  document.title = `${editing ? '글 수정' : '글쓰기'} - J-Board`;
  if (!editing) view.querySelector('#f-title').focus();
  return selected;
}

// ── 채팅 ────────────────────────────────────────────────
// #/chat      방 목록 + 방 만들기
// #/chat/3    방 화면
// 열린 방: 누구나 들어오고, 들어오면 참가자가 된다
// 마감 방: 새로운 사람은 못 들어오고, 기존 참가자는 읽기만 가능. 참가자는 방을 다시 열 수 있다
// 실시간: 방 정보(chat_rooms)가 바뀌었다는 알림을 받으면 서버 함수로 메시지를 다시 가져온다
//         연결이 끊기면 5초마다 방 정보를 확인한다
let chatCleanup = null; // 채팅 화면을 떠날 때 실시간 연결·확인을 멈추는 함수
let editorCleanup = null; // 글쓰기 화면을 떠날 때 편집기를 정리하는 함수
const WEEKDAYS = '일월화수목금토';

// 비회원 열쇠: 브라우저마다 한 번 만들어 두는 무작위 값
// 서버는 이 열쇠로 기기를 구분한다 (비회원 이름 등록, 마감 채팅방 참가자 확인)
// "나가기"를 해도 지우지 않는다. 같은 브라우저로 다시 들어오면 이름과 참가했던 방이 그대로다
const GUEST_TOKEN_KEY = 'ttt-guest-token';
function guestToken({ create = false } = {}) {
  try {
    let token = localStorage.getItem(GUEST_TOKEN_KEY);
    if (!token && create) {
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(GUEST_TOKEN_KEY, token);
    }
    return token ?? '';
  } catch {
    return '';
  }
}

// 채팅 함수에 넘길 비회원 정보 (회원이면 서버가 무시)
function chatGuest() {
  const name = guestName();
  return { token: guestToken({ create: Boolean(name) }), name };
}

function formatChatTime(iso) {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatChatDay(iso) {
  const d = new Date(iso);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일`;
}

const roomBadge = (room) => (room.is_open
  ? '<span class="room-badge open">열림</span>'
  : '<span class="room-badge closed">🔒 마감</span>');

const liveStatusHtml = '<span class="chat-status" id="chat-status"><span class="dot"></span><span class="label">연결 중…</span></span>';

function setLiveStatus(online) {
  const el = view.querySelector('#chat-status');
  if (!el) return;
  el.classList.toggle('online', online);
  el.querySelector('.label').textContent = online ? '실시간 연결됨' : '연결이 끊겨 5초마다 확인 중';
}

// 실시간 연결 + 끊겼을 때 5초 확인을 묶어서 관리한다
function watchRooms({ roomId, onChange, poll }) {
  let closed = false;
  let timer = null;
  const startPoll = () => { if (!timer) timer = setInterval(() => { if (!closed) poll().catch(() => {}); }, 5000); };
  const stopPoll = () => { clearInterval(timer); timer = null; };
  const unsubscribe = api.subscribeRooms({
    roomId,
    onChange: (row) => { if (!closed) onChange(row); },
    onStatus: (status) => {
      if (closed) return;
      if (status === 'SUBSCRIBED') {
        setLiveStatus(true);
        stopPoll();
        poll().catch(() => {}); // 연결되기 전에 바뀐 것 채우기
      } else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) {
        setLiveStatus(false);
        startPoll();
      }
    },
  });
  return () => {
    closed = true;
    stopPoll();
    unsubscribe();
  };
}

// ── 채팅방 목록 ─────────────────────────────────────────
async function renderChatList(isCurrent) {
  const user = await api.currentUser();
  const guest = user ? '' : guestName();
  let [rooms, mine] = await Promise.all([api.listRooms(), api.myRooms(chatGuest())]);
  if (!isCurrent()) return 'chat';

  const createForm = user || guest
    ? `<form class="room-create" id="room-form" autocomplete="off">
        <input class="input" name="name" maxlength="${LIMITS.roomName}" placeholder="새 채팅방 이름" aria-label="새 채팅방 이름" required>
        <button class="btn btn-primary" type="submit">방 만들기</button>
      </form>
      <p class="error" id="room-error"></p>`
    : `<a class="comment-login" href="${loginHref()}">로그인하거나 비회원으로 들어오면 방을 만들고 대화할 수 있어요 ›</a>`;

  view.innerHTML = `
    <div class="board-head">
      <h1 class="board-title">채팅방<span class="board-total" id="room-total"></span></h1>
      ${liveStatusHtml}
    </div>
    <p class="room-help">열린 방은 누구나 들어갈 수 있어요. 마감된 방은 이미 참가한 사람만 들어가서 대화를 볼 수 있어요.</p>
    ${createForm}
    <ul class="room-list" id="room-list"></ul>`;

  function draw() {
    view.querySelector('#room-total').textContent = `${rooms.length}개의 방`;
    view.querySelector('#room-list').innerHTML = rooms.map((r) => {
      const joined = mine.has(Number(r.id));
      const canEnter = r.is_open || joined;
      const last = r.last_message_at ? `마지막 대화 ${formatListDate(r.last_message_at)}` : '아직 대화 없음';
      const inner = `
        <div class="room-name">${esc(r.name)} ${roomBadge(r)}${joined ? '<span class="tag-me">참여 중</span>' : ''}</div>
        <div class="room-meta">참가자 ${r.participant_count}명 · ${last}${canEnter ? '' : ' · 기존 참가자만 들어갈 수 있어요'}</div>`;
      return canEnter
        ? `<li><a class="room-item" href="#/chat/${r.id}">${inner}</a></li>`
        : `<li><div class="room-item disabled" aria-disabled="true">${inner}</div></li>`;
    }).join('') || '<li class="empty">아직 채팅방이 없어요. 첫 방을 만들어 보세요!</li>';
  }
  draw();

  // 방 정보가 바뀌면 목록을 다시 받아온다 (짧은 시간에 여러 번 바뀌면 한 번만)
  let reloadTimer = null;
  const reload = async () => {
    [rooms, mine] = await Promise.all([api.listRooms(), api.myRooms(chatGuest())]);
    if (isCurrent()) draw();
  };
  chatCleanup = watchRooms({
    onChange: () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(() => reload().catch(() => {}), 300); },
    poll: reload,
  });

  const form = view.querySelector('#room-form');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = view.querySelector('#room-error');
    try {
      const id = await withBusy(form.querySelector('button[type=submit]'),
        () => api.createRoom({ name: form.elements.name.value }, chatGuest()));
      toast('채팅방을 만들었어요.');
      location.hash = `#/chat/${id}`;
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });

  document.title = '채팅방 - J-Board';
  return 'chat';
}

// ── 채팅방 화면 ─────────────────────────────────────────
async function renderChatRoom(id, isCurrent) {
  const user = await api.currentUser();
  const guest = user ? '' : guestName();
  const canSpeak = Boolean(user || guest); // 로그인했거나 비회원으로 들어왔는지

  let room;
  let entry;
  let first;
  try {
    [room, entry] = await Promise.all([api.getRoom(id), api.enterRoom(id, chatGuest())]);
    first = await api.listChat(id, {}, chatGuest());
  } catch (err) {
    if (isCurrent()) {
      view.innerHTML = `
        <div class="empty">
          <p>${esc(err.message)}</p>
          <a class="btn" href="#/chat">채팅방 목록으로</a>
        </div>`;
    }
    return 'chat';
  }
  if (!isCurrent()) return 'chat';

  const messages = new Map(); // 번호 → 메시지
  let hasMore = first.length >= CHAT_PAGE_SIZE;
  let gone = false; // 방이 마감되어 더 볼 수 없게 됨 (참가자가 아닌 방문자)
  const add = (rows) => rows.forEach((m) => m?.id && messages.set(Number(m.id), m));
  add(first);

  view.innerHTML = `
    <a class="post-board" href="#/chat">‹ 채팅방 목록</a>
    <div class="board-head chat-room-head">
      <h1 class="board-title" id="room-title"></h1>
      <div class="chat-room-tools">
        ${liveStatusHtml}
        <span id="room-toggle-wrap"></span>
      </div>
    </div>
    <div class="chat-box" id="chat-box">
      <div class="chat-more"><button class="btn btn-small" type="button" id="chat-more" hidden>이전 대화 더 보기</button></div>
      <ol class="chat-list" id="chat-list" role="log" aria-label="채팅 메시지"></ol>
      <p class="chat-empty" id="chat-empty">아직 메시지가 없어요. 첫 인사를 남겨 보세요!</p>
    </div>
    <div id="chat-foot"></div>`;

  const box = view.querySelector('#chat-box');
  const list = view.querySelector('#chat-list');
  const moreBtn = view.querySelector('#chat-more');
  const nearBottom = () => box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const maxId = () => Math.max(0, ...messages.keys());

  // 방 이름·상태·열기/닫기 버튼·입력창 (방 정보가 바뀔 때마다 다시 그림)
  function drawRoom() {
    view.querySelector('#room-title').innerHTML =
      `${esc(room.name)} ${roomBadge(room)}<span class="board-total">참가자 ${room.participant_count}명</span>`;
    view.querySelector('#room-toggle-wrap').innerHTML = entry.joined
      ? `<button class="btn btn-small" type="button" id="room-toggle">${room.is_open ? '🔒 방 닫기' : '방 열기'}</button>`
      : '';
    const foot = view.querySelector('#chat-foot');
    const hadFocus = foot.contains(document.activeElement);
    if (!room.is_open) {
      foot.innerHTML = `<p class="chat-closed">마감된 방이에요. 새로운 사람은 들어올 수 없고, 참가자는 대화를 볼 수만 있어요.${entry.joined ? ' 다시 대화하려면 “방 열기”를 눌러 주세요.' : ''}</p>`;
    } else if (!canSpeak) {
      foot.innerHTML = `<a class="comment-login" href="${loginHref()}">로그인하거나 비회원으로 들어와서 대화에 참여해 보세요 ›</a>`;
    } else if (!foot.querySelector('#chat-form')) {
      foot.innerHTML = `<form class="chat-form" id="chat-form" autocomplete="off">
          <span class="writer-info"><strong>${user ? esc(user.name) : authorHtml(guest, true)}</strong></span>
          <input class="input" name="content" maxlength="${LIMITS.chat}" placeholder="메시지를 입력하세요" aria-label="메시지" required>
          <button class="btn btn-primary" type="submit">보내기</button>
        </form>
        <p class="error" id="chat-error"></p>`;
      foot.querySelector('#chat-form').addEventListener('submit', onSend);
      if (hadFocus) foot.querySelector('input').focus();
    }
  }

  // 메시지 목록을 다시 그린다. stick이면 맨 아래로 내린다
  function drawMessages({ stick = false } = {}) {
    const rows = [...messages.values()].sort((a, b) => a.id - b.id);
    let lastDay = '';
    list.innerHTML = rows.map((m) => {
      const day = formatChatDay(m.created_at);
      const divider = day !== lastDay ? `<li class="chat-day"><span>${esc(day)}</span></li>` : '';
      lastDay = day;
      const canDelete = m.mine && room.is_open;
      return `${divider}
        <li class="chat-msg${m.mine ? ' mine' : ''}">
          ${m.mine ? '' : `<div class="avatar" aria-hidden="true">${esc(m.author.slice(0, 1))}</div>`}
          <div class="chat-body">
            ${m.mine ? '' : `<div class="chat-author">${authorHtml(m.author, m.is_guest)}</div>`}
            <div class="chat-line">
              <p class="chat-bubble">${esc(m.content)}</p>
              <span class="chat-time">${formatChatTime(m.created_at)}</span>
              ${canDelete ? `<button class="chat-delete" type="button" data-delete-chat="${m.id}" aria-label="메시지 삭제">삭제</button>` : ''}
            </div>
          </div>
        </li>`;
    }).join('');
    view.querySelector('#chat-empty').hidden = rows.length > 0;
    moreBtn.hidden = !hasMore;
    if (stick) box.scrollTop = box.scrollHeight;
  }

  // 마지막으로 받은 메시지 다음부터 새 메시지를 가져온다
  async function fetchNew() {
    const last = maxId();
    const rows = last ? await api.listChat(id, { afterId: last, limit: 500 }, chatGuest())
      : await api.listChat(id, {}, chatGuest());
    if (gone || !isCurrent() || !rows.length) return;
    const stick = nearBottom() || rows.some((m) => m.mine);
    add(rows);
    drawMessages({ stick });
  }

  // 누가 메시지를 지웠을 때: 보고 있던 범위를 다시 받아온다
  async function reloadLoaded() {
    const min = Math.min(...messages.keys());
    const rows = Number.isFinite(min)
      ? await api.listChat(id, { afterId: min - 1, limit: 500 }, chatGuest())
      : await api.listChat(id, {}, chatGuest());
    if (gone || !isCurrent()) return;
    messages.clear();
    add(rows);
    drawMessages();
  }

  // 방 정보가 바뀌었을 때 (실시간 알림 또는 5초 확인)
  async function applyRoom(next) {
    const prev = room;
    room = { ...room, ...next };
    if (!room.is_open && !entry.joined) {
      // 참가자가 아닌 방문자가 보던 방이 마감됨
      gone = true;
      chatCleanup?.();
      chatCleanup = null;
      view.innerHTML = `
        <div class="empty">
          <p>방이 마감되어 더 볼 수 없어요. 이미 참가한 사람만 들어갈 수 있어요.</p>
          <a class="btn" href="#/chat">채팅방 목록으로</a>
        </div>`;
      return;
    }
    if (prev.is_open !== room.is_open || prev.participant_count !== room.participant_count || prev.name !== room.name) {
      drawRoom();
      if (prev.is_open !== room.is_open) {
        drawMessages(); // 삭제 버튼 보이기/숨기기
        toast(room.is_open ? '방이 다시 열렸어요.' : '방이 마감됐어요. 이제 읽기만 할 수 있어요.');
      }
    }
    if (room.delete_version !== prev.delete_version) await reloadLoaded();
    if (room.last_message_id > maxId()) await fetchNew();
  }

  drawRoom();
  drawMessages({ stick: true });

  chatCleanup = watchRooms({
    roomId: id,
    onChange: (row) => applyRoom(row).catch(() => {}),
    poll: async () => applyRoom(await api.getRoom(id)),
  });

  // 이전 대화 더 보기: 보고 있던 위치를 그대로 유지한다
  moreBtn.addEventListener('click', async () => {
    try {
      const older = await withBusy(moreBtn, () =>
        api.listChat(id, { beforeId: Math.min(...messages.keys()) }, chatGuest()));
      if (gone || !isCurrent()) return;
      hasMore = older.length >= CHAT_PAGE_SIZE;
      const prevHeight = box.scrollHeight;
      add(older);
      drawMessages();
      box.scrollTop += box.scrollHeight - prevHeight;
    } catch (err) {
      toast(err.message);
    }
  });

  // 방 열기 / 닫기 (참가자만 버튼이 보인다)
  view.querySelector('#room-toggle-wrap').addEventListener('click', async (e) => {
    const btn = e.target.closest('#room-toggle');
    if (!btn) return;
    const open = !room.is_open;
    if (!open && !confirm('방을 닫을까요?\n새로운 사람은 들어올 수 없고, 참가자도 대화를 볼 수만 있어요.')) return;
    try {
      await withBusy(btn, () => api.setRoomOpen(id, open, chatGuest()));
      await applyRoom(await api.getRoom(id));
    } catch (err) {
      toast(err.message);
    }
  });

  // 내 메시지 삭제 (열린 방에서만)
  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-delete-chat]');
    if (!btn) return;
    if (!confirm('이 메시지를 삭제할까요?')) return;
    const msgId = Number(btn.dataset.deleteChat);
    try {
      await withBusy(btn, () => api.deleteChat(msgId, chatGuest()));
      messages.delete(msgId);
      drawMessages();
    } catch (err) {
      toast(err.message);
    }
  });

  // 보내기 (Enter 키로도 보내진다)
  async function onSend(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const input = form.elements.content;
    const errorEl = view.querySelector('#chat-error');
    try {
      await withBusy(form.querySelector('button[type=submit]'), async () => {
        await api.sendChat(id, { content: input.value }, chatGuest());
        await fetchNew();
      });
      input.value = '';
      errorEl.textContent = '';
      drawMessages({ stick: true });
    } catch (err) {
      errorEl.textContent = err.message;
    }
    input.focus();
  }

  document.title = `${room.name} - 채팅 - J-Board`;
  return 'chat';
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

  document.title = '회원가입 - J-Board';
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
  // 처음에는 비회원 탭이 선택되어 있다 (?tab=member 로 회원 탭을 먼저 열 수 있음)
  const startTab = params.get('tab') === 'member' ? 'member' : 'guest';
  view.innerHTML = `
    <div class="auth-card">
      <div class="auth-tabs" role="tablist" aria-label="로그인 방법">
        <button type="button" role="tab" id="tab-guest" aria-controls="panel-guest">비회원</button>
        <button type="button" role="tab" id="tab-member" aria-controls="panel-member">회원 로그인</button>
      </div>

      <section class="auth-panel" id="panel-guest" role="tabpanel" aria-labelledby="tab-guest"></section>

      <section class="auth-panel" id="panel-member" role="tabpanel" aria-labelledby="tab-member">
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
      </section>
    </div>`;

  // ── 탭 전환
  const tabs = { guest: view.querySelector('#tab-guest'), member: view.querySelector('#tab-member') };
  const panels = { guest: view.querySelector('#panel-guest'), member: view.querySelector('#panel-member') };
  function selectTab(key, focus = false) {
    for (const k of Object.keys(tabs)) {
      const on = k === key;
      tabs[k].setAttribute('aria-selected', String(on));
      tabs[k].tabIndex = on ? 0 : -1;
      tabs[k].classList.toggle('active', on);
      panels[k].hidden = !on;
    }
    if (focus) tabs[key].focus();
  }
  tabs.guest.addEventListener('click', () => selectTab('guest'));
  tabs.member.addEventListener('click', () => { selectTab('member'); view.querySelector('#l-email').focus(); });
  view.querySelector('.auth-tabs').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      selectTab(tabs.guest.getAttribute('aria-selected') === 'true' ? 'member' : 'guest', true);
    }
  });
  selectTab(startTab);

  // ── 비회원 탭
  // 이름이 정해져 있으면: 고정된 이름 + [수정] + [입장]
  // 이름이 없거나 수정 중이면: 입력칸 (입력하는 동안 중복 확인)
  const enter = (name) => {
    setGuestName(name);
    toast(`${name}님, 반가워요! (비회원)`);
    location.hash = next;
    render();
  };

  function drawGuest(editing = false) {
    const nick = guestNick();
    const panel = panels.guest;
    if (nick && !editing) {
      panel.innerHTML = `
        <p class="guest-help">이 기기에서 쓰는 비회원 이름이에요. 글·댓글을 쓸 때 비밀번호를 정하면 나중에 그 비밀번호로 수정·삭제할 수 있어요.</p>
        <div class="guest-fixed">
          <span class="guest-fixed-label">내 이름</span>
          <strong class="guest-fixed-name">${authorHtml(nick, true)}</strong>
          <button class="btn btn-small" type="button" id="g-edit">수정</button>
        </div>
        <p class="error" id="guest-error"></p>
        <button class="btn btn-primary btn-block" type="button" id="g-enter">비회원으로 입장</button>`;
      panel.querySelector('#g-edit').addEventListener('click', () => {
        drawGuest(true);
        panel.querySelector('#g-name').select();
      });
      panel.querySelector('#g-enter').addEventListener('click', async (e) => {
        // 서버에 등록된 이름과 맞는지 한 번 확인하고 들어간다
        const errorEl = panel.querySelector('#guest-error');
        try {
          const name = await withBusy(e.currentTarget, () => confirmGuestNick());
          if (name) enter(name);
          else drawGuest(true);
        } catch (err) {
          errorEl.textContent = err.message;
        }
      });
      return;
    }

    panel.innerHTML = `
      <form id="guest-form" novalidate>
        <div class="field">
          <label for="g-name">${editing ? '새 비회원 이름' : '비회원 이름'}</label>
          <input class="input" id="g-name" name="name" maxlength="${LIMITS.name}" placeholder="다른 사람과 겹치지 않는 이름"
            autocomplete="off" value="${esc(nick)}" aria-describedby="name-check" required>
        </div>
        <p class="name-check" id="name-check" aria-live="polite"></p>
        <p class="error" id="guest-error"></p>
        <div class="guest-actions">
          ${editing ? '<button class="btn" type="button" id="g-cancel">취소</button>' : ''}
          <button class="btn btn-primary${editing ? '' : ' btn-block'}" type="submit">${editing ? '저장' : '이름 정하고 입장'}</button>
        </div>
      </form>
      <p class="guest-help">이름은 다른 사람과 겹칠 수 없고, 한 번 정하면 이 기기에 고정돼요.
        나중에 바꾸려면 "수정"을 눌러 주세요. ${editing ? '이름을 바꿔도 이미 쓴 글의 이름은 그대로예요.' : ''}</p>`;

    const form = panel.querySelector('#guest-form');
    const input = form.elements.name;
    const checkEl = panel.querySelector('#name-check');
    const errorEl = panel.querySelector('#guest-error');
    panel.querySelector('#g-cancel')?.addEventListener('click', () => drawGuest(false));

    // 입력하는 동안 중복 확인 (마지막 입력만 반영)
    let checkSeq = 0;
    let timer = null;
    const showCheck = (text, kind = '') => {
      checkEl.textContent = text;
      checkEl.className = `name-check ${kind}`;
    };
    input.addEventListener('input', () => {
      clearTimeout(timer);
      errorEl.textContent = '';
      const name = input.value.trim();
      const seq = ++checkSeq;
      if (!name) return showCheck('');
      if (name === nick) return showCheck('지금 쓰고 있는 이름이에요.');
      showCheck('확인 중…');
      timer = setTimeout(async () => {
        try {
          const ok = await api.guestNameAvailable(name, guestToken({ create: true }));
          if (seq !== checkSeq) return;
          showCheck(ok ? '✓ 사용할 수 있는 이름이에요.' : '✗ 이미 사용 중인 이름이에요.', ok ? 'ok' : 'bad');
        } catch {
          if (seq === checkSeq) showCheck('');
        }
      }, 350);
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = input.value.trim();
      errorEl.textContent = '';
      if (editing && name === nick) return drawGuest(false);
      try {
        const saved = await withBusy(form.querySelector('button[type=submit]'),
          () => api.claimGuestName(name, guestToken({ create: true })));
        setGuestNick(saved);
        if (!editing) return enter(saved);
        if (guestName()) setGuestName(saved); // 들어와 있는 중이면 새 이름으로
        renderAuthNav(null);
        toast('이름을 바꿨어요.');
        drawGuest(false);
      } catch (err) {
        errorEl.textContent = err.message;
        clearTimeout(timer);
        checkSeq++;
        showCheck('');
      }
    });
    if (startTab === 'guest') input.focus();
  }
  drawGuest(false);

  // ── 회원 로그인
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

  document.title = '로그인 - J-Board';
  if (startTab === 'member') view.querySelector('#l-email').focus();
  return 'all';
}

// ── 비회원 이름 맞추기 ──────────────────────────────────
// 이 기기의 고정 이름을 서버 등록 내용과 맞춘다 → 쓸 수 있는 이름 (없으면 '')
//   서버에 이름이 있으면 그 이름을 쓴다
//   서버에 없으면(예전 버전에서 정한 이름, 오래 안 써서 풀린 이름) 다시 등록해 본다
//   다른 사람이 이미 쓰고 있으면 이름을 비우고 안내한다
async function confirmGuestNick() {
  const local = guestNick() || guestName();
  const token = guestToken({ create: Boolean(local) });
  const server = await api.myGuestName(token);
  if (server) {
    setGuestNick(server);
    if (guestName() && guestName() !== server) setGuestName(server);
    return server;
  }
  if (!local) return '';
  try {
    const saved = await api.claimGuestName(local, token);
    setGuestNick(saved);
    if (guestName()) setGuestName(saved);
    return saved;
  } catch (err) {
    if (!/이미 사용 중/.test(err.message)) throw err;
    setGuestNick('');
    setGuestName('');
    toast(`'${local}' 이름은 이미 다른 사람이 쓰고 있어요. 새 이름을 정해 주세요.`);
    return '';
  }
}

// 앱을 열 때 한 번 맞춘다 (화면은 먼저 그리고, 이름이 바뀌었으면 다시 그림)
async function syncGuestNick() {
  if (await api.currentUser()) return;
  if (!guestNick() && !guestName() && !guestToken()) return;
  const before = `${guestNick()}|${guestName()}`;
  try {
    await confirmGuestNick();
  } catch {
    return; // 연결 문제 등은 조용히 넘어간다 (쓸 때 서버가 다시 확인함)
  }
  if (`${guestNick()}|${guestName()}` !== before) render();
}

// ── 시작 ────────────────────────────────────────────────
// ── 관리자 ──────────────────────────────────────────────
// 관리자만 볼 수 있다 (화면에서도 막고, 서버 함수도 관리자인지 다시 확인한다)
// 탭: 회원(목록·관리자 지정·탈퇴) / 비회원(이름 해제) / 게시판(만들기·이름·순서·비공개·허용 회원·삭제)
const ADMIN_TABS = [['members', '회원'], ['guests', '비회원'], ['boards', '게시판']];

const shortDate = (iso) => (iso ? formatFullDate(iso) : '-');

// 게시판을 지울 때 글이 있으면 "다른 게시판으로 옮기기 / 글도 함께 삭제"를 고르게 한다
// 돌려주는 값: { moveTo } (moveTo가 null이면 함께 삭제) 또는 취소하면 null
function askBoardDelete(board, count) {
  const others = BOARDS.filter((b) => b.slug !== board.slug);
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog';
  dialog.innerHTML = `
    <form method="dialog">
      <h2 class="dialog-title">게시판 삭제: ${esc(board.name)}</h2>
      <p class="dialog-desc">이 게시판에 글이 ${count}개 있어요. 글을 어떻게 할까요?</p>
      <div class="dialog-choice">
        <label><input type="radio" name="how" value="move" ${others.length ? 'checked' : 'disabled'}> 다른 게시판으로 옮기기</label>
        <select class="input" name="moveTo" ${others.length ? '' : 'disabled'}>
          ${others.map((b) => `<option value="${esc(b.slug)}">${esc(b.name)}</option>`).join('')}
        </select>
        <label><input type="radio" name="how" value="delete" ${others.length ? '' : 'checked'}> 글·댓글도 함께 삭제 (되돌릴 수 없어요)</label>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn" data-cancel>취소</button>
        <button type="submit" class="btn btn-danger">게시판 삭제</button>
      </div>
    </form>`;
  document.body.append(dialog);
  return new Promise((resolve) => {
    const finish = (value) => { dialog.close(); dialog.remove(); resolve(value); };
    dialog.querySelector('[data-cancel]').addEventListener('click', () => finish(null));
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    dialog.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      if (f.get('how') === 'delete') {
        if (!confirm(`'${board.name}' 게시판과 글 ${count}개를 모두 지울까요? 되돌릴 수 없어요.`)) return;
        finish({ moveTo: null });
      } else {
        finish({ moveTo: String(f.get('moveTo')) });
      }
    });
    dialog.showModal();
  });
}

async function renderAdmin(params, isCurrent) {
  const user = await api.currentUser();
  if (!isCurrent()) return 'admin';
  if (!user?.isAdmin) throw new Error('관리자만 볼 수 있는 화면이에요.');
  const tab = ADMIN_TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'members';
  const tabs = `<nav class="admin-tabs" aria-label="관리자 메뉴">${ADMIN_TABS
    .map(([k, label]) => `<a href="#/admin?tab=${k}" class="${k === tab ? 'active' : ''}">${label}</a>`).join('')}</nav>`;

  let body = '';
  let bind = () => {};

  if (tab === 'members') {
    const members = await api.adminListMembers();
    if (!isCurrent()) return 'admin';
    body = `
      <p class="admin-help">회원 ${members.length}명. 탈퇴시키면 계정은 지워지고, 쓴 글·댓글은 '탈퇴한 회원' 이름으로 남아요.</p>
      <div class="admin-scroll"><table class="admin-table">
        <thead><tr><th>이름</th><th>이메일</th><th>가입</th><th>최근 로그인</th><th>글/댓글</th><th></th></tr></thead>
        <tbody>${members.map((m) => `
          <tr>
            <td class="nowrap">${esc(m.name)}${m.is_admin ? '<span class="tag-admin">관리자</span>' : ''}${m.id === user.id ? ' <span class="tag-me">나</span>' : ''}</td>
            <td>${esc(m.email)}</td>
            <td class="nowrap">${shortDate(m.created_at)}</td>
            <td class="nowrap">${shortDate(m.last_sign_in_at)}</td>
            <td class="num">${Number(m.post_count) || 0} / ${Number(m.comment_count) || 0}</td>
            <td><div class="actions">
              <button class="btn btn-small" type="button" data-set-admin="${esc(m.id)}" data-value="${m.is_admin ? '0' : '1'}" data-name="${esc(m.name)}">${m.is_admin ? '관리자 해제' : '관리자 지정'}</button>
              ${m.id === user.id ? '' : `<button class="btn btn-small btn-danger" type="button" data-delete-member="${esc(m.id)}" data-name="${esc(m.name)}">탈퇴</button>`}
            </div></td>
          </tr>`).join('') || '<tr><td colspan="6" class="empty">회원이 없어요.</td></tr>'}
        </tbody>
      </table></div>`;
    bind = () => {
      view.querySelectorAll('[data-set-admin]').forEach((btn) => btn.addEventListener('click', async () => {
        const on = btn.dataset.value === '1';
        if (!confirm(`${btn.dataset.name}님을 관리자${on ? '로 지정' : '에서 해제'}할까요?`)) return;
        try {
          await withBusy(btn, () => api.adminSetAdmin(btn.dataset.setAdmin, on));
          toast(on ? '관리자로 지정했어요.' : '관리자에서 해제했어요.');
          render();
        } catch (err) { toast(err.message); }
      }));
      view.querySelectorAll('[data-delete-member]').forEach((btn) => btn.addEventListener('click', async () => {
        if (!confirm(`${btn.dataset.name}님을 탈퇴시킬까요?\n계정은 지워지고 글·댓글은 '탈퇴한 회원'으로 남아요. 되돌릴 수 없어요.`)) return;
        try {
          await withBusy(btn, () => api.adminDeleteMember(btn.dataset.deleteMember));
          toast('탈퇴 처리했어요.');
          render();
        } catch (err) { toast(err.message); }
      }));
    };
  } else if (tab === 'guests') {
    const guests = await api.adminListGuests();
    if (!isCurrent()) return 'admin';
    body = `
      <p class="admin-help">등록된 비회원 이름 ${guests.length}개. 탈퇴시키면 등록된 이름만 풀려요 (쓴 글·채팅은 그대로).</p>
      <div class="admin-scroll"><table class="admin-table">
        <thead><tr><th>이름</th><th>최근 접속</th><th>채팅</th><th></th></tr></thead>
        <tbody>${guests.map((g) => `
          <tr>
            <td class="nowrap">${guestMark(true)}${esc(g.name)}</td>
            <td class="nowrap">${shortDate(g.last_seen_at)}</td>
            <td class="num">${Number(g.chat_count) || 0}</td>
            <td><div class="actions">
              <button class="btn btn-small btn-danger" type="button" data-delete-guest="${esc(g.guest_hash)}" data-name="${esc(g.name)}">탈퇴 (이름 해제)</button>
            </div></td>
          </tr>`).join('') || '<tr><td colspan="4" class="empty">등록된 비회원이 없어요.</td></tr>'}
        </tbody>
      </table></div>`;
    bind = () => {
      view.querySelectorAll('[data-delete-guest]').forEach((btn) => btn.addEventListener('click', async () => {
        if (!confirm(`비회원 '${btn.dataset.name}'의 이름 등록을 해제할까요?`)) return;
        try {
          await withBusy(btn, () => api.adminDeleteGuest(btn.dataset.deleteGuest));
          toast('이름 등록을 해제했어요.');
          render();
        } catch (err) { toast(err.message); }
      }));
    };
  } else {
    // 게시판 탭: 관리자는 비공개 게시판도 모두 보인다
    await api.loadBoards();
    const openSlug = params.get('members'); // 허용 회원을 펼쳐 볼 게시판
    let allowed = [];
    let allMembers = [];
    if (openSlug) [allowed, allMembers] = await Promise.all([api.adminListBoardMembers(openSlug), api.adminListMembers()]);
    if (!isCurrent()) return 'admin';
    const counts = lastStats?.boards ?? {};
    body = `
      <p class="admin-help">게시판 주소(영문)는 만든 뒤에 바꿀 수 없어요. 🔒 비공개 게시판은 허용한 회원과 관리자만 보고 쓸 수 있어요. 공지사항은 지우거나 비공개로 바꿀 수 없어요.</p>
      <div class="admin-scroll"><table class="admin-table">
        <thead><tr><th>주소</th><th>이름</th><th>순서</th><th>글</th><th>비공개</th><th></th></tr></thead>
        <tbody>${BOARDS.map((b) => `
          <tr data-board="${esc(b.slug)}">
            <td class="nowrap">${esc(b.slug)}</td>
            <td><input class="input" name="name" value="${esc(b.name)}" maxlength="${LIMITS.boardName}" aria-label="${esc(b.slug)} 게시판 이름"></td>
            <td><input class="input sort" name="sort" type="number" value="${b.sort}" aria-label="${esc(b.slug)} 순서"></td>
            <td class="num">${counts[b.slug] ?? 0}</td>
            <td class="nowrap"><label><input type="checkbox" name="private" ${b.isPrivate ? 'checked' : ''} ${b.slug === NOTICE_BOARD ? 'disabled' : ''}> 🔒</label></td>
            <td><div class="actions">
              <button class="btn btn-small" type="button" data-save-board>저장</button>
              ${b.isPrivate ? `<a class="btn btn-small" href="#/admin?tab=boards&members=${encodeURIComponent(b.slug)}">허용 회원</a>` : ''}
              ${b.slug === NOTICE_BOARD ? '' : '<button class="btn btn-small btn-danger" type="button" data-delete-board>삭제</button>'}
            </div></td>
          </tr>
          ${openSlug === b.slug ? `
          <tr><td colspan="6"><div class="admin-sub">
            <strong>${esc(b.name)} 허용 회원 (${allowed.length}명)</strong>
            <ul>${allowed.map((m) => `<li><span>${esc(m.name)} <small>${esc(m.email)}</small></span>
              <button class="btn btn-small btn-ghost" type="button" data-remove-member="${esc(m.user_id)}">빼기</button></li>`).join('') || '<li>아직 없어요. 관리자만 볼 수 있어요.</li>'}</ul>
            <div class="admin-add">
              <select class="input" id="add-member-select" aria-label="허용할 회원">
                ${allMembers.filter((m) => !allowed.some((a) => a.user_id === m.id))
                  .map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.email)})</option>`).join('')}
              </select>
              <button class="btn btn-small btn-primary" type="button" id="btn-add-member">허용 회원 추가</button>
            </div>
          </div></td></tr>` : ''}`).join('')}
        </tbody>
      </table></div>
      <form class="admin-add" id="board-add-form" novalidate>
        <input class="input" name="slug" placeholder="주소 (예: photo)" maxlength="20" aria-label="새 게시판 주소">
        <input class="input" name="name" placeholder="이름 (예: 사진게시판)" maxlength="${LIMITS.boardName}" aria-label="새 게시판 이름">
        <button class="btn btn-primary" type="submit">게시판 만들기</button>
      </form>`;
    bind = () => {
      const rowBoard = (el) => BOARDS.find((b) => b.slug === el.closest('[data-board]').dataset.board);
      view.querySelectorAll('[data-save-board]').forEach((btn) => btn.addEventListener('click', async () => {
        const row = btn.closest('[data-board]');
        const board = rowBoard(btn);
        const priv = row.querySelector('[name=private]').checked;
        try {
          await withBusy(btn, async () => {
            await api.adminUpdateBoard(board.slug, { name: row.querySelector('[name=name]').value, sort: row.querySelector('[name=sort]').value });
            if (priv !== board.isPrivate) await api.adminSetBoardPrivate(board.slug, priv);
          });
          toast('게시판을 저장했어요.');
          render();
        } catch (err) { toast(err.message); }
      }));
      view.querySelectorAll('[data-delete-board]').forEach((btn) => btn.addEventListener('click', async () => {
        const board = rowBoard(btn);
        const count = Number(counts[board.slug]) || 0;
        let moveTo = null;
        if (count > 0) {
          const choice = await askBoardDelete(board, count);
          if (!choice) return;
          moveTo = choice.moveTo;
        } else if (!confirm(`'${board.name}' 게시판을 지울까요?`)) {
          return;
        }
        try {
          const n = await withBusy(btn, () => api.adminDeleteBoard(board.slug, moveTo));
          toast(count ? `게시판을 지웠어요. 글 ${n}개를 ${moveTo ? '옮겼어요' : '함께 지웠어요'}.` : '게시판을 지웠어요.');
          render();
        } catch (err) { toast(err.message); }
      }));
      view.querySelector('#board-add-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        try {
          await withBusy(e.currentTarget.querySelector('button'), () => api.adminCreateBoard(f));
          toast('게시판을 만들었어요.');
          render();
        } catch (err) { toast(err.message); }
      });
      view.querySelectorAll('[data-remove-member]').forEach((btn) => btn.addEventListener('click', async () => {
        try {
          await withBusy(btn, () => api.adminRemoveBoardMember(openSlug, btn.dataset.removeMember));
          toast('허용 회원에서 뺐어요.');
          render();
        } catch (err) { toast(err.message); }
      }));
      view.querySelector('#btn-add-member')?.addEventListener('click', async (e) => {
        const userId = view.querySelector('#add-member-select')?.value;
        if (!userId) return toast('추가할 회원이 없어요.');
        try {
          await withBusy(e.currentTarget, () => api.adminAddBoardMember(openSlug, userId));
          toast('허용 회원을 추가했어요.');
          render();
        } catch (err) { toast(err.message); }
      });
    };
  }

  view.innerHTML = `<h1 class="write-title">⚙️ 관리자</h1>${tabs}${body}`;
  bind();
  document.title = '관리자 - J-Board';
  return 'admin';
}

let api;
let renderSeq = 0;
let lastStats = null; // 직전 통계 (새 통계를 받기 전까지 메뉴를 비워 두지 않도록)

async function render() {
  // 서버 응답을 기다리는 사이 다른 화면으로 이동하면 늦게 온 응답은 버린다
  const seq = ++renderSeq;
  const isCurrent = () => seq === renderSeq;
  const { name, arg, params } = parseRoute();

  // 채팅 화면을 떠나거나 다시 그릴 때는 실시간 연결을 먼저 끊는다
  if (chatCleanup) {
    chatCleanup();
    chatCleanup = null;
  }
  // 글쓰기 화면을 떠날 때는 편집기(떠 있는 메뉴·이벤트)를 정리한다
  if (editorCleanup) {
    editorCleanup();
    editorCleanup = null;
  }

  // 화면 전환 중 표시 (이전 화면이 남아 있으면 잠깐 흐리게)
  view.setAttribute('aria-busy', 'true');
  renderSidebar(lastStats, name === 'board' ? arg ?? 'all' : name === 'chat' || name === 'admin' ? name : 'all');
  const statsPromise = api.stats().then((s) => (lastStats = s)).catch(() => lastStats);
  const userPromise = api.currentUser().catch(() => null);

  let active = 'all';
  try {
    if (name === 'post') active = await renderPost(arg, isCurrent);
    else if (name === 'write') active = await renderForm({ board: params.get('board') }, isCurrent);
    else if (name === 'edit') active = await renderForm({ editId: arg }, isCurrent);
    else if (name === 'login') active = await renderLogin(params, isCurrent);
    else if (name === 'signup') active = await renderSignup(params, isCurrent);
    else if (name === 'chat') active = arg ? await renderChatRoom(arg, isCurrent) : await renderChatList(isCurrent);
    else if (name === 'admin') active = await renderAdmin(params, isCurrent);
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
  // 다른 탭에서 로그인·로그아웃해도 화면을 맞춘다. 비공개 게시판은 사람마다 보이는 게 달라서 목록도 다시 불러온다
  api.onAuthChange(async () => {
    await api.loadBoards().catch(() => {});
    render();
  });
  window.addEventListener('hashchange', render);
  api.loadBoards().catch(() => {}).finally(() => {
    render();
    syncGuestNick();
  });
}

start();
