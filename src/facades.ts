import * as THREE from 'three';

/** Drawn (not photographed) wall patterns. One 128 px tile = one window bay, one floor. */
export const LAYER = { house: 0, block: 1, office: 2, industrial: 3, plain: 4, church: 5, shop: 6, tiles: 7, civic: 8, glass: 9, vitrine: 10, brick: 11, ashlar: 12, frit: 13, screen: 14, ribs: 15, curtain: 16, old: 17, noble: 18, arcade: 19, villa: 20, piano: 21, upper: 22, attic: 23, quoin: 24, garden: 25, bottega: 26, dentil: 27 } as const;
const S = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 256 : 512, K = S / 128;

/** Draws colour and height side by side. Glass is remembered separately so it can reflect and show rooms. */
function draw(layer: number, c: CanvasRenderingContext2D, h: CanvasRenderingContext2D, m: CanvasRenderingContext2D) {
  const fill = (g: CanvasRenderingContext2D, col: string, x: number, y: number, w: number, d: number) => { g.fillStyle = col; g.fillRect(x * K, y * K, w * K, d * K); };
  const box = (col: string, x: number, y: number, w: number, d: number, z = 0) => { fill(c, col, x, y, w, d); const v = 128 + z * 12; fill(h, `rgb(${v},${v},${v})`, x, y, w, d); fill(m, '#000', x, y, w, d); };
  const glass = (x: number, y: number, w: number, d: number) => { fill(c, '#8a9aa2', x, y, w, d); fill(h, 'rgb(74,74,74)', x, y, w, d); fill(m, '#fff', x, y, w, d); };
  const shade = (x: number, y: number, w: number, d: number, k = 0.4) => { c.fillStyle = `rgba(20,18,16,${k})`; c.fillRect(x * K, y * K, w * K, d * K); };
  box('#fff', 0, 0, 128, 128);
  const window_ = (x: number, y: number, w: number, d: number, bars: number[], frame = '#f4f1ea') => {
    shade(x - 3, y - 4, w + 6, 4, 0.25); box(frame, x - 3, y - 3, w + 6, d + 5, -1); glass(x, y, w, d);
    for (const b of bars) box(frame, x + b - 1.5, y, 3, d, -2);
    box('#d6cfc1', x - 6, y + d + 1, w + 12, 4, 3); shade(x - 5, y + d + 5, w + 10, 3, 0.3);
  };
  const poly = (col: string, p: number[][], z = 0) => { const v = 128 + z * 12; for (const [g, k] of [[c, col], [h, `rgb(${v},${v},${v})`], [m, '#000']] as const) { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x * K, y * K) : g.moveTo(x * K, y * K))); g.fillStyle = k; g.fill(); } };
  const round = (col: string | null, x: number, y: number, r: number, z = 0) => { const v = 128 + z * 12; for (const [g, k] of [[c, col ?? '#8a9aa2'], [h, col ? `rgb(${v},${v},${v})` : 'rgb(74,74,74)'], [m, col ? '#000' : '#fff']] as const) { g.beginPath(); g.arc(x * K, y * K, r * K, Math.PI, 0); g.fillStyle = k; g.fill(); } };
  /** Tall casement: two leaves, a fanlight, fine bars, white frame. */
  const casement = (x: number, y: number, w: number, d: number) => { box('#f7f3ea', x - 2, y - 2, w + 4, d + 4, -1); glass(x + 1, y + 1, w - 2, d - 2); box('#f7f3ea', x + w / 2 - 1.6, y, 3.2, d, -1.5); box('#f7f3ea', x, y + d * 0.27, w, 3, -1.5); for (const t of [0.51, 0.75]) box('#f7f3ea', x, y + d * t, w, 1.3, -2); shade(x, y, w, 3, 0.35); shade(x, y, 2.4, d, 0.2); };
  switch (layer) {
    case LAYER.house:
      window_(44, 34, 40, 54, [20]); box('#f4f1ea', 44, 52, 40, 2.4, -2);
      for (const x of [22, 88]) { box('#7a6048', x, 31, 18, 60, 2); for (let y = 35; y < 88; y += 4) { box('#5d4835', x + 2, y, 14, 1.6, 1); } } break;
    case LAYER.block:
      box('#ece7de', 0, 0, 128, 5, 2); shade(0, 5, 128, 2, 0.25); window_(16, 30, 40, 52, [20]); window_(72, 26, 38, 86, [19]); box('#cfc8bb', 72, 78, 38, 2, -1); break;
    case LAYER.office:
      box('#dbd6cc', 0, 0, 128, 18, 1); glass(0, 30, 128, 70); for (let x = 0; x < 128; x += 32) box('#b9bcbc', x, 28, 3, 74, 1); box('#b9bcbc', 0, 27, 128, 3, 1); box('#b9bcbc', 0, 52, 128, 2, 0); box('#c5c0b5', 0, 100, 128, 5, 3); shade(0, 105, 128, 3, 0.3); break;
    case LAYER.civic:
      box('#e6e1d7', 0, 0, 128, 4, 2); window_(30, 30, 68, 66, [22, 45]); box('#f0ede6', 30, 50, 68, 2.4, -2); break;
    case LAYER.industrial:
      for (let x = 0; x < 128; x += 8) { box('#eceae6', x, 0, 4, 128, 2); box('#d5d3ce', x + 4, 0, 4, 128, 0); }
      box('#b7bbbb', 0, 24, 128, 28, 1); for (let x = 2; x < 128; x += 21) glass(x, 27, 18, 22); break;
    case LAYER.church:
      box('#e9e3d6', 45, 10, 38, 88, 2); glass(50, 28, 28, 66);
      for (const [g, col] of [[c, '#8a9aa2'], [h, 'rgb(74,74,74)'], [m, '#fff']] as const) { g.beginPath(); g.arc(64 * K, 30 * K, 14 * K, Math.PI, 0); g.fillStyle = col; g.fill(); }
      box('#cfc8b9', 63, 16, 2, 78, -1); for (let y = 38; y < 92; y += 11) box('#cfc8b9', 50, y, 28, 1.4, -1); break;
    case LAYER.shop:
      box('#4f5557', 0, 0, 128, 28, 4); shade(0, 28, 128, 6, 0.55); glass(3, 34, 57, 84); glass(68, 34, 57, 84); box('#33393b', 60, 28, 8, 100, 1); box('#33393b', 0, 28, 3, 100, 1); box('#33393b', 125, 28, 3, 100, 1); box('#55585a', 0, 118, 128, 10, 1); break;
    case LAYER.glass: case LAYER.vitrine: glass(0, 0, 128, 128); break;
    case LAYER.brick: // one square metre: 4 bricks by 12 courses
      box('#fff', 0, 0, 128, 128, 0);
      for (let r = 0; r < 12; r++) for (let i = -1; i < 4; i++) { const v = 212 + ((i + 4) * 37 + r * 53) % 42, w = 32, h0 = 128 / 12, x = i * w + (r % 2) * 16 + 1; for (const o of [0, 128]) box(`rgb(${v},${v - 8},${v - 12})`, x + o, r * h0 + 0.8, w - 1.8, h0 - 1.7, 2); } break;
    case LAYER.ashlar: // rough stone blocks, two metres square
      box('#8f8b84', 0, 0, 128, 128, -3);
      for (let r = 0; r < 4; r++) for (let i = -1; i < 2; i++) { const v = 205 + ((i + 3) * 41 + r * 29) % 50; for (const o of [0, 128]) { box(`rgb(${v},${v - 3},${v - 8})`, i * 64 + (r % 2) * 32 + 1.5 + o, r * 32 + 1.5, 61, 29, 3); for (let k = 0; k < 14; k++) { const a = i * 64 + (r % 2) * 32 + 6 + o + (k * 23) % 50, d = r * 32 + 5 + (k * 17) % 20; box(`rgb(${v - 14},${v - 16},${v - 20})`, a, d, 5, 3, 1 + (k % 3)); } } } break;
    case LAYER.frit: // printed glass: staggered white dashes, open at eye height
      glass(0, 0, 128, 128); for (let y = 4; y < 124; y += 11) for (let x = -20; x < 128; x += 42) if (y < 44 || y > 82) box('#eef3f4', x + ((y * 7) % 31), y, 30, 5, 1); box('#e3e8ea', 0, 0, 128, 4, 2); box('#9fa9ad', 0, 0, 2, 128, 1); box('#9fa9ad', 64, 0, 2, 128, 1); break;
    case LAYER.screen: // red perforated screen of diamonds
      box('#5a1830', 0, 0, 128, 128, -4); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { box('#fff', x * 32, y * 32, 32, 5, 2); box('#fff', x * 32, y * 32, 5, 32, 2); box('#f0dfe4', x * 32 + 12, y * 32 + 12, 12, 12, 1); } break;
    case LAYER.ribs: for (let x = 0; x < 128; x += 16) { box('#fff', x, 0, 10, 128, 4); box('#c9c5bd', x + 10, 0, 6, 128, -3); } break;
    case LAYER.curtain: glass(0, 0, 128, 128); box('#59646b', 0, 0, 128, 4, 3); box('#59646b', 0, 0, 4, 128, 3); box('#59646b', 62, 0, 3, 128, 2); break;
    case LAYER.old: // Gorizia: stone frame, grey-green shutters, a band between the floors
      box('#f3ede0', 0, 0, 128, 5, 3); shade(0, 5, 128, 2.5, 0.28); box('#efe7d6', 38, 24, 52, 74, 3); window_(46, 32, 36, 58, [18]); box('#f4f1ea', 46, 51, 36, 2.4, -2);
      for (const x of [20, 90]) { box('#76867b', x, 28, 18, 65, 3); for (let y = 32; y < 90; y += 4) { box('#55635a', x + 2, y, 14, 1.7, 1); } box('#5f6d64', x + 8.4, 28, 1.2, 65, 0); } break;
    case LAYER.noble: // taller windows under a small stone roof, dark-brown shutters
      box('#f3ede0', 0, 0, 128, 7, 4); shade(0, 7, 128, 3, 0.3); box('#f3ecdd', 34, 15, 60, 6, 5); shade(36, 21, 56, 3, 0.3); box('#f3ecdd', 40, 21, 48, 88, 3); window_(47, 28, 34, 74, [17]); box('#f4f1ea', 47, 50, 34, 2.6, -2);
      for (const x of [22, 88]) { box('#8d9a92', x, 25, 18, 80, 3); for (let y = 29; y < 102; y += 4) box('#6d7a72', x + 2, y, 14, 1.7, 1); } break;
    case LAYER.arcade: // street floor: rough stone with a round doorway or barred window
      box('#ded4c0', 0, 0, 128, 128, 1); for (let y = 0; y < 128; y += 16) { box('#b9ae99', 0, y, 128, 1.6, -3); for (let x = (y / 16) % 2 ? 0 : 32; x < 128; x += 64) box('#b9ae99', x, y, 1.6, 16, -3); }
      for (const [g, col, r] of [[c, '#efe7d6', 34], [h, 'rgb(170,170,170)', 34], [m, '#000', 34], [c, '#8a9aa2', 26], [h, 'rgb(74,74,74)', 26], [m, '#fff', 26]] as const) { g.beginPath(); g.arc(64 * K, 46 * K, r * K, Math.PI, 0); g.fillStyle = col; g.fill(); }
      box('#efe7d6', 30, 46, 68, 82, 3); glass(38, 46, 52, 74); for (const x of [50, 63, 76]) box('#4b3b2f', x, 24, 2, 98, 0); box('#4b3b2f', 38, 66, 52, 3, 0); box('#4b3b2f', 38, 46, 52, 2, 0); box('#5b4636', 38, 98, 52, 24, 0); box('#c9beaa', 0, 122, 128, 6, 4); break;
    case LAYER.villa: // Šempeter: wide window with a roller blind half down, thin white frame
      window_(34, 30, 60, 54, [30], '#fbfaf6'); box('#cfcabd', 34, 30, 60, 15, -1); for (let y = 32; y < 45; y += 2.6) box('#b9b4a7', 34, y, 60, 0.8, -2); break;
    case LAYER.piano: // main floor of a town palace: pedimented window over a balustrade, between flat pilasters
      box('#f6efe0', 0, 0, 9, 128, 3); box('#f6efe0', 119, 0, 9, 128, 3); box('#fbf6ea', 0, 0, 128, 6, 4); shade(0, 6, 128, 2.5, 0.3); for (const x of [0, 119]) { box('#fdf9ef', x, 8, 9, 7, 5); box('#efe6d3', x + 2.4, 20, 4.2, 92, 1.5); }
      shade(35, 27, 58, 4, 0.35); poly('#fbf5e8', [[32, 27], [64, 11], [96, 27]], 6); poly('#e6dcc6', [[42, 24.5], [64, 14.5], [86, 24.5]], 3); box('#fbf5e8', 31, 26, 66, 4, 7); box('#f6eedd', 37, 32, 54, 77, 3); box('#ede3cf', 39.5, 34, 3, 73, 1.5); box('#ede3cf', 85.5, 34, 3, 73, 1.5); casement(45, 37, 38, 70);
      box('#fbf5e8', 33, 107, 62, 4, 6); shade(34, 111, 60, 2, 0.3); for (let x = 38; x < 90; x += 6.4) { box('#f3ead8', x, 113, 3.4, 10, 3); box('#fbf5e8', x - 0.6, 117, 4.6, 3, 4); } box('#f6eedd', 33, 123, 62, 5, 4); break;
    case LAYER.upper: // plain floor: eared surround, keystone, sill on two brackets
      box('#f3ecdd', 0, 0, 128, 3, 2); box('#f7f0e1', 37, 24, 54, 7, 4); box('#f7f0e1', 40, 27, 48, 69, 3); poly('#fdf8ec', [[58, 18], [70, 18], [67.5, 32], [60.5, 32]], 6); shade(38, 31, 52, 2, 0.25); casement(47, 34, 34, 60); box('#fbf5e8', 36, 95, 56, 5, 6); shade(37, 100, 54, 3, 0.35); for (const x of [41, 81]) box('#efe6d3', x, 100, 6, 8, 4); box('#efe7d6', 47, 108, 34, 11, 1); box('#f8f2e4', 49, 110, 30, 7, 2.5); break;
    case LAYER.attic: // low top floor under the eaves: small square window between panels
      box('#fbf6ea', 0, 0, 128, 6, 4); shade(0, 6, 128, 2, 0.25); box('#f7f0e1', 38, 30, 52, 52, 3); casement(44, 36, 40, 40); box('#fbf5e8', 35, 82, 58, 5, 5); shade(36, 87, 56, 2.5, 0.3); for (const x of [6, 98]) { box('#efe6d3', x, 34, 24, 44, 2); box('#f8f1e2', x + 3, 38, 18, 36, 0.5); round('#e6dac2', x + 12, 60, 6, 3); } break;
    case LAYER.quoin: box('#ddd3bf', 0, 0, 128, 128, -2); box('#fbf6ea', 0, 3, 124, 58, 4); box('#f4ecdb', 0, 67, 84, 58, 4); break;
    case LAYER.garden: // villa ground floor: banded plaster and a round-headed window
      for (let y = 0; y < 128; y += 16) { box('#f8f4ec', 0, y, 128, 13.6, 2); box('#cfc6b5', 0, y + 13.6, 128, 2.4, -2); } round('#f7f0e1', 64, 50, 27, 4); box('#f7f0e1', 37, 50, 54, 48, 4); round(null, 64, 50, 19); glass(45, 50, 38, 46); poly('#fdf8ec', [[58, 20], [70, 20], [67, 33], [61, 33]], 6); box('#f7f3ea', 62.4, 32, 3.2, 64, -1); box('#f7f3ea', 45, 49, 38, 3, -1); for (const y of [65, 80]) box('#f7f3ea', 45, y, 38, 1.4, -1.5); box('#fbf5e8', 34, 96, 60, 5, 6); shade(35, 101, 58, 3, 0.35); break;
    case LAYER.bottega: // old Italian shop: stone piers, painted timber front with a sign board, big panes over a panelled base
      box('#e6dcc8', 0, 0, 128, 128, 2); for (let y = 0; y < 128; y += 18) box('#c2b79f', 0, y, 128, 1.6, -1); box('#24382f', 11, 14, 106, 114, 4); box('#2f4a3e', 9, 10, 110, 17, 6); box('#d9c48a', 13, 24, 102, 1.4, 6); shade(11, 27, 106, 4, 0.45); glass(17, 34, 28, 64); glass(49, 34, 30, 86); glass(83, 34, 28, 64); for (const x of [17, 83]) { box('#1c2d26', x, 104, 28, 19, 2); box('#2f4a3e', x + 3, 107, 22, 13, 4); } box('#24382f', 17, 50, 94, 2.6, 4); box('#24382f', 62.6, 52, 2.8, 70, 4); box('#c9a64e', 59, 82, 1.6, 9, 6); break;
    case LAYER.dentil: box('#efe6d3', 0, 0, 128, 128, 0); box('#fbf6ea', 0, 0, 128, 40, 4); shade(0, 40, 128, 10, 0.3); for (let x = 4; x < 128; x += 16) { box('#fbf6ea', x, 48, 9, 50, 5); shade(x + 9, 50, 3, 48, 0.3); } break;
    default: break; // plain and roof tiles take everything from the baked surfaces
  }
}

export function facadeTextures(anisotropy: number) {
  const n = Object.keys(LAYER).length, colour = new Uint8Array(S * S * 4 * n), normal = new Uint8Array(S * S * 4 * n);
  const ctx = () => { const cv = document.createElement('canvas'); cv.width = cv.height = S; return cv.getContext('2d', { willReadFrequently: true })!; };
  const c = ctx(), h = ctx(), m = ctx();
  for (let l = 0; l < n; l++) {
    draw(l, c, h, m);
    const C = c.getImageData(0, 0, S, S).data, Hd = h.getImageData(0, 0, S, S).data, M = m.getImageData(0, 0, S, S).data;
    const H = (x: number, y: number) => Hd[(((y + S) % S) * S + ((x + S) % S)) * 4];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const from = (y * S + x) * 4, to = ((l * S + (S - 1 - y)) * S + x) * 4; // v = 0 is the bottom
      colour[to] = C[from]; colour[to + 1] = C[from + 1]; colour[to + 2] = C[from + 2]; colour[to + 3] = 255 - M[from];
      normal[to] = 128 + Math.max(-110, Math.min(110, (H(x - 1, y) - H(x + 1, y)) * 2.2)); normal[to + 1] = 128 + Math.max(-110, Math.min(110, (H(x, y + 1) - H(x, y - 1)) * 2.2)); normal[to + 2] = 128; normal[to + 3] = 255;
    }
  }
  const make = (d: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(d as Uint8Array<ArrayBuffer>, S, S, n);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true;
    return t;
  };
  return { colour: make(colour, true), normal: make(normal, false) };
}

/** Collects triangles, always turned to face the given normal. */
export class Builder {
  pos: number[] = []; nor: number[] = []; col: number[] = []; wall: number[] = [];
  private c = new THREE.Color();
  tri(a: number[], b: number[], c: number[], n: number[], uv: number[][], layer: number, color: string | THREE.Color) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const facing = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
    this.c.set(color);
    for (const i of facing >= 0 ? [0, 1, 2] : [0, 2, 1]) {
      this.pos.push(...[a, b, c][i]); this.nor.push(...n); this.col.push(this.c.r, this.c.g, this.c.b); this.wall.push(uv[i][0], uv[i][1], layer);
    }
  }
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], u: number, v: number, layer: number, color: string | THREE.Color, v0 = 0) {
    this.tri(a, b, c, n, [[0, v0], [u, v0], [u, v]], layer, color); this.tri(a, c, d, n, [[0, v0], [u, v], [0, v]], layer, color);
  }
  /** Upright box from its centre, half sizes and turn. */
  box(x: number, y0: number, z: number, hx: number, y1: number, hz: number, turn: number, color: string, layer: number = LAYER.plain) {
    const s = Math.sin(turn), k = Math.cos(turn), p = (a: number, b: number, y: number) => [x + a * hx * k - b * hz * s, y, z + a * hx * s + b * hz * k];
    const r = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [a, b] = r[i], [c, d] = r[(i + 1) % 4], nx = (a + c) / 2, nz = (b + d) / 2;
      this.quad(p(a, b, y0), p(c, d, y0), p(c, d, y1), p(a, b, y1), [nx * k - nz * s, 0, nx * s + nz * k], 1, 1, layer, color);
    }
    this.quad(p(-1, -1, y1), p(1, -1, y1), p(1, 1, y1), p(-1, 1, y1), [0, 1, 0], 1, 1, LAYER.plain, color);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('wall', new THREE.Float32BufferAttribute(this.wall, 3));
    g.computeBoundingSphere();
    return g;
  }
}
