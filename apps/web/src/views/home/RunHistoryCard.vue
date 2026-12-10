<script setup lang="ts">
import type { RunRecord } from '../../api';
import { endingName } from '../../endings';
import InkIcon from '../../components/InkIcon.vue';
import SceneImage from '../../components/SceneImage.vue';

defineProps<{
  runs: RunRecord[];
  runTotal: number;
  realmName: (value: unknown) => string;
  fmtTime: (iso: string) => string;
}>();
</script>

<template>
  <!-- 第二回 · 结局上报 -->
  <section class="chapter wd-section" aria-labelledby="lives-title">
    <div class="chapter__mast">
      <SceneImage class="chapter__art" asset-key="front_scene_fangshi" />
      <div class="chapter__wash" aria-hidden="true"></div>
      <div class="chapter__heading">
        <span class="chapter__seal" aria-hidden="true">
          <InkIcon name="person" :size="24" />
          <small>02</small>
        </span>
        <div>
          <p class="chapter__eyebrow">红尘回望 · 一世一证</p>
          <h2 id="lives-title">前世今生</h2>
          <p class="hint">结局记录 · 仅展示服务端重放验证通过的人生</p>
        </div>
      </div>
    </div>
    <div class="panel-body wd-section-body">
      <p class="note">
        结局需在游戏结束页自动上报；服务端会重放完整命令链，篡改结局、境界或寿元将被拒绝。
      </p>

      <div v-if="runs.length" class="mine">
        <div class="note">共 {{ runTotal }} 次人生，最近 {{ runs.length }} 条：</div>
        <div class="table-scroll">
          <table>
            <caption class="sr-only">
              已验证的人生结局
            </caption>
            <thead>
              <tr>
                <th>结局</th>
                <th>境界</th>
                <th>寿元</th>
                <th>得分</th>
                <th class="chapter__optional">时间</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in runs" :key="r.id">
                <td data-label="结局">{{ endingName(r.ending) }}</td>
                <td class="num" data-label="境界">{{ realmName(r.realm) || r.realm }}</td>
                <td class="num" data-label="寿元">{{ r.age }}</td>
                <td class="num" data-label="得分">{{ r.score }}</td>
                <td class="num note chapter__optional" data-label="时间">
                  {{ fmtTime(r.endedAt) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <p v-else class="empty" data-mark="世"><b>此世未完</b><br />结局未定，笔墨尚在手中。</p>
    </div>
  </section>
</template>
