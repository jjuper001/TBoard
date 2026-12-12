// 🥒 피클 게임 설명 창: 설명서 그림 4장(목적 → 이기는 방법 → 규칙 → 진행 순서)을 옆으로 밀어 넘겨 봄 (기획서 3-1)
// openPickleGuide(): 창 열기 · autoGuide(): 이 기기에서 처음이면 한 번 자동으로 (사용자 결정 피13, localStorage tgame-pickle-guide)
const PAGES = [
  ['guide-1', '1. 목적: 마지막 판에서 이기지 마세요'],
  ['guide-2', '2. 이기는 방법: 앞에서 큰 카드를 버리고 마지막엔 작게'],
  ['guide-3', '3. 규칙: 카드 내는 법과 피클 수'],
  ['guide-4', '4. 게임 진행 순서'],
];
const SEEN_KEY = 'tgame-pickle-guide';
const src = (name) => new URL(`../guide/${name}.webp`, import.meta.url).href;

export function openPickleGuide() {
  document.querySelector('dialog.pk-guide')?.remove();
  const d = document.createElement('dialog');
  d.className = 'pk-guide';
  d.setAttribute('aria-label', '피클 다섯개 게임 설명');
  d.innerHTML = `
    <div class="pk-guide-head"><b>📖 피클 다섯개 게임 설명</b><button type="button" class="pk-guide-close" aria-label="닫기">✕</button></div>
    <div class="pk-guide-track">${PAGES.map(([f, alt]) => `<img src="${src(f)}" alt="${alt}" draggable="false">`).join('')}</div>
    <div class="pk-guide-nav">
      <button type="button" data-go="-1" aria-label="이전">‹</button>
      <div class="pk-guide-dots">${PAGES.map(() => '<i></i>').join('')}</div>
      <button type="button" data-go="1" aria-label="다음">›</button>
    </div>`;
  document.body.appendChild(d);
  const track = d.querySelector('.pk-guide-track');
  const dots = [...d.querySelectorAll('.pk-guide-dots i')];
  const page = () => Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
  const show = () => {
    const k = page();
    dots.forEach((x, i) => x.classList.toggle('on', i === k));
    d.querySelector('[data-go="-1"]').disabled = k === 0;
    d.querySelector('[data-go="1"]').disabled = k === PAGES.length - 1;
  };
  d.addEventListener('click', (e) => {
    const go = Number(e.target.closest('[data-go]')?.dataset.go);
    if (go) track.scrollTo({ left: (page() + go) * track.clientWidth, behavior: 'smooth' });
    if (e.target.closest('.pk-guide-close') || e.target === d) d.close();
  });
  d.addEventListener('close', () => d.remove());
  track.addEventListener('scroll', show, { passive: true });
  if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  show();
  try { localStorage.setItem(SEEN_KEY, '1'); } catch {}
  return d;
}

/** 이 기기에서 처음 피클을 보면 한 번 자동으로 */
export function autoGuide() {
  let seen = false;
  try { seen = localStorage.getItem(SEEN_KEY) === '1'; } catch { seen = true; }
  if (!seen) openPickleGuide();
}
