import type { InkIconName } from '../InkIcon.vue';

export interface MainNavItem {
  id: string;
  label: string;
  icon: InkIconName;
  badge?: string | number;
  disabled?: boolean;
}

export const MAIN_NAV_ITEMS: readonly MainNavItem[] = [
  { id: 'base', label: '据点', icon: 'base' },
  { id: 'trial', label: '历练', icon: 'trial' },
  { id: 'aperture', label: '仙窍', icon: 'aperture' },
  { id: 'nest', label: '蛊巢', icon: 'nest' },
  { id: 'craft', label: '炼艺', icon: 'craft' },
  { id: 'bag', label: '行囊', icon: 'bag' },
  { id: 'person', label: '人物', icon: 'person' },
];
