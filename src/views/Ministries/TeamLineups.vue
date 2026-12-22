<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { axios } from '@/axios'
import type { Roster, RosterService, TeamSheet, Seat } from '@/api/rosters'

const props = defineProps<{ roster: Roster; ministry: string }>()
const emit = defineEmits<{ saved: [value: Roster] }>()
const config = ref(JSON.parse(JSON.stringify(props.roster.settings)) as NonNullable<Roster['settings']>)
const editing = ref(false)
const selected = shallowRef<EventRow>()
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
const order = ref<number[]>([])
const preview = computed(() =>
  props.roster.services
    .filter((e) => e.seriesId === rotation.value && e.status !== 'cancelled')
    .map((event, i) => ({
      event,
      id: order.value[i % order.value.length],
      skip: !!sheet(event) || !availableEvents.value.includes(event),
    })),
)
async function rotate() {
  if (!order.value.length || busy.value) return
  busy.value = true
  error.value = ''
  let count = 0
  const lineups = [...(props.roster.lineups || [])]
  try {
    for (const { event, id, skip } of preview.value) {
      if (skip) continue
      const t = config.value.templates.find((t) => t.team === id)
      if (!t) continue
      const { data } = await axios.put<TeamSheet>(
        base.value + '/lineups/' + event.seriesId + '/' + event.originalDate,
        { ...t, revision: 0 },
      )
      lineups.push(data)
      count++
    }
    rotation.value = 0
  } catch {
    error.value = 'Rotation paused. Refresh and check the remaining dates.'
  } finally {
    emit('saved', { ...props.roster, lineups })
    notice.value = count + ' drafts saved. Nobody has been contacted.'
    busy.value = false
  }
}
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
const usual = (name: string) => eligible(name).filter((p) => group(team.value)?.members?.includes(p.id))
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
  const next = config.value.templates.find((t) => !siblings.some((r) => sheet(r)?.team === t.team))
  if (next) void start({ ...e, slot: Math.max(...siblings.map((r) => r.slot)) + 1 }, next.team)
}
const multiple = computed(() =>
  seats.value
    .filter((s, i, all) => s.personId && all.findIndex((o) => o.personId === s.personId) !== i)
    .map((s) => s.personId!),
)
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
  review.value = false
  error.value = notice.value = ''
  risks.value = { busy: [], absent: [] }
  acknowledged.value = false
  try {
    const { data } = await axios.get(
      base.value + '/lineups/' + e.seriesId + '/' + e.originalDate + '/conflicts',
    )
    if (selected.value === e) risks.value = data
  } catch {
    error.value = 'Availability check failed. Publication will recheck.'
  }
}
function openSettings() {
  editing.value = true
  team.value = props.roster.teams[0]?.id || 0
  notice.value = ''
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
  if (!editing.value) seats.value.push(seat)
  else if (template.value) template.value.seats.push(seat)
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
      emit('saved', { ...props.roster, settings: data })
      editing.value = false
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
  <section class="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h2 class="text-lg font-semibold text-slate-900">
        {{
          editing
            ? 'Roster settings'
            : selected
              ? selected.title + ' · ' + formatDay(selected.date)
              : teamMode
                ? 'Team line-ups'
                : 'Staffing'
        }}
      </h2>
      <button v-if="!selected && !editing" class="app-link-btn" @click="openSettings">
        {{ teamMode ? 'Set up positions' : 'Staffing settings' }}
      </button>
    </header>
    <p v-if="notice" role="status" class="my-2 text-emerald-800">{{ notice }}</p>
    <fieldset :disabled="busy" class="min-w-0 space-y-3">
      <template v-if="editing">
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
        <details v-if="roster.eventTypes?.length" class="rounded-lg bg-slate-50 p-3">
          <summary class="cursor-pointer font-semibold">Event staffing requirements</summary>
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
        <template v-if="teamMode">
          <h3 class="mt-4 font-semibold">Who can serve in each position?</h3>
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
          <h3 class="font-semibold">Usual line-up</h3>
          <select class="app-field" v-model="team" aria-label="Team">
            <option v-for="g in roster.teams" :value="g.id" :key="g.id">{{ g.name }}</option>
          </select>
        </template>
      </template>
      <template v-if="editing || selected">
        <div v-if="selected" class="flex flex-wrap items-center gap-2 pt-2 text-slate-600">
          <select
            v-if="!review && config.templates.length > 1"
            aria-label="Serving team"
            class="app-field max-w-52"
            v-model="team"
            @change="seats = (template?.seats || []).map((s) => ({ ...s }))"
          >
            <option v-for="t in config.templates" :key="t.team" :value="t.team">
              {{ group(t.team)?.name }}
            </option>
          </select>
          <b v-else>{{ group(team)?.name }}</b> · This event only
        </div>
        <template v-if="!review">
          <div
            v-for="(s, i) in editing ? template?.seats : seats"
            :key="i"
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
            <select
              v-model="s.personId"
              :aria-label="s.position"
              class="app-field col-span-2 min-w-0 sm:col-span-1"
            >
              <option :value="null">Unassigned</option>
              <option
                v-for="p in editing ? usual(s.position) : eligible(s.position)"
                :key="p.id"
                :value="p.id"
                :disabled="!editing && risks.absent.includes(p.id)"
              >
                {{ p.name
                }}{{
                  !editing && risks.absent.includes(p.id)
                    ? ' · Unavailable'
                    : !editing && risks.busy.includes(p.id)
                      ? ' · Conflict'
                      : ''
                }}{{ group(team)?.members?.includes(p.id) ? '' : ' · ' + (otherTeam(p.id) || 'Ministry') }}
              </option>
            </select>
            <button
              class="col-start-2 row-start-1 w-11 text-xl text-slate-500 sm:col-start-3"
              :aria-label="'Remove ' + s.position"
              @click="(editing ? template?.seats : seats)?.splice(i, 1)"
            >
              ×
            </button>
            <span
              v-if="!editing && existing(s)"
              class="col-span-2 pt-1 text-xs font-medium first-letter:uppercase sm:col-span-3"
              :class="
                existing(s)?.response === 'declined'
                  ? 'text-red-700'
                  : existing(s)?.response === 'accepted'
                    ? 'text-emerald-800'
                    : 'text-slate-600'
              "
              >{{
                existing(s)?.response === 'declined'
                  ? 'Declined · Choose a replacement above'
                  : existing(s)?.response || 'Awaiting response'
              }}</span
            >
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
            {{ multiple.map(person).join(', ') }} can cover multiple positions and any conflicts below.
          </label>
          <label v-if="overlaps.length" class="block text-amber-900"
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
        <div class="sticky bottom-0 flex flex-wrap gap-3 border-t bg-white py-2">
          <button v-if="editing" class="primary" @click="save()">Save defaults</button>
          <template v-else-if="seats.length">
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
              review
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
        <details v-if="config.templates.length > 1" class="rounded-lg bg-slate-50 p-3">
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
          <p>Select teams in rotation order. Occupied dates keep their place.</p>
          <label v-for="t in config.templates" :key="t.team" class="mr-3 inline-flex items-center gap-2 py-3"
            ><input type="checkbox" v-model="order" :value="t.team" />{{ group(t.team)?.name }}</label
          >
          <template v-if="order.length && rotation">
            <p v-for="row in preview" :key="row.event.originalDate">
              {{ row.event.date }} · {{ row.skip ? 'Keep existing' : group(row.id)?.name }}
            </p>
            <button class="primary mt-3" @click="rotate">Save rotation as drafts</button>
          </template>
        </details>
        <p v-if="!teamMode" class="text-slate-600">Set required staffing levels by event type.</p>
        <p v-else-if="!config.templates.length" class="mt-3 text-slate-600">
          Set up your usual team and positions to invite individual members.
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
            <button
              v-if="
                e.slot === 1 &&
                config.templates.some(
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
              @click="addSecond(e)"
            >
              + Another team
            </button>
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
                sheet(e)!.live.some((l) => l.response === 'declined') ? 'Find replacement' : 'View positions'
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
            <option v-for="t in config.templates" :value="t.team" :key="t.team">
              {{ group(t.team)?.name }}
            </option>
          </select>
        </div>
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
