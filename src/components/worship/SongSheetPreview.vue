<script setup lang="ts">
import type { AxiosInstance } from 'axios'
import { computed, inject, ref, watch } from 'vue'
import { sheetPath, sheetTypeLabels, type SongSheet } from './songSheets'

const props = defineProps<{ songId: number; sheet: SongSheet }>()
const axios = inject<AxiosInstance>('axios')!
const src = ref('')
const preview = ref('')
const failed = ref(false)
const loading = ref(false)
const retry = ref(0)
const label = computed(() => sheetTypeLabels[props.sheet.type] + ' PDF in ' + props.sheet.sheetKey)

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
  })
  src.value = ''
  preview.value = ''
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

    const [pdfjs, { default: workerSrc }, bytes] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      data.arrayBuffer(),
    ])
    if (controller.signal.aborted) return
    pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
    const task = pdfjs.getDocument({ data: bytes })
    disposePdf = () => task.destroy().catch(() => {})
    const pdf = await task.promise
    const first = await pdf.getPage(1)
    const native = first.getViewport({ scale: 1 })
    const viewport = first.getViewport({ scale: Math.min(320 / native.width, 384 / native.height) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    await first.render({ canvas, viewport, background: '#ffffff' }).promise
    if (!controller.signal.aborted) preview.value = canvas.toDataURL('image/webp', 0.88)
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
      Couldn't load this PDF. <button type="button" class="app-link-btn" @click="retry++">Retry</button>
    </p>
    <a v-else-if="src" :href="src" target="_blank" rel="noopener noreferrer"
       :aria-label="'Open ' + label + ' in a new tab'"
       class="group block rounded-lg border border-slate-200 bg-slate-50 p-2 text-center no-underline hover:border-sky-300 focus-visible:outline-2 focus-visible:outline-sky-600">
      <div class="flex h-36 items-center justify-center">
        <img v-if="preview" :src="preview" :alt="'First page of ' + label"
             class="max-h-full max-w-full rounded-sm border border-slate-200 bg-white object-contain shadow-sm" />
        <span v-else class="rounded border border-slate-200 bg-white p-3 text-xs font-semibold text-slate-600">PDF</span>
      </div>
      <span class="mt-2 block text-xs font-semibold text-sky-700 group-hover:underline">Open full PDF ↗</span>
    </a>
    <p v-else-if="loading" role="status" class="flex h-36 items-center justify-center text-sm text-slate-500">Loading PDF preview…</p>
  </div>
</template>
