import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import './styles.css';
import './motion.css';
import { replaceRuntimeContent } from '@wendao/content';
import { api } from './api';
import { installObservability } from './observability';
import { getThemeController } from './theme';

// 在异步内容请求前定下主题，避免系统暗色下首屏闪白。
getThemeController(window);

// 可观测性：全局错误 + 表现层降级计数，批量上报 /analytics/observability。
// 默认静默：本地单文件版(file:)、离线、未登录都不上报；装配失败不拦住启动。
installObservability();

async function bootstrap(): Promise<void> {
  if (window.location.protocol !== 'file:') {
    try {
      const snapshot = await api.getContentSnapshot({ signal: AbortSignal.timeout(5_000) });
      replaceRuntimeContent(snapshot.tables, snapshot.version);
    } catch (error: unknown) {
      console.warn('内容版本拉取失败，使用构建内内容。', error);
    }
  }
  createApp(App).use(createPinia()).use(router).mount('#app');
}

void bootstrap();

// 本地单文件版没有同源 API；联网部署才注册 PWA 缓存。
if (
  import.meta.env.PROD &&
  /^https?:$/.test(window.location.protocol) &&
  'serviceWorker' in navigator
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((error: unknown) => {
      console.warn('Service Worker 注册失败，游戏将继续正常运行。', error);
    });
  });
}
