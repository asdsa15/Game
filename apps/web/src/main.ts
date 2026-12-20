import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import './styles.css';
import './tokens.css';
import './motion.css';
import './views/play/play-shared.css';
// S19 打包真衬线：Noto Serif SC unicode-range 分包（带编号 = 101 个分块，浏览器按需下载命中块），
// 不用 chinese-simplified-400.css（那是 1.5M 整包，无 range 切片）。本地/PWA 离线可用。
import '@fontsource/noto-serif-sc/400.css';
import '@fontsource/noto-serif-sc/700.css';
import { CONTENT_DIGEST, replaceRuntimeContent } from '@wendao/content';
import { api } from './api';
import { installObservability } from './observability';
import { getThemeController } from './theme';
import { useGame } from './stores/game';

// 在异步内容请求前定下主题，避免系统暗色下首屏闪白。
getThemeController(window);

// 可观测性：全局错误 + 表现层降级计数，批量上报 /analytics/observability。
// 默认静默：本地单文件版(file:)、离线、未登录都不上报；装配失败不拦住启动。
installObservability();

// 先挂载内置内容，避免离线/API 慢时白屏；快照只作后台增强。
createApp(App).use(createPinia()).use(router).mount('#app');

async function hydrateContent(): Promise<void> {
  if (window.location.protocol === 'file:') return;
  try {
    // 先问小体积版本号：与构建内指纹一致就跳过 0.57MiB 快照，省流量也省首屏等待。
    const remote = await api.getContentVersion({ signal: AbortSignal.timeout(5_000) });
    if (remote.digest === CONTENT_DIGEST) return;
    const snapshot = await api.getContentSnapshot({ signal: AbortSignal.timeout(5_000) });
    // 已开局时不再替换内容，避免运行中的存档与内容版本中途漂移。
    if (useGame().hasGame) return;
    replaceRuntimeContent(snapshot.tables, snapshot.version);
  } catch (error: unknown) {
    console.warn('内容版本拉取失败，使用构建内内容。', error);
  }
}

void hydrateContent();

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
