// WebGL2 준비물: 셰이더(노을빛 도트풍)와 버퍼. 그림풍은 색 몇 개로 나누고 점묘(4×4)로 이어 붙이는 방식. 다른 라이브러리 없음. 지역마다의 색은 region.js
import { glslTable, CELL, SIZE } from './region.js?v=ad8ddc6f';
export const RAMPS = {
  red: ['#4a1f45', '#83294a', '#bf3b43', '#e8603f', '#ff8f57'], orange: ['#5b2747', '#a03d38', '#db6f2d', '#f59d38', '#ffcb62'], yellow: ['#6a3f45', '#a96c35', '#dba038', '#f5cb52', '#ffe98e'], green: ['#1f3048', '#28484c', '#41694a', '#6f8c49', '#a9b45b'],
  stone: ['#352f55', '#574f74', '#85789a', '#b9a5ac', '#f0d6bd'], fire: ['#d2483f', '#f08a3c', '#ffc85a', '#ffeaa6', '#fffbe9'], smoke: ['#7d6a9c', '#a78fb0', '#d3bcc6', '#f3e4d6', '#fffaf0'], magic: ['#4b1f7d', '#8a3fd0', '#c67bff', '#ecc4ff', '#ffffff'],
  pine: ['#1b3344', '#24505a', '#357068', '#5a9478', '#9cc4a0'], frost: ['#7f9ac8', '#a4c0e4', '#c8dcf4', '#ebf4ff', '#ffffff'], sand: ['#8a5c44', '#b0794a', '#d29c5c', '#eec07c', '#ffe6ac'], cactus: ['#24443a', '#33684a', '#4e8c4e', '#7cae5a', '#b6d47a'],
  cliff: ['#3c3448', '#584c54', '#7c6c64', '#a8947c', '#d6c49c'], willow: ['#20424a', '#2f6656', '#4c8c5c', '#7cb068', '#bcd880'], pink: ['#7a3a6a', '#b85a90', '#ec8ab4', '#ffbcd4', '#fff0f6'], bone: ['#5a5464', '#8c8488', '#c0b8a8', '#e8e0c8', '#fffcec'], moss: ['#1c2c2c', '#2c4634', '#446c3c', '#6c9a4c', '#a8d070'],
  foe: ['#5a0f3c', '#b0205a', '#ff4a6a', '#ff9a8a', '#fff0e0'], dark: ['#120a24', '#241440', '#3a2260', '#5a3a86', '#8a6ab8'],
};
export const RAMP = Object.fromEntries(Object.keys(RAMPS).map((k, i) => [k, i]));
const rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
export function rampPixels() { const rows = Object.values(RAMPS); const d = new Uint8Array(8 * rows.length * 4); rows.forEach((r, y) => { for (let x = 0; x < 8; x++) d.set([...rgb(r[Math.min(r.length - 1, Math.floor((x / 8) * r.length))]), 255], (y * 8 + x) * 4); }); return { d, w: 8, h: rows.length }; }

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
const vec3 SUN = normalize(vec3(-.5, .62, -.6));
float bayer(vec2 p){ ivec2 q = ivec2(p) & 3; int a[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(a[q.y*4+q.x]) + .5) / 16.; }
float hash(ivec2 p){ uint h = uint(p.x)*374761393u ^ uint(p.y)*668265263u; h = (h ^ (h>>13u))*1274126177u; return float((h ^ (h>>16u)) & 4095u) / 4096.; }
float noise(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+ivec2(1,0)),f.x), mix(hash(i+ivec2(0,1)),hash(i+ivec2(1,1)),f.x), f.y); }
uniform float HL; // 언덕의 높낮이
float land(vec2 p){ return HL*(13.*sin(p.x/173.+1.3)*cos(p.y/211.) + 8.*sin((p.x+p.y)/97.) + 4.*sin(p.x/53.-p.y/71.+2.)); }
uniform vec4 HZ; uniform vec2 HF; // 안개: 색과 진하기, 시작과 끝
vec3 haze(vec3 c, float d, vec2 px){ float k = smoothstep(HF.x, HF.y, d); k = floor(k*5. + bayer(px)) / 5.; return mix(c, HZ.rgb, clamp(k,0.,1.)*HZ.a); }
`;
export const SHADERS = {
  sky: [`${HEAD} out vec2 v; void main(){ v = vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1.; gl_Position = vec4(v, .9999, 1.); }`, `${HEAD} in vec2 v; uniform vec3 R,U,D; uniform vec2 F, SU; uniform float T; uniform vec3 K[7]; uniform vec3 A[11]; uniform vec3 B[5]; uniform int I; out vec4 o; // K = 하늘 7단계, A = 구름·해·산, SU = 해의 높이와 크기, I = 실내(1 성, 2 던전)와 그 벽 B
    vec3 stepc(float t, vec2 px){ int i = int(clamp(floor(t*7. + (bayer(px)-.5)*1.), 0., 6.)); return K[i]; }
    vec3 room(float az, float e, vec2 px){ float n = I == 1 ? 22. : 30.; float u = fract(az*n/6.2832); float id = floor(az*n/6.2832); float top = .62; vec3 c = B[0]; float x = abs(u-.5);
      if (e > top) { float ribs = abs(fract(az*n/6.2832)-.5); return mix(B[4], B[1], ribs > .42 ? .8 : bayer(px)*.35); }
      float bx = u*8.; float by = e*(I == 1 ? 46. : 60.); bx += mod(floor(by),2.)*.5; if (fract(by) < .13 || fract(bx) < .07) c = B[1]; else c = mix(c, B[1], noise(vec2(floor(bx)+id*9., floor(by)))*.45);
      if (x > .40) c = mix(B[0], vec3(1.), .10)*(x > .455 ? .72 : 1.); // 기둥
      if (I == 1) { float h = e/.36; bool arch = x < .17 && e > .07 && e < .40 - x*x*2.6; if (arch) { c = mix(B[2], B[3], smoothstep(.0,.9, h*.55 + noise(vec2(u*30.+id, e*60.))*.5)); if (abs(x-.0) < .012 || fract(e*11.) < .10) c = B[1]; c += .10*step(.5,bayer(px)); } else if (x < .20 && e > .05 && e < .43 - x*x*2.4) c = B[1]*.8; if (e > .52 && e < .56) c = vec3(.62,.44,.20); }
      else { bool arch = x < .2 && e < .26 - x*x*2.; if (arch) { c = B[2]; if (fract(u*24.) < .3 && mod(id,3.) > 0.) c = B[1]*1.3; } float q = length(vec2((u-.0)*1.0 - (u > .5 ? 1. : 0.), (e-.2)*2.6)); float f = .8 + .2*sin(T*9.+id*3.) ; if (mod(id,2.) < 1.) { c += B[3]*max(0.,.34-q)*1.5*f; if (q < .035*f + .01) c = mix(B[3], vec3(1.,.95,.7), .6); } }
      return c*(.55 + .45*smoothstep(0.,.18,e)); }
    void main(){ vec3 d = normalize(D + R*v.x/F.x + U*v.y/F.y); vec2 px = gl_FragCoord.xy; float az = atan(d.x, -d.z); float e = asin(clamp(d.y,-1.,1.)); if (I > 0) { o = vec4(room(az, e, px), 1.); return; } vec3 c = stepc(e*1.7, px);
      float st = noise(vec2(az*2.2 + e*5. + T*.004, e*38. - az*6.)); if (e > .04 && st + (bayer(px)-.5)*.16 > .66) c = mix(c, A[0], .55);
      float cl = noise(vec2(az*4.+T*.006, e*11.))*.65 + noise(vec2(az*11., e*26.))*.35; float band = smoothstep(.06,.16,e)*(1.-smoothstep(.34,.6,e)); if (cl*band + (bayer(px)-.5)*.05 > .53) c = cl > .66 ? A[2] : A[1];
      float sd = length(vec2(az+.42, e-SU.x)); if (sd < SU.y) c = e > SU.x-.045 ? A[3] : A[4]; else if (sd < SU.y + .035 + bayer(px)*.05) c = A[5];
      float h1 = .05 + .075*noise(vec2(az*3.+7.,1.)) + .03*noise(vec2(az*13.,4.)); float h2 = .012 + .05*noise(vec2(az*5.+3.,9.)) + .02*noise(vec2(az*24.,6.));
      if (e < h1) c = noise(vec2(az*40., e*120.)) + (h1-e)*3. > .62 ? A[7] : A[6];
      if (e < h2) { float n = noise(vec2(az*70., e*150.)); c = n > .62 ? A[8] : n > .3 ? A[9] : A[10]; }
      o = vec4(c, 1.); }`],
  land: [`${HEAD} layout(location=0) in vec2 g; uniform mat4 M; uniform vec2 C; out vec3 w; void main(){ vec2 p = floor(C/14.)*14. + 14.*g + .0157*g*g*g; w = vec3(p.x, land(p), p.y); gl_Position = M*vec4(w,1.); }`, `${HEAD} ${glslTable()}
    in vec3 w; uniform vec3 E; uniform vec2 O; uniform float T; uniform sampler2D G, W; out vec4 o; // W = 땅의 지도 (region.js의 Field)
    vec4 cell(vec2 c){ ivec2 q = ivec2(mod(c, ${SIZE}.)); return texelFetch(W, q, 0); }
    vec2 depthAt(vec2 p){ vec2 c = p/${CELL}. - .5; vec2 i = floor(c), f = c - i; vec2 a = cell(i).ga, b = cell(i+vec2(1,0)).ga, d = cell(i+vec2(0,1)).ga, e = cell(i+vec2(1,1)).ga; return mix(mix(a,b,f.x), mix(d,e,f.x), f.y)*2. - 1.; } // 느려지는 곳·경계까지 (안쪽이 +)
    vec3 pool(int k, float s, vec2 px, vec2 p, float b){ float t = k == 3 || k == 4 || k == 5 ? 0. : T; float n = noise(px/9. + vec2(t*.5, t*.2)) + noise(px/4.3 - vec2(t*.3, 0.))*.5; vec3 c = s < .09 ? PT[k*4] : s + (b-.5)*.18 > .62 ? PT[k*4+2] : PT[k*4+1];
      if (k == 1) { float r = fract(s*3.2 + T*.16); if (r < .16) c = PT[k*4+3]; } else if (k == 4 || k == 5) { float q = noise(px/3.2); c = q > .66 ? PT[k*4+3] : q > .36 ? PT[k*4+1] : PT[k*4+2]; if (s < .09) c = PT[k*4]; } // 부서진 돌
      else if (k == 3) { float q = noise(px*vec2(.09,.35) + 3.); if (q > .74 || abs(noise(px/11.)-.5) < .018) c = PT[k*4+3]; } else { if (n > 1.12) c = PT[k*4+3]; if (s > .09 && s < .16 && n > .7) c = PT[k*4+3]; } return c; }
    void main(){ vec2 p = floor(w.xz/2.)*2.; vec2 px = p/2.; float dist = distance(w,E); vec2 fp = gl_FragCoord.xy; float far = smoothstep(260.,900.,dist); float b = mix(bayer(px), bayer(fp), step(.4,far)); bool known = dist < ${(CELL * SIZE / 2 - 90).toFixed(1)};
      vec2 warp = p + (vec2(noise(px/5.), noise(px/5.+31.))-.5)*10.; int g = int(cell(floor(warp/${CELL}.)).r*255. + .5); if (g > 6) g = 0; vec2 inn = known ? depthAt(warp) : vec2(-1.); bool tiled = g > 4;
      vec3 n = normalize(vec3(land(p-vec2(3,0))-land(p+vec2(3,0)), 6., land(p-vec2(0,3))-land(p+vec2(0,3)))); float h = noise(p/156.)*.75 + noise(p/68.+9.)*.25; float h2 = noise((p-vec2(18,16))/156.)*.75 + noise((p-vec2(18,16))/68.+9.)*.25;
      float blade = (noise(vec2(px.x/3.2, px.y/1.7))-.5)*(1.-far); float t = .5 + (dot(n,SUN)-.62)*1.5 + (h-.5)*.36 + (h-h2)*1.1 + blade*.15;
      if (g == 1) t += .10*sin(p.y/7. + noise(p/40.)*9. + p.x/60.)*(1.-far); // 모래 물결
      if (g == 3) t += .16; if (g == 4) t += (noise(px/7.)-.5)*.34;
      vec3 c;
      if (tiled) { vec2 q = g == 5 ? p/32. : vec2(p.x/44. + mod(floor(p.y/30.),2.)*.5, p.y/30.); vec2 f = fract(q); float id = hash(ivec2(floor(q))); vec2 edge = vec2(2.)/(g == 5 ? vec2(32.) : vec2(44.,30.)); t = .42 + id*.22 + (h-.5)*.3 + (noise(px/6.)-.5)*.12; if (g == 5) t += mod(floor(q.x)+floor(q.y),2.)*.16; bool line = f.x < edge.x || f.y < edge.y; bool lit = f.x < edge.x*2. || f.y < edge.y*2.; int i = int(clamp(floor(t*6. + (b-.5)*.5),1.,5.)); if (line && far < .7) i = 0; else if (lit && far < .4) i = min(5,i+1); c = GR[g*6+i];
        if (g == 5) { float x = mod(p.x, 512.); if (x > 188. && x < 292.) { float y = mod(p.y,64.) - 32.; float m = abs(x-240.) + abs(y); c = x < 192. || x > 288. ? vec3(.12,.06,.10) : (x > 196. && x < 200.) || (x > 280. && x < 284.) || (m < 15. && m > 10.) || m < 4. ? vec3(.84,.64,.28) : x > 208. && x < 272. ? vec3(.62,.17,.23) : vec3(.50,.12,.18); c *= .9 + noise(px/2.)*.16; } }
        else { vec2 gr = mod(p - vec2(96.,64.), 256.); if (gr.x < 64. && gr.y < 64. && hash(ivec2(floor((p-vec2(96.,64.))/256.))) > .55) c = gr.x < 5. || gr.y < 5. || gr.x > 59. || gr.y > 59. ? GR[g*6+4] : mod(gr.x-12.,12.) < 4. ? GR[g*6+5] : vec3(.04,.05,.09); } }
      else { int i = int(clamp(floor(t*6.+(b-.5)*.6),0.,5.)); c = GR[g*6+i]; }
      float mu = MU[g]; float m = noise(px/40.+40.) + noise(px/6.5)*.26*(1.-far*.7) - .06; if (m > mu && (m > mu+.06 || b < (m-mu)*14.)) { float l = noise(px/2.2+5.)*.8 + (h-h2)*1.5 + .1; bool r = noise(px/90.+3.) > .5; int q = l > .62 ? 0 : l > .3 ? 1 : 2; c = LT[g*6 + (r ? 0 : 3) + q]; }
      if (g == 3 && far < .8 && hash(ivec2(px)) > .994 && sin(T*3. + p.x) > .5) c = vec3(1.);
      if (inn.x > 0. && known) c = pool(g, inn.x, px, p, b); else if (inn.x > -.11 && known) c = PT[g*4];
      if (inn.y > -.12 && known) { bool bush = cell(floor(warp/${CELL}.)).b > .5; if (!bush) c = inn.y > 0. ? pool(2, inn.y, px, p, b) : PT[8]; else if (inn.y > 0.) { float l = noise(px/3.) + noise(px/7.)*.6; c = l > 1. ? vec3(.44,.62,.32) : l > .7 ? vec3(.28,.46,.28) : vec3(.17,.31,.25); } }
      if (HL > .5) { float cloud = noise((p - vec2(T*9.,0.))/210.)*.7 + noise((p - vec2(T*9.,0.))/70.)*.3; if (cloud > .60 && (cloud > .68 || b > .5)) c = mix(c, vec3(.21,.15,.38), .27); }
      vec2 uv = (p + 1. - O)/1024.; if (all(greaterThan(uv,vec2(.002))) && all(lessThan(uv,vec2(.998)))) { vec4 q = texture(G, uv); if (q.a > .01) { if (q.r < .24 && q.b > q.r*1.55 && q.b < .42) c *= mix(vec3(1.), vec3(.56,.54,.76), min(1., floor(pow(q.a, .62)*6.7 + .5)/6.)); else c = mix(c, floor(q.rgb*8. + .5)/8., min(1., floor(pow(q.a, .8)*10. + .5)/10.)); } } // 그림자·빛·공격 자리 모두 점박이가 되지 않게 고르게 섞는다 (사용자 의견 2026-12-28 "바닥에 점점은 왜있는거야?")
      o = vec4(haze(c, dist, fp), 1.); }`],
  blob: [`${HEAD} layout(location=0) in vec3 s; layout(location=1) in vec4 a; layout(location=2) in vec4 b; uniform mat4 M; out vec3 n; out vec3 w; flat out vec4 k; void main(){ // a = 자리와 반지름, b = 색 줄·씨앗·흐려짐·납작함
      float d = 1. + (noise(s.xy*2.6 + b.y) + noise(s.zy*2.9 + b.y*1.7) - 1.)*.34; w = a.xyz + s*vec3(1.,b.w,1.)*a.w*d; n = normalize(s*vec3(1.,1./b.w,1.)); k = b; gl_Position = M*vec4(w,1.); }`, `${HEAD} in vec3 n; in vec3 w; flat in vec4 k; uniform vec3 E; uniform sampler2D P; uniform vec4 H; uniform float RH; out vec4 o; void main(){ vec2 px = gl_FragCoord.xy; float b = bayer(px); float dist = distance(w,E); if (b < max(k.z, 1.-(dist-34.)/70.)) discard; // 눈앞의 것은 성글게
     
      if (H.z > 0. && dist < H.w) { float q = length((px-H.xy))/H.z; if (q < 1. && b > q*q*.9) discard; } // 나를 가리는 나무는 비쳐 보이게
      float leaf = noise(w.xy*.42 + k.y) + noise(w.zy*.47 + k.y) - 1.; float t = .40 + dot(normalize(n),SUN)*.42 + leaf*.26*smoothstep(900.,200.,dist); if (int(k.x) == 5) t = .62 + dot(normalize(n), normalize(E-w))*.35; float i = clamp(floor(t*8. + (b-.5)*1.1),0.,7.);
      o = vec4(haze(texelFetch(P, ivec2(int(i), int(k.x)), 0).rgb, dist, px), 1.); }`],
  box: [`${HEAD} layout(location=0) in vec3 p; layout(location=1) in vec3 c; layout(location=2) in vec4 nl; uniform mat4 M; uniform vec2 Z; uniform float V; out vec3 v; out vec4 n; out vec3 q; void main(){ v = c; n = nl; q = p; gl_Position = M*vec4(p,1.); float w = max(gl_Position.w - V, 3.2); gl_Position.z = (Z.x + Z.y/w)*gl_Position.w; }`, `${HEAD} in vec3 v; in vec4 n; in vec3 q; uniform vec3 E; uniform vec4 H; uniform float FA; out vec4 o; void main(){ float dist = distance(q,E); vec2 px = gl_FragCoord.xy; float b = bayer(px); if (FA > .5) { if (b < 1.-(dist-34.)/70.) discard; if (H.z > 0. && dist < H.w) { float z = length((px-H.xy))/H.z; if (z < 1. && b > z*z*.9) discard; } } float l = dot(normalize(n.xyz),SUN); l = floor((l*.5+.5)*4. + (bayer(gl_FragCoord.xy)-.5)*.7)/4.; vec3 c = v*mix(vec3(.62,.52,.76), vec3(1.16,1.06,.92), clamp(l,0.,1.)); c = mix(c, v, n.w); o = vec4(FA > .5 ? haze(c, dist, px) : c, 1.); }`],
  // 이펙트: 겹쳐 비치게. d = 곧게 뻗은 쪽(있으면 그 방향으로 놓고 카메라 쪽으로 돌린다)
  fx: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 r; layout(location=3) in vec4 b; layout(location=4) in vec4 d; uniform mat4 M; uniform vec3 R, U, E; uniform vec2 Z, S, S2; uniform float V; out vec2 t; flat out float k; flat out float g; void main(){ g = a.w; vec3 X = R, Y = U; if (d.w > .5) { X = d.xyz; Y = normalize(cross(normalize(E - a.xyz), X)); if (dot(Y,U) < 0.) Y = -Y; }
      gl_Position = M*vec4(a.xyz + X*q.x*b.x + Y*q.y*b.y, 1.); float w = max(gl_Position.w - V, 3.2); gl_Position.z = (Z.x + Z.y/w)*gl_Position.w; t = (r.xy + vec2(q.x+.5, .5-q.y)*r.zw)/(a.w > .5 ? S2 : S); k = b.z; }`, `${HEAD} in vec2 t; flat in float k; flat in float g; uniform sampler2D A, B; out vec4 o; void main(){ vec4 c = g > .5 ? texture(B,t) : texture(A,t); if (c.a < .02) discard; o = vec4(c.rgb*c.a*k, c.a*k*.92); }`],
  figure: [`${HEAD} layout(location=0) in vec3 p; layout(location=1) in vec3 c; layout(location=2) in vec4 nl; uniform mat4 M; uniform mat4 F; uniform vec2 S[7]; uniform int K; uniform vec2 Z; uniform float V; out vec3 v; out vec3 n; void main(){ // F = 발밑의 틀, S = 조각마다의 각도와 축 높이, K = 이 조각만(-1이면 모두)
      int k = int(nl.w); float a = S[k].x, h = S[k].y; float cs = cos(a), sn = sin(a); vec3 q = vec3(p.x, (p.y-h)*cs - p.z*sn + h, (p.y-h)*sn + p.z*cs); n = mat3(F)*vec3(nl.x, nl.y*cs - nl.z*sn, nl.y*sn + nl.z*cs); v = c;
      gl_Position = K >= 0 && K != k ? vec4(2.,2.,2.,1.) : M*(F*vec4(q,1.)); float w = max(gl_Position.w - V, 3.2); if (K < 0 || K == k) gl_Position.z = (Z.x + Z.y/w)*gl_Position.w; }`, `${HEAD} in vec3 v; in vec3 n; uniform vec3 D; uniform float W, P, L, G; out vec4 o; void main(){ // 원래 그림의 색이 살아 있게 빛은 약하게. P = 몬스터: 앞을 볼 때는 그림과 똑같은 색
      if (P > .5) { o = vec4(mix(v*mix(vec3(.55,.5,.68), vec3(1.), smoothstep(-.1,.7,dot(normalize(n),-D))), vec3(1.), W), 1.); return; }
      float l = smoothstep(-.35,.75,dot(normalize(n), normalize(SUN*.7 - D))); l = mix(l, l < .34 ? .55 : l < .72 ? .8 : .95, L); vec3 c = pow(v, vec3(.9))*mix(vec3(.60,.54,.72), vec3(1.12,1.07,.98), l); o = vec4(mix(c, vec3(1.), W), 1. - G*.25); } // L = 그림처럼 납작한 빛(3단계), G = 안 맞는 동안의 하얀 테두리`],
  copy: [`${HEAD} void main(){ gl_Position = vec4(vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1., 0., 1.); }`, `${HEAD} uniform sampler2D A, B; uniform float S; out vec4 o; void main(){ ivec2 p = ivec2(gl_FragCoord.xy/S); o = texelFetch(A,p,0); gl_FragDepth = texelFetch(B,p,0).r; }`],
  // 캐릭터를 도트 그림처럼: 따로 그린 것을 칸(D)마다 한 색으로 모으고, 밝기를 몇 단계로 나누고, 둘레에 어두운 테두리 한 칸
  pixel: [`${HEAD} void main(){ gl_Position = vec4(vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1., 0., 1.); }`, `${HEAD} uniform sampler2D A, B; uniform float D, T; out vec4 o; bool lit = false;
    vec4 cell(vec2 b, out float z){ vec4 s = vec4(0.); z = 1.; ivec2 m = textureSize(A,0) - 1; for (int i = 0; i < 4; i++) { ivec2 p = ivec2((b + vec2(.25 + .5*float(i&1), .25 + .5*float(i>>1)))*D); if (p.x < 0 || p.y < 0 || p.x > m.x || p.y > m.y) continue; vec4 c = texelFetch(A,p,0); if (c.a > .5) { if (c.a < .9) lit = true; s += vec4(c.rgb,1.); z = min(z, texelFetch(B,p,0).r); } } return s; }
    void main(){ vec2 b = floor(gl_FragCoord.xy/D); float z; vec4 c = cell(b,z); lit = false; if (c.a >= 2.) { vec3 k = c.rgb/c.a; float l = max(max(k.r,k.g),k.b); k *= (floor(l*8. + .5)/8.)/max(l,.01); o = vec4(mix(vec3(dot(k,vec3(.3,.59,.11))), k, 1.12), 1.); gl_FragDepth = z; return; }
      float n = 1.; for (int i = 0; i < 4; i++) { float q; vec4 e = cell(b + vec2(i==0?1:i==1?-1:0, i==2?1:i==3?-1:0), q); if (e.a >= 2.) n = min(n,q); } if (n < 1.) { o = lit ? vec4(1.) : vec4(.10,.06,.13,1.); gl_FragDepth = n; return; }
      float a = 0.; float K = D < 2. ? 2. : 1.; for (int r = 4; r >= 2; r--) { lit = false; for (int i = 0; i < 8; i++) { float t = float(i)*.7854, q; vec4 e = cell(b + floor(vec2(cos(t),sin(t))*(1. + float(r-1)*K) + .5), q); if (e.a >= 2. && lit) { a = max(a, r == 2 ? .8 : r == 3 ? .5 : .25); n = min(n,q); } } } if (a <= 0.) discard; o = vec4(1.,1.,.94,a*(.62 + .38*sin(T*7.))); gl_FragDepth = n; }`],
  sprite: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 r; layout(location=3) in vec4 b; uniform mat4 M; uniform vec3 R, U; uniform vec2 Z; uniform float V; uniform vec2 S; out vec2 t; flat out vec2 k; void main(){ // a = 자리·돌림, r = 그림 자리(점), b = 너비(뒤집으면 음수)·높이·하양·진하기
      float c = cos(a.w), s = sin(a.w); vec2 e = q*b.xy; vec2 f = vec2(e.x*c - e.y*s, e.x*s + e.y*c); gl_Position = M*vec4(a.xyz + R*f.x + U*f.y, 1.); float w = max(gl_Position.w - V, 3.2); gl_Position.z = (Z.x + Z.y/w)*gl_Position.w; t = (r.xy + vec2(q.x+.5, .5-q.y)*r.zw)/S; k = b.zw; }`, `${HEAD} in vec2 t; flat in vec2 k; uniform sampler2D A; out vec4 o; void main(){ vec4 c = texture(A,t); if (c.a < .4 || k.y < .02) discard; o = vec4(mix(c.rgb, vec3(1.), k.x), k.y); }`],
};
export function program(gl, [vs, fs]) {
  const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); } return { p, u };
}
/** 모양 하나(base)를 여러 개 찍는 묶음. sizes = 하나마다의 숫자 묶음들(4개씩) */
export function batch(gl, { base, dim, index, inst = 0 }) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, base, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, dim, gl.FLOAT, false, 0, 0);
  if (index) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); }
  const ib = gl.createBuffer(); if (inst) { gl.bindBuffer(gl.ARRAY_BUFFER, ib); for (let i = 0; i < inst; i++) { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, inst * 16, i * 16); gl.vertexAttribDivisor(i + 1, 1); } }
  gl.bindVertexArray(null); let n = 0; const count = index ? index.length : base.length / dim;
  return { put(list) { n = list.length / (inst * 4); gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(list), gl.DYNAMIC_DRAW); }, get size() { return n; },
    draw(mode = gl.TRIANGLES) { gl.bindVertexArray(vao); if (inst) { if (n) { if (index) gl.drawElementsInstanced(mode, count, gl.UNSIGNED_SHORT, 0, n); else gl.drawArraysInstanced(mode, 0, count, n); } } else gl.drawElements(mode, count, gl.UNSIGNED_SHORT, 0); } };
}
export function sphere(cols = 9, rows = 6) { const v = []; const i = []; for (let y = 0; y <= rows; y++) for (let x = 0; x <= cols; x++) { const a = (x / cols) * Math.PI * 2; const b = (y / rows) * Math.PI; v.push(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)); if (x < cols && y < rows) { const q = y * (cols + 1) + x; i.push(q, q + 1, q + cols + 1, q + 1, q + cols + 2, q + cols + 1); } } return { base: new Float32Array(v), dim: 3, index: new Uint16Array(i) }; }
export function grid(n = 48) { const v = []; const i = []; const w = n * 2 + 1; for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) { v.push(x, y); if (x < n && y < n) { const q = (y + n) * w + x + n; i.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); } } return { base: new Float32Array(v), dim: 2, index: new Uint16Array(i) }; }
