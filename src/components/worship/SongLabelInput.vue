<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, inject, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'

const props = defineProps<{
  id: string
  label: string
  example: string
  kind?: 'themes' | 'tags'
  disabled?: boolean
}>()
const selected = defineModel<string[]>({ required: true })
const axios = inject<AxiosInstance>('axios')!
const text = ref('')
const choices = ref<string[]>([])
const focused = ref(false)
const active = ref(-1)
const normalized = (entry: string) => entry.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
const suggestions = computed(() =>
  choices.value.filter(choice => !selected.value.some(entry => normalized(entry) === normalized(choice))),
)
const showSuggestions = computed(() => focused.value && text.value.trim().length > 0 && suggestions.value.length > 0)

watch([text, focused], ([value, focus], _, onCleanup) => {
  active.value = -1
  choices.value = []
  if (!props.kind || !focus || !value.trim()) return
  const controller = new AbortController()
  const timer = window.setTimeout(async () => {
    try {
      const response = await axios.get<string[]>('/songs/classification-suggestions', {
        params: { kind: props.kind, q: value.trim() }, signal: controller.signal,
      })
      if (!controller.signal.aborted) choices.value = response.data
    } catch {
      // The editor still accepts new labels when suggestions are unavailable.
    }
  }, 200)
  onCleanup(() => { clearTimeout(timer); controller.abort() })
})

function add(value = text.value) {
  const entry = value.trim().replace(/\s+/g, ' ')
  if (!entry) return
  const existingSpelling = choices.value.find(choice => normalized(choice) === normalized(entry))
  if (!selected.value.some(choice => normalized(choice) === normalized(entry))) {
    selected.value = [...selected.value, existingSpelling ?? entry]
  }
  text.value = ''
  active.value = -1
}

function onKey(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'Enter' && text.value.trim()) {
    event.preventDefault()
    add(active.value < 0 ? text.value : (suggestions.value[active.value] ?? text.value))
  } else if (showSuggestions.value && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault()
    const n = suggestions.value.length
    active.value = event.key === 'ArrowDown' ? (active.value + 1) % n : (active.value <= 0 ? n - 1 : active.value - 1)
  } else if (showSuggestions.value && event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    choices.value = []
    active.value = -1
  }
}

defineExpose({ commit: () => add() })
</script>

<template>
  <div class="space-y-1.5">
    <label :for="id" class="block text-sm font-medium">{{ label }}</label>
    <div v-if="selected.length" class="flex flex-wrap gap-1.5">
      <span v-for="entry in selected" :key="entry" class="inline-flex max-w-full items-center gap-1 rounded-full bg-gray-100 py-1 pl-2.5 pr-1 text-sm">
        <span class="break-all">{{ entry }}</span>
        <button
          type="button" :disabled="disabled" class="rounded-full px-1.5 hover:bg-gray-200"
          :aria-label="`Remove ${entry}`" @click="selected = selected.filter(value => value !== entry)"
        >×</button>
      </span>
    </div>
    <div class="relative flex gap-2">
      <input
        :id="id" v-model="text" :disabled="disabled" maxlength="100"
        class="app-field min-w-0 flex-1" :placeholder="example" autocomplete="off"
        :role="kind ? 'combobox' : undefined" :aria-autocomplete="kind ? 'list' : undefined"
        :aria-expanded="kind ? showSuggestions : undefined"
        :aria-controls="showSuggestions ? `${id}-options` : undefined"
        :aria-activedescendant="showSuggestions && active >= 0 ? `${id}-option-${active}` : undefined"
        @focus="focused = true" @blur="focused = false" @keydown="onKey"
      />
      <button type="button" :disabled="disabled || !text.trim()" class="app-link-btn shrink-0 disabled:opacity-40" :aria-label="`Add ${label.toLowerCase()}`" @mousedown.prevent @click="add()">{{ tr('Add') }}</button>
      <ul v-if="showSuggestions" :id="`${id}-options`" role="listbox" :aria-label="`${label} suggestions`" class="absolute left-0 right-0 top-full z-10 mt-1 max-h-40 overflow-auto rounded-lg border border-gray-200 bg-white p-1 shadow-md">
        <li v-for="(choice, index) in suggestions" :id="`${id}-option-${index}`" :key="choice" role="option" :aria-selected="index === active" class="cursor-pointer rounded px-3 py-2 text-sm hover:bg-gray-100" :class="{ 'bg-gray-100': index === active }" @mousedown.prevent @click="add(choice)">{{ choice }}</li>
      </ul>
    </div>
  </div>
</template>
