<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { MapPersonPin, MapVenuePin } from '@/api/maps'

const props = defineProps<{ people: MapPersonPin[]; venues: MapVenuePin[] }>()
const host = ref<HTMLDivElement>()
let map: L.Map | undefined
let observer: ResizeObserver | undefined
const markers: L.CircleMarker[] = []

const list = ref<HTMLUListElement>()
const query = ref('')
const active = ref(-1)
const entries = computed(() => [
  ...props.people.map(pin => ({
    title: pin.names.join(', '), venue: false,
    detail: pin.names.length > 1 ? `Shared address · ${pin.names.length} people` : 'Home address',
  })),
  ...props.venues.map(pin => ({
    title: pin.name, venue: true,
    detail: [pin.home ? 'Home venue' : 'Venue', pin.seriesTitle].filter(Boolean).join(' · '),
  })),
].map((entry, index) => ({ ...entry, index })))
const results = computed(() => entries.value.filter(entry =>
  (entry.title + ' ' + entry.detail).toLowerCase().includes(query.value.trim().toLowerCase())
))

function reset() {
  query.value = ''
  active.value = -1
  map?.closePopup()
  fitPins(true)
}

function fitPins(force: boolean) {
  if (!map || !markers.length) return
  const bounds = L.latLngBounds(markers.map(marker => marker.getLatLng()))
  if (!force && map.getZoom() != null && map.getBounds().contains(bounds)) return
  map.fitBounds(bounds, {
    padding: [32, 32], maxZoom: 16,
    animate: !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  })
}

function focus(index: number) {
  const marker = markers[index]
  if (!map || !marker) return
  map.setView(marker.getLatLng(), 16, { animate: false })
  marker.openPopup()
}

function updateLayers() {
  if (!map) return
  map.closePopup()
  for (const layer of markers.splice(0)) layer.remove()
  for (const pin of props.people) {
    const popup = document.createElement('div')
    const heading = document.createElement('strong')
    heading.textContent = pin.names.length > 1 ? 'People at this address' : 'Person'
    popup.append(heading)
    for (const name of pin.names) {
      const row = document.createElement('div')
      row.textContent = name
      popup.append(row)
    }
    const marker = L.circleMarker([pin.latitude, pin.longitude], {
      radius: 7, color: '#fff', fillColor: '#036e91', fillOpacity: 0.95, weight: 2,
    }).addTo(map).bindPopup(popup)
    markers.push(marker)
  }
  for (const pin of props.venues) {
    const popup = document.createElement('div')
    const heading = document.createElement('strong')
    heading.textContent = pin.home ? 'Home venue' : 'Venue'
    popup.append(heading)
    const name = document.createElement('div')
    name.textContent = pin.name
    popup.append(name)
    if (pin.seriesTitle) {
      const series = document.createElement('div')
      series.textContent = pin.seriesTitle
      popup.append(series)
    }
    const marker = L.circleMarker([pin.latitude, pin.longitude], {
      radius: 10, color: '#fff', fillColor: '#c45112', fillOpacity: 0.95, weight: 2,
    }).addTo(map).bindPopup(popup)
    markers.push(marker)
  }
  markers.forEach((marker, index) => {
    marker.on('popupopen', () => { active.value = index })
    marker.on('popupclose', () => { if (active.value === index) active.value = -1 })
  })
  query.value = ''
  active.value = -1
  if (list.value) list.value.scrollTop = 0
  fitPins(false)
}

watch([() => props.people, () => props.venues], updateLayers)

onMounted(() => {
  if (!host.value) return
  map = L.map(host.value, { maxZoom: 18, scrollWheelZoom: false })
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map)

  updateLayers()
  observer = new ResizeObserver(() => map?.invalidateSize())
  observer.observe(host.value)
})
onBeforeUnmount(() => { observer?.disconnect(); map?.remove() })
</script>

<template>
  <section class="explorer" :aria-label="tr('Address explorer')">
    <header>
      <span v-if="people.length"><i></i>{{ people.length }} {{ people.length === 1 ? 'home' : 'homes' }}</span>
      <span v-if="venues.length"><i class="venue"></i>{{ venues.length }} {{ venues.length === 1 ? 'venue' : 'venues' }}</span>
      <button type="button" @click="reset">{{ tr('Fit all pins') }}</button>
    </header>
    <div class="panels">
      <div ref="host" :aria-label="tr('Address pins')" class="canvas"></div>
      <aside>
        <label>{{ tr('Find a location') }}
          <input v-model="query" type="search" :placeholder="tr('Search names or venues')" />
        </label>
        <ul ref="list">
          <li v-for="entry in results" :key="entry.index">
            <button type="button" :aria-pressed="active === entry.index" @click="focus(entry.index)">
              <i :class="{ venue: entry.venue }"></i>
              <span>{{ entry.title }}<small>{{ entry.detail }}</small></span>
            </button>
          </li>
        </ul>
        <p v-if="!results.length" role="status">{{ tr('No matches.') }} <button type="button" @click="query = ''">{{ tr('Clear search') }}</button></p>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.explorer { container-type:inline-size; background:white; border:1px solid #dbe4ed; border-radius:16px; overflow:hidden; color:#18354a; line-height:1.45; font-size:14px }
header, header span, li button { display:flex; align-items:center; gap:9px }
header { padding:12px 16px; gap:16px; flex-wrap:wrap; font-weight:600; border-bottom:1px solid #e2e8f0 }
i { flex:none; width:10px; height:10px; background:#036e91; border-radius:50% }
.venue { background:#c45112 }
button { cursor:pointer; color:#036487; font-weight:600 }
header button { margin-left:auto; background:#edf7fb; padding:7px 12px; border-radius:9px }
.panels { display:grid; grid-template-columns:1fr minmax(260px,30%); height:clamp(420px,62vh,720px) }
.canvas { isolation:isolate; min-width:0 }
.canvas :deep(.leaflet-tile-pane) { filter:saturate(.6) }
.canvas :deep(path) { filter:drop-shadow(0 1px 2px #14314c66) }
aside { display:flex; flex-direction:column; min-height:0; border-left:1px solid #e2e8f0 }
label { padding:16px; font-weight:650 }
input { display:block; width:100%; margin-top:8px; border:1px solid #cad5df; padding:10px; border-radius:9px; font-weight:400 }
ul { overflow:auto; margin:0; padding:0; list-style:none }
li button { padding:13px 16px; width:100%; text-align:left; color:inherit; border-top:1px solid #edf1f5; overflow-wrap:anywhere }
button:hover, li button[aria-pressed=true] { background:#e7f5fa }
button:focus-visible { outline:2px solid #036487; outline-offset:-3px }
small { display:block; font-weight:400; color:#526578; margin-top:3px; font-size:12px }
p { padding:16px }
@container (max-width:700px) {
  .panels { grid-template-columns:1fr; height:auto }
  .canvas { height:clamp(280px,44vh,440px) }
  aside { max-height:320px }
  header { gap:10px; padding:10px; font-size:13px }
}
</style>
