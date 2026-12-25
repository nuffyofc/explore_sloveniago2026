import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Place } from './data';
import { along, type Track, type World } from './world';

/** A taxi that drives itself. The visitor only chooses where. */
export class Taxi {
  readonly car = makeCar();
  private body = this.car.getObjectByName('cabin')!;
  private wheels = this.car.children.filter((c) => c.name === 'wheel');
  track: Track | null = null;
  target: Place | null = null;
  s = 0;
  speed = 0;
  boost = 1;
  /** Free metres ahead, set from the traffic. */
  room = 99;
  heading = 0;
  private lean = 0; private dip = 0; private steer = 0;
  constructor(private world: World) { this.car.visible = false; }

  /** Returns false when no street leads there. */
  go(fromX: number, fromZ: number, to: Place) {
    const w = this.world, moving = this.car.visible, r = w.route(w.nearestTaxi(fromX, fromZ), w.nearestTaxi(to.x, to.z), moving ? this.heading : undefined);
    if (!r) return false;
    this.track = w.track(r); this.target = to; this.s = 0; this.speed = 0; this.lean = this.dip = this.steer = 0; this.car.visible = true;
    this.heading = this.aim(0); this.place();
    return true;
  }
  stop() { this.track = null; this.target = null; this.car.visible = false; this.speed = 0; }
  skip() { if (this.track) { this.s = Math.max(this.s, this.track.length - 40); this.speed = 5; this.heading = this.aim(this.s); this.place(); } }
  get arrived() { return !!this.track && this.s >= this.track.length - 0.15; }
  get minutesLeft() { return this.track ? Math.max(1, Math.ceil((this.track.length - this.s) / (8 * this.boost) / 60)) : 0; }
  lights(night: number) { const [w, r] = this.car.userData.lights as THREE.MeshStandardMaterial[]; w.emissiveIntensity = night * 5; r.emissiveIntensity = night * 3; }
  seat(inside: boolean) { this.body.visible = !inside; }

  update(dt: number) {
    const t = this.track;
    if (!t || this.arrived) { this.speed = 0; return; }
    const want = Math.min(along(t, this.s).v, Math.max(0.5, (this.room * 0.9) / this.boost));
    const before = this.speed; this.speed += Math.min(Math.max(want - this.speed, -4.5 * dt), 2.4 * dt);
    this.speed = Math.max(this.speed, 0.5);
    this.s = Math.min(t.length, this.s + this.speed * this.boost * dt);
    const old = this.heading, turn = this.aim(this.s) - old, ease = (r: number) => 1 - Math.exp(-dt * r);
    this.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * ease(14 * this.boost);
    // the body leans out of bends and dips when braking; the front wheels point where the car goes
    const rate = Math.atan2(Math.sin(this.heading - old), Math.cos(this.heading - old)) / Math.max(dt, 1e-3) / this.boost, ahead = this.aim(Math.min(t.length, this.s + 2.4)) - this.heading;
    this.lean += (Math.max(-0.05, Math.min(0.05, rate * this.speed * 0.016)) - this.lean) * ease(5); this.dip += (Math.max(-0.03, Math.min(0.03, ((this.speed - before) / Math.max(dt, 1e-3)) * 0.01)) - this.dip) * ease(4); this.steer += (Math.max(-0.55, Math.min(0.55, Math.atan2(Math.sin(ahead), Math.cos(ahead)) * 1.6)) - this.steer) * ease(8);
    this.place();
    for (const w of this.wheels) { w.rotation.x -= (this.speed * this.boost * dt) / 0.32; if (w.position.z < 0) w.rotation.y = -this.steer; }
  }
  /** Heading from the direction of travel a little ahead. 0 is north, clockwise. */
  private aim(s: number) {
    const t = this.track!, a = along(t, Math.max(0, s - 1.35)), b = along(t, Math.min(t.length, s + 1.35)); // back and front axle
    return Math.hypot(b.x - a.x, b.z - a.z) < 0.2 ? this.heading : Math.atan2(b.x - a.x, -(b.z - a.z));
  }
  private place() {
    const t = this.track!, p = along(t, this.s), f = along(t, Math.min(t.length, this.s + 2)), b = along(t, Math.max(0, this.s - 2)), d = Math.hypot(f.x - b.x, f.z - b.z);
    this.car.position.set(p.x, p.y + 0.04, p.z);
    this.car.rotation.set((d > 0.5 ? Math.atan2(f.y - b.y, d) : 0) + this.dip, -this.heading, this.lean, 'YXZ');
  }
}

/** Estate car: side profiles pulled across the width, then drawn in at nose, tail and roof like pressed metal. */
function makeCar() {
  const g = new THREE.Group(), mat = (c: string, r = 0.35, e = 0, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, emissive: e ? c : '#000', emissiveIntensity: 0 });
  const yellow = mat('#f0ae12', 0.24, 0, 0.1), glass = mat('#10171a', 0.05), black = mat('#1d2022', 0.75), alloy = mat('#b9bdbd', 0.3, 0, 0.8), white = mat('#f4f1e6', 0.15, 1), red = mat('#a3141c', 0.2, 1), plate = mat('#eeeeea', 0.5);
  g.userData.lights = [white, red];
  const bend = (geo: THREE.BufferGeometry) => {
    const p = geo.getAttribute('position'); geo.deleteAttribute('uv');
    for (let i = 0; i < p.count; i++) { const z = Math.max(0, Math.abs(p.getZ(i)) - 1.1), y = p.getY(i); p.setX(i, p.getX(i) * (1 - 0.13 * z * z) * (1 - Math.max(0, y - 0.9) * 0.3) * (1 - Math.max(0, 0.45 - y) * 0.12)); }
    return toCreasedNormals(geo, 0.6);
  };
  const put = (geo: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = g) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; to.add(o); return o; };
  const box = (w: number, h: number, l: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, l, 1, 1, 4).translate(x, y, z);
  const pull = (s: THREE.Shape, x0: number, x1: number, b: number) => bend(new THREE.ExtrudeGeometry(s, { depth: x1 - x0 - 2 * b, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 14 }).rotateY(Math.PI / 2).translate(x0 + b, 0, 0));
  const line = (pts: number[][]) => new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  // lower body with wheel arches; +z in the profile is forward
  const b = new THREE.Shape(); b.moveTo(-2.1, 0.32); b.lineTo(-1.77, 0.3); b.absarc(-1.35, 0.34, 0.41, Math.PI, 0, true); b.lineTo(0.94, 0.28); b.absarc(1.35, 0.34, 0.41, Math.PI, 0, true); b.lineTo(2.08, 0.3);
  b.quadraticCurveTo(2.2, 0.34, 2.19, 0.5); b.quadraticCurveTo(2.17, 0.7, 2.0, 0.76); b.quadraticCurveTo(1.6, 0.88, 1.12, 0.93); for (const [z, y] of [[0.6, 0.94], [0, 0.95], [-0.7, 0.96], [-1.4, 0.97]]) b.lineTo(z, y); b.lineTo(-2.0, 0.97); b.quadraticCurveTo(-2.17, 0.9, -2.17, 0.62); b.closePath();
  put(pull(b, -0.9, 0.9, 0.055), yellow);
  const rows = (list: number[][], m: THREE.Material, to: THREE.Object3D = g) => put(mergeGeometries(list.map((v) => bend(box(v[0], v[1], v[2], v[3], v[4], v[5]).toNonIndexed())))!, m, to);
  rows([[1.3, 0.4, 3.9, 0, 0.42, 0], [1.72, 0.13, 0.12, 0, 0.36, -2.19], [1.7, 0.16, 0.12, 0, 0.36, 2.17], [0.95, 0.1, 0.06, 0, 0.56, -2.225], ...[-1, 1].flatMap((x) => [[0.03, 0.09, 1.75, x * 0.895, 0.33, 0], [0.012, 0.5, 0.012, x * 0.903, 0.66, -0.28], [0.012, 0.5, 0.012, x * 0.903, 0.66, 0.72], [0.012, 0.42, 0.012, x * 0.903, 0.7, -1.02], [0.03, 0.03, 0.15, x * 0.905, 0.8, 0.5], [0.03, 0.03, 0.15, x * 0.905, 0.8, -0.5]])], black);
  rows([-1, 1].map((x) => [0.4, 0.12, 0.08, x * 0.68, 0.68, -2.19]), white); rows([-1, 1].map((x) => [0.22, 0.28, 0.08, x * 0.76, 0.76, 2.155]), red); rows([[0.5, 0.11, 0.02, 0, 0.4, -2.255], [0.5, 0.11, 0.02, 0, 0.62, 2.225]], plate);
  // cabin: dark glass, painted frame with window openings, roof
  const cabin = new THREE.Group(); cabin.name = 'cabin'; g.add(cabin);
  put(pull(line([[-2.0, 0.95], [1.1, 0.92], [0.7, 1.16], [0.28, 1.4], [-0.6, 1.44], [-1.6, 1.4], [-1.88, 1.16]]), -0.8, 0.8, 0.02), glass, cabin);
  const frame = line([[-2.02, 0.94], [1.14, 0.91], [0.7, 1.2], [0.28, 1.44], [-0.6, 1.48], [-1.62, 1.44], [-1.92, 1.16]]);
  for (const h of [[[0.86, 0.98], [0.22, 1.37], [-0.21, 1.39], [-0.21, 0.98]], [[-0.3, 0.98], [-0.3, 1.39], [-1.0, 1.38], [-1.06, 0.98]], [[-1.15, 0.98], [-1.09, 1.38], [-1.5, 1.35], [-1.76, 0.98]]]) frame.holes.push(new THREE.Path(h.map(([z, y]) => new THREE.Vector2(z, y))));
  for (const x of [-0.83, 0.79]) put(pull(frame, x, x + 0.04, 0), yellow, cabin);
  put(pull(line([[-1.7, 1.42], [0.3, 1.41], [0.12, 1.47], [-0.6, 1.5], [-1.6, 1.46]]), -0.82, 0.82, 0.025), yellow, cabin);
  rows([-1, 1].map((x) => [0.2, 0.12, 0.09, x * 0.98, 1.02, -0.78]), yellow, cabin); rows([[0.62, 0.15, 0.2, 0, 1.62, 0.25]], white, cabin); rows([[0.5, 0.05, 0.16, 0, 1.53, 0.25], ...[-1, 1].map((x) => [0.03, 0.03, 1.7, x * 0.74, 1.53, 0.72])], black, cabin);
  const tyre = mergeGeometries([new THREE.TorusGeometry(0.27, 0.075, 10, 28).scale(1, 1, 1.35).rotateY(Math.PI / 2), new THREE.CylinderGeometry(0.24, 0.24, 0.1, 24).rotateZ(Math.PI / 2)].map((q) => q.toNonIndexed()))!;
  const rim = mergeGeometries([new THREE.TorusGeometry(0.215, 0.018, 6, 28).rotateY(Math.PI / 2), ...[0, 1, 2, 3, 4].map((k) => new THREE.BoxGeometry(0.03, 0.2, 0.065).translate(0, 0.11, 0).rotateX((k / 5) * Math.PI * 2)), new THREE.CylinderGeometry(0.045, 0.045, 0.05, 12).rotateZ(Math.PI / 2)].map((q) => q.toNonIndexed()))!;
  for (const x of [-0.78, 0.78]) for (const z of [-1.35, 1.35]) {
    const w = put(tyre, black); w.name = 'wheel'; w.rotation.order = 'YXZ'; w.position.set(x, 0.34, z); const r = new THREE.Mesh(rim, alloy); r.position.x = Math.sign(x) * 0.075; w.add(r);
  }
  return g;
}
