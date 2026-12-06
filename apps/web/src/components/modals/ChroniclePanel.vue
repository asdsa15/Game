<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { buildChronicle, type ChronicleBook, type ChronicleLine } from '@wendao/core';
import { useGame } from '../../stores/game';

/**
 * 起居注阅读面板：只把 buildChronicle(state) 的纯函数产物排版渲染。
 * 由 ModalHost 的 GameModal 提供外壳（标题/尺寸/仪式型），本组件只负责正文。
 * 不在前端自由生成任何故事文本（叙事禁虚构，AGENTS.md §二.7）。
 */
const game = useGame();

const book = computed<ChronicleBook | null>(() => (game.state ? buildChronicle(game.state) : null));

const CLS_TONE: Record<string, string> = {
  danger: 'chron-cinnabar',
  good: 'chron-gold',
};

function tone(line: ChronicleLine): string {
  return CLS_TONE[line.cls] ?? '';
}

/** 按 template 组装整句；age 为 null 时省略岁数。文案骨架固定，txt 来自 core。 */
function lineText(line: ChronicleLine): string {
  const age = line.age === null ? '' : `${line.age}岁，`;
  if (line.template === 'exclaim') {
    return `${line.year}年，${line.txt}——彼时${line.realm}，尚未知后事。`;
  }
  if (line.template === 'ellipsis') {
    return `${line.year}年。${line.txt}。此后未有记录。`;
  }
  return `${line.year}年，${age}${line.realm}。${line.txt}。`;
}

const copyState = ref<'idle' | 'ok' | 'fail'>('idle');
let copyTimer: number | undefined;
onBeforeUnmount(() => clearTimeout(copyTimer));

async function copyAll(): Promise<void> {
  if (!book.value) return;
  const plain = [
    `《${book.value.title}》`,
    book.value.subtitle,
    '',
    ...book.value.chapters.flatMap((chapter) => [
      chapter.title,
      ...chapter.entries.map(lineText),
      '',
    ]),
  ].join('\n');
  try {
    if (!navigator.clipboard?.writeText) throw new Error('clipboard-unavailable');
    await navigator.clipboard.writeText(plain);
    copyState.value = 'ok';
  } catch {
    copyState.value = 'fail';
  }
  clearTimeout(copyTimer);
  copyTimer = window.setTimeout(() => {
    copyState.value = 'idle';
  }, 2000);
}
</script>

<template>
  <section v-if="book" class="chronicle-panel" aria-label="修仙传记">
    <header class="chronicle-head">
      <span class="modal-eyebrow">{{ book.subtitle }}</span>
      <p class="chronicle-count">采 {{ book.selectedEntries }} / 记 {{ book.totalEntries }} 条</p>
    </header>

    <div v-if="book.chapters.length" class="chronicle-scroll wd-prose">
      <section v-for="chapter in book.chapters" :key="chapter.id" class="chronicle-chapter">
        <h3 class="chronicle-chapter-title">{{ chapter.title }}</h3>
        <ul class="chronicle-lines">
          <li
            v-for="(line, i) in chapter.entries"
            :key="`${chapter.id}-${i}`"
            class="chronicle-line"
            :class="tone(line)"
          >
            <p class="chronicle-text">{{ lineText(line) }}</p>
          </li>
        </ul>
      </section>
    </div>
    <p v-else class="chronicle-empty">此世尚未落笔，行过一事，便记一笔。</p>

    <div class="chronicle-foot">
      <button type="button" class="btn ghost sm" data-testid="chronicle-copy" @click="copyAll">
        {{
          copyState === 'ok' ? '已录副本' : copyState === 'fail' ? '誊录失败，请重试' : '复制全文'
        }}
      </button>
    </div>
  </section>
  <p v-else class="chronicle-empty">尚无此世可述。</p>
</template>

<style scoped>
.chronicle-panel {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}
.chronicle-head {
  text-align: center;
}
.chronicle-count {
  margin: 4px 0 0;
  color: var(--muted);
  font-size: var(--fs-aux);
}
.chronicle-scroll {
  max-height: min(56vh, 520px);
  overflow-y: auto;
  padding-right: 4px;
}
.chronicle-chapter + .chronicle-chapter {
  margin-top: var(--sp-4);
}
/* 章节标题：居中书法风，借 eyebrow 的字距气质。 */
.chronicle-chapter-title {
  margin: 0 0 var(--sp-2);
  padding-bottom: 6px;
  text-align: center;
  letter-spacing: 0.18em;
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--gold, var(--ink));
  border-bottom: 1px solid var(--edge-faint);
}
.chronicle-lines {
  list-style: none;
  margin: 0;
  padding: 0;
}
.chronicle-line + .chronicle-line {
  margin-top: 6px;
}
.chronicle-text {
  margin: 0;
  line-height: 1.85;
  color: var(--ink);
}
.chronicle-line.chron-cinnabar .chronicle-text {
  color: var(--cinnabar);
}
.chronicle-line.chron-gold .chronicle-text {
  color: var(--gold);
}
.chronicle-empty {
  margin: var(--sp-3) 0;
  text-align: center;
  color: var(--muted);
}
.chronicle-foot {
  display: flex;
  justify-content: flex-end;
}
@media (max-width: 390px) {
  .chronicle-scroll {
    max-height: 52vh;
  }
  .chronicle-chapter-title {
    letter-spacing: 0.1em;
  }
}
</style>
