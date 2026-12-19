<script setup lang="ts">
import type { daoScarView, natalDomainView } from '@wendao/core';
import { sceneKey } from '../../scene-assets';
import SceneImage from '../SceneImage.vue';

const props = defineProps<{
  domainView: ReturnType<typeof natalDomainView>;
  scarView?: ReturnType<typeof daoScarView>;
  can: (action: string) => boolean;
}>();

const emit = defineEmits<{
  run: [action: string, args?: unknown[]];
}>();
</script>

<template>
  <section class="panel cp-card cp-domain-card" data-testid="benming-domain-card">
    <header class="acard-head">
      <h3>器域与器劫</h3>
      <span class="acard-tiers">
        <span class="wd-badge" :class="domainView.domain >= 3 ? 'gold' : 'jade'">
          器域 {{ domainView.domain }} / 3
        </span>
        <span
          v-if="domainView.unlocked"
          class="wd-badge"
          :class="domainView.scar > 0 ? 'cinnabar' : 'ink'"
        >
          裂纹 {{ domainView.scar }} / 3
        </span>
      </span>
    </header>

    <p v-if="!domainView.unlocked" class="note">
      本命进阶至「合道」（四阶）后开启三层器域与器劫试炼，祭炼可积蓄器域感悟。
    </p>

    <template v-else>
      <div class="cp-domain-meter">
        <div class="cp-domain-meter-head">
          <span>器域感悟</span>
          <b>{{ Math.round(domainView.domainXp) }} / 100</b>
        </div>
        <div
          class="cp-domain-bar"
          role="progressbar"
          :aria-valuenow="domainView.domainXp"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <span
            class="cp-domain-fill"
            :style="{ width: `${Math.min(100, domainView.domainXp)}%` }"
          ></span>
        </div>
      </div>

      <div v-if="domainView.nextLayer" class="cp-domain-next">
        <SceneImage
          v-if="domainView.nextTrial && sceneKey(domainView.nextTrial.art)"
          class="cp-domain-trial-art"
          :asset-key="sceneKey(domainView.nextTrial.art)!"
          :alt="domainView.nextTrial.name"
        />
        <div class="cp-domain-next-copy">
          <strong>
            下一重：{{ domainView.nextLayer.name }}
            <span class="wd-badge gold"
              >预估成算 {{ Math.round(domainView.nextLayer.rate * 100) }}%</span
            >
          </strong>
          <p class="note">
            {{ domainView.nextLayer.passive }}（法技 {{ domainView.nextLayer.skill }}）
          </p>
          <p class="note" :class="{ err: domainView.nextLayer.owned < domainView.nextLayer.count }">
            渡劫需材：{{ domainView.nextLayer.itemName }} {{ domainView.nextLayer.owned }} /
            {{ domainView.nextLayer.count }}
          </p>
          <p v-if="domainView.nextTrial?.warn" class="note">{{ domainView.nextTrial.warn }}</p>
        </div>
      </div>

      <div class="acard-actions">
        <button
          type="button"
          class="btn ghost sm"
          data-testid="benming-trial"
          :disabled="!can('do_bmtrial')"
          @click="emit('run', 'do_bmtrial')"
        >
          器劫预兆
        </button>
        <button
          type="button"
          class="btn sm"
          data-testid="benming-domain"
          :disabled="!can('do_bmdomain') || !domainView.canBreakthrough"
          :title="domainView.blockReason || '感悟满 100 且材料齐备即可渡劫开层'"
          @click="emit('run', 'do_bmdomain')"
        >
          {{ domainView.blockReason ? `渡劫 · ${domainView.blockReason}` : '渡器劫 · 开器域' }}
        </button>
        <button
          v-if="props.scarView && props.scarView.count > 0"
          type="button"
          class="btn ghost sm"
          data-testid="benming-clear-scar"
          :disabled="
            !can('do_clearscar') ||
            !props.scarView.paths.find((item) => item.id === 'natal')?.available
          "
          :title="
            props.scarView.paths.find((item) => item.id === 'natal')?.disabledReason ??
            '消耗 20 器域感悟、器损 +10，消去一道道伤'
          "
          @click="emit('run', 'do_clearscar', ['natal'])"
        >
          {{
            props.scarView.paths.find((item) => item.id === 'natal')?.disabledReason ??
            `器域洗练道伤（余 ${props.scarView.count}）`
          }}
        </button>
      </div>
    </template>

    <details class="cp-layers-disclosure">
      <summary class="cp-layers-summary">
        <span>器域三重图录</span>
        <small class="tnum">已开 {{ domainView.domain }} / {{ domainView.layers.length }}</small>
      </summary>
      <div class="cp-domain-layers">
        <article
          v-for="layer in domainView.layers"
          :key="layer.level"
          class="cp-domain-layer"
          :class="{ reached: layer.reached, next: layer.isNext }"
        >
          <SceneImage
            v-if="sceneKey(layer.art)"
            class="cp-domain-layer-art"
            :asset-key="sceneKey(layer.art)!"
            :alt="layer.name"
          />
          <div class="cp-domain-layer-body">
            <div class="acard-head">
              <b>{{ layer.name }}</b>
              <span
                class="wd-badge"
                :class="layer.reached ? 'jade' : layer.isNext ? 'gold' : 'ink'"
              >
                {{ layer.reached ? '已开' : layer.isNext ? '待渡' : '未开' }}
              </span>
            </div>
            <small>{{ layer.passive }}</small>
            <small class="note">所需：{{ layer.itemName }} × {{ layer.count }}</small>
          </div>
        </article>
      </div>
    </details>
  </section>
</template>
