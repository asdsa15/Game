<script setup lang="ts">
/**
 * 结局卡（从 PlayView.vue 拆出，纯展示）。
 *
 * 只接收本世落幕所需的快照片段与三个动作，不读 store、不复制规则；
 * 上报/重开/观传记仍由 PlayView 决定。
 */
import { ref } from 'vue';
import SceneImage from '../../components/SceneImage.vue';
import type { SceneAssetKey } from '../../scene-assets';

interface EndingText {
  poem: string[];
  epigraph: string;
  paragraphs: string[];
}

defineProps<{
  scene: SceneAssetKey;
  ending: string;
  deathReason: string;
  poem: EndingText | null;
  age: number | undefined;
  realmName: string;
  commandCount: number;
  submitMessage: string;
  submitFailed: boolean;
  submitting: boolean;
  submitted: boolean;
  loggedIn: boolean;
}>();

const emit = defineEmits<{
  submit: [];
  restart: [];
  chronicle: [];
  inherit: [];
}>();

const inherited = ref(false);
function markInheritance(): void {
  inherited.value = true;
  emit('inherit');
}
</script>

<template>
  <div class="ending-card" data-testid="ending-card">
    <div class="scene-backdrop" aria-hidden="true">
      <SceneImage :asset-key="scene" alt="此世落幕" eager />
    </div>
    <div class="ending-inner">
      <span class="eyebrow">此世落幕</span>
      <h2>{{ ending }}</h2>
      <p v-if="deathReason && deathReason !== ending" class="ending-reason">{{ deathReason }}</p>

      <!-- §5：结局长文本，图上文下；默认只显题诗与留白，正文可展开。 -->
      <template v-if="poem">
        <blockquote class="ending-poem">
          <span v-for="line in poem.poem" :key="line">{{ line }}</span>
          <footer>{{ poem.epigraph }}</footer>
        </blockquote>
        <details class="ending-full">
          <summary>展开此世长文</summary>
          <p v-for="(para, index) in poem.paragraphs" :key="index">{{ para }}</p>
        </details>
      </template>

      <dl class="ending-summary">
        <div>
          <dt>寿元</dt>
          <dd>{{ age ?? '—' }}</dd>
        </div>
        <div>
          <dt>境界</dt>
          <dd>{{ realmName }}</dd>
        </div>
        <div>
          <dt>道命令</dt>
          <dd>{{ commandCount }}</dd>
        </div>
      </dl>

      <div class="ending-status" role="status">
        <p v-if="submitMessage" :class="submitFailed ? 'err' : 'ok'">{{ submitMessage }}</p>
        <p v-else-if="loggedIn && submitting" class="note">正在推演并上报结局…</p>
        <p v-else-if="loggedIn && submitted" class="note">此世结局已上报</p>
        <p v-else-if="loggedIn" class="note">结局尚未上报。</p>
        <p v-else class="note">登录后可把这一世写入结局榜。</p>
        <button
          v-if="loggedIn && submitFailed && !submitting"
          class="btn ending-retry"
          data-testid="ending-retry"
          @click="$emit('submit')"
        >
          重试上报
        </button>
      </div>

      <div class="ending-actions">
        <button class="btn ghost" data-testid="chronicle-read" @click="$emit('chronicle')">
          观此生传记
        </button>
        <button
          class="btn ghost"
          data-testid="ending-inherit"
          :disabled="inherited"
          @click="markInheritance"
        >
          {{ inherited ? '道痕已刻' : '刻下道痕' }}
        </button>
        <button class="btn ending-restart" data-testid="ending-restart" @click="$emit('restart')">
          再入轮回
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ending-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 520px;
  padding: 48px 28px;
  text-align: center;
  color: #f6ecd2;
  background: #141a16;
  border-radius: var(--radius-card, 10px);
}
.scene-backdrop {
  position: absolute;
  inset: 0;
  z-index: 0;
  opacity: 0.62;
  pointer-events: none;
}
.scene-backdrop::after {
  content: '';
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      180deg,
      rgba(10, 14, 11, 0.74) 0%,
      rgba(10, 14, 11, 0.42) 42%,
      rgba(10, 14, 11, 0.86) 100%
    ),
    radial-gradient(84% 66% at 50% 34%, transparent 12%, rgba(0, 0, 0, 0.46) 100%);
}
.scene-backdrop :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.scene-backdrop :deep(img) {
  object-position: center;
}
.ending-inner {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: min(760px, 100%);
  min-width: 0;
}
.ending-card .eyebrow {
  color: #e2c386;
  letter-spacing: 4px;
}
.ending-card h2 {
  margin: 10px 0 12px;
  color: #fff3d6;
  font-size: 36px;
  letter-spacing: 8px;
  text-shadow: 0 4px 22px rgba(0, 0, 0, 0.5);
}
.ending-reason {
  margin: 0 0 10px;
  color: rgba(246, 236, 210, 0.9);
  font-size: 15px;
  line-height: 1.8;
  overflow-wrap: anywhere;
}
/* §5：结局长文本——题诗 + 留白 + 可展开正文。 */
.ending-poem {
  display: grid;
  gap: 2px;
  max-width: 460px;
  margin: 6px auto 12px;
  color: #f6ecd2;
  font-size: 13px;
  line-height: 1.9;
  letter-spacing: 2px;
}
.ending-poem footer {
  margin-top: 8px;
  color: rgba(226, 195, 134, 0.86);
  font-size: 12px;
  letter-spacing: 1px;
}
.ending-full {
  max-width: 520px;
  margin: 0 auto 14px;
  text-align: left;
}
.ending-full summary {
  color: rgba(246, 236, 210, 0.72);
  font-size: 12px;
  cursor: pointer;
  text-align: center;
  letter-spacing: 1px;
}
.ending-full p {
  margin: 8px 0;
  color: rgba(246, 236, 210, 0.84);
  font-size: 13px;
  line-height: 1.9;
  text-indent: 2em;
}
.ending-summary {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px 22px;
  margin: 4px 0 12px;
  padding: 10px 18px;
  border-top: 1px solid rgba(226, 195, 134, 0.28);
  border-bottom: 1px solid rgba(226, 195, 134, 0.28);
}
.ending-summary > div {
  display: flex;
  align-items: baseline;
  gap: 6px;
}
.ending-summary dt {
  color: rgba(246, 236, 210, 0.62);
  font-size: 12px;
  letter-spacing: 1px;
}
.ending-summary dd {
  margin: 0;
  color: #fff3d6;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.ending-status {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  min-height: 26px;
  margin-bottom: 6px;
}
.ending-status p {
  margin: 0;
  font-size: 13px;
}
.ending-card .note {
  color: rgba(246, 236, 210, 0.68);
}
.ending-card .err {
  color: #ffb4a8;
}
.ending-card .ok {
  color: #a8e0c8;
}
.ending-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  width: 100%;
  margin-top: 10px;
}
.ending-actions .btn {
  flex: 1 1 150px;
  max-width: 220px;
  min-height: 44px;
  margin-top: 0;
  border-color: rgba(246, 236, 210, 0.36);
  background: rgba(17, 22, 18, 0.44);
  color: #f6ecd2;
  box-shadow: none;
}
.ending-actions .btn:hover {
  border-color: var(--gold-bright);
  background: rgba(17, 22, 18, 0.68);
  color: #fff3d6;
}
.ending-actions .btn:focus-visible,
.ending-card .ending-retry:focus-visible {
  outline: 2px solid var(--gold-bright);
  outline-offset: 2px;
}
.ending-actions .btn:disabled {
  opacity: 0.62;
  cursor: default;
}
.ending-actions .ending-restart {
  border-color: var(--gold-bright);
  background: var(--gold-bright);
  color: var(--button-ink);
  font-family: var(--font-title);
  letter-spacing: 2px;
}
.ending-actions .ending-restart:hover {
  border-color: #f0d08f;
  background: #f0d08f;
  color: var(--button-ink);
}
.ending-card .ending-retry {
  min-height: 40px;
  border-color: var(--gold-bright);
  background: var(--gold-bright);
  color: var(--button-ink);
}
@media (max-width: 720px) {
  .ending-card {
    min-height: 460px;
    padding: 32px 16px;
  }
  .ending-card h2 {
    font-size: 27px;
    letter-spacing: 5px;
  }
  .ending-summary {
    gap: 6px 14px;
    padding: 8px 10px;
  }
  .ending-actions .btn {
    flex: 1 1 100%;
    max-width: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ending-actions .btn {
    transition: none;
  }
}
</style>
