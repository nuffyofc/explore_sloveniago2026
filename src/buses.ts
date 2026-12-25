import type { Place } from './data';
import { localNow } from './hours';

const API = 'https://api.beta.brezavta.si';
let table: Promise<(string | 0)[]> | null = null;
const stopIds = () => (table ??= fetch(`${import.meta.env.BASE_URL}data/bus.json`).then((r) => r.json()));

export interface Departure { time: string; line: string; to: string }
/** The next few buses today. null when this stop is not in the open timetable (mostly the Italian side). */
export async function departures(p: Place): Promise<Departure[] | null> {
  const id = (await stopIds())[+p.id.slice(5)]; if (!id) return null;
  const r = await fetch(`${API}/stops/${id}/arrivals`); if (!r.ok) throw new Error(String(r.status));
  const now = localNow().minute * 60, seen = new Set<string>(), out: Departure[] = [];
  for (const a of ((await r.json()) as { departure_realtime: number; route_short_name: string; trip_headsign: string; pickup: boolean }[]).sort((x, y) => x.departure_realtime - y.departure_realtime)) {
    if (a.departure_realtime < now || !a.pickup || out.length > 5) continue;
    const m = Math.floor(a.departure_realtime / 60), d = { time: `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, line: a.route_short_name, to: a.trip_headsign.split(' - ').at(-1)! }, k = d.time + d.line; if (!seen.has(k)) { seen.add(k); out.push(d); }
  }
  return out;
}
