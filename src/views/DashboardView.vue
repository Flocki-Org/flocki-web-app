<script setup lang="ts">
import { language, tr } from '@/i18n'
import { accessIdentity, canOpenRoute, hasAnyScope, hasPermission } from '@/accessSession'
import { sectionIcons } from '@/components/SectionIconData'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosInstance } from 'axios'
import { RouterLink } from 'vue-router'
import dayjs from 'dayjs'
import { computed, nextTick, inject, ref, watch, watchPostEffect } from 'vue'
import { eventsApi, type Occurrence, type SongUsage } from '@/api/events'
import Button from '@/components/Forms/Button.vue'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import UserProfilePopup from '@/components/people/UserProfilePopup.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import { isoDate, occurrenceRoute, planRoute, timeRange } from '@/utils/events'

import { agenda, celebrations, reorder } from './dashboardTools'
import type { Summary as TaskSummary } from './taskSummary'
import { format, type Saved, type Result } from '@/components/reports/types'

interface WidgetSetting {
  id: string
  visible: boolean
}
interface CatalogueEntry {
  id: string
  label: string
}
interface Summary {
  peopleTotal: number
  peopleNewLast30Days: number
  peopleByStatus: { status: string; count: number }[]
  peopleWithoutEmail: number
  peopleWithoutMobile: number
  peopleWithoutGroup: number
  groupsActive: number
  groupMembershipsActive: number
}

const widgetIcons = new Map<string, (typeof sectionIcons)[keyof typeof sectionIcons]>([
  ['this_week', sectionIcons.event],
  ['services_to_plan', sectionIcons.service],
  ['people_overview', sectionIcons.person],
  ['birthdays', { color: 'bg-amber-100 text-amber-800', path: 'M3 20h18v-5c0-1-.7-2-2-2H5c-1.3 0-2 1-2 2v5Zm0-3c1 0 2-1 3-1s2 1 3 1 2-1 3-1 2 1 3 1 2-1 3-1 2 1 3 1M7 13V9m5 4V9m5 4V9M7 6h.01M12 6h.01M17 6h.01' }],
  ['anniversaries', sectionIcons.ministry],
  ['recent_people', sectionIcons.person],
  ['contact_gaps', { color: 'bg-blue-100 text-blue-700', path: 'M4 5h16v14H4zM4 7l8 6 8-6' }],
  ['not_in_group', sectionIcons.group],
  ['groups_overview', sectionIcons.group],
  ['top_songs', sectionIcons.song],
])
const iconFor = (id: string) => widgetIcons.get(id) ?? sectionIcons.generic

const axios = inject<AxiosInstance>('axios')!
const error = ref('')
const loading = ref(true)
const loadFailed = ref(false)
const editing = ref(false)
const saving = ref(false)
const customised = ref(false)
const widgets = ref<WidgetSetting[]>([])
let originalLayout: WidgetSetting[] = []
function arrange() {
  before = JSON.parse(JSON.stringify(prefs.value))
  originalLayout = widgets.value.map(widget => ({ ...widget }))
  editing.value = true
}
function cancelLayout() {
  prefs.value = before
  widgets.value = originalLayout
  editing.value = false
  void runPins()
  error.value = ''
}
const catalogue = ref<CatalogueEntry[]>([])
const summary = ref<Summary | null>(null)
const weekEvents = ref<Occurrence[]>([])
const services = ref<Occurrence[]>([])
const birthdays = ref<Record<string, any>[]>([])
const anniversaries = ref<Record<string, any>[]>([])
const recentPeople = ref<Record<string, any>[]>([])
const topSongs = ref<SongUsage[]>([])

const labelFor = (id: string) => tr(catalogue.value.find((entry) => entry.id === id)?.label ?? id)
const pendingAttendance = ref<{key:string, title:string, date:string}[]>([])
const canPlan = computed(() => hasAnyScope('services.view') &&
  ['services.edit', 'services.finalise', 'services.music_edit'].some(hasAnyScope))
const canCoordinate = computed(() => Boolean(accessIdentity.value?.ledMinistryIds?.length ||
  accessIdentity.value?.rosterMinistryIds?.length || hasPermission('departments.edit')))

const shortcuts = computed(() => {
  const account = accessIdentity.value
  if (!account) return []
  const links = [{ route: 'my-tasks', title: 'My tasks', icon: sectionIcons.service }]
  if ((account.user.personId || account.person?.id) && replies.value === undefined)
    links.push({ route: 'my-assignments', title: 'My assignments', icon: sectionIcons.event })
  if (canCoordinate.value)
    links.push({ route: 'ministry-rosters', title: 'Ministry rosters', icon: sectionIcons.group })
  if (canPlan.value && states.value.services_to_plan !== 'ready')
    links.push({ route: 'services', title: 'Plan services', icon: sectionIcons.template })
  if (account.canRecordAttendance)
    links.push({ route: 'attendance', title: 'Attendance', icon: sectionIcons.person })
  return links.filter(link => link.route !== 'my-tasks' || tasks.value === undefined)
})

// The summary endpoint returns both church-wide people and group totals in one response.
const summaryIds = new Set(['people_overview', 'contact_gaps', 'not_in_group', 'groups_overview'])
function permitted(id: string) {
  if (!accessIdentity.value) return false
  if (summaryIds.has(id)) return hasPermission('dashboard.view') &&
    hasPermission('people.view') && hasPermission('groups.view')
  switch (id) {
    case 'this_week': return hasPermission('events.view') || hasAnyScope('services.view')
    case 'services_to_plan': return canPlan.value
    case 'birthdays':
    case 'anniversaries':
    case 'recent_people': return hasPermission('people.view')
    case 'top_songs': return hasPermission('song_usage.view') && hasPermission('songs.view')
    case 'attendance': return accessIdentity.value.canRecordAttendance === true
    default: return false
  }
}
const eligible = computed(() => widgets.value.filter(w => widgetIcons.has(w.id) && permitted(w.id)))
const visibleWidgets = computed(() => eligible.value.filter(w => editing.value || w.visible))
const sourceFor = (id: string) => summaryIds.has(id) ? 'summary' : id
const states = ref<Record<string, 'loading' | 'ready' | 'failed'>>({})
let revision = 0

async function fetchCard(id: string) {
  const key = sourceFor(id)
  if (!permitted(id) || states.value[key] === 'loading') return
  const request = revision
  states.value[key] = 'loading'
  const today = dayjs()
  try {
    // Commit data only while the requesting account and grants are still active.
    let apply: () => void
    switch (key) {
      case 'summary': {
        const { data } = await axios.get<Summary>('/dashboard/summary')
        apply = () => { summary.value = data }
        break
      }
      case 'this_week': {
        const start = today
        const rows = await eventsApi.occurrences({
          start: isoDate(start), end: isoDate(start.add(6, 'day')),
          servicesOnly: !hasPermission('events.view'),
        })
        apply = () => { weekEvents.value = agenda(rows, today) }
        break
      }
      case 'services_to_plan': {
        const rows = await eventsApi.upcomingServices(30)
        apply = () => { services.value = rows.filter(row => row.planState !== 'final' && row.status !== 'cancelled') }
        break
      }
      case 'birthdays':
      case 'anniversaries': {
        const { data } = await axios.get('/people/upcoming-' + key, { params: { days: 30 } })
        const target = key === 'birthdays' ? birthdays : anniversaries
        apply = () => { target.value = data }
        break
      }
      case 'recent_people': {
        const { data } = await axios.get('/people', { params: { sort: 'registered_date', direction: 'desc', page: 1, page_size: 5 } })
        apply = () => { recentPeople.value = data.items ?? [] }
        break
      }
      case 'top_songs': {
        const rows = await eventsApi.songUsage(isoDate(today.subtract(90, 'day')), isoDate(today), 5)
        apply = () => { topSongs.value = rows }
        break
      }
      case 'attendance': {
        const { data } = await axios.get('/attendance/outstanding')
        apply = () => { pendingAttendance.value = data }
        break
      }
      default: return
    }
    if (request !== revision || !permitted(id) || !states.value[key]) return
    apply()
    states.value[key] = 'ready'
  } catch {
    if (request === revision) states.value[key] = 'failed'
  }
}

function loadVisibleCards() {
  const active = new Set(visibleWidgets.value.map(widget => sourceFor(widget.id)))
  for (const key of Object.keys(states.value)) {
    if (key !== 'attendance' && !active.has(key)) delete states.value[key]
  }
  for (const widget of visibleWidgets.value) {
    if (!states.value[sourceFor(widget.id)]) void fetchCard(widget.id)
  }
}

async function load() {
  const request = ++revision
  prefs.value = readPrefs()
  expanded.value = []
  reports.value = []
  reportRows.value = {}
  unavailable.value = []
  tasks.value = replies.value = undefined
  overdue.value = declined.value = followUps.value = 0
  widgets.value = []
  catalogue.value = []
  originalLayout = []
  states.value = {}
  pendingAttendance.value = []
  summary.value = null
  birthdays.value = []
  anniversaries.value = []
  recentPeople.value = []
  topSongs.value = []
  services.value = []
  weekEvents.value = []
  error.value = ''
  editing.value = saving.value = customised.value = loadFailed.value = false
  loading.value = true
  if (!accessIdentity.value) return
  if (permitted('attendance')) void fetchCard('attendance')
  try {
    const { data } = await axios.get('/dashboard/layout')
    if (request !== revision) return
    widgets.value = data.widgets
    if (!data.customised && hasPermission('people.view')) {
      const anniversariesCard = widgets.value.find(w => w.id === 'anniversaries')
      if (anniversariesCard) anniversariesCard.visible = true
    }
    catalogue.value = data.catalogue
    customised.value = data.customised
    work()
    loadVisibleCards()
  } catch {
    if (request === revision) loadFailed.value = true
  } finally {
    if (request === revision) loading.value = false
  }
}

type Preferences = { wide: string[], folded: string[], pins: number[], alerts: number[] }
const defaults = (): Preferences => ({ wide: [], folded: [], pins: [], alerts: [] })
const prefs = ref(defaults())
let before = defaults()
const keyForUser = () => 'flocki.dashboard.v1.' + accessIdentity.value?.user.id
function readPrefs() {
  try {
    const value = JSON.parse(localStorage.getItem(keyForUser()) || 'null')
    if (value && Object.keys(defaults()).every(key => Array.isArray(value[key]))) return value as Preferences
  } catch { /* Storage may be disabled. */ }
  return defaults()
}
function remember() {
  try { localStorage.setItem(keyForUser(), JSON.stringify(prefs.value)) }
  catch { error.value = tr('Device preferences could not be saved.') }
}
function toggle(list: string[], id: string) {
  if (list.includes(id)) list.splice(list.indexOf(id), 1)
  else list.push(id)
  if (!editing.value) remember()
}
const dragging = ref<number | null>(null)
function drop(index: number) {
  if (!saving.value && dragging.value !== null)
    widgets.value = reorder(widgets.value, eligible.value, dragging.value, index)
  dragging.value = null
}
const expanded = ref<string[]>([])
const reports = ref<Saved[]>([])
const pinned = computed(() => reports.value.filter(r => prefs.value.pins.includes(r.id)))
const reportRows = ref<Record<number, Result | 'failed'>>({})

const reportLink = (id:number) => ({ name:'reports', query: { report: String(id) } })
let pinBatch = 0
async function runPins() {
  const request = revision
  const selected = pinned.value
  const batch = ++pinBatch
  reportRows.value = {}
  for (const report of selected) {
    if (request !== revision || batch !== pinBatch || editing.value) return
    try {
      const { data } = await axios.post<Result>('/reports/run', { definition: report.definition, offset:0, limit:5 })
      if (request === revision && batch === pinBatch) reportRows.value[report.id] = data
    } catch {
      if (request === revision && batch === pinBatch) reportRows.value[report.id] = 'failed'
    }
  }
}
const tasks = ref<number>()
const overdue = ref(0)
const followUps = ref(0)
const replies = ref<number>()
const declined = ref(0)
const unavailable = ref<string[]>([])
function work() {
  const request = revision
  const today = isoDate(dayjs())
  const read = <T,>(label:string, url:string, apply:(data:T)=>void, params = {}) => {
    void axios.get<T>(url, { params }).then(({ data }) => {
      if (revision === request) apply(data)
    }).catch(() => { if (revision === request) unavailable.value.push(label) })
  }
  read<TaskSummary>('tasks', '/my-tasks', data => {
    tasks.value = data.flowTasks.length + data.ministryTasks.length
    overdue.value = data.ministryTasks.filter(t => t.due && t.due < today).length
    followUps.value = data.flowTasks.filter(t => t.overdue).length
  })
  if (accessIdentity.value?.person?.id || accessIdentity.value?.user.personId)
    read<{count:number}>('replies', '/ministry-rosters/mine', data => { replies.value = data.count }, { count_only:true })
  if (canCoordinate.value)
    read<{count:number}>('cover', '/ministry-rosters/dashboard/declines', data => {
      declined.value = data.count
    }, { start:today, end:isoDate(dayjs().add(29,'day')) })
  if (hasPermission('reports.view'))
    read<Saved[]>('reports', '/reports', rows => {
      reports.value = rows.filter(r => r.available && r.definition)
      void runPins()
    })
}
const metrics = computed(() => [
  { get label() { return tr('My tasks') }, count:tasks.value, to:'/my-tasks', get hint() { return tr('Outstanding') }, icon:'services_to_plan' },
  { get label() { return tr('Upcoming events') }, count:states.value.this_week === 'ready' ? weekEvents.value.length : undefined, to:'#card-this_week', get hint() { return tr('Next 7 days') }, icon:'this_week' },
  { get label() { return tr('My roster replies') }, count:replies.value, to:'/my-assignments?pending=1', get hint() { return tr('Awaiting my reply') }, icon:'groups_overview' },
  { get label() { return tr('Services to plan') }, count:states.value.services_to_plan === 'ready' ? services.value.length : undefined, to:'#card-services_to_plan', get hint() { return tr('Next 30 days') }, icon:'services_to_plan' },
].filter(m => m.count !== undefined))
const attention = computed(() => [
  { get label() { return tr('Overdue ministry tasks') }, count:overdue.value, to:'/my-tasks' },
  { get label() { return tr('Overdue follow-ups') }, count:followUps.value, to:'/my-tasks' },
  { get label() { return tr('Duties with declines · next 30 days') }, count:declined.value, to:'/ministry-rosters' },
  { get label() { return tr('Unfinished plans') }, count:states.value.services_to_plan === 'ready' ? services.value.length : 0, to:'#card-services_to_plan' },
  ...pinned.value.filter(r => prefs.value.alerts.includes(r.id)).map(r => {
    const result = reportRows.value[r.id]
    return { label:r.title, count:result && result !== 'failed' ? result.rows.length : 0, to:reportLink(r.id), more:!!(result && result !== 'failed' && result.next_offset != null) }
  })
].filter(a => a.count > 0))
const parties = computed(() => visibleWidgets.value.filter(w => ['birthdays','anniversaries'].includes(w.id)))
const celebrationSections = computed(() => parties.value.map(({ id }) => ({
  id,
  title: id === 'birthdays' ? 'Birthdays' : 'Anniversaries',
  rows: id === 'birthdays' ? celebrations(birthdays.value, 'dateOfBirth') : celebrations(anniversaries.value, 'marriageDate'),
})))
function toggleList(id: string) {
  const index = expanded.value.indexOf(id)
  if (index < 0) expanded.value.push(id)
  else expanded.value.splice(index, 1)
}
const shown = computed(() => visibleWidgets.value.filter(w => editing.value || !parties.value.includes(w) || w === parties.value[0]))
const isParty = (id:string) => id === 'birthdays' || id === 'anniversaries'
const moreCount = (id:string) => (id === 'this_week' ? weekEvents.value.length : id === 'services_to_plan' ? services.value.length : 0) - 5
const limit = (id:string) => expanded.value.includes(id) ? Infinity : 5
const destinations:Record<string,string> = { this_week:'events', services_to_plan:'services', people_overview:'people', recent_people:'people', groups_overview:'groups', top_songs:'songs' }
const palette = ['#138477','#3978c4','#9463ba','#be8023','#597488']
const colour = (status:string, i:number) => status === 'unknown' ? '#94a3b8' : palette[i % palette.length]
function reveal(id:string) {
  if (id.startsWith('#card-')) {
    const key = id.slice(6)
    if (prefs.value.folded.includes(key)) toggle(prefs.value.folded,key)
    expanded.value = [...new Set([...expanded.value,key])]
    void nextTick(() => document.getElementById(id.slice(1))?.scrollIntoView({block:'start'}))
  }
}

watch(() => {
  const account = accessIdentity.value
  return JSON.stringify([account?.user.id, account?.user.personId, account?.superadmin,
    account?.grants, account?.canRecordAttendance, account?.ledMinistryIds, account?.rosterMinistryIds])
}, load, { immediate: true, flush: 'sync' })

const move = (index: number, direction: number) => {
  if (saving.value) return
  const neighbour = eligible.value[index + direction]
  if (!neighbour) return
  const next = [...widgets.value]
  const from = next.indexOf(eligible.value[index])
  const to = next.indexOf(neighbour)
  next[from] = neighbour
  next[to] = eligible.value[index]
  widgets.value = next
}

const saveLayout = async () => {
  if (saving.value) return
  const request = revision
  saving.value = true
  error.value = ''
  try {
    const response = await axios.put('/dashboard/layout', { widgets: widgets.value })
    if (request !== revision) return
    widgets.value = response.data.widgets
    remember()
    customised.value = true
    editing.value = false
    void runPins()
    loadVisibleCards()
  } catch {
    if (request !== revision) return
    error.value = tr('Couldn\'t save the layout.')
  } finally {
    if (request === revision) saving.value = false
  }
}

const resetLayout = async () => {
  if (saving.value) return
  const request = revision
  saving.value = true
  error.value = ''
  try {
    const response = await axios.delete('/dashboard/layout')
    if (request !== revision) return
    widgets.value = response.data.widgets
    const anniversary = widgets.value.find(w => w.id === 'anniversaries')
    if (anniversary && hasPermission('people.view')) anniversary.visible = true
    prefs.value = defaults()
    remember()
    customised.value = false
    editing.value = false
    void runPins()
    loadVisibleCards()
  } catch {
    if (request !== revision) return
    error.value = tr('Couldn\'t reset the layout.')
  } finally {
    if (request === revision) saving.value = false
  }
}

const personName = (person: Record<string, any>) =>
  [person.preferredName || person.firstName, person.lastName].filter(Boolean).join(' ')

const statusLabel = (status: string) => status === 'unknown' ? 'Uncategorised' : status.replaceAll('_', ' ')

const dashboardGrid = ref<HTMLElement>()
watchPostEffect((onCleanup) => {
  const grid = dashboardGrid.value
  const cardsVisible = shown.value.length + pinned.value.length
  if (!grid || editing.value || cardsVisible < 2 || typeof ResizeObserver === 'undefined') return

  // Keep the DOM in saved order. Grid auto-placement fills the first free column.
  const cards = Array.from(grid.children) as HTMLElement[]
  const observer = new ResizeObserver(() => {
    const styles = getComputedStyle(grid)
    const step = parseFloat(styles.getPropertyValue('--row-step'))
    if (!step) return
    const gap = parseFloat(styles.columnGap)
    const spans = cards.map(card => Math.ceil((card.getBoundingClientRect().height + gap) / step))
    cards.forEach((card, i) => card.style.setProperty('--rows', String(spans[i])))
    grid.classList.add('measured')
  })
  cards.forEach(card => observer.observe(card, { box: 'border-box' }))
  onCleanup(() => {
    observer.disconnect()
    grid.classList.remove('measured')
    cards.forEach(card => card.style.removeProperty('--rows'))
  })
})
</script>

<template>
  <Toaster :message="error" type="error" :show="Boolean(error)" @close="error = ''" />
  <div class="app-page dashboard">
    <div class="app-page-header" :class="{'dashboard-heading': !editing}">
      <div class="grow min-w-0">
        <h1>{{ tr('Dashboard') }}</h1>
        <p class="mt-1 text-sm text-gray-500">{{ dayjs().locale(language).format('dddd, D MMMM YYYY') }} <span v-if="eligible.length">· {{ customised ? tr('Your layout') : tr('Default layout') }}</span></p>
      </div>
      <Button v-if="!loading && !loadFailed && (eligible.length || hasPermission('reports.view')) && !editing" stealth @click="arrange">{{ tr('Arrange') }}</Button>
      <template v-else-if="editing">
        <Button stealth :disabled="saving" @click="resetLayout">{{ tr('Reset') }}</Button>
        <Button stealth :disabled="saving" @click="cancelLayout">{{ tr('Cancel') }}</Button>
        <Button :show-loader="saving" :disabled="saving" @click="saveLayout">{{ tr('Save layout') }}</Button>
      </template>
    </div>

    <div v-if="!editing && !loading && !loadFailed" class="app-page-section mb-4">
      <nav v-if="metrics.length" :aria-label="tr('At a glance')" class="metrics">
        <component v-for="metric in metrics" :key="metric.label" :is="metric.to.startsWith('#') ? 'button' : RouterLink"
          :to="metric.to" @click="reveal(metric.to)">
          <span class="metric-icon" :class="iconFor(metric.icon).color">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path :d="iconFor(metric.icon).path"/></svg>
          </span>
          <span><strong>{{ metric.count }}</strong> {{ metric.label }}<small>{{ metric.hint }}</small></span>
        </component>
      </nav>
      <div v-if="attention.length" class="app-panel attention mt-4">
        <strong>{{ tr('Needs attention') }}</strong>
        <component v-for="item in attention" :key="item.label + JSON.stringify(item.to)" :is="typeof item.to === 'string' && item.to.startsWith('#') ? 'button' : RouterLink"
          :to="item.to" @click="typeof item.to === 'string' && reveal(item.to)">
          <b>{{ item.count }}{{ 'more' in item && item.more ? '+' : '' }}</b><span>{{ item.label }}</span>
        </component>
      </div>
      <p v-if="unavailable.length" class="text-sm text-slate-500 mt-2">{{ tr('Unavailable for now ·') }} {{ unavailable.join(', ') }} <button class="app-link-btn" @click="load">{{ tr('Retry') }}</button></p>
    </div>
    <div v-if="editing && hasPermission('reports.view')" class="app-page-section app-panel mb-4 p-4 text-sm">
      <strong>{{ tr('Pin saved reports') }}</strong>
      <p class="text-slate-500">{{ tr('Preview the first five results. Choose “Flag matches” to include non-empty reports in Needs attention.') }}</p>
      <RouterLink v-if="!reports.length" to="/reports">{{ tr('Open reports →') }}</RouterLink>
      <div v-for="report in reports" :key="report.id" class="flex flex-wrap items-center gap-3 py-2">
        <label class="grow"><input type="checkbox" v-model="prefs.pins" :value="report.id" :disabled="saving"> {{ report.title }}</label>
        <label v-if="prefs.pins.includes(report.id)"><input type="checkbox" v-model="prefs.wide" :value="'report-'+report.id" :disabled="saving"> {{ tr('Full width') }}</label>
        <label v-if="prefs.pins.includes(report.id)"><input type="checkbox" v-model="prefs.alerts" :value="report.id" :disabled="saving"> {{ tr('Flag matches') }}</label>
      </div>
    </div>
    <nav v-if="shortcuts.length && !editing" :aria-label="tr('Quick actions')" class="app-page-section mb-5 flex flex-wrap gap-2">
      <RouterLink v-for="link in shortcuts" :key="link.route" class="app-link-btn min-h-11 gap-2" :to="{ name: link.route }">
        <span class="grid size-6 place-items-center rounded-md" :class="link.icon.color">
          <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path :d="link.icon.path" />
          </svg>
        </span>
        {{ tr(link.title) }}
      </RouterLink>
    </nav>
    <p v-if="editing" class="app-page-section mb-4 text-sm text-slate-600">{{ tr('Drag cards or use the arrows. Width, collapsed cards and report pins are saved on this device. Reset restores the default layout immediately.') }}</p>
    <p v-if="states.attendance === 'failed'" class="app-page-section mb-4 text-sm" role="alert">
      {{ tr('Outstanding attendance unavailable.') }} <button class="app-link-btn" @click="fetchCard('attendance')">{{ tr('Retry') }}</button>
    </p>
    <section v-if="pendingAttendance.length && permitted('attendance') && !editing" class="app-panel mx-main-lr mb-4 border-l-4 border-l-sky-600 p-4">
      <header class="flex items-center justify-between">
        <h2>{{ tr('Attendance to complete ·') }} {{pendingAttendance.length}}</h2>
        <router-link to="/attendance">{{ tr('View all') }}</router-link>
      </header>
      <router-link v-for="meeting in pendingAttendance.slice(0,3)" :key="meeting.key"
        :to="{path:'/attendance',query:{meeting:meeting.key}}"
        class="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 py-3 text-sm">
        <span>{{meeting.title}} · {{dayjs(meeting.date).locale(language).format('D MMM')}}</span>
        <span>{{ tr('Take attendance →') }}</span>
      </router-link>
    </section>
    <LoadingIndicator v-if="loading" :label="tr('Loading dashboard…')" />
    <div v-else-if="loadFailed" class="app-page-section app-empty-state" role="alert">
      {{ tr('Couldn\'t load the dashboard.') }} <button type="button" class="app-link-btn" @click="load">{{ tr('Try again') }}</button>
    </div>
    <div v-else-if="!visibleWidgets.length && !pinned.length" class="app-panel mx-main-lr p-6 text-sm text-slate-600">
      <p v-if="eligible.length">{{ tr('All cards are hidden. Select Arrange to show them again.') }}</p>
      <p v-else>{{ tr('Use the links above to open your work.') }}</p>
    </div>
    <div v-else ref="dashboardGrid" class="app-page-section grid items-start gap-4 pb-10" :class="{ 'dashboard-columns': !editing && shown.length + pinned.length > 1 }">
      <section v-for="(widget, index) in shown" :key="widget.id" class="app-panel min-w-0"
        :id="'card-'+widget.id" :class="{wide:!editing && prefs.wide.includes(widget.id), moving:dragging===index}"
        :draggable="editing && !saving" @dragstart="dragging=index" @dragend="dragging=null" @dragover.prevent @drop.prevent="drop(index)">
        <header class="flex flex-wrap items-center gap-x-2.5 gap-y-2 border-b border-gray-100 px-4 py-2">
          <span class="grid h-8 w-8 shrink-0 place-items-center rounded-lg" :class="iconFor(widget.id).color" aria-hidden="true" data-widget-icon>
            <svg class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <path :d="iconFor(widget.id).path" />
            </svg>
          </span>
          <h2 class="min-w-0 grow text-base">{{ !editing && isParty(widget.id) ? tr('Celebrations') : !editing && widget.id === 'this_week' ? tr('Upcoming events') : labelFor(widget.id) }}</h2>
          <template v-if="!editing">
            <RouterLink v-if="destinations[widget.id] && canOpenRoute(destinations[widget.id])" :to="{name:destinations[widget.id]}">{{ widget.id === 'this_week' ? tr('Calendar') : tr('View all') }} →</RouterLink>
            <button :aria-label="tr('Toggle ')+labelFor(widget.id)" :aria-expanded="!prefs.folded.includes(widget.id)" @click="toggle(prefs.folded, widget.id)">{{ prefs.folded.includes(widget.id) ? '＋' : '−' }}</button>
          </template>
          <template v-if="editing">
            <span aria-hidden="true" class="cursor-grab">⠿</span>
            <button class="app-toolbar-btn" :disabled="saving" :aria-label="tr('Full width for ')+labelFor(widget.id)" :aria-pressed="prefs.wide.includes(widget.id)" @click="toggle(prefs.wide,widget.id)">{{ prefs.wide.includes(widget.id) ? tr('Full width') : tr('One column') }}</button>
            <button type="button" class="app-toolbar-btn disabled:opacity-30" :disabled="saving || index === 0" :aria-label="tr('Move ') + labelFor(widget.id) + tr(' up')" @click="move(index, -1)">↑</button>
            <button type="button" class="app-toolbar-btn disabled:opacity-30" :disabled="saving || index === eligible.length - 1" :aria-label="tr('Move ') + labelFor(widget.id) + tr(' down')" @click="move(index, 1)">↓</button>
            <button type="button" class="app-link-btn" :disabled="saving" :aria-label="(widget.visible ? tr('Hide ') : tr('Show ')) + labelFor(widget.id)" @click="widget.visible = !widget.visible">{{ widget.visible ? tr('Hide') : tr('Show') }}</button>
          </template>
        </header>
        <div v-if="!editing && !prefs.folded.includes(widget.id)" class="card-body">
          <template v-if="isParty(widget.id)">
            <div v-for="section in celebrationSections" :key="section.id" class="celebration-section">
              <h3>{{ tr(section.title) }}</h3>
              <p v-if="states[section.id] === 'loading'" role="status">{{ tr('Loading…') }}</p>
              <p v-else-if="states[section.id] === 'failed'" role="alert">
                {{ tr('Couldn\'t load') }} {{ section.id }}. <button class="app-link-btn" @click="fetchCard(section.id)">{{ tr('Retry') }}</button>
              </p>
              <p v-else-if="!section.rows.length" class="text-slate-500">{{ tr('No') }} {{ section.id }} {{ tr('in the next 30 days.') }}</p>
              <template v-else>
                <UserProfilePopup v-for="row in section.rows.slice(0, expanded.includes(section.id) ? undefined : 3)" :key="row.person.id" :person="row.person">
                  <span class="line w-full" :class="{today:row.days===0}">
                    <PersonAvatar :person="row.person" /><span class="grow">{{ personName(row.person) }}</span><small>{{ row.label }}</small>
                  </span>
                </UserProfilePopup>
                <button v-if="section.rows.length > 3" class="app-link-btn mt-1" :aria-expanded="expanded.includes(section.id)" @click="toggleList(section.id)">
                  {{ expanded.includes(section.id) ? tr('Show less') : tr('Show ') + (section.rows.length - 3) + tr(' more') }}
                  <span class="sr-only">{{ section.id }}</span>
                </button>
              </template>
            </div>
          </template>
          <p v-else-if="states[sourceFor(widget.id)] === 'loading'" role="status">{{ tr('Loading…') }}</p>
          <p v-else-if="states[sourceFor(widget.id)] === 'failed'" role="alert">
            {{ tr('Couldn\'t load') }} {{ labelFor(widget.id) }}. <button class="app-link-btn" @click="fetchCard(widget.id)">{{ tr('Retry') }}</button>
          </p>
          <template v-else-if="widget.id === 'this_week'">
            <p v-if="weekEvents.length === 0" class="text-gray-500">{{ tr('Nothing scheduled in the next 7 days.') }}</p>
            <template v-for="(event,i) in weekEvents.slice(0,limit(widget.id))" :key="event.key">
              <h3 v-if="!i || event.date !== weekEvents[i-1].date" class="day">{{ dayjs(event.date).isSame(dayjs(),'day') ? tr('Today · ') : '' }}{{ dayjs(event.date).locale(language).format('ddd D MMM') }}</h3>
              <router-link class="line agenda" :to="occurrenceRoute(event)" :title="timeRange(event)">
                <time>{{ event.allDay ? tr('All day') : event.startTime?.slice(0,5) || tr('TBC') }}</time>{{ event.title }}
              </router-link>
            </template>
          </template>

          <template v-else-if="widget.id === 'services_to_plan'">
            <p v-if="services.length === 0" class="text-gray-500">{{ tr('No unfinished plans in the next 30 days.') }}</p>
            <router-link v-for="service in services.slice(0,limit(widget.id))" :key="service.key" class="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 break-words no-underline last:border-b-0 hover:text-sky-800" :to="planRoute(service)">
              <span>{{ service.title }}</span>
              <span class="shrink-0 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">{{ dayjs(service.date).locale(language).format('D MMM') }} · {{ service.planState === 'draft' ? tr('Draft') : tr('Not started') }}</span>
            </router-link>
          </template>

          <template v-else-if="widget.id === 'people_overview' && summary">
            <p class="text-2xl font-semibold text-gray-900">{{ summary.peopleTotal }} <span class="text-sm font-normal text-gray-500">{{ tr('people') }}</span></p>
            <p class="mt-1 text-gray-500">{{ summary.peopleNewLast30Days }} {{ tr('added in the last 30 days') }}</p>
            <div class="segments" aria-hidden="true">
              <span v-for="(row,i) in summary.peopleByStatus" :key="row.status" :style="{flex:row.count, background:colour(row.status,i)}"></span>
            </div>
            <RouterLink v-for="(row,i) in summary.peopleByStatus" :key="row.status" class="line capitalize" :to="{name:'people',query:{status:row.status}}">
              <span><i :style="{background:colour(row.status,i)}"></i>{{ statusLabel(row.status) }}</span><strong>{{ row.count }}</strong>
            </RouterLink>
          </template>


          <template v-else-if="widget.id === 'recent_people'">
            <p v-if="!recentPeople.length" class="text-gray-500">{{ tr('No recent additions.') }}</p>
            <UserProfilePopup v-for="person in recentPeople" :key="person.id" class="py-1" :person="person">
              <span class="inline-flex min-w-0 items-center gap-2">
                <PersonAvatar :person="person" />
                <span>{{ personName(person) }}</span>
              </span>
            </UserProfilePopup>
          </template>

          <template v-else-if="widget.id === 'contact_gaps' && summary">
            <p>{{ summary.peopleWithoutEmail }} {{ tr('without an email') }}</p>
            <p class="mt-1">{{ summary.peopleWithoutMobile }} {{ tr('without a phone number') }}</p>
          </template>

          <template v-else-if="widget.id === 'not_in_group' && summary">
            <p class="text-2xl font-semibold text-gray-900">{{ summary.peopleWithoutGroup }}</p>
            <p class="text-gray-500">{{ tr('people are not in an active group') }}</p>
          </template>

          <template v-else-if="widget.id === 'groups_overview' && summary">
            <p class="text-2xl font-semibold text-gray-900">{{ summary.groupsActive }} <span class="text-sm font-normal text-gray-500">{{ tr('active') }} {{ summary.groupsActive === 1 ? 'group' : 'groups' }}</span></p>
            <p class="mt-1 text-gray-500">{{ summary.groupMembershipsActive }} {{ summary.groupMembershipsActive === 1 ? 'membership' : 'memberships' }}</p>
          </template>

          <template v-else-if="widget.id === 'top_songs'">
            <p v-if="topSongs.length === 0" class="text-gray-500">{{ tr('No songs used in the last 90 days.') }}</p>
            <router-link v-for="song in topSongs" :key="song.songId" class="flex justify-between py-1 no-underline" :to="{ name: 'song', params: { id: song.songId } }">
              <span>{{ song.name }}</span><span class="text-xs text-gray-500">{{ song.timesUsed }}</span>
            </router-link>
          </template>
          <button v-if="moreCount(widget.id)>0" class="app-link-btn mt-2" @click="toggleList(widget.id)">{{ expanded.includes(widget.id) ? tr('Show less') : tr('Show ')+moreCount(widget.id)+tr(' more') }}</button>
        </div>
      </section>
      <template v-if="!editing">
        <section v-for="report in pinned" :key="'report-'+report.id" class="app-panel min-w-0" :class="{wide:prefs.wide.includes('report-'+report.id)}">
          <header><h2>{{ report.title }}</h2><RouterLink :to="reportLink(report.id)">{{ tr('View report →') }}</RouterLink>
            <button :aria-label="tr('Toggle ')+report.title" :aria-expanded="!prefs.folded.includes('report-'+report.id)" @click="toggle(prefs.folded,'report-'+report.id)">{{ prefs.folded.includes('report-'+report.id) ? '＋' : '−' }}</button>
          </header>
          <div v-if="!prefs.folded.includes('report-'+report.id)" class="card-body">
            <template v-for="result in [reportRows[report.id]]" :key="report.id">
              <p v-if="!result">{{ tr('Loading…') }}</p>
              <p v-else-if="result === 'failed'">{{ tr('Report unavailable.') }} <button class="app-link-btn" @click="runPins">{{ tr('Retry') }}</button></p>
              <template v-else>
                <p v-for="warning in result.warnings" :key="warning" class="text-amber-800">{{ warning }}</p>
                <p v-if="!result.rows.length">{{ tr('No matches.') }}</p>
                <div v-for="row in result.rows" :key="row.key" class="line">
                  <span v-for="col in result.columns.slice(0,2)" :key="col.key"><small>{{ col.label }}</small> {{ format(row.cells[col.key],col) }}</span>
                </div>
                <small v-if="result.next_offset != null">{{ tr('Showing the first 5 matches') }}</small>
              </template>
            </template>
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.dashboard { container-type:inline-size; }
.metrics {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,155px),1fr));gap:10px}
.metrics > *,.attention > a,.attention > button,.line,.card-body > a,section > header {display:flex;align-items:center;gap:10px;text-align:left;color:#243448;text-decoration:none;font-size:14px}
.metrics > * {background:white;border:1px solid #e4e8ed;border-radius:12px;padding:12px 14px;font-weight:500}
.metrics strong {font-size:21px;margin-right:5px}
.metric-icon {display:grid;place-items:center;border-radius:9px;width:32px;height:32px;flex-shrink:0}
small {display:block;color:#65758a;font-size:12px;font-weight:400}
.attention {padding:12px 16px;font-size:14px}
.attention > :is(a,button) {width:fit-content;max-width:100%;padding:7px 0}
.attention b {background:#fff1db;color:#9b450a;border-radius:6px;padding:2px 7px}
.attention span {color:#08689c;text-decoration:underline;text-decoration-color:#9bc6de;text-underline-offset:3px;overflow-wrap:anywhere}
.attention :is(a,button):hover span {text-decoration-color:currentColor}
section > header > a {margin-left:auto;color:#08689c;font-size:13px;white-space:nowrap}
section > header {padding:9px 14px;border-bottom:1px solid #eef1f5;flex-wrap:wrap}
section > header h2 {font-size:15px;flex:1 1 auto;overflow-wrap:anywhere}
section > header button[aria-expanded] {color:#52657b;font-size:18px;min-width:32px;height:32px;border-radius:7px}
.card-body {padding:10px 15px;color:#42536a;font-size:14px;overflow-wrap:anywhere}
.line,.card-body > a {min-height:38px;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f0f3f6}
.line:last-child,.card-body > a:last-child {border-bottom:none}
.metrics > *:hover,.attention > :is(a,button):hover,.line:hover,.card-body > a:hover,section > header button:hover {background:#f0f8fc;color:#065b91}
.day {color:#62758c;font-size:11px;text-transform:uppercase;font-weight:600;letter-spacing:.06em;margin:7px 0 2px}
.line.agenda {justify-content:flex-start}
time {font-size:13px;font-variant-numeric:tabular-nums;min-width:46px;color:#567088}
.segments {display:flex;gap:2px;border-radius:5px;overflow:hidden;height:8px;margin:14px 0 6px}
.line i {display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px}
.celebration-section h3 {font-size:13px;font-weight:600;color:#475569;margin:2px 0 6px}
.celebration-section + .celebration-section {border-top:1px solid #e6ebf1;margin-top:10px;padding-top:10px}
button[aria-pressed=true].app-toolbar-btn {background:#e5f4ff;color:#085884}
.today,.today small {background:#fffaeb;color:#874707}
.moving {opacity:.5}
section[id] {scroll-margin-top:90px}
@container (min-width:768px) {
  .dashboard-columns {grid-template-columns:repeat(2,minmax(0,1fr))}
  .wide {grid-column:1/-1}
}
@container (min-width:1400px) {
  .dashboard-columns {grid-template-columns:repeat(3,minmax(0,1fr))}
}
.dashboard-columns {
  --row-step: 4px;
}

@container (min-width:768px) {

  .dashboard-columns.measured {
    grid-auto-rows: var(--row-step);
    row-gap: 0;
  }

  .dashboard-columns.measured > section {
    grid-row-end: span var(--rows);
  }
}

@container (min-width: 900px) {
  .attention {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:28px}
  .attention strong {grid-column:1/-1}
}
@container (max-width: 540px) {
  .dashboard-heading {position:relative}
  .dashboard-heading > button {position:absolute;right:16px;top:0}
  .metrics {grid-template-columns:repeat(2,minmax(0,1fr))}
  .metric-icon {display:none}
  .metrics > * {padding:9px 10px;font-size:13px}
  .metrics strong {display:block;line-height:1.2}
}
</style>
