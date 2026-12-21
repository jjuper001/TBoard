// 캘린더 글 아래 장소 지도 (2026-12-21 사용자 요청)
// 장소 이름 → 좌표(네이버 지도 JS v3 geocoder, 브라우저에서) → 핀. 못 찾거나 키가 없으면 "네이버 지도에서 보기" 링크만 둔다.
import { loadNaver } from './photo-trip.js';

export function naverMapSearchUrl(place) {
  return `https://map.naver.com/p/search/${encodeURIComponent(String(place ?? '').trim())}`;
}

// 글 보기 아래에 붙일 상자 (장소가 없으면 빈 글자)
export function placeMapHtml(place, esc) {
  const t = String(place ?? '').trim();
  if (!t) return '';
  return `<section class="place-map" id="place-map" aria-label="장소 지도">
    <div class="place-map-canvas" id="place-map-canvas" hidden></div>
    <p class="place-map-why" id="place-map-why" hidden></p>
    <p class="place-map-link"><a href="${esc(naverMapSearchUrl(t))}" target="_blank" rel="noopener noreferrer">📍 ${esc(t)} · 네이버 지도에서 보기</a></p>
  </section>`;
}

function geocode(maps, query) {
  return new Promise((resolve) => {
    const svc = maps.Service;
    if (!svc?.geocode) return resolve(null);
    svc.geocode({ query }, (status, res) => {
      const a = status === svc.Status.OK ? res?.v2?.addresses?.[0] : null;
      const x = Number(a?.x), y = Number(a?.y);
      resolve(a && Number.isFinite(x) && Number.isFinite(y) ? { lat: y, lng: x } : null);
    });
  });
}

// 지도 그리기. 실패하면 지도 칸은 숨긴 채 링크만 남고, 이유를 작은 글씨로 알린다
export async function mountPlaceMap(root, place, clientId) {
  const box = root?.querySelector('#place-map-canvas');
  const why = root?.querySelector('#place-map-why');
  const q = String(place ?? '').trim();
  if (!box || !clientId || !q) return;
  const fail = (msg) => { box.hidden = true; if (why) { why.textContent = msg; why.hidden = false; } };
  // 네이버가 인증(Client ID·Web 서비스 URL 등록) 실패를 알려 주는 자리
  window.navermap_authFailure_callback = () => fail('지도를 못 띄웠어요: 네이버 지도 인증 실패 (Web 서비스 URL 등록 확인 필요)');
  try {
    await loadNaver(clientId);
    const { maps } = window.naver;
    if (!maps.Service?.geocode) return fail('지도를 못 띄웠어요: 주소 변환(geocoder) 모듈을 못 불렀어요');
    const pos = await geocode(maps, q);
    if (!root.isConnected) return;
    if (!pos) return fail('지도를 못 띄웠어요: 장소를 찾지 못했어요 (더 자세한 주소로 적어 보세요)');
    box.hidden = false;
    const center = new maps.LatLng(pos.lat, pos.lng);
    const map = new maps.Map(box, { center, zoom: 16 });
    new maps.Marker({ map, position: center });
  } catch { fail('지도를 못 띄웠어요: 지도 파일을 불러오지 못했어요'); }
}
