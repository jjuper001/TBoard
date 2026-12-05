// 채팅 서식·첨부·이모지 규칙 (DB 변경 R0004, docs/04.chat-rich/tdba-request.md)
// - DOM을 쓰지 않는다 → 브라우저와 테스트(jsdom)가 같은 규칙을 쓴다
// - 채팅 메시지의 서식(HTML)은 누구나 API로 아무 HTML이나 저장할 수 있으므로 "보여 줄 때" 반드시 정화한다 (createChatSanitizer)
// - 글쓰기 본문(sanitize.js)보다 훨씬 좁다: 글자 서식·목록·인용·코드·링크만. 그림·표·iframe·style·class·data-* 는 모두 버린다
//   (사진·파일은 HTML 안이 아니라 메시지의 첨부 목록으로 따로 온다)
import { parseYoutube } from './sanitize.js';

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
// 파일 고르는 창에 보여 줄 종류 (📎 파일: 허용 확장자, 🖼️ 사진: 사진만 — 휴대폰은 사진첩이 열린다)
// 고르는 창의 걸러 보기일 뿐이고 실제 검사는 classifyChatFile과 서버 chat_post가 한다
export const CHAT_FILE_ACCEPT = () => CHAT_FILE_EXTS.map((ext) => `.${ext}`).join(',');
export const CHAT_IMAGE_ACCEPT = 'image/*';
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

// 첨부 파일을 화면에서 바로 볼 수 있는 방법 (확장자로): 'text' 글자로 / 'audio' 소리 재생 / 'video' 동영상 재생 / 'pdf' 새 창의 PDF 보기 / null 내려받기만
// 문서(doc·xlsx·hwp 등)와 압축 파일은 브라우저가 열 수 없어 내려받기만 한다
export function fileViewKind(name) {
  const ext = fileExt(name);
  if (['txt', 'md', 'csv', 'log', 'json'].includes(ext)) return 'text';
  if (['mp3', 'm4a', 'wav'].includes(ext)) return 'audio';
  if (['mp4', 'mov', 'webm'].includes(ext)) return 'video';
  if (ext === 'pdf') return 'pdf';
  return null;
}
// 볼 때 붙이는 형식 (서버에는 언제나 application/octet-stream으로 있다. 보기 직전 화면 안에서만 형식을 붙인다)
// 소리·동영상·PDF만 형식을 붙인다. 글자 파일은 형식 없이 글자로만 읽어 textContent로 넣는다 (HTML로 열지 않는다)
export const VIEW_TYPES = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  pdf: 'application/pdf',
};
export const TEXT_VIEW_MAX = 200 * 1024; // 글자 파일은 앞 200KB까지만 보여 준다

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
const INTERNAL_LINK_RE = /^#\/(?:post\/\d{1,12}|board\/[a-z0-9-]{2,20}|room\/\d{1,12}|reply\/\d{1,12})$/;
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

// ── 답글 (팀즈처럼: 원글 일부를 보여 주고 누르면 원글로) ──────────
// DB를 바꾸지 않고 답글 대상 메시지 번호만 서식 HTML 맨 앞의 표시 문단에 담는다:  <p><a href="#/reply/123">↩ 답글</a></p>
// - 원글의 글자는 담지 않는다. 화면이 같은 방의 실제 원글을 찾아 보여 준다 → 원글 내용을 꾸며 넣을 수 없고, 원글을 지우면 "삭제된 메시지"로 보인다
// - 다른 방의 번호나 없는 번호를 넣어도 같은 방에서 찾지 못하면 "원글을 찾을 수 없어요"로만 보인다
// - 예전 화면(이 표시를 모르는 화면)은 링크 주소를 지우고 "↩ 답글" 글자만 보여 준다
// - 서버 chat_post는 보이는 글자가 없으면 HTML을 버린다 → 답글에는 글을 꼭 쓰게 한다
export const REPLY_MARK_TEXT = '↩ 답글';
const REPLY_MARK_RE = /^\s*<p><a href="#\/reply\/(\d{1,12})"[^>]*>[^<]*<\/a><\/p>/;
export function replyMarkerHtml(id) {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error('답글을 달 메시지가 올바르지 않아요.');
  return `<p><a href="#/reply/${n}">${REPLY_MARK_TEXT}</a></p>`;
}
// 서식 HTML에서 답글 표시를 떼어 낸다 → { replyTo: 번호 또는 null, html: 나머지 HTML(없으면 null) }
// 나머지가 글자 문단뿐이어도 HTML로 둔다: 서버는 300자가 넘는 일반 글을 글자 칸에 줄여 넣고 전체는 HTML로 담기 때문이다
export function splitReply(html) {
  const text = typeof html === 'string' ? html : '';
  const m = REPLY_MARK_RE.exec(text);
  if (!m) return { replyTo: null, html: html ?? null };
  const rest = text.slice(m[0].length).trim();
  return { replyTo: Number(m[1]), html: rest || null };
}
// 일반 글자를 문단 HTML로 (이스케이프). 서식 없는 답글을 표시 문단과 같이 보낼 때 쓴다
export function textToChatHtml(text) {
  const escText = (v) => v.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  return String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map((line) => `<p>${escText(line)}</p>`).join('');
}
// 답글로 보낼 메시지 검사 → { text, html } (html = 표시 문단 + 서식 HTML 또는 글자 문단)
export function validateReplyMessage({ text, html, files = 0, replyTo }, options = {}) {
  const plain = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!plain) throw new Error('답글에는 글을 한 줄 이상 써 주세요. (사진·파일만으로는 답글을 달 수 없어요)');
  const input = validateChatMessage({ text: plain, html, files }, options);
  const body = `${replyMarkerHtml(replyTo)}${input.html ?? textToChatHtml(input.text)}`;
  if (body.length > CHAT_LIMITS.html) throw new Error('메시지가 너무 길어요. 조금 줄여 주세요.');
  return { text: input.text, html: body };
}
// 원글 일부 (답글 머리에 보여 줄 짧은 글). 첨부만 있는 메시지는 "사진"·"파일" 안내
export function replySnippet(message, max = 60) {
  if (!message) return '';
  const files = Array.isArray(message.files) ? message.files : [];
  let text = String(message.content ?? '').replace(/\s+/g, ' ').trim();
  if (files.length && /^\((사진 \d+장|첨부파일 \d+개)\)$/.test(text)) text = '';
  if (!text) {
    const images = files.filter((f) => f.kind === 'image').length;
    text = images === files.length && images ? `📷 사진 ${images}장` : files.length ? `📎 ${files[0].name ?? '파일'}${files.length > 1 ? ` 외 ${files.length - 1}개` : ''}` : '';
  }
  return [...text].length > max ? `${[...text].slice(0, max).join('')}…` : text;
}

// ── 링크 미리보기 (카카오톡처럼 링크 카드) ────────────────
// 서버가 없는 사이트라 다른 사이트의 대표 사진·제목(og:image·og:title)은 가져오지 않는다:
// - 브라우저에서 다른 사이트의 HTML을 바로 읽는 것은 CORS 때문에 대부분 막힌다
// - 대신 읽어 주는 바깥 서비스(프록시·미리보기 API)를 쓰면 대화에 나온 주소가 그 서비스에 넘어간다 → 개인정보·보안상 쓰지 않는다
// - 링크한 사이트의 그림(파비콘 등)을 바로 불러오는 것도 하지 않는다: 메시지를 보기만 해도 보는 사람의 접속 주소가 그 사이트에 남는다(추적 그림)
// 그래서 주소만으로 만들 수 있는 카드(사이트 주소·경로·첫 글자 그림)를 보여 주고, 누르면 새 창으로 이동한다.
// 대표 사진까지 보이려면 Supabase Edge Function 같은 서버 함수(주소를 받아 og 정보를 읽어 주는 것)가 필요하다 → 작업 로그 17장
// 유튜브 주소는 게시판과 같은 방법(youtube-nocookie embed, 보안 sandbox)으로 바로 재생한다
export const LINK_CARD_MAX = 3; // 메시지 하나에 보여 줄 링크 카드 수
const URL_IN_TEXT_RE = /\bhttps?:\/\/[^\s<>"'`　]+/gi;
// 주소 끝에 붙은 문장 부호는 뺀다 ("https://a.com." → "https://a.com")
function trimUrlTail(url) {
  let out = url;
  for (;;) {
    const last = out.slice(-1);
    if (/[.,!?;:'"’”。、…]/.test(last)) { out = out.slice(0, -1); continue; }
    if (last === ')' && (out.match(/\(/g) ?? []).length < (out.match(/\)/g) ?? []).length) { out = out.slice(0, -1); continue; }
    if ((last === ']' || last === '}' || last === '>') ) { out = out.slice(0, -1); continue; }
    return out;
  }
}
// 링크 카드로 만들 수 있는 주소인지 다듬는다 (http·https, 점이 든 호스트). 아니면 ''
export function cleanCardUrl(raw) {
  let url;
  try { url = new URL(String(raw ?? '').trim()); } catch { return ''; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
  if (!url.hostname.includes('.') || url.username || url.password) return '';
  return url.href;
}
// 글자에서 주소들을 찾는다
export function findTextLinks(text) {
  return [...String(text ?? '').matchAll(URL_IN_TEXT_RE)].map((m) => cleanCardUrl(trimUrlTail(m[0]))).filter(Boolean);
}
// 링크 주소들(서식의 a href)과 글자 속 주소를 합쳐 앞의 몇 개만 (같은 주소는 한 번)
export function collectChatLinks(hrefs = [], text = '', max = LINK_CARD_MAX) {
  const out = [];
  for (const href of [...hrefs.map(cleanCardUrl), ...findTextLinks(text)]) {
    if (href && !out.includes(href)) out.push(href);
    if (out.length >= max) break;
  }
  return out;
}
// 카드에 보여 줄 것: { href, host, path, initial, youtube: { id, start } | null }
export function linkCardInfo(href) {
  const clean = cleanCardUrl(href);
  if (!clean) return null;
  const url = new URL(clean);
  const host = url.hostname.replace(/^www\./, '');
  let path = decodeURIComponentSafe(`${url.pathname === '/' ? '' : url.pathname}${url.search}`);
  if ([...path].length > 60) path = `${[...path].slice(0, 59).join('')}…`;
  return { href: clean, host, path, initial: (host.match(/[a-z0-9가-힣]/i)?.[0] ?? '🔗').toUpperCase(), youtube: parseYoutube(clean) };
}
function decodeURIComponentSafe(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}
// 일반 글자를 글자 조각과 주소 조각으로 나눈다 → [{ text }, { text, href }] (화면은 주소 조각만 링크로 만든다)
export function splitTextLinks(text) {
  const source = String(text ?? '');
  const out = [];
  let at = 0;
  for (const m of source.matchAll(URL_IN_TEXT_RE)) {
    const raw = trimUrlTail(m[0]);
    const href = cleanCardUrl(raw);
    if (!href) continue;
    if (m.index > at) out.push({ text: source.slice(at, m.index) });
    out.push({ text: raw, href });
    at = m.index + raw.length;
  }
  if (at < source.length) out.push({ text: source.slice(at) });
  return out;
}
