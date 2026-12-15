<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'
import { calendarDate, calendarDays, calendarIso, changeCalendarMonth, parseCalendarDate } from './datePickerCalendar'

defineOptions({ inheritAttrs: false })
const model = defineModel<string | null>()
const props = defineProps<{ disabled?: boolean; readonly?: boolean; min?: string; max?: string; wrapperClass?: string }>()
const trigger = ref<HTMLButtonElement>()
const panel = ref<HTMLElement>()
const open = ref(false)
const active = ref(new Date())
const position = ref<Record<string, string>>({})
const today = ref(calendarIso(new Date()))
const monthLabel = new Intl.DateTimeFormat('en-ZA', { month: 'long', year: 'numeric' })
const shortMonth = new Intl.DateTimeFormat('en-ZA', { month: 'long' })
const dayLabel = new Intl.DateTimeFormat('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const months = Array.from({ length: 12 }, (_, month) => shortMonth.format(calendarDate(2000, month, 1)))
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const id = useId()
const nativePopover = typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function'
const eraMin = computed(() => parseCalendarDate(props.min) ?? calendarDate(1, 0, 1))
const eraMax = computed(() => parseCalendarDate(props.max) ?? calendarDate(9999, 11, 31))
const validRange = computed(() => eraMin.value <= eraMax.value)
const year = computed(() => active.value.getFullYear())
const month = computed(() => active.value.getMonth())
const activeIso = computed(() => calendarIso(active.value))
const rows = computed(() => {
  const flat = calendarDays(active.value)
  return Array.from({ length: 6 }, (_, index) => flat.slice(index * 7, index * 7 + 7))
})

const years = computed(() => {
  const now = new Date().getFullYear()
  const low = Math.max(eraMin.value.getFullYear(), Math.min(now - 130, year.value - 10, eraMax.value.getFullYear() - 10))
  const high = Math.min(eraMax.value.getFullYear(), Math.max(now + 20, year.value + 10, eraMin.value.getFullYear() + 10))
  return Array.from({ length: Math.max(0, high - low + 1) }, (_, index) => low + index)
})
const allowed = (date: Date) => validRange.value && date >= eraMin.value && date <= eraMax.value
const monthAllowed = (y: number, m: number) => calendarDate(y, m + 1, 0) >= eraMin.value && calendarDate(y, m, 1) <= eraMax.value
const clamp = (date: Date) => date < eraMin.value ? eraMin.value : date > eraMax.value ? eraMax.value : date

function placePanel() {
  if (!panel.value || !trigger.value) return
  const box = (trigger.value.parentElement ?? trigger.value).getBoundingClientRect()
  const view = window.visualViewport
  const viewWidth = view?.width ?? window.innerWidth
  const viewHeight = view?.height ?? window.innerHeight
  const leftEdge = view?.offsetLeft ?? 0
  const topEdge = view?.offsetTop ?? 0
  const width = Math.min(328, viewWidth - 20)
  const height = Math.min(panel.value.scrollHeight, viewHeight - 20)
  const left = viewWidth <= 520 ? leftEdge + (viewWidth - width) / 2
    : Math.max(leftEdge + 10, Math.min(box.left, leftEdge + viewWidth - width - 10))
  const top = box.bottom + 8 + height <= topEdge + viewHeight - 10 ? Math.max(box.bottom + 8, topEdge + 10)
    : Math.max(topEdge + 10, Math.min(box.top - height - 8, topEdge + viewHeight - height - 10))
  position.value = { top: top + 'px', left: left + 'px', width: width + 'px', maxHeight: viewHeight - 20 + 'px' }
}

function focusDay() {
  void nextTick(() => panel.value?.querySelector<HTMLElement>('[data-current-day]')?.focus({ preventScroll: true }))
}

function close(returnFocus = false) {
  if (!open.value) return
  if (typeof panel.value?.hidePopover === 'function') panel.value.hidePopover()
  open.value = false
  unlisten()
  if (returnFocus) void nextTick(() => trigger.value?.focus({ preventScroll: true }))
}

function outside(event: PointerEvent) {
  const path = event.composedPath()
  if ((!panel.value || !path.includes(panel.value)) && (!trigger.value || !path.includes(trigger.value))) close()
}
function leaving(event: FocusEvent) {
  if (!panel.value?.contains(event.target as Node) && event.target !== trigger.value) close()
}
function unlisten() {
  document.removeEventListener('pointerdown', outside, true)
  document.removeEventListener('focusin', leaving)
  window.removeEventListener('resize', placePanel)
  window.removeEventListener('scroll', placePanel, true)
  window.visualViewport?.removeEventListener('resize', placePanel)
  window.visualViewport?.removeEventListener('scroll', placePanel)
}

// On touch, the whole field opens Flocki’s popup rather than the OS picker.
function touchDown(event: PointerEvent) {
  if (event.pointerType === 'touch' && !props.disabled && !props.readonly) {
    event.preventDefault()
    if (!open.value) void toggle()
  }
}
function fieldClick(event: MouseEvent) {
  const pointer = event as PointerEvent
  if ((pointer.pointerType === 'touch' || (event.detail > 0 && window.matchMedia('(pointer: coarse)').matches)) &&
    !props.disabled && !props.readonly) {
    event.preventDefault()
    if (!open.value) void toggle()
  }
}

async function toggle() {
  if (open.value) { close(true); return }
  if (props.disabled || props.readonly || !validRange.value) return
  const now = new Date()
  today.value = calendarIso(now)
  active.value = clamp(parseCalendarDate(model.value) ?? parseCalendarDate(today.value)!)
  position.value = {}
  open.value = true
  await nextTick()
  if (!panel.value) return
  if (typeof panel.value.showPopover === 'function') panel.value.showPopover()
  placePanel()
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('focusin', leaving)
  window.addEventListener('resize', placePanel)
  window.addEventListener('scroll', placePanel, true)
  window.visualViewport?.addEventListener('resize', placePanel)
  window.visualViewport?.addEventListener('scroll', placePanel)
  focusDay()
}

function changeMonth(y: number, m: number, focus = false) {
  if (!validRange.value) return
  active.value = clamp(changeCalendarMonth(active.value, y, m))
  if (focus) focusDay()
}

function choose(date: Date) {
  if (!allowed(date)) return
  model.value = calendarIso(date)
  close(true)
}

function calendarKeys(event: KeyboardEvent) {
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
  if (offset !== undefined || event.key === 'Home' || event.key === 'End') {
    const weekday = (active.value.getDay() + 6) % 7
    const delta = offset ?? (event.key === 'Home' ? -weekday : 6 - weekday)
    active.value = clamp(calendarDate(year.value, month.value, active.value.getDate() + delta))
    focusDay()
  } else if (event.key === 'PageUp' || event.key === 'PageDown') {
    const step = event.key === 'PageUp' ? -1 : 1
    changeMonth(year.value + (event.shiftKey ? step : 0), month.value + (event.shiftKey ? 0 : step), true)
  } else {
    return
  }
  event.preventDefault()
  event.stopPropagation()
}

watch([() => props.disabled, () => props.readonly, validRange], ([disabled, readonly, valid]) => {
  if (disabled || readonly || !valid) close()
})
watch([eraMin, eraMax], () => { if (open.value) active.value = clamp(active.value) })
onBeforeUnmount(unlisten)
</script>

<template>
  <div class="relative min-w-0" :class="wrapperClass">
    <input
      v-bind="$attrs" type="date" class="app-field flocki-date-field !pr-13"
      :value="model ?? ''" :min="min" :max="max" :disabled="disabled" :readonly="readonly"
      @input="model = ($event.target as HTMLInputElement).value" @pointerdown="touchDown" @click="fieldClick"
    />
    <button
      ref="trigger" type="button" aria-label="Open calendar" aria-haspopup="dialog"
      :aria-expanded="open" :aria-controls="open ? id : undefined" :disabled="disabled || readonly || !validRange"
      class="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-sky-700 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-700 disabled:cursor-not-allowed disabled:text-slate-400 group"
      @click.stop="toggle" @keydown.esc.stop.prevent="close(true)"
    >
      <span class="grid size-8 place-items-center rounded-lg bg-sky-50 transition-colors group-hover:bg-sky-100 group-disabled:bg-slate-50"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18M8 14h2m4 0h2m-8 3h2"/>
      </svg></span>
    </button>
    <section
      v-if="open" :id="id" ref="panel" :popover="nativePopover ? 'manual' : undefined" role="dialog" :aria-labelledby="id + '-heading'"
      class="fixed z-[90] m-0 overflow-auto overscroll-contain rounded-2xl border border-sky-100 bg-white p-0 text-slate-900 shadow-2xl outline-none"
      :style="{ inset: 'auto', ...position }" @keydown.esc.stop.prevent="close(true)"
    >
      <div class="border-b border-sky-100 bg-linear-to-br from-sky-50 to-white px-4 py-3">
        <div class="flex items-center justify-between">
          <h2 :id="id + '-heading'" class="text-xs font-bold tracking-wide text-sky-800 uppercase">Choose date</h2>
          <button type="button" class="grid size-8 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-700" aria-label="Close calendar" @click="close(true)">
            <span aria-hidden="true" class="text-xl leading-none">×</span>
          </button>
        </div>
        <div class="mt-1 flex items-center gap-1.5">
          <button type="button" class="grid size-8 shrink-0 place-items-center rounded-lg text-lg text-sky-800 hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-sky-700 disabled:text-slate-300" aria-label="Previous month" :disabled="!monthAllowed(year, month - 1)" @click="changeMonth(year, month - 1)">‹</button>
          <label class="min-w-0 grow">
            <span class="sr-only">Month</span>
            <select :value="month" class="w-full rounded-lg border border-sky-100 bg-white px-1.5 py-2 text-base font-semibold focus-visible:outline-2 focus-visible:outline-sky-700 sm:text-sm" @change="changeMonth(year, Number(($event.target as HTMLSelectElement).value))">
              <option v-for="(name, index) in months" :key="name" :value="index" :disabled="!monthAllowed(year, index)">{{ name }}</option>
            </select>
          </label>
          <label class="w-[4.5rem] shrink-0">
            <span class="sr-only">Year</span>
            <select :value="year" class="w-full rounded-lg border border-sky-100 bg-white px-1.5 py-2 text-base font-semibold focus-visible:outline-2 focus-visible:outline-sky-700 sm:text-sm" @change="changeMonth(Number(($event.target as HTMLSelectElement).value), month)">
              <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
            </select>
          </label>
          <button type="button" class="grid size-8 shrink-0 place-items-center rounded-lg text-lg text-sky-800 hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-sky-700 disabled:text-slate-300" aria-label="Next month" :disabled="!monthAllowed(year, month + 1)" @click="changeMonth(year, month + 1)">›</button>
        </div>
      </div>
      <table class="w-full table-fixed border-separate border-spacing-0 px-3 pt-2 text-center" role="grid" :aria-label="monthLabel.format(active)">
        <thead>
          <tr><th v-for="day in days" :key="day" scope="col" class="pb-1 text-[11px] font-semibold text-slate-500">{{ day }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in rows" :key="index">
            <td v-for="date in row" :key="calendarIso(date)" :aria-selected="calendarIso(date) === model" class="p-0.5">
              <button
                type="button" :aria-label="dayLabel.format(date)" :aria-current="calendarIso(date) === today ? 'date' : undefined"
                :disabled="!allowed(date)" :tabindex="calendarIso(date) === activeIso ? 0 : -1"
                :data-current-day="calendarIso(date) === activeIso ? '' : undefined"
                class="grid min-h-9 w-full place-items-center rounded-lg text-sm font-semibold tabular-nums transition-colors hover:bg-sky-100 focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-sky-700 disabled:!bg-transparent disabled:!text-slate-300"
                :class="calendarIso(date) === model ? 'bg-sky-700 !text-white hover:!bg-sky-800' : calendarIso(date) === today ? 'bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200' : date.getMonth() !== month ? 'text-slate-400' : 'text-slate-800'"
                @click="choose(date)" @keydown="calendarKeys"
              >{{ date.getDate() }}</button>
            </td>
          </tr>
        </tbody>
      </table>
      <div class="mt-2 flex items-center justify-between border-t border-slate-100 px-4 py-2 text-sm">
        <button v-if="model" type="button" class="rounded-lg px-2 py-1.5 font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-700" @click="model = ''; close(true)">Clear</button>
        <button type="button" class="ml-auto rounded-lg px-2 py-1.5 font-semibold text-sky-800 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-sky-700 disabled:text-slate-400" :disabled="!allowed(parseCalendarDate(today)!)" @click="choose(parseCalendarDate(today)!)">Today</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.flocki-date-field::-webkit-calendar-picker-indicator {
  display: none;
}
</style>
