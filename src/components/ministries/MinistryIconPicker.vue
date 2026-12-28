<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, nextTick, ref, useId } from 'vue'
import MinistryIcon from './MinistryIcon.vue'
import { defaultMinistryIcon, ministryIcon, ministryIcons } from '@/utils/ministryIcons'
const props = defineProps<{ ministryType?: string | null }>()
const fallback = computed(() => defaultMinistryIcon(props.ministryType))
const icon = defineModel<string | null>({ required: true })
const query = ref('')
const open = ref(false)
const search = ref<HTMLInputElement | null>(null)
const id = useId()
const chosen = computed(() => ministryIcon(icon.value)?.name ?? ('Default: ' + ministryIcon(fallback.value)?.name))
const results = computed(() => {
  const words = query.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  return ministryIcons.filter(entry => words.every(word => (entry.name + ' ' + entry.terms).toLocaleLowerCase().includes(word)))
})
async function toggle() {
  open.value = !open.value
  if (open.value) {
    query.value = ''
    await nextTick()
    search.value?.focus()
  }
}
</script>

<template>
  <div class="space-y-2">
    <p class="text-sm font-medium text-slate-800">{{ tr('Ministry icon') }}</p>
    <div class="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 px-3 py-2">
      <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-sky-50 text-sky-800"><MinistryIcon :icon="icon" :ministry-type="ministryType" class="size-5" /></span>
      <span class="grow text-sm text-slate-700" aria-live="polite">{{ chosen }}</span>
      <button type="button" class="app-link-btn text-sm" :aria-expanded="open" :aria-controls="id" @click="toggle">{{ open ? tr('Hide icons') : tr('Choose icon') }}</button>
    </div>
    <div v-if="open" :id="id" class="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <input ref="search" v-model="query" :aria-label="tr('Search ministry icons')" :placeholder="tr('Search icons, e.g. book')" class="app-field bg-white" @keydown.enter.prevent />
      <div class="grid max-h-52 grid-cols-4 gap-1.5 overflow-y-auto p-0.5 sm:grid-cols-6" :aria-label="tr('Available ministry icons')" role="group">
        <button v-if="!query.trim()" type="button" class="flex min-h-16 flex-col items-center justify-center gap-1 rounded-md border px-0.5 text-[10px] leading-tight"
          :class="icon == null ? 'border-sky-600 bg-sky-100 font-semibold text-sky-900' : 'border-slate-200 bg-white text-slate-700'"
          :aria-pressed="icon == null" @click="icon = null">
          <MinistryIcon :icon="fallback" class="size-5" />{{ tr('Default') }}
        </button>
        <button v-for="entry in results" :key="entry.id" type="button"
          class="flex min-h-16 flex-col items-center justify-center gap-1 rounded-md border px-0.5 text-[10px] leading-tight hover:border-sky-500"
          :class="icon === entry.id ? 'border-sky-600 bg-sky-100 font-semibold text-sky-900' : 'border-slate-200 bg-white text-slate-700'"
          :aria-pressed="icon === entry.id" @click="icon = entry.id">
          <MinistryIcon :icon="entry.id" class="size-5" />{{ entry.name }}
        </button>
      </div>
      <p v-if="!results.length" class="text-sm text-slate-600" role="status">{{ tr('No matching icons.') }}</p>
    </div>
  </div>
</template>
