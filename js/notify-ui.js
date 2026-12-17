// 상단 🔔 알림함·게시판 제목 옆 알림 단추 (R0032, 기획 v1.6·v1.7)
// 🔔: 닉네임 옆, 안 읽은 수 배지(10개 넘으면 9+), 누르면 최근 알림(게시판·종류·제목·시각) — 누르면 그 글로 가고 읽음, "모두 읽음"
// 게시판 알림 단추: 꺼져 있으면 🔕, 하나라도 켜면 🔔 (배지 없음). 일반·문서 = 새 게시글, 캘린더 = 새 일정·일정 알림. 기본 꺼짐
import { ALERT_ITEMS, NOTICE_KINDS, alertItemsFor, boardName } from './api.js';
import { enablePush, deviceOn, pushUnsupported } from './push.js';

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
export function bellHtml() {
  return '<button type="button" class="bell" id="bell" aria-haspopup="dialog" aria-expanded="false" title="알림"><span aria-hidden="true">🔔</span><span class="sr-only">알림</span><span class="bell-badge" id="bell-badge" hidden></span></button>';
}
async function refreshCount() {
  const badge = document.getElementById('bell-badge');
  if (!badge || !bellState.api) return;
  const n = await bellState.api.unreadCount().catch(() => 0);
  bellState.count = n;
  badge.hidden = !n;
  badge.textContent = n > 9 ? '9+' : String(n);
  document.getElementById('bell')?.setAttribute('aria-label', n ? `알림, 안 읽은 알림 ${n}개` : '알림');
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
  btn.after(pop);
  // 좁은 화면(휴대폰)에서는 알림 단추가 가운데쯤이라 오른쪽 맞춤 상자가 왼쪽으로 잘린다 → 화면 가로에 맞춰 단추 아래에 띄운다 (CSS 좁은 화면 규칙과 짝)
  pop.style.setProperty('--bell-top', `${Math.round(btn.getBoundingClientRect().bottom + 6)}px`);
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

// ── 게시판 제목 옆 알림 단추 ──
export function boardAlertButtonHtml(board, alerts) {
  const items = alertItemsFor(board?.type ?? 'normal');
  if (!items.length) return '';
  const on = items.filter((i) => alerts?.[board.slug]?.has(i));
  return `<span class="board-alert-wrap" id="board-alert-wrap"><button type="button" class="board-alert${on.length ? ' on' : ''}" id="board-alert" aria-haspopup="dialog" aria-expanded="false" title="${esc(board.name)} 알림 ${on.length ? '켜짐' : '꺼짐'}"><span aria-hidden="true">${on.length ? '🔔' : '🔕'}</span><span class="sr-only">${esc(board.name)} 알림 설정 (${on.length ? '켜짐' : '꺼짐'})</span></button></span>`;
}
// 단추 → 판: 항목 켜고 끄기. 처음 켰는데 이 기기 알림이 꺼져 있으면 "이 기기로 알림 받기"로 이어진다
export function bindBoardAlert(root, { api, board, alerts, toast, open = false }) {
  const btn = root.querySelector('#board-alert');
  if (!btn) return;
  const items = alertItemsFor(board.type ?? 'normal');
  const set = alerts?.[board.slug] ?? new Set();
  const close = () => { root.querySelector('#board-alert-pop')?.remove(); btn.setAttribute('aria-expanded', 'false'); };
  const draw = (pop, device) => {
    pop.innerHTML = `
      <h3>🔔 “${esc(board.name)}” 알림</h3>
      <p class="hint">이 게시판에서 무엇을 알려 드릴까요? 내가 쓴 글은 알리지 않아요.</p>
      ${items.map((i) => `<label class="alert-item"><input type="checkbox" value="${i}"${set.has(i) ? ' checked' : ''}><span><strong>${esc(ALERT_ITEMS[i].label)}</strong><small>${esc(ALERT_ITEMS[i].hint)}</small></span></label>`).join('')}
      <p class="alert-device" id="alert-device">${pushUnsupported() ? esc(pushUnsupported()) + ' 상단 🔔 알림함에서는 볼 수 있어요.'
        : device ? '이 기기 알림: 켜짐 · <a href="#/account?s=push">기기 관리 ›</a>'
          : '이 기기 알림: 꺼짐 <button type="button" class="btn btn-small btn-primary" id="alert-enable">이 기기로 알림 받기</button>'}</p>
      <div class="alert-actions"><button type="button" class="btn btn-small" id="alert-done">완료</button></div>`;
  };
  const openPop = async () => {
    close();
    const pop = document.createElement('div');
    pop.className = 'board-alert-pop';
    pop.id = 'board-alert-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', `${board.name} 알림 설정`);
    btn.after(pop);
    pop.style.setProperty('--bell-top', `${Math.round(btn.getBoundingClientRect().bottom + 6)}px`); // 좁은 화면에서 화면 가로에 맞춤 (알림함과 같은 방식)
    btn.setAttribute('aria-expanded', 'true');
    let device = await deviceOn(api).catch(() => false);
    draw(pop, device);
    pop.addEventListener('change', async (e) => {
      const box = e.target.closest('input[type=checkbox]');
      if (!box) return;
      box.disabled = true;
      try {
        await api.setBoardAlert(board.slug, box.value, box.checked);
        if (box.checked) set.add(box.value); else set.delete(box.value);
        if (alerts) alerts[board.slug] = set;
        btn.classList.toggle('on', set.size > 0);
        btn.querySelector('[aria-hidden]').textContent = set.size ? '🔔' : '🔕';
        toast(`${ALERT_ITEMS[box.value].label} 알림을 ${box.checked ? '켰어요' : '껐어요'}.`);
        // 처음 켰는데 이 기기 알림이 꺼져 있으면 바로 켜기로 이어진다 (브라우저 허용은 이 단추를 누른 뒤에만 묻는다)
        if (box.checked && !device && !pushUnsupported()) pop.querySelector('#alert-enable')?.focus();
      } catch (err) {
        box.checked = !box.checked;
        toast(err.message);
      }
      box.disabled = false;
    });
    pop.addEventListener('click', async (e) => {
      if (e.target.closest('#alert-done')) { close(); btn.focus(); return; }
      const en = e.target.closest('#alert-enable');
      if (!en) return;
      en.disabled = true;
      try { await enablePush(api); device = true; toast('이 기기로 알림을 받아요.'); draw(pop, true); } catch (err) { toast(err.message); en.disabled = false; }
    });
  };
  btn.addEventListener('click', () => (root.querySelector('#board-alert-pop') ? close() : openPop()));
  if (open) openPop();
}
