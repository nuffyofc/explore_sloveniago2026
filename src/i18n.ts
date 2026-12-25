export type Lang = 'sl' | 'it' | 'en';
const T = {
  tagline: ['Sprehodi se po mestu ali se pelji s taksijem.', 'Passeggia per la città o prendi un taxi.', 'Walk the city, or let a taxi drive you.'],
  loading: ['Nalagam mesto', 'Carico la città', 'Loading the city'],
  failed: ['Mesta ni bilo mogoče naložiti. Preveri povezavo in poskusi znova.', 'Impossibile caricare la città. Controlla la connessione e riprova.', 'The city could not be loaded. Check your connection and try again.'],
  retry: ['Poskusi znova', 'Riprova', 'Try again'],
  startWalk: ['Začni sprehod', 'Inizia a piedi', 'Start walking'],
  startTour: ['Ogled s taksijem', 'Tour in taxi', 'Taxi tour'],
  helpKeys: ['Hodi s tipkami W A S D, glej okoli z vlečenjem miške, teci s Shift. Tipka M odpre meni, V v taksiju menja kamero, F je prosta kamera.', 'Cammina con W A S D, guarda trascinando il mouse, corri con Maiusc. M apre il menu, V in taxi cambia vista, F è la camera libera.', 'Walk with W A S D, drag the mouse to look, hold Shift to run. M opens the menu; V changes the camera in the taxi, F is the free camera.'],
  helpTouch: ['Levi palec hodi, desni gleda okoli.', 'Pollice sinistro per camminare, destro per guardare.', 'Left thumb walks, right thumb looks around.'],
  places: ['Kraji', 'Luoghi', 'Places'], map: ['Zemljevid', 'Mappa', 'Map'], close: ['Zapri', 'Chiudi', 'Close'],
  search: ['Išči kraj ali postajo', 'Cerca un luogo o una fermata', 'Search places and stops'],
  sight: ['Znamenitosti', 'Attrazioni', 'Sights'], business: ['Večji lokali in trgovine', 'Negozi e attività', 'Larger businesses'], stop: ['Avtobusne postaje', 'Fermate', 'Bus stops'],
  noMatch: ['Ni zadetkov.', 'Nessun risultato.', 'Nothing matches.'],
  taxiHere: ['Pelji me s taksijem', 'Portami in taxi', 'Take a taxi there'], walkHere: ['Postavi me tja', 'Portami subito', 'Jump there'],
  google: ['Google Zemljevidi: ure, slike, meni', 'Google Maps: orari, foto, menù', 'Google Maps: hours, photos, menu'], googleStop: ['Odhodi v Google Zemljevidih', 'Partenze su Google Maps', 'Departures on Google Maps'], site: ['Uradna stran', 'Sito ufficiale', 'Official site'],
  open: ['Odprto', 'Aperto', 'Open'], closed: ['Zaprto', 'Chiuso', 'Closed'], until: ['do', 'fino alle', 'until'], opens: ['odpre', 'apre', 'opens'], today: ['danes', 'oggi', 'today'], always: ['Odprto 24 ur', 'Aperto 24 ore', 'Open 24 hours'],
  noHours: ['Ure niso preverjene. Poglej v Google Zemljevide.', 'Orari non verificati. Controlla su Google Maps.', 'Hours not confirmed. Check Google Maps.'],
  srcOfficial: ['Vir: uradna stran, preverjeno 24. 12. 2026', 'Fonte: sito ufficiale, verificato il 24/12/2026', 'Source: official site, checked 24 Dec 2026'], srcOsm: ['Vir: OpenStreetMap', 'Fonte: OpenStreetMap', 'Source: OpenStreetMap'],
  lines: ['Linije', 'Linee', 'Lines'], noLines: ['Linije na zemljevidu niso vpisane.', 'Linee non indicate sulla mappa.', 'No lines are recorded for this stop.'],
  rideTo: ['Vožnja do', 'In viaggio verso', 'On the way to'], minutes: ['min', 'min', 'min'], faster: ['Hitreje', 'Più veloce', 'Faster'], skip: ['Preskoči', 'Salta', 'Skip ahead'], getOut: ['Izstopi', 'Scendi', 'Get out'],
  viewOut: ['Pogled od zunaj', 'Vista esterna', 'Outside view'], viewIn: ['Pogled s sedeža', 'Vista dal sedile', 'Seat view'], tour: ['Ogled mesta', 'Tour della città', 'City tour'], tourDone: ['Ogled je končan.', 'Il tour è finito.', 'The tour is finished.'],
  noRoute: ['Taksi tja ne more.', 'Il taxi non può arrivarci.', 'The taxi cannot get there.'], you: ['Tukaj si', 'Sei qui', 'You are here'], language: ['Jezik', 'Lingua', 'Language'], walk: ['Hoja', 'A piedi', 'Walk'],
  sky: ['Čas in vreme', 'Ora e meteo', 'Time and weather'], time: ['Ura', 'Ora', 'Time'], cycle: ['Dan in noč tečeta', 'Giorno e notte scorrono', 'Day and night cycle'], dayLength: ['Dolžina dneva', 'Durata del giorno', 'Length of a day'],
  clouds: ['Oblaki', 'Nuvole', 'Clouds'], rain: ['Dež', 'Pioggia', 'Rain'], fog: ['Megla', 'Nebbia', 'Fog'], now: ['Zdaj v Gorici', 'Adesso a Gorizia', 'Now in Gorica'],
  turnLeft: ['Zavij levo', 'Gira a sinistra', 'Turn left'], turnRight: ['Zavij desno', 'Gira a destra', 'Turn right'], bearLeft: ['Drži se levo', 'Tieni la sinistra', 'Keep left'], bearRight: ['Drži se desno', 'Tieni la destra', 'Keep right'], arrive: ['Cilj', 'Destinazione', 'Destination'], straight: ['Naravnost', 'Dritto', 'Straight on'],
  zoomIn: ['Približaj', 'Ingrandisci', 'Zoom in'], zoomOut: ['Oddalji', 'Riduci', 'Zoom out'], tilt: ['3D ali 2D', '3D o 2D', '3D or 2D'], northUp: ['Sever zgoraj ali po smeri', 'Nord in alto o direzione', 'North up or heading up'], more: ['Več', 'Altro', 'More'], camera: ['Kamera (V)', 'Vista (V)', 'Camera (V)'],
  fly: ['Prosta kamera', 'Camera libera', 'Free camera'], land: ['Pristani tukaj', 'Atterra qui', 'Land here'],
  routeHelp: ['Tapni kjerkoli na cesto ali kraj.', 'Tocca una strada o un luogo qualsiasi.', 'Tap any road or place.'], from: ['Od', 'Da', 'From'], to: ['Do', 'A', 'To'], myPlace: ['Kjer sem', 'Dove sono', 'Where I am'], pick: ['Izberi na zemljevidu', 'Scegli sulla mappa', 'Choose on the map'], drive: ['Pelji', 'Parti', 'Drive'], about: ['O kraju', 'Info', 'About'], road: ['Cesta', 'Strada', 'Road'], roads: ['Taksi od A do B', 'Taxi da A a B', 'Taxi from A to B'],
  menu: ['Meni', 'Menu', 'Menu'], season: ['Letni čas', 'Stagione', 'Season'], summer: ['Poletje', 'Estate', 'Summer'], autumn: ['Jesen', 'Autunno', 'Autumn'], winter: ['Zima', 'Inverno', 'Winter'], era: ['Meja na Trgu Evrope', 'Il confine in Piazza Transalpina', 'The border on Europe Square'], eraNow: ['Danes', 'Oggi', 'Today'],
  wind: ['Veter', 'Vento', 'Wind'], auto: ['Vreme se spreminja', 'Il tempo cambia', 'Changing weather'], noWeather: ['Vremena ni bilo mogoče dobiti.', 'Meteo non disponibile.', 'The weather could not be fetched.'],
  departures: ['Naslednji odhodi', 'Prossime partenze', 'Next departures'], noBus: ['Danes ni več odhodov.', 'Oggi non ci sono altre partenze.', 'No more departures today.'], noBusData: ['Voznega reda ni bilo mogoče dobiti.', 'Orario non disponibile.', 'The timetable could not be fetched.'],
  enter_bazen: ['Vstopi v bazen', 'Entra in piscina', 'Into the pool'], enter_perla: ['V bar hotela Perla', 'Nel bar del Perla', 'Into the Perla lounge'], enter_park: ['V restavracijo hotela Park', 'Nel ristorante del Park', 'Into the Park restaurant'], goOut: ['Ven', 'Esci', 'Go outside'], toRoom: ['V hotelsko sobo', 'In camera', 'Up to the room'], toLounge: ['Dol v bar', 'Giù al bar', 'Down to the lounge'], toRestaurant: ['Dol v restavracijo', 'Giù al ristorante', 'Down to the restaurant'],
  enterEda: ['V stanovanje', "Nell'appartamento", 'Into the apartment'], lift: ['Dvigalo', 'Ascensore', 'Lift'], liftUp: ['Dvigalo do stanovanja, 14. nadstropje', "Ascensore per l'appartamento, 14° piano", 'Lift to the apartment, 14th floor'], liftDown: ['Dvigalo v pritličje', 'Ascensore al piano terra', 'Lift to the ground floor'],
  credit: ['Podatki', 'Dati', 'Data'],
} as const;
export type Key = keyof typeof T;
const ORDER: Lang[] = ['sl', 'it', 'en'];
const saved = (() => { try { return localStorage.getItem('lang'); } catch { return null; } })() ?? navigator.language.slice(0, 2);
export let lang: Lang = ORDER.includes(saved as Lang) ? (saved as Lang) : 'en';
export function setLang(l: Lang) { lang = l; document.documentElement.lang = l; try { localStorage.setItem('lang', l); } catch { /* private mode */ } }
export const t = (k: Key) => T[k][ORDER.indexOf(lang)];
export const weekday = (d: Date) => new Intl.DateTimeFormat(lang, { weekday: 'long', timeZone: 'UTC' }).format(d);
