<script setup lang="ts">
withDefaults(defineProps<{ label?: string }>(), { label: 'Loading…' })
</script>

<template>
  <div role="status" class="flex min-h-12 items-center gap-2 px-4 py-2 text-sm text-slate-600">
    <span
      aria-hidden="true"
      class="size-4 shrink-0 rounded-full border-2 border-sky-200 border-t-sky-700 motion-safe:animate-spin"
    />
    <span>{{ label }}</span>
  </div>
</template>
