<script setup lang="ts">
/**
 * 纪事页签（从 PlayView.vue 拆出）。
 *
 * 纯展示 + 三个回传动作：筛选、更多菜单开合、打开传记。
 * 数据仍由 PlayView 的 chronicleRows 计算后传入，子组件不重算规则。
 */
import EmptyState from '../../components/ui/EmptyState.vue';

interface Category {
  id: string;
  name: string;
}

interface ChronicleRow {
  log: Record<string, unknown>;
  tag: { tone: string; label: string } | null;
}

defineProps<{
  categories: Category[];
  moreCategories: Category[];
  filter: string;
  moreOpen: boolean;
  count: number;
  rows: ChronicleRow[];
}>();

defineEmits<{
  select: [id: string];
  'update:moreOpen': [open: boolean];
  chronicle: [];
}>();
</script>

<template>
  <div class="section-title">
    <h2>纪事</h2>
    <span class="hint">最近 {{ count }} 条</span>
    <button class="btn ghost sm" data-testid="chronicle-read" @click="$emit('chronicle')">
      观此生传记
    </button>
  </div>
  <div class="log-filter">
    <button
      v-for="c in categories"
      :key="c.id"
      :class="{ on: filter === c.id }"
      @click="$emit('select', c.id)"
    >
      {{ c.name }}
    </button>
    <!-- §2.5：更多下拉收纳 5 个次要类目。 -->
    <span
      class="log-more"
      :class="{
        open: moreOpen,
        on: moreCategories.some((c) => c.id === filter),
      }"
      @click.stop="$emit('update:moreOpen', !moreOpen)"
    >
      <button type="button">更多 ▾</button>
      <span v-if="moreOpen" class="log-more-menu">
        <button
          v-for="c in moreCategories"
          :key="c.id"
          :class="{ on: filter === c.id }"
          @click.stop="$emit('select', c.id)"
        >
          {{ c.name }}
        </button>
      </span>
    </span>
  </div>
  <ol v-if="rows.length" class="chronicle wd-prose">
    <li v-for="(row, i) in rows" :key="Number(row.log.seq ?? i)" :class="String(row.log.cls ?? '')">
      <span class="pill note">{{ row.log.t }}</span>
      <span v-if="row.tag" class="chron-tag" :class="`chron-${row.tag.tone}`">
        {{ row.tag.label }}
      </span>
      <p>{{ row.log.txt }}</p>
    </li>
  </ol>
  <EmptyState v-else copy-key="empty.jishi" art="ui_empty_chronicle">
    <b>此世尚未落笔</b>
    <p>行过一事，便记一笔。</p>
  </EmptyState>
</template>

<style scoped>
.log-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 12px;
}
.log-filter button {
  border: 0;
  background: none;
  font: inherit;
  font-size: 12px;
  color: var(--muted);
  padding: 2px 7px;
  cursor: pointer;
  border-radius: 4px;
}
.log-filter button.on {
  color: var(--jade-deep);
  background: var(--paper2);
}
/* §2.5：更多下拉。 */
.log-more {
  position: relative;
  display: inline-flex;
}
.log-more > button {
  border: 0;
  background: none;
  font: inherit;
  font-size: 12px;
  color: var(--muted);
  padding: 2px 7px;
  cursor: pointer;
  border-radius: 4px;
}
.log-more.open > button,
.log-more.on > button {
  color: var(--jade-deep);
  background: var(--paper2);
}
.log-more-menu {
  position: absolute;
  z-index: 6;
  top: calc(100% + 4px);
  right: 0;
  display: grid;
  min-width: 72px;
  padding: 4px;
  gap: 2px;
  background: var(--paper);
  border: 1px solid var(--edge);
  border-radius: 6px;
  box-shadow: 0 4px 14px rgb(0 0 0 / 18%);
}
.log-more-menu button {
  border: 0;
  background: none;
  font: inherit;
  font-size: 12px;
  color: var(--muted);
  padding: 4px 8px;
  text-align: left;
  cursor: pointer;
  border-radius: 4px;
}
.log-more-menu button.on,
.log-more-menu button:hover {
  color: var(--jade-deep);
  background: var(--paper2);
}
.chronicle {
  list-style: none;
  padding: 0;
  margin: 0;
  max-height: 520px;
  overflow: auto;
}
.chronicle li {
  border-bottom: 1px dotted var(--edge);
  padding: 6px 0;
}
.chronicle p {
  margin: 2px 0;
  /* S38：叙事行高统一引用 --lh-body（1.7），不再写死 1.55。 */
  font-size: 14px;
  line-height: var(--lh-body);
}
.chronicle .good p {
  color: var(--jade-deep);
}
.chronicle .danger p {
  color: var(--cinnabar);
}
</style>
