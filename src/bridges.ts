import { LAYER, type Builder } from './facades';
import type { Deck, World } from './world';

const CONCRETE = '#b4b0a6', SHADE = '#a09c92', STEEL = '#7f8a8e', PAINT = '#dcdcd8';
/** Middle of the arch of the Solkan road bridge: 102 m from foot to foot, a concrete arch under the deck (1985). */
const ARCH = { x: -1.1, z: -2196.8, half: 51 };

/** Road and foot bridges: deck with painted lanes, edge beam, railings, girders and piers; the big arch at Solkan. */
export function bridges(b: Builder, w: World, phone: boolean) {
  const decks = w.decks.filter((d) => !d.rail), len = (d: Deck) => Math.hypot(d.bx - d.ax, d.bz - d.az), piers: { x: number; z: number; d: Deck }[] = [];
  const cell = new Map<string, Deck[]>(), C = 40, key = (x: number, z: number) => `${Math.floor(x / C)},${Math.floor(z / C)}`;
  for (const d of w.decks) { const n = Math.ceil(len(d) / 20), seen = new Set<string>(); for (let i = 0; i <= n; i++) for (const p of [-8, 0, 8]) for (const q of [-8, 0, 8]) seen.add(key(d.ax + ((d.bx - d.ax) * i) / (n || 1) + p, d.az + ((d.bz - d.az) * i) / (n || 1) + q)); for (const k of seen) { const l = cell.get(k); l ? l.push(d) : cell.set(k, [d]); } }
  /** Is this spot on the deck of another bridge at the same height? Then no railing stands there. */
  const shared = (x: number, y: number, z: number, own: Deck, pad: number) => (cell.get(key(x, z)) ?? []).some((d) => { if (d === own) return false; const ex = d.bx - d.ax, ez = d.bz - d.az, t = ((x - d.ax) * ex + (z - d.az) * ez) / (ex * ex + ez * ez || 1); if (t < 0 || t > 1) return false; return Math.hypot(x - d.ax - t * ex, z - d.az - t * ez) < d.w / 2 + pad && Math.abs(d.ay + t * (d.by - d.ay) - y) < 1.2; });
  // roads and tracks under a bridge, so that no pier stands on them
  const c = w.city, below = new Map<string, number[][]>(); for (const y of c.ways) if (!y.b) for (let i = 1; i < y.i.length; i++) { const s = [w.nx(y.i[i - 1]), w.nz(y.i[i - 1]), w.nx(y.i[i]), w.nz(y.i[i]), y.w / 20], n = Math.ceil(Math.hypot(s[2] - s[0], s[3] - s[1]) / 20) || 1, seen = new Set<string>(); for (let k = 0; k <= n; k++) for (const p of [-9, 9]) for (const q of [-9, 9]) seen.add(key(s[0] + ((s[2] - s[0]) * k) / n + p, s[1] + ((s[3] - s[1]) * k) / n + q)); for (const k of seen) if (cell.has(k)) { const l = below.get(k); l ? l.push(s) : below.set(k, [s]); } }
  const road = (x: number, z: number, r: number) => !!w.runAt(x, z, 0, 0, true) || (below.get(key(x, z)) ?? []).some(([ax, az, bx, bz, h]) => { const ex = bx - ax, ez = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(x - ax - t * ex, z - az - t * ez) < h + r; });
  const onArch = (x: number, z: number) => Math.hypot(x - ARCH.x, z - ARCH.z) < ARCH.half + 2;

  for (const d of decks) {
    const L = len(d); if (L < 0.2) continue; const ux = (d.bx - d.ax) / L, uz = (d.bz - d.az) / L, nx = -uz, nz = ux, hw = d.w / 2, th = d.foot ? 0.35 : 0.5, turn = Math.atan2(uz, ux);
    const P = (s: number, o: number, y: number) => [d.ax + ux * s + nx * o, d.ay + ((d.by - d.ay) * s) / L + y, d.az + uz * s + nz * o];
    const flat = (s0: number, s1: number, o0: number, o1: number, y: number, col: string, up = 1) => b.quad(P(s0, o0, y), P(s1, o0, y), P(s1, o1, y), P(s0, o1, y), [0, up, 0], 1, Math.max(1, (s1 - s0) / 4), LAYER.plain, col);
    const wall = (s0: number, s1: number, o: number, y0: number, y1: number, f: number, col: string) => b.quad(P(s0, o, y0), P(s1, o, y0), P(s1, o, y1), P(s0, o, y1), [nx * f, 0, nz * f], (s1 - s0) / 3, 1, LAYER.plain, col);
    flat(0, L, -hw, hw, 0.02, d.foot ? '#b5aca0' : '#5f6266'); flat(0, L, -hw, hw, -th, SHADE, -1);
    if (!d.foot && d.w > 6) { // lane paint
      for (let s = 1; s + 3 <= L; s += 9) flat(s, s + 3, -0.07, 0.07, 0.035, PAINT); for (const k of [-1, 1]) flat(0, L, k * (hw - 0.75) - 0.06, k * (hw - 0.75) + 0.06, 0.035, PAINT);
    }
    for (const k of [-1, 1]) {
      wall(0, L, k * hw, -th, 0.18, k, CONCRETE);
      const n = Math.max(1, Math.round(L / (phone ? 4 : 2))), free = (s: number) => { const p = P(s, k * hw, 0); return !shared(p[0], p[1], p[2], d, 0.7); };
      for (let i = 0; i < n; i++) {
        const s = (i / n) * L, e = ((i + 1) / n) * L; if (!free((s + e) / 2)) continue;
        flat(s, e, k * hw - 0.14, k * hw + 0.14, 0.18, CONCRETE); wall(s, e, k * (hw - 0.14), 0.02, 0.18, -k, CONCRETE);
        for (const [y, h] of [[1.05, 0.07], [0.72, 0.035], [0.42, 0.035]]) for (const f of [-1, 1]) wall(s, e, k * hw + f * 0.02, y, y + h, f, STEEL); flat(s, e, k * hw - 0.03, k * hw + 0.03, 1.12, STEEL);
        const q = P(s, k * hw, 0); b.box(q[0], q[1] + 0.18, q[2], 0.03, q[1] + 1.07, 0.03, turn, STEEL);
      }
    }
    // girders under the longer road decks
    const deep = d.foot || L < 9 ? 0 : 0.9; if (deep) for (const k of [-0.55, 0.55]) { for (const f of [-1, 1]) wall(0, L, k * hw + f * 0.35, -th - deep, -th, f, CONCRETE); flat(0, L, k * hw - 0.35, k * hw + 0.35, -th - deep, SHADE, -1); }
    // piers
    const mid = P(L / 2, 0, 0); if (d.foot && (L < 14 || shared(mid[0], mid[1], mid[2], d, 2.5))) continue;
    for (let s = Math.min(12, L / 2); s < L - Math.min(8, L / 3); s += 2) {
      const p = P(s, 0, -th - deep), g = w.ground(p[0], p[2]); if (p[1] - g < 2.8 || onArch(p[0], p[2]) || road(p[0], p[2], hw * 0.55 + 0.9)) continue;
      if (piers.some((q) => { const dx = p[0] - q.x, dz = p[2] - q.z; return Math.abs(dx * ux + dz * uz) < 23 && Math.abs(dx * nx + dz * nz) < 4; })) continue; piers.push({ x: p[0], z: p[2], d });
      pier(b, w, p, turn, d.foot ? 0 : hw * 0.55, d.foot ? 0.3 : 0.45, hw);
    }
  }
  arch(b, w, decks);
}

/** Two columns (one under a footbridge) with a beam across; p = middle of the underside of the deck. */
function pier(b: Builder, w: World, p: number[], turn: number, o: number, r: number, hw: number, foot?: number) {
  const nx = -Math.sin(turn), nz = Math.cos(turn); for (const k of o ? [-1, 1] : [0]) { const x = p[0] + nx * o * k, z = p[2] + nz * o * k; b.box(x, foot ?? w.ground(x, z) - 1.5, z, r, p[1] - 0.5, r, turn, CONCRETE); }
  b.box(p[0], p[1] - 0.6, p[2], r + 0.1, p[1], Math.max(0.5, hw * 0.8), turn, CONCRETE);
}

/** Solkan road bridge: two concrete ribs from bank to bank, with columns up to the deck. */
function arch(b: Builder, w: World, decks: Deck[]) {
  const d = decks.filter((q) => !q.foot && Math.hypot(q.bx - q.ax, q.bz - q.az) > 100).find((q) => Math.hypot((q.ax + q.bx) / 2 - ARCH.x, (q.az + q.bz) / 2 - ARCH.z) < 20); if (!d) return;
  const L = Math.hypot(d.bx - d.ax, d.bz - d.az), ux = (d.bx - d.ax) / L, uz = (d.bz - d.az) / L, nx = -uz, nz = ux, turn = Math.atan2(uz, ux), m = (ARCH.x - d.ax) * ux + (ARCH.z - d.az) * uz, H = ARCH.half, deck = (s: number) => d.ay + ((d.by - d.ay) * s) / L - 1.4;
  const at = (s: number) => [d.ax + ux * s, d.az + uz * s], foot = Math.min(...[-H, H].map((q) => { const p = at(m + q); return w.ground(p[0], p[1]); })) - 0.5, crown = deck(m) - 1.1, rise = Math.min(30, crown - foot), top = (q: number) => crown + 0.9 - (rise * q * q) / (H * H), thick = (q: number) => 1.5 + 1.1 * Math.abs(q / H), N = 34;
  for (const k of [-1, 1]) for (let i = 0; i < N; i++) {
    const q0 = -H + (2 * H * i) / N, q1 = -H + (2 * H * (i + 1)) / N, P = (q: number, o: number, y: number) => { const p = at(m + q); return [p[0] + nx * (k * 2.6 + o), y, p[1] + nz * (k * 2.6 + o)]; }, a0 = top(q0), a1 = top(q1), e0 = a0 - thick(q0), e1 = a1 - thick(q1);
    for (const f of [-1, 1]) b.quad(P(q0, f, e0), P(q1, f, e1), P(q1, f, a1), P(q0, f, a0), [nx * f, 0, nz * f], 1, 1, LAYER.plain, CONCRETE);
    b.quad(P(q0, -1, a0), P(q1, -1, a1), P(q1, 1, a1), P(q0, 1, a0), [0, 1, 0], 1, 1, LAYER.plain, CONCRETE); b.quad(P(q0, -1, e0), P(q1, -1, e1), P(q1, 1, e1), P(q0, 1, e0), [0, -1, 0], 1, 1, LAYER.plain, SHADE);
  }
  for (const q of [-51, -40.8, -30.6, -20.4, 20.4, 30.6, 40.8, 51]) { const p = at(m + q), y = deck(m + q); if (y - top(q) > 1.2) pier(b, w, [p[0], y, p[1]], turn, 2.6, 0.5, 3.7, top(q) - 0.3); }
  for (const f of [-1, 1]) { const p = at(m + f * H); b.box(p[0], top(H) - 7, p[1], 2.6, top(H) - 0.4, 4.6, turn, CONCRETE); }
}
