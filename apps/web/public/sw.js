/* 问道长生 · Service Worker
 * 缓存版本与预缓存清单由 vite.config.ts 在构建时注入。
 * 静态产物缓存优先；页面导航网络优先；API 与开发资源不接管。
 */
const CACHE_NAME = 'wendao-web-__BUILD_ID__';
const PRECACHE_ASSETS = __PRECACHE_ASSETS__;
const PRECACHE_PATHS = new Set(
  PRECACHE_ASSETS.map((asset) => new URL(asset, self.registration.scope).pathname),
);
const API_PREFIXES = ['/auth', '/saves', '/runs', '/leaderboard', '/me', '/healthz'];
const CACHE_PREFIX = 'wendao-web-';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

function isApiRequest(url) {
  return API_PREFIXES.some((prefix) => (
    url.pathname === prefix || url.pathname.startsWith(`${prefix}/`)
  ));
}

function isDevelopmentRequest(url) {
  return url.pathname.startsWith('/@')
    || url.pathname.startsWith('/src/')
    || url.pathname.startsWith('/node_modules/')
    || url.searchParams.has('t');
}

function isStaticAsset(url) {
  return url.pathname.startsWith('/assets/') || PRECACHE_PATHS.has(url.pathname);
}

async function cacheResponse(request, response) {
  if (!response.ok || response.type !== 'basic') return;
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin
    || isApiRequest(url)
    || isDevelopmentRequest(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok && response.type === 'basic') {
            const cache = await caches.open(CACHE_NAME);
            await Promise.all([
              cache.put(request, response.clone()),
              cache.put('/index.html', response.clone()),
            ]);
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return await cache.match(request)
            || await cache.match('/index.html')
            || Response.error();
        }),
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request)
        .then((cached) => cached || fetch(request)
          .then(async (response) => {
            await cacheResponse(request, response);
            return response;
          })),
    );
  }
});
