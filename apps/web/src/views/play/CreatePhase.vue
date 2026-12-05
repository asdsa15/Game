<script setup lang="ts">
/**
 * 创角段（从 PlayView.vue 拆出，架构优化方案 方向七）。
 *
 * 拆出的判据是"生命周期边界"：创角只在 `!game.hasGame` 时存在，进入主循环后
 * 这段 DOM 与它的表单状态（form/roots/bodies/gongfas/elementCards）完全不再需要。
 * 留在 PlayView 里既占首屏 bundle，也让 2820 行的主文件无法分段 review。
 *
 * 状态由 store 持有；本组件只负责表单交互与提交，不复制任何规则。
 */
import { computed, ref } from 'vue';
import { runtimeContent as CONTENT } from '@wendao/content';
import SceneImage from '../../components/SceneImage.vue';
import { wuxingSceneKey } from '../../scene-assets';
import { useGame } from '../../stores/game';
import { useSession } from '../../stores/session';

const game = useGame();
const session = useSession();

interface ContentRow {
  id: string;
  name?: unknown;
  [key: string]: unknown;
}

const rows = <T,>(key: string): T[] => (Array.isArray(CONTENT[key]) ? (CONTENT[key] as T[]) : []);
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

const roots = computed(() =>
  Object.entries(record(CONTENT.ROOTS)).map(([id, value]): ContentRow => ({
    id,
    ...record(value),
  })),
);
const elements = computed(() =>
  Object.entries(record(CONTENT.ELEMENTS)).map(([id, value]): ContentRow => ({
    id,
    ...record(value),
  })),
);
const bodies = computed(() => rows<ContentRow>('BODIES'));
const gongfas = computed(() => rows<ContentRow>('GONGFA').filter((g) => g.role === 'dao'));
/** 灵根上限取 ROOTS 的 els 字段（与 core 的 create.ts 一致），旧实现读的是 limit，恒为 1。 */
const rootLimit = computed(() => {
  const roots = record(CONTENT.ROOTS);
  const root = record(roots[String(form.value.root)]) as { els?: unknown };
  const limit = Number(root.els ?? 5);
  return Number.isFinite(limit) && limit > 0 ? limit : 5;
});
/**
 * 五行卡片必须经 `wuxingSceneKey()` 映射到场景注册表里真实存在的键。
 * 直接用 ELEMENTS 的 id（metal/wood/...）会拿到 undefined，SceneImage 会在
 * 渲染期抛 "Cannot read properties of undefined (reading 'shape')" 并让整页 blank。
 */
const elementCards = computed(() =>
  elements.value.flatMap((el) => {
    const sceneKey = wuxingSceneKey(el.id);
    return sceneKey ? [{ id: el.id, name: String(el.name ?? el.id), sceneKey }] : [];
  }),
);

const form = ref({
  name: '',
  age: 16,
  cultivation: 'xian' as 'xian' | 'shen' | 'both',
  gender: '男' as '男' | '女',
  root: 'fire',
  body: 'none',
  gongfa: '',
  rootEls: [] as string[],
});

const emit = defineEmits<{ submitted: [] }>();

function toggleElement(id: string): void {
  const current = form.value.rootEls;
  if (current.includes(id)) {
    form.value.rootEls = current.filter((item) => item !== id);
    return;
  }
  if (current.length >= rootLimit.value) return;
  form.value.rootEls = [...current, id];
}

function submitCreate(): void {
  const ok = game.create({
    name: form.value.name || '无名',
    age: Number(form.value.age) || 16,
    cultivation: form.value.cultivation,
    gender: form.value.gender,
    root: form.value.root,
    body: form.value.body,
    gongfa: form.value.gongfa || undefined,
    rootEls: [...form.value.rootEls],
  });
  if (!ok) return;
  // `game.create()` 内部已经 dispatch('start')（见 stores/game.ts），这里再发一次会撞
  // cmdStart 的阶段校验，把「cmdStart 只能在 create 阶段调用」顶成红条。
  emit('submitted');
}
</script>

<template>
  <section class="create-intro">
    <div class="create-scene" aria-hidden="true">
      <SceneImage asset-key="front_moment_create" alt="问法残碑" eager />
    </div>
    <span class="eyebrow">离线可玩 · 自动存档</span>
    <h1>一世修真</h1>
    <p>道号初定，灵根已生。此界不问你姓名，只问你能走多远。</p>
    <div class="row create-links">
      <button class="btn ghost" @click="game.loadLocal">读取本地进度</button>
      <button v-if="session.user" class="btn ghost" @click="$router.push('/home')">
        返回云存档
      </button>
      <RouterLink v-else class="btn ghost" to="/login">登录 / 立册</RouterLink>
    </div>
    <p class="note">进度保存在当前浏览器；登录后可上报结局，未登录也能完整游玩。</p>
  </section>

  <form class="panel create-panel" @submit.prevent="submitCreate">
    <div class="panel-head">
      <h2>立道籍</h2>
      <span class="hint">一世一行，道籍立而仙途启。</span>
    </div>
    <div class="panel-body create-grid">
      <div class="field">
        <label for="dao">道号</label
        ><input
          id="dao"
          v-model.trim="form.name"
          maxlength="20"
          placeholder="青玄"
          data-testid="create-name"
        />
      </div>
      <div class="field">
        <label for="age">开局年龄</label
        ><input id="age" v-model.number="form.age" type="number" min="16" max="60" />
      </div>
      <div class="field choice-field">
        <label for="path">道途</label
        ><select id="path" v-model="form.cultivation">
          <option value="xian">仙道</option>
          <option value="shen">神道</option>
          <option value="both">仙神双修</option>
        </select>
      </div>
      <div class="field choice-field">
        <label for="gender">性别</label
        ><select id="gender" v-model="form.gender" data-testid="create-gender">
          <option value="男">男</option>
          <option value="女">女</option>
        </select>
      </div>
      <div class="field choice-field">
        <label for="root">灵根</label
        ><select id="root" v-model="form.root" data-testid="create-root">
          <option v-for="r in roots" :key="r.id" :value="r.id">{{ r.name }} · {{ r.desc }}</option>
        </select>
      </div>
      <div class="field choice-field">
        <label for="body">体质</label
        ><select id="body" v-model="form.body" data-testid="create-body">
          <option v-for="b in bodies" :key="b.id" :value="b.id">{{ b.name }} · {{ b.eff }}</option>
        </select>
      </div>
      <div class="field choice-field">
        <label for="gongfa">初始功法</label
        ><select id="gongfa" v-model="form.gongfa">
          <option v-for="g in gongfas" :key="g.id" :value="g.id">
            《{{ g.name }}》 · {{ g.eff }}
          </option>
        </select>
      </div>
      <fieldset class="elements">
        <legend>五行灵根（按灵根上限选择）</legend>
        <p class="element-limit">已纳 {{ form.rootEls.length }} / {{ rootLimit }} 系</p>
        <div class="element-grid">
          <label
            v-for="el in elementCards"
            :key="el.id"
            class="element-card"
            :class="{
              on: form.rootEls.includes(el.id),
              'is-limit': form.rootEls.length >= rootLimit && !form.rootEls.includes(el.id),
            }"
          >
            <input
              class="element-check"
              type="checkbox"
              :checked="form.rootEls.includes(el.id)"
              :disabled="form.rootEls.length >= rootLimit && !form.rootEls.includes(el.id)"
              @change="toggleElement(el.id)"
            />
            <span class="element-art" aria-hidden="true">
              <SceneImage :asset-key="el.sceneKey" :alt="`${el.name}灵根图腾`" />
            </span>
            <span class="element-name">{{ el.name }}</span>
            <span class="element-state">{{
              form.rootEls.includes(el.id)
                ? '已纳'
                : form.rootEls.length >= rootLimit
                  ? '已满'
                  : '未选'
            }}</span>
          </label>
        </div>
      </fieldset>
    </div>
    <div class="create-footer">
      <p v-if="game.error" class="err">{{ game.error }}</p>
      <button class="btn" type="submit" data-testid="create-submit">踏入仙途</button>
    </div>
  </form>
</template>

<style scoped>
/* 创角段样式随组件迁移（原 PlayView.vue <style scoped> 内的 .create-* / .element-* 段）。
   令牌（--gold/--jade/--panel-surface 等）来自全局 styles.css，此处不重复定义。 */
.create-intro {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  text-align: center;
  padding: 34px 18px 22px;
  margin-bottom: 18px;
  border: 1px solid var(--edge-faint);
  border-radius: 8px;
  background: var(--panel-surface);
  box-shadow: var(--shadow-ink);
}
/* 上墨下纸：标题落墨区用纸白，按钮与注脚落纸区用墨色，首屏不再一半灰。 */
.create-intro::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background:
    linear-gradient(
      180deg,
      rgba(15, 20, 16, 0.5) 0%,
      rgba(13, 18, 14, 0.6) 46%,
      rgba(10, 14, 11, 0.8) 100%
    ),
    radial-gradient(92% 120% at 50% 0%, transparent 18%, rgba(0, 0, 0, 0.34) 100%);
}
.create-intro > :not(.create-scene) {
  position: relative;
  z-index: 2;
}
.create-scene {
  position: absolute;
  inset: 0;
  opacity: 0.86;
  pointer-events: none;
}
.create-scene :deep(.scene-image) {
  height: 100%;
  border: 0;
  border-radius: 0;
}
.create-scene :deep(img) {
  object-position: center 44%;
}
.create-intro .eyebrow {
  color: #e2c386;
  font-size: 12px;
  letter-spacing: 4px;
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.5);
}
.create-intro h1 {
  margin: 10px 0 8px;
  color: #fff3d6;
  font-family: var(--font-title);
  font-size: 40px;
  font-weight: 400;
  line-height: 1.15;
  letter-spacing: 12px;
  text-indent: 12px;
  text-shadow: 0 4px 22px rgba(0, 0, 0, 0.55);
}
.create-intro > p:not(.note) {
  max-width: 720px;
  margin: 0 auto;
  color: #f6ecd2;
  font-size: 14.5px;
  letter-spacing: 1px;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.62);
}
.create-links {
  justify-content: center;
  margin: 22px 0 14px;
}
.create-links .btn.ghost {
  border-color: rgba(246, 236, 210, 0.42);
  background: rgba(17, 22, 18, 0.42);
  color: #f6ecd2;
  box-shadow: none;
}
.create-links .btn.ghost:hover {
  border-color: var(--gold-bright);
  background: rgba(17, 22, 18, 0.66);
  color: #fff3d6;
}
.create-intro .note {
  color: rgba(246, 236, 210, 0.68);
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.5);
}
.create-panel {
  flex: none;
  max-width: 860px;
  margin: 0 auto;
}
.create-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 18px;
}
.choice-field {
  position: relative;
  min-width: 0;
  padding-left: 38px;
}
.choice-field > label {
  position: absolute;
  top: 0;
  left: 0;
  display: grid;
  place-content: center;
  width: 30px;
  min-height: 34px;
  padding: 2px;
  border: 1px solid var(--gold-dim);
  border-radius: var(--radius-soft);
  color: var(--jade-deep);
  background: var(--paper2);
  font-family: var(--font-title);
  font-size: 12px;
  line-height: 1.15;
  letter-spacing: 0;
  text-align: center;
}
.choice-field select {
  width: 100%;
  min-height: 44px;
}
.elements {
  grid-column: 1 / -1;
  min-width: 0;
  margin: 0;
  border: 1px solid var(--edge);
  border-radius: 6px;
  padding: 12px;
}
.elements legend {
  color: var(--muted);
  font-size: 12px;
  padding: 0 6px;
}
.element-limit {
  margin: 0 0 10px;
  color: var(--muted);
  font-size: 12px;
  text-align: right;
}
.element-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.element-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-width: 0;
  padding: 7px 5px;
  border: 1px solid var(--edge);
  border-radius: 7px;
  background: var(--panel-surface);
  cursor: pointer;
  transition:
    border-color 160ms ease,
    background-color 160ms ease,
    transform 120ms ease;
}
.element-card:hover:not(.is-limit) {
  border-color: var(--gold);
  transform: translateY(-1px);
}
.element-card.on {
  border-color: var(--jade);
  background: color-mix(in srgb, var(--jade) 12%, var(--panel-surface));
  box-shadow: inset 0 -2px 0 var(--jade);
}
.element-card.is-limit {
  opacity: 0.52;
  cursor: not-allowed;
}
.element-check {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.element-card:has(.element-check:focus-visible) {
  outline: 2px solid var(--jade);
  outline-offset: 2px;
}
.element-art {
  display: block;
  width: 100%;
}
.element-art :deep(.scene-image) {
  border-radius: 5px;
}
.element-name {
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 17px;
  line-height: 1.1;
}
.element-state {
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 1px;
}
.element-card.on .element-state {
  color: var(--jade-deep);
}
.create-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0 16px 16px;
  gap: 16px;
}
</style>
