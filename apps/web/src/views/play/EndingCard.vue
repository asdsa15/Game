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
  <div class="ending-card">
    <div class="scene-backdrop" aria-hidden="true">
      <SceneImage :asset-key="scene" alt="此世落幕" eager />
    </div>
    <div class="scene-content">
      <span class="eyebrow">此世落幕</span>
      <h2>{{ ending }}</h2>
      <p>{{ deathReason || '一生修行，至此落笔。' }}</p>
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
      <p>寿元 {{ age }} · {{ realmName }} · 共 {{ commandCount }} 道命令</p>
      <p v-if="submitMessage" :class="submitFailed ? 'err' : 'ok'">{{ submitMessage }}</p>
      <p v-else-if="loggedIn && submitting" class="note">正在推演并上报结局…</p>
      <p v-else-if="loggedIn && submitted" class="note">此世结局已上报</p>
      <p v-else-if="loggedIn" class="note">结局尚未上报。</p>
      <p v-else class="note">登录后可把这一世写入结局榜。</p>
      <button
        v-if="loggedIn && submitFailed && !submitting"
        class="btn"
        data-testid="ending-retry"
        @click="$emit('submit')"
      >
        重试上报
      </button>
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
      <button class="btn" @click="$emit('restart')">再入轮回</button>
    </div>
  </div>
</template>

<style scoped>
.ending-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  text-align: center;
  display: grid;
  place-content: center;
  min-height: 480px;
  padding: 70px 30px;
}
.scene-backdrop {
  position: absolute;
  inset: 0;
  z-index: 0;
  opacity: 0.44;
  pointer-events: none;
}
.scene-backdrop::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--panel-surface) 58%, transparent),
    color-mix(in srgb, var(--panel-surface) 84%, transparent)
  );
}
.scene-backdrop :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.scene-backdrop :deep(img) {
  object-position: center;
}
.scene-content {
  position: relative;
  z-index: 2;
}
.ending-card h2 {
  font-size: 32px;
  letter-spacing: 8px;
  margin: 10px 0 24px;
}
.ending-card .btn {
  margin-top: 20px;
}
/* §5：结局长文本——题诗 + 留白 + 可展开正文。 */
.ending-poem {
  display: grid;
  gap: 2px;
  max-width: 420px;
  margin: 0 auto 14px;
  color: var(--strong);
  font-size: 13px;
  line-height: 1.9;
  letter-spacing: 2px;
}
.ending-poem footer {
  margin-top: 8px;
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 1px;
}
.ending-full {
  max-width: 480px;
  margin: 0 auto;
  text-align: left;
}
.ending-full summary {
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;
  text-align: center;
  letter-spacing: 1px;
}
.ending-full p {
  margin: 8px 0;
  color: var(--ink-soft);
  font-size: 13px;
  line-height: 1.9;
  text-indent: 2em;
}
@media (max-width: 720px) {
  .ending-card {
    min-height: 420px;
    padding: 48px 18px;
  }
  .ending-card h2 {
    font-size: 27px;
    letter-spacing: 5px;
  }
}
</style>
