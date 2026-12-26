<script setup lang="ts">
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
        title: card.name + ' · ' + step?.name, detail: step?.instructions,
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
    failure.value = 'This task could not be opened. Refresh your tasks and try again.'
  } finally {
    opening.value = false
  }
}
function reset() {
  period.value = source.value = assignment.value = failure.value = ''
}
</script>

<template>
  <div class="summary">
    <header class="row split">
      <h1>My Tasks <span class="count">{{ items.length }}</span></h1>
      <button class="link" @click="failure = ''; emit('refresh')">Refresh</button>
    </header>
    <div class="totals" role="group" aria-label="Filter by due date">
      <button v-for="label in dueGroups" :key="label" :aria-pressed="period === label"
        @click="period = period === label ? '' : label">
        {{ label }}<strong :class="{ late: label === 'Overdue' }">{{ matching.filter(row => row.period === label).length }}</strong>
      </button>
    </div>
    <div class="row filters">
      <select v-model="assignment" aria-label="Assignment">
        <option value="">All assignments</option><option value="mine">Assigned to me</option>
        <option value="shared">Shared with my groups</option>
      </select>
      <select v-model="source" aria-label="Board">
        <option value="">All boards</option>
        <option v-if="source && !sources.has(source)" :value="source">Board with no tasks</option>
        <option v-for="[id, label] in sources" :key="id" :value="id">{{ label }}</option>
      </select>
      <button v-if="period || source || assignment" class="link" @click="reset">Clear filters</button>
    </div>
    <p v-if="failure" role="alert">{{ failure }}</p>
    <p v-if="!sections.length" role="status" class="surface">{{ items.length ? 'No tasks match these filters.' : 'You have no outstanding tasks.' }}</p>
    <section v-for="section in sections" :key="section.title">
      <h2>{{ section.title }} <span class="count">{{ section.rows.length }}</span></h2>
      <p v-if="section.rows[0]?.shared">{{ sharedReminder }}</p>
      <article v-for="row in section.rows" :key="row.key" class="surface taskItem"
        @click="row.flow ? emit('open', row.flow) : openMinistry(row.ministry!)">
        <div class="body">
          <div class="row meta">
            {{ row.flow ? 'People Flow' : 'Ministry' }}
            <RouterLink :to="row.to" @click.stop>{{ row.name }}</RouterLink>
          </div>
          <h3>{{ row.title }}</h3>
          <p class="excerpt">{{ row.detail }}</p>
          <TrelloTaskStatus v-if="row.ministry?.trello" :trello="row.ministry.trello" />
          <strong v-if="row.shared" class="shared">{{ row.owner }}</strong>
        </div>
        <div class="actions">
          <span :class="{late: row.period === 'Overdue'}">{{ row.period }}{{ row.due && row.period !== 'Due today' ? ' · ' + dayjs(row.due).format('D MMM YYYY') : '' }}</span>
          <div class="row" @click.stop>
            <button v-if="row.flow" class="link" @click="emit('open', row.flow)">Details &amp; comments</button>
            <button v-if="row.flow && progress" class="primary" @click="emit('complete', row.flow)">
              <Icon name="check" />Complete task
            </button>
            <button v-if="row.ministry" class="primary" :disabled="opening" @click="openMinistry(row.ministry)">Open task</button>
          </div>
        </div>
      </article>
    </section>
    <MinistryTaskDialog v-if="selected" :board="selected.board" :card="selected.card"
      :column-id="selected.card.columnId" @close="selected = undefined" @saved="emit('refresh')" />
  </div>
</template>

<style scoped src="./People/flows.css"></style>
<style scoped>
.summary { max-width: 1120px; margin: auto; }
.totals { display: grid; grid-template-columns: repeat(4,1fr); gap: 12px; margin: 18px 0; }
.totals button { display: grid; justify-items: start; justify-content: start; padding: 14px 18px; border-color: #dce6ee; border-radius: 14px; }
.totals strong { font-size: 26px; }
.totals [aria-pressed=true] { background: #e3f3fc; border-color: var(--brand); }
.late { color: #b33225; font-weight: 650; }
.filters select { width: auto; max-width: 100%; }
section { margin-top: 28px; }
h2 { font-size: 19px; margin-bottom: 8px; }
.taskItem { display:flex; align-items:center; justify-content:space-between; gap:16px; margin:10px 0; padding:16px 20px; cursor:pointer; }
.taskItem:hover { border-color:#94b5c8; }
.meta, .actions, .shared { font-size:13px; color:#506982; }
.actions { display:grid; justify-items:end; gap:8px; flex:none; }
.shared { color:#7252a0; }
h3 { margin:5px 0; }
.excerpt { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
@media(max-width:850px) {
  .totals { grid-template-columns:repeat(2,1fr); gap:8px; }
  .totals button { padding:10px; display:flex; justify-content:space-between; }
  .totals strong { font-size:21px; }
  .taskItem { display:grid; grid-template-columns: minmax(0,1fr); gap:10px; padding:14px; }
  .actions { justify-items:start; }
  .actions .row { gap:4px; }
}
</style>
