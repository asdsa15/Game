<script setup lang="ts">
/**
 * 斗法战场（Arch-1 · A3-1）：背景、敌我立牌、战术时钟、距离条与敌方意图时间轴。
 * 只读模型、不发命令——行动全在 CombatCommandRail。
 */
import SceneImage from '../../components/SceneImage.vue';
import PlanBArt from '../../components/PlanBArt.vue';
import FxSprite from '../../components/FxSprite.vue';
import InkIcon from '../../components/InkIcon.vue';
import { useCombatContext } from './combat-context';

const {
  battleArt,
  isPractice,
  bossPhase2,
  buildTactic,
  combatLoadout,
  foe,
  hitCue,
  phaseLabel,
  canAct,
  styleName,
  elementName,
  traitNames,
  playerName,
  playerRankLabel,
  latestVitalCue,
  round,
  num,
  legacy,
  barValue,
  meHpPercent,
  meMpPercent,
  foeHpPercent,
  combatFx,
  deltaText,
  foeArt,
  position,
  distanceSteps,
  distanceNames,
  intentQueue,
  tacticalCounter,
  clockBar,
  dungeonProgress,
} = useCombatContext();
</script>

<template>
  <section class="battlefield" aria-label="仙侠战场">
    <div class="battlefield__backdrop" aria-hidden="true">
      <SceneImage :asset-key="battleArt" eager class="battlefield__art" />
    </div>
    <div v-if="hitCue" :key="`hit-${hitCue.id}`" class="wd-vignette" aria-hidden="true"></div>
    <div class="wd-cutscene" data-cutscene-slot="breakthrough-settlement" aria-hidden="true"></div>

    <header class="combat-header">
      <div class="combat-header__main">
        <span class="eyebrow combat-phase-pill" :class="{ 'is-ready': canAct }"
          >斗法 · {{ phaseLabel }}</span
        >
        <h1>{{ foe?.name || '无名敌手' }}</h1>
        <p class="combat-header__meta">
          {{ styleName }} · {{ elementName }} · {{ traitNames[String(foe?.trait)] || '寻常' }}
        </p>
      </div>
      <div class="combat-header__tags">
        <span v-if="buildTactic" class="combat-build-pill" :title="buildTactic.tip">
          {{ buildTactic.label }}
        </span>
        <span
          v-if="isPractice"
          class="combat-risk-tag is-practice"
          title="当前为无损演武：可随时退出，战后自动复原气血、灵力、丹符、人情与寿元"
        >
          演武模拟 · 无损
        </span>
        <span
          v-else
          class="combat-risk-tag"
          title="当前为真实生死斗：败北有 40% 概率垂死，60% 概率重伤并损失半数灵石"
        >
          实战 · 非切磋
        </span>
        <span class="combat-beat-pill tnum">第 {{ clockBar.clock }} 拍</span>
      </div>
    </header>

    <div v-if="dungeonProgress" class="dungeon-progress" data-testid="dungeon-progress">
      <span>{{ dungeonProgress.name }}</span>
      <b>房间 {{ dungeonProgress.current }}/{{ dungeonProgress.total }}</b>
      <i class="dungeon-progress__bar" aria-hidden="true">
        <em :style="{ '--bar-value': (dungeonProgress.pct / 100).toFixed(3) }"></em>
      </i>
    </div>

    <section class="combatant-stage" aria-label="敌我立牌对峙">
      <article
        class="combatant combatant--me"
        :class="{
          'is-hit': (latestVitalCue('me', 'hp')?.delta ?? 0) < 0,
          'is-heal': (latestVitalCue('me', 'hp')?.delta ?? 0) > 0,
        }"
      >
        <SceneImage
          asset-key="front_hero_sword"
          eager
          :alt="`${playerName}御剑立绘`"
          class="combatant__art"
        />
        <FxSprite
          v-if="combatFx.me"
          :key="combatFx.me.key"
          :event="combatFx.me.event"
          class="combatant-fx"
        />
        <div class="combatant__shade" aria-hidden="true"></div>
        <span class="combatant__banner">我方</span>
        <div
          v-if="
            combatLoadout.beast ||
            combatLoadout.benmingName ||
            combatLoadout.talCount + combatLoadout.pillCount > 0
          "
          class="combatant-loadout"
          aria-label="随行护持"
        >
          <span
            v-if="combatLoadout.beast"
            class="loadout-chip is-beast"
            :title="`主战灵兽 ${combatLoadout.beast.name}（第 ${combatLoadout.beast.evol} 阶）`"
          >
            <span class="loadout-beast-art">
              <SceneImage
                v-if="combatLoadout.beast.scene"
                :asset-key="combatLoadout.beast.scene"
                :alt="combatLoadout.beast.name"
              />
              <PlanBArt
                v-else
                :art-key="combatLoadout.beast.artKey"
                :label="combatLoadout.beast.name"
                size="sm"
              />
            </span>
            <b>{{ combatLoadout.beast.name }}</b>
          </span>
          <span
            v-if="combatLoadout.benmingName"
            class="loadout-chip is-natal"
            :title="`本命法器 · ${combatLoadout.benmingName}`"
          >
            {{ combatLoadout.benmingName }}
          </span>
          <span
            v-if="combatLoadout.talCount + combatLoadout.pillCount > 0"
            class="loadout-chip tnum"
            :title="`随身符箓 ${combatLoadout.talCount} · 丹药 ${combatLoadout.pillCount}`"
          >
            符 {{ combatLoadout.talCount }} · 丹 {{ combatLoadout.pillCount }}
          </span>
        </div>
        <div class="combatant__veil">
          <div class="combatant__identity">
            <b>{{ playerName }}</b>
            <small>{{ playerRankLabel }}</small>
          </div>
          <div class="wd-meter meter--portrait">
            <span>气血</span><b>{{ round(legacy.hp) }} / {{ round(legacy.hpMax) }}</b>
            <i
              class="wd-bar hp"
              role="progressbar"
              aria-label="我方气血"
              aria-valuemin="0"
              :aria-valuemax="Math.max(1, Math.round(num(legacy.hpMax)))"
              :aria-valuenow="Math.round(num(legacy.hp))"
            >
              <em class="wd-bar-fill" :style="{ '--bar-value': barValue(meHpPercent) }"></em>
              <span
                v-if="latestVitalCue('me', 'hp')"
                :key="latestVitalCue('me', 'hp')?.id"
                class="meter-pulse"
                :class="(latestVitalCue('me', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
              ></span>
            </i>
          </div>
          <div class="wd-meter meter--mp">
            <span>灵力</span><b>{{ round(legacy.mp) }} / {{ round(legacy.mpMax) }}</b>
            <i
              class="wd-bar mana"
              role="progressbar"
              aria-label="我方灵力"
              aria-valuemin="0"
              :aria-valuemax="Math.max(1, Math.round(num(legacy.mpMax)))"
              :aria-valuenow="Math.round(num(legacy.mp))"
            >
              <em class="wd-bar-fill" :style="{ '--bar-value': barValue(meMpPercent) }"></em>
            </i>
          </div>
        </div>
        <span
          v-if="latestVitalCue('me', 'hp')"
          :key="latestVitalCue('me', 'hp')?.id"
          class="vital-float wd-float"
          :class="(latestVitalCue('me', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
          aria-hidden="true"
          >{{ deltaText(latestVitalCue('me', 'hp')) }}</span
        >
      </article>

      <div class="standoff-seal" aria-hidden="true"><span>对</span><i></i><small>峙</small></div>

      <article
        class="combatant combatant--foe"
        :class="{
          'is-hit': (latestVitalCue('foe', 'hp')?.delta ?? 0) < 0,
          'is-heal': (latestVitalCue('foe', 'hp')?.delta ?? 0) > 0,
          'is-phase2': bossPhase2,
        }"
      >
        <SceneImage
          :asset-key="foeArt"
          eager
          :alt="`${foe?.name || '无名敌手'}立绘`"
          class="combatant__art"
        />
        <FxSprite
          v-if="combatFx.foe"
          :key="combatFx.foe.key"
          :event="combatFx.foe.event"
          class="combatant-fx"
        />
        <div class="combatant__shade" aria-hidden="true"></div>
        <span class="combatant__banner" :class="{ 'is-phase2': bossPhase2 }">
          {{ bossPhase2 ? '二阶 · 绝境' : '敌方' }}
        </span>
        <div class="combatant__veil">
          <div class="combatant__identity">
            <b>{{ foe?.name || '无名敌手' }}</b>
            <small
              >位阶 {{ foe?.rank ?? 0 }} · {{ styleName }} · {{ elementName }} · 战力
              {{ round(foe?.power) }}</small
            >
          </div>
          <div class="wd-meter meter--portrait">
            <span>气血</span><b>{{ round(foe?.hp) }} / {{ round(foe?.hpMax) }}</b>
            <i
              class="wd-bar hp"
              role="progressbar"
              aria-label="敌方气血"
              aria-valuemin="0"
              :aria-valuemax="Math.max(1, Math.round(num(foe?.hpMax)))"
              :aria-valuenow="Math.round(num(foe?.hp))"
            >
              <em class="wd-bar-fill" :style="{ '--bar-value': barValue(foeHpPercent) }"></em>
              <span
                v-if="latestVitalCue('foe', 'hp')"
                :key="latestVitalCue('foe', 'hp')?.id"
                class="meter-pulse"
                :class="(latestVitalCue('foe', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
              ></span>
            </i>
          </div>
        </div>
        <span
          v-if="latestVitalCue('foe', 'hp')"
          :key="latestVitalCue('foe', 'hp')?.id"
          class="vital-float wd-float"
          :class="(latestVitalCue('foe', 'hp')?.delta ?? 0) < 0 ? 'is-damage' : 'is-heal'"
          aria-hidden="true"
          >{{ deltaText(latestVitalCue('foe', 'hp')) }}</span
        >
      </article>
    </section>

    <div class="combat-telemetry">
      <section class="clock-strip" data-testid="combat-clock-bar" aria-label="战术时钟">
        <div class="clock-strip__head">
          <span>战术时钟</span>
          <span class="clock-strip__nums tnum">
            <em class="is-me">我 {{ clockBar.playerAt }}</em>
            <i>·</i>
            <em class="is-foe">敌 {{ clockBar.foeAt }}</em>
          </span>
        </div>
        <div class="clock-track">
          <i class="clock-fill" :style="{ width: `${clockBar.clockPct}%` }"></i>
          <span
            class="clock-cursor is-now"
            data-testid="combat-clock-now"
            :style="{ left: `${clockBar.clockPct}%` }"
            :title="`当前第 ${clockBar.clock} 拍`"
            aria-hidden="true"
          ></span>
          <span
            class="clock-cursor is-me"
            data-testid="combat-clock-me"
            :style="{ left: `${clockBar.playerPct}%` }"
            ><b>我</b></span
          >
          <span
            class="clock-cursor is-foe"
            data-testid="combat-clock-foe"
            :style="{ left: `${clockBar.foePct}%` }"
            ><b>敌</b></span
          >
        </div>
      </section>

      <section class="distance-strip" aria-label="敌我距离">
        <div class="distance-strip__head">
          <span>身位距离</span>
          <small
            >我方{{ distanceNames[position.me] }} · 敌方{{ distanceNames[position.foe] }}</small
          >
        </div>
        <div class="distance-track">
          <i
            v-for="step in distanceSteps"
            :key="step"
            :class="{
              active: position.me === step,
              foe: position.foe === step,
              both: position.me === step && position.foe === step,
            }"
          >
            <small v-if="position.me === step">我</small>
            <b>{{ distanceNames[step] }}</b>
            <em v-if="position.foe === step">敌</em>
          </i>
        </div>
      </section>
    </div>

    <section class="intent-card intent-card--stage" aria-label="敌方意图横滑时间轴">
      <div class="intent-card__head">
        <span class="intent-card__title">敌方意图</span>
        <span
          v-if="tacticalCounter"
          class="intent-counter-tip"
          :class="`is-${tacticalCounter.tone}`"
          data-testid="combat-tactical-tip"
        >
          {{ tacticalCounter.label }}
        </span>
        <span v-else class="hint">下一拍最要紧 · 横滑看后续</span>
      </div>
      <ol class="intent-timeline">
        <li
          v-for="(beat, index) in intentQueue"
          :key="`${beat.at}-${beat.type}-${index}`"
          :class="{
            current: index === 0,
            charge: beat.type === 'charge' || beat.type === 'burst',
            interruptible: beat.interruptible,
          }"
        >
          <span class="intent-icon"><InkIcon :name="beat.icon" :size="16" /></span>
          <div class="intent-chip__body">
            <span class="intent-chip__top">
              <b>{{ beat.name }}</b>
              <small>{{ index === 0 ? '下一拍' : '随后' }}</small>
            </span>
            <p>{{ beat.tell }}</p>
          </div>
          <em v-if="beat.interruptible" class="intent-break">可打断</em>
        </li>
      </ol>
      <p v-if="!intentQueue.length" class="note">敌方意图未定</p>
    </section>
  </section>
</template>
