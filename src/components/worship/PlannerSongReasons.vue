<script setup lang="ts">
import { tr } from '@/i18n'
import { inject, ref } from 'vue'
import type { AxiosInstance } from 'axios'
import SongLabelReport from './SongLabelReport.vue'
import type { SongClassification } from '@/views/Worship/songClassification'

const props = defineProps<{ songId: number }>()
const axios = inject<AxiosInstance>('axios')!
const data = ref<Partial<SongClassification> | null>(null)
const loading = ref(false)
const error = ref(false)

async function load() {
  if (loading.value || data.value) return
  loading.value = true
  error.value = false
  try {
    data.value = (await axios.get<Partial<SongClassification>>(`/song/${props.songId}`)).data
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}
function onToggle(event: Event) {
  if ((event.currentTarget as HTMLDetailsElement).open) void load()
}
</script>

<template>
  <details class="mt-2" @toggle="onToggle">
    <summary class="w-fit cursor-pointer rounded text-xs font-semibold text-indigo-700 focus-visible:outline-2">{{ tr('View reasons') }}</summary>
    <div class="mt-2">
      <p v-if="loading" role="status" class="text-sm text-slate-600">{{ tr('Loading reasons…') }}</p>
      <p v-else-if="error" role="alert" class="text-sm text-rose-700">{{ tr('Couldn’t load reasons.') }}
        <button type="button" class="font-semibold underline" @click="load">{{ tr('Try again') }}</button>
      </p>
      <SongLabelReport v-else-if="data" :classification="data" />
    </div>
  </details>
</template>
