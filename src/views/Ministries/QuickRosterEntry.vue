<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { computed, ref, watch } from 'vue'
import type { Duty, DutyInput, DutyOption, RosterService } from '@/api/rosters'

const props = defineProps<{
  duties?:string[]; services: RosterService[]; slots: Duty[]; people: DutyOption[]; teams: DutyOption[]
  ministryName: string; ministryType: string; start: string; saving: boolean; error: string
}>()
const emit = defineEmits<{ save: [assignments: DutyInput[]]; close: [] }>()
const serviceKey = (seriesId: number, originalDate: string) => seriesId + ':' + originalDate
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
const leading = computed(() => props.ministryType === 'service-leading')
const mode = ref<'services' | 'weekly'>(leading.value || allServices.value.length ? 'services' : 'weekly')
const corporate = computed(() => props.ministryType === 'corporate-bible-reading')
const readersOnly = computed(() => corporate.value && mode.value === 'services')
const label = ref(props.duties?.[0] ?? (leading.value ? 'Lead service' : corporate.value ? 'Corporate Scripture reading' : props.ministryType === 'preaching' ? 'Preach' : props.ministryName.slice(0, 120)))
const time = ref('')
const weekday = ref(new Date(props.start + 'T12:00:00').getDay())
const choices = ref<Record<string, string>>({})
const notes = ref<Record<string, string>>({})
const pasteText = ref('')
const pasteReport = ref('')

type Row = { key: string; date: string; title?: string; time?: string | null; service?: RosterService }
const weeklyRows = computed<Row[]>(() => {
  const first = new Date(props.start + 'T12:00:00')
  const offset = (weekday.value - first.getDay() + 7) % 7
  return Array.from({ length: 13 }, (_, week) => {
    const day = new Date(first)
    day.setDate(first.getDate() + offset + week * 7)
    const date = [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-')
    return { key: date, date }
  })
})
const serviceRows = computed<Row[]>(() => allServices.value.map(service => ({
  key: serviceKey(service.seriesId, service.originalDate), date: service.date, title: service.title, time: service.time, service,
})))
const displayed = computed(() => mode.value === 'weekly' ? weeklyRows.value : serviceRows.value.filter(
  row => !filter.value || row.service?.seriesId === filter.value,
))
const rostered = computed(() => {
  const result = new Map<string, Duty[]>()
  for (const slot of props.slots) {
    if (slot.state === 'cancelled') continue
    const key = slot.serviceSeriesId && slot.serviceOriginalDate
      ? (!corporate.value || slot.planItemKind === 'reading' ? serviceKey(slot.serviceSeriesId, slot.serviceOriginalDate) : null)
      : slot.dutyDate
    if (key) result.set(key, [...(result.get(key) ?? []), slot])
  }
  return result
})
const options = computed(() => [
  ...props.people.map(person => ({ ...person, key: 'person:' + person.id })),
  ...(leading.value || readersOnly.value ? [] : props.teams.map(team => ({ ...team, key: 'team:' + team.id }))),
])
const available = computed(() => displayed.value.filter(row => !rostered.value.has(row.key)))
const selected = computed<DutyInput[]>(() => (mode.value === 'weekly' ? weeklyRows.value : serviceRows.value).flatMap(row => {
  const option = options.value.find(option => option.key === choices.value[row.key])
  if (!option || rostered.value.has(row.key)) return []
  return [{
    label: readersOnly.value ? 'Corporate Scripture reading' : label.value.trim(),
    ...(notes.value[row.key]?.trim() ? { note: notes.value[row.key]?.trim() } : {}),
    serviceSeriesId: row.service?.seriesId ?? null, serviceOriginalDate: row.service?.originalDate ?? null,
    dutyDate: row.service ? null : row.date, startTime: row.service ? null : time.value || null,
    personId: option.key.startsWith('person:') ? option.id : null,
    groupId: option.key.startsWith('team:') ? option.id : null, planItemKind: null,
  }]
}))
const pretty = (date: string) => new Intl.DateTimeFormat(formatLocale.value, { day: 'numeric', month: 'short', weekday: 'short' }).format(new Date(date + 'T12:00:00'))
const normalize = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()
watch([mode, filter, weekday], () => { pasteReport.value = '' })
function setMode(next: typeof mode.value) {
  if (next === mode.value) return
  if (selected.value.length && !confirm(tr('Discard unsaved selections and switch schedules?'))) return
  choices.value = {}
  notes.value = {}
  mode.value = next
}
function setWeekday(event: Event) {
  const input = event.target as HTMLSelectElement
  if (selected.value.length && !confirm(tr('Discard unsaved selections and change the weekday?'))) {
    input.value = String(weekday.value)
    return
  }
  choices.value = {}
  notes.value = {}
  weekday.value = Number(input.value)
}
function pasteNames() {
  const lines = pasteText.value.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  const open = available.value
  const problems: string[] = []
  if (lines.length > open.length) {
    pasteReport.value = 'There are more pasted rows than open dates in this view. Nothing was filled.'
    return
  }
  let count = 0
  lines.forEach((line, index) => {
    const name = normalize(line)
    if (!name) return
    const matches = options.value.filter(option => normalize(option.name) === name)
    const row = open[index]
    const nameOfRow = [pretty(row.date), row.title].filter(Boolean).join(' · ')
    if (matches.length !== 1) problems.push(nameOfRow + ': ' + line.trim())
    else if (choices.value[row.key]) problems.push(nameOfRow + ': already selected')
    else { choices.value[row.key] = matches[0].key; count += 1 }
  })
  pasteReport.value = count + (count === 1 ? ' assignment filled.' : ' assignments filled.')
    + (problems.length ? ' Check manually: ' + problems.join('; ') + '.' : '')
}
defineExpose({ dirty: computed(() => !!selected.value.length) })
function close() {
  if (!selected.value.length || confirm(tr('Discard the unsaved assignments in Quick Entry?'))) emit('close')
}
</script>

<template>
  <section class="rounded-xl border border-sky-200 bg-white shadow-sm" aria-labelledby="quick-roster-title">
    <header class="rounded-t-xl border-b border-sky-100 bg-sky-50 p-4 sm:p-5">
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="text-xs font-semibold uppercase tracking-widest text-sky-800">{{ ministryName }} {{ tr('roster') }}</p>
          <h2 id="quick-roster-title" class="mt-1 text-xl font-semibold text-slate-900">{{ tr('Quick entry') }}</h2>
          <p class="mt-1 text-sm text-slate-600">{{ tr('Fill up to 13 weeks at once. Existing assignments stay as they are.') }}</p>
        </div>
        <button type="button" class="app-link-btn shrink-0" :disabled="saving" @click="close">{{ tr('Close') }}</button>
      </div>
      <div v-if="!leading && ministryType !== 'worship'" class="mt-4 flex flex-wrap gap-2" role="group" :aria-label="tr('Schedule type')">
        <button v-for="option in (['services', 'weekly'] as const)" :key="option" type="button"
          class="rounded-lg border px-3 py-1.5 text-sm font-medium disabled:opacity-50"
          :class="mode === option ? 'border-sky-300 bg-sky-100 text-sky-900' : 'border-slate-200 bg-white text-slate-700'"
          :aria-pressed="mode === option" :disabled="saving" @click="setMode(option)">
          {{ option === 'services' ? tr('Church services') : tr('Standalone weekly duties') }}
        </button>
      </div>
      <div class="mt-4 grid max-w-3xl gap-3 sm:grid-cols-3">
        <label v-if="mode === 'services'" class="block text-sm font-medium text-slate-700">
          {{ tr('Services') }}
          <select v-model.number="filter" :aria-label="tr('Service series')" class="app-field mt-1" :disabled="saving">
            <option :value="0">{{ tr('All services') }}</option>
            <option v-for="option in series" :key="option.id" :value="option.id">{{ option.title }} ({{ option.count }})</option>
          </select>
        </label>
        <label v-else class="block text-sm font-medium text-slate-700">
          {{ tr('Repeat on') }}
          <select :value="weekday" class="app-field mt-1" :disabled="saving" @change="setWeekday">
            <option v-for="(name, day) in ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']" :key="day" :value="day">{{ name }}</option>
          </select>
        </label>
        <label v-if="!leading && !readersOnly && duties?.length !== 1" class="block text-sm font-medium text-slate-700">
          {{ tr('Duty name') }}
          <select v-if="duties?.length" v-model="label" class="app-field"><option v-for="d in duties" :key="d">{{d}}</option></select><input v-else v-model="label" class="app-field mt-1" :disabled="saving" maxlength="120" required />
        </label>
        <label v-if="mode === 'weekly'" class="block text-sm font-medium text-slate-700">
          {{ tr('Time (optional)') }}
          <input v-model="time" class="app-field mt-1" :disabled="saving" type="time" />
        </label>
      </div>
    </header>

    <details v-if="available.length && options.length" class="border-b border-slate-100 px-4 py-3 sm:px-5">
      <summary class="cursor-pointer text-sm font-semibold text-sky-800">{{ tr('Paste names from a spreadsheet') }}</summary>
      <p class="mt-2 text-sm text-slate-600">{{ tr('Paste one column of') }} {{ leading || readersOnly ? tr('full names') : tr('person or team names') }}{{ tr(', starting at the first open date below. Leave a blank line to skip a date. Check the rows before saving.') }}</p>
      <textarea v-model="pasteText" class="app-field mt-2 w-full" rows="4" :aria-label="tr('Names to paste')" :disabled="saving" />
      <div class="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" class="app-link-btn" :disabled="saving || !pasteText.trim()" @click="pasteNames">{{ tr('Fill matching names') }}</button>
        <p v-if="pasteReport" class="text-sm text-slate-700" role="status">{{ pasteReport }}</p>
      </div>
    </details>

    <p v-if="error" class="border-b border-red-100 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">{{ error }}</p>
    <p v-if="!options.length" class="px-4 py-3 text-sm text-amber-900">{{ tr('Add active') }} {{ leading || readersOnly ? 'members' : tr('members or teams') }} {{ tr('to this ministry before making assignments.') }}</p>
    <p v-if="!displayed.length" class="p-4 text-sm text-slate-600">{{ tr('No active services in this date range.') }}</p>
    <ul v-else class="divide-y divide-slate-100">
      <li v-for="row in displayed" :key="row.key" class="grid gap-2 px-4 py-3 sm:grid-cols-[10rem_1fr_minmax(12rem,2fr)] sm:items-center sm:px-5">
        <div class="text-sm font-semibold text-slate-900">{{ pretty(row.date) }} <span v-if="row.time" class="ml-1 whitespace-nowrap text-xs font-normal text-slate-500">{{ row.time.slice(0,5) }}</span></div>
        <div v-if="row.title" class="text-sm text-slate-600">{{ row.title }}</div>
        <div v-if="rostered.has(row.key)" class="flex flex-wrap gap-1" :class="{ 'sm:col-span-2': !row.title }">
          <span v-for="slot in rostered.get(row.key)" :key="slot.id" class="rounded-md px-2 py-1 text-xs font-medium"
            :class="slot.state === 'draft' ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'">
            {{ slot.assigneeName }} · {{ slot.state === 'draft' ? tr('Draft') : tr('Published') }}
            <span v-if="slot.note" class="block whitespace-pre-line break-words font-normal">{{ slot.note }}</span>
          </span>
        </div>
        <div v-else class="min-w-0 space-y-2" :class="{ 'sm:col-span-2': !row.title }">
        <select :value="choices[row.key] || ''" class="app-field"
          :aria-label="tr('Assignment for ') + pretty(row.date) + (row.title ? ' ' + row.title : '')" :disabled="saving || !options.length"
          @change="choices[row.key] = ($event.target as HTMLSelectElement).value">
          <option value="">{{ leading ? tr('Choose a leader') : readersOnly ? tr('Choose a reader') : tr('Choose a person or team') }}</option>
          <optgroup v-if="people.length" :label="tr('People')">
            <option v-for="person in people" :key="person.id" :value="'person:' + person.id">{{ person.name }}</option>
          </optgroup>
          <optgroup v-if="!leading && !readersOnly && teams.length" :label="tr('Teams')">
            <option v-for="team in teams" :key="team.id" :value="'team:' + team.id">{{ team.name }}</option>
          </optgroup>
        </select>
        <label v-if="choices[row.key]" class="block text-xs font-medium text-slate-600">
          {{ readersOnly ? tr('Scripture reading / notes (optional)') : tr('Assignment note (optional)') }}
          <input v-model="notes[row.key]" maxlength="500" class="app-field mt-1 w-full"
            :aria-label="tr('Assignment note for ') + pretty(row.date) + (row.title ? ' ' + row.title : '')"
            :placeholder="readersOnly ? tr('e.g. Romans 8:1–11') : tr('e.g. Arrive early')" :disabled="saving" />
        </label>
        </div>
      </li>
    </ul>
    <footer class="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white p-4 sm:px-5">
      <p class="text-sm text-slate-600">{{ selected.length }} {{ tr('selected') }}{{ mode === 'services' && filter ? tr(' across services') : '' }} · {{ selected.length > 100 ? tr('save up to 100 at a time') : tr('not published') }}</p>
      <button type="button" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        :disabled="saving || !selected.length || selected.length > 100 || (!readersOnly && !label.trim())" @click="emit('save', selected)">{{ saving ? tr('Saving…') : tr('Save as drafts') }}</button>
    </footer>
  </section>
</template>
