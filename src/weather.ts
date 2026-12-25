import type { Weather } from './sky';

type Mood = [clouds: number, rain: number, fog: number, wind: number];
const MOODS: Record<string, { is: Mood; next: string[] }> = {
  clear: { is: [0.12, 0, 0, 0.15], next: ['fair', 'fair', 'breezy'] },
  fair: { is: [0.38, 0, 0, 0.25], next: ['clear', 'cloudy', 'breezy'] },
  breezy: { is: [0.45, 0, 0, 0.62], next: ['fair', 'cloudy', 'bora'] },
  bora: { is: [0.2, 0, 0, 0.95], next: ['breezy', 'clear'] }, // the strong dry wind of these valleys
  cloudy: { is: [0.78, 0, 0.06, 0.35], next: ['drizzle', 'fair', 'storm'] },
  drizzle: { is: [0.85, 0.25, 0.14, 0.3], next: ['cloudy', 'storm', 'mist'] },
  storm: { is: [1, 0.85, 0.12, 0.85], next: ['drizzle', 'cloudy'] },
  mist: { is: [0.55, 0, 0.4, 0.05], next: ['fair', 'cloudy'] },
};

/** Weather that moves on by itself, always through a likely next state and never in a jump. */
export class Climate {
  private mood = 'fair'; private left = 70;
  update(dt: number, w: Weather) {
    if ((this.left -= dt) < 0) { const n = MOODS[this.mood].next; this.mood = n[Math.floor(Math.random() * n.length)]; this.left = 80 + Math.random() * 110; }
    const m = MOODS[this.mood].is, k = 1 - Math.exp(-dt / 16); w.clouds += (m[0] - w.clouds) * k; w.rain += (m[1] - w.rain) * k; if (w.rain < 0.01) w.rain = 0; w.fog += (m[2] - w.fog) * k; w.wind += (m[3] - w.wind) * k;
  }
}

/** What it is like in the real city at this moment. */
export async function realWeather(): Promise<Pick<Weather, 'clouds' | 'rain' | 'fog' | 'wind'>> {
  const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=45.96&longitude=13.65&current=cloud_cover,precipitation,visibility,wind_speed_10m'); if (!r.ok) throw new Error(String(r.status));
  const c = (await r.json()).current as { cloud_cover: number; precipitation: number; visibility: number; wind_speed_10m: number };
  return { clouds: c.cloud_cover / 100, rain: Math.min(1, c.precipitation / 4), fog: c.visibility < 6000 ? Math.min(0.9, 0.12 + (6000 - c.visibility) / 6500) : 0, wind: Math.min(1, c.wind_speed_10m / 60) };
}
