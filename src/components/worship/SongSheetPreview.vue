<script setup lang="ts">
import type { AxiosInstance } from 'axios'
import { inject, ref, watch } from 'vue'
import { sheetPath, sheetTypeLabels, type SongSheet } from './songSheets'

const props = defineProps<{ songId: number; sheet: SongSheet }>()
const axios = inject<AxiosInstance>('axios')!
const src = ref('')
const failed = ref(false)
const loading = ref(false)
const retry = ref(0)

watch(() => [props.songId, props.sheet, retry.value] as const, async ([songId, sheet], _, onCleanup) => {
  const controller = new AbortController()
  let url = ''
  onCleanup(() => {
    controller.abort()
    if (url) URL.revokeObjectURL(url)
  })
  src.value = ''
  failed.value = false
  loading.value = true
  try {
    const { data } = await axios.get<Blob>(sheetPath(songId, sheet), {
      responseType: 'blob',
      signal: controller.signal,
    })
    if (await data.slice(0, 5).text() !== '%PDF-') throw new Error('Invalid PDF')
    if (controller.signal.aborted) return
    url = URL.createObjectURL(data.type === 'application/pdf' ? data : new Blob([data], { type: 'application/pdf' }))
    src.value = url
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}, { immediate: true })
</script>

<template>
  <div class="mt-3">
    <p v-if="loading" role="status" class="text-sm text-slate-500">Loading PDF preview…</p>
    <p v-else-if="failed" role="alert" class="text-sm text-red-700">
      Couldn't load this PDF. <button type="button" class="app-link-btn" @click="retry++">Retry</button>
    </p>
    <template v-else-if="src">
      <iframe :src="src" :title="sheetTypeLabels[sheet.type] + ' PDF in ' + sheet.sheetKey" class="h-80 w-full rounded-lg border border-slate-200 bg-white sm:h-96" />
      <a :href="src" target="_blank" rel="noopener noreferrer" class="mt-2 inline-flex text-sm font-medium text-sky-700">Open PDF in new tab</a>
    </template>
  </div>
</template>
