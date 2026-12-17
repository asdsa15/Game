<script setup lang="ts">
/** 书信往来（F3）：只读信箱 + 真实回信动作；读信不推进时间，回信走既有材料/好感结算。 */
import { computed } from 'vue';
import { readLetterBox, toLegacyView } from '@wendao/core';
import { useGame } from '../stores/game';

const game = useGame();
const box = computed(() =>
  game.state ? readLetterBox(toLegacyView(game.state)) : { version: 1, letters: [] },
);
const letters = computed(() => [...box.value.letters].sort((a, b) => b.sentTurn - a.sentTurn));
const unread = computed(
  () => box.value.letters.filter((letter) => letter.status === 'unread').length,
);
const material = computed(() =>
  game.state
    ? Number((toLegacyView(game.state).bagMat as Record<string, unknown> | undefined)?.buqiCao ?? 0)
    : 0,
);

const STATUS_LABEL: Record<string, string> = {
  transit: '在途',
  unread: '未读',
  read: '已读',
  replied: '已回',
  expired: '遗信',
};
const REPLY_LABEL: Record<string, string> = {
  medicine: '寄药',
  meet: '应约',
  decline: '婉拒',
};

function canAct(): boolean {
  return game.phase === 'play';
}
function read(id: string): void {
  if (!canAct()) return;
  game.dispatch('world-action', { name: 'do_letter_read', args: [id] });
}
function reply(id: string, action: string): void {
  if (!canAct()) return;
  game.dispatch('world-action', { name: 'do_letter_reply', args: [id, action] });
}
</script>

<template>
  <section class="letter-panel" data-testid="letter-panel" aria-label="书信往来">
    <header class="lp-head">
      <div>
        <span class="lp-eyebrow">书信往来</span>
        <b>信箱 {{ letters.length }} 封 · 未读 {{ unread }}</b>
      </div>
      <span class="note">持有补气草 {{ material }} 株</span>
    </header>

    <p v-if="!letters.length" class="lp-empty">暂无来信</p>
    <article
      v-for="letter in letters"
      v-else
      :key="letter.id"
      class="lp-letter"
      :class="`is-${letter.status}`"
      :data-testid="`letter-${letter.id}`"
    >
      <div class="lp-letter-head">
        <b>{{ letter.fromName }}</b>
        <span class="wd-badge ink">{{ STATUS_LABEL[letter.status] ?? letter.status }}</span>
      </div>
      <p class="lp-text">{{ letter.text }}</p>
      <p v-if="letter.reply" class="lp-note note">
        已回：{{ REPLY_LABEL[letter.reply] ?? letter.reply }}
      </p>
      <div v-if="letter.status === 'unread' || letter.status === 'read'" class="lp-actions">
        <button
          v-if="letter.status === 'unread'"
          type="button"
          class="btn ghost sm"
          :data-testid="`letter-read-${letter.id}`"
          @click="read(letter.id)"
        >
          读信
        </button>
        <button
          type="button"
          class="btn sm"
          :disabled="material < 1"
          :data-testid="`letter-reply-${letter.id}-medicine`"
          @click="reply(letter.id, 'medicine')"
        >
          寄药 · 补气草 1
        </button>
        <button
          type="button"
          class="btn ghost sm"
          :data-testid="`letter-reply-${letter.id}-meet`"
          @click="reply(letter.id, 'meet')"
        >
          应约
        </button>
        <button
          type="button"
          class="btn ghost sm"
          :data-testid="`letter-reply-${letter.id}-decline`"
          @click="reply(letter.id, 'decline')"
        >
          婉拒
        </button>
      </div>
    </article>
  </section>
</template>

<style scoped>
.letter-panel {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-card);
  background: var(--panel-surface);
}
.lp-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.lp-head b {
  display: block;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 14px;
  letter-spacing: 1px;
}
.lp-eyebrow {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 1px;
}
.lp-head .note {
  color: var(--muted);
  font-size: 11px;
}
.lp-empty {
  margin: 0;
  padding: 12px;
  border: 1px dashed var(--edge-faint);
  border-radius: var(--radius-soft);
  color: var(--muted);
  font-size: 12.5px;
  text-align: center;
}
.lp-letter {
  display: grid;
  gap: 4px;
  padding: 8px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: color-mix(in srgb, var(--paper2) 55%, transparent);
}
.lp-letter.is-transit {
  opacity: 0.72;
}
.lp-letter.is-expired {
  opacity: 0.58;
}
.lp-letter-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.lp-letter-head b {
  color: var(--strong);
  font-size: 13px;
}
.lp-text {
  margin: 0;
  color: var(--ink);
  font-size: 12.5px;
  line-height: 1.65;
}
.lp-note {
  margin: 0;
  font-size: 11px;
}
.lp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
@media (max-width: 520px) {
  .lp-actions .btn {
    min-height: 40px;
  }
}
</style>
