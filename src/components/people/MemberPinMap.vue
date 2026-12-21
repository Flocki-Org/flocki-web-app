<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { MapPersonPin, MapVenuePin } from '@/api/maps'

const props = defineProps<{ people: MapPersonPin[]; venues: MapVenuePin[] }>()
const host = ref<HTMLDivElement>()
let map: L.Map | undefined
let observer: ResizeObserver | undefined
const markers: L.CircleMarker[] = []

function focus(index: number, kind: 'people' | 'venues') {
  const marker = kind === 'people' ? markers[index] : markers[props.people.length + index]
  marker?.openPopup()
  if (map && marker) map.setView(marker.getLatLng(), 17)
}

onMounted(() => {
  if (!host.value || (!props.people.length && !props.venues.length)) return
  map = L.map(host.value, { maxZoom: 18, scrollWheelZoom: false })
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map)
  const all = L.latLngBounds([])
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
      radius: 8, color: '#0369a1', fillColor: '#0ea5e9', fillOpacity: 0.95, weight: 2,
    }).addTo(map).bindPopup(popup)
    markers.push(marker)
    all.extend([pin.latitude, pin.longitude])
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
      radius: 8, color: '#9a3412', fillColor: '#fb923c', fillOpacity: 0.95, weight: 2,
    }).addTo(map).bindPopup(popup)
    markers.push(marker)
    all.extend([pin.latitude, pin.longitude])
  }
  map.fitBounds(all, { padding: [38, 38], maxZoom: 17 })
  observer = new ResizeObserver(() => map?.invalidateSize())
  observer.observe(host.value)
})
onBeforeUnmount(() => { observer?.disconnect(); map?.remove() })
</script>

<template>
  <div class="overflow-hidden rounded-lg border border-gray-200 bg-white">
    <div ref="host" aria-label="Address pins" class="isolate h-[48vh] min-h-72 w-full"></div>
    <ul class="divide-y divide-gray-100">
      <li v-for="(pin, index) in people" :key="`p:${pin.latitude}:${pin.longitude}:${pin.names.join(',')}`">
        <button class="w-full px-5 py-3 text-left text-sm hover:bg-sky-50" @click="focus(index, 'people')">
          <span class="block font-medium">{{ pin.names.join(', ') }}</span>
          <span class="text-gray-500">{{ pin.names.length > 1 ? 'Shared address' : 'Home address' }}</span>
        </button>
      </li>
      <li v-for="(pin, index) in venues" :key="`v:${pin.id ?? pin.name}:${pin.latitude}`">
        <button class="w-full px-5 py-3 text-left text-sm hover:bg-orange-50" @click="focus(index, 'venues')">
          <span class="block font-medium">{{ pin.name }}</span>
          <span class="text-gray-500">{{ pin.home ? 'Home venue' : 'Venue' }}{{ pin.seriesTitle ? ' · ' + pin.seriesTitle : '' }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
