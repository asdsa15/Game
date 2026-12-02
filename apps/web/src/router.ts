import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router';
import { useSession } from './stores/session';

const router = createRouter({
  history: window.location.protocol === 'file:' ? createWebHashHistory() : createWebHistory(),
  routes: [
    { path: '/', redirect: '/home' },
    {
      path: '/login',
      name: 'auth',
      component: () => import('./views/AuthView.vue'),
      meta: { guest: true },
    },
    // 主页是本地云存档/榜单入口，游客也要能看（HomeView 全程用 session.user?. 可选链）。
    {
      path: '/home',
      name: 'home',
      component: () => import('./views/HomeView.vue'),
      meta: { public: true },
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('./views/AdminView.vue'),
      meta: { admin: true },
    },
    {
      path: '/play',
      name: 'play',
      component: () => import('./views/PlayView.vue'),
      meta: { public: true },
    },
    { path: '/:pathMatch(.*)*', redirect: '/home' },
  ],
});

const CHUNK_RETRY_KEY = 'wendao.chunk-retry';
const ROUTE_ERROR_EVENT = 'wendao:route-error';
const ROUTE_READY_EVENT = 'wendao:route-ready';

function readChunkRetryFlag(): boolean {
  try {
    return window.sessionStorage.getItem(CHUNK_RETRY_KEY) === '1';
  } catch {
    return false;
  }
}

function writeChunkRetryFlag(value: boolean): void {
  try {
    if (value) window.sessionStorage.setItem(CHUNK_RETRY_KEY, '1');
    else window.sessionStorage.removeItem(CHUNK_RETRY_KEY);
  } catch {
    // 隐私模式或 file:// 下存储不可用时，仍保留当前页面的错误提示与手动重试。
  }
}

function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|importing a module script failed|chunkloaderror|loading chunk|failed to fetch|preload css/i.test(
    message,
  );
}

function notifyRouteError(message: string, retrying: boolean): void {
  window.dispatchEvent(new CustomEvent(ROUTE_ERROR_EVENT, { detail: { message, retrying } }));
}

router.afterEach(() => {
  writeChunkRetryFlag(false);
  window.dispatchEvent(new CustomEvent(ROUTE_READY_EVENT));
});

router.onError((error) => {
  if (isChunkLoadError(error) && !readChunkRetryFlag()) {
    writeChunkRetryFlag(true);
    notifyRouteError('页面资源加载失败，正在重试一次…', true);
    window.setTimeout(() => window.location.reload(), 800);
    return;
  }
  writeChunkRetryFlag(false);
  notifyRouteError('页面资源加载失败，请检查网络后点击重试。', false);
});

router.beforeEach(async (to) => {
  const s = useSession();
  if (!s.ready) await s.bootstrap();
  if (!to.meta.public && !to.meta.guest && !s.user) return { name: 'auth' };
  if (to.meta.admin && s.user?.role !== 'admin') return { name: 'home' };
  if (to.meta.guest && s.user) return { name: 'home' };
  return true;
});

export default router;
