// 채팅 화면 부품: 메시지 그리기, 반응 줄, 이모지 고르기, 사진 크게 보기, 입력창 틀
// - 화면에 넣는 글자는 모두 textContent로 넣거나(이름·파일 이름·이모지) 정화해서 넣는다(서식 HTML → rich-view.js의 renderChatHtml)
// - 서식 편집기(Tiptap)는 chat-composer.js. 여기서는 그 편집기나 일반 글상자(textarea)를 끼울 틀만 만든다
import { renderChatHtml } from './rich-view.js';
import {
  CHAT_FILE_ACCEPT, CHAT_IMAGE_ACCEPT, CHAT_LIMITS, EMOJI_GROUPS, QUICK_REACTIONS, ROOM_STATES, ROOM_STATE_INFO, TEXT_VIEW_MAX, VIEW_TYPES,
  classifyChatFile, cleanFileName, collectChatLinks, fileExt, fileIcon, fileViewKind, formatBytes, linkCardInfo, splitTextLinks,
} from './chat-rich.js';
import { youtubeEmbedUrl } from './sanitize.js';
import { loadPreview, fillPreview } from './link-preview.js';

// 요소 만들기: el('div', { class: 'x', text: '글자', onclick: fn }, 자식들…)
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) if (child !== null && child !== undefined && child !== false) node.append(child);
  return node;
}

// ── 채팅 색 테마 이어 주기 (작업 로그 32장, 설계 docs/chat-module/design.md 5장) ──
// 떠 있는 창·사진 크게 보기·파일 보기는 body 바로 아래에 붙어 채팅 상자의 색 변수(--chat-*)를 물려받지 못한다
// → 연 자리(from)에서 가장 가까운 테마 상자([data-chat-theme])의 테마 이름과 직접 준 색(style의 --chat-* 값)을 옮겨 준다
export function inheritChatTheme(from, to) {
  const host = from?.closest?.('[data-chat-theme]');
  if (!host || !to) return;
  to.dataset.chatTheme = host.dataset.chatTheme;
  for (let i = 0; i < host.style.length; i += 1) {
    const prop = host.style[i];
    if (prop.startsWith('--chat-')) to.style.setProperty(prop, host.style.getPropertyValue(prop));
  }
}

// ── 떠 있는 작은 창 (이모지·방 상태 고르기) ─────────────
let popover = null;
export function closePopover() {
  popover?.cleanup();
  popover = null;
}
export function openPopover(anchor, content, { align = 'left', label = '' } = {}) {
  closePopover();
  const box = el('div', { class: 'jb-popover chat-popover', role: 'dialog', 'aria-label': label || null }, content);
  inheritChatTheme(anchor, box);
  document.body.appendChild(box);
  const rect = anchor.getBoundingClientRect();
  const vv = window.visualViewport;
  const viewH = vv ? vv.height + vv.offsetTop : window.innerHeight;
  let left = align === 'right' ? rect.right - box.offsetWidth : rect.left;
  left = Math.max(8, Math.min(left, window.innerWidth - box.offsetWidth - 8));
  let top = rect.top - box.offsetHeight - 6; // 입력창이 화면 아래에 있으므로 위쪽에 먼저 띄운다
  if (top < 8) top = Math.min(rect.bottom + 6, viewH - box.offsetHeight - 8);
  box.style.left = `${left}px`;
  box.style.top = `${Math.max(8, top)}px`;
  const onDown = (e) => { if (!box.contains(e.target) && !anchor.contains(e.target)) closePopover(); };
  const onKey = (e) => { if (e.key === 'Escape') { closePopover(); anchor.focus?.(); } };
  // 연 그 누름으로 바로 닫히지 않게 한 박자 뒤에 건다
  const timer = setTimeout(() => { document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey); }, 0);
  popover = {
    box,
    cleanup() {
      clearTimeout(timer);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      box.remove();
    },
  };
  return box;
}

// 이모지 고르는 창. onPick(이모지)
export function openEmojiPicker(anchor, onPick, { keepOpen = false, align = 'left' } = {}) {
  const content = el('div', { class: 'chat-emoji-picker' }, EMOJI_GROUPS.map((group) => [
    el('div', { class: 'chat-emoji-label', text: group.label }),
    el('div', { class: 'jb-emoji-grid' }, group.emojis.map((emoji) => el('button', {
      type: 'button', class: 'jb-emoji', text: emoji, 'aria-label': emoji, 'data-emoji': emoji,
      onmousedown: (e) => e.preventDefault(), // 입력창의 커서 자리를 잃지 않게
      onclick: () => { if (!keepOpen) closePopover(); onPick(emoji); },
    }))),
  ]));
  return openPopover(anchor, content, { align, label: '이모지 고르기' });
}

// 메시지에 반응을 고르는 작은 줄 (자주 쓰는 6개 + 더 보기)
export function openReactionPicker(anchor, onPick) {
  const more = el('button', {
    type: 'button', class: 'jb-emoji chat-react-more', text: '⋯', title: '다른 이모지', 'aria-label': '다른 이모지',
    onclick: () => openEmojiPicker(anchor, onPick, { align: 'right' }),
  });
  const row = el('div', { class: 'chat-react-row' }, QUICK_REACTIONS.map((emoji) => el('button', {
    type: 'button', class: 'jb-emoji', text: emoji, 'aria-label': `${emoji} 반응`, 'data-emoji': emoji,
    onclick: () => { closePopover(); onPick(emoji); },
  })), more);
  return openPopover(anchor, row, { align: 'right', label: '반응 고르기' });
}

// 방 상태 고르는 창 (입장·마감·종료). states: 고를 수 있는 상태들, current: 지금 상태
export function openStatePicker(anchor, { current, states = ROOM_STATES, onPick }) {
  const list = el('div', { class: 'chat-state-menu', role: 'menu' }, states.map((state) => el('button', {
    type: 'button', class: `chat-state-item${state === current ? ' active' : ''}`, role: 'menuitemradio', 'aria-checked': state === current ? 'true' : 'false',
    'data-state': state, disabled: state === current,
    onclick: () => { closePopover(); onPick(state); },
  }, el('strong', { text: `${ROOM_STATE_INFO[state].label}${state === current ? ' (지금)' : ''}` }), el('span', { text: ROOM_STATE_INFO[state].desc }))));
  return openPopover(anchor, list, { align: 'right', label: '방 상태 바꾸기' });
}

// ── 메시지 ──────────────────────────────────────────────
// 메시지가 바뀌었는지 가리는 표 (같으면 그려 둔 요소를 다시 쓴다 → 사진이 깜빡이지 않는다)
export function messageSignature(m, flags) {
  return JSON.stringify([m.author, m.is_guest, m.is_bot, m.content, m.format, m.html, m.created_at, m.mine, m.files, m.reactions, m.replyTo, flags]);
}

// 답글 머리: 원글 일부 (누르면 원글로). info: { state: 'ok' | 'loading' | 'gone', author, snippet }
function replyRefElement(id, info) {
  const state = info?.state ?? 'loading';
  return el('button', {
    type: 'button', class: `chat-reply-ref ${state}`, 'data-jump': id,
    title: state === 'ok' ? '원글로 가기' : null,
    'aria-label': state === 'ok' ? `${info.author}님의 원글로 가기: ${info.snippet}` : '원글',
  },
  el('span', { class: 'chat-reply-icon', 'aria-hidden': 'true', text: '↩' }),
  state === 'ok'
    ? el('span', { class: 'chat-reply-text' }, el('strong', { text: info.author }), el('span', { text: info.snippet || ' ' }))
    : el('span', { class: 'chat-reply-text', text: state === 'gone' ? '삭제되었거나 찾을 수 없는 메시지예요' : '원글을 불러오는 중…' }));
}

// 일반 글자 풍선: 글자 속 주소는 링크로 (새 창, 주는 쪽 정보·추적을 넘기지 않게)
function textBubble(text) {
  const node = el('p', { class: 'chat-bubble' });
  for (const part of splitTextLinks(text)) {
    node.append(part.href
      ? el('a', { href: part.href, target: '_blank', rel: 'noopener noreferrer nofollow ugc', text: part.text })
      : document.createTextNode(part.text));
  }
  return node;
}

// 유튜브 바로 재생 (게시판 본문과 같은 방법: youtube-nocookie embed + sandbox. sanitize.js의 iframe 규칙과 같은 속성)
export function youtubeElement(info) {
  return el('div', { class: 'chat-youtube', 'data-youtube': info.youtube.id },
    el('div', { class: 'chat-youtube-frame' }, el('iframe', {
      src: youtubeEmbedUrl(info.youtube.id, info.youtube.start), title: '유튜브 동영상', loading: 'lazy', allowfullscreen: true,
      referrerpolicy: 'strict-origin-when-cross-origin',
      sandbox: 'allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox',
    })),
    el('a', { class: 'chat-youtube-link', href: info.href, target: '_blank', rel: 'noopener noreferrer nofollow ugc', text: '유튜브에서 보기 ↗' }));
}

// 링크 카드 (카카오톡처럼). 대표 사진·제목·설명은 서버 함수 link-preview가 읽어 온 것으로 나중에 채운다 (2026-12-13, R0029)
export function linkCardElement(info) {
  const card = linkCardBase(info);
  loadPreview(info.href).then((p) => {
    if (!p || !card.isConnected && !card.parentNode) return;
    fillPreview(card, p, { textBox: card.querySelector('.chat-link-text'), cls: 'chat-lp' });
    // 미리 보기 제목이 있으면 주소 줄 대신 제목·설명을 보인다
    if (p.title || p.description) card.querySelector('.chat-link-path')?.remove();
    if (p.siteName) { const host = card.querySelector('.chat-link-host'); if (host) host.textContent = p.siteName; }
  });
  return card;
}
function linkCardBase(info) {
  return el('a', { class: 'chat-link-card', href: info.href, target: '_blank', rel: 'noopener noreferrer nofollow ugc', title: `${info.href} (새 창)` },
    el('span', { class: 'chat-link-icon', 'aria-hidden': 'true', text: info.initial }),
    el('span', { class: 'chat-link-text' },
      el('span', { class: 'chat-link-host', text: info.host }),
      el('span', { class: 'chat-link-path', text: info.path || '사이트로 이동' })),
    el('span', { class: 'chat-link-go', 'aria-hidden': 'true', text: '↗' }));
}

// 메시지의 링크들 → 링크 카드·유튜브 (없으면 null)
function linkBoxFor(bubble, m) {
  const hrefs = bubble ? [...bubble.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')).filter((h) => /^https?:/i.test(h)) : [];
  const text = bubble ? bubble.textContent : '';
  const infos = collectChatLinks(hrefs, text).map(linkCardInfo).filter(Boolean);
  if (!infos.length || m.format === 'system') return null;
  return el('div', { class: 'chat-links' }, infos.map((info) => (info.youtube ? youtubeElement(info) : linkCardElement(info))));
}

// 휴지통 아이콘 (글자 "삭제" 대신. 화면 읽기 프로그램용으로 aria-label·title "삭제"는 남긴다)
const SVG_NS = 'http://www.w3.org/2000/svg';
function trashIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '15', height: '15', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false' })) svg.setAttribute(k, v);
  for (const d of ['M3 6h18', 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2', 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6', 'M10 11v6', 'M14 11v6']) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
function deleteButton(id, label) {
  return el('button', { type: 'button', class: 'chat-delete', 'data-delete-chat': id, title: '삭제', 'aria-label': label }, trashIcon());
}

// 메시지 한 개 → <li>
// ctx: { authorNode(이름, 비회원인지) → 노드, timeText(시각) → 글자, canDelete, canReact, canReply, replyInfo(원글 번호) → { state, author, snippet } }
export function messageElement(m, ctx) {
  if (m.format === 'system') {
    return el('li', { class: 'chat-system', 'data-id': m.id }, el('span', { text: m.content }),
      ctx.canDelete ? deleteButton(m.id, '알림 줄 삭제') : null);
  }
  const files = m.files ?? [];
  const images = files.filter((f) => f.kind === 'image');
  const others = files.filter((f) => f.kind !== 'image');
  // 글 풍선: 첨부만 있는 메시지("(사진 2장)" 같은 안내 글)는 풍선을 그리지 않는다
  let bubble = null;
  if (m.format === 'html' && m.html) {
    bubble = el('div', { class: 'chat-bubble' });
    renderChatHtml(bubble, m.html);
  } else if (!(files.length && /^\((사진 \d+장|첨부파일 \d+개)\)$/.test(m.content ?? ''))) {
    bubble = textBubble(m.content);
  }
  const replyRef = m.replyTo ? replyRefElement(m.replyTo, ctx.replyInfo?.(m.replyTo)) : null;
  const linkBox = linkBoxFor(bubble, m);
  const fileBox = files.length ? el('div', { class: 'chat-files' },
    images.length ? el('div', { class: `chat-images n${Math.min(images.length, 4)}` }, images.map((f) => el('button', {
      type: 'button', class: 'chat-image', 'data-image': f.path, 'data-name': f.name, title: `${f.name} 크게 보기`, 'aria-label': `사진 ${f.name} 크게 보기`,
      style: f.width && f.height ? `aspect-ratio: ${Number(f.width)} / ${Number(f.height)}` : null,
    }, el('img', { alt: f.name, loading: 'lazy', decoding: 'async', 'data-path': f.path }), el('span', { class: 'chat-image-note', text: '불러오는 중…' })))) : null,
    others.map((f) => el('button', {
      type: 'button', class: 'chat-file', 'data-file': f.path, 'data-name': f.name, 'data-size': String(Number(f.size) || 0),
      title: `${f.name} ${fileViewKind(f.name) ? '보기' : '열기·내려받기'}`,
    }, el('span', { class: 'chat-file-icon', 'aria-hidden': 'true', text: fileIcon(f.name) }),
    el('span', { class: 'chat-file-text' }, el('span', { class: 'chat-file-name', text: f.name }), el('span', { class: 'chat-file-size', text: `${formatBytes(f.size)} · ${fileViewKind(f.name) ? '눌러서 보기' : '눌러서 열기'}` })),
    el('span', { class: 'chat-file-get', 'aria-hidden': 'true', text: fileViewKind(f.name) ? '👁' : '⬇' })))) : null;

  const reactions = (m.reactions ?? []).filter((r) => r.count > 0);
  const reactionBox = reactions.length ? el('div', { class: 'chat-reactions' }, reactions.map((r) => el('button', {
    type: 'button', class: `chat-reaction${r.mine ? ' mine' : ''}`, 'data-react': r.emoji, 'data-id': m.id, disabled: !ctx.canReact,
    'aria-pressed': r.mine ? 'true' : 'false',
    title: `${r.names.join(', ')}${r.count > r.names.length ? ` 외 ${r.count - r.names.length}명` : ''}`,
    'aria-label': `${r.emoji} ${r.count}명: ${r.names.join(', ')}`,
  }, el('span', { class: 'chat-reaction-emoji', text: r.emoji }), el('span', { class: 'chat-reaction-count', text: String(r.count) })))) : null;

  const actions = el('span', { class: 'chat-actions' },
    ctx.canReply ? el('button', { type: 'button', class: 'chat-reply-open', 'data-reply-open': m.id, title: '답글 달기', 'aria-label': '답글 달기', text: '↩' }) : null,
    ctx.canReact ? el('button', { type: 'button', class: 'chat-react-open', 'data-react-open': m.id, title: '반응 남기기', 'aria-label': '반응 남기기', text: '🙂' }) : null,
    ctx.canDelete ? deleteButton(m.id, '메시지 삭제') : null);

  return el('li', { class: `chat-msg${m.mine ? ' mine' : ''}${m.is_bot ? ' bot' : ''}${linkBox ? ' has-links' : ''}`, 'data-id': m.id },
    m.mine ? null : el('div', { class: 'avatar', 'aria-hidden': 'true', text: String(m.author ?? '').slice(0, 1) }),
    el('div', { class: 'chat-body' },
      m.mine ? null : el('div', { class: 'chat-author' }, ctx.authorNode(m.author, m.is_guest), m.is_bot ? el('span', { class: 'chat-bot-badge', text: '봇' }) : null),
      el('div', { class: 'chat-line' },
        el('div', { class: 'chat-stack' }, replyRef, bubble, linkBox, fileBox),
        el('span', { class: 'chat-time', text: ctx.timeText(m.created_at) })),
      // 반응·답글·이모지·삭제 단추는 메시지 아래 줄에 둔다 (2026-12-03 사용자 요청: 옆에 있으면 글 풍선이 좁아지고 잘못 누르기 쉬움)
      actions.childElementCount || reactionBox ? el('div', { class: 'chat-msg-foot' }, reactionBox, actions.childElementCount ? actions : null) : null));
}

// 그려 둔 사진들을 채운다
// - local(경로) → 이 화면에서 방금 올린 사진의 Blob (있으면 서버에 묻지 않고 바로 보여 준다)
// - getUrls(경로들) → Map(경로 → 서명 주소 또는 null)
// - fallback(경로) → 서명 주소가 없거나 그 주소로 못 불러올 때 내용을 직접 받아 보여 준다 (읽기 권한이 없으면 실패 → 자물쇠)
const blobUrls = new Map(); // 경로 → 화면 안 임시 주소 (같은 사진을 다시 그릴 때 다시 받지 않는다)
function blobUrlFor(path, blob) {
  if (!blobUrls.has(path)) blobUrls.set(path, URL.createObjectURL(new Blob([blob], { type: 'image/jpeg' })));
  return blobUrls.get(path);
}
export async function fillImages(root, getUrls, { local = () => null, fallback = null } = {}) {
  const imgs = [...root.querySelectorAll('img[data-path]:not([src])')].filter((img) => !img.closest('.locked'));
  if (!imgs.length) return;
  const show = (img, url, onFail) => {
    const holder = img.closest('.chat-image');
    img.addEventListener('load', () => holder?.classList.add('loaded'), { once: true });
    img.addEventListener('error', () => onFail(), { once: true });
    img.src = url;
  };
  const viaFallback = async (img) => {
    const holder = img.closest('.chat-image');
    const path = img.dataset.path;
    if (!fallback) return lockImage(holder, '🔒 볼 수 없는 사진이에요');
    try {
      const blob = await fallback(path);
      show(img, blobUrlFor(path, blob), () => lockImage(holder, '사진을 불러오지 못했어요'));
    } catch {
      lockImage(holder, '🔒 볼 수 없는 사진이에요');
    }
  };
  const need = [];
  for (const img of imgs) {
    const path = img.dataset.path;
    const blob = blobUrls.has(path) ? true : local(path);
    if (blob) show(img, blobUrls.get(path) ?? blobUrlFor(path, blob), () => viaFallback(img));
    else need.push(img);
  }
  if (!need.length) return;
  const urls = await getUrls([...new Set(need.map((img) => img.dataset.path))]);
  for (const img of need) {
    const url = urls.get(img.dataset.path);
    if (url) show(img, url, () => { img.removeAttribute('src'); viaFallback(img); });
    else await viaFallback(img);
  }
}
function lockImage(holder, text) {
  if (!holder) return;
  holder.classList.add('locked');
  holder.disabled = true;
  const note = holder.querySelector('.chat-image-note');
  if (note) note.textContent = text;
}

// 사진 크게 보기. getBlob() → 내려받을 파일 내용
export function openLightbox({ url, name, getBlob, from = null }) {
  const dialog = el('dialog', { class: 'dialog chat-lightbox', 'aria-label': `사진 ${name}` });
  inheritChatTheme(from, dialog);
  const close = () => { if (dialog.open) dialog.close(); dialog.remove(); };
  const download = el('button', { type: 'button', class: 'btn btn-small', text: '내려받기' });
  download.addEventListener('click', async () => {
    download.disabled = true;
    try { saveBlob(await getBlob(), name); } catch (err) { download.textContent = err.message; }
    download.disabled = false;
  });
  dialog.append(
    el('img', { src: url, alt: name }),
    el('div', { class: 'chat-lightbox-bar' }, el('span', { class: 'chat-lightbox-name', text: name }), download,
      el('button', { type: 'button', class: 'btn btn-small', text: '닫기', onclick: close })));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.appendChild(dialog);
  dialog.showModal();
  return dialog;
}

// 받은 파일 내용을 기기에 저장한다 (브라우저가 열어 보지 않고 "파일로 저장"만 하게)
// - 서버 주소로 화면을 옮기지 않는다: 내용을 받아 이 화면 안의 임시 주소(blob:)로 저장한다 → 저장 이름은 우리가 정한 이름 그대로
// - 형식은 언제나 application/octet-stream으로 바꿔 둔다 (HTML·SVG 같은 내용이라도 브라우저가 페이지로 열지 않는다)
export function saveBlob(blob, name) {
  const url = URL.createObjectURL(new Blob([blob], { type: 'application/octet-stream' }));
  const link = el('a', { href: url, download: cleanFileName(name) || '내려받은 파일' });
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => { link.remove(); URL.revokeObjectURL(url); }, 30000);
}

// 첨부 파일 보기 창: 글자 파일은 글자로, 소리·동영상은 재생, PDF는 새 창, 그 밖은 내려받기
// getBlob() → 파일 내용. 서버의 파일은 언제나 application/octet-stream이다 → 보기 직전에 화면 안에서만 형식을 붙인다
// (HTML·SVG·스크립트는 애초에 올릴 수 없고, 글자 파일은 textContent로만 넣는다)
export function openFileViewer({ name, size, getBlob, from = null }) {
  const kind = fileViewKind(name);
  const dialog = el('dialog', { class: 'dialog chat-viewer', 'aria-label': `파일 ${name}` });
  inheritChatTheme(from, dialog);
  const body = el('div', { class: 'chat-viewer-body' }, el('p', { class: 'chat-viewer-note', text: '불러오는 중…' }));
  const urls = [];
  const close = () => { if (dialog.open) dialog.close(); dialog.remove(); };
  const download = el('button', { type: 'button', class: 'btn btn-small btn-primary', 'data-act': 'save', text: '내려받기' });
  let blobPromise = null;
  const load = () => { blobPromise ??= getBlob(); return blobPromise; };
  download.addEventListener('click', async () => {
    download.disabled = true;
    try { saveBlob(await load(), name); } catch (err) { body.replaceChildren(el('p', { class: 'chat-viewer-note error', text: err.message })); }
    download.disabled = false;
  });
  dialog.append(
    el('div', { class: 'chat-viewer-head' },
      el('span', { class: 'chat-file-icon', 'aria-hidden': 'true', text: fileIcon(name) }),
      el('span', { class: 'chat-viewer-title' }, el('strong', { text: name }), el('span', { class: 'chat-file-size', text: formatBytes(size) }))),
    body,
    el('div', { class: 'chat-viewer-bar' }, download, el('button', { type: 'button', class: 'btn btn-small', 'data-act': 'close', text: '닫기', onclick: close })));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => { dialog.remove(); for (const u of urls) URL.revokeObjectURL(u); });
  document.body.appendChild(dialog);
  dialog.showModal();

  (async () => {
    if (!kind) {
      body.replaceChildren(el('p', { class: 'chat-viewer-note', text: '이 종류의 파일은 화면에서 바로 볼 수 없어요. 내려받아서 열어 주세요.' }));
      return;
    }
    let blob;
    try { blob = await load(); } catch (err) {
      body.replaceChildren(el('p', { class: 'chat-viewer-note error', text: err.message }));
      return;
    }
    if (!dialog.isConnected) return;
    if (kind === 'text') {
      const cut = blob.size > TEXT_VIEW_MAX;
      const text = await blob.slice(0, TEXT_VIEW_MAX).text();
      body.replaceChildren(el('pre', { class: 'chat-viewer-text', tabindex: '0', text }),
        cut ? el('p', { class: 'chat-viewer-note', text: `앞 ${formatBytes(TEXT_VIEW_MAX)}만 보여 줘요. 전체는 내려받아서 봐 주세요.` }) : null);
      return;
    }
    const type = VIEW_TYPES[fileExt(name)];
    const url = URL.createObjectURL(new Blob([blob], { type }));
    urls.push(url);
    if (kind === 'audio') body.replaceChildren(el('audio', { class: 'chat-viewer-media', controls: true, src: url, preload: 'metadata' }));
    else if (kind === 'video') body.replaceChildren(el('video', { class: 'chat-viewer-media', controls: true, playsinline: true, src: url, preload: 'metadata' }));
    else if (kind === 'pdf') {
      body.replaceChildren(
        el('p', { class: 'chat-viewer-note', text: 'PDF는 새 창에서 열어 볼 수 있어요.' }),
        el('a', { class: 'btn btn-primary chat-viewer-open', href: url, target: '_blank', rel: 'noopener', 'data-act': 'open-pdf', text: '새 창에서 PDF 보기' }));
    }
  })();
  return dialog;
}

// ── 입력창 ──────────────────────────────────────────────
// 일반 글상자(textarea)로 된 입력 (서식 편집기를 못 불러왔을 때). Enter 보내기, Shift+Enter 줄바꿈
export function createPlainEngine({ mount, placeholder = '메시지를 입력하세요', onSubmit, onFiles, onChange }) {
  const area = el('textarea', { class: 'chat-input chat-plain', rows: '1', placeholder, 'aria-label': '메시지', maxlength: String(CHAT_LIMITS.text) });
  const grow = () => { area.style.height = 'auto'; area.style.height = `${Math.min(area.scrollHeight, 160)}px`; };
  area.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    if (e.shiftKey || e.altKey) return;
    e.preventDefault();
    onSubmit?.();
  });
  area.addEventListener('input', () => { grow(); onChange?.(); });
  area.addEventListener('paste', (e) => {
    const files = Array.from(e.clipboardData?.files ?? []);
    if (!files.length) return;
    e.preventDefault();
    onFiles?.(files);
  });
  mount.replaceChildren(area);
  return {
    rich: false,
    getHTML: () => null,
    getText: () => area.value.replace(/\r\n?/g, '\n').trim(),
    isEmpty: () => !area.value.trim(),
    clear: () => { area.value = ''; grow(); },
    focus: () => area.focus(),
    insertText: (text) => {
      const start = area.selectionStart ?? area.value.length;
      const end = area.selectionEnd ?? start;
      area.setRangeText(text, start, end, 'end');
      area.focus();
      grow();
      onChange?.();
    },
    run: () => {},
    isActive: () => false,
    destroy: () => area.remove(),
  };
}

// 입력창 틀: 서식 도구 막대 + 글 쓰는 곳 + 붙일 첨부 + 아래 단추 줄(서식·이모지·첨부·보내기)
// writerNode : 누구 이름으로 쓰는지 보여 주는 노드
// tools      : 서식 도구 목록 (chat-composer.js의 FORMAT_TOOLS. 없으면 서식 단추를 만들지 않는다)
// makeEngine : ({ mount, onSubmit, onFiles, onChange, askLink }) → 편집기 (서식 편집기 또는 일반 글상자)
// upload     : async (파일, { kind, name }) → { path, kind, name, width, height, size }  (올리기까지)
// send       : async ({ text, html, files }) → 보내기 (실패하면 오류를 던진다)
// toast      : 안내 글
// 돌려주는 값: { root, addFiles(파일들), focus(), destroy(), busy() }
export function createComposer({ writerNode, tools, makeEngine, upload, send, toast = () => {} }) {
  const toolbar = el('div', { class: 'chat-toolbar', role: 'toolbar', 'aria-label': '서식 도구', hidden: true });
  const editorBox = el('div', { class: 'chat-editor' });
  const pendingBox = el('div', { class: 'chat-pending', hidden: true, 'aria-label': '붙일 첨부' });
  const count = el('span', { class: 'chat-count', 'aria-live': 'polite' });
  const error = el('p', { class: 'error', id: 'chat-error' });
  // 파일 고르는 창: display:none 대신 화면 밖으로 숨긴다 (일부 휴대폰 브라우저는 숨긴 입력칸의 click()으로 창을 열지 않는다)
  const fileInput = el('input', { type: 'file', multiple: true, class: 'chat-file-input', tabindex: '-1', 'aria-hidden': 'true', id: 'chat-file-input', accept: CHAT_FILE_ACCEPT() });
  const imageInput = el('input', { type: 'file', multiple: true, class: 'chat-file-input', tabindex: '-1', 'aria-hidden': 'true', id: 'chat-image-input', accept: CHAT_IMAGE_ACCEPT });
  const replyBar = el('div', { class: 'chat-replying', hidden: true });
  const formatBtn = tools ? el('button', { type: 'button', class: 'chat-tool', 'data-act': 'format', title: '서식 도구 보이기·숨기기', 'aria-label': '서식 도구', 'aria-pressed': 'false', text: 'Aa' }) : null;
  const emojiBtn = el('button', { type: 'button', class: 'chat-tool', 'data-act': 'emoji', title: '이모지', 'aria-label': '이모지 넣기', text: '😀' });
  const imageBtn = el('button', { type: 'button', class: 'chat-tool', 'data-act': 'image', title: '사진 첨부', 'aria-label': '사진 첨부', text: '🖼️' });
  const attachBtn = el('button', { type: 'button', class: 'chat-tool', 'data-act': 'attach', title: '파일 첨부', 'aria-label': '파일 첨부', text: '📎' });
  const sendBtn = el('button', { type: 'submit', class: 'btn btn-primary chat-send', text: '보내기' });
  const form = el('form', { class: 'chat-composer', id: 'chat-form', autocomplete: 'off' },
    replyBar, toolbar, editorBox, pendingBox,
    el('div', { class: 'chat-compose-bar' }, el('span', { class: 'writer-info' }, writerNode), formatBtn, emojiBtn, imageBtn, attachBtn, count, sendBtn),
    fileInput, imageInput);
  const root = el('div', { class: 'chat-compose-wrap' }, form, error);

  let pending = []; // { id, file, kind, name, state: 'up' | 'done' | 'fail', result, preview, node, error }
  let replyTo = null; // 답글을 달 원글 { id, author, snippet }
  let seq = 0;
  let sending = false;
  let destroyed = false;

  const engine = makeEngine({
    mount: editorBox,
    onSubmit: () => submit(),
    onFiles: (files) => addFiles(files),
    onChange: () => refresh(),
    askLink: async (current) => {
      const answer = window.prompt('링크 주소를 입력하세요 (비우면 링크를 지워요)', current || 'https://');
      return answer === null ? null : answer.trim() === 'https://' ? '' : answer.trim();
    },
  });

  // 서식 도구 막대
  const toolButtons = new Map();
  if (tools && engine.rich) {
    for (const tool of tools) {
      if (!tool) { toolbar.append(el('span', { class: 'jb-tool-sep', 'aria-hidden': 'true' })); continue; }
      const [name, label, title] = tool;
      const btn = el('button', {
        type: 'button', class: `jb-tool chat-fmt chat-fmt-${name}`, 'data-cmd': name, title, 'aria-label': title, 'aria-pressed': 'false', text: label,
        onmousedown: (e) => e.preventDefault(), // 고른 글자를 잃지 않게
        onclick: () => { engine.run(name); refresh(); },
      });
      toolButtons.set(name, btn);
      toolbar.append(btn);
    }
    let shown = false;
    try { shown = localStorage.getItem('ttt-chat-format') === '1'; } catch { /* 무시 */ }
    const show = (on) => {
      toolbar.hidden = !on;
      formatBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      formatBtn.classList.toggle('active', on);
      try { localStorage.setItem('ttt-chat-format', on ? '1' : '0'); } catch { /* 무시 */ }
    };
    show(shown || window.matchMedia?.('(min-width: 721px)').matches === true);
    formatBtn.addEventListener('click', () => { show(toolbar.hidden); engine.focus(); });
  } else if (formatBtn) {
    formatBtn.remove();
  }

  function refresh() {
    for (const [name, btn] of toolButtons) {
      const on = engine.isActive(name);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    const len = engine.getText().length;
    count.textContent = len > CHAT_LIMITS.text * 0.8 ? `${len} / ${CHAT_LIMITS.text}` : '';
    count.classList.toggle('over', len > CHAT_LIMITS.text);
    sendBtn.disabled = sending || pending.some((p) => p.state === 'up');
  }

  // ── 붙일 첨부 ──
  function drawPending() {
    pendingBox.hidden = pending.length === 0;
    pendingBox.replaceChildren(...pending.map((p) => {
      p.node ??= el('div', { class: `chat-chip ${p.kind}`, 'data-pending': p.id },
        p.preview ? el('img', { src: p.preview, alt: '' }) : el('span', { class: 'chat-file-icon', 'aria-hidden': 'true', text: fileIcon(p.name) }),
        el('span', { class: 'chat-chip-text' }, el('span', { class: 'chat-chip-name', text: p.name }), el('span', { class: 'chat-chip-state' })),
        el('button', { type: 'button', class: 'chat-chip-retry', title: '다시 올리기', 'aria-label': `${p.name} 다시 올리기`, text: '↻', hidden: true, onclick: () => retryPending(p.id) }),
        el('button', { type: 'button', class: 'chat-chip-remove', title: '빼기', 'aria-label': `${p.name} 빼기`, text: '×', onclick: () => removePending(p.id) }));
      p.node.classList.toggle('uploading', p.state === 'up');
      p.node.classList.toggle('failed', p.state === 'fail');
      p.node.querySelector('.chat-chip-retry').hidden = p.state !== 'fail';
      p.node.title = p.state === 'fail' ? p.error ?? '' : '';
      p.node.querySelector('.chat-chip-state').textContent = p.state === 'up' ? '올리는 중…' : p.state === 'fail' ? '올리지 못했어요 (↻ 다시)' : formatBytes(p.result?.size ?? p.file.size);
      return p.node;
    }));
    refresh();
  }
  function removePending(id) {
    const item = pending.find((p) => p.id === id);
    if (item?.preview) URL.revokeObjectURL(item.preview);
    pending = pending.filter((p) => p.id !== id);
    drawPending();
  }
  async function addFiles(files) {
    const list = Array.from(files ?? []);
    if (!list.length || destroyed) return;
    const room = CHAT_LIMITS.files - pending.length;
    if (room <= 0) return toast(`첨부는 메시지 하나에 ${CHAT_LIMITS.files}개까지 넣을 수 있어요.`);
    if (list.length > room) toast(`첨부는 메시지 하나에 ${CHAT_LIMITS.files}개까지예요. 앞의 ${room}개만 넣을게요.`);
    const jobs = [];
    for (const file of list.slice(0, room)) {
      const kind = classifyChatFile(file);
      if (kind.error) { toast(kind.error); continue; }
      const item = { id: ++seq, file, kind: kind.kind, name: kind.name, state: 'up', result: null, preview: kind.kind === 'image' ? URL.createObjectURL(file) : null, node: null };
      pending.push(item);
      jobs.push(item);
    }
    drawPending();
    // 한 개씩 차례로 올린다 (사진은 줄이는 데 메모리를 많이 쓴다)
    for (const item of jobs) await uploadOne(item);
  }
  async function uploadOne(item) {
    item.state = 'up';
    item.error = null;
    if (pending.includes(item)) drawPending();
    try {
      item.result = await upload(item.file, { kind: item.kind, name: item.name });
      item.state = 'done';
    } catch (err) {
      item.state = 'fail';
      item.error = err?.message || '파일을 올리지 못했어요.';
      // 안내 글은 잠깐 보였다 사라지므로 입력창 아래 오류 줄에도 남긴다 (서버 오류 원문 포함)
      if (!destroyed) { toast(item.error); error.textContent = `${item.name}: ${item.error}`; }
    }
    if (destroyed) return;
    if (pending.includes(item)) drawPending();
  }
  function retryPending(id) {
    const item = pending.find((p) => p.id === id);
    if (item && item.state === 'fail') { error.textContent = ''; uploadOne(item); }
  }
  fileInput.addEventListener('change', () => { addFiles(fileInput.files); fileInput.value = ''; });
  imageInput.addEventListener('change', () => { addFiles(imageInput.files); imageInput.value = ''; });
  attachBtn.addEventListener('click', () => fileInput.click());
  imageBtn.addEventListener('click', () => imageInput.click());

  // ── 답글 ──
  function setReply(info) {
    replyTo = info && info.id ? info : null;
    replyBar.hidden = !replyTo;
    replyBar.replaceChildren(...(replyTo ? [
      el('span', { class: 'chat-reply-icon', 'aria-hidden': 'true', text: '↩' }),
      el('span', { class: 'chat-reply-text' }, el('strong', { text: `${replyTo.author}님에게 답글` }), el('span', { text: replyTo.snippet || ' ' })),
      el('button', { type: 'button', class: 'chat-chip-remove chat-reply-cancel', title: '답글 그만두기', 'aria-label': '답글 그만두기', text: '×', onclick: () => { setReply(null); engine.focus(); } }),
    ] : []));
    if (replyTo) engine.focus();
  }
  emojiBtn.addEventListener('click', () => openEmojiPicker(emojiBtn, (emoji) => engine.insertText(emoji), { keepOpen: true }));

  // ── 보내기 ──
  async function submit() {
    if (sending || destroyed) return;
    if (pending.some((p) => p.state === 'up')) return toast('첨부를 올리는 중이에요. 잠시만 기다려 주세요.');
    const failed = pending.filter((p) => p.state === 'fail');
    if (failed.length) { error.textContent = '올리지 못한 첨부가 있어요. ×를 눌러 빼고 다시 보내 주세요.'; return; }
    const files = pending.map((p) => p.result);
    const text = engine.getText();
    if (!text && !files.length) { engine.focus(); return; }
    sending = true;
    refresh();
    try {
      await send({ text, html: engine.getHTML(), files, replyTo: replyTo?.id ?? null });
      if (destroyed) return;
      for (const p of pending) if (p.preview) URL.revokeObjectURL(p.preview);
      pending = [];
      engine.clear();
      error.textContent = '';
      setReply(null);
      drawPending();
    } catch (err) {
      error.textContent = err.message;
    } finally {
      sending = false;
      if (!destroyed) { refresh(); engine.focus(); }
    }
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  refresh();

  return {
    root,
    engine,
    addFiles,
    setReply,
    focus: () => engine.focus(),
    busy: () => sending || pending.some((p) => p.state === 'up'),
    destroy() {
      destroyed = true;
      closePopover();
      for (const p of pending) if (p.preview) URL.revokeObjectURL(p.preview);
      engine.destroy();
    },
  };
}
