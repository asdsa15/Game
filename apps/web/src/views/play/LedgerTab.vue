<script setup lang="ts">
/** 账目页：三数总览卡 + 收支分段筛选 + 金额排序下拉 + 固定表头内滚，免拖整页。 */
import { computed, ref } from 'vue';
import EmptyState from '../../components/ui/EmptyState.vue';
import InkSelect from '../../components/ui/InkSelect.vue';
import SegmentedTabs, { type SegmentedTabItem } from '../../components/ui/SegmentedTabs.vue';

interface LedgerRow {
  kind: string;
  label: string;
  amount: string;
}

const props = defineProps<{
  stones: string;
  incomeTotal: string;
  expenseTotal: string;
  rows: LedgerRow[];
  bagCount: number;
  hasEntries: boolean;
}>();

defineEmits<{ 'open-bag': [] }>();

const kindTab = ref<'all' | 'in' | 'out'>('all');
const sortMode = ref<'default' | 'desc' | 'asc'>('default');

const isIncome = (kind: string): boolean => /[收入得]/.test(kind);
const amountOf = (raw: string): number =>
  Math.abs(Number(String(raw).replace(/[^0-9.-]/g, '')) || 0);

const incomeCount = computed(() => props.rows.filter((r) => isIncome(r.kind)).length);
const expenseCount = computed(() => props.rows.length - incomeCount.value);

const tabItems = computed<SegmentedTabItem[]>(() => [
  { id: 'all', label: '全部', badge: props.rows.length },
  { id: 'in', label: '收入', badge: incomeCount.value, tone: 'jade' },
  { id: 'out', label: '支出', badge: expenseCount.value, tone: 'cinnabar' },
]);

const sortOptions = [
  { value: 'default', label: '流水顺序' },
  { value: 'desc', label: '金额高 → 低' },
  { value: 'asc', label: '金额低 → 高' },
] as const;

const visibleRows = computed(() => {
  const list = props.rows.filter((row) => {
    if (kindTab.value === 'in') return isIncome(row.kind);
    if (kindTab.value === 'out') return !isIncome(row.kind);
    return true;
  });
  if (sortMode.value === 'desc')
    return [...list].sort((a, b) => amountOf(b.amount) - amountOf(a.amount));
  if (sortMode.value === 'asc')
    return [...list].sort((a, b) => amountOf(a.amount) - amountOf(b.amount));
  return list;
});
</script>

<template>
  <section class="tab-page ledger-tab play-card">
    <header class="lg-head">
      <div class="lg-title">
        <h2>账目</h2>
        <span class="note">收支往来与随身灵石</span>
      </div>
      <dl class="lg-kpis">
        <div class="lg-kpi tone-gold">
          <dt>随身灵石</dt>
          <dd class="tnum">{{ stones }}</dd>
        </div>
        <div class="lg-kpi tone-jade">
          <dt>累计收入</dt>
          <dd class="tnum">{{ incomeTotal }}</dd>
        </div>
        <div class="lg-kpi tone-cinnabar">
          <dt>累计支出</dt>
          <dd class="tnum">{{ expenseTotal }}</dd>
        </div>
      </dl>
      <button class="btn ghost sm lg-bag-link" type="button" @click="$emit('open-bag')">
        查看行囊 {{ bagCount }} 项 →
      </button>
    </header>

    <template v-if="hasEntries">
      <div class="lg-table-wrap">
        <div class="lg-toolbar">
          <SegmentedTabs
            :model-value="kindTab"
            :items="tabItems"
            size="sm"
            aria-label="筛选收支方向"
            @update:model-value="kindTab = $event as 'all' | 'in' | 'out'"
          />
          <InkSelect
            :model-value="sortMode"
            :options="sortOptions"
            prefix="排序"
            aria-label="排序账目明细"
            :active-highlight="sortMode !== 'default'"
            @update:model-value="sortMode = $event as 'default' | 'desc' | 'asc'"
          />
        </div>
        <table class="lg-table">
          <thead>
            <tr>
              <th style="width: 82px">方向</th>
              <th>名目</th>
              <th class="num" style="width: 112px">灵石</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(r, i) in visibleRows" :key="i">
              <td>
                <span class="wd-badge" :class="isIncome(r.kind) ? 'jade' : 'cinnabar'">
                  {{ r.kind }}
                </span>
              </td>
              <td>{{ r.label }}</td>
              <td class="num tnum" :class="isIncome(r.kind) ? 'is-in' : 'is-out'">
                {{ r.amount }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <EmptyState v-else copy-key="empty.zhangmu" art="ui_empty_fortune">
      <b>账上清白</b>
      <p>尚无往来。</p>
    </EmptyState>
  </section>
</template>

<style scoped>
.ledger-tab {
  display: grid;
  gap: 10px;
  padding: 13px 15px;
}
.lg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.lg-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.lg-title h2 {
  margin: 0;
  font-family: var(--font-title);
  font-size: 18px;
  letter-spacing: 2px;
}
.lg-kpis {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 0;
}
.lg-kpi {
  display: grid;
  gap: 2px;
  padding: 8px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--paper2);
}
.lg-kpi dt {
  font-size: 11px;
  color: var(--muted);
}
.lg-kpi dd {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
}
.lg-kpi.tone-gold dd {
  color: color-mix(in srgb, var(--gold) 72%, var(--strong));
}
.lg-kpi.tone-jade dd,
.lg-table td.is-in {
  color: var(--jade-deep, var(--jade));
}
.lg-kpi.tone-cinnabar dd,
.lg-table td.is-out {
  color: var(--cinnabar);
}
.lg-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.lg-table-wrap {
  max-height: clamp(230px, 48vh, 420px);
  overflow-y: auto;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  scrollbar-width: thin;
}
.lg-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12.5px;
}
.lg-table thead th {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 6px 10px;
  text-align: left;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
  background: var(--paper2);
  border-bottom: 1px solid var(--edge);
}
.lg-table th.num,
.lg-table td.num {
  text-align: right;
}
.lg-table td {
  padding: 6px 10px;
  border-bottom: 1px dotted var(--edge-faint);
  font-weight: 500;
}
.lg-table tbody tr:last-child td {
  border-bottom: 0;
}
.lg-table tbody tr:hover {
  background: color-mix(in srgb, var(--paper2) 60%, transparent);
}
@media (max-width: 560px) {
  .lg-kpis {
    grid-template-columns: minmax(0, 1fr);
  }
}
/* B2：首行汇总与行囊入口；筛选紧贴流水表头；手机明细两行。 */
.lg-head {
  align-items: center;
  gap: 8px 12px;
}
.lg-kpis {
  flex: 1 1 420px;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.lg-kpi {
  padding: 5px 10px;
}
.lg-kpi dd {
  font-size: 16px;
}
.lg-bag-link {
  flex: none;
}
.lg-toolbar {
  padding: 8px 10px;
  border-bottom: 1px solid var(--edge-faint);
  background: var(--paper2);
}
.lg-toolbar :deep(.seg-tabs) {
  border-color: var(--edge-faint);
}
@media (max-width: 720px) {
  .lg-kpis {
    flex-basis: 100%;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .lg-kpi {
    padding: 4px 7px;
  }
  .lg-kpi dd {
    font-size: 14px;
  }
}
@media (max-width: 560px) {
  .lg-table-wrap {
    overflow-x: visible;
  }
  .lg-table {
    display: block;
  }
  .lg-table thead {
    display: none;
  }
  .lg-table tbody {
    display: block;
  }
  .lg-table tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 3px 10px;
    padding: 8px 10px;
    border-bottom: 1px dotted var(--edge-faint);
  }
  .lg-table tbody tr:last-child {
    border-bottom: 0;
  }
  .lg-table td {
    display: block;
    padding: 0;
    border: 0;
  }
  .lg-table td:nth-child(1) {
    grid-column: 1;
    grid-row: 1;
  }
  .lg-table td:nth-child(2) {
    grid-column: 1 / -1;
    grid-row: 2;
    overflow-wrap: anywhere;
    white-space: normal;
  }
  .lg-table td:nth-child(3) {
    grid-column: 2;
    grid-row: 1;
    text-align: right;
    white-space: nowrap;
  }
}
</style>
