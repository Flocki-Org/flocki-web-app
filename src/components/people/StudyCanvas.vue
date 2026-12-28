<script setup lang="ts">
import { tr } from '@/i18n'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { footprint, located, type Plan, type Point, type Resident, type Place } from './studyPlanning'

const props = defineProps<{
  plan: Plan
  people: Resident[]
  overlay: string
  radius: number
  hidden: number[]
  colour: (id: number | null) => string
  centre?: Point
  selected?: Resident
  gaps: boolean
}>()
const emit = defineEmits<{ select: [people: Resident[]] }>()
const host = ref<HTMLDivElement>()
const layers = L.featureGroup()
const pins = new Map<number, HTMLElement>()
let map: L.Map | undefined
let observer: ResizeObserver | undefined
const at = (p: Point): L.LatLngTuple => [p.latitude, p.longitude]

function fit() {
  if (!map) return
  const bounds = layers.getBounds()
  if (bounds.isValid()) map.fitBounds(bounds, {padding: [35,35], maxZoom: 15, animate: false})
  else if (map.getZoom() == null) map.setView([0,0], 2)
}

function draw() {
  if (!map) return
  pins.clear()
  layers.clearLayers()
  map.closePopup()
  const {plan, overlay, radius, hidden, colour} = props
  const homes = plan.people.filter(located)
  for (const group of plan.groups) {
    if (hidden.includes(group.id)) continue
    const style = {color: colour(group.id), weight: 2, fillOpacity: .15, opacity: .82, interactive: false}
    if (overlay === 'homes') {
      const outline = footprint(homes.filter(p => p.groupIds.includes(group.id))).map(at)
      if (outline.length >= 3) L.polygon(outline, style).addTo(layers)
      else if (outline.length === 2) L.polyline(outline, {...style, dashArray:'5 5'}).addTo(layers)
    } else if (overlay === 'radius') {
      for (const venue of plan.venues.filter(v => v.groupId === group.id && !v.option)) {
        L.circle(at(venue), {...style, radius: radius * 1000}).addTo(layers)
      }
    }
  }

  if (props.centre) {
    L.circle(at(props.centre), {radius: radius * 1000, color:'#9c5706', weight:3, dashArray:'7 6',
      fillColor:'#f6ae28', fillOpacity:.16, interactive:false}).addTo(layers)
  }
  // One selectable marker per address, including hosts and mixed households.
  type Site = { point: Point; people: Resident[]; venues: Place[] }
  const sites = new Map<string, Site>()
  function site(point: Point) {
    const key = point.latitude.toFixed(6) + ',' + point.longitude.toFixed(6)
    const existing = sites.get(key)
    if (existing) return existing
    const next: Site = {point, people: [], venues: []}
    sites.set(key, next)
    return next
  }
  for (const p of props.people.filter(located)) site(p).people.push(p)
  for (const v of plan.venues) site(v).venues.push(v)
  for (const {point, people, venues} of sites.values()) {
    const pin = document.createElement('div')
    const ids = [...new Set(people.flatMap(p => p.groupIds.length ? p.groupIds : [null]))]
    const labels = venues.map(v => {
      const name = plan.groups.find(g => g.id === v.groupId)?.name
      return [name, v.name, v.option ? 'Possible venue' : ''].filter(Boolean).join(' · ')
    })
    const title = [...labels, ...people.map(p => p.name)].join('\n')
    const venue = venues.find(v => !v.option) ?? venues[0]
    for (const p of people) pins.set(p.id, pin)
    const active = people.some(p => p.id === props.selected?.id)
    const width = venue ? 32 : people.length > 1 ? 22 : 15
    pin.className = 'pin' + (venue ? ' hall' : '') + (active ? ' picked' : '')
    if (venue) {
      pin.style.background = colour(venue.groupId)
      if (venue.option) pin.style.borderStyle = 'dashed'
      pin.textContent = [...new Set(venues.map(v => plan.groups.findIndex(g => g.id === v.groupId)+1))]
        .filter(Boolean).join('/') || '★'
      if (people.length) pin.dataset.count = String(people.length)
    } else {
      pin.style.background = ids.length === 1 ? colour(ids[0]) : 'conic-gradient(' +
        ids.map((id,i) => colour(id) + ' ' + i*100/ids.length + '% ' + (i+1)*100/ids.length + '%').join(',') + ')'
      if (people.length > 1) pin.textContent = String(people.length)
      if (ids.includes(null)) pin.classList.add('unenrolled')
      if (props.gaps) pin.classList.add('gap')
    }
    const marker = L.marker(at(point), {
      title, alt: title, zIndexOffset: active ? 2000 : venue ? 1000 : 0,
      icon: L.divIcon({ html: pin, iconSize:[width,width], className:'study-site' })
    }).addTo(layers)
    if (venue) {
      const popup = document.createElement('div')
      for (const label of labels) {
        const row = document.createElement('div')
        row.textContent = label
        popup.append(row)
      }
      marker.bindPopup(popup)
    }
    if (people.length) marker.on('click', () => emit('select',people))
  }
  if (map.getZoom() == null) fit()
}
watch(() => [props.plan, props.people, props.overlay, props.radius, props.hidden, props.gaps, props.centre], draw)
watch(() => props.centre, point => { if (point) fit() })
watch(() => props.selected, (p,previous) => {
  if (previous) pins.get(previous.id)?.classList.remove('picked')
  if (p) pins.get(p.id)?.classList.add('picked')
  if (p && located(p)) map?.panInside(at(p), {padding:[45,45]})
})
onMounted(() => {
  if (!host.value) return
  map = L.map(host.value, {scrollWheelZoom:false, zoomSnap: .25, maxZoom:18})
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', maxZoom:19,
  }).addTo(map)
  layers.addTo(map)
  draw()
  observer = new ResizeObserver(() => map?.invalidateSize())
  observer.observe(host.value)
})
onBeforeUnmount(() => {observer?.disconnect(); map?.remove()})
defineExpose({fit})
</script>

<template>
  <div ref="host" class="geography" :aria-label="tr('Study venues and households')"></div>
</template>

<style scoped>
.geography {height:100%; width:100%; z-index:0; background:#e8eef0}
.geography :deep(.leaflet-tile-pane) {filter:saturate(.57)}
.geography :deep(.pin) {position:relative; display:grid; place-items:center; width:100%; height:100%; border:2px solid white; color:white; font:700 11px Archivo,sans-serif; border-radius:50%; box-shadow:0 1px 5px #102d4680}
.geography :deep(.hall) {border-radius:10px; border-width:3px; font-size:13px}
.geography :deep(.hall[data-count]::after) {content:attr(data-count); position:absolute; bottom:-9px; right:-9px; height:17px; min-width:17px; display:grid; place-items:center; font-size:10px; border-radius:15px; background:#19364c; border:1px solid white}
.geography :deep(.unenrolled) {outline:1px solid #243851}
.geography :deep(.pin.gap) {box-shadow:0 0 0 7px #ee9a234d}
.geography :deep(.pin.picked) {outline:3px solid #102c43; outline-offset:3px}
</style>
