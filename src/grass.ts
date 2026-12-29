import * as THREE from 'three';
import { grassMaterial } from './materials';
import type { World } from './world';

/** What grows at a spot: null, or the colour of the lawn there (0 to 1). */
export type Lawn = (x: number, z: number) => [number, number, number] | null;

/** Real blades around the visitor's feet. They stand on a fixed grid, so they stay where they are while the visitor walks. */
export class Grass {
  readonly mesh: THREE.InstancedMesh;
  private was = { x: 1e9, z: 1e9, n: -1 };
  private step: number; private reach: number;
  constructor(private world: World, phone: boolean, private count = phone ? 5200 : 30000) {
    this.step = phone ? 0.2 : 0.155; this.reach = (Math.sqrt(count) * this.step) / 2;
    const pos: number[] = [], col: number[] = [], nor: number[] = [], n = phone ? 6 : 10;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4, r = 0.015 + ((i * 37) % 11) * 0.0095, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.6 + ((i * 53) % 9) / 20, w = 0.0085, ux = Math.cos(a * 1.7) * w, uz = Math.sin(a * 1.7) * w, lx = Math.cos(a) * 0.045, lz = Math.sin(a) * 0.045;
      const A = [x - ux, 0, z - uz], B = [x + ux, 0, z + uz], C = [x + ux * 0.8 + lx * 0.3, h * 0.55, z + uz * 0.8 + lz * 0.3], D = [x - ux * 0.8 + lx * 0.3, h * 0.55, z - uz * 0.8 + lz * 0.3], T = [x + lx, h, z + lz];
      for (const p of [A, B, C, A, C, D, D, C, T]) { pos.push(...p); const s = 0.95 + 0.75 * p[1]; col.push(s * 0.95, s * 1.12, s * 0.8); nor.push(0, 1, 0); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.mesh = new THREE.InstancedMesh(g, grassMaterial(this.reach), count); this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3); this.mesh.frustumCulled = false; this.mesh.receiveShadow = !phone; this.mesh.count = 0; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  /** `version` changes when a square of ground has been painted. */
  update(eye: THREE.Vector3, lawn: Lawn, version: number) {
    const low = eye.y - this.world.ground(eye.x, eye.z) < 9; this.mesh.visible = low && eye.y > this.world.ground(eye.x, eye.z) - 1; if (!low) return;
    const w = this.was; if (Math.hypot(eye.x - w.x, eye.z - w.z) < 1.6 && w.n === version) return; w.x = eye.x; w.z = eye.z; w.n = version;
    const s = this.step, m = this.mesh.instanceMatrix.array as Float32Array, c = this.mesh.instanceColor!.array as Float32Array, R = this.reach, i0 = Math.floor((eye.x - R) / s), j0 = Math.floor((eye.z - R) / s), N = Math.floor((2 * R) / s); let n = 0;
    for (let j = j0; j < j0 + N; j++) for (let i = i0; i < i0 + N && n < this.count; i++) {
      const r = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5) % 1, q = (r * 57.3) % 1, x = (i + r) * s, z = (j + q) * s; if ((x - eye.x) ** 2 + (z - eye.z) ** 2 > R * R) continue;
      const g = lawn(x, z); if (!g || this.world.sunk(x, z, 0.3)) continue; const a = r * 6.283, h = 0.05 + q * 0.05 + 0.035 * Math.max(0, Math.sin(x * 0.7 + Math.sin(z * 0.5) * 2) * Math.sin(z * 0.6)), k = 0.8 + r * 0.5, ca = Math.cos(a) * k, sa = Math.sin(a) * k, o = n * 16, v = 0.85 + ((r * 91.7) % 1) * 0.4;
      m[o] = ca; m[o + 1] = 0; m[o + 2] = -sa; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = h; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = sa; m[o + 9] = 0; m[o + 10] = ca; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = this.world.ground(x, z) - 0.01; m[o + 14] = z; m[o + 15] = 1;
      c[n * 3] = g[0] * v; c[n * 3 + 1] = g[1] * v; c[n * 3 + 2] = g[2] * v; n++;
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true;
  }
}
