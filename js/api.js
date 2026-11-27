// 게시판 데이터 처리 (Supabase)
// - 회원가입·로그인은 Supabase Auth, 글·댓글은 posts / comments 테이블
// - 권한 확인은 서버(RLS 규칙)가 한다. 여기서의 입력 검사는 빠른 안내용이다.
// - client(supabase 클라이언트)를 밖에서 받아서 브라우저와 테스트가 같이 쓴다.

export const BOARDS = [
  { slug: 'notice', name: '공지사항' },
  { slug: 'free', name: '자유게시판' },
  { slug: 'qna', name: '질문/답변' },
  { slug: 'review', name: '후기게시판' },
];

// 서버(supabase/schema.sql)의 규칙과 같게 맞춘다
export const LIMITS = {
  title: 100,
  content: 10000,
  name: 20,
  email: 100,
  comment: 1000,
  passwordMin: 6, // Supabase Auth 기본 최소 길이
  passwordMax: 72,
  guestPasswordMin: 4, // 비회원 글·댓글 비밀번호 (서버 규칙과 같게)
  guestPasswordMax: 50,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIST_COLUMNS = 'id, board, title, author, is_guest, user_id, views, created_at, comments(count)';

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

export function validatePost({ board, title, content }) {
  return {
    board: requireBoard(board),
    title: requireText(title, '제목', LIMITS.title),
    content: requireText(content, '내용', LIMITS.content),
  };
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

  // 로그인한 회원 정보: { id, email, name }
  async function loadProfile(authUser) {
    if (!authUser) return null;
    const profile = unwrap(
      await client.from('profiles').select('name').eq('id', authUser.id).maybeSingle()
    );
    return { id: authUser.id, email: authUser.email, name: profile?.name ?? authUser.email };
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
      const query = (from) => {
        let req = client
          .from('posts')
          .select(LIST_COLUMNS, { count: 'exact' })
          .order('id', { ascending: false })
          .range(from, from + pageSize - 1);
        if (board !== 'all') req = req.eq('board', board);
        if (keyword) {
          const p = `"*${keyword}*"`;
          req = req.or(`title.ilike.${p},content.ilike.${p},author.ilike.${p}`);
        }
        return req;
      };

      let current = Math.max(1, Number(page) || 1);
      let { data, count } = unwrapWithCount(await query((current - 1) * pageSize));
      const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
      if (current > totalPages) {
        // 없는 페이지를 요청하면 마지막 페이지를 보여준다
        current = totalPages;
        ({ data } = unwrapWithCount(await query((current - 1) * pageSize)));
      }

      // 첫 페이지 상단에 최신 공지 3개 고정 (공지 게시판·검색 중에는 제외)
      let notices = [];
      if (board !== 'notice' && !keyword && current === 1) {
        notices = unwrap(
          await client.from('posts').select(LIST_COLUMNS).eq('board', 'notice')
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
          .from('posts')
          .select('*, comments(id, user_id, author, is_guest, content, created_at)')
          .eq('id', postId)
          .order('id', { referencedTable: 'comments', ascending: true })
          .maybeSingle()
      );
      if (!post) throw new Error('글을 찾을 수 없습니다. 삭제되었을 수 있어요.');
      const user = await api.currentUser();
      return {
        ...post,
        isNew: isNew(post.created_at, now()),
        canEdit: Boolean(user && post.user_id === user.id),
        // 비회원 글은 로그인과 관계없이 비밀번호를 알면 수정·삭제할 수 있다
        guestEditable: Boolean(post.is_guest),
        comments: (post.comments ?? []).map((c) => ({
          ...c,
          canDelete: Boolean(user && c.user_id === user.id),
          guestDeletable: Boolean(c.is_guest),
        })),
      };
    },

    async createPost(input) {
      await api.requireLogin();
      const row = validatePost(input);
      const data = unwrap(await client.from('posts').insert(row).select('id').single());
      return data.id;
    },

    async updatePost(id, input) {
      await api.requireLogin();
      const row = validatePost(input);
      const data = unwrap(await client.from('posts').update(row).eq('id', Number(id)).select('id'));
      if (!data.length) throw new Error('내가 쓴 글만 수정할 수 있습니다.');
    },

    async deletePost(id) {
      await api.requireLogin();
      const data = unwrap(await client.from('posts').delete().eq('id', Number(id)).select('id'));
      if (!data.length) throw new Error('내가 쓴 글만 삭제할 수 있습니다.');
    },

    // ── 비회원 글 (이름 + 비밀번호, 서버 함수로만 처리) ──
    async guestCreatePost({ name, password, ...input }) {
      const guest = validateGuest({ name, password });
      const row = validatePost(input);
      return unwrap(await client.rpc('guest_create_post', {
        p_board: row.board, p_title: row.title, p_content: row.content,
        p_name: guest.name, p_password: guest.password,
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
      }));
    },

    async guestDeletePost(id, password) {
      unwrap(await client.rpc('guest_delete_post', { p_id: Number(id), p_password: String(password ?? '') }));
    },

    async guestAddComment(postId, { name, password, content }) {
      const guest = validateGuest({ name, password });
      const text = requireText(content, '댓글', LIMITS.comment);
      return unwrap(await client.rpc('guest_create_comment', {
        p_post_id: Number(postId), p_content: text, p_name: guest.name, p_password: guest.password,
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
        await client.from('comments').insert({ post_id: Number(postId), content: text }).select('id').single()
      );
      return data.id;
    },

    async deleteComment(commentId) {
      await api.requireLogin();
      const data = unwrap(await client.from('comments').delete().eq('id', Number(commentId)).select('id'));
      if (!data.length) throw new Error('내가 쓴 댓글만 삭제할 수 있습니다.');
    },
  };
  return api;
}
