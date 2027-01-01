// 같이 하기 방 안의 판타지 서바이벌 3D: 준비·싸움·결과·기기끼리 잇기는 판타지 서바이벌 것(survivor/js/room-view.js)을 그대로 쓰고, 무대(그리기·시점)와 이름만 바꾼다
import { mountSurvivor } from '../../survivor/js/room-view.js?v=a870e0e0';
import { makeStage } from './stage.js?v=a870e0e0';

export const KIT = {
  title: '🏔️ 판타지 서바이벌 3D', game: 'survivor3d', counter: true, // counter = 보스 공격을 되받아치기 (survivor/js/counter.js)
  tip: '오른쪽 위 단추(컴퓨터는 V)로 시점을 바꿔요: 🦅 위에서 → 🏃 등 뒤에서 → 👁️ 일인칭. 등 뒤·일인칭에서는 위로 밀면 앞으로, 옆으로 밀면 그쪽으로 돌아요. 다른 손가락(컴퓨터는 마우스 오른쪽 단추, Q·E)으로 둘러볼 수 있어요. 시점은 사람마다 따로예요</li><li><b>반격</b>: 보스의 공격이 닿기 직전(내 발밑의 고리가 번쩍일 때) 더블 클릭하면 횟수가 줄지 않고 되받아쳐요',
  failed: (e) => (e?.message === 'no-webgl2' ? '이 브라우저에서는 3D를 그릴 수 없어요. 다른 브라우저로 열어 주세요' : '그림을 불러오지 못했어요'),
  stage(box, o) { box.classList.add('s3', 'playing'); const s = makeStage(box, o); return { ...s, stop() { box.classList.remove('s3', 'playing'); s.stop(); } }; },
};
export const mountSurvivor3D = (root, opts) => mountSurvivor(root, { ...opts, kit: KIT });
