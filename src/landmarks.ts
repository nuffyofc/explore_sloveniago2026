import * as THREE from 'three';
import type { City } from './data';
import { Builder, LAYER } from './facades';
import { tube } from './props';
import * as G from './gorizia';
import { pond } from './pond';
import { rinkAt } from './bevkov';
import { RINK, type World } from './world';

/** The best-known buildings, modelled by hand from photos on the real footprints. */
export type P2 = [number, number];
export interface Band { wall?: string; layer?: number; tile?: number; depth?: number; frame?: string; bars?: number; cross?: number[]; rim?: string; sill?: boolean; glass?: number; blind?: number; roller?: number; arch?: boolean; pediment?: boolean }
/** Glass ground floors of the hand-made buildings, for the shopfronts. */
export const fronts: { a: P2; b: P2; inside: P2; top: number }[] = [];
export const rnd = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** The apartment is the whole top floor of Eda. The tower leaves that floor open; eda.ts builds its glass, core and rooms.
 *  `glass` is the outline of the rooms and `edge` of the slab, in metres along the city side and out from it. */
const EDA_T: P2[] = [[-214.8, 21.2], [-210.6, 22.4], [-192, 15.5], [-175.8, -39.3], [-195.3, -45]];
export const EDA = { k: 0.766, floor: 105.87, high: 2.7, glass: [[-11.3, -15.1], [-11.3, -13.27], [-1.37, 0], [47, 0], [47, -15.1]] as P2[], edge: [[-12.8, -16.6], [-12.75, -12.7], [-2.2, 1.38], [48.5, 1.38], [48.45, -16.65]] as P2[], lift: [[-157.7, -27.2], [-155.9, -34.6]] as [P2, P2], ground: 46.42 };
export const edaSide = (b: Builder) => { const c = mid(EDA_T), A = shrink(EDA_T, EDA.k, c); return new Side(b, A[2], A[3], c); };

/** One side of a building. a runs along it, d points outwards, y is height. */
export class Side {
  readonly L: number; private u: P2; private n: P2;
  constructor(readonly b: Builder, readonly A: P2, readonly B: P2, inside: P2) {
    this.L = Math.hypot(B[0] - A[0], B[1] - A[1]); this.u = [(B[0] - A[0]) / this.L, (B[1] - A[1]) / this.L]; this.n = [-this.u[1], this.u[0]];
    if ((inside[0] - A[0]) * this.n[0] + (inside[1] - A[1]) * this.n[1] > 0) this.n = [this.u[1], -this.u[0]];
  }
  p(a: number, y: number, d = 0) { return [this.A[0] + this.u[0] * a + this.n[0] * d, y, this.A[1] + this.u[1] * a + this.n[1] * d]; }
  xz(a: number, d = 0): P2 { const q = this.p(a, 0, d); return [q[0], q[2]]; }
  /** Lettering reads left to right for someone standing in front. */
  get flips() { return this.u[0] * this.n[1] - this.u[1] * this.n[0] < 0; }
  get turn() { return Math.atan2(this.u[1], this.u[0]); }
  /** Upright panel. dir 1 faces out, -1 faces in. */
  face(a0: number, a1: number, y0: number, y1: number, d: number, color: string | THREE.Color, layer: number = LAYER.plain, tile = 1, dir = 1) {
    if (a1 - a0 < 1e-3 || y1 - y0 < 1e-3) return; const n = [this.n[0] * dir, 0, this.n[1] * dir], q = [this.p(a0, y0, d), this.p(a1, y0, d), this.p(a1, y1, d), this.p(a0, y1, d)], uv = [[a0 / tile, y0 / tile], [a1 / tile, y0 / tile], [a1 / tile, y1 / tile], [a0 / tile, y1 / tile]];
    this.b.tri(q[0], q[1], q[2], n, [uv[0], uv[1], uv[2]], layer, color); this.b.tri(q[0], q[2], q[3], n, [uv[0], uv[2], uv[3]], layer, color);
  }
  /** Pane whose picture is stretched over it: cu by cv cells, starting at a seed so every room differs. */
  pane(a0: number, a1: number, y0: number, y1: number, d: number, layer: number = LAYER.glass, cu = 1, cv = 1, seed = 0) {
    const n = [this.n[0], 0, this.n[1]], q = [this.p(a0, y0, d), this.p(a1, y0, d), this.p(a1, y1, d), this.p(a0, y1, d)], s = Math.floor(seed) % 97, uv = [[s, s], [s + cu, s], [s + cu, s + cv], [s, s + cv]];
    this.b.tri(q[0], q[1], q[2], n, [uv[0], uv[1], uv[2]], layer, '#fff'); this.b.tri(q[0], q[2], q[3], n, [uv[0], uv[2], uv[3]], layer, '#fff');
  }
  /** Panel across the side, facing along it (s = 1 towards the far end). */
  cheek(a: number, y0: number, y1: number, d0: number, d1: number, s: number, color: string, layer: number = LAYER.plain, tile = 1) {
    this.b.quad(this.p(a, y0, d0), this.p(a, y0, d1), this.p(a, y1, d1), this.p(a, y1, d0), [this.u[0] * s, 0, this.u[1] * s], Math.abs(d1 - d0) / tile, (y1 - y0) / tile, layer, color);
  }
  level(a0: number, a1: number, d0: number, d1: number, y: number, up: number, color: string) { this.b.quad(this.p(a0, y, d0), this.p(a1, y, d0), this.p(a1, y, d1), this.p(a0, y, d1), [0, up, 0], 1, 1, LAYER.plain, color); }
  box(a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, color: string, layer: number = LAYER.plain, tile = 1, back = false, cap = color) {
    this.face(a0, a1, y0, y1, d1, color, layer, tile); if (back) this.face(a0, a1, y0, y1, d0, color, layer, tile, -1);
    this.cheek(a0, y0, y1, d0, d1, -1, color, layer, tile); this.cheek(a1, y0, y1, d0, d1, 1, color, layer, tile); this.level(a0, a1, d0, d1, y1, 1, cap); this.level(a0, a1, d0, d1, y0, -1, color);
  }
  /** A strip of wall with real openings: reveals, glass set back, bars, surrounds. */
  band(a0: number, a1: number, y0: number, y1: number, holes: P2[], lo: number, hi: number, o: Band = {}) {
    const { wall = '#eee', layer = LAYER.plain, tile = 1, depth = 0.22, frame = '#f1eee7', bars = 1, cross = [], glass = LAYER.glass } = o, dark = '#8f8a80';
    this.face(a0, a1, y0, lo, 0, wall, layer, tile); this.face(a0, a1, hi, y1, 0, wall, layer, tile);
    let x = a0;
    holes.forEach(([l, r], k) => {
      this.face(x, l, lo, hi, 0, wall, layer, tile); x = r; const m = (l + r) / 2, R = (r - l) / 2, top = o.arch ? hi - R : hi;
      this.cheek(l, lo, top, -depth, 0, 1, dark); this.cheek(r, lo, top, -depth, 0, -1, dark); this.level(l, r, -depth, 0, lo, 1, '#cfc9bd');
      if (o.arch) for (let i = 0; i < 8; i++) { // round top, cut out of the wall
        const e = Math.PI - (i / 8) * Math.PI, f = Math.PI - ((i + 1) / 8) * Math.PI, ax = m + Math.cos(e) * R, ay = top + Math.sin(e) * R, bx = m + Math.cos(f) * R, by = top + Math.sin(f) * R;
        this.b.quad(this.p(ax, ay), this.p(bx, by), this.p(bx, hi), this.p(ax, hi), [this.n[0], 0, this.n[1]], 1, 1, LAYER.plain, wall);
        this.b.quad(this.p(ax, ay, -depth), this.p(bx, by, -depth), this.p(bx, by), this.p(ax, ay), [0, -1, 0], 1, 1, LAYER.plain, dark);
        if (o.rim) this.b.quad(this.p(m + Math.cos(e) * R, top + Math.sin(e) * R, 0.07), this.p(m + Math.cos(f) * R, top + Math.sin(f) * R, 0.07), this.p(m + Math.cos(f) * (R + 0.2), top + Math.sin(f) * (R + 0.2), 0.07), this.p(m + Math.cos(e) * (R + 0.2), top + Math.sin(e) * (R + 0.2), 0.07), [this.n[0], 0, this.n[1]], 1, 1, LAYER.plain, o.rim);
      } else this.level(l, r, -depth, 0, hi, -1, dark);
      const seed = this.A[0] * 3 + l * 7.3 + lo * 13.7; this.pane(l, r, lo, hi, -depth, glass, 1, 1, Math.abs(seed));
      const t = 0.045; for (let i = 0; i <= bars + 1; i++) { const c = l + ((r - l) * i) / (bars + 1); this.face(Math.max(l, c - t), Math.min(r, c + t), lo, top, -depth + 0.05, frame); }
      for (const c of [0, ...cross, 1]) { const y = lo + (top - lo) * c; this.face(l, r, Math.max(lo, y - t), Math.min(hi, y + t), -depth + 0.055, frame); }
      if (o.blind && rnd(seed) < o.blind) { const y = hi - (hi - lo) * (0.3 + rnd(seed, 2) * 0.6); this.b.quad(this.p(l, y, 0.12), this.p(r, y, 0.12), this.p(r, hi, -0.05), this.p(l, hi, -0.05), [this.n[0], 0.1, this.n[1]], 1, 1, LAYER.plain, rnd(seed, 3) < 0.6 ? '#c98f3e' : '#b9a27c'); }
      if (o.roller && rnd(seed, 5) < o.roller) this.face(l + 0.03, r - 0.03, hi - (hi - lo) * (0.25 + rnd(seed, 6) * 0.7), hi - 0.02, -depth + 0.07, '#d8caa8');
      if (o.rim) { const w = 0.16; this.box(l - w, l, lo, top, 0, 0.07, o.rim); this.box(r, r + w, lo, top, 0, 0.07, o.rim); if (!o.arch) this.box(l - w, r + w, hi, hi + w, 0, 0.09, o.rim); }
      if (o.sill !== false) this.box(l - 0.2, r + 0.2, lo - 0.14, lo, 0, 0.17, o.rim ?? '#d8d2c5');
      if (o.pediment) { this.box(l - 0.35, r + 0.35, hi + 0.28, hi + 0.42, 0, 0.32, o.rim ?? '#e6dcc6'); if (k % 2 === 0) this.gable(l - 0.35, r + 0.35, hi + 0.42, 0.42, 0.26, o.rim ?? '#e6dcc6'); }
    });
    this.face(x, a1, lo, hi, 0, wall, layer, tile);
  }
  gable(a0: number, a1: number, y: number, rise: number, d: number, color: string) {
    const m = (a0 + a1) / 2; this.b.tri(this.p(a0, y, d), this.p(a1, y, d), this.p(m, y + rise, d), [this.n[0], 0, this.n[1]], [[0, 0], [1, 0], [0.5, 1]], LAYER.plain, color);
    for (const [e, s] of [[a0, -1], [a1, 1]]) this.b.quad(this.p(e, y, 0), this.p(e, y, d), this.p(m, y + rise, d), this.p(m, y + rise, 0), [this.u[0] * s * 0.5, 0.86, this.u[1] * s * 0.5], 1, 1, LAYER.plain, color);
  }
  /** Evenly spaced openings. */
  bays(a0: number, a1: number, n: number, w: number, skip?: (i: number) => boolean): P2[] { const s = (a1 - a0) / n, r: P2[] = []; for (let i = 0; i < n; i++) if (!skip?.(i)) r.push([a0 + (i + 0.5) * s - w / 2, a0 + (i + 0.5) * s + w / 2]); return r; }
}

export const mid = (p: P2[]): P2 => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
export const shrink = (p: P2[], k: number, c = mid(p)): P2[] => p.map(([x, z]) => [c[0] + (x - c[0]) * k, c[1] + (z - c[1]) * k]);
export const sides = (b: Builder, p: P2[]) => p.map((q, i) => new Side(b, q, p[(i + 1) % p.length], mid(p)));
export function lid(b: Builder, p: P2[], y: number, up: number, color: string) {
  const v = p.map(([x, z]) => new THREE.Vector2(x, z)); for (const t of THREE.ShapeUtils.triangulateShape(v, [])) b.tri([p[t[0]][0], y, p[t[0]][1]], [p[t[1]][0], y, p[t[1]][1]], [p[t[2]][0], y, p[t[2]][1]], [0, up, 0], [[0, 0], [1, 0], [0, 1]], LAYER.plain, color);
}
/** Outline pulled up to a height, with a roof. Outward sides come from the winding, so bent outlines work too. */
export function prism(b: Builder, p: P2[], y0: number, y1: number, color: string, layer: number = LAYER.plain, tile = 1, roof: string | null = '#a9a7a2', under = false) {
  const area = p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0), w = area > 0 ? 1 : -1; let run = 0;
  p.forEach((q, i) => { const r = p[(i + 1) % p.length], L = Math.hypot(r[0] - q[0], r[1] - q[1]); if (L < 0.01) return; const n = [((r[1] - q[1]) / L) * w, 0, (-(r[0] - q[0]) / L) * w];
    const uv = [[run / tile, y0 / tile], [(run + L) / tile, y0 / tile], [(run + L) / tile, y1 / tile], [run / tile, y1 / tile]], c = [[q[0], y0, q[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [q[0], y1, q[1]]]; run += L;
    b.tri(c[0], c[1], c[2], n, [uv[0], uv[1], uv[2]], layer, color); b.tri(c[0], c[2], c[3], n, [uv[0], uv[2], uv[3]], layer, color); });
  if (roof) lid(b, p, y1, 1, roof); if (under) lid(b, p, y0, -1, color);
}
/** Outline pushed outwards by d, corners mitred. */
export function grow(p: P2[], d: number): P2[] {
  const n = p.length, w = p.reduce((s, q, i) => { const r = p[(i + 1) % n]; return s + q[0] * r[1] - r[0] * q[1]; }, 0) > 0 ? 1 : -1, N = p.map((q, i): P2 => { const r = p[(i + 1) % n], L = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1; return [((r[1] - q[1]) / L) * w, (-(r[0] - q[0]) / L) * w]; });
  return p.map((q, i) => { const a = N[(i + n - 1) % n], c = N[i], k = d / Math.max(0.3, 1 + a[0] * c[0] + a[1] * c[1]); return [q[0] + (a[0] + c[0]) * k, q[1] + (a[1] + c[1]) * k]; });
}
/** Flat gravel roof up to a thin edge: from above only the gravel shows, as on the aerial photo. */
export function flatRoof(b: Builder, p: P2[], y: number, out: number, high: number, edge: string, gravel: string) { const q = grow(p, out); lid(b, q, y, 1, gravel); prism(b, q, y - high, y + 0.07, edge, LAYER.plain, 1, null); if (out > 0.05) lid(b, q, y - high, -1, edge); }
/** Things on a roof, square to the streets of the centre: x, z, half sizes, height. */
const units = (b: Builder, y: number, l: [number, number, number, number, number, string?][]) => { for (const [x, z, hx, hz, h, c] of l) b.box(x, y - 0.05, z, hx, y + h, hz, 0.253, c ?? '#a8a8a6'); };
export const ring = (x: number, z: number, r: number, n = 40, from = 0, to = Math.PI * 2): P2[] => Array.from({ length: to - from > 6.2 ? n : n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; });
/** Round bar between two points. */
export function bar(b: Builder, p: number[], q: number[], r: number, color: string, n = 8, r1 = r) {
  const A = new THREE.Vector3(...p), D = new THREE.Vector3(...q).sub(A).normalize(), U = new THREE.Vector3(Math.abs(D.y) > 0.9 ? 1 : 0, Math.abs(D.y) > 0.9 ? 0 : 1, 0).cross(D).normalize(), V = D.clone().cross(U);
  for (let i = 0; i < n; i++) { const e = (i / n) * 6.28319, f = ((i + 1) / n) * 6.28319, o = (t: number, c: number[], k: number) => [0, 1, 2].map((m) => c[m] + (U.getComponent(m) * Math.cos(t) + V.getComponent(m) * Math.sin(t)) * k), g = (e + f) / 2, N = [0, 1, 2].map((m) => U.getComponent(m) * Math.cos(g) + V.getComponent(m) * Math.sin(g));
    b.quad(o(e, p, r), o(f, p, r), o(f, q, r1), o(e, q, r1), N, 1, 1, LAYER.plain, color); b.tri(p, o(e, p, r), o(f, p, r), [-D.x, -D.y, -D.z], [[0, 0], [0, 0], [0, 0]], LAYER.plain, color); if (r1 > 0.01) b.tri(q, o(e, q, r1), o(f, q, r1), [D.x, D.y, D.z], [[0, 0], [0, 0], [0, 0]], LAYER.plain, color); }
}
/** Hipped roof over a rectangle given by one side: length along it, depth behind it. */
export function hip(s: Side, a0: number, a1: number, d0: number, d1: number, y: number, rise: number, color: string, layer: number = LAYER.tiles, ends = true) {
  const W = Math.abs(d1 - d0) / 2, m = (d0 + d1) / 2, e = ends ? W : 0, n = (x: number[], q: number[], r: number[]) => { const A = new THREE.Vector3(...x), v = new THREE.Vector3(...q).sub(A).cross(new THREE.Vector3(...r).sub(A)).normalize(); if (v.y < 0) v.negate(); return v.toArray(); };
  const sl = Math.hypot(W, rise) / 2, R0 = s.p(a0 + e, y + rise, m), R1 = s.p(a1 - e, y + rise, m), L = (a1 - a0) / 2;
  for (const d of [d0, d1]) { const A = s.p(a0, y, d), B = s.p(a1, y, d), N = n(A, B, R1); s.b.tri(A, B, R1, N, [[0, 0], [L, 0], [L - e / 2, sl]], layer, color); s.b.tri(A, R1, R0, N, [[0, 0], [L - e / 2, sl], [e / 2, sl]], layer, color); }
  if (ends) for (const [a, R] of [[a0, R0], [a1, R1]] as [number, number[]][]) { const A = s.p(a, y, d0), B = s.p(a, y, d1); s.b.tri(A, B, R, n(A, B, R), [[0, 0], [W, 0], [W / 2, sl]], layer, color); }
}

// ---------- town hall ----------
function townHall(b: Builder, g: number) {
  const Q: P2[] = [[3.7, -114.3], [95.3, -90.7], [99.3, -106.4], [7.7, -130]], [F, E, B, W] = sides(b, Q), wall = '#dacdb2', rim = '#e6dcc8', joint = '#bfb296', stone = '#c4bcac', n = 25, s = F.L / n, A = 5.2, H = 3.62, top = g + A + 4 * H, floors = [0, 1, 2, 3], win: Band = { wall, rim, cross: [0.68], roller: 0.62 };
  const row = (S: Side, a0: number, a1: number, k: number, y: number) => S.band(a0, a1, y, y + H, S.bays(a0, a1, k, 1.36), y + 1, y + 2.75, win);
  // the walls are clad in cream slabs: upright joints, one between the windows and one beside each
  const slabs = (S: Side, a0: number, a1: number, w: number) => { for (let a = a0 + w; a < a1 - 0.1; a += w) S.face(a - 0.02, a + 0.02, g + A + 0.12, top, 0.012, joint); };
  // arcade of rough stone pillars, walkway behind
  for (let i = 0; i <= n; i++) { const a = Math.min(F.L - 0.58, Math.max(0.58, i * s)); F.box(a - 0.58, a + 0.58, g - 0.6, g + 4.5, -1.1, 0, stone, LAYER.ashlar, 1.5, true); F.box(a - 0.66, a + 0.66, g + 4.2, g + 4.5, -1.15, 0.08, '#cfc7b6'); }
  F.face(0, F.L, g + 4.5, g + A, 0, wall); F.face(0, F.L, g + 4.5, g + A, -1.1, wall, LAYER.plain, 1, -1); F.level(0, F.L, -4.4, 0, g + 4.5, -1, '#cfc6b3'); F.level(0, F.L, -4.4, 0.4, g + 0.03, 1, '#b8b3a8');
  F.b.quad(F.p(0, g + 0.03, 0.4), F.p(F.L, g + 0.03, 0.4), F.p(F.L, g - 0.5, 0.4), F.p(0, g - 0.5, 0.4), [F.p(0, 0, 1)[0] - F.A[0], 0, F.p(0, 0, 1)[2] - F.A[1]], 1, 1, LAYER.plain, '#a9a49a');
  const I = new Side(b, F.xz(0, -4.4), F.xz(F.L, -4.4), [52, -115]); I.band(0, F.L, g - 0.4, g + 4.5, I.bays(0, F.L, n, 2.1), g + 0.75, g + 3.5, { wall: '#cfc3aa', frame: '#4b4038', cross: [0.7], bars: 2 });
  F.box(0, F.L, g + A - 0.12, g + A + 0.12, 0, 0.16, rim);
  // three tall openings behind four stone pilasters, balcony, flags
  const p0 = 11 * s, p1 = 14 * s, ph = g + A + 3 * H - 0.5;
  for (const f of floors) { const y = g + A + f * H; if (f < 3) { row(F, 0, p0, 11, y); row(F, p1, F.L, 11, y); } else row(F, 0, F.L, n, y); }
  slabs(F, 0, p0, s / 3); slabs(F, p1, F.L, s / 3);
  F.face(p0, p1, ph, g + A + 3 * H, 0, wall); F.level(p0, p1, -1, 0, ph, -1, '#8f8a80'); F.cheek(p0, g + A, ph, -1, 0, 1, wall); F.cheek(p1, g + A, ph, -1, 0, -1, wall);
  const ps = (ph - g - A) / 3; for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) { const y = g + A + k * ps; F.pane(p0 + i * s, p0 + (i + 1) * s, y, y + ps, -1, LAYER.curtain, 2, 1, i * 3 + k); F.box(p0 + i * s, p0 + (i + 1) * s, y + ps - 0.3, y + ps + 0.08, -1, -0.8, '#3a3f40'); }
  for (let i = 0; i <= 3; i++) { const a = p0 + i * s; F.box(a - 0.48, a + 0.48, g + A, ph + 0.35, -0.9, 0.55, stone, LAYER.ashlar, 1.5); F.box(a - 0.62, a + 0.62, ph + 0.05, ph + 0.4, -0.2, 0.68, '#cfc7b6'); }
  F.box(p0 - 0.9, p1 + 0.9, g + A - 0.3, g + A, 0, 1.7, '#cfc7b6'); for (let a = p0 - 0.8; a <= p1 + 0.8; a += 0.28) F.box(a - 0.02, a + 0.02, g + A, g + A + 1, 1.58, 1.62, '#2f3536'); F.box(p0 - 0.85, p1 + 0.85, g + A + 1, g + A + 1.07, 1.55, 1.65, '#2f3536');
  [['#fff', '#2458a6', '#c8262c'], ['#2458a6', '#2458a6', '#2458a6'], ['#c8262c', '#fff', '#2e7d46']].forEach((c, i) => { const a = p0 + (i + 0.5) * s; bar(b, F.p(a, g + A + 0.9, 1.6), F.p(a, g + A + 4.4, 3), 0.035, '#d9d9d6', 5); c.forEach((q, k) => { const y = g + A + 4.2 - k * 0.62; for (const d of [1, -1]) F.face(a - 0.02 - 0.85, a - 0.02, y - 0.62, y, 2.92 - k * 0.24 + d * 0.004, q, LAYER.plain, 1, d); }); });
  // back, over a base of the same stone
  B.band(0, B.L, g - 0.6, g + A, B.bays(0, B.L, n, 1.5), g + 1.2, g + 3.6, { wall: stone, layer: LAYER.ashlar, tile: 1.5, rim, cross: [0.7] }); for (const f of floors) row(B, 0, B.L, n, g + A + f * H); slabs(B, 0, B.L, s / 3); B.box(0, B.L, g + A - 0.12, g + A + 0.12, 0, 0.16, rim);
  // short ends: a window either side of a stone balcony on each floor, two ways into the arcade below
  for (const S of [E, W]) {
    const m = S.L / 2, near = S === E ? 1 : -1, w: P2[] = [[m - 6, m - 4.5], [m - 1.25, m + 1.25], [m + 4.5, m + 6]], gates: P2[] = near > 0 ? [[0.9, 3.7], [5, 7]] : [[S.L - 3.7, S.L - 0.9], [S.L - 7, S.L - 5]].reverse() as P2[];
    S.band(0, S.L, g - 0.6, g + A, gates, g - 0.4, g + 3.7, { wall: stone, layer: LAYER.ashlar, tile: 1.5, bars: 0, sill: false, glass: LAYER.plain, frame: '#4a4238', depth: 1 }); for (const [l, r] of gates) S.face(l, r, g - 0.4, g + 3.7, -0.93, '#3b3630'); S.box(0, S.L, g + A - 0.12, g + A + 0.12, 0, 0.16, rim); slabs(S, 0, S.L, 1.36);
    for (const f of floors) { const y = g + A + f * H; S.band(0, S.L, y, y + H, [w[0], w[2]], y + 1, y + 2.75, win); S.face(w[1][0], w[1][1], y + 0.15, y + 2.75, 0.02, '#efe9da'); S.pane(w[1][0] + 0.08, w[1][1] - 0.08, y + 0.2, y + 2.7, 0.04, LAYER.curtain, 2, 1, f * 7 + near); S.box(m - 1.75, m + 1.75, y - 0.12, y + 0.14, 0, 1.25, '#c9c1b0'); for (const e of [m - 1.75, m + 1.55]) S.box(e, e + 0.2, y + 0.14, y + 1.1, 0, 1.25, '#c9c1b0'); S.box(m - 1.55, m + 1.55, y + 1.02, y + 1.1, 1.12, 1.2, '#3a3f40'); for (let a = m - 1.4; a < m + 1.5; a += 0.2) S.box(a - 0.015, a + 0.015, y + 0.14, y + 1.04, 1.14, 1.18, '#3a3f40'); }
  }
  for (const S of [F, E, B, W]) { S.box(-0.9, S.L + 0.9, top + 0.42, top + 0.72, -0.4, 0.95, rim); S.box(-0.3, S.L + 0.3, top, top + 0.2, 0, 0.3, rim); for (let a = 0.2; a < S.L; a += 0.63) S.box(a, a + 0.26, top + 0.16, top + 0.44, 0, 0.72, '#cfc3a6'); }
  hip(F, -1.05, F.L + 1.05, 1.05, -17.25, top + 0.72, 3.25, '#a9583b');
  for (let i = 1; i < 12; i++) for (const d of [-3.4, -12.8]) { const a = (i * F.L) / 12 + (d < -9 ? 1.4 : 0), y = top + 2.1; F.box(a - 0.55, a + 0.55, y - 0.8, y + 0.75, d - 0.38, d + 0.38, '#b9765a', LAYER.brick, 1, true); F.box(a - 0.66, a + 0.66, y + 0.75, y + 0.9, d - 0.5, d + 0.5, '#c4b8a2', LAYER.plain, 1, true); }
  for (const a of [21, 46, 71]) bar(b, F.p(a, top + 3.8, -8.1), F.p(a, top + 9, -8.1), 0.04, '#8f9496', 4); // lightning rods
}

// ---------- theatre ----------
/** Outline and heights from the laser scan: low roof over the colonnade, main block, auditorium, stage tower, round hall. */
function theatre(b: Builder, sign: Sign) {
  const f = 49.35, red = '#bd6e50', grey = '#bdb7ab', pale = '#cbc4b6', white = '#e4e0d6', flat = '#8b8b8c', F = new Side(b, [102.6, -55.6], [93.2, -19.5], [125, -30]), N = new Side(b, [130.3, -48.8], [102.6, -55.6], [125, -30]), beam = f + 4.4, deck = f + 5.7, slab = f + 9.1, low = 59.35;
  /** Brick pier with a concrete foot. */
  const pier = (S: Side, a: number, w: number, y1: number, d0 = -0.9, d1 = 0) => { S.box(a - w / 2, a + w / 2, f - 1, y1, d0, d1, red, LAYER.brick, 1, true); S.box(a - w / 2 - 0.025, a + w / 2 + 0.025, f - 1, f + 1.15, d0 - 0.025, d1 + 0.025, '#cfcabd', LAYER.plain, 1, true); };
  const colonnade = (S: Side, a0: number, a1: number, n: number, skip0 = false, skip1 = false) => { // brick piers below, thin white posts and a glazed gallery above
    const w = (a1 - a0) / n; for (let i = skip0 ? 1 : 0; i <= n - (skip1 ? 1 : 0); i++) { const a = a0 + i * w; pier(S, a, 0.85, beam); for (const e of [-0.24, 0.24]) S.box(a + e - 0.09, a + e + 0.09, deck, slab, -0.6, -0.42, white, LAYER.plain, 1, true); }
    S.box(a0 - 0.4, a1 + 0.4, beam, deck, -0.9, 0, red, LAYER.brick, 1, true); S.box(a0 - 0.4, a1 + 0.4, deck, deck + 0.14, -0.95, 0.06, grey, LAYER.plain, 1, true); for (const y of [0.5, 0.95]) S.box(a0, a1, deck + y, deck + y + 0.05, -0.2, -0.15, '#d5d6d2');
  };
  const b0 = 10.2, b1 = 25.4, E = F.L; colonnade(F, 0.45, b0, 4, false, true); colonnade(F, b1, E - 0.4, 4, true); colonnade(N, 0.5, N.L - 0.5, 11);
  const J = new Side(b, F.B, [99.2, -15.6], [125, -30]); colonnade(J, 0.4, J.L, 2); J.pane(0, J.L, f - 0.4, beam + 0.2, -1.2, LAYER.vitrine, 2, 1, 21); J.pane(0, J.L, deck, slab, -1.1, LAYER.curtain, 2, 1, 23);
  // glass behind, ceiling of the walk
  F.pane(0, b0, f - 0.4, beam + 0.2, -3.2, LAYER.vitrine, 4, 1, 3); F.pane(b1, E, f - 0.4, beam + 0.2, -3.2, LAYER.vitrine, 5, 1, 9); F.pane(0, E, deck, slab, -3, LAYER.curtain, 15, 1, 5); N.pane(0, N.L, f - 0.4, beam + 0.2, -3.2, LAYER.curtain, 11, 1, 4); N.pane(0, N.L, deck, slab, -3, LAYER.curtain, 11, 1, 8);
  for (const S of [F, N]) { S.box(-0.4, S.L + 0.4, beam + 0.1, deck, -3.3, -0.9, grey); S.level(-0.4, S.L, -3.3, 1, f + 0.02, 1, '#b3aea3'); }
  // the entrance: a tall brick frame through both floors, and a porch in front with the name in gold
  for (const a of [b0, b1]) pier(F, a, 1.5, slab, -1.6, 0.3); F.box(b0, b1, slab - 1.1, slab, -1.6, 0.3, red, LAYER.brick, 1, true); F.box(b0, b1, beam, deck, -3.2, -0.2, red, LAYER.brick, 1, true); F.pane(b0, b1, f, beam, -3.1, LAYER.curtain, 9, 1, 12);
  const pw = (b1 - b0 - 3) / 5; for (let i = 0; i <= 5; i++) pier(F, b0 + 1.5 + i * pw, 0.85, beam, 1.5, 2.5); F.box(b0 + 1, b1 - 1, beam, deck, 0, 2.55, red, LAYER.brick, 1, true, grey); F.box(b0 + 1, b1 - 1, deck, deck + 0.12, 2.35, 2.6, grey, LAYER.plain, 1, true); for (const y of [0.45, 0.9]) F.box(b0 + 1.1, b1 - 1.1, deck + y, deck + y + 0.05, 2.4, 2.45, '#e2e3df'); for (let a = b0 + 1.1; a < b1 - 1; a += 1.2) F.box(a, a + 0.04, deck, deck + 0.95, 2.4, 2.45, '#e2e3df');
  sign(F, 'SLOVENSKO NARODNO GLEDALIŠČE', '#c9a04e', (b0 + b1) / 2, beam + 0.42, 11, 0.5, 2.6); F.box(14.6, 21, deck + 0.6, deck + 2.6, -0.6, -0.5, '#dfe2ea');
  // roof slab with a thin edge
  for (const S of [F, N]) { S.box(-0.8, S.L + 0.8, slab, slab + 0.35, -4.4, 0.7, pale, LAYER.plain, 1, true); S.box(-1.4, S.L + 1.2, slab + 0.35, low, -5, 1.4, pale, LAYER.plain, 1, true, flat); }
  const under: P2[] = [F.xz(0, -4.4), F.xz(E, -4.4), [100, -14], [121, -6], [149, 1.2], [150.6, -27.8], [146.6, -52.7], [130.3, -48.8], N.xz(0, -4.4)]; prism(b, under, f - 1, low, pale, LAYER.plain, 1, flat);
  const main: P2[] = [[107, -46.3], [103.7, -41.5], [102, -35], [101.2, -27], [100.2, -15], [106, -9], [121, -6], [149, 1.2], [150.6, -27.8], [146.6, -52.7], [130.3, -48.8], [126.5, -46.2]]; prism(b, main, low - 0.1, 62.1, pale, LAYER.plain, 1, flat);
  const hall: P2[] = [[112.6, -40.6], [110.2, -35.8], [109, -29.5], [109.5, -23.4], [114.2, -21.4], [118.6, -17.4], [125, -19.5], [127.6, -37.5]]; prism(b, hall, 62, 65.6, '#d2ccc0', LAYER.plain, 1, flat); sign(new Side(b, [102.05, -35.2], [101.15, -26.6], [125, -30]), 'SNG', '#6f6b64', 4.2, 60, 5.6, 1.75, 0.06);
  // stage tower: brick front bowed out under a crown of concrete, posts for aerials
  const T: P2[] = [[127.5, -37], [145.3, -32.6], [141, -16.4], [124.3, -20.3]], bow: P2[] = [[127.5, -37], [125.4, -33.4], [124, -28.9], [123.6, -24.4], [124.3, -20.3]], tower = bow.concat([[141, -16.4], [145.3, -32.6]]), big = shrink(tower, 1.02); prism(b, tower, 61, 73.2, red, LAYER.brick, 1, null); prism(b, big, 73.2, 76.4, '#d6d0c4', LAYER.plain, 1, flat, true);
  { const m = new Side(b, big[1], big[2], mid(T)); m.box(1, 3.9, 73.4, 76.2, 0, 0.12, '#1d232d'); sign(m, 'SNG', '#e8e8e4', 2.45, 74.3, 2.2, 1, 0.15); for (const [x, z, h] of [[127, -34, 3], [141, -31, 4.4], [139, -19, 2.4]]) tube(b, x, z, 76.3, 76.3 + h, 0.06, '#dfe1e1', 5); }
  // workshops at the back, by the street
  const W1: P2[] = [[127.5, -12.5], [139, -9.6], [136, 1.2], [125.3, -1.5]], W2: P2[] = [[139, -9.6], [151, -6.6], [148.9, 4.3], [136, 1.2]]; prism(b, W1, f - 1, 65.6, pale, LAYER.plain, 1, '#b7b3ac'); prism(b, W2, f - 1, 67, pale, LAYER.plain, 1, '#b7b3ac'); for (const [p, q, o] of [[W1[3], W1[2], W1], [W2[3], W2[2], W2]] as [P2, P2, P2[]][]) { const S = new Side(b, p, q, mid(o)); for (const y of [f + 1, f + 5, f + 9]) S.pane(1.2, S.L - 1.2, y, y + 1.8, 0.03, LAYER.curtain, 5, 1, y); S.box(0, S.L, f + 11.6, f + 11.9, 0, 0.2, red); } prism(b, [[151, -11.5], [154.5, -10.6], [152, 1.4], [148.9, 0.6]], f - 1, 53.2, pale, LAYER.plain, 1, flat);
  // round hall in sixteen bays
  const x = 106.7, z = -3.5, r = 13.8, n = 16, D = (R: number, y0: number, y1: number, col: string, l: number = LAYER.plain, t = 1) => prism(b, ring(x, z, R, 48), y0, y1, col, l, t, null), turn = (e: number, R: number, half: number) => { const c = Math.cos(e), k = Math.sin(e); return new Side(b, [x + c * R + k * half, z + k * R - c * half], [x + c * R - k * half, z + k * R + c * half], [x, z]); };
  D(r - 0.9, f - 1, f + 0.8, '#c5beb0'); D(r - 0.9, f + 0.8, beam, '#fff', LAYER.curtain, 2.7); D(r - 0.1, beam, deck, red, LAYER.brick); lid(b, ring(x, z, r - 0.1, 48), beam, -1, grey); D(r - 0.7, deck, f + 8.4, '#fff', LAYER.curtain, 2.7); lid(b, ring(x, z, r + 0.9, 48), f + 8.6, -1, grey); D(r + 0.9, f + 8.6, f + 9.2, pale); lid(b, ring(x, z, r + 0.9, 48), f + 9.2, 1, flat); D(r - 0.05, f + 8, f + 8.7, red, LAYER.brick);
  D(r - 0.15, f + 9.2, f + 12.8, '#d2ccbf'); D(r, f + 12.8, f + 13.5, red, LAYER.brick); D(r - 0.45, f + 13.5, f + 15, '#fff', LAYER.curtain, 1.4); lid(b, ring(x, z, r, 48), f + 13.5, 1, grey); lid(b, ring(x, z, r, 48), f + 15, -1, grey); D(r, f + 15, 66, red, LAYER.brick); D(r + 0.07, 65.9, 66.15, '#a9a59d'); lid(b, ring(x, z, r + 0.07, 48), 66.1, 1, flat);
  for (let i = 0; i < n; i++) { const e = ((i + 0.5) / n) * 6.2832; pier(turn(e, r, 1), 1, 1.15, f + 8.6, -0.9, 0.12); const q = turn(e, r, 1); q.box(0.65, 1.35, f + 9.2, f + 15, -0.5, 0.06, red, LAYER.brick); for (const s of [0.15, 1.35]) q.pane(s, s + 0.5, f + 10.2, f + 11.9, -0.02, LAYER.glass, 1, 1, i); }
  D(8.4, 66, 67.1, '#c9c5bc', LAYER.plain, 1); lid(b, ring(x, z, 8.4, 48), 67.1, 1, '#b5b2ac'); tube(b, x, z, 67.1, 67.5, 3.9, '#d9d6cf', 24);
  for (let i = 0; i < 12; i++) { const e = (i / 12) * 6.2832, k = ((i + 1) / 12) * 6.2832, A = [x + Math.cos(e) * 3.7, 67.5, z + Math.sin(e) * 3.7], B = [x + Math.cos(k) * 3.7, 67.5, z + Math.sin(k) * 3.7], C = [x, 72, z], q = (e + k) / 2; b.tri(A, B, C, [Math.cos(q) * 0.74, 0.67, Math.sin(q) * 0.74], [[i, 0], [i + 1, 0], [i + 0.5, 1]], LAYER.glass, '#fff'); bar(b, A, C, 0.05, '#e4e6e6', 4); }
  // brick funnel that carries the corner by the street, and the garden wall after it
  for (let i = 0; i < 9; i++) tube(b, 96.3, 8.2, f + (i ? 3.2 + i * 0.6 : -1), f + 3.8 + i * 0.6, 0.85 + i * 0.24, i % 2 ? '#b06448' : '#bd6e50', 16); { const S = new Side(b, [99.5, 12.2], [118, 15.8], [108, 0]); S.box(0, S.L, f - 1, f + 2.5, -0.35, 0, red, LAYER.brick, 1, true, grey); S.box(-0.03, S.L + 0.03, f - 1, f + 0.8, -0.38, 0.03, '#cfcabd', LAYER.plain, 1, true); }
  // stone steps along the whole front, from the library to the round hall, with steel rails
  for (let k = 0; k < 5; k++) F.box(-32, E + 3 - k * 0.3, f - 1.7, f + 0.02 - k * 0.13, 1, 1.62 + k * 0.62, '#aeaba4'); F.level(-32, 0, -4, 1, f + 0.015, 1, '#b8b4aa');
  for (const a of [-20, -6, 3, 9.6, 26, 34]) { bar(b, F.p(a, f + 0.95, 1), F.p(a, f + 0.45, 4.1), 0.03, '#c4c8c9', 5); for (const [d, y] of [[1, 0.95], [4.1, 0.45]]) bar(b, F.p(a, f - 0.6, d), F.p(a, f + y, d), 0.03, '#c4c8c9', 5); }
}

/** Covered walk between library and theatre. */
function walkway(b: Builder, g: number) { const S = new Side(b, [111.5, -86.5], [103.3, -56.6], [125, -70]); S.box(-0.5, S.L + 0.5, g + 4.1, g + 4.75, -4.4, 0.5, '#d8d4ca', LAYER.plain, 1, true); for (let a = 0.6; a < S.L; a += 4.6) for (const d of [-0.4, -3.6]) S.box(a - 0.22, a + 0.22, g - 0.5, g + 4.1, d - 0.22, d + 0.22, '#d8d4ca', LAYER.plain, 1, true); }

// ---------- library ----------
function library(b: Builder, g: number, sign: Sign) {
  const O: P2[] = [[116.1, -104.7], [111.5, -87.8], [191.4, -65.7], [188.9, -77.7], [182.6, -96.7], [173, -114.4], [162, -127.8], [125.2, -102.1]], c: P2 = [150, -92], white = '#f3f2ee', roof = 60.7, hi = 65.2;
  const S = new Side(b, O[1], O[2], c), W = new Side(b, O[0], O[1], c), dark = '#4a4f52';
  lid(b, O, roof, 1, '#5d5f61');
  // long white wall: slots below, a framed cut with glass deep inside above
  S.band(0, 34, g - 0.6, g + 4, S.bays(4, 34, 7, 1.5), g + 1.1, g + 2.6, { wall: white, frame: dark, bars: 0, sill: false, depth: 0.4 });
  S.band(0, 34, g + 4, g + 8, S.bays(2, 34, 8, 1.5, (i) => i === 3 || i === 5), g + 5.2, g + 6.7, { wall: white, frame: dark, bars: 0, sill: false, depth: 0.4 }); S.band(0, 34, g + 8, g + 12, S.bays(2, 34, 8, 2.4, (i) => i === 1 || i === 6), g + 9.2, g + 10.7, { wall: white, frame: dark, bars: 1, sill: false, depth: 0.4 }); S.band(0, 34, g + 12, hi, S.bays(2, 34, 6, 2.6, (i) => i === 4), g + 13.6, g + 15.1, { wall: white, frame: dark, bars: 1, sill: false, depth: 0.4 });
  S.band(34, S.L, g - 0.6, g + 4.4, S.bays(36, 80, 9, 3.6), g + 1.5, g + 2.15, { wall: white, frame: dark, bars: 1, sill: false, depth: 0.5 });
  const y0 = g + 7.3, y1 = roof - 0.35, a0 = 37, a1 = S.L - 3.4; S.face(34, S.L, g + 4.4, y0, 0, white); S.face(34, a0, y0, roof + 0.9, 0, white); S.face(a1, S.L, y0, roof + 0.9, 0, white); S.face(a0, a1, y1, roof + 0.9, 0, white);
  S.level(a0, a1, -2.6, 0, y0, 1, '#dcdad4'); S.level(a0, a1, -2.6, 0, y1, -1, '#e4e2dc'); S.cheek(a0, y0, y1, -2.6, 0, 1, white); S.cheek(a1, y0, y1, -2.6, 0, -1, white); S.pane(a0, a1, y0, y1, -2.6, LAYER.curtain, 15, 1, 4); for (let a = a0 + 5; a < a1; a += 5.2) S.box(a - 0.1, a + 0.1, y0, y1, -0.3, 0, white, LAYER.plain, 1, true);
  S.face(34, S.L, roof, roof + 0.9, -0.35, white, LAYER.plain, 1, -1); S.level(34, S.L, -0.35, 0, roof + 0.9, 1, white);
  // entrance block with a deep porch
  const back = new Side(b, [115.7, -103.1], [147.4, -94.3], c), en = new Side(b, [147.4, -94.3], [143.2, -79], [130, -90]); back.face(0, back.L, roof - 1, hi, 0, white); en.face(0, en.L, roof, hi, 0, white); en.pane(3, 13, roof + 1.2, hi - 1.2, 0.03, LAYER.curtain, 4, 1, 9); lid(b, [O[0], O[1], S.xz(32), [147.4, -94.3], [115.7, -103.1]], hi, 1, '#8c8d8e');
  const wl = W.L, q0 = 3.2, q1 = 13.4, py = g + 7.6; W.face(0, q0, g - 0.6, py, 0, white); W.face(q1, wl, g - 0.6, py, 0, white); W.level(q0, q1, -5, 0, py, -1, '#dcdad4'); W.cheek(q0, g - 0.6, py, -5, 0, 1, white); W.cheek(q1, g - 0.6, py, -5, 0, -1, white); W.pane(q0, q1, g, py, -5, LAYER.curtain, 4, 2, 6); for (const a of [6.4, 10]) { const p = W.xz(a, -0.7); tube(b, p[0], p[1], g - 0.4, py, 0.28, '#e8e6e0', 14); }
  W.band(0, wl, py, g + 12.2, W.bays(0, wl, 4, 1.9), g + 9.2, g + 10.8, { wall: white, frame: dark, bars: 1, sill: false, depth: 0.4 }); W.band(0, wl, g + 12.2, hi, W.bays(0.5, wl - 4, 3, 3.1), g + 13.4, g + 15.2, { wall: white, frame: dark, bars: 1, sill: false, depth: 0.4 });
  for (const s of [W, S]) { const l = s === W ? wl : 32; s.face(0, l, hi, hi + 0.5, 0, white); s.level(0, l, -0.4, 0, hi + 0.5, 1, white); }
  sign(W, 'Goriška knjižnica', '#4a4f52', wl / 2 + 1.5, py + 0.35, 7.6, 1.1, 0.04); sign(W, 'Franceta Bevka', '#4a4f52', wl / 2 + 1.5, py - 0.6, 5.4, 0.8, 0.04);
  // bent glass side with white fins under a wide roof edge
  for (let i = 2; i < O.length; i++) { const e = new Side(b, O[i], O[(i + 1) % O.length], c), k = Math.max(1, Math.round(e.L / 1.6)); e.pane(0, e.L, g - 0.5, roof - 0.4, 0, LAYER.curtain, k, 3, i * 7); for (let a = 0; a < e.L; a += 2.4) e.box(a - 0.06, a + 0.06, g - 0.5, roof - 0.4, 0, 0.45, white); e.box(-0.3, e.L + 0.3, roof - 0.4, roof + 0.5, -0.5, 1.1, white, LAYER.plain, 1, true); for (const f of [4, 8]) e.box(0, e.L, g + f, g + f + 0.35, -0.05, 0.14, '#d3d3cf'); }
}

// ---------- tower block and stone bank by the lawn ----------
/** The high-rise: shops under a thin canopy, a glazed storey, then thirteen floors of brick folded like a saw, a window in every fold. */
function skyscraper(b: Builder, g: number) {
  const Q: P2[] = [[-28.7, 3.5], [7.2, 11.8], [4.1, 25], [-31.8, 16.7]], S = sides(b, Q), c = mid(Q), y0 = 55.4, y1 = 92.9, n = 13, h = (y1 - y0) / n, brick = '#dcab8c', roof = '#8d8d8e';
  prism(b, shrink(Q, 0.975, c), g - 0.4, 51.9, '#fff', LAYER.vitrine, 3.6, null); prism(b, shrink(Q, 0.985, c), 52.75, y0, '#aab4ba', LAYER.curtain, 2.5, null); lid(b, shrink(Q, 1.03, c), y0, -1, '#a9785f'); lid(b, Q, y1, 1, roof);
  S.forEach((s, i) => { // canopy, a white board over the shop, slim steel posts, steps up from the street
    s.box(-1.35, s.L + 1.35, 52.3, 52.75, -0.5, 1.35, '#b9bab6', LAYER.plain, 1, true, '#8f9091'); s.box(-0.1, s.L + 0.1, 51.1, 52.3, -0.4, -0.18, i ? '#8f989c' : '#39424a'); for (let a = 0.5; a < s.L; a += 2.02) s.box(a - 0.06, a + 0.06, g - 0.4, 51.2, -0.5, -0.24, '#2c3337');
    for (let k = 0; k < 4; k++) if (i !== 2) s.box(-1.2 - k * 0.34, s.L + 1.2 + k * 0.34, g - 1.4, g + 0.42 - k * 0.14, -0.6, 1.3 + k * 0.34, '#a8a59e');
  });
  S[0].box(0.2, 11, 51, 52.2, -0.3, -0.1, '#e9ebec'); S[3].box(2.4, 13, 51, 52.2, -0.3, -0.1, '#e9ebec');
  for (const s of [S[0], S[2]]) { // folds: a window turned to one end of the street, brick turned to the other
    const k = 9, w = s.L / k, t = 1.45, d0 = 0.05, d1 = 0.7, flip = s === S[2], q = (e: number, y: number, d: number) => s.p(flip ? s.L - e : e, y, d), o = s.p(0, 0, 0), e = s.p(0, 0, 1), v = s.p(1, 0, 0), N = [e[0] - o[0], 0, e[2] - o[2]], U = [(v[0] - o[0]) * (flip ? -1 : 1), 0, (v[2] - o[2]) * (flip ? -1 : 1)], nor = (dx: number, dd: number) => { const l = Math.hypot(dx, dd); return [0, 1, 2].map((m) => (N[m] * dx - U[m] * dd) / l); };
    for (let j = 0; j < k; j++) { const a = j * w, m = a + t, z = a + w, nw = nor(t, d1 - d0), nb = nor(w - t, d0 - d1), at = (f: number) => d0 + (d1 - d0) * f;
      b.quad(q(m, y0, d1), q(z, y0, d0), q(z, y1 + 0.8, d0), q(m, y1 + 0.8, d1), nb, w - t, y1 - y0, LAYER.brick, brick); b.tri(q(a, y0, d0), q(m, y0, d1), q(z, y0, d0), [0, -1, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, '#a9785f'); b.tri(q(a, y1 + 0.8, d0), q(m, y1 + 0.8, d1), q(z, y1 + 0.8, d0), [0, 1, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, '#b9b5ad');
      const strip = (y: number, yy: number, f0: number, f1: number, col: string, layer: number = LAYER.plain, back = 0) => b.quad(q(a + t * f0, y, at(f0) - back), q(a + t * f1, y, at(f1) - back), q(a + t * f1, yy, at(f1) - back), q(a + t * f0, yy, at(f0) - back), nw, layer === LAYER.brick ? t * (f1 - f0) : 1, layer === LAYER.brick ? yy - y : 1, layer, col);
      for (let f = 0; f <= n; f++) { const y = y0 + f * h; strip(y - (f ? 0.42 : 0), f < n ? y + 0.06 : y1 + 0.8, 0, 1, brick, LAYER.brick); if (f === n) break; strip(y + 0.06, y + 0.98, 0.03, 0.97, '#e6e6e2'); strip(y + 0.98, y + h - 0.42, 0.03, 0.97, '#fff', LAYER.glass, 0.03); const r = rnd(j * 7 + f, flip ? 3 : 1); if (r < 0.62) strip(y + 0.98 + r * 0.9, y + h - 0.42, 0.1, 0.9, r < 0.2 ? '#2f5f94' : r < 0.45 ? '#c9ccc9' : '#7fa0a6'); for (const x of [0.03, 0.62, 0.9]) strip(y + 0.98, y + h - 0.42, x, x + 0.07, '#eceae4', LAYER.plain, -0.02); }
    }
  }
  for (const s of [S[1], S[3]]) { // ends: plain brick with pairs of narrow windows
    const x: number[] = [1.5, 2.75, s.L - 3.35, s.L - 2.1], w = 0.62; let a0 = 0; for (const a of x) { s.face(a0, a, y0, y1 + 0.8, 0, brick, LAYER.brick); a0 = a + w; s.cheek(a, y0, y1, -0.3, 0, 1, '#a9785f'); s.cheek(a + w, y0, y1, -0.3, 0, -1, '#a9785f'); s.face(a, a + w, y1, y1 + 0.8, 0, brick, LAYER.brick); for (let f = 0; f < n; f++) { const y = y0 + f * h; s.face(a, a + w, y, y + 0.35, 0, brick, LAYER.brick); s.box(a, a + w, y + 0.35, y + 1.1, -0.3, -0.12, '#e6e6e2'); s.pane(a, a + w, y + 1.1, y + h, -0.3, LAYER.glass, 1, 1, f * 3 + a); } } s.face(a0, s.L, y0, y1 + 0.8, 0, brick, LAYER.brick);
  }
  S.forEach((s) => { s.face(0, s.L, y1, y1 + 0.8, -0.25, '#b9b5ad', LAYER.plain, 1, -1); s.level(0, s.L, -0.25, 0.03, y1 + 0.8, 1, '#c5c1b8'); });
  const F = S[0]; F.box(4, 32.5, y1, 95.8, -8.6, -2, '#d9d5cc', LAYER.plain, 1, true, roof); for (const [a, l] of [[4.5, 6.8], [25.6, 7]]) F.box(a, a + l, 95.8, 98.9, -10, -4.8, '#d3cfc6', LAYER.plain, 1, true, roof); for (const a of [7, 29]) { const p = F.xz(a, -7); tube(b, p[0], p[1], 98.8, 104.5, 0.06, '#9aa1a4', 5); }
}
/** The bank: rough white stone for two floors, twelve stone piers with deep glass between them, plaster and small windows above, two wings round a court. */
function bank(b: Builder, g: number) {
  const N = new Side(b, [21.2, 17.2], [69.8, 28.6], [42, 35]), L = N.L, wall = '#c7c9c4', stone = '#cfcbc1', teal = '#3f6f6c', base = 57.6, top = 70.3, wing = 68.2, fh = 3.17, roof = '#b9babb';
  const rect = (a0: number, a1: number, d0: number, d1: number): P2[] => [N.xz(a0, d0), N.xz(a1, d0), N.xz(a1, d1), N.xz(a0, d1)];
  const rows = (s: Side, a0: number, a1: number, y: number, k: number, n: number) => { for (let f = 0; f < k; f++) s.band(a0, a1, y + f * fh, y + (f + 1) * fh, s.bays(a0, a1, n, 1.05), y + f * fh + 1, y + f * fh + 2.5, { wall, frame: '#6d7674', bars: 0, depth: 0.25, cross: [] }); };
  const foot = (s: Side, a0: number, a1: number, at: number[]) => { s.band(a0, a1, g - 1, base, at.map((a): P2 => [a, a + 1.05]), g + 0.9, base - 0.9, { wall: stone, layer: LAYER.ashlar, tile: 1.7, frame: teal, bars: 0, depth: 0.4, sill: false, cross: [0.25, 0.47, 0.53, 0.76] }); for (const a of at) s.box(a, a + 1.05, g + 4.4, g + 5.2, -0.3, -0.1, stone); s.box(a0, a1, base - 0.1, base + 0.35, 0, 0.2, '#a19c91'); };
  // street side
  const p0 = 12.4, p1 = 38.4, k = 10, w = (p1 - p0) / k; foot(N, 0, p0, [3.4, 5.5, 8.6]); foot(N, p1, L, [L - 8.4, L - 6.2]); rows(N, 0, p0, base, 4, 4); rows(N, p1, L, base, 4, 4); rows(N, p0, p1, base + 2 * fh, 2, 10); N.level(p0, p1, -1.7, 0, base + 2 * fh, -1, '#9da09b');
  for (let i = 0; i < k; i++) { const a = p0 + i * w; for (let y = g - 0.6, m = 0; y < base + 2 * fh - 0.5; y += 3.3, m++) { N.pane(a, a + w, y, Math.min(base + 2 * fh, y + 3.3), -1.7, LAYER.curtain, 1, 1, i * 3 + m); N.box(a, a + w, y - 0.15, y + 0.15, -1.7, -1.5, teal); } if (i % 3 === 1) { N.box(a + 1.6, a + w, g + 5.2, g + 5.4, -1.6, 0, '#c9cbc9'); for (const y of [0.4, 0.7, 1]) N.box(a + 1.6, a + w, g + 5.4 + y, g + 5.44 + y, -0.05, 0, '#c4c8c9'); } }
  for (let i = 0; i <= k; i++) { const a = p0 + i * w; N.box(a - 0.82, a + 0.82, g - 1, base + 0.6, -1.7, 0.42, stone, LAYER.ashlar, 1.7); N.box(a - 0.9, a + 0.9, base + 0.6, base + 0.95, -1.7, 0.52, '#d9d5cb'); N.box(a - 0.72, a + 0.72, base + 0.95, base + 2 * fh, -1.7, 0.25, wall); }
  // ends, wings and the back round the court
  const W = new Side(b, N.xz(0), N.xz(0, -25.7), [42, 35]), E = new Side(b, N.xz(L), N.xz(L, -25.7), [42, 35]), Y = new Side(b, N.xz(0, -17), N.xz(L, -17), N.xz(L / 2, -8)); for (const s of [W, E]) { foot(s, 0, s.L, [3, 5, 14, 19]); rows(s, 0, 17, base, 4, 5); rows(s, 17, s.L, base, 3, 3); s.face(17, s.L, base + 3 * fh, wing, 0, wall); } rows(Y, 12.5, 37.5, base, 4, 8);
  for (const [a0, a1] of [[0, 12.5], [37.5, L]]) { const q = new Side(b, N.xz(a0, -25.7), N.xz(a1, -25.7), N.xz((a0 + a1) / 2, -12)), x = a0 ? a0 : a1, i = new Side(b, N.xz(x, -17), N.xz(x, -25.7), N.xz((a0 + a1) / 2, -20)); foot(q, 0, q.L, [2, 5.5, 9.4]); rows(q, 0, q.L, base, 3, 4); q.face(0, q.L, base + 3 * fh, wing, 0, wall); rows(i, 0, i.L, base, 3, 3); i.face(0, i.L, base + 3 * fh, wing, 0, wall); lid(b, rect(a0, a1, -17, -25.7), wing, 1, roof); q.box(-0.1, q.L + 0.1, wing, wing + 0.45, -0.3, 0.1, wall, LAYER.plain, 1, true); }
  prism(b, rect(12.5, 37.5, -17, -24.8), g - 1, 58, wall, LAYER.plain, 1, '#6f7a55'); prism(b, rect(12.5, 37.5, -24.8, -28), g - 1, 53, stone, LAYER.ashlar, 1.7, '#8d8d8c');
  lid(b, rect(0, L, 0, -17), top, 1, roof); for (const s of [N, new Side(b, N.xz(0), N.xz(0, -17), [42, 35]), new Side(b, N.xz(L), N.xz(L, -17), [42, 35]), Y]) s.box(-0.15, s.L + 0.15, top, top + 0.5, -0.35, 0.15, wall, LAYER.plain, 1, true); for (const a of [8, 40.5]) N.box(a, a + 6, wing, 73.2, -20, -9.5, '#c9c9c4', LAYER.plain, 1, true, roof);
}

// ---------- Bevkov trg ----------
function square(b: Builder, w: World, sign: Sign, jets: number[][]) {
  const g = (x: number, z: number) => w.ground(x, z), white = '#eeece6', conc = '#c4beb2', brick = '#c98d72', dark = '#2e3436';
  const brickBay = (k: number, i: number, n: number) => (i % 2 ? k !== 1 : k % 7 === 5);
  /** Two-storey block of the square: glass ground floor set back under a deep canopy, upper floor, thick white roof edge. */
  const shops = (Q: P2[], y: number, top: number, o: { up: 'brick' | 'screen' | 'ribs' | 'glass' | 'none' | 'slab'; fascia: string; over?: number; bay?: number; tint?: string; thick?: number; gravel?: string; out?: number; edge?: string }) => {
    const deep = o.thick ?? 0.75, over = o.over ?? 2.2, gf = Math.min(4.1, top - y - 1), bay = o.bay ?? 4.2, out = o.out ?? 0; flatRoof(b, Q, top, out + 0.9, 0.5, o.edge ?? '#bdb6a8', o.gravel ?? '#8b8c8e'); const U = sides(b, out ? grow(Q, out) : Q);
    sides(b, Q).forEach((s, i) => {
      fronts.push({ a: Q[i], b: Q[(i + 1) % Q.length], inside: mid(Q), top: y + gf });
      const n = Math.max(1, Math.round(s.L / bay)), W = s.L / n; s.pane(0, s.L, y - 0.4, y + gf, 0, LAYER.vitrine, n, 1, i * 11 + Q[0][0]);
      for (let k = 0; k <= n; k++) { const a = Math.min(s.L - 0.12, Math.max(0.12, k * W)); s.box(a - 0.09, a + 0.09, y - 0.4, y + gf, 0, 0.12, dark); if (over > 1.5) s.box(a - 0.2, a + 0.2, y - 0.5, y + gf, over - 0.65, over - 0.25, conc, LAYER.plain, 1, true); }
      s.box(0, s.L, y + gf - 0.55, y + gf - 0.45, 0, 0.13, dark); s.box(-over, s.L + over, y + gf, y + gf + deep, -0.1, over, o.fascia, LAYER.plain, 1, true);
      const u = y + gf + deep; if (o.up === 'none' || top - u < 1) { s.box(-0.2, s.L + 0.2, u, top - 0.4, -0.4, 0.2, white, LAYER.plain, 1, true); return; } if (out) s = U[i];
      if (o.up === 'brick') { // brick piers, concrete beams, blinds behind long windows
        const lo = u + 1.0, hi = top - 0.9; s.band(0, s.L, u, top, s.bays(0, s.L, n, W - 0.9), lo, hi, { wall: brick, layer: LAYER.brick, frame: '#5a6063', bars: 2, depth: 0.5, sill: false }); for (let k = 0; k <= n; k++) { const a = Math.min(s.L - 0.2, Math.max(0.2, k * W)); s.box(a - 0.2, a + 0.2, u, top + 0.5, 0, 0.55, conc); } s.box(0, s.L, lo - 0.3, lo, 0, 0.3, conc);
      } else if (o.up === 'slab') { // concrete posts and beams, long windows with grey louvres, a brick panel at the ends
        const lo = u + 0.95, hi = top - 0.75; s.band(0, s.L, u, top, s.bays(0, s.L, n, W - 0.5, (k) => brickBay(k, i, n)), lo, hi, { wall: '#b3ab9b', frame: '#4c5356', bars: 3, depth: 0.4, sill: false }); for (let k = 0; k <= n; k++) { const a = Math.min(s.L - 0.17, Math.max(0.17, k * W)); s.box(a - 0.17, a + 0.17, u, top - 0.5, 0, 0.42, '#c2baa9'); if (k < n && brickBay(k, i, n)) s.box(k * W + 0.25, (k + 1) * W - 0.25, u + 0.12, top - 0.62, 0, 0.12, '#a86a48', LAYER.brick); } s.box(0, s.L, lo - 0.28, lo, 0, 0.36, '#9f9786');
        for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) if (!brickBay(k, i, n) && rnd(k * 3 + j, i) < 0.62) { const w = (W - 0.6) / 2, a = k * W + 0.3 + j * w, e = lo + (hi - lo) * rnd(k, j + i) * 0.45; for (let h = hi; h > e; h -= 0.34) s.box(a + 0.03, a + w - 0.03, h - 0.3, h, -0.2, -0.08, '#c3c7c5'); }
      } else if (o.up === 'glass') { s.pane(0, s.L, u, top - 0.4, 0, LAYER.curtain, n * 2, 1, i * 3); }
      else { s.face(0, s.L, u, top, 0.15, o.up === 'screen' && i % 2 ? white : o.tint ?? white, o.up === 'screen' ? (i % 2 ? LAYER.plain : LAYER.screen) : LAYER.ribs, o.up === 'screen' ? 2.4 : 1.6); }
    });
  };
  const E: P2[] = [[-89.4, -126], [-117.1, -18.9], [-102, -15.1], [-74.4, -122.1]]; shops(E, 45.9, 54.8, { up: 'slab', fascia: '#aaa294', over: 1.5, bay: 4.4, thick: 0.5, out: 0.7, gravel: '#969696' }); units(b, 54.8, [[-92, -79, 0.5, 0.5, 1, '#6d6e70'], [-83.5, -107, 0.4, 0.4, 0.9], [-95.5, -70, 0.4, 0.4, 0.8, '#6d6e70'], [-100, -43.5, 0.5, 0.5, 0.9, '#c9c5bb'], [-93, -60, 0.35, 0.35, 0.6], [-88, -96, 0.35, 0.35, 0.6, '#6d6e70'], [-103, -30, 0.4, 0.4, 0.7]]);
  { // its end by the square: a deep canopy on two rows of square concrete posts
    const s = new Side(b, E[3], E[0], [-95, -70]); s.box(-1.2, s.L + 1.2, 50.05, 50.45, 0, 5.2, '#aaa294', LAYER.plain, 1, true); for (let a = 1; a < s.L; a += 3.35) s.box(a - 0.14, a + 0.14, 49.75, 50.05, 0.2, 5, '#958d7e', LAYER.plain, 1, true); for (const a of [0.6, 5, 9.5, s.L - 0.6]) for (const d of [2.2, 4.7]) { const q = s.xz(a, d), y = g(q[0], q[1]); s.box(a - 0.2, a + 0.2, y - 0.3, 50.05, d - 0.2, d + 0.2, '#b5ad9e', LAYER.plain, 1, true); } }
  // Manufaktura: white slabs over a dark glass floor, cream fins on splayed white posts by the square, a red lattice along the street
  { const M: P2[] = [[-81.3, -154.4], [-86.3, -133.3], [-74.4, -130.5], [-73.2, -135.6], [-52.3, -130.7], [-49.9, -140.7], [-59.6, -142.9], [-57.2, -154.4], [-71.6, -157.8], [-73.1, -152.4]], y = 45.9, u = 50.5, top = 55.4, slab = '#e9e7e1', black = '#30353a'; flatRoof(b, M, top, 0.12, 0.4, '#dedcd6', '#6a6c70'); units(b, top, [[-76, -152.2, 4.6, 1.5, 2.2, '#9b9c9c'], [-69, -154, 2, 2.4, 2.4, '#8a8b8d'], [-77, -146, 0.8, 0.8, 0.5, '#d8d9da'], [-66, -143.5, 0.8, 0.8, 0.5, '#d8d9da'], [-62, -139.3, 1, 1.5, 1.6, '#c9caca'], [-80, -139, 0.8, 0.8, 0.5, '#d8d9da']]); lid(b, M, u, -1, '#d6d2c9');
    M.forEach((p, i) => {
      const q = M[(i + 1) % M.length], s = new Side(b, p, q, i === 2 ? [-80, -133] : i === 6 ? [-65, -148] : mid(M)), L = s.L, deep = i === 1 ? -3 : -0.15; if (i > 5) { s.face(0, L, y - 0.5, top, 0, '#d8d4ca'); return; }
      if (i !== 1) fronts.push({ a: p, b: q, inside: mid(M), top: 49.4 }); const n = Math.max(1, Math.round(L / 2.6)); s.pane(0, L, y - 0.4, u, deep, LAYER.vitrine, n, 1, i * 11); for (let k = 0; k <= n; k++) { const a = Math.min(L - 0.05, Math.max(0.05, (k * L) / n)); s.box(a - 0.05, a + 0.05, y - 0.4, u, deep, deep + 0.12, black); } s.box(0, L, y - 0.4, y + 0.35, deep, deep + 0.16, '#cfcabf');
      s.box(i === 4 ? -1.8 : 0, L + (i === 3 ? 1.8 : 0), 49.45, 49.75, deep, i > 2 ? 1.9 : 0.35, '#3c4248', LAYER.plain, 1, true); s.box(0, L, u - 0.1, u + 0.05, deep, 0.1, '#d6d2c9');
      if (i === 1) { // fins over the posts
        s.face(0, L, u, top, -0.1, '#a79e8b'); for (let a = 0.1; a < L; a += 0.62) s.box(a, a + 0.26, u, top, -0.1, 0.12, '#ded7c6'); for (const a of [0.9, 4.4, 7.9, 11.3]) { const w0 = 0.34, w1 = 0.75, lo = y - 0.3; for (const d of [-0.75, 0.05]) s.b.quad(s.p(a - w0, lo, d), s.p(a + w0, lo, d), s.p(a + w1, u, d), s.p(a - w1, u, d), [s.p(0, 0, d > 0 ? 1 : -1)[0] - s.A[0], 0, s.p(0, 0, d > 0 ? 1 : -1)[2] - s.A[1]], 1, 1, LAYER.plain, slab); for (const e of [-1, 1]) s.b.quad(s.p(a + e * w0, lo, -0.75), s.p(a + e * w0, lo, 0.05), s.p(a + e * w1, u, 0.05), s.p(a + e * w1, u, -0.75), [(s.p(1, 0, 0)[0] - s.A[0]) * e, -0.1, (s.p(1, 0, 0)[2] - s.A[1]) * e], 1, 1, LAYER.plain, slab); }
      } else if (i === 3) { s.box(0, L, u, 51.3, 0, 0.12, slab); s.box(0, L, 54.75, top, 0, 0.12, slab); s.box(0, 0.5, 51.3, 54.75, 0, 0.12, slab); s.box(L - 1.3, L, 51.3, 54.75, 0, 0.12, slab); s.face(0.5, L - 1.3, 51.3, 54.75, 0.02, '#c5475a', LAYER.screen, 2); }
      else for (let a = 0; a < L; a += 1.2) s.box(a + 0.01, Math.min(L, a + 1.2) - 0.01, u, top, 0, 0.1, slab);
      if (i === 4) sign(s, 'MANUFAKTURA', '#2c3033', L / 2, 52.4, 6.6, 0.8, 0.13); if (i === 0) sign(s, 'MANUFAKTURA', '#2c3033', 16, 53.4, 5, 0.6, 0.13);
    }); }
  // Pami and the bank branch beside it: two dark glass storeys in a concrete frame, under a wide thin roof
  { const P: P2[] = [[-79.7, -184.5], [-86.7, -155.7], [-73.1, -152.4], [-66.1, -181.3]]; flatRoof(b, P, 55.1, 0.25, 0.5, '#d8d2c5', '#a9a6a1'); sides(b, P).forEach((s, i) => {
    if (i === 0) { fronts.push({ a: P[0], b: P[1], inside: mid(P), top: 50.3 }); const n = 6, W = s.L / n; s.pane(0, s.L, 46, 50.3, 0, LAYER.vitrine, n, 1, 5); s.pane(0, s.L, 50.9, 54.6, 0, LAYER.curtain, n * 2, 1, 8); s.box(0, s.L, 50.3, 50.9, 0, 0.14, '#27483f'); for (let k = 0; k <= n; k++) { const a = Math.min(s.L - 0.25, Math.max(0.25, k * W)); s.box(a - 0.25, a + 0.25, 45.8, 54.6, 0, 0.6, '#cfc8ba'); if (k < n) for (const e of [1 / 3, 2 / 3]) s.box(k * W + W * e - 0.04, k * W + W * e + 0.04, 46, 54.6, 0, 0.1, dark); } s.box(-0.4, s.L + 1.6, 54.6, 55.05, 0, 3.4, '#d8d2c5', LAYER.plain, 1, true, '#a9a6a1'); s.box(0.6, 9, 50.25, 50.95, 0.6, 0.7, '#e9ebe8'); }
    else { s.face(0, s.L, 45.8, 54.6, 0, '#e7e3da', i === 1 ? LAYER.ribs : LAYER.plain, 1.2); if (i === 1) { s.pane(0.4, 4.4, 46.2, 49.4, 0.06, LAYER.vitrine, 1, 1, 3); s.box(0.3, 4.5, 49.4, 49.6, 0, 0.2, dark); } }
  }); sign(new Side(b, P[1], P[2], mid(P)), 'PAMI', '#2c3134', 2.6, 50.4, 3.6, 1.0, 0.1); sign(new Side(b, P[0], P[1], mid(P)), 'PRODAJA OBUTVE', '#ffffff', 22.2, 50.36, 4.1, 0.46, 0.2); sign(new Side(b, P[0], P[1], mid(P)), 'INTESA SANPAOLO BANK', '#1f7a4d', 4.8, 50.36, 7, 0.48, 0.72); }
  // NLB and Kulturni dom: pale frames filled with green-blue glass, beams running on over the roof
  const frame = (Q: P2[], y: number, top: number, floors: number, bay: number, open: number[]) => { lid(b, Q, top + 0.3, 1, top > 56 ? '#9b999b' : '#c6c6c4'); sides(b, Q).forEach((s, i) => { const n = Math.max(1, Math.round(s.L / bay)), W = s.L / n, H = (top - y) / floors; if (!open.includes(i)) { s.face(0, s.L, y - 0.8, top, 0, '#dcd7cd'); return; } for (let f = 0; f < floors; f++) s.pane(0, s.L, y + f * H - (f ? 0 : 0.6), y + (f + 1) * H, -0.25 * (f % 2), f ? LAYER.curtain : LAYER.vitrine, f ? n * 2 : n, 1, i * 7 + f); for (let k = 0; k <= n; k++) { const a = Math.min(s.L - 0.3, Math.max(0.3, k * W)); s.box(a - 0.3, a + 0.3, y - 0.8, top, -0.3, 0.55, '#dcd7cd'); s.box(a - 0.09, a + 0.09, y + 2.7, y + 2.9, 0.55, 0.8, '#efe9d8'); } for (let f = 1; f <= floors; f++) s.box(-0.1, s.L + 0.1, y + f * H - (f === floors ? 0.75 : 0.3), y + f * H + (f === floors ? 0.35 : 0.3), -0.3, 0.62, '#e4e0d7'); }); };
  { const N1: P2[] = [[-106.5, -180.1], [-86.9, -175.3], [-84.5, -184.9], [-104.1, -189.7]]; frame(N1, 46.9, 54.2, 2, 5, [0]); const s = new Side(b, N1[0], N1[1], mid(N1)); fronts.push({ a: N1[0], b: N1[1], inside: mid(N1), top: 50.4 }); sign(s, 'NLB', '#3b2a6b', 11, 53.55, 4, 0.95, 0.66); for (let a = 0.4; a < s.L; a += 4.9) s.box(a - 0.14, a + 0.14, 55.2, 55.7, -9, 0.6, '#d5d0c6', LAYER.plain, 1, true); s.box(0, s.L, 55.2, 55.7, 0.3, 0.62, '#d5d0c6', LAYER.plain, 1, true); for (const a of [0.4, 10.2, 19.6]) s.box(a - 0.14, a + 0.14, 54.2, 55.2, 0.2, 0.5, '#d5d0c6', LAYER.plain, 1, true); }
  { const K1: P2[] = [[-146.5, -180], [-119.5, -173.4], [-114.7, -192.8], [-141.8, -199.4]], K2: P2[] = [[-120.5, -169.2], [-109.8, -166.6], [-105, -186.1], [-115.7, -188.7]]; frame(K1, 46.2, 55.8, 3, 5.2, [0, 3]); frame(K2, 46.8, 56.4, 3, 4.9, [0, 1]); for (const [p, q, Q] of [[K2[0], K2[1], K2], [K2[1], K2[2], K2]] as [P2, P2, P2[]][]) { const s = new Side(b, p, q, mid(Q)); s.box(-0.8, s.L + 0.8, 56.2, 56.8, -0.8, 1.1, '#cfcabf', LAYER.plain, 1, true); } const s = new Side(b, K2[1], K2[2], mid(K2)); sign(s, 'KULTURNI DOM', '#c79a3e', 9.8, 49.95, 7.2, 0.72, 0.66); for (const a of [6.2, 13.4]) { s.box(a - 1, a + 1, 47.4, 49.6, 0.05, 0.1, '#eef0ee'); s.box(a - 0.85, a + 0.85, 48.9, 49.4, 0.1, 0.11, a < 8 ? '#7dbfae' : '#a78bc0'); } }
  // the long brick hall: a brick floor pushed out over the street on concrete brackets, timber underneath, pairs of fins round slits of glass
  { const H: P2[] = [[-165.1, -177.6], [-114.5, -164.8], [-119.1, -146.6], [-169.7, -159.4]], U: P2[] = [H[0], H[1], [-119.74, -144.08], [-170.34, -156.88]], fin = '#c4beb2'; flatRoof(b, U, 55.1, 0.35, 0.7, '#c0baae', '#8c8d90'); units(b, 55.1, [[-145.5, -163, 3.2, 4, 2.4, '#9b9d9f'], [-143, -158, 1.2, 1, 1.4, '#77797c'], [-163, -170, 0.5, 0.5, 0.7], [-157, -168, 0.4, 0.4, 0.6], [-160, -161, 0.4, 0.4, 0.6, '#6f7174'], [-152, -154.5, 0.5, 0.5, 0.7], [-137, -170, 0.5, 0.5, 0.8, '#6f7174'], [-131, -165, 0.4, 0.4, 0.6], [-126, -158, 0.5, 0.5, 0.8], [-133, -152, 0.4, 0.4, 0.6, '#6f7174'], [-122, -151, 0.4, 0.4, 0.6]]);
    sides(b, H).forEach((s, i) => { fronts.push({ a: H[i], b: H[(i + 1) % 4], inside: mid(H), top: 49.3 }); const n = Math.max(2, Math.round(s.L / 4.7)), W = s.L / n; s.pane(0, s.L, 45.2, 49.3, 0, LAYER.vitrine, n, 1, i * 13 + 3); for (let k = 0; k <= n; k++) { const a = Math.min(s.L - 0.22, Math.max(0.22, k * W)); s.box(a - 0.22, a + 0.22, 45, 49.3, 0, 0.3, conc); }
      const t = new Side(b, U[i], U[(i + 1) % 4], mid(H)), out = i === 2 ? 2.6 : 0; s.box(0, s.L, 49.3, 49.75, 0, 0.35, '#3a3b3c'); t.face(0, t.L, 50.6, 54.4, 0, '#96705c', LAYER.brick, 1); t.box(-0.1, t.L + 0.1, 50.35, 50.62, -0.2, 0.12, fin); if (!out) s.face(0, s.L, 49.75, 50.6, 0, '#8a4a34');
      else { const c = s.p(0, 0, 0), q = s.p(0, 0, 1); b.quad(s.p(0, 49.75, 0.02), s.p(s.L, 49.75, 0.02), s.p(s.L, 50.4, out), s.p(0, 50.4, out), [(q[0] - c[0]) * 0.25, -0.97, (q[2] - c[2]) * 0.25], 1, 1, LAYER.plain, '#8a4a34'); for (let k = 0; k <= n; k++) { const a = Math.min(s.L - 0.2, Math.max(0.2, k * W)); s.box(a - 0.2, a + 0.2, 49.95, 50.4, 0, out + 0.75, fin, LAYER.plain, 1, true); } }
      const m = Math.max(1, Math.round(t.L / 9.4)); for (let k = 0; k <= m; k++) { const a = Math.min(t.L - 1, Math.max(1, (k * t.L) / m)); t.pane(a - 0.28, a + 0.28, 50.6, 54.2, 0.05, LAYER.glass, 1, 2, a); for (const e of [-0.5, 0.5]) t.box(a + e - 0.13, a + e + 0.13, 50.35, 54.5, 0, 0.7, fin); } });
    const s = new Side(b, H[1], H[2], mid(H)); s.box(0.4, s.L - 0.4, 49.15, 49.42, 0.2, 4.6, '#e9e8e3', LAYER.plain, 1, true); for (let a = 0.8; a < s.L; a += 4.3) { s.box(a - 0.07, a + 0.07, 45.5, 49.2, 4.2, 4.34, '#24282a', LAYER.plain, 1, true); bar(b, s.p(a, 50.9, 0.3), s.p(a, 49.4, 4.3), 0.035, '#24282a', 6); } for (const [a, c] of [[3.4, '#1d3f8c'], [6.6, '#c22f2b'], [9.8, '#f1efe8'], [13, '#1f6f8f']] as [number, string][]) s.box(a - 1.5, a + 1.5, 48.5, 49, 0.1, 0.2, c); for (let i = 0; i < 6; i++) { const q = s.p(1.8 + i * 3, 0, 1.6 + (i % 2) * 1.5), y = g(q[0], q[2]); tube(b, q[0], q[2], y, y + 0.72, 0.04, dark, 5); tube(b, q[0], q[2], y + 0.72, y + 0.76, 0.42, '#b98a57', 10); for (const e of [-1, 1]) { const c = s.p(1.8 + i * 3 + e * 0.75, 0, 1.6 + (i % 2) * 1.5); b.box(c[0], y + 0.44, c[2], 0.2, y + 0.48, 0.2, s.turn, '#a8743f'); const r = s.p(1.8 + i * 3 + e * 0.95, 0, 1.6 + (i % 2) * 1.5); b.box(r[0], y + 0.48, r[2], 0.02, y + 0.92, 0.2, s.turn, '#a8743f'); for (const k of [-0.17, 0.17]) b.box(c[0] + k, y, c[2] + k, 0.015, y + 0.44, 0.015, 0, dark); } } }
  const FAB: P2[] = [[-146.8, -123.3], [-152.2, -103], [-113.2, -92.6], [-107.8, -112.9]], T1: P2[] = [[-134.9, -93.3], [-110.3, -87.1], [-119.8, -49.9], [-144.3, -56.1]], T2: P2[] = [[-143.1, -53], [-125.8, -48.3], [-134.9, -14.4], [-152.2, -19]];
  shops(FAB, 45.4, 51.9, { up: 'none', fascia: '#a9a8a4', over: 1.2, gravel: '#c4c5c6', edge: '#b9b8b4' }); shops([[-154.1, -125.2], [-151.1, -136.5], [-137.3, -132.9], [-140.3, -121.6]], 45.3, 50.1, { up: 'none', fascia: '#b9b6ae', over: 1, gravel: '#77787b' }); units(b, 51.9, [[-122, -98.5, 0.6, 0.6, 1.6, '#8d8f90'], [-120, -96.5, 1.6, 0.7, 0.9], [-133, -108, 0.5, 0.5, 0.5], [-143, -106, 0.5, 0.5, 0.5]]);
  shops(T1, 46.1, 56.1, { up: 'ribs', fascia: '#d9d5cc', over: 2.6, tint: '#d3dade', gravel: '#6e6f73', edge: '#b9b8b4' }); units(b, 56.1, [[-137.2, -77, 1.7, 4, 1.7, '#8f9092'], [-124.6, -79.5, 0.7, 0.7, 0.4, '#e4e4e2'], [-128, -64.5, 0.7, 0.7, 0.4, '#e4e4e2'], [-131, -54.5, 9, 0.5, 0.9, '#a3a4a5']]);
  shops(T2, 46.2, 55.6, { up: 'ribs', fascia: '#e2ddd8', over: 1.8, tint: '#e6e0db', gravel: '#747579', edge: '#c9c5bd' }); units(b, 55.6, [[-135.5, -39.5, 0.6, 0.6, 0.4, '#d9dad9'], [-129.5, -36, 0.6, 0.6, 0.4, '#d9dad9'], [-136, -33, 0.6, 0.6, 0.4, '#d9dad9'], [-141, -22.8, 0.6, 0.6, 0.4, '#d9dad9'], [-137.8, -22.2, 0.5, 0.5, 0.4, '#8c8d8f'], [-130.5, -46.5, 1, 1.4, 0.7, '#5e6063']]);
  const F = new Side(b, E[0], E[1], [-95, -70]), N = new Side(b, [-113.2, -92.6], [-107.8, -112.9], [-130, -108]), D = new Side(b, [-107.8, -112.9], [-146.8, -123.3], [-130, -108]), X = new Side(b, [-125.8, -48.3], [-134.9, -14.4], [-140, -34]);
  for (const [s, t, c, a, y, W, H, d] of [[F, 'Mladinska knjiga', '#fff', 20, 49.66, 7, 0.6, 1.62], [F, 'Addiko Bank', '#fff', 92, 49.66, 6, 0.6, 1.62], [F, 'NOMAGO', '#fff', 102, 49.66, 4.4, 0.6, 1.62], [F, 'T2', '#fff', 4.2, 49.72, 1.3, 0.62, 1.64], [N, 'FABRIKA', '#efece4', 16.5, 50.75, 4, 0.7, 1.47], [D, 'FABRIKA', '#efece4', 3.7, 50.75, 4, 0.7, 1.47], [D, 'CENTER', '#f4efe6', 3.7, 51.95, 3.2, 0.62, 1.47], [D, 'dm', '#2a3f86', 17.5, 50.75, 1.9, 0.95, 4.86], [X, 'COCKTAIL BAR', '#5b4a4d', 13, 50.35, 7, 0.62, 2.22], [X, 'CENTER REVITALIZACIJE', '#7b6a6c', 26, 50.35, 9, 0.55, 2.22]] as [Side, string, string, number, number, number, number, number][]) sign(s, t, c, a, y, W, H, d);
  for (const [a, w, c, y0, y1] of [[20, 9, '#1f63ad', 49.6, 50.35], [92, 7.6, '#d2203c', 49.6, 50.35], [102, 5.6, '#1d2b57', 49.6, 50.35], [47, 7, '#7a4a2a', 49.6, 50.3], [66, 6, '#2f6b4a', 49.6, 50.3]] as [number, number, string, number, number][]) F.box(a - w / 2, a + w / 2, y0, y1, 1.42, 1.6, c, LAYER.plain, 1, true); { const q = F.p(4.2, 0, 1.58); bar(b, [q[0], 50.03, q[2]], F.p(4.2, 50.03, 1.62) as [number, number, number], 0.8, '#ef6a1f', 20); } // name boards on the canopy edge
  N.box(13.9, 19.1, 50.5, 51.8, 1.2, 1.45, '#23272a', LAYER.plain, 1, true); D.box(1, 6.4, 50.5, 51.8, 1.2, 1.45, '#23272a', LAYER.plain, 1, true); D.box(1, 6.4, 51.8, 52.75, 1.2, 1.45, '#c4694a', LAYER.plain, 1, true);
  { // broad white canopy over the way in, thinner towards its edge, with the drugstore's board
    const a0 = 8.5, a1 = 27, y0 = 49.7, y1 = 51.5, d = 4.4, c = '#dcdad3', o = D.p(0, 0, 0), q = D.p(0, 0, 1), N1 = [(q[0] - o[0]) * 0.35, 0.94, (q[2] - o[2]) * 0.35]; D.box(a0, a1, y0, y0 + 0.75, 0, d, c, LAYER.plain, 1, true); b.quad(D.p(a0, y0 + 0.75, d), D.p(a1, y0 + 0.75, d), D.p(a1 - 2, y1, 0.9), D.p(a0 + 2, y1, 0.9), N1, 1, 1, LAYER.plain, c); for (const [e, k, m] of [[a0, a0 + 2, -1], [a1, a1 - 2, 1]]) b.tri(D.p(e, y0 + 0.75, d), D.p(e, y0 + 0.75, 0.9), D.p(k, y1, 0.9), [(D.p(1, 0, 0)[0] - o[0]) * m, 0.6, (D.p(1, 0, 0)[2] - o[2]) * m], [[0, 0], [1, 0], [1, 1]], LAYER.plain, c); D.box(15.9, 19.1, 50.45, 51.95, 4.6, 4.8, '#f2f1ec', LAYER.plain, 1, true); for (const a of [a0 + 1, 14, 21, a1 - 1]) D.box(a - 0.2, a + 0.2, 45, y0, 3.2, 3.6, conc, LAYER.plain, 1, true); }
  { // Fabrika's glazed terrace: black steel, a cream folding roof, a wooden floor and tables
    const s = N, a0 = 1.5, a1 = 17.5, y = 46.55, d1 = 5.2; s.box(a0, a1, y - 0.5, y + 0.1, 2.6, d1, '#6d4b34', LAYER.plain, 1, true); for (let a = a0; a <= a1 + 0.01; a += 3.2) { s.box(a - 0.07, a + 0.07, y, y + 3, d1 - 0.14, d1, '#1f2324', LAYER.plain, 1, true); s.box(a - 0.05, a + 0.05, y + 2.96, y + 3.12, 2.4, d1, '#1f2324', LAYER.plain, 1, true); } s.box(a0, a1, y + 2.95, y + 3.15, d1 - 0.1, d1 + 0.02, '#1f2324', LAYER.plain, 1, true); s.box(a0, a1, y + 0.1, y + 0.75, d1 - 0.12, d1, '#2b2f30', LAYER.plain, 1, true); s.box(a0, a1, y + 3.12, y + 3.17, 2.4, d1 - 0.1, '#ece6d8', LAYER.plain, 1, true); for (let a = a0 + 0.8; a < a1; a += 0.8) s.box(a - 0.03, a + 0.03, y + 3.05, y + 3.12, 2.4, d1 - 0.1, '#d9d2c1', LAYER.plain, 1, true);
    for (let k = 0; k < 5; k++) { const q = s.p(a0 + 1.6 + k * 3.1, 0, 4), Y = y + 0.1; b.box(q[0], Y + 0.72, q[2], 0.55, Y + 0.77, 0.36, s.turn, '#b07a45'); b.box(q[0], Y, q[2], 0.05, Y + 0.72, 0.05, s.turn, dark); for (const e of [-1, 1]) { const c = s.p(a0 + 1.6 + k * 3.1 + e * 0.95, 0, 4); b.box(c[0], Y + 0.42, c[2], 0.2, Y + 0.46, 0.2, s.turn, k % 2 ? '#d19a35' : '#a7afb1'); const r = s.p(a0 + 1.6 + k * 3.1 + e * 1.14, 0, 4); b.box(r[0], Y + 0.46, r[2], 0.02, Y + 0.88, 0.2, s.turn, k % 2 ? '#d19a35' : '#a7afb1'); for (const j of [-0.16, 0.16]) b.box(c[0] + j, Y, c[2] + j, 0.013, Y + 0.42, 0.013, 0, dark); } }
  }
  { const r = [rinkAt(-RINK.l, -RINK.w), rinkAt(RINK.l, -RINK.w), rinkAt(RINK.l, RINK.w)], e = new Side(b, r[0], r[1], [RINK.x, RINK.z]), o = new Side(b, r[1], r[2], [RINK.x, RINK.z]); sign(e, 'DRSALIŠČE', '#fff', 4.45, RINK.y + 0.36, 2.3, 0.55, 0.09); sign(e, 'NOVA GORICA', '#fff', 17.15, RINK.y + 0.36, 2.3, 0.55, 0.09); sign(o, 'BEVKOV TRG', '#fff', 7.35, RINK.y + 0.36, 2.3, 0.55, 0.09); }
  // fountain: pale blocks with low jets between them
  for (const [x, z, a, l, h] of [[-109.6, -127, 1.7, 0.9, 0.5], [-104.4, -125.8, 1.5, 0.9, 0.5], [-108.9, -123, 1.3, 0.8, 0.42], [-103.8, -121.6, 1.6, 0.9, 0.5], [-107.7, -118.6, 1.7, 0.9, 0.5], [-102.9, -117.4, 1.3, 0.8, 0.42]]) { const y = g(x, z); b.box(x, y - 0.2, z, a, y + h, l, 0.253, '#d3cfc6'); }
  b.box(-106.3, g(-106.3, -122) - 0.3, -122, 5.2, g(-106.3, -122) + 0.035, 7, 0.253, '#5b6263'); for (let i = 0; i < 24; i++) { const c = (i % 4) - 1.5, o = Math.floor(i / 4) - 2.5, x = -106.3 + c * 2.35 * 0.968 - o * 2.2 * 0.25, z = -122 + c * 2.35 * 0.25 + o * 2.2 * 0.968; jets.push([x, g(x, z), z, 0.5 + rnd(i) * 0.5]); }
  // cafe parasols and tables, bench islands round trees, lamps, poster columns
  const cafe = (x: number, z: number, col: string) => { const y = g(x, z); tube(b, x, z, y, y + 2.6, 0.035, '#d9d9d6', 5); tube(b, x, z, y + 2.25, y + 2.85, 1.75, col, 8, 0.05); for (const [i, k] of [[-1, -1], [1, 1], [-1, 1]]) { const a = x + i * 0.95, c = z + k * 0.85; tube(b, a, c, y, y + 0.72, 0.04, dark, 5); tube(b, a, c, y + 0.72, y + 0.76, 0.38, '#b98a57', 10); for (const [p, q] of [[0.62, 0], [-0.62, 0]]) { b.box(a + p, y + 0.44, c + q, 0.2, y + 0.48, 0.2, 0, '#7d8a8e'); b.box(a + p * 1.3, y + 0.48, c + q, 0.02, y + 0.9, 0.2, 0, '#7d8a8e'); for (const e of [-0.17, 0.17]) b.box(a + p + e, y, c + e, 0.015, y + 0.44, 0.015, 0, dark); } } };
  for (let i = 0; i < 4; i++) { cafe(-101.5 + i * 0.95, -98 - i * 4.4, i % 2 ? '#c4513f' : '#efe9da'); if (i > 1) cafe(-93 + i * 1.1, -152 - i * 4.4, '#efe9da'); }
  const island = (x: number, z: number, t: number) => { const y = g(x, z); b.box(x, y, z, 2.6, y + 0.34, 1.05, t, '#33393b'); for (let i = -4; i <= 4; i++) b.box(x - Math.sin(t) * i * 0.24, y + 0.36, z + Math.cos(t) * i * 0.24, 2.7, y + 0.45, 0.095, t, i % 3 ? '#9a6a42' : '#8a5c38'); };
  for (const [x, z] of [[-96, -170], [-122, -40], [-118, -60], [-114, -76]]) island(x, z, 0.25);
  for (const [x, z] of [[-90, -147], [-88, -128.5], [-117, -138], [-107, -84], [-114, -56], [-121, -30], [-68, -126], [-52, -122]]) { const y = g(x, z); tube(b, x, z, y, y + 5.1, 0.055, '#8d9294', 8); tube(b, x, z, y + 5.1, y + 5.2, 0.12, '#8d9294', 14, 0.42); tube(b, x, z, y + 5.2, y + 5.26, 0.42, '#c9cccc', 14); } // slim posts under a flat disc
  for (const [x, z] of [[-99.5, -133.4], [-113.6, -141.5]]) { const y = g(x, z); tube(b, x, z, y, y + 10.4, 0.13, '#5f6568', 10, 0.1); for (let i = 0; i < 5; i++) b.box(x + (i % 2 ? 0.2 : -0.2), y + 8.3 + i * 0.42, z, 0.16, y + 8.55 + i * 0.42, 0.13, 0.5 + i, '#2b3032'); } // tall masts with spotlights
  for (const [x, z, c] of [[-91.5, -166, '#c8a24a']] as [number, number, string][]) { const y = g(x, z); tube(b, x, z, y, y + 2.7, 0.62, c, 16); tube(b, x, z, y + 2.7, y + 2.95, 0.74, dark, 16); }
}

// ---------- Eda ----------
function eda(b: Builder, w: World, sign: Sign) {
  const g = 45, pod: P2[] = [[-195.3, -45], [-215.7, 24], [-174, 8.5], [-171.5, -2], [-161.4, -12.2], [-155.9, -34.6], [-179.1, -40.2]], y1 = 55.1, white = '#f1f1ee', c = mid(pod);
  pod.forEach((q, i) => { if (i !== 3) fronts.push({ a: q, b: i === 4 ? EDA.lift[0] : pod[(i + 1) % pod.length], inside: [-185, -10], top: g + 4.2 }); const s = new Side(b, q, pod[(i + 1) % pod.length], [-185, -10]), n = Math.max(1, Math.round(s.L / 3)); s.pane(0, s.L, g - 0.5, y1 - 1.6, 0, LAYER.vitrine, n, 2, i * 9); for (let k = 0; k <= n; k++) s.box((k * s.L) / n - 0.05, (k * s.L) / n + 0.05, g - 0.5, y1 - 1.6, 0, 0.14, '#8a9294'); s.box(-0.3, s.L + 0.3, y1 - 1.6, y1 + 0.3, -0.5, 0.8, white, LAYER.plain, 1, true); s.box(0, s.L, g + 4.2, g + 4.7, -0.1, 0.3, white); });
  lid(b, pod, y1, 1, '#c9c7c1');
  // broad white stair up to the terrace
  const S = new Side(b, [-151.5, 0.1], [-215.7, 24], [-160, -20]), n = 30, run = 24 / n; for (let i = 0; i < n; i++) S.box(i * run, 24, g - 0.4 + ((i ? i : 0) * 10) / n, g + ((i + 1) * 10) / n, -11.5, -0.35, i % 10 === 9 ? '#d5d3cc' : '#e3e1da');
  for (const [d0, d1] of [[-0.35, 0], [-11.9, -11.5]]) for (const d of [d0, d1]) b.quad(S.p(-0.4, g - 0.5, d), S.p(24, g - 0.5, d), S.p(24, y1 + 1, d), S.p(-0.4, g + 1.1, d), [S.p(0, 0, 1)[0] - S.A[0], 0, S.p(0, 0, 1)[2] - S.A[1]].map((v) => v * (d === d1 && d0 > -1 ? 1 : d === d0 && d0 > -1 ? -1 : d === d1 ? 1 : -1)), 1, 1, LAYER.plain, white); for (const d of [-0.35, -11.9]) b.quad(S.p(-0.4, g + 1.1, d), S.p(24, y1 + 1, d), S.p(24, y1 + 1, d + 0.38), S.p(-0.4, g + 1.1, d + 0.38), [0, 1, 0], 1, 1, LAYER.plain, white);
  // printed-glass tower leaning in slightly, four floors of flats on top behind white slabs
  const T = EDA_T, tc = mid(T), fl = 11, h = 3.45, k = (y: number) => 1 - ((y - y1) / 53) * 0.13; prism(b, shrink(T, 0.93, tc), y1, y1 + 3.2, '#fff', LAYER.curtain, 3.2, null); let y = y1 + 3.2; lid(b, shrink(T, k(y), tc), y, -1, white);
  for (let f = 0; f < fl; f++, y += h) { const A = shrink(T, k(y), tc), B = shrink(T, k(y + h), tc); A.forEach((q, i) => { const j = (i + 1) % A.length, L = Math.hypot(A[j][0] - q[0], A[j][1] - q[1]), s = new Side(b, q, A[j], tc), N = [s.p(0, 0, 1)[0] - q[0], 0, s.p(0, 0, 1)[2] - q[1]], m = Math.max(1, Math.round(L / 3)), v = f * 3 + i * 17; b.tri([q[0], y, q[1]], [A[j][0], y, A[j][1]], [B[j][0], y + h, B[j][1]], N, [[v, f], [v + m, f], [v + m, f + 1]], LAYER.frit, '#fff'); b.tri([q[0], y, q[1]], [B[j][0], y + h, B[j][1]], [B[i][0], y + h, B[i][1]], N, [[v, f], [v + m, f + 1], [v, f + 1]], LAYER.frit, '#fff'); }); }
  for (let f = 0; f < 4; f++, y += 3.1) {
    const O = shrink(T, k(y) + 0.012, tc), home = f === 3, G = shrink(T, k(y) - 0.11, tc); prism(b, O, y, y + 0.32, white, LAYER.plain, 1, '#d9d7d0', true);
    if (!home) prism(b, G, y + 0.32, y + 3.1, '#fff', LAYER.curtain, 2.8, null);
    O.forEach((q, i) => { const s = new Side(b, q, O[(i + 1) % O.length], tc); s.box(0, s.L, y + 1.25, y + 1.32, -0.12, -0.06, '#b9bfc1', LAYER.plain, 1, true); if (!home) for (let a = 0; a < s.L; a += 5.5) s.box(a, a + 0.18, y + 0.3, y + 3.1, -1.6, -0.1, white, LAYER.plain, 1, true); });
  }
  prism(b, shrink(T, k(y) + 0.02, tc), y, y + 0.5, white, LAYER.plain, 1, '#b9b7b1', true); prism(b, shrink(T, 0.4, tc), y + 0.5, y + 3, '#c9cccd'); void c;
  sign(S, 'EDA CENTER', '#4a5255', 34, y1 - 1.15, 6, 0.9, 0.83);
  // Ikarus, the monument to Edvard Rusjan: two tall folded wings and a low one
  const ix = -142.1, iz = -5.5, iy = w.ground(ix, iz); for (const [dx, H, r] of [[-1.35, 8.2, 0.75], [1.35, 8.6, 0.75], [0, 3.1, 0.7]]) { const x = ix + dx, m = H * 0.36; tube(b, x, iz, iy, iy + m, 0.16, '#efeee9', 4, r); tube(b, x, iz, iy + m, iy + H, r, '#efeee9', 4, H > 4 ? 0.03 : 0.3); }
  for (const s of [-1, 1]) b.box(ix + s * 0.7, iy + 2.2, iz, 0.75, iy + 2.75, 0.22, 0, '#efeee9');
  const X = new Side(b, [-139, 4], [-130.5, 6.5], [-137, -5]); X.box(0, 8.6, iy - 0.2, iy + 0.22, -0.9, 0.5, '#6c7476', LAYER.plain, 1, true); sign(X, 'GO! 2025', '#25b5ad', 4.3, iy + 0.2, 8.2, 2, -0.1); sign(X, 'GO! 2025', '#25b5ad', 4.3, iy + 0.2, 8.2, 2, -0.22);
}

// ---------- Perla ----------
function perla(b: Builder, sign: Sign) {
  const g = 47, white = '#dcd3ca', wing = (Q: P2[], n: number, cut: number, far: 0 | 1) => { // long bands; each floor a little shorter at the far end
    const [A, B, C, D] = Q, mix = (p: P2, q: P2, t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; for (let f = 0; f < n; f++) { const y = g + f * 3.55, t = 1 - Math.max(0, f - 2) * cut, R: P2[] = far ? [A, mix(A, B, t), mix(D, C, t), D] : [mix(B, A, t), B, C, mix(C, D, t)], c = mid(R);
      if (f < 2) { prism(b, shrink(R, 0.985, c), y - (f ? 0 : 0.5), y + 3.05, '#fff', LAYER.vitrine, 3.4, null); prism(b, R, y + 3.05, y + 3.55, white, LAYER.plain, 1, '#aaa59c', true); }
      else { prism(b, R, y, y + 1.45, white, LAYER.plain, 1, '#aaa59c', true); prism(b, shrink(R, 0.975, c), y + 1.45, y + 3.55, '#fff', LAYER.curtain, 2.3, '#aaa59c'); } if (f === n - 1) prism(b, R, y + 3.55, y + 4.2, white, LAYER.plain, 1, '#98948b', true); } };
  wing([[67.5, -325.9], [56, -283.4], [71.7, -279.1], [82.7, -322.5]], 7, 0.075, 0); wing([[49.8, -262.6], [156.3, -234.9], [161.2, -254.6], [56, -283.4]], 8, 0.07, 1);
  // dark glass blade between the wings, highest at its edge
  const tip: P2 = [42.5, -276.2], l: P2 = [61, -292], r: P2 = [58, -258.5], bk: P2 = [70, -271.5], hy = (p: P2) => 86 - Math.hypot(p[0] - tip[0], p[1] - tip[1]) * 0.42;
  const glass = (p: P2, q: P2) => { const s = new Side(b, p, q, [60, -273]), n = Math.round(s.L / 1.5), N = [s.p(0, 0, 1)[0] - p[0], 0, s.p(0, 0, 1)[2] - p[1]]; for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n, A = s.xz(t0 * s.L), B = s.xz(t1 * s.L), y = hy([(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]), m = (y - g) / 3.2; b.tri([A[0], g - 0.5, A[1]], [B[0], g - 0.5, B[1]], [B[0], y, B[1]], N, [[i, 0], [i + 1, 0], [i + 1, m]], LAYER.curtain, '#fff'); b.tri([A[0], g - 0.5, A[1]], [B[0], y, B[1]], [A[0], y, A[1]], N, [[i, 0], [i + 1, m], [i, m]], LAYER.curtain, '#fff'); s.box(t0 * s.L - 0.04, t0 * s.L + 0.04, g, y, 0, 0.14, '#2f3b45'); } };
  glass(tip, l); glass(tip, r); glass(l, bk); glass(r, bk); lid(b, [tip, l, bk, r], 72, 1, '#6c757b');
  // round canopy with a timber underside
  const C: P2[] = [[57.2, -354.6], [54.3, -348.2], [53.3, -342.3], [55.5, -331.8], [51.4, -313.2], [47.1, -316.4], [42.4, -316.2], [38.2, -309.3], [38, -303.9], [41.6, -296.4], [46.6, -294.1], [41.1, -285.3], [40, -280.9], [43.7, -272.2], [42.4, -267], [47.4, -259.6], [53.4, -258.2], [62, -262], [58, -283.4], [67.5, -325.9], [73.5, -350.3]];
  lid(b, C, g + 5.1, -1, '#b0713f'); prism(b, C, g + 5.1, g + 5.9, '#9a6040', LAYER.plain, 1, '#8d8a84'); for (const i of [1, 4, 6, 8, 10, 12, 14]) { const q = C[i], m: P2 = [q[0] * 0.8 + 57 * 0.2, q[1] * 0.8 - 300 * 0.2]; bar(b, [m[0], g - 0.4, m[1]], [q[0] * 0.92 + 57 * 0.08, g + 5.1, q[1] * 0.92 - 300 * 0.08], 0.16, '#c9ccce', 8); }
  const S = new Side(b, tip, l, [60, -273]); sign(S, 'PERLA', '#e9eef2', 13, g + 6.4, 7, 1.6, 0.3); const E = new Side(b, [49.8, -262.6], [156.3, -234.9], [105, -260]); sign(E, 'PERLA CASINÒ & HOTEL', '#f3efe6', 30, g + 7.35, 15, 1.1, 0.2);
}

// ---------- railway station ----------
function station(b: Builder, w: World, sign: Sign) {
  const A: P2 = [-1031, 57.7], B: P2 = [-1048.6, 125.5], inn: P2 = [-1033, 94], c = '#ffd98f', pale = '#fbe9c4', rough = '#f7cd86', rim = '#fbeed0', F = new Side(b, A, B, inn), g = Math.min(w.ground(-1032, 60), w.ground(-1049, 122)) , L = F.L, D = 13.2, m = L / 2, y1 = g + 5.1, y2 = y1 + 4.9, y3 = y2 + 4.1;
  /** Three storeys: rusticated arches, tall windows with pediments, small ones between round plaques. */
  const front = (s: Side, a0: number, a1: number, n: number, high: number, door = false) => {
    s.band(a0, a1, g - 0.6, y1, s.bays(a0, a1, n, door ? 1.75 : 1.25), door ? g + 0.05 : g + 1.1, g + (door ? 3.9 : 3.7), { wall: rough, layer: LAYER.ashlar, tile: 1.7, rim: pale, arch: true, sill: !door, frame: door ? '#3a2a20' : '#efe6d6', cross: [0.98], depth: 0.35 }); s.box(a0, a1, y1 - 0.18, y1 + 0.14, 0, 0.24, rim);
    s.band(a0, a1, y1, y2, s.bays(a0, a1, n, 1.25), y1 + 1.15, y1 + 3.35, { wall: c, rim, cross: [0.66], pediment: true, frame: '#6f5138', blind: 0.25 }); s.box(a0, a1, y2 - 0.12, y2 + 0.16, 0, 0.26, rim); if (high < 3) return;
    s.band(a0, a1, y2, y3, s.bays(a0, a1, n, 1.2), y2 + 1.1, y2 + 2.75, { wall: c, rim, cross: [], frame: '#6f5138', blind: 0.25 });
    const W = (a1 - a0) / n; for (let i = 1; i < n; i++) { const p = s.p(a0 + i * W, y2 + 1.95, 0), q = s.p(a0 + i * W, y2 + 1.95, 0.1); bar(b, p, q, 0.46, rim, 12); bar(b, p, s.p(a0 + i * W, y2 + 1.95, 0.13), 0.28, c, 12); }
  };
  const cornice = (s: Side, a0: number, a1: number, y: number) => { s.box(a0 - 0.7, a1 + 0.7, y + 0.35, y + 0.75, -0.3, 0.8, rim); s.box(a0, a1, y, y + 0.35, 0, 0.3, rim); for (let a = a0 + 0.3; a < a1; a += 0.8) s.box(a, a + 0.3, y + 0.08, y + 0.36, 0, 0.62, pale); };
  const p = 14.6, r = 6.6; front(F, 0, m - p, 6, 3); front(F, m + p, L, 6, 3);
  const M = new Side(b, F.xz(0, 0.8), F.xz(L, 0.8), inn), R = new Side(b, F.xz(0, 1.7), F.xz(L, 1.7), inn); front(M, m - p + r, m + p - r, 5, 3, true); front(R, m - p, m - p + r, 1, 3); front(R, m + p - r, m + p, 1, 3);
  for (const a of [m - p, m - p + r, m + p - r, m + p]) for (const s of [-1, 1]) F.cheek(a, g - 0.6, y3 + 0.4, 0, 1.7, s, c);
  for (const a of [m - p + 0.45, m - p + r - 0.45, m + p - r + 0.45, m + p - 0.45]) R.box(a - 0.38, a + 0.38, y1 + 0.1, y3 - 0.1, 0, 0.22, pale);
  const K = new Side(b, F.xz(0, -D), F.xz(L, -D), inn), a = new Side(b, F.xz(0), F.xz(0, -D), inn), e = new Side(b, F.xz(L), F.xz(L, -D), inn); front(K, 0, L, 17, 3); front(a, 0, D, 3, 3); front(e, 0, D, 3, 3);
  cornice(F, 0, m - p, y3); cornice(F, m + p, L, y3); cornice(M, m - p + r, m + p - r, y3); cornice(R, m - p, m - p + r, y3); cornice(R, m + p - r, m + p, y3); for (const s of [K, a, e]) cornice(s, 0, s.L, y3);
  const slate = '#6b7078', ry = y3 + 0.75; hip(F, -0.8, L + 0.8, 0.8, -D - 0.8, ry, 3.6, slate, LAYER.tiles); for (const q of [m - p + r / 2, m + p - r / 2]) { hip(F, q - r / 2 - 0.5, q + r / 2 + 0.5, 2.4, -D / 2, ry, 2.2, slate, LAYER.tiles); const T = new Side(b, F.xz(0, 1.75), F.xz(L, 1.75), inn); T.box(q - 2.5, q + 2.5, ry, ry + 1.3, -1, 0, pale, LAYER.plain, 1, true); bar(b, T.p(q, ry + 1.35, -1), T.p(q, ry + 1.35, 0.04), 1.2, pale, 18); bar(b, T.p(q, ry + 1.35, -1), T.p(q, ry + 1.35, 0.1), 0.6, '#3a4247', 16); T.box(q - 3, q + 3, ry - 0.1, ry + 0.15, -1, 0.3, rim); bar(b, T.p(q, ry + 2.4, -0.7), T.p(q, ry + 8, -0.7), 0.05, '#8a8f91', 5); }
  for (let i = 0; i < 14; i++) for (const d of [-3.6, -9.6]) { const q = 3 + i * ((L - 6) / 13) + rnd(i, d) * 1.2, t = rnd(i, d + 1); F.box(q - 0.45, q + 0.45, ry + 1.2, ry + 3.9 + t * 0.7, d - 0.35, d + 0.35, '#c46a50', LAYER.brick, 1, true); F.box(q - 0.55, q + 0.55, ry + 3.9 + t * 0.7, ry + 4.1 + t * 0.7, d - 0.45, d + 0.45, '#7d3d2f', LAYER.plain, 1, true); }
  // balcony on green ironwork over the doors
  M.box(m - 6.6, m + 6.6, y1 - 0.05, y1 + 0.12, 0, 1.9, '#2f5a4a', LAYER.plain, 1, true); for (let q = m - 6.5; q <= m + 6.5; q += 0.26) M.box(q - 0.015, q + 0.015, y1 + 0.1, y1 + 1.05, 1.82, 1.86, '#2f5a4a'); M.box(m - 6.6, m + 6.6, y1 + 1.05, y1 + 1.12, 1.79, 1.89, '#2f5a4a'); for (const q of [m - 6, m - 2.1, m + 2.1, m + 6]) bar(b, M.p(q, y1 - 0.1, 1.7), M.p(q, y1 - 1.2, 0.05), 0.05, '#2f5a4a', 5);
  sign(M, 'NOVA GORICA', '#3c2f22', m, y1 + 0.2, 5, 0.62, 1.92); sign(M, 'E.U. NOVA GORICA', '#f0ece0', m, y1 - 0.72, 4, 0.5, 0.3);
  // lower wings
  for (const [q0, q1] of [[-25, 0], [L, L + 26]]) { const s = new Side(b, F.xz(q0, -1.2), F.xz(q1, -1.2), inn), k = new Side(b, F.xz(q0, -11), F.xz(q1, -11), inn), x = q0 < 0 ? q0 : q1, o = new Side(b, F.xz(x, -1.2), F.xz(x, -11), F.xz((q0 + q1) / 2, -6)); front(s, 0, s.L, 6, 2); front(k, 0, k.L, 6, 2); front(o, 0, o.L, 2, 2); for (const t of [s, k, o]) cornice(t, 0, t.L, y2); hip(F, q0 - 0.6, q1 + 0.6, -0.5, -11.7, y2 + 0.75, 2.3, slate); for (const i of [0.25, 0.6]) { const v = q0 + (q1 - q0) * i; F.box(v - 0.4, v + 0.4, y2 + 1.4, y2 + 4, -6.5, -5.8, '#c46a50', LAYER.brick, 1, true); } }
  // platform roof on green columns
  const U = new Side(b, [-1042.2, 151.5], [-1007.2, 16.5], [-1040, 70]), uy = w.ground(-1008, 60); U.box(0, U.L, uy + 4.6, uy + 4.75, -0.3, 6.6, '#7d8487', LAYER.plain, 1, true); U.box(0, U.L, uy + 4.35, uy + 4.75, 6.4, 6.6, '#2f6b57', LAYER.plain, 1, true); for (let q = 3; q < U.L; q += 6.4) { const x = U.xz(q, 4.6); tube(b, x[0], x[1], uy - 0.4, uy + 4.6, 0.11, '#2f6b57', 8); tube(b, x[0], x[1], uy - 0.4, uy + 0.9, 0.2, '#2f6b57', 8); bar(b, U.p(q, uy + 3.2, 4.6), U.p(q, uy + 4.5, 6.2), 0.05, '#2f6b57', 5); bar(b, U.p(q, uy + 3.2, 4.6), U.p(q, uy + 4.5, 2.6), 0.05, '#2f6b57', 5); }
}

// ---------- churches ----------
function kostanjevica(b: Builder, w: World) {
  const Q: P2[] = [[-974, 654.4], [-990, 650.2], [-983, 621.9], [-966.5, 626]], g = Math.min(...Q.map((q) => w.ground(q[0], q[1]))), [F, W, N, E] = sides(b, Q), white = '#f4f1e9', grey = '#b9b6ae', top = 104.1, L = F.L, m = L / 2, h = 4.7;
  for (const S of [W, E]) { S.band(0, S.L, g - 1, top - 5.2, S.bays(0, S.L, 5, 1.1), top - 9.6, top - 7.6, { wall: white, rim: grey, cross: [0.5] }); S.band(0, S.L, top - 5.2, top, S.bays(0, S.L, 4, 2.2), top - 3.8, top - 1.6, { wall: white, rim: grey, arch: true, sill: false }); S.box(0, S.L, top - 0.1, top + 0.3, -0.2, 0.5, grey); }
  N.face(0, N.L, g - 1, top, 0, white); N.gable(0, N.L, top, 4.6, 0, white);
  // front: raised middle with lunette, niche, pediment and spikes
  F.band(0, m - h, g - 1, top - 1.6, F.bays(0, m - h, 1, 1.05), top - 9, top - 6.8, { wall: white, rim: grey, cross: [0.5] }); F.band(m + h, L, g - 1, top - 1.6, F.bays(m + h, L, 1, 1.05), top - 9, top - 6.8, { wall: white, rim: grey, cross: [0.5] });
  const C = new Side(b, F.xz(0, 0.5), F.xz(L, 0.5), [-980, 637]); C.band(m - h, m + h, g - 1, g + 5.4, [[m - 1.15, m + 1.15]], g + 0.1, g + 3.7, { wall: white, rim: grey, frame: '#4c3526', sill: false }); C.band(m - h, m + h, g + 5.4, top - 5, C.bays(m - h, m + h, 3, 1.1), top - 9, top - 6.6, { wall: white, rim: grey, cross: [0.5] }); C.band(m - h, m + h, top - 5, top + 1.6, [[m - 2.4, m + 2.4]], top - 3.9, top - 0.3, { wall: white, rim: grey, arch: true, bars: 2, cross: [0.95], sill: true });
  for (const s of [-1, 1]) { C.cheek(m + s * h, g - 1, top + 1.6, -0.5, 0, s, white); C.cheek(m + s * h, top - 2, top + 1.6, -3, 0, s, white); C.box(m + s * h - 0.35, m + s * h + 0.35, g, top + 1.4, 0, 0.14, grey); C.box(m + s * (h - 2.9) - 0.25, m + s * (h - 2.9) + 0.25, g + 5.4, top - 5, 0, 0.1, grey); bar(b, C.p(m + s * (h - 0.4), top + 2.1, -0.3), C.p(m + s * (h - 0.4), top + 4.2, -0.3), 0.26, grey, 8, 0.03); }
  for (const y of [g + 5.4, top - 5, top + 1.6]) C.box(m - h - 0.3, m + h + 0.3, y - 0.15, y + 0.25, 0, 0.4, grey); C.gable(m - h - 0.3, m + h + 0.3, top + 1.85, 2.4, 0.1, white); for (const [d, n] of [[0.5, 1]] as const) for (const s of [-1, 1]) bar(b, C.p(m + s * (h + 0.3), top + 1.9, d * 0.5), C.p(m, top + 4.35, d * 0.5 * n), 0.17, grey, 5); bar(b, C.p(m, top + 4.3, 0), C.p(m, top + 5.8, 0), 0.05, '#4b4b48', 5); bar(b, C.p(m - 0.4, top + 5.3, 0), C.p(m + 0.4, top + 5.3, 0), 0.05, '#4b4b48', 5);
  for (const [x0, x1] of [[0, m - h], [m + h, L]]) F.box(x0 - 0.3, x1 + 0.3, top - 1.6, top - 1.2, -0.2, 0.45, grey); hip(E, -0.4, E.L, 0.6, -17.1, top + 0.3, 4.6, '#b9624a', LAYER.tiles, false);
  // bell tower beside it
  const x = -972.3, z = 647.9, T: P2[] = [[-973.9, 645.6], [-970, 646.6], [-970.9, 650.2], [-974.8, 649.2]], ty = 109.6; prism(b, T, g - 1, ty, white, LAYER.plain, 1, grey); for (const y of [g + 9, top + 1]) prism(b, shrink(T, 1.09), y, y + 0.3, grey, LAYER.plain, 1, grey, true);
  for (const s of sides(b, T)) s.band(0, s.L, ty, ty + 4, s.bays(0, s.L, 1, 1.5), ty + 0.5, ty + 3.4, { wall: white, rim: grey, arch: true, depth: 0.5, bars: 0, frame: '#3a3a38', glass: LAYER.plain }); prism(b, shrink(T, 1.14), ty + 4, ty + 4.45, grey, LAYER.plain, 1, grey, true);
  tube(b, x, z, ty + 4.45, ty + 6.4, 1.5, white, 8); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832 + 0.39; b.box(x + Math.cos(a) * 1.42, ty + 4.7, z + Math.sin(a) * 1.42, 0.06, ty + 6.1, 0.34, a, '#3a3a38'); } tube(b, x, z, ty + 6.4, ty + 6.7, 1.75, grey, 8); tube(b, x, z, ty + 6.7, ty + 7.9, 1.6, '#b9624a', 8, 0.1); bar(b, [x, ty + 7.8, z], [x, ty + 9.6, z], 0.05, '#4b4b48', 5); bar(b, [x - 0.4, ty + 9, z], [x + 0.4, ty + 9, z], 0.05, '#4b4b48', 5);
}
function solkan(b: Builder, w: World) {
  const Q: P2[] = [[116.6, -1835.8], [113.7, -1823.8], [146.3, -1815.4], [149.4, -1827.6]], g = Math.min(...Q.map((q) => w.ground(q[0], q[1]))), [F, S, E, N] = sides(b, Q), stone = '#cfcac0', rim = '#e4e0d6', top = g + 11.2, L = F.L, m = L / 2, A = { layer: LAYER.ashlar, tile: 1.8 };
  for (const s of [S, N]) { s.band(0, s.L, g - 1, top, s.bays(2, s.L - 4, 4, 2), top - 4.6, top - 2, { wall: '#eeeae0', rim, arch: true, bars: 2 }); s.box(0, s.L, top - 0.1, top + 0.25, -0.2, 0.45, rim); } E.face(0, E.L, g - 1, top, 0, '#eeeae0'); E.gable(0, E.L, top, 3.6, 0, '#eeeae0');
  F.band(0, L, g - 1, g + 5, [[m - 1.05, m + 1.05]], g + 0.2, g + 3.7, { wall: stone, ...A, rim, frame: '#7a2f22', sill: false, glass: LAYER.plain, depth: 0.3 }); F.face(m - 1, m + 1, g + 0.2, g + 3.7, -0.26, '#8a3a2a'); F.band(0, L, g + 5, top, [[m - 2, m + 2]], top - 3.6, top - 0.8, { wall: stone, ...A, rim, arch: true, bars: 2, cross: [0.9] }); F.gable(0, L, top, 3.6, 0.12, '#c6c0b4'); for (const s of [-1, 1]) bar(b, F.p(m + s * m, top + 0.05, 0.12), F.p(m, top + 3.75, 0.12), 0.2, rim, 5); F.box(-0.2, L + 0.2, top - 0.15, top + 0.12, 0, 0.35, rim); F.box(m - 1.7, m + 1.7, g + 4, g + 4.35, 0, 0.5, rim); F.gable(m - 1.7, m + 1.7, g + 4.35, 0.8, 0.4, rim);
  for (const a of [0.4, L - 0.4]) F.box(a - 0.4, a + 0.4, g - 1, top, 0, 0.18, stone, LAYER.ashlar, 1.8); bar(b, F.p(m, top + 3.6, 0), F.p(m, top + 5, 0), 0.05, '#4b4b48', 5); hip(S, -0.3, S.L + 0.3, 0.6, -13, top + 0.25, 3.7, '#bd6a4e', LAYER.tiles, false);
  // stone bell tower with a red pyramid
  const T: P2[] = [[139.2, -1831.4], [143.8, -1830.3], [142.8, -1826.6], [138.2, -1827.7]], ty = g + 19.4; prism(b, T, g - 1, ty, stone, LAYER.ashlar, 1.8, rim); for (const s of sides(b, T)) s.band(0, s.L, ty, ty + 4.2, s.bays(0.4, s.L - 0.4, 2, 0.95), ty + 0.7, ty + 3.3, { wall: stone, rim, arch: true, bars: 0, frame: '#33322f', depth: 0.45, glass: LAYER.plain }); prism(b, shrink(T, 1.12), ty + 4.2, ty + 4.6, rim, LAYER.plain, 1, rim, true); const c = mid(T), R = shrink(T, 1.06), y = ty + 4.6; R.forEach((q, i) => { const r = R[(i + 1) % 4], n = [(q[0] + r[0]) / 2 - c[0], 0.9, (q[1] + r[1]) / 2 - c[1]], l = Math.hypot(...(n as [number, number, number])); b.tri([q[0], y, q[1]], [r[0], y, r[1]], [c[0], y + 5, c[1]], n.map((v) => v / l), [[0, 0], [2.4, 0], [1.2, 2.7]], LAYER.tiles, '#b5563f'); }); bar(b, [c[0], y + 4.9, c[1]], [c[0], y + 6.6, c[1]], 0.05, '#4b4b48', 5);
}

// ---------- Vila Rafut ----------
function rafut(b: Builder, w: World) {
  const Q: P2[] = [[-769.7, 899.1], [-752.7, 903.9], [-758.2, 923.7], [-767.8, 921], [-766.9, 917.7], [-771.4, 916.5], [-769.5, 909.5], [-772.4, 908.7]], g = Math.min(...Q.map((q) => w.ground(q[0], q[1]))), brick = '#d59a7e', wood = '#5c4636', stone = '#d8cdb8', top = 83.8, c = mid(Q);
  Q.forEach((q, i) => { const s = new Side(b, q, Q[(i + 1) % Q.length], [-763, 911]), n = Math.max(1, Math.round(s.L / 3.8)), o: Band = { wall: brick, layer: LAYER.brick, rim: stone, arch: true, frame: '#4b3a2d', depth: 0.3 };
    s.box(0, s.L, g - 1, g + 1.1, -0.1, 0.16, stone, LAYER.ashlar, 1.6); s.band(0, s.L, g + 1.1, g + 6, s.bays(0, s.L, n, 1.15), g + 2, g + 4.7, o); s.box(0, s.L, g + 5.9, g + 6.15, 0, 0.12, stone); s.band(0, s.L, g + 6, top, s.bays(0, s.L, n, 1.05), g + 7, g + 9.6, o);
    s.box(-0.9, s.L + 0.9, top, top + 0.22, -0.5, 1.15, wood, LAYER.plain, 1, true); for (let a = 0; a < s.L; a += 0.42) { s.box(a, a + 0.2, top - 0.42, top, 1.02, 1.12, wood); if (a % 1.26 < 0.42) bar(b, s.p(a, top - 1.1, 0.03), s.p(a, top - 0.05, 0.95), 0.05, wood, 4); }
    if (s.L > 8 && n > 2) { const a = s.L * 0.62; s.box(a - 1.5, a + 1.5, g + 6.3, g + 6.5, 0, 1.3, wood, LAYER.plain, 1, true); for (let t = a - 1.5; t <= a + 1.5; t += 0.25) s.box(t - 0.02, t + 0.02, g + 6.5, g + 7.4, 1.24, 1.28, wood, LAYER.plain, 1, true); s.box(a - 1.5, a + 1.5, g + 7.4, g + 7.48, 1.2, 1.32, wood, LAYER.plain, 1, true); } });
  lid(b, Q, top + 0.2, 1, '#a5523a'); const S = new Side(b, Q[1], Q[2], c); hip(S, -0.9, S.L + 0.9, 1, -12.5, top + 0.22, 3, '#b0573d'); for (const [a, d] of [[3, -11], [13, -12.5]]) { const p = S.xz(a, d); b.box(p[0], top, p[1], 1.5, top + 4.4, 1.5, 0.27, brick, LAYER.brick); for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) b.box(p[0] + i * 1.25, top + 4.4, p[1] + k * 1.25, 0.26, top + 5.1, 0.26, 0.27, brick, LAYER.brick); }
  // the tower: pale stone below, wooden eight-sided gallery, dome like a minaret
  const x = -768, z = 902.4, y = 90; tube(b, x, z, g - 1, y, 2.7, stone, 8, 2.35); prism(b, ring(x, z, 2.55, 8), y - 4, y - 3.6, brick, LAYER.brick, 1, null); tube(b, x, z, y - 0.9, y, 2.35, wood, 8, 3.4); tube(b, x, z, y, y + 0.95, 3.4, '#8f6b50', 8); for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832; bar(b, [x + Math.cos(a) * 3.3, y, z + Math.sin(a) * 3.3], [x + Math.cos(a) * 3.3, y + 2.9, z + Math.sin(a) * 3.3], 0.09, wood, 5); const e = a + 0.39; b.box(x + Math.cos(e) * 1.93, y + 0.5, z + Math.sin(e) * 1.93, 0.05, y + 2.4, 0.4, e, '#33291f'); } tube(b, x, z, y, y + 3, 2, '#c98f6f', 8); tube(b, x, z, y + 2.8, y + 3.1, 3.9, wood, 8); tube(b, x, z, y + 3.1, y + 3.9, 3.9, '#9a5a42', 8, 1.7); tube(b, x, z, y + 3.9, y + 5, 1.6, stone, 12);
  let r = 1.7; for (let i = 0; i < 7; i++) { const n = 1.7 * Math.cos(((i + 1) / 7) * 1.53); tube(b, x, z, y + 5 + Math.sin((i / 7) * 1.53) * 2.1, y + 5 + Math.sin(((i + 1) / 7) * 1.53) * 2.1, r, '#cdbfa6', 16, n); r = n; } bar(b, [x, y + 7, z], [x, y + 8.6, z], 0.06, '#8a7a55', 5, 0.02);
}

// ---------- small things worth a look ----------
function monuments(b: Builder, w: World) {
  const g = (x: number, z: number) => w.ground(x, z); // standing stones on the lawn
  for (const [x, z, a, h, t, c] of [[-74.2, -29.7, 1.05, 3.4, 0.35, '#b5b1a8'], [-71.4, -31.2, 0.95, 3.2, 0.42, '#6f716f'], [-73.2, -26.6, 0.8, 2.6, 0.4, '#c9c3b6']] as [number, number, number, number, number, string][]) { const y = g(x, z); b.box(x, y - 0.3, z, a, y + h, t, 0.35, c, LAYER.ashlar); }
  for (let i = 0; i < 12; i++) { const x = 34 + i * 3.1, z = -84.5 + i * 0.8, y = g(x, z); b.box(x, y, z, 1.5, y + 0.14, 0.55, 0.25, '#6a4a34'); for (let k = 0; k < 6; k++) tube(b, x - 1.2 + k * 0.48, z + (k % 2 ? 0.2 : -0.2), y + 0.1, y + 0.42, 0.2, k % 3 ? '#c22f3a' : '#4f7a3a', 5, 0.06); }
  // steam engine 118-005 outside the station
  const x0 = -985.4, z0 = -50.1, y = g(x0, z0), u: P2 = [0.25, -0.968], v: P2 = [0.968, 0.25], P = (l: number, h: number, s = 0) => [x0 + u[0] * l + v[0] * s, y + h, z0 + u[1] * l + v[1] * s], black = '#24282a', red = '#b32a2c', B = (l0: number, l1: number, h0: number, h1: number, hw: number, c: string) => { const p = P((l0 + l1) / 2, 0); b.box(p[0], y + h0, p[2], (l1 - l0) / 2, y + h1, hw, Math.atan2(u[1], u[0]), c); };
  B(-7, 7, 0, 0.3, 1.5, '#8b857a'); for (const s of [-0.75, 0.75]) bar(b, P(-7.4, 0.42, s), P(7.4, 0.42, s), 0.06, '#7a5a48', 4); B(-5.9, 5.9, 1.35, 1.6, 1.35, red); bar(b, P(-1.5, 2.75), P(5.3, 2.75), 0.92, black, 18); bar(b, P(5.3, 2.75), P(5.5, 2.75), 0.84, '#30363a', 18); B(-5.6, -2.3, 1.6, 4, 1.42, black); B(-5.8, -2.1, 4, 4.18, 1.55, '#30363a'); for (const s of [1.43, -1.43]) { const p = P(-3.4, 0, s); b.box(p[0], y + 2.9, p[2], 0.42, y + 3.6, 0.02, Math.atan2(u[1], u[0]), '#9fb0b8'); } B(-2.2, 3.2, 1.6, 2.7, 1.42, black); tube(b, P(4.5, 0)[0], P(4.5, 0)[2], y + 3.5, y + 4.5, 0.26, black, 12); tube(b, P(4.5, 0)[0], P(4.5, 0)[2], y + 4.4, y + 4.62, 0.33, '#b99a4d', 12); tube(b, P(1.8, 0)[0], P(1.8, 0)[2], y + 3.5, y + 4.1, 0.45, black, 12, 0.3);
  for (const s of [-1, 1]) { for (const [l, r] of [[-5, 0.42], [-2.7, 0.68], [-1.1, 0.68], [0.5, 0.68], [2.1, 0.68], [4.6, 0.42]]) { bar(b, P(l, 0.42 + r, s * 0.72), P(l, 0.42 + r, s * 0.86), r, '#d9d9d4', 18); bar(b, P(l, 0.42 + r, s * 0.72), P(l, 0.42 + r, s * 0.9), r * 0.86, red, 18); } bar(b, P(-2.7, 1.1, s * 1), P(2.1, 1.1, s * 1), 0.07, '#d5d8d8', 5); bar(b, P(3, 1.05, s * 1.12), P(4.2, 1.05, s * 1.12), 0.36, black, 12); for (const l of [-6.3, 6.3]) bar(b, P(l * 0.93, 1.15, s * 0.85), P(l, 1.15, s * 0.85), 0.24, '#30363a', 12); }
}

export type Sign = (s: Side, text: string, color: string, a: number, y: number, w: number, h: number, d: number) => void;

// ---------- Gorizia castle: rubble walls with battlements, round towers, keep around a court ----------
function castle(b: Builder, w: World) {
  const stone = '#b3a78e', pale = '#c9bda3', tile = '#6f4a3d', low = (x: number, z: number) => Math.min(w.ground(x, z), w.ground(x + 4, z), w.ground(x - 4, z), w.ground(x, z + 4), w.ground(x, z - 4)) - 1.5;
  const teeth = (p: P2[], y: number, open = false) => p.forEach((q, i) => { if (open && i === p.length - 1) return; const r = p[(i + 1) % p.length], L = Math.hypot(r[0] - q[0], r[1] - q[1]), n = Math.max(1, Math.round(L / 1.9)), t = Math.atan2(r[1] - q[1], r[0] - q[0]); for (let k = 0; k < n; k++) { const f = (k + 0.5) / n; b.box(q[0] + (r[0] - q[0]) * f, y, q[1] + (r[1] - q[1]) * f, Math.min(0.55, (L / n) * 0.3), y + 1, 0.3, t, stone); } });
  const tower = (x: number, z: number, r: number, top: number, roof = 0) => { const y0 = low(x, z), R = ring(x, z, r, 18); prism(b, ring(x, z, r + 0.5, 18), y0, y0 + 4, stone, LAYER.ashlar, 2.4, pale); prism(b, R, y0, top, stone, LAYER.ashlar, 2.4, '#8f8672'); if (roof) tube(b, x, z, top + 0.6, top + 0.6 + roof, r + 0.4, tile, 18, 0.05, LAYER.tiles); teeth(R, top); for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4; b.box(x + Math.cos(a) * r, top - 3.4 - (i % 3) * 2.2, z + Math.sin(a) * r, 0.12, top - 2.5 - (i % 3) * 2.2, 0.38, a, '#241f1a'); } };
  // curtain wall on the slope; the way in is between the two northern towers
  const wall: P2[] = [[-1631, 1227], [-1610, 1244], [-1601, 1266], [-1603, 1298], [-1618, 1320], [-1638, 1322], [-1658, 1312], [-1667, 1283], [-1658, 1256], [-1643, 1235]];
  for (let i = 0; i < wall.length - 1; i++) { const [p, q] = [wall[i], wall[i + 1]], S = new Side(b, p, q, [-1636, 1280]), y0 = Math.min(low(...p), low(...q)), top = Math.max(w.ground(...p), w.ground(...q)) + 7; S.box(0, S.L, y0, top, -1.4, 0, stone, LAYER.ashlar, 2.4, true); teeth([S.xz(0, -0.3), S.xz(S.L, -0.3)], top, true); }
  tower(-1667, 1283, 5.2, 109); tower(-1635.4, 1227.2, 4, 101.5); tower(-1642, 1233.3, 2.6, 101.5, 2); tower(-1638, 1319, 4.4, 101, 2.4); tower(-1603, 1298, 4.6, 101.5); tower(-1602, 1264, 3.8, 101);
  // keep
  const K: P2[] = [[-1653.7, 1306.1], [-1657.2, 1300.4], [-1658.2, 1290.7], [-1657.6, 1280.9], [-1653.2, 1273.1], [-1648.4, 1270.2], [-1639.8, 1272.4], [-1617.5, 1296.8], [-1629.3, 1311.7], [-1636, 1315.8], [-1646.5, 1316.6]], c = mid(K), I = shrink(K, 0.42, c), top = 106.2, g = w.ground(...c);
  K.forEach((q, i) => { const r = K[(i + 1) % K.length], S = new Side(b, q, r, c), n = Math.max(1, Math.floor(S.L / 4.6)); S.face(0, S.L, 90, 99.6, 0, stone, LAYER.ashlar, 2.4); S.band(0, S.L, 99.6, top, S.bays(0, S.L, n, 1.3), 101, 103.2, { wall: stone, layer: LAYER.ashlar, tile: 2.4, rim: pale, arch: true, frame: '#3a332b', bars: 1 }); S.box(0, S.L, top - 0.35, top, 0, 0.22, pale);
    const A = [q[0], top + 0.9, q[1]], B = [r[0], top + 0.9, r[1]], a = I[i], d = I[(i + 1) % I.length], C = [d[0], top + 3.4, d[1]], D = [a[0], top + 3.4, a[1]], N = new THREE.Vector3(B[0] - A[0], 0, B[2] - A[2]).cross(new THREE.Vector3(D[0] - A[0], 2.5, D[2] - A[2])).normalize(); if (N.y < 0) N.negate(); b.quad(A, B, C, D, N.toArray(), S.L / 2, 4, LAYER.tiles, tile);
    const J = new Side(b, a, d, c); J.face(0, J.L, g - 1, top + 3.4, 0, pale, LAYER.ashlar, 2.4, -1); for (let e = 1.6; e < J.L - 1; e += 3.2) for (const y of [g + 1, g + 6]) J.face(e - 0.55, e + 0.55, y, y + 1.9, -0.03, '#2a241e', LAYER.plain, 1, -1); });
  teeth(K, top); tower(-1649, 1279, 7.4, 110, 2.6); const [fx, fz] = [-1649, 1279]; tube(b, fx, fz, 112, 120, 0.07, '#dfe2e2', 6); ['#1f8f4d', '#f4f4f0', '#c8323a'].forEach((k, i) => b.box(fx + 0.45 + i * 0.75, 118.4, fz, 0.375, 119.8, 0.015, 0, k));
}

// ---------- Park: stone frame, green bubble glass, bronze screen at the corner ----------
function park(b: Builder, world: World, sign: Sign) {
  const stone = '#cdbfa8', edge = '#b8a88f', sides: [P2, P2][] = [[[-306.5, 235], [-286.5, 155.8]], [[-364.3, 221.9], [-306.5, 235]]];
  for (const [k, [p, q]] of sides.entries()) {
    const S = new Side(b, p, q, [-325, 190]), n = Math.round(S.L / 4.9), w = S.L / n, g = Math.min(...[0, 0.5, 1].map((t) => world.ground(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)));
    S.box(0, S.L, g + 4.7, g + 6.2, 0, 0.55, stone); S.box(0, S.L, g + 8.7, g + 9.5, 0, 0.5, stone); S.box(0, S.L, g - 0.5, g + 0.35, 0, 0.45, edge); S.face(0, S.L, g + 9.5, g + 11.9, 0.05, '#c9bda9');
    for (let i = 0; i <= n; i++) { const a = Math.min(S.L - 0.5, Math.max(0.5, i * w)); S.box(a - 0.5, a + 0.5, g, g + 8.7, 0, 0.42, i % 2 ? stone : '#d4c7b1'); }
    for (let i = 0; i < n; i++) for (const [y0, y1] of [[g + 0.35, g + 4.7], [g + 6.2, g + 8.7]]) { S.face(i * w + 0.5, (i + 1) * w - 0.5, y0, y1, 0.12, '#1e7f5c'); const a0 = i * w + 0.55, a1 = (i + 1) * w - 0.55; for (let r = 0, y = y0 + 0.14; y < y1 - 0.1; y += 0.26, r++) for (let a = a0 + 0.13 + (r % 2) * 0.13; a < a1 - 0.08; a += 0.26) S.face(a - 0.085, a + 0.085, y - 0.085, y + 0.085, 0.135, ['#43b98a', '#2f9f76', '#62cfa0'][(r * 5 + Math.round(a * 9)) % 3]); for (const y of [y0 + 1.2, y0 + 2.4, y0 + 3.4]) if (y < y1) S.box(i * w + 0.5, (i + 1) * w - 0.5, y - 0.03, y + 0.03, 0.12, 0.2, '#3a4340'); }
    if (!k) { sign(S, 'park CASINÒ & HOTEL', '#eef0ec', S.L * 0.3, g + 4.95, 15, 1.35, 0.62); S.box(28.6, 31.4, g + 3.1, g + 3.35, 0.4, 2.6, '#6a5642'); S.face(29, 31, g, g + 3.1, 0.44, '#20292a'); }
  }
}

export class Landmarks {
  readonly group = new THREE.Group();
  /** Generic buildings that are replaced here. Their walls still stop the visitor. */
  readonly skip = new Set<number>();
  private spots: { mesh: THREE.Mesh; x: number; z: number; r: number; far: number }[] = [];
  private jets: THREE.Points | null = null;
  constructor(city: City, world: World, wall: THREE.Material, shadows: boolean, view: number, night: { value: number }) {
    const at = city.buildings.map((b) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); } return [(x0 + x1) / 20, (z0 + z1) / 20]; });
    /** Leaves out every scanned building whose middle is near one of these points. */
    const drop = (...p: [number, number, number?][]) => { for (const [x, z, r = 4] of p) at.forEach(([a, c], i) => { if (Math.hypot(a - x, c - z) < r) this.skip.add(i); }); };
    const words: { text: string; color: string; q: number[][] }[] = [], sign: Sign = (s, text, color, a, y, w, h, d) => { const k = s.flips ? -w / 2 : w / 2; words.push({ text, color, q: [s.p(a - k, y, d), s.p(a + k, y, d), s.p(a + k, y + h, d), s.p(a - k, y + h, d)] }); };
    const jets: number[][] = [];
    const add = (x: number, z: number, r: number, make: (b: Builder) => void, far = view) => { const b = new Builder(); make(b); const mesh = new THREE.Mesh(b.geometry(), wall); mesh.castShadow = mesh.receiveShadow = shadows; this.spots.push({ mesh, x, z, r, far }); this.group.add(mesh); };
    drop([51.8, -111.2]); add(52, -111, 50, (b) => townHall(b, 46.9));
    drop([121.4, -23], [134, -27.3], [109.8, -70.9], [166, -36, 6]); add(120, -25, 40, (b) => { theatre(b, sign); walkway(b, 49.35); });
    drop([151.5, -96.8, 6], [129.5, -91]); add(150, -95, 45, (b) => library(b, 48.3, sign));
    drop([-12.3, 14.3]); add(-12, 14, 20, (b) => skyscraper(b, 48)); drop([42.5, 35.5]); add(42, 35, 30, (b) => bank(b, 48.2));
    drop([-125.75, -183.2, 2], [-142.1, -162.1, 2], [-76.4, -168.45, 2], [-96.55, -182.95, 2], [-95.8, -70.6], [-68.1, -144.2], [-131, -114.6], [-127.3, -71.6], [-139, -33.7], [-134, -52]); add(-105, -80, 80, (b) => square(b, world, sign, jets));
    drop([-182.5, -10.5], [-195.3, -11.3]); add(-185, -10, 45, (b) => eda(b, world, sign));
    drop([69.3, -302.5], [67.2, -293.8], [105.3, -259.2], [92.4, -262.5], [55.7, -304.3]); add(90, -280, 80, (b) => perla(b, sign));
    drop([-1641.5, 1233], [-1667, 1283, 5], [-1635, 1226, 5], [-1638, 1318, 5], [-1646, 1296, 7], [-1643, 1292, 7]); add(-1640, 1280, 90, (b) => castle(b, world));
    drop([-546, -148.2]); /* drawn in rooms.ts */ add(-310, 190, 70, (b) => park(b, world, sign));
    drop([-1034.3, 92.8], [-1033.9, 93.5], [-1021.5, 84.8]); add(-1034, 93, 70, (b) => station(b, world, sign));
    drop([-978.3, 638.2], [-972.4, 647.5]); add(-978, 640, 25, (b) => kostanjevica(b, world)); drop([131.5, -1824.8]); add(131, -1825, 25, (b) => solkan(b, world));
    drop([-762.5, 911.4], [-768, 902.4]); add(-762, 911, 20, (b) => rafut(b, world)); add(-74, -30, 12, (b) => monuments(b, world)); this.spots.at(-1)!.r = 1200;
    // Gorizia and Šempeter
    const x: G.Extra = { jets, pools: [{ p: [[-2.6, -3.5], [2.6, -3.5], [2.6, 3.5], [-2.6, 3.5]].map(([a, c]): P2 => [-106.3 + a * 0.968 - c * 0.25, -122 + a * 0.25 + c * 0.968]), y: world.ground(-106.3, -122) + 0.05, deep: 0.05, square: true, tint: [0.3, 0.33, 0.33] }] }, near = view > 3000 ? 700 : 260;
    drop([-1887, 1142]); add(-1887, 1142, 45, (b) => G.ignazio(b, world)); add(-1845, 1175, 90, (b) => G.vittoria(b, world, x, sign), near);
    drop([-1898, 1513], [-1873, 1510], [-1872, 1501]); add(-1898, 1513, 50, (b) => G.duomo(b, world, x));
    drop([-1780, 1638, 5]); add(-1781, 1615, 45, (b) => G.antonio(b, world, x), near * 2);
    drop([-1717, 2021], [-1706, 2021]); add(-1720, 2010, 50, (b) => G.rocco(b, world));
    drop([-1768, 759], [-1771, 754]); add(-1765, 762, 25, (b) => G.synagogue(b, world));
    drop([-2626, 1423], [-2641, 1401]); add(-2626, 1423, 45, (b) => G.cuore(b, world));
    drop([-2083, 1603]); add(-2083, 1603, 35, (b) => G.municipio(b, world, sign)); drop([-1672.8, 755.2]); add(-1672, 755, 45, (b) => G.attems(b, world, x));
    drop([-2180, 1833], [-2142, 1543], [-1824, 829], [-3558, 3669]); add(-2180, 1833, 2400, (b) => G.smallChurches(b, world));
    drop([-3269, 2514, 5]); add(-3270, 2514, 70, (b) => G.centrale(b, world, sign)); add(-2150, 1600, 900, (b) => G.corners(b, world, x, sign), near * 2);
    drop([-683, 2878], [-682, 2879]); add(-695, 2877, 50, (b) => G.sempeter(b, world, x)); drop([-648, 2788]); add(-648, 2788, 30, (b) => G.coronini(b, world)); drop([-1098, 4954, 5], [-1110, 4962]); add(-1098, 4954, 25, (b) => G.vrtojba(b, world));
    for (let i = 0; i < city.props.fountain.length; i += 3) { const cx = city.props.fountain[i] / 10, cz = city.props.fountain[i + 1] / 10, y = world.ground(cx, cz), round = (r: number) => Array.from({ length: 28 }, (_, k): P2 => [cx + Math.cos(k * 0.2244) * r, cz + Math.sin(k * 0.2244) * r]); x.pools.push({ p: round(2.32), y: y + 0.515 }, { p: round(0.72), y: y + 1.46 }); jets.push([cx, y + 1.45, cz, 0.6, 0, 0]); for (let k = 0; k < 6; k++) jets.push([cx + Math.cos(k * 1.047) * 0.8, y + 1.46, cz + Math.sin(k * 1.047) * 0.8, 0.1, Math.cos(k * 1.047) * 0.4, Math.sin(k * 1.047) * 0.4]); }
    this.group.add(this.basins(x.pools, jets)); this.group.add(this.letters(words, night)); this.jets = this.water(jets); this.group.add(this.jets);
  }
  /** All names in one picture on one mesh. Bright at night. */
  private letters(w: { text: string; color: string; q: number[][] }[], night: { value: number }) {
    const H = 64, W = 1024, cv = document.createElement('canvas'), N = Math.max(1, w.length); cv.width = W; cv.height = H * N; const g = cv.getContext('2d')!, pos: number[] = [], uv: number[] = [];
    g.font = "700 50px 'Familjen Grotesk Variable', 'Segoe UI', Arial, sans-serif"; g.textBaseline = 'middle';
    w.forEach((s, i) => { const k = Math.min(W - 8, g.measureText(s.text).width); g.fillStyle = s.color; g.fillText(s.text, 4, H * (i + 0.54), W - 8); const u = (k + 8) / W, v0 = 1 - (i + 1) / N, v1 = 1 - i / N, t = [[0, v0], [u, v0], [u, v1], [0, v1]]; for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...s.q[j]); uv.push(...t[j]); } });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, emissiveMap: t, emissive: '#fff', emissiveIntensity: 0 }), mesh = new THREE.Mesh(geo, m); mesh.onBeforeRender = () => { m.emissiveIntensity = night.value * 1.6; };
    return mesh;
  }
  /** Living water in every basin. */
  private basins(pools: G.Extra['pools'], jets: number[][]) {
    const g = new THREE.Group(), U = new THREE.Vector3(1, 0, 0), N = new THREE.Vector3(0, 0, 1);
    for (const q of pools) {
      const X = q.p.map((p) => p[0]), Z = q.p.map((p) => p[1]), cx = (Math.min(...X) + Math.max(...X)) / 2, cz = (Math.min(...Z) + Math.max(...Z)) / 2, r = Math.max(...q.p.map((p) => Math.hypot(p[0] - cx, p[1] - cz))), deep = q.deep ?? Math.min(0.55, r * 0.22);
      const drops = jets.flatMap(([x, y, z, h, dx = 0, dz = 0]): [number, number, number, number][] => { const a = x + dx - cx, d = z + dz - cz; return Math.hypot(a, d) < r && y + h > q.y && y - q.y < 6 ? [[a, d, 0.16 + h * 0.12, 0.009 + h * 0.005]] : []; }).slice(0, 7);
      g.add(pond({ a0: -r, a1: r, d0: -r, d1: r, round: !q.square, deep, tint: q.tint ?? [0.5, 0.62, 0.6], stone: true, outline: q.p.map((p): [number, number] => [p[0] - cx, p[1] - cz]), drops, jets: drops.slice(0, 6).map(([a, d]) => [a, d, 0.24]) }, (a, d) => [cx + a, q.y, cz + d], U, N, 130));
    }
    return g;
  }
  private water(j: number[][]) {
    const pos: number[] = [], up: number[] = [], dir: number[] = []; for (const [x, y, z, h, dx = 0, dz = 0] of j) for (let i = 0; i < 90; i++) { pos.push(x, y, z); up.push(i / 90, h, rnd(i, x)); dir.push(dx, dz); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('up', new THREE.Float32BufferAttribute(up, 3)); g.setAttribute('dir', new THREE.Float32BufferAttribute(dir, 2));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { time: { value: 0 } }, vertexShader: 'attribute vec3 up; attribute vec2 dir; uniform float time; varying float vA; void main(){ float t = fract(up.x + time * 1.1); vec3 p = position; p.y += up.y * 4. * t * (1. - t); p.xz += (fract(vec2(up.z * 7.1, up.z * 13.3)) - .5) * (.1 + .3 * t * t); float throwing = step(.001, dot(dir, dir)); p.xz += dir * t; p.y -= throwing * t * t * 1.1; vA = (1. - t * .6) * step(distance(p, cameraPosition), 110.); vec4 v = modelViewMatrix * vec4(p, 1.); gl_PointSize = (14. + 26. * fract(up.z * 29.7) * fract(up.z * 29.7)) / max(.5, -v.z) + 1.; gl_Position = projectionMatrix * v; }', fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - .5); if (r > .5) discard; gl_FragColor = vec4(vec3(.86, .92, .95), vA * .5 * smoothstep(.5, .1, r)); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
    const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
  }
  update(x: number, z: number, time: number) {
    for (const s of this.spots) s.mesh.visible = Math.hypot(s.x - x, s.z - z) - s.r < s.far;
    if (this.jets) { (this.jets.material as THREE.ShaderMaterial).uniforms.time.value = time; }
  }
}
