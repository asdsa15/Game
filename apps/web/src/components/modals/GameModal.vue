<script lang="ts">
// 普通 script 位于模块作用域；多个 GameModal 实例切换时共享同一把滚动锁。
let scrollLockCount = 0;
let initialOverflow = '';
let initialPaddingRight = '';
let initialFocus: HTMLElement | null = null;
</script>

<script setup lang="ts">
import './modals.css';
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';
import SceneImage from '../SceneImage.vue';
import type { SceneAssetKey } from '../../scene-assets';

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    description?: string;
    size?: 'small' | 'medium' | 'large';
    closable?: boolean;
    /** 弹窗 testid：e2e 用机器键定位，不依赖标题文案。 */
    testId?: string;
    /** §7.1 弹窗分型：tool＝普通工具纸卡；ritual＝破境/天劫/结局仪式型。 */
    variant?: 'tool' | 'ritual';
    /** 仪式型专属插画：一律经注册表取 key，缺失时 SceneImage 落纸面印记，不白屏。 */
    artKey?: SceneAssetKey;
  }>(),
  {
    description: '',
    size: 'medium',
    closable: true,
    variant: 'tool',
    artKey: undefined,
    testId: undefined,
  },
);

const emit = defineEmits<{
  'update:open': [value: boolean];
  close: [];
}>();

const dialog = ref<HTMLElement | null>(null);
const titleId = `game-modal-title-${useId()}`;
const descriptionId = `game-modal-desc-${useId()}`;
let scrollLocked = false;

function focusableElements(): HTMLElement[] {
  const root = dialog.value;
  if (!root) return [];
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter(
    (element) =>
      element.getClientRects().length > 0 && element.getAttribute('aria-hidden') !== 'true',
  );
}

function focusFirst(): void {
  void nextTick(() => {
    const first = focusableElements()[0];
    if (first) first.focus();
    else dialog.value?.focus();
  });
}

function requestClose(): void {
  if (!props.closable) return;
  emit('update:open', false);
  emit('close');
}

function onKeydown(event: KeyboardEvent): void {
  if (!props.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    if (props.closable) requestClose();
    return;
  }
  if (event.key !== 'Tab') return;
  const focusable = focusableElements();
  if (!focusable.length) {
    event.preventDefault();
    dialog.value?.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !dialog.value?.contains(active))) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && (active === last || !dialog.value?.contains(active))) {
    event.preventDefault();
    first?.focus();
  }
}

function lockScroll(): void {
  if (scrollLocked) return;
  scrollLocked = true;
  if (scrollLockCount === 0) {
    initialFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    initialOverflow = document.body.style.overflow;
    initialPaddingRight = document.body.style.paddingRight;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (scrollbar > 0) {
      const current = Number.parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
      document.body.style.paddingRight = `${current + scrollbar}px`;
    }
  }
  // 业务弹窗让位给 prompt 时，两个实例的关闭/开启可能交错；引用计数避免提前解锁。
  scrollLockCount += 1;
  focusFirst();
}

function unlockScroll(): void {
  if (!scrollLocked) return;
  scrollLocked = false;
  scrollLockCount -= 1;
  if (scrollLockCount > 0) return;
  document.body.style.overflow = initialOverflow;
  document.body.style.paddingRight = initialPaddingRight;
  if (initialFocus?.isConnected) initialFocus.focus();
  initialFocus = null;
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      lockScroll();
    } else {
      unlockScroll();
    }
  },
  { immediate: true },
);

onMounted(() => {
  document.addEventListener('keydown', onKeydown, true);
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown, true);
  if (props.open) unlockScroll();
});
</script>

<template>
  <Teleport to="body">
    <Transition name="game-modal">
      <div v-if="open" class="game-modal-backdrop" @click.self="requestClose" @keydown="onKeydown">
        <section
          ref="dialog"
          class="game-modal-dialog"
          :class="[`game-modal-${size}`, { 'game-modal-ritual': variant === 'ritual' }]"
          role="dialog"
          :data-testid="props.testId"
          aria-modal="true"
          :aria-labelledby="titleId"
          :aria-describedby="description ? descriptionId : undefined"
          tabindex="-1"
        >
          <SceneImage
            v-if="variant === 'ritual' && artKey"
            :asset-key="artKey"
            eager
            class="game-modal-art"
          />
          <header class="game-modal-header">
            <div class="game-modal-heading">
              <h2 :id="titleId">{{ title }}</h2>
              <p v-if="description" :id="descriptionId">{{ description }}</p>
            </div>
            <button
              v-if="closable"
              class="game-modal-close"
              type="button"
              data-testid="modal-close"
              aria-label="关闭弹窗"
              @click="requestClose"
            >
              ×
            </button>
          </header>
          <div class="game-modal-body">
            <slot />
          </div>
          <footer v-if="$slots.footer" class="game-modal-foot">
            <slot name="footer" />
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>
