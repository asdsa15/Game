import { describe, expect, it } from 'vitest';
import {
  createThemeController,
  parseTheme,
  THEME_STORAGE_KEY,
  type ThemeEnvironment,
} from './theme';

function fixture(systemDark: boolean, stored: string | null = null) {
  const values = new Map<string, string>();
  if (stored !== null) values.set(THEME_STORAGE_KEY, stored);
  const dataset: Record<string, string> = {};
  let mediaListener: ((event: { matches: boolean }) => void) | undefined;
  const media = {
    matches: systemDark,
    addEventListener(_type: 'change', listener: (event: { matches: boolean }) => void) {
      mediaListener = listener;
    },
    removeEventListener() {
      mediaListener = undefined;
    },
  };
  const env: ThemeEnvironment = {
    document: { documentElement: { dataset } },
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
      removeItem: (key) => void values.delete(key),
    },
    matchMedia: () => media,
  };
  return {
    env,
    dataset,
    values,
    changeSystem(matches: boolean) {
      media.matches = matches;
      mediaListener?.({ matches });
    },
  };
}

describe('theme controller', () => {
  it('parses only explicit light/dark preferences', () => {
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('system')).toBeNull();
    expect(parseTheme(null)).toBeNull();
  });

  it('follows the system by default and reacts while no choice is stored', () => {
    const f = fixture(true);
    const controller = createThemeController(f.env);
    expect(controller.theme.value).toBe('dark');
    expect(f.dataset.theme).toBe('dark');
    f.changeSystem(false);
    expect(controller.theme.value).toBe('light');
    expect(f.dataset.theme).toBe('light');
    controller.dispose();
  });

  it('persists a manual choice and no longer follows the system', () => {
    const f = fixture(false);
    const controller = createThemeController(f.env);
    controller.toggleTheme();
    expect(controller.theme.value).toBe('dark');
    expect(f.values.get(THEME_STORAGE_KEY)).toBe('dark');
    f.changeSystem(false);
    expect(controller.theme.value).toBe('dark');
    f.changeSystem(true);
    expect(controller.theme.value).toBe('dark');
    controller.dispose();
  });

  it('restores a saved choice ahead of the system preference', () => {
    const f = fixture(true, 'light');
    const controller = createThemeController(f.env);
    expect(controller.theme.value).toBe('light');
    expect(f.dataset.theme).toBe('light');
    controller.dispose();
  });

  it('ignores invalid storage and still allows an in-memory toggle when storage fails', () => {
    const f = fixture(false, 'invalid');
    f.env.localStorage.setItem = () => {
      throw new Error('storage disabled');
    };
    const controller = createThemeController(f.env);
    expect(controller.theme.value).toBe('light');
    expect(() => controller.toggleTheme()).not.toThrow();
    expect(controller.theme.value).toBe('dark');
    controller.dispose();
  });
});
