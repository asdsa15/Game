<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type AdminStats } from '../../api';
const stats = ref<AdminStats | null>(null);
const error = ref('');
onMounted(() => {
  void api
    .adminStats()
    .then((value) => {
      stats.value = value;
    })
    .catch((e: unknown) => {
      error.value = e instanceof Error ? e.message : '统计读取失败';
    });
});
</script>
<template>
  <section class="admin-stats" aria-label="运营统计">
    <h3>运营看数</h3>
    <p v-if="error" class="err">{{ error }}</p>
    <template v-if="stats"
      ><dl>
        <dt>账号</dt>
        <dd>{{ stats.users }}</dd>
        <dt>近 30 天活跃</dt>
        <dd>{{ stats.active30d }}</dd>
        <dt>开局</dt>
        <dd>{{ stats.starts }}</dd>
        <dt>结局记录</dt>
        <dd>{{ stats.runs }}</dd>
        <dt>已验证</dt>
        <dd>{{ stats.verifiedRuns }}</dd>
      </dl>
      <h4>卡点漏斗</h4>
      <ul>
        <li v-for="item in stats.funnel" :key="item.step">{{ item.step }} · {{ item.count }}</li>
      </ul>
      <h4>结局分布</h4>
      <ul>
        <li v-for="item in stats.endings" :key="item.ending">
          {{ item.ending }} · {{ item.count }}
        </li>
      </ul>
      <p class="note">{{ stats.note }}</p></template
    >
  </section>
</template>
<style scoped>
.admin-stats {
  margin-top: 24px;
  padding-top: 18px;
  border-top: 1px solid var(--edge);
}
.admin-stats h3,
.admin-stats h4 {
  color: var(--jade-deep);
}
.admin-stats dl {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.admin-stats dt {
  color: var(--muted);
}
.admin-stats dd {
  margin: 0;
  font-size: 22px;
}
.admin-stats ul {
  list-style: none;
  padding: 0;
}
.note,
.err {
  line-height: 1.6;
}
.err {
  color: var(--cinnabar);
}
@media (max-width: 560px) {
  .admin-stats dl {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
