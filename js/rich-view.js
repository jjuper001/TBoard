// 편집기로 쓴 글(HTML) 보여 주기: 정화 → 화면에 붙이기 → 수식·표 다듬기
// 정화 규칙은 sanitize.js. 여기서 만드는 정화기를 글쓰기 화면(저장 전 정화)도 같이 쓴다
import createDOMPurify from '../vendor/purify-3.5.0.js';
import { createSanitizer } from './sanitize.js';
import { createChatSanitizer } from './chat-rich.js';
import { SUPABASE_URL } from './config.js';

export const sanitizer = createSanitizer(createDOMPurify, { supabaseUrl: SUPABASE_URL });
// 채팅 메시지용 정화기 (글자 서식·목록·인용·코드·링크만. 규칙은 chat-rich.js)
export const chatSanitizer = createChatSanitizer(createDOMPurify);

// 서식 있는 채팅 메시지를 container에 그린다 (반드시 정화해서)
export function renderChatHtml(container, html) {
  container.replaceChildren(chatSanitizer.sanitizeToFragment(html));
  container.classList.add('chat-rich');
}

// 수식 그리기 도구(Temml: LaTeX → MathML)는 수식이 있을 때만 불러온다
let temmlPromise;
function loadTemml() {
  temmlPromise ??= import('../vendor/temml-0.14.0.js').then((m) => m.default);
  return temmlPromise;
}

// el 안에 LaTeX 수식을 그린다. 잘못된 수식이면 적은 글자를 그대로 보여 준다
// 그리는 내용은 Temml이 만든 MathML뿐이다 (trust 끔 → \href 같은 명령은 동작하지 않음)
export async function renderMath(el, latex, display = false) {
  const source = String(latex ?? '');
  try {
    const temml = await loadTemml();
    temml.render(source, el, { displayMode: display, throwOnError: true, trust: false, maxSize: [20, 20], maxExpand: 200 });
    // \label·\tag는 수식 안에 id를, \ref·\eqref는 그 id로 가는 링크를 만든다 (trust와 상관없이).
    // 본문에는 id를 두지 않는다 (화면의 버튼·양식 id와 겹치면 엉뚱한 요소가 잡힌다) → 그린 뒤에 지운다
    for (const node of el.querySelectorAll('[id]')) node.removeAttribute('id');
    for (const link of el.querySelectorAll('a')) link.replaceWith(...link.childNodes);
    el.classList.add('jb-math-ok');
  } catch {
    el.textContent = source;
    el.classList.add('jb-math-error');
    el.title = '수식을 그릴 수 없어요';
  }
}

export function formatDateLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  return m ? `${Number(m[1])}년 ${Number(m[2])}월 ${Number(m[3])}일` : String(iso ?? '');
}

// 날짜 칸 꾸미기: 요일·지난 날짜 (저장된 글자는 그대로 두고 속성만 붙인다. CSS가 "(일)"·회색으로 보여 준다)
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
export function dateMeta(iso, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return { weekday: WEEKDAYS[d.getDay()], past: d < today };
}
export function decorateDate(el, iso, now) {
  const meta = dateMeta(iso, now);
  if (!meta) { el.removeAttribute('data-wd'); el.removeAttribute('data-past'); return; }
  el.setAttribute('data-wd', meta.weekday);
  if (meta.past) el.setAttribute('data-past', ''); else el.removeAttribute('data-past');
}

// 정화한 본문을 container에 그린다
export function renderRich(container, html) {
  const fragment = sanitizer.sanitizeToFragment(html);
  container.replaceChildren(fragment);
  container.classList.add('jb-rich');
  container.querySelectorAll('time[data-type="date"]').forEach((el) => decorateDate(el, el.getAttribute('datetime')));

  // 표는 좁은 화면에서 옆으로 밀어 볼 수 있게 감싼다
  container.querySelectorAll('table').forEach((table) => {
    const wrap = document.createElement('div');
    wrap.className = 'jb-table-wrap';
    table.replaceWith(wrap);
    wrap.appendChild(table);
  });
  // 수식
  container.querySelectorAll('[data-type="math"], [data-type="math-block"]').forEach((el) => {
    const latex = el.getAttribute('data-latex') ?? el.textContent;
    renderMath(el, latex, el.getAttribute('data-type') === 'math-block');
  });
  // 사진을 누르면 새 창에서 크게 본다
  container.querySelectorAll('img').forEach((img) => {
    const link = document.createElement('a');
    link.href = img.src;
    link.target = '_blank';
    link.rel = 'noopener';
    link.className = 'jb-image-link';
    img.replaceWith(link);
    link.appendChild(img);
  });
}
