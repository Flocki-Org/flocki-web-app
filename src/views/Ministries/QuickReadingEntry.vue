<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Duty, DutyOption, RosterService } from '@/api/rosters'

const props = defineProps<{ services: RosterService[]; slots: Duty[]; people: DutyOption[]; saving: boolean; error: string }>()
const emit = defineEmits<{ save: [readings: { serviceSeriesId: number; serviceOriginalDate: string; personId: number }[]]; close: [] }>()
const serviceKey = (service: RosterService) => service.seriesId + ':' + service.originalDate
const allServices = computed(() => props.services.filter(service => service.status !== 'cancelled'))
const series = computed(() => {
  const options = new Map<number, { id: number; title: string; count: number }>()
  for (const service of allServices.value) {
    const entry = options.get(service.seriesId) ?? { id: service.seriesId, title: service.title, count: 0 }
    entry.count += 1
    options.set(service.seriesId, entry)
  }
  return [...options.values()].sort((left, right) => right.count - left.count)
})
const filter = ref(series.value[0]?.id ?? 0)
const choices = ref<Record<string, number | ''>>({})
const pasteText = ref('')
const pasteReport = ref('')
const rostered = computed(() => {
  const result = new Map<string, Duty[]>()
  for (const slot of props.slots) {
    if (slot.planItemKind !== 'reading' || slot.state === 'cancelled' || !slot.serviceSeriesId) continue
    const key = slot.serviceSeriesId + ':' + slot.serviceOriginalDate
    result.set(key, [...(result.get(key) ?? []), slot])
  }
  return result
})
const displayed = computed(() => allServices.value.filter(service => !filter.value || service.seriesId === filter.value))
const available = computed(() => displayed.value.filter(service => !rostered.value.has(serviceKey(service))))
const selected = computed(() => allServices.value.flatMap(service => {
  const key = serviceKey(service)
  const personId = choices.value[key]
  return personId && !rostered.value.has(key) ? [{ serviceSeriesId: service.seriesId, serviceOriginalDate: service.originalDate, personId }] : []
}))
const pretty = (date: string) => new Intl.DateTimeFormat('en-ZA', { day: 'numeric', month: 'short', weekday: 'short' }).format(new Date(date + 'T12:00:00'))
const normalize = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()
function pasteReaders() {
  const lines = pasteText.value.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  const open = available.value
  const changes: Record<string, number> = {}
  const problems: string[] = []
  if (lines.length > open.length) {
    pasteReport.value = 'There are more pasted rows than open dates in this view. Nothing was filled.'
    return
  }
  lines.forEach((line, index) => {
    const name = normalize(line)
    if (!name) return
    const matches = props.people.filter(p => normalize(p.name) === name)
    const service = open[index]
    const key = serviceKey(service)
    if (matches.length !== 1) problems.push(pretty(service.date) + ': ' + line.trim())
    else if (choices.value[key]) problems.push(pretty(service.date) + ': reader already selected')
    else changes[key] = matches[0].id
  })
  Object.assign(choices.value, changes)
  const count = Object.keys(changes).length
  pasteReport.value = count + (count === 1 ? ' reader filled.' : ' readers filled.')
    + (problems.length ? ' Check manually: ' + problems.join('; ') + '.' : '')
}
function close() {
  if (!selected.value.length || confirm('Discard the unsaved readers in Quick entry?')) emit('close')
}
</script>

<template>
  <section class="rounded-xl border border-sky-200 bg-white shadow-sm" aria-labelledby="quick-reading-title">
    <header class="rounded-t-xl border-b border-sky-100 bg-sky-50 p-4 sm:p-5">
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-widest text-sky-800">Bible reading roster</p>
          <h2 id="quick-reading-title" class="mt-1 text-xl font-semibold text-slate-900">Quick entry</h2>
          <p class="mt-1 text-sm text-slate-600">Pick one reader per service. Existing assignments stay as they are.</p>
        </div>
        <button type="button" class="app-link-btn shrink-0" :disabled="saving" @click="close">Close</button>
      </div>
      <label class="mt-4 block max-w-xs text-sm font-medium text-slate-700">
        Services
        <select v-model.number="filter" aria-label="Service series" class="app-field mt-1" :disabled="saving">
          <option :value="0">All services</option>
          <option v-for="option in series" :key="option.id" :value="option.id">{{ option.title }} ({{ option.count }})</option>
        </select>
      </label>
    </header>

    <details v-if="available.length" class="border-b border-slate-100 px-4 py-3 sm:px-5">
      <summary class="cursor-pointer text-sm font-semibold text-sky-800">Paste names from a spreadsheet</summary>
      <p class="mt-2 text-sm text-slate-600">Paste one column of full names, starting at the first open date below. Leave a blank line to skip an open date. Check the rows before saving.</p>
      <textarea v-model="pasteText" class="app-field mt-2 w-full" rows="4" aria-label="Reader names to paste" :disabled="saving" />
      <div class="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" class="app-link-btn" :disabled="saving || !pasteText.trim()" @click="pasteReaders">Fill matching names</button>
        <p v-if="pasteReport" class="text-sm text-slate-700" role="status">{{ pasteReport }}</p>
      </div>
    </details>

    <p v-if="error" class="border-b border-red-100 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{{ error }}</p>
    <p v-if="!people.length" class="px-4 py-3 text-sm text-amber-900">Add active members to this ministry before assigning readers.</p>
    <p v-if="!displayed.length" class="p-4 text-sm text-slate-600">No services in this date range.</p>
    <ul v-else class="divide-y divide-slate-100">
      <li v-for="service in displayed" :key="serviceKey(service)" class="grid gap-2 px-4 py-3 sm:grid-cols-[10rem_1fr_minmax(12rem,2fr)] sm:items-center sm:px-5">
        <div class="text-sm font-semibold text-slate-900">{{ pretty(service.date) }} <span v-if="service.time" class="ml-1 whitespace-nowrap text-xs font-normal text-slate-500">{{ service.time.slice(0,5) }}</span></div>
        <div class="text-sm text-slate-600">{{ service.title }}</div>
        <div v-if="rostered.has(serviceKey(service))" class="flex flex-wrap gap-1">
          <span v-for="slot in rostered.get(serviceKey(service))" :key="slot.id" class="rounded-md px-2 py-1 text-xs font-medium"
            :class="slot.state === 'draft' ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'">
            {{ slot.assigneeName }} · {{ slot.state === 'draft' ? 'Draft' : 'Published' }}
          </span>
        </div>
        <select v-else v-model.number="choices[serviceKey(service)]" class="app-field" :aria-label="'Reader for ' + pretty(service.date) + ' ' + service.title" :disabled="saving || !people.length">
          <option value="">Choose a reader</option>
          <option v-for="person in people" :key="person.id" :value="person.id">{{ person.name }}</option>
        </select>
      </li>
    </ul>
    <footer class="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white p-4 sm:px-5">
      <p class="text-sm text-slate-600">{{ selected.length }} {{ selected.length === 1 ? 'reader' : 'readers' }} selected · not published</p>
      <button type="button" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        :disabled="saving || !selected.length" @click="emit('save', selected)">{{ saving ? 'Saving…' : 'Save as drafts' }}</button>
    </footer>
  </section>
</template>
