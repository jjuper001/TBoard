// 사진 메타 정보 유지 (순수 함수 — DOM·네트워크를 쓰지 않는다. 테스트에서도 그대로 import)
//
// 하는 일 (사용자 결정 2026-12-01, docs/01.editor-review/editor-plan.md 5장)
//   원본 사진을 줄이면(canvas) 메타 정보가 모두 빠진다. 그래서
//   1) 원본 JPEG에서 메타 정보 조각(APP0~APP15, COM)과 파일 끝(EOI 뒤)에 붙은 정보를 "바이트 그대로" 떼어 두고
//   2) 줄인 JPEG의 화상 자료(DQT·SOF·DHT·SOS…EOI) 앞뒤에 다시 끼워 넣는다
//   EXIF(GPS·기기·MakerNote 포함)·XMP·ICC·IPTC·제조사 조각을 해석하지 않고 통째로 옮기므로
//   아이폰은 아이폰 형식 그대로, 안드로이드는 안드로이드 형식 그대로 남는다.
//
// 그대로 둘 수 없어서 바꾸거나 빼는 것 (이유는 각 함수 주석)
//   - Orientation(방향) → 1  : 브라우저가 줄일 때 이미 바로 세워 그린다 (EXIF IFD0. XMP tiff:Orientation은 EXIF 값과 같을 때만)
//   - APP14 "Adobe"          : 메타 정보가 아니라 원본 화상의 부호화 방식 설명. 줄인 화상에 붙이면 색이 깨진다
//   - APP2 "MPF", ISO 21496-1: 파일 끝의 부가 이미지(HDR 게인맵·깊이) 위치표. 부가 이미지를 빼므로 같이 뺀다
//   - 파일 끝 부가 자료        : 부가 이미지(JPEG), 모션 포토 동영상(MP4), 큰 삼성 부가 자료(동영상·깊이)는 뺀다
//   - 아주 큰 확장 XMP         : 깊이 지도 같은 원본 크기 자료가 들어 있는 경우(512KB 초과)
//   - ICC 색 프로필            : 줄인 화상의 실제 색 공간과 같을 때만 원본 것을 넣는다 (다르면 색이 틀어진다)
//                               "같다" = 원색과 밝기 곡선이 모두 sRGB 또는 Display P3와 같다 (classifyIcc)

const MAX_TRAILER_ITEM = 64 * 1024; // 파일 끝 정보 한 덩어리가 이보다 크면 동영상·깊이 같은 부가 자료로 보고 뺀다
const MAX_EXT_XMP = 512 * 1024; // 확장 XMP 전체가 이보다 크면 뺀다

const XMP_ID = 'http://ns.adobe.com/xap/1.0/\0';
const XMP_EXT_ID = 'http://ns.adobe.com/xmp/extension/\0';
const ICC_ID = 'ICC_PROFILE\0';

// ── 바이트 도우미 ───────────────────────────────────────
function toBytes(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  throw new Error('바이트 자료가 아닙니다.');
}

function concat(parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

function asciiBytes(text) {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

function startsWith(bytes, offset, text) {
  if (offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++) if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  return true;
}

function indexOfAscii(bytes, text, from = 0) {
  const first = text.charCodeAt(0);
  const last = bytes.length - text.length;
  for (let i = bytes.indexOf(first, from); i !== -1 && i <= last; i = bytes.indexOf(first, i + 1)) {
    if (startsWith(bytes, i, text)) return i;
  }
  return -1;
}

const u16be = (b, o) => (b[o] << 8) | b[o + 1];
const u32be = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u32le = (b, o) => ((b[o + 3] << 24) | (b[o + 2] << 16) | (b[o + 1] << 8) | b[o]) >>> 0;
const u16le = (b, o) => (b[o + 1] << 8) | b[o];

function putU32le(value) {
  return new Uint8Array([value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]);
}

// ── 형식 판별 ───────────────────────────────────────────
// 돌려주는 값: 'jpeg' | 'png' | 'webp' | 'gif' | 'heic' | 'unknown'
export function detectImageType(data) {
  const b = toBytes(data);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b.length >= 8 && b[0] === 0x89 && startsWith(b, 1, 'PNG\r\n\x1a\n')) return 'png';
  if (b.length >= 12 && startsWith(b, 0, 'RIFF') && startsWith(b, 8, 'WEBP')) return 'webp';
  if (b.length >= 6 && (startsWith(b, 0, 'GIF87a') || startsWith(b, 0, 'GIF89a'))) return 'gif';
  if (b.length >= 12 && startsWith(b, 4, 'ftyp') && /^(heic|heix|hevc|hevx|mif1|msf1|heim|heis|avif)/.test(String.fromCharCode(...b.subarray(8, 12)))) return 'heic';
  return 'unknown';
}

// ── JPEG 구조 읽기 ──────────────────────────────────────
// 돌려주는 값
//   header : SOS 앞의 조각들 [{ marker, start, end, kind }]  (start~end는 표시 2바이트 + 길이 + 내용 전체)
//   sosStart : 첫 SOS 표시의 위치 (화상 자료의 시작)
//   imageEnd : 첫 EOI(FFD9) 바로 뒤 위치. 그 뒤는 "파일 끝에 붙은 정보"
// lenient: 원본처럼 "조금 깨졌을 수도 있는" 파일을 읽을 때 켠다. 구조가 어긋난 곳에서 오류를 내는 대신
//          거기까지 읽은 조각만 돌려준다 (broken: true). 화상 자료를 못 찾으면 sosStart는 -1
export function parseJpeg(data, { lenient = false } = {}) {
  const b = toBytes(data);
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) throw new Error('JPEG 파일이 아닙니다.');
  const header = [];
  let pos = 2;
  let sosStart = -1;
  let broken = false;
  while (pos + 3 < b.length) {
    if (b[pos] !== 0xff) {
      // 조각 사이에 군더더기 바이트가 끼어 있다. 브라우저(libjpeg)는 다음 표시(FF)까지 건너뛰고 그림을 푼다
      // → 원본을 읽을 때(lenient)는 똑같이 건너뛰어 그 뒤의 메타 조각도 살린다 (여기서 멈추면 뒤의 EXIF·XMP가 조용히 빠진다)
      broken = true;
      if (!lenient) break;
      const next = b.indexOf(0xff, pos);
      if (next === -1) break;
      pos = next;
      continue;
    }
    const marker = b[pos + 1];
    if (marker === 0xff) { pos += 1; continue; } // 채움 바이트
    if (marker === 0xda) { sosStart = pos; break; }
    if (marker === 0xd9) break; // 화상 없이 끝난 파일
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { pos += 2; continue; } // 길이가 없는 표시
    const length = u16be(b, pos + 2);
    const end = pos + 2 + length;
    if (length < 2 || end > b.length) { broken = true; break; }
    header.push({ marker, start: pos, end, kind: segmentKind(b, marker, pos, end) });
    pos = end;
  }
  if (sosStart === -1) {
    if (!lenient) throw new Error(broken ? 'JPEG 구조를 읽을 수 없습니다.' : 'JPEG 화상 자료를 찾을 수 없습니다.');
    return { header, sosStart: -1, imageEnd: b.length, broken: true };
  }

  // 화상 자료를 따라가며 첫 EOI를 찾는다 (FF00은 자료, FFD0~D7은 다시 시작 표시, 그 밖은 길이가 있는 조각)
  // EOI가 없으면(잘린 파일) 파일 끝까지를 화상 자료로 본다 → 파일 끝 정보는 없는 것으로 친다
  let p = sosStart;
  let imageEnd = b.length;
  let ended = false;
  while (p + 1 < b.length) {
    p = b.indexOf(0xff, p);
    if (p === -1 || p + 1 >= b.length) break;
    const m = b[p + 1];
    if (m === 0x00 || (m >= 0xd0 && m <= 0xd7) || m === 0x01) { p += 2; continue; }
    if (m === 0xff) { p += 1; continue; }
    if (m === 0xd9) { imageEnd = p + 2; ended = true; break; }
    if (p + 3 >= b.length) break;
    p += 2 + u16be(b, p + 2); // SOS·DHT·DQT·DNL 등
  }
  return { header, sosStart, imageEnd, broken: broken || !ended };
}

function segmentKind(b, marker, start, end) {
  const body = start + 4;
  if (marker === 0xfe) return 'com';
  if (marker < 0xe0 || marker > 0xef) return 'codec'; // DQT·SOF·DHT·DRI 등 화상 부호화에 쓰는 조각
  if (marker === 0xe0 && startsWith(b, body, 'JFIF\0')) return 'jfif';
  if (marker === 0xe0 && startsWith(b, body, 'JFXX\0')) return 'jfxx';
  if (marker === 0xe1 && startsWith(b, body, 'Exif\0\0')) return 'exif';
  if (marker === 0xe1 && startsWith(b, body, XMP_ID)) return 'xmp';
  if (marker === 0xe1 && startsWith(b, body, XMP_EXT_ID)) return 'xmp-ext';
  if (marker === 0xe2 && startsWith(b, body, ICC_ID)) return 'icc';
  if (marker === 0xe2 && startsWith(b, body, 'MPF\0')) return 'mpf';
  if (marker === 0xe2 && startsWith(b, body, 'urn:iso:std:iso:ts:21496:-1\0')) return 'gainmap';
  if (marker === 0xee && startsWith(b, body, 'Adobe') && end - start >= 16) return 'adobe';
  return `app${marker - 0xe0}`;
}

// 줄인 사진의 크기 확인용 (SOF 조각에서 읽는다)
export function jpegSize(data) {
  const b = toBytes(data);
  const { header } = parseJpeg(b);
  const sof = header.find((s) => s.marker >= 0xc0 && s.marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(s.marker));
  if (!sof) return null;
  return { width: u16be(b, sof.start + 7), height: u16be(b, sof.start + 5), components: b[sof.start + 9] };
}

// ── EXIF (TIFF) 값 고치기 ───────────────────────────────
// tiff: TIFF 머리("II*\0" 또는 "MM\0*")부터 시작하는 바이트 (그 자리에서 고친다)
// SHORT(2바이트) 값 하나짜리 태그만 고친다. 길이는 바뀌지 않으므로 MakerNote 등 안쪽 위치 값이 그대로 맞는다
// 돌려주는 값: { orientation: 고치기 전 방향 값 | null, colorSpace: 고치기 전 색 공간 값 | null }
function patchTiff(tiff, { orientation, colorSpace } = {}) {
  const found = { orientation: null, colorSpace: null };
  if (tiff.length < 8) return found;
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  const big = tiff[0] === 0x4d && tiff[1] === 0x4d;
  if (!little && !big) return found;
  const r16 = (o) => (little ? u16le(tiff, o) : u16be(tiff, o));
  const r32 = (o) => (little ? u32le(tiff, o) : u32be(tiff, o));
  const w16 = (o, v) => {
    if (little) { tiff[o] = v & 0xff; tiff[o + 1] = v >> 8; } else { tiff[o] = v >> 8; tiff[o + 1] = v & 0xff; }
  };
  if (r16(2) !== 42) return found;

  // IFD 하나를 훑어 태그 → 항목 위치를 돌려준다
  const walk = (offset) => {
    const entries = new Map();
    if (!offset || offset + 2 > tiff.length) return entries;
    const count = r16(offset);
    for (let i = 0; i < count; i++) {
      const e = offset + 2 + i * 12;
      if (e + 12 > tiff.length) break;
      entries.set(r16(e), e);
    }
    return entries;
  };
  const shortValue = (e) => (r16(e + 2) === 3 && r32(e + 4) === 1 ? r16(e + 8) : null);

  const ifd0 = walk(r32(4));
  const orient = ifd0.get(0x0112);
  if (orient !== undefined) {
    found.orientation = shortValue(orient);
    if (found.orientation !== null && orientation !== undefined) w16(orient + 8, orientation);
  }
  const exifPointer = ifd0.get(0x8769);
  if (exifPointer !== undefined) {
    const cs = walk(r32(exifPointer + 8)).get(0xa001);
    if (cs !== undefined) {
      found.colorSpace = shortValue(cs);
      if (found.colorSpace !== null && colorSpace !== undefined) w16(cs + 8, colorSpace);
    }
  }
  return found;
}

// XMP 안의 tiff:Orientation 값(한 자리 숫자)을 '1'로 바꾼다. 길이는 바뀌지 않는다
// 두 가지 표기를 모두 본다: tiff:Orientation="6"  /  <tiff:Orientation>6</tiff:Orientation>
// from: EXIF에 적혀 있던 방향 값. XMP 값이 이것과 같을 때만 바꾼다.
//   브라우저는 EXIF 방향 값만 보고 그림을 세운다 → 우리가 세운 만큼(EXIF 값)만 XMP도 맞춘다.
//   EXIF에 방향이 없거나 XMP 값이 EXIF와 다르면 손대지 않는다 (그래야 XMP를 보는 프로그램에서 원본과 똑같이 보인다)
function patchXmpOrientation(seg, from) {
  let changed = false;
  if (!(from >= 2 && from <= 8)) return changed;
  for (let i = indexOfAscii(seg, 'tiff:Orientation'); i !== -1; i = indexOfAscii(seg, 'tiff:Orientation', i + 1)) {
    let p = i + 'tiff:Orientation'.length;
    if (seg[p] === 0x3d) p += 2; // ="
    else if (seg[p] === 0x3e) p += 1; // >
    else continue;
    if (seg[p] === 0x30 + from && [0x22, 0x27, 0x3c].includes(seg[p + 1])) { seg[p] = 0x31; changed = true; }
  }
  return changed;
}

// ── ICC 색 프로필 ───────────────────────────────────────
// 원색(rXYZ·gXYZ·bXYZ)으로 어떤 색 공간인지 가린다
// 돌려주는 값: 'srgb' | 'display-p3' | 'other'
const PRIMARIES = {
  srgb: [[0.4361, 0.2225, 0.0139], [0.3851, 0.7169, 0.0971], [0.1431, 0.0606, 0.7141]],
  'display-p3': [[0.5151, 0.2412, -0.0011], [0.2919, 0.6922, 0.0419], [0.1572, 0.0666, 0.7841]],
};
export function classifyIcc(profile) {
  const b = toBytes(profile);
  if (b.length < 132 || !startsWith(b, 16, 'RGB ')) return 'other';
  const count = u32be(b, 128);
  const xyz = {};
  const curves = {};
  for (let i = 0; i < count; i++) {
    const e = 132 + i * 12;
    if (e + 12 > b.length) break;
    const sig = String.fromCharCode(b[e], b[e + 1], b[e + 2], b[e + 3]);
    const off = u32be(b, e + 4);
    if (sig === 'rTRC' || sig === 'gTRC' || sig === 'bTRC') { curves[sig] = curveLooksSrgb(b, off, u32be(b, e + 8)); continue; }
    if (sig !== 'rXYZ' && sig !== 'gXYZ' && sig !== 'bXYZ') continue;
    if (off + 20 > b.length || !startsWith(b, off, 'XYZ ')) continue;
    xyz[sig] = [0, 1, 2].map((k) => (u32be(b, off + 8 + k * 4) | 0) / 65536);
  }
  if (!xyz.rXYZ || !xyz.gXYZ || !xyz.bXYZ) return 'other';
  // 원색이 같아도 밝기 곡선이 다르면(선형, 감마 1.8 등) 같은 색 공간이 아니다.
  // 브라우저는 화소를 sRGB 곡선으로 바꿔 그리므로, 그런 프로필을 그대로 붙이면 밝기가 틀어진다
  if (!curves.rTRC || !curves.gTRC || !curves.bTRC) return 'other';
  const got = [xyz.rXYZ, xyz.gXYZ, xyz.bXYZ];
  for (const [name, ref] of Object.entries(PRIMARIES)) {
    const close = ref.every((row, r) => row.every((v, c) => Math.abs(v - got[r][c]) < 0.01));
    if (close) return name;
  }
  return 'other';
}

// 색 프로필의 밝기 곡선(rTRC·gTRC·bTRC 태그 하나)이 sRGB 곡선과 같은 모양인지 본다
// (sRGB와 Display P3는 같은 곡선을 쓴다. 흔한 "감마 2.2" 프로필도 같은 것으로 본다 — 차이가 눈에 띄지 않는다)
// 세 점(0.25, 0.5, 0.75)에서 곡선 값을 구해 sRGB 값과 0.03 안쪽이면 같다고 본다 → 선형·감마 1.8·2.6 등은 걸러진다
const SRGB_POINTS = [[0.25, 0.0509], [0.5, 0.214], [0.75, 0.5225]];
function curveLooksSrgb(b, off, size) {
  if (!off || off + 12 > b.length) return false;
  const end = Math.min(b.length, off + size);
  let fn = null;
  if (startsWith(b, off, 'curv')) {
    const n = u32be(b, off + 8);
    if (n === 0) fn = (x) => x; // 값이 없으면 선형
    else if (n === 1) { const g = u16be(b, off + 12) / 256; fn = (x) => x ** g; } else if (off + 12 + n * 2 <= end) {
      fn = (x) => {
        const at = x * (n - 1);
        const i = Math.min(n - 2, Math.floor(at));
        const lo = u16be(b, off + 12 + i * 2);
        const hi = u16be(b, off + 12 + (i + 1) * 2);
        return (lo + (hi - lo) * (at - i)) / 65535;
      };
    }
  } else if (startsWith(b, off, 'para')) {
    const kind = u16be(b, off + 8);
    const need = [1, 3, 4, 5, 7][kind];
    if (need === undefined || off + 12 + need * 4 > end) return false;
    const [g, a = 1, bb = 0, c = 0, d = 0, e = 0, f = 0] = Array.from({ length: need }, (_, k) => (u32be(b, off + 12 + k * 4) | 0) / 65536);
    if (kind === 0) fn = (x) => x ** g;
    else if (kind === 1) fn = (x) => (x >= -bb / a ? (a * x + bb) ** g : 0);
    else if (kind === 2) fn = (x) => (x >= -bb / a ? (a * x + bb) ** g + c : c);
    else if (kind === 3) fn = (x) => (x >= d ? (a * x + bb) ** g : c * x);
    else fn = (x) => (x >= d ? (a * x + bb) ** g + e : c * x + f);
  }
  if (!fn) return false;
  return SRGB_POINTS.every(([x, y]) => Math.abs(fn(x) - y) < 0.03);
}

// JPEG의 APP2 ICC_PROFILE 조각들(여러 개로 나뉠 수 있음)을 순서대로 이어 프로필 하나로 만든다
function joinIcc(b, segments) {
  const parts = segments.filter((s) => s.kind === 'icc')
    .map((s) => ({ seq: b[s.start + 4 + ICC_ID.length], data: b.subarray(s.start + 4 + ICC_ID.length + 2, s.end) }))
    .sort((x, y) => x.seq - y.seq);
  return parts.length ? concat(parts.map((p) => p.data)) : null;
}

// 프로필을 APP2 ICC_PROFILE 조각들로 나눈다
function splitIcc(profile) {
  const max = 65533 - ICC_ID.length - 2;
  const total = Math.ceil(profile.length / max);
  const out = [];
  for (let i = 0; i < total; i++) {
    const chunk = profile.subarray(i * max, (i + 1) * max);
    out.push(makeSegment(0xe2, concat([asciiBytes(ICC_ID), new Uint8Array([i + 1, total]), chunk])));
  }
  return out;
}

function makeSegment(marker, body) {
  const length = body.length + 2;
  if (length > 0xffff) return null; // 한 조각에 담을 수 없는 크기
  return concat([new Uint8Array([0xff, marker, length >> 8, length & 0xff]), body]);
}

// ── 파일 끝(EOI 뒤)에 붙은 정보 ─────────────────────────
// 삼성 폰은 파일 끝에 "SEF" 묶음을 붙인다: [자료 덩어리들][SEFH 목록][목록 길이 4바이트]["SEFT"]
//   자료 덩어리: 00 00, 종류(2), 이름 길이(4), 이름, 내용
//   목록: "SEFH", 버전(4), 개수(4), 항목×개수(00 00, 종류(2), SEFH에서 거꾸로 센 위치(4), 크기(4))
// 작은 정보(촬영 시각 등)는 남기고, 큰 덩어리(모션 포토 동영상·깊이 지도 등)는 뺀 뒤 목록을 다시 만든다
function filterSamsungTrailer(t, report) {
  if (t.length < 24 || !startsWith(t, t.length - 4, 'SEFT')) return null;
  const dirLen = u32le(t, t.length - 8);
  const dirStart = t.length - 8 - dirLen;
  if (dirStart < 0 || !startsWith(t, dirStart, 'SEFH')) return null;
  const count = u32le(t, dirStart + 8);
  if (12 + count * 12 > dirLen) return null;
  const items = [];
  let dataStart = dirStart;
  for (let i = 0; i < count; i++) {
    const e = dirStart + 12 + i * 12;
    const type = u16le(t, e + 2);
    const offset = u32le(t, e + 4);
    const size = u32le(t, e + 8);
    const start = dirStart - offset;
    if (start < 0 || start + size > dirStart) return null;
    dataStart = Math.min(dataStart, start);
    let name = '';
    if (size >= 8) {
      const nameLen = u32le(t, start + 4);
      if (nameLen <= 64 && 8 + nameLen <= size) name = String.fromCharCode(...t.subarray(start + 8, start + 8 + nameLen));
    }
    items.push({ type, start, size, name });
  }
  items.sort((a, b) => a.start - b.start);
  const kept = items.filter((it) => {
    const keep = it.size <= MAX_TRAILER_ITEM;
    report.trailer.push({ kind: `samsung:${it.name || it.type}`, bytes: it.size, kept: keep });
    return keep;
  });
  let rebuilt = new Uint8Array(0);
  if (kept.length) {
    const blocks = kept.map((it) => t.subarray(it.start, it.start + it.size));
    const dataLen = blocks.reduce((n, x) => n + x.length, 0);
    const dir = [asciiBytes('SEFH'), t.subarray(dirStart + 4, dirStart + 8), putU32le(kept.length)];
    let pos = 0;
    kept.forEach((it, i) => {
      dir.push(new Uint8Array([0, 0, it.type & 0xff, it.type >> 8]), putU32le(dataLen - pos), putU32le(it.size));
      pos += blocks[i].length;
    });
    const dirBytes = concat(dir);
    rebuilt = concat([...blocks, dirBytes, putU32le(dirBytes.length), asciiBytes('SEFT')]);
  }
  return { before: t.subarray(0, dataStart), rebuilt };
}

// 파일 끝 정보에서 남길 것만 고른다
function filterTrailer(trailer, report) {
  if (!trailer.length) return trailer;
  const samsung = filterSamsungTrailer(trailer, report);
  const rest = samsung ? samsung.before : trailer;
  const parts = [];
  if (rest.length) {
    // 부가 이미지(JPEG로 시작)·동영상(MP4 "ftyp")·큰 덩어리는 원본 크기에 맞춘 부가 자료라 뺀다
    const isJpeg = rest[0] === 0xff && rest[1] === 0xd8;
    const isMp4 = startsWith(rest, 4, 'ftyp') || indexOfAscii(rest.subarray(0, 64), 'ftyp') !== -1;
    const keep = !isJpeg && !isMp4 && rest.length <= MAX_TRAILER_ITEM;
    report.trailer.push({ kind: isJpeg ? 'extra-image' : isMp4 ? 'video' : 'unknown', bytes: rest.length, kept: keep });
    if (keep) parts.push(rest);
  }
  if (samsung) parts.push(samsung.rebuilt);
  return concat(parts);
}

// ── JPEG가 아닌 원본(PNG·WebP)의 메타 정보를 JPEG 조각으로 옮기기 ──
function exifSegment(tiff) {
  // "Exif\0\0"이 이미 붙어 온 경우(WebP에서 가끔)에는 한 번만 붙인다
  const raw = startsWith(tiff, 0, 'Exif\0\0') ? tiff.subarray(6) : tiff;
  return makeSegment(0xe1, concat([asciiBytes('Exif\0\0'), raw]));
}
const xmpSegment = (xml) => makeSegment(0xe1, concat([asciiBytes(XMP_ID), xml]));

function pngMeta(b) {
  const out = { exif: null, xmp: null, icc: null };
  let p = 8;
  while (p + 12 <= b.length) {
    const len = u32be(b, p);
    const type = String.fromCharCode(b[p + 4], b[p + 5], b[p + 6], b[p + 7]);
    const body = b.subarray(p + 8, p + 8 + len);
    if (type === 'eXIf') out.exif = body;
    else if (type === 'iTXt' && startsWith(body, 0, 'XML:com.adobe.xmp\0')) {
      // 열쇠말\0, 압축 여부(1), 압축 방법(1), 언어\0, 번역 열쇠말\0, 글
      const compressed = body[18];
      let q = 20;
      q = body.indexOf(0, q) + 1;
      q = body.indexOf(0, q) + 1;
      if (!compressed && q > 0) out.xmp = body.subarray(q);
    } else if (type === 'IDAT' || type === 'IEND') {
      if (type === 'IEND') break;
    }
    p += 12 + len;
  }
  return out; // PNG의 색 프로필(iCCP)은 압축돼 있어 옮기지 않는다 (canvas가 sRGB로 바꿔 그리므로 색은 맞다)
}

function webpMeta(b) {
  const out = { exif: null, xmp: null, icc: null };
  let p = 12;
  while (p + 8 <= b.length) {
    const type = String.fromCharCode(b[p], b[p + 1], b[p + 2], b[p + 3]);
    const len = u32le(b, p + 4);
    const body = b.subarray(p + 8, p + 8 + len);
    if (type === 'EXIF') out.exif = body;
    else if (type === 'XMP ') out.xmp = body;
    else if (type === 'ICCP') out.icc = body;
    p += 8 + len + (len & 1);
  }
  return out;
}

// ── 1단계: 원본에서 메타 정보 떼어 두기 ─────────────────
// 돌려주는 값
//   type       : 원본 형식 ('jpeg' | 'png' | 'webp' | 'gif' | …)
//   segments   : 다시 넣을 조각들 [{ kind, bytes }] (원본 순서 그대로. ICC는 빼고 따로 둔다)
//   icc        : 원본 색 프로필 바이트 (없으면 null),  iccClass : 'srgb' | 'display-p3' | 'other' | null
//   iccAt      : ICC 조각이 원래 있던 자리 (segments에서 몇 번째 앞)
//   trailer    : 파일 끝에 다시 붙일 정보
//   orientation: 원본 EXIF 방향 값 (없으면 null)
//   report     : 무엇을 넣고 뺐는지 (시험·확인용)
export function readImageMeta(data) {
  const b = toBytes(data);
  const type = detectImageType(b);
  const report = { kept: [], dropped: [], trailer: [], orientation: null, orientationPatched: false };
  const meta = { type, segments: [], icc: null, iccClass: null, iccAt: 0, trailer: new Uint8Array(0), orientation: null, report };

  if (type === 'jpeg') {
    // 원본이 조금 깨져 있어도(잘림, 조각 길이 오류) 읽을 수 있는 데까지의 메타 조각은 살린다
    const { header, imageEnd, broken } = parseJpeg(b, { lenient: true });
    report.broken = Boolean(broken);
    const extXmpBytes = header.filter((s) => s.kind === 'xmp-ext').reduce((n, s) => n + (s.end - s.start), 0);
    let iccSeen = false;
    for (const s of header) {
      const size = s.end - s.start;
      if (s.kind === 'codec') continue; // 원본의 화상 부호화 조각은 쓰지 않는다 (줄인 사진 것을 쓴다)
      if (s.kind === 'icc') {
        if (!iccSeen) { iccSeen = true; meta.iccAt = meta.segments.length; }
        continue; // 아래에서 한꺼번에 처리
      }
      // 메타 정보가 아니거나(Adobe 부호화 설명) 빼기로 한 부가 이미지의 위치표(MPF·게인맵)
      if (s.kind === 'adobe' || s.kind === 'mpf' || s.kind === 'gainmap') { report.dropped.push({ kind: s.kind, bytes: size }); continue; }
      if (s.kind === 'xmp-ext' && extXmpBytes > MAX_EXT_XMP) { report.dropped.push({ kind: s.kind, bytes: size }); continue; }
      const bytes = b.slice(s.start, s.end); // 복사본 (방향 값을 고쳐도 원본 바이트는 건드리지 않는다)
      if (s.kind === 'exif') {
        const before = patchTiff(bytes.subarray(10), { orientation: 1 });
        if (meta.orientation === null && before.orientation !== null) {
          meta.orientation = before.orientation;
          report.orientationPatched = before.orientation !== 1;
        }
      }
      meta.segments.push({ kind: s.kind, bytes });
      report.kept.push({ kind: s.kind, bytes: size });
    }
    // XMP의 방향 값은 EXIF 방향 값과 같을 때만 1로 맞춘다 (EXIF 조각이 XMP보다 뒤에 있어도 되게 다 읽은 뒤에 한다)
    for (const seg of meta.segments) if (seg.kind === 'xmp') patchXmpOrientation(seg.bytes, meta.orientation);
    if (!iccSeen) meta.iccAt = meta.segments.length; // 원본에 프로필이 없었으면 메타 조각들 맨 뒤에 둔다
    meta.icc = joinIcc(b, header);
    meta.trailer = filterTrailer(b.subarray(imageEnd), report);
  } else if (type === 'png' || type === 'webp') {
    const found = type === 'png' ? pngMeta(b) : webpMeta(b);
    if (found.exif) {
      const seg = exifSegment(found.exif.slice());
      if (seg) {
        const before = patchTiff(seg.subarray(10), { orientation: 1 });
        meta.orientation = before.orientation;
        report.orientationPatched = before.orientation !== null && before.orientation !== 1;
        meta.segments.push({ kind: 'exif', bytes: seg });
        report.kept.push({ kind: 'exif', bytes: seg.length });
      }
    }
    if (found.xmp) {
      const seg = xmpSegment(found.xmp.slice());
      if (seg) {
        patchXmpOrientation(seg, meta.orientation);
        meta.segments.push({ kind: 'xmp', bytes: seg });
        report.kept.push({ kind: 'xmp', bytes: seg.length });
      }
    }
    meta.iccAt = meta.segments.length;
    meta.icc = found.icc ? found.icc.slice() : null;
  }
  if (meta.icc) meta.iccClass = classifyIcc(meta.icc);
  report.orientation = meta.orientation;
  return meta;
}

// 원본 색 프로필에 맞춰 canvas를 어떤 색 공간으로 만들지 고른다
// p3Supported: 이 브라우저가 display-p3 canvas를 지원하는지
export function pickCanvasSpace(iccClass, p3Supported) {
  return iccClass === 'display-p3' && p3Supported ? 'display-p3' : 'srgb';
}

// ── 2단계: 줄인 JPEG에 메타 정보 다시 넣기 ──────────────
// resized     : canvas가 만든 줄인 JPEG (메타 정보 없음, 바로 선 방향)
// meta        : readImageMeta()가 돌려준 값
// outputSpace : 줄인 화상의 실제 색 공간 ('srgb' | 'display-p3') — pickCanvasSpace()로 정한 값
// 결과 구조: SOI · 원본 메타 조각(원본 순서) · 줄인 사진의 화상 조각(DQT…EOI) · 원본 파일 끝 정보
export function applyImageMeta(resized, meta, { outputSpace = 'srgb' } = {}) {
  const r = toBytes(resized);
  const parsed = parseJpeg(r);
  const report = meta.report ?? {};

  // 색 프로필: 줄인 화상의 색 공간과 같은 원본 프로필만 그대로 넣는다.
  //  - 원본 프로필이 줄인 화상과 다르면(예: Adobe RGB 원본을 sRGB canvas로 줄임) 원본 프로필을 넣는 순간 색이 틀어지므로 넣지 않고,
  //    브라우저가 줄인 사진에 넣어 준 프로필(실제 화소의 색 공간)이 있으면 그것을 쓴다. 이때 EXIF 색 공간 값도 sRGB(1)로 맞춘다
  //  - 원본에 프로필이 없었고 줄인 화상이 sRGB면 아무 프로필도 넣지 않는다 (원본에 없던 정보를 만들지 않는다. 프로필이 없으면 sRGB로 본다)
  let iccSegments = [];
  const keepOriginalIcc = Boolean(meta.icc) && meta.iccClass === outputSpace;
  if (keepOriginalIcc) {
    iccSegments = splitIcc(meta.icc);
    report.icc = 'original';
  } else {
    const browserIcc = !meta.icc && outputSpace === 'srgb' ? null : joinIcc(r, parsed.header);
    if (browserIcc) iccSegments = splitIcc(browserIcc);
    report.icc = meta.icc ? (browserIcc ? 'replaced' : 'dropped') : (browserIcc ? 'browser' : 'none');
  }
  const fixColorSpace = Boolean(meta.icc) && !keepOriginalIcc && outputSpace === 'srgb';

  const parts = [new Uint8Array([0xff, 0xd8])];
  const pushIcc = () => { for (const s of iccSegments) parts.push(s); iccSegments = []; };
  meta.segments.forEach((s, i) => {
    if (i === meta.iccAt) pushIcc();
    if (fixColorSpace && s.kind === 'exif') {
      const copy = s.bytes.slice();
      const before = patchTiff(copy.subarray(10), {});
      if (before.colorSpace !== null && before.colorSpace !== 1) patchTiff(copy.subarray(10), { colorSpace: 1 });
      parts.push(copy);
    } else {
      parts.push(s.bytes);
    }
  });
  pushIcc();
  // 줄인 사진에서는 화상 부호화 조각만 가져온다 (브라우저가 넣은 JFIF 등 APP 조각은 버린다)
  for (const s of parsed.header) if (s.kind === 'codec') parts.push(r.subarray(s.start, s.end));
  parts.push(r.subarray(parsed.sosStart, parsed.imageEnd));
  if (meta.trailer?.length) parts.push(meta.trailer);
  return concat(parts);
}
