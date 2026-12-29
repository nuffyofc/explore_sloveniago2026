import * as THREE from 'three';
import type { Building } from './data';
import { ACCENT, BARS, BITUMEN, Builder, GRAVEL, LAYER, paint, PANE } from './facades';
import { fine, habsburg } from './habsburg';
import { areaOf, lookOf, rnd, type Look, type Shape } from './looks';

const roofTint = new THREE.Color(), CONCRETE = '#cfccc4', WHITE = '#f1efe9';
const shadeOf = (c: string, k: number) => `#${new THREE.Color(c).multiplyScalar(k).getHexString()}`;
type Rail = 'solid' | 'bars' | 'glass' | 'panel';

/** One stretch of outer wall, seen from outside. `s` runs along it, `d` stands out from it. */
class Wall {
  constructor(readonly o: Builder, readonly ax: number, readonly az: number, readonly bx: number, readonly bz: number, readonly n: number[], readonly L: number, readonly ux = (bx - ax) / L, readonly uz = (bz - az) / L) {}
  p(s: number, d: number, y: number) { return [this.ax + this.ux * s + this.n[0] * d, y, this.az + this.uz * s + this.n[2] * d]; }
  /** Upright piece facing out (or in, with side -1). */
  face(s0: number, s1: number, d: number, lo: number, hi: number, layer: number, c: string, u = 1, v = 1, u0 = 0, v0 = 0, side = 1) {
    const A = this.p(s0, d, lo), B = this.p(s1, d, lo), C = this.p(s1, d, hi), D = this.p(s0, d, hi), n = side > 0 ? this.n : [-this.n[0], 0, -this.n[2]];
    this.o.tri(A, B, C, n, [[u0, v0], [u0 + u, v0], [u0 + u, v0 + v]], layer, c); this.o.tri(A, C, D, n, [[u0, v0], [u0 + u, v0 + v], [u0, v0 + v]], layer, c);
  }
  flat(s0: number, s1: number, d0: number, d1: number, y: number, up: 1 | -1, c: string) { this.o.quad(this.p(s0, d0, y), this.p(s1, d0, y), this.p(s1, d1, y), this.p(s0, d1, y), [0, up, 0], 1, 1, LAYER.plain, c); }
  cheek(s: number, d0: number, d1: number, lo: number, hi: number, dir: 1 | -1, c: string, layer: number = LAYER.plain, u = 1) { this.o.quad(this.p(s, d0, lo), this.p(s, d1, lo), this.p(s, d1, hi), this.p(s, d0, hi), [this.ux * dir, 0, this.uz * dir], u, 1, layer, c); }
  /** Box without a back: a slab, a strip, a post. */
  box(s0: number, s1: number, d0: number, d1: number, lo: number, hi: number, c: string, under = true) { this.face(s0, s1, d1, lo, hi, LAYER.plain, c); this.cheek(s0, d0, d1, lo, hi, -1, c); this.cheek(s1, d0, d1, lo, hi, 1, c); this.flat(s0, s1, d0, d1, hi, 1, c); if (under) this.flat(s0, s1, d0, d1, lo, -1, c); }
  /** Balcony front. */
  rail(s0: number, s1: number, d: number, y: number, kind: Rail, c: string, ends = 0) {
    const h = 1.02, layer = kind === 'bars' ? LAYER.plain + BARS : kind === 'glass' ? LAYER.plain + PANE : kind === 'panel' ? LAYER.panel : LAYER.plain, u = kind === 'panel' ? Math.max(1, Math.round((s1 - s0) / 3)) : s1 - s0;
    this.face(s0, s1, d, y, y + h, layer, c, u); this.face(s0, s1, d - 0.09, y, y + h, layer, c, u, 1, 0, 0, -1); if (fine.on && kind !== 'bars') this.flat(s0, s1, d - 0.09, d, y + h, 1, c);
    if (ends) for (const [s, k] of [[s0, -1], [s1, 1]] as const) { this.cheek(s, 0, d, y, y + h, k, c, layer, ends); this.cheek(s - k * 0.05, 0, d, y, y + h, k > 0 ? -1 : 1, c, layer, ends); }
  }
}
/** One window axis: what is drawn upstairs, on the ground floor, and whether a loggia (L) or balcony (B) hangs there. */
interface Axis { l: number; g?: number; r?: 'L' | 'B'; c?: string }
interface Style { rail: Rail; railC: string; slab: string; depth: number }

/** Lays the storeys of one wall: runs of equal axes become one piece, so a long block stays cheap. */
function dress(w: Wall, axes: Axis[], lo: number, hi: number, floors: number, wall: string, st: Style, off: number, ground = false) {
  const n = axes.length, W = w.L / n, fh = (hi - lo) / floors, of = (a: Axis) => (ground ? a.g ?? a.l : a.l);
  for (let i = 0; i < n; ) {
    const a = axes[i], r = ground ? undefined : a.r; let j = i + 1; while (j < n && of(axes[j]) === of(a) && (ground ? undefined : axes[j].r) === r && axes[j].c === a.c) j++;
    const s0 = i * W, s1 = j * W, k = j - i, c = a.c ?? wall;
    if (r === 'L') loggia(w, s0, s1, lo, fh, floors, k, of(a), c, st, off + i); else w.face(s0, s1, 0, lo, hi, of(a), c, k, floors, off + i, off % 7);
    if (r === 'B') { const e = Math.min(0.35, W * 0.1); for (let f = 0; f < floors; f++) balcony(w, s0 + e, s1 - e, lo + f * fh, st); if (k > 2 && st.rail !== 'bars') for (let q = 2; q < k; q += 2) for (const m of [1, -1] as const) w.cheek(s0 + q * W + m * 0.05, 0, st.depth - 0.1, lo, hi - fh * 0.12, m, wall); }
    i = j;
  }
}
/** Street floor with shops: every third bay or so is a door. */
function shopfront(w: Wall, lo: number, hi: number, code: number, c: string, m: number, off: number, d = 0) {
  const door = (i: number) => (i + off) % 3 === 1 || m === 1, W = w.L / m; for (let i = 0; i < m; ) { let j = i + 1; while (j < m && door(j) === door(i)) j++; w.face(i * W, j * W, d, lo, hi, (door(i) ? LAYER.shopdoor : LAYER.shop) + code, c, j - i, 1, off + i); i = j; }
}
function balcony(w: Wall, s0: number, s1: number, y: number, st: Style) {
  const t = y + 0.06; w.box(s0, s1, 0, st.depth, t - 0.18, t, st.slab); w.rail(s0, s1, st.depth + 0.01, st.rail === 'solid' ? t - 0.18 : t, st.rail, st.railC, st.depth);
}
/** A true recess: back wall, cheeks, floors and fronts. */
function loggia(w: Wall, s0: number, s1: number, lo: number, fh: number, floors: number, k: number, layer: number, c: string, st: Style, off: number) {
  const D = 1.35, hi = lo + fh * floors, W = (s1 - s0) / k, dim = shadeOf(c, 0.9); w.face(s0, s1, -D, lo, hi, layer, dim, k, floors, off, off % 5); w.cheek(s0, -D, 0, lo, hi, 1, dim); w.cheek(s1, -D, 0, lo, hi, -1, dim);
  for (let q = 1; q < k; q++) { const s = s0 + q * W; w.cheek(s - 0.08, -D, 0, lo, hi, -1, dim); w.cheek(s + 0.08, -D, 0, lo, hi, 1, dim); w.face(s - 0.08, s + 0.08, 0, lo, hi, LAYER.plain, c); }
  for (let f = 0; f < floors; f++) { const y = lo + f * fh; w.flat(s0, s1, -D, 0, y + 0.05, 1, '#b9b5ad'); w.flat(s0, s1, -D, 0, y - 0.13, -1, WHITE); w.face(s0, s1, 0.03, y - 0.13, y + 0.05, LAYER.plain, st.slab); w.rail(s0, s1, 0.02, y + 0.05, st.rail, st.railC); }
  w.flat(s0, s1, -D, 0, hi, -1, WHITE);
}

const FRAMES = [0, 0, 0, 0, 1, 1, 3, 2], PAL = ACCENT.map((c) => new THREE.Color(c)), tmp = new THREE.Color();
const accentNo = (l: Look, r: number) => (l.shutters === 'brown' ? 1 : l.shutters === 'green' ? 2 : l.shutters === 'grey' ? 0 : l.shutters === 'white' ? 3 : [1, 1, 1, 2, 2, 0, 3, 7][Math.floor(r * 8)]);
/** Nearest of the eight fixed paints, for panels drawn into a picture. */
function near(c: string) { tmp.set(c); let best = 9, at = 0; PAL.forEach((p, i) => { const d = Math.hypot(p.r - tmp.r, p.g - tmp.g, p.b - tmp.b); if (d < best) { best = d; at = i; } }); return at; }

export function addBuilding(out: Builder, b: Building) {
  const k = lookOf(b); if (k.fine) return habsburg(out, b);
  const y0 = b.b / 10, top = b.t / 10, H = top - y0, roof = roofTint.set(b.r).clone().multiplyScalar(1.25), wall = b.w, q = b as Shape, area = areaOf(b.p), r = (i: number) => rnd(k.seed, i), rings = [b.p, ...(b.h ?? [])];
  if (b.k === 6) { // open canopy: slab on posts
    slab(out, b, top - 0.35, top, roof); const every = Math.max(2, Math.ceil(b.p.length / 2 / 8) * 2);
    for (let i = 0; i < b.p.length; i += every) out.box(b.p[i] / 10, y0, b.p[i + 1] / 10, 0.1, top - 0.35, 0.1, 0, '#8b8f8f'); return;
  }
  const shape = k.roof ? ['flat', 'gable', 'hip', 'shed'].indexOf(k.roof) : q.s, tint = parseInt(b.r.slice(1), 16), clay = (tint >> 16) - (tint & 255) > 28;
  const tiled = !!(b.q && b.y) && (shape === undefined ? !([1, 2, 3, 7].includes(b.k) && area > 350 && !clay) : shape > 0); // big blocks with grey roofs are flat, whatever the scan suggests
  const t = k.type, hood = !tiled && area < (b.h?.length ? 3500 : 1600) && (shape !== undefined ? shape > 0 : t === 'old' || (b.k === 0 && area < 420 && H < 11 && (tint >> 16) - (tint & 255) > 8));
  const home = t === 'block' || t === 'tower' || t === 'row', house = t === 'house' || t === 'villa' || t === 'farm', shed = b.k === 4 || (H < 4.2 && area < 60), ground = y0 + 0.6;
  // ---------- storeys ----------
  const shop = !!b.f && H > 3.4, nominal = home ? 2.85 : house ? 2.9 : t === 'old' ? 3.05 : t === 'office' || t === 'glass' ? 3.4 : t === 'school' ? 3.7 : 3; let n = q.l ?? 0; { const fh = (top - ground) / (n || 0.01); if (fh < 2.35 || fh > 4.6) n = Math.max(1, Math.round((top - ground) / nominal)); }
  const spare = home && !shop ? top - ground - n * 2.85 : 0, cellar = spare > 0.5 ? Math.min(1.4, spare) : 0, fh = (top - ground - cellar) / n, g0 = ground + cellar;
  const lines: Wall[] = []; let longest = 0;
  rings.forEach((g, ri) => { let a = 0; for (let i = 0; i < g.length; i += 2) { const o = (i + 2) % g.length; a += g[i] * g[o + 1] - g[o] * g[i + 1]; } const s = (a > 0 ? 1 : -1) * (ri ? -1 : 1);
    for (let i = 0; i < g.length; i += 2) { const o = (i + 2) % g.length, ax = g[i] / 10, az = g[i + 1] / 10, bx = g[o] / 10, bz = g[o + 1] / 10, L = Math.hypot(bx - ax, bz - az); if (L < 0.1) continue; lines.push(new Wall(out, ax, az, bx, bz, [((bz - az) / L) * s, 0, (-(bx - ax) / L) * s], L)); longest = Math.max(longest, L); } });
  const main = lines.find((w) => w.L === longest); if (!main) return;
  const frame = t === 'old' ? (r(30) < 0.6 ? 1 : 0) : FRAMES[Math.floor(r(30) * 8)], acc = accentNo(k, r(31)), P = (layer: number, a = acc) => layer + paint(a, frame), off = Math.floor(r(32) * 40), blank: number = LAYER.plain;
  if (shed || t === 'hall' || t === 'church') { // no storeys to speak of
    lines.forEach((w, i) => {
      if (w.L < 1.8 || (shed && w.L < 2.6)) return w.face(0, w.L, 0, y0, top, blank, wall);
      const m = Math.max(1, Math.round(w.L / (shed ? 3.2 : t === 'church' ? 5 : 5.5))), u = off + i, thirds = Math.max(1, Math.round(w.L / 3));
      if (shed) return w.face(0, w.L, 0, y0, top, w === main && b.k === 4 && H < 4.4 && r(33) < 0.6 ? P(LAYER.garage) : r(34 + i) < 0.4 ? P(LAYER.small) : blank, wall, m, Math.max(1, Math.round(H / 3)), u);
      if (t === 'church') return w.face(0, w.L, 0, y0, top, LAYER.church, wall, m, 1);
      const skin = r(35) < 0.65 ? LAYER.clad : blank, g1 = Math.min(top, y0 + 3.8), band = H > 4.6 ? Math.max(g1, top - 3) : top;
      if (H > 3.4 && (shop || (b.k === 2 && w === main))) { shopfront(w, y0, g1, P(0, near(k.accent)), wall, Math.max(1, Math.round(w.L / 3.3)), u); if (top > g1 + 0.1) w.face(0, w.L, 0, g1, top, skin, wall, thirds, (top - g1) / 3, u); return; }
      if (H > 4.2 && w.L > 9) for (let a = 0; a < m; a++) { const on = rnd(k.seed + i * 3.1, 40 + a) < 0.24; w.face((a * w.L) / m, ((a + 1) * w.L) / m, 0, y0, g1, on ? P(LAYER.gate, [3, 4, 7, 0][off % 4]) : skin, wall, on ? 1 : 2, on ? 1 : 1.25, u + a); } else w.face(0, w.L, 0, y0, g1, skin, wall, thirds, 1.25, u);
      if (band > g1 + 0.1) w.face(0, w.L, 0, g1, band, skin, wall, thirds, (band - g1) / 3, u); if (band < top - 0.1) w.face(0, w.L, 0, band, top, w.L > 8 ? P(LAYER.industrial, 3) : skin, wall, m, 1, u);
    });
  } else {
    const kind = Math.floor(k.estate * 4), modern = home && (k.win === 'tall' || (!k.seen && r(37) > 0.93)), want = k.balcony ?? (home ? (['loggia', 'single', 'loggia', 'row'] as const)[(kind + (r(38) < 0.25 ? 1 : 0)) % 4] : house && r(39) < 0.6 ? 'single' : 'none');
    const st: Style = modern ? { rail: 'glass', railC: '#dfe6e6', slab: WHITE, depth: 1.5 } : home ? { rail: (['solid', 'bars', 'panel', 'solid'] as const)[(kind + Math.floor(r(40) * 1.4)) % 4], railC: '', slab: CONCRETE, depth: 1.2 } : { rail: r(41) < 0.5 ? 'bars' : 'solid', railC: '', slab: CONCRETE, depth: 1.15 };
    if (!st.railC) st.railC = st.rail === 'bars' ? ['#54585a', '#6d4a34', '#8a8f91'][Math.floor(r(42) * 3)] : k.seen || (home && r(43) < 0.45) ? k.accent : [WHITE, CONCRETE, wall][Math.floor(r(43) * 3)];
    const big = k.win === 'strip' ? P(LAYER.ribbon, near(k.accent)) : modern ? LAYER.modern + paint(near(k.accent), 2) : k.win === 'small' ? P(LAYER.small) : house && k.shutters !== 'none' && k.shutters !== 'roller' && (k.shutters || r(44) < 0.5) ? P(LAYER.house) : t === 'old' && k.shutters !== 'roller' ? P(k.shutters === 'none' ? LAYER.framed : LAYER.old) : P(LAYER.villa);
    const work = t === 'glass' ? LAYER.curtain : t === 'school' ? P(k.win === 'strip' || r(45) < 0.45 ? LAYER.ribbon : LAYER.civic, near(k.accent)) : t === 'office' ? P(k.win === 'strip' || r(45) < 0.5 ? LAYER.ribbon : r(46) < 0.5 ? LAYER.office : LAYER.villa, near(k.accent)) : 0, small = P(LAYER.small);
    const stairs = home && !modern && r(47) < 0.7 ? P(LAYER.stair) : small, stairC = home && r(48) < 0.3 ? k.accent : undefined, bay = t === 'old' ? 2.9 : home ? 3.15 : 3.4, ends = home && r(49) < 0.35 ? k.accent : wall, street = r(50) < 0.5;
    lines.forEach((w, wi) => {
      const m = Math.max(1, Math.round(w.L / bay)), along = Math.abs(w.ux * main.ux + w.uz * main.uz) > 0.8, front = along && w.n[0] * main.n[0] + w.n[2] * main.n[2] > 0 === street, end = home && t !== 'tower' && !along && w.L < 17 && longest > w.L * 1.3, seed = (i: number) => rnd(k.seed + wi * 5.7, i), side = !along && w.L < 9 && t === 'old', c = end ? ends : wall;
      let axes: Axis[] = [];
      if (w.L < 1.9) { w.face(0, w.L, 0, y0, top, blank, c); return; }
      if (work) for (let i = 0; i < m; i++) axes.push({ l: work, g: i === m >> 1 && front && !shop ? P(LAYER.entry, 4) : work });
      else if (end) for (let i = 0; i < m; i++) axes.push({ l: m > 2 && i === m >> 1 && r(51) < 0.6 ? small : m > 3 && r(52) < 0.3 && (i === 0 || i === m - 1) ? big : blank });
      else if (home) { // staircase every five or six axes, balconies mirrored about it
        const parts = Math.max(1, Math.round(m / 5.5)), hang: Axis['r'] = want === 'loggia' || (want === 'corner' && !modern) ? 'L' : want === 'none' ? undefined : 'B', both = t === 'tower' || r(53) < 0.3, way = Math.floor(r(54) * 3);
        for (let i = 0; i < m; i++) {
          const p = Math.floor((i * parts) / m), a0 = Math.ceil((p * m) / parts), a1 = Math.ceil(((p + 1) * m) / parts), mid = (a0 + a1 - 1) / 2, far = Math.abs(i - mid); let a: Axis = { l: big, g: big };
          if (front && m > 2 && far < 0.6 && i <= mid) a = { l: stairs, g: P(LAYER.entry, 4), c: stairC }; else if (front && far < 1.7 && m > 4 && !modern) a = { l: P(LAYER.block) };
          if ((!front || both) && hang && m > 1 && a.l !== stairs) { const inner = m < 4 || (i > 0 && i < m - 1), on = want === 'corner' ? i === 0 || i === m - 1 : want === 'row' ? inner : way === 0 ? far < 1.1 : way === 1 ? far > (a1 - a0) / 2 - 1.2 && inner : i % 3 === 1; if (on) a = { l: modern ? big : P(LAYER.french), g: big, r: hang }; }
          axes.push(a);
        }
      } else { // houses: windows where rooms want them, one balcony, a door and perhaps a garage
        for (let i = 0; i < m; i++) { const z = seed(i); axes.push({ l: z < (side ? 0.6 : 0.1) ? blank : !side && z < 0.24 ? small : big }); if (t === 'old' && !side) axes[i].g = P(LAYER.barred); }
        if (w === main) {
          if (want !== 'none' && t !== 'old' && n > 1) { const all = want === 'row', a0 = all ? 0 : Math.floor(seed(60) * Math.max(1, m - 1)), a1 = all ? m : Math.min(m, a0 + 1 + Math.floor(seed(61) * 2.4)); axes = axes.map((a, i) => (i >= a0 && i < a1 ? { l: P(LAYER.french), r: want === 'loggia' ? 'L' : 'B', g: a.l } : a)); }
          if (!shop) { const at = Math.floor(seed(62) * m); axes[at].g = P(t === 'old' || t === 'farm' ? (w.L > 11 && r(63) < 0.45 ? LAYER.portal : LAYER.olddoor) : LAYER.entry, t === 'old' ? acc : 1); if (house && m > 2 && (k.ground === 'garage' || (!k.ground && r(64) < 0.35))) axes[at === 0 ? m - 1 : 0].g = P(LAYER.garage, [1, 3, 4, 3][off % 4]); }
        }
      }
      let lo = g0, floors = n; const next = () => { lo = g0 + fh; floors = n - 1; };
      if (shop) {
        const s1 = Math.min(top, y0 + 3.8), rest = top - s1; if (along || w.L > 6) shopfront(w, y0, s1, P(0, Math.floor(r(36) * 8)), c, Math.max(1, Math.round(w.L / 3.3)), off); else w.face(0, w.L, 0, y0, s1, blank, c); if (rest < 1.2) { if (rest > 0) w.face(0, w.L, 0, s1, top, blank, c); return; }
        lo = s1; const f = rest / Math.max(1, n - 1); floors = n > 1 && f > 2.3 && f < 4.4 ? n - 1 : Math.max(1, Math.round(rest / nominal));
      } else {
        const base = home ? '#b8b4ab' : k.ground === 'stone' ? '#b1a897' : t === 'old' ? '#bdb4a4' : '#c2beb5';
        if (cellar) w.face(0, w.L, 0, y0, g0, LAYER.cellar, base, Math.max(1, Math.round(w.L / 3.1)), 1, off); else { w.face(0, w.L, 0, y0, ground, blank, base); if (w.L > 2.4 && k.ground !== 'glass') w.face(0, w.L, 0.025, y0, ground + (t === 'old' ? 0.45 : 0.3), k.ground === 'stone' ? LAYER.ashlar : blank, base, w.L / 2, 0.5); }
        if (k.ground === 'glass' || (k.ground === 'shops' && !end)) { if (k.ground === 'glass') w.face(0, w.L, 0, g0, g0 + fh, LAYER.curtain, c, m, 1, off); else shopfront(w, g0, g0 + fh, P(0, near(k.accent)), c, m, off); next(); }
        else if (k.ground === 'arcade' && along && w.L > 6) { const D = 2.2; shopfront(w, g0, g0 + fh, P(0, near(k.accent)), wall, m, off, -D); w.flat(0, w.L, -D, 0, g0 + fh, -1, WHITE); w.flat(0, w.L, -D, 0, g0, 1, CONCRETE); w.cheek(0, -D, 0, g0, g0 + fh, 1, wall); w.cheek(w.L, -D, 0, g0, g0 + fh, -1, wall); for (let i = 1; i < m; i += 2) { const s = (i * w.L) / m; w.box(s - 0.2, s + 0.2, -0.45, 0, g0, g0 + fh, CONCRETE, false); w.face(s - 0.2, s + 0.2, -0.45, g0, g0 + fh, blank, CONCRETE, 1, 1, 0, 0, -1); } next(); }
        else if (axes.some((a) => a.r || (a.g !== undefined && a.g !== a.l))) { dress(w, axes, g0, g0 + fh, 1, c, st, off, true); next(); const W = w.L / m; if (fine.on && !cellar) axes.forEach((a, i) => { if (a.g !== undefined && Math.floor(a.g) === LAYER.entry) w.box((i + 0.5) * W - 1.1, (i + 0.5) * W + 1.1, 0, 1.15, g0 + 2.4, g0 + 2.55, home ? CONCRETE : WHITE); }); }
      }
      if (floors > 0) dress(w, axes, lo, top, floors, c, st, off);
      if (!fine.on || w.L < 7) return;
      if (home || house || t === 'old') for (const s of along && w.L > 24 ? [0.22, w.L - 0.22] : [w.L - 0.22]) { const z = t === 'old' ? '#6f6256' : r(55) < 0.5 ? '#9a9c9b' : '#7a5a48'; w.face(s - 0.05, s + 0.05, 0.12, y0 + 0.4, top, blank, z); w.cheek(s - 0.05, 0, 0.12, y0 + 0.4, top, -1, z); w.cheek(s + 0.05, 0, 0.12, y0 + 0.4, top, 1, z); } // rain pipe
      if (home && !modern && along && !front && floors > 0) for (let i = 0; i < m; i++) if (!axes[i].r && seed(70 + i) < 0.22) { const s = ((i + 0.86) * w.L) / m, y = lo + (Math.floor(seed(90 + i) * floors) + 0.12) * ((top - lo) / floors); w.box(s - 0.38, s + 0.34, 0, 0.34, y, y + 0.56, '#dcdedd'); } // air conditioner
    });
  }
  // ---------- roof ----------
  slab(out, b, top, top, roof, tiled ? 0 : k.estate < 0.6 || area > 500 ? GRAVEL : BITUMEN);
  if (hood) { mansard(out, b, top, roof); return; }
  if (!tiled) { if (b.k !== 4 && b.k !== 5) flatRoof(out, b, top, y0, home || t === 'office' || t === 'school', k); return; }
  const skin = t === 'hall' && !clay ? LAYER.seam : LAYER.tiles, chimneys = shed || t === 'hall' || t === 'church' ? 0 : home ? 9 : r(56) < 0.4 ? 2 : 1;
  pitched(out, b.q!.map((v) => v / 10), top, b.y! / 10, roof, wall, shape, skin, chimneys, r(57));
  for (const g of q.u ?? []) pitched(out, g.slice(0, 8).map((v) => v / 10), top, g[8] / 10, roof, wall, g[9], skin, 0, 0);
}

export function slab(out: Builder, b: Building, lo: number, y: number, color: THREE.Color, code = 0) {
  const pts = (r: number[]) => { const v: THREE.Vector2[] = []; for (let i = 0; i < r.length; i += 2) v.push(new THREE.Vector2(r[i] / 10, r[i + 1] / 10)); return v; };
  if (code) { const g = color.r * 0.3 + color.g * 0.55 + color.b * 0.15; color = color.clone().lerp(new THREE.Color().setRGB(g, g, g), 0.75); } // gravel and felt are grey, a red scan is only light from next door
  const outer = pts(b.p), holes = (b.h ?? []).map(pts), all = [outer, ...holes].flat();
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outer, holes)) {
    const p = [all[i], all[j], all[k]];
    out.tri([p[0].x, y, p[0].y], [p[1].x, y, p[1].y], [p[2].x, y, p[2].y], [0, 1, 0], p.map((q) => [q.x / 6, q.y / 6]), LAYER.plain + code, color);
    if (lo < y) out.tri([p[0].x, lo, p[0].y], [p[1].x, lo, p[1].y], [p[2].x, lo, p[2].y], [0, -1, 0], p.map((q) => [q.x / 6, q.y / 6]), LAYER.plain, '#9a9a96');
  }
  if (lo < y) for (let i = 0; i < outer.length; i++) {
    const a = outer[i], c = outer[(i + 1) % outer.length], L = Math.hypot(c.x - a.x, c.y - a.y) || 1, cx = (a.x + c.x) / 2, cz = (a.y + c.y) / 2;
    let n = [(c.y - a.y) / L, 0, -(c.x - a.x) / L];
    const mx = outer.reduce((s, q) => s + q.x, 0) / outer.length, mz = outer.reduce((s, q) => s + q.y, 0) / outer.length;
    if ((cx - mx) * n[0] + (cz - mz) * n[2] < 0) n = n.map((v) => -v);
    out.quad([a.x, lo, a.y], [c.x, lo, c.y], [c.x, y, c.y], [a.x, y, a.y], n, 1, 1, LAYER.plain, color);
  }
}

/** Edge of a flat roof: either a low wall with a metal cap, or the thin slab standing out that the sixties loved. On top a lift house, vents and hatches. */
export function flatRoof(out: Builder, b: Building, top: number, y0: number, eaves: boolean, k: Look) {
  const r = b.p, size = areaOf(r); let area = 0, cx = 0, cz = 0;
  for (let i = 0; i < r.length; i += 2) { const o = (i + 2) % r.length; area += r[i] * r[o + 1] - r[o] * r[i + 1]; cx += r[i] / 10; cz += r[i + 1] / 10; }
  if (size < 30) return; const s = area > 0 ? 1 : -1, thin = eaves && k.estate < 0.45, h = thin ? 0.24 : 0.42, t = thin ? 0.5 : 0.28, o_ = thin ? 0.45 : 0.04, cap = thin ? '#dedbd3' : '#a9aaa8', under = top - (thin ? 0.02 : 0.05);
  for (let i = 0; i < r.length; i += 2) {
    const o = (i + 2) % r.length, ax = r[i] / 10, az = r[i + 1] / 10, bx = r[o] / 10, bz = r[o + 1] / 10, L = Math.hypot(bx - ax, bz - az); if (L < 0.3) continue;
    const w = new Wall(out, ax, az, bx, bz, [((bz - az) / L) * s, 0, (-(bx - ax) / L) * s], L), e = thin ? o_ : 0;
    w.face(-e, L + e, o_, under, top + h, LAYER.plain, thin ? cap : b.w); w.flat(-e, L + e, -t, o_, top + h, 1, cap); w.face(0, L, -t, top, top + h, LAYER.plain, cap, 1, 1, 0, 0, -1); w.flat(-e, L + e, 0, o_, under, -1, cap);
  }
  if (size > 160 && top - y0 > 5) { // along the middle: a stair head over every staircase, chimneys and vents between them
    let long = 0, turn = 0; for (let i = 0; i < r.length; i += 2) { const o = (i + 2) % r.length, dx = r[o] - r[i], dz = r[o + 1] - r[i + 1], L = Math.hypot(dx, dz) / 10; if (L > long) { long = L; turn = Math.atan2(dz, dx); } }
    cx /= r.length / 2; cz /= r.length / 2; const free = (x: number, z: number) => inside(r, x, z) && !(b.h ?? []).some((h) => inside(h, x, z)), ux = Math.cos(turn), uz = Math.sin(turn), at = (a: number, d: number, e: number, f: (x: number, z: number) => void) => { const x = cx + ux * a - uz * d, z = cz + uz * a + ux * d; if ([[e, e], [-e, e], [e, -e], [-e, -e]].every(([p, q]) => free(x + p, z + q))) f(x, z); };
    const n = Math.max(1, Math.min(7, Math.round(long / 17))), step = long / n, high = top - y0 > 8 && eaves; for (let i = 0; i < n; i++) {
      const a = (i + 0.5 - n / 2) * step; if (high) at(a, 0, 2.2, (x, z) => { out.box(x, top, z, 1.9, top + 2.3, 1.5, turn, b.w); out.box(x, top + 2.3, z, 2.1, top + 2.45, 1.7, turn, '#a3a4a2'); }); else at(a, 0, 1, (x, z) => out.box(x, top, z, 0.9, top + 0.5, 0.7, turn, '#c3cacd'));
      for (const [e, d] of [[0.3, 1.4], [-0.3, -1.6]]) at(a + e * step, d, 0.9, (x, z) => { const q = (i + (d > 0 ? 1 : 0)) % 2; out.box(x, top, z, q ? 0.75 : 0.35, top + (q ? 1.25 : 0.8), 0.35, turn, q ? '#b9b2a8' : '#a9afb1'); if (fine.on && q) out.box(x, top + 1.25, z, 0.85, top + 1.34, 0.45, turn, '#8d8f8f'); });
    }
  }
}
function inside(r: number[], x: number, z: number) { let on = false; x *= 10; z *= 10; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) on = !on; return on; }

/** Low tiled roof on any outline: eaves all round, slopes drawn in towards the middle. */
function mansard(out: Builder, b: Building, top: number, roof: THREE.Color) {
  const rings = [b.p, ...(b.h ?? [])].map((g) => { const p: number[][] = []; for (let i = 0; i < g.length; i += 2) p.push([g[i] / 10, g[i + 1] / 10]); return p; }), size = areaOf(b.p), built = rings.slice(1).reduce((m, _, i) => m - areaOf(b.h![i]), size), round = rings.reduce((m, p) => m + p.reduce((l, q, i) => l + Math.hypot(q[0] - p[(i + 1) % p.length][0], q[1] - p[(i + 1) % p.length][1]), 0), 0);
  let gap = 99; const reach = (P: number[][], Q: number[][]) => { for (const p of P) Q.forEach((a, i) => { const c = Q[(i + 1) % Q.length], dx = c[0] - a[0], dz = c[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); gap = Math.min(gap, Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1])); }); }; for (const h of rings.slice(1)) { reach(h, rings[0]); reach(rings[0], h); } // slopes from both sides must not cross
  const inset = rings.length > 1 ? Math.max(0.3, Math.min(3.4, (built / round) * 0.75, gap * 0.42)) : Math.min(3.4, Math.sqrt(size) * 0.2), rise = inset * 0.5, inner: number[][][] = [];
  rings.forEach((P, ri) => {
    const n = P.length; let area = 0; P.forEach((p, i) => { const q = P[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }); if (ri && Math.abs(area) < 24) return; const s = (area > 0 ? 1 : -1) * (ri ? -1 : 1); // round a yard the slopes fall inwards
    const off = (d: number) => P.map((p, i) => { const a = P[(i + n - 1) % n], c = P[(i + 1) % n], L0 = Math.hypot(p[0] - a[0], p[1] - a[1]) || 1, L1 = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1, n0 = [((p[1] - a[1]) / L0) * s, (-(p[0] - a[0]) / L0) * s], n1 = [((c[1] - p[1]) / L1) * s, (-(c[0] - p[0]) / L1) * s], k = Math.max(0.45, 1 + n0[0] * n1[0] + n0[1] * n1[1]); return [p[0] + ((n0[0] + n1[0]) / k) * d, p[1] + ((n0[1] + n1[1]) / k) * d]; }), E = off(0.5), I = off(-inset); inner.push(I);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = E[i], c = E[j], e = I[j], f = I[i], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.2) continue; const nx = ((c[1] - a[1]) / L) * s, nz = (-(c[0] - a[0]) / L) * s, h = Math.hypot(rise, inset + 0.5);
      out.quad([a[0], top, a[1]], [c[0], top, c[1]], [c[0], top + 0.16, c[1]], [a[0], top + 0.16, a[1]], [nx, 0, nz], 1, 1, LAYER.plain, '#8a7a6a'); out.quad([a[0], top, a[1]], [c[0], top, c[1]], [P[j][0], top, P[j][1]], [P[i][0], top, P[i][1]], [0, -1, 0], 1, 1, LAYER.plain, '#a08c78');
      out.quad([a[0], top + 0.16, a[1]], [c[0], top + 0.16, c[1]], [e[0], top + 0.16 + rise, e[1]], [f[0], top + 0.16 + rise, f[1]], [(nx * rise) / h, (inset + 0.5) / h, (nz * rise) / h], L / 2, h / 2, LAYER.tiles, roof); }
  });
  const flat = inner.map((I) => I.flat().map((v) => v * 10)), I = inner[0], P = rings[0], n = P.length; slab(out, { ...b, p: flat[0], h: flat.length > 1 ? flat.slice(1) : undefined }, top + 0.14 + rise, top + 0.16 + rise, roof);
  if (size > 70 && rings.length < 2) { const c = I.reduce((q, p) => [q[0] + p[0] / n, q[1] + p[1] / n], [0, 0]), t = Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]); for (const d of size > 260 ? [-3, 3] : [0.8]) chimney(out, c[0] + Math.cos(t) * d, c[1] + Math.sin(t) * d, top + rise, top + rise + 1.3, t, size % 2 < 1); }
}

/** Brick or rendered, with a small tiled lid. */
function chimney(out: Builder, x: number, z: number, lo: number, hi: number, turn: number, brick: boolean) {
  out.box(x, lo, z, 0.38, hi, 0.28, turn, brick ? '#b8694c' : '#d6cbb9', brick ? LAYER.brick : LAYER.plain); out.box(x, hi, z, 0.46, hi + 0.09, 0.36, turn, '#b9a894'); if (fine.on) { out.box(x, hi + 0.09, z, 0.26, hi + 0.26, 0.18, turn, '#4c4541'); out.box(x, hi + 0.26, z, 0.48, hi + 0.33, 0.38, turn, '#a4573f'); }
}

/** Pitched roof on a rectangle. `shape` 1 gable, 2 hip, 3 shed, and then the first side runs with the ridge; without it the long side does and near-square houses get a hip. */
export function pitched(out: Builder, q: number[], eave: number, ridge: number, color: THREE.Color, wall: string, shape: number | undefined, layer: number, chimneys: number, r: number) {
  const P = [0, 1, 2, 3].map((i) => [q[i * 2], q[i * 2 + 1]]), d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  if (!shape && d(P[0], P[1]) < d(P[1], P[2])) P.push(P.shift()!); // P0-P1 is now a long side
  const L = d(P[0], P[1]) || 0.1, W = d(P[1], P[2]) || 0.1, o = 0.55, hip = shape ? shape === 2 : L / W < 1.25, rise = Math.max(0.05, ridge - eave);
  const u = [(P[1][0] - P[0][0]) / L, (P[1][1] - P[0][1]) / L], v = [(P[2][0] - P[1][0]) / W, (P[2][1] - P[1][1]) / W], c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2];
  const at = (a: number, b: number, y: number) => [c[0] + u[0] * a + v[0] * b, y, c[1] + u[1] * a + v[1] * b], N = (b: number, a = 0) => [u[0] * a + v[0] * b, 0, u[1] * a + v[1] * b], soffit = '#a08c78', edge = '#8a7a6a';
  if (shape === 3) { // one slope, low along P0-P1, high along P2-P3
    const sl = Math.hypot(rise, W), k = rise / W, el = L / 2 + 0.3, lo = eave - k * o, hi = ridge + k * 0.25, a = -W / 2 - o, z = W / 2 + 0.25, n = [(-v[0] * rise) / sl, W / sl, (-v[1] * rise) / sl];
    out.quad(at(-el, a, lo + 0.08), at(el, a, lo + 0.08), at(el, z, hi + 0.08), at(-el, z, hi + 0.08), n, el, (sl + o) / 2, layer, color); out.quad(at(-el, a, lo), at(el, a, lo), at(el, z, hi), at(-el, z, hi), n.map((q) => -q), 1, 1, LAYER.plain, soffit);
    out.quad(at(-el, a, lo), at(el, a, lo), at(el, a, lo + 0.08), at(-el, a, lo + 0.08), N(-1), 1, 1, LAYER.plain, edge); out.quad(at(-el, z, hi), at(el, z, hi), at(el, z, hi + 0.08), at(-el, z, hi + 0.08), N(1), 1, 1, LAYER.plain, edge);
    out.quad(at(-L / 2, W / 2, eave), at(L / 2, W / 2, eave), at(L / 2, W / 2, ridge), at(-L / 2, W / 2, ridge), N(1), 1, 1, LAYER.plain, wall); for (const s of [-1, 1]) out.tri(at((s * L) / 2, -W / 2, eave), at((s * L) / 2, W / 2, eave), at((s * L) / 2, W / 2, ridge), N(0, s), [[0, 0], [1, 0], [1, 1]], LAYER.plain, wall); return;
  }
  const drop = (rise * o) / (W / 2), low = eave - drop + 0.1, el = L / 2 + (hip ? o : 0.35), ew = W / 2 + o, rl = hip ? Math.max(0.3, (L - W) / 2 + 0.3) : el, top = ridge + 0.1, slope = Math.hypot(top - low, ew);
  for (const s of [-1, 1]) {
    const n = [(v[0] * s * (top - low)) / slope, ew / slope, (v[1] * s * (top - low)) / slope], A = at(-el, s * ew, low), B = at(el, s * ew, low), C = at(rl, 0, top), D = at(-rl, 0, top), i = (el - rl) / 2, h = slope / 2;
    out.tri(A, B, C, n, [[0, 0], [el, 0], [el - i, h]], layer, color); out.tri(A, C, D, n, [[0, 0], [el - i, h], [i, h]], layer, color);
    if (hip) { const run = el - rl, sl = Math.hypot(top - low, run); out.tri(at(s * el, -ew, low), at(s * el, ew, low), at(s * rl, 0, top), [(u[0] * s * (top - low)) / sl, run / sl, (u[1] * s * (top - low)) / sl], [[0, 0], [ew, 0], [ew / 2, sl / 2]], layer, color); out.quad(at(s * el, -ew, low - 0.12), at(s * el, ew, low - 0.12), at(s * el, ew, low), at(s * el, -ew, low), N(0, s), 1, 1, LAYER.plain, edge); }
    else { out.tri(at((s * L) / 2, -W / 2, eave), at((s * L) / 2, W / 2, eave), at((s * L) / 2, 0, ridge + 0.04), N(0, s), [[0, 0], [1, 0], [0.5, 1]], LAYER.plain, wall); for (const t of [-1, 1]) { out.quad(at(s * el, t * ew, low - 0.14), at(s * el, 0, top - 0.14), at(s * el, 0, top), at(s * el, t * ew, low), N(0, s), 1, 1, LAYER.plain, edge); if (fine.on) out.quad(at((s * L) / 2, t * ew, low - 0.14), at(s * el, t * ew, low - 0.14), at(s * el, 0, top - 0.14), at((s * L) / 2, 0, top - 0.14), [0, -1, 0], 1, 1, LAYER.plain, soffit); } }
    out.quad(at(-el, s * ew, low - 0.14), at(el, s * ew, low - 0.14), at(el, s * ew, low + 0.02), at(-el, s * ew, low + 0.02), N(s), 1, 1, LAYER.plain, '#8d7565'); // gutter
    out.quad(at(-el, s * ew, low - 0.14), at(el, s * ew, low - 0.14), at(el, (s * W) / 2, low - 0.14), at(-el, (s * W) / 2, low - 0.14), [0, -1, 0], 1, 1, LAYER.plain, soffit);
  }
  const turn = Math.atan2(u[1], u[0]); if (fine.on && layer === LAYER.tiles && rl > 0.6) out.box(c[0], top - 0.05, c[1], rl, top + 0.07, 0.12, turn, `#${color.clone().multiplyScalar(0.8).getHexString()}`);
  if (chimneys && L > 6 && W > 5) { const n = chimneys > 2 ? Math.max(1, Math.round(L / 9)) : chimneys; for (let i = 0; i < n; i++) { const a = n > 2 ? ((i + 0.5) / n - 0.5) * L * 0.92 : (i ? -0.24 : 0.2) * L, b = (r < 0.5 ? 1 : -1) * W * 0.1, p = at(a, b, 0), y = ridge - rise * 0.2; chimney(out, p[0], p[2], y - 0.7, ridge + 0.75, turn, chimneys > 2 || r < 0.45); } }
}
