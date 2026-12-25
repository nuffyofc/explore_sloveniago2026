/** Shop interiors as real furniture: every trade is a list of boxes, 6.4 m wide, 3.2 m high, 5 m deep, drawn by looking through the glass into them. */
import * as THREE from 'three';
import { KINDS, type Kind } from './shoppaint';

export const DEEP = 5, MOST = 44;
/** What a box is made of. */
const M = { plain: 0, goods: 1, wood: 2, lamp: 3, clothes: 4, bottles: 5, screen: 6, bread: 7, menu: 8, books: 9, glass: 10, fruit: 11, mirror: 12, plant: 13, steel: 14, cloth: 15 } as const;
type Box = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, colour: string, made: number];

const at = (x: number, z: number, w: number, d: number, y0: number, y1: number, c: string, m: number = M.plain): Box => [x - w / 2, x + w / 2, y0, y1, z - d / 2, z + d / 2, c, m];
const table = (x: number, z: number, top: string, w = 0.7): Box[] => [at(x, z, w, w, 0.71, 0.75, top, M.wood), at(x, z, 0.06, 0.06, 0, 0.71, '#2b2d2e'), at(x, z, 0.4, 0.4, 0, 0.03, '#2b2d2e')];
const chair = (x: number, z: number, dx: number, dz: number, c: string): Box[] => [at(x, z, 0.42, 0.42, 0.42, 0.47, c), dx ? at(x + dx * 0.2, z, 0.035, 0.4, 0.47, 0.86, c) : at(x, z + dz * 0.2, 0.4, 0.035, 0.47, 0.86, c), at(x, z, 0.055, 0.055, 0, 0.42, '#4b5052')];
const pendant = (x: number, z: number, y = 2.05, c = '#2a2c2c'): Box[] => [at(x, z, 0.26, 0.26, y, y + 0.16, c), at(x, z, 0.2, 0.2, y - 0.02, y, '#ffe2ad', M.lamp), at(x, z, 0.012, 0.012, y + 0.16, 3.2, '#222')];
const set = (x: number, z: number, wood: string, seat: string): Box[] => [...table(x, z, wood), ...chair(x - 0.62, z, -1, 0, seat), ...chair(x + 0.62, z, 1, 0, seat)];

const ROOMS: Record<Kind, Box[]> = {
  cafe: [[2.9, 6.1, 0, 1.08, 3.3, 3.95, '#6d4a30', M.wood], [2.85, 6.15, 1.08, 1.13, 3.25, 4.0, '#e8e2d6', 0], [4.7, 5.5, 1.13, 1.6, 3.4, 3.85, '#b9bdbe', M.steel], [3.1, 4.3, 1.13, 1.5, 3.32, 3.75, '#e9f0f0', M.glass], [2.9, 6.2, 1.35, 2.45, 4.72, 5, '#5a3d29', M.bottles], [0.3, 2.3, 1.2, 2.3, 4.94, 5, '#22282a', M.menu], [0, 0.55, 0, 0.45, 0.9, 4.4, '#7d3f2e', M.cloth], [0, 0.14, 0.45, 1.05, 0.9, 4.4, '#7d3f2e', M.cloth], ...table(1.0, 1.5, '#a9794d'), ...table(1.0, 3.0, '#a9794d'), ...chair(1.65, 1.5, 1, 0, '#3b5a52'), ...chair(1.65, 3.0, 1, 0, '#3b5a52'), ...set(3.9, 1.5, '#a9794d', '#3b5a52'), ...pendant(1.0, 1.5), ...pendant(3.9, 1.5), ...pendant(4.6, 3.6)],
  bar: [[1.6, 6.1, 0, 1.12, 3.0, 3.6, '#4a2f20', M.wood], [1.5, 6.2, 1.12, 1.17, 2.92, 3.66, '#1c1d1e', 0], [1.6, 6.2, 1.15, 2.65, 4.65, 5, '#3a2a20', M.bottles], [2.3, 2.5, 1.17, 1.6, 3.15, 3.35, '#c8a14c', M.steel], ...[2.2, 3.1, 4.0, 4.9].flatMap((x) => [at(x, 2.55, 0.34, 0.34, 0.74, 0.8, '#8b3a2c', M.cloth), at(x, 2.55, 0.05, 0.05, 0, 0.74, '#a8acad', M.steel), at(x, 2.55, 0.36, 0.36, 0, 0.02, '#a8acad', M.steel)]), ...pendant(2.6, 3.2, 1.95, '#8c6b2f'), ...pendant(3.9, 3.2, 1.95, '#8c6b2f'), ...pendant(5.2, 3.2, 1.95, '#8c6b2f'), ...set(1.4, 1.3, '#5e402b', '#26292b'), ...set(4.2, 1.2, '#5e402b', '#26292b')],
  restaurant: [...set(1.2, 1.2, '#f3efe6', '#8f4a2c'), ...set(3.8, 1.2, '#f3efe6', '#8f4a2c'), ...set(1.4, 3.1, '#f3efe6', '#8f4a2c'), ...set(4.2, 3.1, '#f3efe6', '#8f4a2c'), [0.2, 1.5, 1.2, 2.1, 4.95, 5, '#6f8c7c', M.menu], [2.4, 3.9, 0, 2.1, 4.9, 5, '#5b3d28', M.wood], [4.6, 6.1, 0.9, 2.4, 4.75, 5, '#4a2f20', M.bottles], ...pendant(1.3, 2.1), ...pendant(4.0, 2.1)],
  bakery: [[0.2, 4.6, 0, 0.85, 1.5, 2.2, '#8a5a33', M.wood], [0.2, 4.6, 0.85, 1.25, 1.55, 2.15, '#f0ead9', M.bread], [0.15, 4.65, 1.25, 1.29, 1.45, 2.2, '#e9f0ee', M.glass], [0.2, 6.2, 0.7, 2.5, 4.55, 5, '#9a6a3c', M.bread], [4.8, 6.2, 0, 1.0, 2.8, 3.4, '#8a5a33', M.wood], [5.1, 5.5, 1.0, 1.35, 2.95, 3.2, '#24282a', M.screen], ...pendant(1.2, 1.9), ...pendant(2.5, 1.9), ...pendant(3.8, 1.9)],
  clothes: [[0.02, 0.5, 0.75, 1.75, 1.2, 4.6, '#cfc8bb', M.clothes], [5.9, 6.38, 0.75, 1.75, 1.8, 4.6, '#cfc8bb', M.clothes], [1.0, 3.2, 0.8, 1.8, 4.6, 5, '#d8d2c6', M.clothes], [3.7, 5.6, 0.5, 2.2, 4.8, 5, '#e9e6df', M.goods], [2.2, 3.9, 0.7, 0.76, 2.3, 3.1, '#c9a77b', M.wood], [2.3, 3.8, 0.76, 0.9, 2.4, 3.0, '#d9d2c4', M.cloth], [2.35, 2.42, 0, 0.7, 2.4, 3.0, '#333', 0], [3.68, 3.75, 0, 0.7, 2.4, 3.0, '#333', 0], [0.02, 0.5, 1.75, 1.8, 1.2, 4.6, '#2a2c2d', 0], [5.9, 6.38, 1.75, 1.8, 1.8, 4.6, '#2a2c2d', 0]],
  shoes: [[0.02, 0.4, 0.3, 2.3, 0.9, 4.6, '#e6dfd2', M.goods], [0.6, 5.8, 0.3, 2.4, 4.7, 5, '#e6dfd2', M.goods], [2.0, 4.2, 0, 0.45, 2.2, 2.9, '#8c4a35', M.cloth], [5.9, 6.38, 0.3, 2.2, 1.8, 4.6, '#e6dfd2', M.goods]],
  pharmacy: [[0.8, 5.0, 0, 1.0, 3.0, 3.6, '#f4f6f4', 0], [0.75, 5.05, 1.0, 1.04, 2.95, 3.65, '#cfd8d3', 0], [0.1, 6.3, 0.3, 2.5, 4.7, 5, '#f5f7f5', M.goods], [0.02, 0.4, 0.3, 2.2, 0.8, 4.3, '#f5f7f5', M.goods], [1.4, 1.8, 1.04, 1.4, 3.15, 3.3, '#1f2527', M.screen], [3.6, 4.0, 1.04, 1.4, 3.15, 3.3, '#1f2527', M.screen], [2.5, 3.1, 2.55, 2.95, 4.6, 4.7, '#1f9d58', M.lamp], [1.7, 2.7, 0.2, 1.3, 1.4, 1.8, '#f5f7f5', M.goods]],
  optician: [[0.1, 6.3, 0.6, 2.3, 4.8, 5, '#f7f8f8', M.goods], [0.02, 0.3, 0.6, 2.2, 1.0, 4.4, '#f7f8f8', M.goods], [1.6, 3.6, 0.7, 0.75, 2.4, 3.1, '#d9c3a0', M.wood], [1.7, 1.76, 0, 0.7, 2.5, 3, '#888', 0], [3.45, 3.51, 0, 0.7, 2.5, 3, '#888', 0], ...chair(2.2, 2.1, 0, -1, '#37474f'), ...chair(3.0, 2.1, 0, -1, '#37474f'), [2.4, 2.7, 0.75, 1.15, 2.7, 2.73, '#cfd8dc', M.mirror]],
  hair: [...[1.0, 2.6, 4.2].flatMap((x): Box[] => [[x - 0.45, x + 0.45, 0.85, 2.15, 4.95, 5, '#cfd6d8', M.mirror], [x - 0.5, x + 0.5, 0.72, 0.78, 4.6, 5, '#7b5a42', M.wood], [x - 0.48, x + 0.48, 2.2, 2.25, 4.9, 4.98, '#fff3da', M.lamp], at(x, 3.9, 0.56, 0.55, 0.46, 0.6, '#26262a', M.cloth), at(x, 3.65, 0.52, 0.1, 0.6, 1.15, '#26262a', M.cloth), at(x, 3.9, 0.1, 0.1, 0.05, 0.46, '#b6babb', M.steel), at(x, 3.9, 0.5, 0.5, 0, 0.05, '#b6babb', M.steel)]), [5.4, 6.3, 0, 1.05, 1.9, 2.5, '#e8ded8', 0], [0.02, 0.45, 0, 0.45, 0.9, 2.7, '#8d6f66', M.cloth], [5.9, 6.38, 1.2, 2.2, 2.9, 4.4, '#e8ded8', M.goods]],
  market: [[0.02, 0.5, 0.1, 2.1, 1.0, 4.9, '#dfe3df', M.goods], [0.8, 6.3, 0.1, 2.3, 4.6, 5, '#dfe3df', M.goods], [1.5, 2.3, 0.1, 1.6, 2.1, 4.0, '#dfe3df', M.goods], [3.4, 4.2, 0.1, 1.6, 2.1, 4.0, '#dfe3df', M.goods], [0.9, 4.4, 0.35, 0.8, 0.7, 1.4, '#a77c4d', M.fruit], [5.0, 6.2, 0, 0.95, 2.4, 3.1, '#9da6a5', 0], [5.4, 5.75, 0.95, 1.3, 2.6, 2.7, '#1f2527', M.screen]],
  bank: [[0.6, 4.4, 0, 1.08, 3.4, 4.0, '#e7ebee', 0], [0.55, 4.45, 1.08, 1.12, 3.35, 4.05, '#4a6c93', 0], [0.4, 4.6, 1.5, 2.3, 4.92, 5, '#1d4f91', M.menu], [1.2, 1.6, 1.12, 1.45, 3.6, 3.7, '#1f2527', M.screen], [3.1, 3.5, 1.12, 1.45, 3.6, 3.7, '#1f2527', M.screen], [5.2, 6.1, 0, 1.9, 4.5, 5, '#c9ced1', M.screen], ...chair(1.0, 1.8, 0, -1, '#4a6c93'), ...chair(1.6, 1.8, 0, -1, '#4a6c93'), ...chair(2.2, 1.8, 0, -1, '#4a6c93'), [4.6, 5.1, 0, 1.5, 1.0, 1.5, '#3f7a45', M.plant]],
  books: [[0.02, 0.4, 0.1, 2.5, 0.9, 4.9, '#8a6547', M.books], [0.5, 6.3, 0.1, 2.6, 4.65, 5, '#8a6547', M.books], [1.5, 4.2, 0.1, 0.85, 2.0, 2.9, '#8a6547', M.books], [1.45, 4.25, 0.85, 0.89, 1.95, 2.95, '#a27a55', M.wood], [1.7, 4.0, 0.89, 0.98, 2.1, 2.8, '#d8cfbd', M.goods], [6.0, 6.38, 0.1, 2.4, 1.8, 4.6, '#8a6547', M.books]],
  office: [[1.0, 3.2, 0.71, 0.75, 2.8, 3.6, '#c9ab84', M.wood], [1.05, 1.1, 0, 0.71, 2.85, 3.55, '#777', 0], [3.1, 3.15, 0, 0.71, 2.85, 3.55, '#777', 0], [1.7, 2.25, 0.85, 1.2, 3.15, 3.19, '#1f2527', M.screen], ...chair(2.0, 2.3, 0, -1, '#3b5566'), ...chair(2.8, 2.3, 0, -1, '#3b5566'), ...chair(2.0, 4.0, 0, 1, '#25282a'), [3.8, 6.2, 0.1, 2.1, 4.6, 5, '#d9d4c8', M.books], [0.3, 2.4, 1.2, 2.2, 4.95, 5, '#7f9aa5', M.menu], [5.4, 6.0, 0, 1.6, 0.9, 1.5, '#3f7a45', M.plant]],
  tech: [[0.4, 4.6, 0.84, 0.88, 2.0, 2.8, '#d9c3a0', M.wood], [0.5, 0.56, 0, 0.84, 2.1, 2.7, '#444', 0], [4.44, 4.5, 0, 0.84, 2.1, 2.7, '#444', 0], ...[0.9, 1.9, 2.9, 3.9].map((x): Box => [x - 0.2, x + 0.2, 0.9, 1.16, 2.4, 2.43, '#1b1f22', M.screen]), [0.3, 6.1, 1.0, 2.3, 4.93, 5, '#1b1f22', M.screen], [0.02, 0.35, 0.3, 2.2, 1.0, 4.5, '#e9ecee', M.goods]],
  hotel: [[1.2, 4.6, 0, 1.1, 3.4, 4.0, '#6f5236', M.wood], [1.1, 4.7, 1.1, 1.15, 3.3, 4.05, '#e9e2d2', 0], [1.2, 4.6, 1.4, 2.4, 4.9, 5, '#8c6b46', M.wood], [0.2, 1.0, 0, 0.45, 0.9, 2.6, '#7a3b32', M.cloth], ...pendant(2.0, 3.6), ...pendant(3.8, 3.6), [5.3, 5.9, 0, 1.7, 0.9, 1.5, '#3f7a45', M.plant]],
  bike: [[0.3, 6.1, 0.4, 2.3, 4.8, 5, '#9aa29a', M.goods], [3.4, 5.8, 0.82, 0.88, 3.4, 4.2, '#a98a62', M.wood], [3.45, 3.52, 0, 0.82, 3.5, 4.1, '#444', 0], [5.7, 5.76, 0, 0.82, 3.5, 4.1, '#444', 0], [0.02, 0.35, 0.3, 2.1, 1.6, 4.6, '#9aa29a', M.goods]],
  jewel: [[0.4, 4.6, 0, 0.75, 2.4, 3.0, '#2b2740', M.wood], [0.4, 4.6, 0.75, 1.0, 2.4, 3.0, '#e8eef0', M.glass], [0.5, 5.9, 1.1, 2.2, 4.85, 5, '#1d1a2a', M.goods], ...pendant(1.4, 2.7, 2.0, '#b89a55'), ...pendant(3.4, 2.7, 2.0, '#b89a55'), ...chair(2.4, 1.8, 0, -1, '#5b4a6b')],
  wine: [[0.02, 0.45, 0.1, 2.5, 0.9, 4.9, '#5f4433', M.bottles], [0.6, 6.3, 0.1, 2.6, 4.6, 5, '#5f4433', M.bottles], ...[2.0, 3.8].flatMap((x): Box[] => [at(x, 2.4, 0.62, 0.62, 0, 0.9, '#7a5333', M.wood), at(x, 2.4, 0.8, 0.8, 0.9, 0.95, '#93683f', M.wood), at(x, 2.4, 0.08, 0.08, 0.95, 1.27, '#2a3a24', 0)]), [6.0, 6.38, 0.1, 2.3, 1.8, 4.5, '#5f4433', M.bottles]],
  butcher: [[0.2, 4.8, 0, 0.8, 1.6, 2.4, '#e4e6e6', M.steel], [0.2, 4.8, 0.8, 1.02, 1.65, 2.35, '#c05a58', M.fruit], [0.15, 4.85, 1.24, 1.27, 1.6, 2.4, '#e9f0ee', M.glass], [0.4, 6.0, 1.9, 1.95, 4.6, 4.65, '#b6babb', M.steel], [0.8, 5.2, 1.15, 1.9, 4.55, 4.8, '#a5504a', M.clothes], [5.2, 6.1, 0, 1.0, 2.8, 3.4, '#e4e6e6', M.steel]],
  tools: [[0.02, 0.5, 0.1, 2.4, 0.9, 4.9, '#b9b7ad', M.goods], [0.7, 6.3, 0.1, 2.5, 4.6, 5, '#b9b7ad', M.goods], [1.4, 2.2, 0.1, 1.7, 1.9, 4.0, '#b9b7ad', M.goods], [3.3, 4.1, 0.1, 1.7, 1.9, 4.0, '#b9b7ad', M.goods], [5.0, 6.2, 0, 1.0, 2.4, 3.0, '#b4642c', M.wood]],
};

/** All furniture of all trades in one small table for the graphics card: three texels per box. */
export function furniture() {
  const d = new Float32Array(MOST * 3 * KINDS.length * 4), c = new THREE.Color();
  KINDS.forEach((k, row) => ROOMS[k].slice(0, MOST).forEach((b, i) => { const o = (row * MOST * 3 + i * 3) * 4; c.set(b[6]); d.set([b[0], b[2], b[4], b[7], b[1], b[3], b[5], ROOMS[k].length, c.r, c.g, c.b, 1], o); }));
  const t = new THREE.DataTexture(d, MOST * 3, KINDS.length, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t;
}

/** `look(kind, start, direction, seed, distance)` gives the light coming out of the room. */
export const ROOM_GLSL = (steps: number) => /* glsl */ `
uniform sampler2D uBox;
vec3 stock(vec2 u, float made, vec3 base, float seed, float fine){
  float rowH = made > 8.5 && made < 9.5 ? .34 : made > 4.5 && made < 5.5 ? .4 : made > 6.5 && made < 7.5 ? .32 : .42, w = made > 8.5 && made < 9.5 ? .045 : made > 4.5 && made < 5.5 ? .1 : made > 6.5 && made < 7.5 ? .21 : .17;
  float b = floor(u.y / rowH), fy = fract(u.y / rowH), x = u.x / w + hs(vec2(b, seed)) * 7., it = floor(x), fx = fract(x), h = hs(vec2(it, b) + seed * 31.), g = hs(vec2(floor(it / 4.), b) + seed * 17.);
  vec3 hue = .5 + .5 * cos(6.283 * (g + h * .13 + vec3(0., .35, .62))), c; float tall = .45 + .42 * h, on;
  if (made > 4.5 && made < 5.5) { float neck = step(.62, fy / .86); on = step(fy, .86) * step(abs(fx - .5), mix(.36, .13, neck)); c = mix(vec3(.035, .07, .03), vec3(.12, .03, .03), step(.6, g)); c = mix(c, vec3(.72, .66, .52), step(.22, fy) * step(fy, .48) * (1. - neck)); c += .12 * step(abs(fx - .34), .05); }
  else if (made > 6.5 && made < 7.5) { vec2 e = vec2((fx - .5) / .47, (fy - .24) / .25); float q = dot(e, e); on = step(q, 1.) ; c = mix(vec3(.62, .34, .13), vec3(.3, .13, .045), h) * (1.15 - q * .5); c += vec3(.3, .22, .12) * step(.8, fract((fx + fy) * 3.)) * step(q, .6); }
  else if (made > 8.5 && made < 9.5) { on = step(fy, .62 + .28 * h) * step(.06, fx); c = mix(vec3(.5, .45, .38), hue * .55, .75) * (.7 + .5 * h); c = mix(c, vec3(.75, .68, .5), step(abs(fy - .5), .03)); }
  else { on = step(fy, tall) * step(.07, fx) * step(.12, hs(vec2(it, b) + 3.7)); c = mix(vec3(.72, .7, .66), hue * .7, .62); c = mix(c, vec3(.85), step(abs(fy - tall * .5), tall * .16) * step(abs(fx - .53), .32) * .7); }
  vec3 back = base * .32, all = mix(back, c, on); all = mix(all, base * .95, step(.93, fy));
  return mix(mix(back, c, .55) * .5 + base * .3, all, fine);
}
vec3 look(int kind, vec3 o, vec3 d, float seed, float far){
  vec3 size = vec3(6.4, 3.2, ${DEEP.toFixed(1)}), inv = 1. / (mix(vec3(-1.), vec3(1.), step(0., d)) * max(abs(d), vec3(1e-4))), w = (mix(vec3(0.), size, step(0., d)) - o) * inv; float t = min(w.x, min(w.y, w.z)), made = -1.;
  vec3 n = t == w.x ? vec3(-sign(d.x), 0., 0.) : t == w.y ? vec3(0., -sign(d.y), 0.) : vec3(0., 0., -1.), c = vec3(0.);
  int most = far > 70. ? ${Math.min(steps, 14)} : ${steps}, count = int(texelFetch(uBox, ivec2(1, kind), 0).w);
  for (int i = 0; i < most; i++) { if (i >= count) break; vec4 a = texelFetch(uBox, ivec2(i * 3, kind), 0), b = texelFetch(uBox, ivec2(i * 3 + 1, kind), 0); vec3 p = (a.xyz - o) * inv, q = (b.xyz - o) * inv, lo = min(p, q), hi = max(p, q); float s = max(lo.x, max(lo.y, lo.z)), e = min(hi.x, min(hi.y, hi.z));
    if (s < e && s > .01 && s < t) { t = s; made = a.w; n = s == lo.x ? vec3(-sign(d.x), 0., 0.) : s == lo.y ? vec3(0., -sign(d.y), 0.) : vec3(0., 0., -sign(d.z)); c = texelFetch(uBox, ivec2(i * 3 + 2, kind), 0).rgb; } }
  vec3 h = o + d * t; vec2 u = abs(n.x) > .5 ? h.zy : abs(n.y) > .5 ? h.xz : h.xy; float fine = smoothstep(38., 9., far), glow = 0., grain = ns(vec2(u.x * 3., u.y * 40.) + seed * 9.);
  if (made < -.5) {
    if (n.y > .5) { vec2 k = h.xz / .6; bool planks = uWood[kind] > .5; c = uFloor[kind] * (planks ? .8 + .4 * hs(vec2(floor(h.x / .16), floor(h.z / 1.4 + hs(vec2(floor(h.x / .16), 2.)) * 3.))) : 1. - .12 * fine * step(.96, max(fract(k.x), fract(k.y))));
      ${steps > 20 ? 'if (far < 26.) for (int i = 0; i < most; i++) { if (i >= count) break; vec4 a = texelFetch(uBox, ivec2(i * 3, kind), 0), b = texelFetch(uBox, ivec2(i * 3 + 1, kind), 0); if (a.y > .9) continue; vec2 g = max(max(a.xz - h.xz, h.xz - b.xz), 0.); c *= mix(.62 + a.y * .3, 1., smoothstep(0., .3 + a.y * .3, length(g))); }' : ''} }
    else if (n.y < -.5) { c = vec3(.74, .73, .7); vec2 k = abs(fract(vec2(h.x / 1.6, h.z / 1.7)) - .5); glow = step(k.x, .06) * step(k.y, .32); }
    else { c = uWall[kind] * (.92 + .1 * ns(u * 2.)); c = mix(c, c * .55, step(h.y, .1)); }
  }
  else if (made < .5) {} else if (made < 1.5 || (made > 4.5 && made < 5.5) || (made > 6.5 && made < 7.5) || (made > 8.5 && made < 9.5)) { if (abs(n.y) < .5) c = stock(u, made, c, seed + n.x * .3, fine); }
  else if (made < 2.5) c *= .78 + .42 * grain; else if (made < 3.5) glow = 1.;
  else if (made < 4.5) { float k = u.x / .075, i = floor(k), q = hs(vec2(i, 4. + seed)), g = hs(vec2(floor(i / 5.), seed)); vec3 cloth = mix(vec3(.5, .47, .43), .42 + .4 * cos(6.283 * (g + vec3(0., .33, .67))), .5) * (.55 + .6 * q); if (abs(n.y) < .5) c = mix(cloth * .8, cloth * (.65 + .5 * abs(fract(k) - .5) * 2.), fine) * smoothstep(-.02, .02, h.y - .75 - q * .22 + .02) + vec3(.05); else c = cloth; }
  else if (made < 6.5) { vec2 g = floor(u * vec2(3., 5.)); c = mix(c, .3 + .4 * cos(6.283 * (hs(g + seed) * .4 + vec3(.55, .62, .7))), step(.25, hs(g + 7.))) * 1.3; }
  else if (made < 8.5) { float l = step(.35, fract(u.y / .11)) * step(fract(u.y / .11), .7) * step(hs(vec2(floor(u.y / .11), floor(u.x / .5))) * .3 + .1, fract(u.x / .5)); c = mix(c, vec3(.82, .8, .72), l * fine * .75); }
  else if (made < 10.5) c = mix(c, vec3(.55, .62, .62), .5) ;
  else if (made < 11.5) { vec2 g = u / .085, f = fract(g) - .5; float q = hs(floor(vec2(u.x / .62, u.y / 3.)) + seed); vec3 f0 = c.r > c.g * 1.6 ? mix(vec3(.5, .06, .06), vec3(.7, .32, .28), hs(floor(g))) : .45 + .4 * cos(6.283 * (q + vec3(0., .3, .7))); c = mix(c * .6, f0 * (1.15 - dot(f, f) * 2.4), step(dot(f, f), .23) * fine + (1. - fine) * .7); }
  else if (made < 12.5) c = vec3(.5, .55, .57) + .25 * smoothstep(.1, 0., abs(fract(u.x * .8 + u.y * .5) - .5));
  else if (made < 13.5) c *= .4 + 1.3 * ns(u * 13. + seed * 5.) * ns(u * 5.); else if (made < 14.5) c *= .75 + .5 * smoothstep(.0, 1., ns(vec2(u.x * 9., u.y * .7))); else c *= .85 + .3 * ns(u * 22.);
  float day = exp(-h.z * .38), lamps = .62 + .38 * n.y; if (n.y < -.5) lamps = .55; float corner = smoothstep(0., .5, h.x) * smoothstep(0., .5, 6.4 - h.x) * smoothstep(0., .6, ${DEEP.toFixed(1)} - h.z);
  return c * ((.42 + .4 * max(0., -n.z) + .3 * abs(n.x)) * day * .7 + lamps * .85) * mix(.72, 1., corner) + glow * vec3(2.6, 2.3, 1.8);
}`;
