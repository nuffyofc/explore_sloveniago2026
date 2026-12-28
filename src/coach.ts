import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Builder, LAYER } from './facades';

/** Inside of the railcar. Same measures as the shell: x across, y above the rail, cab towards -z. */
export const FLOOR = 0.68, CEIL = 2.96, WALL = 1.35, SILL = 1.62, HEAD = 2.72;
export interface Plan { h: number; cab: boolean; power: boolean; from: number; to: number; doors: number[]; bays: number[] }
/** Where doors and seat bays stand in each kind of coach. */
export function plan(L: number, cab: boolean, power: boolean): Plan {
  const h = L / 2, from = cab ? -h + 2.75 : -h, doors = power ? [] : [cab ? -h + 6.4 : -1.2, h - 4.2], bays: number[] = [];
  if (!power) { const cuts = [from + 0.12, ...doors.flatMap((d) => [d - 0.86, d + 0.86]), h - 0.12]; for (let i = 0; i < cuts.length; i += 2) { const l = cuts[i + 1] - cuts[i], n = Math.floor(l / 1.84); for (let k = 0; k < n; k++) bays.push(cuts[i] + (l * (k + 0.5)) / n); } }
  return { h, cab, power, from, to: h, doors, bays };
}
/** x of the seats, window first. */
export const SEATS = [1.08, 0.62], ROW = 0.6;
const GLOW = new THREE.Color(4, 4, 4) as unknown as string, PANEL = '#e4e7e6', LOW = '#c9d0d1', DARK = '#33393c', STEEL = '#c3c9cb', YELLOW = '#f0b41c', FLOORC = '#6d7780', BLUE = '#1f6fae';

export function cabin(p: Plan) {
  const b = new Builder(), { h } = p, q = (a: number[], c: number[], d: number[], e: number[], n: number[], col: string) => b.quad(a, c, d, e, n, 1, 1, LAYER.plain, col), W = p.power ? 0.46 : WALL;
  const z0 = p.cab ? -h + 0.7 : -h - 0.26, z1 = h + 0.26, side = (s: number, a: number, c: number, y0: number, y1: number, x: number, col: string) => { if (c - a > 0.01) q([s * x, y0, a], [s * x, y0, c], [s * x, y1, c], [s * x, y1, a], [-s, 0, 0], col); };
  // floor with a darker aisle, ceiling with two strips of light and an air duct
  q([-W, FLOOR, z0], [W, FLOOR, z0], [W, FLOOR, z1], [-W, FLOOR, z1], [0, 1, 0], FLOORC); if (!p.power) q([-0.3, FLOOR + 0.004, p.from], [0.3, FLOOR + 0.004, p.from], [0.3, FLOOR + 0.004, z1], [-0.3, FLOOR + 0.004, z1], [0, 1, 0], '#59626a'); q([-W, CEIL, z0], [W, CEIL, z0], [W, CEIL, z1], [-W, CEIL, z1], [0, -1, 0], '#f0f1ee');
  for (const s of p.power ? [0] : [-0.52, 0.52]) q([s - 0.05, CEIL - 0.006, p.from + 0.1], [s + 0.05, CEIL - 0.006, p.from + 0.1], [s + 0.05, CEIL - 0.006, h - 0.1], [s - 0.05, CEIL - 0.006, h - 0.1], [0, -1, 0], GLOW); if (!p.power) b.box(0, CEIL - 0.05, (p.from + h) / 2, 0.16, CEIL, (h - p.from) / 2 - 0.2, 0, '#d9dddc');
  if (p.power) { // corridor past the engines
    for (const s of [-1, 1]) { side(s, z0, z1, FLOOR, CEIL, W, '#b9c0c2'); for (let z = -h + 0.6; z < h - 0.4; z += 1.1) { side(s, z, z + 0.02, FLOOR + 0.1, CEIL - 0.1, W - 0.004, '#8b9497'); } side(s, -h + 0.3, h - 0.3, 1.62, 1.66, W - 0.04, YELLOW); side(s, 0.2, 0.7, 1.9, 2.25, W - 0.006, YELLOW); } return b.geometry();
  }
  for (const s of [-1, 1]) {
    const cut = [p.from, ...p.doors.flatMap((d) => [d - 0.75, d + 0.75]), h]; for (let i = 0; i < cut.length; i += 2) { const a = cut[i], c = cut[i + 1]; side(s, a, c, FLOOR, 1.05, WALL, LOW); side(s, a, c, 1.05, SILL, WALL, PANEL); side(s, a, c, HEAD, CEIL, WALL, PANEL); q([s * WALL, SILL, a], [s * WALL, SILL, c], [s * 1.42, SILL, c], [s * 1.42, SILL, a], [0, 1, 0], '#aab2b4'); b.box(s * (WALL - 0.05), FLOOR, (a + c) / 2, 0.05, FLOOR + 0.16, (c - a) / 2, 0, DARK); }
    for (const z of [...pillars(p), p.from, h]) b.box(s * (WALL + 0.02), SILL, z, 0.05, HEAD, 0.06, 0, PANEL); side(s, z0, p.from, FLOOR, CEIL, WALL, '#4a5256'); side(s, h, z1, FLOOR, CEIL, WALL, DARK);
    // racks over the windows, coat hooks
    for (const c of p.bays) { for (const x of [0.98, 1.1, 1.22]) b.box(s * x, 2.5, c, 0.012, 2.524, 0.86, 0, STEEL); for (const e of [-0.84, 0.84]) b.box(s * 1.16, 2.49, c + e, 0.19, 2.53, 0.014, 0, STEEL); b.box(s * (WALL - 0.03), 2.2, c, 0.02, 2.28, 0.02, 0, STEEL); }
    for (const d of p.doors) { side(s, d - 0.75, d + 0.75, 2.9, CEIL, WALL, PANEL); b.box(s * (WALL - 0.02), 2.74, d, 0.07, 2.9, 0.74, 0, '#d3d8d8'); b.box(s * (WALL - 0.1), 2.8, d, 0.006, 2.85, 0.4, 0, GLOW); for (const e of [-0.84, 0.84]) { post(b, s * 1.02, d + e * 0.98, FLOOR, CEIL); b.box(s * 1.18, FLOOR, d + e, 0.16, 2.0, 0.018, 0, '#8fa5ad'); } q([s * 0.95, FLOOR + 0.006, d - 0.74], [s * 1.34, FLOOR + 0.006, d - 0.74], [s * 1.34, FLOOR + 0.006, d + 0.74], [s * 0.95, FLOOR + 0.006, d + 0.74], [0, 1, 0], YELLOW); }
    // little tables under the windows and a bin
    for (const c of p.bays) { b.box(s * 1.17, 1.38, c, 0.17, 1.41, 0.24, 0, '#d8cbb0'); b.box(s * 1.3, 1.1, c, 0.04, 1.38, 0.04, 0, STEEL); }
  }
  for (const d of p.doors) post(b, 0, d, FLOOR, CEIL);
  // end wall with an open passage, and the rubber bellows
  for (const z of p.cab ? [h] : [-h, h]) { for (const s of [-1, 1]) { b.box(s * 0.92, FLOOR, z, 0.44, CEIL, 0.05, 0, '#d6dbdb'); b.box(s * 0.49, FLOOR, z, 0.02, 2.75, 0.07, 0, BLUE); } b.box(0, 2.75, z, 0.5, CEIL, 0.05, 0, '#d6dbdb'); }
  if (p.cab) cab(b, p); return b.geometry();
}
function post(b: Builder, x: number, z: number, y0: number, y1: number) { for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283, c = ((i + 1) / 7) * 6.283, r = 0.018; b.quad([x + Math.cos(a) * r, y0, z + Math.sin(a) * r], [x + Math.cos(c) * r, y0, z + Math.sin(c) * r], [x + Math.cos(c) * r, y1, z + Math.sin(c) * r], [x + Math.cos(a) * r, y1, z + Math.sin(a) * r], [Math.cos((a + c) / 2), 0, Math.sin((a + c) / 2)], 1, 1, LAYER.plain, YELLOW); } }
/** Posts between the windows. */
export function pillars(p: Plan) { const l: number[] = []; for (const c of p.bays) for (const e of [-0.92, 0.92]) if (!l.some((z) => Math.abs(z - c - e) < 0.3)) l.push(c + e); return l; }
/** Driver's place: desk with screens and levers, seat in the middle, glass door behind. */
function cab(b: Builder, p: Plan) {
  const z = -p.h, K = '#23282b', G = '#444c50'; for (const s of [-1, 1]) { b.box(s * 0.9, FLOOR, p.from, 0.46, CEIL, 0.04, 0, '#d6dbdb'); b.box(s * 1.05, FLOOR, z + 1.25, 0.3, 1.42, 0.62, 0, G); } b.box(0, 2.72, p.from, 0.46, CEIL, 0.04, 0, '#d6dbdb');
  b.quad([-1.3, 1.3, z + 1.62], [1.3, 1.3, z + 1.62], [1.25, 1.5, z + 1.02], [-1.25, 1.5, z + 1.02], [0, 1, 0.3], 1, 1, LAYER.plain, K); b.quad([-1.3, 1.1, z + 1.62], [1.3, 1.1, z + 1.62], [1.3, 1.3, z + 1.62], [-1.3, 1.3, z + 1.62], [0, 0, 1], 1, 1, LAYER.plain, G); b.quad([-1.3, FLOOR, z + 1.05], [1.3, FLOOR, z + 1.05], [1.3, 1.3, z + 1.05], [-1.3, 1.3, z + 1.05], [0, 0, 1], 1, 1, LAYER.plain, K); b.quad([-1.25, 1.5, z + 1.02], [1.25, 1.5, z + 1.02], [1.1, 1.56, z + 0.55], [-1.1, 1.56, z + 0.55], [0, 1, 0], 1, 1, LAYER.plain, K);
  for (const [x, c] of [[-0.42, '#1b5e8c'], [0.42, '#1d6b4b']] as const) { b.box(x, 1.44, z + 1.1, 0.19, 1.7, 0.02, 0, '#0c0f11'); b.quad([x - 0.17, 1.47, z + 1.125], [x + 0.17, 1.47, z + 1.125], [x + 0.17, 1.68, z + 1.125], [x - 0.17, 1.68, z + 1.125], [0, 0, 1], 1, 1, LAYER.plain, c); for (let i = 0; i < 4; i++) b.quad([x - 0.14, 1.5 + i * 0.042, z + 1.128], [x - 0.02 + ((i * 7) % 4) * 0.035, 1.5 + i * 0.042, z + 1.128], [x - 0.02 + ((i * 7) % 4) * 0.035, 1.515 + i * 0.042, z + 1.128], [x - 0.14, 1.515 + i * 0.042, z + 1.128], [0, 0, 1], 1, 1, LAYER.plain, '#e8f2f4'); }
  b.box(-0.62, 1.36, z + 1.48, 0.02, 1.56, 0.02, 0, STEEL); b.box(-0.62, 1.55, z + 1.48, 0.06, 1.6, 0.035, 0, '#111'); b.box(0.62, 1.36, z + 1.48, 0.02, 1.52, 0.02, 0, STEEL); b.box(0.62, 1.51, z + 1.48, 0.045, 1.56, 0.045, 0, '#c3222a'); for (let i = 0; i < 9; i++) b.box(-0.2 + i * 0.05, 1.35, z + 1.5, 0.014, 1.372, 0.014, 0, ['#e33', '#3c3', '#fa0', '#39f'][i % 4]);
  // slim posts of the windscreen, sun blind
  for (const s of [-1, 1]) b.quad([s * 1.14, 1.5, z + 0.32], [s * 1.2, 1.5, z + 0.42], [s * 1.1, 3.1, z + 1.1], [s * 1.02, 3.1, z + 1.02], [-s, 0, 1], 1, 1, LAYER.plain, K); b.quad([-1.05, 2.72, z + 1.1], [1.05, 2.72, z + 1.1], [1.05, CEIL, z + 1.25], [-1.05, CEIL, z + 1.25], [0, -0.3, 1], 1, 1, LAYER.plain, K);
}
/** One seat, back towards +z, looking to -z. */
export function seat(rich: boolean) {
  const S = rich ? 3 : 1, set: THREE.BufferGeometry[] = [], add = (w: number, y: number, d: number, r: number, x: number, cy: number, z: number, tilt: number, c: string) => { const g = new RoundedBoxGeometry(w, y, d, S, Math.min(r, w / 2.01, y / 2.01, d / 2.01)).rotateX(tilt).translate(x, cy, z).toNonIndexed(), n = g.getAttribute('position').count, k = new THREE.Color(c), col = new Float32Array(n * 3), wall = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(col, i * 3); g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('wall', new THREE.BufferAttribute(wall, 3)); set.push(g); };
  add(0.43, 0.11, 0.44, 0.045, 0, 0.42, -0.02, 0.05, '#23619b'); add(0.43, 0.62, 0.09, 0.045, 0, 0.77, 0.225, 0.13, '#23619b'); add(0.3, 0.4, 0.03, 0.02, 0, 0.77, 0.178, 0.13, '#2f7dbd'); add(0.33, 0.19, 0.1, 0.045, 0, 1.16, 0.262, 0.13, '#16202a'); add(0.42, 0.68, 0.03, 0.015, 0, 0.78, 0.285, 0.13, '#cfd5d6'); add(0.36, 0.04, 0.38, 0.015, 0, 0.345, 0, 0, '#9aa3a6'); add(0.06, 0.34, 0.2, 0.02, 0, 0.17, 0.02, 0, '#7e878a');
  for (const s of [-1, 1]) add(0.035, 0.03, 0.3, 0.012, s * 0.225, 0.64, 0.05, 0, '#20272b'); const g = mergeGeometries(set); return g;
}
/** Two sliding leaves of a door, pane left open. z runs from the middle to one side. */
export function leaf() {
  const b = new Builder(), c = '#0d87cb', x = 0.02; b.box(0, 0.7, 0.35, x, 1.62, 0.35, 0, c); b.box(0, 2.6, 0.35, x, 2.9, 0.35, 0, c); b.box(0, 1.62, 0.06, x, 2.6, 0.06, 0, c); b.box(0, 1.62, 0.64, x, 2.6, 0.06, 0, c); b.box(0, 0.7, 0.012, x + 0.006, 2.9, 0.012, 0, '#1a1f22'); return b.geometry();
}
