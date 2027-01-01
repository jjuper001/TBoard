// 1945 FFR의 시작: 1945 FF의 혼자 하기 화면에 실사 무대(kit.js)를 끼워 연다
import { solo } from '../../strike/js/solo.js?v=b15cab59';
import { FFR } from './kit.js?v=b15cab59';

await solo(document.getElementById('strike'), FFR, '__ffr');
