// 첫 화면 오른쪽 위 시간·날씨 (2026-12-20 사용자 요청, 날씨 위치는 사용자 결정 "서울 고정")
// 날씨: Open-Meteo(키 없음, https://open-meteo.com) 처음엔 서울 → 📍 위치 확인 단추를 누르면 그때 위치 권한을 묻고 그 위치 날씨로 (2026-12-20 사용자 요청).
//   좌표는 소수 둘째 자리(약 1km)로 줄여 보내고 이 기기에 기억. 거절·실패하면 지금 날씨 그대로. 30분 동안 기억, 못 받으면 시간만
// 시간: 한국 시간, 30초마다 다시 그림. 첫 화면(body[data-screen="home"])에서만 보인다 (CSS)
// 계산 함수(weatherInfo·clockText·weatherUrl)는 DOM 없이 시험에서 부른다

export const SEOUL = { lat: 37.57, lon: 126.98, name: '서울' };
const CACHE_KEY = 'jb-weather';
const PLACE_KEY = 'jb-weather-place';
// 위치 좌표를 소수 둘째 자리로 (약 1km, 날씨에는 충분하고 정확한 위치는 보내지 않는다)
export function roundPlace(lat, lon) {
  return { lat: Math.round(Number(lat) * 100) / 100, lon: Math.round(Number(lon) * 100) / 100, name: '내 위치' };
}
function readPlace() {
  try { const p = JSON.parse(localStorage.getItem(PLACE_KEY) || 'null'); if (p && Number.isFinite(p.lat) && Number.isFinite(p.lon)) return p; } catch { /* 무시 */ }
  return SEOUL;
}
const CACHE_MS = 30 * 60 * 1000;

export function weatherUrl({ lat, lon } = SEOUL) {
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FSeoul&forecast_days=1`;
}

// WMO 날씨 코드 → 아이콘·이름 (https://open-meteo.com/en/docs "WMO Weather interpretation codes")
export function weatherInfo(code, isDay = true) {
  const c = Number(code);
  if (c === 0) return { icon: isDay ? '☀️' : '🌙', label: '맑음' };
  if (c === 1 || c === 2) return { icon: isDay ? '🌤️' : '☁️', label: '구름 조금' };
  if (c === 3) return { icon: '☁️', label: '흐림' };
  if (c === 45 || c === 48) return { icon: '🌫️', label: '안개' };
  if ([51, 53, 55, 56, 57].includes(c)) return { icon: '🌦️', label: '이슬비' };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(c)) return { icon: '🌧️', label: '비' };
  if ([71, 73, 75, 77, 85, 86].includes(c)) return { icon: '🌨️', label: '눈' };
  if ([95, 96, 99].includes(c)) return { icon: '⛈️', label: '뇌우' };
  return { icon: '🌡️', label: '날씨' };
}

// 한국 시간 → { time: '14:05', date: '12월 20일 (일)' }
export function clockText(now = Date.now()) {
  const d = new Date(now + 9 * 3600e3);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    date: `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${'일월화수목금토'[d.getUTCDay()]})`,
  };
}

// Open-Meteo 응답 → { temp, max, min, code, isDay } (모르는 모양이면 null)
export function readWeather(json) {
  const cur = json?.current;
  const t = Number(cur?.temperature_2m);
  if (!cur || !Number.isFinite(t)) return null;
  const max = Number(json?.daily?.temperature_2m_max?.[0]);
  const min = Number(json?.daily?.temperature_2m_min?.[0]);
  return { temp: Math.round(t), max: Number.isFinite(max) ? Math.round(max) : null, min: Number.isFinite(min) ? Math.round(min) : null, code: cur.weather_code, isDay: cur.is_day !== 0 };
}

async function loadWeather(place, { fresh = false, fetchFn = globalThis.fetch } = {}) {
  const key = `${place.lat},${place.lon}`;
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (!fresh && saved && saved.key === key && Date.now() - saved.at < CACHE_MS && saved.w) return saved.w;
  } catch { /* 무시 */ }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetchFn(weatherUrl(place), { signal: ctrl.signal });
    if (!res.ok) return null;
    const w = readWeather(await res.json());
    if (w) { try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), key, w })); } catch { /* 무시 */ } }
    return w;
  } catch { return null; } finally { clearTimeout(timer); }
}

let started = false;
// box: index.html의 #home-widget. 한 번만 시작한다 (첫 화면이 아닐 때는 CSS가 숨긴다)
export function startHomeWidget(box = document.getElementById('home-widget')) {
  if (!box || started) return;
  started = true;
  let weather = null;
  let place = readPlace();
  let status = ''; // 위치 찾는 중·실패 안내
  const draw = () => {
    const c = clockText();
    const w = weather ? weatherInfo(weather.code, weather.isDay) : null;
    box.innerHTML = `<div class="hw-time"><strong>${c.time}</strong><span>${c.date}</span></div>${w ? `
      <div class="hw-weather" title="${place.name} · ${w.label}"><span class="hw-icon" aria-hidden="true">${w.icon}</span><strong>${weather.temp}°</strong><span class="hw-place">${place.name} ${w.label}${weather.max != null ? ` · ${weather.max}° / ${weather.min}°` : ''}</span></div>` : ''}
      <button type="button" class="hw-locate" id="hw-locate" title="지금 위치의 날씨로" aria-label="위치 확인: 지금 위치의 날씨로 바꾸기"${status === 'finding' ? ' disabled' : ''}>📍 ${status === 'finding' ? '위치 찾는 중…' : status === 'fail' ? '위치를 못 찾았어요' : '위치 확인'}</button>`;
    box.setAttribute('aria-label', `지금 ${c.date} ${c.time}${w ? `, ${place.name} ${w.label} ${weather.temp}도` : ''}`);
  };
  draw();
  setInterval(draw, 30_000);
  const refresh = async (fresh = false) => { const w = await loadWeather(place, { fresh }); if (w) { weather = w; draw(); } };
  refresh();
  setInterval(refresh, CACHE_MS);
  // 📍 위치 확인: 누를 때만 위치 권한을 묻는다. 찾으면 그 위치 날씨로 바꾸고 기억, 거절·실패면 지금 날씨 그대로
  box.addEventListener('click', (e) => {
    if (!e.target.closest('#hw-locate') || status === 'finding') return;
    if (!navigator.geolocation) { status = 'fail'; draw(); return; }
    status = 'finding';
    draw();
    navigator.geolocation.getCurrentPosition(async (pos) => {
      place = roundPlace(pos.coords.latitude, pos.coords.longitude);
      try { localStorage.setItem(PLACE_KEY, JSON.stringify(place)); } catch { /* 무시 */ }
      status = '';
      await refresh(true);
      draw();
    }, () => { status = 'fail'; draw(); setTimeout(() => { if (status === 'fail') { status = ''; draw(); } }, 4000); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 });
  });
}
