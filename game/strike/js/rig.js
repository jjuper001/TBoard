// 게임용 모형(.mdl, docs/design/strike/pack.mjs가 만든다)을 읽고 뼈대와 동작을 돌린다. DOM 없음
// 자리는 모형의 숫자 그대로(위 +y, 앞 +z). 게임 쪽으로 돌리는 것은 scene.js가 한다
const mul = (o, k, a, i, b) => { for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[k + c * 4 + r] = a[i + r] * b[c * 4] + a[i + 4 + r] * b[c * 4 + 1] + a[i + 8 + r] * b[c * 4 + 2] + a[i + 12 + r] * b[c * 4 + 3]; };
const ONE = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); const local = new Float32Array(16);
const compose = (t, q, s) => { const [x, y, z, w] = q; local[0] = (1 - 2 * (y * y + z * z)) * s[0]; local[1] = 2 * (x * y + z * w) * s[0]; local[2] = 2 * (x * z - y * w) * s[0]; local[4] = 2 * (x * y - z * w) * s[1]; local[5] = (1 - 2 * (x * x + z * z)) * s[1]; local[6] = 2 * (y * z + x * w) * s[1]; local[8] = 2 * (x * z + y * w) * s[2]; local[9] = 2 * (y * z - x * w) * s[2]; local[10] = (1 - 2 * (x * x + y * y)) * s[2]; local[12] = t[0]; local[13] = t[1]; local[14] = t[2]; local[15] = 1; return local; };
const SLOT = { t: 0, r: 3, s: 7 };
export class Rig {
  constructor(buffer) {
    const v = new DataView(buffer); if (v.getUint32(0) !== 0x4d444c31) throw new Error('모형 파일이 아닙니다'); const n = v.getUint32(4, true); const { pic, nodes, anims } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n))); const base = 8 + n; Object.assign(this, { buffer, base, nodes, anims, pic: pic && new Uint8Array(buffer, base + pic[0], pic[1]) });
    this.index = new Map(nodes.map((o, i) => [o.n, i])); this.gone = nodes.map((o) => !!o.h); for (let i = 0; i < nodes.length; i++) if (nodes[i].p >= 0 && this.gone[nodes[i].p]) this.gone[i] = true; // gone = 처음에는 안 보이는 것(부서진 짝)
    this.world = new Float32Array(nodes.length * 16); this.rest = new Float32Array(nodes.length * 10); nodes.forEach((o, i) => this.rest.set([...(o.t ?? [0, 0, 0]), ...(o.r ?? [0, 0, 0, 1]), ...(o.s ?? [1, 1, 1])], i * 10)); this.now = new Float32Array(this.rest);
    for (const a of Object.values(anims)) for (const c of a.c) { c.t = new Float32Array(buffer, base + c[2], c[3]); c.v = new Float32Array(buffer, base + c[4], c[3] * (c[1] === 'r' ? 4 : 3)); c.at = 0; }
  }
  /** 노드 하나의 점들 [자리 3, 면의 방향 3, 색 3(그림이면 -1과 그림 자리)] */
  mesh(i) {
    const list = this.nodes[i].g; const out = new Float32Array(list.reduce((s, g) => s + g.i[1], 0) * 9); let o = 0;
    for (const g of list) { const P = new Uint16Array(this.buffer, this.base + g.v[0], g.v[1] * 3); const I = new (g.b ? Uint32Array : Uint16Array)(this.buffer, this.base + g.i[0], g.i[1]); const U = g.u === undefined ? null : new Uint16Array(this.buffer, this.base + g.u, g.v[1] * 2); const [ox, oy, oz] = g.o; const [sx, sy, sz] = g.s;
      for (let k = 0; k < I.length; k += 3) { const a = o; for (let q = 0; q < 3; q++) { const p = I[k + q]; out[o] = ox + P[p * 3] * sx; out[o + 1] = oy + P[p * 3 + 1] * sy; out[o + 2] = oz + P[p * 3 + 2] * sz; if (U) { out[o + 6] = -1; out[o + 7] = U[p * 2] / 65535; out[o + 8] = U[p * 2 + 1] / 65535; } else { out[o + 6] = g.c[0]; out[o + 7] = g.c[1]; out[o + 8] = g.c[2]; } o += 9; }
        const ax = out[a + 9] - out[a]; const ay = out[a + 10] - out[a + 1]; const az = out[a + 11] - out[a + 2]; const bx = out[a + 18] - out[a]; const by = out[a + 19] - out[a + 1]; const bz = out[a + 20] - out[a + 2]; const x = ay * bz - az * by; const y = az * bx - ax * bz; const z = ax * by - ay * bx; const l = Math.hypot(x, y, z) || 1; for (let q = 0; q < 3; q++) { out[a + q * 9 + 3] = x / l; out[a + q * 9 + 4] = y / l; out[a + q * 9 + 5] = z / l; } } }
    return out;
  }
  /** 동작 하나를 겹친다. k = 섞는 만큼 0~1 */
  mix(name, t, k = 1) {
    const a = this.anims[name]; if (!a || k <= 0) return; const { now } = this; for (const c of a.c) {
      const T = c.t; const n = T.length; const w = c[1] === 'r' ? 4 : 3; let i = c.at; if (i >= n - 1 || T[i] > t) i = 0; while (i < n - 2 && T[i + 1] <= t) i++; c.at = i; const e = n < 2 ? 0 : Math.max(0, Math.min(1, (t - T[i]) / (T[i + 1] - T[i] || 1))); const p = i * w; const q = Math.min(n - 1, i + 1) * w; const at = c[0] * 10 + SLOT[c[1]]; const V = c.v;
      if (w === 3) for (let r = 0; r < 3; r++) now[at + r] += (V[p + r] + (V[q + r] - V[p + r]) * e - now[at + r]) * k; else { const s = V[p] * V[q] + V[p + 1] * V[q + 1] + V[p + 2] * V[q + 2] + V[p + 3] * V[q + 3] < 0 ? -1 : 1; const x = [0, 1, 2, 3].map((r) => V[p + r] + (V[q + r] * s - V[p + r]) * e); const d = x[0] * now[at] + x[1] * now[at + 1] + x[2] * now[at + 2] + x[3] * now[at + 3] < 0 ? -1 : 1; let l = 0; for (let r = 0; r < 4; r++) { x[r] = now[at + r] + (x[r] * d - now[at + r]) * k; l += x[r] * x[r]; } l = Math.sqrt(l) || 1; for (let r = 0; r < 4; r++) now[at + r] = x[r] / l; } }
  }
  /** 자세를 잡는다: 늘 하는 동작(idle) 위에 지금 하는 동작(act = { name, t, k }) */
  pose(idle, time, act = null, more = []) { // more = 함께 도는 다른 동작들(떨어져 나가는 칸)
    this.now.set(this.rest); const a = this.anims[idle]; if (a) this.mix(idle, time % a.len); if (act && this.anims[act.name]) this.mix(act.name, Math.min(act.t, this.anims[act.name].len), act.k ?? 1); for (const m of more) if (this.anims[m.name]) this.mix(m.name, Math.min(m.t, this.anims[m.name].len)); const { now, world, nodes } = this; for (const [i, a] of this.aims ?? []) { const k = i * 10 + 3; now[k] = now[k + 2] = 0; now[k + 1] = Math.sin(a / 2); now[k + 3] = Math.cos(a / 2); } for (const [name, a] of this.twist ?? []) { /* 부품마다 옆 축으로 더 젖힌다 [이름, 각] */ const k = this.index.get(name) * 10 + 3; const s = Math.sin(a / 2); const c = Math.cos(a / 2); const [x, y, z, w] = now.subarray(k, k + 4); now[k] = c * x + s * w; now[k + 1] = c * y - s * z; now[k + 2] = c * z + s * y; now[k + 3] = c * w - s * x; }
    if (this.grow) { const { node, at, grow } = this.grow; const k = this.index.get(node) * 10; for (let q = 0; q < 3; q++) { now[k + q] = at[q]; now[k + 7 + q] = grow[q]; } }
    for (let i = 0; i < nodes.length; i++) { const k = i * 10; compose(now.subarray(k, k + 3), now.subarray(k + 3, k + 7), now.subarray(k + 7, k + 10)); mul(world, i * 16, nodes[i].p < 0 ? ONE : world, nodes[i].p < 0 ? 0 : nodes[i].p * 16, local); }
  }
}
