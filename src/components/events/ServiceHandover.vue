<script setup lang="ts">
import { language, tr } from '@/i18n'
import { computed, ref, watch } from 'vue'
import dayjs from 'dayjs'
import { axios } from '@/axios'

interface HandoverView {
  note: string
  canEdit: boolean
  previous: { note: string; date: string } | null
}

const props = defineProps<{ seriesId: string; date: string }>()
const endpoint = computed(() => `/events/occurrences/${props.seriesId}/${props.date}/handover`)
const handover = ref<HandoverView>()
const draft = ref('')
const editing = ref(false)
const loading = ref(false)
const saving = ref(false)
const loadError = ref(false)
const saveError = ref(false)
const saved = ref(false)
const retry = ref(0)

watch([endpoint, retry], ([url], _, onCleanup) => {
  const request = new AbortController()
  onCleanup(() => request.abort())
  editing.value = false
  loadError.value = false
  handover.value = undefined
  loading.value = true
  void axios.get<HandoverView>(url, { signal: request.signal }).then(({ data }) => {
    if (!request.signal.aborted) handover.value = data
  }).catch(() => {
    if (!request.signal.aborted) loadError.value = true
  }).finally(() => {
    if (!request.signal.aborted) loading.value = false
  })
}, { immediate: true })

function edit() {
  draft.value = handover.value?.note || ''
  saveError.value = false
  saved.value = false
  editing.value = true
}

async function save() {
  const url = endpoint.value
  saving.value = true
  saveError.value = false
  try {
    const { data } = await axios.put<HandoverView>(url, { note: draft.value.trim() })
    if (url !== endpoint.value) return
    handover.value = data
    saved.value = true
    editing.value = false
  } catch {
    if (url === endpoint.value) saveError.value = true
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-sm sm:px-6" aria-labelledby="handover-heading">
    <div class="flex items-start gap-3">
      <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
          <path d="M6 3.75h9L19 8v12.25H6zM14.5 4v4.5H19M9 12h7m-7 4h7" />
        </svg>
      </div>
      <div class="min-w-0 grow">
        <h2 id="handover-heading" class="text-sm font-semibold text-slate-900">{{ tr('Service handover') }}</h2>
        <p class="mt-0.5 text-sm text-slate-600">{{ tr('Keep a short note for the next leader.') }}</p>
        <p v-if="loading" class="mt-2 text-sm text-slate-500" role="status">{{ tr('Loading handover…') }}</p>
        <p v-else-if="loadError" class="mt-2 text-sm text-slate-600" role="status">
          {{ tr('Handover is unavailable.') }} <button type="button" class="font-semibold text-indigo-700 underline" @click="retry += 1">{{ tr('Retry') }}</button>
        </p>
        <template v-else-if="handover">
          <details v-if="handover.previous" class="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
            <summary class="cursor-pointer text-sm font-semibold text-indigo-800">
              {{ tr('Read previous handover') }} <span class="font-normal text-slate-600">· {{ dayjs(handover.previous.date).locale(language).format('D MMM YYYY') }}</span>
            </summary>
            <p class="mt-2 whitespace-pre-wrap break-words text-sm text-slate-700">{{ handover.previous.note }}</p>
            <p class="mt-2 text-xs text-slate-500">{{ tr('This note stays with its original service.') }}</p>
          </details>
          <form v-if="editing" class="mt-3 space-y-2" @submit.prevent="save">
            <label for="service-handover-note" class="block text-sm font-medium text-slate-700">{{ tr('What should the next leader know?') }}</label>
            <textarea id="service-handover-note" v-model="draft" class="app-field" rows="3" maxlength="2000" :disabled="saving"
              :placeholder="tr('e.g. Leave a little space after the reading before starting the next song.')" />
            <p v-if="saveError" class="text-sm text-red-700" role="alert">{{ tr('Couldn’t save the handover. Your note is still here.') }}</p>
            <div class="flex flex-wrap gap-2">
              <button type="submit" class="app-link-btn font-semibold" :disabled="saving || draft.trim() === handover.note">
                {{ saving ? tr('Saving…') : tr('Save note') }}
              </button>
              <button type="button" class="app-link-btn" :disabled="saving" @click="editing = false">{{ tr('Cancel') }}</button>
            </div>
          </form>
          <div v-else class="mt-3 space-y-2">
            <p v-if="handover.note" class="whitespace-pre-wrap break-words text-sm text-slate-700">{{ handover.note }}</p>
            <button v-if="handover.canEdit" type="button" class="app-link-btn" @click="edit">{{ handover.note ? tr('Edit note') : tr('Add a note') }}</button>
            <p v-else-if="!handover.note" class="text-sm text-slate-500">{{ tr('You can add a handover after this service.') }}</p>
            <p v-if="saved" role="status" class="text-sm text-emerald-700">{{ tr('Handover saved.') }}</p>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>
