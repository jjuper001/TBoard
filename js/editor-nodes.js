// 글쓰기 편집기의 블록·서식 정의 (Tiptap 확장)
// - 저장되는 HTML 모양은 여기의 renderHTML이 정하고, js/sanitize.js가 같은 모양만 통과시킨다
//   (모양을 바꾸면 sanitize.js의 허용 목록과 css/editor.css도 같이 바꾼다)
// - 색·콜아웃 종류는 style이 아니라 정해진 data-* 값으로만 표현한다
import {
  Node, Mark, Extension, mergeAttributes, nodePasteRule, Plugin, PluginKey, TextSelection,
} from '../vendor/tiptap-3.35.1.js';
import { COLORS, CALLOUT_KINDS, parseYoutube, youtubeEmbedUrl } from './sanitize.js';
import { formatDateLabel, decorateDate, renderMath } from './rich-view.js';

// ── 글자색 / 배경색 ─────────────────────────────────────
const colorMark = (name, tag, attr) => Mark.create({
  name,
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (el) => el.getAttribute(attr),
        renderHTML: (attrs) => (attrs.color ? { [attr]: attrs.color } : {}),
      },
    };
  },
  parseHTML() {
    return [{ tag: `${tag}[${attr}]`, getAttrs: (el) => (COLORS.includes(el.getAttribute(attr)) ? {} : false) }];
  },
  renderHTML({ HTMLAttributes }) {
    return [tag, HTMLAttributes, 0];
  },
});
export const TextColor = colorMark('textColor', 'span', 'data-color');
export const BgColor = colorMark('bgColor', 'mark', 'data-bg');

// ── 콜아웃 (강조 상자) ──────────────────────────────────
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      kind: {
        default: 'info',
        parseHTML: (el) => (CALLOUT_KINDS.includes(el.getAttribute('data-callout')) ? el.getAttribute('data-callout') : 'info'),
        renderHTML: (attrs) => ({ 'data-callout': attrs.kind }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-type': 'callout' }, HTMLAttributes), 0];
  },
});

// ── 토글 (접었다 펴는 블록) ─────────────────────────────
// 저장 모양: <details><summary>제목</summary><div data-type="toggle-body">내용</div></details>
// 편집 중에는 항상 펼쳐 보여 준다 (details 대신 div로 그린다). 글 보기에서는 접힌 채로 시작한다 (open이 있으면 펼친 채)
export const Toggle = Node.create({
  name: 'toggle',
  group: 'block',
  content: 'toggleSummary toggleBody',
  defining: true,
  isolating: true,
  addAttributes() {
    return {
      // 저장할 때 펼침 상태를 지닌다 (<details open>, 게임 결과 날짜 토글처럼 펼쳐 둔 글을 고쳐도 남게)
      open: {
        default: false,
        parseHTML: (el) => el.hasAttribute('open'),
        renderHTML: (attrs) => (attrs.open ? { open: '' } : {}),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'details' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['details', HTMLAttributes, 0];
  },
  addNodeView() {
    return () => {
      const dom = document.createElement('div');
      dom.className = 'jb-toggle-edit';
      return { dom, contentDOM: dom };
    };
  },
  addKeyboardShortcuts() {
    return {
      // 제목 줄에서 Enter를 누르면 내용 첫 줄로 간다
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || $from.parent.type.name !== 'toggleSummary') return false;
        const bodyStart = $from.after() + 2; // 제목 끝 → 내용 블록 안 → 첫 문단 안
        return editor.commands.setTextSelection(bodyStart);
      },
      // 빈 제목 줄 맨 앞에서 Backspace: 토글을 풀어 내용만 남긴다
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || $from.parent.type.name !== 'toggleSummary' || $from.parentOffset !== 0) return false;
        if ($from.parent.content.size) return true; // 글자가 있으면 아무 일도 하지 않는다 (앞 블록과 합쳐지지 않게)
        const togglePos = $from.before($from.depth - 1);
        const toggle = editor.state.doc.nodeAt(togglePos);
        const body = toggle.child(1);
        return editor.chain().insertContentAt({ from: togglePos, to: togglePos + toggle.nodeSize }, body.content.toJSON()).run();
      },
    };
  },
});
export const ToggleSummary = Node.create({
  name: 'toggleSummary',
  content: 'inline*',
  defining: true,
  parseHTML() {
    return [{ tag: 'summary' }];
  },
  renderHTML() {
    return ['summary', 0];
  },
});
export const ToggleBody = Node.create({
  name: 'toggleBody',
  content: 'block+',
  defining: true,
  parseHTML() {
    return [{ tag: 'div[data-type="toggle-body"]' }];
  },
  renderHTML() {
    return ['div', { 'data-type': 'toggle-body' }, 0];
  },
});

// ── 수식 (LaTeX) ────────────────────────────────────────
// 저장 모양: <span data-type="math" data-latex="E=mc^2">E=mc^2</span>, 블록은 <div data-type="math-block" …>
// 본문에는 LaTeX 글자만 저장하고, 그림(MathML)은 보여 줄 때마다 Temml로 그린다
const mathNode = ({ name, tag, type, inline, onEdit }) => Node.create({
  name,
  group: inline ? 'inline' : 'block',
  inline,
  atom: true,
  selectable: true,
  draggable: !inline,
  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-latex') ?? el.textContent ?? '',
        renderHTML: (attrs) => ({ 'data-latex': attrs.latex }),
      },
    };
  },
  parseHTML() {
    return [{ tag: `${tag}[data-type="${type}"]` }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [tag, mergeAttributes({ 'data-type': type }, HTMLAttributes), node.attrs.latex];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement(tag);
      dom.className = inline ? 'jb-math-node' : 'jb-math-node jb-math-block';
      dom.setAttribute('data-type', type);
      dom.title = '눌러서 수식 고치기';
      const draw = (latex) => { dom.textContent = ''; renderMath(dom, latex, !inline); };
      draw(node.attrs.latex);
      dom.addEventListener('click', () => { if (editor.isEditable) onEdit?.({ editor, node, pos: getPos() }); });
      return {
        dom,
        update(next) {
          if (next.type.name !== name) return false;
          if (next.attrs.latex !== node.attrs.latex) draw(next.attrs.latex);
          node = next;
          return true;
        },
      };
    };
  },
});

// ── 날짜 ────────────────────────────────────────────────
// 저장 모양: <time data-type="date" datetime="2026-12-01">2026년 12월 1일</time>
const dateNode = ({ onEdit }) => Node.create({
  name: 'dateMention',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      date: {
        default: '',
        parseHTML: (el) => el.getAttribute('datetime') ?? '',
        renderHTML: (attrs) => ({ datetime: attrs.date }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'time[data-type="date"]', getAttrs: (el) => (/^\d{4}-\d{2}-\d{2}$/.test(el.getAttribute('datetime') ?? '') ? {} : false) }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return ['time', mergeAttributes({ 'data-type': 'date' }, HTMLAttributes), formatDateLabel(node.attrs.date)];
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement('time');
      dom.setAttribute('data-type', 'date');
      dom.title = '눌러서 날짜 바꾸기';
      dom.textContent = formatDateLabel(node.attrs.date);
      decorateDate(dom, node.attrs.date);
      dom.addEventListener('click', () => { if (editor.isEditable) onEdit?.({ editor, node, pos: getPos() }); });
      return {
        dom,
        update(next) {
          if (next.type.name !== 'dateMention') return false;
          node = next;
          dom.textContent = formatDateLabel(next.attrs.date);
          decorateDate(dom, next.attrs.date);
          return true;
        },
      };
    };
  },
});

// ── 글 링크 (다른 글을 본문에 걸기) ─────────────────────
// 저장 모양: <a data-type="post-link" href="#/post/12">글 제목</a>
export const PostLink = Node.create({
  name: 'postLink',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return { id: { default: null }, title: { default: '' } };
  },
  parseHTML() {
    return [{
      tag: 'a[data-type="post-link"]',
      priority: 1000, // 일반 링크보다 먼저
      getAttrs: (el) => {
        const m = /^#\/post\/(\d{1,12})$/.exec(el.getAttribute('href') ?? '');
        return m ? { id: Number(m[1]), title: el.textContent ?? '' } : false;
      },
    }];
  },
  renderHTML({ node }) {
    return ['a', { 'data-type': 'post-link', href: `#/post/${node.attrs.id}` }, node.attrs.title || `글 ${node.attrs.id}`];
  },
  addNodeView() {
    // 편집 중에는 눌러도 이동하지 않게 링크가 아닌 글자 조각으로 그린다
    return ({ node }) => {
      const dom = document.createElement('span');
      dom.className = 'jb-post-link';
      dom.setAttribute('data-type', 'post-link');
      dom.textContent = node.attrs.title || `글 ${node.attrs.id}`;
      return { dom };
    };
  },
});

// ── 유튜브 ──────────────────────────────────────────────
// 저장 모양: <div data-type="youtube"><iframe src="https://www.youtube-nocookie.com/embed/영상번호"></iframe></div>
export const Youtube = Node.create({
  name: 'youtube',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { videoId: { default: null }, start: { default: 0 } };
  },
  parseHTML() {
    const fromIframe = (iframe) => {
      const found = parseYoutube(iframe?.getAttribute('src') ?? '');
      return found ? { videoId: found.id, start: found.start } : false;
    };
    return [
      { tag: 'div[data-type="youtube"]', getAttrs: (el) => fromIframe(el.querySelector('iframe')) },
      { tag: 'iframe[src]', getAttrs: (el) => fromIframe(el) },
    ];
  },
  renderHTML({ node }) {
    return ['div', { 'data-type': 'youtube' }, ['iframe', { src: youtubeEmbedUrl(node.attrs.videoId, node.attrs.start) }]];
  },
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('div');
      dom.setAttribute('data-type', 'youtube');
      const iframe = document.createElement('iframe');
      iframe.src = youtubeEmbedUrl(node.attrs.videoId, node.attrs.start);
      iframe.loading = 'lazy';
      iframe.title = '유튜브 동영상';
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
      dom.appendChild(iframe);
      return { dom };
    };
  },
  addPasteRules() {
    // 유튜브 주소를 붙여 넣으면 동영상으로 바꾼다
    return [nodePasteRule({
      find: /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?[^\s]*v=|shorts\/|embed\/|live\/)|youtu\.be\/)[A-Za-z0-9_-]{11}[^\s]*/g,
      type: this.type,
      getAttributes: (match) => {
        const found = parseYoutube(match[0]);
        return found ? { videoId: found.id, start: found.start } : false;
      },
    })];
  },
});

// ── 사진 ────────────────────────────────────────────────
// 저장 모양: <img src="…/tboard-images/…jpg" alt="" width="1600" height="1200">
// uploadId가 있으면 아직 올리는 중인 사진이다 (src는 미리보기용 임시 주소. 저장되지 않는다)
const imageNode = ({ isOwnImage, onEdit }) => Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    const num = (name) => ({
      default: null,
      parseHTML: (el) => { const n = Number(el.getAttribute(name)); return Number.isInteger(n) && n > 0 ? n : null; },
      renderHTML: (attrs) => (attrs[name] ? { [name]: attrs[name] } : {}),
    });
    return {
      src: { default: null },
      alt: { default: '' },
      width: num('width'),
      height: num('height'),
      uploadId: { default: null, parseHTML: () => null, renderHTML: () => ({}) },
    };
  },
  parseHTML() {
    // 이 사이트에 올린 사진만 받는다 (다른 곳에서 복사해 온 바깥 주소 그림은 버린다)
    return [{ tag: 'img[src]', getAttrs: (el) => (isOwnImage(el.getAttribute('src')) ? {} : false) }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['img', HTMLAttributes];
  },
  addNodeView() {
    return ({ node, getPos }) => {
      let shown = node;
      const dom = document.createElement('div');
      dom.className = 'jb-image-node';
      const img = document.createElement('img');
      const badge = document.createElement('span');
      badge.className = 'jb-image-uploading';
      badge.textContent = '올리는 중…';
      dom.append(img, badge);
      // 오른쪽 아래 ⚙️: 사진 수정 (js/image-draw.js)
      let gear = null;
      if (onEdit) {
        gear = document.createElement('button');
        gear.type = 'button';
        gear.className = 'jb-image-tool';
        gear.textContent = '⚙️';
        gear.title = '사진 수정';
        gear.setAttribute('aria-label', '사진 수정 (그리기·자르기·돌리기)');
        gear.contentEditable = 'false';
        gear.addEventListener('click', (e) => { e.preventDefault(); onEdit({ node: shown, pos: getPos() }); });
        dom.append(gear);
      }
      const apply = (n) => {
        shown = n;
        img.src = n.attrs.src ?? '';
        img.alt = n.attrs.alt ?? '';
        if (n.attrs.width && n.attrs.height) { img.width = n.attrs.width; img.height = n.attrs.height; }
        dom.classList.toggle('uploading', Boolean(n.attrs.uploadId));
      };
      apply(node);
      return {
        dom,
        stopEvent: (e) => Boolean(gear) && e.target === gear,
        ignoreMutation: () => true,
        update(next) {
          if (next.type.name !== 'image') return false;
          apply(next);
          return true;
        },
      };
    };
  },
});

// ── 블록 위/아래로 옮기기, 복제 ─────────────────────────
// 블록 = 문서 맨 바깥의 한 덩어리 (문단, 제목, 목록 전체, 표, 사진 …)
export function topBlockAt(state, pos = state.selection.from) {
  const $pos = state.doc.resolve(Math.min(pos, state.doc.content.size));
  if ($pos.depth === 0) {
    const node = $pos.nodeAfter ?? $pos.nodeBefore;
    if (!node) return null;
    const start = $pos.nodeAfter ? $pos.pos : $pos.pos - node.nodeSize;
    return { node, pos: start, index: $pos.nodeAfter ? $pos.index(0) : $pos.index(0) - 1 };
  }
  return { node: $pos.node(1), pos: $pos.before(1), index: $pos.index(0) };
}

export const BlockMove = Extension.create({
  name: 'blockMove',
  addCommands() {
    return {
      moveBlock: (dir, at) => ({ state, dispatch }) => {
        const block = topBlockAt(state, at);
        if (!block) return false;
        const { doc } = state;
        const target = block.index + dir;
        if (target < 0 || target >= doc.childCount) return false;
        if (dispatch) {
          const tr = state.tr;
          const offsetInBlock = state.selection.from - block.pos;
          tr.delete(block.pos, block.pos + block.node.nodeSize);
          const insertAt = dir < 0 ? block.pos - doc.child(target).nodeSize : block.pos + doc.child(target).nodeSize;
          tr.insert(insertAt, block.node);
          const inside = Math.max(1, Math.min(offsetInBlock, block.node.nodeSize - 1));
          try { tr.setSelection(TextSelection.near(tr.doc.resolve(insertAt + inside))); } catch { /* 선택은 그대로 */ }
          dispatch(tr.scrollIntoView());
        }
        return true;
      },
      duplicateBlock: (at) => ({ state, dispatch }) => {
        const block = topBlockAt(state, at);
        if (!block) return false;
        if (dispatch) dispatch(state.tr.insert(block.pos + block.node.nodeSize, block.node.copy(block.node.content)));
        return true;
      },
      deleteBlock: (at) => ({ state, dispatch }) => {
        const block = topBlockAt(state, at);
        if (!block) return false;
        if (dispatch) dispatch(state.tr.delete(block.pos, block.pos + block.node.nodeSize));
        return true;
      },
    };
  },
  addKeyboardShortcuts() {
    return {
      'Mod-Shift-ArrowUp': () => this.editor.commands.moveBlock(-1),
      'Mod-Shift-ArrowDown': () => this.editor.commands.moveBlock(1),
    };
  },
});

// ── 사진 파일 붙여넣기·끌어 놓기 ────────────────────────
const fileDrop = ({ onFiles }) => Extension.create({
  name: 'imageFileDrop',
  addProseMirrorPlugins() {
    const images = (list) => Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));
    return [new Plugin({
      key: new PluginKey('imageFileDrop'),
      props: {
        handlePaste: (view, event) => {
          const files = images(event.clipboardData?.files);
          if (!files.length) return false;
          event.preventDefault();
          onFiles(files);
          return true;
        },
        handleDrop: (view, event, slice, moved) => {
          if (moved) return false;
          const files = images(event.dataTransfer?.files);
          if (!files.length) return false;
          event.preventDefault();
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          onFiles(files, at);
          return true;
        },
      },
    })];
  },
});

// 편집기에 넣을 직접 만든 확장 모음
// ctx: { isOwnImage(url), onEditMath({editor,node,pos}), onEditDate(...), onFiles(files, pos) }
export function customExtensions(ctx) {
  return [
    TextColor, BgColor, Callout, Toggle, ToggleSummary, ToggleBody,
    mathNode({ name: 'mathInline', tag: 'span', type: 'math', inline: true, onEdit: ctx.onEditMath }),
    mathNode({ name: 'mathBlock', tag: 'div', type: 'math-block', inline: false, onEdit: ctx.onEditMath }),
    dateNode({ onEdit: ctx.onEditDate }),
    PostLink, Youtube,
    imageNode({ isOwnImage: ctx.isOwnImage, onEdit: ctx.onEditImage }),
    BlockMove,
    fileDrop({ onFiles: ctx.onFiles }),
  ];
}
