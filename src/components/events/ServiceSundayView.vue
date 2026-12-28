<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { PlanItem } from '@/api/events'
import { formatTime, planItemLabel } from '@/utils/events'
import { sectionStarts, timingLabel } from '@/utils/servicePlanLayout'
import ServiceItemIcon from './ServiceItemIcon.vue'

const props = defineProps<{ title: string; dateLabel: string; items: PlanItem[]; starts: string[] }>()
const dialog = ref<HTMLDialogElement | null>(null)
const activeHeading = ref<HTMLElement | null>(null)
const activeIndex = ref(0)
const currentTime = ref('')
let clockTimer: number | undefined

function readClock() {
  const now = new Date()
  currentTime.value = formatTime(`${now.getHours()}:${now.getMinutes()}`)
}

function stopClock() {
  window.clearInterval(clockTimer)
  clockTimer = undefined
}

onBeforeUnmount(stopClock)
const active = computed(() => props.items[activeIndex.value])
const following = computed(() => props.items[activeIndex.value + 1])
watch(() => props.items.length, length => {
  activeIndex.value = Math.min(activeIndex.value, Math.max(0, length - 1))
})

function titleFor(item: PlanItem) {
  return item.title?.trim() || item.songName?.trim() || (item.itemType === 'song' ? 'Song to be chosen' : planItemLabel(item.itemType))
}

function show() {
  if (!dialog.value || dialog.value.open) return
  activeIndex.value = 0
  readClock()
  dialog.value.showModal()
  stopClock()
  clockTimer = window.setInterval(readClock, 1000)
  void nextTick(() => activeHeading.value?.focus())
}

function advance(index: number) {
  if (index < 0 || index >= props.items.length) return
  activeIndex.value = index
  void nextTick(() => activeHeading.value?.focus())
}

defineExpose({ show })
</script>

<template>
  <dialog ref="dialog" aria-labelledby="sunday-view-title" @close="stopClock"
    class="sunday-view m-auto w-full max-w-none overflow-y-auto bg-slate-50 text-slate-900 backdrop:bg-slate-950/65 sm:w-[min(92vw,48rem)] sm:rounded-2xl sm:shadow-2xl">
    <div class="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-7">
      <div class="min-w-0">
        <p class="text-xs font-bold uppercase tracking-widest text-indigo-700">{{ tr('Sunday view') }}</p>
        <h2 id="sunday-view-title" class="mt-1 break-words text-xl font-bold">{{ title }}</h2>
        <p class="mt-1 text-sm text-slate-600">{{ dateLabel }}</p>
      </div>
      <button type="button" class="app-link-btn shrink-0" @click="dialog?.close()">{{ tr('Close') }}</button>
    </div>
    <div v-if="active" class="space-y-4 p-5 sm:p-7">
      <section class="rounded-2xl border border-indigo-200 border-l-4 border-l-indigo-600 bg-white p-5 shadow-sm sm:p-6" :aria-label="tr('Current service item')">
        <p class="text-xs font-bold uppercase tracking-widest text-indigo-700">
          <template v-if="active.sectionTitle">{{ active.sectionTitle }} · </template>{{ tr('Item') }} {{ activeIndex + 1 }} {{ tr('of') }} {{ items.length }}
        </p>
        <p v-if="active.duringItemKey" class="mt-1 text-sm font-semibold text-sky-800">{{ timingLabel(items, active) }}</p>
        <div class="mt-2 flex items-start gap-2.5">
          <ServiceItemIcon :type="active.itemType" class="mt-1 size-6 shrink-0 text-indigo-600" />
          <h3 ref="activeHeading" tabindex="-1" class="min-w-0 break-words text-2xl font-bold leading-tight outline-none sm:text-3xl">{{ titleFor(active) }}</h3>
        </div>
        <p class="mt-2 text-base text-slate-600">
          {{ [planItemLabel(active.itemType), active.scriptureReference, active.itemType === 'song' && (active.songKey || active.songDefaultKey) ? 'Key ' + (active.songKey || active.songDefaultKey) : null, active.assignedGroupName, active.personDisplayName || active.personName].filter(Boolean).join(' · ') }}
        </p>
        <dl class="mt-4 grid grid-cols-2 divide-x divide-slate-200 rounded-xl border border-slate-200 bg-slate-50">
          <div class="px-3 py-2.5 sm:px-4">
            <dt class="text-xs font-semibold text-slate-600">{{ tr('Planned time') }}</dt>
            <dd class="mt-0.5 text-xl font-bold tabular-nums">{{ starts[activeIndex] || tr('Not set') }}</dd>
          </div>
          <div class="px-3 py-2.5 sm:px-4">
            <dt class="text-xs font-semibold text-indigo-700">{{ tr('Current time') }}</dt>
            <dd class="mt-0.5 text-xl font-bold tabular-nums text-indigo-900">{{ currentTime }}</dd>
          </div>
        </dl>
        <div v-if="active.leaderCue?.trim()" class="mt-4 rounded-lg bg-indigo-50 px-4 py-3">
          <p class="text-xs font-bold uppercase tracking-wide text-indigo-800">{{ tr('Leader cue') }}</p>
          <p class="mt-1 whitespace-pre-wrap break-words text-base text-indigo-950">{{ active.leaderCue }}</p>
        </div>
        <p v-if="active.notes?.trim()" class="mt-3 whitespace-pre-wrap break-words text-sm text-slate-700">{{ active.notes }}</p>
      </section>
      <section v-if="following" class="rounded-xl border border-slate-200 bg-white px-4 py-3" :aria-label="tr('Next service item')">
        <p class="text-xs font-bold uppercase tracking-widest text-slate-600">{{ active.timingKey && following.duringItemKey === active.timingKey ? tr('During this item') : tr('Up next') }}<template v-if="starts[activeIndex + 1]"> · {{ starts[activeIndex + 1] }}</template></p>
        <p class="mt-1 break-words text-lg font-semibold">{{ titleFor(following) }}</p>
      </section>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" class="app-link-btn justify-center disabled:opacity-40" :disabled="activeIndex === 0" @click="advance(activeIndex - 1)">{{ tr('← Previous') }}</button>
        <button type="button" class="min-h-11 rounded-lg bg-indigo-700 px-3 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-40"
          :disabled="activeIndex === items.length - 1" @click="advance(activeIndex + 1)">{{ tr('Next item →') }}</button>
      </div>
      <details class="rounded-xl border border-slate-200 bg-white px-4 py-3">
        <summary class="cursor-pointer text-sm font-semibold text-slate-700">{{ tr('Full running order') }}</summary>
        <ol class="mt-2 divide-y divide-slate-100">
          <li v-for="(item, index) in items" :key="index">
            <p v-if="sectionStarts(items, index)" class="mt-1 rounded bg-sky-50 px-2 py-1 text-xs font-semibold text-sky-900">{{ item.sectionTitle }}</p>
            <button type="button" class="flex w-full items-start gap-2 px-1 py-2 text-left text-sm" :aria-current="activeIndex === index ? 'step' : undefined"
              :class="activeIndex === index ? 'font-bold text-indigo-800' : 'text-slate-700'" @click="advance(index)">
              <span class="shrink-0 tabular-nums">{{ item.duringItemKey ? '↳' : starts[index] || index + 1 }}</span><span class="min-w-0 break-words">{{ titleFor(item) }}<small v-if="item.duringItemKey" class="block text-sky-800">{{ timingLabel(items, item) }}</small></span>
            </button>
          </li>
        </ol>
      </details>
    </div>
  </dialog>
</template>

<style scoped>
.sunday-view { height: 100dvh; max-height: 100dvh; }
@media (min-width: 640px) {
  .sunday-view { height: auto; max-height: 90dvh; }
}
</style>
