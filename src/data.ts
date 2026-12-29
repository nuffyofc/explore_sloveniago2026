export interface Way { k: number; w: number; i: number[]; n?: number; o?: 1 | -1; b?: 1; d?: 1; z?: 1; r?: 1 }
/** Decimetres. b, t: foot (0.6 m under the lowest corner) and eave. l: full floors up to the eave. s: roof, 0 flat, 1 gable, 2 hip, 3 shed, missing = not known; q: its rectangle, first side along the ridge (shed: the low side), y: ridge.
 *  u: more roofs of L- and T-shaped houses, [4 corners, ridge, shape], same eave. fw: which walls of p have shop windows (wall i starts at corner i). */
export interface Building { k: number; b: number; t: number; r: string; w: string; p: number[]; q?: number[]; y?: number; h?: number[][]; n?: string; f?: 1; c?: number; o?: 1; l?: number; s?: number; u?: number[][]; fw?: number[] }
export interface Area { k: string; p: number[]; h: number[][] }
export interface Stop { x: number; z: number; n: string; s: number; l: [string, string][]; lat: number; lon: number }
export interface Place {
  id: string; cat: 'sight' | 'business' | 'stop' | 'road'; name: string; x: number; z: number; lat: number; lon: number;
  hours?: string; src?: 'official' | 'osm'; link?: string; sl: string; it: string; en: string; lines?: [string, string][]; view?: [number, number];
}
interface CityFile {
  base: number; step: number; chunk: number; x0: number; z0: number; nx: number; nz: number; kinds: string[]; names: string[];
  nodes: number[]; taxi: number[]; ways: Way[]; buildings: Building[]; areas: Area[]; stops: Stop[]; border: number[][]; colours: Record<string, string>;
  props: Record<'cars' | 'bays' | 'lamps' | 'bench' | 'waste_basket' | 'bicycle_parking' | 'bicycle_rental' | 'fountain' | 'recycling', number[]>; walls: { p: number[]; h: number }[];
}
export type City = CityFile & { heights: Int16Array; trees: Uint16Array; places: Place[]; cols: number; rows: number };

const url = (f: string) => `${import.meta.env.BASE_URL}data/${f}`;
async function get(f: string) {
  const r = await fetch(url(f));
  if (!r.ok) throw new Error(`${f}: ${r.status}`);
  return r;
}

export async function loadCity(progress: (share: number) => void): Promise<City> {
  let done = 0;
  const step = <T>(p: Promise<T>) => p.then((v) => { progress(++done / 4); return v; });
  const [c, h, t, places] = await Promise.all([
    step(get('city.json').then((r) => r.json() as Promise<CityFile>)),
    step(get('heights.bin').then((r) => r.arrayBuffer())),
    step(get('trees.bin').then((r) => r.arrayBuffer())),
    step(get('places.json').then((r) => r.json() as Promise<Place[]>)),
  ]);
  return makeCity(c, h, t, places);
}

/** Long stretches of street get stopping points in between, so the taxi can halt within about 12 m of any spot on a road. */
function addStops(c: CityFile) {
  const ok = new Set(c.taxi), made = new Map<string, number[]>();
  for (const w of c.ways) {
    if (!w.d || w.b) continue; const out = [w.i[0]];
    for (let s = 1; s < w.i.length; s++) {
      const a = w.i[s - 1], b = w.i[s], ax = c.nodes[a * 2], az = c.nodes[a * 2 + 1], ex = c.nodes[b * 2] - ax, ez = c.nodes[b * 2 + 1] - az, n = Math.floor(Math.hypot(ex, ez) / 250), key = a < b ? `${a},${b}` : `${b},${a}`;
      if (n > 0 && ok.has(a) && ok.has(b)) {
        let l = made.get(key);
        if (!l) { l = []; for (let k = 1; k <= n; k++) { const id = c.nodes.length / 2, t = a < b ? k / (n + 1) : 1 - k / (n + 1); c.nodes.push(ax + ex * t, az + ez * t); c.taxi.push(id); l.push(id); } made.set(key, l); }
        out.push(...(a < b ? l : [...l].reverse()));
      }
      out.push(b);
    }
    w.i = out;
  }
}

/** The file leaves out what follows from the rest: the common wall colour, and roof rectangles that are the outline itself (s = shape + 10 × (1 + first corner, + 4 when it runs the other way)). */
function unpack(b: Building) {
  b.w ??= '#efe6d6'; if (!b.s || b.s < 10) return;
  const k = Math.floor(b.s / 10) - 1, o = [0, 1, 2, 3].map((i) => ((k > 3 ? 3 - i : i) + 4) % 4); b.s %= 10; b.q = [0, 1, 2, 3].flatMap((i) => { const j = o[(i + k) % 4] * 2; return [b.p[j], b.p[j + 1]]; });
}

export function makeCity(c: CityFile, h: ArrayBuffer, t: ArrayBuffer, places: Place[]): City {
  addStops(c); c.buildings.forEach(unpack);
  const cols = (c.nx * c.chunk) / c.step + 1, rows = (c.nz * c.chunk) / c.step + 1;
  const stops: Place[] = c.stops.filter((s) => s.n).map((s, i) => ({
    id: `stop-${i}`, cat: 'stop', name: s.n, x: s.x / 10, z: s.z / 10, lat: s.lat, lon: s.lon, lines: s.l, sl: '', it: '', en: '',
  }));
  return { ...c, heights: new Int16Array(h), trees: new Uint16Array(t), places: [...places, ...stops], cols, rows };
}
export const photoUrl = (i: number, j: number) => url(`g/${i}_${j}.jpg`);
export const mapUrl = () => url('map.jpg');
