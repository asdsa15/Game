<script setup lang="ts">
import { ref, watch } from 'vue';
import { natalSceneKey } from '../../scene-assets';
import SceneImage from '../SceneImage.vue';

defineProps<{
  canForge: boolean;
  forms: Record<string, unknown>[];
  elements: ({ id: string } & Record<string, unknown>)[];
  can: (action: string) => boolean;
}>();

const emit = defineEmits<{
  forge: [form: string, element: string, name: string];
  preview: [form: string];
}>();

const form = ref('sword');
const element = ref('metal');
const name = ref('');

watch(
  form,
  (value) => {
    emit('preview', value);
  },
  { immediate: true },
);

const forgeOutline = [
  { step: '壹', title: '择器形', desc: '筑基定形，终身相伴' },
  { step: '贰', title: '定五行', desc: '应合灵根，蕴养被动' },
  { step: '叁', title: '开器域', desc: '温养择路，合道渡劫' },
] as const;
</script>

<template>
  <section class="play-card cp-card cp-forge-card">
    <div class="cp-forge-copy">
      <div class="play-kicker">
        <h3>{{ canForge ? '补铸本命' : '本命未铸 · 诸形图谱' }}</h3>
        <span class="wd-badge" :class="canForge ? 'jade' : 'ink'">
          {{ canForge ? '可立即开炉' : '筑基解锁' }}
        </span>
      </div>
      <p class="note cp-forge-lead">
        {{
          canForge
            ? '本命终身一件，请择定器形、主五行与名号。'
            : '首次仙道筑基成功后可铸；神道不铸仙道本命。点选下方器形可在左侧赏鉴全图。'
        }}
      </p>

      <div v-if="forms.length" class="cp-form-grid" role="group" aria-label="器形图谱">
        <button
          v-for="item in forms"
          :key="String(item.id)"
          type="button"
          class="cp-form-card"
          :class="{ on: form === String(item.id) }"
          :aria-pressed="form === String(item.id)"
          @click="form = String(item.id)"
        >
          <SceneImage :asset-key="natalSceneKey(item.id)" alt="" class="cp-form-thumb" />
          <div class="cp-form-card-copy">
            <div class="cp-form-card-head">
              <b>{{ item.name }}</b>
              <span v-if="item.skill" class="wd-badge gold">{{ item.skill }}</span>
            </div>
            <p class="note" :title="String(item.passive ?? '')">{{ item.passive }}</p>
          </div>
        </button>
      </div>

      <template v-if="canForge">
        <div class="cp-forge-fields">
          <label>
            <span>器形</span>
            <select v-model="form">
              <option v-for="item in forms" :key="String(item.id)" :value="String(item.id)">
                {{ item.name }} · {{ item.skill }}
              </option>
            </select>
          </label>
          <label>
            <span>主五行</span>
            <select v-model="element">
              <option v-for="item in elements" :key="item.id" :value="item.id">
                {{ item.name }}
              </option>
            </select>
          </label>
          <label class="is-full">
            <span>器名</span>
            <input v-model="name" maxlength="12" placeholder="留空则按器形与五行命名" />
          </label>
        </div>
        <button
          type="button"
          class="btn cp-forge-cta"
          data-testid="benming-confirm"
          :disabled="!can('do_bmforge')"
          @click="emit('forge', form, element, name)"
        >
          就此铸成
        </button>
      </template>

      <ol v-else class="cp-forge-steps" aria-label="铸器三步">
        <li v-for="row in forgeOutline" :key="row.step">
          <span class="cp-step-num">{{ row.step }}</span>
          <div>
            <b>{{ row.title }}</b>
            <p class="note">{{ row.desc }}</p>
          </div>
        </li>
      </ol>
    </div>
  </section>
</template>
