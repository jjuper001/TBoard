// 캐릭터·몬스터 그림에 노을빛을 입힌다: 왼쪽 위는 따뜻하게, 오른쪽 아래는 보랏빛 그늘로, 남색 테두리
const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const put = (d, i, c) => { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; };
const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16); const bayer = (x, y) => B[(y & 3) * 4 + (x & 3)];
export function sunset(img, atlas) {
  const o = make(img.width, img.height); const g = o.getContext('2d'); g.drawImage(img, 0, 0); const im = g.getImageData(0, 0, img.width, img.height); const s = im.data.slice(); const d = im.data; const W = img.width;
  for (const [ax, ay, w, h] of Object.values(atlas)) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((ay + y) * W + ax + x) * 4; const at = (dx, dy) => (x + dx < 0 || y + dy < 0 || x + dx >= w || y + dy >= h ? 0 : s[i + (dy * W + dx) * 4 + 3]);
    if (s[i + 3] < 100) { if (at(1, 0) > 100 || at(-1, 0) > 100 || at(0, 1) > 100 || at(0, -1) > 100) put(d, i, [34, 22, 54]); continue; }
    const rim = at(-1, 0) < 100 || at(0, -1) < 100; const low = at(1, 0) < 100 || at(0, 1) < 100; const k = 0.62 - (x / w + y / h) * 0.55 + (bayer(x, y) - 0.5) * 0.1; const lum = (s[i] * 0.3 + s[i + 1] * 0.59 + s[i + 2] * 0.11) / 255;
    for (let n = 0; n < 3; n++) { let q = s[i + n]; q = lum + (q / 255 - lum) * 1.2; q = Math.round(q * 11) / 11; q *= 255; const warm = [255, 206, 130][n]; const cool = [92, 60, 140][n]; q = q * [1.12, 1.03, 0.94][n] + 8; if (k > 0) q += (warm - q) * k * 0.3; else q += (cool - q) * -k * 0.55; if (rim && lum > 0.12) q += (warm - q) * 0.42; else if (low) q += (cool - q) * 0.35; d[i + n] = q; }
  }
  g.putImageData(im, 0, 0); return o;
}
