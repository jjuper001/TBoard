// 링크 미리 보기 (사이트 대표 사진·제목·설명, 기획 docs/board-redesign/design.md 1-6, 사용자 결정 2026-12-13 "B로 하자")
// 사이트는 서버 함수 link-preview(Supabase Edge Function)가 읽고 DB 표 tboard_link_previews(R0029)에 기억한다.
// 이 파일은 DOM을 쓰지 않는 부분(값 검사·모아 부르기)과 카드에 사진·제목을 채우는 작은 부분만 둔다.
// 화면은 사이트 글을 textContent로만 넣는다 (innerHTML 금지). 사진 주소는 https만
//
// 쓰는 법: api.js가 연결을 만들 때 setPreviewLoader(urls => 함수 결과)를 한 번 부르고,
//          화면(글 보기·목록·채팅)은 loadPreview(url)로 { title, description, image, siteName } | null을 받는다

const MAX_BATCH = 20;
const TITLE_MAX = 300;
const DESC_MAX = 500;
const SITE_MAX = 100;

let loader = null; // (urls: string[]) => Promise<{ [url]: 원본 결과 }>
const cache = new Map(); // url → Promise<preview | null> (이 화면을 여는 동안만)
let queue = [];
let timer = null;

// 서버 함수를 부르는 방법을 정한다 (api.js). null이면 미리 보기 없음
export function setPreviewLoader(fn) {
  loader = typeof fn === 'function' ? fn : null;
}

function cut(value, max) {
  if (typeof value !== 'string') return '';
  const t = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return [...t].length > max ? `${[...t].slice(0, max - 1).join('')}…` : t;
}

// 서버 결과 한 개 → 화면이 쓰는 값 (모자라거나 이상하면 null)
export function cleanPreview(raw) {
  if (!raw || typeof raw !== 'object' || raw.ok !== true) return null;
  let image = '';
  if (typeof raw.image === 'string' && raw.image.length <= 2000) {
    try {
      const u = new URL(raw.image);
      if (u.protocol === 'https:' && !u.username && !u.password) image = u.href;
    } catch { image = ''; }
  }
  const title = cut(raw.title, TITLE_MAX);
  const description = cut(raw.description, DESC_MAX);
  const siteName = cut(raw.site_name, SITE_MAX);
  if (!title && !description && !image) return null;
  return { title, description, image, siteName };
}

// 미리 보기를 물을 주소인지 (http·https만, 2000자까지)
export function previewableUrl(url) {
  if (typeof url !== 'string' || url.length > 2000) return '';
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    u.hash = '';
    return u.href;
  } catch { return ''; }
}

async function flush() {
  timer = null;
  const batch = queue;
  queue = [];
  for (let i = 0; i < batch.length; i += MAX_BATCH) {
    const part = batch.slice(i, i + MAX_BATCH);
    let result = {};
    try { result = (await loader(part.map((x) => x.url))) ?? {}; } catch { result = {}; }
    for (const { url, resolve } of part) resolve(cleanPreview(result[url]));
  }
}

// 주소 하나의 미리 보기. 같은 화면에서 같은 주소는 한 번만 묻고, 짧은 사이에 물은 주소는 모아서 한 번에 부른다
export function loadPreview(url) {
  const clean = previewableUrl(url);
  if (!clean || !loader) return Promise.resolve(null);
  if (cache.has(clean)) return cache.get(clean);
  const p = new Promise((resolve) => {
    queue.push({ url: clean, resolve });
    if (!timer) timer = setTimeout(flush, 30);
  });
  cache.set(clean, p);
  return p;
}

// 시험용: 기억·대기열 비우기
export function resetPreviewCache() {
  cache.clear();
  queue = [];
  if (timer) clearTimeout(timer);
  timer = null;
}

// ── 화면 (DOM) ──
// 카드 앞에 대표 사진, 안에 제목·설명을 더한다. 사진을 못 받으면 사진 칸만 뺀다
// card: 링크 카드 요소, opts.textBox: 제목·설명을 넣을 곳(없으면 card), opts.before: 사진을 넣을 자리
export function fillPreview(card, preview, { textBox = card, imageParent = card, cls = 'lp' } = {}) {
  if (!card || !preview) return;
  card.classList.add(`${cls}-has`);
  const doc = card.ownerDocument;
  if (preview.image) {
    const box = doc.createElement('span');
    box.className = `${cls}-image`;
    const img = doc.createElement('img');
    img.src = preview.image;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => { box.remove(); card.classList.remove(`${cls}-has-image`); }, { once: true });
    box.append(img);
    imageParent.prepend(box);
    card.classList.add(`${cls}-has-image`);
  }
  if (preview.title) {
    const t = doc.createElement('span');
    t.className = `${cls}-title`;
    t.textContent = preview.title;
    textBox.append(t);
  }
  if (preview.description) {
    const d = doc.createElement('span');
    d.className = `${cls}-desc`;
    d.textContent = preview.description;
    textBox.append(d);
  }
}
