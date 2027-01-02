// 글쓰기 편집기 (Notion 방식) — 화면 쪽
// - 편집기 본체는 Tiptap(ProseMirror). 블록·서식 정의는 editor-nodes.js
// - 이 파일은 글쓰기·수정 화면에 들어갈 때만 불러온다 (app.js가 import()로)
// - 데스크톱: 위쪽 도구 막대 + 글자를 고르면 뜨는 서식 막대 + 블록 왼쪽 손잡이(끌어 옮기기·블록 메뉴)
//   모바일: 키보드 바로 위에 붙는 도구 막대 + 위/아래 버튼으로 블록 옮기기
// - AI 기능은 없다 (사용자 결정 2026-12-01)
import {
  Editor, Extension, StarterKit, TaskList, TaskItem, Table, TableRow, TableHeader, TableCell, Placeholder, Suggestion, PluginKey, Plugin, NodeSelection,
} from '../vendor/tiptap-3.35.1.js';
import { customExtensions, topBlockAt } from './editor-nodes.js';
import { COLORS, CALLOUT_KINDS, parseYoutube, textToHtml } from './sanitize.js';
import { sanitizer, renderMath } from './rich-view.js';
import { prepareImage, IMAGE_RULES } from './image-upload.js';

const COLOR_NAMES = { gray: '회색', brown: '갈색', orange: '주황', yellow: '노랑', green: '초록', blue: '파랑', purple: '보라', pink: '분홍', red: '빨강' };
const CALLOUT_NAMES = { info: '💡 알림', ok: '✅ 완료', warn: '⚠️ 주의', danger: '❗ 경고', note: '📌 메모', claude: '✻ 클로드', answer: '👾 클로드 답변' };
const EMOJIS = '😀 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😍 🥰 😘 😋 😎 🤩 🥳 🤔 🤨 😐 😴 😮 😢 😭 😤 😡 🥺 😱 🤯 🤗 🙏 👍 👎 👏 🙌 💪 👀 👋 🤝 ✌️ 👌 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 ✨ ⭐ 🔥 💯 ✅ ❌ ⚠️ ❗ ❓ 💡 📌 📎 📝 📅 📷 🎉 🎁 🎂 ☕ 🍚 🍜 🍺 🏠 🚗 ✈️ ⚽ 🎮 🎵 🌞 🌙 ☔ ❄️ 🌸 🍀 🐶 🐱'.split(' ');

const todayIso = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter((c) => c != null));
  return node;
}

// ── 입력 창 (링크 주소·유튜브 주소·수식·날짜) ───────────
// fields: [{ name, label, type('text'|'url'|'date'|'textarea'), value, placeholder }]
// 돌려주는 값: { name: 값 } 또는 취소하면 null. extra: 창에 더 넣을 버튼 [{ label, value }]
function askFields({ title, fields, submitLabel = '확인', extra = [], preview }) {
  return new Promise((resolve) => {
    const inputs = {};
    const previewBox = preview ? el('div', { class: 'jb-dialog-preview' }) : null;
    const form = el('form', { method: 'dialog' },
      el('h2', { class: 'dialog-title', text: title }),
      ...fields.map((f) => {
        const input = f.type === 'textarea'
          ? el('textarea', { class: 'input', rows: 3, placeholder: f.placeholder ?? '' })
          : el('input', { class: 'input', type: f.type ?? 'text', placeholder: f.placeholder ?? '' });
        input.value = f.value ?? '';
        input.setAttribute('aria-label', f.label);
        inputs[f.name] = input;
        if (preview) input.addEventListener('input', () => preview(previewBox, input.value));
        return el('label', { class: 'jb-dialog-field' }, el('span', { text: f.label }), input);
      }),
      previewBox,
      el('div', { class: 'dialog-actions' },
        ...extra.map((x) => el('button', { type: 'button', class: 'btn', text: x.label, onclick: () => finish({ __extra: x.value }) })),
        el('button', { type: 'button', class: 'btn', text: '취소', onclick: () => finish(null) }),
        el('button', { type: 'submit', class: 'btn btn-primary', text: submitLabel })));
    const dialog = el('dialog', { class: 'dialog jb-dialog' }, form);
    let done = false;
    function finish(value) {
      if (done) return;
      done = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(value);
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      finish(Object.fromEntries(Object.entries(inputs).map(([k, input]) => [k, input.value])));
    });
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); });
    dialog.addEventListener('close', () => finish(null));
    document.body.appendChild(dialog);
    dialog.showModal();
    const first = Object.values(inputs)[0];
    first?.focus();
    first?.select?.();
    if (preview && first) preview(previewBox, first.value);
  });
}

// 링크 주소 다듬기: http(s)·mailto만. 앞에 아무것도 없으면 https://를 붙인다
export function normalizeLink(input) {
  const text = String(input ?? '').trim();
  if (!text) return '';
  if (/^mailto:[^\s]+@[^\s]+$/i.test(text)) return text;
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(text)) return `mailto:${text}`;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

// ── "/" 메뉴와 "넣기" 메뉴에 나오는 블록 목록 ───────────
// keywords: 한글·영문 검색어. run(editor, ui): 고르면 실행
function blockItems(ui) {
  const chain = (editor) => editor.chain().focus();
  // 순서는 도구 막대와 똑같다 (2026-12-13 사용자 요청: 막대와 넣기 메뉴의 순서를 같게). 사진·이모지가 맨 앞 (작업 로그 79장)
  // cmd: 도구 막대 단추 이름 (막대의 같은 단추가 이 목록에서 만들어진다)
  // 카메라로 바로 찍기는 손가락으로 쓰는 기기(휴대폰·태블릿)에서만 (PC에서는 파일 고르기와 같아서 뺀다)
  const touch = globalThis.matchMedia?.('(pointer: coarse)').matches;
  return [
    { cmd: 'image', icon: '🖼', label: '사진', hint: '사진 올리기', keywords: 'image photo picture 사진 이미지 그림', run: () => ui.pickImages() },
    ...(touch ? [{ cmd: 'camera', icon: '📷', label: '카메라', hint: '찍어서 올리기', keywords: 'camera shot 카메라 촬영 사진 찍기', run: () => ui.takePhoto() }] : []),
    { cmd: 'emoji', icon: '😀', label: '이모지', hint: '', keywords: 'emoji 이모지 이모티콘', run: () => ui.openEmoji() },
    { cmd: 'paragraph', icon: '¶', label: '본문', hint: '보통 글', keywords: 'text paragraph 본문 문단 글', run: (e) => chain(e).setParagraph().run() },
    { cmd: 'h1', icon: 'H1', label: '제목 1', hint: '큰 제목', keywords: 'h1 heading 제목1 제목 큰', run: (e) => chain(e).setHeading({ level: 1 }).run() },
    { cmd: 'h2', icon: 'H2', label: '제목 2', hint: '중간 제목', keywords: 'h2 heading 제목2 제목 중간', run: (e) => chain(e).setHeading({ level: 2 }).run() },
    { cmd: 'h3', icon: 'H3', label: '제목 3', hint: '작은 제목', keywords: 'h3 heading 제목3 제목 작은', run: (e) => chain(e).setHeading({ level: 3 }).run() },
    { cmd: 'bullet', icon: '•', label: '글머리 목록', hint: '- 로 시작', keywords: 'bullet list ul 글머리 목록 리스트', run: (e) => chain(e).toggleBulletList().run() },
    { cmd: 'ordered', icon: '1.', label: '번호 목록', hint: '1. 로 시작', keywords: 'number ordered list ol 번호 목록 리스트', run: (e) => chain(e).toggleOrderedList().run() },
    { cmd: 'task', icon: '☑', label: '할 일 목록', hint: '[ ] 로 시작', keywords: 'todo task check 할일 할 일 체크 목록', run: (e) => chain(e).toggleTaskList().run() },
    { cmd: 'toggle', icon: '▸', label: '토글', hint: '접었다 펴기', keywords: 'toggle details 토글 접기', run: () => ui.insertToggle() },
    { cmd: 'quote', icon: '❝', label: '인용', hint: '> 로 시작', keywords: 'quote blockquote 인용', run: (e) => chain(e).toggleBlockquote().run() },
    { cmd: 'callout', icon: '💡', label: '콜아웃', hint: '강조 상자', keywords: 'callout 콜아웃 강조 상자 알림', run: () => ui.insertCallout() },
    { cmd: 'hr', icon: '—', label: '구분선', hint: '--- 입력', keywords: 'divider hr line 구분선 줄 선', run: (e) => chain(e).setHorizontalRule().run() },
    { cmd: 'codeblock', icon: '{ }', label: '코드 블록', hint: '``` 입력', keywords: 'code 코드 블록', run: (e) => chain(e).toggleCodeBlock().run() },
    { cmd: 'table', icon: '▦', label: '표', hint: '3×3 표', keywords: 'table 표 테이블', run: (e) => chain(e).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    { cmd: 'youtube', icon: '▶', label: '유튜브', hint: '동영상 주소', keywords: 'youtube video 유튜브 동영상 영상', run: () => ui.insertYoutube() },
    { cmd: 'math', icon: '√x', label: '수식', hint: 'LaTeX', keywords: 'math latex equation 수식', run: () => ui.insertMath(false) },
    { cmd: 'mathblock', icon: '∑', label: '수식 블록', hint: '가운데 큰 수식', keywords: 'math block latex equation 수식 블록', run: () => ui.insertMath(true) },
    { cmd: 'date', icon: '📅', label: '날짜', hint: '오늘 날짜', keywords: 'date today 날짜 오늘', run: (e) => chain(e).insertContent({ type: 'dateMention', attrs: { date: todayIso() } }).insertContent(' ').run() },
    { cmd: 'mention', icon: '@', label: '글 링크', hint: '다른 글 걸기', keywords: 'mention post link 글 링크 멘션', run: (e) => chain(e).insertContent('@').run() },
  ];
}

function filterItems(items, query) {
  const q = String(query ?? '').trim().toLowerCase().replace(/\s+/g, '');
  if (!q) return items;
  return items.filter((it) => `${it.label} ${it.keywords}`.toLowerCase().replace(/\s+/g, '').includes(q));
}

// ── 고르는 목록 (/ 메뉴, @ 메뉴가 같이 쓴다) ────────────
function suggestionList({ emptyText }) {
  let box = null;
  let items = [];
  let index = 0;
  let pick = () => {};
  const draw = () => {
    box.replaceChildren(...(items.length
      ? items.map((it, i) => el('button', {
        type: 'button', class: `jb-menu-item${i === index ? ' active' : ''}`, role: 'option', 'aria-selected': i === index ? 'true' : 'false',
        onmousedown: (e) => { e.preventDefault(); pick(it); },
      }, el('span', { class: 'jb-menu-icon', text: it.icon ?? '' }), el('span', { class: 'jb-menu-label', text: it.label }), it.hint ? el('span', { class: 'jb-menu-hint', text: it.hint }) : null))
      : [el('div', { class: 'jb-menu-empty', text: emptyText })]));
    box.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  };
  const place = (props) => {
    const rect = props.clientRect?.();
    if (!rect || !box) return;
    const vv = window.visualViewport;
    const viewH = vv ? vv.height + vv.offsetTop : window.innerHeight;
    const below = rect.bottom + 6;
    const height = Math.min(box.offsetHeight, 300);
    box.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${below + height > viewH - 56 && rect.top - height - 6 > 0 ? rect.top - height - 6 : below}px`;
  };
  return {
    onStart(props) {
      box = el('div', { class: 'jb-menu', role: 'listbox' });
      document.body.appendChild(box);
      this.onUpdate(props);
    },
    onUpdate(props) {
      items = props.items;
      index = Math.min(index, Math.max(0, items.length - 1));
      pick = (item) => props.command(item);
      if (!box) return;
      draw();
      place(props);
    },
    onKeyDown({ event }) {
      if (!box) return false;
      if (event.key === 'Escape') { box.remove(); box = null; return true; }
      if (!items.length) return false;
      if (event.key === 'ArrowDown') { index = (index + 1) % items.length; draw(); return true; }
      if (event.key === 'ArrowUp') { index = (index - 1 + items.length) % items.length; draw(); return true; }
      if (event.key === 'Enter' || event.key === 'Tab') { pick(items[index]); return true; }
      return false;
    },
    onExit() {
      box?.remove();
      box = null;
      index = 0;
    },
  };
}

// ── 편집기 만들기 ───────────────────────────────────────
// mount        : 편집기를 넣을 요소
// content      : 처음 내용, format: 'html' | 'text' (text면 문단으로 바꿔 연다)
// uploadImage  : async (blob) => { url }          — api.uploadImage
// searchPosts  : async (검색어) => [{ id, title }] — api.searchPostTitles
// limits       : { chars, images }
// toast        : 안내 글 띄우기
// titleLine    : true면 첫 줄이 글 제목이다 (2026-12-02 사용자 지시: 제목 칸 대신 본문 첫 줄). 첫 줄은 "제목 1"(h1)로 시작한다
// title        : titleLine일 때 첫 줄에 넣어 둘 제목 (글 수정)
// kind         : 'post'(글) | 'comment'(댓글: 도구 막대를 줄이고 첫 줄은 평문 문단으로 시작한다)
// placeholder  : 빈 편집기에 보일 안내 (기본값은 글쓰기 안내)
// 돌려주는 값: { getHTML(), getTitle(), getBodyHTML(), getTextLength(), imageCount(), isUploading(), isEmpty(), focus(), destroy(), editor }
export function createPostEditor({
  mount, content = '', format = 'html', uploadImage, searchPosts, limits, toast = () => {},
  titleLine = false, title = '', kind = 'post', placeholder = null,
}) {
  const unit = kind === 'comment' ? '댓글' : '글';
  const root = el('div', { class: `jb-ed${titleLine ? ' jb-ed-titled' : ''}${kind === 'comment' ? ' jb-ed-comment' : ''}` });
  const toolbar = el('div', { class: 'jb-ed-toolbar', role: 'toolbar', 'aria-label': '서식 도구' });
  const context = el('div', { class: 'jb-ed-context', hidden: true });
  const body = el('div', { class: 'jb-ed-body' });
  const status = el('div', { class: 'jb-ed-status' });
  const bubble = el('div', { class: 'jb-bubble', hidden: true });
  const handle = el('button', { type: 'button', class: 'jb-handle', draggable: 'true', title: '끌어서 옮기기 · 눌러서 메뉴', 'aria-label': '블록 메뉴', hidden: true, text: '⋮⋮' });
  const fileInput = el('input', { type: 'file', accept: IMAGE_RULES.accept, multiple: true, hidden: true, 'aria-hidden': 'true', tabindex: '-1' });
  const cameraInput = el('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'jb-camera-input', hidden: true, 'aria-hidden': 'true', tabindex: '-1' });
  // 도구 막대와 그 아래 콜아웃·표 도구 줄을 한 묶음으로 화면 위에 붙인다 (예전에는 도구 막대만 따라와
  // 아래로 내리면 콜아웃 줄이 사라졌다, 2026-12-13 사용자 신고)
  const top = el('div', { class: 'jb-ed-top' });
  top.append(toolbar, context);
  root.append(top, body, status, fileInput);
  body.append(handle);
  mount.replaceChildren(root, cameraInput); // 촬영 입력은 편집기 밖에 둔다
  document.body.appendChild(bubble);

  let editor;
  let uploading = 0;
  let uploadSeq = 0;
  let popover = null;
  let destroyed = false;
  const cleanups = [];
  const on = (target, type, fn, options) => { target.addEventListener(type, fn, options); cleanups.push(() => target.removeEventListener(type, fn, options)); };

  // ── 떠 있는 작은 창 (색·이모지·블록 메뉴) ──
  function closePopover() {
    popover?.remove();
    popover = null;
  }
  function openPopover(anchor, content, { align = 'left' } = {}) {
    closePopover();
    popover = el('div', { class: 'jb-popover' }, content);
    popover.addEventListener('mousedown', (e) => { if (!e.target.closest('input, textarea')) e.preventDefault(); });
    document.body.appendChild(popover);
    const rect = anchor.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewH = vv ? vv.height + vv.offsetTop : window.innerHeight;
    const width = popover.offsetWidth;
    const height = popover.offsetHeight;
    let left = align === 'right' ? rect.right - width : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = rect.bottom + 6;
    if (top + height > viewH - 8) top = Math.max(8, rect.top - height - 6);
    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
  }
  on(document, 'mousedown', (e) => { if (popover && !popover.contains(e.target) && !e.target.closest('[data-popover]')) closePopover(); });
  on(document, 'keydown', (e) => { if (e.key === 'Escape') closePopover(); });

  // ── 사진 ──
  const imageCount = () => {
    let n = 0;
    editor.state.doc.descendants((node) => { if (node.type.name === 'image') n += 1; });
    return n;
  };
  function findUpload(id) {
    let found = null;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'image' && node.attrs.uploadId === id) found = { node, pos };
      return !found;
    });
    return found;
  }
  async function addImages(files, at) {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    const room = limits.images - imageCount();
    if (room <= 0) return toast(`사진은 ${unit} 하나에 ${limits.images}장까지 넣을 수 있어요.`);
    if (list.length > room) toast(`사진은 ${unit} 하나에 ${limits.images}장까지예요. 앞의 ${room}장만 넣을게요.`);
    const picked = list.slice(0, room);
    // 미리보기를 먼저 한꺼번에 넣고(올리는 중 표시) 한 장씩 차례로 줄여서 올린다
    // (한 장씩 따로 넣으면 방금 넣은 사진이 선택된 채라 다음 사진이 그 자리를 덮어쓴다)
    const jobs = picked.map((file) => ({ id: `up${++uploadSeq}`, file, preview: URL.createObjectURL(file) }));
    const nodes = jobs.map((job) => ({ type: 'image', attrs: { src: job.preview, uploadId: job.id } }));
    // 넣을 자리: 끌어 놓은 자리 → (사진 같은 블록이 선택돼 있으면) 그 블록 바로 뒤 → 커서 자리
    // 블록이 선택된 채로 그냥 넣으면 그 블록(방금 넣은 사진 등)이 새 사진으로 바뀌어 버린다
    const { selection } = editor.state;
    let pos = typeof at === 'number' ? Math.min(at, editor.state.doc.content.size) : null;
    if (pos === null && selection instanceof NodeSelection) pos = selection.to;
    // 제목 줄 방식: 사진이 첫 줄(제목) 안이나 그 앞으로 들어가 제목이 갈라지지 않게 제목 바로 뒤에 넣는다
    if (titleLine && editor.state.doc.firstChild) {
      const titleEnd = editor.state.doc.firstChild.nodeSize;
      if (pos !== null ? pos < titleEnd : selection.$from.index(0) === 0) pos = titleEnd;
    }
    const chain = editor.chain().setMeta('addToHistory', false);
    if (pos === null) chain.focus().insertContent(nodes).run();
    else chain.insertContentAt(pos, nodes).run();
    uploading += jobs.length;
    updateStatus();
    for (const job of jobs) {
      try {
        const prepared = await prepareImage(job.file);
        const { url } = await uploadImage(prepared.blob);
        if (destroyed) return;
        const found = findUpload(job.id);
        if (found) {
          editor.view.dispatch(editor.state.tr.setMeta('addToHistory', false).setNodeMarkup(found.pos, undefined, {
            ...found.node.attrs, src: url, width: prepared.width, height: prepared.height, uploadId: null,
          }));
        }
      } catch (err) {
        if (destroyed) return;
        const found = findUpload(job.id);
        if (found) editor.view.dispatch(editor.state.tr.setMeta('addToHistory', false).delete(found.pos, found.pos + found.node.nodeSize));
        toast(err?.message || '사진을 올리지 못했어요.');
      } finally {
        URL.revokeObjectURL(job.preview);
        uploading -= 1;
        if (!destroyed) updateStatus();
      }
    }
  }
  for (const input of [fileInput, cameraInput]) on(input, 'change', () => { addImages(input.files); input.value = ''; });

  // 사진 ⚙️ → 그리기 → 저장하면 그린 사진을 새로 올려 바꾼다 (되돌리기(Ctrl+Z)로 앞 사진으로)
  let drawing = false;
  async function editImage({ node, pos }) {
    if (drawing || node.attrs.uploadId) return;
    drawing = true;
    const src = node.attrs.src;
    const id = `draw${++uploadSeq}`;
    // 올리는 중 표시는 되돌리기 기록에 넣지 않는다
    const mark = (found, uploadId) => editor.view.dispatch(editor.state.tr.setMeta('addToHistory', false).setNodeMarkup(found.pos, undefined, { ...found.node.attrs, uploadId }));
    try {
      const { openImageDrawer } = await import('./image-draw.js');
      const drawn = await openImageDrawer({ src });
      if (!drawn || destroyed) return;
      // 누른 그 사진 (같은 사진을 두 번 넣었을 수 있다)
      const here = editor.state.doc.nodeAt(pos);
      if (here?.type.name !== 'image' || here.attrs.src !== src) return;
      mark({ node: here, pos }, id); // 올리는 중 (그동안 글을 저장하지 않게)
      uploading += 1;
      updateStatus();
      try {
        const { url } = await uploadImage(drawn.blob);
        const found = !destroyed && findUpload(id);
        if (found) {
          mark(found, null);
          editor.view.dispatch(editor.state.tr.setNodeMarkup(found.pos, undefined, { ...found.node.attrs, src: url, width: drawn.width, height: drawn.height, uploadId: null }));
        }
      } catch (err) {
        const found = !destroyed && findUpload(id);
        if (found) mark(found, null);
        throw err;
      } finally {
        uploading -= 1;
        if (!destroyed) updateStatus();
      }
    } catch (err) {
      toast(err?.message || '사진을 수정하지 못했어요.');
    } finally {
      drawing = false;
    }
  }

  // ── 넣기 동작들 ──
  const ui = {
    pickImages: () => fileInput.click(),
    takePhoto: () => cameraInput.click(),
    insertToggle() {
      const { from } = editor.state.selection;
      editor.chain().focus().insertContent({
        type: 'toggle',
        content: [{ type: 'toggleSummary' }, { type: 'toggleBody', content: [{ type: 'paragraph' }] }],
      }).run();
      // 새 토글의 제목 줄로 커서를 옮긴다
      let target = null;
      editor.state.doc.nodesBetween(Math.max(0, from - 1), editor.state.doc.content.size, (node, pos) => {
        if (target === null && node.type.name === 'toggleSummary' && pos >= from - 1) target = pos + 1;
        return target === null;
      });
      if (target !== null) editor.commands.setTextSelection(target);
    },
    insertCallout() {
      if (editor.isActive('callout')) return editor.chain().focus().lift('callout').run();
      return editor.chain().focus().wrapIn('callout', { kind: 'info' }).run();
    },
    async insertYoutube() {
      const answer = await askFields({ title: '유튜브 동영상 넣기', submitLabel: '넣기', fields: [{ name: 'url', label: '유튜브 주소', type: 'url', placeholder: 'https://www.youtube.com/watch?v=…' }] });
      if (!answer) return editor.commands.focus();
      const found = parseYoutube(answer.url);
      if (!found) { toast('유튜브 주소가 아니에요.'); return editor.commands.focus(); }
      editor.chain().focus().insertContent({ type: 'youtube', attrs: { videoId: found.id, start: found.start } }).run();
    },
    async insertMath(block, existing) {
      const answer = await askFields({
        title: block ? '수식 블록' : '수식',
        submitLabel: existing ? '고치기' : '넣기',
        fields: [{ name: 'latex', label: 'LaTeX 수식', type: 'textarea', value: existing?.node.attrs.latex ?? '', placeholder: '예: E = mc^2,  \\frac{a}{b},  \\sqrt{x}' }],
        preview: (box, value) => { box.textContent = ''; if (value.trim()) renderMath(box, value, block); },
      });
      if (!answer || !answer.latex.trim()) return editor.commands.focus();
      const latex = answer.latex.trim().slice(0, 2000);
      if (existing) {
        editor.view.dispatch(editor.state.tr.setNodeMarkup(existing.pos, undefined, { latex }));
        return editor.commands.focus();
      }
      editor.chain().focus().insertContent({ type: block ? 'mathBlock' : 'mathInline', attrs: { latex } }).run();
    },
    async editDate({ node, pos }) {
      const answer = await askFields({ title: '날짜', fields: [{ name: 'date', label: '날짜', type: 'date', value: node.attrs.date }] });
      if (answer && /^\d{4}-\d{2}-\d{2}$/.test(answer.date)) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { date: answer.date }));
      editor.commands.focus();
    },
    async editLink() {
      const current = editor.getAttributes('link').href ?? '';
      const answer = await askFields({
        title: '링크', submitLabel: '적용',
        fields: [{ name: 'href', label: '주소', type: 'text', value: current, placeholder: 'https://…' }],
        extra: current ? [{ label: '링크 지우기', value: 'remove' }] : [],
      });
      if (!answer) return editor.commands.focus();
      if (answer.__extra === 'remove') return editor.chain().focus().extendMarkRange('link').unsetLink().run();
      const href = normalizeLink(answer.href);
      if (!href) { toast('http(s) 주소나 이메일 주소만 넣을 수 있어요.'); return editor.commands.focus(); }
      if (editor.state.selection.empty && !current) {
        return editor.chain().focus().insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
      }
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    },
    openEmoji(anchor) {
      const grid = el('div', { class: 'jb-emoji-grid' }, ...EMOJIS.map((emoji) => el('button', {
        type: 'button', class: 'jb-emoji', text: emoji, 'aria-label': emoji,
        onclick: () => { editor.chain().focus().insertContent(emoji).run(); closePopover(); },
      })));
      openPopover(anchor ?? toolbar.querySelector('[data-cmd="emoji"]') ?? toolbar, grid);
    },
    openColors(anchor) {
      const row = (title, mark) => el('div', { class: 'jb-color-row' },
        el('span', { class: 'jb-color-title', text: title }),
        el('button', { type: 'button', class: 'jb-color jb-color-none', title: '기본', 'aria-label': `${title} 기본`, text: '×', onclick: () => { editor.chain().focus().unsetMark(mark).run(); closePopover(); } }),
        ...COLORS.map((c) => el('button', {
          type: 'button', class: 'jb-color', title: COLOR_NAMES[c], 'aria-label': `${title} ${COLOR_NAMES[c]}`,
          [mark === 'textColor' ? 'data-color' : 'data-bg']: c, text: '가',
          onclick: () => { editor.chain().focus().setMark(mark, { color: c }).run(); closePopover(); },
        })));
      openPopover(anchor, el('div', { class: 'jb-colors' }, row('글자색', 'textColor'), row('배경색', 'bgColor')));
    },
    openInsert(anchor) {
      const list = el('div', { class: 'jb-menu jb-menu-static' }, ...blockItems(ui).map((it) => el('button', {
        type: 'button', class: 'jb-menu-item',
        onclick: () => { closePopover(); it.run(editor, ui); },
      }, el('span', { class: 'jb-menu-icon', text: it.icon }), el('span', { class: 'jb-menu-label', text: it.label }), it.hint ? el('span', { class: 'jb-menu-hint', text: it.hint }) : null)));
      openPopover(anchor, list);
    },
    openBlockMenu(anchor, pos) {
      const act = (label, fn) => el('button', { type: 'button', class: 'jb-menu-item', onclick: () => { closePopover(); fn(); } }, el('span', { class: 'jb-menu-label', text: label }));
      const select = () => editor.chain().focus().setTextSelection(Math.min(pos + 1, editor.state.doc.content.size)).run();
      const turn = (label, fn) => act(label, () => { select(); fn(editor.chain().focus()).run(); });
      openPopover(anchor, el('div', { class: 'jb-menu jb-menu-static' },
        act('↑ 위로 옮기기', () => editor.commands.moveBlock(-1, pos + 1)),
        act('↓ 아래로 옮기기', () => editor.commands.moveBlock(1, pos + 1)),
        act('⧉ 복제', () => editor.commands.duplicateBlock(pos + 1)),
        act('🗑 삭제', () => editor.commands.deleteBlock(pos + 1)),
        el('div', { class: 'jb-menu-sep', text: '바꾸기' }),
        turn('¶ 본문', (c) => c.clearNodes()),
        turn('H1 제목 1', (c) => c.clearNodes().setHeading({ level: 1 })),
        turn('H2 제목 2', (c) => c.clearNodes().setHeading({ level: 2 })),
        turn('H3 제목 3', (c) => c.clearNodes().setHeading({ level: 3 })),
        turn('• 글머리 목록', (c) => c.clearNodes().toggleBulletList()),
        turn('1. 번호 목록', (c) => c.clearNodes().toggleOrderedList()),
        turn('☑ 할 일 목록', (c) => c.clearNodes().toggleTaskList()),
        turn('❝ 인용', (c) => c.clearNodes().toggleBlockquote()),
        turn('</> 코드 블록', (c) => c.clearNodes().toggleCodeBlock())));
    },
  };

  // ── "/" 메뉴, "@" 메뉴 ──
  const SlashMenu = Extension.create({
    name: 'slashMenu',
    addProseMirrorPlugins() {
      return [Suggestion({
        editor: this.editor,
        pluginKey: new PluginKey('slashMenu'),
        char: '/',
        allowedPrefixes: null,
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from);
          return $from.parent.type.name !== 'codeBlock' && !$from.marks().some((m) => m.type.name === 'code');
        },
        items: ({ query }) => filterItems(blockItems(ui), query),
        command: ({ editor: ed, range, props }) => {
          ed.chain().focus().deleteRange(range).run();
          props.run(ed, ui);
        },
        render: () => suggestionList({ emptyText: '맞는 블록이 없어요' }),
      })];
    },
  });
  const MentionMenu = Extension.create({
    name: 'mentionMenu',
    addProseMirrorPlugins() {
      return [Suggestion({
        editor: this.editor,
        pluginKey: new PluginKey('mentionMenu'),
        char: '@',
        allowSpaces: true,
        allow: ({ state, range }) => state.doc.resolve(range.from).parent.type.name !== 'codeBlock',
        items: async ({ query }) => {
          const q = query.trim();
          const dates = [
            { icon: '📅', label: '오늘', hint: todayIso(), keywords: 'today 오늘 날짜', date: todayIso() },
            { icon: '📅', label: '내일', hint: todayIso(1), keywords: 'tomorrow 내일 날짜', date: todayIso(1) },
            { icon: '📅', label: '어제', hint: todayIso(-1), keywords: 'yesterday 어제 날짜', date: todayIso(-1) },
          ];
          let posts = [];
          try {
            posts = (await searchPosts(q)).map((p) => ({ icon: '📄', label: p.title, hint: `글 ${p.id}`, post: p }));
          } catch { /* 글을 못 찾아도 날짜는 고를 수 있다 */ }
          return [...filterItems(dates, q), ...posts].slice(0, 10);
        },
        command: ({ editor: ed, range, props }) => {
          const node = props.post
            ? { type: 'postLink', attrs: { id: props.post.id, title: props.post.title } }
            : { type: 'dateMention', attrs: { date: props.date } };
          ed.chain().focus().insertContentAt(range, [node, { type: 'text', text: ' ' }]).run();
        },
        render: () => suggestionList({ emptyText: '맞는 글이 없어요' }),
      })];
    },
  });

  // ── 블록 손잡이 (데스크톱: 끌어 옮기기 + 블록 메뉴) ──
  let handlePos = null;
  const DragHandle = Extension.create({
    name: 'dragHandle',
    addProseMirrorPlugins() {
      return [new Plugin({
        key: new PluginKey('dragHandle'),
        props: {
          handleDOMEvents: {
            mousemove: (view, event) => {
              if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return false;
              const box = view.dom.getBoundingClientRect();
              const found = view.posAtCoords({ left: box.left + 24, top: event.clientY });
              if (!found) return false;
              const block = topBlockAt(view.state, found.inside >= 0 ? found.inside : found.pos);
              const dom = block && view.nodeDOM(block.pos);
              if (!dom || !dom.getBoundingClientRect) return false;
              handlePos = block.pos;
              const rect = dom.getBoundingClientRect();
              const parent = body.getBoundingClientRect();
              handle.hidden = false;
              handle.style.top = `${rect.top - parent.top + body.scrollTop + 2}px`;
              return false;
            },
          },
        },
      })];
    },
  });
  on(body, 'mouseleave', () => { if (!popover) handle.hidden = true; });
  on(handle, 'dragstart', (e) => {
    if (handlePos === null) return;
    const { view } = editor;
    const node = view.state.doc.nodeAt(handlePos);
    if (!node) return;
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, handlePos)));
    const slice = view.state.selection.content();
    const dom = view.nodeDOM(handlePos);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', node.textContent || ' ');
    if (dom?.nodeType === 1) e.dataTransfer.setDragImage(dom, 0, 0);
    view.dragging = { slice, move: true };
  });
  on(handle, 'click', () => { if (handlePos !== null) ui.openBlockMenu(handle, handlePos); });
  handle.setAttribute('data-popover', '');

  // ── 편집기 본체 ──
  const bodyHtml = format === 'text' ? textToHtml(content) : sanitizer.sanitize(content);
  // 제목 줄 방식: 첫 줄을 "제목 1"로 두고 그 아래에 본문. 새 글은 제목 줄 하나로 시작한다 (Enter를 누르면 둘째 줄 평문 문단)
  // 댓글: 첫 줄은 평문 문단 (빈 편집기는 원래 빈 문단 하나로 시작한다)
  const initial = titleLine
    ? `${textToHtml(String(title ?? '').replace(/\s+/g, ' ').trim()).replace(/^<p>/, '<h1>').replace(/<\/p>$/, '</h1>')}${bodyHtml.trim() ? bodyHtml : ''}`
    : (kind === 'comment' && !bodyHtml.trim() ? '<p></p>' : bodyHtml);
  const bodyHint = placeholder ?? "내용을 입력하세요. '/'를 누르면 제목·목록·사진 같은 블록을 넣을 수 있어요";
  // 빈 줄 안내: 제목 줄 방식이면 모든 빈 줄에 본문 안내를 달아 두고, 무엇을 보일지는 CSS가 줄 위치로 정한다
  // (첫 줄: "제목" 안내, 제목 바로 다음의 마지막 빈 문단: 본문 안내. editor.css "제목 줄 방식")
  // 안내 글을 줄 위치로 계산하지 않는 까닭: 편집기는 바뀐 범위의 안내만 다시 계산해서, 다른 줄의 안내 글이 옛 값으로 남는다
  const placeholderText = bodyHint;
  editor = new Editor({
    element: body,
    content: initial,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: 'https',
          protocols: ['http', 'https', 'mailto'],
          HTMLAttributes: { rel: 'noopener noreferrer nofollow ugc', target: '_blank' },
          isAllowedUri: (url) => /^(https?:\/\/|mailto:)/i.test(String(url ?? '').trim()),
        },
        dropcursor: { color: '#1f8a5b', width: 3 },
        // 글이 표·사진·코드 블록 같은 블록으로 끝나면 그 뒤에 이어 쓸 빈 문단을 하나 붙여 준다.
        // 글자를 치는 블록(문단·제목·목록·인용) 뒤에는 붙이지 않는다 (전체 선택 뒤 목록으로 바꿀 때 빈 항목이 생기지 않게)
        trailingNode: { node: 'paragraph', notAfter: ['paragraph', 'heading', 'bulletList', 'orderedList', 'taskList', 'blockquote'] },
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      // 표: 너비 조절은 쓰지 않는다. 저장되는 HTML에 style·colgroup이 들어가지 않게 그리는 모양을 단순하게 바꾼다
      Table.extend({ renderHTML: ({ HTMLAttributes }) => ['table', HTMLAttributes, ['tbody', 0]] }).configure({ resizable: false }),
      TableRow, TableHeader, TableCell,
      Placeholder.configure({ placeholder: placeholderText, showOnlyCurrent: !titleLine }),
      ...customExtensions({
        isOwnImage: sanitizer.isOwnImage,
        onEditMath: ({ node, pos }) => ui.insertMath(node.type.name === 'mathBlock', { node, pos }),
        onEditDate: (args) => ui.editDate(args),
        onEditImage: (args) => editImage(args),
        onFiles: (files, pos) => addImages(files, pos),
      }),
      SlashMenu, MentionMenu, DragHandle,
    ],
    editorProps: {
      attributes: { class: 'jb-rich jb-ed-content', role: 'textbox', 'aria-multiline': 'true', 'aria-label': titleLine ? '제목(첫 줄)과 내용' : kind === 'comment' ? '댓글 내용' : '내용' },
    },
    onTransaction: () => { if (!destroyed) refresh(); },
    onFocus: () => root.classList.add('focused'),
    onBlur: () => { root.classList.remove('focused'); },
  });

  // ── 도구 막대 ──
  const button = (cmd, label, title, attrs = {}) => el('button', { type: 'button', class: 'jb-tool', 'data-cmd': cmd, title, 'aria-label': title, ...attrs }, label);
  const sep = () => el('span', { class: 'jb-tool-sep', 'aria-hidden': 'true' });
  // 넣기 메뉴의 모든 블록을 막대에도 단추로, 넣기 메뉴와 같은 순서로 (2026-12-13 사용자 요청)
  // 사진·이모지는 '넣기' 바로 다음 (2026-12-12 사용자 요청, 작업 로그 79장), 글자 서식 단추는 그 뒤
  const items = blockItems(ui);
  const itemButton = (it) => button(it.cmd, it.icon, it.label, it.cmd === 'emoji' ? { 'data-popover': '' } : {});
  const [picks, blocks] = [items.filter((it) => ['image', 'camera', 'emoji'].includes(it.cmd)), items.filter((it) => !['image', 'camera', 'emoji'].includes(it.cmd))];
  toolbar.append(
    button('undo', '↶', '실행 취소 (Ctrl+Z)'), button('redo', '↷', '다시 실행 (Ctrl+Shift+Z)'), sep(),
    button('insert', '＋ 넣기', '블록 넣기 (본문에서 / 를 눌러도 돼요)', { 'data-popover': '' }),
    ...picks.map(itemButton), sep(),
    button('bold', el('b', { text: 'B' }), '굵게 (Ctrl+B)'), button('italic', el('i', { text: 'I' }), '기울임 (Ctrl+I)'),
    button('underline', el('u', { text: 'U' }), '밑줄 (Ctrl+U)'), button('strike', el('s', { text: 'S' }), '취소선'),
    button('code', '</>', '코드 글자'), button('color', 'A', '글자색·배경색', { 'data-popover': '', class: 'jb-tool jb-tool-color' }),
    button('link', '🔗', '링크 (Ctrl+K)'), sep(),
    ...blocks.map(itemButton), sep(),
    button('outdent', '⇤', '내어쓰기 (Shift+Tab)'), button('indent', '⇥', '들여쓰기 (Tab)'),
    button('up', '↑', '블록을 위로 (Ctrl+Shift+↑)'), button('down', '↓', '블록을 아래로 (Ctrl+Shift+↓)'),
  );
  // 댓글: 짧은 글이라 블록 넣기·제목·할 일·들여쓰기·블록 옮기기 단추는 숨긴다 (본문에서 '/'로는 넣을 수 있다)
  if (kind === 'comment') {
    for (const cmd of ['insert', 'paragraph', 'h1', 'h2', 'h3', 'task', 'toggle', 'callout', 'hr', 'codeblock', 'table', 'youtube', 'math', 'mathblock', 'date', 'mention', 'outdent', 'indent', 'up', 'down']) toolbar.querySelector(`[data-cmd="${cmd}"]`).hidden = true;
    // 숨긴 단추 때문에 구분선이 겹치거나 끝에 남지 않게 정리한다
    let prevSep = true;
    for (const node of toolbar.children) {
      if (node.hidden) continue;
      if (node.classList.contains('jb-tool-sep')) { if (prevSep) node.hidden = true; prevSep = true; } else prevSep = false;
    }
    const visible = [...toolbar.children].filter((n) => !n.hidden);
    if (visible.at(-1)?.classList.contains('jb-tool-sep')) visible.at(-1).hidden = true;
  }
  const listItemType = () => (editor.isActive('taskItem') ? 'taskItem' : 'listItem');
  // 막대에만 있는 단추(제목·목록 등은 다시 누르면 풀리게)와 넣기 메뉴 블록 단추
  const actions = {
    ...Object.fromEntries(items.map((it) => [it.cmd, () => it.run(editor, ui)])),
    undo: () => editor.chain().focus().undo().run(),
    redo: () => editor.chain().focus().redo().run(),
    insert: (btn) => ui.openInsert(btn),
    bold: () => editor.chain().focus().toggleBold().run(),
    italic: () => editor.chain().focus().toggleItalic().run(),
    underline: () => editor.chain().focus().toggleUnderline().run(),
    strike: () => editor.chain().focus().toggleStrike().run(),
    code: () => editor.chain().focus().toggleCode().run(),
    color: (btn) => ui.openColors(btn),
    link: () => ui.editLink(),
    h1: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
    h2: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
    h3: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
    bullet: () => editor.chain().focus().toggleBulletList().run(),
    ordered: () => editor.chain().focus().toggleOrderedList().run(),
    task: () => editor.chain().focus().toggleTaskList().run(),
    outdent: () => editor.chain().focus().liftListItem(listItemType()).run(),
    indent: () => editor.chain().focus().sinkListItem(listItemType()).run(),
    quote: () => editor.chain().focus().toggleBlockquote().run(),
    image: () => ui.pickImages(),
    camera: () => ui.takePhoto(),
    emoji: (btn) => ui.openEmoji(btn),
    up: () => editor.chain().focus().moveBlock(-1).run(),
    down: () => editor.chain().focus().moveBlock(1).run(),
  };
  const activeChecks = {
    bold: () => editor.isActive('bold'), italic: () => editor.isActive('italic'), underline: () => editor.isActive('underline'),
    strike: () => editor.isActive('strike'), code: () => editor.isActive('code'), link: () => editor.isActive('link'),
    color: () => editor.isActive('textColor') || editor.isActive('bgColor'),
    h1: () => editor.isActive('heading', { level: 1 }), h2: () => editor.isActive('heading', { level: 2 }), h3: () => editor.isActive('heading', { level: 3 }),
    bullet: () => editor.isActive('bulletList'), ordered: () => editor.isActive('orderedList'), task: () => editor.isActive('taskList'),
    quote: () => editor.isActive('blockquote'), codeblock: () => editor.isActive('codeBlock'),
  };
  // 도구 막대를 눌러도 본문의 선택과 키보드가 유지되게 한다
  const keepFocus = (e) => { if (!e.target.closest('input, textarea, select')) e.preventDefault(); };
  on(toolbar, 'mousedown', keepFocus);
  on(context, 'mousedown', keepFocus);
  on(bubble, 'mousedown', keepFocus);
  const runTool = (e) => {
    const btn = e.target.closest('[data-cmd]');
    if (!btn || btn.disabled) return;
    if (btn.hasAttribute('data-popover') && popover && popover.dataset.owner === btn.dataset.cmd) return closePopover();
    actions[btn.dataset.cmd]?.(btn);
    if (popover && btn.hasAttribute('data-popover')) popover.dataset.owner = btn.dataset.cmd;
  };
  on(toolbar, 'click', runTool);
  on(bubble, 'click', runTool);

  // 글자를 고르면 뜨는 서식 막대 (데스크톱)
  bubble.append(
    button('bold', el('b', { text: 'B' }), '굵게'), button('italic', el('i', { text: 'I' }), '기울임'),
    button('underline', el('u', { text: 'U' }), '밑줄'), button('strike', el('s', { text: 'S' }), '취소선'),
    button('code', '</>', '코드 글자'), button('color', 'A', '글자색·배경색', { 'data-popover': '', class: 'jb-tool jb-tool-color' }),
    button('link', '🔗', '링크'),
  );
  function placeBubble() {
    const { state, view } = editor;
    const { from, to, empty } = state.selection;
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const textSelected = !empty && !editor.isActive('codeBlock') && state.doc.textBetween(from, to, ' ').trim();
    if (!fine || !textSelected || !view.hasFocus() || !editor.isEditable) { bubble.hidden = true; return; }
    bubble.hidden = false;
    const a = view.coordsAtPos(from);
    const b = view.coordsAtPos(to);
    const width = bubble.offsetWidth;
    const left = Math.max(8, Math.min((a.left + b.right) / 2 - width / 2, window.innerWidth - width - 8));
    const top = Math.min(a.top, b.top) - bubble.offsetHeight - 8;
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top < 8 ? Math.max(a.bottom, b.bottom) + 8 : top}px`;
  }
  on(window, 'scroll', () => { if (!bubble.hidden) placeBubble(); }, { passive: true });

  // 표·콜아웃 안에 있을 때 나오는 줄
  const ctxButton = (label, title, fn) => el('button', { type: 'button', class: 'jb-tool jb-tool-text', title, 'aria-label': title, onclick: () => fn() }, label);
  const tableTools = el('div', { class: 'jb-ctx-group', 'data-ctx': 'table' },
    el('span', { class: 'jb-ctx-title', text: '표' }),
    ctxButton('행 +', '아래에 행 추가', () => editor.chain().focus().addRowAfter().run()),
    ctxButton('행 −', '행 삭제', () => editor.chain().focus().deleteRow().run()),
    ctxButton('열 +', '오른쪽에 열 추가', () => editor.chain().focus().addColumnAfter().run()),
    ctxButton('열 −', '열 삭제', () => editor.chain().focus().deleteColumn().run()),
    ctxButton('제목 행', '첫 행을 제목 행으로 바꾸기/풀기', () => editor.chain().focus().toggleHeaderRow().run()),
    ctxButton('표 삭제', '표 삭제', () => editor.chain().focus().deleteTable().run()));
  const calloutTools = el('div', { class: 'jb-ctx-group', 'data-ctx': 'callout' },
    el('span', { class: 'jb-ctx-title', text: '콜아웃' }),
    ...CALLOUT_KINDS.map((kind) => ctxButton(CALLOUT_NAMES[kind], `${CALLOUT_NAMES[kind]} 모양`, () => editor.chain().focus().updateAttributes('callout', { kind }).run())),
    ctxButton('풀기', '콜아웃 풀기', () => editor.chain().focus().lift('callout').run()));
  context.append(tableTools, calloutTools);

  // ── 상태 줄 ──
  const countEl = el('span', { class: 'jb-ed-count' });
  const uploadEl = el('span', { class: 'jb-ed-uploading', role: 'status', 'aria-live': 'polite' });
  status.append(uploadEl, countEl);
  function updateStatus() {
    const chars = editor.state.doc.textContent.length;
    const images = imageCount();
    countEl.textContent = `${chars.toLocaleString('ko-KR')} / ${limits.chars.toLocaleString('ko-KR')}자${images ? ` · 사진 ${images}/${limits.images}` : ''}`;
    countEl.classList.toggle('over', chars > limits.chars);
    uploadEl.textContent = uploading > 0 ? `사진 올리는 중… (${uploading}장 남음)` : '';
    root.classList.toggle('uploading', uploading > 0);
  }

  function refresh() {
    for (const btn of [...toolbar.querySelectorAll('[data-cmd]'), ...bubble.querySelectorAll('[data-cmd]')]) {
      const check = activeChecks[btn.dataset.cmd];
      if (check) btn.classList.toggle('active', Boolean(check()));
    }
    toolbar.querySelector('[data-cmd="undo"]').disabled = !editor.can().undo();
    toolbar.querySelector('[data-cmd="redo"]').disabled = !editor.can().redo();
    const inList = editor.isActive('listItem') || editor.isActive('taskItem');
    toolbar.querySelector('[data-cmd="indent"]').disabled = !inList;
    toolbar.querySelector('[data-cmd="outdent"]').disabled = !inList;
    const inTable = editor.isActive('table');
    const inCallout = editor.isActive('callout');
    tableTools.hidden = !inTable;
    calloutTools.hidden = !inCallout;
    context.hidden = !inTable && !inCallout;
    updateStatus();
    placeBubble();
  }

  // Ctrl+K: 링크
  on(body, 'keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); ui.editLink(); }
  });

  // ── 모바일: 도구 막대를 키보드 바로 위에 붙인다 ──
  const vv = window.visualViewport;
  const coarse = window.matchMedia('(pointer: coarse), (max-width: 720px)');
  function placeToolbar() {
    const fixed = coarse.matches && root.classList.contains('focused');
    root.classList.toggle('mobile-bar', fixed);
    if (!fixed) { toolbar.style.bottom = ''; return; }
    // 키보드가 올라오면 보이는 영역(visualViewport)만 줄어든다 → 그만큼 막대를 올린다
    const hidden = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
    toolbar.style.bottom = `${hidden}px`;
  }
  if (vv) { on(vv, 'resize', placeToolbar); on(vv, 'scroll', placeToolbar); }
  on(coarse, 'change', placeToolbar);
  editor.on('focus', placeToolbar);
  editor.on('blur', () => setTimeout(() => { if (!destroyed) placeToolbar(); }, 150));

  refresh();

  // 저장할 HTML을 맨 위 블록 단위로 나눈다 (제목 줄 방식에서 첫 줄과 나머지를 가르는 데 쓴다)
  const topBlocks = () => {
    const box = document.createElement('template');
    box.innerHTML = sanitizer.sanitize(editor.getHTML());
    return [...box.content.childNodes].filter((n) => n.nodeType === 1 || n.textContent.trim());
  };
  const htmlOf = (nodes) => nodes.map((n) => (n.nodeType === 1 ? n.outerHTML : n.textContent)).join('');
  const isEmptyPara = (n) => n.nodeType === 1 && n.tagName === 'P' && !n.textContent.trim() && !n.querySelector('img, iframe, [data-type]');

  return {
    editor,
    // 제목 줄 방식: 첫 줄(제목 1·제목 2·3·문단)의 글자. 첫 줄이 표·사진·목록 같은 블록이면 '' (제목이 없음)
    getTitle() {
      const first = topBlocks()[0];
      if (!first || first.nodeType !== 1 || !/^(H1|H2|H3|P)$/.test(first.tagName)) return '';
      const copy = first.cloneNode(true);
      for (const br of copy.querySelectorAll('br')) br.replaceWith(' ');
      return copy.textContent.replace(/\s+/g, ' ').trim();
    },
    // 제목 줄 방식: 첫 줄을 뺀 본문 HTML (앞뒤의 빈 문단도 뗀다)
    getBodyHTML() {
      const rest = topBlocks().slice(1);
      while (rest.length && isEmptyPara(rest[0])) rest.shift();
      while (rest.length && isEmptyPara(rest.at(-1))) rest.pop();
      return htmlOf(rest);
    },
    // 저장할 HTML (정화까지 마친 것). 올리는 중인 사진의 임시 주소는 정화에서 빠진다
    // 편집기는 표·사진 같은 블록 뒤에 글을 이어 쓸 수 있게 빈 문단을 하나 붙여 둔다 → 저장할 때는 끝의 빈 문단을 뗀다
    getHTML: () => sanitizer.sanitize(editor.getHTML()).replace(/(?:<p><\/p>)+$/, ''),
    getTextLength: () => editor.state.doc.textContent.length,
    imageCount,
    isUploading: () => uploading > 0,
    isEmpty: () => editor.isEmpty,
    focus: () => editor.commands.focus(),
    destroy() {
      destroyed = true;
      closePopover();
      for (const fn of cleanups.splice(0)) fn();
      bubble.remove();
      editor.destroy();
      root.remove();
    },
  };
}
