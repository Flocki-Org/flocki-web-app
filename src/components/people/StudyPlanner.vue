<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { axios } from '@/axios'
import StudyCanvas from './StudyCanvas.vue'
import { colours, compareStudies, located, potentialArea, status, type Plan, type Resident } from './studyPlanning'

const props = defineProps<{path: string}>()
const modes = ['All studies','People to invite','Optimise'] as const
const mode = ref<typeof modes[number]>('All studies')
const period = ref(56)
const plan = shallowRef<Plan>()
const busy = ref(false)
const error = ref(false)
const overlay = ref('homes')
const radius = ref(5)
const hidden = ref<number[]>([])
const expanded = ref(false)
const panel = ref(true)
const search = ref('')
const category = ref('')
const cohort = ref('Unenrolled')
const focus = ref('Closer study')
const selected = shallowRef<Resident>()
const household = ref<Resident[]>([])
const sidebar = ref<HTMLElement>()
const canvas = ref<InstanceType<typeof StudyCanvas>>()
let request: AbortController | undefined

async function load() {
  request?.abort()
  const current = new AbortController()
  request = current
  error.value = false
  busy.value = true
  try {
    const response = await axios.get<Plan>('/member-maps/' + props.path + '/study-planning', {
      params:{period:period.value}, signal:current.signal,
    })
    if (current.signal.aborted) return
    plan.value = response.data
    selected.value = undefined
    household.value = []
    if (!plan.value.attendanceAvailable) cohort.value = 'Unenrolled'
  } catch {
    if (!current.signal.aborted) {
      plan.value = undefined
      error.value = true
    }
  } finally {
    if (!current.signal.aborted) busy.value = false
  }
}
function refresh() { if (document.visibilityState === 'visible') void load() }
function escape(event: KeyboardEvent) { if (event.key === 'Escape') expanded.value = false }
onMounted(() => {
  document.addEventListener('keydown',escape)
  document.addEventListener('visibilitychange',refresh)
})
onBeforeUnmount(() => {
  request?.abort()
  document.removeEventListener('keydown',escape)
  document.removeEventListener('visibilitychange',refresh)
})
watch([period, () => props.path],load,{immediate:true})
watch(mode, m => {
  overlay.value = m === 'All studies' ? 'homes' : 'radius'
  panel.value = true
  category.value = search.value = ''
  cohort.value = 'Unenrolled'
  focus.value = 'Closer study'
})
const groups = computed(() => plan.value?.groups ?? [])
const people = computed(() => plan.value?.people ?? [])
const statuses = computed(() => [...new Set(['Member','Regular attendee','Visitor','Adherent','Unspecified',...people.value.map(status)])])
const mapped = computed(() => results.value.filter(located).length)
const comparisons = computed(() => new Map(people.value.map(p => [p.id,compareStudies(p,plan.value!)])))
const details = computed(() => selected.value && comparisons.value.get(selected.value.id))
const colour = (id: number | null) => {
  if (id == null) return '#25384e'
  const index = groups.value.findIndex(g => g.id === id)
  return colours[index] ?? 'hsl(' + (index * 137.5 % 360) + ' 63% 38%)'
}
const gaps = computed(() => mode.value === 'Optimise' && focus.value === 'Outside radius')
const suggest = computed(() => mode.value === 'Optimise' && focus.value === 'New study area')
const eligible = computed(() => people.value.filter(p => {
  if (category.value && status(p) !== category.value) return false
  if (mode.value === 'People to invite') {
    if (cohort.value === 'No recorded attendance') return p.attendance === 'none'
    if (cohort.value === 'Incomplete records') return p.groupIds.length > 0 && p.attendance === 'unknown'
    return !p.groupIds.length && (cohort.value === 'Unenrolled' || p.attendance === 'present')
  }
  if (mode.value === 'Optimise') {
    const match = comparisons.value.get(p.id)
    if (suggest.value) return !p.groupIds.length && (!match?.nearest || match.nearest.distance > radius.value)
    if (gaps.value) return match?.nearest && match.nearest.distance > radius.value
    if (focus.value === 'Over 15 people') return groups.value.some(g => g.size > 15 && p.groupIds.includes(g.id))
    return Boolean(match?.closer)
  }
  return true
}))
const area = computed(() => suggest.value ? potentialArea(eligible.value,radius.value) : undefined)
const results = computed(() => area.value?.people ?? eligible.value)
const list = computed(() => results.value.filter(p => p.name.toLowerCase().includes(search.value.trim().toLowerCase())))
watch(results, () => { selected.value = undefined; household.value = []; search.value = '' })
function select(rows: Resident[]) {
  panel.value = true
  if (sidebar.value) sidebar.value.scrollTop = 0
  household.value = rows
  selected.value = rows[0]
}
function attendance(p: Resident) {
  if (p.attendance === 'present') return 'Attended a study'
  if (p.attendance === 'none') return 'No recorded attendance'
  if (p.attendance === 'unknown') return p.groupIds.length ? 'Incomplete records' : 'No visit recorded'
  return ''
}
function groupNames(p: Resident) {
  return groups.value.filter(g => p.groupIds.includes(g.id)).map(g => g.name).join(', ') || 'Unenrolled'
}
function sizeLabel(size: number) {
  return size > 15 ? 'Above target' : size < 10 ? 'Below target' : 'On target'
}
function summary(p: Resident) {
  if (!located(p)) return 'No map location'
  const match = comparisons.value.get(p.id)
  if (mode.value === 'Optimise' && focus.value === 'Closer study' && match?.closer && match.current)
    return match.closer.group.name + ' · ' + (match.current.distance - match.closer.distance).toFixed(1) + ' km closer'
  if (mode.value !== 'All studies' && match?.nearest)
    return match.nearest.group.name + ' · ' + match.nearest.distance.toFixed(1) + ' km'
  return groupNames(p)
}
</script>

<template>
  <Teleport to="body" :disabled="!expanded">
    <section class="planner" :class="{expanded}" :aria-label="tr('Bible study planning')">
      <nav :aria-label="tr('Planning views')">
        <button v-for="tab in modes" :key="tab" :aria-pressed="mode === tab" @click="mode = tab">{{ tr(tab) }}</button>
        <button class="expand" @click="expanded = !expanded">{{ expanded ? tr('Exit full screen') : tr('Full screen') }}</button>
      </nav>
      <p v-if="error" role="alert">{{ tr('Could not load study planning.') }} <button @click="load">{{ tr('Try again') }}</button></p>
      <p v-else-if="!plan" role="status">{{ tr('Loading studies and locations…') }}</p>
      <template v-else>
        <div class="tools">
          <select v-model="overlay" :aria-label="tr('Overlay')">
            <option value="homes">{{ tr('Member areas') }}</option>
            <option value="radius">{{ tr('Venue radius') }}</option>
            <option value="off">{{ tr('No overlays') }}</option>
          </select>
          <select v-if="overlay === 'radius' || gaps || suggest" v-model.number="radius" :aria-label="tr('Radius')">
            <option v-for="n in [1,2,3,5,8,10,15,20]" :key="n" :value="n">{{ n }} {{ tr('km') }}</option>
          </select>
          <select v-if="mode === 'People to invite'" v-model="cohort" :aria-label="tr('Enrolment and attendance')">
            <option value="Unenrolled">{{ tr('All unenrolled') }}</option>
            <template v-if="plan.attendanceAvailable">
              <option value="Visited">{{ tr('Attended but unenrolled') }}</option>
              <option>No recorded attendance</option>
              <option>Incomplete records</option>
            </template>
          </select>
          <select v-if="mode === 'Optimise'" v-model="focus" :aria-label="tr('Planning filter')">
            <option>Closer study</option><option>Outside radius</option><option>New study area</option><option>Over 15 people</option>
          </select>
          <select v-model="category" :aria-label="tr('Church status')">
            <option value="">{{ tr('All church statuses') }}</option>
            <option v-for="s in statuses" :key="s">{{ s }}</option>
          </select>
          <select v-if="mode === 'People to invite' && plan.attendanceAvailable" v-model.number="period" :aria-label="tr('Attendance period')">
            <option v-for="n in [28,56,90,180]" :key="n" :value="n">{{ tr('Last') }} {{ n }} {{ tr('days') }}</option>
          </select>
          <button class="panel-toggle" :aria-expanded="panel" @click="panel = !panel">{{ panel ? tr('Hide panel') : tr('Show panel') }}</button>
        </div>
        <div class="workspace" :class="{collapsed:!panel}">
          <div class="map-wrap">
            <StudyCanvas ref="canvas" :plan="plan" :people="results" :overlay="overlay" :hidden="hidden"
              :colour="colour" :radius="radius" :selected="selected" :gaps="gaps || suggest" :centre="area?.centre" @select="select" />
            <button class="fit" @click="canvas?.fit()">{{ tr('Fit map') }}</button>
            <div class="key"><i></i> {{ tr('Enrolled') }} <i class="dark"></i> {{ tr('Unenrolled') }} <b>1</b> {{ tr('Venue') }} <b class="possible">2</b> {{ tr('Possible') }}</div>
            <div v-if="busy" class="loading" role="status">{{ tr('Updating…') }}</div>
          </div>
          <aside v-if="panel" ref="sidebar">
            <template v-if="selected">
              <button class="back" @click="selected = undefined">{{ tr('← Back to results') }}</button>
              <div v-if="household.length > 1" class="family">
                <button v-for="p in household" :key="p.id" :aria-pressed="selected.id === p.id" @click="selected = p">{{ p.name }}</button>
              </div>
              <h2>{{ selected.name }}</h2>
              <p>{{ status(selected) }} · {{ groupNames(selected) }}</p>
              <p v-if="selected.attendance">{{ attendance(selected) }} {{ tr('· Last') }} {{ period }} {{ tr('days') }}</p>
              <h3>{{ tr('Nearby studies') }}</h3>
              <p v-if="!located(selected)">{{ tr('No mapped address for this person.') }}</p>
              <p v-else-if="!details?.choices.length">{{ tr('No mapped study venues.') }}</p>
              <div v-for="c in details?.choices" :key="c.group.id" class="comparison">
                <div><strong>{{ c.group.name }}{{ c.current ? tr(' · Current') : '' }}</strong><strong>{{ c.distance.toFixed(1) }} {{ tr('km') }}</strong></div>
                <p>{{ c.venue.name }}{{ c.venue.option ? tr(' · Possible venue') : '' }}</p>
                <p>{{ c.group.size }} {{ tr('enrolled ·') }} {{ sizeLabel(c.group.size) }}</p>
              </div>
              <p>{{ tr('Distances are straight lines. Confirm the meeting venue before inviting someone.') }}</p>
            </template>
            <template v-else>
              <div class="total"><h2>{{ results.length }} {{ results.length === 1 ? 'person' : 'people' }}</h2><span>{{ mapped }} {{ tr('mapped') }}</span></div>
              <p v-if="suggest">{{ tr('Largest cluster of mapped, unenrolled people outside scheduled coverage, within') }} {{ radius }} {{ tr('km of one home. The dashed circle shows a possible area. No host has been chosen.') }}</p>
              <p v-if="gaps">{{ tr('Look for clusters outside') }} {{ radius }} {{ tr('km of any scheduled study venue.') }}</p>
              <p v-if="mode === 'Optimise' && focus === 'Closer study'">{{ tr('These people have a closer scheduled study by straight-line distance. Check travel time and capacity before suggesting a move.') }}</p>
              <p v-if="mode === 'People to invite' && cohort === 'Unenrolled'">{{ tr('No active study membership. Some may already visit a study.') }}</p>
              <p v-if="mode === 'People to invite' && cohort === 'No recorded attendance'">{{ tr('Enrolled, with complete registers and no present marks.') }}</p>
              <p v-if="mode === 'People to invite' && cohort === 'Incomplete records'">{{ tr('Enrolled, with missing registers or marks. Attendance is uncertain.') }}</p>
              <details :open="mode !== 'People to invite'">
                <summary>{{ tr('Study overlays ·') }} {{ groups.length }}</summary>
                <p>{{ tr('Target 10–15 people per study') }}</p>
                <label v-for="(g,i) in groups" :key="g.id" class="group">
                  <input type="checkbox" :checked="!hidden.includes(g.id)" :style="{accentColor:colour(g.id)}"
                    @change="hidden = hidden.includes(g.id) ? hidden.filter(id => id !== g.id) : [...hidden,g.id]" />
                  <b :style="{background:colour(g.id)}">{{ i+1 }}</b>
                  <span>{{ g.name }}<small v-if="!plan.venues.some(v => v.groupId === g.id && !v.option)">{{ tr('No scheduled pin') }}</small></span>
                  <em :class="{over:g.size>15,under:g.size<10}" :title="sizeLabel(g.size)">{{ g.size }}</em>
                </label>
              </details>
              <input v-model="search" class="search" type="search" :placeholder="tr('Find someone in the list')" :aria-label="tr('Find someone in the list')" />
              <p v-if="!list.length" role="status">{{ tr('No matching people.') }}</p>
              <button v-for="p in list" :key="p.id" class="person" @click="select([p])">
                <i :style="{background:colour(p.groupIds[0] ?? null)}"></i>
                <span><strong>{{ p.name }}</strong><small>{{ status(p) }} · {{ summary(p) }}</small>
                  <small v-if="mode === 'People to invite' && p.attendance">{{ attendance(p) }}</small>
                </span>
              </button>
            </template>
          </aside>
        </div>
        <footer>
          <span v-if="overlay === 'homes'">{{ tr('Areas connect outermost member homes. Two homes form a line.') }}</span>
          <span v-else>{{ tr('Distances use straight lines between homes and venues.') }}</span>
          {{ tr('Scheduled venues use the next meeting in the coming 90 days. Dashed borders mark possible hosts. Confirm willingness and space with each person first.') }}
          <span v-if="plan.missingVenues.length">{{ tr('Missing coordinates for') }} {{ plan.missingVenues.join(', ') }}.</span>
        </footer>
      </template>
    </section>
  </Teleport>
</template>
<style scoped>
.planner {container-type:inline-size; color:#19364a; font-size:14px; background:white; border:1px solid #dbe3ea; border-radius:16px; overflow:hidden}
.expanded {position:fixed; inset:0; z-index:10000; border-radius:0; display:flex; flex-direction:column; overflow:auto; overscroll-behavior:contain}
nav, .tools, .key, .total, .group, .comparison div, .person, .family {display:flex; align-items:center; gap:10px}
nav {padding:12px 16px; gap:5px; border-bottom:1px solid #e1e9ef; flex-wrap:wrap}
button {font-weight:600; cursor:pointer; color:#3a596c; padding:9px 12px; border-radius:8px}
button:hover {background:#edf4f7}
button[aria-pressed=true] {color:white; background:#086d87}
.expand,.panel-toggle {margin-left:auto; color:#086d87}
.tools {padding:12px 16px; flex-wrap:wrap; gap:8px}
select,.search {border:1px solid #cfdce4; border-radius:8px; padding:8px 10px; font:inherit; background:white; max-width:100%; min-height:38px}
.workspace {display:grid; grid-template-columns:minmax(0,1fr) 318px; height:clamp(510px,65dvh,860px); border-block:1px solid #dae4eb}
.expanded .workspace {flex:1; min-height:400px}
.workspace.collapsed {grid-template-columns:1fr}
.map-wrap {position:relative; min-height:0; min-width:0; isolation:isolate}
.fit,.key,.loading {position:absolute; background:#fffffffa; border-radius:8px; box-shadow:0 2px 10px #19364a2b}
.fit {right:14px; top:14px}
.key {left:14px; bottom:24px; padding:8px 11px; gap:6px; font-size:12px; font-weight:500; flex-wrap:wrap; max-width:calc(100% - 28px); pointer-events:none}
.loading {left:50%; top:16px; transform:translateX(-50%); padding:8px 16px}
i {display:inline-block; width:10px; height:10px; background:#087f86; border-radius:50%; flex:none}
.dark {background:#25384e; margin-left:6px}
b {display:inline-grid; place-items:center; width:23px; height:23px; border-radius:6px; background:#087f86; color:white; font-size:12px; flex:none}
.key b {width:19px; height:19px; font-size:11px; margin-left:4px}
.key .possible {outline:1px dashed #fff; outline-offset:-2px}
aside {overflow:auto; padding:18px; border-left:1px solid #dbe3ea; min-height:0; overflow-wrap:anywhere; overscroll-behavior:contain}
h2 {font-size:21px; line-height:1.25; font-weight:700}
h3,summary {font-weight:650; font-size:15px}
h3 {margin-top:20px}
.total,.comparison div {justify-content:space-between}
.total span,small,p,footer {font-size:13px; color:#51697b; font-weight:400; line-height:1.45}
p {margin:5px 0 8px}
.planner>p,footer {padding:12px 16px}
details {padding:14px 0; margin:13px 0; border-block:1px solid #e2e8ed}
summary,.group {cursor:pointer}
.group {min-height:39px; font-weight:500; gap:8px}
.group input {width:16px; height:16px; flex:none}
em {margin-left:auto; padding:3px 8px; border-radius:7px; background:#e2f4ec; color:#157354; font-weight:600; font-style:normal; font-size:13px}
.over {background:#fceae5; color:#a64123}
.under {background:#eaf2fd; color:#2b5b93}
.search,.person {width:100%}
.person {text-align:left; border-bottom:1px solid #eaf0f4; padding:11px 3px; align-items:baseline; border-radius:0}
small {display:block; margin-top:2px}
.comparison {padding:12px 0; border-bottom:1px solid #e2e8ed}
.comparison strong:last-child {white-space:nowrap}
.comparison p {margin:4px 0 0}
.family {flex-wrap:wrap; margin-bottom:12px}
.back {padding-left:0; color:#086d87; margin-bottom:8px}
@container (max-width:760px) {
  nav,.tools {padding:9px; gap:5px}
  button,select {font-size:13px; padding:8px}
  .workspace,.workspace.collapsed {grid-template-columns:1fr; grid-template-rows:minmax(330px,48dvh) auto; height:auto}
  .expanded .workspace {min-height:560px; grid-template-rows:55% 45%}
  .expanded .workspace.collapsed {grid-template-rows:1fr; min-height:360px}
  aside {max-height:390px; padding:14px; border:none}
  .expanded aside {max-height:none}
  .key {gap:4px; padding:6px; left:6px; max-width:calc(100% - 12px); font-size:11px}
  .key b,.key i {margin-left:0}
  .total h2 {font-size:18px}
}
</style>
