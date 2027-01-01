// 1인칭 조종석 (옆으로 날아가 약점을 부수는 장면, bosses.js의 swing): 1945 FF의 조종석을 빌려 아래에 낮게 깔고, 가운데에는 조준기만 둔다
import { offBy } from './navel.js?v=9b343815';
import { Cockpit, Pix } from '../../skies/js/cockpit.js?v=9b343815';
const GREEN = '#3df0a4'; const HOT = '#ffd21f';
class Panel extends Cockpit { glass() {} }
export class Cabin {
  constructor() { this.panel = new Panel(); }
  /** k = 1인칭 0~1: 조종석이 아래에서 올라온다 */
  draw(pen, st, scene, w, h, k) {
    const { p } = st; const cam = scene.r.camera; const low = Cockpit.size(w, h).deck * (w < 560 ? 0.34 : 0.42); const quiet = { foes: [], items: [], missiles: [], lock: 0, p: { x: 0, z: 0, y: 40, speed: 150, bank: p.bank * 0.6, pitch: 0, yaw: p.yaw ?? 0, hp: 100, tank: 0.8, dry: false, missiles: 0, rollRest: p.cd, boosting: false, shooting: true } };
    /* 틀은 화면에 붙어 있고 바깥 풍경이 돈다. 흔들릴 때도 모서리가 드러나지 않게 사방으로 넉넉히 더 그린다 (사용자 의견 "좀만 흔들려도 배경이 보이더라고") */ const { u: cell } = Cockpit.size(w, h); const pad = [Math.ceil((w * 0.16) / cell), Math.ceil((h * 0.16 + low) / cell)]; const shake = Math.min(1, cam.shake) ** 2 * 5;
    pen.save(); pen.translate(-p.bank * 9 + Math.sin(st.t * 61) * shake, low + (1 - k) * h * 0.6 + Math.sin(st.t * 21) * 0.8 + Math.sin(st.t * 47) * shake); this.panel.draw(pen, quiet, cam, st.land, w, h, st.t, pad); pen.restore(); if (k < 0.7 || p.down || st.over || !st.round || scene.eye < 0.5) return;
    // 조준기: 살아 있는 약점에 맞으면 노랗게 조여든다
    const q = cam.project(...scene.out(scene.sightAt(p))); const x = (q.x * 0.5 + 0.5) * w; const y = (0.5 - q.y * 0.5) * h; const ports = st.round.how === 'crack' ? st.ports() : []; const belly = st.round.how === 'belly'; const lock = st.round.how === 'crack' ? st.lockOn(p) : belly && offBy(p.x, p.y, st.round.face).on ? {} : null; const on = !!lock; const c = on ? HOT : GREEN; const u = 2; const r = lock?.missile ? 7 : on ? 9 : 12; const g = new Pix(pen);
    const box = (a, b, m, n, color) => g.box(x + a * u, y + b * u, m * u, n * u, color); for (const [d, color] of [[1, '#10201c'], [0, c]]) { for (const s of [-1, 1]) { box((s < 0 ? -r : r - 4) - d / 2, -0.5 - d / 2, 4 + d, 1 + d, color); box(-0.5 - d / 2, (s < 0 ? -r : r - 4) - d / 2, 1 + d, 4 + d, color); for (const t of [-1, 1]) { box((s < 0 ? -r : r - 3) - d / 2, (t < 0 ? -r : r - 1) - d / 2, 3 + d, 1 + d, color); box((s < 0 ? -r : r - 1) - d / 2, (t < 0 ? -r : r - 3) - d / 2, 1 + d, 3 + d, color); } } box(-0.5 - d / 2, -0.5 - d / 2, 1 + d, 1 + d, color); }
    // 옆을 보는 동안 미사일이 오면 그쪽 가장자리가 붉어진다
    if (Math.abs(p.yaw) > 0.5 && st.threats.some((m) => m.all - m.t < 1.1)) { const s = p.yaw > 0 ? 0 : 1; const e = pen.createLinearGradient(s ? w : 0, 0, s ? w - 90 : 90, 0); e.addColorStop(0, `rgba(255,60,40,${0.45 + 0.2 * Math.sin(st.t * 16)})`); e.addColorStop(1, 'rgba(255,60,40,0)'); pen.fillStyle = e; pen.fillRect(s ? w - 90 : 0, 0, 90, h); }
    // 남은 발사구
    const left = ports.filter((o) => !o.p.dead).length; pen.textAlign = 'center'; pen.font = '800 15px system-ui, sans-serif'; pen.lineJoin = 'round'; pen.lineWidth = 4; pen.strokeStyle = '#1c1430'; const text = belly ? `배꼽 ${'■'.repeat(Math.ceil((st.round.left / st.round.need) * 10))}${'□'.repeat(10 - Math.ceil((st.round.left / st.round.need) * 10))}` : `발사구 ${'●'.repeat(left)}${'○'.repeat(ports.length - left)}`; const top = h - Cockpit.size(w, h).deck + low - 16; pen.strokeText(text, w / 2, top); pen.fillStyle = '#ffe07a'; pen.fillText(text, w / 2, top);
  }
}
