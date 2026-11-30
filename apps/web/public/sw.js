/* 问道长生 · Service Worker
 * 缓存版本与预缓存清单由 vite.config.ts 在构建时注入。
 * 静态产物缓存优先；页面导航网络优先；API 与开发资源不接管。
 */
const CACHE_NAME = 'wendao-web-__BUILD_ID__';
const PRECACHE_ASSETS = __PRECACHE_ASSETS__;
const RUNTIME_ASSETS = __RUNTIME_ASSETS__;
const SCOPE_URL = new URL('./', self.registration.scope);
const INDEX_URL = new URL('./index.html', SCOPE_URL).href;
const PRECACHE_PATHS = new Set(PRECACHE_ASSETS.map((asset) => new URL(asset, SCOPE_URL).pathname));
const API_PREFIXES = ['/auth', '/saves', '/runs', '/leaderboard', '/me', '/healthz'];
const CACHE_PREFIX = 'wendao-web-';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(PRECACHE_ASSETS).catch(async (error) => {
          // 单个预缓存资源缺失不应阻止新版本 SW 启用；清理半成品缓存后降级为在线使用。
          console.warn('问道长生预缓存失败，已跳过离线缓存：', error);
          await caches.delete(CACHE_NAME);
        }),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_ALL') return;
  event.waitUntil(
    (async () => {
      const source = event.source;
      const client =
        source && typeof source.postMessage === 'function'
          ? source
          : event.clientId
            ? await self.clients.get(event.clientId)
            : null;
      const cache = await caches.open(CACHE_NAME);
      let cached = 0;
      try {
        for (let index = 0; index < RUNTIME_ASSETS.length; index += 8) {
          const batch = RUNTIME_ASSETS.slice(index, index + 8);
          await cache.addAll(batch);
          cached += batch.length;
          client?.postMessage({ type: 'CACHE_PROGRESS', cached, total: RUNTIME_ASSETS.length });
        }
        client?.postMessage({ type: 'CACHE_ALL_DONE', cached, total: RUNTIME_ASSETS.length });
      } catch (error) {
        client?.postMessage({
          type: 'CACHE_ALL_ERROR',
          cached,
          total: RUNTIME_ASSETS.length,
          message: String(error),
        });
      }
    })(),
  );
});

function isApiRequest(url) {
  return API_PREFIXES.some(
    (prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
  );
}

function isDevelopmentRequest(url) {
  return (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.searchParams.has('t')
  );
}

function isStaticAsset(url) {
  const assetsUrl = new URL('./assets/', SCOPE_URL);
  return url.pathname.startsWith(assetsUrl.pathname) || PRECACHE_PATHS.has(url.pathname);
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
  if (url.origin !== self.location.origin || isApiRequest(url) || isDevelopmentRequest(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok && response.type === 'basic') {
            const cache = await caches.open(CACHE_NAME);
            await Promise.all([
              cache.put(request, response.clone()),
              cache.put(INDEX_URL, response.clone()),
            ]);
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(request)) || (await cache.match(INDEX_URL)) || Response.error();
        }),
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then(async (response) => {
            await cacheResponse(request, response);
            return response;
          }),
      ),
    );
  }
});
