<script setup lang="ts">
import { language, tr } from '@/i18n'
import dayjs from 'dayjs'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { hasAnyScope } from '@/accessSession'
import { sermonsApi, sermonError, type Sermon, type SermonNotes } from '@/api/sermons'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import { formatTime, planRoute } from '@/utils/events'
import { httpsUrl } from './sermonAdvert'

const route = useRoute()
const id = computed(() => Number(route.params.id))
const sermon = ref<Sermon | null>(null)
const busy = ref(true), error = ref('')
const artwork = ref(''), artworkFailed = ref(false)
const notes = ref<SermonNotes | null>(null), notesError = ref(''), loadingNotes = ref(false)
const recording = computed(() => httpsUrl(sermon.value?.youtubeUrl ?? ''))
const mayEditDetails = computed(() => sermon.value?.canEdit === true)
const mayEditNotes = computed(() => sermon.value?.canViewPrivate && sermon.value?.canEditPrivate)
let revision = 0
let controller: AbortController | null = null
function clearArtwork() {
  if (artwork.value) URL.revokeObjectURL(artwork.value)
  artwork.value = ''
}
async function load() {
  controller?.abort()
  const current = new AbortController()
  controller = current
  const request = ++revision
  busy.value = true
  error.value = ''; notes.value = null; notesError.value = ''; loadingNotes.value = false
  sermon.value = null; artworkFailed.value = false; clearArtwork()
  try {
    const item = await sermonsApi.get(id.value, current.signal)
    if (request !== revision) return
    sermon.value = item
    if (item.hasImage) {
      void sermonsApi.image(item.id, current.signal).then(blob => {
        if (request === revision) artwork.value = URL.createObjectURL(blob)
      }).catch(() => { if (request === revision) artworkFailed.value = true })
    }
  } catch (reason) {
    if (request === revision) error.value = sermonError(reason, 'Could not open this sermon.')
  } finally {
    if (request === revision) busy.value = false
  }
}
watch(id, load, { immediate: true })
onBeforeUnmount(() => { ++revision; controller?.abort(); clearArtwork() })

async function openNotes() {
  if (!sermon.value?.canViewPrivate || loadingNotes.value) return
  const request = revision
  loadingNotes.value = true
  notesError.value = ''
  try {
    const result = await sermonsApi.notes(sermon.value.id, controller?.signal)
    if (request === revision) notes.value = result
  } catch (reason) {
    if (request === revision) notesError.value = sermonError(reason, 'Could not open private notes.')
  } finally {
    if (request === revision) loadingNotes.value = false
  }
}
</script>

<template>
  <div class="app-page">
    <header class="app-page-header flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0">
        <RouterLink class="text-sm font-medium text-indigo-700 hover:underline" :to="{ name: 'sermons' }">{{ tr('← Sermons') }}</RouterLink>
        <h1 class="mt-1 break-words">{{ sermon?.title || tr('Sermon details') }}</h1>
        <p v-if="sermon?.passage" class="mt-1 break-words text-slate-600">{{ sermon.passage }}</p>
      </div>
      <RouterLink v-if="sermon && (mayEditDetails || mayEditNotes)" class="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800"
        :to="{ name: 'sermon-edit', params: { id: sermon.id } }">
        {{ mayEditDetails ? tr('Edit') : tr('Edit private notes') }}
      </RouterLink>
    </header>

    <div class="app-page-section mx-auto max-w-5xl pb-10">
      <LoadingIndicator v-if="busy" :label="tr('Loading sermon…')" />
      <section v-else-if="error" class="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
        <p role="alert" class="text-sm text-rose-800">{{ error }}</p>
        <button type="button" class="app-link-btn" @click="load">{{ tr('Try again') }}</button>
      </section>

      <div v-else-if="sermon" class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,.65fr)]">
        <div class="min-w-0 space-y-4">
          <section :aria-label="tr('Sermon information')" class="rounded-xl border border-slate-200 bg-white p-5">
            <dl class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div class="min-w-0"><dt class="text-sm text-slate-600">{{ tr('Preacher') }}</dt><dd class="mt-1 break-words font-medium">{{ sermon.preacherName || tr('Not recorded') }}</dd></div>
              <div class="min-w-0"><dt class="text-sm text-slate-600">{{ tr('Series') }}</dt><dd class="mt-1 break-words font-medium">{{ sermon.seriesName || tr('Standalone sermon') }}</dd></div>
            </dl>
            <div class="mt-5 border-t border-slate-200 pt-4">
              <h2 class="text-lg font-bold">{{ tr('Summary') }}</h2>
              <p v-if="sermon.summary" class="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">{{ sermon.summary }}</p>
              <p v-else class="mt-2 text-sm text-slate-600">{{ tr('No summary has been added.') }}</p>
            </div>
          </section>
          <section v-if="sermon.serviceNotes" class="rounded-xl border border-slate-200 bg-white p-5">
            <h2 class="text-lg font-bold">{{ tr('Service-team notes') }}</h2>
            <p class="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-800">{{ sermon.serviceNotes }}</p>
          </section>
          <section v-if="sermon.canViewPrivate" class="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <h2 class="text-lg font-bold">{{ tr('Private preaching notes') }}</h2>
            <p class="text-sm text-slate-600">{{ tr('Visible only to people with access to private notes.') }}</p>
            <button v-if="!notes" type="button" class="app-link-btn" :disabled="loadingNotes" @click="openNotes">
              {{ loadingNotes ? tr('Opening notes…') : tr('Open private notes') }}
            </button>
            <p v-if="notesError" class="text-sm text-rose-800" role="alert">{{ notesError }}</p>
            <template v-if="notes">
              <p v-if="!notes.outline && !notes.manuscript" class="text-sm text-slate-600">{{ tr('No private notes have been added.') }}</p>
              <div v-if="notes.outline"><h3 class="font-semibold">{{ tr('Outline') }}</h3><p class="mt-1 whitespace-pre-wrap break-words text-sm">{{ notes.outline }}</p></div>
              <div v-if="notes.manuscript"><h3 class="font-semibold">{{ tr('Manuscript') }}</h3><p class="mt-1 whitespace-pre-wrap break-words text-sm">{{ notes.manuscript }}</p></div>
            </template>
          </section>
        </div>
        <div class="min-w-0 space-y-4">
          <section v-if="sermon.hasImage" class="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <img v-if="artwork" :src="artwork" :alt="tr('Sermon artwork')" class="max-h-72 w-full bg-slate-50 object-contain" />
            <p v-else class="p-4 text-sm text-slate-600">{{ artworkFailed ? tr('Sermon artwork could not be loaded.') : tr('Loading sermon artwork…') }}</p>
          </section>
          <section class="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
            <h2 class="text-lg font-bold">{{ tr('Service') }}</h2>
            <template v-if="sermon.service">
              <RouterLink v-if="hasAnyScope('services.view')" class="break-words font-medium text-indigo-700 hover:underline"
                :to="planRoute(sermon.service)">{{ sermon.service.title }}</RouterLink>
              <p v-else class="break-words font-medium">{{ sermon.service.title }}</p>
              <p class="text-sm text-slate-600">{{ dayjs(sermon.service.date).locale(language).format('D MMM YYYY') }}<template v-if="sermon.service.startTime"> · {{ formatTime(sermon.service.startTime) }}</template><template v-if="sermon.service.cancelled"> {{ tr('· Cancelled') }}</template></p>
            </template>
            <p v-else class="text-sm text-slate-600">{{ tr('No service is linked.') }}</p>
          </section>
          <section class="space-y-2 rounded-xl border border-slate-200 bg-white p-5">
            <h2 class="text-lg font-bold">{{ tr('Recording') }}</h2>
            <a v-if="recording" :href="recording" target="_blank" rel="noopener noreferrer" class="app-link-btn">{{ tr('Watch on YouTube') }}</a>
            <p v-else class="text-sm text-slate-600">{{ tr('No recording has been added.') }}</p>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>
