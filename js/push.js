// 웹 푸시 기기·웹앱 설치 (R0032, 기획 v1.7 "내 정보 → 알림": 기기 관리 + 게시판별 설정 모아 보기)
// 서비스 워커 sw.js를 등록하고, 회원 정보 화면의 "알림"·"앱 설치" 칸과 캘린더 위 설치 띠를 그린다
import { ALERT_ITEMS, BOARDS, boardTypeInfo, alertItemsFor } from './api.js';
import { hasUnsavedInput } from './writing.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
let installPrompt = null; // 크롬이 주는 "앱 설치" 이벤트 (나중에 단추로 띄운다)
const INSTALLED_KEY = 'jb-installed'; // 이 기기에서 앱으로 설치한 적이 있음 (브라우저로 열어도 "설치됨"으로 보이게)

// 알림을 받을 수 없는 까닭 (되면 '')
export function pushUnsupported() {
  if (typeof window === 'undefined') return '브라우저가 아니에요.';
  if (!window.isSecureContext) return '보안 연결(https)에서만 알림을 받을 수 있어요.';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    return ios ? '아이폰은 J-Board를 홈 화면에 추가한 앱(iOS 16.4 이상)에서 알림을 켤 수 있어요.' : '이 브라우저는 웹 알림을 지원하지 않아요. 크롬이나 삼성 인터넷을 써 주세요. (시크릿 창에서는 알림이 오지 않아요)';
  }
  return '';
}
export function isStandalone() {
  const on = Boolean(window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);
  if (on) markInstalled();
  return on;
}
function markInstalled() { try { localStorage.setItem(INSTALLED_KEY, '1'); } catch { /* 무시 */ } }
function wasInstalled() { try { return localStorage.getItem(INSTALLED_KEY) === '1'; } catch { return false; } }
const isAndroid = () => /Android/i.test(navigator.userAgent);
const isSamsung = () => /SamsungBrowser/i.test(navigator.userAgent);

// 앱 시작 때 한 번: 서비스 워커 등록 + 설치 이벤트 잡기 + 알림을 누르고 들어온 화면 열기
export function startPush() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    document.dispatchEvent(new CustomEvent('jb-install-ready'));
  });
  window.addEventListener('appinstalled', () => { markInstalled(); installPrompt = null; document.dispatchEvent(new CustomEvent('jb-install-ready')); });
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register('sw.js', { scope: './' }).catch((err) => console.warn('서비스 워커 등록 실패', err));
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data?.type !== 'open' || typeof e.data.url !== 'string' || !e.data.url.startsWith('#/') || e.data.url === location.hash) return;
    if (hasUnsavedInput() && !confirm('쓰던 내용이 있어요. 알림 화면으로 가면 사라져요.\n이동할까요? (취소해도 알림은 🔔 알림함에 남아요)')) return;
    location.hash = e.data.url;
  });
}

function keyBytes(b64) {
  const s = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function currentSub() {
  if (pushUnsupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('./');
  return reg ? reg.pushManager.getSubscription() : null;
}

// 이 기기 알림 켜기 (브라우저 허용 → 구독 → 서버에 등록)
export async function enablePush(api) {
  const why = pushUnsupported();
  if (why) throw new Error(why);
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied'
    ? '이 사이트의 알림이 차단되어 있어요. 주소창 왼쪽 아이콘(사이트 설정) › 권한 › 알림을 허용으로 바꾼 뒤 다시 눌러 주세요.'
    : '알림 허용을 눌러야 받을 수 있어요.');
  const reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
  await navigator.serviceWorker.ready;
  const key = await api.pushPublicKey();
  let sub = await reg.pushManager.getSubscription();
  const old = sub?.options?.applicationServerKey;
  if (sub && old && b64(old) !== key) { await sub.unsubscribe(); sub = null; } // 서버 키가 바뀌었으면 다시 구독
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await api.pushSubscribe(sub.toJSON());
}
// 이 기기 알림 끄기 (로그아웃할 때도 부른다 — 같은 폰을 다른 회원이 쓰면 남의 알림이 가지 않게)
export async function disablePush(api) {
  const sub = await currentSub().catch(() => null);
  if (!sub) return;
  await api.pushUnsubscribe(sub.endpoint).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}
// 이 기기가 지금 알림을 받는지 (브라우저 구독 + 서버 등록)
export async function deviceOn(api) {
  const sub = await currentSub().catch(() => null);
  if (!sub || Notification.permission !== 'granted') return false;
  const mine = await api.pushMyDevices().catch(() => []);
  return mine.some((d) => d.endpoint === sub.endpoint);
}

function deviceName(ua = '') {
  const os = /Android/i.test(ua) ? '안드로이드' : /iPhone|iPad/i.test(ua) ? '아이폰' : /Windows/i.test(ua) ? '윈도' : /Mac OS/i.test(ua) ? '맥' : /Linux/i.test(ua) ? '리눅스' : '기기';
  const br = /SamsungBrowser/i.test(ua) ? '삼성 인터넷' : /Edg\//i.test(ua) ? '엣지' : /Firefox/i.test(ua) ? '파이어폭스' : /Chrome/i.test(ua) ? '크롬' : /Safari/i.test(ua) ? '사파리' : '브라우저';
  return `${os} · ${br}`;
}
const shortTime = (iso) => {
  if (!iso) return '아직 없음';
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

// 회원 정보 화면의 "🔔 알림" (기기 관리 + 게시판별 설정 모아 보기)
export async function mountPushSettings(box, { api, toast }) {
  const why = pushUnsupported();
  const [sub, devices, alerts] = await Promise.all([why ? null : currentSub().catch(() => null), api.pushMyDevices().catch(() => []), api.boardAlerts().catch(() => ({}))]);
  const on = Boolean(sub && Notification.permission === 'granted' && devices.some((d) => d.endpoint === sub.endpoint));
  const perm = why ? 'unsupported' : Notification.permission;
  // 내가 볼 수 있는 게시판(BOARDS) 중 알림 항목이 있는 것 모두 (휴지통 제외). 켠 게시판만이 아니라 전부 보인다
  const boards = api.calendarReady() ? BOARDS.filter((b) => b.slug !== 'trash' && alertItemsFor(b.type ?? 'normal').length) : [];
  box.innerHTML = `
    <h3 class="acc-sub" id="push">🔔 알림</h3>
    ${why ? `<p class="hint" id="push-why">${esc(why)}</p>` : `
    <div class="push-device">
      <button type="button" class="pub-switch" id="push-toggle" role="switch" aria-checked="${on}">
        <span class="pub-track" aria-hidden="true"><span class="pub-knob"></span></span><span class="pub-label">이 기기에서 알림 받기</span></button>
      <small class="hint">${esc(deviceName(navigator.userAgent))}</small>
      <button type="button" class="btn btn-small" id="push-test"${on ? '' : ' disabled'}>시험 알림 보내기</button>
      ${perm === 'denied' ? '<p class="error" id="push-denied">이 사이트의 알림이 차단되어 있어요. 주소창 왼쪽 아이콘(사이트 설정) › 권한 › 알림을 허용으로 바꿔 주세요.</p>' : ''}
    </div>`}
    <h4 class="acc-sub2">내 기기 (${devices.length})</h4>
    ${devices.length ? `<ul class="push-devices" id="push-devices">${devices.map((d) => `<li><span>${d.endpoint === sub?.endpoint ? '📱 이 기기 · ' : '💻 '}${esc(deviceName(d.user_agent))}<small>마지막 알림 ${esc(shortTime(d.last_ok_at))}</small></span>
      <button type="button" class="btn btn-small btn-ghost" data-device="${d.id}">지우기</button></li>`).join('')}</ul>` : '<p class="hint" id="push-no-device">알림을 받는 기기가 없어요. 위에서 이 기기 알림을 켜 주세요.</p>'}
    <h4 class="acc-sub2">게시판별 알림</h4>
    ${boards.length ? `<ul class="push-boards" id="push-boards">${boards.map((b) => {
      const set = alerts[b.slug] ?? new Set();
      const items = alertItemsFor(b.type ?? 'normal');
      const isOn = items.some((i) => set.has(i));
      const multi = items.length > 1;
      return `<li data-slug="${esc(b.slug)}"><a href="#/board/${encodeURIComponent(b.slug)}">${esc(boardTypeInfo(b.type).icon ?? '')} ${esc(b.name)}${multi ? '' : `<small>${items.map((i) => esc(ALERT_ITEMS[i].label)).join(' · ')}</small>`}</a>
        <button type="button" class="pub-switch" role="switch" data-board="${esc(b.slug)}" aria-checked="${isOn}" aria-label="${esc(b.name)} 알림 ${isOn ? '켜짐' : '꺼짐'}"><span class="pub-track" aria-hidden="true"><span class="pub-knob"></span></span></button>
        ${multi ? `<div class="push-items">${items.map((i) => `<label class="alert-item"><input type="checkbox" data-board-item="${esc(b.slug)}" value="${i}"${set.has(i) ? ' checked' : ''}><span><strong>${esc(ALERT_ITEMS[i].label)}</strong><small>${esc(ALERT_ITEMS[i].hint)}</small></span></label>`).join('')}</div>` : ''}</li>`;
    }).join('')}</ul>` : '<p class="hint" id="push-no-board">알림을 켤 수 있는 게시판이 없어요.</p>'}
    <p class="hint">게시판마다 켜면 그 게시판의 알림 항목이 모두 켜져요 (기본은 꺼짐, 내가 쓴 글은 알리지 않아요). 항목이 여러 개인 게시판(캘린더)은 아래 체크로 나눠 고를 수 있어요.</p>
    <p class="hint">💬 댓글 · 💭 채팅 알림은 다음 단계예요. 알림이 늦거나 안 오면: ① 주소창 왼쪽 아이콘 › 권한 › 알림 허용 ② 폰 설정 › 배터리 › J-Board(또는 크롬) 절전 제외. 알림은 설정한 시각 즈음에 와요(폰이 절전 중이면 조금 늦을 수 있어요). 로그아웃하면 이 기기 알림은 꺼져요.</p>`;
  const redraw = () => mountPushSettings(box, { api, toast });
  box.querySelector('#push-toggle')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const turnOn = btn.getAttribute('aria-checked') !== 'true';
    btn.disabled = true;
    try {
      if (turnOn) { await enablePush(api); toast('이 기기로 알림을 받아요.'); } else { await disablePush(api); toast('이 기기 알림을 껐어요.'); }
      await redraw();
    } catch (err) {
      toast(err.message);
      btn.disabled = false;
    }
  });
  box.querySelector('#push-test')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      const r = await api.pushTest();
      toast(`시험 알림을 보냈어요 (기기 ${r.sent}대). 🔔 알림함에도 남아요.`);
    } catch (err) { toast(err.message); }
    setTimeout(() => { btn.disabled = false; }, 3000);
  });
  box.querySelector('#push-boards')?.addEventListener('change', async (e) => {
    const cb = e.target.closest('[data-board-item]');
    if (!cb) return;
    const slug = cb.dataset.boardItem;
    const b = BOARDS.find((x) => x.slug === slug);
    cb.disabled = true;
    try {
      await api.setBoardAlert(slug, cb.value, cb.checked);
      const any = [...box.querySelectorAll(`[data-board-item="${slug}"]`)].some((c) => c.checked);
      const sw = box.querySelector(`.pub-switch[data-board="${slug}"]`);
      sw?.setAttribute('aria-checked', String(any));
      sw?.setAttribute('aria-label', `${b?.name ?? slug} 알림 ${any ? '켜짐' : '꺼짐'}`);
      toast(`${ALERT_ITEMS[cb.value].label} 알림을 ${cb.checked ? '켰어요' : '껐어요'}.`);
    } catch (err) { cb.checked = !cb.checked; toast(err.message); }
    cb.disabled = false;
  });
  box.querySelector('#push-boards')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('.pub-switch[data-board]');
    if (!btn) return;
    const slug = btn.dataset.board;
    const b = BOARDS.find((x) => x.slug === slug);
    const turnOn = btn.getAttribute('aria-checked') !== 'true';
    btn.disabled = true;
    try {
      for (const i of alertItemsFor(b?.type ?? 'normal')) await api.setBoardAlert(slug, i, turnOn);
      box.querySelectorAll(`[data-board-item="${slug}"]`).forEach((c) => { c.checked = turnOn; });
      btn.setAttribute('aria-checked', String(turnOn));
      btn.setAttribute('aria-label', `${b?.name ?? slug} 알림 ${turnOn ? '켜짐' : '꺼짐'}`);
      toast(`${b?.name ?? slug} 알림을 ${turnOn ? '켰어요' : '껐어요'}.`);
    } catch (err) { toast(err.message); }
    btn.disabled = false;
  });
  box.querySelector('#push-devices')?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-device]');
    if (!b || !confirm('이 기기로 알림을 그만 보낼까요?')) return;
    try { await api.pushDeleteDevice(b.dataset.device); toast('기기를 지웠어요.'); await redraw(); } catch (err) { toast(err.message); }
  });
}

// 설치 방법 안내 (크롬은 설치 창, 삼성 인터넷은 메뉴 안내)
function installHelp() {
  if (isSamsung()) return '삼성 인터넷: 메뉴(≡) › <strong>현재 페이지 추가</strong> › <strong>홈 화면</strong>, 또는 주소창의 설치 아이콘을 누르면 J-Board가 앱처럼 열려요.';
  return '크롬 메뉴(⋮) › <strong>홈 화면에 추가</strong> 또는 <strong>앱 설치</strong>를 누르면 J-Board가 앱처럼 열려요.';
}
async function runInstall() {
  const p = installPrompt;
  if (!p) return false;
  installPrompt = null;
  p.prompt();
  await p.userChoice.catch(() => null);
  return true;
}

// 회원 정보의 "📲 앱 설치" 칸
export function mountInstall(box) {
  const draw = () => {
    if (isStandalone() || wasInstalled()) {
      box.innerHTML = `<h3 class="acc-sub">📲 앱 설치</h3><p class="hint" id="install-done">${isStandalone() ? 'J-Board를 앱으로 열고 있어요.' : 'J-Board가 이 기기에 설치되어 있어요.'}</p>`;
      return;
    }
    box.innerHTML = `
      <h3 class="acc-sub">📲 앱 설치</h3>
      ${installPrompt ? '<button type="button" class="btn btn-primary btn-small" id="install-btn">J-Board 앱 설치</button>' : ''}
      <p class="hint" id="install-help">${installPrompt ? '홈 화면에 J-Board 아이콘이 생기고 앱처럼 열려요. 브라우저로도 그대로 쓸 수 있어요.' : installHelp()}</p>`;
    box.querySelector('#install-btn')?.addEventListener('click', async () => { await runInstall(); draw(); });
  };
  draw();
  document.addEventListener('jb-install-ready', draw);
  return () => document.removeEventListener('jb-install-ready', draw);
}
