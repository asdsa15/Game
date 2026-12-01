<script setup lang="ts">
export type InkIconName =
  | 'attack'
  | 'defend'
  | 'rest'
  | 'observe'
  | 'talk'
  | 'flee'
  | 'move'
  | 'skill'
  | 'shentong'
  | 'talisman'
  | 'pill'
  | 'beast'
  | 'natal'
  | 'authority'
  | 'shi'
  | 'favor'
  | 'dao'
  | 'near'
  | 'mid'
  | 'far'
  | 'charge'
  | 'guard'
  | 'counter'
  | 'gather'
  | 'base'
  | 'trial'
  | 'aperture'
  | 'nest'
  | 'craft'
  | 'bag'
  | 'person'
  | 'search'
  | 'batch'
  | 'flag'
  | 'settings'
  | 'rename'
  | 'close'
  | 'season'
  | 'switch'
  | 'more';

const props = withDefaults(defineProps<{ name: InkIconName; size?: number }>(), { size: 20 });

const paths: Record<InkIconName, string[]> = {
  attack: ['M4 20 18 6', 'M14 4h6v6', 'M5 5l3 3', 'M16 16l3 3'],
  defend: ['M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z', 'M8 12h8', 'M12 8v8'],
  rest: ['M5 14c0-4 3-7 7-7s7 3 7 7', 'M4 18h16', 'M12 3v2', 'M7 7l2 2', 'M17 7l-2 2'],
  observe: ['M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z'],
  talk: ['M4 5h16v11H9l-5 4V5Z', 'M8 9h8', 'M8 12h5'],
  flee: ['M4 18c4-1 5-4 5-8', 'M9 6h6l4 4-4 4H9', 'M3 21h7'],
  move: ['M3 12h18', 'M15 6l6 6-6 6', 'M3 7v10'],
  skill: ['M13 2 4 14h7l-1 8 10-13h-7l1-7Z'],
  shentong: ['M12 2 9 9 2 12l7 3 3 7 3-7 7-3-7-3-3-7Z', 'M12 7v10', 'M7 12h10'],
  talisman: ['M6 3h12v18H6z', 'M9 7h6', 'M9 11h6', 'M9 15h4', 'M12 18v.01'],
  pill: ['M8 3h8l4 4v10l-4 4H8l-4-4V7l4-4Z', 'M8 3v4H4', 'M9 12c2 2 4 2 6 0'],
  beast: ['M5 19 8 8l4 4 4-4 3 11', 'M8 8 6 4', 'M16 8l2-4', 'M10 13h.01', 'M14 13h.01'],
  natal: ['M12 3 5 7v10l7 4 7-4V7l-7-4Z', 'M12 7v10', 'M8 10h8', 'M8 14h8'],
  authority: ['M4 20h16', 'M6 20V9h12v11', 'M4 9h16', 'M12 3 8 9h8l-4-6Z'],
  shi: ['M3 17c4 0 4-10 9-10s5 10 9 10', 'M3 21h18', 'M12 3v4'],
  favor: ['M12 21S3 16 3 9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 7-9 12-9 12Z'],
  dao: ['M12 3a9 9 0 1 0 9 9', 'M8 8c2-2 6-2 8 0', 'M8 16c2 2 6 2 8 0', 'M12 7v10'],
  near: ['M4 18h16', 'M7 14l5-5 5 5', 'M12 9v9'],
  mid: ['M3 12h18', 'M7 8l-4 4 4 4', 'M17 8l4 4-4 4'],
  far: ['M4 6h16', 'M4 18h16', 'M8 10l4 4 4-4'],
  charge: [
    'M12 2v5',
    'M12 17v5',
    'M2 12h5',
    'M17 12h5',
    'M5 5l3 3',
    'M16 16l3 3',
    'M19 5l-3 3',
    'M8 16l-3 3',
  ],
  guard: ['M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Z'],
  counter: ['M4 8h11l-3-3', 'M20 16H9l3 3', 'M15 8l3 3-3 3', 'M9 16l-3-3 3-3'],
  gather: ['M12 3c3 4 6 7 6 11a6 6 0 0 1-12 0c0-4 3-7 6-11Z', 'M9 15c1 2 5 2 6 0'],
  base: ['M3 10 12 3l9 7', 'M5 9v11h14V9', 'M9 20v-7h6v7', 'M12 3v4'],
  trial: ['M3 20 9 7l4 6 3-4 5 11', 'M14 3h7v10', 'M18 6l3 3-3 3'],
  aperture: ['M12 3a9 9 0 1 0 9 9', 'M12 7a5 5 0 1 0 5 5', 'M16 3h5v5', 'M18 6l3 3'],
  // 蛊巢：六角虫巢 + 巢内经络。
  nest: [
    'M12 3l7 4v10l-7 4-7-4V7z',
    'M12 8v8',
    'M8.5 10l7 4',
    'M15.5 10l-7 4',
  ],
  craft: ['M6 3h12v5H6z', 'M5 8h14v7H5z', 'M8 18h8', 'M10 21h4', 'M9 12c1-2 3-2 3 0 0-3 3-3 3 0'],
  bag: ['M5 8h14l1 12H4L5 8Z', 'M8 8V6a4 4 0 0 1 8 0v2', 'M9 13h6'],
  person: ['M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z', 'M4 21c1-5 4-7 8-7s7 2 8 7'],
  search: ['M10.5 3a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15Z', 'M16 16l5 5'],
  batch: ['M4 4h10v10H4z', 'M10 10h10v10H10z', 'M6 14l3 3 5-6'],
  flag: ['M5 21V3', 'M5 4h12l-2 4 2 4H5'],
  settings: [
    'M12 3v3',
    'M12 18v3',
    'M3 12h3',
    'M18 12h3',
    'M5.6 5.6l2.1 2.1',
    'M16.3 16.3l2.1 2.1',
    'M18.4 5.6l-2.1 2.1',
    'M7.7 16.3l-2.1 2.1',
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  ],
  rename: ['M4 20h4l11-11-4-4L4 16v4Z', 'M13 6l4 4', 'M15 20h6'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  season: ['M20 4C10 3 4 7 4 13a6 6 0 0 0 6 6c6 0 10-6 10-15Z', 'M4 20 15 9', 'M9 15v-5', 'M9 15h5'],
  switch: ['M4 7h15', 'M15 3l4 4-4 4', 'M20 17H5', 'M9 13l-4 4 4 4'],
  more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
};
</script>

<template>
  <svg
    class="ink-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path v-for="(path, index) in paths[props.name]" :key="index" :d="path" />
  </svg>
</template>

<style scoped>
.ink-icon {
  display: inline-block;
  flex: none;
  vertical-align: middle;
}
</style>
