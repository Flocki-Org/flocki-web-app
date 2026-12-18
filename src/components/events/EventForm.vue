<script setup lang="ts">
import DatePickerField from '@/components/Forms/DatePickerField.vue'
import type { AxiosInstance } from 'axios'
import { computed, inject, onMounted, ref, watch } from 'vue'
import type { Address, EventDraft, EventType } from '@/api/events'
import AddressEntry from '@/components/AddressEntry.vue'
import { addressProblem, emptyAddress } from '@/addressForm'
import { CHURCH_VENUE_ID, ONLINE_VENUE_ID, readVenueId, type Venue } from '@/api/venues'
import RecurrenceEditor from '@/components/events/RecurrenceEditor.vue'

const props = defineProps<{
  canEditRotation?: boolean
  allowedVenues?: number[]
  modelValue: EventDraft
  mode?: 'create' | 'occurrence' | 'series'
  serviceOnly?: boolean
  onceOff?: boolean
}>()

const emit = defineEmits<{
  'editRotation': []
  'update:modelValue': [EventDraft]
}>()

const axios = inject<AxiosInstance>('axios')!
const types = ref<EventType[]>([])
const groups = ref<{ id: number; name: string }[]>([])
const addresses = ref<Address[]>([])
const venues = ref<Venue[]>([])
const venuesReady = ref(false)
const venueLoadError = ref(false)
const retryVenues = ref(0)
const canRotate = computed(() => props.mode !== 'occurrence' && props.modelValue.groupId != null && !!props.modelValue.recurrence)
const rotating = computed(() => props.modelValue.venueMode === 'rotating')
const rotatingSeries = computed(() => rotating.value && props.mode !== 'occurrence')
function changeRecurrence(recurrence: EventDraft['recurrence']) {
  patch({ recurrence, ...(!recurrence && rotating.value ? { venueMode: 'fixed', excludedVenueIds: [], requireFixedVenue: true } : {}) })
}
const inheritedVenue = computed(() => props.mode === 'occurrence' && !!props.modelValue.venueName && props.modelValue.venueId === undefined)
const savedVenue = computed(() => props.modelValue.venueId != null)
const requiresVenue = computed(() => (props.mode === 'create' || (props.mode === 'series' && props.modelValue.requireFixedVenue)) && props.modelValue.groupId != null && venuesReady.value)
const showLegacyLocation = computed(() => {
  if (rotating.value || savedVenue.value || inheritedVenue.value || requiresVenue.value) return false
  if (props.mode !== 'occurrence' || props.onceOff || !venuesReady.value) return true
  const legacy = props.modelValue.location
  return props.modelValue.venueId === undefined && !!(legacy.useChurchAddress || legacy.addressId || legacy.venue)
})
const selectedVenue = computed(() => venues.value.find(v => v.id === props.modelValue.venueId))
watch([() => props.modelValue.groupId, retryVenues], ([groupId], _previous, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  venues.value = []
  venuesReady.value = false
  venueLoadError.value = false
  void axios.get<Venue[]>('/venues', { params: groupId != null ? { group_id: groupId } : {}, signal: controller.signal })
    .then(({ data }) => {
      if (controller.signal.aborted || !Array.isArray(data)) return
      venues.value = data
      venuesReady.value = true
      if (props.mode === 'create' && !rotating.value && props.modelValue.venueId === undefined &&
          props.modelValue.location.useChurchAddress && data.some(v => v.id === CHURCH_VENUE_ID)) {
        patch({ venueId: CHURCH_VENUE_ID })
      }
    })
    .catch(err => {
      if (!controller.signal.aborted && err?.response?.status !== 404) venueLoadError.value = true
    })
}, { immediate: true })

const excluded = computed(() => props.modelValue.excludedVenueIds ?? [])
function toggleInitialVenue(id: number) {
  patch({ excludedVenueIds: excluded.value.includes(id)
    ? excluded.value.filter(value => value !== id)
    : [...excluded.value, id] })
}

function chooseGroup(groupId: number | null) {
  patch({ groupId, attendanceMode: props.modelValue.attendanceMode === "group" && !groupId ? "both" : props.modelValue.attendanceMode, excludedVenueIds: [], ...(!groupId && rotating.value ? { venueMode: 'fixed' } : {}), ...(savedVenue.value && props.modelValue.venueId !== CHURCH_VENUE_ID ? { venueId: null, venueName: null } : {}) })
}

function chooseVenue(value: string) {
  const venueId = readVenueId(value)
  patch({
    venueId,
    venueName: venues.value.find(v => v.id === venueId)?.name ?? null,
    ...(rotating.value && venueId !== ONLINE_VENUE_ID
      ? { location: { useChurchAddress: false } } : {}),
  })
}
const addingAddress = ref(false)
const addressError = ref('')
const newAddress = ref(emptyAddress())

const seriesFields = computed(() => props.mode !== 'occurrence')
const selectedType = computed(() => types.value.find((type) => type.id === props.modelValue.eventTypeId) ?? null)

const patch = (partial: Partial<EventDraft>) => {
  emit('update:modelValue', { ...props.modelValue, ...partial })
}

function setWebsitePublic(enabled: boolean) {
  patch({ websitePublic: enabled, websiteImmediate: enabled && !!props.modelValue.websiteImmediate })
}

const addressLine = (address: Address) =>
  [[address.streetNumber, address.street].filter(Boolean).join(' '), address.suburb, address.city].filter(Boolean).join(', ')

onMounted(async () => {
  const [typeResponse, groupResponse, addressResponse] = await Promise.all([
    axios.get<EventType[]>('/events/types'),
    axios.get('/groups', { params: { page: 1, page_size: 100 } }).catch(() => ({ data: { items: [] } })),
    axios.get<Address[]>('/addresses').catch(() => ({ data: [] })),
  ])
  types.value = props.serviceOnly ? typeResponse.data.filter(type => type.hasOrderOfService) : typeResponse.data
  groups.value = groupResponse.data.items ?? []
  addresses.value = addressResponse.data
  if (!props.modelValue.eventTypeId && types.value[0]) {
    chooseType(types.value[0].id)
  }
})

const attendanceChanged = ref(false)
const chooseType = (id: number) => {
  const type = types.value.find((entry) => entry.id === id)
  patch({
    eventTypeId: id,
    ...(props.mode === 'create' && !attendanceChanged.value ? {attendanceMode: type?.tracksAttendance ? 'both' : 'off'} : {}),
    ...(props.mode === 'create' && !rotating.value && props.modelValue.venueId === undefined &&
      type?.defaultLocation === 'church' && venues.value.some(v => v.id === CHURCH_VENUE_ID)
      ? { venueId: CHURCH_VENUE_ID } : {}),
    location: {
      ...props.modelValue.location,
      useChurchAddress: type ? type.defaultLocation === 'church' : props.modelValue.location.useChurchAddress,
    },
  })
}

const saveAddress = async () => {
  addressError.value = ''
  const draft = newAddress.value
  const problem = addressProblem(draft)
  if (problem) {
    addressError.value = problem
    return
  }
  const response = await axios.post<Address>('/addresses', { ...draft, type: 'event' })
  addresses.value = [...addresses.value, response.data]
  addingAddress.value = false
  patch({ location: { ...props.modelValue.location, useChurchAddress: false, addressId: response.data.id } })
}
</script>

<template>
  <div class="space-y-4">
    <div v-if="seriesFields">
      <label class="app-label" for="event-type">{{ serviceOnly ? 'Service type' : 'Event type' }}</label>
      <select id="event-type" class="app-field" :value="modelValue.eventTypeId ?? ''" @change="chooseType(Number(($event.target as HTMLSelectElement).value))">
        <option v-for="type in types" :key="type.id" :value="type.id">{{ type.name }}</option>
      </select>
      <p v-if="selectedType && !serviceOnly" class="mt-1 text-xs text-gray-500">
        {{ selectedType.hasOrderOfService ? 'Has an order of service.' : 'No order of service.' }}

      </p>
    </div>

    <div>
      <label class="app-label" for="event-title">Title</label>
      <input id="event-title" class="app-field" type="text" :value="modelValue.title" @input="patch({ title: ($event.target as HTMLInputElement).value })" />
    </div>

    <div>
      <label class="app-label" for="event-description">Description</label>
      <textarea id="event-description" class="app-field min-h-20" :value="modelValue.description ?? ''" @input="patch({ description: ($event.target as HTMLTextAreaElement).value })" />
    </div>

    <fieldset class="rounded-xl border border-gray-200 p-4 space-y-2">
      <label class="flex items-center gap-2 font-medium">
        <input type="checkbox" :checked="!!modelValue.attendanceMode && modelValue.attendanceMode !== 'off'"
          @change="attendanceChanged = true; patch({attendanceMode: ($event.target as HTMLInputElement).checked ? 'both' : 'off'})">
        Track attendance
      </label>
      <template v-if="modelValue.attendanceMode && modelValue.attendanceMode !== 'off'">
        <p v-if="modelValue.groupId" class="text-sm text-gray-600">Start with the group list and add visitors for each meeting.</p>
        <select v-else class="app-field" aria-label="Attendance method" :value="modelValue.attendanceMode"
          @change="attendanceChanged = true; patch({attendanceMode: ($event.target as HTMLSelectElement).value})">
          <option value="names">Names</option><option value="room">Headcount only</option><option value="both">Names and headcount</option>
        </select>
      </template>
    </fieldset>
    <fieldset id="event-website" v-if="seriesFields || onceOff" class="space-y-2 rounded-lg border border-slate-200 p-4 text-sm">
      <legend class="app-label px-1">Church website</legend>
      <label class="flex items-center gap-2 font-medium">
        <input type="checkbox" :checked="modelValue.websitePublic" @change="setWebsitePublic(($event.target as HTMLInputElement).checked)" />
        Show on the public Events page
      </label>
      <p class="text-xs text-slate-600">Visitors see the title, date, time and public details. The description above stays private.</p>
      <label class="flex items-center gap-2" :class="{ 'text-slate-400': !modelValue.websitePublic }">
        <input type="checkbox" :disabled="!modelValue.websitePublic" :checked="modelValue.websiteImmediate"
          @change="patch({ websiteImmediate: ($event.target as HTMLInputElement).checked })" />
        Show immediately, even outside the website’s date range
      </label>
      <div v-if="modelValue.websitePublic">
        <label class="app-label" for="website-details">Public details (optional)</label>
        <textarea id="website-details" class="app-field min-h-20" maxlength="10000" :value="modelValue.websiteDetails ?? ''"
          @input="patch({ websiteDetails: ($event.target as HTMLTextAreaElement).value })" />
        <p v-if="modelValue.recurrence" class="text-xs text-slate-600">Only the next available date appears on the website.</p>
      </div>
    </fieldset>
    <p v-else class="text-sm text-slate-600">Edit the series to change website visibility.</p>

    <div class="grid gap-3 sm:grid-cols-3">
      <div>
        <label class="app-label" for="event-date">{{ mode === 'occurrence' ? 'Date' : 'Starts' }}</label>
        <DatePickerField id="event-date" :model-value="modelValue.startDate" @update:model-value="patch({ startDate: $event ?? '' })" />
      </div>
      <div>
        <label class="app-label" for="event-start">Start time</label>
        <input id="event-start" class="app-field" type="time" :disabled="modelValue.allDay" :value="modelValue.startTime ?? ''" @input="patch({ startTime: ($event.target as HTMLInputElement).value })" />
      </div>
      <div>
        <label class="app-label" for="event-end">End time</label>
        <input id="event-end" class="app-field" type="time" :disabled="modelValue.allDay" :value="modelValue.endTime ?? ''" @input="patch({ endTime: ($event.target as HTMLInputElement).value })" />
      </div>
    </div>

    <label v-if="seriesFields" class="inline-flex items-center gap-2 text-sm text-gray-700">
      <input type="checkbox" :checked="modelValue.allDay" @change="patch({ allDay: ($event.target as HTMLInputElement).checked, startTime: null, endTime: null })" />
      All day
    </label>

    <div v-if="seriesFields">
      <label class="app-label" for="event-group">Group</label>
      <select id="event-group" class="app-field" :value="modelValue.groupId ?? ''" @change="chooseGroup(Number(($event.target as HTMLSelectElement).value) || null)">
        <option value="">No group</option>
        <option v-for="group in groups" :key="group.id" :value="group.id">{{ group.name }}</option>
      </select>
      <p class="mt-1 text-xs text-gray-500">Group members are the expected attendees.</p>
    </div>

    <RecurrenceEditor v-if="seriesFields" :start-date="modelValue.startDate" :model-value="modelValue.recurrence" @update:model-value="changeRecurrence" />

    <fieldset class="space-y-3">
      <legend class="app-label">Location</legend>
      <label v-if="canRotate" class="block">
        <span class="app-label">Venue arrangement</span>
        <select class="app-field" :value="modelValue.venueMode ?? 'fixed'"
          @change="patch(($event.target as HTMLSelectElement).value === 'rotating' ? { venueMode: 'rotating', venueId: null, venueName: null, location: { useChurchAddress: false } } : { venueMode: 'fixed', excludedVenueIds: [], requireFixedVenue: true })">
          <option value="fixed">Fixed venue</option>
          <option value="rotating">Rotating venues</option>
        </select>
      </label>
      <div v-if="rotatingSeries" class="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
        <button v-if="canEditRotation" type="button" class="app-link-btn mb-2" @click="emit('editRotation')">Edit rotation</button>
        <p v-if="canEditRotation">Each meeting can use one of these venues. There’s no need to confirm one in advance.</p>
        <p v-else>Choose the venues for this rotation. Keep at least one selected. You can confirm each meeting later.</p>
        <ul v-if="venuesReady" aria-label="Possible venues" class="mt-2 space-y-1">
          <li v-for="venue in venues.filter(v => !allowedVenues || allowedVenues.includes(v.id))" :key="venue.id">
            <span v-if="canEditRotation">{{ venue.name }}</span>
            <label v-else class="flex items-center gap-2 py-1">
              <input type="checkbox" :checked="!excluded.includes(venue.id)"
                :disabled="!excluded.includes(venue.id) && venues.length - excluded.length <= 1"
                @change="toggleInitialVenue(venue.id)" />
              {{ venue.name }}
            </label>
          </li>
        </ul>
      </div>
      <div v-else-if="venuesReady" class="space-y-1">
        <label class="app-label" for="event-venue">Venue</label>
        <select id="event-venue" class="app-field" :required="requiresVenue" :value="modelValue.venueId ?? ''" @change="chooseVenue(($event.target as HTMLSelectElement).value)">
          <option value="">{{ mode === 'occurrence' && !onceOff ? rotating ? 'No venue confirmed' : 'Use the series venue' : requiresVenue ? 'Choose a venue' : 'No saved venue' }}</option>
          <option v-if="savedVenue && !selectedVenue" :value="modelValue.venueId" disabled>{{ modelValue.venueName || 'Current venue' }}</option>
          <option v-for="venue in venues.filter(v => !allowedVenues || allowedVenues.includes(v.id))" :key="venue.id" :value="venue.id">{{ venue.name }}</option>
        </select>
        <p v-if="selectedVenue?.address" class="text-xs text-slate-600">{{ selectedVenue.address }}</p>
        <p v-else-if="inheritedVenue" class="text-xs text-slate-600">Current venue: {{ modelValue.venueName }}</p>
        <p v-else-if="modelValue.groupId" class="text-xs text-slate-600">Choose one of this group’s approved venues, or the church.</p>
      </div>
      <p v-if="venueLoadError" class="text-xs text-rose-700" role="alert">Could not load saved venues. <button type="button" class="underline" @click="retryVenues++">Try again</button></p>
      <template v-if="showLegacyLocation">
      <label class="inline-flex items-center gap-2 text-sm text-gray-700">
        <input
          type="checkbox"
          :checked="modelValue.location.useChurchAddress"
          @change="patch({ location: { ...modelValue.location, useChurchAddress: ($event.target as HTMLInputElement).checked } })"
        />
        At the church
      </label>
      <div v-if="!modelValue.location.useChurchAddress" class="space-y-2">
        <select
          class="app-field"
          :value="modelValue.location.addressId ?? ''"
          @change="patch({ location: { ...modelValue.location, addressId: Number(($event.target as HTMLSelectElement).value) || null } })"
        >
          <option value="">Choose an address</option>
          <option v-for="address in addresses" :key="address.id!" :value="address.id!">{{ addressLine(address) }}</option>
        </select>
        <button type="button" class="text-sm font-medium text-sky-700" @click="addingAddress = !addingAddress">
          {{ addingAddress ? 'Hide new address' : 'Add an address' }}
        </button>
        <div v-if="addingAddress" class="space-y-3 rounded-lg border border-gray-200 p-3">
          <AddressEntry v-model="newAddress" />
          <button type="button" class="app-link-btn" @click="saveAddress">Save address</button>
          <p v-if="addressError" class="text-sm text-red-600">{{ addressError }}</p>
        </div>
      </div>
      <input
        class="app-field"
        type="text"
        placeholder="Venue, such as Main auditorium"
        :value="modelValue.location.venue ?? ''"
        @input="patch({ location: { ...modelValue.location, venue: ($event.target as HTMLInputElement).value } })"
      />
      </template>
      <input
        class="app-field"
        type="url"
        v-if="!rotating || (!rotatingSeries && modelValue.venueId === ONLINE_VENUE_ID)"
        aria-label="Online meeting link"
        placeholder="Online link"
        :value="modelValue.location.onlineUrl ?? ''"
        @input="patch({ location: { ...modelValue.location, onlineUrl: ($event.target as HTMLInputElement).value } })"
      />
      <p v-if="modelValue.venueId === ONLINE_VENUE_ID" class="text-xs text-slate-600">This link is for this event. You can set a different link for another meeting.</p>
    </fieldset>

  </div>
</template>
