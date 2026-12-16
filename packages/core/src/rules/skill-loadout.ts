import { arr, n, rec } from './combat-model.ts';

export const BASIC_STRIKE_ID = 'zhiquan';
export const BASIC_STRIKE_NAME = '直取';

export function equippedFreeSkills(view: Record<string, unknown>): string[] {
  return arr(view.skillsEquip)
    .map(String)
    .filter(
      (id) =>
        id !== BASIC_STRIKE_ID && id !== BASIC_STRIKE_NAME && id !== 'fa:' + BASIC_STRIKE_NAME,
    );
}

export function skillSlotLimit(view: Record<string, unknown>): number {
  // 险境要先通常境。新旧档的通关记录都能直接解锁。
  const dungeonCleared = Object.values(rec(view.dungeonCleared)).some(
    (entry) => n(rec(entry).count) > 0,
  );
  if (n(view.quench) >= 4 || n(rec(view.sect).rank) >= 1 || dungeonCleared) return 6;
  const clearedTrial = Object.entries(rec(view.flags)).some(
    ([key, value]) => key.startsWith('trial:') && !key.slice(6).includes(':') && value === true,
  );
  return clearedTrial ? 5 : 4;
}
