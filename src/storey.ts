import * as THREE from 'three';
import { Builder, LAYER } from './facades';
import { C, Fit, GLOW } from './fit';
import { t } from './i18n';
import { EDA, edaSide, Side, type P2 } from './landmarks';
import { gone } from './materials';
import type { Hall, Rooms } from './rooms';

/** The core with the lift, the same on every storey of the tower. */
export const CORE = { a0: 14, a1: 30, back: -5.6, rear: -9.6, lift: 16.4, end: 47, west: -15.1 }, STEP = 3.1;
export interface Act { a: number; d: number; r: number; text: () => string; go: () => void }
export interface Use { lift(): void; say(title: string, text?: string): void; counter(title: string, list: string[]): void; sound(k: 'splash' | 'dryer' | 'click'): void }
const R = 0.24, S0 = edaSide(new Builder()), G = EDA.glass;

/** One floor of the tower, `below` storeys under the top apartment. It is built when somebody first arrives, and drawn only while somebody is there. */
export abstract class Storey implements Hall {
  readonly group = new THREE.Group(); inside = false; use!: Use; readonly F: number; protected acts: Act[] = []; protected solid: [number, number, number, number][] = []; protected a = CORE.lift; protected d = CORE.back + 0.7; protected clock = 0;
  protected seat: { a: number; d: number; y: number; h: number } | null = null; protected glide: { c: THREE.CatmullRomCurve3; t: number; T: number; end: () => void } | null = null; private made = false;
  constructor(protected rooms: Rooms, readonly below: number) { this.F = EDA.floor - STEP * below; this.group.visible = false; }
  protected abstract furnish(f: Fit): void;
  protected frame(_dt: number) {}
  /** Height of the floor under the visitor; in water it is negative. */
  protected level(_a: number, _d: number) { return 0; }
  build() {
    if (this.made) return; this.made = true; const f = new Fit(edaSide, this.F, EDA.high, this.rooms); this.shell(f); this.furnish(f); this.solid.push(...f.solid); this.group.add(f.done());
    this.acts.push({ a: CORE.lift, d: CORE.back + 0.5, r: 2, text: () => t('lift'), go: () => this.use.lift() });
  }
  /** Ceiling, thin window frames, glass, and the core with its lift door. */
  private shell(f: Fit) {
    const H = EDA.high, S = f.S, top = this.F + H, dark = '#2f3537', m = (d: number) => leftAt(d); for (let i = 0, d = CORE.west; i < 30; i++) { const e = Math.min(0, d + 0.51); f.S.b.quad(S.p(m(d), top, d), S.p(CORE.end, top, d), S.p(CORE.end, top, e), S.p(m(e), top, e), [0, -1, 0], 1, 1, LAYER.plain, new THREE.Color(1.32, 1.3, 1.25) as unknown as string); d = e; }
    G.forEach((p, i) => { const q = G[(i + 1) % G.length], s = new Side(S.b, S.xz(...p), S.xz(...q), S.xz(20, -7)), n = Math.max(1, Math.round(s.L / 3.2)), F = this.F; for (const [y0, y1] of [[F, F + 0.05], [top - 0.07, top]]) s.box(0, s.L, y0, y1, -0.05, 0.05, dark, LAYER.plain, 1, true); for (let k = 0; k <= n; k++) { const a = (k * s.L) / n; s.box(a - 0.022, a + 0.022, F, top, -0.045, 0.045, dark, LAYER.plain, 1, true); } s.box(0, s.L, F + 0.95, F + 0.98, 0.7, 0.74, '#b9bfc1', LAYER.plain, 1, true); s.box(-0.6, s.L + 0.6, F - 0.2, F - 0.02, 0.05, 1.3, '#d9d7d0', LAYER.plain, 1, true); f.pane(p[0], p[1], q[0], q[1]); });
    const { a0, a1, back, rear, lift } = CORE, l0 = lift - 0.62, l1 = lift + 0.62, T = 0.14, w = this.wood; for (const [p, q, y] of [[a0, l0, 0], [l1, a1, 0], [l0, l1, 2.12]] as const) f.box(p, q, y, H, back - T, back, w[0]); for (let a = a0 + 0.03; a < a1; a += 0.12) if (a < l0 - 0.2 || a > l1 + 0.16) f.box(a, a + 0.06, 0, H, back, back + 0.03, w[1]); for (const [p, q, y0, y1] of [[l0 - 0.13, l0, 0, 2.25], [l1, l1 + 0.13, 0, 2.25], [l0, l1, 2.12, 2.25]] as const) f.box(p, q, y0, y1, back, back + 0.06, '#8d9598');
    f.box(a0, a0 + T, 0, H, rear, back - T, C.white); f.box(a1 - T, a1, 0, H, rear, back - T, C.white); f.box(a0, a1, 0, H, rear, rear + T, C.white); f.solid.push([a0, a1, rear, back]); f.box(l1 + 0.3, l1 + 0.42, 1, 1.24, back + 0.03, back + 0.05, '#2b2f31'); f.box(l1 + 0.33, l1 + 0.39, 1.13, 1.19, back + 0.05, back + 0.06, GLOW);
    f.board((x, q, h) => { x.fillStyle = '#2b2f31'; x.fillRect(0, 0, q, h); x.fillStyle = '#ffb347'; x.font = `700 ${h * 0.8}px 'Familjen Grotesk Variable', sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(14 - this.below), q / 2, h * 0.55); }, [lift, 2.38, back + 0.045], 0.4, 0.22, 0, 1, 0.8, 128);
  }
  protected wood = ['#6d4a30', '#8d5f3d'];

  // ---------- moving about ----------
  enter() { this.build(); this.inside = true; this.group.visible = true; this.a = CORE.lift; this.d = CORE.back + 0.7; this.seat = null; this.glide = null; const m = S0.p(18, 0, -7.6), u = S0.p(1, 0), o = S0.p(0, 0); gone.a.value.set(m[0], m[2], u[0] - o[0], u[2] - o[2]); gone.b.value.set(34, 11, this.F - 0.06, this.F + EDA.high + 0.02); return this.yaw(0, 1); }
  leave() { this.inside = false; this.group.visible = false; this.seat = null; gone.b.value.set(0, 0, 0, 0); const p = new Side(new Builder(), ...EDA.lift, [-185, -10]), q = p.p(p.L / 2, 0, 2.4); return { x: q[0], z: q[2] }; }
  protected yaw(x: number, z: number) { const o = S0.p(0, 0), p = S0.p(x, 0, z); return Math.atan2(p[0] - o[0], -(p[2] - o[2])); }
  private hit(a: number, d: number) { return !within(a, d, R + 0.06) || this.solid.some(([a0, a1, d0, d1]) => a > a0 - R && a < a1 + R && d > d0 - R && d < d1 + R); }
  move(dx: number, dz: number) {
    if (this.glide) return; if (this.seat) { const s = this.seat; this.seat = null; for (let r = 0; r < 1.8; r += 0.2) for (let k = 0; k < 12; k++) { const a = s.a + Math.cos(k * 0.524) * r, d = s.d + Math.sin(k * 0.524) * r; if (!this.hit(a, d)) { this.a = a; this.d = d; return; } } return; }
    const o = S0.p(0, 0), u = S0.p(1, 0), n = S0.p(0, 0, 1), k = this.swims ? 0.55 : 1, da = (dx * (u[0] - o[0]) + dz * (u[2] - o[2])) * k, dd = (dx * (n[0] - o[0]) + dz * (n[2] - o[2])) * k, stuck = this.hit(this.a, this.d); if (stuck || !this.hit(this.a + da, this.d)) this.a += da; if (stuck || !this.hit(this.a, this.d + dd)) this.d += dd;
  }
  /** Puts the visitor somewhere, for pictures and tests. */
  put(a: number, d: number) { this.seat = null; this.glide = null; this.a = a; this.d = d; }
  free(a: number, d: number) { return !this.hit(a, d); }
  get spot(): [number, number] { return [this.a, this.d]; }
  get list() { return this.acts; }
  get swims() { return this.level(this.a, this.d) < -0.2 && !this.seat && !this.glide; }
  get at() { if (this.glide) { const p = this.glide.c.getPoint(Math.min(1, this.glide.t / this.glide.T)); return S0.p(p.x, this.F + p.y - 0.95, p.z); } const s = this.seat; return s ? S0.p(s.a, this.F + s.y, s.d) : S0.p(this.a, this.F + this.level(this.a, this.d), this.d); }
  get turn() { if (this.glide) { const q = this.glide.c.getTangent(Math.min(0.98, this.glide.t / this.glide.T)); return this.yaw(q.x, q.z); } return this.seat?.h ?? null; }
  /** A place to sit: eyes drop by `low` metres. */
  protected sits(a: number, d: number, x: number, z: number, low = 0.46, text: () => string = () => t('sit'), r = 1.1) { this.acts.push({ a, d, r, text, go: () => { this.seat = { a, d, y: -low, h: this.yaw(x, z) }; } }); }
  offer() { if (this.glide) return null; if (this.seat) return { text: t('standUp'), go: () => this.move(0, 0) }; let b = 1, r: Act | null = null; for (const q of this.acts) { const k = Math.hypot(q.a - this.a, q.d - this.d) / q.r; if (k < b) { b = k; r = q; } } return r && { text: r.text(), go: r.go }; }
  update(dt: number) { this.group.visible = this.inside; if (!this.inside) return; this.clock += dt; if (this.glide && (this.glide.t += dt) >= this.glide.T) { const g = this.glide, p = g.c.getPoint(1); this.glide = null; this.a = p.x; this.d = p.z; g.end(); } this.frame(dt); }
}
/** Where the glass begins at the slanting south end, at depth d. */
export const leftAt = (d: number) => (d < G[1][1] ? G[0][0] : G[1][0] + ((d - G[1][1]) / (G[2][1] - G[1][1])) * (G[2][0] - G[1][0]));
const within = (a: number, d: number, r: number) => a < CORE.end - r && d < -r && d > CORE.west + r && a > leftAt(d) + r * 1.3;
export const OUTLINE: P2[] = G;
