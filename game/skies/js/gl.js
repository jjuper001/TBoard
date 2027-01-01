// 1945 FF의 셰이더 (WebGL2, 라이브러리 없음). 땅과 바다는 점마다 빛을 쏘아 높이 지도(land.js)에 닿는 곳을 찾는다
// 색과 분위기를 바꾸려면 아래 PALETTE만 고치면 된다 (docs/design/skies/base.md)
import { TILE, TOP, TREE, COAST, CANOPY, CANOPY_TILE } from './land.js?v=9b343815';
import { program, batch } from '../../survivor3d/js/gl.js?v=9b343815';
export { program, batch };

/** 화면의 색 전부. 줄마다 어두운 쪽 → 밝은 쪽 */
export const PALETTE = {
  sky: ['#f9dc90', '#f7cd86', '#eab08e', '#c998a6', '#9f82ae', '#7b6ca6'], // 지평선 → 하늘 꼭대기
  streak: ['#fde0a2', '#f3bfa0'], cloud: ['#8c7299', '#b48da0', '#f4c69a', '#ffe3b4'], hill: ['#7d6ea2', '#9d86a6'],
  disk: ['#fff6ea', '#fbe6b0', '#fad27e'], air: ['#a48bae', '#eebb8c'],
  red: ['#5a2240', '#a8323a', '#dc4f36', '#fb8f58'], orange: ['#6f3440', '#c4632f', '#f09538', '#ffd07a'], gold: ['#7d5238', '#cf9038', '#f8c04c', '#ffee9c'], pine: ['#283850', '#3a5c56', '#66835a', '#b4b86c'],
  grass: ['#4c5a60', '#76875a', '#aab45e', '#e6dc88'], rock: ['#483e66', '#6b5c86', '#978499', '#dcbcb0'], sand: ['#a67f8c', '#d6aa86', '#f6d99c'], snow: ['#a79cc8', '#fff2ea'],
  sea: ['#7ccfc2', '#409fae', '#256690', '#1c457f', '#15295c'],
};
/** 연기·불·물기둥의 색 줄 (그늘 → 빛) */
export const RAMPS = { fire: ['#8e2b34', '#d2483f', '#ee7c30', '#fbb244', '#ffe07a'], smoke: ['#a893bd', '#cbb6cd', '#e9dade', '#fbf1ea', '#fffaf2'], dark: ['#33244c', '#4b3a66', '#6a567f', '#8f7898', '#c4a5ac'], water: ['#6cb4c8', '#a6dce0', '#d2f2ee', '#f2fdf8', '#ffffff'], glow: ['#ff7a30', '#ffa23c', '#ffd25a', '#fff0a8', '#ffffff'] };
export const RAMP = Object.fromEntries(Object.keys(RAMPS).map((k, i) => [k, i]));
/** 한꺼번에 땅을 타고 퍼지는 충격파의 수 */
export const WAVES = 4;
/** 소용돌이와, 물 위로 솟은 바위(둘레에 거품)의 수. strike의 바다 판이 쓴다 */
export const SWIRLS = 3; export const REEFS = 64;

const f = (n) => Number(n).toFixed(3);
const vec = (s) => `vec3(${[1, 3, 5].map((i) => f(parseInt(s.slice(i, i + 2), 16) / 255)).join(',')})`;
const table = (name, list) => `const vec3 ${name}[${list.length}] = vec3[${list.length}](${list.map(vec).join(',')});`;
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
const vec3 SUN = normalize(vec3(-.52, .5, -.69)); const vec3 DISC = normalize(vec3(-.6, .115, -.79)); const float FAR = 6200.;
float bayer(vec2 p){ ivec2 q = ivec2(p) & 3; int a[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(a[q.y*4+q.x]) + .5) / 16.; }
float hash(ivec2 p){ uint h = uint(p.x)*374761393u ^ uint(p.y)*668265263u; h = (h ^ (h>>13u))*1274126177u; return float((h ^ (h>>16u)) & 4095u) / 4096.; }
float noise(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+ivec2(1,0)),f.x), mix(hash(i+ivec2(0,1)),hash(i+ivec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return noise(p)*.55 + noise(p*2.1+7.)*.29 + noise(p*4.3+3.)*.16; }
// 네 색을 부드럽게 잇는다. 붓으로 칠한 듯 열 단계로만 나눈다
float loop(vec2 p, int n){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f*f*(3.-2.*f); int a = ((i.x % n) + n) % n, b = (a+1) % n; return mix(mix(hash(ivec2(a,i.y)),hash(ivec2(b,i.y)),f.x), mix(hash(ivec2(a,i.y+1)),hash(ivec2(b,i.y+1)),f.x), f.y); } // 가로로 n칸마다 되풀이
vec3 ramp(vec3 c[4], float s){ s = clamp(floor(s*10. + .5)/10., 0., 1.)*3.; int i = int(min(s, 2.)); return mix(c[i], c[i+1], s - float(i)); }
${table('AIR', PALETTE.air)}
vec3 air(vec3 d){ float s = max(0., dot(normalize(d.xz+1e-5), normalize(DISC.xz))); return mix(AIR[0], AIR[1], s*s*.85); }
vec3 haze(vec3 c, float t, vec3 d){ return mix(c, air(d), (1. - exp(-pow(t/3100., 1.15)))*.93); }
vec3 warm(vec3 c, float s){ return mix(c, c*vec3(1.10,.99,.86) + vec3(.06,.035,.01), .35 + .5*s); } // 빛을 받는 쪽일수록 노을빛
`;
const FULL = `${HEAD} out vec2 v; void main(){ v = vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1.; gl_Position = vec4(v, 0., 1.); }`;
// 늘 카메라를 보는 네모: q = -0.5~0.5, a = 자리와 반지름
const FACE = `uniform mat4 M; uniform vec3 E, R, U, D; uniform vec2 Z;`;
const DEPTH = `float deep(vec3 p){ float z = max(.5, dot(p - E, D)); return clamp((Z.x - Z.y/z)*.5 + .5, 0., .9999); }`;

const WORLD = `${HEAD} in vec2 v; uniform vec3 E, R, U, D; uniform vec2 F, Z; uniform float T; uniform sampler2D L, C, N; uniform vec4 Q[${WAVES}], W[${WAVES}], B; uniform vec2 BD; uniform float OS, OL; uniform vec4 V[${SWIRLS}], G[${REEFS}]; out vec4 o;
${Object.entries(PALETTE).filter(([k]) => k !== 'air').map(([k, l]) => table(k.toUpperCase(), l)).join('\n')}
// ── 땅의 높이 ──
vec4 land(vec2 p){ vec4 a = textureLod(L, p/${f(TILE)}, 0.); float s = smoothstep(0., 1., (OS - p.y)/${f(COAST)}); if (OL < -1e8) a.r -= s*150.; else { a.r = mix(a.r, OL + clamp(a.r - OL, -60., 60.)*.06, s); a.g *= 1. - s; } return a; } // OS = 이 줄 앞으로는 바다나(OL이 없을 때) 높이 OL의 벌판 (land.js의 shore)
float roof(vec2 p, float l){ return textureLod(C, p/${f(CANOPY_TILE)}, l).r; }
ivec2 leafAt(vec2 p){ return ivec2(mod(p/${f(CANOPY_TILE)}, 1.)*${f(CANOPY)}); }
bool stands(float id, float g){ return g > .06 + fract(id*13.7)*.80; } // 나무마다 정해진 빽빽함보다 높아야 선다
vec2 heart(vec2 p, vec4 c){ const float u = ${f(CANOPY_TILE / CANOPY)}; vec2 o = (floor(p/u) + .5)*u + (c.ba*255. - 128.)/127.*32.; return floor(o + .5); } // 이 칸이 속한 나무의 가운데
float detail(float t){ return clamp(log2(t/560.), 0., 6.); } // 1보다 작으면 나무를 한 그루씩 그린다. 땅을 찾을 때와 색을 칠할 때가 같은 값을 써야 나무가 찢어지지 않는다
vec4 tree(vec2 p, float here, out float base){ vec4 c = texelFetch(C, leafAt(p), 0); vec4 a = land(heart(p, c)); base = clamp(a.r, here - 2., here + 4.); if (!stands(c.g, a.g)) c.r = 0.; return c; } // 한 그루는 가운데 자리의 빽빽함과 높이로 통째로 서거나 없다
float top(vec2 p, float l){ vec4 a = land(p); if (l < 1.) { if (a.r < 1.5) return a.r; float b; vec4 c = tree(p, a.r, b); return max(a.r, c.r > 0. ? b + c.r*${f(TREE)} : -99.); } return a.r + smoothstep(.12,.55,a.g)*(.10 + .80*roof(p,l))*${f(TREE)}; }

// ── 하늘: 노을, 부채처럼 퍼지는 새털구름, 뭉게구름, 해, 먼 산 ──
float puff(vec2 p, int n){ return 1. - abs(loop(p,n)*2.-1.); }
float puffs(float u, float y){ return loop(vec2(u*22.,y*1.1),22)*.55 + puff(vec2(u*58.,y*2.6),58)*.26 + puff(vec2(u*140.,y*6.),140)*.13 + puff(vec2(u*320.,y*13.),320)*.06; }
float ridge(float u, int n, float a){ float x = u*float(n); return loop(vec2(x,a),n)*.55 + loop(vec2(x*3.,a+5.),n*3)*.26 + loop(vec2(x*9.,a+9.),n*9)*.13 + loop(vec2(x*27.,a+2.),n*27)*.06; }
vec3 sky(vec3 d, vec2 px){
  float az = atan(d.x, -d.z), u = az/6.28318 + .5, e = asin(clamp(d.y,-1.,1.)), b = bayer(px) - .5, near = max(0., dot(normalize(d.xz+1e-5), normalize(DISC.xz))), r = acos(clamp(dot(d,DISC),-1.,1.));
  float h = clamp(pow(max(e,0.)*2.0, .85) + (1.-near)*.10 + b*.03, 0., .999)*5.; int i = int(h); vec3 c = mix(SKY[i], SKY[min(i+1,5)], smoothstep(.0,1.,fract(h))); c = mix(c, DISK[2], smoothstep(.50,.05,r)*.42);
  // 새털구름: 살짝 휘며 기운 가는 붓질 수십 가닥
  float y = e*2.0 + .46*sin(az+.9) + .10*sin(az*3.+.4), body = loop(vec2(u*9., y*1.6),9), s = loop(vec2(u*10. + e*.8, y*25.),10)*.56 + loop(vec2(u*19. + e*1.5, y*58.),19)*.44, cut = s + (body-.5)*.42 + b*.02;
  if (e > .012 && e < 1.35) c = mix(c, mix(STREAK[0], STREAK[1], smoothstep(.20,.80,e)), smoothstep(.605,.617,cut)*(.55 + .40*smoothstep(.645,.657,cut))*smoothstep(1.35,1.,e));
  // 해: 구름에 가리지 않는다
  if (r < .116) c = mix(c, DISK[2], .75); if (r < .098) c = d.y > DISC.y - .010 + .002*sin(az*60.) ? DISK[0] : DISK[1]; if (r < .098 && d.y < DISC.y-.040 && fract((d.y-DISC.y)*62.) < .28) c = mix(DISK[2], DISK[1], .35);
  // 뭉게구름: 납작하고 긴 덩어리. 윗면이 밝다
  float band = smoothstep(.062,.082,e + .010*loop(vec2(u*60.,1.),60))*(1.-smoothstep(.12,.27,e))*smoothstep(.20,.38,r)*smoothstep(.42,.58, loop(vec2(u*9.+.3, 3.),9)), m = puffs(u, e*8.) + band*.42 - .47;
  if (band > .01 && m > .36) { float l = .30 + (puffs(u, e*8.) - puffs(u - .0028, e*8. + .30))*2.6 + smoothstep(.07,.17,e)*.22 + b*.04; c = CLOUD[l < .28 ? 0 : l < .46 ? 1 : l < .66 ? 2 : 3]; c = mix(c, air(d), .15); }
  // 먼 산줄기 세 겹
  for (int k = 0; k < 3; k++) { float q = float(k), top = (.150 - q*.040)*pow(ridge(u, 13 + k*7, q*7.), 2.1) + .010 - q*.004; if (e < top) { float l = loop(vec2(u*320., e*150.+q*9.),320)*.6 + loop(vec2(u*900., e*420.),900)*.4; c = mix(mix(HILL[k == 2 ? 1 : 0], HILL[1], l*.7), air(d), .46 - q*.10 + .16*step(.55,l)); } }
  return c; }

// ── 나무: 한 그루마다 둥글게 빛을 받는다 ──
vec3 wood(vec2 p, vec4 g, vec3 big, float t, float lod, float lift){ // lift = 그 나무의 아래쪽일수록 어둡게
  vec4 a = lod < 1. ? texelFetch(C, leafAt(p), 0) : textureLod(C, p/${f(CANOPY_TILE)}, min(lod, 2.6)); vec2 e = (lod < 1. ? texelFetch(N, leafAt(p), 0).rg : textureLod(N, p/${f(CANOPY_TILE)}, min(lod, 2.6)).rg)*2.-1., o = lod < 1. ? heart(p, a) : p; vec3 n = normalize(vec3(e.x, sqrt(max(.05, 1.-dot(e,e))), e.y)); float near = 1. - smoothstep(1400., 4200., t);
  float dab = max(5., t*.013), leaf = (noise(p/2.6) - .5)*.16 + (hash(ivec2(floor(p/dab))) - .5)*.20*smoothstep(500.,1100.,t); vec3 m = normalize(n + big*.55); float s = max(dot(m, SUN), 0.)*.70 + max(dot(m, normalize(vec3(.55,.62,.55))), 0.)*.34 + leaf - .10; s = s*1.26*mix(1., smoothstep(.10,.75,a.r)*.62 + .40, near)*lift; s = floor(s*6. + .5)/6.;
  // 멀리서는 한 그루가 점 하나보다 작으니, 점마다 다른 나무를 골라 색이 섞여 보이게
  float id = mix(a.g, hash(ivec2(floor(p/dab)) + 9), smoothstep(500., 900., t)); if (id > .86) return warm(ramp(PINE, s*.95), s*.6);
  float k = .53 + (g.b-.5)*.75 + (noise(o/78.)-.5)*.62 + (noise(o/27.)-.5)*.30 + (min(id/.8,1.)-.5)*.24 - smoothstep(120.,270.,g.r)*id*.42; return warm(k < .30 ? ramp(PINE, s) : k < .455 ? ramp(RED, s) : k < .59 ? ramp(ORANGE, s) : ramp(GOLD, s), clamp(s,0.,1.)); }

void main(){
  vec2 px = gl_FragCoord.xy; vec3 d = normalize(D + R*v.x*F.x + U*v.y*F.y); float sea = d.y < -1e-4 ? -E.y/d.y : 1e9; float lim = min(FAR, sea); float t = 1., tall = 0.; bool hit = false; float b = bayer(px) - .5;
  if (E.y > ${f(TOP)}) { if (d.y >= 0.) t = 1e9; else t = (${f(TOP)}-E.y)/d.y; } float prev = t;
  if (t < lim) for (int i = 0; i < 170; i++) { vec3 p = E + d*t; float g = p.y - top(p.xz, detail(t)); if (g < .04 + t*.0004) { hit = true; break; } if (d.y > 0. && p.y > ${f(TOP)}) break; prev = t; t += max(g*.5, .4 + t*.0072); if (t > lim) break; }
  if (!hit && sea < FAR) { vec2 q = (E + d*sea).xz; if (land(q).r > 0.) { hit = true; prev = sea*.985; t = sea; } } // 낮은 모래톱을 건너뛰지 않게
  vec3 c; float dist, g_wood = 0.; vec2 p;
  if (hit) {
    float a = prev, z = t; for (int i = 0; i < 6; i++) { float m = (a+z)*.5; vec3 q = E + d*m; if (q.y < top(q.xz, detail(m))) z = m; else a = m; } t = z; dist = t; p = (E + d*t).xz; vec4 g = land(p); float lod = detail(t);
    float w = max(t*.003, 9.); vec3 big = normalize(vec3(land(p-vec2(w,0)).r - land(p+vec2(w,0)).r, w*2., land(p-vec2(0,w)).r - land(p+vec2(0,w)).r)); float near = 1. - smoothstep(700., 3000., t);
    float shadow = smoothstep(.52,.64, fbm((p + vec2(T*14.,0.))/520.))*.20;
    g_wood = g.g; float base = g.r; vec4 leaf = lod < 1. ? tree(p, g.r, base) : vec4(0.); float y = E.y + d.y*t; tall = max(0., y - g.r); float id = hash(ivec2(floor(p/max(9., t*.02)))); bool woods = lod < 1. ? leaf.r > 0. && y > g.r + .7 : g.g > .20 + id*.30;
    if (woods) c = wood(p, g, big, t, lod, lod < 1. ? .45 + .55*clamp((y - base)/(leaf.r*${f(TREE)}), 0., 1.) : 1.)*(1.-shadow);
    else { float s = max(dot(big,SUN),0.)*.66 + max(dot(big, normalize(vec3(.6,.6,.5))),0.)*.40; float stroke = (noise(vec2(p.x*.05 + p.y*.02, p.y*.28 - p.x*.10)) - .5)*.9 + (noise(p/2.6)-.5)*.35, blot = noise(p/38.)*.6 + noise(p/13.)*.4; s += stroke*.17*near - shadow; float steep = 1. - big.y;
      if (g.r < 2.2 + g.a*2.6 + (noise(p/7.)-.5)*2.) { float k = clamp(s*1.0 + (noise(p/16.)-.5)*.6, 0., 1.)*2.; c = k < 1. ? mix(SAND[0],SAND[1],k) : mix(SAND[1],SAND[2],k-1.); }
      else if (steep > .24 + (blot-.5)*.42 || g.r > 300. + (g.a-.5)*150.) { // 바위: 넓은 붓질로 갈라진 면
        vec2 f1 = floor(vec2((p.x-p.y*.6)/19. + noise(p/15.)*1.6, y/34. + noise(p/21.)*1.4)); s = s*.92 - .03 + (hash(ivec2(f1))-.5)*.34*near + (noise(vec2((p.x+p.y)*.12, y*.05))-.5)*.28*near; c = ramp(ROCK, s); if (g.r > 345. + (blot-.5)*150. && steep < .42) c = mix(SNOW[0], SNOW[1], smoothstep(.35,.6,s)); }
      else { c = ramp(GRASS, s*.92 - .10 + (blot-.5)*.55 + (g.a-.5)*.35); if (blot > .66) c = mix(c, ROCK[1], .38); }
      c = warm(c, clamp(s,0.,1.)*.7);
      if (g.r > 5.) { c = mix(c, PINE[0]*1.12, smoothstep(.35,.75,g.g)*.62*near); if (lod < 1.) { float z; for (int i = 1; i < 3; i++) if (tree(p + SUN.xz*float(i)*8., g.r, z).r > .25) { c *= vec3(.56,.62,.78); break; } } } } // 나무 사이와 나무 그림자는 짙은 청록
  } else if (sea < 1e8) {
    t = sea; p = (E + d*t).xz; float q = exp2(floor(log2(max(t,160.)/160.))); vec2 w = floor(p/q)*q; vec4 g = land(p); float far = smoothstep(700., 3800., t);
    float wob = (fbm(w*vec2(.022,.05) + T*.10) - .5)*2.; float deep = t > FAR ? 70. : -g.r + wob*9.*(1.-far) + (noise(w*vec2(.12,.3) + T*.3)-.5)*5.*(1.-far); float k = clamp(pow(max(deep,0.)/56., .62)*4. + b*.30, 0., 3.999); int i = int(k); c = mix(SEA[i], SEA[i+1], smoothstep(.2,.8,fract(k)));
    float dab = noise(vec2(w.x/46., w.y/13.) + T*.06); dab = dab*.6 + noise(vec2(w.x/17., w.y/5.) + T*.09)*.4; c = mix(c, SEA[max(0,i-1)], smoothstep(.55,.72,dab)*.38); c *= 1. - smoothstep(.42,.28,dab)*.14;
    if (t < FAR && g.r > -16.) { float slope = length(vec2(land(p+vec2(9.,0)).r - land(p-vec2(9.,0)).r, land(p+vec2(0,9.)).r - land(p-vec2(0,9.)).r))/18.; float shore = -g.r/clamp(slope, .05, .35) + (noise(w/8.+T*.35)-.5)*1.4, thin = max(.55, t*.0018); // 바닷가에서 떨어진 거리로 가는 거품 줄 둘
      if (shore < thin) c = mix(c, vec3(.92,.98,.94), .85); else if (abs(shore - 15. - sin(T*.8 + w.x*.012)*3.) < thin*.7 && noise(w/15.) > .45) c = mix(c, vec3(.80,.96,.92), .75); }
    // 소용돌이: 가운데로 감기는 흰 물살. V = [x, z, 반지름, 세기]
    for (int i = 0; i < ${SWIRLS}; i++) { if (V[i].z <= 0.) continue; vec2 a = p - V[i].xy; float r = length(a)/V[i].z; if (r > 1.) continue; float an = atan(a.y, a.x), l = log(max(r, .03)), arm = an*3. + l*5.2 + T*1.5, n = noise(vec2(an*2.5 + l*4. + T*.5, r*9.)); float e = (1.-r)*V[i].w; c = mix(c, r < .13 ? SEA[4] : SEA[r < .45 ? 3 : 2], min(1., e*1.6)*.55); float s = abs(fract(arm/6.28318 + n*.10) - .5)*2.; if (s < .16 + .10*(1.-r) && n > .22 && e > .10) c = s < .08 + .05*(1.-r) ? mix(SEA[0], vec3(.93,.99,1.), .75) : SEA[0]; else if (abs(fract(arm/6.28318*2. + n*.2) - .5) < .07 && e > .16) c = mix(c, SEA[0], .5); }
    // 바위 둘레의 얕은 물과 거품. G = [x, z, 반지름, 무늬]
    if (G[0].z > 0.) { float m = 1e6; for (int i = 0; i < ${REEFS}; i++) { if (G[i].z <= 0.) break; m = min(m, length(p - G[i].xy) - G[i].z); } if (m < 46.) { m += (noise(p/11. + T*.25) - .5)*9. + (noise(p/4.) - .5)*3.; float k = exp(-max(m, 0.)/15.); c = mix(c, mix(SEA[1], SEA[0], smoothstep(.45,.95,k)), smoothstep(.10,.75,k)*.85); float w = 1.1 + .9*noise(p/7. + T*.4); if (abs(m - 1.5) < w) c = vec3(.94,.99,1.); else if (abs(m - 10. - sin(T*.9 + p.x*.05)*2.) < .8 && noise(p/9. + 3.) > .42) c = vec3(.80,.96,.97); } }
    // 빛 조각은 화면의 가로 점으로: 가까이는 드문드문 흰 줄, 해 아래는 가득 반짝인다
    // 흰 물결 조각: 자리는 바다에, 모양은 늘 화면의 가로 줄
    float big = q*26.; vec2 cell = floor(p/big), spot = (cell + .5 + (vec2(hash(ivec2(cell)), hash(ivec2(cell)+77)) - .5)*.5)*big; vec3 to = vec3(spot.x, 0., spot.y) - E; vec2 at = (vec2(dot(to,R), dot(to,U))/dot(to,D)/F - v)/vec2(dFdx(v.x), dFdy(v.y)); float w0 = hash(ivec2(cell)+31); if (deep > 6. && far < .85 && w0 > .55 && abs(at.y) < .5 && abs(at.x) < 1.5 + w0*3.5 && sin(T*1.5 + w0*40.) > -.2) c = vec3(.92,.97,1.);
    float side = max(0., dot(normalize(d.xz), normalize(DISC.xz))), path = pow(side, 30.)*1.25 + pow(side, 7.)*.17; path *= smoothstep(-.70,-.06,d.y); vec2 u = vec2(floor(px.x/2. + hash(ivec2(int(px.y),7))), px.y); float tw = hash(ivec2(u) + ivec2(int(T*5. + hash(ivec2(u))*5.)*37));
    if (tw < path*(.62 + .6*noise(vec2(p.x/90., p.y/40.)))) c = mix(vec3(1.,.96,.84), vec3(1.,.87,.56), step(.55, hash(ivec2(u.yx))));
    dist = min(t, FAR*3.);
  } else { o = vec4(sky(d, px), 1.); gl_FragDepth = .99999; return; }
  c = haze(c, dist, d);
  // 내 비행기의 그림자: 자리는 B.xy, 앞 방향은 BD
  if (B.w > 0. && dist < 1400.) { vec2 a = p - B.xy; vec2 q = vec2(dot(a, vec2(-BD.y,BD.x)), dot(a, BD))/B.z; q.x = abs(q.x); if ((q.x < 1.6 && abs(q.y) < 13.) || (q.x < 13. && q.y < 3. - q.x*.45 && q.y > -5.5) || (q.x < 8.5 && q.y < -6. - q.x*.25 && q.y > -12.)) c *= vec3(.62,.60,.74); }
  // 폭발의 충격파: 땅과 바다를 타고 퍼지는 크림색 띠 세 겹. 나무 높이만큼 눈길을 따라 내려가 재어 매끈하게
  if (Q[0].w + Q[1].w + Q[2].w + Q[3].w > 0.) { vec2 foot = p; if (hit && g_wood > .08 && d.y < -.02) { float z = dist; for (int i = 0; i < 5; i++) { z += clamp((E.y + d.y*z - max(0., land(foot).r))/max(-d.y, .10), -40., 40.)*.55; foot = (E + d*z).xz; } }
    for (int i = 0; i < ${WAVES}; i++) { if (Q[i].w <= 0.) continue; vec2 a = foot - Q[i].xz; float r = length(a), an = atan(a.y,a.x), R = Q[i].w*(1. + (noise(vec2(an*3.,float(i)))-.5)*.03 + (noise(vec2(an*16.,float(i)+5.))-.5)*.018), w = max(W[i].x, dist*.008); for (int k = 0; k < 2; k++) { float x = (r - R*(k == 0 ? 1. : .80))/(w*(k == 0 ? 1. : .45)); if (abs(x) < 1. && b + .5 < W[i].y) c = abs(x) < .55 ? vec3(1.,.957,.87) : vec3(.945,.79,.565); } } }
  o = vec4(c, 1.); float z = dist*dot(d, D); gl_FragDepth = clamp((Z.x - Z.y/z)*.5 + .5, 0., .99998); }`;

/** 판마다 다른 색: PALETTE의 줄을 look의 것으로 바꾼 셰이더 */
export function shadersFor(look = {}) { const swap = Object.entries(look).map(([k, l]) => { if (l.length !== PALETTE[k]?.length) throw new Error(`색 ${k}의 수가 다르다`); return [table(k.toUpperCase(), PALETTE[k]), table(k.toUpperCase(), l)]; }); const fix = (s) => swap.reduce((t, [a, b]) => t.replace(a, b), s); return Object.fromEntries(Object.entries(SHADERS).map(([k, l]) => [k, l.map(fix)])); }
export const SHADERS = {
  world: [FULL, WORLD],
  // 색 k: 보통은 빨강·초록·파랑, 빨강이 -1이면 색 그림 T의 자리(초록·파랑 = 가로·세로), 2를 더한 색은 빛나는 면
  // 비행기·배: 세 단계의 납작한 빛 + 기체를 따라 흐르는 붓질. 투명도 0.5는 테두리를 두를 것이라는 표시(finish)
  mesh: [`${HEAD} layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 c; uniform mat4 M, W; out vec3 q, m, k, a; void main(){ vec4 w = W*vec4(p, 1.); q = w.xyz; m = mat3(W)*n; k = c; a = p; gl_Position = M*w; }`,
    `${HEAD} in vec3 q, m, k, a; uniform vec3 E; uniform float H, S, J; uniform vec4 P; uniform vec3 B; uniform sampler2D T; out vec4 o; void main(){ vec3 d = q - E; bool art = k.r < -.5, lit = k.r > 1.5; vec3 K = art ? pow(texture(T, k.gb).rgb, vec3(.64)) : lit ? k - 2. : k; if (P.a > 0. && art) { float v = max(K.r, max(K.g, K.b)), z = max(B.r, max(B.g, B.b)); K = mix(K, min(vec3(1.), P.rgb*v/z), (1. - smoothstep(.2, .34, distance(K/max(v, .01), B/z)))*P.a); } float t = length(d); vec3 n = normalize(m); vec3 u = a*S; if (abs(u.x) < 3.7) u = vec3(u.z*.75 + u.x*.9, u.y*.6, u.x*1.1 + u.z*.10); bool paint = !art && !lit && k.r > .9 && k.b < .4; float brush = art || S == 0. ? .56 : paint ? .52 : noise(vec2(u.x*.34 + u.y*.5, u.z*1.15 + u.x*.30))*.62 + noise(vec2(u.x*.7 - u.y, u.z*2.0 + u.x*.6))*.38;
      float l = dot(n, SUN)*.34 + n.y*.24 + .205 + J + (brush-.5)*1.25; if (paint) l += .16; if (lit || abs(k.g-.604) < .004) l = 9.; vec3 c = l < .36 ? K*vec3(.41,.45,.55) : l < .56 ? K*vec3(.63,.66,.73) : min(vec3(1.), K*vec3(1.06,1.04,1.0)+.02); o = vec4(mix(haze(c, t*.6, d), vec3(1.), H), .5); }`],
  // 연기·불·물보라 덩어리: 둥근 공처럼 빛을 받고 서로 겹쳐 뭉게뭉게 이어진다. b = [색 줄, 무늬, 밝기, 옅어진 만큼]
  blob: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; ${FACE} out vec2 v; flat out vec4 k, s; void main(){ v = q*2.3; k = b; s = a; gl_Position = M*vec4(a.xyz + (R*v.x + U*v.y)*a.w, 1.); }`,
    `${HEAD} in vec2 v; flat in vec4 k, s; ${FACE} ${table('P', Object.values(RAMPS).flat())} out vec4 o; ${DEPTH}
    void main(){ float an = atan(v.y, v.x), r = length(v)*(1.10 + (noise(vec2(cos(an),sin(an))*2.1 + k.y) - .5)*.42); if (r > 1. || bayer(gl_FragCoord.xy) < k.w) discard; vec3 n = vec3(v, sqrt(max(0., 1.-r*r))); n.xy += (vec2(noise(v*2.6 + k.y), noise(v*2.6 + k.y + 31.)) - .5)*1.1; n = normalize(n);
      vec3 w = R*n.x + U*n.y - D*n.z, p = s.xyz + (R*v.x + U*v.y)*s.w - D*n.z*s.w*.7; int g = int(k.x); float l = g == ${RAMP.fire} || g == ${RAMP.glow} ? pow(max(n.z,0.), .8) : dot(w, normalize(SUN + U*.35))*.42 + .56; vec3 d = p - E; o = vec4(haze(P[g*5 + int(clamp(floor(l*5.2 + k.z + (bayer(gl_FragCoord.xy)-.5)*.75), 0., 4.))], length(d)*.7, d), 1.); gl_FragDepth = deep(p); }`],
  // 폭발: 흰 심 → 노랑 → 주황 → 소용돌이치는 빨강의 납작한 동그라미. b = [나이 0~1, 무늬]
  blast: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec2 b; ${FACE} out vec2 v; flat out vec2 k; flat out vec4 s; void main(){ v = q*2.5; k = b; s = a; gl_Position = M*vec4(a.xyz + (R*v.x + U*v.y)*a.w, 1.); }`,
    `${HEAD} in vec2 v; flat in vec2 k; flat in vec4 s; ${FACE} out vec4 o; ${DEPTH} vec2 turn(float a){ return vec2(cos(a), sin(a)); }
    void main(){ float g = 1. - pow(1.-min(1., k.x*1.6), 3.), die = smoothstep(.5, 1., k.x); float red = 9., org = 9., arc = 9.; for (int i = 0; i < 9; i++) { float a = float(i)*.698 + k.y, z = .8 + .4*hash(ivec2(i, int(k.y*97.))); vec2 c = turn(a + k.x*.9)*.44*g; float x = length(v-c)/(.49*g*z); red = min(red, x); if (length(v) > (.60 + .16*z)*g) arc = min(arc, abs(length(v - turn(a + 1.1 - k.x*.8)*.40*g)/(.50*g*z) - .93)); org = min(org, length(v - turn(a + .35 + k.x*1.5)*.34*g)/(.50*g*z)); }
      if (red > 1. && org > 1.) discard; if (bayer(gl_FragCoord.xy) < die*1.1) discard; vec2 h = vec2(.10,-.07)*g; float y = length(v - h*.6)/(.46*g*(1.-die)), w = length(v-h)/(.23*g*(1.-smoothstep(.35,.7,k.x)) + 1e-4);
      vec3 c = w < 1. ? vec3(1.,.99,.95) : y < 1. ? vec3(1.,.835,.40) : org < 1. && arc > .035 ? vec3(.945,.545,.165) : vec3(.875,.35,.20); if (die > .0) c = mix(c, y < 1. ? vec3(.95,.55,.2) : vec3(.55,.2,.24), die*.8); vec3 p = s.xyz - D*s.w*.45; o = vec4(c, 1.); gl_FragDepth = deep(p); }`],
  // 제트 불꽃: 두 끝(a = 분사구와 굵기, b = 끝)을 잇는 물방울 모양. 끝은 점으로 흩어진다
  flame: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; uniform mat4 M; uniform vec2 S; flat out vec2 A, B; flat out vec3 k; void main(){ vec4 p = M*vec4(a.xyz,1.), r = M*vec4(b.xyz,1.); if (p.w < 1. || r.w < 1.) { gl_Position = vec4(2.,2.,2.,1.); return; } A = (p.xy/p.w*.5+.5)*S; B = (r.xy/r.w*.5+.5)*S; float w = max(1., a.w*b.w*S.y*.62/p.w); vec2 u = B - A; if (length(u) < w*1.4) { u = (length(u) < .01 ? vec2(0.,-1.) : normalize(u))*w*1.4; B = A + u; } vec2 x = normalize(u), y = vec2(-x.y,x.x); k = vec3(w, p.z/p.w, r.z/r.w); vec2 z = mix(A - x*w*1.2, B + x*2., q.x+.5) + y*q.y*w*2.4; gl_Position = vec4(z/S*2.-1., 0., 1.); }`,
    `${HEAD} flat in vec2 A, B; flat in vec3 k; out vec4 o; void main(){ vec2 a = gl_FragCoord.xy - A, b = B - A; float t = clamp(dot(a,b)/dot(b,b), 0., 1.), r = k.x*(.78 + .32*sin(min(t*3.4,1.571)))*mix(1., .10, pow(t, 1.6)), d = length(a - b*t)/r; if (d > 1.05 || bayer(gl_FragCoord.xy) < (t-.50)*2.0) discard; float h = d*.85 + t*.75; o = vec4(h < .62 ? vec3(1.,1.,.96) : h < .82 ? vec3(1.,.90,.52) : h < .98 ? vec3(1.,.74,.30) : vec3(.95,.50,.17), 1.); gl_FragDepth = clamp(mix(k.y,k.z,t)*.5+.5 - .00002, 0., 1.); }`],
  // 가는 줄: 날개 끝의 흰 줄, 총알, 불티
// 총알: 늘 맨 위에. b = 빛깔 (skies에서는 안 쓰고 strike가 쓴다)
  orb: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; ${FACE} out vec2 v; flat out vec4 k; void main(){ v = q*2.2; k = b; gl_Position = M*vec4(a.xyz + (R*v.x + U*v.y)*a.w, 1.); }`, `${HEAD} in vec2 v; flat in vec4 k; out vec4 o; void main(){ float r = length(v); if (r > 1.) discard; o = vec4(r < .44 ? vec3(1.) : r < .76 ? k.rgb : r < .90 ? k.rgb*.55 : vec3(.10,.05,.16), 1.); }`],
  // 이펙트 그림 한 장: a = 자리와 도는 각, b = 가운데에서 왼쪽 위까지, c = 너비·높이, d = 그림에서의 자리
  sprite: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 d; ${FACE} uniform vec2 W; out vec2 v; void main(){ vec2 e = q + .5; vec2 w = b.xy + vec2(e.x*b.z, -e.y*b.w); float s = sin(a.w), c = cos(a.w); w = vec2(w.x*c - w.y*s, w.x*s + w.y*c); v = (d.xy + e*d.zw)/W; gl_Position = M*vec4(a.xyz + R*w.x + U*w.y, 1.); }`, `${HEAD} in vec2 v; uniform sampler2D T; out vec4 o; void main(){ vec4 c = texture(T, v); if (c.a < .45) discard; o = vec4(c.rgb, 1.); }`],
  line: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 c; uniform mat4 M; uniform vec2 S; flat out vec4 k; void main(){ k = c; vec4 p = M*vec4(a.xyz,1.), r = M*vec4(b.xyz,1.); if (p.w < 1. && r.w < 1.) { gl_Position = vec4(2.,2.,2.,1.); return; } if (p.w < 1.) p = mix(r, p, (r.w-1.)/(r.w-p.w)); if (r.w < 1.) r = mix(p, r, (p.w-1.)/(p.w-r.w)); vec2 u = (r.xy/r.w - p.xy/p.w)*S; u = length(u) < 1e-4 ? vec2(1.,0.) : normalize(u); vec4 z = q.x < 0. ? p : r; float w = max(2.3, (q.x < 0. ? a.w : b.w)*S.y*1.6/z.w); gl_Position = z + vec4((vec2(-u.y,u.x)*q.y*w + u*q.x*max(.8, c.w > 1. ? w : .8))/S*2.*z.w*.5, 0., 0.); }`, `${HEAD} flat in vec4 k; out vec4 o; void main(){ o = vec4(k.rgb, 1.); }`],
  // 충격 고리: a = 자리와 반지름, b = 누운 방향과 두께, c = 색과 [1보다 크면 점으로 비치는 고리, 아니면 진하기]
  ring: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 c; uniform mat4 M; out vec2 v; flat out vec4 k; flat out float t; void main(){ vec3 n = normalize(b.xyz); vec3 x = normalize(cross(n, abs(n.y) > .9 ? vec3(1,0,0) : vec3(0,1,0))), y = cross(n, x); v = q*2.2; k = c; t = b.w; gl_Position = M*vec4(a.xyz + (x*v.x + y*v.y)*a.w, 1.); }`,
    `${HEAD} in vec2 v; flat in vec4 k; flat in float t; out vec4 o; void main(){ float r = length(v); float e = atan(v.y,v.x); r += (noise(vec2(e*4., 3.)) - .5)*.022; if (r > 1. || r < 1.-t) discard; float see = k.a; if (see > 1.) { see -= 1.; ivec2 p = ivec2(gl_FragCoord.xy); if (((p.x + p.y) & 1) == 0) discard; } if (bayer(gl_FragCoord.xy) > see*1.1) discard; float x = abs((1.-r)/t*2.-1.); o = vec4(x < .6 ? k.rgb : k.rgb*vec3(.95,.82,.65), 1.); }`],
  // 마무리: 비행기 둘레와 겹친 곳에 검은 테두리를 두르고 크게 늘린다
  // 배경만 흐리게: 한 방향씩 두 번. G = 한 번에 번지는 쪽과 폭(점)
  soft: [FULL, `${HEAD} uniform sampler2D A; uniform vec2 G; out vec4 o; void main(){ vec2 z = vec2(textureSize(A, 0)), p = gl_FragCoord.xy/z, g = G/z; o = vec4(texture(A, p).rgb*.227 + (texture(A, p + g*.692).rgb + texture(A, p - g*.692).rgb)*.3162 + (texture(A, p + g*1.615).rgb + texture(A, p - g*1.615).rgb)*.0703, 1.); }`],
  finish: [FULL, `${HEAD} uniform sampler2D A, B; uniform vec2 Z; uniform float S, N; out vec4 o; float far(ivec2 p){ return Z.y/(Z.x - (texelFetch(B, p, 0).r*2.-1.)); }
    void main(){ ivec2 p = ivec2(gl_FragCoord.xy/S), m = textureSize(A,0) - 1; vec4 c = texelFetch(A, p, 0); float z = far(p); bool edge = false; for (int i = 0; i < 4; i++) { ivec2 w = ivec2[4](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1))[i], q = clamp(p + w, ivec2(0), m), r = clamp(p - w, ivec2(0), m); if (texelFetch(A, q, 0).a < .75) { float n = far(q); if ((c.a > .75 || n < N) && z - n - (c.a < .75 && texelFetch(A, r, 0).a < .75 ? max(0., far(r) - z)*1.6 : 0.) > max(c.a < .75 ? 1.3 : .9, n*.012)) edge = true; /* 스쳐 보이는 판은 뒤쪽도 같은 기울기로 멀어지므로 그만큼 빼야 윗면이 통째로 까매지지 않는다 */ } } o = vec4(edge ? vec3(.085,.07,.145) : c.rgb, 1.); }`],
};
