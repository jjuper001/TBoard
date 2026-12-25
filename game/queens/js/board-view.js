// 퀸즈 판 그리기와 누르기·끌기 입력 (혼자·같이 하기 공용)
import { edges, EMPTY, CROSS, QUEEN } from './queens.js?v=7213fb1d';

const CROWN = '<svg class="crown" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5 7.5 12 12 5l4.5 7L21 8.5 19 18H5z"/><rect x="5" y="19.2" width="14" height="2" rx="1"/></svg>';
const CROSS_MARK = '<span class="x" aria-hidden="true">✕</span>';

/** 판 HTML (칸 버튼 N×N). 구역 색은 r0~r8, 굵은 경계선은 er(오른쪽)·eb(아래) */
export function boardHTML(regions, n) {
  const e = edges(regions, n);
  return `<div class="qboard" role="grid" aria-label="퀸즈 판" style="--n:${n}">
    ${regions.map((g, i) => `<button class="qcell r${g}${e[i].right ? ' er' : ''}${e[i].bottom ? ' eb' : ''}" data-i="${i}" style="--d:${(Math.floor(i / n) + (i % n)) * 45}"></button>`).join('')}
  </div>`;
}

/**
 * 칸 그리기. look(i) → { mark, wrong, color, dim, pending }
 *   mark: EMPTY | CROSS | QUEEN, wrong: 규칙 위반, color: 퀸을 놓은 사람 색(같이 하기), dim: 퀸을 놓을 수 없는 칸, pending: 채점 기다림
 *   missColor: 누가 틀린 칸이면 그 사람 색 (✕를 그 색으로)
 */
export function paint(cells, n, look) {
  cells.forEach((cell, i) => {
    const s = look(i);
    const cls = cell.classList;
    const shown = s.pending ? QUEEN : s.mark;
    if (cell.dataset.m !== String(shown)) {
      cell.dataset.m = String(shown);
      cell.innerHTML = shown === QUEEN ? CROWN : shown === CROSS ? CROSS_MARK : '';
    }
    cls.toggle('queen', shown === QUEEN);
    cls.toggle('cross', shown === CROSS);
    cls.toggle('wrong', !!s.wrong);
    cls.toggle('dim', !!s.dim && shown !== QUEEN);
    cls.toggle('pending', !!s.pending);
    cls.toggle('owned', !!s.color);
    cls.toggle('missed', !!s.missColor && shown === CROSS);
    cell.style.setProperty('--xc', s.missColor ?? 'inherit');
    cell.style.setProperty('--owner', s.color ?? 'transparent');
    const what = shown === QUEEN ? '퀸' : s.missColor ? '틀린 칸' : shown === CROSS ? '✕' : '빈칸';
    cell.setAttribute('aria-label', `${Math.floor(i / n) + 1}행 ${(i % n) + 1}열 ${what}${s.who ? ` (${s.who})` : ''}`);
  });
}

/**
 * 누르기·끌기 입력
 *   tap(i): 한 번 누르기 (키보드 Enter·Space 포함)
 *   dragStart(i) → 'mark' | 'unmark' | null: 끌기 시작한 칸에 따라 모드 (null이면 끌기 안 함)
 *   dragOver(i, mode): 끌며 지나간 칸, dragEnd(): 끌기 끝
 * 판을 끌어도 화면이 밀리지 않게 CSS에서 touch-action: none
 */
export function attachInput(boardEl, { tap, dragStart = () => null, dragOver = () => {}, dragEnd = () => {} }) {
  let start = null, last = null, mode = null, dragging = false;
  const cellAt = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.qcell');
    return el && boardEl.contains(el) ? Number(el.dataset.i) : null;
  };
  const reset = () => { start = last = mode = null; dragging = false; };

  boardEl.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.qcell');
    if (!el || e.button > 0) return;
    start = last = Number(el.dataset.i);
    try { boardEl.setPointerCapture(e.pointerId); } catch {}
    e.preventDefault();
  });
  boardEl.addEventListener('pointermove', (e) => {
    if (start === null) return;
    const j = cellAt(e);
    if (j === null || j === last) return;
    if (!dragging) {
      mode = dragStart(start);
      if (!mode) { reset(); return; }
      dragging = true;
      dragOver(start, mode);
    }
    dragOver(j, mode);
    last = j;
  });
  boardEl.addEventListener('pointerup', () => {
    if (start === null) return;
    if (dragging) dragEnd();
    else tap(start);
    reset();
  });
  boardEl.addEventListener('pointercancel', () => {
    if (dragging) dragEnd();
    reset();
  });
  // 키보드(Enter·Space)로 누른 것만 click으로 받는다 (마우스·터치는 위에서 처리)
  boardEl.addEventListener('click', (e) => {
    const el = e.target.closest('.qcell');
    if (el && e.detail === 0) tap(Number(el.dataset.i));
  });
}

export { EMPTY, CROSS, QUEEN };
