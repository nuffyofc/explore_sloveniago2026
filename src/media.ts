import * as THREE from 'three';
import { el } from './ui';
import { listen, Player, Speakers, type Song, type Spot3 } from './hifi';
import type { Home } from './home';
import { lang, t, type Key } from './i18n';
import { NAMES } from './lamps';
import { Screen, type Set2 } from './screens';
import type { Sound } from './sound';

const D = new THREE.Vector3();

/** Real television and radio for the apartment. Nothing is loaded until somebody switches it on. */
interface Station { name: string; url_resolved: string; country: string; countrycode: string; tags: string; bitrate: number }
const HOSTS = ['https://de1.api.radio-browser.info', 'https://at1.api.radio-browser.info', 'https://nl1.api.radio-browser.info'];
export interface Ear { cam: THREE.PerspectiveCamera; a: number; d: number; room: number; muted: boolean }
type Set_ = 'radio' | 'stereo';
/** 0 in the same open space, 1 behind closed walls. Rooms are numbered as in lamps.ts. */
const wall = (from: number, to: number) => { const open = [2, 3, 7], near = [1, 4, 5]; return from === to || (open.includes(from) && open.includes(to)) ? 0 : (open.includes(from) && near.includes(to)) || (near.includes(from) && open.includes(to)) ? 0.4 : 0.9; };
export class Media {
  private box = el('section', { class: 'media', hidden: true }); private list: Station[] = []; readonly screens: Record<Set2, Screen>;
  private sets: Record<Set_, { air: HTMLAudioElement; plain: HTMLAudioElement; now: string; at: Speakers | null; home: number }> | null = null; private player: Player | null = null; private files: { name: string; url: string }[] = []; private track = -1; private timer = 0;
  constructor(root: HTMLElement, private sound: Sound, private home: () => Home) {
    this.screens = { tv: new Screen('tv', root, () => {}), pc: new Screen('pc', root, () => {}) }; root.append(this.box); this.box.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') { this.close(); this.screens.tv.shrink(); this.screens.pc.shrink(); } });
  }
  get open() { return !this.box.hidden || this.screens.tv.big || this.screens.pc.big; }
  get playing() { return this.screens.tv.on || this.screens.pc.on || !!this.player?.song || !!this.sets && Object.values(this.sets).some((s) => !s.air.paused || !s.plain.paused); }
  /** Something turns on the record player. */
  get music() { return !!this.player?.song || !!this.sets && (!this.sets.stereo.air.paused || !this.sets.stereo.plain.paused); }
  close() { this.box.hidden = true; this.box.replaceChildren(); }
  leave() { this.close(); this.screens.tv.off(); this.screens.pc.off(); this.player?.play(null); if (this.sets) for (const s of Object.values(this.sets)) { s.air.pause(); s.plain.pause(); s.now = ''; } }
  private rig() {
    this.sound.start(); const c = this.sound.context!; if (!this.sets) { const h = this.home(), make = (spots: number[][], small: boolean, home: number) => { const at = new Speakers(c, spots as Spot3[], small), air = new Audio(), plain = new Audio(); air.crossOrigin = 'anonymous'; air.preload = plain.preload = 'none'; c.createMediaElementSource(air).connect(at.input); return { air, plain, now: '', at, home }; }; this.sets = { radio: make([h.radioAt], true, 2), stereo: make(h.speakers, false, 3) }; this.player = new Player(c, this.sets.stereo.at!.input); this.sets.stereo.air.addEventListener('ended', () => { if (this.track >= 0) this.file(this.track + 1); }); }
    return this.sets;
  }
  /** Every frame: where the listener stands and what is between them and each set. */
  hear(dt: number, e: Ear) {
    const h = this.home(), out = e.room < 0; for (const [k, room] of [['tv', 3], ['pc', 1]] as const) { const s = this.screens[k]; if (!s.on) continue; s.place(dt, h.screens[k], e.cam, k === 'tv' ? e.a > 30.2 : e.a > 2.3 && e.a < 13.2 && e.d < 0.3); const c = h.screens[k][0], q = Math.hypot(c[0] - e.cam.position.x, c[2] - e.cam.position.z), v = (1 / (1 + (q / 6) ** 2) ** 0.7) * (out ? 0.3 : 1 - wall(room, e.room) * 0.75); s.volume(e.muted ? 0 : s.big ? 1 : v); }
    if (!this.sets) return; const c = this.sound.context!; e.cam.getWorldDirection(D); listen(c, e.cam.position, D); for (const s of Object.values(this.sets)) { const w = out ? 0 : wall(s.home, e.room); s.at!.hear(w, out, e.muted); const p = s === this.sets.stereo ? h.speakers[0] : h.radioAt, q = Math.hypot(p[0] - e.cam.position.x, p[2] - e.cam.position.z); s.plain.volume = e.muted ? 0 : Math.min(1, s.at!.level * (1 / (1 + (q / 8) ** 2)) * (out ? 0.35 : 1 - w * 0.7)); }
    if ((this.timer -= dt) < 0) { this.timer = 0.08; this.player?.tick(); }
  }
  private show(kind: string, title: string, ...kids: Node[]) { this.box.className = `media ${kind}`; this.box.setAttribute('aria-label', title); this.box.replaceChildren(el('header', {}, el('h2', {}, title), el('button', { class: 'icon', 'aria-label': t('close'), onclick: () => this.close() }, '✕')), ...kids); this.box.hidden = false; }
  tv() { this.close(); this.screens.tv.open(); } pc() { this.close(); this.screens.pc.open(); }
  private tune(k: Set_, s: Station, say: (x: string) => void) {
    const r = this.rig()[k]; if (k === 'stereo') { this.player!.play(null); this.track = -1; } r.plain.pause(); r.now = ''; say(`${s.name.trim()} …`); const done = () => { r.now = s.name.trim(); say(`${t('nowOn')} ${r.now}`); };
    r.air.src = s.url_resolved; r.air.play().then(done).catch(() => { r.air.pause(); r.plain.src = s.url_resolved; r.plain.play().then(done).catch(() => say(t('deadStation'))); }); // stations that do not allow it are played plainly
  }
  private quiet(k: Set_) { const r = this.sets?.[k]; if (r) { r.air.pause(); r.plain.pause(); r.now = ''; } if (k === 'stereo') { this.player?.play(null); this.track = -1; } }
  private file(i: number) { if (!this.files.length) return; const r = this.rig().stereo; this.player!.play(null); r.plain.pause(); this.track = i % this.files.length; const f = this.files[this.track]; r.air.src = f.url; r.now = f.name; void r.air.play().catch(() => { r.now = ''; }); if (this.box.classList.contains('stereo') && !this.box.hidden) this.stereo(); }
  stereo() {
    const r = this.rig().stereo, song = (k: Song, n: string) => el('button', { 'aria-pressed': String(this.player!.song === k), onclick: () => { this.quiet('stereo'); this.player!.play(k); r.now = n; this.stereo(); } }, n), pick = el('input', { type: 'file', accept: 'audio/*', multiple: true, hidden: 'hidden' }), vol = el('input', { type: 'range', min: 0, max: 1.5, step: 0.05, 'aria-label': t('volume') }); vol.value = String(r.at!.level); vol.addEventListener('input', () => { r.at!.level = Number(vol.value); });
    pick.addEventListener('change', () => { const l = [...(pick.files ?? [])]; if (!l.length) return; for (const f of this.files) URL.revokeObjectURL(f.url); this.files = l.map((f) => ({ name: f.name.replace(/\.[^.]+$/, ''), url: URL.createObjectURL(f) })); this.file(0); });
    this.show('stereo', t('stereo'), el('p', { class: 'muted', role: 'status' }, r.now ? `${t('nowOn')} ${r.now}` : t('pickMusic')), el('div', { class: 'webtiles' }, song('evening', t('songEvening')), song('bells', 'Jingle Bells'), song('silent', t('songSilent')), el('button', { onclick: () => pick.click() }, t('myMusic')), el('button', { onclick: () => this.radio('stereo') }, t('radio'))), pick, ...(this.files.length ? [el('ul', { class: 'list' }, ...this.files.map((f, i) => el('li', {}, el('button', { 'aria-pressed': String(i === this.track), onclick: () => this.file(i) }, el('span', { class: 'name' }, f.name)))))] : []), el('label', { class: 'vol' }, el('span', {}, t('volume')), vol), el('footer', {}, el('button', { onclick: () => { this.quiet('stereo'); this.stereo(); } }, t('radioOff'))));
  }
  /** Lights of every room: on or off, colour, strength. */
  lights(room: number) {
    const h = this.home().lamps, rows = NAMES.map((n, i) => ({ n, i })).sort((x, y) => Number(y.i === room) - Number(x.i === room)), again = () => { h.save(); this.lights(room); };
    const row = ({ n, i }: { n: Key; i: number }) => { const l = h.rooms[i], c = el('input', { type: 'color', 'aria-label': `${t(n)}: ${t('colour')}` }), p = el('input', { type: 'range', min: 0.1, max: 1.6, step: 0.05, 'aria-label': `${t(n)}: ${t('brightness')}` }); c.value = l.color; p.value = String(l.power); c.addEventListener('input', () => { l.color = c.value; l.on = true; h.save(); }); c.addEventListener('change', again); p.addEventListener('input', () => { l.power = Number(p.value); h.save(); }); const sw = el('button', { class: 'switch', role: 'switch', 'aria-checked': String(l.on), onclick: () => { l.on = !l.on; again(); } }, t(n)); return el('li', { class: i === room ? 'here' : '' }, sw, el('div', { class: 'dots' }, ...['#ffd9a8', '#ffffff', '#ff5a3c', '#ff4fa0', '#8b5cff', '#3f8cff', '#35d07f'].map((q) => el('button', { style: `background:${q}`, 'aria-label': q, 'aria-pressed': String(l.color === q), onclick: () => { l.color = q; l.on = true; again(); } })), c), p); };
    const all = (on: boolean) => () => { for (const l of h.rooms) l.on = on; again(); }, y = this.box.querySelector('ul')?.scrollTop ?? 0; this.show('lights', t('lights'), el('ul', { class: 'lamps' }, ...rows.map(row)), el('footer', {}, el('button', { onclick: all(true) }, t('allOn')), el('button', { onclick: all(false) }, t('allOff')), el('button', { 'aria-pressed': String(h.fairy), onclick: () => { h.fairy = !h.fairy; again(); } }, t('fairy')))); this.box.querySelector('ul')!.scrollTop = y;
  }
  radio(set: Set_ = 'radio') {
    const me_ = this.rig()[set], list = el('ul', { class: 'list' }), state = el('p', { class: 'muted', role: 'status' }, me_.now ? `${t('nowOn')} ${me_.now}` : t('pickStation')), find = el('input', { type: 'search', placeholder: t('searchRadio'), 'aria-label': t('searchRadio') }), land = el('select', { 'aria-label': t('country') }), stop = el('button', { onclick: () => { this.quiet(set); state.textContent = t('pickStation'); } }, t('radioOff')), names = new Intl.DisplayNames([lang], { type: 'region' });
    for (const c of ['SI', 'IT', 'AT', 'HR', 'DE', 'FR', 'GB', 'IE', 'ES', 'PT', 'GR', 'RS', 'BA', 'HU', 'CZ', 'PL', 'NL', 'SE', 'NO', 'US', 'CA', 'BR', 'AR', 'MX', 'CU', 'JM', 'JP', 'KR', 'IN', 'AU', 'NZ', 'ZA', 'EG', 'TR']) land.append(el('option', { value: c }, names.of(c) ?? c)); land.append(el('option', { value: '' }, t('allCountries')));
    let timer = 0, turn = 0; const draw = () => list.replaceChildren(...(this.list.length ? this.list.map((s) => el('li', {}, el('button', { onclick: () => play(s) }, el('span', { class: 'name' }, s.name.trim(), el('small', { class: 'muted' }, s.tags.split(',').slice(0, 3).join(' · '))), el('span', { class: 'dist' }, s.countrycode)))) : [el('li', { class: 'muted' }, t('noStation'))]));
    const play = (s: Station) => this.tune(set, s, (x) => { state.textContent = x; });
    const load = async () => { const me = ++turn; list.replaceChildren(el('li', { class: 'muted' }, t('loading'))); const q = new URLSearchParams({ hidebroken: 'true', order: 'clickcount', reverse: 'true', limit: '60', is_https: 'true' }); if (land.value) q.set('countrycode', land.value); if (find.value.trim()) q.set('name', find.value.trim()); for (const h of HOSTS) { try { const r = await fetch(`${h}/json/stations/search?${q}`, { signal: AbortSignal.timeout(6000) }); if (!r.ok) continue; const l = (await r.json()) as Station[]; if (me !== turn) return; this.list = l.filter((s) => s.url_resolved.startsWith('https:')); draw(); return; } catch { /* next one */ } } if (me === turn) list.replaceChildren(el('li', { class: 'muted' }, t('noRadio'))); };
    land.addEventListener('change', () => void load()); find.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(() => void load(), 350); });
    this.show('radio', t(set === 'stereo' ? 'stereo' : 'radio'), state, el('div', { class: 'row' }, land, stop), find, list, el('footer', {}, el('button', { class: 'taxi', onclick: () => { this.quiet(set); window.open('https://radio.garden/', 'radio', 'popup,width=1000,height=700,noopener'); } }, t('radioGarden')))); if (this.list.length) draw(); else void load();
  }
}
