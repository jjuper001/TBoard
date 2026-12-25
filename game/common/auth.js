// J-Board(TBoard) 회원 로그인
// - 회원 정보: Supabase Auth + profiles 테이블의 이름 (TBoard와 같은 방식)
// - J-Board의 비회원 입장(익명 로그인)은 회원으로 보지 않는다
import { getClient } from './supabase.js?v=7213fb1d';
import { cleanName } from './util.js?v=7213fb1d';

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

/**
 * 지금 로그인한 회원이 관리자인지 (J-Board와 같은 방식: 서버 함수 is_admin()을 부른다. DB 변경 없이 읽기만)
 * 회원이 아니거나(비회원·J-Board 익명 로그인) 연결·함수 오류면 false.
 * ?local 테스트 모드는 서버가 없으므로 주소에 ?admin 이 있을 때만 true (시험용. 서버가 없어 실제 권한과 상관없음)
 */
export async function isAdmin() {
  if (new URLSearchParams(location.search).has('local')) return new URLSearchParams(location.search).has('admin');
  try {
    const client = await getClient();
    const { data } = await client.auth.getSession();
    const user = data.session?.user;
    if (!user || user.is_anonymous) return false;
    return (await client.rpc('is_admin'))?.data === true;
  } catch {
    return false;
  }
}
