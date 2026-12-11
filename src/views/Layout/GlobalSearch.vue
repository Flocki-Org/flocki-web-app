<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import { accessIdentity } from '@/accessSession'
import { axios } from '@/axios'

type Kind = 'person' | 'household' | 'group' | 'ministry' | 'song' | 'sermon' | 'event' | 'service' | 'template'
type Hit = { kind: Kind; id: number; title: string; subtitle?: string | null; badge?: string | null; originalDate?: string }
const labels: Record<Kind, string> = {
  person: 'People', household: 'Households', group: 'Groups', ministry: 'Ministries',
  song: 'Songs', sermon: 'Sermons', event: 'Events', service: 'Service plans', template: 'Service templates',
}
const kindOrder: Kind[] = ['song', 'service', 'sermon', 'event', 'template', 'person', 'household', 'group', 'ministry']
const visuals: Record<Kind, { color: string; path: string }> = {
  song: { color: 'bg-violet-100 text-violet-700', path: 'M9 18V5l12-2v13M9 8l12-2M9 18c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2Zm12-2c0 1.1-1.3 2-3 2s-3-.9-3-2 1.3-2 3-2 3 .9 3 2Z' },
  service: { color: 'bg-sky-100 text-sky-700', path: 'M9 5h11M9 12h11M9 19h11M3 5l1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2' },
  sermon: { color: 'bg-amber-100 text-amber-800', path: 'M12 6C9 3 5 4 3 5v14c4-2 7-1 9 1 2-2 5-3 9-1V5c-2-1-6-2-9 1Zm0 0v14' },
  event: { color: 'bg-teal-100 text-teal-800', path: 'M8 3v4m8-4v4M4 10h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z' },
  template: { color: 'bg-indigo-100 text-indigo-700', path: 'M8 3h8l4 4v14H4V3h4Zm7 0v5h5M8 12h8m-8 4h8' },
  person: { color: 'bg-blue-100 text-blue-700', path: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1' },
  household: { color: 'bg-emerald-100 text-emerald-800', path: 'm3 11 9-7 9 7M5 10v10h14V10m-9 10v-5h4v5' },
  group: { color: 'bg-fuchsia-100 text-fuchsia-800', path: 'M9 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-7 8v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1m1-14a3 3 0 0 1 0 6m2 2a5 5 0 0 1 3 5v1' },
  ministry: { color: 'bg-rose-100 text-rose-800', path: 'M20.8 8.6c0-4.4-5.9-5.7-8.8-1.9-2.9-3.8-8.8-2.5-8.8 1.9 0 4 8.8 10.3 8.8 10.3s8.8-6.3 8.8-10.3Z' },
}
const destinations: Record<Kind, string> = {
  person: 'person', household: 'household', group: 'group', ministry: 'ministry',
  song: 'song', sermon: 'sermon-detail', event: 'event-occurrence', service: 'service-plan', template: 'named-service-template',
}
const router = useRouter()
const route = useRoute()
const root = ref<HTMLElement | null>(null)
const input = ref<HTMLInputElement | null>(null)
const resultsList = ref<HTMLElement | null>(null)
const resultsContent = ref<HTMLElement | null>(null)
const hasMoreBelow = ref(false)

function updateOverflow() {
  const list = resultsList.value
  hasMoreBelow.value = Boolean(list && list.clientHeight > 0 &&
    list.scrollHeight - list.clientHeight - list.scrollTop > 2)
}

watch([resultsList, resultsContent], ([list, content], _previous, clean) => {
  updateOverflow()
  if (!list || !content || typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(updateOverflow)
  observer.observe(list)
  observer.observe(content)
  clean(() => observer.disconnect())
}, { flush: 'post' })
const text = ref('')
const isOpen = ref(false)
const busy = ref(false)
const failed = ref(false)
const active = ref(-1)
const retry = ref(0)
const hits = ref<Hit[]>([])
watch(hits, async () => {
  await nextTick()
  if (resultsList.value) resultsList.value.scrollTop = 0
  updateOverflow()
})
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
      if (!controller.signal.aborted) {
        // Put the group containing an exact title or code match first.
        const exactKinds = new Set(data.filter(hit =>
          hit.title.toLowerCase() === term.toLowerCase() ||
          (hit.kind === 'song' && hit.badge?.toLowerCase() === term.toLowerCase())
        ).map(hit => hit.kind))
        hits.value = [...data].sort((a, b) =>
          Number(exactKinds.has(b.kind)) - Number(exactKinds.has(a.kind)) ||
          kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind)
        )
      }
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
      <div v-if="hits.length && !busy" class="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
        <span class="text-xs font-semibold text-slate-700" role="status">{{ hits.length }} {{ hits.length === 1 ? 'result' : 'results' }} shown</span>
        <span class="hidden text-xs text-slate-500 sm:inline" aria-hidden="true">↑ ↓ Navigate <span class="mx-1">·</span> ↵ Open</span>
      </div>
      <div v-show="hits.length && !busy" ref="resultsList" id="global-search-results" role="listbox" aria-label="Search results"
        class="max-h-[min(57dvh,32rem)] overflow-y-auto overscroll-contain" @scroll.passive="updateOverflow">
        <div ref="resultsContent" role="presentation">
          <div v-for="[kind, rows] of sections" :key="kind" role="group" :aria-label="labels[kind]">
            <div aria-hidden="true" class="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-600">
              <span>{{ labels[kind] }}</span>
              <span class="rounded-full bg-white px-2 py-0.5 tabular-nums ring-1 ring-inset ring-slate-200">{{ rows.length }}</span>
            </div>
            <button v-for="hit in rows" :id="'global-hit-' + hit.index" :key="hit.index" type="button" role="option"
              :aria-selected="hit.index === active" tabindex="-1"
              class="group flex w-full items-center gap-2.5 border-b border-slate-100 px-3 py-2.5 text-left text-sm text-slate-900 hover:bg-sky-50 sm:gap-3 sm:px-4"
              :class="{ 'bg-sky-100': hit.index === active }" @mousedown.prevent @click="select(hit)">
              <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg" :class="visuals[kind].color" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" class="h-[18px] w-[18px]">
                  <path :d="visuals[kind].path"/>
                </svg>
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold" :title="hit.title">{{ hit.title }}</span>
                <span v-if="hit.subtitle" class="mt-0.5 block line-clamp-2 break-words text-xs leading-4 text-slate-600 sm:line-clamp-1" :title="hit.subtitle">{{ hit.subtitle }}</span>
              </span>
              <span v-if="hit.badge" class="max-w-24 shrink-0 truncate rounded-md px-1.5 py-0.5 text-xs font-semibold"
                :class="hit.badge === 'Final' ? 'bg-emerald-50 text-emerald-800' : hit.badge === 'Draft' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700'">{{ hit.badge }}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
                class="h-4 w-4 shrink-0 text-slate-400 group-hover:text-sky-700" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
            </button>
          </div>
        </div>
      </div>
      <div v-if="hasMoreBelow && hits.length && !busy" aria-hidden="true"
        class="flex items-center justify-center gap-1.5 border-t border-sky-100 bg-sky-50 px-3 py-2 text-xs font-semibold text-sky-800">
        More results below
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
          stroke-linecap="round" stroke-linejoin="round" class="h-3.5 w-3.5"><path d="m6 9 6 6 6-6"/></svg>
      </div>
    </div>
  </div>
</template>
