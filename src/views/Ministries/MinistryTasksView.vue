<script setup lang="ts">
import { computed, inject, nextTick, ref, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import { useRoute, useRouter } from 'vue-router'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import NotificationRulesView from '@/views/NotificationRulesView.vue'

type Column = { id: number; name: string; position: number }
type Card = {
  id: number
  columnId: number
  title: string
  description: string
  assigneePersonId: number | null
  assigneeName: string | null
  dueOn: string | null
  position: number
  version: number
}
type Person = { id: number; name: string }
type Comment = { id: number; author: string; body: string; at: string }
type Board = {
  ministryId: number
  name: string
  canManage: boolean
  canMove: boolean
  columns: Column[]
  cards: Card[]
  people: Person[]
}

const axios = inject<AxiosInstance>('axios')!
const route = useRoute()
const router = useRouter()
const ministryId = computed(() => Number(route.params.ministryId))
const board = ref<Board | null>(null)
const loading = ref(true)
const failed = ref(false)
const error = ref('')
const search = ref('')
const compact = ref(true)
const dragging = ref<Card | null>(null)
const opened = ref<Card | null>(null)
const comments = ref<Comment[]>([])
const comment = ref('')
const adding = ref(false)
const title = ref('')
const description = ref('')
const assignee = ref<number | ''>('')
const dueOn = ref('')
const columnName = ref('')
const busy = ref(false)
const detail = ref<HTMLDialogElement | null>(null)
const rulesFor = ref<Column | null>(null)
const rulesDialog = ref<HTMLDialogElement | null>(null)

const visibleCards = computed(() => {
  const words = search.value.trim().toLocaleLowerCase()
  return (board.value?.cards ?? []).filter(card => !words || `${card.title} ${card.description} ${card.assigneeName ?? ''}`.toLocaleLowerCase().includes(words))
})

const cardsIn = (columnId: number) => visibleCards.value.filter(card => card.columnId === columnId)

async function load() {
  loading.value = true
  failed.value = false
  error.value = ''
  try {
    const ministry = (await axios.get(`/departments/${ministryId.value}`)).data
    if (ministry?.tasksEnabled !== true) {
      await router.replace({ name: 'ministry', params: { id: ministryId.value } })
      return
    }
    board.value = (await axios.get(`/ministry-tasks/${ministryId.value}`)).data
  } catch {
    failed.value = true
    board.value = null
  } finally {
    loading.value = false
  }
}

async function refresh() {
  board.value = (await axios.get(`/ministry-tasks/${ministryId.value}`)).data
}

async function move(card: Card, columnId: number) {
  if (!board.value?.canMove || card.columnId === columnId || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await axios.put(`/ministry-tasks/${ministryId.value}/cards/${card.id}`, { columnId, version: card.version })
    await refresh()
    if (opened.value?.id === card.id) opened.value = board.value?.cards.find(row => row.id === card.id) ?? null
  } catch (err) {
    error.value = messageOf(err, "Couldn't move that task.")
  } finally {
    busy.value = false
    dragging.value = null
  }
}

async function createCard() {
  if (!title.value.trim() || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await axios.post(`/ministry-tasks/${ministryId.value}/cards`, {
      title: title.value.trim(),
      description: description.value.trim(),
      assigneePersonId: assignee.value || null,
      dueOn: dueOn.value || null,
    })
    title.value = description.value = dueOn.value = ''
    assignee.value = ''
    adding.value = false
    await refresh()
  } catch (err) {
    error.value = messageOf(err, "Couldn't add that task.")
  } finally {
    busy.value = false
  }
}

async function saveCard() {
  if (!opened.value || !board.value?.canManage || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await axios.put(`/ministry-tasks/${ministryId.value}/cards/${opened.value.id}`, {
      title: opened.value.title,
      description: opened.value.description,
      assigneePersonId: opened.value.assigneePersonId,
      dueOn: opened.value.dueOn || null,
      columnId: opened.value.columnId,
      version: opened.value.version,
    })
    await refresh()
    opened.value = board.value?.cards.find(card => card.id === opened.value?.id) ?? null
  } catch (err) {
    error.value = messageOf(err, "Couldn't save that task.")
  } finally {
    busy.value = false
  }
}

async function addColumn() {
  if (!columnName.value.trim() || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await axios.post(`/ministry-tasks/${ministryId.value}/columns`, { name: columnName.value.trim() })
    columnName.value = ''
    await refresh()
  } catch (err) {
    error.value = messageOf(err, "Couldn't add that column.")
  } finally {
    busy.value = false
  }
}

async function renameColumn(column: Column, name: string) {
  if (!board.value?.canManage || !name.trim() || name.trim() === column.name) return
  try {
    await axios.put(`/ministry-tasks/${ministryId.value}/columns/${column.id}`, { name: name.trim() })
    await refresh()
  } catch (err) {
    error.value = messageOf(err, "Couldn't rename that column.")
  }
}

async function openCard(card: Card) {
  opened.value = { ...card }
  comments.value = (await axios.get(`/ministry-tasks/${ministryId.value}/cards/${card.id}/comments`)).data
  await nextTick()
  if (detail.value?.showModal) detail.value.showModal()
  else detail.value?.setAttribute('open', '')
}

function closeCard() {
  if (detail.value?.close) detail.value.close()
  else opened.value = null
}

async function openRules(column: Column) {
  rulesFor.value = column
  await nextTick()
  if (rulesDialog.value?.showModal) rulesDialog.value.showModal()
  else rulesDialog.value?.setAttribute('open', '')
}

function closeRules() {
  if (rulesDialog.value?.close) rulesDialog.value.close()
  else rulesFor.value = null
}

async function addComment() {
  if (!opened.value || !comment.value.trim()) return
  const saved = (await axios.post(`/ministry-tasks/${ministryId.value}/cards/${opened.value.id}/comments`, { body: comment.value.trim() })).data
  comments.value = [...comments.value, saved]
  comment.value = ''
}

function messageOf(err: unknown, fallback: string) {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

watch(ministryId, () => { void load() }, { immediate: true })
</script>

<template>
  <LoadingIndicator v-if="loading" label="Loading ministry tasks…" />
  <div v-else class="tasks app-page">
    <div class="app-page-header">
      <router-link class="inline-flex shrink-0 text-gray-600 no-underline hover:text-sky-600"
        :to="{ name: 'ministry', params: { id: ministryId } }" aria-label="Back to ministry">
        <svg class="h-6 w-6" viewBox="0 0 24 24"><path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z"></path></svg>
      </router-link>
      <h1 class="grow min-w-0 break-words">{{ board ? board.name + ' · Ministry Tasks' : 'Ministry Tasks' }}</h1>
      <button v-if="board?.canManage" class="primary" type="button" @click="adding = !adding">{{ adding ? 'Cancel' : 'Add task' }}</button>
    </div>
    <div class="app-page-section board-body">
      <p v-if="failed" class="warn" role="alert">Couldn't load this board. <button type="button" class="link" @click="load">Try again</button></p>
      <p v-if="error" class="warn" role="alert">{{ error }}</p>
      <template v-if="board">
        <form v-if="adding" class="surface composer" @submit.prevent="createCard">
          <label>Title<input v-model="title" required maxlength="160" /></label>
          <label>Description<textarea v-model="description" rows="3" /></label>
          <label>Assignee
            <select v-model="assignee">
              <option value="">Unassigned</option>
              <option v-for="person in board.people" :key="person.id" :value="person.id">{{ person.name }}</option>
            </select>
          </label>
          <label>Due date<input v-model="dueOn" type="date" /></label>
          <button class="primary" :disabled="busy">Add task</button>
        </form>
        <div class="toolbar">
          <label class="search"><span class="sr-only">Search this board</span><input v-model="search" type="search" aria-label="Search board" placeholder="Search this board" /></label>
          <div class="modes" role="group" aria-label="Card display">
            <button type="button" :aria-pressed="compact" @click="compact = true">Compact</button>
            <button type="button" :aria-pressed="!compact" @click="compact = false">Detailed</button>
          </div>
        </div>
        <p v-if="board.canMove" class="hint">Drag a card to another column. Open a card to read comments.</p>
        <div class="board" :class="{ dense: compact }">
          <section v-for="column in board.columns" :key="column.id" class="lane"
            :class="{ drop: dragging && dragging.columnId !== column.id }"
            @dragover="board.canMove && $event.preventDefault()"
            @drop.prevent="dragging && move(dragging, column.id)">
            <header>
              <div class="split">
                <input v-if="board.canManage" class="column-name" :value="column.name" :aria-label="'Rename ' + column.name"
                  @change="renameColumn(column, ($event.target as HTMLInputElement).value)" />
                <h3 v-else>{{ column.name }}</h3>
                <span class="count">{{ cardsIn(column.id).length }}</span>
              </div>
              <button v-if="board.canManage" type="button" class="link rules" @click="openRules(column)">Rules</button>
            </header>
            <p v-if="!cardsIn(column.id).length" class="empty">{{ search ? 'No matches' : 'No tasks in this column' }}</p>
            <article v-for="card in cardsIn(column.id)" :key="card.id" class="surface card"
              :draggable="board.canMove && !busy"
              @dragstart="dragging = card" @dragend="dragging = null" @click="openCard(card)">
              <strong>{{ card.title }}</strong>
              <span v-if="card.assigneeName" class="owner">{{ card.assigneeName }}</span>
              <small v-if="!compact && card.dueOn">Due {{ card.dueOn }}</small>
              <p v-if="!compact && card.description" class="preview">{{ card.description }}</p>
            </article>
          </section>
        </div>
        <form v-if="board.canManage" class="add-column" @submit.prevent="addColumn">
          <label>New column<input v-model="columnName" maxlength="80" placeholder="Waiting" /></label>
          <button type="submit" :disabled="busy || !columnName.trim()">Add column</button>
        </form>
      </template>
    </div>

    <dialog v-if="rulesFor" ref="rulesDialog" class="detail rules-dialog" @close="rulesFor = null">
      <div class="surface">
        <header class="split">
          <h2>{{ rulesFor.name }} rules</h2>
          <button type="button" class="link" @click="closeRules">Close</button>
        </header>
        <NotificationRulesView :key="rulesFor.id" :column-id="rulesFor.id" />
      </div>
    </dialog>

    <dialog v-if="opened" ref="detail" class="detail" @close="opened = null">
      <form method="dialog" class="surface" @submit.prevent="saveCard">
        <header class="split">
          <h2>{{ board?.canManage ? 'Edit task' : opened.title }}</h2>
          <button type="button" class="link" @click="closeCard">Close</button>
        </header>
        <template v-if="board?.canManage">
          <label>Title<input v-model="opened.title" required /></label>
          <label>Description<textarea v-model="opened.description" rows="4" /></label>
          <label>Assignee
            <select v-model="opened.assigneePersonId">
              <option :value="null">Unassigned</option>
              <option v-for="person in board.people" :key="person.id" :value="person.id">{{ person.name }}</option>
            </select>
          </label>
          <label>Due date<input v-model="opened.dueOn" type="date" /></label>
        </template>
        <p v-else-if="opened.description">{{ opened.description }}</p>
        <label>Column
          <select :value="opened.columnId" @change="move(opened, Number(($event.target as HTMLSelectElement).value))">
            <option v-for="column in board?.columns" :key="column.id" :value="column.id">{{ column.name }}</option>
          </select>
        </label>
        <button v-if="board?.canManage" class="primary" :disabled="busy">Save task</button>
        <section>
          <h3>Comments</h3>
          <p v-if="!comments.length" class="empty">No comments yet.</p>
          <article v-for="row in comments" :key="row.id" class="comment">
            <strong>{{ row.author }}</strong>
            <p>{{ row.body }}</p>
          </article>
          <label>Add a comment<textarea v-model="comment" rows="3" /></label>
          <button type="button" :disabled="!comment.trim()" @click="addComment">Comment</button>
        </section>
      </form>
    </dialog>
  </div>
</template>

<style scoped src="../People/flows.css"></style>
<style scoped>
.tasks { --brand: #076b98; color: #1f3651; display: grid; gap: 16px; }
.board-body { display: grid; gap: 16px; padding-bottom: 2rem; }
.toolbar, .split, .modes { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.search { width: min(100%, 22rem); }
.board { display: flex; gap: 14px; overflow-x: auto; align-items: stretch; padding-bottom: 12px; }
.lane { flex: 0 0 280px; width: 280px; background: #f4f7fa; border: 1px solid #dce6ee; border-radius: 14px; padding: 12px; min-height: 280px; }
.lane.drop { outline: 2px solid #2689bc; }
.card { display: grid; gap: 6px; margin-top: 10px; cursor: pointer; }
.lane input.column-name { flex: 1; width: auto; font-weight: 700; font-size: 17px; border: 0; background: transparent; padding: 2px 0; min-height: 0; border-radius: 0; }
.composer, .detail form { display: grid; gap: 10px; }
.composer { width: min(100%, 28rem); }
.composer button, .detail form > button { justify-self: start; }
.composer input[type="date"], .detail input[type="date"] { width: auto; max-width: 16rem; }
.add-column { display: flex; align-items: end; gap: 10px; flex-wrap: wrap; width: min(100%, 28rem); }
.add-column label { flex: 1 1 12rem; }
.rules { margin-top: 8px; padding: 0; min-height: 0; border: 0; background: transparent; }
.detail { border: 0; background: transparent; width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 32px); margin: auto; padding: 0; overflow: auto; }
.rules-dialog { width: min(720px, calc(100vw - 32px)); }
.rules-dialog .surface { display: grid; gap: 12px; }
.detail::backdrop { background: #122d4466; }
.comment { border-top: 1px solid #e4edf3; padding-top: 8px; }
.hint, .empty, .preview { color: #556b81; }
</style>
