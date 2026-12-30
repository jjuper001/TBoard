// 기기끼리 잇기의 상태를 쉬운 말로 (판타지 서바이벌·판타지 런 공통). 인터넷 주소는 보여 주지도 남기지도 않는다
import { esc } from '../../common/util.js?v=8bcdac46';

export const stateText = { direct: '직접 연결', relay: '서버로 연결', linking: '잇는 중…', fail: '연결 안 됨' };

/** 이어지지 않는 까닭과 할 일. host = 내가 방을 여는 쪽인가 */
export function whyText(why, name, host) {
  const again = ' 계속 다시 해 보고 있어요.';
  return {
    offline: `내 인터넷이 잠깐 끊긴 것 같아요. 와이파이나 데이터를 확인해 주세요.${again}`,
    old: `${name} 님의 게임이 옛 버전이에요. 두 사람 모두 화면을 새로고침해 주세요.`,
    full: `직접 연결이 막힌 사람이 많아 ${host ? `${name} 님을` : '나를'} 이어 줄 서버 자리가 없어요. 와이파이 대신 데이터로(또는 반대로) 바꿔 보세요.${again}`,
    silent: `${name} 님의 화면이 답하지 않아요. ${name} 님이 게임 화면을 켜 두었는지 보고, 새로고침해 달라고 해 주세요.${again}`,
    blocked: `${name} 님과 직접 연결도, 서버를 거친 연결도 안 되고 있어요. 와이파이 대신 데이터로(또는 반대로) 바꾸거나 두 사람 모두 새로고침해 주세요.${again}`,
  }[why];
}

export const takenHTML = '<h2>다른 화면에서 하는 중</h2><p class="lead">같은 계정(또는 복사한 탭)으로 다른 화면에도 들어와 있어요. 한 사람은 한 화면에서만 할 수 있어 이 화면은 멈췄어요. 두 기기로 같이 하려면 한쪽은 다른 계정이나 비회원으로 들어와 주세요</p><button class="cta" data-a="here">이 화면에서 하기</button>';

const ICE = { new: '시작 전', connecting: '시도 중', connected: '됨', disconnected: '흔들림', failed: '막힘', closed: '닫힘', unsupported: '이 브라우저에 기능이 없음' };
const count = (k) => (k ? `안쪽 ${k.host}·바깥 ${k.srflx}` : '아직 없음');
export function reportLines(links, others, host) {
  const list = others().map(({ id, name }) => {
    const r = links.report(id);
    return [`${name}: ${stateText[r.state]}${r.rtt !== null ? ` (다녀오는 데 ${(r.rtt / 1000).toFixed(2)}초)` : ''}`,
      `  직접 연결 ${ICE[r.ice] ?? '시작 전'}${host ? '' : ` · ${r.tries}번 해 봄`} · 상대 답 ${r.heard ? '있음' : '없음'}${r.old ? ' · 버전 다름' : ''}`,
      `  찾은 길 나 ${count(r.mine)} / 상대 ${count(r.theirs)}`];
  }).flat();
  return [`방 연결 ${links.online ? '됨' : '끊김'} · 나는 ${host ? '여는 쪽' : '참가하는 쪽'}`, ...(list.length ? list : ['아직 같이 하는 사람이 없어요'])];
}

/** 펼쳐 보는 "연결 상태" 칸. 펼친 동안만 1초마다 새로 쓴다 */
export function netPanel(links, others, amHost) {
  const el = document.createElement('details'); el.className = 'net-state';
  el.innerHTML = '<summary>📶 연결 상태</summary><pre></pre><button type="button" class="ghost">복사</button>';
  const pre = el.querySelector('pre'); const button = el.querySelector('button');
  const draw = () => { if (el.open) pre.innerHTML = esc(reportLines(links, others, amHost()).join('\n')); };
  el.addEventListener('toggle', draw); const timer = setInterval(draw, 1000);
  button.addEventListener('click', () => navigator.clipboard?.writeText(pre.textContent).then(() => { button.textContent = '복사했어요'; setTimeout(() => { button.textContent = '복사'; }, 1500); }, () => {}));
  return { el, stop() { clearInterval(timer); } };
}
