<script setup lang="ts">
/**
 * 斗法战场（Arch-1 · A3-1）：背景、敌我立牌、距离条、敌方意图时间轴。
 * 只读模型、不发命令——行动全在 CombatCommandRail。
 */
import SceneImage from '../../components/SceneImage.vue';
import FxSprite from '../../components/FxSprite.vue';
import InkIcon from '../../components/InkIcon.vue';
import { useCombatContext } from './combat-context';

const {
  battleArt,
  foe,
  combat,
  hitCue,
  phaseLabel,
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
    <header class="panel combat-header">
      <div>
        <span class="eyebrow">斗法 · {{ phaseLabel }}</span>
        <h1>{{ foe?.name || '无名敌手' }}</h1>
        <p class="note">
          {{ styleName }} · {{ elementName }} · {{ traitNames[String(foe?.trait)] || '寻常' }}
        </p>
      </div>
    </header>

    <div v-if="dungeonProgress" class="dungeon-progress" data-testid="dungeon-progress">
      <span>{{ dungeonProgress.name }}</span>
      <b>房间 {{ dungeonProgress.current }}/{{ dungeonProgress.total }}</b>
      <i class="dungeon-progress__bar" aria-hidden="true">
        <em :style="{ '--bar-value': (dungeonProgress.pct / 100).toFixed(3) }"></em>
      </i>
    </div>

    <section class="clock-strip" data-testid="combat-clock-bar" aria-label="战术时钟">
      <div class="clock-strip__head">
        <span>战术时钟</span>
        <b>第 {{ clockBar.clock }} 拍</b>
      </div>
      <div class="clock-track">
        <i class="clock-fill" :style="{ width: `${clockBar.clockPct}%` }"></i>
        <span class="clock-cursor is-now" :style="{ left: `${clockBar.clockPct}%` }"
          ><b>此刻</b></span
        >
        <span class="clock-cursor is-me" :style="{ left: `${clockBar.playerPct}%` }"
          ><b>我</b></span
        >
        <span class="clock-cursor is-foe" :style="{ left: `${clockBar.foePct}%` }"><b>敌</b></span>
      </div>
      <div class="clock-strip__legend">
        <span>我方就绪 {{ clockBar.playerAt }}</span>
        <span>敌方意图 {{ clockBar.foeAt }}</span>
      </div>
    </section>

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
        <span class="combatant__banner">敌方</span>
        <div class="combatant__veil">
          <div class="combatant__identity">
            <b>{{ foe?.name || '无名敌手' }}</b>
            <small>位阶 {{ foe?.rank ?? 0 }} · {{ styleName }} · {{ elementName }}</small>
            <small class="combatant__power">战力 {{ round(foe?.power) }}</small>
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

    <div class="distance-strip" aria-label="敌我距离">
      <span>距离</span>
      <div class="distance-track">
        <i
          v-for="step in distanceSteps"
          :key="step"
          :class="{ active: position.me === step, foe: position.foe === step }"
        >
          <b>{{ distanceNames[step] }}</b><small>我</small><em>敌</em>
        </i>
      </div>
      <small>我方{{ distanceNames[position.me] }} · 敌方{{ distanceNames[position.foe] }}</small>
    </div>

    <section class="intent-card intent-card--stage" aria-label="敌方意图横滑时间轴">
      <div class="intent-card__head">
        <span class="note">敌方意图</span>
        <span class="hint">下一拍最要紧 · 横滑看后续</span>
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
          <span class="intent-icon"><InkIcon :name="beat.icon" :size="18" /></span>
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
