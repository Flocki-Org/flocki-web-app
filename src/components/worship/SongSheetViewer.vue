<script setup lang="ts">
import { tr } from '@/i18n'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { openPdfDocument, renderPdfPage, stepZoom } from './pdfDocument'

const props = defineProps<{ src: string; title: string }>()
const emit = defineEmits<{ close: [] }>()

const stage = ref<HTMLElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
const pages = ref<HTMLCanvasElement[]>([])
const pageCount = ref(0)
const currentPage = ref(1)
const zoom = ref(1)
const loading = ref(true)
const failed = ref(false)
const rendering = ref(false)

const zoomLabel = computed(() => Math.round(zoom.value * 100) + '%')
const pageLabel = computed(() => pageCount.value ? currentPage.value + ' / ' + pageCount.value : '')

let pdf: PDFDocumentProxy | undefined
let destroyPdf: (() => Promise<void>) | undefined
let previousOverflow = ''
let previouslyFocused: HTMLElement | null = null

function pageWidth() {
  const width = stage.value?.clientWidth ?? 720
  return Math.max(280, Math.min(920, width - 48)) * zoom.value
}

async function renderPages() {
  if (!pdf || !pages.value.length) return
  rendering.value = true
  try {
    const width = pageWidth()
    await Promise.all(pages.value.filter(Boolean).map((canvas, index) => renderPdfPage(pdf!, index + 1, canvas, width)))
  } finally {
    rendering.value = false
  }
}

function updateCurrentPage() {
  const root = stage.value
  if (!root) return
  const midpoint = root.scrollTop + root.clientHeight / 3
  let next = 1
  pages.value.forEach((canvas, index) => {
    if (canvas.offsetTop <= midpoint) next = index + 1
  })
  currentPage.value = next
}

function goToPage(page: number) {
  const canvas = pages.value[page - 1]
  if (!canvas || !stage.value) return
  stage.value.scrollTo({ top: Math.max(0, canvas.offsetTop - 16), behavior: 'smooth' })
  currentPage.value = page
}

function changeZoom(direction: 1 | -1) {
  zoom.value = stepZoom(zoom.value, direction)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
  } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
    event.preventDefault()
    goToPage(Math.min(pageCount.value, currentPage.value + 1))
  } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
    event.preventDefault()
    goToPage(Math.max(1, currentPage.value - 1))
  } else if (event.key === '+' || event.key === '=') {
    event.preventDefault()
    changeZoom(1)
  } else if (event.key === '-' || event.key === '_') {
    event.preventDefault()
    changeZoom(-1)
  }
}

function onResize() {
  void renderPages()
}

onMounted(async () => {
  previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
  previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('resize', onResize)
  closeButton.value?.focus()
  try {
    const response = await fetch(props.src)
    const bytes = await response.arrayBuffer()
    const opened = await openPdfDocument(bytes)
    pdf = opened.pdf
    destroyPdf = opened.destroy
    pageCount.value = pdf.numPages
    loading.value = false
    await nextTick()
    await renderPages()
    updateCurrentPage()
  } catch {
    failed.value = true
    loading.value = false
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', onResize)
  document.body.style.overflow = previousOverflow
  previouslyFocused?.focus()
  void destroyPdf?.()
})

watch(zoom, async () => {
  await nextTick()
  await renderPages()
  goToPage(currentPage.value)
})
</script>

<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-50 flex flex-col bg-slate-950/80 backdrop-blur-sm" role="dialog" aria-modal="true" :aria-label="title">
      <header class="flex flex-wrap items-center gap-2 border-b border-white/10 bg-slate-950/90 px-3 py-2.5 text-white sm:px-5">
        <div class="min-w-0 grow">
          <p class="truncate text-sm font-semibold">{{ title }}</p>
          <p class="text-xs text-slate-400">{{ pageLabel || tr('Song sheet') }}</p>
        </div>
        <div class="flex items-center gap-1 rounded-full bg-white/10 p-1">
          <button type="button" class="inline-flex h-8 w-8 items-center justify-center rounded-full text-lg leading-none text-white/90 hover:bg-white/10 disabled:opacity-40" :disabled="zoom <= 0.75" :aria-label="tr('Zoom out')" @click="changeZoom(-1)">−</button>
          <span class="min-w-12 text-center text-xs font-medium tabular-nums text-slate-200">{{ zoomLabel }}</span>
          <button type="button" class="inline-flex h-8 w-8 items-center justify-center rounded-full text-lg leading-none text-white/90 hover:bg-white/10 disabled:opacity-40" :disabled="zoom >= 2" :aria-label="tr('Zoom in')" @click="changeZoom(1)">+</button>
        </div>
        <div class="flex items-center gap-1 rounded-full bg-white/10 p-1">
          <button type="button" class="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/90 hover:bg-white/10 disabled:opacity-40" :disabled="currentPage <= 1" :aria-label="tr('Previous page')" @click="goToPage(currentPage - 1)">‹</button>
          <button type="button" class="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/90 hover:bg-white/10 disabled:opacity-40" :disabled="currentPage >= pageCount" :aria-label="tr('Next page')" @click="goToPage(currentPage + 1)">›</button>
        </div>
        <a :href="src" target="_blank" rel="noopener noreferrer" class="rounded-full px-3 py-1.5 text-xs font-medium text-slate-200 no-underline hover:bg-white/10">{{ tr('Open in new tab') }}</a>
        <a :href="src" :download="title.replaceAll(' ', '-') + '.pdf'" class="rounded-full px-3 py-1.5 text-xs font-medium text-slate-200 no-underline hover:bg-white/10">{{ tr('Download') }}</a>
        <button ref="closeButton" type="button" class="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/90 hover:bg-white/10" :aria-label="tr('Close viewer')" @click="emit('close')">
          <svg class="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M19,6.41L17.59,5L12,10.59L6.41,5L5,6.41L10.59,12L5,17.59L6.41,19L12,13.41L17.59,19L19,17.59L13.41,12L19,6.41Z" /></svg>
        </button>
      </header>

      <div ref="stage" class="relative grow overflow-auto px-4 py-8 sm:px-8" @scroll.passive="updateCurrentPage">
        <p v-if="loading" role="status" class="flex h-full items-center justify-center text-sm text-slate-300">{{ tr('Loading song sheet…') }}</p>
        <p v-else-if="failed" role="alert" class="flex h-full items-center justify-center text-sm text-rose-200">{{ tr('Couldn\'t open this PDF.') }}</p>
        <div v-else class="mx-auto flex w-fit flex-col items-center gap-5">
          <canvas
            v-for="page in pageCount"
            :key="page"
            :ref="el => { if (el) pages[page - 1] = el as HTMLCanvasElement }"
            class="rounded-sm bg-white shadow-[0_18px_50px_rgba(0,0,0,0.35)]"
            :aria-label="tr('Page ') + page + tr(' of ') + title"
          />
        </div>
        <p v-if="rendering && !loading" class="pointer-events-none absolute right-4 top-4 rounded-full bg-slate-950/70 px-2.5 py-1 text-xs text-slate-200">{{ tr('Updating…') }}</p>
      </div>
    </div>
  </Teleport>
</template>
