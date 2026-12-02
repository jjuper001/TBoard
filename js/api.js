// 게시판 데이터 처리 (Supabase)
// - 회원가입·로그인은 Supabase Auth, 글·댓글은 tboard_posts / tboard_comments 테이블, 본문 사진은 Storage 버킷 tboard-images
// - 권한 확인은 서버(RLS 규칙)가 한다. 여기서의 입력 검사는 빠른 안내용이다.
// - client(supabase 클라이언트)를 밖에서 받아서 브라우저와 테스트가 같이 쓴다.

// 게시판 목록. 처음에는 기본 4개로 시작하고, 앱이 열리면 DB(tboard_boards)에서 불러와 바꾼다.
// (관리자가 게시판을 만들고 고치고 지울 수 있다. 배열은 그대로 두고 내용만 바꿔서 다른 모듈도 같은 목록을 본다)
export const BOARDS = [
  { slug: 'notice', name: '공지사항', sort: 1 },
  { slug: 'free', name: '자유게시판', sort: 2 },
  { slug: 'qna', name: '질문/답변', sort: 3 },
  { slug: 'review', name: '후기게시판', sort: 4 },
];

// 공지사항은 다른 게시판 첫 페이지 위에 고정되므로 지울 수 없다
export const NOTICE_BOARD = 'notice';
export const BOARD_SLUG_RE = /^[a-z0-9-]{2,20}$/;

// 게시판 주소(slug) 검사: 영문 소문자·숫자·하이픈 2~20자
export function requireBoardSlug(value) {
  const slug = String(value ?? '').trim().toLowerCase();
  if (!BOARD_SLUG_RE.test(slug)) throw new Error('게시판 주소는 영문 소문자·숫자·하이픈(-) 2~20자로 입력해 주세요.');
  return slug;
}

// DB에서 받은 게시판 목록으로 BOARDS를 바꾼다 (빈 목록이면 그대로 둔다)
export function setBoards(rows) {
  if (!Array.isArray(rows) || !rows.length) return;
  BOARDS.splice(0, BOARDS.length, ...rows
    .map((r) => ({ slug: r.slug, name: r.name, sort: Number(r.sort) || 0, isPrivate: Boolean(r.is_private) }))
    .sort((a, b) => a.sort - b.sort || a.slug.localeCompare(b.slug)));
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
  comment: 1000,
  passwordMin: 6, // Supabase Auth 기본 최소 길이
  passwordMax: 72,
  guestPasswordMin: 4, // 비회원 글·댓글 비밀번호 (서버 규칙과 같게)
  guestPasswordMax: 50,
  boardName: 20, // 게시판 이름 최대 글자 수
  chat: 300, // 채팅 메시지 한 개 최대 글자 수
  roomName: 30, // 채팅방 이름 최대 글자 수
  guestTokenMin: 20, // 비회원 열쇠 길이 (서버 규칙과 같게)
  guestTokenMax: 100,
};

export const CHAT_PAGE_SIZE = 50; // 채팅을 한 번에 불러오는 개수
const ROOM_COLUMNS = 'id, name, is_open, participant_count, last_message_id, delete_version, last_message_at, created_at';

const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIST_COLUMNS = 'id, board, title, author, is_guest, user_id, views, created_at, comments:tboard_comments(count)';
// 글 하나를 읽을 때 가져오는 칸 (검색용 content_text는 본문과 내용이 겹쳐서 가져오지 않는다)
const POST_COLUMNS = 'id, board, title, content, content_format, user_id, author, is_guest, views, created_at, updated_at';

// 본문 형식: 'text' = 일반 텍스트(편집기 전의 글), 'html' = 편집기로 쓴 글(보여 줄 때 정화한다)
export const CONTENT_FORMATS = ['text', 'html'];
// 본문 사진을 올리는 Storage 버킷 (공개 읽기). js/sanitize.js의 IMAGE_BUCKET과 같은 이름
export const IMAGE_BUCKET = 'tboard-images';

export const WITHDRAWN_NAME = '탈퇴한 회원';

export function boardName(slug) {
  return BOARDS.find((b) => b.slug === slug)?.name ?? slug;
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
  if (contentFormat === 'text') {
    return { ...row, content: requireText(content, '내용', LIMITS.content), content_format: 'text' };
  }
  const html = String(content ?? '').trim();
  const visible = htmlToText(html).replace(/\s+/g, '');
  const hasMedia = /<(img|iframe|hr)\b|data-type="math/i.test(html);
  if (!visible && !hasMedia) throw new Error('내용을(를) 입력해 주세요.');
  if (htmlToText(html).replace(/\n/g, '').length > LIMITS.content) throw new Error(`내용은(는) ${LIMITS.content}자 이하로 입력해 주세요.`);
  if (countImages(html) > LIMITS.images) throw new Error(`사진은 글 하나에 ${LIMITS.images}장까지 넣을 수 있어요.`);
  if (html.length > LIMITS.contentHtml) throw new Error('내용이 너무 길어요. 표나 서식을 조금 줄여 주세요.');
  return { ...row, content: html, content_format: 'html' };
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
    [/email address .* is invalid|invalid email|unable to validate email/i, '사용할 수 없는 이메일 주소입니다.'],
    [/rate limit|too many requests|for security purposes/i, '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.'],
    [/row-level security|permission denied/i, '권한이 없습니다. 다시 로그인해 주세요.'],
    [/violates check constraint/i, '입력한 내용이 규칙에 맞지 않습니다.'],
    [/exceeded the maximum allowed size|payload too large|entity too large/i, '사진이 너무 커요. 다른 사진으로 시도해 주세요.'],
    [/mime type .* is not supported|invalid mime type/i, '올릴 수 없는 사진 형식이에요.'],
    [/bucket not found/i, '사진 저장소가 아직 준비되지 않았어요.'],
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
  const { comments, ...rest } = row;
  return { ...rest, commentCount: comments?.[0]?.count ?? 0, isNew: isNew(row.created_at, now) };
}

// ── API ────────────────────────────────────────────────
export function createApi(client, { now = () => new Date() } = {}) {
  let cachedUser; // undefined = 아직 모름, null = 로그아웃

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

  // 관리자 전용 함수 호출 (서버도 관리자인지 다시 확인한다)
  async function adminRpc(name, args) {
    const user = await api.currentUser();
    if (!user?.isAdmin) throw new Error('관리자만 할 수 있어요.');
    return unwrap(await client.rpc(name, args));
  }

  const api = {
    // 현재 로그인한 회원 { id, email, name } 또는 null
    async currentUser({ refresh = false } = {}) {
      if (cachedUser !== undefined && !refresh) return cachedUser;
      const { data } = await client.auth.getSession();
      cachedUser = await loadProfile(data.session?.user ?? null);
      return cachedUser;
    },

    // 로그인 상태가 바뀌면(다른 탭 포함) callback 호출
    onAuthChange(callback) {
      return client.auth.onAuthStateChange((event) => {
        if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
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
        name: requireText(name, '이름', LIMITS.name),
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
      const data = unwrap(
        await client.auth.signInWithPassword({ email: normalized, password: String(password ?? '') })
      );
      cachedUser = await loadProfile(data.user);
      return cachedUser;
    },

    async logout() {
      const { error } = await client.auth.signOut();
      cachedUser = null;
      if (error) throw translateError(error);
    },

    // ── 목록 / 통계 ───────────────────────────────────────
    async stats() {
      const s = unwrap(await client.rpc('board_stats'));
      return { users: s.users, posts: s.posts, comments: s.comments, boards: s.boards ?? {} };
    },

    // board: 게시판 slug 또는 'all'
    async listPosts({ board = 'all', q = '', page = 1, pageSize = 15 } = {}) {
      const keyword = sanitizeKeyword(q);
      // 본문 검색은 태그를 뺀 글자 칸(content_text)에서 한다. 그 칸이 없는 DB에서는 content로 찾는다
      let contentColumn = 'content_text';
      const query = (from) => {
        let req = client
          .from('tboard_posts')
          .select(LIST_COLUMNS, { count: 'exact' })
          .order('id', { ascending: false })
          .range(from, from + pageSize - 1);
        if (board !== 'all') req = req.eq('board', board);
        if (keyword) {
          const p = `"*${keyword}*"`;
          req = req.or(`title.ilike.${p},${contentColumn}.ilike.${p},author.ilike.${p}`);
        }
        return req;
      };
      const run = async (from) => {
        let res = await query(from);
        if (res.error && keyword && contentColumn === 'content_text' && /content_text/.test(String(res.error.message ?? ''))) {
          contentColumn = 'content';
          res = await query(from);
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
      if (board !== 'notice' && !keyword && current === 1) {
        notices = unwrap(
          await client.from('tboard_posts').select(LIST_COLUMNS).eq('board', 'notice')
            .order('id', { ascending: false }).limit(3)
        );
      }

      const t = now();
      return {
        posts: data.map((r) => summarize(r, t)),
        notices: notices.map((r) => summarize(r, t)),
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
      const post = unwrap(
        await client
          .from('tboard_posts')
          .select(`${POST_COLUMNS}, comments:tboard_comments(id, user_id, author, is_guest, content, created_at)`)
          .eq('id', postId)
          .order('id', { referencedTable: 'comments', ascending: true })
          .maybeSingle()
      );
      if (!post) throw new Error('글을 찾을 수 없습니다. 삭제되었을 수 있어요.');
      const user = await api.currentUser();
      return {
        ...post,
        content_format: CONTENT_FORMATS.includes(post.content_format) ? post.content_format : 'text',
        isNew: isNew(post.created_at, now()),
        canEdit: Boolean(user && (post.user_id === user.id || user.isAdmin)),
        isMine: Boolean(user && post.user_id === user.id),
        // 비회원 글은 로그인과 관계없이 비밀번호를 알면 수정·삭제할 수 있다
        guestEditable: Boolean(post.is_guest),
        comments: (post.comments ?? []).map((c) => ({
          ...c,
          canDelete: Boolean(user && (c.user_id === user.id || user.isAdmin)),
          guestDeletable: Boolean(c.is_guest),
        })),
      };
    },

    async createPost(input) {
      await api.requireLogin();
      const row = validatePost(input);
      const data = unwrap(await client.from('tboard_posts').insert(row).select('id').single());
      return data.id;
    },

    async updatePost(id, input) {
      await api.requireLogin();
      const row = validatePost(input);
      const data = unwrap(await client.from('tboard_posts').update(row).eq('id', Number(id)).select('id'));
      if (!data.length) throw new Error('내가 쓴 글만 수정할 수 있습니다. (관리자는 모든 글)');
    },

    async deletePost(id) {
      await api.requireLogin();
      const data = unwrap(await client.from('tboard_posts').delete().eq('id', Number(id)).select('id'));
      if (!data.length) throw new Error('내가 쓴 글만 삭제할 수 있습니다. (관리자는 모든 글)');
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

    // ── 비회원 글 (등록된 이름 + 비밀번호, 서버 함수로만 처리) ──
    // 작성자 이름은 서버가 이 기기에 등록된 이름으로 정한다 (name은 화면 검사용)
    async guestCreatePost({ name, password, guestToken, ...input }) {
      const guest = validateGuest({ name, password });
      const row = validatePost(input);
      return unwrap(await client.rpc('guest_create_post', {
        p_board: row.board, p_title: row.title, p_content: row.content,
        p_password: guest.password, p_guest_token: String(guestToken ?? ''),
        p_content_format: row.content_format,
      }));
    },

    // 수정 화면에 들어가기 전에 비밀번호 확인
    async guestCheckPostPassword(id, password) {
      const ok = unwrap(await client.rpc('guest_check_post_password', {
        p_id: Number(id), p_password: String(password ?? ''),
      }));
      if (!ok) throw new Error('비밀번호가 맞지 않습니다.');
    },

    async guestUpdatePost(id, { password, ...input }) {
      const row = validatePost(input);
      unwrap(await client.rpc('guest_update_post', {
        p_id: Number(id), p_password: String(password ?? ''),
        p_board: row.board, p_title: row.title, p_content: row.content,
        p_content_format: row.content_format,
      }));
    },

    async guestDeletePost(id, password) {
      unwrap(await client.rpc('guest_delete_post', { p_id: Number(id), p_password: String(password ?? '') }));
    },

    async guestAddComment(postId, { name, password, content, guestToken }) {
      const guest = validateGuest({ name, password });
      const text = requireText(content, '댓글', LIMITS.comment);
      return unwrap(await client.rpc('guest_create_comment', {
        p_post_id: Number(postId), p_content: text, p_password: guest.password,
        p_guest_token: String(guestToken ?? ''),
      }));
    },

    async guestDeleteComment(commentId, password) {
      unwrap(await client.rpc('guest_delete_comment', {
        p_id: Number(commentId), p_password: String(password ?? ''),
      }));
    },

    // ── 댓글 ──────────────────────────────────────────────
    async addComment(postId, { content }) {
      await api.requireLogin();
      const text = requireText(content, '댓글', LIMITS.comment);
      const data = unwrap(
        await client.from('tboard_comments').insert({ post_id: Number(postId), content: text }).select('id').single()
      );
      return data.id;
    },

    async deleteComment(commentId) {
      await api.requireLogin();
      const data = unwrap(await client.from('tboard_comments').delete().eq('id', Number(commentId)).select('id'));
      if (!data.length) throw new Error('내가 쓴 댓글만 삭제할 수 있습니다. (관리자는 모든 댓글)');
    },

    // ── 게시판 목록 ──────────────────────────────────────
    // DB에서 게시판 목록을 읽어 BOARDS를 바꾼다. 실패하면 지금 목록을 그대로 쓴다
    // 비공개 게시판은 볼 수 있는 사람(허용 회원·관리자)에게만 서버가 돌려준다
    async loadBoards() {
      let { data, error } = await client.from('tboard_boards').select('slug, name, sort, is_private').order('sort');
      if (error) ({ data, error } = await client.from('tboard_boards').select('slug, name, sort').order('sort'));
      if (!error) setBoards(data);
      return BOARDS;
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

    // 비회원 탈퇴: 등록된 이름만 해제한다 (글·채팅은 그대로)
    async adminDeleteGuest(guestHash) {
      await adminRpc('admin_delete_guest', { p_guest_hash: String(guestHash) });
    },

    // 관리자 지정(true)·해제(false)
    async adminSetAdmin(userId, isAdmin) {
      await adminRpc('admin_set_admin', { p_user_id: userId, p_admin: Boolean(isAdmin) });
      cachedUser = undefined; // 자기 자신을 바꿨을 수도 있으니 다시 확인
    },

    async adminCreateBoard({ slug, name }) {
      const s = requireBoardSlug(slug);
      if (BOARDS.some((b) => b.slug === s)) throw new Error('이미 있는 게시판 주소예요.');
      await adminRpc('admin_create_board', { p_slug: s, p_name: requireText(name, '게시판 이름', LIMITS.boardName) });
      await api.loadBoards();
    },

    async adminUpdateBoard(slug, { name, sort }) {
      await adminRpc('admin_update_board', {
        p_slug: String(slug), p_name: requireText(name, '게시판 이름', LIMITS.boardName), p_sort: Number(sort) || 0,
      });
      await api.loadBoards();
    },

    // 비공개(true)·공개(false) 설정. 비공개 게시판은 허용 회원과 관리자만 보고 쓸 수 있다
    async adminSetBoardPrivate(slug, isPrivate) {
      if (slug === NOTICE_BOARD && isPrivate) throw new Error('공지사항 게시판은 비공개로 바꿀 수 없어요.');
      await adminRpc('admin_set_board_private', { p_slug: String(slug), p_private: Boolean(isPrivate) });
      await api.loadBoards();
    },

    // 비공개 게시판 허용 회원: [{ user_id, name, email, created_at }]
    async adminListBoardMembers(slug) {
      return (await adminRpc('admin_list_board_members', { p_slug: String(slug) })) ?? [];
    },

    async adminAddBoardMember(slug, userId) {
      await adminRpc('admin_add_board_member', { p_slug: String(slug), p_user_id: userId });
    },

    async adminRemoveBoardMember(slug, userId) {
      await adminRpc('admin_remove_board_member', { p_slug: String(slug), p_user_id: userId });
    },

    // 게시판 삭제. moveTo가 있으면 글을 그 게시판으로 옮기고, 없으면(null) 글·댓글도 함께 지운다
    // 돌려주는 값: 옮기거나 지운 글 수
    async adminDeleteBoard(slug, moveTo = null) {
      if (slug === NOTICE_BOARD) throw new Error('공지사항 게시판은 지울 수 없어요.');
      if (moveTo && moveTo === slug) throw new Error('같은 게시판으로는 옮길 수 없어요.');
      const n = await adminRpc('admin_delete_board', { p_slug: String(slug), p_move_to: moveTo || null });
      await api.loadBoards();
      return Number(n) || 0;
    },

    // ── 채팅방 ────────────────────────────────────────────
    // guest: 비회원이면 { token, name } (token은 브라우저가 만든 무작위 열쇠), 회원이면 무시
    // 메시지·참가자는 서버 함수(chat_*)로만 다룬다. 방 목록만 테이블에서 바로 읽는다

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

    // 방 목록: 최근 대화가 있는 방부터
    async listRooms() {
      return unwrap(await client.from('tboard_chat_rooms').select(ROOM_COLUMNS)
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .order('id', { ascending: false })
        .limit(200));
    },

    async getRoom(id) {
      const room = unwrap(await client.from('tboard_chat_rooms').select(ROOM_COLUMNS).eq('id', Number(id)).maybeSingle());
      if (!room) throw new Error('채팅방을 찾을 수 없어요. 없어진 방일 수 있어요.');
      return room;
    },

    // 내가 참가한 방 번호들 (Set)
    async myRooms(guest) {
      const { token } = await api.chatActor(guest, { required: false });
      if (!token && !(await api.currentUser())) return new Set();
      return new Set((unwrap(await client.rpc('chat_my_rooms', { p_guest_token: token })) ?? []).map(Number));
    },

    async createRoom({ name }, guest) {
      const roomName = requireText(name, '방 이름', LIMITS.roomName);
      const actor = await api.chatActor(guest);
      return unwrap(await client.rpc('chat_create_room', {
        p_name: roomName, p_guest_token: actor.token, p_guest_name: actor.name,
      }));
    },

    // 방에 들어가기 → { joined, can_write }
    // 열린 방이면 참가자가 되고, 마감 방은 기존 참가자만 (읽기만 가능)
    async enterRoom(id, guest) {
      const { token } = await api.chatActor(guest, { required: false });
      return unwrap(await client.rpc('chat_enter', { p_room: Number(id), p_guest_token: token }));
    },

    // 메시지를 오래된 것 → 최신 순으로 돌려준다 (mine: 내가 쓴 메시지)
    // afterId: 이 번호보다 새 메시지만 / beforeId: 이 번호보다 오래된 메시지
    async listChat(roomId, { afterId, beforeId, limit = CHAT_PAGE_SIZE } = {}, guest) {
      const { token } = await api.chatActor(guest, { required: false });
      const rows = unwrap(await client.rpc('chat_list', {
        p_room: Number(roomId), p_guest_token: token,
        p_after: afterId ? Number(afterId) : null,
        p_before: beforeId ? Number(beforeId) : null,
        p_limit: limit,
      })) ?? [];
      // 서버가 '내 메시지 아님'을 null로 줄 때가 있어(비회원 메시지를 회원이 볼 때) true/false로 맞춘다
      return rows.map((m) => ({ ...m, mine: Boolean(m.mine) }));
    },

    async sendChat(roomId, { content }, guest) {
      const text = requireText(content, '메시지', LIMITS.chat);
      const actor = await api.chatActor(guest);
      return unwrap(await client.rpc('chat_send', {
        p_room: Number(roomId), p_content: text, p_guest_token: actor.token, p_guest_name: actor.name,
      }));
    },

    async deleteChat(id, guest) {
      const { token } = await api.chatActor(guest, { required: false });
      unwrap(await client.rpc('chat_delete', { p_id: Number(id), p_guest_token: token }));
    },

    // 방 열기(true) / 닫기(false). 그 방 참가자만
    async setRoomOpen(roomId, open, guest) {
      const { token } = await api.chatActor(guest, { required: false });
      unwrap(await client.rpc('chat_set_open', {
        p_room: Number(roomId), p_open: Boolean(open), p_guest_token: token,
      }));
    },

    // 방 정보가 바뀌면(새 메시지·삭제·열림/닫힘·참가자 수) 실시간으로 알려 준다
    // roomId를 주면 그 방만, 없으면 모든 방. 돌려주는 함수를 부르면 연결을 끊는다
    // onStatus: 'SUBSCRIBED'(연결됨), 'CHANNEL_ERROR'·'TIMED_OUT'·'CLOSED'(끊김)
    subscribeRooms({ roomId, onChange, onStatus } = {}) {
      const filter = { event: '*', schema: 'public', table: 'tboard_chat_rooms' };
      if (roomId) filter.filter = `id=eq.${Number(roomId)}`;
      const channel = client
        .channel(roomId ? `tboard-chat-room:${Number(roomId)}` : 'tboard-chat-rooms')
        .on('postgres_changes', filter, (payload) => onChange?.(payload.new, payload.eventType))
        .subscribe((status) => onStatus?.(status));
      return () => { client.removeChannel(channel); };
    },
  };
  return api;
}
