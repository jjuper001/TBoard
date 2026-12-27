import { h, big, btn, link, card, row, note, pick, field, icon, when, mdw, md, hms } from '../ui.js';
import { addDays, diffDays, DOW } from '../rules/dates.js';
import { cardEffects, CARD_DONE } from '../rules/card.js';
import { restCarb } from '../rules/food.js';
import { YNU, PARTS, nameOf } from './common.js';
import { GOALS, goalName } from './goals.js';
import { VERSION } from '../config.js';

export function meView({ S, store }) {
  const g = S.garmin, fx = cardEffects(S.card ?? {});
  return h`${card('설정', h`<nav class="menu"><a href="#/me/setup"><span>목표와 생활<small>${(S.settings.goals ?? []).map((k) => goalName(S, k)).join(' → ')}</small></span>${icon('go', 18)}</a><a href="#/me/card"><span>건강 카드<small>${offList(fx).join(', ') || '꺼진 기능 없음'}</small></span>${icon('go', 18)}</a><a href="#/me/connect"><span>Garmin 연결과 내 자료<small>${g?.connected ? `연결됨, 키 끝 ${g.last4}` : '연결 안 됨'}</small></span>${icon('go', 18)}</a></nav>`)}
  ${store.sample ? h`<div class="acts">${btn('견본 끝내기', 'leave', { cls: 'ghost' })}</div>` : note('로그아웃은 J-Board에서 해요. 같은 로그인을 함께 써요.')}
  ${note(`J-Fitness ${VERSION}. 일반 건강·운동 정보이며 의학적 조언이 아니에요. 증상이 있으면 진료를 받으세요.`)}`;
}
export const offList = (fx) => [fx.needCheck && '센 운동은 의료 확인 뒤에', fx.foodOff && '식사 숫자와 제안 끔', fx.heartOff && '심장 신호 판정 끔', fx.injuries.length && '장거리는 105%까지만'].filter(Boolean);

const cardFields = (d) => { const c = d.card ?? {}, ask = [c.heart, c.metabolic].some((v) => v === 'yes' || v === 'unknown'); return h`${pick(d, 'card.heart', '심장 진단', YNU, { req: true })}${pick(d, 'card.metabolic', '당뇨·콩팥 진단', YNU, { req: true })}${pick(d, 'card.foodAvoid', '식사량 추천을 피할 사정', YNU, { req: true })}${pick(d, 'card.meds', '심박에 영향 주는 약', YNU, { req: true })}${pick(d, 'card.injuries', '부상 부위', [['none', '없음'], ...PARTS], { multi: true, none: 'none', req: true, hint: '여러 개' })}${ask ? pick(d, 'card.checked', '최근 1년 안 의료 확인', [[true, '받음'], [false, '아직']]) : ''}`; };
export const readCard = (c) => ({ heart: c.heart, metabolic: c.metabolic, foodAvoid: c.foodAvoid, meds: c.meds, injuries: (c.injuries ?? []).filter((x) => x !== 'none'), checked: c.checked === true });
export const cardOk = (c) => !!c && CARD_DONE({ ...c }) && c.injuries.length > 0;
export function cardView({ ui }) {
  const d = ui.draft, ok = cardOk(d.card), fx = ok ? cardEffects(readCard(d.card)) : null;
  return h`${note('모든 제안이 이 카드를 먼저 봐요. 병 이름이나 약 이름은 받지 않아요. "모름"은 "있음"과 같게 다뤄요.')}${card('내 답', cardFields(d))}
  ${fx ? card('이 답 때문에 바뀌는 것', offList(fx).length ? h`<ul>${offList(fx).map((x) => h`<li>${x}</li>`)}</ul>` : note('꺼지는 기능이 없어요.')) : ''}<div class="acts end">${btn('저장', 'saveCard', { off: !ok })}</div>`;
}

const BOWLS = [[0, '없음'], [0.5, '반 공기'], [1, '1공기'], [1.5, '1공기 반']];
export const bowlsOf = (d) => (['am', 'noon', 'pm'].every((k) => d.bowl?.[k] != null) ? d.bowl.am + d.bowl.noon + d.bowl.pm : null);
export function stepOk(d, i) {
  const s = d.s;
  if (i === 0) return s.goals?.length > 0 && (!s.goals.includes('marathon') || s.goalSec > 0) && s.recentLong > 0;
  if (i === 1) return cardOk(d.card);
  if (i === 2) return s.days?.length > 0 && s.hours >= 1 && s.hours <= 40 && s.height >= 100 && s.height <= 230 && s.weight >= 30 && s.weight <= 250 && (s.weightGoal !== 'lose' || (s.weightTo > 0 && s.weightTo < s.weight + 30 && s.weightTo / (s.height / 100) ** 2 >= 18.5));
  return true;
}
const RACES = [['marathon', '마라톤'], ['half', '하프'], ['tri', '철인']];
const STEPS = ['목표', '건강 카드', '몸과 생활', '쉬는 날 식사'];
export function setupView({ S, ui }) {
  const d = ui.draft, s = d.s, first = !S.settings.setupAt, off = cardOk(d.card) ? cardEffects(readCard(d.card)).foodOff : false, b = bowlsOf(d);
  const part = [
    () => h`${pick(d, 's.goals', '무엇을 먼저', GOALS, { multi: true, req: true, hint: '누른 순서가 먼저 할 순서예요' })}${s.goals?.length ? note(`순서: ${s.goals.map((k) => nameOf(GOALS, k)).join(' → ')}`) : ''}${s.goals?.includes('marathon') ? field(d, 's.goalSec', '마라톤 목표 시간', { kind: 'time', ph: '4:30:00', req: true }) : ''}${field(d, 's.recentLong', '최근 한 달에 가장 길게 달린 거리', { kind: 'num', unit: 'km', req: true, hint: '장거리를 여기서 시작해요. 안 달렸으면 3' })}
    ${RACES.map(([k, t]) => h`<div class="ask line"><label for="f-d.${k}">${t} 대회 날짜<small>정했을 때만</small></label><span class="inp wide"><input id="f-d.${k}" type="date" data-k="d.${k}" data-kind="text" value="${d.d?.[k] ?? ''}"></span></div>`)}
    ${field(d, 's.fullSec', '마라톤 최고 기록', { kind: 'time', ph: '4:50:00' })}${field(d, 's.halfSec', '최근 하프', { kind: 'time', ph: '2:10:00' })}${field(d, 's.tenSec', '최근 10km', { kind: 'time', ph: '59:00' })}`,
    () => h`${note('병 이름이나 약 이름은 받지 않아요. 이 답이 모든 제안보다 먼저예요.')}${cardFields(d)}`,
    () => h`${pick(d, 's.days', '운동할 수 있는 요일', [1, 2, 3, 4, 5, 6, 0].map((x) => [x, DOW[x]]), { multi: true, req: true, cls: 'seven' })}${field(d, 's.hours', '한 주에 쓸 수 있는 시간', { kind: 'num', unit: '시간', req: true })}${field(d, 's.height', '키', { kind: 'num', unit: 'cm', req: true })}${field(d, 's.weight', '체중', { kind: 'num', unit: 'kg', req: true })}${field(d, 's.thresholdSec', '젖산역치 페이스', { kind: 'time', unit: '/km', ph: '5:40', hint: 'Garmin 앱에 있으면' })}${off ? '' : h`${pick(d, 's.weightGoal', '체중 목표', [['keep', '유지'], ['lose', '줄이기'], ['gain', '늘리기']], { cls: 'seg' })}${s.weightGoal === 'lose' ? h`${field(d, 's.weightTo', '목표 체중', { kind: 'num', unit: 'kg', hint: '훈련을 해치지 않게 한 주 0.2kg쯤만 줄여요' })}${s.weightTo && s.height && s.weightTo / (s.height / 100) ** 2 < 18.5 ? note('키에 견줘 너무 낮은 목표예요. 조금 올려 주세요.', 'warn') : ''}` : ''}`}`,
    () => (off ? note('건강 카드에 따라 식사량은 묻지 않고, 식사 숫자와 제안도 꺼 둘게요.') : h`${note('쉬는 날 하루에 먹는 밥이 "내 기준"이 돼요. 앞으로 "한 공기 더"는 여기에 더하는 말이에요. 비우면 체중으로 어림해요.')}${pick(d, 'bowl.am', '아침 밥', BOWLS)}${pick(d, 'bowl.noon', '점심 밥', BOWLS)}${pick(d, 'bowl.pm', '저녁 밥', BOWLS)}${row('c', '내 쉬는 날 기준', `탄수화물 약 ${restCarb(s.weight, b)}g`, b == null ? '체중 1kg에 4g으로 어림' : `밥 ${b}공기 + 반찬·과일·간식`)}`),
  ];
  if (!first && d.step == null) return h`${card('', h`<nav class="menu">${STEPS.map((t, i) => h`<button type="button" data-act="step" data-v="${i}"><span>${t}<small>${[(s.goals ?? []).map((k) => nameOf(GOALS, k)).join(' → '), offList(cardEffects(S.card)).join(', ') || '꺼진 기능 없음', `주 ${s.hours}시간, ${s.days.length}일`, s.restBowls == null ? '체중으로 어림' : `밥 ${s.restBowls}공기`][i]}</small></span>${icon('go', 18)}</button>`)}</nav>`)}`;
  const i = d.step ?? 0;
  return h`${first ? h`<ol class="steps" aria-label="${`4단계 중 ${i + 1}단계`}">${STEPS.map((t, k) => h`<li class="${k === i ? 'on' : k < i ? 'past' : ''}">${t}</li>`)}</ol>` : ''}${card(STEPS[i], part[i]())}
  <div class="acts end">${first && i ? btn('이전', 'step', { v: i - 1, cls: 'ghost' }) : ''}${first && i < 3 ? btn('다음', 'step', { v: i + 1, off: !stepOk(d, i) }) : btn(first ? '시작하기' : '저장', 'saveSetup', { off: !stepOk(d, i) })}</div>`;
}

const EXP = [['30', '30일'], ['90', '90일'], ['180', '180일'], ['365', '1년']];
const ERR = { key_rejected: 'Garmin이 키를 받아 주지 않아요. 키를 바꿔 주세요.', rate_limited: '잠시 뒤 다시 가져와 주세요.', garmin_down: 'Garmin에서 답을 받지 못했어요.', key_unreadable: '저장된 키를 풀지 못했어요. 키를 다시 넣어 주세요.', server: '서버에서 처리하지 못했어요.' };
const PAST = { summary: '하루 요약', weight: '체중', activities: '활동 목록', sleep: '잠', hrv: 'HRV', vo2: 'VO2max' }, ymd = (d) => `${d.slice(0, 4)}년 ${md(d)}`;
/** 지난 기록을 언제 것까지 받았는지 한 줄 */
export function pastRow(p) {
  if (!p) return '';
  const miss = p.miss.length ? ` 못 받은 구간이 있어요(${[...new Set(p.miss.map((k) => PAST[k] ?? '자세한 기록'))].join(', ')}). 가져올 때마다 다시 받아 봐요.` : '';
  if (p.done) return row('c', '지난 기록', p.oldest ? `${ymd(p.oldest)}부터` : '없음', `Garmin의 첫 기록까지 살펴봤어요.${p.all ? '' : ' 화면에 안 쓰는 자세한 기록은 뒤에서 더 받는 중이에요. 매일 새벽에도 이어져요.'}${miss}`);
  const why = p.going ? '첫 기록까지 받는 중이에요. 화면을 닫아도 이어져요.' : p.error === 'rate_limited' ? 'Garmin이 쉬라고 해서 멈췄어요. 다음에 가져올 때 이어서 받아요.' : '아직 다 받지 못했어요. 가져오면 이어서 받아요.';
  return row('c', '지난 기록', p.to ? `${ymd(p.to)}까지` : '받는 중', `${why}${miss}`);
}
const DAILY = '연결해 두면 앱을 열지 않아도 서버가 매일 새벽 한 번 새 기록을 받아 와요. 화면에 안 쓰는 값도 나만 볼 수 있게 함께 저장해요. 연결을 끊으면 멈춰요.';
export function connectView({ S, H, ui }) {
  const g = S.garmin, d = ui.draft, on = g?.connected, left = g?.expiresOn ? diffDays(g.expiresOn, H.day) : null, seen = g?.seen ?? {}, last = (k) => (seen[k] ? (seen[k] === H.day ? '오늘' : md(seen[k])) : h`<span class="none">안 옴</span>`);
  const form = h`${pick(d, 'exp', '키를 만들 때 고른 기한', EXP, { cls: 'seg', hint: '끝나기 2주 전에 알려 드려요' })}
  <div class="ask"><label for="garmin-key">Garmin 개인 API 키</label><input id="garmin-key" class="keyin" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore placeholder="복사한 키를 붙여 넣기"></div>
  <div class="acts">${btn(ui.busy ? '확인하는 중' : '연결 확인하고 저장', 'garminConnect', { off: ui.busy })}${on ? btn('그만두기', 'garminCancel', { cls: 'quiet' }) : btn('나중에 넣기', 'garminLater', { cls: 'ghost' })}</div>
  ${on ? '' : note('키가 없어도 모든 화면을 쓸 수 있어요. 잠과 운동은 손으로 적고, 키는 언제든 오른쪽 위 사람 모양 단추에서 넣으면 돼요.')}${note('키는 서버로 한 번 보내 Garmin에 확인한 뒤 암호화해 저장해요. 저장한 뒤에는 끝 네 글자만 보여요. Garmin 아이디와 비밀번호는 받지 않아요.')}${note(DAILY)}`;
  const how = h`<details class="fold" ${on ? '' : h`open`}><summary>키 만드는 방법</summary><div><ol class="how"><li>컴퓨터나 휴대폰 브라우저로 <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener noreferrer">Garmin Connect의 개인 API 키 화면</a>을 열고 로그인해요.</li><li>Create Key를 누르고 약관을 읽은 뒤 동의해요.</li><li>기한을 골라요. 1년이 가장 길어요.</li><li>Create를 누르면 키가 <b>한 번만</b> 보여요. 바로 복사해요.</li><li>이 화면에 붙여 넣고 저장해요.</li></ol>${note('키는 나만 쓰는 것이라 대화나 메모에 남기지 마세요. 잃어버리면 Garmin에서 지우고 새로 만들면 돼요.')}</div></details>`;
  return h`${!S.canGarmin ? card('Garmin', note('이 계정에서는 아직 Garmin 연결을 쓸 수 없어요. 모든 화면은 손으로 적어도 쓸 수 있어요.')) : on ? h`
  ${left != null && left <= 14 ? note(left < 0 ? '키 기한이 지났어요. 새로 만들어 바꿔 주세요.' : `키가 ${left}일 뒤에 끝나요. 새로 만들어 바꿔 주세요.`, 'warn') : ''}
  ${card('Garmin', h`${row('c', '상태', g.lastError ? '확인 필요' : '연결됨', ERR[g.lastError] ?? '')}${row('c', '키', `•••• ${g.last4}`)}${row('c', '마지막으로 가져온 때', g.lastOkAt && when(g.lastOkAt))}${pastRow(g.past)}${g.oldFail ? note('한 달보다 오래된 기록을 불러오지 못했어요. 연결을 확인하고 앱을 다시 열어 주세요.', 'warn') : ''}${row('c', '키가 끝나는 날', g.expiresOn ? md(g.expiresOn) : '모름', g.expiresOn ? `${g.expiresOn.slice(0, 4)}년. 2주 전부터 알려 드려요` : '')}${note(DAILY)}<div class="acts">${btn(ui.busy ? '가져오는 중' : '지금 가져오기', 'garminSync', { off: ui.busy })}${btn('키 바꾸기', 'garminChange', { cls: 'ghost' })}</div>`)}
  ${ui.changing ? card('새 키 넣기', form) : ''}
  ${card('들어오는 값', h`${row('g', '잠', last('sleep_min'))}${row('g', '수면 점수', last('sleep_score'), '안 오면 잔 시간만 써요')}${row('g', 'HRV', last('hrv'))}${row('g', '안정시 심박', last('rhr'))}${row('g', '활동 목록', last('activities'), '위치와 활동 이름은 저장하지 않아요')}${row('g', 'VO2max', last('vo2max'), '안 오면 한 달에 한 번 적기')}${row('g', '체중', last('weight_kg'), '안 오면 아침에 직접 적기')}`)}
  ${card('연결 끊기', ui.cutting ? h`${note('저장된 키를 지워요. 이미 가져온 값은 어떻게 할까요?')}<div class="acts">${btn('키만 지우기', 'garminCut', { v: 'key', cls: 'danger' })}${btn('가져온 값도 지우기', 'garminCut', { v: 'all', cls: 'danger' })}${btn('그만두기', 'cutCancel', { cls: 'quiet' })}</div>` : h`${note('Garmin 화면에서도 키를 지우면 완전히 끊겨요.')}<div class="acts">${btn('연결 끊기', 'cutAsk', { cls: 'ghost' })}</div>`)}` : card('Garmin 연결', form)}
  ${S.canGarmin ? how : ''}
  ${H.M.foodOff ? '' : card('칼로리 숫자', pick(ui, 'kcal', '', [['show', '보이기'], ['hide', '숨기기']], { cls: 'seg' }))}
  ${card('코치에게 줄 요약', pick(ui, 'coach', '잠과 심장 신호', [['words', '평소·벗어남만'], ['numbers', '숫자까지']], { cls: 'seg' }))}
  ${card('누가 볼 수 있나', note('다른 회원은 볼 수 없어요. DB를 관리하는 Claude 작업자는 기술로는 볼 수 있어서, 건강 표를 읽지 않는다는 규칙으로 막아요.'))}
  ${card('내 자료 모두 지우기', ui.wiping ? h`${note('기록과 설정, Garmin 키를 모두 지워요. 되돌릴 수 없어요.', 'warn')}<div class="acts">${btn('모두 지우기', 'wipeAll', { cls: 'danger' })}${btn('그만두기', 'wipeCancel', { cls: 'quiet' })}</div>` : h`${note('건강 기록은 백업에 넣지 않아서 지우면 되살릴 수 없어요.')}<div class="acts">${btn('모두 지우기', 'wipeAsk', { cls: 'ghost' })}</div>`)}`;
}
