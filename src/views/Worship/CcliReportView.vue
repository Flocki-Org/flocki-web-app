<script setup lang="ts">
import { language, tr } from '@/i18n'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import dayjs from 'dayjs'
import { computed, ref } from 'vue'
import { eventsApi, type SongUsage } from '@/api/events'
import Button from '@/components/Forms/Button.vue'
import DateRangeFields from '@/components/Forms/DateRangeFields.vue'

const start = ref(dayjs().startOf('year').format('YYYY-MM-DD'))
const end = ref(dayjs().format('YYYY-MM-DD'))
const rows = ref<SongUsage[]>([])
const loadError = ref('')
const downloadError = ref('')
const downloading = ref(false)
const loading = ref(true)
const loaded = ref<{ from: string; to: string }>()
const current = computed(() => loaded.value?.from === start.value && loaded.value?.to === end.value)
const canDownload = computed(() => current.value && !loading.value && !loadError.value && !downloading.value)
let loadSequence = 0

const load = async () => {
  const request = ++loadSequence
  loading.value = true
  loadError.value = ''
  try {
    const range = { from: start.value, to: end.value }
    downloadError.value = ''
    const result = await eventsApi.songUsage(range.from, range.to)
    if (request === loadSequence) {
      rows.value = result
      loaded.value = range
    }
  } catch {
    if (request === loadSequence) loadError.value = tr('Couldn\'t build the report.')
  } finally {
    if (request === loadSequence) loading.value = false
  }
}

load()

const download = async () => {
  if (!canDownload.value) return
  const from = start.value
  const to = end.value
  downloading.value = true
  downloadError.value = ''
  try {
    const csv = await eventsApi.ccliReportCsv(from, to)
    const blob = new Blob([csv], { type: 'text/csv' })
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    try {
      link.href = url
      link.download = `ccli-report-${from}-to-${to}.csv`
      link.click()
    } finally { URL.revokeObjectURL(url) }
  } catch {
    downloadError.value = tr('Could not download the CSV. Try again.')
  } finally { downloading.value = false }
}
</script>

<template>
  <div class="app-page">
    <div class="app-page-header">
      <router-link class="inline-flex text-gray-600 no-underline" :to="{ name: 'songs' }" :aria-label="tr('Back to songs')">
        <svg class="h-6 w-6" viewBox="0 0 24 24"><path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z" /></svg>
      </router-link>
      <h1 class="grow">{{ tr('CCLI report') }}</h1>
      <Button :disabled="!canDownload" @click="download">{{ downloading ? tr('Downloading…') : tr('Download CSV') }}</Button>
    </div>
    <div class="app-page-section space-y-4">
      <p v-if="downloadError" class="text-sm text-rose-700" role="alert">{{ downloadError }}</p>
      <form class="flex max-w-xl flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4" @submit.prevent="load">
        <DateRangeFields v-model:start="start" v-model:end="end" class="w-full sm:flex-1" />
        <Button type="submit" class="min-h-11">{{ tr('Update') }}</Button>
      </form>
      <p class="text-sm text-gray-500">{{ tr('Counts songs on saved plans. Cancelled dates are left out.') }}</p>
      <LoadingIndicator v-if="loading" :label="tr('Loading report…')" />
      <div v-else-if="loadError" class="app-empty-state" role="alert">
        {{ loadError }} <button type="button" class="app-link-btn" @click="load">{{ tr('Try again') }}</button>
      </div>
      <p v-else-if="!current" role="status">{{ tr('Select Update to see and download the report for these dates.') }}</p>
      <div v-else class="app-panel">
        <p class="p-4 text-sm">{{ rows.length }} {{ tr('distinct songs ·') }} {{ rows.reduce((total, row) => total + row.timesUsed, 0) }} {{ tr('uses ·') }} {{ rows.filter(row => !row.ccliNumber).length }} {{ tr('without a CCLI number') }}</p>
        <table class="app-data-table">
          <thead>
            <tr>
              <th>{{ tr('Song') }}</th>
              <th>{{ tr('CCLI number') }}</th>
              <th>{{ tr('Times used') }}</th>
              <th>{{ tr('Last used') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="rows.length === 0">
              <td colspan="4" class="text-gray-500">{{ tr('No songs were used in this range.') }}</td>
            </tr>
            <tr v-for="row in rows" :key="row.songId">
              <td><router-link class="no-underline" :to="{ name: 'song', params: { id: row.songId } }">{{ row.name }}</router-link></td>
              <td>{{ row.ccliNumber }}</td>
              <td>{{ row.timesUsed }}</td>
              <td>{{ row.lastUsed ? dayjs(row.lastUsed).locale(language).format('D MMM YYYY') : '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
