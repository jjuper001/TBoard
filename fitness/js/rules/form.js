// 자세 숫자: 관절 위치에서 각도·발걸음을 계산한다. 영상 한 대(옆모습)로 어림한 값이고 판정이 아니다
import { mean, median } from './dates.js';
// MediaPipe 33점 가운데 쓰는 번호: [왼쪽, 오른쪽]
export const J = { head: [7, 8], shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], hip: [23, 24], knee: [25, 26], ankle: [27, 28], heel: [29, 30], toe: [31, 32] };
export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32]];
const D = 180 / Math.PI, dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** b에서 꺾인 각도(도). 쭉 펴면 180 */
export function angle(a, b, c) { const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]], n = Math.hypot(...u) * Math.hypot(...v); return n ? Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / n))) * D : null; }
const smooth = (s, w = 1) => s.map((_, i) => mean(s.slice(Math.max(0, i - w), i + w + 1)));
const r1 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);

/** frames: [{ t(초), p: 33×[x, y, 보임] | null }]. x·y는 화면 높이를 1로 맞춘 값(아래가 +y) */
export function quality(frames, front = false) {
  const ok = frames.filter((f) => f.p), warn = [];
  if (!frames.length || ok.length < Math.max(5, frames.length * 0.5)) return { ok: false, found: ok.length, total: frames.length, warn: ['사람을 찾지 못한 장면이 많아요. 온몸이 나오게, 한 사람만 찍어 주세요.'] };
  const inside = (q) => (q[1] >= -0.02 && q[1] <= 1.02 && q[0] >= -0.02 ? q[2] : 0); // 화면 밖으로 짐작한 점은 안 보인 것으로 센다
  const vis = [0, 1].map((s) => Math.min(...[J.hip, J.knee, J.ankle].map((j) => mean(ok.map((f) => inside(f.p[j[s]])))))), near = (vis[0] >= vis[1]) === !front ? 0 : 1; // 앞모습이면 덜 보이는 쪽을 기준으로
  const torso = median(ok.map((f) => dist(mid(f.p[11], f.p[12]), mid(f.p[23], f.p[24])))), wide = median(ok.map((f) => Math.abs(f.p[11][0] - f.p[12][0]))) / torso;
  const tall = median(ok.map((f) => Math.max(f.p[29][1], f.p[30][1], f.p[31][1], f.p[32][1]) - f.p[0][1]));
  const up = median(ok.map((f) => Math.abs(lean(f, 1)))), base = { found: ok.length, total: frames.length, near, vis: Math.round(vis[near] * 100) };
  // 믿을 수 없는 영상에는 숫자를 내지 않는다
  if (vis[near] < 0.6) return { ok: false, ...base, warn: ['다리가 잘 안 보여서 숫자를 내지 않았어요. 밝은 곳에서 발끝까지 나오게 찍어 주세요.'] };
  if (up > 60) return { ok: false, ...base, warn: ['몸이 누워 있어서 숫자를 내지 않았어요. 영상이 옆으로 돌아갔는지 봐 주세요.'] };
  if (front && wide < 0.45) warn.push('앞모습이 아닌 것 같아요. 좌우 균형은 정면에서 찍어야 맞아요.');
  if (!front && wide > 0.55) warn.push('옆모습이 아닌 것 같아요. 숫자는 옆에서 찍어야 맞아요.');
  if (tall < 0.35) warn.push('사람이 작게 나왔어요. 조금 더 가까이서 찍어 주세요.');
  return { ok: true, ...base, warn };
}
const legLen = (ok, s) => median(ok.map((f) => dist(f.p[J.hip[s]], f.p[J.knee[s]]) + dist(f.p[J.knee[s]], f.p[J.ankle[s]])));
const facing = (ok) => (mean(ok.map((f) => mean([0, 1].map((s) => f.p[J.toe[s]][0] - f.p[J.heel[s]][0])))) >= 0 ? 1 : -1);
const lean = (f, dir) => { const a = mid(f.p[11], f.p[12]), b = mid(f.p[23], f.p[24]); return Math.atan2((a[0] - b[0]) * dir, b[1] - a[1]) * D; };
const bend = (f, s) => 180 - angle(f.p[J.hip[s]], f.p[J.knee[s]], f.p[J.ankle[s]]);
/** 서로 gap초 넘게 떨어진 봉우리 */
function peaks(s, t, gap, min) { const o = []; for (let i = 1; i < s.length - 1; i++) if (s[i] >= s[i - 1] && s[i] > s[i + 1] && s[i] > min) { const l = o.at(-1); if (l == null || t[i] - t[l] >= gap) o.push(i); else if (s[i] > s[l]) o[o.length - 1] = i; } return o; }

export function running(frames) {
  const q = quality(frames); if (!q.ok) return { kind: 'run', q };
  const ok = frames.filter((f) => f.p), t = ok.map((f) => f.t), dir = facing(ok), s = q.near, L = legLen(ok, s);
  const legs = [0, 1].map((k) => { const fwd = smooth(ok.map((f) => (f.p[J.ankle[k]][0] - f.p[J.hip[k]][0]) * dir / L)); return { fwd, pk: peaks(fwd, t, 0.45, mean(fwd) + 0.1) }; });
  const strides = legs.flatMap((l) => l.pk.slice(1).map((i, k) => t[i] - t[l.pk[k]])).filter((x) => x > 0.45 && x < 1.3), stride = strides.length ? median(strides) : null;
  // 땅에 닿는 때(어림): 발이 가장 앞에 간 뒤 발목이 가장 낮은 높이 가까이로 처음 내려온 장면
  const y = smooth(ok.map((f) => f.p[J.ankle[s]][1])), contacts = [];
  if (stride) for (const i of legs[s].pk) {
    const win = []; for (let k = i; k < ok.length && t[k] <= t[i] + stride * 0.35; k++) win.push(k);
    if (t[win.at(-1)] < t[i] + stride * 0.25) continue;
    const low = Math.max(...win.map((k) => y[k])), c = win.find((k) => y[k] >= low - 0.06 * L); if (c != null) contacts.push({ c, end: win.at(-1) });
  }
  const at = (f) => (contacts.length ? median(contacts.map(f)) : null), hip = ok.map((f) => mid(f.p[23], f.p[24])[1]);
  let bounce = null;
  if (stride) { const w = Math.max(1, Math.round(stride / (median(t.slice(1).map((x, i) => x - t[i])) || 1 / 30) / 2)), flat = hip.map((v, i) => v - mean(hip.slice(Math.max(0, i - w), i + w + 1))).slice(w, -w || undefined), n = Math.max(3, w); const rg = []; for (let i = 0; i + n <= flat.length; i += n) { const a = flat.slice(i, i + n); rg.push(Math.max(...a) - Math.min(...a)); } if (rg.length) bounce = median(rg) / L * 100; }
  if (bounce > 20) { bounce = null; q.warn.push('카메라가 움직여서 위아래 흔들림은 뺐어요. 휴대폰을 세워 두고 찍어 주세요.'); }
  return {
    kind: 'run', q, dir, strides: strides.length, contacts: contacts.map((x) => t[x.c]),
    cadence: stride ? Math.round(120 / stride) : null, lean: r1(mean(ok.map((f) => lean(f, dir)))),
    kneeAtContact: r1(at((x) => bend(ok[x.c], s))), kneeMax: r1(at((x) => Math.max(...ok.slice(x.c, x.end + 1).map((f) => bend(f, s))))),
    footAhead: r1(at((x) => legs[s].fwd[x.c] * 100)), bounce: r1(bounce), poses: stride && contacts.length ? cycle(ok, t, contacts[0].c, stride, s, dir, L) : [],
  };
}
// ── 스쿼트: 한 번마다 세 지점(최소 = 서 있을 때, 중간, 최대 = 가장 앉았을 때)을 잡고, 사용자가 고칠 수 있다
export const KEYS = [['top', '최소', '서 있을 때'], ['mid', '중간', '반쯤 앉았을 때'], ['bottom', '최대', '가장 앉았을 때']];
/** 고칠 수 있는 관절 (카메라 쪽) */
export const POINTS = [['head', '머리(귀)'], ['shoulder', '어깨'], ['elbow', '팔꿈치'], ['wrist', '손목'], ['hip', '엉덩이'], ['knee', '무릎'], ['ankle', '발목'], ['heel', '뒤꿈치'], ['toe', '발끝']];
/** 뼈: 이름, 두 관절 */
export const SEGS = [['머리', 'shoulder', 'head'], ['위팔', 'shoulder', 'elbow'], ['아래팔', 'elbow', 'wrist'], ['몸통', 'hip', 'shoulder'], ['허벅지', 'hip', 'knee'], ['종아리', 'knee', 'ankle'], ['발', 'ankle', 'toe']];
const RIGID = [...SEGS, ['', 'ankle', 'heel'], ['', 'heel', 'toe']];
export const lengths = (k) => Object.fromEntries(SEGS.map(([n, a, b]) => [n, dist(k[a], k[b])]));
/** 다리(허벅지+종아리)를 100으로 본 비율 */
export const ratios = (k) => { const l = lengths(k), leg = l.허벅지 + l.종아리; return SEGS.map(([n]) => [n, Math.round(l[n] / leg * 100)]); };
// 앞모습: 양쪽 관절. 왼쪽·오른쪽은 찍힌 사람 기준. 앞모습일 때 s 자리에 'F'를 쓴다
export const FRONT = [['shoulder', '어깨'], ['hip', '엉덩이'], ['knee', '무릎'], ['ankle', '발목']].flatMap(([j, n]) => [[`${j}L`, `왼쪽 ${n}`, J[j][0]], [`${j}R`, `오른쪽 ${n}`, J[j][1]]]);
export const pointsOf = (s) => (s === 'F' ? FRONT : POINTS);
const nearF = (p) => Object.fromEntries(FRONT.map(([j, , i]) => [j, [...p[i]]]));
const STANDF = Object.fromEntries(FRONT.map(([j]) => [j, [(j.endsWith('L') ? 1 : -1) * (j[0] === 's' ? 0.09 : 0.06), { s: -0.25, h: 0, k: 0.18, a: 0.36 }[j[0]], 0]]));
const near6 = (p, s) => s === 'F' ? nearF(p) : Object.fromEntries(POINTS.map(([j]) => [j, [...p[J[j][s]]]]));
const STAND = { head: [0.02, -0.36, 0], shoulder: [0, -0.25, 0], elbow: [0.02, -0.12, 0], wrist: [0.06, -0.01, 0], hip: [0, 0, 0], knee: [0.02, 0.18, 0], ankle: [0, 0.36, 0], heel: [-0.02, 0.38, 0], toe: [0.08, 0.38, 0] };
/** 그 장면의 관절. 못 찾은 장면이면 가장 가까운 장면, 하나도 없으면 가운데에 서 있는 모양 */
export function pointsAt(frames, i, s, width = 1) {
  for (let d = 0; d < frames.length; d++) for (const k of [i - d, i + d]) if (frames[k]?.p) return { ...near6(frames[k].p, s), guess: d > 0 };
  return { ...Object.fromEntries(Object.entries(s === 'F' ? STANDF : STAND).map(([j, [x, y, v]]) => [j, [width / 2 + x, 0.5 + y, v]])), guess: true };
}
// 무게 중심 어림: 몸 부분의 가운데와 무게 몫(머리, 몸통, 팔, 허벅지, 종아리·발)
const WEIGHT = [['head', 'head', 0.08], ['hip', 'shoulder', 0.46], ['shoulder', 'wrist', 0.1], ['hip', 'knee', 0.21], ['knee', 'ankle', 0.15]];
// 허리 굴곡: 관절점에는 척추가 없어 등 바깥선의 세 점으로 본다 (옆모습만). [이름, 설명, 엉덩이→어깨의 어디, 뒤로 얼마(몸통 길이에 견줌)]
export const BACK = [['backU', '등 위', 0.75, 0.2], ['backM', '허리', 0.4, 0.16], ['backL', '꼬리뼈', 0.1, 0.2]];
/** 등 바깥선의 시작 자리. 윤곽을 못 읽었으면 어림 자리이고, 손으로 옮기기 전에는 숫자를 내지 않는다 */
export function backPoints(k, dir) { const ux = k.shoulder[0] - k.hip[0], uy = k.shoulder[1] - k.hip[1], len = Math.hypot(ux, uy) || 1, n = [uy / len * dir, -ux / len * dir]; return Object.fromEntries(BACK.map(([id, , t, off]) => [id, [k.hip[0] + ux * t + n[0] * len * off, k.hip[1] + uy * t + n[1] * len * off, 1]])); }
/** 사람 윤곽(mask)에서 등 바깥선을 찾는다. inside(x, y) = 그 자리가 사람인가. 못 찾으면 null */
export function backFromMask(k, dir, inside) {
  const ux = k.shoulder[0] - k.hip[0], uy = k.shoulder[1] - k.hip[1], len = Math.hypot(ux, uy); if (!len) return null; const n = [uy / len * dir, -ux / len * dir], out = {};
  for (const [id, , t] of BACK) { const x = k.hip[0] + ux * t, y = k.hip[1] + uy * t; let d = 0; if (!inside(x, y)) return null; while (d < len * 0.6 && inside(x + n[0] * (d + 0.004), y + n[1] * (d + 0.004))) d += 0.004; if (d >= len * 0.6) return null; out[id] = [x + n[0] * d, y + n[1] * d, 1]; }
  return out;
}
/** 허리에서 꺾인 정도(도). +는 배 쪽으로 오목, -는 뒤로 둥글게 */
const curveOf = (k, dir) => { const a = k.backL, m = k.backM, b = k.backU, ux = b[0] - a[0], uy = b[1] - a[1], side = ((m[0] - a[0]) * uy - (m[1] - a[1]) * ux) * -dir; return (180 - angle(a, m, b)) * (side >= 0 ? 1 : -1); };
/** 화면에서 tilt(도, 위쪽이 오른쪽으로 기울면 +)만큼 기운 영상을 바로 세운다 */
export function level(k, tilt) { if (!tilt) return k; const a = tilt / D, c = Math.cos(a), s = Math.sin(a), out = { ...k }; for (const [j, p] of Object.entries(k)) if (Array.isArray(p)) out[j] = [p[0] * c + p[1] * s, -p[0] * s + p[1] * c, p[2]]; return out; }
const bendOf = (k) => 180 - angle(k.hip, k.knee, k.ankle);
/** 한 지점의 숫자. dir = 바라보는 쪽(오른쪽 1, 왼쪽 -1) */
export function keyNumbers(raw, dir, tilt = 0) {
  const k = level(raw, tilt);
  if (k.hipL) { // 앞모습: 왼쪽이 낮거나 왼쪽으로 쏠리면 +. 폭은 두 발목 사이를 100으로 본다
    const m = Math.sign(k.ankleL[0] - k.ankleR[0]) || 1, W = Math.abs(k.ankleL[0] - k.ankleR[0]) || 1e-6, tilt = (a, b) => r1(Math.atan2(a[1] - b[1], Math.abs(a[0] - b[0]) || 1e-6) * D), pc = (v) => r1(v / W * 100);
    return { shoulders: tilt(k.shoulderL, k.shoulderR), hips: tilt(k.hipL, k.hipR), shift: pc((mid(k.hipL, k.hipR)[0] - mid(k.ankleL, k.ankleR)[0]) * m), knees: pc(Math.abs(k.kneeL[0] - k.kneeR[0])), kneeL: pc((k.kneeL[0] - k.ankleL[0]) * m), kneeR: pc((k.ankleR[0] - k.kneeR[0]) * m),
      trunk: r1(Math.atan2((mid(k.shoulderL, k.shoulderR)[0] - mid(k.hipL, k.hipR)[0]) * m, mid(k.hipL, k.hipR)[1] - mid(k.shoulderL, k.shoulderR)[1]) * D), depth: pc(mid(k.kneeL, k.kneeR)[1] - mid(k.hipL, k.hipR)[1]), stance: r1(W / (Math.abs(k.shoulderL[0] - k.shoulderR[0]) || 1e-6) * 100) };
  }
  const L = dist(k.hip, k.knee) + dist(k.knee, k.ankle), tiltF = (a, b) => Math.atan2((b[0] - a[0]) * dir, a[1] - b[1]) * D, lean = tiltF(k.hip, k.shoulder), neck = tiltF(k.shoulder, k.head);
  return { knee: r1(bendOf(k)), hip: r1(180 - angle(k.shoulder, k.hip, k.knee)), lean: r1(lean), kneeToe: r1((k.knee[0] - k.toe[0]) * dir / L * 100), neck: r1(neck), neckTorso: r1(neck - lean), headAhead: r1((k.head[0] - k.shoulder[0]) * dir / L * 100),
    shin: r1(tiltF(k.ankle, k.knee)), thigh: r1(Math.atan2(k.knee[1] - k.hip[1], Math.abs(k.knee[0] - k.hip[0])) * D), ankle: r1(angle(k.knee, k.ankle, k.toe)), heelUp: r1((k.toe[1] - k.heel[1]) / L * 100),
    com: r1((WEIGHT.reduce((s, [a, b, w]) => s + mid(k[a], k[b])[0] * w, 0) - mid(k.heel, k.toe)[0]) * dir / L * 100), arm: r1(Math.atan2(Math.abs(k.wrist[0] - k.shoulder[0]), k.wrist[1] - k.shoulder[1]) * D), curve: k.backOk && k.backM ? r1(curveOf(k, dir)) : null };
}
/** 앞모습에서는 엉덩이가 내려간 만큼을 무릎 각도처럼 쓴다: 서 있으면 0, 다리 길이의 절반 내려가면 100 */
const drops = (ps) => { const y = ps.map((p) => mid(p[27], p[28])[1] - mid(p[23], p[24])[1]), top = [...y].sort((a, b) => b - a)[Math.floor(y.length * 0.05)]; return y.map((v) => Math.max(0, 1 - v / top) * 200); };
/** 자동으로 찾은 스쿼트들. top·mid·bottom·end는 frames 번호 */
export function squatReps(frames, s) {
  const ix = frames.flatMap((f, i) => (f.p ? [i] : [])); if (!ix.length) return [];
  const k = smooth(s === 'F' ? drops(ix.map((i) => frames[i].p)) : ix.map((i) => 180 - angle(...['hip', 'knee', 'ankle'].map((j) => frames[i].p[J[j][s]])))), reps = []; let best = null, from = 0;
  const add = (b, stop) => {
    let lo = from; for (let i = from; i <= b; i++) if (k[i] <= k[lo]) lo = i; let top = lo; for (let i = lo; i <= b && k[i] <= k[lo] + 5; i++) top = i; // 내려가기 바로 전
    const half = (k[top] + k[b]) / 2; let mid = top; for (let i = top; i <= b; i++) if (Math.abs(k[i] - half) < Math.abs(k[mid] - half)) mid = i;
    let end = stop; for (let i = b; i <= stop; i++) if (k[i] <= k[top] + 5) { end = i; break; }
    if (k[top] > 50 || k[b] - k[top] < 40 || mid <= top || mid >= b) return; // 서 있다가 앉은 것이 아니면 세지 않는다
    reps.push({ top: ix[top], mid: ix[mid], bottom: ix[b], end: ix[end] }); from = b;
  };
  for (let i = 0; i < k.length; i++) { if (k[i] >= 40) { if (best == null || k[i] > k[best]) best = i; } else if (best != null) { if (k[best] >= 60) { let stop = i; while (stop + 1 < k.length && k[stop + 1] < k[stop]) stop++; add(best, stop); } best = null; } }
  if (best != null && k[best] >= 60 && best < k.length - 3) add(best, k.length - 1);
  return reps;
}
/** edits: { [몇 번째]: { top|mid|bottom: { i, pts?, moved? } } } */
export function squat(frames, edits = {}, width = 1, side = null, tilt = 0) {
  const F = side === 'F', q = quality(frames, F), ok = frames.filter((f) => f.p), s = side ?? q.near ?? 0, dir = ok.length && !F ? facing(ok) : 1; let reps = squatReps(frames, s); const auto = reps.length > 0;
  if (!auto && frames.length) { // 못 찾았으면 사용자가 직접 잡을 수 있게 시작점을 준다
    const low = (f) => (F ? -mid(f.p[27], f.p[28])[1] + mid(f.p[23], f.p[24])[1] : bendOf(near6(f.p, s))), b = frames.reduce((m, f, i) => (f.p && (m < 0 || low(f) > low(frames[m])) ? i : m), -1), bottom = Math.max(2, b < 0 ? frames.length - 1 : b); reps = [{ top: 0, mid: Math.floor(bottom / 2), bottom: Math.min(bottom, frames.length - 1), end: null }];
  }
  const list = reps.map((r, n) => {
    const keys = Object.fromEntries(KEYS.map(([k]) => { const e = edits[n]?.[k], i = e?.i ?? r[k], pts = e?.pts ?? pointsAt(frames, i, s, width); if (!F && !pts.backM) { const auto = frames[i]?.back; Object.assign(pts, auto ?? backPoints(pts, dir)); pts.backOk = !!auto; } return [k, { i, t: frames[i].t, pts, n: keyNumbers(pts, dir, tilt), moved: e?.moved ?? [], shifted: e?.i != null && e.i !== r[k] }]; }));
    const done = KEYS.every(([k]) => keys[k].moved.length), down = keys.bottom.t - keys.top.t, end = r.end != null && frames[r.end].t > keys.bottom.t ? frames[r.end].t : null;
    const a = keys.top.i, z = r.end != null && r.end > keys.bottom.i ? r.end : keys.bottom.i, flow = Array.from({ length: 21 }, (_, j) => Math.round(a + (z - a) * j / 20)).filter((i, j, l) => frames[i]?.p && l.indexOf(i) === j).map((i) => ({ t: r1(frames[i].t - frames[a].t), v: Object.values(keyNumbers(near6(frames[i].p, s), dir, tilt)).slice(0, F ? undefined : -1).map((v) => (v == null ? '-' : Math.round(v))) }));
    // 바닥에서 머문 시간: 가장 앉은 장면 앞뒤로 굽힘(앞모습은 엉덩이 높이)이 거의 그대로인 장면
    const deep = (i) => { const p = frames[i]?.p; if (!p) return false; const q = keyNumbers(near6(p, s), dir, tilt), b = keyNumbers(near6(frames[keys.bottom.i].p ?? p, s), dir, tilt); return F ? Math.abs(q.depth - b.depth) <= 5 : Math.abs(q.knee - b.knee) <= 5; };
    let lo = keys.bottom.i, hi = lo; while (lo > keys.top.i && deep(lo - 1)) lo--; while (hi < z && deep(hi + 1)) hi++;
    return { keys, flow, hold: r1(frames[hi].t - frames[lo].t), down: r1(down), up: end == null ? null : r1(end - keys.bottom.t), trust: q.ok || done, touched: KEYS.some(([k]) => keys[k].moved.length || keys[k].shifted) };
  });
  return { kind: 'squat', view: F ? 'front' : 'side', q, dir, tilt, side: s, auto, count: auto ? reps.length : 0, list };
}
/** 장면 순서가 맞나: 최소 → 중간 → 최대 */
export const inOrder = (keys, key, i) => { const x = { top: keys.top.i, mid: keys.mid.i, bottom: keys.bottom.i, [key]: i }; return x.top < x.mid && x.mid < x.bottom; };
const PT = [['shoulder', 0], ['elbow', 0], ['wrist', 0], ['knee', 0], ['ankle', 0], ['toe', 0], ['knee', 1], ['ankle', 1]];
/** 엉덩이를 0, 다리 길이를 100으로 맞춘 관절 위치. 앞이 +, 아래가 + */
const pose = (f, s, dir, L) => { const o = mid(f.p[23], f.p[24]); return PT.map(([j, far]) => { const p = f.p[J[j][far ? 1 - s : s]]; return [Math.round((p[0] - o[0]) * dir / L * 100), Math.round((p[1] - o[1]) / L * 100)]; }); };
const cycle = (ok, t, c, stride, s, dir, L) => Array.from({ length: 8 }, (_, i) => { const want = t[c] + stride * i / 8, k = t.reduce((b, x, j) => (Math.abs(x - want) < Math.abs(t[b] - want) ? j : b), 0); return pose(ok[k], s, dir, L); });

export const LABEL = {
  run: [['cadence', '1분 발걸음', '걸음'], ['lean', '몸통 기울기', '도', '앞으로 숙이면 +'], ['footAhead', '닿을 때 발이 엉덩이보다 앞', '%', '다리 길이에 견준 값'], ['kneeAtContact', '닿을 때 무릎 굽힘', '도'], ['kneeMax', '디딜 때 가장 굽힌 무릎', '도'], ['bounce', '위아래 흔들림', '%', '다리 길이에 견준 값']],
  squat: [['knee', '무릎 굽힘', '도'], ['hip', '엉덩이 굽힘', '도'], ['lean', '몸통 기울기', '도', '앞으로 숙이면 +'], ['kneeToe', '무릎이 발끝보다 앞', '%', '다리 길이에 견준 값'], ['neck', '목 기울기', '도', '어깨에서 귀로 그은 선, 앞으로 기울면 +'], ['neckTorso', '몸통에 견준 목', '도', '+면 고개를 숙임, -면 고개를 듦. 서 있을 때와 견줌'], ['headAhead', '머리가 어깨보다 앞', '%', '다리 길이에 견준 값'], ['shin', '정강이 기울기', '도', '앞으로 기울면 +'], ['thigh', '허벅지 각도', '도', '수평이 0, 엉덩이가 무릎보다 높으면 +'], ['ankle', '발목 각도', '도', '정강이와 발 사이, 작을수록 많이 접힘'], ['heelUp', '뒤꿈치 높이', '%', '발끝 기준, 서 있을 때보다 커지면 들린 것'], ['com', '무게 중심', '%', '발 가운데 기준 어림, 발끝 쪽이 +'], ['arm', '팔 올림', '도', '아래로 늘어뜨리면 0, 앞으로 뻗으면 90'], ['curve', '허리 굽음', '도', '등 바깥선 어림(옷 영향), +는 오목, -는 둥글게 말림. 서 있을 때와 견줌']],
  front: [['shoulders', '어깨 기울기', '도', '왼쪽이 낮으면 +'], ['hips', '골반 기울기', '도', '왼쪽이 낮으면 +'], ['shift', '엉덩이 쏠림', '%', '왼쪽으로 가면 +, 두 발 사이가 100'], ['knees', '무릎 사이', '%', '두 발 사이가 100'], ['kneeL', '왼쪽 무릎이 발보다 바깥', '%', '안으로 모이면 -'], ['kneeR', '오른쪽 무릎이 발보다 바깥', '%', '안으로 모이면 -'], ['trunk', '몸통 옆 기울기', '도', '왼쪽으로 기울면 +'], ['depth', '엉덩이가 무릎보다 높은 정도', '%', '두 발 사이가 100, 작을수록 깊음'], ['stance', '발 너비', '%', '어깨 너비가 100']],
};
/** 코치(Claude)에게 줄 글. 영상·얼굴·장소는 들어가지 않는다 */
/** 가이드가 나오는 때. 이 이름으로 답을 받아 영상의 그 순간에 보여 준다 */
export const CUES = [['전체', 'intro'], ['최소', 'top'], ['중간', 'mid'], ['최대', 'bottom'], ['올라오기', 'rise'], ['연습', 'end'], ['다시찍기', 'end']];
const ask = (front) => `부탁: 스포츠의학을 전공한 의사의 눈으로 분석하고, 스타 트레이너가 회원에게 말하듯 힘 있고 쉽고 다정하게 설명해 줘. 위 자료로 전신 자세를 처음부터 끝까지 보고 교정해 줘.
어느 관절과 근육에 일이 몰리는지, 왜 그렇게 움직이는지(가동성·근력·습관 가운데 무엇이 의심되는지)와 확인하는 간단한 시험도 알려 줘.
장면 사진을 함께 붙였으면 등과 허리의 모양, 머리, 발을 사진으로도 보고, 숫자와 다르면 말해 줘.
볼 것: 발과 발목 → 무릎 → 엉덩이와 골반 → 허리와 몸통 → 어깨와 팔 → 목과 머리, 시선 순서로 이어지는 원인, ${front ? '좌우 균형과 쏠림, 무릎과 발의 방향' : '깊이, 앞뒤 무게 중심, 몸통과 정강이의 기울기, 머리 위치와 목 각도'}, 내려가고 올라오는 속도와 리듬, 횟수마다 달라지는 점.
가장 중요한 것 하나를 먼저, 그다음 것은 순서를 매겨서. 몸의 비율(허벅지가 길면 몸통이 더 숙는 것 등)도 감안해 줘. 이 자료로 알 수 없는 것은 모른다고 해 줘. 병이나 부상은 판단하지 마.
앱이 답을 받아 가이드 영상을 만드니 먼저 아래 형식의 줄을 쓰고, 그 밑에 [ ] 없이 자세한 해설을 이어 써 줘. 형식의 줄은 영상에서 읽어 주니 말하듯 한 줄에 70자 안쪽, 같은 이름의 줄을 세 개까지 써도 되고 모두 14줄까지. 관절은 ${(front ? FRONT : POINTS).map((x) => x[1]).join('·')} 가운데 그 말에서 강조할 것.
[전체] 잘하는 점과 가장 먼저 바꿀 것
[최소|관절] 준비 자세와 내려가기 시작하는 법
[중간|관절] 내려가는 중의 자세
[최대|관절,관절] 가장 앉았을 때의 자세
[올라오기|관절] 올라오는 법과 속도
[연습] 연습 이름, 횟수, 무엇을 느껴야 하는지
[다시찍기] 값이 믿기 어려울 때만, 다시 찍는 법`;
/** Claude의 답을 읽는다. 모르는 줄은 버리고, 글자만 쓴다 */
export function readGuide(text, side = 0) {
  const P = pointsOf(side), out = [];
  for (const line of String(text ?? '').slice(0, 6000).split('\n')) {
    const m = /^[\s>*•\-\d.)]*[*_`]*[\[［【]\s*([^\]］】|｜]+?)\s*(?:[|｜]\s*([^\]］】]*))?[\]］】][*_`]*\s*[:：]?\s*(.+?)\s*$/.exec(line); if (!m) continue;
    const cue = CUES.find(([n]) => n === m[1].replace(/\s/g, '')), say = m[3].replace(/[*_`]+/g, '').trim(); if (!cue || !say || out.length >= 14 || out.filter((x) => x.name === cue[0]).length >= 3) continue;
    out.push({ at: cue[1], name: cue[0], say: say.slice(0, 160), joints: (m[2] ?? '').split(/[,，·/]/).map((n) => n.trim()).flatMap((n) => P.filter((p) => n && (p[1] === n || p[1].replace(/\(.*/, '') === n || (side === 'F' && p[1].endsWith(n)))).map((p) => p[0])) });
  }
  return out.sort((a, b) => CUES.findIndex((c) => c[0] === a.name) - CUES.findIndex((c) => c[0] === b.name));
}
/** 가이드가 없을 때 숫자만 보여 주는 줄 */
export function numberGuide(r, rep) {
  const x = r.list[rep], say = (k) => (r.view === 'front' ? [['shoulders', '어깨 기울기'], ['shift', '엉덩이 쏠림'], ['knees', '무릎 사이']] : [['knee', '무릎'], ['hip', '엉덩이'], ['lean', '몸통'], ['neckTorso', '몸통에 견준 목']]).map(([m, n]) => `${n} ${Math.round(x.keys[k].n[m])}${LABEL[r.view === 'front' ? 'front' : 'squat'].find((l) => l[0] === m)[2]}`).join(', ');
  return [...KEYS.map(([k, n, sub]) => ({ at: k, name: n, say: k === 'bottom' ? `${sub}: ${say(k)}. 내려가는 데 ${x.down}초` : `${sub}: ${say(k)}`, joints: [] })), ...(x.up == null ? [] : [{ at: 'rise', name: '올라오기', say: `올라오는 데 ${x.up}초`, joints: [] }])];
}
/** 재생 순서: 언제(t) 무엇을 보일지 */
export function schedule(guide, x) { const k = x.keys, rise = x.up == null ? k.bottom.t + 0.3 : k.bottom.t + x.up / 2, T = { intro: k.top.t - 0.4, top: k.top.t, mid: k.mid.t, bottom: k.bottom.t, rise, end: x.up == null ? rise + 0.3 : k.bottom.t + x.up }; return guide.map((g) => ({ ...g, t: Math.max(0, T[g.at]) })).sort((a, b) => a.t - b.t); }
/** 그 시각의 뼈대. 고친 지점이면 고친 점을 얹는다 */
export function poseAt(frames, t, x, s) {
  let f = null; for (const y of frames) if (Math.abs(y.t - t) < 0.05 && (!f || Math.abs(y.t - t) < Math.abs(f.t - t))) f = y; if (!f) return null;
  const k = x && KEYS.map(([n]) => x.keys[n]).find((y) => y.moved.length && Math.abs(y.t - f.t) < 1e-6); if (!k) return f.p;
  const p = f.p ? [...f.p] : Array.from({ length: 33 }, () => [0, 0, 0]); for (const [j, , i] of pointsOf(s)) p[i ?? J[j][s]] = [k.pts[j][0], k.pts[j][1], 1]; return p;
}
/** 사용자가 적은 몸 정보. 저장하지 않고 이 글에만 담는다 */
export const ABOUT = [['age', '나이'], ['sex', '성별'], ['height', '키'], ['weight', '몸무게'], ['career', '운동 경력'], ['goal', '목표'], ['load', '든 무게·신발'], ['pain', '불편하거나 신경 쓰이는 곳']];
export function coachForm(r, rep = 0, ready = null, about = {}) {
  const L = [`[J-Fitness 자세] ${r.kind === 'run' ? '달리기' : '맨몸 스쿼트'}, 옆모습 한 대로 어림한 값`, `사람을 찾은 장면 ${r.q.found}/${r.q.total}${r.q.vis != null ? `, 다리 보임 ${r.q.vis}%` : ''}`];
  const told = ABOUT.flatMap(([k, n]) => (String(about?.[k] ?? '').trim() ? [`${n}: ${String(about[k]).replace(/\s+/g, ' ').trim().slice(0, 80)}`] : [])); if (told.length) L.push(`본인이 적은 것: ${told.join(', ')}`);
  if (r.kind === 'run') {
    for (const [k, n, u, note] of LABEL.run) if (r[k] != null) L.push(`${n}: ${r[k]}${u}${note ? ` (${note})` : ''}`);
    if (r.poses.length) { L.push('관절 위치 (엉덩이 0,0 / 다리 길이 100 / 앞 + 아래 +): 어깨 팔꿈치 손목 무릎 발목 발끝, 반대쪽 무릎 발목. 땅에 닿은 때부터 두 걸음을 8로 나눔'); r.poses.forEach((p, i) => L.push(`${i + 1}) ${p.map((x) => x.join(',')).join(' ')}`)); }
  } else {
    const x = r.list[rep], fixed = [], P = pointsOf(r.side), lab = LABEL[r.view === 'front' ? 'front' : 'squat'];
    L[0] = `[J-Fitness 자세] 맨몸 스쿼트, ${r.view === 'front' ? '앞모습(좌우 균형)' : '옆모습(앞뒤 자세)'} 한 대로 어림한 값`;
    L.push(r.auto ? `모두 ${r.count}번 가운데 ${rep + 1}번째` : '지점은 사용자가 직접 잡음', `속도: ${r.list.map((y, i) => `${r.list.length > 1 ? `${i + 1}번째 ` : ''}내려가기 ${y.down}초${y.up == null ? '' : `, 올라오기 ${y.up}초`}`).join(' / ')}`);
    const notes = lab.filter((y) => y[3]).map(([, n, , t]) => `${n}: ${t}`); L.push(`보는 법: ${notes.join('. ')}`);
    for (const [k, name, sub] of KEYS) { const y = x.keys[k]; L.push(`${name}(${sub}): ${lab.map(([m, n, u]) => (y.n[m] == null ? `${n} 못 구함` : `${n} ${y.n[m]}${u}`)).join(', ')}`); if (y.moved.length || y.shifted) fixed.push(`${name}(${[y.shifted && '장면', ...[...P, ...BACK].filter(([j]) => y.moved.includes(j)).map(([, n]) => n)].filter(Boolean).join('·')})`); }
    r.list.forEach((y, i) => { if (i !== rep) for (const [k, name] of KEYS) L.push(`${i + 1}번째 ${name}: ${lab.map(([m]) => y.keys[k].n[m] ?? '-').join(', ')}`); }); // 항목 순서는 위와 같다
    L.push(`바닥에서 머문 시간: ${r.list.map((y, i) => `${i + 1}번째 ${y.hold}초`).join(', ')}`);
    r.list.forEach((y, i) => { if (y.flow?.length) L.push(`${i + 1}번째 시간에 따른 변화 (초: ${lab.filter(([m]) => m !== 'curve').map(([, n]) => n).join(', ')}): ${y.flow.map((f) => `${f.t}: ${f.v.join(', ')}`).join(' | ')}`); });
    if (r.view !== 'front') {
      if (ready) L.push(`준비 자세에서 맞춘 뼈 길이 (다리 100): ${ratios(ready.pts).map(([n, v]) => `${n} ${v}`).join(', ')}. 모든 장면을 이 비율로 맞춤`);
      L.push(`관절 위치 (엉덩이 0,0 / 다리 길이 100 / 앞 + 아래 +): ${POINTS.filter(([j]) => j !== 'hip').map(([, n]) => n).join(' ')}`);
      for (const [k, name] of KEYS) { const p = x.keys[k].pts, len = dist(p.hip, p.knee) + dist(p.knee, p.ankle); L.push(`${name}) ${POINTS.filter(([j]) => j !== 'hip').map(([j]) => `${Math.round((p[j][0] - p.hip[0]) * r.dir / len * 100)},${Math.round((p[j][1] - p.hip[1]) / len * 100)}`).join(' ')}`); }
    }
    if (r.tilt) L.push(`카메라 기울기 ${r.tilt}도를 바로잡고 계산함`);
    if (fixed.length) L.push(`사용자가 고친 곳: ${fixed.join(', ')}`);
    if (r.q.ok && r.q.warn.length) L.push(`주의: ${r.q.warn.join(' ')}`);
    L.push(ask(r.view === 'front')); return L.join('\n');
  }
  if (r.q.ok && r.q.warn.length) L.push(`주의: ${r.q.warn.join(' ')}`);
  L.push('부탁: 잘하는 점 하나, 바꿔 볼 것 하나와 그 연습법을 알려 줘. 값이 믿기 어려우면 다시 찍는 법을 알려 줘. 병이나 부상은 판단하지 마.');
  return L.join('\n');
}

// ── 준비 자세로 맞추기: 사용자가 서 있는 장면에서 잡은 관절로 뼈 길이를 정하고, 모든 장면을 그 비율에 맞춘다
const PARENT = [['shoulder', 'hip'], ['head', 'shoulder'], ['elbow', 'shoulder'], ['wrist', 'elbow'], ['hip', 'shoulder'], ['knee', 'hip'], ['ankle', 'knee'], ['heel', 'ankle'], ['toe', 'ankle']];
const axis = (o, p) => { const d = dist(o, p) || 1; return [(p[0] - o[0]) / d, (p[1] - o[1]) / d]; };
/** ready: { side, auto: 자동으로 잡힌 관절, pts: 사용자가 맞춘 관절 } */
export function fitFrame(k, ready) {
  if (ready.side === 'F') { // 앞모습에서는 허벅지가 카메라 쪽으로 접혀 길이가 줄어 보인다. 길이는 맞추지 않고 늘 틀리던 만큼과 발 자리만 고친다
    const o = structuredClone(k), W = Math.max(0.05, dist(ready.pts.hipL, ready.pts.ankleL)); for (const [j] of FRONT) { o[j][0] += ready.pts[j][0] - ready.auto[j][0]; o[j][1] += ready.pts[j][1] - ready.auto[j][1]; if (j.startsWith('ankle') && (k[j][2] < 0.5 || dist(o[j], ready.pts[j]) > W * 0.12)) o[j] = [ready.pts[j][0], ready.pts[j][1], 0.95]; } return o;
  }
  const L = Object.fromEntries(RIGID.map(([, a, b]) => [a + b, dist(ready.pts[a], ready.pts[b])])), leg = L.hipknee + L.kneeankle, o = structuredClone(k);
  // 1) 준비 자세에서 자동이 늘 틀리던 만큼(뼈 방향 기준)을 모든 장면에서 고친다
  for (const [j, from] of PARENT) { const e = [ready.pts[j][0] - ready.auto[j][0], ready.pts[j][1] - ready.auto[j][1]]; if (Math.hypot(...e) < 1e-6) continue; const u = axis(ready.auto[from], ready.auto[j]), v = axis(k[from], k[j]), al = e[0] * u[0] + e[1] * u[1], pe = -e[0] * u[1] + e[1] * u[0]; o[j][0] += al * v[0] - pe * v[1]; o[j][1] += al * v[1] + pe * v[0]; }
  // 2) 스쿼트는 발을 떼지 않는다: 발이 안 보이거나 다리 길이의 12%보다 멀리 튀면 준비 자세의 발로
  for (const j of ['ankle', 'heel', 'toe']) if (k[j][2] < 0.5 || dist(o[j], ready.pts[j]) > leg * 0.12) o[j] = [ready.pts[j][0], ready.pts[j][1], 0.95];
  // 3) 뼈 길이를 비율에 맞춘다. 자신 없는 점일수록 더 움직인다. 비스듬히 보이면 짧아질 수는 있어 조금은 봐준다. 머리와 팔은 몸통을 끌고 가지 않는다
  const w = Object.fromEntries(POINTS.map(([j]) => [j, 1.05 - Math.min(1, o[j][2])]));
  for (let n = 0; n < 40; n++) for (const [, a, b] of RIGID) { const arm = b === 'head' || b === 'elbow' || b === 'wrist', wa = arm ? 0 : w[a], d = dist(o[a], o[b]) || 1e-6, t = Math.min(L[a + b] * 1.02, Math.max(L[a + b] * (arm ? 0.6 : 0.9), d)), x = (d - t) / d / (wa + w[b]), dx = o[b][0] - o[a][0], dy = o[b][1] - o[a][1]; o[a][0] += dx * x * wa; o[a][1] += dy * x * wa; o[b][0] -= dx * x * w[b]; o[b][1] -= dy * x * w[b]; }
  return o;
}
/** 모든 장면에 적용. fixed = 다리 길이의 5%보다 크게 바로잡은 장면 수 */
export function fitAll(frames, ready) {
  const front = ready.side === 'F', leg = front ? dist(ready.pts.hipL, ready.pts.ankleL) : dist(ready.pts.hip, ready.pts.knee) + dist(ready.pts.knee, ready.pts.ankle); let fixed = 0;
  const out = frames.map((f) => { if (!f.p) return f; const k = near6(f.p, ready.side), o = fitFrame(k, ready), p = [...f.p]; if ((front ? FRONT.map((x) => x[0]) : ['hip', 'knee', 'ankle', 'shoulder']).some((j) => dist(k[j], o[j]) > leg * 0.05)) fixed++; for (const [j, , i] of pointsOf(ready.side)) p[i ?? J[j][ready.side]] = o[j]; return { t: f.t, p }; });
  return { frames: out, fixed };
}
/** 장면 하나에서 준비 자세의 시작값 */
export function readyFrom(frame, width = 1, side = null) { const p = frame.p, s = side ?? (p && mean([23, 25, 27].map((i) => p[i + 1][2])) > mean([23, 25, 27].map((i) => p[i][2])) ? 1 : 0), auto = pointsAt([frame], 0, s, width); return { t: frame.t, side: s, auto, pts: structuredClone(auto), moved: [], raw: frame }; }
/** 준비 자세가 이상한가: 무릎이 굽었거나 허벅지·종아리 길이가 사람 비율과 많이 다르면 까닭을 돌려준다 (0.75~1.35는 설계값) */
export function readyProblem(k) {
  if (k.hipL) return mid(k.ankleL, k.ankleR)[1] - mid(k.hipL, k.hipR)[1] < (mid(k.hipL, k.hipR)[1] - mid(k.shoulderL, k.shoulderR)[1]) * 0.95 ? '앉아 있는 장면 같아요. 똑바로 선 장면을 골라 주세요.' : null;
  const l = lengths(k), r = l.허벅지 / (l.종아리 || 1e-6);
  if (keyNumbers(k, 1).knee > 40) return '무릎이 굽어 보여요. 똑바로 선 장면을 골라 주세요.';
  if (r < 0.75 || r > 1.35) return `${r < 1 ? '허벅지' : '종아리'}가 너무 짧게 잡혔어요. 엉덩이, 무릎, 발목 점을 다시 봐 주세요.`;
  return null;
}
