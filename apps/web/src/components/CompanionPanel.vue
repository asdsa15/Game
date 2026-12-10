<script setup lang="ts">
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import { toLegacyView, warBeast, WORLD_ACTIONS } from '@wendao/core';
import { useGame } from '../stores/game';
import {
  beastEvolSceneKey,
  beastSceneKey,
  natalSceneKey,
  type SceneAssetKey,
} from '../scene-assets';
import { NATAL_TIER_LABELS } from '../motion-model';
import { spiritArtKey } from '../plan-b-art';
import LightMotion from './LightMotion.vue';
import PlanBArt from './PlanBArt.vue';
import SceneImage from './SceneImage.vue';

const game = useGame();
const tierMotions = ['natal-tier-1', 'natal-tier-2', 'natal-tier-3', 'natal-tier-4'] as const;
const tab = ref<'benming' | 'beast'>('benming');
const form = ref('sword');
const element = ref('metal');
const name = ref('');
/** B7：祭炼/进阶/修器收进一个流程弹层，弹层内分步选动作再确认。 */
const refineOpen = ref(false);
/** B7：喂养/调教合为「照料」分段；shen 道另有封兽官，保持独立键。 */
const careAction = ref<'feed' | 'train'>('feed');
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(record) : [];
const benming = computed(() => record(legacy.value.benming));
const beasts = computed(() => list(legacy.value.barn));
const war = computed(() => warBeast(legacy.value));
const forms = computed<Record<string, unknown>[]>(
  () =>
    (Array.isArray(CONTENT.NATAL_FORMS) ? CONTENT.NATAL_FORMS : []) as Record<string, unknown>[],
);
const elements = computed<({ id: string } & Record<string, unknown>)[]>(() =>
  Object.entries({ ...record(CONTENT.ELEMENTS), ...record(CONTENT.MUT_ELEMENTS) }).map(
    ([id, value]) => ({ id, ...record(value) }),
  ),
);
const activeForm = computed(
  () =>
    forms.value.find((item) => item.id === benming.value.form) ??
    forms.value.find((item) => item.id === form.value),
);
const currentNatalScene = computed(() => natalSceneKey(benming.value.form));
const previewNatalScene = computed(() => natalSceneKey(form.value));
/** 战兽立绘走 art/scenes 的 front_beast_*（BEAST_STOCK.id）；缺图回退灵虫图。 */
const beastArtKey = (beast: Record<string, unknown>): string | null =>
  spiritArtKey(String(beast.id ?? ''));
const beastScene = (beast: Record<string, unknown>): SceneAssetKey | null =>
  beastSceneKey(beast.id);
/** BEAST_GROWTH 同时承载六类定位（kind:class）与进化行（kind:evol），这里只取定位行。 */
const beastGrowth = computed<Record<string, unknown>[]>(() =>
  Array.isArray(CONTENT.BEAST_GROWTH) ? (CONTENT.BEAST_GROWTH as Record<string, unknown>[]) : [],
);
const beastClasses = computed<Record<string, unknown>[]>(() =>
  beastGrowth.value.filter((row) => row.kind !== 'evol'),
);
/** W4-4：下一进化的表行（视图只做展示，门槛判定仍由 core 的 do_beastevo 承担）。 */
const beastNextEvol = (beast: Record<string, unknown>): Record<string, unknown> | null => {
  const wantStage = Number(beast.evol ?? 1) + 1;
  if (wantStage > 3) return null;
  return (
    beastGrowth.value.find(
      (row) => row.kind === 'evol' && row.beastId === String(beast.id) && Number(row.stage) === wantStage,
    ) ?? null
  );
};
const beastEvolScene = (beast: Record<string, unknown>): SceneAssetKey | null =>
  beastEvolSceneKey(beast.id, beastNextEvol(beast)?.stage);
/** W6-2 兽阵：24 套（六阵 × 四档），布阵门槛只看兽数与阵位，数值加成由 core 的 beastFormationBonus 计算。 */
const formationRows = computed<Record<string, unknown>[]>(() =>
  Array.isArray(CONTENT.BEAST_FORMATION)
    ? (CONTENT.BEAST_FORMATION as Record<string, unknown>[])
    : [],
);
const currentFormation = computed(() =>
  String(record(record(legacy.value.flags).beastFormation) || ''),
);
const formationRowsNow = computed(() => formationRows.value.filter((row) => beasts.value.length >= Number(row.slots ?? 3)));
const activeClass = computed(() => String(war.value?.cls ?? ''));
const classScene = (row: Record<string, unknown>): SceneAssetKey =>
  String(row.art) as SceneAssetKey;
const hungryMonths = computed(() =>
  Math.max(0, (game.state?.meta.turn ?? 0) - Number(legacy.value.beastFedMonth ?? 0) - 1),
);
const beastHungry = (beast: Record<string, unknown>): boolean =>
  war.value?.name === beast.name && hungryMonths.value >= 1;
const currentTier = computed(() =>
  Math.min(4, Math.max(1, Math.trunc(Number(benming.value.tier ?? 1)))),
);
const canForge = computed(
  () =>
    game.phase === 'play' &&
    Number(legacy.value.xRealm ?? 0) >= 2 &&
    legacy.value.cultivation !== 'shen' &&
    !benming.value.form,
);
/** 本命器路/器质（W4-1）：五形 × 三路共 15 条，淬炼材料按器形。 */
const natalGrowth = computed<Record<string, unknown>[]>(() =>
  Array.isArray(CONTENT.NATAL_GROWTH) ? (CONTENT.NATAL_GROWTH as Record<string, unknown>[]) : [],
);
const pathOptions = computed(() =>
  natalGrowth.value.filter((row) => row.kind === 'path' && row.form === benming.value.form),
);
const activePath = computed(
  () => pathOptions.value.find((row) => row.path === benming.value.path) ?? null,
);
const temperRow = computed(() =>
  natalGrowth.value.find((row) => row.kind === 'temper' && row.form === benming.value.form),
);
const temper = computed(() => Number(benming.value.temper ?? 0));
/** 器域/器劫（W4-1 P1）：合道后开层，感悟满 100 方可渡劫。 */
const domain = computed(() => Number(benming.value.domain ?? 0));
const domainXp = computed(() => Number(benming.value.domainXp ?? 0));
const scar = computed(() => Number(benming.value.scar ?? 0));

function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}
function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
}

/** 祭炼流程里三步各自的可执行态；disabledReason 直接做键上说明。 */
const refineSteps = computed(() => {
  const xp = Number(benming.value.xp ?? 0);
  const dmg = Number(benming.value.dmg ?? 0);
  const tier = Number(benming.value.tier ?? 1);
  return [
    {
      id: 'refine',
      label: '祭炼 · 15 石 · 一旬',
      action: 'do_bmrefine',
      disabledReason: can('do_bmrefine') ? '' : '当前不可祭炼',
    },
    {
      id: 'advance',
      label: '进阶',
      action: 'do_bmadv',
      disabledReason: !can('do_bmadv')
        ? '当前不可进阶'
        : xp < 100
          ? '祭炼未满 100'
          : tier >= 4
            ? '已至四阶圆满'
            : '',
    },
    {
      id: 'repair',
      label: '修器 · 30 石 · 一旬',
      action: 'do_bmrepair',
      disabledReason: !can('do_bmrepair') ? '当前不可修器' : dmg <= 0 ? '器身无损' : '',
    },
  ];
});
const refineChoice = ref('');
const refineStep = computed(
  () => refineSteps.value.find((step) => step.id === refineChoice.value) ?? null,
);
function confirmRefine(): void {
  if (refineStep.value && !refineStep.value.disabledReason) {
    run(refineStep.value.action);
    refineOpen.value = false;
    refineChoice.value = '';
  }
}
</script>

<template>
  <section class="companion-panel" aria-label="本命与灵兽面板">
    <header>
      <h2>伴生 · 本命与灵兽</h2>
      <p>本命终身一件；灵兽以亲密与妖力两轴养成。器损、饥饿与月账都会留下后果。</p>
    </header>
    <nav class="wd-chips cp-tabs" aria-label="伴生分类">
      <button
        type="button"
        class="wd-chip"
        :class="{ on: tab === 'benming' }"
        :aria-pressed="tab === 'benming'"
        @click="tab = 'benming'"
      >
        本命
      </button>
      <button
        type="button"
        class="wd-chip"
        :class="{ on: tab === 'beast' }"
        :aria-pressed="tab === 'beast'"
        @click="tab = 'beast'"
      >
        灵兽
      </button>
    </nav>
    <p v-if="game.error" class="err" role="alert">{{ game.error }}</p>

    <template v-if="tab === 'benming'">
      <template v-if="benming.form">
        <section class="panel cp-card cp-natal-card">
          <span class="acard-art">
            <SceneImage :asset-key="currentNatalScene" eager />
          </span>
          <div class="acard-body">
            <header class="acard-head">
              <strong class="acard-name">{{ benming.name ?? activeForm?.name }}</strong>
              <span class="acard-tiers">
                <span class="wd-badge gold">本命</span>
                <span v-if="Number(benming.tier) >= 2" class="wd-badge jade">温养</span>
              </span>
            </header>
            <dl class="statgrid statgrid--4 cp-facts">
              <div class="statgrid-cell">
                <dt>器形</dt>
                <dd>{{ activeForm?.name ?? benming.form }}</dd>
              </div>
              <div class="statgrid-cell">
                <dt>主五行</dt>
                <dd>{{ elements.find((item) => item.id === benming.el)?.name ?? benming.el }}</dd>
              </div>
              <div class="statgrid-cell">
                <dt>祭炼</dt>
                <dd>{{ benming.xp ?? 0 }} / 100</dd>
              </div>
              <div class="statgrid-cell">
                <dt>器损</dt>
                <dd>{{ benming.dmg ?? 0 }} / 80</dd>
              </div>
              <div class="statgrid-cell">
                <dt>器质</dt>
                <dd>{{ temper }} / 100</dd>
              </div>
              <div class="statgrid-cell">
                <dt>器路</dt>
                <dd>{{ activePath?.name ?? '未择路' }}</dd>
              </div>
            </dl>
            <p class="acard-passive">
              认主被动：{{ activeForm?.passive ?? '器形相随' }}
              <span v-if="Number(benming.tier) >= 2" class="acard-skill">
                · 法技 {{ activeForm?.skill }}（灵力 {{ activeForm?.skillCost }} · 器损 +6）
              </span>
            </p>
            <p v-if="activePath" class="acard-passive">
              器路 · {{ activePath.name }}：{{ activePath.passive }}（法技 {{ activePath.skill }}）
            </p>
            <div
              v-else-if="Number(benming.tier) >= 2 && pathOptions.length"
              class="cp-path"
              role="group"
              aria-label="择器路"
            >
              <p class="note">通灵择路，终身不改：</p>
              <button
                v-for="row in pathOptions"
                :key="String(row.id)"
                type="button"
                class="btn ghost sm"
                :data-testid="`benming-path-${String(row.path)}`"
                :title="String(row.passive)"
                :disabled="!can('do_bmpath')"
                @click="run('do_bmpath', [row.path])"
              >
                {{ row.name }} · {{ row.skill }}
              </button>
            </div>
            <div class="acard-actions">
              <button type="button" class="btn sm" @click="refineOpen = true">祭炼</button>
              <button
                type="button"
                class="btn ghost sm"
                data-testid="benming-temper"
                :disabled="!can('do_bmtemper') || temper >= 100"
                :title="
                  temper >= 100
                    ? '器质已满'
                    : temperRow
                      ? `需 ${String(temperRow.itemId)} × ${String(temperRow.count)}`
                      : '此器形暂无淬炼法'
                "
                @click="run('do_bmtemper')"
              >
                淬炼器质
              </button>
              <button
                v-if="Number(benming.tier) >= 4"
                type="button"
                class="btn ghost sm"
                data-testid="benming-trial"
                :disabled="!can('do_bmtrial')"
                @click="run('do_bmtrial')"
              >
                器劫预兆
              </button>
              <button
                v-if="Number(benming.tier) >= 4"
                type="button"
                class="btn ghost sm"
                data-testid="benming-domain"
                :disabled="!can('do_bmdomain') || domain >= 3 || domainXp < 100"
                :title="
                  domain >= 3
                    ? '器域已满'
                    : domainXp < 100
                      ? `器域感悟 ${domainXp}/100`
                      : `裂纹 ${scar} 道，渡劫成算随器质升`
                "
                @click="run('do_bmdomain')"
              >
                开器域
              </button>
              <span v-if="Number(benming.tier) >= 4" class="note">
                器域 {{ domain }}/3 · 感悟 {{ domainXp }}/100 · 裂纹 {{ scar }}
              </span>
              <span class="inline-field">
                <input
                  :value="benming.name"
                  maxlength="12"
                  aria-label="正名"
                  @keydown.enter="run('do_bmname', [($event.target as HTMLInputElement).value])"
                />
                <button
                  type="button"
                  class="btn ghost xs"
                  @click="run('do_bmname', [($event.target as HTMLInputElement).value])"
                >
                  改
                </button>
              </span>
            </div>
            <div v-if="refineOpen" class="cp-refine" role="group" aria-label="祭炼流程">
              <div class="cp-refine-steps">
                <button
                  v-for="step in refineSteps"
                  :key="step.id"
                  type="button"
                  class="btn ghost sm"
                  :class="{ on: refineChoice === step.id }"
                  :disabled="!!step.disabledReason"
                  :title="step.disabledReason || undefined"
                  :aria-pressed="refineChoice === step.id"
                  @click="refineChoice = step.id"
                >
                  {{ step.label }}
                </button>
              </div>
              <p v-if="refineStep" class="note">
                {{ refineStep.disabledReason || '确认后即执行，占一旬。' }}
              </p>
              <div class="cp-refine-run">
                <button
                  type="button"
                  class="btn sm"
                  :disabled="!refineStep?.id || !!refineStep?.disabledReason"
                  @click="confirmRefine"
                >
                  确认{{ refineStep ? ` · ${refineStep.label.split(' · ')[0]}` : '' }}
                </button>
                <button
                  type="button"
                  class="btn ghost sm"
                  @click="
                    refineOpen = false;
                    refineChoice = '';
                  "
                >
                  收起
                </button>
              </div>
            </div>
          </div>
        </section>
        <ol class="stepper" aria-label="本命四阶">
          <li
            v-for="(tier, index) in NATAL_TIER_LABELS"
            :key="tier"
            :class="{
              on: currentTier === index + 1,
              done: currentTier > index + 1,
            }"
          >
            <span class="stepper-dot">
              <LightMotion
                v-if="currentTier === index + 1"
                :key="currentTier"
                :variant="tierMotions[index]"
                class="cp-tier-motion"
              />
              <span v-else>{{ currentTier > index + 1 ? '✓' : index + 1 }}</span>
            </span>
            <span class="stepper-label">{{ tier }}</span>
          </li>
        </ol>
      </template>
      <section v-else class="panel cp-card cp-forge-card">
        <div class="cp-forge-layout">
          <SceneImage :asset-key="previewNatalScene" eager class="cp-forge-art" />
          <div class="cp-forge-copy">
            <h3>{{ canForge ? '补铸本命' : '本命未铸' }}</h3>
            <p v-if="!canForge">首次仙道筑基成功后可铸；神道不铸仙道本命。</p>
            <template v-else>
              <label
                >器形
                <select v-model="form">
                  <option v-for="item in forms" :key="String(item.id)" :value="String(item.id)">
                    {{ item.name }} · {{ item.skill }}
                  </option>
                </select></label
              >
              <label
                >主五行
                <select v-model="element">
                  <option v-for="item in elements" :key="item.id" :value="item.id">
                    {{ item.name }}
                  </option>
                </select></label
              >
              <label
                >器名 <input v-model="name" maxlength="12" placeholder="留空则按器形与五行命名"
              /></label>
              <p>{{ forms.find((item) => item.id === form)?.passive }}</p>
              <button
                type="button"
                class="btn"
                data-testid="benming-confirm"
                :disabled="!can('do_bmforge')"
                @click="run('do_bmforge', [form, element, name])"
              >
                就此铸成
              </button>
            </template>
          </div>
        </div>
      </section>
    </template>

    <template v-else>
      <div v-if="beasts.length" class="cp-beast-grid">
        <article
          v-for="(beast, index) in beasts"
          :key="index"
          class="acard cp-beast-card"
          :class="{ on: war?.name === beast.name }"
        >
          <span class="acard-art">
            <SceneImage
              v-if="beastScene(beast)"
              class="cp-beast-art"
              :asset-key="beastScene(beast)!"
              :alt="String(beast.name ?? '灵兽')"
            />
            <PlanBArt v-else :art-key="beastArtKey(beast)" :label="String(beast.name ?? '灵兽')" />
          </span>
          <div class="acard-body">
            <header class="acard-head">
              <strong class="acard-name">{{ beast.name }}</strong>
              <span class="acard-tiers">
                <span v-if="war?.name === beast.name" class="wd-badge jade">主战</span>
                <span :class="beastHungry(beast) ? 'wd-badge cinnabar' : 'wd-badge jade'">
                  {{ beastHungry(beast) ? '饥饿' : '温养' }}
                </span>
                <span v-if="beast.evol" class="wd-badge">第 {{ beast.evol }} 阶</span>
              </span>
            </header>
            <dl class="statgrid statgrid--4 cp-facts">
              <div class="statgrid-cell">
                <dt>亲密</dt>
                <dd>{{ beast.bond }}</dd>
              </div>
              <div class="statgrid-cell">
                <dt>主五行</dt>
                <dd>{{ elements.find((item) => item.id === beast.el)?.name ?? beast.el }}</dd>
              </div>
            </dl>
            <p v-if="beastNextEvol(beast)" class="note">
              下一形态：{{ beastNextEvol(beast)?.name }} · 亲密
              {{ beastNextEvol(beast)?.bond }} · 灵石 {{ beastNextEvol(beast)?.stones }}
            </p>
            <SceneImage
              v-if="beastEvolScene(beast)"
              class="cp-beast-art"
              :asset-key="beastEvolScene(beast)!"
              alt=""
            />
            <div class="acard-actions">
              <button
                v-if="war?.name !== beast.name"
                type="button"
                class="btn ghost sm cp-beast-action"
                :disabled="!can('do_beastwar')"
                @click="run('do_beastwar', [index])"
              >
                设为主战
              </button>
              <button
                type="button"
                class="btn ghost sm cp-beast-action"
                :disabled="!can('do_beastexplore') || war?.name !== beast.name"
                title="带主战兽出山一旬，亲密 +"
                @click="run('do_beastexplore')"
              >
                带兽探索
              </button>
              <button
                type="button"
                class="btn ghost sm cp-beast-action"
                :disabled="!can('do_beastgroom') || war?.name !== beast.name"
                title="每满 100 点梳养，妖力 +2%"
                @click="run('do_beastgroom')"
              >
                梳养 · {{ beast.groomXp ?? 0 }}/100
              </button>
              <button
                type="button"
                class="btn ghost sm cp-beast-action"
                :disabled="!can('do_beastevo') || war?.name !== beast.name || !beastNextEvol(beast)"
                @click="run('do_beastevo')"
              >
                显化进化
              </button>
            </div>
          </div>
        </article>
      </div>
      <div v-if="!beasts.length" class="empty cp-empty">
        <b>尚无伴生</b>
        <p>秘境、坊市与炉中皆可结缘。</p>
      </div>
      <section v-if="beasts.length" class="panel cp-card">
        <h3>兽阵</h3>
        <p class="note">
          阵位 {{ beasts.length }} / 3 · 当前
          {{ formationRows.find((row) => row.id === currentFormation)?.name ?? '未布阵' }}
        </p>
        <div class="cp-beast-grid">
          <article
            v-for="row in formationRowsNow"
            :key="String(row.id)"
            class="acard cp-beast-card"
            :class="{ on: String(row.id) === currentFormation }"
          >
            <div class="acard-body">
              <header class="acard-head">
                <strong class="acard-name">{{ row.name }}</strong>
                <span class="acard-tiers">
                  <span v-if="String(row.id) === currentFormation" class="wd-badge jade">已布</span>
                  <span class="wd-badge">战力 +{{ Math.round(Number(record(row.bonus).power ?? 0) * 100) }}%</span>
                </span>
              </header>
              <p class="note">{{ row.desc }}</p>
              <div class="acard-actions">
                <button
                  type="button"
                  class="btn ghost sm cp-beast-action"
                  :disabled="!can('do_beastformation') || String(row.id) === currentFormation"
                  @click="run('do_beastformation', [String(row.id)])"
                >
                  布此阵
                </button>
              </div>
            </div>
          </article>
        </div>
        <button
          v-if="currentFormation"
          type="button"
          class="btn ghost sm cp-beast-action"
          :disabled="!can('do_beastformation')"
          @click="run('do_beastformation', [''])"
        >
          散阵
        </button>
      </section>
      <section v-if="beasts.length" class="panel cp-card">
        <h3>灵兽定位</h3>
        <p class="note">
          主战：{{ war?.name ?? '无' }} · 当前定位：
          {{ beastClasses.find((row) => row.id === activeClass)?.name ?? '未定' }}
        </p>
        <div class="cp-class-grid">
          <button
            v-for="row in beastClasses"
            :key="String(row.id)"
            type="button"
            class="cp-class-card"
            :class="{ on: activeClass === String(row.id) }"
            :disabled="!can('do_beastclass')"
            @click="run('do_beastclass', [String(row.id)])"
          >
            <SceneImage :asset-key="classScene(row)" alt="" />
            <b>{{ row.name }}</b>
            <small>{{ row.effect }}</small>
          </button>
        </div>
      </section>
      <section class="panel cp-card">
        <h3>温养</h3>
        <p>
          主战：{{ war?.name ?? '无' }} · 妖力 ×{{ legacy.beastPower ?? 1 }} · 饱腹记账
          {{ legacy.beastFedMonth ?? 0 }}
        </p>
        <div class="cp-actions">
          <button
            type="button"
            class="btn sm"
            :disabled="
              !can(careAction === 'feed' ? 'do_beastfeed' : 'do_beasttrain') || !beasts.length
            "
            @click="run(careAction === 'feed' ? 'do_beastfeed' : 'do_beasttrain')"
          >
            照料 · {{ careAction === 'feed' ? '喂养 120 石，亲密 +6' : '调教一旬，妖力 +6%' }}
          </button>
          <button
            v-if="legacy.cultivation === 'shen'"
            type="button"
            class="btn ghost sm"
            :disabled="!can('do_beastofficer') || !beasts.length"
            @click="run('do_beastofficer')"
          >
            封兽官 · 香火 30
          </button>
        </div>
        <div class="cp-care" role="radiogroup" aria-label="照料方式">
          <button
            type="button"
            class="btn ghost sm"
            :class="{ on: careAction === 'feed' }"
            role="radio"
            :aria-checked="careAction === 'feed'"
            @click="careAction = 'feed'"
          >
            喂养
          </button>
          <button
            type="button"
            class="btn ghost sm"
            :class="{ on: careAction === 'train' }"
            role="radio"
            :aria-checked="careAction === 'train'"
            @click="careAction = 'train'"
          >
            调教
          </button>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.companion-panel {
  min-width: 0;
}
.companion-panel h2,
.companion-panel h3 {
  margin: 0;
}
.cp-tabs,
.cp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0;
}
.cp-card {
  margin-top: 12px;
  padding: 12px;
  /* C3：单卡不拉成通栏strip，纸底上居左密卡。 */
  max-width: 860px;
}
.cp-natal-card {
  /* C3 ArtifactCard：art 96 左置 + body 密排，整卡 ≤180px。 */
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.acard-art {
  display: block;
  width: 96px;
  height: 96px;
  border-radius: var(--radius-soft);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--gold) 32%, var(--edge));
}
.acard-art :deep(.scene-image) {
  width: 100%;
  height: 100%;
}
.acard-body {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.acard-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.acard-name {
  font-family: var(--font-title);
  font-size: 17px;
  color: var(--strong);
}
.acard-tiers {
  display: inline-flex;
  gap: 4px;
}
/* C2 StatGrid（4 列）：器形/主五行/祭炼/器损 密排一行。 */
.statgrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.statgrid--4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.statgrid-cell {
  display: grid;
  gap: 2px;
  padding: 6px 9px;
  border: 1px solid color-mix(in srgb, var(--jade) 26%, var(--edge-faint));
  border-radius: 6px;
  background: color-mix(in srgb, var(--jade) 7%, var(--panel-surface));
}
.statgrid-cell dt {
  color: var(--muted);
  font-size: 12px;
}
.statgrid-cell dd {
  margin: 0;
  color: var(--jade-deep);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.acard-passive,
.acard-skill {
  margin: 0;
  color: var(--ink);
  font-size: 13px;
}
.acard-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
/* C5 InlineField：行内输入 ≤320，input 160 + btn.xs。 */
.inline-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 320px;
}
.inline-field input {
  width: 160px;
  min-height: 30px;
}
label {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
}
select,
input {
  min-width: 0;
  max-width: 100%;
}
.cp-forge-layout {
  display: grid;
  /* C3：美术 96px 左置，其余信息密排右侧，整卡不再 1355×206 白盒。 */
  grid-template-columns: 96px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}
.cp-forge-copy {
  min-width: 0;
  /* C3：信息密排——表单字段两列成对，被动/步进跨满行，右侧不留空。 */
  display: grid;
  gap: 8px;
  align-content: start;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.cp-forge-copy label {
  margin: 0;
  flex-wrap: wrap;
}
.cp-forge-copy .cp-actions {
  grid-column: 1 / -1;
}
.cp-forge-art {
  width: 100%;
}
.cp-forge-copy input {
  /* G4：行内输入 ≤200px，不再通栏输入条。 */
  flex: 0 1 160px;
  max-width: 200px;
}
.cp-forge-copy select {
  width: auto;
  max-width: 200px;
}
/* C4 StepperPills：连体胶囊段，非全宽散点连线。 */
.stepper {
  display: inline-grid;
  grid-auto-flow: column;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--edge);
  border-radius: 999px;
  overflow: hidden;
  max-width: 420px;
}
.stepper li {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 14px;
  font-size: 12px;
  color: var(--muted);
  border-left: 1px solid var(--edge);
}
.stepper li:first-child {
  border-left: 0;
}
.stepper li.done {
  background: var(--jade);
  color: var(--paper);
}
.stepper li.on {
  color: var(--strong);
  box-shadow: inset 0 0 0 1px var(--gold);
}
.stepper-dot {
  display: inline-grid;
  place-items: center;
  width: 16px;
  height: 16px;
}
.stepper-label {
  white-space: nowrap;
}
.cp-tier-motion {
  --motion-size: 16px;
}
.cp-beast-grid {
  margin-top: 12px;
}
.cp-class-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}
.cp-class-card {
  display: grid;
  gap: 4px;
  padding: 6px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  color: var(--strong);
  text-align: left;
  cursor: pointer;
}
.cp-class-card.on {
  border-color: var(--jade);
  box-shadow: inset 0 -2px 0 var(--jade);
}
.cp-class-card:disabled {
  opacity: 0.55;
  cursor: default;
}
.cp-class-card :deep(img) {
  border-radius: 4px;
}
.cp-class-card b {
  font-family: var(--font-title);
  font-size: 15px;
  letter-spacing: 1px;
}
.cp-class-card small {
  color: var(--muted);
  font-size: 11px;
  line-height: 1.4;
}
.cp-beast-art {
  width: 100%;
  aspect-ratio: 1;
  border-radius: var(--radius-soft);
}
.cp-beast-art :deep(.scene-image__fallback) {
  display: none;
}
.cp-beast-action {
  width: 100%;
  margin-top: auto;
}
.cp-empty {
  margin-top: 12px;
}
/* B7：祭炼流程与照料分段的内嵌样式。 */
.cp-refine {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}
.cp-refine-steps,
.cp-refine-run,
.cp-care {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.cp-refine-run {
  margin-top: 8px;
}
.cp-refine .note {
  margin: 6px 0 0;
}
.cp-refine-steps .btn.on,
.cp-care .btn.on {
  border-color: var(--gold);
  color: var(--strong);
  background: color-mix(in srgb, var(--gold) 10%, var(--panel-surface));
}
@media (max-width: 560px) {
  .cp-forge-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .cp-forge-art {
    max-width: 230px;
    margin-inline: auto;
  }
}
</style>
