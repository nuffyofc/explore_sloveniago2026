import '@fontsource-variable/familjen-grotesk/wght.css';
import './style.css';
import * as THREE from 'three';
import { loadCity, type City, type Place } from './data';
import { withLooks } from './looks';
import { t } from './i18n';
import { loadSurfaces } from './materials';
import { Finish } from './post';
import { Scenery, type Quality } from './scenery';
import { env, Rain, Sky } from './sky';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { Taxi } from './taxi';
import { UI, type SkyState } from './ui';
import { along, World } from './world';
import { Bike } from './bike';
import { cityOf } from './cities';
import { EDA } from './landmarks';
import { FarLights } from './lights';
import { Meadow } from './meadow';
import { Media } from './media';
import { Home } from './home';
import { People } from './people';
import { Railcar } from './rail';
import { Bevkov, JUKEBOX, PLAZA } from './bevkov';
import { Fireworks } from './fireworks';
import { hits } from './screens';
import { Sound } from './sound';
import { Eda } from './eda';
import { Rooms } from './rooms';
import { Baths } from './baths';
import { Flats } from './flats';
import { Counter, Purse, type Item } from './goods';
import { Lift, type Stop } from './lift';
import { CLUB, LIFT_DOORS, Mall } from './mall';
import { Office } from './office';
import { Film } from './film';
import { waters } from './pond';
import { visits } from './visits';
import { Grass } from './grass';
import { BORDER_VIEW, Scenes } from './scenes';
import { Traffic } from './traffic';
import { Climate, realWeather } from './weather';

const touch = matchMedia('(pointer: coarse)').matches;
const phone = touch || Math.min(screen.width, screen.height) < 600;
const Q: Quality = phone
  ? { phone, view: 560, near: 30, hiTex: 1024, loTex: 128, shadows: false, rich: false }
  : { phone, view: 1050, near: 90, hiTex: 2048, loTex: 256, shadows: true, rich: true };
const EYE = 1.68;

async function boot() {
  const bar = document.querySelector<HTMLElement>('#load i')!, text = document.querySelector<HTMLElement>('#load p')!;
  text.textContent = t('loading');
  try { start(await loadCity((s) => { bar.style.scale = `${s} 1`; }).then(withLooks)); document.getElementById('load')!.remove(); }
  catch (e) {
    console.error(e); text.textContent = t('failed'); bar.parentElement!.remove();
    const b = document.createElement('button'); b.textContent = t('retry'); b.onclick = () => location.reload(); text.after(b);
  }
}

function start(city: City) {
  const world = new World(city), canvas = document.getElementById('view') as HTMLCanvasElement;
  const gl = new THREE.WebGLRenderer({ canvas, antialias: phone, powerPreference: 'high-performance' });
  let ratio = Math.min(devicePixelRatio, phone ? 1.5 : 1.75);
  gl.setPixelRatio(ratio); gl.shadowMap.enabled = Q.shadows; gl.shadowMap.type = THREE.PCFShadowMap; gl.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(68, 1, 0.12, 32000), fog = new THREE.Fog('#fff', 1, 2);
  cam.rotation.order = 'YXZ'; scene.fog = fog;
  const air: SkyState = { hour: 10.5, clouds: 0.25, rain: 0, fog: 0, wind: 0.2, auto: true, season: 0, era: 0, cycle: true, dayMinutes: 24 };
  const sky = new Sky(gl, scene), rain = new Rain(phone ? 2500 : 7000), sun = new SunLight('#fff', 3);
  if (Q.shadows) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.far = 260; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.06; }
  const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy()), scenery = new Scenery(city, world, Q, aniso), taxi = new Taxi(world), eda = new Eda(), traffic = new Traffic(world, phone), grass = new Grass(world, phone), rooms = new Rooms(world, phone), scenes = new Scenes(world), bevkov = new Bevkov(world, phone), fireworks = new Fireworks(world, phone, (after, x, z, far) => sound.boom(after, x, z, far)), film = new Film(world), climate = new Climate(), bike = new Bike(world), rail = new Railcar(world, phone, city.places.find((p) => p.id === 'kolodvor')!), far = new FarLights(city, world, phone), meadow = new Meadow(world, phone), sound = new Sound(), media: Media = new Media(document.getElementById('ui')!, sound, () => home, PLAZA, CLUB);
  let people: People | null = null; void scenery.shops.done.then(() => { people = new People(city, world, scenery.shops.list.map((f) => ({ x: f.x, z: f.z, nx: f.nx, nz: f.nz, kind: scenery.shops.kindOf(f) })), phone); scene.add(people.group); });
  let zoom = 1, zoomGoal = 1; const home: Home = new Home({ tv: () => media.tv(), radio: () => media.radio(), pc: () => media.pc(), stereo: () => media.stereo(), lights: () => media.lights(home.lamps.at(...eda.spot)), scope: () => { zoomGoal = zoomGoal > 2 ? 1 : 7; } }, phone); home.munch = (k) => sound.taste(k);
  // ---------- Eda: ground floor, storeys, lift ----------
  const mall = new Mall(world, rooms), baths = new Baths(rooms), flats = new Flats(rooms), office = new Office(rooms), purse = new Purse(), root = document.getElementById('ui')!; Object.assign(rooms.halls, { mall, baths, flats, office });
  const counter = new Counter(root, purse, { sound: (k) => (k === 'bite' || k === 'sip' ? sound.taste(k) : sound.play(k)), use: (u) => { if (u === 'round') mall.round(); } });
  const lift = new Lift({ street: { ...eda.sills.street, deep: 0.54 }, mall: { sill: LIFT_DOORS.mall, yaw: LIFT_DOORS.yaw, deep: 0.78 }, gallery: { sill: LIFT_DOORS.gallery, yaw: LIFT_DOORS.yaw, deep: 0.33 }, office: eda.sills.up(office.F), flats: eda.sills.up(flats.F), baths: eda.sills.up(baths.F), home: eda.sills.up(EDA.floor) }, { sill: LIFT_DOORS.shaft, yaw: LIFT_DOORS.yaw }, root);
  const slip = { x: 0, y: 0, z: 0 }; let aim: number | null = null, sat0: number | null = null;
  eda.refine(rooms);
  /** Steps into the lift on this floor; the panel asks where to. */
  const callLift = (from: Stop) => { if (eda.inside === 'lift' || lift.riding) return; home.close(); media.close(); counter.close(); zoomGoal = 1; const x = me.x, y = me.y, z = me.z; eda.inside = 'lift'; const yaw = lift.open(from), p = lift.ride(0); slip.x = x - p.x; slip.y = y - (p.y); slip.z = z - p.z; aim = yaw + 0.2; };
  const appear = (to: Stop) => { if (to === 'mall' || to === 'gallery') { rooms.enter('mall'); mall.put(1.25, 3.8, to === 'gallery' ? 1 : 0); } else if (to === 'street' || to === 'home') { rooms.leave(); } else rooms.enter(to); };
  /** Out of the cabin, onto the floor. */
  const arrive = (to: Stop) => { const x = me.x, y = me.y, z = me.z; if (to === 'home') eda.arrive(); else eda.inside = null; const p = to === 'home' ? eda.at : to === 'street' ? [eda.outside.x, world.ground(eda.outside.x, eda.outside.z), eda.outside.z] : rooms.at; me.x = p[0]; me.y = p[1]; me.z = p[2]; slip.x = x - p[0]; slip.y = y - p[1]; slip.z = z - p[2]; aim = null; ui.say(t(({ home: 'floorHome', baths: 'floorBaths', flats: 'floorFlats', office: 'floorOffice', gallery: 'floorGallery', mall: 'floorMall', street: 'floorStreet' } as const)[to]), '', 2.5); };
  lift.act = { depart: () => { rooms.leave(); media.leave(); media.leaveClub(); }, appear, sound: (k) => sound.play(k), back: () => { if (lift.riding || eda.inside !== 'lift') return; const at = lift.from; lift.stop(); arrive(at); } };
  mall.use = { counter, say: (a, b) => ui.say(a, b, 7), music: () => media.clubMenu(), party: () => media.party(), playing: () => media.club, go: (id) => enter(id), lift: (from) => callLift(from) };
  for (const [s, id] of [[baths, 'baths'], [flats, 'flats'], [office, 'office']] as const) s.use = { lift: () => callLift(id), say: (a, b) => ui.say(a, b ?? '', 4), counter: (title, l) => counter.show(title, l as Item[]), sound: (k) => sound.play(k === 'dryer' ? 'click' : k) };
  office.keys = () => (keys.has('KeyW') || keys.has('ArrowUp') || stick.y < -0.3 ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') || stick.y > 0.3 ? 1 : 0);
  /** Everything of Eda that has to stop when the visitor is taken elsewhere. */
  const quitEda = () => { lift.stop(); counter.close(); media.leaveClub(); eda.leave(); };
  const roomOffer = () => (mode !== 'walk' || fly || eda.inside ? null : rooms.hall ? rooms.hall.offer() : ((q) => q && { text: t(q.text), go: () => enter(q.go) })(rooms.offer(me.x, me.z)) ?? (!rooms.inside && mall.near(me.x, me.z) ? { text: t('enter_mall'), go: () => enter('mall') } : null));
  sky.base = city.base ?? 0;
  scene.add(sky.dome, sun, rain.mesh, scenery.group, taxi.car, eda.group, traffic.group, grass.mesh, rooms.group, scenes.group, bevkov.group, fireworks.group, bike.car, rail.group, far.points, meadow.group, home.group, mall.group, baths.group, flats.group, office.group, lift.group, counter.group);
  waters.phone = phone; loadSurfaces(!phone, aniso).catch((e) => console.error('surfaces', e)); // the city still works without them
  let finish: Finish | null = phone ? null : new Finish(gl, scene, cam);

  // ---------- visitor ----------
  const me = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const VIEWS = ['film', 'seat', 'close', 'top'] as const; let shot = 0, zoomOut = 1; // V goes through them
  let mode: 'walk' | 'taxi' | 'bike' | 'train' = 'walk', first = false, inside = false, lookYaw = 0, lookPitch = -0.04, wait = 0, idleLook = 0;
  let tour: Place[] = [];
  const told = new Set<string>(); let filmPause = 0; // a drag takes the camera over for a while
  let settle = true; // the outside camera starts in place, then follows softly
  const byId = (id: string) => city.places.find((p) => p.id === id)!;

  let fly = false; const speed = new THREE.Vector3();
  /** Free camera: leaves the ground, and puts the visitor back on it. */
  const setFly = (on: boolean) => {
    if (on === fly) return; if (on) { tour = []; leave(); quitEda(); rooms.leave(); me.y += 6; } else { [me.x, me.z] = world.standNear(me.x, me.z); me.y = world.ground(me.x, me.z); me.pitch = Math.max(-0.2, Math.min(0.2, me.pitch)); } fly = on; speed.set(0, 0, 0);
  };
  const stand = (p: Place) => {
    fly = false; quitEda(); rooms.leave();
    const size = p.cat === 'stop' || p.cat === 'road' ? 0 : world.sizeAt(p.x, p.z);
    [me.x, me.z] = p.view ?? (size ? world.viewOf(p.x, p.z, size) : world.standNear(p.x, p.z));
    me.y = world.floor(me.x, me.z, world.ground(me.x, me.z)); me.yaw = Math.atan2(p.x - me.x, -(p.z - me.z)); me.pitch = Math.min(0.42, Math.max(-0.1, Math.atan2(world.ground(p.x, p.z) - me.y, Math.hypot(p.x - me.x, p.z - me.z)) + (size ? 0.09 : 0.03)));
  };
  const mount = () => { if (mode === 'bike') return; tour = []; leave(); if (eda.inside || rooms.inside) return; if (fly) setFly(false); bike.start(me.x, me.z, me.yaw); mode = 'bike'; lookYaw = 0; lookPitch = -0.04; settle = true; bike.first(first); ui.say(t('bike'), t(touch ? 'bikeTouch' : 'bikeHelp'), 5); };
  const dismount = () => { const c = bike.car.position, h = bike.heading, [x, z] = world.slide(c.x, c.z, Math.cos(h) * 1.2, Math.sin(h) * 1.2, 0.42, c.y); mode = 'walk'; me.x = x; me.z = z; me.y = world.floor(x, z, c.y); me.yaw = h + lookYaw; me.pitch = 0; bike.stop(); ui.setBike(null); };
  const bikeTo = (p: Place) => { mount(); if (mode === 'bike' && !bike.go(p)) ui.say(t('noRoute')); };
  // ---------- on the train ----------
  const TV = ['seat', 'cab', 'out', 'side'] as const; let tv: (typeof TV)[number] = 'seat', sat = -1; const on = { u: 0, o: 0 }, post = new THREE.Vector3(1e9, 0, 0), spot3 = new THREE.Vector3();
  const sitAt = (i: number) => { sat = ((i % rail.seats.length) + rail.seats.length) % rail.seats.length; const s = rail.seats[sat]; on.u = s.u; on.o = s.o; lookYaw = (s.face > 0 ? 0 : Math.PI) + Math.sign(s.o) * s.face * 0.85; lookPitch = -0.02; tv = 'seat'; };
  const nearSeat = () => { let b = 1.1, r = -1; rail.seats.forEach((s, i) => { const d = Math.hypot(s.u - on.u, s.o - on.o); if (d < b) { b = d; r = i; } }); return r; };
  const board = () => { if (mode === 'train') return; tour = []; media.leave(); if (eda.inside) { home.close(); quitEda(); } const o = rooms.leave(); if (o) { me.x = o.x; me.z = o.z; } if (fly) setFly(false); leave(); mode = 'train'; rail.auto = true; rail.push = 0; sitAt(Math.floor(rail.seats.length * 0.16)); settle = true; ui.closeCard(); ui.say(`${t('trainTo')}: ${rail.next}`, touch ? '' : t('trainHelp'), 6); };
  const alight = () => { if (!rail.atStop) rail.arrive(); const e = rail.exit(on.u); rail.auto = true; rail.push = 0; rail.wait = Math.max(rail.wait, 14); mode = 'walk'; [me.x, me.z] = [e.x, e.z]; me.y = world.floor(e.x, e.z, e.y); me.yaw = e.yaw; me.pitch = 0; ui.setTrain(null); };
  const levers = () => { rail.auto = !rail.auto; rail.push = 0; if (!rail.auto) { tv = 'cab'; lookYaw = 0; lookPitch = -0.06; ui.say(t('trainDrive'), t(touch ? 'trainTouch' : 'trainKeys'), 6); } else rail.wait = rail.atStop ? 4 : 0; };
  const leave = (p?: Place) => {
    if (mode === 'train') { alight(); if (p) stand(p); return; }
    if (mode === 'bike') { dismount(); if (p) stand(p); return; } if (mode !== 'taxi') return;
    const c = taxi.car.position, h = taxi.heading;
    mode = 'walk'; taxi.stop(); ui.setRide(null);
    if (p) stand(p);
    else { [me.x, me.z] = world.standNear(c.x + Math.cos(h) * 3, c.z + Math.sin(h) * 3); me.y = world.floor(me.x, me.z, c.y); me.yaw = h + lookYaw; me.pitch = 0; }
  };
  const ride = (p: Place) => {
    if (mode === 'bike') dismount(); if (mode === 'train') alight(); fly = false; { const o = rooms.leave(); if (o) { me.x = o.x; me.z = o.z; me.y = world.ground(o.x, o.z); } } const from = mode === 'taxi' ? taxi.car.position : me;
    if (!taxi.go(from.x, from.z, p)) { ui.say(t('noRoute')); return false; }
    mode = 'taxi'; lookYaw = 0; lookPitch = -0.04; wait = 0; filmPause = 0; film.restart(); quitEda(); { const o = rooms.leave(); if (o) { me.x = o.x; me.z = o.z; } } taxi.seat(inside); ui.closeCard();
    return true;
  };
  /** Through a door, with a short blink. null goes back to the street. */
  const enter = (id: string | null) => {
    document.body.classList.add('blink'); setTimeout(() => {
      fly = false; tour = []; leave(); media.leave(); media.leaveClub(); counter.close(); lift.stop(); aim = null; slip.x = slip.y = slip.z = 0; home.close(); zoomGoal = 1;
      if (id === 'eda') { rooms.leave(); eda.enter(); me.yaw = eda.yaw; } else if (id) { quitEda(); me.yaw = rooms.enter(id); } else { const o = rooms.leave(); if (o) { [me.x, me.z] = world.standNear(o.x, o.z); me.y = world.ground(me.x, me.z); me.yaw += Math.PI; } }
      me.pitch = 0; document.body.classList.remove('blink');
    }, 220);
  };
  const nextView = () => { if (mode === 'train') { tv = TV[(TV.indexOf(tv) + 1) % TV.length]; settle = true; post.x = 1e9; if (tv === 'seat' && sat >= 0) sitAt(sat); else { lookYaw = tv === 'seat' ? lookYaw : 0; lookPitch = tv === 'cab' ? -0.06 : -0.04; } return; } if (mode === 'bike') { first = !first; bike.first(first); lookYaw = 0; lookPitch = -0.04; settle = true; return; } shot = (shot + 1) % VIEWS.length; inside = VIEWS[shot] === 'seat'; filmPause = 0; film.restart(); taxi.seat(inside); lookYaw = 0; lookPitch = -0.04; settle = true; };
  const nextStop = () => {
    const c = taxi.car.position;
    tour.sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z));
    while (tour.length) if (ride(tour.shift()!)) return;
    ui.say(t('tourDone')); leave();
  };

  let roadMap: ReturnType<World['network']> | null = null;
  const ui = new UI(city, {
    startWalk: () => {},
    startTour: () => { told.clear(); tour = city.places.filter((p) => p.cat === 'sight'); if (mode === 'walk') taxi.car.position.set(me.x, me.y, me.z); nextStop(); },
    taxi: (p) => { tour = []; ride(p); },
    jump: (p) => { tour = []; leave(); stand(p); },
    bike: () => (mode === 'bike' ? dismount() : mount()), bikeTo, train: () => (mode === 'train' ? alight() : board()), trainAuto: () => levers(), trainSeat: () => sitAt((sat < 0 ? nearSeat() : sat) + 5), horn: () => sound.horn(), sound: () => { sound.toggle(); return sound.on; }, quiet: () => !sound.on,
    bikeAuto: () => { if (bike.track) { bike.track = null; bike.target = null; return; } const c = bike.car.position, l = city.places.filter((p) => p.cat === 'sight' && Math.hypot(p.x - c.x, p.z - c.z) > 260).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z)).slice(0, 6), p = l[Math.floor(Math.random() * l.length)]; if (p) bikeTo(p); },
    faster: () => { taxi.boost = taxi.boost === 1 ? 2 : taxi.boost === 2 ? 4 : 1; },
    skip: () => { wait = Math.min(wait, 0.1); taxi.skip(); },
    getOut: () => { tour = []; leave(); },
    trip: (a, b, cycle) => { tour = []; if (a) { leave(); stand(a); me.x = a.x; me.z = a.z; me.y = world.ground(a.x, a.z); settle = true; } if (cycle) bikeTo(b); else ride(b); },
    snap: (x, z) => world.snap(x, z), plan: (a, b) => world.plan(a ?? (mode === 'taxi' ? taxi.car.position : me), b), network: () => (roadMap ??= world.network()), streets: () => world.streets(),
    view: () => nextView(),
    fly: () => setFly(!fly),
    enter: (id) => enter(id),
    weather: async () => { Object.assign(air, await realWeather(), { auto: false, season: seasonNow() }); },
    era: () => { if (air.era && Math.hypot(me.x - BORDER_VIEW.x, me.z - BORDER_VIEW.z) > 260) { tour = []; leave(); quitEda(); me.x = BORDER_VIEW.x; me.z = BORDER_VIEW.z; me.y = world.ground(me.x, me.z); me.yaw = -2.1; me.pitch = 0; } },
    here: () => (mode === 'train' ? { x: me.x, z: me.z, heading: me.yaw } : mode === 'bike' ? { x: me.x, z: me.z, heading: bike.heading + lookYaw } : mode === 'taxi' ? { x: taxi.car.position.x, z: taxi.car.position.z, heading: taxi.heading + lookYaw } : { x: me.x, z: me.z, heading: me.yaw }),
  }, touch, air);
  const seasonNow = () => { const m = new Date().getMonth(); return m === 11 || m < 2 ? 2 : m > 8 ? 1 : 0; };
  const asked = new URLSearchParams(location.search).get('place');
  stand(byId(city.places.some((p) => p.id === asked) ? asked! : 'bevkov-trg'));
  ui.showIntro(); visits((v) => ui.setVisits(v));

  // ---------- controls ----------
  const keys = new Set<string>(), stick = { id: -1, x0: 0, y0: 0, x: 0, y: 0 }, knob = document.getElementById('stick')!;
  addEventListener('keydown', (e) => { const f = (e.target as HTMLElement).closest('input'); if (!f || (f.type !== 'search' && !e.code.startsWith('Arrow'))) { keys.add(e.code); if (e.code.startsWith('Arrow') && !ui.busy) e.preventDefault(); } });
  let doze = 0; const wake = () => { document.body.classList.add('awake'); clearTimeout(doze); doze = window.setTimeout(() => document.body.classList.remove('awake'), 3500); }; // ride buttons come back while somebody touches something
  for (const k of ['pointermove', 'pointerdown', 'keydown'] as const) addEventListener(k, wake, { passive: true });
  addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && mode === 'taxi' && !ui.busy && !(e.target as HTMLElement).closest('input')) nextView(); if (e.code === 'KeyM' && !e.repeat && ui.started && !ui.busy && !(e.target as HTMLElement).closest('input')) ui.openMenu(); if (e.code === 'KeyF' && !e.repeat && ui.started && !ui.busy && mode !== 'train' && !(e.target as HTMLElement).closest('input')) setFly(!fly); if (e.code === 'KeyE' && !fly && !e.repeat && mode === 'walk' && !ui.busy && !eda.inside && !counter.open && !media.open && !(e.target as HTMLElement).closest('input')) { const q = roomOffer(); if (q) { e.stopImmediatePropagation(); q.go(); return; } } if (e.code === 'KeyE' && !fly && !e.repeat && !ui.busy && !rooms.inside && eda.atLift(me.x, me.z) && mode === 'walk') { e.stopImmediatePropagation(); callLift(eda.inside ? 'home' : 'street'); } });
  addEventListener('keydown', (e) => { if (e.repeat || !ui.started || ui.busy || media.open || (e.target as HTMLElement).closest('input, select')) return; if (e.code === 'KeyB' && !eda.inside && !rooms.inside) { if (mode === 'bike') dismount(); else mount(); } if (e.code === 'KeyV' && (mode === 'bike' || mode === 'train')) nextView(); if (mode === 'train') { if (e.code === 'KeyH') sound.horn(); if (e.code === 'KeyE' && tv === 'seat') { if (sat >= 0) sat = -1; else { const i = nearSeat(); if (i >= 0) sitAt(i); } } return; } if (e.code === 'KeyE' && mode === 'walk' && !eda.inside && !rooms.inside && !fly) { if (byTrain()) board(); else if (byMusic()) media.square(); } if (e.code === 'KeyE' && eda.inside === 'flat' && !eda.atLift(me.x, me.z)) homeOffer()?.go(); });
  for (const k of ['pointerdown', 'keydown'] as const) addEventListener(k, () => { if (sound.on) sound.start(); }, { passive: true });
  const byTrain = () => rail.atStop && rail.gap(me.x, me.z) < 5.5;
  const byMusic = () => Math.hypot(me.x - JUKEBOX[0], me.z - JUKEBOX[1]) < 3.4;
  const homeOffer = () => (eda.inside === 'flat' ? home.offer(eda.spot[0], eda.spot[1]) : null);
  canvas.addEventListener('wheel', (e) => { if (mode === 'walk' || (mode === 'bike' && first)) zoomGoal = Math.min(9, Math.max(1, zoomGoal * (e.deltaY < 0 ? 1.18 : 1 / 1.18))); else if (mode === 'bike') zoomOut = Math.min(2.6, Math.max(0.6, zoomOut * (e.deltaY > 0 ? 1.1 : 1 / 1.1))); if ((mode === 'taxi' && shot > 1) || (mode === 'train' && tv === 'out')) zoomOut = Math.min(2.6, Math.max(0.6, zoomOut * (e.deltaY > 0 ? 1.1 : 1 / 1.1))); }, { passive: true });
  addEventListener('keyup', (e) => keys.delete(e.code));
  const drags = new Map<number, [number, number]>();
  addEventListener('blur', () => { keys.clear(); drags.clear(); release(); });
  const release = () => { stick.id = -1; stick.x = stick.y = 0; knob.classList.remove('on'); };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch' && mode !== 'taxi' && stick.id < 0 && e.clientX < innerWidth * 0.45) {
      Object.assign(stick, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
      knob.style.left = `${e.clientX}px`; knob.style.top = `${e.clientY}px`; knob.classList.add('on'); knob.style.setProperty('--x', '0px'); knob.style.setProperty('--y', '0px');
    } else drags.set(e.pointerId, [e.clientX, e.clientY]);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.id) {
      let x = (e.clientX - stick.x0) / 48, y = (e.clientY - stick.y0) / 48; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      stick.x = x; stick.y = y; knob.style.setProperty('--x', `${x * 40}px`); knob.style.setProperty('--y', `${y * 40}px`); return;
    }
    const d = drags.get(e.pointerId); if (!d) return;
    if (drags.size === 2) { const [a, b] = [...drags.entries()].map(([id, p]) => (id === e.pointerId ? p : p)), o = d === a ? b : a, was = Math.hypot(d[0] - o[0], d[1] - o[1]), is = Math.hypot(e.clientX - o[0], e.clientY - o[1]); if (was > 20 && mode === 'walk') zoomGoal = Math.min(9, Math.max(1, (zoomGoal * is) / was)); drags.set(e.pointerId, [e.clientX, e.clientY]); return; }
    const k = (e.pointerType === 'touch' ? 0.0058 : 0.0042) / zoom, dx = (e.clientX - d[0]) * k, dy = (e.clientY - d[1]) * k;
    drags.set(e.pointerId, [e.clientX, e.clientY]);
    if (counter.open) counter.drag(dx, dy); else if (mode === 'walk') { me.yaw += dx; me.pitch = Math.min(1.3, Math.max(fly ? -1.55 : -1.2, me.pitch - dy)); }
    else { lookYaw += dx; lookPitch = Math.min(0.9, Math.max(-0.8, lookPitch - dy)); idleLook = 0; filmPause = 6; }
  });
  let tap: [number, number] | null = null; canvas.addEventListener('pointerdown', (e) => { tap = [e.clientX, e.clientY]; });
  canvas.addEventListener('click', (e) => { if (!tap || eda.inside !== 'flat' || media.open || Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 6) return; const [a] = eda.spot; if (a > 30.2 && a < 42 && hits(home.screens.tv, cam, e.clientX, e.clientY)) media.tv(); else if (a > 2.3 && a < 13.2 && hits(home.screens.pc, cam, e.clientX, e.clientY)) media.pc(); }); // a tap on the television or the computer uses it, also from the sofa
  const up = (e: PointerEvent) => { drags.delete(e.pointerId); if (e.pointerId === stick.id) release(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  let baseFov = 66;
  const resize = () => { gl.setSize(innerWidth, innerHeight, false); finish?.size(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; baseFov = cam.fov = cam.aspect < 0.8 ? 78 : 66; cam.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();

  // ---------- each frame ----------
  let last = performance.now(), slow = 0, frames = 0, bob = 0, tick = 0;
  let scenesFor = '0false';
  const skate = new THREE.Vector2(), v = new THREE.Vector3(), chase = new THREE.Vector3(), aimAt = new THREE.Vector3(), clear = new Map<Place, boolean>(); let turnCheck = 0;
  const pins = () => {
    if (!ui.started) return ui.setPins([]);
    const c = cam.position, out: { p: Place; x: number; y: number; d: number; fade: number }[] = [], riding = mode !== 'walk' || !!eda.inside || scenery.tunnel.inside || !!rooms.inside; if (riding) return ui.setPins([]);
    for (const p of city.places) {
      const d = Math.hypot(p.x - c.x, p.z - c.z), reach = p.cat === 'stop' ? 90 : p.cat === 'sight' ? 480 : 320, close = p.cat === 'stop' ? 3 : 20;
      if (d > reach || d < 3) continue; if (zoom > 1.4) break;
      v.set(p.x, world.ground(p.x, p.z) + (p.cat === 'stop' ? 3.1 : 7 + d * 0.03), p.z).project(cam);
      if (v.z >= 1 || Math.abs(v.x) > 1.05 || v.y < -0.85) continue;
      const edge = Math.min(1, (1.05 - Math.abs(v.x)) / 0.16), away = Math.min(1, (reach - d) / (reach * 0.22)), here = Math.min(1, Math.max(0, (d - close) / 10)), hid = p.cat !== 'stop' && d > 130 && clear.get(p) === false ? 0 : 1;
      out.push({ p, d, x: (v.x * 0.5 + 0.5) * innerWidth, y: Math.max(56, (-v.y * 0.5 + 0.5) * innerHeight), fade: edge * away * here * hid });
    }
    ui.setPins(out);
    const p = city.places[turnCheck++ % city.places.length]; if (p.cat !== 'stop' && Math.hypot(p.x - c.x, p.z - c.z) < 480) clear.set(p, world.sees(c.x, c.z, p.x, p.z, Math.max(30, world.sizeAt(p.x, p.z)))); // one line of sight per frame
  };
  /** Wheel, pinch or telescope: a longer lens for the view. */
  const zoomIn = (dt: number) => { zoom += (zoomGoal - zoom) * Math.min(1, dt * 7); if (Math.abs(zoom - zoomGoal) < 0.002) zoom = zoomGoal; const f = (Math.atan(Math.tan((baseFov * Math.PI) / 360) / zoom) * 360) / Math.PI; if (Math.abs(cam.fov - f) > 0.005) { cam.fov = f; cam.updateProjectionMatrix(); } };
  let indoor = 0, wasOpen = false;
  function frame(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000), real = now - last; last = now; tick++; rail.update(dt, cam.position, `${String(Math.floor(air.hour)).padStart(2, '0')}:${String(Math.floor((air.hour % 1) * 60)).padStart(2, '0')}`);
    if (mode === 'walk') {
      let fx = 0, fz = 0;
      if (!ui.busy && !counter.open && !office.playing) {
        if (keys.has('KeyW') || keys.has('ArrowUp')) fz++; if (keys.has('KeyS') || keys.has('ArrowDown')) fz--; if (keys.has('KeyD')) fx++; if (keys.has('KeyA')) fx--;
        if (keys.has('ArrowLeft')) me.yaw -= 1.8 * dt; if (keys.has('ArrowRight')) me.yaw += 1.8 * dt;
        const l = Math.hypot(fx, fz); if (l > 1) { fx /= l; fz /= l; }
        fx += stick.x; fz -= stick.y;
      }
      const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.97, sp = (run ? 7.5 : 3.6) * Math.min(dt, 0.05), s = Math.sin(me.yaw), k = Math.cos(me.yaw);
      const dx = (s * fz + k * fx) * sp, dz = (-k * fz + s * fx) * sp;
      if (fly) { // glides along the line of sight, with a soft start and stop
        const up = ui.busy ? 0 : (keys.has('KeyE') || keys.has('Space') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0), high = me.y - world.ground(me.x, me.z), top = (run ? 60 : 16) + Math.min(120, Math.max(0, high) * 0.35), cp = Math.cos(me.pitch);
        speed.lerp(v.set((s * fz * cp + k * fx) * top, (Math.sin(me.pitch) * fz + up * 0.8) * top, (-k * fz * cp + s * fx) * top), 1 - Math.exp(-dt * 3.5)); const c = city, X1 = c.x0 + c.nx * c.chunk, Z1 = c.z0 + c.nz * c.chunk;
        me.x = Math.min(X1 - 20, Math.max(c.x0 + 20, me.x + speed.x * dt)); me.z = Math.min(Z1 - 20, Math.max(c.z0 + 20, me.z + speed.z * dt)); me.y = Math.min(2500, Math.max(world.floor(me.x, me.z, me.y) - 1, me.y + speed.y * dt));
      } else if (eda.inside === 'lift') { const e = lift.ride(dt); me.x = e.x; me.z = e.z; me.y = e.y; me.yaw += e.turn; if (aim !== null) aim += e.turn; const to = Number.isNaN(e.look) ? aim : e.look; if (to !== null && !drags.size) { const a = to - me.yaw; me.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * (1 - Math.exp(-dt * 1.9)); } if (e.done) arrive(e.done); }
      else if (eda.inside) { if (fx || fz) { if (home.seat) home.seat = null; else { eda.move(dx * 0.6, dz * 0.6); bob += sp * 1.1; } } if (home.seat) { const q = home.seat, k = Math.min(1, dt * 5), a = q.yaw - me.yaw; me.x += (q.p[0] - me.x) * k; me.y += (q.p[1] - EYE - me.y) * k; me.z += (q.p[2] - me.z) * k; if (!drags.size && settle !== null && Math.abs(q.p[0] - me.x) > 0.02) me.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * k; } else [me.x, me.y, me.z] = eda.at; }
      else if (rooms.inside) { if (fx || fz) { rooms.move(dx * 0.6, dz * 0.6); bob += sp * (rooms.swims ? 0.7 : 1.1); } const q = rooms.at, h = rooms.hall?.turn ?? null; me.x = q[0]; me.z = q[2]; me.y += (q[1] - me.y) * (Math.abs(q[1] - me.y) > 3 ? 1 : Math.min(1, dt * (rooms.hall ? 10 : 6))); if (h !== sat0) { sat0 = h; aim = h; } if (aim !== null && !drags.size) { const a = Math.atan2(Math.sin(aim - me.yaw), Math.cos(aim - me.yaw)); me.yaw += a * (1 - Math.exp(-dt * 4)); if (Math.abs(a) < 0.02) aim = null; } else if (drags.size) aim = null; }
      else {
        if (world.onIce(me.x, me.z)) { // skating: slow to start, long to stop
          const q = 1 - Math.exp(-dt * (fx || fz ? 1.5 : 0.55)), d = Math.max(0.001, Math.min(dt, 0.05)); skate.x += ((dx / d) * 1.5 - skate.x) * q; skate.y += ((dz / d) * 1.5 - skate.y) * q; const [nx, nz] = world.slide(me.x, me.z, skate.x * d, skate.y * d, 0.42, me.y); skate.set((nx - me.x) / d, (nz - me.z) / d); me.x = nx; me.z = nz; bob += skate.length() * dt * 0.8;
        } else if (skate.set(0, 0) && (fx || fz) && !scenes.blocked(me.x, me.z, me.x + dx, me.z + dz)) { [me.x, me.z] = world.slide(me.x, me.z, dx, dz, 0.42, me.y); bob += sp * 1.9; }
        const y = world.floor(me.x, me.z, me.y); me.y += (y - me.y) * Math.min(1, dt * 14);
      }
      { const k = Math.exp(-dt * 3.6); slip.x *= k; slip.y *= k; slip.z *= k; } cam.position.set(me.x + slip.x, me.y + slip.y + EYE + Math.sin(bob) * 0.025, me.z + slip.z); cam.rotation.set(me.pitch, -me.yaw, 0); zoomIn(dt);
    } else if (mode === 'train') {
      let fx = 0, fz = 0; if (!ui.busy) { if (keys.has('KeyW') || keys.has('ArrowUp')) fz++; if (keys.has('KeyS') || keys.has('ArrowDown')) fz--; if (keys.has('KeyD')) fx++; if (keys.has('KeyA')) fx--; if (keys.has('ArrowLeft')) lookYaw -= 1.8 * dt; if (keys.has('ArrowRight')) lookYaw += 1.8 * dt; fx += stick.x; fz -= stick.y; }
      const cab = rail.cabAt, seat = tv === 'cab' ? cab : on; rail.push = !rail.auto && tv !== 'seat' ? Math.max(-1, Math.min(1, fz)) : 0;
      if (tv === 'seat' && Math.hypot(fx, fz) > 0.15) { if (sat >= 0) sat = -1; const l = Math.max(1, Math.hypot(fx, fz)), sp = ((keys.has('ShiftLeft') ? 3 : 1.7) * Math.min(dt, 0.05)) / l, s = Math.sin(lookYaw), k = Math.cos(lookYaw); rail.walk(on, (k * fz - s * fx) * sp, (s * fz + k * fx) * sp); bob += sp * 2.4; }
      const way = rail.way(seat.u), head = way.h + (rail.dir > 0 ? 0 : Math.PI), shake = Math.min(1, rail.v / 20); rail.at(seat.u, 0, 0, spot3); me.x = spot3.x; me.y = spot3.y; me.z = spot3.z; me.yaw = tv === 'seat' ? way.h + lookYaw : head + (tv === 'cab' ? lookYaw : 0);
      if (tv === 'seat' || tv === 'cab') { const y = tv === 'cab' ? 2.06 : sat >= 0 ? 1.9 : 2.28 + Math.sin(bob) * 0.02, tm = now / 1000; rail.at(seat.u + (sat >= 0 && tv === 'seat' ? rail.seats[sat].face * 0.05 : 0), seat.o * (sat >= 0 && tv === 'seat' ? 0.97 : 1), y + Math.sin(tm * 9.1) * 0.0025 * shake, cam.position); const yaw = me.yaw, turn = tv === 'cab' ? lookYaw + (rail.dir > 0 ? 0 : Math.PI) : lookYaw; cam.rotation.set(lookPitch + way.tilt * Math.cos(turn), -yaw, Math.sin(tm * 1.7) * 0.0022 * shake); zoomIn(dt); settle = true; }
      else { if (cam.fov !== baseFov) { cam.fov = baseFov; cam.updateProjectionMatrix(); } const lead = rail.dir * (rail.long / 2 - (tv === 'out' ? 9 : 5)); rail.at(lead, 0, 2, aimAt);
        if (tv === 'out') { const a = head + lookYaw + 0.32, r = 19 * zoomOut, p = Math.min(1.3, Math.max(0.03, 0.2 - lookPitch)); chase.set(aimAt.x - Math.sin(a) * r * Math.cos(p), aimAt.y + r * Math.sin(p), aimAt.z + Math.cos(a) * r * Math.cos(p)); const k = settle ? 1 : 1 - Math.exp(-dt * 9); cam.position.lerp(chase, k); }
        else { if (Math.hypot(post.x - aimAt.x, post.z - aimAt.z) > 120) { const f = rail.ahead(lead, 75), s = Math.random() < 0.5 ? -1 : 1; post.set(f.x + Math.cos(f.h) * 7 * s, 0, f.z + Math.sin(f.h) * 7 * s); post.y = Math.max(f.y + 1.6, world.ground(post.x, post.z) + 1.7); } cam.position.copy(post); }
        cam.position.y = Math.max(cam.position.y, world.ground(cam.position.x, cam.position.z) + 0.6); cam.lookAt(aimAt); settle = false; }
      ui.setTrain({ to: rail.next, minutes: Math.max(1, Math.ceil(rail.left / Math.max(8, Math.min(18, rail.v || 16)) / 60)), auto: rail.auto, view: tv, still: !!rail.atStop });
    } else if (mode === 'bike') {
      let push = 0, side = 0; if (!ui.busy) { if (keys.has('KeyW') || keys.has('ArrowUp')) push++; if (keys.has('KeyS') || keys.has('ArrowDown')) push--; if (keys.has('KeyD') || keys.has('ArrowRight')) side++; if (keys.has('KeyA') || keys.has('ArrowLeft')) side--; push -= stick.y; side += stick.x * 0.8; }
      const c = bike.car.position; bike.room = bike.track ? Math.max(0, traffic.ahead(c.x, c.z, bike.heading) - 1.5) : 99; bike.update(dt, Math.max(-1, Math.min(1, push)), Math.max(-1, Math.min(1, side))); if (bike.arrived && bike.speed < 0.3) { ui.say(bike.target!.name, '', 4); bike.track = null; bike.target = null; }
      const h = bike.heading; me.x = c.x; me.y = c.y; me.z = c.z; me.yaw = h; if (!drags.size && (idleLook += dt) > 2.5 && bike.speed > 1) { const k = Math.exp(-dt * 1.4); lookYaw = Math.atan2(Math.sin(lookYaw), Math.cos(lookYaw)) * k; lookPitch = -0.04 + (lookPitch + 0.04) * k; }
      if (first) { zoomIn(dt); const s = Math.sin(h), k = Math.cos(h); bob += dt * bike.speed; cam.position.set(c.x + s * 0.02 + k * Math.sin(bob * 1.1) * 0.012, c.y + 1.66 + Math.sin(bob * 2.2) * 0.008, c.z - k * 0.02 + s * Math.sin(bob * 1.1) * 0.012); cam.rotation.set(lookPitch - 0.12 + bike.car.rotation.x * 0.7, -(h + lookYaw), bike.car.rotation.z * 0.45); }
      else { if (cam.fov !== baseFov) { cam.fov = baseFov; cam.updateProjectionMatrix(); } const a = h + lookYaw, r = 3.7 * zoomOut + bike.speed * 0.09, p = Math.min(1.3, Math.max(0.02, 0.2 - lookPitch)), k = settle ? 1 : 1 - Math.exp(-dt * 7), under = scenery.tunnel.inside; chase.set(c.x - Math.sin(a) * r * Math.cos(p), c.y + 1.15 + r * Math.sin(p), c.z + Math.cos(a) * r * Math.cos(p)); cam.position.lerp(chase, k); { const dx = cam.position.x - c.x, dz = cam.position.z - c.z, l = Math.hypot(dx, dz) || 1, f = r * Math.cos(p), q = Math.min(f * 1.15, Math.max(f * 0.85, l)); cam.position.x = c.x + (dx / l) * q; cam.position.z = c.z + (dz / l) * q; } for (let i = 0; i < 9 && !under && (world.insideBuilding(cam.position.x, cam.position.z) || !world.sees(c.x, c.z, cam.position.x, cam.position.z, 0.5)); i++) { cam.position.x += (c.x - cam.position.x) * 0.18; cam.position.z += (c.z - cam.position.z) * 0.18; cam.position.y += 0.08; } cam.position.y = Math.max(cam.position.y, world.floor(cam.position.x, cam.position.z, c.y) + 0.5); aimAt.set(c.x + Math.sin(h) * 1.2, c.y + 1.15, c.z - Math.cos(h) * 1.2); cam.lookAt(aimAt); settle = false; }
      ui.setBike({ target: bike.target, minutes: bike.minutesLeft, first });
    } else {
      taxi.update(dt); filmPause -= dt; const T = taxi.track, tube = !!T && [-14, -7, 0, 6, 12].some((d) => { const p = along(T, Math.max(0, Math.min(T.length, taxi.s + d))), q = world.runAt(p.x, p.z, p.y); return !!q && !q.u.open; }); // in a tunnel only the camera behind the car has room
      const filming = VIEWS[shot] === 'film' && filmPause <= 0 && !!taxi.track && !tube; if (!filming && cam.fov !== baseFov) { cam.fov = baseFov; cam.updateProjectionMatrix(); }
      const c = taxi.car.position, h = taxi.heading;
      if (!drags.size && (idleLook += dt) > 3.5) { const a = Math.atan2(Math.sin(lookYaw), Math.cos(lookYaw)), k = Math.exp(-dt * 1.2); lookYaw = a * k; lookPitch = -0.04 + (lookPitch + 0.04) * k; } // the view eases forward again by itself
      if (inside) { cam.position.set(c.x + Math.sin(h) * 0.15, c.y + 1.5, c.z - Math.cos(h) * 0.15); settle = true; cam.rotation.set(lookPitch + taxi.car.rotation.x * 0.6, -(h + lookYaw), 0); }
      else if (filming) { film.update(dt, taxi, cam); const f = film.fov * (cam.aspect < 0.8 ? 1.35 : 1); if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); } settle = true; }
      else {
        const top = shot === 3 && !tube, a = h + lookYaw, r = tube ? 7 : [9, 6.8, 8.5, 34][shot] * zoomOut, p = tube ? 0.14 : Math.min(1.45, Math.max(0.05, [0.22, 0.2, 0.24, 1.1][shot] - lookPitch - 0.04)), k = settle ? 1 : 1 - Math.exp(-dt * (top ? 3 : 5.5) * taxi.boost);
        chase.set(c.x - Math.sin(a) * r * Math.cos(p), c.y + 1.3 + r * Math.sin(p), c.z + Math.cos(a) * r * Math.cos(p));
        const wasX = cam.position.x, wasY = cam.position.y, wasZ = cam.position.z; chase.set(wasX + (chase.x - wasX) * k, wasY + (chase.y - wasY) * k, wasZ + (chase.z - wasZ) * k);
        // keep an even distance, whatever the speed
        const dx = chase.x - c.x, dz = chase.z - c.z, l = Math.hypot(dx, dz) || 1, flat = r * Math.cos(p); if (Math.abs(l - flat) > flat * 0.18) { const q = l > flat ? flat * 1.18 : flat * 0.82; chase.x = c.x + (dx / l) * q; chase.z = c.z + (dz / l) * q; }
        // never inside a house: come closer until the car is in sight
        for (let i = 0; i < 9 && !top && !tube && (world.insideBuilding(chase.x, chase.z) || !world.sees(c.x, c.z, chase.x, chase.z, 1)); i++) { chase.x += (c.x - chase.x) * 0.16; chase.z += (c.z - chase.z) * 0.16; chase.y += 0.25; }
        if (tube) { [chase.x, chase.z] = world.slide(c.x, c.z, chase.x - c.x, chase.z - c.z, 0.5, c.y); const q = world.runAt(chase.x, chase.z, c.y), y = world.floor(chase.x, chase.z, c.y); chase.y = Math.max(y + 0.7, q && !q.u.open ? Math.min(chase.y, y + q.u.h + (q.u.vault ? 1.2 : -0.5)) : Math.min(chase.y, c.y + 4)); }
        else chase.y = Math.max(chase.y, world.ground(chase.x, chase.z) + 0.7); cam.position.copy(chase); aimAt.set(c.x + Math.sin(h) * 2.2, c.y + 1.3, c.z - Math.cos(h) * 2.2); cam.lookAt(aimAt); settle = false;
      }
      if (taxi.arrived) {
        const p = taxi.target!;
        if (!tour.length && !wait) { const wasTour = told.has('tour'); told.delete('tour'); if (wasTour) ui.say(t('tourDone')); leave(p); }
        else if (!wait) { wait = 9; told.add(p.id); told.add('tour'); ui.say(p.name, '', 4); }
        else if ((wait -= dt * taxi.boost) <= 0) { wait = 0; nextStop(); }
      }
      if (mode === 'taxi' && taxi.target) ui.setRide({ target: taxi.target, minutes: taxi.minutesLeft, boost: taxi.boost, inside, tour: tour.length > 0 || told.has('tour'), film: filming });
    }
    const P = cam.position;
    if (air.cycle) air.hour = (air.hour + (dt * 24) / (air.dayMinutes * 60)) % 24;
    if (air.auto) climate.update(dt, air); const winter = air.season === 2; env.time.value = (now / 1000) % 3600; env.wind.value += (air.wind - env.wind.value) * Math.min(1, dt); env.drift.value += dt * (0.25 + env.wind.value * 2.6);
    for (const [u, on] of [[env.autumn, air.season === 1], [env.snow, winter], [env.flakes, winter]] as const) u.value += ((on ? 1 : 0) - u.value) * Math.min(1, dt * 0.9); if (scenesFor !== `${air.era}${winter}`) { scenesFor = `${air.era}${winter}`; scenes.set(air.era, winter); canvas.style.filter = air.era === 1 ? 'grayscale(.75) sepia(.35) contrast(1.05)' : air.era === 2 ? 'saturate(.72) sepia(.22)' : ''; }
 sky.from(P); sky.set(air, now); taxi.lights(env.night.value);
    sun.position.copy(sky.lightDir); sun.color.copy(sky.sunColor); sun.intensity = sky.sunPower; scene.environmentIntensity = sky.ambient;
    fog.color.copy(sky.haze); fog.far = Math.max(60, sky.fogFar); fog.near = fog.far * 0.02;
    gl.toneMappingExposure = 0.92 + env.night.value * 0.5; scenery.tunnel.update(P); const under = !!eda.inside && !eda.outdoors || !!rooms.inside || scenery.tunnel.inside || (mode === 'train' && (tv === 'seat' || tv === 'cab')); rain.update(P, under ? 0 : air.rain, sky.haze); indoor += ((under ? 1 : 0) - indoor) * Math.min(1, dt * 2);
    far.update(dt); people?.update(P, air.rain); home.spinning = media.music; home.update(dt, !!eda.inside || Math.hypot(P.x + 184, P.z + 10) < 320 && P.y > 80, cam); if (!eda.inside && media.playing) media.leave(); if (eda.inside || media.outside) { cam.updateMatrixWorld(); const [a, d] = eda.spot; media.hear(dt, { cam, a, d, room: eda.outdoors ? -1 : home.lamps.at(a, d), muted: !sound.on || rooms.inside === 'baths' }, eda.inside ? 'flat' : under ? 'indoors' : 'street'); } if (media.club) media.hearClub(dt, { cam, muted: !sound.on || rooms.inside === 'baths' }, mall.inside ? mall.away : 0.95); lift.update(dt); lift.show(eda.inside === 'flat' ? 'home' : (rooms.inside as Stop | null)); counter.update(dt, cam); fireworks.update(dt, P, air.rain); sound.face(cam);
    const still = rooms.inside === 'baths' && !eda.inside; sound.hush(still); sound.update(dt, { night: env.night.value, quiet: !ui.started || mode === 'train' && under, wind: env.wind.value, high: Math.max(0, P.y - world.ground(P.x, P.z)), indoor, rain: air.rain, speed: mode === 'bike' ? Math.abs(bike.speed) : mode === 'taxi' ? taxi.speed : 0, tap: home.on.tap || home.on.basin, shower: home.on.shower, bath: home.on.bath, calm: eda.inside === 'flat' && !eda.outdoors, rail: lift.speed > 0 ? lift.speed * 0.9 : rail.v, train: lift.speed > 0 ? 0.55 : mode === 'train' ? (tv === 'seat' || tv === 'cab' ? 0.7 : 1) : Math.max(0, 1 - Math.hypot(rail.head.x - P.x, rail.head.z - P.z) / 160) ** 2 }); if (mode === 'train') { const open = rail.moving; if (open !== wasOpen) { wasOpen = open; if (open) sound.chime(); } }
    { const riding = mode === 'taxi'; traffic.update(dt, P, eda.inside || rooms.inside || riding || mode === 'train' ? null : mode === 'bike' ? { x: me.x, z: me.z, h: bike.heading, v: bike.speed, long: 0.9 } : { x: me.x, z: me.z, h: 0, v: 0, long: 0.6 }, Q.view); grass.update(P, scenery.lawn, scenery.painted); if (rooms.inside || eda.inside) grass.mesh.visible = false; meadow.update(P, scenery.lawn, scenery.painted); if (rooms.inside || eda.inside) meadow.group.visible = false; eda.update(P); rooms.update(P, dt); }
    cam.getWorldDirection(v); const face = Math.atan2(v.x, -v.z), half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.max(1, cam.aspect)) + Math.abs(cam.rotation.x) * 0.5;
    scenery.update(P.x, P.z, face, Math.abs(v.y) > 0.8 ? 3.1 : half);
    waters.update(dt, gl, scene, cam, rooms.inside === 'baths' ? baths.group : null, [sky.dome, sun], [grass.mesh, meadow.group, far.points, rain.mesh]);
    if (finish) finish.render(dt, gl.toneMappingExposure); else gl.render(scene, cam);
    pins();
    if (ui.started) {
      const riding = mode === 'taxi', q = riding ? taxi.car.position : me, h = riding ? taxi.heading : me.yaw; if (!phone || tick % 2 === 0) ui.navigate(q.x, q.z, h, phone ? dt * 2 : dt, riding ? taxi.track ?? undefined : bike.track ?? undefined);
      if (tick % 10 === 0) { ui.guide(world.streetName(q.x, q.z), riding ? taxi.speed * 3.6 : mode === 'bike' ? Math.abs(bike.speed) * 3.6 : mode === 'train' ? rail.v * 3.6 : null); const wish = mode === 'walk' && !eda.atLift(me.x, me.z) ? homeOffer() : null, door = roomOffer(); if (mode === 'train') { const i = tv === 'seat' && sat < 0 ? nearSeat() : -1; ui.offer(i >= 0 ? t('trainSit') : null, () => sitAt(i)); } else if (mode === 'walk' && !fly && !eda.inside && !rooms.inside && byTrain()) ui.offer(t('boardTrain'), board); else if (fly) ui.offer(t('land'), () => setFly(false)); else if (mode === 'walk' && !eda.inside && !rooms.inside && byMusic()) ui.offer(media.open ? null : t('squareMusic'), () => media.square()); else if (counter.open || eda.inside === 'lift') ui.offer(null); else if (door) ui.offer(media.open ? null : door.text, door.go); else if (wish) ui.offer(media.open ? null : t(wish.text), wish.go); else ui.offer(ui.started && mode === 'walk' && eda.atLift(me.x, me.z) ? t('lift') : null, () => callLift(eda.inside ? 'home' : 'street')); }
    }
    if (tick % 8 === 0 && air.cycle) ui.syncSky(); bevkov.update(cam.position.x, cam.position.z);
    // lower the resolution on devices that cannot keep up
    if (scenery.ready && document.visibilityState === 'visible') { slow += real; if (++frames === 90) { const ms = slow / 90; if (ms > 21 && ms < 400 && Q.view > (phone ? 380 : 620)) Q.view *= 0.85; else if (ms > 30 && ms < 400 && finish) { finish.dispose(); finish = null; } else if (ms > 30 && ms < 400 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.82); gl.setPixelRatio(ratio); resize(); } slow = frames = 0; } }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  if (location.search.includes('debug')) Object.assign(window, { ng: { mall, baths, flats, office, lift, counter, purse, callLift, slip, roomOffer, fireworks, me, air, env, sky, fog, finish: () => finish, drawn: () => ({ ...gl.info.render }), world, taxi, ui, gl, scenery, cam, city, stand, ride, mode: () => mode, byId, eda, traffic, grass, rooms, enter, fly: setFly, scenes, film, climate, bike, rail, far, people: () => people, board, sitAt, levers, on, alight, view: nextView, home, media, sound, meadow, mount, zoom: (v: number) => { zoomGoal = v; }, cityOf, EDA, look: (yaw: number, pitch = 0) => { me.yaw = yaw; me.pitch = pitch; } } });
}
boot();
