<script setup lang="ts">
import { tr } from '@/i18n'
import { computed } from 'vue'

const props = defineProps<{
  themes?: string[]; tags?: string[]; scripture?: string[]
  matchedThemes?: string[]; matchedTags?: string[]; matchedScripture?: string[]
}>()

function category(name: string, entries: string[] = [], matches: string[] = []) {
  const matched = new Set(matches)
  const ordered = [...entries.filter(x => matched.has(x)), ...entries.filter(x => !matched.has(x))]
  return { name, matched, preview: ordered.slice(0, 2), overflow: ordered.slice(2) }
}
const groups = computed(() => [
  category('Themes', props.themes, props.matchedThemes),
  category('Tags', props.tags, props.matchedTags),
  category('Scripture', props.scripture, props.matchedScripture),
])
const any = computed(() => groups.value.some(group => group.preview.length))
const hidden = computed(() => groups.value.reduce((count, group) => count + group.overflow.length, 0))
</script>

<template>
  <div v-if="any" class="mt-2 border-t border-slate-100 pt-2 text-xs">
    <dl class="grid grid-cols-1 gap-1 sm:grid-cols-3 sm:gap-3">
      <div v-for="group in groups" :key="group.name" class="grid min-w-0 grid-cols-[4.25rem_1fr] gap-x-1 sm:block">
        <dt class="font-semibold text-slate-600">{{ group.name }}</dt>
        <dd class="min-w-0 break-words text-slate-700">
          <template v-for="(label, index) in group.preview" :key="label">
            <span v-if="index"> · </span><span :class="group.matched.has(label) ? 'font-semibold text-indigo-800' : ''">{{ label }}</span>
          </template>
          <span v-if="!group.preview.length" :aria-label="tr('None')">—</span>
        </dd>
      </div>
    </dl>
    <details v-if="hidden" class="mt-1.5">
      <summary class="cursor-pointer font-semibold text-indigo-700">+{{ hidden }} {{ tr('more') }} {{ hidden === 1 ? 'label' : 'labels' }}</summary>
      <dl class="mt-1 space-y-1 text-slate-700">
        <div v-for="group in groups.filter(g => g.overflow.length)" :key="group.name" class="break-words">
          <dt class="inline font-semibold">{{ group.name }}: </dt><dd class="inline">{{ group.overflow.join(' · ') }}</dd>
        </div>
      </dl>
    </details>
  </div>
</template>
