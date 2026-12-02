// 채팅 입력창의 서식 편집기 (Tiptap). 채팅방에서 글을 쓸 수 있을 때만 import()로 불러온다
// - 글쓰기 편집기(editor.js)와 같은 vendor 묶음(tiptap-*.js)을 쓴다 → 새로 받는 파일이 없다
// - 만드는 HTML: p, br, strong, em, u, s, code, pre>code, a, ul, ol, li, blockquote (chat-rich.js의 허용 목록과 같다)
// - Enter 보내기, Shift+Enter 줄바꿈, Ctrl/⌘+Enter 언제나 보내기. 목록·코드 블록 안의 Enter는 다음 줄(항목)
// - 한글처럼 조합해서 치는 글자를 고르는 Enter는 보내기로 치지 않는다
// - 마크다운처럼 쳐도 된다: **굵게**, *기울임*, ~~취소선~~, `코드`, "- " 목록, "1. " 번호, "> " 인용, ``` 코드 블록
import { Editor, StarterKit, Placeholder } from '../vendor/tiptap-3.35.1.js';
import { chatHtmlToText, normalizeChatLink } from './chat-rich.js';

// 서식 도구 막대의 단추들: [명령 이름, 보이는 글자, 설명]
export const FORMAT_TOOLS = [
  ['bold', 'B', '굵게 (Ctrl+B)'],
  ['italic', 'I', '기울임 (Ctrl+I)'],
  ['underline', 'U', '밑줄 (Ctrl+U)'],
  ['strike', 'S', '취소선'],
  ['code', '<>', '코드'],
  ['link', '🔗', '링크'],
  null,
  ['bulletList', '•', '글머리 목록'],
  ['orderedList', '1.', '번호 목록'],
  ['blockquote', '❝', '인용'],
  ['codeBlock', '{ }', '코드 블록'],
];

// 조합 중인 글자를 고르는 Enter인지 (한글·일본어·중국어 입력기)
export function isComposingEnter(event, view) {
  return Boolean(event.isComposing || event.keyCode === 229 || view?.composing);
}

// mount       : 편집기를 넣을 요소
// placeholder : 비어 있을 때 보이는 글
// onSubmit    : 보내기 (Enter)
// onFiles     : 붙여넣거나 끌어 놓은 파일들
// onChange    : 내용·선택이 바뀔 때 (도구 막대 상태·글자 수 갱신용)
// askLink     : async (지금 주소) => 새 주소 또는 null(취소), ''(링크 지우기)
// 돌려주는 값: { getText, getHTML, isEmpty, clear, focus, insertText, run(명령), isActive(명령), destroy }
export function createRichEngine({ mount, placeholder = '메시지를 입력하세요', onSubmit, onFiles, onChange, askLink }) {
  const filesOf = (data) => Array.from(data?.files ?? []).filter((f) => f && f.size >= 0);
  const editor = new Editor({
    element: mount,
    extensions: [
      StarterKit.configure({
        heading: false,
        horizontalRule: false,
        dropcursor: false,
        gapcursor: false,
        trailingNode: false,
        link: {
          openOnClick: false,
          autolink: true,
          defaultProtocol: 'https',
          protocols: ['http', 'https', 'mailto'],
          HTMLAttributes: { rel: null, target: null, class: null },
          isAllowedUri: (url) => /^(https?:\/\/|mailto:)/i.test(String(url ?? '').trim()),
        },
      }),
      Placeholder.configure({ placeholder }),
    ],
    editorProps: {
      attributes: { class: 'chat-input chat-rich', role: 'textbox', 'aria-multiline': 'true', 'aria-label': '메시지' },
      handleKeyDown(view, event) {
        if (event.key !== 'Enter' || isComposingEnter(event, view)) return false;
        if (event.ctrlKey || event.metaKey) { event.preventDefault(); onSubmit?.(); return true; }
        if (event.shiftKey || event.altKey) return false; // 줄바꿈
        // 목록·코드 블록 안에서는 Enter가 다음 항목·다음 줄이다 (보내려면 Ctrl+Enter 또는 보내기 단추)
        if (editor.isActive('codeBlock') || editor.isActive('listItem')) return false;
        event.preventDefault();
        onSubmit?.();
        return true;
      },
      handlePaste(view, event) {
        const files = filesOf(event.clipboardData);
        if (!files.length) return false;
        event.preventDefault();
        onFiles?.(files);
        return true;
      },
      handleDrop(view, event) {
        const files = filesOf(event.dataTransfer);
        if (!files.length) return false;
        event.preventDefault();
        onFiles?.(files);
        return true;
      },
    },
    onUpdate: () => onChange?.(),
    onSelectionUpdate: () => onChange?.(),
  });

  const commands = {
    bold: (c) => c.toggleBold(),
    italic: (c) => c.toggleItalic(),
    underline: (c) => c.toggleUnderline(),
    strike: (c) => c.toggleStrike(),
    code: (c) => c.toggleCode(),
    bulletList: (c) => c.toggleBulletList(),
    orderedList: (c) => c.toggleOrderedList(),
    blockquote: (c) => c.toggleBlockquote(),
    codeBlock: (c) => c.toggleCodeBlock(),
  };

  async function editLink() {
    const current = editor.getAttributes('link').href ?? '';
    const answer = await askLink?.(current);
    if (answer === null || answer === undefined) return editor.commands.focus();
    if (answer === '') return editor.chain().focus().extendMarkRange('link').unsetLink().run();
    const href = normalizeChatLink(answer);
    if (!href || href.startsWith('#')) return editor.commands.focus();
    if (editor.state.selection.empty && !editor.isActive('link')) {
      // 고른 글자가 없으면 주소를 글자로 넣고 링크를 건다
      return editor.chain().focus().insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).insertContent(' ').run();
    }
    return editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
  }

  return {
    rich: true,
    getHTML: () => editor.getHTML(),
    // 보이는 글자 (줄바꿈 포함). 목록·인용도 줄마다 나눈다
    getText: () => chatHtmlToText(editor.getHTML()),
    isEmpty: () => editor.isEmpty || !chatHtmlToText(editor.getHTML()),
    clear: () => editor.commands.clearContent(true),
    focus: () => editor.commands.focus(),
    insertText: (text) => editor.chain().focus().insertContent(text).run(),
    run: (name) => (name === 'link' ? editLink() : commands[name]?.(editor.chain().focus()).run()),
    isActive: (name) => editor.isActive(name),
    destroy: () => editor.destroy(),
    editor,
  };
}
