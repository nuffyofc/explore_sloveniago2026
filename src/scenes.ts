import * as THREE from 'three';
import { Builder, LAYER } from './facades';
import { propMaterial } from './materials';
import { tube } from './props';
import type { World } from './world';

/** The border by the railway station, as surveyed for the map. */
const LINE = [[-1029.7, -130.8], [-1044.1, -67.8], [-1061.4, -3.9], [-1059.5, 45.4], [-1063.1, 58.1], [-1064.1, 62.1], [-1069.5, 84.1], [-1075.4, 106.6], [-1084.2, 143.2], [-1094, 180.1], [-1090, 197.8], [-1086.2, 210.6], [-1104.4, 277.6], [-1117.6, 326.4]];
export const BORDER_VIEW = { x: -1052, z: 84 };

/** Scenes that come and go: the old border fence, and the Christmas market. */
export class Scenes {
  readonly group = new THREE.Group();
  private fences: THREE.Group[] = []; private market: THREE.Mesh | null = null; private era = 0; private mat = propMaterial(0.8);
  constructor(private world: World) {}

  set(era: number, winter: boolean) {
    this.era = era; if (era && !this.fences[era]) { const f = (this.fences[era] = era === 1 ? this.wire() : this.mesh()); this.group.add(f); }
    this.fences.forEach((f, i) => { if (f) f.visible = i === era; }); if (winter && !this.market) { this.market = this.stalls(); this.group.add(this.market); } if (this.market) this.market.visible = winter;
  }
  /** Nobody crosses while the fence stands. */
  blocked(ax: number, az: number, bx: number, bz: number) {
    if (!this.era) return false; const s = (px: number, pz: number, qx: number, qz: number, x: number, z: number) => (qx - px) * (z - pz) - (qz - pz) * (x - px), far = Math.hypot(bx - ax, bz - az) || 1, ex = bx + ((bx - ax) / far) * 0.5, ez = bz + ((bz - az) / far) * 0.5;
    for (let i = 1; i < LINE.length; i++) { const [x0, z0] = LINE[i - 1], [x1, z1] = LINE[i]; if (s(x0, z0, x1, z1, ax, az) * s(x0, z0, x1, z1, ex, ez) < 0 && s(ax, az, ex, ez, x0, z0) * s(ax, az, ex, ez, x1, z1) < 0) return true; } return false;
  }
  private walk(step: number, f: (x: number, z: number, y: number, ux: number, uz: number, L: number) => void) { for (let i = 1; i < LINE.length; i++) { const [ax, az] = LINE[i - 1], [bx, bz] = LINE[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / step)); for (let k = 0; k < n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; f(x, z, this.world.ground(x, z), (bx - ax) / L, (bz - az) / L, L / n); } } }
  /** 1947: wooden posts and barbed wire, white marks, a warning board. */
  private wire() {
    const b = new Builder(), at: number[] = [], w = this.world, g = new THREE.Group(); let k = 0;
    this.walk(3, (x, z, y, ux, uz, L) => {
      const lean = Math.sin(k * 3.7) * 0.05; tube(b, x, z, y - 0.3, y + 1.65 + lean, 0.06, k % 3 ? '#7d6a52' : '#6b5a45', 6); if (k % 4 === 0) for (const s of [-1, 1]) b.quad([x - uz * s * 0.9 - 0.04, y, z + ux * s * 0.9], [x - uz * s * 0.9 + 0.04, y, z + ux * s * 0.9], [x + 0.04, y + 1.3, z], [x - 0.04, y + 1.3, z], [-uz * s, 0.4, ux * s], 1, 1, LAYER.plain, '#7d6a52');
      const X = x + ux * L, Z = z + uz * L, Y = w.ground(X, Z), line = (h0: number, h1: number) => { const m = 6; for (let i = 0; i < m; i++) { const p = (t: number) => [x + (X - x) * t, y + (Y - y) * t + h0 + (h1 - h0) * t - Math.sin(t * Math.PI) * 0.05, z + (Z - z) * t]; at.push(...p(i / m), ...p((i + 1) / m)); const c = p((i + 0.5) / m); at.push(c[0] - 0.03, c[1] - 0.03, c[2], c[0] + 0.03, c[1] + 0.03, c[2]); } };
      for (const h of [0.3, 0.65, 1.0, 1.35, 1.58]) line(h, h); line(0.3, 1.58); line(1.58, 0.3);
      if (k % 14 === 5) { b.box(x, y + 1.35, z, 0.55, y + 1.85, 0.03, Math.atan2(uz, ux), '#ece7da'); b.box(x, y + 1.44, z, 0.45, y + 1.5, 0.036, Math.atan2(uz, ux), '#a02a24'); b.box(x, y + 1.6, z, 0.45, y + 1.72, 0.036, Math.atan2(uz, ux), '#2a2a28'); } k++;
    });
    const l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.add(new THREE.Mesh(b.geometry(), this.mat), new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: '#4a4541' }))); return g;
  }
  /** 1970: a low wall with green mesh, flower tubs and border stones. */
  private mesh() {
    const b = new Builder(), at: number[] = [], w = this.world, g = new THREE.Group(); let k = 0;
    this.walk(2.5, (x, z, y, ux, uz, L) => {
      const X = x + ux * L, Z = z + uz * L, Y = w.ground(X, Z), turn = Math.atan2(uz, ux), lo = Math.min(y, Y); b.box((x + X) / 2, lo - 0.3, (z + Z) / 2, L / 2 + 0.02, Math.max(y, Y) + 0.45, 0.14, turn, '#c9c4b8'); b.box(x, y, z, 0.035, y + 1.6, 0.035, turn, '#3f6b4f'); const P = (t: number, h: number) => [x + (X - x) * t, y + (Y - y) * t + h, z + (Z - z) * t];
      for (let i = -5; i < 16; i++) { const a = i / 10; for (const s of [0, 1]) { let t0 = a, t1 = a + 0.5, h0 = s ? 1.55 : 0.45, h1 = s ? 0.45 : 1.55; if (t0 < 0) { h0 += ((h1 - h0) * -t0) / 0.5; t0 = 0; } if (t1 > 1) { h1 -= ((h1 - h0) * (t1 - 1)) / (t1 - t0); t1 = 1; } if (t0 < t1) at.push(...P(t0, h0), ...P(t1, h1)); } } at.push(...P(0, 1.57), ...P(1, 1.57));
      if (k % 6 === 3) for (const s of [-1, 1]) { const px = x - uz * s * 0.6, pz = z + ux * s * 0.6; tube(b, px, pz, y, y + 0.45, 0.32, '#a9a49a', 8, 0.4); for (let i = 0; i < 7; i++) b.box(px + Math.cos(i * 0.9) * 0.2, y + 0.42, pz + Math.sin(i * 0.9) * 0.2, 0.06, y + 0.62 + (i % 3) * 0.06, 0.06, i, i % 2 ? '#c8353f' : '#4f8447'); } k++;
    });
    const l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.add(new THREE.Mesh(b.geometry(), this.mat), new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: '#4f7a5e' }))); return g;
  }
  /** Bevkov trg in December: wooden stalls, a tall tree, strings of lamps. */
  private stalls() {
    const b = new Builder(), w = this.world, G = (c = 4) => new THREE.Color(c, c, c) as unknown as string, tx = -101, tz = -83, y = w.ground(tx, tz); tube(b, tx, tz, y, y + 1, 0.2, '#5a4030', 8);
    for (let i = 0; i < 7; i++) tube(b, tx, tz, y + 0.8 + i * 1.25, y + 2.9 + i * 1.25, 2.7 - i * 0.37, i % 2 ? '#1f4a2f' : '#25563a', 14, 0.25); for (let i = 0; i < 90; i++) { const h = i / 90, a = i * 2.4, r = 2.75 * (1 - h) + 0.12; b.box(tx + Math.cos(a) * r, y + 1.3 + h * 8.7, tz + Math.sin(a) * r, 0.055, y + 1.41 + h * 8.7, 0.055, a, i % 4 ? G() : '#c0272d'); } b.box(tx, y + 10.6, tz, 0.28, y + 11.1, 0.05, 0.5, G());
    const poles: number[][] = []; for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283 + 0.3, x = tx + Math.cos(a) * 11.5, z = tz + Math.sin(a) * 11.5; if (w.insideBuilding(x, z)) continue; const g = w.ground(x, z), t = a + Math.PI / 2, u = [Math.cos(t), Math.sin(t)], n = [-Math.cos(a), -Math.sin(a)], P = (s: number, d: number, h: number) => [x + u[0] * s + n[0] * d, g + h, z + u[1] * s + n[1] * d], wood = '#8a5c38';
      b.box(x + n[0] * 0.75, g, z + n[1] * 0.75, 1.35, g + 1.0, 0.12, t, wood); b.box(x + n[0] * 0.75, g + 1.0, z + n[1] * 0.75, 1.45, g + 1.06, 0.28, t, '#b98a5a'); b.box(x - n[0] * 0.95, g, z - n[1] * 0.95, 1.4, g + 2.3, 0.05, t, '#77502f'); for (const s of [-1.35, 1.35]) { const p = P(s, -0.1, 0); b.box(p[0], g, p[2], 0.04, g + 2.3, 0.9, t, wood); }
      const roof = i % 2 ? '#a62b2f' : '#2f6b4a'; for (const s of [1, -1]) for (const d of [1, -1]) b.quad(P(-1.6, s * 1.25, 2.2), P(1.6, s * 1.25, 2.2), P(1.6, 0, 2.95), P(-1.6, 0, 2.95), [n[0] * s * 0.5 * d, 0.85 * d, n[1] * s * 0.5 * d], 1, 1, LAYER.plain, d > 0 ? '#e9edf2' : roof); for (const s of [-1.4, 1.4]) for (const d of [1, -1]) b.tri(P(s, 1.1, 2.25), P(s, -1.1, 2.25), P(s, 0, 2.9), [u[0] * Math.sign(s) * d, 0, u[1] * Math.sign(s) * d], [[0, 0], [1, 0], [0.5, 1]], LAYER.plain, wood);
      for (let k = 0; k < 9; k++) { const p = P(-1.2 + k * 0.3, 0.75, 1.06), q = P(-1.45 + k * 0.36, 1.27, 2.1); b.box(p[0], g + 1.06, p[2], 0.09, g + 1.18 + ((k * 7 + i) % 4) * 0.05, 0.09, k, ['#c0392b', '#d9a441', '#efe6d2', '#4d7a45', '#7a4a2a'][(k + i) % 5]); b.box(q[0], q[1], q[2], 0.035, q[1] + 0.07, 0.035, 0, G()); } poles.push(P(0, 0, 3));
    }
    for (const p of poles) for (let k = 1; k < 14; k++) { const t = k / 14, top = y + 8.2; b.box(p[0] + (tx - p[0]) * t, p[1] + (top - p[1]) * t - Math.sin(t * Math.PI) * 1.1, p[2] + (tz - p[2]) * t, 0.045, p[1] + (top - p[1]) * t - Math.sin(t * Math.PI) * 1.1 + 0.09, 0.045, 0, G()); }
    const m = new THREE.Mesh(b.geometry(), this.mat); m.castShadow = true; return m;
  }
}
