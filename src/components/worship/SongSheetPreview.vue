<script setup lang="ts">
import { tr } from '@/i18n'
import type { AxiosInstance } from 'axios'
import { computed, inject, ref, watch } from 'vue'
import SongSheetViewer from './SongSheetViewer.vue'
import { openPdfDocument, renderPdfThumbnail } from './pdfDocument'
import { sheetPath, sheetTypeLabels, type SongSheet } from './songSheets'

const props = defineProps<{ songId: number; sheet: SongSheet }>()
const axios = inject<AxiosInstance>('axios')!
const src = ref('')
const preview = ref('')
const pageCount = ref(0)
const failed = ref(false)
const loading = ref(false)
const retry = ref(0)
const viewing = ref(false)
const label = computed(() => sheetTypeLabels[props.sheet.type] + ' PDF in ' + props.sheet.sheetKey)
const pageLabel = computed(() => pageCount.value === 1 ? '1 page' : pageCount.value ? pageCount.value + ' pages' : '')

watch(() => [props.songId, props.sheet, retry.value] as const, async ([songId, sheet], _, onCleanup) => {
  const controller = new AbortController()
  let url = ''
  let disposePdf: (() => Promise<void>) | undefined
  function releasePdf() {
    const dispose = disposePdf
    disposePdf = undefined
    void dispose?.()
  }
  onCleanup(() => {
    controller.abort()
    releasePdf()
    if (url) URL.revokeObjectURL(url)
    viewing.value = false
  })
  src.value = ''
  preview.value = ''
  pageCount.value = 0
  failed.value = false
  loading.value = true

  try {
    const { data } = await axios.get<Blob>(sheetPath(songId, sheet), {
      responseType: 'blob',
      signal: controller.signal,
    })
    if (await data.slice(0, 5).text() !== '%PDF-') throw new Error(tr('Invalid PDF'))
    if (controller.signal.aborted) return
    url = URL.createObjectURL(data.type === 'application/pdf' ? data : new Blob([data], { type: 'application/pdf' }))
    src.value = url

    const bytes = await data.arrayBuffer()
    if (controller.signal.aborted) return
    const opened = await openPdfDocument(bytes)
    disposePdf = opened.destroy
    pageCount.value = opened.pdf.numPages
    const thumbnail = await renderPdfThumbnail(opened.pdf)
    if (!controller.signal.aborted) preview.value = thumbnail
  } catch {
    // A PDF that downloads correctly should still open if thumbnail rendering fails.
    if (!controller.signal.aborted && !url) failed.value = true
  } finally {
    releasePdf()
    if (!controller.signal.aborted) loading.value = false
  }
}, { immediate: true })
</script>

<template>
  <div class="mt-3">
    <p v-if="failed" role="alert" class="text-sm text-red-700">
      {{ tr('Couldn\'t load this PDF.') }} <button type="button" class="app-link-btn" @click="retry++">{{ tr('Retry') }}</button>
    </p>
    <button
      v-else-if="src"
      type="button"
      class="group relative block w-full overflow-hidden rounded-xl bg-slate-100 text-left ring-1 ring-slate-200/80 transition hover:ring-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
      :aria-label="tr('View ') + label"
      @click="viewing = true"
    >
      <div class="flex aspect-[3/4] max-h-72 items-center justify-center bg-[radial-gradient(circle_at_top,_#f8fafc,_#e2e8f0)] p-4">
        <img
          v-if="preview"
          :src="preview"
          :alt="tr('First page of ') + label"
          class="max-h-full max-w-full rounded-[2px] bg-white object-contain shadow-[0_10px_30px_rgba(15,23,42,0.16)] ring-1 ring-black/5"
        />
        <span v-else class="rounded-md bg-white px-3 py-2 text-xs font-semibold tracking-wide text-slate-500 shadow-sm ring-1 ring-slate-200">PDF</span>
      </div>
      <div class="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-transparent px-3 pb-3 pt-10">
        <span class="text-xs font-semibold text-white">{{ tr('View sheet') }}</span>
        <span v-if="pageLabel" class="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white/90">{{ pageLabel }}</span>
      </div>
    </button>
    <div v-else-if="loading" role="status" class="flex aspect-[3/4] max-h-72 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500 ring-1 ring-slate-200/80">
      {{ tr('Loading PDF preview…') }}
    </div>
    <SongSheetViewer v-if="viewing && src" :src="src" :title="label" @close="viewing = false" />
  </div>
</template>
