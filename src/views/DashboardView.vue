<script setup lang="ts">
import { accessIdentity, hasAnyScope, hasPermission } from '@/accessSession'
import { sectionIcons } from '@/components/SectionIconData'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { computed, inject, ref, watch, watchPostEffect } from 'vue'
import { eventsApi, type Occurrence, type SongUsage } from '@/api/events'
import Button from '@/components/Forms/Button.vue'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import UserProfilePopup from '@/components/people/UserProfilePopup.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import { isoDate, occurrenceRoute, planRoute, startOfWeek, timeRange } from '@/utils/events'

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
  originalLayout = widgets.value.map(widget => ({ ...widget }))
  editing.value = true
}
function cancelLayout() {
  widgets.value = originalLayout
  editing.value = false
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

const labelFor = (id: string) => catalogue.value.find((entry) => entry.id === id)?.label ?? id
const pendingAttendance = ref<{key:string, title:string, date:string}[]>([])
const canPlan = computed(() => hasAnyScope('services.view') &&
  ['services.edit', 'services.finalise', 'services.music_edit'].some(hasAnyScope))
const canCoordinate = computed(() => Boolean(accessIdentity.value?.ledMinistryIds?.length ||
  accessIdentity.value?.rosterMinistryIds?.length || hasPermission('departments.edit')))

const shortcuts = computed(() => {
  const account = accessIdentity.value
  if (!account) return []
  const links = [{ route: 'my-tasks', title: 'My tasks', icon: sectionIcons.service }]
  if (account.user.personId || account.person?.id)
    links.push({ route: 'my-assignments', title: 'My assignments', icon: sectionIcons.event })
  if (canCoordinate.value)
    links.push({ route: 'ministry-rosters', title: 'Ministry rosters', icon: sectionIcons.group })
  if (canPlan.value)
    links.push({ route: 'services', title: 'Plan services', icon: sectionIcons.template })
  if (account.canRecordAttendance)
    links.push({ route: 'attendance', title: 'Attendance', icon: sectionIcons.person })
  return links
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
        const start = startOfWeek(today)
        const rows = await eventsApi.occurrences({
          start: isoDate(start), end: isoDate(start.add(6, 'day')),
          servicesOnly: !hasPermission('events.view'),
        })
        apply = () => { weekEvents.value = rows }
        break
      }
      case 'services_to_plan': {
        const rows = await eventsApi.upcomingServices(21)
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
    catalogue.value = data.catalogue
    customised.value = data.customised
    loadVisibleCards()
  } catch {
    if (request === revision) loadFailed.value = true
  } finally {
    if (request === revision) loading.value = false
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
    customised.value = true
    editing.value = false
    loadVisibleCards()
  } catch {
    if (request !== revision) return
    error.value = "Couldn't save the layout."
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
    customised.value = false
    editing.value = false
    loadVisibleCards()
  } catch {
    if (request !== revision) return
    error.value = "Couldn't reset the layout."
  } finally {
    if (request === revision) saving.value = false
  }
}

const personName = (person: Record<string, any>) =>
  [person.preferredName || person.firstName, person.lastName].filter(Boolean).join(' ')

const statusLabel = (status: string) => status.replaceAll('_', ' ')

const dashboardGrid = ref<HTMLElement>()
watchPostEffect((onCleanup) => {
  const grid = dashboardGrid.value
  const cardsVisible = visibleWidgets.value
  if (!grid || editing.value || cardsVisible.length < 2 || typeof ResizeObserver === 'undefined') return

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
  <div class="app-page">
    <div class="app-page-header">
      <div class="grow min-w-0">
        <h1>Dashboard</h1>
        <p class="mt-1 text-sm text-gray-500">{{ dayjs().format('dddd, D MMMM YYYY') }} <span v-if="eligible.length">· {{ customised ? 'Your layout' : 'Default layout' }}</span></p>
      </div>
      <Button v-if="!loading && !loadFailed && eligible.length && !editing" stealth @click="arrange">Arrange</Button>
      <template v-else-if="editing">
        <Button stealth :disabled="saving" @click="resetLayout">Reset</Button>
        <Button stealth :disabled="saving" @click="cancelLayout">Cancel</Button>
        <Button :show-loader="saving" :disabled="saving" @click="saveLayout">Save layout</Button>
      </template>
    </div>

    <nav v-if="shortcuts.length && !editing" aria-label="Quick actions" class="app-page-section mb-5 flex flex-wrap gap-2">
      <RouterLink v-for="link in shortcuts" :key="link.route" class="app-link-btn min-h-11 gap-2" :to="{ name: link.route }">
        <span class="grid size-6 place-items-center rounded-md" :class="link.icon.color">
          <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path :d="link.icon.path" />
          </svg>
        </span>
        {{ link.title }}
      </RouterLink>
    </nav>
    <p v-if="editing" class="app-page-section mb-4 text-sm text-slate-600">Choose which cards to show and move your priorities to the top. Reset restores the default layout immediately.</p>
    <p v-if="states.attendance === 'failed'" class="app-page-section mb-4 text-sm" role="alert">
      Outstanding attendance unavailable. <button class="app-link-btn" @click="fetchCard('attendance')">Retry</button>
    </p>
    <section v-if="pendingAttendance.length && permitted('attendance') && !editing" class="app-panel mx-main-lr mb-4 border-l-4 border-l-sky-600 p-4">
      <header class="flex items-center justify-between">
        <h2>Attendance to complete · {{pendingAttendance.length}}</h2>
        <router-link to="/attendance">View all</router-link>
      </header>
      <router-link v-for="meeting in pendingAttendance.slice(0,3)" :key="meeting.key"
        :to="{path:'/attendance',query:{meeting:meeting.key}}"
        class="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 py-3 text-sm">
        <span>{{meeting.title}} · {{dayjs(meeting.date).format('D MMM')}}</span>
        <span>Take attendance →</span>
      </router-link>
    </section>
    <LoadingIndicator v-if="loading" label="Loading dashboard…" />
    <div v-else-if="loadFailed" class="app-page-section app-empty-state" role="alert">
      Couldn't load the dashboard. <button type="button" class="app-link-btn" @click="load">Try again</button>
    </div>
    <div v-else-if="!visibleWidgets.length" class="app-panel mx-main-lr p-6 text-sm text-slate-600">
      <p v-if="eligible.length">All cards are hidden. Select Arrange to show them again.</p>
      <p v-else>Use the shortcuts above to open your work.</p>
    </div>
    <div v-else ref="dashboardGrid" class="app-page-section grid items-start gap-4 pb-10" :class="{ 'dashboard-columns lg:grid-cols-2': !editing && visibleWidgets.length > 1 }">
      <section v-for="(widget, index) in visibleWidgets" :key="widget.id" class="app-panel min-w-0">
        <header class="flex flex-wrap items-center gap-x-2.5 gap-y-2 border-b border-gray-100 px-4 py-3">
          <span class="grid h-9 w-9 shrink-0 place-items-center rounded-lg" :class="iconFor(widget.id).color" aria-hidden="true" data-widget-icon>
            <svg class="h-[18px] w-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <path :d="iconFor(widget.id).path" />
            </svg>
          </span>
          <h2 class="min-w-0 grow text-base">{{ labelFor(widget.id) }}</h2>
          <template v-if="editing">
            <button type="button" class="app-toolbar-btn disabled:opacity-30" :disabled="saving || index === 0" :aria-label="'Move ' + labelFor(widget.id) + ' up'" @click="move(index, -1)">↑</button>
            <button type="button" class="app-toolbar-btn disabled:opacity-30" :disabled="saving || index === eligible.length - 1" :aria-label="'Move ' + labelFor(widget.id) + ' down'" @click="move(index, 1)">↓</button>
            <button type="button" class="app-link-btn" :disabled="saving" :aria-label="(widget.visible ? 'Hide ' : 'Show ') + labelFor(widget.id)" @click="widget.visible = !widget.visible">{{ widget.visible ? 'Hide' : 'Show' }}</button>
          </template>
        </header>
        <div v-if="!editing" class="px-4 py-3 text-sm text-gray-700">
          <p v-if="states[sourceFor(widget.id)] === 'loading'" role="status">Loading…</p>
          <p v-else-if="states[sourceFor(widget.id)] === 'failed'" role="alert">
            Couldn't load {{ labelFor(widget.id) }}. <button class="app-link-btn" @click="fetchCard(widget.id)">Retry</button>
          </p>
          <template v-else-if="widget.id === 'this_week'">
            <p v-if="weekEvents.length === 0" class="text-gray-500">Nothing scheduled this week.</p>
            <router-link v-for="event in weekEvents" :key="event.key" class="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 break-words no-underline last:border-b-0 hover:text-sky-800" :to="occurrenceRoute(event)">
              <span :class="{ 'line-through': event.status === 'cancelled' }">{{ event.title }}</span>
              <span class="shrink-0 text-xs text-gray-500">{{ dayjs(event.date).isSame(dayjs(), 'day') ? 'Today' : dayjs(event.date).format('ddd D') }} {{ timeRange(event) }}</span>
            </router-link>
          </template>

          <template v-else-if="widget.id === 'services_to_plan'">
            <p v-if="services.length === 0" class="text-gray-500">No unfinished plans in the next 21 days.</p>
            <router-link v-for="service in services" :key="service.key" class="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 break-words no-underline last:border-b-0 hover:text-sky-800" :to="planRoute(service)">
              <span>{{ service.title }}</span>
              <span class="shrink-0 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900">{{ dayjs(service.date).format('D MMM') }} · {{ service.planState === 'draft' ? 'Draft' : 'Not started' }}</span>
            </router-link>
          </template>

          <template v-else-if="widget.id === 'people_overview' && summary">
            <p class="text-2xl font-semibold text-gray-900">{{ summary.peopleTotal }} <span class="text-sm font-normal text-gray-500">people</span></p>
            <p class="mt-1 text-gray-500">{{ summary.peopleNewLast30Days }} added in the last 30 days</p>
            <ul class="mt-3 space-y-1">
              <li v-for="row in summary.peopleByStatus" :key="row.status" class="flex justify-between capitalize">
                <span>{{ statusLabel(row.status) }}</span><span>{{ row.count }}</span>
              </li>
            </ul>
          </template>

          <template v-else-if="widget.id === 'birthdays'">
            <p v-if="birthdays.length === 0" class="text-gray-500">No birthdays in the next 30 days.</p>
            <UserProfilePopup v-for="person in birthdays" :key="person.id" class="py-1" :person="person">
              <span class="inline-flex min-w-0 items-center gap-2">
                <PersonAvatar :person="person" />
                <span>{{ personName(person) }} <span class="text-xs text-gray-500">{{ person.dateOfBirth ? dayjs(person.dateOfBirth).format('D MMM') : '' }}</span></span>
              </span>
            </UserProfilePopup>
          </template>

          <template v-else-if="widget.id === 'anniversaries'">
            <p v-if="anniversaries.length === 0" class="text-gray-500">No anniversaries in the next 30 days.</p>
            <UserProfilePopup v-for="person in anniversaries" :key="person.id" class="py-1" :person="person">
              <span class="inline-flex min-w-0 items-center gap-2">
                <PersonAvatar :person="person" />
                <span>{{ personName(person) }} <span class="text-xs text-gray-500">{{ person.marriageDate ? dayjs(person.marriageDate).format('D MMM') : '' }}</span></span>
              </span>
            </UserProfilePopup>
          </template>

          <template v-else-if="widget.id === 'recent_people'">
            <p v-if="!recentPeople.length" class="text-gray-500">No recent additions.</p>
            <UserProfilePopup v-for="person in recentPeople" :key="person.id" class="py-1" :person="person">
              <span class="inline-flex min-w-0 items-center gap-2">
                <PersonAvatar :person="person" />
                <span>{{ personName(person) }}</span>
              </span>
            </UserProfilePopup>
          </template>

          <template v-else-if="widget.id === 'contact_gaps' && summary">
            <p>{{ summary.peopleWithoutEmail }} without an email</p>
            <p class="mt-1">{{ summary.peopleWithoutMobile }} without a phone number</p>
          </template>

          <template v-else-if="widget.id === 'not_in_group' && summary">
            <p class="text-2xl font-semibold text-gray-900">{{ summary.peopleWithoutGroup }}</p>
            <p class="text-gray-500">people are not in an active group</p>
          </template>

          <template v-else-if="widget.id === 'groups_overview' && summary">
            <p class="text-2xl font-semibold text-gray-900">{{ summary.groupsActive }} <span class="text-sm font-normal text-gray-500">active {{ summary.groupsActive === 1 ? 'group' : 'groups' }}</span></p>
            <p class="mt-1 text-gray-500">{{ summary.groupMembershipsActive }} {{ summary.groupMembershipsActive === 1 ? 'membership' : 'memberships' }}</p>
          </template>

          <template v-else-if="widget.id === 'top_songs'">
            <p v-if="topSongs.length === 0" class="text-gray-500">No songs used in the last 90 days.</p>
            <router-link v-for="song in topSongs" :key="song.songId" class="flex justify-between py-1 no-underline" :to="{ name: 'song', params: { id: song.songId } }">
              <span>{{ song.name }}</span><span class="text-xs text-gray-500">{{ song.timesUsed }}</span>
            </router-link>
          </template>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.dashboard-columns {
  --row-step: 4px;
}

@media (min-width: 64rem) {

  .dashboard-columns.measured {
    grid-auto-rows: var(--row-step);
    row-gap: 0;
  }

  .dashboard-columns.measured > section {
    grid-row-end: span var(--rows);
  }
}
</style>
