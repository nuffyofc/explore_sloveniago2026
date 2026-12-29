import * as THREE from 'three';
import { el } from './ui';
import { listen, Player, Speakers, type Song, type Spot3 } from './hifi';
import type { Home } from './home';
import { lang, t, type Key } from './i18n';
import { NAMES } from './lamps';
import { MUSIC, resolve, Screen, videos, type Set2 } from './screens';
import type { Sound } from './sound';

const D = new THREE.Vector3(), busy = (s: Deck) => !!s.player.song || !s.air.paused || !s.plain.paused;

/** Real television and radio for the apartment. Nothing is loaded until somebody switches it on. */
interface Station { name: string; url_resolved: string; country: string; countrycode: string; tags: string; bitrate: number }
const HOSTS = ['https://de1.api.radio-browser.info', 'https://at1.api.radio-browser.info', 'https://nl1.api.radio-browser.info'];
export interface Ear { cam: THREE.PerspectiveCamera; a: number; d: number; room: number; muted: boolean }
type Set_ = 'radio' | 'stereo' | 'square' | 'club';
interface Deck { air: HTMLAudioElement; plain: HTMLAudioElement; now: string; at: Speakers; home: number; player: Player; track: number }
/** 0 in the same open space, 1 behind closed walls. Rooms are numbered as in lamps.ts. */
const wall = (from: number, to: number) => { const open = [2, 3, 7], near = [1, 4, 5]; return from === to || (open.includes(from) && open.includes(to)) ? 0 : (open.includes(from) && near.includes(to)) || (near.includes(from) && open.includes(to)) ? 0.4 : 0.9; };
export class Media {
  private box = el('section', { class: 'media', hidden: true }); private list: Station[] = []; readonly screens: Record<Set2, Screen>;
  private sets: Record<Set_, Deck> | null = null; private files: { name: string; url: string }[] = []; private timer = 0; private liked: Station[] = (() => { try { const l = JSON.parse(localStorage.getItem('stations') ?? '[]') as Station[]; return Array.isArray(l) ? l.filter((s) => typeof s?.name === 'string' && s.url_resolved?.startsWith('https:')) : []; } catch { return []; } })();
  constructor(root: HTMLElement, private sound: Sound, private home: () => Home, private plaza: Spot3[], private dance: Spot3[]) {
    this.screens = { tv: new Screen('tv', root, () => {}), pc: new Screen('pc', root, () => {}) }; root.append(this.box); this.box.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') { this.close(); this.screens.tv.shrink(); this.screens.pc.shrink(); } });
  }
  get open() { return !this.box.hidden || this.screens.tv.big || this.screens.pc.big; }
  get playing() { return this.screens.tv.on || this.screens.pc.on || !!this.sets && (busy(this.sets.radio) || busy(this.sets.stereo)); }
  /** Music on the dance floor of Eda. */
  get club() { return !!this.sets && busy(this.sets.club); }
  party() { this.quiet('club'); const r = this.rig().club; r.player.play('party'); r.now = t('songParty'); }
  clubMenu() { this.close(); this.stereo('club'); }
  leaveClub() { this.quiet('club'); if (this.box.classList.contains('club')) this.close(); }
  hearClub(dt: number, e: { cam: Ear['cam']; muted: boolean }, away: number) { if (!this.sets || !this.club) return; const s = this.sets.club; if ((this.timer -= dt) < 0) { this.timer = 0.08; s.player.tick(); } e.cam.getWorldDirection(D); listen(this.sound.context!, e.cam.position, D); s.at.hear(away, false, e.muted); const p = this.dance[0], q = Math.hypot(p[0] - e.cam.position.x, p[2] - e.cam.position.z); s.plain.volume = e.muted ? 0 : Math.min(1, s.at.level / (1 + (q / 10) ** 2)) * (1 - away * 0.7); }
  get outside() { return !!this.sets && busy(this.sets.square); }
  /** Something turns on the record player. */
  get music() { return !!this.sets && busy(this.sets.stereo); }
  close() { this.box.hidden = true; this.box.replaceChildren(); }
  leave() { this.close(); this.screens.tv.off(); this.screens.pc.off(); this.quiet('radio'); this.quiet('stereo'); }
  private rig() {
    this.sound.start(); const c = this.sound.context!; if (!this.sets) { const h = this.home(), make = (k: Set_, spots: number[][], size: 'small' | 'room' | 'open', home: number): Deck => { const at = new Speakers(c, spots as Spot3[], size), air = new Audio(), plain = new Audio(); air.crossOrigin = 'anonymous'; air.preload = plain.preload = 'none'; c.createMediaElementSource(air).connect(at.input); air.addEventListener('ended', () => { const d = this.sets![k]; if (d.track >= 0) this.file(k, d.track + 1); }); return { air, plain, now: '', at, home, player: new Player(c, at.input), track: -1 }; }; this.sets = { radio: make('radio', [h.radioAt], 'small', 2), stereo: make('stereo', h.speakers, 'room', 3), square: make('square', this.plaza, 'open', 9), club: make('club', this.dance, 'room', 8) }; }
    return this.sets;
  }
  /** Every frame: where the listener stands and what is between them and each set. */
  hear(dt: number, e: Ear, at: 'flat' | 'street' | 'indoors') {
    if (this.sets && (this.playing || this.outside)) { if ((this.timer -= dt) < 0) { this.timer = 0.08; for (const s of Object.values(this.sets)) s.player.tick(); } e.cam.getWorldDirection(D); listen(this.sound.context!, e.cam.position, D); }
    if (this.sets && this.outside) { const s = this.sets.square, p = this.plaza[0], q = Math.hypot(p[0] - e.cam.position.x, p[2] - e.cam.position.z); s.at.hear(at === 'street' ? Math.min(0.9, q / 260) : 0.95, at === 'flat', e.muted); s.plain.volume = e.muted ? 0 : Math.min(1, s.at.level / (1 + (q / 22) ** 2)) * (at === 'street' ? 1 : 0.3); if (q > 900) this.quiet('square'); }
    if (at !== 'flat') return;
    const h = this.home(), out = e.room < 0; for (const [k, room] of [['tv', 3], ['pc', 1]] as const) { const s = this.screens[k]; if (!s.on) continue; s.place(dt, h.screens[k], e.cam, k === 'tv' ? e.a > 30.2 : e.a > 2.3 && e.a < 13.2 && e.d < 0.3); const c = h.screens[k][0], q = Math.hypot(c[0] - e.cam.position.x, c[2] - e.cam.position.z), v = (1 / (1 + (q / 6) ** 2) ** 0.7) * (out ? 0.3 : 1 - wall(room, e.room) * 0.75); s.volume(e.muted ? 0 : s.big ? 1 : v); }
    if (!this.sets) return; for (const s of [this.sets.radio, this.sets.stereo]) { const w = out ? 0 : wall(s.home, e.room); s.at.hear(w, out, e.muted); const p = s === this.sets.stereo ? h.speakers[0] : h.radioAt, q = Math.hypot(p[0] - e.cam.position.x, p[2] - e.cam.position.z); s.plain.volume = e.muted ? 0 : Math.min(1, s.at.level * (1 / (1 + (q / 8) ** 2)) * (out ? 0.35 : 1 - w * 0.7)); }
  }
  private show(kind: string, title: string, ...kids: Node[]) { this.box.className = `media ${kind}`; this.box.setAttribute('aria-label', title); this.box.replaceChildren(el('header', {}, el('h2', {}, title), el('button', { class: 'icon', 'aria-label': t('close'), onclick: () => this.close() }, '✕')), ...kids); this.box.hidden = false; }
  tv(page?: 'youtube') { this.close(); this.screens.tv.open(page); } pc() { this.close(); this.screens.pc.open(); }
  private tune(k: Set_, s: Station, say: (x: string) => void, dead: () => void) {
    this.quiet(k); const r = this.rig()[k], name = s.name.trim(), mine = r.now = `${name} …`; say(mine); const done = () => { if (r.now !== mine) return; r.now = name; say(`${t('nowOn')} ${name}`); };
    r.air.src = s.url_resolved; r.air.play().then(done).catch(() => { if (r.now !== mine) return; r.air.pause(); r.plain.src = s.url_resolved; r.plain.play().then(done).catch(() => { if (r.now !== mine) return; r.now = ''; say(t('deadStation')); dead(); }); }); // stations that do not allow it are played plainly
  }
  private quiet(k: Set_) { const r = this.sets?.[k]; if (!r) return; r.air.pause(); r.plain.pause(); r.now = ''; r.player.play(null); r.track = -1; }
  private file(k: Set_, i: number) { if (!this.files.length) return; this.quiet(k); const r = this.rig()[k]; r.track = i % this.files.length; const f = this.files[r.track]; r.air.src = f.url; r.now = f.name; void r.air.play().catch(() => { r.now = ''; }); if (this.box.classList.contains(k) && !this.box.hidden) this.stereo(k); }
  square() { this.close(); this.stereo('square'); }
  /** The stereo at home, or the loudspeakers on Bevkov trg. At home YouTube plays on the television that hangs between the loudspeakers. */
  stereo(k: Set_ = 'stereo') {
    const r = this.rig()[k], tv = this.screens.tv, flat = k === 'stereo', song = (s: Song, n: string) => el('button', { 'aria-pressed': String(r.player.song === s), onclick: () => { this.quiet(k); if (flat) tv.off(); r.player.play(s); r.now = n; this.stereo(k); } }, n), pick = el('input', { type: 'file', accept: 'audio/*', multiple: true, hidden: 'hidden' }), vol = el('input', { type: 'range', min: 0, max: 1.5, step: 0.05, 'aria-label': t('volume') }); vol.value = String(r.at.level); vol.addEventListener('input', () => { r.at.level = Number(vol.value); if (flat) tv.turn(Math.min(1, r.at.level)); });
    pick.addEventListener('change', () => { const l = [...(pick.files ?? [])]; if (!l.length) return; for (const f of this.files) URL.revokeObjectURL(f.url); this.files = l.map((f) => ({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) })); if (flat) tv.off(); this.file(k, 0); });
    const tube = (q: string) => { this.quiet('stereo'); this.quiet('radio'); tv.turn(Math.min(1, r.at.level)); const link = !!resolve(q, location.hostname, location.origin).talk; if (link && tv.start(q)) { this.stereo(k); return; } this.tv(); tv.go(link ? q : videos(q)); }, find = el('input', { type: 'search', spellcheck: 'false', enterkeyhint: 'search', placeholder: t('searchYoutube'), 'aria-label': t('searchYoutube') });
    const you = flat ? [el('form', { class: 'row', onsubmit: (e: Event) => { e.preventDefault(); if (find.value.trim()) tube(find.value.trim()); } }, find, el('button', { class: 'taxi' }, 'YouTube')), el('p', { class: 'chips' }, ...MUSIC.slice(0, 2).map(([n, id]) => el('button', { onclick: () => tube(`https://youtu.be/${id}`) }, `▶ ${n === 'Synthwave' ? n : t(n as Key)}`)))] : [];
    const now = r.now || (flat && tv.on ? tv.title || t('onTv') : '');
    this.show(`stereo ${k}`, t(flat ? 'stereo' : k === 'club' ? 'pickSong' : 'squareMusic'), el('p', { class: 'muted', role: 'status' }, now ? `${t('nowOn')} ${now}` : t('pickMusic')), ...you, el('div', { class: 'webtiles' }, ...(k === 'club' ? [song('party', t('songParty'))] : []), song('evening', t('songEvening')), song('bells', 'Jingle Bells'), song('silent', t('songSilent')), el('button', { onclick: () => pick.click() }, t('myMusic')), el('button', { onclick: () => this.radio(k) }, t('radio'))), pick, ...(this.files.length ? [el('ul', { class: 'list' }, ...this.files.map((f, i) => el('li', {}, el('button', { 'aria-pressed': String(i === r.track), onclick: () => { if (flat) tv.off(); this.file(k, i); } }, el('span', { class: 'name' }, f.name)))))] : []), el('label', { class: 'vol' }, el('span', {}, t('volume')), vol), el('footer', {}, el('button', { onclick: () => { this.quiet(k); if (flat) tv.off(); this.stereo(k); } }, t('radioOff'))));
  }
  /** Lights of every room: on or off, colour, strength. */
  lights(room: number) {
    const h = this.home().lamps, rows = NAMES.map((n, i) => ({ n, i })).sort((x, y) => Number(y.i === room) - Number(x.i === room)), again = () => { h.save(); this.lights(room); };
    const row = ({ n, i }: { n: Key; i: number }) => { const l = h.rooms[i], c = el('input', { type: 'color', 'aria-label': `${t(n)}: ${t('colour')}` }), p = el('input', { type: 'range', min: 0.1, max: 1.6, step: 0.05, 'aria-label': `${t(n)}: ${t('brightness')}` }); c.value = l.color; p.value = String(l.power); c.addEventListener('input', () => { l.color = c.value; l.on = true; h.save(); }); c.addEventListener('change', again); p.addEventListener('input', () => { l.power = Number(p.value); h.save(); }); const sw = el('button', { class: 'switch', role: 'switch', 'aria-checked': String(l.on), onclick: () => { l.on = !l.on; again(); } }, t(n)); return el('li', { class: i === room ? 'here' : '' }, sw, el('div', { class: 'dots' }, ...['#ffd9a8', '#ffffff', '#ff5a3c', '#ff4fa0', '#8b5cff', '#3f8cff', '#35d07f'].map((q) => el('button', { style: `background:${q}`, 'aria-label': q, 'aria-pressed': String(l.color === q), onclick: () => { l.color = q; l.on = true; again(); } })), c), p); };
    const all = (on: boolean) => () => { for (const l of h.rooms) l.on = on; again(); }, y = this.box.querySelector('ul')?.scrollTop ?? 0; this.show('lights', t('lights'), el('ul', { class: 'lamps' }, ...rows.map(row)), el('footer', {}, el('button', { onclick: all(true) }, t('allOn')), el('button', { onclick: all(false) }, t('allOff')), el('button', { 'aria-pressed': String(h.fairy), onclick: () => { h.fairy = !h.fairy; again(); } }, t('fairy')))); this.box.querySelector('ul')!.scrollTop = y;
  }
  radio(set: Set_ = 'radio') {
    const me_ = this.rig()[set], vol = el('input', { type: 'range', min: 0, max: 1.5, step: 0.05, 'aria-label': t('volume') }), list = el('ul', { class: 'list' }), state = el('p', { class: 'muted', role: 'status' }, me_.now ? `${t('nowOn')} ${me_.now}` : t('pickStation')), find = el('input', { type: 'search', placeholder: t('searchRadio'), 'aria-label': t('searchRadio') }), land = el('select', { 'aria-label': t('country') }), stop = el('button', { onclick: () => { this.quiet(set); state.textContent = t('pickStation'); } }, t('radioOff')), names = new Intl.DisplayNames([lang], { type: 'region' });
    for (const c of ['SI', 'IT', 'AT', 'HR', 'DE', 'FR', 'GB', 'IE', 'ES', 'PT', 'GR', 'RS', 'BA', 'HU', 'CZ', 'PL', 'NL', 'SE', 'NO', 'US', 'CA', 'BR', 'AR', 'MX', 'CU', 'JM', 'JP', 'KR', 'IN', 'AU', 'NZ', 'ZA', 'EG', 'TR']) land.append(el('option', { value: c }, names.of(c) ?? c)); land.append(el('option', { value: '' }, t('allCountries')));
    vol.value = String(me_.at.level); vol.addEventListener('input', () => { me_.at.level = Number(vol.value); });
    let timer = 0, turn = 0, tries = 0; const same = (a: Station, b: Station) => a.url_resolved === b.url_resolved, all = () => [...this.liked, ...this.list.filter((s) => !this.liked.some((q) => same(q, s)))];
    const like = (s: Station) => { this.liked = this.liked.some((q) => same(q, s)) ? this.liked.filter((q) => !same(q, s)) : [s, ...this.liked].slice(0, 30); try { localStorage.setItem('stations', JSON.stringify(this.liked)); } catch { /* private mode */ } const y = list.scrollTop; draw(); list.scrollTop = y; };
    const draw = () => { const l = all(); list.replaceChildren(...(l.length ? l.map((s) => { const on = this.liked.some((q) => same(q, s)); return el('li', { class: 'station' }, el('button', { onclick: () => { tries = 0; play(s); } }, el('span', { class: 'name' }, s.name.trim(), el('small', { class: 'muted' }, (s.tags ?? '').split(',').slice(0, 3).join(' · '))), el('span', { class: 'dist' }, s.countrycode)), el('button', { class: 'like', 'aria-pressed': String(on), 'aria-label': `${t('favourite')}: ${s.name.trim()}`, onclick: () => like(s) }, on ? '★' : '☆')); }) : [el('li', { class: 'muted' }, t('noStation'))])); };
    const play = (s: Station) => { if (set === 'stereo') this.screens.tv.off(); this.tune(set, s, (x) => { state.textContent = x; }, () => { const l = all(), n = l[l.findIndex((q) => same(q, s)) + 1]; if (n && tries++ < 4) play(n); }); }; // a silent station hands over to the next one
    const load = async () => { const me = ++turn; list.replaceChildren(el('li', { class: 'muted' }, t('loading'))); const q = new URLSearchParams({ hidebroken: 'true', order: 'clickcount', reverse: 'true', limit: '60', is_https: 'true' }); if (land.value) q.set('countrycode', land.value); if (find.value.trim()) q.set('name', find.value.trim()); for (const h of HOSTS) { try { const r = await fetch(`${h}/json/stations/search?${q}`, { signal: AbortSignal.timeout(6000) }); if (!r.ok) continue; const l = (await r.json()) as Station[]; if (me !== turn) return; this.list = l.filter((s) => s.url_resolved.startsWith('https:')); draw(); return; } catch { /* next one */ } } if (me === turn) list.replaceChildren(el('li', { class: 'muted' }, t('noRadio'))); };
    land.addEventListener('change', () => void load()); find.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(() => void load(), 350); });
    this.show('radio', t(set === 'stereo' ? 'stereo' : set === 'square' ? 'squareMusic' : set === 'club' ? 'pickSong' : 'radio'), state, el('div', { class: 'row' }, land, stop), find, list, el('label', { class: 'vol' }, el('span', {}, t('volume')), vol), ...(set === 'square' || set === 'club' ? [] : [el('footer', {}, el('button', { class: 'taxi', onclick: () => { this.quiet(set); this.tv(); this.screens.tv.go('https://radio.garden/'); } }, t('radioGarden')))])); if (this.list.length) draw(); else void load();
  }
}
