// ✏️ 그림 맞히기 단어·설정 (네트워크·DOM 없음, 테스트에서도 import). 기획서 docs/design/draw/plan.md
// - 분야 5개(전체·동물·음식·물건·장소), 분야마다 약 100개 (사용자 결정 그5 "제가 만듦")
// - 우리끼리 단어: 대기실에서 그 방 그 판에만 쓸 단어를 적음 (저장 안 함, DB 없음, 사용자 결정 그6)
export const CATS = [
  { key: 'all', name: '전체' },
  { key: 'animal', name: '동물' },
  { key: 'food', name: '음식' },
  { key: 'thing', name: '물건' },
  { key: 'place', name: '장소' },
];
export const TURNS = [1, 2];          // 한 사람 몇 번 그리나 (기본 2, 사용자 결정 그4)
export const SECS = [60, 80, 100];    // 한 사람 그리는 시간 (기본 80초)
export const WORD_MAX = 12;           // 단어 글자 수
export const MY_WORDS_MAX = 30;       // 우리끼리 단어 개수
export const DRAW_DEFAULTS = { turns: 2, secs: 80, cat: 'all', words: [] };

const split = (s) => s.trim().split(/\s+/);
export const WORDS = {
  animal: split(`
    강아지 고양이 토끼 호랑이 사자 코끼리 기린 원숭이 판다 곰 여우 늑대 사슴 다람쥐 햄스터 돼지 소 말 양 염소
    닭 오리 펭귄 부엉이 독수리 앵무새 참새 비둘기 까치 백조 공작 타조 홍학 박쥐 고슴도치 너구리 수달 하마 코뿔소 얼룩말
    낙타 캥거루 코알라 나무늘보 악어 거북 뱀 도마뱀 개구리 올챙이 물고기 상어 고래 돌고래 문어 오징어 게 새우 조개 불가사리
    해파리 바다표범 물개 청개구리 나비 벌 개미 거미 무당벌레 잠자리 매미 메뚜기 달팽이 지렁이 모기 파리 반딧불이 사마귀 공룡 두더지
    카멜레온 고릴라 침팬지 치타 표범 하이에나 들소 스컹크 라쿤 알파카 미어캣 북극곰 해마 가오리 장어 연어 참치 오랑우탄 기러기 갈매기`),
  food: split(`
    사과 바나나 딸기 포도 수박 참외 복숭아 귤 레몬 파인애플 체리 키위 망고 감 배 밤 옥수수 감자 고구마 당근
    양파 마늘 오이 토마토 호박 버섯 브로콜리 가지 고추 배추 김치 김밥 떡볶이 라면 짜장면 짬뽕 탕수육 만두 비빔밥 불고기
    갈비 삼겹살 치킨 피자 햄버거 핫도그 샌드위치 스파게티 스테이크 초밥 우동 돈가스 카레 볶음밥 계란말이 달걀 두부 순대 어묵 붕어빵
    호떡 떡 송편 팥빙수 아이스크림 케이크 쿠키 도넛 마카롱 초콜릿 사탕 젤리 팝콘 과자 빵 식빵 크루아상 와플 팬케이크 푸딩
    우유 주스 커피 콜라 녹차 요구르트 치즈 버터 꿀 소시지 베이컨 새우튀김 감자튀김 국수 냉면 미역국 떡국 삼계탕 주먹밥 컵라면`),
  thing: split(`
    연필 지우개 공책 가위 풀 자 책 가방 우산 안경 시계 휴대폰 컴퓨터 노트북 텔레비전 냉장고 세탁기 선풍기 에어컨 전자레인지
    의자 책상 침대 소파 거울 빗 칫솔 치약 비누 수건 컵 접시 숟가락 젓가락 포크 칼 냄비 프라이팬 주전자 병
    열쇠 자물쇠 지갑 모자 장갑 목도리 양말 신발 운동화 구두 티셔츠 바지 치마 원피스 넥타이 단추 반지 목걸이 귀걸이 왕관
    공 풍선 연 인형 로봇 블록 퍼즐 주사위 카드 트럼프 기타 피아노 북 바이올린 나팔 마이크 헤드폰 카메라 사진 액자
    자전거 자동차 버스 기차 비행기 배 헬리콥터 로켓 오토바이 트럭 사다리 망치 못 드라이버 톱 손전등 양초 전구 우체통 신호등`),
  place: split(`
    학교 교실 운동장 도서관 병원 약국 은행 우체국 경찰서 소방서 시장 마트 편의점 백화점 식당 카페 빵집 미용실 영화관 극장
    놀이공원 동물원 수족관 박물관 미술관 공원 놀이터 수영장 체육관 경기장 공항 기차역 지하철 버스정류장 항구 주차장 주유소 다리 터널 고속도로
    바다 해변 섬 산 계곡 강 호수 폭포 동굴 사막 정글 숲 들판 논 밭 목장 농장 캠핑장 스키장 온천
    집 아파트 방 부엌 화장실 욕실 거실 마당 옥상 지하실 엘리베이터 계단 현관 창고 차고 교회 절 성당 궁궐 성
    등대 피라미드 에펠탑 남산타워 우주 달 화산 북극 무인도 빙하 시골 도시 감옥 법원 시청 호텔 공장 연구소 우주정거장 결혼식장`),
};
WORDS.all = [...new Set([...WORDS.animal, ...WORDS.food, ...WORDS.thing, ...WORDS.place])];

/** 단어 정리: 공백을 빼고 12자까지. 쓸 수 없으면 null */
export function cleanWord(w) {
  const s = String(w ?? '').normalize('NFC').replace(/[\s<>"'&]/g, '').slice(0, WORD_MAX);
  return s || null;
}
/** 우리끼리 단어 목록 정리 (쉼표·줄바꿈으로 나눔, 겹침 빼고 30개까지) */
export function cleanWords(list) {
  const raw = Array.isArray(list) ? list : String(list ?? '').split(/[,\n]/);
  return [...new Set(raw.map(cleanWord).filter(Boolean))].slice(0, MY_WORDS_MAX);
}
export const isCat = (c) => CATS.some((x) => x.key === c);
export function isDrawOpts(o) {
  return !!o && TURNS.includes(o.turns) && SECS.includes(o.secs) && isCat(o.cat)
    && Array.isArray(o.words) && o.words.length <= MY_WORDS_MAX && o.words.every((w) => typeof w === 'string' && cleanWord(w) === w)
    && new Set(o.words).size === o.words.length;
}
/** 이번 게임에 쓸 단어 묶음: 분야 단어 + 우리끼리 단어 */
export function wordPool(cat, mine = []) {
  return [...new Set([...(WORDS[cat] ?? WORDS.all), ...mine])];
}
