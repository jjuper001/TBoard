// 첫 화면 오른쪽 위 시간·날씨 (2026-12-20 사용자 요청, 날씨 위치는 사용자 결정 "서울 고정")
// 모양(2026-12-20 사용자 요청): 날씨마다 그림이 바뀌는 카드, 글자는 영어, 지역 옆 ⊙ = 위치 확인, 기온 옆 위 최고·아래 최저
// 날씨: Open-Meteo(키 없음, https://open-meteo.com) 처음엔 서울 → ⊙ 위치 확인 단추를 누르면 그때 위치 권한을 묻고 그 위치 날씨로 (2026-12-20 사용자 요청).
//   좌표는 소수 둘째 자리(약 1km)로 줄여 보내고 이 기기에 기억. 거절·실패하거나 그 위치 날씨를 못 받으면 서울로. 30분 동안 기억, 못 받으면 시간만
// 시간: 한국 시간, 30초마다 다시 그림. 첫 화면(body[data-screen="home"])에서만 보인다 (CSS)
// 계산 함수(weatherInfo·clockText·weatherUrl)는 DOM 없이 시험에서 부른다

export const SEOUL = { lat: 37.57, lon: 126.98, name: 'Seoul' };
const CACHE_KEY = 'jb-weather';
const PLACE_KEY = 'jb-weather-place';
// 위치 좌표를 소수 둘째 자리로 (약 1km, 날씨에는 충분하고 정확한 위치는 보내지 않는다)
export function roundPlace(lat, lon) {
  return { lat: Math.round(Number(lat) * 100) / 100, lon: Math.round(Number(lon) * 100) / 100, name: 'My location' };
}
function readPlace() {
  try { const p = JSON.parse(localStorage.getItem(PLACE_KEY) || 'null'); if (p && Number.isFinite(p.lat) && Number.isFinite(p.lon)) return p; } catch { /* 무시 */ }
  return SEOUL;
}
const CACHE_MS = 30 * 60 * 1000;

export function weatherUrl({ lat, lon } = SEOUL) {
  return `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FSeoul&forecast_days=1`;
}

// WMO 날씨 코드 → 카드 그림(scene)·아이콘·영어 이름 (https://open-meteo.com/en/docs "WMO Weather interpretation codes")
// 2026-12-20 사용자 요청: 보내 준 날씨 카드 그림처럼, 글자는 모두 영어. 밤에는 맑음·구름 조금만 달 그림
export function weatherInfo(code, isDay = true) {
  const c = Number(code);
  if (c === 0) return isDay ? { scene: 'sun', icon: 'sun', label: 'Sunny' } : { scene: 'night', icon: 'moon', label: 'Clear' };
  if (c === 1 || c === 2) return isDay ? { scene: 'sun', icon: 'pcloud', label: 'Partly Cloudy' } : { scene: 'night', icon: 'pcloud', label: 'Partly Cloudy' };
  if (c === 3) return { scene: 'cloud', icon: 'cloud', label: 'Cloudy' };
  if (c === 45 || c === 48) return { scene: 'cloud', icon: 'fog', label: 'Foggy' };
  if ([51, 53, 55, 56, 57].includes(c)) return { scene: 'rain', icon: 'rain', label: 'Drizzle' };
  if ([61, 63, 66, 80, 81].includes(c)) return { scene: 'rain', icon: 'rain', label: 'Rain' };
  if ([65, 67, 82].includes(c)) return { scene: 'rain', icon: 'rain', label: 'Heavy Rain' };
  if ([71, 73, 77, 85].includes(c)) return { scene: 'snow', icon: 'snow', label: 'Snowy' };
  if ([75, 86].includes(c)) return { scene: 'snow2', icon: 'snow', label: 'Heavy Snow' };
  if ([95, 96, 99].includes(c)) return { scene: 'rain', icon: 'storm', label: 'Thunderstorm' };
  return { scene: 'cloud', icon: 'cloud', label: 'Weather' };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// 한국 시간 → { time: '14:05', date: 'December 20, 2026' }
export function clockText(now = Date.now()) {
  const d = new Date(now + 9 * 3600e3);
  const pad = (n) => String(n).padStart(2, '0');
  return {
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    date: `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`,
  };
}

// 화면에 보일 지역 이름: 서울이면 Seoul, 위치 확인으로 찾은 곳은 My location
export function placeName(place) {
  return place && place.lat === SEOUL.lat && place.lon === SEOUL.lon ? 'Seoul' : 'My location';
}

// 선 아이콘 (currentColor)
const ICONS = {
  loc: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  pcloud: '<path d="M10 4.5a4 4 0 0 0-3.6 5.7"/><path d="M8 19h9a3.5 3.5 0 0 0 .4-7 5 5 0 0 0-9.6 1.2A3 3 0 0 0 8 19z"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>',
  fog: '<path d="M7 13h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 13z"/><path d="M4 17h16M6 21h12"/>',
  rain: '<path d="M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>',
  snow: '<path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5"/>',
  storm: '<path d="M7 14h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 14z"/><path d="M12 14l-2 4h3l-2 4"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k] || ICONS.cloud}</svg>`;

// 카드 그림 (172×196 기준 svg, 그림 파일 없이)
const FLAKE = '<path d="M0-9V9M-7.8-4.5L7.8 4.5M7.8-4.5L-7.8 4.5M-2.5-7L0-4.5 2.5-7M-2.5 7L0 4.5 2.5 7"/>';
const dots = (list, r, op = 1) => list.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" opacity="${op}"/>`).join('');
const rays = Array.from({ length: 18 }, (_, i) => {
  const a = (i * 20) * Math.PI / 180, b = (i * 20 + 9) * Math.PI / 180, f = (v) => v.toFixed(1);
  return `<path d="M138 30L${f(138 + 300 * Math.cos(a))} ${f(30 + 300 * Math.sin(a))}L${f(138 + 300 * Math.cos(b))} ${f(30 + 300 * Math.sin(b))}Z" fill="#fff" opacity=".07"/>`;
}).join('');
const drops = Array.from({ length: 22 }, (_, i) => `<path d="M${(i * 13) % 180} ${50 + (i * 37) % 90}l-7 26" stroke="#c8d6e2" stroke-width="1" opacity=".55"/>`).join('');
const SCENES = {
  sun: `<defs><radialGradient id="hw-sg"><stop offset="0" stop-color="#ffd25e"/><stop offset="1" stop-color="#f9b445"/></radialGradient></defs><rect width="172" height="196" fill="#f6736d"/>${rays}<circle cx="138" cy="30" r="96" fill="#fb9a6c" opacity=".35"/><circle cx="138" cy="30" r="70" fill="#fda768" opacity=".45"/><circle cx="138" cy="30" r="48" fill="url(#hw-sg)"/>`,
  night: `<rect width="172" height="196" fill="#16355a"/><circle cx="122" cy="72" r="58" fill="#1e4471"/><circle cx="122" cy="72" r="42" fill="#28558a"/><circle cx="122" cy="72" r="27" fill="#f6cd5a"/><circle cx="114" cy="64" r="6" fill="#e8b947"/><circle cx="130" cy="80" r="4" fill="#e8b947"/><circle cx="126" cy="62" r="2.5" fill="#e8b947"/>${dots([[20, 92], [60, 30], [90, 120], [40, 170], [156, 18], [80, 8], [10, 140], [110, 175]], 1.1, 0.85)}<path d="M152 112l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#fff" opacity=".9"/>`,
  cloud: '<rect width="172" height="196" fill="#4c97d8"/><path d="M0 20C30 0 60 30 90 12S150 10 172 0V60C140 40 110 70 80 52S20 60 0 70Z" fill="#5fb0e0"/><path d="M0 70C40 50 70 85 110 62S160 70 172 58V120C130 100 100 128 60 112S10 118 0 124Z" fill="#62c0dd"/><path d="M0 120C40 104 80 136 120 114S165 122 172 112V196H0Z" fill="#7dd7df"/><path d="M0 150C40 132 90 165 130 145S168 150 172 146V196H0Z" fill="#a1e6e6"/>',
  rain: `<rect width="172" height="196" fill="#4a5d70"/><path d="M0 0H172V48C150 64 120 40 96 56S40 52 20 64 0 58 0 58Z" fill="#283746"/><path d="M0 0H172V22C140 40 110 18 80 34S20 26 0 38Z" fill="#1c2833"/>${drops}<path d="M0 150C40 132 80 160 120 142S165 146 172 140V196H0Z" fill="#3a4c5e"/><path d="M0 172C50 156 90 182 130 166S168 168 172 164V196H0Z" fill="#2e3e4e"/>`,
  snow: `<rect width="172" height="196" fill="#9fbfdf"/><path d="M100 40c6-14 26-14 30-2 10-6 24 0 22 12H96c-4-4 0-10 4-10z" fill="#dce8f5"/><path d="M118 90c5-10 20-10 23-1 8-4 18 1 16 9h-42c-3-3 0-8 3-8z" fill="#dce8f5" opacity=".8"/>${dots([[18, 100], [60, 40], [150, 120], [90, 135], [30, 60], [140, 20], [75, 95]], 1.6)}<path d="M0 182C40 172 80 188 120 178S165 180 172 176V196H0Z" fill="#dfeaf5"/><path d="M0 190C50 184 100 194 140 188S168 189 172 188V196H0Z" fill="#f3f7fb"/>`,
  snow2: `<rect width="172" height="196" fill="#a6c8e8"/><g stroke="#fff" stroke-width="1.6" stroke-linecap="round" fill="none">${[[140, 28, 1], [118, 62, 0.7], [150, 86, 0.9], [120, 124, 1.1], [158, 140, 0.6], [24, 150, 0.5]].map(([x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})">${FLAKE}</g>`).join('')}</g><path d="M0 184C50 174 100 190 140 180S168 182 172 180V196H0Z" fill="#e3eef8"/><path d="M0 191C50 186 100 195 140 189S168 190 172 189V196H0Z" fill="#f6f9fc"/>`,
};
export const WEATHER_SCENES = Object.keys(SCENES);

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
  let status = ''; // 'finding' = 위치 찾는 중
  const draw = () => {
    const c = clockText();
    const w = weather ? weatherInfo(weather.code, weather.isDay) : null;
    const scene = w ? w.scene : 'cloud'; // 날씨를 못 받으면 흐림 그림에 시간만
    const name = status === 'finding' ? 'Locating…' : placeName(place);
    box.dataset.scene = scene;
    box.innerHTML = `<svg class="hw-scene" viewBox="0 0 172 196" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${SCENES[scene]}</svg>
      <div class="hw-time">${c.time}</div><div class="hw-date">${c.date}</div>
      <div class="hw-place"><span>${name}</span><button type="button" class="hw-locate" id="hw-locate" title="Use my location" aria-label="Use my location"${status === 'finding' ? ' disabled' : ''}>${icon('loc')}</button></div>
      ${w ? `<div class="hw-cond">${icon(w.icon)}<span>${w.label}</span></div>
      <div class="hw-temps"><span class="hw-temp">${weather.temp}°</span>${weather.max != null ? `<span class="hw-hl"><span class="hw-max">${weather.max}°</span><span class="hw-min">${weather.min}°</span></span>` : ''}</div>` : ''}`;
    box.setAttribute('aria-label', `${c.date} ${c.time}${w ? `, ${placeName(place)} ${w.label} ${weather.temp}°${weather.max != null ? `, high ${weather.max}°, low ${weather.min}°` : ''}` : ''}`);
  };
  draw();
  setInterval(draw, 30_000);
  const refresh = async (fresh = false) => { const w = await loadWeather(place, { fresh }); if (w) { weather = w; draw(); } return w; };
  setInterval(refresh, CACHE_MS);
  // 위치를 못 가져오면(거절·실패·날씨 없음) 서울로 (2026-12-20 사용자 요청)
  const useSeoul = async () => {
    place = SEOUL;
    status = '';
    try { localStorage.removeItem(PLACE_KEY); } catch { /* 무시 */ }
    draw();
    await refresh();
  };
  // 처음: 기억한 위치(없으면 서울) 날씨. 기억한 위치 날씨를 못 받으면 서울로
  refresh().then((w) => { if (!w && place !== SEOUL) useSeoul(); });
  // ⊙ 위치 확인: 누를 때만 위치 권한을 묻는다. 찾으면 그 위치 날씨로 바꾸고 기억, 거절·실패면 서울
  box.addEventListener('click', (e) => {
    if (!e.target.closest('#hw-locate') || status === 'finding') return;
    if (!navigator.geolocation) { useSeoul(); return; }
    status = 'finding';
    draw();
    navigator.geolocation.getCurrentPosition(async (pos) => {
      place = roundPlace(pos.coords.latitude, pos.coords.longitude);
      status = '';
      const w = await loadWeather(place, { fresh: true });
      if (w) {
        weather = w;
        try { localStorage.setItem(PLACE_KEY, JSON.stringify(place)); } catch { /* 무시 */ }
        draw();
      } else useSeoul(); // 그 위치 날씨를 못 받으면 서울
    }, useSeoul, { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 });
  });
}
