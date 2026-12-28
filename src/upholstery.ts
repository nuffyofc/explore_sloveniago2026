import * as THREE from 'three';

const spread = (u: number) => Math.sign(u) * Math.abs(u) ** 0.5; // more points near the edges, where it bends
/** Stuffed block: round edges, a seam all round and a top that swells. */
export function stuffed(w: number, h: number, d: number, r: number, n = 8) {
  const g = new THREE.BoxGeometry(2, 2, 2, n, 4, n), p = g.getAttribute('position'), v = new THREE.Vector3(), c = new THREE.Vector3(), H = [w / 2, h / 2, d / 2], swell = Math.min(0.03, h * 0.14, Math.min(w, d) * 0.06); r = Math.min(r, ...H.map((x) => x * 0.98));
  for (let i = 0; i < p.count; i++) { const q = [p.getX(i), p.getY(i), p.getZ(i)].map(spread); v.set(q[0] * H[0], q[1] * H[1], q[2] * H[2]); c.set(...H.map((x, k) => THREE.MathUtils.clamp(q[k] * x, -(x - r), x - r)) as [number, number, number]); v.sub(c); const l = v.length(); if (l > 1e-6) v.multiplyScalar(r / l); v.add(c); const k = (1 - q[0] ** 4) * (1 - q[2] ** 4); v.y += swell * k * q[1]; v.x += swell * 0.5 * q[0] * (1 - q[1] ** 4) * (1 - q[2] ** 4); v.z += swell * 0.5 * q[2] * (1 - q[1] ** 4) * (1 - q[0] ** 4); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); return g;
}
/** Throw pillow: thin at the seam, full in the middle, with pulled-out corners. */
export function pillow(w: number, h: number, t: number, n = 12) {
  const g = new THREE.PlaneGeometry(2, 2, n, n), b = g.clone(), parts = [g, b].map((q, s) => { const p = q.getAttribute('position'); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), k = Math.max(0, (1 - x ** 4) * (1 - y ** 4)) ** 0.5, pull = 1 - 0.09 * (1 - Math.min(1, x * x * y * y)) * Math.max(Math.abs(x), Math.abs(y)) ** 3, fold = Math.sin(x * 5 + y * 2.3 + s) * Math.sin(y * 4.4 - x) * 0.05; p.setXYZ(i, (x * w * pull) / 2, (y * h * pull) / 2, (s ? -1 : 1) * (t / 2) * k * (1 + fold * 2)); } const idx = q.getIndex()!; if (s) for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 1)); idx.setX(i + 1, a); } q.computeVertexNormals(); return q.toNonIndexed(); });
  const out = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const [x, y] = parts.map((q) => q.getAttribute(k)), l = new Float32Array(x.array.length * 2); l.set(x.array as Float32Array); l.set(y.array as Float32Array, x.array.length); out.setAttribute(k, new THREE.BufferAttribute(l, x.itemSize)); } return out;
}
