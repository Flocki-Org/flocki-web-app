<script setup lang="ts">
import { tr } from '@/i18n'
import type { AxiosInstance } from 'axios'
import { computed, inject, ref, watch } from 'vue'
import { findChartGaps, findPlanGaps, type ReadinessItem, type SongChartDetails } from './servicePlanReadiness'

const props = defineProps<{ items: ReadinessItem[]; planningPath: string }>()
const emit = defineEmits<{ 'edit-item': [editorId: number] }>()
const axios = inject<AxiosInstance>('axios')!
const open = ref(false)
const loading = ref(false)
const unavailable = ref(0)
const retry = ref(0)
const chartDetails = ref(new Map<number, SongChartDetails>())
const linkedIds = computed(() => [...new Set(props.items.flatMap(item => item.itemType === 'song' && item.songId ? [item.songId] : []))].sort((a, b) => a - b))
const songKey = computed(() => linkedIds.value.join(','))
const assignmentGaps = computed(() => findPlanGaps(props.items))
const chartGaps = computed(() => findChartGaps(props.items, chartDetails.value))
const gaps = computed(() => [...assignmentGaps.value, ...chartGaps.value].sort((a, b) => a.position - b.position))

watch([open, songKey, retry], async ([shown], _, onCleanup) => {
  const controller = new AbortController()
  onCleanup(() => controller.abort())
  unavailable.value = 0
  if (!shown) {
    chartDetails.value = new Map()
    loading.value = false
    return
  }
  const activeIds = new Set(linkedIds.value)
  for (const id of chartDetails.value.keys()) if (!activeIds.has(id)) chartDetails.value.delete(id)
  const queue = linkedIds.value.filter(id => !chartDetails.value.has(id))
  if (!queue.length) {
    loading.value = false
    return
  }
  loading.value = true
  let failed = 0
  async function worker() {
    while (!controller.signal.aborted) {
      const id = queue.shift()
      if (id == null) return
      try {
        const endpoint = `${props.planningPath}/song-charts/${id}`
        const { data } = await axios.get<SongChartDetails>(endpoint, { signal: controller.signal })
        if (!controller.signal.aborted) chartDetails.value.set(id, { ...data, projected: true })
      } catch {
        if (!controller.signal.aborted) failed++
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, () => worker()))
  if (!controller.signal.aborted) {
    unavailable.value = failed
    loading.value = false
  }
})
</script>

<template>
  <details class="rounded-xl border border-slate-200 bg-white" @toggle="open = ($event.currentTarget as HTMLDetailsElement).open">
    <summary class="cursor-pointer rounded-xl px-4 py-3 text-sm font-semibold text-slate-800">
      {{ tr('Readiness check') }}
      <span v-if="gaps.length" class="ml-1.5 text-xs font-medium text-amber-800">
        {{ gaps.length }} {{ gaps.length === 1 ? 'item' : 'items' }} {{ tr('to review') }}
      </span>
    </summary>
    <div v-if="open" class="space-y-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
      <p>{{ tr('Check assignments, song choices and chart keys before the service. These checks don’t prevent saving or finalising the plan.') }}</p>
      <ul v-if="gaps.length" class="divide-y divide-slate-100">
        <li v-for="gap in gaps" :key="gap.id" class="flex items-start justify-between gap-3 py-2">
          <div class="min-w-0">
            <p class="break-words font-medium text-slate-800">{{ gap.position }}. {{ gap.label }}</p>
            <p class="break-words">{{ gap.message }}</p>
          </div>
          <button type="button" class="shrink-0 font-semibold text-indigo-700 hover:underline"
            :aria-label="`Edit item ${gap.position}: ${gap.label}`" @click="emit('edit-item', gap.id)">{{ tr('Edit') }}</button>
        </li>
      </ul>
      <p v-if="loading" role="status">{{ tr('Checking song charts…') }}</p>
      <p v-else-if="unavailable" role="status">
        {{ tr('Couldn’t check charts for') }} {{ unavailable }} {{ unavailable === 1 ? 'song' : 'songs' }}.
        <button type="button" class="font-semibold text-indigo-700 hover:underline" @click="retry++">{{ tr('Retry') }}</button>
      </p>
      <p v-else-if="!gaps.length" role="status">{{ items.length ? tr('No gaps found in these checks.') : tr('Add items to start checking the plan.') }}</p>
    </div>
  </details>
</template>
