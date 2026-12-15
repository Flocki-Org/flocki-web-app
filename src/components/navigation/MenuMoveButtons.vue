<script setup lang="ts">
import { nextTick } from 'vue'

const props = defineProps<{ item: string; first: boolean; last: boolean; busy: boolean }>()
const emit = defineEmits<{ move: [step: -1 | 1] }>()

async function move(step: -1 | 1, event: MouseEvent) {
  if (props.busy || (step < 0 ? props.first : props.last)) return
  const button = event.currentTarget as HTMLButtonElement
  emit('move', step)
  await nextTick()
  if (button.isConnected && document.activeElement === document.body) button.focus({ preventScroll: true })
}
</script>

<template>
  <div class="flex shrink-0 gap-1">
    <button v-for="step in ([-1, 1] as const)" :key="step" type="button"
      class="grid size-11 place-items-center rounded-lg text-slate-600 hover:bg-sky-50 hover:text-sky-800 focus-visible:outline-2 focus-visible:outline-sky-500 aria-disabled:cursor-default aria-disabled:text-slate-300 aria-disabled:hover:bg-transparent"
      :aria-label="`Move ${item} ${step < 0 ? 'up' : 'down'}`"
      :title="`Move ${step < 0 ? 'up' : 'down'}`"
      :aria-disabled="busy || (step < 0 ? first : last)"
      @click="move(step, $event)">
      <svg class="size-5" :class="{ 'rotate-180': step > 0 }" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M12 19V5m-6 6 6-6 6 6" />
      </svg>
    </button>
  </div>
</template>
