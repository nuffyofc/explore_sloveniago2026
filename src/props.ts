import * as THREE from 'three';
import { bar } from './landmarks';
import type { City } from './data';
import { Builder, LAYER } from './facades';
import { cityOf } from './cities';
import type { World } from './world';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const GLOW = new THREE.Color(4, 4, 4); // brighter than any paint: the material lights these parts at night
export const PAINT = ['#f2f2f0', '#e4e5e6', '#b9bdc0', '#8b9094', '#4d5357', '#23272a', '#1a1c1e', '#8f1d22', '#20406e', '#31597a', '#5d6b58', '#a48f73'];

/** Splits a flat [x, z, heading, ...] list into city squares, in metres. */
export function bySquare(c: City, list: number[], n: number) {
  const out: number[][] = Array.from({ length: c.nx * c.nz }, () => []);
  for (let i = 0; i < list.length; i += n) {
    const x = list[i] / 10, z = list[i + 1] / 10, a = Math.floor((x - c.x0) / c.chunk), b = Math.floor((z - c.z0) / c.chunk);
    if (a >= 0 && b >= 0 && a < c.nx && b < c.nz) out[b * c.nx + a].push(x, z, ...list.slice(i + 2, i + n));
  }
  return out;
}

export class Props {
  private at: Record<keyof City['props'], number[][]>;
  private car = CARS.map((_, i) => carGeometry(i));
  constructor(city: City, private world: World) {
    this.at = Object.fromEntries(Object.entries(city.props).map(([k, v]) => [k, bySquare(city, v, k === 'lamps' ? 4 : 3)])) as Props['at'];
  }

  cars(square: number, mat: THREE.Material) {
    const l = this.at.cars[square], n = l.length / 3;
    if (!n) return null;
    const group = new THREE.Group(), kinds: number[] = [], M = new THREE.Matrix4(), e = new THREE.Euler(0, 0, 0, 'YXZ'), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < n; i++) kinds.push(carKind(cityOf(l[i * 3], l[i * 3 + 1]), Math.abs(Math.sin(l[i * 3] * 3.7 + l[i * 3 + 1] * 9.1) * 9173.3) % 1));
    for (let t = 0; t < CARS.length; t++) { const list = kinds.flatMap((k, i) => (k === t ? [i] : [])); if (!list.length) continue; const m = new THREE.InstancedMesh(this.car[t], mat, list.length); list.forEach((i, at) => {
      const x = l[i * 3], z = l[i * 3 + 1], h = (l[i * 3 + 2] * Math.PI) / 180, r = Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1, sx = Math.sin(h), sz = -Math.cos(h);
      const f = this.world.ground(x + sx * 1.5, z + sz * 1.5), b = this.world.ground(x - sx * 1.5, z - sz * 1.5);
      e.set(Math.atan2(f - b, 3), -h, 0); p.set(x, (f + b) / 2 + 0.02, z); s.setScalar(0.98 + r * 0.04);
      m.setMatrixAt(at, M.compose(p, q.setFromEuler(e), s)); m.setColorAt(at, c.set(t === 4 && r < 0.75 ? '#eeeeea' : PAINT[Math.floor(r * 997) % PAINT.length]));
    }); m.computeBoundingSphere(); m.castShadow = m.receiveShadow = true; group.add(m); }
    return group;
  }

  /** Lamps, benches, bins, racks: few and small, so one mesh per square. */
  still(square: number) {
    const b = new Builder(), each = (k: keyof City['props'], n: number, f: (x: number, y: number, z: number, turn: number, extra: number) => void) => {
      const l = this.at[k][square]; for (let i = 0; i < l.length; i += n) f(l[i], this.world.ground(l[i], l[i + 1]), l[i + 1], (l[i + 2] * Math.PI) / 180, l[i + 3]);
    };
    each('lamps', 4, (x, y, z, h, foot) => {
      const u = Math.sin(h), v = -Math.cos(h), P = (f: number, s: number, t: number) => [x + u * f + v * s, y + t, z + v * f - u * s];
      if (foot) { // park lamp: slim dark column, lit ring under a flat hat
        const dark = '#33393c'; tube(b, x, z, y, y + 0.05, 0.17, '#5a6063', 8); tube(b, x, z, y + 0.05, y + 0.9, 0.075, dark, 8, 0.07); tube(b, x, z, y + 0.9, y + 3.75, 0.055, dark, 8, 0.045); for (let i = 0; i < 3; i++) { const a = h + i * 2.0944; bar(b, [x + Math.cos(a) * 0.05, y + 3.72, z + Math.sin(a) * 0.05], [x + Math.cos(a) * 0.24, y + 4.12, z + Math.sin(a) * 0.24], 0.012, dark, 4); }
        tube(b, x, z, y + 3.78, y + 4.08, 0.07, GLOW, 8, 0.1); tube(b, x, z, y + 4.1, y + 4.16, 0.3, dark, 12, 0.31); tube(b, x, z, y + 4.16, y + 4.24, 0.31, dark, 12, 0.08); return;
      }
      const zinc = '#8b9294', head = '#4d5356'; // street lamp: tapered zinc pole, arm in a bow, flat LED head
      tube(b, x, z, y, y + 0.04, 0.2, '#777d7f', 8); tube(b, x, z, y + 0.04, y + 1.3, 0.095, zinc, 8, 0.09); tube(b, x, z, y + 1.3, y + 6.8, 0.082, zinc, 8, 0.05); b.box(x + u * 0.09, y + 0.55, z + v * 0.09, 0.045, y + 0.95, 0.012, h, '#6d7375'); let p = P(0, 0, 6.78);
      for (let i = 1; i <= 4; i++) { const t = i / 4, q = P(1.35 * t * t * 0.55 + 1.35 * t * 0.45, 0, 6.78 + 0.72 * Math.sin(t * 1.5708)); bar(b, p, q, 0.05 - t * 0.012, zinc, 6); p = q; }
      const W = (t: number) => 0.09 + 0.08 * Math.sin(t * 2.4 + 0.5); for (let i = 0; i < 4; i++) { const s = i / 4, e = s + 0.25, f0 = 1.3 + s * 0.72, f1 = 1.3 + e * 0.72, a = W(s), c = W(e); b.quad(P(f0, -a, 7.53), P(f1, -c, 7.55), P(f1, c, 7.55), P(f0, a, 7.53), [0, 1, 0], 1, 1, LAYER.plain, head); b.quad(P(f0, -a, 7.46), P(f1, -c, 7.48), P(f1, c, 7.48), P(f0, a, 7.46), [0, -1, 0], 1, 1, LAYER.plain, i ? GLOW : head); for (const k of [-1, 1]) b.quad(P(f0, a * k, 7.46), P(f1, c * k, 7.48), P(f1, c * k, 7.55), P(f0, a * k, 7.53), [v * k, 0, -u * k], 1, 1, LAYER.plain, head); }
      b.quad(P(2.02, -W(1), 7.48), P(2.02, W(1), 7.48), P(2.02, W(1), 7.55), P(2.02, -W(1), 7.55), [u, 0, v], 1, 1, LAYER.plain, head);
    });
    each('bench', 3, (x, y, z, h) => { // timber slats on cast legs, seat and back in one curve
      const at = (s: number, f: number, t: number) => [x + Math.cos(h) * s + Math.sin(h) * f, y + t, z + Math.sin(h) * s - Math.cos(h) * f], iron = '#2f3537', curve = [[0.25, 0.43], [0.15, 0.445], [0.04, 0.435], [-0.07, 0.42], [-0.17, 0.43], [-0.235, 0.53], [-0.27, 0.65], [-0.3, 0.77], [-0.325, 0.88]];
      for (const s of [-0.72, 0.72]) { for (let i = 1; i < curve.length; i++) bar(b, at(s, curve[i - 1][0], curve[i - 1][1] - 0.025), at(s, curve[i][0], curve[i][1] - 0.025), 0.02, iron, 4); bar(b, at(s, 0.2, 0.42), at(s, 0.25, 0), 0.026, iron, 5); bar(b, at(s, -0.16, 0.42), at(s, -0.28, 0), 0.026, iron, 5); bar(b, at(s, 0.21, 0.2), at(s, -0.21, 0.2), 0.015, iron, 4); bar(b, at(s, 0.22, 0.43), at(s, 0.2, 0.65), 0.018, iron, 4); bar(b, at(s, 0.21, 0.65), at(s, -0.27, 0.68), 0.022, iron, 5); }
      curve.forEach(([f, t], i) => { const [p, q] = [curve[Math.max(0, i - 1)], curve[Math.min(curve.length - 1, i + 1)]], L = Math.hypot(q[0] - p[0], q[1] - p[1]), df = (q[0] - p[0]) / L, dt = (q[1] - p[1]) / L, C = ['#8c6038', '#96693f', '#825734'][(i * 5) % 3], w = 0.042, m = 0.014, c = (s: number, a: number, n: number) => at(s, f + df * a + dt * n, t + dt * a - df * n), up = at(0, dt, -df).map((k, j) => k - at(0, 0, 0)[j]);
        b.quad(c(-0.9, -w, m), c(0.9, -w, m), c(0.9, w, m), c(-0.9, w, m), up, 1, 1, LAYER.plain, C); b.quad(c(-0.9, -w, -m), c(0.9, -w, -m), c(0.9, w, -m), c(-0.9, w, -m), up.map((k) => -k), 1, 1, LAYER.plain, C); const e = at(0, df, dt).map((k, j) => k - at(0, 0, 0)[j]); for (const k of [-1, 1]) b.quad(c(-0.9, w * k, -m), c(0.9, w * k, -m), c(0.9, w * k, m), c(-0.9, w * k, m), e.map((g) => g * k), 1, 1, LAYER.plain, C); });
    });
    each('waste_basket', 3, (x, y, z, h) => { // round steel bin with timber staves and a rain hood
      tube(b, x, z, y, y + 0.06, 0.16, '#4b5254', 10); tube(b, x, z, y + 0.06, y + 0.8, 0.185, '#2b3032', 12, 0.205); for (let i = 0; i < 12; i++) { const a = h + (i / 12) * 6.28319; b.box(x + Math.cos(a) * 0.215, y + 0.12, z + Math.sin(a) * 0.215, 0.012, y + 0.76, 0.045, a, i % 2 ? '#86603c' : '#7b5636'); } for (const t of [0.8, 0.1]) tube(b, x, z, y + t, y + t + 0.035, 0.235, '#5d6567', 14); for (const k of [-1, 1]) bar(b, [x + Math.cos(h) * 0.19 * k, y + 0.82, z + Math.sin(h) * 0.19 * k], [x + Math.cos(h) * 0.19 * k, y + 1.02, z + Math.sin(h) * 0.19 * k], 0.012, '#5d6567', 4); tube(b, x, z, y + 1.02, y + 1.09, 0.24, '#4b5254', 14, 0.1);
    });
    each('recycling', 3, (x, y, z, h) => ['#2f6db0', '#d9b21f', '#3c7d48'].forEach((c, i) => { const s = (i - 1) * 1.45, a = x + Math.cos(h) * s, d = z + Math.sin(h) * s; b.box(a, y + 0.1, d, 0.62, y + 1.2, 0.5, h, '#6d7477'); b.box(a, y + 1.2, d, 0.65, y + 1.34, 0.53, h, c); }));
    for (const k of ['bicycle_parking', 'bicycle_rental'] as const) each(k, 3, (x, y, z, h) => {
      for (let i = -2; i <= 2; i++) { const a = x + Math.cos(h) * i * 0.8, c = z + Math.sin(h) * i * 0.8, u = Math.sin(h) * 0.35, v = -Math.cos(h) * 0.35; tube(b, a - u, c - v, y, y + 0.8, 0.025, '#9aa1a4'); tube(b, a + u, c + v, y, y + 0.8, 0.025, '#9aa1a4'); b.box(a, y + 0.77, c, 0.025, y + 0.82, 0.37, h, '#9aa1a4'); }
      if (k === 'bicycle_rental') { const a = x + Math.cos(h) * 2.6, c = z + Math.sin(h) * 2.6; b.box(a, y, c, 0.28, y + 1.9, 0.1, h, '#2a6f58'); b.box(a, y + 1.1, c, 0.2, y + 1.7, 0.11, h, '#eef0ec'); }
    });
    each('fountain', 3, (x, y, z) => { tube(b, x, z, y, y + 0.5, 2.6, '#c9c3b6', 20); tube(b, x, z, y + 0.4, y + 0.51, 2.3, '#3b6d74', 20); tube(b, x, z, y, y + 1.3, 0.3, '#c9c3b6', 10); tube(b, x, z, y + 1.3, y + 1.45, 0.8, '#c9c3b6', 12); });
    return b.pos.length ? b.geometry() : null;
  }
}

export function tube(b: Builder, x: number, z: number, lo: number, hi: number, r: number, color: string | THREE.Color, sides = 7, top = r, layer: number = LAYER.plain) {
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * 6.28319, e = ((i + 1) / sides) * 6.28319, m = (a + e) / 2, ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e), s = (r - top) / Math.max(0.01, hi - lo), l = Math.hypot(1, s);
    b.quad([x + ca * r, lo, z + sa * r], [x + ce * r, lo, z + se * r], [x + ce * top, hi, z + se * top], [x + ca * top, hi, z + sa * top], [Math.cos(m) / l, s / l, Math.sin(m) / l], 1, 1, layer, color);
    if (top > 0.02) b.tri([x, hi, z], [x + ca * top, hi, z + sa * top], [x + ce * top, hi, z + se * top], [0, 1, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, color);
  }
}

/** Body shapes seen on these streets. l half length, w half width, hood and belt heights, a: foot of the windscreen, its top, end of the roof, foot of the rear window; h roof, ax half wheelbase, r wheel. */
interface Shape { l: number; w: number; nose: number; hood: number; belt: number; a: number[]; h: number; ax: number; r: number; clad?: boolean; van?: boolean; rails?: boolean; grille: number }
export const CARS: Shape[] = [
  { l: 2.03, w: 0.88, nose: 0.66, hood: 0.88, belt: 0.94, a: [-1.05, -0.2, 1.2, 1.84], h: 1.45, ax: 1.29, r: 0.31, grille: 0.34 }, // small French hatchback
  { l: 1.83, w: 0.82, nose: 0.76, hood: 0.97, belt: 1.0, a: [-1.0, -0.42, 1.32, 1.7], h: 1.55, ax: 1.15, r: 0.29, grille: 0.26, rails: true }, // small upright Italian car
  { l: 2.33, w: 0.91, nose: 0.68, hood: 0.9, belt: 0.96, a: [-1.12, -0.25, 1.75, 2.18], h: 1.47, ax: 1.36, r: 0.33, grille: 0.42, rails: true }, // estate
  { l: 2.17, w: 0.91, nose: 0.8, hood: 1.03, belt: 1.08, a: [-1.05, -0.3, 1.5, 2.02], h: 1.66, ax: 1.33, r: 0.36, grille: 0.46, clad: true, rails: true }, // small off-roader
  { l: 2.5, w: 0.98, nose: 0.86, hood: 1.18, belt: 1.24, a: [-1.98, -1.32, 2.4, 2.47], h: 1.98, ax: 1.6, r: 0.34, grille: 0.5, van: true }, // delivery van
  { l: 2.13, w: 0.9, nose: 0.67, hood: 0.89, belt: 0.95, a: [-1.1, -0.25, 1.15, 1.92], h: 1.46, ax: 1.32, r: 0.33, grille: 0.4 }, // German hatchback
];
/** Which shape stands where: Gorizia drives small, Nova Gorica likes estates and hatchbacks. */
const MIX = [[0.26, 0.31, 0.53, 0.7, 0.76, 1], [0.2, 0.55, 0.62, 0.78, 0.86, 1], [0.24, 0.3, 0.5, 0.68, 0.8, 1]];
export const carKind = (city: number, r: number) => Math.max(0, MIX[city].findIndex((v) => r < v));

/** A car, nose towards -z. White parts take the paint colour. */
export function carGeometry(kind = 5) {
  const C = CARS[kind], b = new Builder(), W = '#ffffff', G = '#182024', K = '#17191a', P0 = C.clad ? '#25282a' : W, sill = 0.24, mid = C.r + 0.3;
  const flip = (p: number[]) => [-p[0], p[1], p[2]], both = (a: number[], c: number[], d: number[], e: number[], n: number[], col: string) => { b.quad(a, c, d, e, n, 1, 1, LAYER.plain, col); b.quad(flip(a), flip(c), flip(d), flip(e), [-n[0], n[1], n[2]], 1, 1, LAYER.plain, col); };
  const L = C.l, w = C.w, st = [[-L, C.nose - 0.06, w * 0.76], [-L + 0.07, C.nose + 0.04, w * 0.87], [-L + 0.22, C.hood - 0.09, w * 0.95], [C.a[0], C.hood, w], [0, C.belt, w], [C.a[3] - 0.3, C.belt + 0.02, w], [L - 0.14, C.belt - 0.02, w * 0.95], [L, C.belt - 0.16, w * 0.86]].filter((q, i, l) => !i || q[0] > l[i - 1][0] + 0.02);
  for (let i = 0; i < st.length - 1; i++) { const [z0, y0, w0] = st[i], [z1, y1, w1] = st[i + 1], D = Math.hypot(z1 - z0, y1 - y0), k = ((w0 - w1) / (z1 - z0)) * 0.9;
    both([w0 * 0.96, sill, z0], [w1 * 0.96, sill, z1], [w1, mid, z1], [w0, mid, z0], [0.98, -0.1, k], P0); both([w0, mid, z0], [w1, mid, z1], [w1 * 0.985, (mid + y1) / 2 + 0.06, z1], [w0 * 0.985, (mid + y0) / 2 + 0.06, z0], [0.99, 0.08, k], W); both([w0 * 0.985, (mid + y0) / 2 + 0.06, z0], [w1 * 0.985, (mid + y1) / 2 + 0.06, z1], [w1 * 0.9, y1, z1], [w0 * 0.9, y0, z0], [0.8, 0.58, k], W);
    b.quad([-w0 * 0.9, y0, z0], [w0 * 0.9, y0, z0], [w1 * 0.9, y1, z1], [-w1 * 0.9, y1, z1], [0, (z1 - z0) / D, -(y1 - y0) / D], 1, 1, LAYER.plain, W); }
  const [zf, yf, wf] = st[0], [zb, yb, wb] = st[st.length - 1], face = (x0: number, x1: number, y0: number, y1: number, z: number, s: number, c: string) => b.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, s], 1, 1, LAYER.plain, c);
  face(-wf, wf, sill, yf, zf, -1, W); face(-wb, wb, sill, yb, zb, 1, W); face(-wf * 0.8, wf * 0.8, sill + 0.02, sill + 0.15, zf - 0.012, -1, K); face(-C.grille, C.grille, yf - 0.2, yf - 0.06, zf - 0.014, -1, K); for (let i = 0; i < 3; i++) face(-C.grille, C.grille, yf - 0.185 + i * 0.045, yf - 0.175 + i * 0.045, zf - 0.02, -1, '#a9b0b3'); face(-0.055, 0.055, yf - 0.165, yf - 0.065, zf - 0.026, -1, '#d6dadb'); face(-0.05, 0.05, yb - 0.17, yb - 0.08, zb + 0.014, 1, '#d6dadb'); face(-wb * 0.9, wb * 0.9, sill, sill + 0.14, zb + 0.012, 1, K);
  for (const [z, s, y] of [[zf - 0.02, -1, sill + 0.2], [zb + 0.018, 1, C.van ? 0.62 : sill + 0.28]]) { face(-0.26, 0.26, y, y + 0.11, z, s, '#f1f1ec'); face(-0.26, -0.225, y, y + 0.11, z + s * 0.002, s, '#2456a8'); }
  for (const s of [-1, 1]) { b.box(s * wf * 0.86, yf - 0.17, zf + 0.12, 0.17, yf - 0.03, 0.13, s * 0.32, '#e6ecee'); b.box(s * wf * 0.88, yf - 0.13, zf + 0.055, 0.07, yf - 0.06, 0.07, s * 0.32, GLOW as unknown as string); const y = C.van ? 0.8 : yb - 0.24; b.box(s * wb * 0.93, y, zb - 0.05, 0.1, y + (C.van || kind === 1 ? 0.42 : 0.17), 0.08, 0, '#a5141b'); b.box(s * (w + 0.1), C.belt + 0.02, C.a[0] + 0.32, 0.09, C.belt + 0.17, 0.05, 0, kind === 4 ? K : W); if (C.rails) b.box(s * w * 0.68, C.h + 0.01, (C.a[1] + C.a[2]) / 2, 0.018, C.h + 0.05, (C.a[2] - C.a[1]) * 0.44, 0, '#51575a'); }
  // glasshouse: tapered cabin, windows let into painted pillars
  const by = C.belt - 0.03, tw = w * (C.van ? 0.9 : 0.75), bw = w * 0.9, ty = C.h - 0.05, f0 = [bw, by, C.a[0]], f1 = [tw, ty, C.a[1]], r1 = [tw, ty, C.a[2]], r0 = [bw, by, C.a[3]], nx = new THREE.Vector3(ty - by, bw - tw, 0).normalize().toArray(), at = (z: number, t: number, o = 0) => [bw + (tw - bw) * t + o, by + (ty - by) * t, z];
  both(f0, r0, r1, f1, nx, W); const front = (t: number) => C.a[0] + (C.a[1] - C.a[0]) * t, back = (t: number) => C.a[3] + (C.a[2] - C.a[3]) * t, glass = (z0: number, z1: number, t0 = 0.1, t1 = 0.86) => both(at(Math.max(z0, front(t0) + 0.12), t0, 0.012), at(Math.min(z1, back(t0) - 0.16), t0, 0.012), at(Math.min(z1, back(t1) - 0.1), t1, 0.012), at(Math.max(z0, front(t1) + 0.08), t1, 0.012), nx, G); const B = C.van ? -0.75 : (C.a[1] + C.a[2]) / 2 - 0.12;
  glass(-9, B - 0.035); if (!C.van) { const q = C.a[2] - 0.16; glass(B + 0.035, q); if (C.a[3] - C.a[2] > 0.25 || kind === 2) glass(q + 0.06, 9, 0.16, 0.8); }
  const panel = (z0: number, y0: number, w0: number, z1: number, y1: number, w1: number, c: string, o: number) => { const D = Math.hypot(z1 - z0, y1 - y0), n = [0, Math.abs(z1 - z0) / D, ((y1 - y0) / D) * (o < 0 ? -1 : 1)]; b.quad([-w0, y0, z0], [w0, y0, z0], [w1, y1, z1], [-w1, y1, z1], n, 1, 1, LAYER.plain, c); };
  panel(C.a[0], by, bw, C.a[1], ty, tw, W, -1); panel(C.a[0] + (C.a[1] - C.a[0]) * 0.05, by + (ty - by) * 0.07, bw * 0.92, C.a[1] - 0.05, ty - 0.03, tw * 0.93, G, -1.01); panel(C.a[3], by, bw, C.a[2], ty, tw, W, 1); if (!C.van) panel(C.a[3] + 0.012, by + 0.08, bw * 0.88, C.a[2] + 0.03, ty - 0.05, tw * 0.9, G, 1); else for (const s of [-1, 1]) b.box(s * 0.46, 1.35, C.l - 0.03, 0.34, 1.8, 0.03, 0, G);
  const m0 = C.a[1] + (C.a[2] - C.a[1]) * 0.3; for (const [z0, y0, z1, y1] of [[C.a[1], ty, m0, C.h], [m0, C.h, C.a[2] - 0.2, C.h - 0.01], [C.a[2] - 0.2, C.h - 0.01, C.a[2] + 0.03, ty]]) { b.quad([-tw * 0.93, y0, z0], [tw * 0.93, y0, z0], [tw * 0.93, y1, z1], [-tw * 0.93, y1, z1], [0, 1, 0], 1, 1, LAYER.plain, W); both([tw, ty, z0], [tw, ty, z1], [tw * 0.93, y1, z1], [tw * 0.93, y0, z0], [0.6, 0.8, 0], W); }
  for (const s of [-1, 1]) { for (const z of C.van ? [-0.72, 0.5] : [C.a[0] + 0.32, B, C.a[2] - 0.1]) b.box(s * (w - 0.002), sill + 0.12, z, 0.006, C.belt - 0.1, 0.006, 0, '#3a4043'); for (const z of C.van ? [-0.95] : [B - 0.18, C.a[2] - 0.28]) b.box(s * (w + 0.004), C.belt - 0.14, z, 0.012, C.belt - 0.105, 0.09, 0, C.clad ? K : '#c9cdcf'); if (C.clad) b.box(s * (w + 0.004), sill, 0, 0.02, sill + 0.13, C.ax - C.r - 0.06, 0, K); }
  for (const x of [-1, 1]) for (const z of [-C.ax, C.ax]) for (let i = 0, N = 14; i < N; i++) { // wheel, dark arch, five-spoke rim
    const a = (i / N) * 6.28319, e = ((i + 1) / N) * 6.28319, r = C.r, P = (t: number, q: number, d: number) => [x * (w + d), r + Math.sin(t) * q, z + Math.cos(t) * q], T = (q: number, d: number, c: string) => b.tri(P(0, 0, d), P(a, q, d), P(e, q, d), [x, 0, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, c);
    if (Math.sin((a + e) / 2) > -0.35) T(r + 0.075, 0.004, '#0d0e0f'); T(r, 0.014, K); T(r * 0.68, 0.018, i % 3 === 0 ? '#3b4043' : '#b4babc'); T(r * 0.16, 0.022, '#6d7477'); b.quad(P(a, r, 0.012), P(e, r, 0.012), P(e, r, -0.2), P(a, r, -0.2), [0, Math.sin(a), Math.cos(a)], 1, 1, LAYER.plain, K); }
  b.quad([-w * 0.9, sill, -L + 0.1], [w * 0.9, sill, -L + 0.1], [w * 0.9, sill, L - 0.1], [-w * 0.9, sill, L - 0.1], [0, -1, 0], 1, 1, LAYER.plain, K);
  const g = toCreasedNormals(b.geometry(), 0.7); g.computeBoundingSphere(); return g;
}

/** Leaf clusters on flat cards, lit as one round crown. Cheap enough for whole avenues. */
export function leafyTree() {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], uv: number[] = [], n = 62;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996, k = i % 3 === 0 ? 0.55 : 0.86, c = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const o = new THREE.Vector3(c.x * 0.36 * k, 0.62 + c.y * 0.27 * k, c.z * 0.36 * k), face = c.clone().add(new THREE.Vector3(Math.sin(i * 7.1), Math.sin(i * 3.7) * 0.6, Math.cos(i * 5.3)).multiplyScalar(0.7)).normalize();
    const u = new THREE.Vector3(0, 1, 0).cross(face).normalize(), v = face.clone().cross(u), s = 0.2 + 0.045 * Math.sin(i * 9.1);
    const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    for (const [p, t] of q) {
      const w = o.clone().addScaledVector(u, p * s).addScaledVector(v, t * s * 0.8), m = w.clone().sub(new THREE.Vector3(0, 0.55, 0)); m.y *= 1.3; m.normalize();
      const shade = (0.42 + 0.58 * Math.min(1, Math.max(0, (w.y - 0.3) / 0.55))) * (k < 0.6 ? 0.6 : 1);
      pos.push(w.x, w.y, w.z); nor.push(m.x, m.y, m.z); col.push(shade, shade, shade); uv.push(0.1 + 0.45 * (p + 1), 0.1 + 0.45 * (t + 1));
    }
  }
  const trunk = (x0: number, z0: number, y0: number, x1: number, z1: number, y1: number, r0: number, r1: number) => {
    const N = r0 > 0.03 ? 10 : 5;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 6.2832, b = ((i + 1) / N) * 6.2832;
      for (const [t, e] of [[a, 0], [b, 1], [b, 0], [a, 0], [a, 1], [b, 1]]) { const r = (e ? r1 : r0) * (e || y0 > 0 ? 1 : 1.25 + 0.2 * Math.sin(t * 5)); pos.push((e ? x1 : x0) + Math.cos(t) * r, e ? y1 : y0, (e ? z1 : z0) + Math.sin(t) * r); nor.push(Math.cos(t), 0, Math.sin(t)); col.push(1.05, 0.52, 1.0); uv.push(0.008 + 0.058 * (t === a ? i / N : (i + 1) / N), 0.02 + 0.96 * (e ? y1 : y0)); }
    }
  };
  trunk(0, 0, 0, 0.01, 0, 0.45, 0.042, 0.026); trunk(0.01, 0, 0.36, 0.16, 0.06, 0.62, 0.02, 0.008); trunk(0, 0, 0.4, -0.14, 0.09, 0.66, 0.02, 0.008); trunk(0.01, 0, 0.42, 0.02, -0.15, 0.7, 0.02, 0.008);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
export function leafTexture() {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d')!; let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  // the plain left edge is bark; the material draws its cracks
  g.fillStyle = '#a2a2a2'; g.fillRect(0, 0, 40, S); g.clearRect(40, 0, S, S);
  const leaf = (x: number, y: number, t: number, l: number, v: number) => { g.save(); g.translate(x, y); g.rotate(t); g.fillStyle = `rgb(${v},${v},${v * 0.86})`; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(-l * 0.1, -l * 0.95, l, 0); g.quadraticCurveTo(-l * 0.1, l * 0.95, -l, 0); g.fill(); g.strokeStyle = 'rgba(255,255,230,.28)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l * 0.9, 0); g.stroke(); g.restore(); };
  // twigs fan out from the middle with leaves along both sides
  for (let k = 0; k < 74; k++) { const a = rnd() * 6.283, d0 = Math.sqrt(rnd()) * 120, L = 62 + rnd() * 34, lit = 0.62 + 0.38 * (k / 74); let x = 282 + Math.cos(a) * d0, y = 230 + Math.sin(a) * d0, t = a + (rnd() - 0.5) * 1.6; for (let s = 0; s < L; s += 7) { const nx = x + Math.cos(t) * 7, ny = y + Math.sin(t) * 7; g.strokeStyle = 'rgb(88,72,60)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; t += (rnd() - 0.5) * 0.3; if (Math.hypot(x - 282, y - 230) > 204) break; for (const q of [-1, 1]) leaf(x + Math.cos(t + q) * 8, y + Math.sin(t + q) * 8, t + q * (0.7 + rnd() * 0.5), 8.500 + rnd() * 4, (120 + rnd() * 105) * lit + 18); } }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
