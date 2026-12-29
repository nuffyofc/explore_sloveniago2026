import * as THREE from 'three';
import type { City } from './data';
import { Builder, LAYER } from './facades';
import { GLSL, LIT, propMaterial, shared, VERT } from './materials';
import { tube } from './props';
import { env } from './sky';
import type { World } from './world';

/** One 256 m square of public/data/streets.json (made by pipeline/9_streets.py), lengths in metres from the corner of the square. */
export interface Plot {
  roads: { ring: number[]; runs: number[] }[][]; paths: { s: string; w: number; l: number[] }[]; walks: { s: string; rings: number[][] }[];
  islands: { s: string; ring: number[] }[]; marks: Record<string, number[][]>; zebras: { l: number[]; w: number; bars: boolean; bike: boolean }[]; signs: { k: string; x: number; z: number; h: number }[]; centres: { x: number; z: number; r: number; s: string; apron: number }[];
}
interface File { u: number; q: Record<string, { r?: string[][]; p?: [string, number, string][]; w?: Record<string, string[][]>; i?: [string, string][]; m?: Record<string, string[]>; z?: [string, number, number, number][]; s?: [string, number, number, number][]; c?: [number, number, number, string, number][] }> }

const AB = new Map([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'].map((c, i) => [c.charCodeAt(0), i]));
/** Text back to whole numbers: five bits a character, 32 = more follows, sign in the lowest bit. */
export function numbers(t: string) { const o: number[] = []; let v = 0, s = 0; for (let i = 0; i < t.length; i++) { const c = AB.get(t.charCodeAt(i))!; v |= (c & 31) << s; if (c & 32) s += 5; else { o.push(v & 1 ? -(v + 1) / 2 : v / 2); v = s = 0; } } return o; }
/** Steps back to places. */
export function line(t: string, u: number) { const q = numbers(t), o: number[] = []; let x = 0, z = 0; for (let i = 0; i < q.length; i += 2) { x += q[i]; z += q[i + 1]; o.push(x / u, z / u); } return o; }

let file: Promise<File | null> | null = null; const plots = new Map<number, Plot | null>();
const load = () => (file ??= fetch(`${import.meta.env.BASE_URL}data/streets.json`).then((r) => { if (!r.ok) throw new Error(`streets.json: ${r.status}`); return r.json() as Promise<File>; }).catch((e) => { console.error(e); file = null; return null; }));
export function unpack(f: File, k: number): Plot | null {
  const q = f.q[k]; if (!q) return null; const u = f.u, L = (t: string) => line(t, u);
  return {
    roads: (q.r ?? []).map((p) => { const o = []; for (let i = 0; i < p.length; i += 2) o.push({ ring: L(p[i]), runs: numbers(p[i + 1]) }); return o; }), paths: (q.p ?? []).map(([s, w, l]) => ({ s, w: w / 10, l: line(l, 10) })), walks: Object.entries(q.w ?? {}).flatMap(([s, l]) => l.map((p) => ({ s, rings: p.map(L) }))),
    islands: (q.i ?? []).map(([s, r]) => ({ s, ring: L(r) })), marks: Object.fromEntries(Object.entries(q.m ?? {}).map(([k, l]) => [k, l.map(L)])), zebras: (q.z ?? []).map(([l, w, b, c]) => ({ l: L(l), w: w / 10, bars: !!b, bike: !!c })),
    signs: (q.s ?? []).map(([k, x, z, h]) => ({ k, x: x / u, z: z / u, h })), centres: (q.c ?? []).map(([x, z, r, s, a]) => ({ x: x / u, z: z / u, r: r / u, s, apron: a / u })),
  };
}
/** The streets of one square, or null where there are none. */
export async function plot(k: number) { let p = plots.get(k); if (p === undefined) { const f = await load(); if (!f) return null; p = unpack(f, k); plots.set(k, p); if (plots.size > 80) plots.delete(plots.keys().next().value!); } return p; }

export const KERB = { up: 0.1, wide: 0.17, ramp: 0.65 };
/** Cuts a line where it crosses the edges of the ground triangles, so that what stands on it follows the ground exactly. */
export function drape(ax: number, az: number, bx: number, bz: number, step: number) {
  const t = [0, 1], cut = (a: number, b: number) => { const lo = Math.min(a, b) / step, hi = Math.max(a, b) / step; for (let k = Math.floor(lo) + 1; k < hi; k++) t.push((k * step - a) / (b - a)); };
  cut(ax, bx); cut(az, bz); cut(ax + az, bx + bz); return t.sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 1e-4);
}

/** Yellow boards at the main junctions: place, way the driver looks, lines (< left, > right, ^ straight on). */
const BOARDS: [number, number, number, string[]][] = [];
const CELL = 128, SHEET = 1024, KINDS = ['stop', 'give', 'round', 'cross'];

/** Kerb stones, planted roundabouts, signs and signals near the visitor. Kerbs use the ground's own material, so paint, rain and snow run over them. */
export class Streets {
  readonly group = new THREE.Group();
  private at = new Map<number, { kerbs?: THREE.Mesh; signs?: THREE.Mesh; still?: THREE.Mesh; ground: THREE.Mesh }>(); private busy = new Set<number>();
  private propMat = propMaterial(0.75); private signMat: THREE.MeshStandardMaterial | null = null; private amber = new THREE.MeshBasicMaterial({ color: '#ffa322' }); private lamps = new Map<number, THREE.Mesh>();
  constructor(private city: City, private world: World, private phone: boolean) { load(); }

  /** Call every frame with the ground meshes that exist. */
  update(x: number, z: number, ground: (k: number) => THREE.Mesh | undefined) {
    const c = this.city, R = this.phone ? 70 : 170, on = Math.floor(env.time.value * 1.4) % 2 === 0; this.amber.color.set(on ? '#ffa322' : '#2a1a06');
    for (const [k, o] of this.at) { const d = this.far(k, x, z); if (d > R + 90 || ground(k) !== o.ground) this.drop(k); }
    if (this.busy.size) return; let best = -1, near = R;
    for (let i = Math.max(0, Math.floor((x - R - c.x0) / c.chunk)); i <= Math.min(c.nx - 1, Math.floor((x + R - c.x0) / c.chunk)); i++) for (let j = Math.max(0, Math.floor((z - R - c.z0) / c.chunk)); j <= Math.min(c.nz - 1, Math.floor((z + R - c.z0) / c.chunk)); j++) { const k = j * c.nx + i, g = ground(k); if (this.at.has(k) || !g || !g.visible) continue; const d = this.far(k, x, z); if (d < near) { near = d; best = k; } }
    if (best >= 0) this.add(best, ground(best)!);
  }
  private far(k: number, x: number, z: number) { const c = this.city, x0 = c.x0 + (k % c.nx) * c.chunk, z0 = c.z0 + Math.floor(k / c.nx) * c.chunk; return Math.hypot(Math.max(x0 - x, 0, x - x0 - c.chunk), Math.max(z0 - z, 0, z - z0 - c.chunk)); }
  private async add(k: number, ground: THREE.Mesh) {
    this.busy.add(k); const p = await plot(k); this.busy.delete(k); const o: { kerbs?: THREE.Mesh; signs?: THREE.Mesh; still?: THREE.Mesh; ground: THREE.Mesh } = { ground }; this.at.set(k, o); if (!p) return;
    const put = (g: THREE.BufferGeometry | null, m: THREE.Material | THREE.Material[], cast = false) => { if (!g) return undefined; const q = new THREE.Mesh(g, m); q.receiveShadow = !this.phone; q.castShadow = cast && !this.phone; this.group.add(q); return q; };
    o.kerbs = put(this.kerbs(k, p), ground.material); const s = this.signs(k, p); o.still = put(s.still, this.propMat, true); if (s.faces) o.signs = put(s.faces, (this.signMat ??= signMaterial())); const l = put(s.lamps, this.amber); if (l) this.lamps.set(k, l);
  }
  private drop(k: number) { const o = this.at.get(k); if (!o) return; for (const m of [o.kerbs, o.signs, o.still, this.lamps.get(k)]) if (m) { this.group.remove(m); m.geometry.dispose(); } this.lamps.delete(k); this.at.delete(k); }

  /** Raised stones: face to the road, top, and a soft fall to the ground behind, so that nobody's feet sink. */
  private kerbs(k: number, p: Plot) {
    const c = this.city, x0 = c.x0 + (k % c.nx) * c.chunk, z0 = c.z0 + Math.floor(k / c.nx) * c.chunk, w = this.world, S = c.chunk, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
    const vert = (x: number, y: number, z: number, n: number[], u = x, v = z) => { pos.push(x0 + x, y, z0 + z); nor.push(...n); uv.push(u / S, 1 - v / S); return pos.length / 3 - 1; }, G = (x: number, z: number) => w.terrain(x0 + x, z0 + z);
    for (const poly of p.roads) for (const { ring, runs } of poly) {
      const n = ring.length / 2; let i = 0;
      for (let q = 0; q < runs.length; q += 2) {
        const len = runs[q + 1], from = i; i += len; if (runs[q] !== 1) continue;
        const whole = len >= n, P: number[][] = []; for (let t = 0; t <= len; t++) { const a = ((from + t) % n) * 2; P.push([ring[a], ring[a + 1]]); }
        const N = P.slice(1).map((b, t) => { const a = P[t], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, l]; }), D = [0]; N.forEach((m) => D.push(D[D.length - 1] + m[2])); const L = D[len];
        const miter = (t: number) => { const a = N[t - 1] ?? (whole ? N[len - 1] : N[t]), b = N[t] ?? (whole ? N[0] : N[t - 1]), x = a[0] + b[0], z = a[1] + b[1], l = Math.hypot(x, z); if (l < 0.5) return [b[0], b[1]]; const s = Math.min(1.6, 2 / l); return [(x / l) * s, (z / l) * s]; };
        let last: number[] | null = null, lastIn = false;
        for (let t = 0; t < len; t++) {
          const [ax, az] = P[t], [bx, bz] = P[t + 1], ma = miter(t), mb = miter(t + 1), cuts = drape(ax + x0, az + z0, bx + x0, bz + z0, c.step); if (!whole) { for (const s of [0.5, L - 0.5]) { const f = (s - D[t]) / N[t][2]; if (f > 0.02 && f < 0.98) cuts.push(f); } cuts.sort((a, b) => a - b); }
          cuts.forEach((f, e) => {
            if (e === 0 && last && t) return; // shared with the edge before
            const x = ax + (bx - ax) * f, z = az + (bz - az) * f, mx = ma[0] + (mb[0] - ma[0]) * f, mz = ma[1] + (mb[1] - ma[1]) * f, s = D[t] + N[t][2] * f, up = whole ? 1 : Math.min(1, Math.min(s, L - s) / 0.5), y = G(x, z), h = KERB.up * up;
            const wx = x + mx * KERB.wide, wz = z + mz * KERB.wide, rx = x + mx * (KERB.wide + KERB.ramp), rz = z + mz * (KERB.wide + KERB.ramp), hx = x + mx * 0.09, hz = z + mz * 0.09, inside = x >= -0.001 && x <= S + 0.001 && z >= -0.001 && z <= S + 0.001, tip = h / KERB.ramp;
            const now = [vert(x, y - 0.05, z, [-mx, 0.15, -mz], hx, hz), vert(x + mx * 0.015, y + h, z + mz * 0.015, [-mx, 0.35, -mz], hx, hz), vert(x + mx * 0.03, y + h + 0.004, z + mz * 0.03, [0, 1, 0], hx, hz), vert(wx, G(wx, wz) + h, wz, [0, 1, 0], x + mx * 0.12, z + mz * 0.12), vert(wx, G(wx, wz) + h, wz, [mx * tip, 1, mz * tip]), vert(rx, G(rx, rz) - 0.025, rz, [mx * tip, 1, mz * tip])];
            if (last && lastIn && inside) for (const [a, b] of [[0, 1], [2, 3], [4, 5]]) idx.push(last[a], now[a], last[b], last[b], now[a], now[b]);
            last = now; lastIn = inside;
          });
        }
      }
    }
    for (const o of p.centres) this.dome(o, vert, G, idx, this.phone ? 20 : 36);
    if (!idx.length) return null;
    // every triangle shows its face to the side its normals point to
    for (let i = 0; i < idx.length; i += 3) { const [a, b, d] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2]; if ((uy * vz - uz * vy) * nor[a] + (uz * vx - ux * vz) * nor[a + 1] + (ux * vy - uy * vx) * nor[a + 2] < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere(); return g;
  }
  /** The middle of a roundabout: a low mound. */
  private dome(o: Plot['centres'][0], vert: (x: number, y: number, z: number, n: number[]) => number, G: (x: number, z: number) => number, idx: number[], n: number) {
    const r0 = o.r - KERB.wide * 0.7; if (r0 < 0.8) return; const H = o.s === 'g' ? Math.min(0.75, 0.15 + r0 * 0.05) : 0.13, f = [1, 0.86, 0.66, 0.36, 0], y = (e: number) => 0.085 + (H - 0.085) * (1 - e * e); let last: number[] | null = null;
    for (const e of f) { const now: number[] = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a), x = o.x + u * r0 * e, z = o.z + v * r0 * e, s = (2 * (H - 0.085) * e) / r0; now.push(vert(x, Math.max(G(x, z), e < 1 ? G(o.x, o.z) - 0.2 : -1e9) + y(e), z, [u * s, 1, v * s])); } if (last) for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(last[i], last[j], now[i], now[i], last[j], now[j]); } last = now; }
  }

  /** Posts and plates. */
  private signs(k: number, p: Plot) {
    const c = this.city, x0 = c.x0 + (k % c.nx) * c.chunk, z0 = c.z0 + Math.floor(k / c.nx) * c.chunk, w = this.world, b = new Builder(), zinc = '#8f9698', pos: number[] = [], uv: number[] = [], nor: number[] = [], lp: number[] = [], seen: number[][] = [];
    const face = (x: number, y: number, z: number, h: number, hw: number, hh: number, u: number[], out: number, to: number[] = pos) => { const a = (h * Math.PI) / 180, sx = Math.cos(a), sz = Math.sin(a), nx = -Math.sin(a) * out, nz = Math.cos(a) * out, q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]; for (const [s, t] of out > 0 ? q : [q[0], q[2], q[1], q[3], q[5], q[4]]) { to.push(x + sx * s * hw + nx * 0.03, y + t * hh, z + sz * s * hw + nz * 0.03); if (to === pos) { nor.push(nx, 0, nz); uv.push(u[0] + ((s + 1) / 2) * u[2], u[1] + ((t + 1) / 2) * u[3]); } } };
    const cell = (i: number, back: number) => [(i * CELL + 1) / SHEET, 1 - ((back + 1) * CELL - 1) / SHEET, (CELL - 2) / SHEET, (CELL - 2) / SHEET];
    for (const s of p.signs) {
      const x = x0 + s.x, z = z0 + s.z, y = w.ground(x, z);
      if (s.k === 'bollard') { tube(b, x, z, y, y + 0.86, 0.055, '#5b6265', 8); tube(b, x, z, y + 0.66, y + 0.78, 0.058, '#e8e6df', 8); tube(b, x, z, y + 0.86, y + 0.91, 0.06, '#5b6265', 8, 0.03); continue; }
      if (s.k === 'light') { // no cars wait here, so the signals blink amber as they do outside the rush hours
        const a = (s.h * Math.PI) / 180; tube(b, x, z, y, y + 3.35, 0.06, zinc, 8); b.box(x, y + 2.42, z, 0.14, y + 3.3, 0.1, a, '#1d2123'); for (let i = 0; i < 3; i++) { const e = y + 2.58 + i * 0.28; if (i !== 1) face(x - Math.sin(a) * 0.075, e, z + Math.cos(a) * 0.075, s.h, 0.085, 0.085, cell(5, i ? 0 : 1), 1); else face(x - Math.sin(a) * 0.08, e, z + Math.cos(a) * 0.08, s.h, 0.08, 0.08, [], 1, lp); } continue;
      }
      const i = KINDS.indexOf(s.k); if (i < 0) continue; const twin = seen.find((q) => Math.hypot(q[0] - x, q[1] - z) < 0.9), up = twin ? 1.66 : 2.42; if (!twin) { seen.push([x, z]); tube(b, x, z, y, y + 2.78, 0.032, zinc, 6); }
      const hw = i === 1 ? 0.42 : 0.31, a = (s.h * Math.PI) / 180, fx = x - Math.sin(a) * 0.03, fz = z + Math.cos(a) * 0.03; face(fx, y + up, fz, s.h, hw, hw, cell(i, 0), 1); face(fx, y + up, fz, s.h, hw, hw, cell(i, 1), -1);
    }
    BOARDS.forEach(([x, z, h, lines], n) => {
      if (x < x0 || z < z0 || x >= x0 + c.chunk || z >= z0 + c.chunk) return; const y = w.ground(x, z), a = (h * Math.PI) / 180, W = 0.95, H = 0.17 * lines.length + 0.06; for (const e of [-0.6, 0.6]) tube(b, x + Math.cos(a) * e, z + Math.sin(a) * e, y, y + 2.1 + H * 2, 0.045, zinc, 7);
      b.box(x, y + 2.1, z, W + 0.02, y + 2.1 + H * 2 + 0.02, 0.015, a, '#8a9092'); face(x, y + 2.11 + H, z, h, W, H, [((n % 4) * 256) / SHEET, 1 - (256 + Math.floor(n / 4) * 128 + 34 * lines.length + 12) / SHEET, 190 / SHEET, (34 * lines.length + 12) / SHEET], 1);
    });
    // shrubs and flowers on the planted middles
    for (const o of p.centres) if (o.s === 'g' && o.r > 3.2) { const n = Math.min(this.phone ? 14 : 34, Math.floor(o.r * 5)), H = Math.min(0.75, 0.15 + o.r * 0.05); for (let i = 0; i < n; i++) { const r = Math.sqrt((i + 0.6) / n) * (o.r - 1), a = i * 2.39996, x = x0 + o.x + Math.cos(a) * r, z = z0 + o.z + Math.sin(a) * r, y = w.ground(x, z) + 0.085 + (H - 0.085) * (1 - (r / o.r) ** 2), t = Math.abs(Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1; bush(b, x, y, z, 0.32 + t * 0.38, t); } }
    const plain = (p: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeBoundingSphere(); return g; };
    let faces: THREE.BufferGeometry | null = null; if (pos.length) { faces = plain(pos); faces.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); faces.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
    return { still: b.pos.length ? b.geometry() : null, faces, lamps: lp.length ? plain(lp) : null };
  }
}

/** A low round shrub, some in flower. */
function bush(b: Builder, x: number, y: number, z: number, r: number, t: number) {
  const C = t > 0.8 ? '#a8433f' : t > 0.66 ? '#b9893f' : t > 0.3 ? '#4d6a34' : '#5f7a3e', P = (a: number, e: number) => [x + Math.cos(a) * Math.cos(e) * r, y - 0.06 + Math.sin(e) * r * 0.85, z + Math.sin(a) * Math.cos(e) * r], N = 6;
  for (let i = 0; i < N; i++) { const a = (i / N) * 6.2832, e = ((i + 1) / N) * 6.2832, m = (a + e) / 2; b.quad(P(a, 0), P(e, 0), P(e, 0.75), P(a, 0.75), [Math.cos(m) * 0.9, 0.45, Math.sin(m) * 0.9], 1, 1, LAYER.plain, C); b.tri(P(a, 0.75), P(e, 0.75), P(0, 1.57), [Math.cos(m) * 0.35, 0.93, Math.sin(m) * 0.35], [[0, 0], [0, 0], [0, 0]], LAYER.plain, C); }
}

/** All plates on one sheet: front in the first row, grey back in the second. */
function signMaterial() {
  const cv = document.createElement('canvas'); cv.width = cv.height = SHEET; const g = cv.getContext('2d')!, M = CELL / 2, poly = (n: number, r: number, t: number, x: number, y: number) => { g.beginPath(); for (let i = 0; i < n; i++) g.lineTo(x + Math.cos(t + (i / n) * 6.2832) * r, y + Math.sin(t + (i / n) * 6.2832) * r); g.closePath(); };
  KINDS.forEach((k, i) => [0, 1].forEach((back) => {
    const x = i * CELL + M, y = back * CELL + M, fill = (c: string) => { g.fillStyle = back ? '#8d9395' : c; g.fill(); };
    if (k === 'stop') { poly(8, 62, 0.3927, x, y); fill('#fff'); if (!back) { poly(8, 57, 0.3927, x, y); fill('#b8141c'); g.fillStyle = '#fff'; g.font = '700 38px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STOP', x, y + 2, 98); } }
    if (k === 'give') { poly(3, 70, 1.5708, x, y - 14); fill('#c0161d'); if (!back) { poly(3, 45, 1.5708, x, y - 14); fill('#f4f2ec'); } }
    if (k === 'round') { g.beginPath(); g.arc(x, y, 62, 0, 7); fill('#fff'); if (!back) { g.beginPath(); g.arc(x, y, 58, 0, 7); fill('#1557a5'); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 9; for (let j = 0; j < 3; j++) { const a = j * 2.0944 - 0.4; g.beginPath(); g.arc(x, y, 32, a, a - 1.25, true); g.stroke(); const e = a - 1.35; poly(3, 14, e - 1.5708, x + Math.cos(e) * 32, y + Math.sin(e) * 32); g.fill(); } } }
    if (k === 'cross') { g.beginPath(); g.rect(x - 60, y - 60, 120, 120); fill('#fff'); if (!back) { g.beginPath(); g.rect(x - 56, y - 56, 112, 112); fill('#1557a5'); poly(3, 54, -1.5708, x, y + 14); fill('#fff'); g.strokeStyle = '#111'; g.lineCap = 'round'; g.lineWidth = 7; g.beginPath(); g.arc(x + 1, y - 13, 3, 0, 7); g.moveTo(x, y - 2); g.lineTo(x - 2, y + 14); g.lineTo(x + 9, y + 30); g.moveTo(x - 2, y + 14); g.lineTo(x - 12, y + 30); g.moveTo(x - 11, y + 8); g.lineTo(x, y); g.lineTo(x + 11, y + 9); g.stroke(); g.lineWidth = 4; for (let j = -2; j < 3; j++) { g.beginPath(); g.moveTo(x + j * 13 - 3, y + 38); g.lineTo(x + j * 13 + 3, y + 33); g.stroke(); } } }
  }));
  for (const [r, c] of [[0, '#3a0d0d'], [1, '#0d2a16']] as const) { g.fillStyle = c; g.beginPath(); g.arc(5 * CELL + M, r * CELL + M, 58, 0, 7); g.fill(); }
  BOARDS.forEach(([, , , lines], n) => { const x = (n % 4) * 256, y = 256 + Math.floor(n / 4) * 128, H = 34 * lines.length + 12; g.fillStyle = '#111'; g.fillRect(x, y, 190, H); g.fillStyle = '#f5c21b'; g.fillRect(x + 3, y + 3, 184, H - 6); g.fillStyle = '#111'; g.font = '700 25px Arial, sans-serif'; g.textBaseline = 'middle'; lines.forEach((l, i) => { const d = l[0], t = l.slice(1).trim(), yy = y + 23 + i * 34, right = d === '>'; g.textAlign = right ? 'right' : 'left'; g.fillText(t, right ? x + 154 : x + 38, yy, 144); g.save(); g.translate(right ? x + 171 : x + 20, yy); g.rotate(d === '<' ? -1.5708 : right ? 1.5708 : 0); g.lineWidth = 4; g.strokeStyle = '#111'; g.beginPath(); g.moveTo(0, 11); g.lineTo(0, -9); g.moveTo(-8, -1); g.lineTo(0, -10); g.lineTo(8, -1); g.stroke(); g.restore(); }); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.45 });
  m.onBeforeCompile = (s) => { shared(s); s.vertexShader = VERT(s.vertexShader); s.fragmentShader = s.fragmentShader.replace('#include <common>', GLSL).replace('#include <emissivemap_fragment>', `${LIT}\ntotalEmissiveRadiance += diffuseColor.rgb * uNight * .1;`); }; m.customProgramCacheKey = () => 'sign'; return m;
}
