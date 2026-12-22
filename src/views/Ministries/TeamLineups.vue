<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { axios } from '@/axios'
import type { Roster, RosterService, TeamSheet, Seat } from '@/api/rosters'

const props = defineProps<{ roster: Roster; ministry: string; openSetup?: boolean; tabbed?: boolean }>()
const emit = defineEmits<{ saved: [value: Roster]; schedule: []; setup: [] }>()
const config = ref(JSON.parse(JSON.stringify(props.roster.settings)) as NonNullable<Roster['settings']>)
const editing = ref(false)
const selected = shallowRef<EventRow>()
const rosterableTeams = computed(() => props.roster.teams.filter(t => t.rosterable !== false))
const isRosterable = (id: number) => rosterableTeams.value.some(t => t.id === id)
const activeTemplates = computed(() => config.value.templates.filter(t => isRosterable(t.team)))
const teamMode = computed(
  () =>
    !!props.roster.teams.length &&
    !['service-leading', 'preaching', 'corporate-bible-reading'].includes(props.roster.ministryType),
)
const team = ref(0)
const seats = ref<Seat[]>([])
const error = ref('')
const notice = ref('')
const busy = ref(false)
const review = ref(false)
const formatDay = (day: string) =>
  new Intl.DateTimeFormat('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' }).format(
    new Date(day + 'T12:00:00'),
  )
const position = ref('')
const rotation = ref(0)
const rangeStart = ref(props.roster.services[0]?.date || '')
const rangeEnd = ref(props.roster.services.at(-1)?.date || '')
const editingIndex = ref(-1)
const search = ref('')
const batchReview = ref(false)
const history = ref<
  {
    id: number
    actor: string
    date: string
    person: string
    action: string
    label: string
    created: string
  }[]
>()
const chosen = ref<number[]>([])
const drafts = computed(() => props.roster.lineups?.filter((l) => l.draft) || [])
const picked = computed(() => drafts.value.filter((l) => isRosterable(l.team) && chosen.value.includes(l.id)))
function move(i: number, offset: number) {
  const [entry] = order.value.splice(i, 1)
  order.value.splice(i + offset, 0, entry)
}
async function showHistory(more = false) {
  if (history.value && !more) {
    history.value = undefined
    return
  }
  try {
    const result = await axios.get(base.value + '/history', {
      params: { before: more ? history.value?.at(-1)?.id : undefined },
    })
    history.value = [...(history.value || []), ...result.data]
  } catch {
    error.value = 'Could not load history.'
  }
}
async function batch(publish: boolean) {
  if (busy.value) return
  busy.value = true
  error.value = notice.value = ''
  const changes = publish
    ? picked.value.map((l) => ({
        ...l,
        publish: true,
        responses: Object.fromEntries(l.live.map((a) => [a.assignment, a.response])),
      }))
    : preview.value
        .filter((r) => !r.skip)
        .map((r) => ({
          ...config.value.templates.find((t) => t.team === r.id),
          series: r.event.seriesId,
          day: r.event.originalDate,
          revision: 0,
        }))
  try {
    const { data } = await axios.post<TeamSheet[]>(base.value + '/lineups/batch', changes)
    emit('saved', {
      ...props.roster,
      lineups: [...(props.roster.lineups || []).filter((l) => !data.some((r) => r.id === l.id)), ...data],
    })
    notice.value = publish
      ? data.length + ' line-ups published. Only changed assignments trigger invitations.'
      : data.length + ' drafts saved. Nobody has been contacted.'
    batchReview.value = false
    rotation.value = 0
  } catch (e) {
    const detail = (e as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
    error.value =
      typeof detail === 'string' ? detail : 'Check the dates and try again. Refresh before retrying.'
  } finally {
    busy.value = false
  }
}
async function undo(action: 'discard' | 'remove') {
  const item = current.value
  if (
    !item ||
    !window.confirm(
      action === 'discard'
        ? 'Discard the draft for this date? Published assignments will stay unchanged.'
        : 'Remove this team for this date and release its volunteers?',
    )
  )
    return
  busy.value = true
  try {
    const { data } = await axios.post<TeamSheet | null>(base.value + '/lineups/' + item.id + '/undo', {
      action,
      revision: item.revision,
    })
    emit('saved', {
      ...props.roster,
      lineups: [...(props.roster.lineups || []).filter((l) => l.id !== item.id), ...(data ? [data] : [])],
    })
    selected.value = undefined
    notice.value = action === 'discard' ? 'Draft discarded.' : 'Team removed from this date.'
  } catch {
    error.value = 'Could not update this line-up. Refresh and try again.'
  } finally {
    busy.value = false
  }
}
const order = ref<number[]>(activeTemplates.value.map((t) => t.team))
const preview = computed(() =>
  props.roster.services
    .filter(
      (e) =>
        e.seriesId === rotation.value &&
        e.status !== 'cancelled' &&
        e.date >= rangeStart.value &&
        e.date <= rangeEnd.value,
    )
    .map((event, i) => ({
      event,
      id: order.value[i % order.value.length],
      skip:
        !!props.roster.lineups?.some((l) => l.series === event.seriesId && l.day === event.originalDate) ||
        !availableEvents.value.includes(event),
    })),
)
const base = computed(() => '/ministry-rosters/' + props.ministry)
const group = (id: number) => props.roster.teams.find((g) => g.id === id)
const person = (id: number | null) => props.roster.people.find((p) => p.id === id)?.name || 'Open'
type EventRow = RosterService & { slot?: number }
const sheet = (e: EventRow) =>
  props.roster.lineups?.find(
    (s) => e.seriesId === s.series && e.originalDate === s.day && (s.slot ?? 1) === (e.slot ?? 1),
  )
const current = computed(() => selected.value && sheet(selected.value))
const live = computed(() => current.value?.live || [])
const template = computed(() => config.value.templates.find((t) => t.team === team.value))
const rank = (id: number) =>
  (risks.value.absent.includes(id) ? 8 : risks.value.busy.includes(id) ? 4 : 0) +
  (group(team.value)?.members?.includes(id) ? 0 : 1)
const eligible = (name: string) =>
  props.roster.people
    .filter((p) => config.value.positions.find((c) => c.name === name)?.people.includes(p.id))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name))
const candidates = (seat: Seat) =>
  eligible(seat.position).filter(
    (p) =>
      p.id !== seat.personId &&
      (p.name + ' ' + (otherTeam(p.id) || '')).toLowerCase().includes(search.value.trim().toLowerCase()),
  )
const draftEvent = (line: TeamSheet) =>
  props.roster.services.find((e) => e.seriesId === line.series && e.originalDate === line.day)
const usual = () => props.roster.people.filter((p) => group(team.value)?.members?.includes(p.id))
const otherTeam = (id: number) => props.roster.teams.find((g) => g.members?.includes(id))?.name
const same = (a: Seat, b: Seat) => a.position === b.position && a.personId === b.personId
const existing = (s: Seat) => live.value.find((l) => same(s, l) && current.value?.liveTeam === team.value)
const invites = computed(() => seats.value.filter((s) => s.personId && !existing(s)))
const releases = computed(() => live.value.filter((l) => !seats.value.some((s) => existing(s) === l)))
const availableEvents = computed(() =>
  props.roster.services.filter(
    (e) =>
      e.status !== 'cancelled' &&
      !props.roster.slots.some(
        (s) =>
          s.serviceSeriesId === e.seriesId &&
          s.serviceOriginalDate === e.originalDate &&
          s.groupId &&
          s.state !== 'cancelled',
      ),
  ),
)
const eventRows = computed(() =>
  availableEvents.value.flatMap((e) => {
    const assigned =
      props.roster.lineups?.filter((s) => s.series === e.seriesId && s.day === e.originalDate) || []
    return assigned.length ? assigned.map((s) => ({ ...e, slot: s.slot || 1 })) : [{ ...e, slot: 1 }]
  }),
)
const addSecond = (e: EventRow) => {
  const siblings = eventRows.value.filter(
    (r) => r.seriesId === e.seriesId && r.originalDate === e.originalDate,
  )
  const next = activeTemplates.value.find((t) => !siblings.some((r) => sheet(r)?.team === t.team))
  if (next) void start({ ...e, slot: Math.max(...siblings.map((r) => r.slot)) + 1 }, next.team)
}
const multiple = computed(() =>
  seats.value
    .filter((s, i, all) => s.personId && all.findIndex((o) => o.personId === s.personId) !== i)
    .map((s) => s.personId!),
)
const checked = ref(false)
const risks = ref<{ busy: number[]; absent: number[] }>({ busy: [], absent: [] })
const acknowledged = ref(false)
const overlaps = computed(() =>
  seats.value.map((s) => s.personId).filter((id): id is number => !!id && risks.value.busy.includes(id)),
)
const unavailable = computed(() =>
  seats.value.some((s) => s.personId && risks.value.absent.includes(s.personId)),
)
async function start(e: EventRow, id: number) {
  selected.value = e
  team.value = id
  seats.value = (sheet(e)?.seats ?? template.value?.seats ?? []).map((s) => ({ ...s }))
  editingIndex.value = seats.value.findIndex((s) => existing(s)?.response === 'declined' || !s.personId)
  search.value = ''
  review.value = false
  error.value = notice.value = ''
  checked.value = false
  risks.value = { busy: [], absent: [] }
  acknowledged.value = false
  try {
    const { data } = await axios.get(
      base.value + '/lineups/' + e.seriesId + '/' + e.originalDate + '/conflicts',
    )
    if (selected.value === e) {
      risks.value = data
      checked.value = true
    }
  } catch {
    error.value = 'Availability check failed. Publication will recheck.'
  }
}
function openSettings() {
  editing.value = true
  team.value = rosterableTeams.value[0]?.id || 0
  notice.value = ''
}
if (props.openSetup) openSettings()
const suggestions = computed(() =>
  (props.roster.ministryType === 'worship'
    ? ['Worship leader', 'Piano', 'Acoustic guitar', 'Bass guitar', 'Drums', 'Vocals']
    : ['Lead', 'Assistant']
  ).filter((n) => !config.value.positions.some((p) => p.name === n)),
)
function copyPositions(source: Seat[]) {
  const seats = source.map(({ position }) => ({ position, personId: null }))
  if (template.value) template.value.seats = seats
  else config.value.templates.push({ team: team.value, seats })
}
function suggest(name: string) {
  position.value = name
  addPosition()
  if (!team.value) return
  const seat = { position: name, personId: null }
  if (template.value) template.value.seats.push(seat)
  else config.value.templates.push({ team: team.value, seats: [seat] })
}
function remember(s: Seat) {
  if (!editing.value || !s.personId) return
  const pos = config.value.positions.find((p) => p.name === s.position)
  if (pos && !pos.people.includes(s.personId)) pos.people.push(s.personId)
}
function addPosition() {
  const name = position.value.trim()
  if (name && !config.value.positions.some((p) => p.name === name))
    config.value.positions.push({ name, people: [] })
  position.value = ''
}
function addSeat() {
  const name = config.value.positions[0]?.name
  if (!name) return
  const seat = { position: name, personId: null }
  if (!editing.value) {
    editingIndex.value = seats.value.length
    search.value = ''
    seats.value.push(seat)
  } else if (template.value) template.value.seats.push(seat)
  else config.value.templates.push({ team: team.value, seats: [seat] })
}
async function save(publish = false) {
  if (busy.value) return
  busy.value = true
  error.value = notice.value = ''
  try {
    if (editing.value) {
      config.value.templates = config.value.templates.filter((t) => t.seats.length)
      const { data } = await axios.put(base.value + '/settings', config.value)
      config.value = JSON.parse(JSON.stringify(data))
      order.value = activeTemplates.value.map((t) => t.team)
      emit('saved', { ...props.roster, settings: data })
      editing.value = !!props.openSetup && !!props.tabbed
      notice.value = 'Team defaults saved. Scheduled dates are unchanged.'
    } else if (selected.value) {
      const event = selected.value
      const { data } = await axios.put<TeamSheet>(
        base.value + '/lineups/' + event.seriesId + '/' + event.originalDate,
        {
          slot: event.slot ?? 1,
          team: team.value,
          seats: seats.value,
          revision: current.value?.revision ?? 0,
          publish,
          acknowledged: acknowledged.value ? [...overlaps.value, ...multiple.value] : [],
          responses: Object.fromEntries(live.value.map((l) => [l.assignment, l.response])),
        },
      )
      emit('saved', {
        ...props.roster,
        lineups: [...(props.roster.lineups || []).filter((l) => l.id !== data.id), data],
      })
      selected.value = undefined
      notice.value = publish
        ? 'Line-up published. New invitations queued.'
        : 'Draft saved. Nobody has been contacted.'
    }
  } catch (e) {
    const msg = (e as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
    error.value = typeof msg === 'string' ? msg : 'Could not save. Check the selected people and try again.'
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section v-if="!tabbed || openSetup || teamMode" class="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-lg font-semibold text-slate-900">
        {{
          editing
            ? 'Teams & duties'
            : selected
              ? selected.title + ' · ' + formatDay(selected.date)
              : teamMode
                ? 'Scheduled teams'
                : 'Staffing'
        }}
      </h2>
      <button v-if="!tabbed && !selected && !editing" class="app-link-btn" @click="openSettings">Roster settings</button>
    </header>
    <p v-if="notice" role="status" class="my-2 text-emerald-800">{{ notice }}</p>
    <details v-if="!editing && !selected" class="my-2 text-slate-600" @toggle="showHistory()">
      <summary class="cursor-pointer text-xs font-semibold">Assignment history</summary>
      <p v-if="!history?.length" class="py-2">No recorded changes yet.</p>
      <div v-for="h in history" :key="h.id" class="border-b py-2">
        <b>{{ h.action }}</b> · {{ h.label }} {{ h.person }} · {{ h.date || 'Series' }}
        <p class="text-xs">
          {{ h.actor || h.person || 'Flocki' }} · {{ h.created.replace('T', ' ').slice(0, 16) }} UTC
        </p>
      </div>
      <button
        v-if="history?.length && history.length % 50 === 0"
        class="app-link-btn"
        @click="showHistory(true)"
      >
        Older changes
      </button>
    </details>
    <fieldset :disabled="busy" class="min-w-0 space-y-3">
      <template v-if="editing">
        <p class="text-slate-600">Define who normally serves in each team. Saving here never changes an event’s published assignments.</p>
        <details v-if="tabbed && roster.teams.length" class="rounded-lg bg-slate-50 p-3">
          <summary class="cursor-pointer font-semibold">Which groups can be scheduled?</summary>
          <div v-for="g in roster.teams" :key="g.id" class="flex items-center justify-between gap-2 py-2">
            <span>{{ g.name }} <span class="text-xs text-slate-600">· {{ g.rosterable === false ? 'Not rostered' : 'Rostered' }}</span></span>
            <RouterLink class="app-link-btn" :to="{ name: 'group', params: { id: g.id } }">Group settings</RouterLink>
          </div>
        </details>
        <label
          v-if="
            !['worship', 'preaching', 'service-leading', 'corporate-bible-reading'].includes(
              roster.ministryType,
            )
          "
          class="block"
          >Duty names, separated by commas<input
            class="app-field"
            :value="config.duties.join(', ')"
            @change="
              config.duties = ($event.target as HTMLInputElement).value
                .split(',')
                .map((d) => d.trim())
                .filter(Boolean)
            "
        /></label>
        <template v-if="teamMode && rosterableTeams.length">
          <label class="block font-semibold"
            >Usual line-up for
            <select class="app-field mt-1" v-model="team" aria-label="Team">
              <option v-for="g in rosterableTeams" :value="g.id" :key="g.id">{{ g.name }}</option>
            </select>
          </label>
          <div
            v-if="!template?.seats.length && config.templates.some((t) => t.team !== team && t.seats.length)"
            class="rounded-lg bg-sky-50 p-3"
          >
            <p>Reuse another team’s positions, then choose your own members.</p>
            <button
              v-for="t in config.templates.filter((t) => t.team !== team && t.seats.length)"
              :key="t.team"
              class="app-link-btn mr-2 mt-2"
              @click="copyPositions(t.seats)"
            >
              Copy positions from {{ group(t.team)?.name }}
            </button>
          </div>
          <p class="text-slate-600">
            Choose the people who normally serve in this team. Flocki remembers their positions automatically.
          </p>
          <div class="flex flex-wrap gap-2">
            <button v-for="n in suggestions" :key="n" class="app-link-btn" @click="suggest(n)">
              + {{ n }}
            </button>
          </div>
          <div class="flex gap-2">
            <input
              class="app-field min-w-0"
              v-model="position"
              placeholder="e.g. Piano"
              aria-label="New position"
              maxlength="64"
              @keydown.enter.prevent="addPosition"
            /><button class="app-link-btn shrink-0" @click="addPosition">Add position</button>
          </div>
        </template>
      </template>
      <template v-if="editing || selected">
        <div v-if="selected" class="flex flex-wrap items-center gap-2 pt-2 text-slate-600">
          <select
            v-if="!review && (activeTemplates.length > 1 || (!isRosterable(team) && activeTemplates.length))"
            aria-label="Serving team"
            class="app-field max-w-52"
            v-model="team"
            @change="seats = (template?.seats || []).map((s) => ({ ...s }))"
          >
            <option v-for="t in activeTemplates" :key="t.team" :value="t.team">
              {{ group(t.team)?.name }}
            </option>
          </select>
          <b v-else>{{ group(team)?.name }}</b> · This event only
        </div>
        <p v-if="selected && !isRosterable(team)" class="rounded bg-amber-50 p-2 text-amber-900">This group is no longer rostered. Existing assignments remain; choose another team to make new assignments.</p>
        <template v-if="!review">
          <h3 v-if="editing && team" class="font-semibold text-slate-800">Usual line-up</h3>
          <template v-for="(s, i) in editing ? template?.seats : seats" :key="i">
            <button
              v-if="!editing && editingIndex !== i"
              class="flex w-full flex-wrap items-center gap-3 border-b border-slate-100 py-2 text-left"
              @click="((editingIndex = i), (search = ''))"
            >
              <b class="w-32">{{ s.position }}</b
              ><span class="flex-1">{{ person(s.personId) }}</span>
              <span
                class="text-xs capitalize"
                :class="existing(s)?.response === 'accepted' ? 'text-emerald-700' : 'text-amber-800'"
                >{{
                  s.personId ? existing(s)?.response || (existing(s) ? 'Pending' : 'Draft') : 'Open'
                }}</span
              >
              <span class="text-sky-800">Change</span>
            </button>
            <div
              v-else
              class="grid grid-cols-[1fr_auto] items-center gap-x-2 rounded-lg px-3 pb-2 sm:grid-cols-[1fr_1.5fr_auto] sm:py-2"
              :class="existing(s)?.response === 'declined' ? 'bg-red-50' : 'bg-slate-50'"
            >
              <select
                v-model="s.position"
                aria-label="Position"
                class="seat-name min-w-0"
                @change="s.personId = null"
              >
                <option v-for="p in config.positions" :key="p.name">{{ p.name }}</option>
              </select>
              <div v-if="!editing" class="col-span-full">
                <p
                  class="pb-2 font-medium"
                  :class="existing(s)?.response === 'declined' ? 'text-red-800' : 'text-slate-700'"
                >
                  {{ s.personId ? person(s.personId) : 'Unassigned'
                  }}{{ existing(s)?.response ? ' · ' + existing(s)?.response : '' }}
                </p>
                <input
                  v-model="search"
                  type="search"
                  class="app-field"
                  placeholder="Search by name or team"
                  aria-label="Search eligible members"
                />
                <div class="max-h-48 overflow-auto">
                  <p v-if="!candidates(s).length" class="py-3">No other matching members</p>
                  <button
                    v-for="p in candidates(s)"
                    :key="p.id"
                    class="block w-full border-b py-2 text-left disabled:opacity-50"
                    :disabled="risks.absent.includes(p.id)"
                    @click="((s.personId = p.id), (search = ''), (editingIndex = -1))"
                  >
                    <b>{{ p.name }}</b> · {{ otherTeam(p.id) }} ·
                    {{
                      risks.absent.includes(p.id)
                        ? 'Unavailable'
                        : risks.busy.includes(p.id)
                          ? 'Conflict'
                          : checked
                            ? 'No known conflict'
                            : 'Availability unverified'
                    }}
                  </button>
                </div>
              </div>
              <select
                v-else
                v-model="s.personId"
                @change="remember(s)"
                :aria-label="s.position"
                class="app-field col-span-2 min-w-0 sm:col-span-1"
              >
                <option :value="null">Unassigned</option>
                <option v-for="p in usual()" :key="p.id" :value="p.id">{{ p.name }}</option>
              </select>
              <button
                class="col-start-2 row-start-1 w-11 text-xl text-slate-500 sm:col-start-3"
                :aria-label="'Remove ' + s.position"
                @click="(editing ? template?.seats : seats)?.splice(i, 1)"
              >
                ×
              </button>
              <div v-if="!editing" class="col-span-full flex justify-between text-sky-800">
                <button v-if="s.personId" @click="((s.personId = null), (editingIndex = -1))">
                  Leave open
                </button>
                <button @click="editingIndex = -1">Close</button>
              </div>
            </div>
          </template>
          <div v-if="selected && current" class="flex flex-wrap gap-4">
            <button v-if="current.draft" class="text-slate-600" @click="undo('discard')">
              Discard draft
            </button>
            <button v-if="current.live.length || !current.draft" class="text-red-700" @click="undo('remove')">
              Remove team from this date
            </button>
          </div>
          <button v-if="team && config.positions.length" class="app-link-btn" @click="addSeat">
            + Add to line-up
          </button>
        </template>
        <div v-else class="space-y-2 rounded-lg bg-sky-50 p-4">
          <h3 class="font-semibold">Review changes</h3>
          <p v-if="unavailable" class="text-red-800">
            An assigned person is unavailable. Go back to choose a replacement.
          </p>
          <label v-if="multiple.length" class="block text-amber-900">
            <input type="checkbox" v-model="acknowledged" /> I checked that
            {{ multiple.map(person).join(', ') }} can cover multiple positions.<span v-if="overlaps.length">
              I also checked overlapping duties for {{ overlaps.map(person).join(', ') }}.</span
            >
          </label>
          <label v-if="overlaps.length && !multiple.length" class="block text-amber-900"
            ><input type="checkbox" v-model="acknowledged" /> I checked overlapping duties for
            {{ overlaps.map(person).join(', ') }}</label
          >
          <p v-for="s in invites" :key="s.position + String(s.personId)">
            Invite {{ person(s.personId) }} · {{ s.position }}
          </p>
          <p v-for="s in releases" :key="s.assignment">
            End assignment for {{ person(s.personId) }} · {{ s.position }}
          </p>
          <p>
            {{ live.length - releases.length }} unchanged ·
            {{ seats.filter((s) => !s.personId || existing(s)?.response === 'declined').length }} open
          </p>
        </div>
        <details v-if="editing && config.positions.length" class="rounded-lg bg-slate-50 p-3">
          <summary class="cursor-pointer font-semibold">Eligible backups (optional)</summary>
          <p class="my-2 text-slate-600">Choose other ministry members who can cover a position when someone is unavailable.</p>
          <details v-for="p in config.positions" :key="p.name" class="rounded-lg bg-slate-50 p-3">
            <summary class="cursor-pointer font-medium">
              {{ p.name }} · {{ p.people.length }} eligible
            </summary>
            <div class="grid sm:grid-cols-2">
              <label v-for="member in roster.people" :key="member.id" class="flex min-h-11 items-center gap-2"
                ><input v-model="p.people" type="checkbox" :value="member.id" />{{ member.name }}</label
              >
            </div>
          </details>
        </details>
        <details v-if="editing && roster.eventTypes?.length" class="rounded-lg bg-slate-50 p-3">
          <summary class="cursor-pointer font-semibold">Event requirements (optional)</summary>
          <p class="my-2 text-slate-600">Use a position or duty name and the number needed at each event.</p>
          <div
            v-for="(r, i) in config.requirements"
            :key="i"
            class="grid gap-2 py-2 sm:grid-cols-[1fr_1fr_5rem_auto]"
          >
            <select class="app-field" aria-label="Event type" v-model="r.eventType">
              <option v-for="e in roster.eventTypes" :key="e.id" :value="e.id">{{ e.name }}</option>
            </select>
            <input
              class="app-field"
              aria-label="Required duty"
              list="duty-options"
              v-model="r.duty"
              placeholder="e.g. Piano"
            />
            <input
              class="app-field"
              type="number"
              min="1"
              max="100"
              aria-label="Required count"
              v-model.number="r.count"
            />
            <button class="app-link-btn" @click="config.requirements?.splice(i, 1)">Remove</button>
          </div>
          <datalist id="duty-options">
            <option v-for="d in [...config.duties, ...config.positions.map((p) => p.name)]" :key="d">
              {{ d }}
            </option>
          </datalist>
          <button
            class="app-link-btn"
            @click="
              (config.requirements ??= []).push({ eventType: roster.eventTypes[0].id, duty: '', count: 1 })
            "
          >
            + Add requirement
          </button>
        </details>
        <div class="flex flex-wrap gap-3 border-t bg-white py-2" :class="{ 'sticky bottom-0': !editing }">
          <button v-if="editing" class="primary" @click="save()">Save defaults</button>
          <template v-else-if="seats.length && isRosterable(team)">
            <button v-if="!review" class="app-link-btn" @click="save()">Save draft</button>
            <button
              class="primary disabled:opacity-40"
              :disabled="review && (unavailable || (!!(overlaps.length || multiple.length) && !acknowledged))"
              @click="review ? save(true) : ((review = true), (acknowledged = false))"
            >
              {{ review ? 'Publish line-up' : 'Review changes' }}
            </button>
          </template>
          <button
            class="app-link-btn"
            @click="
              editing && tabbed ? emit('schedule') : review
                ? (review = false)
                : ((editing = false),
                  (selected = undefined),
                  (config = JSON.parse(JSON.stringify(roster.settings))),
                  (error = ''))
            "
          >
            {{ review ? 'Back' : 'Cancel' }}
          </button>
        </div>
      </template>
      <template v-else>
        <button
          v-if="drafts.length && !batchReview"
          class="primary"
          @click="((chosen = drafts.filter(l => isRosterable(l.team)).map((l) => l.id)), (batchReview = true))"
        >
          Review drafts ({{ drafts.length }})
        </button>
        <div v-if="batchReview" class="space-y-3 rounded-xl bg-sky-50 p-4">
          <h3 class="font-semibold">Review before publishing</h3>
          <label v-for="l in drafts" :key="l.id" class="block border-b py-2">
            <input type="checkbox" v-model="chosen" :value="l.id" :disabled="!isRosterable(l.team)" />
            <b
              >{{
                formatDay(
                  roster.services.find((e) => e.seriesId === l.series && e.originalDate === l.day)?.date ||
                    l.day,
                )
              }}
              · {{ group(l.team)?.name }}</b
            >
            <p>{{ draftEvent(l)?.title }} {{ draftEvent(l)?.time?.slice(0, 5) }}</p>
            <p v-for="(s, i) in l.seats" :key="i">
              {{ s.position }} · {{ person(s.personId) }} ·
              {{
                !s.personId
                  ? 'Open'
                  : l.team === l.liveTeam && l.live.some((a) => same(a, s))
                    ? 'Unchanged'
                    : 'Invite'
              }}
            </p>
            <p
              v-for="a in l.live.filter((a) => l.team !== l.liveTeam || !l.seats.some((s) => same(a, s)))"
              :key="a.assignment"
            >
              Release {{ person(a.personId) }} · {{ a.position }}
            </p>
          </label>
          <button class="primary mr-4" :disabled="!picked.length" @click="batch(true)">
            Publish {{ picked.length }} line-ups
          </button>
          <button @click="batchReview = false">Back</button>
        </div>
        <template v-else>
          <details v-if="activeTemplates.length > 1" class="rounded-lg bg-slate-50 p-3">
            <summary class="cursor-pointer font-semibold text-sky-800">Rotate teams</summary>
            <select class="app-field my-2" aria-label="Event series" v-model="rotation">
              <option :value="0">Select a series</option>
              <option
                v-for="[key, title] in new Map(availableEvents.map((e) => [e.seriesId, e.title]))"
                :key="key"
                :value="key"
              >
                {{ title }}
              </option>
            </select>
            <div class="flex flex-wrap gap-3">
              <label>From<input type="date" class="app-field" v-model="rangeStart" /></label
              ><label>Until<input type="date" class="app-field" v-model="rangeEnd" /></label>
            </div>
            <p>Choose your teams. Occupied dates keep their place.</p>
            <div v-for="(id, i) in order" :key="id" class="flex items-center gap-3">
              <b>{{ i + 1 }}. {{ group(id)?.name }}</b>
              <button :disabled="i === 0" aria-label="Move earlier" @click="move(i, -1)">↑</button
              ><button :disabled="i === order.length - 1" aria-label="Move later" @click="move(i, 1)">
                ↓
              </button>
            </div>
            <label
              v-for="t in activeTemplates"
              :key="t.team"
              class="mr-3 inline-flex items-center gap-2 py-3"
              ><input type="checkbox" v-model="order" :value="t.team" />{{ group(t.team)?.name }}</label
            >
            <template v-if="order.length && rotation">
              <p v-for="row in preview" :key="row.event.originalDate">
                {{ row.event.date }} · {{ row.skip ? 'Keep existing' : group(row.id)?.name }}
              </p>
              <button class="primary mt-3" @click="batch(false)" :disabled="!preview.some((r) => !r.skip)">
                Save rotation as drafts
              </button>
            </template>
          </details>
          <p v-if="!teamMode" class="text-slate-600">Set required staffing levels by event type.</p>
          <p v-else-if="!activeTemplates.length && !roster.lineups?.length" class="mt-3 text-slate-600">
            Set up your usual team and positions in Teams &amp; duties to invite individual members.
            <button v-if="tabbed" class="app-link-btn ml-2" @click="emit('setup')">Set up teams</button>
          </p>
          <div
            v-for="e in eventRows"
            v-else
            :key="e.seriesId + e.originalDate + e.slot"
            class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"
          >
            <div>
              <b>{{ e.title }}{{ e.slot > 1 ? ' · Team ' + e.slot : '' }}</b>
              <p class="text-slate-500">{{ formatDay(e.date) }} · {{ e.time?.slice(0, 5) }}</p>
            </div>
            <template v-if="sheet(e)">
              <details
                v-if="
                  e.slot === 1 &&
                  activeTemplates.some(
                    (t) =>
                      !eventRows.some(
                        (r) =>
                          r.seriesId === e.seriesId &&
                          r.originalDate === e.originalDate &&
                          sheet(r)?.team === t.team,
                      ),
                  )
                "
                class="text-xs font-semibold text-sky-800"
              >
                <summary class="cursor-pointer list-none p-3" aria-label="More team actions">•••</summary>
                <button class="app-link-btn" @click="addSecond(e)">Add another team</button>
              </details>
              <span
                class="rounded-full px-3 py-1 text-xs font-medium"
                :class="
                  sheet(e)!.draft
                    ? 'bg-slate-100 text-slate-700'
                    : sheet(e)!.live.some((l) => l.response === 'declined')
                      ? 'bg-red-50 text-red-800'
                      : 'bg-sky-50 text-sky-800'
                "
                >{{ group(sheet(e)!.team)?.name }} ·
                {{
                  sheet(e)!.draft
                    ? 'Draft'
                    : sheet(e)!.live.filter((l) => l.response === 'accepted').length +
                      ' of ' +
                      sheet(e)!.seats.length +
                      ' confirmed'
                }}<span v-if="sheet(e)!.live.some((l) => l.response === 'declined')">
                  · {{ sheet(e)!.live.find((l) => l.response === 'declined')?.position }} declined</span
                ></span
              >
              <button class="app-link-btn" @click="start(e, sheet(e)!.team)">
                {{
                  sheet(e)!.live.some((l) => l.response === 'declined') ||
                  sheet(e)!.seats.some((s) => !s.personId)
                    ? 'Find replacement'
                    : 'View positions'
                }}
              </button>
            </template>
            <select
              v-else
              class="app-field max-w-52"
              :aria-label="'Team for ' + e.date"
              @change="start(e, Number(($event.target as HTMLSelectElement).value))"
            >
              <option value="">Select team</option>
              <option v-for="t in activeTemplates" :value="t.team" :key="t.team">
                {{ group(t.team)?.name }}
              </option>
            </select>
          </div>
        </template>
      </template>
      <p v-if="error" role="alert" class="text-red-700">{{ error }}</p>
    </fieldset>
  </section>
</template>
<style scoped>
.primary {
  border-radius: 8px;
  background: #0369a1;
  color: white;
  font-weight: 600;
  padding: 10px 16px;
}
.seat-name {
  font-weight: 600;
  background: transparent;
  color: #243b53;
  width: 100%;
}
button,
select {
  min-height: 44px;
}
</style>
