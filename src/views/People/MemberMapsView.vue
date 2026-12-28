<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { axios } from '@/axios'
import { hasPermission } from '@/accessSession'
import StudyPlanner from '@/components/people/StudyPlanner.vue'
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

const directory = computed(() => route.name === 'people-address-map')
const ministryId = computed(() => route.params.ministryId)
const settings = ref<DirectorySettings>(initialDirectorySettings())
const placed = ref<'any' | 'placed' | 'missing'>('any')
const showVenues = ref(true)
const planning = ref(false)
const canPlan = computed(() => data.value?.studyPlanning && data.value.precision === 'exact' &&
  hasPermission('addresses.view') && hasPermission('people.view') && hasPermission('groups.view'))
const canSeeAddresses = computed(() => hasPermission('addresses.view'))
const selected = computed(() => {
  if (directory.value) return 'people'
  if (ministryId.value) return 'ministries/' + ministryId.value
  return route.params.kind && route.params.id ? `${route.params.kind}/${route.params.id}` : ''
})
watch([selected, canPlan], () => { planning.value = false })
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

const scope = computed(() => directory.value ? 'people' : ministryId.value ? 'ministry/' + ministryId.value : 'all')
let loadedScope = ''

async function load(refreshChoices = false) {
  request?.abort()
  const current = new AbortController()
  request = current
  busy.value = true
  error.value = ''
  if (scope.value !== loadedScope || !selected.value) {
    data.value = null
    choices.value = { groups: [], ministries: [] }
    loadedScope = ''
  }
  try {
    if (!directory.value) {
      if (refreshChoices || !loadedScope) {
        const index = await axios.get<Choices>('/member-maps', {
          params: { department_id: ministryId.value }, signal: current.signal,
        })
        if (current.signal.aborted) return
        choices.value = index.data
        loadedScope = scope.value
      }
      if (ministryId.value && route.params.groupId &&
          !choices.value.groups.some(group => String(group.id) === route.params.groupId)) {
        data.value = null
        error.value = tr('This group map is unavailable in this ministry.')
        return
      }
    }
    if (selected.value) {
      const next = await mapsApi.load(selected.value, mapParams(), current.signal)
      if (current.signal.aborted) return
      data.value = next
      loadedScope = scope.value
    }
  } catch (err) {
    if (current.signal.aborted) return
    data.value = null
    const status = (err as { response?: { status: number } }).response?.status
    if (status === 403) {
      choices.value = { groups: [], ministries: [] }
      loadedScope = ''
    }
    error.value = status === 403 ? tr('Your account does not have access to this map.') : status === 404 ? tr('Map unavailable.') : tr('Could not load member locations.')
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
  if (document.visibilityState === 'visible') void load(true)
}
watch(() => route.fullPath, () => load(), { immediate: true })
watch([settings, placed, showVenues], () => { if (directory.value || selected.value) void load() }, { deep: true })
onMounted(() => document.addEventListener('visibilitychange', visibility))
onBeforeUnmount(() => { request?.abort(); document.removeEventListener('visibilitychange', visibility) })

const context = computed(() => {
  if (directory.value) return 'People'
  if (ministryId.value) return choices.value.ministries.find(item => String(item.id) === ministryId.value)?.name || data.value?.name || 'Ministry'
  return data.value?.name || 'Groups and ministries'
})
const showSelector = computed(() => !directory.value && (
  choices.value.groups.length + choices.value.ministries.length > 1 ||
  (!selected.value && (choices.value.groups.length || choices.value.ministries.length))
))
const showExact = computed(() => Boolean(data.value && data.value.precision === 'exact' && canSeeAddresses.value && (data.value.people.length || (showVenues.value && data.value.venues.length))))
const publicVenues = computed(() => (data.value?.venues ?? []).filter((venue) => !venue.home))
const showPublicVenues = computed(() => Boolean(!showExact.value && showVenues.value && publicVenues.value.length))
const venueAreas = computed(() => (data.value?.venueAreas ?? []).map((area) => ({
  south: area.south, west: area.west, precision: 'area' as const, members: area.names,
})))
</script>
<template>
  <div class="app-page">
    <div class="app-page-section map-page">
      <header class="map-heading">
        <div class="heading-text">
          <span>{{ context }}</span>
          <h1>{{ planning ? tr('Study planner') : tr('Address map') }}</h1>
        </div>
        <button v-if="canPlan" class="plan-toggle" :aria-pressed="planning" @click="planning = !planning">
          {{ planning ? tr('Back to address map') : tr('Open study planner') }}
        </button>
        <label v-if="showSelector && !planning" class="map-picker">
          <span class="sr-only">{{ choices.ministries.length ? tr('Ministry or group') : tr('Group') }}</span>
          <select class="app-field" :value="filterValue" @change="selectMap">
            <option value="" disabled>{{ tr('Choose a map') }}</option>
            <optgroup v-if="choices.ministries.length" :label="tr('Ministries')">
              <option v-for="item in choices.ministries" :key="item.id" :value="'ministries/' + item.id">{{ item.name }}</option>
            </optgroup>
            <optgroup v-if="choices.groups.length" :label="tr('Groups')">
              <option v-for="item in choices.groups" :key="item.id" :value="'groups/' + item.id">{{ item.name }}</option>
            </optgroup>
          </select>
        </label>
        <label v-if="!planning && (directory || ministryId)" class="venue-switch">
          <input v-model="showVenues" type="checkbox" role="switch" />
          <span class="sr-only">{{ directory ? tr('Show venues and the church') : tr('Show venues') }}</span>
          <span aria-hidden="true">{{ directory ? tr('Venues \x26 church') : tr('Venues') }}</span>
        </label>
      </header>
      <PeopleDirectoryControls v-if="directory" extended :settings="settings" @update:settings="settings = $event">
        <template #location>
          <label>
            <span class="sr-only">{{ tr('Location') }}</span>
            <select v-model="placed" class="app-field">
              <option value="any">{{ tr('All locations') }}</option>
              <option value="placed">{{ tr('On the map') }}</option>
              <option value="missing">{{ tr('Missing a location') }}</option>
            </select>
          </label>
        </template>
      </PeopleDirectoryControls>
      <StudyPlanner v-if="planning && canPlan" :path="selected" />
      <div v-else class="map-content space-y-4" :aria-busy="busy">
        <p v-if="busy" role="status" :class="data ? 'updating' : 'loading'">{{ data ? tr('Updating map…') : tr('Loading member locations…') }}</p>
        <p v-if="error" role="alert">{{ error }} <button class="app-link-btn" @click="load(true)">{{ tr('Try again') }}</button> <RouterLink v-if="selected && !directory && !ministryId" class="app-link-btn" :to="{name:'member-maps'}">{{ tr('All maps') }}</RouterLink></p>
        <template v-else-if="data">
          <p v-if="!showExact && data.areas.length" class="text-sm text-gray-600">{{ tr('Shaded areas show approximate locations. Select an area or a name to see its members.') }}</p>
          <MemberPinMap v-if="showExact" :people="data.people" :venues="showVenues ? data.venues : []" />
          <MemberAreaMap v-else-if="data.areas.length" :areas="data.areas" />
          <MemberPinMap v-if="showPublicVenues" :people="[]" :venues="publicVenues" />
          <section v-if="!showExact && venueAreas.length" class="space-y-2">
            <h2 class="text-sm font-semibold text-slate-900">{{ tr('Approximate home venues') }}</h2>
            <MemberAreaMap :areas="venueAreas" />
          </section>
          <p v-else-if="!showExact && !data.areas.length && !showPublicVenues && !venueAreas.length">{{ tr('No member locations to display.') }}</p>
          <section v-if="data.unplacedPeople.length || data.unplacedVenues.length || data.unplacedCount" class="rounded-lg border border-slate-200 bg-white p-4" :aria-label="tr('Unplaced locations')">
            <h2 class="text-sm font-semibold text-slate-900">{{ tr('Not on the map') }}</h2>
            <ul v-if="data.unplacedPeople.length" class="mt-2 list-disc pl-5 text-sm text-slate-700">
              <li v-for="person in data.unplacedPeople" :key="'p-' + (person.id ?? person.name)">{{ person.name }}<span v-if="person.reason"> · {{ person.reason }}</span></li>
            </ul>
            <ul v-if="data.unplacedVenues.length" class="mt-2 list-disc pl-5 text-sm text-slate-700">
              <li v-for="venue in data.unplacedVenues" :key="'v-' + (venue.id ?? venue.name)">{{ venue.name }}<span v-if="venue.reason"> · {{ venue.reason }}</span></li>
            </ul>
            <p v-if="!data.unplacedPeople.length && !data.unplacedVenues.length && data.unplacedCount" class="mt-2 text-sm text-gray-600">
              {{ data.unplacedCount }} {{ data.unplacedCount === 1 ? tr('member has') : tr('members have') }} {{ tr('no usable map location.') }}
            </p>
          </section>
          <section v-if="data.rotatingVenues.length" class="rounded-lg border border-slate-200 bg-white p-4">
            <h2 class="text-sm font-semibold text-slate-900">{{ tr('Rotating venues') }}</h2>
            <div v-for="row in data.rotatingVenues" :key="row.seriesTitle" class="mt-2 text-sm text-slate-700">
              <p class="font-medium">{{ row.seriesTitle }}</p>
              <p>{{ row.venues.map(venue => venue.name).join(', ') }}</p>
            </div>
          </section>
          <section v-if="data.listOnly.length" class="rounded-lg border border-slate-200 bg-white p-4">
            <h2 class="text-sm font-semibold text-slate-900">{{ tr('Listed without a pin') }}</h2>
            <ul class="mt-2 list-disc pl-5 text-sm text-slate-700">
              <li v-for="item in data.listOnly" :key="item.name">{{ item.name }}<span v-if="item.detail"> · {{ item.detail }}</span></li>
            </ul>
          </section>
        </template>
        <p v-else-if="!busy && !directory && !choices.groups.length && !choices.ministries.length">{{ tr('No active groups or ministries available.') }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.plan-toggle { padding:10px 16px; border-radius:9px; color:white; background:#036e91; font-size:14px; font-weight:600 }
.plan-toggle:hover { background:#09546c }
.map-page { container-type: inline-size }
.map-heading, .venue-switch { display:flex; align-items:center }
.map-heading { flex-wrap:wrap; gap:12px 20px; margin-bottom:18px }
.heading-text { margin-right:auto; min-width:0; overflow-wrap:anywhere }
.heading-text span { color:#036e91; font-size:12px; font-weight:650; letter-spacing:.09em; text-transform:uppercase }
h1 { line-height:1.2; margin-top:3px; color:#152f42 }
.map-picker { width:min(340px,45%); min-width:0 }
.map-picker select { height:42px; border-radius:10px; color:#18354a; font-weight:600; border-color:#d5dfe7 }
.venue-switch { cursor:pointer; gap:9px; color:#344e61; font-size:14px; font-weight:500; min-height:42px }
.venue-switch input { appearance:none; width:36px; height:21px; padding:3px; background:#718597; border-radius:20px; cursor:pointer; flex:none }
.venue-switch input:checked { background:#036e91 }
.venue-switch input::after { content:''; display:block; height:15px; width:15px; border-radius:50%; background:white }
.venue-switch input:checked::after { transform:translateX(15px) }
.map-content { position:relative; margin-top:14px }
.loading { padding:32px; text-align:center; color:#526578 }
.updating { position:absolute; z-index:2; top:72px; left:50%; transform:translateX(-50%); padding:7px 14px; background:#16374a; color:white; border-radius:24px; font-size:13px; pointer-events:none }
@container (max-width:660px) {
  .map-picker { width:100%; order:3 }
  .map-heading { gap:10px; margin-bottom:12px }
  .venue-switch { font-size:13px; gap:6px }
}
</style>
