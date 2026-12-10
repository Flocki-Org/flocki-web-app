<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { axios } from '@/axios'
import { gatherBookletSheets, type BookletEntry } from './songBooklet'
import { sheetTypes, sheetTypeLabels, type SheetType } from './songSheets'

const props = defineProps<{ title: string; loadEntries: () => BookletEntry[] | Promise<BookletEntry[]>; disabled?: boolean }>()
const busy = ref<SheetType | null>(null)
const error = ref('')
const missing = ref<string[]>([])
const partial = ref<{ files: ArrayBuffer[]; type: SheetType; title: string } | null>(null)
let active: AbortController | undefined
watch(() => [props.title, props.loadEntries], () => {
  missing.value = []
  partial.value = null
  error.value = ''
})
onBeforeUnmount(() => active?.abort())

async function save(files: ArrayBuffer[], type: SheetType, title: string, signal: AbortSignal) {
  const { composeSongBooklet } = await import('./songBookletPdf')
  const pdf = await composeSongBooklet(files, title + ' - ' + sheetTypeLabels[type])
  if (signal.aborted) return
  const url = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 120)} - ${sheetTypeLabels[type]}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

async function download(type: SheetType, availableOnly = false) {
  if (busy.value || props.disabled) return
  const choice = availableOnly ? partial.value : null
  const title = choice?.title ?? props.title
  const controller = new AbortController()
  active = controller
  busy.value = type
  error.value = ''
  if (!choice) { missing.value = []; partial.value = null }
  try {
    const result = choice ?? await gatherBookletSheets(axios, await props.loadEntries(), type, controller.signal)
    if ('missing' in result && result.missing.length) {
      missing.value = result.missing
      partial.value = result.files.length ? { files: result.files, type, title } : null
      return
    }
    await save(result.files, type, title, controller.signal)
    partial.value = null
  } catch (e) {
    if (!controller.signal.aborted) {
      error.value = e instanceof Error && !('isAxiosError' in e) ? e.message : "Couldn't get the private song sheets. Try again."
    }
  } finally { busy.value = null }
}
</script>

<template>
  <section class="app-panel app-panel-pad space-y-3 py-4" aria-label="Song booklets">
    <h2>Song booklets</h2>
    <div class="flex flex-wrap gap-3">
      <button v-for="type in sheetTypes" :key="type" class="app-link-btn" type="button"
        :disabled="Boolean(busy) || disabled" @click="download(type)">{{ sheetTypeLabels[type] }} PDF</button>
    </div>
    <p v-if="busy" role="status" class="text-sm text-slate-600">Preparing {{ sheetTypeLabels[busy] }} booklet…</p>
    <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
    <div v-if="missing.length" role="status" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
      <p>No matching sheet for:</p>
      <ul class="list-disc pl-5"><li v-for="song in missing" :key="song">{{ song }}</li></ul>
      <button v-if="partial" type="button" class="app-link-btn mt-2" :disabled="Boolean(busy) || disabled"
        @click="download(partial.type, true)">Download available sheets only</button>
    </div>
  </section>
</template>
