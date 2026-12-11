<script setup lang="ts">
import type { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { songTitle } from '@/utils/songTitle'
import { classificationPreview } from './songClassification'
import SongTagCloud from './SongTagCloud.vue'
import { computed, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from '@/components/Forms/Button.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import Paginator from '@/components/Paginator.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import { getLibrarySnapshot, saveLibraryScroll, setLibrarySnapshot, settleLibraryUsage, updateCachedSong, type LibrarySong, type LibraryUsage } from './songLibraryCache'

const columns = [
  { key: 'code', label: 'Code' },
  { key: 'name', label: 'Song' },
  { key: 'song_key', label: 'Key' },
  { key: 'ccli_number', label: 'CCLI' },
  { key: 'last_used', label: 'Last planned' },
  { key: 'services_last_3_months', label: 'Services in the last 3 months' },
  { key: 'next_scheduled', label: 'Next scheduled' },
] as const
type SortKey = typeof columns[number]['key'] | 'relevance'
type Direction = 'asc' | 'desc'
const labelCategories = {
  themes: 'Theme', tags: 'Planning tag', scripture_references: 'Scripture',
} as const
type LabelKind = keyof typeof labelCategories
type LabelFilter = { kind: LabelKind; label: string }

const axios = inject<AxiosInstance>('axios')!
const router = useRouter()
const route = useRoute()
const songs = ref<LibrarySong[]>([])
const songUsage = ref<Partial<Record<number, LibraryUsage>>>({})
const loading = ref(true)
const refreshing = ref(false)
const loadingUsage = ref(false)
const loadError = ref(false)
let loadSequence = 0
const queryText = computed(() => typeof route.query.q === 'string' ? route.query.q : '')
const search = ref(queryText.value)
const searchScope = computed(() => route.query.scope === 'lyrics' ? 'lyrics' : 'library')
const lyricQueryError = computed(() => searchScope.value === 'lyrics' && search.value.trim().split(/\s+/).length > 12)
function submitSearch() {
  if (!lyricQueryError.value) return showPage(1, search.value.trim())
}
const showTagCloud = ref(false)
const browseButton = ref<HTMLButtonElement | null>(null)
const selectedLabel = computed<LabelFilter | null>(() => {
  const { kind, label } = route.query
  if ((kind === 'themes' || kind === 'tags' || kind === 'scripture_references') &&
      typeof label === 'string' && label.trim() && label.length <= 100) {
    return { kind, label: label.trim() }
  }
  return null
})
async function chooseLabel(kind: LabelKind, label: string) {
  showTagCloud.value = false
  await router.push({ name: 'songs', query: listQuery(1, '', sortKey.value, direction.value, { kind, label }) })
  await nextTick()
  browseButton.value?.focus()
}
function clearLabel() {
  return router.push({ name: 'songs', query: listQuery(1, queryText.value, sortKey.value, direction.value, null) })
}
const requestedPage = computed(() => {
  const number = Number(route.query.page)
  return Number.isSafeInteger(number) && number > 0 ? number : 1
})
const sortKey = computed<SortKey>(() => columns.find(col => col.key === route.query.sort)?.key ?? defaultSort(searchScope.value, queryText.value))
function defaultSort(scope: string, q: string): SortKey {
  return scope === 'lyrics' && q ? 'relevance' : 'code'
}
const direction = computed<Direction>(() => route.query.direction === 'desc' ? 'desc' : 'asc')
const page = ref(1)
const totalPages = ref(1)
const error = ref('')
const showAdd = ref(false)
const saving = ref(false)
const draft = ref({ name: '', songKey: '', ccliNumber: '', secondaryName: '' })

function listQuery(currentPage = 1, q = queryText.value, sort = sortKey.value, dir = direction.value, filter = selectedLabel.value, scope = searchScope.value) {
  const defaultKey = defaultSort(scope, q)
  const chosenSort = sort === 'relevance' && defaultKey === 'code' ? 'code' : sort
  return { kind: filter?.kind, label: filter?.label, q: q || undefined, scope: scope === 'lyrics' ? scope : undefined, page: currentPage > 1 ? String(currentPage) : undefined, sort: chosenSort === defaultKey ? undefined : chosenSort, direction: dir === 'asc' ? undefined : dir }
}
function changeScope(scope: 'library' | 'lyrics') {
  if (scope === searchScope.value) return
  const q = search.value.trim()
  const nextQuery = scope === 'lyrics' && (q.length > 180 || q.split(/\s+/).length > 12) ? '' : q
  return router.replace({ name: 'songs', query: listQuery(1, nextQuery, defaultSort(scope, nextQuery), 'asc', selectedLabel.value, scope) })
}

function showPage(currentPage: number, q?: string, sort?: SortKey, dir?: Direction) {
  const effectiveSort = sort ?? (q !== undefined && !queryText.value ? defaultSort(searchScope.value, q) : sortKey.value)
  return router.replace({ name: 'songs', query: listQuery(currentPage, q, effectiveSort, dir) })
}

function sortBy(key: SortKey) {
  return showPage(1, queryText.value, key, key === sortKey.value && direction.value === 'asc' ? 'desc' : 'asc')
}

function songRoute(id: number) {
  return { name: 'song', params: { id }, query: listQuery(requestedPage.value) }
}

const load = async (allowCache = true) => {
  const request = ++loadSequence
  const currentPage = requestedPage.value
  const q = queryText.value
  const scope = searchScope.value
  const sort = sortKey.value
  const dir = direction.value
  const filter = selectedLabel.value
  const key = JSON.stringify([scope, q, currentPage, sort, dir, filter?.kind, filter?.label])
  const cached = allowCache ? getLibrarySnapshot(key) : undefined
  loadError.value = false
  loadingUsage.value = false
  if (cached) {
    songs.value = cached.songs
    songUsage.value = cached.usage
    page.value = cached.page
    totalPages.value = cached.pages
    loading.value = false
    if (!cached.dirty) {
      refreshing.value = false
      if (cached.usagePending) {
        loadingUsage.value = true
        const usage = await cached.usagePending
        if (request === loadSequence) {
          songUsage.value = usage
          loadingUsage.value = false
        }
      }
      return
    }
  }
  // A saved detail edit is immediately visible from cache; reconcile its sort position quietly.
  const quiet = Boolean(cached)
  refreshing.value = quiet
  loading.value = !quiet
  try {
    const { data } = await axios.get<{ items: LibrarySong[]; page: number; pages: number }>('/songs', {
      params: { page: currentPage, page_size: 20, search: q || undefined, search_scope: scope === 'lyrics' && q ? scope : undefined, classification_kind: filter?.kind, classification_label: filter?.label, sort_by: sort, sort_direction: dir },
    })
    if (request !== loadSequence) return
    if (!data.items.length && currentPage > 1 && currentPage > (data.pages || 1)) {
      await showPage(data.pages || 1)
      return
    }
    const results = data.items
    const previousUsage = quiet ? songUsage.value : {}
    songs.value = results
    songUsage.value = previousUsage
    loadingUsage.value = results.length > 0
    page.value = data.page
    totalPages.value = data.pages || 1
    loading.value = false
    const usagePending = results.length ? (async () => {
      const params = new URLSearchParams()
      results.forEach(song => params.append('song_ids', String(song.id)))
      try {
        const response = await axios.get<LibraryUsage[]>('/songs/usage-summaries', { params })
        return Object.fromEntries(response.data.map(summary => [summary.songId, summary]))
      } catch {
        // Missing summaries are not the same as zero services.
        return previousUsage
      }
    })() : undefined
    setLibrarySnapshot({ key, songs: results, usage: previousUsage, page: page.value, pages: totalPages.value, usagePending })
    if (usagePending) {
      const usage = await usagePending
      settleLibraryUsage(key, usagePending, usage)
      if (request === loadSequence) songUsage.value = usage
    }
  } catch {
    if (request === loadSequence) {
      loadError.value = !quiet
      error.value = quiet ? "Couldn't refresh the songs. Your saved changes are shown." : "Couldn't load songs."
    }
  } finally {
    if (request === loadSequence) {
      loading.value = false
      refreshing.value = false
      loadingUsage.value = false
    }
  }
}

watch([queryText, searchScope, requestedPage, sortKey, direction, () => selectedLabel.value?.kind, () => selectedLabel.value?.label], () => {
  if (route.name !== 'songs') return
  search.value = queryText.value
  void load()
}, { immediate: true })
onBeforeUnmount(() => { ++loadSequence })

function lastPlanned(songId: number) {
  const usage = songUsage.value[songId]
  if (!usage) return loadingUsage.value ? 'Loading…' : 'Unavailable'
  return usage.lastUsed ? dayjs(usage.lastUsed).format('D MMM YYYY') : 'No past plans'
}

function nextScheduled(songId: number) {
  const usage = songUsage.value[songId]
  if (!usage) return loadingUsage.value ? 'Loading…' : 'Unavailable'
  if (usage.nextScheduled === undefined) return 'Unavailable'
  return usage.nextScheduled ? dayjs(usage.nextScheduled).format('D MMM YYYY') : 'None scheduled'
}

const createSong = async () => {
  if (!draft.value.name.trim()) return
  saving.value = true
  try {
    const response = await axios.post<LibrarySong>('/song', draft.value)
    updateCachedSong(response.data, true)
    showAdd.value = false
    await router.push(songRoute(response.data.id))
  } catch (err) {
    error.value = (err as { response?: { data?: { detail?: string } } }).response?.data?.detail || "Couldn't add the song."
  } finally {
    saving.value = false
  }
}
</script>


<template>
  <Toaster :message="error" type="error" :show="Boolean(error)" @close="error = ''" />
  <div class="app-page">
    <div class="app-page-header">
      <h1 class="grow">Song library</h1>
      <router-link class="app-link-btn" :to="{ name: 'worship-group' }">Worship Group</router-link>
      <router-link class="app-link-btn" :to="{ name: 'ccli-report' }">CCLI report</router-link>
      <router-link class="app-link-btn" :to="{ name: 'song-booklet-builder' }">Build song booklet</router-link>
      <Button @click="showAdd = true">Add song</Button>
    </div>
    <div class="app-page-section space-y-4">
      <div class="space-y-2">
        <div class="flex flex-wrap gap-2" role="group" aria-label="Search in">
          <button v-for="option in (['library', 'lyrics'] as const)" :key="option" type="button"
            :aria-pressed="searchScope === option" class="rounded-full border border-slate-300 px-3 py-1.5 text-sm font-medium"
            :class="searchScope === option ? 'bg-slate-800 text-white' : 'bg-white text-slate-700 hover:bg-slate-100'"
            @click="changeScope(option)">{{ option === 'library' ? 'Song details' : 'Lyrics' }}</button>
        </div>
        <form class="flex gap-2" @submit.prevent="submitSearch">
          <input v-model="search" class="app-field min-w-0 max-w-md" :aria-label="searchScope === 'lyrics' ? 'Search lyrics' : 'Search songs'"
            :maxlength="searchScope === 'lyrics' ? 180 : undefined"
            :placeholder="searchScope === 'lyrics' ? 'Enter a lyric or phrase' : 'Search songs, themes, tags or Scripture'" />
          <Button type="submit">Search</Button>
        </form>
        <p v-if="lyricQueryError" class="text-sm text-red-700">Use 12 words or fewer.</p>
        <p v-else-if="searchScope === 'lyrics'" class="text-sm text-slate-600">
          Searches lyric PDFs, including common spelling variants. Use quotes for an exact phrase.
          <button v-if="queryText && sortKey !== 'relevance'" type="button" class="ml-1 underline"
            @click="showPage(1, queryText, 'relevance', 'asc')">Sort by best match</button>
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <button ref="browseButton" type="button" class="app-link-btn" :aria-expanded="showTagCloud"
          @click="showTagCloud = !showTagCloud">{{ showTagCloud ? 'Hide tags' : 'Browse tags' }}</button>
        <div v-if="selectedLabel" class="flex flex-wrap items-center gap-2 text-sm" role="status">
          <span class="rounded-full bg-slate-100 px-3 py-1 text-slate-800">
            {{ labelCategories[selectedLabel.kind] }}: <strong>{{ selectedLabel.label }}</strong>
          </span>
          <button type="button" class="px-2 py-2 underline" @click="clearLabel">Clear filter</button>
        </div>
      </div>
      <SongTagCloud v-if="showTagCloud" :selected-kind="selectedLabel?.kind"
        :selected-label="selectedLabel?.label" @select="chooseLabel" />
      <LoadingIndicator v-if="loading" label="Loading songs…" />
      <div v-else-if="loadError" class="app-empty-state">
        <p>Couldn't load songs.</p><Button @click="load(false)">Try again</Button>
      </div>
      <span v-if="refreshing" class="sr-only" role="status">Updating songs…</span>
      <div v-if="!loading && !loadError && songs.length === 0" class="app-empty-state"><p>{{ searchScope === 'lyrics' && queryText ? 'No matching lyrics in the indexed PDFs.' : 'No songs match.' }}</p></div>
      <div v-else-if="!loading && !loadError" class="app-panel">
        <div class="overflow-x-auto">
          <table class="app-data-table">
            <thead>
              <tr>
                <th v-for="column in columns" :key="column.key" :aria-sort="sortKey === column.key ? (direction === 'asc' ? 'ascending' : 'descending') : undefined">
                  <button type="button" class="inline-flex items-center gap-1 text-left" @click="sortBy(column.key)">
                    {{ column.label }}
                    <span aria-hidden="true" :class="sortKey === column.key ? '' : 'opacity-40'">{{ sortKey === column.key ? (direction === 'asc' ? '↑' : '↓') : '↕' }}</span>
                  </button>
                </th>
                <th scope="col">Labels</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="song in songs" :key="song.id">
                <td class="text-gray-500">{{ song.code }}</td>
                <td>
                  <router-link class="font-medium no-underline" :to="songRoute(song.id)" @click="saveLibraryScroll">{{ songTitle(song) }}</router-link>
                </td>
                <td>{{ song.songKey }}</td>
                <td>{{ song.ccliNumber }}</td>
                <td class="whitespace-nowrap">{{ lastPlanned(song.id) }}</td>
                <td class="tabular-nums">{{ songUsage[song.id]?.timesUsedLast3Months ?? '—' }}</td>
                <td class="whitespace-nowrap">{{ nextScheduled(song.id) }}</td>
                <td class="text-sm text-gray-600">
                  <span class="block max-w-52 truncate" :title="classificationPreview(song).join(', ')">
                    {{ classificationPreview(song).slice(0, 2).join(', ') || '—' }}{{ classificationPreview(song).length > 2 ? ' …' : '' }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Paginator :page="page" :total-pages="totalPages" :items-per-page="20" :load-page="(next: number) => showPage(next)" />
      </div>
    </div>
  </div>
  <Dialog :show="showAdd" title="Add song" :is-form="true" @close="showAdd = false" @submit="createSong">
    <div class="space-y-3">
      <input v-model="draft.name" class="app-field" placeholder="Song name" />
      <input v-model="draft.secondaryName" class="app-field" placeholder="Secondary name" />
      <input v-model="draft.songKey" class="app-field" placeholder="Default key" />
      <input v-model="draft.ccliNumber" class="app-field" placeholder="CCLI number" />
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="showAdd = false">Cancel</Button></div>
        <Button type="submit" :show-loader="saving">Add</Button>
      </div>
    </template>
  </Dialog>
</template>
