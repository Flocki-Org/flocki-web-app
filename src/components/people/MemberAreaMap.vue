<script setup lang="ts">
import { tr } from '@/i18n'
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export interface MemberArea {
  south: number
  west: number
  precision: 'area' | 'city'
  members: string[]
}
const props = defineProps<{ areas: MemberArea[] }>()
const host = ref<HTMLDivElement>()
let map: L.Map | undefined
let observer: ResizeObserver | undefined
const shapes: L.Path[] = []
function focusArea(index: number) {
  if (!map) return
  const area = props.areas[index]
  map.setView([area.south + 0.005, area.west + 0.005], area.precision === 'city' ? 10 : 14)
  shapes[index]?.openPopup()
}

function updateLayers() {
  if (!map) return
  map.closePopup()
  for (const layer of shapes.splice(0)) layer.remove()
  const all = L.latLngBounds([])
  for (const area of props.areas) {
    const cell = L.latLngBounds([area.south, area.west], [area.south + 0.01, area.west + 0.01])
    const shape = area.precision === 'city'
      ? L.circleMarker(cell.getCenter(), { radius: 10, color: '#7c3e17', fillOpacity: 0.45 })
      : L.rectangle(cell, { color: '#0369a1', weight: 2, fillOpacity: 0.32 })
    const popup = document.createElement('div')
    const heading = document.createElement('strong')
    heading.textContent = area.precision === 'city' ? 'City-level location' : 'Approximate home area'
    popup.append(heading)
    for (const name of area.members) {
      const row = document.createElement('div')
      row.textContent = name
      popup.append(row)
    }
    shapes.push(shape.addTo(map).bindPopup(popup))
    all.extend(cell)
  }
  const maxZoom = props.areas.every(area => area.precision === 'city') ? 10 : 13
  if (all.isValid() && (map.getZoom() == null || map.getZoom() > maxZoom || !map.getBounds().contains(all))) {
    map.fitBounds(all, { padding: [38, 38], maxZoom, animate: !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches })
  }
}

watch(() => props.areas, updateLayers)

onMounted(() => {
  if (!host.value) return
  map = L.map(host.value, { maxZoom: 15, scrollWheelZoom: false })
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 15,
  }).addTo(map)
  updateLayers()
  observer = new ResizeObserver(() => map?.invalidateSize())
  observer.observe(host.value)
})
onBeforeUnmount(() => { observer?.disconnect(); map?.remove() })
</script>

<template>
  <div class="overflow-hidden rounded-lg border border-gray-200 bg-white">
    <div ref="host" :aria-label="tr('Approximate member locations')" class="isolate h-[48vh] min-h-72 w-full"></div>
    <ul class="divide-y divide-gray-100">
      <li v-for="(area, index) in areas" :key="`${area.south}:${area.west}:${area.precision}`">
        <button class="w-full px-5 py-3 text-left text-sm hover:bg-sky-50" @click="focusArea(index)">
          <span class="block font-medium">{{ area.members.join(', ') }}</span>
          <span class="text-gray-500">{{ area.precision === 'city' ? tr('City-level location') : tr('Approximate home area') }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>
