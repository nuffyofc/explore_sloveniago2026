/** How many people are here now, and how many visits there were in all. A free public counter without accounts or cookies: it only gets "one more", never who or where.
 *  Here now = visitors who reported in the running or the last full minute; each open and visible page reports once a minute. */
const API = 'https://abacus.jasoncameron.dev', SPACE = 'w264a06ab630b1f', MINUTE = 60e3;
export interface Visits { now: number; total: number }
/** Only the published page counts; a copy at home just reads. */
const counts = () => location.hostname.endsWith('.github.io');
const ask = async (what: 'hit' | 'get', key: string) => { const r = await fetch(`${API}/${what}/${SPACE}/${key}`, { signal: AbortSignal.timeout(8000), referrerPolicy: 'no-referrer', cache: 'no-store' }); if (r.status === 404) return 0; if (!r.ok) throw new Error(String(r.status)); const v = ((await r.json()) as { value: unknown }).value; if (typeof v !== 'number') throw new Error('no number'); return v; };
export const minuteKey = (t: number) => `live-${Math.floor(t / MINUTE)}`;
/** Calls back with fresh numbers now and every minute. Without the service nothing is shown and nothing breaks. */
export function visits(show: (v: Visits) => void) {
  let total = 0, last = '', own = false;
  const once = async () => { if (own) return ask('get', 'visits'); let seen = false; try { seen = sessionStorage.getItem('counted') === '1'; } catch { /* private mode */ } const n = await ask(counts() && !seen ? 'hit' : 'get', 'visits'); own = true; try { sessionStorage.setItem('counted', '1'); } catch { /* private mode */ } return n; };
  const beat = async () => {
    if (document.hidden) return; const t = Date.now(), key = minuteKey(t); if (key === last) return; last = key;
    try { const [all, here, before] = await Promise.all([once(), ask(counts() ? 'hit' : 'get', key), ask('get', minuteKey(t - MINUTE))]); total = Math.max(total, all); show({ now: Math.max(1, here, before), total }); } catch { /* the counter is asleep: try again next minute */ }
  };
  void beat(); setInterval(() => void beat(), 10e3); document.addEventListener('visibilitychange', () => void beat());
}
