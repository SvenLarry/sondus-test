/* Sondus — Service Worker
   Zweck: App startet ohne Netz, und einmal geladene Kartenkacheln
   bleiben im Wald verfügbar. */

const SHELL = 'sg-shell-v9f';   // bei jeder neuen Fassung hochzaehlen
const TILES = 'sg-tiles-v1';
const MAX_TILES = 12000;         // ca. 450–900 MB je nach Kachelgröße

const SHELL_FILES = [
  './',
  './index.html',
  './by_tk25_index.js',
  './schlachten.js',
  './neufunde.js',
  './wmaps.js',
  './spuren/index.json',
  './manifest.webmanifest',
  './leaflet.css',
  './leaflet.js',
  './geotiff.js'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(SHELL)
      .then(c => c.addAll(SHELL_FILES).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== SHELL && k !== TILES).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// Alle Kartenquellen, die offline verfuegbar sein sollen.
// Dazu gehoeren auch die Hoehendaten-Dienste: nur wenn die im Speicher
// liegen, laesst sich das Relief im Funkloch noch neu berechnen.
const TILE_HOSTS = [
  'tile.openstreetmap.org', 'tile.opentopomap.org',
  'sgx.geodatenzentrum.de', 'geodienste.bfn.de',
  'wms.nrw.de', 'wcs.nrw.de', 's3.amazonaws.com', 'tiles.mapterhorn.com',
  'geodaten-mv.de', 'geodienste.sachsen.de',
  'geoservices.bayern.de', 'geoproxy.geoportal-th.de',
  'owsproxy.lgl-bw.de', 'isk.geobasis-bb.de',
  'geodienste.hamburg.de', 'geodienste.bremen.de', 'bayernwolke.de',
  'geodatendienste.denkmalatlas.niedersachsen.de', 'isk.geobasis-bb.de',
  'dienste.gdi-sh.de',
  'geodatenportal.sachsen-anhalt.de', 'umweltdaten.hessen.de',
  'service.gdi-sh.de', 'geoportal.rlp.de', 'geo4.service24.rlp.de', 'warper.wmflabs.org', 'gds-srv.hessen.de', 'geoportal.saarland.de',
  'gdi.berlin.de', 'tms-1.kartenforum.slub-dresden.de', 'tms-2.kartenforum.slub-dresden.de',
  'opendata.geoservices.lgln.niedersachsen.de',
  'opendata.lgln.niedersachsen.de',
  // neu 12.12.2026: Boden, Moor, Satellit, Hessen-Altkarten, NASA
  'services.bgr.de', 'inspire.brandenburg.de', 'tiles.maps.eox.at',
  'umweltkarten.lung-mv.de', 'wms.hlgl.uni-marburg.de', 'nibis.lbeg.de',
  'gibs.earthdata.nasa.gov', 'geodienste.denkx.de'
];
// Server, die Bilder anzeigen, aber keine CORS-Abfrage erlauben: ihre Antworten sind "opak".
// Nur dort werden solche Antworten gespeichert (Saarland), sonst frisst es Speicherplatz.
const OPAK_HOSTS = ['geoportal.saarland.de'];
function isOpak(url) {
  try { const h = new URL(url).hostname; return OPAK_HOSTS.some(t => h === t || h.endsWith('.' + t)); }
  catch (e) { return false; }
}
function isTile(url) {
  try { const h = new URL(url).hostname;
    return TILE_HOSTS.some(t => h === t || h.endsWith('.' + t));
  } catch (e) { return false; }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url;

  // Kartenkacheln: erst Netz (frisch), sonst Cache (Funkloch)
  if (isTile(url)) {
    e.respondWith(
      fetch(req).then(res => {
        if (res && (res.status === 200 || (res.type === 'opaque' && isOpak(url)))) {
          const copy = res.clone();
          caches.open(TILES).then(c => {
            c.put(req, copy);
            trimTiles(c);
          });
        }
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  // App selbst: erst Cache (schneller Start), im Hintergrund auffrischen
  e.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(SHELL).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});

let trimming = false;
async function trimTiles(cache) {
  if (trimming) return;
  trimming = true;
  try {
    const keys = await cache.keys();
    if (keys.length > MAX_TILES) {
      // älteste zuerst raus
      const over = keys.length - MAX_TILES;
      for (let i = 0; i < over; i++) await cache.delete(keys[i]);
    }
  } catch (e) {}
  trimming = false;
}
