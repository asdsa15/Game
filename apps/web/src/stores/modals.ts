import { defineStore } from 'pinia';
import { computed, ref, shallowRef } from 'vue';

export type ModalId =
  | 'bag'
  | 'arts'
  | 'break'
  | 'social'
  | 'encounter'
  | 'save'
  | 'chronicle';

export const useModals = defineStore('modals', () => {
  const activeId = ref<ModalId | null>(null);
  const payload = shallowRef<unknown>(null);
  const isOpen = computed(() => activeId.value !== null);

  function open(id: ModalId, nextPayload?: unknown): void {
    payload.value = nextPayload;
    activeId.value = id;
  }

  function close(): void {
    activeId.value = null;
    payload.value = null;
  }

  return { activeId, payload, isOpen, open, close };
});
