<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { RouterView } from 'vue-router';
import { api } from './api';
import { getThemeController } from './theme';
import InkIcon from './components/InkIcon.vue';

const { theme, toggleTheme } = getThemeController(window);
const status = ref<'checking' | 'ok' | 'down'>('checking');
const version = ref('');
let timer = 0;

async function ping(): Promise<void> {
  try {
    const h = await api.health();
    status.value = h.ok ? 'ok' : 'down';
    version.value = h.version;
  } catch {
    status.value = 'down';
  }
}

onMounted(() => {
  void ping();
  timer = window.setInterval(() => void ping(), 15_000);
});
onUnmounted(() => window.clearInterval(timer));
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

    <main class="stage">
      <RouterView />
    </main>

    <footer class="foot">
      本地项目：数据落在 <code>apps/api/data/pg</code>，不联网、不依赖任何外部服务。
    </footer>
  </div>
</template>
