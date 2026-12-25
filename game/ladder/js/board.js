// 사다리 그리기 (혼자 하기·같이 하기 공용)
// - 위: 출발점 버튼, 가운데: SVG 사다리(또는 가림막), 아래: 결과
// - 공개할 때: 이름표(이름 전체)가 줄을 따라 천천히 내려가고 지나간 길이 그려진다 (2~3초)
//   게임의 핵심이라 휴대폰의 "동작 줄이기"·"애니메이션 제거" 설정이 켜져 있어도 내려가는 모습은 보여 준다
// - 결과 고르기 창: 당첨 / 꽝 / 직접 입력
import { trace, WIN, LOSE, RESULT_MAX } from './ladder.js?v=58fccee1';
import { esc } from '../../common/util.js?v=58fccee1';

/** 당첨 결과인지 (당첨, 당첨1, 당첨2 …) */
/** 당첨 모양으로 보일 결과: 꽝과 빈 칸을 뺀 모두 (당첨·당첨1·직접 입력한 글자, 사용자 지시 2026-12-06) */
export const isWin = (r) => { const t = String(r ?? '').trim(); return t !== '' && t !== '꽝'; };

/** 이름표 네모 안에 넣을 첫 글자 */
export const initial = (name) => [...String(name ?? '').trim()][0] ?? '?';

/**
 * 위쪽 출발점 버튼 안: 그 사람 색 상자에 이름 전체
 *   name이 없으면 빈 자리: 상자에 "3번"
 */
export function slotHTML(name, num, extra = '') {
  return name
    ? `<span class="lbox">${esc(name)}${extra}</span>`
    : `<span class="lbox">${num}번</span>`;
}

/** 아래 결과 칸 안: 결과 글자(당첨은 🎁) + 도착한 사람 자리 */
export function resultHTML(r) {
  // 칸이 좁아 🎁는 빼고 글자만 (금색 칸이 당첨 표시, 사용자 지시 2026-12-06 "모든 글씨 보이는")
  return `<span class="rlabel">${esc(r)}</span><span class="who"></span>`;
}

/**
 * 결과 목록: 사람마다 색 상자에 이름 전체 + 결과 글자 그대로(당첨1·꽝·직접 입력한 글자)
 *   당첨은 금빛 카드(당첨1, 당첨2… 순서), 나머지는 아래 목록
 * rows: [{ name, color, result, me }] (출발 순서)
 */
export function summaryHTML(rows) {
  // 당첨·당첨1·당첨2… 먼저(번호 순), 직접 입력한 글자는 그 뒤(출발 순서)
  const num = (r) => (/^당첨\d*$/.test(r.result) ? Number(r.result.slice(2)) || 0 : 1000);
  const wins = rows.filter((r) => isWin(r.result)).sort((a, b) => num(a) - num(b));
  const rest = rows.filter((r) => !isWin(r.result));
  const conf = ['#ff6b4a', '#ffffff', '#3b7bf0', '#2bb37a', '#7b5ce0'];
  const confetti = Array.from({ length: 10 }, (_, i) =>
    `<i class="lconf" style="left:${36 + ((i * 37) % 30)}%;top:${(i * 53) % 85}%;background:${conf[i % 5]};transform:rotate(${(i * 47) % 180}deg)"></i>`).join('');
  return wins.map((r) => `
      <div class="lwin" style="--c:${r.color}">${confetti}
        <span class="lbox${r.me ? ' me' : ''}">${esc(r.name)}</span>
        <span class="ltag">🎁 ${esc(r.result)}</span>
      </div>`).join('') +
    (rest.length ? `<ul class="lrest">${rest.map((r) => `
      <li style="--c:${r.color}"><span class="lbox${r.me ? ' me' : ''}">${esc(r.name)}</span><i>${esc(r.result)}</i></li>`).join('')}</ul>` : '');
}

const LANE_W = 100; // SVG 안에서 줄 간격
const ROW_H = 40;   // SVG 안에서 높이 한 칸

const x = (lane) => lane * LANE_W + LANE_W / 2;
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2); // 천천히 시작해서 천천히 멈춤

/**
 * container에 사다리판을 그린다.
 * opts: {
 *   lanes, ladder (null이면 가림막), cover (가림막 글),
 *   top: [{ html, color, cls, title }]   출발점 버튼 내용
 *   bottom: [{ html, cls }]              결과
 *   onTop(lane), onBottom(lane)          버튼을 눌렀을 때
 * }
 * 돌려주는 것: { drawPath(lane, color, animate, label) → Promise<end>, drawn: Set }
 */
export function drawBoard(container, opts) {
  const { lanes, ladder, cover = '', top, bottom, onTop, onBottom } = opts;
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
          ${bottom.map((b, i) => `<${onBottom ? 'button' : 'div'} class="lresult ${b.cls ?? ''}" data-lane="${i}">${b.html}</${onBottom ? 'button' : 'div'}>`).join('')}
        </div>
      </div>
    </div>`;

  container.querySelector('.ltop').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lane]');
    if (b && onTop) onTop(Number(b.dataset.lane));
  });
  if (onBottom) {
    container.querySelector('.lbottom').addEventListener('click', (e) => {
      const b = e.target.closest('[data-lane]');
      if (b) onBottom(Number(b.dataset.lane));
    });
  }

  const mid = container.querySelector('.lmid');
  const paths = container.querySelector('.paths');
  const drawn = new Set();

  /**
   * lane번 출발점의 길을 그린다. animate면 이름표(label)가 줄을 따라 내려가며 길이 그려진다.
   * 끝나면 도착점 번호로 끝나는 Promise
   */
  function drawPath(lane, color, animate = true, label = '') {
    if (!ladder || drawn.has(lane)) return Promise.resolve(trace(ladder, lane).end);
    drawn.add(lane);
    const { end, points } = trace(ladder, lane);
    const user = points.map(([l, h]) => [x(l), h * ROW_H]); // SVG 좌표
    // 은은한 번짐(굵고 옅은 선) 위에 그 사람 색 선
    const NS = 'http://www.w3.org/2000/svg';
    const glow = document.createElementNS(NS, 'polyline');
    glow.setAttribute('class', 'glow');
    glow.style.stroke = color;
    const path = document.createElementNS(NS, 'polyline');
    path.style.stroke = color;
    paths.append(glow, path);
    const line = { setAttribute: (k, v) => { glow.setAttribute(k, v); path.setAttribute(k, v); } };
    const result = container.querySelector(`.lresult[data-lane="${end}"]`);
    container.querySelector(`.lslot[data-lane="${lane}"]`)?.classList.add('shown');
    const finish = () => {
      line.setAttribute('points', user.map((p) => p.join(',')).join(' '));
      result?.classList.remove('hit');
      void result?.offsetWidth;
      result?.classList.add('hit');
      return end;
    };
    if (!animate) return Promise.resolve(finish());

    // 화면 크기 기준으로 길이를 재서 일정한 속도로 내려가게 (가로·세로 배율이 달라서)
    const rect = mid.getBoundingClientRect();
    const sx = rect.width / W, sy = rect.height / H;
    const seg = [0];
    for (let k = 1; k < user.length; k++) {
      seg.push(seg[k - 1] + Math.hypot((user[k][0] - user[k - 1][0]) * sx, (user[k][1] - user[k - 1][1]) * sy));
    }
    const total = seg.at(-1) || 1;
    const ms = Math.min(3000, 2000 + points.length * 30); // 한 줄 내려가는 데 2~3초 (길이에 따라)

    const marker = document.createElement('span');
    marker.className = 'lmarker';
    marker.style.setProperty('--c', color);
    marker.textContent = label ? ([...label].length > 6 ? [...label].slice(0, 5).join('') + '…' : label) : '';
    mid.appendChild(marker);

    // 진행 거리 d까지의 점들 (마지막 점은 선분 위 중간 지점)
    function upTo(d) {
      let k = 1;
      while (k < seg.length - 1 && seg[k] < d) k++;
      const t = seg[k] === seg[k - 1] ? 1 : Math.min(1, (d - seg[k - 1]) / (seg[k] - seg[k - 1]));
      const p = [user[k - 1][0] + (user[k][0] - user[k - 1][0]) * t, user[k - 1][1] + (user[k][1] - user[k - 1][1]) * t];
      return { pts: [...user.slice(0, k), p], p };
    }

    return new Promise((resolve) => {
      const start = performance.now();
      function frame(now) {
        const t = Math.min(1, (now - start) / ms);
        const { pts, p } = upTo(ease(t) * total);
        line.setAttribute('points', pts.map((q) => q.join(',')).join(' '));
        marker.style.left = `${p[0] * (mid.clientWidth / W)}px`;
        marker.style.top = `${p[1] * (mid.clientHeight / H)}px`;
        if (t < 1) requestAnimationFrame(frame);
        else {
          marker.classList.add('arrive');
          setTimeout(() => marker.remove(), 500);
          resolve(finish());
        }
      }
      requestAnimationFrame(frame);
    });
  }

  return { drawPath, drawn };
}

/**
 * 결과 고르기 창: 당첨 / 꽝 / 직접 입력. 고른 글자를 돌려준다 (취소하면 null)
 */
export function pickResult(title, current = '') {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'rpick';
    dlg.innerHTML = `
      <form method="dialog">
        <h2>${esc(title)}</h2>
        <div class="rchoices">
          <button value="win" class="rwin">🎉 ${WIN}</button>
          <button value="lose" class="rlose">💨 ${LOSE}</button>
        </div>
        <div class="rcustom">
          <input name="text" maxlength="${RESULT_MAX}" placeholder="직접 입력 (예: 커피 쏘기)" value="${esc(/^당첨\d*$|^꽝$/.test(current) ? '' : current)}" aria-label="직접 입력">
          <button value="custom">확인</button>
        </div>
        <button value="cancel" class="rcancel">닫기</button>
      </form>`;
    document.body.appendChild(dlg);
    let picked = null;
    dlg.querySelector('form').addEventListener('submit', (e) => {
      const v = e.submitter?.value ?? 'custom';
      if (v === 'win') picked = WIN;
      else if (v === 'lose') picked = LOSE;
      else if (v === 'custom') picked = dlg.querySelector('input').value.trim().slice(0, RESULT_MAX) || null;
    });
    dlg.addEventListener('close', () => {
      dlg.remove();
      resolve(picked);
    });
    // 입력칸에서 엔터를 누르면 "확인" (그냥 두면 첫 버튼인 당첨으로 처리됨)
    dlg.querySelector('input').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      picked = e.target.value.trim().slice(0, RESULT_MAX) || null;
      dlg.close();
    });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // 바깥을 누르면 닫기
    dlg.showModal();
  });
}
