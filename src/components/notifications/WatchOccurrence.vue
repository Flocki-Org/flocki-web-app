<script setup lang="ts">
import { tr } from '@/i18n'
import { ref, watch } from 'vue'
import { axios } from '@/axios'

const props = defineProps<{ seriesId: string | number; date: string; service?: boolean }>()
const watching = ref<boolean | null>(null)
const busy = ref(false)
const error = ref(false)
const path = () => `/notifications/watches/${props.seriesId}/${props.date}`
watch(() => [props.seriesId, props.date], async (_, __, cleanup) => {
  watching.value = null
  error.value = false
  let active = true
  cleanup(() => { active = false })
  try {
    const { data } = await axios.get(path())
    if (active) watching.value = data.watching
  } catch { /* No watch control if the event cannot be read. */ }
}, { immediate: true })

async function toggle() {
  if (watching.value === null || busy.value) return
  const target = path()
  busy.value = true
  error.value = false
  try {
    const { data } = await axios.put(target, null, { params: { enabled: !watching.value } })
    if (target === path()) watching.value = data.watching
  } catch { if (target === path()) error.value = true }
  finally { busy.value = false }
}
</script>

<template>
  <span v-if="watching !== null" class="inline-flex flex-wrap items-center gap-2 print-hidden">
    <button type="button" class="app-link-btn gap-1.5" :class="watching && 'bg-sky-50 text-sky-800'"
      :disabled="busy" :aria-pressed="watching" @click="toggle">
      <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
        <path stroke-linecap="round" stroke-linejoin="round" d="M10 20a2 2 0 0 0 4 0M5 17h14l-2-3v-4a5 5 0 0 0-10 0v4z"/>
      </svg>
      {{ watching ? tr('Watching') : service ? tr('Watch service') : tr('Watch event') }}
    </button>
    <span v-if="error" role="alert" class="text-xs text-rose-700">{{ tr('Couldn’t update. Try again.') }}</span>
  </span>
</template>
