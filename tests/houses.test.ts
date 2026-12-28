import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { addBuilding } from '../src/buildings';
import { dress } from '../src/cities';
import { makeCity } from '../src/data';
import { Builder } from '../src/facades';
import { fine } from '../src/habsburg';
import { World } from '../src/world';

const raw = (f: string) => { const b = readFileSync(`public/data/${f}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const json = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'));
const city = makeCity(json('city.json'), raw('heights.bin'), raw('trees.bin'), json('places.json')); const w = new World(city); dress(city);

for (const on of [true, false]) it(`every house can be drawn, ${on ? 'desktop' : 'phone'} detail`, () => {
  fine.on = on; const bad: string[] = []; let floats = 0;
  city.buildings.forEach((b, i) => { const out = new Builder(); try { addBuilding(out, b); const p = out.geometry().getAttribute('position').array as Float32Array; floats += p.length; for (let k = 0; k < p.length; k++) if (!Number.isFinite(p[k])) { bad.push(`${i} NaN`); break; } } catch (e) { bad.push(`${i} ${(e as Error).stack!.split('\n').slice(0, 2).join(' ')}`); } });
  console.log(city.buildings.length, 'houses,', Math.round(floats / 9), 'triangles', bad.length, 'bad'); expect(bad.slice(0, 5)).toEqual([]);
}, 120000);

it('a round building gets a roof too', () => {
  const base = city.buildings.find((b) => b.c && b.k === 0)!, p: number[] = []; for (let i = 0; i < 24; i++) p.push(Math.round(Math.cos(i / 24 * 6.283) * 40), Math.round(Math.sin(i / 24 * 6.283) * 40)); expect(() => addBuilding(new Builder(), { ...base, p, h: undefined })).not.toThrow();
});

it('trains reach Šempeter through the hill', () => {
  const t = w.rail([-1003, 40], [-240, 2965], [], true); expect(t.length).toBeGreaterThan(2900); expect(t.y.every(Number.isFinite)).toBe(true);
  for (let i = 1; i < t.x.length; i++) expect(Math.abs(t.y[i] - t.y[i - 1])).toBeLessThan(0.4);
});
