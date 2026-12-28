<script setup lang="ts">
import { language, tr } from '@/i18n'
import EventStaffing from "./EventStaffing.vue"
import { hasPermission } from '@/accessSession'
import DatePickerField from '@/components/Forms/DatePickerField.vue'
import WatchOccurrence from '@/components/notifications/WatchOccurrence.vue'
import SongBookletDownloads from '@/components/worship/SongBookletDownloads.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosError } from 'axios'
import dayjs from 'dayjs'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  draftFromOccurrence,
  draftPayload,
  websitePayload,
  draftFromSeries,
  eventsApi,
  locationPayload,
  recurrencePayload,
  type EditScope,
  type RotationChange,
  type EventDraft,
  type EventSeries,
  type Occurrence,
} from '@/api/events'
import EventForm from '@/components/events/EventForm.vue'
import Button from '@/components/Forms/Button.vue'
import DateRangeFields from '@/components/Forms/DateRangeFields.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import { getFullImageUrl } from '@/imageUtils'
import CachedImage from '@/components/CachedImage.vue'
import { humanDate } from '@/utils/dates'
import { locationLine, planRoute, timeRange, typeColour } from '@/utils/events'

const route = useRoute()
const router = useRouter()
const occurrence = ref<Occurrence | null>(null)
const series = ref<EventSeries | null>(null)
const error = ref('')
const loading = ref(true)
const loadFailed = ref(false)
let loadSequence = 0
const notice = ref('')
const editing = ref<'date' | 'series' | null>(null)
const scope = ref<EditScope | 'rotation'>('all')
const effectiveDate = ref('')
const edits = ref<RotationChange[]>([])
watch(effectiveDate, () => { edits.value = [] })

function included(id: number) {
  const history = [...(series.value?.rotationChanges ?? []), ...edits.value]
  return history.filter(r => r.venueId === id && r.effectiveDate <= effectiveDate.value).at(-1)?.included ?? true
}

function toggleVenue(id: number) {
  const existing = edits.value.find(r => r.venueId === id)
  if (existing) edits.value = edits.value.filter(r => r !== existing)
  else edits.value.push({ venueId: id, effectiveDate: effectiveDate.value, included: !included(id) })
}
const draft = ref<EventDraft | null>(null)
const saving = ref(false)
const reason = ref('')
const showCancelRange = ref(false)
const range = ref({ start: '', end: '', reason: '' })
const showDuplicate = ref(false)
const duplicate = ref({ date: '', title: '' })
const imageInput = ref<HTMLInputElement | null>(null)
const imageForSeries = ref(false)

const seriesId = computed(() => Number(route.params.seriesId))
const originalDate = computed(() => String(route.params.date))

const load = async () => {
  const request = ++loadSequence
  loading.value = true
  loadFailed.value = false
  try {
    const [loadedOccurrence, loadedSeries] = await Promise.all([
      eventsApi.occurrence(seriesId.value, originalDate.value),
      eventsApi.series(seriesId.value),
    ])
    if (request !== loadSequence) return
    occurrence.value = loadedOccurrence
    series.value = loadedSeries
  } catch {
    if (request === loadSequence) loadFailed.value = true
  } finally {
    if (request === loadSequence) loading.value = false
  }
}

watch([seriesId, originalDate], () => {
  editing.value = null
  void load()
}, { immediate: true })

const backToEvents = computed(() => route.query.from === 'event-list'
  ? { name: 'event-list', query: route.query.listView === 'recurring' ? { view: 'recurring' } : {} }
  : { name: 'events' })

const startEdit = (kind: 'date' | 'series') => {
  if (!occurrence.value || !series.value) return
  editing.value = kind
  edits.value = []
  effectiveDate.value = [dayjs().format('YYYY-MM-DD'), occurrence.value.date].sort()[1]
  scope.value = kind === 'series' ? 'all' : 'this'
  draft.value = kind === 'series' ? draftFromSeries(series.value) : draftFromOccurrence(occurrence.value)
}

watch([loading, () => route.query.edit], ([busy, edit]) => {
  if (busy || loadFailed.value || !occurrence.value || !hasPermission('events.edit')) return
  if (edit === 'date' || (edit === 'series' && occurrence.value.isRecurring)) {
    startEdit(edit)
    const query = { ...route.query }
    delete query.edit
    void router.replace({ query })
  }
})

const save = async () => {
  if (!draft.value || !occurrence.value) return
  if (!draft.value.title.trim()) {
    error.value = tr('An event needs a title.')
    return
  }
  saving.value = true
  error.value = ''
  try {
    const current = occurrence.value
    let saved: Occurrence
    if (editing.value === 'date' || !current.isRecurring) {
      saved = await eventsApi.updateOccurrence(current.seriesId, current.originalDate, 'this', dateChanges(current, draft.value))
    } else if (scope.value === 'rotation') {
      if (!edits.value.length) {
        error.value = tr('Select a venue to add or remove.')
        return
      }
      const removed = series.value?.possibleVenues?.filter(v => edits.value.some(r => !r.included && r.venueId === v.id))
      if (removed?.length && !confirm(`Remove ${removed.map(v => v.name).join(', ')} from ${effectiveDate.value}? Confirmations for these venues will be cleared on affected dates. Earlier meetings will stay unchanged.`)) return
      const { axios } = await import("@/axios")
      await axios.put(`/events/series/${current.seriesId}`, { rotationChanges: edits.value })
      saved = await eventsApi.occurrence(current.seriesId, current.originalDate)
    } else if (scope.value === 'following') {
      saved = await eventsApi.updateOccurrence(current.seriesId, current.originalDate, 'following', seriesChanges(draft.value))
    } else {
      await eventsApiUpdateSeries(current.seriesId, draft.value)
      saved = await eventsApi.occurrence(current.seriesId, current.originalDate)
    }
    editing.value = null
    notice.value = tr('Saved.')
    if (saved.seriesId !== seriesId.value || saved.originalDate !== originalDate.value) {
      await router.replace({ name: 'event-occurrence', params: { seriesId: saved.seriesId, date: saved.originalDate }, query: route.query })
    } else {
      await load()
    }
  } catch (err) {
    error.value = messageOf(err)
  } finally {
    saving.value = false
  }
}

async function eventsApiUpdateSeries(id: number, value: EventDraft) {
  const { axios } = await import('@/axios')
  await axios.put(`/events/series/${id}`, draftPayload(value))
}

function dateChanges(current: Occurrence, value: EventDraft) {
  return {
    title: value.title.trim(),
    description: value.description || null,
    attendanceMode: value.attendanceMode,
    ...(!current.isRecurring ? websitePayload(value) : {}),
    date: value.startDate === current.date ? undefined : value.startDate,
    startTime: value.startTime || null,
    endTime: value.endTime || null,
    venueId: value.venueId,
    location: locationPayload(value.location),
  }
}

function seriesChanges(value: EventDraft) {
  return {
    title: value.title.trim(),
    description: value.description || null,
    eventTypeId: value.eventTypeId,
    groupId: value.groupId || null,
    ...websitePayload(value),
    allDay: value.allDay,
    startTime: value.allDay ? null : value.startTime || null,
    endTime: value.allDay ? null : value.endTime || null,
    ...(value.venueMode ? { venueMode: value.venueMode } : {}),
    ...(value.venueMode === 'rotating' && value.excludedVenueIds?.length ? { excludedVenueIds: value.excludedVenueIds } : {}),
    venueId: value.venueMode === 'rotating' ? null : value.venueId,
    ...(value.venueMode !== 'rotating' ? { location: locationPayload(value.location) } : {}),
    recurrence: recurrencePayload(value.recurrence),
  }
}

const cancelDate = async () => {
  if (!occurrence.value) return
  try {
    occurrence.value = await eventsApi.cancel(occurrence.value.seriesId, occurrence.value.originalDate, reason.value)
    reason.value = ''
    notice.value = tr('This date is cancelled.')
  } catch (err) {
    error.value = messageOf(err)
  }
}

const restoreDate = async () => {
  if (!occurrence.value) return
  occurrence.value = await eventsApi.restore(occurrence.value.seriesId, occurrence.value.originalDate)
}

const submitRange = async () => {
  if (!occurrence.value) return
  try {
    await eventsApi.cancelRange(occurrence.value.seriesId, range.value)
    showCancelRange.value = false
    notice.value = tr('Those dates are cancelled.')
    await load()
  } catch (err) {
    error.value = messageOf(err)
  }
}

const submitDuplicate = async () => {
  if (!occurrence.value || !duplicate.value.date) return
  try {
    const copy = await eventsApi.duplicateOccurrence(occurrence.value.seriesId, occurrence.value.originalDate, {
      date: duplicate.value.date,
      title: duplicate.value.title || null,
    })
    showDuplicate.value = false
    await router.push({ name: 'event-occurrence', params: { seriesId: copy.seriesId, date: copy.originalDate } })
  } catch (err) {
    error.value = messageOf(err)
  }
}

const onImage = async (event: Event) => {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file || !occurrence.value) return
  try {
    if (imageForSeries.value) {
      await uploadSeries(occurrence.value.seriesId, file)
      occurrence.value = await eventsApi.occurrence(occurrence.value.seriesId, occurrence.value.originalDate)
      notice.value = tr('Series image updated.')
    } else {
      occurrence.value = await eventsApi.uploadOccurrenceImage(occurrence.value.seriesId, occurrence.value.originalDate, file)
      notice.value = tr('Image updated for this date.')
    }
  } catch (err) {
    error.value = messageOf(err)
  }
}

async function uploadSeries(id: number, file: File) {
  await eventsApi.uploadSeriesImage(id, file)
  return eventsApi.occurrence(id, originalDate.value)
}

const removeImage = async () => {
  if (!occurrence.value) return
  occurrence.value = imageForSeries.value
    ? await eventsApi.removeSeriesImage(occurrence.value.seriesId).then(() => eventsApi.occurrence(seriesId.value, originalDate.value))
    : await eventsApi.removeOccurrenceImage(occurrence.value.seriesId, occurrence.value.originalDate)
}

const archive = async () => {
  if (!series.value || !confirm(`Archive “${series.value.title}”? Future dates disappear from the calendar.`)) return
  await eventsApi.archiveSeries(series.value.id)
  await router.push({ name: 'events' })
}

function messageOf(err: unknown) {
  const detail = (err as AxiosError<{ detail?: string }>).response?.data?.detail
  return typeof detail === 'string' ? detail : tr('Couldn\'t save that change.')
}
async function loadBookletRequest() {
  return { seriesId: seriesId.value, date: originalDate.value }
}
</script>

<template>
  <Toaster :message="error" type="error" :show="Boolean(error)" @close="error = ''" />
  <Toaster :message="notice" type="success" :show="Boolean(notice)" :timeout="2500" @close="notice = ''" />
  <LoadingIndicator v-if="loading" :label="tr('Loading event…')" />
  <div v-else-if="loadFailed" class="app-page-section app-empty-state" role="alert">
    {{ tr('Couldn\'t open this event.') }} <button type="button" class="app-link-btn" @click="load">{{ tr('Try again') }}</button>
  </div>
  <div class="app-page" v-else-if="occurrence && series">
    <div class="app-page-header">
      <router-link class="inline-flex shrink-0 text-gray-600 no-underline hover:text-sky-600" :to="backToEvents" :aria-label="route.query.from === 'event-list' ? tr('Back to event list') : tr('Back to events')">
        <svg class="h-6 w-6" viewBox="0 0 24 24"><path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z" /></svg>
      </router-link>
      <h1 class="grow min-w-0" :class="{ 'line-through': occurrence.status === 'cancelled' }">{{ occurrence.title }}</h1>
      <router-link v-if="occurrence.status !== 'cancelled'" class="app-link-btn" :to="{path:'/attendance',query:{meeting:occurrence.seriesId+':'+occurrence.originalDate,end:occurrence.date}}">{{ tr('Attendance') }}</router-link>
      <span class="rounded-full px-2.5 py-0.5 text-xs font-medium text-white" :style="{ background: typeColour(occurrence.eventType.colour) }">
        {{ occurrence.eventType.name }}
      </span>
      <WatchOccurrence :series-id="seriesId" :date="originalDate" :service="occurrence.eventType.hasOrderOfService" />
    </div>

    <div class="app-detail-grid">
      <div class="app-detail-primary space-y-5">
        <div class="app-panel app-panel-pad py-6">
          <p class="text-sm text-gray-500">{{ dayjs(occurrence.date).locale(language).format('dddd D MMMM YYYY') }}</p>
          <p class="mt-1 text-lg font-medium text-gray-900">{{ timeRange(occurrence) }}</p>
          <p class="mt-2 text-sm text-gray-600">{{ occurrence.scheduleLabel }}</p>
          <p v-if="occurrence.groupName" class="mt-2 text-sm text-gray-600">{{ occurrence.groupName }}</p>
          <section v-if="occurrence.venueMode === 'rotating'" :aria-label="tr('Rotating venues')" class="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            <p class="font-medium">{{ occurrence.venue ? tr('Confirmed venue: ') + locationLine(occurrence.location, occurrence.venue) : tr('No venue confirmed') }}</p>
            <div class="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p class="text-xs font-semibold text-slate-600">{{ tr('Possible venues') }}</p>
              <button v-if="occurrence.isRecurring && series.venueMode === 'rotating'" type="button" class="app-link-btn"
                @click="startEdit('series'); scope = 'rotation'">{{ tr('Edit rotation') }}</button>
            </div>
            <ul :aria-label="tr('Possible venues')" class="mt-1 flex flex-wrap gap-1.5">
              <li v-for="venue in occurrence.possibleVenues" :key="venue.id" class="rounded-full bg-white px-2 py-1">{{ venue.name }}</li>
            </ul>
          </section>
          <p v-else-if="locationLine(occurrence.location, occurrence.venue)" class="mt-2 text-sm text-gray-700">{{ locationLine(occurrence.location, occurrence.venue) }}</p>
          <a v-if="occurrence.location.onlineUrl" class="mt-1 block text-sm" :href="occurrence.location.onlineUrl">{{ occurrence.location.onlineUrl }}</a>
          <p v-if="occurrence.description" class="mt-4 text-sm leading-6 text-gray-700">{{ occurrence.description }}</p>
          <p v-if="occurrence.status === 'cancelled'" class="mt-4 text-sm font-medium text-red-700">
            {{ tr('Cancelled') }}<template v-if="occurrence.cancelReason">: {{ occurrence.cancelReason }}</template>
          </p>
          <p v-if="occurrence.overriddenFields.length" class="mt-3 text-xs text-gray-500">
            {{ tr('This date differs from the series:') }} {{ occurrence.overriddenFields.join(', ') }}.
          </p>
          <CachedImage v-if="occurrence.imageId" class="mt-4 max-h-56 rounded-lg object-cover" :src="getFullImageUrl('/images/' + occurrence.imageId)" alt="" />
        </div>

        <EventStaffing v-if="occurrence.status !== 'cancelled'" :key="occurrence.key" :series="occurrence.seriesId" :day="occurrence.originalDate" :date="occurrence.date" />
        <div v-if="occurrence.eventType.hasOrderOfService" class="app-panel app-panel-pad py-6">
          <h2>{{ tr('Order of service') }}</h2>
          <p class="mt-2 text-sm text-gray-600">
            {{ occurrence.planState === 'final' ? tr('Final') : occurrence.planState === 'draft' ? tr('Draft') : tr('Not started') }}
            · {{ occurrence.planItemCount }} {{ occurrence.planItemCount === 1 ? 'item' : 'items' }}
          </p>
          <p v-if="occurrence.rosterDutyCount" class="mt-2 text-sm font-medium text-sky-800">{{ occurrence.rosterDutyCount }} {{ tr('published ministry') }} {{ occurrence.rosterDutyCount === 1 ? 'assignment' : 'assignments' }} {{ tr('for this service.') }}</p>
          <router-link class="app-link-btn mt-4" :to="planRoute(occurrence)">{{ tr('Open the plan') }}</router-link>
          <SongBookletDownloads
            v-if="occurrence.status !== 'cancelled' && occurrence.planItemCount > 0" collapsible
            class="mt-4" :key="seriesId + ':' + originalDate" :title="occurrence.title + ' ' + occurrence.date"
            :load-request="loadBookletRequest" />
        </div>
      </div>

      <div class="app-detail-aside">
        <div class="app-panel app-panel-pad space-y-3 py-6">
          <h2>{{ tr('Actions') }}</h2>
          <div class="flex flex-wrap gap-2">
            <Button @click="startEdit('date')">{{ tr('Edit this date') }}</Button>
            <Button v-if="occurrence.isRecurring" stealth @click="startEdit('series')">{{ tr('Edit the series') }}</Button>
            <button type="button" class="app-link-btn" @click="showDuplicate = true">{{ tr('Duplicate') }}</button>
            <button v-if="occurrence.status === 'cancelled'" type="button" class="app-link-btn" @click="restoreDate">{{ tr('Restore this date') }}</button>
            <button v-else type="button" class="app-danger-btn" @click="cancelDate">{{ tr('Cancel this date') }}</button>
          </div>
          <input v-if="occurrence.status !== 'cancelled'" v-model="reason" class="app-field" :placeholder="tr('Reason for cancelling')" />
          <label class="inline-flex items-center gap-2 text-sm text-gray-700">
            <input v-model="imageForSeries" type="checkbox" />
            {{ tr('Apply the image to every date') }}
          </label>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="app-link-btn" @click="imageInput?.click()">{{ occurrence.imageId ? tr('Replace image') : tr('Add image') }}</button>
            <button v-if="occurrence.imageId" type="button" class="app-link-btn" @click="removeImage">{{ tr('Remove image') }}</button>
            <input ref="imageInput" class="hidden" type="file" accept="image/*" @change="onImage" />
          </div>
          <button v-if="occurrence.isRecurring" type="button" class="app-link-btn" @click="showCancelRange = true">{{ tr('Cancel a range of dates') }}</button>
          <button type="button" class="app-danger-btn" @click="archive">{{ tr('Archive series') }}</button>
          <p v-if="series.nextDate" class="text-xs text-gray-500">{{ tr('Next date:') }} {{ humanDate(series.nextDate) }}</p>
        </div>
      </div>
    </div>
  </div>

  <Dialog :show="editing !== null" :title="editing === 'series' ? tr('Edit the series') : tr('Edit this date')" :is-form="true" size="lg" @close="editing = null" @submit="save">
    <div v-if="editing === 'series' && occurrence?.isRecurring" class="mb-4">
      <p class="app-label">{{ tr('Apply to') }}</p>
      <div class="app-segmented">
        <button type="button" :class="{ 'is-active': scope === 'all' }" @click="scope = 'all'">{{ tr('All dates') }}</button>
        <button type="button" :class="{ 'is-active': scope === 'following' }" @click="scope = 'following'">{{ tr('This date and following') }}</button>
        <button v-if="series?.venueMode === 'rotating'" type="button" :class="{ 'is-active': scope === 'rotation' }" @click="scope = 'rotation'">{{ tr('Venue rotation') }}</button>
      </div>
      <p v-if="scope !== 'rotation'" class="mt-2 text-xs text-gray-500">{{ tr('All dates clears matching overrides. This date and following starts a new series.') }}</p>
    </div>
    <fieldset v-if="scope === 'rotation' && series" class="space-y-3">
      <legend class="app-label">{{ tr('Venues for this series') }}</legend>
      <label class="block">{{ tr('Effective from') }}
        <input v-model="effectiveDate" class="app-field" type="date" required :min="dayjs().format('YYYY-MM-DD')" />
      </label>
      <p class="text-sm">{{ tr('Choose a date first. Changing it resets your selections. Later scheduled changes still apply.') }}</p>
      <label v-for="v in series.possibleVenues" :key="v.id" class="flex gap-2">
        <input type="checkbox" :checked="included(v.id)" @change="toggleVenue(v.id)" />
        {{ v.name }}
        <span v-for="r in series.rotationChanges?.filter(r => r.venueId === v.id && r.effectiveDate > effectiveDate)" :key="r.effectiveDate" class="text-xs">
          {{ r.included ? tr('Returns') : tr('Leaves') }} {{ r.effectiveDate }}
        </span>
      </label>
      <p v-if="edits.some(r => !r.included)" class="text-sm text-amber-800">{{ tr('Removing a venue clears its confirmations from the selected date until it rejoins.') }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
    </fieldset>
    <EventForm v-else-if="draft"
      :can-edit-rotation="editing === 'series' && series?.venueMode === 'rotating' && draft.groupId === series.groupId"
      @edit-rotation="scope = 'rotation'"
      :allowed-venues="draft.venueMode === 'rotating' && draft.groupId === series?.groupId && occurrence?.venueMode === 'rotating' ? occurrence.possibleVenues?.map(v => v.id) : undefined" v-model="draft" :once-off="!occurrence?.isRecurring" :mode="editing === 'series' ? 'series' : 'occurrence'" />
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="editing = null">{{ tr('Cancel') }}</Button></div>
        <Button type="submit" :show-loader="saving">{{ tr('Save') }}</Button>
      </div>
    </template>
  </Dialog>

  <Dialog :show="showCancelRange" :title="tr('Cancel a range')" :is-form="true" @close="showCancelRange = false" @submit="submitRange">
    <div class="space-y-3">
      <DateRangeFields v-model:start="range.start" v-model:end="range.end" />
      <input v-model="range.reason" class="app-field" :placeholder="tr('Reason')" />
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="showCancelRange = false">{{ tr('Close') }}</Button></div>
        <Button type="submit">{{ tr('Cancel dates') }}</Button>
      </div>
    </template>
  </Dialog>

  <Dialog :show="showDuplicate" :title="tr('Duplicate this date')" :is-form="true" @close="showDuplicate = false" @submit="submitDuplicate">
    <div class="space-y-3">
      <p class="text-sm text-gray-600">{{ tr('Copies this date, including its order of service, to a new once-off event.') }}</p>
      <label class="app-label" for="duplicate-date">{{ tr('New date') }}</label>
      <DatePickerField id="duplicate-date" v-model="duplicate.date" />
      <input v-model="duplicate.title" class="app-field" :placeholder="tr('Title, if it should change')" />
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="showDuplicate = false">{{ tr('Close') }}</Button></div>
        <Button type="submit">{{ tr('Duplicate') }}</Button>
      </div>
    </template>
  </Dialog>
</template>
