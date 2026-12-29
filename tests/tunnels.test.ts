import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RUNS, type Run } from '../src/bombi';
import { BORES } from '../src/bores';
import { makeCity } from '../src/data';
import { World } from '../src/world';

const raw = (f: string) => { const b = readFileSync(`public/data/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const json = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'));
const w = new World(makeCity(json('city.json'), raw('heights.bin'), raw('trees.bin'), json('places.json')));

/** Walks one site from beyond one cutting to beyond the other in half-metre steps, k = -1 to 1 across the road, and lists what is wrong. */
function walk(site: number, k: number) {
  const runs = RUNS.filter((u) => u.site === site), bad: string[] = [], first = runs[0], last = runs[runs.length - 1], at = (u: Run, t: number) => { const o = k * (Math.min(u.hw, BORES[site].hw) - 0.6); return [u.ax + u.ux * t - u.uz * o, u.az + u.uz * t + u.ux * o]; };
  const line: number[][] = []; for (let t = -6; t < 0; t += 0.5) line.push(at(first, t)); for (const u of runs) for (let t = 0; t < u.L; t += 0.5) line.push(at(u, t)); for (let t = 0; t <= 6; t += 0.5) line.push(at(last, last.L + t));
  let [x, z] = line[0], y = w.ground(x, z); const note = (what: string) => bad.push(`${what} at ${x.toFixed(1)},${z.toFixed(1)} y ${y.toFixed(1)}`);
  for (const [a, b] of line.slice(1)) {
    const d = Math.hypot(a - x, b - z); if (d > 0.02 && d < 3) { const q = w.slide(x, z, a - x, b - z, 0.35, y); if (Math.hypot(q[0] - a, q[1] - b) > 0.9) note(`held back ${Math.hypot(q[0] - a, q[1] - b).toFixed(1)} m`); }
    x = a; z = b; const f = w.floor(x, z, y); if (Math.abs(f - y) > 0.3 + d * 0.25) note(`step ${(f - y).toFixed(2)}`); y = f;
  }
  return bad;
}
describe('tunnels', () => {
  it('can be walked from end to end without holes, steps or being held', () => {
    const bad: string[] = []; BORES.forEach((b, i) => { for (const k of [0, -0.7, 0.7]) for (const q of walk(i, k)) bad.push(`${b.id} ${b.n} [${k}] ${q}`); });
    if (process.env.SHOW) console.log(bad.length, '\n' + bad.join('\n')); expect(bad).toEqual([]);
  });
  it('are at least two metres high over the whole path', () => { for (const b of BORES) expect(b.h + (b.vault ? Math.sqrt(b.hw ** 2 - (b.hw * 0.7) ** 2) : 0), String(b.id)).toBeGreaterThan(2.1); });
  it('the taxi drives through Zagrad and Panovec without a jump', () => {
    for (const id of [23657115, 39921410, 164483553, 878917234]) {
      const b = BORES.find((q) => q.id === id)!, p = b.a[0], q = b.b[b.b.length - 1], T = w.plan({ x: p[0], z: p[1] }, { x: q[0], z: q[1] }); expect(T, b.n).not.toBeNull();
      const P = T!.x.map((x, i) => [x, T!.y[i], T!.z[i]]); let inside = 0; for (let i = 1; i < P.length; i++) { const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]); expect(Math.abs(P[i][1] - P[i - 1][1]), `${b.n} ${P[i]}`).toBeLessThan(0.15 + d * 0.16); const r = w.runAt(P[i][0], P[i][2], P[i][1]); if (r && !r.u.open) inside++; }
      expect(inside, b.n + ' ' + b.id).toBeGreaterThan(3);
    }
    // right through and out on the other side, both ways: never lifted towards the hill
    for (const [p, q] of [[[306.8, -1500.7], [209, -1814]], [[20, 1121], [-300, 1183]]]) for (const [f, g] of [[p, q], [q, p]]) {
      const T = w.plan({ x: f[0], z: f[1] }, { x: g[0], z: g[1] })!; let inside = 0;
      T.x.forEach((x, i) => { const r = w.runAt(x, T.z[i], T.y[i]); if (r && !r.u.open) { inside++; expect(Math.abs(T.y[i] - r.y), `${x},${T.z[i]}`).toBeLessThan(0.3); } }); expect(inside).toBeGreaterThan(100);
    }
  });
});
