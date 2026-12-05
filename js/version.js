// J-Board 버전. 이 파일 한 곳에서만 관리하고, 화면 하단 문구는 이 값을 읽어 보여 준다.
// 형식은 메인.가운데.끝자리 (규칙: CLAUDE.md "버전 표기"). 손으로 고치지 않는다.
//  - 끝자리: 개발 서버 배포 때 scripts/publish.sh가 올린다 (TBoard)
//  - 가운데: 운영 서버 배포 때 TSystem이 이 파일의 아래 한 줄만 고친다
//  - 메인: 사용자가 올려 달라고 할 때만 TBoard가 node scripts/version-tool.mjs major 로 올린다
// 아래 한 줄의 모양(따옴표·세미콜론 포함)을 바꾸지 않는다. 배포 도구와 TSystem이 이 줄을 글자로 찾아 고친다.
export const VERSION = '0.1.17';
