<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { axios } from '@/axios'
import { hasPermission } from '@/accessSession'
import MemberAreaMap from '@/components/people/MemberAreaMap.vue'
import MemberPinMap from '@/components/people/MemberPinMap.vue'
import PeopleDirectoryControls from '@/components/people/PeopleDirectoryControls.vue'
import { directoryQuery, initialDirectorySettings, type DirectorySettings } from '@/components/people/peopleDirectory'
import { mapsApi, type AddressMapData } from '@/api/maps'

type Kind = 'ministries' | 'groups'
type Choice = { id: number; name: string }
type Choices = Record<Kind, Choice[]>
const router = useRouter()
const route = useRoute()
const choices = ref<Choices>({ groups: [], ministries: [] })
const data = ref<AddressMapData | null>(null)
const busy = ref(false)
const error = ref('')
const mapVersion = ref(0)
const directory = computed(() => route.name === 'people-address-map')
const ministryId = computed(() => route.params.ministryId)
const settings = ref<DirectorySettings>(initialDirectorySettings())
const placed = ref<'any' | 'placed' | 'missing'>('any')
const showVenues = ref(true)
const canSeeAddresses = computed(() => hasPermission('addresses.view'))
const selected = computed(() => {
  if (directory.value) return 'people'
  if (ministryId.value) return 'ministries/' + ministryId.value
  return route.params.kind && route.params.id ? `${route.params.kind}/${route.params.id}` : ''
})
const filterValue = computed(() => {
  if (ministryId.value && route.params.groupId) return 'groups/' + route.params.groupId
  return selected.value
})
let request: AbortController | undefined

function mapParams() {
  if (!directory.value) {
    return {
      show_venues: showVenues.value,
      days: 90,
      ...(ministryId.value && route.params.groupId ? { group_id: route.params.groupId } : {}),
    }
  }
  return {
    ...directoryQuery(settings.value),
    ...(placed.value === 'placed' ? { placed: true } : placed.value === 'missing' ? { placed: false } : {}),
    show_venues: showVenues.value,
  }
}

async function load() {
  request?.abort()
  const current = new AbortController()
  request = current
  busy.value = true
  error.value = ''
  data.value = null
  choices.value = { groups: [], ministries: [] }
  try {
    if (!directory.value) {
      const index = await axios.get<Choices>('/member-maps', {
        params: { department_id: ministryId.value }, signal: current.signal,
      })
      if (current.signal.aborted) return
      choices.value = index.data
      if (ministryId.value && route.params.groupId &&
          !index.data.groups.some(group => String(group.id) === route.params.groupId)) {
        error.value = 'This group map is unavailable in this ministry.'
        return
      }
    }
    if (selected.value) {
      data.value = await mapsApi.load(selected.value, mapParams(), current.signal)
      if (current.signal.aborted) return
    }
    mapVersion.value++
  } catch (err) {
    if (current.signal.aborted) return
    const status = (err as { response?: { status: number } }).response?.status
    error.value = status === 403 ? 'Your account does not have access to this map.' : status === 404 ? 'Map unavailable.' : 'Could not load member locations.'
  } finally { if (!current.signal.aborted) busy.value = false }
}
function selectMap(event: Event) {
  const [kind, id] = (event.target as HTMLSelectElement).value.split('/')
  if (ministryId.value) {
    void router.push({ name: 'ministry-address-map', params: { ministryId: ministryId.value, groupId: kind === 'groups' ? id : '' } })
  } else {
    void router.push({ name: 'member-maps', params: { kind, id } })
  }
}
function visibility() {
  if (document.visibilityState === 'visible') void load()
}
watch(() => route.fullPath, load, { immediate: true })
watch([settings, placed, showVenues], () => { if (directory.value || selected.value) void load() }, { deep: true })
onMounted(() => document.addEventListener('visibilitychange', visibility))
onBeforeUnmount(() => { request?.abort(); document.removeEventListener('visibilitychange', visibility) })

const showExact = computed(() => Boolean(data.value && data.value.precision === 'exact' && canSeeAddresses.value && (data.value.people.length || data.value.venues.length)))
const publicVenues = computed(() => (data.value?.venues ?? []).filter((venue) => !venue.home))
const showPublicVenues = computed(() => Boolean(!showExact.value && showVenues.value && publicVenues.value.length))
const venueAreas = computed(() => (data.value?.venueAreas ?? []).map((area) => ({
  south: area.south, west: area.west, precision: 'area' as const, members: area.names,
})))
</script>
<template>
  <div class="app-page">
    <header class="app-page-header"><h1>{{ data ? (data.group ? data.group.name : data.name) + ' · Address map' : (directory || ministryId ? 'Address map' : 'Address maps') }}</h1></header>
    <div class="app-page-section space-y-4">
      <PeopleDirectoryControls v-if="directory" extended :settings="settings" @update:settings="settings = $event" />
      <div v-if="directory" class="flex flex-wrap gap-3">
        <label class="block">
          <span class="app-label">Location</span>
          <select v-model="placed" class="app-field">
            <option value="any">Placed and missing</option>
            <option value="placed">Placed on the map</option>
            <option value="missing">Missing a location</option>
          </select>
        </label>
        <label class="mt-6 inline-flex items-center gap-2 text-sm text-slate-700">
          <input v-model="showVenues" type="checkbox" class="accent-sky-700" /> Show venues and the church
        </label>
      </div>
      <label v-if="!directory && !error && (choices.groups.length + choices.ministries.length > 1 || (!selected && choices.groups.length))" class="block max-w-md">
        <span class="app-label">{{ choices.ministries.length ? 'Ministry or group' : 'Group' }}</span>
        <select class="app-field" :value="filterValue" @change="selectMap">
          <option value="" disabled>Choose a map</option>
          <optgroup v-if="choices.ministries.length" label="Ministries">
            <option v-for="item in choices.ministries" :key="item.id" :value="'ministries/' + item.id">{{ item.name }}</option>
          </optgroup>
          <optgroup v-if="choices.groups.length" label="Groups">
            <option v-for="item in choices.groups" :key="item.id" :value="'groups/' + item.id">{{ item.name }}</option>
          </optgroup>
        </select>
      </label>
      <label v-if="!directory && ministryId" class="inline-flex items-center gap-2 text-sm text-slate-700">
        <input v-model="showVenues" type="checkbox" class="accent-sky-700" /> Show venues
      </label>
      <p v-if="busy" role="status">Loading member locations…</p>
      <p v-else-if="error" role="alert">{{ error }} <button class="app-link-btn" @click="load">Try again</button> <RouterLink v-if="selected && !directory && !ministryId" class="app-link-btn" :to="{name:'member-maps'}">All maps</RouterLink></p>
      <template v-else-if="data">
        <p v-if="showExact" class="text-sm text-gray-600">Pins sit on the stored address. People at the same address share one pin.</p>
        <p v-else-if="data.areas.length" class="text-sm text-gray-600">Shaded areas show approximate locations. Select an area or a name to see its members.</p>
        <MemberPinMap v-if="showExact" :key="'pin-' + mapVersion" :people="data.people" :venues="showVenues ? data.venues : []" />
        <MemberAreaMap v-else-if="data.areas.length" :key="'area-' + mapVersion" :areas="data.areas" />
        <MemberPinMap v-if="showPublicVenues" :key="'venue-' + mapVersion" :people="[]" :venues="publicVenues" />
        <section v-if="!showExact && venueAreas.length" class="space-y-2">
          <h2 class="text-sm font-semibold text-slate-900">Approximate home venues</h2>
          <MemberAreaMap :key="'venue-area-' + mapVersion" :areas="venueAreas" />
        </section>
        <p v-else-if="!showExact && !data.areas.length && !showPublicVenues && !venueAreas.length">No member locations to display.</p>
        <section v-if="data.unplacedPeople.length || data.unplacedVenues.length || data.unplacedCount" class="rounded-lg border border-slate-200 bg-white p-4" aria-label="Unplaced locations">
          <h2 class="text-sm font-semibold text-slate-900">Not on the map</h2>
          <ul v-if="data.unplacedPeople.length" class="mt-2 list-disc pl-5 text-sm text-slate-700">
            <li v-for="person in data.unplacedPeople" :key="'p-' + (person.id ?? person.name)">{{ person.name }}<span v-if="person.reason"> · {{ person.reason }}</span></li>
          </ul>
          <ul v-if="data.unplacedVenues.length" class="mt-2 list-disc pl-5 text-sm text-slate-700">
            <li v-for="venue in data.unplacedVenues" :key="'v-' + (venue.id ?? venue.name)">{{ venue.name }}<span v-if="venue.reason"> · {{ venue.reason }}</span></li>
          </ul>
          <p v-if="!data.unplacedPeople.length && !data.unplacedVenues.length && data.unplacedCount" class="mt-2 text-sm text-gray-600">
            {{ data.unplacedCount }} {{ data.unplacedCount === 1 ? 'member has' : 'members have' }} no usable map location.
          </p>
        </section>
        <section v-if="data.rotatingVenues.length" class="rounded-lg border border-slate-200 bg-white p-4">
          <h2 class="text-sm font-semibold text-slate-900">Rotating venues</h2>
          <div v-for="row in data.rotatingVenues" :key="row.seriesTitle" class="mt-2 text-sm text-slate-700">
            <p class="font-medium">{{ row.seriesTitle }}</p>
            <p>{{ row.venues.map(venue => venue.name).join(', ') }}</p>
          </div>
        </section>
        <section v-if="data.listOnly.length" class="rounded-lg border border-slate-200 bg-white p-4">
          <h2 class="text-sm font-semibold text-slate-900">Listed without a pin</h2>
          <ul class="mt-2 list-disc pl-5 text-sm text-slate-700">
            <li v-for="item in data.listOnly" :key="item.name">{{ item.name }}<span v-if="item.detail"> · {{ item.detail }}</span></li>
          </ul>
        </section>
      </template>
      <p v-else-if="!directory && !choices.groups.length && !choices.ministries.length">No active groups or ministries available.</p>
    </div>
  </div>
</template>
