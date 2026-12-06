<script setup lang="ts">
/** 顶栏（从 PlayView 拆出）：状态条 + 目标 CTA + 主页/道籍/存档入口。 */
import TopStatusBar from '../../components/ui/TopStatusBar.vue';
import type { StatusPair, StatusValue } from '../../components/ui/TopStatusBar.vue';

defineProps<{
  name: string;
  realm: string;
  hp: StatusPair;
  mp: StatusPair;
  life: StatusPair;
  calendar: string;
  stones: StatusValue;
  fame: StatusValue;
  goal: string;
  goalHint: string;
  goalCta: string;
  canFollow: boolean;
  userName: string | null;
  localOnly: boolean;
  savingError: boolean;
}>();

const emit = defineEmits<{ follow: []; save: [] }>();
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
    :goal="goal"
    :goal-hint="goalHint"
    :goal-cta="goalCta"
    :can-follow="canFollow"
    @follow="emit('follow')"
  >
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
