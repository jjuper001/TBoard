// 사진 수정 (2027-01-01·02 사용자 요청): 편집기 사진의 ⚙️ → 밑줄·네모·동그라미·손그림·색, 두 손가락 확대, 자르기,
// 90도 돌리기·좌우 반전 → 저장하면 고친 사진을 새로 올린다
// 원래 사진의 촬영 정보(날짜·위치 등)는 그대로 옮긴다. 원래 사진 파일은 저장소에 남는다 (글에서는 새 사진만 쓴다)
import { applyImageMeta, pickCanvasSpace, readImageMeta } from './jpeg-meta.js';
import { IMAGE_RULES, supportsP3Canvas } from './image-upload.js';

export const DRAW_TOOLS = [
  { id: 'pen', icon: '✏️', label: '펜' },
  { id: 'line', icon: '➖', label: '밑줄' },
  { id: 'rect', icon: '▭', label: '네모' },
  { id: 'ellipse', icon: '◯', label: '동그라미' },
];
export const DRAW_COLORS = [['#e5342b', '빨강'], ['#ffd400', '노랑'], ['#1f9d55', '초록'], ['#1e6fd9', '파랑'], ['#111111', '검정'], ['#ffffff', '흰색']];
export const DRAW_WIDTHS = [['얇게', 1], ['보통', 2], ['굵게', 4]];

// 선 굵기(사진 화소): 사진 크기에 맞춰 — 큰 사진에서도 보이게
export const lineWidthFor = (width, height, step) => Math.max(2, Math.round((Math.max(width, height) / 400) * step));

// shape: { tool, color, width, points: [[x, y], …] } — 밑줄·네모·동그라미는 처음과 끝 점만 쓴다
export function drawShape(ctx, shape) {
  const { tool, color, width, points } = shape;
  if (!points.length) return;
  const [x0, y0] = points[0];
  const [x1, y1] = points[points.length - 1];
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (tool === 'rect') ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
  else if (tool === 'ellipse') ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, Math.PI * 2);
  else if (tool === 'line') { ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); } else {
    ctx.moveTo(x0, y0);
    for (const [x, y] of points) ctx.lineTo(x, y);
    if (points.length === 1) ctx.lineTo(x0 + 0.1, y0);
  }
  ctx.stroke();
}

export const MAX_ZOOM = 8;
export const MIN_CROP = 16;

// 돌리기('right'·'left')·좌우 반전('flip') → 새 크기와 canvas 변환
export function turnMatrix(kind, width, height) {
  if (kind === 'right') return { width: height, height: width, matrix: [0, 1, -1, 0, height, 0] };
  if (kind === 'left') return { width: height, height: width, matrix: [0, -1, 1, 0, 0, width] };
  return { width, height, matrix: [-1, 0, 0, 1, width, 0] };
}

// 끌어서 고른 두 점 → 사진 안의 정수 네모 { x, y, width, height }. 너무 작으면 null
export function cropRect([ax, ay], [bx, by], width, height) {
  const clamp = (v, max) => Math.min(max, Math.max(0, Math.round(v)));
  const x = clamp(Math.min(ax, bx), width);
  const y = clamp(Math.min(ay, by), height);
  const w = clamp(Math.max(ax, bx), width) - x;
  const h = clamp(Math.max(ay, by), height) - y;
  return w >= MIN_CROP && h >= MIN_CROP ? { x, y, width: w, height: h } : null;
}

// 확대·이동 값을 한도 안으로: 사진이 화면(stage)보다 작은 방향은 가운데, 크면 끝이 화면 안으로 들어오지 않게
export function clampView({ zoom, x, y }, size, stage) {
  const z = Math.min(MAX_ZOOM, Math.max(1, zoom));
  const limit = (v, len, room) => { const max = z === 1 ? 0 : Math.max(0, (len * z - room) / 2); return Math.min(max, Math.max(-max, v)); };
  return { zoom: z, x: limit(x, size.width, stage.width), y: limit(y, size.height, stage.height) };
}

// 손가락 아래의 사진 자리가 그대로 따라오게 (from·to는 화면 가운데를 0으로 한 좌표)
export function zoomView(view, from, to, factor) {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom * factor));
  return { zoom, x: to[0] - ((from[0] - view.x) / view.zoom) * zoom, y: to[1] - ((from[1] - view.y) / view.zoom) * zoom };
}

// EXIF 조각의 작은 미리보기(썸네일)는 고치기 전 모습이라 연결을 끊고 그림 자료도 0으로 지운다 (잘라 낸 곳이 남지 않게)
export function unlinkExifThumbnail(segment) {
  const tiff = segment.subarray(10);
  if (tiff.length < 8) return segment;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const little = tiff[0] === 0x49;
  const ifd0 = view.getUint32(4, little);
  if (ifd0 + 2 > tiff.length) return segment;
  const next = ifd0 + 2 + view.getUint16(ifd0, little) * 12;
  if (next + 4 > tiff.length) return segment;
  const ifd1 = view.getUint32(next, little);
  view.setUint32(next, 0, little);
  if (!ifd1 || ifd1 + 2 > tiff.length) return segment;
  let at = 0;
  let size = 0;
  for (let i = 0, n = view.getUint16(ifd1, little); i < n; i++) {
    const entry = ifd1 + 2 + i * 12;
    if (entry + 12 > tiff.length) break;
    const tag = view.getUint16(entry, little);
    if (tag === 0x0201) at = view.getUint32(entry + 8, little);
    if (tag === 0x0202) size = view.getUint32(entry + 8, little);
  }
  if (at && size && at < tiff.length) tiff.fill(0, at, Math.min(tiff.length, at + size));
  return segment;
}

async function toJpeg(canvas, meta, space) {
  for (const quality of [0.9, ...IMAGE_RULES.retryQualities]) {
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) break;
    let bytes = new Uint8Array(await blob.arrayBuffer());
    if (meta) { try { bytes = applyImageMeta(bytes, meta, { outputSpace: space }); } catch { meta = null; } }
    if (bytes.length <= IMAGE_RULES.maxBytes) return new Blob([bytes], { type: 'image/jpeg' });
  }
  throw new Error('고친 사진을 저장하지 못했어요.');
}

// 수정 화면을 연다 → 저장하면 { blob, width, height }, 그만두면 null
export async function openImageDrawer({ src, fetchFn = globalThis.fetch }) {
  let original;
  try {
    const res = await fetchFn(src);
    if (!res.ok) throw new Error();
    original = new Uint8Array(await res.arrayBuffer());
  } catch { throw new Error('사진을 받지 못했어요. 인터넷 연결을 확인해 주세요.'); }
  let meta = null;
  try {
    meta = readImageMeta(original);
    meta.trailer = new Uint8Array(0); // 파일 끝에 붙은 원본 장면(움직이는 사진 등)은 옮기지 않는다
    for (const s of meta.segments) if (s.kind === 'exif') unlinkExifThumbnail(s.bytes);
  } catch { meta = null; }
  const picture = await createImageBitmap(new Blob([original], { type: 'image/jpeg' }), { imageOrientation: 'from-image' });
  const space = pickCanvasSpace(meta?.iccClass, supportsP3Canvas());

  const box = document.createElement('div');
  box.className = 'jb-draw';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', '사진 수정');
  const button = (cls, attrs, text) => `<button type="button" class="${cls}" ${attrs}>${text}</button>`;
  box.innerHTML = `
    <div class="jb-draw-head">${button('btn', 'data-act="cancel"', '취소')}${button('btn', 'data-act="undo" disabled', '↶ 되돌리기')}${button('btn btn-primary', 'data-act="save" disabled', '저장')}</div>
    <div class="jb-draw-stage"><canvas></canvas></div>
    <div class="jb-draw-bar">
      <div role="group" aria-label="그리기 도구">${DRAW_TOOLS.map((t, i) => button('jb-draw-tool', `data-tool="${t.id}" aria-pressed="${i === 0}" aria-label="${t.label}"`, `<span aria-hidden="true">${t.icon}</span> ${t.label}`)).join('')}</div>
      <div role="group" aria-label="자르기·돌리기">${button('jb-draw-tool', 'data-tool="crop" aria-pressed="false" aria-label="자르기"', '<span aria-hidden="true">✂️</span> 자르기')}${button('jb-draw-width', 'data-turn="left" aria-label="왼쪽으로 90도 돌리기"', '⟲ 90°')}${button('jb-draw-width', 'data-turn="right" aria-label="오른쪽으로 90도 돌리기"', '⟳ 90°')}${button('jb-draw-width', 'data-turn="flip"', '⇋ 좌우 반전')}</div>
      <div class="jb-draw-crop" role="group" aria-label="자르기 확인" hidden><span>자를 곳을 끌어서 고르세요</span>${button('btn btn-primary', 'data-act="crop" disabled', '✂️ 확인 (잘라서 저장)')}</div>
      <div role="group" aria-label="색">${DRAW_COLORS.map(([c, n], i) => button('jb-draw-color', `data-color="${c}" aria-pressed="${i === 0}" aria-label="${n}" title="${n}" style="background:${c}"`, '')).join('')}</div>
      <div role="group" aria-label="굵기">${DRAW_WIDTHS.map(([n, w]) => button('jb-draw-width', `data-width="${w}" aria-pressed="${w === 2}"`, n)).join('')}</div>
    </div>`;
  const canvas = box.querySelector('canvas');
  canvas.width = picture.width;
  canvas.height = picture.height;
  const stage = box.querySelector('.jb-draw-stage');
  const options = space === 'display-p3' ? { colorSpace: space } : undefined;
  const ctx = canvas.getContext('2d', options);
  let base = picture; // 지금 바탕 (돌리면 새 canvas)
  let shapes = [];
  const undoStack = []; // 되돌리기: 바꾸기 전의 { base, shapes }
  let current = null;
  let crop = null; // 고른 자를 곳
  let anchor = null; // 자를 곳을 끄는 동안 고정된 모서리
  let tool = 'pen';
  let color = DRAW_COLORS[0][0];
  let step = 2;
  let view = { zoom: 1, x: 0, y: 0 };
  const pointers = new Map();
  let pinched = false; // 두 손가락을 썼으면 모두 뗄 때까지 그리지 않는다

  // 화면 1px이 사진 몇 화소인지
  const perPixel = () => canvas.width / (canvas.getBoundingClientRect().width || canvas.width);
  const paintImage = () => {
    ctx.drawImage(base, 0, 0);
    for (const s of shapes) drawShape(ctx, s);
    if (current) drawShape(ctx, current);
  };
  const paintCrop = () => {
    const { x, y, width, height } = crop;
    const unit = perPixel();
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.rect(x, y, width, height);
    ctx.fill('evenodd');
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2 * unit;
    ctx.strokeRect(x, y, width, height);
    ctx.fillStyle = '#fff';
    for (const [cx, cy] of [[x, y], [x + width, y], [x, y + height], [x + width, y + height]]) ctx.fillRect(cx - 6 * unit, cy - 6 * unit, 12 * unit, 12 * unit);
    ctx.restore();
  };
  const paint = () => {
    paintImage();
    if (crop) paintCrop();
    for (const act of ['undo', 'save']) box.querySelector(`[data-act="${act}"]`).disabled = !undoStack.length;
    box.querySelector('[data-act="crop"]').disabled = !crop;
  };
  const applyView = (next) => {
    view = clampView(next, { width: canvas.offsetWidth, height: canvas.offsetHeight }, { width: stage.clientWidth, height: stage.clientHeight });
    canvas.style.transform = view.zoom === 1 ? '' : `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
    if (crop) paint();
  };
  const show = () => {
    canvas.width = base.width;
    canvas.height = base.height;
    crop = null;
    current = null;
    applyView({ zoom: 1, x: 0, y: 0 });
    paint();
  };
  const remember = () => undoStack.push({ base, shapes: shapes.slice() });
  const copy = (kind, area) => {
    crop = null;
    paintImage();
    const turn = kind ? turnMatrix(kind, canvas.width, canvas.height) : { width: area.width, height: area.height, matrix: [1, 0, 0, 1, -area.x, -area.y] };
    const out = document.createElement('canvas');
    out.width = turn.width;
    out.height = turn.height;
    const o = out.getContext('2d', options);
    o.setTransform(...turn.matrix);
    o.drawImage(canvas, 0, 0);
    return out;
  };

  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) * canvas.width) / r.width, ((e.clientY - r.top) * canvas.height) / r.height];
  };
  const fromCenter = (x, y) => { const r = stage.getBoundingClientRect(); return [x - r.left - r.width / 2, y - r.top - r.height / 2]; };
  const pinch = () => {
    const [a, b] = [...pointers.values()];
    return { mid: fromCenter((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), distance: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 };
  };
  let lastPinch = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.button > 0) return;
    e.preventDefault();
    if (e.isPrimary) { pointers.clear(); pinched = false; }
    try { stage.setPointerCapture(e.pointerId); } catch { /* 이미 떼었으면 그대로 */ }
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      pinched = true;
      current = null;
      anchor = null;
      lastPinch = pinch();
      paint();
      return;
    }
    if (pinched || e.target !== canvas) return;
    const p = point(e);
    if (tool === 'crop') {
      // 모서리 가까이를 누르면 그 모서리를 옮긴다, 아니면 새로 고른다
      const near = 24 * perPixel();
      const corners = crop ? [0, 1].flatMap((i) => [0, 1].map((j) => [i, j])) : [];
      const hit = corners.find(([i, j]) => Math.hypot(p[0] - (crop.x + i * crop.width), p[1] - (crop.y + j * crop.height)) <= near);
      anchor = hit ? [crop.x + (1 - hit[0]) * crop.width, crop.y + (1 - hit[1]) * crop.height] : p;
    } else {
      // 확대해서 그리면 화면에서 같은 굵기로 보이게 선을 가늘게
      current = { tool, color, width: Math.max(2, Math.round(lineWidthFor(canvas.width, canvas.height, step) / view.zoom)), points: [p] };
    }
    paint();
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size >= 2) {
      const next = pinch();
      applyView(zoomView(view, lastPinch.mid, next.mid, next.distance / lastPinch.distance));
      lastPinch = next;
    } else if (anchor) {
      crop = cropRect(anchor, point(e), canvas.width, canvas.height);
      paint();
    } else if (current) {
      current.points.push(point(e));
      paint();
    }
  });
  const lift = (e, cancelled) => {
    if (!pointers.delete(e.pointerId)) return;
    if (anchor) { anchor = null; paint(); return; }
    if (!current) return;
    if (!cancelled) {
      current.points.push(point(e));
      const [[x0, y0]] = current.points;
      const moved = current.points.some(([x, y]) => Math.hypot(x - x0, y - y0) > current.width);
      if (current.tool === 'pen' || moved) { remember(); shapes.push(current); } // 도형은 살짝 누른 것은 버린다
    }
    current = null;
    paint();
  };
  stage.addEventListener('pointerup', (e) => lift(e, false));
  stage.addEventListener('pointercancel', (e) => lift(e, true));
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const at = fromCenter(e.clientX, e.clientY);
    applyView(zoomView(view, at, at, Math.exp(-e.deltaY / 300)));
  }, { passive: false });

  document.body.appendChild(box);
  document.documentElement.classList.add('jb-draw-on');
  show();

  return new Promise((resolve, reject) => {
    let pushed = false;
    let done = false;
    const finish = (value, error) => {
      if (done) return;
      done = true;
      window.removeEventListener('popstate', onPop);
      document.removeEventListener('keydown', onKey, true);
      box.remove();
      document.documentElement.classList.remove('jb-draw-on');
      picture.close?.();
      if (pushed && history.state?.jbDraw) history.back(); // 같은 주소라 화면은 다시 그려지지 않는다
      if (error) reject(error); else resolve(value);
    };
    const leave = () => { if (!undoStack.length || confirm('수정한 것을 버릴까요?')) finish(null); };
    const push = () => { try { history.pushState({ ...history.state, jbDraw: true }, '', location.href); pushed = true; } catch { /* 뒤로 가기만 안 된다 */ } };
    // 휴대폰 뒤로 가기: 글쓰기 화면은 두고 수정 화면만 닫는다
    const onPop = () => { pushed = false; if (!undoStack.length || confirm('수정한 것을 버릴까요?')) finish(null); else push(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leave(); } };
    push();
    window.addEventListener('popstate', onPop);
    document.addEventListener('keydown', onKey, true);
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const press = (key) => box.querySelectorAll(`[data-${key}]`).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      if (b.dataset.tool) {
        tool = b.dataset.tool;
        press('tool');
        const cropping = tool === 'crop';
        box.querySelector('.jb-draw-crop').hidden = !cropping;
        for (const label of ['색', '굵기']) box.querySelector(`[aria-label="${label}"]`).hidden = cropping;
        crop = null;
        paint();
      } else if (b.dataset.turn) { const next = copy(b.dataset.turn); remember(); base = next; shapes = []; show(); }
      else if (b.dataset.color) { color = b.dataset.color; press('color'); }
      else if (b.dataset.width) { step = Number(b.dataset.width); press('width'); }
      else if (b.dataset.act === 'undo') { const last = undoStack.pop(); if (last) { ({ base, shapes } = last); show(); } }
      else if (b.dataset.act === 'cancel') leave();
      else if (b.dataset.act === 'save' || b.dataset.act === 'crop') {
        const area = b.dataset.act === 'crop' ? crop : null;
        if (b.dataset.act === 'crop' && !area) return;
        b.disabled = true;
        try {
          let out = canvas;
          let info = meta;
          if (area) {
            out = copy(null, area);
            // 잘라 낸 곳이 남을 수 있는 정보(XMP 미리보기 등)는 옮기지 않고 촬영 정보(EXIF)와 색 프로필만 남긴다
            if (meta) info = { ...meta, segments: meta.segments.filter((x) => x.kind === 'exif'), iccAt: 0 };
          } else { crop = null; paintImage(); }
          finish({ blob: await toJpeg(out, info, space), width: out.width, height: out.height });
        } catch (err) { finish(null, err); }
      }
    });
  });
}
