// 스쿼트 자세 테스트: J-Fitness와 따로 여는 시험용 앱. 로그인도 저장도 없다. 영상은 이 휴대폰 안에서만 본다
import { mountForm } from './views/form.js';
let timer;
const toast = (t, bad) => { let e = document.getElementById('toast'); if (!e) { e = document.createElement('div'); e.id = 'toast'; e.setAttribute('role', 'status'); document.body.append(e); } e.textContent = t; e.className = bad ? 'on bad' : 'on'; clearTimeout(timer); timer = setTimeout(() => { e.className = ''; }, bad ? 5000 : 2400); };
mountForm(document.getElementById('form-host'), { toast }, ['squat']);
