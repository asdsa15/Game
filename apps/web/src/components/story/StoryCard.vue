<script setup lang="ts">
/**
 * 统一叙事卡（v1.2 B1）：奇遇 / 时限 / 多幕事件链 / drawEvent 正式事件共用。
 *
 * 阅读顺序固定为「先图、再文、后选项」；桌面 1280px+ 支持宽幅双区舞台
 * （主区 16:9 画框 + 正文选项，侧栏挂在场人物与随行灵兽，点头像浮层回看真实因果）。
 * 组件只读 `StoryCardModel`，不写规则、不掷骰、不改时间。
 */
import { ref, watch } from 'vue';
import SceneImage from '../SceneImage.vue';
import PlanBArt from '../PlanBArt.vue';
import { clueLabel, type StoryActor, type StoryCardModel } from './story-card';

const props = withDefaults(
  defineProps<{
    model: StoryCardModel;
    canAct?: boolean;
    /** 强制宽幅（桌面端重要剧情 / 多幕 / 大比决胜）；窄屏自动回落单列。 */
    wide?: boolean;
  }>(),
  { canAct: true, wide: false },
);

const emit = defineEmits<{ select: [id: string] }>();

const activeActorId = ref('');
watch(
  () => props.model.id,
  () => {
    activeActorId.value = '';
  },
);
const activeActor = (): StoryActor | null =>
  props.model.actors?.find((actor) => actor.id === activeActorId.value) ?? null;
const isWide = (): boolean => props.wide || !!props.model.wide;
</script>

<template>
  <article
    class="story-card"
    :class="{ 'is-wide': isWide() }"
    :data-testid="model.testId"
    :aria-label="model.title"
  >
    <header class="story-card__head">
      <div class="story-card__meta">
        <span v-if="model.calendar" class="story-card__cal">{{ model.calendar }}</span>
        <span class="story-card__eyebrow">{{ model.eyebrow }}</span>
      </div>
      <slot name="head-extra" />
    </header>

    <div class="story-card__body">
      <div class="story-card__main">
        <h3 class="story-card__title">{{ model.title }}</h3>
        <p v-if="model.summary" class="story-card__summary" data-testid="story-card-summary">
          {{ model.summary }}
        </p>

        <div v-if="model.artKey" class="story-card__frame">
          <SceneImage :asset-key="model.artKey" :alt="model.artAlt || model.title" eager />
        </div>

        <p v-if="model.prose" class="story-card__prose">{{ model.prose }}</p>
        <blockquote v-if="model.poem" class="story-card__poem">{{ model.poem }}</blockquote>
        <p v-if="model.verdict" class="story-card__verdict">{{ model.verdict }}</p>

        <ul v-if="model.clues?.length" class="story-card__clues" aria-label="只读线索">
          <li
            v-for="(clue, index) in model.clues"
            :key="`${clue.source}-${index}`"
            class="story-card__clue"
            :data-source="clue.source"
          >
            <span class="story-card__clue-tag">{{ clueLabel(clue.source) }}</span>
            <span>{{ clue.text }}</span>
          </li>
        </ul>

        <div v-if="model.result" class="story-card__result" role="status">
          <b>{{ model.result.title || '此事已了' }}</b>
          <p>{{ model.result.text }}</p>
          <ul v-if="model.result.deltas?.length" class="story-card__deltas">
            <li v-for="delta in model.result.deltas" :key="delta.label">
              <span>{{ delta.label }}</span>
              <strong>{{ delta.value }}</strong>
            </li>
          </ul>
        </div>

        <div v-if="model.options?.length" class="story-card__options">
          <button
            v-for="option in model.options"
            :key="option.id"
            type="button"
            class="btn story-card__option"
            :class="[option.tone ? `is-${option.tone}` : 'is-ghost']"
            :data-testid="option.testId"
            :disabled="!canAct || option.disabled"
            :title="option.disabledReason || option.hint || undefined"
            @click="emit('select', option.id)"
          >
            <b>{{ option.label }}</b>
            <span v-if="option.effect">{{ option.effect }}</span>
            <small v-if="option.disabledReason" class="wd-badge cinnabar">
              {{ option.disabledReason }}
            </small>
          </button>
        </div>

        <p v-if="model.note" class="story-card__note">{{ model.note }}</p>
      </div>

      <aside
        v-if="model.actors?.length || model.beasts?.length"
        class="story-card__side"
        aria-label="在场人物与随行灵兽"
      >
        <section v-if="model.actors?.length" class="story-card__side-block">
          <h4>在场人物</h4>
          <div class="story-card__actor-list">
            <button
              v-for="actor in model.actors"
              :key="actor.id"
              type="button"
              class="story-card__actor"
              :class="{ 'is-dead': actor.alive === false, 'is-active': activeActorId === actor.id }"
              :data-testid="`story-actor-${actor.id}`"
              @click="activeActorId = activeActorId === actor.id ? '' : actor.id"
            >
              <span class="story-card__actor-art">
                <PlanBArt :art-key="`npc_${actor.id}`" :label="actor.name" size="sm" />
              </span>
              <span class="story-card__actor-copy">
                <b>{{ actor.name }}</b>
                <small>{{ actor.alive === false ? '已故' : (actor.note ?? '故人') }}</small>
              </span>
            </button>
          </div>
          <div v-if="activeActor()" class="story-card__actor-pop" role="note">
            <b>{{ activeActor()?.name }} · 因果往来</b>
            <ul v-if="activeActor()?.entries?.length">
              <li v-for="(entry, index) in activeActor()?.entries" :key="index">
                {{ entry.year }}年{{ entry.month }}月 · {{ entry.summary }}
              </li>
            </ul>
            <p v-else>暂无往来</p>
          </div>
        </section>

        <section v-if="model.beasts?.length" class="story-card__side-block">
          <h4>随行灵兽</h4>
          <div class="story-card__actor-list">
            <div v-for="beast in model.beasts" :key="beast.id" class="story-card__actor is-static">
              <span class="story-card__actor-art">
                <PlanBArt :art-key="`spirit_${beast.id}`" :label="beast.name" size="sm" />
              </span>
              <span class="story-card__actor-copy">
                <b>{{ beast.name }}</b>
                <small>{{ beast.note ?? '随行在侧' }}</small>
              </span>
            </div>
          </div>
        </section>
      </aside>
    </div>
  </article>
</template>

<style scoped>
.story-card {
  display: grid;
  gap: 12px;
  width: 100%;
  max-width: 700px;
  margin: 0 auto;
  padding: 16px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
  box-shadow: 0 6px 20px color-mix(in srgb, var(--ink) 7%, transparent);
}
.story-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.story-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.story-card__cal {
  padding: 2px 8px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
  color: var(--muted);
  font-size: 11.5px;
}
.story-card__eyebrow {
  color: var(--muted);
  font-size: 11.5px;
  letter-spacing: 1px;
}
.story-card__body {
  display: grid;
  gap: 14px;
}
.story-card__main {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.story-card__title {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 20px;
  letter-spacing: 3px;
}
.story-card__frame {
  aspect-ratio: 16 / 9;
  width: 100%;
  overflow: hidden;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
}
.story-card__frame :deep(.scene-image) {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.story-card__frame :deep(img) {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.story-card__summary {
  margin: 0;
  padding: 5px 10px;
  border-left: 2px solid var(--gold);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 8%, transparent);
  color: var(--strong);
  font-size: 12.5px;
  line-height: 1.5;
}
.story-card__prose {
  margin: 0;
  max-width: 62ch;
  color: var(--ink);
  font-size: 14px;
  line-height: 1.85;
  text-indent: 2em;
}
.story-card__poem {
  margin: 0;
  padding: 6px 12px;
  border-left: 2px solid var(--gold);
  background: color-mix(in srgb, var(--gold) 6%, transparent);
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 13.5px;
  line-height: 1.8;
  white-space: pre-line;
}
.story-card__verdict {
  margin: 0;
  color: var(--gold);
  font-size: 12.5px;
  letter-spacing: 0.5px;
}
.story-card__clues {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.story-card__clue {
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding: 6px 10px;
  border: 1px dashed var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 70%, transparent);
  color: var(--ink);
  font-size: 12.5px;
  line-height: 1.6;
}
.story-card__clue-tag {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--jade) 14%, transparent);
  color: var(--jade);
  font-size: 11px;
}
.story-card__options {
  display: grid;
  gap: 8px;
}
.story-card__option {
  display: grid;
  justify-items: start;
  gap: 2px;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border-radius: var(--radius-soft);
  text-align: left;
  white-space: normal;
}
.story-card__option span {
  color: var(--muted);
  font-size: 12px;
}
.story-card__option.is-primary {
  border-color: color-mix(in srgb, var(--gold) 55%, var(--edge));
}
.story-card__option.is-danger {
  border-color: color-mix(in srgb, var(--cinnabar, #a33) 45%, var(--edge));
}
.story-card__note {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
.story-card__result {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--gold) 36%, var(--edge-faint));
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--gold) 7%, var(--panel-surface));
}
.story-card__result b {
  color: var(--strong);
  font-size: 13px;
  letter-spacing: 1px;
}
.story-card__result p {
  margin: 0;
  color: var(--ink);
  font-size: 13px;
  line-height: 1.7;
}
.story-card__deltas {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 12px;
}
.story-card__deltas strong {
  margin-left: 4px;
  color: var(--strong);
}
.story-card__side {
  display: grid;
  gap: 10px;
  align-content: start;
}
.story-card__side-block {
  display: grid;
  gap: 6px;
  padding: 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 55%, transparent);
}
.story-card__side-block h4 {
  margin: 0;
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 1px;
}
.story-card__actor-list {
  display: grid;
  gap: 6px;
}
.story-card__actor {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 4px 6px;
  border: 1px solid transparent;
  border-radius: var(--radius-soft);
  background: transparent;
  text-align: left;
}
button.story-card__actor {
  cursor: pointer;
}
.story-card__actor.is-active {
  border-color: color-mix(in srgb, var(--gold) 55%, transparent);
  background: color-mix(in srgb, var(--gold) 8%, transparent);
}
.story-card__actor.is-dead {
  opacity: 0.66;
}
.story-card__actor-art {
  flex: none;
  width: 32px;
  height: 32px;
  overflow: hidden;
  border-radius: 50%;
}
.story-card__actor-art :deep(.plan-b-art) {
  width: 32px;
  height: 32px;
}
.story-card__actor-copy {
  display: grid;
  min-width: 0;
}
.story-card__actor-copy b {
  color: var(--strong);
  font-size: 12.5px;
  font-weight: 500;
}
.story-card__actor-copy small {
  color: var(--muted);
  font-size: 11px;
}
.story-card__actor-pop {
  padding: 8px;
  border: 1px dashed var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  font-size: 11.5px;
  line-height: 1.6;
}
.story-card__actor-pop b {
  color: var(--strong);
}
.story-card__actor-pop ul {
  margin: 4px 0 0;
  padding-left: 16px;
  color: var(--ink);
}
.story-card__actor-pop p {
  margin: 4px 0 0;
  color: var(--muted);
}

/* 桌面宽幅舞台（1280px+）：主区画框 + 正文选项，侧栏挂人物与灵兽。 */
@media (min-width: 1280px) {
  .story-card.is-wide {
    max-width: 1080px;
    padding: 20px 22px;
  }
  .story-card.is-wide .story-card__body {
    grid-template-columns: minmax(0, 1fr) 236px;
    align-items: start;
  }
  .story-card.is-wide .story-card__frame {
    max-height: 520px;
  }
}

/* 移动端 390px 冒烟基线：可读不崩（侧栏落到正文下方）。 */
@media (max-width: 640px) {
  .story-card {
    padding: 12px;
  }
  .story-card__title {
    font-size: 18px;
    letter-spacing: 2px;
  }
  .story-card__prose {
    font-size: 13px;
  }
}
@media (pointer: coarse) {
  .story-card__option,
  button.story-card__actor {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .story-card,
  .story-card .btn {
    animation: none;
    transition: none;
  }
}
</style>
