// 이 창에서 쓰던 내용이 있는지 (알림을 눌러 다른 화면으로 옮기기 전에 본다, 2026-12-25)
const RICH = 'img:not(.ProseMirror-separator), iframe, hr, table, [data-type]'; // 글자 없이도 내용인 것
const SKIP_TYPES = new Set(['search', 'file', 'hidden', 'button', 'submit', 'reset', 'image']);

export function hasUnsavedInput(doc = document, hash = location.hash) {
  if (/^#\/(write|edit)(\/|\?|$)/.test(hash)) return true; // 글쓰기·수정 화면은 늘 쓰는 중으로 본다
  if (doc.querySelector('.chat-pending:not([hidden])')) return true; // 채팅에 붙여 둔 첨부
  for (const box of doc.querySelectorAll('[contenteditable="true"]')) {
    if (box.textContent.trim() || box.querySelector(RICH)) return true; // 댓글·채팅 편집기
  }
  for (const el of doc.querySelectorAll('textarea, form input')) {
    if (el.readOnly || el.disabled || SKIP_TYPES.has(el.type)) continue;
    if (el.type === 'checkbox' || el.type === 'radio' ? el.checked !== el.defaultChecked : el.value !== el.defaultValue) return true;
  }
  return false;
}
