<script setup lang="ts">
import { tr } from '@/i18n'
import dayjs from 'dayjs'
import { onBeforeUnmount, ref, watch } from 'vue'
import BookletPdfIcon from './BookletPdfIcon.vue'
import { MissingBookletSheets, requestBooklet, type BookletRequest } from './songBooklet'
import { sheetTypes, sheetTypeLabels, type SheetType } from './songSheets'

const props = defineProps<{ title: string; loadRequest: () => BookletRequest | Promise<BookletRequest>; disabled?: boolean; collapsible?: boolean; defaultOpen?: boolean }>()
const busy = ref<SheetType | null>(null)
const error = ref('')
const missing = ref<string[]>([])
const partial = ref<{ request: BookletRequest; type: SheetType; title: string } | null>(null)
let active: AbortController | undefined
watch(() => [props.title, props.loadRequest], () => {
  missing.value = []
  partial.value = null
  error.value = ''
})
onBeforeUnmount(() => active?.abort())

function save(pdf: Blob, type: SheetType, title: string, request: BookletRequest) {
  const url = URL.createObjectURL(pdf)
  const link = document.createElement('a')
  link.href = url
  // The service title already includes its scheduled date. Date standalone downloads without changing the API cache key.
  const stamp = 'songIds' in request ? ' - ' + dayjs().format('YYYY-MM-DD HHmmss') : ''
  link.download = `${title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 120)} - ${sheetTypeLabels[type]}${stamp}.pdf`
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
  let request: BookletRequest | undefined
  try {
    request = choice?.request ?? await props.loadRequest()
    const pdf = await requestBooklet(request, type, title, Boolean(choice), controller.signal)
    if (controller.signal.aborted) return
    if (await pdf.slice(0, 5).text() !== '%PDF-') throw new Error(tr('The server did not return a PDF.'))
    if (controller.signal.aborted) return
    save(pdf, type, title, request)
    partial.value = null
  } catch (e) {
    if (controller.signal.aborted) return
    if (e instanceof MissingBookletSheets && request) {
      missing.value = e.missing
      partial.value = e.available ? { request, type, title } : null
    } else {
      error.value = e instanceof Error && !('isAxiosError' in e) ? e.message : tr('Couldn\'t get the private song sheets. Try again.')
    }
  } finally { busy.value = null }
}
</script>

<template>
  <component :is="collapsible ? 'details' : 'section'"
    :class="collapsible ? 'group rounded-xl border border-slate-200 bg-slate-50 px-4' : undefined"
    :open="collapsible && defaultOpen ? true : undefined"
    :aria-label="tr('Song booklets')">
    <summary v-if="collapsible" class="flex cursor-pointer list-none items-center justify-between gap-2 py-3 text-sm font-medium text-slate-700 [&::-webkit-details-marker]:hidden">
      {{ tr('Song booklet downloads') }}
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" class="h-4 w-4 group-open:rotate-180">
        <path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.1 1.03l-4.27 4.53a.75.75 0 0 1-1.08 0L5.21 8.26a.75.75 0 0 1 .02-1.05Z" clip-rule="evenodd" />
      </svg>
    </summary>
    <div v-else>
      <h3 class="font-semibold text-slate-900">{{ tr('Download booklet') }}</h3>
      <p class="mt-1 text-sm text-slate-600">{{ disabled ? tr('Add a song to unlock PDF downloads.') : tr('Choose the sheet type you need.') }}</p>
    </div>
    <div :class="collapsible ? 'space-y-3 border-t border-slate-200 pt-3 pb-4' : 'mt-3 space-y-3'">
      <div :class="collapsible ? 'flex flex-wrap gap-2' : 'grid grid-cols-2 gap-2'">
        <button v-for="type in sheetTypes" :key="type"
          class="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left text-sm font-semibold text-slate-800 hover:border-indigo-300 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-55 disabled:hover:border-slate-200 disabled:hover:bg-white"
          type="button" :disabled="Boolean(busy) || disabled" @click="download(type)">
          <BookletPdfIcon class="h-5 w-5 shrink-0 text-red-700" />
          <span>{{ sheetTypeLabels[type] }} <span class="sr-only">PDF</span></span>
        </button>
      </div>
      <p v-if="busy" role="status" class="text-sm text-slate-600">{{ tr('Preparing') }} {{ sheetTypeLabels[busy] }} {{ tr('booklet…') }}</p>
      <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
      <div v-if="missing.length" role="status" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        <p>{{ tr('No matching sheet for:') }}</p>
        <ul class="list-disc pl-5"><li v-for="song in missing" :key="song">{{ song }}</li></ul>
        <button v-if="partial" type="button" class="app-link-btn mt-2" :disabled="Boolean(busy) || disabled"
          @click="download(partial.type, true)">{{ tr('Download available sheets only') }}</button>
      </div>
    </div>
  </component>
</template>
