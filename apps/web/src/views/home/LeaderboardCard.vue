<script setup lang="ts">
import type { Board, BoardEntry, CreationOrigin, LeaderboardTrack } from '../../api';
import { BOARD_LABEL, endingName } from '../../endings';
import InkIcon from '../../components/InkIcon.vue';
import SceneImage from '../../components/SceneImage.vue';

defineProps<{
  board: Board;
  track: LeaderboardTrack;
  entries: BoardEntry[];
  realmName: (value: unknown) => string;
}>();

const emit = defineEmits<{
  'update:board': [board: Board];
  'update:track': [track: LeaderboardTrack];
}>();

function originBadge(origin?: CreationOrigin): string {
  if (origin === 'admin') return '天官';
  if (origin === 'codec') return '授权';
  if (origin === 'legacy') return '旧档';
  return '';
}
</script>

<template>
  <!-- 第三回 · 榜单 -->
  <section class="chapter wd-section" aria-labelledby="board-title">
    <div class="chapter__mast">
      <SceneImage class="chapter__art" asset-key="front_scene_xianmeng_hunyuan" />
      <div class="chapter__wash" aria-hidden="true"></div>
      <div class="chapter__heading">
        <span class="chapter__seal" aria-hidden="true">
          <InkIcon name="authority" :size="24" />
          <small>03</small>
        </span>
        <div>
          <p class="chapter__eyebrow">仙盟列位 · 众生留名</p>
          <h2 id="board-title">群仙谱</h2>
          <p class="hint">榜单 · 每人只取最好的一条</p>
        </div>
      </div>
    </div>
    <div class="panel-body wd-section-body">
      <div class="tabs wd-chips" role="tablist" aria-label="榜单分轨">
        <button
          type="button"
          class="tab wd-chip"
          :class="{ on: track === 'fair' }"
          data-testid="board-track-fair"
          @click="emit('update:track', 'fair')"
        >
          群仙正榜
        </button>
        <button
          type="button"
          class="tab wd-chip"
          :class="{ on: track === 'granted' }"
          data-testid="board-track-granted"
          @click="emit('update:track', 'granted')"
        >
          天官赐福榜
        </button>
      </div>
      <div class="tabs wd-chips">
        <span
          v-for="b in ['score', 'realm', 'age'] as Board[]"
          :key="b"
          class="tab wd-chip"
          :class="{ on: board === b }"
          @click="emit('update:board', b)"
          >{{ BOARD_LABEL[b] }}</span
        >
      </div>
      <div v-if="entries.length" class="table-scroll board-table">
        <table>
          <caption class="sr-only">
            群仙谱排行榜
          </caption>
          <thead>
            <tr>
              <th>#</th>
              <th>道号</th>
              <th class="chapter__optional">结局</th>
              <th>境界</th>
              <th>寿元</th>
              <th>得分</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="e in entries" :key="`${e.rank}-${e.nickname}`" data-testid="board-row">
              <td class="num" data-label="名次">{{ e.rank }}</td>
              <td data-label="道号">
                {{ e.nickname }}
                <small v-if="originBadge(e.creationOrigin)" class="board-origin">{{
                  originBadge(e.creationOrigin)
                }}</small>
              </td>
              <td class="chapter__optional" data-label="结局">{{ endingName(e.ending) }}</td>
              <td class="num" data-label="境界">{{ realmName(e.realm) || e.realm }}</td>
              <td class="num" data-label="寿元">{{ e.age }}</td>
              <td class="num" data-label="得分">{{ e.score }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty" data-mark="谱">榜上还没有人。先上报一次结局。</div>
    </div>
  </section>
</template>
