// 사진 줄이기 (브라우저 전용: canvas 사용) + 메타 정보 다시 넣기
// 흐름 (docs/01.editor-review/editor-plan.md 5장): 원본 읽기 → 메타 정보 떼어 두기 → canvas로 줄여 새 JPEG → 메타 정보 다시 넣기
// 메타 정보를 다루는 순수 함수는 jpeg-meta.js에 있다 (테스트는 tests/jpeg-meta.test.js)
import { readImageMeta, applyImageMeta, pickCanvasSpace, detectImageType } from './jpeg-meta.js';

export const IMAGE_RULES = {
  maxSide: 1600, // 긴 쪽을 이 크기까지 줄인다 (작은 사진은 키우지 않는다)
  quality: 0.85, // JPEG 원본을 다시 만들 때의 품질
  qualityFlat: 0.9, // PNG·WebP·GIF(화면 갈무리·그림)는 글자 번짐이 덜하게 조금 높인다
  retryQualities: [0.75, 0.6], // 결과가 maxBytes를 넘으면 차례로 낮춰 다시 만든다
  maxBytes: 3 * 1024 * 1024, // 올릴 수 있는 최대 크기 (버킷 설정·api.js LIMITS.imageBytes와 같게)
  maxInputBytes: 60 * 1024 * 1024, // 이보다 큰 원본은 읽지 않는다
  firstStepSide: 4096, // 아주 큰 사진(예: 4800만 화소)은 먼저 이 크기로 줄인다 (iOS canvas 넓이 한도 약 1677만 화소 안쪽)
  accept: 'image/jpeg,image/png,image/webp,image/gif', // 사진 고르기 창에 보이는 형식 (아이폰은 HEIC를 JPEG로 바꿔서 넘겨준다)
};

// 2x1 크기, 방향 값 6(오른쪽으로 90도)인 아주 작은 사진 (형식마다 하나). 브라우저가 방향 값을 알아서 적용하면 1x2로 읽힌다
// 형식마다 따로 확인하는 이유: 브라우저가 JPEG는 세워 주면서 다른 형식은 안 세워 주는 경우가 있다
//   (크롬 158: JPEG·PNG는 세워 주고 WebP는 안 세워 준다 → WebP는 직접 세워야 한다. 안 그러면 누운 채로 방향 값만 1이 된다)
const ORIENT_PROBES = {
  jpeg: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAABAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDFoooryz7w/9k=',
  png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAGmVYSWZNTQAqAAAACAABARIAAwAAAAEABgAAAAAAANZnS2kAAAAPSURBVHheY2xoaGBgYAAAB44BgsYCqfoAAAAASUVORK5CYII=',
  webp: 'data:image/webp;base64,UklGRlIAAABXRUJQVlA4WAoAAAAIAAAAAQAAAAAAVlA4TBEAAAAvAQAAAAdQwAIWsP+BiOh/AABFWElGGgAAAE1NACoAAAAIAAEBEgADAAAAAQAGAAAAAAAA',
};

const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('사진을 읽지 못했어요. 파일이 손상됐거나 지원하지 않는 형식이에요.'));
    img.src = url;
  });
}

// 이 브라우저가 그 형식의 사진을 <img>로 풀 때 EXIF 방향 값을 알아서 적용하는지
// type: 'jpeg' | 'png' | 'webp' (방향 값이 없는 형식은 확인할 것이 없으므로 true)
const autoOrientPromises = new Map();
export function browserAutoOrients(type = 'jpeg') {
  const probe = ORIENT_PROBES[type];
  if (!probe) return Promise.resolve(true);
  if (!autoOrientPromises.has(type)) {
    autoOrientPromises.set(type, loadImage(probe).then((img) => img.naturalWidth === 1 && img.naturalHeight === 2).catch(() => true));
  }
  return autoOrientPromises.get(type);
}

// 이 브라우저가 Display P3 색 공간 canvas를 만들 수 있는지
let p3Cache;
export function supportsP3Canvas() {
  if (p3Cache === undefined) {
    try {
      const ctx = document.createElement('canvas').getContext('2d', { colorSpace: 'display-p3' });
      p3Cache = ctx?.getContextAttributes?.().colorSpace === 'display-p3';
    } catch {
      p3Cache = false;
    }
  }
  return p3Cache;
}

function makeCanvas(width, height, colorSpace) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', colorSpace === 'display-p3' ? { colorSpace } : undefined);
  if (!ctx) throw new Error('사진을 줄이지 못했어요. (이 기기에서 처리할 수 없는 크기)');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

// 방향 값(1~8)에 맞춰 그림을 바로 세우는 변환 (브라우저가 알아서 적용하지 않을 때만 쓴다)
function applyOrientation(ctx, orientation, w, h) {
  switch (orientation) {
    case 2: ctx.transform(-1, 0, 0, 1, w, 0); break;
    case 3: ctx.transform(-1, 0, 0, -1, w, h); break;
    case 4: ctx.transform(1, 0, 0, -1, 0, h); break;
    case 5: ctx.transform(0, 1, 1, 0, 0, 0); break;
    case 6: ctx.transform(0, 1, -1, 0, w, 0); break;
    case 7: ctx.transform(0, -1, -1, 0, w, h); break;
    case 8: ctx.transform(0, -1, 1, 0, 0, h); break;
    default: break;
  }
}

function canvasToJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error('사진을 JPEG로 만들지 못했어요.'));
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, 'image/jpeg', quality);
  });
}

// 줄일 크기 계산: 긴 쪽이 maxSide를 넘을 때만 비율을 지켜 줄인다
export function targetSize(width, height, maxSide = IMAGE_RULES.maxSide) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

// 단계적으로 줄일 크기 목록 (큰 사진을 한 번에 확 줄이면 계단 무늬가 생기고, 아주 큰 canvas는 휴대폰에서 못 만든다)
// 첫 단계는 firstStepSide 이하, 그 뒤로는 절반씩, 마지막이 목표 크기
export function resizeSteps(width, height, target, firstStepSide = IMAGE_RULES.firstStepSide) {
  const steps = [];
  let w = width;
  let h = height;
  const first = targetSize(w, h, Math.max(firstStepSide, Math.max(target.width, target.height)));
  if (first.width < w) { w = first.width; h = first.height; steps.push({ width: w, height: h }); }
  while (w > target.width * 2 && h > target.height * 2) {
    w = Math.ceil(w / 2);
    h = Math.ceil(h / 2);
    steps.push({ width: w, height: h });
  }
  if (!steps.length || steps[steps.length - 1].width !== target.width || steps[steps.length - 1].height !== target.height) {
    steps.push({ width: target.width, height: target.height });
  }
  return steps;
}

// 사진 파일 하나를 올릴 수 있는 JPEG로 만든다
// 돌려주는 값: { blob, width, height, bytes, report }  (report: 메타 정보를 무엇을 넣고 뺐는지)
export async function prepareImage(file, rules = IMAGE_RULES) {
  if (!file || !file.size) throw new Error('사진 파일이 비어 있어요.');
  if (file.size > rules.maxInputBytes) throw new Error('사진 파일이 너무 커요. (60MB까지)');
  const original = new Uint8Array(await file.arrayBuffer());
  const type = detectImageType(original);
  if (type === 'heic') throw new Error('HEIC·AVIF 사진은 아직 올릴 수 없어요. JPEG로 바꿔서 올려 주세요.');
  if (!MIME[type]) throw new Error('올릴 수 없는 형식이에요. JPEG·PNG·WebP·GIF 사진만 올릴 수 있어요.');

  // 1) 원본에서 메타 정보 떼어 두기 (읽다가 문제가 생겨도 사진 자체는 올릴 수 있게, 그때는 메타 정보 없이 간다)
  let meta;
  try {
    meta = readImageMeta(original);
  } catch (err) {
    meta = { type, segments: [], icc: null, iccClass: null, iccAt: 0, trailer: new Uint8Array(0), orientation: null, report: { metaError: String(err?.message ?? err) } };
  }

  // 2) 원본 그림 풀기
  const url = URL.createObjectURL(new Blob([original], { type: MIME[type] }));
  try {
    const img = await loadImage(url);
    const autoOrient = await browserAutoOrients(type);
    const manual = !autoOrient && meta.orientation > 1 ? meta.orientation : 1; // 브라우저가 안 세워 주면 직접 세운다
    const swap = manual >= 5;
    const srcW = img.naturalWidth;
    const srcH = img.naturalHeight;
    if (!srcW || !srcH) throw new Error('사진을 읽지 못했어요.');
    const uprightW = swap ? srcH : srcW;
    const uprightH = swap ? srcW : srcH;
    const target = targetSize(uprightW, uprightH, rules.maxSide);
    const space = pickCanvasSpace(meta.iccClass, supportsP3Canvas());

    // 3) 단계적으로 줄이기
    const steps = resizeSteps(uprightW, uprightH, target, rules.firstStepSide);
    let source = img;
    let last = null;
    steps.forEach((size, index) => {
      const { canvas, ctx } = makeCanvas(size.width, size.height, space);
      if (index === 0) {
        if (type !== 'jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size.width, size.height); } // 투명한 곳은 흰색으로
        ctx.save();
        ctx.scale(size.width / uprightW, size.height / uprightH);
        applyOrientation(ctx, manual, uprightW, uprightH);
        ctx.drawImage(img, 0, 0, srcW, srcH);
        ctx.restore();
        // 휴대폰에서 아주 큰 사진을 못 그리면 빈 그림이 된다 → 가운데 점이 투명하면 실패로 본다
        if (type === 'jpeg' && ctx.getImageData(size.width >> 1, size.height >> 1, 1, 1).data[3] === 0) {
          throw new Error('사진이 너무 커서 이 기기에서는 줄일 수 없어요. 더 작은 사진으로 올려 주세요.');
        }
      } else {
        ctx.drawImage(source, 0, 0, size.width, size.height);
      }
      if (last) { last.width = 0; last.height = 0; } // 앞 단계 canvas 메모리 바로 돌려주기
      source = canvas;
      last = canvas;
    });

    // 4) JPEG로 만들고 메타 정보 다시 넣기 (너무 크면 품질을 낮춰 다시)
    const qualities = [type === 'jpeg' ? rules.quality : rules.qualityFlat, ...rules.retryQualities];
    let out = null;
    for (const quality of qualities) {
      const resized = await canvasToJpeg(last, quality);
      out = applyImageMeta(resized, meta, { outputSpace: space });
      if (out.length <= rules.maxBytes) break;
    }
    last.width = 0;
    last.height = 0;
    if (out.length > rules.maxBytes) throw new Error('사진을 줄여도 너무 커요. 다른 사진으로 올려 주세요.');
    return {
      blob: new Blob([out], { type: 'image/jpeg' }),
      width: target.width,
      height: target.height,
      bytes: out.length,
      report: { ...meta.report, type, colorSpace: space, originalBytes: original.length, originalSize: [uprightW, uprightH] },
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}
