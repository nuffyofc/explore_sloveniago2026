import * as THREE from 'three';
import { shared } from './materials';

const COMMON = /* glsl */ `uniform vec3 uDay; uniform float uTime, uNight; varying vec2 vQ; varying vec3 vP;
float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + 1.), f.x), f.y); }`;
const VERTEX = 'attribute vec2 q; varying vec2 vQ; varying vec3 vP; void main(){ vQ = q; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
export interface Basin { a0: number; a1: number; d0: number; d1: number; round?: boolean; deep: number; tint: [number, number, number]; jets?: [a: number, d: number, r: number][]; froth?: { value: number } }

/** Water in a tiled basin: the bottom is bent by the ripples, lamps glow under water at night, and jets make it foam. Corners of the sheet come from `at`. */
export function pond(b: Basin, at: (a: number, d: number) => number[], U: THREE.Vector3, N: THREE.Vector3) {
  const pos: number[] = [], q: number[] = [], add = (...l: [number, number][]) => { for (const [a, d] of l) { pos.push(...at(a, d)); q.push(a, d); } }, ca = (b.a0 + b.a1) / 2, cd = (b.d0 + b.d1) / 2, r = (b.a1 - b.a0) / 2;
  if (b.round) for (let i = 0; i < 48; i++) add([ca, cd], [ca + Math.cos(i * 0.1309) * r, cd + Math.sin(i * 0.1309) * r], [ca + Math.cos((i + 1) * 0.1309) * r, cd + Math.sin((i + 1) * 0.1309) * r]); else add([b.a0, b.d0], [b.a1, b.d0], [b.a1, b.d1], [b.a0, b.d0], [b.a1, b.d1], [b.a0, b.d1]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('q', new THREE.Float32BufferAttribute(q, 2)); const jets = Array.from({ length: 6 }, (_, i) => new THREE.Vector3(...(b.jets?.[i] ?? [0, 0, -1])));
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { U: { value: U }, N: { value: N }, B: { value: new THREE.Vector4(b.a0, b.a1, b.d0, b.d1) }, round: { value: b.round ? r : 0 }, deep: { value: b.deep }, tint: { value: new THREE.Vector3(...b.tint) }, J: { value: jets }, froth: b.froth ?? { value: 1 } }, vertexShader: VERTEX,
    fragmentShader: /* glsl */ `${COMMON}
uniform vec3 U, N, tint, J[6]; uniform vec4 B; uniform float deep, round, froth;
float hgt(vec2 p){ return nz(p * 1.3 + uTime * vec2(.3, .17)) + .5 * nz(p * 3.1 - uTime * vec2(.26, .4)) + .25 * nz(p * 7. + uTime * .7); }
void main(){
  vec3 w = normalize(vP - cameraPosition), v = vec3(dot(w, U), w.y, dot(w, N)); float far = length(vP - cameraPosition), e = .06, foam = 0.;
  for (int i = 0; i < 6; i++) if (J[i].z > 0.) { float k = length(vQ - J[i].xy) / J[i].z; foam += exp(-k * k * 2.2); } foam = min(1., foam) * froth;
  vec2 g = vec2(hgt(vQ + vec2(e, 0.)) - hgt(vQ - vec2(e, 0.)), hgt(vQ + vec2(0., e)) - hgt(vQ - vec2(0., e))) / (2. * e) * (.05 + .16 * foam) * smoothstep(40., 2., far);
  vec3 r = refract(v, normalize(vec3(-g.x, 1., -g.y)), .75); float t = deep / max(.08, -r.y); vec2 f = vQ + r.xz * t, c = (B.xz + B.yw) * .5; bool side = round > 0. ? length(f - c) > round : f.x < B.x || f.x > B.y || f.y < B.z || f.y > B.w; vec2 k = clamp(f, B.xz, B.yw);
  vec2 tl = abs(fract(k * 6.) - .5); vec3 base = tint * (1. - .16 * smoothstep(.42, .5, max(tl.x, tl.y)) * smoothstep(9., 2., far)) * (side ? 1.16 : 1.); float ca = pow(1. - abs(nz(k * 2.2 + uTime * .4) - nz(k * 2.2 - uTime * .33 + 7.)), 9.); base += ca * .2 * vec3(.7, 1., .95);
  vec2 lp = vec2(mod(k.x - B.x, 3.) - 1.5, mod(k.y - B.z, 2.6) - 1.3); base += exp(-dot(lp, lp) * 6.) * vec3(.75, .95, .9) * (.22 + .8 * uNight); base *= exp(-t * vec3(.3, .06, .045)) * (.82 - .3 * uNight);
  vec3 q = reflect(v, normalize(vec3(-g.x * 1.6, 1., -g.y * 1.6))); vec3 sky = uDay * .42 + vec3(.012, .018, .035), s = mix(vec3(.36, .35, .32) * (.55 + .45 * (1. - uNight)), sky, smoothstep(.42, .08, abs(q.y))); float F = .025 + .975 * pow(1. - max(0., -v.y), 5.);
  vec3 o = mix(base, s, F); float bub = smoothstep(.42, .8, nz(vQ * 31. + vec2(uTime * 2.1, -uTime * 1.7)) * .6 + nz(vQ * 78. - uTime * 3.2) * .55); o = mix(o, vec3(.86, .93, .93) * (.75 - .35 * uNight), foam * (.34 + .66 * bub));
  gl_FragColor = vec4(o, 1.);${END}` });
  shared(m as unknown as { uniforms: Record<string, THREE.IUniform> }); return new THREE.Mesh(geo, m);
}

/** Falling water: strips given by a top and a bottom line, streaked and torn at the edges. `q` runs across in metres and down in metres. */
export function fall(top: number[][], bottom: number[][], wide: number, high: number) {
  const pos: number[] = [], q: number[] = [], n = top.length - 1; for (let i = 0; i < n; i++) { const u = (i / n) * wide, v = ((i + 1) / n) * wide; for (const [p, x, y] of [[top[i], u, 0], [top[i + 1], v, 0], [bottom[i + 1], v, high], [top[i], u, 0], [bottom[i + 1], v, high], [bottom[i], u, high]] as [number[], number, number][]) { pos.push(...p); q.push(x, y); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('q', new THREE.Float32BufferAttribute(q, 2));
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { S: { value: new THREE.Vector2(wide, high) } }, vertexShader: VERTEX, fragmentShader: /* glsl */ `${COMMON}
uniform vec2 S; void main(){ float y = vQ.y / S.y, fallen = vQ.y * .8 - uTime * 3.2, st = nz(vec2(vQ.x * 9., fallen)) * .55 + nz(vec2(vQ.x * 27., fallen * 1.9)) * .45, a = smoothstep(.12 + .3 * y, .75, st) * .75 + .16; vec3 c = mix(vec3(.52, .74, .78), vec3(.95, .99, 1.), smoothstep(.35, .8, st)) * (.28 + .6 * max(uDay.g, .35 * uNight)); gl_FragColor = vec4(c, a);${END}` });
  shared(m as unknown as { uniforms: Record<string, THREE.IUniform> }); const o = new THREE.Mesh(geo, m); o.renderOrder = 3; return o;
}
