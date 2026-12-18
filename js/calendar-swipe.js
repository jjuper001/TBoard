// 캘린더 달·주 넘기기 스와이프: 끄는 동안 손가락(마우스)을 따라 움직이고, 놓으면 미끄러져 넘어가거나 제자리로 돌아온다
// DOM을 쓰는 부분(attachSwipe)과 순수 판단(decideSwipe)을 나눠 두어 판단은 시험에서도 부른다

export const AXIS_LOCK_PX = 8; // 이 만큼 움직여야 가로·세로를 정한다
export const COMMIT_RATIO = 0.25; // 너비의 25% 넘게 끌면 넘긴다
export const COMMIT_SPEED = 0.45; // px/ms 이 속도 넘게 휙 밀면 짧아도 넘긴다
export const COMMIT_MIN_PX = 28; // 속도로 넘길 때도 이 만큼은 움직여야 한다
const SLIDE_MS = 220;

// 가로로 정할지: 가로 움직임이 세로보다 충분히 클 때만 (세로 스크롤과 겹치지 않게)
export function lockAxis(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < AXIS_LOCK_PX) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
}

// 놓았을 때: 'next'(왼쪽으로 밂 → 다음) · 'prev' · null(제자리로)
export function decideSwipe({ dx, dt, width }) {
  const dist = Math.abs(dx);
  const speed = dt > 0 ? dist / dt : 0;
  const far = dist >= Math.max(width, 1) * COMMIT_RATIO;
  const fast = speed >= COMMIT_SPEED && dist >= COMMIT_MIN_PX;
  if (!far && !fast) return null;
  return dx < 0 ? 'next' : 'prev';
}

const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// 달 넘김 뒤 새 화면이 들어올 방향 (다음 달이면 오른쪽에서 들어옴). 다시 그릴 때 한 번만 쓴다
let enterDir = null;
export function playEnter(el) {
  const dir = enterDir; enterDir = null;
  if (!dir || !el?.animate || reduced()) return;
  const from = dir === 'next' ? 40 : -40;
  el.animate([{ transform: `translateX(${from}px)`, opacity: 0.2 }, { transform: 'translateX(0)', opacity: 1 }], { duration: SLIDE_MS, easing: 'ease-out' });
}

// el: 끌려 움직일 칸, onCommit('next'|'prev'): 넘어간 뒤 화면을 바꾸는 일 (주소 바꾸기)
export function attachSwipe(el, onCommit) {
  el.style.touchAction = 'pan-y'; // 세로 스크롤은 브라우저가, 가로는 여기서
  let st = null; let suppressClick = false;
  const reset = (animate) => {
    el.style.transition = animate ? `transform ${SLIDE_MS}ms ease-out` : 'none';
    el.style.transform = '';
    el.style.willChange = '';
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    st = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, axis: null, dx: 0 };
    el.style.transition = 'none';
  });
  el.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x; const dy = e.clientY - st.y;
    if (!st.axis) {
      st.axis = lockAxis(dx, dy);
      if (st.axis === 'x') { try { el.setPointerCapture(e.pointerId); } catch { /* 무시 */ } el.style.willChange = 'transform'; }
    }
    if (st.axis !== 'x') return;
    st.dx = dx;
    el.style.transform = `translateX(${dx}px)`;
  });
  const finish = (e, cancelled) => {
    if (!st || e.pointerId !== st.id) return;
    const s = st; st = null;
    if (s.axis !== 'x') return;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 0); // 끈 뒤 날짜가 눌리지 않게
    const width = el.getBoundingClientRect().width;
    const dir = cancelled ? null : decideSwipe({ dx: s.dx, dt: e.timeStamp - s.t, width });
    if (!dir) { reset(true); return; }
    if (reduced()) { reset(false); onCommit(dir); return; }
    el.style.transition = `transform ${SLIDE_MS}ms ease-out, opacity ${SLIDE_MS}ms ease-out`;
    el.style.transform = `translateX(${dir === 'next' ? -width : width}px)`;
    el.style.opacity = '0.3';
    let done = false;
    const go = () => { if (done) return; done = true; enterDir = dir; onCommit(dir); };
    el.addEventListener('transitionend', go, { once: true });
    setTimeout(go, SLIDE_MS + 80); // transitionend가 안 오는 경우 대비
  };
  el.addEventListener('pointerup', (e) => finish(e, false));
  el.addEventListener('pointercancel', (e) => finish(e, true));
  el.addEventListener('click', (e) => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); } }, true);
  el.addEventListener('dragstart', (e) => e.preventDefault());
}
