<script setup lang="ts">
import './modals.css';
import { nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    open: boolean;
    title: string;
    description?: string;
    size?: 'small' | 'medium' | 'large';
  }>(),
  { description: '', size: 'medium' },
);

const emit = defineEmits<{
  'update:open': [value: boolean];
  close: [];
}>();

const dialog = ref<HTMLElement | null>(null);
const titleId = `game-modal-title-${useId()}`;
const descriptionId = `game-modal-desc-${useId()}`;
let previouslyFocused: HTMLElement | null = null;
let previousOverflow = '';
let previousPaddingRight = '';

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
  emit('update:open', false);
  emit('close');
}

function onKeydown(event: KeyboardEvent): void {
  if (!props.open) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    requestClose();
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
  previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  previousOverflow = document.body.style.overflow;
  previousPaddingRight = document.body.style.paddingRight;
  const scrollbar = window.innerWidth - document.documentElement.clientWidth;
  document.body.style.overflow = 'hidden';
  if (scrollbar > 0) {
    const current = Number.parseFloat(window.getComputedStyle(document.body).paddingRight) || 0;
    document.body.style.paddingRight = `${current + scrollbar}px`;
  }
}

function unlockScroll(): void {
  document.body.style.overflow = previousOverflow;
  document.body.style.paddingRight = previousPaddingRight;
  if (previouslyFocused?.isConnected) previouslyFocused.focus();
  previouslyFocused = null;
}

watch(
  () => props.open,
  (open) => {
    if (open) {
      lockScroll();
      focusFirst();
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
          :class="`game-modal-${size}`"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          :aria-describedby="description ? descriptionId : undefined"
          tabindex="-1"
        >
          <header class="game-modal-header">
            <div class="game-modal-heading">
              <h2 :id="titleId">{{ title }}</h2>
              <p v-if="description" :id="descriptionId">{{ description }}</p>
            </div>
            <button
              class="game-modal-close"
              type="button"
              aria-label="关闭弹窗"
              @click="requestClose"
            >
              ×
            </button>
          </header>
          <div class="game-modal-body">
            <slot />
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>
