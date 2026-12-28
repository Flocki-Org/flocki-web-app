<script setup lang="ts">
import { language, tr } from '@/i18n'
import dayjs from 'dayjs'
import { hasPermission } from '@/accessSession'
import { computed, onMounted, ref, watch } from 'vue'
import { sermonsApi, sermonError, type Sermon, type SermonSeries } from '@/api/sermons'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'

const query = ref('')
const seriesId = ref<number | null>(null)
const missingRecording = ref(false)
const page = ref(1)
const total = ref(0)
const results = ref<Sermon[]>([])
const series = ref<SermonSeries[]>([])
const busy = ref(true)
const error = ref('')
const seriesError = ref('')
const seriesForm = ref<{ id: number | null; name: string; bibleBook: string; description: string } | null>(null)
const seriesBusy = ref(false)
const canManageSeries = computed(() => hasPermission('sermon_series.create') || hasPermission('sermon_series.edit'))
const filtered = computed(() => !!query.value.trim() || !!seriesId.value || missingRecording.value)
watch([query, seriesId, missingRecording], () => { page.value = 1 }, { flush: 'sync' })
watch([query, seriesId, missingRecording, page], (_, __, onCleanup) => {
  const controller = new AbortController()
  busy.value = true
  error.value = ''
  const timer = setTimeout(async () => {
    try {
      const data = await sermonsApi.list(query.value.trim(), seriesId.value, missingRecording.value, page.value, controller.signal)
      if (!controller.signal.aborted) { results.value = data.items; total.value = data.total }
    } catch (err) {
      if (!controller.signal.aborted) error.value = sermonError(err, 'Could not load sermons.')
    } finally {
      if (!controller.signal.aborted) busy.value = false
    }
  }, 240)
  onCleanup(() => { clearTimeout(timer); controller.abort() })
}, { immediate: true })
onMounted(async () => {
  try { series.value = await sermonsApi.series() } catch { seriesError.value = tr('Could not load the series list.') }
})
function openSeries(item?: SermonSeries) {
  seriesError.value = ''
  seriesForm.value = { id: item?.id ?? null, name: item?.name ?? '', bibleBook: item?.bibleBook ?? '', description: item?.description ?? '' }
}
async function saveSeries() {
  const current = seriesForm.value
  if (!current || !current.name.trim()) return
  seriesBusy.value = true
  seriesError.value = ''
  try {
    const saved = await sermonsApi.saveSeries(current.id, { name: current.name, bibleBook: current.bibleBook, description: current.description })
    series.value = [...series.value.filter(s => s.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name))
    if (current.id) results.value = results.value.map(s => s.seriesId === saved.id ? { ...s, seriesName: saved.name } : s)
    seriesForm.value = null
  } catch (e) { seriesError.value = sermonError(e, 'Could not save the series.') }
  finally { seriesBusy.value = false }
}
</script>

<template>
  <div class="app-page">
    <header class="app-page-header justify-between">
      <div><h1>{{ tr('Sermons') }}</h1><p class="mt-1 text-sm text-slate-600">{{ tr('Plan sermons, keep them together in series, and share invitations and recordings.') }}</p></div>
      <RouterLink v-if="hasPermission('sermons.create')" class="rounded-lg bg-indigo-700 px-3 py-2 text-sm font-semibold text-white" :to="{ name: 'sermon-new' }">{{ tr('+ New sermon') }}</RouterLink>
    </header>
    <div class="app-page-section mx-auto max-w-6xl space-y-4 pb-10">
      <section class="space-y-3 rounded-xl border border-slate-200 bg-white p-4" :aria-label="tr('Filter sermons')">
        <div class="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
          <label class="text-sm font-medium">{{ tr('Search sermons') }}<input v-model="query" class="app-field mt-1" type="search" maxlength="160" :placeholder="tr('Title, passage, or preacher')" /></label>
          <label class="text-sm font-medium">{{ tr('Series') }}<select v-model="seriesId" class="app-field mt-1"><option :value="null">{{ tr('All series') }}</option><option v-for="s in series" :key="s.id" :value="s.id">{{ s.name }}</option></select></label>
          <label class="flex items-center gap-2 py-2 text-sm"><input v-model="missingRecording" type="checkbox" /> {{ tr('Missing recording') }}</label>
        </div>
        <details v-if="canManageSeries" class="text-sm"><summary class="cursor-pointer font-semibold text-indigo-800">{{ tr('Manage series') }}</summary>
          <div class="mt-3 flex flex-wrap gap-2">
            <template v-if="hasPermission('sermon_series.edit')"><button v-for="s in series" :key="s.id" type="button" class="app-link-btn" @click="openSeries(s)">{{ tr('Edit') }} {{ s.name }}</button></template>
            <button v-if="hasPermission('sermon_series.create')" type="button" class="app-link-btn" @click="openSeries()">{{ tr('+ New series') }}</button>
          </div>
          <form v-if="seriesForm" class="mt-3 space-y-2 rounded-lg border border-slate-200 p-3" @submit.prevent="saveSeries">
            <label class="block">{{ tr('Series name') }}<input v-model="seriesForm.name" class="app-field mt-1" maxlength="160" required /></label>
            <label class="block">{{ tr('Bible book (optional)') }}<input v-model="seriesForm.bibleBook" class="app-field mt-1" maxlength="80" :placeholder="tr('e.g. Romans')" /></label>
            <label class="block">{{ tr('Description') }}<textarea v-model="seriesForm.description" class="app-field mt-1" rows="2" maxlength="4000" /></label>
            <button class="app-link-btn mr-2" :disabled="seriesBusy">{{ tr('Save series') }}</button><button class="app-link-btn" type="button" @click="seriesForm = null">{{ tr('Cancel') }}</button>
          </form>
          <p v-if="seriesError" class="mt-2 text-rose-700" role="alert">{{ seriesError }}</p>
        </details>
      </section>
      <LoadingIndicator v-if="busy" :label="tr('Loading sermons…')" />
      <p v-else-if="error" class="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700" role="alert">{{ error }}</p>
      <p v-else-if="!results.length" class="app-empty-state">{{ filtered ? tr('No sermons match these filters.') : tr('No sermons yet. Add one here or save a sermon in a service plan.') }}</p>
      <section v-else class="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white" :aria-label="tr('Sermon list')">
        <article v-for="item in results" :key="item.id" class="flex flex-wrap items-start justify-between gap-3 p-4">
          <div class="min-w-0">
            <RouterLink class="break-words font-semibold text-indigo-800 hover:underline" :to="{ name: 'sermon-detail', params: { id: item.id } }">{{ item.title || tr('Untitled sermon') }}</RouterLink>
            <p class="mt-0.5 text-sm text-slate-600">{{ [item.passage, item.preacherName, item.seriesName].filter(Boolean).join(' · ') }}</p>
            <p class="mt-0.5 text-xs text-slate-600">{{ item.service ? dayjs(item.service.date).locale(language).format('D MMM YYYY') + ' · ' + item.service.title : tr('Not linked to a service') }}</p>
          </div>
          <div class="flex flex-wrap gap-2 text-xs"><span class="rounded-full bg-slate-100 px-2 py-1">{{ item.youtubeUrl ? tr('Recording added') : tr('No recording') }}</span>
            <span class="rounded-full bg-indigo-50 px-2 py-1 text-indigo-900">{{ item.shareReady ? tr('Ready to share') : tr('Draft') }}</span></div>
        </article>
      </section>
      <nav v-if="total > 30 && !busy && !error" class="flex items-center justify-end gap-3" :aria-label="tr('Sermon pages')">
        <button class="app-link-btn" type="button" :disabled="page === 1" @click="page--">{{ tr('Previous') }}</button><span>{{ tr('Page') }} {{ page }}</span>
        <button class="app-link-btn" type="button" :disabled="page * 30 >= total" @click="page++">{{ tr('Next') }}</button>
      </nav>
    </div>
  </div>
</template>
