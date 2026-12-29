import { TUNNEL, tunnelAt } from './bombi';
import * as THREE from 'three';
import { TREE } from './bevkov';
import { RINK } from './world';
import type { City } from './data';
import { GLSL, LIT, shared, VERT } from './materials';
import { BUSH, HEDGE, KINDS, LAUREL, leafPicture, LOOK, plant, ROSE } from './species';
import type { World } from './world';

/** Every plant of one city square: x, y, z, height, width, turn, kind, and its colour. */
interface Patch { d: Float32Array; c: Float32Array; n: number }
const F = 7, ROWS = [0, 0.6, 1.2], PAD = 1.16; // looks from the side, from above, from high above

/** Season, light and shade of leaves, for real leaves and far pictures alike. `tint` is the plant's own colour, `leafy` 0 on wood and blossom. */
const LEAVES = /* glsl */ `
float turned = hs(floor(vT * 3.7) + 3.), lum0 = dot(diffuseColor.rgb, vec3(.35, .55, .1)), fall = uAutumn * (1. - vEver) * smoothstep(.12, .45, turned) * leafy;
diffuseColor.rgb = mix(diffuseColor.rgb, lum0 * mix(mix(vec3(2.1, 1.55, .3), vec3(2.3, 1.05, .22), smoothstep(.45, .75, turned)), vec3(1.9, .5, .2), smoothstep(.88, .95, turned)), fall);
diffuseColor.rgb = mix(diffuseColor.rgb, lum0 * vec3(1.5, 1.25, .95), uSnow * .6 * (1. - vEver) * leafy);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .76, .82), uSnow * .6 * ns(vG.xz * 3. + vG.y * 2.));`;

/** Shadow inside a crown is never black: light comes through the leaves. */
const SOFT = '#define leafShadow(a, b, c, d, e, f) mix(.5, 1., getShadow(a, b, c, d, e, f))\n' + THREE.ShaderChunk.lights_fragment_begin.replace(/getShadow\(/g, 'leafShadow(');
/** Leaves are matt: without this, crown edges mirror the bright sky and turn white against the sun. Instead the sun shines through the rim of a crown in yellow-green. */
const MATT = '#include <lights_physical_fragment>\nmaterial.specularColor *= .35; material.specularColorBlended *= .35; material.specularF90 = .05;';
const THROUGH = /* glsl */ `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
{ float against = saturate(dot(-geometryViewDir, directionalLights[0].direction)), rim = 1. - saturate(dot(normal, geometryViewDir)); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.1, 1.15, .45) * directionalLights[0].color * leafy * (.035 + against * against * (.06 + .12 * rim * rim)); }
#endif`;
/** Leaves close by. Sway a little and keep the round shading on both sides of a card. */
function leafMat(map: THREE.Texture, kind: number) {
  const L = LOOK[kind], m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, map, alphaTest: 0.42, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    shared(s); Object.assign(s.uniforms, { uEver: { value: L.ever }, uBark: { value: new THREE.Color(L.bark) }, uSize: { value: (map.image as { width: number }).width } });
    s.vertexShader = VERT(s.vertexShader).replace('#include <common>', '#include <common>\nuniform float uTime, uWind, uDrift, uEver; varying vec2 vT; varying float vShade, vEver;')
      .replace('#include <project_vertex>', `vT = instanceMatrix[3].xz; vShade = color.r; vEver = uEver;
float gust = .5 + .5 * sin(uDrift * 2.2 - vG.x * .045 - vG.z * .02), y2 = position.y * position.y; vec3 along = vec3(1., 0., .3), across = vec3(-.3, 0., 1.); mat3 turnM = mat3(instanceMatrix); float tallness = length(turnM[1]);
vec3 push = along * (y2 * tallness * uWind * uWind * (.05 + .1 * gust) + y2 * tallness * (.003 + uWind * .014) * sin(uTime * (1.3 + uWind * 1.6) + vG.x * .3 + vG.z * .2)) + across * y2 * tallness * (.003 + uWind * .012) * cos(uTime * (1.1 + uWind) + vG.z * .3);
push += (along * sin(uTime * (3.5 + uWind * 7.) + vG.z * 2. + position.x * 9.) + vec3(0., 1., 0.) * sin(uTime * (4. + uWind * 6.) + vG.x * 2.3 + position.z * 9.)) * uWind * .16 * smoothstep(.15, .5, length(position.xz)) * min(1., tallness * .2);
transformed += vec3(dot(turnM[0], push) / dot(turnM[0], turnM[0]), dot(turnM[1], push) / dot(turnM[1], turnM[1]), dot(turnM[2], push) / dot(turnM[2], turnM[2]));
#include <project_vertex>`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `${GLSL}\nuniform vec3 uBark; uniform float uSize; varying vec2 vT; varying float vShade, vEver;`)
      .replace('#include <color_fragment>', `
{ vec2 px = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * uSize; diffuseColor.a *= 1. + .3 * max(0., log2(max(px.x, px.y))); vec3 flat_ = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); diffuseColor.a *= smoothstep(.04, .3, abs(dot(flat_, normalize(vViewPosition)))); }
bool solid = vMapUv.y < .5 && vMapUv.x > .5 && vMapUv.x < .75; float leafy = 1.;
if (solid) diffuseColor.a = 1.;
if (solid && vMapUv.x < .594) { leafy = 0.; float near = smoothstep(40., 8., distance(vG, cameraPosition)), r1 = abs(ns(vec2(vMapUv.x * 420., vG.y * 2.2)) - .5) * 2.; diffuseColor.rgb = uBark * (.45 + .75 * diffuseColor.rgb) * vShade * mix(1., .55 + .6 * smoothstep(.05, .45, r1), near); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.16, .2, .08), .4 * smoothstep(.55, .75, ns(vG.xz * 5. + vG.y * .7))); }
else if (solid && vMapUv.x < .605) { leafy = 0.; float q = hs(floor(vT * 2.3)); diffuseColor.rgb = (q < .4 ? vec3(.68, .1, .18) : q < .6 ? vec3(.8, .76, .7) : q < .85 ? vec3(.78, .3, .45) : vec3(.76, .5, .08)) * (.7 + .4 * vShade); }
else diffuseColor.rgb *= vColor.rgb * (1.1 + .75 * ns(vG.xz * 1.3 + vG.y * 1.1));${LEAVES}`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_fragment_begin>', SOFT).replace('#include <emissivemap_fragment>', LIT).replace('#include <lights_physical_fragment>', MATT).replace('#include <lights_fragment_end>', THROUGH);
  };
  m.customProgramCacheKey = () => 'treeleaf'; return m;
}

/** Pictures of every kind from three heights, colour and direction of the surface, taken once from the near models. */
class Portraits {
  readonly colour: THREE.WebGLRenderTarget; readonly facing: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(0, KINDS, ROWS.length, 0, 0, 10); private mat: THREE.ShaderMaterial; done = false;
  constructor(map: THREE.Texture, w: number, h: number, anisotropy: number) {
    const rt = () => { const t = new THREE.WebGLRenderTarget(KINDS * w, ROWS.length * h, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy }); return t; }; this.colour = rt(); this.facing = rt();
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], tone: number[] = [], C = new THREE.Color(), N = new THREE.Vector3();
    for (let k = 0; k < KINDS; k++) { if (k === HEDGE) continue; const g = plant(k, 2), p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv'), c = g.getAttribute('color'), T = LOOK[k].tall; C.set(LOOK[k].bark);
      ROWS.forEach((e, row) => { const ca = Math.cos(e), sa = Math.sin(e), V = (T * ca + sa) * PAD, A = 1 / PAD; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) * T - T / 2, z = p.getZ(i); pos.push(k + 0.5 + Math.max(-0.49, Math.min(0.49, x * A)), row + 0.5 + Math.max(-0.49, Math.min(0.49, (y * ca - z * sa) / V)), -5 + (y * sa + z * ca)); N.fromBufferAttribute(n, i); nor.push(N.x, N.y * ca - N.z * sa, N.y * sa + N.z * ca); uv.push(u.getX(i), u.getY(i)); tone.push(C.r, C.g, C.b, c.getX(i)); } }); g.dispose(); }
    const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['tone', tone, 4]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
    this.mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { map: { value: map }, face: { value: 0 } }, vertexShader: 'attribute vec4 tone; varying vec4 vTone; varying vec2 vU; varying vec3 vN; void main(){ vTone = tone; vU = uv; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D map; uniform float face; varying vec4 vTone; varying vec2 vU; varying vec3 vN; void main(){ vec4 c = texture2D(map, vU); bool solid = vU.y < .5 && vU.x > .5 && vU.x < .75; if (!solid && c.a < .4) discard; float leafy = 1.; vec3 q = c.rgb * vTone.a; if (solid && vU.x < .594) { leafy = 0.; q = vTone.rgb * (.45 + .75 * c.rgb) * vTone.a; } else if (solid && vU.x < .605) { leafy = 0.; q = vec3(.74, .25, .34); }
gl_FragColor = face > .5 ? vec4(normalize(vN) * .5 + .5, leafy) : vec4(sqrt(min(q, 1.)), 1.); }` });
    const mesh = new THREE.Mesh(g, this.mat); mesh.frustumCulled = false; this.scene.add(mesh);
  }
  /** Runs inside the first real frame, so it uses the same graphics context. */
  take(r: THREE.WebGLRenderer) {
    if (this.done) return; this.done = true; const was = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, clear = r.autoClear, c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.shadowMap.autoUpdate = false; r.autoClear = true;
    for (const [t, face, hex, alpha] of [[this.colour, 0, 0x98a084, 0], [this.facing, 1, 0x80a0c0, 1]] as const) { this.mat.uniforms.face.value = face; r.setRenderTarget(t); r.setClearColor(new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace), alpha); r.render(this.scene, this.cam); }
    r.setRenderTarget(was); r.setClearColor(c, a); r.shadowMap.autoUpdate = auto; r.autoClear = clear; const m = this.scene.children[0] as THREE.Mesh; m.geometry.dispose(); this.mat.dispose(); this.scene.clear();
  }
}

/** Far plants: one card each, turned to the eye, lit as if round. */
function farMat(p: Portraits, w: number) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, map: p.colour.texture, alphaTest: 0.34 });
  m.onBeforeCompile = (s) => {
    shared(s); Object.assign(s.uniforms, { uFace: { value: p.facing.texture }, uWide: { value: w } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 at, dim; attribute vec3 leaf; varying vec3 vG, vR, vU, vD, vLeaf; varying vec2 vT; varying float vEver, vFlip;`)
      .replace('#include <uv_vertex>', `vec3 mid = at.xyz + vec3(0., at.w * .5, 0.), to = isOrthographic ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : cameraPosition - mid; float steep = atan(to.y, length(to.xz) + 1e-3), row = steep < .3 ? 0. : steep < .9 ? 1. : 2., e = row * .6;
vD = vec3(normalize(to.xz + 1e-4), 0.).xzy; vR = vec3(vD.z, 0., -vD.x); vU = vec3(0., cos(e), 0.) - vD * sin(e); vec3 H = vD; vD = H * cos(e) + vec3(0., sin(e), 0.);
vFlip = dim.z < .5 ? -1. : 1.; vLeaf = leaf; vEver = dim.w; vT = at.xz; vMapUv = vec2((dim.y + .5 + position.x * vFlip) / ${KINDS}., (row + .5 + position.y) / ${ROWS.length}.);`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vD;').replace('#include <begin_vertex>', `vec3 transformed = mid + vR * position.x * dim.x * ${PAD.toFixed(2)} + vU * position.y * (at.w * cos(e) + dim.x * sin(e)) * ${PAD.toFixed(2)}; vG = transformed;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `${GLSL}\nuniform sampler2D uFace; uniform float uWide; varying vec3 vR, vU, vD, vLeaf; varying vec2 vT; varying float vEver, vFlip;`)
      .replace('#include <map_fragment>', `vec4 pic = texture2D(map, vMapUv), face = texture2D(uFace, vMapUv); { vec2 px = max(abs(dFdx(vMapUv)), abs(dFdy(vMapUv))) * uWide; pic.a *= 1. + .22 * max(0., log2(max(px.x, px.y))); }
float leafy = face.a; diffuseColor = vec4(pic.rgb * pic.rgb * mix(vec3(1.), vLeaf * (1.1 + .75 * ns(vG.xz * 1.3 + vG.y * 1.1)), leafy), pic.a);${LEAVES}`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 fn = face.xyz * 2. - 1.; vec3 normal = normalize((viewMatrix * vec4(vR * fn.x * vFlip + vU * fn.y + vD * fn.z, 0.)).xyz); vec3 nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', LIT).replace('#include <lights_physical_fragment>', MATT).replace('#include <lights_fragment_end>', THROUGH);
  };
  m.customProgramCacheKey = () => 'treefar'; return m;
}

/** Draws only the plants ahead of the visitor: leaves near by, lighter ones across the street, one card each further off. */
export class Trees {
  readonly group = new THREE.Group();
  private patches = new Map<number, Patch>(); private from: number[] = []; private seen = { x: 1e9, z: 1e9, yaw: 9, n: -1 };
  private near: { mesh: THREE.InstancedMesh; max: number }[][]; private far: THREE.Mesh; private farGeo = new THREE.InstancedBufferGeometry(); private farMax: number; private at: Float32Array; private dim: Float32Array; private leaf: Float32Array; private to: [number, number]; private low: number;
  constructor(private city: City, private world: World, phone: boolean, shadows: boolean, anisotropy: number) {
    // file: how many plants each square has, then three words a plant
    const n = city.nx * city.nz; let p = n; for (let k = 0; k <= n; k++) { this.from.push(p); p += (city.trees[k] ?? 0) * 3; } this.to = phone ? [14, 62] : [34, 105]; this.low = phone ? 70 : 170;
    const pic = leafPicture(phone ? 256 : 512), map = new THREE.DataTexture(new Uint8Array(pic.data.buffer), pic.width, pic.height); map.colorSpace = THREE.SRGBColorSpace; map.flipY = true; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = Math.min(4, anisotropy); map.needsUpdate = true;
    this.near = Array.from({ length: KINDS }, (_, k) => { const mat = leafMat(map, k); return ([2, 1] as const).map((fine, l) => { const max = (k === HEDGE ? [70, 420] : k >= BUSH ? [40, 260] : [28, 190])[l] * (phone ? 0.4 : 1), mesh = new THREE.InstancedMesh(plant(k, fine), mat, Math.ceil(max)); mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = shadows; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.ceil(max) * 3), 3); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); this.group.add(mesh); return { mesh, max: Math.ceil(max) }; }); });
    this.farMax = phone ? 3600 : 14000; this.at = new Float32Array(this.farMax * 4); this.dim = new Float32Array(this.farMax * 4); this.leaf = new Float32Array(this.farMax * 3);
    const g = this.farGeo; g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const [k, a, s] of [['at', this.at, 4], ['dim', this.dim, 4], ['leaf', this.leaf, 3]] as const) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
    const w = phone ? 144 : 192, shots = new Portraits(map, w, phone ? 192 : 256, Math.min(4, anisotropy)); this.far = new THREE.Mesh(g, farMat(shots, w * KINDS)); this.far.frustumCulled = false; this.far.receiveShadow = shadows; this.far.onBeforeRender = (r) => shots.take(r); this.group.add(this.far);
  }
  add(k: number) {
    const c = this.city, t = c.trees, from = this.from[k], n = (this.from[k + 1] - from) / 3, x0 = c.x0 + (k % c.nx) * c.chunk, z0 = c.z0 + Math.floor(k / c.nx) * c.chunk, d: number[] = [], out: number[] = [], C = new THREE.Color();
    for (let o = 0; o < n; o++) {
      const a = from + o * 3, x = x0 + (t[a] & 1023) / 4, z = z0 + (t[a + 1] & 1023) / 4, h = ((t[a] >> 10) | (((t[a + 1] >> 10) & 3) << 6)) * 0.15, kind = t[a + 1] >> 12, w = (t[a + 2] & 255) / 10, q = t[a + 2] >> 8, L = LOOK[kind], r = q / 256; if (!L) continue;
      const put = (px: number, pz: number, wide: number, turn: number) => { if (this.blocks(px, pz) || (kind !== HEDGE && this.world.insideBuilding(px, pz))) return; d.push(px, this.world.ground(px, pz) - (kind < BUSH ? 0.12 : 0.05), pz, h, wide, turn, kind); const s = (v: number) => (Math.abs(Math.sin(x * 12.9 + z * 78.2 + v) * 43758.5) % 1) - 0.5; C.set(L.leaf).offsetHSL(s(1) * L.vary, s(2) * 0.12, s(3) * 0.09); out.push(C.r, C.g, C.b); };
      if (kind === HEDGE) { const turn = r * Math.PI, m = Math.max(1, Math.round(w / 1.5)); for (let i = 0; i < m; i++) { const f = ((i + 0.5) / m - 0.5) * w; put(x + Math.cos(turn) * f, z + Math.sin(turn) * f, w / m, -turn); } } else put(x, z, w, r * 6.283);
    }
    this.patches.set(k, { d: new Float32Array(d), c: new Float32Array(out), n: d.length / F }); this.seen.n = -1;
  }
  /** Trees standing between a viewpoint and its sight are left out, so the sight can be seen. */
  private blocks(x: number, z: number) {
    if (Math.hypot(x - RINK.x, z - RINK.z) < 17 || Math.hypot(x - TREE.x, z - TREE.z) < 9) return true;
    if (this.world.sunk(x, z, 1.5)) return true; // cuttings of tunnels and underpasses
    { const q = tunnelAt(x, z); if (Math.abs(q.o) < 8.5 && ((q.t > -45 && q.t < 5) || (q.t > TUNNEL.L - 5 && q.t < TUNNEL.L + 26))) return true; }
    for (const p of this.city.places) if (p.view) {
      const [vx, vz] = p.view, dx = p.x - vx, dz = p.z - vz, L = Math.hypot(dx, dz), a = ((x - vx) * dx + (z - vz) * dz) / L, off = Math.abs((x - vx) * dz - (z - vz) * dx) / L;
      const open = p.id === 'sabotin'; // a lookout: the whole slope in front is clear
      if (a > (open ? -12 : -4) && a < Math.min(L, open ? 400 : 75) && off < (open ? 14 + a * 0.6 : 5 + a * 0.16)) return true;
    }
    return false;
  }
  has(k: number) { return this.patches.has(k); }
  drop(k: number) { if (this.patches.delete(k)) this.seen.n = -1; }
  /** Refills when the visitor has moved or turned enough to matter. */
  update(x: number, z: number, yaw: number, half: number, reach: number) {
    const s = this.seen, turn = Math.abs(Math.atan2(Math.sin(yaw - s.yaw), Math.cos(yaw - s.yaw)));
    if (s.n === this.patches.size && Math.hypot(x - s.x, z - s.z) < 4 && turn < 0.16) return;
    Object.assign(s, { x, z, yaw, n: this.patches.size });
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), cos = Math.cos(Math.min(3.1, half + 0.26)), count = this.near.map(() => [0, 0]), c = this.city, squares: [number, Patch][] = []; let far = 0;
    for (const [k, p] of this.patches) {
      const mx = c.x0 + ((k % c.nx) + 0.5) * c.chunk - x, mz = c.z0 + (Math.floor(k / c.nx) + 0.5) * c.chunk - z, md = Math.hypot(mx, mz);
      if (md > reach + 190 || (md > 330 && mx * fx + mz * fz < cos * md - 185)) continue; // the whole square is out of sight
      squares.push([md, p]);
    }
    squares.sort((a, b) => a[0] - b[0]);
    for (const [, p] of squares) for (let i = 0, o = 0; i < p.n; i++, o += F) {
      const d = p.d, dx = d[o] - x, dz = d[o + 2] - z, D = Math.hypot(dx, dz), h = d[o + 3], kind = d[o + 6], small = kind === BUSH || kind === LAUREL || kind === ROSE || kind === HEDGE;
      if (D > (small ? this.low * (kind === HEDGE ? 1 : 1.6) : reach) || (D > 45 && dx * fx + dz * fz < cos * D - d[o + 4])) continue; // close ones stay: their shadows reach into view
      const size = Math.max(0.42, Math.min(1.25, h * 0.1)), l = D < this.to[0] * size ? 0 : kind === HEDGE || D < this.to[1] * size ? 1 : 2, q = count[kind], g = l < 2 ? (q[l] < this.near[kind][l].max ? l : l + 1) : 2;
      if (g < 2 && q[g] < this.near[kind][g].max) {
        const m = this.near[kind][g].mesh, a = m.instanceMatrix.array as Float32Array, e = q[g]++ * 16, w = d[o + 4], cs = Math.cos(d[o + 5]), sn = Math.sin(d[o + 5]), deep = kind === HEDGE ? Math.min(1.3, 0.5 + h * 0.3) : w;
        a[e] = cs * w; a[e + 1] = 0; a[e + 2] = -sn * w; a[e + 3] = 0; a[e + 4] = 0; a[e + 5] = h; a[e + 6] = 0; a[e + 7] = 0; a[e + 8] = sn * deep; a[e + 9] = 0; a[e + 10] = cs * deep; a[e + 11] = 0; a[e + 12] = d[o]; a[e + 13] = d[o + 1]; a[e + 14] = d[o + 2]; a[e + 15] = 1;
        (m.instanceColor!.array as Float32Array).set(p.c.subarray(i * 3, i * 3 + 3), (e / 16) * 3);
      } else if (kind !== HEDGE && far < this.farMax) {
        const e = far++ * 4; this.at[e] = d[o]; this.at[e + 1] = d[o + 1]; this.at[e + 2] = d[o + 2]; this.at[e + 3] = h; this.dim[e] = d[o + 4]; this.dim[e + 1] = kind; this.dim[e + 2] = (d[o + 5] * 7) % 1; this.dim[e + 3] = LOOK[kind].ever; this.leaf.set(p.c.subarray(i * 3, i * 3 + 3), (e / 4) * 3);
      }
    }
    this.near.forEach((L, k) => L.forEach(({ mesh }, l) => { mesh.count = count[k][l]; mesh.visible = mesh.count > 0; if (!mesh.visible) return; for (const [b, n] of [[mesh.instanceMatrix, 16], [mesh.instanceColor!, 3]] as const) { b.clearUpdateRanges(); b.addUpdateRange(0, mesh.count * n); b.needsUpdate = true; } }));
    this.farGeo.instanceCount = far; for (const [k, n] of [['at', 4], ['dim', 4], ['leaf', 3]] as const) { const b = this.farGeo.getAttribute(k) as THREE.InstancedBufferAttribute; b.clearUpdateRanges(); b.addUpdateRange(0, far * n); b.needsUpdate = true; }
  }
  get drawn() { return [0, 1].map((l) => this.near.reduce((a, k) => a + k[l].mesh.count, 0)).concat(this.farGeo.instanceCount); }
}
