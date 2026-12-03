<script setup lang="ts">
import InkIcon from '../InkIcon.vue';
import { mainNavTestId } from '../../play-tabs';
import { MAIN_NAV_ITEMS, type MainNavItem } from './main-nav-items';

const props = withDefaults(
  defineProps<{
    items?: readonly MainNavItem[];
    modelValue?: string;
  }>(),
  { items: () => MAIN_NAV_ITEMS, modelValue: '' },
);

const emit = defineEmits<{
  (event: 'update:modelValue', value: string): void;
}>();

function select(id: string): void {
  emit('update:modelValue', id);
}
</script>

<template>
  <nav class="wd-mainnav" aria-label="游戏页面" data-testid="nav-main">
    <button
      v-for="item in props.items"
      :key="item.id"
      class="wd-mainnav-item"
      :data-testid="mainNavTestId(item.id)"
      :class="{ on: props.modelValue === item.id }"
      type="button"
      :title="item.label"
      :aria-label="item.badge === undefined ? item.label : `${item.label}，${item.badge}`"
      :aria-current="props.modelValue === item.id ? 'page' : undefined"
      :disabled="item.disabled"
      @click="select(item.id)"
    >
      <span class="wd-mainnav-icon" aria-hidden="true">
        <InkIcon :name="item.icon" :size="22" />
      </span>
      <span class="wd-mainnav-label">{{ item.label }}</span>
      <span v-if="item.badge !== undefined" class="wd-mainnav-badge" aria-hidden="true">
        {{ item.badge }}
      </span>
    </button>
  </nav>
</template>
