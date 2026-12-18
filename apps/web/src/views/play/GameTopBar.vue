<script setup lang="ts">
/** 顶栏（从 PlayView 拆出）：单顶栏状态条 + 主题/联机小印 + 窄屏道况抽屉开关 + 主页/道籍/存档入口。 */
import { computed, inject, type Ref } from 'vue';
import TopStatusBar from '../../components/ui/TopStatusBar.vue';
import type { StatusPair, StatusValue } from '../../components/ui/TopStatusBar.vue';
import { getThemeController } from '../../theme';

defineProps<{
  name: string;
  realm: string;
  hp: StatusPair;
  mp: StatusPair;
  life: StatusPair;
  calendar: string;
  stones: StatusValue;
  fame: StatusValue;
  userName: string | null;
  localOnly: boolean;
  savingError: boolean;
  railOpen?: boolean;
  railAlert?: boolean;
  inCombat?: boolean;
}>();

const emit = defineEmits<{ save: []; toggleRail: [] }>();

const { theme, toggleTheme } = getThemeController(window);
const apiInjected = inject<{
  status: Ref<'checking' | 'ok' | 'down'>;
  version: Ref<string>;
} | null>('wendao-api-status', null);
const apiStatus = computed(() => apiInjected?.status.value ?? 'down');
const apiLabel = computed(() =>
  apiStatus.value === 'ok'
    ? `灵脉通畅${apiInjected?.version.value ? ` · 卷${apiInjected.version.value}` : ''}`
    : apiStatus.value === 'down'
      ? '未入宗门 · 仅本地修行'
      : '灵脉推演中…',
);
const themeLabel = computed(() => (theme.value === 'dark' ? '切换到日间模式' : '切换到暗色模式'));
</script>

<template>
  <TopStatusBar
    class="play-statusbar"
    :name="name"
    :realm="realm"
    :hp="hp"
    :mp="mp"
    :life="life"
    :calendar="calendar"
    :stones="stones"
    :fame="fame"
  >
    <span class="top-seal" :class="apiStatus" :title="apiLabel" :aria-label="apiLabel">
      <i class="top-seal-dot" aria-hidden="true"></i>
    </span>
    <button
      class="btn ghost sm top-theme-btn"
      type="button"
      :aria-label="themeLabel"
      :title="themeLabel"
      @click="toggleTheme"
    >
      {{ theme === 'dark' ? '昼' : '夜' }}
    </button>
    <button
      v-if="!inCombat"
      class="btn ghost sm top-rail-btn"
      :class="{ 'is-open': railOpen }"
      type="button"
      data-testid="toggle-rail"
      :aria-expanded="railOpen === true"
      @click="emit('toggleRail')"
    >
      道况
      <i v-if="railAlert" class="top-rail-alert" aria-hidden="true"></i>
    </button>
    <!-- 唯一回主页入口：游客也要能回到云存档/榜单页，不能只留登录。 -->
    <RouterLink class="btn ghost sm" to="/home">主页</RouterLink>
    <template #account>
      <RouterLink v-if="userName !== null" class="btn ghost sm" to="/home">
        {{ userName }}
      </RouterLink>
      <RouterLink v-else-if="localOnly" class="btn ghost sm" to="/login">本机道籍</RouterLink>
      <RouterLink v-else class="btn ghost sm" to="/login">登录</RouterLink>
    </template>
    <button
      class="btn ghost sm"
      :class="{ danger: savingError }"
      type="button"
      data-testid="open-save"
      @click="emit('save')"
    >
      存档
    </button>
  </TopStatusBar>
</template>

<style scoped>
.top-seal {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--edge-faint);
  border-radius: 50%;
}

.top-seal-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--muted);
}

.top-seal.ok .top-seal-dot {
  background: var(--jade);
}

.top-seal.down .top-seal-dot {
  background: var(--cinnabar);
}

.top-theme-btn {
  min-width: 28px;
  padding-inline: 6px;
}

.top-rail-btn {
  display: none;
  position: relative;
}

.top-rail-btn.is-open {
  border-color: var(--jade);
  color: var(--jade-deep);
}

.top-rail-alert {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--cinnabar);
}

@media (min-width: 721px) and (max-width: 1360px) {
  .top-rail-btn {
    display: inline-flex;
  }
}
</style>
