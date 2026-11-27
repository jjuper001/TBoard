// 칸 누르기와 가이드 숫자 (혼자·같이 하기 공용, DOM 없음)
// - 가이드 숫자: 판에서 같은 숫자(메모 포함)를 강조해서 보여 주는 숫자. 숫자판 버튼에도 선택 표시
// - 같은 칸을 빠르게 두 번 누르면(더블클릭·더블탭) "두 번 누르기"
//   휴대폰은 dblclick 이벤트가 잘 오지 않아서 누른 시각으로 직접 판단한다

export const DOUBLE_MS = 350;

/** 칸 번호를 받아 한 번 누르기(onTap) / 두 번 누르기(onDouble)로 나눠 주는 함수 */
export function makeTapper(onTap, onDouble, now = () => Date.now()) {
  let last = null;
  return (i) => {
    const t = now();
    if (last && last.i === i && t - last.t < DOUBLE_MS) {
      last = null;
      onDouble(i);
    } else {
      last = { i, t };
      onTap(i);
    }
  };
}

/** 숫자판에서 숫자를 눌렀을 때 가이드: 같은 숫자를 다시 누르면 끈다 */
export const toggleGuide = (guide, d) => (guide === d ? 0 : d);
