// Supabase 연결 (게임 전체가 하나를 같이 쓴다)
// - 로그인 정보는 Supabase 기본 저장 위치(localStorage의 sb-<프로젝트>-auth-token)를 쓴다.
//   J-Board(TBoard)와 주소가 같아서 J-Board에서 로그인하면 게임에서도, 게임에서 로그인하면 J-Board에서도 로그인된다.
// - 라이브러리(vendor/supabase-*.js)는 필요할 때만 불러온다 (혼자 하는 게임은 안 불러옴)
import { SUPABASE_URL, SUPABASE_KEY } from './config.js?v=7213fb1d';

// 이 파일 기준으로 vendor 위치를 찾는다 (게임 폴더 깊이와 상관없이)
const LIBRARY = new URL('../vendor/supabase-2.119.0.js', import.meta.url).href;

/** 주소에 ?local 이 있으면 같은 브라우저 탭끼리만 연결하는 테스트 모드 */
export const isLocalMode = () => new URLSearchParams(location.search).has('local');

let libraryPromise = null;
function loadLibrary() {
  if (window.supabase?.createClient) return Promise.resolve();
  libraryPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = LIBRARY;
    s.onload = resolve;
    s.onerror = () => { libraryPromise = null; reject(new Error('Supabase 라이브러리를 불러오지 못했습니다')); };
    document.head.appendChild(s);
  });
  return libraryPromise;
}

let clientPromise = null;
export function getClient() {
  clientPromise ??= loadLibrary()
    .then(() => window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY))
    .catch((e) => { clientPromise = null; throw e; });
  return clientPromise;
}
