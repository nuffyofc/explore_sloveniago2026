import * as THREE from 'three';
import type { Taxi } from './taxi';
import { along, type World } from './world';

type Shot = 'tripod' | 'long' | 'wheel' | 'front' | 'side' | 'crane' | 'drone' | 'orbit';
const ORDER: Shot[] = ['front', 'tripod', 'drone', 'wheel', 'long', 'side', 'crane', 'orbit'];

/** Cuts between film cameras while the taxi drives itself. Fixed ones pan as the car passes, the others ride along. */
export class Film {
  private shot: Shot = 'front'; private n = -1; private left = 0; private t = 0; private side = 1; private at = new THREE.Vector3(); private aim = new THREE.Vector3(); private want = new THREE.Vector3(); private look = new THREE.Vector3(); private hidden = 0; private check = 0; private fresh = true;
  fov = 50;
  constructor(private world: World) {}
  restart() { this.left = 0; this.n = -1; }

  update(dt: number, taxi: Taxi, cam: THREE.PerspectiveCamera) {
    this.left -= dt; this.t += dt; if (this.left <= 0) this.cut(taxi);
    const c = taxi.car.position, h = taxi.heading, sx = Math.sin(h), sz = -Math.cos(h), fixed = this.shot === 'tripod' || this.shot === 'long' || this.shot === 'crane', far = fixed ? Math.hypot(this.at.x - c.x, this.at.z - c.z) : 0;
    if ((this.check += dt) > 0.2) { this.check = 0; const v = this.shot === 'drone' || this.shot === 'orbit' || this.free(this.at.x, this.at.z, c.x, c.z); this.hidden = v ? 0 : this.hidden + 0.2; if (this.hidden > 0.7 || (fixed && far > (this.shot === 'long' ? 130 : 75) && (this.at.x - c.x) * sx + (this.at.z - c.z) * sz < 0)) this.cut(taxi); }
    this.place(taxi); const k = this.fresh ? 1 : 1 - Math.exp(-dt * (this.shot === 'wheel' ? 9 : 4) * Math.max(1, taxi.boost * 0.8)), a = this.fresh ? 1 : 1 - Math.exp(-dt * (fixed ? 5 : 7) * taxi.boost); this.fresh = false;
    if (!fixed || this.shot === 'crane') this.at.lerp(this.want, k); this.aim.lerp(this.look, a); this.at.y = Math.max(this.at.y, this.world.ground(this.at.x, this.at.z) + 0.35);
    // a breath of handheld movement
    const s = this.shot === 'long' ? 0.004 : 0.012; cam.position.set(this.at.x + Math.sin(this.t * 1.7) * s * 2, this.at.y + Math.sin(this.t * 2.3) * s, this.at.z + Math.cos(this.t * 1.3) * s * 2); cam.lookAt(this.aim);
    const goal = this.shot === 'long' ? 16 : this.shot === 'tripod' ? Math.min(48, Math.max(20, 620 / Math.max(10, far))) : this.shot === 'wheel' ? 58 : this.shot === 'drone' ? 46 : this.shot === 'crane' ? 38 : 40; this.fov += (goal - this.fov) * (this.left > this.life - 0.05 ? 1 : 1 - Math.exp(-dt * 1.5));
  }
  private life = 7;
  private free(x: number, z: number, cx: number, cz: number) { return !this.world.insideBuilding(x, z) && this.world.sees(cx, cz, x, z, 0.5); }

  /** Next camera that has a clear view; a high one always has. */
  private cut(taxi: Taxi) {
    const c = taxi.car.position, h = taxi.heading, sx = Math.sin(h), sz = -Math.cos(h), t = taxi.track!; this.hidden = 0; this.fresh = true; this.t = Math.random() * 50; this.life = this.left = 6 + Math.random() * 3.5;
    for (let i = 0; i < ORDER.length; i++) {
      this.n = (this.n + 1) % ORDER.length; this.shot = ORDER[this.n]; this.side = Math.random() < 0.5 ? -1 : 1; const slow = t.length - taxi.s < 60;
      if (this.shot === 'tripod' || this.shot === 'long' || this.shot === 'crane') {
        if (slow || taxi.speed < 3) continue; let ok = false; const lead = Math.min(t.length - 5, taxi.s + (this.shot === 'long' ? 75 : 26) * Math.max(1, taxi.boost * 0.7)), p = along(t, lead), q = along(t, Math.min(t.length, lead + 3)), d = Math.hypot(q.x - p.x, q.z - p.z) || 1, ux = (q.x - p.x) / d, uz = (q.z - p.z) / d;
        for (const s of [this.side, -this.side]) for (const o of this.shot === 'crane' ? [9, 6] : [5.5, 4, 7.5]) { const x = p.x - uz * s * o, z = p.z + ux * s * o; if (ok || !this.free(x, z, c.x, c.z) || !this.free(x, z, p.x, p.z)) continue; ok = true; this.side = s; this.at.set(x, this.world.floor(x, z, p.y) + (this.shot === 'crane' ? 1.2 : this.shot === 'long' ? 1.5 : 0.55 + Math.random() * 1.1), z); }
        if (ok) break; continue;
      }
      this.place(taxi); if (this.shot === 'drone' || this.shot === 'orbit' || this.free(this.want.x, this.want.z, c.x, c.z)) { this.at.copy(this.want); break; }
    }
    this.place(taxi); this.aim.set(c.x + sx * 1.5, c.y + 0.9, c.z + sz * 1.5);
  }
  private place(taxi: Taxi) {
    const c = taxi.car.position, h = taxi.heading, sx = Math.sin(h), sz = -Math.cos(h), rx = -sz, rz = sx, s = this.side, g = 1 - Math.max(0, this.left) / this.life, P = (f: number, r: number, y: number) => this.want.set(c.x + sx * f + rx * r, c.y + y, c.z + sz * f + rz * r);
    this.look.set(c.x + sx * 0.6, c.y + 0.85, c.z + sz * 0.6);
    if (this.shot === 'wheel') { P(-3.4, s * 1.55, 0.5); this.look.set(c.x + sx * 9 + rx * s * 0.6, c.y + 0.75, c.z + sz * 9 + rz * s * 0.6); }
    else if (this.shot === 'front') P(7.4 - g * 1.6, s * (2.6 - g * 0.8), 1.0 + g * 0.3); else if (this.shot === 'side') P(0.6 + g * 1.4, s * 5.2, 1.15);
    else if (this.shot === 'drone') { P(-24 + g * 6, s * (8 - g * 6), 15 + g * 5); this.look.set(c.x + sx * 9, c.y, c.z + sz * 9); }
    else if (this.shot === 'orbit') { const a = h + Math.PI + s * (0.6 + g * 1.8); this.want.set(c.x + Math.sin(a) * 19, c.y + 11, c.z - Math.cos(a) * 19); }
    else if (this.shot === 'crane') this.want.set(this.at.x, this.world.ground(this.at.x, this.at.z) + 1.2 + g * 7, this.at.z);
  }
}
