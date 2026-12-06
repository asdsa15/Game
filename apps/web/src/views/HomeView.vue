<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  api,
  ApiError,
  type Board,
  type BoardEntry,
  type RunRecord,
  type SaveSummary,
} from '../api';
import { useSession } from '../stores/session';
import { CLOUD_SLOT, useGame } from '../stores/game';
import { BOARD_LABEL, endingName } from '../endings';
import { btnLabel } from '../copy';
import SceneImage from '../components/SceneImage.vue';
import InkIcon from '../components/InkIcon.vue';
import InkBloom from '../components/InkBloom.vue';
import BrushStroke from '../components/BrushStroke.vue';
import SvgOrnament from '../components/SvgOrnament.vue';
import SaveCodePanel from '../components/SaveCodePanel.vue';
import OfflineCacheButton from '../components/OfflineCacheButton.vue';
import { BRAND_LOGO_URL } from '../brand-art';

const session = useSession();
const game = useGame();
const router = useRouter();

const saves = ref<SaveSummary[]>([]);
const runs = ref<RunRecord[]>([]);
const runTotal = ref(0);
const board = ref<Board>('score');
const boards = reactive<Record<Board, BoardEntry[]>>({ score: [], realm: [], age: [] });
const boardRequests: Record<Board, number> = { score: 0, realm: 0, age: 0 };

const importSlot = ref(0);
const fileInput = ref<HTMLInputElement | null>(null);
const busy = ref(false);
const msg = ref('');
const err = ref('');

const entries = computed(() => boards[board.value]);

type Continuation = {
  status: 'ready' | 'empty' | 'missing';
  source: 'local' | 'cloud' | null;
  text: string;
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function realmName(value: unknown): string {
  const realms = Array.isArray(CONTENT.XIAN_REALMS) ? CONTENT.XIAN_REALMS : [];
  if (typeof value === 'string' && value.trim()) {
    const matched = realms.find(
      (row) => text(record(row).name) === value.trim() || text(record(row).id) === value.trim(),
    );
    return text(record(matched).name) || value.trim();
  }
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return '';
  const index = Number(value);
  if (!Number.isInteger(index) || index < 0) return '';
  return text(record(realms[index]).name);
}

function validAge(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

const continuation = computed<Continuation>(() => {
  const local = game.state;
  if (local) {
    const meta = record(local.domains.meta);
    const cultivate = record(local.domains.cultivate);
    const name = text(meta.name);
    const realm = realmName(cultivate.xRealm);
    const age = cultivate.age;
    const ready = !!name && !!realm && validAge(age);
    return {
      status: ready ? 'ready' : 'missing',
      source: 'local',
      text: ready ? `前缘：${name} · ${realm} · ${age} 岁。` : '前缘已佚。此世重新落笔。',
    };
  }

  const cloud = saves.value.find((save) => save.slot === CLOUD_SLOT);
  if (!cloud) {
    return {
      status: saves.value.length ? 'missing' : 'empty',
      source: null,
      text: saves.value.length ? '前缘已佚。此世重新落笔。' : '前缘未启。渡过此世，来日再续。',
    };
  }

  const name = text(cloud.meta.dao);
  const realm = realmName(cloud.meta.realm);
  const age = cloud.meta.age;
  const ready = !!name && !!realm && validAge(age);
  return {
    status: ready ? 'ready' : 'missing',
    source: 'cloud',
    text: ready ? `前缘：${name} · ${realm} · ${age} 岁。` : '前缘已佚。此世重新落笔。',
  };
});

function fail(e: unknown): void {
  err.value =
    e instanceof ApiError && e.code === 'OFFLINE'
      ? '离线亦可修行。联网后自动合卷。'
      : e instanceof Error
        ? e.message
        : '请求失败';
}

function clear(): void {
  err.value = '';
  msg.value = '';
}

async function loadSaves(): Promise<void> {
  saves.value = (await api.listSaves()).saves;
}

async function loadRuns(): Promise<void> {
  const r = await api.myRuns();
  runs.value = r.runs;
  runTotal.value = r.total;
}

async function loadBoard(): Promise<void> {
  const target = board.value;
  const request = ++boardRequests[target];
  const result = await api.leaderboard(target);
  if (request === boardRequests[target]) boards[target] = result.entries;
}

async function loadAll(): Promise<void> {
  busy.value = true;
  clear();
  try {
    await Promise.all([loadSaves(), loadRuns(), loadBoard()]);
  } catch (e) {
    fail(e);
  } finally {
    busy.value = false;
  }
}

watch(board, () => {
  void loadBoard().catch(fail);
});

onMounted(() => {
  void loadAll();
});

async function onPickFile(ev: Event): Promise<void> {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  clear();
  busy.value = true;
  try {
    const text = await file.text();
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error('文件不是合法 JSON');
    }
    const out = await api.importSave(importSlot.value, raw);
    msg.value = `已导入到槽 ${out.slot}（来源 ${out.migratedFrom}，版本 ${out.version}）`;
    await loadSaves();
  } catch (e) {
    fail(e);
  } finally {
    busy.value = false;
    input.value = '';
  }
}

async function download(slot: number): Promise<void> {
  clear();
  try {
    const d = await api.getSave(slot);
    const envelope = {
      format: 'wendao-save',
      version: 2,
      contentVersion: d.contentVersion,
      savedAt: Date.now(),
      seed: d.seed,
      state: d.state,
      meta: d.meta,
    };
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wendao-save-${slot}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    fail(e);
  }
}

async function remove(slot: number): Promise<void> {
  if (!window.confirm(`删除此卷？\n槽 ${slot} 的存档删除后无法找回。确定删去这一卷吗？`)) return;
  clear();
  try {
    await api.deleteSave(slot);
    await loadSaves();
    msg.value = `槽 ${slot} 已删除`;
  } catch (e) {
    fail(e);
  }
}

async function continueCloud(): Promise<void> {
  clear();
  if (
    game.hasGame &&
    !window.confirm('读取云端？\n读取云端槽 0 会替换本机当前进度。确定舍此取彼吗？')
  )
    return;
  busy.value = true;
  try {
    if (await game.loadCloud()) await router.push('/play');
    else err.value = game.cloudError || '云端尚无此卷，本机进度仍在。';
  } catch (e) {
    fail(e);
  } finally {
    busy.value = false;
  }
}

async function continueEcho(): Promise<void> {
  if (continuation.value.source === 'cloud') {
    await continueCloud();
    return;
  }
  await router.push('/play');
}

function viewCurrentSave(): void {
  const reduced =
    typeof globalThis.matchMedia === 'function' &&
    globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.getElementById('saves-title')?.scrollIntoView({
    behavior: reduced ? 'auto' : 'smooth',
    block: 'start',
  });
}

async function logout(): Promise<void> {
  await session.logout();
  await router.replace({ name: 'auth' });
}

const fmtTime = (iso: string): string =>
  new Date(iso).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

const metaText = (m: Record<string, unknown>): string => {
  const parts: string[] = [];
  if (typeof m.dao === 'string') parts.push(m.dao);
  const realm = realmName(m.realm);
  if (realm) parts.push(realm);
  if (typeof m.age === 'number') parts.push(`${m.age} 岁`);
  return parts.join(' · ') || '—';
};
</script>

<template>
  <div class="home">
    <section class="hero" aria-labelledby="home-title">
      <SceneImage class="hero__art" asset-key="front_cover_main" eager />
      <div class="hero__wash" aria-hidden="true"></div>
      <InkBloom />
      <SvgOrnament name="corner_cloud" class="hero__corner" />

      <div class="hero__top">
        <div class="identity">
          <span class="identity__label">道友</span>
          <div class="identity__text">
            <b data-testid="home-user-name">{{ session.user?.nickname }}</b>
            <span class="note">　{{ session.user?.email }}</span>
          </div>
        </div>
        <div class="hero__tools">
          <button class="btn ghost sm" @click="logout">登出</button>
          <RouterLink v-if="session.user?.role === 'admin'" class="btn ghost sm" to="/admin">
            内容管理
          </RouterLink>
        </div>
      </div>

      <div class="hero__content">
        <div class="hero__copy">
          <p class="hero__eyebrow">
            <span aria-hidden="true"></span>
            <SvgOrnament name="divider_cloud" class="hero__divider" />
            山河入卷 · 一念问道
          </p>
          <div class="hero__brand">
            <img class="hero__logo" :src="BRAND_LOGO_URL" alt="问道长生道印" />
            <h1 id="home-title">问道长生</h1>
          </div>
          <BrushStroke tone="gold" class="hero__brush" />
          <p class="hero__tagline">一念入山河，回首已千年；此去蓬莱路，问道即长生。</p>
          <div class="hero__actions">
            <!-- 规格 §6.1 / 终审 §5.1：主按钮按存档状态只留一个语义，不再并行两个「继续」。 -->
            <button
              v-if="continuation.status === 'ready'"
              class="btn hero__cta"
              type="button"
              :disabled="busy"
              @click="continueEcho"
            >
              {{ btnLabel('btn.continue', '续此前缘') }}
            </button>
            <RouterLink v-else class="btn hero__cta" to="/play" data-testid="home-start">
              {{ btnLabel('btn.start', '开始一世') }}
            </RouterLink>
            <button class="btn hero__continue" :disabled="busy" @click="continueCloud">
              从云端继续（槽 {{ CLOUD_SLOT }}）
            </button>
          </div>
        </div>

        <aside
          class="echo wd-section"
          :class="`echo--${continuation.status}`"
          aria-labelledby="echo-title"
        >
          <div class="echo__head">
            <span class="wd-badge cinnabar echo__seal" aria-hidden="true">缘</span>
            <div class="echo__heading">
              <p class="echo__eyebrow">上一世</p>
              <h2 id="echo-title">前缘</h2>
            </div>
          </div>
          <p class="echo__text">{{ continuation.text }}</p>
          <div v-if="continuation.status === 'ready'" class="echo__actions">
            <!-- 继续入口已上移到主按钮，此处只留「查看」，避免同一动作出现两次。 -->
            <button class="btn ghost sm" type="button" @click="viewCurrentSave">查看此世</button>
          </div>
        </aside>
      </div>
    </section>

    <p v-if="err" class="err notice" role="alert">{{ err }}</p>
    <p v-else-if="msg" class="ok notice" role="status">{{ msg }}</p>

    <div class="chapters" aria-label="仙途卷宗">
      <!-- 第一回 · 云存档 -->
      <section class="chapter wd-section" aria-labelledby="saves-title">
        <div class="chapter__mast">
          <SceneImage class="chapter__art" asset-key="front_scene_dongfu" />
          <div class="chapter__wash" aria-hidden="true"></div>
          <div class="chapter__heading">
            <span class="chapter__seal" aria-hidden="true">
              <InkIcon name="base" :size="24" />
              <small>01</small>
            </span>
            <div>
              <p class="chapter__eyebrow">洞天藏机 · 四槽续道</p>
              <h2 id="saves-title">存档洞天</h2>
              <BrushStroke tone="gold" line class="chapter__line" />
              <p class="hint">云存档 · 共 {{ saves.length }} 槽　·　导入支持旧版 wxcs3-save</p>
            </div>
          </div>
        </div>
        <div class="panel-body wd-section-body">
          <div v-if="saves.length" class="table-scroll">
            <table>
              <caption class="sr-only">
                云存档槽位
              </caption>
              <thead>
                <tr>
                  <th>槽</th>
                  <th>道号 / 境界 / 年岁</th>
                  <th class="chapter__optional">版本</th>
                  <th class="chapter__optional">种子</th>
                  <th>更新</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr v-for="s in saves" :key="s.slot">
                  <td class="num" data-label="槽">{{ s.slot }}</td>
                  <td data-label="道号 / 境界 / 年岁">{{ metaText(s.meta) }}</td>
                  <td class="num chapter__optional" data-label="版本">v{{ s.version }}</td>
                  <td class="num note chapter__optional" data-label="种子">{{ s.seed }}</td>
                  <td class="num note" data-label="更新">{{ fmtTime(s.updatedAt) }}</td>
                  <td class="ops" data-label="操作">
                    <button class="btn ghost sm" @click="download(s.slot)">导出</button>
                    <button class="btn danger sm" @click="remove(s.slot)">删除</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="empty" data-mark="府">
            还没有存档。游戏端存档后可同步上来，或导入旧档。
          </div>

          <div class="import">
            <div class="field">
              <label for="slot">导入到槽位</label>
              <select id="slot" v-model.number="importSlot">
                <option v-for="n in 4" :key="n - 1" :value="n - 1">{{ n - 1 }}</option>
              </select>
            </div>
            <div class="field grow">
              <label for="file">选择存档文件（.json）</label>
              <input
                id="file"
                ref="fileInput"
                type="file"
                accept=".json,application/json"
                @change="onPickFile"
              />
            </div>
          </div>
          <p class="note">导入会<strong>覆盖</strong>目标槽位。想保留原档，先导出。</p>
          <SaveCodePanel @imported="router.push('/play')" />
          <OfflineCacheButton />
        </div>
      </section>

      <!-- 第二回 · 结局上报 -->
      <section class="chapter wd-section" aria-labelledby="lives-title">
        <div class="chapter__mast">
          <SceneImage class="chapter__art" asset-key="front_scene_fangshi" />
          <div class="chapter__wash" aria-hidden="true"></div>
          <div class="chapter__heading">
            <span class="chapter__seal" aria-hidden="true">
              <InkIcon name="person" :size="24" />
              <small>02</small>
            </span>
            <div>
              <p class="chapter__eyebrow">红尘回望 · 一世一证</p>
              <h2 id="lives-title">前世今生</h2>
              <p class="hint">结局记录 · 仅展示服务端重放验证通过的人生</p>
            </div>
          </div>
        </div>
        <div class="panel-body wd-section-body">
          <p class="note">
            结局需在游戏结束页自动上报；服务端会重放完整命令链，篡改结局、境界或寿元将被拒绝。
          </p>

          <div v-if="runs.length" class="mine">
            <div class="note">共 {{ runTotal }} 次人生，最近 {{ runs.length }} 条：</div>
            <div class="table-scroll">
              <table>
                <caption class="sr-only">
                  已验证的人生结局
                </caption>
                <thead>
                  <tr>
                    <th>结局</th>
                    <th>境界</th>
                    <th>寿元</th>
                    <th>得分</th>
                    <th class="chapter__optional">时间</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="r in runs" :key="r.id">
                    <td data-label="结局">{{ endingName(r.ending) }}</td>
                    <td class="num" data-label="境界">{{ realmName(r.realm) || r.realm }}</td>
                    <td class="num" data-label="寿元">{{ r.age }}</td>
                    <td class="num" data-label="得分">{{ r.score }}</td>
                    <td class="num note chapter__optional" data-label="时间">
                      {{ fmtTime(r.endedAt) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <p v-else class="empty" data-mark="世"><b>此世未完</b><br />结局未定，笔墨尚在手中。</p>
        </div>
      </section>

      <!-- 第三回 · 榜单 -->
      <section class="chapter wd-section" aria-labelledby="board-title">
        <div class="chapter__mast">
          <SceneImage class="chapter__art" asset-key="front_scene_xianmeng_hunyuan" />
          <div class="chapter__wash" aria-hidden="true"></div>
          <div class="chapter__heading">
            <span class="chapter__seal" aria-hidden="true">
              <InkIcon name="authority" :size="24" />
              <small>03</small>
            </span>
            <div>
              <p class="chapter__eyebrow">仙盟列位 · 众生留名</p>
              <h2 id="board-title">群仙谱</h2>
              <p class="hint">榜单 · 每人只取最好的一条</p>
            </div>
          </div>
        </div>
        <div class="panel-body wd-section-body">
          <div class="tabs wd-chips">
            <span
              v-for="b in ['score', 'realm', 'age'] as Board[]"
              :key="b"
              class="tab wd-chip"
              :class="{ on: board === b }"
              @click="board = b"
              >{{ BOARD_LABEL[b] }}</span
            >
          </div>
          <div v-if="entries.length" class="table-scroll board-table">
            <table>
              <caption class="sr-only">
                群仙谱排行榜
              </caption>
              <thead>
                <tr>
                  <th>#</th>
                  <th>道号</th>
                  <th class="chapter__optional">结局</th>
                  <th>境界</th>
                  <th>寿元</th>
                  <th>得分</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="e in entries" :key="e.rank">
                  <td class="num" data-label="名次">{{ e.rank }}</td>
                  <td data-label="道号">{{ e.nickname }}</td>
                  <td class="chapter__optional" data-label="结局">{{ endingName(e.ending) }}</td>
                  <td class="num" data-label="境界">{{ realmName(e.realm) || e.realm }}</td>
                  <td class="num" data-label="寿元">{{ e.age }}</td>
                  <td class="num" data-label="得分">{{ e.score }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-else class="empty" data-mark="谱">榜上还没有人。先上报一次结局。</div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.home {
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-width: 0;
}

/* 封面不是横幅装饰，而是首页的第一幕。 */
.hero {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: clamp(560px, 50vw, 620px);
  padding: 22px clamp(22px, 4vw, 44px) 38px;
  overflow: hidden;
  border: 1px solid var(--gold-dim);
  border-radius: var(--radius-soft);
  background: #1c241f;
  color: #f6ecd2;
  box-shadow: var(--shadow-ink);
}

.hero::after {
  content: '';
  position: absolute;
  inset: 10px;
  z-index: 2;
  border: 1px solid rgba(216, 180, 106, 0.26);
  pointer-events: none;
}

.hero__art,
.chapter__art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}

.hero__art {
  z-index: -3;
}

.hero__art :deep(img) {
  object-position: center;
}

.hero__wash {
  position: absolute;
  inset: 0;
  z-index: -2;
  background:
    linear-gradient(
      90deg,
      rgba(17, 23, 19, 0.9),
      rgba(17, 23, 19, 0.54) 48%,
      rgba(17, 23, 19, 0.12)
    ),
    linear-gradient(0deg, rgba(17, 23, 19, 0.9), transparent 66%),
    linear-gradient(180deg, rgba(17, 23, 19, 0.48), transparent 42%);
}

.hero__top {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.identity {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.identity__label {
  flex: none;
  padding: 3px 5px;
  border: 1px solid rgba(229, 138, 127, 0.72);
  color: #f2c5b9;
  font-size: 12px;
  line-height: 1.45;
  letter-spacing: 2px;
  writing-mode: vertical-rl;
}

.identity__text {
  display: flex;
  flex-wrap: wrap;
  min-width: 0;
}

.identity__text b {
  color: #fff4dc;
  font-family: var(--font-title);
  font-size: 17px;
  font-weight: 400;
  letter-spacing: 2px;
}

.identity__text .note {
  color: rgba(246, 236, 210, 0.7);
  overflow-wrap: anywhere;
}

.hero__tools {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.hero__tools :deep(.btn.ghost) {
  border-color: rgba(246, 236, 210, 0.3);
  background: rgba(20, 27, 22, 0.42);
  color: #f6ecd2;
  backdrop-filter: blur(8px);
}

.hero__tools :deep(.btn.ghost:hover) {
  border-color: rgba(216, 180, 106, 0.7);
  background: rgba(20, 27, 22, 0.72);
}

.hero__content {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(270px, 320px);
  gap: clamp(24px, 4vw, 56px);
  align-items: end;
  width: 100%;
  padding-top: 58px;
}

.hero__copy {
  min-width: 0;
  max-width: 720px;
}

.hero__eyebrow {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 12px;
  color: #e2c386;
  font-size: 12px;
  letter-spacing: 4px;
}

.hero__eyebrow span {
  width: 28px;
  height: 1px;
  background: currentColor;
}

.hero__divider {
  width: 42px;
  height: 14px;
  color: var(--gold-bright);
  opacity: 0.8;
}

.hero__corner {
  position: absolute;
  top: 14px;
  right: 14px;
  z-index: 1;
  width: 36px;
  height: 36px;
  color: var(--gold-bright);
  opacity: 0.62;
  pointer-events: none;
}
.hero__brush {
  width: min(260px, 62vw);
  margin-top: 8px;
  opacity: 0.72;
}
.chapter__line {
  width: 160px;
  margin-top: 4px;
}

.hero__brand {
  display: flex;
  align-items: center;
  gap: clamp(12px, 2vw, 22px);
}
.hero__logo {
  flex: none;
  width: clamp(58px, 7vw, 82px);
  aspect-ratio: 1;
  border: 1px solid rgba(216, 180, 106, 0.42);
  border-radius: 50%;
  object-fit: cover;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
}

.hero h1 {
  margin: 0;
  color: #fff3d6;
  font-family: var(--font-title);
  font-size: clamp(64px, 8.5vw, 104px);
  font-weight: 400;
  line-height: 1.08;
  letter-spacing: 0.12em;
  text-shadow: 0 4px 26px rgba(0, 0, 0, 0.42);
}

.hero__tagline {
  max-width: 620px;
  margin: 18px 0 0;
  color: rgba(246, 236, 210, 0.86);
  font-size: 15px;
  line-height: 2;
  letter-spacing: 2px;
}

.hero__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 26px;
}

.hero__cta,
.hero__continue {
  min-height: 50px;
  padding: 12px 26px;
  letter-spacing: 2px;
}

.hero__cta {
  border-color: var(--gold-bright);
  background-color: var(--gold-bright);
  color: var(--button-ink);
  font-family: var(--font-title);
  font-size: 18px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.28);
}

.hero__continue {
  border-color: rgba(246, 236, 210, 0.42);
  background: rgba(20, 27, 22, 0.48);
  color: #f6ecd2;
  backdrop-filter: blur(8px);
}

.hero__continue:hover:not(:disabled) {
  border-color: var(--gold-bright);
  background: rgba(20, 27, 22, 0.76);
}

.hero__continue:focus-visible,
.hero__cta:focus-visible {
  outline: 2px solid var(--gold-bright);
  outline-offset: 3px;
}

.echo {
  display: flex;
  flex-direction: column;
  gap: 14px;
  align-self: end;
  min-width: 0;
  padding: 20px;
  color: var(--ink);
}

.echo__head {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.echo__seal {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  font-family: var(--font-title);
  font-size: 19px;
  line-height: 1;
}

.echo__heading {
  min-width: 0;
}

.echo__eyebrow {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 2px;
}

.echo__heading h2 {
  margin: 0;
  color: var(--strong);
  font-family: var(--font-title);
  font-size: 25px;
  font-weight: 400;
  line-height: 1.25;
  letter-spacing: 4px;
}

.echo__text {
  margin: 0;
  color: var(--ink);
  font-size: 14px;
  line-height: 1.85;
  overflow-wrap: anywhere;
}

.echo__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.echo__cta {
  flex: 1 1 140px;
  min-height: 44px;
}

.notice {
  margin: 0;
  padding: 10px 14px;
  border-left: 2px solid currentColor;
  border-radius: var(--radius-soft);
  background: var(--panel-surface);
}

/* 三回卷宗：图像只做章回封面，数据始终落在可读的纸面上。 */
.chapters {
  display: flex;
  gap: 14px;
  min-width: 0;
  padding-bottom: 8px;
  overflow-x: auto;
  overscroll-behavior-inline: contain;
  scroll-snap-type: inline mandatory;
  scroll-padding-inline: 2px;
}

.chapter {
  flex: 0 0 min(86vw, 370px);
  min-width: 0;
  margin: 0;
  scroll-snap-align: start;
}

.chapter + .chapter {
  margin-top: 0;
}

.chapter__optional {
  display: none;
}

@media (min-width: 1081px) {
  .chapters {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
    padding-bottom: 0;
    overflow: visible;
  }

  .chapter {
    min-width: 0;
  }
}

.chapter__mast {
  position: relative;
  isolation: isolate;
  min-height: 136px;
  overflow: hidden;
  background: #202820;
}

.chapter__art {
  z-index: -2;
}

.chapter__art :deep(img) {
  object-position: center 48%;
}

.chapter__wash {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(
    90deg,
    rgba(20, 27, 22, 0.92),
    rgba(20, 27, 22, 0.58) 62%,
    rgba(20, 27, 22, 0.24)
  );
}

.chapter__heading {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
  padding: 20px clamp(16px, 2.5vw, 24px);
}

.chapter__seal {
  display: grid;
  grid-template-rows: 1fr auto;
  place-items: center;
  flex: none;
  width: 46px;
  height: 52px;
  padding: 5px 0 4px;
  border: 1px solid rgba(226, 195, 134, 0.76);
  border-radius: 50%;
  background: rgba(160, 63, 52, 0.82);
  color: #ffe5cf;
  font-family: var(--font-title);
  font-size: 23px;
  line-height: 1;
  transform: rotate(-3deg);
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.2);
}

.chapter__seal small {
  font-family: var(--font-body);
  font-size: 8px;
  letter-spacing: 1px;
  line-height: 1;
}

.chapter__heading > div {
  min-width: 0;
}

.chapter__eyebrow {
  margin: 0 0 2px;
  color: #dfc48e;
  font-size: 12px;
  letter-spacing: 3px;
}

.chapter h2 {
  margin: 0 0 3px;
  color: #fff3da;
  font-family: var(--font-title);
  font-size: 28px;
  font-weight: 400;
  line-height: 1.3;
  letter-spacing: 4px;
}

.chapter .hint {
  margin: 0;
  color: rgba(246, 236, 210, 0.72);
}

.chapter .panel-body {
  padding: 16px clamp(12px, 2vw, 18px) 18px;
}

.table-scroll {
  width: 100%;
  min-width: 0;
  overflow-x: auto;
}

.sr-only {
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

.mine {
  margin-top: 18px;
}

.board-table {
  margin-top: 16px;
}

.ops {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: flex-end;
}

.import {
  display: flex;
  gap: 12px;
  margin-top: 16px;
  align-items: flex-end;
  flex-wrap: wrap;
}

.import .field {
  min-width: 0;
  margin-bottom: 0;
}

.import .field:not(.grow) {
  flex: 0 0 108px;
}

.import .grow {
  flex: 1 1 260px;
}

.field input,
.field select {
  width: 100%;
  max-width: 100%;
}

.chapter .empty {
  padding: 28px 16px;
  background: var(--ink-wash);
}

.chapter .empty::before {
  content: attr(data-mark);
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  margin: 0 auto 9px;
  border: 1px solid var(--gold-dim);
  border-radius: 50%;
  color: var(--gold);
  font-family: var(--font-title);
  font-size: 18px;
  line-height: 1;
}

@media (max-width: 720px) {
  .hero {
    min-height: 680px;
    padding: 20px;
  }

  .hero__top {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
  }

  .hero__tools {
    justify-content: flex-start;
  }

  .hero__content {
    grid-template-columns: minmax(0, 1fr);
    gap: 24px;
    padding-top: 36px;
  }

  .echo {
    width: 100%;
    max-width: 520px;
  }

  .chapter__heading {
    padding: 21px 18px;
  }

  .chapter h2 {
    font-size: 27px;
    letter-spacing: 4px;
  }
}

@media (max-width: 600px) {
  .hero {
    min-height: 720px;
    padding: 18px;
  }

  .hero h1 {
    font-size: clamp(50px, 15vw, 64px);
    letter-spacing: 0.08em;
  }

  .hero__logo {
    width: 54px;
  }

  .hero__eyebrow {
    letter-spacing: 2px;
  }

  .hero__tagline {
    font-size: 13px;
    letter-spacing: 1px;
  }

  .identity__text {
    display: block;
  }

  .identity__text .note {
    display: block;
    margin-top: 2px;
  }

  .hero__actions {
    flex-direction: column;
    align-items: stretch;
  }

  .hero__cta,
  .hero__continue {
    width: 100%;
  }

  .echo {
    padding: 18px;
  }

  .echo__actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  .echo__actions .btn {
    width: 100%;
  }

  .chapter__mast {
    min-height: 128px;
  }

  .chapter__heading {
    align-items: flex-start;
    gap: 12px;
    padding: 20px 14px;
  }

  .chapter__seal {
    width: 40px;
    height: 46px;
    margin-top: 4px;
    font-size: 19px;
  }

  .chapter h2 {
    font-size: 25px;
    letter-spacing: 3px;
  }

  .chapter__eyebrow {
    letter-spacing: 2px;
  }

  .chapter .panel-body {
    padding: 14px;
  }

  /* 小屏保留 table 语义，把每一行展开为带字段名的记录。 */
  .table-scroll {
    overflow: visible;
  }

  .table-scroll table,
  .table-scroll tbody {
    display: block;
    width: 100%;
  }

  .table-scroll thead {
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

  .table-scroll tr {
    display: block;
    padding: 12px 0;
    border-bottom: 1px solid var(--edge);
  }

  .table-scroll tbody tr:last-child {
    border-bottom: 0;
  }

  .table-scroll td {
    display: grid;
    grid-template-columns: 6.5em minmax(0, 1fr);
    gap: 10px;
    padding: 4px 0;
    border: 0;
    background: transparent;
    text-align: left;
    overflow-wrap: anywhere;
  }

  .table-scroll td::before {
    content: attr(data-label);
    color: var(--muted);
    font-size: 12px;
    font-weight: 400;
    letter-spacing: 0.5px;
  }

  .table-scroll tbody td:first-child {
    color: inherit;
    font-weight: 400;
  }

  .table-scroll td.ops {
    display: flex;
    padding-top: 8px;
  }

  .table-scroll td.ops::before {
    display: none;
  }

  .ops {
    justify-content: flex-start;
  }

  .import .field:not(.grow),
  .import .grow {
    flex-basis: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero__art :deep(img),
  .chapter__art :deep(img),
  .hero__cta,
  .hero__continue,
  .hero__tools :deep(.btn),
  .echo__actions :deep(.btn) {
    transition: none;
  }
}
</style>
