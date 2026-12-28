<script setup lang="ts">
import { tr } from '@/i18n'
defineProps<{ name: string }>()
function closeActions(event: Event) {
  const panel = (event.currentTarget as HTMLElement).closest('details')
  if (panel) panel.open = false
}

function leaveActions(event: FocusEvent) {
  if (event.relatedTarget && !(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node)) closeActions(event)
}
</script>

<template>
  <details name="member-actions" class="relative ml-auto shrink-0" @keydown.esc="closeActions" @focusout="leaveActions">
    <summary class="cursor-pointer list-none rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm text-gray-600 hover:bg-gray-50" :aria-label="tr('Actions for ') + name">•••</summary>
    <div class="absolute right-0 z-10 mt-1 grid w-40 rounded-lg border border-gray-200 bg-white p-1 text-sm shadow-lg" @click="closeActions">
      <slot />
    </div>
  </details>
</template>

<style scoped>
summary::-webkit-details-marker { display:none }
details[open] summary { background:#eff6ff }
</style>
