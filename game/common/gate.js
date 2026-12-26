// 운영 서버 문지기: 관리자가 서버 관리에서 운영 서버의 "오락실"이나 "로그인"을 끄면 게임 화면을 열지 않는다
// (사용자 결정 2026-12-26 "게임 주소도 막기", 로그인은 "모두 막히게 바꾸기")
// - 모든 게임 화면(html)의 <head> 맨 앞에 넣는다. 게임 코드는 직접 부르지 않고 data-app에 적으면, 열어도 될 때 이 파일이 시작시킨다:
//     <script src="../common/gate.js" data-app="js/app.js"></script>      (게임 목록처럼 코드가 없는 화면은 data-app 없이)
//   type="module"·defer를 붙이지 않는다 (화면이 그려지기 전에 가려야 해서). 빠뜨리면 tests/gate.test.js가 알려 준다
// - 화면을 열 때 한 번만 본다. 하던 판은 끊지 않고, 다음에 열 때부터 막는다
(() => {
  const PROD_HOST = 'j-board.github.io';      // 개발 서버·로컬은 늘 열려 있고 설정을 읽지도 않는다
  const KEY = 'jb-prod-settings';             // 게시판(J-Board)과 같이 쓰는 기억 (예외 키)
  // 막는 스위치와 문구(게시판과 같게). 둘 다 꺼졌으면 앞의 것을 보인다
  const SWITCHES = [
    ['prod_login', '지금은 이 사이트를 쓸 수 없어요.'],
    ['prod_arcade', '지금은 이 사이트에서 오락실을 열 수 없어요.'],
  ];
  const WAIT_MS = 2000;                       // 이만큼 답이 없으면 기억한 값으로 정한다
  const SLOW_MS = 500;                        // 이보다 늦으면 "여는 중…"을 보인다

  const me = document.currentScript;
  const app = me.dataset.app;
  const home = new URL('../../', me.src).href; // game/common/gate.js → 사이트 첫 화면
  const root = document.documentElement;

  const whenParsed = (fn) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn, { once: true }) : fn());
  let started = false;
  function startApp() {
    if (!app || started) return;
    started = true;
    whenParsed(() => {
      const s = document.createElement('script');
      s.type = 'module';
      s.src = app;
      document.body.appendChild(s);
    });
  }

  if (location.hostname !== PROD_HOST) { startApp(); return; }

  const style = document.createElement('style');
  style.textContent = `
    html[data-gate] body > :not(#arcade-gate) { display: none !important; }
    #arcade-gate { position: fixed; inset: 0; z-index: 2147483647; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px;
      padding: 24px; text-align: center; background: #f6f3ec; color: #1f2328; font: 1.05rem/1.6 system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; }
    #arcade-gate p { margin: 0; word-break: keep-all; }
    #arcade-gate a { padding: 12px 22px; border-radius: 12px; background: #2f6fd0; color: #fff; text-decoration: none; font-weight: 700; }
    @media (prefers-color-scheme: dark) { #arcade-gate { background: #16181c; color: #e8e6e3; } }`;
  document.head.appendChild(style);

  let box = null;
  let state = '';                             // 'wait' | 'open' | 'closed'
  function cover(text, link) {
    whenParsed(() => {
      if (state === 'open') return;
      if (!box) { box = document.createElement('div'); box.id = 'arcade-gate'; box.setAttribute('role', 'status'); }
      box.replaceChildren();
      const p = document.createElement('p');
      p.textContent = text;
      box.append(p);
      if (link) { const a = document.createElement('a'); a.href = home; a.textContent = '첫 화면으로'; box.append(a); }
      document.body.append(box);
    });
  }
  function open() {
    state = 'open';
    root.removeAttribute('data-gate');
    box?.remove();
    startApp();
  }
  function close(text) {
    state = 'closed';
    root.setAttribute('data-gate', 'closed');
    cover(text, true);
  }

  function remembered() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    } catch { return {}; }
  }
  // 끈 스위치의 문구, 열어도 되면 ''. 없는 칸은 켬으로 본다
  const closedText = (set) => SWITCHES.find(([name]) => set[name] === false)?.[1] ?? '';
  // 새로 읽은 스위치 칸만 바꾸고 게시판이 쓰는 다른 칸은 그대로 둔다
  function remember(set) {
    const read = Object.fromEntries(SWITCHES.map(([name]) => [name, set[name] !== false]));
    try { localStorage.setItem(KEY, JSON.stringify({ ...remembered(), ...read })); } catch { /* 저장 못 해도 이번 화면은 정해졌다 */ }
  }
  // → { prod_login, prod_arcade, … }. 읽지 못하면 던진다
  async function readSettings() {
    const { SUPABASE_URL, SUPABASE_KEY } = await import('./config.js?v=651f27c');
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/server_settings`, {
      method: 'POST', cache: 'no-store', headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' }, body: '{}',
    });
    if (!res.ok) throw new Error(`server_settings ${res.status}`);
    const set = await res.json();
    if (!set || typeof set !== 'object' || Array.isArray(set)) throw new Error('server_settings: 모르는 모양');
    return set;
  }

  function decide(set) {
    const text = closedText(set);
    if (text) close(text); else open();
  }
  function check() {
    state = 'wait';
    root.setAttribute('data-gate', 'wait');
    const slow = setTimeout(() => { if (state === 'wait') cover('여는 중…'); }, SLOW_MS);
    const byMemory = () => {
      if (state !== 'wait') return;
      clearTimeout(slow);
      decide(remembered());
    };
    const late = setTimeout(byMemory, WAIT_MS);
    readSettings().then((set) => {
      clearTimeout(slow);
      clearTimeout(late);
      remember(set);
      // 답이 늦게 와서 이미 열었으면 하던 것을 끊지 않는다 (기억했으니 다음에 열 때 막힌다)
      if (state === 'open') return;
      decide(set);
    }).catch(() => { clearTimeout(late); byMemory(); });
  }

  check();
  // 뒤로 가기로 브라우저가 기억해 둔 화면이 그대로 돌아올 때: 하던 판이 없는 화면(게임 목록, 막힌 화면)만 다시 본다
  addEventListener('pageshow', (e) => { if (e.persisted && !started) check(); });
})();
