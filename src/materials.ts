import * as THREE from 'three';
import { facadeTextures } from './facades';
import { BORE, TUNNEL } from './bombi';
import type { City } from './data';
import { BORDER_STEP, borderLine, readBorder } from './cities';
import { env } from './sky';

const NAMES = ['asphalt', 'paving', 'grass', 'gravel', 'plaster', 'roof', 'concrete'];
const blank = (v: number[]) => { const t = new THREE.DataArrayTexture(new Uint8Array(NAMES.flatMap(() => v)), 1, 1, NAMES.length); t.needsUpdate = true; return t; };
const surf = { uEdge: { value: blank([0, 0, 0, 0]) as THREE.Texture }, uEdgeAt: { value: new THREE.Vector2(0, 1) }, uL: { value: null as THREE.Texture | null }, uLo: { value: new THREE.Vector4(0, 0, 1, 1) }, uC: { value: blank([128, 128, 128, 255]) }, uN: { value: blank([128, 128, 230, 255]) } };

/** Street light of the whole city in one picture: brightness and ground height every 4 m. Every surface reads it at night. */
export function bakeLamps(c: City, ground: (x: number, z: number) => number) {
  const W = (c.nx * c.chunk) / 4, H = (c.nz * c.chunk) / 4, d = new Float32Array(W * H * 2), out = new Uint16Array(W * H * 2);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) d[(j * W + i) * 2 + 1] = ground(c.x0 + i * 4 + 2, c.z0 + j * 4 + 2);
  readBorder(c); const e = borderLine(), et = new THREE.DataTexture(new Float32Array(e.x), e.x.length, 1, THREE.RedFormat, THREE.FloatType); et.needsUpdate = true; surf.uEdge.value = et; surf.uEdgeAt.value.set(e.z0, e.x.length);
  const l = c.props.lamps;
  for (let k = 0; k < l.length; k += 4) {
    const a = (l[k + 2] * Math.PI) / 180, foot = l[k + 3], reach = foot ? 0 : 2, R = foot ? 11 : 19, x = (l[k] / 10 + Math.sin(a) * reach - c.x0) / 4 - 0.5, z = (l[k + 1] / 10 - Math.cos(a) * reach - c.z0) / 4 - 0.5, n = Math.ceil(R / 4);
    for (let j = Math.max(0, Math.floor(z) - n); j <= Math.min(H - 1, z + n + 1); j++) for (let i = Math.max(0, Math.floor(x) - n); i <= Math.min(W - 1, x + n + 1); i++) {
      const q = 1 - (Math.hypot(i - x, j - z) * 4) / R; if (q > 0) d[(j * W + i) * 2] += q * q * (foot ? 0.8 : 1.25);
    }
  }
  for (let i = 0; i < d.length; i++) out[i] = THREE.DataUtils.toHalfFloat(d[i]);
  const t = new THREE.DataTexture(out, W, H, THREE.RGFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  surf.uL.value = t; surf.uLo.value.set(c.x0, c.z0, c.nx * c.chunk, c.nz * c.chunk);
}

/** Baked surfaces arrive after the first picture, so nobody waits for them. */
export async function loadSurfaces(big: boolean, anisotropy: number) {
  const S = big ? 1024 : 512, dir = `${import.meta.env.BASE_URL}tex/${big ? 'hi' : 'lo'}/`;
  const load = async (kind: 'c' | 'n') => {
    const data = new Uint8Array(S * S * 4 * NAMES.length), cv = document.createElement('canvas'); cv.width = cv.height = S;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    const ims = await Promise.all(NAMES.map((n) => { const im = new Image(); im.src = `${dir}${n}_${kind}.webp`; return im.decode().then(() => im); }));
    ims.forEach((im, i) => { g.drawImage(im, 0, 0, S, S); data.set(g.getImageData(0, 0, S, S).data, i * S * S * 4); });
    const t = new THREE.DataArrayTexture(data, S, S, NAMES.length);
    if (kind === 'c') t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true;
    return t;
  };
  const [c, n] = await Promise.all([load('c'), load('n')]);
  surf.uC.value = c; surf.uN.value = n;
}

export const GLSL = /* glsl */ `
#include <common>
precision highp sampler2DArray;
uniform sampler2D uL; uniform vec4 uLo; uniform sampler2DArray uC, uN; uniform float uNight, uWet, uTime, uSnow, uAutumn, uWind, uDrift; uniform vec3 uDay; varying vec3 vG;
float hs(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
vec3 lamp(vec3 p){ vec2 l = texture2D(uL, (p.xz - uLo.xy) / uLo.zw).rg; return vec3(1., .67, .36) * l.r * uNight * smoothstep(9., 2., p.y - l.g) * 1.15; }
vec3 gNor = vec3(0., 0., 1.); float gRough = .9; vec3 gGlow = vec3(0.);
`;
/** A box of house walls that is not drawn while the visitor is in a room there: middle and direction, then half sizes and height range. */
export const gone = { a: { value: new THREE.Vector4(0, 0, 1, 0) }, b: { value: new THREE.Vector4() } };
export const shared = (s: { uniforms: Record<string, THREE.IUniform> }) => Object.assign(s.uniforms, surf, { uNight: env.night, uWet: env.wet, uTime: env.time, uSnow: env.snow, uAutumn: env.autumn, uWind: env.wind, uDrift: env.drift, uDay: env.day });
const VERT = (v: string) => v.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vG = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
#else
vG = (modelMatrix * vec4(position, 1.)).xyz;
#endif`);
const LIT = '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * lamp(vG);';

/** Ground: the photo gives the colour of the land, the painted mask says what it is made of, and the surfaces give it grain. */
export function groundMaterial(photo: THREE.Texture | null, mask: THREE.Texture | null) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: photo, roughness: 1 });
  const own = { uMask: { value: mask } };
  m.userData.mask = own.uMask;
  m.onBeforeCompile = (s) => {
    shared(s); Object.assign(s.uniforms, own);
    s.vertexShader = VERT(s.vertexShader).replace('varying vec3 vG;', 'varying vec3 vG;\nvarying vec2 vM;').replace('#include <begin_vertex>', 'vM = uv;\n#include <begin_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `${GLSL}
uniform sampler2D uEdge; uniform vec2 uEdgeAt; uniform sampler2D uMask; varying vec2 vM;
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
{ vec2 tq = vG.xz - vec2(${TUNNEL.ax.toFixed(2)}, ${TUNNEL.az.toFixed(2)}); float tt = dot(tq, vec2(${TUNNEL.ux.toFixed(6)}, ${TUNNEL.uz.toFixed(6)})), to = dot(tq, vec2(${(-TUNNEL.uz).toFixed(6)}, ${TUNNEL.ux.toFixed(6)})), ty = vG.y - mix(${TUNNEL.ay.toFixed(2)}, ${TUNNEL.by.toFixed(2)}, tt / ${TUNNEL.L.toFixed(3)}); if (tt > -.2 && tt < ${(TUNNEL.L + .2).toFixed(2)} && abs(to) < 3.7 && ty > -1. && ty < 1. + sqrt(max(0., 13.7 - to * to))) discard; } // Galleria Bombi goes through the hill
{ vec2 ra = vec2(${BORE.ax.toFixed(2)}, ${BORE.az.toFixed(2)}), rl = vec2(${(BORE.bx - BORE.ax).toFixed(2)}, ${(BORE.bz - BORE.az).toFixed(2)}), rq = vG.xz - ra; float rt = dot(rq, rl) / dot(rl, rl), ro = abs(rq.x * rl.y - rq.y * rl.x) / length(rl), ry = vG.y - mix(${BORE.ay.toFixed(2)}, ${BORE.by.toFixed(2)}, rt); if (rt > -.004 && rt < 1.004 && ro < 2.6 && ry > -1.2 && ry < 5.6) discard; } // and so does the railway
vDx = dFdx(vG.xz); vDy = dFdy(vG.xz);
vec3 photo = texture2D(map, vMapUv).rgb * vec3(1., 1., .72), // the aerial photo is hazy blue
   mk = smoothstep(.34, .66, mask(length(vG - cameraPosition)));
vec2 P = vG.xz; float far = length(vG - cameraPosition), wide = ns(P * .11) * .6 + ns(P * .6) * .4;
float r = mk.r, g = mk.g, b = mk.b, grav = r * g, asph = r * (1. - g), pave = g * (1. - r), water = b * (1. - r) * (1. - g), land = (1. - r) * (1. - g) * (1. - b);
float lum = dot(photo, vec3(.3, .55, .15)), dark = smoothstep(.11, .04, lum); // dark, hardly coloured land is forest floor in shade
float green = max(smoothstep(-.01, .11, (photo.g - max(photo.r, photo.b)) / (lum + .01) + (ns(P * 2.3) - .5) * .08), dark * .8);
photo = mix(photo, vec3(.075, .105, .03), dark * .75);
vec3 col = vec3(0.), nor = vec3(0., 0., 1.); float ro = 0.;
put(asph, 0., P, 3., vec3(.94), col, nor, ro);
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
vec3 lc = vec3(0.); float lr = 0.;
put(land * green, 2., P, 2.2, photo * vec3(.86, .95, .6) / vec3(.15, .2, .06), lc, nor, lr);
float soil = smoothstep(.3, .5, (photo.r - photo.b) / (lum + .01)); vec3 bare = mix(photo, lum * vec3(1.04, 1., .93), .8);
put(land * (1. - green) * soil, 3., P, 2.6, mix(photo, bare, .4) / vec3(.27, .235, .165), lc, nor, lr);
put(land * (1. - green) * (1. - soil), 6., P, 2.6, bare / vec3(.6, .59, .56), lc, nor, lr);
photo = mix(bare, photo * vec3(.86, .95, .6), max(green, soil * .6));
col += mix(lc, photo * land, smoothstep(60., 260., far)); ro += lr;
// the life of a street: mended squares, sealed joints, cracks, oil, iron covers, dirt along the kerb
if (far < 90. && asph + pave > .02) {
  float near = smoothstep(90., 45., far), tar = asph * (1. - b) * near; vec2 cell = floor(P / 9.), in9 = (fract(P / 9.) - .5) * 9., rnd = vec2(hs(cell + 3.1), hs(cell + 8.7)); float ang = rnd.x * 3.; mat2 M = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
  vec2 pq = abs(M * (in9 - (rnd - .5) * 4.)) - vec2(.5 + rnd.y * 1.3, .4 + rnd.x * .5); float pd = max(pq.x, pq.y) + (ns(P * 7.) - .5) * .05, has = step(.62, hs(cell + 1.3)), fresh = hs(cell + 5.5);
  col *= 1. - tar * has * smoothstep(.02, -.02, pd) * (fresh * .5 - .12); col *= 1. - tar * has * smoothstep(.035, .012, abs(pd)) * .5;
  vec2 bend = vec2(ns(P * .55), ns(P * .55 + 40.)) * 2.6 + vec2(ns(P * 3.1), ns(P * 3.1 + 9.)) * .3; float seam = abs(ns(P * .085 + bend * .05 + 20.) - .5); float dv = fwidth(seam) + .0004;
  float seal = smoothstep(.0022 + dv, .0012, seam) * step(.45, ns(P * .05 + 60.)) * smoothstep(60., 25., far); col = mix(col, vec3(.028, .029, .031), tar * seal * .85); ro = mix(ro, .45, tar * seal);
  if (far < 24.) { vec2 v = P * 1.7 + bend * .5, iv = floor(v), fv = fract(v); float d1 = 9., d2 = 9.; for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) { vec2 o = vec2(float(i), float(j)), h2 = vec2(hs(iv + o), hs(iv + o + 17.)) + o - fv; float d = dot(h2, h2); if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d); }
    float net = smoothstep(.02 + fwidth(d1) * .5, .0, sqrt(d2) - sqrt(d1)) * smoothstep(.6, .78, ns(P * .16 + 5.)) * smoothstep(24., 9., far); col *= 1. - tar * net * .6;
    float gum = step(.8, hs(floor(P * 2.2) + 2.)) * smoothstep(.09, .06, length(fract(P * 2.2) - .3 - .4 * vec2(hs(floor(P * 2.2)), hs(floor(P * 2.2) + 9.)))); col *= 1. - pave * (1. - b) * gum * .22 * smoothstep(16., 7., far); }
  col *= 1. - tar * .3 * smoothstep(.62, .8, ns(P * .9 + 31.)) * smoothstep(.45, .7, ns(P * 3.3)); col *= 1. + tar * (ns(vec2(P.x * .4, P.y * .4) + 70.) - .5) * .28;
  vec2 mc = floor(P / 21.), mp = P - (mc + .3 + .4 * vec2(hs(mc + .5), hs(mc + 6.5))) * 21.; float mr = length(mp), iron = step(.35, hs(mc + 11.)) * max(asph, pave) * (1. - b) * smoothstep(60., 30., far);
  if (iron > .01 && mr < .5) { float lid = smoothstep(.315, .3, mr), rim = smoothstep(.4, .385, mr) - smoothstep(.335, .32, mr); vec2 st = abs(fract(mat2(.707, .707, -.707, .707) * mp * 14.) - .5); float stud = smoothstep(.36, .28, max(st.x, st.y)) * step(mr, .27); vec3 metal = vec3(.135, .125, .115) * (.75 + .6 * stud); col = mix(col, metal, iron * max(lid, rim)); col *= 1. - iron * .7 * (smoothstep(.335, .325, mr) - smoothstep(.315, .305, mr)); ro = mix(ro, .5 - stud * .15, iron * max(lid, rim)); nor.xy = mix(nor.xy, mp * 0., iron * lid); }
  float side = r * (1. - r) * 4. * step(.3, max(g, mk.g)); col *= 1. - near * .42 * side; // shadow line at the foot of the kerb
  float rx = dFdx(mk.r), ry = dFdy(mk.r), det = vDx.x * vDy.y - vDx.y * vDy.x; if (abs(det) > 1e-9 && far < 45.) { vec2 up = vec2(vDy.y * rx - vDx.y * ry, vDx.x * ry - vDy.x * rx) / det; up /= max(1., length(up)); nor.xy += vec2(up.x, -up.y) * 1.1 * smoothstep(45., 20., far) * (1. - water); }
  float gutter = smoothstep(.02, .3, 1. - texture2D(uMask, vM, 3.).r) * tar; col = mix(col, col * vec3(.8, .77, .7), gutter * (.4 + .6 * ns(P * 2.1)) * .7);
}
{ float sett = heart * asph * (1. - b) * step(.62, hs(floor(P / 90.) + 4.)) * smoothstep(560., 520., length(P - vec2(-1850., 1330.))); if (sett > .01) { vec2 f = fans(P); float k = smoothstep(50., 14., far); col = mix(col, mix(vec3(.17, .125, .11), vec3(.3, .23, .2), f.x) * mix(1., mix(.45, 1., f.y), k), sett); } }
col *= mix(vec3(1.), mix(vec3(1.06, 1.03, .98), vec3(.92, .93, .97), italy), asph * .8);
float worn = smoothstep(.25, .6, ns(P * 5.) * .5 + ns(P * 19.) * .5);
col = mix(col, vec3(.74, .73, .69), asph * b * mix(.55, .9, worn)); col = mix(col, vec3(.42, .4, .38), grav * b);
col *= mix(.8, 1.16, wide);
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

/** Walls, roofs, bridges. `rooms` draws a room behind every window by tracing the view into a box (interior mapping). */
export function wallMaterial(anisotropy: number, rooms: boolean) {
  const f = facadeTextures(anisotropy), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  m.onBeforeCompile = (s) => {
    shared(s); Object.assign(s.uniforms, { uF: { value: f.colour }, uFN: { value: f.normal }, uGoneA: gone.a, uGoneB: gone.b });
    s.vertexShader = VERT(s.vertexShader).replace('varying vec3 vG;', 'varying vec3 vG; attribute vec3 wall; varying vec3 vWall; varying vec3 vNw;').replace('#include <begin_vertex>', 'vWall = wall; vNw = normal;\n#include <begin_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `${GLSL}
uniform vec4 uGoneA, uGoneB; uniform sampler2DArray uF, uFN; varying vec3 vWall, vNw; vec3 gT, gB; float gMetal = 0.;`)
      .replace('#include <color_fragment>', /* glsl */ `
if (uGoneB.x > 0. && vG.y > uGoneB.z && vG.y < uGoneB.w) { vec2 gq = vG.xz - uGoneA.xy; if (abs(dot(gq, uGoneA.zw)) < uGoneB.x && abs(dot(gq, vec2(-uGoneA.w, uGoneA.z))) < uGoneB.y) discard; }
float L = floor(vWall.z + .5); vec3 N0 = normalize(vNw), V = normalize(vG - cameraPosition); float far = length(vG - cameraPosition);
vec3 p1 = dFdx(vG), p2 = dFdy(vG); vec2 u1 = dFdx(vWall.xy), u2 = dFdy(vWall.xy); float det = u1.x * u2.y - u1.y * u2.x;
vec3 T = abs(det) > 1e-12 ? (p1 * u2.y - p2 * u1.y) / det : vec3(1., 0., 0.), B = abs(det) > 1e-12 ? (p2 * u1.x - p1 * u2.x) / det : vec3(0., 1., 0.);
bool flat_ = abs(N0.y) > .75 && L < 4.5;
gT = normalize(T + 1e-6); gB = normalize(B + 1e-6);
vec4 fc = texture(uF, vec3(vWall.xy, L)), fn = texture(uFN, vec3(vWall.xy, L));
float glass = 1. - fc.a, tile = step(6.5, L) * step(L, 7.5);
vec2 dq = flat_ ? vG.xz * .5 : tile > .5 ? vWall.xy : vec2(dot(vG, normalize(vec3(-N0.z, 0., N0.x) + 1e-5)), vG.y) * .5;
float layer = tile > .5 ? 5. : flat_ ? 6. : 4.;
vec3 dc = texture(uC, vec3(dq, layer)).rgb, dn = texture(uN, vec3(dq, layer)).rgb;
vec3 col = vColor.rgb * fc.rgb * dc * (tile > .5 ? 1.75 : flat_ ? 1.4 : 1.18);
float grime = ns(vec2(dot(vG.xz, vec2(1.7)), vG.y * .35)) * .6 + ns(vG.xz * .5 + vG.y) * .4; col *= mix(.82, 1.06, grime);
gNor = vec3((fn.xy * 2. - 1.) * 1.1 + (dn.xy * 2. - 1.) * (tile > .5 ? 1. : .55) * (1. - glass), 1.) ; gRough = mix(dn.z, .06 + fn.z * .1, glass);
float open = max(N0.y, 0.); gRough = mix(gRough, gRough * .4, uWet * open); col *= 1. - uWet * (.12 + open * .28);
if (glass > .02) {
  vec2 cell = floor(vWall.xy); float id = hs(cell + floor(vNw.xz * 7.) * 13. + floor(vColor.rg * 91.));
  bool shop = (L > 5.5 && L < 6.5) || (L > 9.5 && L < 10.5) || (L > 25.5 && L < 26.5); float on = step(1. - (shop ? .8 : .46), id) * uNight;
  vec3 warm = mix(vec3(1., .62, .3), vec3(.95, .9, .78), step(.72, hs(cell + 4.1)));
  vec3 room = vec3(.3, .27, .24);
  ${rooms ? /* glsl */ `
  if (far < 130.) {
    vec3 o = vec3(fract(vWall.xy), 0.), d = vec3(dot(V, gT) / max(length(T), .3), dot(V, gB) / max(length(B), .3), max(-dot(V, N0), .02) / 4.);
    d.xy = mix(vec2(-1.), vec2(1.), step(0., d.xy)) * max(abs(d.xy), 1e-3);
    vec3 t3 = vec3((step(0., d.xy) - o.xy) / d.xy, 1. / d.z);
    float t = min(t3.x, min(t3.y, t3.z)); vec3 h = o + d * t; vec3 paint = mix(vec3(.62, .55, .46), vec3(.5, .56, .58), hs(cell + 9.));
    room = t == t3.y ? (d.y > 0. ? vec3(.75) : vec3(.3, .2, .12)) : t == t3.x ? paint * .8 : paint;
    if (t == t3.z) room = mix(room, vec3(.16, .13, .1), step(abs(h.x - .3 - hs(cell) * .4), .16) * step(h.y, .5 + hs(cell + 2.) * .3));
    if (shop) { // premises without a listed business: shelves, an office or an empty room, lamps in the ceiling
      float s = hs(cell + 11.), fine = smoothstep(.12, .03, fwidth(vWall.x));
      if (t == t3.z) {
        room = mix(vec3(.66, .62, .55), vec3(.5, .53, .55), s); float b = floor(h.y * 6.), row = fract(h.y * 6.), it = floor(h.x * 20. + hs(vec2(b, s)) * 9.), pick = hs(vec2(it, b) + s * 40.);
        float on2 = step(.45, s) * step(1., b) * step(b, 4.);
        room = mix(room, mix(vec3(.5, .46, .41), .4 + .3 * cos(6.283 * (pick * 3. + vec3(0., .33, .67))), .3), on2 * mix(.45, step(row, .3 + pick * .45) * step(.2, pick), fine)); room = mix(room, vec3(.24, .19, .15), on2 * step(.9, row) * fine);
        room = mix(room, vec3(.3, .25, .2), step(s, .45) * step(h.y, .27) * step(.16, h.x) * step(h.x, .84));
      } else if (t == t3.y) room = d.y > 0. ? mix(vec3(.72), vec3(1.7, 1.6, 1.4), step(abs(fract(h.x * 2.) - .5), .07) * step(abs(h.z - .5), .3)) : vec3(.4, .36, .32);
      else room = mix(vec3(.6, .57, .52), vec3(.5, .52, .53), s);
    }
    { // things standing halfway into the room, so it has depth when one walks past
      bool desk = (L > 1.5 && L < 2.5) || (L > 8.5 && L < 9.5) || (L > 12.5 && L < 13.5) || (L > 15.5 && L < 16.5); float s = hs(cell + 21.), s2 = hs(cell + 33.), u = 1.; vec2 hit; vec3 what = room;
      if (t == t3.y && d.y > 0. && desk) room = mix(vec3(.74), vec3(1.6, 1.62, 1.6), step(abs(fract(h.x * 1.) - .5), .3) * step(abs(fract(h.z * 3.) - .5), .12));
      if (t == t3.y && d.y < 0. && !desk && !shop) { vec2 rg = abs(h.xz - vec2(.5, .45)); if (max(rg.x / .36, rg.y / .3) < 1.) room = mix(vec3(.45, .16, .12), vec3(.2, .27, .33), s) * (max(rg.x / .36, rg.y / .3) > .84 ? 1.5 : 1.); else room *= .85 + .3 * step(.5, fract(h.x * 5. + floor(h.z * 3.) * .5)); }
      if (t == t3.x && !desk && !shop) { vec2 q = vec2(h.z, h.y) - vec2(.55, .62); if (abs(q.x) < .16 && abs(q.y) < .13) room = abs(q.x) > .135 || abs(q.y) > .11 ? vec3(.35, .25, .14) : .35 + .3 * cos(6.283 * (s2 + q.x * 2. + vec3(0., .3, .6))); }
      for (int k = 0; k < 2; k++) { float z = k == 0 ? .34 : .68, tt = z / d.z; if (tt > t) break; hit = o.xy + d.xy * tt; vec2 q = hit; bool on_ = false; vec3 c = vec3(.3);
        if (desk) { q.x = fract(q.x + s * .5 + (k == 0 ? 0. : .37)); if (abs(q.y - .27) < .012 && abs(q.x - .5) < .4) { on_ = true; c = vec3(.62, .52, .4); } else if (q.y < .27 && abs(abs(q.x - .5) - .37) < .012) { on_ = true; c = vec3(.2); } else if (abs(q.x - .36) < .13 && abs(q.y - .39) < .075) { on_ = true; c = abs(q.x - .36) < .12 && abs(q.y - .39) < .065 ? vec3(.12, .2, .3) + step(.5, fract(q.y * 40.)) * .25 * step(.3, hs(floor(vec2(q.x * 30., q.y * 40.)))) : vec3(.04); } else if (abs(q.x - .7) < .08 && q.y < .46 && q.y > .12) { on_ = true; c = mix(vec3(.12, .13, .15), vec3(.16, .3, .42), s2); } else if (k == 1 && abs(q.x - .12) < .06 && q.y < .5 && hs(floor(q * 40.)) > .35) { on_ = true; c = vec3(.09, .22, .08); } }
        else if (shop) { if (s < .5) { q.x = fract(q.x * 1.5 + s * 3.); if (q.y < .3 && abs(q.x - .5) < .3) { on_ = true; c = q.y > .27 ? vec3(.6, .45, .3) : vec3(.34, .24, .16); } else if (q.y < .3 + .16 * hs(vec2(floor(q.x * 9.), s)) && abs(q.x - .5) < .28) { on_ = true; c = .4 + .3 * cos(6.283 * (hs(vec2(floor(q.x * 9.), 4.)) + vec3(0., .33, .67))); } } }
        else if (k == 0 ? s2 > .35 : s2 < .7) { float m = .3 + .4 * s; if (k == 1 && abs(q.x - m) < .27 && q.y < .3) { on_ = true; c = mix(vec3(.42, .2, .14), vec3(.25, .33, .36), s2) * (q.y > .17 ? 1.05 : .8) * (abs(fract((q.x - m) * 5.5) - .5) > .46 ? .7 : 1.); } else if (k == 0 && abs(q.x - m) < .16 && abs(q.y - .24) < .012) { on_ = true; c = vec3(.5, .34, .2); } else if (k == 0 && q.y < .24 && abs(abs(q.x - m) - .13) < .01) { on_ = true; c = vec3(.3, .2, .12); } else if (k == 0 && length((q - vec2(m, .31)) * vec2(1., .8)) < .055) { on_ = true; c = mix(vec3(.12, .3, .1), vec3(.8, .75, .65), step(q.y, .285)); } else if (k == 1 && abs(q.x - fract(m + .42)) < .055 + (.62 - q.y) * .25 && q.y > .52 && q.y < .62) { on_ = true; c = vec3(1.25, 1.05, .75); } else if (k == 1 && abs(q.x - fract(m + .42)) < .008 && q.y < .53) { on_ = true; c = vec3(.15); } }
        if (on_) { room = c; h.z = z; break; } }
    }
    room *= mix(1.15, .5, h.z);
  }` : ''}
  float cur = shop ? 0. : step(abs(fract(vWall.x) - .5) , .5) * step(.55, hs(cell + 7.)) * smoothstep(.02, .0, abs(abs(fract(vWall.x) - .5) - .19) - .055);
  room = mix(room, vec3(.8, .77, .7), cur * .8);
  gGlow = glass * room * (warm * on * (shop ? 1.5 : 1.15) + uDay * .16);
  float coat = step(12.5, L) * step(L, 13.5) + step(15.5, L) * step(L, 16.5); // coated office glass mirrors the sky
  gMetal = glass * coat * .62; gGlow *= 1. - coat * .5; col = mix(col, mix(vec3(.012), vec3(.42, .52, .6), coat), glass);
}
col = mix(vec3(dot(col, vec3(.3, .55, .15))), col, .74);
col = mix(col, vec3(.8, .84, .9), uSnow * smoothstep(.45, .75, N0.y) * (1. - glass) * smoothstep(.2, .5, ns(vG.xz * .7) + .2));
diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gRough, .04, 1.);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gT * gNor.x + gB * gNor.y, 0.)).xyz * faceDirection * smoothstep(160., 30., far));')
      .replace('#include <emissivemap_fragment>', `${LIT}
totalEmissiveRadiance += gGlow;`);
  };
  m.customProgramCacheKey = () => `wall${rooms}`;
  return m;
}

/** Rooms of the apartment (from and to, along and out) and the light in each. */
export const ROOMS = 8;
export const homeUniforms = { uRoom: { value: Array.from({ length: ROOMS }, () => new THREE.Vector4()) }, uTone: { value: Array.from({ length: ROOMS }, () => new THREE.Vector3(1, 0.93, 0.82)) }, uFrame: { value: new THREE.Vector4() }, uOut: { value: new THREE.Vector2() } };
export const HOME = `uniform vec4 uRoom[${ROOMS}]; uniform vec3 uTone[${ROOMS}]; uniform vec4 uFrame; uniform vec2 uOut;
vec3 homeTone(vec3 g) { vec2 q = g.xz - uFrame.xy; float a = dot(q, uFrame.zw), d = dot(q, uOut), w = 1e-4; vec3 s = vec3(0.); for (int i = 0; i < ${ROOMS}; i++) { vec4 r = uRoom[i]; vec2 o = max(max(vec2(r.x - a, r.z - d), vec2(a - r.y, d - r.w)), 0.); float k = exp(-(o.x + o.y) * 3.); s += uTone[i] * k; w += k; } return s / w; }`;
/** Plain painted things: street objects, cars, the taxi. Parts coloured above 1 are lamps. */
/** `fill` is steady room light, for furniture indoors. */
export function propMaterial(roughness: number, metalness = 0, fill = 0, home = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    shared(s); if (home) Object.assign(s.uniforms, homeUniforms); s.vertexShader = VERT(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `${GLSL}\n${home ? HOME : ''}`)
      .replace('#include <color_fragment>', home ? `#include <color_fragment>
{ vec2 hq = vG.xz - uFrame.xy; vec3 hp = vec3(dot(hq, uFrame.zw), vG.y, dot(hq, uOut)); float hd = smoothstep(9., 1.5, distance(vG, cameraPosition)); vec3 hc = vColor.rgb; bool wood = hc.r > hc.b * 1.9 && hc.r < .75 && hc.g > hc.b * 1.15 && hc.g < hc.r * .82;
  if (wood) { float wv = ns(vec2(hp.x * .9, hp.z * 5. + hp.y * 5.)) * 5., gr = ns(vec2(hp.x * 2.2 + wv * .15, (hp.z + hp.y) * 46. + wv)), pore = ns(vec2(hp.x * 9., (hp.z + hp.y) * 190.)); diffuseColor.rgb *= mix(1., (.74 + .4 * gr) * (.88 + .2 * pore), hd); }
  else if (${roughness > 0.85 ? 'true' : 'false'}) { float wx = sin(hp.x * 900. + hp.y * 500.), wz = sin(hp.z * 900. - hp.y * 500.); diffuseColor.rgb *= mix(1., .9 + .1 * wx * wz + .16 * (ns(hp.xz * 60. + hp.y * 40.) - .5), smoothstep(3.5, .8, distance(vG, cameraPosition))) * (.94 + .1 * ns(hp.xz * 3. + hp.y * 4.)); } }` : '#include <color_fragment>')
      .replace('#include <emissivemap_fragment>', 'float bulb = step(1.5, vColor.r); diffuseColor.rgb = min(diffuseColor.rgb, vec3(1.));\n#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * lamp(vG) * (1. - bulb) + bulb * uNight * vec3(1., .72, .4) * 7.;' + (fill ? `\n{ vec3 tone = ${home ? 'homeTone(vG)' : 'vec3(1., .93, .82)'}; totalEmissiveRadiance += diffuseColor.rgb * tone * ${fill.toFixed(2)} + bulb * tone * 2.4; }` : ''));
  };
  m.customProgramCacheKey = () => `prop${fill}${home}`;
  return m;
}

/** Leaves and crowns. Sways a little, and keeps the round shading on both sides of a card. */
export function leafMaterial(map: THREE.Texture | null) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, map, alphaTest: map ? 0.36 : 0, side: map ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = (s) => {
    shared(s);
    s.vertexShader = VERT(s.vertexShader).replace('#include <common>', '#include <common>\nuniform float uTime, uWind, uDrift;')
      .replace('#include <project_vertex>', 'float gust = .5 + .5 * sin(uDrift * 2.2 - vG.x * .045 - vG.z * .02), y2 = position.y * position.y; vec3 along = vec3(1., 0., .3), across = vec3(-.3, 0., 1.); float tallness = 1.;\n#ifdef USE_INSTANCING\nmat3 turnM = mat3(instanceMatrix); tallness = length(turnM[1]);\n#endif\nvec3 push = along * (y2 * tallness * uWind * uWind * (.05 + .1 * gust) + y2 * tallness * (.003 + uWind * .014) * sin(uTime * (1.3 + uWind * 1.6) + vG.x * .3 + vG.z * .2)) + across * y2 * tallness * (.003 + uWind * .012) * cos(uTime * (1.1 + uWind) + vG.z * .3);\npush += (along * sin(uTime * (3.5 + uWind * 7.) + vG.z * 2. + position.x * 9.) + vec3(0., 1., 0.) * sin(uTime * (4. + uWind * 6.) + vG.x * 2.3 + position.z * 9.)) * uWind * .16 * smoothstep(.3, .6, position.y);\n#ifdef USE_INSTANCING\ntransformed += vec3(dot(turnM[0], push) / dot(turnM[0], turnM[0]), dot(turnM[1], push) / dot(turnM[1], turnM[1]), dot(turnM[2], push) / dot(turnM[2], turnM[2]));\n#else\ntransformed += push;\n#endif\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${map ? 'if (vMapUv.x < .07) { float ring = (vMapUv.x - .008) / .058, near = smoothstep(45., 12., distance(vG, cameraPosition)), wob = ns(vec2(ring * 9., vG.y * 1.6)) * 1.4, r1 = abs(ns(vec2(ring * 26. + wob, vG.y * 2.2)) - .5) * 2., r2 = ns(vec2(ring * 60., vG.y * 9.)); diffuseColor.rgb *= mix(.8, .42 + .75 * smoothstep(.05, .4, r1) * (.75 + .5 * r2), near); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .24, .1), .45 * smoothstep(.55, .75, ns(vec2(ring * 5., vG.y * .7) + 3.)) * near); }' : ''}\ndiffuseColor.rgb *= ${map ? '1.' : '.62 + .75 * ns(vG.xz * 2.1 + vG.y * 1.7) * ns(vG.xy * 3.3 + vG.z)'};\nfloat turned = ns(floor(vG.xz / 9.) * 1.7 + 3.); float lum0 = dot(diffuseColor.rgb, vec3(.35, .55, .1)); diffuseColor.rgb = mix(diffuseColor.rgb, lum0 * mix(vec3(2.6, 1.5, .25), vec3(2.3, .75, .2), smoothstep(.3, .7, turned)), uAutumn * smoothstep(.15, .4, turned)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .76, .82), uSnow * .62 * ns(vG.xz * 3. + vG.y * 2.)); diffuseColor.rgb = mix(diffuseColor.rgb, lum0 * vec3(1.25, 1.1, .95), uSnow * .45);`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', LIT);
  };
  m.customProgramCacheKey = () => `leaf${!!map}`;
  return m;
}
/** Grass blades: short, coloured like the lawn under them, and pressed down by the gusts that run across the field. */
export function grassMaterial(reach: number) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    shared(s);
    s.vertexShader = VERT(s.vertexShader).replace('#include <common>', '#include <common>\nuniform float uTime, uWind, uDrift, uSnow;')
      .replace('#include <project_vertex>', `float away = distance(vG.xz, cameraPosition.xz), tall = position.y * smoothstep(${reach.toFixed(1)}, ${(reach * 0.55).toFixed(1)}, away) * (1. - uSnow * .75);
float wave = sin(uDrift * 2.6 - vG.x * .55 - vG.z * .22) * .5 + sin(uDrift * 4.1 - vG.x * 1.3 + vG.z * .6) * .25 + .5, lean = tall * tall * uWind * (.5 + wave) * 1.5 + tall * sin(uTime * (2. + uWind * 9.) + vG.x * 5. + vG.z * 7.) * (.03 + uWind * .16);
vec3 bent = (modelMatrix * instanceMatrix * vec4(position.x, tall / (1. + lean * lean * 2.2), position.z, 1.)).xyz; bent.x += lean * .17; bent.z += lean * .06;
vec4 mvPosition = viewMatrix * vec4(bent, 1.); gl_Position = projectionMatrix * mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', GLSL).replace('#include <color_fragment>', '#include <color_fragment>\nfloat l0 = dot(diffuseColor.rgb, vec3(.35, .55, .1)); diffuseColor.rgb = mix(diffuseColor.rgb, l0 * vec3(1.7, 1.25, .5), uAutumn * .45); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.75, .79, .85), uSnow * .6); diffuseColor.rgb *= 1. - uWet * .18;')
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <emissivemap_fragment>', LIT);
  };
  m.customProgramCacheKey = () => `grass${reach}`;
  return m;
}
/** Moving water: ripples that run with the wind, rings of rain, and the sky in it. */
export function waterMaterial(colour = '#2c6a72') {
  const m = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.05, metalness: 0.15, transparent: true, opacity: 0.86 });
  m.onBeforeCompile = (s) => {
    shared(s); s.vertexShader = VERT(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', GLSL)
      .replace('#include <normal_fragment_maps>', `vec2 P = vG.xz; vec2 a = P * 2.1 + uDrift * vec2(.5, .2) + uTime * .22, b = P * 5.3 - uTime * vec2(.35, .5); float e = .12;
vec2 slope = vec2(ns(a + vec2(e, 0.)) - ns(a - vec2(e, 0.)), ns(a + vec2(0., e)) - ns(a - vec2(0., e))) * .9 + vec2(ns(b + vec2(e, 0.)) - ns(b - vec2(e, 0.)), ns(b + vec2(0., e)) - ns(b - vec2(0., e))) * .6;
float ring = sin(length(fract(P * 1.7) - .5) * 60. - uTime * 12.) * exp(-length(fract(P * 1.7) - .5) * 9.) * step(.4, hs(floor(P * 1.7) + floor(uTime * 1.9))) * uWet; slope += ring * .3;
normal = normalize(normal + (viewMatrix * vec4(-slope.x, 0., -slope.y, 0.)).xyz * (.35 + uWind * .5) * smoothstep(120., 10., length(vG - cameraPosition)));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat net = abs(ns(vG.xz * 3.1 + uTime * .5) - ns(vG.xz * 3.1 - uTime * .4 + 7.)); totalEmissiveRadiance += diffuseColor.rgb * (lamp(vG) + smoothstep(.09, .0, net) * uDay * .35);');
  };
  m.customProgramCacheKey = () => 'water'; return m;
}
export const grey = (v: string) => { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d')!; g.fillStyle = v; g.fillRect(0, 0, 1, 1); return new THREE.CanvasTexture(c); };
