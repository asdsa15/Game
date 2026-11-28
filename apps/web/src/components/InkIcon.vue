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
  | 'gather';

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
