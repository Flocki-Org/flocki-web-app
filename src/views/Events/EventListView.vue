<script setup lang="ts">
import { language, tr } from '@/i18n'
import './eventDirectory.css'
import dayjs from 'dayjs'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { hasPermission, canOpenRoute } from '@/accessSession'
import { eventsApi, type Occurrence } from '@/api/events'
import DatePickerField from '@/components/Forms/DatePickerField.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import { isoDate, occurrenceRoute, timeRange, typeColour } from '@/utils/events'

const route = useRoute()
const recurring = computed(() => route.query.view === 'recurring')
const search = ref('')
const typeId = ref('')
const options = computed(() => [...new Map(occurrences.value.map(row => [row.eventType.id, row.eventType.name])).entries()])
const days = ref(90)
const fromDate = ref<string | null>(null)
const earliestDate = isoDate(dayjs())
const limit = ref(25)
const occurrences = ref<Occurrence[]>([])
const loading = ref(true)
const failed = ref(false)
let loadSequence = 0

async function load() {
  const request = ++loadSequence
  loading.value = true
  failed.value = false
  const start = fromDate.value && fromDate.value >= isoDate(dayjs()) ? dayjs(fromDate.value) : dayjs()
  try {
    const rows = await eventsApi.occurrences({
      start: isoDate(start),
      end: isoDate(start.add(days.value - 1, 'day')),
      includeCancelled: false,
    })
    if (request === loadSequence) {
      occurrences.value = rows
      if (!options.value.some(([id]) => String(id) === typeId.value)) typeId.value = ''
    }
  } catch {
    if (request === loadSequence) failed.value = true
  } finally {
    if (request === loadSequence) loading.value = false
  }
}

watch([days, fromDate], load, { immediate: true })
watch([search, typeId, days, fromDate, recurring], () => { limit.value = 25 })

const entries = computed(() => {
  const term = search.value.trim().toLowerCase()
  const rows = occurrences.value.filter(row => (!typeId.value || String(row.eventType.id) === typeId.value)
    && [row.title, row.eventType.name, row.groupName, row.venue?.name]
      .some(value => value?.toLowerCase().includes(term))).sort((a, b) =>
    a.date.localeCompare(b.date) || Number(b.allDay) - Number(a.allDay)
    || (a.startTime ?? '').localeCompare(b.startTime ?? '') || a.title.localeCompare(b.title))
  const firstBySeries = new Map<number, Occurrence>()
  if (recurring.value) {
    for (const row of rows) {
      if (row.isRecurring && !firstBySeries.has(row.seriesId)) firstBySeries.set(row.seriesId, row)
    }
  }
  return recurring.value ? [...firstBySeries.values()] : rows
})

function detailLink(event: Occurrence, edit?: 'series' | 'date') {
  return {
    ...occurrenceRoute(event),
    query: { from: 'event-list', ...(recurring.value ? { listView: 'recurring' } : {}), ...(edit ? { edit } : {}) },
  }
}
</script>

<template>
  <div class="app-page event-directory">
    <header class="app-page-header">
      <h1 class="grow min-w-0">{{ tr('Event list') }}</h1>
      <router-link class="app-link-btn" :to="{ name: 'events' }">{{ tr('Calendar') }}</router-link><router-link v-if="canOpenRoute('attendance')" class="app-link-btn" to="/attendance">{{ tr('Past attendance') }}</router-link>
      <router-link v-if="hasPermission('events.create')" class="app-action-primary" :to="{ name: 'events', query: { create: '1' } }">{{ tr('Add event') }}</router-link>
    </header>

    <section class="app-page-section space-y-4">
      <div class="rounded-xl border border-slate-200 bg-white p-4">
      <nav class="flex flex-wrap items-center gap-2" :aria-label="tr('Event views')">
        <router-link class="app-link-btn" :class="{ '!border-sky-500 !bg-sky-50 !text-sky-800': !recurring }"
          :aria-current="recurring ? undefined : 'page'" :to="{ name: 'event-list' }">{{ tr('Upcoming') }}</router-link>
        <router-link class="app-link-btn" :class="{ '!border-sky-500 !bg-sky-50 !text-sky-800': recurring }"
          :aria-current="recurring ? 'page' : undefined" :to="{ name: 'event-list', query: { view: 'recurring' } }">{{ tr('Recurring series') }}</router-link>
        <span v-if="!loading && !failed" class="ml-auto text-sm text-slate-500">{{ entries.length }} {{ recurring ? 'series' : entries.length === 1 ? 'event' : 'events' }}</span>
      </nav>
      <p v-if="recurring" class="mt-2 text-sm text-slate-600">{{ tr('First matching date per series in this period.') }}</p>

      <div class="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_auto_auto_minmax(130px,180px)]">
        <label class="block">
          <span class="app-label">{{ tr('Search events') }}</span>
          <input v-model="search" type="search" class="app-field" :placeholder="tr('Name, group, type or venue')" />
        </label>
        <label class="block">
          <span class="app-label">{{ tr('Period') }}</span>
          <select v-model.number="days" class="app-field">
            <option :value="30">{{ tr('Next 30 days') }}</option>
            <option :value="90">{{ tr('Next 90 days') }}</option>
            <option :value="365">{{ tr('Next 365 days') }}</option>
          </select>
        </label>
        <div>
          <label for="event-list-from-date" class="app-label">{{ tr('Starting from (default today)') }}</label>
          <DatePickerField id="event-list-from-date" v-model="fromDate" :min="earliestDate" />
        </div>
        <label class="block">
          <span class="app-label">{{ tr('Event type') }}</span>
          <select class="app-field" v-model="typeId">
            <option value="">{{ tr('All types') }}</option>
            <option v-for="[id,name] in options" :key="id" :value="String(id)">{{ name }}</option>
          </select>
        </label>
      </div>
      </div>
      <LoadingIndicator v-if="loading" :label="tr('Loading events…')" />
      <div v-else-if="failed" class="app-empty-state" role="alert">
        {{ tr('Couldn\'t load events.') }} <button type="button" class="app-link-btn" @click="load">{{ tr('Try again') }}</button>
      </div>
      <div v-else-if="!entries.length" class="app-empty-state" role="status">
        <template v-if="search.trim() || typeId">{{ tr('No events match your search.') }}</template>
        <template v-else>{{ recurring ? tr('No recurring series have dates in this period.') : tr('No upcoming events in this period.') }}</template>
      </div>
      <template v-else>
        <ul class="app-panel divide-y divide-slate-100" :aria-label="tr('Events')">
          <li v-for="event in entries.slice(0, limit)" :key="event.key"
            class="event-list-row">
            <span class="event-stamp" aria-hidden="true">{{ dayjs(event.date).locale(language).format('MMM') }}<strong>{{ dayjs(event.date).format('D') }}</strong></span>
            <div class="min-w-0">
              <div class="flex items-start gap-1.5">
                <router-link :to="detailLink(event)" class="min-w-0 break-words no-underline text-base font-semibold text-slate-900 hover:text-sky-700">
                  {{ event.title }}
                </router-link>
                <svg v-if="event.isRecurring" role="img" :aria-label="tr('Recurring event')"
                  class="mt-1 size-4 shrink-0 text-slate-600" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <title>{{ tr('Recurring event') }}</title>
                  <path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3" />
                </svg>
              </div>
              <div class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
                <span>
                  <span v-if="recurring" class="font-medium">{{ search.trim() ? tr('First match: ') : fromDate ? tr('First in range: ') : tr('Next: ') }}</span>
                  <time :datetime="event.date">{{ dayjs(event.date).locale(language).format('ddd, D MMM YYYY') }}</time>
                  <template v-if="timeRange(event)"> · {{ timeRange(event) }}</template>
                </span>
                <span class="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" class="h-2 w-2 rounded-full" :style="{ background: typeColour(event.eventType.colour) }" />
                  {{ event.eventType.name }}
                </span>
                <span v-if="event.groupName">{{ event.groupName }}</span>
              </div>
              <p v-if="recurring || event.venue?.name" class="mt-1 text-sm text-slate-600">
                {{ recurring ? event.scheduleLabel : event.venue?.name }}<template v-if="recurring && event.venue?.name"> · {{ event.venue.name }}</template>
              </p>
            </div>
            <router-link v-if="hasPermission('events.edit')" class="app-action-secondary"
              :aria-label="`${recurring ? 'Edit series' : 'Edit date'}: ${event.title}`"
              :to="detailLink(event, recurring ? 'series' : 'date')">{{ recurring ? tr('Edit series') : tr('Edit date') }}</router-link>
          </li>
        </ul>
        <div class="flex flex-wrap items-center gap-3 text-sm text-slate-600">
          <p role="status">{{ tr('Showing') }} {{ Math.min(limit, entries.length) }} {{ tr('of') }} {{ entries.length }}</p>
          <button v-if="entries.length > limit" type="button" class="app-link-btn" @click="limit += 25">{{ tr('Show more') }}</button>
        </div>
      </template>
    </section>
  </div>
</template>
