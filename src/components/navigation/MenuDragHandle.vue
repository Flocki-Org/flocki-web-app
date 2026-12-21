<script setup lang="ts">
defineProps<{ item: string; disabled: boolean }>()
</script>

<template>
  <div aria-hidden="true" :title="disabled ? undefined : `Drag to move ${item}`"
    class="grid h-11 w-9 shrink-0 select-none place-items-center rounded-lg"
    :class="disabled ? 'text-slate-300' : 'cursor-grab touch-none text-slate-400 hover:bg-sky-50 hover:text-sky-800 active:cursor-grabbing'">
    <svg class="size-5" viewBox="0 0 20 20" fill="currentColor">
      <circle v-for="i in 6" :key="i" :cx="i % 2 ? 7 : 13" :cy="4 + Math.floor((i - 1) / 2) * 6" r="1.6" />
    </svg>
  </div>
</template>
