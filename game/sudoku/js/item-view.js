// 스도쿠 아이템전 화면 부품 (협동 스도쿠 화면 coop-view.js 안에서만 씀, 기획 docs/design/sudoku-item/plan.md)
// createItemView({ root, wrap, cells, me, game, request, players })
//   root: 판·도구가 있는 영역(.playarea), wrap: 판을 감싼 상자(.board-wrap, 미니게임이 이 위에 뜸)
//   cells: 칸 버튼 81개, game(): 지금 게임 상태(CoopGame), request(req): 판정 담당에게 요청, players: 위쪽 이름표 줄
// 돌려주는 것
//   active(): 아이템전인지 · canSelect(i): 그 칸을 고를 수 있는지 · intercept(i): 칸 누르기를 미니게임이 가져갔으면 true
//   render() · onEvent(ev) · reset() · stop()
// - 받을 때: 받은 사람 화면은 그 아이템 아이콘이 정답 칸 → 내 아이템 칸, 다른 사람 화면은 🎁가 정답 칸 → 받은 사람 이름표
//   쓸 때: 모든 화면에서 그 아이템 아이콘이 쓴 사람 이름표 → 맞는 사람들 이름표 (방패는 쓴 사람 이름표에서)
// - 미니게임은 내 화면에서만 진행(Effects). 판정 담당에게 보내는 것은 쓰기(use)·+1점(bonus)·효과 목록이 바뀔 때(fx)뿐
// - 이름표 아래에 그 사람이 지금 당하고 있는 효과를 걸린 순서대로 작게 (모두에게 보임, 상태 fx)
// - 겹치는 순서(아래 → 위): 판 숫자 → 그을음 → 두더지 구멍 → 얼음 → 두더지 → 풍선 → 날아오는 폭탄 → 물막 → 날아다니는 아이콘·알림
//   물막은 맨 위지만 눌리지 않는다(pointer-events 없음): 아래 폭탄·풍선·두더지·얼음은 그대로 눌리고 누른 자리의 물도 같이 닦임
// - 기획서 2판(2026-12-12): 받은 그림(public/sudoku/img/, 아이템전 판이 시작될 때만 불러옴)으로 아이콘·얼음·폭탄·폭발·방패 빛·물 10컷
//   🧊 얼음 그림은 상자의 120%로 겹쳐 빈틈 없이, 깨진 상자 자리는 정확히 그 3×3만 잘라 냄. 1번 = 금, 2번 = 깨짐 +1점
//   💦 물은 판 위 캔버스 한 장: 1→9컷 쏟아짐 → 10컷(투명도 60%) → 손가락 자국대로 지움(붓 지름 = 작은 칸 2개) → 마를 때 10→7컷
//      칸은 넓이의 절반 이상 닦이면 고를 수 있음 (Effects에는 그때 그 칸을 닦았다고 알림 → 판정·메시지는 그대로)
//   이름표 아래·내 아이템 머리글 아이콘: 남은 시간만큼 아래쪽만 색 (지난 비율만큼 위에서부터 회색)
//   ❓ 단추: 아이템 6개 설명 창
import { ITEMS, ITEM_KINDS, bagList, Effects, isAttack, ICE_TAPS, PRIZE, BOMB_FLY_MS, BOMB_GAP_MS, SOOT_MS, MOLE_RUN_MS, MOLE_UP_MS, MOLE_GAP_MS, BONUS } from './items.js?v=7213fb1d';
import { esc } from '../../common/util.js?v=7213fb1d';

// ── 그림 (아이템전 판이 시작될 때만 불러옴. 두더지는 그림이 없어 이모지 그대로) ──
const IMG = (name) => new URL(`../img/item/${name}.webp`, import.meta.url).href;
const ICON_IMG = { water: 'water', ice: 'ice', bomb: 'bomb', balloon: 'balloon', shield: 'shield' };
const WATER_FRAMES = Array.from({ length: 10 }, (_, k) => new URL(`../img/water/${String(k + 1).padStart(2, '0')}.webp`, import.meta.url).href);
/** 아이템 아이콘 (그림이 있으면 그림, 없으면 이모지) */
export function iconHTML(kind, cls = '') {
  const f = ICON_IMG[kind];
  return f ? `<img class="item-ico ${cls}" src="${IMG(f)}" alt="" draggable="false">` : `<span class="item-ico emo ${cls}" aria-hidden="true">${ITEMS[kind]?.emoji ?? '🎁'}</span>`;
}
/** 남은 시간 아이콘: 회색 아이콘 위에 색 아이콘, 지난 비율(--used)만큼 색 아이콘의 위쪽을 잘라 냄 */
const timedIcon = (kind) => `<span class="tico" data-kind="${kind}">${iconHTML(kind, 'gray')}${iconHTML(kind, 'col')}</span>`;
// 효과가 걸려 있는 대략의 시간 (남의 이름표는 시각을 모르므로 처음 본 때부터 셈)
const FX_MS = {
  water: ITEMS.water.ms, ice: ITEMS.ice.ms, balloon: ITEMS.balloon.ms,
  bomb: BOMB_GAP_MS * (BONUS.bomb - 1) + BOMB_FLY_MS + SOOT_MS,
  mole: BONUS.mole * (MOLE_UP_MS + MOLE_GAP_MS) + 300,
};
const POUR_STEP_MS = 90;   // 물이 쏟아질 때 한 컷 (1 → 9컷, 약 0.8초)
const DRY_MS = 1500;       // 마를 때 (10 → 7컷 거꾸로)
const WATER_ALPHA = 0.6;   // 젖어 있는 동안 투명도 (숫자가 흐릿하게 비침)
const BRUSH = 1 / 9;       // 붓 반지름 = 작은 칸 하나 (지름이 작은 칸 2개 → 2×2칸쯤)
const SAMPLE = 4;          // 칸마다 4×4 점으로 닦인 넓이를 셈
const WIPED_RATE = 0.5;    // 칸 넓이의 절반 이상 닦이면 고를 수 있음

const TICK_MS = 100;
const REVEAL_MS = 750; // 날아온 아이콘이 내 이름표에 닿는 시간 (그 뒤 효과 시작)
const FX_RESEND_MS = 2500; // 효과 목록을 보냈는데 상태에 안 들어왔으면 다시 보내기까지

export function createItemView({ root, wrap, cells, me, game, request, players }) {
  const fx = new Effects();
  const layer = document.createElement('div');
  layer.className = 'fx';
  layer.setAttribute('aria-live', 'polite');
  wrap.appendChild(layer);

  const bar = document.createElement('div');
  bar.className = 'item-bar';
  bar.hidden = true;
  bar.innerHTML = `
    <div class="item-head"><b>🎁 내 아이템</b><span class="item-fx" id="item-fx"></span>
      <button type="button" class="item-help-btn" id="item-help-btn" aria-label="아이템 설명 보기"><img alt="" draggable="false"><span aria-hidden="true">?</span></button></div>
    <div class="item-slots" id="item-slots" role="group" aria-label="내 아이템"></div>
    <p class="item-note" id="item-note" role="status"></p>
    <dialog class="item-help" id="item-help" aria-label="아이템 설명">
      <div class="item-help-head"><b>🎁 아이템 설명</b><button type="button" class="item-help-close" aria-label="닫기">✕</button></div>
      <ul>${ITEM_KINDS.map((k) => `<li data-kind="${k}"><span class="item-help-ico"></span><span><b>${esc(ITEMS[k].name)}</b> ${esc(ITEMS[k].desc)}</span></li>`).join('')}</ul>
      <p class="item-help-note">숨은 선물 칸을 맞히면 아이템을 하나 얻어요. 방패를 뺀 아이템은 나를 뺀 모두에게 걸려요</p>
    </dialog>`;
  root.appendChild(bar);
  const slotsEl = bar.querySelector('#item-slots');
  const fxEl = bar.querySelector('#item-fx');
  const noteEl = bar.querySelector('#item-note');
  const helpEl = bar.querySelector('#item-help');
  bar.querySelector('#item-help-btn').addEventListener('click', () => {
    // 그림은 처음 열 때 넣음 (아이템전이 아닐 때는 불러오지 않게)
    helpEl.querySelectorAll('li[data-kind]').forEach((li) => {
      const box = li.querySelector('.item-help-ico');
      if (!box.firstChild) box.innerHTML = iconHTML(li.dataset.kind);
    });
    if (helpEl.showModal) helpEl.showModal(); else helpEl.setAttribute('open', '');
  });
  helpEl.querySelector('.item-help-close').addEventListener('click', () => helpEl.close?.() ?? helpEl.removeAttribute('open'));
  helpEl.addEventListener('click', (e) => { if (e.target === helpEl) helpEl.close(); }); // 창 밖을 누르면 닫힘

  const nodes = new Map(); // 미니게임 요소: 열쇠 → 요소 (애니메이션이 끊기지 않게 다시 만들지 않음)
  const shields = new Map(); // 남이 켠 방패: id → 끝나는 시각 (이름표 빛)
  let usingUntil = 0; // 아이템을 쓰고 이벤트를 기다리는 동안 다시 못 누르게
  let noteTimer = null;
  let wiping = false;
  const wiped = new Map(); // 방금 닦은 칸 → 시각 (그 누르기의 click으로 칸이 골라지지 않게)
  let fxSent = null; // 마지막으로 보낸 효과 목록 { key, at }
  const seen = new Map(); // 이름표 효과를 처음 본 시각: id → Map(종류 → 시각) (남은 시간 아이콘)
  let loaded = false; // 그림을 불러왔는지 (아이템전 판이 처음 그려질 때 한 번)

  const active = () => !!game()?.items;
  const nameOf = (id) => game()?.players[id]?.name ?? '누군가';

  // ── 알림 한 줄 (방 채팅에는 쓰지 않음) ──
  function note(text) {
    noteEl.textContent = text;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { noteEl.textContent = ''; }, 3500);
  }

  // ── 날아가는 아이콘 (얻을 때: 칸 → 내 아이템 칸 / 이름표, 쓸 때: 쓴 사람 이름표 → 맞는 사람들 이름표) ──
  function chipOf(id) { return [...players.children].find((el) => el.dataset.id === id); }
  function fly(from, to, kind = null, cls = '') {
    if (!from || !to) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = `gift-fly ${cls}${kind === 'water' ? ' tail' : ''}`; // 💦는 물줄기 꼬리
    if (kind) el.innerHTML = iconHTML(kind); else el.textContent = '🎁';
    el.style.left = `${a.left + a.width / 2}px`;
    el.style.top = `${a.top + a.height / 2}px`;
    el.style.setProperty('--dx', `${b.left + b.width / 2 - (a.left + a.width / 2)}px`);
    el.style.setProperty('--dy', `${b.top + b.height / 2 - (a.top + a.height / 2)}px`);
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 800);
  }

  // ── 게임 이벤트 ──
  function onEvent(ev) {
    if (!active()) return;
    const now = Date.now();
    const later = []; // 내 아이템 칸을 다시 그린 뒤에 날릴 것
    if (ev.type === 'hit' && ev.item) {
      const it = ITEMS[ev.item];
      if (ev.player === me.id) {
        // 받은 사람 화면: 그 아이템 아이콘이 정답 칸 → 내 아이템 칸
        later.push(() => fly(cells[ev.i], slotsEl.querySelector(`[data-item="${ev.item}"]`) ?? slotsEl, ev.item, 'item'));
        note(`선물 칸! ${it.emoji} ${it.name}을(를) 얻었어요`);
      } else {
        // 다른 사람 화면: 🎁가 정답 칸 → 받은 사람 이름표 (종류는 안 보임)
        fly(cells[ev.i], chipOf(ev.player));
        note(`${nameOf(ev.player)} 님이 🎁를 얻었어요`);
      }
    } else if (ev.type === 'join' && ev.item && ev.player === me.id) {
      note(`처음 아이템 ${ITEMS[ev.item].emoji} ${ITEMS[ev.item].name}을(를) 받았어요`);
    } else if (ev.type === 'next') {
      reset();
      const mine = ev.give?.[me.id];
      if (mine) note(`새 판! 처음 아이템 ${ITEMS[mine].emoji} ${ITEMS[mine].name}`);
    } else if (ev.type === 'use') {
      const it = ITEMS[ev.item];
      // 모든 화면: 그 아이템 아이콘이 쓴 사람 이름표 → 맞는 사람들 이름표 (방패는 쓴 사람 자신)
      const targets = ev.item === 'shield' ? [ev.player] : (game()?.order ?? []).filter((id) => id !== ev.player);
      const from = chipOf(ev.player);
      for (const id of targets) fly(from, chipOf(id), ev.item, 'item');
      if (ev.player === me.id) {
        usingUntil = 0;
        if (ev.item === 'shield') {
          fx.hit('shield', now);
          note('🛡️ 방패를 켰어요. 10초 동안 공격을 막아요');
          reportFx();
        } else {
          note(`${it.emoji} ${it.name}을(를) 던졌어요`);
        }
      } else if (ev.item === 'shield') {
        shields.set(ev.player, now + ITEMS.shield.ms);
        note(`${nameOf(ev.player)} 님이 🛡️ 방패를 켰어요`);
      } else if (isAttack(ev.item)) {
        // 나를 노린 공격: 아이콘이 내 이름표에 닿으면 판 가운데에 크게 보이고 효과 시작
        note(`${nameOf(ev.player)} 님이 ${it.emoji} ${it.name}을(를) 던졌어요`);
        setTimeout(() => {
          if (!active()) return;
          const res = fx.hit(ev.item, Date.now(), { empty: emptyCells });
          const shown = document.createElement('div');
          shown.className = `fx-reveal ${res === 'blocked' ? 'blocked' : 'show'}`;
          shown.innerHTML = res === 'blocked' ? `${iconHTML('shield')}<img class="ring" src="${IMG('ring')}" alt="">` : iconHTML(ev.item);
          layer.appendChild(shown);
          if (res === 'blocked') note(`🛡️ 방패로 ${it.name}을(를) 막았어요`);
          else note(`${it.emoji} ${it.name}! ${it.desc}`);
          setTimeout(() => shown.remove(), 900);
          paint();
          reportFx();
          renderFxTags();
        }, REVEAL_MS);
      }
    }
    render();
    for (const f of later) f();
  }

  // 두더지가 나올 수 있는 칸: 아직 빈칸
  function emptyCells() {
    const g = game();
    if (!g) return [];
    const out = [];
    g.values.forEach((v, i) => { if (!v) out.push(i); });
    return out;
  }

  // ── +1점 ──
  function bonus(x, y, n = 1) {
    request(n === 1 ? { type: 'bonus' } : { type: 'bonus', n });
    const label = `+${n}`;
    const tag = document.createElement('span');
    tag.className = 'fx-plus';
    tag.textContent = label;
    tag.style.left = `${x}%`;
    tag.style.top = `${y}%`;
    layer.appendChild(tag);
    setTimeout(() => tag.remove(), 900);
  }

  // ── 칸 누르기 가로채기 ──
  function canSelect(i) { return !active() || fx.canSelect(i); }
  function intercept(i) {
    if (!active()) return false;
    if (Date.now() - (wiped.get(i) ?? 0) < 600) return true; // 방금 닦은 누르기
    return !fx.canSelect(i); // 젖은 칸(절반 넘게 안 닦임)·얼음·그을음·구멍 칸은 고를 수 없음
  }

  // 물 닦기: 누르든 끌든 (판 위에서 손가락을 움직이면 지나간 칸이 닦임)
  // 물막 위에 폭탄·풍선 등이 떠 있어도 닦이도록, 손가락 자리를 판 좌표로 바꿔 칸을 찾는다
  const boardEl = wrap.querySelector('.board') ?? wrap;
  // 손가락 자리 → 판 안 비율(0~1). 판 밖이면 null
  function boardPoint(x, y) {
    const r = boardEl.getBoundingClientRect();
    if (!r.width || x < r.left - r.width * BRUSH || y < r.top - r.height * BRUSH || x > r.right + r.width * BRUSH || y > r.bottom + r.height * BRUSH) return null;
    return { x: (x - r.left) / r.width, y: (y - r.top) / r.height };
  }
  let lastPt = null;
  function wipeAt(e) {
    const p = boardPoint(e.clientX, e.clientY);
    if (!p || !fx.water) { lastPt = null; return; }
    // 빠르게 끌어도 자국이 끊기지 않게 지난 자리와 사이를 메움
    const pts = [p];
    if (lastPt) {
      const d = Math.hypot(p.x - lastPt.x, p.y - lastPt.y);
      const n = Math.min(40, Math.floor(d / (BRUSH / 2)));
      for (let k = 1; k <= n; k++) pts.unshift({ x: lastPt.x + ((p.x - lastPt.x) * k) / (n + 1), y: lastPt.y + ((p.y - lastPt.y) * k) / (n + 1) });
    }
    lastPt = p;
    const done = water.brush(pts);
    for (const i of done) {
      if (!fx.wipe(i)) continue;
      wiped.set(i, Date.now());
      if (!fx.water) bonus(Math.min(95, Math.max(5, p.x * 100)), Math.min(95, Math.max(5, p.y * 100)), PRIZE.water); // 다 닦음 → +5
    }
    if (done.length) paint();
    if (Math.random() < 0.25) drops(p);
  }
  // 닦는 자리에 튀는 물방울 (water-drops)
  function drops(p) {
    const d = document.createElement('img');
    d.className = 'fx-drops';
    d.src = IMG('water-drops');
    d.alt = '';
    d.style.left = `${p.x * 100}%`;
    d.style.top = `${p.y * 100}%`;
    layer.appendChild(d);
    setTimeout(() => d.remove(), 600);
  }
  const onDown = (e) => { if (fx.water) { wiping = true; lastPt = null; wipeAt(e); } };
  const onMove = (e) => { if (wiping && fx.water) wipeAt(e); };
  const onUp = () => { wiping = false; lastPt = null; };
  wrap.addEventListener('pointerdown', onDown);
  wrap.addEventListener('pointermove', onMove);
  addEventListener('pointerup', onUp);
  addEventListener('pointercancel', onUp);

  // 미니게임 요소 누르기
  layer.addEventListener('pointerdown', (e) => {
    const t = e.target.closest('[data-fx]');
    if (!t) return;
    e.preventDefault();
    e.stopPropagation();
    if (fx.water) { wiping = true; lastPt = null; wipeAt(e); } // 물막 아래 것을 눌러도 그 자리 물은 같이 닦임
    const now = Date.now();
    const kind = t.dataset.fx;
    const k = Number(t.dataset.k);
    const pos = posOf(t);
    if (kind === 'ice') {
      const n = fx.tapIce(k);
      if (n >= ICE_TAPS) { iceBreak(k); bonus(pos.x, pos.y); } // 깬 상자마다 +1 (기획서 2판)
      else if (n > 0) t.classList.add('tapped');
    } else if (kind === 'bomb') {
      if (fx.hitBomb(k, now)) { boom(t, true); bonus(pos.x, pos.y, PRIZE.bomb); }
    } else if (kind === 'mole') {
      if (fx.hitMole(now)) { t.classList.add('bonk'); bonus(pos.x, pos.y); }
    } else if (kind === 'balloon') {
      if (fx.popBalloon(k)) { t.classList.add('popped'); bonus(pos.x, pos.y); }
    }
    paint();
  });
  function posOf(el) {
    const a = el.getBoundingClientRect(), b = layer.getBoundingClientRect();
    return { x: ((a.left + a.width / 2 - b.left) / b.width) * 100, y: ((a.top + a.height / 2 - b.top) / b.height) * 100 };
  }
  // 터지거나 깨지는 요소는 잠깐 남겨 두었다가 지운다 (paint가 지우지 않게 열쇠에서 뺌)
  function detach(el, ms) {
    for (const [key, node] of nodes) if (node === el) nodes.delete(key);
    el.removeAttribute('data-fx');
    setTimeout(() => el.remove(), ms);
  }
  // 얼음 상자가 깨짐: 조각(shards)이 튀고, 판 얼음 그림에서 그 상자 자리가 잘려 나감
  function iceBreak(b) {
    const p = boxPos(b);
    const s = document.createElement('img');
    s.className = 'fx-shards';
    s.src = IMG('shards');
    s.alt = '';
    s.style.left = `${p.x}%`;
    s.style.top = `${p.y}%`;
    layer.appendChild(s);
    setTimeout(() => s.remove(), 600);
  }
  // 냉기(frost): 얼음이 덮일 때·녹을 때 피어오름
  function frost() {
    const f = document.createElement('img');
    f.className = 'fx-frost';
    f.src = IMG('frost');
    f.alt = '';
    layer.appendChild(f);
    setTimeout(() => f.remove(), 900);
  }
  function boom(el, good) {
    el.classList.add(good ? 'hit' : 'land');
    if (!good) {
      // 못 막은 폭탄: 폭발 그림 0.4초 → 그을음
      const b = document.createElement('img');
      b.className = 'boom';
      b.src = IMG('boom');
      b.alt = '';
      el.appendChild(b);
    }
    detach(el, 450);
  }

  // ── 미니게임 그리기 (열쇠별로 요소를 유지) ──
  function want(key, make) {
    let el = nodes.get(key);
    if (!el) { el = make(); nodes.set(key, el); layer.appendChild(el); }
    return el;
  }
  const cellBox = (i) => ({ x: (i % 9) * (100 / 9), y: Math.floor(i / 9) * (100 / 9) });
  const boxPos = (b) => ({ x: (b % 3) * (100 / 3), y: Math.floor(b / 3) * (100 / 3) });
  const BALLOON_HUES = [355, 28, 48, 130, 190, 215, 275, 320];

  function paint() {
    const now = Date.now();
    const keep = new Set();
    // 🧊 얼음: 판 한 장 그림(상자마다 얼음 그림을 120%로 겹쳐 빈틈 없이, 깨진 상자 자리는 정확히 그 상자만 잘라 냄)
    //   + 상자마다 누르는 자리(투명 단추). 1번 두드리면 금 간 그림(ice-2)
    if (fx.ice) {
      keep.add('icesheet');
      const sheet = want('icesheet', () => {
        const d = document.createElement('div');
        d.className = 'fx-icesheet';
        d.setAttribute('aria-hidden', 'true');
        frost();
        return d;
      });
      const taps = Array.from({ length: 9 }, (_, b) => Math.min(fx.iceAt(b), ICE_TAPS));
      const key = taps.join('');
      if (sheet.dataset.key !== key) {
        sheet.dataset.key = key;
        const id = `icemask${++maskSeq}`;
        const imgs = taps.map((t, b) => (t >= ICE_TAPS ? '' : `<image href="${IMG(t ? 'ice-2' : 'ice-0')}" x="${(b % 3) * 30 - 3}" y="${Math.floor(b / 3) * 30 - 3}" width="36" height="36" preserveAspectRatio="none"/>`)).join('');
        const holes = taps.map((t, b) => (t >= ICE_TAPS ? `<rect x="${(b % 3) * 30}" y="${Math.floor(b / 3) * 30}" width="30" height="30" fill="black"/>` : '')).join('');
        sheet.innerHTML = `<svg viewBox="0 0 90 90" preserveAspectRatio="none"><defs><mask id="${id}" maskUnits="userSpaceOnUse" x="-10" y="-10" width="110" height="110"><rect x="-10" y="-10" width="110" height="110" fill="white"/>${holes}</mask></defs><g mask="url(#${id})">${imgs}</g></svg>`;
      }
      for (let b = 0; b < 9; b++) {
        if (taps[b] >= ICE_TAPS) continue;
        const k = `ice${b}`;
        keep.add(k);
        const el = want(k, () => {
          const d = document.createElement('button');
          d.className = 'fx-ice';
          d.dataset.fx = 'ice';
          d.dataset.k = String(b);
          d.setAttribute('aria-label', `얼음 ${b + 1}번 상자 두드리기 (두 번에 깨짐)`);
          const p = boxPos(b);
          d.style.left = `${p.x}%`;
          d.style.top = `${p.y}%`;
          return d;
        });
        el.dataset.taps = String(taps[b]);
      }
    }
    // 💣 폭탄: 날아오는 중인 것만 (떨어지면 그을음)
    for (const b of fx.bombs) {
      if (now < b.at || b.done) continue;
      const key = `bomb${b.k}`;
      keep.add(key);
      want(key, () => {
        const d = document.createElement('button');
        d.className = 'fx-bomb';
        d.dataset.fx = 'bomb';
        d.dataset.k = String(b.k);
        d.innerHTML = `<img src="${IMG('bomb')}" alt="" draggable="false">`;
        d.setAttribute('aria-label', '폭탄 쳐내기');
        const p = boxPos(b.box);
        d.style.setProperty('--x0', `${8 + b.x * 84}%`);
        d.style.setProperty('--x1', `${p.x + 100 / 6}%`);
        d.style.setProperty('--y1', `${p.y + 100 / 6}%`);
        d.style.animationDuration = `${BOMB_FLY_MS}ms`;
        d.style.animationDelay = `${b.at - now}ms`;
        return d;
      });
    }
    // 그을음: 상자 하나
    for (const [box] of fx.soot) {
      const key = `soot${box}`;
      keep.add(key);
      want(key, () => {
        const d = document.createElement('div');
        d.className = 'fx-soot';
        const p = boxPos(box);
        d.style.left = `${p.x}%`;
        d.style.top = `${p.y}%`;
        return d;
      });
    }
    // 두더지 구멍 (그을음 위, 얼음 아래)
    for (const [i] of fx.holes) {
      const key = `hole${i}`;
      keep.add(key);
      want(key, () => {
        const d = document.createElement('div');
        d.className = 'fx-hole';
        const p = cellBox(i);
        d.style.left = `${p.x}%`;
        d.style.top = `${p.y}%`;
        return d;
      });
    }
    // 🐹 두더지: 빈칸에서 까꿍. 얼음 상자 차례면 화면 밖에서 뛰어 들어와 그 칸을 지나 반대쪽으로 나감
    if (fx.mole && fx.mole.cell !== null) {
      const m = fx.mole;
      const key = `mole${m.upAt}`;
      keep.add(key);
      want(key, () => {
        const d = document.createElement('button');
        d.className = m.run ? 'fx-mole run' : 'fx-mole';
        d.dataset.fx = 'mole';
        d.dataset.k = '0';
        d.textContent = '🐹';
        d.setAttribute('aria-label', '두더지 때리기');
        const p = cellBox(m.cell);
        d.style.top = `${p.y}%`;
        if (m.run) {
          d.style.setProperty('--from', m.dir > 0 ? '-12%' : '112%');
          d.style.setProperty('--to', m.dir > 0 ? '112%' : '-12%');
          d.style.setProperty('--flip', m.dir > 0 ? '-1' : '1'); // 🐹가 가는 쪽을 보게
          d.style.animationDuration = `${MOLE_RUN_MS}ms`;
        } else d.style.left = `${p.x}%`;
        return d;
      });
    }
    // 🎈 풍선
    if (fx.balloons) {
      for (const b of fx.balloons.list) {
        if (b.popped) continue;
        const key = `balloon${b.k}`;
        keep.add(key);
        want(key, () => {
          // CSS로 그린 풍선 (몸통 + 매듭 + 실). 아래에서 차례로 올라와 자리 잡고, 풍선마다 다른 박자로 둥실·실 흔들림
          const d = document.createElement('button');
          d.className = 'fx-balloon';
          d.dataset.fx = 'balloon';
          d.dataset.k = String(b.k);
          d.innerHTML = '<span class="bl-body"></span><span class="bl-str"></span>';
          d.setAttribute('aria-label', '풍선 터뜨리기');
          d.style.left = `${b.x}%`;
          d.style.top = `${b.y}%`;
          d.style.setProperty('--h', String(BALLOON_HUES[b.k % BALLOON_HUES.length]));
          d.style.setProperty('--delay', `${b.delay}ms`);
          d.style.setProperty('--float', `${b.float}ms`);
          d.style.setProperty('--sway', `${b.sway}ms`);
          return d;
        });
      }
    }
    // 💦 물막: 맨 위, 판 위 캔버스 한 장 (물 10컷 + 지운 자국). 누르기는 통과
    if (fx.water) {
      keep.add('water');
      const film = want('water', () => {
        const d = document.createElement('canvas');
        d.className = 'fx-water';
        d.setAttribute('aria-hidden', 'true');
        return d;
      });
      water.attach(film, fx.water);
    }
    for (const [key, el] of nodes) {
      if (keep.has(key)) continue;
      nodes.delete(key);
      if (key.startsWith('bomb')) boom(el, false);
      else if (key.startsWith('balloon')) { el.classList.add('away'); detach(el, 700); }
      else if (key === 'water') { water.detach(); el.classList.add('gone'); setTimeout(() => el.remove(), 400); }
      else if (key === 'icesheet') { el.classList.add('melt'); frost(); setTimeout(() => el.remove(), 500); }
      else el.remove();
    }
    // 칸 표시: 젖은 칸(고르기 막기용 표시), 숫자가 가려진 칸(구멍·그을음)
    cells.forEach((cell, i) => {
      cell.classList.toggle('wet', !!fx.water?.wet.has(i));
      cell.classList.toggle('hole', fx.holes.has(i));
      cell.classList.toggle('sooty', fx.hides(i) && !fx.holes.has(i));
      cell.classList.toggle('frozen', !!fx.ice && fx.iceAt(Math.floor(Math.floor(i / 9) / 3) * 3 + Math.floor((i % 9) / 3)) < ICE_TAPS);
    });
    wrap.classList.toggle('shielded', fx.shielded(now));
    syncIcons(fxEl, statusList(now));
  }

  // 내 아이템 머리글: [{ kind, used(지난 %), text }] — "🧊 11초"를 남은 시간 아이콘으로
  function statusList(now) {
    const s = [];
    const left = (until) => Math.max(0, Math.ceil((until - now) / 1000));
    const used = (until, ms) => Math.min(100, Math.max(0, 100 - ((until - now) / ms) * 100));
    if (fx.shielded(now)) s.push({ kind: 'shield', used: used(fx.shieldUntil, ITEMS.shield.ms), text: `${left(fx.shieldUntil)}초` });
    if (fx.water) s.push({ kind: 'water', used: used(fx.water.until, ITEMS.water.ms), text: `${left(fx.water.until)}초` });
    if (fx.ice) s.push({ kind: 'ice', used: used(fx.ice.until, ITEMS.ice.ms), text: `${left(fx.ice.until)}초` });
    if (fx.bombs.length) s.push({ kind: 'bomb', used: 100 - (fx.bombs.length / BONUS.bomb) * 100, text: `${fx.bombs.length}` });
    if (fx.mole) s.push({ kind: 'mole', used: 100 - (fx.mole.left / BONUS.mole) * 100, text: `${fx.mole.left}` });
    if (fx.balloons) s.push({ kind: 'balloon', used: used(fx.balloons.until, ITEMS.balloon.ms), text: `${left(fx.balloons.until)}초` });
    return s;
  }

  // 남은 시간 아이콘 줄 맞추기: 종류가 바뀔 때만 다시 만들고, 시간은 --used·글자만 바꿈 (그림이 깜빡이지 않게)
  function syncIcons(box, list, withText = true) {
    const key = list.map((x) => x.kind).join();
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.innerHTML = list.map((x) => `<span class="tfx">${timedIcon(x.kind)}${withText ? '<span class="tfx-t"></span>' : ''}</span>`).join('');
    }
    [...box.children].forEach((el, k) => {
      const x = list[k];
      el.firstChild.style.setProperty('--used', `${Math.round(x.used)}%`);
      const t = el.querySelector('.tfx-t');
      if (t && t.textContent !== x.text) t.textContent = x.text;
    });
  }

  // 💦 물막 캔버스: 10컷 그림 + 붓 자국. 칸마다 4×4 점으로 닦인 넓이를 셈
  let maskSeq = 0;
  const frames = [];
  function loadImages() {
    if (loaded) return;
    loaded = true;
    bar.querySelector('#item-help-btn img').src = IMG('btn-help');
    for (const src of WATER_FRAMES) { const im = new Image(); im.src = src; frames.push(im); }
    for (const n of ['ice-0', 'ice-2', 'bomb', 'boom', 'shards', 'frost', 'ring', 'water-drops']) new Image().src = IMG(n);
  }
  const water = {
    canvas: null, state: null, raf: 0, start: 0, marks: [], clean: new Uint8Array(81 * SAMPLE * SAMPLE),
    attach(canvas, state) {
      if (this.state !== state) { // 새로 맞음 (같은 효과가 또 와도 처음부터)
        this.state = state;
        this.start = Date.now();
        this.marks = [];
        this.clean.fill(0);
        this.burst();
      }
      if (this.canvas !== canvas) { this.canvas = canvas; }
      if (!this.raf) this.raf = requestAnimationFrame(() => this.draw());
    },
    detach() { cancelAnimationFrame(this.raf); this.raf = 0; this.canvas = null; this.state = null; },
    // 맞는 순간 판 둘레 물보라 한 번
    burst() {
      for (const side of [1, -1]) {
        const w = document.createElement('img');
        w.className = 'fx-wave';
        w.src = IMG('wave-long');
        w.alt = '';
        w.style.setProperty('--side', String(side));
        layer.appendChild(w);
        setTimeout(() => w.remove(), 900);
      }
    },
    /** 붓질: 점 목록(판 비율) → 이번에 절반 넘게 닦인 칸 */
    brush(pts) {
      const out = [];
      for (const p of pts) {
        this.marks.push(p);
        const c0 = Math.max(0, Math.floor((p.x - BRUSH) * 9)), c1 = Math.min(8, Math.floor((p.x + BRUSH) * 9));
        const r0 = Math.max(0, Math.floor((p.y - BRUSH) * 9)), r1 = Math.min(8, Math.floor((p.y + BRUSH) * 9));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
          const i = r * 9 + c;
          let n = 0;
          for (let a = 0; a < SAMPLE; a++) for (let b = 0; b < SAMPLE; b++) {
            const s = i * SAMPLE * SAMPLE + a * SAMPLE + b;
            if (!this.clean[s]) {
              const sx = (c + (b + 0.5) / SAMPLE) / 9, sy = (r + (a + 0.5) / SAMPLE) / 9;
              if (Math.hypot(sx - p.x, sy - p.y) <= BRUSH) this.clean[s] = 1;
            }
            n += this.clean[s];
          }
          if (n >= SAMPLE * SAMPLE * WIPED_RATE && fx.water?.wet.has(i) && !out.includes(i)) out.push(i);
        }
      }
      return out;
    },
    draw() {
      this.raf = 0;
      const cv = this.canvas, st = this.state;
      if (!cv || !st || !cv.isConnected) return;
      const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const ctx = cv.getContext('2d');
      const now = Date.now();
      const t = now - this.start;
      // 컷 고르기: 쏟아짐 1→9, 젖음 10, 마를 때 10→7
      let frame = 9, alpha = WATER_ALPHA;
      if (t < POUR_STEP_MS * 9) { frame = Math.floor(t / POUR_STEP_MS); alpha = 0.85; }
      const dryLeft = st.until - now;
      if (dryLeft < DRY_MS) { const p = 1 - Math.max(0, dryLeft) / DRY_MS; frame = 9 - Math.min(3, Math.floor(p * 4)); alpha = WATER_ALPHA * (1 - p); }
      cv.dataset.frame = String(frame + 1);
      ctx.clearRect(0, 0, cv.width, cv.height);
      const im = frames[frame];
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha;
      if (im?.complete && im.naturalWidth) ctx.drawImage(im, 0, 0, cv.width, cv.height);
      else { ctx.fillStyle = 'rgb(80 150 230)'; ctx.fillRect(0, 0, cv.width, cv.height); } // 그림을 아직 못 받았으면 파란 막
      // 닦은 자국: 둥근 붓
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'destination-out';
      const r = BRUSH * cv.width;
      ctx.beginPath();
      for (const p of this.marks) { ctx.moveTo(p.x * cv.width + r, p.y * cv.height); ctx.arc(p.x * cv.width, p.y * cv.height, r, 0, Math.PI * 2); }
      ctx.fill();
      // 이미 닦였다고 알린 칸(Effects)은 칸 전체를 맑게 (화면 시험·같은 칸 두 번 누르기와 맞춤)
      for (let i = 0; i < 81; i++) if (!st.wet.has(i)) ctx.clearRect(((i % 9) * cv.width) / 9, (Math.floor(i / 9) * cv.height) / 9, cv.width / 9 + 1, cv.height / 9 + 1);
      ctx.globalCompositeOperation = 'source-over';
      this.raf = requestAnimationFrame(() => this.draw());
    },
  };

  // ── 내 아이템 칸 ──
  function render() {
    bar.hidden = !active();
    wrap.classList.toggle('itemwar', active());
    if (!active()) return;
    loadImages();
    const g = game();
    const mine = bagList(g.bagOf(me.id));
    const can = !!g.players[me.id] && g.playing && !g.done && Date.now() >= usingUntil;
    slotsEl.innerHTML = mine.length
      ? mine.map(({ kind, n }) => `
        <button class="item-slot" data-item="${kind}" ${can ? '' : 'disabled'} title="${esc(ITEMS[kind].desc)}">
          <span class="item-emoji" aria-hidden="true">${iconHTML(kind)}</span><span>${ITEMS[kind].name}</span>${n > 1 ? `<b>×${n}</b>` : ''}
        </button>`).join('')
      : '<span class="item-empty">아이템이 없어요. 숨은 선물 칸을 맞혀 보세요</span>';
    // 남이 켠 방패: 그 사람 이름표가 빛남
    const now = Date.now();
    for (const li of players.children) li.classList.toggle('has-shield', (shields.get(li.dataset.id) ?? 0) > now || (li.dataset.id === me.id && fx.shielded(now)));
    renderFxTags();
    paint();
  }

  // ── 이름표 아래 효과 목록 (걸린 순서, 모두에게 보임). 내 것은 내 화면 상태를 바로 씀 ──
  function renderFxTags() {
    const g = game();
    if (!g) return;
    const now = Date.now();
    for (const li of players.children) {
      const id = li.dataset.id;
      const list = !active() ? [] : id === me.id ? fx.kinds() : g.fxOf(id);
      // 처음 본 시각 (남의 이름표는 이것으로 남은 시간을 셈)
      const mine = seen.get(id) ?? new Map();
      for (const k of [...mine.keys()]) if (!list.includes(k)) mine.delete(k);
      for (const k of list) if (!mine.has(k)) mine.set(k, now);
      seen.set(id, mine);
      let tag = li.querySelector(':scope > .pfx');
      if (!tag) {
        if (!list.length) continue;
        tag = document.createElement('span');
        tag.className = 'pfx';
        li.appendChild(tag);
      }
      const usedOf = (k) => {
        if (id === me.id) {
          if (k === 'water' && fx.water) return 100 - ((fx.water.until - now) / ITEMS.water.ms) * 100;
          if (k === 'ice' && fx.ice) return 100 - ((fx.ice.until - now) / ITEMS.ice.ms) * 100;
          if (k === 'balloon' && fx.balloons) return 100 - ((fx.balloons.until - now) / ITEMS.balloon.ms) * 100;
        }
        return Math.min(95, ((now - mine.get(k)) / FX_MS[k]) * 100); // 모르면 처음 본 때부터 셈 (끝날 때까지 조금은 색이 남게)
      };
      syncIcons(tag, list.map((k) => ({ kind: k, used: Math.max(0, Math.min(100, usedOf(k))) })), false);
      const label = list.length ? `당하는 효과: ${list.map((k) => ITEMS[k].name).join(', ')}` : '';
      if (tag.getAttribute('aria-label') !== label) tag.setAttribute('aria-label', label);
    }
  }

  // 내 효과 목록이 바뀌었을 때만 판정 담당에게 알림 (상태에 들어오면 멈춤, 안 들어오면 잠시 뒤 다시)
  function reportFx() {
    const g = game();
    if (!active() || !g?.players[me.id] || !g.playing) return;
    const list = fx.kinds();
    const key = list.join();
    if (key === g.fxOf(me.id).join()) { fxSent = null; return; }
    const now = Date.now();
    if (fxSent && fxSent.key === key && now - fxSent.at < FX_RESEND_MS) return;
    fxSent = { key, at: now };
    request({ type: 'fx', list });
  }

  slotsEl.addEventListener('click', (e) => {
    const kind = e.target.closest('[data-item]')?.dataset.item;
    if (!kind || Date.now() < usingUntil) return;
    usingUntil = Date.now() + 3000; // 3초 안에 답이 없으면 다시 누를 수 있음
    request({ type: 'use', item: kind });
    render();
  });

  const timer = setInterval(() => {
    if (!active()) return;
    const now = Date.now();
    for (const o of fx.tick(now)) {
      if (o.type === 'land' && o.ice) {
        // 얼음 상자에 떨어진 폭탄: 그 상자 얼음이 깨짐 (그을음 없음, 점수 없음)
        iceBreak(o.box);
        note('💥 폭탄이 얼음을 깼어요');
      } else if (o.type === 'land') note('💥 폭탄을 놓쳤어요. 그을음은 5초 뒤에 사라져요');
      if (o.type === 'miss') note(o.run ? '🐹 두더지가 얼음 위를 지나갔어요' : '🐹 두더지를 놓쳤어요. 구멍은 8초 뒤에 메워져요');
    }
    for (const [id, until] of shields) if (until <= now) shields.delete(id);
    reportFx();
    if (usingUntil && now >= usingUntil) { usingUntil = 0; render(); return; }
    renderFxTags();
    paint();
  }, TICK_MS);

  function reset() {
    fx.clear();
    fx.shieldUntil = 0;
    shields.clear();
    usingUntil = 0;
    fxSent = null;
    seen.clear();
    wiped.clear();
    water.detach();
    for (const el of nodes.values()) el.remove();
    nodes.clear();
    layer.querySelectorAll('.fx-reveal, .fx-plus, .fx-shards, .fx-frost, .fx-wave, .fx-drops').forEach((el) => el.remove());
    paint();
  }

  // 화면 시험용: 서버 없는 시험 모드(?local)에서만 내 화면에 효과를 바로 건다 (점수·판정과 무관, 실제 사이트에서는 없음)
  if (new URLSearchParams(location.search).has('local')) {
    window.__tgameItemFx = (kind) => {
      if (kind === 'clear') { reset(); reportFx(); return 'clear'; } // 걸린 효과·방패 모두 지우기
      const r = fx.hit(kind, Date.now(), { empty: emptyCells });
      render();
      reportFx();
      return r;
    };
  }

  return {
    active, canSelect, intercept, render, onEvent, reset,
    stop() {
      clearInterval(timer);
      water.detach();
      clearTimeout(noteTimer);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
    },
  };
}
