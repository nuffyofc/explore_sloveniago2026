import * as THREE from 'three';
import { Builder, LAYER } from './facades';
import { EDA, edaSide, Side } from './landmarks';
import { propMaterial } from './materials';

const DOOR = -2.5, BACK = -8.4, MID = (EDA.from + EDA.to) / 2, A0 = EDA.from + 0.1, A1 = EDA.to - 0.1, SPLIT = A0 + 11, LIFT = A0 + 3.1; // metres along the side, and in from the glass line
const RIDE = 8.4, SHUT = 1.3; // seconds
type Box = [a0: number, a1: number, d0: number, d1: number];

/** Eda: a lift in the ground floor, and one apartment at the top, drawn after the architects' plan and pictures. */
export class Eda {
  readonly group = new THREE.Group();
  /** null outdoors. */
  inside: 'lift' | 'flat' | null = null;
  private side = edaSide(new Builder()); private gate = new Side(new Builder(), ...EDA.lift, [-185, -10]);
  private cab = new THREE.Group(); private doors: THREE.Mesh[][] = []; private solid: Box[] = [];
  private t = 0; private up = true; private a = MID; private d = -5; private panel = document.createElement('canvas'); private face: THREE.CanvasTexture; private shown = ''; private home: THREE.Group;
  readonly outside: { x: number; z: number; yaw: number };

  constructor() {
    const mat = propMaterial(0.62), rooms = propMaterial(0.62), glass = new THREE.MeshStandardMaterial({ color: '#dfeeee', transparent: true, opacity: 0.13, roughness: 0.04, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }), G = this.gate, y = EDA.ground;
    const mesh = (make: (b: Builder) => void, m: THREE.Material = mat) => { const b = new Builder(); make(b); return new THREE.Mesh(b.geometry(), m); };
    this.home = new THREE.Group(); rooms.emissive.set('#fff2df'); rooms.emissiveIntensity = 0.16; rooms.envMapIntensity = 0.75; this.home.add(mesh((b) => this.flat(b), rooms), mesh((b) => { const S = edaSide(b); S.box(A0 - 0.6, A1 + 0.6, EDA.floor + 0.02, EDA.floor + 0.92, 1.27, 1.28, '#fff'); for (const a of [A0 + 1.4, A0 + 8.6]) S.face(a - 1.35, a + 1.35, EDA.floor, EDA.floor + 2.4, DOOR, '#fff'); S.face(SPLIT + 0.3, A1 - 1.6, EDA.floor + 0.05, EDA.floor + 2.4, DOOR, '#fff'); }, glass));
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
  private flat(b: Builder) {
    const S = edaSide(b), F = EDA.floor, H = EDA.high, top = F + H, white = '#f1eee7', walnut = ['#8d5f3d', '#9b6a45', '#7f5436', '#a27350'], glow = new THREE.Color(4, 4, 4) as unknown as string;
    const block = (a0: number, a1: number, y0: number, y1: number, d0: number, d1: number, c: string, stop = false) => { S.box(a0, a1, F + y0, F + y1, d0, d1, c, LAYER.plain, 1, true); if (stop) this.solid.push([a0, a1, d0, d1]); };
    for (let d = BACK, i = 0; d < DOOR - 0.01; d += 0.2, i++) for (let a = A0 - ((i * 0.73) % 1.8), k = i; a < A1; a += 1.8, k++) S.level(Math.max(A0, a), Math.min(A1, a + 1.79), d, Math.min(DOOR, d + 0.194), F + 0.005, 1, walnut[(k * 7 + i * 3) % 4]);
    for (let d = DOOR, i = 0; d < 1.2; d += 0.14, i++) S.level(A0 - 0.6, A1 + 0.6, d, Math.min(1.24, d + 0.128), F + 0.01, 1, ['#a07f5d', '#957453', '#a98866'][i % 3]);
    S.level(A0, A1, BACK, DOOR, F, 1, '#4a3323'); S.level(A0, A1, BACK, DOOR, top, -1, '#f6f4ee'); S.level(A0 - 0.6, A1 + 0.6, DOOR, 0.2, top, -1, '#eeece6');
    // walls: stone feature wall, plaster, lift opening
    S.cheek(A0, F, top, BACK, DOOR, 1, '#d9d2c4'); S.cheek(A1, F, top, BACK, DOOR, -1, white); for (const [a, s] of [[A0 - 0.1, 1], [A1 + 0.1, -1]]) S.cheek(a, F, top, DOOR, 0.1, s, white);
    S.face(A0, LIFT - 0.62, F, top, BACK, white); S.face(LIFT + 0.62, A1, F, top, BACK, white); S.face(LIFT - 0.62, LIFT + 0.62, F + 2.12, top, BACK, white); block(LIFT - 0.75, LIFT - 0.62, 0, 2.2, BACK, BACK + 0.06, '#8d9598'); block(LIFT + 0.62, LIFT + 0.75, 0, 2.2, BACK, BACK + 0.06, '#8d9598'); block(LIFT - 0.75, LIFT + 0.75, 2.12, 2.25, BACK, BACK + 0.06, '#8d9598');
    for (let r = 0; r < 9; r++) for (let i = 0; i < 6; i++) { const d = BACK + 0.4 + i * 0.86 + (r % 2) * 0.2, v = ['#b9b0a0', '#aba292', '#c6bdad', '#a09788'][(r * 5 + i * 3) % 4]; if (d + 0.82 < DOOR) S.box(A0, A0 + 0.03 + ((r * 3 + i) % 3) * 0.012, F + 0.02 + r * 0.28, F + 0.285 + r * 0.28, d, d + 0.84, v); }
    // glazing frames, with an open leaf to the terrace
    const dark = '#33393b'; for (const a of [A0, A0 + 2.75, A0 + 7.2, SPLIT - 1, SPLIT, SPLIT + 0.25, A1 - 1.6, A1]) block(a - 0.04, a + 0.04, 0, H, DOOR - 0.04, DOOR + 0.04, dark); block(A0, A1, 2.42, H, DOOR - 0.05, DOOR + 0.05, dark); this.solid.push([A0, A0 + 2.8, DOOR - 0.06, DOOR + 0.06], [A0 + 7.2, SPLIT + 3.2, DOOR - 0.06, DOOR + 0.06]); block(SPLIT - 0.95, SPLIT + 0.25, 0, H, DOOR - 0.03, DOOR + 0.03, white);
    for (let i = 0; i < 9; i++) block(A0 + 0.05 + i * 0.07, A0 + 0.1 + i * 0.07, 0.03, 2.42, DOOR - 0.24 + (i % 2) * 0.05, DOOR - 0.17 + (i % 2) * 0.05, '#a9a59d'); for (let i = 0; i < 9; i++) block(SPLIT - 0.85 + i * 0.07, SPLIT - 0.8 + i * 0.07, 0.03, 2.42, DOOR - 0.24 + (i % 2) * 0.05, DOOR - 0.17 + (i % 2) * 0.05, '#a9a59d');
    // bedroom wall with a doorway
    block(SPLIT - 0.06, SPLIT + 0.06, 0, H, BACK, -7.1, white, true); block(SPLIT - 0.06, SPLIT + 0.06, 0, H, -6.1, DOOR, white, true); block(SPLIT - 0.06, SPLIT + 0.06, 2.08, H, -7.1, -6.1, white);
    // living: red corner sofa, low table, screen on the stone wall
    const red = '#a8262c', cream = '#efe6d3'; block(A0 + 3.2, A0 + 4.15, 0.08, 0.42, -6.1, -3.2, red, true); block(A0 + 3.95, A0 + 4.2, 0.08, 0.82, -6.1, -3.2, red); block(A0 + 1.5, A0 + 3.2, 0.08, 0.42, -6.1, -5.2, red, true); block(A0 + 1.5, A0 + 4.2, 0.08, 0.82, -6.3, -6.05, red); for (const d of [-5.6, -4.7, -3.8]) block(A0 + 3.72, A0 + 3.92, 0.42, 0.82, d, d + 0.5, cream); block(A0 + 1.9, A0 + 2.4, 0.42, 0.8, -6.0, -5.82, cream);
    block(A0 + 1.55, A0 + 2.65, 0.28, 0.34, -4.7, -3.7, '#f7f6f2', true); block(A0 + 1.95, A0 + 2.25, 0, 0.28, -4.35, -4.05, '#d9d5cc'); S.level(A0 + 0.7, A0 + 3.6, -5.1, -3.0, F + 0.012, 1, '#8f8c86'); block(A0 + 0.06, A0 + 0.5, 0.15, 0.5, -6, -3, '#6b4a31', true); block(A0 + 0.1, A0 + 0.14, 0.85, 1.65, -5.2, -3.75, '#101214'); for (const [d, h, c] of [[-5.8, 0.4, '#c9b28a'], [-5.55, 0.28, '#7f9a94'], [-3.3, 0.35, '#b5553a']] as const) block(A0 + 0.2, A0 + 0.34, 0.5, 0.5 + h, d, d + 0.14, c);
    // dining: walnut table, six red chairs, ring lamp
    const ta = A0 + 7.4, td = -4.7; block(ta - 1.0, ta + 1.0, 0.71, 0.76, td - 0.48, td + 0.48, '#7f5436', true); for (const s of [-0.75, 0.75]) block(ta + s - 0.06, ta + s + 0.06, 0, 0.71, td - 0.35, td + 0.35, cream); for (const a of [-0.65, 0, 0.65]) for (const s of [-1, 1]) { const d = td + s * 0.72; block(ta + a - 0.21, ta + a + 0.21, 0.42, 0.48, d - 0.21, d + 0.21, red); block(ta + a - 0.21, ta + a + 0.21, 0.48, 0.92, d + s * 0.18 - 0.03, d + s * 0.18 + 0.03, red); for (const [p, q] of [[-0.17, -0.17], [0.17, 0.17], [-0.17, 0.17], [0.17, -0.17]]) block(ta + a + p - 0.015, ta + a + p + 0.015, 0, 0.42, d + q - 0.015, d + q + 0.015, '#3a3d3e'); } this.solid.push([ta - 0.9, ta + 0.9, td - 0.95, td + 0.95]);
    for (let i = 0; i < 20; i++) { const e = (i / 20) * 6.283, f = ((i + 1) / 20) * 6.283, P = (t: number, r: number, y: number) => S.p(ta + Math.cos(t) * r, F + y, td + Math.sin(t) * r); for (const y of [1.72, 1.78]) b.quad(P(e, 0.42, y), P(f, 0.42, y), P(f, 0.5, y), P(e, 0.5, y), [0, y < 1.75 ? -1 : 1, 0], 1, 1, LAYER.plain, y < 1.75 ? glow : '#ddd'); } block(ta - 0.005, ta + 0.005, 1.78, H, td - 0.45, td - 0.44, '#777'); block(ta - 0.1, ta + 0.1, 0.76, 0.84, td - 0.1, td + 0.1, '#e0a63a');
    // kitchen along the back wall
    const k0 = A0 + 4.6, k1 = SPLIT - 0.7; block(k0, k1, 0.1, 0.88, BACK, BACK + 0.62, cream, true); block(k0, k1, 0.88, 0.92, BACK, BACK + 0.65, '#2b2b2c'); block(k0, k1, 1.45, 2.2, BACK, BACK + 0.36, cream); S.box(k0, k1, F + 0.92, F + 1.45, BACK, BACK + 0.02, '#8d8779'); for (let a = k0 + 0.6; a < k1; a += 0.6) { block(a - 0.006, a + 0.006, 0.12, 0.87, BACK + 0.6, BACK + 0.625, '#b9ae98'); block(a - 0.006, a + 0.006, 1.46, 2.19, BACK + 0.35, BACK + 0.365, '#b9ae98'); } block(k0 + 1.3, k0 + 1.9, 0.92, 0.93, BACK + 0.1, BACK + 0.55, '#0e0f10'); block(k1 - 1.2, k1 - 0.6, 0.915, 0.93, BACK + 0.12, BACK + 0.5, '#b8bdbf'); block(k1 - 0.92, k1 - 0.88, 0.92, 1.22, BACK + 0.08, BACK + 0.12, '#c8cdcf'); block(k0 - 0.62, k0, 0, 2.2, BACK, BACK + 0.64, '#c4c8c9', true); S.face(k0, k1, F + 1.42, F + 1.45, BACK + 0.3, glow);
    // bedroom
    const bc = (SPLIT + A1) / 2 + 0.3; block(bc - 0.85, bc + 0.85, 0.12, 0.34, -7.9, -5.8, '#6b4a31', true); block(bc - 0.82, bc + 0.82, 0.34, 0.54, -7.85, -5.85, '#f3efe6'); block(bc - 0.84, bc + 0.84, 0.36, 0.58, -7.1, -5.82, '#9f2a2f'); block(bc - 0.95, bc + 0.95, 0.12, 1.1, -8.05, -7.9, '#6b4a31'); for (const s of [-0.42, 0.42]) block(bc + s - 0.3, bc + s + 0.3, 0.54, 0.68, -7.75, -7.35, '#fff'); block(A1 - 0.6, A1, 0, 2.3, -5.3, DOOR - 0.3, '#d8c9ad', true); for (const s of [-1.2, 1.2]) if (bc + s < A1 - 0.2) { block(bc + s - 0.2, bc + s + 0.2, 0, 0.45, -8, -7.6, '#8d5f3d', true); block(bc + s - 0.08, bc + s + 0.08, 0.6, 0.8, -7.88, -7.72, glow); block(bc + s - 0.015, bc + s + 0.015, 0.45, 0.6, -7.82, -7.78, '#777'); }
    // terrace: two loungers, a small table, planters
    for (const a of [A0 + 1.0, A0 + 2.1]) { block(a, a + 0.68, 0.26, 0.33, -1.75, 0.0, '#f0ece2', true); block(a, a + 0.68, 0.33, 0.75, -1.8, -1.7, '#f0ece2'); for (const d of [-1.6, -0.2]) block(a + 0.05, a + 0.63, 0, 0.26, d, d + 0.05, '#6b4a31'); } block(A0 + 8.2, A0 + 8.9, 0.68, 0.72, -1.2, -0.5, '#f7f6f2', true); block(A0 + 8.5, A0 + 8.6, 0, 0.68, -0.9, -0.8, '#4b5052'); for (const a of [A0 + 7.5, A0 + 9.2]) { block(a, a + 0.45, 0.42, 0.47, -1.1, -0.65, '#c94a3f', true); block(a + (a > A0 + 8 ? 0.4 : 0), a + (a > A0 + 8 ? 0.45 : 0.05), 0.47, 0.88, -1.1, -0.65, '#c94a3f'); for (const p of [0.03, 0.4]) block(a + p, a + p + 0.03, 0, 0.42, -0.9, -0.87, '#4b5052'); }
    for (const a of [A0 + 4.0, A0 + 12.5]) { block(a, a + 1.1, 0, 0.5, 0.55, 0.95, '#d5d2ca', true); for (let i = 0; i < 26; i++) { const x = a + 0.08 + ((i * 0.37) % 0.94), h = 0.25 + ((i * 0.61) % 0.35); block(x, x + 0.05, 0.5, 0.5 + h, 0.62 + ((i * 0.23) % 0.26), 0.66 + ((i * 0.23) % 0.26), ['#4d7a45', '#6b9a52', '#a86ba0'][i % 3]); } }
    this.solid.push([A0 - 2, A0, BACK - 1, 3], [A1, A1 + 2, BACK - 1, 3], [A0 - 2, A1 + 2, 1.0, 3], [A0 - 2, A1 + 2, BACK - 3, BACK]);
  }

  // ---------- moving about ----------
  /** At street level: is the visitor in front of the lift? Upstairs: beside its doors? */
  atLift(x: number, z: number) { if (this.inside === 'flat') return Math.hypot(this.a - LIFT, this.d - BACK) < 2.3; return !this.inside && Math.hypot(x - this.outside.x, z - this.outside.z) < 4.2; }
  enter() { this.inside = 'flat'; this.a = A0 + 5.2; this.d = -6.6; }
  leave() { this.inside = null; this.cab.visible = false; this.slideDoors(0, 0); this.slideDoors(1, 0); }
  ride(up: boolean) { this.inside = 'lift'; this.up = up; this.t = 0; }
  get yaw() { const p = this.side.p(0, 0, 0), q = this.side.p(0, 0, 1); return Math.atan2(q[0] - p[0], -(q[2] - p[2])); }
  move(dx: number, dz: number) {
    const o = this.side.p(0, 0, 0), u = this.side.p(1, 0, 0), n = this.side.p(0, 0, 1), da = dx * (u[0] - o[0]) + dz * (u[2] - o[2]), dd = dx * (n[0] - o[0]) + dz * (n[2] - o[2]), r = 0.24, hit = (a: number, d: number) => this.solid.some(([a0, a1, d0, d1]) => a > a0 - r && a < a1 + r && d > d0 - r && d < d1 + r);
    if (!hit(this.a + da, this.d)) this.a += da; if (!hit(this.a, this.d + dd)) this.d += dd;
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
  update(eye: THREE.Vector3) { this.home.visible = !!this.inside || Math.hypot(eye.x + 184, eye.z + 10) < 260; }
}
