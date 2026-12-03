// 화면 그리기와 주소(#/...) 처리
import {
  createApi, BOARDS, LIMITS, titleFromFirstLine, CHAT_PAGE_SIZE, NOTICE_BOARD, ARCADE_BOARD, boardName, isChatBoard, chatBoards,
  writableBoards, arcadeRoomName, arcadeRoomHref, hasArcadeBoard, TRASH_BOARD, hasTrashBoard, postBoards,
} from './api.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { renderRich } from './rich-view.js';
import { ROOM_STATE_INFO, replySnippet, roomState } from './chat-rich.js';
import {
  closePopover, createComposer, createPlainEngine, fillImages, messageElement, messageSignature, openFileViewer, openLightbox, openReactionPicker, openStatePicker,
} from './chat-ui.js';
import { imageUrlPattern } from './sanitize.js';
import { ancestorsOf } from './board-tree.js';
import { enableBoardDrag } from './board-drag.js';
import { VERSION } from './version.js';

const view = document.getElementById('view');
// 하단 문구: 번호는 js/version.js 한 곳에서만 관리한다
const versionEl = document.getElementById('site-version');
if (versionEl) versionEl.textContent = `J-Board v${VERSION}`;
const PAGE_SIZE = 15;
const IMAGE_MAX_SIDE = 1600;
const ROOM_NAME_MAX_TEXT = 30; // 안내 글용 (실제 값은 js/api.js의 ROOM_NAME_MAX) // 안내 글용 (실제 값은 js/image-upload.js의 IMAGE_RULES.maxSide)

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
// #/board/chat   채팅형 게시판 = 채팅방 목록 (R0003 뒤)
// #/room/3       채팅방
// #/chat         예전 채팅 메뉴의 방 목록 (R0003 전) / R0003 뒤에는 첫 채팅형 게시판으로 보낸다
// #/chat/3       예전 방 주소 → #/room/3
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
  currentIsAdmin = Boolean(user?.isAdmin);
  if (user) {
    // 관리자 표시(⚙️ 관리자)를 누르면 관리자 화면으로 간다 (2026-12-03 사용자 지시: 왼쪽 관리자 메뉴 대신)
    const adminLink = user.isAdmin
      ? `<a class="tag-admin admin-link${name === 'admin' ? ' active' : ''}" id="admin-link" href="#/admin" title="관리자 화면으로"${name === 'admin' ? ' aria-current="page"' : ''}><span aria-hidden="true">⚙️</span>관리자</a>`
      : '';
    nav.innerHTML = `<span class="user-name">${esc(user.name)}님${adminLink}</span><span class="sep">|</span>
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

// 지금 사람이 관리자인지 (상단 회원 메뉴를 그릴 때 정한다. 목록 아래 글쓰기 단추를 보여 줄지 정할 때 쓴다)
let currentIsAdmin = false;

// 채팅형 게시판 표시 (왼쪽 메뉴·관리자 화면)
const CHAT_ICON = '<span class="board-icon" aria-hidden="true">💬</span>';
// 오락실 게시판 표시 (왼쪽 메뉴). 예전 "오락실" 메뉴의 게임기 그림
const ARCADE_SVG = `<svg class="arcade-icon" viewBox="0 0 20 24" aria-hidden="true">
  <path d="M4 1h12l1 3v19H3V4z" fill="#d9483b"/><path d="M3 4h14" stroke="#a5322a" stroke-width="1"/>
  <rect x="5" y="5.5" width="10" height="7" rx="1" fill="#1f2a44"/><rect x="6.3" y="6.8" width="7.4" height="4.4" rx=".5" fill="#4fd1a1"/>
  <path d="M3 13.5h14l1 3H2z" fill="#f2b33d"/>
  <circle cx="7" cy="14.6" r="1.1" fill="#1f2a44"/><path d="M7 14.6v-2.2" stroke="#1f2a44" stroke-width=".9"/>
  <circle cx="11.5" cy="15" r=".8" fill="#3c7be0"/><circle cx="13.6" cy="15" r=".8" fill="#3c7be0"/>
  <rect x="5" y="18" width="10" height="3.5" rx=".6" fill="#a5322a"/><rect x="9" y="18.8" width="2" height="1.9" fill="#f2b33d"/></svg>`;

// 휴지통 게시판 표시 (왼쪽 메뉴·관리자 화면). 관리자에게만 보이는 게시판이다
const TRASH_ICON = '<span class="board-icon" aria-hidden="true">🗑</span>';

// 메뉴 트리에서 접어 둔 게시판(하위를 숨긴 상위 게시판)의 주소들. 이 기기에 기억한다
const MENU_CLOSED_KEY = 'ttt-menu-closed';
function closedMenus() {
  try {
    const list = JSON.parse(localStorage.getItem(MENU_CLOSED_KEY) || '[]');
    return new Set(Array.isArray(list) ? list.map(String) : []);
  } catch { return new Set(); }
}
function saveClosedMenus(set) {
  try { localStorage.setItem(MENU_CLOSED_KEY, JSON.stringify([...set])); } catch { /* 무시 */ }
}
let menuStats = null; // 메뉴를 마지막으로 그릴 때 쓴 값 (접기·펴기 단추를 누르면 같은 값으로 다시 그린다)
let menuActive = null;

function renderSidebar(stats, activeBoard) {
  const counts = stats?.boards ?? {};
  const rooms = stats?.rooms ?? {};
  // 다른 게시판으로 옮겨 가면 그 게시판의 상위들은 펼친다 (접어 두었어도. 지금 어디에 있는지 보이게)
  const closed = closedMenus();
  if (activeBoard !== menuActive) {
    const before = closed.size;
    for (const slug of ancestorsOf(BOARDS, activeBoard)) closed.delete(slug);
    if (closed.size !== before) saveClosedMenus(closed);
  }
  menuStats = stats;
  menuActive = activeBoard;
  // 채팅형 게시판은 이름 앞에 💬, 숫자는 방 수 (화면 읽기 프로그램에는 "채팅"과 "방 N개"로 읽힌다)
  // sub: 하위 게시판 목록(ul)과 접기·펴기 단추. 상하위 관계(DB 변경 R0008)대로 트리로 그린다
  const item = (slug, name, count, extra = '', sub = '') => `
    <li class="${extra}" data-slug="${esc(slug)}">
      <a href="${boardHref(slug)}" class="${slug === activeBoard ? 'active' : ''}"${slug === activeBoard ? ' aria-current="page"' : ''}>
        <span>${extra.includes('chat') ? `${CHAT_ICON}<span class="sr-only">채팅 </span>` : ''}${extra.includes('arcade') ? ARCADE_SVG : ''}${extra.includes('trash') ? TRASH_ICON : ''}${esc(name)}${extra.includes('private') ? '<span class="lock" title="비공개 게시판">🔒</span>' : ''}</span><span class="count"${extra.includes('chat') && count !== '' ? ` title="채팅방 ${count}개"` : ''}>${count ?? ''}</span>
      </a>${sub}
    </li>`;
  const node = (b) => {
    const chat = b.kind === 'chat';
    const count = stats ? (chat ? rooms[b.slug] ?? 0 : counts[b.slug] ?? 0) : '';
    const kids = BOARDS.filter((c) => c.parent === b.slug);
    const isClosed = kids.length > 0 && closed.has(b.slug);
    const sub = kids.length ? `
      <button type="button" class="menu-toggle" data-menu-toggle="${esc(b.slug)}" aria-expanded="${isClosed ? 'false' : 'true'}" aria-label="${esc(b.name)} 하위 게시판 ${isClosed ? '펼치기' : '접기'}" title="하위 게시판 ${isClosed ? '펼치기' : '접기'}">${isClosed ? '▸' : '▾'}</button>
      <ul class="sub"${isClosed ? ' hidden' : ''}>${kids.map(node).join('')}</ul>` : '';
    const extra = [`depth-${b.depth}`, b.isPrivate ? 'private' : '', chat ? 'chat' : '', b.slug === ARCADE_BOARD && !chat ? 'arcade' : '', b.slug === TRASH_BOARD ? 'trash' : '', kids.length ? 'has-sub' : '', isClosed ? 'closed' : ''].join(' ').replace(/\s+/g, ' ').trim();
    return item(b.slug, b.name, count, extra, sub);
  };
  const menu = document.getElementById('board-menu');
  menu.innerHTML = item('all', '전체글보기', stats?.posts, 'menu-all') + BOARDS.filter((b) => b.depth === 1).map(node).join('');
  if (!menu.dataset.bound) {
    // 접기·펴기 단추 (메뉴를 다시 그려도 한 번만 건다)
    menu.dataset.bound = '1';
    menu.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-menu-toggle]');
      if (!btn) return;
      e.preventDefault();
      const set = closedMenus();
      const slug = btn.dataset.menuToggle;
      if (set.has(slug)) set.delete(slug); else set.add(slug);
      saveClosedMenus(set);
      renderSidebar(menuStats, menuActive);
      document.querySelector(`[data-menu-toggle="${CSS.escape(slug)}"]`)?.focus();
    });
  }
  // 휴대폰(메뉴가 옆으로 미는 한 줄)에서는 지금 게시판이 줄 밖에 있으면 보이는 곳으로 민다 (쪽 전체는 움직이지 않게 메뉴 줄만)
  const current = menu.querySelector('a.active');
  if (current && menu.scrollWidth > menu.clientWidth + 1) {
    const box = menu.getBoundingClientRect();
    const a = current.getBoundingClientRect();
    if (a.left < box.left || a.right > box.right) menu.scrollLeft += a.left - box.left - 24;
  }

  const num = (n) => (stats ? n : '-');
  document.getElementById('cafe-stats').innerHTML = `
    <div><dt>회원</dt><dd>${num(stats?.users)}</dd></div>
    <div><dt>전체글</dt><dd>${num(stats?.posts)}</dd></div>
    <div><dt>댓글</dt><dd>${num(stats?.comments)}</dd></div>`;

  // 메뉴 쪽 "글쓰기" 단추는 없앴다 (2026-12-03 사용자 지시). 글쓰기는 게시판마다 목록 아래의 글쓰기 단추로 들어간다 (renderList의 .list-foot)
  // 예전 "💬 채팅" 메뉴는 DB에 게시판 종류(R0003)가 없을 때만 보인다 (그 뒤에는 채팅형 게시판이 게시판 목록에 있다)
  const legacyChat = document.getElementById('chat-menu-item');
  if (legacyChat) legacyChat.hidden = Boolean(api?.chatBoardsReady());
  document.getElementById('chat-link')?.classList.toggle('active', activeBoard === 'chat' && !api?.chatBoardsReady());
  // 예전 "오락실" 메뉴(game/ 링크)는 오락실 게시판(R0006)이 없을 때만 보인다 (그 뒤에는 오락실 게시판이 게시판 목록에 있다)
  const legacyArcade = document.getElementById('arcade-menu-item');
  if (legacyArcade) legacyArcade.hidden = hasArcadeBoard();
  // 상자 안에 보이는 메뉴가 하나도 없으면 상자도 숨긴다
  const extraMenu = document.getElementById('extra-menu');
  if (extraMenu) extraMenu.hidden = [legacyChat, legacyArcade].every((el) => !el || el.hidden);
}

// ── 목록 ────────────────────────────────────────────────
// 글 하나 = 카드 한 줄. 왼쪽에 제목·정보, 오른쪽에 본문 첫 사진 썸네일 (사진이 없으면 아이콘 자리)
// - 누르는 곳: 제목 링크(.post-title-link)가 카드 전체를 덮는다(::after). 링크는 하나라 Tab 한 번·Enter로 들어가고,
//   화면 읽기 프로그램에는 제목만 링크 이름으로 읽힌다. 카드 안에 다른 링크·버튼을 넣을 때는 position: relative; z-index: 2를 준다 (덮개가 z-index 1)
// - 썸네일 주소는 이 사이트 버킷 주소(정화 규칙과 같은 식)만 쓴다. 꾸밈 그림이라 alt는 비운다
const THUMB_URL_RE = imageUrlPattern(SUPABASE_URL);
const DOC_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1-1.5z"/><path d="M13.5 3.5V8H18M9 12h6M9 15.5h6"/></svg>';
const NOTICE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h3l6 4V6L7 10H4z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/></svg>';

function postThumb(post, notice) {
  const url = typeof post.thumbUrl === 'string' && THUMB_URL_RE.test(post.thumbUrl) ? post.thumbUrl : '';
  const icon = `<span class="thumb-icon">${notice ? NOTICE_ICON : DOC_ICON}</span>`;
  if (!url) return `<div class="post-thumb no-image" aria-hidden="true">${icon}</div>`;
  return `<div class="post-thumb" aria-hidden="true">${icon}<img src="${esc(url)}" alt="" loading="lazy" decoding="async" width="160" height="120" referrerpolicy="no-referrer"></div>`;
}

function postRow(post, { showBoard, notice = false }) {
  const date = formatListDate(post.created_at);
  return `
    <li class="post-card${notice ? ' notice' : ''}">
      <div class="post-card-body">
        <div class="post-card-title">
          ${notice ? '<span class="tag-notice">공지</span>' : ''}
          ${showBoard && !notice ? `<span class="board-label">${esc(boardName(post.board))}</span>` : ''}
          ${guestMark(post.is_guest)}<a class="post-title-link" href="#/post/${post.id}">${esc(post.title)}</a>
          ${post.commentCount ? `<span class="comment-count" title="댓글 ${post.commentCount}개">[${post.commentCount}]</span>` : ''}
          ${post.isNew ? '<span class="badge-new" title="새 글">N</span>' : ''}
        </div>
        <div class="post-card-meta">
          <span class="meta-author">${esc(post.author)}</span>
          <span class="meta-date">${date}</span>
          <span class="meta-views">조회 ${post.views}</span>
          ${notice ? '' : `<span class="meta-no">No. ${post.id}</span>`}
        </div>
      </div>
      ${postThumb(post, notice)}
    </li>`;
}

// 썸네일을 받지 못하면(지워진 사진 등) 아이콘 자리로 바꾼다
function watchThumbs(root) {
  for (const img of root.querySelectorAll('.post-thumb img')) {
    const broken = () => { img.closest('.post-thumb')?.classList.add('no-image'); img.remove(); };
    // error는 비동기로 오므로 innerHTML 직후에 걸어도 놓치지 않는다 (complete로 미리 보지 않는다: 늦게 받는 사진은 아직 false일 수 있어서)
    img.addEventListener('error', broken, { once: true });
  }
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
  // 채팅형 게시판이면 글 목록 대신 채팅방 목록
  if (isChatBoard(slug)) return renderChatList(isCurrent, slug);
  // 휴지통 게시판(관리자에게만 보인다)은 복원·완전 삭제를 하는 목록
  if (slug === TRASH_BOARD && hasTrashBoard()) return renderTrash(params, isCurrent);
  const board = slug === 'all' || BOARDS.some((b) => b.slug === slug) ? slug : 'all';
  const q = params.get('q') ?? '';
  const result = await api.listPosts({ board, q, page: params.get('page'), pageSize: PAGE_SIZE });
  if (!isCurrent()) return board;
  const title = board === 'all' ? '전체글보기' : boardName(board);
  const showBoard = board === 'all';
  // 글쓰기 단추: 공지사항은 관리자에게만
  const canWriteHere = board === 'all' || writableBoards({ isAdmin: currentIsAdmin }).some((b) => b.slug === board);
  // 오락실 게시판: 게임 모음·같이 하기로 가는 단추와 안내 (예전 왼쪽 "오락실" 메뉴 대신)
  const arcadeHead = board === ARCADE_BOARD ? `
    <div class="arcade-head">
      <p class="arcade-help">글 제목이 <strong>같이 하기 방 이름</strong>이에요. 글 안의 <strong>오락실로 이동</strong>을 누르면 그 방으로 들어가요. 같이 하기에서 방 이름을 적어 방을 만들면 여기에 글이 생겨요.</p>
      <div class="arcade-actions">
        <a class="btn" href="game/">${ARCADE_SVG}오락실 가기</a>
        <a class="btn" href="game/play/">같이 하기 방 만들기</a>
      </div>
    </div>` : '';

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
    ${arcadeHead}
    <ul class="post-list" aria-label="${esc(title)} 글 목록">
      ${rows || `<li class="post-empty empty">${q ? `‘${esc(q)}’에 대한 검색 결과가 없어요.` : '아직 글이 없어요. 첫 글을 남겨 보세요!'}</li>`}
    </ul>
    <div class="list-foot">
      ${canWriteHere ? `<a class="btn btn-primary" href="#/write${board !== 'all' ? `?board=${board}` : ''}">글쓰기</a>` : ''}
    </div>
    ${pagination(board, result.page, result.totalPages, q)}`;

  watchThumbs(view);
  view.querySelector('#search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const keyword = new FormData(e.currentTarget).get('q').toString().trim();
    location.hash = boardHref(board, { q: keyword });
  });
  document.title = `${title} - J-Board`;
  return board;
}

// ── 휴지통 (관리자) ─────────────────────────────────────
// 삭제한 글이 모이는 게시판. 관리자만 보고(서버가 막는다), 원래 게시판으로 복원하거나 완전히 지운다 (DB 변경 R0007)
const trashByText = (t) => `${esc(t.byName ?? '알 수 없음')}${t.bySelf ? ' (작성자 본인)' : t.by ? ' (관리자)' : ''}`;

// 원래 게시판이 없어진 글을 복원할 때 옮길 게시판을 고르게 한다 → 게시판 주소 또는 null(취소)
function askRestoreBoard(post) {
  const boards = postBoards();
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog';
  dialog.innerHTML = `
    <form method="dialog">
      <h2 class="dialog-title">복원할 게시판 고르기</h2>
      <p class="dialog-desc">‘${esc(post.title)}’의 원래 게시판${post.trash?.from ? `(${esc(post.trash.from)})` : ''}이 없어졌어요. 어느 게시판으로 복원할까요?</p>
      <div class="dialog-choice">
        <select class="input" name="board" aria-label="복원할 게시판">
          ${boards.map((b) => `<option value="${esc(b.slug)}">${esc(b.name)}</option>`).join('')}
        </select>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn" data-cancel>취소</button>
        <button type="submit" class="btn btn-primary" ${boards.length ? '' : 'disabled'}>복원</button>
      </div>
    </form>`;
  document.body.append(dialog);
  return new Promise((resolve) => {
    const finish = (value) => { dialog.close(); dialog.remove(); resolve(value); };
    dialog.querySelector('[data-cancel]').addEventListener('click', () => finish(null));
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    dialog.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      finish(String(new FormData(e.currentTarget).get('board') || '') || null);
    });
    dialog.showModal();
  });
}

// 복원: 원래 게시판이 있으면 그리로, 없어졌으면 게시판을 고르게 한다 → 옮겨진 게시판 주소 또는 null(취소)
async function restorePost(post) {
  let target = null;
  if (!post.trash?.fromExists) {
    target = await askRestoreBoard(post);
    if (!target) return null;
  }
  return api.adminRestorePost(post.id, target);
}

async function renderTrash(params, isCurrent) {
  const result = await api.listTrash({ page: params.get('page'), pageSize: PAGE_SIZE });
  if (!isCurrent()) return TRASH_BOARD;
  const title = boardName(TRASH_BOARD);
  const rows = result.posts.map((p) => `
    <li class="post-card trash-card" data-trash-post="${p.id}">
      <div class="post-card-body">
        <div class="post-card-title">
          <span class="board-label">${esc(p.trash.fromName ?? '게시판 모름')}${p.trash.from && !p.trash.fromExists ? ' (없어짐)' : ''}</span>
          ${guestMark(p.is_guest)}<a class="post-title-link" href="#/post/${p.id}">${esc(p.title)}</a>
          ${p.commentCount ? `<span class="comment-count" title="댓글 ${p.commentCount}개">[${p.commentCount}]</span>` : ''}
        </div>
        <div class="post-card-meta">
          <span class="meta-author">${esc(p.author)}</span>
          <span class="meta-date">쓴 날 ${formatListDate(p.created_at)}</span>
          <span class="meta-trash">삭제 ${p.trash.at ? formatFullDate(p.trash.at) : '-'} · ${trashByText(p.trash)}</span>
          <span class="meta-no">No. ${p.id}</span>
        </div>
      </div>
      <div class="trash-actions">
        <button class="btn btn-small" type="button" data-restore="${p.id}">복원</button>
        <button class="btn btn-small btn-danger" type="button" data-purge="${p.id}">완전 삭제</button>
      </div>
    </li>`).join('');

  view.innerHTML = `
    <div class="board-head">
      <h1 class="board-title">${TRASH_ICON}${esc(title)}<span class="board-total">${result.total}개의 글</span></h1>
      ${result.total ? '<button class="btn btn-danger" type="button" id="btn-empty-trash">휴지통 비우기</button>' : ''}
    </div>
    <p class="trash-help">삭제한 글이 여기로 옮겨져요. <strong>관리자에게만 보여요.</strong> 복원하면 원래 게시판에 댓글과 함께 돌아가고, 완전 삭제하면 글·댓글이 지워져 되살릴 수 없어요.</p>
    <ul class="post-list trash-list" aria-label="${esc(title)} 글 목록">
      ${rows || '<li class="post-empty empty">휴지통이 비어 있어요.</li>'}
    </ul>
    ${pagination(TRASH_BOARD, result.page, result.totalPages, '')}`;

  const postOf = (id) => result.posts.find((p) => String(p.id) === String(id));
  view.querySelectorAll('[data-restore]').forEach((btn) => btn.addEventListener('click', async () => {
    const post = postOf(btn.dataset.restore);
    try {
      const to = await withBusy(btn, () => restorePost(post));
      if (!to) return;
      toast(`‘${boardName(to)}’ 게시판으로 복원했어요.`);
      render();
    } catch (err) { toast(err.message); }
  }));
  view.querySelectorAll('[data-purge]').forEach((btn) => btn.addEventListener('click', async () => {
    const post = postOf(btn.dataset.purge);
    if (!confirm(`‘${post.title}’ 글을 완전히 지울까요?\n댓글도 함께 지워지고 되살릴 수 없어요.`)) return;
    try {
      await withBusy(btn, () => api.adminPurgePost(post.id));
      toast('글을 완전히 지웠어요.');
      render();
    } catch (err) { toast(err.message); }
  }));
  view.querySelector('#btn-empty-trash')?.addEventListener('click', async (e) => {
    if (!confirm(`휴지통의 글 ${result.total}개를 모두 완전히 지울까요?\n댓글도 함께 지워지고 되살릴 수 없어요.`)) return;
    try {
      const n = await withBusy(e.currentTarget, () => api.adminEmptyTrash());
      toast(`휴지통을 비웠어요. (글 ${n}개)`);
      render();
    } catch (err) { toast(err.message); }
  });
  document.title = `${title} - J-Board`;
  return TRASH_BOARD;
}

// ── 글 보기 ─────────────────────────────────────────────
// 오락실 게시판 글: 제목 = 같이 하기 방 이름 → "오락실로 이동" 단추 (game/play/#<방 이름>)
function arcadeBox(post) {
  if (post.board !== ARCADE_BOARD) return '';
  const href = arcadeRoomHref(post.title);
  if (!href) return '<div class="arcade-go"><p class="arcade-note">제목에 방 이름으로 쓸 글자(한글·영문·숫자)가 없어 오락실로 이동할 수 없어요.</p></div>';
  return `<div class="arcade-go">
        <a class="btn btn-primary btn-arcade" href="${esc(href)}">${ARCADE_SVG}오락실로 이동</a>
        <span class="arcade-room">같이 하기 방 <strong>${esc(arcadeRoomName(post.title))}</strong></span>
      </div>`;
}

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
    if (post.inTrash) return '<span></span>'; // 휴지통 글은 그대로 보관한다 (복원하면 댓글도 그대로 돌아간다)
    if (c.canDelete) return `<button class="btn btn-small btn-ghost" type="button" data-delete-comment="${c.id}">삭제</button>`;
    if (c.guestDeletable) return `<button class="btn btn-small btn-ghost" type="button" data-guest-delete-comment="${c.id}">삭제</button>`;
    return '<span></span>';
  };

  const comments = post.comments.map((c) => `
    <li class="comment">
      <div class="avatar" aria-hidden="true">${esc(c.author.slice(0, 1))}</div>
      <div>
        <div class="comment-author">${authorHtml(c.author, c.is_guest)}${!c.is_guest && c.user_id === post.user_id ? ' <span class="tag-notice">작성자</span>' : ''}</div>
        ${c.content_format === 'html' ? `<div class="comment-text" data-comment-html="${c.id}"></div>` : `<p class="comment-text">${esc(c.content)}</p>`}
        <div class="comment-date">${formatFullDate(c.created_at)}</div>
      </div>
      ${commentDeleteButton(c)}
    </li>`).join('');

  // 댓글 입력: DB에 댓글 형식 칸(R0005)이 있으면 편집기(첫 줄은 평문 문단), 없으면 예전처럼 글자 칸
  const richComments = api.commentsRichReady();
  const commentInput = richComments
    ? '<div id="c-editor" aria-label="댓글 내용"><p class="loading">편집기를 불러오는 중…</p></div>'
    : `<textarea class="input" name="content" placeholder="댓글을 남겨보세요" maxlength="${LIMITS.comment}" aria-label="댓글 내용" required></textarea>`;
  let commentForm;
  if (post.inTrash) {
    commentForm = '<p class="comment-login">휴지통에 있는 글에는 댓글을 쓸 수 없어요.</p>';
  } else if (user) {
    commentForm = `<form class="comment-form" id="comment-form">
        <div class="writer-info"><strong>${esc(user.name)}</strong></div>
        ${commentInput}
        <p class="error" id="comment-error"></p>
        <div class="comment-form-foot"><button class="btn btn-primary btn-small" type="submit">등록</button></div>
      </form>`;
  } else if (guest) {
    commentForm = `<form class="comment-form" id="comment-form">
        <div class="comment-form-row">
          <span class="writer-info"><strong>${authorHtml(guest, true)}</strong></span>
          <input class="input" name="password" type="password" placeholder="비밀번호" title="댓글을 삭제할 때 필요해요" maxlength="${LIMITS.guestPasswordMax}" aria-label="댓글 비밀번호" autocomplete="new-password" required>
        </div>
        ${commentInput}
        <p class="error" id="comment-error"></p>
        <div class="comment-form-foot"><button class="btn btn-primary btn-small" type="submit">등록</button></div>
      </form>`;
  } else {
    commentForm = `<a class="comment-login" href="${loginHref()}">로그인하거나 비회원으로 들어와서 댓글을 남겨보세요 ›</a>`;
  }

  let actions = '';
  if (post.inTrash) {
    // 휴지통 글(관리자만 읽힌다): 복원·완전 삭제만
    actions = `<div>
          <button class="btn" type="button" id="btn-restore-post">복원</button>
          <button class="btn btn-danger" type="button" id="btn-purge-post">완전 삭제</button>
        </div>`;
  } else if (post.canEdit) {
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
      <a class="post-board" href="${boardHref(post.board)}">${post.inTrash ? TRASH_ICON : ''}${esc(boardName(post.board))} ›</a>
      ${post.inTrash ? `<p class="trash-note" id="trash-note"><strong>휴지통에 있는 글이에요.</strong> 관리자에게만 보여요. 원래 게시판: ${esc(post.trash.fromName ?? '모름')}${post.trash.from && !post.trash.fromExists ? ' (없어짐)' : ''} · 삭제: ${post.trash.at ? formatFullDate(post.trash.at) : '-'} · ${trashByText(post.trash)}</p>` : ''}
      <h1 class="post-title">${esc(post.title)}</h1>
      <div class="post-info">
        <span class="post-author"><span class="avatar" aria-hidden="true">${esc(post.author.slice(0, 1))}</span>${authorHtml(post.author, post.is_guest)}${post.isMine ? '<span class="tag-me">내 글</span>' : ''}</span>
        <span>${formatFullDate(post.created_at)}${post.updated_at ? ' (수정됨)' : ''}</span>
        <span>조회 ${post.views}</span>
        <span>댓글 ${post.comments.length}</span>
      </div>
      <div class="post-body" id="post-body">${post.content_format === 'html' ? '' : esc(post.content)}</div>
      ${arcadeBox(post)}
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
  // 편집기로 쓴 댓글(html, R0005 뒤)도 정화한 뒤에 그린다
  for (const c of post.comments) {
    if (c.content_format === 'html') renderRich(view.querySelector(`[data-comment-html="${c.id}"]`), c.content);
  }

  // 댓글 편집기 (첫 줄은 평문 문단으로 시작). 글 보기는 먼저 그리고 편집기는 뒤이어 불러온다
  let commentEditor = null;
  let commentEditorFailed = false;
  const commentMount = view.querySelector('#c-editor');
  if (commentMount) {
    import('./editor.js').then(({ createPostEditor }) => {
      if (!isCurrent() || !commentMount.isConnected) return;
      commentEditor = createPostEditor({
        mount: commentMount,
        kind: 'comment',
        placeholder: '댓글을 남겨보세요',
        uploadImage: (blob) => api.uploadImage(blob),
        searchPosts: (q) => api.searchPostTitles(q),
        limits: { chars: LIMITS.comment, images: LIMITS.commentImages },
        toast,
      });
      editorCleanup = () => commentEditor.destroy();
    }).catch((err) => {
      console.error(err);
      commentEditorFailed = true;
      if (commentMount.isConnected) commentMount.innerHTML = '<p class="error">편집기를 불러오지 못했어요. 새로고침해 주세요.</p>';
    });
  }

  // 글 삭제 안내: 휴지통(R0007)이 적용된 DB에서는 지워지지 않고 휴지통(관리자만 봄)으로 옮겨진다. 적용 전에는 예전처럼 바로 지워진다
  const deleteConfirm = () => (api.trashReady()
    ? '이 글을 삭제할까요?\n삭제한 글은 휴지통으로 옮겨져 관리자만 볼 수 있어요. (댓글도 함께 옮겨져요)'
    : '이 글을 삭제할까요? 댓글도 함께 지워져요.');
  const deletedToast = (res) => (res?.trashed ? '글을 삭제했어요. 휴지통으로 옮겼어요.' : '글을 삭제했어요.');

  // 회원 글 삭제
  view.querySelector('#btn-delete-post')?.addEventListener('click', async (e) => {
    if (!confirm(deleteConfirm())) return;
    try {
      const res = await withBusy(e.currentTarget, () => api.deletePost(post.id));
      toast(deletedToast(res));
      location.hash = boardHref(post.board);
    } catch (err) {
      toast(err.message);
    }
  });

  // 휴지통 글: 복원 / 완전 삭제 (관리자)
  view.querySelector('#btn-restore-post')?.addEventListener('click', async (e) => {
    try {
      const to = await withBusy(e.currentTarget, () => restorePost(post));
      if (!to) return;
      toast(`‘${boardName(to)}’ 게시판으로 복원했어요.`);
      render();
    } catch (err) {
      toast(err.message);
    }
  });
  view.querySelector('#btn-purge-post')?.addEventListener('click', async (e) => {
    if (!confirm('이 글을 완전히 지울까요?\n댓글도 함께 지워지고 되살릴 수 없어요.')) return;
    try {
      await withBusy(e.currentTarget, () => api.adminPurgePost(post.id));
      toast('글을 완전히 지웠어요.');
      location.hash = boardHref(TRASH_BOARD);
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
    if (api.trashReady() && !confirm(deleteConfirm())) return;
    const pw = await askPassword('글 삭제 — 비밀번호 확인');
    if (pw === null) return;
    try {
      const res = await withBusy(e.currentTarget, () => api.guestDeletePost(post.id, pw));
      toast(deletedToast(res));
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
    const errorEl = view.querySelector('#comment-error');
    errorEl.textContent = '';
    const data = Object.fromEntries(new FormData(form));
    if (commentMount) {
      if (!commentEditor) { errorEl.textContent = commentEditorFailed ? '편집기를 불러오지 못했어요. 새로고침해 주세요.' : '편집기를 불러오는 중이에요. 잠시 뒤에 눌러 주세요.'; return; }
      if (commentEditor.isUploading()) { errorEl.textContent = '사진을 올리는 중이에요. 다 올라간 뒤에 눌러 주세요.'; return; }
      data.content = commentEditor.getHTML();
      data.contentFormat = 'html';
    }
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
  if (post?.inTrash) throw new Error('휴지통에 있는 글은 고칠 수 없어요. 먼저 복원해 주세요.');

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

  // 게시판은 고르지 않는다 (2026-12-02 사용자 지시: 게시판 선택·작성자·제목 칸을 없앰)
  // 새 글: 글쓰기에 들어온 게시판(#/write?board=…). 없거나 글을 쓸 수 없는 게시판(채팅형 등)이면 자유게시판
  // 수정: 그 글의 게시판 그대로 (게시판 옮기기는 하지 않는다)
  // 작성자: 회원은 회원 이름, 비회원은 등록된 비회원 이름을 서버가 정한다 (화면에 칸을 두지 않는다)
  const writable = writableBoards(user); // 공지사항은 관리자만
  const fallback = writable.find((b) => b.slug === 'free')?.slug ?? writable.find((b) => b.slug !== NOTICE_BOARD)?.slug ?? writable[0]?.slug;
  const selected = post?.board ?? (writable.some((b) => b.slug === board) ? board : fallback);

  view.innerHTML = `
    <h1 class="write-title">${editing ? '글 수정' : '글쓰기'} <span class="write-board">· ${esc(boardName(selected))}</span></h1>
    <form class="form-grid" id="post-form" novalidate>
      <div class="field">
        <div id="f-editor" aria-label="제목(첫 줄)과 내용"><p class="loading">편집기를 불러오는 중…</p></div>
        ${selected === ARCADE_BOARD ? `<p class="jb-ed-note arcade-note"><strong>오락실 게시판: 첫 줄(제목)이 같이 하기 방 이름이 돼요.</strong> 한글·영문·숫자·-·_만 남고(빈칸·기호는 빠짐) ${ROOM_NAME_MAX_TEXT}자까지, 영문은 대문자로 바뀌어요. 글에 "오락실로 이동" 단추가 생겨요.</p>` : ''}
        <p class="jb-ed-note"><strong>첫 줄이 글 제목이 돼요</strong> (${LIMITS.title}자까지). 사진은 긴 쪽 ${IMAGE_MAX_SIDE}px로 줄여서 올라가요 (글 하나에 ${LIMITS.images}장까지). <strong>사진의 촬영 위치·기기 정보가 함께 올라갑니다.</strong></p>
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
    // 첫 줄 = 제목 ("제목 1"로 시작). 수정할 때는 지금 제목을 첫 줄에 넣고 그 아래에 본문을 연다
    postEditor = createPostEditor({
      mount: view.querySelector('#f-editor'),
      content: post?.content ?? '',
      format: post ? post.content_format : 'html',
      titleLine: true,
      title: post?.title ?? '',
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
    let title;
    try {
      title = titleFromFirstLine(postEditor.getTitle());
      if (selected === ARCADE_BOARD && !arcadeRoomName(title)) throw new Error('오락실 게시판은 첫 줄(제목)이 같이 하기 방 이름이에요. 한글·영문·숫자를 넣어 주세요.');
    } catch (err) {
      errorEl.textContent = err.message;
      postEditor.focus();
      return;
    }
    const data = { ...Object.fromEntries(new FormData(form)), board: selected, title, content: postEditor.getBodyHTML(), contentFormat: 'html' };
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
  document.title = `${editing ? '글 수정' : '글쓰기'} - J-Board`;
  // 새 글이면 첫 줄(제목)에 바로 쓸 수 있게 한다
  if (!editing) postEditor?.editor.commands.focus('start');
  return selected;
}

// ── 채팅 ────────────────────────────────────────────────
// 채팅형 게시판(R0003 뒤): #/board/<주소> 방 목록 + 방 만들기, #/room/3 방 화면
// 예전 방식(R0003 전 DB): #/chat 방 목록(모든 방), #/room/3 방 화면 (옛 주소 #/chat/3은 #/room/3으로)
// 열린 방: 누구나 들어오고, 들어오면 참가자가 된다
// 마감 방: 새로운 사람은 못 들어오고, 기존 참가자는 읽기만 가능. 참가자는 방을 다시 열 수 있다
// 실시간: 방 정보(chat_rooms)가 바뀌었다는 알림을 받으면 서버 함수로 메시지를 다시 가져온다
//         연결이 끊기면 5초마다 방 정보를 확인한다
let chatCleanup = null; // 채팅 화면을 떠날 때 실시간 연결·확인을 멈추는 함수
let adminCleanup = null; // 관리자 게시판 화면을 떠나거나 다시 그릴 때 끌기 기능을 정리하는 함수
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

// 방 상태 이름표. 서식 채팅(R0004 뒤)이면 3단계(입장·마감·종료), 아니면 예전 2단계(열림·마감)
const roomBadge = (room, rich = api.chatRichReady()) => {
  const state = roomState(room);
  if (!rich) return state === 'open' ? '<span class="room-badge open">열림</span>' : '<span class="room-badge closed">🔒 마감</span>';
  return `<span class="room-badge ${state}">${esc(ROOM_STATE_INFO[state].badge)}</span>`;
};

const liveStatusHtml = '<span class="chat-status" id="chat-status"><span class="dot"></span><span class="label">연결 중…</span></span>';

function setLiveStatus(online) {
  const el = view.querySelector('#chat-status');
  if (!el) return;
  el.classList.toggle('online', online);
  el.querySelector('.label').textContent = online ? '실시간 연결됨' : '연결이 끊겨 5초마다 확인 중';
}

// 실시간 연결 + 끊겼을 때 5초 확인을 묶어서 관리한다
// every: () => 밀리초. 실시간 알림이 오지 않는 사람(마감·종료 방의 비회원 참가자 등)이 연결과 상관없이 되풀이해 확인할 간격 (0이면 안 함)
function watchRooms({ roomId, board, onChange, poll, every }) {
  let closed = false;
  let timer = null;
  let extra = null;
  const startPoll = () => { if (!timer) timer = setInterval(() => { if (!closed) poll().catch(() => {}); }, 5000); };
  const stopPoll = () => { clearInterval(timer); timer = null; };
  const scheduleExtra = () => {
    const ms = every?.() || 0;
    extra = setTimeout(async () => {
      if (closed) return;
      if (ms && !timer) await poll().catch(() => {});
      if (!closed) scheduleExtra();
    }, ms || 5000);
  };
  if (every) scheduleExtra();
  const unsubscribe = api.subscribeRooms({
    roomId,
    board,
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
    clearTimeout(extra);
    unsubscribe();
  };
}

// 채팅방 목록으로 돌아가는 주소: 채팅형 게시판이면 그 게시판, 예전 방식이면 #/chat
function roomListHref(board) {
  if (board && isChatBoard(board)) return boardHref(board);
  if (!api.chatBoardsReady()) return '#/chat';
  const first = chatBoards().find((b) => b.slug === 'chat') ?? chatBoards()[0];
  return first ? boardHref(first.slug) : '#/';
}

// ── 채팅방 목록 ─────────────────────────────────────────
// board: 채팅형 게시판 주소 (예전 방식이면 없음 → 모든 방)
// 서식 채팅(R0004 뒤): 서버가 볼 수 있는 방만 준다 — 입장 방과 내가 참가한 마감·종료 방 (관리자는 모두)
async function renderChatList(isCurrent, board) {
  const active = board ?? 'chat';
  const user = await api.currentUser();
  const guest = user ? '' : guestName();
  let rooms = await api.listRooms(board, chatGuest());
  if (!isCurrent()) return active;
  const rich = api.chatRichReady();
  const title = board ? boardName(board) : '채팅방';
  const privateBoard = board && BOARDS.find((b) => b.slug === board)?.isPrivate;
  const who = privateBoard ? '이 게시판을 볼 수 있는 사람' : '누구나';

  const createForm = user || guest
    ? `<form class="room-create" id="room-form" autocomplete="off">
        <input class="input" name="name" maxlength="${LIMITS.roomName}" placeholder="새 채팅방 이름" aria-label="새 채팅방 이름" required>
        <button class="btn btn-primary" type="submit">방 만들기</button>
      </form>
      <p class="error" id="room-error"></p>`
    : `<a class="comment-login" href="${loginHref()}">로그인하거나 비회원으로 들어오면 방을 만들고 대화할 수 있어요 ›</a>`;
  const help = rich
    ? `입장 방은 ${who} 들어갈 수 있어요. 마감·종료된 방은 참가한 사람과 관리자에게만 보여요.`
    : `열린 방은 ${who} 들어갈 수 있어요. 마감된 방은 이미 참가한 사람만 들어가서 대화를 볼 수 있어요.`;

  view.innerHTML = `
    <div class="board-head">
      <h1 class="board-title">${board ? CHAT_ICON : ''}${esc(title)}${privateBoard ? '<span class="lock" title="비공개 게시판">🔒</span>' : ''}<span class="board-total" id="room-total"></span></h1>
      ${liveStatusHtml}
    </div>
    <p class="room-help">${board ? '채팅 게시판이에요. 방을 만들거나 골라서 대화해요. ' : ''}${help}</p>
    ${createForm}
    <ul class="room-list" id="room-list"></ul>`;

  function draw() {
    view.querySelector('#room-total').textContent = `${rooms.length}개의 방`;
    view.querySelector('#room-list').innerHTML = rooms.map((r) => {
      const state = roomState(r);
      const canEnter = state === 'open' || r.joined || (rich && user?.isAdmin);
      const last = r.last_message_at ? `마지막 대화 ${formatListDate(r.last_message_at)}` : '아직 대화 없음';
      const note = canEnter ? (rich && state !== 'open' && !r.joined ? ' · 관리자로 볼 수 있어요' : '') : ' · 기존 참가자만 들어갈 수 있어요';
      const inner = `
        <div class="room-name">${esc(r.name)} ${roomBadge(r, rich)}${r.joined ? '<span class="tag-me">참여 중</span>' : ''}</div>
        <div class="room-meta">참가자 ${r.participant_count}명 · ${last}${note}</div>`;
      return canEnter
        ? `<li><a class="room-item" href="#/room/${r.id}">${inner}</a></li>`
        : `<li><div class="room-item disabled" aria-disabled="true">${inner}</div></li>`;
    }).join('') || '<li class="empty">아직 채팅방이 없어요. 첫 방을 만들어 보세요!</li>';
  }
  draw();

  // 방 정보가 바뀌면 목록을 다시 받아온다 (짧은 시간에 여러 번 바뀌면 한 번만)
  let reloadTimer = null;
  const reload = async () => {
    rooms = await api.listRooms(board, chatGuest());
    if (isCurrent()) draw();
  };
  chatCleanup = watchRooms({
    board,
    onChange: () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(() => reload().catch(() => {}), 300); },
    poll: reload,
    // 마감·종료 방의 실시간 알림은 회원 참가자·관리자에게만 온다 (서버 읽기 규칙).
    // 비회원은 자기가 참가한 마감 방의 새 소식을, 다른 사람은 "방이 마감되어 목록에서 빠짐"을 알림으로 받지 못한다 → 가끔 다시 읽는다
    every: rich ? () => (user ? 60000 : 15000) : null,
  });

  const form = view.querySelector('#room-form');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = view.querySelector('#room-error');
    try {
      const id = await withBusy(form.querySelector('button[type=submit]'),
        () => api.createRoom({ name: form.elements.name.value, board }, chatGuest()));
      toast('채팅방을 만들었어요.');
      location.hash = `#/room/${id}`;
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });

  document.title = `${title} - J-Board`;
  return active;
}

// ── 채팅방 화면 ─────────────────────────────────────────
// 서식 채팅(R0004 뒤): 서식 입력창(도구 막대·이모지·첨부), 메시지의 서식·사진·파일·이모지 반응, 방 상태 3단계
// 예전 방식(R0004 전): 일반 글자 입력, 열림/마감
async function renderChatRoom(id, isCurrent) {
  const user = await api.currentUser();
  const guest = user ? '' : guestName();
  const canSpeak = Boolean(user || guest); // 로그인했거나 비회원으로 들어왔는지

  let room;
  let entry;
  let first;
  try {
    entry = await api.enterRoom(id, chatGuest());
    room = entry.room;
    first = await api.listChat(id, {}, chatGuest());
  } catch (err) {
    if (isCurrent()) {
      view.innerHTML = `
        <div class="empty">
          <p>${esc(err.message)}</p>
          <a class="btn" href="${roomListHref()}">채팅방 목록으로</a>
        </div>`;
    }
    return 'room';
  }
  const rich = api.chatRichReady();
  // 채팅형 게시판 방식이면 방이 속한 게시판으로 돌아가고 왼쪽 메뉴에도 그 게시판을 표시한다
  const board = room.board_slug && isChatBoard(room.board_slug) ? room.board_slug : null;
  const active = board ?? 'chat';
  const listHref = roomListHref(board);
  if (!isCurrent()) return active;

  const messages = new Map(); // 번호 → 메시지
  const drawn = new Map(); // 번호 → { sig, node } (그려 둔 메시지. 바뀌지 않았으면 다시 쓴다)
  let hasMore = first.length >= CHAT_PAGE_SIZE;
  let gone = false; // 방이 마감·종료되어 더 볼 수 없게 됨 (참가자가 아닌 방문자)
  let composer = null; // 서식 입력창
  const add = (rows) => rows.forEach((m) => m?.id && messages.set(Number(m.id), m));
  add(first);

  view.innerHTML = `
    <a class="post-board" href="${listHref}">‹ ${board ? `${esc(boardName(board))} 목록` : '채팅방 목록'}</a>
    <div class="board-head chat-room-head">
      <h1 class="board-title" id="room-title"></h1>
      <div class="chat-room-tools">
        ${liveStatusHtml}
        <span id="room-toggle-wrap"></span>
      </div>
    </div>
    <div class="chat-box${rich ? ' rich' : ''}" id="chat-box">
      <div class="chat-more"><button class="btn btn-small" type="button" id="chat-more" hidden>이전 대화 더 보기</button></div>
      <ol class="chat-list" id="chat-list" role="log" aria-label="채팅 메시지"></ol>
      <p class="chat-empty" id="chat-empty">아직 메시지가 없어요. 첫 인사를 남겨 보세요!</p>
      <div class="chat-drop" id="chat-drop" hidden>여기에 놓으면 첨부돼요</div>
    </div>
    <div id="chat-foot"></div>`;

  const box = view.querySelector('#chat-box');
  const list = view.querySelector('#chat-list');
  const moreBtn = view.querySelector('#chat-more');
  const foot = view.querySelector('#chat-foot');
  const nearBottom = () => box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const maxId = () => Math.max(0, ...messages.keys());
  const state = () => roomState(room);
  // 지금 글을 쓸 수 있는지: 참가자이고 종료가 아님 (예전 방식: 열린 방의 참가자)
  const canWrite = () => canSpeak && entry.joined && state() !== 'ended' && (rich || state() === 'open');
  // 반응을 남길 수 있는지 (서식 채팅만): 입장 방은 말할 수 있는 누구나, 마감 방은 참가자
  const canReact = () => rich && canSpeak && (state() === 'open' || (state() === 'closed' && entry.joined));
  // 답글을 달 수 있는지 (서식 채팅에서 글을 쓸 수 있을 때)
  const canReply = (m) => rich && canWrite() && m.format !== 'system';
  const canDelete = (m) => (rich
    ? Boolean(user?.isAdmin) || (m.mine && m.format !== 'system' && state() !== 'ended')
    : m.mine && state() === 'open');

  const closedNote = () => {
    const s = state();
    if (!rich) return `마감된 방이에요. 새로운 사람은 들어올 수 없고, 참가자는 대화를 볼 수만 있어요.${entry.joined ? ' 다시 대화하려면 “방 열기”를 눌러 주세요.' : ''}`;
    if (s === 'ended') return `종료된 방이에요. 참가자는 지난 대화를 볼 수만 있어요.${entry.can_manage ? ' 다시 대화하려면 “방 상태”에서 입장이나 마감으로 바꿔 주세요.' : ''}`;
    return '마감된 방이에요. 참가자만 대화할 수 있어요. 관리자는 대화를 볼 수 있지만, 참가자가 아니라서 쓸 수 없어요.';
  };

  // 첨부 올리기: 사진은 줄이고 메타 정보를 다시 넣은 JPEG로(글쓰기 편집기와 같은 방식), 일반 파일은 그대로
  async function uploadFile(file, { kind, name }) {
    if (kind === 'image') {
      const { prepareImage } = await import('./image-upload.js');
      const prepared = await prepareImage(file);
      const up = await api.uploadChatFile(prepared.blob, 'image');
      return { path: up.path, kind: 'image', name: `${name.replace(/\.[^.]*$/, '') || '사진'}.jpg`, width: prepared.width, height: prepared.height, size: prepared.bytes };
    }
    const up = await api.uploadChatFile(file, 'file');
    return { path: up.path, kind: 'file', name, size: file.size };
  }

  // 서식 입력창 만들기 (서식 편집기를 못 불러오면 일반 글상자로)
  async function mountComposer() {
    foot.innerHTML = '<p class="chat-closed chat-loading">입력창을 준비하는 중…</p>';
    let rich_ = null;
    try {
      rich_ = await import('./chat-composer.js');
    } catch { /* 일반 글상자로 */ }
    if (gone || !isCurrent() || !canWrite() || composer) return;
    const writerNode = document.createElement('strong');
    writerNode.innerHTML = user ? esc(user.name) : authorHtml(guest, true);
    composer = createComposer({
      writerNode,
      tools: rich_?.FORMAT_TOOLS ?? null,
      makeEngine: (opts) => (rich_ ? rich_.createRichEngine(opts) : createPlainEngine(opts)),
      upload: uploadFile,
      send: async ({ text, html, files, replyTo }) => {
        await api.sendChat(id, { content: text, html, files, replyTo }, chatGuest());
        await fetchNew();
        drawMessages({ stick: true });
      },
      toast,
    });
    // 마감 방이어도 입력창 위 안내 줄은 두지 않는다 (사용자 요청 2026-12-03 "채팅방 마감된 방 안내는 지워줘", 작업 로그 18장).
    // 마감은 방 머리의 🔒 마감 이름표와 "방을 마감했어요" 알림 줄로 알 수 있다
    foot.replaceChildren(composer.root);
  }
  function dropComposer() {
    composer?.destroy();
    composer = null;
  }

  // 방 이름·상태·상태 바꾸기 단추·입력창 (방 정보가 바뀔 때마다 다시 그림)
  function drawRoom() {
    view.querySelector('#room-title').innerHTML =
      `${esc(room.name)} ${roomBadge(room, rich)}<span class="board-total">참가자 ${room.participant_count}명</span>`;
    const wrap = view.querySelector('#room-toggle-wrap');
    if (rich) {
      wrap.innerHTML = entry.can_manage
        ? '<button class="btn btn-small" type="button" id="room-state" aria-haspopup="menu">⚙ 방 상태</button>'
        : '';
    } else {
      wrap.innerHTML = entry.joined
        ? `<button class="btn btn-small" type="button" id="room-toggle">${state() === 'open' ? '🔒 방 닫기' : '방 열기'}</button>`
        : '';
    }
    const hadFocus = foot.contains(document.activeElement);
    if (!canWrite()) {
      dropComposer();
      foot.innerHTML = state() !== 'open'
        ? `<p class="chat-closed">${esc(closedNote())}</p>`
        : `<a class="comment-login" href="${loginHref()}">로그인하거나 비회원으로 들어와서 대화에 참여해 보세요 ›</a>`;
    } else if (rich) {
      if (!composer) mountComposer();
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

  // 답글의 원글 찾기: 불러온 메시지에 없으면 서버에서 하나만 받아 둔다 (번호 → 메시지 | null(없음))
  const replyCache = new Map();
  const replyLoading = new Set();
  function replyInfo(replyId) {
    const n = Number(replyId);
    const found = messages.get(n) ?? replyCache.get(n);
    if (found) return { state: 'ok', author: found.author, snippet: replySnippet(found) };
    if (replyCache.has(n)) return { state: 'gone' };
    if (!replyLoading.has(n)) {
      replyLoading.add(n);
      api.getChatMessage(id, n, chatGuest())
        .then((m) => { replyCache.set(n, m ?? null); })
        .catch(() => { replyCache.set(n, null); })
        .finally(() => { replyLoading.delete(n); if (!gone && isCurrent()) drawMessages(); });
    }
    return { state: 'loading' };
  }

  const messageCtx = (m) => ({
    authorNode: (name, isGuest) => {
      const span = document.createElement('span');
      span.innerHTML = authorHtml(name, isGuest);
      return span;
    },
    timeText: formatChatTime,
    canDelete: canDelete(m),
    canReact: canReact() && m.format !== 'system',
    canReply: canReply(m),
    replyInfo,
  });

  // 메시지 목록을 그린다. 바뀌지 않은 메시지는 그려 둔 요소를 다시 쓴다 (사진이 깜빡이지 않게). stick이면 맨 아래로 내린다
  function drawMessages({ stick = false } = {}) {
    const rows = [...messages.values()].sort((a, b) => a.id - b.id);
    const nodes = [];
    const seen = new Set();
    let lastDay = '';
    for (const m of rows) {
      const day = formatChatDay(m.created_at);
      if (day !== lastDay) {
        const divider = document.createElement('li');
        divider.className = 'chat-day';
        divider.appendChild(Object.assign(document.createElement('span'), { textContent: day }));
        nodes.push(divider);
        lastDay = day;
      }
      const ctx = messageCtx(m);
      const sig = messageSignature(m, [ctx.canDelete, ctx.canReact, ctx.canReply, m.replyTo ? replyInfo(m.replyTo) : null]);
      let hit = drawn.get(m.id);
      if (!hit || hit.sig !== sig) {
        hit = { sig, node: messageElement(m, ctx) };
        drawn.set(m.id, hit);
      }
      seen.add(m.id);
      nodes.push(hit.node);
    }
    for (const key of [...drawn.keys()]) if (!seen.has(key)) drawn.delete(key);
    list.replaceChildren(...nodes);
    view.querySelector('#chat-empty').hidden = rows.length > 0;
    moreBtn.hidden = !hasMore;
    if (stick) box.scrollTop = box.scrollHeight;
    // 사진에 서명 주소를 넣는다 (볼 수 없는 사진은 자리 표시만)
    if (rich) fillImages(list, (paths) => api.chatFileUrls(paths), { local: (path) => api.localChatFile(path), fallback: (path) => api.downloadChatFile(path) }).then(() => { if (stick && isCurrent()) box.scrollTop = box.scrollHeight; }).catch(() => {});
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

  // 누가 메시지를 지웠거나 반응을 눌렀을 때: 보고 있던 범위를 다시 받아온다
  async function reloadLoaded() {
    const min = Math.min(...messages.keys());
    const rows = Number.isFinite(min)
      ? await api.listChat(id, { afterId: min - 1, limit: 500 }, chatGuest())
      : await api.listChat(id, {}, chatGuest());
    if (gone || !isCurrent()) return;
    const stick = nearBottom();
    messages.clear();
    replyCache.clear(); // 지워진 원글이 있을 수 있다
    add(rows);
    drawMessages({ stick });
  }

  // 답글의 원글로 가기: 불러오지 않은 옛 메시지면 원글부터 지금 보이는 곳까지 이어서 받아 온다 (최대 2000개)
  async function jumpTo(target) {
    const n = Number(target);
    if (!messages.has(n)) {
      let after = n - 1;
      const min = Math.min(...messages.keys());
      for (let i = 0; i < 4 && (!Number.isFinite(min) || after < min - 1); i += 1) {
        const rows = await api.listChat(id, { afterId: after, limit: 500 }, chatGuest());
        if (gone || !isCurrent()) return;
        if (!rows.length) break;
        add(rows);
        after = Math.max(...rows.map((m) => Number(m.id)));
        if (rows.length < 500) break;
      }
      hasMore = true; // 원글보다 오래된 대화가 더 있을 수 있다 ("이전 대화 더 보기"가 확인한다)
      drawMessages();
    }
    const node = list.querySelector(`.chat-msg[data-id="${n}"]`);
    if (!node) return toast('원글을 찾을 수 없어요. 삭제된 메시지일 수 있어요.');
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node.classList.remove('flash');
    void node.offsetWidth; // 같은 원글을 다시 눌러도 깜빡이게
    node.classList.add('flash');
    setTimeout(() => node.classList.remove('flash'), 2000);
  }

  function showGone() {
    gone = true;
    chatCleanup?.();
    chatCleanup = null;
    dropComposer();
    closePopover();
    view.innerHTML = `
      <div class="empty">
        <p>방이 마감되어 더 볼 수 없어요. 이미 참가한 사람만 들어갈 수 있어요.</p>
        <a class="btn" href="${listHref}">채팅방 목록으로</a>
      </div>`;
  }

  // 방 정보가 바뀌었을 때 (실시간 알림 또는 되풀이 확인). nextEntry: 방금 서버에서 다시 받은 내 자격 (없으면 상태가 바뀔 때 다시 받는다)
  async function applyRoom(next, nextEntry) {
    if (gone) return;
    const prev = room;
    const prevState = roomState(prev);
    room = { ...room, ...next };
    // 알림에 상태 칸이 없으면(예전 방식) 열림 여부로 맞추고, 그것도 없으면 그대로 둔다
    room.state = next.state || next.is_open !== undefined ? roomState({ state: next.state, is_open: next.is_open }) : prevState;
    room.is_open = room.state === 'open';
    if (nextEntry) entry = nextEntry;
    else if (prevState !== room.state) {
      // 상태가 바뀌면 내 자격(쓸 수 있는지·볼 수 있는지)도 달라진다 → 서버에 다시 묻는다
      try {
        entry = await api.enterRoom(id, chatGuest());
        room = { ...room, ...entry.room };
      } catch (err) {
        if (/마감|종료|찾을 수 없/.test(err.message)) return showGone();
      }
      if (gone || !isCurrent()) return;
    }
    if (state() !== 'open' && !entry.joined && !entry.can_manage) return showGone(); // 참가자가 아닌 방문자가 보던 방이 마감·종료됨
    if (prevState !== state() || prev.participant_count !== room.participant_count || prev.name !== room.name) {
      drawRoom();
      if (prevState !== state()) {
        drawMessages(); // 삭제·반응 단추 보이기/숨기기
        toast(rich
          ? { open: '방이 다시 열렸어요. 누구나 들어올 수 있어요.', closed: '방이 마감됐어요. 새로운 사람은 들어올 수 없어요.', ended: '대화가 종료됐어요. 이제 읽기만 할 수 있어요.' }[state()]
          : state() === 'open' ? '방이 다시 열렸어요.' : '방이 마감됐어요. 이제 읽기만 할 수 있어요.');
      }
    }
    if (room.delete_version !== prev.delete_version) await reloadLoaded();
    if (room.last_message_id > maxId()) await fetchNew();
  }

  // 서버에서 방 정보와 내 자격을 다시 받아 맞춘다
  async function refreshRoom() {
    let next;
    try {
      next = await api.enterRoom(id, chatGuest());
    } catch (err) {
      if (!gone && isCurrent() && /마감|종료|찾을 수 없/.test(err.message)) showGone();
      return;
    }
    if (gone || !isCurrent()) return;
    await applyRoom(next.room, next);
  }

  drawRoom();
  drawMessages({ stick: true });

  chatCleanup = watchRooms({
    roomId: id,
    onChange: (row) => applyRoom(row).catch(() => {}),
    poll: refreshRoom,
    // 회원이 아니면(비회원·방문자) 마감·종료 방의 실시간 알림을 받지 못한다 (서버 읽기 규칙) → 되풀이해 확인한다
    every: rich && !user ? () => (state() === 'open' ? 15000 : 5000) : null,
  });
  const stopWatch = chatCleanup;
  chatCleanup = () => { stopWatch(); dropComposer(); closePopover(); };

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

  // 방 상태 바꾸기 (서식 채팅: 입장·마감·종료 가운데 고르기 / 예전 방식: 열기·닫기)
  view.querySelector('#room-toggle-wrap').addEventListener('click', async (e) => {
    const stateBtn = e.target.closest('#room-state');
    if (stateBtn) {
      openStatePicker(stateBtn, {
        current: state(),
        onPick: async (next) => {
          const ask = { closed: '방을 마감할까요?\n새로운 사람은 들어올 수 없고, 참가자는 계속 대화할 수 있어요.\n마감한 방은 참가자와 관리자에게만 보여요.', ended: '대화를 종료할까요?\n아무도 새 메시지를 보낼 수 없고, 참가자는 지난 대화를 볼 수만 있어요.\n나중에 다시 열 수 있어요.' }[next];
          if (ask && !confirm(ask)) return;
          try {
            await withBusy(stateBtn, () => api.setRoomState(id, next, chatGuest()));
            await refreshRoom();
          } catch (err) {
            toast(err.message);
          }
        },
      });
      return;
    }
    const btn = e.target.closest('#room-toggle');
    if (!btn) return;
    const open = state() !== 'open';
    if (!open && !confirm('방을 닫을까요?\n새로운 사람은 들어올 수 없고, 참가자도 대화를 볼 수만 있어요.')) return;
    try {
      await withBusy(btn, () => api.setRoomOpen(id, open, chatGuest()));
      await refreshRoom();
    } catch (err) {
      toast(err.message);
    }
  });

  // 메시지 안의 단추들: 삭제, 반응, 답글, 원글로 가기, 사진 크게 보기, 파일 보기
  list.addEventListener('click', async (e) => {
    const replyBtn = e.target.closest('[data-reply-open]');
    if (replyBtn) {
      const m = messages.get(Number(replyBtn.dataset.replyOpen));
      if (m && composer) composer.setReply({ id: m.id, author: m.author, snippet: replySnippet(m) });
      return;
    }
    const jump = e.target.closest('[data-jump]');
    if (jump) {
      try { await jumpTo(jump.dataset.jump); } catch (err) { toast(err.message); }
      return;
    }
    const del = e.target.closest('[data-delete-chat]');
    if (del) {
      if (!confirm('이 메시지를 삭제할까요?')) return;
      const msgId = Number(del.dataset.deleteChat);
      try {
        await withBusy(del, () => api.deleteChat(msgId, chatGuest()));
        messages.delete(msgId);
        drawMessages();
      } catch (err) {
        toast(err.message);
      }
      return;
    }
    const react = async (msgId, emoji, btn) => {
      try {
        await withBusy(btn, () => api.reactChat(msgId, emoji, chatGuest()));
        await reloadLoaded();
      } catch (err) {
        toast(err.message);
      }
    };
    const chip = e.target.closest('[data-react]');
    if (chip) return react(Number(chip.dataset.id), chip.dataset.react, chip);
    const opener = e.target.closest('[data-react-open]');
    if (opener) return openReactionPicker(opener, (emoji) => react(Number(opener.dataset.reactOpen), emoji, null));
    const image = e.target.closest('[data-image]');
    if (image) {
      const img = image.querySelector('img');
      if (!img?.src || image.classList.contains('locked')) return;
      return openLightbox({ url: img.src, name: image.dataset.name, getBlob: () => api.downloadChatFile(image.dataset.image) });
    }
    const file = e.target.closest('[data-file]');
    if (file) {
      openFileViewer({ name: file.dataset.name, size: Number(file.dataset.size) || 0, getBlob: () => api.downloadChatFile(file.dataset.file) });
    }
  });

  // 파일을 대화 창에 끌어 놓으면 첨부한다 (서식 채팅에서 글을 쓸 수 있을 때만)
  if (rich) {
    const drop = view.querySelector('#chat-drop');
    const hasFiles = (e) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
    box.addEventListener('dragover', (e) => {
      if (!hasFiles(e) || !composer) return;
      e.preventDefault();
      drop.hidden = false;
    });
    box.addEventListener('dragleave', (e) => { if (!box.contains(e.relatedTarget)) drop.hidden = true; });
    box.addEventListener('drop', (e) => {
      drop.hidden = true;
      if (!hasFiles(e) || !composer) return;
      e.preventDefault();
      composer.addFiles(e.dataTransfer.files);
    });
  }

  // 보내기 — 예전 방식의 한 줄 입력창 (Enter 키로도 보내진다)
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

  document.title = `${room.name} - ${board ? boardName(board) : '채팅'} - J-Board`;
  return active;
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
// 채팅형 게시판이면 글 대신 채팅방을 다른 채팅형 게시판으로 옮기거나 방·대화를 함께 지운다 (같은 종류로만 옮길 수 있다)
// 돌려주는 값: { moveTo } (moveTo가 null이면 함께 삭제) 또는 취소하면 null
function askBoardDelete(board, count) {
  const chat = board.kind === 'chat';
  const what = chat ? '채팅방' : '글';
  const others = BOARDS.filter((b) => b.slug !== board.slug && b.slug !== TRASH_BOARD && (b.kind === 'chat') === chat);
  // 휴지통(R0007)이 적용된 DB에서는 "글도 함께 삭제"가 글을 휴지통으로 보낸다 (채팅형 게시판의 방·대화는 그대로 지워진다)
  const toTrash = !chat && api.trashReady();
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog';
  dialog.innerHTML = `
    <form method="dialog">
      <h2 class="dialog-title">게시판 삭제: ${esc(board.name)}</h2>
      <p class="dialog-desc">이 게시판에 ${what}이 ${count}개 있어요. ${what}을 어떻게 할까요?</p>
      <div class="dialog-choice">
        <label><input type="radio" name="how" value="move" ${others.length ? 'checked' : 'disabled'}> 다른 ${chat ? '채팅 ' : ''}게시판으로 옮기기${others.length ? '' : ` (옮길 ${chat ? '채팅 ' : ''}게시판이 없어요)`}</label>
        <select class="input" name="moveTo" aria-label="옮길 게시판" ${others.length ? '' : 'disabled'}>
          ${others.map((b) => `<option value="${esc(b.slug)}">${esc(b.name)}</option>`).join('')}
        </select>
        <label><input type="radio" name="how" value="delete" ${others.length ? '' : 'checked'}> ${toTrash ? '글을 휴지통으로 보내기 (게시판만 지워져요. 복원할 때 게시판을 골라요)' : `${chat ? '채팅방·대화' : '글·댓글'}도 함께 삭제 (되돌릴 수 없어요)`}</label>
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
        if (!confirm(toTrash ? `'${board.name}' 게시판을 지우고 글 ${count}개를 휴지통으로 보낼까요?` : `'${board.name}' 게시판과 ${what} ${count}개를 모두 지울까요? 되돌릴 수 없어요.`)) return;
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
    const stats = await api.stats().catch(() => lastStats); // 글·방 수를 새로 받는다 (방금 옮기거나 지운 것이 맞게)
    if (!isCurrent()) return 'admin';
    const counts = stats?.boards ?? {};
    const roomCounts = stats?.rooms ?? {};
    const countOf = (b) => Number(b.kind === 'chat' ? roomCounts[b.slug] : counts[b.slug]) || 0;
    const ready = api.chatBoardsReady(); // DB에 게시판 종류(R0003)가 있는지
    const treeReady = api.boardTreeReady(); // DB에 게시판 상위 칸(R0008)이 있는지
    await api.roomCounts(chatGuest()).catch(() => null); // 서식 채팅(R0004)이 적용됐는지 알아본다
    if (!isCurrent()) return 'admin';
    const chatRich = api.chatRichReady();
    const kindLabel = (b) => (b.slug === TRASH_BOARD ? `${TRASH_ICON} 휴지통` : b.kind === 'chat' ? `${CHAT_ICON} 채팅` : '<span class="board-icon" aria-hidden="true">📝</span> 게시판');
    const fixedPrivate = (b) => b.slug === NOTICE_BOARD || b.slug === TRASH_BOARD; // 늘 관리자 전용: 공개·허용 회원·삭제 불가
    body = `
      <p class="admin-help board-move-help"><strong>줄을 꾹 눌러 끌면 게시판을 옮길 수 있어요</strong> (왼쪽 ⠿ 손잡이는 바로 끌 수 있어요). ${treeReady ? '위아래로 끌어 순서를 바꾸고, <strong>오른쪽으로 밀어 놓으면 앞 게시판의 하위</strong>가 돼요 (3단계까지). 왼쪽 메뉴가 그대로 트리로 보여요.' : '위아래로 끌어 순서를 바꿔요. 상하위 관계(메뉴 트리)는 DB 변경(R0008)이 적용된 뒤에 쓸 수 있어요.'} 키보드: 손잡이에서 Alt+↑↓${treeReady ? ' (순서), Alt+→ (하위로), Alt+← (위 단계로)' : ''}.</p>
      <p class="sr-only" id="board-drag-live" aria-live="polite"></p>
      <p class="admin-help">게시판 주소(영문)와 종류(게시판·채팅)는 만든 뒤에 바꿀 수 없어요. 💬 채팅 게시판에 들어가면 글 대신 채팅방 목록이 나와요. 🔒 비공개 게시판은 허용한 회원과 관리자만 보고 쓸 수 있어요. <strong>공지사항은 관리자만 보고 쓰는 게시판</strong>이라 지우거나 공개로 바꿀 수 없고 허용 회원도 둘 수 없어요. 🕹️ 오락실(arcade) 게시판은 같이 하기와 이어져요 (글 제목 = 방 이름).${hasTrashBoard() ? ' 🗑 <strong>휴지통(trash)</strong>은 삭제한 글이 모이는 관리자 전용 게시판이라 지우거나 공개로 바꿀 수 없어요. 다른 게시판처럼 끌어서 옮길 수 있고(예: 관리자용 게시판 아래), 어디에 두어도 관리자에게만 보여요. 휴지통 아래에는 게시판을 둘 수 없어요.' : ''}</p>
      <div class="admin-scroll"><table class="admin-table">
        <thead><tr><th class="drag-col"><span class="sr-only">옮기기</span></th><th>주소</th><th>종류</th><th>이름</th><th>글·방</th><th>비공개</th><th></th></tr></thead>
        <tbody>${BOARDS.map((b) => `
          <tr data-board="${esc(b.slug)}" data-depth="${b.depth}" data-parent="${esc(b.parent ?? '')}" class="depth-${b.depth}">
            <td class="drag-col"><button type="button" class="drag-handle" data-handle="${esc(b.slug)}" aria-label="${esc(b.name)} 게시판 옮기기 (끌거나 Alt+화살표)" title="끌어서 옮기기 (키보드: Alt+화살표)"><span aria-hidden="true">⠿</span></button></td>
            <td class="nowrap board-slug-cell"><span class="tree-indent">${b.depth > 1 ? '<span class="tree-mark" aria-hidden="true">└</span>' : ''}${esc(b.slug)}</span>${b.depth > 1 ? `<span class="sr-only"> (${b.depth}단계, 상위 ${esc(boardName(b.parent))})</span>` : ''}</td>
            <td class="nowrap board-kind" title="종류는 바꿀 수 없어요">${kindLabel(b)}</td>
            <td><input class="input" name="name" value="${esc(b.name)}" maxlength="${LIMITS.boardName}" aria-label="${esc(b.slug)} 게시판 이름"></td>
            <td class="num nowrap">${b.kind === 'chat' ? `방 ${countOf(b)}` : `글 ${countOf(b)}`}</td>
            <td class="nowrap"><label><input type="checkbox" name="private" ${b.isPrivate ? 'checked' : ''} ${fixedPrivate(b) ? 'disabled' : ''}> 🔒</label></td>
            <td><div class="actions">
              <button class="btn btn-small" type="button" data-save-board>저장</button>
              ${b.isPrivate && !fixedPrivate(b) ? `<a class="btn btn-small" href="#/admin?tab=boards&members=${encodeURIComponent(b.slug)}">허용 회원</a>` : ''}
              ${fixedPrivate(b) ? '' : '<button class="btn btn-small btn-danger" type="button" data-delete-board>삭제</button>'}
            </div></td>
          </tr>
          ${openSlug === b.slug ? `
          <tr><td colspan="7"><div class="admin-sub">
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
      <form class="board-create" id="board-add-form" novalidate>
        <h2 class="board-create-title">새 게시판 만들기</h2>
        <fieldset class="kind-choice">
          <legend>종류</legend>
          <label class="kind-option"><input type="radio" name="kind" value="board" checked>
            <span><strong><span class="board-icon" aria-hidden="true">📝</span> 게시판</strong><small>지금처럼 글을 쓰고 댓글을 달아요</small></span></label>
          <label class="kind-option${ready ? '' : ' disabled'}"><input type="radio" name="kind" value="chat" ${ready ? '' : 'disabled'}>
            <span><strong>${CHAT_ICON} 채팅</strong><small>${ready ? '들어가면 채팅방 목록이 나오고 방에서 대화해요' : 'DB 변경(R0003)이 적용된 뒤에 만들 수 있어요'}</small></span></label>
        </fieldset>
        <div class="admin-add">
          <input class="input" name="slug" placeholder="주소 (예: photo)" maxlength="20" aria-label="새 게시판 주소">
          <input class="input" name="name" placeholder="이름 (예: 사진게시판)" maxlength="${LIMITS.boardName}" aria-label="새 게시판 이름">
          <button class="btn btn-primary" type="submit">게시판 만들기</button>
        </div>
        <p class="admin-help">종류는 만든 뒤에 바꿀 수 없어요.</p>
      </form>
      <section class="board-create chat-clean">
        <h2 class="board-create-title">채팅 첨부 정리</h2>
        <p class="admin-help">지워진 메시지·30일이 지나 정리된 메시지의 사진·파일과, 올려 놓고 보내지 않은 파일(올린 지 하루 지난 것)을 저장소에서 지워요. 지금 대화에 붙어 있는 첨부는 지워지지 않아요.</p>
        <div class="admin-add">
          <button class="btn" type="button" id="btn-chat-clean" ${chatRich ? '' : 'disabled'}>남은 파일 찾아서 지우기</button>
          <span class="admin-help" id="chat-clean-result">${chatRich ? '' : 'DB 변경(R0004)이 적용된 뒤에 쓸 수 있어요'}</span>
        </div>
      </section>`;
    bind = () => {
      const rowBoard = (el) => BOARDS.find((b) => b.slug === el.closest('[data-board]').dataset.board);
      // 줄을 꾹 눌러 끌어서 순서·상하위 바꾸기 (js/board-drag.js). 상위 칸이 없는 DB(R0008 전)에서는 순서만
      const live = view.querySelector('#board-drag-live');
      adminCleanup = enableBoardDrag({
        table: view.querySelector('.admin-table'),
        wrap: view.querySelector('.admin-scroll'),
        getFlat: () => BOARDS,
        maxDepth: treeReady ? 3 : 1,
        announce: (text) => { if (live) live.textContent = text; },
        onMove: async (slug, target) => {
          const y = window.scrollY;
          try {
            await api.adminMoveBoard(slug, target);
            toast('게시판을 옮겼어요.');
          } catch (err) {
            toast(err.message);
          }
          // 다시 그려도 보던 자리와 손잡이 초점을 지킨다 (키보드로 이어서 옮길 수 있게)
          await render();
          window.scrollTo(0, y);
          view.querySelector(`[data-handle="${CSS.escape(slug)}"]`)?.focus({ preventScroll: true });
        },
      });
      view.querySelectorAll('[data-save-board]').forEach((btn) => btn.addEventListener('click', async () => {
        const row = btn.closest('[data-board]');
        const board = rowBoard(btn);
        const priv = row.querySelector('[name=private]').checked;
        try {
          await withBusy(btn, async () => {
            await api.adminUpdateBoard(board.slug, { name: row.querySelector('[name=name]').value, sort: board.sort }); // 순서는 끌어서 바꾼다
            if (priv !== board.isPrivate) await api.adminSetBoardPrivate(board.slug, priv);
          });
          toast('게시판을 저장했어요.');
          render();
        } catch (err) { toast(err.message); }
      }));
      view.querySelectorAll('[data-delete-board]').forEach((btn) => btn.addEventListener('click', async () => {
        const board = rowBoard(btn);
        const count = countOf(board);
        const what = board.kind === 'chat' ? '채팅방' : '글';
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
          toast(count ? `게시판을 지웠어요. ${what} ${n}개를 ${moveTo ? '옮겼어요' : board.kind !== 'chat' && api.trashReady() ? '휴지통으로 보냈어요' : '함께 지웠어요'}.` : '게시판을 지웠어요.');
          render();
        } catch (err) { toast(err.message); }
      }));
      view.querySelector('#btn-chat-clean').addEventListener('click', async (e) => {
        const out = view.querySelector('#chat-clean-result');
        out.textContent = '찾는 중…';
        try {
          const { found, removed } = await withBusy(e.currentTarget, () => api.adminCleanChatFiles());
          out.textContent = found === 0 ? '지울 파일이 없어요.'
            : removed === found ? `${removed}개를 지웠어요.` : `${found}개 가운데 ${removed}개를 지웠어요. 남은 파일은 잠시 뒤 다시 눌러 주세요.`;
        } catch (err) {
          out.textContent = err.message;
        }
      });
      view.querySelector('#board-add-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        try {
          await withBusy(e.currentTarget.querySelector('button[type=submit]'), () => api.adminCreateBoard(f));
          toast(f.kind === 'chat' ? '채팅 게시판을 만들었어요.' : '게시판을 만들었어요.');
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

// 옛 채팅 주소를 새 주소로 (바꿀 것이 없으면 null)
function legacyChatRedirect(name, arg) {
  if (name !== 'chat') return null;
  if (arg) return `#/room/${encodeURIComponent(arg)}`;
  if (!api.chatBoardsReady()) return null; // 예전 방식: #/chat이 방 목록
  const href = roomListHref();
  if (href === '#/') toast('채팅 게시판이 없어요. 관리자가 게시판 관리에서 만들 수 있어요.');
  return href;
}

let api;
let renderSeq = 0;

// 통계(회원·글·댓글 수, 게시판별 글 수·방 수)
// 채팅형 게시판의 방 수: 서식 채팅(R0004 뒤)이면 "내가 볼 수 있는 방"만 센 수로 바꾼다 (마감·종료 방은 참가자·관리자만 본다)
async function loadStats() {
  const stats = await api.stats();
  if (api.chatBoardsReady()) {
    const counts = await api.roomCounts(chatGuest()).catch(() => null);
    if (counts) stats.rooms = counts;
  }
  return stats;
}
let lastStats = null; // 직전 통계 (새 통계를 받기 전까지 메뉴를 비워 두지 않도록)

async function render() {
  // 서버 응답을 기다리는 사이 다른 화면으로 이동하면 늦게 온 응답은 버린다
  const seq = ++renderSeq;
  const isCurrent = () => seq === renderSeq;
  const { name, arg, params } = parseRoute();

  // 옛 채팅 주소: #/chat/3 → #/room/3, (채팅형 게시판 방식이면) #/chat → 첫 채팅형 게시판
  // replace라서 방문 기록에 옛 주소가 남지 않고, 바뀐 주소로 hashchange가 다시 불린다
  const moved = legacyChatRedirect(name, arg);
  if (moved) {
    location.replace(moved);
    return;
  }

  // 채팅 화면을 떠나거나 다시 그릴 때는 실시간 연결을 먼저 끊는다
  if (chatCleanup) {
    chatCleanup();
    chatCleanup = null;
  }
  // 관리자 게시판 화면의 끌기 기능을 정리한다
  if (adminCleanup) {
    adminCleanup();
    adminCleanup = null;
  }
  // 글쓰기 화면을 떠날 때는 편집기(떠 있는 메뉴·이벤트)를 정리한다
  if (editorCleanup) {
    editorCleanup();
    editorCleanup = null;
  }

  // 화면 전환 중 표시 (이전 화면이 남아 있으면 잠깐 흐리게)
  view.setAttribute('aria-busy', 'true');
  renderSidebar(lastStats, name === 'board' ? arg ?? 'all' : name === 'chat' || name === 'admin' ? name : name === 'room' ? '' : 'all');
  const statsPromise = loadStats().then((s) => (lastStats = s)).catch(() => lastStats);
  const userPromise = api.currentUser().catch(() => null);

  let active = 'all';
  try {
    if (name === 'post') active = await renderPost(arg, isCurrent);
    else if (name === 'write') active = await renderForm({ board: params.get('board') }, isCurrent);
    else if (name === 'edit') active = await renderForm({ editId: arg }, isCurrent);
    else if (name === 'login') active = await renderLogin(params, isCurrent);
    else if (name === 'signup') active = await renderSignup(params, isCurrent);
    else if (name === 'room') active = await renderChatRoom(arg, isCurrent);
    else if (name === 'chat') active = await renderChatList(isCurrent); // 예전 방식(R0003 전)의 방 목록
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
