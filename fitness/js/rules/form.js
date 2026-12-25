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
export function quality(frames) {
  const ok = frames.filter((f) => f.p), warn = [];
  if (!frames.length || ok.length < Math.max(5, frames.length * 0.5)) return { ok: false, found: ok.length, total: frames.length, warn: ['사람을 찾지 못한 장면이 많아요. 온몸이 나오게, 한 사람만 찍어 주세요.'] };
  const inside = (q) => (q[1] >= -0.02 && q[1] <= 1.02 && q[0] >= -0.02 ? q[2] : 0); // 화면 밖으로 짐작한 점은 안 보인 것으로 센다
  const vis = [0, 1].map((s) => Math.min(...[J.hip, J.knee, J.ankle].map((j) => mean(ok.map((f) => inside(f.p[j[s]])))))), near = vis[0] >= vis[1] ? 0 : 1;
  const torso = median(ok.map((f) => dist(mid(f.p[11], f.p[12]), mid(f.p[23], f.p[24])))), wide = median(ok.map((f) => Math.abs(f.p[11][0] - f.p[12][0]))) / torso;
  const tall = median(ok.map((f) => Math.max(f.p[29][1], f.p[30][1], f.p[31][1], f.p[32][1]) - f.p[0][1]));
  const up = median(ok.map((f) => Math.abs(lean(f, 1)))), base = { found: ok.length, total: frames.length, near, vis: Math.round(vis[near] * 100) };
  // 믿을 수 없는 영상에는 숫자를 내지 않는다
  if (vis[near] < 0.6) return { ok: false, ...base, warn: ['다리가 잘 안 보여서 숫자를 내지 않았어요. 밝은 곳에서 발끝까지 나오게 찍어 주세요.'] };
  if (up > 60) return { ok: false, ...base, warn: ['몸이 누워 있어서 숫자를 내지 않았어요. 영상이 옆으로 돌아갔는지 봐 주세요.'] };
  if (wide > 0.55) warn.push('옆모습이 아닌 것 같아요. 숫자는 옆에서 찍어야 맞아요.');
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
const near6 = (p, s) => Object.fromEntries(POINTS.map(([j]) => [j, [...p[J[j][s]]]]));
const STAND = { head: [0.02, -0.36, 0], shoulder: [0, -0.25, 0], elbow: [0.02, -0.12, 0], wrist: [0.06, -0.01, 0], hip: [0, 0, 0], knee: [0.02, 0.18, 0], ankle: [0, 0.36, 0], heel: [-0.02, 0.38, 0], toe: [0.08, 0.38, 0] };
/** 그 장면의 관절. 못 찾은 장면이면 가장 가까운 장면, 하나도 없으면 가운데에 서 있는 모양 */
export function pointsAt(frames, i, s, width = 1) {
  for (let d = 0; d < frames.length; d++) for (const k of [i - d, i + d]) if (frames[k]?.p) return { ...near6(frames[k].p, s), guess: d > 0 };
  return { ...Object.fromEntries(Object.entries(STAND).map(([j, [x, y, v]]) => [j, [width / 2 + x, 0.5 + y, v]])), guess: true };
}
const bendOf = (k) => 180 - angle(k.hip, k.knee, k.ankle);
/** 한 지점의 숫자. dir = 바라보는 쪽(오른쪽 1, 왼쪽 -1) */
export function keyNumbers(k, dir) {
  const L = dist(k.hip, k.knee) + dist(k.knee, k.ankle);
  return { knee: r1(bendOf(k)), hip: r1(180 - angle(k.shoulder, k.hip, k.knee)), lean: r1(Math.atan2((k.shoulder[0] - k.hip[0]) * dir, k.hip[1] - k.shoulder[1]) * D), kneeToe: r1((k.knee[0] - k.toe[0]) * dir / L * 100) };
}
/** 자동으로 찾은 스쿼트들. top·mid·bottom·end는 frames 번호 */
export function squatReps(frames, s) {
  const ix = frames.flatMap((f, i) => (f.p ? [i] : [])); if (!ix.length) return [];
  const k = smooth(ix.map((i) => 180 - angle(...['hip', 'knee', 'ankle'].map((j) => frames[i].p[J[j][s]])))), reps = []; let best = null, from = 0;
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
export function squat(frames, edits = {}, width = 1, side = null) {
  const q = quality(frames), ok = frames.filter((f) => f.p), s = side ?? q.near ?? 0, dir = ok.length ? facing(ok) : 1; let reps = squatReps(frames, s); const auto = reps.length > 0;
  if (!auto && frames.length) { // 못 찾았으면 사용자가 직접 잡을 수 있게 시작점을 준다
    const b = frames.reduce((m, f, i) => (f.p && (m < 0 || bendOf(near6(f.p, s)) > bendOf(near6(frames[m].p, s))) ? i : m), -1), bottom = Math.max(2, b < 0 ? frames.length - 1 : b); reps = [{ top: 0, mid: Math.floor(bottom / 2), bottom: Math.min(bottom, frames.length - 1), end: null }];
  }
  const list = reps.map((r, n) => {
    const keys = Object.fromEntries(KEYS.map(([k]) => { const e = edits[n]?.[k], i = e?.i ?? r[k], pts = e?.pts ?? pointsAt(frames, i, s, width); return [k, { i, t: frames[i].t, pts, n: keyNumbers(pts, dir), moved: e?.moved ?? [], shifted: e?.i != null && e.i !== r[k] }]; }));
    const done = KEYS.every(([k]) => keys[k].moved.length), down = keys.bottom.t - keys.top.t, end = r.end != null && frames[r.end].t > keys.bottom.t ? frames[r.end].t : null;
    return { keys, down: r1(down), up: end == null ? null : r1(end - keys.bottom.t), trust: q.ok || done, touched: KEYS.some(([k]) => keys[k].moved.length || keys[k].shifted) };
  });
  return { kind: 'squat', q, dir, side: s, auto, count: auto ? reps.length : 0, list };
}
/** 장면 순서가 맞나: 최소 → 중간 → 최대 */
export const inOrder = (keys, key, i) => { const x = { top: keys.top.i, mid: keys.mid.i, bottom: keys.bottom.i, [key]: i }; return x.top < x.mid && x.mid < x.bottom; };
const PT = [['shoulder', 0], ['elbow', 0], ['wrist', 0], ['knee', 0], ['ankle', 0], ['toe', 0], ['knee', 1], ['ankle', 1]];
/** 엉덩이를 0, 다리 길이를 100으로 맞춘 관절 위치. 앞이 +, 아래가 + */
const pose = (f, s, dir, L) => { const o = mid(f.p[23], f.p[24]); return PT.map(([j, far]) => { const p = f.p[J[j][far ? 1 - s : s]]; return [Math.round((p[0] - o[0]) * dir / L * 100), Math.round((p[1] - o[1]) / L * 100)]; }); };
const cycle = (ok, t, c, stride, s, dir, L) => Array.from({ length: 8 }, (_, i) => { const want = t[c] + stride * i / 8, k = t.reduce((b, x, j) => (Math.abs(x - want) < Math.abs(t[b] - want) ? j : b), 0); return pose(ok[k], s, dir, L); });

export const LABEL = {
  run: [['cadence', '1분 발걸음', '걸음'], ['lean', '몸통 기울기', '도', '앞으로 숙이면 +'], ['footAhead', '닿을 때 발이 엉덩이보다 앞', '%', '다리 길이에 견준 값'], ['kneeAtContact', '닿을 때 무릎 굽힘', '도'], ['kneeMax', '디딜 때 가장 굽힌 무릎', '도'], ['bounce', '위아래 흔들림', '%', '다리 길이에 견준 값']],
  squat: [['knee', '무릎 굽힘', '도'], ['hip', '엉덩이 굽힘', '도'], ['lean', '몸통 기울기', '도', '앞으로 숙이면 +'], ['kneeToe', '무릎이 발끝보다 앞', '%', '다리 길이에 견준 값']],
};
/** 코치(Claude)에게 줄 글. 영상·얼굴·장소는 들어가지 않는다 */
export function coachForm(r, rep = 0, ready = null) {
  const L = [`[J-Fitness 자세] ${r.kind === 'run' ? '달리기' : '맨몸 스쿼트'}, 옆모습 한 대로 어림한 값`, `사람을 찾은 장면 ${r.q.found}/${r.q.total}${r.q.vis != null ? `, 다리 보임 ${r.q.vis}%` : ''}`];
  if (r.kind === 'run') {
    for (const [k, n, u, note] of LABEL.run) if (r[k] != null) L.push(`${n}: ${r[k]}${u}${note ? ` (${note})` : ''}`);
    if (r.poses.length) { L.push('관절 위치 (엉덩이 0,0 / 다리 길이 100 / 앞 + 아래 +): 어깨 팔꿈치 손목 무릎 발목 발끝, 반대쪽 무릎 발목. 땅에 닿은 때부터 두 걸음을 8로 나눔'); r.poses.forEach((p, i) => L.push(`${i + 1}) ${p.map((x) => x.join(',')).join(' ')}`)); }
  } else {
    const x = r.list[rep], fixed = [];
    L.push(r.auto ? `모두 ${r.count}번 가운데 ${rep + 1}번째` : '지점은 사용자가 직접 잡음', `내려가는 시간 ${x.down}초${x.up == null ? '' : `, 올라오는 시간 ${x.up}초`}`);
    for (const [k, name, sub] of KEYS) { const y = x.keys[k]; L.push(`${name}(${sub}): ${LABEL.squat.map(([m, n, u]) => `${n} ${y.n[m]}${u}`).join(', ')}`); if (y.moved.length || y.shifted) fixed.push(`${name}(${[y.shifted && '장면', ...POINTS.filter(([j]) => y.moved.includes(j)).map(([, n]) => n)].filter(Boolean).join('·')})`); }
    if (ready) L.push(`준비 자세에서 맞춘 뼈 길이 (다리 100): ${ratios(ready.pts).map(([n, v]) => `${n} ${v}`).join(', ')}. 모든 장면을 이 비율로 맞춤`);
    L.push(`관절 위치 (엉덩이 0,0 / 다리 길이 100 / 앞 + 아래 +): ${POINTS.filter(([j]) => j !== 'hip').map(([, n]) => n).join(' ')}`);
    for (const [k, name] of KEYS) { const p = x.keys[k].pts, len = dist(p.hip, p.knee) + dist(p.knee, p.ankle); L.push(`${name}) ${POINTS.filter(([j]) => j !== 'hip').map(([j]) => `${Math.round((p[j][0] - p.hip[0]) * r.dir / len * 100)},${Math.round((p[j][1] - p.hip[1]) / len * 100)}`).join(' ')}`); }
    if (fixed.length) L.push(`사용자가 고친 곳: ${fixed.join(', ')}`);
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
  const leg = dist(ready.pts.hip, ready.pts.knee) + dist(ready.pts.knee, ready.pts.ankle); let fixed = 0;
  const out = frames.map((f) => { if (!f.p) return f; const k = near6(f.p, ready.side), o = fitFrame(k, ready), p = [...f.p]; if (['hip', 'knee', 'ankle', 'shoulder'].some((j) => dist(k[j], o[j]) > leg * 0.05)) fixed++; for (const [j] of POINTS) p[J[j][ready.side]] = o[j]; return { t: f.t, p }; });
  return { frames: out, fixed };
}
/** 장면 하나에서 준비 자세의 시작값 */
export function readyFrom(frame, width = 1, side = null) { const p = frame.p, s = side ?? (p && mean([23, 25, 27].map((i) => p[i + 1][2])) > mean([23, 25, 27].map((i) => p[i][2])) ? 1 : 0), auto = pointsAt([frame], 0, s, width); return { t: frame.t, side: s, auto, pts: structuredClone(auto), moved: [], raw: frame }; }
/** 준비 자세가 이상한가: 무릎이 굽었거나 허벅지·종아리 길이가 사람 비율과 많이 다르면 까닭을 돌려준다 (0.75~1.35는 설계값) */
export function readyProblem(k) {
  const l = lengths(k), r = l.허벅지 / (l.종아리 || 1e-6);
  if (keyNumbers(k, 1).knee > 40) return '무릎이 굽어 보여요. 똑바로 선 장면을 골라 주세요.';
  if (r < 0.75 || r > 1.35) return `${r < 1 ? '허벅지' : '종아리'}가 너무 짧게 잡혔어요. 엉덩이, 무릎, 발목 점을 다시 봐 주세요.`;
  return null;
}
