<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { runtimeContent as CONTENT } from '@wendao/content';
import {
  api,
  ApiError,
  type Board,
  type BoardEntry,
  type LeaderboardTrack,
  type RunRecord,
  type SaveSummary,
} from '../api';
import { useSession } from '../stores/session';
import { CLOUD_SLOT, useGame } from '../stores/game';
import { btnLabel } from '../copy';
import SceneImage from '../components/SceneImage.vue';
import InkBloom from '../components/InkBloom.vue';
import BrushStroke from '../components/BrushStroke.vue';
import SvgOrnament from '../components/SvgOrnament.vue';
import SaveSlotList from './home/SaveSlotList.vue';
import RunHistoryCard from './home/RunHistoryCard.vue';
import LeaderboardCard from './home/LeaderboardCard.vue';
import { BRAND_LOGO_URL } from '../brand-art';
import './home/home-view.css';

const session = useSession();
const game = useGame();
const router = useRouter();

const saves = ref<SaveSummary[]>([]);
const runs = ref<RunRecord[]>([]);
const runTotal = ref(0);
const board = ref<Board>('score');
const track = ref<LeaderboardTrack>('fair');
type HomeSection = 'saves' | 'runs' | 'board';
const section = ref<HomeSection>('saves');
const boards = reactive<Record<string, BoardEntry[]>>({});
const boardRequests: Record<string, number> = {};

const busy = ref(false);
const msg = ref('');
const err = ref('');

const entries = computed(() => boards[`${track.value}:${board.value}`] ?? []);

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
  const targetTrack = track.value;
  const key = `${targetTrack}:${target}`;
  const request = (boardRequests[key] = (boardRequests[key] ?? 0) + 1);
  const result = await api.leaderboard(target, 20, targetTrack);
  if (request === boardRequests[key]) boards[key] = result.entries;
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

watch([board, track], () => {
  void loadBoard().catch(fail);
});

onMounted(() => {
  void loadAll();
});

async function onPickFile(slot: number, ev: Event): Promise<void> {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  clear();
  busy.value = true;
  try {
    const fileText = await file.text();
    let raw: unknown;
    try {
      raw = JSON.parse(fileText);
    } catch {
      throw new Error('文件不是合法 JSON');
    }
    const out = await api.importSave(slot, raw);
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
  section.value = 'saves';
  void nextTick(() => {
    const reduced =
      typeof globalThis.matchMedia === 'function' &&
      globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('saves-title')?.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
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
      <nav class="home-tabs wd-chips" role="tablist" aria-label="仙途卷宗">
        <button
          type="button"
          role="tab"
          class="tab wd-chip home-tab"
          :class="{ on: section === 'saves' }"
          :aria-selected="section === 'saves'"
          data-testid="home-section-saves"
          @click="section = 'saves'"
        >
          存档洞天 <small>{{ saves.length }}</small>
        </button>
        <button
          type="button"
          role="tab"
          class="tab wd-chip home-tab"
          :class="{ on: section === 'runs' }"
          :aria-selected="section === 'runs'"
          data-testid="home-section-runs"
          @click="section = 'runs'"
        >
          前世今生 <small>{{ runTotal }}</small>
        </button>
        <button
          type="button"
          role="tab"
          class="tab wd-chip home-tab"
          :class="{ on: section === 'board' }"
          :aria-selected="section === 'board'"
          data-testid="home-section-board"
          @click="section = 'board'"
        >
          群仙谱 <small>{{ entries.length }}</small>
        </button>
      </nav>
      <SaveSlotList
        v-show="section === 'saves'"
        :saves="saves"
        :meta-text="metaText"
        :fmt-time="fmtTime"
        @download="download"
        @remove="remove"
        @pick-file="onPickFile"
        @imported="router.push('/play')"
      />
      <RunHistoryCard
        v-show="section === 'runs'"
        :runs="runs"
        :run-total="runTotal"
        :realm-name="realmName"
        :fmt-time="fmtTime"
      />
      <LeaderboardCard
        v-show="section === 'board'"
        v-model:board="board"
        v-model:track="track"
        :entries="entries"
        :realm-name="realmName"
      />
    </div>
  </div>
</template>
