// 화면 그리기와 주소(#/...) 처리
import {
  createApi, BOARDS, LIMITS, titleFromFirstLine, NOTICE_BOARD, ARCADE_BOARD, boardName, isChatBoard, chatBoards,
  writableBoards, arcadeRoomName, arcadeRoomHref, hasArcadeBoard, TRASH_BOARD, hasTrashBoard, postBoards,
  DEFAULT_POST_TYPE, postTypeInfo, writablePostTypes, defaultPostType, POST_SUB_TYPES, PAGE_MAX, CHAT_BOARD, isCollectionBoard, collectionsOn, arcadeTitle,
  POST_SORTS, DEFAULT_POST_SORT, LIST_STYLES, DEFAULT_LIST_STYLE, FEED_PAGE_SIZE, BOARD_TYPES, DEFAULT_BOARD_TYPE, FIXED_NORMAL_BOARDS, boardTypeInfo, boardTypeOf, aggregateBoards, aggregateCalendars, aggregateDocsBoards, mergeAggregatePage,
} from './api.js';
import { renderDocsBoard, openDocsPicker, closeDocFullscreen, docLink, docReadLink } from './docs-view.js';
import { takeDocScroll, rememberDocScroll } from './doc-back.js';
import { closeReader, unlockSpeech } from './read-view.js';
import { PRIVATE_ROUTE, PRIVATE_SHELL, renderPrivateDocs } from './private-docs.js';
import { clearDrafts, draftKey, mountDraft } from './draft.js';
import { docsFullPath, cleanDocsPath, listDocs, cachedDocDates, fetchDocDates, DOC_KINDS, docExt, docTitle } from './docs-board.js';
import { SUPABASE_URL, SUPABASE_KEY, DOCS_CHAT_ID, NAVER_MAP_CLIENT_ID, TSUMMON_URL, LAB_GAMES, PROD_HOST } from './config.js';
import { renderRich } from './rich-view.js';
import { roomState } from './chat-rich.js';
import { liveStatusHtml, mountChatPanel, roomBadge, watchRooms } from './chat-panel.js';
import { mountChat, CHAT_AUTO_FIT_DEFAULT } from './chat-mount.js';
import { imageUrlPattern } from './sanitize.js';
import { ancestorsOf, parentChoices } from './board-tree.js';
import { enableBoardDrag } from './board-drag.js';
import { VERSION } from './version.js';
import { postLinkUrl, postYoutubeOnly, linkSiteName } from './link-post.js';
import { buildCarousel, youtubeBlock, feedPieces } from './media-carousel.js';
import { loadPreview, fillPreview } from './link-preview.js';
import { addInlineLinkCards, inlineLinkTargets } from './inline-links.js';
import { renderCalendar, calHref } from './calendar-view.js';
import { photoTripHtml, mountRouteMap } from './photo-trip.js';
import { writableTargets, defaultTarget, rememberTarget } from './calendar-multi.js';
import { placeMapHtml, mountPlaceMap } from './place-map.js';
import { mountEventBox, ruleChanged, askScope, undoBar, eventCardHtml } from './calendar-form.js';
import { validateEvent, planEdit, planDelete, scopeChoices, spanDays, expandEvents, eventsOnDay } from './calendar-model.js';
import { isOccurrence, addDays, parseDate, WEEKDAY_NAMES, weekdayOf, kstToday, kstIso } from './rrule.js';
import { startPush, mountPushSettings, mountInstall, disablePush } from './push.js';
import { bellHtml, bindBell } from './notify-ui.js';
import { startHomeWidget } from './home-widget.js';
import { setHomeSnow, refreshHomeSnow } from './home-snow.js';
import { latestApkUrl } from './app-download.js';
import { initSidebar, closeDrawer, updateGlassInk, todayCount, todayFromPosts, LINE_ICONS, animateSub, restoreMenu, saveMenu, storedUserId } from './sidebar.js';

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
  // 주소의 한글 등은 브라우저에 따라 %EA%B4… 처럼 바뀌어 오므로 되돌린다 (게시판 주소는 영문만 만들 수 있지만 DB에 직접 넣은 주소도 열리게. 작업 로그 26장)
  const parts = path.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  return { name: parts[0] ?? 'board', arg: parts[1], params };
}

function boardHref(slug, { page, q } = {}) {
  const params = new URLSearchParams();
  if (page && page > 1) params.set('page', page);
  if (q) params.set('q', q);
  const qs = params.toString();
  return `#/board/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`;
}

// 로그인 후 돌아갈 주소. 내부 주소(#/...)만 허용한다.
function safeNext(value) {
  return typeof value === 'string' && value.startsWith('#/') ? value : '#/';
}

function loginHref(next = location.hash || '#/') {
  return `#/login?next=${encodeURIComponent(next)}`;
}
// 회원 로그인 탭으로 (비회원은 글쓰기·방 만들기를 할 수 없어 회원 탭을 먼저 보인다)
function memberLoginHref(next = location.hash || '#/') {
  return `#/login?tab=member&next=${encodeURIComponent(next)}`;
}
// 비회원이 할 수 없는 일 (2026-12-04 사용자 지시 "비회원의 경우 채팅방에서 대화랑 게임 참여는 할 수 있지만 글쓰기 방만들기는 안되도록", 작업 로그 33장)
// 비회원도 채팅 대화·이모지 반응·댓글·게임 참여, 이미 쓴 비회원 글 수정·삭제(비밀번호)는 그대로 할 수 있다
const MEMBER_ONLY_ROOM = '채팅방 만들기는 회원만 할 수 있어요. 회원으로 로그인해 주세요.';
const memberOnlyNote = (text, id = '') => `<a class="comment-login member-only"${id ? ` id="${id}"` : ''} href="${memberLoginHref()}">${esc(text)} ›</a>`;

// ── 운영 서버의 로그인·게시판·오락실 끄기 (R0042·R0043, 관리자 → 서버 관리) ──
// 운영 주소에서 열렸을 때만 설정을 읽는다(1분 기억). 화면에서만 막는 것이다(DB와 회원은 개발 서버와 같다)
// - 로그인 끔: 첫 화면 그림과 안내만 남는다(회원·비회원 입장, 게시판, 오락실, 관리자 화면 모두 막음). 들어와 있던 사람은 이 사이트에서만 나가게 한다 (2026-12-26 사용자 결정 "모두 막히게 바꾸기")
// - 게시판 끔: 오락실을 뺀 게시판·글·채팅방·검색·글쓰기 대신 안내, 메뉴에서도 뺌 / 오락실 끔: 오락실 게시판·오락실 글만. 둘 다 관리자도 같다(관리자 화면은 열림)
// 설정을 못 읽으면 이 기기가 마지막으로 읽은 값, 그것도 없으면 모두 켬
const isProdSite = () => location.hostname === PROD_HOST || window.__tttProdSite === true; // __tttProdSite: 화면 시험 전용
const PROD_SETTINGS_KEY = 'jb-prod-settings';
const SITE_CLOSED_TEXT = 'Closed';
const BOARDS_CLOSED_TEXT = '지금은 이 사이트에서 게시판을 볼 수 없어요.';
const ARCADE_CLOSED_TEXT = '지금은 이 사이트에서 오락실을 열 수 없어요.';
let loginClosed = false;
let boardsClosed = false;
let arcadeClosed = false;
let prodCheckedAt = 0;
async function checkProdSettings(force = false) {
  if (!isProdSite() || (!force && Date.now() - prodCheckedAt < 60_000)) return;
  prodCheckedAt = Date.now();
  let set = {};
  try {
    const slow = new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), 4000); });
    set = await Promise.race([api.serverSettings(), slow]);
    try { localStorage.setItem(PROD_SETTINGS_KEY, JSON.stringify(set)); } catch { /* 무시 */ }
  } catch {
    try { set = JSON.parse(localStorage.getItem(PROD_SETTINGS_KEY)) ?? {}; } catch { /* 무시 */ }
  }
  loginClosed = set.prod_login === false;
  boardsClosed = loginClosed || set.prod_boards === false;
  arcadeClosed = loginClosed || set.prod_arcade === false;
  document.body.toggleAttribute('data-boards-closed', boardsClosed);
  // 첫 화면은 본문이 없어 그림 위에 안내를 따로 띄운다
  document.getElementById('site-closed')?.remove();
  if (loginClosed) document.body.insertAdjacentHTML('beforeend', `<p id="site-closed" role="status">${SITE_CLOSED_TEXT}</p>`);
}
const isArcadePost = (post) => post.board === ARCADE_BOARD || post.post_type === 'arcade';
const closedHtml = (text) => `<div class="empty" id="server-closed"><p>${text}</p><a class="btn" href="#/">첫 화면으로</a></div>`;
// 지금 주소가 끈 화면이면 안내 글, 아니면 ''. 글(#/post/N)은 오락실 글인지 읽어 봐야 알아서 renderPost가 본다
function closedText(name, arg, params) {
  if (loginClosed) return name === 'board' && arg === undefined && !params.get('q') && !params.get('page') ? '' : SITE_CLOSED_TEXT;
  if ((name === 'board' && arg === ARCADE_BOARD) || (name === 'write' && params.get('board') === ARCADE_BOARD)) return arcadeClosed ? ARCADE_CLOSED_TEXT : '';
  const boardScreen = ['write', 'edit', 'room', 'chat', PRIVATE_ROUTE].includes(name) || (name === 'board' && (arg !== undefined || params.get('q') || params.get('page')));
  return boardsClosed && boardScreen ? BOARDS_CLOSED_TEXT : '';
}
async function leaveIfLoginClosed() {
  if (!loginClosed) return;
  if (guestName()) setGuestName(''); // 비회원도 나가게 한다 (정해 둔 이름은 기기에 남는다)
  if (!(await api.currentUser().catch(() => null))) return;
  if (api.calendarReady()) await disablePush(api).catch(() => {});
  await api.logout({ hereOnly: true }).catch(() => {});
  toast(SITE_CLOSED_TEXT);
}

// ── 상단 회원 메뉴 / 사이드바 ───────────────────────────
function renderAuthNav(user) {
  // 유리 사이드바(2026-12-20): 이름은 맨 위 프로필(#side-me), 알림·관리자 화면·로그아웃은 사이드바 아래(#auth-nav)
  const nav = document.getElementById('auth-nav');
  const me = document.getElementById('side-me');
  const { name } = parseRoute();
  const here = name === 'login' || name === 'signup' ? '#/' : location.hash || '#/';
  const guest = user ? '' : guestName();
  currentIsAdmin = Boolean(user?.isAdmin);
  const row = (tag, attrs, icon, label) => `<${tag} class="side-row"${attrs}><span class="mi-icon">${icon}</span><span class="mi-name">${label}</span></${tag}>`;
  if (user) {
    // 이름을 누르면 회원 정보(#/account) 화면으로 간다 (2026-12-16 사용자 요청)
    me.innerHTML = `<a class="me-link${name === 'account' ? ' active' : ''}" id="me-link" href="#/account" title="회원 정보 보기"${name === 'account' ? ' aria-current="page"' : ''}>${esc(user.name)}님 <small>· 회원 정보</small></a>`;
    // 사이드바 아래 "관리자 화면" 줄은 없앴다 (2026-12-20 사용자 요청). 관리자 화면은 "관리자" 묶음 아래 회원 관리·게시판 관리로
    nav.innerHTML = `${api.calendarReady() ? bellHtml() : ''}${row('button', ' type="button" id="btn-logout"', LINE_ICONS.logout, '로그아웃')}`;
  } else if (loginClosed) {
    me.innerHTML = '';
    nav.innerHTML = '';
  } else if (guest) {
    me.innerHTML = `<span class="user-name">${guestMark(true)}${esc(guest)}님</span>`;
    nav.innerHTML = `${row('a', ` href="${loginHref(here)}"`, LINE_ICONS.login, '로그인')}${row('button', ' type="button" id="btn-guest-exit"', LINE_ICONS.logout, '나가기')}`;
  } else {
    me.innerHTML = `<span class="side-auth"><a class="side-auth-btn" href="${loginHref(here)}">로그인</a><a class="side-auth-btn" href="#/signup?next=${encodeURIComponent(here)}">회원가입</a></span>`;
    nav.innerHTML = row('a', ` href="${loginHref(here)}"`, LINE_ICONS.login, '로그인');
  }
  nav.querySelector('#btn-logout')?.addEventListener('click', async (e) => {
    try {
      // 로그아웃하면 이 기기 알림도 끈다 (같은 폰을 다른 회원이 쓰면 남의 알림이 가지 않게, 기획 v1.7)
      await withBusy(e.currentTarget, async () => { if (api.calendarReady()) await disablePush(api).catch(() => {}); await api.logout(); });
      clearDrafts(); // 임시 저장한 글도 지운다
      toast('로그아웃했어요.');
    } catch (err) {
      toast(err.message);
    }
    render();
  });
  if (user && api.calendarReady()) bindBell(api);
  else document.body.classList.remove('has-unread'); // 로그아웃하면 ☰ 단추의 🔔 표시도 없앤다
  nav.querySelector('#btn-guest-exit')?.addEventListener('click', () => {
    api.leaveGuest(guestToken()); // 이름을 바로 놓아줌: 다른 브라우저에서 같은 이름으로 바로 들어올 수 있다 (R0024)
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
// 일반 게시판 표시 (왼쪽 메뉴, 2026-12-13 사용자 요청). 관리자 화면의 일반 게시판 아이콘과 같다
const NORMAL_ICON = '<span class="board-icon" aria-hidden="true">📝</span>';

// 메뉴 트리에서 펼쳐 둔 게시판(하위를 보이는 상위 게시판)의 주소들. 이 기기에 기억한다
// 유리 사이드바(2026-12-20, 결정 ⑨): 묶음(하위가 있는 게시판)은 처음에 접혀 있고 펼친 것을 기억한다 (예전에는 접은 것을 기억 'ttt-menu-closed')
const MENU_OPEN_KEY = 'ttt-menu-open';
function openMenus() {
  try {
    const list = JSON.parse(localStorage.getItem(MENU_OPEN_KEY) || '[]');
    return new Set(Array.isArray(list) ? list.map(String) : []);
  } catch { return new Set(); }
}
function saveOpenMenus(set) {
  try { localStorage.setItem(MENU_OPEN_KEY, JSON.stringify([...set])); } catch { /* 무시 */ }
}
let menuStats = null; // 메뉴를 마지막으로 그릴 때 쓴 값 (접기·펴기 단추를 누르면 같은 값으로 다시 그린다)
let menuActive = null;

// 묶음(하위가 있는 게시판) 열고 닫기: 다시 그리지 않고 그 자리에서 아래로 스르르 (js/sidebar.js animateSub)
// 접힌 레일에서 묶음을 누르거나, 닫힌 묶음 이름을 처음 누를 때도 이것으로 연다
function setMenuGroup(slug, open) {
  const set = openMenus();
  if (open) set.add(slug); else set.delete(slug);
  saveOpenMenus(set);
  const li = document.querySelector(`#board-menu li[data-slug="${CSS.escape(slug)}"]`);
  if (!li) return;
  li.classList.toggle('closed', !open);
  const btn = li.querySelector(':scope > .menu-toggle');
  if (btn) {
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', `${li.querySelector(':scope > a .mi-name')?.textContent.trim() ?? ''} 하위 게시판 ${open ? '접기' : '펼치기'}`);
    btn.title = `하위 게시판 ${open ? '접기' : '펼치기'}`;
    btn.textContent = open ? '▾' : '▸';
  }
  animateSub(li.querySelector(':scope > ul.sub'), open);
}
const openMenuGroup = (slug) => setMenuGroup(slug, true);

// 메뉴 한 줄의 아이콘(선 아이콘, 결정 ⑤)·이름. 숫자는 오늘 새 글 수(캘린더는 오늘 일정 수), 0이면 숨긴다 (2026-12-20 사용자 요청)
function menuItemHtml(slug, name, count, extra, activeBoard, attrs = '') {
  const kind = /\btype-(folder|aggregate|docs|calendar)\b/.exec(extra)?.[1]
    ?? (extra.includes('chat') ? 'chat' : extra.includes('arcade') ? 'arcade' : extra.includes('trash') ? 'trash' : 'plain');
  const icon = LINE_ICONS[kind] ?? LINE_ICONS.plain; // 비공개 묶음도 종류 아이콘(폴더·종합), 자물쇠는 이름 옆 작은 표시만 (2026-12-20 사용자 요청)
  const kindName = kind === 'chat' ? '채팅 ' : kind === 'plain' || kind === 'arcade' || kind === 'trash' ? '' : `${boardTypeInfo(kind).label} 게시판 `;
  const active = slug === activeBoard;
  return `<a href="${boardHref(slug)}" class="${active ? 'active' : ''}"${active ? ' aria-current="page"' : ''}${attrs}>
        <span class="mi-icon">${icon}</span><span class="mi-name">${kindName ? `<span class="sr-only">${kindName}</span>` : ''}${esc(name)}${extra.includes('private') ? `<span class="lock" title="비공개 게시판">${LINE_ICONS.lock}</span>` : ''}</span><span class="count"${count !== '' ? ` title="오늘 ${kind === 'calendar' ? '일정' : '새 글'} ${count}개"` : ''}>${count === '' ? '' : `${count}<span class="sr-only">${kind === 'calendar' ? '개 오늘 일정' : '개 오늘 새 글'}</span>`}</span>
      </a>`;
}

// "연구실" 묶음의 하위 게시판 뒤에 붙는 앱 바로가기 (2026-12-26 사용자 요청). 연구실이 안 보이는 사람에게는 함께 안 보인다
// - J-Fitness: 이 사이트에 fitness/가 있을 때만 (운영 서버에는 올라가면 저절로 나온다). TSummon·게임 앱(LAB_GAMES): 사용자만 열 수 있는 비공개 페이지라 관리자에게만, 새 창
const LAB_BOARD = 'laboratory';
let hasFitness = false;
async function findFitness() {
  hasFitness = await fetch('fitness/', { method: 'HEAD' }).then((r) => r.ok, () => false);
  if (hasFitness && document.querySelector(`#board-menu li[data-slug="${LAB_BOARD}"]`)) renderSidebar(menuStats, menuActive);
}
function labItemsHtml(depth) {
  const newTab = ' target="_blank" rel="noopener noreferrer"';
  const item = (id, href, icon, name, attrs = '') => `<li class="depth-${depth} app-item"><a${id ? ` id="${id}"` : ' data-lab-game'} href="${esc(href)}"${attrs}><span class="mi-icon">${icon}</span><span class="mi-name">${esc(name)}</span><span class="count"></span></a></li>`;
  return (hasFitness ? item('fitness-link', 'fitness/', LINE_ICONS.fitness, 'J-Fitness') : '')
    + (currentIsAdmin && TSUMMON_URL ? item('summon-link', TSUMMON_URL, LINE_ICONS.summon, 'TGame_Summon', newTab) : '')
    + (currentIsAdmin ? LAB_GAMES.map((g) => (g.version ? item('', g.version, LINE_ICONS[g.icon] ?? LINE_ICONS.arcade, g.name, ' data-lab-apk') : item('', g.url, LINE_ICONS.arcade, g.name, newTab))).join('') : '');
}

// 새 앱 받기: version.json을 읽은 뒤 새 창이 아니라 지금 창에서 받는다 (읽고 나서 새 창을 열면 휴대폰이 막는다. 설치 파일은 내려받기라 화면은 그대로 남는다)
async function downloadLabApk(link) {
  if (link.dataset.busy) return;
  link.dataset.busy = '1';
  const url = await latestApkUrl(link.href);
  delete link.dataset.busy;
  if (url) location.assign(url);
  else toast('새 앱 정보를 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.');
}

function renderSidebar(stats, activeBoard) {
  // 로그인하지 않은 사람에게는 오락실 메뉴 하나만 그린다 (2026-12-17 사용자 요청, 작업 로그 106장). 오락실 게시판(R0006)이 없으면 예전 "오락실" 메뉴(game/ 링크)가 그 하나다
  if (document.body.hasAttribute('data-anon')) {
    const arcade = BOARDS.find((b) => b.slug === ARCADE_BOARD);
    document.getElementById('board-menu')?.replaceChildren();
    if (arcade && !arcadeClosed) {
      document.getElementById('board-menu').innerHTML = `<li class="arcade depth-1" data-slug="${esc(arcade.slug)}">${menuItemHtml(arcade.slug, arcade.name, '', 'arcade', activeBoard)}</li>`;
    }
    saveMenu(null, null); // 로그아웃: 기억한 메뉴를 지운다
    menuActive = activeBoard;
    syncExtraMenu(activeBoard);
    return;
  }
  // 다른 게시판으로 옮겨 가면 그 게시판의 상위들은 펼친다 (지금 어디에 있는지 보이게)
  const open = openMenus();
  if (activeBoard !== menuActive) {
    const before = open.size;
    for (const slug of ancestorsOf(BOARDS, activeBoard)) open.add(slug);
    if (open.size !== before) saveOpenMenus(open);
  }
  menuStats = stats;
  menuActive = activeBoard;
  // 종합 게시판의 하위가 모두 캘린더면 메뉴에서 캘린더 아이콘으로 보이고 하위 메뉴는 펼치지 않는다 (2026-12-18 사용자 요청: 캘린더 고르기는 화면의 ☰ 서랍)
  const calendarOnlyAggregate = (b) => {
    if ((b.type ?? DEFAULT_BOARD_TYPE) !== 'aggregate') return false;
    const kids = BOARDS.filter((c) => c.parent === b.slug);
    return kids.length > 0 && kids.every((k) => (k.type ?? DEFAULT_BOARD_TYPE) === 'calendar' && !BOARDS.some((g) => g.parent === k.slug));
  };
  const countOf = (slug) => todayCount(slug, { boards: BOARDS, today: stats?.today ?? null, collection: isCollectionBoard, chatSlug: CHAT_BOARD, arcadeSlug: ARCADE_BOARD, trashSlug: TRASH_BOARD });
  const info = (b) => {
    const collected = isCollectionBoard(b.slug);
    const chat = b.kind === 'chat' || (collected && b.slug === CHAT_BOARD);
    const type = b.type ?? DEFAULT_BOARD_TYPE;
    const extra = [`depth-${b.depth}`, type !== DEFAULT_BOARD_TYPE ? `type-${calendarOnlyAggregate(b) ? 'calendar' : type}` : '', b.isPrivate ? 'private' : '', chat ? 'chat' : '', b.slug === ARCADE_BOARD && !chat ? 'arcade' : '', b.slug === TRASH_BOARD ? 'trash' : '',
      type === DEFAULT_BOARD_TYPE && !chat && b.slug !== ARCADE_BOARD && b.slug !== TRASH_BOARD ? 'plain' : ''].join(' ').replace(/\s+/g, ' ').trim();
    return { count: countOf(b.slug), extra };
  };
  // 관리자 화면 메뉴 회원·비회원·게시판: 관리자 화면 탭 대신 사이드바 "관리자" 묶음 맨 아래 (2026-12-20 사용자 요청)
  // "관리자"라는 최상위 게시판이 없으면 맨 아래에 "관리자" 묶음을 따로 만든다. 관리자에게만
  const adminTab = parseRoute().name === 'admin' ? (ADMIN_TABS.some(([k]) => k === parseRoute().params.get('tab')) ? parseRoute().params.get('tab') : 'members') : null;
  // 운영 서버에서 끈 게시판·오락실은 메뉴에서 뺀다 (R0043). 게시판을 끄면 오락실만 맨 윗단계로 남는다
  const shown = BOARDS.filter((b) => (b.slug === ARCADE_BOARD ? !arcadeClosed : !boardsClosed));
  const roots = boardsClosed ? shown.map((b) => ({ ...b, depth: 1 })) : shown.filter((b) => b.depth === 1);
  const adminHost = currentIsAdmin ? shown.find((b) => b.depth === 1 && b.name.trim() === '관리자')?.slug ?? null : null;
  if (adminTab && adminHost) open.add(adminHost);
  // 회원 관리(안에 회원·비회원 탭) · 게시판 관리 (2026-12-20 사용자 요청)
  const adminItems = !currentIsAdmin ? '' : ADMIN_SIDE_MENU.map(([k, label, tabs]) => { const on = tabs.includes(adminTab); return `<li class="depth-2 admin-item" data-admin-tab="${k}"><a href="#/admin?tab=${k}" class="${on ? 'active' : ''}"${on ? ' aria-current="page"' : ''}><span class="mi-icon">${LINE_ICONS[k === 'members' ? 'user' : k === 'home' ? 'image' : k === 'server' ? 'server' : 'gear']}</span><span class="mi-name">${label}</span><span class="count"></span></a></li>`; }).join('');
  const node = (b) => {
    const { count, extra: base } = info(b);
    const kids = calendarOnlyAggregate(b) ? [] : shown.filter((c) => c.parent === b.slug);
    const more = (b.slug === LAB_BOARD ? labItemsHtml(b.depth + 1) : '') + (b.slug === adminHost ? adminItems : '');
    const hasSub = kids.length > 0 || Boolean(more);
    const isClosed = hasSub && !open.has(b.slug);
    const extra = [base, hasSub ? 'has-sub' : '', isClosed ? 'closed' : ''].join(' ').replace(/\s+/g, ' ').trim();
    const sub = !hasSub ? '' : `
      <button type="button" class="menu-toggle" data-menu-toggle="${esc(b.slug)}" aria-expanded="${isClosed ? 'false' : 'true'}" aria-label="${esc(b.name)} 하위 게시판 ${isClosed ? '펼치기' : '접기'}" title="하위 게시판 ${isClosed ? '펼치기' : '접기'}">${isClosed ? '▸' : '▾'}</button>
      <ul class="sub"${isClosed ? ' hidden' : ''}>${kids.map(node).join('')}${more}</ul>`;
    return `
    <li class="${extra}" data-slug="${esc(b.slug)}">
      ${menuItemHtml(b.slug, b.name, count, extra, activeBoard)}${sub}
    </li>`;
  };
  const menu = document.getElementById('board-menu');
  // '전체글보기' 메뉴는 없앴다 (2026-12-12 사용자 요청, 작업 로그 78장)
  const adminAlone = adminItems && !adminHost
    ? (() => {
      const closed = !open.has('__admin') && !adminTab;
      return `<li class="depth-1 private has-sub${closed ? ' closed' : ''}" data-slug="__admin"><a href="#/admin" class="${adminTab ? 'active' : ''}"><span class="mi-icon">${LINE_ICONS.folder}</span><span class="mi-name">관리자</span><span class="count"></span></a>
      <button type="button" class="menu-toggle" data-menu-toggle="__admin" aria-expanded="${closed ? 'false' : 'true'}" aria-label="관리자 하위 메뉴 ${closed ? '펼치기' : '접기'}" title="하위 메뉴 ${closed ? '펼치기' : '접기'}">${closed ? '▸' : '▾'}</button>
      <ul class="sub"${closed ? ' hidden' : ''}>${adminItems}</ul></li>`;
    })()
    : '';
  menu.innerHTML = roots.map(node).join('') + adminAlone;
  bindMenuToggle(menu);
  saveMenu(menu, storedUserId(SUPABASE_URL));
  syncExtraMenu(activeBoard);
}

// 접기·펴기 단추 (메뉴를 다시 그려도 한 번만 건다)
function bindMenuToggle(menu) {
  if (menu.dataset.bound) return;
  menu.dataset.bound = '1';
  menu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-menu-toggle]');
    if (!btn) return;
    e.preventDefault();
    const slug = btn.dataset.menuToggle;
    setMenuGroup(slug, !openMenus().has(slug));
  });
}

// 왼쪽 예전 메뉴 상자(💬 채팅·오락실): 로그인하지 않은 사람에게는 채팅을 숨기고 오락실만 둔다
function syncExtraMenu(activeBoard) {
  // 메뉴 쪽 "글쓰기" 단추는 없앴다 (2026-12-03 사용자 지시). 글쓰기는 게시판마다 검색 단추 옆의 글쓰기 단추로 들어간다 (renderList의 .list-write)
  // 예전 "💬 채팅" 메뉴는 DB에 게시판 종류(R0003)가 없을 때만 보인다 (그 뒤에는 채팅형 게시판이 게시판 목록에 있다)
  // 모아 보기 방식(R0010 뒤)에도 숨긴다 (채팅 게시판이 채팅 모음이다)
  const legacyChat = document.getElementById('chat-menu-item');
  const chatInBoards = Boolean(api?.chatBoardsReady() || api?.collectionsReady());
  const anon = document.body.hasAttribute('data-anon');
  if (legacyChat) legacyChat.hidden = chatInBoards || anon || boardsClosed;
  document.getElementById('chat-link')?.classList.toggle('active', activeBoard === 'chat' && !chatInBoards);
  // 예전 "오락실" 메뉴(game/ 링크)는 오락실 게시판(R0006)이 없을 때만 보인다 (그 뒤에는 오락실 게시판이 게시판 목록에 있다)
  const legacyArcade = document.getElementById('arcade-menu-item');
  if (legacyArcade) legacyArcade.hidden = hasArcadeBoard() || arcadeClosed;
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
  // 주소만 있는 글은 링크 미리 보기의 대표 사진으로 채운다 (fillLinkThumbs)
  if (!url) return `<div class="post-thumb no-image" aria-hidden="true"${post.linkUrl ? ` data-preview="${esc(post.linkUrl)}"` : ''}>${icon}</div>`;
  return `<div class="post-thumb" aria-hidden="true">${icon}<img src="${esc(url)}" alt="" loading="lazy" decoding="async" width="160" height="120" referrerpolicy="no-referrer"></div>`;
}

// 글 형식 표시 (목록). 게시판-댓글이 아닌 글에만 붙인다: 게시판-채팅·채팅 💬, 오락실 🕹️
function postTypeMark(post) {
  const type = postTypeInfo(post.post_type);
  if (!type.mark) return '';
  const title = type.value === 'arcade' ? '오락실 글: 같이 하기 방' : type.value === 'chat' ? '채팅 글: 채팅방' : `${type.label} 글: 댓글 자리에 채팅이 있어요`;
  return `<span class="post-type-mark type-${esc(type.value)}" title="${esc(title)}"><span aria-hidden="true">${type.mark}</span><span class="sr-only">${esc(type.label)}</span></span>`;
}

// 주소만 있는 글(R0028 link_url, 기획 1장): 제목을 누르면 그 주소를 새 창으로. 옆에 🔗 사이트 이름, 글 화면(댓글·수정)으로 가는 작은 "글" 링크
// 피싱 주소일 수 있으므로 늘 새 창 + 사이트 이름을 보여 준다. 누를 때 조회수를 센다(bindLinkPosts)
function postTitleLink(post) {
  if (!post.linkUrl) return `<a class="post-title-link" href="#/post/${post.id}">${esc(post.title)}</a>`;
  const site = linkSiteName(post.linkUrl);
  return `<a class="post-title-link is-link" href="${esc(post.linkUrl)}" target="_blank" rel="noopener noreferrer nofollow" data-link-post="${post.id}" title="${esc(site)} 새 창으로 열기">${esc(post.title)}</a><span class="link-mark" aria-hidden="true">🔗<span class="link-site">${esc(site)}</span></span><span class="sr-only">(주소로 바로 가는 글, ${esc(site)})</span>`;
}
function postOpenLink(post) {
  return post.linkUrl ? `<a class="post-open-link" href="#/post/${post.id}" title="글 화면 (댓글·수정)">글 보기</a>` : '';
}
// 주소로 바로 가는 글을 누르면 조회수를 센다 (글 화면을 거치지 않으므로. 이 탭에서 한 번만 — 글 화면과 같은 기준)
function bindLinkPosts(root) {
  root.addEventListener('click', (e) => {
    const a = e.target.closest?.('[data-link-post]');
    if (!a) return;
    const id = a.dataset.linkPost;
    let seen = false;
    try { seen = Boolean(sessionStorage.getItem(`ttt-seen-${id}`)); sessionStorage.setItem(`ttt-seen-${id}`, '1'); } catch { /* 무시 */ }
    if (!seen) api.countView(id);
  });
}

function postRow(post, { showBoard, notice = false }) {
  const date = formatListDate(post.created_at);
  return `
    <li class="post-card${notice ? ' notice' : ''}">
      <div class="post-card-body">
        <div class="post-card-title">
          ${notice ? '<span class="tag-notice">공지</span>' : ''}
          ${showBoard && !notice ? `<span class="board-label">${esc(boardName(post.board))}</span>` : ''}
          ${guestMark(post.is_guest)}${postTitleLink(post)}${post.hidden ? '<span class="hidden-mark" title="비공개 글" aria-label="비공개 글">🔒</span>' : ''}
          ${boardTypeOf(post.board) === 'calendar' ? '<span class="cal-mark" title="일정 글" aria-label="일정 글">🗓️</span>' : ''}${postTypeMark(post)}${post.commentCount ? `<span class="comment-count" title="댓글 ${post.commentCount}개">[${post.commentCount}]</span>` : ''}
          ${post.isNew ? '<span class="badge-new" title="새 글">N</span>' : ''}
        </div>
        <div class="post-card-meta">
          <span class="meta-author">${esc(post.author)}</span>
          <span class="meta-date">${date}</span>
          <span class="meta-views">조회 ${post.views}</span>
          ${notice ? '' : `<span class="meta-no">No. ${post.id}</span>`}
          ${postOpenLink(post)}
        </div>
      </div>
      ${postThumb(post, notice)}
    </li>`;
}

// 주소만 있는 글의 썸네일 = 링크 미리 보기의 대표 사진 (기획 1-6, R0029·서버 함수 link-preview)
function fillLinkThumbs(root) {
  for (const box of root.querySelectorAll('.post-thumb[data-preview]')) {
    loadPreview(box.dataset.preview).then((p) => {
      if (!p?.image || !box.isConnected) return;
      const img = document.createElement('img');
      Object.assign(img, { src: p.image, alt: '', loading: 'lazy', decoding: 'async', width: 160, height: 120, referrerPolicy: 'no-referrer' });
      img.addEventListener('error', () => { box.classList.add('no-image'); img.remove(); }, { once: true });
      box.classList.remove('no-image');
      box.append(img);
    });
  }
}

// 링크 카드(글 보기·인스타형 목록)에 대표 사진·제목·설명을 더한다
function fillLinkCard(card) {
  if (!card) return;
  loadPreview(card.getAttribute('href')).then((p) => {
    if (!p || !card.isConnected) return;
    fillPreview(card, p, { textBox: card.querySelector('.link-card-info') ?? card, cls: 'link-card' });
    if (p.siteName) { const site = card.querySelector('.link-card-site'); if (site) site.textContent = `🔗 ${p.siteName}`; }
  });
}
function linkCardHtml(link, extraClass = '') {
  return `<a class="link-card${extraClass}" href="${esc(link)}" target="_blank" rel="noopener noreferrer nofollow">
        <span class="link-card-site">🔗 ${esc(linkSiteName(link))}</span>
        <span class="link-card-info"></span>
        <span class="link-card-url">${esc(link)}</span>
        <span class="link-card-go">새 창으로 열기 ↗</span>
      </a>`;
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

// 첫 화면 (#/): 메인 그림 아래에는 게시판 메뉴만 (2026-12-13 사용자 요청 "메인 화면에 전체글보기 없애고 메뉴만"). 본문 칸은 CSS가 숨긴다
function renderHome() {
  view.innerHTML = '';
  document.title = 'J-Board';
  return 'all';
}

async function renderList(slug, params, isCurrent, { home = false } = {}) {
  // 채팅형 게시판이면 글 목록 대신 채팅방 목록
  if (isChatBoard(slug)) return renderChatList(isCurrent, slug);
  // 모아 보기 방식(R0010 뒤)의 채팅 게시판: 모든 게시판의 채팅·게시글-채팅 글의 채팅방을 모아 보여 준다
  if (isCollectionBoard(slug) && slug === CHAT_BOARD) return renderChatCollection(isCurrent);
  // 모아 보기 방식의 오락실 게시판: 모든 게시판의 오락실 글
  const arcadeAll = isCollectionBoard(slug) && slug === ARCADE_BOARD;
  // 휴지통 게시판(관리자에게만 보인다)은 복원·완전 삭제를 하는 목록
  if (slug === TRASH_BOARD && hasTrashBoard()) return renderTrash(params, isCurrent);
  // 게시판 종류 (R0012, 설계 docs/12.board-types/design.md): 폴더 = 하위 게시판 모음, 문서 = Docs 폴더의 파일, 종합 = 하위 전체의 글 (아래 목록과 같은 모양)
  const typed = BOARDS.find((b) => b.slug === slug);
  const boardType = typed?.type ?? DEFAULT_BOARD_TYPE;
  if (typed && boardType === 'folder') return renderFolder(typed, isCurrent);
  // 문서 게시판: 파일과 글을 문서 생성일·글 작성일 순으로 섞는다 (2026-12-13 사용자 요청, R0030). 글 줄은 일반 목록과 같은 모양
  if (typed && boardType === 'docs') {
    // api: 이미 걸린 삭제 요청의 "삭제 예정"·↩ 취소를 관리자에게만 (R0013, 작업 로그 45·49장. 🗑 삭제 요청 단추는 없음)
    const docsUser = await api.currentUser();
    if (!isCurrent()) return slug;
    const writeHref = docsUser && writableBoards({ isAdmin: currentIsAdmin }).some((b) => b.slug === slug) ? `#/write?board=${encodeURIComponent(slug)}` : null;
    // 기획서 "확인완료" (R0036, 2026-12-20 사용자 요청): 이 게시판 폴더 아래 Checked 폴더를 쓰는 문서 게시판이 있으면 파일마다 확인완료 단추
    const checkedBoard = typed.docsPath ? BOARDS.find((b) => (b.type ?? DEFAULT_BOARD_TYPE) === 'docs' && b.docsPath && b.docsPath.replace(/\/+$/, '') === `${typed.docsPath.replace(/\/+$/, '')}/Checked`) : null;
    const shown = await renderDocsBoard({
      view, board: typed, params, isCurrent, api, writeHref,
      checked: checkedBoard ? { to: `Docs/${checkedBoard.docsPath.replace(/\/+$/, '')}`, name: checkedBoard.name } : null,
      postRow: (p) => postRow(p, { showBoard: false }),
      afterRows: (root) => { watchThumbs(root); fillLinkThumbs(root); bindLinkPosts(root); },
    });
    // 문서 목록 아래 채팅(Claude Chat, 작업 로그 51장)은 없앴다 (2026-12-12 사용자 지시 "문서 게시판에 채팅 댓글 없애줘", 작업 로그 71장)
    if (isCurrent() && !params.get('file')) document.title = `${typed.name} - J-Board`;
    return shown;
  }
  // 캘린더 게시판 (R0032, 2026-12-17 사용자 요청): 달력으로 보인다. 검색·"글 목록"(?v=posts, 날짜 없는 글)은 아래 보통 목록으로
  if (typed && boardType === 'calendar' && api.calendarReady() && !params.get('q') && params.get('v') !== 'posts') {
    const calUser = await api.currentUser();
    if (!isCurrent()) return slug;
    const canWrite = Boolean(calUser) && writableBoards({ isAdmin: currentIsAdmin }).some((b) => b.slug === slug);
    return renderCalendar({ view, api, board: typed, params, isCurrent, canWrite, toast });
  }
  // 종합 게시판 아래에 캘린더 게시판이 있으면 종합 게시판도 달력으로 (2026-12-17 사용자 요청). 일반 하위 글은 "글 목록"(?v=posts)·검색에서
  if (typed && boardType === 'aggregate' && api.calendarReady() && !params.get('q') && params.get('v') !== 'posts') {
    const calendars = aggregateCalendars(slug);
    if (calendars.length) {
      const calUser = await api.currentUser();
      if (!isCurrent()) return slug;
      const others = BOARDS.filter((b) => b.type !== 'calendar' && aggregateBoards(slug).includes(b.slug)).map((b) => ({ slug: b.slug, name: b.name }));
      return renderCalendar({ view, api, board: typed, params, isCurrent, canWrite: Boolean(calUser), toast, calendars, others, writable: writableBoards({ isAdmin: currentIsAdmin }) });
    }
  }
  const aggregate = boardType === 'aggregate';
  const board = slug === 'all' || BOARDS.some((b) => b.slug === slug) ? slug : 'all';
  const q = params.get('q') ?? '';
  // 인스타형 목록 (R0028 list_style = feed, 기획 5장): 일반 게시판에서 검색하지 않을 때만. 그 밖은 리스트형
  if (typed && boardType === 'normal' && typed.listStyle === 'feed' && api.listStyleReady() && !q && !arcadeAll) return renderFeed(typed, params, isCurrent);
  // 종합 게시판 아래 문서 게시판이 있으면 그 파일도 날짜순으로 섞는다 (2026-12-12 사용자 요청, 작업 로그 73장)
  const docsBoards = aggregate ? aggregateDocsBoards(board) : [];
  let result;
  let docRows = null;
  if (docsBoards.length) {
    const wantPage = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
    const [docs, top] = await Promise.all([
      loadAggregateDocs(docsBoards, q),
      api.listPosts({ board, q, page: 1, pageSize: wantPage * PAGE_SIZE, boards: aggregateBoards(board) }),
    ]);
    if (!isCurrent()) return board;
    const merged = mergeAggregatePage({ posts: top.posts, postTotal: top.total, docs, page: wantPage, pageSize: PAGE_SIZE });
    result = { notices: [], posts: [], total: merged.total, page: merged.page, totalPages: merged.totalPages };
    docRows = merged.items;
  } else {
    result = await api.listPosts({ board, q, page: params.get('page'), pageSize: PAGE_SIZE, collection: arcadeAll ? 'arcade' : null, boards: aggregate ? aggregateBoards(board) : null });
  }
  if (!isCurrent()) return board;
  const title = board === 'all' ? (q ? '전체 게시판' : '전체글보기') : boardName(board);
  const showBoard = board === 'all' || arcadeAll || aggregate;
  // 글쓰기 단추: 검색 단추 바로 오른쪽 (2026-12-05 사용자 지시, 작업 로그 54장). 회원에게만 (비회원·방문자는 회원 로그인 안내, 작업 로그 33장), 공지사항은 관리자에게만
  const listUser = await api.currentUser();
  if (!isCurrent()) return board;
  const canWriteHere = (board === 'all' || writableBoards({ isAdmin: currentIsAdmin }).some((b) => b.slug === board)) && !aggregate;
  // 오락실 게시판: 게임 모음·같이 하기로 가는 단추와 안내 (예전 왼쪽 "오락실" 메뉴 대신)
  const arcadeHead = board === ARCADE_BOARD ? `
    <div class="arcade-head">
      <p class="arcade-help">${arcadeAll ? '<strong>모든 게시판의 오락실 글</strong>이 여기에 모여요 (다른 게시판에서 쓴 오락실 글은 그 게시판 이름이 앞에 붙어요). ' : ''}글 제목이 <strong>같이 하기 방 이름</strong>이에요. 글 안의 <strong>오락실로 이동</strong>을 누르면 그 방으로 들어가요. 같이 하기에서 방 이름을 적어 방을 만들면 여기에 글이 생겨요.</p>
      <div class="arcade-actions">
        <a class="btn" href="game/">${ARCADE_SVG}오락실 가기</a>
        <a class="btn" href="game/play/">같이 하기 방 만들기</a>
      </div>
    </div>` : '';

  const rows = [
    ...result.notices.map((p) => postRow(p, { showBoard, notice: true })),
    ...result.posts.map((p) => postRow(p, { showBoard })),
    ...(docRows ?? []).map((r) => (r.kind === 'doc' ? docRow(r.item, { showBoard }) : postRow(r.item, { showBoard }))),
  ].join('');

  view.innerHTML = `
    ${home && !q ? '<h2 class="home-list-title" id="home-list">새 글</h2>' : ''}
    <div class="board-head">
      <h1 class="board-title">${arcadeAll ? ARCADE_SVG : ''}${esc(title)}<span class="board-total">${result.total}개의 글</span></h1>
      ${q ? `<p class="search-note" id="search-note">‘${esc(q)}’ 검색 결과 <a href="${home ? '#/' : boardHref(board)}" aria-label="검색 지우기">✕</a></p>` : ''}
    </div>
    ${canWriteHere && listUser ? `<a class="write-fab list-write" id="write-fab" href="#/write${board !== 'all' ? `?board=${board}` : ''}" aria-label="글쓰기" title="글쓰기">+</a>` : ''}
    ${arcadeHead}
    ${aggregate ? `<p class="aggregate-help" id="aggregate-help">${api.calendarReady() && aggregateCalendars(board).length ? `<a class="btn btn-small" href="#/board/${encodeURIComponent(board)}">🗓️ 달력</a> ` : ''}🗂️ <strong>종합 게시판</strong>: 하위 게시판${aggregateBoards(board).length ? `(${aggregateBoards(board).map((x) => esc(boardName(x))).join(', ')})` : ''}의 글${docsBoards.length ? '과 문서' : ''}를 모아 보여 줘요. 글은 각 게시판에서 써요.</p>` : ''}
    <ul class="post-list" aria-label="${esc(title)} 글 목록">
      ${rows || `<li class="post-empty empty">${q ? `‘${esc(q)}’에 대한 검색 결과가 없어요.` : aggregate ? (aggregateBoards(board).length || docsBoards.length ? '하위 게시판에 아직 글이 없어요.' : '아직 하위 게시판이 없어요. 관리자 화면에서 이 게시판 아래로 게시판을 옮겨 주세요.') : '아직 글이 없어요. 첫 글을 남겨 보세요!'}</li>`}
    </ul>
    ${pagination(board, result.page, result.totalPages, q)}`;

  watchThumbs(view);
  fillLinkThumbs(view);
  bindLinkPosts(view.querySelector('.post-list'));
  // 검색은 머리 줄 돋보기에서 (2026-12-20 사용자 요청: 목록 위 검색칸·글쓰기 단추는 없애고 글쓰기는 오른쪽 아래 +)
  document.title = home ? 'J-Board' : `${title} - J-Board`;
  return board;
}

// ── 인스타형 목록 (R0028 list_style = feed, 기획 5장) ──
// 글마다 카드: 작성자 줄 → 사진·유튜브 넘기기 칸(글 보기와 같은 모듈) → 제목 + 본문 앞부분 + 더 보기 → 💬 수·조회
// 본문을 같이 받으므로 한 번에 FEED_PAGE_SIZE(10)개씩, 아래로 내리면 계속 불러온다(단추도 둠). 공지는 위에 리스트형 줄로
const FEED_LINK_MAX = 3; // 인스타형 카드 아래 링크 카드 수
function feedCard(post) {
  const card = document.createElement('article');
  card.className = 'feed-card';
  card.dataset.postId = String(post.id);
  const postHref = `#/post/${post.id}`;
  let pieces = { lead: '', items: [], more: false };
  let links = []; // 본문 속 바깥 주소 (유튜브 빼고 3개까지) → 카드 아래 링크 카드 (2026-12-13 사용자 요청)
  if (post.content_format === 'html' && typeof post.content === 'string' && !['arcade', 'chat'].includes(post.post_type)) {
    const tmp = document.createElement('div');
    renderRich(tmp, post.content);
    if (!post.linkUrl) links = inlineLinkTargets(tmp, 6).filter((t) => !t.youtube).slice(0, FEED_LINK_MAX).map((t) => t.url);
    pieces = feedPieces(tmp);
  } else if (post.content_format === 'text' && typeof post.content === 'string' && !['arcade', 'chat'].includes(post.post_type)) {
    const yt = postYoutubeOnly(post.content, 'text');
    const text = post.content.replace(/\s+/g, ' ').trim();
    pieces = yt ? { lead: '', items: [{ kind: 'youtube', node: youtubeBlock(yt), width: 16, height: 9 }], more: false }
      : { lead: text.length > 240 ? `${text.slice(0, 240).trimEnd()}…` : text, items: [], more: text.length > 240 };
  }
  const titleHtml = post.linkUrl ? postTitleLink(post) : `<a class="feed-title-link" href="${postHref}">${esc(post.title)}</a>`;
  // 순서 (2026-12-13 사용자 요청): 제목 → 작성자 줄 → 첫 사진 앞 글 → 넘기기 칸(사진 + 바로 아래 글이 한 장) → 💬·조회
  card.innerHTML = `
    <h2 class="feed-title">${titleHtml}${postTypeMark(post)}${post.isNew ? '<span class="badge-new" title="새 글">N</span>' : ''}</h2>
    <header class="feed-head">
      <span class="avatar" aria-hidden="true">${esc(String(post.author ?? '').slice(0, 1))}</span>
      <span class="feed-author">${authorHtml(post.author, post.is_guest)}</span>
      <span class="feed-date">${formatListDate(post.created_at)}</span>
      ${post.hidden ? '<span class="hidden-mark" title="비공개 글" aria-label="비공개 글">🔒</span>' : ''}
    </header>
    ${pieces.lead && !post.linkUrl ? `<p class="feed-text">${esc(pieces.lead)}</p>` : ''}
    <div class="feed-media"></div>
    ${links.length ? `<div class="feed-links">${links.map((u) => linkCardHtml(u, ' feed-link-card')).join('')}</div>` : ''}
    <div class="feed-body">
      <div class="feed-meta">
        <a href="${postHref}" class="feed-comments">${post.post_type === 'board_none' ? '글 보기' : `💬 ${post.hasChat || ['board_chat', 'arcade', 'chat'].includes(post.post_type) ? '채팅' : `댓글 ${post.commentCount}`}`}</a>
        <span>조회 ${post.views}</span>
        ${pieces.more ? `<a class="feed-more-link" href="${postHref}">더 보기</a>` : ''}
      </div>
    </div>`;
  const mediaSlot = card.querySelector('.feed-media');
  if (pieces.items.length) {
    // 목록의 사진은 누르면 글로 간다 (글 보기에서는 사진만 새 창)
    for (const item of pieces.items) {
      if (item.kind === 'image' && item.node.tagName === 'A') { item.node.href = postHref; item.node.removeAttribute('target'); item.node.removeAttribute('rel'); }
    }
    mediaSlot.appendChild(buildCarousel(pieces.items).el);
  } else if (post.linkUrl) {
    // 주소만 있는 글: 링크 카드 + 미리 보기 (2026-12-13, 기획 1-6)
    mediaSlot.innerHTML = linkCardHtml(post.linkUrl, ' feed-link-card');
    fillLinkCard(mediaSlot.querySelector('.link-card'));
  } else mediaSlot.remove();
  for (const c of card.querySelectorAll('.feed-links .link-card')) fillLinkCard(c);
  return card;
}

async function renderFeed(board, params, isCurrent) {
  const slug = board.slug;
  const listUser = await api.currentUser();
  if (!isCurrent()) return slug;
  const canWriteHere = writableBoards({ isAdmin: currentIsAdmin }).some((b) => b.slug === slug);
  let page = 1;
  let first = await api.listPosts({ board: slug, page: 1, pageSize: FEED_PAGE_SIZE, withContent: true });
  if (!isCurrent()) return slug;
  view.innerHTML = `
    <div class="board-head">
      <h1 class="board-title">${esc(board.name)}<span class="board-total">${first.total}개의 글</span></h1>
    </div>
    ${canWriteHere && listUser ? `<a class="write-fab list-write" id="write-fab" href="#/write?board=${encodeURIComponent(slug)}" aria-label="글쓰기" title="글쓰기">+</a>` : ''}
    ${first.notices.length ? `<ul class="post-list feed-notices" aria-label="공지">${first.notices.map((p) => postRow(p, { showBoard: false, notice: true })).join('')}</ul>` : ''}
    <div class="feed" id="feed" aria-label="${esc(board.name)} 글"></div>
    <div class="feed-foot"><button class="btn" type="button" id="feed-more" hidden>더 보기</button></div>`;
  const feed = view.querySelector('#feed');
  const moreBtn = view.querySelector('#feed-more');
  bindLinkPosts(view);
  watchThumbs(view);
  fillLinkThumbs(view);
  const add = (result) => {
    if (!result.posts.length && page === 1) feed.innerHTML = '<p class="post-empty empty">아직 글이 없어요. 첫 글을 남겨 보세요!</p>';
    for (const p of result.posts) feed.appendChild(feedCard(p));
    moreBtn.hidden = result.page >= result.totalPages;
  };
  add(first);
  first = null;
  let loading = false;
  const loadMore = async () => {
    if (loading || moreBtn.hidden || !isCurrent()) return;
    loading = true;
    try {
      const result = await withBusy(moreBtn, () => api.listPosts({ board: slug, page: page + 1, pageSize: FEED_PAGE_SIZE, withContent: true }));
      if (!isCurrent()) return;
      page = result.page;
      add(result);
    } catch (err) { toast(err.message); } finally { loading = false; }
  };
  moreBtn.addEventListener('click', loadMore);
  // 아래로 내리면 계속 불러오기 (단추가 화면에 들어오면)
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => { if (entries.some((x) => x.isIntersecting)) loadMore(); }, { rootMargin: '400px 0px' });
    io.observe(moreBtn);
    const prev = editorCleanup;
    editorCleanup = () => { io.disconnect(); prev?.(); };
  }
  document.title = `${board.name} - J-Board`;
  return slug;
}

// 종합 게시판에 섞을 문서들: 문서 게시판마다 목록(5분 저장)과 수정일(sha로 저장, 모자란 것만 물음). 실패한 게시판은 빼고 보인다
async function loadAggregateDocs(boards, q = '') {
  const word = q.trim().toLowerCase();
  const lists = await Promise.all(boards.map(async (b) => {
    try {
      const path = cleanDocsPath(b.docsPath ?? '');
      const list = await listDocs(path);
      // 문서 날짜 = 생성일(처음 올린 커밋), 글은 작성일 (2026-12-13 사용자 요청 "문서 생성일자, 글작성일자 기준으로 정렬")
      let dates = cachedDocDates(path, list.files, { created: true }).dates;
      if (cachedDocDates(path, list.files, { created: true }).need.length) dates = { ...dates, ...(await fetchDocDates(path, list.files, { created: true })).dates };
      return list.files
        .filter((f) => !word || f.name.toLowerCase().includes(word) || docTitle(f.name).toLowerCase().includes(word))
        .map((f) => ({ board: b, path, file: f, date: dates[f.name] ?? null }));
    } catch { return []; }
  }));
  return lists.flat();
}
// 종합 목록의 문서 한 줄 (글 줄과 같은 모양, 앞에 문서 게시판 이름)
function docRow({ board, path, file, date }, { showBoard = true } = {}) {
  const kind = DOC_KINDS[file.kind] ?? DOC_KINDS.other ?? { icon: '📄', label: '문서' };
  return `
    <li class="post-card doc-card agg-doc" data-board="${esc(board.slug)}" data-file="${esc(file.name)}">
      <div class="post-card-body">
        <div class="post-card-title">
          ${showBoard ? `<span class="board-label">${esc(board.name)}</span>` : ''}
          <span class="doc-kind" title="${esc(kind.label)}" aria-hidden="true">${kind.icon}</span>
          ${docLink(board, path, file)}
          ${docExt(file.name) ? `<span class="doc-ext">${esc(docExt(file.name))}</span>` : ''}
        </div>
        <div class="post-card-meta">
          <span class="meta-author">${esc(kind.label)}</span>
          ${date ? `<span class="meta-date">${formatListDate(date)}</span>` : ''}
        </div>
      </div>
      ${docReadLink(board.slug, file.name)}
    </li>`;
}
// 문서 목록의 "읽기" (문서 게시판·종합): 누른 그 순간에 음성을 열어 두고, 돌아올 위치를 기억한다
document.addEventListener('click', (e) => {
  const button = e.target.closest?.('button.doc-read');
  if (!button) return;
  unlockSpeech();
  rememberDocScroll();
  location.hash = button.dataset.read;
});

// ── 폴더 게시판 (게시판 종류 "폴더", R0012): 글 대신 하위 게시판 카드 목록 ───
// 하위 게시판은 이 사람이 볼 수 있는 것만 (BOARDS = 서버가 준 게시판). 글쓰기 단추 없음
function renderFolder(board, isCurrent) {
  const counts = lastStats?.boards ?? {};
  const kids = BOARDS.filter((b) => b.parent === board.slug);
  const card = (b) => {
    const t = boardTypeInfo(b.type);
    const sub = BOARDS.filter((x) => x.parent === b.slug).length;
    const n = (b.type ?? DEFAULT_BOARD_TYPE) === 'normal' ? `글 ${Number(counts[b.slug]) || 0}` : (b.type === 'aggregate' ? `글 ${aggregateBoards(b.slug).reduce((m, x) => m + (Number(counts[x]) || 0), 0)}` : t.label);
    return `
      <li class="post-card folder-card" data-board="${esc(b.slug)}">
        <div class="post-card-body">
          <div class="post-card-title"><span class="board-icon" aria-hidden="true">${b.slug === TRASH_BOARD ? '🗑' : t.icon}</span><a class="post-title-link" href="${boardHref(b.slug)}">${esc(b.name)}</a>${b.isPrivate ? '<span class="lock" title="비공개 게시판">🔒</span>' : ''}</div>
          <div class="post-card-meta"><span>${esc(t.label)}</span><span>${esc(n)}</span>${sub ? `<span>하위 ${sub}개</span>` : ''}</div>
        </div>
      </li>`;
  };
  view.innerHTML = `
    <div class="board-head">
      <h1 class="board-title"><span class="board-icon" aria-hidden="true">📁</span>${esc(board.name)}<span class="board-total">하위 게시판 ${kids.length}개</span></h1>
    </div>
    <p class="folder-help">📁 <strong>폴더</strong>: 하위 게시판을 모아 두는 곳이라 글은 쓸 수 없어요.</p>
    <ul class="post-list folder-list" aria-label="${esc(board.name)} 하위 게시판">
      ${kids.map(card).join('') || '<li class="post-empty empty">아직 하위 게시판이 없어요.</li>'}
    </ul>`;
  document.title = `${board.name} - J-Board`;
  return board.slug;
}

// ── 채팅 모아 보기 (모아 보기 방식, DB 변경 R0010 뒤) ───
// 볼 수 있는 모든 게시판의 채팅·게시글-채팅 글의 채팅방 (서버 함수 chat_collection이 권한·휴지통·방 상태를 거른다)
// 방을 누르면 그 글로 간다. "방 만들기"는 채팅 게시판에 채팅 글을 만든다 (다른 게시판에서 만든 채팅 글도 여기에 모인다)
async function renderChatCollection(isCurrent) {
  const user = await api.currentUser();
  const guest = user ? '' : guestName();
  let rooms = await api.chatCollection(chatGuest());
  if (!isCurrent()) return CHAT_BOARD;
  const title = boardName(CHAT_BOARD);
  // 방 만들기는 회원만 (비회원은 있는 방에 들어가 대화만, 작업 로그 33장)
  const createForm = user
    ? `<form class="room-create" id="room-form" autocomplete="off">
        <input class="input" name="name" maxlength="${LIMITS.roomName}" placeholder="새 채팅방 이름" aria-label="새 채팅방 이름" required>
        <button class="btn btn-primary" type="submit">방 만들기</button>
      </form>
      <p class="error" id="room-error"></p>`
    : memberOnlyNote(guest ? '채팅방 만들기·글쓰기는 회원만 할 수 있어요. 비회원은 방에 들어가 대화할 수 있어요. 회원으로 로그인' : '채팅방 만들기는 회원만 할 수 있어요. 방에 들어가 대화하려면 로그인하거나 비회원으로 들어와 주세요', 'room-member-only');

  view.innerHTML = `
    <div class="board-head">
      <h1 class="board-title">${CHAT_ICON}${esc(title)}<span class="board-total" id="room-total"></span></h1>
      ${liveStatusHtml}
    </div>
    <p class="room-help" id="collection-help"><strong>모든 게시판의 채팅·게시글-채팅 글</strong>이 여기에 모여요. 방 이름만 쓰면 이 채팅 게시판에 채팅방(채팅 글)이 생기고, 다른 게시판에서 만든 채팅 글은 그 게시판 이름이 함께 보여요. 입장 방은 누구나 들어갈 수 있고, 마감·종료된 방은 참가한 사람과 관리자에게만 보여요.</p>
    ${createForm}
    <ul class="room-list" id="room-list"></ul>
    <div class="list-foot">
      ${user ? `<a class="btn" href="#/write?board=${CHAT_BOARD}">글쓰기 (게시글-채팅)</a>` : ''}
    </div>`;

  function draw() {
    view.querySelector('#room-total').textContent = `${rooms.length}개의 방`;
    view.querySelector('#room-list').innerHTML = rooms.map((r) => {
      const state = roomState(r);
      const canEnter = state === 'open' || r.joined || user?.isAdmin;
      const last = r.last_message_at ? `마지막 대화 ${formatListDate(r.last_message_at)}` : '아직 대화 없음';
      const note = canEnter ? (state !== 'open' && !r.joined ? ' · 관리자로 볼 수 있어요' : '') : ' · 기존 참가자만 들어갈 수 있어요';
      const where = r.board_slug && r.board_slug !== CHAT_BOARD ? `<span class="board-label">${esc(boardName(r.board_slug))}</span>` : '';
      const kind = r.post_type === 'board_chat' ? '<span class="room-kind" title="본문이 있는 글의 채팅">글 + 채팅</span>' : '';
      const inner = `
        <div class="room-name">${where}${esc(r.name)} ${roomBadge(r, true)}${kind}${r.joined ? '<span class="tag-me">참여 중</span>' : ''}</div>
        <div class="room-meta">참가자 ${r.participant_count}명 · ${last}${note}</div>`;
      return canEnter && r.post_id
        ? `<li><a class="room-item" href="#/post/${Number(r.post_id)}" data-room="${Number(r.id)}">${inner}</a></li>`
        : `<li><div class="room-item disabled" aria-disabled="true">${inner}</div></li>`;
    }).join('') || '<li class="empty">아직 채팅방이 없어요. 첫 방을 만들어 보세요!</li>';
  }
  draw();

  let reloadTimer = null;
  const reload = async () => {
    rooms = await api.chatCollection(chatGuest());
    if (isCurrent()) draw();
  };
  chatCleanup = watchRooms({
    api,
    root: view,
    onChange: () => { clearTimeout(reloadTimer); reloadTimer = setTimeout(() => reload().catch(() => {}), 300); },
    poll: reload,
    every: () => (user ? 60000 : 15000),
  });

  const form = view.querySelector('#room-form');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = view.querySelector('#room-error');
    try {
      const id = await withBusy(form.querySelector('button[type=submit]'),
        () => api.createChatPost({ board: CHAT_BOARD, title: form.elements.name.value }, chatGuest()));
      toast('채팅방을 만들었어요.');
      location.hash = `#/room/${id}`; // 방 주소 → 그 채팅 글로 간다
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });
  document.title = `${title} - J-Board`;
  return CHAT_BOARD;
}

// ── 휴지통 (관리자) ─────────────────────────────────────
// 삭제한 글이 모이는 게시판. 관리자만 보고(서버가 막는다), 원래 게시판으로 복원하거나 완전히 지운다 (DB 변경 R0007)
const trashByText = (t) => `${esc(t.byName ?? '알 수 없음')}${t.bySelf ? ' (작성자 본인)' : t.by ? ' (관리자)' : ''}`;

// 원래 게시판이 없어진 글을 복원할 때 옮길 게시판을 고르게 한다 → 게시판 주소 또는 null(취소)
function askRestoreBoard(post) {
  // 모아 보기 방식에서 채팅·오락실 게시판은 그 형식의 글만 (다른 형식의 글은 거기서 보이지 않는다)
  const fits = (b) => !isCollectionBoard(b.slug)
    || (b.slug === CHAT_BOARD ? ['chat', 'board_chat'].includes(post.post_type) : post.post_type === 'arcade');
  const boards = postBoards().filter(fits);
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
          ${guestMark(p.is_guest)}<a class="post-title-link" href="#/post/${p.id}">${esc(p.title)}</a>${p.hidden ? '<span class="hidden-mark" title="비공개 글" aria-label="비공개 글">🔒</span>' : ''}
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
// 오락실 형식 글(글 형식 2단계 뒤 어느 게시판에나)도 같다
// 오락실 글을 서버가 만들 때 넣는 본문은 보이지 않는다 (2026-12-05 사용자 지시, 작업 로그 55장)
// - DB 요청 R0017 뒤: 고정 낱말 "오락실"(본문 칸은 비울 수 없음) / R0017 전: "같이 하기 방이 열렸어요. 아래 …"
// - TGame R0016 뒤에는 본문이 html("<p>안내 글</p>" + 🏆 게임 결과 목록)이 될 수 있다 → 맨 앞 안내 문단만 빼고 나머지는 그대로 그린다
const ARCADE_AUTO_TEXT = /^(오락실|같이 하기 방이 열렸어요\. 아래 "오락실로 이동"을 누르면 이 방\(.*\)으로 들어가요\.)$/s;
const ARCADE_AUTO_P = /^\s*<p>(오락실|같이 하기 방이 열렸어요\. 아래 [^<]*?으로 들어가요\.)<\/p>/;
// 보여 줄 본문 (없으면 null)
function arcadeShownContent(post) {
  const content = String(post.content ?? '');
  if (post.board !== ARCADE_BOARD && post.post_type !== 'arcade') return content;
  if (post.content_format === 'html') {
    const rest = content.replace(ARCADE_AUTO_P, '');
    return rest.trim() ? rest : null;
  }
  return ARCADE_AUTO_TEXT.test(content.trim()) ? null : content;
}

function arcadeBox(post) {
  if (post.board !== ARCADE_BOARD && post.post_type !== 'arcade') return '';
  const href = arcadeRoomHref(post.title);
  if (!href) return '<div class="arcade-go"><p class="arcade-note">제목에 방 이름으로 쓸 글자(한글·영문·숫자)가 없어 오락실로 이동할 수 없어요.</p></div>';
  // 방 이름은 왼쪽, 단추는 오른쪽 (글 본문·게임 결과 위, 2026-12-06 사용자 지시, 작업 로그 63장)
  return `<div class="arcade-go">
        <span class="arcade-room-name">${esc(arcadeRoomName(post.title))}</span>
        <a class="btn btn-primary btn-arcade" href="${esc(href)}">${ARCADE_SVG}오락실로 이동</a>
      </div>`;
  // "같이 하기 방 <방 이름>"·"아래 채팅은 게임 화면 아래 채팅과 같은 대화예요" 문구는 없앴다 (2026-12-05 사용자 지시, 작업 로그 55장)
}

// 글 공개 켬/끔 (관리자, R0025 뒤. 2026-12-13 사용자 지시 "숨기기 버튼 디자인은 공개 온오프 버튼으로", 작업 로그 80장)
// 끄면 바로 비공개(숨김) → 관리자·작성자·지정한 회원만 본다 (서버 can_see_post가 지킨다). 켜면 다시 게시판 권한대로
// 볼 회원 목록은 끌 때·켤 때 그대로 두고, "👥 볼 회원" 창에서 고친다
let openViewersFor = null; // 공개를 끈 직후 다시 그린 화면에서 볼 회원 창을 바로 연다
async function togglePostPublic(view, post, btn) {
  const makePublic = Boolean(post.hidden);
  try {
    await withBusy(btn, async () => {
      const viewers = await api.adminPostViewers(post.id);
      await api.adminSetPostHidden(post.id, !makePublic, viewers);
    });
    toast(makePublic ? '공개로 바꿨어요. 다시 게시판 권한대로 보여요.' : '비공개로 바꿨어요. 관리자·작성자·볼 회원만 봐요.');
    if (!makePublic) openViewersFor = post.id;
    render();
  } catch (err) {
    toast(err.message);
  }
}

// 볼 회원 창 (비공개 글): 회원 체크 → 저장 (게시판 허용 회원 고르기와 같은 모양)
async function openViewersPanel(view, post, btn, isCurrent) {
  const panel = view.querySelector('#post-hide-panel');
  if (!panel.hidden) { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
  btn.setAttribute('aria-expanded', 'true');
  panel.hidden = false;
  panel.innerHTML = '<p class="loading">회원 목록을 불러오는 중…</p>';
  let viewers;
  let members;
  try {
    [viewers, members] = await Promise.all([api.adminPostViewers(post.id), api.adminListMembers()]);
  } catch (err) {
    panel.innerHTML = `<p class="error">${esc(err.message)}</p>`;
    return;
  }
  if (!isCurrent() || !panel.isConnected) return;
  const chosen = new Set(viewers);
  // 관리자는 늘 보므로 목록에서 뺀다. 체크한 회원을 위로
  const list = members.filter((m) => !m.is_admin)
    .sort((x, y) => (chosen.has(y.id) - chosen.has(x.id)) || String(x.name ?? '').localeCompare(String(y.name ?? ''), 'ko'));
  panel.innerHTML = `
    <form class="form-grid post-hide-form" id="post-hide-form">
      <p class="hint">비공개 글은 관리자·작성자와 아래에서 체크한 회원만 봐요.</p>
      <fieldset class="field board-members">
        <legend>볼 수 있는 회원 <span class="hint" id="ph-count"></span></legend>
        ${list.length > 8 ? '<input class="input board-members-filter" id="ph-filter" type="search" placeholder="닉네임·이메일로 찾기" aria-label="회원 찾기">' : ''}
        <ul class="board-members-list" id="ph-list">
          ${list.map((m) => `<li data-member-text="${esc(`${m.name ?? ''} ${m.email ?? ''}`.toLowerCase())}"><label><input type="checkbox" name="viewer" value="${esc(m.id)}"${chosen.has(m.id) ? ' checked' : ''}> ${esc(m.name ?? '')} <small>${esc(m.email ?? '')}</small></label></li>`).join('') || '<li class="empty">회원이 없어요.</li>'}
        </ul>
      </fieldset>
      <p class="error" id="ph-error"></p>
      <div class="form-actions">
        <button class="btn" type="button" id="ph-cancel">닫기</button>
        <button class="btn btn-primary" type="submit">저장</button>
      </div>
    </form>`;
  const form = panel.querySelector('#post-hide-form');
  const count = () => { panel.querySelector('#ph-count').textContent = `${form.querySelectorAll('input[name=viewer]:checked').length}명`; };
  count();
  form.addEventListener('change', count);
  panel.querySelector('#ph-filter')?.addEventListener('input', (ev) => {
    const q = ev.target.value.trim().toLowerCase();
    for (const li of panel.querySelectorAll('#ph-list li[data-member-text]')) li.hidden = Boolean(q) && !li.dataset.memberText.includes(q);
  });
  panel.querySelector('#ph-cancel').addEventListener('click', () => { panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ids = [...form.querySelectorAll('input[name=viewer]:checked')].map((i) => i.value);
    try {
      await withBusy(form.querySelector('button[type=submit]'), () => api.adminSetPostHidden(post.id, true, ids));
      toast(`볼 회원을 저장했어요. (${ids.length}명)`);
      render();
    } catch (err) {
      panel.querySelector('#ph-error').textContent = err.message;
    }
  });
}

async function renderPost(id, isCurrent) {
  // 같은 글을 새로고침할 때마다 조회수가 오르지 않도록 브라우저 탭마다 한 번만 센다
  const seenKey = `ttt-seen-${id}`;
  let countView = true;
  try {
    countView = !sessionStorage.getItem(seenKey);
  } catch { /* 무시 */ }

  const [post, user, ev] = await Promise.all([api.getPost(id, { countView }), api.currentUser(), api.getEvent(id).catch(() => null)]);
  const trip = post.board === 'jphoto' ? await api.getPhotoTrip(id).catch(() => null) : null; // J-Photo 블로그 글 (R0035)
  try { sessionStorage.setItem(seenKey, '1'); } catch { /* 무시 */ }
  // 캘린더 일정 (R0032): 반복 일정은 어느 회차에서 들어왔는지(?on=날짜)를 카드에 보인다
  const onParam = parseRoute().params.get('on');
  const on = ev && parseDate(onParam) && isOccurrence(ev.rule, ev.startDate, onParam, ev.exdates) ? onParam : null;
  if (!isCurrent()) return post.board;
  if (isArcadePost(post) ? arcadeClosed : boardsClosed) {
    view.innerHTML = closedHtml(isArcadePost(post) ? ARCADE_CLOSED_TEXT : BOARDS_CLOSED_TEXT);
    return 'all';
  }
  // 로그인하지 않은 사람은 오락실 글만 본다 (2026-12-17)
  if (!user && !window.__tttAllowAnon && !isArcadePost(post)) {
    location.replace(memberLoginHref(location.hash || '#/'));
    return post.board;
  }
  // 채팅 글(제목 = 방 이름, 본문 없음): 글 화면 전체가 채팅방이다
  if (post.post_type === 'chat') return renderChatPost(post, user, isCurrent);
  const guest = user ? '' : guestName();

  const commentDeleteButton = (c) => {
    if (post.inTrash) return '<span></span>'; // 휴지통 글은 그대로 보관한다 (복원하면 댓글도 그대로 돌아간다)
    if (c.canDelete) return `<button class="btn btn-small btn-ghost" type="button" data-delete-comment="${c.id}">삭제</button>`;
    if (c.guestDeletable) return `<button class="btn btn-small btn-ghost" type="button" data-guest-delete-comment="${c.id}">삭제</button>`;
    return '<span></span>';
  };

  // readOnly: 채팅이 붙은 글에 남은 예전 댓글(오락실 글이 R0011 전에 받은 댓글)은 지우기 단추 없이 읽기만
  const commentItem = (c, readOnly = false) => `
    <li class="comment">
      <div class="avatar" aria-hidden="true">${esc(c.author.slice(0, 1))}</div>
      <div>
        <div class="comment-author">${authorHtml(c.author, c.is_guest)}${!c.is_guest && c.user_id === post.user_id ? ' <span class="tag-notice">작성자</span>' : ''}</div>
        ${c.content_format === 'html' ? `<div class="comment-text" data-comment-html="${c.id}"></div>` : `<p class="comment-text">${esc(c.content)}</p>`}
        <div class="comment-date">${formatFullDate(c.created_at)}</div>
      </div>
      ${readOnly ? '<span></span>' : commentDeleteButton(c)}
    </li>`;
  const comments = post.comments.map((c) => commentItem(c)).join('');
  // 채팅이 붙은 글의 예전 댓글: 채팅 위에 접어서 읽기만 (지우지 않는다. 설계 docs/09.post-type/design.md 4장)
  const oldComments = post.hasChat && post.comments.length ? `
    <details class="comments old-comments" id="old-comments">
      <summary>예전 댓글 <em>${post.comments.length}</em>개 <span class="old-comments-note">— 이 글은 이제 댓글 대신 채팅으로 이야기해요 (읽기만)</span></summary>
      <ul class="comment-list">${post.comments.map((c) => commentItem(c, true)).join('')}</ul>
    </details>` : '';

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
    // 관리자: 글 숨기기 (R0025 뒤, 2026-12-12 사용자 지시 "관리자랑 지정된 사용자만 볼 수 있도록", 작업 로그 79장)
    // 공개 켬/끔 단추 (켬 = 공개, 끔 = 비공개 숨김). 비공개면 옆에 볼 회원 단추
    const hideBtn = user?.isAdmin && api.htmlPostsReady() ? `<button class="pub-switch" type="button" id="btn-hide-post" role="switch" aria-checked="${post.hidden ? 'false' : 'true'}" title="${post.hidden ? '비공개 글이에요. 누르면 공개' : '공개 글이에요. 누르면 비공개(관리자·작성자·볼 회원만)'}"><span class="pub-track" aria-hidden="true"><span class="pub-knob"></span></span><span class="pub-label">공개</span></button>${post.hidden ? '<button class="btn" type="button" id="btn-post-viewers" aria-expanded="false">👥 볼 회원</button>' : ''}` : '';
    actions = `<div>
          ${hideBtn}
          <a class="btn" href="#/edit/${post.id}${on ? `?on=${on}` : ''}">수정</a>
          <button class="btn btn-danger" type="button" id="btn-delete-post">삭제</button>
        </div>`;
  } else if (post.guestEditable) {
    actions = `<div>
          <button class="btn" type="button" id="btn-guest-edit">수정</button>
          <button class="btn btn-danger" type="button" id="btn-guest-delete">삭제</button>
        </div>`;
  }

  const shownContent = arcadeShownContent(post); // 오락실 글의 자동 본문은 빼고 (작업 로그 55장)
  view.innerHTML = `
    <article>
      <a class="post-board" href="${boardHref(post.board)}">${post.inTrash ? TRASH_ICON : ''}${esc(boardName(post.board))} ›</a>
      ${post.inTrash ? `<p class="trash-note" id="trash-note"><strong>휴지통에 있는 글이에요.</strong> 관리자에게만 보여요. 원래 게시판: ${esc(post.trash.fromName ?? '모름')}${post.trash.from && !post.trash.fromExists ? ' (없어짐)' : ''} · 삭제: ${post.trash.at ? formatFullDate(post.trash.at) : '-'} · ${trashByText(post.trash)}</p>` : ''}
      <h1 class="post-title">${esc(post.title)}</h1>
      <div class="post-info">
        <span class="post-author"><span class="avatar" aria-hidden="true">${esc(post.author.slice(0, 1))}</span>${authorHtml(post.author, post.is_guest)}${post.isMine ? '<span class="tag-me">내 글</span>' : ''}</span>
        <span>${formatFullDate(post.created_at)}${post.updated_at ? ' (수정됨)' : ''}</span>
        <span>조회 ${post.views}</span>
        ${post.hasChat ? `<span class="post-type-info">💬 ${esc(postTypeInfo(post.post_type).label)}</span>` : post.post_type === 'board_none' ? '' : `<span>댓글 ${post.comments.length}</span>`}
      </div>
      ${ev && !post.inTrash ? eventCardHtml(ev, { on }) : ''}
      ${arcadeBox(post)}
      ${trip ? photoTripHtml(trip, { mapOn: !!NAVER_MAP_CLIENT_ID }) : ''}
      ${shownContent === null ? '' : post.isPage ? '<div class="post-body post-page" id="post-body"><p class="loading">HTML 글을 불러오는 중…</p></div>' : `<div class="post-body" id="post-body">${post.content_format === 'html' ? '' : esc(shownContent)}</div>`}
      ${ev?.location && !post.inTrash ? placeMapHtml(ev.location, esc) : ''}
      <div class="post-actions">
        <div>
          <a class="btn" href="${boardHref(post.board)}">목록</a>
        </div>
        ${actions}
      </div>
      <div class="post-hide-panel" id="post-hide-panel" hidden></div>
    </article>

    ${oldComments}
    ${post.hasChat ? `
    <section class="comments post-chat${post.post_type === 'arcade' ? ' arcade-chat' : ''}" id="post-chat" aria-label="이 글의 채팅"${post.chatId ? ` data-chat-id="${post.chatId}"` : ''}>
      <p class="loading" id="post-chat-loading">채팅을 불러오는 중…</p>
    </section>` : post.post_type === 'board_none' ? '' : `
    <section class="comments" aria-labelledby="comments-title">
      <h2 class="comments-title" id="comments-title">댓글 <em>${post.comments.length}</em></h2>
      <ul class="comment-list">${comments}</ul>
      ${commentForm}
    </section>`}`;

  // 게시판-채팅 글: 댓글 자리에 이 글의 채팅을 붙인다 (채팅방 화면과 같은 코드. 방 번호 = 글의 채팅 고유번호)
  // 글 보기는 먼저 그리고 채팅은 뒤이어 불러온다. 볼 수 없는 채팅(마감·종료된 채팅의 바깥 사람 등)이면 그 자리에 안내만 보여 준다
  const chatMount = view.querySelector('#post-chat');
  if (chatMount) {
    // 댓글 대신 붙는 채팅이라 제목 줄 없이 안내만 (2026-12-04 사용자 지시, 작업 로그 33장)
    const chatNote = (text) => { if (chatMount.isConnected) chatMount.innerHTML = `<p class="post-chat-note" id="post-chat-note">${esc(text)}</p>`; };
    if (post.inTrash) chatNote('휴지통에 있는 글의 채팅은 복원한 뒤에 볼 수 있어요. (대화는 글과 함께 보관돼요)');
    else {
      // 채팅 모듈(js/chat-mount.js): 채팅 키 = 이 글의 채팅 고유번호. 게임 화면(TGame)도 같은 모듈을 쓴다
      const chat = mountChat(chatMount, {
        chatKey: post.chatId ? `chat:${post.chatId}` : `post:${post.id}`,
        api,
        guest: chatGuest,
        toast,
        loginHref,
        isCurrent,
        css: false, // index.html이 이미 불러옴
        // 오락실 글의 채팅 = 게임 화면(같이 하기 방) 아래 채팅과 같은 대화 (같은 채팅 고유번호)
        // 댓글을 대신하는 채팅이라 머리 줄(제목·상태·참가자 수)이 없고 늘 열린 채로 쓴다 (header: false = 모듈 기본값, 작업 로그 33장). 제목은 화면 읽기 이름에만
        title: post.post_type === 'arcade' ? '같이 하기 채팅' : '채팅',
        headingTag: 'h2',
        compact: true,
        header: false,
        texts: {
          missing: '채팅 준비 중이에요. 이 글의 채팅방을 찾지 못했어요. 잠시 뒤 새로고침해 주세요.',
          gone: '이 글의 채팅은 마감되었거나 종료됐어요. 이미 참가한 사람만 볼 수 있어요.',
          goneLive: '이 글의 채팅이 마감되었거나 종료됐어요. 이미 참가한 사람만 볼 수 있어요.',
        },
        renderNote: (box, text, state) => {
          if (state === 'loading') { box.innerHTML = `<p class="loading" id="post-chat-loading">${esc(text)}</p>`; return; }
          chatNote(text);
        },
      });
      chatCleanup = chat;
    }
  }

  // 편집기로 쓴 글(html)은 정화한 뒤에 그린다. 옛 글(text)은 위에서 이스케이프해 넣은 그대로다
  if (trip) {
    api.photoUrls(trip.items.map((it) => it.path)).then((urls) => {
      if (!isCurrent()) return;
      view.querySelectorAll('[data-photo-path]').forEach((box) => {
        const url = urls.get(box.dataset.photoPath);
        if (!url) return;
        const img = document.createElement('img');
        img.src = url; img.alt = ''; img.loading = 'lazy';
        box.prepend(img);
      });
    });
    mountRouteMap(view.querySelector('#trip-map'), trip.items, NAVER_MAP_CLIENT_ID);
  }
  if (ev?.location && !post.inTrash) mountPlaceMap(view.querySelector('#place-map'), ev.location, NAVER_MAP_CLIENT_ID);
  if (post.content_format === 'html' && shownContent !== null) renderRich(view.querySelector('#post-body'), shownContent);
  // J-Board 버전 2 (기획 1·2장): 주소만 있는 글은 큰 링크 카드, 유튜브 주소만 있는 글은 바로 재생 칸,
  const postBody = view.querySelector('#post-body');
  if (postBody && shownContent !== null && shownContent === post.content && POST_SUB_TYPES.includes(post.post_type) && !post.isPage) {
    const yt = postYoutubeOnly(post.content, post.content_format);
    const link = yt ? null : postLinkUrl(post.content, post.content_format);
    if (yt) postBody.replaceChildren(youtubeBlock(yt));
    else if (link) {
      postBody.classList.add('link-only');
      postBody.innerHTML = linkCardHtml(link);
      fillLinkCard(postBody.querySelector('.link-card'));
    } else {
      // 글 중간에 섞인 주소도 그 문단 바로 아래에 링크 카드(유튜브면 재생 칸) (2026-12-13 사용자 요청, js/inline-links.js)
      addInlineLinkCards(postBody, {
        makeCard: (url) => {
          const tpl = document.createElement('template');
          tpl.innerHTML = linkCardHtml(url).trim();
          const card = tpl.content.firstElementChild;
          fillLinkCard(card);
          return card;
        },
        makeYoutube: (id) => youtubeBlock(id),
      });
    }
  }
  // 글 보기는 넘기기 칸 없이 예전처럼 본문 그대로 (2026-12-13 사용자 요청. 넘기기 칸은 인스타형 목록에만)
  // 할 일 목록 체크: 글을 고칠 수 있는 사람(글쓴이·관리자)은 글 보기에서 바로 바꾸고 글에 저장 (작업 로그 85장)
  if (post.content_format === 'html' && post.canEdit && shownContent === post.content && /data-type="taskItem"/.test(post.content)) {
    import('./task-toggle.js').then(({ enableTaskToggle }) => {
      if (!isCurrent()) return;
      enableTaskToggle(view.querySelector('#post-body'), {
        html: post.content,
        save: (content) => api.updatePost(post.id, { board: post.board, title: post.title, content, contentFormat: 'html', postType: post.post_type }),
        onError: (err) => toast(err.message),
      });
    }).catch(() => {});
  }
  // HTML 원문 글(R0025): 정화하지 않고 격리된 칸(sandbox iframe)에 원본 모양 그대로 (js/page-view.js)
  if (post.isPage && shownContent !== null) {
    import('./page-view.js').then(({ mountPage }) => {
      const body = view.querySelector('#post-body');
      if (!isCurrent() || !body?.isConnected) return;
      const stop = mountPage(body, post.content, { title: post.title, stateId: post.id });
      const prevCleanup = editorCleanup;
      editorCleanup = () => { stop(); prevCleanup?.(); };
    }).catch((err) => {
      console.error(err);
      const body = view.querySelector('#post-body');
      if (body) body.innerHTML = '<p class="error">HTML 글을 그리지 못했어요. 새로고침해 주세요.</p>';
    });
  }
  // 관리자: 숨김 설정 (숨기기 + 볼 수 있는 회원 체크 — 게시판 허용 회원 고르기와 같은 모양)
  view.querySelector('#btn-hide-post')?.addEventListener('click', (e) => togglePostPublic(view, post, e.currentTarget));
  const viewersBtn = view.querySelector('#btn-post-viewers');
  viewersBtn?.addEventListener('click', () => openViewersPanel(view, post, viewersBtn, isCurrent));
  if (viewersBtn && openViewersFor === post.id) openViewersPanel(view, post, viewersBtn, isCurrent);
  openViewersFor = null;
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
      const prevCleanup = editorCleanup; // HTML 글 칸 정리와 같이
      editorCleanup = () => { commentEditor.destroy(); prevCleanup?.(); };
    }).catch((err) => {
      console.error(err);
      commentEditorFailed = true;
      if (commentMount.isConnected) commentMount.innerHTML = '<p class="error">편집기를 불러오지 못했어요. 새로고침해 주세요.</p>';
    });
  }

  // 글 삭제 안내: "이 글을 삭제할까요?"만 (휴지통·관리자 안내는 없앰, 2026-12-05 사용자 지시, 작업 로그 56장)
  // 휴지통(R0007)이 적용된 DB에서는 지워지지 않고 휴지통(관리자만 봄)으로 옮겨진다. 적용 전에는 예전처럼 바로 지워진다
  const deleteConfirm = () => '이 글을 삭제할까요?';
  const deletedToast = () => '글을 삭제했어요.';

  // 회원 글 삭제
  view.querySelector('#btn-delete-post')?.addEventListener('click', async (e) => {
    // 반복 일정의 한 회차에서 지우면 범위를 묻는다 (이 일정만 / 이 일정 및 향후 / 모든 일정, 기획 2-4)
    const choices = ev ? scopeChoices({ series: ev, occ: on }) : [];
    if (choices.length) {
      const d = `${Number(on.slice(5, 7))}월 ${Number(on.slice(8))}일(${WEEKDAY_NAMES[weekdayOf(on)]})`;
      const scope = await askScope({
        title: '반복 일정 삭제', message: `${d} 회차`, choices, okLabel: '삭제', danger: true,
        details: { one: `${d}만 빠집니다`, after: `${d}부터 끝냅니다. 지난 회차는 남습니다`, all: '반복 일정 전체가 휴지통으로 갑니다 (관리자가 되돌릴 수 있음)' },
      });
      if (!scope) return;
      const plan = planDelete({ series: ev, occ: on, scope });
      const back = calHref(post.board, { m: on.slice(0, 7), d: on });
      try {
        if (plan.trash) {
          await withBusy(e.currentTarget, () => api.deletePost(post.id));
          toast('반복 일정을 삭제했어요.');
        } else {
          await withBusy(e.currentTarget, () => api.updateEventSeries(plan.parent));
          const original = { post_id: ev.postId, rrule: ev.rrule, exdates: ev.exdates, last_date: ev.lastDate };
          undoBar(scope === 'one' ? `‘${post.title}’ ${d}을(를) 뺐습니다` : `‘${post.title}’을(를) ${d}부터 끝냈습니다`, async () => {
            try { await api.updateEventSeries(original); toast('되돌렸어요.'); render(); } catch (err) { toast(err.message); }
          });
        }
        location.hash = back;
      } catch (err) {
        toast(err.message);
      }
      return;
    }
    if (!confirm(ev ? '이 일정을 삭제할까요?' : deleteConfirm())) return;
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

// 채팅 글 화면 (글 형식 2단계): 지금 채팅방 화면과 같다 (방 이름·상태·대화·입력창). 위에 게시판, 아래에 만든 사람·삭제
async function renderChatPost(post, user, isCurrent) {
  let actions = '';
  if (post.inTrash) {
    actions = `<div>
          <button class="btn" type="button" id="btn-restore-post">복원</button>
          <button class="btn btn-danger" type="button" id="btn-purge-post">완전 삭제</button>
        </div>`;
  } else if (post.canEdit) {
    actions = '<div><button class="btn btn-danger" type="button" id="btn-delete-post">삭제</button></div>';
  }
  // 비회원이 만든 채팅 글은 비밀번호 없이 만들어져(chat_create_room) 비회원이 지울 수 없다 — 관리자가 지운다 (지금 채팅방과 같다)
  // 채팅 글 = 채팅방: 휴대폰에서는 카카오톡처럼 대화가 화면 가득 (J-Board 버전 2 기획 3장)
  document.body.dataset.screen = 'room';
  view.innerHTML = `
    <article class="chat-post">
      <a class="post-board" href="${boardHref(post.board)}">${post.inTrash ? TRASH_ICON : ''}${esc(boardName(post.board))} ›</a>
      ${post.inTrash ? `<p class="trash-note" id="trash-note"><strong>휴지통에 있는 채팅 글이에요.</strong> 관리자에게만 보여요. 원래 게시판: ${esc(post.trash.fromName ?? '모름')}${post.trash.from && !post.trash.fromExists ? ' (없어짐)' : ''} · 삭제: ${post.trash.at ? formatFullDate(post.trash.at) : '-'} · ${trashByText(post.trash)}</p>` : ''}
      <section class="post-chat chat-post-room" id="post-chat" aria-label="채팅방 ${esc(post.title)}">
        <h1 class="post-title">${esc(post.title)}</h1>
        <p class="loading" id="post-chat-loading">채팅을 불러오는 중…</p>
      </section>
      <div class="post-info chat-post-info">
        <span class="post-type-info">💬 채팅 글</span>
        <span class="post-author">만든 사람 ${authorHtml(post.author, post.is_guest)}${post.isMine ? '<span class="tag-me">내 글</span>' : ''}</span>
        <span>${formatFullDate(post.created_at)}</span>
        <span>조회 ${post.views}</span>
      </div>
      <div class="post-actions">
        <div>
          <a class="btn" href="${boardHref(post.board)}">목록</a>
          ${post.board !== CHAT_BOARD && isCollectionBoard(CHAT_BOARD) ? `<a class="btn" href="${boardHref(CHAT_BOARD)}">채팅 모음</a>` : ''}
        </div>
        ${actions}
      </div>
    </article>`;
  const chatMount = view.querySelector('#post-chat');
  const chatNote = (text) => {
    if (!chatMount.isConnected) return;
    chatMount.innerHTML = `<h1 class="post-title">${esc(post.title)}</h1><p class="post-chat-note" id="post-chat-note">${esc(text)}</p>`;
  };
  if (post.inTrash) chatNote('휴지통에 있는 채팅 글이에요. 복원한 뒤에 대화를 볼 수 있어요. (대화는 글과 함께 보관돼요)');
  else {
    // 채팅 모듈(js/chat-mount.js): 채팅 키 = 이 글의 채팅 고유번호
    chatCleanup = mountChat(chatMount, {
      chatKey: post.chatId ? `chat:${post.chatId}` : `post:${post.id}`,
      api,
      guest: chatGuest,
      toast,
      loginHref,
      isCurrent,
      css: false,
      title: post.title,
      headingTag: 'h1',
      compact: false,
      headExtra: claudeChatExtra(post.chatId, isCurrent), // Claude Chat 글이면 관리자에게 Chat Api 단추 (작업 로그 67장)
      header: true, // 채팅 글 = 채팅방: 방 이름·상태·참가자 수·방 상태 단추를 그대로 둔다 ("채팅방 말고", 작업 로그 33장)
      texts: {
        missing: '채팅 준비 중이에요. 이 글의 채팅방을 찾지 못했어요. 잠시 뒤 새로고침해 주세요.',
        gone: '이 채팅방은 마감되었거나 종료됐어요. 이미 참가한 사람만 볼 수 있어요.',
        goneLive: '이 채팅방은 마감되었거나 종료됐어요. 이미 참가한 사람만 볼 수 있어요.',
      },
      renderNote: (box, text, state) => {
        if (state === 'loading') { box.innerHTML = `<h1 class="post-title">${esc(post.title)}</h1><p class="loading" id="post-chat-loading">${esc(text)}</p>`; return; }
        chatNote(text);
      },
    });
  }
  const deleteConfirm = () => '이 글을 삭제할까요?'; // 휴지통·관리자 안내 없음 (작업 로그 56장)
  view.querySelector('#btn-delete-post')?.addEventListener('click', async (e) => {
    if (!confirm(deleteConfirm())) return;
    try {
      const res = await withBusy(e.currentTarget, () => api.deletePost(post.id));
      toast('글을 삭제했어요.');
      location.hash = boardHref(post.board);
    } catch (err) { toast(err.message); }
  });
  view.querySelector('#btn-restore-post')?.addEventListener('click', async (e) => {
    try {
      const to = await withBusy(e.currentTarget, () => restorePost(post));
      if (!to) return;
      toast(`‘${boardName(to)}’ 게시판으로 복원했어요.`);
      render();
    } catch (err) { toast(err.message); }
  });
  view.querySelector('#btn-purge-post')?.addEventListener('click', async (e) => {
    if (!confirm('이 채팅 글을 완전히 지울까요?\n대화도 함께 지워지고 되살릴 수 없어요.')) return;
    try {
      await withBusy(e.currentTarget, () => api.adminPurgePost(post.id));
      toast('글을 완전히 지웠어요.');
      location.hash = boardHref(TRASH_BOARD);
    } catch (err) { toast(err.message); }
  });
  document.title = `${post.title} - ${boardName(post.board)} - J-Board`;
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

  // 새 글은 회원만 (비회원은 이미 쓴 글을 비밀번호로 고치는 것만, 작업 로그 33장)
  // 비회원·로그인하지 않은 사람이 글쓰기 주소로 와도 안내 문구 없이 조용히 목록으로 돌려보낸다 (2026-12-04 사용자 지시, 작업 로그 39장)
  if (!editing && !user) {
    const back = board && BOARDS.some((b) => b.slug === board) ? boardHref(board) : '#/';
    location.replace(back);
    return board && BOARDS.some((b) => b.slug === board) ? board : 'all';
  }

  const [post, series] = editing ? await Promise.all([api.getPost(editId), api.getEvent(editId)]) : [null, null];
  if (!isCurrent()) return 'all';
  if (post?.inTrash) throw new Error('휴지통에 있는 글은 고칠 수 없어요. 먼저 복원해 주세요.');
  if (post?.post_type === 'chat') throw new Error('채팅 글은 제목(채팅방 이름)만 있는 글이라 고칠 수 없어요.');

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
  // 종합 게시판 달력에서 온 새 일정(#/write?board=<하위 캘린더>&agg=<종합>): 쓸 수 있는 하위 캘린더 중에서 고른다 (2026-12-17)
  const aggSlug = !editing && api.calendarReady() && boardTypeOf(parseRoute().params.get('agg')) === 'aggregate' ? parseRoute().params.get('agg') : null;
  const aggTargets = aggSlug ? writableTargets(aggregateCalendars(aggSlug), writable) : [];
  const selected = post?.board ?? (aggTargets.length ? (aggTargets.some((b) => b.slug === board) ? board : defaultTarget(aggSlug, aggTargets)) : writable.some((b) => b.slug === board) ? board : fallback);
  // 캘린더 일정 (R0032): 캘린더 게시판의 새 글이거나 일정이 붙은 글을 고칠 때 "일정 상자"를 얹는다 (회원만)
  // 반복 일정의 한 회차에서 들어오면(#/edit/3?on=2026-12-24) 그 회차 날짜로 열고, 저장할 때 범위를 묻는다
  const formParams = parseRoute().params;
  const useEvent = mode === 'member' && api.calendarReady() && (editing ? Boolean(series) || boardTypeOf(selected) === 'calendar' : boardTypeOf(selected) === 'calendar');
  const occ = series?.rule && parseDate(formParams.get('on')) && isOccurrence(series.rule, series.startDate, formParams.get('on'), series.exdates) ? formParams.get('on') : null;
  const boxEvent = series && occ ? { ...series, startDate: occ, endDate: addDays(occ, spanDays(series)) } : series;

  // 글 형식 (2026-12-03 사용자 지시: "글쓰기 · 자유게시판 오른쪽에 … 메뉴중 선택", 설계 docs/09.post-type/design.md)
  // 새 글: DB에 글 형식 칸(R0009)이 있을 때만 고르게 한다. 없으면 고르기를 보이지 않고 게시판-댓글(지금까지의 글)로 쓴다
  // 수정: 형식은 만든 뒤 바꿀 수 없다 → 지금 형식만 보여 준다
  // 오락실 게시판은 고르기를 보이지 않는다 (R0010 전: 오락실 글은 보통 글 / R0010 뒤: 오락실 형식 하나뿐)
  // 모아 보기 방식(R0010 뒤): 네 가지 [게시판-댓글, 게시판-채팅, 채팅, 오락실]. 채팅 게시판에서는 채팅·게시판-채팅, 오락실 게시판에서는 오락실만
  const collections = api.collectionsReady();
  const extra = api.htmlPostsReady(); // R0025 뒤: 게시글-없음·HTML 원문 글
  const allTypeChoices = !editing && api.postTypesReady() && (collections || selected !== ARCADE_BOARD) ? writablePostTypes({ collections, board: selected, extra }) : [];
  // 관리자만 형식을 고른다 (2026-12-05 사용자 지시, 작업 로그 54장): 다른 사람은 게시판-댓글을 고를 수 있는 게시판이면 고르기 없이 게시판-댓글로 쓴다
  // (채팅·오락실 게시판처럼 게시판-댓글이 없는 곳은 그대로)
  const typeChoices = !user?.isAdmin && allTypeChoices.some((t) => t.value === DEFAULT_POST_TYPE) ? [] : allTypeChoices;
  const firstType = typeChoices.length ? defaultPostType({ collections, board: selected }) : DEFAULT_POST_TYPE;
  // 고르기는 두 줄: 큰 갈래 [게시판 / HTML / 채팅 / 오락실] (순서·이름 2026-12-13 사용자 지시, 작업 로그 86장)
  // + 게시판·HTML일 때만 아래에 붙는 것 [댓글(기본) / 채팅 / 없음]. 채팅·오락실은 형식이 정해져 있어 아래 줄을 숨긴다.
  // HTML(원문 그대로 보이는 글)은 관리자 + R0025 뒤에만
  const SUB_LABELS = { board_comment: '댓글', board_chat: '채팅', board_none: '없음' };
  const subChoices = typeChoices.filter((t) => POST_SUB_TYPES.includes(t.value));
  const kinds = [];
  if (subChoices.length) kinds.push({ value: 'post', label: '게시판', hint: '편집기로 쓰는 글이에요' });
  if (subChoices.length && extra && user?.isAdmin) kinds.push({ value: 'html', label: 'HTML', hint: 'HTML 원문을 붙여 넣으면 꾸밈·스크립트까지 원본 모양 그대로 보여요 (관리자만)' });
  if (typeChoices.some((t) => t.value === 'chat')) kinds.push({ value: 'chat', label: '채팅', hint: postTypeInfo('chat').hint });
  if (typeChoices.some((t) => t.value === 'arcade')) kinds.push({ value: 'arcade', label: '오락실', hint: postTypeInfo('arcade').hint });
  const firstKind = firstType === 'chat' || firstType === 'arcade' ? firstType : 'post';
  const firstSub = POST_SUB_TYPES.includes(firstType) ? firstType : (subChoices[0]?.value ?? DEFAULT_POST_TYPE);
  const radio = (name, value, label, checked, hint = '') => `<label class="post-type-option"${hint ? ` title="${esc(hint)}"` : ''}><input type="radio" name="${name}" value="${esc(value)}"${checked ? ' checked' : ''}><span>${esc(label)}</span></label>`;
  const typePicker = kinds.length > 1 || subChoices.length > 1 ? `
      <div class="post-type-pick">
      ${kinds.length > 1 ? `<fieldset class="post-type-choice" id="post-type">
        <legend class="sr-only">글 형식</legend>
        ${kinds.map((k) => radio('postKind', k.value, k.label, k.value === firstKind, k.hint)).join('')}
      </fieldset>` : ''}
      ${subChoices.length > 1 ? `<fieldset class="post-type-choice post-sub-choice" id="post-sub">
        <legend class="sr-only">글 아래에 붙는 것</legend>
        ${subChoices.map((t) => radio('postSub', t.value, SUB_LABELS[t.value], t.value === firstSub, t.hint)).join('')}
      </fieldset>` : ''}
      </div>` : '';
  // 고를 것이 하나뿐(오락실 게시판)이거나 수정이면 지금 형식만 보인다
  const fixedType = editing ? post.post_type : typeChoices.length === 1 ? typeChoices[0].value : null;
  const typeFixed = fixedType && api.postTypesReady()
    ? `<span class="post-type-fixed" id="post-type-fixed" title="글 형식은 글을 만든 뒤에 바꿀 수 없어요">${editing && post.isPage ? 'HTML · ' : ''}${esc(postTypeInfo(fixedType).label)}</span>` : '';
  const typeHint = (value, html = false) => `<strong>${html ? 'HTML · ' : ''}${esc(postTypeInfo(value).label)}</strong> — ${html ? 'HTML 원문을 원본 모양 그대로 보여요. ' : ''}${esc(postTypeInfo(value).hint)}. 글 형식은 등록한 뒤에 바꿀 수 없어요.`;
  // 오락실 글인지 (첫 줄이 같이 하기 방 이름): 오락실 형식이거나, 형식이 없던 때의 오락실 게시판 글
  const arcadeWrite = (type) => type === 'arcade' || (!collections && selected === ARCADE_BOARD);
  const arcadeShown = (type) => arcadeWrite(type) || (editing && post.board === ARCADE_BOARD);
  // 오락실 안내 줄을 둘지 (오락실 형식을 고를 수 있거나 오락실 글일 때만)
  const arcadeNoteNeeded = typeChoices.some((t) => t.value === 'arcade') || arcadeShown(editing ? post.post_type : firstType);
  // HTML 원문 칸을 둘지 (HTML을 고를 수 있거나 HTML 글을 고칠 때)
  const pageNeeded = kinds.some((k) => k.value === 'html') || Boolean(editing && post.isPage);

  view.innerHTML = `
    <div class="write-head">
      <h1 class="write-title">${useEvent ? (editing ? '일정 수정' : '일정 쓰기') : editing ? '글 수정' : '글쓰기'} <span class="write-board">· ${esc(boardName(aggTargets.length ? aggSlug : selected))}</span></h1>${typePicker}${typeFixed}
    </div>
    ${typePicker || (typeFixed && !editing) ? `<p class="post-type-hint" id="post-type-hint">${typeHint(firstType)}</p>` : ''}
    <form class="form-grid" id="post-form" novalidate>
      ${typeChoices.some((t) => t.value === 'chat') ? `
      <div class="field chat-title-field" id="chat-title-field" hidden>
        <label for="f-chat-title">채팅방 이름 <span class="hint">제목만 쓰면 채팅방이 돼요 (${LIMITS.roomName}자까지)</span></label>
        <input class="input" id="f-chat-title" name="chatTitle" maxlength="${LIMITS.roomName}" placeholder="새 채팅방 이름" autocomplete="off">
        <p class="chat-title-note">채팅 글은 본문 없이 채팅방만 있어요. 만들면 ‘${esc(boardName(selected))}’ 목록과 💬 채팅 모음에 함께 나오고, 만든 사람은 바로 참가자가 돼요.</p>
      </div>` : ''}
      ${pageNeeded ? `
      <div class="field page-field" id="page-field" hidden>
        <label for="f-page-title">제목</label>
        <input class="input" id="f-page-title" maxlength="${LIMITS.title}" autocomplete="off" placeholder="글 제목 (비우면 HTML의 &lt;title&gt;)" value="${editing && post.isPage ? esc(post.title) : ''}">
        <div class="page-src-head">
          <label for="f-page">HTML 원문 <span class="hint">${PAGE_MAX.toLocaleString('ko-KR')}자까지 · 격리된 칸에서 보여서 사이트 로그인 정보에는 닿지 않아요</span></label>
          <label class="btn btn-small page-file-btn">📂 HTML 파일 불러오기<input type="file" id="f-page-file" accept=".html,.htm,text/html" hidden></label>
        </div>
        <textarea class="input page-src" id="f-page" spellcheck="false" placeholder="&lt;!doctype html&gt;…">${editing && post.isPage ? esc(post.content) : ''}</textarea>
        <div class="page-preview-head"><button type="button" class="btn btn-small" id="page-preview-btn">미리 보기</button></div>
        <div class="page-preview" id="page-preview"></div>
      </div>` : ''}
      ${useEvent && aggTargets.length ? `<div class="field"><label class="cal-target" for="ev-board">🗓️ 넣을 캘린더 <select class="input" id="ev-board">${aggTargets.map((b) => `<option value="${esc(b.slug)}"${b.slug === selected ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label></div>` : ''}
      ${useEvent ? '<div class="field ev-field" id="ev-mount"></div>' : ''}
      <div class="field" id="editor-field">
        <div id="f-editor" aria-label="제목(첫 줄)과 내용"><p class="loading">편집기를 불러오는 중…</p></div>
        ${arcadeNoteNeeded ? `<p class="jb-ed-note arcade-note" id="arcade-note"${arcadeShown(editing ? post.post_type : firstType) ? '' : ' hidden'}><strong>${collections ? '오락실 글' : '오락실 게시판'}: 첫 줄(제목)이 같이 하기 방 이름이 돼요.</strong> 한글·영문·숫자·-·_만 남고(빈칸·기호는 빠짐) ${ROOM_NAME_MAX_TEXT}자까지, 영문은 대문자로 바뀌어요. 글에 "오락실로 이동" 단추가 생겨요.${collections ? ' 🕹️ 오락실 모음에도 나와요.' : ''}</p>` : ''}
        <p class="jb-ed-note"><strong>첫 줄이 글 제목이 돼요</strong> (${LIMITS.title}자까지). 사진은 긴 쪽 ${IMAGE_MAX_SIDE}px로 줄여서 올라가요 (글 하나에 ${LIMITS.images}장까지). <strong>사진의 촬영 위치·기기 정보가 함께 올라갑니다.</strong></p>
      </div>
      ${mode === 'guest-new' ? `
      <div class="field" id="guest-password-field">
        <label for="f-password">비밀번호 <span class="hint">글을 수정·삭제할 때 필요해요 (${LIMITS.guestPasswordMin}자 이상)</span></label>
        <input class="input" id="f-password" name="password" type="password" maxlength="${LIMITS.guestPasswordMax}" autocomplete="new-password" required>
      </div>` : ''}
      <p class="error" id="form-error"></p>
      <div class="form-actions">
        <a class="btn" href="${editing ? `#/post/${post.id}` : boardHref(aggTargets.length ? aggSlug : selected)}">취소</a>
        <button class="btn btn-primary" type="submit">${editing ? '수정 완료' : '등록'}</button>
      </div>
    </form>`;

  const form = view.querySelector('#post-form');
  const errorEl = view.querySelector('#form-error');
  // 고른 글 형식 (고르기가 없으면 처음 형식: 오락실 게시판은 오락실, 그 밖에는 게시판-댓글)
  const pickedKind = () => view.querySelector('#post-type input:checked')?.value ?? firstKind;
  const pickedType = () => {
    if (editing) return post.post_type;
    const kind = pickedKind();
    if (kind === 'chat' || kind === 'arcade') return kind;
    return view.querySelector('#post-sub input:checked')?.value ?? firstSub;
  };
  // HTML 원문 글인지 (고친다면 그 글이 HTML 글인지)
  const pickedHtml = () => (editing ? Boolean(post.isPage) : pickedKind() === 'html');
  // 채팅을 고르면 편집기 대신 채팅방 이름 한 줄 (비회원 비밀번호도 필요 없다: 지금 채팅방 만들기와 같다)
  const showType = () => {
    const type = pickedType();
    const chat = !editing && type === 'chat';
    const html = pickedHtml();
    const chatField = view.querySelector('#chat-title-field');
    if (chatField) chatField.hidden = !chat;
    view.querySelector('#editor-field').hidden = chat || html;
    const pageField = view.querySelector('#page-field');
    if (pageField) pageField.hidden = !html;
    const evField = view.querySelector('#ev-mount');
    if (evField) evField.hidden = chat || html || type === 'arcade';
    const sub = view.querySelector('#post-sub');
    if (sub) sub.hidden = type === 'chat' || type === 'arcade';
    const pw = view.querySelector('#guest-password-field');
    if (pw) pw.hidden = chat;
    const arcadeNote = view.querySelector('#arcade-note');
    if (arcadeNote) arcadeNote.hidden = !arcadeShown(type);
    const hint = view.querySelector('#post-type-hint');
    if (hint) hint.innerHTML = typeHint(type, html);
  };
  const onPick = () => {
    showType();
    if (pickedType() === 'chat') view.querySelector('#f-chat-title').focus();
  };
  view.querySelector('#post-type')?.addEventListener('change', onPick);
  view.querySelector('#post-sub')?.addEventListener('change', onPick);
  showType();
  // HTML 원문: 파일 불러오기(제목이 비었으면 <title>로)·미리 보기
  if (pageNeeded) {
    const { mountPage, pageTitle } = await import('./page-view.js');
    if (!isCurrent()) return selected;
    const src = view.querySelector('#f-page');
    const titleIn = view.querySelector('#f-page-title');
    let stopPreview = null;
    view.querySelector('#f-page-file').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (file.size > PAGE_MAX * 4) { toast('파일이 너무 커요.'); return; }
      src.value = await file.text();
      if (!titleIn.value.trim()) titleIn.value = pageTitle(src.value) || file.name.replace(/\.html?$/i, '');
      toast(`${file.name}을(를) 불러왔어요.`);
    });
    view.querySelector('#page-preview-btn').addEventListener('click', () => {
      stopPreview?.();
      const box = view.querySelector('#page-preview');
      if (!src.value.trim()) { box.innerHTML = '<p class="hint">HTML 원문을 넣으면 여기에 보여요.</p>'; return; }
      stopPreview = mountPage(box, src.value, { title: '미리 보기' });
    });
    const prevCleanup = editorCleanup;
    editorCleanup = () => { stopPreview?.(); prevCleanup?.(); };
  }

  const eventBox = useEvent ? mountEventBox(view.querySelector('#ev-mount'), { event: boxEvent, date: formParams.get('date') }) : null;
  if (eventBox) showType();

  // 편집기는 글쓰기 화면에서만 불러온다 (파일이 커서 다른 화면에서는 받지 않는다)
  // 옛 글(text)은 문단으로 바꿔 편집기에 열고, 저장하면 html 형식이 된다
  let postEditor = null;
  let makeEditor = null; // 임시 저장한 글을 이어 쓸 때 다시 만든다
  let draft = null;
  // HTML 원문 글을 고칠 때는 편집기를 부르지 않는다 (원문 칸만)
  if (!(editing && post.isPage)) try {
    const { createPostEditor } = await import('./editor.js');
    if (!isCurrent()) return selected;
    // 첫 줄 = 제목 ("제목 1"로 시작). 수정할 때는 지금 제목을 첫 줄에 넣고 그 아래에 본문을 연다
    makeEditor = (content, format, title) => createPostEditor({
      mount: view.querySelector('#f-editor'),
      content,
      format,
      titleLine: true,
      title,
      uploadImage: (blob) => api.uploadImage(blob),
      searchPosts: (q) => api.searchPostTitles(q),
      limits: { chars: LIMITS.content, images: LIMITS.images },
      toast,
    });
    postEditor = makeEditor(post?.content ?? '', post ? post.content_format : 'html', post?.title ?? '');
    const pageCleanup = editorCleanup;
    editorCleanup = () => { postEditor.destroy(); pageCleanup?.(); };
  } catch (err) {
    console.error(err);
    view.querySelector('#f-editor').innerHTML = '<p class="error">편집기를 불러오지 못했어요. 새로고침해 주세요.</p>';
  }

  // 임시 저장 (회원만, js/draft.js). 일정 상자·채팅방 이름은 저장하지 않는다
  if (mode === 'member' && user && isCurrent()) {
    const actions = view.querySelector('.form-actions');
    actions.insertAdjacentHTML('afterbegin', '<span class="draft-status" id="draft-status" aria-live="polite"></span>');
    draft = mountDraft({
      key: draftKey(user.id, { editId: editing ? post.id : undefined, board: selected }),
      before: form,
      status: view.querySelector('#draft-status'),
      updatedAt: post?.updated_at ?? null,
      read: () => {
        if (pickedHtml()) return { title: view.querySelector('#f-page-title').value, body: view.querySelector('#f-page').value, page: true };
        return postEditor ? { title: postEditor.getTitle(), body: postEditor.getBodyHTML(), page: false } : null;
      },
      apply: (d) => {
        if (d.page) {
          const radioHtml = view.querySelector('#post-type input[value="html"]');
          if (radioHtml) { radioHtml.checked = true; onPick(); }
          if (!view.querySelector('#f-page')) return;
          view.querySelector('#f-page-title').value = d.title;
          view.querySelector('#f-page').value = d.body;
        } else if (makeEditor) {
          postEditor.destroy();
          postEditor = makeEditor(d.body, 'html', d.title);
        }
      },
    });
    const beforeDraft = editorCleanup;
    editorCleanup = () => { draft.stop(); beforeDraft?.(); };
    actions.querySelector('a').addEventListener('click', () => {
      draft.save();
      if (draft.hasDraft() && confirm('임시 저장한 글도 지울까요?\n취소를 누르면 남겨 두고 나갑니다.')) draft.discard();
    });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorEl.textContent = '';
    // 채팅 글: 방 이름만으로 만든다 → 방 주소로 가면 그 채팅 글로 간다
    if (!editing && pickedType() === 'chat') {
      try {
        const roomId = await withBusy(form.querySelector('button[type=submit]'),
          () => api.createChatPost({ board: selected, title: view.querySelector('#f-chat-title').value }, chatGuest()));
        toast('채팅방을 만들었어요.');
        location.hash = `#/room/${roomId}`;
      } catch (err) {
        errorEl.textContent = err.message;
        view.querySelector('#f-chat-title').focus();
      }
      return;
    }
    // HTML 원문 글 (관리자만): 제목 칸(비우면 <title>) + 원문
    if (pickedHtml()) {
      try {
        const { pageTitle } = await import('./page-view.js');
        const content = view.querySelector('#f-page').value;
        const rawTitle = view.querySelector('#f-page-title').value || pageTitle(content);
        if (!rawTitle.trim()) throw new Error('제목을 써 주세요. (비워 두면 HTML의 <title>을 써요)');
        const title = titleFromFirstLine(rawTitle);
        const data = { board: selected, title, content, contentFormat: 'page', postType: pickedType() };
        await withBusy(form.querySelector('button[type=submit]'), async () => {
          if (editing) {
            await api.updatePost(post.id, data);
            draft?.finish();
            toast('글을 수정했어요.');
            location.hash = `#/post/${post.id}`;
          } else {
            const id = await api.createPost(data);
            draft?.finish();
            toast('글을 등록했어요.');
            location.hash = `#/post/${id}`;
          }
        });
      } catch (err) {
        errorEl.textContent = err.message;
      }
      return;
    }
    if (!postEditor) { errorEl.textContent = '편집기를 불러오지 못했어요. 새로고침해 주세요.'; return; }
    if (postEditor.isUploading()) { errorEl.textContent = '사진을 올리는 중이에요. 다 올라간 뒤에 눌러 주세요.'; return; }
    let title;
    try {
      title = titleFromFirstLine(postEditor.getTitle());
      if (selected === ARCADE_BOARD && !arcadeRoomName(title)) throw new Error('오락실 게시판은 첫 줄(제목)이 같이 하기 방 이름이에요. 한글·영문·숫자를 넣어 주세요.');
      // 오락실 형식 글은 제목을 같이 하기 방 이름 규칙으로 바꿔 넣는다 (목록·오락실 모음에 방 이름 그대로 보이게)
      if (pickedType() === 'arcade') title = arcadeTitle(title);
    } catch (err) {
      errorEl.textContent = err.message;
      postEditor.focus();
      return;
    }
    // 캘린더 일정: 글 + 일정을 한 번에 (calendar_save_event). 반복 일정의 회차를 고쳤으면 범위를 묻는다 (기획 2-4·3장)
    if (eventBox && !view.querySelector('#ev-mount').hidden) {
      const target = view.querySelector('#ev-board')?.value || selected;
      if (aggSlug) rememberTarget(aggSlug, target);
      const postData = { board: target, title, content: postEditor.getBodyHTML(), contentFormat: 'html', postType: pickedType() };
      try {
        const evForm = eventBox.read();
        validateEvent(evForm);
        let plan = { newPost: !editing, event: evForm, parent: null };
        if (editing && series) {
          const choices = scopeChoices({ series, occ, ruleChanged: ruleChanged(series.rule, evForm.rule) });
          let scope = choices.length === 1 ? choices[0].value : 'all';
          if (choices.length > 1) {
            const d = occ ? `${Number(occ.slice(5, 7))}월 ${Number(occ.slice(8))}일(${WEEKDAY_NAMES[weekdayOf(occ)]})` : '';
            scope = await askScope({
              title: '반복 일정 수정', message: `${d} 회차를 고쳤습니다. 어디까지 바꿀까요?`, choices,
              details: { one: `${d}만 바뀌고 나머지는 그대로`, after: `${d}부터 바뀌고 지난 회차는 그대로`, all: '지난 회차까지 모두 바뀜' },
            });
            if (!scope) return;
          }
          plan = planEdit({ series, occ, form: evForm, scope });
        } else if (editing) {
          plan = { newPost: false, event: evForm, parent: null };
        }
        await withBusy(form.querySelector('button[type=submit]'), async () => {
          const id = await api.saveEvent({ post: plan.newPost ? postData : { ...postData, id: post.id }, event: plan.event, parent: plan.parent });
          draft?.finish();
          toast(editing ? '일정을 고쳤어요.' : '일정을 등록했어요.');
          location.hash = `#/post/${id}?on=${plan.event.startDate}`;
        });
      } catch (err) {
        errorEl.textContent = err.message;
      }
      return;
    }
    const { chatTitle: _chatTitle, ...fields } = Object.fromEntries(new FormData(form));
    const data = { ...fields, board: selected, title, content: postEditor.getBodyHTML(), contentFormat: 'html', postType: pickedType() };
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
          draft?.finish();
          toast('글을 등록했어요.');
          location.hash = `#/post/${id}`;
          return;
        }
        draft?.finish();
        toast('글을 수정했어요.');
        location.hash = `#/post/${post.id}`;
      });
    } catch (err) {
      errorEl.textContent = err.message;
    }
  });
  document.title = `${editing ? '글 수정' : '글쓰기'} - J-Board`;
  // 새 글이면 첫 줄(제목)에 바로 쓸 수 있게 한다 (채팅 글이면 방 이름 칸)
  if (!editing && pickedType() === 'chat') view.querySelector('#f-chat-title').focus();
  else if (!editing) postEditor?.editor.commands.focus('start');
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

// 채팅방 목록으로 돌아가는 주소: 채팅형 게시판이면 그 게시판, 예전 방식이면 #/chat
function roomListHref(board) {
  if (board && isChatBoard(board)) return boardHref(board);
  if (api.collectionsReady() && isCollectionBoard(CHAT_BOARD)) return boardHref(CHAT_BOARD);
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

  // 방 만들기는 회원만 (작업 로그 33장)
  const createForm = user
    ? `<form class="room-create" id="room-form" autocomplete="off">
        <input class="input" name="name" maxlength="${LIMITS.roomName}" placeholder="새 채팅방 이름" aria-label="새 채팅방 이름" required>
        <button class="btn btn-primary" type="submit">방 만들기</button>
      </form>
      <p class="error" id="room-error"></p>`
    : memberOnlyNote(guest ? '채팅방 만들기는 회원만 할 수 있어요. 비회원은 방에 들어가 대화할 수 있어요. 회원으로 로그인' : '채팅방 만들기는 회원만 할 수 있어요. 방에 들어가 대화하려면 로그인하거나 비회원으로 들어와 주세요', 'room-member-only');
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
    api,
    root: view,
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
// 채팅 화면 자체(방 이름·상태, 메시지, 입력창)는 js/chat-panel.js가 그린다 (글 아래에 붙는 채팅과 같은 코드)
// 글에 붙은 채팅방(방의 post_id, DB 변경 R0009)이면 그 글로 보낸다: 그 채팅은 글 화면에서 본다
async function renderChatRoom(id, isCurrent) {
  let active = 'room';
  let listHref = roomListHref();
  const goneHtml = (text) => `
    <div class="empty">
      <p>${esc(text)}</p>
      <a class="btn" href="${listHref}">채팅방 목록으로</a>
    </div>`;
  let panel = null;
  try {
    panel = await mountChatPanel({
      api,
      roomId: id,
      guest: chatGuest,
      toast,
      loginHref,
      isCurrent,
      onGone: (text) => { chatCleanup = null; view.innerHTML = goneHtml(text); },
      // Claude Chat 방(DOCS_CHAT_ID)이면 관리자에게만 방 이름 줄 오른쪽 끝에 "🤖 Chat Api" 단추 (2026-12-07 사용자 요청, 작업 로그 66장)
      headExtra: claudeChatExtra(id, isCurrent),
      autoFit: CHAT_AUTO_FIT_DEFAULT, // auto 단추는 보이고 기본 끔 (글 아래 채팅과 같게, 2026-12-13 사용자 지시)
      mount: ({ room }) => {
        if (room.post_id) {
          location.replace(`#/post/${Number(room.post_id)}`);
          return null;
        }
        // 채팅형 게시판 방식이면 방이 속한 게시판으로 돌아가고 왼쪽 메뉴에도 그 게시판을 표시한다
        const board = room.board_slug && isChatBoard(room.board_slug) ? room.board_slug : null;
        active = board ?? 'chat';
        listHref = roomListHref(board);
        view.innerHTML = `
    <a class="post-board" href="${listHref}">‹ ${board ? `${esc(boardName(board))} 목록` : '채팅방 목록'}</a>
    <div id="chat-panel"></div>`;
        document.title = `${room.name} - ${board ? boardName(board) : '채팅'} - J-Board`;
        return view.querySelector('#chat-panel');
      },
    });
  } catch (err) {
    if (isCurrent()) view.innerHTML = goneHtml(err.message);
    return 'room';
  }
  if (panel) chatCleanup = () => panel.destroy();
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
          <label for="s-name">닉네임 <span class="hint">글·댓글·채팅에 보이는 이름이에요</span></label>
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

// 회원 정보 (2026-12-16 사용자 요청): 상단 이름을 누르면 온다. 이메일·닉네임을 보이고, "비밀번호"를 누르면 변경 칸이 열린다. 회원만
// 내 가족 목록 (R0035): 함수가 없으면(R0035 전) 칸 전체를 숨긴다
function mountFamily(root, isCurrent) {
  const box = root.querySelector('#acc-family');
  if (!box) return;
  const list = box.querySelector('#family-list');
  const found = box.querySelector('#family-found');
  const err = box.querySelector('#family-error');
  const item = (m, label, act) => `<li>${esc(m.name)} <button class="btn btn-small" type="button" data-${act}="${esc(m.id)}">${label}</button></li>`;
  const refresh = async () => {
    const rows = await api.familyList();
    if (!isCurrent()) return;
    list.innerHTML = rows.length ? rows.map((m) => item(m, '빼기', 'fam-del')).join('') : '<li class="hint">아직 없어요.</li>';
  };
  refresh().catch(() => { box.hidden = true; });
  const run = async (fn) => {
    err.textContent = '';
    try { await fn(); } catch (e) { err.textContent = e.message; }
  };
  box.querySelector('#family-form').addEventListener('submit', (e) => {
    e.preventDefault();
    run(async () => {
      const rows = await api.familyFind(box.querySelector('#family-q').value);
      found.innerHTML = rows.length ? rows.map((m) => item(m, '넣기', 'fam-add')).join('') : '<li class="hint">그 닉네임의 회원이 없어요.</li>';
    });
  });
  box.addEventListener('click', (e) => {
    const add = e.target.closest('[data-fam-add]');
    const del = e.target.closest('[data-fam-del]');
    if (add) run(async () => { await api.familyAdd(add.dataset.famAdd); found.innerHTML = ''; await refresh(); });
    else if (del) run(async () => { await api.familyRemove(del.dataset.famDel); await refresh(); });
  });
}

async function renderAccount(isCurrent) {
  const user = await api.currentUser();
  if (!isCurrent()) return 'all';
  if (!user) {
    location.replace(memberLoginHref('#/account'));
    return 'all';
  }
  view.innerHTML = `
    <div class="auth-card account-card">
      <h2 class="write-title">회원 정보</h2>
      <dl class="account-info">
        <dt>이메일(아이디)</dt><dd id="acc-email">${esc(user.email ?? '')}</dd>
        <dt>닉네임</dt><dd id="acc-name">${esc(user.name)}${user.isAdmin ? ' <span class="tag-admin">관리자</span>' : ''}</dd>
        <dt>비밀번호</dt><dd><button type="button" class="btn" id="acc-pw-open" aria-expanded="false" aria-controls="pw-form">비밀번호 변경</button></dd>
      </dl>
      <form class="form-grid" id="pw-form" novalidate hidden>
        <div class="field">
          <label for="pw-old">기존 비밀번호</label>
          <input class="input" id="pw-old" type="password" maxlength="${LIMITS.passwordMax}" autocomplete="current-password" required>
        </div>
        <div class="field">
          <label for="pw-new1">신규 비밀번호</label>
          <input class="input" id="pw-new1" type="password" maxlength="${LIMITS.passwordMax}" autocomplete="new-password" required>
        </div>
        <div class="field">
          <label for="pw-new2">신규 비밀번호 확인</label>
          <input class="input" id="pw-new2" type="password" maxlength="${LIMITS.passwordMax}" autocomplete="new-password" required>
        </div>
        <p class="hint">새 비밀번호는 ${LIMITS.passwordMin}~${LIMITS.passwordMax}자예요.</p>
        <p class="error" id="pw-error" role="alert"></p>
        <p class="ok" id="pw-ok" role="status"></p>
        <div class="form-actions">
          <button class="btn btn-primary" type="submit">비밀번호 바꾸기</button>
          <button class="btn" type="button" id="pw-cancel">취소</button>
        </div>
      </form>
      ${api.calendarReady() ? '<section class="acc-section" id="acc-push"></section>' : ''}
      <section class="acc-section" id="acc-family"><h3>내 가족</h3><p class="hint">여기에 넣은 회원은 "가족"으로 공개한 내 J-Photo 글을 볼 수 있어요.</p><ul class="family-list" id="family-list"></ul><form class="family-find" id="family-form"><input class="input" id="family-q" maxlength="30" placeholder="닉네임으로 찾기" aria-label="가족으로 넣을 회원 닉네임"><button class="btn" type="submit">찾기</button></form><ul class="family-list" id="family-found"></ul><p class="error" id="family-error" role="alert"></p></section>
      <section class="acc-section" id="acc-install"></section>
    </div>`;
  // 알림 설정 (R0032 뒤)·앱 설치. #/account?s=push로 오면 알림 설정으로 내려간다
  const pushBox = view.querySelector('#acc-push');
  if (pushBox) {
    mountPushSettings(pushBox, { api, toast }).then(() => {
      if (isCurrent() && parseRoute().params.get('s') === 'push') pushBox.scrollIntoView({ block: 'start' });
    }).catch((err) => { pushBox.innerHTML = `<p class="error">${esc(err.message)}</p>`; });
  }
  mountFamily(view, isCurrent);
  const stopInstall = mountInstall(view.querySelector('#acc-install'));
  const prevCleanup = editorCleanup;
  editorCleanup = () => { stopInstall(); prevCleanup?.(); };
  const form = view.querySelector('#pw-form');
  const openBtn = view.querySelector('#acc-pw-open');
  const errEl = view.querySelector('#pw-error');
  const okEl = view.querySelector('#pw-ok');
  const setOpen = (on) => {
    form.hidden = !on;
    openBtn.setAttribute('aria-expanded', String(on));
    if (on) view.querySelector('#pw-old').focus();
  };
  openBtn.addEventListener('click', () => { okEl.textContent = ''; setOpen(form.hidden); });
  view.querySelector('#pw-cancel').addEventListener('click', () => { form.reset(); errEl.textContent = ''; setOpen(false); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.textContent = '';
    okEl.textContent = '';
    const val = (id) => view.querySelector(id).value;
    try {
      await withBusy(form.querySelector('[type="submit"]'), () => api.changePassword({
        oldPassword: val('#pw-old'), newPassword: val('#pw-new1'), confirmPassword: val('#pw-new2'),
      }));
      form.reset();
      setOpen(false);
      okEl.textContent = '비밀번호를 바꿨어요. 다음 로그인부터 새 비밀번호를 쓰세요.';
      toast('비밀번호를 바꿨어요.');
    } catch (err) {
      errEl.textContent = err.message;
    }
  });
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
        <p class="guest-help">이 기기에서 쓰는 비회원 이름이에요. 비회원은 채팅방 대화·게임·댓글에 참여할 수 있고, <strong>글쓰기와 채팅방 만들기는 회원만</strong> 할 수 있어요. 댓글에 비밀번호를 정하면 나중에 그 비밀번호로 삭제할 수 있어요.</p>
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
    // 다른 브라우저에서 이 이름으로 접속 중 (R0024): 고정 이름은 남기고 들어와 있음만 푼다 (나중에 다시 열면 또 맞춰 봄)
    if (/접속 중/.test(err.message)) {
      setGuestName('');
      toast(err.message);
      return '';
    }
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

// 비회원으로 들어와 있는 동안 2분마다 접속 표시 (guest_my_name이 last_seen_at을 새로 함). 5분 넘게 표시가 없으면
// 다른 브라우저가 같은 이름으로 들어올 수 있다 (R0024, 2026-12-12 사용자 요청, 작업 로그 75장). 이름이 다른 브라우저로 옮겨 갔으면 맞춘다
const GUEST_BEAT_MS = 2 * 60 * 1000;
async function guestBeat() {
  if (!api || !guestName() || document.visibilityState === 'hidden') return;
  if (await api.currentUser()) return;
  let name;
  try { name = await api.myGuestName(guestToken()); } catch { return; }
  if (!name) syncGuestNick();
}
function startGuestBeat() {
  setInterval(guestBeat, GUEST_BEAT_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') guestBeat(); });
}

// ── 시작 ────────────────────────────────────────────────
// ── 관리자 ──────────────────────────────────────────────
// 관리자만 볼 수 있다 (화면에서도 막고, 서버 함수도 관리자인지 다시 확인한다)
// 탭: 회원(목록·관리자 지정·탈퇴) / 비회원(이름 해제) / 게시판(목록: 끌어서 옮기기·수정·삭제·만들기, 수정 화면: 이름·상위·비공개·접근할 수 있는 회원)
const ADMIN_TABS = [['members', '회원'], ['guests', '비회원'], ['boards', '게시판'], ['home', '메인화면'], ['server', '서버']];
// 사이드바 "관리자" 묶음 아래 메뉴: [주소 탭, 이름, 이 메뉴가 고른 표시를 받는 탭들]
const ADMIN_SIDE_MENU = [['members', '회원 관리', ['members', 'guests']], ['boards', '게시판 관리', ['boards']], ['home', '메인화면 관리', ['home']], ['server', '서버 관리', ['server']]];

const shortDate = (iso) => (iso ? formatFullDate(iso) : '-');

// 게시판을 지울 때 글이 있으면 "다른 게시판으로 옮기기 / 글도 함께 삭제"를 고르게 한다
// 채팅형 게시판이면 글 대신 채팅방을 다른 채팅형 게시판으로 옮기거나 방·대화를 함께 지운다 (같은 종류로만 옮길 수 있다)
// 돌려주는 값: { moveTo } (moveTo가 null이면 함께 삭제) 또는 취소하면 null
function askBoardDelete(board, count) {
  const chat = board.kind === 'chat';
  const what = chat ? '채팅방' : '글';
  const others = BOARDS.filter((b) => b.slug !== board.slug && b.slug !== TRASH_BOARD && (b.kind === 'chat') === chat && !isCollectionBoard(b.slug) && (chat || (b.type ?? DEFAULT_BOARD_TYPE) === DEFAULT_BOARD_TYPE));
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

// 관리자 → 회원 관리 아래 "로그인 잠금" (R0048). 이메일은 로그인하지 않은 사람이 넣은 글자일 수 있어 모두 esc
const LOGIN_EVENTS = { fail: '틀림', locked: '잠김', unlock: '풀어 줌' };
function loginGuardHtml(guard) {
  if (!guard) return '';
  const time = (v) => esc(new Date(v).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }));
  return `
    <section class="login-guard" aria-label="로그인 잠금">
      <h2>🔐 로그인 잠금</h2>
      <p class="admin-help">비밀번호를 5번 틀리면 30분 동안 로그인 화면에서 막아요.</p>
      ${(guard.locks ?? []).map((l) => `<div class="login-lock"><span>${esc(l.email)} · ${time(l.locked_at)}에 잠김</span><button class="btn btn-small" type="button" data-unlock="${esc(l.email)}">잠금 풀기</button></div>`).join('') || '<p>지금 잠긴 계정이 없어요.</p>'}
      <details><summary>최근 기록 ${(guard.events ?? []).length}개</summary>
        <ul>${(guard.events ?? []).map((e) => `<li>${time(e.at)} · ${esc(LOGIN_EVENTS[e.event] ?? e.event)} · ${esc(e.email)}${e.ip ? ` · ${esc(e.ip)}` : ''}</li>`).join('')}</ul>
      </details>
    </section>`;
}

async function renderAdmin(params, isCurrent) {
  const user = await api.currentUser();
  if (!isCurrent()) return 'admin';
  if (!user?.isAdmin) throw new Error('관리자만 볼 수 있는 화면이에요.');
  const tab = ADMIN_TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'members';
  // 사이드바 "관리자" 묶음 아래 회원 관리·게시판 관리 (2026-12-20 사용자 요청). 회원 관리 안에는 예전처럼 회원·비회원 탭
  const tabs = tab === 'boards' || tab === 'home' || tab === 'server'
    ? `<p class="admin-where">${{ home: '메인화면 관리', server: '서버 관리', boards: '게시판 관리' }[tab]}</p>`
    : `<p class="admin-where">회원 관리</p><nav class="admin-tabs" aria-label="회원 관리">${ADMIN_TABS.filter(([k]) => k === 'members' || k === 'guests')
      .map(([k, label]) => `<a href="#/admin?tab=${k}" class="${k === tab ? 'active' : ''}"${k === tab ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>`;

  let body = '';
  let bind = () => {};

  if (tab === 'members') {
    const [members, guard] = await Promise.all([api.adminListMembers(), api.adminLoginGuard()]);
    if (!isCurrent()) return 'admin';
    body = `
      <p class="admin-help">회원 ${members.length}명. 탈퇴시키면 계정은 지워지고, 쓴 글·댓글은 '탈퇴한 회원'으로 남아요.</p>
      <div class="admin-scroll"><table class="admin-table">
        <thead><tr><th>닉네임</th><th>이메일</th><th>가입</th><th>최근 로그인</th><th>글/댓글</th><th></th></tr></thead>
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
      </table></div>${loginGuardHtml(guard)}`;
    bind = () => {
      view.querySelectorAll('[data-unlock]').forEach((btn) => btn.addEventListener('click', async () => {
        try {
          await withBusy(btn, () => api.adminUnlockLogin(btn.dataset.unlock));
          toast('잠금을 풀었어요.');
          render();
        } catch (err) { toast(err.message); }
      }));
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
  } else if (tab === 'server') {
    // 서버 관리 (R0042·R0043, 2026-12-26 사용자 요청): 운영 서버의 로그인·게시판·오락실 켬/끔
    const set = await api.serverSettings();
    if (!isCurrent()) return 'admin';
    if (!set.ready) {
      body = '<p class="admin-help">서버 관리는 DB 변경(R0042)이 적용된 뒤에 쓸 수 있어요.</p>';
    } else {
      const switches = [
        ['prod_login', '로그인', '아무것도 쓸 수 없어요. 회원·비회원 모두 들어올 수 없고 게시판·오락실·게임이 함께 막혀요(첫 화면 그림과 안내만 보여요). 다시 켜는 것은 개발 서버에서 해요.', '운영 서버에서 회원·비회원 모두 나가게 되고, 게시판·오락실·게임을 아무도 쓸 수 없어요.'],
        ...(set.switchesReady ? [
          ['prod_boards', '게시판', '오락실을 뺀 모든 게시판·글·채팅방이 메뉴에서 사라지고 열리지 않아요. 첫 화면과 관리자 화면은 그대로예요.', '운영 서버에서 게시판·글·채팅방을 아무도 볼 수 없어요.'],
          ['prod_arcade', '오락실', '오락실 게시판·글과 게임이 메뉴에서 사라지고, 게임 주소로 바로 들어와도 열리지 않아요. 하던 판은 끊지 않고 다음에 열 때부터 막혀요.', '운영 서버에서 오락실 게시판과 게임을 아무도 열 수 없어요.'],
        ] : []),
      ];
      body = `<p class="admin-help">운영 서버(${esc(PROD_HOST)})에만 적용돼요. 개발 서버는 늘 모두 켜져 있어요.</p>
        <ul class="server-list">${switches.map(([key, label, help]) => `
          <li><div class="server-row">
            <button type="button" class="pub-switch" data-switch="${key}" role="switch" aria-checked="${set[key]}"><span class="pub-track" aria-hidden="true"><span class="pub-knob"></span></span><span class="pub-label">운영 서버 ${label}</span></button>
            <strong data-switch-state="${key}">${set[key] ? '켬' : '끔'}</strong></div>
            <p class="admin-help">끄면 ${help}</p></li>`).join('')}</ul>
        ${set.switchesReady ? '' : '<p class="admin-help">게시판·오락실 켬/끔은 DB 변경(R0043)이 적용된 뒤에 나와요.</p>'}
        ${set.updatedAt ? `<p class="admin-help">마지막으로 바꾼 때: ${esc(shortDate(set.updatedAt))}</p>` : ''}`;
      bind = () => {
        view.querySelectorAll('[data-switch]').forEach((btn) => btn.addEventListener('click', async () => {
          const [key, label, , warn] = switches.find(([k]) => k === btn.dataset.switch);
          const open = btn.getAttribute('aria-checked') !== 'true';
          const here = key === 'prod_login' && isProdSite() ? '\n지금 이 사이트가 운영 서버라 나도 바로 로그아웃돼요.' : '';
          if (!open && !confirm(`운영 서버 ${label}을 끌까요?\n${warn}${here}`)) return;
          try {
            await withBusy(btn, () => api.adminSetServerSwitch(key, open));
            toast(`운영 서버 ${label}을 ${open ? '켰어요' : '껐어요'}.`);
            prodCheckedAt = 0;
            render();
          } catch (err) { toast(err.message); }
        }));
      };
    }
  } else if (tab === 'home') {
    // 메인화면 관리 (R0037, 2026-12-20 사용자 요청): 그림을 올리고 하나를 골라 첫 화면·탑 영역·유리 사이드바 배경으로 (회원·로그인 전 모두)
    // 사진은 긴 쪽 2560px JPEG로 줄여 올리고, GIF는 움직임을 지키려고 줄이지 않고 그대로(10MB까지) — 사용자 결정
    const list = await api.adminHomeImages();
    if (!isCurrent()) return 'admin';
    if (!list.ready) {
      body = '<p class="admin-help">메인화면 관리는 DB 변경(R0037)이 적용된 뒤에 쓸 수 있어요.</p>';
    } else {
      const none = !list.items.some((x) => x.current);
      const size = (b) => (b ? (b >= 1048576 ? `${(b / 1048576).toFixed(1)}MB` : `${Math.round(b / 1024)}KB`) : '');
      const card = (x) => `
        <li class="home-img-card${x.current ? ' current' : ''}" data-home-id="${x.id}">
          <img src="${esc(x.url)}" alt="그림 크게 보기" loading="lazy" data-home-zoom>
          ${list.nameReady ? `<div class="home-img-title">${esc(x.name || '이름 없음')}${x.effect === 'snow' ? ' ❄' : ''}</div>
          <form class="home-img-edit" data-home-edit="${x.id}" hidden>
            <input class="input" name="name" maxlength="30" value="${esc(x.name)}" placeholder="그림 이름 (예: 겨울 산)" aria-label="그림 이름">
            <label class="home-img-snow"><input type="checkbox" name="snow"${x.effect === 'snow' ? ' checked' : ''}> ❄ 첫 화면에 눈 내림</label>
            <label class="btn btn-small home-img-replace" for="home-replace-${x.id}">🖼 그림 바꾸기</label>
            <input type="file" id="home-replace-${x.id}" name="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
            <span class="admin-help home-img-picked" aria-live="polite"></span>
            <button class="btn btn-small btn-primary" type="submit">저장</button>
            <button class="btn btn-small" type="button" data-home-edit-cancel>취소</button>
          </form>` : `<div class="home-img-title">${esc(x.name || '이름 없음')}</div>`}
          <div class="home-img-info">${x.mime === 'image/gif' ? '<span class="home-img-gif">GIF</span>' : ''}${x.width && x.height ? `${x.width}×${x.height}` : ''} ${esc(size(x.bytes))}</div>
          <div class="home-img-actions">${x.current ? '<span class="home-img-using">사용 중</span>' : `<button class="btn btn-small btn-primary" type="button" data-home-use="${x.id}">이 그림 쓰기</button>`}
            ${list.nameReady ? `<button class="btn btn-small" type="button" data-home-edit-open="${x.id}">수정</button>` : ''}
            <button class="btn btn-small btn-danger" type="button" data-home-del="${x.id}">삭제</button></div>
        </li>`;
      body = `
      <p class="admin-help">올린 그림 가운데 하나를 고르면 <strong>첫 화면 그림·위쪽 하늘 띠·사이드바 유리 배경</strong>이 그 그림으로 바뀌어요 (회원·로그인 전 모두). 사진은 긴 쪽 2560px로 줄여 올리고, <strong>GIF는 움직이도록 그대로</strong> 올려요(10MB까지, 크면 첫 화면이 느려질 수 있어요).</p>
      <div class="admin-add home-img-add">
        <label class="btn btn-primary" for="home-img-file">＋ 그림 올리기</label>
        <input type="file" id="home-img-file" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
        <span class="admin-help" id="home-img-status" role="status"></span>
      </div>
      <ul class="home-img-grid">
        <li class="home-img-card${none ? ' current' : ''}" data-home-id="default">
          <img src="img/beach_soft.gif" alt="그림 크게 보기" loading="lazy" data-home-zoom>
          <div class="home-img-title">여름 바다</div>
          <div class="home-img-info">사이트 기본 그림 · GIF<br><span class="admin-help">로그인 전에는 같은 그림의 멈춘 사진</span></div>
          <div class="home-img-actions">${none ? '<span class="home-img-using">사용 중</span>' : '<button class="btn btn-small" type="button" data-home-use="default">기본 그림 쓰기</button>'}</div>
        </li>
        ${list.items.map(card).join('')}
      </ul>`;
      bind = () => {
        const status = view.querySelector('#home-img-status');
        view.querySelector('#home-img-file').addEventListener('change', async (e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (!file) return;
          status.textContent = '올리는 중…';
          try {
            const { blob, meta } = await prepareHomeFile(file);
            await api.adminUploadHomeImage(blob, meta);
            toast('그림을 올렸어요. "이 그림 쓰기"를 누르면 첫 화면이 바뀌어요.');
            render();
          } catch (err) { status.textContent = ''; toast(err.message); }
        });
        // 이름·눈 내림 저장 (R0038)
        view.querySelector('.home-img-grid').addEventListener('submit', async (e) => {
          const form = e.target.closest('[data-home-edit]');
          if (!form) return;
          e.preventDefault();
          try {
            const id = Number(form.dataset.homeEdit);
            const input = { name: form.elements.name.value, effect: form.elements.snow.checked ? 'snow' : 'none' };
            const file = form.elements.file.files?.[0];
            await withBusy(form.querySelector('button[type="submit"]'), async () => {
              if (file) {
                const { blob, meta } = await prepareHomeFile(file);
                const wasCurrent = form.closest('.home-img-card').classList.contains('current');
                await api.adminReplaceHomeImage(id, blob, meta, { ...input, wasCurrent, nameReady: true });
              } else {
                await api.adminUpdateHomeImage(id, input);
              }
            });
            toast(file ? '그림을 바꿨어요.' : '그림 이름·효과를 저장했어요.');
            await applyHomeImage();
            if (file) render();
          } catch (err) { toast(err.message); }
        });
        view.querySelector('.home-img-grid').addEventListener('change', (e) => {
          const f = e.target.closest('input[name="file"]');
          if (f) f.form.querySelector('.home-img-picked').textContent = f.files?.[0] ? `${f.files[0].name} (저장하면 바뀌어요)` : '';
        });
        view.querySelector('.home-img-grid').addEventListener('click', async (e) => {
          // 그림을 누르면 전체 보기, 다시 누르면(또는 Esc) 원래 화면으로
          const zoom = e.target.closest('[data-home-zoom]');
          if (zoom) { openHomeImageFull(zoom.src); return; }
          const open = e.target.closest('[data-home-edit-open]');
          const cancel = e.target.closest('[data-home-edit-cancel]');
          if (open || cancel) {
            const card = e.target.closest('.home-img-card');
            const form = card.querySelector('.home-img-edit');
            form.hidden = !open;
            card.querySelector('[data-home-edit-open]').hidden = !!open;
            if (open) form.elements.name.focus();
            return;
          }
          const use = e.target.closest('[data-home-use]');
          const del = e.target.closest('[data-home-del]');
          if (!use && !del) return;
          try {
            if (use) {
              await withBusy(use, () => api.adminSetHomeImage(use.dataset.homeUse === 'default' ? null : Number(use.dataset.homeUse)));
              toast('첫 화면 그림을 바꿨어요.');
            } else {
              if (!confirm('이 그림을 지울까요? 쓰고 있던 그림이면 기본 그림으로 돌아가요.')) return;
              await withBusy(del, () => api.adminDeleteHomeImage(Number(del.dataset.homeDel)));
              toast('그림을 지웠어요.');
            }
            await applyHomeImage();
            render();
          } catch (err) { toast(err.message); }
        });
      };
    }
  } else {
    // 게시판 탭: 관리자는 비공개 게시판도 모두 보인다
    // 2026-12-04 사용자 지시 "게시판 관리 페이지는 수정 페이지가 별도로 … 리스트에서 아이디는 빼고 종류 아이콘에 게시판명·글 수·잠김 여부까지,
    // 수정·삭제 단추 / 수정을 누르면 하나의 게시판에 아이디 빼고 수정이 가능하고 그 화면에서 접근 가능한 회원 선택" (작업 로그 33장)
    //   목록: ⠿ 끌어서 옮기기(순서·상하위, 그대로) + 종류 아이콘·이름(트리 들여쓰기) + 글 수 + 🔒 + [수정] [삭제]
    //   수정 화면(#/admin?tab=boards&edit=<주소>): 이름·상위 게시판(R0008 뒤)·비공개·허용 회원(체크) — 주소(아이디)·종류는 바꿀 수 없다
    // 상위 칸(R0008)이 없다고 기억해 두었어도 이 탭을 열 때마다 다시 알아본다 (화면을 연 채 DB 변경을 적용해도 새로 고침 없이 하위로 넣기가 되게. 작업 로그 26장)
    await api.loadBoards({ recheck: true });
    if (!isCurrent()) return 'admin';
    const editSlug = params.get('edit') ?? params.get('members'); // 예전 주소(members=)도 수정 화면으로
    const editBoard = editSlug ? BOARDS.find((b) => b.slug === editSlug) : null;
    if (editSlug && !editBoard) throw new Error('게시판을 찾을 수 없어요. 게시판 목록에서 다시 골라 주세요.');
    const stats = await api.stats().catch(() => lastStats); // 글·방 수를 새로 받는다 (방금 옮기거나 지운 것이 맞게)
    if (!isCurrent()) return 'admin';
    const counts = stats?.boards ?? {};
    const roomCounts = stats?.rooms ?? {};
    const countOf = (b) => Number(b.kind === 'chat' ? roomCounts[b.slug] : counts[b.slug]) || 0;
    const ready = api.chatBoardsReady(); // DB에 게시판 종류(R0003)가 있는지
    const treeReady = api.boardTreeReady(); // DB에 게시판 상위 칸(R0008)이 있는지
    // 모아 보기 방식(R0010 뒤)에는 게시판 종류가 없다: 채팅·오락실은 "모음"(그 형식의 글을 모아 보는 곳), 나머지는 게시판
    const collections = api.collectionsReady();
    const kindOf = (b) => (b.slug === TRASH_BOARD ? { icon: TRASH_ICON, label: '휴지통' }
      : isCollectionBoard(b.slug) ? (b.slug === CHAT_BOARD ? { icon: CHAT_ICON, label: '채팅 모음' } : { icon: '<span class="board-icon" aria-hidden="true">🕹️</span>', label: '오락실 모음' })
        : b.kind === 'chat' ? { icon: CHAT_ICON, label: '채팅' }
          : (b.type ?? DEFAULT_BOARD_TYPE) !== DEFAULT_BOARD_TYPE ? { icon: `<span class="board-icon" aria-hidden="true">${boardTypeInfo(b.type).icon}</span>`, label: `${boardTypeInfo(b.type).label} 게시판` }
            : { icon: '<span class="board-icon" aria-hidden="true">📝</span>', label: '게시판' });
    const kindLabel = (b) => `${kindOf(b).icon} ${kindOf(b).label}`;
    const fixedPrivate = (b) => b.slug === NOTICE_BOARD || b.slug === TRASH_BOARD; // 늘 관리자 전용: 공개·허용 회원·삭제 불가
    const noDelete = (b) => fixedPrivate(b) || isCollectionBoard(b.slug); // 채팅·오락실 모음도 지울 수 없다
    const countText = (b) => (b.kind === 'chat' ? `방 ${countOf(b)}` : `글 ${countOf(b)}`);
    // 게시판 종류 고르기 (R0012 뒤, 설계 docs/12.board-types/design.md). prefix: 칸 id 앞부분, current: 지금 종류, docsPath: 지금 문서 폴더
    // lockReason: 일반 말고는 고를 수 없는 까닭 (글이 있음 등). 공지사항·휴지통·채팅·오락실은 고르기 대신 안내
    const typesReady = api.boardTypesReady();
    const typePicker = (prefix, { current = DEFAULT_BOARD_TYPE, docsPath = '', lockReason = '', fixedSlug = false } = {}) => {
      if (!typesReady) return `<p class="admin-help" id="${prefix}-types-later">게시판 종류(일반·폴더·종합·문서)는 DB 변경(R0012)이 적용된 뒤에 고를 수 있어요. 지금은 모두 일반 게시판이에요.</p>`;
      if (fixedSlug) return `<p class="admin-help" id="${prefix}-type-fixed">이 게시판은 늘 <strong>일반</strong> 게시판이에요 (공지사항·휴지통·채팅·오락실은 종류를 바꿀 수 없어요).</p>`;
      return `
        <fieldset class="kind-choice board-type-choice" id="${prefix}-types">
          <legend>게시판 종류</legend>
          ${BOARD_TYPES.filter((t) => t.value !== 'calendar' || api.calendarReady() || current === 'calendar').map((t) => {
            // 글이 있는 게시판도 문서·캘린더로는 바꿀 수 있다 (문서 게시판도 글을 받음 R0030, 캘린더도 글 = 일정 R0032. 일정 정보는 종류를 바꿔도 남는다)
            const off = !['normal', 'docs', 'calendar'].includes(t.value) && t.value !== current && Boolean(lockReason);
            return `<label class="kind-option${off ? ' disabled' : ''}"><input type="radio" name="type" value="${t.value}"${t.value === current ? ' checked' : ''}${off ? ' disabled' : ''}>
              <span><strong><span class="board-icon" aria-hidden="true">${t.icon}</span> ${esc(t.label)}</strong><small>${esc(t.hint)}</small></span></label>`;
          }).join('')}
          ${lockReason ? `<p class="admin-help" id="${prefix}-type-lock">${esc(lockReason)}</p>` : ''}
        </fieldset>
        <div class="field docs-path-field" id="${prefix}-docs"${current === 'docs' ? '' : ' hidden'}>
          <label for="${prefix}-docs-path">문서 폴더 <span class="hint">Docs 아래 폴더 (비우면 Docs 바로 아래)</span></label>
          <div class="admin-add"><span class="docs-base">Docs/</span><input class="input" id="${prefix}-docs-path" name="docsPath" value="${esc(docsPath ?? '')}" maxlength="200" placeholder="예: Apt">
            <button class="btn" type="button" id="${prefix}-docs-browse">폴더 고르기</button></div>
          <div class="docs-picker" id="${prefix}-docs-picker" hidden></div>
        </div>`;
    };
    // 종류 고르기 동작: 문서를 고르면 폴더 칸을 보이고, "폴더 고르기"는 Docs 아래 폴더를 보여 준다
    const bindTypePicker = (root, prefix) => {
      const docsBox = root.querySelector(`#${prefix}-docs`);
      if (!docsBox) return;
      root.querySelectorAll(`#${prefix}-types [name=type]`).forEach((r) => r.addEventListener('change', () => { docsBox.hidden = r.value !== 'docs' || !r.checked; }));
      const input = root.querySelector(`#${prefix}-docs-path`);
      root.querySelector(`#${prefix}-docs-browse`).addEventListener('click', () => openDocsPicker(root.querySelector(`#${prefix}-docs-picker`), {
        start: input.value, onPick: (path) => { input.value = path; input.focus(); },
      }));
    };

    // 게시판 삭제 (목록·수정 화면 같은 동작)
    const deleteBoard = async (board, btn) => {
      const count = countOf(board);
      const what = board.kind === 'chat' ? '채팅방' : '글';
      let moveTo = null;
      if (count > 0) {
        const choice = await askBoardDelete(board, count);
        if (!choice) return false;
        moveTo = choice.moveTo;
      } else if (!confirm(`'${board.name}' 게시판을 지울까요?`)) {
        return false;
      }
      try {
        const n = await withBusy(btn, () => api.adminDeleteBoard(board.slug, moveTo));
        toast(count ? `게시판을 지웠어요. ${what} ${n}개를 ${moveTo ? '옮겼어요' : board.kind !== 'chat' && api.trashReady() ? '휴지통으로 보냈어요' : '함께 지웠어요'}.` : '게시판을 지웠어요.');
        return true;
      } catch (err) { toast(err.message); return false; }
    };

    if (editBoard) {
      // ── 게시판 수정 화면 ──
      const b = editBoard;
      const fixed = fixedPrivate(b);
      const [allowed, allMembers] = fixed ? [[], []] : await Promise.all([api.adminListBoardMembers(b.slug), api.adminListMembers()]);
      if (!isCurrent()) return 'admin';
      const allowedIds = new Set(allowed.map((m) => m.user_id));
      // 회원 고르기 목록: 이미 허용된 회원이 위로, 그다음 닉네임 순 (관리자는 늘 볼 수 있어 따로 표시)
      const members = [...allMembers].sort((x, y) => (allowedIds.has(y.id) - allowedIds.has(x.id)) || String(x.name).localeCompare(String(y.name), 'ko'));
      // 상위 게시판: R0008 뒤에만. 자기·자기 하위·휴지통 아래와 3단계를 넘는 자리는 뺀다 (서버 규칙과 같다)
      const parents = treeReady ? parentChoices(BOARDS, b.slug) : [];
      const parentPicker = treeReady ? `
          <div class="field">
            <label for="be-parent">상위 게시판 <span class="hint">바꾸면 그 게시판 하위의 맨 뒤로 가요. 순서는 목록에서 끌어서 바꿔요</span></label>
            <select class="input" id="be-parent" name="parent">
              <option value=""${b.parent ? '' : ' selected'}>(최상위)</option>
              ${parents.map((slug) => { const p = BOARDS.find((x) => x.slug === slug); return `<option value="${esc(slug)}"${b.parent === slug ? ' selected' : ''}>${'　'.repeat(Math.max(0, p.depth - 1))}${esc(p.name)}</option>`; }).join('')}
            </select>
          </div>` : '';
      const memberPicker = fixed
        ? '<p class="admin-help" id="be-members-fixed">이 게시판은 관리자만 보고 쓰는 게시판이라 허용 회원을 둘 수 없어요.</p>'
        : `
          <fieldset class="field board-members" id="be-members"${b.isPrivate ? '' : ' hidden'}>
            <legend>접근할 수 있는 회원 <span class="hint" id="be-members-count"></span></legend>
            <p class="admin-help">체크한 회원과 관리자만 이 게시판을 보고 쓸 수 있어요.</p>
            ${members.length > 8 ? '<input class="input board-members-filter" id="be-members-filter" type="search" placeholder="닉네임·이메일로 찾기" aria-label="회원 찾기">' : ''}
            <ul class="board-members-list" id="be-members-list">
              ${members.map((m) => `<li data-member-text="${esc(`${m.name} ${m.email}`.toLowerCase())}"><label><input type="checkbox" name="member" value="${esc(m.id)}"${allowedIds.has(m.id) ? ' checked' : ''}> <span class="member-nick">${esc(m.name)}</span> <small>${esc(m.email)}</small>${m.is_admin ? '<span class="tag-admin">관리자</span>' : ''}</label></li>`).join('') || '<li class="empty">회원이 없어요.</li>'}
            </ul>
          </fieldset>`;
      body = `
        <a class="post-board" href="#/admin?tab=boards" id="be-back">‹ 게시판 목록</a>
        <form class="form-grid board-edit" id="board-edit-form" novalidate data-board="${esc(b.slug)}">
          <h2 class="board-create-title">게시판 수정: ${esc(b.name)}</h2>
          <div class="field board-slug-field">
            <label for="be-slug">게시판 아이디(주소) <span class="hint">만든 뒤에는 바꿀 수 없어요</span></label>
            <div class="admin-add"><input class="input" id="be-slug" value="${esc(b.slug)}" readonly aria-readonly="true">
              <a class="btn btn-small" href="${boardHref(b.slug)}" id="be-open">게시판 열기 ›</a></div>
          </div>
          <p class="board-edit-fixed"><span class="board-kind">${kindLabel(b)}</span> · ${esc(countText(b))}${b.depth > 1 ? ` · 상위 ${esc(boardName(b.parent))}` : ''}</p>
          <div class="field">
            <label for="be-name">게시판 이름</label>
            <input class="input" id="be-name" name="name" value="${esc(b.name)}" maxlength="${LIMITS.boardName}" required>
          </div>
          ${b.kind === 'chat' ? '' : typePicker('be', {
            current: b.type ?? DEFAULT_BOARD_TYPE, docsPath: b.docsPath ?? '',
            fixedSlug: FIXED_NORMAL_BOARDS.includes(b.slug),
            lockReason: countOf(b) > 0 && ['normal', 'docs', 'calendar'].includes(b.type ?? DEFAULT_BOARD_TYPE) ? `글이 ${countOf(b)}개 있어 일반·문서${api.calendarReady() ? '·캘린더' : ''}로만 둘 수 있어요. 폴더·종합으로 바꾸려면 글을 다른 게시판으로 옮기거나 지워 주세요.` : '',
          })}
          ${parentPicker}
          ${api.postSortReady() && (b.type ?? DEFAULT_BOARD_TYPE) === DEFAULT_BOARD_TYPE && b.kind !== 'chat' && !isCollectionBoard(b.slug) ? `<div class="field">
            <label for="be-sort">글 순서</label>
            <select class="input" id="be-sort">${POST_SORTS.map((o) => `<option value="${o.value}"${(b.postSort ?? DEFAULT_POST_SORT) === o.value ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
          </div>` : ''}
          ${api.listStyleReady() && (b.type ?? DEFAULT_BOARD_TYPE) === DEFAULT_BOARD_TYPE && b.kind !== 'chat' && !isCollectionBoard(b.slug) ? `<div class="field">
            <label for="be-list-style">목록 모양 <span class="hint">리스트형: 줄마다 제목·작은 사진 · 인스타형: 글마다 큰 사진 넘기기 칸과 본문 앞부분</span></label>
            <select class="input" id="be-list-style">${LIST_STYLES.map((o) => `<option value="${o.value}"${(b.listStyle ?? DEFAULT_LIST_STYLE) === o.value ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>
          </div>` : ''}
          <div class="field">
            <label class="check-line"><input type="checkbox" id="be-private" name="private"${b.isPrivate ? ' checked' : ''}${fixed ? ' disabled' : ''}> 🔒 비공개 <span class="hint">${fixed ? '늘 관리자 전용이라 바꿀 수 없어요' : '허용한 회원과 관리자만 보고 쓸 수 있어요'}</span></label>
          </div>
          ${memberPicker}
          <p class="error" id="be-error"></p>
          <div class="post-actions">
            <div><a class="btn" href="#/admin?tab=boards">취소</a></div>
            <div>
              ${noDelete(b) ? '' : '<button class="btn btn-danger" type="button" id="be-delete">게시판 삭제</button>'}
              <button class="btn btn-primary" type="submit" id="be-save">저장</button>
            </div>
          </div>
        </form>`;
      bind = () => {
        const form = view.querySelector('#board-edit-form');
        bindTypePicker(form, 'be');
        const priv = form.querySelector('#be-private');
        const box = form.querySelector('#be-members');
        const countEl = form.querySelector('#be-members-count');
        const showCount = () => { if (countEl) countEl.textContent = `(${form.querySelectorAll('[name=member]:checked').length}명 선택)`; };
        showCount();
        priv.addEventListener('change', () => { if (box) box.hidden = !priv.checked; });
        box?.addEventListener('change', showCount);
        form.querySelector('#be-members-filter')?.addEventListener('input', (e) => {
          const q = e.currentTarget.value.trim().toLowerCase();
          form.querySelectorAll('[data-member-text]').forEach((li) => { li.hidden = Boolean(q) && !li.dataset.memberText.includes(q); });
        });
        form.querySelector('#be-delete')?.addEventListener('click', async (e) => {
          if (await deleteBoard(b, e.currentTarget)) location.hash = '#/admin?tab=boards';
        });
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const errorEl = form.querySelector('#be-error');
          errorEl.textContent = '';
          const name = form.querySelector('#be-name').value;
          const isPrivate = fixed ? b.isPrivate : priv.checked;
          const parentSel = form.querySelector('#be-parent');
          const parent = parentSel ? parentSel.value || null : b.parent ?? null;
          const picked = new Set([...form.querySelectorAll('[name=member]:checked')].map((c) => c.value));
          const typeInput = form.querySelector('#be-types [name=type]:checked');
          const newType = typeInput ? typeInput.value : (b.type ?? DEFAULT_BOARD_TYPE);
          const newDocs = newType === 'docs' ? form.querySelector('#be-docs-path').value : null;
          const sortSel = form.querySelector('#be-sort');
          const styleSel = form.querySelector('#be-list-style');
          try {
            await withBusy(form.querySelector('#be-save'), async () => {
              if (name.trim() !== b.name) await api.adminUpdateBoard(b.slug, { name, sort: b.sort }); // 순서는 목록에서 끌어서
              if (typeInput && (newType !== (b.type ?? DEFAULT_BOARD_TYPE) || (newType === 'docs' && (newDocs ?? '').trim().replace(/^\/+|\/+$/g, '') !== (b.docsPath ?? '')))) {
                await api.adminSetBoardType(b.slug, { type: newType, docsPath: newDocs });
              }
              if (sortSel && sortSel.value !== (b.postSort ?? DEFAULT_POST_SORT)) await api.adminSetBoardSort(b.slug, sortSel.value);
              if (styleSel && styleSel.value !== (b.listStyle ?? DEFAULT_LIST_STYLE)) await api.adminSetBoardListStyle(b.slug, styleSel.value);
              if (!fixed && isPrivate !== b.isPrivate) await api.adminSetBoardPrivate(b.slug, isPrivate);
              if (parentSel && (parent ?? null) !== (b.parent ?? null)) await api.adminMoveBoard(b.slug, { parent, position: null });
              // 허용 회원은 비공개일 때만 맞춘다 (공개로 바꾸면 고른 회원은 그대로 두어 다시 비공개로 하면 이어진다)
              if (!fixed && isPrivate) {
                for (const id of picked) if (!allowedIds.has(id)) await api.adminAddBoardMember(b.slug, id);
                for (const id of allowedIds) if (!picked.has(id)) await api.adminRemoveBoardMember(b.slug, id);
              }
            });
            toast('게시판을 저장했어요.');
            location.hash = '#/admin?tab=boards';
          } catch (err) {
            errorEl.textContent = err.message;
            await api.loadBoards().catch(() => {});
          }
        });
      };
    } else {
      await api.roomCounts(chatGuest()).catch(() => null); // 서식 채팅(R0004)이 적용됐는지 알아본다
      if (!isCurrent()) return 'admin';
      const chatRich = api.chatRichReady();
      body = `
      <p class="admin-help board-move-help"><strong>줄을 꾹 눌러 끌면 게시판을 옮길 수 있어요</strong> (왼쪽 ⠿ 손잡이는 바로 끌 수 있어요). ${treeReady ? '위아래로 끌어 순서를 바꾸고, <strong>줄 가운데에 놓거나 오른쪽으로 밀면 하위</strong>가 돼요 (3단계까지). 왼쪽 메뉴가 그대로 트리로 보여요.' : '위아래로 끌어 순서를 바꿔요. 상하위 관계(메뉴 트리)는 DB 변경(R0008)이 적용된 뒤에 쓸 수 있어요.'} 키보드: 손잡이에서 Alt+↑↓${treeReady ? ' (순서), Alt+→ (하위로), Alt+← (위 단계로)' : ''}. 이름·비공개·접근할 수 있는 회원은 <strong>수정</strong>을 눌러 바꿔요.</p>
      <p class="sr-only" id="board-drag-live" aria-live="polite"></p>
      <p class="admin-help">${collections ? '<strong>게시판에는 종류가 없고 글마다 형식</strong>(게시글-댓글·게시글-채팅·게시글-없음·채팅·오락실)이 있어요. 💬 채팅과 🕹️ 오락실은 모든 게시판의 그 형식 글을 모아 보는 곳이라 지울 수 없어요.' : '게시판 종류(게시판·채팅)는 만든 뒤에 바꿀 수 없어요. 💬 채팅 게시판에 들어가면 글 대신 채팅방 목록이 나와요.'} 🔒 비공개 게시판은 허용한 회원과 관리자만 보고 쓸 수 있어요. <strong>공지사항은 관리자만 보고 쓰는 게시판</strong>이라 지우거나 공개로 바꿀 수 없고 허용 회원도 둘 수 없어요.${hasTrashBoard() ? ' 🗑 <strong>휴지통</strong>은 삭제한 글이 모이는 관리자 전용 게시판이라 지우거나 공개로 바꿀 수 없어요. 다른 게시판처럼 끌어서 옮길 수 있고, 어디에 두어도 관리자에게만 보여요. 휴지통 아래에는 게시판을 둘 수 없어요.' : ''}</p>
      <div class="admin-scroll"><table class="admin-table board-table">
        <thead><tr><th class="drag-col"><span class="sr-only">옮기기</span></th><th>게시판</th><th class="num">글 수</th><th>잠김</th><th></th></tr></thead>
        <tbody>${BOARDS.map((b) => `
          <tr data-board="${esc(b.slug)}" data-depth="${b.depth}" data-parent="${esc(b.parent ?? '')}" class="depth-${b.depth}">
            <td class="drag-col"><button type="button" class="drag-handle" data-handle="${esc(b.slug)}" aria-label="${esc(b.name)} 게시판 옮기기 (끌거나 Alt+화살표)" title="끌어서 옮기기 (키보드: Alt+화살표)"><span aria-hidden="true">⠿</span></button></td>
            <td class="board-name-cell"><span class="tree-indent">${b.depth > 1 ? '<span class="tree-mark" aria-hidden="true">└</span>' : ''}${BOARDS.some((c) => c.parent === b.slug) ? `<button type="button" class="tree-toggle" data-tree-toggle="${esc(b.slug)}" aria-expanded="true" aria-label="${esc(b.name)} 하위 게시판 접기" title="하위 게시판 접기">▾</button>` : '<span class="tree-toggle-space" aria-hidden="true"></span>'}<span class="board-kind" title="${esc(kindOf(b).label)}">${kindOf(b).icon}<span class="sr-only">${esc(kindOf(b).label)}</span></span><span class="board-name-text">${esc(b.name)}</span></span>${b.depth > 1 ? `<span class="sr-only"> (${b.depth}단계, 상위 ${esc(boardName(b.parent))})</span>` : ''}</td>
            <td class="num nowrap board-count">${esc(countText(b))}</td>
            <td class="nowrap board-lock">${b.isPrivate ? '<span title="비공개">🔒<span class="sr-only">비공개</span></span>' : '<span class="sr-only">공개</span>'}</td>
            <td><div class="actions">
              <a class="btn btn-small" href="#/admin?tab=boards&edit=${encodeURIComponent(b.slug)}" data-edit-board>수정</a>
              ${noDelete(b) ? '' : '<button class="btn btn-small btn-danger" type="button" data-delete-board>삭제</button>'}
            </div></td>
          </tr>`).join('')}
        </tbody>
      </table></div>
      <form class="board-create" id="board-add-form" novalidate>
        <h2 class="board-create-title">새 게시판 만들기</h2>
        ${collections ? '' : `<fieldset class="kind-choice">
          <legend>종류</legend>
          <label class="kind-option"><input type="radio" name="kind" value="board" checked>
            <span><strong><span class="board-icon" aria-hidden="true">📝</span> 게시판</strong><small>지금처럼 글을 쓰고 댓글을 달아요</small></span></label>
          <label class="kind-option${ready ? '' : ' disabled'}"><input type="radio" name="kind" value="chat" ${ready ? '' : 'disabled'}>
            <span><strong>${CHAT_ICON} 채팅</strong><small>${ready ? '들어가면 채팅방 목록이 나오고 방에서 대화해요' : 'DB 변경(R0003)이 적용된 뒤에 만들 수 있어요'}</small></span></label>
        </fieldset>`}
        ${typePicker('bc')}
        <div class="admin-add">
          <input class="input" name="slug" placeholder="주소 (예: photo)" maxlength="20" aria-label="새 게시판 주소">
          <input class="input" name="name" placeholder="이름 (예: 사진게시판)" maxlength="${LIMITS.boardName}" aria-label="새 게시판 이름">
          <button class="btn btn-primary" type="submit">게시판 만들기</button>
        </div>
        <p class="admin-help">주소(영문)는 만든 뒤에 바꿀 수 없어요. ${collections ? '어느 게시판에나 네 가지 형식의 글을 쓸 수 있어요.' : '종류는 만든 뒤에 바꿀 수 없어요.'}</p>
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
        // 상위 게시판 줄을 누르거나 ▾/▸ 단추로 하위 게시판 줄을 접고 편다 (2026-12-20 사용자 요청). 접은 것은 이 기기에 기억
        const TREE_KEY = 'ttt-admin-board-closed';
        let treeClosed;
        try { treeClosed = new Set(JSON.parse(localStorage.getItem(TREE_KEY) || '[]')); } catch { treeClosed = new Set(); }
        const table = view.querySelector('.board-table');
        const applyTree = () => {
          for (const tr of table.querySelectorAll('tr[data-board]')) {
            tr.hidden = ancestorsOf(BOARDS, tr.dataset.board).some((a) => treeClosed.has(a));
            const btn = tr.querySelector('[data-tree-toggle]');
            if (!btn) continue;
            const closed = treeClosed.has(tr.dataset.board);
            btn.textContent = closed ? '▸' : '▾';
            btn.setAttribute('aria-expanded', String(!closed));
            btn.title = closed ? '하위 게시판 펼치기' : '하위 게시판 접기';
            btn.setAttribute('aria-label', `${rowBoard(btn)?.name ?? ''} 하위 게시판 ${closed ? '펼치기' : '접기'}`);
            tr.classList.toggle('tree-closed', closed);
          }
        };
        const toggleTree = (slug) => {
          if (treeClosed.has(slug)) treeClosed.delete(slug); else treeClosed.add(slug);
          try { localStorage.setItem(TREE_KEY, JSON.stringify([...treeClosed])); } catch { /* 무시 */ }
          applyTree();
        };
        applyTree();
        table.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-tree-toggle]');
          if (btn) { e.preventDefault(); toggleTree(btn.dataset.treeToggle); return; }
          // 상위 게시판 줄의 이름 칸을 눌러도 접고 편다 (단추·링크가 아닌 곳)
          // (줄 끌기가 누름을 표로 모아 받아 e.target이 표가 될 수 있어, 누른 자리의 요소로 찾는다)
          const at = e.target === table ? document.elementFromPoint(e.clientX, e.clientY) : e.target;
          const cell = at?.closest?.('.board-name-cell');
          const toggle = cell?.querySelector('[data-tree-toggle]');
          if (toggle && !at.closest('a, button')) toggleTree(toggle.dataset.treeToggle);
        });
        // 줄을 꾹 눌러 끌어서 순서·상하위 바꾸기 (js/board-drag.js). 상위 칸이 없는 DB(R0008 전)에서는 순서만
        const live = view.querySelector('#board-drag-live');
        adminCleanup = enableBoardDrag({
          table: view.querySelector('.admin-table'),
          wrap: view.querySelector('.admin-scroll'),
          getFlat: () => BOARDS,
          maxDepth: treeReady ? 3 : 1,
          announce: (text) => { if (live) live.textContent = text; },
          onNotice: (text) => toast(text), // 하위로 넣으려 했는데 DB 변경(R0008) 전이라 순서만 바뀔 때 (작업 로그 26장)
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
        view.querySelectorAll('[data-delete-board]').forEach((btn) => btn.addEventListener('click', async () => {
          if (await deleteBoard(rowBoard(btn), btn)) render();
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
        bindTypePicker(view.querySelector('#board-add-form'), 'bc');
        view.querySelector('#board-add-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget));
          try {
            await withBusy(e.currentTarget.querySelector('button[type=submit]'), () => api.adminCreateBoard(f));
            toast(f.kind === 'chat' && !collections ? '채팅 게시판을 만들었어요.' : '게시판을 만들었어요.');
            render();
          } catch (err) { toast(err.message); }
        });
      };
    }
  }

  // 제목 오른쪽 Chat Api 단추는 없앴다 (2026-12-20 사용자 요청). Claude Chat 채팅방 이름 줄의 단추는 그대로
  view.innerHTML = `<div class="write-head admin-head"><h1 class="write-title">⚙️ 관리자</h1></div>${tabs}${body}`;
  bind();
  document.title = '관리자 - J-Board';
  return 'admin';
}

// "🤖 Chat Api" 단추 모양 (Claude Chat 채팅방 이름 오른쪽 끝. 관리자 화면 제목 오른쪽 단추는 2026-12-20 없앰)
const routineMdHtml = () => `<div class="routine-md"><button type="button" class="btn btn-small" id="routine-md-btn">🤖 Chat Api</button>
      <span class="routine-md-result" id="routine-md-result" role="status" aria-live="polite"></span></div>`;

// Claude Chat 방(DOCS_CHAT_ID)의 머리 줄 오른쪽 끝에 관리자에게만 "🤖 Chat Api" 단추 (작업 로그 66·67장)
// 방 33은 채팅 글에 붙은 방이라 #/room/33은 글 화면(renderChatPost)으로 넘어간다 → 두 화면 모두 이것을 넘긴다
function claudeChatExtra(roomId, isCurrent) {
  if (Number(roomId) !== DOCS_CHAT_ID) return null;
  return ({ slot, user }) => {
    if (!user?.isAdmin) return;
    slot.innerHTML = routineMdHtml();
    bindRoutineMd(slot, isCurrent);
  };
}

// "🤖 Chat Api"(CHAT 루틴): 확인 → 함수 호출 → 결과(세션 링크·기다릴 시간·오류)를 단추 옆에
function bindRoutineMd(root, isCurrent) {
  const btn = root.querySelector('#routine-md-btn');
  const out = root.querySelector('#routine-md-result');
  if (!btn || !out) return;
  btn.addEventListener('click', async () => {
    if (!confirm('Chat Api를 실행할까요?')) return;
    btn.disabled = true;
    out.className = 'routine-md-result';
    out.textContent = '실행 요청 중…';
    let waitSeconds = 0;
    try {
      const { sessionUrl } = await api.adminFireRoutine('CHAT');
      if (!isCurrent()) return;
      out.classList.add('ok');
      out.innerHTML = `실행했어요.${sessionUrl ? ` <a href="${esc(sessionUrl)}" target="_blank" rel="noopener noreferrer">세션 열기</a>` : ''}`;
      toast('Chat Api를 실행했어요.');
      waitSeconds = 60; // 서버가 1분에 한 번만 받는다
    } catch (err) {
      if (!isCurrent()) return;
      out.classList.add('error');
      out.textContent = err.message;
      waitSeconds = err.waitSeconds ?? 0;
    }
    if (!waitSeconds) { btn.disabled = false; return; }
    setTimeout(() => { if (btn.isConnected) btn.disabled = false; }, waitSeconds * 1000);
  });
}

// 옛 채팅 주소를 새 주소로 (바꿀 것이 없으면 null)
function legacyChatRedirect(name, arg) {
  if (name !== 'chat') return null;
  if (arg) return `#/room/${encodeURIComponent(arg)}`;
  if (api.collectionsReady()) return isCollectionBoard(CHAT_BOARD) ? boardHref(CHAT_BOARD) : '#/'; // 모아 보기 방식: 채팅 모음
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
  const todayPromise = loadToday().catch(() => null);
  const stats = await api.stats();
  stats.today = await todayPromise;
  // 모아 보기 방식(R0010 뒤): 채팅·오락실 게시판 숫자 = 모아 보는 수
  if (api.collectionsReady()) stats.collections = await api.collectionCounts(chatGuest());
  if (api.chatBoardsReady()) {
    const counts = await api.roomCounts(chatGuest()).catch(() => null);
    if (counts) stats.rooms = counts;
  }
  return stats;
}
// 메뉴 숫자 = 오늘(한국 시간) 새 글 수, 캘린더는 오늘 일정 수 (2026-12-20 사용자 요청). DB 변경 없이 오늘 글·일정을 읽어 센다
async function loadToday() {
  if (document.body.hasAttribute('data-anon')) return null;
  const today = kstToday();
  const out = todayFromPosts(await api.todayPosts(kstIso(today)), { trash: TRASH_BOARD });
  out.calendars = {};
  const cals = BOARDS.filter((b) => (b.type ?? DEFAULT_BOARD_TYPE) === 'calendar').map((b) => b.slug);
  if (cals.length && api.calendarReady()) {
    const events = await api.listEvents({ boards: cals, from: today, to: today }).catch(() => []);
    for (const o of eventsOnDay(expandEvents(events, today, today), today)) {
      const slug = o.ev.post?.board;
      if (slug) out.calendars[slug] = (out.calendars[slug] ?? 0) + 1;
    }
  }
  return out;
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

  // 문서 전체 화면이 열린 채 다른 화면으로 가면 닫는다 (앱 틀이 가려진 채 남지 않게)
  closeDocFullscreen({ fromRoute: true });
  closeReader(); // 읽어 주던 화면을 떠나면 소리를 멈춘다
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

  // 화면 이름 (CSS가 쓴다, J-Board 버전 2): home = 첫 화면(메인 그림이 화면 가득), room = 채팅방(휴대폰에서 대화만 화면 가득), 그 밖 = 주소 이름
  const home = name === 'board' && arg === undefined;
  // 첫 화면에서 검색하면(#/?q=) 그림 화면이 아니라 전체 게시판 검색 결과 목록을 보인다 (2026-12-20 사용자 신고 "메인 화면에서 검색하면 변화 없음")
  const homeHero = home && !params.get('q') && !params.get('page');
  document.body.dataset.screen = homeHero ? 'home' : name === 'room' ? 'room' : home ? 'board' : name;
  document.body.classList.remove('menu-hide');
  closeDrawer(); // 휴대폰 사이드바 서랍은 화면을 옮기면 닫는다
  // 화면 전환 중 표시 (이전 화면이 남아 있으면 잠깐 흐리게)
  view.setAttribute('aria-busy', 'true');
  // 로그인하지 않은 사람(비로그인·비회원 이름만 정한 사람)은 메인 그림 외에는 아무것도 못 본다 (2026-12-17 사용자 요청, 작업 로그 106장)
  // body[data-anon]이 있으면 CSS가 게시판 메뉴·"게시판 보기"를 숨긴다. 로그인·회원가입 화면만 열려 있고, 다른 주소는 회원 로그인으로 보낸다
  await checkProdSettings(name === 'login' || name === 'signup');
  await leaveIfLoginClosed();
  const me = await api.currentUser().catch(() => null);
  if (!isCurrent()) return;
  // window.__tttAllowAnon: 화면 시험이 비로그인 막기를 끄는 스위치 (window.__tttChatAutoFit처럼 시험 전용)
  const gate = !me && !window.__tttAllowAnon;
  document.body.toggleAttribute('data-anon', gate);
  const closed = closedText(name, arg, params);
  if (gate && !closed && !home && name !== 'login' && name !== 'signup' && name !== 'post' && !(name === 'board' && arg === ARCADE_BOARD && hasArcadeBoard())) {
    view.removeAttribute('aria-busy');
    location.replace(memberLoginHref(location.hash || '#/'));
    return;
  }

  renderSidebar(lastStats, name === 'board' ? arg ?? 'all' : name === 'chat' || name === 'admin' ? name : name === 'room' ? '' : 'all');
  const statsPromise = loadStats().then((s) => (lastStats = s)).catch(() => lastStats);
  const userPromise = api.currentUser().catch(() => null);

  let active = 'all';
  try {
    if (closed) view.innerHTML = closedHtml(closed);
    else if (name === 'post') active = await renderPost(arg, isCurrent);
    else if (name === 'write') active = await renderForm({ board: params.get('board') }, isCurrent);
    else if (name === 'edit') active = await renderForm({ editId: arg }, isCurrent);
    else if (name === 'login') active = await renderLogin(params, isCurrent);
    else if (name === 'signup') active = await renderSignup(params, isCurrent);
    else if (name === 'account') active = await renderAccount(isCurrent);
    else if (name === 'room') active = await renderChatRoom(arg, isCurrent);
    else if (name === PRIVATE_ROUTE) {
      // 비공개 문서 읽기: 돌아갈 곳은 그 껍데기가 있는 문서 게시판
      const folder = PRIVATE_SHELL.split('/')[0];
      const from = BOARDS.find((b) => b.docsPath?.replace(/\/+$/, '') === folder);
      active = from?.slug ?? 'all';
      await renderPrivateDocs({ view, params, api, isCurrent, back: from ? { href: boardHref(from.slug), name: from.name } : null });
    }
    else if (name === 'chat') active = await renderChatList(isCurrent); // 예전 방식(R0003 전)의 방 목록
    else if (name === 'admin') active = await renderAdmin(params, isCurrent);
    else if (home && (!me || (!params.get('q') && !params.get('page')))) active = renderHome();
    else active = await renderList(name === 'board' ? arg ?? 'all' : 'all', params, isCurrent, { home });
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
  const navUser = await userPromise;
  // 회원 로그인 상태면 움직이는 메인 그림(GIF), 비회원·비로그인은 정지 그림 (CSS `body[data-member]`, 2026-12-16 사용자 요청)
  if (navUser) document.body.dataset.member = '1'; else delete document.body.dataset.member;
  updateGlassInk(); // 회원·비회원 그림이 달라 유리 글씨색을 다시 고른다
  renderAuthNav(navUser);
  renderSidebar(await statsPromise, active);
  syncTopSearch(params);
  refreshHomeSnow(); // 첫 화면으로 오면 눈 내림을 다시 깨운다 (다른 화면에서는 멈춰 있음)
  if (isCurrent()) window.scrollTo(0, takeDocScroll()); // 문서를 보고 돌아온 목록은 보던 위치
}

// 첫 화면(메인) 그림 (R0037, 2026-12-20 사용자 요청 "메인화면 관리"): 관리자가 고른 그림을 회원·로그인 전 모두에게
// <html class="custom-home"> + --home-image → CSS가 첫 화면·탑 영역·채팅방 띠·유리 사이드바 배경에 쓴다. 고른 것이 없으면 사이트 기본 그림(회원은 움직이는 GIF)
// 새로 고칠 때 기본 그림이 잠깐 보이지 않게 마지막 주소를 이 기기에 기억해 먼저 쓴다
const HOME_IMAGE_KEY = 'jb-home-image';
const HOME_EFFECT_KEY = 'jb-home-effect';
// 메인화면 관리: 고른 파일을 올릴 모양으로 (GIF는 그대로, 사진은 긴 쪽 2560px JPEG로 줄임)
async function prepareHomeFile(file) {
  const isGif = file.type === 'image/gif' || /\.gif$/i.test(file.name);
  if (isGif) return { blob: file, meta: { mime: 'image/gif', ...(await imageSize(file)) } };
  const { prepareImage, IMAGE_RULES } = await import('./image-upload.js');
  const ready = await prepareImage(file, { ...IMAGE_RULES, maxSide: 2560, maxBytes: 10 * 1024 * 1024 });
  return { blob: ready.blob, meta: { mime: 'image/jpeg', width: ready.width, height: ready.height } };
}

// 메인화면 관리: 그림 전체 보기 (누르면 닫힘, Esc로도)
function openHomeImageFull(src) {
  const box = document.createElement('div');
  box.className = 'home-img-full';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', '그림 전체 보기 (누르면 닫혀요)');
  const img = document.createElement('img');
  img.src = src; img.alt = '';
  box.append(img);
  const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  box.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.append(box);
}

function setHomeImage(url, effect = 'none') {
  const root = document.documentElement;
  setHomeSnow(Boolean(url) && effect === 'snow'); // 고른 그림이 "눈 내림"이면 첫 화면에 눈 (R0038)
  try { if (url && effect === 'snow') localStorage.setItem(HOME_EFFECT_KEY, 'snow'); else localStorage.removeItem(HOME_EFFECT_KEY); } catch { /* 무시 */ }
  if (url) { root.style.setProperty('--home-image', `url("${String(url).replace(/["\\\n]/g, '')}")`); root.classList.add('custom-home'); }
  else { root.style.removeProperty('--home-image'); root.classList.remove('custom-home'); }
  try { if (url) localStorage.setItem(HOME_IMAGE_KEY, url); else localStorage.removeItem(HOME_IMAGE_KEY); } catch { /* 무시 */ }
  updateGlassInk();
}
async function applyHomeImage() {
  const cur = await api.currentHomeImage().catch(() => undefined);
  if (cur === undefined) return; // 못 읽으면 그대로
  setHomeImage(cur?.url ?? null, cur?.effect ?? 'none');
}
// 그림 파일의 가로·세로 (GIF는 줄이지 않으므로 크기만 잰다)
function imageSize(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { resolve({ width: img.naturalWidth, height: img.naturalHeight }); URL.revokeObjectURL(url); };
    img.onerror = () => { resolve({}); URL.revokeObjectURL(url); };
    img.src = url;
  });
}

// 머리 줄 돋보기 검색 (2026-12-20 사용자 요청): 누르면 검색칸이 왼쪽으로 스르르 넓어진다. 지금 게시판 안에서 찾고, 첫 화면·게시판이 아닌 화면은 전체 글
function searchTarget() {
  const { name, arg } = parseRoute();
  if (name === 'board' && arg && arg !== 'all' && BOARDS.some((b) => b.slug === arg)) return arg;
  if (name === 'board') return null; // 첫 화면 = 전체 글
  return menuActive && BOARDS.some((b) => b.slug === menuActive) ? menuActive : null;
}
function setTopSearch(open, { focus = true } = {}) {
  const form = document.getElementById('top-search');
  if (!form) return;
  form.classList.toggle('open', open);
  const input = form.querySelector('input');
  input.tabIndex = open ? 0 : -1;
  form.querySelector('#top-search-btn').setAttribute('aria-expanded', String(open));
  if (open && focus) input.focus({ preventScroll: true });
}
// 화면을 그릴 때마다: 검색어가 있으면 열린 채 검색어를 보이고, 안내 글을 지금 찾을 곳으로
function syncTopSearch(params) {
  const input = document.getElementById('top-search-input');
  if (!input) return;
  const slug = searchTarget();
  input.placeholder = slug ? `${boardName(slug)}에서 검색` : '전체 글 검색';
  const q = params?.get('q') ?? '';
  input.value = q;
  setTopSearch(Boolean(q), { focus: false });
}
function initTopSearch() {
  const form = document.getElementById('top-search');
  if (!form) return;
  const input = form.querySelector('input');
  const go = () => {
    const keyword = input.value.trim();
    const slug = searchTarget();
    location.hash = slug ? boardHref(slug, { q: keyword }) : keyword ? `#/?q=${encodeURIComponent(keyword)}` : '#/';
  };
  form.querySelector('#top-search-btn').addEventListener('click', () => {
    if (!form.classList.contains('open')) setTopSearch(true);
    else if (input.value.trim()) go();
    else setTopSearch(false);
  });
  form.addEventListener('submit', (e) => { e.preventDefault(); go(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { input.value = ''; setTopSearch(false); form.querySelector('#top-search-btn').focus(); } });
  // 비어 있는 채 다른 곳을 누르면 닫는다
  input.addEventListener('blur', () => setTimeout(() => { if (!input.value.trim() && !form.contains(document.activeElement)) setTopSearch(false); }, 150));
}

// 휴대폰: 아래로 내리면 왼쪽 위 ☰ 단추를 숨기고, 위로 올리면 다시 보인다 (인스타처럼, 기획 3-4의 4. 2026-12-20부터 메뉴 줄 대신 ☰)
function watchMenuScroll() {
  const phone = window.matchMedia?.('(max-width: 760px)');
  let lastY = window.scrollY;
  let frame = 0;
  window.addEventListener('scroll', () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const y = window.scrollY;
      const hide = Boolean(phone?.matches) && y > lastY + 4 && y > 160 && !document.body.classList.contains('side-drawer');
      if (hide) document.body.classList.add('menu-hide');
      else if (y < lastY - 4 || y < 160) document.body.classList.remove('menu-hide');
      if (Math.abs(y - lastY) > 4) lastY = y;
    });
  }, { passive: true });
}

function start() {
  if (!window.supabase?.createClient) {
    delete document.body.dataset.screen; // 안내 글이 보이게 (메인 그림 화면은 본문을 숨긴다)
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
  watchMenuScroll();
  startPush(); // 서비스 워커(알림)·앱 설치 (R0032)
  // 유리 사이드바 (2026-12-20): 접기·펼치기·끌기·휴대폰 서랍. "게시판 보기 ↓"는 없앴다
  initSidebar({ onCollapsedGroup: openMenuGroup, onOpenGroup: openMenuGroup });
  document.getElementById('board-menu').addEventListener('click', (e) => {
    const link = e.target.closest('[data-lab-apk]');
    if (!link) return;
    e.preventDefault();
    downloadLabApk(link);
  });
  // 서버 답을 기다리는 동안 지난번 메뉴를 먼저 보인다 (운영 서버는 게시판을 끌 수 있어 설정을 읽은 뒤에 그린다)
  const boardMenu = document.getElementById('board-menu');
  if (!isProdSite() && restoreMenu(boardMenu, storedUserId(SUPABASE_URL))) bindMenuToggle(boardMenu);
  initTopSearch();
  findFitness(); // 메뉴의 J-Fitness 바로가기
  startHomeWidget(); // 첫 화면 오른쪽 위 시간·서울 날씨
  try { const saved = localStorage.getItem(HOME_IMAGE_KEY); if (saved && /^https:\/\//.test(saved)) setHomeImage(saved, localStorage.getItem(HOME_EFFECT_KEY) || 'none'); } catch { /* 무시 */ }
  applyHomeImage(); // 관리자가 고른 첫 화면 그림 (R0037)
  api.loadBoards().catch(() => {}).finally(() => {
    render();
    syncGuestNick();
    startGuestBeat();
  });
}

start();
