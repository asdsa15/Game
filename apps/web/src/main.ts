import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import './styles.css';
import { replaceRuntimeContent } from '@wendao/content';
import { api } from './api';
import { getThemeController } from './theme';

// 在异步内容请求前定下主题，避免系统暗色下首屏闪白。
getThemeController(window);

async function bootstrap(): Promise<void> {
  try {
    const snapshot = await api.getContentSnapshot();
    replaceRuntimeContent(snapshot.tables, snapshot.version);
  } catch (error: unknown) {
    console.warn('内容版本拉取失败，使用构建内内容。', error);
  }
  createApp(App).use(createPinia()).use(router).mount('#app');
}

void bootstrap();

// 仅生产构建注册，避免 Vite 开发资源被 Service Worker 缓存。
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error: unknown) => {
      console.warn('Service Worker 注册失败，游戏将继续正常运行。', error);
    });
  });
}
