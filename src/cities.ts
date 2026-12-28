import type { City } from './data';

/** The three towns. Each has its own stone, plaster, roofs and cars. */
export const NG = 0, GO = 1, SE = 2;
let edge: number[] = [], z0 = 0; const STEP = 128;
/** Where the border runs, one x for every 128 m going south. */
export function readBorder(c: City) {
  if (edge.length) return edge; z0 = c.z0; const n = Math.ceil((c.nz * c.chunk) / STEP) + 1;
  for (let k = 0; k < n; k++) { const z = c.z0 + k * STEP; let x = NaN; for (const l of c.border) for (let i = 2; i < l.length; i += 2) { const az = l[i - 1] / 10, bz = l[i + 1] / 10; if (az <= z !== bz <= z) { const q = l[i - 2] / 10 + ((l[i] - l[i - 2]) / 10) * ((z - az) / (bz - az)); x = Number.isNaN(x) ? q : Math.min(x, q); } } edge.push(x); }
  for (let k = 1; k < n; k++) if (Number.isNaN(edge[k])) edge[k] = edge[k - 1]; for (let k = n - 2; k >= 0; k--) if (Number.isNaN(edge[k])) edge[k] = edge[k + 1];
  return edge;
}
export const BORDER_STEP = STEP;
export function cityOf(x: number, z: number) { const f = Math.max(0, Math.min(edge.length - 1.001, (z - z0) / STEP)), i = Math.floor(f), e = edge.length ? edge[i] + (edge[i + 1] - edge[i]) * (f - i) : -1100; return x < e ? GO : z > 1900 ? SE : NG; }
/** 1 in the old heart of Gorizia, falling to 0 at its edge. */
export const oldTown = (x: number, z: number) => Math.max(0, Math.min(1, (720 - Math.hypot(x + 1880, (z - 1330) * 0.8)) / 120));

/** Plaster and roofs of each town. Gorizia: ochre, salmon and cream with stone. Nova Gorica: white and grey modernism with one bold colour here and there. Šempeter: pale yellow, mint and cream. */
const PLASTER = [
  ['#eeede8', '#e6e2d8', '#dcd8ce', '#f2efe6', '#d3d6d4', '#e8dcc6', '#cfd2cf', '#efe9dc', '#c98f6a', '#d9b56a', '#9fb0b4', '#e3e4e0'],
  ['#e8bf5f', '#dfa94f', '#efd590', '#dd9f7d', '#ecc4ab', '#f1e7d2', '#b9c7a2', '#e6b768', '#d8b98a', '#e7a98a', '#f4ecdc', '#c98f6a', '#b9c6c8', '#ecca74', '#d58d74', '#f0dca6'],
  ['#f4e3ad', '#efcf86', '#ece0ca', '#cde0cb', '#f5f0e2', '#e8c49c', '#e9d6a6', '#dfe3d6', '#f0dcc0', '#d9b48a'],
];
const TILES = ['#b06a50', '#a85c42', '#bb7456', '#9c5a45', '#b5684a'];
/** Gives every ordinary house the colours of its own town. Runs once, before anything is built. */
export function dress(c: City) {
  readBorder(c); c.props.fountain = c.props.fountain.filter((_, i, l) => { const k = i - (i % 3); return Math.hypot(l[k] / 10 + 1883, l[k + 1] / 10 - 1170) > 6; }); // modelled by hand in its true place
  const plain = new Set('#d8dcd6 #e8e4da #ecd2b4 #f2eee4 #e6d3b8 #f0dfc6 #d9cdbb #e9dcc3 #efe6d6 #ddd6cb'.split(' '));
  for (const b of c.buildings) {
    const x = b.p[0] / 10, z = b.p[1] / 10, t = cityOf(x, z), r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1; b.c = t; if (t === GO && oldTown(x, z) > 0.3) { b.o = 1; if (b.k !== 5 && b.k !== 6) { b.t = Math.min(b.t, b.b + 172); if (b.k === 3) b.k = 1; } }
    if (t !== NG && [0, 1, 2, 4, 7].includes(b.k)) b.t = Math.min(b.t, b.b + (b.k === 0 || b.k === 4 ? 105 : t === SE ? 122 : b.k === 7 ? 165 : 150 + Math.floor(r * 22))); // the scan sees trees and masts on top of houses
    if (plain.has(b.w) && b.k !== 3) { const l = PLASTER[t], n = t === NG ? (r > 0.9 ? 8 + (Math.floor(r * 977) % 4) : Math.floor(r * 80) % 8) : Math.floor(r * 997) % l.length; b.w = l[n]; }
    if (b.q || t !== NG) { const q = TILES[Math.floor(r * 331) % TILES.length], m = (i: number) => Math.round(parseInt(b.r.slice(i, i + 2), 16) * 0.35 + parseInt(q.slice(i, i + 2), 16) * 0.65).toString(16).padStart(2, '0'); if (t !== NG || ![1, 2, 3, 7].includes(b.k)) b.r = `#${m(1)}${m(3)}${m(5)}`; }
  }
}
/** The border as a strip for the shaders: one x for every 128 m. */
export const borderLine = () => ({ x: edge, z0, step: STEP });
