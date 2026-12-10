<script setup lang="ts">
import { ref } from 'vue';
import type { SaveSummary } from '../../api';
import BrushStroke from '../../components/BrushStroke.vue';
import InkIcon from '../../components/InkIcon.vue';
import OfflineCacheButton from '../../components/OfflineCacheButton.vue';
import SaveCodePanel from '../../components/SaveCodePanel.vue';
import SceneImage from '../../components/SceneImage.vue';

defineProps<{
  saves: SaveSummary[];
  metaText: (meta: Record<string, unknown>) => string;
  fmtTime: (iso: string) => string;
}>();

const emit = defineEmits<{
  download: [slot: number];
  remove: [slot: number];
  pickFile: [slot: number, ev: Event];
  imported: [];
}>();

const importSlot = ref(0);
</script>

<template>
  <!-- 第一回 · 云存档 -->
  <section class="chapter wd-section" aria-labelledby="saves-title">
    <div class="chapter__mast">
      <SceneImage class="chapter__art" asset-key="front_scene_dongfu" />
      <div class="chapter__wash" aria-hidden="true"></div>
      <div class="chapter__heading">
        <span class="chapter__seal" aria-hidden="true">
          <InkIcon name="base" :size="24" />
          <small>01</small>
        </span>
        <div>
          <p class="chapter__eyebrow">洞天藏机 · 四槽续道</p>
          <h2 id="saves-title">存档洞天</h2>
          <BrushStroke tone="gold" line class="chapter__line" />
          <p class="hint">云存档 · 共 {{ saves.length }} 槽　·　导入支持旧版 wxcs3-save</p>
        </div>
      </div>
    </div>
    <div class="panel-body wd-section-body">
      <div v-if="saves.length" class="table-scroll">
        <table>
          <caption class="sr-only">
            云存档槽位
          </caption>
          <thead>
            <tr>
              <th>槽</th>
              <th>道号 / 境界 / 年岁</th>
              <th class="chapter__optional">版本</th>
              <th class="chapter__optional">种子</th>
              <th>更新</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="s in saves" :key="s.slot">
              <td class="num" data-label="槽">{{ s.slot }}</td>
              <td data-label="道号 / 境界 / 年岁">{{ metaText(s.meta) }}</td>
              <td class="num chapter__optional" data-label="版本">v{{ s.version }}</td>
              <td class="num note chapter__optional" data-label="种子">{{ s.seed }}</td>
              <td class="num note" data-label="更新">{{ fmtTime(s.updatedAt) }}</td>
              <td class="ops" data-label="操作">
                <button class="btn ghost sm" @click="emit('download', s.slot)">导出</button>
                <button class="btn danger sm" @click="emit('remove', s.slot)">删除</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty" data-mark="府">
        还没有存档。游戏端存档后可同步上来，或导入旧档。
      </div>

      <div class="import">
        <div class="field">
          <label for="slot">导入到槽位</label>
          <select id="slot" v-model.number="importSlot">
            <option v-for="n in 4" :key="n - 1" :value="n - 1">{{ n - 1 }}</option>
          </select>
        </div>
        <div class="field grow">
          <label for="file">选择存档文件（.json）</label>
          <input
            id="file"
            type="file"
            accept=".json,application/json"
            @change="emit('pickFile', importSlot, $event)"
          />
        </div>
      </div>
      <p class="note">导入会<strong>覆盖</strong>目标槽位。想保留原档，先导出。</p>
      <SaveCodePanel @imported="emit('imported')" />
      <OfflineCacheButton />
    </div>
  </section>
</template>
