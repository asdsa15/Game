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
    { path: '/home', name: 'home', component: () => import('./views/HomeView.vue') },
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

router.beforeEach(async (to) => {
  const s = useSession();
  if (!s.ready) await s.bootstrap();
  if (!to.meta.public && !to.meta.guest && !s.user) return { name: 'auth' };
  if (to.meta.admin && s.user?.role !== 'admin') return { name: 'home' };
  if (to.meta.guest && s.user) return { name: 'home' };
  return true;
});

export default router;
