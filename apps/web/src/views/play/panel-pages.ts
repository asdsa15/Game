/** 统一面板页签集合：这些页签只渲染一块面板，不参与主循环交互。 */
export const PANEL_TAB_IDS = [
  'timed',
  'levels',
  'sect',
  'companions',
  'ruin',
  'dungeon',
  'auction',
  'expansion',
  'spirits',
  'cave',
  'shinto',
  'family',
  'titles',
  'life',
  'meta',
] as const;

export type PanelTabId = (typeof PANEL_TAB_IDS)[number];

export function isPanelTab(id: string): id is PanelTabId {
  return (PANEL_TAB_IDS as readonly string[]).includes(id);
}
