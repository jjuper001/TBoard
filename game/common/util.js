// 게임들이 같이 쓰는 작은 도구 (DOM·네트워크 없음, 테스트에서도 import)

export const MAX_PLAYERS = 20; // 한 방 최대 인원
export const VIVID = 8; // 앞의 8명은 선명하게 구분되는 색, 그 뒤는 구분만 되는 색

// 참가자 색깔 20개 (들어온 순서대로). 빨간색 계열은 빼서 오류 표시와 헷갈리지 않게,
// 밝은 화면·어두운 화면 모두에서 보이는 중간 밝기로 골랐다
export const COLORS = [
  // 1~8번째: 선명하게 구분 (파랑, 노랑, 초록, 보라, 청록, 갈색, 자주, 회색)
  '#2f6fd0', '#c88a04', '#2b8a3e', '#9046d8', '#0c8599', '#8d6e63', '#b23fae', '#5c6b7a',
  // 9~20번째: 앞 색의 밝은·변형 색 (구분만 되는 정도)
  '#5a86e0', '#a88a1c', '#4a9a5a', '#9a64d6', '#2c9aa8', '#9c7f74', '#c45fb8', '#7a8796',
  '#6070d0', '#7f8f2a', '#2e8f7c', '#3d7fb0',
];

// 방 코드: 헷갈리는 글자(0/O, 1/I/L)를 뺀 4글자
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeRoomCode(random = Math.random) {
  return Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(random() * CODE_CHARS.length)]).join('');
}
export const isRoomCode = (s) => typeof s === 'string' && new RegExp(`^[${CODE_CHARS}]{4}$`).test(s);

export const ROOM_NAME_MAX = 30;
/**
 * 방 이름 정리 (링크의 # 뒤 글자): 한글·영문·숫자·-·_ 만, 30자까지. 영문은 대문자로(대소문자가 달라도 같은 방)
 * 쓸 수 없으면 null
 */
export function cleanRoomName(raw) {
  let s = String(raw ?? '');
  try { s = decodeURIComponent(s); } catch {}
  s = s.normalize('NFC').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, ROOM_NAME_MAX).toUpperCase();
  return s || null;
}

export const NAME_MAX = 20; // J-Board 회원 이름 길이와 같게

/** 이름 정리: 공백 정리, 20자까지. 비면 null */
export function cleanName(name) {
  const s = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  return s || null;
}

/** 짧은 글 정리 (사다리 결과 등): 공백 정리, max자까지. 비면 null */
export function cleanText(text, max) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  return s || null;
}

export const isId = (x) => typeof x === 'string' && x.length > 0 && x.length <= 40;

/** HTML에 넣을 글자 이스케이프 (다른 사람이 보낸 이름 등) */
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 같은 시드면 항상 같은 수열을 내는 난수 (mulberry32)
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 참가자 정보 검사 (네트워크로 받은 것) */
export function isValidPlayer(p) {
  return !!p && cleanName(p.name) === p.name && COLORS.includes(p.color) && typeof p.member === 'boolean';
}

/**
 * 키 입력이 글자를 쓰는 곳(입력 칸·편집기·방 채팅·떠 있는 창)에서 온 것인지 (DOM 요소를 받기만 함)
 * → 게임 단축키(숫자·방향키·Backspace·N 등)는 이때 게임에 쓰지 않는다 (방 채팅에 쓰는 글자가 게임에 먹히지 않게)
 */
export function isTypingTarget(t) {
  if (!t) return false;
  if (t.isContentEditable) return true;
  return Boolean(t.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"]), .room-chat, .chat-popover, dialog'));
}
