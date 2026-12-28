import * as THREE from 'three';
import { t } from './i18n';
import { el } from './ui';

export type Set2 = 'tv' | 'pc';
const W = 1280, H = 720;
/** What to load for something typed into the address line: a video, a channel, a page, or a search. note = that site only opens in a window of its own. */
export function resolve(q: string, host: string, origin: string): { src: string; page: string; note?: boolean; tube?: boolean } {
  q = q.trim(); const search = (s: string) => ({ src: `https://www.google.com/search?igu=1&q=${encodeURIComponent(s)}`, page: `https://www.google.com/search?q=${encodeURIComponent(s)}` });
  let u: URL | null = null; try { if (/^https?:\/\//i.test(q)) u = new URL(q); else if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(q)) u = new URL(`https://${q}`); } catch { /* a search then */ } if (!u) return search(q); if (u.protocol === 'http:') u.protocol = 'https:';
  const h = u.hostname.replace(/^(www|m|music)\./, ''), path = u.pathname.split('/').filter(Boolean), ok = (s?: string | null) => (s && /^[\w-]{6,64}$/.test(s) ? s : null), page = u.href;
  if (h === 'youtu.be' || h === 'youtube.com' || h === 'youtube-nocookie.com') { const id = ok(h === 'youtu.be' ? path[0] : u.searchParams.get('v') ?? (['embed', 'live', 'shorts', 'v'].includes(path[0]) ? path[1] : null)), list = ok(u.searchParams.get('list')); if (!id && !list) return { src: '', page, note: true }; const o = `autoplay=1&enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(origin)}${list ? `&list=${list}` : ''}`; return { src: `https://www.youtube-nocookie.com/embed/${id ?? 'videoseries'}?${o}`, page, tube: true }; }
  if (h === 'twitch.tv') { const p = `parent=${host}&autoplay=true&muted=false`; if (path[0] === 'videos' && /^\d+$/.test(path[1] ?? '')) return { src: `https://player.twitch.tv/?video=${path[1]}&${p}`, page }; if (path[0] && path[0] !== 'directory' && /^\w{3,25}$/.test(path[0])) return { src: `https://player.twitch.tv/?channel=${path[0]}&${p}`, page }; return { src: '', page, note: true }; }
  if (h === 'vimeo.com' && /^\d+$/.test(path[0] ?? '')) return { src: `https://player.vimeo.com/video/${path[0]}?autoplay=1`, page };
  if (h.startsWith('google.') && path.length === 0) return { src: 'https://www.google.com/webhp?igu=1', page }; if (h === 'google.com' && path[0] === 'search') return search(u.searchParams.get('q') ?? '');
  return { src: page, page };
}

/** The computer or the television: a real web page on its screen. Large while in use; afterwards it goes on playing on the set itself, in the room. */
export class Screen {
  readonly box = el('section', { class: 'tube', hidden: true }); big = false; on = false; private frame: HTMLIFrameElement | null = null; private view = el('div', { class: 'view' }); private line = el('input', { type: 'search', enterkeyhint: 'go', spellcheck: 'false' }); private page = ''; /** The same search elsewhere, for when Google asks for a robot check. */ private bing = el('button', { hidden: true, onclick: () => { const s = new URL(this.page).searchParams.get('q'); if (s) this.go(`https://www.bing.com/search?q=${encodeURIComponent(s)}`); } }, 'Bing'); private tube = false; private loud = -1; private wait = 0;
  constructor(private kind: Set2, root: HTMLElement, private done: () => void) { this.box.dataset.kind = kind; this.box.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); }); root.append(this.box); addEventListener('blur', () => setTimeout(() => { if (!this.big && this.frame && document.activeElement === this.frame) { this.frame.blur(); window.focus(); } })); } // a page playing in the background must not take the keyboard
  open() {
    this.line.setAttribute('placeholder', t('webLine')); this.line.setAttribute('aria-label', t('webLine')); this.box.setAttribute('aria-label', t(this.kind === 'pc' ? 'computer' : 'tvTitle'));
    const b = (s: string, f: () => void, cls = '') => el('button', { onclick: f, class: cls }, s), form = el('form', { onsubmit: (e: Event) => { e.preventDefault(); if (this.line.value.trim()) this.go(this.line.value); } }, this.line, b(t('webGo'), () => {}, 'taxi'));
    const old = this.box.querySelectorAll('header, footer'); old.forEach((n) => n.remove());
    this.box.prepend(el('header', {}, b(t('webStart'), () => this.home()), form, el('button', { class: 'icon', 'aria-label': t('keepPlaying'), title: t('keepPlaying'), onclick: () => this.shrink() }, '✕')));
    this.box.append(el('footer', {}, b(t('turnOff'), () => this.off()), b(t('ownWindow'), () => { if (this.page) window.open(this.page, '_blank', 'noopener'); }), b(t('fullScreen'), () => void this.frame?.requestFullscreen().catch(() => {}), this.kind), this.bing));
    if (!this.view.isConnected) this.box.querySelector('header')!.after(this.view); if (!this.on) this.home();
    this.on = this.big = true; this.box.hidden = false; this.box.classList.add('big'); this.view.style.transform = ''; this.view.style.visibility = ''; this.volume(1);
  }
  private home(note = '', q = '') {
    this.stop(); const tile = (name: string, c: string, f: () => void) => el('button', { onclick: f }, el('i', { style: `background:${c}` }), name), pick = (name: string, id: string) => el('button', { onclick: () => this.go(`https://youtu.be/${id}`) }, name);
    const ask = (site: 'YouTube' | 'Twitch', url: string) => this.home(t(site === 'YouTube' ? 'askYoutube' : 'askTwitch'), url);
    this.page = q; this.line.value = ''; this.view.replaceChildren(el('div', { class: 'start' }, el('div', { class: 'webtiles' }, tile('Google', '#4285f4', () => this.go('https://www.google.com')), tile('YouTube', '#f03', () => ask('YouTube', 'https://www.youtube.com/')), tile('Twitch', '#9146ff', () => ask('Twitch', 'https://www.twitch.tv/directory')), tile('Famelack TV', '#e8a13a', () => this.go('https://famelack.com/'))), note ? el('p', {}, note) : null, note && q ? el('button', { class: 'taxi', onclick: () => window.open(q, '_blank', 'noopener') }, t('ownWindow')) : null, el('p', { class: 'picks2' }, pick('Synthwave', '4xDzrJKXOOY'), pick(t('calm'), '1ZYbU82GVz4'), pick('Costa Rica 4K', 'LXb3EKWsInQ'), pick('Big Buck Bunny', 'aqz-KE-bpKQ'), pick(t('fireplace'), 'L_LUpnjgPso'))));
    if (note) this.line.focus();
  }
  go(q: string) {
    if (/^@?\w{3,25}$/.test(q.trim()) && this.page.includes('twitch.tv')) q = `https://www.twitch.tv/${q.trim().replace('@', '')}`;
    const r = resolve(q, location.hostname, location.origin); if (r.note) { this.home(t(r.page.includes('twitch') ? 'askTwitch' : 'askYoutube'), r.page); return; } this.stop(); this.page = r.page; this.tube = !!r.tube; this.line.value = r.page; this.loud = -1;
    this.frame = el('iframe', { src: r.src, title: r.page, allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', referrerpolicy: 'strict-origin-when-cross-origin', sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation' }); this.view.replaceChildren(this.frame); this.bing.hidden = !r.page.startsWith('https://www.google.com/search?');
  }
  private stop() { this.bing.hidden = true; this.frame?.remove(); this.frame = null; this.tube = false; }
  shrink() { if (!this.big) return; (document.activeElement as HTMLElement | null)?.blur(); this.big = false; this.box.classList.remove('big'); if (!this.frame) this.off(); this.done(); }
  off() { this.stop(); this.view.replaceChildren(); this.on = this.big = false; this.box.hidden = true; this.box.classList.remove('big'); this.done(); }
  /** 0 to 1. Only YouTube lets the room set its volume. */
  volume(v: number) { if (!this.tube || !this.frame) return; const k = Math.round(v * 100); if (Math.abs(k - this.loud) < 2 && this.wait > 0) return; this.loud = k; this.wait = 1; const w = this.frame.contentWindow; w?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*'); w?.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [k] }), '*'); }
  /** Lays the page over the four corners of the set, seen from the camera. */
  place(dt: number, corners: number[][], cam: THREE.PerspectiveCamera, sees: boolean) {
    this.wait -= dt; if (!this.on || this.big) return; const p = corners.map((c) => V.set(c[0], c[1], c[2]).project(cam) && [(V.x * 0.5 + 0.5) * innerWidth, (-V.y * 0.5 + 0.5) * innerHeight, V.z]); let area = 0; for (let i = 0; i < 4; i++) { const a = p[i], b = p[(i + 1) % 4]; area += a[0] * b[1] - b[0] * a[1]; }
    const ok = sees && p.every((c) => c[2] < 1) && area > 60; this.view.style.visibility = ok ? '' : 'hidden'; if (ok) this.view.style.transform = `matrix3d(${quad(p).join(',')})`;
  }
}
/** Is a point of the window on the set? */
export function hits(corners: number[][], cam: THREE.Camera, x: number, y: number) { const p = corners.map((c) => V.set(c[0], c[1], c[2]).project(cam) && [(V.x * 0.5 + 0.5) * innerWidth, (-V.y * 0.5 + 0.5) * innerHeight, V.z]); if (p.some((c) => c[2] >= 1)) return false; let s = 0; for (let i = 0; i < 4; i++) { const a = p[i], b = p[(i + 1) % 4], k = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (k <= 0) s++; } return s === 0; }
const V = new THREE.Vector3();
/** CSS matrix that takes the page's rectangle to four points: top left, top right, bottom right, bottom left. */
export function quad(p: number[][], w = W, h = H) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, den = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den;
  return [(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].map((v) => (Math.abs(v) < 1e-10 ? 0 : v));
}
