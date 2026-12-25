import '@fontsource-variable/familjen-grotesk/wght.css';
import './style.css';
import * as THREE from 'three';
import { loadCity, type City, type Place } from './data';
import { t } from './i18n';
import { loadSurfaces } from './materials';
import { Finish } from './post';
import { Scenery, type Quality } from './scenery';
import { env, Rain, Sky } from './sky';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { Taxi } from './taxi';
import { UI, type SkyState } from './ui';
import { World } from './world';
import { Eda } from './eda';
import { Rooms } from './rooms';
import { Film } from './film';
import { Grass } from './grass';
import { BORDER_VIEW, Scenes } from './scenes';
import { Traffic } from './traffic';
import { Climate, realWeather } from './weather';

const touch = matchMedia('(pointer: coarse)').matches;
const phone = touch || Math.min(screen.width, screen.height) < 600;
const Q: Quality = phone
  ? { phone, view: 560, near: 30, hiTex: 1024, loTex: 128, trees: [16, 150, 480], treeMax: [60, 420, 1600], shadows: false, rich: false }
  : { phone, view: 1050, near: 90, hiTex: 2048, loTex: 256, trees: [70, 260, 900], treeMax: [360, 1500, 6000], shadows: true, rich: true };
const EYE = 1.68;

async function boot() {
  const bar = document.querySelector<HTMLElement>('#load i')!, text = document.querySelector<HTMLElement>('#load p')!;
  text.textContent = t('loading');
  try { start(await loadCity((s) => { bar.style.scale = `${s} 1`; })); document.getElementById('load')!.remove(); }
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
  const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy()), scenery = new Scenery(city, world, Q, aniso), taxi = new Taxi(world), eda = new Eda(), traffic = new Traffic(world, phone), grass = new Grass(world, phone), rooms = new Rooms(world), scenes = new Scenes(world), film = new Film(world), climate = new Climate();
  sky.base = city.base ?? 0;
  scene.add(sky.dome, sun, rain.mesh, scenery.group, taxi.car, eda.group, traffic.group, grass.mesh, rooms.group, scenes.group);
  loadSurfaces(!phone, aniso).catch((e) => console.error('surfaces', e)); // the city still works without them
  let finish: Finish | null = phone ? null : new Finish(gl, scene, cam);

  // ---------- visitor ----------
  const me = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const VIEWS = ['film', 'seat', 'close', 'top'] as const; let shot = 0, zoomOut = 1; // V goes through them
  let mode: 'walk' | 'taxi' = 'walk', inside = false, lookYaw = 0, lookPitch = -0.04, wait = 0, idleLook = 0;
  let tour: Place[] = [];
  const told = new Set<string>(); let filmPause = 0; // a drag takes the camera over for a while
  let settle = true; // the outside camera starts in place, then follows softly
  const byId = (id: string) => city.places.find((p) => p.id === id)!;

  let fly = false; const speed = new THREE.Vector3();
  /** Free camera: leaves the ground, and puts the visitor back on it. */
  const setFly = (on: boolean) => {
    if (on === fly) return; if (on) { tour = []; leave(); eda.leave(); rooms.leave(); me.y += 6; } else { [me.x, me.z] = world.standNear(me.x, me.z); me.y = world.ground(me.x, me.z); me.pitch = Math.max(-0.2, Math.min(0.2, me.pitch)); } fly = on; speed.set(0, 0, 0);
  };
  const stand = (p: Place) => {
    fly = false; eda.leave(); rooms.leave();
    const size = p.cat === 'stop' || p.cat === 'road' ? 0 : world.sizeAt(p.x, p.z);
    [me.x, me.z] = p.view ?? (size ? world.viewOf(p.x, p.z, size) : world.standNear(p.x, p.z));
    me.y = world.floor(me.x, me.z, world.ground(me.x, me.z)); me.yaw = Math.atan2(p.x - me.x, -(p.z - me.z)); me.pitch = Math.min(0.42, Math.max(-0.1, Math.atan2(world.ground(p.x, p.z) - me.y, Math.hypot(p.x - me.x, p.z - me.z)) + (size ? 0.09 : 0.03)));
  };
  const leave = (p?: Place) => {
    if (mode !== 'taxi') return;
    const c = taxi.car.position, h = taxi.heading;
    mode = 'walk'; taxi.stop(); ui.setRide(null);
    if (p) stand(p);
    else { [me.x, me.z] = world.standNear(c.x + Math.cos(h) * 3, c.z + Math.sin(h) * 3); me.y = world.floor(me.x, me.z, c.y); me.yaw = h + lookYaw; me.pitch = 0; }
  };
  const ride = (p: Place) => {
    fly = false; { const o = rooms.leave(); if (o) { me.x = o.x; me.z = o.z; me.y = world.ground(o.x, o.z); } } const from = mode === 'taxi' ? taxi.car.position : me;
    if (!taxi.go(from.x, from.z, p)) { ui.say(t('noRoute')); return false; }
    mode = 'taxi'; lookYaw = 0; lookPitch = -0.04; wait = 0; filmPause = 0; film.restart(); eda.leave(); { const o = rooms.leave(); if (o) { me.x = o.x; me.z = o.z; } } taxi.seat(inside); ui.closeCard();
    return true;
  };
  /** Through a door, with a short blink. null goes back to the street. */
  const enter = (id: string | null) => {
    document.body.classList.add('blink'); setTimeout(() => {
      fly = false; tour = []; if (mode === 'taxi') leave();
      if (id === 'eda') { rooms.leave(); eda.enter(); me.yaw = eda.yaw; } else if (id) { eda.leave(); me.yaw = rooms.enter(id); } else { const o = rooms.leave(); if (o) { [me.x, me.z] = world.standNear(o.x, o.z); me.y = world.ground(me.x, me.z); me.yaw += Math.PI; } }
      me.pitch = 0; document.body.classList.remove('blink');
    }, 220);
  };
  const nextView = () => { shot = (shot + 1) % VIEWS.length; inside = VIEWS[shot] === 'seat'; filmPause = 0; film.restart(); taxi.seat(inside); lookYaw = 0; lookPitch = -0.04; settle = true; };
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
    jump: (p) => { tour = []; if (mode === 'taxi') leave(); stand(p); },
    faster: () => { taxi.boost = taxi.boost === 1 ? 2 : taxi.boost === 2 ? 4 : 1; },
    skip: () => { wait = Math.min(wait, 0.1); taxi.skip(); },
    getOut: () => { tour = []; leave(); },
    trip: (a, b) => { tour = []; if (a) { if (mode === 'taxi') leave(); stand(a); me.x = a.x; me.z = a.z; me.y = world.ground(a.x, a.z); settle = true; } ride(b); },
    snap: (x, z) => world.snap(x, z), plan: (a, b) => world.plan(a ?? (mode === 'taxi' ? taxi.car.position : me), b), network: () => (roadMap ??= world.network()), streets: () => world.streets(),
    view: () => nextView(),
    fly: () => setFly(!fly),
    enter: (id) => enter(id),
    weather: async () => { Object.assign(air, await realWeather(), { auto: false, season: seasonNow() }); },
    era: () => { if (air.era && Math.hypot(me.x - BORDER_VIEW.x, me.z - BORDER_VIEW.z) > 260) { tour = []; leave(); eda.leave(); me.x = BORDER_VIEW.x; me.z = BORDER_VIEW.z; me.y = world.ground(me.x, me.z); me.yaw = -2.1; me.pitch = 0; } },
    here: () => (mode === 'taxi' ? { x: taxi.car.position.x, z: taxi.car.position.z, heading: taxi.heading + lookYaw } : { x: me.x, z: me.z, heading: me.yaw }),
  }, touch, air);
  const seasonNow = () => { const m = new Date().getMonth(); return m === 11 || m < 2 ? 2 : m > 8 ? 1 : 0; };
  const asked = new URLSearchParams(location.search).get('place');
  stand(byId(city.places.some((p) => p.id === asked) ? asked! : 'bevkov-trg'));
  ui.showIntro();

  // ---------- controls ----------
  const keys = new Set<string>(), stick = { id: -1, x0: 0, y0: 0, x: 0, y: 0 }, knob = document.getElementById('stick')!;
  addEventListener('keydown', (e) => { const f = (e.target as HTMLElement).closest('input'); if (!f || (f.type !== 'search' && !e.code.startsWith('Arrow'))) { keys.add(e.code); if (e.code.startsWith('Arrow') && !ui.busy) e.preventDefault(); } });
  let doze = 0; const wake = () => { document.body.classList.add('awake'); clearTimeout(doze); doze = window.setTimeout(() => document.body.classList.remove('awake'), 3500); }; // ride buttons come back while somebody touches something
  for (const k of ['pointermove', 'pointerdown', 'keydown'] as const) addEventListener(k, wake, { passive: true });
  addEventListener('keydown', (e) => { if (e.code === 'KeyV' && !e.repeat && mode === 'taxi' && !ui.busy && !(e.target as HTMLElement).closest('input')) nextView(); if (e.code === 'KeyM' && !e.repeat && ui.started && !ui.busy && !(e.target as HTMLElement).closest('input')) ui.openMenu(); if (e.code === 'KeyF' && !e.repeat && ui.started && !ui.busy && !(e.target as HTMLElement).closest('input')) setFly(!fly); if (e.code === 'KeyE' && !fly && !e.repeat && mode === 'walk' && !ui.busy && !eda.inside && !(e.target as HTMLElement).closest('input')) { const q = rooms.offer(me.x, me.z); if (q) enter(q.go); } if (e.code === 'KeyE' && !fly && !e.repeat && !ui.busy && eda.atLift(me.x, me.z) && mode === 'walk') eda.ride(!eda.inside); });
  canvas.addEventListener('wheel', (e) => { if (mode === 'taxi' && shot > 1) zoomOut = Math.min(2.6, Math.max(0.6, zoomOut * (e.deltaY > 0 ? 1.1 : 1 / 1.1))); }, { passive: true });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); release(); });
  const drags = new Map<number, [number, number]>();
  const release = () => { stick.id = -1; stick.x = stick.y = 0; knob.classList.remove('on'); };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch' && mode === 'walk' && stick.id < 0 && e.clientX < innerWidth * 0.45) {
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
    const k = e.pointerType === 'touch' ? 0.0058 : 0.0042, dx = (e.clientX - d[0]) * k, dy = (e.clientY - d[1]) * k;
    drags.set(e.pointerId, [e.clientX, e.clientY]);
    if (mode === 'walk') { me.yaw += dx; me.pitch = Math.min(1.3, Math.max(fly ? -1.55 : -1.2, me.pitch - dy)); }
    else { lookYaw += dx; lookPitch = Math.min(0.9, Math.max(-0.8, lookPitch - dy)); idleLook = 0; filmPause = 6; }
  });
  const up = (e: PointerEvent) => { drags.delete(e.pointerId); if (e.pointerId === stick.id) release(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  let baseFov = 66;
  const resize = () => { gl.setSize(innerWidth, innerHeight, false); finish?.size(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; baseFov = cam.fov = cam.aspect < 0.8 ? 78 : 66; cam.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();

  // ---------- each frame ----------
  let last = performance.now(), slow = 0, frames = 0, bob = 0, tick = 0;
  let scenesFor = '0false';
  const v = new THREE.Vector3(), chase = new THREE.Vector3(), aimAt = new THREE.Vector3(), clear = new Map<Place, boolean>(); let turnCheck = 0;
  const pins = () => {
    if (!ui.started) return ui.setPins([]);
    const c = cam.position, out: { p: Place; x: number; y: number; d: number; fade: number }[] = [], riding = mode === 'taxi' || !!eda.inside || !!rooms.inside; if (riding) return ui.setPins([]);
    for (const p of city.places) {
      const d = Math.hypot(p.x - c.x, p.z - c.z), reach = p.cat === 'stop' ? 90 : p.cat === 'sight' ? 480 : 320, close = p.cat === 'stop' ? 3 : 20;
      if (d > reach || d < 3) continue;
      v.set(p.x, world.ground(p.x, p.z) + (p.cat === 'stop' ? 3.1 : 7 + d * 0.03), p.z).project(cam);
      if (v.z >= 1 || Math.abs(v.x) > 1.05 || v.y < -0.85) continue;
      const edge = Math.min(1, (1.05 - Math.abs(v.x)) / 0.16), away = Math.min(1, (reach - d) / (reach * 0.22)), here = Math.min(1, Math.max(0, (d - close) / 10)), hid = p.cat !== 'stop' && d > 130 && clear.get(p) === false ? 0 : 1;
      out.push({ p, d, x: (v.x * 0.5 + 0.5) * innerWidth, y: Math.max(56, (-v.y * 0.5 + 0.5) * innerHeight), fade: edge * away * here * hid });
    }
    ui.setPins(out);
    const p = city.places[turnCheck++ % city.places.length]; if (p.cat !== 'stop' && Math.hypot(p.x - c.x, p.z - c.z) < 480) clear.set(p, world.sees(c.x, c.z, p.x, p.z, Math.max(30, world.sizeAt(p.x, p.z)))); // one line of sight per frame
  };
  function frame(now: number) {
    const dt = Math.min(0.1, (now - last) / 1000), real = now - last; last = now; tick++;
    if (mode === 'walk') {
      let fx = 0, fz = 0;
      if (!ui.busy) {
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
        me.x = Math.min(X1 - 20, Math.max(c.x0 + 20, me.x + speed.x * dt)); me.z = Math.min(Z1 - 20, Math.max(c.z0 + 20, me.z + speed.z * dt)); me.y = Math.min(2500, Math.max(world.ground(me.x, me.z) - 1, me.y + speed.y * dt));
      } else if (eda.inside === 'lift') { const e = eda.lift(dt); if (e) { me.x = e.x; me.z = e.z; me.y = e.y - EYE; const a = e.yaw - me.yaw; if (!drags.size) me.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 3); } else if (!eda.inside) { me.x = eda.outside.x; me.z = eda.outside.z; me.y = world.ground(me.x, me.z); } }
      else if (eda.inside) { if (fx || fz) { eda.move(dx * 0.6, dz * 0.6); bob += sp * 1.1; } [me.x, me.y, me.z] = eda.at; }
      else if (rooms.inside) { if (fx || fz) { rooms.move(dx * 0.6, dz * 0.6); bob += sp * (rooms.swims ? 0.7 : 1.1); } const q = rooms.at; me.x = q[0]; me.z = q[2]; me.y += (q[1] - me.y) * (Math.abs(q[1] - me.y) > 3 ? 1 : Math.min(1, dt * 6)); }
      else {
        if ((fx || fz) && !scenes.blocked(me.x, me.z, me.x + dx, me.z + dz)) { [me.x, me.z] = world.slide(me.x, me.z, dx, dz, 0.42); bob += sp * 1.9; }
        const y = world.floor(me.x, me.z, me.y); me.y += (y - me.y) * Math.min(1, dt * 14);
      }
      cam.position.set(me.x, me.y + EYE + Math.sin(bob) * 0.025, me.z); cam.rotation.set(me.pitch, -me.yaw, 0); if (cam.fov !== baseFov) { cam.fov = baseFov; cam.updateProjectionMatrix(); }
    } else {
      { const c = taxi.car.position, room = traffic.ahead(c.x, c.z, taxi.heading); taxi.room = Math.max(0, room - 2); }
      taxi.update(dt); filmPause -= dt; const filming = VIEWS[shot] === 'film' && filmPause <= 0 && !!taxi.track; if (!filming && cam.fov !== baseFov) { cam.fov = baseFov; cam.updateProjectionMatrix(); }
      const c = taxi.car.position, h = taxi.heading;
      if (!drags.size && (idleLook += dt) > 3.5) { const a = Math.atan2(Math.sin(lookYaw), Math.cos(lookYaw)), k = Math.exp(-dt * 1.2); lookYaw = a * k; lookPitch = -0.04 + (lookPitch + 0.04) * k; } // the view eases forward again by itself
      if (inside) { cam.position.set(c.x + Math.sin(h) * 0.15, c.y + 1.5, c.z - Math.cos(h) * 0.15); settle = true; cam.rotation.set(lookPitch + taxi.car.rotation.x * 0.6, -(h + lookYaw), 0); }
      else if (filming) { film.update(dt, taxi, cam); const f = film.fov * (cam.aspect < 0.8 ? 1.35 : 1); if (Math.abs(cam.fov - f) > 0.01) { cam.fov = f; cam.updateProjectionMatrix(); } settle = true; }
      else {
        const top = shot === 3, a = h + lookYaw, r = [9, 6.8, 8.5, 34][shot] * zoomOut, p = Math.min(1.45, Math.max(0.05, [0.22, 0.2, 0.24, 1.1][shot] - lookPitch - 0.04)), k = settle ? 1 : 1 - Math.exp(-dt * (top ? 3 : 5.5) * taxi.boost);
        chase.set(c.x - Math.sin(a) * r * Math.cos(p), c.y + 1.3 + r * Math.sin(p), c.z + Math.cos(a) * r * Math.cos(p));
        const wasX = cam.position.x, wasY = cam.position.y, wasZ = cam.position.z; chase.set(wasX + (chase.x - wasX) * k, wasY + (chase.y - wasY) * k, wasZ + (chase.z - wasZ) * k);
        // keep an even distance, whatever the speed
        const dx = chase.x - c.x, dz = chase.z - c.z, l = Math.hypot(dx, dz) || 1, flat = r * Math.cos(p); if (Math.abs(l - flat) > flat * 0.18) { const q = l > flat ? flat * 1.18 : flat * 0.82; chase.x = c.x + (dx / l) * q; chase.z = c.z + (dz / l) * q; }
        // never inside a house: come closer until the car is in sight
        for (let i = 0; i < 9 && !top && (world.insideBuilding(chase.x, chase.z) || !world.sees(c.x, c.z, chase.x, chase.z, 1)); i++) { chase.x += (c.x - chase.x) * 0.16; chase.z += (c.z - chase.z) * 0.16; chase.y += 0.25; }
        chase.y = Math.max(chase.y, world.ground(chase.x, chase.z) + 0.7); cam.position.copy(chase); aimAt.set(c.x + Math.sin(h) * 2.2, c.y + 1.3, c.z - Math.cos(h) * 2.2); cam.lookAt(aimAt); settle = false;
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
    gl.toneMappingExposure = 0.92 + env.night.value * 0.5; rain.update(P, air.rain, sky.haze);
    { const riding = mode === 'taxi', c = taxi.car.position; traffic.update(dt, P, eda.inside || rooms.inside ? null : riding ? { x: c.x, z: c.z, h: taxi.heading, v: taxi.speed, long: 2.2 } : { x: me.x, z: me.z, h: 0, v: 0, long: 0.6 }, Q.view); grass.update(P, scenery.lawn, scenery.painted); if (rooms.inside) grass.mesh.visible = false; eda.update(P); rooms.update(P); }
    cam.getWorldDirection(v); const face = Math.atan2(v.x, -v.z), half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.max(1, cam.aspect)) + Math.abs(cam.rotation.x) * 0.5;
    scenery.update(P.x, P.z, face, Math.abs(v.y) > 0.8 ? 3.1 : half);
    if (finish) finish.render(dt, gl.toneMappingExposure); else gl.render(scene, cam);
    pins();
    if (ui.started) {
      const riding = mode === 'taxi', q = riding ? taxi.car.position : me, h = riding ? taxi.heading : me.yaw; if (!phone || tick % 2 === 0) ui.navigate(q.x, q.z, h, phone ? dt * 2 : dt, riding ? taxi.track ?? undefined : undefined);
      if (tick % 10 === 0) { ui.guide(world.streetName(q.x, q.z), riding ? taxi.speed * 3.6 : null); const door = !riding && !fly && !eda.inside ? rooms.offer(me.x, me.z) : null; if (fly) ui.offer(t('land'), () => setFly(false)); else if (door) ui.offer(t(door.text), () => enter(door.go)); else ui.offer(ui.started && !riding && eda.inside !== 'lift' && eda.atLift(me.x, me.z) ? t(eda.inside ? 'liftDown' : 'liftUp') : null, () => eda.ride(!eda.inside)); }
    }
    if (tick % 8 === 0 && air.cycle) ui.syncSky();
    // lower the resolution on devices that cannot keep up
    if (scenery.ready && document.visibilityState === 'visible') { slow += real; if (++frames === 90) { const ms = slow / 90; if (ms > 21 && ms < 400 && Q.view > (phone ? 380 : 620)) Q.view *= 0.85; else if (ms > 30 && ms < 400 && finish) { finish.dispose(); finish = null; } else if (ms > 30 && ms < 400 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.82); gl.setPixelRatio(ratio); resize(); } slow = frames = 0; } }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  if (location.search.includes('debug')) Object.assign(window, { ng: { me, air, env, sky, fog, finish: () => finish, drawn: () => ({ ...gl.info.render }), world, taxi, ui, gl, scenery, cam, city, stand, ride, mode: () => mode, byId, eda, traffic, grass, rooms, enter, fly: setFly, scenes, film, climate, look: (yaw: number, pitch = 0) => { me.yaw = yaw; me.pitch = pitch; } } });
}
boot();
