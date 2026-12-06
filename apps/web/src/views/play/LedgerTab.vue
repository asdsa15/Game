<script setup lang="ts">
/** 账目页（从 PlayView 拆出）。收支汇总与明细由父层算好传入。 */
import EmptyState from '../../components/ui/EmptyState.vue';

interface LedgerRow {
  kind: string;
  label: string;
  amount: string;
}

defineProps<{
  stones: string;
  incomeTotal: string;
  expenseTotal: string;
  rows: LedgerRow[];
  bagCount: number;
  hasEntries: boolean;
}>();

defineEmits<{ 'open-bag': [] }>();
</script>

<template>
  <section class="tab-page ledger-tab">
    <div class="section-title">
      <h2>账目</h2>
      <span class="hint">随身灵石 {{ stones }}</span>
    </div>
    <div class="stat-pair">
      <span
        >收入 <b>{{ incomeTotal }}</b></span
      ><span
        >支出 <b>{{ expenseTotal }}</b></span
      >
    </div>
    <table>
      <thead>
        <tr>
          <th>方向</th>
          <th>名目</th>
          <th>灵石</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(r, i) in rows" :key="i">
          <td>{{ r.kind }}</td>
          <td>{{ r.label }}</td>
          <td class="num">{{ r.amount }}</td>
        </tr>
      </tbody>
    </table>
    <EmptyState v-if="!hasEntries" copy-key="empty.zhangmu" art="ui_empty_fortune">
      <b>账上清白</b>
      <p>尚无往来。</p>
    </EmptyState>
    <div v-else class="page-links">
      <button class="btn ghost xs page-link" type="button" @click="$emit('open-bag')">
        查看行囊 {{ bagCount }} 项 →
      </button>
    </div>
  </section>
</template>

<style scoped>
.stat-pair {
  display: flex;
  gap: 24px;
  margin-bottom: 12px;
}
</style>
