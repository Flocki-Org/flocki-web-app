<script setup lang="ts">
import { tr } from '@/i18n'
export type ServiceSongMatch = {
  source: 'theme' | 'sermon_title' | 'passage'
  kind: 'themes' | 'tags' | 'scripture_references' | 'song_title' | 'lyrics'
  label: string
  reason?: string | null
  connection?: 'direct_quote' | 'clear_allusion' | null
  needsReview?: boolean
}

defineProps<{ matches?: ServiceSongMatch[] }>()

const sourceLabels = { theme: 'Service theme', sermon_title: 'Sermon title', passage: 'Sermon passage' }
const kindLabels = { themes: 'Theme', tags: 'Planning tag', scripture_references: 'Scripture', song_title: 'Song title', lyrics: 'Lyric search' }
</script>

<template>
  <details v-if="matches?.length" class="mt-2">
    <summary class="w-fit cursor-pointer rounded text-xs font-semibold text-indigo-700 focus-visible:outline-2">{{ tr('View reasons') }}</summary>
    <ul class="mt-2 space-y-2 rounded-lg border border-indigo-100 bg-indigo-50/40 p-2.5">
      <li v-for="match in matches" :key="`${match.source}:${match.kind}:${match.label}`" class="break-words text-xs text-slate-700">
        <p class="font-semibold text-slate-900">{{ match.label }}</p>
        <p>{{ sourceLabels[match.source] }} · {{ kindLabels[match.kind] }} {{ tr('match') }}<span v-if="match.connection"> · {{ match.connection === 'direct_quote' ? tr('Direct quote') : tr('Clear allusion') }}</span></p>
        <p v-if="match.reason" class="mt-1 leading-relaxed">{{ match.reason }}</p>
        <p v-if="match.needsReview" class="mt-1 text-amber-800">{{ tr('Label flagged for review') }}</p>
      </li>
    </ul>
  </details>
</template>
