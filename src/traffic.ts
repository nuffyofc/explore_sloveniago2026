import * as THREE from 'three';
import { Builder, LAYER } from './facades';
import { propMaterial } from './materials';
import { carGeometry, CARS, PAINT, tube } from './props';
import { env } from './sky';
import { along, type Track, type World } from './world';

const COLOUR: Record<string, string> = { 1: '#0F9ED5', 2: '#D42F02', 3: '#8F1DAE', 4: '#5AC695' };
interface Line { n: string; to: string; trips: number; p: number[]; s: number[] }
interface Bus { line: Line; track: Track; s: number; v: number; wait: number; x: number; y: number; z: number; h: number; pitch: number; sign: THREE.Mesh }
interface Car { track: Track; s: number; v: number; x: number; y: number; z: number; h: number; paint: number; on: boolean }
export interface Mover { x: number; z: number; h: number; v: number; long: number }

/** Buses on their real lines, cars on the streets nearby, and the steam train. */
export class Traffic {
  readonly group = new THREE.Group();
  readonly buses: Bus[] = [];
  private cars: Car[] = []; private busMesh: THREE.InstancedMesh; private carMesh: THREE.InstancedMesh[]; private beams: THREE.InstancedMesh; private train: Train; private turn = 0;
  private M = new THREE.Matrix4(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);

  constructor(private world: World, private phone: boolean) {
    const paint = propMaterial(0.3, 0.2), n = phone ? 12 : 26;
    this.busMesh = new THREE.InstancedMesh(busGeometry(), paint, 21); this.carMesh = CARS.map((_, k) => new THREE.InstancedMesh(carGeometry(k), paint, Math.ceil(n / CARS.length))); this.busMesh.count = 0;
    const beam = new THREE.PlaneGeometry(6.5, 17).rotateX(-Math.PI / 2).translate(0, 0.07, -10.6); this.beams = new THREE.InstancedMesh(beam, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { night: env.night }, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float night; varying vec2 v; void main(){ float d = v.y, w = .1 + d * .36, a = exp(-pow((v.x - .5 - .06) / w, 2.) * 2.) + exp(-pow((v.x - .5 + .06) / w, 2.) * 2.); gl_FragColor = vec4(vec3(1., .88, .66) * a * smoothstep(0., .05, d) * pow(1. - d, 1.6) * .34 * night, 1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' }), n + 23); this.beams.frustumCulled = false; this.beams.renderOrder = 2;
    for (const m of [this.busMesh, ...this.carMesh]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = !phone; }
    const c = new THREE.Color(); for (let i = 0; i < n; i++) { this.cars.push({ track: null!, s: 0, v: 0, x: 0, y: -999, z: 0, h: 0, paint: i, on: false }); this.carMesh[i % CARS.length].setColorAt(Math.floor(i / CARS.length), c.set(PAINT[(i * 5) % PAINT.length])); }
    this.train = new Train(world, paint); this.group.add(this.busMesh, ...this.carMesh, this.beams, this.train.group);
    this.load().catch((e) => console.error('buses', e));
  }

  private async load() {
    const r = await fetch(`${import.meta.env.BASE_URL}data/lines.json`); if (!r.ok) throw new Error(String(r.status)); const c = new THREE.Color();
    ((await r.json()) as Line[]).forEach((line, i) => {
      const track = this.lane(line), at = Math.floor(((i * 0.618) % 1) * line.s.length), b: Bus = { line, track, s: line.s[at] ?? 0, v: 0, wait: 2 + (i % 5), x: 0, y: 0, z: 0, h: 0, pitch: 0, sign: this.sign(line) };
      this.busMesh.setColorAt(i, c.set(COLOUR[line.n[0]] ?? '#5b6b70')); this.group.add(b.sign); this.buses.push(b);
    });
    this.busMesh.count = this.buses.length; this.busMesh.instanceColor!.needsUpdate = true;
  }
  /** The line's real path, moved into the right-hand lane, one point every two metres. */
  private lane(l: Line): Track {
    const X: number[] = [], Z: number[] = [], w = this.world; let carry = 0;
    for (let i = 2; i < l.p.length; i += 2) { const ax = l.p[i - 2] / 10, az = l.p[i - 1] / 10, bx = l.p[i] / 10, bz = l.p[i + 1] / 10, L = Math.hypot(bx - ax, bz - az); let s = carry; for (; s < L; s += 2) { X.push(ax + ((bx - ax) * s) / L); Z.push(az + ((bz - az) * s) / L); } carry = s - L; }
    const n = X.length, sm = (v: number[], r: number) => v.map((_, i) => { const k = Math.min(r, i, n - 1 - i); let s = 0; for (let j = i - k; j <= i + k; j++) s += v[j]; return s / (2 * k + 1); }), x0 = sm(X, 2), z0 = sm(Z, 2);
    const x = sm(x0.map((v, i) => { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), d = Math.hypot(x0[b] - x0[a], z0[b] - z0[a]) || 1; return v - ((z0[b] - z0[a]) / d) * 1.6; }), 2), z = sm(z0.map((v, i) => { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), d = Math.hypot(x0[b] - x0[a], z0[b] - z0[a]) || 1; return v + ((x0[b] - x0[a]) / d) * 1.6; }), 2);
    let y = w.ground(x[0], z[0]); const Y = sm(x.map((v, i) => (y = w.floor(v, z[i], y))), 2), d = [0]; for (let i = 1; i < n; i++) d.push(d[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]));
    const v = x.map((_, i) => { const a = Math.max(0, i - 4), b = Math.min(n - 1, i + 4), t = Math.atan2(z[b] - z[i], x[b] - x[i]) - Math.atan2(z[i] - z[a], x[i] - x[a]), k = Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) / 8; return Math.min(10.5, Math.max(2.6, Math.sqrt(1.5 / Math.max(k, 1e-4)))); });
    for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * 0.9 * (d[i] - d[i - 1]))); for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * 1.1 * (d[i + 1] - d[i])));
    return { x, y: Y, z, d, v, length: d[n - 1], turns: [] };
  }
  private sign(l: Line) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 40; const g = cv.getContext('2d')!; g.fillStyle = '#0b0d0e'; g.fillRect(0, 0, 256, 40); g.fillStyle = '#ffb02e'; g.textBaseline = 'middle'; g.font = '700 30px sans-serif'; g.fillText(l.n, 8, 21); g.font = '600 21px sans-serif'; g.fillText(l.to, 62, 21, 188);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; const f = new THREE.PlaneGeometry(1.9, 0.3); f.rotateY(Math.PI); f.translate(0, 2.62, -5.86); const m = new THREE.Mesh(f, new THREE.MeshBasicMaterial({ map: t })); m.rotation.order = 'YXZ'; m.visible = false; return m;
  }

  /** Something in the way ahead, in the same lane? Returns the gap in metres. */
  private gap(x: number, z: number, h: number, self: unknown, all: (Mover & { me?: unknown })[], long = 2.2) {
    const s = Math.sin(h), k = -Math.cos(h); let best = 99;
    for (const o of all) { if (o.me === self) continue; const dx = o.x - x, dz = o.z - z, a = dx * s + dz * k; if (a < 0.5 || a > 30) continue; const side = Math.abs(dx * -k + dz * s), facing = Math.cos(o.h - h); if (side < 1.7 && facing > -0.5) best = Math.min(best, a - o.long - long); }
    return best;
  }
  /** Room ahead of the visitor's taxi. */
  ahead(x: number, z: number, h: number) { return this.gap(x, z, h, null, this.movers()); }
  private movers(): (Mover & { me?: unknown })[] { return [...this.cars.filter((c) => c.on).map((c) => ({ x: c.x, z: c.z, h: c.h, v: c.v, long: 2.2, me: c })), ...this.buses.map((b) => ({ x: b.x, z: b.z, h: b.h, v: b.v, long: 6, me: b }))]; }

  update(dt: number, eye: THREE.Vector3, visitor: Mover | null, view: number) {
    const all = this.movers(); if (visitor) all.push(visitor);
    this.buses.forEach((b, i) => {
      const t = b.track; if (b.wait > 0) b.wait -= dt;
      const near = Math.hypot(b.x - eye.x, b.z - eye.z) < 400, stop = b.line.s.find((s) => s > b.s + 0.5) ?? t.length, room = near ? this.gap(b.x, b.z, b.h, b, all, 6) : 99;
      const want = b.wait > 0 ? 0 : Math.min(along(t, b.s).v, Math.sqrt(2 * 1.1 * Math.max(0, stop - b.s)) + 0.25, Math.max(0, (room - 2) * 0.7)); b.v += Math.min(Math.max(want - b.v, -3 * dt), 1.1 * dt); b.v = Math.max(0, b.v); b.s += b.v * dt;
      if (b.wait <= 0 && stop - b.s < 0.4) { b.s = stop + 0.01; b.v = 0; b.wait = 5 + ((i * 3) % 4); if (stop >= t.length - 1) b.s = 0; }
      const f = along(t, Math.min(t.length, b.s + 3.2)), r = along(t, Math.max(0, b.s - 3)), d = Math.hypot(f.x - r.x, f.z - r.z); b.x = (f.x + r.x) / 2; b.z = (f.z + r.z) / 2; b.y = (f.y + r.y) / 2 + 0.03; if (d > 0.5) { b.h = Math.atan2(f.x - r.x, -(f.z - r.z)); b.pitch = Math.atan2(f.y - r.y, d); }
      this.put(this.busMesh, i, b.x, b.y, b.z, b.h, b.pitch); const show = Math.hypot(b.x - eye.x, b.z - eye.z) < 130; b.sign.visible = show; if (show) { b.sign.position.set(b.x, b.y, b.z); b.sign.rotation.set(b.pitch, -b.h, 0); }
    });
    const c0 = this.cars[this.turn = (this.turn + 1) % this.cars.length]; if (!c0.on || Math.hypot(c0.x - eye.x, c0.z - eye.z) > (this.phone ? 330 : 480)) this.spawn(c0, eye, view, all); // at most one new route per frame
    this.cars.forEach((c, i) => {
      if (c.on) {
        const near = this.gap(c.x, c.z, c.h, c, all), want = Math.min(along(c.track, c.s).v, Math.max(0, (near - 1.6) * 0.8)); c.v += Math.min(Math.max(want - c.v, -6 * dt), 1.9 * dt); c.v = Math.max(0, c.v); c.s += c.v * dt; if (c.s > c.track.length - 6) c.on = false;
        const f = along(c.track, Math.min(c.track.length, c.s + 1.3)), r = along(c.track, Math.max(0, c.s - 1.3)); c.x = (f.x + r.x) / 2; c.z = (f.z + r.z) / 2; c.y = (f.y + r.y) / 2 + 0.03; const d = Math.hypot(f.x - r.x, f.z - r.z); if (d > 0.3) c.h = Math.atan2(f.x - r.x, -(f.z - r.z)); this.put(this.carMesh[i % CARS.length], Math.floor(i / CARS.length), c.x, c.y, c.z, c.h, Math.atan2(f.y - r.y, Math.max(d, 1)));
      } else this.put(this.carMesh[i % CARS.length], Math.floor(i / CARS.length), 0, -999, 0, 0, 0);
    });
    this.busMesh.instanceMatrix.needsUpdate = true; for (const m of this.carMesh) m.instanceMatrix.needsUpdate = true;
    { this.beams.visible = env.night.value > 0.05; if (this.beams.visible) { let n = 0; const lit = (x: number, y: number, z: number, h: number) => { if (Math.hypot(x - eye.x, z - eye.z) < 420) this.put(this.beams, n++, x, y, z, h, 0); }; for (const c of this.cars) if (c.on) lit(c.x, c.y, c.z, c.h); for (const b of this.buses) lit(b.x, b.y, b.z, b.h); if (visitor) lit(visitor.x, eye.y - 60 > this.world.ground(visitor.x, visitor.z) ? -999 : this.world.floor(visitor.x, visitor.z, eye.y), visitor.z, visitor.long > 1 ? visitor.h : 0); if (visitor && visitor.long <= 1) n--; this.beams.count = Math.max(0, n); this.beams.instanceMatrix.needsUpdate = true; } } this.train.update(dt, eye);
  }
  private spawn(c: Car, eye: THREE.Vector3, view: number, all: Mover[]) {
    c.on = false; const w = this.world, a = Math.random() * 6.283, r = Math.min(view * 0.7, 190 + Math.random() * 130), from = w.nearestTaxi(eye.x + Math.cos(a) * r, eye.z + Math.sin(a) * r), x = w.nx(from), z = w.nz(from), d = Math.hypot(x - eye.x, z - eye.z);
    if (d < 90 || d > 420 || all.some((o) => Math.hypot(o.x - x, o.z - z) < 14)) return; const b = a + Math.PI + (Math.random() - 0.5) * 1.6, R = 250 + Math.random() * 250, route = w.route(from, w.nearestTaxi(eye.x + Math.cos(b) * R, eye.z + Math.sin(b) * R)); if (!route || route.length < 5) return;
    c.track = w.track(route); c.s = 0; c.v = 6; c.x = x; c.z = z; c.on = true;
  }
  private put(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, h: number, pitch: number) { this.E.set(pitch, -h, 0); m.setMatrixAt(i, this.M.compose(this.p.set(x, y, z), this.q.setFromEuler(this.E), this.one)); }
}

/** Twelve-metre city bus, nose towards -z. White parts take the line's colour. */
function busGeometry() {
  const b = new Builder(), W = '#ffffff', G = '#182024', K = '#15181a', lamp = new THREE.Color(4, 4, 4) as unknown as string, L = 5.85, w = 1.26;
  b.box(0, 0.3, 0, w, 1.05, L, 0, W); b.box(0, 1.05, 0, w - 0.015, 2.45, L - 0.015, 0, G); b.box(0, 2.45, 0, w, 2.95, L, 0, W); b.box(0, 2.95, 0.6, w - 0.25, 3.15, 3.4, 0, '#e8eaea'); b.box(0, 0.18, 0, w - 0.06, 0.3, L - 0.1, 0, K);
  for (const s of [-1, 1]) { for (const z of [-5.75, -2.9, -1.3, 0.3, 1.9, 3.5, 5.2, 5.75]) b.box(s * (w - 0.02), 1.05, z, 0.03, 2.45, 0.05, 0, '#cfd4d5'); for (const z of [-4.9, 0.9]) { if (s > 0) { b.box(w, 0.35, z, 0.012, 2.4, 0.62, 0, G); b.box(w + 0.01, 0.35, z, 0.012, 2.4, 0.03, 0, '#aeb5b7'); } }
    for (const z of [-3.6, 3.1]) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, e = ((i + 1) / 12) * 6.283, P = (t: number, r: number, x: number) => [s * x, 0.48 + Math.sin(t) * r, z + Math.cos(t) * r]; b.tri(P(0, 0, w + 0.02), P(a, 0.48, w + 0.02), P(e, 0.48, w + 0.02), [s, 0, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, K); b.tri(P(0, 0, w + 0.03), P(a, 0.27, w + 0.03), P(e, 0.27, w + 0.03), [s, 0, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, '#8c9294'); }
    b.box(s * 0.92, 0.55, -L, 0.2, 0.75, 0.03, 0, lamp); b.box(s * 1.0, 0.75, L, 0.12, 1.0, 0.03, 0, '#a3161b'); b.box(s * (w + 0.14), 1.7, -L - 0.05, 0.07, 2.15, 0.05, 0, K); }
  return b.geometry();
}

/** The steam train that still runs over the Solkan bridge now and then. */
class Train {
  readonly group = new THREE.Group();
  private track: Track; private s = 700; private rest = 0; private cars: THREE.Mesh[] = []; private puffs: THREE.Points; private smoke: { value: number } = { value: 0 }; private from = new THREE.Vector3();
  constructor(w: World, mat: THREE.Material) {
    this.track = w.rail([466.7, -3023.4], [-1069, 334]); const make = (f: (b: Builder) => void) => { const b = new Builder(); f(b); const m = new THREE.Mesh(b.geometry(), mat); m.castShadow = true; m.rotation.order = 'YXZ'; this.cars.push(m); this.group.add(m); };
    const wheels = (b: Builder, z: number, r: number, c: string) => { for (const s of [-1, 1]) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, e = ((i + 1) / 12) * 6.283, P = (t: number, q: number) => [s * 0.82, r + Math.sin(t) * q, z + Math.cos(t) * q]; b.tri(P(0, 0), P(a, r), P(e, r), [s, 0, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, i % 2 ? c : '#1b1d1e'); } };
    make((b) => { const K = '#1b1d1f', R = '#9c1f22', lamp = new THREE.Color(4, 4, 4) as unknown as string; b.box(0, 0.95, 0, 1.25, 1.25, 4.6, 0, R); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, e = ((i + 1) / 14) * 6.283, P = (t: number, z: number) => [Math.cos(t) * 0.82, 2.25 + Math.sin(t) * 0.82, z]; b.quad(P(a, -4.3), P(e, -4.3), P(e, 1.7), P(a, 1.7), [Math.cos((a + e) / 2), Math.sin((a + e) / 2), 0], 1, 1, LAYER.plain, K); b.tri([0, 2.25, -4.3], P(a, -4.3), P(e, -4.3), [0, 0, -1], [[0, 0], [0, 0], [0, 0]], LAYER.plain, '#2c2f31'); } b.box(0, 1.25, 2.9, 1.35, 3.5, 1.3, 0, K); b.box(0, 3.5, 2.9, 1.5, 3.65, 1.5, 0, '#2c2f31'); for (const s of [-1, 1]) { b.box(s * 1.36, 2.3, 2.7, 0.01, 3.1, 0.5, 0, '#6f8791'); b.box(s * 1.05, 1.25, -1.2, 0.25, 2.1, 2.4, 0, '#232628'); b.box(s * 0.75, 1.35, -4.62, 0.12, 1.6, 0.05, 0, lamp); b.box(s * 0.9, 0.62, 0, 0.04, 0.74, 2.8, 0, '#b9bec0'); } tube(b, 0, -3.4, 3, 4, 0.26, K, 10, 0.34); tube(b, 0, -1.6, 2.95, 3.45, 0.34, '#a88436', 10, 0.2); for (const z of [-2.4, -0.7, 1.0]) wheels(b, z, 0.72, R); for (const z of [-4, 2.9]) wheels(b, z, 0.45, R); });
    for (const c of ['#4b5d3a', '#6b3b2a', '#4b5d3a', '#6b3b2a']) make((b) => { b.box(0, 0.9, 0, 1.3, 1.25, 6, 0, '#232628'); b.box(0, 1.25, 0, 1.38, 3.3, 5.8, 0, c); b.box(0, 3.3, 0, 1.5, 3.55, 5.95, 0, '#8d9294'); for (const s of [-1, 1]) for (let z = -5; z <= 5; z += 1.25) b.box(s * 1.385, 2.1, z, 0.012, 2.95, 0.42, 0, '#2a363b'); for (const z of [-4.2, 4.2]) wheels(b, z, 0.48, '#4c5254'); });
    const n = 46, g = new THREE.BufferGeometry(), id = new Float32Array(n).map((_, i) => i / n); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('id', new THREE.BufferAttribute(id, 1));
    this.puffs = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: env.time, from: { value: this.from }, back: { value: new THREE.Vector3() }, wind: env.wind, day: env.day, on: this.smoke }, vertexShader: 'attribute float id; uniform float time, wind, on; uniform vec3 from, back; varying float vA; void main(){ float t = fract(id + time * .16); vec3 p = from + back * t * 6.; p.y += 9. * sqrt(t) + t * 5.; p.x -= t * t * wind * 40.; p += vec3(sin(id * 91.), cos(id * 57.), sin(id * 33.)) * t * 3.; vA = (1. - t) * smoothstep(0., .06, t) * on; vec4 v = modelViewMatrix * vec4(p, 1.); gl_PointSize = min(420., (1.2 + t * 9.) * 620. / max(1., -v.z)); gl_Position = projectionMatrix * v; }', fragmentShader: 'varying float vA; uniform vec3 day; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(day * .95 + .05, vA * .42 * smoothstep(1., .1, r)); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' })); this.puffs.frustumCulled = false; this.group.add(this.puffs);
  }
  update(dt: number, eye: THREE.Vector3) {
    if (this.rest > 0) { this.rest -= dt; this.group.visible = false; return; }
    const L = this.track.length; this.s += dt * 8.5; if (this.s > L - 8) { this.s = 60; this.rest = 45; return; }
    let y = 0, z = this.s; const back = (this.puffs.material as THREE.ShaderMaterial).uniforms.back.value as THREE.Vector3; let near = false;
    this.cars.forEach((m, i) => { const c = z - (i ? 11 + (i - 1) * 12.6 : 0); const f = along(this.track, Math.min(L, c + 3.5)), r = along(this.track, Math.max(0, c - 3.5)), d = Math.hypot(f.x - r.x, f.z - r.z) || 1; y = (f.y + r.y) / 2 + 0.12; m.position.set((f.x + r.x) / 2, y, (f.z + r.z) / 2); m.rotation.set(Math.atan2(f.y - r.y, d), -Math.atan2(f.x - r.x, -(f.z - r.z)), 0); near ||= m.position.distanceTo(eye) < 1500; if (!i) { this.from.set(m.position.x + ((f.x - r.x) / d) * 3.4, y + 4, m.position.z + ((f.z - r.z) / d) * 3.4); back.set((r.x - f.x) / d, 0, (r.z - f.z) / d).multiplyScalar(8.5); } });
    this.smoke.value = 1; this.group.visible = near;
  }
}
