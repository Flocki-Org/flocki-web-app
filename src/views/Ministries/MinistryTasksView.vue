<script setup lang="ts">
import { language, tr } from '@/i18n'
import { computed, inject, nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import { useRoute, useRouter } from 'vue-router'
import { Menu, MenuButton, MenuItems, MenuItem } from '@headlessui/vue'
import dayjs from 'dayjs'
import { accessIdentity } from '@/accessSession'
import AvatarBadge from '@/components/AvatarBadge.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import NotificationRulesView from '@/views/NotificationRulesView.vue'
import Icon from '../People/FlowIcon.vue'
import FlowToast from '../People/FlowToast.vue'
import MinistryTaskDialog from './MinistryTaskDialog.vue'
import { closeDialog, messageOf, showDialog, type Board, type Card, type Column } from './ministryTasks'
import TrelloTaskStatus from './TrelloTaskStatus.vue'
import { trelloCardUrl } from '@/trelloTaskStatus'

const axios = inject<AxiosInstance>('axios')!
const route = useRoute()
const router = useRouter()
const ministryId = computed(() => Number(route.params.ministryId))
const board = ref<Board | null>(null)
const loading = ref(true)
const error = ref('')
const notice = ref('')
const search = ref('')
const compact = ref(false)
const dragging = ref<Card>()
const target = ref<number>()
const busy = ref(false)
const task = ref<{ columnId: number; card?: Card }>()
const columnAction = ref<{ mode: 'add' } | { mode: 'settings' | 'rules'; column: Column }>()
const columnDialog = ref<HTMLDialogElement>()
const marksCompleted = ref(false)
const columnName = ref('')
const columnError = ref('')

const preference = computed(() => `flocki:ministry-tasks:${accessIdentity.value?.user.id}:${ministryId.value}`)
watch(preference, key => {
  try {
    compact.value = localStorage.getItem(key) === 'compact'
  } catch {
    compact.value = false
  }
}, { immediate: true })

function setMode(value: boolean) {
  compact.value = value
  try {
    localStorage.setItem(preference.value, value ? 'compact' : 'detailed')
  } catch { /* Storage may be disabled. */ }
}

const lanes = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  const groups = new Map<number, Card[]>()
  const columns = (board.value?.columns ?? []).map(column => {
    const cards: Card[] = []
    groups.set(column.id, cards)
    return { column, cards }
  })
  for (const card of board.value?.cards ?? []) {
    if (!query || [card.title, card.description, card.assigneeName].join(' ').toLocaleLowerCase().includes(query)) {
      groups.get(card.columnId)?.push(card)
    }
  }
  return columns
})

async function load() {
  if (!Number.isFinite(ministryId.value)) return
  const id = ministryId.value
  loading.value = true
  board.value = null
  task.value = columnAction.value = undefined
  error.value = notice.value = search.value = ''
  try {
    const ministry = (await axios.get(`/departments/${id}`)).data
    if (id !== ministryId.value) return
    if (ministry?.tasksEnabled !== true) {
      await router.replace({ name: 'ministry', params: { id } })
      return
    }
    const { data } = await axios.get<Board>(`/ministry-tasks/${id}`)
    if (id !== ministryId.value) return
    board.value = data
    const card = data.cards.find(row => String(row.id) === route.query.card)
    if (card) task.value = { card, columnId: card.columnId }
  } catch {
    if (id === ministryId.value) error.value = tr('Couldn\'t load this board.')
  } finally {
    if (id === ministryId.value) loading.value = false
  }
}
watch(ministryId, load, { immediate: true })

// Poll pending links only. Do not reload the board, replace cards or reset open dialogs.
const TRELLO_POLL_MS = 5000
let trelloTimer: ReturnType<typeof setInterval> | undefined
let refreshingTrello = false
let disposed = false

async function refreshPendingTrello() {
  const current = board.value
  if (!current || loading.value || busy.value || refreshingTrello || disposed || document.hidden) return
  const pending = new Map(current.cards
    .filter(card => card.trello?.status === 'pending')
    .map(card => [card.id, card]))
  if (!pending.size) return
  const id = ministryId.value
  refreshingTrello = true
  try {
    const { data } = await axios.get<Board>(`/ministry-tasks/${id}`)
    if (disposed || id !== ministryId.value || current !== board.value) return
    for (const fresh of data.cards) {
      const original = pending.get(fresh.id)
      // A move or edit may have replaced this card while the request was in flight.
      if (original && current.cards.find(card => card.id === fresh.id) === original
          && original.trello?.status === 'pending' && fresh.version >= original.version) {
        original.trello = fresh.trello
      }
    }
  } catch {
    // A temporary polling failure must not disturb task edits; retry on the next tick.
  } finally {
    refreshingTrello = false
  }
}

onMounted(() => {
  trelloTimer = setInterval(() => { void refreshPendingTrello() }, TRELLO_POLL_MS)
})
onBeforeUnmount(() => {
  disposed = true
  if (trelloTimer !== undefined) clearInterval(trelloTimer)
})

function updateCard(card: Card, message: string) {
  if (!board.value) return
  const cards = board.value.cards
  const index = cards.findIndex(row => row.id === card.id)
  if (index < 0) search.value = ''
  if (index >= 0 && cards[index]?.columnId === card.columnId) cards[index] = card
  else {
    if (index >= 0) cards.splice(index, 1)
    cards.push(card)
  }
  notice.value = message
  error.value = ''
}

function startDrag(event: DragEvent, card: Card) {
  dragging.value = card
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', card.title)
  }
}

function endDrag() {
  dragging.value = undefined
  target.value = undefined
}

function dragOver(event: DragEvent, columnId: number) {
  if (!dragging.value || dragging.value.columnId === columnId) {
    target.value = undefined
    return
  }
  event.preventDefault()
  target.value = columnId
}

async function drop(column: Column) {
  const card = dragging.value
  endDrag()
  if (!card || !board.value?.canMove || card.columnId === column.id || busy.value) return
  const id = ministryId.value
  busy.value = true
  try {
    const { data } = await axios.put<Card>(`/ministry-tasks/${id}/cards/${card.id}`, {
      columnId: column.id, version: card.version,
    })
    if (id === ministryId.value) updateCard(data, `Moved to ${column.name}`)
  } catch (err) {
    if (id === ministryId.value) error.value = messageOf(err, "Couldn't move that task.")
  } finally {
    busy.value = false
  }
}

async function openColumn(action: NonNullable<typeof columnAction.value>) {
  columnAction.value = action
  marksCompleted.value = action.mode === 'settings' && action.column.marksCompleted
  columnName.value = action.mode === 'settings' ? action.column.name : ''
  columnError.value = ''
  await nextTick()
  if (columnDialog.value) showDialog(columnDialog.value)
}

async function saveColumn() {
  const action = columnAction.value
  const name = columnName.value.trim()
  const current = board.value
  if (!action || action.mode === 'rules' || !current?.canManage || !name || busy.value) return
  const url = `/ministry-tasks/${ministryId.value}/columns`
  busy.value = true
  try {
    if (action.mode === 'add') {
      const { data } = await axios.post<Column>(url, { name, marksCompleted: marksCompleted.value })
      current.columns.push(data)
      await nextTick()
      document.getElementById('task-column-' + data.id)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    } else if (name !== action.column.name || marksCompleted.value !== action.column.marksCompleted) {
      const changes = {
        ...(name !== action.column.name ? { name } : {}),
        ...(marksCompleted.value !== action.column.marksCompleted ? { marksCompleted: marksCompleted.value } : {}),
      }
      const { data } = await axios.put<Column>(url + '/' + action.column.id, changes)
      Object.assign(action.column, data)
    }
    if (current === board.value) closeDialog(columnDialog.value)
  } catch (err) {
    columnError.value = messageOf(err, "Couldn't save that column.")
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <LoadingIndicator v-if="loading" :label="tr('Loading ministry tasks…')" />
  <div v-else class="tasks app-page">
    <div class="app-page-section">
      <RouterLink class="back" :to="{ name: 'ministry', params: { id: ministryId } }">
        <Icon name="back" />{{ board?.name || tr('Back to ministry') }}
      </RouterLink>
      <div class="row split heading">
        <h1>{{ tr('Ministry Tasks') }}</h1>
        <button v-if="board?.canManage && board.columns[0]" class="primary" :disabled="busy"
          @click="task = { columnId: board.columns[0].id }"><Icon name="plus" />{{ tr('Add task') }}</button>
      </div>
      <p v-if="error" role="alert">{{ error }} <button class="link" @click="load">{{ tr('Reload board') }}</button></p>
      <template v-if="board">
        <div class="row toolbar">
          <label class="search">
            <Icon name="search" />
            <input v-model="search" type="search" :aria-label="tr('Search board')" :placeholder="tr('Search this board')" />
          </label>
          <div class="modes" role="group" :aria-label="tr('Card display')">
            <button :aria-pressed="compact" @click="setMode(true)">{{ tr('Compact') }}</button>
            <button :aria-pressed="!compact" @click="setMode(false)">{{ tr('Detailed') }}</button>
          </div>
          <button v-if="board.canManage" class="add-column" :disabled="busy" @click="openColumn({ mode: 'add' })">
            <Icon name="plus" />{{ tr('Add column') }}
          </button>
        </div>
        <div class="board" :class="{ dense: compact }" @dragleave.self="target = undefined">
          <section v-for="{column, cards} in lanes" :id="'task-column-' + column.id" :key="column.id"
            class="lane" :class="{ drop: target === column.id }" :aria-label="column.name"
            @dragover="dragOver($event, column.id)" @drop.prevent="drop(column)">
            <header>
              <span v-if="column.marksCompleted" class="inline-flex rounded-full bg-emerald-700 text-white"
                role="img" :aria-label="tr('Marks task as completed')" :title="tr('Tasks in this column are complete')">
                <Icon name="check" />
              </span>
              <span v-else class="dot"></span>
              <h2>{{ column.name }}</h2>
              <span class="count">{{ cards.length }}</span>
              <Menu v-if="board.canManage" as="div" class="actions">
                <MenuButton class="icon" :aria-label="tr('Options for ') + column.name">
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <circle v-for="x in [4,10,16]" :key="x" :cx="x" cy="10" r="1.6" />
                  </svg>
                </MenuButton>
                <MenuItems class="options">
                  <MenuItem v-slot="{ active }"><button :class="{active}" @click="openColumn({ mode: 'settings', column })"><Icon name="edit" />{{ tr('Column settings') }}</button></MenuItem>
                  <MenuItem v-slot="{ active }"><button class="rules" :class="{active}" @click="openColumn({ mode: 'rules', column })"><Icon name="bell" />{{ tr('Notification rules') }}</button></MenuItem>
                </MenuItems>
              </Menu>
            </header>
            <p v-if="!cards.length" class="empty">{{ search.trim() ? tr('No matches') : tr('No tasks yet') }}</p>
            <div v-for="card in cards" :key="card.id" class="card-wrap">
              <button class="surface card" :class="{ dragging: dragging?.id === card.id }"
                :draggable="board.canMove && !busy" :disabled="busy"
                @dragstart="startDrag($event,card)" @dragend="endDrag" @click="task = {columnId: column.id, card}">
                <strong>{{ card.title }}</strong>
                <span v-if="!compact && card.description" class="preview">{{ card.description }}</span>
                <TrelloTaskStatus v-if="card.trello" :trello="card.trello" :show-link="false" />
                <span class="meta">
                  <span class="owner" :title="card.assigneeName || tr('Unassigned')">
                    <AvatarBadge v-if="card.assigneeName" class="avatar" :name="card.assigneeName" :identity="card.assigneePersonId" />
                    <span :class="{ 'sr-only': compact }">{{ card.assigneeName || tr('Unassigned') }}</span>
                  </span>
                  <time v-if="card.dueOn" :datetime="card.dueOn" :title="tr('Due ') + card.dueOn">
                    <Icon name="clock" /><span class="sr-only">{{ tr('Due') }} </span>{{ dayjs(card.dueOn).locale(language).format('D MMM') }}
                  </time>
                </span>
              </button>
              <a v-if="trelloCardUrl(card.trello?.url)" class="trello-card-link" :href="trelloCardUrl(card.trello?.url)!"
                target="_blank" rel="noopener noreferrer">{{ tr('Open in Trello') }}</a>
            </div>
            <button v-if="board.canManage" class="link add" :disabled="busy" :aria-label="tr('Add task to ') + column.name"
              @click="task = { columnId: column.id }"><Icon name="plus" />{{ tr('Add task') }}</button>
          </section>
        </div>
        <MinistryTaskDialog v-if="task" :board="board" :card="task.card" :column-id="task.columnId"
          @saved="updateCard" @close="task = undefined" />
      </template>
    </div>
    <dialog v-if="columnAction" ref="columnDialog" aria-labelledby="column-title"
      class="surface" :class="{ wideDialog: columnAction.mode === 'rules' }" @close="columnAction = undefined">
      <header class="row split">
        <h2 id="column-title">{{ columnAction.mode === 'rules' ? columnAction.column.name + tr(' rules') : columnAction.mode === 'add' ? tr('Add column') : tr('Column settings') }}</h2>
        <button class="icon" :aria-label="tr('Close')" @click="closeDialog(columnDialog)"><Icon name="close" /></button>
      </header>
      <NotificationRulesView v-if="columnAction.mode === 'rules'" :column-id="columnAction.column.id" />
      <form v-else @submit.prevent="saveColumn">
        <label>{{ tr('Column name') }}<input v-model="columnName" autofocus required maxlength="80" /></label>
        <label class="row mt-4">
          <input v-model="marksCompleted" type="checkbox" aria-describedby="completion-help" />
          {{ tr('Marks task as completed') }}
        </label>
        <p id="completion-help" class="mt-1 text-sm">{{ tr('When checked, all current and future tasks in this column count as complete.') }}</p>
        <p v-if="columnError" role="alert">{{ columnError }}</p>
        <div class="row end">
          <button type="button" @click="closeDialog(columnDialog)">{{ tr('Cancel') }}</button>
          <button class="primary" :disabled="busy || !columnName.trim()">{{ columnAction.mode === 'add' ? tr('Add column') : tr('Save') }}</button>
        </div>
      </form>
    </dialog>
    <FlowToast v-if="notice" :key="notice" :message="notice" @dismiss="notice = ''" />
  </div>
</template>

<style scoped src="../People/flows.css"></style>
<style scoped src="./ministryTasks.css"></style>
