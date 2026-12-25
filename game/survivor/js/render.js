// 밤의 생존자 그리기 (캔버스). world(혼자·판을 여는 사람은 World, 참가한 사람은 Replica)를 읽기만 하고, 생긴 일로 번쩍임·숫자를 만든다
import { grow, isMine } from './codec.js?v=35560f9';
import { ATLAS, ATLAS_VERSION } from './atlas.js?v=35560f9';
import { cloudFrom } from './pvp.js?v=35560f9';

const TAU = Math.PI * 2;
export const ATLAS_URL = `${new URL('../img/atlas.png', import.meta.url).href.split('?')[0]}?v=${ATLAS_VERSION}`;
const LEFT_ART = new Set(['s_arrow']); // 왼쪽을 보고 그려진 화살
const hash = (x, y) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.c = canvas.getContext('2d', { alpha: false });
    this.fx = []; this.nums = []; this.shake = 0; this.flash = 0;
    this.time = 0;
  }

  async load() {
    const img = new Image();
    img.src = ATLAS_URL;
    await img.decode();
    this.img = img;
    // 맞았을 때 번쩍이는 하얀 그림
    this.white = make(img.width, img.height);
    const w = this.white.getContext('2d');
    w.drawImage(img, 0, 0); w.globalCompositeOperation = 'source-in'; w.fillStyle = '#fff'; w.fillRect(0, 0, img.width, img.height);
    // 땅: 풀 타일 16×16칸을 한 장으로
    this.ground = make(512, 512);
    const g = this.ground.getContext('2d');
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const h = hash(x + 5, y + 9) % 40;
      const [sx, sy, sw, sh] = ATLAS[h < 3 ? `g${3 + h}` : `g${h % 3}`];
      g.drawImage(img, sx, sy, sw, sh, x * 32, y * 32, 32, 32);
    }
    g.fillStyle = 'rgba(120,170,90,.16)'; g.fillRect(0, 0, 512, 512);
    // 암흑의 구름 한 덩이 (겨루기, 직접 그림)
    this.puffs = ['28,12,48', '58,28,92'].map((rgb) => {
      const o = make(96, 96); const q = o.getContext('2d'); const d = q.createRadialGradient(48, 48, 4, 48, 48, 48);
      d.addColorStop(0, `rgba(${rgb},.95)`); d.addColorStop(0.55, `rgba(${rgb},.7)`); d.addColorStop(1, `rgba(${rgb},0)`);
      q.fillStyle = d; q.fillRect(0, 0, 96, 96); return o;
    });
    this.gem = ['#4aa3ff', '#46d160', '#ff4d5e'].map((color, i) => {
      const s = 10 + i * 2; const o = make(s, s + 3); const q = o.getContext('2d');
      const path = (m) => { q.beginPath(); q.moveTo(s / 2, m); q.lineTo(s - m, (s + 3) / 2); q.lineTo(s / 2, s + 3 - m); q.lineTo(m, (s + 3) / 2); q.closePath(); };
      path(0); q.fillStyle = '#0b1020'; q.fill(); path(1.6); q.fillStyle = color; q.fill();
      q.fillStyle = 'rgba(255,255,255,.75)'; q.fillRect(s / 2 - 1.5, 3.5, 2, 3);
      return o;
    });
  }

  /** 화면 크기에 맞추고, 보이는 세계 크기를 돌려준다 */
  resize(w, h) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = w; this.h = h;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.zoom = Math.max(Math.min(w, h) / 380, Math.max(w, h) / 860);
    return { w: w / this.zoom, h: h / this.zoom };
  }

  reset() { this.fx = []; this.nums = []; this.shake = 0; this.flash = 0; }

  sprite(name, x, y, { scale = 1, rot = 0, flip = false, white = false, alpha = 1, sy = 1 } = {}) {
    const a = ATLAS[name]; const c = this.c; const [ax, ay, w, h] = a;
    c.save();
    c.translate(x, y);
    if (rot) c.rotate(rot);
    c.scale(flip ? -scale : scale, scale * sy);
    if (alpha !== 1) c.globalAlpha = alpha;
    c.drawImage(white ? this.white : this.img, ax, ay, w, h, -w / 2, -h / 2, w, h);
    c.restore();
  }

  /** 이번 장면에 생긴 일 → 번쩍임·숫자 */
  /** me = 내 번호. 회복·맞음 같은 내 일은 나에게만 보인다 */
  take(events, me = 0) {
    for (const e of events) {
      if (!isMine(e, me)) continue;
      if (e.type === 'dmg') { if (this.nums.length < 70) this.nums.push({ x: e.x + (Math.random() - 0.5) * 12, y: e.y, n: e.n, age: 0, color: '#fff' }); }
      else if (e.type === 'heal') this.nums.push({ self: true, x: 0, y: -24, n: `+${e.n}`, age: 0, color: '#6dff8a' });
      else if (e.type === 'hurt') { this.shake = 0.18; }
      else if (e.type === 'bomb') this.flash = 0.35;
      else if (e.type === 'levelup') this.fx.push({ type: 'ring', self: true, age: 0, life: 0.5 });
      else if (['slash', 'boom', 'bolt', 'kill'].includes(e.type) && this.fx.length < 160) {
        this.fx.push({ ...e, age: 0, life: { slash: 0.2, boom: 0.35, bolt: 0.25, kill: 0.22 }[e.type], seed: Math.random() * 1000 });
      }
    }
  }

  draw(world, dt) {
    this.time += dt;
    const { c, dpr, zoom, w, h } = this; const p = world.me;
    this.shake = Math.max(0, this.shake - dt); this.flash = Math.max(0, this.flash - dt);
    const vw = w / zoom; const vh = h / zoom;
    c.setTransform(dpr * zoom, 0, 0, dpr * zoom, 0, 0);
    c.imageSmoothingEnabled = false;
    const left = p.x - vw / 2 + (this.shake ? Math.sin(this.time * 90) * 3 : 0); const top = p.y - vh / 2;
    c.translate(-left, -top);

    for (let gx = Math.floor(left / 512) * 512; gx < left + vw; gx += 512) for (let gy = Math.floor(top / 512) * 512; gy < top + vh; gy += 512) c.drawImage(this.ground, gx, gy, 512.5, 512.5);
    // 나무·기둥 (자리는 좌표로 정해져 늘 같다, 부딪히지 않음)
    const D = 150;
    for (let cx = Math.floor((left - 40) / D); cx <= (left + vw + 40) / D; cx++) for (let cy = Math.floor((top - 40) / D); cy <= (top + vh + 40) / D; cy++) {
      const k = hash(cx, cy); if (k % 100 > 46 || (!cx && !cy)) continue;
      const kind = [0, 0, 2, 2, 7, 7, 7, 1, 9, 3, 4, 5, 6, 8][(k >>> 8) % 14];
      this.sprite(`d${kind}`, cx * D + (k >>> 12) % 110, cy * D + (k >>> 20) % 110, { scale: kind < 3 || kind === 9 ? 1.9 : 1.25, alpha: 0.92 });
    }

    for (const z of world.zones) {
      const a = Math.min(1, z.life * 2.5) * 0.62; const s = (z.r * 2) / 30;
      this.sprite(Math.floor(this.time * 5 + z.max) % 2 ? 'c_poison' : 'c_poison2', z.x, z.y, { scale: s, alpha: a });
      c.strokeStyle = `rgba(140,255,120,${a * 0.7})`; c.lineWidth = 1.2; c.beginPath(); c.arc(z.x, z.y, z.r, 0, TAU); c.stroke();
    }
    for (const o of world.players) {
      if (!o.aura || o.down || o.gone || (world.pvp && world.hides(o))) continue;
      const r = o.aura.radius * (1 + Math.sin(this.time * 5) * 0.02);
      const g = c.createRadialGradient(o.x, o.y, r * 0.2, o.x, o.y, r);
      const col = o.aura.evolved ? '255,190,70' : '255,240,150';
      g.addColorStop(0, `rgba(${col},.08)`); g.addColorStop(0.85, `rgba(${col},.26)`); g.addColorStop(1, `rgba(${col},.05)`);
      c.fillStyle = g; c.beginPath(); c.arc(o.x, o.y, r, 0, TAU); c.fill();
      c.strokeStyle = `rgba(${col},.55)`; c.lineWidth = 1.5; c.stroke();
    }
    const seen = (o, m = 40) => o.x > left - m && o.x < left + vw + m && o.y > top - m && o.y < top + vh + m;
    for (const g of world.gems) if (seen(g, 10)) { const im = this.gem[g.v < 3 ? 0 : g.v < 12 ? 1 : 2]; c.drawImage(im, g.x - im.width / 2, g.y - im.height / 2); }
    for (const it of world.items) {
      if (!seen(it)) continue;
      const up = Math.sin(this.time * 4 + it.x) * 2;
      if (it.kind === 'chest') this.chest(it.x, it.y + up, it.boss); else this.sprite(it.kind, it.x, it.y + up, { scale: 0.85 });
    }

    // 몬스터와 나는 아래쪽에 있는 것이 앞에 오게
    const list = world.enemies.filter((e) => seen(e, 70));
    const crowded = world.enemies.length > 60;
    const people = [...world.players.filter((o) => o !== p && !o.gone && !(world.pvp && (o.down || world.hides(o)))), p]; // 나를 맨 나중에
    if (!crowded && !world.zone) list.push(...people);
    list.sort((a, b) => a.y - b.y);
    for (const e of list) {
      if (e.hero) { this.hero(world, e); continue; }
      const wob = this.time * (e.speed / 9) + e.id;
      const still = e.freeze > 0 || e.fixed;
      const fly = e.kind === 'bat' || e.kind === 'firebat' || e.kind === 'ghost' || e.kind === 'eye' || e.kind === 'flyskull' || e.kind === 'wraith';
      const o = { scale: e.scale, flip: e.face > 0, rot: still ? 0 : Math.sin(wob) * (fly ? 0.05 : 0.1), sy: fly && !still ? 1 + Math.sin(wob * 2.2) * 0.12 : 1, white: e.flash > 0 };
      const y = e.y - (still ? 0 : Math.abs(Math.sin(wob)) * (fly ? 4 : 2.5)) - (e.scale - 1) * 8;
      if (e.elite) { c.fillStyle = 'rgba(255,205,70,.28)'; c.beginPath(); c.ellipse(e.x, e.y + 6 * e.scale + 7, 17 * e.scale, 7 * e.scale, 0, 0, TAU); c.fill(); }
      this.sprite(e.kind, e.x, y, o);
      if (e.freeze > 0 || e.slow > 0) { c.fillStyle = e.freeze > 0 ? 'rgba(150,220,255,.38)' : 'rgba(120,190,255,.2)'; c.beginPath(); c.ellipse(e.x, e.y, e.r * 1.1, e.r * 1.25, 0, 0, TAU); c.fill(); }
    }

    for (const b of world.shots) {
      if (!seen(b)) continue;
      this.sprite(b.sprite, b.x, b.y, { scale: b.scale * grow(b), rot: b.rot + (LEFT_ART.has(b.sprite) ? Math.PI : 0) });
    }
    for (const b of world.bullets) this.sprite('s_orb', b.x, b.y, { scale: 0.62, rot: this.time * 4 });

    if (world.zone) this.drawCloud(world.zone, left, top, vw, vh);
    this.drawFx(world, dt);
    if (crowded || world.zone) for (const o of people) this.hero(world, o); // 붐비면 사람을 맨 위에 (겨루기는 구름 속에서도 보이게)
    this.drawNums(p, dt);

    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.flash) { c.fillStyle = `rgba(255,255,255,${this.flash * 1.8})`; c.fillRect(0, 0, w, h); }
    if (world.zone) this.drawCloudMark(world); else if (world.coop && !world.pvp) this.drawFriends(world, left, top);
    if (this.shake) { c.fillStyle = `rgba(210,20,30,${this.shake})`; c.fillRect(0, 0, w, h); }
  }

  hero(world, p) {
    const { c } = this; const mine = p === world.me;
    c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(p.x, p.y + 14, 10, 3.5, 0, 0, TAU); c.fill();
    // 몬스터 사이에서도 바로 보이게 발밑에 밝은 고리 (같이 하기는 사람마다 자기 색)
    c.strokeStyle = world.coop ? p.color : 'rgba(255,240,170,.85)'; c.lineWidth = mine ? 2.2 : 1.6; c.beginPath(); c.ellipse(p.x, p.y + 14, 15, 6, 0, 0, TAU); c.stroke();
    if (p.down) {
      this.sprite(`${p.hero}0`, p.x, p.y + 6, { rot: Math.PI / 2, alpha: 0.75 });
      c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.arc(p.x, p.y, 26, 0, TAU); c.stroke();
      c.strokeStyle = '#7fe08a'; c.beginPath(); c.arc(p.x, p.y, 26, -Math.PI / 2, -Math.PI / 2 + (p.revive / 3) * TAU); c.stroke();
      this.label(mine ? '친구가 옆에 서면 일어나요' : '옆에 서서 일으켜 주세요', p.x, p.y - 32, '#ffd0d0');
    } else {
      const step = p.moving ? [0, 1, 0, 2][Math.floor(p.walked / 11) % 4] : 0;
      const blink = (p.hurt > 0 || p.flash > 0) && Math.floor(this.time * 18) % 2 === 0;
      this.sprite(`${p.hero}${step}`, p.x, p.y - (step ? 1.5 : 0), { flip: p.face > 0, white: blink, rot: p.moving ? Math.sin(p.walked / 7) * 0.04 : 0, scale: 1.08 });
      const w = 30; const r = Math.max(0, Math.min(1, p.hp / p.maxHp));
      c.fillStyle = '#16080a'; c.fillRect(p.x - w / 2 - 1, p.y + 19, w + 2, 5);
      c.fillStyle = r > 0.35 ? '#e2343f' : '#ff7b2e'; c.fillRect(p.x - w / 2, p.y + 20, w * r, 3);
    }
    if (!mine && !p.down) this.label(world.pvp ? `⚔ ${p.name}` : p.choosing ? `${p.name} · 고르는 중` : p.name, p.x, p.y - 21, world.pvp ? '#ffb3b3' : '#fff');
  }

  label(text, x, y, color) {
    const { c } = this;
    c.font = '700 10px system-ui, sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = 'rgba(8,10,20,.85)';
    c.strokeText(text, x, y); c.fillStyle = color; c.fillText(text, x, y);
  }

  /** 화면 밖 친구: 가장자리에 그 사람 색 화살표·얼굴·이름·거리·체력 */
  drawFriends(world, left, top) {
    const { c, w, h, zoom } = this;
    const pad = { x: 40, top: this.safeTop ?? 128, bottom: 78 };
    const cx = w / 2; const cy = h / 2; this.marks = [];
    for (const p of world.players) {
      if (p === world.me || p.gone) continue;
      const sx = (p.x - left) * zoom; const sy = (p.y - top) * zoom;
      if (sx > 6 && sx < w - 6 && sy > 6 && sy < h - 6) continue;
      const a = Math.atan2(sy - cy, sx - cx); const ux = Math.cos(a); const uy = Math.sin(a);
      const k = Math.min(ux ? (cx - pad.x) / Math.abs(ux) : Infinity, uy ? (uy < 0 ? cy - pad.top : h - pad.bottom - cy) / Math.abs(uy) : Infinity);
      let x = cx + ux * k; let y = cy + uy * k;
      // 겹치면 가장자리를 따라 가장 가까운 빈 자리로 (다섯 명이 한쪽에 몰려도 모두 보이게)
      const side = Math.abs(ux) * (cy - pad.top) > Math.abs(uy) * (cx - pad.x); const gap = side ? 84 : 70;
      const free = (px, py) => px >= pad.x && px <= w - pad.x && py >= pad.top && py <= h - pad.bottom && this.marks.every((m) => Math.abs(m.x - px) >= 66 || Math.abs(m.y - py) >= 80);
      const spots = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5].map((n) => (side ? [x, y + n * gap] : [x + n * gap, y]));
      for (const row of [1, 2]) for (const n of [0, 1, -1, 2, -2]) spots.push(side ? [x - Math.sign(ux) * row * 70, y + n * gap] : [x + n * gap, y - Math.sign(uy) * row * 84]); // 줄이 꽉 차면 한 줄 안쪽
      const spot = spots.find(([px, py]) => free(px, py)); if (spot) [x, y] = spot;
      const alarm = p.down && Math.floor(this.time * 4) % 2 === 0;
      c.save(); c.translate(x, y);
      c.save(); c.rotate(a); c.fillStyle = p.down ? '#ff4d5e' : p.color; c.strokeStyle = '#0b1020'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(34, 0); c.lineTo(20, -10); c.lineTo(20, 10); c.closePath(); c.fill(); c.stroke(); c.restore();
      c.beginPath(); c.arc(0, 0, 20, 0, TAU); c.fillStyle = alarm ? '#7c1713' : '#1c2440ee'; c.fill(); c.lineWidth = 3; c.strokeStyle = p.down ? '#ff4d5e' : p.color; c.stroke();
      c.save(); c.beginPath(); c.arc(0, 0, 18, 0, TAU); c.clip(); this.sprite(`${p.hero}0`, 0, 8, { scale: 1.35, alpha: p.down ? 0.6 : 1 }); c.restore();
      c.fillStyle = '#16080a'; c.fillRect(-17, 21, 34, 5); c.fillStyle = '#e2343f'; c.fillRect(-16, 22, 32 * Math.max(0, Math.min(1, p.hp / p.maxHp)), 3);
      const near = Math.round(Math.hypot(p.x - world.me.x, p.y - world.me.y) / 16);
      c.font = '800 11px system-ui, sans-serif'; c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = 'rgba(8,10,20,.9)';
      const name = p.name.length > 6 ? `${p.name.slice(0, 5)}…` : p.name;
      for (const [text, yy, col] of [[name, -26, '#fff'], [p.down ? '도와줘요!' : `${near}m`, 38, p.down ? '#ff9aa2' : '#ffe9a8']]) { c.strokeText(text, 0, yy); c.fillStyle = col; c.fillText(text, 0, yy); }
      c.restore();
      this.marks.push({ x, y, id: p.id });
    }
  }

  /** 암흑의 구름: 안전한 원 바깥을 덮고, 가장자리에서 뭉게뭉게 */
  drawCloud(z, left, top, vw, vh) {
    const { c, time } = this;
    const far = Math.max(...[[left, top], [left + vw, top], [left, top + vh], [left + vw, top + vh]].map(([x, y]) => Math.hypot(x - z.x, y - z.y)));
    if (far < z.r - 70) return;
    const puff = (x, y, size, i, alpha) => { if (x < left - size || x > left + vw + size || y < top - size || y > top + vh + size) return; c.globalAlpha = alpha; c.drawImage(this.puffs[i & 1], x - size, y - size, size * 2, size * 2); };
    c.imageSmoothingEnabled = true;
    c.fillStyle = 'rgba(20,9,36,.6)'; c.beginPath(); c.rect(left - 10, top - 10, vw + 20, vh + 20); if (z.r > 1) c.arc(z.x, z.y, z.r + 16, 0, TAU, true); c.fill('evenodd');
    const D = 92;
    for (let gx = Math.floor(left / D) - 1; gx <= (left + vw) / D + 1; gx++) for (let gy = Math.floor(top / D) - 1; gy <= (top + vh) / D + 1; gy++) {
      const k = hash(gx, gy); const x = gx * D + (k % 60) + Math.sin(time * 0.5 + k) * 16; const y = gy * D + ((k >>> 8) % 60) + Math.cos(time * 0.4 + k) * 16;
      if (Math.hypot(x - z.x, y - z.y) > z.r + 46) puff(x, y, 62 + (k >>> 16) % 30, k, 0.4);
    }
    const n = Math.floor((TAU * z.r) / 40);
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; const k = hash(i, 7); const r = z.r + 18 + (k % 34) + Math.sin(time * 1.3 + k) * 9; puff(z.x + Math.cos(a) * r, z.y + Math.sin(a) * r, 30 + (k >>> 9) % 34, k >>> 5, 0.8); }
    c.globalAlpha = 1; c.imageSmoothingEnabled = false;
  }

  /** 가장 가까운 구름의 방향과 거리. 구름 속이면 안전한 땅 쪽 */
  drawCloudMark(world) {
    const { c, w, h, zoom } = this; const { d, a: out } = cloudFrom(world.zone, world.me); const inside = d < 0; const a = inside ? out + Math.PI : out;
    const pad = { x: 52, top: 204, bottom: this.safeBottom ?? 84 }; const ux = Math.cos(a); const uy = Math.sin(a); const cx = w / 2; const cy = h / 2;
    const edge = Math.min(ux ? (cx - pad.x) / Math.abs(ux) : Infinity, uy ? (uy < 0 ? cy - pad.top : h - pad.bottom - cy) / Math.abs(uy) : Infinity);
    const k = Math.min(edge, Math.max(76, Math.abs(d) * zoom - 44)); const x = cx + ux * k; const y = cy + uy * k;
    const hot = inside || (world.zone.moving && Math.floor(this.time * 3) % 2 === 0); const color = inside ? '#7fe08a' : hot ? '#d79bff' : '#a06be0';
    const text = `${(Math.abs(d) / 16).toFixed(1)}m`;
    c.save(); c.translate(x, y);
    c.save(); c.rotate(a); c.fillStyle = color; c.strokeStyle = '#0b1020'; c.lineWidth = 2; c.beginPath(); c.moveTo(36, 0); c.lineTo(21, -11); c.lineTo(21, 11); c.closePath(); c.fill(); c.stroke(); c.restore();
    c.beginPath(); c.arc(0, 0, 21, 0, TAU); c.fillStyle = '#170a26ee'; c.fill(); c.lineWidth = 3; c.strokeStyle = color; c.stroke();
    c.fillStyle = inside ? '#7fe08a' : '#8d63c9'; c.beginPath();
    if (inside) { c.moveTo(-9, 2); c.lineTo(0, -9); c.lineTo(9, 2); c.lineTo(6, 2); c.lineTo(6, 9); c.lineTo(-6, 9); c.lineTo(-6, 2); }
    else { c.arc(-6, 3, 6, 0, TAU); c.arc(1, -3, 7.5, 0, TAU); c.arc(7, 3, 5.5, 0, TAU); c.rect(-6, 3, 13, 6); }
    c.fill();
    c.textAlign = 'center'; c.lineJoin = 'round'; c.lineWidth = 3.5; c.strokeStyle = 'rgba(8,10,20,.92)';
    for (const [t, yy, size, col] of [[inside ? '안전한 땅' : world.zone.moving ? '구름이 다가와요' : '암흑의 구름', -28, 11, '#fff'], [text, 40, 16, inside ? '#b8ffc0' : '#ecd2ff']]) { c.font = `800 ${size}px system-ui, sans-serif`; c.strokeText(t, 0, yy); c.fillStyle = col; c.fillText(t, 0, yy); }
    c.restore();
    this.cloudMark = { x, y, a, d, text, inside };
  }

  chest(x, y, boss) {
    const { c } = this; const body = boss ? '#b8412f' : '#9a5b22';
    c.fillStyle = `rgba(255,215,90,${0.25 + Math.sin(this.time * 6) * 0.1})`; c.beginPath(); c.arc(x, y, 20, 0, TAU); c.fill();
    c.fillStyle = '#1c0f06'; c.fillRect(x - 13, y - 10, 26, 20);
    c.fillStyle = body; c.fillRect(x - 11, y - 8, 22, 7); c.fillRect(x - 11, y, 22, 8);
    c.fillStyle = '#ffd35a'; c.fillRect(x - 11, y - 1.5, 22, 2); c.fillRect(x - 3, y - 4, 6, 7); c.fillRect(x - 11, y - 8, 3, 16); c.fillRect(x + 8, y - 8, 3, 16);
    c.fillStyle = '#1c0f06'; c.fillRect(x - 1, y - 2, 2, 3);
  }

  drawFx(world, dt) {
    const { c } = this; const p = world.me;
    for (const f of this.fx) {
      f.age += dt; const k = Math.min(1, f.age / f.life);
      if (f.type === 'slash') {
        let who = world.players[f.pl]; if (!who || (world.pvp && world.hides(who))) who = { x: f.x, y: f.y - f.dy }; const x = who.x + f.side * 6; const reach = f.len * Math.min(1, k * 2.4);
        c.save(); c.translate(x, who.y + f.dy); c.scale(f.side, 1); c.globalAlpha = 1 - k * k;
        c.beginPath(); c.moveTo(0, 6); c.quadraticCurveTo(reach * 0.55, -f.half * 1.5, reach, -f.half * 0.1); c.quadraticCurveTo(reach * 0.6, -f.half * 0.3, 0, 6); c.closePath();
        c.fillStyle = f.evolved ? '#ff4a5a' : '#fff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = f.evolved ? '#7d0d1c' : '#8fb7ff'; c.stroke();
        c.beginPath(); c.moveTo(0, 6); c.quadraticCurveTo(reach * 0.6, f.half * 1.5, reach * 0.95, f.half * 0.2); c.quadraticCurveTo(reach * 0.55, f.half * 0.6, 0, 6);
        c.globalAlpha *= 0.6; c.fill(); c.restore();
      } else if (f.type === 'boom') {
        this.sprite('c_fire', f.x, f.y, { scale: (f.r * 2 / 30) * (0.5 + k * 0.5), alpha: 1 - k, rot: f.seed });
        c.strokeStyle = `rgba(255,220,120,${1 - k})`; c.lineWidth = 2; c.beginPath(); c.arc(f.x, f.y, f.r * (0.4 + 0.6 * k), 0, TAU); c.stroke();
      } else if (f.type === 'bolt') {
        c.globalAlpha = 1 - k; c.lineJoin = 'round';
        for (const [lw, col] of [[7, 'rgba(90,150,255,.45)'], [2.4, '#e9fbff']]) {
          c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(f.x + 20, f.y - 260);
          for (let i = 1; i < 8; i++) c.lineTo(f.x + 20 * (1 - i / 8) + Math.sin(f.seed + i * 2.7) * 13, f.y - 260 + (260 * i) / 8);
          c.lineTo(f.x, f.y); c.stroke();
        }
        c.fillStyle = 'rgba(160,220,255,.4)'; c.beginPath(); c.ellipse(f.x, f.y, f.r, f.r * 0.55, 0, 0, TAU); c.fill(); c.globalAlpha = 1;
      } else if (f.type === 'kill') this.sprite(f.kind, f.x, f.y - k * 8, { scale: f.scale * (1 - k * 0.4), flip: f.face > 0, white: true, alpha: 0.8 * (1 - k) });
      else if (f.type === 'ring') { c.strokeStyle = `rgba(255,225,120,${1 - k})`; c.lineWidth = 4; c.beginPath(); c.arc(p.x, p.y, 14 + k * 70, 0, TAU); c.stroke(); }
    }
    this.fx = this.fx.filter((f) => f.age < f.life);
  }

  drawNums(p, dt) {
    const { c } = this;
    c.textAlign = 'center'; c.lineWidth = 2.6; c.strokeStyle = 'rgba(10,10,20,.85)'; c.lineJoin = 'round';
    for (const n of this.nums) {
      n.age += dt; const k = n.age / 0.55; if (k >= 1) continue;
      const x = n.self ? p.x : n.x; const y = (n.self ? p.y + n.y : n.y) - 14 * k;
      const size = typeof n.n === 'number' ? Math.min(17, 9 + Math.log10(n.n + 1) * 3) : 13;
      c.font = `800 ${size}px system-ui, sans-serif`; c.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
      c.strokeText(n.n, x, y); c.fillStyle = n.color; c.fillText(n.n, x, y);
    }
    c.globalAlpha = 1;
    this.nums = this.nums.filter((n) => n.age < 0.55);
  }
}
