// 노을 비행단의 셰이더 (WebGL2, 라이브러리 없음). 땅과 바다는 점마다 빛을 쏘아 높이 지도(land.js)에 닿는 곳을 찾는다
import { TILE, TOP, TREE, CANOPY_TILE } from './land.js?v=85c81603';
import { program, batch, sphere } from '../../survivor3d/js/gl.js?v=85c81603';
export { program, batch, sphere };
const f = (n) => Number(n).toFixed(3); const col = (list) => `vec3[${list.length}](${list.map((s) => `vec3(${[1, 3, 5].map((i) => f(parseInt(s.slice(i, i + 2), 16) / 255)).join(',')})`).join(',')})`;
/** 연기·불·물기둥의 색 줄 (어두운 쪽부터) */
export const RAMPS = { fire: ['#8e2b34', '#d2483f', '#f08a3c', '#ffc85a', '#fff0b4'], smoke: ['#7d6a9c', '#a78fb0', '#d3bcc6', '#f3e4d6', '#fffaf0'], dark: ['#33244c', '#4b3a66', '#6a567f', '#8f7898', '#b89aa8'], water: ['#3f86a8', '#6cb4c8', '#a6dce0', '#e2f8f4', '#ffffff'], glow: ['#ff8a3c', '#ffb84a', '#ffe07a', '#fff4c0', '#ffffff'] };
export const RAMP = Object.fromEntries(Object.keys(RAMPS).map((k, i) => [k, i]));
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
const vec3 SUN = normalize(vec3(-.52, .5, -.69)); const float FAR = 6200.;
float bayer(vec2 p){ ivec2 q = ivec2(p) & 3; int a[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5); return (float(a[q.y*4+q.x]) + .5) / 16.; }
float hash(ivec2 p){ uint h = uint(p.x)*374761393u ^ uint(p.y)*668265263u; h = (h ^ (h>>13u))*1274126177u; return float((h ^ (h>>16u)) & 4095u) / 4096.; }
float noise(vec2 p){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+ivec2(1,0)),f.x), mix(hash(i+ivec2(0,1)),hash(i+ivec2(1,1)),f.x), f.y); }
const vec3 K[7] = ${col(['#ffe08f', '#fbc77a', '#eda883', '#cf8f93', '#a77aa0', '#7f6699', '#5f528a'])};
vec3 air(vec3 d){ float s = max(0., dot(normalize(d.xz+1e-5), normalize(SUN.xz))); return mix(vec3(.62,.49,.66), vec3(.96,.72,.52), s*s*.75); } // 먼 곳의 공기색: 해 쪽은 주황
vec3 haze(vec3 c, float t, vec3 d){ float k = smoothstep(500., FAR, t); return mix(c, air(d), floor(k*9. + .5)/9.*.92); }
`;
const FULL = `${HEAD} out vec2 v; void main(){ v = vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1.; gl_Position = vec4(v, 0., 1.); }`;
export const SHADERS = {
  world: [FULL, `${HEAD} in vec2 v; uniform vec3 E, R, U, D; uniform vec2 F, Z; uniform float T; uniform sampler2D L, C; out vec4 o; // L = 땅의 지도, C = 나무 꼭대기, Z = 깊이 계산
    const vec3 GRASS[5] = ${col(['#4a4a5e', '#5c6a5a', '#84904e', '#b4ae58', '#dccb72'])}; const vec3 ROCK[5] = ${col(['#3c3258', '#574b74', '#7a6a8c', '#a58ea0', '#d8b8ae'])}; const vec3 SAND[3] = ${col(['#a06a74', '#d09a7c', '#f0d096'])};
    const vec3 RED[5] = ${col(['#4a1f45', '#83294a', '#bf3b43', '#e8603f', '#ff8f57'])}; const vec3 ORANGE[5] = ${col(['#5b2747', '#a03d38', '#db6f2d', '#f59d38', '#ffcb62'])}; const vec3 GOLD[5] = ${col(['#6a3f45', '#a96c35', '#dba038', '#f5cb52', '#ffe98e'])}; const vec3 PINE[5] = ${col(['#1f3048', '#28484c', '#3f6650', '#64844e', '#98a45a'])};
    const vec3 SEA[6] = ${col(['#fff6e0', '#7cc8c4', '#3f9cae', '#2a6f98', '#234f86', '#1d3a70'])};
    vec4 land(vec2 p){ return textureLod(L, p/${f(TILE)}, 0.); }
    float roof(vec2 p, float l){ return textureLod(C, p/${f(CANOPY_TILE)}, l).r; }
    float top(vec2 p, float l){ vec4 a = land(p); return a.r + a.g*(.25 + .75*roof(p,l))*${f(TREE)}; }
    vec3 sky(vec3 d, vec2 px){ float az = atan(d.x, -d.z), e = asin(clamp(d.y,-1.,1.)), b = bayer(px); vec3 c = K[int(clamp(floor(max(e,0.)*7.5 + (b-.5)*.8), 0., 6.))];
      float st = noise(vec2(az*2.4 + e*5. + T*.003, e*34. - az*7.)); if (e > .06 && st > .64) c = mix(c, vec3(1.,.86,.68), .55);
      float cl = noise(vec2(az*4.+T*.004, e*12.))*.65 + noise(vec2(az*12., e*30.))*.35; float band = smoothstep(.05,.14,e)*(1.-smoothstep(.36,.62,e)); if (cl*band > .57) c = cl > .69 ? vec3(.72,.55,.68) : cl > .63 ? vec3(.58,.46,.66) : vec3(.50,.40,.62);
      vec3 s = normalize(vec3(-.6, .17, -.79)); float r = acos(clamp(dot(d,s),-1.,1.)); if (r < .085) c = d.y > s.y-.03 || fract((d.y-s.y)*70.) > .35 ? vec3(1.,.97,.86) : vec3(1.,.9,.68); else if (r < .105) c = vec3(1.,.87,.56); else if (r < .125 && b > .5) c = vec3(1.,.84,.56);
      float hill = .012 + .05*noise(vec2(az*6.+7.,1.)) + .022*noise(vec2(az*19.,4.)); if (e < hill) c = mix(air(d), vec3(.50,.42,.64), .45 + .25*step(.5, noise(vec2(az*50., e*160.)))); return c; }
    void main(){
      vec2 px = gl_FragCoord.xy; vec3 d = normalize(D + R*v.x*F.x + U*v.y*F.y); float sea = d.y < -1e-4 ? -E.y/d.y : 1e9; float lim = min(FAR, sea); float t = 1.; bool hit = false;
      if (E.y > ${f(TOP)}) { if (d.y >= 0.) t = 1e9; else t = (${f(TOP)}-E.y)/d.y; } float prev = t;
      if (t < lim) for (int i = 0; i < 120; i++) { vec3 p = E + d*t; float g = p.y - top(p.xz, clamp(log2(t/380.), 0., 6.)); if (g < .04 + t*.0004) { hit = true; break; } if (d.y > 0. && p.y > ${f(TOP)}) break; prev = t; t += max(g*.55, .7 + t*.011); if (t > lim) break; }
      vec3 c; float dist;
      if (hit) { float a = prev, b = t; for (int i = 0; i < 6; i++) { float m = (a+b)*.5; vec3 p = E + d*m; if (p.y < top(p.xz, clamp(log2(m/380.), 0., 6.))) b = m; else a = m; } t = b; dist = t; float s = max(1.5, t*.0028); vec2 p = (E + d*t).xz; vec4 g = land(p); float lod = clamp(log2(t/300.), 0., 6.);
        float w = max(s, 5.); vec3 big = normalize(vec3(land(p-vec2(w*2.,0)).r - land(p+vec2(w*2.,0)).r, w*4., land(p-vec2(0,w*2.)).r - land(p+vec2(0,w*2.)).r)); vec3 n = normalize(vec3(top(p-vec2(s,0),lod) - top(p+vec2(s,0),lod), s*2., top(p-vec2(0,s),lod) - top(p+vec2(0,s),lod)));
        bool wood = g.g > .3; float l = dot(wood ? normalize(n + big*.8) : big, SUN); vec4 leaf = textureLod(C, p/${f(CANOPY_TILE)}, 0.); float near = 1. - smoothstep(700., 2400., t); float grain = noise(p/3.)*.6 + noise(p/9.)*.4 - .5;
        float shade = max(l,0.)*.62 + dot(wood ? normalize(n + big*.8) : big, normalize(vec3(.7,.45,.5)))*.30 + .17 + grain*.24*near; float cloud = noise((p + vec2(T*14.,0.))/520.)*.7 + noise((p + vec2(T*14.,0.))/170.)*.3; if (cloud > .60) shade -= .24;
        if (wood) { float id = mix(.5, leaf.g, near); shade += (leaf.r-.55)*.45*near; float k = g.b + (id-.5)*.34; int i = int(clamp(floor(shade*5.4), 0., 4.)); c = g.r > 150. || k < .36 ? PINE[i] : k < .49 ? RED[i] : k < .60 ? ORANGE[i] : GOLD[i]; }
        else { float steep = 1. - big.y; bool rock = steep > .22 + (g.a-.5)*.25 || g.r > 230. + (g.a-.5)*120.; int i = int(clamp(floor(shade*5.4), 0., 4.)); if (g.r < 2.6 + g.a*3.) c = SAND[int(clamp(floor(shade*3.4),0.,2.))]; else if (rock) { c = ROCK[i]; if (g.r > 290. + (g.a-.5)*90. && steep < .45) c = mix(vec3(.66,.62,.82), vec3(1.,.96,.94), step(.45, shade)); } else { c = GRASS[i]; if (g.a > .62) c = mix(c, vec3(.42,.42,.40), .35); } }
      } else if (sea < 1e8) { t = sea; dist = t; vec2 p = (E + d*t).xz; float q = exp2(floor(log2(max(t,200.)/200.)))*2.; vec2 w = floor(p/q)*q; vec4 g = land(p); float far = smoothstep(900., 3600., t); float wob = (noise(w/26. + T*.25) + noise(w/9. - T*.4)*.5 - .75); float deep = -g.r + wob*10.*(1.-far); if (t > FAR) deep = 60.;
        int i = deep < 1.6 + 1.4*sin(T*1.3 + w.x*.02) ? 0 : deep < 9. ? 1 : deep < 20. ? 2 : deep < 38. ? 3 : deep < 62. ? 4 : 5; c = SEA[i]; if (i > 1 && noise(vec2(w.x/70., w.y/22.) + T*.05) > .66) c = SEA[max(1,i-1)];
        vec2 cell = floor(vec2(w.x/(q*7.), w.y/(q*2.))); if (i > 0 && far < .9 && hash(ivec2(cell)) > .985 && sin(T*1.7 + hash(ivec2(cell.yx))*40.) > .1 && fract(w.y/(q*2.)) < .5) c = vec3(.92,.96,1.);
        float glow = pow(max(0., dot(normalize(d.xz), normalize(vec2(-.6,-.79)))), 26.)*smoothstep(-.6,-.05,d.y); if (glow > .02 && hash(ivec2(floor(p/(q*1.5))) + ivec2(int(T*6.))) < glow*.75) c = vec3(1.,.95,.78); dist = min(dist, FAR*3.);
      } else { o = vec4(sky(d, px), 1.); gl_FragDepth = .99999; return; }
      o = vec4(haze(c, dist, d), 1.); float z = dist*dot(d, D); gl_FragDepth = clamp((Z.x - Z.y/z)*.5 + .5, 0., .99998); }`],
  mesh: [`${HEAD} layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 c; uniform mat4 M, W; uniform float O; out vec3 q, m, k; void main(){ vec4 a = W*vec4(p + n*0., 1.); q = a.xyz; m = mat3(W)*n; k = c; gl_Position = M*a; gl_Position.xy += O*normalize((M*vec4(m,0.)).xy + 1e-5)*gl_Position.w*.0; }`, `${HEAD} in vec3 q, m, k; uniform vec3 E; uniform float H; out vec4 o; void main(){ vec3 d = q - E; float t = length(d); vec3 n = normalize(m); float l = dot(n, SUN)*.55 + .5 + n.y*.12; l = floor(l*5. + .5)/5.; vec3 c = k*mix(vec3(.46,.40,.64), vec3(1.16,1.05,.92), clamp(l,0.,1.)); o = vec4(mix(haze(c, t*.7, d), vec3(1.), H), 1.); }`],
  blob: [`${HEAD} layout(location=0) in vec3 s; layout(location=1) in vec4 a; layout(location=2) in vec4 b; uniform mat4 M; out vec3 n, w; flat out vec2 k; void main(){ float d = 1. + (noise(s.xy*2.4 + b.y) + noise(s.zy*2.7 + b.y*1.7) - 1.)*.5; w = a.xyz + s*a.w*d; n = s; k = b.xz; gl_Position = M*vec4(w,1.); }`, `${HEAD} in vec3 n, w; flat in vec2 k; uniform vec3 E; const vec3 P[25] = ${col(Object.values(RAMPS).flat())}; out vec4 o; void main(){ vec3 d = w - E; float l = dot(normalize(n), SUN)*.5 + .5; if (int(k.x) == ${RAMP.fire} || int(k.x) == ${RAMP.glow}) l = pow(max(0., dot(normalize(n), -normalize(d))), .8); int i = int(clamp(floor(l*5. + k.y), 0., 4.)); o = vec4(haze(P[int(k.x)*5 + i], length(d)*.8, d), 1.); }`],
  // 가는 줄: 날개 끝의 흰 줄, 총알, 미사일 꼬리
  line: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 c; uniform mat4 M; uniform vec2 S; flat out vec4 k; void main(){ k = c; vec4 p = M*vec4(a.xyz,1.), r = M*vec4(b.xyz,1.); if (p.w < 1. && r.w < 1.) { gl_Position = vec4(2.,2.,2.,1.); return; } if (p.w < 1.) p = mix(r, p, (r.w-1.)/(r.w-p.w)); if (r.w < 1.) r = mix(p, r, (p.w-1.)/(p.w-r.w)); vec2 u = (r.xy/r.w - p.xy/p.w)*S; u = length(u) < 1e-4 ? vec2(1.,0.) : normalize(u); vec4 z = q.x < 0. ? p : r; float w = max(1., (q.x < 0. ? a.w : b.w)*S.y*1.6/z.w); gl_Position = z + vec4((vec2(-u.y,u.x)*q.y*w + u*q.x*.8)/S*2.*z.w*.5, 0., 0.); }`, `${HEAD} flat in vec4 k; out vec4 o; void main(){ o = k; }`],
  // 충격 고리: a = 자리와 반지름, b = 누운 방향과 두께, c = 색과 진하기
  ring: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 b; layout(location=3) in vec4 c; uniform mat4 M; out vec2 v; flat out vec4 k; flat out float t; void main(){ vec3 n = normalize(b.xyz); vec3 x = normalize(cross(n, abs(n.y) > .9 ? vec3(1,0,0) : vec3(0,1,0))), y = cross(n, x); v = q*2.; k = c; t = b.w; gl_Position = M*vec4(a.xyz + (x*q.x + y*q.y)*2.*a.w, 1.); }`, `${HEAD} in vec2 v; flat in vec4 k; flat in float t; out vec4 o; void main(){ float r = length(v); float e = atan(v.y,v.x); r += (noise(vec2(e*5., 3.)) - .5)*.05; if (r > 1. || r < 1.-t) discard; o = vec4(k.rgb, k.a); }`],
  copy: [FULL, `${HEAD} uniform sampler2D A; uniform float S; out vec4 o; void main(){ o = texelFetch(A, ivec2(gl_FragCoord.xy/S), 0); }`],
};
