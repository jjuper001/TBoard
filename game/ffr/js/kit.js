// 1945 FFR = 1945 FF의 규칙·조작·소리·모형에 실사 그리기를 끼운 것. 여기 적은 것만 다르다 (strike/js/play.js의 KIT)
import { KIT } from '../../strike/js/play.js?v=b15cab59';
import * as store from '../../strike/js/store.js?v=b15cab59';
import { RealRenderer, GRADES } from './real.js?v=b15cab59';
import { RealScene } from './scene.js?v=b15cab59';
import { RealCabin, drawBand } from './cabin.js?v=b15cab59';

const query = new URLSearchParams(globalThis.location?.search ?? ''); const asked = query.get('grade'); const limit = Number(query.get('long')) || 0; // 시험용: ?grade=0~2, ?long=긴 쪽의 점 수
const now = () => (asked ? Number(asked) : store.load().grade); const phone = () => !!globalThis.matchMedia?.('(pointer: coarse)').matches;
/** 화질: 저절로(느리면 한 단계씩 낮춘다) · 높음 · 보통 · 가벼움 */
const quality = {
  name: () => (now() === 'auto' ? '자동' : GRADES[now()].name),
  start(r) { const g = now(); r.limit = limit; r.steady = g !== 'auto'; r.coarse = g === 'auto' ? (phone() ? 1 : 0) : g; },
  next(r) { const list = ['auto', 0, 1, 2]; const was = store.load().grade; store.save({ grade: list[(list.indexOf(was) + 1) % list.length] }); this.start(r); r.time = 0; r.lag = 0.016; r.resize(r.w, r.h); },
};
export const FFR = { ...KIT, key: 'tgame-ffr', name: '1945 FFR', icon: '🎬', tag: 'FFR · ', box: 'ffr', Renderer: RealRenderer, Scene: RealScene, Cabin: RealCabin, drawFilm: drawBand, art: false, quality };
