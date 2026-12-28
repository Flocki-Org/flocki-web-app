<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, inject, onMounted, ref } from 'vue'
import type { AxiosInstance } from 'axios'
import AvatarBadge from '@/components/AvatarBadge.vue'
import { shortDateTime, humanDate } from '@/utils/dates'
import Icon from '../People/FlowIcon.vue'
import { closeDialog, messageOf, showDialog, type Board, type Card, type TaskComment } from './ministryTasks'
import TrelloTaskStatus from './TrelloTaskStatus.vue'

const props = defineProps<{ board: Board; card?: Card; columnId: number }>()
const emit = defineEmits<{ saved: [card: Card, message: string]; close: [] }>()
const axios = inject<AxiosInstance>('axios')!
const base = `/ministry-tasks/${props.board.ministryId}/cards`
const url = props.card ? base + '/' + props.card.id : base
const dialog = ref<HTMLDialogElement>()
const current = ref(props.card)
const editing = ref(!current.value)
const fields = ref(draft())
const busy = ref(false)
const error = ref('')
const comments = ref<TaskComment[]>([])
const comment = ref('')
const commentError = ref('')
const loadingComments = ref(false)
const column = computed(() => props.board.columns.find(col => col.id === current.value?.columnId))

function draft() {
  return {
    title: current.value?.title ?? '',
    description: current.value?.description ?? '',
    columnId: current.value?.columnId ?? props.columnId,
    assigneePersonId: current.value?.assigneePersonId ?? null,
    dueOn: current.value?.dueOn ?? '',
  }
}

function cancelEdit() {
  if (!current.value) return closeDialog(dialog.value)
  fields.value = draft()
  editing.value = false
  error.value = ''
}

async function save() {
  if (!props.board.canManage || busy.value || !fields.value.title.trim()) return
  busy.value = true
  error.value = ''
  const { columnId, title, description, assigneePersonId, dueOn } = fields.value
  const details = { title: title.trim(), description: description.trim(), assigneePersonId, dueOn: dueOn || null }
  try {
    // Sending even an unchanged column makes the API append the card to that column.
    const { data } = current.value
      ? await axios.put<Card>(url, {
          ...details, version: current.value.version,
          ...(columnId !== current.value.columnId ? { columnId } : {}),
        })
      : await axios.post<Card>(base, { ...details, columnId })
    emit('saved', data, current.value ? 'Task saved' : 'Task added')
    closeDialog(dialog.value)
  } catch (err) {
    error.value = messageOf(err, "Couldn't save that task.")
  } finally {
    busy.value = false
  }
}

async function move(select: HTMLSelectElement) {
  const card = current.value
  const columnId = Number(select.value)
  if (!card || !props.board.canMove || busy.value || columnId === card.columnId) return
  busy.value = true
  error.value = ''
  try {
    const { data } = await axios.put<Card>(url, { columnId, version: card.version })
    current.value = data
    fields.value = draft()
    emit('saved', data, '')
  } catch (err) {
    select.value = String(card.columnId)
    error.value = messageOf(err, "Couldn't move that task.")
  } finally {
    busy.value = false
  }
}

async function loadComments() {
  loadingComments.value = true
  commentError.value = ''
  try {
    const { data } = await axios.get<TaskComment[]>(url + '/comments')
    comments.value = [...data].reverse()
  } catch {
    commentError.value = tr('Couldn\'t load comments.')
  } finally {
    loadingComments.value = false
  }
}

async function addComment() {
  const body = comment.value.trim()
  if (!body || busy.value || loadingComments.value) return
  busy.value = true
  error.value = ''
  try {
    const { data } = await axios.post<TaskComment>(url + '/comments', { body })
    comments.value.unshift(data)
    comment.value = ''
  } catch (err) {
    error.value = messageOf(err, "Couldn't post your comment.")
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  if (dialog.value) showDialog(dialog.value)
  if (current.value) void loadComments()
})
</script>

<template>
  <dialog ref="dialog" class="surface" aria-labelledby="task-title" @close="emit('close')">
    <header>
      <h2 id="task-title">{{ editing ? (current ? tr('Edit task') : tr('Add task')) : current?.title }}</h2>
      <button class="icon" :aria-label="tr('Close task')" @click="closeDialog(dialog)"><Icon name="close" /></button>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <form v-if="editing && board.canManage" @submit.prevent="save">
      <label>{{ tr('Title') }}<input v-model="fields.title" required maxlength="160" autofocus :placeholder="tr('What needs doing?')" /></label>
      <label>{{ tr('Description') }}<textarea v-model="fields.description" rows="3" :placeholder="tr('Add details…')" /></label>
      <div class="fields">
        <label>{{ tr('Assignee') }}
          <select v-model="fields.assigneePersonId">
            <option :value="null">{{ tr('Unassigned') }}</option>
            <option v-for="person in board.people" :key="person.id" :value="person.id">{{ person.name }}</option>
          </select>
        </label>
        <label>{{ tr('Due date') }}<input v-model="fields.dueOn" type="date" /></label>
      </div>
      <label>{{ tr('Column') }}
        <select v-model="fields.columnId" :disabled="!board.canMove && !!current">
          <option v-for="col in board.columns" :key="col.id" :value="col.id">{{ col.name }}{{ col.marksCompleted ? " ✓" : "" }}</option>
        </select>
      </label>
      <footer>
        <button type="button" @click="cancelEdit">{{ tr('Cancel') }}</button>
        <button class="primary" :disabled="busy || !fields.title.trim()">{{ current ? tr('Save task') : tr('Add task') }}</button>
      </footer>
    </form>
    <template v-else-if="current">
      <div class="row split summary">
        <span class="row">
          <AvatarBadge v-if="current.assigneeName" class="avatar" :name="current.assigneeName" :identity="current.assigneePersonId" />
          {{ current.assigneeName || tr('Unassigned') }}
        </span>
        <span v-if="current.dueOn" class="row"><Icon name="clock" />{{ tr('Due') }} {{ humanDate(current.dueOn) }}</span>
      </div>
      <p v-if="current.description" class="description">{{ current.description }}</p>
      <TrelloTaskStatus v-if="current.trello" class="trello-dialog-status" :trello="current.trello" />
      <div class="row split controls">
        <label v-if="board.canMove">{{ tr('Column') }}
          <select :value="current.columnId" :disabled="busy" @change="move($event.target as HTMLSelectElement)">
            <option v-for="col in board.columns" :key="col.id" :value="col.id">{{ col.name }}{{ col.marksCompleted ? " ✓" : "" }}</option>
          </select>
        </label>
        <span v-else>{{ column?.name }}</span>
        <button v-if="board.canManage" class="link" :disabled="busy" @click="editing = true">
          <Icon name="edit" />{{ tr('Edit task') }}
        </button>
      </div>
      <section>
        <h3>{{ tr('Comments') }}</h3>
        <form class="comment-form" @submit.prevent="addComment">
          <textarea v-model="comment" :aria-label="tr('Add a comment')" maxlength="4000" rows="2"
            :placeholder="tr('Write a comment…')" :disabled="busy" />
          <button v-if="comment.trim()" class="primary" :disabled="busy || loadingComments">{{ tr('Post comment') }}</button>
        </form>
        <p v-if="loadingComments" role="status">{{ tr('Loading comments…') }}</p>
        <p v-else-if="commentError" role="alert">{{ commentError }} <button class="link" @click="loadComments">{{ tr('Try again') }}</button></p>
        <p v-else-if="!comments.length" class="muted">{{ tr('No comments yet.') }}</p>
        <article v-for="row in comments" :key="row.id">
          <AvatarBadge class="avatar" :name="row.author" :identity="board.people.find(p => p.name === row.author)?.id" />
          <div>
            <div class="row"><strong>{{ row.author }}</strong><small>{{ shortDateTime(row.at) }}</small></div>
            <p>{{ row.body }}</p>
          </div>
        </article>
      </section>
    </template>
  </dialog>
</template>

<style scoped src="../People/flows.css"></style>
<style scoped>
dialog.surface {
  width: min(560px, calc(100vw - 24px));
  max-height: calc(100dvh - 32px);
  margin: auto;
  color: #1f3651;
}
dialog::backdrop { background: #122d4466; }
header, footer, article, .controls label { display: flex; gap: 12px; }
header { align-items: flex-start; justify-content: space-between; margin-bottom: 16px; }
header button { flex: none; }
footer { justify-content: flex-end; margin-top: 4px; }
form, .fields { display: grid; gap: 14px; }
.fields { grid-template-columns: 1.3fr 1fr; }
select { margin-top: 6px; }
.avatar { width: 30px; height: 30px; font-size: 12px; }
.summary { color: #556b81; font-size: 13px; }
.description, article p { white-space: pre-wrap; color: #324b64; }
.description { margin-top: 16px; }
.trello-dialog-status { display: flex; margin-top: 14px; }
.controls { margin-top: 18px; }
.controls label { align-items: center; }
.controls select { width: auto; max-width: 15rem; margin: 0; }
section { border-top: 1px solid #dce6ee; padding-top: 18px; margin-top: 20px; }
.comment-form { margin: 6px 0 16px; gap: 8px; }
.comment-form button { justify-self: end; }
article { margin-top: 16px; }
article p { margin-top: 3px; }
@media (max-width: 500px) {
  .fields { grid-template-columns: 1fr; }
  .controls select { max-width: 48vw; }
}
</style>
