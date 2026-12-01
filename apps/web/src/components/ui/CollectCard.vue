<script setup lang="ts">
import { ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    name: string;
    sub?: string;
    mark?: string;
    artSrc?: string;
    badges?: readonly string[];
    on?: boolean;
    locked?: boolean;
  }>(),
  {
    sub: '',
    mark: '◇',
    artSrc: '',
    badges: () => [],
    on: false,
    locked: false,
  },
);

const emit = defineEmits<{
  (event: 'click'): void;
}>();

const artFailed = ref(false);

watch(
  () => props.artSrc,
  () => {
    artFailed.value = false;
  },
);
</script>

<template>
  <button
    class="wd-collect"
    :class="{ on, locked }"
    type="button"
    :aria-label="locked ? `${name}，未解锁` : name"
    :aria-pressed="on"
    @click="emit('click')"
  >
    <span class="wd-collect-art" aria-hidden="true">
      <img
        v-if="artSrc && !artFailed"
        :src="artSrc"
        alt=""
        loading="lazy"
        @error="artFailed = true"
      />
      <span v-else class="wd-collect-mark">{{ mark }}</span>
    </span>
    <span class="wd-collect-copy">
      <strong class="wd-collect-name">{{ name }}</strong>
      <span v-if="sub" class="wd-collect-sub">{{ sub }}</span>
    </span>
    <span v-if="badges.length || locked" class="wd-collect-badges">
      <span v-for="badge in badges" :key="badge" class="wd-badge ink">{{ badge }}</span>
      <span v-if="locked" class="wd-badge ink">未解锁</span>
    </span>
  </button>
</template>
