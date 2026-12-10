import { ref } from 'vue';

export function formatCount(value: number): string {
  return Math.round(value).toLocaleString('zh-CN');
}

export function useExpandable(limit = 8) {
  const expanded = ref<Record<string, boolean>>({});
  function isExpanded(key: string): boolean {
    return expanded.value[key] === true;
  }
  function toggleExpanded(key: string): void {
    expanded.value[key] = !expanded.value[key];
  }
  function visibleItems<T>(items: readonly T[], key: string): T[] {
    return isExpanded(key) || items.length <= limit ? [...items] : items.slice(0, limit);
  }
  return { isExpanded, toggleExpanded, visibleItems };
}
