import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { blob } from './bike';
import { Builder } from './facades';
import { bar } from './landmarks';
import { dressed } from './people';
import { env } from './sky';

const SKIN = ['#e0b092', '#c98f6c', '#edc4a8', '#a8704e', '#dba685', '#e6b99b'], HAIR = ['#3a2a20', '#1d1a18', '#a9803f', '#241d1a', '#6b3a22', '#c9a15a'], LEG = ['#2f3f57', '#26282a', '#6b5a48', '#24303d', '#3c3f44', '#7a2f3a'], SHOE = ['#efece6', '#4b3326', '#26282a', '#efece6', '#26282a', '#b5493a'];
export const CLOTH = ['#c8503c', '#3f6c8f', '#e8e2d4', '#5d7f5e', '#2f3b4a', '#d9a441', '#8d5a78', '#9fb4bf', '#b9845a', '#f0c9b8', '#1f8f86', '#7a2f3a'];
/** Someone standing, feet at y = 0, looking towards -z. Arms, forearms and legs carry a number, so that the graphics card can move them. */
function stander(v: number) {
  const b = new Builder(), limb: number[] = [], part = (k: number, f: () => void) => { const from = b.pos.length / 3; f(); for (let i = from; i < b.pos.length / 3; i++) limb.push(k); }, skin = SKIN[v], hair = HAIR[v], leg = LEG[v], W = '#ffffff', long = v % 2 === 0, skirt = v === 2;
  part(0, () => {
    blob(b, 0, 0.98, 0, 0.165, 0.12, 0.115, leg, 14, 9); bar(b, [0, 0.98, 0], [0, 1.2, 0], 0.135, W, 14, 0.142); bar(b, [0, 1.2, 0], [0, 1.4, 0], 0.142, W, 14, 0.125); blob(b, 0, 1.4, 0, 0.19, 0.075, 0.1, W, 14, 8); bar(b, [0, 1.42, 0], [0, 1.54, -0.015], 0.05, skin, 10);
    blob(b, 0, 1.635, -0.02, 0.077, 0.108, 0.092, skin, 14, 10); blob(b, 0, 1.625, -0.112, 0.014, 0.02, 0.017, skin, 7, 5); blob(b, 0, 1.672, 0.008, 0.09, 0.09, 0.098, hair, 14, 9); if (long) blob(b, 0, 1.55, 0.06, 0.085, 0.14, 0.05, hair, 12, 8); for (const s of [-1, 1]) blob(b, s * 0.03, 1.645, -0.103, 0.009, 0.007, 0.006, '#26201c', 6, 4); bar(b, [-0.02, 1.585, -0.103], [0.02, 1.585, -0.103], 0.005, '#a04a42', 5);
    if (skirt) bar(b, [0, 0.98, 0], [0, 0.62, 0], 0.15, leg, 16, 0.23);
  });
  for (const s of [-1, 1]) {
    part(s < 0 ? 1 : 2, () => { bar(b, [s * 0.185, 1.4, 0], [s * 0.22, 1.13, 0.01], 0.052, W, 10, 0.043); blob(b, s * 0.22, 1.13, 0.01, 0.044, 0.044, 0.044, W, 8, 6); });
    part(s < 0 ? 5 : 6, () => { bar(b, [s * 0.22, 1.13, 0.01], [s * 0.23, 0.89, -0.03], 0.04, v % 3 ? W : skin, 9, 0.03); blob(b, s * 0.23, 0.85, -0.035, 0.028, 0.05, 0.034, skin, 8, 6); });
    part(s < 0 ? 3 : 4, () => { bar(b, [s * 0.085, 0.95, 0], [s * 0.095, 0.5, -0.01], 0.082, skirt ? skin : leg, 11, 0.056); bar(b, [s * 0.095, 0.5, -0.01], [s * 0.1, 0.08, 0.01], 0.056, skirt ? skin : leg, 10, 0.04); blob(b, s * 0.1, 0.045, -0.045, 0.045, 0.042, 0.12, SHOE[v], 10, 6); });
  }
  const g = toCreasedNormals(b.geometry(), 1.1); g.setAttribute('limb', new THREE.Float32BufferAttribute(limb, 1)); return g;
}
const kinds: THREE.BufferGeometry[] = [], kind = (v: number) => (kinds[v] ??= stander(v));

/** What somebody does: stand and chat, dance, dance with hands up, clap, or play an instrument. */
export const DO = { stand: 0, dance: 1, cheer: 2, clap: 3, guitar: 4, sing: 5, drum: 6, keys: 7 } as const;
export interface Body { x: number; y: number; z: number; h: number; v?: number; does?: number; cloth?: string }
export class Crowd {
  readonly group = new THREE.Group(); readonly beat = { value: 0 }; readonly go = { value: 1 }; private meshes: THREE.InstancedMesh[] = [];
  constructor(list: Body[], fill = 0.2, shadow = false) {
    const m = dressed(fill), was = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { was.call(m, s, r); Object.assign(s.uniforms, { uBeat: this.beat, uGo: this.go, uClock: env.time });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute float limb; attribute vec3 mood; uniform float uBeat, uGo, uClock;
mat3 rx(float a){ float s = sin(a), c = cos(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 rz(float a){ float s = sin(a), c = cos(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
mat3 ry(float a){ float s = sin(a), c = cos(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
void act(inout vec3 p, inout vec3 n){
  float d = mood.y, ph = mood.x * 6.283, on = d < .5 ? 0. : uGo, b = uBeat * 3.14159, slow = uClock * .9 + ph, side = limb == 1. || limb == 5. || limb == 3. ? -1. : 1., arm = step(.5, limb) * (1. - step(2.5, limb)) + step(4.5, limb), fore = step(4.5, limb), leg = step(2.5, limb) * (1. - step(4.5, limb)), hop = abs(sin(b + ph * .06)), sway = sin(b * .5 + ph);
  float out_ = .12, fwd = 0., bend = .25, k = side * .5 + .5;
  if (d < .5) { out_ = .1 + .03 * sin(slow); bend = mix(.3, 1.5, step(.5, fract(mood.z * 7.))) ; fwd = .1 * sin(slow * .7); if (side > 0. && mood.z > .5) { fwd = .75 + .12 * sin(slow * 1.7); bend = 1.5; } }
  else if (d < 1.5) { fwd = mix(.1, .55 + .4 * sin(b + side * 1.5 + ph), on); out_ = .25 + .2 * on * sin(b * .5 + ph); bend = mix(.3, 1.5 + .35 * sin(b + side), on); }
  else if (d < 2.5) { fwd = mix(.2, 2.75 + .2 * sin(b + ph * .1), on); out_ = .18 + .16 * on * sway * side; bend = mix(.3, .35 + .25 * hop, on); }
  else if (d < 3.5) { fwd = mix(.2, 1.15, on); out_ = mix(.1, -.12 + .3 * hop, on); bend = mix(.3, 1.0, on); }
  else if (d < 4.5) { fwd = side > 0. ? .35 + .22 * on * sin(b * 2.) : .75; out_ = side > 0. ? .25 : .5; bend = side > 0. ? 1.5 : 1.1; }
  else if (d < 5.5) { fwd = side > 0. ? 1.05 : .4 + .9 * on * max(0., sway); out_ = side > 0. ? -.1 : .35 + .3 * on * sway; bend = side > 0. ? 2.05 : .7; }
  else if (d < 6.5) { fwd = .75 + .5 * on * abs(sin(b * (side > 0. ? 2. : 1.) + side)); out_ = .15; bend = 1.05 + .4 * on * sin(b * 2. + side); }
  else { fwd = .85; out_ = .05 + .08 * sin(b * .5 + side); bend = .85 + .1 * on * sin(b * 2. + side * 1.5); }
  if (fore > .5) { vec3 e = vec3(side * .22, 1.13, .01); mat3 r = rx(bend); p = e + r * (p - e); n = r * n; }
  if (arm > .5) { vec3 e = vec3(side * .185, 1.4, 0.); mat3 r = rz(side * out_) * rx(fwd); p = e + r * (p - e); n = r * n; }
  float live = d > .5 && d < 4. ? on : on * .35;
  if (leg > .5) { vec3 e = vec3(side * .085, .95, 0.); mat3 r = rx(live * .16 * max(0., sin(b + side * 1.57 + ph * .2))) * rz(-live * .05 * sway); p = e + r * (p - e); n = r * n; }
  float w = smoothstep(.1, 1., p.y); p.x += (live * .055 * sway + .012 * sin(slow * .6)) * w; p.y += live * (.045 * hop * (d > 1.5 && d < 2.5 ? 1.6 : 1.) - .03) * smoothstep(.0, .3, p.y); mat3 r = ry((live * .22 * sin(b * .5 + ph + .8) + .05 * sin(slow * .5)) * smoothstep(.8, 1.5, p.y)); p = r * p; n = r * n;
}`).replace('#include <beginnormal_vertex>', 'vec3 actP = position, objectNormal = normal; act(actP, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = actP;'); };
    m.customProgramCacheKey = () => `crowd${fill}`;
    const by: Body[][] = [[], [], [], [], [], []]; list.forEach((q, i) => by[q.v ?? i % 6].push(q)); const M = new THREE.Matrix4(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), q4 = new THREE.Quaternion(); let id = 0;
    by.forEach((l, v) => { if (!l.length) return; const g = kind(v).clone(), mood = new Float32Array(l.length * 3), q = new THREE.InstancedMesh(g, m, l.length); l.forEach((p, i) => { const r = Math.abs(Math.sin(++id * 91.7) * 4375.85) % 1, s = 0.95 + r * 0.09; mood.set([r, p.does ?? 0, (r * 13.7) % 1], i * 3); q.setMatrixAt(i, M.compose(new THREE.Vector3(p.x, p.y, p.z), q4.setFromAxisAngle(up, -p.h), new THREE.Vector3(s, s, s))); q.setColorAt(i, c.set(p.cloth ?? CLOTH[Math.floor(r * 997) % CLOTH.length])); }); g.setAttribute('mood', new THREE.InstancedBufferAttribute(mood, 3)); q.castShadow = q.receiveShadow = shadow; q.frustumCulled = false; this.meshes.push(q); this.group.add(q); });
  }
}
