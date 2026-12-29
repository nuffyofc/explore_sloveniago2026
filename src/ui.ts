import type { Visits } from './visits';
import type { City, Place } from './data';
import { mapUrl } from './data';
import { Gps } from './gps';
import { departures } from './buses';
import type { Track } from './world';
import { addDays, clock, localNow, spansOn, status } from './hours';
import { lang, setLang, t, weekday, type Key, type Lang } from './i18n';

type Child = Node | string | null | false | undefined;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Child[]) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c) e.append(c);
  return e;
}
const icon = (p: string) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${p}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`; return s; };
const ICON = { train: 'M7 3h10a2 2 0 0 1 2 2v10a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2zM5 11h14M9 14.500h.01M15 14.500h.01M8 18l-2 3M16 18l2 3', seat: 'M7 4v9h9M7 13l-1 3h11v-3M8 16v4M15 16v4', horn: 'M4 10v4h3l10 4V6L7 10zM20 9v6', bike: 'M6 17m-4 0a4 4 0 1 0 8 0 4 4 0 1 0-8 0M18 17m-4 0a4 4 0 1 0 8 0 4 4 0 1 0-8 0M6 17l4-8h6l2 8M10 9l3 8h-7M8.500 9H11M16 9l-1-3h-2', sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11', auto: 'M12 3l3 6 6 1-4.500 4 1 6-5.500-3-5.500 3 1-6L3 10l6-1z', fly: 'M12 12m-3 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0M9.5 9.5 6 6M14.5 9.5 18 6M9.5 14.5 6 18M14.5 14.5 18 18M7 5a2.5 2.5 0 1 0-2.5 2.5M19.500 7.500A2.500 2.500 0 1 0 17 5M4.500 16.500A2.500 2.500 0 1 0 7 19M17 19a2.500 2.500 0 1 0 2.500-2.500', menu: 'M4 8h16M4 16h16', taxi: 'M5 17H3v-5l2-5h14l2 5v5h-2M5 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0M15 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0M9 17h6M4 12h16M10 7V4h4v3', fast: 'M4 6l7 6-7 6zM13 6l7 6-7 6z', skip: 'M5 5l10 7-10 7zM19 5v14', cam: 'M3 7h12v10H3zM15 11l6-3v8l-6-3', out: 'M14 4h5v16h-5M4 12h11M11 8l4 4-4 4', list: 'M4 6h16M4 12h16M4 18h10', map: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14', x: 'M6 6l12 12M18 6 6 18', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M19 5l-1.4 1.4M6.4 17.6 5 19' };

/** What the sliders change. The scene reads it every frame. */
export interface SkyState { hour: number; clouds: number; rain: number; fog: number; wind: number; auto: boolean; season: number; era: number; cycle: boolean; dayMinutes: number }
export interface Actions {
  startWalk(): void; startTour(): void; taxi(p: Place): void; jump(p: Place): void; faster(): void; skip(): void; getOut(): void; trip(a: Place | null, b: Place, bike?: boolean): void; bike(): void; bikeTo(p: Place): void; bikeAuto(): void; train(): void; trainAuto(): void; trainSeat(): void; horn(): void; sound(): boolean; quiet(): boolean; snap(x: number, z: number): Place; plan(a: Place | null, b: Place): Track | null; network(): { lines: string; dots: string }; streets(): Place[]; view(): void; fly(): void; enter(id: string): void; weather(): Promise<void>; era(): void; here(): { x: number; z: number; heading: number };
}
export interface Ride { target: Place; minutes: number; boost: number; inside: boolean; tour: boolean; film: boolean }

const NS = 'normalize' in String.prototype;
const plain = (s: string) => (NS ? s.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : s).toLowerCase();

export class UI {
  private root = document.getElementById('ui')!;
  private street = el('p', { class: 'street', 'aria-live': 'off' });
  private bar = el('div', { class: 'bar' });
  private ride = el('div', { class: 'ride', hidden: true });
  private eta = el('span', { class: 'eta' });
  private caption = el('div', { class: 'caption', role: 'status' });
  private pins = el('div', { class: 'pins' });
  private card = el('section', { class: 'card', hidden: true });
  private dialog = el('dialog', { class: 'sheet' });
  private mini = el('canvas', { class: 'mini', width: 480, height: 480 });
  private miniButton = el('button', { class: 'gpsmap' }, this.mini);
  private gpsKeys = el('div', { class: 'gpskeys' });
  private speedo = el('b', {});
  private gpsBox = el('section', { class: 'gps' }, el('div', { class: 'gpsview' }, this.miniButton, this.gpsKeys), el('div', { class: 'plate' }, this.street, this.speedo));
  private gps: Gps;
  private skyBox = el('section', { class: 'card skybox', hidden: true });
  private skySync: (() => void) | null = null;
  private near = el('button', { class: 'near', hidden: true });
  private labels = new Map<Place, { b: HTMLButtonElement; on: boolean; x: number; y: number }>();
  private route: { x: number[]; z: number[] } | null = null;
  private mapImage = new Image();
  private intro: HTMLElement | null = null;
  private filter = new Set(['sight', 'business', 'stop']);
  private shown: Place | null = null;
  private lastRide: Ride | null = null;
  private captionTimer = 0;
  started = false;
  /** People here now and visits in all, on the start screen and in the menu. */
  private people: Visits | null = null; private crowd = () => el('p', { class: 'crowd' }, ...(this.people ? [el('i', {}), `${this.people.now} ${t('hereNow')} · ${this.people.total.toLocaleString(lang)} ${t('visits')}`] : []));
  setVisits(v: Visits) { this.people = v; document.querySelectorAll('.crowd').forEach((q) => q.replaceWith(this.crowd())); }

  constructor(private city: City, private act: Actions, private touch: boolean, private sky: SkyState) {
    this.root.append(this.pins, this.bar, this.gpsBox, this.caption, this.near, this.ride, this.card, this.skyBox, this.dialog);
    this.mapImage.src = mapUrl(); this.gps = new Gps(city, this.mini); this.gpsHands();
    this.dialog.addEventListener('click', (e) => { if (e.target === this.dialog) this.dialog.close(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !this.dialog.open) { this.closeCard(); this.closeSky(); } });
    this.relabel();
  }
  get busy() { return this.dialog.open || !this.started; }

  private relabel() {
    document.documentElement.lang = lang;
    this.bar.replaceChildren(el('button', { class: 'menu', 'aria-label': t('menu'), title: t('menu'), onclick: () => this.openMenu() }, icon(ICON.menu)));
    this.miniButton.setAttribute('aria-label', t('map'));
    const key = (text: string, label: Key, f: () => void) => el('button', { 'aria-label': t(label), title: t(label), onclick: f }, text);
    this.gpsKeys.replaceChildren(key('+', 'zoomIn', () => this.zoomGps(1.35)), key('−', 'zoomOut', () => this.zoomGps(1 / 1.35)), key('3D', 'tilt', () => { this.gps.tilt = this.gps.tilt > 20 ? 0 : 52; this.poseGps(); }), key('N', 'northUp', () => { this.gps.north = !this.gps.north; }));
    if (!this.skyBox.hidden) this.openSky(); if (this.dialog.classList.contains('small') && this.dialog.open) this.openMenu();
    if (this.shown) this.openCard(this.shown);
    if (this.lastRide) this.setRide({ ...this.lastRide }, true);
    if (this.intro) this.showIntro();
  }
  private langs() {
    return el('div', { class: 'langs', role: 'group', 'aria-label': t('language') }, ...(['sl', 'it', 'en'] as Lang[]).map((l) =>
      el('button', { lang: l, 'aria-pressed': String(l === lang), onclick: () => { setLang(l); this.relabel(); } }, l.toUpperCase())));
  }

  /** The one menu. Everything else on the screen stays out of the way. */
  openMenu() {
    const go = (f: () => void) => () => { this.dialog.close(); f(); }, item = (i: string, k: Key, f: () => void) => el('button', { onclick: go(f) }, icon(i), t(k));
    this.sheet(t('menu'), el('div', { class: 'tiles' }, item(ICON.list, 'places', () => this.openList()), item(ICON.map, 'roads', () => this.openMap()), item(ICON.taxi, 'startTour', () => this.act.startTour()), item(ICON.bike, 'bike', () => this.act.bike()), item(ICON.train, 'train', () => this.act.train()), item(ICON.sound, this.act.quiet() ? 'soundOn' : 'soundOff', () => { this.act.sound(); }), item(ICON.fly, 'fly', () => { this.dialog.close(); this.act.fly(); }), item(ICON.sun, 'sky', () => this.openSky())), this.langs(), this.crowd(), el('p', { class: 'muted' }, t(this.touch ? 'helpTouch' : 'helpKeys')));
    this.dialog.classList.add('small');
  }

  showIntro() {
    const go = (f: () => void) => () => { this.intro?.remove(); this.intro = null; this.started = true; document.body.classList.add('started'); f(); };
    const n = el('main', { class: 'intro' },
      el('div', { class: 'introtext' }, el('h1', {}, 'Nova Gorica'), el('p', { class: 'tagline' }, t('tagline')),
        el('div', { class: 'go' }, el('button', { class: 'primary', onclick: go(this.act.startWalk) }, t('startWalk')), el('button', { class: 'taxi', onclick: go(this.act.startTour) }, t('startTour'))),
        this.crowd(), el('p', { class: 'help' }, t(this.touch ? 'helpTouch' : 'helpKeys')), this.langs(),
        el('p', { class: 'credit' }, `${t('credit')}: © OpenStreetMap contributors (ODbL) · GURS / ARSO (CC BY 4.0) · Mapzen Terrain Tiles`)));
    this.intro ? this.intro.replaceWith(n) : this.root.append(n);
    this.intro = n;
  }

  // ---------- navigation screen ----------
  private zoomGps(k: number) { this.gps.zoom = Math.min(3.2, Math.max(0.55, this.gps.zoom * k)); }
  private poseGps() { this.mini.style.transform = this.gps.tilt > 2 ? `perspective(300px) rotateX(${this.gps.tilt}deg) scale(1.75) translateY(-9%)` : 'none'; }
  /** Wheel zooms, dragging up or down tilts, a tap opens the full map. */
  private gpsHands() {
    let from: { y: number; x: number; tilt: number } | null = null, moved = false; const m = this.miniButton; this.poseGps();
    m.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomGps(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
    m.addEventListener('pointerdown', (e) => { m.setPointerCapture(e.pointerId); from = { x: e.clientX, y: e.clientY, tilt: this.gps.tilt }; moved = false; });
    m.addEventListener('pointermove', (e) => { if (!from) return; const dy = e.clientY - from.y; if (Math.hypot(dy, e.clientX - from.x) > 6) moved = true; if (moved) { this.gps.tilt = Math.min(62, Math.max(0, from.tilt - dy * 0.6)); this.poseGps(); } });
    m.addEventListener('pointerup', () => { from = null; }); m.addEventListener('pointercancel', () => { from = null; });
    m.addEventListener('click', () => { if (!moved) this.openMap(); moved = false; });
  }
  navigate(x: number, z: number, heading: number, dt: number, track?: Track) { this.gps.render(x, z, heading, track, track ? this.lastRide?.target ?? null : null, dt); this.route = track ?? null; }
  /** Street plate and speed while riding. */
  guide(street: string, kmh: number | null) {
    if (street && this.street.textContent !== street) this.street.textContent = street;
    this.gpsBox.classList.toggle('named', !!street); const v = kmh === null ? '' : `${Math.round(kmh)} km/h`; if (this.speedo.textContent !== v) this.speedo.textContent = v;
  }

  // ---------- hours ----------
  private state(p: Place) {
    if (!p.hours) return null;
    const s = status(p.hours);
    if (s.open) return { open: true, text: s.until === undefined ? t('always') : `${t('open')} ${t('until')} ${clock(s.until)}` };
    const n = s.next, when = n ? (n.inDays === 0 ? t('today') : weekday(addDays(localNow().date, n.inDays))) : '';
    return { open: false, text: n ? `${t('closed')} · ${t('opens')} ${when} ${clock(n.at)}` : t('closed') };
  }
  private badge(p: Place) { const s = this.state(p); return s && el('span', { class: s.open ? 'badge on' : 'badge off' }, s.text); }
  private line([op, ref]: [string, string]) {
    const c = op === 'si' ? this.city.colours[ref] ?? '#1f6fb5' : '#5b6670';
    return el('span', { class: 'line', style: `background:${c}` }, ref);
  }

  // ---------- card ----------
  openCard(p: Place) {
    this.closeSky();
    this.shown = p;
    const kids: Child[] = [el('header', {}, el('h2', {}, p.name), el('button', { class: 'icon', 'aria-label': t('close'), onclick: () => this.closeCard() }, icon(ICON.x)))];
    if (p.cat === 'stop') kids.push(p.lines?.length ? el('p', { class: 'lines' }, `${t('lines')}: `, ...p.lines.map((l) => this.line(l))) : el('p', { class: 'muted' }, t('noLines')), this.board(p));
    else {
      kids.push(this.badge(p), el('p', {}, p[lang]));
      if (p.hours && p.hours !== '24/7') {
        const d0 = localNow().date;
        kids.push(el('table', {}, el('tbody', {}, ...Array.from({ length: 7 }, (_, i) => {
          const d = addDays(d0, i), s = spansOn(p.hours!, d);
          return el('tr', { class: i ? undefined : 'now' }, el('th', { scope: 'row' }, i ? weekday(d) : `${weekday(d)} (${t('today')})`), el('td', {}, s?.length ? s.map(([a, b]) => `${clock(a)}–${clock(b === 1440 ? 1440 : b % 1440)}`).join(', ') : t('closed')));
        }))));
      }
      kids.push(el('p', { class: 'muted' }, p.hours ? t(p.src === 'official' ? 'srcOfficial' : 'srcOsm') : p.cat === 'business' ? t('noHours') : ''));
    }
    const q = encodeURIComponent(p.cat === 'stop' ? `${p.lat},${p.lon}` : `${p.name} Nova Gorica`);
    kids.push(el('div', { class: 'acts' },
      el('button', { class: 'taxi', onclick: () => { this.closeCard(); this.act.taxi(p); } }, t('taxiHere')),
      el('button', { onclick: () => { this.closeCard(); this.act.bikeTo(p); } }, t('bikeHere')),
      el('button', { onclick: () => { this.closeCard(); this.act.jump(p); } }, t('walkHere')), ['eda', 'perla', 'park', 'bazen'].includes(p.id) && el('button', { onclick: () => { this.closeCard(); this.act.enter(p.id); } }, t(p.id === 'eda' ? 'enterEda' : (`enter_${p.id}` as Key)))),
      el('p', { class: 'links' }, el('a', { href: `https://www.google.com/maps/search/?api=1&query=${q}`, target: '_blank', rel: 'noopener' }, t(p.cat === 'stop' ? 'googleStop' : 'google')),
        p.link && el('a', { href: p.link, target: '_blank', rel: 'noopener' }, t('site'))));
    this.card.replaceChildren(...kids.filter((k): k is Node | string => !!k));
    this.card.setAttribute('aria-label', p.name);
    this.card.hidden = false;
  }
  /** The next buses from this stop, from the live timetable. */
  private board(p: Place) {
    const box = el('div', { class: 'board2' });
    void departures(p).then((l) => { if (l === null) return; box.replaceChildren(el('strong', {}, t('departures')), ...(l.length ? l.map((d) => el('p', {}, el('b', {}, d.time), this.line(['si', d.line]), el('span', {}, d.to))) : [el('p', { class: 'muted' }, t('noBus'))])); }).catch(() => box.replaceChildren(el('p', { class: 'muted' }, t('noBusData'))));
    return box;
  }
  closeCard() { this.card.hidden = true; this.shown = null; }

  // ---------- time and weather ----------
  openSky() {
    const s = this.sky, sync: (() => void)[] = [];
    const slide = (label: string, key: 'hour' | 'clouds' | 'rain' | 'fog' | 'wind' | 'dayMinutes', max: number, step: number, show: (v: number) => string, min = 0) => {
      const out = el('output', {}), input = el('input', { type: 'range', min, max, step });
      input.addEventListener('input', () => { s[key] = +input.value; if (key === 'hour') s.cycle = false; else if (key !== 'dayMinutes') s.auto = false; this.syncSky(); });
      sync.push(() => { input.value = String(s[key]); const text = show(s[key]); if (out.textContent !== text) { out.textContent = text; input.setAttribute('aria-valuetext', text); } input.style.setProperty('--at', `${((s[key] - min) / (max - min)) * 100}%`); });
      return el('label', { class: `slide ${key}` }, el('span', {}, label), out, input);
    };
    const cent = (v: number) => `${Math.round(v * 100)} %`, box = el('input', { type: 'checkbox' }), hhmm = (v: number) => clock((Math.floor((v * 60) / 5) * 5) % 1440);
    box.addEventListener('change', () => { s.cycle = box.checked; this.syncSky(); }); sync.push(() => { box.checked = s.cycle; });
    const moving = el('input', { type: 'checkbox' }); moving.addEventListener('change', () => { s.auto = moving.checked; }); sync.push(() => { moving.checked = s.auto; });
    const pick = (key: 'season' | 'era', words: string[]) => { const b = words.map((w, i) => el('button', { onclick: () => { s[key] = i; if (key === 'era') this.act.era(); this.syncSky(); } }, w)); sync.push(() => b.forEach((q, i) => q.setAttribute('aria-pressed', String(s[key] === i)))); return el('div', { class: 'picks', role: 'group', 'aria-label': t(key) }, ...b); };
    this.skyBox.replaceChildren(
      el('header', {}, el('h2', {}, t('sky')), el('button', { class: 'icon', 'aria-label': t('close'), onclick: () => this.closeSky() }, icon(ICON.x))),
      slide(t('time'), 'hour', 23.99, 0.01, hhmm),
      el('div', { class: 'row' }, el('label', { class: 'check' }, box, t('cycle')), el('button', { onclick: () => { s.hour = localNow().minute / 60; s.cycle = false; this.syncSky(); void this.act.weather().then(() => this.syncSky()).catch(() => this.say(t('noWeather'))); } }, t('now'))),
      slide(t('dayLength'), 'dayMinutes', 60, 1, (v) => `${v} ${t('minutes')}`, 1),
      el('label', { class: 'check' }, moving, t('auto')), slide(t('wind'), 'wind', 1, 0.01, cent), slide(t('clouds'), 'clouds', 1, 0.01, cent), slide(t('rain'), 'rain', 1, 0.01, cent), slide(t('fog'), 'fog', 1, 0.01, cent),
      pick('season', [t('summer'), t('autumn'), t('winter')]), el('span', { class: 'muted' }, t('era')), pick('era', [t('eraNow'), '1947', '1970']));
    this.skyBox.setAttribute('aria-label', t('sky')); this.skyBox.hidden = false; this.closeCard();
    this.skySync = () => sync.forEach((f) => f()); this.syncSky();
  }
  closeSky() { this.skyBox.hidden = true; this.skySync = null; }
  syncSky() { this.skySync?.(); }

  // ---------- list ----------
  openList() {
    const here = this.act.here(), list = el('ul', { class: 'list' });
    const input = el('input', { type: 'search', placeholder: t('search'), 'aria-label': t('search') });
    const fill = () => {
      const q = plain(input.value.trim());
      const pool = q ? [...this.city.places.filter((p) => this.filter.has(p.cat as 'sight')), ...this.act.streets()] : this.city.places.filter((p) => this.filter.has(p.cat as 'sight')); const hits = pool.filter((p) => plain(p.name).includes(q)).map((p) => ({ p, d: Math.hypot(p.x - here.x, p.z - here.z) })).sort((a, b) => a.d - b.d);
      list.replaceChildren(...(hits.length ? hits.map(({ p, d }) => el('li', {}, el('button', { onclick: () => { this.dialog.close(); if (p.cat === 'road') this.openMap(p); else this.openCard(p); } },
        el('i', { class: `dot ${p.cat}` }), el('span', { class: 'name' }, p.name, this.badge(p) || (p.lines?.length ? el('span', { class: 'lines' }, ...p.lines.map((l) => this.line(l))) : null)),
        el('span', { class: 'dist' }, d < 950 ? `${Math.max(10, Math.round(d / 10) * 10)} m` : `${(d / 1000).toFixed(1)} km`)))) : [el('li', { class: 'muted' }, t('noMatch'))]));
    };
    input.addEventListener('input', fill);
    const chips = (['sight', 'business', 'stop'] as const).map((k) => {
      const b = el('button', { class: 'chip', 'aria-pressed': String(this.filter.has(k)), onclick: () => { this.filter.has(k) ? this.filter.delete(k) : this.filter.add(k); b.setAttribute('aria-pressed', String(this.filter.has(k))); fill(); } }, el('i', { class: `dot ${k}` }), t(k as Key));
      return b;
    });
    fill();
    this.sheet(t('places'), el('div', { class: 'tools' }, input, el('div', { class: 'chips' }, ...chips), el('button', { class: 'taxi wide', onclick: () => { this.dialog.close(); this.act.startTour(); } }, t('startTour'))), list);
  }
  private sheet(title: string, ...kids: Node[]) {
    this.dialog.classList.remove('small');
    this.dialog.replaceChildren(el('header', {}, el('h2', {}, title), el('button', { class: 'icon', 'aria-label': t('close'), onclick: () => this.dialog.close() }, icon(ICON.x))), ...kids);
    this.dialog.setAttribute('aria-label', title);
    if (!this.dialog.open) this.dialog.showModal();
  }

  // ---------- maps ----------
  private pct(x: number, z: number) { const c = this.city; return [((x - c.x0) / (c.nx * c.chunk)) * 100, ((z - c.z0) / (c.nz * c.chunk)) * 100]; }
  /** The road map: tap any road or place for A and B, see the way, and let the taxi drive it. */
  openMap(goal: Place | null = null) {
    const at = (x: number, z: number) => { const [a, b] = this.pct(x, z); return `left:${a}%;top:${b}%`; }, h = this.act.here(), c = this.city, rank = { sight: 0, business: 1, stop: 2, road: 3 }, ends: { a: Place | null; b: Place | null } = { a: null, b: goal }; let turn: 'a' | 'b' = 'b';
    const pins = [...c.places].sort((a, b) => rank[a.cat] - rank[b.cat]).map((p) => ({ p, b: el('button', { class: `pin ${p.cat}`, style: at(p.x, p.z), 'aria-label': p.name, title: p.name, onclick: () => choose(p) }, el('span', {}, p.name)) }));
    const NS = 'http://www.w3.org/2000/svg', shape = (tag: string, cls: string) => { const e = document.createElementNS(NS, tag); e.setAttribute('class', cls); return e; }, draw = shape('svg', 'way'), roads = shape('path', 'roads'), dots = shape('path', 'dots'), under = shape('polyline', 'under'), way = shape('polyline', 'path'), net = this.act.network();
    draw.setAttribute('viewBox', `${c.x0} ${c.z0} ${c.nx * c.chunk} ${c.nz * c.chunk}`); roads.setAttribute('d', net.lines); dots.setAttribute('d', net.dots); draw.append(roads, dots, under, way);
    const line = (r: { x: number[]; z: number[] } | null) => { const q = r ? r.x.filter((_, i) => i % 3 === 0 || i === r.x.length - 1).map((x, i) => `${x.toFixed(0)},${r.z[Math.min(i * 3, r.z.length - 1)].toFixed(0)}`).join(' ') : ''; for (const e of [under, way]) e.setAttribute('points', q); };
    const flagA = el('i', { class: 'flag a', hidden: 'hidden' }, 'A'), flagB = el('i', { class: 'flag b', hidden: 'hidden' }, 'B'), rowA = el('button', { class: 'end', onclick: () => { turn = 'a'; if (ends.a) ends.a = null; show(); } }), rowB = el('button', { class: 'end', onclick: () => { turn = 'b'; show(); } }), sum = el('span', { class: 'sum', 'aria-live': 'polite' }), drive = el('button', { class: 'taxi', onclick: () => { const { a, b } = ends; if (!b) return; this.dialog.close(); this.act.trip(a, b); } }, t('drive')), cycle = el('button', { onclick: () => { const { a, b } = ends; if (!b) return; this.dialog.close(); this.act.trip(a, b, true); } }, t('bike')), about = el('button', { onclick: () => { const p = ends[turn] ?? ends.b; if (p && p.cat !== 'road') { this.dialog.close(); this.openCard(p); } } }, t('about'));
    const show = () => {
      const { a, b } = ends, title = (p: Place) => p.name || t('road'); rowA.replaceChildren(el('b', {}, 'A'), el('small', {}, t('from')), el('span', {}, a ? title(a) : t('myPlace'))); rowB.replaceChildren(el('b', {}, 'B'), el('small', {}, t('to')), el('span', {}, b ? title(b) : t('pick'))); rowA.setAttribute('aria-pressed', String(turn === 'a')); rowB.setAttribute('aria-pressed', String(turn === 'b'));
      for (const [f, p] of [[flagA, a], [flagB, b]] as const) { f.hidden = !p; if (p) f.setAttribute('style', at(p.x, p.z)); }
      const r = b ? this.act.plan(a, b) : null; line(r ?? (b ? null : this.route)); sum.textContent = !b ? t('routeHelp') : r && r.length > 5 ? `${(r.length / 1000).toFixed(1)} km · ${Math.max(1, Math.round(r.length / 8 / 60))} ${t('minutes')}` : t('noRoute'); drive.disabled = cycle.disabled = !r || r.length <= 5; const p = ends[turn] ?? b; about.hidden = !p || p.cat === 'road';
    };
    const choose = (p: Place) => { ends[turn] = p; if (turn === 'a' && !ends.b) turn = 'b'; show(); };
    const board = el('div', { class: 'board' }, el('img', { src: mapUrl(), alt: '', draggable: 'false' }), draw, ...pins.map((q) => q.b).reverse(), flagA, flagB, el('i', { class: 'me', style: `${at(h.x, h.z)};rotate:${h.heading}rad`, title: t('you') })), scroll = el('div', { class: 'scroll' }, board);
    let zoom = 1; const base = () => Math.max(scroll.clientWidth, 1000);
    /** Names appear when there is room for them, sights first, and fade when there is not. */
    const settle = () => {
      const W = board.offsetWidth, H = (W * c.nz) / c.nx, used: number[][] = [];
      for (const { p, b } of pins) {
        const [a, d] = this.pct(p.x, p.z), x = (a * W) / 100, y = (d * H) / 100, w = p.name.length * 7.3 + 16, show = p.cat !== 'stop' || zoom > 1.7; b.classList.toggle('gone', !show); let name = false;
        if (show && (p.cat === 'sight' || zoom > (p.cat === 'stop' ? 2.6 : 1.35))) for (const side of [1, -1]) { const x0 = side > 0 ? x + 11 : x - 11 - w, box = [x0, y - 11, x0 + w, y + 11]; if (!used.some((u) => u[0] < box[2] && u[2] > box[0] && u[1] < box[3] && u[3] > box[1])) { used.push(box); b.classList.toggle('left', side < 0); name = true; break; } }
        b.classList.toggle('named', name);
      }
    };
    const setZoom = (z: number, cx = scroll.clientWidth / 2, cy = scroll.clientHeight / 2) => { z = Math.min(5, Math.max(1, z)); const k = z / zoom, x = scroll.scrollLeft + cx, y = scroll.scrollTop + cy; zoom = z; board.style.width = `${base() * z}px`; board.classList.toggle('close', z > 2.2); scroll.scrollTo(x * k - cx, y * k - cy); settle(); };
    scroll.addEventListener('wheel', (e) => { e.preventDefault(); const r = scroll.getBoundingClientRect(); setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    const hands = new Map<number, [number, number]>(); let gap = 0, press: [number, number] | null = null; // press = a tap so far, not a drag
    scroll.addEventListener('pointerdown', (e) => { press = hands.size || (e.target as HTMLElement).closest('.pin') ? null : [e.clientX, e.clientY]; }, true);
    scroll.addEventListener('pointerup', (e) => { if (!press || Math.hypot(e.clientX - press[0], e.clientY - press[1]) > 7) return; press = null; const r = board.getBoundingClientRect(); choose(this.act.snap(c.x0 + ((e.clientX - r.left) / r.width) * c.nx * c.chunk, c.z0 + ((e.clientY - r.top) / r.height) * c.nz * c.chunk)); });
    scroll.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && !(e.target as HTMLElement).closest('.pin')) { scroll.setPointerCapture(e.pointerId); } hands.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; });
    scroll.addEventListener('pointermove', (e) => {
      const o = hands.get(e.pointerId); if (!o) return; if (e.pointerType === 'mouse') scroll.scrollBy(o[0] - e.clientX, o[1] - e.clientY); hands.set(e.pointerId, [e.clientX, e.clientY]);
      if (hands.size === 2) { const [a, b] = [...hands.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = scroll.getBoundingClientRect(); if (gap) setZoom((zoom * d) / gap, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top); gap = d; }
    });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave'] as const) scroll.addEventListener(n, (e) => { hands.delete(e.pointerId); gap = 0; });
    this.sheet(t('roads'), el('div', { class: 'trip' }, el('div', { class: 'ends' }, rowA, rowB), el('div', { class: 'tripend' }, sum, about, cycle, drive)), el('div', { class: 'mapwrap' }, scroll, el('div', { class: 'gpskeys mapkeys' }, el('button', { 'aria-label': t('zoomIn'), onclick: () => setZoom(zoom * 1.5) }, '+'), el('button', { 'aria-label': t('zoomOut'), onclick: () => setZoom(zoom / 1.5) }, '−'))));
    show(); setZoom(goal ? 2.4 : 2); const [a, b] = this.pct(goal?.x ?? h.x, goal?.z ?? h.z), H = (board.offsetWidth * c.nz) / c.nx;
    scroll.scrollTo((board.offsetWidth * a) / 100 - scroll.clientWidth / 2, (H * b) / 100 - scroll.clientHeight / 2);
  }

  private aim: { p: Place; since: number } | null = null;
  /** Small dots mark places. Only the one the visitor looks at shows its name, after a moment. */
  setPins(items: { p: Place; x: number; y: number; d: number; fade: number }[]) {
    const keep = new Set<Place>(), used: [number, number][] = [], now = performance.now(), most = innerWidth < 640 ? 5 : 8;
    for (const i of [...items].sort((a, b) => a.d * (this.labels.get(a.p)?.on ? 0.8 : 1) - b.d * (this.labels.get(b.p)?.on ? 0.8 : 1)))
      if (keep.size < most && i.fade > 0.05 && !used.some(([x, y]) => Math.hypot(x - i.x, y - i.y) < 34)) { used.push([i.x, i.y]); keep.add(i.p); }
    let best = innerWidth * 0.13, look: Place | null = null;
    for (const i of items) if (keep.has(i.p) && i.d < 260) { const off = Math.abs(i.x - innerWidth / 2) * (this.aim?.p === i.p ? 0.6 : 1); if (off < best) { best = off; look = i.p; } }
    if (look !== (this.aim?.p ?? null)) this.aim = look && { p: look, since: now };
    for (const i of items) {
      let l = this.labels.get(i.p);
      if (!l) { if (!keep.has(i.p)) continue; const b = el('button', { class: `label ${i.p.cat}`, 'aria-label': i.p.name, onclick: () => this.openCard(i.p) }, el('i', { class: `dot ${i.p.cat}` }), el('span', {}, i.p.name)); this.pins.append(b); l = { b, on: false, x: i.x, y: i.y }; this.labels.set(i.p, l); void b.offsetWidth; }
      l.x = i.x; l.y = i.y; l.b.style.transform = `translate(${(i.x - 16).toFixed(1)}px,${(i.y - 16).toFixed(1)}px)`; l.b.style.setProperty('--fade', i.fade.toFixed(2)); l.b.classList.toggle('named', this.aim?.p === i.p && now - this.aim.since > 450);
    }
    const here = new Set(items.map((i) => i.p));
    for (const [p, l] of this.labels) { const on = keep.has(p); if (l.on !== on) { l.on = on; l.b.classList.toggle('on', on); l.b.tabIndex = on ? 0 : -1; } if (!on && !here.has(p) && getComputedStyle(l.b).opacity === '0') { l.b.remove(); this.labels.delete(p); } }
  }

  // ---------- taxi ----------
  private biking = '';
  /** The same slim bar for the bicycle: where it is going, self-riding, view, get off. */
  setBike(b: { target: Place | null; minutes: number; first: boolean } | null) {
    const key = b ? `${b.target?.id}|${b.first}|${lang}` : ''; if (b?.target) { const m = `${b.minutes} ${t('minutes')}`; if (this.eta.textContent !== m) this.eta.textContent = m; } if (key === this.biking) return; this.biking = key; if (!b && this.lastRide) return; this.ride.hidden = !b; document.body.classList.toggle('riding', !!b); if (!b) return;
    const key_ = (i: string, k: Key, f: () => void, on = false) => el('button', { class: 'icon', 'aria-label': t(k), title: t(k), 'aria-pressed': String(on), onclick: f }, icon(i)); this.ride.replaceChildren(el('strong', {}, b.target ? b.target.name || t('road') : t('bike')), ...(b.target ? [this.eta] : []), key_(ICON.auto, b.target ? 'bikeManual' : 'bikeAuto', () => this.act.bikeAuto(), !!b.target), key_(ICON.cam, 'camera', () => this.act.view(), b.first), key_(ICON.out, 'getOff', () => this.act.getOut()));
  }
  /** And for the train: destination and minutes, levers, camera, seat, horn, out. */
  setTrain(b: { to: string; minutes: number; auto: boolean; view: string; still: boolean } | null) {
    const key = b ? `train|${b.to}|${b.auto}|${b.view}|${b.still}|${lang}` : ''; if (b) { const m = `${b.minutes} ${t('minutes')}`; if (this.eta.textContent !== m) this.eta.textContent = m; } if (key === this.biking) return; this.biking = key; this.ride.hidden = !b; document.body.classList.toggle('riding', !!b); if (!b) return;
    const k = (i: string, n: Key, f: () => void, on = false) => el('button', { class: 'icon', 'aria-label': t(n), title: t(n), 'aria-pressed': String(on), onclick: f }, icon(i)); this.ride.replaceChildren(el('strong', {}, b.to), this.eta, k(ICON.auto, b.auto ? 'trainDrive' : 'trainAuto', () => this.act.trainAuto(), !b.auto), k(ICON.cam, 'camera', () => this.act.view(), b.view !== 'seat'), k(ICON.seat, 'trainSeat', () => this.act.trainSeat()), k(ICON.horn, 'trainHorn', () => this.act.horn()), k(ICON.out, b.still ? 'getOut' : 'trainOff', () => this.act.getOut()));
  }
  setRide(r: Ride | null, force = false) {
    const o = this.lastRide;
    if (!force && r && o && r.target === o.target && r.minutes === o.minutes && r.boost === o.boost && r.inside === o.inside && r.tour === o.tour && r.film === o.film) return;
    this.lastRide = r; this.ride.hidden = !r; document.body.classList.toggle('riding', !!r); document.body.classList.toggle('film', !!r?.film);
    if (!r) return;
    this.eta.textContent = `${r.minutes} ${t('minutes')}`; if (!force && o && r.target === o.target && r.boost === o.boost) return; // only the time changed
    const key = (i: string, label: string, f: () => void, on = false) => el('button', { class: 'icon', 'aria-label': label, title: label, 'aria-pressed': String(on), onclick: f }, icon(i));
    this.ride.replaceChildren(el('strong', {}, r.target.name), this.eta, key(ICON.fast, `${t('faster')} ${r.boost}×`, this.act.faster, r.boost > 1), key(ICON.skip, t('skip'), this.act.skip), key(ICON.cam, t('camera'), this.act.view), key(ICON.out, t('getOut'), this.act.getOut));
  }
  /** One plain button for a place the visitor is in or at, such as a lift. */
  offer(text: string | null, f: () => void = () => {}) { this.near.onclick = f; if ((this.near.textContent || null) === text && !this.near.hidden === !!text) return; this.near.hidden = !text; this.near.textContent = text ?? ''; this.near.onclick = f; }
  say(title: string, text = '', seconds = 9) {
    this.caption.replaceChildren(el('strong', {}, title), text && ' ', text && el('span', {}, text) || '');
    this.caption.classList.add('on'); clearTimeout(this.captionTimer);
    this.captionTimer = window.setTimeout(() => this.caption.classList.remove('on'), seconds * 1000);
  }
}
