import type { Area, City, Way } from './data';
import { photoUrl } from './data';
import { bySquare } from './props';
import { plot, type Plot } from './streets';

/** Ground texture of one square: aerial photo below, crisp streets on top. */
export class Painter {
  private ways: Way[][] = [];
  private areas: Area[][] = [];
  private bays: number[][];
  private photos = new Map<string, Promise<HTMLImageElement | null>>();
  constructor(private city: City) {
    const c = city, n = c.nx * c.nz;
    for (let i = 0; i < n; i++) { this.ways.push([]); this.areas.push([]); }
    const spread = <T>(xs: Iterable<[number, number]>, item: T, to: T[][], pad: number) => {
      let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (const [x, z] of xs) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      for (let i = Math.max(0, Math.floor((x0 - pad - c.x0) / c.chunk)); i <= Math.min(c.nx - 1, Math.floor((x1 + pad - c.x0) / c.chunk)); i++)
        for (let j = Math.max(0, Math.floor((z0 - pad - c.z0) / c.chunk)); j <= Math.min(c.nz - 1, Math.floor((z1 + pad - c.z0) / c.chunk)); j++) to[j * c.nx + i].push(item);
    };
    const flat = (p: number[]) => { const o: [number, number][] = []; for (let i = 0; i < p.length; i += 2) o.push([p[i] / 10, p[i + 1] / 10]); return o; };
    for (const w of c.ways) if (!w.b) spread(w.i.map((i) => [c.nodes[i * 2] / 10, c.nodes[i * 2 + 1] / 10] as [number, number]), w, this.ways, 12);
    for (const a of c.areas) spread(flat(a.p), a, this.areas, 1);
    this.bays = bySquare(c, c.props.bays, 3);
  }

  private photo(i: number, j: number) {
    const k = `${i}_${j}`;
    let p = this.photos.get(k);
    if (!p) {
      const im = new Image(); im.src = photoUrl(i, j);
      p = im.decode().then(() => im, () => null);
      this.photos.set(k, p);
    }
    return p;
  }

  /** Where grass grows, on a 1 m grid, with its colour: 4 bytes per cell, the last one says yes. */
  private lawn(photo: HTMLCanvasElement, mask: HTMLCanvasElement) {
    const n = 256, get = (c: HTMLCanvasElement) => { const v = document.createElement('canvas'); v.width = v.height = n; const q = v.getContext('2d', { willReadFrequently: true })!; q.drawImage(c, 0, 0, n, n); return q.getImageData(0, 0, n, n).data; }, a = get(photo), b = get(mask), lin = (v: number) => (v / 255) ** 2.2;
    for (let i = 0; i < a.length; i += 4) { const r = lin(a[i]), g = lin(a[i + 1]), l = lin(a[i + 2]) * 0.72, lum = r * 0.3 + g * 0.55 + l * 0.15; a[i + 3] = b[i] < 60 && b[i + 1] < 60 && b[i + 2] < 60 && ((g - Math.max(r, l)) / (lum + 0.01) > 0.03 || lum < 0.05) ? 255 : 0; }
    return a;
  }

  /** Photo of the land, and a mask. Red asphalt, green paving, red+green gravel, blue water; blue on top of a surface is paint, kerb or sleepers.
   *  A quarter of a second colour is a finer hint: red + a little blue = footway asphalt, red + a little green = setts, a little green alone = planted, paint + a little green = yellow. */
  async paint(i: number, j: number, size: number) {
    const im = await this.photo(i, j), c = this.city, x0 = c.x0 + i * c.chunk, z0 = c.z0 + j * c.chunk, n = j * c.nx + i;
    const sheet = (px: number) => { const cv = document.createElement('canvas'); cv.width = cv.height = px; return cv.getContext('2d')!; };
    const small = Math.min(1024, Math.max(128, size / 2)), k = small / c.chunk, h = sheet(small), g = sheet(size), m = size / c.chunk;
    h.fillStyle = '#707a5c'; h.fillRect(0, 0, small, small); h.imageSmoothingQuality = 'high';
    if (im) h.drawImage(im, -k, -k, small + 2 * k, small + 2 * k);
    h.setTransform(k, 0, 0, k, -x0 * k, -z0 * k);
    g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.setTransform(m, 0, 0, m, -x0 * m, -z0 * m); g.lineJoin = g.lineCap = 'round';

    const ring = (q: CanvasRenderingContext2D, p: number[]) => { for (let t = 0; t < p.length; t += 2) t ? q.lineTo(p[t] / 10, p[t + 1] / 10) : q.moveTo(p[t] / 10, p[t + 1] / 10); q.closePath(); };
    const area = (q: CanvasRenderingContext2D, a: Area, col: string) => { q.beginPath(); ring(q, a.p); a.h.forEach((r) => ring(q, r)); q.fillStyle = col; q.fill('evenodd'); };
    const MASK: Record<string, string> = { water: '#00f', plaza: '#0f0', parking: '#f00', track: '#000', pitch: '#000', pool: '#00f' }, LAND: Record<string, string> = { track: '#b0543e', pitch: '#66904a' };
    for (const t of ['water', 'plaza', 'parking', 'track', 'pitch', 'pool']) for (const a of this.areas[n]) if (a.k === t) { area(g, a, MASK[t]); if (LAND[t]) area(h, a, LAND[t]); }

    const line = (w: Way) => { w.i.forEach((q, s) => { const x = c.nodes[q * 2] / 10, z = c.nodes[q * 2 + 1] / 10; s ? g.lineTo(x, z) : g.moveTo(x, z); }); };
    const stroke = (test: (k: string, w: Way) => number, color: string, dash: number[] = [], cap: CanvasLineCap = 'round') => {
      g.strokeStyle = color; g.setLineDash(dash); g.lineCap = cap;
      for (const w of this.ways[n]) { const t = test(c.kinds[w.k], w); if (t > 0) { g.lineWidth = t; g.beginPath(); line(w); g.stroke(); } }
      g.setLineDash([]); g.lineCap = 'round';
    };
    const ASPH = '#f00', WALK = '#ff0038', PAINT = '#f0f', YELLOW = '#ff38ff', PAVE = '#0f0', KERB = '#0ff', GRAVEL = '#ff0', WOOD = '#fff', SETT = '#ff3800', PLANT = '#003800';
    stroke((q) => (q === 'rail' ? 4 : 0), GRAVEL); if (m >= 2) stroke((q, w) => (q === 'rail' && !w.r ? 2.6 : 0), WOOD, [0.26, 0.38], 'butt');
    const p = await plot(n);
    if (p) this.streets(g, p, m, x0, z0, { a: WALK, p: PAVE, s: SETT, g: GRAVEL, t: PAVE, b: PLANT, w: ASPH }, { ASPH, PAINT, YELLOW, KERB, SETT, PLANT }, n);
    return { photo: h.canvas, mask: g.canvas, lawn: size >= 1024 ? this.lawn(h.canvas, g.canvas) : null };
  }

  /** Paths, islands, carriageway and road paint of one square, from streets.json. */
  private streets(g: CanvasRenderingContext2D, p: Plot, m: number, x0: number, z0: number, S: Record<string, string>, C: Record<'ASPH' | 'PAINT' | 'YELLOW' | 'KERB' | 'SETT' | 'PLANT', string>, n: number) {
    g.save(); g.translate(x0, z0);
    const run = (l: number[]) => { for (let t = 0; t < l.length; t += 2) t ? g.lineTo(l[t], l[t + 1]) : g.moveTo(l[t], l[t + 1]); }, ring = (l: number[]) => { run(l); g.closePath(); };
    const lines = (ls: number[][], w: number, col: string, dash: number[] = [], shift = 0) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash); g.lineDashOffset = shift; g.lineCap = 'butt'; g.beginPath(); ls.forEach(run); g.stroke(); g.setLineDash([]); g.lineDashOffset = 0; g.lineCap = 'round'; };
    // paths and sidewalks, with a thin stone edge
    for (const edge of [true, false]) for (const t of ['g', 's', 'p', 't', 'a']) for (const q of p.paths) if (q.s === t && !(edge && t === 'g')) { g.strokeStyle = edge ? C.KERB : S[t]; g.lineWidth = q.w + (edge ? 0.16 : 0); g.beginPath(); run(q.l); g.stroke(); if (!edge && t === 't') lines([q.l], q.w, C.KERB, [0.12, 0.28]); }
    for (const q of p.walks) { g.beginPath(); q.rings.forEach(ring); g.fillStyle = S[q.s]; g.fill('evenodd'); }
    for (const q of p.islands) if (q.s !== 'w') { g.beginPath(); ring(q.ring); g.fillStyle = q.s === 'g' ? C.PLANT : S[q.s]; g.fill(); } // g: planted here, gravel on paths
    for (const q of p.centres) { g.beginPath(); g.arc(q.x, q.z, q.r, 0, 7); g.fillStyle = q.s === 'g' ? C.PLANT : C.SETT; g.fill(); }
    // kerb stones along the asphalt, then the asphalt itself
    for (const poly of p.roads) for (const { ring: l, runs } of poly) { let i = 0; const N = l.length / 2; for (let q = 0; q < runs.length; q += 2) { const s = runs[q], e = i + runs[q + 1]; if (s === 1 || s === 2) { g.beginPath(); for (let t = i; t <= e; t++) { const a = (t % N) * 2; t > i ? g.lineTo(l[a], l[a + 1]) : g.moveTo(l[a], l[a + 1]); } g.strokeStyle = C.KERB; g.lineWidth = s === 1 ? 0.38 : 0.26; g.lineCap = 'butt'; g.stroke(); g.lineCap = 'round'; } i = e; } }
    for (const poly of p.roads) { g.beginPath(); poly.forEach((q) => ring(q.ring)); g.fillStyle = C.ASPH; g.fill('evenodd'); }
    // roundabouts with a planted middle: setts for the lorries, or white bars
    for (const q of p.centres) if (q.s === 'g') { g.strokeStyle = C.KERB; g.lineWidth = 0.17; g.beginPath(); g.arc(q.x, q.z, q.r - 0.08, 0, 7); g.stroke(); if (m >= 2 && p.islands.some((i) => i.s === 'w' && Math.hypot(i.ring[0] - q.x, i.ring[1] - q.z) < q.apron + 1.5)) { const k = Math.round(q.apron * 3.2); g.strokeStyle = C.PAINT; g.lineWidth = 0.4; g.lineCap = 'butt'; g.beginPath(); for (let i = 0; i < k; i++) { const a = (i / k) * 6.2832, e = a + 0.55 / q.apron; g.moveTo(q.x + Math.cos(a) * (q.r + 0.5), q.z + Math.sin(a) * (q.r + 0.5)); g.lineTo(q.x + Math.cos(e) * q.apron, q.z + Math.sin(e) * q.apron); } g.stroke(); g.lineCap = 'round'; } }
    if (m >= 2) {
      const M = (k: string) => p.marks[k] ?? [], thin = Math.max(0.13, 1.25 / m);
      lines(M('dash'), thin, C.PAINT, [3, 3]); lines(M('solid'), thin, C.PAINT); lines(M('edge'), thin, C.PAINT); lines(M('split'), thin, C.PAINT); lines(M('bike'), thin, C.PAINT, [1, 1]);
      for (const l of M('hatch')) { for (const o of [-0.85, 0.85]) lines([side(l, o)], thin, C.PAINT); g.save(); lines([l], 1.7, C.PAINT, [0.35, 1.5]); g.restore(); }
      for (const q of p.zebras) { const [ax, az, bx, bz] = q.l, L = Math.hypot(bx - ax, bz - az); if (q.bars) { lines([q.l], q.w + 0.1, C.ASPH); lines([q.l], q.w, C.PAINT, [0.5, 0.5], -(((L - 0.5) % 1) / 2)); } else for (const o of [-q.w / 2, q.w / 2]) lines([side(q.l, o)], 0.4, C.PAINT, [0.45, 0.45]); }
      lines(M('stop'), 0.5, C.PAINT); lines(M('give'), 0.5, C.PAINT, [0.5, 0.35]); lines(M('bus'), 0.16, C.YELLOW); lines(M('busline'), 0.16, C.YELLOW);
      for (const s of p.signs) if (s.k[1] === '_') { g.save(); g.translate(s.x, s.z); g.rotate((s.h * Math.PI) / 180); stamp(g, s.k.slice(2), C.PAINT); g.restore(); }
      g.strokeStyle = C.PAINT; g.lineWidth = thin; g.beginPath(); const l = this.bays[n]; // parking bays: lines between cars side by side, or between cars in a row
      for (let t = 0; t < l.length; t += 3) {
        const x = l[t] - x0, z = l[t + 1] - z0, a = (l[t + 2] * Math.PI) / 180, fx = Math.sin(a), fz = -Math.cos(a), row = [t - 3, t + 3].some((k) => { const dx = l[k] - l[t], dz = l[k + 1] - l[t + 1], d = Math.hypot(dx, dz); return d > 4.5 && d < 7 && Math.abs(dx * fx + dz * fz) > d * 0.93; });
        if (row) for (const e of [-2.9, 2.9]) { g.moveTo(x + fx * e - fz * 1.05, z + fz * e + fx * 1.05); g.lineTo(x + fx * e + fz * 1.05, z + fz * e - fx * 1.05); }
        else for (const e of [-1.27, 1.27]) { const px = x - fz * e, pz = z + fx * e; g.moveTo(px - fx * 2.45, pz - fz * 2.45); g.lineTo(px + fx * 2.45, pz + fz * 2.45); }
      }
      g.stroke();
    }
    g.restore();
  }
}

/** The same line, moved sideways. */
function side(l: number[], o: number) {
  const r: number[] = [], n = l.length / 2;
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1) * 2, b = Math.min(n - 1, i + 1) * 2, dx = l[b] - l[a], dz = l[b + 1] - l[a + 1], d = Math.hypot(dx, dz) || 1; r.push(l[i * 2] - (dz / d) * o, l[i * 2 + 1] + (dx / d) * o); }
  return r;
}
/** Arrows (l, s, r) and the bicycle, five metres long, pointing up. */
function stamp(g: CanvasRenderingContext2D, k: string, col: string) {
  g.strokeStyle = g.fillStyle = col; g.lineCap = 'butt'; g.lineJoin = 'miter';
  if (k === 'bike') { g.lineWidth = 0.12; g.beginPath(); for (const x of [-0.42, 0.42]) { g.moveTo(x + 0.26, 0.4); g.ellipse(x, 0.4, 0.26, 0.42, 0, 0, 7); } g.moveTo(-0.42, 0.4); g.lineTo(-0.2, -0.45); g.lineTo(0.28, -0.45); g.lineTo(0, 0.4); g.lineTo(-0.2, -0.45); g.moveTo(0.42, 0.4); g.lineTo(0.22, -0.8); g.lineTo(0.42, -0.85); g.stroke(); return; }
  const head = (x: number, y: number, a: number) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -1.3); g.lineTo(0.36, 0); g.lineTo(-0.36, 0); g.fill(); g.restore(); };
  g.lineWidth = 0.18; g.beginPath(); g.moveTo(0, 2.5); g.lineTo(0, k.includes('s') ? -1.2 : 0.2); g.stroke(); if (k.includes('s')) head(0, -1.2, 0);
  for (const [c, s] of [['l', -1], ['r', 1]] as const) if (k.includes(c)) { g.beginPath(); g.moveTo(0, 1.3); g.quadraticCurveTo(0, 0.1, s * 0.5, -0.1); g.stroke(); head(s * 0.45, -0.1, (s * Math.PI) / 2); }
}
