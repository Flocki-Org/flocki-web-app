<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, watch } from 'vue'
import { axios } from '@/axios'
import { songTitle } from '@/utils/songTitle'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import SongBookletDownloads from './SongBookletDownloads.vue'

type Song = { id: number; name: string; code?: string; secondaryName?: string; songKey?: string }
const title = ref('Song booklet')
const query = ref('')
const results = ref<Song[]>([])
const selected = ref<{ id: number; title: string }[]>([])
const revision = ref(0)
const loading = ref(false)
const searched = ref(false)
const error = ref('')
watch(query, (value, _, onCleanup) => {
  const search = value.trim()
  results.value = []
  error.value = ''
  searched.value = false
  loading.value = Boolean(search)
  if (!search) return
  const controller = new AbortController()
  const timer = setTimeout(async () => {
    try {
      const { data } = await axios.get<{ items: Song[] }>('/songs', {
        params: { search, page: 1, page_size: 20 },
        signal: controller.signal,
      })
      if (!controller.signal.aborted) { results.value = data.items; searched.value = true }
    } catch {
      if (!controller.signal.aborted) error.value = tr('Couldn\'t search the song library. Try typing your search again.')
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  }, 300)
  onCleanup(() => { clearTimeout(timer); controller.abort() })
}, { flush: 'sync' })

function add(song: Song) {
  if (selected.value.length >= 40 || selected.value.some(item => item.id === song.id)) return
  selected.value.push({ id: song.id, title: songTitle(song) })
  revision.value++
}
function remove(index: number) {
  selected.value.splice(index, 1)
  revision.value++
}
function move(index: number, offset: number) {
  const at = index + offset
  if (at < 0 || at >= selected.value.length) return
  const [entry] = selected.value.splice(index, 1)
  if (!entry) return
  selected.value.splice(at, 0, entry)
  revision.value++
}
const loadRequest = () => ({ songIds: selected.value.map(item => item.id) })
</script>

<template>
  <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
    <section class="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="booklet-song-heading">
      <h2 id="booklet-song-heading" class="font-semibold text-slate-900">{{ tr('Add songs') }}</h2>
      <p role="status" class="mt-1 text-sm text-slate-600">{{ selected.length }} {{ tr('of 40 songs selected') }}{{ selected.length === 40 ? tr(' · Remove a song to add another.') : '' }}</p>
      <label for="booklet-song-search" class="sr-only">{{ tr('Find a song for the booklet') }}</label>
      <div class="relative mt-3">
        <svg class="pointer-events-none absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" stroke-linecap="round" />
        </svg>
        <input id="booklet-song-search" v-model="query" type="search" autocomplete="off"
          class="app-field min-h-11 w-full !pl-10" :placeholder="tr('Search by title, code or CCLI')" />
      </div>
      <div class="mt-4" :aria-busy="loading">
        <LoadingIndicator v-if="loading" variant="inline" :label="tr('Searching the song library…')" />
        <p v-else-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
        <p v-else-if="searched && !results.length" role="status" class="text-sm text-slate-600">{{ tr('No songs match. Try another title or code.') }}</p>
        <p v-else-if="!query.trim()" class="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-sm text-slate-600">
          {{ tr('Start typing to find songs in your library.') }}
        </p>
        <ul v-if="results.length" :aria-label="tr('Song search results')" class="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          <li v-for="song in results" :key="song.id" class="flex items-center justify-between gap-3 px-3 py-2 sm:px-4">
            <span class="min-w-0 break-words text-sm font-medium text-slate-900">
              <span v-if="song.code" class="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{{ song.code }}</span>
              {{ songTitle(song) }}
            </span>
            <button type="button" class="min-h-10 shrink-0 rounded-lg px-3 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:text-slate-500 disabled:hover:bg-transparent"
              :disabled="selected.length >= 40 || selected.some(item => item.id === song.id)"
              :aria-label="(selected.some(item => item.id === song.id) ? tr('Added ') : tr('Add ')) + songTitle(song)"
              @click="add(song)">{{ selected.some(item => item.id === song.id) ? tr('Added') : tr('+ Add') }}</button>
          </li>
        </ul>
      </div>
    </section>

    <section class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6" aria-labelledby="booklet-order-heading">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 id="booklet-order-heading" class="font-semibold text-slate-900">{{ tr('Booklet order') }}</h2>
        <span class="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700" aria-live="polite">
          {{ selected.length }} {{ selected.length === 1 ? 'song' : 'songs' }}
        </span>
      </div>
      <label for="booklet-name" class="mt-4 block text-sm font-medium text-slate-700">{{ tr('Booklet name') }}</label>
      <input id="booklet-name" v-model="title" class="app-field mt-1.5 w-full" maxlength="120" />
      <p v-if="!selected.length" class="mt-4 rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-600">
        {{ tr('Songs you add will appear here in playing order.') }}
      </p>
      <ol v-else class="mt-4 space-y-2">
        <li v-for="(item, index) in selected" :key="item.id" class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-xl bg-slate-50 p-2 sm:pl-3">
          <span class="flex min-w-0 grow basis-36 items-center gap-2 text-sm font-medium text-slate-900">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-semibold text-slate-600">{{ index + 1 }}</span>
            <span class="min-w-0 break-words">{{ item.title }}</span>
          </span>
          <div class="ml-auto flex shrink-0 items-center gap-1">
            <button type="button" class="h-10 w-10 rounded-lg text-slate-700 hover:bg-white disabled:text-slate-300" :disabled="index === 0" :aria-label="tr('Move ') + item.title + tr(' up')" @click="move(index, -1)">↑</button>
            <button type="button" class="h-10 w-10 rounded-lg text-slate-700 hover:bg-white disabled:text-slate-300" :disabled="index === selected.length - 1" :aria-label="tr('Move ') + item.title + tr(' down')" @click="move(index, 1)">↓</button>
            <button type="button" class="h-10 rounded-lg px-2 text-sm text-slate-700 hover:bg-white hover:text-red-700" :aria-label="tr('Remove ') + item.title" @click="remove(index)">{{ tr('Remove') }}</button>
          </div>
        </li>
      </ol>
      <p v-if="selected.length >= 40" class="mt-3 text-sm text-slate-600">{{ tr('This booklet has reached the 40-song limit.') }}</p>
      <SongBookletDownloads :key="revision" :title="title.trim() || tr('Song booklet')"
        :load-request="loadRequest" :disabled="!selected.length" class="mt-5 border-t border-slate-200 pt-5" />
    </section>
  </div>
</template>
