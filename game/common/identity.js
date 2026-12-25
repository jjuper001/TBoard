// 입장할 때 "나"를 정하는 화면 (게임 공용, J-Board 로그인 화면과 같은 방식)
// - J-Board에 회원으로 로그인돼 있으면 바로 회원으로 입장
// - J-Board(또는 게임)에서 비회원으로 들어와 있으면 바로 비회원으로 입장 (서버에 등록된 이름 확인)
// - 아니면 [비회원] / [회원 로그인] 탭 화면. 비회원 탭이 먼저 (지난번에 회원으로 들어왔으면 회원 탭)
//   비회원 이름은 기기마다 하나, 서버에 등록해 다른 사람과 겹치지 않게 하고 기기에 고정 ("수정"을 눌러야 바뀜) → guest.js
// 결과: { id, name, member }  (회원 id = 회원 고유번호, 비회원 id = 탭마다 다른 임의 값 → 같은 기기의 탭 두 개도 각각 참가자)
// ?local 테스트 모드: 서버 없이 이름만 적고 입장 (이름 등록·겹침 확인 없음)
import { currentMember, login, logout } from './auth.js?v=46c870ec';
import { createGuestStore, clientRpc } from './guest.js?v=46c870ec';
import { getClient, isLocalMode } from './supabase.js?v=46c870ec';
import { cleanName, esc, NAME_MAX } from './util.js?v=46c870ec';

const ID_KEY = 'tgame-guest-id';     // 비회원 참가자 id (sessionStorage, 탭마다)
const MODE_KEY = 'tgame-login-mode'; // 지난번에 고른 입장 방식 'member' | 'guest' (localStorage)
const EMAIL_KEY = 'tgame-login-email'; // 지난번 회원 이메일 (localStorage). 비밀번호는 저장하지 않음 → 브라우저 비밀번호 저장 기능 사용
const OLD_NAME_KEY = 'tgame-name';   // 예전 게임 비회원 이름 (지금은 이름 칸 처음 값으로만 씀) · ?local 모드의 이름
const LOCAL_AS_KEY = 'tgame-as';     // ?local 모드: 이 탭에서 비회원으로 입장했는지 (sessionStorage)

// 저장소는 막혀 있을 수 있어서 모두 try로 감싼다
function read(storage, key) { try { return storage.getItem(key); } catch { return null; } }
function write(storage, key, value) { try { value == null ? storage.removeItem(key) : storage.setItem(key, value); } catch {} }

function guestId() {
  let id = read(sessionStorage, ID_KEY);
  if (!id) {
    id = 'g-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    write(sessionStorage, ID_KEY, id);
  }
  return id;
}

const asGuest = (name) => ({ id: guestId(), name, member: false });
let store = null;
const guests = () => (store ??= createGuestStore(localStorage, clientRpc(getClient)));

// J-Board 회원가입 화면 (게임은 TBoard/game/<게임>/ 아래에 있다)
const SIGNUP_URL = '../../#/signup';

/**
 * 입장 확인. 회원이거나 비회원으로 들어와 있으면 바로 onReady,
 * 아니면 container에 비회원/로그인 화면을 그리고 고르면 onReady.
 * 돌려주는 함수를 부르면 그리던 것을 멈춘다.
 */
export function resolveIdentity(container, { title = '입장하기', subtitle = '', onReady }) {
  let stopped = false;
  container.innerHTML = '<div class="id-card"><p class="id-wait">확인하는 중…</p></div>';
  (async () => {
    const member = await currentMember();
    if (stopped) return;
    if (member) return onReady({ id: member.id, name: member.name, member: true });
    let notice = '';
    if (isLocalMode()) {
      const name = cleanName(read(localStorage, OLD_NAME_KEY));
      if (read(sessionStorage, LOCAL_AS_KEY) === 'guest' && name) return onReady(asGuest(name));
    } else if (guests().entered()) {
      // 들어와 있는 이름이 서버 등록과 맞는지 확인 (연결 문제면 기기에 있는 이름으로 그냥 들어감)
      let name = guests().entered();
      try {
        const r = await guests().confirm();
        name = guests().entered() || '';
        notice = r.notice;
      } catch {}
      if (stopped) return;
      if (name) return onReady(asGuest(name));
    } else if (guests().nick()) {
      // 고정 이름은 있고 나가 있는 상태: 화면에 보여 줄 이름을 미리 서버와 맞춘다
      try { notice = (await guests().confirm()).notice; } catch {}
      if (stopped) return;
    }
    renderChoice(container, { title, subtitle, onReady, notice, isStopped: () => stopped });
  })();
  return () => { stopped = true; };
}

function renderChoice(container, { title, subtitle, onReady, notice, isStopped }) {
  const email = read(localStorage, EMAIL_KEY) ?? '';
  const mode = read(localStorage, MODE_KEY) === 'member' ? 'member' : 'guest'; // 기록이 없으면 비회원 탭 (J-Board와 같음)
  container.innerHTML = `
    <div class="id-card">
      <h2 class="id-title">${esc(title)}</h2>
      ${subtitle ? `<p class="id-sub">${esc(subtitle)}</p>` : ''}
      <div class="id-tabs" role="tablist">
        <button role="tab" data-tab="guest" aria-selected="true">비회원</button>
        <button role="tab" data-tab="member" aria-selected="false">회원 로그인</button>
      </div>
      <div class="id-pane" data-pane="guest"></div>
      <form class="id-form id-pane" data-pane="member" hidden novalidate>
        <input name="email" type="email" autocomplete="username" placeholder="이메일" aria-label="이메일" value="${esc(email)}">
        <input name="password" type="password" autocomplete="current-password" placeholder="비밀번호" aria-label="비밀번호">
        <button class="id-go">로그인하고 입장</button>
        <p class="id-note">J-Board 회원 계정으로 로그인해요. 아직 회원이 아니면 <a href="${SIGNUP_URL}">J-Board에서 가입하기</a></p>
      </form>
      <p class="id-error" role="alert">${esc(notice ?? '')}</p>
    </div>`;

  const error = container.querySelector('.id-error');
  const tabs = [...container.querySelectorAll('[data-tab]')];
  const panes = [...container.querySelectorAll('[data-pane]')];
  const [guestPane, memberForm] = panes;
  function show(tab, { keepError = false } = {}) {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === tab)));
    panes.forEach((p) => { p.hidden = p.dataset.pane !== tab; });
    if (!keepError) error.textContent = '';
    // 첫 빈칸에 커서 (이메일이 채워져 있으면 비밀번호)
    const inputs = [...container.querySelectorAll(`[data-pane="${tab}"] input`)];
    (inputs.find((i) => !i.value) ?? inputs.at(-1) ?? container.querySelector(`[data-pane="${tab}"] .id-go`))?.focus();
  }
  tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.tab)));

  const enterGuest = (name) => {
    write(localStorage, MODE_KEY, 'guest');
    if (isLocalMode()) {
      write(localStorage, OLD_NAME_KEY, name);
      write(sessionStorage, LOCAL_AS_KEY, 'guest');
    } else {
      guests().setEntered(name);
    }
    onReady(asGuest(name));
  };
  drawGuest(guestPane, { error, enterGuest, isStopped });
  show(mode, { keepError: true }); // 지난번에 고른 방식으로 시작

  memberForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = memberForm.querySelector('button');
    btn.disabled = true;
    error.textContent = '';
    try {
      const member = await login(memberForm.email.value, memberForm.password.value);
      if (isStopped()) return;
      if (!member) throw new Error('로그인하지 못했어요.');
      write(localStorage, MODE_KEY, 'member');
      write(localStorage, EMAIL_KEY, String(memberForm.email.value).trim().toLowerCase());
      onReady({ id: member.id, name: member.name, member: true });
    } catch (err) {
      error.textContent = err.message;
      btn.disabled = false;
    }
  });
}

// 비회원 탭
//   이름이 정해져 있으면: 내 이름 + [수정] + [비회원으로 입장]
//   이름이 없거나 수정 중이면: 이름 칸 (입력하는 동안 겹치는지 확인) + [이름 정하고 입장] / [취소] [저장]
function drawGuest(pane, { error, enterGuest, isStopped }, editing = false) {
  const redraw = (edit) => drawGuest(pane, { error, enterGuest, isStopped }, edit);
  if (isLocalMode()) {
    // 테스트 모드: 서버 없이 이름만
    const name = cleanName(read(localStorage, OLD_NAME_KEY)) ?? '';
    pane.innerHTML = `
      <form class="id-form" novalidate>
        <input name="name" maxlength="${NAME_MAX}" autocomplete="off" placeholder="게임에서 쓸 이름" aria-label="이름" value="${esc(name)}">
        <button class="id-go">비회원으로 입장</button>
        <p class="id-note">테스트 모드라 이름을 서버에 등록하지 않아요.</p>
      </form>`;
    const form = pane.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const n = cleanName(form.name.value);
      if (!n) { error.textContent = '이름을 적어 주세요.'; form.name.focus(); return; }
      enterGuest(n);
    });
    return;
  }

  const nick = guests().nick();
  if (nick && !editing) {
    pane.innerHTML = `
      <div class="id-form">
        <div class="id-fixed">
          <span class="id-fixed-label">내 이름</span>
          <strong class="id-fixed-name">${esc(nick)}</strong>
          <button type="button" class="id-edit">수정</button>
        </div>
        <button type="button" class="id-go">비회원으로 입장</button>
        <p class="id-note">이 기기에서 쓰는 비회원 이름이에요. J-Board 글·채팅에서도 같은 이름을 써요.</p>
      </div>`;
    pane.querySelector('.id-edit').addEventListener('click', () => {
      redraw(true);
      pane.querySelector('input')?.select();
    });
    pane.querySelector('.id-go').addEventListener('click', async (e) => {
      // 서버에 등록된 이름과 맞는지 한 번 확인하고 들어간다
      const btn = e.currentTarget;
      btn.disabled = true;
      error.textContent = '';
      try {
        const { name, notice } = await guests().confirm();
        if (isStopped()) return;
        if (name) return enterGuest(name);
        error.textContent = notice;
        redraw(true);
      } catch (err) {
        error.textContent = err.message;
        btn.disabled = false;
      }
    });
    return;
  }

  const start = nick || cleanName(read(localStorage, OLD_NAME_KEY)) || '';
  pane.innerHTML = `
    <form class="id-form" novalidate>
      <input name="name" maxlength="${NAME_MAX}" autocomplete="off" placeholder="다른 사람과 겹치지 않는 이름"
        aria-label="${editing ? '새 비회원 이름' : '비회원 이름'}" aria-describedby="id-check" value="${esc(start)}">
      <p class="id-check" id="id-check" aria-live="polite"></p>
      <div class="id-actions">
        ${editing ? '<button type="button" class="id-cancel">취소</button>' : ''}
        <button class="id-go">${editing ? '저장' : '이름 정하고 입장'}</button>
      </div>
      <p class="id-note">이름은 다른 사람과 겹칠 수 없고, 한 번 정하면 이 기기에 고정돼요 (J-Board와 같은 이름).
        나중에 바꾸려면 "수정"을 눌러 주세요.</p>
    </form>`;
  const form = pane.querySelector('form');
  const input = form.name;
  const check = pane.querySelector('.id-check');
  pane.querySelector('.id-cancel')?.addEventListener('click', () => { error.textContent = ''; redraw(false); });

  // 입력하는 동안 겹치는지 확인 (마지막 입력만 반영)
  let seq = 0;
  let timer = null;
  const showCheck = (text, kind = '') => { check.textContent = text; check.className = `id-check ${kind}`; };
  const checkName = () => {
    clearTimeout(timer);
    const name = input.value.trim();
    const my = ++seq;
    if (!name) return showCheck('');
    if (name === nick) return showCheck('지금 쓰고 있는 이름이에요.');
    showCheck('확인 중…');
    timer = setTimeout(async () => {
      try {
        const ok = await guests().available(name);
        if (my !== seq) return;
        showCheck(ok ? '✓ 쓸 수 있는 이름이에요.' : '✗ 이미 사용 중인 이름이에요.', ok ? 'ok' : 'bad');
      } catch {
        if (my === seq) showCheck('');
      }
    }, 350);
  };
  input.addEventListener('input', () => { error.textContent = ''; checkName(); });
  if (start && start !== nick) checkName();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    error.textContent = '';
    if (!name) { error.textContent = '이름을 적어 주세요.'; input.focus(); return; }
    if (editing && name === nick) return redraw(false);
    const btn = form.querySelector('.id-go');
    btn.disabled = true;
    try {
      const saved = await guests().claim(name);
      if (isStopped()) return;
      if (!editing) return enterGuest(saved);
      redraw(false);
    } catch (err) {
      error.textContent = err.message;
      btn.disabled = false;
      clearTimeout(timer);
      seq++;
      showCheck('');
    }
  });
}

/** 지금 누구로 입장했는지 보여주는 한 줄 + 로그아웃/나가기 버튼 */
export function identityBar(me, onChanged) {
  const div = document.createElement('div');
  div.className = 'id-bar';
  div.innerHTML = `
    <span class="id-me">${esc(me.name)} ${me.member ? '<span class="badge member">회원</span>' : '<span class="badge">비회원</span>'}</span>
    <button type="button">${me.member ? '로그아웃' : '나가기'}</button>`;
  div.querySelector('button').addEventListener('click', async () => {
    if (me.member) {
      if (!confirm('로그아웃할까요? J-Board에서도 로그아웃돼요.')) return;
      await logout();
    } else if (isLocalMode()) {
      write(sessionStorage, LOCAL_AS_KEY, null);
    } else {
      // 비회원 나가기: 들어와 있는 표시만 지우고 고정 이름은 남긴다 (J-Board와 같음)
      guests().setEntered('');
    }
    onChanged();
  });
  return div;
}

/** 이름 옆에 붙이는 회원 표시 (HTML) */
/** 판정 담당(방장) 표시. 권한은 없고 누가 판정을 맡는지만 보여 줌 (사용자 요청 2026-12-08 "판정 담당에게 방장 마크 달아줘") */
export const hostMark = (on) => (on ? ' <span class="host-mark" title="방장 (판정 담당)" aria-label="방장">👑</span>' : '');
export const memberMark = (p) => (p.member ? ' <span class="mark" title="J-Board 회원" aria-label="회원">✔</span>' : '');
