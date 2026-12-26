import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Builder, LAYER } from './facades';
import { EDA, edaSide, Side, type P2 } from './landmarks';
import { propMaterial } from './materials';
import { tube } from './props';

// Metres along the city side (a) and out from its glass (d, negative going in). The core holds the lift and the bathroom.
const C0 = 14, C1 = 30, BACK = -5.6, REAR = -9.6, LIFT = 16.4, END = 47, WEST = -15.1, R = 0.24;
/** Open sliding doors to the balcony, per side of the glass outline, in metres along that side. */
const DOORS: P2[][] = [[], [[7, 9.4]], [[8, 10.4], [22.2, 24.6], [37.6, 40]], [[6.2, 8.8]], [[8, 10.4], [28, 30.4], [45, 47.4]]];
const RIDE = 8.4, SHUT = 1.3; // seconds
type Box = [a0: number, a1: number, d0: number, d1: number];

/** Eda: a lift in the ground floor, and at the top one home and office that fills the whole floor, with glass and a balcony all round. */
export class Eda {
  readonly group = new THREE.Group();
  /** null outdoors. */
  inside: 'lift' | 'flat' | null = null;
  private side = edaSide(new Builder()); private gate = new Side(new Builder(), ...EDA.lift, [-185, -10]);
  private cab = new THREE.Group(); private doors: THREE.Mesh[][] = []; private solid: Box[] = [];
  private t = 0; private up = true; private a = LIFT; private d = -3; private panes: { p: P2; q: P2 }[] = []; private panel = document.createElement('canvas'); private face: THREE.CanvasTexture; private shown = ''; private home = new THREE.Group(); private fine = new THREE.Group();
  readonly outside: { x: number; z: number; yaw: number };

  constructor() {
    const mat = propMaterial(0.62), rooms = propMaterial(0.5, 0, 0.34), cloth = propMaterial(0.95, 0, 0.36), glass = new THREE.MeshStandardMaterial({ color: '#dfeeee', transparent: true, opacity: 0.07, roughness: 0.04, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }), G = this.gate, y = EDA.ground;
    const mesh = (make: (b: Builder) => void, m: THREE.Material = mat) => { const b = new Builder(); make(b); return new THREE.Mesh(b.geometry(), m); };
    rooms.envMapIntensity = cloth.envMapIntensity = 0.55; this.home.add(mesh((b) => this.shell(b), rooms), mesh((b) => this.glazing(b), glass)); this.furnish(rooms, cloth); this.home.add(this.fine);
    // steel surround in the glass of the ground floor
    const m = G.L / 2, porch = mesh((b) => { const S = new Side(b, ...EDA.lift, [-185, -10]); S.box(m - 1.5, m - 0.62, y - 0.3, y + 3, -0.1, 0.42, '#c9ced0'); S.box(m + 0.62, m + 1.5, y - 0.3, y + 3, -0.1, 0.42, '#c9ced0'); S.box(m - 0.62, m + 0.62, y + 2.2, y + 3, -0.1, 0.42, '#c9ced0'); S.box(m - 2, m + 2, y + 3, y + 3.18, -0.1, 1.7, '#f1f1ee'); S.box(m - 1.5, m + 1.5, y - 0.3, y + 0.04, -0.1, 1.6, '#8f9492'); S.box(m + 0.82, m + 0.98, y + 1, y + 1.24, 0.42, 0.44, '#2b2f31'); S.box(m + 0.87, m + 0.93, y + 1.13, y + 1.19, 0.44, 0.45, '#e9a23a'); });
    this.doors = [this.leaves(G, m, y + 0.04, 0.36, mat), this.leaves(this.side, LIFT, EDA.floor, BACK + 0.04, mat)];
    this.panel.width = 128; this.panel.height = 64; this.face = new THREE.CanvasTexture(this.panel); this.face.colorSpace = THREE.SRGBColorSpace;
    this.cab.add(mesh((b) => { // looks towards -z, doors at z = 0
      const q = (a: number[], c: number[], e: number[], f: number[], n: number[], col: string | THREE.Color) => b.quad(a, c, e, f, n, 1, 1, LAYER.plain, col), W = 0.95, D = 1.9, H = 2.35, wood = '#8a6242';
      q([-W, 0, 0], [W, 0, 0], [W, 0, D], [-W, 0, D], [0, 1, 0], '#55585a'); q([-W, H, 0], [W, H, 0], [W, H, D], [-W, H, D], [0, -1, 0], '#dfe2e2'); q([-0.6, H - 0.01, 0.5], [0.6, H - 0.01, 0.5], [0.6, H - 0.01, 1.4], [-0.6, H - 0.01, 1.4], [0, -1, 0], new THREE.Color(4, 4, 4));
      for (const s of [-1, 1]) { q([s * W, 0, 0], [s * W, 0, D], [s * W, H, D], [s * W, H, 0], [-s, 0, 0], wood); b.box(s * (W - 0.05), 0.95, D / 2, 0.02, 1, 0.8, 0, '#d5d9da'); q([s * 0.6, 0, 0.01], [s * W, 0, 0.01], [s * W, H, 0.01], [s * 0.6, H, 0.01], [0, 0, 1], '#b9bfc1'); } q([-0.62, 2.1, 0.01], [0.62, 2.1, 0.01], [0.62, H, 0.01], [-0.62, H, 0.01], [0, 0, 1], '#b9bfc1'); q([-W, 0, D], [W, 0, D], [W, H, D], [-W, H, D], [0, 0, -1], '#a9b4b8');
    }));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.17), new THREE.MeshBasicMaterial({ map: this.face })); sign.position.set(0, 2.22, 0.03); this.cab.add(sign); this.cab.visible = false;
    this.group.add(this.home, porch, ...this.doors.flat(), this.cab); const o = G.p(m, 0, 2.4), e = G.p(m, 0, 0); this.outside = { x: o[0], z: o[2], yaw: Math.atan2(e[0] - o[0], -(e[2] - o[2])) };
  }
  private leaves(s: Side, a: number, y: number, d: number, m: THREE.Material) {
    return [-1, 1].map((k) => { const b = new Builder(), S = Object.assign(Object.create(Side.prototype), s, { b }) as Side; S.box(a + (k < 0 ? -0.62 : 0), a + (k < 0 ? 0 : 0.62), y, y + 2.18, d - 0.02, d + 0.02, '#aab2b5', LAYER.plain, 1, true); S.box(a + (k < 0 ? -0.05 : 0.03), a + (k < 0 ? -0.03 : 0.05), y, y + 2.18, d - 0.03, d + 0.03, '#7f888b', LAYER.plain, 1, true); const q = new THREE.Mesh(b.geometry(), m), u = s.p(1, 0), v = s.p(0, 0); q.userData.go = new THREE.Vector3((u[0] - v[0]) * k * 0.58, 0, (u[2] - v[2]) * k * 0.58); return q; });
  }
  private slideDoors(i: number, open: number) { const k = open * open * (3 - 2 * open); for (const d of this.doors[i]) d.position.copy(d.userData.go).multiplyScalar(k); }

  // ---------- the rooms ----------
  /** One side of an outline given in metres along and out. */
  private wall(b: Builder, o: P2[], i: number) { const S = this.side, q = o[(i + 1) % o.length]; return new Side(b, S.xz(...o[i]), S.xz(...q), S.xz(20, -7)); }
  /** Floors, ceiling, slim window frames and the core. Seen from the street too. */
  private shell(b: Builder) {
    const S = edaSide(b), F = EDA.floor, H = EDA.high, top = F + H, G = EDA.glass, E = EDA.edge, dark = '#2f3537', white = '#f1eee7', oak = ['#a9815a', '#b38b63', '#9f7750', '#b9926b'], deck = ['#a07f5d', '#957453', '#a98866'], glow = new THREE.Color(4, 4, 4) as unknown as string;
    const left = (o: P2[], d: number) => (d < o[1][1] ? o[0][0] : o[1][0] + ((d - o[1][1]) / (o[2][1] - o[1][1])) * (o[2][0] - o[1][0]));
    const strip = (a0: number, a1: number, b0: number, b1: number, d0: number, d1: number, y: number, up: number, c: string) => b.quad(S.p(a0, y, d0), S.p(a1, y, d0), S.p(b1, y, d1), S.p(b0, y, d1), [0, up, 0], 1, 1, LAYER.plain, c);
    // oak boards inside, narrower deck boards outside
    for (let d = WEST, i = 0; d < -0.01; d += 0.24, i++) { const e = Math.min(0, d + 0.234), l = left(G, d), m = left(G, e); let a = -12 + ((i * 1.37) % 2.6); for (let k = i; a < END; a += 2.6, k++) { const r = Math.min(END, a + 2.592); if (r > l) strip(Math.max(l, a), r, Math.max(m, a), r, d, e, F + 0.016, 1, oak[(k * 7 + i * 3) % 4]); } }
    for (let d = E[0][1] + 0.05, i = 0; d < 1.3; d += 0.15, i++) { const e = d + 0.138, c = deck[(i * 5) % 3], l = left(E, d) + 0.05, m = left(E, e) + 0.05; if (d < WEST || d >= 0) strip(l, 48.4, m, 48.4, d, e, F + 0.012, 1, c); else { strip(l, left(G, d), m, left(G, e), d, e, F + 0.012, 1, c); strip(END, 48.4, END, 48.4, d, e, F + 0.012, 1, c); } }
    strip(left(G, WEST), END, left(G, G[1][1]), END, WEST, G[1][1], top, -1, '#f7f5ef'); strip(left(G, G[1][1]), END, left(G, 0), END, G[1][1], 0, top, -1, '#f7f5ef');
    // thin frames, so nothing stands in the view; a line of light follows the glass
    G.forEach((_, i) => { const s = this.wall(b, G, i), n = Math.max(1, Math.round(s.L / 3.6)), at = [0, s.L]; s.box(0, s.L, F, F + 0.03, -0.05, 0.05, dark, LAYER.plain, 1, true); s.box(0, s.L, top - 0.05, top + 0.08, -0.05, 0.05, dark, LAYER.plain, 1, true); s.box(0.7, s.L - 0.7, top - 0.012, top, -0.62, -0.58, glow, LAYER.plain, 1, true);
      for (const [p, q] of DOORS[i]) at.push(p, q); for (let k = 1; k < n; k++) { const a = (k * s.L) / n; if (!at.some((v) => Math.abs(v - a) < 1.3) && !DOORS[i].some(([p, q]) => a > p && a < q)) at.push(a); } for (const a of at) s.box(a - 0.022, a + 0.022, F, top, -0.045, 0.045, dark, LAYER.plain, 1, true); });
    // core: walnut slats in front, plaster round it, lift opening
    const block = (a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, c: string) => S.box(a0, a1, F + y0, F + y1, d0, d1, c, LAYER.plain, 1, true), T = 0.14, l0 = LIFT - 0.62, l1 = LIFT + 0.62;
    for (const [a, e, y] of [[C0, l0, 0], [l1, C1, 0], [l0, l1, 2.12]] as const) block(a, e, y, H, BACK - T, BACK, '#6d4a30'); for (let a = C0 + 0.03; a < 19.2; a += 0.12) if (a < l0 - 0.2 || a > l1 + 0.16) block(a, a + 0.06, 0, H, BACK, BACK + 0.035, '#8d5f3d'); for (const [a, e, y0, y1] of [[l0 - 0.13, l0, 0, 2.25], [l1, l1 + 0.13, 0, 2.25], [l0, l1, 2.12, 2.25]] as const) block(a, e, y0, y1, BACK, BACK + 0.06, '#8d9598');
    block(C0, C0 + T, 0, H, REAR, BACK - T, white); block(C1 - T, C1, 0, H, REAR, BACK - T, white); block(20.9, 21.04, 0, H, REAR, BACK - T, '#dfe3e0'); block(C0, 24, 0, H, REAR, REAR + T, white); block(25, C1, 0, H, REAR, REAR + T, white); block(24, 25, 2.1, H, REAR, REAR + T, white);
    this.solid.push([C0, 21.04, REAR, BACK], [21, C1, BACK - T, BACK], [C1 - T, C1, REAR, BACK], [C0, 24, REAR, REAR + T], [25, C1, REAR, REAR + T]);
    for (const [a, d] of [[4, -3.5], [8, -3.5], [4, -11], [9, -11], [18, -2.8], [33, -4], [38, -4], [43, -4], [33, -11], [38, -11], [43, -11], [-3, -8], [-7, -12.5], [18, -12.5], [27, -12.5], [22.5, -7.6], [26.5, -7.6]]) block(a - 0.07, a + 0.07, H - 0.012, H, d - 0.07, d + 0.07, glow);
  }
  /** Glass of the rooms, with one leaf pushed open at every door, and the balcony rail. Also what stops the visitor. */
  private glazing(b: Builder) {
    const F = EDA.floor, G = EDA.glass, E = EDA.edge;
    G.forEach((g, i) => { const s = this.wall(b, G, i), q = G[(i + 1) % G.length], on = (a: number): P2 => [g[0] + ((q[0] - g[0]) * a) / s.L, g[1] + ((q[1] - g[1]) * a) / s.L]; let from = 0; for (const [p, e] of [...DOORS[i], [s.L, s.L]]) { s.face(from, p, F, F + EDA.high, 0, '#fff'); this.panes.push({ p: on(from), q: on(p) }); if (e < s.L) s.face(e, e + 2.4, F + 0.03, F + EDA.high - 0.05, 0.03, '#fff'); from = e; } });
    E.forEach((_, i) => { const s = this.wall(b, E, i); s.face(0, s.L, F + 0.02, F + 0.95, -0.09, '#fff'); });
  }
  /** Living room to the north, kitchen and dining towards the city, office and bedroom to the south, reading and training to the west. */
  private furnish(hard: THREE.Material, soft: THREE.Material) {
    const b = new Builder(), S = edaSide(b), F = EDA.floor, H = EDA.high, sets: Record<'hard' | 'soft', THREE.BufferGeometry[]> = { hard: [], soft: [] }, o = S.p(0, 0), u = S.p(1, 0), n = S.p(0, 0, 1), place = new THREE.Matrix4().makeBasis(new THREE.Vector3(u[0] - o[0], 0, u[2] - o[2]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0] - o[0], 0, n[2] - o[2])).setPosition(o[0], F, o[2]), flip = place.determinant() < 0;
    const glow = new THREE.Color(4, 4, 4) as unknown as string, walnut = '#7f5436', black = '#24282a', steel = '#b8bdbf', sand = '#d9cfbd', ivory = '#efe9dc', red = '#a8262c', green = '#4f6b57', blue = '#48606f';
    const block = (a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, c: string, stop = false) => { S.box(a0, a1, F + y0, F + y1, d0, d1, c, LAYER.plain, 1, true); if (stop) this.solid.push([a0, a1, d0, d1]); };
    const add = (g: THREE.BufferGeometry, c: string, set: 'hard' | 'soft') => { // any solid, given in floor measures
      const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); q.applyMatrix4(place); const N = q.getAttribute('position').count, k = new THREE.Color(c), col = new Float32Array(N * 3), wall = new Float32Array(N * 3); for (let i = 0; i < N; i++) { k.toArray(col, i * 3); wall[i * 3 + 2] = LAYER.plain; }
      if (flip) for (const name of ['position', 'normal']) { const at = q.getAttribute(name) as THREE.BufferAttribute; for (let i = 0; i < N; i += 3) { const x = at.getX(i), y = at.getY(i), z = at.getZ(i); at.setXYZ(i, at.getX(i + 1), at.getY(i + 1), at.getZ(i + 1)); at.setXYZ(i + 1, x, y, z); } }
      q.setAttribute('color', new THREE.BufferAttribute(col, 3)); q.setAttribute('wall', new THREE.BufferAttribute(wall, 3)); sets[set].push(q);
    };
    const pad = (a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, c: string, stop = false, r = 0.07, set: 'hard' | 'soft' = 'soft') => { add(new RoundedBoxGeometry(a1 - a0, y1 - y0, d1 - d0, 2, Math.min(r, (a1 - a0) / 2.01, (y1 - y0) / 2.01, (d1 - d0) / 2.01)).translate((a0 + a1) / 2, (y0 + y1) / 2, (d0 + d1) / 2), c, set); if (stop) this.solid.push([a0, a1, d0, d1]); };
    const rod = (a: number, d: number, y0: number, y1: number, r: number, c: string, sides = 14, t = r) => { const p = S.p(a, 0, d); tube(b, p[0], p[2], F + y0, F + y1, r, c, sides, t); }, rug = (a0: number, a1: number, d0: number, d1: number, c: string) => { S.level(a0, a1, d0, d1, F + 0.028, 1, c); S.level(a0 + 0.12, a1 - 0.12, d0 + 0.12, d1 - 0.12, F + 0.032, 1, '#' + new THREE.Color(c).multiplyScalar(0.86).getHexString()); };
    /** Seat on four legs. (x, z) points to where the sitter looks. */
    const chair = (a: number, d: number, x: number, z: number, c: string, w = 0.23) => { pad(a - w, a + w, 0.42, 0.5, d - w, d + w, c); const e = w - 0.04; pad(a - (x ? x * e + 0.035 : w), a - (x ? x * e - 0.035 : -w), 0.5, 0.92, d - (z ? z * e + 0.035 : w), d - (z ? z * e - 0.035 : -w), c); for (const p of [-1, 1]) for (const q of [-1, 1]) rod(a + p * e, d + q * e, 0, 0.43, 0.013, black, 6); };
    const armchair = (a: number, d: number, x: number, z: number, c: string) => { pad(a - 0.4, a + 0.4, 0.14, 0.44, d - 0.4, d + 0.4, c, true, 0.1); pad(a - (x ? x * 0.36 + 0.1 : 0.42), a - (x ? x * 0.36 - 0.1 : -0.42), 0.14, 0.86, d - (z ? z * 0.36 + 0.1 : 0.42), d - (z ? z * 0.36 - 0.1 : -0.42), c, false, 0.09); for (const s of [-1, 1]) if (x) pad(a - 0.4, a + 0.4, 0.14, 0.62, d + s * 0.38 - 0.08, d + s * 0.38 + 0.08, c); else pad(a + s * 0.38 - 0.08, a + s * 0.38 + 0.08, 0.14, 0.62, d - 0.4, d + 0.4, c); for (const p of [-0.3, 0.3]) for (const q of [-0.3, 0.3]) rod(a + p, d + q, 0, 0.15, 0.02, walnut, 6); };
    const plant = (a: number, d: number, h: number, seed: number) => { rod(a, d, 0, 0.42, 0.17, ivory, 18, 0.23); rod(a, d, 0.41, 0.43, 0.2, '#3a2c20', 14); for (let i = 0; i < 15; i++) { const t = i * 2.4 + seed, r = 0.5 + ((i * 0.37 + seed) % 0.5), g = new THREE.SphereGeometry(1, 6, 5).scale(0.085, h * 0.3, 0.014).translate(0, h * 0.3, 0).rotateX(0.25 + r * 0.75).rotateY(t).translate(0, 0.42 + (i % 5) * h * 0.09, 0); add(g.translate(a, 0, d), ['#3f6b3c', '#55824a', '#2f5a37'][i % 3], 'soft'); } rod(a, d, 0.42, 0.42 + h * 0.5, 0.018, '#5b4a35', 6); this.solid.push([a - 0.2, a + 0.2, d - 0.2, d + 0.2]); };
    const lamp = (a: number, d: number) => { rod(a, d, 0, 0.03, 0.15, black, 18); rod(a, d, 0, 1.45, 0.012, black, 6); rod(a, d, 1.42, 1.7, 0.19, ivory, 18, 0.13); rod(a, d, 1.44, 1.5, 0.1, glow, 10); };
    const table = (a0: number, a1: number, d0: number, d1: number, y: number, c: string, legs = black) => { pad(a0, a1, y - 0.045, y, d0, d1, c, true, 0.02, 'hard'); for (const a of [a0 + 0.12, a1 - 0.12]) for (const d of [d0 + 0.1, d1 - 0.1]) rod(a, d, 0, y - 0.04, 0.022, legs, 8); };

    // kitchen along the core, island with stools, dining table
    const k0 = 19.4, k1 = 26.6; block(k0, k1, 0.1, 0.88, BACK, BACK + 0.62, ivory, true); block(k0, k1, 0, 0.1, BACK, BACK + 0.55, black); block(k0, k1, 0.88, 0.92, BACK, BACK + 0.65, '#2b2b2c'); block(k0, k1, 1.45, 2.3, BACK, BACK + 0.36, ivory); S.box(k0, k1, F + 0.92, F + 1.45, BACK, BACK + 0.02, '#8d8779'); block(k0, k1, 1.43, 1.45, BACK + 0.26, BACK + 0.3, glow); for (let a = k0 + 0.6; a < k1 - 0.1; a += 0.6) { block(a - 0.005, a + 0.005, 0.12, 0.87, BACK + 0.61, BACK + 0.624, '#b3a78f'); block(a - 0.005, a + 0.005, 1.46, 2.29, BACK + 0.35, BACK + 0.364, '#b3a78f'); }
    block(21, 21.7, 0.92, 0.93, BACK + 0.08, BACK + 0.56, '#0e0f10'); block(23.6, 24.3, 0.915, 0.932, BACK + 0.12, BACK + 0.52, steel); rod(23.95, BACK + 0.1, 0.92, 1.24, 0.016, steel, 8); block(23.935, 23.965, 1.22, 1.25, BACK + 0.1, BACK + 0.3, steel); block(k1, k1 + 1.25, 0, 2.3, BACK, BACK + 0.66, '#c4c8c9', true); block(k1 + 0.62, k1 + 0.63, 0.05, 2.25, BACK + 0.65, BACK + 0.665, '#8d9396'); for (const [a, h, c] of [[19.8, 0.22, red], [20, 0.16, '#c9a35a'], [22.4, 0.3, black], [25.2, 0.2, green]] as const) rod(a, BACK + 0.24, 0.92, 0.92 + h, 0.06, c, 12);
    pad(20.6, 25, 0.88, 0.93, -3.55, -2.6, '#e9e6df', true, 0.015, 'hard'); block(20.75, 24.85, 0, 0.88, -3.45, -2.95, walnut); for (const a of [21.3, 22.3, 23.3, 24.3]) { rod(a, -2.3, 0, 0.02, 0.19, black, 18); rod(a, -2.3, 0, 0.64, 0.02, black, 8); pad(a - 0.19, a + 0.19, 0.64, 0.72, -2.49, -2.11, red); } for (const a of [21.6, 22.8, 24]) { rod(a, -3.1, 1.78, H, 0.005, black, 4); rod(a, -3.1, 1.6, 1.8, 0.14, black, 18, 0.04); rod(a, -3.1, 1.585, 1.6, 0.12, glow, 14); } rod(22.8, -3.1, 0.93, 0.99, 0.13, '#5f8a86', 18, 0.21); for (const [x, z] of [[0, 0], [0.08, 0.04], [-0.07, 0.05], [0.01, -0.08]]) add(new THREE.SphereGeometry(0.045, 10, 8).translate(22.8 + x, 1.02, -3.1 + z), '#e08a2e', 'soft');
    table(27.8, 30.8, -3.5, -2.4, 0.76, walnut); for (const a of [28.4, 29.3, 30.2]) { chair(a, -3.85, 0, 1, ivory); chair(a, -2.05, 0, -1, ivory); } rod(29.3, -2.95, 0.76, 1.0, 0.05, blue, 12, 0.03); block(28.2, 30.4, 1.72, 1.76, -2.98, -2.92, black); block(28.2, 30.4, 1.712, 1.72, -2.975, -2.925, glow); for (const a of [28.4, 30.2]) rod(a, -2.95, 1.76, H, 0.005, black, 4);
    // living room at the north end: one sofa for the view, one for the screen on the core
    rug(36.6, 43.6, -11.6, -4, '#b9b2a4'); pad(36.9, 37.9, 0.1, 0.42, -11, -4.6, sand, true, 0.09); pad(36.75, 37.05, 0.1, 0.84, -11, -4.6, sand, false, 0.1); pad(37.9, 40.4, 0.1, 0.42, -11, -10, sand, true, 0.09); pad(36.75, 40.4, 0.1, 0.84, -11.25, -10.95, sand, true, 0.1); for (let i = 0; i < 4; i++) pad(37.05, 37.86, 0.4, 0.54, -9.95 + i * 1.33, -8.66 + i * 1.33, ivory, false, 0.06); for (const [d, c] of [[-9.6, red], [-7.4, blue], [-5.3, red]] as const) pad(37.05, 37.23, 0.52, 0.94, d, d + 0.44, c); for (const [a, c] of [[38.4, blue], [39.3, ivory]] as const) pad(a, a + 0.44, 0.42, 0.82, -10.92, -10.75, c);
    pad(39.2, 40.6, 0.3, 0.36, -8.6, -6.6, '#f4f2ec', true, 0.02, 'hard'); block(39.5, 40.3, 0, 0.3, -8.2, -7, walnut); block(39.5, 39.8, 0.36, 0.4, -8.2, -7.8, red); block(39.52, 39.78, 0.4, 0.43, -8.18, -7.84, blue); rod(40, -7.1, 0.36, 0.5, 0.07, '#c9a35a', 14); armchair(42.6, -5.6, -0, -1, green); armchair(42.6, -9.6, 0, 1, green); lamp(36.4, -4.2); plant(45.9, -14, 1.5, 1); plant(45.9, -1.1, 1.3, 4);
    pad(34.2, 35.1, 0.1, 0.42, -9.4, -5.8, blue, true, 0.09); pad(34.95, 35.25, 0.1, 0.84, -9.4, -5.8, blue, true, 0.1); for (const d of [-9.5, -5.94]) pad(34.2, 35.1, 0.1, 0.6, d, d + 0.24, blue); block(C1 + 0.02, C1 + 0.45, 0.16, 0.5, -9.4, -5.8, walnut, true); block(C1 + 0.01, C1 + 0.05, 0.85, 1.95, -8.6, -6.6, '#101214'); for (const [d, h, c] of [[-9.1, 0.4, '#c9b28a'], [-8.95, 0.28, '#7f9a94'], [-6.1, 0.34, '#b5553a']] as const) rod(C1 + 0.24, d, 0.5, 0.5 + h, 0.055, c, 12);
    // telescope by the north-west corner
    for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.014, 0.014, 1.25, 6).translate(0, -0.6, 0).rotateX(0.3).rotateY(i * 2.094).translate(44.2, 1.2, -13.6), walnut, 'hard'); add(new THREE.CylinderGeometry(0.055, 0.04, 0.95, 14).rotateX(-1.35).translate(44.2, 1.3, -13.7), '#e9e6df', 'hard'); this.solid.push([43.9, 44.5, -13.9, -13.3]);
    // office: two desks that look west, a meeting table that looks over the city, books on the core
    for (const a of [4.2, 7.6]) { table(a, a + 1.9, -13.1, -12.25, 0.74, walnut); pad(a + 0.55, a + 1.35, 0.86, 1.3, -12.98, -12.95, '#14181a', false, 0.01, 'hard'); block(a + 0.93, a + 0.97, 0.74, 0.9, -12.96, -12.93, steel); block(a + 0.8, a + 1.1, 0.74, 0.75, -13.02, -12.86, steel); block(a + 0.65, a + 1.12, 0.74, 0.757, -12.62, -12.48, ivory); block(a + 1.2, a + 1.27, 0.74, 0.765, -12.6, -12.49, ivory); rod(a + 0.2, -12.9, 0.74, 1.12, 0.01, black, 6); rod(a + 0.2, -12.9, 1.08, 1.2, 0.1, black, 14, 0.05); rod(a + 0.2, -12.9, 1.07, 1.08, 0.08, glow, 10); rod(a + 0.95, -11.8, 0.08, 0.46, 0.03, steel, 8); for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(0.3, 0.03, 0.045).translate(0.15, 0.08, 0).rotateY(i * 1.257).translate(a + 0.95, 0, -11.8), black, 'hard'); pad(a + 0.7, a + 1.2, 0.45, 0.53, -12.05, -11.55, black); pad(a + 0.72, a + 1.18, 0.58, 1.12, -11.6, -11.53, black); }
    table(4.4, 8.4, -4.4, -3.2, 0.75, '#e6ddcc'); for (const a of [5, 6, 7, 7.9]) { chair(a, -4.8, 0, 1, blue); chair(a, -2.8, 0, -1, blue); } block(5.9, 6.3, 0.75, 0.765, -4.1, -3.8, '#c4c8c9'); block(5.9, 6.3, 0.765, 1.0, -3.81, -3.8, '#20262a'); block(4.8, 8, 1.75, 1.79, -3.83, -3.77, black); block(4.8, 8, 1.742, 1.75, -3.825, -3.775, glow); for (const a of [5, 7.8]) rod(a, -3.8, 1.79, H, 0.005, black, 4);
    this.solid.push([C0 - 0.38, C0, REAR, BACK]); for (let i = 0; i < 7; i++) block(C0 - 0.36, C0, i * 0.4, i * 0.4 + 0.03, REAR, BACK, walnut); for (const d of [REAR, -8.28, -6.95, BACK - 0.04]) block(C0 - 0.36, C0, 0, 2.43, d, d + 0.04, walnut); for (let r = 0, k = 3; r < 6; r++) for (let d = REAR + 0.1; d < BACK - 0.25; k++) { const w = 0.03 + ((k * 0.37) % 0.035); if ((k * 7) % 23 > 17) { d += 0.2; continue; } if (Math.abs(d + 8.27) > 0.08 && Math.abs(d + 6.94) > 0.08) S.box(C0 - 0.29, C0 - 0.05, F + r * 0.4 + 0.03, F + r * 0.4 + 0.24 + ((k * 0.53) % 0.1), d, d + w, [red, blue, ivory, '#c9a35a', green, '#6a4b5c', sand][k % 7]); d += w + 0.004; }
    armchair(11.6, -5.2, 0.0, 1, '#b8763f'); lamp(12.5, -5.6); plant(2.9, -1.0, 1.2, 2); plant(12.4, -14.2, 1.4, 5); block(10.4, 12, 0, 0.72, -10, -9.6, ivory, true);
    // bedroom at the south end, with only a low headboard between it and the office; a bath by the glass
    rug(-3.4, 1.6, -11, -6.2, '#a9a498'); block(-1, 1.3, 0.1, 0.3, -9.7, -7.5, walnut, true); pad(-0.98, 1.28, 0.28, 0.52, -9.66, -7.54, '#f6f2ea', false, 0.09); pad(-1.02, 0.5, 0.36, 0.6, -9.72, -7.48, '#8a3a3c', false, 0.09); pad(-1.03, -0.3, 0.38, 0.625, -9.74, -7.46, sand, false, 0.09); for (const d of [-9.45, -8.45]) { pad(0.72, 1.2, 0.5, 0.68, d, d + 0.75, '#fff', false, 0.08); pad(0.5, 0.78, 0.5, 0.74, d + 0.1, d + 0.65, sand, false, 0.08); } pad(1.3, 1.46, 0, 1.12, -10.9, -6.3, '#a08c74', true, 0.05); for (let d = -10.5; d < -6.4; d += 0.46) block(1.294, 1.3, 0.55, 1.1, d, d + 0.012, '#7d6b56'); block(1.46, 1.95, 0, 0.86, -10.9, -6.3, walnut, true); for (let d = -9.75; d < -6.4; d += 1.15) block(1.95, 1.956, 0.05, 0.82, d, d + 0.012, '#4f331f');
    for (const d of [-10.35, -7]) { block(0.75, 1.25, 0.12, 0.42, d - 0.25, d + 0.25, walnut, true); rod(1, d, 0.42, 0.62, 0.015, '#c9a35a', 6); rod(1, d, 0.6, 0.82, 0.13, ivory, 16, 0.09); rod(1, d, 0.63, 0.68, 0.07, glow, 10); } pad(-1.9, -1.45, 0.34, 0.46, -9.4, -7.8, '#b8763f', true); for (const d of [-9.25, -7.95]) for (const a of [-1.85, -1.5]) rod(a, d, 0, 0.36, 0.015, black, 6); armchair(-4.6, -9.4, -1, 0, sand); rod(-4.5, -10.4, 0, 0.45, 0.19, walnut, 18);
    pad(-9, -7.2, 0.02, 0.6, -13.5, -12.6, '#fbfaf6', true, 0.26, 'hard'); S.level(-8.78, -7.42, -13.32, -12.78, F + 0.603, 1, '#9cc3c6'); rod(-8.1, -13.72, 0, 0.95, 0.018, steel, 8); block(-8.115, -8.085, 0.93, 0.96, -13.72, -13.45, steel); plant(-9.9, -14.3, 1.3, 7); plant(-2.6, -3.4, 1.4, 3);
    // west side: daybed, mat and weights
    pad(16.4, 18.8, 0.16, 0.44, -13.9, -12.9, sand, true, 0.08); pad(16.45, 16.75, 0.42, 0.66, -13.8, -13, blue, false, 0.1); for (const a of [16.6, 18.6]) for (const d of [-13.75, -13.05]) rod(a, d, 0, 0.17, 0.02, walnut, 6); lamp(16, -13.4); rug(20.6, 22.6, -13.9, -13.1, green); block(27.2, 28.8, 0.3, 0.36, -10.05, -9.7, black, true); block(27.2, 28.8, 0.7, 0.76, -10.05, -9.7, black); for (const a of [27.2, 28.74]) block(a, a + 0.06, 0, 0.76, -10.05, -9.7, black); for (const y of [0.42, 0.82]) for (let a = 27.4; a < 28.7; a += 0.25) add(new THREE.CylinderGeometry(0.065, 0.065, 0.13, 10).rotateX(Math.PI / 2).translate(a, y, -9.87), '#3b4144', 'hard');
    // bathroom inside the core
    for (let a = 21.04, i = 0; a < 29.8; a += 0.6, i++) for (let d = REAR + 0.14, k = i; d < -5.8; d += 0.6, k++) S.level(a, Math.min(29.86, a + 0.594), d, Math.min(-5.74, d + 0.594), F + 0.024, 1, ['#8f9896', '#99a2a0', '#87908e'][(k * 5 + i * 2) % 3]); block(21.2, 24.2, 0.45, 0.85, -6.25, -5.75, walnut, true); block(21.2, 24.2, 0.85, 0.88, -6.28, -5.75, '#f4f2ec'); for (const a of [21.9, 23.4]) { rod(a, -6.02, 0.88, 0.99, 0.15, '#ffffff', 20, 0.2); rod(a, -5.82, 0.88, 1.16, 0.014, steel, 8); } block(21.3, 24.1, 1.15, 2, -5.78, -5.76, '#c9d6d8'); block(21.3, 24.1, 2.03, 2.06, -5.82, -5.76, glow); pad(25.3, 25.7, 0.05, 0.42, -6.4, -5.8, '#fdfdfb', true, 0.1, 'hard'); block(25.2, 25.8, 0.42, 0.95, -5.9, -5.76, '#dfe3e0'); block(27.6, 27.63, 0, 2.1, -7.6, -5.75, '#cfe0df', true); rod(28.7, -5.95, 1, 2.2, 0.012, steel, 8); rod(28.7, -6.1, 2.18, 2.2, 0.14, steel, 18); for (const [a, c] of [[25.8, ivory], [26.5, red]] as const) pad(a, a + 0.45, 0.8, 1.5, REAR + 0.15, REAR + 0.2, c, false, 0.02);
    // narrow planters on the balcony, against the glass and below the view
    for (const a of [2, 13, 30]) { block(a, a + 2, 0, 0.36, 0.08, 0.36, '#d5d2ca', true); for (let i = 0; i < 34; i++) { const x = a + 0.08 + ((i * 0.37) % 1.82), h = 0.12 + ((i * 0.61) % 0.24), d = 0.13 + ((i * 0.23) % 0.16); block(x, x + 0.03, 0.36, 0.36 + h, d, d + 0.03, ['#4d7a45', '#6b9a52', '#8d7fb0'][i % 3]); } }
    this.fine.add(new THREE.Mesh(b.geometry(), hard)); for (const [k, m] of [['hard', hard], ['soft', soft]] as const) this.fine.add(new THREE.Mesh(mergeGeometries(sets[k]), m));
  }

  // ---------- moving about ----------
  /** At street level: is the visitor in front of the lift? Upstairs: beside its doors? */
  atLift(x: number, z: number) { if (this.inside === 'flat') return Math.hypot(this.a - LIFT, this.d - BACK) < 2.3; return !this.inside && Math.hypot(x - this.outside.x, z - this.outside.z) < 4.2; }
  enter() { this.inside = 'flat'; this.a = LIFT + 1.4; this.d = -3.4; }
  leave() { this.inside = null; this.cab.visible = false; this.slideDoors(0, 0); this.slideDoors(1, 0); }
  ride(up: boolean) { this.inside = 'lift'; this.up = up; this.t = 0; }
  get yaw() { const p = this.side.p(0, 0, 0), q = this.side.p(0, 0, 1); return Math.atan2(q[0] - p[0], -(q[2] - p[2])); }
  move(dx: number, dz: number) {
    const o = this.side.p(0, 0, 0), u = this.side.p(1, 0, 0), n = this.side.p(0, 0, 1), da = dx * (u[0] - o[0]) + dz * (u[2] - o[2]), dd = dx * (n[0] - o[0]) + dz * (n[2] - o[2]);
    const hit = (a: number, d: number) => this.solid.some(([a0, a1, d0, d1]) => a > a0 - R && a < a1 + R && d > d0 - R && d < d1 + R), a = this.a, d = this.d;
    if (!hit(this.a + da, this.d)) this.a += da; if (!hit(this.a, this.d + dd)) this.d += dd;
    for (const { p, q } of this.panes) { // stay on the side of the glass one came from
      const ex = q[0] - p[0], ed = q[1] - p[1], L = Math.hypot(ex, ed), t = Math.min(1, Math.max(0, ((this.a - p[0]) * ex + (this.d - p[1]) * ed) / (L * L))), x = p[0] + t * ex, y = p[1] + t * ed, gap = Math.hypot(this.a - x, this.d - y); if (gap >= R) continue;
      if (t > 0 && t < 1) { const s = ((a - p[0]) * ed - (d - p[1]) * ex) / L < 0 ? -1 : 1; this.a = x + (s * ed * R) / L; this.d = y - (s * ex * R) / L; } else if (gap > 1e-4) { this.a = x + ((this.a - x) * R) / gap; this.d = y + ((this.d - y) * R) / gap; }
    }
    EDA.edge.forEach((p, i) => { const q = EDA.edge[(i + 1) % EDA.edge.length], ex = q[0] - p[0], ed = q[1] - p[1], L = Math.hypot(ex, ed), k = ex * (-7 - p[1]) - ed * (20 - p[0]) > 0 ? 1 : -1, off = (k * (ex * (this.d - p[1]) - ed * (this.a - p[0]))) / L, need = 0.16 + R - off; if (need > 0) { this.a -= (k * ed * need) / L; this.d += (k * ex * need) / L; } });
    if (hit(this.a, this.d)) { this.a = a; this.d = d; }
  }
  get at() { return this.side.p(this.a, EDA.floor, this.d); }

  /** Moves the lift. Returns where the eyes are and which way the doors lie, or null once it has arrived. */
  lift(dt: number): { x: number; y: number; z: number; yaw: number } | null {
    this.t += dt; const t = this.t, half = RIDE / 2, second = t > half, atTop = second === this.up, i = atTop ? 1 : 0, S = atTop ? this.side : this.gate, a = atTop ? LIFT : this.gate.L / 2, y = atTop ? EDA.floor : EDA.ground + 0.04, d = atTop ? BACK : 0.34, o = S.p(a, 0, d), n = S.p(a, 0, d + 1), yaw = Math.atan2(n[0] - o[0], -(n[2] - o[2]));
    this.cab.visible = true; this.cab.position.set(o[0], y, o[2]); this.cab.rotation.y = -yaw; this.slideDoors(i, Math.min(1, Math.max(0, second ? (t - (RIDE - SHUT)) / SHUT : 1 - t / SHUT))); this.slideDoors(1 - i, 0);
    const k = Math.min(1, Math.max(0, (t - SHUT) / (RIDE - 2 * SHUT))), e = k * k * (3 - 2 * k), f = Math.round((this.up ? e : 1 - e) * 14), text = f ? String(f) : 'P'; if (text !== this.shown) { this.shown = text; const g = this.panel.getContext('2d')!; g.fillStyle = '#0c0f10'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#ffb347'; g.font = "700 46px 'Familjen Grotesk Variable', monospace"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`${this.up ? '▲' : '▼'} ${text}`, 64, 35); this.face.needsUpdate = true; }
    const eye = S.p(a, y + 1.62 + Math.sin(t * 40) * 0.0025 * (k > 0 && k < 1 ? 1 : 0), d - 1.15);
    if (t < RIDE) return { x: eye[0], y: eye[1], z: eye[2], yaw };
    this.inside = this.up ? 'flat' : null; if (this.up) { this.a = LIFT; this.d = BACK + 0.6; } else { this.cab.visible = false; this.slideDoors(0, 0); } setTimeout(() => { if (!this.inside) this.slideDoors(0, 0); this.slideDoors(1, 0); this.cab.visible = false; }, 1600);
    return null;
  }
  update(eye: THREE.Vector3) { this.fine.visible = !!this.inside || Math.hypot(eye.x + 184, eye.z + 10) < 320; }
}
