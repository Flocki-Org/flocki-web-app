<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onMounted, ref, watch } from 'vue'
import { axios } from '@/axios'
import { trelloApi, trelloError, type TrelloBoard, type TrelloConnection, type TrelloMappingWorkspace, type TrelloWorkspace } from '@/api/trello'
import {
  DIRECTION_LABELS,
  allowsInbound,
  allowsOutbound,
  applyNameSuggestion,
  draftsFromSaved,
  payloadFromDrafts,
  setDraftColumn,
  setDraftDefault,
  setDraftOutbound,
  validateColumnMappings,
  type ColumnMappingDraft,
  type TrelloDirection,
} from '@/trelloMapping'

type MinistryOption = { id: number; name: string; tasksEnabled?: boolean; active?: boolean }
type Step = 'ministry' | 'board' | 'direction' | 'columns' | 'review'

const props = defineProps<{
  connections: TrelloConnection[]
  mappingId?: string | null
  mappedMinistryIds: number[]
}>()

const emit = defineEmits<{
  close: []
  saved: [workspace: TrelloMappingWorkspace]
}>()

const liveConnections = computed(() => props.connections.filter(item =>
  item.id && ['connected', 'degraded', 'paused'].includes(item.status)))

const step = ref<Step>(props.mappingId ? 'columns' : 'ministry')
const busy = ref(false)
const error = ref('')
const ministries = ref<MinistryOption[]>([])
const ministriesError = ref('')
const connectionId = ref(liveConnections.value[0]?.id || '')
const ministryId = ref('')
const workspaceId = ref('')
const boardId = ref('')
const direction = ref<TrelloDirection>('bidirectional')
const boards = ref<TrelloBoard[]>([])
const workspaces = ref<TrelloWorkspace[]>([])
const boardsError = ref('')
const workspace = ref<TrelloMappingWorkspace | null>(null)
const drafts = ref<ColumnMappingDraft[]>([])
const heading = ref<HTMLElement | null>(null)

const steps: { key: Step; label: string }[] = [
  { key: 'ministry', get label() { return tr('Ministry board') } },
  { key: 'board', label: 'Trello board' },
  { key: 'direction', get label() { return tr('Direction') } },
  { key: 'columns', get label() { return tr('Columns') } },
  { key: 'review', get label() { return tr('Review') } },
]

const availableMinistries = computed(() => ministries.value.filter(item =>
  item.tasksEnabled === true && item.active !== false && !props.mappedMinistryIds.includes(item.id)))
const selectedMinistry = computed(() => ministries.value.find(item => String(item.id) === ministryId.value) || null)
const selectedBoard = computed(() => boards.value.find(item => item.id === boardId.value) || null)
const visibleBoards = computed(() => {
  if (!workspaceId.value) return boards.value.filter(item => !item.closed)
  const workspaceBoards = workspaces.value.find(item => item.id === workspaceId.value)?.boards ?? []
  return boards.value.filter(item => workspaceBoards.includes(item.id) && !item.closed)
})
const inbound = computed(() => allowsInbound(direction.value))
const outbound = computed(() => allowsOutbound(direction.value))
const validationError = computed(() => {
  if (!workspace.value) return null
  return validateColumnMappings(direction.value, drafts.value, workspace.value.trelloLists, workspace.value.localColumns)
})
const mappedDrafts = computed(() => payloadFromDrafts(drafts.value))
const unmappedLists = computed(() => {
  if (!workspace.value) return []
  const mapped = new Set(mappedDrafts.value.map(item => item.trelloListId))
  return workspace.value.trelloLists.filter(item => !mapped.has(item.id))
})
const unmappedColumns = computed(() => {
  if (!workspace.value) return []
  const mapped = new Set(mappedDrafts.value.map(item => item.localColumnId))
  return workspace.value.localColumns.filter(item => !mapped.has(item.id))
})
const ministryName = (id: number) => ministries.value.find(item => item.id === id)?.name || `Ministry ${id}`
const columnName = (id: number) => workspace.value?.localColumns.find(item => item.id === id)?.name || `Column ${id}`
const listName = (id: string) => workspace.value?.trelloLists.find(item => item.id === id)?.name || id

function focusHeading() {
  heading.value?.focus()
}

async function loadMinistries() {
  ministriesError.value = ''
  try {
    const { data } = await axios.get<MinistryOption[]>('/departments')
    ministries.value = Array.isArray(data) ? data : []
  } catch {
    ministries.value = []
    ministriesError.value = tr('Could not load ministry boards.')
  }
}

async function loadBoards() {
  if (!connectionId.value) return
  boardsError.value = ''
  try {
    const result = await trelloApi.boards(connectionId.value)
    boards.value = result.boards ?? []
    workspaces.value = result.workspaces ?? []
    if (workspaceId.value && !workspaces.value.some(item => item.id === workspaceId.value)) workspaceId.value = ''
    if (boardId.value && !boards.value.some(item => item.id === boardId.value)) boardId.value = ''
  } catch (err) {
    boards.value = []
    workspaces.value = []
    boardsError.value = trelloError(err, 'Could not load Trello boards.').message
  }
}

async function loadWorkspace(mappingId: string) {
  busy.value = true
  error.value = ''
  try {
    workspace.value = await trelloApi.mapping(mappingId)
    direction.value = workspace.value.direction
    connectionId.value = workspace.value.connectionId
    ministryId.value = String(workspace.value.ministryId)
    boardId.value = workspace.value.trelloBoardId
    drafts.value = draftsFromSaved(workspace.value.trelloLists, workspace.value.columns, workspace.value.direction)
  } catch (err) {
    error.value = trelloError(err, 'Could not load this board mapping.').message
  } finally {
    busy.value = false
  }
}

function applySuggestion(localColumnId: number, trelloListId: string) {
  drafts.value = applyNameSuggestion(drafts.value, { localColumnId, trelloListId }, direction.value)
}

function changeColumn(listId: string, value: string) {
  drafts.value = setDraftColumn(drafts.value, listId, value ? Number(value) : null, direction.value)
}

function changeOutbound(listId: string, enabled: boolean) {
  drafts.value = setDraftOutbound(drafts.value, listId, enabled)
}

function changeDefault(listId: string) {
  drafts.value = setDraftDefault(drafts.value, listId)
}

function changeInbound(listId: string, enabled: boolean) {
  drafts.value = drafts.value.map(draft => draft.trelloListId === listId ? { ...draft, inboundEnabled: enabled } : draft)
}

async function createDraft() {
  if (!connectionId.value || !ministryId.value || !boardId.value) return
  busy.value = true
  error.value = ''
  try {
    const created = await trelloApi.createMapping({
      connectionId: connectionId.value,
      ministryId: Number(ministryId.value),
      trelloBoardId: boardId.value,
      direction: direction.value,
    })
    await loadWorkspace(created.id)
    step.value = 'columns'
    focusHeading()
  } catch (err) {
    error.value = trelloError(err, 'Could not create this board mapping.').message
  } finally {
    busy.value = false
  }
}

async function saveDirectionIfNeeded() {
  if (!workspace.value || workspace.value.direction === direction.value) return
  const updated = await trelloApi.updateMapping(workspace.value.id, { direction: direction.value })
  workspace.value = { ...workspace.value, ...updated }
}

async function saveMappings() {
  if (!workspace.value) return
  const problem = validateColumnMappings(direction.value, drafts.value, workspace.value.trelloLists, workspace.value.localColumns)
  if (problem) {
    error.value = problem
    return
  }
  busy.value = true
  error.value = ''
  try {
    await saveDirectionIfNeeded()
    const saved = await trelloApi.saveColumns(workspace.value.id, workspace.value.mappingRevision, payloadFromDrafts(drafts.value))
    workspace.value = saved
    drafts.value = draftsFromSaved(saved.trelloLists, saved.columns, saved.direction)
    emit('saved', saved)
  } catch (err) {
    error.value = trelloError(err, 'Could not save column mappings.').message
  } finally {
    busy.value = false
  }
}

function go(next: Step) {
  error.value = ''
  step.value = next
  focusHeading()
}

async function nextFromMinistry() {
  if (!ministryId.value || !connectionId.value) return
  await loadBoards()
  go('board')
}

function nextFromBoard() {
  if (!boardId.value) return
  go('direction')
}

async function nextFromDirection() {
  if (workspace.value) {
    go('columns')
    return
  }
  await createDraft()
}

function nextFromColumns() {
  const problem = validationError.value
  if (problem) {
    error.value = problem
    return
  }
  go('review')
}

watch(connectionId, () => {
  boardId.value = ''
  workspaceId.value = ''
})

onMounted(async () => {
  await loadMinistries()
  if (props.mappingId) await loadWorkspace(props.mappingId)
  focusHeading()
})
</script>

<template>
  <section class="app-panel tr-card tr-wizard" aria-labelledby="trello-wizard-title">
    <div class="tr-section-header">
      <div>
        <p class="tr-eyebrow">{{ tr('Board mapping') }}</p>
        <h2 id="trello-wizard-title" ref="heading" tabindex="-1">
          {{ mappingId ? tr('Edit column mapping') : tr('Map a ministry board') }}
        </h2>
        <p class="tr-muted mt-1">{{ tr('One ministry board maps to one Trello board. Names are suggestions only.') }}</p>
      </div>
      <button type="button" class="tr-btn" :disabled="busy" @click="emit('close')">{{ tr('Close') }}</button>
    </div>

    <ol class="tr-steps mt-4" :aria-label="tr('Mapping wizard progress')">
      <li v-for="(item, index) in steps" :key="item.key" :class="{ 'tr-step-done': steps.findIndex(entry => entry.key === step) > index, 'tr-step-current': item.key === step }">
        <span class="tr-step-number" aria-hidden="true">{{ index + 1 }}</span>
        <span>{{ item.label }}</span>
      </li>
    </ol>

    <p v-if="error" role="alert" class="tr-alert mt-4" data-tone="danger">{{ error }}</p>

    <div v-if="step === 'ministry'" class="tr-form">
      <p class="tr-muted">{{ tr('Choose the Flocki ministry board to connect. Boards that already have a Trello mapping stay hidden.') }}</p>
      <label v-if="liveConnections.length > 1" for="trello-wizard-connection" class="tr-label">{{ tr('Trello connection') }}</label>
      <select v-if="liveConnections.length > 1" id="trello-wizard-connection" v-model="connectionId" class="app-field tr-input">
        <option v-for="connection in liveConnections" :key="connection.id!" :value="connection.id!">
          {{ connection.displayName || connection.username || 'Trello account' }}
        </option>
      </select>
      <p v-if="ministriesError" class="tr-alert" data-tone="danger">{{ ministriesError }}</p>
      <label for="trello-wizard-ministry" class="tr-label">{{ tr('Ministry board') }}</label>
      <select id="trello-wizard-ministry" v-model="ministryId" name="trello-ministry" class="app-field tr-input">
        <option value="">{{ tr('Choose a ministry board') }}</option>
        <option v-for="ministry in availableMinistries" :key="ministry.id" :value="String(ministry.id)">{{ ministry.name }}</option>
      </select>
      <p v-if="!availableMinistries.length && !ministriesError" class="tr-help">{{ tr('No unmapped ministry boards with tasks enabled are available.') }}</p>
      <div class="tr-actions">
        <button type="button" class="tr-btn tr-primary" :disabled="busy || !ministryId || !connectionId" @click="nextFromMinistry">{{ tr('Continue') }}</button>
      </div>
    </div>

    <div v-else-if="step === 'board'" class="tr-form">
      <p class="tr-muted">{{ tr('Choose an open Trello board. Workspaces come from the authorised account’s boards.') }}</p>
      <p v-if="boardsError" class="tr-alert" data-tone="danger">{{ boardsError }}</p>
      <label for="trello-wizard-workspace" class="tr-label">{{ tr('Workspace') }}</label>
      <select id="trello-wizard-workspace" v-model="workspaceId" class="app-field tr-input">
        <option value="">{{ tr('All workspaces') }}</option>
        <option v-for="item in workspaces" :key="item.id" :value="item.id">{{ item.name || item.id }}</option>
      </select>
      <label for="trello-wizard-board" class="tr-label">{{ tr('Trello board') }}</label>
      <select id="trello-wizard-board" v-model="boardId" name="trello-board" class="app-field tr-input">
        <option value="">{{ tr('Choose a Trello board') }}</option>
        <option v-for="board in visibleBoards" :key="board.id" :value="board.id">{{ board.name || board.id }}</option>
      </select>
      <div class="tr-actions">
        <button type="button" class="tr-btn" :disabled="busy" @click="go('ministry')">{{ tr('Back') }}</button>
        <button type="button" class="tr-btn tr-primary" :disabled="busy || !boardId" @click="nextFromBoard">{{ tr('Continue') }}</button>
      </div>
    </div>

    <div v-else-if="step === 'direction'" class="tr-form">
      <p class="tr-muted">{{ tr('Direction controls whether Flocki imports lists, writes to Trello, or both. You can change this later.') }}</p>
      <fieldset class="tr-direction">
        <legend class="tr-label">{{ tr('Sync direction') }}</legend>
        <label v-for="value in (['bidirectional', 'import_only', 'export_only'] as TrelloDirection[])" :key="value" class="tr-check">
          <input v-model="direction" type="radio" name="trello-direction" :value="value" />
          <span>{{ DIRECTION_LABELS[value] }}</span>
        </label>
      </fieldset>
      <p class="tr-help">{{ tr('Trello board members can indirectly edit synced tasks. Confidential boards should stay unmapped.') }}</p>
      <div class="tr-actions">
        <button v-if="!workspace" type="button" class="tr-btn" :disabled="busy" @click="go('board')">{{ tr('Back') }}</button>
        <button type="button" class="tr-btn tr-primary" :disabled="busy" @click="nextFromDirection">
          {{ workspace ? tr('Continue') : tr('Create draft mapping') }}
        </button>
      </div>
    </div>

    <div v-else-if="step === 'columns'" class="tr-stack">
      <p class="tr-muted">
        {{ tr('Map Trello lists to Flocki columns by permanent IDs. Several lists can share one column. Leave lists or columns unmapped if they should stay out of sync.') }}
      </p>
      <p v-if="workspace" class="tr-help">
        {{ ministryName(workspace.ministryId) }} · {{ workspace.trelloBoardName || workspace.trelloBoardId }} · {{ DIRECTION_LABELS[workspace.direction] }}
      </p>
      <div v-if="workspace?.suggestions.length" class="tr-suggestions">
        <p class="font-semibold">{{ tr('Name suggestions') }}</p>
        <p class="tr-help">{{ tr('These matches are not applied until you choose them.') }}</p>
        <ul>
          <li v-for="suggestion in workspace.suggestions" :key="suggestion.localColumnId + suggestion.trelloListId">
            <span>{{ columnName(suggestion.localColumnId) }} ↔ {{ listName(suggestion.trelloListId) }}</span>
            <button type="button" class="tr-btn tr-small" :disabled="busy" @click="applySuggestion(suggestion.localColumnId, suggestion.trelloListId)">
              {{ tr('Use suggestion') }}
            </button>
          </li>
        </ul>
      </div>
      <div class="tr-map-table" role="table" :aria-label="tr('Column mappings')">
        <div class="tr-map-head" role="row">
          <span role="columnheader">{{ tr('Trello list') }}</span>
          <span role="columnheader">{{ tr('Flocki column') }}</span>
          <span v-if="inbound" role="columnheader">{{ tr('Inbound') }}</span>
          <span v-if="outbound" role="columnheader">{{ tr('Outbound') }}</span>
          <span v-if="outbound" role="columnheader">{{ tr('Default outbound') }}</span>
        </div>
        <div v-for="draft in drafts" :key="draft.trelloListId" class="tr-map-row" role="row">
          <div role="cell">
            <strong>{{ listName(draft.trelloListId) }}</strong>
            <p v-if="workspace?.trelloLists.find(item => item.id === draft.trelloListId)?.closed" class="tr-help">{{ tr('Closed list') }}</p>
          </div>
          <div role="cell">
            <label class="sr-only" :for="'map-column-' + draft.trelloListId">{{ tr('Flocki column for') }} {{ listName(draft.trelloListId) }}</label>
            <select
              :id="'map-column-' + draft.trelloListId"
              class="app-field tr-input"
              :value="draft.localColumnId ?? ''"
              :disabled="busy"
              @change="changeColumn(draft.trelloListId, ($event.target as HTMLSelectElement).value)"
            >
              <option value="">{{ tr('Unmapped') }}</option>
              <option v-for="column in workspace?.localColumns || []" :key="column.id" :value="String(column.id)">
                {{ column.name }}{{ column.marksCompleted ? tr(' (completed)') : '' }}
              </option>
            </select>
          </div>
          <div v-if="inbound" role="cell">
            <label class="tr-check">
              <input type="checkbox" :checked="draft.inboundEnabled" :disabled="busy || draft.localColumnId == null" @change="changeInbound(draft.trelloListId, ($event.target as HTMLInputElement).checked)" />
              <span>{{ tr('Import') }}</span>
            </label>
          </div>
          <div v-if="outbound" role="cell">
            <label class="tr-check">
              <input type="checkbox" :checked="draft.outboundEnabled" :disabled="busy || draft.localColumnId == null || !!workspace?.trelloLists.find(item => item.id === draft.trelloListId)?.closed" @change="changeOutbound(draft.trelloListId, ($event.target as HTMLInputElement).checked)" />
              <span>{{ tr('Write') }}</span>
            </label>
          </div>
          <div v-if="outbound" role="cell">
            <label class="tr-check">
              <input type="radio" :name="'default-' + (draft.localColumnId ?? draft.trelloListId)" :checked="draft.defaultOutbound" :disabled="busy || draft.localColumnId == null || !draft.outboundEnabled" @change="changeDefault(draft.trelloListId)" />
              <span>{{ tr('Default') }}</span>
            </label>
          </div>
        </div>
      </div>
      <p v-if="unmappedLists.length" class="tr-help">{{ tr('Unmapped lists:') }} {{ unmappedLists.map(item => item.name || item.id).join(', ') }}</p>
      <p v-if="unmappedColumns.length" class="tr-help">{{ tr('Unmapped columns:') }} {{ unmappedColumns.map(item => item.name).join(', ') }}</p>
      <p v-if="validationError" class="tr-alert" data-tone="warning">{{ validationError }}</p>
      <div class="tr-actions">
        <button type="button" class="tr-btn" :disabled="busy" @click="go('direction')">{{ tr('Back') }}</button>
        <button type="button" class="tr-btn tr-primary" :disabled="busy" @click="nextFromColumns">{{ tr('Review mapping') }}</button>
      </div>
    </div>

    <div v-else class="tr-stack">
      <p class="tr-muted">{{ tr('Review the mapping before saving. Saving stores the draft. Task sync is not started in this step.') }}</p>
      <dl class="tr-metadata">
        <div><dt>{{ tr('Ministry board') }}</dt><dd>{{ selectedMinistry?.name || (workspace ? ministryName(workspace.ministryId) : '—') }}</dd></div>
        <div><dt>{{ tr('Trello board') }}</dt><dd>{{ selectedBoard?.name || workspace?.trelloBoardName || boardId }}</dd></div>
        <div><dt>{{ tr('Direction') }}</dt><dd>{{ DIRECTION_LABELS[direction] }}</dd></div>
        <div><dt>{{ tr('Mapped lists') }}</dt><dd>{{ mappedDrafts.length }}</dd></div>
      </dl>
      <ul class="tr-review-list">
        <li v-for="item in mappedDrafts" :key="item.trelloListId">
          {{ listName(item.trelloListId) }} → {{ columnName(item.localColumnId) }}
          <span class="tr-help">
            {{ item.inboundEnabled ? 'inbound' : tr('no inbound') }}
            · {{ item.outboundEnabled ? (item.defaultOutbound ? tr('default outbound') : 'outbound') : tr('no outbound') }}
          </span>
        </li>
      </ul>
      <p v-if="unmappedLists.length" class="tr-help">{{ tr('Unmapped lists stay valid:') }} {{ unmappedLists.map(item => item.name || item.id).join(', ') }}</p>
      <div class="tr-actions">
        <button type="button" class="tr-btn" :disabled="busy" @click="go('columns')">{{ tr('Back') }}</button>
        <button type="button" class="tr-btn tr-primary" :disabled="busy" @click="saveMappings">{{ tr('Save mapping') }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.tr-card { padding: 22px; min-width: 0; }
.tr-card h2 { font-size: 18px; font-weight: 650; line-height: 1.35; color: #1e293b; }
.tr-section-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.tr-muted { color: #64748b; font-size: 14px; line-height: 1.55; }
.tr-help { color: #64748b; font-size: 12.5px; line-height: 1.5; }
.tr-eyebrow { font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: .075em; text-transform: uppercase; margin-bottom: 5px; }
.tr-steps { display: flex; align-items: center; flex: 1; gap: 14px; list-style: none; min-width: 0; margin: 0; padding: 0; }
.tr-steps li { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: #64748b; flex: 1; min-width: 0; }
.tr-steps li:not(:last-child)::after { content: ""; flex: 1; height: 1px; background: #e2e8f0; margin-left: 4px; }
.tr-step-number { flex: none; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; color: #475569; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 12px; }
.tr-step-done .tr-step-number { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
.tr-step-current .tr-step-number { background: #e0f2fe; border-color: #7dd3fc; color: #075985; }
.tr-stack { display: grid; gap: 16px; min-width: 0; margin-top: 16px; }
.tr-form { display: flex; flex-direction: column; gap: 8px; margin-top: 20px; min-width: 0; }
.tr-label { font-size: 13px; color: #334155; font-weight: 650; }
.tr-input { min-height: 43px; min-width: 0; max-width: 100%; border-radius: 8px; font-size: 14px; }
.tr-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.tr-btn { min-height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; padding: 8px 14px; background: white; color: #334155; border-radius: 8px; border: 1px solid #dbe2ea; font-size: 13px; font-weight: 650; cursor: pointer; }
.tr-btn:disabled { color: #94a3b8; cursor: not-allowed; opacity: .7; }
.tr-primary { background: #0369a1; border-color: #0369a1; color: white; }
.tr-small { min-height: 34px; padding: 6px 10px; font-size: 12px; }
.tr-alert { border-radius: 9px; padding: 12px 14px; color: #334155; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 13px; line-height: 1.5; }
.tr-alert[data-tone="warning"] { color: #92400e; background: #fffbeb; border-color: #fde68a; }
.tr-alert[data-tone="danger"] { color: #991b1b; background: #fef2f2; border-color: #fecaca; }
.tr-check { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #334155; }
.tr-direction { display: grid; gap: 8px; border: 0; padding: 0; margin: 0; }
.tr-suggestions { border: 1px solid #bae6fd; background: #f0f9ff; padding: 14px; border-radius: 10px; }
.tr-suggestions ul { list-style: none; padding: 0; margin: 10px 0 0; display: grid; gap: 8px; }
.tr-suggestions li { display: flex; justify-content: space-between; gap: 8px; align-items: center; flex-wrap: wrap; }
.tr-map-table { display: grid; gap: 8px; }
.tr-map-head, .tr-map-row { display: grid; grid-template-columns: minmax(0,1.1fr) minmax(0,1.3fr) repeat(3, minmax(0,.7fr)); gap: 8px; align-items: center; }
.tr-map-head { font-size: 12px; font-weight: 650; color: #64748b; }
.tr-map-row { padding: 10px 0; border-top: 1px solid #e2e8f0; }
.tr-metadata { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px; font-size: 13px; }
.tr-metadata dt { color: #64748b; margin-bottom: 3px; font-size: 12px; }
.tr-review-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; font-size: 13px; }
@media (max-width: 700px) {
  .tr-card { padding: 17px; }
  .tr-steps { gap: 9px; }
  .tr-steps li { flex-direction: column; align-items: flex-start; gap: 6px; font-size: 11px; }
  .tr-steps li::after { display: none; }
  .tr-actions .tr-btn { flex: 1; }
  .tr-input { font-size: 16px; }
  .tr-map-head { display: none; }
  .tr-map-row { grid-template-columns: minmax(0,1fr); }
  .tr-metadata { grid-template-columns: minmax(0,1fr); }
}
</style>
