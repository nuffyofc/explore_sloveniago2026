import * as THREE from 'three';
import { HOLES, MOST } from './bombi';
import { BORDER_STEP } from './cities';
import { LAND } from './land';
import { GLSL, LIT, shared, VERT } from './materials';

/** Ground: the photo gives the colour of the land, the painted mask says what it is made of, and the surfaces give it grain. */
export function groundMaterial(photo: THREE.Texture | null, mask: THREE.Texture | null) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: photo, roughness: 1 });
  const own = { uMask: { value: mask } };
  m.userData.mask = own.uMask;
  m.onBeforeCompile = (s) => {
    shared(s); Object.assign(s.uniforms, { uHoleN: HOLES.n, uHoleA: HOLES.a, uHoleB: HOLES.b }, own);
    s.vertexShader = VERT(s.vertexShader).replace('varying vec3 vG;', 'varying vec3 vG;\nvarying vec2 vM;').replace('#include <begin_vertex>', 'vM = uv;\n#include <begin_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `${GLSL}
uniform int uHoleN; uniform vec4 uHoleA[${MOST}], uHoleB[${MOST}]; uniform sampler2D uEdge; uniform vec2 uEdgeAt; uniform sampler2D uMask; varying vec2 vM;
vec2 rot(vec2 p, float a){ float s = sin(a), c = cos(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
/** Rows of slabs: grey value in x, joint in y (1 = stone). */
vec2 slabs(vec2 q, vec2 size, float gap, float shift){ float row = floor(q.y / size.y); q.x += hs(vec2(row, 3.)) * size.x * shift; vec2 id = vec2(floor(q.x / size.x), row), e = vec2(fract(q.x / size.x) * size.x, fract(q.y / size.y) * size.y); float d = min(min(e.x, size.x - e.x), min(e.y, size.y - e.y)), w = fwidth(q.x) + fwidth(q.y); return vec2(hs(id * 1.7 + 5.), smoothstep(gap - w * .5, gap + w, d)); }
/** Porphyry setts laid in fans. */
vec2 fans(vec2 p){ p /= 1.35; float cx = floor(p.x), fx = fract(p.x) - .5, y = p.y + mod(cx, 2.) * .5 + sqrt(max(0., .52 - fx * fx)) * 1.05, r = y * 13., row = floor(r), a = asin(clamp(fx / .73, -1., 1.)) * 9.5 + hs(vec2(row, cx)); vec2 e = abs(vec2(fract(a), fract(r)) - .5); float d = .5 - max(e.x, e.y), w = fwidth(r); return vec2(hs(vec2(floor(a) + cx * 31., row)), smoothstep(.03, .14 + w * .6, d)); } vec2 vDx, vDy;
vec3 mask(float far){ // smooth (bicubic) enlargement near the eye, so kerbs and lines do not look stepped
  if (far > 45.) return texture2D(uMask, vM).rgb;
  vec2 S = vec2(textureSize(uMask, 0)), st = vM * S - .5, f = fract(st); st -= f; vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3, a = w0 + w1, b = w2 + w3;
  vec2 p = (st - .5 + w1 / a) / S, q = (st + 1.5 + w3 / b) / S;
  return a.y * (a.x * textureLod(uMask, p, 0.).rgb + b.x * textureLod(uMask, vec2(q.x, p.y), 0.).rgb) + b.y * (a.x * textureLod(uMask, vec2(p.x, q.y), 0.).rgb + b.x * textureLod(uMask, q, 0.).rgb);
}
void put(float w, float l, vec2 p, float size, vec3 tint, inout vec3 col, inout vec3 nor, inout float ro){
  if (w < .01) return; vec3 q = vec3(p / size, l); vec2 dx = vDx / size, dy = vDy / size;
  vec3 n = textureGrad(uN, q, dx, dy).rgb; col += w * textureGrad(uC, q, dx, dy).rgb * tint; nor.xy += w * (n.xy * 2. - 1.); ro += w * n.z;
}`)
      .replace('#include <map_fragment>', /* glsl */ `
for (int i = 0; i < uHoleN; i++) { vec4 a = uHoleA[i], b = uHoleB[i]; vec2 l = b.xz - a.xz, q = vG.xz - a.xz; float d = dot(l, l), k = dot(q, l) / d, o = abs(q.x * l.y - q.y * l.x) / sqrt(d), y = vG.y - mix(a.y, b.y, k); if (k > 0. && k < 1. && o < a.w && y > -1.2 && y < abs(b.w) + (b.w < 0. ? sqrt(max(0., a.w * a.w - o * o)) : 0.)) discard; } // tunnels, underpasses and their cuttings (HOLES in bombi.ts)
vDx = dFdx(vG.xz); vDy = dFdy(vG.xz);
vec3 photo = texture2D(map, vMapUv).rgb * vec3(1., 1., .72), // the aerial photo is hazy blue
   raw = mask(length(vG - cameraPosition)), mk = smoothstep(.34, .66, raw);
vec2 P = vG.xz; float far = length(vG - cameraPosition), wide = ns(P * .11) * .6 + ns(P * .6) * .4;
float r = mk.r, g = mk.g, b = mk.b, grav = r * g, asph = r * (1. - g), pave = g * (1. - r), water = b * (1. - r) * (1. - g), land = (1. - r) * (1. - g) * (1. - b);
float lum = dot(photo, vec3(.3, .55, .15)), dark = smoothstep(.11, .04, lum); // dark, hardly coloured land is forest floor in shade
float green = max(smoothstep(-.01, .11, (photo.g - max(photo.r, photo.b)) / (lum + .01) + (ns(P * 2.3) - .5) * .08), dark * .8);
photo = mix(photo, vec3(.075, .105, .03), dark * .75);
vec3 hint = smoothstep(.1, .17, raw) * (1. - smoothstep(.28, .36, raw)); // a little of a second colour: see paint.ts
float path = asph * hint.b * (1. - hint.g), sett = asph * hint.g * (1. - b), yellow = asph * b * hint.g * smoothstep(.86, .95, raw.r), planted = land * hint.g * step(raw.r, .1); green = max(green, planted); photo = mix(photo, vec3(.1, .135, .045) * (.8 + .5 * ns(P * 1.7)), planted * .85);
vec3 col = vec3(0.), nor = vec3(0., 0., 1.); float ro = 0.;
put(asph * (1. - path) * (1. - sett), 0., P, 3., mix(vec3(1.18, 1.17, 1.15), vec3(1.45, 1.43, 1.39), smoothstep(.35, .65, ns(P * .013 + 3.))), col, nor, ro); // grey from sun and wheels, some streets newer than others
put(path, 0., P * 1.7, 3., vec3(1.86, 1.83, 1.76) * (.93 + .14 * ns(P * .21)), col, nor, ro);
if (sett > .01) { vec2 e = slabs(P, vec2(.14, .12), .009, 1.); float k = smoothstep(45., 12., length(vG - cameraPosition)); col += sett * vec3(.33, .315, .3) * (.78 + .44 * e.x) * mix(.86, mix(.5, 1., e.y), k); ro += sett * .75; }
float edgeX = texelFetch(uEdge, ivec2(clamp((P.y - uEdgeAt.x) / ${BORDER_STEP}., 0., uEdgeAt.y - 1.), 0), 0).r, italy = smoothstep(-6., 6., edgeX - P.x), south = (1. - italy) * smoothstep(1880., 1920., P.y);
float slab = pave * (1. - b) * max(smoothstep(135., 120., length(P - vec2(-95., -95.))), smoothstep(62., 55., length(P - vec2(-1072., 98.))));
float own = pave * (1. - b) * (1. - slab) * max(italy, south), heart = italy * smoothstep(720., 640., length((P - vec2(-1880., 1330.)) * vec2(1., .8)));
put(pave * (1. - b) * (1. - slab) - own, 1., P, 2.4, vec3(.96, .965, .97), col, nor, ro);
if (own > .01) { // each town has its own stone underfoot
  vec2 s; vec3 stone; float bump = .5; vec2 vq = P - vec2(-1838., 1175.), vr = rot(vq, .12), dq = P - vec2(-1935., 1520.), aq = P - vec2(-1783., 1593.), sq = rot(P - vec2(-719., 2876.), -1.09);
  if (south > .5) { s = slabs(sq, length(sq) < 60. ? vec2(1.2, .8) : vec2(.6, .4), .008, 1.); stone = vec3(.47, .44, .385) * (.92 + s.x * .15); if (length(sq) < 60.) stone = mix(stone, vec3(.24, .17, .125), smoothstep(.16, .13, abs(mod(sq.y + 4., 8.) - 4.))); }
  else if (abs(vr.x) < 40. && abs(vr.y) < 80.) { s = slabs(vr.yx, vec2(1.6, .55), .008, 1.); stone = vec3(.52, .51, .485) * (.92 + s.x * .15); float strip = step(abs(abs(vr.x) - 21.), 1.1); if (strip > .5) { s = slabs(vr, vec2(.2, .1), .006, .5); stone = vec3(.43, .205, .125) * (.8 + s.x * .4); } stone = mix(stone, vec3(.14), smoothstep(.07, .05, abs(abs(vr.x) - 19.6))); }
  else if (length(dq) < 26.) { s = slabs(rot(P, .25), vec2(.13, .12), .008, .7); stone = mix(vec3(.45, .36, .32), vec3(.5, .44, .4), s.x); }
  else if (length(aq) < 34.) { s = slabs(rot(P, .785 + .2), vec2(.9, .9), .009, 0.); stone = vec3(.5, .49, .465) * (.92 + s.x * .14); vec2 bnd = abs(mod(rot(aq, .985), 7.2) - 3.6); stone = mix(stone, vec3(.25, .245, .235), step(3.42, max(bnd.x, bnd.y))); }
  else if (heart > .5 && hs(floor(P / 90.) + 4.) > .45) { s = fans(P); stone = mix(vec3(.2, .145, .125), vec3(.33, .25, .22), s.x); bump = 1.; }
  else if (italy > .5) { s = slabs(P.yx, vec2(.8, .4), .008, 1.); stone = vec3(.4, .395, .38) * (.88 + s.x * .22); }
  else s = vec2(.5, 1.), stone = vec3(.4);
  float mid_ = smoothstep(45., 14., far); col += own * stone * mix(1. - .45 * mid_, 1., mix(1., s.y, mid_)) * (.88 + .24 * ns(P * 31.)); ro += own * (.6 + s.x * .15); nor.xy += own * bump * mid_ * (vec2(hs(floor(P * 90.)), hs(floor(P * 90.) + 3.)) - .5) * .06;
}
if (slab > .01) { // the renewed squares: long granite slabs, some darker, in rows
  vec2 q = mat2(.968, -.25, .25, .968) * P; float row = floor(q.y / .6); q.x += hs(vec2(row, 3.)) * 1.2; vec2 id = vec2(floor(q.x / 1.2), row); float k = hs(id * 1.7 + 5.);
  vec2 e = vec2(fract(q.x / 1.2) * 1.2, fract(q.y / .6) * .6); float gap = min(min(e.x, 1.2 - e.x), min(e.y, .6 - e.y)), joint = smoothstep(.006 + fwidth(q.x) * .5, .014 + fwidth(q.x), gap);
  vec3 g0 = mix(k > .93 ? vec3(.25, .255, .26) : k > .8 ? vec3(.36, .355, .34) : k > .75 ? vec3(.41, .37, .33) : vec3(.47, .46, .44) * (.94 + k * .14), vec3(.44, .43, .41), smoothstep(12., 70., far) * .75);
  col += slab * g0 * mix(.55, 1., mix(1., joint, smoothstep(40., 14., far))) * (.88 + .24 * ns(P * 34.)); ro += slab * (.62 + k * .15);
}
put(pave * b, 6., P, 2., vec3(.86), col, nor, ro);
put(grav, 3., P, 1.7, vec3(1.), col, nor, ro);
${LAND}// the life of a street: mended squares, sealed joints, cracks, oil, iron covers, dirt along the kerb
if (far < 90. && asph + pave > .02) {
  float near = smoothstep(90., 45., far), tar = asph * (1. - b) * near; vec2 cell = floor(P / 9.), in9 = (fract(P / 9.) - .5) * 9., rnd = vec2(hs(cell + 3.1), hs(cell + 8.7)); float ang = rnd.x * 3.; mat2 M = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
  vec2 pq = abs(M * (in9 - (rnd - .5) * 4.)) - vec2(.5 + rnd.y * 1.3, .4 + rnd.x * .5); float pd = max(pq.x, pq.y) + (ns(P * 7.) - .5) * .05, has = step(.8, hs(cell + 1.3)) * (1. - path * .6), fresh = hs(cell + 5.5);
  col *= 1. - tar * has * smoothstep(.02, -.02, pd) * (fresh * .34 - .1); col *= 1. - tar * has * smoothstep(.03, .01, abs(pd)) * .3;
  vec2 bend = vec2(ns(P * .55), ns(P * .55 + 40.)) * 2.6 + vec2(ns(P * 3.1), ns(P * 3.1 + 9.)) * .3; float seam = abs(ns(P * .085 + bend * .05 + 20.) - .5); float dv = fwidth(seam) + .0004;
  float seal = smoothstep(.0022 + dv, .0012, seam) * step(.45, ns(P * .05 + 60.)) * smoothstep(60., 25., far); col = mix(col, col * .5, tar * (1. - path) * seal * .3); ro = mix(ro, .6, tar * seal);
  if (far < 24.) { vec2 v = P * 3.6 + bend * .5, iv = floor(v), fv = fract(v); float d1 = 9., d2 = 9.; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { vec2 o = vec2(float(i), float(j)), h2 = vec2(hs(iv + o), hs(iv + o + 17.)) + o - fv; float d = dot(h2, h2); if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d); }
    float net = smoothstep(.012 + fwidth(d1) * .4, .0, sqrt(d2) - sqrt(d1)) * smoothstep(.72, .86, ns(P * .16 + 5.)) * smoothstep(18., 6., far); col *= 1. - tar * net * .14;
    float gum = step(.8, hs(floor(P * 2.2) + 2.)) * smoothstep(.09, .06, length(fract(P * 2.2) - .3 - .4 * vec2(hs(floor(P * 2.2)), hs(floor(P * 2.2) + 9.)))); col *= 1. - pave * (1. - b) * gum * .22 * smoothstep(16., 7., far); }
  col *= 1. - tar * .16 * smoothstep(.62, .8, ns(P * .9 + 31.)) * smoothstep(.45, .7, ns(P * 3.3)); col *= 1. + tar * (ns(P * .4 + 70.) - .5) * .16;
  vec2 mc = floor(P / 21.), mp = P - (mc + .3 + .4 * vec2(hs(mc + .5), hs(mc + 6.5))) * 21.; float mr = length(mp), iron = step(.35, hs(mc + 11.)) * max(asph, pave) * (1. - b) * smoothstep(60., 30., far);
  if (iron > .01 && mr < .5) { float lid = smoothstep(.315, .3, mr), rim = smoothstep(.4, .385, mr) - smoothstep(.335, .32, mr); vec2 st = abs(fract(mat2(.707, .707, -.707, .707) * mp * 14.) - .5); float stud = smoothstep(.36, .28, max(st.x, st.y)) * step(mr, .27); vec3 metal = vec3(.135, .125, .115) * (.75 + .6 * stud); col = mix(col, metal, iron * max(lid, rim)); col *= 1. - iron * .7 * (smoothstep(.335, .325, mr) - smoothstep(.315, .305, mr)); ro = mix(ro, .5 - stud * .15, iron * max(lid, rim)); nor.xy = mix(nor.xy, mp * 0., iron * lid); }
  float side = r * (1. - r) * 4. * step(.3, max(g, mk.g)); col *= 1. - near * .3 * side; // shadow line at the foot of the kerb
  float rx = dFdx(mk.r), ry = dFdy(mk.r), det = vDx.x * vDy.y - vDx.y * vDy.x; if (abs(det) > 1e-9 && far < 45.) { vec2 up = vec2(vDy.y * rx - vDx.y * ry, vDx.x * ry - vDy.x * rx) / det; up /= max(1., length(up)); nor.xy += vec2(up.x, -up.y) * 1.1 * smoothstep(45., 20., far) * (1. - water); }
  float gutter = smoothstep(.02, .3, 1. - texture2D(uMask, vM, 3.).r) * tar; col = mix(col, col * vec3(.8, .77, .7), gutter * (.4 + .6 * ns(P * 2.1)) * .7);
}
{ float sett = heart * asph * (1. - path) * (1. - b) * step(.62, hs(floor(P / 90.) + 4.)) * smoothstep(560., 520., length(P - vec2(-1850., 1330.))); if (sett > .01) { vec2 f = fans(P); float k = smoothstep(50., 14., far); col = mix(col, mix(vec3(.17, .125, .11), vec3(.3, .23, .2), f.x) * mix(1., mix(.45, 1., f.y), k), sett); } }
col *= mix(vec3(1.), mix(vec3(1.06, 1.03, .98), vec3(.92, .93, .97), italy), asph * .8);
float worn = smoothstep(.25, .6, ns(P * 5.) * .5 + ns(P * 19.) * .5);
col = mix(col, mix(vec3(.74, .73, .69), vec3(.72, .5, .07), yellow), asph * b * mix(.62, .93, worn)); col = mix(col, vec3(.42, .4, .38), grav * b);
col *= mix(mix(.8, 1.16, wide), mix(.95, 1.04, wide), asph);
// rain: darker ground, a film of water, and puddles in the low spots
float film = uWet * (asph + pave * .9 + grav * .4 + land * .25), puddle = uWet * (asph + pave * .75) * smoothstep(.56, .66, ns(P * .33) * .62 + ns(P * 1.4) * .28 + uWet * .1);
col *= 1. - film * .42; ro = mix(ro, ro * .42, film); nor.xy *= 1. - film * .4;
col = mix(col, col * .55, puddle); ro = mix(ro, .03, puddle); nor.xy *= 1. - puddle;
float ring = sin(length(fract(P * 1.3) - .5) * 60. - uTime * 11.) * exp(-length(fract(P * 1.3) - .5) * 9.) * step(.5, hs(floor(P * 1.3) + floor(uTime * 1.7)));
nor.x += puddle * ring * .12 * smoothstep(25., 6., far);
vec2 w1 = P * .5 + uTime * vec2(.16, .1) + uDrift * .1, w2 = P * 1.3 - uTime * vec2(.1, .22);
col = mix(col, vec3(.022, .085, .078), water); ro = mix(ro, .07, water);
nor.xy = mix(nor.xy, vec2(ns(w1) - ns(w1 + .7) + (ns(w2) - ns(w2 + .5)) * .5, ns(w1 + 9.) - ns(w1 + 9.6)) * .22 * smoothstep(500., 40., far), water);
col = mix(col, col * vec3(1.35, 1.02, .5), uAutumn * land * green * smoothstep(.35, .75, wide) * .7);
float cover = uSnow * (land * smoothstep(.12, .5, wide + .12) + (pave + grav) * smoothstep(.5, .8, wide) * .45 + asph * smoothstep(.62, .85, wide) * .25);
col = mix(col, vec3(.8, .84, .9), cover); ro = mix(ro, .75, cover); nor.xy *= 1. - cover * .7;
gNor = nor; gRough = clamp(ro, .03, 1.); diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gNor.x, 0., -gNor.y, 0.)).xyz * smoothstep(90., 15., length(vG - cameraPosition)) * .8 + (viewMatrix * vec4(gNor.x, 0., -gNor.y, 0.)).xyz * .1);')
      .replace('#include <emissivemap_fragment>', LIT);
  };
  m.customProgramCacheKey = () => 'ground';
  return m;
}
