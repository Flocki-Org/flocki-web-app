<script setup lang="ts">
import { language, tr } from '@/i18n'
import './eventDirectory.css'
import { hasPermission, canOpenRoute } from '@/accessSession'
import { rostersApi, type Duty } from '@/api/rosters'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import dayjs from 'dayjs'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { emptyDraft, eventsApi, type EventDraft, type EventType, type Occurrence } from '@/api/events'
import EventForm from '@/components/events/EventForm.vue'
import Button from '@/components/Forms/Button.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import { formatTime, groupByDate, isoDate, monthGrid, occurrenceRoute, startOfWeek, timeRange, typeColour } from '@/utils/events'

type ViewMode = 'month' | 'week' | 'agenda'

const route = useRoute()
const router = useRouter()
const mode = ref<ViewMode>('month')
const cursor = ref(dayjs())
const types = ref<EventType[]>([])
const selectedTypeIds = ref<number[]>([])
const groupId = ref<number | ''>('')
const groups = ref<{ id: number; name: string }[]>([])
const standaloneDuties = ref<(Duty & { ministry: string })[]>([])
const occurrences = ref<Occurrence[]>([])
const loading = ref(true)
const loadFailed = ref(false)
const error = ref('')
const createNotice = ref('')
const showCreate = ref(false)
const creating = ref(false)
const draft = ref<EventDraft>(emptyDraft(isoDate(dayjs())))

const range = computed(() => {
  if (mode.value === 'week') {
    const start = startOfWeek(cursor.value)
    return { start, end: start.add(6, 'day') }
  }
  const start = cursor.value.startOf('month')
  return { start, end: start.endOf('month') }
})

const heading = computed(() =>
  mode.value === 'week'
    ? `${range.value.start.locale(language.value).format('D MMM')} – ${range.value.end.locale(language.value).format('D MMM YYYY')}`
    : cursor.value.locale(language.value).format('MMMM YYYY'),
)

const weeks = computed(() => monthGrid(cursor.value.startOf('month')))
const weekDays = computed(() => Array.from({ length: 7 }, (_, index) => range.value.start.add(index, 'day')))
const search = ref('')
const expanded = ref('')
const canCreate = computed(() => hasPermission('events.create'))
const filtered = computed(() => {
  const term = search.value.trim().toLowerCase()
  return occurrences.value.filter(event => [event.title, event.eventType.name, event.groupName, event.venue?.name]
    .some(value => value?.toLowerCase().includes(term)))
})
const byDate = computed(() => groupByDate(filtered.value))
const selected = ref('')
const visibleDuties = computed(() => standaloneDuties.value.filter(duty =>
  [duty.label, duty.assigneeName, duty.ministry].some(value => value?.toLowerCase().includes(search.value.trim().toLowerCase()))))
const selectedDate = computed(() => {
  if (selected.value) return selected.value
  const dates = [...byDate.value.keys()].sort()
  return dates.find(d => d >= isoDate(dayjs())) ?? dates[0] ?? isoDate(cursor.value)
})
watch([cursor, mode, search, selectedTypeIds, groupId], () => {
  expanded.value = ''
  selected.value = ''
})
const agendaDays = computed(() =>
  [...byDate.value.entries()].sort(([left], [right]) => left.localeCompare(right)),
)

const onDate = (date: string) => byDate.value.get(date) ?? []

const dutiesUnavailable = ref(false)
let loadSequence = 0
const load = async () => {
  const request = ++loadSequence
  loading.value = true
  dutiesUnavailable.value = false
  standaloneDuties.value = []
  if (!selectedTypeIds.value.length && !groupId.value) {
    void rostersApi.calendar(isoDate(range.value.start), isoDate(range.value.end)).then(rows => {
      if (request === loadSequence) standaloneDuties.value = rows
    }).catch(() => { if (request === loadSequence) dutiesUnavailable.value = true })
  }
  loadFailed.value = false
  try {
    const result = await eventsApi.occurrences({
      start: isoDate(range.value.start),
      end: isoDate(range.value.end),
      typeIds: selectedTypeIds.value,
      groupId: groupId.value || null,
    })
    if (request === loadSequence) occurrences.value = result
  } catch {
    if (request === loadSequence) loadFailed.value = true
  } finally {
    if (request === loadSequence) loading.value = false
  }
}

eventsApi.types().then((rows) => {
  types.value = rows
}).catch(() => { types.value = [] })
import('@/axios').then(({ axios }) =>
  axios.get('/groups', { params: { page: 1, page_size: 100 } }).then((response) => {
    groups.value = response.data.items ?? []
  }),
).catch(() => { groups.value = [] })

watch([cursor, mode, selectedTypeIds, groupId], load, { immediate: true, deep: true })

const step = (direction: number) => {
  cursor.value = mode.value === 'week' ? cursor.value.add(direction, 'week') : cursor.value.add(direction, 'month')
}

const toggleType = (id: number) => {
  selectedTypeIds.value = selectedTypeIds.value.includes(id)
    ? selectedTypeIds.value.filter((value) => value !== id)
    : [...selectedTypeIds.value, id]
}

const openCreate = (date?: string) => {
  if (!canCreate.value) return
  createNotice.value = ''
  const next = emptyDraft(date || isoDate(cursor.value))
  if (groupId.value) next.groupId = Number(groupId.value)
  draft.value = next
  showCreate.value = true
}

const rawQuery = (value: unknown) => (Array.isArray(value) ? value[0] : value)
const groupFromQuery = Number(rawQuery(route.query.group))
if (groupFromQuery) groupId.value = groupFromQuery

onMounted(() => {
  if (rawQuery(route.query.create) === '1') {
    openCreate()
    const query = { ...route.query }
    delete query.create
    router.replace({ query })
  }
})

const createEvent = async () => {
  if (creating.value) return
  if (!draft.value.title.trim() || !draft.value.eventTypeId || !draft.value.startDate) {
    error.value = tr('An event needs a type, title and date.')
    return
  }
  creating.value = true
  try {
    const series = await eventsApi.create(draft.value)
    showCreate.value = false
    // The start of a recurrence window need not be a scheduled meeting.
    // Keep working against older API deployments that only return nextDate.
    const first = series.firstOccurrenceDate === undefined
      ? (series.recurrence ? series.nextDate : series.startDate)
      : series.firstOccurrenceDate
    if (first) {
      await router.push(occurrenceRoute({ seriesId: series.id, originalDate: first }))
    } else {
      createNotice.value = tr('Event saved, but there is no scheduled date to open.')
      await load()
    }
  } catch (err: unknown) {
    error.value = messageOf(err)
  } finally {
    creating.value = false
  }
}

function messageOf(err: unknown) {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : tr('Couldn\'t save the event.')
}
</script>

<template>
  <Toaster :message="error" type="error" :show="Boolean(error)" @close="error = ''" />
  <div class="app-page event-directory">
    <div class="app-page-header">
      <h1 class="grow min-w-0">{{ tr('Events') }}</h1>
      <router-link class="app-link-btn" :to="{ name: 'event-list' }">{{ tr('Event list') }}</router-link>
      <router-link v-if="canOpenRoute('event-types')" class="app-link-btn" :to="{ name: 'event-types' }">{{ tr('Event types') }}</router-link>
      <button v-if="canCreate" class="app-action-primary" @click="openCreate()">{{ tr('Add event') }}</button>
    </div>

    <div class="app-page-section space-y-4">
      <p v-if="createNotice" class="rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-800" role="status">{{ createNotice }}</p>
      <div class="app-panel">
        <div class="event-tools">
          <div class="event-period">
            <button :aria-label="tr('Previous period')" @click="step(-1)">‹</button>
            <h2 aria-live="polite">{{ heading }}</h2>
            <button :aria-label="tr('Next period')" @click="step(1)">›</button>
            <button class="today-btn" @click="cursor = dayjs()">{{ tr('Today') }}</button>
          </div>
          <div class="app-segmented">
            <button v-for="option in (['month','week','agenda'] as const)" :key="option" type="button"
              class="capitalize" :aria-pressed="mode === option" :class="{ 'is-active': mode === option }" @click="mode = option">{{ option }}</button>
          </div>
        </div>
        <div class="event-filters">
          <input type="search" class="app-field" v-model="search" :aria-label="tr('Search calendar')" :placeholder="tr('Search events, groups or venues')" />
          <select v-model="groupId" class="app-field" :aria-label="tr('Filter by group')">
            <option value="">{{ tr('All groups') }}</option>
            <option v-for="group in groups" :key="group.id" :value="group.id">{{ group.name }}</option>
          </select>
          <span v-if="!loading && !loadFailed" class="text-sm text-slate-500">{{ filtered.length }} {{ filtered.length === 1 ? 'event' : 'events' }}</span>
          <button v-if="search || selectedTypeIds.length || groupId" class="text-sm text-sky-700" @click="search=''; selectedTypeIds=[]; groupId=''">{{ tr('Clear filters') }}</button>
        </div>
        <div v-if="types.length" class="flex flex-wrap gap-1.5 px-4 pb-3">
        <button
          v-for="type in types"
          :key="type.id"
          type="button"
          class="app-chip-toggle"
          :class="{ 'is-active': selectedTypeIds.length === 0 || selectedTypeIds.includes(type.id) }"
          :aria-pressed="!selectedTypeIds.length || selectedTypeIds.includes(type.id)" @click="toggleType(type.id)"
        >
          <span class="mr-1 inline-block h-2 w-2 rounded-full" :style="{ background: typeColour(type.colour) }" />
          {{ type.name }}
        </button>
      </div>

      </div>
      <p v-if="!loading && !loadFailed && !filtered.length && mode !== 'agenda'" class="text-sm text-slate-600">{{ tr('No events match this period and filters.') }}</p>
      <p v-if="dutiesUnavailable" role="alert" class="rounded-lg bg-amber-50 p-3 text-sm">
        {{ tr('Standalone duties could not be loaded.') }} <button class="app-link-btn" @click="load">{{ tr('Retry') }}</button>
      </p>
      <LoadingIndicator v-if="loading" :label="tr('Loading events…')" />

      <div v-else-if="loadFailed" class="app-empty-state" role="alert">
        {{ tr('Couldn\'t load the calendar.') }} <button type="button" class="app-link-btn" @click="load">{{ tr('Try again') }}</button>
      </div>

      <div v-else-if="mode === 'month'" class="app-panel overflow-hidden">
        <div class="grid grid-cols-7 border-b border-gray-200 bg-gray-50 text-center text-xs font-medium uppercase tracking-wide text-gray-500">
          <div v-for="label in ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']" :key="label" class="px-1 py-2">{{ label }}</div>
        </div>
        <div v-for="(week, weekIndex) in weeks" :key="weekIndex" class="grid grid-cols-7 border-b border-gray-100 last:border-b-0">
          <div v-for="day in week" :key="isoDate(day)" class="event-cell" :class="{ outside: day.month() !== cursor.month(), chosen: selectedDate === isoDate(day) }">
            <div class="day-label">
              <span :class="{ 'today-number': isoDate(day) === isoDate(dayjs()) }">{{ day.date() }}</span>
              <button v-if="canCreate" :aria-label="tr('Add event on ') + day.locale(language).format('D MMMM YYYY')" @click="openCreate(isoDate(day))">+</button>
            </div>
            <button class="day-pick" :aria-label="day.locale(language).format('D MMMM YYYY') + ', ' + onDate(isoDate(day)).length + tr(' events')"
              :aria-pressed="selectedDate === isoDate(day)" :disabled="day.month() !== cursor.month()" @click="selected=isoDate(day)">
              <span :class="{ 'today-number': isoDate(day) === isoDate(dayjs()) }">{{ day.date() }}</span>
              <span class="flex justify-center gap-0.5">
                <i v-for="event in onDate(isoDate(day)).slice(0,3)" :key="event.key" class="size-1.5 rounded-full" :style="{ background: typeColour(event.eventType.colour) }" />
              </span>
            </button>
            <router-link v-for="event in onDate(isoDate(day)).slice(0, expanded === isoDate(day) ? undefined : 3)" :key="event.key"
              :to="occurrenceRoute(event)" class="calendar-entry" :title="event.title + ' · ' + timeRange(event)"
              :class="{ 'line-through opacity-70': event.status === 'cancelled' }" :style="{ '--accent': typeColour(event.eventType.colour) }">
              <span>{{ event.allDay ? tr('All day') : formatTime(event.startTime) }}</span> {{ event.title }}<template v-if="event.rosterDutyCount"> · {{ event.rosterDutyCount }} {{ tr('rostered') }}</template>
            </router-link>
            <button v-if="onDate(isoDate(day)).length > 3" class="more-events" :aria-expanded="expanded === isoDate(day)"
              @click="expanded = expanded === isoDate(day) ? '' : isoDate(day)">{{ expanded === isoDate(day) ? tr('Show less') : '+' + (onDate(isoDate(day)).length - 3) + tr(' more') }}</button>
          </div>
        </div>
        <section class="day-schedule">
          <div class="flex items-center justify-between p-3">
            <h3 class="text-sm font-semibold">{{ dayjs(selectedDate).locale(language).format('dddd D MMMM') }}</h3>
            <button v-if="canCreate" class="app-link-btn" @click="openCreate(selectedDate)">{{ tr('Add event') }}</button>
          </div>
          <p v-if="!onDate(selectedDate).length" class="px-3 pb-4 text-sm text-slate-500">{{ tr('Nothing scheduled for this day.') }}</p>
          <router-link v-for="event in onDate(selectedDate)" :key="event.key" :to="occurrenceRoute(event)" class="day-event">
            <strong :class="{ 'line-through': event.status === 'cancelled' }">{{ event.title }}</strong>
            <span>{{ timeRange(event) }} · {{ event.eventType.name }}<template v-if="event.venue?.name"> · {{ event.venue.name }}</template></span>
            <span v-if="event.rosterDutyCount">{{ event.rosterDutyCount }} {{ tr('rostered') }}</span>
            <span v-if="event.status === 'cancelled'" class="text-red-700">{{ tr('Cancelled') }}</span>
          </router-link>
        </section>
      </div>

      <div v-else-if="mode === 'week'" class="grid gap-3 lg:grid-cols-7">
        <section v-for="day in weekDays" :key="isoDate(day)" class="app-panel p-3">
          <button type="button" :disabled="!canCreate" class="text-sm font-semibold text-gray-800" @click="openCreate(isoDate(day))">
            {{ day.locale(language).format('ddd D') }}
          </button>
          <button
            v-for="event in onDate(isoDate(day))"
            :key="event.key"
            type="button"
            class="mt-2 block w-full rounded-md border-l-4 bg-gray-50 px-2 py-1.5 text-left"
            :style="{ borderColor: typeColour(event.eventType.colour) }"
            @click="router.push(occurrenceRoute(event))"
          >
            <span class="block text-sm font-medium text-gray-900" :class="{ 'line-through': event.status === 'cancelled' }">{{ event.title }}</span>
            <span class="block text-xs text-gray-500">{{ timeRange(event) }}<template v-if="event.rosterDutyCount"> · {{ event.rosterDutyCount }} {{ tr('rostered') }}</template></span>
          </button>
        </section>
      </div>

      <div v-else class="app-panel">
        <div v-if="agendaDays.length === 0" class="app-empty-state m-4">
          <p>{{ tr('Nothing scheduled in this range.') }}</p>
        </div>
        <div v-for="[date, events] in agendaDays" :key="date" class="border-b border-gray-100 last:border-b-0">
          <h3 class="bg-gray-50 px-4 py-2 text-sm font-semibold text-gray-700">{{ dayjs(date).locale(language).format('dddd D MMMM') }}</h3>
          <button
            v-for="event in events"
            :key="event.key"
            type="button"
            class="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50"
            @click="router.push(occurrenceRoute(event))"
          >
            <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ background: typeColour(event.eventType.colour) }" />
            <span class="w-28 shrink-0 text-sm text-gray-500">{{ timeRange(event) }}</span>
            <span class="min-w-0">
              <span class="block truncate font-medium text-gray-900" :class="{ 'line-through': event.status === 'cancelled' }">{{ event.title }}</span>
              <span class="block truncate text-xs text-gray-500">{{ event.eventType.name }}<template v-if="event.groupName"> · {{ event.groupName }}</template><template v-if="event.rosterDutyCount"> · {{ event.rosterDutyCount }} {{ tr('rostered') }}</template></span>
            </span>
            <span v-if="event.status === 'cancelled'" class="ml-auto text-xs text-red-600">{{ tr('Cancelled') }}</span>
          </button>
        </div>
      </div>
      <section v-if="visibleDuties.length" class="app-panel mt-4 p-4">
        <h2 class="font-semibold text-slate-800">{{ tr('Standalone ministry duties') }}</h2>
        <ul class="mt-2 divide-y divide-slate-100">
          <li v-for="duty in visibleDuties" :key="duty.id" class="py-2 text-sm text-slate-700">
            <strong>{{ dayjs(duty.dutyDate).locale(language).format('ddd D MMM') }} {{ duty.startTime?.slice(0, 5) }}</strong>
            · {{ duty.label }} · {{ duty.assigneeName }} <span class="text-slate-500">({{ duty.ministry }})</span>
          </li>
        </ul>
      </section>
    </div>
  </div>

  <Dialog :show="showCreate" :title="tr('Add event')" :is-form="true" size="lg" @close="showCreate = false" @submit="createEvent">
    <EventForm v-model="draft" mode="create" />
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="showCreate = false">{{ tr('Cancel') }}</Button></div>
        <Button type="submit" :show-loader="creating">{{ tr('Create') }}</Button>
      </div>
    </template>
  </Dialog>
</template>
