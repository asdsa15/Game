<script setup lang="ts">
import { computed, onMounted, onUnmounted, provide, ref } from 'vue';
import { RouterView, useRoute } from 'vue-router';
import { api } from './api';
import { useGame } from './stores/game';
import { getThemeController } from './theme';
import InkIcon from './components/InkIcon.vue';
import SceneImage from './components/SceneImage.vue';
import { loadingSceneKey, transitionSceneKey } from './scene-assets';

const { theme, toggleTheme } = getThemeController(window);
const route = useRoute();
const game = useGame();
const isActivePlay = computed(
  () => route.path === '/play' && game.hasGame && game.phase !== 'create',
);
const status = ref<'checking' | 'ok' | 'down'>('checking');
const version = ref('');
provide('wendao-api-status', { status, version });
const routeError = ref('');
const routeRetrying = ref(false);
let timer = 0;
let pinging = false;

function handleRouteError(event: Event): void {
  const detail = (event as CustomEvent<{ message?: string; retrying?: boolean }>).detail;
  routeError.value = detail?.message ?? '页面资源加载失败，请重试。';
  routeRetrying.value = detail?.retrying === true;
}

function handleRouteReady(): void {
  routeError.value = '';
  routeRetrying.value = false;
}

function retryRoute(): void {
  try {
    window.sessionStorage.removeItem('wendao.chunk-retry');
  } catch {
    // 存储不可用时直接重载，让路由错误处理重新判断。
  }
  window.location.reload();
}

async function ping(): Promise<void> {
  if (pinging) return;
  pinging = true;
  try {
    const h = await api.health();
    status.value = h.ok ? 'ok' : 'down';
    version.value = h.version;
  } catch {
    status.value = 'down';
  } finally {
    pinging = false;
  }
}

onMounted(() => {
  window.addEventListener('wendao:route-error', handleRouteError);
  window.addEventListener('wendao:route-ready', handleRouteReady);
  void ping();
  timer = window.setInterval(() => void ping(), 15_000);
});
onUnmounted(() => {
  window.removeEventListener('wendao:route-error', handleRouteError);
  window.removeEventListener('wendao:route-ready', handleRouteReady);
  window.clearInterval(timer);
});
</script>

<template>
  <div class="shell" :class="{ 'is-play-mode': isActivePlay }">
    <header v-if="!isActivePlay" class="topbar">
      <span class="brand"><InkIcon name="dao" :size="22" />问道长生</span>
      <span class="sub">云存档 · 本地服务</span>
      <span class="spacer" />
      <span class="dot" :class="status" />
      <span class="api" :class="{ 'pill cinnabar': status === 'down' }">
        {{
          status === 'ok'
            ? `灵脉通畅 · 卷${version}`
            : status === 'down'
              ? '未入宗门 · 仅本地修行'
              : '灵脉推演中…'
        }}
      </span>
      <button
        class="theme-toggle"
        type="button"
        :aria-label="theme === 'dark' ? '切换到日间模式' : '切换到暗色模式'"
        :title="theme === 'dark' ? '切换到日间模式' : '切换到暗色模式'"
        @click="toggleTheme"
      >
        <span aria-hidden="true">{{ theme === 'dark' ? '昼' : '夜' }}</span>
      </button>
    </header>

    <!-- P2：路由重试期间的过场图；正常页面切换不阻塞交互，只在出错重试时出现。 -->
    <div v-if="routeError && routeRetrying" class="route-transition" aria-hidden="true">
      <SceneImage :asset-key="transitionSceneKey()" alt="过场" />
    </div>

    <div v-if="routeError" class="route-error" role="alert">
      <span>{{ routeError }}</span>
      <button v-if="!routeRetrying" class="btn ghost sm" type="button" @click="retryRoute">
        重试
      </button>
    </div>

    <main class="stage">
      <RouterView />
      <!-- P2：首屏骨架（路由挂载前）用加载图，避免纯空白。 -->
      <SceneImage
        v-if="status === 'checking' && !routeError && !isActivePlay"
        class="stage-loading"
        :asset-key="loadingSceneKey()"
        alt="加载"
      />
    </main>

    <footer v-if="!isActivePlay" class="foot">
      单机道场 · 道籍与道途皆存于本机，不联网，不假外求。
    </footer>
  </div>
</template>

<style scoped>
/* P2：首屏骨架与路由重试过场（front_ui_loading / front_ui_transition）。
 * 放组件内而不是 styles.css：后者有只降不升的行数上限。 */
.stage-loading {
  display: block;
  max-width: 720px;
  margin: 24px auto 0;
  opacity: 0.85;
}

.route-transition {
  max-width: 960px;
  margin: 8px auto 0;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
}

.shell.is-play-mode .stage {
  padding: 0;
}

@media (min-width: 721px) {
  .shell.is-play-mode .stage {
    padding: 4px 12px 0;
  }
}
</style>
