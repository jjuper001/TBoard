// 스쿼트 자세 테스트: J-Fitness와 따로 여는 시험용 앱. 로그인도 저장도 없다. 영상은 이 휴대폰 안에서만 본다
import { mountForm } from './views/form.js';
let timer;
const toast = (t, bad) => { let e = document.getElementById('toast'); if (!e) { e = document.createElement('div'); e.id = 'toast'; e.setAttribute('role', 'status'); document.body.append(e); } e.textContent = t; e.className = bad ? 'on bad' : 'on'; clearTimeout(timer); timer = setTimeout(() => { e.className = ''; }, bad ? 5000 : 2400); };
mountForm(document.getElementById('form-host'), { toast }, ['squat']);

// 앱 안에서는 앱 번호를, 웹에서는 받을 수 있는 앱이 올라와 있을 때만 받기 링크를 보인다
const app = globalThis.SquatApp; if (app) document.getElementById('ver').textContent = `J-Squat v${app.version()}`; else fetch('release/version.json', { cache: 'no-store' }).then((r) => r.ok && r.json()).then((v) => { if (v?.versionName) { const e = document.getElementById('get-app'); e.querySelector('a').textContent = `안드로이드 앱 받기 v${v.versionName}`; e.hidden = false; } }).catch(() => {});
