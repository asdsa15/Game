import { readonly, ref, type Ref } from 'vue';

export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'wendao:theme';

interface ThemeMediaQuery {
  matches: boolean;
  addEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void;
  removeEventListener(type: 'change', listener: (event: { matches: boolean }) => void): void;
}

export interface ThemeEnvironment {
  document: { documentElement: { dataset: { theme?: string } } };
  localStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  matchMedia(query: string): ThemeMediaQuery;
}

export interface ThemeController {
  theme: Readonly<Ref<Theme>>;
  toggleTheme(): void;
  dispose(): void;
}

export function parseTheme(value: string | null | undefined): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

export function createThemeController(env: ThemeEnvironment): ThemeController {
  const media = env.matchMedia('(prefers-color-scheme: dark)');
  const theme = ref<Theme>(parseTheme(readStorage(env)) ?? (media.matches ? 'dark' : 'light'));
  env.document.documentElement.dataset.theme = theme.value;

  function apply(next: Theme): void {
    theme.value = next;
    env.document.documentElement.dataset.theme = next;
  }

  function syncFromStorage(): void {
    apply(parseTheme(readStorage(env)) ?? (media.matches ? 'dark' : 'light'));
  }

  function onMediaChange(event: { matches: boolean }): void {
    // 只在玩家没有明确选择时跟随系统，避免手动选择被系统设置覆盖。
    if (!parseTheme(readStorage(env))) apply(event.matches ? 'dark' : 'light');
  }

  function onStorage(event: StorageEvent): void {
    if (event.key === null || event.key === THEME_STORAGE_KEY) syncFromStorage();
  }

  media.addEventListener('change', onMediaChange);
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  return {
    theme: readonly(theme),
    toggleTheme(): void {
      const next = theme.value === 'dark' ? 'light' : 'dark';
      apply(next);
      try {
        env.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // 隐私模式可能禁用存储；当次切换仍然生效。
      }
    },
    dispose(): void {
      media.removeEventListener('change', onMediaChange);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
    },
  };
}

function readStorage(env: ThemeEnvironment): string | null {
  try {
    return env.localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

let controller: ThemeController | undefined;

/** main.ts 在内容请求前初始化，避免首屏闪烁；App.vue 复用同一响应式状态。 */
export function getThemeController(env: ThemeEnvironment): ThemeController {
  controller ??= createThemeController(env);
  return controller;
}
