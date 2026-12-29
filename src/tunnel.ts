import * as THREE from 'three';
import { Builder, LAYER } from './facades';
import { TUNNEL as T, tunnelAt } from './bombi';
import { env } from './sky';
import { Underpasses } from './underpass';
import type { World } from './world';

/** Galleria Bombi, the 300 m tunnel under the castle hill, with the hundred metres of screens of the Digital Art Gallery in the middle. */
const HW = 3.7, SPRING = 1.0, N = 28, LED0 = (T.L - 100) / 2, LED1 = LED0 + 100;
const ART = /* glsl */ `
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
vec2 warp(vec2 p, float t){ return vec2(n2(p * .11 + vec2(t * .09, 3.)), n2(p * .11 + vec2(9., -t * .08))); }
/** Height of the slow folds. */
float fold(vec2 p, float t){ vec2 w = warp(p, t); vec2 q = p * vec2(.13, .19) + w * 3.4 + vec2(t * .06, 0.); return n2(q) * .62 + n2(q * 2.3 + w * 2.) * .28 + n2(q * 5.1) * .1; }
vec3 skin(vec2 p, float t, float h, float kind){
  vec2 w = warp(p + 31., t); float k = w.x * 1.3 + h * .7 + (w.y - .5) * .5;
  if (kind < .5) { vec3 c = mix(vec3(.05, .42, .5), vec3(.36, .74, .74), smoothstep(.35, .75, h)); c = mix(c, vec3(.86, .78, .62), smoothstep(.86, .98, k)); return mix(c, vec3(.82, .055, .035), smoothstep(1.02, 1.1, k) * (1. - smoothstep(1.42, 1.5, k))); }
  vec3 c = mix(vec3(.015, .05, .22), vec3(.05, .33, .82), smoothstep(.3, .62, h)); c = mix(c, vec3(.42, .72, .95), smoothstep(.95, 1.15, k)); return mix(c, vec3(.45, .28, .7), smoothstep(1.2, 1.35, k));
}
/** One picture of the show. p in metres along and across the vault. */
vec3 show(vec2 p, float t, float kind, float fine){
  if (kind > 2.5) { // the archive: a wall of thousands of small pictures drifting past
    vec2 q = vec2(p.x + t * .5, p.y), s = vec2(1.05, .62), id = floor(q / s), f = fract(q / s); float a = h2(id), b = h2(id + 7.), c = h2(id + 19.); f.x += 0.; vec3 sky = .5 + .45 * cos(6.283 * (a + vec3(.0, .18, .38))), land = mix(vec3(.05, .16, .07), vec3(.4, .24, .12), b); float hill = .3 + b * .25 + (n2(vec2(f.x * 4. + a * 50., b * 9.)) - .5) * .4;
    vec3 g = mix(mix(sky, vec3(.95, .85, .7), f.y * .3), land * (.6 + n2(f * 14. + a * 40.) * .8), step(f.y, hill)); g += vec3(1., .8, .5) * smoothstep(.12, .06, length((f - vec2(c, .74)) * vec2(1.7, 1.))) * step(.6, c); float edge = step(.045, f.x) * step(f.x, .955) * step(.07, f.y) * step(f.y, .93), wake = smoothstep(.35, .7, n2(id * .13 + t * .22)); return g * edge * (.12 + .88 * wake) * .8;
  }
  float cell = kind > 1.5 ? .3 : .19; vec2 q = p / cell, i = floor(q), f = fract(q); if (kind > 1.5) { q = (p + vec2(t * .35, (n2(p * .2 + t * .1) - .5) * 1.5)) / cell; i = floor(q); f = fract(q); }
  float best = 9.; vec2 at = vec2(0.), id = i; if (fine > .5) for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 o = vec2(float(x), float(y)), c = o + .5 + (vec2(h2(i + o), h2(i + o + 41.)) - .5) * .7 - f; float d = dot(c, c); if (d < best) { best = d; at = c; id = i + o; } } else { best = .12; at = vec2(.1); }
  vec2 m = kind > 1.5 ? p : (i + f + at) * cell; float h = fold(m, t), e = .5; vec2 g = vec2(fold(m + vec2(e, 0.), t) - h, fold(m + vec2(0., e), t) - h) / e;
  if (kind > 1.5) { // sparks in the dark: white and green, a few red, streaming along the folds
    float r = mix(.05, .4, smoothstep(.35, .7, h) * h2(id + 5.)), dotv = smoothstep(r + .07, r, sqrt(best)), pick = h2(id + 11.), rare = smoothstep(.62, .75, n2(m * .3 + 60.)); vec3 c = mix(vec3(.06, .75, .36), vec3(.9, 1., .95), step(.45, pick)); c = mix(c, vec3(.95, .2, .13), step(.72, pick) * rare); c = mix(c, vec3(.75, .15, .85), step(.9, pick) * (1. - rare)); return (fine > .5 ? c * dotv * (.35 + 1.1 * smoothstep(.3, .75, h)) : c * .13) + vec3(0., .035, .025) * h;
  }
  vec3 nrm = normalize(vec3(-g * 3.4 - at * 1.25 * fine, 1.)); float lit = max(dot(nrm, normalize(vec3(-.45, .6, .66))), 0.), round_ = 1. - smoothstep(.1, .5, best) * .75 * fine, deep = smoothstep(.2, .5, h); vec3 c = skin(m, t, h, kind) * mix(.85, 1.15, h2(id + 2.));
  return c * (.16 + lit * 1.05) * round_ * mix(.18, 1., deep) + pow(max(nrm.z * lit, 0.), 18.) * .22 * round_;
}
/** The programme: folds, sparks, blue tide, archive; each melts into the next. */
vec3 art(vec2 p, float time, float fine){
  float len = 24., n = time / len, k = floor(n), f = fract(n), a = mod(k, 4.), b = mod(k + 1., 4.); a = a < .5 ? 0. : a < 1.5 ? 2. : a < 2.5 ? 1. : 3.; b = b < .5 ? 0. : b < 1.5 ? 2. : b < 2.5 ? 1. : 3.;
  float cut = smoothstep(.0, .12, f * 1.18 - 1. + (n2(p * .35) - .5) * .1 + .06 * sin(p.x * .1)); vec3 c = cut < .99 ? show(p, time, a, fine) : vec3(0.); if (cut > .01) c = mix(c, show(p, time, b, fine), cut); return c;
}`;

export class Tunnel {
  readonly group = new THREE.Group(); inside = false; deep = 0; private bombi = new THREE.Group(); readonly under: Underpasses;
  constructor(world: World, wallMat: THREE.Material, phone: boolean) {
    const pos: number[] = [], at: number[] = [], part: number[] = [], P = (s: number, o: number, y: number) => [T.ax + T.ux * s - T.uz * o, T.ay + ((T.by - T.ay) * s) / T.L + y, T.az + T.uz * s + T.ux * o], arcL = Math.PI * HW;
    const strip = (o0: number, h0: number, o1: number, h1: number, a0: number, a1: number, k: number) => { for (let s = 0; s < T.L; s += 20) { const e = Math.min(T.L, s + 20), v = [[s, o0, h0, a0], [e, o0, h0, a0], [e, o1, h1, a1], [s, o1, h1, a1]]; for (const i of [0, 1, 2, 0, 2, 3]) { const q = v[i]; pos.push(...P(q[0], q[1], q[2])); at.push(q[0], q[3]); part.push(k); } } };
    strip(-HW, 0, HW, 0, -HW, HW, 0); strip(HW, 0, HW, SPRING, 0, SPRING, 1); strip(-HW, 0, -HW, SPRING, 0, SPRING, 1); for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI, b = ((i + 1) / N) * Math.PI; strip(Math.cos(a) * HW, SPRING + Math.sin(a) * HW, Math.cos(b) * HW, SPRING + Math.sin(b) * HW, (i / N) * arcL, ((i + 1) / N) * arcL, 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('at', new THREE.Float32BufferAttribute(at, 2)); g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { time: env.time, day: env.day }, vertexShader: 'attribute vec2 at; attribute float part; varying vec2 vA; varying float vP; varying vec3 vW; void main(){ vA = at; vP = part; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: `uniform float time; uniform vec3 day; varying vec2 vA; varying float vP; varying vec3 vW; ${ART}
void main(){
  float s = vA.x, L0 = ${LED0.toFixed(1)}, L1 = ${LED1.toFixed(1)}, far = distance(vW, cameraPosition), led = step(L0, s) * step(s, L1), away = max(max(L0 - s, s - L1), 0.), spill = exp(-away * .13), mouth = min(s, ${T.L.toFixed(1)} - s); vec3 sun = day * exp(-mouth * .16) * 1.1, c; float A = ${arcL.toFixed(3)};
  vec3 mood = art(vec2(clamp(s, L0 + 2., L1 - 2.), A * .5), time, 0.) * .5 + art(vec2(clamp(s, L0 + 2., L1 - 2.), A * .2), time, 0.) * .25;
  vec3 lamps = vec3(1., .86, .66) * (.3 + .32 * pow(.5 + .5 * cos(s * 6.2832 / 6.), 2.)) * (1. - led) * smoothstep(0., 6., away + 1.); // warm spots on the track along the top
  vec3 light = lamps + mood * spill * 1.6 + sun;
  if (vP < .5) { float o = vA.y; vec3 base = vec3(.2, .2, .205) * (.85 + .3 * n2(vW.xz * 9.)); vec2 j = abs(fract(vec2(s / 3., o / 1.85)) - .5); base *= 1. - .35 * smoothstep(.492, .5, max(j.x, j.y)); c = base * light; vec3 V = normalize(cameraPosition - vW); float fr = .06 + .5 * pow(1. - clamp(V.y, 0., 1.), 4.); vec3 R = reflect(-V, vec3(0., 1., 0.)); float run = dot(R.xz, vec2(${T.ux.toFixed(5)}, ${T.uz.toFixed(5)})) / max(R.y, .08) * 2.6; float hit = s + clamp(run, -30., 30.); if (hit > L0 && hit < L1) c += art(vec2(hit, A * (.5 - o * .1)), time, 0.) * fr * .9; }
  else if (vP < 1.5) c = mix(vec3(.42, .39, .34) * (.7 + .5 * h2(floor(vec2(s / .7 + floor(vA.y / .34) * .5, vA.y / .34)))), vec3(.035), smoothstep(L0 - 8., L0 - 6., s) * (1. - smoothstep(L1 + 6., L1 + 8., s))) * light + vec3(.9, .95, 1.) * led * smoothstep(.03, .0, abs(vA.y - .97)) * .15;
  else if (led > .5) { c = art(vA, time, step(far, 60.)) * 1.55; vec2 px = fract(vA / vec2(1., .5) ) ; if (far < 2.6) { vec2 d = fract(vA * 110.) - .5; c *= mix(1., 1.5 * smoothstep(.5, .2, length(d)), smoothstep(2.6, .8, far)); } c *= 1. - .25 * smoothstep(.494, .5, max(abs(px.x - .5), abs(px.y - .5))) * smoothstep(25., 6., far); }
  else { float up = sin(vA.y / A * 3.14159); vec3 wall = mix(vec3(.63, .58, .49), vec3(.72, .69, .62), smoothstep(30., 6., away)) * (.86 + .2 * n2(vA * 1.6) + .1 * n2(vA * 7.)); vec2 bl = vec2(s / .75, vA.y / .4); if (away > 34. && up < .55) { vec2 f = fract(bl + vec2(floor(bl.y) * .5, 0.)); wall = vec3(.46, .42, .36) * (.75 + .45 * h2(floor(bl + vec2(floor(bl.y) * .5, 0.)))) * (.45 + .55 * smoothstep(0., .07, min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)))); }
    c = wall * light * (.75 + .5 * up); float ring = abs(fract(away / 8.) - .5) * 8.; if (away < 34. && up < .93) c += vec3(1., .98, .94) * (smoothstep(.05, .02, ring) * 2.6 + exp(-ring * 3.) * .16); float rail = abs(vA.y - A * .5); if (rail < .16) c = vec3(.02); if (rail < .07 && abs(fract(s / 6.) - .5) > .46) c = vec3(3.2, 2.9, 2.4); }
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
    const tube = new THREE.Mesh(g, m); tube.frustumCulled = false; this.bombi.add(tube);
    // ---------- both mouths ----------
    const b = new Builder(), stone = '#b3a994', dark = '#8d8474'; for (const end of [0, 1]) {
      const s0 = end ? T.L : 0, dir = end ? 1 : -1, fy = end ? T.by : T.ay, Q = (o: number, y: number, d: number) => { const p = P(s0 + dir * d, o, 0); return [p[0], fy + y, p[2]]; }, nrm = [T.ux * dir, 0, T.uz * dir], W = 8.4, TOP = 8.2;
      const face = (o0: number, y00: number, y01: number, o1: number, y10: number, y11: number) => { const v = [[o0, y00], [o1, y10], [o1, y11], [o0, y01]]; b.tri(Q(v[0][0], v[0][1], 0.3), Q(v[1][0], v[1][1], 0.3), Q(v[2][0], v[2][1], 0.3), nrm, [v[0], v[1], v[2]].map((q) => [q[0] / 2, q[1] / 2]), LAYER.ashlar, stone); b.tri(Q(v[0][0], v[0][1], 0.3), Q(v[2][0], v[2][1], 0.3), Q(v[3][0], v[3][1], 0.3), nrm, [v[0], v[2], v[3]].map((q) => [q[0] / 2, q[1] / 2]), LAYER.ashlar, stone); };
      face(-W, -1.5, TOP, -HW, -1.5, TOP); face(HW, -1.5, TOP, W, -1.5, TOP); for (let i = 0; i < N; i++) { const a = Math.PI - (i / N) * Math.PI, e = Math.PI - ((i + 1) / N) * Math.PI, q = (t: number, r: number, d: number) => Q(Math.cos(t) * r, SPRING + Math.sin(t) * r, d); face(Math.cos(a) * HW, SPRING + Math.sin(a) * HW, TOP, Math.cos(e) * HW, SPRING + Math.sin(e) * HW, TOP); b.quad(q(a, HW, 0.46), q(e, HW, 0.46), q(e, HW + 0.7, 0.46), q(a, HW + 0.7, 0.46), nrm, 1, 1, LAYER.plain, i % 2 ? '#cfc6b4' : '#bdb39f'); b.quad(q(a, HW, -0.4), q(e, HW, -0.4), q(e, HW, 0.46), q(a, HW, 0.46), [0, -1, 0], 1, 1, LAYER.plain, dark); b.quad(q(a, HW + 0.7, 0.3), q(e, HW + 0.7, 0.3), q(e, HW + 0.7, 0.46), q(a, HW + 0.7, 0.46), [0, 1, 0], 1, 1, LAYER.plain, dark); }
      for (const k of [-1, 1]) { b.quad(Q(k * HW, -0.5, -0.4), Q(k * HW, -0.5, 0.46), Q(k * HW, SPRING, 0.46), Q(k * HW, SPRING, -0.4), [-T.uz * -k, 0, T.ux * -k], 1, 1, LAYER.plain, dark); b.quad(Q(k * HW, -0.5, 0.46), Q(k * (HW + 0.7), -0.5, 0.46), Q(k * (HW + 0.7), SPRING, 0.46), Q(k * HW, SPRING, 0.46), nrm, 1, 1, LAYER.plain, '#c6bca9'); const e = Q(k * W, 0, -5.5); b.box(e[0], fy - 1.5, e[2], 5.8, fy + TOP, 0.4, Math.atan2(T.uz, T.ux), dark, LAYER.plain); }
      const c = Q(0, 0, -5.5); b.box(c[0], fy + 5.0, c[2], 5.8, fy + TOP, W, Math.atan2(T.uz, T.ux), '#6f7a4c'); const l = Q(0, 0, 0.35); b.box(l[0], fy + TOP, l[2], 0.55, fy + TOP + 0.35, W + 0.3, Math.atan2(T.uz, T.ux), '#d0c7b5');
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const x = cv.getContext('2d')!; x.fillStyle = '#0c0d10'; x.fillRect(0, 0, 256, 512); const gr = x.createLinearGradient(0, 0, 256, 220); gr.addColorStop(0, '#d8321e'); gr.addColorStop(0.5, '#e9d3b0'); gr.addColorStop(1, '#2f9ea6'); x.fillStyle = gr; x.fillRect(0, 0, 256, 190); x.fillStyle = '#fff'; x.font = "800 92px 'Familjen Grotesk Variable', sans-serif"; x.fillText('DAG', 20, 290); x.font = "600 27px 'Familjen Grotesk Variable', sans-serif"; ['Digital Art Gallery', 'Galleria Bombi', 'Gorizia'].forEach((t, i) => x.fillText(t, 22, 345 + i * 38)); const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
      const e = Q(HW + 2.3, 1.55, 0.95), sign = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 0.16), [0, 1, 2, 3, 4, 5].map((i) => (i > 3 ? new THREE.MeshStandardMaterial({ map: tx, emissiveMap: tx, emissive: '#fff', emissiveIntensity: 0.35, roughness: 0.4 }) : new THREE.MeshStandardMaterial({ color: '#17191c' })))); sign.position.set(e[0], e[1], e[2]); sign.rotation.y = Math.atan2(nrm[0], nrm[2]); this.bombi.add(sign);
    }
    const mouth = new THREE.Mesh(b.geometry(), wallMat); mouth.castShadow = mouth.receiveShadow = !phone; this.bombi.add(mouth); this.under = new Underpasses(world, wallMat, phone); this.group.add(this.bombi, this.under.group);
  }
  update(eye: THREE.Vector3) { const q = tunnelAt(eye.x, eye.z), y = eye.y - q.y; this.inside = q.t > 0 && q.t < T.L && Math.abs(q.o) < HW && y > -1 && y < 5; this.deep = this.inside ? Math.min(1, Math.min(q.t, T.L - q.t) / 12) : 0; this.bombi.visible = Math.hypot(eye.x + 1600, eye.z - 1190) < 1300; this.under.update(eye); this.inside ||= this.under.inside; }
}
