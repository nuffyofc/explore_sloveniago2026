import * as THREE from 'three';
import { shared } from './materials';

const COMMON = /* glsl */ `uniform vec3 uDay; uniform float uTime, uNight; varying vec2 vQ; varying vec3 vP;
float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + 1.), f.x), f.y); }`;
const VERTEX = 'attribute vec2 q; varying vec2 vQ; varying vec3 vP; void main(){ vQ = q; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';
export interface Basin { a0: number; a1: number; d0: number; d1: number; round?: boolean; deep: number; tint: [number, number, number]; jets?: [a: number, d: number, r: number][]; froth?: { value: number };
  /** Where falling water hits: place, how far it scatters, force. */
  drops?: [a: number, d: number, spread: number, force: number][]; stone?: boolean; outline?: [number, number][] }
interface Pond { mesh: THREE.Mesh; b: Basin; o: THREE.Vector3; U: THREE.Vector3; N: THREE.Vector3; u: Record<string, THREE.IUniform>; far: number }

/** Every sheet of water there is; `waters.update` picks the one nearest to the visitor. */
const ALL: Pond[] = [], NONE = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); NONE.needsUpdate = true;
/** The mirror image and the travelling waves, shared by all sheets. */
const LINK = { mirror: { value: NONE as THREE.Texture }, mirrorAt: { value: new THREE.Matrix4() } };

/** Water in a basin. Ripples follow the laws of real water (long waves run faster), light is bent down to the floor and the walls and gathers there in bright nets, deep water swallows red first,
 *  and the surface mirrors the room or the square. Corners of the sheet come from `at`; `far` = metres from which it is seen. */
export function pond(b: Basin, at: (a: number, d: number) => number[], U: THREE.Vector3, N: THREE.Vector3, far = 1e9) {
  const pos: number[] = [], q: number[] = [], add = (...l: [number, number][]) => { for (const [a, d] of l) { pos.push(...at(a, d)); q.push(a, d); } }, ca = (b.a0 + b.a1) / 2, cd = (b.d0 + b.d1) / 2, r = (b.a1 - b.a0) / 2, ring = b.outline ?? (b.round ? Array.from({ length: 48 }, (_, i): [number, number] => [ca + Math.cos(i * 0.1309) * (r + 0.09), cd + Math.sin(i * 0.1309) * (r + 0.09)]) : null);
  if (ring) ring.forEach((p, i) => add([ca, cd], p, ring[(i + 1) % ring.length])); else add([b.a0, b.d0], [b.a1, b.d0], [b.a1, b.d1], [b.a0, b.d0], [b.a1, b.d1], [b.a0, b.d1]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('q', new THREE.Float32BufferAttribute(q, 2)); const jets = Array.from({ length: 6 }, (_, i) => new THREE.Vector3(...(b.jets?.[i] ?? [0, 0, -1])));
  const u: Record<string, THREE.IUniform> = { U: { value: U }, N: { value: N }, B: { value: new THREE.Vector4(b.a0, b.a1, b.d0, b.d1) }, round: { value: b.round ? r : 0 }, deep: { value: b.deep }, tint: { value: new THREE.Vector3(...b.tint) }, J: { value: jets }, froth: b.froth ?? { value: 1 }, stone: { value: b.stone ? 1 : 0 }, sim: { value: NONE }, simOn: { value: 0 }, mirrorOn: { value: 0 }, ...LINK };
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: u, vertexShader: VERTEX, fragmentShader: /* glsl */ `${COMMON}
uniform vec3 U, N, tint, J[6]; uniform vec4 B; uniform float deep, round, froth, stone, simOn, mirrorOn; uniform sampler2D sim, mirror; uniform mat4 mirrorAt;
// slope of the surface (g) and how it curves (c: aa, dd, ad): ten running waves, each at the speed real water gives it, plus the simulated ones
void surface(vec2 p, float far, out vec2 g, out vec3 c){
  g = vec2(0.); c = vec3(0.); vec2 q = p + .22 * vec2(sin(p.y * 1.3 + uTime * .21), cos(p.x * 1.1 - uTime * .17)); float k = mix(3.4, 7., stone);
  for (int i = 0; i < 10; i++) { float n = float(i), a = n * 2.399 + .6, s = .017 * exp(-k * far * .0045), h = dot(vec2(cos(a), sin(a)), q) * k - sqrt(9.81 * k * tanh(k * deep)) * uTime * .8 + n * 1.9; vec2 d = vec2(cos(a), sin(a)); g += d * s * cos(h); c -= vec3(d * d, d.x * d.y) * s * k * sin(h); k *= 1.3; }
  if (simOn > .001) { vec2 z = B.yw - B.xz, e = 1.5 / vec2(textureSize(sim, 0)), t = (p - B.xz) / z, w = e * z; float o = texture2D(sim, t).r, l = texture2D(sim, t - vec2(e.x, 0.)).r, r = texture2D(sim, t + vec2(e.x, 0.)).r, n = texture2D(sim, t - vec2(0., e.y)).r, f = texture2D(sim, t + vec2(0., e.y)).r; g += simOn * vec2(r - l, f - n) / (2. * w); c += simOn * vec3((l + r - 2. * o) / (w.x * w.x), (n + f - 2. * o) / (w.y * w.y), 0.) * .5; }
}
void main(){
  vec3 w = normalize(vP - cameraPosition), v = vec3(dot(w, U), w.y, dot(w, N)); float far = length(vP - cameraPosition), foam = 0.; vec2 g, z = (B.xz + B.yw) * .5; vec3 c;
  for (int i = 0; i < 6; i++) if (J[i].z > 0.) { float k = length(vQ - J[i].xy) / J[i].z; foam += exp(-k * k * 2.2); } foam = min(1., foam) * froth;
  surface(vQ, far, g, c); if (foam > .02) { vec2 a = vQ * 6. + uTime * vec2(1.3, -1.7); g += foam * .5 * vec2(nz(a + .2) - nz(a - .2), nz(a + vec2(.2, -.2)) - nz(a + vec2(-.2, .2))); } g *= smoothstep(90., 12., far) * .8 + .2;
  vec3 n = normalize(vec3(-g.x, 1., -g.y));
  // the bent ray goes on to the floor or to a wall
  vec3 r = refract(v, n, .7502); if (r.y > -.05) r.y = -.05; float tf = deep / -r.y, tw = 1e9; vec2 p0 = vQ;
  if (round > 0.) { vec2 o = p0 - z; float a = dot(r.xz, r.xz) + 1e-6, h = dot(o, r.xz), e = dot(o, o) - round * round; tw = (-h + sqrt(max(0., h * h - a * e))) / a; }
  else { vec2 s = vec2(r.x > 0. ? B.y : B.x, r.z > 0. ? B.w : B.z), t = (s - p0) / (r.xz + vec2(1e-6)); tw = max(0., min(t.x, t.y)); }
  bool wall = tw < tf; float t = min(tf, tw), down = -r.y * t; vec2 k = p0 + r.xz * t;
  vec2 e = round > 0. ? vec2(atan(k.y - z.y, k.x - z.x) * round, down) : abs(k.x - B.x) < .01 || abs(k.x - B.y) < .01 ? vec2(k.y, down) : vec2(k.x, down), tile = wall ? e : k;
  vec2 tl = abs(fract(tile * mix(6., 9., stone)) - .5); float pale = .92 + .12 * h1(floor(tile * mix(6., 9., stone))); vec3 base = tint * pale * (1. - .2 * smoothstep(.43, .49, max(tl.x, tl.y)) * smoothstep(12., 2., far));
  if (stone > .5) { base *= .82 + .3 * nz(k * 5.); vec2 cell = floor(k * 4.5), at = fract(k * 4.5) - .5 - (vec2(h1(cell), h1(cell + 9.)) - .5) * .6; float coin = step(.8, h1(cell + 3.)) * smoothstep(.085, .06, length(at)); if (!wall) base = mix(base, h1(cell + 5.) > .4 ? vec3(.75, .5, .16) : vec3(.62, .62, .6), coin); }
  // light gathers where the waves above work like lenses
  vec2 g2; vec3 c2; surface(k, far * .5, g2, c2); float lens = .25 * down * 3.2, det = (1. + lens * c2.x) * (1. + lens * c2.y) - lens * lens * c2.z * c2.z, light = min(3.2, 1. / max(.22, abs(det)));
  float corner = wall ? smoothstep(0., .5, deep - down) * .35 + .65 : 1.; if (!wall) { float edge = round > 0. ? round - length(k - z) : min(min(k.x - B.x, B.y - k.x), min(k.y - B.z, B.w - k.y)); corner = .68 + .32 * smoothstep(0., .55, edge); }
  float day = 1. - uNight; vec3 lit = stone > .5 ? uDay * .8 + vec3(.05, .042, .03) : vec3(.86 - .34 * uNight); base *= lit * corner * (wall ? .9 : 1.) * mix(1., light, (stone > .5 ? .5 : .42) * (stone > .5 ? .15 + .85 * day : .55 + .45 * day));
  if (stone < .5) { vec2 lp = vec2(mod(k.x - B.x, 3.) - 1.5, mod(k.y - B.z, 2.6) - 1.3); base += exp(-dot(lp, lp) * 6.) * vec3(.75, .95, .9) * (.1 + .8 * uNight) * (wall ? 0. : 1.); } else base += vec3(.5, .42, .28) * uNight * .22 * exp(-down);
  vec3 swallow = exp(-(t + down * .6) * vec3(.42, .075, .05)); vec3 milk = tint * lit * vec3(.35, .62, .7); base = base * swallow + milk * (1. - swallow) * .55;
  // the surface: mirror image, shaken by the waves
  float cosv = clamp(dot(-v, n), 0., 1.), F = .02 + .98 * pow(1. - cosv, 5.); vec3 q = reflect(v, n); q.y = abs(q.y); vec3 sky = stone > .5 ? mix(uDay * vec3(.62, .68, .74), uDay * vec3(.2, .36, .62), smoothstep(.05, .8, q.y)) + vec3(.012, .015, .028) : mix(vec3(.5, .49, .46) * (.55 + .45 * day), uDay * .5 + vec3(.012, .018, .035), smoothstep(.4, .1, q.y));
  if (mirrorOn > .001) { vec4 h = mirrorAt * vec4(vP, 1.); vec2 a = h.xy / h.w, l = 1. / vec2(textureSize(mirror, 0)); float push = .55 / (1. + far * .12); a += vec2(dot(g, vec2(dot(U, viewMatrixRow()), dot(N, viewMatrixRow()))), length(g) * sign(g.x + g.y) * .6 + dot(g, v.xz) * 1.4) * push; a = clamp(a, .004, .996); vec3 s = texture2D(mirror, a).rgb * .4 + .15 * (texture2D(mirror, a + l * vec2(1.5, 0.)).rgb + texture2D(mirror, a - l * vec2(1.5, 0.)).rgb + texture2D(mirror, a + l * vec2(0., 1.5)).rgb + texture2D(mirror, a - l * vec2(0., 1.5)).rgb); sky = mix(sky, min(s, vec3(6.)), mirrorOn); }
  vec3 o = mix(base, sky, F); float bub = smoothstep(.42, .8, nz(vQ * 31. + vec2(uTime * 2.1, -uTime * 1.7)) * .6 + nz(vQ * 78. - uTime * 3.2) * .55); o = mix(o, vec3(.86, .93, .93) * (stone > .5 ? lit : vec3(.8 - .35 * uNight)), foam * (.2 + .7 * bub));
  gl_FragColor = vec4(o, 1.);${END}`.replace(/viewMatrixRow\(\)/g, 'vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0])') });
  shared(m as unknown as { uniforms: Record<string, THREE.IUniform> }); const mesh = new THREE.Mesh(geo, m); ALL.push({ mesh, b, o: new THREE.Vector3(...(at(0, 0) as [number, number, number])), U, N, u, far }); return mesh;
}

/** Waves on a grid: every point is pulled to the mean of its neighbours, so they travel, cross and come back from the walls. */
class Ripples {
  private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private m: THREE.ShaderMaterial; private hits = Array.from({ length: 8 }, () => new THREE.Vector4());
  constructor(private n: number) {
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }; this.a = new THREE.WebGLRenderTarget(n, n, o); this.b = this.a.clone();
    this.m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { was: { value: null }, size: { value: new THREE.Vector2() }, k: { value: new THREE.Vector2() }, round: { value: 0 }, wipe: { value: 0 }, H: { value: this.hits } }, vertexShader: 'varying vec2 t; void main(){ t = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: /* glsl */ `varying vec2 t; uniform sampler2D was; uniform vec2 size, k; uniform float round, wipe; uniform vec4 H[8];
float at(vec2 q, float own){ return round > .5 && length(q - .5) > .5 ? own : texture2D(was, q).r; }
void main(){ vec2 e = 1. / vec2(textureSize(was, 0)); vec2 o = texture2D(was, t).rg; float l = k.x * (at(t + vec2(e.x, 0.), o.x) + at(t - vec2(e.x, 0.), o.x) - 2. * o.x) + k.y * (at(t + vec2(0., e.y), o.x) + at(t - vec2(0., e.y), o.x) - 2. * o.x);
  float v = (o.y + l) * .9945, h = (o.x + v) * .9992; for (int i = 0; i < 8; i++) if (H[i].w != 0.) { vec2 d = (t - H[i].xy) * size / H[i].z; float q = dot(d, d); h += H[i].w * (1. - q) * exp(-q); }
  gl_FragColor = wipe > .5 ? vec4(0.) : vec4(clamp(h, -.12, .12), clamp(v, -.05, .05), 0., 1.); }` }); this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m)); this.m.toneMapped = false; (this.scene.children[0] as THREE.Mesh).frustumCulled = false;
  }
  get map() { return this.a.texture; }
  private pass(gl: THREE.WebGLRenderer) { this.m.uniforms.was.value = this.a.texture; gl.setRenderTarget(this.b); gl.render(this.scene, this.cam); [this.a, this.b] = [this.b, this.a]; }
  clear(gl: THREE.WebGLRenderer) { this.m.uniforms.wipe.value = 1; this.pass(gl); this.pass(gl); this.m.uniforms.wipe.value = 0; }
  /** One step of 1/120 s. hits: place and radius in metres from the corner, height in metres. */
  step(gl: THREE.WebGLRenderer, w: number, h: number, round: boolean, hits: number[][]) {
    const u = this.m.uniforms, c = 1.5 / 120, f = (s: number) => Math.min(0.24, (c / (s / this.n)) ** 2); u.size.value.set(w, h); u.k.value.set(f(w), f(h)); u.round.value = round ? 1 : 0; this.hits.forEach((v, i) => { const q = hits[i]; if (q) v.set(q[0] / w, q[1] / h, Math.max(q[2], (2.2 * Math.max(w, h)) / this.n), q[3]); else v.w = 0; }); this.pass(gl);
  }
}

/** Runs the waves of the nearest water and draws its mirror image. Phones get smaller waves and the painted sky instead of the mirror. */
class Waters {
  private rip: Ripples | null = null; private now: Pond | null = null; private rest = 0; private grown = 0; private turn = 0; private last = new THREE.Vector2(); private target: THREE.WebGLRenderTarget | null = null; private eye = new THREE.PerspectiveCamera(); private plane = 1e9;
  phone = false;
  private near(p: THREE.Vector3) { let best: Pond | null = null, d = 1e9; for (const w of ALL) { let o: THREE.Object3D | null = w.mesh, on = true; const q = this.on(w, p), away = Math.hypot(Math.max(w.b.a0 - q.x, 0, q.x - w.b.a1), Math.max(w.b.d0 - q.y, 0, q.y - w.b.d1)), up = Math.abs(p.y - w.o.y); if (w.far < 1e9) w.mesh.visible = away < w.far; while (o) { on &&= o.visible; o = o.parent; } if (on && up < 25 && away + up * 0.2 < Math.min(d, 45)) { d = away + up * 0.2; best = w; } } return best; }
  private on(w: Pond, p: THREE.Vector3) { const x = p.x - w.o.x, z = p.z - w.o.z; return new THREE.Vector2(x * w.U.x + z * w.U.z, x * w.N.x + z * w.N.z); }
  update(dt: number, gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, indoors: THREE.Object3D | null, keep: THREE.Object3D[], leaveOut: THREE.Object3D[]) {
    const w = this.near(cam.position), was = gl.getRenderTarget();
    if (w !== this.now) { if (this.now) { this.now.u.simOn.value = 0; this.now.u.sim.value = NONE; } this.now = w; this.grown = 0; if (w) { this.rip ??= new Ripples(this.phone ? 96 : 192); this.rip.clear(gl); this.last.copy(this.on(w, cam.position)); } }
    if (!w || !this.rip) { if (was !== gl.getRenderTarget()) gl.setRenderTarget(was); return; }
    const b = w.b, W = b.a1 - b.a0, H = b.d1 - b.d0, me = this.on(w, cam.position), moved = Math.min(0.2, me.distanceTo(this.last)), inside = me.x > b.a0 && me.x < b.a1 && me.y > b.d0 && me.y < b.d1 && Math.abs(cam.position.y - w.o.y) < 1; this.last.copy(me);
    this.rest = Math.min(0.05, this.rest + dt); let first = true; while (this.rest >= 1 / 120) { this.rest -= 1 / 120; const hits: number[][] = []; if (inside && first) hits.push([me.x - b.a0, me.y - b.d0, 0.3, -Math.min(0.03, moved * 0.22) - 0.0006 * Math.sin(performance.now() * 0.004)]); for (const [a, d, s, f] of b.drops ?? []) { if (hits.length > 7) break; if (Math.random() < 0.3) hits.push([a + (Math.random() - 0.5) * 2 * s - b.a0, d + (Math.random() - 0.5) * 2 * s - b.d0, 0.07 + Math.random() * 0.08, (Math.random() - 0.65) * f * (b.froth?.value ?? 1)]); } this.rip.step(gl, W, H, !!b.round, hits); first = false; }
    this.grown = Math.min(1, this.grown + dt * 1.5); w.u.sim.value = this.rip.map; w.u.simOn.value = this.grown;
    if (!this.phone) this.reflect(gl, scene, cam, w, indoors, keep, leaveOut); gl.setRenderTarget(was);
  }
  private reflect(gl: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, w: Pond, indoors: THREE.Object3D | null, keep: THREE.Object3D[], leaveOut: THREE.Object3D[]) {
    const y = w.o.y, close = cam.position.y > y + 0.02; for (const p of ALL) p.u.mirrorOn.value = Math.abs(p.o.y - y) < 0.01 && close ? 1 : 0; if (!close || (!indoors && this.turn++ % 2 && Math.abs(this.plane - y) < 0.01)) return; this.plane = y;
    const h = Math.round(Math.min(540, innerHeight * 0.5)), W = Math.round(h * cam.aspect); this.target ??= new THREE.WebGLRenderTarget(W, h, { type: THREE.HalfFloatType }); if (this.target.width !== W || this.target.height !== h) this.target.setSize(W, h);
    // the same view from below the surface, cut off at the water
    cam.updateMatrixWorld(); const e = this.eye, dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion); cam.getWorldDirection(dir); dir.y *= -1; up.y *= -1; e.position.set(cam.position.x, 2 * y - cam.position.y, cam.position.z); e.up.copy(up); e.lookAt(e.position.x + dir.x, e.position.y + dir.y, e.position.z + dir.z); e.near = cam.near; e.far = 32000; e.projectionMatrix.copy(cam.projectionMatrix); e.projectionMatrixInverse.copy(cam.projectionMatrixInverse); e.updateMatrixWorld(); e.matrixWorldInverse.copy(e.matrixWorld).invert();
    LINK.mirrorAt.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(e.projectionMatrix).multiply(e.matrixWorldInverse);
    const c = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(y + 0.005)).applyMatrix4(e.matrixWorldInverse), k = new THREE.Vector4(c.normal.x, c.normal.y, c.normal.z, c.constant), P = e.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(k.x) + P[8]) / P[0], (Math.sign(k.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); k.multiplyScalar(2 / k.dot(q)); P[2] = k.x; P[6] = k.y; P[10] = k.z + 1; P[14] = k.w;
    const hidden: THREE.Object3D[] = [], hide = (o: THREE.Object3D) => { if (o.visible) { o.visible = false; hidden.push(o); } }; for (const p of ALL) hide(p.mesh); if (indoors) { for (const o of scene.children) if (o !== indoors && !keep.includes(o)) hide(o); } else leaveOut.forEach(hide);
    const auto = gl.shadowMap.autoUpdate; gl.shadowMap.autoUpdate = false; LINK.mirror.value = NONE; gl.setRenderTarget(this.target); gl.clear(); gl.render(scene, e); gl.shadowMap.autoUpdate = auto; LINK.mirror.value = this.target.texture; for (const o of hidden) o.visible = true;
  }
}
export const waters = new Waters();

/** Falling water: strips given by a top and a bottom line, streaked and torn at the edges. `q` runs across in metres and down in metres. */
export function fall(top: number[][], bottom: number[][], wide: number, high: number) {
  const pos: number[] = [], q: number[] = [], n = top.length - 1; for (let i = 0; i < n; i++) { const u = (i / n) * wide, v = ((i + 1) / n) * wide; for (const [p, x, y] of [[top[i], u, 0], [top[i + 1], v, 0], [bottom[i + 1], v, high], [top[i], u, 0], [bottom[i + 1], v, high], [bottom[i], u, high]] as [number[], number, number][]) { pos.push(...p); q.push(x, y); } }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('q', new THREE.Float32BufferAttribute(q, 2));
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { S: { value: new THREE.Vector2(wide, high) } }, vertexShader: VERTEX, fragmentShader: /* glsl */ `${COMMON}
uniform vec2 S; void main(){ float y = vQ.y / S.y, fallen = vQ.y * .8 - uTime * 3.2, st = nz(vec2(vQ.x * 9., fallen)) * .55 + nz(vec2(vQ.x * 27., fallen * 1.9)) * .45, a = smoothstep(.12 + .3 * y, .75, st) * .75 + .16; vec3 c = mix(vec3(.52, .74, .78), vec3(.95, .99, 1.), smoothstep(.35, .8, st)) * (.28 + .6 * max(uDay.g, .35 * uNight)); gl_FragColor = vec4(c, a);${END}` });
  shared(m as unknown as { uniforms: Record<string, THREE.IUniform> }); const o = new THREE.Mesh(geo, m); o.renderOrder = 3; return o;
}
