<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { axios } from '@/axios'
import { hasPermission } from '@/accessSession'
import Button from '@/components/Forms/Button.vue'
import VenueEditor from '@/components/venues/VenueEditor.vue'
import { CHURCH_VENUE_ID, ONLINE_VENUE_ID, venueSourceLabel, type Venue } from '@/api/venues'

const venues = ref<Venue[]>([])
const loading = ref(false)
const loadError = ref(false)
const editor = ref(false)
const notice = ref('')
const editingVenue = ref<Venue>()
const canEdit = computed(() => hasPermission('church.edit'))
const canChooseHome = computed(() => hasPermission('addresses.view'))
async function load() {
  loading.value = true
  loadError.value = false
  try {
    venues.value = (await axios.get<Venue[]>('/venues')).data
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}
onMounted(load)

function open(venue?: Venue) {
  editingVenue.value = venue
  editor.value = true
}
function savedVenue(venue: Venue) {
  venues.value = [...venues.value.filter((v) => v.id !== venue.id), venue].sort(
    (a, b) => Number(b.id <= 0) - Number(a.id <= 0) || a.name.localeCompare(b.name),
  )
  notice.value = `${venue.name} saved.`
  editor.value = false
}
</script>

<template>
  <main class="app-page px-main-lr">
    <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold text-slate-900">Venues</h1>
        <p class="mt-1 text-sm text-slate-600">
          Save meeting places once, then choose a venue for each event.
        </p>
      </div>
      <Button v-if="canEdit" @click="open()">Add venue</Button>
    </div>
    <p v-if="notice" class="mb-3 text-sm text-emerald-800" role="status">{{ notice }}</p>
    <p v-if="loading" class="text-sm text-slate-600" role="status">Loading venues…</p>
    <p v-else-if="loadError" class="text-sm text-rose-700" role="alert">
      Could not load venues. <button type="button" class="underline" @click="load">Try again</button>
    </p>
    <ul v-else class="grid gap-3 sm:grid-cols-2">
      <li
        v-for="venue in venues"
        :key="venue.id"
        class="flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4"
      >
        <div class="min-w-0">
          <p class="text-xs font-semibold uppercase tracking-wide text-sky-800">
            {{ venueSourceLabel[venue.addressSource] }}
          </p>
          <h2 class="mt-1 break-words font-semibold text-slate-900">{{ venue.name }}</h2>
          <p v-if="venue.address" class="mt-1 break-words text-sm text-slate-600">{{ venue.address }}</p>
          <p v-else-if="venue.addressSource === 'person'" class="mt-1 text-sm text-slate-600">
            Address restricted
          </p>
          <p v-if="venue.id === CHURCH_VENUE_ID" class="mt-2 text-xs text-slate-600">
            Available to every group.
          </p>
          <p v-if="venue.hasImage" class="mt-2 text-xs text-slate-600">Picture attached</p>
          <p v-if="venue.id === ONLINE_VENUE_ID" class="mt-2 text-xs text-slate-600">
            Set the meeting link on each event.
          </p>
        </div>
        <Button
          v-if="venue.id > 0 && canEdit && (venue.addressSource !== 'person' || canChooseHome)"
          stealth
          :aria-label="'Edit ' + venue.name"
          @click="open(venue)"
          >Edit</Button
        >
      </li>
    </ul>
    <VenueEditor v-if="editor" :venue="editingVenue" @close="editor = false" @saved="savedVenue" />
  </main>
</template>
