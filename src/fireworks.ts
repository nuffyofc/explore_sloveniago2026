import * as THREE from 'three';
import { env } from './sky';
import type { World } from './world';

type V3 = [number, number, number];
const STEP = 15, SHELLS = 3, LIFE = 4.6, RISE = 1.7;
/** The castles of Gorizia and Kromberk. */
const CASTLES = [{ x: -1638, z: 1292, up: 118 }, { x: 2888, z: -596, up: 125 }];
const COLOURS = [['#ffd27a', '#ff7a3c'], ['#ff4d5e', '#ffd9a0'], ['#5ec8ff', '#e8f6ff'], ['#7dff9a', '#ffe27a'], ['#c58bff', '#ff8fd0'], ['#ffffff', '#ffcf6a']];

/** Where the sparks fly, one unit is the full size of the burst. x to the side, y up, z towards the viewer. */
const PATTERNS: Record<string, (n: number) => V3[]> = {
  sphere: (n) => ball(n, 1), double: (n) => [...ball(n * 0.62, 1), ...ball(n * 0.38, 0.5)],
  ring: (n) => circle(n * 0.6, 1, 1.35).concat(circle(n * 0.4, 0.55, 1.35)),
  heart: (n) => Array.from({ length: Math.floor(n) }, (_, i) => { const a = (i / n) * 6.2832; return [Math.sin(a) ** 3, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16, 0]; }),
  star: (n) => Array.from({ length: Math.floor(n) }, (_, i) => { const k = (i / n) * 10, j = Math.floor(k), p = (q: number) => { const r = q % 2 ? 0.42 : 1, a = (q * Math.PI) / 5; return [Math.sin(a) * r, Math.cos(a) * r]; }, [a, b] = [p(j), p(j + 1)], t = k - j; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0]; }),
  palm: (n) => Array.from({ length: Math.floor(n) }, (_, i) => { const a = ((i % 11) / 11) * 6.2832, r = 0.25 + 0.75 * (Math.floor(i / 11) / (n / 11)); return [Math.cos(a) * r, 0.75 * r, Math.sin(a) * r]; }),
};
function ball(n: number, r: number): V3[] { return Array.from({ length: Math.floor(n) }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / Math.floor(n), k = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * k * r, y * r, Math.sin(a) * k * r]; }); }
function circle(n: number, r: number, tilt: number): V3[] { return Array.from({ length: Math.floor(n) }, (_, i) => { const a = (i / Math.floor(n)) * 6.2832, x = Math.cos(a) * r, z = Math.sin(a) * r; return [x, z * Math.sin(tilt), z * Math.cos(tilt)]; }); }

interface Shell { mesh: THREE.Points; u: { t: { value: number }; size: { value: number }; one: { value: THREE.Color }; two: { value: THREE.Color }; high: { value: number }; slow: { value: number } }; t: number; wait: number; bang: boolean }
/** Every fifteen seconds after dark, a few shells over the castles. The bang follows at the speed of sound. */
export class Fireworks {
  readonly group = new THREE.Group(); private shells: Shell[] = []; private shapes: [string, THREE.BufferGeometry][] = []; private clock = 5; private turn = 0;
  constructor(private world: World, phone: boolean, private bang: (after: number, x: number, z: number, far: number) => void) {
    const n = phone ? 130 : 260; for (const [k, f] of Object.entries(PATTERNS)) { const pos: number[] = [], lag: number[] = []; for (const p of f(n)) for (let j = 0; j < 3; j++) { pos.push(...p); lag.push(j); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('lag', new THREE.Float32BufferAttribute(lag, 1)); this.shapes.push([k, g]); }
    for (let i = 0; i < CASTLES.length * SHELLS; i++) {
      const u: Shell['u'] = { t: { value: -9 }, size: { value: 60 }, one: { value: new THREE.Color() }, two: { value: new THREE.Color() }, high: { value: 100 }, slow: { value: 1 } };
      const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute float lag; uniform float t, size, high, slow; uniform vec3 one, two; varying vec4 c;
        void main(){ float id = fract(sin(dot(position, vec3(12.9, 78.2, 37.7))) * 43758.5), s = max(0., t - lag * .07); vec3 p; float a, w = 1. - lag * .27;
        if (t < 0.) { float k = 1. + t / ${RISE.toFixed(1)} - id * .16; p = vec3(0., high * (k * (2. - k) - 1.), 0.); a = step(id, .09) * step(0., k) * .55; c = vec4(1., .74, .4, a); }
        else { float go = (1. - exp(-2.6 * s)); p = position * size * go * (.94 + id * .1); p.y -= (3.2 / slow) * s * s; float end = ${LIFE.toFixed(1)} * slow * (.72 + id * .28), tw = t > 1.3 ? .55 + .45 * sin(t * 31. + id * 90.) : 1.; a = (1. - smoothstep(end * .45, end, t)) * tw * w; c = vec4(mix(one, two, smoothstep(.1, 1.5, t)) + vec3(1.) * exp(-t * 7.), a); }
        vec4 m = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; gl_PointSize = clamp(1500. / -m.z, 2.4, 9.) * (1.15 - lag * .2); }`, fragmentShader: `varying vec4 c; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(c.rgb * 1.6, c.a * smoothstep(1., .15, r)); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` });
      const mesh = new THREE.Points(this.shapes[0][1], m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 6; this.group.add(mesh); this.shells.push({ mesh, u, t: 1e9, wait: 0, bang: true });
    }
  }
  /** rain and hour decide whether it is dark and dry enough. */
  update(dt: number, eye: THREE.Vector3, rain: number) {
    if (env.night.value > 0.75 && rain < 0.4 && (this.clock -= dt) <= 0) { this.clock = STEP; this.launch(eye); }
    for (const s of this.shells) {
      if (s.t > 20) continue; s.t += dt; s.u.t.value = s.t; const on = s.t > -RISE && s.t < LIFE * 1.7; s.mesh.visible = on;
      if (s.t >= 0 && !s.bang) { s.bang = true; const p = s.mesh.position, far = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z); this.bang(far / 343, p.x, p.z, far); }
      if (s.t > LIFE * 1.7) s.t = 1e9;
    }
  }
  private launch(eye: THREE.Vector3) {
    const kind = this.turn++; CASTLES.forEach((c, k) => { for (let i = 0; i < SHELLS; i++) {
      const s = this.shells[k * SHELLS + i], which = (kind * 2 + k * 3 + (i === 1 ? 0 : i + 1)) % this.shapes.length, [name, g] = this.shapes[which], [one, two] = COLOURS[(kind + i * 2 + k) % COLOURS.length], flat = Math.atan2(eye.x - c.x, eye.z - c.z), side = (i - 1) * 118, high = c.up + (i === 1 ? 26 : 0) + ((kind * 7 + i * 5) % 9);
      s.mesh.geometry = g; s.mesh.position.set(c.x + Math.cos(flat) * side, this.world.ground(c.x, c.z) + high, c.z - Math.sin(flat) * side); s.mesh.rotation.y = flat; s.u.size.value = name === 'heart' || name === 'star' ? 44 : 56; s.u.high.value = high; s.u.slow.value = name === 'palm' ? 1.5 : 1; s.u.one.value.set(one); s.u.two.value.set(two); s.t = -RISE - i * 1.1 - k * 3.5; s.bang = false;
    } });
  }
  /** Burst number so far, for tests. */
  get count() { return this.turn; }
}
