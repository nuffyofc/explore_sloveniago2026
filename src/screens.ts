import * as THREE from 'three';
import { t, type Key } from './i18n';
import { el } from './ui';

export type Set2 = 'tv' | 'pc';
/** Players that listen to messages from the page around them. */
export type Talk = 'youtube' | 'twitch' | 'vimeo';
const W = 1280, H = 720;
/** YouTube results that open and play inside the frame. */
export const videos = (q: string) => `https://www.bing.com/videos/search?q=${encodeURIComponent(q)}&qft=+filterui:msite-youtube.com`;
export const MUSIC: [string, string][] = [['Synthwave', '4xDzrJKXOOY'], ['calm', '1ZYbU82GVz4'], ['fireplace', 'L_LUpnjgPso']];
const CHANNELS = ['lofigirl', 'relaxbeats', 'bobross', 'rifftrax', 'chess', 'monstercat', 'chillhopmusic', 'nasa', 'nasaspaceflight', 'redbull', 'gamesdonequick', 'critcalrole', 'eslcs', 'food'];
/** Twitch sends a picture of a channel only while it is on the air, otherwise it points to another file. */
const live = async (c: string) => { try { const r = await fetch(`https://static-cdn.jtvnw.net/previews-ttv/live_user_${c}-80x45.jpg`, { signal: AbortSignal.timeout(6000) }); return r.ok && !r.redirected; } catch { return false; } };
const store = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
type Seen = [name: string, page: string];
/** What to load for something typed into the address line: a video, a channel, a page, or a search. note = that site only opens in a window of its own. */
export function resolve(q: string, host: string, origin: string): { src: string; page: string; note?: boolean; talk?: Talk } {
  q = q.trim(); const search = (s: string) => { const page = `https://www.bing.com/search?q=${encodeURIComponent(s)}`; return { src: page, page }; }; // Google asks people inside a frame to prove they are not a robot, Bing does not
 
  let u: URL | null = null; try { if (/^https?:\/\//i.test(q)) u = new URL(q); else if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(q)) u = new URL(`https://${q}`); } catch { /* a search then */ } if (!u) return search(q); if (u.protocol === 'http:') u.protocol = 'https:';
  const h = u.hostname.replace(/^(www|m|music)\./, ''), path = u.pathname.split('/').filter(Boolean), ok = (s?: string | null) => (s && /^[\w-]{6,64}$/.test(s) ? s : null), page = u.href;
  if (h === 'youtu.be' || h === 'youtube.com' || h === 'youtube-nocookie.com') { const id = ok(h === 'youtu.be' ? path[0] : u.searchParams.get('v') ?? (['embed', 'live', 'shorts', 'v'].includes(path[0]) ? path[1] : null)), list = ok(u.searchParams.get('list')); if (!id && !list) return { src: '', page, note: true }; const o = `autoplay=1&enablejsapi=1&playsinline=1&rel=0&origin=${encodeURIComponent(origin)}${list ? `&list=${list}` : ''}`; return { src: `https://www.youtube.com/embed/${id ?? 'videoseries'}?${o}`, page, talk: 'youtube' }; }
  if (h === 'twitch.tv') { const p = `parent=${host}&autoplay=true&muted=false`; if (path[0] === 'videos' && /^\d+$/.test(path[1] ?? '')) return { src: `https://player.twitch.tv/?video=${path[1]}&${p}`, page, talk: 'twitch' }; if (path[0] && path[0] !== 'directory' && /^\w{3,25}$/.test(path[0])) return { src: `https://player.twitch.tv/?channel=${path[0]}&${p}`, page, talk: 'twitch' }; return { src: '', page, note: true }; }
  if (h === 'vimeo.com' && /^\d+$/.test(path[0] ?? '')) return { src: `https://player.vimeo.com/video/${path[0]}?autoplay=1`, page, talk: 'vimeo' };
  if (h.startsWith('google.') && path.length === 0) return { src: 'https://www.google.com/webhp?igu=1', page }; if (h === 'google.com' && path[0] === 'search') return search(u.searchParams.get('q') ?? '');
  return { src: page, page };
}

/** The computer or the television: a real web page on its screen. Large while in use; afterwards it goes on playing on the set itself, in the room. */
export class Screen {
  readonly box = el('section', { class: 'tube', hidden: true }); big = false; on = false; level = Number(store.get('tvLevel') ?? 0.8); private frame: HTMLIFrameElement | null = null; private view = el('div', { class: 'view' }); private line = el('input', { type: 'search', enterkeyhint: 'go', spellcheck: 'false' }); private page = ''; private talk: Talk | null = null; private loud = -1; private room = 1; private wait = 0;
  private tip = el('p', { class: 'tip', role: 'status', hidden: true }); private started = false; private patience = 0; title = '';
  constructor(private kind: Set2, root: HTMLElement, private done: () => void) {
    this.box.dataset.kind = kind; this.box.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); }); root.append(this.box); addEventListener('blur', () => setTimeout(() => { if (!this.big && this.frame && document.activeElement === this.frame) { this.frame.blur(); window.focus(); } })); // a page playing in the background must not take the keyboard
    addEventListener('message', (e) => { if (this.frame && e.source === this.frame.contentWindow) this.hearing(e.data); });
  }
  private build() {
    if (this.view.isConnected) return; this.line.setAttribute('placeholder', t('webLine')); this.line.setAttribute('aria-label', t('webLine')); this.box.setAttribute('aria-label', t(this.kind === 'pc' ? 'computer' : 'tvTitle'));
    const b = (s: string, f: () => void, cls = '') => el('button', { type: 'button', onclick: f, class: cls }, s), form = el('form', { onsubmit: (e: Event) => { e.preventDefault(); if (this.line.value.trim()) this.go(this.line.value); } }, this.line, el('button', { class: 'taxi' }, t('webGo')));
    const vol = el('input', { type: 'range', min: 0, max: 1, step: 0.05, 'aria-label': t('volume') }); vol.value = String(this.level); vol.addEventListener('input', () => this.turn(Number(vol.value)));
    this.box.append(el('header', {}, b(t('webStart'), () => this.home()), form, el('button', { class: 'icon', 'aria-label': t('keepPlaying'), title: t('keepPlaying'), onclick: () => this.shrink() }, '✕')), this.view, this.tip, el('footer', {}, b(t('turnOff'), () => this.off()), b(t('ownWindow'), () => { if (this.page) window.open(this.page, '_blank', 'noopener'); }), b(t('fullScreen'), () => void this.frame?.requestFullscreen().catch(() => {}), this.kind), el('label', { class: 'loud', title: t('volume') }, '🔊', vol)));
  }
  /** Loudness set by the visitor, on top of what distance and walls do. */
  turn(v: number) { this.level = v; store.set('tvLevel', String(v)); this.loud = -1; this.volume(this.room); }
  open(page?: 'youtube') { this.build(); if (page) this.youtube(); else if (!this.on) this.home(); this.on = this.big = true; this.box.hidden = false; this.box.classList.add('big'); this.view.style.transform = ''; this.view.style.visibility = ''; this.volume(1); if (this.talk === 'twitch') setTimeout(() => this.send({ eventName: 3, namespace: 'twitch-embed-player-proxy' }), 300); }
  /** Plays on the set in the room, without opening it. */
  start(q: string) { this.build(); if (!this.go(q)) return false; this.on = true; this.box.hidden = false; return true; }
  private tile(name: string, c: string, f: () => void) { return el('button', { onclick: f }, el('i', { style: `background:${c}` }), name); }
  private start_(...kids: (Node | null)[]) { this.stop(); this.line.value = ''; this.view.replaceChildren(el('div', { class: 'start' }, ...kids.filter((k) => k !== null))); }
  private seen(): Seen[] { try { const l = JSON.parse(store.get('seen') ?? '[]') as Seen[]; return Array.isArray(l) ? l.filter((x) => typeof x?.[0] === 'string' && typeof x[1] === 'string' && x[1].startsWith('https://')).slice(0, 6) : []; } catch { return []; } }
  private keep(name: string) { if (this.page) store.set('seen', JSON.stringify([[name.slice(0, 60), this.page], ...this.seen().filter((x) => x[1] !== this.page)].slice(0, 6))); }
  private chips(l: Seen[]) { return el('p', { class: 'picks2' }, ...l.map(([n, p]) => el('button', { onclick: () => this.go(p) }, n))); }
  private home() {
    const l = this.seen(), own = (u: string) => () => window.open(u, '_blank', 'noopener'); this.page = '';
    this.start_(el('div', { class: 'webtiles' }, this.tile('YouTube', '#f03', () => this.youtube()), this.tile('Twitch', '#9146ff', () => this.twitch()), this.tile('Famelack TV', '#e8a13a', () => this.go('https://famelack.com/')), this.tile('Radio Garden', '#2b3cff', () => this.go('https://radio.garden/')), this.tile('Google ↗', '#4285f4', own('https://www.google.com/'))), l.length ? el('p', {}, t('lastSeen')) : null, l.length ? this.chips(l) : null);
  }
  private ask(label: Key, f: (q: string) => void, ...more: Node[]) { const i = el('input', { type: 'search', enterkeyhint: 'search', spellcheck: 'false', placeholder: t(label), 'aria-label': t(label) }); setTimeout(() => { if (this.big && i.isConnected && !matchMedia('(pointer: coarse)').matches) i.focus(); }); return el('form', { class: 'ask', onsubmit: (e: Event) => { e.preventDefault(); if (i.value.trim()) f(i.value.trim()); } }, i, el('button', { class: 'taxi' }, t('webGo')), ...more); }
  /** Search without leaving the game, a pasted link, or a favourite. */
  private youtube(note = '') {
    this.page = 'https://www.youtube.com/'; const paste = el('button', { type: 'button', onclick: async () => { try { const x = (await navigator.clipboard.readText()).trim(); if (resolve(x, location.hostname, location.origin).talk) this.go(x); else this.say(t('noLink')); } catch { this.say(t('noLink')); } } }, t('pasteLink'));
    this.start_(note ? el('p', {}, note) : null, this.ask('searchYoutube', (q) => this.go(/^https?:|^(www\.)?youtu/i.test(q) ? q : videos(q)), paste), el('p', { class: 'picks2' }, ...MUSIC.map(([n, id]) => el('button', { onclick: () => this.go(`https://youtu.be/${id}`) }, n === 'Synthwave' ? n : t(n as Key))), el('button', { onclick: () => this.go('https://youtu.be/LXb3EKWsInQ') }, 'Costa Rica 4K'), el('button', { onclick: () => this.go('https://youtu.be/aqz-KE-bpKQ') }, 'Big Buck Bunny')), el('p', { class: 'small' }, t('helpYoutube')));
  }
  private twitch() {
    this.page = 'https://www.twitch.tv/directory'; const l = el('p', { class: 'picks2' }), wait = el('p', { class: 'small' }, t('loading')); this.start_(this.ask('searchTwitch', (q) => this.go(/twitch\.tv/i.test(q) ? q : `https://www.twitch.tv/${q.replace(/^@/, '')}`)), wait, l);
    let n = 0, left = CHANNELS.length; for (const c of CHANNELS) void live(c).then((y) => { if (y) { n++; l.append(el('button', { onclick: () => this.go(`https://www.twitch.tv/${c}`) }, c)); } if (!--left || n) wait.textContent = t(n ? 'liveNow' : 'nobodyLive'); });
  }
  go(q: string): boolean {
    const r = resolve(q, location.hostname, location.origin); if (r.note) { if (r.page.includes('twitch')) this.twitch(); else this.youtube(); return false; } this.stop(); this.page = r.page; this.talk = r.talk ?? null; this.line.value = r.page; this.loud = -1; this.title = '';
    this.frame = el('iframe', { src: r.src, title: r.page, allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', referrerpolicy: 'strict-origin-when-cross-origin', sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation allow-storage-access-by-user-activation' }); this.view.replaceChildren(this.frame); if (this.talk === 'youtube') this.patience = 9; else if (this.talk === 'twitch') { const c = r.page.split('/').pop()!; this.keep(c); this.say(t('twitchBig')); void live(c).then((y) => { if (!y && this.page === r.page && !r.page.includes('/videos/')) this.say(t('offAir')); }); } return true;
  }
  private say(x: string, ...b: Node[]) { this.tip.replaceChildren(x, ...b); this.tip.hidden = !x; }
  private send(m: unknown) { this.frame?.contentWindow?.postMessage(m, '*'); }
  /** What YouTube's player tells: ready, playing, or why it will not play. */
  private hearing(d: unknown) {
    if (this.talk !== 'youtube' || typeof d !== 'string') return; let m: { event?: string; info?: unknown }; try { m = JSON.parse(d) as typeof m; } catch { return; }
    if (m.event === 'onReady') { this.send(JSON.stringify({ event: 'command', func: 'playVideo', args: [] })); this.loud = -1; this.volume(this.room); }
    if (m.event === 'onError') { this.patience = 0; this.trouble(Number(m.info) === 100 ? 'videoGone' : 'videoBlocked'); }
    const i = m.info as { playerState?: number; videoData?: { title?: string } } | null; if (i && typeof i === 'object') { if (i.videoData?.title && i.videoData.title !== this.title) { this.title = i.videoData.title; this.keep(this.title); } if (i.playerState === 1) { this.started = true; this.patience = 0; this.say(''); } }
  }
  private trouble(k: Key) { const own = el('button', { onclick: () => window.open(this.page, '_blank', 'noopener') }, t('onYoutube')), name = this.title; this.say(t(k), own, ...(name ? [el('button', { onclick: () => this.go(videos(name)) }, t('similar'))] : [])); }
  private stop() { this.frame?.remove(); this.frame = null; this.talk = null; this.started = false; this.patience = 0; this.say(''); }
  shrink() { if (!this.big) return; (document.activeElement as HTMLElement | null)?.blur(); this.big = false; this.box.classList.remove('big'); if (!this.frame) this.off(); this.done(); }
  off() { this.stop(); this.view.replaceChildren(); this.on = this.big = false; this.title = ''; this.box.hidden = true; this.box.classList.remove('big'); this.done(); }
  /** 0 to 1. YouTube, Twitch and Vimeo let the room set their volume. */
  volume(v: number) { this.room = v; if (!this.talk || !this.frame) return; const k = Math.round(v * this.level * 100); if (Math.abs(k - this.loud) < 2 && this.wait > 0) return; this.loud = k; this.wait = 1; if (this.talk === 'youtube') { this.send(JSON.stringify({ event: 'listening', id: 1 })); this.send(JSON.stringify({ event: 'command', func: 'setVolume', args: [k] })); } else if (this.talk === 'twitch') this.send({ eventName: 11, params: k / 100, namespace: 'twitch-embed-player-proxy' }); else this.send(JSON.stringify({ method: 'setVolume', value: k / 100 })); }
  /** Lays the page over the four corners of the set, seen from the camera. */
  place(dt: number, corners: number[][], cam: THREE.PerspectiveCamera, sees: boolean) {
    this.wait -= dt; if (this.patience > 0 && (this.patience -= dt) <= 0 && !this.started) this.trouble('videoWaits'); if (!this.on || this.big) return; const p = corners.map((c) => V.set(c[0], c[1], c[2]).project(cam) && [(V.x * 0.5 + 0.5) * innerWidth, (-V.y * 0.5 + 0.5) * innerHeight, V.z]); let area = 0; for (let i = 0; i < 4; i++) { const a = p[i], b = p[(i + 1) % 4]; area += a[0] * b[1] - b[0] * a[1]; }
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
