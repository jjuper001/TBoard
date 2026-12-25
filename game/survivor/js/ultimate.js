// 전멸 아이템을 먹으면 나가는 직업별 필살기의 피해. 모습은 ultfx.js, 숫자는 data.js의 ULTS. DOM 없음
import { HEROES, ULTS } from './data.js?v=7213fb1d';

/** 이어지는 동안 화면 안을 계속 치고, 마지막에 크게 터진다. g.p = 먹은 사람 */
export function ultimate(g) {
  const p = g.p; const { cls } = HEROES[p.hero]; const { sec } = ULTS[cls];
  p.guard = Math.max(p.guard, sec + 0.3);
  g.emit('ult', { pl: p.index, x: p.x, y: p.y, cls });
  const strike = (k) => { for (const e of g.enemies) if (!e.dead && g.onScreen(e)) g.hit(e, (e.boss ? 300 + g.t : 200 + g.t * 2) * k, null); };
  const from = cls === 'mage' ? 0.45 : 0.12; // 마법사는 마법진을 다 그린 뒤부터
  for (let i = 0; i < 6; i++) g.delay(sec * (from + ((0.92 - from) * i) / 6), () => strike(0.12));
  g.delay(sec * 0.92, () => { strike(1); for (const e of g.enemies) if (!e.dead && !e.boss && !e.elite && g.onScreen(e)) g.kill(e, p); }); // 보스와 정예만 버틴다
}
