<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { accessIdentity } from '@/accessSession'
import { axios } from '@/axios'

type Kind = 'person' | 'household' | 'group' | 'ministry' | 'song' | 'sermon' | 'event' | 'service' | 'template'
type Hit = { kind: Kind; id: number; title: string; subtitle?: string; originalDate?: string }
const labels: Record<Kind, string> = {
  person: 'People', household: 'Households', group: 'Groups', ministry: 'Ministries',
  song: 'Songs', sermon: 'Sermons', event: 'Events', service: 'Service plans', template: 'Service templates',
}
const destinations: Record<Kind, string> = {
  person: 'person', household: 'household', group: 'group', ministry: 'ministry',
  song: 'song', sermon: 'sermon-detail', event: 'event-occurrence', service: 'service-plan', template: 'named-service-template',
}
const router = useRouter()
const route = useRoute()
const root = ref<HTMLElement | null>(null)
const input = ref<HTMLInputElement | null>(null)
const text = ref('')
const isOpen = ref(false)
const busy = ref(false)
const failed = ref(false)
const active = ref(-1)
const retry = ref(0)
const hits = ref<Hit[]>([])
const query = computed(() => text.value.trim())
const sections = computed(() => {
  const groups = new Map<Kind, (Hit & { index: number })[]>()
  hits.value.forEach((hit, index) => {
    if (!groups.has(hit.kind)) groups.set(hit.kind, [])
    groups.get(hit.kind)?.push({ ...hit, index })
  })
  return [...groups.entries()]
})

watch([query, () => accessIdentity.value?.user.id, retry], ([term, userId], _previous, clean) => {
  hits.value = []
  active.value = -1
  failed.value = false
  busy.value = Boolean(userId) && term.length >= 2
  if (!busy.value) return
  const controller = new AbortController()
  const timer = window.setTimeout(async () => {
    try {
      const { data } = await axios.get<Hit[]>('/search', { params: { q: term }, signal: controller.signal })
      if (!controller.signal.aborted) hits.value = data
    } catch {
      if (!controller.signal.aborted) failed.value = true
    } finally {
      if (!controller.signal.aborted) busy.value = false
    }
  }, 350)
  clean(() => {
    window.clearTimeout(timer)
    controller.abort()
  })
})

function target(hit: Hit): RouteLocationRaw {
  const name = destinations[hit.kind]
  if (hit.kind === 'event' || hit.kind === 'service') return { name, params: { seriesId: hit.id, date: hit.originalDate } }
  if (hit.kind === 'template') return { name, params: { templateId: hit.id } }
  return { name, params: { id: hit.id } }
}

function close() {
  isOpen.value = false
  active.value = -1
}

function select(hit: Hit) {
  close()
  text.value = ''
  input.value?.blur()
  void router.push(target(hit))
}

function move(direction: number) {
  isOpen.value = true
  if (hits.value.length === 0) return
  active.value = active.value < 0
    ? (direction > 0 ? 0 : hits.value.length - 1)
    : (active.value + direction + hits.value.length) % hits.value.length
  void nextTick(() => document.getElementById('global-hit-' + active.value)?.scrollIntoView({ block: 'nearest' }))
}

function submit() {
  const hit = hits.value[active.value] ?? hits.value[0]
  if (isOpen.value && hit) select(hit)
}

function clickOutside(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) close()
}

function handleFocusOut(event: FocusEvent) {
  if (event.relatedTarget && !root.value?.contains(event.relatedTarget as Node)) close()
}

watch(() => route.fullPath, () => {
  close()
  text.value = ''
})
onMounted(() => document.addEventListener('pointerdown', clickOutside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', clickOutside))
</script>

<template>
  <div ref="root" class="min-w-0 flex-1 sm:relative sm:max-w-xl" @focusout="handleFocusOut" @keydown.esc.stop.prevent="close">
    <form role="search" aria-label="Flocki" class="relative" @submit.prevent="submit">
      <svg class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M9.5 3a6.5 6.5 0 1 0 4 11.6L20 21l1-1-6.4-6.5A6.5 6.5 0 0 0 9.5 3m0 2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9"/>
      </svg>
      <input ref="input" v-model="text" type="search" role="combobox" aria-label="Search Flocki"
        aria-autocomplete="list" aria-controls="global-search-results" :aria-expanded="isOpen && query.length > 0"
        :aria-activedescendant="active >= 0 ? 'global-hit-' + active : undefined"
        maxlength="100" autocomplete="off" placeholder="Search Flocki…"
        class="block h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-2 text-sm text-slate-900 outline-none focus:border-sky-500 focus:bg-white"
        @focus="isOpen = true" @input="isOpen = true" @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)">
    </form>

    <div v-if="isOpen && query.length" class="absolute inset-x-2 top-full z-30 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl sm:inset-x-0">
      <p v-if="query.length < 2" role="status" class="px-4 py-3 text-sm text-slate-500">Type at least two characters to search.</p>
      <p v-else-if="busy" role="status" class="px-4 py-3 text-sm text-slate-500">Searching Flocki…</p>
      <div v-else-if="failed" class="px-4 py-3 text-sm">
        <span role="status" class="text-slate-600">Search couldn’t load.</span>
        <button type="button" class="ml-2 font-medium text-sky-700 underline" @click="retry++">Try again</button>
      </div>
      <p v-else-if="!hits.length" role="status" class="px-4 py-3 text-sm text-slate-600">No results for “{{ query }}”.</p>
      <div v-show="hits.length && !busy" id="global-search-results" role="listbox" aria-label="Search results"
        class="max-h-[min(60vh,28rem)] overflow-y-auto py-1">
        <div v-for="[kind, rows] of sections" :key="kind" role="group" :aria-label="labels[kind]">
          <div aria-hidden="true" class="px-4 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{{ labels[kind] }}</div>
          <button v-for="hit in rows" :id="'global-hit-' + hit.index" :key="hit.index" type="button" role="option"
            :aria-selected="hit.index === active" tabindex="-1"
            class="block w-full px-4 py-2.5 text-left text-sm text-slate-900 hover:bg-sky-50"
            :class="{ 'bg-sky-100': hit.index === active }" @mousedown.prevent @click="select(hit)">
            <span class="block break-words font-medium">{{ hit.title }}</span>
            <span v-if="hit.subtitle" class="mt-0.5 block break-words text-xs text-slate-500">{{ hit.subtitle }}</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
