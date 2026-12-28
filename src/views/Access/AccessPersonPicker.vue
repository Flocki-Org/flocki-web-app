<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, ref, watch } from 'vue'
import { axios } from '@/axios'

export type PersonChoice = { id: number; firstName?: string | null; lastName?: string | null; preferredName?: string | null; email?: string | null }
const props = defineProps<{ label?: string; excluded?: number[] }>()
const emit = defineEmits<{ select: [person: PersonChoice] }>()
const query = ref('')
const options = ref<PersonChoice[]>([])
const loading = ref(false)
const failed = ref(false)
const tried = ref(false)
const allowed = computed(() => options.value.filter(person => !props.excluded?.includes(person.id)))

watch(query, (value, _, onCleanup) => {
  options.value = []
  loading.value = false
  failed.value = false
  tried.value = false
  const term = value.trim()
  if (term.length < 2) return
  const request = new AbortController()
  const timer = setTimeout(async () => {
    loading.value = true
    try {
      const { data } = await axios.get<{ items: PersonChoice[] }>('/access/assignment-people', {
        params: { full_name: term }, signal: request.signal,
      })
      if (!request.signal.aborted) {
        options.value = data.items ?? []
        tried.value = true
      }
    } catch {
      if (!request.signal.aborted) failed.value = true
    } finally {
      if (!request.signal.aborted) loading.value = false
    }
  }, 250)
  onCleanup(() => { clearTimeout(timer); request.abort() })
})

function select(person: PersonChoice) {
  query.value = ''
  emit('select', person)
}
</script>
<template>
  <div>
    <label class="block text-sm font-semibold text-slate-800">
      {{ label || tr('Find a person') }}
      <input v-model="query" type="search" autocomplete="off" :placeholder="tr('Search the church directory')"
        class="app-field mt-1.5" />
    </label>
    <p v-if="loading" class="mt-2 text-sm text-slate-500" role="status">{{ tr('Finding people…') }}</p>
    <p v-else-if="failed" class="mt-2 text-sm text-red-700" role="alert">{{ tr('The directory is unavailable. Change the search to try again.') }}</p>
    <ul v-else-if="allowed.length" class="mt-2 max-h-56 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200 bg-white">
      <li v-for="person in allowed" :key="person.id">
        <button type="button" class="w-full px-3 py-2.5 text-left hover:bg-indigo-50 focus-visible:bg-indigo-50" @click="select(person)">
          <span class="block text-sm font-medium text-slate-900">{{ person.preferredName || person.firstName }} {{ person.lastName }}</span>
          <span v-if="person.email" class="block break-words text-xs text-slate-600">{{ person.email }}</span>
        </button>
      </li>
    </ul>
    <p v-else-if="tried" class="mt-2 text-sm text-slate-500">{{ tr('No eligible people matched.') }}</p>
  </div>
</template>
