<script setup lang="ts">
/**
 * 战场可读性读数（B6）：时钟与节奏、敌方意图（蓄势/释放/目标/时点）、守势到期与已散原因、
 * 下一真伤害（不泄露随机数）、策略下一步的资源变化、半自动关键时点。全部读自 core `combatPolicyView`。
 */
import { computed } from 'vue';
import { useCombatContext } from './combat-context';

const { auto, round } = useCombatContext();
const view = auto.view;
const st = auto.state;

const intent = computed(() => view.value?.currentIntent ?? null);
const upcoming = computed(() =>
  (view.value?.intents ?? []).filter((item) => item.at > (view.value?.clock ?? 0)),
);
const hit = computed(() => view.value?.nextHit ?? null);

const waitModeText = computed(() => {
  const v = view.value;
  if (!v) return '';
  if (v.wait.auto)
    return `自动等待：${v.wait.label || '代你等待'}${v.wait.untilAt !== null ? `，推至第 ${v.wait.untilAt} 拍` : ''}`;
  if (view.value?.canAct) return '主动等待：你的选择——让过这一拍，把先手让给敌方';
  return v.wait.label || '';
});

const guardText = computed(() => {
  const g = view.value?.guard;
  if (!g) return '';
  if (!g.active) return `${g.label}。${g.note}`;
  return `${g.label}（约减伤 ${Math.round((g.reduction || 0) * 100)}%）。${g.note}。守势不会自动续到下一次重击，需要在该拍之前重新防御。`;
});

const intentHint = computed(() => {
  const it = intent.value;
  if (!it) return '敌方暂无可见意图。';
  if (it.kind === 'charge') {
    return `敌方本拍在蓄势，不会造成伤害——但我方守势会在这次蓄势结算时被清掉。${it.interruptible ? '蓄势期间可尝试打断。' : '此蓄势不可打断。'}`;
  }
  if (it.kind === 'release') return '释放：重击落地，蓄势并不会让守势留到这一拍。';
  if (it.damaging)
    return `伤害随时打出浮动，不预告精确数值；守势、符箓与护脉会按公开规则减伤${it.heavy ? '——这是重击' : ''}。`;
  return it.tell;
});

const decisionText = computed(() => {
  const v = view.value;
  const d = v?.decision;
  if (!v || !d) return '';
  if (d.kind === 'action') {
    return `若发出「${d.label}」：落点第 ${d.endsAt} 拍，第 ${d.nextInputAt} 拍可再出手；${d.mpCost > 0 ? `耗灵 ${d.mpCost}` : '不耗灵力'}${d.riskyHp ? '；⚠ 会触发法器反噬（额外损血）' : ''}。${d.reason}`;
  }
  if (d.kind === 'wait')
    return `策略将${d.waitKind === 'recovery' ? '自动等待恢复' : '自动等待敌方结算'}：${d.reason}`;
  if (d.kind === 'manual') return d.reason;
  return `策略在此停手、胜负未分——${d.reason}。接下来由你决定：亲自出手、主动等待，或换策略再自动。`;
});

const keyMomentText = computed(() => {
  const list = view.value?.keyMoments ?? [];
  if (!list.length) return '';
  return list.map((item) => item.reason).join('；');
});
</script>

<template>
  <section
    v-if="view && view.active"
    class="panel combat-readout"
    data-testid="combat-readout"
    :data-pace="view.pace"
    :data-clock="view.clock"
  >
    <div class="cr-head">
      <span class="cr-clock" data-testid="combat-clock">第 {{ view.clock }} 拍</span>
      <span class="cr-pace" data-testid="combat-pace" :data-pace="view.pace">{{
        view.paceLabel
      }}</span>
      <span v-if="view.practice" class="cr-practice">演武 · 无损试跑</span>
      <span v-if="round > 1" class="cr-round">第 {{ round }} 回合</span>
    </div>

    <p
      class="cr-line cr-wait"
      data-testid="combat-wait-mode"
      :data-auto="view.wait.auto ? 'auto' : 'active'"
    >
      <span class="cr-tag">{{ view.wait.auto ? '自动等待' : '主动等待' }}</span>
      <span>{{ waitModeText }}</span>
      <span v-if="view.practice" class="cr-note">（演武中不会真正失败）</span>
    </p>

    <p
      v-if="!view.practice && view.hp.pct <= 0.35"
      class="cr-line cr-danger"
      data-testid="combat-low-hp"
    >
      气血已降至 {{ Math.round(view.hp.pct * 100) }}%——稳守会在低血时停手，把这一拍交还给你。
    </p>

    <div
      v-if="intent"
      class="cr-intent"
      data-testid="combat-enemy-intent"
      :data-kind="intent.kind"
      :data-type="intent.type"
      :data-interruptible="intent.interruptible ? 'true' : 'false'"
      :data-in="intent.in"
      :data-at="intent.at"
    >
      <p class="cr-line">
        <span class="cr-tag">{{
          intent.kind === 'charge'
            ? '敌方蓄势'
            : intent.kind === 'release'
              ? '敌方释放'
              : '敌方意图'
        }}</span>
        <b>{{ intent.kindLabel }} · {{ intent.name }}</b>
        <span>目标：{{ intent.targetLabel }}</span>
        <span
          >时点：第 {{ intent.at }} 拍（{{
            intent.in > 0 ? `${intent.in} 拍后` : '本拍结算'
          }}）</span
        >
        <span v-if="intent.interruptible" class="cr-note">可打断</span>
      </p>
      <p class="cr-hint">
        {{ intentHint }}<template v-if="intent.tell">「{{ intent.tell }}」</template>
      </p>
    </div>
    <p v-else class="cr-line cr-hint">敌方暂无可见意图。</p>

    <p v-if="upcoming.length" class="cr-line cr-upcoming" data-testid="combat-intent-upcoming">
      <span class="cr-tag">后续公开意图</span>
      <span v-for="item in upcoming.slice(0, 3)" :key="item.id" class="cr-chip">
        第{{ item.at }}拍 {{ item.kindLabel }}·{{ item.name }}
      </span>
    </p>

    <p
      class="cr-line cr-guard"
      :class="{ 'is-active': view.guard.active }"
      data-testid="combat-guard-status"
      :data-active="view.guard.active ? 'true' : 'false'"
      :data-expires-at="view.guard.expiresAt ?? ''"
    >
      <span class="cr-tag">守势</span>
      <span>{{ guardText }}</span>
    </p>

    <p
      v-if="hit"
      class="cr-line cr-hit"
      data-testid="combat-next-hit"
      :data-at="hit.at"
      :data-heavy="hit.heavy ? 'true' : 'false'"
      :data-in="hit.in"
    >
      <span class="cr-tag">下一真伤害</span>
      <span
        >第 {{ hit.at }} 拍（{{ hit.in > 0 ? `${hit.in} 拍后` : '本拍' }}）{{ hit.kindLabel }}「{{
          hit.name
        }}」→ {{ hit.targetLabel }}：{{ hit.damageText }}</span
      >
    </p>
    <p v-else class="cr-line cr-hit" data-testid="combat-next-hit" :data-at="''">
      <span class="cr-tag">下一真伤害</span>
      <span>当前公开意图不造成直接伤害（蓄势/聚气/护体等），真正的重击在其后的释放拍。</span>
    </p>

    <p
      class="cr-line cr-decision"
      data-testid="combat-decision-preview"
      :data-kind="view.decision.kind"
    >
      <span class="cr-tag">下一步</span>
      <span>{{ decisionText }}</span>
    </p>

    <p v-if="keyMomentText" class="cr-line cr-key-moment" data-testid="combat-key-moment">
      <span class="cr-tag">关键时点</span>
      <span>{{ keyMomentText }}</span>
      <span v-if="st.mode === 'semi'" class="cr-note">半自动会在这里停手，把选择权交还给你</span>
    </p>

    <p
      v-for="warning in view.warnings"
      :key="warning"
      class="cr-line cr-warn"
      data-testid="combat-warning"
    >
      ⚠ {{ warning }}
    </p>
  </section>
</template>
