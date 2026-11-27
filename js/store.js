// 게시판 데이터 저장소
// - 모든 데이터(회원, 글, 댓글)는 하나의 JSON 객체로 관리하고 storage(localStorage 등)에 저장한다.
// - 로그인 상태(현재 회원 id)는 별도 키에 저장한다.
// - 화면(app.js)과 테스트(tests/)가 같이 쓰므로 DOM에 의존하지 않는다.
// - 브라우저 전용 연습용 회원 기능이다. 계정은 그 브라우저에만 존재한다.

export const STORAGE_KEY = 'ttt-board-v1';
export const SESSION_KEY = 'ttt-board-session';
export const DATA_VERSION = 2;

export const BOARDS = [
  { slug: 'notice', name: '공지사항' },
  { slug: 'free', name: '자유게시판' },
  { slug: 'qna', name: '질문/답변' },
  { slug: 'review', name: '후기게시판' },
];

export const LIMITS = {
  title: 100,
  content: 10000,
  name: 20,
  email: 100,
  comment: 1000,
  passwordMin: 4,
  passwordMax: 50,
};

const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function emptyData() {
  return {
    version: DATA_VERSION,
    nextUserId: 1,
    nextPostId: 1,
    nextCommentId: 1,
    users: [],
    posts: [],
  };
}

export function boardName(slug) {
  return BOARDS.find((b) => b.slug === slug)?.name ?? slug;
}

// ── 비밀번호 ────────────────────────────────────────────
// 정적 사이트라 진짜 보안은 아니지만, 평문 대신 해시로 저장한다.
function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPassword(password, salt) {
  const s = salt ?? toHex(globalThis.crypto.getRandomValues(new Uint8Array(8)));
  const bytes = new TextEncoder().encode(`${s}:${password}`);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return `${s}:${toHex(digest)}`;
}

export async function verifyPassword(password, stored) {
  const [salt] = String(stored ?? '').split(':');
  if (!salt) return false;
  return (await hashPassword(String(password ?? ''), salt)) === stored;
}

// ── 입력 검사 ───────────────────────────────────────────
function requireText(value, label, max) {
  const text = String(value ?? '').trim();
  if (!text) throw new Error(`${label}을(를) 입력해 주세요.`);
  if (text.length > max) throw new Error(`${label}은(는) ${max}자 이하로 입력해 주세요.`);
  return text;
}

function requirePassword(value) {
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

function requireBoard(slug) {
  if (!BOARDS.some((b) => b.slug === slug)) throw new Error('게시판을 선택해 주세요.');
  return slug;
}

// ── JSON 형식 검사 / 옛 형식 변환 ───────────────────────
// version 1(글마다 비밀번호) → version 2(회원제)로 바꾼다.
// 옛 글은 주인이 없는 글(userId: null)이 되어 읽기만 가능하다.
function migrateV1(data) {
  return {
    version: DATA_VERSION,
    nextUserId: 1,
    nextPostId: data.nextPostId,
    nextCommentId: data.nextCommentId,
    users: [],
    posts: (Array.isArray(data.posts) ? data.posts : []).map(({ passwordHash, ...p }) => ({
      ...p,
      userId: null,
      comments: (Array.isArray(p.comments) ? p.comments : []).map(
        ({ passwordHash: _, ...c }) => ({ ...c, userId: null })
      ),
    })),
  };
}

const isOwnerId = (v) => v === null || Number.isInteger(v);

// 가져온 JSON이 올바른 형식인지 검사하고, 빠진 값은 채워서 돌려준다.
export function validateData(input) {
  const fail = (msg) => {
    throw new Error(`올바른 게시판 JSON이 아닙니다: ${msg}`);
  };
  if (!input || typeof input !== 'object') fail('객체가 아님');
  const data = input.version === 1 ? migrateV1(input) : input;
  if (data.version !== DATA_VERSION) fail(`version은 ${DATA_VERSION}이어야 함`);
  if (!Array.isArray(data.users)) fail('users 배열이 없음');
  if (!Array.isArray(data.posts)) fail('posts 배열이 없음');

  const userIds = new Set();
  const emails = new Set();
  let maxUser = 0;
  for (const u of data.users) {
    if (!Number.isInteger(u?.id) || userIds.has(u.id)) fail('회원 id가 없거나 중복됨');
    for (const key of ['email', 'name', 'passwordHash', 'createdAt']) {
      if (typeof u[key] !== 'string') fail(`회원 ${u.id}의 ${key} 값이 없음`);
    }
    if (emails.has(u.email.toLowerCase())) fail(`이메일 중복 (${u.email})`);
    userIds.add(u.id);
    emails.add(u.email.toLowerCase());
    maxUser = Math.max(maxUser, u.id);
  }

  const postIds = new Set();
  let maxPost = 0;
  let maxComment = 0;
  for (const p of data.posts) {
    if (!Number.isInteger(p?.id) || postIds.has(p.id)) fail('글 id가 없거나 중복됨');
    postIds.add(p.id);
    maxPost = Math.max(maxPost, p.id);
    for (const key of ['board', 'title', 'content', 'author', 'createdAt']) {
      if (typeof p[key] !== 'string') fail(`${p.id}번 글의 ${key} 값이 없음`);
    }
    if (!BOARDS.some((b) => b.slug === p.board)) fail(`${p.id}번 글의 게시판(${p.board})이 없음`);
    if (!isOwnerId(p.userId ?? null)) fail(`${p.id}번 글의 userId가 잘못됨`);
    if (!Array.isArray(p.comments)) fail(`${p.id}번 글의 comments 배열이 없음`);
    for (const c of p.comments) {
      if (!Number.isInteger(c?.id)) fail('댓글 id가 없음');
      maxComment = Math.max(maxComment, c.id);
      for (const key of ['content', 'author', 'createdAt']) {
        if (typeof c[key] !== 'string') fail(`댓글 ${c.id}의 ${key} 값이 없음`);
      }
      if (!isOwnerId(c.userId ?? null)) fail(`댓글 ${c.id}의 userId가 잘못됨`);
    }
  }

  return {
    version: DATA_VERSION,
    nextUserId: Math.max(Number(data.nextUserId) || 1, maxUser + 1),
    nextPostId: Math.max(Number(data.nextPostId) || 1, maxPost + 1),
    nextCommentId: Math.max(Number(data.nextCommentId) || 1, maxComment + 1),
    users: data.users.map((u) => ({ ...u, email: u.email.toLowerCase() })),
    posts: data.posts.map((p) => ({
      views: 0,
      updatedAt: null,
      ...p,
      userId: p.userId ?? null,
      comments: p.comments.map((c) => ({ ...c, userId: c.userId ?? null })),
    })),
  };
}

// ── 저장소 ──────────────────────────────────────────────
export class BoardStore {
  constructor(storage, data = emptyData(), now = () => new Date()) {
    this.storage = storage;
    this.data = data;
    this.now = now;
  }

  // storage에 저장된 데이터가 있으면 쓰고, 없으면 seed를 불러온다.
  static async load(storage, loadSeed, now) {
    let data = null;
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw) data = validateData(JSON.parse(raw));
    } catch {
      data = null; // 깨진 데이터는 무시하고 seed로 시작
    }
    if (!data) {
      try {
        data = validateData(await loadSeed());
      } catch {
        data = emptyData();
      }
    }
    const store = new BoardStore(storage, data, now);
    store.save();
    return store;
  }

  save() {
    this.storage.setItem(STORAGE_KEY, JSON.stringify(this.data));
  }

  // ── 회원 ──────────────────────────────────────────────
  publicUser(user) {
    if (!user) return null;
    const { passwordHash, ...rest } = user;
    return rest;
  }

  // 현재 로그인한 회원 (없으면 null)
  currentUser() {
    const id = Number(this.storage.getItem(SESSION_KEY));
    return this.publicUser(this.data.users.find((u) => u.id === id));
  }

  requireLogin() {
    const user = this.currentUser();
    if (!user) throw new Error('로그인이 필요합니다.');
    return user;
  }

  async signup({ email, name, password }) {
    const normalized = normalizeEmail(email);
    const user = {
      id: this.data.nextUserId,
      email: normalized,
      name: requireText(name, '이름', LIMITS.name),
      passwordHash: await hashPassword(requirePassword(password)),
      createdAt: this.now().toISOString(),
    };
    // 해시 계산(await) 뒤에 중복을 확인해야 동시에 두 번 눌러도 안전하다
    if (this.data.users.some((u) => u.email === normalized)) {
      throw new Error('이미 가입된 이메일입니다.');
    }
    this.data.nextUserId += 1;
    this.data.users.push(user);
    this.save();
    this.storage.setItem(SESSION_KEY, String(user.id)); // 가입하면 바로 로그인
    return this.publicUser(user);
  }

  async login({ email, password }) {
    const fail = () => {
      throw new Error('이메일 또는 비밀번호가 맞지 않습니다.');
    };
    let normalized;
    try {
      normalized = normalizeEmail(email);
    } catch {
      fail();
    }
    const user = this.data.users.find((u) => u.email === normalized);
    if (!user || !(await verifyPassword(password, user.passwordHash))) fail();
    this.storage.setItem(SESSION_KEY, String(user.id));
    return this.publicUser(user);
  }

  logout() {
    this.storage.removeItem(SESSION_KEY);
  }

  // 현재 회원이 이 글/댓글의 주인인가
  isOwner(item) {
    const user = this.currentUser();
    return Boolean(user && item.userId !== null && item.userId === user.id);
  }

  // ── 목록 / 통계 ───────────────────────────────────────
  isNew(post) {
    return this.now() - new Date(post.createdAt) < DAY_MS;
  }

  summary(post) {
    const { comments, content, ...rest } = post;
    return { ...rest, commentCount: comments.length, isNew: this.isNew(post) };
  }

  boardCounts() {
    const counts = Object.fromEntries(BOARDS.map((b) => [b.slug, 0]));
    for (const p of this.data.posts) counts[p.board] = (counts[p.board] ?? 0) + 1;
    return counts;
  }

  stats() {
    const comments = this.data.posts.reduce((n, p) => n + p.comments.length, 0);
    return { users: this.data.users.length, posts: this.data.posts.length, comments };
  }

  // board: 게시판 slug 또는 'all'
  listPosts({ board = 'all', q = '', page = 1, pageSize = 15 } = {}) {
    const keyword = String(q).trim().toLowerCase();
    let posts = this.data.posts.filter((p) => board === 'all' || p.board === board);
    if (keyword) {
      posts = posts.filter((p) =>
        [p.title, p.content, p.author].some((t) => t.toLowerCase().includes(keyword))
      );
    }
    posts.sort((a, b) => b.id - a.id);

    const total = posts.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const current = Math.min(Math.max(1, Number(page) || 1), totalPages);
    const start = (current - 1) * pageSize;

    // 첫 페이지 상단에 최신 공지 3개를 고정 (공지 게시판·검색 중에는 제외)
    const notices =
      board !== 'notice' && !keyword && current === 1
        ? this.data.posts
            .filter((p) => p.board === 'notice')
            .sort((a, b) => b.id - a.id)
            .slice(0, 3)
            .map((p) => this.summary(p))
        : [];

    return {
      posts: posts.slice(start, start + pageSize).map((p) => this.summary(p)),
      notices,
      total,
      page: current,
      totalPages,
    };
  }

  // ── 글 ────────────────────────────────────────────────
  findPost(id) {
    const post = this.data.posts.find((p) => p.id === Number(id));
    if (!post) throw new Error('글을 찾을 수 없습니다. 삭제되었을 수 있어요.');
    return post;
  }

  // 화면에 보여줄 글 (현재 회원이 수정·삭제할 수 있는지도 함께 알려준다)
  getPost(id, { countView = false } = {}) {
    const post = this.findPost(id);
    if (countView) {
      post.views += 1;
      this.save();
    }
    return {
      ...post,
      isNew: this.isNew(post),
      canEdit: this.isOwner(post),
      comments: post.comments.map((c) => ({ ...c, canDelete: this.isOwner(c) })),
    };
  }

  ownPost(id) {
    this.requireLogin();
    const post = this.findPost(id);
    if (!this.isOwner(post)) throw new Error('내가 쓴 글만 수정·삭제할 수 있습니다.');
    return post;
  }

  createPost({ board, title, content }) {
    const user = this.requireLogin();
    const post = {
      id: this.data.nextPostId,
      board: requireBoard(board),
      title: requireText(title, '제목', LIMITS.title),
      content: requireText(content, '내용', LIMITS.content),
      userId: user.id,
      author: user.name,
      views: 0,
      createdAt: this.now().toISOString(),
      updatedAt: null,
      comments: [],
    };
    this.data.nextPostId += 1;
    this.data.posts.push(post);
    this.save();
    return post.id;
  }

  updatePost(id, { board, title, content }) {
    const post = this.ownPost(id);
    const next = {
      board: requireBoard(board ?? post.board),
      title: requireText(title, '제목', LIMITS.title),
      content: requireText(content, '내용', LIMITS.content),
    };
    Object.assign(post, next, { updatedAt: this.now().toISOString() });
    this.save();
  }

  deletePost(id) {
    const post = this.ownPost(id);
    this.data.posts = this.data.posts.filter((p) => p !== post);
    this.save();
  }

  // ── 댓글 ──────────────────────────────────────────────
  addComment(postId, { content }) {
    const user = this.requireLogin();
    const post = this.findPost(postId);
    const comment = {
      id: this.data.nextCommentId,
      userId: user.id,
      author: user.name,
      content: requireText(content, '댓글', LIMITS.comment),
      createdAt: this.now().toISOString(),
    };
    this.data.nextCommentId += 1;
    post.comments.push(comment);
    this.save();
    return comment.id;
  }

  deleteComment(postId, commentId) {
    this.requireLogin();
    const post = this.findPost(postId);
    const comment = post.comments.find((c) => c.id === Number(commentId));
    if (!comment) throw new Error('댓글을 찾을 수 없습니다.');
    if (!this.isOwner(comment)) throw new Error('내가 쓴 댓글만 삭제할 수 있습니다.');
    post.comments = post.comments.filter((c) => c !== comment);
    this.save();
  }

  // ── JSON 백업 ─────────────────────────────────────────
  exportJSON() {
    return JSON.stringify(this.data, null, 2);
  }

  importJSON(text) {
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('JSON 파일을 읽을 수 없습니다. 파일 내용을 확인해 주세요.');
    }
    this.data = validateData(parsed);
    this.save();
    if (!this.currentUser()) this.logout(); // 가져온 데이터에 없는 회원이면 로그아웃
  }

  async reset(loadSeed) {
    try {
      this.data = validateData(await loadSeed());
    } catch {
      this.data = emptyData();
    }
    this.save();
    this.logout();
  }
}

// localStorage를 쓸 수 없는 환경(사생활 보호 모드 등)용 임시 저장소
export function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}
