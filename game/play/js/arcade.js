// 같이 하기 방 ↔ J-Board 오락실 게시판 (DOM·네트워크 없음, 테스트에서도 import)
// - 방 이름을 "직접 적고" 들어가 내가 새 방을 만든 경우에만 오락실 게시판에 방 글을 만든다 (서버 함수 arcade_room_post)
//   자동 이름(makeRoomCode) 방, 링크·오락실 글 단추로 들어온 경우, 이미 사람이 있는 방에는 만들지 않는다
// - 방 만들기 화면에서 이름을 적었다는 표시를 sessionStorage에 남기고(markNamed), 그 방에 들어갈 때 한 번만 꺼낸다(takeNamed)
//   → 새로고침·링크로 다시 들어오면 표시가 없어서 글을 만들지 않는다
// - 글 만들기는 기다리지 않는다. 오류(함수 없음 PGRST202, 횟수 제한, 비회원 이름 없음, 연결 실패)는 조용히 넘어간다
//   (DB 요청 R0006 적용 전에도 같이 하기가 그대로 동작해야 함)
export const NAMED_KEY = 'tgame-room-named'; // 방 만들기 화면에서 직접 적은 방 이름 (sessionStorage)
export const GUEST_TOKEN_KEY = 'ttt-guest-token'; // 비회원 기기 열쇠 (J-Board와 같은 키, common/guest.js)

// 게임 폴더(game/play/) 기준 J-Board 주소
export const ARCADE_BOARD_HREF = '../../#/board/arcade';
export const postHref = (id) => `../../#/post/${id}`;

function read(storage, key) { try { return storage.getItem(key); } catch { return null; } }
function write(storage, key, value) { try { value == null ? storage.removeItem(key) : storage.setItem(key, value); } catch {} }

/** 방 만들기 화면에서 이름을 직접 적고 들어갈 때 (code = cleanRoomName 결과) */
export function markNamed(storage, code) { write(storage, NAMED_KEY, code); }

/** 이 방에 들어갈 때 한 번: 이 방 이름을 직접 적고 들어온 것인지. 표시는 지운다 (다른 방이어도 지움) */
export function takeNamed(storage, code) {
  const v = read(storage, NAMED_KEY);
  if (v != null) write(storage, NAMED_KEY, null);
  return v != null && v === code;
}

/**
 * 오락실 게시판에 방 글 만들기 → 글 번호 또는 null (절대 throw하지 않음)
 * @param {(fn: string, args: object) => Promise<{data: any, error: any}>} rpc Supabase client.rpc 모양
 * @param {string} room cleanRoomName 결과 그대로
 * @param {{member: boolean}} me
 * @param {Storage} storage localStorage (비회원 기기 열쇠)
 */
export async function createRoomPost({ rpc, room, me, storage }) {
  try {
    let token = null;
    if (!me?.member) {
      token = read(storage, GUEST_TOKEN_KEY);
      if (!token) return null; // 비회원인데 기기 열쇠가 없음 → 서버도 거절하므로 부르지 않음
    }
    const { data, error } = await rpc('arcade_room_post', { p_room: room, p_guest_token: token });
    if (error) return null;
    const id = Number(data);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}
