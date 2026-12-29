import { cityOf, GO, NG, oldTown, readBorder, SE } from './cities';
import type { Building, City } from './data';

/** What each ordinary building looks like: seen on street photos (looks.json, made by pipeline/10_looks.py) or, where nobody looked, guessed from kind, height, length, town and neighbourhood. */
export const TYPES = ['block', 'tower', 'house', 'villa', 'row', 'palazzo', 'old', 'office', 'glass', 'hall', 'school', 'church', 'farm'] as const;
export const ROOFS = ['flat', 'gable', 'hip', 'shed'] as const, GROUNDS = ['shops', 'arcade', 'plain', 'garage', 'glass', 'stone'] as const, BALCONIES = ['none', 'loggia', 'row', 'single', 'corner'] as const, SHUTTERS = ['none', 'brown', 'green', 'grey', 'white', 'roller'] as const, WINS = ['square', 'tall', 'strip', 'small'] as const;
/** Fields the map may carry for a building beyond the basic ones: storeys, roof shape (0 flat, 1 gable, 2 hip, 3 shed) and the roofs of its wings. */
export type Shape = Building & { l?: number; s?: number; u?: number[][] };
type Of<T extends readonly string[]> = T[number];
export interface Look { type: Of<typeof TYPES>; wall: string; accent: string; roof?: Of<typeof ROOFS>; ground?: Of<typeof GROUNDS>; balcony?: Of<typeof BALCONIES>; shutters?: Of<typeof SHUTTERS>; win?: Of<typeof WINS>; /** 0 to 1, the same for a whole estate */ estate: number; seed: number; fine: boolean; seen?: true }
/** [x, z, type, wall, accent, roof, roof colour, storeys, ground, balcony, shutters, windows]; lists count from 1, 0 or '' = not seen. */
export type Row = [number, number, number, string, string, number, string, number, number, number, number, number];

const seen = new WeakMap<Building, Look>();
export const rnd = (s: number, k: number) => Math.abs(Math.sin(s * 12.9898 + k * 78.233) * 43758.5453) % 1;
export const areaOf = (r: number[]) => { let a = 0; for (let i = 0; i < r.length; i += 2) { const o = (i + 2) % r.length; a += r[i] * r[o + 1] - r[o] * r[i + 1]; } return Math.abs(a) / 200; };
const pick = <T>(l: readonly T[], r: number) => l[Math.min(l.length - 1, Math.floor(r * l.length))];

// Plaster in daylight, read off photos of the three towns. Common ones stand more than once.
const BLOCKS = ['#eceae3', '#e9e5d8', '#f0eee8', '#ece0b0', '#f0e3b4', '#e8d48e', '#dda66c', '#d99a5e', '#e3ab90', '#dfa5a0', '#aed0b6', '#c0dac0', '#bcb7c4', '#c9cac6', '#dfd0b4', '#e6dcc8', '#d8c9a6'],
  HOUSES = ['#f1efe9', '#f3efe4', '#eeebe2', '#f4f1ea', '#efe3c6', '#f0e6cf', '#ecd592', '#f0dda4', '#e9c3a2', '#cfdcc0', '#d7ab66', '#cf8d68', '#dcd9d2', '#e6d9c0', '#f1ede3'],
  OLDS = ['#e6cd92', '#d9b56a', '#eadfc6', '#cdb996', '#d3d6b4', '#e9e4d8', '#bdb4a4', '#dfae8e', '#e8c98a', '#efe6d0', '#d6c7ab'],
  OFFICES = ['#e9e8e3', '#dcdcd8', '#cfd0cd', '#e6dfd0', '#c8b8a4', '#d9d4c8'], HALLS = ['#d5d8d8', '#e4e4e0', '#c3c8ca', '#dcd6c8', '#b9c2c8', '#cfc9bb'];
const ACCENTS = ['#d98a4a', '#c9a24e', '#b5523c', '#8fae9a', '#8aa0ae', '#d9d5cb', '#7d8386', '#e6c25e', '#a9674a'];
const TILES = ['#b46a4e', '#a85c42', '#bf7856', '#9f5c46', '#b9704f', '#a9624a'];
/** Colours the map file gives to houses it knows nothing about. */
const BLANK = new Set('#d8dcd6 #e8e4da #ecd2b4 #f2eee4 #e6d3b8 #f0dfc6 #d9cdbb #e9dcc3 #efe6d6 #ddd6cb'.split(' '));

/** Old village centres on the Slovene side, where houses stand close to the street: x, z, reach. */
const VILLAGES = [[-90, -1790, 420], [-430, -1480, 260], [-740, 2900, 330], [-560, 3300, 200], [1250, -1150, 250], [900, 900, 200]];

function guess(b: Building, town: number): Look {
  const x = b.p[0] / 10, z = b.p[1] / 10, seed = b.p[0] * 0.7 + b.p[1] * 0.31, r = (k: number) => rnd(seed, k), estate = rnd(Math.floor(x / 150) * 3.1 + Math.floor(z / 150) * 7.7, 5), H = (b.t - b.b) / 10 - 0.6, area = areaOf(b.p);
  const near = VILLAGES.reduce((m, [a, c, R]) => Math.max(m, 1 - Math.hypot(x - a, z - c) / R), 0), out = town === GO ? Math.hypot(x + 1880, z - 1330) : 1e9;
  let type: Look['type'] = 'house', fine = false;
  if (b.k === 5) type = 'church'; else if (b.k === 3) type = 'hall'; else if (b.k === 7) type = area > 500 ? 'school' : 'office'; else if (b.k === 2) type = area > 700 && H < 9 ? 'hall' : 'office';
  else if (b.k === 1) type = H > 25 ? 'tower' : 'block'; else if (b.k === 0) type = r(21) < near * 1.5 && area < 420 && H < 11.5 ? 'old' : area > 260 && H > 9 ? 'block' : 'house';
  if (town === GO && [0, 1, 2, 4, 7].includes(b.k)) { // streets of town houses in the middle, villas and flats farther out
    if (b.o) { fine = H > 10.4 ? r(22) < 0.72 : r(22) < 0.3; type = fine ? 'palazzo' : b.k === 0 || b.k === 1 ? (H > 17 ? 'block' : 'old') : type; if (!fine && b.k === 2) { type = 'old'; } }
    else if (b.k === 1) { fine = H < 15 && r(22) < (out < 1100 ? 0.45 : 0.12); if (fine) type = 'palazzo'; }
    else if (b.k === 0) { fine = r(22) < (out < 1100 ? 0.6 : 0.22); type = fine ? 'villa' : r(23) < (out < 1100 ? 0.35 : 0.12) ? 'old' : type; }
  } else if (town === SE && b.k === 0 && near > 0.2 && r(22) < 0.18) { fine = true; type = 'villa'; }
  const l = type === 'block' || type === 'tower' ? BLOCKS : type === 'house' || type === 'villa' ? HOUSES : type === 'old' || type === 'palazzo' ? OLDS : type === 'hall' ? HALLS : type === 'church' ? ['#efe6d2', '#e9e0cc', '#f1ede3'] : OFFICES;
  return { type, wall: BLANK.has(b.w) || type === 'hall' ? pick(l, r(24)) : b.w, accent: pick(ACCENTS, r(25)), estate, seed, fine };
}
/** The look of one building. Without `dressUp` (as in the tests) it is guessed on the spot. */
export function lookOf(b: Building): Look { let l = seen.get(b); if (!l) { l = guess(b, b.c ?? NG); if (b.c !== undefined) l.wall = b.w; seen.set(b, l); } return l; }

const hit = (r: number[], x: number, z: number) => { let on = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) on = !on; return on; };
/** Gives every building its look and writes the colours into the map, so far and near views agree. Runs once, before the world is built. */
export function dressUp(c: City, rows: Row[]) {
  readBorder(c); const at = new Map<string, Building[]>(), key = (x: number, z: number) => `${Math.floor(x / 640)},${Math.floor(z / 640)}`;
  if (rows.length) for (const b of c.buildings) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < b.p.length; i += 2) { x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]); } for (let x = Math.floor(x0 / 640); x <= x1 / 640; x++) for (let z = Math.floor(z0 / 640); z <= z1 / 640; z++) { const k = `${x},${z}`, l = at.get(k); if (l) l.push(b); else at.set(k, [b]); } }
  for (const b of c.buildings) {
    const x = b.p[0] / 10, z = b.p[1] / 10, town = cityOf(x, z); if (town === GO && oldTown(x, z) > 0.3) b.o = 1; const l = guess(b, town); seen.set(b, l); b.w = l.wall;
    const roof = parseInt(b.r.slice(1), 16), red = (roof >> 16) - (roof & 255); if (b.q && red > 12) b.r = pick(TILES, rnd(l.seed, 26)); // clay, whatever the light was when the plane flew over
  }
  for (const q of rows) {
    const X = q[0] * 10, Z = q[1] * 10, home = (at.get(key(X, Z)) ?? []).filter((b) => hit(b.p, X, Z) && !(b.h ?? []).some((h) => hit(h, X, Z)));
    for (const b of home) {
      const l = seen.get(b)!, town = cityOf(b.p[0] / 10, b.p[1] / 10); if (b.k === 6) continue; l.seen = true; if (q[2]) { l.type = TYPES[q[2] - 1]; l.fine = l.type === 'palazzo' || (l.type === 'villa' && town !== NG); }
      if (q[3]) l.wall = b.w = `#${q[3]}`; if (q[4]) l.accent = `#${q[4]}`; if (q[5]) l.roof = ROOFS[q[5] - 1]; if (q[6]) b.r = `#${q[6]}`; if (q[7] && home.length === 1) (b as Shape).l = q[7]; if (q[8]) l.ground = GROUNDS[q[8] - 1]; if (q[9]) l.balcony = BALCONIES[q[9] - 1]; if (q[10]) l.shutters = SHUTTERS[q[10] - 1]; if (q[11]) l.win = WINS[q[11] - 1];
    }
  }
  return c;
}
const file = typeof window === 'undefined' ? Promise.resolve([] as Row[]) : fetch(`${import.meta.env.BASE_URL}data/looks.json`).then((r) => (r.ok ? (r.json() as Promise<Row[]>) : [])).catch(() => [] as Row[]); // the city stands without it too
/** Hook for loading: the finished city, dressed. */
export const withLooks = async (c: City) => dressUp(c, await file);
