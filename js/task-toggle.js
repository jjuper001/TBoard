// 편집기 글의 할 일 목록 체크를 글 보기에서 바꾸기 (2026-12-13 사용자 결정 ①, 작업 로그 85장)
// 글을 고칠 수 있는 사람(글쓴이·관리자)만 → 글 본문(DB)에 저장되어 모두에게 같게 보인다
// DOM 파서를 받아서 쓴다 (브라우저는 DOMParser, 시험은 jsdom) → 저장된 HTML에서 index번째 할 일 항목의 체크만 바꾼 HTML을 돌려준다
export const TASK_ITEM = 'li[data-type="taskItem"]';

export function toggleTaskHtml(html, index, checked, parse) {
  const doc = parse(`<!doctype html><html><body>${String(html ?? '')}</body></html>`);
  const item = doc.querySelectorAll(TASK_ITEM)[index];
  if (!item) throw new Error('체크 항목을 찾지 못했어요. 새로고침한 뒤 다시 해 주세요.');
  item.setAttribute('data-checked', checked ? 'true' : 'false');
  // 항목 바로 아래 label의 체크 상자 (안에 든 다른 목록의 체크 상자는 건드리지 않는다)
  const box = [...item.children].find((el) => el.tagName === 'LABEL')?.querySelector('input[type="checkbox"]');
  if (box) { if (checked) box.setAttribute('checked', 'checked'); else box.removeAttribute('checked'); }
  return doc.body.innerHTML;
}

// 글 보기 화면: container(그려진 본문)의 체크 상자를 누를 수 있게 하고, 바뀌면 save(새 HTML)로 저장한다
// 저장은 차례대로 하나씩, 실패하면 체크를 되돌리고 onError
export function enableTaskToggle(container, { html, save, onError }) {
  let current = String(html ?? '');
  let chain = Promise.resolve();
  const parse = (s) => new DOMParser().parseFromString(s, 'text/html');
  const items = [...container.querySelectorAll(TASK_ITEM)];
  items.forEach((li, index) => {
    const box = [...li.children].find((el) => el.tagName === 'LABEL')?.querySelector('input[type="checkbox"]');
    if (!box) return;
    box.disabled = false;
    box.classList.add('task-live');
    box.title = '누르면 체크가 글에 저장돼요';
    box.addEventListener('change', () => {
      const checked = box.checked;
      li.setAttribute('data-checked', checked ? 'true' : 'false');
      chain = chain.then(async () => {
        const next = toggleTaskHtml(current, index, checked, parse);
        await save(next);
        current = next;
      }).catch((err) => {
        box.checked = !checked;
        li.setAttribute('data-checked', !checked ? 'true' : 'false');
        onError?.(err);
      });
    });
  });
  return items.length;
}
