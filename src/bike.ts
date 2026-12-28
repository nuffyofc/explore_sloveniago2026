import * as THREE from 'three';
import { Builder } from './facades';
import { bar } from './landmarks';
import { propMaterial } from './materials';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Place } from './data';
import { along, type Track, type World } from './world';

const TOP = 40 / 3.6, R = 0.34, BB = [0, 0.29, 0.07], HIP = [0.09, 0.96, 0.2]; // 40 km/h
type V3 = [number, number, number];
export function blob(b: Builder, x: number, y: number, z: number, rx: number, ry: number, rz: number, c: string, n = 10, m = 7) {
  const P = (i: number, j: number) => { const a = (i / n) * 6.28319, e = (j / m) * Math.PI; return [x + Math.cos(a) * Math.sin(e) * rx, y + Math.cos(e) * ry, z + Math.sin(a) * Math.sin(e) * rz]; }; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = ((i + 0.5) / n) * 6.28319, e = ((j + 0.5) / m) * Math.PI, N = [Math.cos(a) * Math.sin(e), Math.cos(e), Math.sin(a) * Math.sin(e)]; b.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), N, 1, 1, 4, c); }
}

/** A city bicycle: steer it by hand, or let it find the way by itself. */
export class Bike {
  readonly car = new THREE.Group(); private rider = new THREE.Group(); private fork = new THREE.Group(); private wheels: THREE.Mesh[] = []; private crank: THREE.Mesh; private legs: { thigh: THREE.Mesh; shin: THREE.Mesh; s: number }[] = []; private turn = 0;
  track: Track | null = null; target: Place | null = null; s = 0; speed = 0; heading = 0; room = 99; private lean = 0; private steer = 0; private pitch = 0;
  constructor(private world: World) {
    const metal = propMaterial(0.32, 0.45), cloth = propMaterial(0.85), mesh = (f: (b: Builder) => void, m: THREE.Material, to: THREE.Object3D) => { const b = new Builder(); f(b); const q = new THREE.Mesh(toCreasedNormals(b.geometry(), 0.9), m); q.castShadow = true; to.add(q); return q; }, paint = '#1f5c4d', dark = '#1b1e20', steel = '#c3c8ca', skin = '#d9a988', shirt = '#d8542f', jeans = '#2f3f57';
    const wheel = (to: THREE.Object3D, z: number) => { const q = mesh((b) => { for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.2832, e = ((i + 1) / 28) * 6.2832, P = (t: number, r: number): V3 => [0, Math.sin(t) * r, Math.cos(t) * r]; bar(b, P(a, R - 0.018), P(e, R - 0.018), 0.018, dark, 6); bar(b, P(a, R - 0.042), P(e, R - 0.042), 0.011, steel, 4); if (i % 2 === 0) bar(b, [(i % 4 ? 0.025 : -0.025), 0, 0], P(a + 0.12, R - 0.045), 0.0016, '#d8dcdd', 3); } bar(b, [-0.05, 0, 0], [0.05, 0, 0], 0.022, steel, 8); }, metal, to); q.position.set(0, R, z); this.wheels.push(q); };
    mesh((b) => { const q = (p: V3, e: V3, r: number, c = paint) => bar(b, p, e, r, c, 9); q([0, 0.29, 0.07], [0, 0.76, -0.4], 0.02); q([0, 0.6, 0.18], [0, 0.88, -0.385], 0.017); q([0, 0.29, 0.07], [0, 0.82, 0.235], 0.017); q([0, 0.82, 0.235], [0, 0.93, 0.26], 0.013, steel); for (const s of [-1, 1]) { q([s * 0.02, 0.29, 0.07], [s * 0.055, R, 0.5], 0.01); q([s * 0.02, 0.76, 0.22], [s * 0.055, R, 0.5], 0.009); q([s * 0.07, 0.74, 0.3], [s * 0.07, 0.74, 0.72], 0.006, dark); q([s * 0.055, R, 0.5], [s * 0.07, 0.74, 0.62], 0.005, dark); } for (let i = 0; i < 5; i++) q([-0.07, 0.74, 0.34 + i * 0.09], [0.07, 0.74, 0.34 + i * 0.09], 0.005, dark);
      blob(b, 0, 0.955, 0.3, 0.085, 0.032, 0.1, '#6b4630'); blob(b, 0, 0.958, 0.17, 0.035, 0.026, 0.12, '#6b4630'); for (let i = 0; i < 12; i++) { const a = 0.25 + (i / 12) * 2.5, e = 0.25 + ((i + 1) / 12) * 2.5, P = (t: number): V3 => [0, R + Math.sin(t) * (R + 0.03), 0.5 + Math.cos(t) * (R + 0.03)]; q(P(a), P(e), 0.018, dark); } b.box(0, 0.68, 0.79, 0.03, 0.73, 0.012, 0, '#c21a20'); }, metal, this.car);
    this.fork.position.set(0, 0, -0.42); this.car.add(this.fork); mesh((b) => { const q = (p: V3, e: V3, r: number, c = paint) => bar(b, p, e, r, c, 9); q([0, 0.7, 0], [0, 0.96, 0.05], 0.022); for (const s of [-1, 1]) { q([s * 0.045, 0.72, 0], [s * 0.05, R, -0.14], 0.012); q([0, 1.0, 0.055], [s * 0.2, 1.05, 0.05], 0.012, steel); q([s * 0.2, 1.05, 0.05], [s * 0.29, 1.04, 0.17], 0.012, steel); q([s * 0.265, 1.043, 0.13], [s * 0.3, 1.038, 0.21], 0.017, '#6b4630'); q([s * 0.2, 1.04, 0.0], [s * 0.27, 1.02, 0.1], 0.005, steel); } q([0, 0.95, 0.05], [0, 1.01, 0.055], 0.015, steel); q([0, 0.86, -0.05], [0, 0.86, -0.11], 0.035, dark); b.box(0, 0.835, -0.115, 0.025, 0.885, 0.004, 0, new THREE.Color(4, 4, 4) as unknown as string); blob(b, 0.1, 1.075, 0.05, 0.025, 0.022, 0.025, steel, 8, 5); }, metal, this.fork); wheel(this.fork, -0.14); wheel(this.car, 0.5);
    this.crank = mesh((b) => { for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.2832, e = ((i + 1) / 20) * 6.2832; bar(b, [0.045, Math.sin(a) * 0.085, Math.cos(a) * 0.085], [0.045, Math.sin(e) * 0.085, Math.cos(e) * 0.085], 0.006, steel, 4); } for (const s of [-1, 1]) { bar(b, [s * 0.06, 0, 0], [s * 0.075, 0, s * 0.17], 0.01, steel, 6); b.box(s * 0.125, -0.012, s * 0.17, 0.045, 0.012, 0.04, 0, dark); } }, metal, this.car); this.crank.position.set(BB[0], BB[1], BB[2]);
    mesh((b) => { for (const s of [-1, 1]) { blob(b, s * 0.28, 1.07, -0.24, 0.035, 0.028, 0.05, skin); bar(b, [s * 0.275, 1.075, -0.21], [s * 0.255, 1.17, -0.03], 0.034, skin, 8, 0.042); bar(b, [s * 0.255, 1.17, -0.03], [s * 0.18, 1.42, 0.03], 0.05, shirt, 8, 0.058); } }, cloth, this.car);
    mesh((b) => { blob(b, 0, 1.0, 0.23, 0.17, 0.12, 0.14, jeans); bar(b, [0, 1.02, 0.21], [0, 1.24, 0.12], 0.135, shirt, 12, 0.15); bar(b, [0, 1.24, 0.12], [0, 1.44, 0.03], 0.15, shirt, 12, 0.14); blob(b, 0, 1.43, 0.035, 0.205, 0.085, 0.115, shirt, 12); bar(b, [0, 1.47, 0.0], [0, 1.58, -0.04], 0.052, skin, 9); blob(b, 0, 1.67, -0.055, 0.078, 0.108, 0.095, skin, 12, 9); blob(b, 0, 1.725, -0.04, 0.1, 0.082, 0.132, '#f2f2ee', 12, 8); for (const s of [-1, 0, 1]) bar(b, [s * 0.045, 1.795, -0.12], [s * 0.045, 1.8, 0.05], 0.012, '#30383b', 5); bar(b, [0, 1.15, 0.27], [0, 1.4, 0.18], 0.11, '#3f4a4e', 10, 0.1); }, cloth, this.rider); this.car.add(this.rider);
    for (const s of [-1, 1]) { const limb = (r0: number, r1: number, c: string, foot = false) => { const g = mesh((b) => { bar(b, [0, 0, 0], [0, -1, 0], r0, c, 9, r1); if (foot) { blob(b, 0, -1.03, -0.06, 0.045, 0.1, 0.12, '#f0eee8'); } }, cloth, this.rider); return g; }; this.legs.push({ thigh: limb(0.082, 0.056, jeans), shin: limb(0.055, 0.04, jeans, true), s }); }
    this.car.visible = false; this.car.rotation.order = 'YXZ';
  }
  first(on: boolean) { this.rider.visible = !on; }
  start(x: number, z: number, h: number) { this.car.visible = true; this.track = null; this.target = null; this.speed = 0; this.heading = h; this.lean = 0; this.car.position.set(x, this.world.ground(x, z), z); }
  stop() { this.car.visible = false; this.track = null; this.target = null; this.speed = 0; }
  /** Lets the bicycle ride by itself. Returns false when no street leads there. */
  go(p: Place) { const c = this.car.position, w = this.world, r = w.route(w.nearestTaxi(c.x, c.z), w.nearestTaxi(p.x, p.z), this.speed > 1 ? this.heading : undefined); if (!r) return false; this.track = w.track(r); this.target = p; this.s = 0; return true; }
  get arrived() { return !!this.track && this.s >= this.track.length - 0.3; }
  get minutesLeft() { return this.track ? Math.max(1, Math.ceil((this.track.length - this.s) / 9 / 60)) : 0; }
  /** push -1..1, side -1..1. Any push by hand takes over from the autopilot. */
  update(dt: number, push: number, side: number) {
    dt = Math.min(dt, 0.05); const p = this.car.position, w = this.world, was = this.heading; if (this.track && (push < -0.2 || Math.abs(side) > 0.25)) { this.track = null; this.target = null; }
    if (this.track) { const t = this.track, want = this.arrived ? 0 : Math.min(TOP, along(t, this.s).v * 1.25, Math.max(0, this.room * 0.8)); this.speed += Math.min(Math.max(want - this.speed, -4 * dt), 2 * dt); this.s = Math.min(t.length, this.s + Math.max(0.3, this.speed) * dt); const a = along(t, Math.max(0, this.s - 0.5)), f = along(t, Math.min(t.length, this.s + 0.9)), d = Math.hypot(f.x - a.x, f.z - a.z); if (d > 0.3) { const g = Math.atan2(f.x - a.x, -(f.z - a.z)) - this.heading; this.heading += Math.atan2(Math.sin(g), Math.cos(g)) * (1 - Math.exp(-dt * 7)); } const k = 1 - Math.exp(-dt * 6), o = 0.9; p.x += (a.x - Math.cos(this.heading) * -o - p.x) * k; p.z += (a.z + Math.sin(this.heading) * o - p.z) * k; p.y += (a.y - p.y) * (1 - Math.exp(-dt * 10)); }
    else {
      const goal = push > 0 ? TOP * push : 0; this.speed += push > 0 ? Math.min(goal - this.speed, (3.4 - this.speed * 0.17) * dt) : push < 0 ? -Math.min(this.speed + (this.speed < 0.3 ? 1.2 : 0), 6.5 * dt) : -Math.min(this.speed, (0.35 + this.speed * 0.05) * dt); this.speed = Math.max(-1.2, this.speed);
      this.heading += (side * dt * Math.min(1.9, 4.6 / Math.max(1.6, Math.abs(this.speed))) * Math.min(1, Math.abs(this.speed) / 1.2)) * (this.speed < 0 ? -1 : 1); const dx = Math.sin(this.heading) * this.speed * dt, dz = -Math.cos(this.heading) * this.speed * dt, [x, z] = w.slide(p.x, p.z, dx, dz, 0.5, p.y), got = Math.hypot(x - p.x, z - p.z), need = Math.hypot(dx, dz); if (need > 0.004 && got < need * 0.7) this.speed *= Math.max(0.2, 1 - dt * 9); p.x = x; p.z = z; p.y += (w.floor(x, z, p.y) - p.y) * (1 - Math.exp(-dt * 12));
    }
    const s = Math.sin(this.heading), k = -Math.cos(this.heading), hf = w.floor(p.x + s * 0.55, p.z + k * 0.55, p.y), hb = w.floor(p.x - s * 0.5, p.z - k * 0.5, p.y), rate = Math.atan2(Math.sin(this.heading - was), Math.cos(this.heading - was)) / Math.max(dt, 1e-3), e = 1 - Math.exp(-dt * 6);
    this.pitch += (Math.max(-0.3, Math.min(0.3, Math.atan2(hf - hb, 1.05))) - this.pitch) * e; this.lean += (Math.max(-0.42, Math.min(0.42, (rate * this.speed) / 9.8)) - this.lean) * e; this.steer += (Math.max(-0.6, Math.min(0.6, rate * 1.05 / Math.max(1, this.speed))) - this.steer) * e; this.car.rotation.set(this.pitch, -this.heading, -this.lean); this.fork.rotation.y = -this.steer * 1.4;
    for (const q of this.wheels) q.rotation.x -= (this.speed * dt) / R; if (push > 0 || (this.track && this.speed > 1)) this.turn += dt * Math.min(9, 2 + this.speed * 0.62); this.crank.rotation.x = -this.turn; this.pedal();
  }
  /** Knees follow the pedals: two bones between hip and foot. */
  private pedal() {
    for (const { thigh, shin, s } of this.legs) { const a = this.turn + (s > 0 ? 0 : Math.PI), fy = BB[1] + Math.sin(a) * 0.17 + 0.1, fz = BB[2] + Math.cos(a) * 0.17 + 0.03, hy = HIP[1], hz = HIP[2], A = 0.43, B = 0.43, d = Math.min(A + B - 0.01, Math.hypot(fy - hy, fz - hz)), base = Math.atan2(fz - hz, hy - fy), bend = Math.acos((A * A + d * d - B * B) / (2 * A * d)), t = base - bend, ky = hy - Math.cos(t) * A, kz = hz + Math.sin(t) * A, q = Math.atan2(fz - kz, ky - fy);
      thigh.position.set(s * 0.09, hy, hz); thigh.rotation.x = -t; thigh.scale.y = A; shin.position.set(s * 0.1, ky, kz); shin.rotation.x = -q; shin.scale.y = B; }
  }
}
