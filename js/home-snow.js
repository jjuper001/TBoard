// 첫 화면 눈 내림 (2026-12-20 사용자 요청 "겨울 산일 때 메인 페이지에 눈이 보일 듯 말 듯 내리게", DB R0038 effect = 'snow')
// 첫 화면(body[data-screen="home"])에서만 그리고, 다른 화면·숨은 탭에서는 멈춘다. 움직임 줄이기를 켠 사람(휴대폰 '애니메이션 제거' 포함)에게는 느리게 내린다 (2026-12-21 휴대폰에서 안 보인다는 신고)
// 눈송이 수·크기·불투명도는 일부러 작게 (보일 듯 말 듯)

let canvas = null;
let flakes = [];
let raf = 0;
let on = false;
let reduced = false; // 움직임 줄이기: 눈은 그리되 더 느리게
// 작은 화면(휴대폰)은 눈송이를 크고 진하게 (흰 눈이 밝은 하늘에 묻히지 않게)
const flakeScale = (w) => (w < 600 ? 1.7 : 1);

// 눈송이 하나 (x·y는 0~1 비율, 크기 px, 속도는 초당 화면 높이 비율)
export function makeFlake(rand = Math.random, top = false, scale = 1) {
  return {
    x: rand(),
    y: top ? -0.02 : rand(),
    r: (0.8 + rand() * 1.6) * scale,
    a: Math.min(0.85, (0.18 + rand() * 0.32) * (scale > 1 ? 1.5 : 1)),
    vy: 0.025 + rand() * 0.035,
    sway: 0.004 + rand() * 0.008,
    phase: rand() * Math.PI * 2,
  };
}
// 화면 넓이에 맞춘 눈송이 수 (넓을수록 조금 더, 최대 90)
export function flakeCount(width, height) {
  return Math.max(40, Math.min(90, Math.round((width * height) / 22000)));
}

const visible = () => on && document.body.dataset.screen === 'home' && !document.hidden;

function frame(prev) {
  raf = 0;
  if (!visible() || !canvas) return;
  const now = performance.now();
  const dt = Math.min(0.05, (now - prev) / 1000);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const want = flakeCount(w, h);
    while (flakes.length < want) flakes.push(makeFlake(Math.random, false, flakeScale(w)));
    flakes.length = want;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#fff';
  for (let i = 0; i < flakes.length; i += 1) {
    const f = flakes[i];
    f.y += f.vy * dt * (reduced ? 0.4 : 1);
    f.phase += dt * 0.8;
    if (f.y > 1.02) flakes[i] = makeFlake(Math.random, true, flakeScale(w));
    const x = (f.x + Math.sin(f.phase) * f.sway) * w;
    ctx.globalAlpha = f.a;
    ctx.beginPath();
    ctx.arc(x, f.y * h, f.r, 0, Math.PI * 2);
    ctx.fill();
  }
  raf = requestAnimationFrame(() => frame(now));
}

function kick() {
  if (!raf && visible()) raf = requestAnimationFrame(() => frame(performance.now()));
}

// 켜고 끄기. 첫 화면이 아닐 때 켜 두어도 그리지 않고, 첫 화면으로 오면 render()가 refreshHomeSnow()로 다시 깨운다
export function setHomeSnow(enable) {
  reduced = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  on = Boolean(enable);
  if (on && !canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'home-snow';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    document.addEventListener('visibilitychange', kick);
  }
  if (canvas) canvas.hidden = !on;
  if (!on) { if (raf) cancelAnimationFrame(raf); raf = 0; return; }
  kick();
}
export function refreshHomeSnow() { kick(); }
