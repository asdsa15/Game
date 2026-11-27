import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import './styles.css';

createApp(App).use(createPinia()).use(router).mount('#app');

// 仅生产构建注册，避免 Vite 开发资源被 Service Worker 缓存。
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error: unknown) => {
      console.warn('Service Worker 注册失败，游戏将继续正常运行。', error);
    });
  });
}
