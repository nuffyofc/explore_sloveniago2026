import * as THREE from 'three';
import type { City } from './data';
import { fronts } from './landmarks';
import { GLSL, shared } from './materials';
import { colours, display, glasswork, HIGH, KINDS, WIDE, type Kind } from './shoppaint';
import { furniture, ROOM_GLSL } from './shoprooms';
import type { World } from './world';

type Row = [kind: Kind, name: string, x: number, z: number];
type Wall = { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; L: number; top: number; used: [number, number][] };
interface Front { kind: number; name: string; x: number; y: number; z: number; nx: number; nz: number; w: number; h: number; top: number }
const PLANKS = new Set<Kind>(['cafe', 'bar', 'restaurant', 'bakery', 'clothes', 'books', 'hotel', 'wine', 'shoes']), AWNING: Partial<Record<Kind, string>> = { cafe: '#8a3b2e', bakery: '#c98a3c', restaurant: '#2f5c4a', butcher: '#b3282d', wine: '#6b2338', books: '#2d5876', market: '#3c7d48', bar: '#27323a' };

/** A real-size shop window for every mapped business, on the wall that faces the street. Two draws for the whole city. */
export class Shops {
  readonly group = new THREE.Group();
  readonly list: Front[] = [];
  constructor(private city: City, private world: World, private skip: Set<number>, private phone: boolean) { this.done = this.make().catch((e) => console.error('shops', e)); }
  readonly done: Promise<void>;
  kindOf(f: Front) { return KINDS[f.kind]; }

  private async make() {
    const r = await fetch(`${import.meta.env.BASE_URL}data/shops.json`); if (!r.ok) throw new Error(String(r.status));
    const rows = (await r.json()) as Row[]; await document.fonts.load("700 40px 'Familjen Grotesk Variable'").catch(() => {});
    const special: Wall[] = fronts.map((f) => wallOf(f.a[0], f.a[1], f.b[0], f.b[1], f.inside, f.top)), cache = new Map<number, Wall[]>();
    for (const q of rows) { let gap = 99; for (const o of rows) if (o !== q) gap = Math.min(gap, Math.hypot(o[2] - q[2], o[3] - q[3])); this.place(q, special, cache, gap * 0.95); } // close neighbours share the wall
    this.group.add(await this.windows(), this.signs());
  }

  /** On the wall nearest to its mapped position. Shops deep inside a mall, or without a free piece of wall right there, get no window rather than a false one. */
  private place([kind, name, x, z]: Row, special: Wall[], cache: Map<number, Wall[]>, room: number) {
    const w = this.world, to = (s: Wall) => { const t = Math.min(s.L, Math.max(0, ((x - s.ax) * (s.bx - s.ax) + (z - s.az) * (s.bz - s.az)) / s.L)); return { t, d: Math.hypot(x - s.ax - ((s.bx - s.ax) * t) / s.L, z - s.az - ((s.bz - s.az) * t) / s.L) }; };
    let list = special.filter((s) => to(s).d < 12);
    if (!list.length) {
      let best = 5, home = -1; this.city.buildings.forEach((b, n) => { if (this.skip.has(n) || b.k === 6 || Math.abs(b.p[0] / 10 - x) > 160 || Math.abs(b.p[1] / 10 - z) > 160) return; let d = inside(b.p, x, z) ? -1 : 1e9; if (d > 0) for (const s of walls(b.p, b.t / 10)) d = Math.min(d, to(s).d); if (d < best) { best = d; home = n; } });
      if (home < 0) return; const c = cache.get(home) ?? walls(this.city.buildings[home].p, this.city.buildings[home].t / 10); cache.set(home, c); list = c;
    }
    const near = list.flatMap((s) => {
      const { t, d } = to(s); if (s.L < 2.6 || d > 13 || s.top - w.ground((s.ax + s.bx) / 2, (s.az + s.bz) / 2) < 2.6) return []; const k = t / s.L, ox = s.ax + (s.bx - s.ax) * k + s.nx * 1.6, oz = s.az + (s.bz - s.az) * k + s.nz * 1.6;
      return w.insideBuilding(ox, oz) ? [] : [{ s, t, cost: d + Math.min(20, w.toStreet(ox, oz)) * 0.3 }];
    }).sort((a, b) => a.cost - b.cost);
    for (const { s, t } of near.slice(0, 2)) {
      const width = Math.min(WIDE, s.L - 0.3, Math.max(3, room)), at = Math.min(s.L - width / 2 - 0.15, Math.max(width / 2 + 0.15, t));
      for (const shift of [0, 0.5, -0.5, 1, -1]) { // at most one shopfront along from the mapped spot
        const c = at + shift * (width + 0.2); if (c - width / 2 < 0 || c + width / 2 > s.L || s.used.some(([a, b]) => c + width / 2 > a && c - width / 2 < b)) continue;
        const X = s.ax + ((s.bx - s.ax) * c) / s.L, Z = s.az + ((s.bz - s.az) * c) / s.L, y = w.ground(X + s.nx * 0.6, Z + s.nz * 0.6) + 0.03; if (s.top - y < 2.5) continue; s.used.push([c - width / 2, c + width / 2]);
        this.list.push({ kind: KINDS.indexOf(kind), name, x: X + s.nx * 0.08, y, z: Z + s.nz * 0.08, nx: s.nx, nz: s.nz, w: width, h: Math.min(HIGH, s.top - y - 0.1), top: s.top }); return;
      }
    }
  }

  private async windows() {
    const W = this.phone ? 320 : 640, H = W / 2, n = KINDS.length, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d', { willReadFrequently: true })!;
    const stack = (paint: (k: Kind) => void) => {
      const d = new Uint8Array(W * H * 4 * n); KINDS.forEach((k, l) => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.scale(W / WIDE, W / WIDE); paint(k); const s = g.getImageData(0, 0, W, H).data; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (y * W + x) * 4, b = ((l * H + H - 1 - y) * W + x) * 4, q = s[a + 3] / 255; d[b] = s[a] * q; d[b + 1] = s[a + 1] * q; d[b + 2] = s[a + 2] * q; d[b + 3] = s[a + 3]; } });
      const t = new THREE.DataArrayTexture(d, W, H, n); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
    };
    const u = { uBox: { value: furniture() }, uWood: { value: KINDS.map((k) => (PLANKS.has(k) ? 1 : 0)) }, uShow: { value: stack((k) => display(g, k)) }, uPaint: { value: stack((k) => glasswork(g, k)) }, uFloor: { value: KINDS.map((k) => new THREE.Color(colours(k).floor)) }, uWall: { value: KINDS.map((k) => new THREE.Color(colours(k).wall)) } };
    const pos: number[] = [], nor: number[] = [], at: number[] = [];
    this.list.forEach((f, i) => { const tx = f.nz, tz = -f.nx, P = (s: number, y: number) => { pos.push(f.x + tx * s, f.y + y, f.z + tz * s); nor.push(f.nx, 0, f.nz); at.push(s - f.w / 2 + WIDE, y, f.kind, (i * 0.618) % 1); }, h = f.w / 2; P(-h, 0); P(h, 0); P(h, f.h); P(-h, 0); P(h, f.h); P(-h, f.h); });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('at', new THREE.Float32BufferAttribute(at, 4));
    const m = new THREE.MeshStandardMaterial({ roughness: 1 });
    m.onBeforeCompile = (s) => {
      shared(s); Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 at; varying vec4 vAt; varying vec3 vG, vNw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = at; vG = position; vNw = normal; if (distance(position, cameraPosition) > 420.) transformed = vec3(0., -9999., 0.);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `${GLSL}\nuniform sampler2DArray uShow, uPaint; uniform vec3 uFloor[${n}], uWall[${n}]; uniform float uWood[${n}]; varying vec4 vAt; varying vec3 vNw;\n${ROOM_GLSL(this.phone ? 16 : 44)}`)
        .replace('#include <color_fragment>', /* glsl */ `
vec2 size = vec2(${WIDE.toFixed(1)}, ${HIGH.toFixed(1)}), q = vAt.xy, dx = dFdx(q) / size, dy = dFdy(q) / size; float K = floor(vAt.z + .5); int kind = int(K);
vec3 V = normalize(vG - cameraPosition), N = normalize(vNw), T = vec3(N.z, 0., -N.x); vec2 s = vec2(dot(V, T), V.y) / max(-dot(V, N), .1);
vec4 paint = textureGrad(uPaint, vec3(q / size, K), dx, dy);
vec2 a = q + s * .55; vec4 show = a.x > .05 && a.y > 0. && a.x < size.x - .05 && a.y < size.y ? textureGrad(uShow, vec3(a / size, K), dx, dy) : vec4(0.);
float turn = step(.5, fract(vAt.w * 7.)); vec3 eye = vec3(turn > .5 ? size.x - q.x : q.x, q.y, .02), into = normalize(vec3(dot(V, T) * (turn > .5 ? -1. : 1.), V.y, max(.02, -dot(V, N))));
vec3 inner = look(kind, eye, into, vAt.w, length(vG - cameraPosition)); inner = mix(inner, show.rgb * 1.05, show.a);
float open = step(.16, vAt.w); gGlow = inner * (1. - paint.a) * (uDay * .6 * (1. - uNight) + vec3(.2, .175, .14) + uNight * mix(.05, 1.05, open) * vec3(1., .84, .62)) + paint.rgb * uNight * open * .14;
diffuseColor.rgb = paint.rgb; gRough = mix(.05, .5, paint.a);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * lamp(vG) + gGlow;');
    };
    const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.receiveShadow = !this.phone; return mesh;
  }

  /** Name boards with the real names, and awnings. All lettering sits in one picture. */
  private signs() {
    const k = this.phone ? 0.5 : 1, W = 2048 * k, row = 48 * k, cells: [number, number, number][] = [], cv = document.createElement('canvas'), g = cv.getContext('2d')!, font = `700 ${34 * k}px 'Familjen Grotesk Variable', sans-serif`; let x = row, y = 0; g.font = font;
    for (const f of this.list) { const w = f.name ? Math.min(620 * k, g.measureText(f.name).width + 28 * k) : 0; if (x + w > W) { x = 0; y += row; } cells.push([x, y, w]); x += w + 8 * k; }
    const H = Math.min(4096, y + row); cv.width = W; cv.height = H; g.font = font; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillRect(0, 0, row, row);
    this.list.forEach((f, i) => { const [a, b, w] = cells[i], c = colours(KINDS[f.kind]); if (!w) return; g.fillStyle = c.frame; g.fillRect(a - 4 * k, b, w + 8 * k, row); g.fillStyle = c.ink; g.fillText(f.name, a + w / 2, b + row * 0.54, w - 16 * k); });
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], C = new THREE.Color(), plain = [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]].map(([a, b]) => [(a * row) / W, 1 - (b * row) / H]);
    const quad = (p: number[][], n: number[], c: string, t = plain) => { C.set(c); for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); nor.push(...n); uv.push(...t[i]); col.push(C.r, C.g, C.b); } };
    this.list.forEach((f, i) => {
      const kind = KINDS[f.kind], c = colours(kind), tx = f.nz, tz = -f.nx, P = (s: number, y_: number, d: number) => [f.x + tx * s + f.nx * d, f.y + y_, f.z + tz * s + f.nz * d], n = [f.nx, 0, f.nz], h = f.w / 2, hi = Math.min(f.h + 0.56, f.top - f.y - 0.02), lo = hi - 0.56, sideways = [tx, 0, tz];
      quad([P(-h, lo, 0.1), P(h, lo, 0.1), P(h, hi, 0.1), P(-h, hi, 0.1)], n, c.frame); quad([P(-h, hi, -0.08), P(h, hi, -0.08), P(h, hi, 0.1), P(-h, hi, 0.1)], [0, 1, 0], c.frame); quad([P(-h, lo, 0), P(h, lo, 0), P(h, lo, 0.1), P(-h, lo, 0.1)], [0, -1, 0], c.frame); for (const s of [-h, h]) quad([P(s, lo, -0.08), P(s, lo, 0.1), P(s, hi, 0.1), P(s, hi, -0.08)], sideways.map((v) => v * Math.sign(s)), c.frame);
      const [a, b, w] = cells[i]; if (w) { const tall = 0.46, half = Math.min(h - 0.08, ((w / row) * tall) / 2), m = (lo + hi) / 2; quad([P(-half, m - tall / 2, 0.115), P(half, m - tall / 2, 0.115), P(half, m + tall / 2, 0.115), P(-half, m + tall / 2, 0.115)], n, '#ffffff', [[a, b + row - 3 * k], [a + w, b + row - 3 * k], [a + w, b + 3 * k], [a, b + 3 * k]].map(([p, q]) => [p / W, 1 - q / H])); }
      const cloth = AWNING[kind]; if (!cloth || (i * 0.37) % 1 > 0.55 || f.h < 3.1) return; // striped cloth over the glass, not over the door sign
      const N = Math.round(f.w / 0.42), up = [f.nx * 0.42, 0.9, f.nz * 0.42]; for (let q = 0; q < N; q++) { const s0 = -h + (f.w * q) / N, s1 = -h + (f.w * (q + 1)) / N, t = q % 2 ? '#f3efe6' : cloth; for (const d of [1, -1]) quad([P(s0, 2.72, 1.25), P(s1, 2.72, 1.25), P(s1, lo, 0.1), P(s0, lo, 0.1)], up.map((v) => v * d), t); quad([P(s0, 2.52, 1.25), P(s1, 2.52, 1.25), P(s1, 2.72, 1.25), P(s0, 2.72, 1.25)], n, t); }
    });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.75, side: THREE.DoubleSide });
    m.onBeforeCompile = (s) => { shared(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position; if (distance(position, cameraPosition) > 420.) transformed = vec3(0., -9999., 0.);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', GLSL).replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (lamp(vG) + uNight * .55);'); };
    const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = !this.phone; return mesh;
  }
}

function wallOf(ax: number, az: number, bx: number, bz: number, mid: [number, number], top: number): Wall {
  const L = Math.hypot(bx - ax, bz - az) || 1; let nx = (bz - az) / L, nz = -(bx - ax) / L; if ((mid[0] - ax) * nx + (mid[1] - az) * nz > 0) { nx = -nx; nz = -nz; } return { ax, az, bx, bz, nx, nz, L, top, used: [] };
}
function walls(r: number[], top: number): Wall[] {
  let area = 0; for (let i = 0; i < r.length; i += 2) { const o = (i + 2) % r.length; area += r[i] * r[o + 1] - r[o] * r[i + 1]; } const w = area > 0 ? 1 : -1, out: Wall[] = [];
  for (let i = 0; i < r.length; i += 2) { const o = (i + 2) % r.length, ax = r[i] / 10, az = r[i + 1] / 10, bx = r[o] / 10, bz = r[o + 1] / 10, L = Math.hypot(bx - ax, bz - az); if (L > 0.1) out.push({ ax, az, bx, bz, nx: ((bz - az) / L) * w, nz: (-(bx - ax) / L) * w, L, top, used: [] }); }
  return out;
}
function inside(r: number[], x: number, z: number) { let on = false; x *= 10; z *= 10; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) on = !on; return on; }
