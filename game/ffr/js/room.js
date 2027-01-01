// 같이 하기 방 안의 1945 FFR: 준비·싸움·결과·기기끼리 잇기는 1945 FF 것(strike/js/room-view.js)을 그대로 쓰고 무대만 바꾼다
import { mountStrike } from '../../strike/js/room-view.js?v=b15cab59';
import { FFR } from './kit.js?v=b15cab59';

export const mountFFR = (root, opts) => mountStrike(root, { ...opts, kit: FFR });
