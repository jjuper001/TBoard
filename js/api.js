// 게시판 데이터 처리 (Supabase)
// - 회원가입·로그인은 Supabase Auth, 글·댓글은 tboard_posts / tboard_comments 테이블, 본문 사진은 Storage 버킷 tboard-images
// - 권한 확인은 서버(RLS 규칙)가 한다. 여기서의 입력 검사는 빠른 안내용이다.
// - client(supabase 클라이언트)를 밖에서 받아서 브라우저와 테스트가 같이 쓴다.

import { cleanImagePath, firstImage } from './sanitize.js';
import { BOARD_MAX_DEPTH, boardTree, hiddenByAncestor } from './board-tree.js';
import { cleanDocsPath, cleanDocDeletePath } from './docs-board.js';
import { safeLinkUrl } from './link-post.js';
import { setPreviewLoader } from './link-preview.js';
import { eventFromRow, eventToRow, validateEvent } from './calendar-model.js';
import { kstIso, addDays } from './rrule.js';
import {
  CHAT_BUCKET, CHAT_LIMITS, ROOM_STATES, cleanChatFilePath, cleanFileName, isReactionEmoji, roomState, splitReply, validateChatMessage, validateReplyMessage,
} from './chat-rich.js';

// 게시판 목록. 처음에는 기본 4개로 시작하고, 앱이 열리면 DB(tboard_boards)에서 불러와 바꾼다.
// (관리자가 게시판을 만들고 고치고 지울 수 있다. 배열은 그대로 두고 내용만 바꿔서 다른 모듈도 같은 목록을 본다)
// kind: 'board' = 글 게시판, 'chat' = 채팅형 게시판(글 대신 채팅방 목록. DB 변경 R0003, docs/03.chat-board/tdba-request.md)
export const BOARDS = [
  { slug: 'notice', name: '공지사항', sort: 1, kind: 'board' },
  { slug: 'free', name: '자유게시판', sort: 2, kind: 'board' },
  { slug: 'qna', name: '질문/답변', sort: 3, kind: 'board' },
  { slug: 'review', name: '후기게시판', sort: 4, kind: 'board' },
];
export const BOARD_KINDS = ['board', 'chat'];

// 공지사항은 다른 게시판 첫 페이지 위에 고정되므로 지울 수 없다
// 공지사항은 관리자만 보고 쓰는 게시판이다 (2026-12-03 사용자 지시). 보기는 DB가 막는다(R0006: 늘 비공개·허용 회원 없음),
// 쓰기는 R0006 전에도 화면에서 관리자만 (writableBoards)
export const NOTICE_BOARD = 'notice';

// 오락실 게시판 (2026-12-03 사용자 지시, DB 변경 R0006 docs/06.arcade-notice/tdba-request.md)
// 글 제목이 TGame "같이 하기" 방 이름이다. 글 안의 "오락실로 이동" 단추가 game/play/#<방 이름>으로 간다.
// TGame에서 방 이름을 적어 방을 만들면 서버 함수 arcade_room_post가 이 게시판에 방 이름 제목의 글을 쓴다 (TGame 몫)
export const ARCADE_BOARD = 'arcade';
export const ROOM_NAME_MAX = 30;
/**
 * 글 제목 → 같이 하기 방 이름. TGame public/common/util.js의 cleanRoomName()과 **같은 규칙**이어야 한다
 * (한글·영문·숫자·-·_ 만, 30자까지, 영문은 대문자). 쓸 수 없으면 null
 */
export function arcadeRoomName(raw) {
  let s = String(raw ?? '');
  try { s = decodeURIComponent(s); } catch { /* 그대로 */ }
  s = s.normalize('NFC').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, ROOM_NAME_MAX).toUpperCase();
  return s || null;
}
// 오락실 글의 "오락실로 이동" 주소 (사이트 맨 위 기준 상대 주소). 방 이름을 만들 수 없으면 null
export function arcadeRoomHref(title) {
  const name = arcadeRoomName(title);
  return name ? `game/play/#${encodeURIComponent(name)}` : null;
}
// 오락실 게시판이 있는지 (R0006 뒤. 없으면 왼쪽 예전 "오락실" 메뉴를 그대로 보여 준다)
export function hasArcadeBoard() {
  return BOARDS.some((b) => b.slug === ARCADE_BOARD && b.kind !== 'chat');
}
// 채팅 게시판 (R0003이 만든 채팅형 게시판. 글 형식 2단계(R0010) 뒤에는 채팅·게시판-채팅 글을 모아 보는 곳)
export const CHAT_BOARD = 'chat';

// 모아 보기 방식인지 (글 형식 2단계, DB 변경 R0010 docs/10.post-type-2/tdba-request.md — 게시판 종류 칸이 없어지고 글 형식 칸이 있을 때).
// createApi의 loadBoards가 정한다 (BOARDS처럼 모든 모듈이 같은 값을 본다)
// 이 방식에서는 채팅(chat)·오락실(arcade) 게시판이 그 형식의 글을 모든 게시판에서 모아 보여 주는 곳이다
let collectionMode = false;
export function collectionsOn() {
  return collectionMode;
}
// 모아 보는 게시판인지 (모아 보기 방식일 때 chat·arcade)
export function isCollectionBoard(slug) {
  return collectionMode && (slug === CHAT_BOARD || slug === ARCADE_BOARD) && BOARDS.some((b) => b.slug === slug);
}
// 휴지통 게시판 (2026-12-03 사용자 지시, DB 변경 R0007 docs/07.trash-board/tdba-request.md)
// 글을 삭제하면 지워지지 않고 이 게시판으로 옮겨진다. 늘 비공개·허용 회원 없음이라 관리자에게만 보인다 (보기는 DB가 막는다).
// 관리자만 복원·완전 삭제를 한다. 글을 직접 쓸 수 없고, 처음 자리는 메뉴 맨 아래이고 관리자가 다른 게시판처럼 옮길 수 있다(아래에 하위는 못 둠). 어디에 있어도 관리자만 본다
export const TRASH_BOARD = 'trash';
// 휴지통 게시판이 보이는지 (R0007 뒤의 관리자에게만 참)
export function hasTrashBoard() {
  return BOARDS.some((b) => b.slug === TRASH_BOARD);
}
// 캘린더 일정 표에서 읽는 칸 (R0032)
const EVENT_COLUMNS = 'post_id, all_day, start_at, end_at, rrule, exdates, last_date, lunar, location, remind_minutes, origin_post_id, origin_date';
// 웹 푸시 서버 함수 (supabase/functions/push-send, TBoard가 배포)
export const PUSH_FUNCTION = 'push-send';
// 게시판 알림 설정 항목 (R0032, 기획 v1.7: 게시판마다 회원이 켠다, 기본 꺼짐. DB 제약 tboard_board_alerts_item_check와 같다)
export const ALERT_ITEMS = {
  post: { label: '새 게시글', hint: '누가 이 게시판에 글을 올리면 바로', icon: '📝' },
  event: { label: '새 일정', hint: '누가 새 일정을 올리면 바로', icon: '🗓️' },
  remind: { label: '일정 알림', hint: '일정마다 정한 시각(예: 10분 전)에', icon: '⏰' },
};
// 게시판 종류마다 켤 수 있는 항목 (폴더·종합은 없음). 내가 쓴 글은 알리지 않는다 (일정 시각 알림은 쓴 사람도 받음)
export function alertItemsFor(type) {
  if (type === 'calendar') return ['event', 'remind'];
  if (type === 'normal' || type === 'docs') return ['post'];
  return [];
}
// 알림함 종류 표시 (common_notifications.kind)
export const NOTICE_KINDS = {
  calendar: { icon: '🗓️', label: '일정 알림' },
  event: { icon: '🗓️', label: '새 일정' },
  post: { icon: '📝', label: '새 게시글' },
  comment: { icon: '💬', label: '댓글' },
  chat: { icon: '💭', label: '채팅' },
  test: { icon: '🔔', label: '시험 알림' },
};
export const BOARD_SLUG_RE = /^[a-z0-9-]{2,20}$/;

// 게시판 종류 (2026-12-04 사용자 지시, 설계 docs/12.board-types/design.md, DB 변경 R0012: tboard_boards.board_type·docs_path)
// 일반만 글을 쓴다. 폴더 = 하위 게시판 모음, 종합 = 하위 전체(3단계까지)의 글 모아 보기, 문서 = Docs 폴더의 파일 (내용은 DB에 없음)
// R0012 전 DB(칸이 없음)에서는 모든 게시판이 일반이다
export const BOARD_TYPES = [
  { value: 'normal', label: '일반', icon: '📝', hint: '글을 쓰고 댓글·채팅을 달아요 (지금까지의 게시판)' },
  { value: 'folder', label: '폴더', icon: '📁', hint: '글은 쓸 수 없고 하위 게시판을 모아 두는 곳이에요' },
  { value: 'aggregate', label: '종합', icon: '🗂️', hint: '하위 게시판(3단계 아래까지)의 글을 모아 보여 줘요. 글은 쓸 수 없어요' },
  { value: 'docs', label: '문서', icon: '📄', hint: 'Docs 아래 폴더의 파일과 글을 날짜순으로 같이 보여 줘요. 글도 쓸 수 있어요' },
  // 캘린더 (R0032, 2026-12-17 사용자 요청): 일정 하나 = 글 하나, 달력으로 보인다. DB에 일정 표가 있을 때만 고를 수 있다 (api.calendarReady)
  { value: 'calendar', label: '캘린더', icon: '🗓️', hint: '일정을 글로 쓰고 달력으로 보여 줘요 (반복·알림)' },
];
// 게시판 글 목록 순서 (R0027, 2026-12-13): 관리자가 게시판마다 고른다. 칸이 없는 DB에서는 모두 글 번호 최신순
export const POST_SORTS = [
  { value: 'id_desc', label: '글 번호 최신순' },
  { value: 'created_desc', label: '작성일 최신순' },
  { value: 'created_asc', label: '작성일 오래된순' },
];
export const DEFAULT_POST_SORT = 'id_desc';

export const DEFAULT_BOARD_TYPE = 'normal';
// 늘 일반인 특수 게시판 (DB 제약 tboard_boards_special_type과 같다)
export const FIXED_NORMAL_BOARDS = ['notice', 'trash', 'chat', 'arcade'];
export function boardTypeInfo(value) {
  return BOARD_TYPES.find((t) => t.value === value) ?? BOARD_TYPES[0];
}
// 게시판의 종류 (모르는 게시판·칸이 없는 DB는 일반)
export function boardTypeOf(slug) {
  return BOARDS.find((b) => b.slug === slug)?.type ?? DEFAULT_BOARD_TYPE;
}
// 종합 게시판이 모아 보는 게시판들: 메뉴 트리에서 그 게시판 아래의 모든 게시판(최대 3단계라 손자까지) 가운데 일반 게시판, 휴지통 제외.
// BOARDS에는 이 사람이 볼 수 있는 게시판만 있다 (비공개 하위 게시판은 허용 회원·관리자에게만) → 못 읽는 게시판의 글은 섞이지 않는다 (서버 정책도 다시 거른다)
export function aggregateBoards(slug) {
  const out = [];
  const walk = (parent) => {
    for (const b of BOARDS.filter((x) => x.parent === parent)) {
      // 문서 게시판의 글도 모은다 (R0030, 2026-12-13). 캘린더 게시판의 일정 글도 모은다 (2026-12-17 기획 v1.8, 글 목록·검색에서 일정을 찾을 수 있게)
      if (b.slug !== TRASH_BOARD && ['normal', 'docs', 'calendar'].includes(b.type ?? DEFAULT_BOARD_TYPE)) out.push(b.slug);
      walk(b.slug);
    }
  };
  walk(slug);
  return out;
}

// 종합 게시판 아래(3단계까지)의 캘린더 게시판들 [{ slug, name, ... }] — 하나라도 있으면 종합 게시판을 달력으로 보인다 (2026-12-17 사용자 요청, 기획 v1.8)
// BOARDS에는 이 사람이 볼 수 있는 게시판만 있어 못 보는 하위 캘린더는 들어오지 않는다
export function aggregateCalendars(slug) {
  const out = [];
  const walk = (parent) => {
    for (const b of BOARDS.filter((x) => x.parent === parent)) {
      if (b.slug !== TRASH_BOARD && b.type === 'calendar') out.push(b);
      walk(b.slug);
    }
  };
  walk(slug);
  return out;
}

// 종합 게시판 아래(3단계까지)의 문서 게시판들 — 종합 목록에 그 파일도 섞어 보인다 (2026-12-12 사용자 요청, 작업 로그 73장)
export function aggregateDocsBoards(slug) {
  const out = [];
  const walk = (parent) => {
    for (const b of BOARDS.filter((x) => x.parent === parent)) {
      if (b.type === 'docs') out.push(b);
      walk(b.slug);
    }
  };
  walk(slug);
  return out;
}
// 종합 목록의 한 쪽: 글(created_at)과 문서(date, 수정일)를 새것부터 섞어 page쪽만 잘라 준다 (DOM 없음, 시험에서 부름)
// posts: 위에서부터 page*pageSize개 이상 받아 온 글, postTotal: 글 전체 수, docs: 모든 문서 { date }
// 날짜 없는 문서는 맨 아래. → { items: [{ kind: 'post'|'doc', item }], total, page, totalPages }
export function mergeAggregatePage({ posts = [], postTotal = 0, docs = [], page = 1, pageSize = 15 }) {
  const t = (v) => { const n = Date.parse(v ?? ''); return Number.isNaN(n) ? -Infinity : n; };
  const all = [
    ...posts.map((item) => ({ kind: 'post', item, at: t(item.created_at) })),
    ...docs.map((item) => ({ kind: 'doc', item, at: t(item.date) })),
  ].sort((a, b) => b.at - a.at);
  const total = postTotal + docs.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, Math.floor(Number(page)) || 1), totalPages);
  const items = all.slice((current - 1) * pageSize, current * pageSize).map(({ kind, item }) => ({ kind, item }));
  return { items, total, page: current, totalPages };
}

// 글 형식 (2026-12-03 사용자 지시 "게시판의 형식이 아니라 글의 형식으로", 설계 docs/09.post-type/design.md, DB 변경 R0009 docs/09.post-type/tdba-request.md)
// 글마다 형식이 하나 있고 만든 뒤에는 바꿀 수 없다. 게시판-댓글이 아닌 글에는 채팅방이 하나 붙는다 (그 방 번호가 그 글의 채팅 고유번호)
// enabled: 1단계(R0009 뒤)부터 글쓰기 화면에서 고를 수 있는지. stage: 켜지는 단계 — 1(R0009 뒤), 2(R0010 뒤, 모아 보기 방식)
// chat: 그 형식의 글에 채팅방이 붙는지 (채팅 고유번호가 있는지)
//   오락실 글도 R0010 뒤에는 늘 채팅이다 (2026-12-03 작업 로그 31장: 예전에는 R0011 전까지 댓글을 보여 줘 "채팅창이 없다"는 신고가 왔다.
//   채팅방은 R0010이 이미 붙여 두므로 R0011 없이도 채팅이 된다. R0011은 서버에서 새 댓글을 막고 방 이름 규칙을 "마지막 활동 뒤 하루"로 바꾼다)
// mark: 목록에서 제목 옆에 붙이는 표시
export const POST_TYPES = [
  { value: 'board_comment', label: '게시글-댓글', hint: '글 아래에 댓글을 달아요 (지금까지의 글)', enabled: true, stage: 1, chat: false, mark: '' },
  { value: 'board_chat', label: '게시글-채팅', hint: '글 아래 댓글 자리에 채팅이 붙어요', enabled: true, stage: 1, chat: true, mark: '💬' },
  // 게시글-없음 (DB 변경 R0025, 2026-12-12 사용자 지시, 작업 로그 79장): 글만 있고 아래에 댓글도 채팅도 없다
  { value: 'board_none', label: '게시글-없음', hint: '글만 있고 아래에 댓글도 채팅도 없어요', enabled: false, stage: 3, chat: false, mark: '' },
  { value: 'chat', label: '채팅', hint: '제목(방 이름)만 쓰면 채팅방이 돼요. 채팅 메뉴에도 모여요', enabled: false, stage: 2, chat: true, mark: '💬' },
  { value: 'arcade', label: '오락실', hint: '같이 하기 방 글이에요. 첫 줄(제목)이 방 이름이 되고 오락실 메뉴에도 모여요. 글 아래 채팅은 게임 화면 아래 채팅과 같아요', enabled: false, stage: 2, chat: true, mark: '🕹️' },
];
export const DEFAULT_POST_TYPE = 'board_comment';
// 형식 정보 (모르는 값·없는 값은 게시판-댓글로 본다: 형식 칸이 없는 DB의 글, 이 화면보다 새 형식)
export function postTypeInfo(value) {
  return POST_TYPES.find((t) => t.value === value) ?? POST_TYPES[0];
}
// 글쓰기 화면에서 고를 수 있는 형식들
// collections: 모아 보기 방식(R0010 뒤)이면 네 가지 모두. 그때 채팅 게시판에서는 채팅·게시판-채팅(채팅 모음에 나오는 형식),
// 오락실 게시판에서는 오락실만 (그 게시판은 그 형식의 글을 모아 보는 곳이라 다른 형식의 글은 거기 보이지 않는다)
// extra: R0025 뒤(게시글-없음을 쓸 수 있음)이면 보통 게시판에 게시글-없음도
export function writablePostTypes({ collections = false, board = null, extra = false } = {}) {
  if (!collections) return POST_TYPES.filter((t) => t.enabled || (extra && t.value === 'board_none'));
  if (board === CHAT_BOARD) return POST_TYPES.filter((t) => t.value === 'chat' || t.value === 'board_chat');
  if (board === ARCADE_BOARD) return POST_TYPES.filter((t) => t.value === 'arcade');
  return POST_TYPES.filter((t) => t.stage <= 2 || (extra && t.value === 'board_none'));
}
// 게시글 형식들 (HTML 원문 글을 쓸 수 있는 형식, 글쓰기 화면의 "게시글"·"HTML" 아래 댓글·채팅·없음)
export const POST_SUB_TYPES = ['board_comment', 'board_chat', 'board_none'];
// 새 글의 처음 형식: 채팅 게시판은 채팅, 오락실 게시판은 오락실 (모아 보기 방식일 때), 그 밖에는 게시판-댓글
export function defaultPostType({ collections = false, board = null } = {}) {
  if (collections && board === CHAT_BOARD) return 'chat';
  if (collections && board === ARCADE_BOARD) return 'arcade';
  return DEFAULT_POST_TYPE;
}
// 글쓰기에서 받은 형식 검사 → 형식 값 (없으면 게시판-댓글)
export function requirePostType(value, { collections = false, extra = false } = {}) {
  const type = value == null || value === '' ? DEFAULT_POST_TYPE : String(value);
  const info = POST_TYPES.find((t) => t.value === type);
  if (!info) throw new Error('글 형식을 골라 주세요.');
  if (!info.enabled && !(collections && info.stage <= 2) && !(extra && type === 'board_none')) throw new Error(`‘${info.label}’ 형식은 아직 쓸 수 없어요.`);
  return type;
}
// 채팅 글의 제목 = 채팅방 이름 (1~30자, 서버 지킴이와 같은 규칙)
export function requireChatTitle(value) {
  return requireText(value, '채팅방 이름', ROOM_NAME_MAX);
}
// 오락실 글의 제목 = 같이 하기 방 이름 규칙으로 바꾼 것 (쓸 수 없으면 오류). 오락실 형식·오락실 게시판의 글에 쓴다
export function arcadeTitle(value) {
  const name = arcadeRoomName(String(value ?? '').trim());
  if (!name) throw new Error('오락실 글은 첫 줄(제목)이 같이 하기 방 이름이에요. 한글·영문·숫자를 넣어 주세요.');
  return name;
}

// 게시판 주소(slug) 검사: 영문 소문자·숫자·하이픈 2~20자
export function requireBoardSlug(value) {
  const slug = String(value ?? '').trim().toLowerCase();
  if (!BOARD_SLUG_RE.test(slug)) throw new Error('게시판 주소는 영문 소문자·숫자·하이픈(-) 2~20자로 입력해 주세요.');
  return slug;
}

// DB에서 받은 게시판 목록으로 BOARDS를 바꾼다 (빈 목록이면 그대로 둔다)
// 상하위 관계(parent_slug, DB 변경 R0008 docs/08.board-tree/tdba-request.md)대로 메뉴에 보이는 순서(위에서 아래)로 펴서 둔다:
// 게시판마다 parent(보이는 상위 주소 또는 null)·depth(1~3단계)·childCount(바로 아래 하위 수)가 붙는다.
// 형제끼리는 sort, slug 순 (휴지통도 같다 — 관리자가 옮긴 자리에 그린다) (상위 칸이 없는 DB에서는 모두 1단계라 예전 순서와 같다)
// 상위(조상) 가운데 하나라도 이 사람이 읽을 수 없으면(서버가 그 상위를 안 줌) 그 하위 게시판도 보이지 않는다 (2026-12-04 사용자 지시, 작업 로그 39장).
// 그런 게시판은 BOARDS에 넣지 않고 HIDDEN_BOARDS에 주소만 적어 둔다 → 메뉴·목록·전체글보기·종합·글 보기·직접 주소에서 모두 빠진다 (서버는 아직 하위 글을 주므로 화면이 거른다)
export const HIDDEN_BOARDS = new Set();
export function isHiddenBoard(slug) {
  return HIDDEN_BOARDS.has(slug);
}
export function setBoards(rows) {
  if (!Array.isArray(rows) || !rows.length) return;
  const rowsAll = rows.map((r) => ({ slug: r.slug, parent: r.parent_slug ?? null }));
  const hidden = hiddenByAncestor(rowsAll);
  HIDDEN_BOARDS.clear();
  for (const slug of hidden) HIDDEN_BOARDS.add(slug);
  BOARDS.splice(0, BOARDS.length, ...boardTree(rows
    .filter((r) => !hidden.has(r.slug))
    .map((r) => ({
      slug: r.slug, name: r.name, sort: Number(r.sort) || 0, isPrivate: Boolean(r.is_private), kind: r.kind === 'chat' ? 'chat' : 'board', parent: r.parent_slug ?? null,
      // 게시판 종류 (R0012). 모르는 값·칸 없음은 일반. 문서 게시판만 폴더 경로가 있다
      type: BOARD_TYPES.some((t) => t.value === r.board_type) ? r.board_type : DEFAULT_BOARD_TYPE,
      docsPath: r.board_type === 'docs' && typeof r.docs_path === 'string' ? r.docs_path : null,
      postSort: POST_SORTS.some((x) => x.value === r.post_sort) ? r.post_sort : DEFAULT_POST_SORT,
      listStyle: LIST_STYLES.some((x) => x.value === r.list_style) ? r.list_style : DEFAULT_LIST_STYLE,
    }))));
}

// 서버(supabase/schema.sql)의 규칙과 같게 맞춘다
export const LIMITS = {
  title: 100,
  content: 10000, // 본문에서 "보이는 글자" 수 (일반 텍스트 글은 글자 수 그대로)
  contentHtml: 50000, // 편집기로 쓴 글(HTML)의 태그 포함 전체 길이 (서버 CHECK와 같게)
  images: 20, // 글 하나에 넣을 수 있는 사진 수
  imageBytes: 3 * 1024 * 1024, // 올리는 사진 한 장의 최대 크기 (버킷 설정과 같게)
  name: 20,
  email: 100,
  comment: 1000, // 댓글에서 "보이는 글자" 수 (일반 텍스트 댓글은 글자 수 그대로)
  commentHtml: 10000, // 편집기로 쓴 댓글(HTML)의 태그 포함 전체 길이 (서버 CHECK와 같게, DB 변경 R0005)
  commentImages: 4, // 댓글 하나에 넣을 수 있는 사진 수
  passwordMin: 6, // Supabase Auth 기본 최소 길이
  passwordMax: 72,
  guestPasswordMin: 4, // 비회원 글·댓글 비밀번호 (서버 규칙과 같게)
  guestPasswordMax: 50,
  boardName: 20, // 게시판 이름 최대 글자 수
  chat: 300, // 채팅 메시지 한 개 최대 글자 수 (예전 방식. 서식 채팅(R0004 뒤)은 chat-rich.js의 CHAT_LIMITS.text)
  roomName: 30, // 채팅방 이름 최대 글자 수
  guestTokenMin: 20, // 비회원 열쇠 길이 (서버 규칙과 같게)
  guestTokenMax: 100,
};

export const CHAT_PAGE_SIZE = 50; // 채팅을 한 번에 불러오는 개수
const ROOM_COLUMNS = 'id, name, is_open, participant_count, last_message_id, delete_version, last_message_at, created_at';

const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIST_COLUMNS = 'id, board, title, author, is_guest, user_id, views, created_at, content_format, comments:tboard_comments(count)';
// 목록 썸네일: 본문 첫 사진의 버킷 안 경로 (DB 자동 생성 칸, TDba 요청서 docs/02.list-thumb/tdba-request.md)
// 이 칸이 아직 없는 DB에서는 오류를 보고 빼고 다시 읽은 뒤, 사진이 든 html 글의 본문만 따로 받아 첫 사진을 찾는다
const THUMB_COLUMN = 'thumb_path';
// 주소만 있는 글의 주소 (DB 자동 생성 칸, R0028 docs/28.board-v2/tdba-request.md). 없는 DB에서는 빼고 다시 읽는다 (그때는 모두 보통 글)
const LINK_COLUMN = 'link_url';
// 인스타형 목록(R0028 list_style = feed)은 본문을 같이 받는다 → 한 번에 받는 글 수를 줄인다
export const FEED_PAGE_SIZE = 10;
// 게시판 목록 모양 (R0028): 리스트형(기본) / 인스타형
export const LIST_STYLES = [
  { value: 'list', label: '리스트형', hint: '줄마다 제목·작은 사진 (지금 모양)' },
  { value: 'feed', label: '인스타형', hint: '글마다 큰 사진 넘기기 칸과 본문 앞부분' },
];
export const DEFAULT_LIST_STYLE = 'list';
// 글 하나를 읽을 때 가져오는 칸 (검색용 content_text는 본문과 내용이 겹쳐서 가져오지 않는다)
const POST_COLUMNS = 'id, board, title, content, content_format, user_id, author, is_guest, views, created_at, updated_at';
// 휴지통 글에만 값이 있는 칸 (DB 변경 R0007): 삭제 시각, 원래 게시판, 삭제한 회원, 삭제한 사람 이름
const TRASH_COLUMNS = 'trashed_at, trash_from_board, trashed_by, trashed_by_name';

// 본문 형식: 'text' = 일반 텍스트(편집기 전의 글), 'html' = 편집기로 쓴 글(보여 줄 때 정화한다)
export const CONTENT_FORMATS = ['text', 'html', 'page'];
// 'page' = HTML 원문 글 (DB 변경 R0025, 관리자만 쓴다): 정화하지 않고 화면이 격리된 칸(sandbox iframe)에서 그린다
export const PAGE_MAX = 300000;
// 본문 사진을 올리는 Storage 버킷 (공개 읽기). js/sanitize.js의 IMAGE_BUCKET과 같은 이름
export const IMAGE_BUCKET = 'tboard-images';

export const WITHDRAWN_NAME = '탈퇴한 회원';

export function boardName(slug) {
  return BOARDS.find((b) => b.slug === slug)?.name ?? slug;
}

// 채팅형 게시판인지 (글 대신 채팅방 목록)
export function isChatBoard(slug) {
  return BOARDS.some((b) => b.slug === slug && b.kind === 'chat');
}

// 글을 쓸 수 있는 게시판 (채팅형 게시판·휴지통·폴더·종합 게시판은 뺀다). 문서 게시판도 글을 받는다 (R0030, 2026-12-13 사용자 요청)
export const POST_BOARD_TYPES = ['normal', 'docs', 'calendar'];
export function postBoards() {
  return BOARDS.filter((b) => b.kind !== 'chat' && b.slug !== TRASH_BOARD && POST_BOARD_TYPES.includes(b.type ?? DEFAULT_BOARD_TYPE));
}

// 이 사람이 글을 쓸 수 있는 게시판 (공지사항은 관리자만)
export function writableBoards(user) {
  return postBoards().filter((b) => b.slug !== NOTICE_BOARD || Boolean(user?.isAdmin));
}

// 채팅형 게시판 목록
export function chatBoards() {
  return BOARDS.filter((b) => b.kind === 'chat');
}

// ── 입력 검사 ───────────────────────────────────────────
export function requireText(value, label, max) {
  const text = String(value ?? '').trim();
  if (!text) throw new Error(`${label}을(를) 입력해 주세요.`);
  if (text.length > max) throw new Error(`${label}은(는) ${max}자 이하로 입력해 주세요.`);
  return text;
}

export function requirePassword(value) {
  const pw = String(value ?? '');
  if (pw.length < LIMITS.passwordMin || pw.length > LIMITS.passwordMax) {
    throw new Error(`비밀번호는 ${LIMITS.passwordMin}~${LIMITS.passwordMax}자로 입력해 주세요.`);
  }
  return pw;
}

export function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (!email) throw new Error('이메일을 입력해 주세요.');
  if (email.length > LIMITS.email || !EMAIL_RE.test(email)) {
    throw new Error('올바른 이메일 형식이 아닙니다.');
  }
  return email;
}

export function requireBoard(slug) {
  if (isChatBoard(slug)) throw new Error('채팅 게시판에는 글을 쓸 수 없어요. 다른 게시판을 골라 주세요.');
  if (slug === TRASH_BOARD) throw new Error('휴지통에는 글을 쓸 수 없어요.');
  if (!POST_BOARD_TYPES.includes(boardTypeOf(slug))) throw new Error(`${boardTypeInfo(boardTypeOf(slug)).label} 게시판에는 글을 쓸 수 없어요. 일반·문서·캘린더 게시판을 골라 주세요.`);
  if (!BOARDS.some((b) => b.slug === slug)) throw new Error('게시판을 선택해 주세요.');
  return slug;
}

// 비회원 이름·비밀번호 검사
export function validateGuest({ name, password }) {
  const pw = String(password ?? '');
  if (pw.length < LIMITS.guestPasswordMin || pw.length > LIMITS.guestPasswordMax) {
    throw new Error(`비밀번호는 ${LIMITS.guestPasswordMin}~${LIMITS.guestPasswordMax}자로 입력해 주세요.`);
  }
  return { name: requireText(name, '이름', LIMITS.name), password: pw };
}

// HTML 본문에서 보이는 글자만 뽑는다 (글자 수 세기·빈 글 검사용. 화면에 넣는 용도가 아니다)
export function htmlToText(html) {
  return String(html ?? '')
    .replace(/<(br|\/p|\/h[1-3]|\/li|\/div|\/tr|\/summary|\/blockquote|\/pre)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

// HTML 본문의 사진 수
export function countImages(html) {
  return (String(html ?? '').match(/<img\b/gi) ?? []).length;
}

// 글 입력 검사 → DB에 넣을 행 { board, title, content, content_format }
// contentFormat이 'html'이면 편집기로 쓴 글: 글자가 없어도 사진·동영상·수식·구분선이 있으면 된다
export function validatePost({ board, title, content, contentFormat = 'text' }) {
  if (!CONTENT_FORMATS.includes(contentFormat)) throw new Error('본문 형식이 올바르지 않습니다.');
  const row = { board: requireBoard(board), title: requireText(title, '제목', LIMITS.title) };
  if (contentFormat === 'page') {
    const page = String(content ?? '').trim();
    if (!page) throw new Error('HTML 내용을 넣어 주세요.');
    if (page.length > PAGE_MAX) throw new Error(`HTML 내용은 ${PAGE_MAX.toLocaleString('ko-KR')}자 이하로 넣어 주세요. 지금 ${page.length.toLocaleString('ko-KR')}자예요.`);
    return { ...row, content: page, content_format: 'page' };
  }
  if (contentFormat === 'text') {
    return { ...row, content: requireText(content, '내용', LIMITS.content), content_format: 'text' };
  }
  const html = String(content ?? '').trim();
  const visible = htmlToText(html).replace(/\s+/g, '');
  const hasMedia = /<(img|iframe|hr)\b|data-type="math/i.test(html);
  // 본문 없이 제목만 있어도 등록된다 (2026-12-18 사용자 요청). DB는 빈 글자를 막으므로 빈 문단을 넣는다
  if (!visible && !hasMedia) return { ...row, content: '<p></p>', content_format: 'html' };
  if (htmlToText(html).replace(/\n/g, '').length > LIMITS.content) throw new Error(`내용은(는) ${LIMITS.content}자 이하로 입력해 주세요.`);
  if (countImages(html) > LIMITS.images) throw new Error(`사진은 글 하나에 ${LIMITS.images}장까지 넣을 수 있어요.`);
  if (html.length > LIMITS.contentHtml) throw new Error('내용이 너무 길어요. 표나 서식을 조금 줄여 주세요.');
  return { ...row, content: html, content_format: 'html' };
}

// 글쓰기 편집기의 첫 줄 → 글 제목 (2026-12-02 사용자 지시: 제목 칸 대신 본문 첫 줄이 제목)
// 줄바꿈·연속 빈칸은 빈칸 하나로 줄이고 앞뒤 빈칸을 뗀다
export function titleFromFirstLine(text) {
  const title = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!title) throw new Error('첫 줄에 제목을 써 주세요.');
  if (title.length > LIMITS.title) throw new Error(`제목(첫 줄)은 ${LIMITS.title}자 이하로 써 주세요. 지금 ${title.length}자예요.`);
  return title;
}

// 댓글 입력 검사 → DB에 넣을 { content, content_format }
// contentFormat이 'html'이면 편집기로 쓴 댓글(DB 변경 R0005 뒤): 글자가 없어도 사진·수식·구분선이 있으면 된다
export function validateComment({ content, contentFormat = 'text' }) {
  if (!CONTENT_FORMATS.includes(contentFormat)) throw new Error('댓글 형식이 올바르지 않습니다.');
  if (contentFormat === 'text') return { content: requireText(content, '댓글', LIMITS.comment), content_format: 'text' };
  const html = String(content ?? '').trim();
  const visible = htmlToText(html).replace(/\s+/g, '');
  const hasMedia = /<(img|iframe|hr)\b|data-type="math/i.test(html);
  if (!visible && !hasMedia) throw new Error('댓글을(를) 입력해 주세요.');
  if (htmlToText(html).replace(/\n/g, '').length > LIMITS.comment) throw new Error(`댓글은(는) ${LIMITS.comment}자 이하로 입력해 주세요.`);
  if (countImages(html) > LIMITS.commentImages) throw new Error(`사진은 댓글 하나에 ${LIMITS.commentImages}장까지 넣을 수 있어요.`);
  if (html.length > LIMITS.commentHtml) throw new Error('댓글이 너무 길어요. 표나 서식을 조금 줄여 주세요.');
  return { content: html, content_format: 'html' };
}

// 검색어를 검색 조건(or 필터)에 안전하게 넣기 위해 특수문자를 뺀다
export function sanitizeKeyword(q) {
  return String(q ?? '').replace(/[%_*\\"(),]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);
}

export function isNew(createdAt, now = new Date()) {
  return now - new Date(createdAt) < DAY_MS;
}

// Supabase가 돌려주는 영어 오류를 한국어로 바꾼다
export function translateError(error) {
  const msg = String(error?.message ?? error ?? '');
  const rules = [
    [/already registered|already been registered|user_already_exists/i, '이미 가입된 이메일입니다.'],
    [/invalid login credentials/i, '이메일 또는 비밀번호가 맞지 않습니다.'],
    [/email not confirmed/i, '이메일 인증이 아직 안 됐어요. 메일함을 확인해 주세요.'],
    [/password should be at least|weak password/i, `비밀번호는 ${LIMITS.passwordMin}자 이상으로 입력해 주세요.`],
    [/different from the old password|same_password/i, '새 비밀번호가 기존 비밀번호와 같아요. 다른 비밀번호로 정해 주세요.'],
    [/email address .* is invalid|invalid email|unable to validate email/i, '사용할 수 없는 이메일 주소입니다.'],
    [/rate limit|too many requests|for security purposes/i, '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.'],
    [/row-level security|permission denied/i, '권한이 없습니다. 다시 로그인해 주세요.'],
    [/violates check constraint/i, '입력한 내용이 규칙에 맞지 않습니다.'],
    [/exceeded the maximum allowed size|payload too large|entity too large/i, '사진이 너무 커요. 다른 사진으로 시도해 주세요.'],
    [/mime type .* is not supported|invalid mime type/i, '올릴 수 없는 사진 형식이에요.'],
    [/bucket not found/i, '사진 저장소가 아직 준비되지 않았어요.'],
    [/object not found/i, '파일을 찾을 수 없어요. 지워졌을 수 있어요.'],
    [/failed to fetch|networkerror|load failed/i, '서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'],
  ];
  for (const [re, text] of rules) if (re.test(msg)) return new Error(text);
  return new Error(msg || '알 수 없는 오류가 발생했어요.');
}

// Supabase 응답에서 오류가 있으면 한국어 오류로 던지고, 데이터만 돌려준다
function unwrap({ data, error }) {
  if (error) throw translateError(error);
  return data;
}

// 개수(count)도 함께 필요한 목록 요청용
function unwrapWithCount({ data, error, count }) {
  if (error) throw translateError(error);
  return { data, count };
}

function summarize(row, now) {
  const { comments, link_url: linkRaw, ...rest } = row;
  const type = postTypeInfo(row.post_type).value;
  // 주소만 있는 글(R0028): 게시글 형식만 (채팅·오락실 글은 제외). DB 값도 http·https 주소인지 다시 본다
  const linkUrl = POST_SUB_TYPES.includes(type) && row.content_format !== 'page' ? safeLinkUrl(linkRaw) : null;
  return { ...rest, post_type: type, hidden: Boolean(row.hidden_at), linkUrl, commentCount: comments?.[0]?.count ?? 0, isNew: isNew(row.created_at, now) };
}

// 휴지통 글의 삭제 정보 (화면용). row: 휴지통 칸, post: 그 글(작성자 견줌용)
// bySelf: 작성자 본인이 지웠는지 (회원 글은 삭제한 회원 = 작성자, 비회원 글은 비밀번호로 지운 경우)
export function trashInfo(row, post) {
  const from = row?.trash_from_board ?? null;
  const by = row?.trashed_by ?? null;
  return {
    from,
    fromName: from ? boardName(from) : null,
    fromExists: Boolean(from && BOARDS.some((b) => b.slug === from && b.kind !== 'chat' && b.slug !== TRASH_BOARD && (b.type ?? DEFAULT_BOARD_TYPE) === 'normal')),
    by,
    byName: row?.trashed_by_name ?? null,
    at: row?.trashed_at ?? null,
    bySelf: by ? by === post?.user_id : Boolean(post?.is_guest),
  };
}

// ── API ────────────────────────────────────────────────
// 관리자 단추로 부르는 Supabase Edge Function 이름 (Claude Code 루틴 실행, 작업 로그 64·65장)
export const ROUTINE_MD_FUNCTION = 'ttt001md-api';
// 함수가 받는 루틴 이름 (그 밖의 값은 함수가 400)
export const ROUTINES = ['MD', 'CHAT'];
// NIM 봇 방(채팅방 bot_kind = 'nim')에서 답을 받는 Edge Function (R0022, TDba D0015, 2026-12-09 작업 로그 69장)
export const NIM_FUNCTION = 'nim-chat';
export const LINK_PREVIEW_FUNCTION = 'link-preview';
export const isNimRoom = (room) => room?.bot_kind === 'nim';
// 고른 NIM 모델 이름 모양 (함수 nim-chat의 MODEL_RE와 같음. 실제로 쓸 수 있는지는 함수가 NVIDIA 목록으로 확인)
export const cleanNimModel = (v) => (typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._/-]{2,127}$/.test(v.trim()) ? v.trim() : '');
// 루틴 실행 응답의 세션 주소: https://claude.ai/ 아래 주소만 링크로 쓴다 (그 밖은 버림)
export function claudeSessionUrl(raw) {
  const s = typeof raw === 'string' ? raw.trim() : '';
  return /^https:\/\/claude\.ai\/[A-Za-z0-9/_\-.?=&%#]*$/.test(s) && s.length <= 500 ? s : null;
}

function serverSettingsOf(row) {
  return { ready: Boolean(row), switchesReady: typeof row?.prod_boards === 'boolean', prod_login: row?.prod_login !== false, prod_boards: row?.prod_boards !== false, prod_arcade: row?.prod_arcade !== false, updatedAt: row?.updated_at ?? null };
}

export function createApi(client, { now = () => new Date() } = {}) {
  // 링크 미리 보기: 서버 함수 link-preview가 사이트를 읽고 DB(R0029)에 기억한다 (기획 1-6, 사용자 결정 2026-12-13)
  if (typeof client?.functions?.invoke === 'function') {
    setPreviewLoader(async (urls) => {
      const { data, error } = await client.functions.invoke(LINK_PREVIEW_FUNCTION, { body: { urls } });
      if (error) throw error;
      return data?.previews && typeof data.previews === 'object' ? data.previews : {};
    });
  }
  let cachedUser; // undefined = 아직 모름, null = 로그아웃
  // DB에 게시판 종류 칸(tboard_boards.kind, R0003)이 있는지. true면 채팅형 게시판 방식, 그 밖(false·모름)이면 예전 "채팅" 메뉴 방식
  // (R0003 적용 전 DB에서도 화면이 깨지지 않게 한다. 모름일 때 예전 방식이 안전하다: R0003 뒤 DB에서도 예전 호출이 그대로 동작한다)
  let hasKindColumn;
  const roomColumns = () => (hasKindColumn ? `${ROOM_COLUMNS}, board_slug` : ROOM_COLUMNS);
  let hasThumbColumn = true; // 목록 썸네일 칸(thumb_path)이 DB에 있는지. 없다는 오류를 한 번 보면 이 화면에서는 다시 묻지 않는다
  // DB에 채팅 서식·첨부·반응·방 3단계(R0004, docs/04.chat-rich/tdba-request.md)가 적용됐는지. undefined = 아직 모름
  // 새 함수(chat_room_list 등)를 먼저 불러 보고 "그런 함수가 없다"는 오류면 false로 두고 예전 함수(chat_list 등)로 동작한다
  // (R0004 적용 전 DB에서도 화면이 깨지지 않게 한다. 예전 함수는 R0004 뒤에도 그대로 있다)
  let hasRich;
  // 댓글 형식 칸(tboard_comments.content_format, DB 변경 R0005)이 있는지. 글을 읽을 때 알게 된다 (undefined = 아직 모름)
  let hasCommentFormat;
  // 휴지통(DB 변경 R0007, docs/07.trash-board/tdba-request.md)이 적용됐는지. undefined = 아직 모름
  // 게시판 목록을 읽을 때 글의 trashed_at 칸을 한 번 읽어 보고 안다. 적용 전 DB에서는 예전처럼 글을 바로 지운다
  let hasTrash;
  // 게시판 상위 칸(tboard_boards.parent_slug, DB 변경 R0008)이 있는지. 게시판 목록을 읽을 때 알게 된다 (undefined = 아직 모름)
  // 없으면 상하위 없이 예전처럼 한 줄 목록이고, 관리자 화면에서는 끌어서 순서만 바꾼다
  let hasTree;
  // 게시판 종류 칸(tboard_boards.board_type·docs_path, DB 변경 R0012 docs/12.board-types/tdba-request.md)이 있는지 (undefined = 아직 모름)
  let hasBoardType;
  let hasPostSort; // 게시판 글 순서 칸(post_sort, R0027)이 있는지
  let hasListStyle; // 게시판 목록 모양 칸(list_style, R0028)이 있는지
  // 글 형식 칸(tboard_posts.post_type, DB 변경 R0009 docs/09.post-type/tdba-request.md)이 있는지. 게시판 목록을 읽을 때 한 번 알아본다 (undefined = 아직 모름)
  // 없으면 글쓰기에 형식 고르기를 보이지 않고 모든 글을 게시판-댓글로 다룬다 (R0009 적용 전 DB에서도 지금처럼 동작한다)
  let hasPostType;
  // 오락실 글의 채팅(DB 변경 R0011, docs/11.post-type-3/tdba-request.md: arcade_room_chat·오락실 글 댓글 막기)이 적용됐는지. undefined = 아직 모름
  // 오락실 글을 열 때 한 번 알아본다 (arcadeChatReady). 없으면 오락실 글은 R0010 때처럼 댓글을 보여 준다
  let hasArcadeChat;
  // 문서 삭제 요청 함수(DB 변경 R0013, docs/13.doc-delete/tdba-request.md)가 있는지. undefined = 아직 모름, false면 다시 묻지 않는다
  // 없으면(적용 전) 문서 게시판의 🗑 삭제 요청 단추·삭제 예정 표시를 그리지 않는다 (안내 없이, 기존 화면 그대로)
  let hasDocDelete;
  let hasDocMove; // 문서 이동 요청(R0036, 기획서 확인완료)이 있는지
  let hasHomeImages; // 메인 그림 관리(R0037)가 있는지
  let hasHomeImageName; // 그림 이름·효과 칸(R0038)이 있는지
  // 게시글-없음·HTML 원문 글·글 숨김(DB 변경 R0025, docs/25.html-post-hide/tdba-request.md)이 적용됐는지 (숨김 칸 hidden_at이 있는지). undefined = 아직 모름
  // 없으면 글쓰기에 HTML·없음을 보이지 않고 숨김 단추도 그리지 않는다
  let hasPostHide;
  let hasCalendar; // 캘린더 일정 표·웹 푸시(R0032)
  let pushKey = null; // 웹 푸시 공개 키 (서버 함수에서 한 번 받음)
  const typeColumn = () => `${hasPostType === true ? ', post_type' : ''}${hasPostHide === true ? ', hidden_at' : ''}`;
  const missingFunction = (error) => Boolean(error) && (error.code === 'PGRST202' || error.code === '42883'
    || /could not find the function|function [^ ]* ?(\([^)]*\) )?does not exist/i.test(String(error.message ?? '')));
  // 새 함수를 불러 보고, 없는 DB면 예전 방식(legacy)으로 한다 → { rich, data }
  async function richRpc(name, args, legacy) {
    if (hasRich !== false) {
      const res = await client.rpc(name, args);
      if (!missingFunction(res.error)) {
        if (!res.error) hasRich = true;
        return { rich: true, data: unwrap(res) };
      }
      hasRich = false;
    }
    return { rich: false, data: await legacy() };
  }
  // 방 정보에 상태(state)를 채운다. 상태 칸이 없는 DB는 열림 → open, 마감 → ended(읽기만)
  const normRoom = (room) => (room ? { ...room, state: roomState(room), is_open: roomState(room) === 'open' } : room);
  // 메시지에 형식·첨부·반응을 채운다 (예전 함수가 준 메시지는 일반 글자, 첨부·반응 없음)
  // 답글이면 서식 HTML 맨 앞의 답글 표시를 떼어 replyTo(원글 번호)로 둔다 (chat-rich.js의 splitReply)
  const normMessage = (m) => {
    const reply = m.format === 'html' && typeof m.html === 'string' ? splitReply(m.html) : { replyTo: null, html: null };
    const format = ['text', 'html', 'system'].includes(m.format) ? m.format : 'text';
    return normMessageRest(m, {
      replyTo: reply.replyTo,
      format: format === 'html' && !reply.html ? 'text' : format,
      html: format === 'html' ? reply.html : null,
    });
  };
  const normMessageRest = (m, { replyTo, format, html }) => ({
    ...m,
    is_bot: Boolean(m.is_bot), // NIM 봇 글 (R0022 뒤에만 옴)
    mine: Boolean(m.mine), // 서버가 '내 메시지 아님'을 null로 줄 때가 있어(비회원 메시지를 회원이 볼 때) true/false로 맞춘다
    format,
    html,
    replyTo,
    files: (Array.isArray(m.files) ? m.files : []).filter((f) => f && cleanChatFilePath(f.path) && ['image', 'file'].includes(f.kind)),
    reactions: (Array.isArray(m.reactions) ? m.reactions : []).filter((r) => r && isReactionEmoji(r.emoji))
      .map((r) => ({ emoji: r.emoji, count: Number(r.count) || 0, mine: Boolean(r.mine), names: Array.isArray(r.names) ? r.names.map(String) : [] })),
  });
  // 채팅 첨부의 서명 주소를 잠깐 기억해 둔다 (경로 → { url, until })
  const signedUrls = new Map();
  const SIGN_SECONDS = 3600;
  // 이 화면에서 방금 올린 첨부의 내용 (경로 → Blob). 보낸 사진을 서버에서 다시 받지 않고 바로 보여 준다
  const localFiles = new Map();

  // 주소만 있는 글 칸(link_url, R0028 docs/28.board-v2/)이 있는지. 없다는 오류를 한 번 보면 이 화면에서는 다시 묻지 않는다 (undefined = 아직 모름)
  let hasLinkColumn;
  const listColumns = () => `${hasThumbColumn ? `${LIST_COLUMNS}, ${THUMB_COLUMN}` : LIST_COLUMNS}${hasLinkColumn !== false ? `, ${LINK_COLUMN}` : ''}${typeColumn()}`;
  // 썸네일 칸·주소 칸이 없다는 오류인지 (그렇다면 칸을 빼고 다시 읽게 표시한다)
  function missingThumbColumn(res) {
    const msg = String(res?.error?.message ?? '');
    if (!res?.error) return false;
    if (hasLinkColumn !== false && new RegExp(`\\b${LINK_COLUMN}\\b`).test(msg)) { hasLinkColumn = false; return true; }
    if (!hasThumbColumn || !new RegExp(THUMB_COLUMN).test(msg)) return false;
    hasThumbColumn = false;
    return true;
  }
  // 버킷 안 경로 → 공개 주소 (모양이 맞지 않으면 null)
  const imageUrl = (path) => {
    const clean = cleanImagePath(path);
    return clean ? client.storage.from(IMAGE_BUCKET).getPublicUrl(clean).data.publicUrl : null;
  };
  // 목록의 글마다 thumbUrl을 붙인다. 썸네일은 꾸밈이라 무엇이 잘못돼도 목록은 그대로 보여 준다
  async function attachThumbs(rows) {
    for (const row of rows) {
      row.thumbUrl = hasThumbColumn ? imageUrl(row.thumb_path) : null;
      delete row.thumb_path;
    }
    if (hasThumbColumn) return;
    // 임시 방식 (DB 칸이 생기기 전): 편집기로 쓴 글 가운데 이 버킷 주소가 든 글의 본문만 따로 받아 첫 사진을 찾는다
    const ids = [...new Set(rows.filter((r) => r.content_format === 'html').map((r) => r.id))];
    if (!ids.length) return;
    try {
      const res = await client.from('tboard_posts').select('id, content').in('id', ids).ilike('content', `*${IMAGE_BUCKET}*`);
      if (res.error) return;
      const found = new Map();
      for (const { id, content } of res.data ?? []) {
        const img = firstImage(content);
        // 본문 주소가 이 사이트 버킷의 공개 주소와 글자 그대로 같을 때만 쓴다 (다른 서버 주소는 버림)
        if (img && imageUrl(img.path) === img.src) found.set(id, img.src);
      }
      for (const row of rows) row.thumbUrl = found.get(row.id) ?? null;
    } catch { /* 썸네일 없이 보여 준다 */ }
  }

  // 로그인한 회원 정보: { id, email, name, isAdmin }
  async function loadProfile(authUser) {
    if (!authUser) return null;
    const [{ data: profile, error }, admin] = await Promise.all([
      client.from('common_profiles').select('name').eq('id', authUser.id).maybeSingle(),
      // 관리자 여부는 서버가 판단한다. 함수가 아직 없거나 실패하면 관리자가 아닌 것으로 본다
      (async () => {
        try { return (await client.rpc('is_admin'))?.data === true; } catch { return false; }
      })(),
    ]);
    if (error) throw translateError(error);
    return { id: authUser.id, email: authUser.email, name: profile?.name ?? authUser.email, isAdmin: admin };
  }

  // 휴지통(R0007)이 적용된 DB인지 한 번 알아본다: 글의 trashed_at 칸을 읽어 보고 "칸이 없다"는 오류면 적용 전
  // (다른 오류면 모르는 채로 둔다 → 다음에 다시 알아본다)
  async function detectTrash() {
    if (hasTrash !== undefined) return;
    if (hasTrashBoard()) { hasTrash = true; return; }
    try {
      const res = await client.from('tboard_posts').select('trashed_at').limit(1);
      if (!res.error) hasTrash = true;
      else if (res.error.code === '42703' || /trashed_at/.test(String(res.error.message ?? ''))) hasTrash = false;
    } catch { /* 모르는 채로 둔다 */ }
  }

  // 글 형식(R0009)이 적용된 DB인지 한 번 알아본다: 글의 post_type 칸을 읽어 보고 "칸이 없다"는 오류면 적용 전
  // (다른 오류면 모르는 채로 둔다 → 다음에 다시 알아본다)
  async function detectPostType() {
    if (hasPostType !== undefined) return;
    try {
      const res = await client.from('tboard_posts').select('post_type').limit(1);
      if (!res.error) hasPostType = true;
      else if (res.error.code === '42703' || /post_type/.test(String(res.error.message ?? ''))) hasPostType = false;
    } catch { /* 모르는 채로 둔다 */ }
  }

  // HTML 원문 글 검사: 관리자만, R0025 뒤에만, 게시글 형식에서만 (서버 지킴이도 같은 규칙)
  function checkPage(user, type) {
    if (!user?.isAdmin) throw new Error('관리자만 HTML 글을 쓸 수 있어요.');
    if (hasPostHide !== true) throw new Error('HTML 글은 DB 변경(R0025)이 적용된 뒤에 쓸 수 있어요. 새로고침해 주세요.');
    if (!POST_SUB_TYPES.includes(type)) throw new Error('HTML 글은 게시글 형식에서만 쓸 수 있어요.');
  }

  // R0025(숨김 칸)가 적용된 DB인지 한 번 알아본다 (detectPostType과 같은 방식)
  async function detectPostHide() {
    if (hasPostHide !== undefined) return;
    try {
      const res = await client.from('tboard_posts').select('hidden_at').limit(1);
      if (!res.error) hasPostHide = true;
      else if (res.error.code === '42703' || /hidden_at/.test(String(res.error.message ?? ''))) hasPostHide = false;
    } catch { /* 모르는 채로 둔다 */ }
  }

  // 캘린더 일정 표·공통 웹 푸시(DB 변경 R0032, docs/32.calendar-push/tdba-request.md)가 적용됐는지. undefined = 아직 모름
  // 없으면 게시판 종류에 캘린더를 보이지 않고, 캘린더 게시판·알림 설정도 그리지 않는다 (지금 화면 그대로)
  async function detectCalendar() {
    if (hasCalendar !== undefined) return;
    try {
      const res = await client.from('tboard_events').select('post_id').limit(1);
      if (!res.error) hasCalendar = true;
      // 42501 = 표는 있는데 이 사람(비로그인)에게 읽을 권한이 없을 뿐 → 표 있음. (예전에는 오류 글에 표 이름이 있다는 이유로 "없음"으로 굳어, 로그인한 뒤에도 캘린더가 안 보였다 — 2026-12-17)
      else if (res.error.code === '42501' || /permission denied/i.test(String(res.error.message ?? ''))) hasCalendar = true;
      else if (['42P01', 'PGRST205', 'PGRST200'].includes(res.error.code) || /tboard_events/.test(String(res.error.message ?? ''))) hasCalendar = false;
    } catch { /* 모르는 채로 둔다 */ }
  }

  // 관리자 전용 함수 호출 (서버도 관리자인지 다시 확인한다)
  async function adminRpc(name, args) {
    const user = await api.currentUser();
    if (!user?.isAdmin) throw new Error('관리자만 할 수 있어요.');
    return unwrap(await client.rpc(name, args));
  }

  // 로그인 잠금 (R0048, TDba D0047): 함수가 없거나 실패해도 로그인은 막지 않는다
  async function loginGuard(name, args) {
    try {
      const { data, error } = await client.rpc(name, args);
      return error ? null : data;
    } catch { return null; }
  }
  const lockedText = (r) => `비밀번호를 5번 틀려 로그인이 잠겼어요. ${Number(r.wait_minutes) || 30}분 뒤에 다시 하거나 관리자에게 풀어 달라고 해 주세요.`;

  const api = {
    // 현재 로그인한 회원 { id, email, name } 또는 null
    async currentUser({ refresh = false } = {}) {
      if (cachedUser !== undefined && !refresh) return cachedUser;
      const { data } = await client.auth.getSession();
      cachedUser = await loadProfile(data.session?.user ?? null);
      return cachedUser;
    },

    // 로그인한 회원의 토큰 (비공개 버킷의 문서를 받을 때, js/private-docs.js). 로그인하지 않았으면 null
    async accessToken() {
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    },

    // 로그인 상태가 바뀌면(다른 탭 포함) callback 호출
    // 로그인한 사람이 정말 바뀌었을 때만(로그인·로그아웃·다른 회원) callback을 부른다
    // supabase-js는 화면이 가려졌다 다시 보이면(휴대폰에서 파일 고르는 창·다른 앱을 다녀오면) 같은 회원인데도 SIGNED_IN을 다시 알린다.
    // 그때마다 화면 전체를 다시 그리면 채팅 입력창에 붙인 첨부 카드와 쓰던 글이 사라진다 (채팅방 요청 2026-12-03, 작업 로그 18장)
    onAuthChange(callback) {
      let known; // 마지막으로 안 회원 id (null = 로그아웃, undefined = 아직 모름)
      return client.auth.onAuthStateChange((event, session) => {
        const id = session?.user?.id ?? null;
        if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') { known = id; return; }
        if (known !== undefined && id === known) {
          // 같은 사람: 화면은 다시 그리지 않는다 (회원 정보가 바뀐 알림이면 다음에 새로 읽기만)
          if (event === 'USER_UPDATED') cachedUser = undefined;
          return;
        }
        known = id;
        cachedUser = undefined;
        // onAuthStateChange 안에서 바로 다른 Supabase 호출을 하면 멈출 수 있어 한 박자 늦춘다
        setTimeout(callback, 0);
      });
    },

    async requireLogin() {
      const user = await api.currentUser();
      if (!user) throw new Error('로그인이 필요합니다.');
      return user;
    },

    async signup({ email, name, password }) {
      const input = {
        email: normalizeEmail(email),
        name: requireText(name, '닉네임', LIMITS.name), // 회원 이름은 화면에서 "닉네임"이라 부른다 (2026-12-04 사용자 지시, 작업 로그 33장)
        password: requirePassword(password),
      };
      const data = unwrap(
        await client.auth.signUp({
          email: input.email,
          password: input.password,
          options: { data: { name: input.name } },
        })
      );
      // 이미 가입된 이메일이면 Supabase가 오류 대신 빈 identities를 줄 때가 있다
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error('이미 가입된 이메일입니다.');
      }
      if (!data.session) {
        cachedUser = null;
        return { needsConfirmation: true };
      }
      cachedUser = await loadProfile(data.user);
      return { user: cachedUser };
    },

    async login({ email, password }) {
      let normalized;
      try {
        normalized = normalizeEmail(email);
      } catch {
        throw new Error('이메일 또는 비밀번호가 맞지 않습니다.');
      }
      const lock = await loginGuard('login_check', { p_email: normalized });
      if (lock?.locked) throw new Error(lockedText(lock));
      const res = await client.auth.signInWithPassword({ email: normalized, password: String(password ?? '') });
      // 비밀번호가 틀린 것만 센다 (연결 오류 등은 세지 않는다)
      if (res.error && (res.error.code === 'invalid_credentials' || /invalid login credentials/i.test(String(res.error.message)))) {
        const fail = await loginGuard('login_failed', { p_email: normalized });
        if (fail?.locked) throw new Error(lockedText(fail));
        if (Number.isInteger(fail?.left)) throw new Error(`이메일 또는 비밀번호가 맞지 않습니다. ${fail.left}번 더 틀리면 30분 동안 잠겨요.`);
      }
      const data = unwrap(res);
      await loginGuard('login_succeeded');
      cachedUser = await loadProfile(data.user);
      return cachedUser;
    },

    // 관리자: 잠긴 계정과 최근 기록 { locks, events } (함수가 없으면 null), 잠금 풀기
    async adminLoginGuard() {
      try { return (await adminRpc('admin_login_guard')) ?? null; } catch { return null; }
    },
    async adminUnlockLogin(email) {
      return adminRpc('admin_unlock_login', { p_email: email });
    },

    // 비밀번호 바꾸기 (회원만, 2026-12-16 사용자 요청): 기존 비밀번호를 지금 로그인 방식으로 다시 확인한 뒤 새 비밀번호로 바꾼다.
    // 새 비밀번호 길이 규칙은 회원가입과 같다(requirePassword). DB 변경 없음 (Supabase Auth updateUser)
    async changePassword({ oldPassword, newPassword, confirmPassword } = {}) {
      const user = await this.currentUser();
      if (!user?.email) throw new Error('회원으로 로그인해야 비밀번호를 바꿀 수 있어요.');
      const oldPw = String(oldPassword ?? '');
      if (!oldPw) throw new Error('기존 비밀번호를 입력해 주세요.');
      const newPw = requirePassword(newPassword);
      if (newPw !== String(confirmPassword ?? '')) throw new Error('새 비밀번호 두 칸이 서로 달라요.');
      if (newPw === oldPw) throw new Error('새 비밀번호가 기존 비밀번호와 같아요. 다른 비밀번호로 정해 주세요.');
      // 기존 비밀번호 확인: 같은 이메일로 다시 로그인해 본다 (같은 회원이라 화면은 다시 그려지지 않는다)
      const check = await client.auth.signInWithPassword({ email: user.email, password: oldPw });
      if (check.error) {
        if (/invalid login credentials/i.test(String(check.error.message ?? ''))) throw new Error('기존 비밀번호가 맞지 않아요.');
        throw translateError(check.error);
      }
      unwrap(await client.auth.updateUser({ password: newPw }));
      return true;
    },

    // hereOnly: 이 사이트에서만 로그아웃 (운영 로그인을 막을 때 개발 서버 로그인까지 풀리지 않게)
    async logout({ hereOnly = false } = {}) {
      const { error } = await (hereOnly ? client.auth.signOut({ scope: 'local' }) : client.auth.signOut());
      cachedUser = null;
      if (error) throw translateError(error);
    },

    // ── 목록 / 통계 ───────────────────────────────────────
    async stats() {
      const s = unwrap(await client.rpc('board_stats'));
      // 숨겨진 하위 게시판의 글 수는 전체 글 수·게시판별 수에서 뺀다 (서버는 하위 게시판의 읽기 권한만 보고 센다)
      if (HIDDEN_BOARDS.size) {
        const per = { ...(s.boards ?? {}) };
        let cut = 0;
        for (const slug of HIDDEN_BOARDS) { cut += Number(per[slug]) || 0; delete per[slug]; }
        s.boards = per;
        s.posts = Math.max(0, (Number(s.posts) || 0) - cut);
      }
      // rooms: 채팅형 게시판마다 볼 수 있는 방 수 (R0003 뒤. 그 전에는 없음)
      return { users: s.users, posts: s.posts, comments: s.comments, boards: s.boards ?? {}, rooms: s.rooms ?? {} };
    },

    // 오늘 새 글 (사이드바 메뉴 숫자, 2026-12-20): since(한국 시간 0시 ISO) 이후 글의 게시판·형식만. 읽기 권한은 서버(RLS)가 거른다
    // 글 형식 칸(R0009)이 없는 DB면 게시판만 읽는다. 실패하면 빈 목록 (메뉴 숫자만 비고 화면은 그대로)
    async todayPosts(since) {
      const run = (cols) => client.from('tboard_posts').select(cols).gte('created_at', since).limit(2000);
      let res = await run('board, post_type');
      if (res.error) res = await run('board');
      if (res.error) return [];
      return (res.data ?? []).filter((r) => !HIDDEN_BOARDS.has(r.board));
    },

    // board: 게시판 slug 또는 'all'
    // 돌려주는 글마다 thumbUrl(본문 첫 사진의 공개 주소, 없으면 null)이 붙는다
    // collection: 'arcade'면 오락실 모아 보기 — 게시판과 상관없이 볼 수 있는 모든 오락실 형식 글(휴지통 제외. 모아 보기 방식 R0010 뒤에만)
    // boards: 종합 게시판(R0012)일 때 모아 볼 게시판 주소들 (aggregateBoards). 비어 있으면 서버에 묻지 않고 빈 목록
    // withContent: 본문(content)도 받는다 (인스타형 목록, R0028)
    async listPosts({ board = 'all', q = '', page = 1, pageSize = 15, collection = null, boards = null, withContent = false } = {}) {
      const arcadeAll = collection === 'arcade' && hasPostType === true;
      if (Array.isArray(boards) && !boards.length) return { posts: [], notices: [], total: 0, page: 1, totalPages: 1 };
      const keyword = sanitizeKeyword(q);
      // 본문 검색은 태그를 뺀 글자 칸(content_text)에서 한다. 그 칸이 없는 DB에서는 content로 찾는다
      let contentColumn = 'content_text';
      // 한 게시판 목록이면 그 게시판의 글 순서(R0027), 모아 보는 목록은 늘 글 번호 최신순
      const single = !arcadeAll && !Array.isArray(boards) && board !== 'all';
      const sortBy = (single && BOARDS.find((b) => b.slug === board)?.postSort) || DEFAULT_POST_SORT;
      const query = (from) => {
        let req = client
          .from('tboard_posts')
          .select(withContent ? `${listColumns()}, content` : listColumns(), { count: 'exact' });
        if (sortBy !== DEFAULT_POST_SORT) req = req.order('created_at', { ascending: sortBy === 'created_asc' });
        req = req.order('id', { ascending: sortBy === 'created_asc' })
          .range(from, from + pageSize - 1);
        if (arcadeAll) req = req.eq('post_type', 'arcade').neq('board', TRASH_BOARD);
        else if (Array.isArray(boards)) req = req.in('board', boards.filter((b) => b !== TRASH_BOARD && !HIDDEN_BOARDS.has(b)));
        else if (board !== 'all') req = req.eq('board', board);
        // 전체글보기에는 휴지통 글을 넣지 않는다 (휴지통 게시판이 보이는 사람 = 관리자에게만 필요하다)
        else if (hasTrashBoard()) req = req.neq('board', TRASH_BOARD);
        // 상위를 읽을 수 없어 숨겨진 하위 게시판의 글은 모아 보는 목록(전체글보기·오락실 모음)에 넣지 않는다
        if (HIDDEN_BOARDS.size && (arcadeAll || board === 'all') && !Array.isArray(boards)) req = req.not('board', 'in', `(${[...HIDDEN_BOARDS].join(',')})`);
        if (keyword) {
          const p = `"*${keyword}*"`;
          req = req.or(`title.ilike.${p},${contentColumn}.ilike.${p},author.ilike.${p}`);
        }
        return req;
      };
      const run = async (from) => {
        let res = await query(from);
        for (let i = 0; i < 2 && missingThumbColumn(res); i += 1) res = await query(from);
        if (res.error && keyword && contentColumn === 'content_text' && /content_text/.test(String(res.error.message ?? ''))) {
          contentColumn = 'content';
          res = await query(from);
          for (let i = 0; i < 2 && missingThumbColumn(res); i += 1) res = await query(from);
        }
        return unwrapWithCount(res);
      };

      let current = Math.max(1, Number(page) || 1);
      let { data, count } = await run((current - 1) * pageSize);
      const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
      if (current > totalPages) {
        // 없는 페이지를 요청하면 마지막 페이지를 보여준다
        current = totalPages;
        ({ data } = await run((current - 1) * pageSize));
      }

      // 첫 페이지 상단에 최신 공지 3개 고정 (공지 게시판·검색 중에는 제외)
      let notices = [];
      if (board !== 'notice' && !arcadeAll && !keyword && current === 1 && !HIDDEN_BOARDS.has('notice')) {
        const noticeQuery = () => client.from('tboard_posts').select(listColumns()).eq('board', 'notice')
          .order('id', { ascending: false }).limit(3);
        let res = await noticeQuery();
        for (let i = 0; i < 2 && missingThumbColumn(res); i += 1) res = await noticeQuery();
        notices = unwrap(res);
      }

      const t = now();
      const posts = data.map((r) => summarize(r, t));
      const noticeRows = notices.map((r) => summarize(r, t));
      await attachThumbs([...noticeRows, ...posts]);
      return {
        posts,
        notices: noticeRows,
        total: count ?? 0,
        page: current,
        totalPages,
      };
    },

    // ── 글 ────────────────────────────────────────────────
    async getPost(id, { countView = false } = {}) {
      const postId = Number(id);
      if (!Number.isInteger(postId) || postId < 1) throw new Error('글을 찾을 수 없습니다.');
      if (countView) unwrap(await client.rpc('increment_views', { p_id: postId }));
      await Promise.all([detectPostType(), detectPostHide()]); // 글 형식·숨김 칸이 있는지 아직 모르면 먼저 알아본다 (게시판-채팅 글을 댓글 글로 잘못 그리지 않게)
      // 댓글 형식 칸(R0005)이 없는 DB면 "칸이 없다"는 오류가 온다 → 칸을 빼고 다시 읽는다 (그 댓글은 모두 일반 텍스트)
      const readPost = (withFormat) => client
        .from('tboard_posts')
        .select(`${POST_COLUMNS}${typeColumn()}, comments:tboard_comments(id, user_id, author, is_guest, content, ${withFormat ? 'content_format, ' : ''}created_at)`)
        .eq('id', postId)
        .order('id', { referencedTable: 'comments', ascending: true })
        .maybeSingle();
      let res = await readPost(hasCommentFormat !== false);
      if (hasCommentFormat !== false && res.error && /\bcontent_format\b/.test(String(res.error.message ?? '')) && /comments/.test(String(res.error.message ?? ''))) {
        hasCommentFormat = false;
        res = await readPost(false);
      } else if (hasCommentFormat !== false && !res.error) {
        hasCommentFormat = true;
      }
      const post = unwrap(res);
      // 상위를 읽을 수 없어 숨겨진 게시판의 글은 직접 주소로 와도 없는 글처럼 (게시판이 안 보이는 것과 같은 기준)
      if (!post || HIDDEN_BOARDS.has(post.board)) throw new Error('글을 찾을 수 없습니다. 삭제되었을 수 있어요.');
      const user = await api.currentUser();
      // 휴지통 글(관리자만 읽힌다)이면 원래 게시판·삭제한 사람·삭제 시각을 따로 읽는다
      const inTrash = post.board === TRASH_BOARD;
      let trash = null;
      if (inTrash) {
        const t = await client.from('tboard_posts').select(TRASH_COLUMNS).eq('id', postId).maybeSingle();
        trash = trashInfo(t.error ? null : t.data, post);
      }
      // 글 형식과 채팅 고유번호(글에 붙은 채팅방 번호). 휴지통 글의 채팅은 열지 않는다 (복원한 뒤에 본다)
      // 오락실 글도 채팅이다 (R0010이 채팅방을 붙여 둠. R0011 전에도 — 작업 로그 31장). 예전 댓글은 oldComments로 읽기만
      const type = postTypeInfo(post.post_type);
      const hasChat = type.chat;
      const chatId = hasChat && !inTrash ? await api.postChatId(postId) : null;
      return {
        ...post,
        content_format: CONTENT_FORMATS.includes(post.content_format) ? post.content_format : 'text',
        post_type: type.value,
        // HTML 원문 글(R0025): 화면이 격리된 칸에서 그린다
        isPage: post.content_format === 'page',
        // 숨긴 글(R0025): 관리자·작성자·지정 회원에게만 온다
        hidden: Boolean(post.hidden_at),
        hasChat,
        chatId,
        // 채팅이 붙은 글에 남아 있는 예전 댓글 (오락실 글이 R0011 전에 받은 댓글): 화면이 채팅 위에 접어서 읽기만 보여 준다
        oldComments: hasChat ? (post.comments ?? []).length : 0,
        isNew: isNew(post.created_at, now()),
        inTrash,
        trash,
        // 휴지통 글은 고칠 수 없다 (먼저 복원)
        canEdit: Boolean(!inTrash && user && (post.user_id === user.id || user.isAdmin)),
        isMine: Boolean(user && post.user_id === user.id),
        // 비회원 글은 로그인과 관계없이 비밀번호를 알면 수정·삭제할 수 있다
        guestEditable: Boolean(post.is_guest && !inTrash),
        comments: (post.comments ?? []).map((c) => ({
          ...c,
          content_format: CONTENT_FORMATS.includes(c.content_format) ? c.content_format : 'text',
          canDelete: Boolean(user && (c.user_id === user.id || user.isAdmin)),
          guestDeletable: Boolean(c.is_guest),
        })),
      };
    },

    // postType: 글 형식 (없으면 게시판-댓글). 게시판-댓글은 형식 칸을 보내지 않는다 (R0009 전 DB에는 칸이 없다. 칸의 기본값이 게시판-댓글)
    // 채팅 글은 createChatPost로 만든다 (제목만, 방 번호를 돌려준다). 오락실 글은 제목을 같이 하기 방 이름 규칙으로 바꿔 넣는다
    async createPost({ postType, ...input }) {
      const user = await api.requireLogin();
      const row = validatePost(input);
      const type = requirePostType(postType, { collections: api.collectionsReady(), extra: api.htmlPostsReady() });
      if (type === 'chat') throw new Error('채팅 글은 채팅방 이름만 써서 만들어요.');
      if (type === 'arcade') row.title = arcadeTitle(row.title);
      if (row.board === NOTICE_BOARD && !user?.isAdmin) throw new Error('공지사항은 관리자만 쓸 수 있어요.');
      if (row.content_format === 'page') checkPage(user, type);
      if (type !== DEFAULT_POST_TYPE) {
        if (!api.postTypesReady()) throw new Error('글 형식은 DB 변경(R0009)이 적용된 뒤에 고를 수 있어요. 새로고침해 주세요.');
        row.post_type = type;
      }
      const data = unwrap(await client.from('tboard_posts').insert(row).select('id').single());
      return data.id;
    },

    // 게시글-없음·HTML 원문 글·글 숨김을 쓸 수 있는지 (DB에 R0025가 적용되어 숨김 칸을 읽었을 때만 true)
    htmlPostsReady() {
      return hasPostHide === true && hasPostType === true;
    },

    // 관리자: 글 숨기기·드러내기 (R0025). viewers = 숨긴 글을 볼 수 있는 회원 id 목록 (통째로 바꾼다)
    async adminSetPostHidden(id, hidden, viewers = []) {
      if (!api.htmlPostsReady()) throw new Error('글 숨기기는 DB 변경(R0025)이 적용된 뒤에 쓸 수 있어요. 새로고침해 주세요.');
      await adminRpc('admin_set_post_hidden', { p_post: Number(id), p_hidden: Boolean(hidden), p_viewers: [...new Set(viewers.map(String))] });
    },

    // 관리자: 숨긴 글을 볼 수 있는 회원 id 목록 (R0025)
    async adminPostViewers(id) {
      if (!api.htmlPostsReady()) return [];
      return ((await adminRpc('admin_post_viewers', { p_post: Number(id) })) ?? []).map((r) => String(r.user_id ?? r));
    },

    // 글 형식을 고를 수 있는지 (DB에 R0009가 적용되어 글 형식 칸을 읽었을 때만 true)
    postTypesReady() {
      return hasPostType === true;
    },

    // postTypesReady와 같지만 모르면 지금 알아본다 (게시판 목록을 읽지 않는 화면 — 게임 화면의 채팅 모듈 — 용)
    async postTypesCheck() {
      await detectPostType();
      return hasPostType === true;
    },

    // 모아 보기 방식인지 (DB에 R0010이 적용됨 = 게시판 종류 칸이 없고 글 형식 칸이 있음). 채팅·오락실 형식을 쓰고, 채팅·오락실 메뉴가 모아 보기가 된다
    collectionsReady() {
      return hasPostType === true && hasKindColumn === false;
    },

    // 채팅 글 만들기 (모아 보기 방식): board 게시판에 제목(= 방 이름)만 있는 채팅 글을 만들고 그 채팅방 번호를 돌려준다. 만든 사람은 참가자가 된다
    // 회원·비회원 모두 서버 함수 chat_create_room으로 만든다 (비밀번호 없이. 지금 채팅 메뉴에서 방을 만드는 것과 같다)
    async createChatPost({ board = CHAT_BOARD, title } = {}, guest) {
      if (!api.collectionsReady()) throw new Error('채팅 글은 DB 변경(R0010)이 적용된 뒤에 만들 수 있어요. 새로고침해 주세요.');
      const name = requireChatTitle(title);
      const slug = String(board || CHAT_BOARD);
      if (slug === TRASH_BOARD || !BOARDS.some((b) => b.slug === slug)) throw new Error('게시판을 찾을 수 없어요. 새로고침한 뒤 다시 시도해 주세요.');
      const actor = await api.chatActor(guest);
      if (slug === NOTICE_BOARD && !(await api.currentUser())?.isAdmin) throw new Error('공지사항은 관리자만 쓸 수 있어요.');
      return unwrap(await client.rpc('chat_create_room', {
        p_name: name, p_guest_token: actor.token, p_guest_name: actor.name, p_board: slug,
      }));
    },

    // 채팅 모아 보기 (모아 보기 방식): 볼 수 있는 모든 게시판의 채팅·게시판-채팅 글의 채팅방 (휴지통 글 제외, 최근 대화 순 200개)
    // 방마다 state·joined·post_id(글 번호)·board_slug(글의 게시판)·post_type
    async chatCollection(guest) {
      const { token } = await api.chatActor(guest, { required: false });
      const rows = unwrap(await client.rpc('chat_collection', { p_guest_token: token })) ?? [];
      return rows.filter((r) => !HIDDEN_BOARDS.has(r.board_slug)).map((r) => ({ ...normRoom(r), joined: Boolean(r.joined), post_type: postTypeInfo(r.post_type).value }));
    },

    // 메뉴 숫자 (모아 보기 방식): { chat: 채팅 모음 방 수, arcade: 오락실 글 수 }. 모르면 null
    async collectionCounts(guest) {
      if (!api.collectionsReady()) return null;
      try {
        const { token } = await api.chatActor(guest, { required: false });
        const res = await client.rpc('post_collection_counts', { p_guest_token: token });
        if (res.error || !res.data) return null;
        return { chat: Number(res.data.chat) || 0, arcade: Number(res.data.arcade) || 0 };
      } catch {
        return null;
      }
    },

    // 오락실 글의 채팅(R0011)이 적용된 DB인지: 서버 함수 arcade_room_chat을 빈 방 이름으로 불러 본다 (아무것도 만들지 않는다)
    // 함수가 있으면 "방 이름은 …" 오류, 없으면 "함수를 찾지 못함" → 한 번 알면 이 화면에서는 다시 묻지 않는다 (다른 오류면 모르는 채로 두고 false)
    // R0010(모아 보기 방식) 전에는 묻지 않고 false
    async arcadeChatReady() {
      if (hasArcadeChat !== undefined) return hasArcadeChat;
      // R0010 전으로 알고 있으면 묻지 않는다 (게시판 목록을 아직 읽지 않은 화면 — 게임 화면 등 — 은 몰라도 바로 묻는다)
      if (hasPostType === false || hasKindColumn === true) return false;
      try {
        const res = await client.rpc('arcade_room_chat', { p_room: '', p_guest_token: null });
        if (missingFunction(res.error)) hasArcadeChat = false;
        else if (res.error && /방 이름/.test(String(res.error.message ?? ''))) hasArcadeChat = true;
        else if (!res.error) hasArcadeChat = true;
      } catch { /* 모르는 채로 둔다 */ }
      return hasArcadeChat === true;
    },

    // 같이 하기 방 이름 → { postId, chatId, room, created } (게임 화면 아래 채팅용, TGame 4단계 — 설계 docs/09.post-type/design.md 5장)
    // R0011 뒤: 서버 함수 arcade_room_chat 한 번 (있는 방이면 로그인·비회원 이름 없이도 번호를 받는다)
    // R0010까지: arcade_room_post(글을 찾거나 만듦, 회원·이름 있는 비회원만) → post_chat_id. R0010 전 DB면 chatId는 null (오락실 글에 채팅방이 없다)
    // room: 방 이름 (TGame cleanRoomName·arcadeRoomName 규칙으로 다듬어 보낸다. 다듬을 수 없으면 오류)
    async arcadeRoomChat(room, guest) {
      const name = arcadeRoomName(room);
      if (!name) throw new Error('방 이름은 1~30자의 한글·영문·숫자·-·_로 정해 주세요.');
      const { token } = await api.chatActor(guest, { required: false });
      if (await api.arcadeChatReady()) {
        const data = unwrap(await client.rpc('arcade_room_chat', { p_room: name, p_guest_token: token }));
        const chatId = Number(data?.chat_id);
        return { postId: Number(data?.post_id) || null, chatId: Number.isSafeInteger(chatId) && chatId > 0 ? chatId : null, room: name, created: Boolean(data?.created) };
      }
      const postId = Number(unwrap(await client.rpc('arcade_room_post', { p_room: name, p_guest_token: token })));
      return { postId: postId || null, chatId: postId ? await api.postChatId(postId) : null, room: name, created: false };
    },

    // 같이 하기 방 이름 → { postId, chatId, room, stale } 또는 null — **찾기만 한다 (글·채팅을 만들지 않는다)** (채팅 모듈 js/chat-mount.js의 'arcade:' 키, 작업 로그 31·32장)
    // 1) 서버 함수 _arcade_room_find와 같은 규칙: 오락실 게시판의 오락실 글 가운데 제목이 방 이름이고, 하루 안에 활동이 있었던 가장 최근 글 (stale: false)
    //    R0011 뒤: 마지막 활동 = 글 만든 때와 채팅 마지막 대화 가운데 늦은 것. R0011 전: 글 만든 때 (그때 arcade_room_post의 규칙)
    // 2) 하루 안의 글이 없으면 그 이름의 가장 최근 글을 돌려준다 (stale: true) — 2026-12-03 사용자 신고 "오락실에서는 채팅이 되는데 게임으로 들어가면
    //    채팅 준비 중에서 멈춘다": 오락실 글의 "오락실로 이동"으로 들어온 사람은 그 글의 채팅을 봐야 한다. 예전에는 글을 만든 지 하루가 지나면
    //    (R0011 전에는 대화가 있어도) 찾지 못해 영영 "준비 중"이었다. 같은 이름으로 새 방 글이 생기면 모듈이 다시 찾아 새 채팅으로 옮긴다
    // 제목 견주기: 제목이 방 이름과 똑같은 글을 먼저 찾고, 없으면 최근 오락실 글 200개에서 제목을 방 이름 규칙(arcadeRoomName — "오락실로 이동"
    //    주소를 만드는 규칙)으로 다듬어 견준다 (예전 오락실 게시판 글을 R0010이 오락실 글로 바꾼 것은 제목에 띄어쓰기·소문자·기호가 있을 수 있다.
    //    서버 arcade_room_post도 띄어쓰기·대소문자는 무시하고 견준다)
    // 글 테이블을 읽기만 하므로 R0011이 없어도, 로그인·비회원 이름이 없어도 된다. R0010 전 DB(오락실 글에 채팅방이 없음)면 null
    async findArcadeChat(room) {
      const name = arcadeRoomName(room);
      if (!name) throw new Error('방 이름은 1~30자의 한글·영문·숫자·-·_로 정해 주세요.');
      await detectPostType();
      if (hasPostType !== true) return null;
      const arcadePosts = () => client.from('tboard_posts').select('id, title, created_at')
        .eq('board', ARCADE_BOARD).eq('post_type', 'arcade');
      let rows = unwrap(await arcadePosts().eq('title', name).order('id', { ascending: false }).limit(5)) ?? [];
      if (!rows.length) {
        const recent = unwrap(await arcadePosts().order('id', { ascending: false }).limit(200)) ?? [];
        rows = recent.filter((p) => arcadeRoomName(p.title) === name).slice(0, 5);
      }
      if (!rows.length) return null;
      const lastActive = await api.arcadeChatReady();
      let rooms = [];
      if (lastActive) {
        const r = await client.from('tboard_chat_rooms').select('id, post_id, last_message_at').in('post_id', rows.map((p) => p.id));
        rooms = r.error ? [] : (r.data ?? []);
      }
      const dayAgo = now().getTime() - 24 * 60 * 60 * 1000;
      const scored = rows.map((p) => {
        const r = rooms.find((x) => Number(x.post_id) === Number(p.id));
        return { p, r, t: Math.max(Date.parse(p.created_at) || 0, Date.parse(r?.last_message_at ?? '') || 0) };
      });
      // 하루 안: 번호가 큰(새) 글부터 (서버와 같음). 없으면 마지막 활동이 가장 늦은 글
      const fresh = scored.find((x) => x.t > dayAgo);
      const pick = fresh ?? scored.reduce((a, b) => (b.t > a.t ? b : a));
      const chatId = pick.r ? Number(pick.r.id) : await api.postChatId(pick.p.id);
      return chatId ? { postId: Number(pick.p.id), chatId, room: name, stale: !fresh } : null;
    },

    // 글의 채팅 고유번호 = 그 글에 붙은 채팅방 번호 (없거나 글을 읽을 수 없으면 null). 이 번호로 enterRoom·listChat·sendChat 등을 부른다
    async postChatId(postId) {
      await detectPostType(); // 게시판 목록을 읽지 않은 화면(게임 화면 등)에서도 글 형식 칸이 있는지 먼저 알아본다
      if (hasPostType !== true) return null;
      try {
        const res = await client.rpc('post_chat_id', { p_post: Number(postId) });
        const n = Number(res.data);
        return !res.error && Number.isSafeInteger(n) && n > 0 ? n : null;
      } catch {
        return null;
      }
    },

    // 글 형식은 만든 뒤 바꿀 수 없다: 수정은 형식 칸을 보내지 않는다 (서버도 막는다)
    // postType: 그 글의 형식 (바꾸지 않고 검사에만 쓴다 — 오락실 글은 제목을 방 이름 규칙으로)
    async updatePost(id, { postType, ...input }) {
      await api.requireLogin();
      const row = validatePost(input);
      if (postType === 'chat') throw new Error('채팅 글은 고칠 수 없어요.');
      if (postType === 'arcade') row.title = arcadeTitle(row.title);
      if (row.content_format === 'page') checkPage(await api.currentUser(), postType ?? DEFAULT_POST_TYPE);
      const data = unwrap(await client.from('tboard_posts').update(row).eq('id', Number(id)).select('id'));
      if (!data.length) throw new Error('내가 쓴 글만 수정할 수 있습니다. (관리자는 모든 글)');
    },

    // 글 삭제. 휴지통(R0007)이 적용된 DB에서는 지우지 않고 휴지통 게시판으로 옮긴다 (서버 함수 post_trash)
    // 적용 전 DB(함수가 없다는 오류)에서는 예전처럼 바로 지운다. 돌려주는 값: { trashed } — 휴지통으로 옮겼으면 true
    async deletePost(id) {
      await api.requireLogin();
      if (hasTrash !== false) {
        const res = await client.rpc('post_trash', { p_id: Number(id) });
        if (!missingFunction(res.error)) {
          unwrap(res);
          hasTrash = true;
          return { trashed: true };
        }
        hasTrash = false;
      }
      const data = unwrap(await client.from('tboard_posts').delete().eq('id', Number(id)).select('id'));
      if (!data.length) throw new Error('내가 쓴 글만 삭제할 수 있습니다. (관리자는 모든 글)');
      return { trashed: false };
    },

    // 휴지통이 적용된 DB인지 (R0007 뒤에만 true. 모를 때는 false → 화면은 예전 글로 안내한다)
    trashReady() {
      return hasTrash === true;
    },

    // ── 휴지통 (관리자) ───────────────────────────────────
    // 휴지통 글 목록 (최근에 삭제한 글이 위). 글마다 trash { from, fromName, by, byName, at, bySelf }
    async listTrash({ page = 1, pageSize = 15 } = {}) {
      const run = (from) => client.from('tboard_posts')
        .select(`${LIST_COLUMNS}, ${TRASH_COLUMNS}${typeColumn()}`, { count: 'exact' })
        .eq('board', TRASH_BOARD)
        .order('trashed_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, from + pageSize - 1);
      let current = Math.max(1, Number(page) || 1);
      let { data, count } = unwrapWithCount(await run((current - 1) * pageSize));
      const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
      if (current > totalPages) {
        current = totalPages;
        ({ data } = unwrapWithCount(await run((current - 1) * pageSize)));
      }
      const t = now();
      return {
        posts: data.map((r) => ({ ...summarize(r, t), trash: trashInfo(r, r) })),
        total: count ?? 0,
        page: current,
        totalPages,
      };
    },

    // 복원. board를 주지 않으면 원래 게시판으로 (원래 게시판이 없어졌으면 서버가 "게시판을 골라 주세요"로 거절한다)
    // 돌려주는 값: 옮겨진 게시판 주소
    async adminRestorePost(id, board = null) {
      if (board && (board === TRASH_BOARD || isChatBoard(board))) throw new Error('복원할 글 게시판을 골라 주세요.');
      return adminRpc('admin_restore_post', { p_id: Number(id), ...(board ? { p_board: String(board) } : {}) });
    },

    // 완전 삭제: 휴지통에 있는 글만 지울 수 있다 (댓글·비회원 비밀번호도 함께 지워지고 되살릴 수 없다)
    async adminPurgePost(id) {
      const user = await api.currentUser();
      if (!user?.isAdmin) throw new Error('관리자만 할 수 있어요.');
      const data = unwrap(await client.from('tboard_posts').delete().eq('id', Number(id)).eq('board', TRASH_BOARD).select('id'));
      if (!data.length) throw new Error('휴지통에 있는 글만 완전히 지울 수 있어요.');
    },

    // 휴지통 비우기 → 지운 글 수
    async adminEmptyTrash() {
      const user = await api.currentUser();
      if (!user?.isAdmin) throw new Error('관리자만 할 수 있어요.');
      return unwrap(await client.from('tboard_posts').delete().eq('board', TRASH_BOARD).select('id')).length;
    },

    // ── 본문 사진 ─────────────────────────────────────────
    // 줄이고 메타 정보를 다시 넣은 JPEG(Blob)를 Storage에 올리고 공개 주소를 돌려준다
    // 경로 규칙(서버 정책과 같게): 회원 u/<회원 id>/<YYYYMM>/<32자리 16진수>.jpg, 비회원 g/<YYYYMM>/<32자리 16진수>.jpg
    // 회원·비회원 모두 올릴 수 있다. 덮어쓰기·지우기는 할 수 없다
    async uploadImage(blob) {
      if (!blob || !blob.size) throw new Error('올릴 사진이 없어요.');
      if (blob.size > LIMITS.imageBytes) throw new Error('사진이 너무 커요. 다른 사진으로 시도해 주세요.');
      const user = await api.currentUser();
      const t = now();
      const month = `${t.getUTCFullYear()}${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
      const random = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      const path = `${user ? `u/${user.id}` : 'g'}/${month}/${random}.jpg`;
      const bucket = client.storage.from(IMAGE_BUCKET);
      // supabase-js는 Blob을 올릴 때 contentType 옵션이 아니라 Blob 자신의 type을 형식으로 보낸다 → type이 다르면 맞춰서 보낸다 (버킷은 image/jpeg만 받는다)
      const body = blob.type === 'image/jpeg' ? blob : new Blob([blob], { type: 'image/jpeg' });
      const { error } = await bucket.upload(path, body, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
      if (error) {
        if (/row-level security|unauthorized|not authorized/i.test(String(error.message ?? ''))) {
          throw new Error('사진을 올리지 못했어요. 잠시 후 다시 시도해 주세요. (너무 많이 올렸거나 저장 공간이 찼을 수 있어요)');
        }
        throw translateError(error);
      }
      return { path, url: bucket.getPublicUrl(path).data.publicUrl };
    },

    // 글 링크를 넣을 때 쓰는 제목 찾기 → [{ id, title, board }] (검색어가 없으면 최신 글)
    async searchPostTitles(q, limit = 8) {
      const keyword = sanitizeKeyword(q);
      let req = client.from('tboard_posts').select('id, title, board').order('id', { ascending: false }).limit(limit);
      if (keyword) req = req.ilike('title', `*${keyword}*`);
      return unwrap(await req) ?? [];
    },

    // ── 비회원 이름 (기기마다 하나, 중복 불가) ──────────
    // guestToken: 브라우저가 만든 무작위 열쇠. 서버는 이 열쇠로 기기를 구분한다

    // 이 이름을 쓸 수 있는지 (다른 비회원·회원이 쓰고 있으면 false)
    async guestNameAvailable(name, guestToken) {
      const text = String(name ?? '').trim();
      if (!text || text.length > LIMITS.name) return false;
      return Boolean(unwrap(await client.rpc('guest_name_available', {
        p_name: text, p_guest_token: String(guestToken ?? ''),
      })));
    },

    // 이 기기의 이름 정하기 / 바꾸기 → 등록된 이름
    async claimGuestName(name, guestToken) {
      const text = requireText(name, '이름', LIMITS.name);
      return unwrap(await client.rpc('guest_claim_name', { p_name: text, p_guest_token: String(guestToken ?? '') }));
    },

    // 이 기기에 등록된 이름 (없으면 null)
    async myGuestName(guestToken) {
      if (!guestToken) return null;
      return unwrap(await client.rpc('guest_my_name', { p_guest_token: String(guestToken) })) ?? null;
    },

    // 나가기: 이 브라우저의 이름을 바로 놓아준다 → 다른 브라우저에서 같은 이름으로 바로 들어올 수 있다 (R0024 guest_leave. 함수가 없으면 조용히 넘어감)
    async leaveGuest(guestToken) {
      if (!guestToken) return;
      try { await client.rpc('guest_leave', { p_guest_token: String(guestToken) }); } catch { /* 무시 */ }
    },

    // ── 비회원 글 (등록된 이름 + 비밀번호, 서버 함수로만 처리) ──
    // 작성자 이름은 서버가 이 기기에 등록된 이름으로 정한다 (name은 화면 검사용)
    // postType: 글 형식 (없으면 게시판-댓글 → 예전 함수 그대로. 다른 형식은 R0009의 새 함수 guest_create_typed_post)
    async guestCreatePost({ name, password, guestToken, postType, ...input }) {
      const guest = validateGuest({ name, password });
      const row = validatePost(input);
      const type = requirePostType(postType, { collections: api.collectionsReady() });
      if (type === 'chat') throw new Error('채팅 글은 채팅방 이름만 써서 만들어요.');
      if (type === 'arcade') row.title = arcadeTitle(row.title);
      if (row.board === NOTICE_BOARD) throw new Error('공지사항은 관리자만 쓸 수 있어요.');
      const args = {
        p_board: row.board, p_title: row.title, p_content: row.content,
        p_password: guest.password, p_guest_token: String(guestToken ?? ''),
        p_content_format: row.content_format,
      };
      if (type === DEFAULT_POST_TYPE) return unwrap(await client.rpc('guest_create_post', args));
      if (!api.postTypesReady()) throw new Error('글 형식은 DB 변경(R0009)이 적용된 뒤에 고를 수 있어요. 새로고침해 주세요.');
      return unwrap(await client.rpc('guest_create_typed_post', { ...args, p_post_type: type }));
    },

    // 수정 화면에 들어가기 전에 비밀번호 확인
    async guestCheckPostPassword(id, password) {
      const ok = unwrap(await client.rpc('guest_check_post_password', {
        p_id: Number(id), p_password: String(password ?? ''),
      }));
      if (!ok) throw new Error('비밀번호가 맞지 않습니다.');
    },

    async guestUpdatePost(id, { password, postType, ...input }) {
      const row = validatePost(input);
      if (postType === 'chat') throw new Error('채팅 글은 고칠 수 없어요.');
      if (postType === 'arcade') row.title = arcadeTitle(row.title);
      unwrap(await client.rpc('guest_update_post', {
        p_id: Number(id), p_password: String(password ?? ''),
        p_board: row.board, p_title: row.title, p_content: row.content,
        p_content_format: row.content_format,
      }));
    },

    // 비회원 글 삭제 (비밀번호 확인). 휴지통(R0007)이 적용된 DB에서는 서버가 지우지 않고 휴지통으로 옮긴다 (함수 이름·인자는 같다)
    async guestDeletePost(id, password) {
      unwrap(await client.rpc('guest_delete_post', { p_id: Number(id), p_password: String(password ?? '') }));
      return { trashed: api.trashReady() };
    },

    // contentFormat 'html'(편집기로 쓴 댓글)은 R0005 뒤에만 보낸다. 일반 텍스트는 예전 인자 그대로 (R0005 전 DB에서도 된다)
    async guestAddComment(postId, { name, password, content, contentFormat = 'text', guestToken }) {
      const guest = validateGuest({ name, password });
      const row = validateComment({ content, contentFormat });
      if (row.content_format === 'html' && !api.commentsRichReady()) throw new Error('편집기 댓글은 DB 변경(R0005)이 적용된 뒤에 쓸 수 있어요. 새로고침해 주세요.');
      return unwrap(await client.rpc('guest_create_comment', {
        p_post_id: Number(postId), p_content: row.content, p_password: guest.password,
        p_guest_token: String(guestToken ?? ''),
        ...(row.content_format === 'html' ? { p_content_format: 'html' } : {}),
      }));
    },

    async guestDeleteComment(commentId, password) {
      unwrap(await client.rpc('guest_delete_comment', {
        p_id: Number(commentId), p_password: String(password ?? ''),
      }));
    },

    // ── 댓글 ──────────────────────────────────────────────
    async addComment(postId, { content, contentFormat = 'text' }) {
      await api.requireLogin();
      const row = validateComment({ content, contentFormat });
      if (row.content_format === 'html' && !api.commentsRichReady()) throw new Error('편집기 댓글은 DB 변경(R0005)이 적용된 뒤에 쓸 수 있어요. 새로고침해 주세요.');
      // 일반 텍스트 댓글은 형식 칸을 보내지 않는다 (R0005 전 DB에는 칸이 없다. 칸의 기본값이 text)
      const insert = { post_id: Number(postId), content: row.content, ...(row.content_format === 'html' ? { content_format: 'html' } : {}) };
      const data = unwrap(await client.from('tboard_comments').insert(insert).select('id').single());
      return data.id;
    },

    // 편집기 댓글을 쓸 수 있는지 (DB에 R0005가 적용되어 댓글 형식 칸을 읽었을 때만 true. 글을 한 번 읽은 뒤에 알 수 있다)
    commentsRichReady() {
      return hasCommentFormat === true;
    },

    async deleteComment(commentId) {
      await api.requireLogin();
      const data = unwrap(await client.from('tboard_comments').delete().eq('id', Number(commentId)).select('id'));
      if (!data.length) throw new Error('내가 쓴 댓글만 삭제할 수 있습니다. (관리자는 모든 댓글)');
    },

    // ── 게시판 목록 ──────────────────────────────────────
    // DB에서 게시판 목록을 읽어 BOARDS를 바꾼다. 실패하면 지금 목록을 그대로 쓴다
    // 비공개 게시판은 볼 수 있는 사람(허용 회원·관리자)에게만 서버가 돌려준다
    // 종류 칸(kind)이 없는 DB(R0003 전)면 칸을 빼고 다시 읽고 예전 채팅 메뉴 방식으로 동작한다
    // recheck: 상위 칸이 없다고 기억해 두었어도 다시 알아본다 (관리자 게시판 탭. 화면을 연 채 R0008을 적용한 경우)
    // 종류 칸이 R0010으로 없어진 DB도 같다: 종류 칸만 빼고(상위 칸은 그대로) 다시 읽고, 글 형식 칸이 있으면 모아 보기 방식이 된다 (collectionsReady)
    async loadBoards({ recheck = false } = {}) {
      if (recheck && hasTree === false) hasTree = undefined;
      const read = (columns) => client.from('tboard_boards').select(columns).order('sort');
      const lacks = (res, column) => Boolean(res?.error) && new RegExp(`\\b${column}\\b`).test(String(res.error.message ?? ''));
      // 상위 칸(parent_slug, R0008)·종류 칸(kind, R0003 뒤 ~ R0010 전)이 있으면 같이 읽고, "칸이 없다"는 오류면 그 칸만 빼고 다시 읽는다
      let withTree = hasTree !== false;
      let withKind = hasKindColumn !== false;
      // 게시판 종류 칸(board_type·docs_path, R0012)도 같은 방식으로: 없다는 오류면 빼고 다시 읽는다 (그때 모든 게시판이 일반)
      if (recheck && hasBoardType === false) hasBoardType = undefined;
      let withType = hasBoardType !== false;
      if (recheck && hasPostSort === false) hasPostSort = undefined;
      let withSort = hasPostSort !== false;
      if (recheck && hasListStyle === false) hasListStyle = undefined;
      let withStyle = hasListStyle !== false;
      let res = null;
      for (let i = 0; i < 6; i += 1) {
        res = await read(`slug, name, sort, is_private${withKind ? ', kind' : ''}${withTree ? ', parent_slug' : ''}${withType ? ', board_type, docs_path' : ''}${withSort ? ', post_sort' : ''}${withStyle ? ', list_style' : ''}`);
        if (withStyle && lacks(res, 'list_style')) { hasListStyle = false; withStyle = false; continue; }
        if (withSort && lacks(res, 'post_sort')) { hasPostSort = false; withSort = false; continue; }
        if (withType && (lacks(res, 'board_type') || lacks(res, 'docs_path'))) { hasBoardType = false; withType = false; continue; }
        if (withTree && lacks(res, 'parent_slug')) { hasTree = false; withTree = false; continue; }
        if (withKind && lacks(res, 'kind')) { hasKindColumn = false; withKind = false; continue; }
        break;
      }
      if (!res.error) {
        if (withType) hasBoardType = true;
        if (withSort) hasPostSort = true;
        if (withStyle) hasListStyle = true;
        if (withTree) hasTree = true;
        if (withKind) hasKindColumn = true;
      }
      if (res.error) res = await read('slug, name, sort');
      const { data, error } = res;
      if (!error) setBoards(data);
      await Promise.all([detectTrash(), detectPostType(), detectPostHide(), detectCalendar()]);
      collectionMode = api.collectionsReady();
      return BOARDS;
    },

    // 게시판마다 글 순서를 고를 수 있는지 (DB에 R0027이 적용되어 post_sort 칸을 읽었을 때만 true)
    postSortReady() {
      return hasPostSort === true;
    },

    // 게시판 글 순서 바꾸기 (R0027 뒤, 관리자만): sort = id_desc | created_desc | created_asc
    async adminSetBoardSort(slug, sort) {
      if (!api.postSortReady()) throw new Error('글 순서는 DB 변경(R0027)이 적용된 뒤에 고를 수 있어요.');
      if (!POST_SORTS.some((x) => x.value === sort)) throw new Error('글 순서를 골라 주세요.');
      await adminRpc('admin_set_board_sort', { p_slug: String(slug), p_sort: sort });
      await api.loadBoards();
    },

    // ── 캘린더 게시판 (R0032) ──
    // 캘린더(일정 표)와 알림(웹 푸시 표)을 쓸 수 있는지 (DB에 R0032가 적용됐을 때만 true)
    calendarReady() {
      return hasCalendar === true;
    },

    // 게시판들의 [from, to] 날짜 사이에 걸치는 일정 (반복 규칙 그대로, 펼치기는 화면이) → [모델 + post]
    async listEvents({ boards, from, to }) {
      if (!api.calendarReady()) return [];
      const list = (boards ?? []).filter(Boolean);
      if (!list.length) return [];
      const res = await client.from('tboard_events')
        .select(`${EVENT_COLUMNS}, post:tboard_posts!tboard_events_post_id_fkey!inner(id, title, board, author, user_id, is_guest, created_at)`)
        .in('post.board', list)
        .lt('start_at', kstIso(addDays(to, 1)))
        .or(`last_date.is.null,last_date.gte.${from}`)
        .order('start_at')
        .limit(1000);
      return unwrap(res).map((r) => ({ ...eventFromRow(r), post: Array.isArray(r.post) ? r.post[0] : r.post }));
    },

    // J-Photo 블로그 글 (R0035): 글 하나의 사진 글 정보 + 사진 칸 + 서명 주소. 사진 글이 아니거나 R0035 전이면 null
    async getPhotoTrip(postId) {
      const id = Number(postId);
      const head = await client.from('tboard_photo_posts')
        .select('visibility, style, event_name, thoughts, story, story_at, ready').eq('post_id', id).maybeSingle();
      if (head.error || !head.data) return null;
      const rows = await client.from('tboard_photo_items')
        .select('seq, taken_at, lat, lng, loc_kind, place, memo, path').eq('post_id', id).order('seq');
      const items = rows.error ? [] : rows.data ?? [];
      return { ...head.data, items };
    },

    // 사진 글의 사진 서명 주소 → Map(경로 → 주소 또는 null). 글을 볼 수 있는 사람만 서버 정책을 통과한다
    async photoUrls(paths) {
      const out = new Map();
      const list = [...new Set(paths ?? [])].filter(Boolean);
      if (!list.length) return out;
      try {
        const res = await client.storage.from('tboard-photo-trips').createSignedUrls(list, 3600);
        for (const r of res.error ? [] : res.data ?? []) if (r && !r.error && r.signedUrl) out.set(r.path, r.signedUrl);
      } catch { /* 자리 표시만 보인다 */ }
      for (const p of list) if (!out.has(p)) out.set(p, null);
      return out;
    },

    // 내 가족 (R0035): 내가 가족으로 정한 회원이 내 "가족" 공개 글을 본다
    async familyList() {
      const rows = unwrap(await client.rpc('family_list'));
      return (rows ?? []).map((r) => ({ id: r.user_id, name: r.name }));
    },
    async familyFind(name) {
      const q = String(name ?? '').trim();
      if (!q) throw new Error('찾을 닉네임을 입력해 주세요.');
      const rows = unwrap(await client.rpc('family_find', { p_name: q }));
      return (rows ?? []).map((r) => ({ id: r.user_id, name: r.name }));
    },
    async familyAdd(memberId) {
      unwrap(await client.rpc('family_add', { p_member: memberId }));
    },
    async familyRemove(memberId) {
      unwrap(await client.rpc('family_remove', { p_member: memberId }));
    },

    // 글 하나의 일정 (없거나 R0032 전이면 null)
    async getEvent(postId) {
      if (!api.calendarReady()) return null;
      const res = await client.from('tboard_events').select(EVENT_COLUMNS).eq('post_id', Number(postId)).maybeSingle();
      if (res.error) return null;
      return eventFromRow(res.data);
    },

    // 글 + 일정 한 번에 저장 (새 글이면 post.id 없이) → 글 번호. parent: 원래 반복 일정을 같이 고칠 값 (나누기)
    async saveEvent({ post, event, parent = null }) {
      await api.requireLogin();
      if (!api.calendarReady()) throw new Error('캘린더는 DB 변경(R0032)이 적용된 뒤에 쓸 수 있어요. 새로고침해 주세요.');
      const row = validatePost(post);
      validateEvent(event);
      const p = { board: row.board, title: row.title, content: row.content, content_format: row.content_format };
      if (post.id) p.id = Number(post.id);
      if (post.postType && post.postType !== DEFAULT_POST_TYPE && api.postTypesReady()) p.post_type = post.postType;
      const id = unwrap(await client.rpc('calendar_save_event', { p_post: p, p_event: eventToRow(event), p_parent: parent }));
      return Number(id);
    },

    // 반복 일정의 규칙·제외 날짜만 고치기 ("이 일정만 삭제"·"이 일정 및 향후 삭제"·되돌리기)
    async updateEventSeries(parent) {
      await api.requireLogin();
      const data = unwrap(await client.from('tboard_events')
        .update({ rrule: parent.rrule, exdates: parent.exdates, last_date: parent.last_date, updated_at: new Date().toISOString() })
        .eq('post_id', Number(parent.post_id)).select('post_id'));
      if (!data.length) throw new Error('내가 쓴 일정만 고칠 수 있어요. (관리자는 모든 일정)');
    },

    // ── 알림 (R0032, J-Board 공통, 기획 v1.7): 웹 푸시 기기 · 게시판 알림 설정 · 상단 🔔 알림함 ──
    // 서버 함수 push-send가 만든 공개 키 (VAPID)
    async pushPublicKey() {
      if (pushKey) return pushKey;
      const { data, error } = await client.functions.invoke(PUSH_FUNCTION, { body: { action: 'key' } });
      if (error || !data?.publicKey) throw new Error('알림 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      pushKey = data.publicKey;
      return pushKey;
    },
    // 이 기기로 알림 받기 등록 (sub = PushSubscription.toJSON()). 같은 기기를 다른 회원이 쓰던 것이면 지금 회원으로 넘겨받는다
    async pushSubscribe(sub) {
      await api.requireLogin();
      unwrap(await client.rpc('push_subscribe', {
        p_endpoint: sub.endpoint, p_p256dh: sub.keys?.p256dh, p_auth: sub.keys?.auth,
        p_user_agent: (globalThis.navigator?.userAgent ?? '').slice(0, 300),
      }));
    },
    // 이 기기 끄기 (내 기기만 지워진다)
    async pushUnsubscribe(endpoint) {
      if (!endpoint) return;
      await client.from('common_push_subscriptions').delete().eq('endpoint', endpoint);
    },
    // 내 기기 목록 [{ id, user_agent, last_ok_at, created_at, endpoint }]
    async pushMyDevices() {
      if (!api.calendarReady()) return [];
      return unwrap(await client.from('common_push_subscriptions').select('id, user_agent, last_ok_at, created_at, endpoint').order('created_at'));
    },
    async pushDeleteDevice(id) {
      unwrap(await client.from('common_push_subscriptions').delete().eq('id', Number(id)).select('id'));
    },
    // 내 기기들로 시험 알림 → { sent, devices }
    async pushTest() {
      await api.requireLogin();
      const { data, error } = await client.functions.invoke(PUSH_FUNCTION, { body: { action: 'test' } });
      if (error) {
        let msg = '시험 알림을 보내지 못했어요.';
        try { msg = (await error.context?.json?.())?.error ?? msg; } catch { /* 그대로 */ }
        throw new Error(msg);
      }
      return data;
    },
    // 내 게시판 알림 설정 → { 게시판: Set(항목) }
    async boardAlerts() {
      if (!api.calendarReady() || !(await api.currentUser())) return {};
      const res = await client.from('tboard_board_alerts').select('board_slug, item');
      const out = {};
      for (const r of res.error ? [] : res.data) (out[r.board_slug] ??= new Set()).add(r.item);
      return out;
    },
    async setBoardAlert(slug, item, on) {
      await api.requireLogin();
      if (!ALERT_ITEMS[item]) throw new Error('알림 항목을 골라 주세요.');
      const me = await api.currentUser();
      if (on) {
        const res = await client.from('tboard_board_alerts').insert({ user_id: me.id, board_slug: String(slug), item });
        if (res.error && res.error.code !== '23505') unwrap(res);
      } else {
        unwrap(await client.from('tboard_board_alerts').delete().eq('board_slug', String(slug)).eq('item', item));
      }
    },
    // 🔔 알림함: 최근 30일, 20줄씩 (before = 이 번호보다 앞의 것)
    async notifications({ before = null, limit = 20 } = {}) {
      if (!api.calendarReady()) return [];
      let q = client.from('common_notifications').select('id, kind, board_slug, post_id, title, body, url, created_at, read_at')
        .gte('created_at', new Date(Date.now() - 30 * 86_400_000).toISOString())
        .order('id', { ascending: false }).limit(limit);
      if (before) q = q.lt('id', Number(before));
      return unwrap(await q);
    },
    async unreadCount() {
      if (!api.calendarReady()) return 0;
      const res = await client.from('common_notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
      return res.error ? 0 : res.count ?? 0;
    },
    // 읽음 표시 (id 없으면 모두)
    async markRead(id = null) {
      let q = client.from('common_notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
      if (id) q = q.eq('id', Number(id));
      unwrap(await q);
    },

    // 게시판마다 목록 모양(리스트형·인스타형)을 고를 수 있는지 (DB에 R0028이 적용되어 list_style 칸을 읽었을 때만 true)
    listStyleReady() {
      return hasListStyle === true;
    },

    // 게시판 목록 모양 바꾸기 (R0028 뒤, 관리자만): style = list | feed
    async adminSetBoardListStyle(slug, style) {
      if (!api.listStyleReady()) throw new Error('목록 모양은 DB 변경(R0028)이 적용된 뒤에 고를 수 있어요.');
      if (!LIST_STYLES.some((x) => x.value === style)) throw new Error('목록 모양을 골라 주세요.');
      await adminRpc('admin_set_board_list_style', { p_slug: String(slug), p_style: style });
      await api.loadBoards();
    },

    // 목록에서 주소만 있는 글을 눌러 바로 주소로 갈 때 조회수를 센다 (글 화면을 거치지 않으므로). 실패해도 조용히
    async countView(id) {
      const postId = Number(id);
      if (!Number.isInteger(postId) || postId < 1) return false;
      try { return !(await client.rpc('increment_views', { p_id: postId })).error; } catch { return false; }
    },

    // 게시판 종류(일반·폴더·종합·문서)를 쓸 수 있는지 (DB에 R0012가 적용되어 종류 칸을 읽었을 때만 true)
    boardTypesReady() {
      return hasBoardType === true;
    },

    // 게시판 상하위 관계를 쓸 수 있는지 (DB에 R0008이 적용되어 상위 칸을 읽었을 때만 true)
    boardTreeReady() {
      return hasTree === true;
    },

    // 채팅형 게시판 방식인지 (DB에 R0003이 적용되어 게시판 종류를 읽었을 때만 true)
    chatBoardsReady() {
      return hasKindColumn === true;
    },

    // ── 관리자 ────────────────────────────────────────────
    async isAdmin() {
      return Boolean((await api.currentUser())?.isAdmin);
    },

    // 모든 회원: [{ id, email, name, created_at, last_sign_in_at, is_admin, post_count, comment_count }]
    async adminListMembers() {
      return (await adminRpc('admin_list_members')) ?? [];
    },

    // 등록된 비회원 이름: [{ guest_hash, name, last_seen_at, chat_count }]
    async adminListGuests() {
      return (await adminRpc('admin_list_guests')) ?? [];
    },

    // 회원 탈퇴: 계정은 지우고 글·댓글은 '탈퇴한 회원'으로 남는다
    async adminDeleteMember(userId) {
      const user = await api.currentUser();
      if (user?.id === userId) throw new Error('자기 계정은 탈퇴시킬 수 없어요.');
      await adminRpc('admin_delete_member', { p_user_id: userId });
    },

    // Claude Code 루틴 실행 (관리자 화면 Chat Api 단추는 CHAT, 2026-12-07 작업 로그 64·65장)
    // Supabase Edge Function ttt001md-api를 부른다. 관리자 확인·1분 1회 제한·기록은 함수(R0021 DB 함수)가 한다
    // → { sessionUrl } (claude.ai 주소일 때만, 아니면 null). 실패하면 서버가 준 한국어 오류, 429면 err.waitSeconds
    // routine: 'MD'(루틴 TTT001MD) 또는 'CHAT'(루틴 TTT001CHAT) — 함수 버전 9부터 본문 { routine }으로 고른다 (TDba 안내 2026-12-07)
    async adminFireRoutine(routine) {
      const name = String(routine ?? '').toUpperCase();
      if (!ROUTINES.includes(name)) throw new Error('알 수 없는 루틴이에요.');
      const user = await api.currentUser();
      if (!user?.isAdmin) throw new Error('관리자만 할 수 있어요.');
      if (typeof client.functions?.invoke !== 'function') throw new Error('함수를 부를 수 없어요.');
      let res;
      try {
        res = await client.functions.invoke(ROUTINE_MD_FUNCTION, { body: { routine: name } });
      } catch {
        throw new Error('루틴 함수에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.');
      }
      const { data, error } = res ?? {};
      if (!error) return { sessionUrl: claudeSessionUrl(data?.session_url) };
      const status = Number(error.context?.status) || null;
      let body = null;
      try { body = typeof error.context?.json === 'function' ? await error.context.json() : null; } catch { body = null; }
      const fallback = status === 401 ? '로그인이 필요해요.' : status === 403 ? '관리자만 할 수 있어요.' : status === 429 ? '잠시 뒤에 다시 눌러 주세요.'
        : status ? '루틴을 실행하지 못했어요. 잠시 뒤 다시 시도해 주세요.' : '루틴 함수에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
      const err = new Error(typeof body?.error === 'string' && body.error.trim() ? body.error.trim().slice(0, 200) : fallback);
      err.status = status;
      err.waitSeconds = status === 429 ? Math.max(1, Math.min(3600, Number(body?.wait_seconds) || 60)) : null;
      throw err;
    },

    // NIM 봇 방에서 답 받기 (관리자만). 함수가 방의 최근 대화를 DB에서 읽어 NIM에 묻고 답을 봇 글로 남긴다
    // → true(답 저장됨) / 실패하면 한국어 오류, 429면 err.status = 429
    async askNim(roomId, model = '') {
      const room = Number(roomId);
      const picked = cleanNimModel(model);
      if (!Number.isSafeInteger(room) || room < 1) throw new Error('방 번호가 올바르지 않아요.');
      const user = await api.currentUser();
      if (!user?.isAdmin) throw new Error('관리자만 할 수 있어요.');
      if (typeof client.functions?.invoke !== 'function') throw new Error('함수를 부를 수 없어요.');
      let res;
      try {
        res = await client.functions.invoke(NIM_FUNCTION, { body: picked ? { room_id: room, model: picked } : { room_id: room } });
      } catch {
        throw new Error('NIM 함수에 연결하지 못했어요. 잠시 뒤 다시 보내 주세요.');
      }
      const { error } = res ?? {};
      if (!error) return true;
      const status = Number(error.context?.status) || null;
      let body = null;
      try { body = typeof error.context?.json === 'function' ? await error.context.json() : null; } catch { body = null; }
      const fallback = status === 429 ? 'NVIDIA 사용 한도에 걸렸어요. 잠시 뒤 다시 보내 주세요.'
        : status === 403 ? '관리자만 할 수 있어요.' : 'NIM이 답하지 못했어요. 잠시 뒤 다시 보내 주세요.';
      const err = new Error(typeof body?.error === 'string' && body.error.trim() ? body.error.trim().slice(0, 200) : fallback);
      err.status = status;
      throw err;
    },

    // NIM 봇 방에서 고를 수 있는 모델 목록 (관리자만) → { models: [...], default: '기본 모델' }
    // 함수가 NVIDIA 목록을 받아 대화용이 아닌 모델을 뺀다. 실패하면 오류 (기본 모델만 쓰면 된다)
    async nimModels(roomId) {
      const user = await api.currentUser();
      if (!user?.isAdmin) throw new Error('관리자만 할 수 있어요.');
      if (typeof client.functions?.invoke !== 'function') throw new Error('함수를 부를 수 없어요.');
      let res;
      try {
        res = await client.functions.invoke(NIM_FUNCTION, { body: { action: 'models', room_id: Number(roomId) } });
      } catch {
        throw new Error('모델 목록을 받지 못했어요.');
      }
      const { data, error } = res ?? {};
      if (error) throw new Error('모델 목록을 받지 못했어요.');
      const models = [...new Set((Array.isArray(data?.models) ? data.models : []).map(cleanNimModel).filter(Boolean))];
      const def = cleanNimModel(data?.default) || models[0] || '';
      return { models: def && !models.includes(def) ? [def, ...models] : models, default: def };
    },

    // 비회원 탈퇴: 등록된 이름만 해제한다 (글·채팅은 그대로)
    async adminDeleteGuest(guestHash) {
      await adminRpc('admin_delete_guest', { p_guest_hash: String(guestHash) });
    },

    // 관리자 지정(true)·해제(false)
    async adminSetAdmin(userId, isAdmin) {
      await adminRpc('admin_set_admin', { p_user_id: userId, p_admin: Boolean(isAdmin) });
      cachedUser = undefined; // 자기 자신을 바꿨을 수도 있으니 다시 확인
    },

    // kind: 'board'(글 게시판, 기본) 또는 'chat'(채팅형 게시판, R0003 뒤 ~ R0010 전). 만든 뒤에는 바꿀 수 없다
    // type·docsPath: 게시판 종류(R0012 뒤). 일반이 아니면 만든 뒤 admin_set_board_type을 부른다 (실패하면 일반 게시판으로 남고 오류로 알린다)
    async adminCreateBoard({ slug, name, kind = 'board', type = DEFAULT_BOARD_TYPE, docsPath = null }) {
      const s = requireBoardSlug(slug);
      const t = type || DEFAULT_BOARD_TYPE;
      if (!BOARD_TYPES.some((x) => x.value === t)) throw new Error('게시판 종류를 골라 주세요.');
      if (t !== DEFAULT_BOARD_TYPE && !api.boardTypesReady()) throw new Error('게시판 종류(폴더·종합·문서)는 DB 변경(R0012)이 적용된 뒤에 고를 수 있어요.');
      if (t === 'calendar' && !api.calendarReady()) throw new Error('캘린더 게시판은 DB 변경(R0032)이 적용된 뒤에 만들 수 있어요.');
      const path = t === 'docs' ? cleanDocsPath(docsPath) : null;
      if (BOARDS.some((b) => b.slug === s)) throw new Error('이미 있는 게시판 주소예요.');
      const k = kind || 'board';
      if (!BOARD_KINDS.includes(k)) throw new Error('게시판 종류를 골라 주세요.');
      const args = { p_slug: s, p_name: requireText(name, '게시판 이름', LIMITS.boardName) };
      // 모아 보기 방식(R0010 뒤)에는 게시판 종류가 없다 (종류를 보내지 않는다)
      if (hasKindColumn) args.p_kind = k;
      else if (k !== 'board' && !api.collectionsReady()) throw new Error('채팅 게시판은 DB 변경(R0003)이 적용된 뒤에 만들 수 있어요.');
      await adminRpc('admin_create_board', args);
      if (t !== DEFAULT_BOARD_TYPE) {
        try {
          await adminRpc('admin_set_board_type', { p_slug: s, p_type: t, p_docs_path: path });
        } catch (err) {
          await api.loadBoards();
          throw new Error(`게시판은 만들었지만 종류를 바꾸지 못해 일반 게시판으로 남았어요. 수정 화면에서 다시 골라 주세요. (${err.message})`);
        }
      }
      await api.loadBoards();
    },

    // 게시판 종류 바꾸기 (R0012 뒤): type = normal | folder | aggregate | docs, docsPath = 문서 게시판의 Docs 아래 폴더
    // 글이 있는 게시판은 일반만(서버 트리거가 다시 막는다), 공지사항·휴지통·채팅·오락실은 늘 일반
    async adminSetBoardType(slug, { type = DEFAULT_BOARD_TYPE, docsPath = null } = {}) {
      if (!api.boardTypesReady()) throw new Error('게시판 종류(폴더·종합·문서)는 DB 변경(R0012)이 적용된 뒤에 고를 수 있어요.');
      const t = type || DEFAULT_BOARD_TYPE;
      if (!BOARD_TYPES.some((x) => x.value === t)) throw new Error('게시판 종류를 골라 주세요.');
      if (t !== DEFAULT_BOARD_TYPE && FIXED_NORMAL_BOARDS.includes(slug)) throw new Error('공지사항·휴지통·채팅·오락실 게시판은 늘 일반 게시판이에요.');
      if (t === 'calendar' && !api.calendarReady()) throw new Error('캘린더 게시판은 DB 변경(R0032)이 적용된 뒤에 고를 수 있어요.');
      const path = t === 'docs' ? cleanDocsPath(docsPath) : null;
      await adminRpc('admin_set_board_type', { p_slug: String(slug), p_type: t, p_docs_path: path });
      await api.loadBoards();
    },

    // ── 문서 삭제 요청 (R0013, 2026-12-04 작업 로그 45장) ──
    // 파일은 바로 지워지지 않는다: DB 표에 요청만 적고, TBoard 작업자가 "문서게시판 삭제 파일 정리해줘"를 받으면 저장소에서 지운다
    // 대기 중인 요청 → { ready, items: [{ id, path, requestedBy, requestedAt, devDeletedAt, note }] }
    // 관리자가 아니거나 함수가 없거나(적용 전) 읽기에 실패하면 ready: false (화면은 단추를 그리지 않는다. 일반 회원·비회원은 서버에 묻지도 않는다)
    async docDeleteRequests() {
      const off = { ready: false, items: [] };
      if (hasDocDelete === false) return off;
      const user = await api.currentUser();
      if (!user?.isAdmin) return off;
      let res;
      try { res = await client.rpc('admin_list_doc_delete_requests'); } catch { return off; }
      if (missingFunction(res.error)) { hasDocDelete = false; return off; }
      if (res.error) return off;
      hasDocDelete = true;
      return {
        ready: true,
        items: (res.data ?? []).map((r) => ({
          id: r.id, path: r.doc_path, requestedBy: r.requested_by_name, requestedAt: r.requested_at, devDeletedAt: r.dev_deleted_at ?? null, note: r.note ?? null,
        })),
      };
    },
    // ── 서버 관리 (R0042·R0043, 2026-12-26 사용자 요청): 운영 서버의 로그인·게시판·오락실 켬/끔 ──
    // → { ready, switchesReady, prod_login, prod_boards, prod_arcade, updatedAt }. 함수가 없으면(R0042 전) ready: false, 게시판·오락실 값이 없으면(R0043 전) switchesReady: false.
    // 없는 값은 켬으로 본다. 그 밖의 오류는 던진다
    async serverSettings() {
      const { data, error } = await client.rpc('server_settings');
      if (error?.code === 'PGRST202' || error?.code === '42883') return serverSettingsOf(null);
      if (error) throw translateError(error);
      return serverSettingsOf(data ?? {});
    },
    // name: 'prod_login' | 'prod_boards' | 'prod_arcade'
    async adminSetServerSwitch(name, open) {
      return serverSettingsOf(unwrap(await (name === 'prod_login'
        ? client.rpc('admin_set_prod_login', { p_open: Boolean(open) })
        : client.rpc('admin_set_server_switch', { p_name: name, p_open: Boolean(open) }))));
    },
    // ── 메인 그림 관리 (R0037, 2026-12-20 사용자 요청): 저장소 tboard-home-images + 표 tboard_home_images ──
    homeImagesReady() { return hasHomeImages === true; },
    homeImageUrl(path) { return client.storage.from('tboard-home-images').getPublicUrl(path).data.publicUrl; },
    homeImageNameReady() { return hasHomeImageName === true; },
    // 지금 첫 화면에 쓰는 그림 → { id, url, mime, name, effect } 또는 null(기본 그림). 표가 없으면(R0037 전) null
    // 이름·효과 칸(R0038)이 없으면 그 칸 없이 다시 읽는다
    async currentHomeImage() {
      const read = (cols) => client.from('tboard_home_images').select(cols).eq('is_current', true).limit(1);
      let res = hasHomeImageName === false ? { error: true } : await read('id, path, mime, name, effect');
      if (!res.error) hasHomeImageName = true;
      else if (hasHomeImageName !== true) { res = await read('id, path, mime'); if (!res.error) hasHomeImageName = false; }
      if (res.error) { if (hasHomeImages === undefined) hasHomeImages = false; return null; }
      hasHomeImages = true;
      const row = (res.data ?? [])[0];
      return row ? { id: row.id, url: api.homeImageUrl(row.path), mime: row.mime, name: row.name ?? '', effect: row.effect ?? 'none' } : null;
    },
    // 관리자 목록 → { ready, nameReady, items: [{ id, url, mime, width, height, bytes, current, createdAt, createdBy, name, effect }] }
    async adminHomeImages() {
      const base = 'id, path, mime, width, height, bytes, is_current, created_at, created_by_name';
      const read = (cols) => client.from('tboard_home_images').select(cols).order('id', { ascending: false });
      let res = hasHomeImageName === false ? { error: true } : await read(`${base}, name, effect`);
      if (!res.error) hasHomeImageName = true;
      else if (hasHomeImageName !== true) { res = await read(base); if (!res.error) hasHomeImageName = false; }
      if (res.error) { hasHomeImages = false; return { ready: false, nameReady: false, items: [] }; }
      hasHomeImages = true;
      return { ready: true, nameReady: hasHomeImageName === true, items: (res.data ?? []).map((r) => ({ id: r.id, path: r.path, url: api.homeImageUrl(r.path), mime: r.mime, width: r.width, height: r.height, bytes: r.bytes, current: r.is_current, createdAt: r.created_at, createdBy: r.created_by_name, name: r.name ?? '', effect: r.effect ?? 'none' })) };
    },
    // 그림 올리기 + 등록: blob은 화면이 준비한 JPEG(줄인 사진) 또는 GIF 원본 → 새 번호
    async adminUploadHomeImage(blob, { mime, width = null, height = null } = {}) {
      if (!blob || !blob.size) throw new Error('올릴 그림이 없어요.');
      if (!['image/jpeg', 'image/gif'].includes(mime)) throw new Error('JPEG·GIF만 올릴 수 있어요.');
      if (blob.size > 10 * 1024 * 1024) throw new Error('그림이 너무 커요. 10MB까지 올릴 수 있어요.');
      const random = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      const path = `h/${random}.${mime === 'image/gif' ? 'gif' : 'jpg'}`;
      const body = blob.type === mime ? blob : new Blob([blob], { type: mime });
      const bucket = client.storage.from('tboard-home-images');
      const up = await bucket.upload(path, body, { contentType: mime, cacheControl: '31536000', upsert: false });
      if (up.error) throw translateError(up.error);
      try {
        return await adminRpc('admin_add_home_image', { p_path: path, p_mime: mime, p_width: width || 0, p_height: height || 0, p_bytes: blob.size });
      } catch (err) {
        await bucket.remove([path]).catch(() => {}); // 등록에 실패하면 올린 파일도 지운다
        throw err;
      }
    },
    async adminSetHomeImage(id) { await adminRpc('admin_set_home_image', { p_id: id ?? null }); },
    // 이름(30자까지)·첫 화면 효과('none'|'snow') 바꾸기 (R0038)
    async adminUpdateHomeImage(id, { name = '', effect = 'none' } = {}) {
      const clean = String(name ?? '').trim();
      if (clean.length > 30) throw new Error('그림 이름은 30자까지 쓸 수 있어요.');
      if (!['none', 'snow'].includes(effect)) throw new Error('효과가 올바르지 않아요.');
      await adminRpc('admin_update_home_image', { p_id: id, p_name: clean, p_effect: effect });
    },
    // 그림 바꾸기: DB에 "파일 교체" 함수가 없어 기존 함수로 — 새 그림 올리기 → 이름·효과 옮기기 → 쓰던 그림이면 새 그림을 쓰기 → 옛 그림 지우기.
    // 중간에 실패하면 옛 그림은 그대로 남는다 (새 번호가 생기는 것만 다름)
    async adminReplaceHomeImage(oldId, blob, meta, { name = '', effect = 'none', wasCurrent = false, nameReady = false } = {}) {
      const newId = await api.adminUploadHomeImage(blob, meta);
      try {
        if (nameReady) await api.adminUpdateHomeImage(newId, { name, effect });
        if (wasCurrent) await api.adminSetHomeImage(newId);
      } catch (err) {
        await api.adminDeleteHomeImage(newId).catch(() => {}); // 못 옮겼으면 새 그림을 도로 지우고 옛 그림 유지
        throw err;
      }
      await api.adminDeleteHomeImage(oldId);
      return newId;
    },
    async adminDeleteHomeImage(id) {
      const path = await adminRpc('admin_delete_home_image', { p_id: id });
      if (path) await client.storage.from('tboard-home-images').remove([path]).catch(() => {});
    },

    // ── 문서 이동 요청 (R0036, 2026-12-20 기획서 "확인완료"): 관리자만, 실제 이동은 TBoard 작업자가 "기획서 정리해줘"로 ──
    // 대기 목록 → { ready, items: [{ path, to, requestedBy, devMovedAt }] }. 관리자가 아니거나 R0036 전이면 ready: false (단추 없음)
    async docMoveRequests() {
      const off = { ready: false, items: [] };
      if (hasDocMove === false) return off;
      const user = await api.currentUser();
      if (!user?.isAdmin) return off;
      let res;
      try { res = await client.rpc('admin_list_doc_move_requests'); } catch { return off; }
      if (missingFunction(res.error)) { hasDocMove = false; return off; }
      if (res.error) return off;
      hasDocMove = true;
      return { ready: true, items: (res.data ?? []).map((r) => ({ id: r.id, path: r.doc_path, to: r.to_dir, requestedBy: r.requested_by_name, requestedAt: r.requested_at, devMovedAt: r.dev_moved_at ?? null })) };
    },
    async requestDocMove(docPath, toDir) {
      const data = await adminRpc('admin_request_doc_move', { p_path: cleanDocDeletePath(docPath), p_to: cleanDocDeletePath(String(toDir ?? '').replace(/\/+$/, '')) });
      return { id: data?.id ?? null, created: Boolean(data?.created) };
    },
    async cancelDocMove(docPath) {
      return Boolean(await adminRpc('admin_cancel_doc_move', { p_path: cleanDocDeletePath(docPath) }));
    },
    // 삭제 요청 추가 (이미 대기 중이면 그대로) → { id, path, created }
    async requestDocDelete(docPath) {
      const path = cleanDocDeletePath(docPath);
      const data = await adminRpc('admin_request_doc_delete', { p_path: path });
      return { id: data?.id ?? null, path: data?.doc_path ?? path, created: Boolean(data?.created) };
    },
    // 대기 중인 삭제 요청 취소 → 취소했으면 true (대기 요청이 없었으면 false)
    async cancelDocDelete(docPath) {
      const path = cleanDocDeletePath(docPath);
      return Boolean(await adminRpc('admin_cancel_doc_delete', { p_path: path }));
    },

    async adminUpdateBoard(slug, { name, sort }) {
      await adminRpc('admin_update_board', {
        p_slug: String(slug), p_name: requireText(name, '게시판 이름', LIMITS.boardName), p_sort: Number(sort) || 0,
      });
      await api.loadBoards();
    },

    // 게시판 옮기기 (관리자 화면에서 꾹 눌러 끌어 놓기·Alt+화살표): parent 아래(null이면 최상위) position번째(1부터)로
    // R0008 뒤: 서버 함수 admin_move_board가 상위와 형제 순서를 한 번에 바꾼다 (3단계·순환은 서버가 다시 막는다)
    // R0008 전: 상하위가 없으므로 최상위 순서만 바꾼다 — 순서 값이 달라지는 게시판마다 예전 함수 admin_update_board를 부른다
    async adminMoveBoard(slug, { parent = null, position = null } = {}) {
      const me = BOARDS.find((b) => b.slug === slug);
      if (!me) throw new Error('게시판을 찾을 수 없어요.');
      // 휴지통도 다른 게시판처럼 옮길 수 있다 (2026-12-03 사용자 지시, 작업 로그 25장). 휴지통 아래에만 둘 수 없다.
      // 어디에 두어도 휴지통은 늘 비공개·허용 회원 없음(R0007 제약)이라 관리자만 본다 — 화면이 아니라 서버가 가린다
      if (parent === TRASH_BOARD) throw new Error('휴지통 게시판 아래에는 하위 게시판을 둘 수 없어요.');
      if (parent && !BOARDS.some((b) => b.slug === parent)) throw new Error('상위 게시판을 찾을 수 없어요.');
      const pos = position == null ? null : Math.max(1, Math.trunc(Number(position)) || 1);
      if (hasTree) {
        // 화면에서 먼저 막는다: 자기 자신·자기 하위 아래, 3단계 넘김 (서버 오류보다 빠르고 알기 쉽게)
        const start = BOARDS.indexOf(me);
        let below = 0;
        const under = new Set([slug]);
        for (let i = start + 1; i < BOARDS.length && BOARDS[i].depth > me.depth; i++) { below = Math.max(below, BOARDS[i].depth - me.depth); under.add(BOARDS[i].slug); }
        if (parent && under.has(parent)) throw new Error('게시판을 자기 자신이나 자기 하위 게시판 아래로 옮길 수 없어요.');
        const depth = parent ? BOARDS.find((b) => b.slug === parent).depth + 1 : 1;
        if (depth + below > BOARD_MAX_DEPTH) throw new Error(`게시판은 ${BOARD_MAX_DEPTH}단계까지만 둘 수 있어요.`);
        try {
          await adminRpc('admin_move_board', { p_slug: String(slug), p_parent: parent || null, p_position: pos });
        } catch (err) {
          // 실제 DB에 R0008 예전 판(휴지통 옮기기 막힘)이 있으면 서버가 이 문구를 돌려준다 → 고치는 DB 변경을 알려 준다 (작업 로그 36장, R0012)
          if (/휴지통 게시판은 (옮길 수 없어요|상위·하위)/.test(err.message)) throw new Error(`${err.message} — DB의 게시판 옮기기 함수가 예전 판(R0008 고치기 전)이에요. DB 변경 R0012를 적용하면 휴지통도 옮길 수 있어요.`);
          throw err;
        }
      } else {
        if (parent) throw new Error('게시판 상하위 관계는 DB 변경(R0008)이 적용된 뒤에 쓸 수 있어요.');
        const user = await api.currentUser();
        if (!user?.isAdmin) throw new Error('관리자만 할 수 있어요.');
        const order = BOARDS.filter((b) => b.slug !== slug);
        order.splice(Math.min((pos ?? order.length + 1) - 1, order.length), 0, me);
        for (const [i, b] of order.entries()) {
          if (b.sort !== i + 1) unwrap(await client.rpc('admin_update_board', { p_slug: b.slug, p_name: b.name, p_sort: i + 1 }));
        }
      }
      await api.loadBoards();
    },

    // 비공개(true)·공개(false) 설정. 비공개 게시판은 허용 회원과 관리자만 보고 쓸 수 있다
    async adminSetBoardPrivate(slug, isPrivate) {
      if (slug === NOTICE_BOARD) throw new Error('공지사항 게시판은 관리자 전용이라 공개·비공개를 바꿀 수 없어요.');
      if (slug === TRASH_BOARD) throw new Error('휴지통 게시판은 관리자 전용이라 공개·비공개를 바꿀 수 없어요.');
      await adminRpc('admin_set_board_private', { p_slug: String(slug), p_private: Boolean(isPrivate) });
      await api.loadBoards();
    },

    // 비공개 게시판 허용 회원: [{ user_id, name, email, created_at }]
    async adminListBoardMembers(slug) {
      return (await adminRpc('admin_list_board_members', { p_slug: String(slug) })) ?? [];
    },

    async adminAddBoardMember(slug, userId) {
      if (slug === NOTICE_BOARD) throw new Error('공지사항 게시판은 관리자 전용이라 허용 회원을 둘 수 없어요.');
      if (slug === TRASH_BOARD) throw new Error('휴지통 게시판은 관리자 전용이라 허용 회원을 둘 수 없어요.');
      await adminRpc('admin_add_board_member', { p_slug: String(slug), p_user_id: userId });
    },

    async adminRemoveBoardMember(slug, userId) {
      await adminRpc('admin_remove_board_member', { p_slug: String(slug), p_user_id: userId });
    },

    // 게시판 삭제. moveTo가 있으면 글을 그 게시판으로 옮기고, 없으면(null) 글·댓글도 함께 지운다
    // (휴지통(R0007)이 적용된 DB에서는 "함께 지우기"가 글을 휴지통으로 보낸다. 채팅형 게시판의 방·대화는 그대로 지워진다)
    // 돌려주는 값: 옮기거나 지운 글 수
    // 채팅형 게시판이면 글 대신 채팅방을 옮기거나(같은 채팅형 게시판으로) 지운다 → 돌려주는 값은 방 수
    async adminDeleteBoard(slug, moveTo = null) {
      if (slug === NOTICE_BOARD) throw new Error('공지사항 게시판은 지울 수 없어요.');
      if (slug === TRASH_BOARD) throw new Error('휴지통 게시판은 지울 수 없어요.');
      if (moveTo === TRASH_BOARD) throw new Error('휴지통으로는 옮길 수 없어요.');
      if (BOARDS.some((b) => b.parent === slug)) throw new Error('하위 게시판이 있는 게시판은 지울 수 없어요. 하위 게시판을 먼저 다른 곳으로 옮기거나 지워 주세요.');
      if (moveTo && moveTo === slug) throw new Error('같은 게시판으로는 옮길 수 없어요.');
      if (moveTo && isChatBoard(moveTo) !== isChatBoard(slug)) throw new Error('같은 종류(게시판·채팅)의 게시판으로만 옮길 수 있어요.');
      if (isCollectionBoard(slug)) throw new Error('채팅·오락실 게시판은 그 형식의 글을 모아 보는 곳이라 지울 수 없어요.');
      if (moveTo && isCollectionBoard(moveTo)) throw new Error('채팅·오락실 게시판으로는 글을 옮길 수 없어요. 다른 게시판을 골라 주세요.');
      const n = await adminRpc('admin_delete_board', { p_slug: String(slug), p_move_to: moveTo || null });
      await api.loadBoards();
      return Number(n) || 0;
    },

    // ── 채팅방 ────────────────────────────────────────────
    // guest: 비회원이면 { token, name } (token은 브라우저가 만든 무작위 열쇠), 회원이면 무시
    // 메시지·참가자는 서버 함수(chat_*)로만 다룬다
    // 서식·첨부·반응·방 3단계(R0004)가 적용된 DB에서는 새 함수(chat_room_list·chat_messages·chat_post 등)를, 아니면 예전 함수를 쓴다 (richRpc)

    // 서버 함수에 넘길 비회원 정보. 회원이면 null, 둘 다 아니면 오류
    async chatActor(guest, { required = true } = {}) {
      if (await api.currentUser()) return { token: null, name: null };
      const token = String(guest?.token ?? '');
      if (token.length >= LIMITS.guestTokenMin && token.length <= LIMITS.guestTokenMax && guest?.name) {
        return { token, name: requireText(guest.name, '이름', LIMITS.name) };
      }
      if (required) throw new Error('로그인하거나 비회원으로 들어와 주세요.');
      return { token: token.length >= LIMITS.guestTokenMin ? token : null, name: null };
    },

    // 방 목록: 최근 대화가 있는 방부터. 방마다 state(open 입장·closed 마감·ended 종료)와 joined(내가 참가했는지)가 붙는다
    // board: 채팅형 게시판 주소 (채팅형 게시판 방식일 때 그 게시판의 방만. 예전 방식이면 무시하고 모든 방)
    // R0004 뒤: 서버가 볼 수 있는 방만 준다 (입장 방 + 내가 참가한 마감·종료 방, 관리자는 모두. 비회원은 guest 열쇠로 확인)
    // R0004 전: 방 테이블을 바로 읽는다 (마감 방도 모두에게 보인다 — 예전 그대로)
    async listRooms(board, guest) {
      const { token } = await api.chatActor(guest, { required: false });
      const { data } = await richRpc('chat_room_list', { p_board: hasKindColumn && board ? String(board) : null, p_guest_token: token }, async () => {
        let req = client.from('tboard_chat_rooms').select(roomColumns());
        if (hasKindColumn && board) req = req.eq('board_slug', String(board));
        const [rows, mine] = await Promise.all([
          req.order('last_message_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false }).limit(200).then(unwrap),
          api.myRooms(guest),
        ]);
        return (rows ?? []).map((r) => ({ ...r, joined: mine.has(Number(r.id)) }));
      });
      return (data ?? []).map((r) => ({ ...normRoom(r), joined: Boolean(r.joined) }));
    },

    // 방에 들어가기 → { room, joined, can_write, can_manage }
    // 입장 방이면 참가자가 된다. 마감 방은 참가자만 들어가 계속 대화하고, 종료 방은 참가자만 들어가 읽기만 한다
    // 관리자는 참가자가 아니어도 마감·종료 방을 읽고 상태를 바꿀 수 있다 (can_manage)
    // R0004 전: 열린 방은 누구나, 마감 방은 참가자가 읽기만 (예전 그대로)
    async enterRoom(id, guest) {
      const roomId = Number(id);
      if (!Number.isInteger(roomId) || roomId < 1) throw new Error('채팅방을 찾을 수 없어요. 없어진 방일 수 있어요.');
      const { token } = await api.chatActor(guest, { required: false });
      const { data } = await richRpc('chat_room_open', { p_room: roomId, p_guest_token: token }, async () => {
        const [room, entry] = await Promise.all([
          client.from('tboard_chat_rooms').select(roomColumns()).eq('id', roomId).maybeSingle().then(unwrap),
          client.rpc('chat_enter', { p_room: roomId, p_guest_token: token }).then(unwrap),
        ]);
        return { room, joined: Boolean(entry?.joined), can_write: Boolean(entry?.can_write), can_manage: Boolean(entry?.joined) };
      });
      if (!data?.room) throw new Error('채팅방을 찾을 수 없어요. 없어진 방일 수 있어요.');
      return { room: normRoom(data.room), joined: Boolean(data.joined), can_write: Boolean(data.can_write), can_manage: Boolean(data.can_manage) };
    },

    // 방 하나의 지금 정보. 채팅형 게시판 방식이면 board_slug(속한 게시판)도 온다
    // (R0004 뒤에는 서버 함수로 읽는다: 비회원 참가자는 마감·종료 방을 테이블에서 읽을 수 없다)
    async getRoom(id, guest) {
      return (await api.enterRoom(id, guest)).room;
    },

    // 내가 참가한 방 번호들 (Set)
    async myRooms(guest) {
      const { token } = await api.chatActor(guest, { required: false });
      if (!token && !(await api.currentUser())) return new Set();
      return new Set((unwrap(await client.rpc('chat_my_rooms', { p_guest_token: token })) ?? []).map(Number));
    },

    // 게시판별로 내가 볼 수 있는 방 수 { 주소: 수 } (R0004 뒤. 그 전에는 null → 통계(board_stats)의 방 수를 쓴다)
    async roomCounts(guest) {
      const { token } = await api.chatActor(guest, { required: false });
      const { rich, data } = await richRpc('chat_room_counts', { p_guest_token: token }, async () => null);
      return rich && data && typeof data === 'object' ? data : null;
    },

    // board: 방을 만들 채팅형 게시판 (채팅형 게시판 방식일 때만 보낸다. 예전 방식 DB의 함수에는 이 인자가 없다)
    // 모아 보기 방식(R0010 뒤)에서는 방 = 채팅 글이라 createChatPost로 만든다 (게시판이 없으면 채팅 게시판)
    async createRoom({ name, board }, guest) {
      if (api.collectionsReady()) return api.createChatPost({ board: board || CHAT_BOARD, title: name }, guest);
      const roomName = requireText(name, '방 이름', LIMITS.roomName);
      const args = { p_name: roomName };
      if (hasKindColumn) {
        if (!isChatBoard(board)) throw new Error('채팅 게시판을 찾을 수 없어요. 새로고침한 뒤 다시 시도해 주세요.');
        args.p_board = board;
      }
      const actor = await api.chatActor(guest);
      return unwrap(await client.rpc('chat_create_room', {
        ...args, p_guest_token: actor.token, p_guest_name: actor.name,
      }));
    },

    // 메시지를 오래된 것 → 최신 순으로 돌려준다
    // 메시지마다: mine(내가 쓴 것), format('text' 일반 글자·'html' 서식·'system' 알림 줄), html, files(첨부), reactions(이모지 반응)
    // afterId: 이 번호보다 새 메시지만 / beforeId: 이 번호보다 오래된 메시지
    async listChat(roomId, { afterId, beforeId, limit = CHAT_PAGE_SIZE } = {}, guest) {
      const { token } = await api.chatActor(guest, { required: false });
      const args = {
        p_room: Number(roomId), p_guest_token: token,
        p_after: afterId ? Number(afterId) : null,
        p_before: beforeId ? Number(beforeId) : null,
        p_limit: limit,
      };
      const { data } = await richRpc('chat_messages', args, async () => unwrap(await client.rpc('chat_list', args)));
      return (data ?? []).map(normMessage);
    },

    // 메시지 하나 (답글의 원글 찾기). 없거나 지워졌으면 null
    async getChatMessage(roomId, msgId, guest) {
      const n = Number(msgId);
      if (!Number.isSafeInteger(n) || n <= 0) return null;
      const rows = await api.listChat(roomId, { afterId: n - 1, limit: 1 }, guest);
      return rows[0] && Number(rows[0].id) === n ? rows[0] : null;
    },

    // 메시지 보내기 → 메시지 번호
    // content: 보이는 일반 글자, html: 서식 HTML(없어도 됨), files: 먼저 올린 첨부 [{ path, kind, name, width, height }]
    // R0004 전: 일반 글자 300자만 (서식은 버리고 글자만 보낸다. 첨부는 보낼 수 없다)
    // replyTo: 답글을 달 원글 번호 (서식 채팅만. 번호는 서식 HTML 맨 앞 표시 문단에 담긴다 — chat-rich.js의 splitReply)
    async sendChat(roomId, { content, html = null, files = [], replyTo = null } = {}, guest) {
      const list = Array.isArray(files) ? files : [];
      if (replyTo && hasRich === false) throw new Error('답글은 DB 변경(R0004)이 적용된 뒤에 쓸 수 있어요.');
      const input = replyTo
        ? validateReplyMessage({ text: content, html, files: list.length, replyTo }, { rich: true })
        : validateChatMessage({ text: content, html, files: list.length }, { rich: hasRich !== false });
      for (const f of list) {
        if (!cleanChatFilePath(f?.path) || !['image', 'file'].includes(f.kind)) throw new Error('첨부 정보가 올바르지 않아요.');
      }
      const actor = await api.chatActor(guest);
      const { data } = await richRpc('chat_post', {
        p_room: Number(roomId), p_content: input.text, p_html: input.html, p_guest_token: actor.token,
        p_files: list.map((f) => ({ path: f.path, kind: f.kind, name: cleanFileName(f.name), width: f.width ?? null, height: f.height ?? null })),
      }, async () => {
        if (list.length) throw new Error('첨부파일은 DB 변경(R0004)이 적용된 뒤에 보낼 수 있어요.');
        const legacy = validateChatMessage({ text: content }, { rich: false });
        return unwrap(await client.rpc('chat_send', {
          p_room: Number(roomId), p_content: legacy.text, p_guest_token: actor.token, p_guest_name: actor.name,
        }));
      });
      return data;
    },

    // 메시지 지우기. 내 메시지(종료 방에서는 불가) 또는 관리자(R0004 뒤, 어느 메시지나)
    // 첨부가 있던 메시지면 버킷의 파일도 지운다 (회원 본인·관리자만 지울 수 있다. 못 지운 파일은 관리자 화면에서 정리)
    async deleteChat(id, guest) {
      const { token } = await api.chatActor(guest, { required: false });
      const { rich, data } = await richRpc('chat_remove', { p_id: Number(id), p_guest_token: token },
        async () => unwrap(await client.rpc('chat_delete', { p_id: Number(id), p_guest_token: token })));
      if (rich && Array.isArray(data?.paths) && data.paths.length) await api.removeChatFiles(data.paths);
    },

    // 이모지 반응 누르기/빼기 (같은 이모지를 다시 누르면 빠진다) → 눌린 상태인지
    async reactChat(id, emoji, guest) {
      if (!isReactionEmoji(emoji)) throw new Error('이모지를 골라 주세요.');
      const actor = await api.chatActor(guest);
      const { rich, data } = await richRpc('chat_react', { p_id: Number(id), p_emoji: emoji, p_guest_token: actor.token }, async () => null);
      if (!rich) throw new Error('이모지 반응은 DB 변경(R0004)이 적용된 뒤에 쓸 수 있어요.');
      return Boolean(data?.on);
    },

    // 방 상태 바꾸기: 'open' 입장 / 'closed' 마감 / 'ended' 종료. 그 방 참가자와 관리자만
    // R0004 전: 열기('open')와 닫기('ended' = 예전 마감, 읽기만)만 된다
    async setRoomState(roomId, state, guest) {
      if (!ROOM_STATES.includes(state)) throw new Error('방 상태는 입장·마감·종료 가운데 골라 주세요.');
      const { token } = await api.chatActor(guest, { required: false });
      await richRpc('chat_set_state', { p_room: Number(roomId), p_state: state, p_guest_token: token }, async () => {
        if (state === 'closed') throw new Error('마감(참가자만 계속 대화)은 DB 변경(R0004)이 적용된 뒤에 쓸 수 있어요.');
        return unwrap(await client.rpc('chat_set_open', { p_room: Number(roomId), p_open: state === 'open', p_guest_token: token }));
      });
    },

    // 방 열기(true) / 닫기(false). 예전 이름 (닫기 = 종료: 읽기만)
    async setRoomOpen(roomId, open, guest) {
      await api.setRoomState(roomId, open ? 'open' : 'ended', guest);
    },

    // 서식·첨부·반응·방 3단계를 쓸 수 있는지 (DB에 R0004가 적용되어 새 함수를 불러 본 뒤에만 true)
    chatRichReady() {
      return hasRich === true;
    },

    // ── 채팅 첨부 (Storage 비공개 버킷 tboard-chat-files) ──
    // 파일을 올리고 버킷 안 경로를 돌려준다. 메시지에 붙이는 것은 sendChat의 files로 한다
    // kind: 'image' 줄인 JPEG 사진(.jpg, image/jpeg) / 'file' 일반 파일(.bin, application/octet-stream — 브라우저가 열지 않고 내려받기만 하게)
    // 경로 규칙(서버 정책과 같게): 회원 u/<회원 id>/<YYYYMM>/<32자리 16진수>.jpg|bin, 비회원 g/<YYYYMM>/<32자리 16진수>.jpg|bin
    async uploadChatFile(blob, kind) {
      if (!['image', 'file'].includes(kind)) throw new Error('첨부 종류가 올바르지 않아요.');
      if (!blob || !blob.size) throw new Error('올릴 파일이 없어요.');
      if (blob.size > (kind === 'image' ? CHAT_LIMITS.imageBytes : CHAT_LIMITS.fileBytes)) throw new Error('파일이 너무 커요.');
      const user = await api.currentUser();
      const t = now();
      const month = `${t.getUTCFullYear()}${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
      const random = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
      const path = `${user ? `u/${user.id}` : 'g'}/${month}/${random}.${kind === 'image' ? 'jpg' : 'bin'}`;
      const type = kind === 'image' ? 'image/jpeg' : 'application/octet-stream';
      // 파일의 원래 형식(text/html 등)을 그대로 보내지 않는다: Blob의 type이 서버에 기록되는 형식이 된다
      const body = blob.type === type ? blob : new Blob([blob], { type });
      const { error } = await client.storage.from(CHAT_BUCKET).upload(path, body, { contentType: type, cacheControl: '3600', upsert: false });
      if (error) {
        // 서버가 준 오류 원문을 괄호로 같이 보여 준다 (실제 서버에서만 생기는 문제를 사용자가 그대로 알려 줄 수 있게 — 작업 로그 17장)
        const raw = String(error.message ?? error.error ?? '').trim();
        const detail = raw ? ` (서버: ${raw.slice(0, 120)})` : '';
        if (/row-level security|unauthorized|not authorized|permission denied/i.test(raw)) {
          throw new Error(`파일을 올리지 못했어요. 잠시 후 다시 시도해 주세요. 너무 많이 올렸거나 저장 공간이 찼을 수 있어요.${detail}`);
        }
        if (/bucket not found/i.test(raw)) throw new Error(`첨부 저장소가 아직 준비되지 않았어요.${detail}`);
        if (/exceeded the maximum allowed size|payload too large|entity too large/i.test(raw)) throw new Error('파일이 너무 커요.');
        if (/mime type/i.test(raw)) throw new Error(`올릴 수 없는 파일 형식이에요.${detail}`);
        const err = translateError(error);
        if (raw && !err.message.includes(raw)) err.message = `${err.message}${detail}`;
        throw err;
      }
      localFiles.set(path, body);
      return { path, kind, size: blob.size };
    },

    // 이 화면에서 올린 첨부의 내용 (없으면 null). 보낸 사진을 바로 보여 줄 때·보기·내려받기에 먼저 쓴다
    localChatFile(path) {
      return localFiles.get(path) ?? null;
    },

    // 첨부를 볼 수 있는 서명 주소 → Map(경로 → 주소 또는 null)
    // 서버 읽기 정책을 통과한 것만 주소가 온다 (방을 볼 수 없거나 메시지가 지워진 첨부는 null). 주소는 1시간 동안 쓴다
    async chatFileUrls(paths) {
      const out = new Map();
      const t = now().getTime();
      const need = [];
      for (const path of new Set(paths ?? [])) {
        if (!cleanChatFilePath(path)) { out.set(path, null); continue; }
        const hit = signedUrls.get(path);
        if (hit && hit.until > t) out.set(path, hit.url);
        else need.push(path);
      }
      if (need.length) {
        let rows = [];
        try {
          const res = await client.storage.from(CHAT_BUCKET).createSignedUrls(need, SIGN_SECONDS);
          rows = res.error ? [] : res.data ?? [];
        } catch { /* 주소 없이 자리 표시만 보여 준다 */ }
        const found = new Map(rows.filter((r) => r && !r.error && r.signedUrl).map((r) => [r.path, r.signedUrl]));
        for (const path of need) {
          const url = found.get(path) ?? null;
          out.set(path, url);
          // 실패(null)도 잠깐 기억한다: 볼 수 없는 첨부를 그릴 때마다 다시 묻지 않게
          signedUrls.set(path, { url, until: t + (url ? (SIGN_SECONDS - 300) * 1000 : 60 * 1000) });
        }
      }
      return out;
    },

    // 첨부 내용을 받는다 (Blob). 서버 읽기 정책을 통과해야 받을 수 있다
    // 화면은 받은 내용을 "파일로 저장"만 한다 (chat-ui.js의 saveBlob) → 서버 주소로 화면을 옮기거나 브라우저가 열어 보는 일이 없다
    async downloadChatFile(path) {
      if (!cleanChatFilePath(path)) throw new Error('파일을 찾을 수 없어요.');
      if (localFiles.has(path)) return localFiles.get(path);
      let res;
      try {
        res = await client.storage.from(CHAT_BUCKET).download(path);
      } catch {
        res = { error: true };
      }
      if (res.error || !res.data) throw new Error('파일을 내려받을 수 없어요. 지워졌거나 볼 수 없는 방의 첨부예요.');
      return res.data;
    },

    // 버킷에서 파일 지우기 (메시지에서 떨어진 파일을 올린 회원 본인·관리자만 지울 수 있다. 못 지워도 오류를 내지 않는다) → 지운 수
    async removeChatFiles(paths) {
      const list = [...new Set(paths ?? [])].filter(cleanChatFilePath);
      if (!list.length || !(await api.currentUser())) return 0;
      for (const path of list) signedUrls.delete(path);
      try {
        const { data, error } = await client.storage.from(CHAT_BUCKET).remove(list);
        return error ? 0 : (data ?? []).length;
      } catch {
        return 0;
      }
    },

    // 관리자: 버킷에 남아 있는 주인 없는 채팅 첨부(지워진 메시지의 파일·보내지 않은 파일, 올린 지 하루 지난 것) 경로들
    async adminChatOrphanFiles(limit = 200) {
      return (await adminRpc('admin_chat_orphan_files', { p_limit: limit })) ?? [];
    },

    // 관리자: 주인 없는 채팅 첨부를 지운다 → { found: 찾은 수, removed: 지운 수 }
    async adminCleanChatFiles() {
      let found = 0;
      let removed = 0;
      for (let round = 0; round < 5; round += 1) {
        const paths = await api.adminChatOrphanFiles(200);
        if (!paths.length) break;
        found += paths.length;
        const n = await api.removeChatFiles(paths);
        removed += n;
        if (n < paths.length) break; // 지우지 못한 것이 있으면 같은 목록이 되풀이되므로 멈춘다
      }
      return { found, removed };
    },

    // 방 정보가 바뀌면(새 메시지·삭제·열림/닫힘·참가자 수) 실시간으로 알려 준다
    // roomId를 주면 그 방만, board를 주면(채팅형 게시판 방식일 때) 그 게시판의 방만, 없으면 모든 방. 돌려주는 함수를 부르면 연결을 끊는다
    // (비공개 채팅형 게시판의 방 알림은 서버 읽기 규칙(RLS)이 볼 수 있는 사람에게만 보낸다)
    // onStatus: 'SUBSCRIBED'(연결됨), 'CHANNEL_ERROR'·'TIMED_OUT'·'CLOSED'(끊김)
    subscribeRooms({ roomId, board, onChange, onStatus } = {}) {
      const filter = { event: '*', schema: 'public', table: 'tboard_chat_rooms' };
      if (roomId) filter.filter = `id=eq.${Number(roomId)}`;
      else if (board && hasKindColumn) filter.filter = `board_slug=eq.${board}`;
      const channel = client
        .channel(roomId ? `tboard-chat-room:${Number(roomId)}` : `tboard-chat-rooms${filter.filter ? `:${board}` : ''}`)
        .on('postgres_changes', filter, (payload) => onChange?.(payload.new, payload.eventType))
        .subscribe((status) => onStatus?.(status));
      return () => { client.removeChannel(channel); };
    },
  };
  return api;
}
