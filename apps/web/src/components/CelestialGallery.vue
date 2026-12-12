<script setup lang="ts">
import { computed } from 'vue';
import { runtimeContent } from '@wendao/content';
import { dutySlotsForRank, toLegacyView, WORLD_ACTIONS } from '@wendao/core';
import { celestialArtKey } from '../plan-b-art';
import { tianjiangSceneKey } from '../scene-assets';
import { useGame } from '../stores/game';
import PlanBArt from './PlanBArt.vue';
import SceneImage from './SceneImage.vue';

const CONTENT = runtimeContent;
const game = useGame();
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const legacy = computed(() => (game.state ? toLegacyView(game.state) : {}));
/** W6-3：已敕封天将存 meta.flags.tianjiang（不新建域键，黄金 stateHash 不漂移）。 */
const grantedIds = computed<string[]>(() => {
  const raw = record(legacy.value.flags).tianjiang;
  return Array.isArray(raw) ? raw.map(String) : [];
});
/** 六部天将：立绘走 front_tianjiang_*，成本/坛位/月供由 core 的 do_tianjiang 判定。 */
const depts = computed(() =>
  (Array.isArray(CONTENT.TIANJIANG_OFFICES) ? CONTENT.TIANJIANG_OFFICES : []).map((row) => {
    const item = record(row);
    const id = String(item.id ?? '');
    return {
      id,
      name: String(item.name ?? id),
      effect: String(item.effect ?? ''),
      upkeep: Number(record(item.upkeep).xianghuo ?? 0),
      art: tianjiangSceneKey(id),
      granted: grantedIds.value.includes(id),
    };
  }),
);
/** W7-1：神域进出状态存 shinto.shenDomain（松域新键，旧档缺省即不在神域）。 */
const shenDomain = computed(() => {
  const raw = record(legacy.value.shenDomain);
  return {
    inDomain: raw.inDomain === true,
    months: Number(raw.months ?? 0),
    claim: String(raw.claim ?? ''),
  };
});
const shenStatus = computed(() => {
  if (!shenDomain.value.inDomain) return '尚在人间';
  const claim =
    shenDomain.value.claim === 'won'
      ? '（已得真君位）'
      : shenDomain.value.claim === 'struck'
        ? '（名分已褫）'
        : '';
  return `在神域${claim} · 守位 ${shenDomain.value.months} 月`;
});
/** W7-1：神廷四司僚属名录（TIANJIANG_ROSTER 22 行），图走 front_tianjiang_officer_<id>。 */
const roster = computed(() =>
  (Array.isArray(CONTENT.TIANJIANG_ROSTER) ? CONTENT.TIANJIANG_ROSTER : []).map((row) => {
    const item = record(row);
    const id = String(item.id ?? '');
    return {
      id,
      name: String(item.name ?? id),
      office: String(item.office ?? ''),
      edict: String(item.edict ?? ''),
      art: tianjiangSceneKey(`officer_${id}`),
    };
  }),
);
const officeGroups = computed(() =>
  ['巡天司', '镇岳司', '司命司', '纠察司'].map((office) => ({
    office,
    rows: roster.value.filter((row) => row.office === office),
    duty: dutyForOffice(office),
  })),
);
/** 四司差事：位阶 1/3/5 各开一席；存 meta.flags.tianjiangDuty（不新建域键）。 */
const dutySlots = computed(() =>
  dutySlotsForRank(Number(record(record(legacy.value.miaoUp).order).rank ?? 0)),
);
const activeDutyIds = computed<string[]>(() => {
  const raw = record(legacy.value.flags).tianjiangDuty;
  return Array.isArray(raw) ? raw.map(String) : [];
});
const duties = computed(() => {
  const rows = Array.isArray(CONTENT.TIANJIANG_DUTIES) ? CONTENT.TIANJIANG_DUTIES : [];
  return rows.map((row) => {
    const item = record(row);
    return {
      id: String(item.id ?? ''),
      office: String(item.office ?? ''),
      name: String(item.name ?? ''),
      effect: String(item.effect ?? ''),
      upkeep: Number(record(item.upkeep).xianghuo ?? 0),
    };
  });
});
const rank = computed(() => Number(record(record(legacy.value.miaoUp).order).rank ?? 0));
function dutyForOffice(office: string) {
  return duties.value.find((row) => row.office === office) ?? null;
}
function officeOccupied(office: string): boolean {
  return activeDutyIds.value.some((id) =>
    roster.value.some((row) => row.id === id && row.office === office),
  );
}
function can(action: string): boolean {
  return game.phase === 'play' && (WORLD_ACTIONS as readonly string[]).includes(action);
}
function run(action: string, args: unknown[] = []): void {
  if (can(action)) game.dispatch('world-action', { name: action, args });
}
const sections = computed(() => {
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  return [
    {
      id: 'tian',
      title: '天将十位',
      note: '甲乙丙丁戊己庚辛壬癸，各有道印气象。',
      rows: (Array.isArray(CONTENT.TIANJIANG) ? CONTENT.TIANJIANG : []).map((name, index) => ({
        id: `tian-${index}`,
        name: text(name),
        artKey: celestialArtKey('tian', index),
      })),
    },
    {
      id: 'di',
      title: '地煞十二位',
      note: '子丑寅卯辰巳午未申酉戌亥，周而复始。',
      rows: (Array.isArray(CONTENT.DIZHA) ? CONTENT.DIZHA : []).map((name, index) => ({
        id: `di-${index}`,
        name: text(name),
        artKey: celestialArtKey('di', index),
      })),
    },
  ];
});
</script>

<template>
  <section class="celestial-gallery" aria-label="天将地煞图鉴">
    <header>
      <h3>天将地煞</h3>
      <p>道印与星煞立绘，按内容表顺序陈列。</p>
    </header>
    <section v-for="group in sections" :key="group.id" class="cg-group" :aria-label="group.title">
      <div class="cg-heading">
        <h4>{{ group.title }}</h4>
        <span>{{ group.note }}</span>
      </div>
      <div class="cg-grid" data-testid="cg-celestial">
        <article v-for="row in group.rows" :key="row.id" class="cg-card">
          <PlanBArt :art-key="row.artKey" :label="row.name" shape="portrait" />
          <b>{{ row.name }}</b>
        </article>
      </div>
    </section>
    <section class="cg-group" aria-label="神域">
      <div class="cg-heading">
        <h4>神域门</h4>
        <span>{{ shenStatus }}；门后云海无声，与洞天不可并立。</span>
      </div>
      <div class="cg-actions">
        <button
          v-if="!shenDomain.inDomain"
          type="button"
          class="btn sm"
          :disabled="!can('do_shenenter')"
          @click="run('do_shenenter')"
        >
          入神域
        </button>
        <button
          v-else
          type="button"
          class="btn ghost sm"
          :disabled="!can('do_shenexit')"
          @click="run('do_shenexit')"
        >
          归阳世
        </button>
      </div>
    </section>
    <section class="cg-group" aria-label="四司僚属">
      <div class="cg-heading">
        <h4>四司僚属</h4>
        <span
          >巡天、镇岳、司命、纠察；二十二员各领其职。差事 {{ activeDutyIds.length }}/{{
            dutySlots
          }}
          席 · 神廷位阶 {{ rank }}</span
        >
      </div>
      <div v-for="group in officeGroups" :key="group.office" class="cg-sub">
        <h5>
          {{ group.office }}（{{ group.rows.length }} 员）
          <small v-if="group.duty"
            >差事「{{ group.duty.name }}」：{{ group.duty.effect }} · 月供
            {{ group.duty.upkeep }}</small
          >
        </h5>
        <div class="cg-grid">
          <article v-for="row in group.rows" :key="row.id" class="cg-card">
            <SceneImage v-if="row.art" :asset-key="row.art" :alt="row.name" />
            <PlanBArt v-else :art-key="null" :label="row.name" shape="portrait" />
            <b>{{ row.name }}</b>
            <span class="cg-note">{{ row.edict }}</span>
            <button
              v-if="activeDutyIds.includes(row.id)"
              type="button"
              class="btn ghost sm"
              :data-testid="`tianjiang-duty-${row.id}`"
              data-duty="active"
              :disabled="!can('do_tianjiang')"
              @click="run('do_tianjiang', ['unduty', row.id])"
            >
              召回
            </button>
            <button
              v-else
              type="button"
              class="btn ghost sm"
              :data-testid="`tianjiang-duty-${row.id}`"
              data-duty="idle"
              :disabled="
                !can('do_tianjiang') ||
                dutySlots <= 0 ||
                activeDutyIds.length >= dutySlots ||
                officeOccupied(group.office)
              "
              @click="run('do_tianjiang', ['duty', row.id])"
            >
              {{ officeOccupied(group.office) ? '本司已有当值' : '遣此员当值' }}
            </button>
          </article>
        </div>
      </div>
    </section>
    <section class="cg-group" aria-label="六部天将">
      <div class="cg-heading">
        <h4>六部天将</h4>
        <span>神道之身可敕封，坛位三位；每月按位供香火，供不上者自归天界。</span>
      </div>
      <div class="cg-grid">
        <article v-for="row in depts" :key="row.id" class="cg-card">
          <SceneImage v-if="row.art" :asset-key="row.art" :alt="row.name" />
          <PlanBArt v-else :art-key="null" :label="row.name" shape="portrait" />
          <b>{{ row.name }}</b>
          <span class="cg-note">{{ row.effect }} · 月供 {{ row.upkeep }}</span>
          <button
            v-if="row.granted"
            type="button"
            class="btn ghost sm"
            :disabled="!can('do_tianjiang')"
            @click="run('do_tianjiang', ['revoke', row.id])"
          >
            解印
          </button>
          <button
            v-else
            type="button"
            class="btn ghost sm"
            :disabled="!can('do_tianjiang')"
            @click="run('do_tianjiang', ['grant', row.id])"
          >
            敕封
          </button>
        </article>
      </div>
    </section>
  </section>
</template>

<style scoped>
.celestial-gallery {
  display: flex;
  flex-direction: column;
  gap: 18px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--edge-faint);
}
.cg-sub {
  margin-top: 10px;
}
.cg-sub h5 {
  margin: 0 0 6px;
  font-family: var(--font-title);
  font-size: 13px;
  color: var(--gold-dim);
}
.cg-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 8px;
}
.celestial-gallery h3,
.celestial-gallery h4 {
  margin: 0;
  font-family: var(--font-title);
  color: var(--gold-dim);
}
.celestial-gallery header p,
.cg-heading span {
  margin: 3px 0 0;
  color: var(--ink-muted);
  font-size: 12px;
}
.cg-heading {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 10px;
}
.cg-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  gap: 10px;
}
.cg-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--edge-faint);
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
  text-align: center;
}
.cg-card b {
  font-size: 12px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
@media (max-width: 640px) {
  .cg-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
