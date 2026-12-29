import { BORES, RAISE, type Bore } from './bores';
/** Where Galleria Bombi runs: from Via Bombi at Piazza Vittoria, straight under the castle, to the car park on Via Giustiniani. */
const ax = -1752, az = 1186.2, bx = -1456, bz = 1196.5, L = Math.hypot(bx - ax, bz - az);
export const TUNNEL = { ax, az, bx, bz, ay: 35.2, by: 39.2, L, ux: (bx - ax) / L, uz: (bz - az) / L, half: 3.7 };
/** The railway tunnel under Kostanjevica, which the map leaves out. */
export const BORE = { ax: -1115.2, ay: 44.1, az: 515.5, bx: -1172.2, by: 42.42, bz: 737.6 };
/** Metres along (t) and across (o) the tunnel, and its floor height there. */
export function tunnelAt(x: number, z: number) { const T = TUNNEL, dx = x - T.ax, dz = z - T.az, t = dx * T.ux + dz * T.uz; return { t, o: -dx * T.uz + dz * T.ux, y: T.ay + (T.by - T.ay) * Math.max(0, Math.min(1, t / T.L)) }; }
/** The eastern forecourt, which the map leaves out: paving from the mouth to Via Bombi. */
export function pave(c: { nodes: number[]; names: string[]; kinds: string[]; ways: { k: number; w: number; i: number[]; n?: number }[] }) {
  let end = -1, best = 1e9; for (let i = 0; i < c.nodes.length; i += 2) { const d = Math.hypot(c.nodes[i] / 10 + 1449.6, c.nodes[i + 1] / 10 - 1214.2); if (d < best) { best = d; end = i / 2; } } if (best > 3) return;
  const at = (x: number, z: number) => { c.nodes.push(Math.round(x * 10), Math.round(z * 10)); return c.nodes.length / 2 - 1; }; c.ways.push({ k: c.kinds.indexOf('pedestrian'), w: 76, i: [at(bx - 1, bz), at(-1448, 1197), at(-1444.5, 1203), end], n: c.names.push('Galleria Bombi') - 1 });
}
/** Cuts the forecourts level, so that both mouths open into the hillside. */
export function cutHill(c: { heights: Int16Array; cols: number; rows: number; step: number; x0: number; z0: number }) {
  const T = TUNNEL, at = (x: number, z: number, f: (y: number) => number) => { const i = Math.round((x - c.x0) / c.step), j = Math.round((z - c.z0) / c.step), k = j * c.cols + i; c.heights[k] = Math.round(f(c.heights[k] * 0.02) / 0.02); };
  const near = (z: number, m: number) => Math.round((z - c.z0) / c.step + m) * c.step + c.z0; for (const m of [-1, 0, 1]) { at(-1752, near(T.az, m), () => T.ay - 0.04); at(-1744, near(T.az, m), (y) => Math.max(y, T.ay + 9)); at(-1736, near(T.az, m), (y) => Math.max(y, T.ay + 9.5)); }
  for (const m of [-1, 0, 1]) { for (const x of [-1456, -1448]) at(x, near(T.bz, m), () => T.by - 0.04); at(-1440, near(T.bz, m), (y) => Math.min(y, T.by - 0.1)); for (const x of [-1464, -1472]) at(x, near(T.bz, m), (y) => Math.max(y, T.by + 8.6)); }
}

/** A straight piece of road below the ground around it: open cutting (top = 99) or covered tube. out = metres from its start to the outer end of the cutting, way = whether that grows (1) or shrinks (-1) along it. */
export interface Run { ax: number; ay: number; az: number; bx: number; by: number; bz: number; L: number; ux: number; uz: number; hw: number; h: number; vault: boolean; open: boolean; site: number; join: [boolean, boolean]; out: number; way: number }
/** The cutting is a little wider than the tube. */
export const cutHalf = (b: Bore) => b.hw + (b.floor === 'road' || b.floor === 'walk' ? 0.8 : 0.3);
export const RUNS: Run[] = BORES.flatMap((b, site) => ([[b.a, true], [b.t, false], [b.b, true]] as [number[][], boolean][]).flatMap(([p, open]) => p.slice(1).map((q, i) => { const [ax, az, ay] = p[i], [bx, bz, by] = q, L = Math.hypot(bx - ax, bz - az) || 0.01; const len = (l: number[][]) => l.slice(1).reduce((n, v, j) => n + Math.hypot(v[0] - l[j][0], v[1] - l[j][1]), 0), first = p === b.a; return { ax, ay, az, bx, by, bz, L, out: open ? len(first ? p.slice(0, i + 1) : p.slice(i)) : 1e9, way: first ? 1 : -1, ux: (bx - ax) / L, uz: (bz - az) / L, hw: open ? cutHalf(b) : b.hw, h: open ? 99 : b.h, vault: !open && !!b.vault, open, site, join: [i > 0, i < p.length - 2] as [boolean, boolean] }; })));
/** Where a spot lies on such a piece: along, across, metres past its end, floor height; null when it is outside (r = elbow room to the walls). */
export function onRun(u: Run, x: number, z: number, r = 0) {
  const dx = x - u.ax, dz = z - u.az, t = dx * u.ux + dz * u.uz, o = -dx * u.uz + dz * u.ux; if (Math.abs(o) > u.hw - r || u.out + t * u.way < -0.05) return null; let e = 0; // at a bend the outer corner counts too
  if (t < 0) { e = -t; if (e > (u.join[0] ? u.hw * 0.6 : 0.05)) return null; } else if (t > u.L) { e = t - u.L; if (e > (u.join[1] ? u.hw * 0.6 : 0.05)) return null; } if (e > 0.05 && Math.hypot(e, o) > u.hw - r) return null;
  return { t, o, e, y: u.ay + (u.by - u.ay) * Math.max(0, Math.min(1, t / u.L)) };
}
/** Metres over which the road of a cutting takes on the slope of the ground at its outer end. */
export const EASE = 6;
/** Holes in the drawn ground, nearest first: ax ay az half-width, bx by bz height (below zero: round vault on walls of that height). Filled by underpass.ts, read by ground.ts. */
export const MOST = 16, HOLES = { n: { value: 0 }, a: { value: new Float32Array(MOST * 4) }, b: { value: new Float32Array(MOST * 4) } };
/** Puts back the height of narrow embankments above the tunnels. */
export function raise(c: { heights: Int16Array; cols: number }) { for (const [i, j, y] of RAISE) c.heights[j * c.cols + i] = Math.max(c.heights[j * c.cols + i], Math.round(y / 0.02)); }
