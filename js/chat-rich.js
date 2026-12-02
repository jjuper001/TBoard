// 채팅 서식·첨부·이모지 규칙 (DB 변경 R0004, docs/chat-rich/tdba-request.md)
// - DOM을 쓰지 않는다 → 브라우저와 테스트(jsdom)가 같은 규칙을 쓴다
// - 채팅 메시지의 서식(HTML)은 누구나 API로 아무 HTML이나 저장할 수 있으므로 "보여 줄 때" 반드시 정화한다 (createChatSanitizer)
// - 글쓰기 본문(sanitize.js)보다 훨씬 좁다: 글자 서식·목록·인용·코드·링크만. 그림·표·iframe·style·class·data-* 는 모두 버린다
//   (사진·파일은 HTML 안이 아니라 메시지의 첨부 목록으로 따로 온다)

// 서버(chat_post)와 같게 맞춘다
export const CHAT_LIMITS = {
  text: 2000, // 메시지의 보이는 글자 수
  html: 20000, // 서식 HTML 전체 길이
  legacyText: 300, // 예전 방식(R0004 전)의 메시지 길이
  files: 6, // 메시지 하나의 첨부 수
  fileBytes: 10 * 1024 * 1024, // 일반 파일 한 개 (버킷 설정과 같게)
  imageBytes: 3 * 1024 * 1024, // 줄인 사진 한 장
  fileName: 120,
};

// 첨부를 올리는 Storage 버킷 (비공개: 읽기 정책을 통과한 사람만 서명 주소로 읽는다)
export const CHAT_BUCKET = 'tboard-chat-files';
// 버킷 안 경로 모양: 회원 u/<회원 id>/<YYYYMM>/<32자리 16진수>.jpg|bin, 비회원 g/<YYYYMM>/<32자리 16진수>.jpg|bin (.jpg 사진, .bin 일반 파일)
export const CHAT_FILE_PATH_RE = /^(?:u\/[0-9a-f-]{36}|g)\/\d{6}\/[0-9a-f]{32}\.(?:jpg|bin)$/;
export function cleanChatFilePath(path) {
  return typeof path === 'string' && CHAT_FILE_PATH_RE.test(path) ? path : null;
}

// 올릴 수 있는 일반 파일 확장자 (문서·압축·소리·동영상). 서버 chat_post의 목록과 같다
// 실행 파일·HTML·SVG·스크립트는 없다. 사진(jpg·png·gif·webp)은 줄인 JPEG 사진으로만 보낸다
export const CHAT_FILE_EXTS = [
  'pdf', 'txt', 'csv', 'md', 'log', 'json', 'zip', '7z',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'hwp', 'hwpx', 'odt', 'ods', 'odp', 'rtf',
  'mp3', 'm4a', 'wav', 'mp4', 'mov', 'webm',
];
// 사진으로 다루는 형식 (image-upload.js가 줄여서 JPEG로 만든다)
export const CHAT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp', 'gif'];

export function fileExt(name) {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(String(name ?? ''));
  return m ? m[1].toLowerCase() : '';
}

// 파일 이름 다듬기: 경로·제어 문자를 빼고 120자로 줄인다 (확장자는 지킨다). 화면에 넣을 때는 따로 이스케이프한다
export function cleanFileName(name) {
  let text = String(name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  text = text.split(/[\\/]/).pop().trim();
  if (text.length > CHAT_LIMITS.fileName) {
    const ext = fileExt(text);
    const keep = CHAT_LIMITS.fileName - (ext ? ext.length + 1 : 0);
    text = ext ? `${text.slice(0, -(ext.length + 1)).slice(0, keep)}.${ext}` : text.slice(0, keep);
  }
  return text;
}

// 고른 파일을 어떻게 보낼지: { kind: 'image' } 줄여서 사진으로 / { kind: 'file', name } 그대로 일반 파일로 / { error } 보낼 수 없음
// file: { name, type, size } (브라우저 File과 같은 모양)
export function classifyChatFile(file) {
  const name = cleanFileName(file?.name);
  const ext = fileExt(name);
  const type = String(file?.type ?? '').toLowerCase();
  if (!file || !file.size) return { error: '빈 파일은 보낼 수 없어요.' };
  if (CHAT_IMAGE_TYPES.includes(type) || (!type && IMAGE_EXTS.includes(ext)) || (type.startsWith('image/') && IMAGE_EXTS.includes(ext))) {
    return { kind: 'image', name: name || '사진.jpg' };
  }
  if (/^image\/(heic|heif|avif)/.test(type) || ['heic', 'heif', 'avif'].includes(ext)) {
    return { error: 'HEIC·AVIF 사진은 아직 보낼 수 없어요. JPEG로 바꿔서 보내 주세요.' };
  }
  if (!name || !ext || !CHAT_FILE_EXTS.includes(ext)) {
    return { error: `보낼 수 없는 파일 종류예요${ext ? ` (.${ext})` : ''}. 문서·압축·소리·동영상 파일과 사진만 보낼 수 있어요.` };
  }
  if (file.size > CHAT_LIMITS.fileBytes) return { error: `파일이 너무 커요. ${formatBytes(CHAT_LIMITS.fileBytes)}까지 보낼 수 있어요.` };
  return { kind: 'file', name };
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)}KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)}MB`;
}

// 파일 종류 아이콘 (확장자로)
export function fileIcon(name) {
  const ext = fileExt(name);
  if (ext === 'pdf') return '📕';
  if (['doc', 'docx', 'hwp', 'hwpx', 'odt', 'rtf', 'txt', 'md', 'log'].includes(ext)) return '📄';
  if (['xls', 'xlsx', 'ods', 'csv', 'json'].includes(ext)) return '📊';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return '📙';
  if (['zip', '7z'].includes(ext)) return '🗜️';
  if (['mp3', 'm4a', 'wav'].includes(ext)) return '🎵';
  if (['mp4', 'mov', 'webm'].includes(ext)) return '🎬';
  return '📎';
}

// ── 이모지 ──────────────────────────────────────────────
// 반응으로 바로 누르는 이모지 (메시지 위에 뜨는 작은 줄)
export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
// 고르는 창의 이모지 (입력창에 넣기·반응 더 보기가 같이 쓴다)
export const EMOJI_GROUPS = [
  { label: '표정', emojis: '😀 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😍 🥰 😘 😋 😎 🤩 🥳 🤔 🤨 😐 😴 😮 😢 😭 😤 😡 🥺 😱 🤯 🤗'.split(' ') },
  { label: '손짓·마음', emojis: '👍 👎 👏 🙌 🙏 💪 👀 👋 🤝 ✌️ 👌 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 ✨ ⭐ 🔥 💯 ✅ ❌ ⚠️ ❗ ❓ 💡 🎉'.split(' ') },
  { label: '물건·생활', emojis: '📌 📎 📝 📅 📷 🎁 🎂 ☕ 🍚 🍜 🍺 🏠 🚗 ✈️ ⚽ 🎮 🎵 🌞 🌙 ☔ ❄️ 🌸 🍀 🐶 🐱'.split(' ') },
];
// 반응으로 보낼 수 있는 글자인지: ASCII가 없는 1~16자 (서버 chat_react와 같은 규칙. 태그·영문 글자를 넣을 수 없다)
export function isReactionEmoji(text) {
  return typeof text === 'string' && text.length >= 1 && [...text].length <= 16 && text.length <= 32 && !/[\u0000-\u007f]/.test(text);
}

// ── 방 상태 (3단계) ─────────────────────────────────────
export const ROOM_STATES = ['open', 'closed', 'ended'];
export const ROOM_STATE_INFO = {
  open: { label: '입장', badge: '입장', desc: '누구나 들어와서 대화할 수 있어요.' },
  closed: { label: '마감', badge: '🔒 마감', desc: '새로운 사람은 들어올 수 없어요. 참가자는 계속 대화해요.' },
  ended: { label: '종료', badge: '종료', desc: '대화가 끝났어요. 참가자는 읽기만 할 수 있어요. 다시 열 수 있어요.' },
};
// 방 정보에서 상태를 읽는다. 상태 칸이 없는 DB(R0004 전)는 열림 → open, 마감 → ended(읽기만 = 예전 마감과 같은 동작)
export function roomState(room) {
  if (ROOM_STATES.includes(room?.state)) return room.state;
  return room?.is_open === false ? 'ended' : 'open';
}

// ── 링크·글자 ───────────────────────────────────────────
const INTERNAL_LINK_RE = /^#\/(?:post\/\d{1,12}|board\/[a-z0-9-]{2,20}|room\/\d{1,12})$/;
const EXTERNAL_LINK_RE = /^(?:https?:\/\/|mailto:)[^\s]+$/i;

// 링크 주소 다듬기: http(s)·mailto만. 앞에 아무것도 없으면 https://를 붙인다 (editor.js의 normalizeLink와 같은 규칙)
export function normalizeChatLink(input) {
  const text = String(input ?? '').trim();
  if (!text) return '';
  if (INTERNAL_LINK_RE.test(text)) return text;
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

// 서식 HTML에서 보이는 글자만 뽑는다 (글자 수 세기·빈 메시지 검사·예전 화면용 일반 글자. 화면에 넣는 용도가 아니다)
export function chatHtmlToText(html) {
  return String(html ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*(?=<\/(?:li|blockquote)\s*>)/gi, '') // 목록 항목·인용 안의 문단 끝은 한 번만 줄을 바꾼다
    .replace(/<\/(p|li|blockquote|pre)\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// 편집기가 만든 HTML에 서식이 있는지 (문단·줄바꿈뿐이면 일반 글자로 보낸다 → 예전 화면에서도 똑같이 보인다)
export function hasChatFormatting(html) {
  return /<(?!\/?(?:p|br)\b)[a-z]/i.test(String(html ?? ''));
}

// 보낼 메시지 검사 → { text, html }  (html은 서식이 없으면 null)
// files: 붙일 첨부 수
export function validateChatMessage({ text, html, files = 0 }, { rich = true } = {}) {
  const plain = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  const max = rich ? CHAT_LIMITS.text : CHAT_LIMITS.legacyText;
  if (!plain && !files) throw new Error('메시지를 입력해 주세요.');
  if (plain.length > max) throw new Error(`메시지는 ${max}자 이하로 입력해 주세요.`);
  if (files > CHAT_LIMITS.files) throw new Error(`첨부는 메시지 하나에 ${CHAT_LIMITS.files}개까지 넣을 수 있어요.`);
  let body = rich && plain && html && hasChatFormatting(html) ? String(html).trim() : null;
  if (body && body.length > CHAT_LIMITS.html) throw new Error('메시지가 너무 길어요. 서식을 조금 줄여 주세요.');
  if (!body) body = null;
  return { text: plain, html: body };
}

// ── 정화 ────────────────────────────────────────────────
export const CHAT_ALLOWED_TAGS = ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'code', 'pre', 'a', 'ul', 'ol', 'li', 'blockquote'];
export const CHAT_ALLOWED_ATTR = ['href'];

// DOMPurify: 브라우저에서는 vendor/purify-*.js의 기본 내보내기, 테스트에서는 같은 파일에 jsdom window를 넣어 만든 것
export function createChatSanitizer(DOMPurify) {
  // 글쓰기 본문용 정화기와 설정·훅이 섞이지 않게 따로 만든 인스턴스를 쓴다
  const purify = typeof DOMPurify === 'function' && DOMPurify.sanitize && globalThis.window ? DOMPurify(globalThis.window) : DOMPurify;

  purify.addHook('afterSanitizeAttributes', (node) => {
    if (!node.tagName) return;
    const tag = node.tagName.toLowerCase();
    if (tag === 'a') {
      const href = node.getAttribute('href') ?? '';
      if (INTERNAL_LINK_RE.test(href)) {
        node.removeAttribute('target');
        node.removeAttribute('rel');
      } else if (EXTERNAL_LINK_RE.test(href)) {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer nofollow ugc');
      } else {
        node.removeAttribute('href'); // javascript:, data:, 상대 주소 등은 링크가 아닌 글자로만 남긴다
        node.removeAttribute('target');
        node.removeAttribute('rel');
      }
    } else {
      node.removeAttribute('href');
    }
  });

  const config = {
    ALLOWED_TAGS: CHAT_ALLOWED_TAGS,
    ALLOWED_ATTR: CHAT_ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
    FORBID_ATTR: ['style', 'class', 'id', 'name', 'src', 'srcset', 'srcdoc'],
    KEEP_CONTENT: true,
  };

  return {
    sanitize(html) {
      return purify.sanitize(String(html ?? ''), config);
    },
    sanitizeToFragment(html) {
      return purify.sanitize(String(html ?? ''), { ...config, RETURN_DOM_FRAGMENT: true });
    },
  };
}
