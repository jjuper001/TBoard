// J-Board(TBoard) 회원 로그인
// - 회원 정보: Supabase Auth + profiles 테이블의 이름 (TBoard와 같은 방식)
// - J-Board의 비회원 입장(익명 로그인)은 회원으로 보지 않는다
import { getClient } from './supabase.js?v=6cd09cd';
import { cleanName } from './util.js?v=6cd09cd';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function toMember(client, user) {
  if (!user || user.is_anonymous) return null;
  let name = null;
  try {
    const { data } = await client.from('common_profiles').select('name').eq('id', user.id).maybeSingle();
    name = cleanName(data?.name);
  } catch {}
  name ??= cleanName(user.user_metadata?.name) ?? cleanName(String(user.email ?? '').split('@')[0]) ?? '회원';
  return { id: user.id, email: user.email, name };
}

/** 로그인한 회원 { id, email, name } 또는 null. 연결할 수 없으면 null */
export async function currentMember() {
  try {
    const client = await getClient();
    const { data } = await client.auth.getSession();
    return await toMember(client, data.session?.user);
  } catch {
    return null;
  }
}

/** 로그인. 성공하면 회원 정보, 실패하면 한국어 메시지로 오류 */
export async function login(email, password) {
  const e = String(email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(e) || !password) throw new Error('이메일과 비밀번호를 확인해 주세요.');
  let client;
  try {
    client = await getClient();
  } catch {
    throw new Error('서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.');
  }
  const { data, error } = await client.auth.signInWithPassword({ email: e, password: String(password) });
  if (error) {
    const m = String(error.message || '').toLowerCase();
    if (m.includes('confirm')) throw new Error('이메일 인증을 먼저 해 주세요.');
    if (m.includes('invalid') || error.status === 400) throw new Error('이메일 또는 비밀번호가 맞지 않습니다.');
    throw new Error('로그인하지 못했어요. 잠시 뒤 다시 해 주세요.');
  }
  return toMember(client, data.user);
}

/** 로그아웃 (J-Board에서도 로그아웃된다) */
export async function logout() {
  try {
    const client = await getClient();
    await client.auth.signOut();
  } catch {}
}
