<script setup lang="ts">
/** 人事页（左画右卷双舱）：左舱亭台景框 + 故人名册入口，右舱师徒与道统。 */
import SceneImage from '../../components/SceneImage.vue';
import RelationsPanel from '../../components/RelationsPanel.vue';

defineProps<{ banner?: string | null }>();
defineEmits<{ 'open-social': [] }>();
</script>

<template>
  <section class="tab-page relations-tab">
    <div class="play-split rel-split">
      <aside class="play-split-stage rel-stage" aria-label="人事总览">
        <img v-if="banner" :src="banner" alt="" class="play-stage-bg" aria-hidden="true" />
        <SceneImage v-else asset-key="sect" alt="宗门大殿" class="play-stage-bg rel-stage-art" />
        <div class="play-stage-scrim rel-stage-scrim" aria-hidden="true" />
        <div class="play-stage-top">
          <span class="play-frosted rel-pill">据点 · 师徒与道统</span>
        </div>
        <div class="play-stage-bottom rel-stage-foot">
          <h2>人事</h2>
          <p>授业、出师、留山与历练各有出路；道统声望只能做出来，不能买来。</p>
          <button
            class="btn sm rel-social-btn"
            type="button"
            data-testid="link-social"
            @click="$emit('open-social')"
          >
            故人名册 · 牵绊与旧约 →
          </button>
        </div>
      </aside>

      <div class="play-split-pane rel-pane">
        <RelationsPanel embedded @open-social="$emit('open-social')" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.rel-stage {
  min-height: 240px;
}
.rel-stage-art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.rel-stage-art::after {
  display: none;
}
.rel-stage-scrim {
  background: linear-gradient(
    180deg,
    rgba(18, 24, 21, 0.34) 0%,
    rgba(18, 24, 21, 0.08) 40%,
    rgba(18, 24, 21, 0.28) 64%,
    rgba(18, 24, 21, 0.84) 100%
  );
}
.rel-pill {
  display: inline-block;
  padding: 2px 10px;
  font-size: 11px;
}
.rel-stage-foot {
  display: grid;
  gap: 8px;
  padding: 14px 13px;
}
.rel-stage-foot h2 {
  margin: 0;
  color: #f7f2e7;
  font-family: var(--font-title);
  font-size: 23px;
  font-weight: 600;
  letter-spacing: 4px;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
}
.rel-stage-foot p {
  margin: 0;
  color: rgba(247, 242, 231, 0.88);
  font-size: 12px;
  line-height: 1.55;
}
.rel-social-btn {
  width: 100%;
  min-height: 34px;
  border: 1px solid color-mix(in srgb, var(--gold) 54%, rgba(255, 255, 255, 0.4));
  border-radius: 999px;
  background: color-mix(in srgb, var(--paper) 92%, transparent);
  color: var(--strong);
  backdrop-filter: blur(8px);
}
.rel-social-btn:hover {
  border-color: var(--gold);
  color: var(--jade-deep);
}
</style>
