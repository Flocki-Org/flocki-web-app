<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, inject, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { hasPermission } from '@/accessSession'
import { eventsApi, type EventSeries, type Occurrence } from '@/api/events'
import { CHURCH_VENUE_ID, type Venue } from '@/api/venues'
import { isoDate, occurrenceRoute } from '@/utils/events'
import Button from '@/components/Forms/Button.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'

const props = defineProps<{
  ministryId: number
  ministry: Record<string, any>
}>()
const emit = defineEmits<{ notice: [string]; error: [string] }>()
const axios = inject<AxiosInstance>('axios')!

const series = ref<EventSeries[]>([])
const upcoming = ref<Occurrence[]>([])
const recent = ref<Occurrence[]>([])
const loading = ref(true)
const failed = ref(false)
const saving = ref(false)
const linking = ref<EventSeries | null>(null)
const groupId = ref<number | ''>('')
const venueId = ref<number | ''>('')
const venueNeeded = ref(false)
const venues = ref<Venue[]>([])
const venueError = ref('')

const groups = computed(() => (props.ministry.groups ?? []) as { id: number; name: string }[])
const canEdit = computed(() => hasPermission('events.edit'))
const range = computed(() => ({
  recentStart: isoDate(dayjs().subtract(30, 'day')),
  today: isoDate(dayjs()),
  upcomingEnd: isoDate(dayjs().add(90, 'day')),
}))

const messageOf = (err: unknown, fallback: string) => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

async function load() {
  loading.value = true
  failed.value = false
  try {
    series.value = await eventsApi.seriesList({ ministryId: props.ministryId })
    const [next, past] = await Promise.all([
      eventsApi.occurrences({ start: range.value.today, end: range.value.upcomingEnd, ministryId: props.ministryId, includeCancelled: false }),
      eventsApi.occurrences({ start: range.value.recentStart, end: range.value.today, ministryId: props.ministryId, includeCancelled: false }),
    ])
    const ids = new Set(series.value.map((item) => item.id))
    upcoming.value = next.filter((item) => ids.has(item.seriesId))
    recent.value = past.filter((item) => ids.has(item.seriesId) && item.date < range.value.today)
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

function datesFor(seriesId: number, rows: Occurrence[]) {
  return rows.filter((item) => item.seriesId === seriesId).slice(0, 4)
}

async function openLink(item: EventSeries) {
  linking.value = item
  groupId.value = item.groupId ?? ''
  venueId.value = item.venueId ?? ''
  venueNeeded.value = false
  venueError.value = ''
  venues.value = []
}

async function loadVenues(id: number) {
  venues.value = (await axios.get<Venue[]>('/venues', { params: { group_id: id } })).data
}

async function saveLink() {
  if (!linking.value || saving.value) return
  const nextGroup = groupId.value === '' ? null : Number(groupId.value)
  if (nextGroup && linking.value.venueId && linking.value.venueId !== CHURCH_VENUE_ID && !venueNeeded.value) {
    await loadVenues(nextGroup)
    if (!venues.value.some((venue) => venue.id === linking.value?.venueId)) {
      venueNeeded.value = true
      venueError.value = `${linking.value.venue?.name || 'This venue'} is not approved for that group. Choose a venue before saving.`
      return
    }
  }
  if (venueNeeded.value && venueId.value === '') {
    venueError.value = tr('Choose a venue for this group.')
    return
  }
  saving.value = true
  try {
    await eventsApi.updateSeries(linking.value.id, {
      groupId: nextGroup,
      ...(venueNeeded.value ? { venueId: Number(venueId.value) } : {}),
    })
    emit('notice', nextGroup ? 'Series linked to the group. The group applies to every date in the series.' : 'Series left on the ministry with no group.')
    linking.value = null
    await load()
  } catch (err) {
    const detail = messageOf(err, "Couldn't update the series group.")
    if (/venue/i.test(detail) && nextGroup) {
      venueNeeded.value = true
      venueError.value = detail + ' Choose a venue before saving.'
      await loadVenues(nextGroup).catch(() => { venues.value = [] })
    } else {
      emit('error', detail)
    }
  } finally {
    saving.value = false
  }
}

watch(() => props.ministryId, () => { void load() }, { immediate: true })
watch(groupId, async (id) => {
  venueNeeded.value = false
  venueError.value = ''
  if (id) await loadVenues(Number(id)).catch(() => { venues.value = [] })
})
</script>

<template>
  <section class="app-panel">
    <header class="app-panel-pad py-5">
      <h2>{{ tr('Events') }}</h2>
      <p class="mt-1 text-sm text-slate-600">{{ tr('Series linked to this ministry by event type or by a group in the ministry. Linking a group applies to every date in the series.') }}</p>
    </header>
    <LoadingIndicator v-if="loading" variant="section" :label="tr('Loading ministry events…')" />
    <p v-else-if="failed" class="app-panel-pad pb-6 text-sm text-red-700" role="alert">
      {{ tr('Couldn\'t load ministry events.') }} <button type="button" class="app-link-btn" @click="load">{{ tr('Try again') }}</button>
    </p>
    <p v-else-if="!series.length" class="app-panel-pad pb-6 text-sm text-slate-600">{{ tr('No linked event series yet. Link event types in ministry settings, or link a series to a group in this ministry.') }}</p>
    <ul v-else class="divide-y divide-gray-100">
      <li v-for="item in series" :key="item.id" class="px-4 py-4 sm:px-6">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <router-link v-if="item.nextDate" class="font-medium no-underline" :to="{ name: 'event-occurrence', params: { seriesId: item.id, date: item.nextDate } }">{{ item.title }}</router-link>
            <p v-else class="font-medium text-gray-900">{{ item.title }}</p>
            <p class="text-xs text-gray-500">{{ item.eventType.name }} · {{ item.scheduleLabel }}</p>
            <p class="mt-1 text-sm text-slate-600">{{ item.groupName ? tr('Group · ') + item.groupName : tr('No group') }}</p>
          </div>
          <Button v-if="canEdit" stealth @click="openLink(item)">{{ tr('Link group') }}</Button>
        </div>
        <div class="mt-2 grid gap-2 text-sm text-slate-600 sm:grid-cols-2">
          <div>
            <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ tr('Upcoming') }}</p>
            <p v-if="!datesFor(item.id, upcoming).length">{{ tr('None in the next 90 days.') }}</p>
            <router-link v-for="row in datesFor(item.id, upcoming)" :key="row.key" class="block no-underline" :to="occurrenceRoute(row)">{{ row.date }}</router-link>
          </div>
          <div>
            <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ tr('Recent') }}</p>
            <p v-if="!datesFor(item.id, recent).length">{{ tr('None in the last 30 days.') }}</p>
            <router-link v-for="row in datesFor(item.id, recent)" :key="row.key" class="block no-underline" :to="occurrenceRoute(row)">{{ row.date }}</router-link>
          </div>
        </div>
      </li>
    </ul>
  </section>

  <Dialog :show="Boolean(linking)" :title="tr('Link series to a group')" :is-form="true" @close="linking = null" @submit="saveLink">
    <div class="space-y-3">
      <p class="text-sm text-slate-600">{{ tr('The group applies to the whole series, including every date. Clearing the group leaves the series on this ministry.') }}</p>
      <label class="block text-sm">
        <span class="app-label">{{ tr('Group in this ministry') }}</span>
        <select v-model="groupId" class="app-field">
          <option value="">{{ tr('No group') }}</option>
          <option v-for="group in groups" :key="group.id" :value="group.id">{{ group.name }}</option>
        </select>
      </label>
      <p v-if="venueError" class="text-sm text-amber-800" role="alert">{{ venueError }}</p>
      <label v-if="venueNeeded" class="block text-sm">
        <span class="app-label">{{ tr('Venue') }}</span>
        <select v-model="venueId" class="app-field">
          <option value="">{{ tr('Choose a venue') }}</option>
          <option v-for="venue in venues" :key="venue.id" :value="venue.id">{{ venue.name }}</option>
        </select>
      </label>
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth type="button" @click="linking = null">{{ tr('Cancel') }}</Button></div>
        <Button type="submit" :show-loader="saving">{{ tr('Save') }}</Button>
      </div>
    </template>
  </Dialog>
</template>
