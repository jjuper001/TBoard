// 글쓰기 임시 저장 (2027-01-01 사용자 요청 "저장 버튼 누르지 않아도 자동 저장"): 이 기기에만 저장한다. 게시판에는 "등록"을 눌러야 올라간다
// 회원마다·글마다 따로. 등록·수정하면 지우고, 로그아웃하면 모두 지운다
const PREFIX = 'jb-draft:';
export const DRAFT_EVERY = 3000;

export const draftKey = (uid, { editId, board }) => `${PREFIX}${uid}:${editId !== undefined ? `edit:${editId}` : `new:${board}`}`;

export function loadDraft(key, storage = globalThis.localStorage) {
  try {
    const d = JSON.parse(storage.getItem(key));
    return d && typeof d.title === 'string' && typeof d.body === 'string' ? d : null;
  } catch { return null; }
}
export function removeDraft(key, storage = globalThis.localStorage) {
  try { storage.removeItem(key); } catch { /* 무시 */ }
}
export function clearDrafts(storage = globalThis.localStorage) {
  try { Object.keys(storage).filter((k) => k.startsWith(PREFIX)).forEach((k) => storage.removeItem(k)); } catch { /* 무시 */ }
}

const same = (a, b) => a.title === b.title && a.body === b.body && Boolean(a.page) === Boolean(b.page);
const timeText = (at) => new Date(at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

// read(): 지금 쓰는 내용 { title, body, page } (읽을 수 없으면 null). apply(draft): 편집기에 넣기
// before: 안내 줄을 이 요소 앞에, status: "임시 저장됨"을 보일 요소, updatedAt: 고치는 글이 마지막으로 바뀐 때
// 돌려주는 값: { save(), finish()(등록함: 지움), discard()(버림), hasDraft(), stop() }
export function mountDraft({ key, read, apply, before, status, updatedAt = null, storage = globalThis.localStorage }) {
  let base = read();
  let last = base;
  let closed = false;
  let pending = loadDraft(key, storage);
  let note = null;
  const closeNote = () => { note?.remove(); note = null; pending = null; };
  const save = () => {
    // 쓰던 글을 어떻게 할지 고르기 전에는 덮어쓰지 않는다
    if (closed || pending) return;
    const now = read();
    if (!now || (last && same(now, last))) return;
    last = now;
    if (base && same(now, base)) { removeDraft(key, storage); status.textContent = ''; return; }
    try {
      storage.setItem(key, JSON.stringify({ ...now, at: Date.now(), updatedAt }));
      status.textContent = `임시 저장됨 ${timeText(Date.now())}`;
    } catch { status.textContent = '임시 저장을 하지 못했어요. (기기 저장 공간)'; }
  };
  if (pending && base && same(pending, base)) { removeDraft(key, storage); pending = null; }
  if (pending) {
    const doc = before.ownerDocument;
    note = doc.createElement('div');
    note.className = 'draft-note';
    note.setAttribute('role', 'alert');
    note.innerHTML = '<p></p><button type="button" class="btn btn-primary" data-draft="use">이어 쓰기</button> <button type="button" class="btn" data-draft="drop">버리기</button>';
    note.querySelector('p').textContent = `${timeText(pending.at)}에 쓰던 글이 있어요.${pending.updatedAt !== updatedAt ? ' 그 뒤에 원래 글이 바뀌었으니 확인해 주세요.' : ''}`;
    note.addEventListener('click', async (e) => {
      const act = e.target.closest('[data-draft]')?.dataset.draft;
      if (!act) return;
      const chosen = pending;
      if (act === 'drop') removeDraft(key, storage);
      else await apply(chosen);
      closeNote();
      last = read();
    });
    before.before(note);
  }
  const timer = setInterval(save, DRAFT_EVERY);
  const onHide = () => save();
  globalThis.addEventListener?.('pagehide', onHide);
  globalThis.document?.addEventListener('visibilitychange', onHide);
  const end = () => {
    closed = true;
    clearInterval(timer);
    globalThis.removeEventListener?.('pagehide', onHide);
    globalThis.document?.removeEventListener('visibilitychange', onHide);
  };
  return {
    save,
    hasDraft: () => Boolean(loadDraft(key, storage)),
    finish() { end(); removeDraft(key, storage); },
    discard() { end(); removeDraft(key, storage); },
    stop() { save(); end(); },
  };
}
