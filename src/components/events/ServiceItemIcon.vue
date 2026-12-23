<script setup lang="ts">
import type { PlanItemType } from '@/api/events'

defineProps<{ type: PlanItemType }>()

// Small, single-colour symbols that stay legible next to the running order.
const paths: Record<Exclude<PlanItemType, 'corporate_reading' | 'call_to_worship_reading'>, string> = {
  song: 'M9 17.5V6l11-2v11.5M9 10l11-2M9 17.5c0 1.4-1.5 2.5-3.4 2.5S3 19.2 3 18s1.5-2.5 3.4-2.5S9 16.3 9 17.5Zm11-2c0 1.4-1.5 2.5-3.4 2.5S14 17.2 14 16s1.5-2.5 3.4-2.5 2.6.8 2.6 2Z',
  prayer: 'M12 4c-1.1 0-1.6.7-1.7 1.7l-.5 4.9-2 3.4-2.3 1.5L3 20h5l3.5-4.2.5-2.2V4Zm0 0c1.1 0 1.6.7 1.7 1.7l.5 4.9 2 3.4 2.3 1.5L21 20h-5l-3.5-4.2-.5-2.2',
  reading: 'M12 6.5C9.5 4.5 6 4 3 5v13c3-1 6.5-.5 9 1.5 2.5-2 6-2.5 9-1.5V5c-3-1-6.5-.5-9 1.5Zm0 0v13',
  sermon: 'M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3ZM6 11v1a6 6 0 0 0 12 0v-1m-6 7v3m-3 0h6',
  communion: 'M5 4h14v3a7 7 0 0 1-14 0V4Zm7 10v5m-4 1h8',
  offering: 'M4 10h16v10H4V10Zm-1-4h18v4H3V6Zm9 0v14M8 6C4 6 5 1 8 3l4 3m4 0c4 0 3-5 0-3l-4 3',
  notices: 'M4 10v4h5l9 4V6l-9 4H4Zm3 4 2 5h3l-2-4m11-5v4',
  baptism: 'M12 3C10 6 6 10 6 14a6 6 0 0 0 12 0c0-4-4-8-6-11ZM9 14a3 3 0 0 0 3 3',
  ministry_slot: 'M12 20s-7-4.5-7-9a4 4 0 0 1 7-2.7A4 4 0 0 1 19 11c0 4.5-7 9-7 9Z',
  testimony: 'M4 5h16v12h-7l-5 4v-4H4V5Zm4 5h8m-8 3h5',
  custom: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
}
</script>

<template>
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path :d="paths[type === 'corporate_reading' || type === 'call_to_worship_reading' ? 'reading' : type] ?? paths.custom" />
  </svg>
</template>
