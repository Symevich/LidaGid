/* ============================================================
   sw.js — ЛідаГід (PWA / offline mode)

   • Каркас (HTML, CSS, JS, data, icons) — cache-first + precache.
   • Фота і аўдыя — stale-while-revalidate.
   • Range-запыты да аўдыя (Safari/iOS) абслугоўваюцца з поўнай
     копіі ў кэшы, каб агучка працавала і без сеткі.
   • Leaflet з unpkg — stale-while-revalidate у асобным кэшы.
   • OSM-тайлы і Google Fonts — толькі сетка (вядомае абмежаванне).

   Пры змене статыкі паднімайце VERSION ніжэй.
   ============================================================ */

const VERSION = 'v131';

const SHELL_CACHE  = `lidagid-shell-${VERSION}`;
const MEDIA_CACHE  = `lidagid-media-${VERSION}`;
const VENDOR_CACHE = `lidagid-vendor-${VERSION}`;

const CURRENT_CACHES = [SHELL_CACHE, MEDIA_CACHE, VENDOR_CACHE];

const DATA_FILES = [
  './data/sights.json', './data/sights.ru.json', './data/sights.en.json',
  './data/enterprises.json', './data/enterprises.ru.json', './data/enterprises.en.json',
  './data/people.json', './data/people.ru.json', './data/people.en.json',
  './data/cities.json', './data/cities.ru.json', './data/cities.en.json',
  './data/region.json', './data/region.ru.json', './data/region.en.json',
  './data/routes.json', './data/routes.ru.json', './data/routes.en.json',
];

const SHELL_ASSETS = [
  './',
  './index.html',
  './welcome.html',
  './manifest.json',
  './css/normalize.css',
  './css/style.css',
  './js/i18n.js',
  './js/app.js',
  './js/vendor/qrcode.js',
  './assets/icons/favicon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  ...DATA_FILES,
];

const VENDOR_ORIGINS = ['https://unpkg.com'];

const withVersion = (url) => (/\.(css|js)$/.test(url) ? `${url}?v=${VERSION}` : url);

/* ── install: precache the shell ── */
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(SHELL_ASSETS.map(async (url) => {
      try { await cache.add(new Request(withVersion(url), { cache: 'reload' })); }
      catch (e) { /* optional asset — ignore */ }
    }));
    await self.skipWaiting();
  })());
});

/* ── activate: drop caches from previous versions ── */
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((key) => key.startsWith('lidagid-') && !CURRENT_CACHES.includes(key)).map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

/* ── fetch: route by request kind ── */
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (url.origin !== self.location.origin) {
    if (VENDOR_ORIGINS.some((origin) => url.origin === origin)) {
      event.respondWith(staleWhileRevalidate(req, VENDOR_CACHE));
    }
    return;
  }

  if (url.pathname.includes('/assets/')) {
    event.respondWith(req.headers.has('range')
      ? serveRange(req, MEDIA_CACHE)
      : staleWhileRevalidate(req, MEDIA_CACHE));
    return;
  }

  event.respondWith(cacheFirst(req));
});

/* ── strategies ── */

async function cacheFirst(req) {
  const cached = await caches.match(req);
  if (cached) return cached;

  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(req, res.clone());
    }
    return res;
  } catch (e) {
    if (req.mode === 'navigate') {
      const shell = await caches.match('./index.html');
      if (shell) return shell;
    }
    return offlineResponse();
  }
}

async function staleWhileRevalidate(req, cacheName) {
  const cache  = await caches.open(cacheName);
  const cached = await cache.match(req);

  const network = fetch(req)
    .then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
      return res;
    })
    .catch(() => null);

  return cached || (await network) || offlineResponse();
}

/* Range-запыты: спачатку спрабуем узяць поўную копію з кэша,
   інакш спампоўваем файл цалкам, кладзём у кэш і вяртаем зрэз. */
async function serveRange(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cachedFull = await cache.match(req, { ignoreVary: true }) || await cache.match(req.url);

  if (cachedFull) {
    try { return await rangeFromResponse(cachedFull, req); }
    catch (e) { /* fall through to network */ }
  }

  try {
    const headers = new Headers(req.headers);
    headers.delete('range');
    const fullReq = new Request(req.url, { headers, credentials: req.credentials });
    const res = await fetch(fullReq);
    if (!res || !res.ok) return res || offlineResponse();

    const cacheRes = res.clone();
    await cache.put(req.url, cacheRes);
    return await rangeFromResponse(res, req);
  } catch (e) {
    return offlineResponse();
  }
}

async function rangeFromResponse(response, req) {
  const range = req.headers.get('range') || '';
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  if (!match) return response;

  const buffer = await response.clone().arrayBuffer();
  const size = buffer.byteLength;
  let start = match[1] ? parseInt(match[1], 10) : 0;
  let end = match[2] ? parseInt(match[2], 10) : size - 1;

  if (!Number.isFinite(start) || start < 0) start = 0;
  if (!Number.isFinite(end) || end >= size) end = size - 1;

  if (start >= size || start > end) {
    return new Response(null, {
      status: 416,
      statusText: 'Range Not Satisfiable',
      headers: { 'Content-Range': `bytes */${size}` },
    });
  }

  const chunk = buffer.slice(start, end + 1);
  return new Response(chunk, {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Content-Type': response.headers.get('Content-Type') || 'audio/mpeg',
      'Content-Length': String(chunk.byteLength),
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Accept-Ranges': 'bytes',
    },
  });
}

function offlineResponse() {
  return new Response('Offline', {
    status: 504,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

/* Захоўванне выбраных аўдыёфайлаў для офлайна (па запыце з сайта). */
self.addEventListener('message', event => {
  const data = event.data;
  if (!data || data.type !== 'CACHE_URLS' || !Array.isArray(data.urls)) return;
  const urls = [...new Set(data.urls.filter(Boolean))];
  if (!urls.length) return;

  event.waitUntil((async () => {
    const cache = await caches.open(MEDIA_CACHE);
    let done = 0;
    for (const url of urls) {
      try {
        const absolute = new URL(url, self.registration.scope).href;
        await cache.add(new Request(absolute, { cache: 'reload' }));
        done++;
      } catch (e) {
        /* optional media — ignore */
      }
    }
    const message = { type: 'CACHE_DONE', done, total: urls.length };
    try { event.source?.postMessage(message); } catch (e) {}
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach(client => client.postMessage(message));
  })());
});
