// 사다리 그리기 (혼자 하기·같이 하기 공용)
// - 위: 출발점 버튼, 가운데: SVG 사다리(또는 가림막), 아래: 결과
// - 길은 SVG 선으로, 공개할 때 위에서 아래로 그려지는 애니메이션
import { trace } from './ladder.js';
import { esc } from '../../common/util.js';

const LANE_W = 100; // SVG 안에서 줄 간격
const ROW_H = 40;   // SVG 안에서 높이 한 칸

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * container에 사다리판을 그린다.
 * opts: {
 *   lanes, ladder (null이면 가림막), cover (가림막 글),
 *   top: [{ html, color, cls, title }]   출발점 버튼 내용
 *   bottom: [{ html }]                   결과
 *   onTop(lane)                          출발점 버튼을 눌렀을 때
 * }
 * 돌려주는 것: { drawPath(lane, color, animate) → Promise<end>, drawn: Set }
 */
export function drawBoard(container, opts) {
  const { lanes, ladder, cover = '', top, bottom, onTop } = opts;
  const W = lanes * LANE_W;
  const H = ladder ? (ladder.rows + 1) * ROW_H : 400;
  container.innerHTML = `
    <div class="lscroll">
      <div class="lboard" style="--n:${lanes}">
        <div class="lrow ltop">
          ${top.map((t, i) => `<button class="lslot ${t.cls ?? ''}" data-lane="${i}" style="${t.color ? `--c:${t.color}` : ''}" ${t.title ? `title="${esc(t.title)}"` : ''}>${t.html}</button>`).join('')}
        </div>
        <div class="lmid">
          ${ladder ? `
            <svg class="lsvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
              <g class="rails">
                ${Array.from({ length: lanes }, (_, l) => `<line x1="${x(l)}" y1="0" x2="${x(l)}" y2="${H}"/>`).join('')}
                ${ladder.rungs.map((row, r) => row.map((on, c) => on
                  ? `<line x1="${x(c)}" y1="${(r + 1) * ROW_H}" x2="${x(c + 1)}" y2="${(r + 1) * ROW_H}"/>` : '').join('')).join('')}
              </g>
              <g class="paths"></g>
            </svg>`
          : `<div class="lcover">
              <svg class="lsvg ghost" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
                ${Array.from({ length: lanes }, (_, l) => `<line x1="${x(l)}" y1="0" x2="${x(l)}" y2="${H}"/>`).join('')}
              </svg>
              <p>${cover}</p>
            </div>`}
        </div>
        <div class="lrow lbottom">
          ${bottom.map((b, i) => `<div class="lresult" data-lane="${i}">${b.html}</div>`).join('')}
        </div>
      </div>
    </div>`;

  container.querySelector('.ltop').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lane]');
    if (b && onTop) onTop(Number(b.dataset.lane));
  });

  const paths = container.querySelector('.paths');
  const drawn = new Set();

  /** lane번 출발점의 길을 그린다. 애니메이션이 끝나면 도착점 번호로 끝나는 Promise */
  function drawPath(lane, color, animate = true) {
    if (!ladder || drawn.has(lane)) return Promise.resolve(trace(ladder, lane).end);
    drawn.add(lane);
    const { end, points } = trace(ladder, lane);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    line.setAttribute('points', points.map(([l, h]) => `${x(l)},${h * ROW_H}`).join(' '));
    line.style.stroke = color;
    paths.appendChild(line);
    const result = container.querySelector(`.lresult[data-lane="${end}"]`);
    const slot = container.querySelector(`.lslot[data-lane="${lane}"]`);
    slot?.classList.add('shown');
    if (!animate || reduceMotion()) {
      result?.classList.add('hit');
      return Promise.resolve(end);
    }
    const len = line.getTotalLength();
    const ms = Math.min(2600, 900 + points.length * 70);
    line.style.strokeDasharray = `${len}`;
    line.style.strokeDashoffset = `${len}`;
    line.getBoundingClientRect(); // 시작 위치를 먼저 그리게
    line.style.transition = `stroke-dashoffset ${ms}ms cubic-bezier(.45,.05,.55,.95)`;
    line.style.strokeDashoffset = '0';
    return new Promise((resolve) => setTimeout(() => {
      result?.classList.remove('hit');
      void result?.offsetWidth;
      result?.classList.add('hit');
      resolve(end);
    }, ms));
  }

  return { drawPath, drawn };
}

const x = (lane) => lane * LANE_W + LANE_W / 2;
