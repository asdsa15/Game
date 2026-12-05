<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { RouterView } from 'vue-router';
import { api } from './api';
import { getThemeController } from './theme';
import InkIcon from './components/InkIcon.vue';

const { theme, toggleTheme } = getThemeController(window);
const status = ref<'checking' | 'ok' | 'down'>('checking');
const version = ref('');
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
  <div class="shell">
    <header class="topbar">
      <span class="brand"><InkIcon name="dao" :size="22" />问道长生</span>
      <span class="sub">云存档 · 本地服务</span>
      <span class="spacer" />
      <span class="dot" :class="status" />
      <span class="api">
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

    <div v-if="routeError" class="route-error" role="alert">
      <span>{{ routeError }}</span>
      <button v-if="!routeRetrying" class="btn ghost sm" type="button" @click="retryRoute">
        重试
      </button>
    </div>

    <main class="stage">
      <RouterView />
    </main>

    <footer class="foot">单机道场 · 道籍与道途皆存于本机，不联网，不假外求。</footer>
  </div>
</template>
