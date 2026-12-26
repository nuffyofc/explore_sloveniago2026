# Explore Nova Gorica

## ▶ [Play now](https://nuffyofc.github.io/explore_sloveniago2026/)

**https://nuffyofc.github.io/explore_sloveniago2026/**

![Flying around Eda center](docs/gifs/eda.gif)

| Solkan bridge over the Soča | Gorizia castle |
|---|---|
| ![Solkan bridge](docs/gifs/bridge.gif) | ![Gorizia castle](docs/gifs/castle.gif) |
| **Transalpina, one square in two countries** | **Day turns to night** |
| ![Transalpina](docs/gifs/transalpina.gif) | ![Day to night](docs/gifs/day-to-night.gif) |

### Gameplay shorts
| Take a taxi | Two cities from above | Live at the top |
|---|---|---|
| [![Taxi short](docs/shorts/short-1-taxi.jpg)](docs/shorts/short-1-taxi.mp4) | [![From above short](docs/shorts/short-2-from-above.jpg)](docs/shorts/short-2-from-above.mp4) | [![Eda short](docs/shorts/short-3-live-at-the-top.jpg)](docs/shorts/short-3-live-at-the-top.mp4) |

Click a picture to watch it. Everything is recorded in the game.

Walk through Nova Gorica in 3D, or let a taxi drive you to the sights. It runs in the browser on computers and phones, with nothing to install.

![Bevkov trg in the game](docs/bevkov-trg.jpg)

| The taxi reaching Bevkov trg | Transalpina station square |
|---|---|
| ![Taxi ride with the 3D GPS](docs/taxi.jpg) | ![Station](docs/station.jpg) |
| **The pool by the stadium** | **Perla lounge bar** |
| ![Pool](docs/pool.jpg) | ![Perla lounge](docs/perla.jpg) |

![Road map with a taxi route from A to B](docs/roads.jpg)

## What you can do
- **Walk** the real streets of Nova Gorica, Gorizia, Šempeter, Vrtojba, Solkan and Kromberk.
- **Go inside:** swim in the pool by the stadium, sit in the Perla lounge, see a room in Perla and in Park, and ride the lift to the top floor of Eda center. The whole floor is one home and office, with glass on every side and a balcony you can walk all the way round.
- **Fly** with the free camera and land where you like.
- **Take a taxi from any point A to any point B.** Tap any road, junction, bus stop or place on the road map, or search for a street. You see the route, distance and time, and the taxi drives it by itself, filmed by moving cameras or from one of three other views.
- **Take the tour**, which visits the sights one after another, hands-free.
- **Follow the 3D GPS** in the bottom left: street name, speed and next turn. Zoom it, tilt it or lock it north up.
- **Change the time and weather**: day and night, seasons, clouds, rain, fog, and wind that bends the trees, grass and rain. It can follow the live weather.
- **Look up places**: opening hours, bus lines, and a Google Maps link for live hours, photos and menus.
- Use it in **Slovene, Italian or English**.

## Controls
| | Computer | Phone |
|---|---|---|
| Walk | W A S D or arrow keys, Shift to run | Left thumb |
| Look around | Drag the mouse | Right thumb |
| Free camera | F, then W A S D, E up, Q down, Shift faster | Menu, then left thumb |
| Doors and lift | E or the button | The button |
| Change taxi view | V | Camera button |
| Zoom the outside taxi view | Mouse wheel | |
| GPS | Wheel zooms, drag up or down to tilt, click for the full map | + and − buttons |

Link straight to a place by adding its id, for example [`?place=solkanski-most`](https://nuffyofc.github.io/explore_sloveniago2026/?place=solkanski-most). The ids are in [`public/data/places.json`](public/data/places.json).

## What is real and what is not
- **Real:** streets, building footprints and heights, terrain, tree positions, and ground and roof colours.
- **Modelled by hand from reference photos:** the town hall, theatre, library, Bevkov trg, Eda center, Perla, the station, Kostanjevica, Solkan church, Vila Rafut, the Solkan bridge, Gorizia castle, Park and the pool. They are close likenesses, not surveyed copies.
- **Recreated from photos:** the pool, hotel rooms, lounge and restaurant. The look is right; exact layouts, floors and doors are approximate.
- **Made up:** the full-floor home in Eda. The tower and the view are real, the floor plan and furniture are not.
- **Shops** stand where OpenStreetMap has them. Shops deep inside a mall are left out. What you see through the glass is a typical room for that trade, not the real interior.
- **Buses** drive the real shapes of the town lines, but not to the live timetable.
- **Generated:** windows and walls of all other buildings, and cars.
- **Opening hours** were checked on 24 December 2026 and can change.

## Run it yourself
Needs Node.js 22 or newer.

```
npm install
npm run dev
```

`npm test` checks taxi routes, walls and opening hours. `npm run build` makes the site in `dist/`. Every push to `main` publishes it.

The scripts in [`pipeline/`](pipeline) made the city data. You only need them to rebuild it. The design is described in [`PLAN.md`](PLAN.md).

## Data
© OpenStreetMap contributors (ODbL) · GURS / ARSO laser scan and aerial photos (CC BY 4.0) · Geoportale Nazionale orthophoto (Italy) · Mapzen Terrain Tiles · timetables from [Brezavta](https://brezavta.si) · weather from [Open-Meteo](https://open-meteo.com). Built with [three.js](https://threejs.org), [postprocessing](https://github.com/pmndrs/postprocessing) and [N8AO](https://github.com/N8python/n8ao).
