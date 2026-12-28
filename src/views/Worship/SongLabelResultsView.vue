<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import { useRoute, useRouter } from 'vue-router'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import Paginator from '@/components/Paginator.vue'
import { songTitle } from '@/utils/songTitle'
import { parseSongLabel, songLabelCategories, songLabelRoute } from './songClassification'
import type { LibrarySong } from './songLibraryCache'

const route = useRoute()
const router = useRouter()
const axios = inject<AxiosInstance>('axios')!
const label = computed(() => parseSongLabel(route.query.kind, route.query.label))
const page = computed(() => {
  const raw = typeof route.query.page === 'string' ? Number(route.query.page) : 1
  return Number.isSafeInteger(raw) && raw > 0 ? raw : 1
})
const pageSize = 20
const result = ref<{ items: LibrarySong[]; pages: number; total: number } | null>(null)
const loading = ref(false)
const failed = ref(false)
let pending: AbortController | undefined

async function load() {
  pending?.abort()
  result.value = null
  failed.value = false
  loading.value = false
  if (!label.value) return
  const { kind, label: value } = label.value
  const controller = new AbortController()
  pending = controller
  loading.value = true
  try {
    const { data } = await axios.get<NonNullable<typeof result.value>>('/songs', {
      signal: controller.signal,
      params: {
        classification_kind: kind,
        classification_label: value,
        sort_by: 'code',
        page_size: pageSize,
        page: page.value,
      },
    })
    if (controller.signal.aborted) return
    if (page.value > Math.max(data.pages, 1)) {
      await router.replace(songLabelRoute(kind, value, Math.max(data.pages, 1)))
    } else {
      result.value = data
    }
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

watch([label, page], () => void load(), { immediate: true })
onBeforeUnmount(() => pending?.abort())

function goToPage(target: number) {
  if (label.value) void router.push(songLabelRoute(label.value.kind, label.value.label, target))
}

function detail(id: number) {
  return {
    name: 'song', params: { id },
    query: label.value ? { ...songLabelRoute(label.value.kind, label.value.label, page.value).query, fromLabel: '1' } : {},
  }
}
</script>

<template>
  <div class="app-page">
    <div class="app-page-section space-y-4">
      <RouterLink :to="{ name: 'songs' }" class="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 hover:text-indigo-800">
        <span aria-hidden="true">←</span> {{ tr('Song library') }}
      </RouterLink>
      <header class="rounded-2xl border border-indigo-100 bg-indigo-50/60 px-5 py-5 sm:px-7">
        <p class="text-xs font-semibold uppercase tracking-wide text-indigo-700">
          {{ label ? songLabelCategories[label.kind] : tr('Worship') }} <span v-if="label">{{ tr('· exact label') }}</span>
        </p>
        <h1 class="mt-1 break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
          {{ label?.label || tr('Songs by label') }}
        </h1>
        <p v-if="label" class="mt-2 text-sm text-slate-600">{{ tr('Only songs assigned this exact label are shown.') }}</p>
      </header>
      <LoadingIndicator v-if="loading" :label="tr('Loading songs with this label…')" />
      <p v-else-if="!label" class="app-panel p-5 text-sm text-slate-600">{{ tr('Choose a theme, planning tag or Scripture label to see its songs.') }}</p>
      <div v-else-if="failed" role="alert" class="app-panel p-5 text-sm text-slate-700">
        {{ tr('Couldn’t load songs with this label.') }}
        <button type="button" class="ml-1 font-semibold text-indigo-700 underline" @click="load">{{ tr('Try again') }}</button>
      </div>
      <section v-else-if="result" class="app-panel overflow-hidden" :aria-label="tr('Exact label matches')">
        <p class="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-700" role="status">
          {{ result.total }} {{ result.total === 1 ? 'song' : 'songs' }}
        </p>
        <p v-if="!result.items.length" class="p-5 text-sm text-slate-600">{{ tr('No songs are assigned this exact label.') }}</p>
        <ul v-else class="divide-y divide-slate-100">
          <li v-for="song in result.items" :key="song.id">
            <RouterLink :to="detail(song.id)" class="flex min-h-13 items-center gap-3 px-4 py-3 no-underline hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600">
              <span v-if="song.code" class="shrink-0 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-600">{{ song.code }}</span>
              <span class="min-w-0 grow break-words text-sm font-semibold text-slate-900">{{ songTitle(song) }}</span>
              <span v-if="song.songKey" class="shrink-0 text-xs text-slate-500">{{ song.songKey }}</span>
              <span aria-hidden="true" class="shrink-0 text-slate-400">›</span>
            </RouterLink>
          </li>
        </ul>
        <Paginator :page="page" :total-pages="result.pages" :items-per-page="pageSize" :load-page="goToPage" />
      </section>
    </div>
  </div>
</template>
