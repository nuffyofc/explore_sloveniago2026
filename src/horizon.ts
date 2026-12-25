import * as THREE from 'three';
import { mapUrl, type City } from './data';
import { GLSL, shared } from './materials';

const SPAN = 18000, N = 181;

/** Everything past the detailed squares: the rest of the city as plain blocks on its aerial photo, and the hills around it.
 *  A small picture says which squares are loaded in detail; those are left out here, so nothing is drawn twice. */
export class Horizon {
  readonly group = new THREE.Group();
  private flags: THREE.DataTexture;
  constructor(private city: City, phone: boolean, skip: Set<number>) {
    const c = city; this.flags = new THREE.DataTexture(new Uint8Array(c.nx * c.nz), c.nx, c.nz, THREE.RedFormat); this.flags.unpackAlignment = 1; this.flags.needsUpdate = true;
    const map = new THREE.TextureLoader().load(mapUrl()); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    this.group.add(new THREE.Mesh(this.near(phone ? 8 : 4), this.material(map, 'land')), new THREE.Mesh(this.blocks(phone, skip), this.material(null, 'town')));
    this.group.children.forEach((m) => { m.frustumCulled = false; });
    this.hills(phone).catch((e) => console.error('horizon', e)); // the city works without it
  }
  /** Tells whether a square is shown in detail. */
  mark(i: number, j: number, on: boolean) { const d = this.flags.image.data as Uint8Array, k = j * this.city.nx + i, v = on ? 255 : 0; if (d[k] !== v) { d[k] = v; this.flags.needsUpdate = true; } }

  private material(map: THREE.Texture | null, kind: 'land' | 'town' | 'hills') {
    const c = this.city, m = new THREE.MeshStandardMaterial({ map, vertexColors: kind === 'town', roughness: 1, side: kind === 'hills' ? THREE.DoubleSide : THREE.FrontSide }), own = { uFlags: { value: this.flags }, uBox: { value: new THREE.Vector4(c.x0, c.z0, c.nx * c.chunk, c.nz * c.chunk) } };
    m.onBeforeCompile = (s) => {
      shared(s); Object.assign(s.uniforms, own);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vG; varying float vUp; ${kind === 'town' ? 'attribute vec2 mid; uniform sampler2D uFlags; uniform vec4 uBox;' : ''}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvG = position; vUp = normal.y;${kind === 'town' ? ' if (texture2D(uFlags, (mid - uBox.xy) / uBox.zw).r > .5) transformed = vec3(0., -9999., 0.);' : ''}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `${GLSL}\nvarying float vUp; uniform sampler2D uFlags; uniform vec4 uBox;`)
        .replace('#include <color_fragment>', kind === 'town' ? `#include <color_fragment>
float wall = step(abs(vUp), .5), far = length(vG - cameraPosition); vec2 cell = vec2(floor((vG.x + vG.z) / 3.2), floor(vG.y / 3.)); vec2 f = fract(vec2((vG.x + vG.z) / 3.2, vG.y / 3.));
float pane = wall * step(.25, f.x) * step(f.x, .75) * step(.3, f.y) * step(f.y, .8), clear_ = smoothstep(2600., 900., far);
diffuseColor.rgb *= mix(1. - wall * .2, 1. - pane * .62, clear_); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.8, .84, .9), uSnow * (1. - wall) * .6);
float lit = step(.62, hs(cell + floor(vG.xz / 60.))) * uNight;`
          : `#include <color_fragment>
vec2 at = (vG.xz - uBox.xy) / uBox.zw; ${kind === 'land' ? 'if (texture2D(uFlags, at).r > .5) discard;' : 'if (at.x > 0.002 && at.y > 0.002 && at.x < .998 && at.y < .998) discard;'}
diffuseColor.rgb *= vec3(1.02, 1.04, .84); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.4, 1., .5), uAutumn * .45); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.74, .79, .86), uSnow * smoothstep(.2, .7, ns(vG.xz * .013) * .7 + ns(vG.xz * .07) * .3 + max(vG.y, 0.) * .0006));`)
        .replace('#include <emissivemap_fragment>', kind === 'town' ? '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1., .72, .4) * lit * (pane * clear_ * .9 + wall * (1. - clear_) * .16);'
          : `#include <emissivemap_fragment>\n${kind === 'land' ? 'totalEmissiveRadiance += diffuseColor.rgb * lamp(vG);' : 'float house = step(.985, hs(floor(vG.xz / 45.))) * smoothstep(260., 60., vG.y); totalEmissiveRadiance += vec3(1., .7, .38) * house * uNight * .35;'}`);
    };
    m.customProgramCacheKey = () => `far-${kind}`;
    return m;
  }

  /** The whole city's ground, coarse, with its photo. */
  private near(stride: number) {
    const c = this.city, W = (c.cols - 1) / stride + 1, H = (c.rows - 1) / stride + 1, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { pos.push(c.x0 + i * stride * c.step, c.heights[j * stride * c.cols + i * stride] * 0.02, c.z0 + j * stride * c.step); uv.push(i / (W - 1), 1 - j / (H - 1)); }
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) { const k = j * W + i; idx.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }

  private blocks(phone: boolean, skip: Set<number>) {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], mid: number[] = [], k = new THREE.Color();
    this.city.buildings.forEach((b, n) => {
      const y0 = b.b / 10 - 2, y1 = (b.y ? b.t + (b.y - b.t) * 0.5 : b.t) / 10, r = b.p; if (skip.has(n) || b.k === 6 || (phone && y1 - y0 < 9)) return;
      // the first corner decides the square, as it does for the detailed buildings
      const put = (p: number[], q: number[], s: number[], m: number[]) => { pos.push(...p, ...q, ...s); for (let i = 0; i < 3; i++) { nor.push(...m); col.push(k.r, k.g, k.b); mid.push(r[0] / 10, r[1] / 10); } };
      let area = 0; for (let i = 0; i < r.length; i += 2) { const o = (i + 2) % r.length; area += r[i] * r[o + 1] - r[o] * r[i + 1]; } const s = area > 0 ? 1 : -1;
      k.set(b.w).multiplyScalar(0.72);
      for (let i = 0; i < r.length; i += 2) {
        const o = (i + 2) % r.length, ax = r[i] / 10, az = r[i + 1] / 10, bx = r[o] / 10, bz = r[o + 1] / 10, L = Math.hypot(bx - ax, bz - az); if (L < 1) continue;
        const m = [((bz - az) / L) * s, 0, (-(bx - ax) / L) * s], A = [ax, y0, az], B = [bx, y0, bz], C = [bx, y1, bz], D = [ax, y1, az]; if (s < 0) { put(A, B, C, m); put(A, C, D, m); } else { put(A, C, B, m); put(A, D, C, m); }
      }
      k.set(b.r); const v: THREE.Vector2[] = []; for (let i = 0; i < r.length; i += 2) v.push(new THREE.Vector2(r[i] / 10, r[i + 1] / 10));
      for (const [a, e, f] of THREE.ShapeUtils.triangulateShape(v, [])) { const [p, q, t] = [v[a], v[e], v[f]], up = (q.x - p.x) * (t.y - p.y) - (q.y - p.y) * (t.x - p.x) < 0, P = [p.x, y1, p.y], Q = [q.x, y1, q.y], T = [t.x, y1, t.y]; up ? put(P, Q, T, [0, 1, 0]) : put(P, T, Q, [0, 1, 0]); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('mid', new THREE.Float32BufferAttribute(mid, 2)); return g;
  }

  /** 36 km of hills around the city, with a wall at the seam so no gap shows. */
  private async hills(phone: boolean) {
    const base = import.meta.env.BASE_URL, r = await fetch(`${base}data/far.bin`); if (!r.ok) throw new Error(String(r.status));
    const h = new Uint16Array(await r.arrayBuffer()), c = this.city, st = phone ? 2 : 1, W = (N - 1) / st + 1, cell = (2 * SPAN) / (N - 1), pos: number[] = [], uv: number[] = [], idx: number[] = [], x1 = c.x0 + c.nx * c.chunk, z1 = c.z0 + c.nz * c.chunk;
    const put = (x: number, y: number, z: number) => { pos.push(x, y, z); uv.push((x + SPAN) / (2 * SPAN), 1 - (z + SPAN) / (2 * SPAN)); };
    const H = (x: number, z: number) => { const a = Math.min(N - 1.001, Math.max(0, (x + SPAN) / cell)), b = Math.min(N - 1.001, Math.max(0, (z + SPAN) / cell)), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, q = (m: number, n: number) => h[n * N + m] / 10; return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v - c.base; };
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const x = i * st * cell - SPAN, z = j * st * cell - SPAN; put(x, h[j * st * N + i * st] / 10 - c.base, z); }
    for (let j = 0; j < W - 1; j++) for (let i = 0; i < W - 1; i++) { const k = j * W + i; idx.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); }
    const G = (x: number, z: number) => c.heights[Math.min(c.rows - 1, Math.round((z - c.z0) / c.step)) * c.cols + Math.min(c.cols - 1, Math.round((x - c.x0) / c.step))] * 0.02;
    const seam = (ax: number, az: number, bx: number, bz: number) => { const n = 64; for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; put(x, G(x, z), z); put(x + (ax === bx ? (ax > 0 ? 60 : -60) : 0), H(x, z) , z + (az === bz ? (az > 0 ? 60 : -60) : 0)); if (i) { const k = pos.length / 3 - 4; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } } };
    seam(c.x0, c.z0, x1, c.z0); seam(x1, c.z0, x1, z1); seam(x1, z1, c.x0, z1); seam(c.x0, z1, c.x0, c.z0);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const pic = await new THREE.TextureLoader().loadAsync(`${base}data/far.jpg`); pic.colorSpace = THREE.SRGBColorSpace; pic.anisotropy = 4;
    const m = new THREE.Mesh(g, this.material(pic, 'hills')); m.frustumCulled = false; this.group.add(m);
  }
}
