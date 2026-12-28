import * as THREE from 'three';
import { Builder, LAYER } from './facades';
import { BORE } from './bombi';
import { cabin, FLOOR, leaf, pillars, plan, ROW, seat, SEATS, type Plan } from './coach';
import { propMaterial } from './materials';
import { dressed, sitter } from './people';
import { along, type Track, type World } from './world';

const GLOW = new THREE.Color(4, 4, 4) as unknown as string, WHITE = '#eceff0', BLUE = '#0d87cb', DEEP = '#0a5f9e', BLACK = '#14191c', GREY = '#5b6266';
/** Cross-section from the roof ridge down one side: x, y above the rail. */
const RING = [[0, 3.95], [0.85, 3.82], [1.3, 3.35], [1.41, 2.72], [1.42, 1.62], [1.42, 1.0], [1.34, 0.52]];

/** Slovenske železnice class 610, the Stadler diesel railcar of the Bohinj line: three coaches and a short power car. */
function coach(L: number, cab: boolean, power: boolean, plan: Plan) {
  const b = new Builder(), glass = new Builder(), open = [cab ? -L / 2 + 2.4 : -L / 2, ...plan.doors.flatMap((d) => [d - 0.75, d + 0.75]), L / 2], h = L / 2, side = (s: number, z0: number, z1: number, y0: number, y1: number, o: number, c: string, slant = 0) => b.quad([s * (1.42 + o), y0, z0], [s * (1.42 + o), y0, z1], [s * (1.42 + o), y1, z1 + slant], [s * (1.42 + o), y1, z0 + slant], [s, 0, 0], 1, 1, LAYER.plain, c);
  const back = (y: number) => 1.25 * Math.max(0, (y - 1.45) / 2.4) ** 1.2, st = cab ? [[-h, 0.8], [-h + 0.35, 0.9], [-h + 1.0, 0.97], [-h + 2.4, 1], [h, 1]] : [[-h, 1], [h, 1]], P = (i: number, k: number, s: number) => { const [z, sx] = st[i], [x, y] = RING[k]; return [s * x * sx, y - (cab ? Math.max(0, 1 - i / 3) * 0.16 * (y / 4) : 0), z + (cab && i < 3 ? back(y) * (1 - i * 0.28) : 0)]; };
  for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < RING.length - 1; k++) for (const s of [-1, 1]) { const nose = cab && i < 3; if (!power && i === st.length - 2 && k > 2) continue; const [x0, y0] = RING[k], [x1, y1] = RING[k + 1], l = Math.hypot(x1 - x0, y1 - y0) || 1, n = [(s * (y0 - y1)) / l, (x1 - x0) / l, nose ? -0.35 : 0], c = k < 2 ? (cab || k ? '#c5cacc' : '#9ba2a5') : nose && k === 3 && i > 0 ? BLACK : nose && i < 2 ? BLUE : k === 5 ? '#c9cfd1' : WHITE; b.quad(P(i, k, s), P(i, k + 1, s), P(i + 1, k + 1, s), P(i + 1, k, s), n, 1, 1, LAYER.plain, k < 3 && cab && i >= 2 && k > 0 ? BLUE : c); }
  if (!power) for (const s of [-1, 1]) { // walls with openings for windows and doors
    for (let i = 0; i < open.length; i += 2) { const a = open[i], c = open[i + 1], W = (y0: number, y1: number, x0: number, x1: number, z0: number, z1: number, col: string) => b.quad([s * x0, y0, z0], [s * x0, y0, z1], [s * x1, y1, z1], [s * x1, y1, z0], [s, 0, 0], 1, 1, LAYER.plain, col); W(1.0, 1.62, 1.42, 1.42, a, c, WHITE); W(0.52, 1.0, 1.34, 1.42, a, c, '#c9cfd1'); const lo = Math.max(a, plan.from - 0.05); if (lo > a) W(1.62, 2.72, 1.42, 1.41, a, lo, BLACK); glass.quad([s * 1.415, 1.62, lo], [s * 1.415, 1.62, c], [s * 1.415, 2.72, c], [s * 1.415, 2.72, lo], [s, 0, 0], 1, 1, LAYER.plain, '#fff'); }
    for (const z of [...pillars(plan), plan.from, h - 0.06]) side(s, z - 0.06, z + 0.06, 1.62, 2.72, 0.004, BLACK);
  }
  if (cab) { // raked black screen over a blue nose, route display above
    for (let k = 0; k < RING.length - 1; k++) { const a = P(0, k, 1), c = P(0, k + 1, 1); b.quad([-a[0], a[1], a[2]], a, c, [-c[0], c[1], c[2]], [0, 0.35, -1], 1, 1, LAYER.plain, k < 4 ? BLACK : k === 4 ? BLUE : DEEP); } const f = -h + 0.02;
    for (const s of [-1, 1]) { b.box(s * 0.86, 1.18, f, 0.17, 1.36, 0.05, 0, GLOW); b.box(s * 0.86, 1.0, f, 0.12, 1.12, 0.04, 0, '#b3141c'); b.box(s * 0.78, 0.62, f - 0.2, 0.09, 0.85, 0.22, 0, '#2b3033'); } b.box(0, 3.08, f + 0.72, 0.62, 3.32, 0.06, 0, '#0a0c0d'); b.box(0, 3.14, f + 0.65, 0.5, 3.25, 0.01, 0, GLOW); b.box(0, 0.4, f - 0.12, 0.22, 0.75, 0.25, 0, '#2b3033'); b.box(0, 0.15, -h + 0.5, 1.15, 0.52, 0.12, 0, '#33393c');
  }
  for (const e of cab ? [1] : [-1, 1]) for (const [x0, x1, y0, y1, x2, x3] of [[-1.4, 1.4, 0.52, 0.66, -1.4, 1.4], [-1.4, -0.48, 0.66, 2.75, -1.35, -0.48], [0.48, 1.4, 0.66, 2.75, 0.48, 1.35], [-1.35, 1.35, 2.75, 3.5, -1.3, 1.3]]) b.quad([x0, y0, e * h], [x1, y0, e * h], [x3, y1, e * h], [x2, y1, e * h], [0, 0, e], 1, 1, LAYER.plain, '#22282b'); // open passage between the coaches
  const z0 = cab ? -h + 2.6 : -h + 0.3, z1 = h - 0.3; for (const s of [-1, 1]) {
    if (power) { side(s, -h + 0.5, h - 0.5, 0.95, 3.0, 0.012, '#2a3033'); for (let y = 1.1; y < 2.9; y += 0.16) side(s, -h + 0.7, h - 0.7, y, y + 0.07, 0.02, '#4a5357'); continue; }
    side(s, z0 + 0.1, z0 + 2.3, 0.95, 1.66, 0.014, BLUE, 0.9); side(s, z0 + 3.6, z0 + 4.4, 0.95, 1.66, 0.014, BLUE, 0.9); side(s, z1 - 2.2, z1 - 0.9, 0.95, 1.66, 0.014, BLUE, 0.8); side(s, z0 + 0.6, z0 + 2.0, 1.12, 1.24, 0.02, '#f7f9f9');
    for (const d of plan.doors) { for (const e of [-0.8, 0.8]) side(s, d + e - 0.05, d + e + 0.05, 0.62, 2.95, 0.022, '#e3e8ea'); side(s, d - 0.85, d + 0.85, 2.88, 2.98, 0.022, '#e3e8ea'); side(s, d - 0.85, d + 0.85, 0.5, 0.68, 0.012, '#3a4144'); b.box(s * 1.4, 0.6, d, 0.12, 0.68, 0.75, 0, '#9aa3a6'); side(s, d + 0.79, d + 0.81, 1.6, 1.8, 0.03, '#3fbf62'); }
  }
  for (const [z, w, l, y] of power ? [[0, 1.1, 2.4, 0.35]] : [[-h * 0.35, 0.9, 1.5, 0.28], [h * 0.4, 0.95, 1.8, 0.24]]) b.box(0, 3.8, z, w, 3.88 + y, l, 0, '#8d9598');
  for (const z of power ? [0] : [-h + 3.2, h - 2.6]) { b.box(0, 0.32, z, 1.15, 0.7, 1.5, 0, '#272c2f'); for (const w of [-0.95, 0.95]) for (const s of [-1, 1]) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, e = ((i + 1) / 12) * 6.283, Q = (t: number, r: number) => [s * 1.17, 0.43 + Math.sin(t) * r, z + w + Math.cos(t) * r]; b.tri(Q(0, 0), Q(a, 0.43), Q(e, 0.43), [s, 0, 0], [[0, 0], [0, 0], [0, 0]], LAYER.plain, i % 3 ? '#4a5054' : GREY); } }
  b.box(0, 0.5, 0, 1.3, 0.62, h - 0.6, 0, '#30363a'); return { solid: b.geometry(), glass: glass.geometry() };
}

interface Car { m: THREE.Mesh; at: number; half: number; plan: Plan; flip: boolean; inner: THREE.Group; doors: { m: THREE.Object3D; s: number; z: number; e: number }[] }
export interface Place3 { u: number; o: number; face: number }
/** Runs from Nova Gorica station to Šempeter pri Gorici, waits, and comes back. Somebody may also take the levers, sit at a window or walk through. */
export class Railcar {
  readonly group = new THREE.Group(); readonly track: Track; readonly seats: Place3[] = []; readonly long: number;
  private cars: Car[] = []; s: number; v = 0; dir = 1; wait = 6; private a: number; private z: number; private bed: THREE.Mesh; readonly head = new THREE.Vector3(); auto = true; push = 0; private open = 0; private sideA = 1; private sideZ = 1; private face = document.createElement('canvas'); private sign: THREE.CanvasTexture; private shown = '';
  constructor(private world: World, phone: boolean, station: { x: number; z: number }) {
    const t = this.track = world.rail([-1003, 40], [-240, 2965], this.holes, !phone), mat = propMaterial(0.28, 0.12), room = propMaterial(0.45, 0, 0.5), soft = propMaterial(0.9, 0, 0.34), near = (x: number, z: number) => { let b = 1e9, r = 0; t.x.forEach((v, i) => { const d = Math.hypot(v - x, t.z[i] - z); if (d < b) { b = d; r = t.d[i]; } }); return r; };
    const pane = new THREE.MeshStandardMaterial({ color: '#3b4a52', transparent: true, opacity: 0.6, roughness: 0.04, metalness: 0.85, depthWrite: false }), chair = seat(!phone), wing = leaf(), cloth = dressed(0.22), folk = phone ? [] : [0, 1, 2, 3, 4, 5].map((v) => sitter(v)); this.face.width = 512; this.face.height = 64; this.sign = new THREE.CanvasTexture(this.face); this.sign.colorSpace = THREE.SRGBColorSpace; const screen = new THREE.MeshBasicMaterial({ map: this.sign, toneMapped: false });
    const list: [number, boolean, boolean, boolean][] = [[17.6, true, false, false], [17.4, false, false, false], [5.6, false, true, false], [17.6, true, false, true]]; const total = this.long = list.reduce((p, l) => p + l[0] + 0.5, 0) - 0.5; let at = 0; const M = new THREE.Matrix4(), rnd = (i: number) => Math.abs(Math.sin(i * 91.7) * 4375.85) % 1; let id = 0;
    for (const [L, cab, power, flip] of list) {
      const p = plan(L, cab, power), g = coach(L, cab, power, p), m = new THREE.Mesh(g.solid, mat); m.castShadow = m.receiveShadow = !phone; m.rotation.order = 'YXZ'; const inner = new THREE.Group(), c: Car = { m, at: total / 2 - at - L / 2, half: L / 2, plan: p, flip, inner, doors: [] }; this.cars.push(c); at += L + 0.5; this.group.add(m); m.add(inner); inner.add(new THREE.Mesh(cabin(p), room));
      if (power) continue; const w = new THREE.Mesh(g.glass, pane); w.renderOrder = 3; m.add(w);
      const spots: [number, number, number][] = []; for (const z of p.bays) for (const e of [-1, 1]) for (const s of [-1, 1]) for (const x of SEATS) { spots.push([s * x, z + e * ROW, e]); if (x === SEATS[0]) this.seats.push({ u: c.at + (flip ? 1 : -1) * (z + e * (ROW - 0.02)), o: (flip ? -1 : 1) * s * x, face: (flip ? -1 : 1) * e }); } if (cab) spots.push([0, -L / 2 + 2.12, 1]);
      const q = new THREE.InstancedMesh(chair, soft, spots.length); spots.forEach(([x, z, e], i) => q.setMatrixAt(i, M.makeRotationY(e > 0 ? 0 : Math.PI).setPosition(x, FLOOR, z))); q.receiveShadow = !phone; inner.add(q);
      const by = folk.map(() => [] as [number, number, number][]); spots.forEach((v, i) => { const r = rnd(++id); if (r < 0.2 && i < spots.length - 1 && folk.length) by[Math.floor(r * 30)].push(v); }); by.forEach((l, k) => { if (!l.length) return; const f = new THREE.InstancedMesh(folk[k], cloth, l.length); l.forEach(([x, z, e], i) => { f.setMatrixAt(i, M.makeRotationY(e > 0 ? 0 : Math.PI).setPosition(x, FLOOR + 0.47, z - e * 0.03)); f.setColorAt(i, new THREE.Color(['#c8503c', '#3f6c8f', '#e8e2d4', '#5d7f5e', '#d9a441', '#8d5a78'][(id + i) % 6])); }); inner.add(f); for (const [x, z] of l) { const u = c.at + (flip ? 1 : -1) * z, o = (flip ? -1 : 1) * x; const j = this.seats.findIndex((s) => Math.abs(s.u - u) < 0.2 && Math.abs(s.o - o) < 0.2); if (j >= 0) this.seats.splice(j, 1); } });
      for (const d of p.doors) for (const s of [-1, 1]) for (const e of [-1, 1]) { const l = new THREE.Mesh(wing, mat); l.position.set(s * 1.43, 0, d); if (e < 0) l.rotation.y = Math.PI; m.add(l); c.doors.push({ m: l, s, z: d, e }); }
      for (const [z, r] of [[L / 2 - 0.06, Math.PI], [cab ? p.from + 0.06 : -L / 2 + 0.06, 0]]) { const y = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.15), screen); y.position.set(0, 2.855, z); y.rotation.y = r; inner.add(y); }
    }
    this.a = Math.max(total / 2 + 2, near(-1006, 70)); this.z = Math.min(t.length - total / 2 - 2, near(-345, 2806)); this.s = this.a; this.bed = this.rails(phone); this.group.add(this.bed); const p = along(t, this.a), q = along(t, this.a + 3); this.sideA = (station.x - p.x) * -(q.z - p.z) + (station.z - p.z) * (q.x - p.x) > 0 ? 1 : -1; this.sideZ = -1;
  }
  private holes: number[][] = [];
  private rails(phone: boolean) {
    const b = new Builder(), t = this.track, w = this.world, P = (i: number, o: number, y: number) => { const j = Math.min(t.x.length - 1, i + 1), k = Math.max(0, i - 1), dx = t.x[j] - t.x[k], dz = t.z[j] - t.z[k], l = Math.hypot(dx, dz) || 1; return [t.x[i] - (dz / l) * o, t.y[i] + y, t.z[i] + (dx / l) * o]; };
    for (let i = 0; i + 3 < t.x.length; i += 3) for (const s of [-1, 1]) { const o = s * 0.72; b.quad(P(i, o - 0.035, 0.12), P(i + 3, o - 0.035, 0.12), P(i + 3, o + 0.035, 0.12), P(i, o + 0.035, 0.12), [0, 1, 0], 1, 1, LAYER.plain, '#a8adb0'); for (const k of [-1, 1]) b.quad(P(i, o + k * 0.035, 0), P(i + 3, o + k * 0.035, 0), P(i + 3, o + k * 0.035, 0.12), P(i, o + k * 0.035, 0.12), [0, 0.3, k], 1, 1, LAYER.plain, '#6b4a38'); }
    if (!phone) for (let i = 0; i + 3 < t.x.length; i += 3) { // raised bed of crushed stone, so that uneven ground never covers the sleepers
      const c = ['#8b8379', '#857d73', '#918980'][(i / 3) % 3]; b.quad(P(i, -1.75, 0.01), P(i + 3, -1.75, 0.01), P(i + 3, 1.75, 0.01), P(i, 1.75, 0.01), [0, 1, 0], 1, 1, LAYER.plain, c); for (const s of [-1, 1]) { const a = P(i, 0, 0), e = P(i, s, 0); b.quad(P(i, s * 1.75, 0.01), P(i + 3, s * 1.75, 0.01), P(i + 3, s * 2.35, -0.4), P(i, s * 2.35, -0.4), [e[0] - a[0], 1, e[2] - a[2]], 1, 1, LAYER.plain, c); }
    }
    if (!phone) for (let i = 0; i < t.x.length; i++) { const a = P(i, 0, 0), h = Math.atan2(t.z[Math.min(i + 1, t.z.length - 1)] - t.z[Math.max(0, i - 1)], t.x[Math.min(i + 1, t.x.length - 1)] - t.x[Math.max(0, i - 1)]); for (const e of [0, 0.66, 1.33]) { const S = (u: number, o: number) => [a[0] + Math.cos(h) * (e + u) - Math.sin(h) * o, a[1] + 0.07, a[2] + Math.sin(h) * (e + u) + Math.cos(h) * o]; b.quad(S(-0.12, -1.25), S(0.12, -1.25), S(0.12, 1.25), S(-0.12, 1.25), [0, 1, 0], 1, 1, LAYER.plain, '#a7a197'); } } // tops only: the sides would shimmer in the distance
    for (const [ax, ay, az, bx, by, bz] of this.holes) for (const [x, y, z, sx, sz] of [[ax, ay, az, ax - bx, az - bz], [bx, by, bz, bx - ax, bz - az]]) { // stone mouths of the tunnel under Kostanjevica
      const l = Math.hypot(sx, sz), n = [sx / l, 0, sz / l], Q = (o: number, u: number, d: number) => [x + n[2] * o + n[0] * (d + 0.9), y + u, z - n[0] * o + n[2] * (d + 0.9)], arc = (i: number, r: number, d: number) => { const e = Math.PI - (i / 14) * Math.PI; return Q(Math.cos(e) * r, 3.1 + Math.sin(e) * r, d); };
      b.quad(Q(-7, -5, 0), Q(7, -5, 0), Q(7, 8, 0), Q(-7, 8, 0), n, 1, 1, LAYER.plain, '#8f887b'); b.quad(Q(-7.3, 8, 0.2), Q(7.3, 8, 0.2), Q(7.3, 8.5, 0.2), Q(-7.3, 8.5, 0.2), n, 1, 1, LAYER.plain, '#a9a294'); b.quad(Q(-2.6, -0.3, 0.08), Q(2.6, -0.3, 0.08), Q(2.6, 3.1, 0.08), Q(-2.6, 3.1, 0.08), n, 1, 1, LAYER.plain, '#050607');
      for (const s of [-2.9, 2.9]) b.quad(Q(s - 0.3, -0.3, 0.12), Q(s + 0.3, -0.3, 0.12), Q(s + 0.3, 3.1, 0.12), Q(s - 0.3, 3.1, 0.12), n, 1, 1, LAYER.plain, '#b5ad9d'); for (let i = 0; i < 14; i++) { b.tri(Q(0, 3.1, 0.08), arc(i + 1, 2.6, 0.08), arc(i, 2.6, 0.08), n, [[0, 0], [0, 0], [0, 0]], LAYER.plain, '#050607'); b.quad(arc(i, 2.6, 0.12), arc(i + 1, 2.6, 0.12), arc(i + 1, 3.2, 0.12), arc(i, 3.2, 0.12), n, 1, 1, LAYER.plain, i % 2 ? '#b5ad9d' : '#a39b8b'); }
      for (const [o, w, lo] of [[-5.1, 1.9, -5], [5.1, 1.9, -5], [0, 3.3, 6.4]]) { const k = Q(o, 0, -3); b.box(k[0], y + lo, k[2], 2.95, y + 8, w, Math.atan2(n[2], n[0]), '#7d776b'); }
    }
    { // inside of the hill: a lined vault with a lamp every few metres
      const shade = (l: number) => '#' + new THREE.Color('#c9b48f').multiplyScalar(l * l).getHexString(), v = new Builder(), i0 = t.x.findIndex((x, i) => Math.hypot(x - BORE.ax, t.z[i] - BORE.az) < 2.2), i1 = t.x.findIndex((x, i) => Math.hypot(x - BORE.bx, t.z[i] - BORE.bz) < 2.2); if (i0 > 0 && i1 > i0) for (let i = i0; i < i1; i += 3) { const j = Math.min(i1, i + 3), A = (n: number, k: number) => { const e = Math.PI * (1 - k / 10); return k < 0 ? P(n, -2.6, -0.4) : k > 10 ? P(n, 2.6, -0.4) : P(n, Math.cos(e) * 2.6, 3.1 + Math.sin(e) * 2.6); }, m = P(i, 0, 2.6); for (let k = -1; k < 11; k++) { const a = A(i, k), c = A(i, k + 1); v.quad(a, A(j, k), A(j, k + 1), c, [m[0] - (a[0] + c[0]) / 2, m[1] - (a[1] + c[1]) / 2, m[2] - (a[2] + c[2]) / 2], 1, 1, LAYER.plain, shade(0.2 + 0.55 * Math.exp(-Math.min((i - i0) % 9, 9 - ((i - i0) % 9)) / 2.2) * (k === 2 || k === 7 || k === 1 || k === 8 ? 1 : 0.6) + (((i * 7 + k * 5) % 5) / 5) * 0.05)); } v.quad(P(i, -2.6, -0.02), P(j, -2.6, -0.02), P(j, 2.6, -0.02), P(i, 2.6, -0.02), [0, 1, 0], 1, 1, LAYER.plain, shade(0.2)); if ((i - i0) % 9 === 0) for (const s of [-1, 1]) { const l = P(i, s * 2.45, 3.4); v.box(l[0], l[1], l[2], 0.12, l[1] + 0.12, 0.12, 0, GLOW as unknown as string); } }
      const lining = new THREE.Mesh(v.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true })); this.group.add(lining);
    }
    // Šempeter halt: a plain platform on the embankment, with a shelter, a lamp and the name
    const p = along(t, this.z), q = along(t, this.z + 4), h = Math.atan2(q.z - p.z, q.x - p.x), u = [Math.cos(h), Math.sin(h)], v = [u[1], -u[0]], at = (a: number, o: number) => [p.x + u[0] * a + v[0] * o, p.z + u[1] * a + v[1] * o], y = p.y;
    for (let a = -32; a < 32; a += 8) { const s = along(t, this.z + a + 4), c = [s.x + v[0] * 3.1, s.z + v[1] * 3.1]; b.box(c[0], y - 1.6, c[1], 4.02, s.y + 0.5, 1.45, h, '#b9b4aa'); b.box(s.x + v[0] * 1.85, s.y + 0.5, s.z + v[1] * 1.85, 4.02, s.y + 0.515, 0.12, h, '#f2d44a'); }
    const box = (a: number, o: number, y0: number, y1: number, hx: number, hz: number, c: string) => { const e = at(a, o); b.box(e[0], y + y0, e[1], hx, y + y1, hz, h, c); }; for (const a of [-12.4, -7.6]) for (const o of [3.2, 4.3]) box(a, o, 0.5, 2.9, 0.05, 0.05, '#4d565a'); box(-10, 3.7, 2.9, 3.0, 2.8, 0.95, '#3c4649'); box(-10, 4.35, 0.7, 2.6, 2.4, 0.02, '#9db4bb'); box(-10, 4.05, 0.92, 0.98, 1.6, 0.2, '#8c6038'); for (const a of [-24, 4, 24]) { box(a, 4.2, 0.5, 5.2, 0.06, 0.06, '#8b9294'); box(a, 3.8, 5.15, 5.25, 0.3, 0.45, '#4d5356'); box(a, 3.8, 5.1, 5.15, 0.24, 0.36, GLOW); } for (const a of [16, 22]) box(a, 4.3, 0.5, 2.9, 0.05, 0.05, '#4d565a'); box(19, 4.3, 2.1, 2.9, 3.2, 0.05, '#1d6fb5'); void w;
    const m = new THREE.Mesh(b.geometry(), propMaterial(0.6, 0.1)); m.receiveShadow = !phone;
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128; const g = cv.getContext('2d')!; g.fillStyle = '#1d6fb5'; g.fillRect(0, 0, 1024, 128); g.fillStyle = '#fff'; g.font = '700 84px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ŠEMPETER PRI GORICI', 512, 68, 980); const x = new THREE.CanvasTexture(cv); x.colorSpace = THREE.SRGBColorSpace; const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 0.74), new THREE.MeshStandardMaterial({ map: x, roughness: 0.5 })), e = at(19, 4.23); sign.position.set(e[0], y + 2.5, e[1]); sign.rotation.y = Math.atan2(-v[0], -v[1]); m.add(sign); return m;
  }
  /** A spot in the train as a place in the world. u runs forward from the middle, o to the right. */
  at(u: number, o: number, y: number, out: THREE.Vector3) { const c = this.car(u), k = c.flip ? -1 : 1; return c.m.localToWorld(out.set(k * o, y, -k * (u - c.at))); }
  /** Direction towards Šempeter there, and the slope. */
  way(u: number) { const c = this.car(u); return { h: -c.m.rotation.y + (c.flip ? Math.PI : 0), tilt: (c.flip ? -1 : 1) * c.m.rotation.x }; }
  private car(u: number) { let b = this.cars[0]; for (const c of this.cars) if (Math.abs(u - c.at) - c.half < Math.abs(u - b.at) - b.half) b = c; return b; }
  private room(u: number) { const c = this.car(u), p = c.plan, z = -(c.flip ? -1 : 1) * (u - c.at); if (p.cab && z < p.from + 0.3) return -1; if (p.power || Math.abs(z) > p.h - 0.35) return 0.27; return p.doors.some((d) => Math.abs(z - d) < 0.66) ? 1.1 : 0.25; }
  /** Walks inside, along the aisle. */
  walk(p: { u: number; o: number }, du: number, dO: number) {
    const m = this.room(p.u + du); if (m >= 0 && Math.abs(p.o) <= m + 0.03) p.u += du; else if (m >= 0) p.o -= Math.sign(p.o) * Math.min(Math.abs(p.o), Math.abs(du)); const w = Math.max(0.2, this.room(p.u)); p.o = Math.max(-w, Math.min(w, p.o + dO));
  }
  /** Place of the driver at the leading end. */
  get cabAt(): Place3 { return { u: this.dir * (this.long / 2 - 2.06), o: 0, face: this.dir }; }
  get next() { return this.dir > 0 ? 'Šempeter pri Gorici' : 'Nova Gorica'; }
  get left() { return Math.abs((this.dir > 0 ? this.z : this.a) - this.s); }
  get atStop(): 'a' | 'z' | null { return this.v > 0.05 ? null : Math.abs(this.s - this.a) < 14 ? 'a' : Math.abs(this.s - this.z) < 14 ? 'z' : null; }
  /** Doors are open or opening. */
  get moving() { return this.open > 0.02; }
  /** Metres from the nearest coach. */
  gap(x: number, z: number) { let b = 1e9; for (const c of this.cars) { const p = c.m.position, r = c.m.rotation.y, s = -Math.sin(r), k = -Math.cos(r), a = (x - p.x) * s + (z - p.z) * k, o = Math.abs((x - p.x) * -k + (z - p.z) * s); b = Math.min(b, Math.hypot(o, Math.max(0, Math.abs(a) - c.half))); } return b; }
  /** Jumps to the station it is heading for. */
  arrive() { this.s = this.dir > 0 ? this.z : this.a; this.dir = -this.dir; this.v = 0; this.wait = 24; this.pose(); }
  /** A point of the track some metres before the train, with its heading towards Šempeter. */
  ahead(u: number, m: number) { const s = Math.max(2, Math.min(this.track.length - 2, this.s + u + this.dir * m)), p = along(this.track, s), q = along(this.track, s + 1.5); return { x: p.x, y: p.y, z: p.z, h: Math.atan2(q.x - p.x, -(q.z - p.z)) }; }
  /** Where one steps out. */
  exit(u: number) { u = Math.max(-14, Math.min(14, u)); const k = this.atStop === 'z' ? this.sideZ : this.sideA, p = this.at(u, k * 3.1, 0, new THREE.Vector3()); return { yaw: this.way(u).h + (k * Math.PI) / 2, x: p.x, z: p.z, y: this.atStop === 'z' ? p.y + 0.38 : p.y }; }
  private pose() { const t = this.track; for (const c of this.cars) { const { m, at, half } = c, g = half - (c.plan.power ? 0.8 : 2.8), f = along(t, this.s + at + g), r = along(t, this.s + at - g), d = Math.hypot(f.x - r.x, f.z - r.z) || 1; m.position.set((f.x + r.x) / 2, (f.y + r.y) / 2 + 0.12, (f.z + r.z) / 2); const h = Math.atan2(f.x - r.x, -(f.z - r.z)), p = Math.atan2(f.y - r.y, d); m.rotation.set(c.flip ? -p : p, -h + (c.flip ? Math.PI : 0), 0); m.updateMatrixWorld(); } }
  update(dt: number, eye: THREE.Vector3, clock = '') {
    const goal = this.dir > 0 ? this.z : this.a, left = Math.abs(goal - this.s), limit = Math.min(27.8, Math.sqrt(2 * 0.8 * left) + 0.12), arrive = () => { this.s = goal; this.dir = -this.dir; this.wait = 24; this.v = 0; };
    if (this.auto) { if (this.wait > 0) { this.wait -= dt; this.v = 0; } else { const want = Math.min(22, limit); this.v += Math.min(Math.max(want - this.v, -1.2 * dt), 0.75 * dt); this.s += this.dir * Math.min(this.v * dt, left); if (left < 0.25) arrive(); } }
    else { // at the levers: a long, heavy train that rolls on, and brakes by itself before the end of the line
      this.wait = 0; this.v += (this.push > 0 ? this.push * 1.1 * (1 - (this.v / 29) ** 2) : this.push < 0 ? this.push * 1.5 : -0.03) * dt; this.v = Math.max(0, Math.min(this.v, limit)); this.s += this.dir * Math.min(this.v * dt, left); if (left < 0.25) arrive();
    }
    const stop = this.atStop, want = stop && (this.auto ? this.wait > 1.6 && this.wait < 22.5 : this.push <= 0) ? 1 : 0; this.open += Math.max(-dt * 0.7, Math.min(dt * 0.7, want - this.open)); const side = stop === 'z' ? this.sideZ : this.sideA, k = this.open * this.open * (3 - 2 * this.open);
    this.pose(); this.cars.forEach((c, i) => { const { m } = c; const far = m.position.distanceTo(eye); m.visible = far < 2600; c.inner.visible = far < 170; if (i === 1) this.head.copy(m.position); for (const l of c.doors) { const on = (c.flip ? -l.s : l.s) === side ? k : 0; l.m.position.set(l.s * (1.43 + Math.min(1, on * 6) * 0.05), 0, l.z + l.e * on * 0.68); } });
    const text = `${stop ? '' : 'Naslednja postaja: '}${stop ? (stop === 'a' ? 'Nova Gorica' : 'Šempeter pri Gorici') : this.next}|${Math.round(this.v * 3.6)} km/h  ${clock}`; if (this.cars[0].inner.visible || this.cars[3].inner.visible) if (text !== this.shown) { this.shown = text; const g = this.face.getContext('2d')!, [l, r] = text.split('|'); g.fillStyle = '#0a0d10'; g.fillRect(0, 0, 512, 64); g.fillStyle = '#ffb52e'; g.font = '600 27px sans-serif'; g.textBaseline = 'middle'; g.fillText(l, 12, 34, 330); g.textAlign = 'right'; g.font = '600 22px sans-serif'; g.fillText(r, 500, 34); g.textAlign = 'left'; this.sign.needsUpdate = true; }
  }
}
