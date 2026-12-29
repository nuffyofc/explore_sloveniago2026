import * as THREE from 'three';
import { Builder, LAYER } from './facades';
import { t, type Key } from './i18n';
import { propMaterial } from './materials';
import { el } from './ui';

export type Stop = 'street' | 'mall' | 'gallery' | 'office' | 'flats' | 'baths' | 'home';
/** `deep` is the thickness of the wall between the landing doors and the cabin. */
export interface Door { sill: [number, number, number]; yaw: number; deep?: number }
const PLATE: Record<Stop, [string, Key]> = { home: ['14', 'floorHome'], baths: ['13', 'floorBaths'], flats: ['12', 'floorFlats'], office: ['11', 'floorOffice'], gallery: ['1', 'floorGallery'], mall: ['P', 'floorMall'], street: ['0', 'floorStreet'] };
const SHUT = 1.25, W = 0.95, D = 1.95, H = 2.35, ease = (k: number) => k * k * (3 - 2 * k), turnTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** The glass lift of Eda. Behind closed doors it glides up the outside of the building, so the city sinks away behind the glass; close to a stop the shaft wall covers the view. */
export class Lift {
  readonly group = new THREE.Group(); from: Stop = 'street'; to: Stop | null = null; private phase: 'wait' | 'shut' | 'ride' | 'open' | 'off' = 'off'; private s = 0; private T = 0; private y = 0; private yaw = 0; private cab = new THREE.Group(); private covers: THREE.Mesh[] = []; private lamps: THREE.Mesh[] = []; private leaves = new Map<Stop, THREE.Object3D[]>(); private inner: THREE.Mesh[] = []; private panel = document.createElement('canvas'); private face: THREE.CanvasTexture; private shown = ''; private box = el('section', { class: 'liftbox', hidden: true }); private closing: { id: Stop; k: number }[] = []; speed = 0;
  /** The game: leaving the old floor, appearing on the new one, sounds. */
  act!: { depart(from: Stop): void; appear(to: Stop): void; sound(k: 'ding' | 'doors'): void; back(): void };
  constructor(private doors: Record<Stop, Door>, private outer: Door, root: HTMLElement) {
    const mat = propMaterial(0.45, 0.05, 0.5), wall = propMaterial(0.9, 0, 0.32), G = new THREE.Color(4, 3.9, 3.6), mesh = (make: (b: Builder) => void, m: THREE.Material = mat) => { const b = new Builder(); make(b); return new THREE.Mesh(b.geometry(), m); };
    this.panel.width = 128; this.panel.height = 64; this.face = new THREE.CanvasTexture(this.panel); this.face.colorSpace = THREE.SRGBColorSpace;
    this.cab.add(mesh((b) => { // doors at z = 0, looking towards -z; glass at the back
      const q = (a: number[], c: number[], e: number[], f: number[], n: number[], col: string | THREE.Color) => b.quad(a, c, e, f, n, 1, 1, LAYER.plain, col), steel = '#b9bfc1', wood = '#8a6242';
      q([-W, 0, 0], [W, 0, 0], [W, 0, D], [-W, 0, D], [0, 1, 0], '#4b4e50'); q([-0.62, -0.002, -0.85], [0.62, -0.002, -0.85], [0.62, -0.002, 0], [-0.62, -0.002, 0], [0, 1, 0], '#8d9598'); q([-W, H, 0], [W, H, 0], [W, H, D], [-W, H, D], [0, -1, 0], '#dfe2e2'); for (const s of [-1, 1]) { q([s * 0.7, H - 0.01, 0.15], [s * 0.64, H - 0.01, 0.15], [s * 0.64, H - 0.01, D - 0.15], [s * 0.7, H - 0.01, D - 0.15], [0, -1, 0], G);
        q([s * W, 0, 0], [s * W, 0, D], [s * W, 0.95, D], [s * W, 0.95, 0], [-s, 0, 0], wood); q([s * W, 0.95, 0], [s * W, 0.95, 0.75], [s * W, H, 0.75], [s * W, H, 0], [-s, 0, 0], wood); b.box(s * (W - 0.05), 0.95, D / 2, 0.02, 1, D / 2 - 0.12, 0, '#d5d9da'); b.box(s * (W - 0.02), 0, D - 0.03, 0.03, H, 0.03, 0, steel); b.box(s * (W - 0.01), 0.95, 0.77, 0.015, H, 0.02, 0, steel); q([s * 0.6, 0, 0.01], [s * W, 0, 0.01], [s * W, H, 0.01], [s * 0.6, H, 0.01], [0, 0, 1], steel); }
      q([-0.62, 2.1, 0.01], [0.62, 2.1, 0.01], [0.62, H, 0.01], [-0.62, H, 0.01], [0, 0, 1], steel); b.box(0, 0.95, D - 0.08, W - 0.05, 1, 0.02, 0, '#d5d9da'); b.box(0, 0, D - 0.03, W, 0.12, 0.03, 0, steel); b.box(0, H - 0.08, D - 0.03, W, H, 0.03, 0, steel); b.box(0.775, 1, 0.03, 0.12, 1.62, 0.012, 0, '#3a3f42');
    }));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2), new THREE.MeshBasicMaterial({ map: this.face })); sign.position.set(0, 2.225, 0.03); this.cab.add(sign);
    const ids = Object.keys(PLATE) as Stop[]; ids.forEach((id, i) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!; g.fillStyle = '#e8eaea'; g.beginPath(); g.arc(32, 32, 31, 0, 7); g.fill(); g.fillStyle = '#23282b'; g.font = "700 32px 'Familjen Grotesk Variable', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(PLATE[id][0], 32, 34); const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.CircleGeometry(0.034, 20), new THREE.MeshBasicMaterial({ map, color: '#9a9a96' })); m.position.set(0.775, 1.57 - i * 0.083, 0.046); m.userData.id = id; this.lamps.push(m); this.cab.add(m); });
    const glass = new THREE.MeshStandardMaterial({ color: '#dfeeee', transparent: true, opacity: 0.08, roughness: 0.04, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }), back = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, H), glass); back.position.set(0, H / 2, D - 0.02); this.cab.add(back); for (const s of [-1, 1]) { const g = new THREE.Mesh(new THREE.PlaneGeometry(D - 0.77, H - 0.95), glass); g.rotation.y = Math.PI / 2; g.position.set(s * W, 0.95 + (H - 0.95) / 2, (D + 0.77) / 2); this.cab.add(g); }
    // the shaft: concrete on three sides, with a line of light at every storey
    for (let k = 0; k < 2; k++) { const m = mesh((b) => { const X = W + 0.32, Z = D + 0.35, c = ['#8d8f8d', '#7f8280'], n = 12; for (let i = 0; i < n; i++) { const y = -1.2 + (i * 4.6) / n, z = y + 4.6 / n; for (const s of [-1, 1]) b.quad([s * X, y, 0.4], [s * X, y, Z], [s * X, z, Z], [s * X, z, 0.4], [-s, 0, 0], 1, 1, LAYER.plain, c[i % 2]); b.quad([-X, y, Z], [X, y, Z], [X, z, Z], [-X, z, Z], [0, 0, -1], 1, 1, LAYER.plain, c[i % 2]); } for (const y of [-0.62, 2.48]) b.box(0, y, Z - 0.05, X, y + 0.05, 0.02, 0, G as unknown as string); for (const s of [-1, 1]) b.box(s * (W + 0.16), -1.2, Z - 0.08, 0.035, 3.4, 0.04, 0, '#4a4f52'); }, wall); this.covers.push(m); this.cab.add(m); }
    this.inner = [-1, 1].map((s) => { const m = mesh((b) => { b.box(s * 0.31, 0.01, -0.012, 0.31, 2.12, 0.012, 0, '#aab2b5'); b.box(s * 0.03, 0.01, -0.012, 0.012, 2.12, 0.02, 0, '#7f888b'); }); this.cab.add(m); return m; });
    for (const id of ids) { const o = this.doors[id], l = [-1, 1].map((s) => { const m = mesh((b) => { b.box(s * 0.31, 0, -0.06, 0.31, 2.14, 0.016, 0, '#aab2b5'); b.box(s * 0.035, 0, -0.06, 0.012, 2.14, 0.026, 0, '#7f888b'); }), g = new THREE.Group(); g.add(m); g.position.set(...o.sill); g.rotation.y = -o.yaw; g.userData.leaf = m; g.userData.s = s; this.group.add(g); return g; }); this.leaves.set(id, l); }
    this.cab.visible = false; this.group.add(this.cab); root.append(this.box); addEventListener('keydown', (e) => { if (e.key === 'Escape' && !this.box.hidden) this.act.back(); });
  }
  /** Doors of the storeys are drawn only where somebody can see them. */
  show(here: Stop | null) { for (const [id, l] of this.leaves) for (const g of l) g.visible = id === 'street' ? !(this.phase !== 'off' && this.phase !== 'ride' && (this.phase === 'open' ? this.to : this.from) === 'mall') : id === here || (id === 'mall' && here === 'gallery') || (id === 'gallery' && here === 'mall') || (this.phase !== 'off' && (id === this.from || id === this.to)); }
  get riding() { return this.phase !== 'off' && this.phase !== 'wait'; }
  private slide(id: Stop, k: number) { const e = ease(Math.min(1, Math.max(0, k))) * 0.585; for (const g of this.leaves.get(id)!) (g.userData.leaf as THREE.Object3D).position.x = g.userData.s * e; }
  private dock(d: Door) { const k = d.deep ?? 0.18; this.cab.position.set(d.sill[0] - Math.sin(d.yaw) * k, d.sill[1], d.sill[2] + Math.cos(d.yaw) * k); this.yaw = d.yaw; this.cab.rotation.y = -d.yaw; this.y = d.sill[1]; }
  /** Somebody steps in. The doors stand open until a floor is chosen. */
  open(at: Stop) {
    this.from = at; this.to = null; this.phase = 'wait'; this.s = 0; this.closing = this.closing.filter((q) => q.id !== at); this.dock(this.doors[at]); this.cab.visible = true; this.slide(at, 1); this.inner.forEach((m, i) => { m.position.x = (i ? 1 : -1) * 0.585; }); this.cover(0, 0); this.text(PLATE[at][0]); this.light();
    this.box.setAttribute('aria-label', t('lift')); this.box.replaceChildren(el('header', {}, el('strong', {}, t('lift')), el('button', { class: 'icon', 'aria-label': t('close'), onclick: () => this.act.back() }, '✕')), ...(Object.keys(PLATE) as Stop[]).map((id) => el('button', { class: 'stop', disabled: id === at, onclick: () => this.go(id) }, el('b', {}, PLATE[id][0]), el('span', {}, t(PLATE[id][1]))))); this.box.hidden = false; this.box.querySelector<HTMLButtonElement>('.stop:not(:disabled)')?.focus({ preventScroll: true });
    return this.yaw;
  }
  go(id: Stop) { if (this.phase !== 'wait' || id === this.from) return; this.to = id; this.box.hidden = true; this.phase = 'shut'; this.s = 0; this.T = 3.2 + Math.sqrt(Math.abs(this.doors[id].sill[1] - this.doors[this.from].sill[1])) * 1.15; this.light(); this.act.sound('doors'); }
  /** Ends the ride at once, whatever it was doing. */
  stop() { this.box.hidden = true; this.phase = 'off'; this.speed = 0; this.cab.visible = false; for (const id of this.leaves.keys()) this.slide(id, 0); this.closing = []; }
  private light() { for (const m of this.lamps) (m.material as THREE.MeshBasicMaterial).color.set(m.userData.id === this.to ? '#ffb347' : '#9a9a96'); }
  private text(s: string) { if (s === this.shown) return; this.shown = s; const g = this.panel.getContext('2d')!; g.fillStyle = '#0c0f10'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#ffb347'; g.font = "700 46px 'Familjen Grotesk Variable', monospace"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 64, 35); this.face.needsUpdate = true; }
  private cover(a: number, b: number) { this.covers.forEach((m, i) => { const y = i ? b : a; m.position.y = y; m.visible = Math.abs(y) < 4.4; }); }
  /** Every frame. `turn` is how far the cabin itself turned (nobody inside can tell), `look` where the eyes drift, `done` the floor just reached. */
  ride(dt: number): { x: number; y: number; z: number; turn: number; look: number; done: Stop | null } {
    this.s += dt; const was = this.yaw; let done: Stop | null = null, look = this.yaw, shake = 0; this.speed = 0; const doors = (k: number) => { const e = ease(Math.min(1, Math.max(0, k))) * 0.585; this.inner.forEach((m, i) => { m.position.x = (i ? 1 : -1) * e; }); };
    if (this.phase === 'shut') { const k = 1 - this.s / SHUT; this.slide(this.from, k); doors(k); if (this.s >= SHUT) { this.phase = 'ride'; this.s = 0; this.act.depart(this.from); this.dock({ ...this.outer, sill: [this.outer.sill[0], this.y, this.outer.sill[2]] }); } }
    else if (this.phase === 'ride' && this.to) {
      const y0 = this.doors[this.from].sill[1], y1 = this.doors[this.to].sill[1], k = Math.min(1, this.s / this.T), e = ease(k), y = y0 + (y1 - y0) * e, far = Math.abs(y1 - y0) > 11; this.speed = (Math.abs(y1 - y0) * 6 * k * (1 - k)) / this.T; shake = Math.min(1, this.speed / 5); this.y = y; this.cab.position.y = y; if (far) this.cover(y0 - y, y1 - y); else { const m = ((((y0 - y) % 3.1) + 3.1) % 3.1) - 1.55; this.cover(m * 0.35, m * 0.35); }
      const n = y < this.doors.gallery.sill[1] - 2.3 ? 'P' : y < this.doors.office.sill[1] - 6 && !far ? '1' : String(Math.max(1, Math.min(14, Math.round(14 + (y - this.doors.home.sill[1]) / (y > this.doors.office.sill[1] ? 3.1 : 4.15))))); this.text(`${y1 > y0 ? '▲' : '▼'} ${n}`); look = this.yaw + (far && k < 0.86 ? Math.PI * 0.9 : 0);
      if (k >= 1) { this.phase = 'open'; this.s = 0; this.dock(this.doors[this.to]); this.cover(0, 0); this.text(PLATE[this.to][0]); this.act.appear(this.to); this.act.sound('ding'); }
    } else if (this.phase === 'open' && this.to) { const k = this.s / SHUT; this.slide(this.to, k); doors(k); if (this.s >= SHUT) { done = this.to; this.phase = 'off'; this.closing.push({ id: done, k: 1.8 }); } }
    const turn = turnTo(was, this.yaw); if (this.phase !== 'ride') look = this.yaw; if (this.phase === 'wait') look = NaN; const c = Math.cos(this.yaw), s = Math.sin(this.yaw), back = 1.12, p = this.cab.position; return { x: p.x - s * back, y: this.y + Math.sin(this.s * 39) * 0.0022 * shake, z: p.z + c * back, turn, look, done };
  }
  /** Doors that close behind the visitor. */
  update(dt: number) { for (const q of this.closing) { q.k -= dt / SHUT; this.slide(q.id, Math.min(1, q.k)); if (q.k <= 0 && this.phase === 'off') this.cab.visible = false; } this.closing = this.closing.filter((q) => q.k > 0); }
  get chosen() { return !this.box.hidden; }
}
