<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  jobIsOpen,
  trelloApi,
  trelloError,
  type TrelloBoardMapping,
  type TrelloPreview,
  type TrelloPreviewDecision,
  type TrelloSyncJob,
} from '@/api/trello'
import {
  BASELINE_LABELS,
  INITIAL_MODE_LABELS,
  allowedModes,
  decisionForCard,
  defaultBaseline,
  previewReadyToActivate,
  unresolvedDuplicates,
  upsertDecision,
} from '@/trelloPreview'

const props = defineProps<{ mapping: TrelloBoardMapping }>()
const emit = defineEmits<{ close: []; activated: [job: TrelloSyncJob] }>()

const mode = ref(allowedModes(props.mapping.direction)[0] || 'map')
const baseline = ref(defaultBaseline(props.mapping.direction))
const decisions = ref<TrelloPreviewDecision[]>([])
const preview = ref<TrelloPreview | null>(null)
const job = ref<TrelloSyncJob | null>(null)
const confirmed = ref(false)
const previewStale = ref(false)
const busy = ref(false)
const error = ref('')
const pollTimer = ref<number | null>(null)

const modes = computed(() => allowedModes(props.mapping.direction))
const pendingDuplicates = computed(() => preview.value ? unresolvedDuplicates(preview.value, decisions.value) : [])
const canActivate = computed(() => previewReadyToActivate(preview.value, decisions.value, confirmed.value) && !previewStale.value && !jobIsOpen(job.value))
watch([mode, baseline], () => {
  previewStale.value = true
  confirmed.value = false
  // A baseline decision is part of the approved preview.
  decisions.value = decisions.value.map(item => item.action === 'link'
    ? { ...item, baseline: baseline.value } : item)
})

const progressLabel = computed(() => {
  if (!job.value) return ''
  const done = job.value.progress?.done ?? 0
  const total = job.value.progress?.total ?? 0
  return `${job.value.status} · ${done}/${total || '—'}`
})

function cardDecision(cardId: string) {
  return decisionForCard(decisions.value, cardId)
}

function chooseDuplicate(cardId: string, action: 'link' | 'keep_both' | 'exclude', localTaskId?: number) {
  decisions.value = upsertDecision(decisions.value, {
    trelloCardId: cardId,
    localTaskId: action === 'link' ? localTaskId ?? null : null,
    action,
    baseline: baseline.value,
  })
  previewStale.value = true
  confirmed.value = false
}

function excludeCard(cardId: string) {
  decisions.value = upsertDecision(decisions.value, { trelloCardId: cardId, action: 'exclude' })
  previewStale.value = true
  confirmed.value = false
}

function excludeTask(taskId: number) {
  decisions.value = upsertDecision(decisions.value, { localTaskId: taskId, action: 'exclude' })
  previewStale.value = true
  confirmed.value = false
}

function rememberJob(next: TrelloSyncJob) {
  try {
    const stored = JSON.parse(sessionStorage.getItem('trello-jobs') || '[]') as Array<{ id: string; mappingId: string; kind: string }>
    const nextJobs = [{ id: next.id, mappingId: next.mappingId, kind: next.kind }, ...stored.filter(item => item.id !== next.id)].slice(0, 20)
    sessionStorage.setItem('trello-jobs', JSON.stringify(nextJobs))
  } catch { /* Storage may be disabled. */ }
}

async function buildPreview() {
  busy.value = true
  error.value = ''
  confirmed.value = false
  try {
    preview.value = await trelloApi.preview(props.mapping.id, {
      mode: mode.value,
      baseline: baseline.value,
      decisions: decisions.value,
    })
    decisions.value = preview.value.decisions?.items ?? decisions.value
    previewStale.value = false
  } catch (err) {
    preview.value = null
    error.value = trelloError(err, 'Could not build the import preview.').message
  } finally {
    busy.value = false
  }
}

async function pollJob(jobId: string) {
  try {
    job.value = await trelloApi.job(jobId)
    if (jobIsOpen(job.value)) {
      pollTimer.value = window.setTimeout(() => { void pollJob(jobId) }, 1500)
      return
    }
    if (job.value.status === 'done') emit('activated', job.value)
    if (job.value.lastError) error.value = job.value.lastError
  } catch (err) {
    error.value = trelloError(err, 'Could not read job progress.').message
  }
}

async function activate() {
  if (!preview.value || !canActivate.value) return
  busy.value = true
  error.value = ''
  try {
    const started = await trelloApi.activate(props.mapping.id, preview.value.previewId, preview.value.mappingRevision)
    job.value = started
    rememberJob(started)
    await pollJob(started.id)
  } catch (err) {
    error.value = trelloError(err, 'Could not activate this mapping.').message
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  if (props.mapping.status === 'draft' || props.mapping.status === 'importing') void buildPreview()
})
onUnmounted(() => {
  if (pollTimer.value) window.clearTimeout(pollTimer.value)
})
</script>

<template>
  <section class="app-panel tr-card" aria-labelledby="trello-preview-title">
    <div class="tr-section-header">
      <div>
        <p class="tr-eyebrow">{{ tr('Preview and activation') }}</p>
        <h2 id="trello-preview-title">{{ tr('Review planned creates, links, and exclusions') }}</h2>
        <p class="tr-muted mt-1">{{ tr('Title matches are candidates only. Link by ID, keep both, or exclude before activation.') }}</p>
      </div>
      <button type="button" class="tr-btn" :disabled="busy" @click="emit('close')">{{ tr('Close') }}</button>
    </div>

    <p v-if="error" role="alert" class="tr-alert mt-4" data-tone="danger">{{ error }}</p>

    <div class="tr-form">
      <label for="trello-preview-mode" class="tr-label">{{ tr('Initial sync mode') }}</label>
      <select id="trello-preview-mode" v-model="mode" class="app-field tr-input" :disabled="busy">
        <option v-for="item in modes" :key="item" :value="item">{{ INITIAL_MODE_LABELS[item] }}</option>
      </select>
      <label for="trello-preview-baseline" class="tr-label">{{ tr('Initial baseline') }}</label>
      <select id="trello-preview-baseline" v-model="baseline" class="app-field tr-input" :disabled="busy">
        <option value="trello">{{ BASELINE_LABELS.trello }}</option>
        <option value="flocki">{{ BASELINE_LABELS.flocki }}</option>
      </select>
      <div class="tr-actions">
        <button type="button" class="tr-btn" :disabled="busy" @click="buildPreview">{{ tr('Build preview') }}</button>
      </div>
    </div>

    <template v-if="preview">
      <dl class="tr-metadata">
        <div><dt>{{ tr('Creates') }}</dt><dd>{{ preview.creations.length }}</dd></div>
        <div><dt>{{ tr('Updates') }}</dt><dd>{{ preview.updates.length }}</dd></div>
        <div><dt>{{ tr('Title candidates') }}</dt><dd>{{ preview.duplicates.length }}</dd></div>
        <div><dt>{{ tr('Exclusions') }}</dt><dd>{{ preview.exclusions.length }}</dd></div>
      </dl>

      <div v-if="preview.privacy.length" class="tr-alert" data-tone="warning">
        <p class="font-semibold">{{ tr('Privacy implications') }}</p>
        <ul class="tr-plain-list">
          <li v-for="item in preview.privacy" :key="item">{{ item }}</li>
        </ul>
      </div>

      <div v-if="preview.duplicates.length" class="tr-stack">
        <h3>{{ tr('Title-duplicate candidates') }}</h3>
        <p class="tr-help">{{ tr('These cards share a title with a local task. They are not linked automatically.') }}</p>
        <article v-for="item in preview.duplicates" :key="item.trelloCardId" class="tr-dup">
          <p><strong>{{ item.title || item.trelloCardId }}</strong></p>
          <p class="tr-help">{{ tr('Choose the matching Flocki task, or keep the two tasks separate.') }}</p>
          <div class="tr-actions">
            <button
              v-for="taskId in item.localTaskIds"
              :key="taskId"
              type="button"
              class="tr-btn tr-small"
              :class="{ 'tr-primary': cardDecision(item.trelloCardId)?.action === 'link' && cardDecision(item.trelloCardId)?.localTaskId === taskId }"
              :disabled="busy"
              @click="chooseDuplicate(item.trelloCardId, 'link', taskId)"
            >
              {{ tr('Link to') }} {{ item.localTasks?.find(task => task.id === taskId)?.title || tr('task ') + taskId }}
              <span v-if="item.localTasks?.find(task => task.id === taskId)" class="tr-help">
                · {{ item.localTasks?.find(task => task.id === taskId)?.column || tr('No column') }}
                · {{ item.localTasks?.find(task => task.id === taskId)?.dueOn || tr('No due date') }}
                · #{{ taskId }}
              </span>
            </button>
            <button type="button" class="tr-btn tr-small" :disabled="busy" @click="chooseDuplicate(item.trelloCardId, 'keep_both')">{{ tr('Keep both') }}</button>
            <button type="button" class="tr-btn tr-small" :disabled="busy" @click="chooseDuplicate(item.trelloCardId, 'exclude')">{{ tr('Exclude') }}</button>
          </div>
        </article>
      </div>

      <div v-if="preview.creations.length" class="tr-stack">
        <h3>{{ tr('Planned creations') }}</h3>
        <ul class="tr-plain-list">
          <li v-for="(item, index) in preview.creations" :key="(item.trelloCardId || item.localTaskId || index) + '-' + item.side">
            {{ item.side === 'trello' ? tr('Export') : tr('Import') }} {{ item.title || item.trelloCardId || item.localTaskId }}
            <button v-if="item.trelloCardId" type="button" class="tr-btn tr-small" :disabled="busy" @click="excludeCard(item.trelloCardId)">{{ tr('Exclude card') }}</button>
            <button v-if="item.localTaskId" type="button" class="tr-btn tr-small" :disabled="busy" @click="excludeTask(item.localTaskId)">{{ tr('Exclude task') }}</button>
          </li>
        </ul>
      </div>

      <div v-if="preview.exclusions.length" class="tr-stack">
        <h3>{{ tr('Exclusions') }}</h3>
        <ul class="tr-plain-list">
          <li v-for="(item, index) in preview.exclusions" :key="index">
            {{ item.trelloCardId || (tr('Task ') + item.localTaskId) }} · {{ item.reason }}
          </li>
        </ul>
      </div>

      <p v-if="pendingDuplicates.length" class="tr-alert" data-tone="warning">{{ tr('Choose link, keep both, or exclude for every title candidate.') }}</p>
      <p v-if="previewStale" class="tr-alert" data-tone="warning">{{ tr('Rebuild the preview after changing decisions. Activation revalidates the last preview.') }}</p>
      <label class="tr-check">
        <input v-model="confirmed" type="checkbox" :disabled="busy" />
        <span>{{ tr('I understand Trello board members can edit synced tasks, and I have reviewed this preview.') }}</span>
      </label>
      <div class="tr-actions">
        <button type="button" class="tr-btn" :disabled="busy" @click="buildPreview">{{ tr('Rebuild preview with decisions') }}</button>
        <button type="button" class="tr-btn tr-primary" :disabled="busy || !canActivate" @click="activate">{{ tr('Activate mapping') }}</button>
      </div>
    </template>

    <div v-if="job" class="tr-alert mt-4" :data-tone="job.status === 'done' ? 'success' : job.lastError ? 'danger' : 'neutral'" role="status">
      <p class="font-semibold">{{ tr('Job') }} {{ job.kind }} · {{ progressLabel }}</p>
      <p v-if="job.progress?.created != null">{{ tr('Created') }} {{ job.progress.created }} {{ tr('· linked') }} {{ job.progress.linked ?? 0 }} {{ tr('· excluded') }} {{ job.progress.excluded ?? 0 }}</p>
      <p v-if="job.lastError">{{ job.lastError }}</p>
    </div>
  </section>
</template>

<style scoped>
.tr-card { padding: 22px; min-width: 0; }
.tr-card h2, .tr-card h3 { font-size: 18px; font-weight: 650; line-height: 1.35; color: #1e293b; }
.tr-card h3 { font-size: 15px; }
.tr-section-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.tr-muted { color: #64748b; font-size: 14px; line-height: 1.55; }
.tr-help { color: #64748b; font-size: 12.5px; line-height: 1.5; }
.tr-eyebrow { font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: .075em; text-transform: uppercase; margin-bottom: 5px; }
.tr-form { display: flex; flex-direction: column; gap: 8px; margin-top: 20px; min-width: 0; }
.tr-label { font-size: 13px; color: #334155; font-weight: 650; }
.tr-input { min-height: 43px; min-width: 0; max-width: 100%; border-radius: 8px; font-size: 14px; }
.tr-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.tr-btn { min-height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; padding: 8px 14px; background: white; color: #334155; border-radius: 8px; border: 1px solid #dbe2ea; font-size: 13px; font-weight: 650; cursor: pointer; }
.tr-btn:disabled { color: #94a3b8; cursor: not-allowed; opacity: .7; }
.tr-primary { background: #0369a1; border-color: #0369a1; color: white; }
.tr-small { min-height: 34px; padding: 6px 10px; font-size: 12px; }
.tr-alert { border-radius: 9px; padding: 12px 14px; color: #334155; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 13px; line-height: 1.5; }
.tr-alert[data-tone="success"] { color: #166534; background: #f0fdf4; border-color: #bbf7d0; }
.tr-alert[data-tone="warning"] { color: #92400e; background: #fffbeb; border-color: #fde68a; }
.tr-alert[data-tone="danger"] { color: #991b1b; background: #fef2f2; border-color: #fecaca; }
.tr-check { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #334155; margin-top: 12px; }
.tr-stack { display: grid; gap: 10px; margin-top: 16px; }
.tr-metadata { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px; font-size: 13px; margin-top: 16px; }
.tr-metadata dt { color: #64748b; margin-bottom: 3px; font-size: 12px; }
.tr-plain-list { list-style: none; padding: 0; margin: 8px 0 0; display: grid; gap: 8px; font-size: 13px; }
.tr-dup { border-top: 1px solid #e2e8f0; padding-top: 10px; }
.tr-dup .tr-btn { white-space: normal; text-align: left; justify-content: flex-start; }
@media (max-width: 700px) {
  .tr-card { padding: 17px; }
  .tr-input { font-size: 16px; }
  .tr-actions .tr-btn { flex: 1; }
  .tr-dup .tr-actions .tr-btn { flex: 1 1 auto; max-width: 100%; }
  .tr-metadata { grid-template-columns: minmax(0,1fr); }
}
</style>
