import * as THREE from 'three';
import { blob } from './bike';
import { Builder, LAYER } from './facades';
import { bulbs } from './festive';
import { bar, Side, type P2 } from './landmarks';
import { propMaterial } from './materials';
import { tube } from './props';
import { env } from './sky';
import { RINK, type World } from './world';

/** Where the giant tree stands, how high it is and how wide. The buildings round the square are nine to ten metres. */
export const TREE = { x: -95, z: -136.4, high: 20, wide: 4.1 };

/** A corner of the rink: a along it, o across it. */
export const rinkAt = (a: number, o: number): P2 => [RINK.x + RINK.ux * a - RINK.uz * o, RINK.z + RINK.uz * a + RINK.ux * o];

/** The four loudspeakers on the masts round the rink, and the box where the music is chosen. */
export const PLAZA = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, o]): [number, number, number] => { const [x, z] = rinkAt(a * (RINK.l + 0.5), o * (RINK.w + 0.4)); return [x, RINK.y + 4.3, z]; });
export const JUKEBOX: P2 = [-91.4, -141.6];

/** Winter on Bevkov trg: the ice rink where it really stands every December, wooden huts, and a lit tree twice as high as the buildings. */
export class Bevkov {
  readonly group = new THREE.Group();
  constructor(world: World, phone: boolean) {
    this.group.add(this.stalls(world), this.ice(), this.tree(world, phone), this.lights(world, phone), this.pools(world));
    this.group.traverse((o) => { o.castShadow = o.castShadow && !phone; });
  }
  update(x: number, z: number) { this.group.visible = Math.hypot(x - RINK.x, z - RINK.z) < 900; }

  private stalls(w: World) {
    const b = new Builder(), Y = RINK.y, l = RINK.l, k = RINK.w, white = '#f2f4f5', wood = '#6b4630';
    // skirt, boards with a kick strip and a blue rail, posts with bulbs
    const corners: P2[] = [rinkAt(-l, -k), rinkAt(l, -k), rinkAt(l, k), rinkAt(-l, k)];
    corners.forEach((p, i) => {
      const q = corners[(i + 1) % 4], s = new Side(b, p, q, [RINK.x, RINK.z]), gate: P2[] = i === RINK.gate ? [[0, s.L / 2 - 1.2], [s.L / 2 + 1.2, s.L]] : [[0, s.L]];
      s.face(0, s.L, Y - 1.1, Y + 0.02, 0.1, '#dfe3e4');
      for (const [a0, a1] of gate) {
        s.box(a0, a1, Y, Y + 1.08, -0.06, 0.06, white, LAYER.plain, 1, true); s.box(a0, a1, Y, Y + 0.18, -0.07, 0.07, '#f2c230', LAYER.plain, 1, true); s.box(a0, a1, Y + 1.08, Y + 1.15, -0.09, 0.09, '#1f5fa8', LAYER.plain, 1, true);
        for (let a = a0 + 0.1; a < a1; a += 2.9) { const e = Math.min(a1 - 0.35, a + 2.7); if (e - a > 1) s.box(a + 0.2, e, Y + 0.28, Y + 0.98, 0.06, 0.075, ['#1d6fb5', '#1c8a55', '#c22f2b', '#24344f'][Math.round(a / 2.9 + i) % 4]); }
      }
      if (i === RINK.gate) for (let j = 1; j <= 2; j++) s.box(s.L / 2 - 1.2, s.L / 2 + 1.2, Y - 1, Y - 0.02 - j * 0.1, 0.1, 0.1 + j * 0.45, '#2f3335'); // rubber steps at the gate
    });
    // wooden huts: skate hire, mulled wine, doughnuts
    ([[3.2, '#a62b2f'], [6.7, '#2f6b4a']] as [number, string][]).forEach(([a, roof], n) => {
      const o = -k - 2.35, c = rinkAt(a, o), y = w.ground(...c), t = Math.atan2(RINK.uz, RINK.ux), P = (s: number, d: number, h: number) => { const q = rinkAt(a + s, o - d); return [q[0], y + h, q[1]]; }, G = new THREE.Color(4, 4, 4) as unknown as string;
      const box = (s: number, d: number, y0: number, y1: number, hs: number, hd: number, col: string) => { const q = P(s, d, 0); b.box(q[0], y + y0, q[2], hs, y + y1, hd, t, col); };
      box(0, -0.95, -0.4, 2.3, 1.5, 0.05, wood); for (const s of [-1.47, 1.47]) box(s, 0, -0.4, 2.3, 0.05, 0.95, wood); box(0, 0.95, -0.4, 1, 1.5, 0.05, wood); box(0, 1.05, 1, 1.05, 1.58, 0.25, '#b98a5a'); for (let i = 0; i < 9; i++) box(-1.3 + i * 0.32, 0.98, -0.2, 0.98, 0.012, 0.05, '#50331f');
      for (const s of [1, -1]) for (const d of [1, -1]) b.quad(P(-1.8, s * 1.4, 2.2), P(1.8, s * 1.4, 2.2), P(1.8, 0, 3.1), P(-1.8, 0, 3.1), [RINK.uz * s * 0.5 * d, 0.85 * d, -RINK.ux * s * 0.5 * d], 1, 1, LAYER.plain, d > 0 ? roof : '#4a3020');
      for (const s of [-1.5, 1.5]) for (const d of [1, -1]) b.tri(P(s, 0.95, 2.3), P(s, -0.95, 2.3), P(s, 0, 3), [RINK.ux * Math.sign(s) * d, 0, RINK.uz * Math.sign(s) * d], [[0, 0], [1, 0], [0.5, 1]], LAYER.plain, wood);
      for (let i = 0; i < 9; i++) { box(-1.25 + i * 0.31, 1.05, 1.05, 1.18 + ((i * 7 + n) % 4) * 0.05, 0.08, 0.08, ['#c0392b', '#d9a441', '#efe6d2', '#4d7a45', '#7a4a2a'][(i + n) % 5]); box(-1.6 + i * 0.4, 1.42, 2.1, 2.17, 0.035, 0.035, G); }
    });
    // four floodlights on slim masts
    for (const a of [-l - 0.5, l + 0.5]) for (const o of [-k - 0.4, k + 0.4]) { const [x, z] = rinkAt(a, o), y = w.ground(x, z); tube(b, x, z, y - 0.2, y + 7.2, 0.07, '#2b3032', 10, 0.05); const q = rinkAt(a - Math.sign(a) * 0.35, o - Math.sign(o) * 0.25); b.box(q[0], y + 6.95, q[1], 0.32, y + 7.12, 0.16, Math.atan2(RINK.uz, RINK.ux), '#2b3032'); b.box(q[0], y + 6.9, q[1], 0.28, y + 6.95, 0.13, Math.atan2(RINK.uz, RINK.ux), new THREE.Color(4, 4, 4) as unknown as string); }
    // loudspeakers on the masts, turned to the ice, and a music box by the tree
    for (const [x, y, z] of PLAZA) { const dx = RINK.x - x, dz = RINK.z - z, L = Math.hypot(dx, dz), t = Math.atan2(-dx, dz), at = (d: number, h: number) => [x + (dx / L) * d, y + h, z + (dz / L) * d]; const q = at(0.26, 0); b.box(q[0], y - 0.42, q[2], 0.2, y + 0.42, 0.17, t, '#17191b'); for (const [h, r] of [[-0.17, 0.15], [0.2, 0.07]]) bar(b, at(0.43, h) as [number, number, number], at(0.45, h) as [number, number, number], r, '#4a4f52', 16); }
    { const [x, z] = JUKEBOX, y = w.ground(x, z), G = new THREE.Color(4, 3, 1.6) as unknown as string; b.box(x, y - 0.2, z, 0.34, y + 1.25, 0.24, 0.24, '#1f2a30'); b.box(x, y + 1.25, z, 0.38, y + 1.31, 0.28, 0.24, '#c79a3e'); b.box(x - 0.02, y + 0.78, z, 0.26, y + 1.12, 0.255, 0.24, G); b.box(x, y + 0.2, z, 0.26, y + 0.62, 0.25, 0.24, '#3b444a'); }
    // the tree's stand
    { const { x, z } = TREE, y = w.ground(x, z); tube(b, x, z, y - 0.3, y + 4, 0.26, '#4a3323', 14); for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; b.box(x + Math.cos(a) * 1.5, y - 0.3, z + Math.sin(a) * 1.5, 0.48, y + 0.62, 0.06, a + Math.PI / 2, i % 2 ? '#a62b2f' : '#efe6d2'); } }
    const m = new THREE.Mesh(b.geometry(), propMaterial(0.75)); m.castShadow = m.receiveShadow = true; return m;
  }

  /** The ice, cut by skates, with the town's name in it. */
  private ice() {
    const cv = document.createElement('canvas'), W = 1536, H = Math.round((W * RINK.w) / RINK.l), g = cv.getContext('2d')!; cv.width = W; cv.height = H; g.fillStyle = '#dcebf3'; g.fillRect(0, 0, W, H);
    const rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(77); for (let i = 0; i < 60; i++) { const x = rnd() * W, y = rnd() * H, r = 60 + rnd() * 200, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, i % 2 ? '#ffffff30' : '#a9cbe024'); q.addColorStop(1, '#ffffff00'); g.fillStyle = q; g.fillRect(0, 0, W, H); }
    g.fillStyle = '#2b6cae44'; g.font = "700 150px 'Familjen Grotesk Variable', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('NOVA GORICA', W / 2, H / 2, W * 0.8);
    for (let i = 0; i < 900; i++) { const x = rnd() * W, y = rnd() * H, r = 60 + rnd() * 420, a = rnd() * 6.283; g.strokeStyle = i % 3 ? `rgba(255,255,255,${0.15 + rnd() * 0.4})` : `rgba(110,150,180,${0.08 + rnd() * 0.16})`; g.lineWidth = 0.6 + rnd() * 1.1; g.beginPath(); g.arc(x, y, r, a, a + 0.2 + rnd() * 0.9); g.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.16, emissive: '#cfe6ff', emissiveMap: t, emissiveIntensity: 0 }), e = new THREE.Mesh(new THREE.PlaneGeometry(RINK.l * 2, RINK.w * 2), m);
    e.rotation.set(-Math.PI / 2, 0, -Math.atan2(RINK.uz, RINK.ux)); e.rotation.order = 'YXZ'; e.rotation.set(-Math.PI / 2, -Math.atan2(RINK.uz, RINK.ux), 0); e.position.set(RINK.x, RINK.y, RINK.z); e.receiveShadow = true; e.onBeforeRender = () => { m.emissiveIntensity = env.night.value * 0.42; }; return e;
  }

  /** Fir branches in tiers: every branch a drooping spray of needles, with two smaller ones growing from it. */
  private tree(w: World, phone: boolean) {
    const b = new Builder(), { x, z, high: H, wide } = TREE, y0 = w.ground(x, z), rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(29), V = (a: number, c: number, d: number) => new THREE.Vector3(a, c, d), col = new THREE.Color(), uv = [[0, 0], [1, 0], [0, 1]];
    for (let i = 0; i < 9; i++) tube(b, x, z, y0 + 3 + i * 1.72, y0 + 5.5 + i * 1.62, (wide * 0.72 * (9 - i)) / 9, '#0c1f14', 12, 0.12); // dark inside, so that the sky does not show through
    const spray = (p: THREE.Vector3, q: THREE.Vector3, wide2: number, n: number) => {
      const d = q.clone().sub(p), f = d.clone().normalize(), s = V(-d.z, 0, d.x).normalize(), u = s.clone().cross(f).normalize(); if (u.y < 0) u.negate(); const shade = rnd();
      for (let i = 0; i < n; i++) { const t = i / n, c = p.clone().addScaledVector(d, t), l = wide2 * (1.15 - t * 0.7); for (const [e, h] of [[1, 0.1], [-1, 0.1], [0.55, 0.75], [-0.55, 0.75]]) { const tip = c.clone().addScaledVector(s, e * l).addScaledVector(u, h * l * 0.5).addScaledVector(f, l * 0.8), n0 = V(c.x * 0.5, 1.1, c.z * 0.5).normalize(); col.setHSL(0.37 + shade * 0.03, 0.4, 0.075 + 0.075 * shade + t * 0.05); const a = c.clone().addScaledVector(f, -l * 0.13), g = c.clone().addScaledVector(f, l * 0.13); b.tri([x + a.x, y0 + a.y, z + a.z], [x + g.x, y0 + g.y, z + g.z], [x + tip.x, y0 + tip.y, z + tip.z], [n0.x, n0.y, n0.z], uv, LAYER.plain, col); } }
    };
    const tiers = phone ? 20 : 34; for (let i = 0; i < tiers; i++) {
      const f = i / tiers, y = 3 + f * (H - 3.8), R = wide * (1 - f) ** 0.92 + 0.12, n = Math.round(9 + (1 - f) * (phone ? 14 : 23));
      for (let k = 0; k < n; k++) { const t = (k / n) * 6.283 + i * 0.71 + rnd() * 0.22, r = R * (0.84 + rnd() * 0.26), root = V(0, y + 0.55, 0), tip = V(Math.cos(t) * r, y - 0.17 * r, Math.sin(t) * r); spray(root.clone().lerp(tip, 0.3), tip, 0.3 + 0.22 * (1 - f), phone ? 7 : 11); if (r > 0.9) for (const s of [-1, 1]) { const m = root.clone().lerp(tip, 0.6); spray(m, m.clone().add(tip.clone().sub(root).multiplyScalar(0.34).applyAxisAngle(V(0, 1, 0), s * 0.7)), 0.3, phone ? 3 : 6); }
        if ((k * 3 + i) % 5 === 0 && r > 0.5) blob(b, x + tip.x * 0.96, y0 + tip.y - 0.2, z + tip.z * 0.96, 0.13, 0.13, 0.13, ['#b3151f', '#d9a53a', '#e4e8ea', '#b3151f'][(k + i) % 4], phone ? 7 : 12, phone ? 5 : 8); }
    }
    { const y = y0 + H + 0.35, G = new THREE.Color(4, 4, 4) as unknown as string; for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283 + Math.PI / 2; bar(b, [x, y, z], [x + Math.cos(a) * 0.85, y + Math.sin(a) * 0.85, z], 0.17, G, 6, 0.02); bar(b, [x, y, z], [x, y + Math.sin(a) * 0.85, z + Math.cos(a) * 0.85], 0.17, G, 6, 0.02); } }
    const m = propMaterial(0.85); m.side = THREE.DoubleSide; const e = new THREE.Mesh(b.geometry(), m); e.castShadow = e.receiveShadow = true; return e;
  }

  /** Lights wound round the tree, strings from its crown over the square, and a rainbow along the rink. */
  private lights(w: World, phone: boolean) {
    const pos: number[] = [], col: number[] = [], kind: number[] = [], size: number[] = [], C = new THREE.Color(), wire: number[] = [], put = (p: number[], c: string, k: number, s: number) => { C.set(c); pos.push(...p); col.push(C.r, C.g, C.b); kind.push(k); size.push(s); };
    const { x, z, high: H, wide } = TREE, y0 = w.ground(x, z), n = phone ? 520 : 1250; for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, h = 1 - Math.sqrt(1 - f), y = 2.9 + h * (H - 3.35), R = (wide * (1 - h) ** 0.92 + 0.2) * (0.93 + 0.1 * Math.sin(i * 2.1)), t = i * 0.618 * 6.283; put([x + Math.cos(t) * R, y0 + y - 0.16 * R, z + Math.sin(t) * R], i % 5 ? '#ffc45e' : ['#ff4a3a', '#46b8ff', '#5de06a', '#ff7ad0'][(i / 5) % 4], 2, 3.2); }
    const string = (p: number[], q: number[], sag: number, step: number, c: string, k: number, s: number) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), m = Math.max(2, Math.round(L / step)), at = (t: number) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - Math.sin(t * Math.PI) * sag, p[2] + (q[2] - p[2]) * t]; for (let i = 0; i < m; i++) { wire.push(...at(i / m), ...at((i + 1) / m)); put(at((i + 0.5) / m), c, k, s); } };
    for (const [ax, az, ay] of [[-85.8, -135, 55.2], [-82.4, -150, 55.2], [-84.6, -164, 54.8], [-82, -175, 54.8], [-97, -178, 54.6], [-108, -172, 55.6], [-116.4, -160, 54.4], [-119.2, -147.5, 54.4], [-134, -120.5, 51], [-120, -117, 51], [-109.5, -113.6, 51], [-93.5, -120, 54], [-90.5, -125.4, 54]]) string([x, y0 + 15.5, z], [ax, ay, az], 1.6, phone ? 1.7 : 0.95, '#ffcf7a', 0, 2.1);
    const c = [rinkAt(-RINK.l, -RINK.w), rinkAt(RINK.l, -RINK.w), rinkAt(RINK.l, RINK.w), rinkAt(-RINK.l, RINK.w)]; c.forEach((p, i) => { const q = c[(i + 1) % 4], L = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.round(L / (phone ? 0.5 : 0.25)); for (let k = 0; k < m; k++) { if (i === RINK.gate && Math.abs((k / m) * L - L / 2) < 1.2) continue; put([p[0] + ((q[0] - p[0]) * k) / m, RINK.y + 1.18, p[1] + ((q[1] - p[1]) * k) / m], '#fff', 1, 1.4); } });
    const g = new THREE.Group(), l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)); g.add(new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: '#20272a', transparent: true, opacity: 0.55 })), bulbs(pos, col, kind, { value: 1 }, size)); return g;
  }

  /** Warm light round the tree and by the huts, on the ground at night. */
  private pools(w: World) {
    const g = new THREE.Group(), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { night: env.night }, vertexShader: 'varying vec2 v; void main(){ v = uv - .5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float night; varying vec2 v; void main(){ float r = length(v) * 2.; gl_FragColor = vec4(vec3(1., .66, .34) * pow(max(0., 1. - r), 1.8) * .4 * night, 1.); \n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
    const add = (x: number, z: number, r: number) => { const n = 14, q = new THREE.PlaneGeometry(r * 2, r * 2, n, n).rotateX(-Math.PI / 2), p = q.getAttribute('position'); for (let i = 0; i < p.count; i++) { const X = p.getX(i) + x, Z = p.getZ(i) + z; p.setXYZ(i, X, w.ground(X, Z) + 0.06, Z); } const e = new THREE.Mesh(q, m); e.renderOrder = 2; g.add(e); };
    add(TREE.x, TREE.z, 15); const h = rinkAt(0, -RINK.w - 4); add(h[0], h[1], 9); return g;
  }
}
