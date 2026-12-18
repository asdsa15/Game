<script setup lang="ts">
/**
 * 主循环界面外壳（Arch-1 · A3-1）。
 *
 * 拆分后的职责边界：
 * - 模型：`usePlayModel()`（读档派生、结局上报、页签选择、滚动复位，只建一份）
 * - 页签：`TabHost`（唯一的页签 → 组件映射点）
 * - 本文件：创角/垂死/结局三个整页分支 + 顶栏 + 三栏装配 + 弹窗宿主
 * 样式见 play/play-view.css（scoped，未拆分到子组件，因为壳与页签共用同一套栅格）。
 */
import { h, defineAsyncComponent, type Component } from 'vue';
import { usePlayModel } from './play/usePlayModel';
import { providePlayModel } from './play/play-context';
import { useGameMotion } from '../useGameMotion';
import { subNavTestId } from '../play-tabs';
import GameModal from '../components/modals/GameModal.vue';
import ModalHost from '../components/modals/ModalHost.vue';
import GameMotionLayer from '../components/GameMotionLayer.vue';
import MainNav from '../components/ui/MainNav.vue';
import GoalBar from '../components/ui/GoalBar.vue';
import EndingCard from './play/EndingCard.vue';
import SideRail from './play/SideRail.vue';
import PromptBody from './play/PromptBody.vue';
import DyingCard from './play/DyingCard.vue';
import GameTopBar from './play/GameTopBar.vue';
import CreatePhase from './play/CreatePhase.vue';
import TabHost from './play/TabHost.vue';

const AsyncPanelLoading = {
  render: () => h('div', { class: 'async-panel-state', role: 'status' }, '卷宗展开中…'),
};
const AsyncPanelError = {
  setup: () => () =>
    h('div', { class: 'async-panel-state is-error', role: 'alert' }, [
      h('p', '此处卷宗未能展开，可能是页面资源加载失败。'),
      h(
        'button',
        {
          class: 'btn ghost sm',
          type: 'button',
          onClick: () => window.location.reload(),
        },
        '重新加载',
      ),
    ]),
};
const asyncPanel = <T extends Component>(loader: () => Promise<T>) =>
  defineAsyncComponent({
    loader,
    loadingComponent: AsyncPanelLoading,
    errorComponent: AsyncPanelError,
    delay: 150,
    timeout: 15_000,
  });

const CombatView = asyncPanel(() => import('./CombatView.vue'));

const model = usePlayModel();
providePlayModel(model);

const {
  game,
  modals,
  session,
  mainTab,
  tab,
  currentSubTabs,
  selectMainTab,
  selectTab,
  legacy,
  cultivate,
  realmName,
  hp,
  mp,
  life,
  statusCalendar,
  currentGoal,
  goalCta,
  goalHint,
  canFollowGoal,
  claimableCount,
  followGoal,
  ending,
  endingScene,
  endingText,
  submitMessage,
  submitFailed,
  submitting,
  submitted,
  submitEnding,
  restart,
  onCreated,
  markInheritance,
  promptVariant,
  promptArtKey,
  currentSeason,
  xiuwei,
  railNpcs,
  railRelationLimit,
  railLingqiName,
  railTribName,
  portraitArtKey,
  caveAlert,
  alignmentAxisValue,
  round,
  railOpen,
  toggleRail,
  closeRail,
  railAlert,
  cultivationPath,
} = model;

const { cue: motionCue, dismiss: dismissMotion } = useGameMotion();

/**
 * 读档必须在**子组件挂载之前**完成。
 *
 * 曾经的写法是 `onMounted(() => { if (!game.hasGame) game.loadLocal(); })`，但 CreatePhase
 * 自己的 `onMounted` 会先跑 `game.previewCreation()`（R2 随机投胎要预建候选池），
 * 而 Vue 的子组件 mounted 先于父组件——轮到父组件判断时 `hasGame` 已经被预览翻真，
 * 于是本地存档永远读不进来：老玩家回到 /play 看到的是创角页，7 条 @smoke e2e 全红。
 * 放在 setup 里同步执行，state 在首帧渲染前就位，顺序不再依赖钩子先后。
 */
if (!game.hasGame) game.loadLocal();
</script>

<template>
  <div
    class="play"
    :data-phase="game.phase"
    :class="[
      /* R2：previewCreation 先建 state 算候选池，hasGame 已翻真但创角未完——用 phase 判显示。 */
      { 'is-create': !game.hasGame || game.phase === 'create' },
      /* P4（方案 A §4.3）：karma 强调色偏移——魔道暗朱、正道偏青。 */
      alignmentAxisValue <= -100
        ? 'alignment-mo'
        : alignmentAxisValue >= 100
          ? 'alignment-zheng'
          : '',
    ]"
  >
    <!-- 创角段已拆为独立组件（方向七）：只在创角未完成时存在，进主循环后不再占 bundle。 -->
    <CreatePhase v-if="!game.hasGame || game.phase === 'create'" @submitted="onCreated" />

    <template v-else>
      <DyingCard v-if="game.phase === 'dying'" :death-reason="String(legacy.deathReason ?? '')" />
      <div v-else class="game-shell">
        <GameTopBar
          :name="String(legacy.name || '无名')"
          :realm="realmName"
          :hp="hp"
          :mp="mp"
          :life="life"
          :calendar="statusCalendar"
          :stones="round(legacy.stones)"
          :fame="round(legacy.fame)"
          :user-name="session.user ? String(session.user.nickname || '道籍') : null"
          :saving-error="game.saving === 'error'"
          :local-only="session.localOnly"
          :rail-open="railOpen"
          :rail-alert="railAlert"
          :in-combat="game.phase === 'combat'"
          @toggle-rail="toggleRail"
          @save="modals.open('save')"
        />
        <div class="game-grid">
          <aside class="left-col">
            <MainNav :model-value="mainTab" @update:model-value="selectMainTab" />
          </aside>

          <main class="center-col panel" :class="{ 'layout-compact': tab === 'actions' }">
            <EndingCard
              v-if="game.phase === 'over'"
              :scene="endingScene"
              :ending="ending"
              :death-reason="String(legacy.deathReason ?? '')"
              :poem="endingText"
              :age="cultivate?.age"
              :realm-name="realmName"
              :command-count="game.commands.length"
              :submit-message="submitMessage"
              :submit-failed="submitFailed"
              :submitting="submitting"
              :submitted="submitted"
              :logged-in="Boolean(session.user)"
              @submit="submitEnding"
              @restart="restart"
              @chronicle="modals.open('chronicle')"
              @inherit="markInheritance"
            />
            <template v-else>
              <div v-if="currentSubTabs.length > 1" class="play-topline">
                <nav class="wd-chips subtabs" aria-label="当前分类" data-testid="nav-sub">
                  <button
                    v-for="item in currentSubTabs"
                    :key="item.id"
                    class="wd-chip"
                    :class="{ on: tab === item.id }"
                    :data-testid="subNavTestId(item.id)"
                    :aria-pressed="tab === item.id"
                    type="button"
                    @click="tab = item.id"
                  >
                    {{ item.label }}
                  </button>
                </nav>
              </div>
              <div v-if="game.phase === 'combat'" class="combat-embed">
                <CombatView />
              </div>
              <TabHost v-else />
              <GoalBar
                v-if="game.phase === 'play'"
                class="play-goalbar"
                :text="currentGoal.text"
                :cta="goalCta"
                :hint="goalHint"
                :can-follow="canFollowGoal"
                :claimable="claimableCount"
                @follow="followGoal"
              />
            </template>
          </main>

          <div v-if="railOpen" class="rail-backdrop" aria-hidden="true" @click="closeRail" />
          <SideRail
            :portrait-art-key="portraitArtKey"
            :realm-name="realmName"
            :season="currentSeason"
            :xiuwei="xiuwei"
            :lingqi-name="railLingqiName"
            :fame="round(legacy.fame)"
            :npcs="railNpcs"
            :relation-limit="railRelationLimit"
            :trib-name="railTribName"
            :has-prep="Boolean(cultivate?.prep)"
            :cave-alert="caveAlert"
            :claimable-count="claimableCount"
            :cultivation-path="cultivationPath"
            :drawer-open="railOpen"
            @relations="selectTab('relations')"
            @expansion="selectTab('cave')"
            @close="closeRail"
          />
        </div>
      </div>

      <GameModal
        v-if="game.prompt && game.prompt.promptId !== 'dying'"
        :open="true"
        :title="game.prompt.title"
        test-id="game-prompt"
        size="small"
        :variant="promptVariant"
        :art-key="promptArtKey"
        :closable="game.prompt.promptId !== 'break-result'"
        @close="game.closePrompt"
      >
        <PromptBody />
      </GameModal>
    </template>
    <ModalHost />
    <GameMotionLayer :cue="motionCue" @finished="dismissMotion" />
  </div>
</template>

<style scoped src="./play/play-view.css"></style>
