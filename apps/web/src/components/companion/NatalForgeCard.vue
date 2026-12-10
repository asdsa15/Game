<script setup lang="ts">
import { computed, ref } from 'vue';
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
}>();

const form = ref('sword');
const element = ref('metal');
const name = ref('');
const previewNatalScene = computed(() => natalSceneKey(form.value));
</script>

<template>
  <section class="panel cp-card cp-forge-card">
    <div class="cp-forge-layout">
      <SceneImage :asset-key="previewNatalScene" eager class="cp-forge-art" />
      <div class="cp-forge-copy">
        <h3>{{ canForge ? '补铸本命' : '本命未铸' }}</h3>
        <p v-if="!canForge">首次仙道筑基成功后可铸；神道不铸仙道本命。</p>
        <template v-else>
          <label
            >器形
            <select v-model="form">
              <option v-for="item in forms" :key="String(item.id)" :value="String(item.id)">
                {{ item.name }} · {{ item.skill }}
              </option>
            </select></label
          >
          <label
            >主五行
            <select v-model="element">
              <option v-for="item in elements" :key="item.id" :value="item.id">
                {{ item.name }}
              </option>
            </select></label
          >
          <label
            >器名 <input v-model="name" maxlength="12" placeholder="留空则按器形与五行命名"
          /></label>
          <p>{{ forms.find((item) => item.id === form)?.passive }}</p>
          <button
            type="button"
            class="btn"
            data-testid="benming-confirm"
            :disabled="!can('do_bmforge')"
            @click="emit('forge', form, element, name)"
          >
            就此铸成
          </button>
        </template>
      </div>
    </div>
  </section>
</template>
