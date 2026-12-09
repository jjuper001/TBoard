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
import { ITEMS, bagList, Effects, isAttack, ICE_TAPS, BOMB_FLY_MS, MOLE_RUN_MS } from './items.js?v=acfb975';
import { esc } from '../../common/util.js?v=acfb975';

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
    <div class="item-head"><b>🎁 내 아이템</b><span class="item-fx" id="item-fx"></span></div>
    <div class="item-slots" id="item-slots" role="group" aria-label="내 아이템"></div>
    <p class="item-note" id="item-note" role="status"></p>`;
  root.appendChild(bar);
  const slotsEl = bar.querySelector('#item-slots');
  const fxEl = bar.querySelector('#item-fx');
  const noteEl = bar.querySelector('#item-note');

  const nodes = new Map(); // 미니게임 요소: 열쇠 → 요소 (애니메이션이 끊기지 않게 다시 만들지 않음)
  const shields = new Map(); // 남이 켠 방패: id → 끝나는 시각 (이름표 빛)
  let usingUntil = 0; // 아이템을 쓰고 이벤트를 기다리는 동안 다시 못 누르게
  let noteTimer = null;
  let wiping = false;
  let wiped = { i: -1, at: 0 }; // 방금 눌러 닦은 칸 (그 누르기의 click으로 칸이 골라지지 않게)
  let fxSent = null; // 마지막으로 보낸 효과 목록 { key, at }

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
  function fly(from, to, text = '🎁', cls = '') {
    if (!from || !to) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const el = document.createElement('span');
    el.className = `gift-fly ${cls}`;
    el.textContent = text;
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
        later.push(() => fly(cells[ev.i], slotsEl.querySelector(`[data-item="${ev.item}"]`) ?? slotsEl, it.emoji, 'item'));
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
      for (const id of targets) fly(from, chipOf(id), it.emoji, 'item');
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
          shown.textContent = res === 'blocked' ? '🛡️' : it.emoji;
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
  function bonus(x, y, label = '+1') {
    request({ type: 'bonus' });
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
    if (fx.wipe(i)) { paint(); return true; }
    if (wiped.i === i && Date.now() - wiped.at < 600) return true;
    return !fx.canSelect(i); // 얼음·그을음·구멍 칸은 고를 수 없음
  }

  // 물 닦기: 누르든 끌든 (판 위에서 손가락을 움직이면 지나간 칸이 닦임)
  // 물막 위에 폭탄·풍선 등이 떠 있어도 닦이도록, 손가락 자리를 판 좌표로 바꿔 칸을 찾는다
  const boardEl = wrap.querySelector('.board') ?? wrap;
  function cellAt(x, y) {
    const r = boardEl.getBoundingClientRect();
    if (!r.width || x < r.left || y < r.top || x >= r.right || y >= r.bottom) return -1;
    return Math.floor(((y - r.top) / r.height) * 9) * 9 + Math.floor(((x - r.left) / r.width) * 9);
  }
  function wipeAt(e) {
    const i = cellAt(e.clientX, e.clientY);
    if (i >= 0 && fx.wipe(i)) { wiped = { i, at: Date.now() }; paint(); }
  }
  const onDown = (e) => { if (fx.water) { wiping = true; wipeAt(e); } };
  const onMove = (e) => { if (wiping && fx.water) wipeAt(e); };
  const onUp = () => { wiping = false; };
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
    if (fx.water) { wiping = true; wipeAt(e); } // 물막 아래 것을 눌러도 그 자리 물은 같이 닦임
    const now = Date.now();
    const kind = t.dataset.fx;
    const k = Number(t.dataset.k);
    const pos = posOf(t);
    if (kind === 'ice') {
      const n = fx.tapIce(k);
      if (n >= ICE_TAPS) shatter(t);
    } else if (kind === 'bomb') {
      if (fx.hitBomb(k, now)) { boom(t, true); bonus(pos.x, pos.y); }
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
  function shatter(el) { el.classList.add('broken'); detach(el, 500); }
  function boom(el, good) { el.classList.add(good ? 'hit' : 'land'); detach(el, 450); }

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
    // 🧊 얼음: 상자 9개, 두드린 횟수에 따라 금
    if (fx.ice) {
      for (let b = 0; b < 9; b++) {
        const taps = fx.iceAt(b);
        if (taps >= ICE_TAPS) continue;
        const key = `ice${b}`;
        keep.add(key);
        const el = want(key, () => {
          const d = document.createElement('button');
          d.className = 'fx-ice';
          d.dataset.fx = 'ice';
          d.dataset.k = String(b);
          d.setAttribute('aria-label', `얼음 ${b + 1}번 상자 두드리기`);
          const p = boxPos(b);
          d.style.left = `${p.x}%`;
          d.style.top = `${p.y}%`;
          return d;
        });
        el.dataset.taps = String(taps);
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
        d.textContent = '💣';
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
    // 💦 물막: 맨 위 (휴대폰 화면에 물을 뿌린 것). 누르기는 통과, 닦은 칸만 맑아짐
    if (fx.water) {
      keep.add('water');
      const film = want('water', () => {
        const d = document.createElement('div');
        d.className = 'fx-water';
        d.setAttribute('aria-hidden', 'true');
        d.innerHTML = Array.from({ length: 81 }, (_, i) => `<i style="--d:${(i * 37) % 11}"></i>`).join('');
        return d;
      });
      [...film.children].forEach((drop, i) => drop.classList.toggle('dry', !fx.water.wet.has(i)));
    }
    for (const [key, el] of nodes) {
      if (keep.has(key)) continue;
      nodes.delete(key);
      if (key.startsWith('bomb')) boom(el, false);
      else if (key.startsWith('balloon')) { el.classList.add('away'); detach(el, 700); }
      else if (key === 'water') { el.classList.add('gone'); setTimeout(() => el.remove(), 400); }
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
    fxEl.textContent = statusText(now);
  }

  function statusText(now) {
    const s = [];
    const left = (until) => Math.max(0, Math.ceil((until - now) / 1000));
    if (fx.shielded(now)) s.push(`🛡️ ${left(fx.shieldUntil)}초`);
    if (fx.water) s.push(`💦 ${left(fx.water.until)}초`);
    if (fx.ice) s.push(`🧊 ${left(fx.ice.until)}초`);
    if (fx.bombs.length) s.push(`💣 ${fx.bombs.length}`);
    if (fx.mole) s.push(`🐹 ${fx.mole.left}`);
    if (fx.balloons) s.push(`🎈 ${left(fx.balloons.until)}초`);
    return s.join(' · ');
  }

  // ── 내 아이템 칸 ──
  function render() {
    bar.hidden = !active();
    wrap.classList.toggle('itemwar', active());
    if (!active()) return;
    const g = game();
    const mine = bagList(g.bagOf(me.id));
    const can = !!g.players[me.id] && g.playing && !g.done && Date.now() >= usingUntil;
    slotsEl.innerHTML = mine.length
      ? mine.map(({ kind, n }) => `
        <button class="item-slot" data-item="${kind}" ${can ? '' : 'disabled'} title="${esc(ITEMS[kind].desc)}">
          <span class="item-emoji" aria-hidden="true">${ITEMS[kind].emoji}</span><span>${ITEMS[kind].name}</span>${n > 1 ? `<b>×${n}</b>` : ''}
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
    for (const li of players.children) {
      const id = li.dataset.id;
      const list = !active() ? [] : id === me.id ? fx.kinds() : g.fxOf(id);
      let tag = li.querySelector(':scope > .pfx');
      if (!tag) {
        if (!list.length) continue;
        tag = document.createElement('span');
        tag.className = 'pfx';
        li.appendChild(tag);
      }
      const text = list.map((k) => ITEMS[k].emoji).join('');
      if (tag.textContent !== text) {
        tag.textContent = text;
        tag.setAttribute('aria-label', list.length ? `당하는 효과: ${list.map((k) => ITEMS[k].name).join(', ')}` : '');
      }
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
        // 얼음 상자에 떨어진 폭탄: 그 상자 얼음이 깨짐 (그을음 없음)
        const ice = nodes.get(`ice${o.box}`);
        if (ice) shatter(ice);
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
    for (const el of nodes.values()) el.remove();
    nodes.clear();
    layer.querySelectorAll('.fx-reveal, .fx-plus').forEach((el) => el.remove());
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
      clearTimeout(noteTimer);
      removeEventListener('pointerup', onUp);
      removeEventListener('pointercancel', onUp);
    },
  };
}
