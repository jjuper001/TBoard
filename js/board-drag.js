// 관리자 게시판 목록: 줄을 꾹 눌러 끌어서 순서·상하위를 바꾼다 (2026-12-03 사용자 지시, 작업 로그 21장)
// - 줄을 꾹 누르면(마우스·손가락 모두 0.35초) 줄이 들리고, 위아래로 끌면 놓일 자리에 선이 보인다.
//   오른쪽으로 밀면 앞줄의 하위로(들여쓰기), 왼쪽으로 밀면 위 단계로(내어쓰기). 3단계를 넘거나 자기 하위 아래로는 선이 가지 않는다
// - 왼쪽 손잡이(⠿)는 꾹 누르지 않고 바로 끌 수 있고, 키보드로는 손잡이에서 Alt+↑↓(순서)·Alt+→(하위로)·Alt+←(위 단계로)
// - 입력 칸·단추·링크 위에서는 끌기가 시작되지 않는다 (이름 고치기·저장 등 원래 동작 그대로)
// - 줄의 가운데(위아래 30%를 뺀 곳)에 놓으면 그 게시판 **안으로**(맨 뒤 하위로) 넣는다 — 폴더에 넣듯이 (2026-12-03 사용자 지시
//   "휴지통 자리 이동은 되는데 관리자 폴더 아래로 이동은 안되네 확인해줘", 작업 로그 26장). 줄 사이에 놓으면 예전처럼 선 자리로
// - 상하위를 쓸 수 없는 DB(R0008 전)에서 하위로 넣으려 하면 놓을 때 까닭을 알린다(onNotice) — 순서만 바뀌고 아무 안내가 없던 것 고침
// - 어디에 놓을 수 있는지는 board-tree.js의 규칙(서버와 같음)으로 정한다. 실제로 옮기는 일(onMove)은 부른 쪽이 한다
import { TREE_TRASH, describeTarget, dropDepths, dropTarget, moveStep } from './board-tree.js';

export const LONG_PRESS_MS = 350; // 꾹 누르는 시간
const CANCEL_MOVE_PX = 10; // 꾹 누르는 동안 이만큼 움직이면 끌기가 아니라 스크롤·글자 고르기로 본다
const HANDLE_MOVE_PX = 4; // 손잡이는 이만큼 움직이면 바로 끌기
const INDENT_PX = 28; // 이만큼 옆으로 밀 때마다 한 단계
const INTO_EDGE = 0.3; // 줄 높이의 위아래 이만큼은 "줄 사이", 그 가운데는 "그 게시판 안으로"
export const TREE_NEEDS_DB = '하위로 넣기(상하위 관계)는 DB 변경(R0008)이 적용된 뒤에 쓸 수 있어요. 지금은 순서만 바뀌어요.';

/**
 * table: 게시판 표(tbody의 tr[data-board]가 메뉴 순서대로 있어야 한다), wrap: 표를 감싼 상자(선을 그릴 곳, position: relative)
 * getFlat(): board-tree.js boardTree() 모양의 목록 (지금 화면 순서와 같아야 한다)
 * maxDepth: 놓을 수 있는 가장 깊은 단계 (상하위가 없는 DB에서는 1)
 * onMove(slug, { parent, position, depth }): 옮기기 (Promise). announce(text): 화면 읽기 프로그램에 알릴 글
 * onNotice(text): 놓았지만 원하는 대로 되지 않을 때 사람에게 보일 안내 (토스트 등)
 */
export function enableBoardDrag({ table, wrap, getFlat, maxDepth = 3, onMove, announce = () => {}, onNotice = () => {} }) {
  if (!table || !wrap) return () => {};
  const rowOf = (slug) => table.querySelector(`tr[data-board="${CSS.escape(slug)}"]`);
  const rows = () => [...table.querySelectorAll('tr[data-board]')];
  let pending = null; // 꾹 누르는 중: { slug, x, y, timer, pointerId, fromHandle }
  let drag = null; // 끄는 중: { slug, startX, startDepth, blockRows, restRows, target, line }
  let suppressClick = false;

  const line = document.createElement('div');
  line.className = 'board-drop-line';
  line.hidden = true;
  line.innerHTML = '<span class="board-drop-label"></span>';
  wrap.append(line);

  const interactive = (el) => Boolean(el.closest('input, textarea, select, a, label, button:not(.drag-handle)'));

  function clearPending() {
    if (!pending) return;
    clearTimeout(pending.timer);
    rowOf(pending.slug)?.classList.remove('drag-armed');
    try { table.releasePointerCapture(pending.pointerId); } catch { /* 없어도 된다 */ }
    pending = null;
  }

  function begin(e) {
    const p = pending;
    if (!p) return;
    clearTimeout(p.timer);
    pending = null;
    const flat = getFlat();
    const at = flat.findIndex((b) => b.slug === p.slug);
    if (at < 0) return;
    let end = at + 1;
    while (end < flat.length && flat[end].depth > flat[at].depth) end += 1;
    const blockSlugs = new Set(flat.slice(at, end).map((b) => b.slug));
    const all = rows();
    drag = {
      slug: p.slug,
      flat,
      startX: p.x,
      startDepth: flat[at].depth,
      blockRows: all.filter((r) => blockSlugs.has(r.dataset.board)),
      restRows: all.filter((r) => !blockSlugs.has(r.dataset.board)),
      restFlat: flat.filter((b) => !blockSlugs.has(b.slug)),
      target: null,
      wantedNest: false,
      pointerId: p.pointerId,
    };
    for (const r of all) r.classList.remove('drag-armed');
    for (const r of drag.blockRows) r.classList.add('dragging');
    table.classList.add('drag-on');
    try { table.setPointerCapture(p.pointerId); } catch { /* 없어도 된다 */ }
    try { navigator.vibrate?.(12); } catch { /* 없어도 된다 */ }
    announce(`${flat[at].name ?? p.slug} 게시판을 들었어요. 놓을 자리로 끌어 주세요.`);
    update(e?.clientX ?? p.x, e?.clientY ?? p.y);
  }

  // 손가락·마우스 자리 → 놓을 자리(몇 번째 줄 앞, 몇 단계)와 선 그리기
  // 줄 가운데에 놓으면 그 게시판 안으로(맨 뒤 하위로): restFlat의 i번째 게시판 → { target, after(그 게시판과 하위들 다음 자리) } 또는 null(넣을 수 없음)
  function intoTarget(i) {
    const restFlat = drag.restFlat;
    const row = restFlat[i];
    if (!row || row.slug === TREE_TRASH || maxDepth < 2) return null;
    let after = i + 1;
    while (after < restFlat.length && restFlat[after].depth > row.depth) after += 1;
    const target = dropTarget(drag.flat, drag.slug, after, row.depth + 1, { maxDepth });
    return target && target.parent === row.slug && target.depth === row.depth + 1 ? { target, after } : null;
  }

  function update(x, y) {
    if (!drag) return;
    const rest = drag.restRows;
    let index = rest.length;
    let over = -1; // 가운데 위에 있는 줄 (그 게시판 안으로 넣을 후보)
    for (let i = 0; i < rest.length; i++) {
      const box = rest[i].getBoundingClientRect();
      if (y >= box.top + box.height * INTO_EDGE && y <= box.bottom - box.height * INTO_EDGE) over = i;
      if (y < box.top + box.height / 2) { index = i; break; }
    }
    const want = drag.startDepth + Math.round((x - drag.startX) / INDENT_PX);
    let target = null;
    let shown = index;
    const into = over >= 0 ? intoTarget(over) : null;
    if (into) {
      target = into.target;
      shown = into.after;
    } else {
      // 그 자리에 놓을 수 없으면(휴지통 뒤, 3단계 넘김 등) 가장 가까운 놓을 수 있는 자리를 찾는다: 위쪽으로 한 줄씩
      for (let i = index; i >= 0 && !target; i--) {
        if (dropDepths(drag.flat, drag.slug, i, { maxDepth })) { target = dropTarget(drag.flat, drag.slug, i, want, { maxDepth }); shown = i; }
      }
    }
    drag.target = target;
    // 하위로 넣으려 했는데(오른쪽으로 밀거나 줄 가운데에 놓음) 상하위를 쓸 수 없는 DB면 놓을 때 알린다
    drag.wantedNest = maxDepth < 2 && (want > 1 || over >= 0);
    for (const r of rest) r.classList.toggle('drop-into', Boolean(into) && r === rest[over]);
    const wrapBox = wrap.getBoundingClientRect();
    const ref = rest[shown] ?? rest[rest.length - 1];
    if (!target || !ref) { line.hidden = true; return; }
    const refBox = ref.getBoundingClientRect();
    const top = (rest[shown] ? refBox.top : refBox.bottom) - wrapBox.top + wrap.scrollTop;
    line.hidden = false;
    line.style.top = `${Math.round(top) - 1}px`;
    line.style.left = `${8 + (target.depth - 1) * INDENT_PX}px`;
    line.classList.toggle('same', Boolean(target.same));
    line.classList.toggle('into', Boolean(into));
    line.dataset.depth = String(target.depth);
    line.dataset.parent = target.parent ?? '';
    line.dataset.position = String(target.position);
    line.dataset.into = into ? '1' : '';
    line.firstElementChild.textContent = target.same ? '지금 자리' : `${into ? '안으로 넣기: ' : ''}${describeTarget(drag.flat, target)}${drag.wantedNest ? ' — 하위로 넣기는 DB 변경(R0008) 뒤' : ''}`;
    // 화면 끝에 가까우면 조금씩 스크롤한다
    if (y < 70) window.scrollBy(0, -14);
    else if (y > window.innerHeight - 70) window.scrollBy(0, 14);
  }

  function finish(commit) {
    const d = drag;
    drag = null;
    if (!d) return;
    for (const r of d.blockRows) r.classList.remove('dragging');
    for (const r of d.restRows) r.classList.remove('drop-into');
    table.classList.remove('drag-on');
    line.hidden = true;
    try { table.releasePointerCapture(d.pointerId); } catch { /* 없어도 된다 */ }
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    if (commit && d.wantedNest) onNotice(TREE_NEEDS_DB);
    if (commit && d.target && !d.target.same) onMove(d.slug, { parent: d.target.parent, position: d.target.position, depth: d.target.depth });
    else announce('옮기지 않았어요.');
  }

  function onDown(e) {
    if (drag || pending) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const row = e.target.closest?.('tr[data-board]');
    if (!row || !table.contains(row) || row.dataset.fixed === '1') return;
    const handle = e.target.closest('.drag-handle');
    if (!handle && interactive(e.target)) return;
    pending = { slug: row.dataset.board, x: e.clientX, y: e.clientY, pointerId: e.pointerId, fromHandle: Boolean(handle) };
    row.classList.add('drag-armed');
    // 누른 채 표 밖으로 나가도 뗀 것을 알 수 있게 이 손가락·마우스의 움직임을 표가 계속 받는다
    try { table.setPointerCapture(e.pointerId); } catch { /* 없어도 된다 */ }
    pending.timer = setTimeout(() => begin(null), LONG_PRESS_MS);
  }
  function onMovePointer(e) {
    if (drag) {
      if (e.pointerId !== drag.pointerId) return;
      e.preventDefault();
      update(e.clientX, e.clientY);
      return;
    }
    if (!pending || e.pointerId !== pending.pointerId) return;
    const moved = Math.hypot(e.clientX - pending.x, e.clientY - pending.y);
    if (pending.fromHandle && moved > HANDLE_MOVE_PX) begin(e); // 손잡이는 꾹 누르지 않아도 바로 끈다
    else if (!pending.fromHandle && moved > CANCEL_MOVE_PX) clearPending(); // 스크롤·글자 고르기
  }
  function onUp(e) {
    if (drag) { if (e.pointerId === drag.pointerId) finish(true); return; }
    clearPending();
  }
  function onCancel() {
    if (drag) finish(false);
    clearPending();
  }
  // 끄는 동안에는 손가락 스크롤·길게 누르기 메뉴·글자 고르기를 막는다 (touchmove는 passive가 아니어야 막을 수 있다)
  const onTouchMove = (e) => { if (drag) e.preventDefault(); };
  const onContext = (e) => { if (drag || pending) e.preventDefault(); };
  const onSelect = (e) => { if (drag) e.preventDefault(); };
  const onKeyDoc = (e) => { if (e.key === 'Escape' && (drag || pending)) { e.preventDefault(); onCancel(); } };
  const onClick = (e) => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); } };

  // 키보드: 손잡이에서 Alt+화살표
  function onKey(e) {
    const handle = e.target.closest?.('.drag-handle');
    if (!handle || !e.altKey) return;
    const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowRight: 'in', ArrowLeft: 'out' }[e.key];
    if (!dir) return;
    e.preventDefault();
    const slug = handle.closest('tr[data-board]')?.dataset.board;
    const flat = getFlat();
    const target = moveStep(flat, slug, dir, { maxDepth });
    if (!target) {
      announce({ up: '이미 맨 앞이에요.', down: '이미 맨 뒤예요.', in: maxDepth < 2 ? TREE_NEEDS_DB : '더 아래 단계로 옮길 수 없어요. (앞에 형제 게시판이 있어야 하고 3단계까지만 돼요)', out: '이미 최상위예요.' }[dir]);
      return;
    }
    onMove(slug, target);
  }

  table.addEventListener('pointerdown', onDown);
  table.addEventListener('pointermove', onMovePointer);
  table.addEventListener('pointerup', onUp);
  table.addEventListener('pointercancel', onCancel);
  table.addEventListener('lostpointercapture', (e) => { if (drag?.pointerId === e.pointerId) finish(false); else if (pending?.pointerId === e.pointerId) clearPending(); });
  table.addEventListener('touchmove', onTouchMove, { passive: false });
  table.addEventListener('contextmenu', onContext);
  table.addEventListener('selectstart', onSelect);
  table.addEventListener('click', onClick, true);
  table.addEventListener('keydown', onKey);
  document.addEventListener('keydown', onKeyDoc);
  return () => {
    onCancel();
    document.removeEventListener('keydown', onKeyDoc);
    line.remove();
  };
}
