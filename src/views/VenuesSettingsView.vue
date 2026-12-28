<script setup lang="ts">
import { tr } from '@/i18n'
import './Events/eventDirectory.css'
import { computed, onMounted, ref } from 'vue'
import { axios } from '@/axios'
import { hasPermission } from '@/accessSession'
import Button from '@/components/Forms/Button.vue'
import VenueEditor from '@/components/venues/VenueEditor.vue'
import { CHURCH_VENUE_ID, ONLINE_VENUE_ID, venueSourceLabel, type Venue } from '@/api/venues'

const venues = ref<Venue[]>([])
const search = ref('')
const visible = computed(() => venues.value.filter(v => [v.name, v.address, venueSourceLabel[v.addressSource]]
  .some(value => value?.toLowerCase().includes(search.value.trim().toLowerCase()))))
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
  <main class="app-page px-main-lr event-directory">
    <div class="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold text-slate-900">{{ tr('Venues') }}</h1>
        <p class="mt-1 text-sm text-slate-600">
          {{ tr('Save meeting places once, then choose a venue for each event.') }}
        </p>
      </div>
      <Button v-if="canEdit" @click="open()">{{ tr('Add venue') }}</Button>
    </div>
    <p v-if="notice" class="mb-3 text-sm text-emerald-800" role="status">{{ notice }}</p>
    <p v-if="loading" class="text-sm text-slate-600" role="status">{{ tr('Loading venues…') }}</p>
    <p v-else-if="loadError" class="text-sm text-rose-700" role="alert">
      {{ tr('Could not load venues.') }} <button type="button" class="underline" @click="load">{{ tr('Try again') }}</button>
    </p>
    <div v-else class="app-panel">
      <div class="event-tools">
        <input v-model="search" type="text" class="app-field max-w-md" :aria-label="tr('Search venues')" :placeholder="tr('Search by venue, address or source')" />
        <p class="text-sm text-slate-500">{{ visible.length }} {{ visible.length === 1 ? 'venue' : 'venues' }}</p>
      </div>
      <p v-if="!visible.length" class="app-empty-state">{{ search ? tr('No matching venues.') : tr('No venues yet.') }}</p>
      <ul>
      <li
        v-for="venue in visible"
        :key="venue.id"
        class="flex items-center gap-4 border-t border-slate-100 p-4"
      >
        <span class="event-stamp" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
        </span>
        <div class="min-w-0 grow">
          <p class="text-xs font-semibold uppercase tracking-wide text-sky-800">
            {{ venueSourceLabel[venue.addressSource] }}
          </p>
          <h2 class="mt-1 break-words font-semibold text-slate-900">{{ venue.name }}</h2>
          <p v-if="venue.address" class="mt-1 break-words text-sm text-slate-600">{{ venue.address }}</p>
          <p v-else-if="venue.addressSource === 'person'" class="mt-1 text-sm text-slate-600">
            {{ tr('Address restricted') }}
          </p>
          <p v-if="venue.id === CHURCH_VENUE_ID" class="mt-2 text-xs text-slate-600">
            {{ tr('Available to every group.') }}
          </p>
          <p v-if="venue.hasImage" class="mt-2 text-xs text-slate-600">{{ tr('Picture attached') }}</p>
          <p v-if="venue.id === ONLINE_VENUE_ID" class="mt-2 text-xs text-slate-600">
            {{ tr('Set the meeting link on each event.') }}
          </p>
        </div>
        <Button
          v-if="venue.id > 0 && canEdit && (venue.addressSource !== 'person' || canChooseHome)"
          stealth
          :aria-label="tr('Edit ') + venue.name"
          @click="open(venue)"
          >{{ tr('Edit') }}</Button
        >
      </li>
    </ul>
    </div>
    <VenueEditor v-if="editor" :venue="editingVenue" @close="editor = false" @saved="savedVenue" />
  </main>
</template>
