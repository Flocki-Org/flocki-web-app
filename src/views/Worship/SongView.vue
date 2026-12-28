<script setup lang="ts">
import { language, tr } from '@/i18n'
import { hasPermission } from '@/accessSession'
import type { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { computed, inject, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { eventsApi, type SongUsageDetail } from '@/api/events'
import Button from '@/components/Forms/Button.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import SongSheetsPanel from '@/components/worship/SongSheetsPanel.vue'
import SongClassificationPanel from '@/components/worship/SongClassificationPanel.vue'
import { parseSongLabel, songLabelRoute } from './songClassification'
import { updateCachedSong, type LibrarySong } from './songLibraryCache'

const axios = inject<AxiosInstance>('axios')!
const route = useRoute()
const backRoute = computed(() => {
  const label = parseSongLabel(route.query.kind, route.query.label)
  const page = Number(route.query.page)
  if (route.query.fromLabel === '1' && label) {
    return songLabelRoute(label.kind, label.label, Number.isSafeInteger(page) && page > 1 ? page : 1)
  }
  return { name: 'songs', query: route.query }
})
const song = ref<Record<string, any> | null>(null)
const usage = ref<SongUsageDetail | null>(null)
const error = ref('')
const editing = ref(false)
const loading = ref(true)
const saving = ref(false)
const draft = ref({
  name: '',
  secondaryName: '',
  code: '',
  songKey: '',
  style: '',
  tempo: '',
  ccliNumber: '',
  videoLink: '',
})

const canViewUsage = computed(() => hasPermission('song_usage.view'))
const canEditSong = computed(() => hasPermission('songs.edit'))

watch([() => route.params.id, canViewUsage], async ([id, includeUsage], _, onCleanup) => {
  let cancelled = false
  onCleanup(() => { cancelled = true })
  loading.value = true
  song.value = null
  usage.value = null
  error.value = ''
  editing.value = false
  try {
    const detailRequest = includeUsage ? eventsApi.songUsageDetail(String(id)).catch(() => null) : Promise.resolve(null)
    const songResponse = await axios.get(`/song/${id}`)
    if (!cancelled) song.value = songResponse.data
    const detail = await detailRequest
    if (!cancelled) {
      song.value = songResponse.data
      usage.value = detail
    }
  } catch {
    if (!cancelled) error.value = tr('Couldn\'t load this song.')
  } finally {
    if (!cancelled) loading.value = false
  }
}, { immediate: true })

const saveClassification = (updated: LibrarySong) => {
  updateCachedSong(updated, true)
  if (song.value?.id === updated.id) song.value = { ...song.value, ...updated }
}

const openEdit = () => {
  if (!canEditSong.value || !song.value) return
  draft.value = {
    name: song.value.name || '',
    secondaryName: song.value.secondaryName || '',
    code: song.value.code || '',
    songKey: song.value.songKey || '',
    style: song.value.style || '',
    tempo: song.value.tempo || '',
    ccliNumber: song.value.ccliNumber || '',
    videoLink: song.value.videoLink || '',
  }
  editing.value = true
}

const saveSong = async () => {
  if (!canEditSong.value) return
  if (!song.value || !draft.value.name.trim()) {
    error.value = tr('A song needs a name.')
    return
  }
  saving.value = true
  try {
    const response = await axios.put<LibrarySong>(`/song/${song.value.id}`, {
      name: draft.value.name.trim(),
      secondaryName: draft.value.secondaryName.trim() || null,
      code: draft.value.code.trim() || null,
      songKey: draft.value.songKey.trim() || null,
      style: draft.value.style.trim() || null,
      tempo: draft.value.tempo.trim() || null,
      ccliNumber: draft.value.ccliNumber.trim() || null,
      videoLink: draft.value.videoLink.trim() || null,
    })
    song.value = response.data
    updateCachedSong(response.data)
    editing.value = false
  } catch (err) {
    const detail = (err as { response?: { data?: { detail?: string } } }).response?.data?.detail
    error.value = typeof detail === 'string' ? detail : tr('Couldn\'t save this song.')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Toaster :message="error" type="error" :show="Boolean(error)" @close="error = ''" />
  <LoadingIndicator v-if="loading" :label="tr('Loading song…')" />
  <div v-else-if="!song" class="app-page app-empty-state">
    <p>{{ tr('Couldn\'t load this song.') }}</p><router-link :to="backRoute">{{ tr('Back to songs') }}</router-link>
  </div>
  <div v-else class="app-page">
    <div class="app-page-header">
      <router-link class="inline-flex text-gray-600 no-underline" :to="backRoute" :aria-label="tr('Back to songs')">
        <svg class="h-6 w-6" viewBox="0 0 24 24"><path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z" /></svg>
      </router-link>
      <div class="grow">
        <h1>{{ song.name }}</h1>
        <p class="mt-1 text-sm text-gray-500">{{ song.code }}<template v-if="song.ccliNumber"> {{ tr('· CCLI') }} {{ song.ccliNumber }}</template><template v-if="song.songKey"> · {{ song.songKey }}</template></p>
      </div>
      <Button v-if="canEditSong" stealth @click="openEdit">{{ tr('Edit song') }}</Button>
    </div>
    <div class="app-page-section grid gap-4 lg:grid-cols-3">
      <div v-if="canViewUsage && usage" class="app-panel p-5">
        <p class="text-sm text-gray-500">{{ tr('Last 12 months') }}</p>
        <p class="text-3xl font-semibold text-gray-900">{{ usage.timesUsedLast12Months }}</p>
      </div>
      <div v-if="canViewUsage && usage" class="app-panel p-5">
        <p class="text-sm text-gray-500">{{ tr('Last used') }}</p>
        <p class="text-lg font-medium">{{ usage.lastUsed ? dayjs(usage.lastUsed).locale(language).format('D MMM YYYY') : tr('Not yet') }}</p>
      </div>
      <div v-if="canViewUsage && usage" class="app-panel p-5">
        <p class="text-sm text-gray-500">{{ tr('Next scheduled') }}</p>
        <p class="text-lg font-medium">{{ usage.nextScheduled ? dayjs(usage.nextScheduled).locale(language).format('D MMM YYYY') : tr('None') }}</p>
      </div>
      <div class="app-panel p-5 lg:col-span-3">
        <h2 class="text-base font-semibold text-gray-900">{{ tr('Details') }}</h2>
        <dl class="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div v-if="song.secondaryName"><dt class="text-gray-500">{{ tr('Also known as') }}</dt><dd>{{ song.secondaryName }}</dd></div>
          <div v-if="song.style"><dt class="text-gray-500">{{ tr('Style') }}</dt><dd>{{ song.style }}</dd></div>
          <div v-if="song.tempo"><dt class="text-gray-500">{{ tr('Tempo') }}</dt><dd>{{ song.tempo }}</dd></div>
          <div v-if="song.videoLink"><dt class="text-gray-500">{{ tr('Video') }}</dt><dd class="break-all"><a :href="song.videoLink" target="_blank" rel="noreferrer">{{ song.videoLink }}</a></dd></div>
          <div v-if="song.authors?.length"><dt class="text-gray-500">{{ tr('Authors') }}</dt><dd>{{ song.authors.map((author) => author.name).join(', ') }}</dd></div>
        </dl>
      </div>
      <SongClassificationPanel :key="song.id" :song-id="song.id" :song-name="song.name" :classification="song" :editable="canEditSong" @saved="saveClassification" />
      <div v-if="canViewUsage && usage" class="app-panel lg:col-span-3">
        <h2 class="app-panel-pad py-4">{{ tr('Where it has been planned') }}</h2>
        <p v-if="usage.history.length === 0" class="px-5 pb-5 text-sm text-gray-500">{{ tr('This song is not on a saved plan yet.') }}</p>
        <ul v-else class="divide-y divide-gray-100">
          <li v-for="(entry, index) in usage.history" :key="index" class="flex items-center gap-3 px-5 py-3 text-sm">
            <span class="w-28 text-gray-500">{{ dayjs(entry.date).locale(language).format('D MMM YYYY') }}</span>
            <router-link class="no-underline" :to="{ name: 'service-plan', params: { seriesId: entry.seriesId, date: entry.date } }">{{ entry.title }}</router-link>
            <span v-if="entry.songKey" class="text-gray-400">{{ entry.songKey }}</span>
            <span v-if="entry.cancelled" class="text-xs text-red-600">{{ tr('Cancelled') }}</span>
          </li>
        </ul>
      </div>
      <SongSheetsPanel v-if="hasPermission('song_sheets.view')" :song-id="song.id" :song-key="song.songKey" :sheets="song.sheets || []" @updated="song && (song.sheets = $event)" />
    </div>
  </div>
  <Dialog :show="editing && canEditSong" :title="tr('Edit song')" :is-form="true" @close="editing = false" @submit="saveSong">
    <div class="grid gap-3 sm:grid-cols-2">
      <label class="block text-sm sm:col-span-2"><span class="app-label">{{ tr('Name') }}</span><input v-model="draft.name" class="app-field" /></label>
      <label class="block text-sm"><span class="app-label">{{ tr('Secondary name') }}</span><input v-model="draft.secondaryName" class="app-field" /></label>
      <label class="block text-sm"><span class="app-label">{{ tr('Code') }}</span><input v-model="draft.code" class="app-field" /></label>
      <label class="block text-sm"><span class="app-label">{{ tr('Default key') }}</span><input v-model="draft.songKey" class="app-field" /></label>
      <label class="block text-sm"><span class="app-label">{{ tr('CCLI number') }}</span><input v-model="draft.ccliNumber" class="app-field" /></label>
      <label class="block text-sm"><span class="app-label">{{ tr('Style') }}</span><input v-model="draft.style" class="app-field" /></label>
      <label class="block text-sm"><span class="app-label">{{ tr('Tempo') }}</span><input v-model="draft.tempo" class="app-field" /></label>
      <label class="block text-sm sm:col-span-2"><span class="app-label">{{ tr('Video link') }}</span><input v-model="draft.videoLink" class="app-field" /></label>
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="editing = false">{{ tr('Cancel') }}</Button></div>
        <Button type="submit" :show-loader="saving">{{ tr('Save') }}</Button>
      </div>
    </template>
  </Dialog>
</template>
