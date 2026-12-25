// 🥒 피클 컴퓨터(🤖) 고르기 (네트워크·DOM 없음, 테스트에서도 import). 기획서 3-2
// - 반칙 없음: 자기 손패와 지금까지 나온 카드만 본다 (남의 손패는 안 봄)
// - 쉬움: 낼 수 있는 카드 중 무작위
// - 보통: 규칙 알고리즘. 1~6판에는 판을 이겨도 되므로 큰 카드부터 버리고, 작은 카드·1은 마지막 판까지 아낌
//         (마지막 판은 남은 한 장이라 고를 수 없으므로, 그때 작은 카드가 남게 하는 것이 전부)
// - 어려움: 보통 + 흉내 내기. 아직 안 나온 카드를 남들에게 무작위로 나눠 남은 판을 여러 번 미리 해 보고
//          받을 피클(탈락까지 남은 여유를 봄)이 가장 적은 카드를 고름. 휴대폰에서 0.1초 안쪽이 되게 횟수 조절
import { legalCards, trickWinner, topOf, picklesOf, deck, HAND, OUT_AT } from './pickle.js?v=58fccee1';

/**
 * ctx: { hand, table: [{id, card}], trick(1~7), played: 지난 판들에 나온 카드, others: [{ id, left }] 이번 판에 아직 안 낸 사람과 남은 카드 수(자리 순서),
 *        all: [{ id, left }] 이번 라운드 모든 사람(나 포함, 자리 순서), me, pickles: { id: 수 } }
 */
export function chooseCard(level, ctx, random = Math.random) {
  const legal = legalCards(ctx.hand, ctx.table);
  if (legal.length <= 1) return legal[0] ?? null;
  if (level === 'easy') return legal[Math.floor(random() * legal.length)];
  if (level === 'hard') return simulate(ctx, legal, random) ?? normalPick(ctx.hand, ctx.table);
  return normalPick(ctx.hand, ctx.table);
}

/** 보통: 이길 수 있는 판(가장 큰 카드 이상을 낼 수 있음)이면 가장 큰 카드를 버림. 아니면 가장 작은 카드(어쩔 수 없음) */
export function normalPick(hand, table) {
  const legal = legalCards(hand, table);
  if (legal.length <= 1) return legal[0] ?? null;
  const sorted = [...hand].sort((a, b) => a - b);
  const smallest = sorted[0];
  // 손에 남은 카드 중 가장 작은 것은 마지막 판용으로 아낀다 (같은 숫자가 두 장이면 하나는 써도 됨)
  const keep = sorted.filter((c) => c === smallest).length > 1 ? null : smallest;
  const big = legal.filter((c) => c !== keep);
  return big.length ? Math.max(...big) : legal[0];
}

// 남은 판을 끝까지 해 보기: 나는 첫 카드를 정하고 그 뒤는 보통, 남들은 보통. 마지막 판 승자의 피클
function playout(ctx, first, hands, random) {
  const order = ctx.all.map((p) => p.id);
  const h = Object.fromEntries(order.map((id) => [id, (id === ctx.me ? ctx.hand : hands[id]).slice()]));
  let table = ctx.table.slice();
  let trick = ctx.trick;
  let turn = ctx.me;
  let lead = table.length ? table[0].id : ctx.me;
  let firstMove = true;
  for (let guard = 0; guard < 200; guard++) {
    const hand = h[turn];
    const card = firstMove ? first : normalPick(hand, table);
    firstMove = false;
    hand.splice(hand.indexOf(card), 1);
    table.push({ id: turn, card });
    if (table.length < order.length) {
      turn = order[(order.indexOf(turn) + 1) % order.length];
      continue;
    }
    const winner = trickWinner(table);
    if (trick >= HAND) {
      const top = topOf(table);
      const gain = picklesOf(top) * (table.some((t) => t.card === 1) ? 2 : 1);
      return { winner, gain };
    }
    trick += 1;
    table = [];
    lead = winner;
    turn = lead;
  }
  return { winner: null, gain: 0 };
}

/** 어려움: 후보마다 여러 번 미리 해 보고 내가 받을 피클이 가장 적은 카드 (같으면 보통이 고를 카드 쪽) */
export function simulate(ctx, legal, random = Math.random, budget = 600) {
  if (!ctx.all?.length) return null;
  // 아직 안 나온 카드 = 전체 − 내 손 − 지난 판들 − 이번 판에 나온 것
  const unseen = deck();
  for (const c of [...ctx.hand, ...ctx.played, ...ctx.table.map((t) => t.card)]) {
    const k = unseen.indexOf(c);
    if (k >= 0) unseen.splice(k, 1);
  }
  const others = ctx.all.filter((p) => p.id !== ctx.me);
  const need = others.reduce((s, p) => s + p.left, 0);
  if (need > unseen.length) return null;
  const tries = Math.max(8, Math.floor(budget / legal.length));
  const pref = normalPick(ctx.hand, ctx.table);
  const mine = ctx.pickles?.[ctx.me] ?? 0;
  let best = null;
  for (const card of legal) {
    let cost = 0;
    for (let t = 0; t < tries; t++) {
      const pool = unseen.slice();
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      const hands = {};
      let k = 0;
      for (const p of others) { hands[p.id] = pool.slice(k, k + p.left); k += p.left; }
      const r = playout(ctx, card, hands, random);
      // 내가 받으면 피클, 그 피클로 탈락하면 크게
      if (r.winner === ctx.me) cost += r.gain + (mine + r.gain >= OUT_AT ? 10 : 0);
    }
    const score = cost / tries - (card === pref ? 0.01 : 0);
    if (!best || score < best.score) best = { card, score };
  }
  return best?.card ?? null;
}

/** 게임 상태에서 컴퓨터가 볼 수 있는 것만 꺼냄 (남의 손패는 수만) */
export function botContext(game, id) {
  const live = game.alive();
  return {
    me: id,
    hand: game.handOf(id).slice(),
    table: game.table.slice(),
    trick: game.trick,
    played: game.played.slice(),
    pickles: { ...game.pickles },
    all: live.map((p) => ({ id: p, left: game.handOf(p).length })),
  };
}
