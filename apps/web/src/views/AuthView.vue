<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useSession } from '../stores/session';
import SceneImage from '../components/SceneImage.vue';

const session = useSession();
const router = useRouter();

const mode = ref<'login' | 'register'>('login');
const form = reactive({ email: '', password: '', nickname: '' });

const title = computed(() => (mode.value === 'login' ? '归来' : '入道'));
const action = computed(() => (mode.value === 'login' ? '入内' : '立册'));
/** S41：file: 单文件 / 已落本机道籍 / 断网时，表单上方常驻离线提示。 */
const offline = computed(
  () => session.localOnly || window.location.protocol === 'file:' || navigator.onLine === false,
);

function switchMode(): void {
  mode.value = mode.value === 'login' ? 'register' : 'login';
  session.error = '';
}

async function submit(): Promise<void> {
  const ok =
    mode.value === 'login'
      ? await session.login(form.email, form.password)
      : await session.register(form.email, form.password, form.nickname);
  if (ok) await router.replace({ name: 'home' });
}
</script>

<template>
  <div class="auth">
    <section class="scroll wd-section" aria-labelledby="auth-title">
      <SceneImage class="scroll__art" asset-key="front_scene_dongfu" eager />
      <div class="scroll__wash" aria-hidden="true"></div>
      <div class="scroll__inner">
        <div class="scroll__intro">
          <p class="scroll__eyebrow"><span aria-hidden="true"></span>一纸牒文 · 再入仙途</p>
          <h1 id="auth-title">问道长生</h1>
          <RouterLink class="btn scroll__cta" to="/play" data-testid="auth-guest-start"
            >直接开始 · 离线可玩</RouterLink
          >
          <p class="verse">山中无历日，坐忘不知年。<br />炉火冷成雪，蒲团凹旧痕。</p>
        </div>
        <div class="scroll__lore">
          <p class="note">
            此界为单机道场：道籍录于本机，不联网、不外传。<br />
            没有道籍先「立册」——邮箱不必当真，写下即可。
          </p>
          <ul class="facts">
            <li>云存档四槽，带版本冲突检测</li>
            <li>旧版 <code>wxcs3-save</code> 存档可直接导入</li>
            <li>结局上报与三张榜（综合 / 境界 / 寿元）</li>
          </ul>
        </div>
      </div>
      <span class="scroll__seal" aria-hidden="true">归</span>
    </section>

    <form class="card wd-section" @submit.prevent="submit">
      <div class="panel-head wd-section-head">
        <div class="wd-section-heading">
          <h2 data-testid="auth-title">{{ title }}</h2>
          <span class="hint wd-section-hint">{{ mode === 'login' ? '已有牒文' : '初次入山' }}</span>
        </div>
        <span class="card__seal" aria-hidden="true">牒</span>
      </div>
      <div class="panel-body wd-section-body">
        <p v-if="session.localOnly" class="note local-note" data-testid="auth-offline-hint">
          当前为离线道籍：只存于本机，云存档与三榜暂不可用；启动本地服务后可重新立册上云。
        </p>
        <p v-else-if="offline" class="note local-note" data-testid="auth-offline-hint">
          当前离线：可先在本机立册修行；云存档与三榜需启动本地服务。
        </p>
        <div v-if="mode === 'register'" class="field">
          <label for="nickname">道号</label>
          <input
            id="nickname"
            v-model.trim="form.nickname"
            autocomplete="nickname"
            data-testid="auth-nickname"
            placeholder="两到八字"
          />
        </div>
        <div class="field">
          <label for="email">邮箱</label>
          <input
            id="email"
            v-model.trim="form.email"
            type="email"
            autocomplete="username"
            data-testid="auth-email"
            placeholder="道友留个名号即可"
          />
        </div>
        <div class="field">
          <label for="password">口令</label>
          <input
            id="password"
            v-model="form.password"
            type="password"
            autocomplete="current-password"
            data-testid="auth-password"
            placeholder="至少八位"
          />
        </div>

        <p v-if="session.error" class="err">{{ session.error }}</p>

        <div class="actions">
          <button class="btn" type="submit" :disabled="session.busy" data-testid="auth-submit">
            {{ session.busy ? '……' : action }}
          </button>
          <button
            class="btn ghost"
            type="button"
            data-testid="auth-mode-switch"
            @click="switchMode"
          >
            {{ mode === 'login' ? '还没有牒文' : '已有牒文' }}
          </button>
        </div>
      </div>
    </form>
  </div>
</template>

<style scoped>
.auth {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(320px, 370px);
  gap: clamp(24px, 4vw, 48px);
  align-items: center;
  min-width: 0;
  padding: 32px 0;
}

.auth > .wd-section + .wd-section {
  margin-top: 0;
}

/* 洞府淡墨为卷，登录卡片是落笔的牒文。 */
.scroll {
  position: relative;
  isolation: isolate;
  min-width: 0;
  min-height: 560px;
  overflow: hidden;
  border: 1px solid var(--edge);
  border-radius: var(--radius-card, 10px);
  background: var(--panel-surface);
  box-shadow: var(--shadow-ink);
}

.scroll::after {
  content: '';
  position: absolute;
  inset: 10px;
  z-index: 2;
  border: 1px solid var(--gold-dim);
  pointer-events: none;
}

.scroll__art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}

.scroll__art :deep(img) {
  object-position: center;
}

/* 遮罩须压在插画之上（z-index:1），否则文字直接落在深色插画上不可读。 */
.scroll__wash {
  position: absolute;
  inset: 0;
  z-index: 1;
  background:
    linear-gradient(
      180deg,
      rgba(17, 23, 19, 0.18),
      rgba(17, 23, 19, 0.38) 30%,
      color-mix(in srgb, var(--paper) 94%, transparent) 66%,
      var(--paper)
    ),
    linear-gradient(90deg, rgba(17, 23, 19, 0.3), transparent 70%);
}

.scroll__inner {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  min-height: 560px;
  padding: clamp(24px, 3vw, 36px);
}

.scroll__intro {
  max-width: 520px;
}

.scroll__eyebrow {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 14px;
  color: #e2c386;
  font-size: 11px;
  letter-spacing: 3px;
}

.scroll__eyebrow span {
  width: 28px;
  height: 1px;
  background: currentColor;
}

.scroll h1 {
  margin: 0 0 10px;
  color: #fff3d6;
  font-family: var(--font-title);
  font-size: clamp(42px, 5vw, 60px);
  font-weight: 400;
  line-height: 1.15;
  letter-spacing: 0.12em;
  text-shadow: 0 4px 22px rgba(0, 0, 0, 0.48);
}

.scroll__cta {
  min-height: 44px;
  margin-top: 14px;
  padding: 10px 20px;
  border-color: var(--gold-bright);
  background-color: var(--gold-bright);
  color: var(--button-ink);
  font-family: var(--font-title);
  letter-spacing: 2px;
  box-shadow: 0 5px 20px rgba(0, 0, 0, 0.2);
}

.scroll__cta:focus-visible {
  outline: 2px solid var(--gold-bright);
  outline-offset: 3px;
}

.verse {
  margin: 20px 0 0;
  color: #f6ecd2;
  font-size: 14px;
  line-height: 2.1;
  letter-spacing: 2px;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.62);
}

.scroll__lore {
  margin-top: auto;
  padding-top: 42px;
}

.scroll__lore::before {
  content: '';
  display: block;
  width: 100%;
  height: 1px;
  margin-bottom: 18px;
  background: linear-gradient(90deg, var(--gold-dim), transparent);
}

.scroll .note {
  margin: 0;
  color: color-mix(in srgb, var(--ink) 88%, transparent);
  font-size: 12.5px;
}

.facts {
  margin: 16px 0 0;
  padding-left: 18px;
  color: color-mix(in srgb, var(--ink) 80%, transparent);
  font-size: 13px;
}

.facts li {
  margin: 4px 0;
}

.scroll__seal {
  position: absolute;
  top: 30px;
  right: 30px;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 42px;
  aspect-ratio: 1;
  border: 1px solid rgba(229, 138, 127, 0.76);
  background: rgba(160, 63, 52, 0.8);
  color: #ffe4d7;
  font-family: var(--font-title);
  font-size: 25px;
  line-height: 1;
  transform: rotate(4deg);
  box-shadow: 0 3px 16px rgba(0, 0, 0, 0.22);
}

.card {
  position: relative;
  align-self: center;
  min-width: 0;
  margin-top: 0;
  border-radius: var(--radius-card, 10px);
  border-color: var(--gold-dim);
  background: color-mix(in srgb, var(--panel-surface) 95%, transparent);
  backdrop-filter: blur(12px);
}

.card .panel-head {
  position: relative;
  padding: 20px 64px 20px clamp(24px, 3vw, 36px);
}

.card .panel-head h2 {
  font-family: var(--font-title);
  font-size: clamp(26px, 3vw, 32px);
  font-weight: 400;
  letter-spacing: 5px;
}

.card__seal {
  position: absolute;
  top: 20px;
  right: 20px;
  display: grid;
  place-items: center;
  width: 34px;
  aspect-ratio: 1;
  border: 1px solid color-mix(in srgb, var(--cinnabar) 66%, transparent);
  color: var(--cinnabar);
  font-family: var(--font-title);
  font-size: 18px;
  line-height: 1;
  transform: rotate(-3deg);
}

.card .panel-body {
  padding: clamp(24px, 3vw, 36px);
}

.card input {
  width: 100%;
  max-width: 100%;
}

.actions {
  display: flex;
  gap: 10px;
  margin-top: 22px;
}

.local-note {
  margin: 0 0 12px;
  color: var(--gold);
}

.actions .btn {
  flex: 1;
  min-width: 0;
}

@media (max-width: 860px) {
  .auth {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
    padding: 20px 0 0;
  }

  .scroll,
  .scroll__inner {
    min-height: 480px;
  }

  .scroll__inner {
    padding: 28px;
  }

  .scroll h1 {
    font-size: 48px;
    letter-spacing: 8px;
  }

  .facts {
    display: none;
  }

  .card {
    width: 100%;
    max-width: 520px;
    justify-self: center;
  }
}

@media (max-width: 480px) {
  .scroll,
  .scroll__inner {
    min-height: 450px;
  }

  .scroll__inner {
    padding: 24px 20px;
  }

  .scroll__eyebrow {
    margin-bottom: 12px;
    letter-spacing: 2px;
  }

  .scroll h1 {
    margin-bottom: 8px;
    font-size: clamp(38px, 12vw, 50px);
    letter-spacing: 6px;
  }

  .scroll__cta {
    min-height: 42px;
    margin-top: 12px;
    padding: 9px 16px;
    letter-spacing: 1px;
  }

  .verse {
    margin-top: 17px;
    font-size: 13px;
    letter-spacing: 1px;
  }

  .scroll__lore {
    padding-top: 28px;
  }

  .scroll__lore::before {
    margin-bottom: 14px;
  }

  .scroll__seal {
    top: 20px;
    right: 20px;
    width: 34px;
    font-size: 20px;
  }

  .card .panel-head {
    padding: 18px 56px 18px 20px;
  }

  .card .panel-head h2 {
    font-size: 23px;
  }

  .card__seal {
    top: 18px;
    right: 18px;
  }

  .card .panel-body {
    padding: 20px;
  }

  .actions {
    flex-direction: column;
  }

  .actions .btn {
    width: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .scroll__art :deep(img),
  .scroll__cta,
  .actions .btn {
    transition: none;
  }
}
</style>
