import * as THREE from 'three';
import { homeUniforms, ROOMS } from './materials';
import type { Key } from './i18n';

/** Light of every room in the apartment: on or off, how bright, and in which colour. */
export interface Lamp { on: boolean; color: string; power: number }
export const NAMES: Key[] = ['bedroom', 'office', 'kitchen', 'living', 'library', 'gym', 'bathroom', 'dining'];
/** From and to along the city side, then outwards. */
const BOX = [[-12, 2.2, -15.1, 0], [2.2, 13.3, -15.1, 0], [13.3, 27, -5.7, 0], [31.4, 47, -15.1, 0], [13.3, 19.8, -15.1, -9.7], [19.8, 29.9, -15.1, -9.7], [21, 29.9, -9.7, -5.7], [27, 31.4, -5.7, 0]];
const WARM = '#ffd9a8';
export class Lamps {
  rooms: Lamp[] = NAMES.map(() => ({ on: true, color: WARM, power: 1 })); fairy = true; private now = NAMES.map(() => new THREE.Vector3(1, 0.9, 0.75)); private c = new THREE.Color();
  constructor(o: number[], u: number[], n: number[]) {
    BOX.forEach((b, i) => homeUniforms.uRoom.value[i].set(b[0], b[1], b[2], b[3])); homeUniforms.uFrame.value.set(o[0], o[2], u[0] - o[0], u[2] - o[2]); homeUniforms.uOut.value.set(n[0] - o[0], n[2] - o[2]);
    try { const s = JSON.parse(localStorage.getItem('lamps') ?? 'null'); if (Array.isArray(s?.rooms) && s.rooms.length === ROOMS) { this.rooms = s.rooms.map((l: Partial<Lamp>) => ({ on: l.on !== false, color: /^#[0-9a-f]{6}$/i.test(l.color ?? '') ? l.color! : WARM, power: Math.max(0.1, Math.min(1.6, Number(l.power) || 1)) })); this.fairy = s.fairy !== false; } } catch { /* private mode */ }
  }
  save() { try { localStorage.setItem('lamps', JSON.stringify({ rooms: this.rooms, fairy: this.fairy })); } catch { /* private mode */ } }
  /** Room at a spot, or -1 on the balcony. */
  at(a: number, d: number) { let r = BOX.findIndex((b) => a >= b[0] && a < b[1] && d >= b[2] && d < b[3]); if (r < 0 && a > 29.8 && d > -15.1 && d < 0) r = 3; return r; }
  tone(i: number) { return this.now[i]; }
  update(dt: number) { const k = Math.min(1, dt * 5); this.rooms.forEach((l, i) => { this.c.set(l.color); const p = l.on ? l.power * 1.05 : 0.035, v = this.now[i]; v.x += (this.c.r * p + 0.02 - v.x) * k; v.y += (this.c.g * p + 0.02 - v.y) * k; v.z += (this.c.b * p + 0.025 - v.z) * k; homeUniforms.uTone.value[i].copy(v); }); }
}
