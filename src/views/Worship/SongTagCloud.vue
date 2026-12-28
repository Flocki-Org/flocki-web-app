<script setup lang="ts">
import { tr } from '@/i18n'
import type { AxiosInstance } from 'axios'
import { computed, inject, onBeforeUnmount, ref, watch } from 'vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'

type Kind = 'themes' | 'tags' | 'scripture_references'
interface LabelCount { label: string; count: number }

const props = defineProps<{ selectedKind?: Kind; selectedLabel?: string }>()
const emit = defineEmits<{ select: [kind: Kind, label: string] }>()
const axios = inject<AxiosInstance>('axios')!
const categories: { value: Kind; title: string }[] = [
  { value: 'themes', title: 'Themes' },
  { value: 'tags', title: 'Planning tags' },
  { value: 'scripture_references', title: 'Scripture' },
]
const kind = ref<Kind>(props.selectedKind ?? 'themes')
const term = ref('')
const entries = ref<LabelCount[]>([])
const loading = ref(true)
const failed = ref(false)
const visible = computed(() => {
  const q = term.value.trim().toLowerCase()
  return entries.value.filter(({ label }) => label.toLowerCase().includes(q))
})
const maxCount = computed(() => Math.max(1, entries.value[0]?.count ?? 1))

let pending: AbortController | undefined
async function load() {
  pending?.abort()
  pending = new AbortController()
  const { signal } = pending
  const category = kind.value
  loading.value = true
  failed.value = false
  entries.value = []
  try {
    const { data } = await axios.get<LabelCount[]>('/songs/classification-cloud', {
      params: { kind: category }, signal,
    })
    if (!signal.aborted && category === kind.value) entries.value = data
  } catch {
    if (!signal.aborted && category === kind.value) failed.value = true
  } finally {
    if (!signal.aborted && category === kind.value) loading.value = false
  }
}

watch(kind, () => {
  term.value = ''
  void load()
}, { immediate: true })
onBeforeUnmount(() => pending?.abort())

function fontSize(count: number) {
  return `${0.875 + 0.625 * Math.sqrt((count - 1) / Math.max(1, maxCount.value - 1))}rem`
}
</script>

<template>
  <section class="app-panel tag-cloud-panel p-4 sm:p-6" aria-labelledby="tag-cloud-title">
    <header class="space-y-1">
      <h2 id="tag-cloud-title" class="text-lg font-semibold">{{ tr('Browse song tags') }}</h2>
      <p class="text-sm text-gray-600">{{ tr('Bigger labels appear on more songs. Pick one to filter the library.') }}</p>
    </header>
    <div class="my-4 flex flex-wrap items-center gap-2" role="group" :aria-label="tr('Label category')">
      <button v-for="category in categories" :key="category.value" type="button"
        class="cloud-category" :aria-pressed="category.value === kind" @click="kind = category.value">
        {{ category.title }}
      </button>
    </div>
    <LoadingIndicator v-if="loading" :label="tr('Loading song tags…')" />
    <p v-else-if="failed" role="alert" class="text-sm">
      {{ tr('Couldn’t load the tags.') }} <button class="underline" type="button" @click="load()">{{ tr('Try again') }}</button>
    </p>
    <p v-else-if="!entries.length" class="text-sm text-gray-600">{{ tr('No labels in this category yet.') }}</p>
    <template v-else>
      <input v-model="term" class="app-field mb-4 max-w-xs" :aria-label="tr('Find a label')" :placeholder="tr('Find a label…')" />
      <p v-if="!visible.length" class="text-sm text-gray-600">{{ tr('No labels match.') }}</p>
      <ul v-else class="flex max-h-72 flex-wrap content-start items-center gap-2 overflow-y-auto p-1">
        <li v-for="entry in visible" :key="entry.label">
          <button type="button" class="cloud-label"
            :style="{ fontSize: fontSize(entry.count) }"
            :aria-pressed="selectedKind === kind && selectedLabel === entry.label"
            @click="emit('select', kind, entry.label)">
            {{ entry.label }} <span class="cloud-count" :aria-label="`${entry.count} songs`">{{ entry.count }}</span>
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.tag-cloud-panel { background: #f8fafc; }
.cloud-category, .cloud-label {
  min-height: 2.5rem;
  padding: .35rem .7rem;
  border-radius: .6rem;
  border: 1px solid #dbe2ea;
  background: #fff;
  color: #29384d;
  text-align: left;
}
.cloud-category { font-size: .875rem; font-weight: 600; }
.cloud-label { font-weight: 650; line-height: 1.35; overflow-wrap: anywhere; }
.cloud-category:hover, .cloud-label:hover, [aria-pressed="true"] {
  border-color: #4f6697;
  background: #e8effc;
  color: #1e3a72;
}
.cloud-count { font-size: .75rem; font-weight: 500; opacity: .8; }
</style>
