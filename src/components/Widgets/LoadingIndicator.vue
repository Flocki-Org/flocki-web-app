<script setup lang="ts">
import { tr } from '@/i18n'
withDefaults(defineProps<{ label?: string; variant?: 'page' | 'section' | 'inline' }>(), {
  get label() { return tr('Loading…') },
  variant: 'page',
})
</script>

<template>
  <div
    role="status"
    class="flex items-center justify-center text-center text-sm font-medium text-gray-600"
    :class="{
      'pointer-events-none fixed inset-0 z-10 flex-col gap-4 px-6 lg:left-menu': variant === 'page',
      'min-h-28 flex-col gap-3 px-4 py-5': variant === 'section',
      'min-h-10 gap-2': variant === 'inline',
    }"
  >
    <span
      aria-hidden="true"
      class="shrink-0 rounded-full border-solid border-gray-300 border-t-gray-600 motion-safe:animate-spin"
      :class="{ 'size-14 border-4': variant === 'page', 'size-9 border-3': variant === 'section', 'size-4 border-2': variant === 'inline' }"
    />
    <span>{{ label }}</span>
  </div>
</template>
