// 1945 FFR의 판마다의 빛·하늘·땅·물. 색은 모두 실제 빛의 세기(linear)로 계산하므로 여기 값만 고치면 분위기가 바뀐다. DOM 없음
// sun = 빛이 오는 쪽(땅에 그림자를 드리우는 빛), disc = 하늘에 보이는 해(달)의 자리, light = 햇빛의 색과 세기, zenith·horizon = 하늘 꼭대기·지평선,
// bounce = 땅에서 되비치는 빛, glow = 해 둘레로 번지는 빛, steep = 지평선 빛이 얼마나 낮게 깔리나, fog = [짙기, 색마다 흐려지는 정도 셋]
// floor = 바닥: water 바다 · cloud 구름 바다 · lava 용암 · planet 아득한 아래의 별 · none 없음(땅뿐)
// grade = 색보정 { exposure 밝기, sat 색의 진하기, lift 어두운 곳에 더하는 색, gain 밝은 곳에 곱하는 색, contrast }
const hex = (s, k = 1) => [1, 3, 5].map((i) => (parseInt(s.slice(i, i + 2), 16) / 255) ** 2.2 * k);
const unit = (v) => { const l = Math.hypot(...v); return v.map((n) => n / l); };
const base = {
  sun: [-0.5, 0.78, -0.42], disc: [-0.6, 0.2, -0.79], light: hex('#fff0d8', 3.4), zenith: hex('#3a70c0', 1), horizon: hex('#c4dcec', 1.1), bounce: hex('#6a7268', 0.5), glow: hex('#ffdcae', 1.2), steep: 3.4, fog: [0.00016, 0.8, 1, 1.35], disk: 60, cover: 0.45, cirrus: 0.6, stars: 0,
  grass: [hex('#33402a'), hex('#66703c')], rock: [hex('#4c4640'), hex('#8a8074')], sand: hex('#c8b088'), snow: hex('#e4ebf4'), snowline: 330, soil: hex('#6a5840'), leaves: [hex('#2c4420'), hex('#587030'), hex('#3c5226')], wet: 0,
  floor: 'water', deep: hex('#0a3350'), shoal: hex('#2a8c98'), clear: 0.055, swell: 1, foam: 1,
  grade: { exposure: 1, sat: 1.04, contrast: 1.06, lift: [0, 0.004, 0.012], gain: [1.03, 1, 0.96] }, night: 0, flash: 0,
};
export const LOOKS = {
  // 해 질 녘의 단풍 섬
  1: { disc: [-0.6, 0.115, -0.79], sun: [-0.62, 0.66, -0.42], light: hex('#ffd8ac', 3.9), zenith: hex('#4c78c4', 0.95), horizon: hex('#f0bc90', 1.05), bounce: hex('#7c6450', 0.5), glow: hex('#ff9c50', 2), fog: [0.00014, 0.85, 1, 1.25], steep: 4.5, leaves: [hex('#4c4a1c'), hex('#b0802a'), hex('#7c2c16')], grass: [hex('#3c4226'), hex('#7c7844')], deep: hex('#082c50'), shoal: hex('#2c7c8c'), cover: 0.5, grade: { exposure: 0.98, sat: 0.98, contrast: 1.08, lift: [0.002, 0.003, 0.018], gain: [1.03, 1, 0.95] } },
  // 맑은 한낮의 해협
  2: { disc: [-0.5, 0.42, -0.76], light: hex('#fff6e6', 4), zenith: hex('#2f6cc0', 1), horizon: hex('#cfe6f4', 1.15), deep: hex('#06385c'), shoal: hex('#1ea0a4'), leaves: [hex('#20401a'), hex('#547830')], grass: [hex('#35502a'), hex('#7c8c44')], cover: 0.55, rock: [hex('#484c4c'), hex('#8e928c')] },
  // 모래바람이 이는 사막
  3: { disc: [-0.56, 0.3, -0.77], light: hex('#ffe2b4', 4.1), zenith: hex('#5c8cc0', 0.9), horizon: hex('#f0cc9c', 1.25), bounce: hex('#a8784c', 0.8), glow: hex('#ffc27c', 1.5), fog: [0.00016, 0.9, 1, 1.1], floor: 'none', grass: [hex('#a06c3c'), hex('#d09c5c')], soil: hex('#b47c48'), rock: [hex('#6c4030'), hex('#b0704c')], sand: hex('#dcb078'), snow: hex('#dcb078'), dunes: 1, cover: 0.3, grade: { exposure: 0.98, sat: 1, contrast: 1.07, lift: [0.008, 0.003, 0], gain: [1.05, 1, 0.92] } },
  // 눈 덮인 협곡
  4: { disc: [-0.55, 0.2, -0.8], sun: [-0.6, 0.62, -0.45], light: hex('#ffdcc0', 2.5), zenith: hex('#4a78b4', 0.9), horizon: hex('#d8e0ec', 1.1), bounce: hex('#a4b4cc', 0.75), glow: hex('#ffd0b0', 1), fog: [0.0002, 0.9, 1, 1.15], floor: 'none', grass: [hex('#98aac4'), hex('#c8d2e0')], soil: hex('#c4d0e0'), rock: [hex('#3c424c'), hex('#7c848e')], sand: hex('#c4d0e0'), snow: hex('#c4cedc'), snowline: -50, leaves: [hex('#1c3028'), hex('#8ca4a8')], white: 1, cover: 0.6, grade: { exposure: 0.9, sat: 0.96, contrast: 1.08, lift: [0, 0.006, 0.02], gain: [1, 1, 1.02] } },
  // 비 갠 밤의 도시
  5: { disc: [-0.4, 0.4, -0.82], sun: [-0.45, 0.76, -0.46], light: hex('#b4c4f0', 0.8), zenith: hex('#101a30', 0.6), horizon: hex('#4c4460', 0.55), bounce: hex('#3c3448', 0.5), glow: hex('#a8a0ff', 0.25), fog: [0.00042, 0.95, 1, 1.05], floor: 'none', grass: [hex('#14141c'), hex('#20202a')], soil: hex('#18181f'), rock: [hex('#181820'), hex('#2c2c38')], sand: hex('#1c1c24'), snowline: 999, wet: 1, night: 1, disk: 14, stars: 0.5, cover: 0.35, cirrus: 0.2, grade: { exposure: 1.5, sat: 1, contrast: 1.1, lift: [0.002, 0.004, 0.016], gain: [1, 1, 1.04] } },
  // 늦은 오후의 단풍 협곡
  6: { disc: [-0.58, 0.16, -0.8], sun: [-0.6, 0.68, -0.42], light: hex('#ffe0b8', 3.7), zenith: hex('#587cac', 0.8), horizon: hex('#dccab4', 1.05), bounce: hex('#6c6450', 0.55), glow: hex('#ffb068', 1.5), fog: [0.0003, 0.85, 1, 1.2], leaves: [hex('#4c4c20'), hex('#bc8028'), hex('#842a14')], grass: [hex('#39422a'), hex('#747248')], deep: hex('#0e3a40'), shoal: hex('#40848a'), cover: 0.45, grade: { exposure: 0.98, sat: 0.97, contrast: 1.08, lift: [0.002, 0.003, 0.014], gain: [1.03, 1, 0.95] } },
  // 아침 해가 비치는 구름 바다
  7: { disc: [-0.58, 0.14, -0.8], sun: [-0.66, 0.6, -0.45], light: hex('#ffd6a8', 3.7), zenith: hex('#4470b4', 0.9), horizon: hex('#f4ccb4', 1.15), bounce: hex('#b8a4b4', 0.8), glow: hex('#ffb074', 2), fog: [0.00022, 0.9, 1, 1.15], floor: 'cloud', deep: hex('#a4a8c0'), shoal: hex('#fff4ea'), grass: [hex('#3c5428'), hex('#788c44')], cover: 0.3, cirrus: 0.9, grade: { exposure: 0.92, sat: 1.04, contrast: 1.07, lift: [0.006, 0.003, 0.016], gain: [1.04, 1, 0.96] } },
  // 재와 불티가 날리는 화산
  8: { disc: [-0.5, 0.12, -0.85], sun: [-0.5, 0.72, -0.48], light: hex('#ffc49c', 2.3), zenith: hex('#40383c', 0.6), horizon: hex('#94685c', 0.75), bounce: hex('#a04828', 0.55), glow: hex('#ff6a30', 1.2), night: 0.25, fog: [0.00042, 0.95, 1, 1.1], floor: 'lava', grass: [hex('#1c1818'), hex('#3c3430')], soil: hex('#2c2422'), rock: [hex('#1c1a1c'), hex('#4c4440')], sand: hex('#3c2c28'), snowline: 999, leaves: [hex('#1c1614'), hex('#40302a')], disk: 20, cover: 0.85, cirrus: 0, embers: 1, grade: { exposure: 1.22, sat: 0.98, contrast: 1.1, lift: [0.005, 0.002, 0.003], gain: [1.04, 0.99, 0.95] } },
  // 번개 치는 폭풍 바다
  9: { disc: [-0.5, 0.35, -0.8], sun: [-0.42, 0.82, -0.4], light: hex('#c4d4dc', 1.5), zenith: hex('#3c4a58', 0.6), horizon: hex('#8ca0a8', 0.75), bounce: hex('#48545c', 0.5), glow: hex('#b4c4cc', 0.3), fog: [0.0007, 0.95, 1, 1.08], deep: hex('#0a2830'), shoal: hex('#3c7470'), swell: 2.3, foam: 1.45, leaves: [hex('#1c2c20'), hex('#4c5c38')], grass: [hex('#2c382c'), hex('#566048')], rock: [hex('#2c3034'), hex('#64686c')], disk: 0, cover: 0.95, cirrus: 0, rain: 1, flash: 1, grade: { exposure: 1.18, sat: 0.88, contrast: 1.12, lift: [0, 0.006, 0.012], gain: [0.97, 1, 1.04] } },
  // 보랏빛 먹구름 위의 밤
  10: { disc: [-0.45, 0.34, -0.82], sun: [-0.5, 0.74, -0.45], light: hex('#d4ccf0', 1.35), zenith: hex('#14142c', 0.6), horizon: hex('#665070', 0.6), bounce: hex('#403854', 0.6), glow: hex('#d88cff', 0.5), fog: [0.0004, 0.95, 1, 1.05], floor: 'cloud', deep: hex('#1c1a2c'), shoal: hex('#8c80a4'), grass: [hex('#1c1c28'), hex('#3c3c4c')], night: 0.5, disk: 16, stars: 0.8, cover: 0.3, cirrus: 0.5, flash: 1, grade: { exposure: 1.35, sat: 0.84, contrast: 1.1, lift: [0.004, 0.002, 0.014], gain: [1.02, 0.98, 1.04] } },
  // 대기권 끝: 아래로 푸른 별이 보인다
  11: { disc: [-0.5, 0.3, -0.81], sun: [-0.55, 0.72, -0.42], light: hex('#fffaf0', 4.2), zenith: hex('#02040c', 0.3), horizon: hex('#4c9cf0', 0.85), bounce: hex('#3468a8', 0.75), glow: hex('#dcecff', 0.5), steep: 9, fog: [0.00006, 0.8, 1, 1.3], floor: 'planet', deep: hex('#06204c'), shoal: hex('#3c7cc4'), grass: [hex('#35502a'), hex('#7c8c44')], stars: 1, disk: 90, cover: 0, cirrus: 0, grade: { exposure: 1, sat: 1.06, contrast: 1.1, lift: [0, 0.002, 0.01], gain: [1.01, 1, 1.01] } },
};
/** 판의 빛. 적지 않은 것은 base에서 */
export const lookOf = (id) => { const o = { ...base, ...(LOOKS[id] ?? LOOKS[1]) }; return { ...o, sun: unit(o.sun), disc: unit(o.disc), grade: { ...base.grade, ...o.grade } }; };
