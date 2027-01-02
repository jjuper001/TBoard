// Supabase 연결 정보
// publishable key는 웹사이트에 공개해서 쓰도록 만들어진 키다.
// 누가 무엇을 할 수 있는지는 Supabase의 RLS 규칙(supabase/schema.sql)이 정한다.
// secret key(sb_secret_...)는 절대 여기에 넣지 않는다.
export const SUPABASE_URL = 'https://ohikfsjqzppapvmpjkbd.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_GSOK-65ySg4CLnEKQeIstQ_Eh0pviMT';

// 문서 게시판(게시판 종류 "문서", DB 변경 R0012 docs/12.board-types/design.md 3-3)이 파일을 읽는 공개 저장소 — 이 한곳에서만 정한다
// 목록: https://api.github.com/repos/<owner>/<repo>/contents/<base>/<게시판의 docs_path>?ref=<branch> (미인증, IP마다 시간당 60번)
// 내용: https://raw.githubusercontent.com/<owner>/<repo>/<branch>/<base>/<경로> (호출 한도와 무관)
// (개발 메모) 공개 저장소라 게시판을 비공개로 해도 파일 내용은 누구나 볼 수 있다. 사용자 화면 경고는 사용자 결정 2026-12-04로 삭제
// 운영 서버(j-board/j-board.github.io)도 이 값을 그대로 쓰면 개발 서버 저장소의 Docs를 읽는다 (운영 저장소를 읽게 하려면 이 값만 바꾼다)
export const DOCS_SOURCE = { owner: 'jjuper001', repo: 'TBoard', branch: 'main', base: 'Docs' };
// 문서 게시판 목록 아래에 붙는 채팅방 번호 ("Claude Chat", 사용자 지시 2026-12-05)
export const DOCS_CHAT_ID = 33;

// J-Photo 블로그 글의 이동 경로 지도 (네이버 지도 JavaScript API). 사용자가 발급한 공개 Client ID를 넣는다
// (네이버 클라우드 콘솔에서 "Web 서비스 URL"에 J-Board 주소 등록). 비어 있으면 지도 칸은 숨긴다
export const NAVER_MAP_CLIENT_ID = 'qxwuverpeo';

// 운영 서버 주소. 이 주소에서 열렸을 때만 "운영 서버 로그인" 설정(관리자 → 서버 관리, R0042)을 따른다
export const PROD_HOST = 'j-board.github.io';

// TSummon(소환수 게임, 작업자·저장소 이름 TGame_Summon) 주소: 사용자만 열 수 있는 비공개 페이지라 관리자 메뉴에만 새 창 링크로 보인다. 주소는 여기만 고치고, 비우면 메뉴가 숨는다 (2026-12-25 사용자 요청)
export const TSUMMON_URL = 'https://claude.ai/artifact/6o7B6fxvzYHM5Wpj7WMs75';

// 연구실 메뉴의 휴대폰 게임 앱 (2026-12-26 사용자 결정 "비공개 다운로드로 넣기"): 비공개 GitHub 저장소 안의 설치 파일(release/<저장소>.apk, 새 버전도 같은 이름으로 덮어씀). GitHub에 로그인한 사용자만 받을 수 있고, 관리자 메뉴에만 새 창 링크로 보인다
// 메뉴 이름 = 작업자·저장소 이름 (2026-12-26 사용자 요청). 메뉴에 보일 순서대로. 여기만 고치면 되고, 비우면 메뉴에서 사라진다
// GitHub는 로그인하지 않은 브라우저에 비공개 파일을 404로만 보여 준다(휴대폰에서 신고 2026-12-26) → 로그인 화면을 거쳐 파일로 보낸다. 이미 로그인했으면 바로 받는다
const gameApk = (repo) => `https://github.com/login?return_to=${encodeURIComponent(`/jjuper001/${repo}/raw/main/release/${repo}.apk`)}`;
// version이 있는 항목은 개발 서버에 올라간 앱: 누를 때 version.json을 읽어 늘 새 설치 파일을 로그인 없이 받는다 (js/app-download.js, 2026-12-27 사용자 결정 "메뉴 바꾸기")
const gameVersion = (folder) => `https://jjuper001.github.io/TBoard/game/${folder}/version.json`;
export const LAB_GAMES = [
  { name: 'TGame_Summon 앱', version: gameVersion('TGame_Summon') },
  { name: 'TGame_FPS', url: gameApk('TGame_FPS') },
  { name: 'TGame_Race', url: gameApk('TGame_Race') },
  { name: 'TGame_Rhythm', url: gameApk('TGame_Rhythm') },
  { name: '판타지아크', version: gameVersion('TGame_MMORPG') },
  // 게임이 아닌 앱: 버스·지하철 도착 앱 (2027-01-01 TTransit 요청, 사용자 "연구실에 J-Transit 등록해줘"). TTransit이 개발 서버 Transit/release/에 올린다
  { name: 'J-Transit', icon: 'bus', version: 'https://jjuper001.github.io/TBoard/Transit/release/version.json' },
];
