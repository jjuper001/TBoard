// 상단 🔔 알림함·게시판 제목 옆 알림 단추 (R0032, 기획 v1.6·v1.7)
// 🔔: 닉네임 옆, 안 읽은 수 배지(10개 넘으면 9+), 누르면 최근 알림(게시판·종류·제목·시각) — 누르면 그 글로 가고 읽음, "모두 읽음"
// (게시판 제목 옆 알림 단추는 없앴다 — 게시판별 알림은 회원 정보 › 알림 설정에서, 2026-12-18 사용자 결정)
import { NOTICE_KINDS, boardName } from './api.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
function ago(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 60_000;
  if (diff < 1) return '방금';
  if (diff < 60) return `${Math.floor(diff)}분 전`;
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  const today = new Date(Date.now() + 9 * 3_600_000);
  const hm = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  if (d.toISOString().slice(0, 10) === today.toISOString().slice(0, 10)) return `오늘 ${hm}`;
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${hm}`;
}

// ── 상단 🔔 ──
let bellState = { api: null, count: 0, closeDoc: null };
// 2026-12-20 유리 사이드바: 사이드바 아래 "알림" 줄 (선 아이콘 + 이름 + 안 읽은 수 배지)
const BELL_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/></svg>';
export function bellHtml() {
  return `<button type="button" class="bell side-row" id="bell" aria-haspopup="dialog" aria-expanded="false" title="알림"><span class="mi-icon">${BELL_SVG}<span class="bell-badge" id="bell-badge" hidden></span></span><span class="mi-name">알림</span></button>`;
}
async function refreshCount() {
  const badge = document.getElementById('bell-badge');
  if (!badge || !bellState.api) return;
  const n = await bellState.api.unreadCount().catch(() => 0);
  bellState.count = n;
  badge.hidden = !n;
  badge.textContent = n > 9 ? '9+' : String(n);
  document.getElementById('bell')?.setAttribute('aria-label', n ? `알림, 안 읽은 알림 ${n}개` : '알림');
  // 안 읽은 알림이 있으면 휴대폰 ☰ 단추가 🔔(숫자)로 바뀐다 (2026-12-20 사용자 요청). 누르면 그대로 서랍이 열리고 맨 아래에 알림
  document.body.classList.toggle('has-unread', n > 0);
  const sideBadge = document.getElementById('side-open-badge');
  if (sideBadge) sideBadge.textContent = n > 9 ? '9+' : String(n || '');
  document.getElementById('side-open')?.setAttribute('aria-label', n ? `메뉴 열기, 안 읽은 알림 ${n}개` : '메뉴 열기');
}
function closeBell() {
  document.getElementById('bell-pop')?.remove();
  document.getElementById('bell')?.setAttribute('aria-expanded', 'false');
  if (bellState.closeDoc) { document.removeEventListener('click', bellState.closeDoc, true); document.removeEventListener('keydown', bellState.closeDoc, true); bellState.closeDoc = null; }
}
function rowHtml(n) {
  const k = NOTICE_KINDS[n.kind] ?? NOTICE_KINDS.test;
  const where = [n.board_slug ? boardName(n.board_slug) : null, k.label].filter(Boolean).join(' · ');
  return `<li><a class="bell-row${n.read_at ? '' : ' unread'}" href="${esc(n.url)}" data-id="${n.id}">
      <span class="bell-icon" aria-hidden="true">${k.icon}</span>
      <span class="bell-text"><small>${esc(where)}</small><strong>${esc(n.title)}</strong>${n.body ? `<em>${esc(n.body)}</em>` : ''}</span>
      <time>${esc(ago(n.created_at))}</time></a></li>`;
}
async function openBell(btn) {
  const api = bellState.api;
  closeBell();
  const pop = document.createElement('div');
  pop.className = 'bell-pop';
  pop.id = 'bell-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', '알림');
  pop.innerHTML = '<div class="bell-head"><strong>알림</strong><button type="button" class="btn btn-small btn-ghost" id="bell-all">모두 읽음</button></div><ul class="bell-list" id="bell-list"><li class="bell-empty">불러오는 중…</li></ul><div class="bell-foot"><button type="button" class="btn btn-small btn-ghost" id="bell-more" hidden>더 보기</button><a href="#/account?s=push" class="bell-setting">알림 설정 ›</a></div>';
  // 알림 단추는 유리 사이드바 안(밀어 내리는 칸)이라 상자를 body에 띄운다: PC는 단추 오른쪽, 휴대폰은 화면 아래쪽 가로 가득 (CSS .bell-pop.floating)
  document.body.appendChild(pop);
  pop.classList.add('floating');
  const r = btn.getBoundingClientRect();
  pop.style.left = `${Math.round(Math.min(r.right + 10, window.innerWidth - pop.offsetWidth - 12))}px`;
  pop.style.bottom = `${Math.round(Math.max(12, window.innerHeight - r.bottom))}px`;
  btn.setAttribute('aria-expanded', 'true');
  const list = pop.querySelector('#bell-list');
  let last = null;
  const load = async () => {
    const rows = await api.notifications({ before: last }).catch(() => []);
    if (!last) list.innerHTML = '';
    if (!rows.length && !last) list.innerHTML = '<li class="bell-empty">최근 30일 알림이 없어요. 게시판 제목 옆 🔕 단추에서 알림을 켤 수 있어요.</li>';
    list.insertAdjacentHTML('beforeend', rows.map(rowHtml).join(''));
    last = rows.at(-1)?.id ?? last;
    pop.querySelector('#bell-more').hidden = rows.length < 20;
  };
  await load();
  pop.querySelector('#bell-more').addEventListener('click', load);
  pop.querySelector('#bell-all').addEventListener('click', async () => {
    await api.markRead().catch(() => {});
    list.querySelectorAll('.unread').forEach((a) => a.classList.remove('unread'));
    refreshCount();
  });
  list.addEventListener('click', (e) => {
    const a = e.target.closest('.bell-row');
    if (!a) return;
    if (a.classList.contains('unread')) api.markRead(a.dataset.id).then(refreshCount).catch(() => {});
    closeBell();
  });
  bellState.closeDoc = (e) => {
    if (e.type === 'keydown' ? e.key === 'Escape' : !pop.contains(e.target) && !btn.contains(e.target)) { closeBell(); if (e.type === 'keydown') btn.focus(); }
  };
  document.addEventListener('click', bellState.closeDoc, true);
  document.addEventListener('keydown', bellState.closeDoc, true);
}
// 상단 메뉴를 그린 뒤 부른다 (회원 + R0032 뒤에만 단추가 있음)
export function bindBell(api) {
  bellState.api = api;
  const btn = document.getElementById('bell');
  if (!btn) return;
  btn.addEventListener('click', () => (document.getElementById('bell-pop') ? closeBell() : openBell(btn)));
  refreshCount();
}
// 화면으로 돌아올 때 다시 센다 (실시간 구독은 다음 단계)
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshCount(); });

