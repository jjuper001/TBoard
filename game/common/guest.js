// 비회원 이름 (J-Board(TBoard)와 같은 방식, 같은 저장 위치)
// - 기기(브라우저 열쇠)마다 이름 하나를 서버(common_guest_names)에 등록한다. 다른 비회원·회원 이름과 겹치면 안 됨
// - 정한 이름은 기기에 고정. "수정"을 눌러야 바뀐다
// - 저장 위치는 J-Board와 같아서, J-Board에서 비회원으로 들어와 있으면 게임도, 게임에서 나가면 J-Board도 같이 바뀐다
//     ttt-guest-token: 기기 열쇠 (서버는 이 열쇠의 sha256으로 기기를 구분). 나가도 지우지 않음
//     ttt-guest-nick : 이 기기에 고정된 이름 (서버에 등록됨)
//     ttt-guest-name : 지금 비회원으로 들어와 있는지 (들어와 있으면 고정 이름과 같음). "나가기"하면 이것만 지움
// - 서버 함수: guest_name_available, guest_claim_name, guest_my_name (TDba 테이블 정보 common.md 참고)
// DOM이 없어서 저장소와 서버 함수를 넣어 주면 테스트에서도 쓸 수 있다
import { NAME_MAX } from './util.js?v=46c870ec';

export const TOKEN_KEY = 'ttt-guest-token';
export const NICK_KEY = 'ttt-guest-nick';
export const ENTERED_KEY = 'ttt-guest-name';
const TOKEN_MIN = 20; // 서버 규칙과 같게 (20~100자)
const TOKEN_MAX = 100;

export const TAKEN_RE = /이미 사용 중/;

/**
 * @param {Storage} storage localStorage
 * @param {(fn: string, args: object) => Promise<any>} rpc 서버 함수 부르기 (오류면 한국어 메시지로 throw)
 */
export function createGuestStore(storage, rpc) {
  const read = (key) => { try { return storage.getItem(key) ?? ''; } catch { return ''; } };
  const write = (key, value) => { try { value ? storage.setItem(key, value) : storage.removeItem(key); } catch {} };

  function token({ create = false } = {}) {
    let t = read(TOKEN_KEY);
    if (t && (t.length < TOKEN_MIN || t.length > TOKEN_MAX)) t = '';
    if (!t && create) {
      const bytes = crypto.getRandomValues(new Uint8Array(24));
      t = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      write(TOKEN_KEY, t);
    }
    return t;
  }

  const store = {
    token,
    nick: () => read(NICK_KEY),
    setNick: (name) => write(NICK_KEY, name),
    entered: () => read(ENTERED_KEY),
    setEntered: (name) => write(ENTERED_KEY, name),

    /** 이 이름을 쓸 수 있는지 (다른 비회원·회원이 쓰고 있으면 false) */
    async available(name) {
      const text = String(name ?? '').trim();
      if (!text || text.length > NAME_MAX) return false;
      return Boolean(await rpc('guest_name_available', { p_name: text, p_guest_token: token({ create: true }) }));
    },

    /** 이 기기의 이름 정하기·바꾸기 → 등록된 이름. 들어와 있는 중이면 새 이름으로 */
    async claim(name) {
      const text = String(name ?? '').trim();
      if (!text) throw new Error('이름을 적어 주세요.');
      if (text.length > NAME_MAX) throw new Error(`이름은 ${NAME_MAX}자까지예요.`);
      const saved = await rpc('guest_claim_name', { p_name: text, p_guest_token: token({ create: true }) });
      store.setNick(saved);
      if (store.entered()) store.setEntered(saved);
      return saved;
    },

    /**
     * 이 기기의 고정 이름을 서버 등록 내용과 맞춘다 → { name, notice }
     *   서버에 이름이 있으면 그 이름 / 없으면(예전에 정한 이름, 오래 안 써서 풀린 이름) 다시 등록해 본다
     *   다른 사람이 이미 쓰고 있으면 이름을 비우고 notice로 안내
     * 연결 문제 같은 오류는 그대로 throw (부르는 쪽이 정함)
     */
    async confirm() {
      const local = store.nick() || store.entered();
      const t = token({ create: Boolean(local) });
      const server = t ? (await rpc('guest_my_name', { p_guest_token: t })) ?? null : null;
      if (server) {
        store.setNick(server);
        if (store.entered() && store.entered() !== server) store.setEntered(server);
        return { name: server, notice: '' };
      }
      if (!local) return { name: '', notice: '' };
      try {
        return { name: await store.claim(local), notice: '' };
      } catch (err) {
        if (!TAKEN_RE.test(err.message)) throw err;
        store.setNick('');
        store.setEntered('');
        return { name: '', notice: `'${local}' 이름은 이미 다른 사람이 쓰고 있어요. 새 이름을 정해 주세요.` };
      }
    },
  };
  return store;
}

/** Supabase 클라이언트로 서버 함수를 부르는 rpc (오류는 한국어로) */
export function clientRpc(getClient) {
  return async (fn, args) => {
    let client;
    try {
      client = await getClient();
    } catch {
      throw new Error('서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.');
    }
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(koreanError(error));
    return data;
  };
}

export function koreanError(error) {
  const msg = String(error?.message ?? error ?? '');
  if (/rate limit|too many|너무 많/i.test(msg)) return '요청이 너무 많아요. 잠시 후 다시 해 주세요.';
  if (/failed to fetch|networkerror|load failed/i.test(msg)) return '서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.';
  if (/[가-힣]/.test(msg)) return msg; // 서버 함수가 보낸 한국어 안내는 그대로
  return '처리하지 못했어요. 잠시 뒤 다시 해 주세요.';
}
