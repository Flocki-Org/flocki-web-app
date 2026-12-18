<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  name?: string | null
  identity?: number | string | null
}>()

// Use the Attendance palette, keyed by identity rather than row position.
const palette = [
  { backgroundColor: '#deefff', color: '#135989' },
  { backgroundColor: '#efe9ff', color: '#6448a0' },
  { backgroundColor: '#def6ec', color: '#146348' },
  { backgroundColor: '#ffedd8', color: '#934e10' },
]
const words = computed(() => (props.name || '').trim().split(/\s+/u).filter(Boolean))
const initials = computed(() => {
  const parts = words.value
  if (!parts.length) return '·'
  const first = Array.from(parts[0]!)[0] || ''
  const last = parts.length > 1 ? Array.from(parts.at(-1)!)[0] || '' : ''
  return first.toUpperCase() + last.toUpperCase()
})
const colours = computed(() => {
  const key = String(props.identity ?? words.value.join(' ').normalize('NFC').toLowerCase())
  let hash = 0
  for (const char of key) hash = (Math.imul(hash, 31) + char.codePointAt(0)!) | 0
  return palette[(hash >>> 0) % palette.length]
})
</script>

<template>
  <span class="relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-semibold leading-none" :style="colours" aria-hidden="true">
    <span>{{ initials }}</span>
    <slot />
  </span>
</template>
