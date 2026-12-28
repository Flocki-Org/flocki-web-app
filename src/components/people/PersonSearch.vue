<script setup lang="ts">
import { tr } from '@/i18n'
import type { AxiosInstance } from 'axios'
import { inject, ref, watch } from 'vue'
import PersonAvatar from '@/components/people/PersonAvatar.vue'

export interface PersonHit {
  id: number
  firstName: string
  lastName: string
  email?: string | null
  externalImageUrl?: string | null
  profileImage?: { id?: number | string | null } | null
}

const props = defineProps<{ excludeIds?: number[]; inline?: boolean; assignmentLookup?: boolean }>()
const emit = defineEmits<{ select: [person: PersonHit] }>()

const axios = inject<AxiosInstance>('axios')!
const query = ref('')
const results = ref<PersonHit[]>([])
const retry = ref(0)
const failed = ref(false)

watch([query, () => props.assignmentLookup, retry], ([value, assignmentLookup], _old, onCleanup) => {
  const term = value.trim()
  results.value = []
  failed.value = false
  if (term.length < 2) return

  const controller = new AbortController()
  const timer = setTimeout(async () => {
    try {
      const response = await axios.get(assignmentLookup ? '/access/assignment-people' : '/people', {
        params: { full_name: term, page: 1, page_size: 8 }, signal: controller.signal,
      })
      if (controller.signal.aborted) return
      const excluded = new Set(props.excludeIds ?? [])
      results.value = (response.data.items ?? []).filter((person: PersonHit) => !excluded.has(person.id))
    } catch {
      if (!controller.signal.aborted) failed.value = true
    }
  }, 250)
  onCleanup(() => {
    clearTimeout(timer)
    controller.abort()
  })
})

const choose = (person: PersonHit) => {
  emit('select', person)
  query.value = ''
  results.value = []
}
</script>

<template>
  <div class="relative">
    <input v-model="query" class="app-field" :placeholder="tr('Search by name')" />
    <p v-if="failed" class="mt-1 text-xs text-rose-700" role="alert">
      {{ tr('Couldn’t search for people.') }} <button type="button" class="underline" @click="retry++">{{ tr('Try again') }}</button>
    </p>
    <ul v-if="results.length" class="mt-1 max-h-56 w-full overflow-auto rounded-md border border-gray-200 bg-white shadow-lg" :class="inline ? '' : 'absolute z-10'">
      <li v-for="person in results" :key="person.id">
        <button type="button" class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-sky-50" @click="choose(person)">
          <PersonAvatar :person="person" />
          <span class="min-w-0">
            <span class="block truncate text-gray-800">{{ person.firstName }} {{ person.lastName }}</span>
            <span v-if="person.email" class="block truncate text-xs text-gray-400">{{ person.email }}</span>
          </span>
        </button>
      </li>
    </ul>
  </div>
</template>
