// 사진에 그리기 (2027-01-01 사용자 요청): 편집기 사진의 ⚙️ → 밑줄·네모·동그라미·손그림·색 → 저장하면 그린 사진을 새로 올린다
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

// EXIF 조각의 작은 미리보기(썸네일)는 그리기 전 모습이라 연결을 끊는다 (IFD0 다음 위치를 0으로)
export function unlinkExifThumbnail(segment) {
  const tiff = segment.subarray(10);
  if (tiff.length < 8) return segment;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const little = tiff[0] === 0x49;
  const ifd0 = view.getUint32(4, little);
  if (ifd0 + 2 > tiff.length) return segment;
  const next = ifd0 + 2 + view.getUint16(ifd0, little) * 12;
  if (next + 4 <= tiff.length) view.setUint32(next, 0, little);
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
  throw new Error('그린 사진을 저장하지 못했어요.');
}

// 그리기 화면을 연다 → 저장하면 { blob, width, height }, 그만두면 null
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
  box.setAttribute('aria-label', '사진에 그리기');
  const button = (cls, attrs, text) => `<button type="button" class="${cls}" ${attrs}>${text}</button>`;
  box.innerHTML = `
    <div class="jb-draw-head">${button('btn', 'data-act="cancel"', '취소')}${button('btn', 'data-act="undo" disabled', '↶ 되돌리기')}${button('btn btn-primary', 'data-act="save" disabled', '저장')}</div>
    <div class="jb-draw-stage"><canvas></canvas></div>
    <div class="jb-draw-bar">
      <div role="group" aria-label="그리기 도구">${DRAW_TOOLS.map((t, i) => button('jb-draw-tool', `data-tool="${t.id}" aria-pressed="${i === 0}" aria-label="${t.label}"`, `<span aria-hidden="true">${t.icon}</span> ${t.label}`)).join('')}</div>
      <div role="group" aria-label="색">${DRAW_COLORS.map(([c, n], i) => button('jb-draw-color', `data-color="${c}" aria-pressed="${i === 0}" aria-label="${n}" title="${n}" style="background:${c}"`, '')).join('')}</div>
      <div role="group" aria-label="굵기">${DRAW_WIDTHS.map(([n, w]) => button('jb-draw-width', `data-width="${w}" aria-pressed="${w === 2}"`, n)).join('')}</div>
    </div>`;
  const canvas = box.querySelector('canvas');
  canvas.width = picture.width;
  canvas.height = picture.height;
  const ctx = canvas.getContext('2d', space === 'display-p3' ? { colorSpace: space } : undefined);
  const shapes = [];
  let current = null;
  let tool = 'pen';
  let color = DRAW_COLORS[0][0];
  let step = 2;
  const paint = () => {
    ctx.drawImage(picture, 0, 0);
    for (const s of shapes) drawShape(ctx, s);
    if (current) drawShape(ctx, current);
    for (const act of ['undo', 'save']) box.querySelector(`[data-act="${act}"]`).disabled = !shapes.length;
  };
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return [((e.clientX - r.left) * canvas.width) / r.width, ((e.clientY - r.top) * canvas.height) / r.height];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button > 0) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    current = { tool, color, width: lineWidthFor(canvas.width, canvas.height, step), points: [point(e)] };
    paint();
  });
  canvas.addEventListener('pointermove', (e) => { if (current && e.isPrimary) { current.points.push(point(e)); paint(); } });
  canvas.addEventListener('pointerup', (e) => {
    if (!current || !e.isPrimary) return;
    current.points.push(point(e));
    const [[x0, y0]] = current.points;
    const moved = current.points.some(([x, y]) => Math.hypot(x - x0, y - y0) > current.width);
    if (current.tool === 'pen' || moved) shapes.push(current); // 도형은 살짝 누른 것은 버린다
    current = null;
    paint();
  });
  canvas.addEventListener('pointercancel', () => { current = null; paint(); });

  document.body.appendChild(box);
  document.documentElement.classList.add('jb-draw-on');
  paint();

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
    const leave = () => { if (!shapes.length || confirm('그린 것을 버릴까요?')) finish(null); };
    const push = () => { try { history.pushState({ ...history.state, jbDraw: true }, '', location.href); pushed = true; } catch { /* 뒤로 가기만 안 된다 */ } };
    // 휴대폰 뒤로 가기: 글쓰기 화면은 두고 그리기 화면만 닫는다
    const onPop = () => { pushed = false; if (!shapes.length || confirm('그린 것을 버릴까요?')) finish(null); else push(); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leave(); } };
    push();
    window.addEventListener('popstate', onPop);
    document.addEventListener('keydown', onKey, true);
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const press = (key) => box.querySelectorAll(`[data-${key}]`).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      if (b.dataset.tool) { tool = b.dataset.tool; press('tool'); }
      else if (b.dataset.color) { color = b.dataset.color; press('color'); }
      else if (b.dataset.width) { step = Number(b.dataset.width); press('width'); }
      else if (b.dataset.act === 'undo') { shapes.pop(); paint(); }
      else if (b.dataset.act === 'cancel') leave();
      else if (b.dataset.act === 'save') {
        b.disabled = true;
        try { finish({ blob: await toJpeg(canvas, meta, space), width: canvas.width, height: canvas.height }); } catch (err) { finish(null, err); }
      }
    });
  });
}
