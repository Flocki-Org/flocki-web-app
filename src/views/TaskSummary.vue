<script setup lang="ts">
import { language, tr } from '@/i18n'
import { computed, inject, ref } from 'vue'
import type { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { taskOwner, sharedReminder, type Card } from '@/api/peopleFlows'
import { dueGroups, dueGroup, type MinistryAssignment, type Summary } from './taskSummary'
import MinistryTaskDialog from './Ministries/MinistryTaskDialog.vue'
import type { Board, Card as MinistryCard } from './Ministries/ministryTasks'
import TrelloTaskStatus from './Ministries/TrelloTaskStatus.vue'
import Icon from './People/FlowIcon.vue'

const props = defineProps<Summary & { progress: boolean }>()
const emit = defineEmits<{ open: [card: Card]; complete: [card: Card]; refresh: [] }>()
const http = inject<AxiosInstance>('axios')!
const selected = ref<{ board: Board; card: MinistryCard }>()
const opening = ref(false)
const failure = ref('')
const source = ref('')
const assignment = ref('')
const period = ref('')
const search = ref('')
const query = computed(() => search.value.trim().toLowerCase())
const tones = ['late', 'today', 'upcoming', 'undated'] as const
const tone = (label: string) => tones[dueGroups.findIndex(group => group === label)]
const items = computed(() => {
  const today = dayjs().format('YYYY-MM-DD')
  const rows = [
    ...props.flowTasks.map(card => {
      const flow = props.flows.find(f => f.id === card.flow)
      const step = flow?.steps.find(s => s.id === card.step)
      const owner = taskOwner(card)
      return {
        key: 'flow-' + card.id, flow: card, ministry: null, due: card.due,
        source: 'flow-' + card.flow, name: flow?.name || 'People Flow',
        title: [card.name, step?.name].filter(Boolean).join(' · '), detail: step?.instructions,
        shared: owner.shared, owner: owner.label,
        to: { name: 'people-flows', params: { flowId: card.flow }, query: { card: card.id } },
      }
    }),
    ...props.ministryTasks.map(task => ({
      key: 'task-' + task.id, flow: null, ministry: task, due: task.due,
      source: 'ministry-' + task.ministryId, name: task.ministry,
      title: task.title, detail: task.column, shared: false, owner: '',
      to: { name: 'ministry-tasks', params: { ministryId: task.ministryId }, query: { card: task.id } },
    })),
  ]
  return rows.map(row => ({ ...row, period: dueGroup(row.due, today) }))
    .sort((a,b) => (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title))
})
const sources = computed(() => new Map(items.value.map(row =>
  [row.source, (row.flow ? 'People Flow · ' : 'Ministry · ') + row.name] as const)))
const matching = computed(() => items.value.filter(row =>
  (!query.value || [row.title, row.name, row.detail, row.owner].join(' ').toLowerCase().includes(query.value)) &&
  (!source.value || row.source === source.value) &&
  (!assignment.value || row.shared === (assignment.value === 'shared'))))
const sections = computed(() => [false, true].map(shared => ({
  title: shared ? 'Shared with my groups' : 'Assigned to me',
  rows: matching.value.filter(row => row.shared === shared && (!period.value || row.period === period.value)),
})).filter(section => section.rows.length))

async function openMinistry(task: MinistryAssignment) {
  if (opening.value) return
  opening.value = true
  failure.value = ''
  try {
    const { data: board } = await http.get<Board>('/ministry-tasks/' + task.ministryId)
    const card = board.cards.find(c => c.id === task.id)
    if (!card) throw Error()
    selected.value = { board, card }
  } catch {
    failure.value = tr('This task could not be opened. Refresh your tasks and try again.')
  } finally {
    opening.value = false
  }
}
function reset() {
  search.value = period.value = source.value = assignment.value = failure.value = ''
}
</script>

<template>
  <div class="summary">
    <header class="row split">
      <h1>{{ tr('My Tasks') }} <span class="count">{{ items.length }}</span></h1>
      <button class="refresh" @click="failure = ''; emit('refresh')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></svg>{{ tr('Refresh') }}</button>
    </header>
    <div class="controls">
    <div class="totals" role="group" :aria-label="tr('Filter by due date')">
      <button :aria-pressed="!period" @click="period = ''">{{ tr('All tasks') }} <span>{{ matching.length }}</span></button>
      <button v-for="label in dueGroups" :class="tone(label)" :key="label" :aria-pressed="period === label"
        @click="period = period === label ? '' : label">
        {{ label }}<strong>{{ matching.filter(row => row.period === label).length }}</strong>
      </button>
    </div>
    <div class="filters">
      <select class="mobile-period" v-model="period" :aria-label="tr('Filter by due date')">
        <option value="">{{ tr('All due dates (') }}{{ matching.length }})</option>
        <option v-for="label in dueGroups" :key="label" :value="label">{{ label }} ({{ matching.filter(row => row.period === label).length }})</option>
      </select>
      <label class="lookup"><Icon name="search" /><input v-model="search" type="search" :aria-label="tr('Search tasks')" :placeholder="tr('Search tasks, people or boards')" /></label>
      <select v-model="assignment" :aria-label="tr('Assignment')">
        <option value="">{{ tr('All assignments') }}</option><option value="mine">{{ tr('Assigned to me') }}</option>
        <option value="shared">{{ tr('Shared with my groups') }}</option>
      </select>
      <select v-model="source" :aria-label="tr('Board')">
        <option value="">{{ tr('All boards') }}</option>
        <option v-if="source && !sources.has(source)" :value="source">{{ tr('Board with no tasks') }}</option>
        <option v-for="[id, label] in sources" :key="id" :value="id">{{ label }}</option>
      </select>
      <button v-if="period || source || assignment || search" class="link" @click="reset">{{ tr('Clear filters') }}</button>
    </div>
    </div>
    <p v-if="failure" role="alert">{{ failure }}</p>
    <p v-if="!sections.length" role="status" class="surface empty"><Icon name="check" />{{ items.length ? tr('No tasks match these filters.') : tr('You have no outstanding tasks.') }}</p>
    <section v-for="section in sections" :key="section.title">
      <div class="sectionTitle">
        <h2>{{ section.title }} <span class="count">{{ section.rows.length }}</span></h2>
        <p v-if="section.rows[0]?.shared">{{ sharedReminder }}</p>
      </div>
      <div class="taskList">
        <article v-for="row in section.rows" :key="row.key" class="taskItem"
          @click="row.flow ? emit('open', row.flow) : openMinistry(row.ministry!)">
          <div class="body">
            <span class="kind" :class="{flow:row.flow}" aria-hidden="true"><Icon :name="row.flow ? 'flow' : 'group'" /></span>
            <div>
              <h3>{{ row.title }}</h3>
              <p v-if="row.detail" class="excerpt" :title="row.detail">{{ row.detail }}</p>
              <span v-if="row.shared" class="shared">{{ row.owner }}</span>
              <TrelloTaskStatus v-if="row.ministry?.trello" :trello="row.ministry.trello" />
            </div>
          </div>
          <div class="board">
            <small>{{ row.flow ? tr('People Flow') : tr('Ministry') }}</small>
            <RouterLink :to="row.to" @click.stop>{{ row.name }}</RouterLink>
          </div>
          <div class="deadline" :class="tone(row.period)">
            <span>{{ row.period }}</span>
            <time v-if="row.due" :datetime="row.due">{{ dayjs(row.due).locale(language).format('D MMM YYYY') }}</time>
          </div>
          <div class="actions" @click.stop>
            <button v-if="row.flow" class="details" @click="emit('open', row.flow)">{{ tr('Details \x26 comments') }}</button>
            <button v-if="row.flow && progress" class="primary" @click="emit('complete', row.flow)">
              <Icon name="check" />{{ tr('Complete task') }}
            </button>
            <button v-if="row.ministry" :disabled="opening" @click="openMinistry(row.ministry)">{{ tr('Open task') }}</button>
          </div>
        </article>
      </div>
    </section>
    <MinistryTaskDialog v-if="selected" :board="selected.board" :card="selected.card"
      :column-id="selected.card.columnId" @close="selected = undefined" @saved="emit('refresh')" />
  </div>
</template>

<style scoped src="./People/flows.css"></style>
<style scoped>
.summary {container-type:inline-size;max-width:1400px;margin:auto;color:#18283c;font-size:14px;line-height:1.5;overflow-wrap:anywhere;--brand:#076b98}
h1 {font-size:27px;letter-spacing:-.035em;font-weight:700;line-height:1.3}
.count {padding:2px 9px;background:#e7edf4;color:#42576c;vertical-align:middle;margin-left:4px}
h1 .count {font-size:14px;background:#e0f2fe;color:#075985}
.controls,.taskList,.empty {border-radius:13px;background:white;border:1px solid #e0e6ee;box-shadow:0 1px 2px #102a4306}
.controls {margin:20px 0}
.totals,.filters,.actions,.body,.lookup,.sectionTitle,.empty {display:flex;align-items:center;gap:10px}
.totals {gap:20px;padding:0 18px;border-bottom:1px solid #e7edf3;flex-wrap:wrap;row-gap:0}
.totals button {border:none;border-radius:0;border-bottom:2px solid transparent;padding:14px 2px 12px;font-size:14px;color:#53667c}
.totals button[aria-pressed=true] {border-bottom-color:var(--brand);color:var(--brand)}
.totals button:hover:not(:disabled) {background:transparent;color:var(--brand)}
.late {--ink:#ac3327;--tint:#ffedeb}
.today {--ink:#915000;--tint:#fff3d6}
.upcoming {--ink:#116b65;--tint:#def6ee}
.undated {--ink:#526579;--tint:#edf1f6}
.totals strong,.totals span,.deadline span {color:var(--ink,#075985);background:var(--tint,#e0f2fe);padding:2px 8px;font-size:12px;border-radius:7px;font-weight:600}
.mobile-period {display:none}
.filters {padding:13px 16px;flex-wrap:wrap}
.filters select,.lookup input[type=search] {min-height:40px;border-color:#d9e1ea;margin:0;padding:8px 10px;font-size:14px}
.filters select {width:fit-content;max-width:240px;padding-right:8px}
.lookup {flex:1 1 245px;position:relative;color:#6b8195}
.lookup svg {position:absolute;left:12px;pointer-events:none}
.lookup input[type=search] {padding-left:38px}
.sectionTitle {flex-wrap:wrap;gap:4px 16px;margin:24px 0 10px}
.sectionTitle p {font-size:13px}
h2 {font-size:17px}
.taskItem {display:grid;grid-template-columns:minmax(0,1.8fr) minmax(130px,1fr) 112px minmax(156px,auto);align-items:center;gap:18px;padding:15px 18px;cursor:pointer}
.taskItem + .taskItem {border-top:1px solid #edf1f5}
.taskItem:first-child {border-radius:13px 13px 0 0}
.taskItem:last-child {border-radius:0 0 13px 13px}
.taskItem:hover,.taskItem:focus-within {background:#f7fbfe}
.kind {flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:#e6f0fe;color:#1965b6}
.kind.flow {background:#e0f6f0;color:#08756a}
h3 {font-size:15px;letter-spacing:-.012em;font-weight:600;color:#192c43}
.excerpt,.shared,.board,.deadline time {font-size:13px;margin-top:3px}
.excerpt {display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.board small,.deadline time,.shared {display:block;color:#607387}
.board a {font-weight:500}
.deadline span {display:inline-block}
.actions {justify-content:flex-end;gap:8px;flex-wrap:wrap}
.actions button,.refresh {font-size:13px;min-height:36px;padding:7px 12px}
.actions .details {color:var(--brand);background:transparent;border-color:transparent;padding-inline:4px}
.empty {justify-content:center;padding:40px 16px}
@container (min-width:1100px) {
  .taskItem {grid-template-columns:minmax(0,1.7fr) minmax(145px,1fr) 115px 350px}
}
@container (max-width:1099px) {
  .actions {flex-direction:column;align-items:flex-end}
}
@container (max-width:810px) {
  .taskItem {grid-template-columns:1fr auto;gap:10px 12px;padding:15px}
  .deadline {grid-column:2;grid-row:1;text-align:right;align-self:start}
  .board {padding-left:44px}
  .actions {grid-column:2}
  .totals {gap:0 13px;padding:0 12px}
  .totals button {font-size:13px}
  .filters {padding:12px}
  .filters select {flex:1 1 120px;max-width:100%}
  .lookup {flex-basis:100%}
}
@container (max-width:600px) {
  .taskItem {grid-template-columns:minmax(0,1fr) auto;gap:10px}
  .body {grid-column:1/-1;align-items:start}
  .board {padding-left:0;margin:0}
  .actions {grid-column:1/-1;flex-direction:row;align-items:center;justify-content:space-between}
  .actions button {min-height:40px}
  .deadline {grid-row:2;align-self:center}
  .totals {display:none}
  .filters .mobile-period {display:block;flex-basis:100%;order:1}
  .filters .link {order:2}
  .filters select {font-size:13px}
  .lookup input[type=search] {font-size:16px}
  h1 {font-size:24px}
}
</style>
