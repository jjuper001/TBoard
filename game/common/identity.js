// 입장할 때 "나"를 정하는 화면 (게임 공용)
// - TTT 카페에 로그인되어 있으면 바로 회원으로 입장
// - 아니면 [회원 로그인] / [비회원] 중에서 골라 입장
// 결과: { id, name, member }  (회원 id = 회원 고유번호, 비회원 id = 탭마다 다른 임의 값)
import { currentMember, login, logout } from './auth.js';
import { cleanName, esc, NAME_MAX } from './util.js';

const NAME_KEY = 'tgame-name';      // 비회원 이름 (localStorage)
const ID_KEY = 'tgame-guest-id';    // 비회원 id (sessionStorage, 탭마다)
const AS_KEY = 'tgame-as';          // 이 탭에서 비회원으로 입장했는지 (sessionStorage)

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

const guest = (name) => ({ id: guestId(), name, member: false });
const savedGuestName = () => cleanName(read(localStorage, NAME_KEY));

// TTT 카페 회원가입 화면 (게임은 TBoard/game/<게임>/ 아래에 있다)
const SIGNUP_URL = '../../#/signup';

/**
 * 입장 확인. 회원이면(또는 이 탭에서 이미 비회원으로 입장했으면) 바로 onReady,
 * 아니면 container에 로그인/비회원 화면을 그리고 고르면 onReady.
 * 돌려주는 함수를 부르면 그리던 것을 멈춘다.
 */
export function resolveIdentity(container, { title = '입장하기', subtitle = '', onReady }) {
  let stopped = false;
  container.innerHTML = '<div class="id-card"><p class="id-wait">확인하는 중…</p></div>';
  currentMember().then((member) => {
    if (stopped) return;
    if (member) return onReady({ id: member.id, name: member.name, member: true });
    const name = savedGuestName();
    if (read(sessionStorage, AS_KEY) === 'guest' && name) return onReady(guest(name));
    renderChoice(container, { title, subtitle, onReady, isStopped: () => stopped });
  });
  return () => { stopped = true; };
}

function renderChoice(container, { title, subtitle, onReady, isStopped }) {
  const name = savedGuestName() ?? '';
  container.innerHTML = `
    <div class="id-card">
      <h2 class="id-title">${esc(title)}</h2>
      ${subtitle ? `<p class="id-sub">${esc(subtitle)}</p>` : ''}
      <div class="id-tabs" role="tablist">
        <button role="tab" data-tab="member" aria-selected="true">회원 로그인</button>
        <button role="tab" data-tab="guest" aria-selected="false">비회원</button>
      </div>
      <form class="id-form" data-pane="member" novalidate>
        <input name="email" type="email" autocomplete="email" placeholder="이메일" aria-label="이메일">
        <input name="password" type="password" autocomplete="current-password" placeholder="비밀번호" aria-label="비밀번호">
        <button class="id-go">로그인하고 입장</button>
        <p class="id-note">TTT 카페 회원 계정으로 로그인해요. 아직 회원이 아니면 <a href="${SIGNUP_URL}">카페에서 가입하기</a></p>
      </form>
      <form class="id-form" data-pane="guest" hidden novalidate>
        <input name="name" maxlength="${NAME_MAX}" autocomplete="nickname" placeholder="게임에서 쓸 이름" aria-label="이름" value="${esc(name)}">
        <button class="id-go">비회원으로 입장</button>
        <p class="id-note">이름만 정하면 바로 시작해요.</p>
      </form>
      <p class="id-error" role="alert"></p>
    </div>`;

  const error = container.querySelector('.id-error');
  const tabs = [...container.querySelectorAll('[data-tab]')];
  const panes = [...container.querySelectorAll('[data-pane]')];
  function show(tab) {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.tab === tab)));
    panes.forEach((p) => { p.hidden = p.dataset.pane !== tab; });
    error.textContent = '';
    container.querySelector(`[data-pane="${tab}"] input`).focus();
  }
  tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.tab)));
  // 비회원 이름이 저장돼 있으면 비회원 탭부터
  if (name) show('guest');

  const [memberForm, guestForm] = panes;
  memberForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = memberForm.querySelector('button');
    btn.disabled = true;
    error.textContent = '';
    try {
      const member = await login(memberForm.email.value, memberForm.password.value);
      if (isStopped()) return;
      if (!member) throw new Error('로그인하지 못했어요.');
      onReady({ id: member.id, name: member.name, member: true });
    } catch (err) {
      error.textContent = err.message;
      btn.disabled = false;
    }
  });
  guestForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = cleanName(guestForm.name.value);
    if (!n) {
      error.textContent = '이름을 적어 주세요.';
      guestForm.name.focus();
      return;
    }
    write(localStorage, NAME_KEY, n);
    write(sessionStorage, AS_KEY, 'guest');
    onReady(guest(n));
  });
}

/** 지금 누구로 입장했는지 보여주는 한 줄 + 로그아웃/바꾸기 버튼 */
export function identityBar(me, onChanged) {
  const div = document.createElement('div');
  div.className = 'id-bar';
  div.innerHTML = `
    <span class="id-me">${esc(me.name)} ${me.member ? '<span class="badge member">회원</span>' : '<span class="badge">비회원</span>'}</span>
    <button type="button">${me.member ? '로그아웃' : '바꾸기'}</button>`;
  div.querySelector('button').addEventListener('click', async () => {
    if (me.member) {
      if (!confirm('로그아웃할까요? TTT 카페에서도 로그아웃돼요.')) return;
      await logout();
    }
    write(sessionStorage, AS_KEY, null);
    onChanged();
  });
  return div;
}

/** 이름 옆에 붙이는 회원 표시 (HTML) */
export const memberMark = (p) => (p.member ? ' <span class="mark" title="TTT 카페 회원" aria-label="회원">✔</span>' : '');
