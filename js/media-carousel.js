// 사진·동영상 넘기기 칸 (인스타그램처럼) — J-Board 버전 2 기획 2장, docs/board-redesign/design.md
// - 글 보기: 정화해서 그린 본문(renderRich 뒤)에서 사진(.jb-image-link)·유튜브 블록(div[data-type="youtube"])을 순서대로 꺼내 위 칸으로 옮긴다
//   **저장된 HTML은 바꾸지 않는다** (보여 줄 때만 옮김 → 예전 글에도 바로 적용, DB 변경 없음). 정화 규칙(sanitize.js)도 그대로
// - 휴대폰: 손가락으로 좌우로 밀기 (CSS scroll-snap, 라이브러리 없음) / PC: 좌우 화살표 단추·키보드 ←→ / 아래 점과 "1/5"
// - 칸 비율: 첫 사진 비율을 정사각형(1:1)~세로 4:5 사이로 맞춘다. 사진만 없고 유튜브만 있으면 16:9. 사진은 잘리지 않게 contain
// - 유튜브: 그 장에서 누르면 재생(자동 재생 안 함). 다른 장으로 넘기면 그 칸을 다시 그려서 멈춘다
// - 한 장뿐이면 넘기기 단추·점·번호 없이 한 장만. 하나도 없으면 칸을 만들지 않는다
// - 움직임 줄이기 설정이면 부드러운 넘김을 끈다
// 쓰는 곳: app.js 글 보기(mountPostMedia)·인스타형 목록(feedPieces)

const MIN_RATIO = 0.8; // 가로/세로: 세로 4:5
const MAX_RATIO = 1; // 정사각형
const VIDEO_RATIO = 16 / 9;

/** 그려진 본문에서 사진·유튜브를 꺼낸다 (container에서 빠진다). → [{ kind: 'image'|'youtube', node, width, height }] */
export function extractMedia(container) {
  const found = [];
  for (const el of container.querySelectorAll('img, div[data-type="youtube"]')) {
    if (el.closest('.media-carousel')) continue;
    if (el.tagName === 'IMG') {
      const node = el.closest('.jb-image-link') ?? el;
      if (found.some((f) => f.node === node)) continue;
      found.push({ kind: 'image', node, width: Number(el.getAttribute('width')) || 0, height: Number(el.getAttribute('height')) || 0 });
    } else {
      found.push({ kind: 'youtube', node: el, width: 16, height: 9 });
    }
  }
  for (const item of found) {
    const parent = item.node.parentElement;
    item.node.remove();
    // 사진만 들어 있던 문단은 빈 칸으로 남지 않게 지운다
    if (parent && parent !== container && /^(P|FIGURE|DIV)$/.test(parent.tagName) && !parent.textContent.trim() && !parent.querySelector('img, iframe, input, hr, br + *')) parent.remove();
  }
  return found;
}

/** 칸 비율 (가로/세로) */
export function carouselRatio(items) {
  const img = items.find((i) => i.kind === 'image' && i.width > 0 && i.height > 0);
  if (!img) return items.some((i) => i.kind === 'image') ? 1 : VIDEO_RATIO;
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, img.width / img.height));
}

const reduceMotion = (win) => Boolean(win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * 넘기기 칸을 만든다 (아직 붙이지 않음). items: extractMedia 결과
 * 돌려주는 값: { el, destroy() } — destroy는 이벤트를 떼고 칸을 지운다
 */
export function buildCarousel(items, { doc = globalThis.document, label = '사진·동영상' } = {}) {
  const win = doc.defaultView ?? globalThis;
  const total = items.length;
  const el = doc.createElement('div');
  el.className = `media-carousel${total > 1 ? ' multi' : ''}`;
  el.setAttribute('role', 'region');
  el.setAttribute('aria-roledescription', '넘기기 칸');
  el.setAttribute('aria-label', `${label} ${total}개`);
  el.style.setProperty('--mc-ratio', String(carouselRatio(items)));
  const track = doc.createElement('div');
  track.className = 'mc-track';
  if (total > 1) track.tabIndex = 0;
  items.forEach((item, i) => {
    const slide = doc.createElement('div');
    slide.className = `mc-slide mc-${item.kind}`;
    slide.setAttribute('role', 'group');
    slide.setAttribute('aria-roledescription', '장');
    slide.setAttribute('aria-label', `${item.kind === 'youtube' ? '동영상' : '사진'} ${i + 1}/${total}`);
    slide.appendChild(item.node);
    if (item.kind === 'image' && i > 0) item.node.querySelector?.('img')?.setAttribute('loading', 'lazy');
    track.appendChild(slide);
  });
  el.appendChild(track);
  if (total < 2) return { el, destroy: () => el.remove(), go: () => {}, index: () => 0 };

  const prev = doc.createElement('button');
  prev.type = 'button';
  prev.className = 'mc-arrow mc-prev';
  prev.setAttribute('aria-label', '이전 장');
  prev.textContent = '‹';
  const next = doc.createElement('button');
  next.type = 'button';
  next.className = 'mc-arrow mc-next';
  next.setAttribute('aria-label', '다음 장');
  next.textContent = '›';
  const count = doc.createElement('div');
  count.className = 'mc-count';
  count.setAttribute('aria-hidden', 'true');
  const dots = doc.createElement('div');
  dots.className = 'mc-dots';
  items.forEach((_, i) => {
    const d = doc.createElement('button');
    d.type = 'button';
    d.className = 'mc-dot';
    d.setAttribute('aria-label', `${i + 1}번째 장 보기`);
    d.addEventListener('click', () => go(i));
    dots.appendChild(d);
  });
  el.append(prev, next, count, dots);

  let current = -1;
  const slides = [...track.children];
  function mark(i) {
    if (i === current) return;
    const before = current;
    current = i;
    count.textContent = `${i + 1}/${total}`;
    [...dots.children].forEach((d, k) => { d.classList.toggle('on', k === i); if (k === i) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    prev.disabled = i === 0;
    next.disabled = i === total - 1;
    // 넘긴 장의 유튜브는 칸을 다시 그려서 멈춘다 (소리가 계속 나지 않게)
    if (before >= 0) {
      const frame = slides[before]?.querySelector('iframe');
      if (frame) frame.setAttribute('src', frame.getAttribute('src'));
    }
  }
  function go(i) {
    const k = Math.max(0, Math.min(total - 1, i));
    track.scrollTo({ left: k * track.clientWidth, behavior: reduceMotion(win) ? 'auto' : 'smooth' });
    mark(k);
  }
  const onScroll = () => {
    const w = track.clientWidth || 1;
    mark(Math.max(0, Math.min(total - 1, Math.round(track.scrollLeft / w))));
  };
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(current - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(current + 1); }
  };
  const onPrev = () => go(current - 1);
  const onNext = () => go(current + 1);
  track.addEventListener('scroll', onScroll, { passive: true });
  el.addEventListener('keydown', onKey); // 칸 안 어디에 초점이 있어도 (넘기기 단추를 누른 뒤에도) ←→
  prev.addEventListener('click', onPrev);
  next.addEventListener('click', onNext);
  mark(0);
  return {
    el,
    go,
    index: () => current,
    destroy() {
      track.removeEventListener('scroll', onScroll);
      el.removeEventListener('keydown', onKey);
      prev.removeEventListener('click', onPrev);
      next.removeEventListener('click', onNext);
      el.remove();
    },
  };
}

/** 글 보기: body(그려진 본문)의 사진·유튜브를 꺼내 body 앞에 칸으로 둔다. 없으면 아무것도 안 함 → 칸 정보 또는 null */
export function mountPostMedia(body, { doc = globalThis.document } = {}) {
  if (!body) return null;
  const items = extractMedia(body);
  if (!items.length) return null;
  const c = buildCarousel(items, { doc });
  body.before(c.el);
  body.classList.add('has-media');
  if (!body.textContent.trim() && !body.querySelector('img, iframe, input, table, hr')) body.classList.add('media-only');
  return c;
}

/** 유튜브 영상 번호 → 본문 블록과 같은 모양의 재생 칸 (주소만 있는 유튜브 글을 글 보기에서 바로 재생할 때) */
export function youtubeBlock(id, doc = globalThis.document) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(String(id))) return null;
  const wrap = doc.createElement('div');
  wrap.setAttribute('data-type', 'youtube');
  const frame = doc.createElement('iframe');
  frame.setAttribute('src', `https://www.youtube-nocookie.com/embed/${id}`);
  frame.setAttribute('title', '유튜브 동영상');
  frame.setAttribute('allow', 'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen');
  frame.setAttribute('allowfullscreen', '');
  frame.setAttribute('loading', 'lazy');
  frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
  wrap.appendChild(frame);
  return wrap;
}

/**
 * 인스타형 목록 카드 재료: 그려진 본문 요소(renderRich 뒤) → { items(사진·유튜브), text(나머지 글자 앞부분) }
 * text는 화면에 글자로만 넣는다 (HTML로 넣지 않는다)
 */
export function feedPieces(rendered, { maxText = 240 } = {}) {
  const items = extractMedia(rendered);
  // 문단·목록 사이가 붙지 않게 덩어리 끝마다 빈칸을 하나 둔다 (화면에 붙이지 않은 임시 요소라 괜찮다)
  for (const block of rendered.querySelectorAll('p, li, h1, h2, h3, blockquote, pre, tr, div')) block.append(' ');
  const text = String(rendered.textContent ?? '').replace(/\s+/g, ' ').trim();
  return { items, text: text.length > maxText ? `${text.slice(0, maxText).trimEnd()}…` : text, more: text.length > maxText };
}
