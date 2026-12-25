// docs/design/survivor/make-pixelfx.mjs가 만든 파일. 직접 고치지 않는다. 이름 → { w, h 크기, n 장 수, ox·oy 놓는 점, loop 되풀이하는 초(0 = 한 번), at 자리 }
/* img/pfx.webp의 그림은 pixelfx(https://github.com/patch-gg/pixelfx)로 뽑은 것이다

MIT License

Copyright (c) 2026 Patch
Copyright (c) 2026 Hugo Duprez

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
export const PFX_VERSION = 'my2mz6cr';
export const PFX = {
  bolt: {"w":163,"h":259,"n":11,"ox":82,"oy":227,"loop":0,"at":[[1,1],[166,1],[331,1],[496,1],[661,1],[826,1],[991,1],[1156,1],[1321,1],[1486,1],[1651,1]]},
  frost: {"w":64,"h":105,"n":14,"ox":32,"oy":88,"loop":0,"at":[[119,1276],[185,1276],[251,1276],[317,1276],[383,1276],[449,1276],[515,1276],[581,1276],[647,1276],[713,1276],[779,1276],[845,1276],[911,1276],[977,1276]]},
  slam: {"w":234,"h":164,"n":13,"ox":118,"oy":124,"loop":0,"at":[[1,944],[237,944],[473,944],[709,944],[945,944],[1181,944],[1417,944],[1653,944],[1,1110],[237,1110],[473,1110],[709,1110],[945,1110]]},
  level: {"w":191,"h":224,"n":14,"ox":95,"oy":204,"loop":0,"at":[[1181,490],[1374,490],[1567,490],[1760,490],[1,718],[194,718],[387,718],[580,718],[773,718],[966,718],[1159,718],[1352,718],[1545,718],[1738,718]]},
  chest: {"w":159,"h":69,"n":15,"ox":83,"oy":57,"loop":0,"at":[[253,1436],[414,1436],[575,1436],[736,1436],[897,1436],[1058,1436],[1219,1436],[1380,1436],[1541,1436],[1702,1436],[1863,1436],[1,1513],[162,1513],[323,1513],[484,1513]]},
  beam: {"w":57,"h":158,"n":16,"ox":28,"oy":152,"loop":2.4,"at":[[1181,1110],[1240,1110],[1299,1110],[1358,1110],[1417,1110],[1476,1110],[1535,1110],[1594,1110],[1653,1110],[1712,1110],[1771,1110],[1830,1110],[1889,1110],[1948,1110],[1,1276],[60,1276]]},
  blink: {"w":82,"h":75,"n":14,"ox":39,"oy":62,"loop":0,"at":[[1043,1276],[1127,1276],[1211,1276],[1295,1276],[1379,1276],[1463,1276],[1547,1276],[1631,1276],[1715,1276],[1799,1276],[1883,1276],[1,1436],[85,1436],[169,1436]]},
  dark: {"w":234,"h":226,"n":13,"ox":117,"oy":190,"loop":0,"at":[[1,262],[237,262],[473,262],[709,262],[945,262],[1181,262],[1417,262],[1653,262],[1,490],[237,490],[473,490],[709,490],[945,490]]},
};
