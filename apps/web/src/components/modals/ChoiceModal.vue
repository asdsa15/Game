<script setup lang="ts">
/**
 * 通用三选一 / 彩头弹层骨架（UI-2 · 对标 205307）。
 *
 * 左侧为可选卡片列表（图标/立绘 + 名称 + 品阶/标签 + 消耗 + 描述），
 * 右侧为大圆翡翠确认键（移动端收到底部），通吃投胎帖/命格/道果/显圣/秘境选奖。
 */
import { computed, ref, watch } from 'vue';
import GameModal from './GameModal.vue';
import SceneImage from '../SceneImage.vue';
import type { SceneAssetKey } from '../../scene-assets';

export interface ChoiceOption {
  id: string;
  name: string;
  badge?: string;
  cost?: string;
  desc?: string;
  artKey?: SceneAssetKey | null;
  disabled?: boolean;
  disabledReason?: string;
  testId?: string;
}

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    subtitle?: string;
    options: readonly ChoiceOption[];
    confirmLabel?: string;
    testId?: string;
    closable?: boolean;
  }>(),
  {
    subtitle: '',
    confirmLabel: '确认',
    testId: 'choice-modal',
    closable: true,
  },
);

const emit = defineEmits<{
  confirm: [id: string];
  close: [];
}>();

const selectedId = ref<string>('');

watch(
  () => [props.open, props.options] as const,
  ([isOpen, opts]) => {
    if (!isOpen) return;
    if (opts.some((opt) => opt.id === selectedId.value && !opt.disabled)) return;
    const firstEnabled = opts.find((opt) => !opt.disabled);
    selectedId.value = firstEnabled?.id ?? '';
  },
  { immediate: true },
);

const selectedOption = computed(
  () => props.options.find((opt) => opt.id === selectedId.value && !opt.disabled) ?? null,
);

function selectOption(option: ChoiceOption): void {
  if (option.disabled) return;
  selectedId.value = option.id;
}

function submit(): void {
  if (!selectedOption.value) return;
  emit('confirm', selectedOption.value.id);
}
</script>

<template>
  <GameModal
    :open="open"
    :title="title"
    :description="subtitle"
    size="medium"
    :closable="closable"
    :test-id="testId"
    @close="emit('close')"
  >
    <div class="choice-modal">
      <div class="choice-list" role="radiogroup" :aria-label="title">
        <button
          v-for="option in options"
          :key="option.id"
          type="button"
          role="radio"
          class="choice-card"
          :class="{ selected: selectedId === option.id, disabled: option.disabled }"
          :aria-checked="selectedId === option.id"
          :disabled="option.disabled"
          :data-testid="option.testId ?? `choice-option-${option.id}`"
          :title="option.disabledReason"
          @click="selectOption(option)"
        >
          <div class="choice-art">
            <SceneImage v-if="option.artKey" :asset-key="option.artKey" :alt="option.name" />
            <span v-else class="choice-art-char" aria-hidden="true">{{
              option.name.slice(0, 1)
            }}</span>
          </div>
          <div class="choice-body">
            <div class="choice-head">
              <b>{{ option.name }}</b>
              <span v-if="option.badge" class="choice-badge">{{ option.badge }}</span>
              <span v-if="option.cost" class="choice-cost">{{ option.cost }}</span>
            </div>
            <p v-if="option.desc" class="choice-desc">{{ option.desc }}</p>
            <small v-if="option.disabled && option.disabledReason" class="choice-reason">
              {{ option.disabledReason }}
            </small>
          </div>
        </button>
      </div>

      <div class="choice-confirm-col">
        <button
          type="button"
          class="choice-confirm-btn"
          data-testid="choice-modal-confirm"
          :disabled="!selectedOption"
          @click="submit"
        >
          <span>{{ confirmLabel }}</span>
        </button>
      </div>
    </div>
  </GameModal>
</template>

<style scoped>
.choice-modal {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 108px;
  align-items: center;
  gap: 16px;
}
.choice-list {
  display: grid;
  gap: 10px;
  min-width: 0;
}
.choice-card {
  display: grid;
  grid-template-columns: 52px minmax(0, 1fr);
  align-items: start;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-card);
  background: var(--paper2);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 150ms ease,
    background 150ms ease,
    box-shadow 150ms ease;
}
.choice-card:hover:not(:disabled) {
  border-color: var(--jade);
}
.choice-card.selected {
  border-color: var(--jade-deep);
  background: color-mix(in srgb, var(--jade) 10%, var(--paper));
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--jade) 18%, transparent);
}
.choice-card:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.choice-art {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: var(--radius-soft);
  border: 1px solid var(--edge-faint);
  background: var(--panel-surface);
  overflow: hidden;
}
.choice-art :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.choice-art :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.choice-art-char {
  color: var(--jade-deep);
  font-family: var(--font-title);
  font-size: 20px;
}
.choice-body {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.choice-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.choice-head b {
  color: var(--strong);
  font-size: 14px;
}
.choice-badge {
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 12%, transparent);
  color: var(--jade-deep);
  font-size: 11px;
}
.choice-cost {
  margin-left: auto;
  color: var(--gold);
  font-size: 12px;
  font-weight: 600;
}
.choice-desc {
  margin: 0;
  color: var(--muted);
  font-size: 12.5px;
  line-height: 1.5;
}
.choice-reason {
  color: var(--cinnabar);
  font-size: 11px;
}
.choice-confirm-col {
  display: grid;
  place-items: center;
}
.choice-confirm-btn {
  display: grid;
  place-items: center;
  width: 86px;
  height: 86px;
  padding: 8px;
  border: 2px solid var(--jade-deep);
  border-radius: 50%;
  background: linear-gradient(160deg, var(--jade), var(--jade-deep));
  color: var(--paper);
  font-family: var(--font-title);
  font-size: 16px;
  letter-spacing: 2px;
  cursor: pointer;
  box-shadow: 0 6px 18px color-mix(in srgb, var(--jade-deep) 28%, transparent);
  transition:
    transform 150ms ease,
    box-shadow 150ms ease;
}
.choice-confirm-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 8px 22px color-mix(in srgb, var(--jade-deep) 36%, transparent);
}
.choice-confirm-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
@media (max-width: 680px) {
  .choice-modal {
    grid-template-columns: minmax(0, 1fr);
  }
  .choice-confirm-btn {
    width: 100%;
    height: 44px;
    border-radius: var(--radius-soft);
  }
}
@media (prefers-reduced-motion: reduce) {
  .choice-card,
  .choice-confirm-btn {
    transition: none;
  }
}
</style>
