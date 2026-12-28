<script setup lang="ts">
import { language, tr } from '@/i18n'
import { hasPermission } from '@/accessSession'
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
  { key: 'code', get label() { return tr('Code') } },
  { key: 'name', get label() { return tr('Song') } },
  { key: 'song_key', get label() { return tr('Key') } },
  { key: 'ccli_number', label: 'CCLI' },
  { key: 'last_used', get label() { return tr('Last planned') } },
  { key: 'services_last_3_months', get label() { return tr('Services in the last 3 months') } },
  { key: 'next_scheduled', get label() { return tr('Next scheduled') } },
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
const canViewUsage = computed(() => hasPermission('song_usage.view'))
const visibleColumns = computed(() => canViewUsage.value ? columns : columns.slice(0, 4))
const sortKey = computed<SortKey>(() => visibleColumns.value.find(col => col.key === route.query.sort)?.key ?? defaultSort(queryText.value))
function defaultSort(q: string): SortKey {
  return q ? 'relevance' : 'code'
}
const direction = computed<Direction>(() => route.query.direction === 'desc' ? 'desc' : 'asc')
const page = ref(1)
const totalPages = ref(1)
const error = ref('')
const showAdd = ref(false)
const saving = ref(false)
const draft = ref({ name: '', songKey: '', ccliNumber: '', secondaryName: '' })

function listQuery(currentPage = 1, q = queryText.value, sort = sortKey.value, dir = direction.value, filter = selectedLabel.value) {
  const defaultKey = defaultSort(q)
  const chosenSort = sort === 'relevance' && defaultKey === 'code' ? 'code' : sort
  return { kind: filter?.kind, label: filter?.label, q: q || undefined, page: currentPage > 1 ? String(currentPage) : undefined, sort: chosenSort === defaultKey ? undefined : chosenSort, direction: dir === 'asc' ? undefined : dir }
}
function showPage(currentPage: number, q?: string, sort?: SortKey, dir?: Direction) {
  const effectiveSort = sort ?? (q !== undefined && !queryText.value ? defaultSort(q) : sortKey.value)
  return router.replace({ name: 'songs', query: listQuery(currentPage, q, effectiveSort, dir) })
}

function sortBy(key: SortKey) {
  return showPage(1, queryText.value, key, key === sortKey.value && direction.value === 'asc' ? 'desc' : 'asc')
}

const mobileSortValue = computed(() => sortKey.value === 'relevance' ? 'relevance:asc' : `${sortKey.value}:${direction.value}`)
const dateSortLabels: Partial<Record<SortKey, readonly [string, string]>> = {
  last_used: ['Oldest first', 'Most recent first'],
  next_scheduled: ['Soonest first', 'Latest first'],
  services_last_3_months: ['Fewest first', 'Most first'],
}

function changeMobileSort(event: Event) {
  const [key, dir] = (event.target as HTMLSelectElement).value.split(':')
  if (key === 'relevance' && queryText.value) return showPage(1, queryText.value, 'relevance', 'asc')
  const column = visibleColumns.value.find(item => item.key === key)
  if (column && (dir === 'asc' || dir === 'desc')) return showPage(1, queryText.value, column.key, dir)
}

function songRoute(id: number) {
  return { name: 'song', params: { id }, query: listQuery(requestedPage.value) }
}

const load = async (allowCache = true) => {
  const request = ++loadSequence
  const currentPage = requestedPage.value
  const q = queryText.value
  const sort = sortKey.value
  const dir = direction.value
  const filter = selectedLabel.value
  const key = JSON.stringify([q, currentPage, sort, dir, filter?.kind, filter?.label, canViewUsage.value])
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
      params: { page: currentPage, page_size: 20, search: q || undefined, search_scope: q ? 'combined' : undefined, classification_kind: filter?.kind, classification_label: filter?.label, sort_by: sort, sort_direction: dir },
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
    loadingUsage.value = canViewUsage.value && results.length > 0
    page.value = data.page
    totalPages.value = data.pages || 1
    loading.value = false
    const usagePending = canViewUsage.value && results.length ? (async () => {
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
      error.value = quiet ? tr('Couldn\'t refresh the songs. Your saved changes are shown.') : tr('Couldn\'t load songs.')
    }
  } finally {
    if (request === loadSequence) {
      loading.value = false
      refreshing.value = false
      loadingUsage.value = false
    }
  }
}

watch([queryText, requestedPage, sortKey, direction, canViewUsage, () => selectedLabel.value?.kind, () => selectedLabel.value?.label], () => {
  if (route.name !== 'songs') return
  search.value = queryText.value
  void load()
}, { immediate: true })
onBeforeUnmount(() => { ++loadSequence })

function lastPlanned(songId: number) {
  const usage = songUsage.value[songId]
  if (!usage) return loadingUsage.value ? 'Loading…' : 'Unavailable'
  return usage.lastUsed ? dayjs(usage.lastUsed).locale(language.value).format('D MMM YYYY') : 'No past plans'
}

function nextScheduled(songId: number) {
  const usage = songUsage.value[songId]
  if (!usage) return loadingUsage.value ? 'Loading…' : 'Unavailable'
  if (usage.nextScheduled === undefined) return 'Unavailable'
  return usage.nextScheduled ? dayjs(usage.nextScheduled).locale(language.value).format('D MMM YYYY') : 'None scheduled'
}

const createSong = async () => {
  if (!hasPermission('songs.create') || !draft.value.name.trim()) return
  saving.value = true
  try {
    const response = await axios.post<LibrarySong>('/song', draft.value)
    updateCachedSong(response.data, true)
    showAdd.value = false
    await router.push(songRoute(response.data.id))
  } catch (err) {
    error.value = (err as { response?: { data?: { detail?: string } } }).response?.data?.detail || tr('Couldn\'t add the song.')
  } finally {
    saving.value = false
  }
}
</script>


<template>
  <Toaster :message="error" type="error" :show="Boolean(error)" @close="error = ''" />
  <div class="app-page">
    <div class="app-page-header">
      <h1 class="w-full grow sm:w-auto">{{ tr('Song library') }}</h1>
      <router-link v-if="hasPermission('song_usage.export')" class="app-link-btn" :to="{ name: 'ccli-report' }">{{ tr('CCLI report') }}</router-link>
      <router-link v-if="hasPermission('song_sheets.view')" class="app-link-btn" :to="{ name: 'song-booklet-builder' }">{{ tr('Build song booklet') }}</router-link>
      <Button v-if="hasPermission('songs.create')" @click="showAdd = true">{{ tr('Add song') }}</Button>
    </div>
    <div class="app-page-section space-y-4">
      <div class="space-y-2">
        <form class="flex gap-2" @submit.prevent="showPage(1, search.trim())">
          <input v-model="search" class="app-field min-w-0 max-w-md" :aria-label="tr('Search songs')"
            :placeholder="tr('Search songs, lyrics or tags')" />
          <Button type="submit">{{ tr('Search') }}</Button>
        </form>
        <p class="text-sm text-slate-600">
          {{ tr('Use quotes to find an exact lyric phrase.') }}
          <button v-if="queryText && sortKey !== 'relevance'" type="button" class="ml-1 underline"
            @click="showPage(1, queryText, 'relevance', 'asc')">{{ tr('Sort by best match') }}</button>
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <button ref="browseButton" type="button" class="app-link-btn" :aria-expanded="showTagCloud"
          @click="showTagCloud = !showTagCloud">{{ showTagCloud ? tr('Hide tags') : tr('Browse tags') }}</button>
        <div v-if="selectedLabel" class="flex flex-wrap items-center gap-2 text-sm" role="status">
          <span class="rounded-full bg-slate-100 px-3 py-1 text-slate-800">
            {{ labelCategories[selectedLabel.kind] }}: <strong>{{ selectedLabel.label }}</strong>
          </span>
          <button type="button" class="px-2 py-2 underline" @click="clearLabel">{{ tr('Clear filter') }}</button>
        </div>
      </div>
      <SongTagCloud v-if="showTagCloud" :selected-kind="selectedLabel?.kind"
        :selected-label="selectedLabel?.label" @select="chooseLabel" />
      <LoadingIndicator v-if="loading" :label="tr('Loading songs…')" />
      <div v-else-if="loadError" class="app-empty-state">
        <p>{{ tr('Couldn\'t load songs.') }}</p><Button @click="load(false)">{{ tr('Try again') }}</Button>
      </div>
      <span v-if="refreshing" class="sr-only" role="status">{{ tr('Updating songs…') }}</span>
      <div v-if="!loading && !loadError && songs.length === 0" class="app-empty-state"><p>{{ tr('No songs match.') }}</p></div>
      <div v-else-if="!loading && !loadError" class="app-panel song-results">
        <div class="song-results-compact">
          <div class="flex items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-3 py-2.5 sm:px-4">
            <label for="song-list-sort" class="shrink-0 text-sm font-medium text-slate-700">{{ tr('Sort by') }}</label>
            <select id="song-list-sort" class="app-field min-w-0 flex-1 sm:max-w-xs"
              :value="mobileSortValue" @change="changeMobileSort">
              <option v-if="queryText" value="relevance:asc">{{ tr('Best match') }}</option>
              <optgroup v-for="column in visibleColumns" :key="column.key" :label="column.label">
                <option :value="`${column.key}:asc`">{{ column.label }} · {{ dateSortLabels[column.key]?.[0] ?? tr('Ascending') }}</option>
                <option :value="`${column.key}:desc`">{{ column.label }} · {{ dateSortLabels[column.key]?.[1] ?? tr('Descending') }}</option>
              </optgroup>
            </select>
          </div>
          <ul role="list" class="divide-y divide-slate-100">
            <li v-for="song in songs" :key="song.id">
              <router-link :to="songRoute(song.id)" @click="saveLibraryScroll"
                class="flex items-center gap-2 px-3 py-3.5 no-underline hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-600 sm:px-4">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span v-if="song.code" class="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700">{{ song.code }}</span>
                    <span class="min-w-0 break-words font-semibold leading-snug text-slate-900">{{ songTitle(song) }}</span>
                  </div>
                  <dl v-if="canViewUsage" class="mt-2 grid grid-cols-2 gap-2 text-xs sm:max-w-sm">
                    <div>
                      <dt class="text-slate-500">{{ tr('Last planned') }}</dt>
                      <dd class="mt-0.5 font-medium text-slate-800">{{ lastPlanned(song.id) }}</dd>
                    </div>
                    <div>
                      <dt class="text-slate-500">{{ tr('Next scheduled') }}</dt>
                      <dd class="mt-0.5 font-medium text-slate-800">{{ nextScheduled(song.id) }}</dd>
                    </div>
                  </dl>
                </div>
                <svg class="size-4 shrink-0 text-slate-400" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="m8 5 5 5-5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </router-link>
            </li>
          </ul>
        </div>
        <div class="song-results-table overflow-x-auto">
          <table class="app-data-table">
            <thead>
              <tr>
                <th v-for="column in visibleColumns" :key="column.key" :aria-sort="sortKey === column.key ? (direction === 'asc' ? 'ascending' : 'descending') : undefined">
                  <button type="button" class="inline-flex items-center gap-1 text-left" @click="sortBy(column.key)">
                    {{ column.label }}
                    <span aria-hidden="true" :class="sortKey === column.key ? '' : 'opacity-40'">{{ sortKey === column.key ? (direction === 'asc' ? '↑' : '↓') : '↕' }}</span>
                  </button>
                </th>
                <th scope="col">{{ tr('Labels') }}</th>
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
                <td v-if="canViewUsage" class="whitespace-nowrap">{{ lastPlanned(song.id) }}</td>
                <td v-if="canViewUsage" class="tabular-nums">{{ songUsage[song.id]?.timesUsedLast3Months ?? '—' }}</td>
                <td v-if="canViewUsage" class="whitespace-nowrap">{{ nextScheduled(song.id) }}</td>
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
  <Dialog :show="showAdd && hasPermission('songs.create')" :title="tr('Add song')" :is-form="true" @close="showAdd = false" @submit="createSong">
    <div class="space-y-3">
      <input v-model="draft.name" class="app-field" :placeholder="tr('Song name')" />
      <input v-model="draft.secondaryName" class="app-field" :placeholder="tr('Secondary name')" />
      <input v-model="draft.songKey" class="app-field" :placeholder="tr('Default key')" />
      <input v-model="draft.ccliNumber" class="app-field" placeholder="CCLI number" />
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="showAdd = false">{{ tr('Cancel') }}</Button></div>
        <Button type="submit" :show-loader="saving">{{ tr('Add') }}</Button>
      </div>
    </template>
  </Dialog>
</template>


<style scoped>
.song-results {
  container: song-library-results / inline-size;
}

.song-results-table {
  display: none;
}

@container song-library-results (min-width: 53rem) {
  .song-results-table {
    display: block;
  }

  .song-results-compact {
    display: none;
  }
}
</style>
