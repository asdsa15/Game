<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  ledgerEntriesForActor,
  readOnlyClues,
  sectMeetView,
  timedEventInfo,
  timedStoryClues,
  toLegacyView,
  WORLD_ACTIONS,
} from '@wendao/core';
import { useGame } from '../stores/game';
import { sceneKey } from '../scene-assets';
import SceneImage from './SceneImage.vue';
import StoryCard from './story/StoryCard.vue';
import {
  calendarTextOf,
  deltaEntries,
  timedShotArtKey,
  timedShotStage,
  type StoryCardModel,
  type StoryOption,
} from './story/story-card';

const eventCues = ['故人生辰', '宗门大比', '遗迹开启', '旧仇约期', '疫病济世'] as const;

const game = useGame();
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const event = computed(() => timedEventInfo(legacy.value, CONTENT));
const stats = computed(() =>
  legacy.value.stats && typeof legacy.value.stats === 'object'
    ? (legacy.value.stats as Record<string, unknown>)
    : {},
);
const stones = computed(() => Number(legacy.value.stones ?? 0));

const ACTION_OF: Record<string, string> = {
  go: 'do_tmgo',
  rush: 'do_tmrush',
  fate: 'do_tmfate',
  skip: 'do_tmskip',
  manual: 'do_sectmeet_enter',
  beast: 'do_tmbeast',
};

function run(name: string): void {
  if (game.phase !== 'play' || !(WORLD_ACTIONS as readonly string[]).includes(name)) return;
  game.dispatch('world-action', { name, args: [] });
}

function onSelect(optionId: string): void {
  const action = ACTION_OF[optionId];
  if (action) run(action);
}

/* ---------- B3 结算态：活动消失后由 lastStoryOutcome 构造只读结果卡（收起仅清本地已读态） ---------- */
const dismissedOutcome = ref('');
const outcome = computed(() => {
  const raw = legacy.value.lastStoryOutcome;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  if (typeof row.id !== 'string' || typeof row.text !== 'string') return null;
  return row;
});
const outcomeKey = computed(() =>
  outcome.value
    ? `${String(outcome.value.id)}:${String(outcome.value.branchId ?? '')}:${String(outcome.value.turn ?? '')}`
    : '',
);
const resultModel = computed<StoryCardModel | null>(() => {
  const row = outcome.value;
  if (event.value || !row) return null;
  if (dismissedOutcome.value === outcomeKey.value) return null;
  const rows = Array.isArray(CONTENT.TIMED_STORIES) ? CONTENT.TIMED_STORIES : [];
  const story = rows.find(
    (item) => item && typeof item === 'object' && (item as Record<string, unknown>).id === row.id,
  ) as Record<string, unknown> | undefined;
  const branchId = String(row.branchId ?? 'miss');
  const stage = timedShotStage(branchId);
  const shotKey = timedShotArtKey(story, stage);
  const artKey = sceneKey(shotKey) ?? sceneKey(story?.artKey) ?? 'front_ui_timed';
  const deltas = deltaEntries(row.deltas);
  const meet = row.id === 'sect_meet' ? sectMeetView(legacy.value) : null;
  const options: StoryOption[] = [];
  if (meet && meet.resumableRetry) {
    options.push({
      id: 'sectmeet_retry',
      label: '继续再战',
      effect: '已押 10 石 · 续战原对手',
      tone: 'primary',
      testId: 'sectmeet-result-retry',
    });
    options.push({
      id: 'sectmeet_end',
      label: '弃权收手',
      effect: '按败收尾 · 贡献 +5',
      tone: 'danger',
      testId: 'sectmeet-result-end',
    });
  } else if (meet && meet.canRetry) {
    options.push({
      id: 'sectmeet_retry',
      label: `押 ${meet.retryCost} 石再战`,
      effect: '胜贡献 +25 · 败贡献 +5',
      tone: 'primary',
      disabled: stones.value < meet.retryCost,
      disabledReason:
        stones.value < meet.retryCost ? `灵石不足（需 ${meet.retryCost}）` : undefined,
      testId: 'sectmeet-result-retry',
    });
  }
  options.push({
    id: 'dismiss',
    label: '收起',
    tone: 'ghost',
    testId: 'timed-result-dismiss',
  });
  return {
    id: `timed-result-${String(row.id)}-${branchId}`,
    eyebrow: '时限 · 此事已了',
    title: `${String(story?.name ?? row.id)} · 结果`,
    calendar: calendarTextOf(game.state?.meta),
    artKey,
    prose: String(row.text),
    result: { title: '此事已了', text: String(row.text), deltas },
    options,
    wide: row.id === 'birthday' || row.id === 'ruin_open',
    testId: 'timed-result-card',
  };
});
function onResultSelect(optionId: string): void {
  if (optionId === 'sectmeet_retry') {
    run('do_sectmeet_retry');
    return;
  }
  if (optionId === 'sectmeet_end') {
    run('do_sectmeet_end');
    return;
  }
  if (optionId === 'dismiss') dismissedOutcome.value = outcomeKey.value;
}

const storyModel = computed<StoryCardModel | null>(() => {
  const info = event.value;
  if (!info) return null;
  const clues = timedStoryClues(legacy.value, CONTENT).map((clue) => ({
    source: clue.source,
    text: clue.text,
  }));
  if (Number(stats.value.sense ?? 0) >= 13 && info.secret) {
    clues.push({ source: 'sense', text: info.secret });
  }
  if (Number(stats.value.insight ?? 0) >= 13 && info.insightHint) {
    clues.push({ source: 'insight', text: info.insightHint });
  }
  // C2 全域只读线索：灵兽 / 体质 / 道伤 / 道统 / 拍行 / 季节（纯展示，零 RNG）。
  for (const clue of readOnlyClues(legacy.value, CONTENT)) {
    if (!clues.some((item) => item.text === clue.text)) clues.push(clue);
  }
  const branch = (kind: string) => info.branches?.find((item) => item.kind === kind);
  const meet = info.id === 'sect_meet' ? sectMeetView(legacy.value) : null;
  const options: StoryOption[] = [];
  options.push({
    id: 'go',
    label: branch('go')?.label ?? '赴约',
    effect: branch('go')?.hint ?? `占一旬${info.cost ? ` · ${info.cost} 石` : ''}`,
    tone: 'primary',
    disabled: stones.value < info.cost,
    disabledReason: stones.value < info.cost ? `灵石不足（需 ${info.cost}）` : undefined,
  });
  const manualBranch = branch('manual');
  if (manualBranch) {
    options.push({
      id: 'manual',
      label: meet?.resumableFirst ? '继续比试' : (manualBranch.label ?? '亲自上场'),
      effect: meet?.resumableFirst ? '原对手续战 · 不重复扣费' : (manualBranch.hint ?? '演武隔离'),
      tone: 'primary',
      testId: 'timed-option-manual',
    });
  }
  if (info.canRush) {
    options.push({
      id: 'rush',
      label: branch('rush')?.label ?? '连夜赶路',
      effect: `不占旬 · 气血 −8${info.cost ? ` · ${info.cost} 石` : ''}`,
      disabled: stones.value < info.cost,
      disabledReason: stones.value < info.cost ? `灵石不足（需 ${info.cost}）` : undefined,
    });
  }
  if (info.canFate) {
    options.push({
      id: 'fate',
      label: info.fateLabel ?? branch('fate')?.label ?? '以仙缘行事',
      effect: `占一旬${info.fateCost ? ` · ${info.fateCost} 石` : ''} · ${info.fateNote ?? ''}`,
      disabled: stones.value < (info.fateCost ?? 0),
      disabledReason:
        stones.value < (info.fateCost ?? 0) ? `灵石不足（需 ${info.fateCost}）` : undefined,
    });
  }
  const beastBranch = branch('beast');
  if (info.canBeast && beastBranch) {
    options.push({
      id: 'beast',
      label: info.beastLabel ?? beastBranch.label ?? '遣灵兽探路',
      effect: `占一旬 · 随行「${info.beastName ?? '灵兽'}」先行探查`,
      testId: 'timed-option-beast',
    });
  }
  options.push({
    id: 'skip',
    label: branch('skip')?.label ?? '不去',
    tone: 'danger',
  });

  const actors = info.actorId
    ? [
        {
          id: info.actorId,
          name: info.actorName ?? info.actorId,
          note: '邀约之人',
          entries: ledgerEntriesForActor(legacy.value, info.actorId).map((entry) => ({
            year: entry.year,
            month: entry.month,
            summary: entry.summary,
          })),
        },
      ]
    : [];
  const barn = Array.isArray(legacy.value.barn) ? legacy.value.barn : [];
  const rawBeast = barn[Math.trunc(Number(legacy.value.warBeast ?? 0))] as
    Record<string, unknown> | undefined;
  const beasts = rawBeast
    ? [
        {
          id: String(rawBeast.id ?? ''),
          name: String(rawBeast.name ?? rawBeast.id ?? '随行灵兽'),
          note: '随行在侧',
        },
      ]
    : [];

  const introArt = timedShotArtKey(info, 'intro');
  const targetName = info.actorName ?? info.actorId ?? '故人';
  const costText = info.cost > 0 ? `${info.cost} 石` : '不耗灵石';
  return {
    id: `timed-${info.id}`,
    eyebrow: '时限 · 有约在即',
    title: info.name,
    calendar: calendarTextOf(game.state?.meta),
    summary: `截止：${info.deadline ?? '本月之内'} · 对象：${targetName} · 代价：${costText}`,
    artKey: sceneKey(introArt) ?? sceneKey(info.artKey) ?? 'front_ui_timed',
    prose: info.description,
    clues,
    options,
    note: info.missNote,
    actors,
    beasts,
    wide: info.id === 'birthday' || info.id === 'ruin_open',
    testId: 'timed-story-card',
  };
});
</script>

<template>
  <section
    v-if="event && storyModel"
    class="timed-panel timed-panel--card"
    aria-label="时限事件面板"
  >
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>
    <StoryCard :model="storyModel" :can-act="game.phase === 'play'" @select="onSelect" />
  </section>

  <section v-else-if="resultModel" class="timed-panel timed-panel--card" aria-label="时限事件面板">
    <StoryCard :model="resultModel" :can-act="true" @select="onResultSelect" />
  </section>

  <section v-else class="timed-panel play-split" aria-label="时限事件面板">
    <aside class="play-split-stage tm-stage">
      <SceneImage
        asset-key="front_ui_timed"
        alt="时限事件"
        class="play-stage-bg tm-stage-bg"
        eager
      />
      <div class="play-stage-scrim tm-stage-scrim" aria-hidden="true"></div>
      <div class="play-stage-top">
        <span class="play-frosted tm-stage-pill">暂无急事</span>
      </div>
      <div class="play-stage-bottom tm-stage-foot">
        <h2>时限 · 有约在即</h2>
        <p>故人生辰、宗门大比、遗迹开启、旧仇约期与疫病济世，各有月份与条件。</p>
      </div>
    </aside>

    <div class="play-split-pane">
      <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

      <section class="play-card tm-calm">
        <div class="play-kicker">
          <h3>当月无约</h3>
          <span class="wd-badge ink">时序平稳</span>
        </div>
        <div class="tm-empty-copy">
          <b>眼下无事催逼</b>
          <p>且按自己的步调修行。</p>
        </div>
        <div class="tm-cue-block">
          <span class="tm-cue-label">月令约期</span>
          <ul class="tm-cue-grid">
            <li v-for="cue in eventCues" :key="cue" class="tm-cue-pill">{{ cue }}</li>
          </ul>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.timed-panel {
  min-width: 0;
}
.timed-panel--card {
  display: grid;
  gap: 10px;
  padding: 6px 0 18px;
}
.tm-stage {
  min-height: 220px;
}
.tm-stage-bg {
  border: 0;
  border-radius: 0;
}
.tm-stage-scrim {
  background: linear-gradient(
    180deg,
    rgba(16, 20, 18, 0.42) 0%,
    rgba(16, 20, 18, 0.08) 38%,
    rgba(16, 20, 18, 0.24) 58%,
    rgba(16, 20, 18, 0.84) 100%
  );
}
.tm-stage-pill {
  padding: 3px 10px;
  font-weight: 500;
}
.tm-stage-foot {
  display: grid;
  gap: 6px;
  padding: 14px;
  color: #fff6e6;
}
.tm-stage-foot h2 {
  margin: 0;
  color: #fff6e6;
  font-family: var(--font-title);
  font-size: 22px;
  font-weight: 500;
  letter-spacing: 3px;
}
.tm-stage-foot p {
  margin: 0;
  color: rgba(255, 246, 230, 0.84);
  font-size: 12px;
  line-height: 1.55;
}
.tm-calm {
  display: grid;
  gap: 10px;
}
.tm-empty-copy {
  padding: 12px 14px;
  border: 1px dashed var(--edge);
  border-radius: var(--radius-soft);
  background: var(--paper2);
}
.tm-empty-copy b {
  display: block;
  color: var(--strong);
  font-size: 14px;
  letter-spacing: 1px;
}
.tm-empty-copy p {
  margin: 3px 0 0;
  color: var(--muted);
  font-size: 12px;
}
.tm-cue-block {
  display: grid;
  gap: 6px;
}
.tm-cue-label {
  color: var(--muted);
  font-size: 11px;
  letter-spacing: 1px;
}
.tm-cue-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.tm-cue-pill {
  padding: 6px 10px;
  border: 1px solid var(--edge-faint);
  border-radius: 999px;
  background: var(--paper2);
  color: var(--ink);
  font-size: 12px;
  text-align: center;
}
@media (prefers-reduced-motion: reduce) {
  .timed-panel,
  .timed-panel .btn {
    animation: none;
    transition: none;
  }
}
</style>
