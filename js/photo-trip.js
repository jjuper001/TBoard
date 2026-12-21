// J-Photo 블로그 글 (R0035, 작업 로그 설계 docs/35.photo-blog/design.md): 사진·메모·이야기·이동 경로 지도 그리기
// 순수 함수(photoTripHtml·routePoints·visibilityLabel)는 DOM 없이 시험에서 부른다. 사이트 글(메모·이야기)은 모두 esc()로만 넣는다.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const STYLE_NAMES = { TRAVEL: '여행기', COMEDY: '코미디', NOVEL: '소설' };
const VIS = { private: ['🔒', '나만'], family: ['👨‍👩‍👧', '가족'], public: ['🌐', '전체'] };

export function visibilityLabel(v) {
  const [icon, name] = VIS[v] ?? VIS.private;
  return { icon, name };
}

// 지도에 이을 점: 위치가 있는 사진만, 찍은 시각 → 순서 (사진 번호를 같이 담아 핀 숫자로 쓴다)
export function routePoints(items) {
  return (items ?? [])
    .filter((it) => Number.isFinite(it.lat) && Number.isFinite(it.lng) && it.loc_kind !== 'none')
    .map((it) => ({ n: it.seq, lat: it.lat, lng: it.lng, t: it.taken_at ? Date.parse(it.taken_at) : NaN }))
    .sort((a, b) => (Number.isNaN(a.t) || Number.isNaN(b.t) ? a.n - b.n : a.t - b.t || a.n - b.n));
}

function when(t) {
  const d = t ? new Date(t) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// trip = { visibility, style, event_name, thoughts, story, story_at, ready, items:[{seq, taken_at, place, memo, path, lat, lng, loc_kind}] }
export function photoTripHtml(trip, { mapOn = false } = {}) {
  const v = visibilityLabel(trip.visibility);
  const style = STYLE_NAMES[trip.style] ?? '';
  const photos = (trip.items ?? []).map((it) => `
      <li class="trip-photo" data-seq="${it.seq}">
        <div class="trip-img" data-photo-path="${esc(it.path ?? '')}"><span class="trip-num">${it.seq}</span></div>
        <div class="trip-cap">
          ${it.place ? `<strong>${esc(it.place)}</strong>` : ''}
          ${it.taken_at ? `<span class="trip-when">${esc(when(it.taken_at))}</span>` : ''}
          ${it.memo ? `<p>${esc(it.memo)}</p>` : ''}
        </div>
      </li>`).join('');
  const hasRoute = mapOn && routePoints(trip.items).length >= 1;
  return `
    <section class="photo-trip" id="photo-trip">
      <p class="trip-meta"><span class="trip-vis" title="공개 범위">${v.icon} ${esc(v.name)}</span>${trip.event_name ? ` · <strong>${esc(trip.event_name)}</strong>` : ''}${style ? ` · ${esc(style)}` : ''}${trip.ready === false ? ' · <em>올리는 중</em>' : ''}</p>
      <ol class="trip-photos">${photos}</ol>
      ${trip.thoughts ? `<div class="trip-thoughts"><h3>내 생각</h3><p>${esc(trip.thoughts)}</p></div>` : ''}
      <div class="trip-story"><h3>✻ 이야기</h3>${trip.story ? `<p>${esc(trip.story).replace(/\n/g, '<br>')}</p>` : '<p class="trip-story-wait">아직 이야기가 없어요. 하루 한 번 Claude가 써 줘요.</p>'}</div>
      ${hasRoute ? '<div class="trip-map" id="trip-map" aria-label="이동 경로 지도"></div>' : ''}
    </section>`;
}

let mapScript = null;
export function loadNaver(clientId) {
  if (window.naver?.maps) return Promise.resolve();
  if (!mapScript) {
    mapScript = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(clientId)}&submodules=geocoder`;
      s.async = true;
      s.onload = resolve;
      s.onerror = () => { mapScript = null; reject(new Error('지도를 불러오지 못했어요.')); };
      document.head.appendChild(s);
    });
  }
  return mapScript;
}

// 지도 그리기: 숫자 핀 + 선. 실패하면 지도 칸만 숨긴다
export async function mountRouteMap(box, items, clientId) {
  const pts = routePoints(items);
  if (!box || !clientId || !pts.length) return;
  try {
    await loadNaver(clientId);
    const { maps } = window.naver;
    const path = pts.map((p) => new maps.LatLng(p.lat, p.lng));
    const map = new maps.Map(box, { center: path[0], zoom: 11 });
    const bounds = new maps.LatLngBounds();
    path.forEach((ll) => bounds.extend(ll));
    if (path.length > 1) {
      new maps.Polyline({ map, path, strokeColor: '#2474c4', strokeWeight: 4, strokeOpacity: 0.85 });
      map.fitBounds(bounds, { top: 30, right: 30, bottom: 30, left: 30 });
    }
    pts.forEach((p, i) => new maps.Marker({
      map, position: path[i],
      icon: { content: `<span class="trip-pin">${p.n}</span>`, anchor: new maps.Point(13, 13) },
    }));
  } catch { box.hidden = true; }
}
