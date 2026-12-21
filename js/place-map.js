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

// 지도 그리기. 실패하면 지도 칸은 숨긴 채 링크만 남는다
export async function mountPlaceMap(root, place, clientId) {
  const box = root?.querySelector('#place-map-canvas');
  const q = String(place ?? '').trim();
  if (!box || !clientId || !q) return;
  try {
    await loadNaver(clientId);
    const { maps } = window.naver;
    const pos = await geocode(maps, q);
    if (!pos || !root.isConnected) return;
    box.hidden = false;
    const center = new maps.LatLng(pos.lat, pos.lng);
    const map = new maps.Map(box, { center, zoom: 16 });
    new maps.Marker({ map, position: center });
  } catch { box.hidden = true; }
}
