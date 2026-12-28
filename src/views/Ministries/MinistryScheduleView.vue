<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import './ministryDirectory.css'
import TeamLineups from "./TeamLineups.vue"
import DatePickerField from '@/components/Forms/DatePickerField.vue'
import { computed, nextTick, ref, watch, getCurrentInstance, onBeforeUnmount, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import RosterStatus from './RosterStatus.vue'
import QuickRosterEntry from './QuickRosterEntry.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import { rostersApi, type Duty, type DutyInput, type Roster, type RosterService } from '@/api/rosters'
import { eventsApi, type Plan } from '@/api/events'

const props = defineProps<{ ministryId?: number; bibleReading?: boolean }>()
const route = useRoute()
const id = computed(() => String(props.ministryId ?? route.params.id))
const dateString = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
const shift = (iso: string, days: number) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + days); return dateString(d) }
const dateLabel = (iso: string) => new Intl.DateTimeFormat(formatLocale.value, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso + 'T12:00:00'))
const rosterQuery = ref('')
const rosterFilter = ref('all')
const retry = ref(0)
const start = ref(typeof route.query?.start === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(route.query.start) ? route.query.start : dateString(new Date()))
const end = computed(() => shift(start.value, 90))
const services = ref<Roster | null>(null)
const leaderReviews = ref<Record<string, Plan>>({})
const confirmingLeader = ref<string | null>(null)
const busy = ref(false)
const saving = ref(false)
const error = ref('')
const notice = ref('')
const draft = ref<DutyInput | null>(null)
const chosen = ref('')
const editing = ref<Duty | null>(null)
const quick = ref(false)
const warnings = ref<string[]>([])
const selectedEvent = (e:RosterService) => String(e.seriesId)===route.query?.series && e.originalDate===route.query?.day
const scheduledDates = computed(()=> (services.value?.services || []).filter(e=>!e.notRequired))
const omitted = computed(()=> (services.value?.services || []).filter(e=>e.notRequired))
const hasSetup = computed(()=>!!services.value?.settings && !['service-leading','preaching','corporate-bible-reading'].includes(services.value.ministryType))
async function restoreDate(date:RosterService) {
  if(saving.value || !services.value?.canEdit) return
  saving.value=true
  try{
    await rostersApi.participate(id.value,date)
    date.notRequired=false
    notice.value=date.title+' · '+dateLabel(date.date)+' is back on the schedule.'
  } catch(e){error.value=detail(e,'Could not restore this date. Please retry.')}
  finally{saving.value=false}
}
const tab = ref<'schedule' | 'setup'>(route.query?.setup === '1' ? 'setup' : 'schedule')
const rosterableTeams = computed(() => services.value?.teams.filter(t => t.rosterable !== false) ?? [])
const lineup = ref<InstanceType<typeof TeamLineups>>()
const entry = ref<InstanceType<typeof QuickRosterEntry>>()
let original = ''
const dirty = () => lineup.value?.dirty || entry.value?.dirty ||
  (!!draft.value && original !== JSON.stringify([chosen.value,draft.value]))
function canLeave() {
  if(saving.value || lineup.value?.busy) return false
  return !dirty() || window.confirm(tr('Discard your unsaved roster changes?'))
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (dirty()) {
    event.preventDefault()
    event.returnValue = true
  }
}
const router = getCurrentInstance()?.proxy?.$router
let unregister: (()=>void) | undefined
onMounted(()=>{
  unregister=router?.beforeEach(()=>canLeave())
  window.addEventListener('beforeunload',beforeUnload)
})
onBeforeUnmount(()=>{
  unregister?.()
  window.removeEventListener('beforeunload',beforeUnload)
})
function changeDate(value:string|null|undefined) {
  if (value && value!==start.value && canLeave()) start.value=value
}
function switchTab(next: 'schedule' | 'setup') {
  if (next===tab.value || !canLeave()) return
  warnings.value=[]
  notice.value=''
  tab.value = next
  draft.value = null
  quick.value = false
  error.value = ''
}
const dutyEditor = ref<HTMLFormElement | null>(null)
let sequence = 0
watch([id, start, retry], async () => {
  rosterQuery.value = ''
  rosterFilter.value = 'all'
  if (!start.value) return
  warnings.value=[]
  notice.value=''
  const request = ++sequence
  busy.value = true
  error.value = ''
  draft.value = null
  quick.value = false
  try {
    const data = await rostersApi.load(id.value, start.value, end.value)
    if (request === sequence) {
      services.value = data
      if (!data.canEdit || !hasSetup.value) tab.value = 'schedule'
      await loadLeaderReviews(data, request)
    }
  }
  catch { if (request === sequence) { services.value = null; leaderReviews.value = {}; error.value = tr('Could not load the roster.') } }
  finally { if (request === sequence) busy.value = false }
}, { immediate: true })

const slots = computed(() => services.value?.slots.filter(s => s.state !== 'cancelled') ?? [])
const pending = computed(() => slots.value.filter(s => s.state === 'draft'))
const selectedDrafts = ref<number[]>([])
watch(pending, rows => {
  selectedDrafts.value = rows.length === 1 ? [rows[0].id] : []
}, { immediate: true })
const drafts = computed(() => pending.value.filter(row => selectedDrafts.value.includes(row.id)))
function dutyDay(row: Duty) {
  return row.dutyDate || scheduledDates.value.find(e => forService(e).some(s => s.id === row.id))?.date || row.serviceOriginalDate
}
const leading = computed(() => services.value?.ministryType === 'service-leading')
const serviceKey = (service: RosterService) => service.seriesId + ':' + service.originalDate
async function loadLeaderReviews(data: Roster, request: number) {
  if (data.ministryType !== 'service-leading') {
    leaderReviews.value = {}
    return
  }
  const entries = await Promise.all(data.services.filter(service => !service.notRequired).map(async service => {
    try { return [serviceKey(service), await eventsApi.plan(service.seriesId, service.originalDate)] as const }
    catch { return null }
  }))
  if (request !== sequence) return
  leaderReviews.value = Object.fromEntries(entries.filter((entry): entry is readonly [string, Plan] =>
    !!entry && !!entry[1].leaderReview))
}
async function confirmLeader(service: RosterService) {
  const key = serviceKey(service)
  const plan = leaderReviews.value[key]
  if (!plan?.serviceLeader?.id || confirmingLeader.value) return
  confirmingLeader.value = key
  error.value = ''
  try {
    await eventsApi.confirmServiceLeader(service.seriesId, service.originalDate, plan.serviceLeader.id, plan.leaderSlotId)
    const latest = await eventsApi.plan(service.seriesId, service.originalDate)
    if (latest.leaderReview) leaderReviews.value = { ...leaderReviews.value, [key]: latest }
    else {
      const next = { ...leaderReviews.value }
      delete next[key]
      leaderReviews.value = next
    }
    notice.value = tr('Leader change confirmed.')
  } catch (e) { error.value = detail(e, 'Could not confirm the leader change. Refresh the roster and try again.') }
  finally { confirmingLeader.value = null }
}
const readingMinistry = computed(() => services.value?.ministryType === 'corporate-bible-reading')
const positioned = computed(() => services.value?.ministryType === 'worship' && !!services.value.settings && !!(services.value.teams.length || services.value.lineups?.length))
const duties = computed(() => {
  const type = services.value?.ministryType
  if (type === 'worship') return ['Worship Team']
  if (type === 'service-leading') return ['Lead service']
  if (type === 'preaching') return ['Preach']
  if (type === 'corporate-bible-reading') return ['Corporate Scripture reading']
  return services.value?.settings?.duties || []
})
const forService = (service: RosterService) => slots.value.filter(s => s.serviceSeriesId === service.seriesId && s.serviceOriginalDate === service.originalDate)
const standalone = computed(() => slots.value.filter(s => s.dutyDate).sort((a, b) => a.dutyDate!.localeCompare(b.dutyDate!)))
const open = (service?: RosterService, slot?: Duty) => {
  warnings.value=[]
  if (!canLeave()) return
  editing.value = slot || null
  chosen.value = slot ? (slot.personId ? 'person:' + slot.personId : 'team:' + slot.groupId) : ''
  draft.value = slot ? { ...slot } : {
    label: duties.value[0] || '', note: null,
    dutyDate: service ? null : start.value, serviceSeriesId: service?.seriesId ?? null,
    serviceOriginalDate: service?.originalDate ?? null, startTime: null, personId: null, groupId: null,
    planItemKind: service && readingMinistry.value ? 'reading' : null,
  }
  error.value = ''
  original=JSON.stringify([chosen.value,draft.value])
  void nextTick(() => dutyEditor.value?.querySelector('input')?.focus())
}
const noteOnly = computed(() => {
  const row = editing.value, value = draft.value
  if (!row || row.state !== 'published' || !value || (value.note?.trim() || null) === (row.note || null)) return false
  const assignee = row.personId ? 'person:' + row.personId : 'team:' + row.groupId
  const keys = ['label', 'serviceSeriesId', 'serviceOriginalDate', 'dutyDate', 'startTime', 'planItemKind'] as const
  return chosen.value === assignee && keys.every(key => (value[key] ?? null) === (row[key] ?? null))
})
const detail = (e: unknown, fallback: string) => {
  const value = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof value === 'string' ? value : fallback
}
const update = (row: Duty) => {
  if (services.value) services.value.slots = [...services.value.slots.filter(other => other.id !== row.id), row]
}
async function save() {
  if (!draft.value || !services.value || saving.value) return
  const [kind, picked] = chosen.value.split(':')
  const payload = { ...draft.value, personId: kind === 'person' ? Number(picked) : null, groupId: kind === 'team' ? Number(picked) : null,
    planItemKind: kind === 'person' ? draft.value.planItemKind : null }
  saving.value = true
  error.value = ''
  try {
    const saved = editing.value ? await rostersApi.edit(id.value, editing.value, payload) : await rostersApi.create(id.value, payload)
    update(saved)
    draft.value = null
    notice.value = saved.state === 'published' ? tr('Assignment note saved.') : tr('Draft assignment saved.')
  } catch (e) { error.value = detail(e, 'Could not save the assignment.') }
  finally { saving.value = false }
}
async function saveQuick(rows: DutyInput[]) {
  if (saving.value || !services.value?.canEdit) return
  const activeRequest = sequence
  saving.value = true
  error.value = ''
  try {
    const assignments = await rostersApi.quickAssignments(id.value, rows)
    if (sequence !== activeRequest) return
    assignments.forEach(update)
    notice.value = assignments.length + (assignments.length === 1 ? ' draft assignment saved.' : ' draft assignments saved.')
    quick.value = false
  } catch (e) {
    if (sequence === activeRequest) error.value = detail(e, 'Could not save the assignments. Your choices are still here.')
  }
  finally { saving.value = false }
}
async function reviewPublication() {
  if (saving.value || !drafts.value.length || warnings.value.length) return
  saving.value=true
  notice.value=error.value=''
  try {
    const checks=await rostersApi.review(id.value, drafts.value)
    const name=(id:number)=>services.value?.people.find(p=>p.id===id)?.name || 'A member'
    warnings.value=checks.flatMap(check=>{
      const row=drafts.value.find(d=>d.id===check.id)
      if(!row) return []
      const when = dutyDay(row)
      const prefix=(when ? dateLabel(when)+' · ':'') + row.label+' · '
      return [
        ...(check.empty?[prefix+'This group has no active members.']:[]),
        ...check.absent.map(pid=>prefix+name(pid)+' is unavailable. External invitations are paused while they’re away.'),
        ...check.busy.map(pid=>prefix+name(pid)+' has an overlapping duty.')
      ]
    })
  } catch {
    warnings.value=['Could not check availability. You can still publish or go back to retry.']
  } finally {saving.value=false}
  if(!warnings.value.length) await publish()
}
async function publish() {
  if (!drafts.value.length || saving.value) return
  saving.value = true
  error.value = ''
  try {
    const result = await rostersApi.publish(id.value, drafts.value)
    if (leading.value && services.value) {
      services.value.slots = services.value.slots.filter(slot => !result.some(next =>
        slot.serviceSeriesId === next.serviceSeriesId && slot.serviceOriginalDate === next.serviceOriginalDate))
    }
    warnings.value=[]
    result.forEach(update)
    notice.value = result.length === 1 ? tr('One assignment published.') : tr('{n} assignments published.', { n: result.length })
    if (leading.value && services.value) await loadLeaderReviews(services.value, sequence)
  } catch (e) { error.value = detail(e, 'Could not publish the roster.') }
  finally { saving.value = false }
}
async function cancel(slot: Duty) {
  if (saving.value || !confirm(tr('Cancel this assignment?'))) return
  warnings.value=[]
  saving.value = true
  try { update(await rostersApi.cancel(id.value, slot)); draft.value = null; notice.value = tr('Assignment cancelled.') }
  catch (e) { error.value = detail(e, 'Could not cancel the assignment.') }
  finally { saving.value = false }
}
function declined(slot: Duty) {
  return !slot.replyHidden && (slot.response === 'declined' || slot.teamReplies?.some(reply => reply.response === 'declined'))
}
const serviceRows = computed(() => scheduledDates.value.filter(e => !positioned.value || forService(e).length))
const visibleDates = computed(() => {
  const term = rosterQuery.value.trim().toLocaleLowerCase()
  return serviceRows.value.filter(date => {
    const assignments = forService(date)
    if (rosterFilter.value === 'empty' && (assignments.length || date.status === 'cancelled')) return false
    if (rosterFilter.value === 'draft' && !assignments.some(a => a.state === 'draft')) return false
    if (rosterFilter.value === 'cover' && (date.status === 'cancelled' || !assignments.some(declined))) return false
    return [date.title, dateLabel(date.date), ...assignments.flatMap(a => [a.label, a.assigneeName])]
      .some(label => label?.toLocaleLowerCase().includes(term))
  })
})
</script>

<template>
  <div class="app-page">
  <div class="roster-directory app-page-section space-y-4">
    <header class="space-y-3">
      <RouterLink v-if="!bibleReading" class="text-sm font-medium text-sky-700" :to="{ name: 'ministry-rosters' }">{{ tr('‹ All rosters') }}</RouterLink>
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-slate-900">{{ bibleReading ? tr('Bible Reading') : services?.ministryName || tr('Ministry') }} <span class="text-slate-500">{{ tr('roster') }}</span></h1>
          <p v-if="tab === 'setup'" class="mt-1 text-sm text-slate-600">{{ tr('Changes to defaults leave scheduled dates untouched.') }}</p>
        </div>
        <div v-if="services?.canEdit && tab === 'schedule' && !quick && !positioned" class="flex flex-wrap gap-2">
        <button class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" type="button" :disabled="busy || saving || !start"
          @click="if(canLeave()){ warnings=[]; quick = true; draft = null; error = '' }">{{ readingMinistry ? tr('Quick entry readings') : tr('Quick entry') }}</button>
        <button v-if="!leading && services.ministryType !== 'worship'" class="app-link-btn inline-flex gap-2" type="button" :disabled="busy || saving" @click="open()">
          <span aria-hidden="true">+</span> {{ tr('Standalone duty') }}
        </button>
        </div>
      </div>
    </header>

    <nav v-if="services?.canEdit && hasSetup" :aria-label="tr('Roster sections')" class="flex gap-1 border-b border-slate-200">
      <button type="button" class="px-4 py-3 text-sm font-semibold border-b-2" :class="tab === 'schedule' ? 'border-sky-700 text-sky-800' : 'border-transparent text-slate-600'" :aria-current="tab === 'schedule' ? 'page' : undefined" @click="switchTab('schedule')">{{ tr('Schedule') }}</button>
      <button type="button" class="px-4 py-3 text-sm font-semibold border-b-2" :class="tab === 'setup' ? 'border-sky-700 text-sky-800' : 'border-transparent text-slate-600'" :aria-current="tab === 'setup' ? 'page' : undefined" @click="switchTab('setup')">{{ tr('Teams \x26 duties') }}</button>
    </nav>
    <p v-if="tab === 'schedule' && leading && services?.canEdit" class="rounded-lg bg-sky-50 p-3 text-sm text-sky-900">{{ tr('Choose one leader per service. A draft replacement leaves the published leader in place until you publish.') }}</p>
    <div v-if="tab === 'schedule' && !quick && !lineup?.selected" class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <div class="roster-window">
        <button type="button" class="app-link-btn" :aria-label="tr('Previous 13 weeks')" @click="changeDate(shift(start, -91))"><span aria-hidden="true">‹</span></button>
        <DatePickerField :model-value="start" @update:model-value="changeDate" :aria-label="tr('Start of roster window')" required />
        <button type="button" class="app-link-btn" :aria-label="tr('Next 13 weeks')" @click="changeDate(shift(start, 91))"><span aria-hidden="true">›</span></button>
        <span v-if="start" class="text-sm text-slate-600">{{ tr('through') }} {{ dateLabel(end) }}</span>
        <button type="button" class="app-link-btn" :disabled="busy || saving || start === dateString(new Date())" @click="changeDate(dateString(new Date()))">{{ tr('Today') }}</button>
      </div>
      <fieldset v-if="services?.canEdit && pending.length && !warnings.length && !draft" class="w-full min-w-0 space-y-2 border-t border-slate-100 pt-2 text-sm" :disabled="saving || busy">
        <legend class="font-semibold">{{ tr('Ready to publish ·') }} {{ drafts.length }} {{ tr('of') }} {{ pending.length }} {{ tr('selected') }}</legend>
        <button v-if="pending.length > 1" type="button" class="text-sky-800 underline"
          @click="selectedDrafts = drafts.length === pending.length ? [] : pending.map(row => row.id)">
          {{ drafts.length === pending.length ? tr('Clear selection') : tr('Select all drafts in this window') }}
        </button>
        <div class="grid max-h-44 gap-x-4 overflow-auto md:grid-cols-2">
          <label v-for="row in pending" :key="row.id" class="flex items-center gap-3 py-2">
            <input v-model="selectedDrafts" type="checkbox" :value="row.id" />
            {{ dutyDay(row) ? dateLabel(dutyDay(row)!) : tr('Undated') }} · {{ row.label }} · {{ row.assigneeName }}
          </label>
        </div>
      </fieldset>
      <button v-if="services?.canEdit && drafts.length && !warnings.length && !draft" type="button" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
        :disabled="!drafts.length || saving || busy" @click="reviewPublication">{{ tr('Publish') }} {{ drafts.length || '' }} {{ drafts.length === 1 ? 'assignment' : 'assignments' }}</button>
    </div>
    <section v-if="warnings.length && !quick && !draft" class="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
      <h2 class="font-semibold">{{ tr('Check before publishing') }}</h2>
      <ul class="list-disc space-y-1 pl-5"><li v-for="(warning,i) in warnings" :key="i">{{warning}}</li></ul>
      <div class="flex flex-wrap gap-2">
        <button class="app-link-btn" :disabled="saving" @click="warnings=[]; reviewPublication()">{{ tr('Check again and publish') }}</button>
        <button class="app-link-btn" :disabled="saving" @click="warnings=[]">{{ tr('Go back') }}</button>
        <button class="rounded-lg bg-sky-700 px-4 py-2 font-semibold text-white" :disabled="saving" @click="publish">{{ tr('Publish anyway') }}</button>
      </div>
    </section>
    <details v-if="tab==='schedule' && !quick && !draft && !lineup?.selected && omitted.length" class="rounded-lg border bg-white p-3 text-sm">
      <summary class="cursor-pointer font-semibold">{{ tr('Not needed on') }} {{omitted.length}} {{omitted.length===1?'date':'dates'}}</summary>
      <div v-for="date in omitted" :key="date.seriesId+date.originalDate" class="mt-2 flex flex-wrap items-center justify-between gap-2">
        {{ date.title }} · {{ dateLabel(date.date) }}
        <button v-if="services?.canEdit" class="app-link-btn" :disabled="saving" @click="restoreDate(date)">{{ tr('Restore date') }}</button>
      </div>
    </details>
    <p v-if="notice" class="text-sm text-emerald-700" role="status">{{ notice }}</p>
    <p v-if="error && !quick" class="rounded-lg bg-red-50 p-3 text-sm text-red-800" role="alert">{{ error }} <button v-if="!services && !busy" class="app-link-btn" @click="retry++">{{ tr('Retry') }}</button></p>

    <TeamLineups ref="lineup" v-if="!busy && services?.canEdit && hasSetup && !quick && !draft" :focus-series="Number(route.query?.series)" :focus-day="String(route.query?.day || '')" :key="id+start+tab" :open-setup="tab==='setup'" :tabbed="true" @schedule="switchTab('schedule')" @setup="switchTab('setup')" :roster="services" :ministry="id" @saved="services=$event" />
    <QuickRosterEntry ref="entry" v-if="tab === 'schedule' && quick && services"  :duties="duties" :services="scheduledDates" :slots="slots" :people="services.people" :teams="rosterableTeams" :ministry-name="services.ministryName" :ministry-type="services.ministryType" :start="start" :saving="saving" :error="error"
      @save="saveQuick" @close="quick = false; error = ''" />

    <form v-if="tab === 'schedule' && draft && !quick" ref="dutyEditor" class="space-y-3 rounded-xl border border-sky-200 bg-sky-50 p-4" @submit.prevent="save">
      <h2 class="font-semibold text-slate-900">{{ editing ? tr('Edit assignment') : draft.serviceSeriesId ? tr('Add a service duty') : tr('Add a standalone duty') }}</h2>
      <p v-if="editing?.state === 'published'" class="text-sm text-slate-700">{{ tr('Changing only the note keeps existing replies. Changing the duty or assignee may create a draft. Publish it again to apply those changes.') }}</p>
      <div class="grid gap-3 sm:grid-cols-2">
        <label v-if="duties.length > 1" class="text-sm">{{ tr('Duty') }}<select class="app-field" v-model="draft.label"><option v-for="d in duties" :key="d">{{d}}</option></select></label>
        <label v-else-if="!duties.length || (editing && !duties.includes(editing.label))" class="text-sm">{{ tr('Duty name') }}<input v-model="draft.label" class="app-field mt-1" required maxlength="120"></label>
        <label class="text-sm">{{ tr('Person or team') }}<select v-model="chosen" class="app-field mt-1" required>
          <option value="">{{ tr('Choose someone') }}</option>
          <option v-if="editing?.groupId && !rosterableTeams.some(t => t.id === editing?.groupId)" disabled :value="'team:' + editing.groupId">{{ editing.assigneeName }} {{ tr('(not rostered)') }}</option>
          <optgroup v-if="services?.people.length" :label="tr('People')"><option v-for="person in services.people" :key="person.id" :value="'person:' + person.id">{{ person.name }}</option></optgroup>
          <optgroup v-if="!leading && rosterableTeams.length" :label="tr('Teams')"><option v-for="team in rosterableTeams" :key="team.id" :value="'team:' + team.id">{{ team.name }}</option></optgroup>
        </select></label>
        <div v-if="!draft.serviceSeriesId" class="text-sm"><label for="roster-duty-date">{{ tr('Date') }}</label><DatePickerField id="roster-duty-date" v-model="draft.dutyDate" wrapper-class="mt-1" required /></div>
        <label v-if="!draft.serviceSeriesId" class="text-sm">{{ tr('Time (optional)') }}<input v-model="draft.startTime" class="app-field mt-1" type="time"></label>
        <label v-if="draft.serviceSeriesId && (readingMinistry || draft.planItemKind) && !chosen.startsWith('team:')" class="flex items-center gap-2 text-sm">
          <input type="checkbox" :checked="draft.planItemKind === 'reading'" @change="draft.planItemKind = ($event.target as HTMLInputElement).checked ? 'reading' : null">
          {{ tr('Link to a Scripture reading in the service plan') }}
        </label>
      </div>
      <label class="block text-sm font-medium text-slate-700">
        {{ readingMinistry ? tr('Scripture reading / notes (optional)') : tr('Assignment note (optional)') }}
        <textarea v-model="draft.note" rows="2" maxlength="500" class="app-field mt-1 w-full"
          :placeholder="readingMinistry ? tr('e.g. Romans 8:1–11') : tr('e.g. Arrive 15 minutes early')" />
        <span class="mt-1 block text-xs font-normal text-slate-600">{{ tr('Visible to assigned volunteers and in roster invitations. Keep personal or sensitive information out.') }}</span>
      </label>
      <div class="flex flex-wrap gap-2">
        <button type="submit" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" :disabled="saving || (chosen.startsWith('team:') && !rosterableTeams.some(t => 'team:' + t.id === chosen))">{{ noteOnly ? tr('Save note') : tr('Save draft') }}</button>
        <button type="button" class="app-link-btn" @click="canLeave() && (draft = null)">{{ tr('Close') }}</button>
        <button v-if="editing" type="button" class="ml-auto text-sm text-red-700" :disabled="saving" @click="cancel(editing)">{{ tr('Cancel assignment') }}</button>
      </div>
    </form>
    <LoadingIndicator v-if="busy" :label="tr('Loading roster…')" />
    <template v-else-if="services && tab === 'schedule' && !quick && !lineup?.selected">
      <section v-if="!positioned || slots.some(s=>s.serviceSeriesId)" class="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div class="schedule-filters">
          <h2>{{ tr('Services') }} <span>{{ visibleDates.length }} {{ tr('of') }} {{ serviceRows.length }}</span></h2>
          <input v-model="rosterQuery" type="search" :aria-label="tr('Search service assignments')" :placeholder="tr('Search services, people or duties')" class="app-field" />
          <select v-model="rosterFilter" :aria-label="tr('Filter service assignments')" class="app-field">
            <option value="all">{{ tr('All services') }}</option>
            <option v-if="!positioned" value="empty">{{ tr('Unassigned') }}</option>
            <option value="draft">{{ tr('With drafts') }}</option>
            <option value="cover">{{ tr('Declined') }}</option>
          </select>
        </div>
        <p v-if="!scheduledDates.length" class="p-4 text-sm text-slate-600">{{ tr('No services in this date range.') }}</p>
        <p v-else-if="!visibleDates.length" class="p-4 text-sm text-slate-600">{{ tr('No matching services.') }} <button class="app-link-btn" @click="rosterQuery=''; rosterFilter='all'">{{ tr('Clear filters') }}</button></p>
        <ul v-else class="divide-y divide-slate-100">
          <li v-for="service in visibleDates" :key="service.seriesId + ':' + service.originalDate" :class="{'bg-sky-50':selectedEvent(service)}" class="roster-row">
            <div class="roster-date"><strong>{{ dateLabel(service.date) }}</strong><span>{{ service.time?.slice(0,5) }}</span></div>
            <div class="min-w-0"><p class="text-sm font-medium text-slate-700">{{ service.title }} <span v-if="service.status === 'cancelled'" class="text-red-700">{{ tr('Cancelled') }}</span></p>
              <div v-if="forService(service).length" class="mt-2 grid gap-2">
                <div v-for="slot in forService(service)" :key="slot.id" class="duty-row"
                  :class="slot.state === 'draft' ? 'draft-duty' : declined(slot) ? 'declined-duty' : 'live-duty'">
                  <span class="min-w-0 break-words py-1.5 pr-2 font-medium">{{ slot.assigneeName }} · {{ slot.label }} · {{ slot.state === 'draft' ? tr('Draft') : tr('Published') }}</span>
                  <RosterStatus :slot="slot" />
                  <span v-if="slot.note" class="basis-full whitespace-pre-line break-words pb-1.5 pr-2 text-xs">{{ slot.note }}</span>
                  <button v-if="services.canEdit" type="button"
                    class="ml-auto inline-flex min-h-9 shrink-0 items-center gap-1 px-2 font-semibold text-sky-700 hover:underline"
                    :aria-label="tr('Edit ') + slot.label + tr(' for ') + slot.assigneeName + ', ' + dateLabel(service.date)"
                    @click="open(service, slot)">
                    <svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L9 17l-4 1 1-4Z" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    {{ tr('Edit') }}
                  </button>
                </div>
              </div>
              <p v-else-if="service.status !== 'cancelled'" class="mt-1 text-sm text-amber-800">{{ tr('No one rostered') }}</p>
              <div v-if="leading && leaderReviews[serviceKey(service)]" class="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                <span>{{ tr('The final plan still shows') }} {{ leaderReviews[serviceKey(service)].finalLeaderName || tr('no leader') }}{{ tr('. Review the change.') }}</span>
                <button v-if="leaderReviews[serviceKey(service)].canFinalise && !['declined', 'unavailable'].includes(leaderReviews[serviceKey(service)].leaderReply ?? '')"
                  class="app-link-btn" type="button" :disabled="saving || confirmingLeader === serviceKey(service)"
                  @click="confirmLeader(service)">{{ tr('Confirm change') }}</button>
              </div>
            </div>
            <button v-if="!positioned && services.canEdit && service.status !== 'cancelled' && (!leading || !forService(service).length)" type="button" class="app-link-btn inline-flex items-center gap-1 justify-self-start"
              @click="open(service)"><span aria-hidden="true">+</span> {{ leading ? tr('Assign leader') : tr('Add duty') }}</button>
          </li>
        </ul>
      </section>
      <section v-if="standalone.length" class="rounded-xl border border-slate-200 bg-white p-4">
        <h2 class="mb-3 font-semibold text-slate-800">{{ tr('Standalone duties') }}</h2>
        <ul class="divide-y divide-slate-100"><li v-for="slot in standalone" :key="slot.id" class="flex flex-wrap items-center gap-2 py-3 text-sm">
          <span class="font-medium">{{ dateLabel(slot.dutyDate!) }} {{ slot.startTime?.slice(0, 5) }}</span>
          <span>{{ slot.label }} · {{ slot.assigneeName }} · {{ slot.state }}</span>
          <RosterStatus :slot="slot" />
          <span v-if="slot.note" class="basis-full whitespace-pre-line break-words text-slate-600">{{ slot.note }}</span>
          <button v-if="services.canEdit" class="app-link-btn ml-auto" type="button" :aria-label="tr('Edit ') + slot.label + tr(' for ') + slot.assigneeName + ', ' + dateLabel(slot.dutyDate!)" @click="open(undefined, slot)">{{ tr('Edit') }}</button>
        </li></ul>
      </section>
    </template>
  </div>
  </div>
</template>
