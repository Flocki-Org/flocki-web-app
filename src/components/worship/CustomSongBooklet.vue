<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { axios } from '@/axios'
import { songTitle } from '@/utils/songTitle'
import SongBookletDownloads from './SongBookletDownloads.vue'
import type { BookletEntry } from './songBooklet'

type Song = { id: number; name: string; code?: string; secondaryName?: string; songKey?: string }
const title = ref('Custom song booklet')
const query = ref('')
const results = ref<Song[]>([])
const selected = ref<BookletEntry[]>([])
const revision = ref(0)
const loading = ref(false)
const searched = ref(false)
const error = ref('')
let requests: AbortController | undefined
onBeforeUnmount(() => requests?.abort())

async function findSongs() {
  const text = query.value.trim()
  if (!text) return
  requests?.abort()
  const controller = new AbortController()
  requests = controller
  loading.value = true
  error.value = ''
  searched.value = false
  results.value = []
  try {
    const { data } = await axios.get<{ items: Song[] }>('/songs', {
      params: { search: text, page: 1, page_size: 20 },
      signal: controller.signal,
    })
    if (!controller.signal.aborted) { results.value = data.items; searched.value = true }
  } catch {
    if (!controller.signal.aborted) error.value = "Couldn't search the song library."
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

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
const loadEntries = () => selected.value.map(item => ({ ...item }))
</script>

<template>
  <section class="app-panel app-panel-pad space-y-4" aria-label="Create a custom song booklet">
    <h2>Create a custom song booklet</h2>
    <label class="block">
      Booklet name
      <input v-model="title" class="app-field" maxlength="120" />
    </label>
    <form class="flex flex-wrap gap-2" @submit.prevent="findSongs">
      <input v-model="query" class="app-field max-w-md" aria-label="Find a song for the booklet" placeholder="Search the song library" />
      <button class="app-link-btn" type="submit" :disabled="loading || !query.trim()">Find songs</button>
    </form>
    <p v-if="loading" role="status">Looking for songs…</p>
    <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
    <p v-if="searched && !results.length">No matching songs.</p>
    <ul v-if="results.length" class="divide-y">
      <li v-for="song in results" :key="song.id" class="flex items-center justify-between gap-2 py-2">
        <span>{{ song.code ? song.code + ' · ' : '' }}{{ songTitle(song) }}</span>
        <button type="button" class="app-link-btn" :disabled="selected.length >= 40 || selected.some(item => item.id === song.id)"
          :aria-label="'Add ' + songTitle(song)" @click="add(song)">Add</button>
      </li>
    </ul>
    <h3>Booklet order</h3>
    <p v-if="!selected.length">Choose songs above to start your booklet.</p>
    <ol v-else class="list-decimal pl-6">
      <li v-for="(item, index) in selected" :key="item.id" class="py-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span>{{ item.title }}</span>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="app-link-btn" :disabled="index === 0" :aria-label="'Move ' + item.title + ' up'" @click="move(index, -1)">↑</button>
            <button type="button" class="app-link-btn" :disabled="index === selected.length - 1" :aria-label="'Move ' + item.title + ' down'" @click="move(index, 1)">↓</button>
            <button type="button" class="app-link-btn" :aria-label="'Remove ' + item.title" @click="remove(index)">Remove</button>
          </div>
        </div>
      </li>
    </ol>
    <SongBookletDownloads :key="revision" :title="title.trim() || 'Custom song booklet'"
      :load-entries="loadEntries" :disabled="!selected.length" />
  </section>
</template>
