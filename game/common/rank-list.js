// 순위 목록을 실시간으로 바꾸는 공용 부품 (스도쿠·퀸즈·잇다 같이 하기)
// - 사람마다 요소 하나를 계속 쓰고 내용만 바꾼다 → 진행 막대 등이 CSS 전환으로 부드럽게 움직임
// - 순서가 바뀌면 FLIP 애니메이션: 원래 자리에서 새 자리로 미끄러짐
//   앞으로 나간 사람(추월)은 한 칸 떠올랐다가(lift) 앞으로 가서 내려앉는다. 밀려난 사람은 그냥 미끄러짐
// 사용: syncRanked(ul, ranking, { create(item) → li, update(li, item), lift: 'y' | 'x' })

const DURATION = 520;

export function syncRanked(container, items, { create, update, lift = 'y', key = (item) => item.id }) {
  const old = new Map();
  [...container.children].forEach((el, index) => {
    if (el.dataset.id === undefined) return;
    old.set(el.dataset.id, { el, index, rect: el.getBoundingClientRect() });
  });

  // 내용 바꾸기 (없는 사람은 새로 만들기) → 새 순서로 다시 꽂기
  const els = items.map((item) => {
    const id = String(key(item));
    const el = old.get(id)?.el ?? create(item);
    el.dataset.id = id;
    update(el, item);
    return el;
  });
  for (const [id, { el }] of old) if (!els.includes(el)) { el.getAnimations?.().forEach((a) => a.cancel()); el.remove(); old.delete(id); }
  els.forEach((el, i) => { if (container.children[i] !== el) container.insertBefore(el, container.children[i] ?? null); });

  // 자리가 바뀐 사람만 애니메이션
  els.forEach((el, index) => {
    const before = old.get(el.dataset.id);
    if (!before || before.index === index || !el.animate) return;
    const now = el.getBoundingClientRect();
    const dx = before.rect.left - now.left;
    const dy = before.rect.top - now.top;
    if (!dx && !dy) return;
    el.getAnimations().forEach((a) => a.cancel());
    const from = `translate(${dx}px, ${dy}px)`;
    if (index < before.index) {
      // 추월: 떠올랐다가 → 앞으로 → 내려앉기
      const up = lift === 'x' ? 'translateX(14px)' : 'translateY(-14px)';
      el.style.zIndex = '2';
      const a = el.animate([
        { transform: from },
        { transform: `${from} ${up} scale(1.06)`, offset: 0.28 },
        { transform: `${up} scale(1.06)`, offset: 0.78 },
        { transform: 'none' },
      ], { duration: DURATION + 160, easing: 'ease-in-out' });
      a.onfinish = a.oncancel = () => { el.style.zIndex = ''; };
    } else {
      el.animate([{ transform: from }, { transform: 'none' }], { duration: DURATION, easing: 'ease-in-out' });
    }
  });
}

/**
 * 위쪽 참가자 목록(이름표 줄, 스도쿠·퀸즈·잇다 공통)
 * ranking: 순위 순 [{ id, name, color, member }], value(p): 오른쪽에 보일 값(점수·% 등)
 * 순위가 바뀌면 이름표가 자리를 바꾸며 추월 애니메이션
 * 모양(사용자 시안 확인 2026-12-06 "상단 참가자 다른게임도 같은 형식으로"): 그 사람 색 상자에 이름 전체 + 값 알약.
 * 내 이름표는 "(나)" 글자 대신 흰 테두리(.me) — 화면 읽기 프로그램에는 숨긴 글자로 "(나)"를 알림
 */
export function syncPlayerChips(ul, ranking, { me, online, value, nameHTML }) {
  ul.classList.add('chips'); // 모양은 sudoku/style.css의 .players.chips (스도쿠·퀸즈·잇다 화면 모두 이 파일을 불러옴)
  syncRanked(ul, ranking, {
    lift: 'y',
    create: () => {
      const li = document.createElement('li');
      li.innerHTML = '<span class="dot"></span><span class="pname"></span><b class="pscore"></b>';
      return li;
    },
    update: (li, p) => {
      li.className = online(p.id) ? '' : 'away';
      li.classList.toggle('me', p.id === me.id);
      li.style.setProperty('--c', p.color);
      const name = nameHTML(p) + (p.id === me.id ? '<span class="sr-only"> (나)</span>' : '');
      const nameEl = li.querySelector('.pname');
      if (nameEl.innerHTML !== name) nameEl.innerHTML = name;
      li.querySelector('.pscore').textContent = value(p);
    },
  });
}
