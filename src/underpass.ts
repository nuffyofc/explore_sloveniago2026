import * as THREE from 'three';
import { BORE, cutHalf, HOLES, MOST, onRun, RUNS, TUNNEL } from './bombi';
import { BORES, type Bore } from './bores';
import { Builder, LAYER } from './facades';
import { groundMaterial } from './ground';
import { grey } from './materials';
import { env } from './sky';
import type { World } from './world';

/** Road tunnels, cycle tunnel and underpasses of the real map (bores.ts): lined tube, mouth, open cutting with its walls, road surface. */
type P3 = number[];
interface Rib { x: number; z: number; y: number; s: number; nx: number; nz: number }
/** A line cut into pieces of at most `step` metres, each point with the direction to its right (longer in bends). */
export function ribs(p: P3[], step: number): Rib[] {
  const dir = (i: number) => { const a = p[Math.max(0, i)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }, out: Rib[] = []; let s = 0;
  for (let i = 0; i < p.length; i++) {
    const [ax, az, ay] = p[i], n = i ? dir(i - 1) : dir(0), m = i < p.length - 1 ? dir(i) : n, k = 1 / Math.max(0.6, 1 + n[0] * m[0] + n[1] * m[1]); out.push({ x: ax, z: az, y: ay, s, nx: (n[0] + m[0]) * k, nz: (n[1] + m[1]) * k }); if (i === p.length - 1) break;
    const [bx, bz, by] = p[i + 1], L = Math.hypot(bx - ax, bz - az), c = Math.ceil(L / step); for (let j = 1; j < c; j++) { const t = j / c; out.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, y: ay + (by - ay) * t, s: s + L * t, nx: m[0], nz: m[1] }); } s += L;
  }
  return out;
}
const off = (r: Rib, o: number, y: number) => [r.x + r.nx * o, r.y + y, r.z + r.nz * o];

const KIND: Record<string, number> = { road: 0, walk: 1, cycle: 2, plain: 3, foot: 4, gravel: 5 }, LOOK: Record<string, number> = { concrete: 0, stone: 1, box: 2, crib: 2, tile: 3 };
const tubeShader = { side: THREE.DoubleSide, vertexShader: 'attribute vec3 at; varying vec3 vA, vW; void main(){ vA = at; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: /* glsl */ `
uniform vec3 day; uniform float night, uL, uHW, uH, uKind, uLook, uArc; varying vec3 vA, vW;
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float line(float d, float w){ float a = fwidth(d) + .004; return 1. - smoothstep(w - a, w + a, abs(d)); }
void main(){
  float s = vA.x, v = vA.y, far = distance(vW, cameraPosition), fine = smoothstep(40., 8., far), wet = n2(vec2(s * .7, v * .3 + vA.z * 9.)); vec3 c;
  bool vault = uLook < 1.5, stone = uLook > .5 && uLook < 1.5, tile = uLook > 2.5; float pitch = stone ? 8. : vault ? 12. : tile ? 3. : 9., beat = pow(.5 + .5 * cos(s * 6.2832 / pitch), 2.);
  vec3 lamps = (stone ? vec3(1., .93, .8) : vec3(1., .95, .86)) * (vault ? .2 + .42 * beat : tile ? .62 : (.14 + .42 * beat) * mix(uL > 60. ? .95 : .45, 1., night)), sun = mix(vec3(dot(day, vec3(.3, .55, .15))), day, .35) * (exp(-s * .17) + exp(-(uL - s) * .17)) * .95, light = lamps + sun;
  if (vA.z < .5) { // road
    vec3 tar = vec3(.125, .125, .13) * (.8 + .22 * n2(vW.xz * 1.3) + mix(.12, .24 * h2(floor(vW.xz * 60.)), fine)), slab = vec3(.34, .335, .32) * (.85 + .25 * n2(vW.xz * 3.)), white = vec3(.62); c = tar; float dash = step(fract(s / 9.), .4);
    if (uKind < .5) { c = mix(c, white, line(v, .07) * dash); c = mix(c, white, line(abs(v) - 3.25, .07)); float w = uHW - 1.05; if (abs(v) > w) c = slab; c *= 1. - .6 * line(abs(v) - w, .05); }
    else if (uKind < 1.5) { c = mix(c, white, line(v + 1.7, .07) * dash); c = mix(c, white, line(abs(v + 1.7) - 3.25, .07)); if (v > 2.) c = v > 3.9 ? slab : mix(tar * 1.3, white, line(v - 3.8, .05)); if (v < -5.25) c = slab; c *= 1. - .6 * line(v - 2., .06); }
    else if (uKind < 2.5) { float e = -uHW + 1.25, m = (e + uHW) * .5; c = tar * 1.35; c = mix(c, white, line(v - m, .05) * step(fract(s / 3.), .5)); if (v < e) c = slab * .85; c *= 1. - .6 * line(v - e, .05); }
    else if (uKind > 4.5) c = vec3(.3, .28, .24) * (.6 + .6 * n2(vW.xz * 14.));
    else if (tile) { vec2 q = vec2(s / .3, v / .15); c = (v < -.6 ? vec3(.36, .115, .07) : vec3(.45, .19, .115)) * (.82 + .3 * h2(floor(q))) * (1. - .35 * fine * step(.46, max(abs(fract(q.x) - .5), abs(fract(q.y) - .5)))); }
    else if (uKind > 3.5) { vec2 q = vec2(s, v) / .5; c = slab * (.88 + .2 * h2(floor(q))) * (1. - .4 * fine * step(.485, max(abs(fract(q.x) - .5), abs(fract(q.y) - .5)))); }
    c *= light * (.75 + .25 * smoothstep(uHW, uHW - .6, abs(v)));
  } else { // walls (v = height) and vault or ceiling (v = metres along the curve)
    float high = vA.z > 1.5 ? uH + v : v; vec2 q; vec3 wall; if (vA.z > 1.5 && v > uArc * .5) high = uH + uArc - v;
    if (stone) { float row = floor(high / .34); q = vec2(s / .62 + h2(vec2(row, vA.z)) * .9, high / .34); vec2 f = fract(q); wall = mix(vec3(.42, .375, .3), vec3(.5, .38, .2), smoothstep(.5, .8, n2(vec2(s * .16, high * .3)))) * (.6 + .5 * h2(floor(q)) + .3 * n2(vec2(s, high) * 9.)); wall *= mix(.8, .5 + .5 * smoothstep(0., .1, min(min(f.x, 1. - f.x), min(f.y, 1. - f.y))), fine); wall *= 1. - .5 * smoothstep(.55, .85, wet) * smoothstep(0., 4., high); }
    else if (tile && vA.z < 1.5) { q = vec2(s / .2, high / .1); wall = vec3(.84, .86, .86) * (.95 + .08 * h2(floor(q))) * (1. - .25 * fine * step(.47, max(abs(fract(q.x) - .5), abs(fract(q.y) - .5)))); }
    else { wall = (tile ? vec3(.78) : vec3(.47, .455, .425)) * (.84 + .2 * n2(vec2(s, high) * .9) + .1 * n2(vec2(s, high) * 11.)); wall *= 1. - .22 * mix(.3, 1., fine) * line(fract(high / .5) - .5, .02); wall *= 1. - .3 * line(fract(s / (vault ? 8. : 6.)) * (vault ? 8. : 6.) - .5, .02); wall *= 1. - .35 * smoothstep(.6, .9, n2(vec2(s * 1.6, high * .12))) * step(vA.z, 1.5); if (vault && high < 2.6) wall = mix(wall, vec3(.62, .62, .6), .55); }
    c = wall * light * (.7 + .3 * smoothstep(0., 1.2, high)) * (vA.z > 1.5 ? .85 : 1.);
    if (vA.z > 1.5) { float m = v - uArc * .5, run = (fract(s / pitch + .5) - .5) * pitch, row = stone ? abs(m + .5) : vault ? abs(abs(m) - uArc * .17) : abs(m), wide = stone ? .06 : .13, lit = step(row, wide) * step(abs(run), tile ? 1.2 : .6); c = mix(c, vec3(.05), step(row, wide + .05) * step(abs(run), tile ? 1.25 : .66)); c = mix(c, vec3(2.9, 2.75, 2.4) * (uLook > 1.5 && !tile ? mix(.45, 1., night) : 1.), lit); c += lamps * .7 * exp(-(row * 1.6 + abs(run) * .5)) * (1. - lit); }
  }
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` };

/** Cross-section of the road in the cuttings as a mask for the ground shader: red asphalt, green paving, both gravel, blue on top is paint. */
function section(kind: string, hw: number) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256; const g = cv.getContext('2d')!, W = hw, X = (o: number) => ((o + W) / (2 * W)) * 256, bar = (c: string, a: number, b: number, y0 = 0, y1 = 256) => { g.fillStyle = c; g.fillRect(X(a), y0, X(b) - X(a), y1 - y0); }, T = '#f00', S = '#0f0', L = '#f0f', K = '#0ff';
  bar(kind === 'gravel' ? '#ff0' : kind === 'foot' ? S : T, -W, W);
  if (kind === 'road') { bar(S, -W, -W + 2.1); bar(S, W - 2.1, W); bar(K, -W + 1.95, -W + 2.1); bar(K, W - 2.1, W - 1.95); bar(L, -0.08, 0.08, 0, 102); for (const s of [-3.25, 3.25]) bar(L, s - 0.08, s + 0.08); }
  if (kind === 'walk') { bar(L, -1.78, -1.62, 0, 102); for (const s of [-4.95, 1.55]) bar(L, s - 0.08, s + 0.08); bar(S, -W, -5.3); bar(K, 1.95, 2.1); bar(L, 3.75, 3.85); bar(S, 3.85, W); }
  if (kind === 'cycle') { const e = -W + 1.8, m = (e + W) / 2; bar(S, -W, e); bar(K, e - 0.05, e + 0.1); bar(L, m - 0.05, m + 0.05, 0, 43); bar(L, m - 0.05, m + 0.05, 85, 128); bar(L, m - 0.05, m + 0.05, 171, 213); }
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const holeless = { value: 0 };
/** The ground shader for our own road pieces: the same surfaces, but never cut away. */
export function roadMaterial(mask: THREE.Texture) { const m = groundMaterial(grey('#7d8a63'), mask), f = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { f.call(m, s, r); s.uniforms.uHoleN = holeless; }; return m; }

const CONCRETE = '#b4b0a6', STONE = '#b3a88f', IVY = '#5c6c42', EDGE = 0.25; // the road reaches a little under the walls
export class Underpasses {
  readonly group = new THREE.Group(); inside = false;
  private sites: { g: THREE.Object3D; x: number; z: number; r: number }[] = []; private holes: { a: number[]; b: number[] }[] = []; private at = new THREE.Vector3(1e9, 0, 0); private floors = new Map<string, THREE.Material>();
  constructor(private world: World, private wallMat: THREE.Material, private phone: boolean) {
    const T = TUNNEL, ext = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, hw: number, h: number, e0: number, e1: number) => { const l = Math.hypot(bx - ax, bz - az) || 1, p = e0 / l, q = 1 + e1 / l, m = (a: number, b: number, t: number) => a + (b - a) * t; this.holes.push({ a: [m(ax, bx, -p), m(ay, by, -p), m(az, bz, -p), hw], b: [m(ax, bx, q), m(ay, by, q), m(az, bz, q), h] }); };
    ext(T.ax, T.ay, T.az, T.bx, T.by, T.bz, T.half, -1, 0.2, 0.2); ext(BORE.ax, BORE.ay, BORE.az, BORE.bx, BORE.by, BORE.bz, 2.6, 5.6, 0.9, 0.9);
    for (const b of BORES) {
      const half = cutHalf(b), n = b.t.length; this.group.add(this.site(b, half));
      for (let i = 1; i < n; i++) ext(b.t[i - 1][0], b.t[i - 1][2], b.t[i - 1][1], b.t[i][0], b.t[i][2], b.t[i][1], b.hw, b.vault ? -b.h : b.h, 0.4, 0.4);
      for (const e of [0, 1]) { // where the road meets the mouth at an angle, the wedge between the two is dug away as well
        const m = b.t[e ? n - 1 : 0], q = b.t[e ? n - 2 : 1], c = e ? b.b[1] : b.a[b.a.length - 2], l = Math.hypot(m[0] - q[0], m[1] - q[1]), ux = (m[0] - q[0]) / l, uz = (m[1] - q[1]) / l, k = Math.hypot(c[0] - m[0], c[1] - m[1]), turn = Math.abs(ux * (c[1] - m[1]) - uz * (c[0] - m[0])) / k; if (turn < 0.05) continue;
        const d = half * turn + 0.5; ext(m[0], m[2], m[1], m[0] + ux * d, m[2], m[1] + uz * d, half + 0.15, 99, 0.2, 0);
      }
      for (const line of [b.a, b.b]) { // fewer, longer pieces will do for cutting the ground
        let k = 0;
        for (let i = 1; i < line.length; i++) {
          const bad = i + 1 < line.length && line.slice(k + 1, i + 1).some((p) => { const [ax, az, ay] = line[k], [bx, bz, by] = line[i + 1], l = Math.hypot(bx - ax, bz - az), t = ((p[0] - ax) * (bx - ax) + (p[1] - az) * (bz - az)) / (l * l); return Math.abs((p[0] - ax) * (bz - az) - (p[1] - az) * (bx - ax)) / l > 0.1 || Math.abs(ay + (by - ay) * t - p[2]) > 0.6; });
          if (bad || i === line.length - 1) { const p = line[k], q = line[i]; ext(p[0], p[2], p[1], q[0], q[2], q[1], half + 0.15, 99, k ? half * 0.25 : 0, i < line.length - 1 ? half * 0.25 : 0); k = i; }
        }
      }
    }
  }
  private floor(kind: string, hw: number) { const k = kind + hw; let m = this.floors.get(k); if (!m) this.floors.set(k, (m = roadMaterial(section(kind, hw)))); return m; }
  private site(b: Bore, half: number) {
    const g = new THREE.Group(), w = this.world, walls = new Builder(), sh = !this.phone, mid = b.t[b.t.length >> 1], add = (geo: THREE.BufferGeometry, m: THREE.Material, cast = false) => { const o = new THREE.Mesh(geo, m); o.receiveShadow = sh; o.castShadow = sh && cast; g.add(o); return o; };
    // ---------- tube ----------
    {
      const pos: number[] = [], at: number[] = [], R = ribs(b.t, 24), L = R[R.length - 1].s, N = this.phone ? 14 : 24, arc = b.vault ? Math.PI * b.hw : 2 * b.hw, prof: number[][] = [[-b.hw, 0, -b.hw, 0], [b.hw, 0, b.hw, 0], [b.hw, 0, 0, 1], [b.hw, b.h, b.h, 1], [-b.hw, 0, 0, 1], [-b.hw, b.h, b.h, 1]];
      if (b.vault) for (let i = 0; i < N; i++) for (const e of [0, 1]) { const a = ((i + e) / N) * Math.PI; prof.push([Math.cos(a) * b.hw, b.h + Math.sin(a) * b.hw, ((i + e) / N) * arc, 2]); } else prof.push([b.hw, b.h, 0, 2], [-b.hw, b.h, arc, 2]);
      for (let i = 1; i < R.length; i++) for (let k = 0; k < prof.length; k += 2) { const p = R[i - 1], q = R[i], c = prof[k], d = prof[k + 1], v = [[p, c], [q, c], [q, d], [p, d]] as [Rib, number[]][]; for (const j of [0, 1, 2, 0, 2, 3]) { const [r, m] = v[j]; pos.push(...off(r, m[0], m[1])); at.push(r.s, m[2], m[3]); } }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('at', new THREE.Float32BufferAttribute(at, 3)); geo.computeBoundingSphere();
      g.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...tubeShader, uniforms: { day: env.day, night: env.night, uL: { value: L }, uHW: { value: b.hw }, uH: { value: b.h }, uKind: { value: KIND[b.floor] }, uLook: { value: LOOK[b.look] }, uArc: { value: arc } } })));
      // where the hill is too low to cover it, a slab does
      const need = (o: number) => (b.vault ? b.h + Math.sqrt(Math.max(0, b.hw ** 2 - o * o)) : b.h) + 0.12, S = ribs(b.t, 1.5), bare = (r: Rib) => [-1, -0.5, 0, 0.5, 1].some((k) => { const p = off(r, k * b.hw, 0); return w.terrain(p[0], p[2]) - r.y < need(k * b.hw); }), top = b.h + (b.vault ? b.hw : 0) + 0.4, c = b.look === 'concrete' || b.look === 'stone' ? '#6f7a4c' : CONCRETE, e = b.hw + 0.3;
      for (let i = 1; i < S.length; i++) { const p = S[i - 1], q = S[i]; if (!bare(p) && !bare(q)) continue; walls.quad(off(p, -e, top), off(q, -e, top), off(q, e, top), off(p, e, top), [0, 1, 0], 1, 1, LAYER.plain, c); for (const k of [-1, 1]) walls.quad(off(p, k * e, top - 2.2), off(q, k * e, top - 2.2), off(q, k * e, top), off(p, k * e, top), [p.nx * k, 0, p.nz * k], 1, 1, LAYER.plain, c); }
      this.mouth(walls, b, half, R[0], -1); this.mouth(walls, b, half, R[R.length - 1], 1);
    }
    // ---------- cuttings ----------
    for (const line of [b.a, b.b]) {
      const R = ribs(line, 1), first = line === b.a, len = R[R.length - 1].s, C = 8, pos: number[] = [], uv: number[] = [], idx: number[] = [], low = (r: Rib, o: number) => { const p = off(r, o, 0); return w.ease(p[0], p[2], p[1], first ? r.s : len - r.s, r.nx * o, r.nz * o) - r.y; };
      R.forEach((r, i) => { for (let j = 0; j <= C; j++) { const o = (j / C) * 2 - 1, q = o * (half + EDGE); pos.push(...off(r, q, low(r, q))); uv.push((o + 1) / 2, r.s / 9); if (i && j) { const a = i * (C + 1) + j, e = a - C - 1; idx.push(e - 1, e, a - 1, e, a, a - 1); } } });
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeBoundingSphere();
      add(geo, this.floor(b.floor, half + EDGE)); for (const k of [-1, 1]) this.side(walls, b, half, R, k, low);
    }
    for (const e of [0, 1]) { // road in the wedge where cutting and mouth meet at an angle
      const m = b.t[e ? b.t.length - 1 : 0], q = b.t[e ? b.t.length - 2 : 1], c = e ? b.b[1] : b.a[b.a.length - 2], l = Math.hypot(m[0] - q[0], m[1] - q[1]), ux = (m[0] - q[0]) / l, uz = (m[1] - q[1]) / l, turn = Math.abs(ux * (c[1] - m[1]) - uz * (c[0] - m[0])) / Math.hypot(c[0] - m[0], c[1] - m[1]); if (turn < 0.05) continue;
      const d = half * turn + 0.5, s = e ? 1 : -1, P = (t: number, o: number) => [m[0] + ux * t - uz * s * o, m[2] - 0.03, m[1] + uz * t + ux * s * o], h = half + EDGE, geo = new THREE.BufferGeometry(); // same left and right as the road
      geo.setAttribute('position', new THREE.Float32BufferAttribute([...P(-0.5, -h), ...P(-0.5, h), ...P(d, -h), ...P(d, h)], 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0.5, 1, 0.5, 0, 0.6, 1, 0.6], 2)); geo.setIndex(e ? [0, 1, 2, 1, 3, 2] : [0, 2, 1, 1, 2, 3]); geo.computeBoundingSphere(); add(geo, this.floor(b.floor, half + EDGE));
    }
    add(walls.geometry(), this.wallMat, true); let r = 0; for (const l of [b.a, b.t, b.b]) for (const p of l) r = Math.max(r, Math.hypot(p[0] - mid[0], p[1] - mid[1])); this.sites.push({ g, x: mid[0], z: mid[1], r }); return g;
  }
  /** The wall round one end of the tube. dir = 1 where the road leaves it. */
  private mouth(b: Builder, t: Bore, half: number, r: Rib, dir: number) {
    const w = this.world, l = Math.hypot(r.nx, r.nz), rx = r.nx / l, rz = r.nz / l, n = [rz * dir, 0, -rx * dir], Q = (o: number, y: number, d: number) => [r.x + rx * o + n[0] * d, r.y + y, r.z + rz * o + n[2] * d], W = half + 0.5, crown = t.h + (t.vault ? t.hw : 0), stone = t.look === 'stone', lay = stone ? LAYER.ashlar : LAYER.plain, c = stone ? STONE : CONCRETE, turn = Math.atan2(rz, rx);
    let TOP = crown + (t.hw > 3 ? 1 : 0.6); for (let o = -W; o <= W; o += W / 4) for (const d of [-0.6, -2]) { const q = Q(o, 0, d); TOP = Math.max(TOP, Math.min(crown + 4, w.terrain(q[0], q[2]) - r.y + 0.25)); }
    const N = this.phone ? 12 : 22, ring: number[][] = [[-t.hw, -0.3], [-t.hw, t.h]]; if (t.vault) for (let i = 1; i < N; i++) { const a = Math.PI - (i / N) * Math.PI; ring.push([Math.cos(a) * t.hw, t.h + Math.sin(a) * t.hw]); } ring.push([t.hw, t.h], [t.hw, -0.3]);
    const face = (o0: number, y0: number, o1: number, y1: number) => { const v = [[o0, y0], [o1, y1], [o1, TOP], [o0, TOP]], q = v.map(([o, y]) => Q(o, y, 0.25)), uv = v.map(([o, y]) => [o / 2, y / 2]); b.tri(q[0], q[1], q[2], n, [uv[0], uv[1], uv[2]], lay, c); b.tri(q[0], q[2], q[3], n, [uv[0], uv[2], uv[3]], lay, c); };
    face(-W, -1.2, -t.hw, -1.2); face(t.hw, -1.2, W, -1.2);
    for (let i = 1; i < ring.length; i++) {
      const [o0, y0] = ring[i - 1], [o1, y1] = ring[i], m = [-(o0 + o1) / 2, t.h * 0.6 - (y0 + y1) / 2], k = Math.hypot(m[0], m[1]) || 1; if (o1 > o0 + 0.01) face(o0, y0, o1, y1);
      b.quad(Q(o0, y0, 0), Q(o1, y1, 0), Q(o1, y1, 0.36), Q(o0, y0, 0.36), [(rx * m[0]) / k, m[1] / k, (rz * m[0]) / k], 1, 1, LAYER.plain, stone ? '#8d836f' : '#96938a');
      if (t.vault) { const grow = ([o, y]: number[]) => (y < t.h ? [Math.sign(o) * (t.hw + 0.5), y] : [o * (1 + 0.5 / t.hw), t.h + (y - t.h) * (1 + 0.5 / t.hw)]), e = grow(ring[i - 1]), f = grow(ring[i]); b.quad(Q(o0, y0, 0.36), Q(o1, y1, 0.36), Q(f[0], f[1], 0.36), Q(e[0], e[1], 0.36), n, 1, 1, LAYER.plain, stone ? (i % 2 ? '#cbbfa5' : '#b9ad94') : '#c9c6bd'); }
    }
    b.quad(Q(-W, crown, -0.45), Q(W, crown, -0.45), Q(W, TOP, -0.45), Q(-W, TOP, -0.45), [-n[0], 0, -n[2]], 1, 1, LAYER.plain, c); for (const k of [-1, 1]) b.quad(Q(k * W, -1.2, -0.45), Q(k * W, -1.2, 0.25), Q(k * W, TOP, 0.25), Q(k * W, TOP, -0.45), [rx * k, 0, rz * k], 1, 1, LAYER.plain, c);
    const m = Q(0, 0, -0.08); b.box(m[0], r.y + TOP, m[2], W + 0.12, r.y + TOP + 0.22, 0.5, turn, stone ? '#cbc1aa' : '#c6c3ba'); b.quad(Q(-W - 0.12, TOP, -0.58), Q(W + 0.12, TOP, -0.58), Q(W + 0.12, TOP, 0.42), Q(-W - 0.12, TOP, 0.42), [0, -1, 0], 1, 1, LAYER.plain, '#9a978e');
    if (LOOK[t.look] === 2) { for (const y of [0.5, 1.0]) b.box(m[0], r.y + TOP + 0.2 + y, m[2], W, r.y + TOP + 0.24 + y, 0.025, turn, '#8f9698'); for (let i = 0, c = Math.ceil(W); i <= c; i++) { const q = Q(-W + (i * 2 * W) / c, 0, -0.08); b.box(q[0], r.y + TOP + 0.2, q[2], 0.025, r.y + TOP + 1.24, 0.025, turn, '#8f9698'); } }
  }
  /** One side of a cutting: a wall up to the ground above, or a verge down to the ground below. */
  private side(b: Builder, t: Bore, half: number, R: Rib[], k: number, low: (r: Rib, o: number) => number) {
    const w = this.world, H = R.map((r) => { let y = -99; for (const e of [0, 0.3]) { const q = off(r, k * (half + e), 0); y = Math.max(y, w.terrain(q[0], q[2])); } return y - r.y; }), green = t.floor === 'cycle' || t.floor === 'foot' || t.floor === 'gravel', stone = t.look === 'stone', rail = LOOK[t.look] === 2;
    for (let i = 1; i < R.length; i++) {
      const p = R[i - 1], q = R[i], a = H[i - 1], e = H[i], n = [-p.nx * k, 0, -p.nz * k], L = q.s - p.s, strip = (y0: number, y1: number, z0: number, z1: number, o: number, c: string, lay: number = LAYER.plain) => b.quad(off(p, k * (half + o), y0), off(q, k * (half + o), z0), off(q, k * (half + o), z1), off(p, k * (half + o), y1), n, L / 2, Math.max(0.05, (y1 - y0 + z1 - z0) / 4), lay, c);
      if (Math.max(a, e) < -0.12) { const f = off(p, k * (half + 1.4), 0), h = off(q, k * (half + 1.4), 0); b.quad(off(p, k * half, low(p, k * half)), off(q, k * half, low(q, k * half)), [h[0], w.terrain(h[0], h[2]) - 0.05, h[2]], [f[0], w.terrain(f[0], f[2]) - 0.05, f[2]], [0, 1, 0], 1, 1, LAYER.plain, '#6c7a45'); continue; }
      if (Math.max(a, e) < 0.1) continue; const A = Math.max(0.02, a) + 0.1, E = Math.max(0.02, e) + 0.1;
      if (t.look === 'crib' && Math.max(A, E) > 1.4) { strip(-0.3, A - 0.05, -0.3, E - 0.05, 0.06, IVY); for (let y = 0; y < Math.max(A, E) - 0.3; y += 0.95) if (y < A && y < E) strip(y, Math.min(y + 0.42, A), y, Math.min(y + 0.42, E), 0, '#c3beb1'); }
      else if (stone) strip(-0.3, A, -0.3, E, 0, STONE, LAYER.ashlar);
      else if (green) { strip(-0.3, Math.min(A, 0.4), -0.3, Math.min(E, 0.4), 0, CONCRETE); if (Math.max(A, E) > 0.4) strip(Math.min(A, 0.4), A, Math.min(E, 0.4), E, 0.05, IVY); } else strip(-0.3, A, -0.3, E, 0, CONCRETE);
      b.quad(off(p, k * (half - 0.02), A), off(q, k * (half - 0.02), E), off(q, k * (half + 0.32), E), off(p, k * (half + 0.32), A), [0, 1, 0], L, 1, LAYER.plain, green ? '#5f7040' : stone ? '#c4b99f' : '#c6c3ba');
      if (rail && Math.min(A, E) > 1.2) for (const y of [0.5, 1.0]) for (const f of [-1, 1]) b.quad(off(p, k * (half + 0.15), A + y), off(q, k * (half + 0.15), E + y), off(q, k * (half + 0.15), E + y + 0.05), off(p, k * (half + 0.15), A + y + 0.05), [n[0] * f, 0, n[2] * f], 1, 1, LAYER.plain, '#8f9698');
      if (rail && Math.min(A, E) > 1.2 && i % 2) { const c = off(p, k * (half + 0.15), 0); b.box(c[0], p.y + A, c[2], 0.025, p.y + A + 1.05, 0.025, 0, '#8f9698'); }
    }
  }
  update(eye: THREE.Vector3) {
    this.inside = RUNS.some((u) => { if (u.open) return false; const q = onRun(u, eye.x, eye.z); return !!q && eye.y > q.y - 1 && eye.y < q.y + u.h + (u.vault ? u.hw : 0); });
    if (Math.hypot(eye.x - this.at.x, eye.z - this.at.z) < 4) return; this.at.copy(eye); const far = this.phone ? 600 : 1300; for (const s of this.sites) s.g.visible = Math.hypot(s.x - eye.x, s.z - eye.z) < far + s.r;
    const d = this.holes.map((h) => { const [ax, , az] = h.a, ex = h.b[0] - ax, ez = h.b[2] - az, t = Math.max(0, Math.min(1, ((eye.x - ax) * ex + (eye.z - az) * ez) / (ex * ex + ez * ez))); return [Math.hypot(eye.x - ax - t * ex, eye.z - az - t * ez), h] as const; }).filter(([m]) => m < 700).sort((a, b) => a[0] - b[0]).slice(0, MOST);
    HOLES.n.value = d.length; d.forEach(([, h], i) => { HOLES.a.value.set(h.a, i * 4); HOLES.b.value.set(h.b, i * 4); });
  }
}
