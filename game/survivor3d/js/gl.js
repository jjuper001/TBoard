// WebGL2 준비물: 셰이더(노을빛 도트풍)와 버퍼. 그림풍은 색 몇 개로 나누고 점묘(4×4)로 이어 붙이는 방식. 다른 라이브러리 없음
export const RAMPS = {
  red: ['#4a1f45', '#83294a', '#bf3b43', '#e8603f', '#ff8f57'], orange: ['#5b2747', '#a03d38', '#db6f2d', '#f59d38', '#ffcb62'], yellow: ['#6a3f45', '#a96c35', '#dba038', '#f5cb52', '#ffe98e'], green: ['#1f3048', '#28484c', '#41694a', '#6f8c49', '#a9b45b'],
  stone: ['#352f55', '#574f74', '#85789a', '#b9a5ac', '#f0d6bd'], fire: ['#d2483f', '#f08a3c', '#ffc85a', '#ffeaa6', '#fffbe9'], smoke: ['#7d6a9c', '#a78fb0', '#d3bcc6', '#f3e4d6', '#fffaf0'], magic: ['#4b1f7d', '#8a3fd0', '#c67bff', '#ecc4ff', '#ffffff'],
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
float land(vec2 p){ return 13.*sin(p.x/173.+1.3)*cos(p.y/211.) + 8.*sin((p.x+p.y)/97.) + 4.*sin(p.x/53.-p.y/71.+2.); }
vec3 haze(vec3 c, float d, vec2 px){ float k = smoothstep(500., 2300., d); k = floor(k*5. + bayer(px)) / 5.; return mix(c, vec3(.78,.56,.60), clamp(k,0.,1.)*.8); }
`;
export const SHADERS = {
  sky: [`${HEAD} out vec2 v; void main(){ v = vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1.; gl_Position = vec4(v, .9999, 1.); }`, `${HEAD} in vec2 v; uniform vec3 R,U,D; uniform vec2 F; uniform float T; out vec4 o;
    vec3 stepc(float t, vec2 px){ vec3 c[7] = vec3[7](vec3(1.,.88,.56),vec3(.98,.77,.47),vec3(.93,.65,.50),vec3(.80,.54,.56),vec3(.64,.46,.61),vec3(.48,.38,.59),vec3(.36,.31,.53)); int i = int(clamp(floor(t*7. + (bayer(px)-.5)*1.), 0., 6.)); return c[i]; }
    void main(){ vec3 d = normalize(D + R*v.x/F.x + U*v.y/F.y); vec2 px = gl_FragCoord.xy; float az = atan(d.x, -d.z); float e = asin(clamp(d.y,-1.,1.)); vec3 c = stepc(e*1.7, px);
      float st = noise(vec2(az*2.2 + e*5. + T*.004, e*38. - az*6.)); if (e > .04 && st + (bayer(px)-.5)*.16 > .66) c = mix(c, vec3(1.,.84,.66), .55);
      float cl = noise(vec2(az*4.+T*.006, e*11.))*.65 + noise(vec2(az*11., e*26.))*.35; float band = smoothstep(.06,.16,e)*(1.-smoothstep(.34,.6,e)); if (cl*band + (bayer(px)-.5)*.05 > .53) c = cl > .66 ? vec3(.62,.49,.66) : vec3(.50,.41,.62);
      float sd = length(vec2(az+.42, e-.17)); if (sd < .115) c = e > .125 ? vec3(1.,.96,.84) : vec3(1.,.90,.66); else if (sd < .15 + bayer(px)*.05) c = vec3(1.,.86,.55);
      float h1 = .05 + .075*noise(vec2(az*3.+7.,1.)) + .03*noise(vec2(az*13.,4.)); float h2 = .012 + .05*noise(vec2(az*5.+3.,9.)) + .02*noise(vec2(az*24.,6.));
      if (e < h1) c = noise(vec2(az*40., e*120.)) + (h1-e)*3. > .62 ? vec3(.44,.36,.55) : vec3(.54,.44,.60);
      if (e < h2) { float n = noise(vec2(az*70., e*150.)); c = n > .62 ? vec3(.86,.52,.36) : n > .3 ? vec3(.70,.38,.40) : vec3(.50,.32,.46); }
      o = vec4(c, 1.); }`],
  land: [`${HEAD} layout(location=0) in vec2 g; uniform mat4 M; uniform vec2 C; out vec3 w; void main(){ vec2 p = floor(C/14.)*14. + 14.*g + .0157*g*g*g; w = vec3(p.x, land(p), p.y); gl_Position = M*vec4(w,1.); }`, `${HEAD} in vec3 w; uniform vec3 E; uniform vec2 O; uniform float T; uniform sampler2D G; out vec4 o;
    void main(){ vec2 p = floor(w.xz/2.)*2.; vec2 px = p/2.; float dist = distance(w,E); vec2 fp = gl_FragCoord.xy; float far = smoothstep(260.,900.,dist); float b = mix(bayer(px), bayer(fp), step(.4,far));
      vec3 n = normalize(vec3(land(p-vec2(3,0))-land(p+vec2(3,0)), 6., land(p-vec2(0,3))-land(p+vec2(0,3)))); float h = noise(p/156.)*.75 + noise(p/68.+9.)*.25; float h2 = noise((p-vec2(18,16))/156.)*.75 + noise((p-vec2(18,16))/68.+9.)*.25;
      float blade = (noise(vec2(px.x/3.2, px.y/1.7))-.5)*(1.-far); float t = .5 + (dot(n,SUN)-.62)*1.5 + (h-.5)*.36 + (h-h2)*1.1 + blade*.15;
      vec3 c6[6] = vec3[6](vec3(.337,.373,.388),vec3(.40,.451,.361),vec3(.498,.533,.337),vec3(.624,.624,.341),vec3(.749,.698,.369),vec3(.863,.788,.447)); int i = int(clamp(floor(t*6.+(b-.5)*.6),0.,5.)); vec3 c = c6[i];
      float m = noise(px/40.+40.) + noise(px/6.5)*.26*(1.-far*.7) - .06; if (m > .93 && (m > .99 || b < (m-.93)*14.)) { float l = noise(px/2.2+5.)*.8 + (h-h2)*1.5 + .1; bool r = noise(px/90.+3.) > .5; c = l > .62 ? (r ? vec3(.89,.51,.27) : vec3(.90,.72,.31)) : l > .3 ? (r ? vec3(.72,.33,.26) : vec3(.77,.56,.24)) : (r ? vec3(.50,.24,.30) : vec3(.55,.36,.25)); }
      float cloud = noise((p - vec2(T*9.,0.))/210.)*.7 + noise((p - vec2(T*9.,0.))/70.)*.3; if (cloud > .60 && (cloud > .68 || b > .5)) c = mix(c, vec3(.21,.15,.38), .27);
      vec2 uv = (p + 1. - O)/1024.; if (all(greaterThan(uv,vec2(.002))) && all(lessThan(uv,vec2(.998)))) { vec4 q = texture(G, uv); if (q.a > .01) { if (q.r < .24 && q.b > q.r*1.55 && q.b < .42) { if (pow(q.a, .62)*1.12 > bayer(px)) c *= vec3(.56,.54,.76); } else c = mix(c, floor(q.rgb*8. + .5)/8., min(1., floor(pow(q.a, .8)*10. + .5)/10.)); } } // 그림자는 점으로 어둡게, 빛과 공격 자리는 점박이가 되지 않게 고르게 섞는다
      o = vec4(haze(c, dist, fp), 1.); }`],
  blob: [`${HEAD} layout(location=0) in vec3 s; layout(location=1) in vec4 a; layout(location=2) in vec4 b; uniform mat4 M; out vec3 n; out vec3 w; flat out vec4 k; void main(){ // a = 자리와 반지름, b = 색 줄·씨앗·흐려짐·납작함
      float d = 1. + (noise(s.xy*2.6 + b.y) + noise(s.zy*2.9 + b.y*1.7) - 1.)*.34; w = a.xyz + s*vec3(1.,b.w,1.)*a.w*d; n = normalize(s*vec3(1.,1./b.w,1.)); k = b; gl_Position = M*vec4(w,1.); }`, `${HEAD} in vec3 n; in vec3 w; flat in vec4 k; uniform vec3 E; uniform sampler2D P; uniform vec4 H; uniform float RH; out vec4 o; void main(){ vec2 px = gl_FragCoord.xy; float b = bayer(px); float dist = distance(w,E); if (b < max(k.z, 1.-(dist-34.)/70.)) discard; // 눈앞의 것은 성글게
     
      if (H.z > 0. && dist < H.w) { float q = length((px-H.xy))/H.z; if (q < 1. && b > q*q*.9) discard; } // 나를 가리는 나무는 비쳐 보이게
      float leaf = noise(w.xy*.42 + k.y) + noise(w.zy*.47 + k.y) - 1.; float t = .40 + dot(normalize(n),SUN)*.42 + leaf*.26*smoothstep(900.,200.,dist); if (int(k.x) == 5) t = .62 + dot(normalize(n), normalize(E-w))*.35; float i = clamp(floor(t*8. + (b-.5)*1.1),0.,7.);
      o = vec4(haze(texelFetch(P, ivec2(int(i), int(k.x)), 0).rgb, dist, px), 1.); }`],
  box: [`${HEAD} layout(location=0) in vec3 p; layout(location=1) in vec3 c; layout(location=2) in vec4 nl; uniform mat4 M; uniform vec2 Z; uniform float V; out vec3 v; out vec4 n; void main(){ v = c; n = nl; gl_Position = M*vec4(p,1.); float w = max(gl_Position.w - V, 3.2); gl_Position.z = (Z.x + Z.y/w)*gl_Position.w; }`, `${HEAD} in vec3 v; in vec4 n; out vec4 o; void main(){ float l = dot(normalize(n.xyz),SUN); l = floor((l*.5+.5)*4. + (bayer(gl_FragCoord.xy)-.5)*.7)/4.; vec3 c = v*mix(vec3(.62,.52,.76), vec3(1.16,1.06,.92), clamp(l,0.,1.)); o = vec4(mix(c, v, n.w), 1.); }`],
  // 이펙트: 겹쳐 비치게. d = 곧게 뻗은 쪽(있으면 그 방향으로 놓고 카메라 쪽으로 돌린다)
  fx: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 r; layout(location=3) in vec4 b; layout(location=4) in vec4 d; uniform mat4 M; uniform vec3 R, U, E; uniform vec2 Z, S; uniform float V; out vec2 t; flat out float k; void main(){ vec3 X = R, Y = U; if (d.w > .5) { X = d.xyz; Y = normalize(cross(normalize(E - a.xyz), X)); if (dot(Y,U) < 0.) Y = -Y; }
      gl_Position = M*vec4(a.xyz + X*q.x*b.x + Y*q.y*b.y, 1.); float w = max(gl_Position.w - V, 3.2); gl_Position.z = (Z.x + Z.y/w)*gl_Position.w; t = (r.xy + vec2(q.x+.5, .5-q.y)*r.zw)/S; k = b.z; }`, `${HEAD} in vec2 t; flat in float k; uniform sampler2D A; out vec4 o; void main(){ vec4 c = texture(A,t); if (c.a < .02) discard; o = vec4(c.rgb*c.a*k, c.a*k*.92); }`],
  figure: [`${HEAD} layout(location=0) in vec3 p; layout(location=1) in vec3 c; layout(location=2) in vec4 nl; uniform mat4 M; uniform mat4 F; uniform vec2 S[7]; uniform int K; uniform vec2 Z; uniform float V; out vec3 v; out vec3 n; void main(){ // F = 발밑의 틀, S = 조각마다의 각도와 축 높이, K = 이 조각만(-1이면 모두)
      int k = int(nl.w); float a = S[k].x, h = S[k].y; float cs = cos(a), sn = sin(a); vec3 q = vec3(p.x, (p.y-h)*cs - p.z*sn + h, (p.y-h)*sn + p.z*cs); n = mat3(F)*vec3(nl.x, nl.y*cs - nl.z*sn, nl.y*sn + nl.z*cs); v = c;
      gl_Position = K >= 0 && K != k ? vec4(2.,2.,2.,1.) : M*(F*vec4(q,1.)); float w = max(gl_Position.w - V, 3.2); if (K < 0 || K == k) gl_Position.z = (Z.x + Z.y/w)*gl_Position.w; }`, `${HEAD} in vec3 v; in vec3 n; uniform vec3 D; uniform float W, P; out vec4 o; void main(){ // 원래 그림의 색이 살아 있게 빛은 약하게. P = 몬스터: 앞을 볼 때는 그림과 똑같은 색
      if (P > .5) { o = vec4(mix(v*mix(vec3(.55,.5,.68), vec3(1.), smoothstep(-.1,.7,dot(normalize(n),-D))), vec3(1.), W), 1.); return; }
      float l = dot(normalize(n), normalize(SUN*.7 - D)); vec3 c = pow(v, vec3(.9))*mix(vec3(.60,.54,.72), vec3(1.12,1.07,.98), smoothstep(-.35,.75,l)); o = vec4(mix(c, vec3(1.), W), 1.); }`],
  copy: [`${HEAD} void main(){ gl_Position = vec4(vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1., 0., 1.); }`, `${HEAD} uniform sampler2D A, B; uniform float S; out vec4 o; void main(){ ivec2 p = ivec2(gl_FragCoord.xy/S); o = texelFetch(A,p,0); gl_FragDepth = texelFetch(B,p,0).r; }`],
  // 캐릭터를 도트 그림처럼: 따로 그린 것을 칸(D)마다 한 색으로 모으고, 밝기를 몇 단계로 나누고, 둘레에 어두운 테두리 한 칸
  pixel: [`${HEAD} void main(){ gl_Position = vec4(vec2((gl_VertexID<<1)&2, gl_VertexID&2)*2.-1., 0., 1.); }`, `${HEAD} uniform sampler2D A, B; uniform float D; out vec4 o;
    vec4 cell(vec2 b, out float z){ vec4 s = vec4(0.); z = 1.; ivec2 m = textureSize(A,0) - 1; for (int i = 0; i < 4; i++) { ivec2 p = ivec2((b + vec2(.25 + .5*float(i&1), .25 + .5*float(i>>1)))*D); if (p.x < 0 || p.y < 0 || p.x > m.x || p.y > m.y) continue; vec4 c = texelFetch(A,p,0); if (c.a > .5) { s += vec4(c.rgb,1.); z = min(z, texelFetch(B,p,0).r); } } return s; }
    void main(){ vec2 b = floor(gl_FragCoord.xy/D); float z; vec4 c = cell(b,z); if (c.a >= 2.) { vec3 k = c.rgb/c.a; float l = max(max(k.r,k.g),k.b); k *= (floor(l*8. + .5)/8.)/max(l,.01); o = vec4(mix(vec3(dot(k,vec3(.3,.59,.11))), k, 1.12), 1.); gl_FragDepth = z; return; }
      float n = 1.; for (int i = 0; i < 4; i++) { float q; vec4 e = cell(b + vec2(i==0?1:i==1?-1:0, i==2?1:i==3?-1:0), q); if (e.a >= 2.) n = min(n,q); } if (n >= 1.) discard; o = vec4(.10,.06,.13,1.); gl_FragDepth = n; }`],
  sprite: [`${HEAD} layout(location=0) in vec2 q; layout(location=1) in vec4 a; layout(location=2) in vec4 r; layout(location=3) in vec4 b; uniform mat4 M; uniform vec3 R, U; uniform vec2 Z; uniform float V; uniform vec2 S; out vec2 t; flat out vec2 k; void main(){ // a = 자리·돌림, r = 그림 자리(점), b = 너비(뒤집으면 음수)·높이·하양·진하기
      float c = cos(a.w), s = sin(a.w); vec2 e = q*b.xy; vec2 f = vec2(e.x*c - e.y*s, e.x*s + e.y*c); gl_Position = M*vec4(a.xyz + R*f.x + U*f.y, 1.); float w = max(gl_Position.w - V, 3.2); gl_Position.z = (Z.x + Z.y/w)*gl_Position.w; t = (r.xy + vec2(q.x+.5, .5-q.y)*r.zw)/S; k = b.zw; }`, `${HEAD} in vec2 t; flat in vec2 k; uniform sampler2D A; out vec4 o; void main(){ vec4 c = texture(A,t); if (c.a < .4 || bayer(gl_FragCoord.xy/2.) > k.y) discard; o = vec4(mix(c.rgb, vec3(1.), k.x), 1.); }`],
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
