<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';

type CacheState = 'idle' | 'caching' | 'done' | 'error' | 'unsupported';
const state = ref<CacheState>('idle');
const cached = ref(0);
const total = ref(0);
const message = ref('');

function onMessage(event: MessageEvent): void {
  const data = event.data as { type?: string; cached?: number; total?: number; message?: string };
  if (data.type === 'CACHE_PROGRESS') {
    cached.value = Number(data.cached ?? 0);
    total.value = Number(data.total ?? 0);
    return;
  }
  if (data.type === 'CACHE_ALL_DONE') {
    state.value = 'done';
    cached.value = Number(data.cached ?? total.value);
    total.value = Number(data.total ?? total.value);
    message.value = '全部离线资源已缓存。';
    return;
  }
  if (data.type === 'CACHE_ALL_ERROR') {
    state.value = 'error';
    message.value = `离线缓存失败：${String(data.message ?? '未知错误')}`;
  }
}

onMounted(() => {
  if (window.location.protocol === 'file:') {
    state.value = 'unsupported';
    message.value = '单文件版已包含全部资源。';
    return;
  }
  if (!('serviceWorker' in navigator)) {
    state.value = 'unsupported';
    message.value = '当前环境不支持离线缓存。';
    return;
  }
  navigator.serviceWorker.addEventListener('message', onMessage);
});

onBeforeUnmount(() => {
  if ('serviceWorker' in navigator)
    navigator.serviceWorker.removeEventListener('message', onMessage);
});

async function cacheAll(): Promise<void> {
  if (state.value === 'caching') return;
  state.value = 'caching';
  cached.value = 0;
  total.value = 0;
  message.value = '正在缓存离线资源…';
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.active) throw new Error('Service Worker 尚未就绪，请稍后重试');
    registration.active.postMessage({ type: 'CACHE_ALL' });
  } catch (error) {
    state.value = 'error';
    message.value = error instanceof Error ? error.message : '离线缓存启动失败';
  }
}
</script>

<template>
  <div class="offline-cache" aria-live="polite">
    <button
      v-if="state !== 'unsupported'"
      class="btn ghost sm"
      type="button"
      :disabled="state === 'caching'"
      @click="cacheAll"
    >
      {{
        state === 'caching' ? '缓存中…' : state === 'done' ? '重新缓存离线资源' : '缓存全部离线资源'
      }}
    </button>
    <span v-if="state === 'caching' && total">已缓存 {{ cached }} / {{ total }}</span>
    <small v-if="message">{{ message }}</small>
  </div>
</template>

<style scoped>
.offline-cache {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-top: 10px;
  color: var(--muted);
  font-size: 12px;
}
.offline-cache small {
  flex-basis: 100%;
}
</style>
