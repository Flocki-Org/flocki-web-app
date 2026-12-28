<script setup lang="ts">
import { tr } from '@/i18n'
import { onMounted, onUnmounted, ref } from 'vue'
import {
  jobIsOpen,
  mappingStatusLabel,
  trelloApi,
  trelloError,
  type TrelloBoardMapping,
  type TrelloQueueStatus,
  type TrelloSyncJob,
} from '@/api/trello'

const props = defineProps<{ mappings: TrelloBoardMapping[] }>()

const health = ref<TrelloQueueStatus | null>(null)
const jobs = ref<TrelloSyncJob[]>([])
const loading = ref(true)
const error = ref('')
const pollTimer = ref<number | null>(null)

function storedJobs() {
  try {
    return JSON.parse(sessionStorage.getItem('trello-jobs') || '[]') as Array<{ id: string }>
  } catch {
    return []
  }
}

async function load() {
  loading.value = true
  error.value = ''
  try {
    health.value = await trelloApi.queueStatus()
    const ids = storedJobs().map(item => item.id)
    jobs.value = (await Promise.all(ids.map(id => trelloApi.job(id).catch(() => null)))).filter((item): item is TrelloSyncJob => Boolean(item))
    if (jobs.value.some(jobIsOpen) || health.value.hasPending) schedulePoll()
  } catch (err) {
    health.value = null
    error.value = trelloError(err, 'Could not load Trello sync health.').message
  } finally {
    loading.value = false
  }
}

function schedulePoll() {
  if (pollTimer.value) window.clearTimeout(pollTimer.value)
  pollTimer.value = window.setTimeout(() => { void load() }, 2500)
}

onMounted(load)
onUnmounted(() => {
  if (pollTimer.value) window.clearTimeout(pollTimer.value)
})
</script>

<template>
  <section class="tr-stack" aria-labelledby="trello-history-title">
    <div class="app-panel tr-card">
      <div class="tr-section-header">
        <div>
          <h2 id="trello-history-title">{{ tr('History and health') }}</h2>
          <p class="tr-muted mt-1">{{ tr('Queue health comes from the current API. Job progress is shown for activation and reconciliation started from this page.') }}</p>
        </div>
        <button type="button" class="tr-btn" @click="load">{{ tr('Refresh') }}</button>
      </div>
      <p v-if="error" role="alert" class="tr-alert mt-4" data-tone="danger">{{ error }}</p>
      <p v-else-if="loading && !health" class="tr-empty" role="status">{{ tr('Loading sync health…') }}</p>
      <dl v-else-if="health" class="tr-metadata">
        <div><dt>{{ tr('Outbox pending') }}</dt><dd>{{ health.outboxPending }}</dd></div>
        <div><dt>{{ tr('Inbox pending') }}</dt><dd>{{ health.inboxPending }}</dd></div>
        <div><dt>{{ tr('Outbox dead letters') }}</dt><dd>{{ health.outboxDead }}</dd></div>
        <div><dt>{{ tr('Inbox dead letters') }}</dt><dd>{{ health.inboxDead }}</dd></div>
        <div><dt>{{ tr('Oldest outbox age') }}</dt><dd>{{ health.oldestOutboxAgeSeconds }}s</dd></div>
        <div><dt>{{ tr('Oldest inbox age') }}</dt><dd>{{ health.oldestInboxAgeSeconds }}s</dd></div>
      </dl>
    </div>

    <div class="app-panel tr-card">
      <h2>{{ tr('Mapped board status') }}</h2>
      <p v-if="!mappings.length" class="tr-empty">{{ tr('No mapped boards yet.') }}</p>
      <ul v-else class="tr-plain-list" :aria-label="tr('Mapped board health')">
        <li v-for="mapping in mappings" :key="mapping.id">
          <strong>{{ mapping.trelloBoardName || mapping.trelloBoardId }}</strong>
          · {{ mappingStatusLabel(mapping.status) }}
          <span v-if="mapping.initialMode"> · {{ mapping.initialMode }}</span>
          <span v-if="mapping.activationCutoff"> {{ tr('· cutoff') }} {{ mapping.activationCutoff }}</span>
        </li>
      </ul>
    </div>

    <div class="app-panel tr-card">
      <h2>{{ tr('Recent jobs') }}</h2>
      <p v-if="!jobs.length" class="tr-empty">{{ tr('No activation or reconciliation jobs have been started from this browser yet.') }}</p>
      <ul v-else class="tr-plain-list" :aria-label="tr('Recent Trello jobs')">
        <li v-for="job in jobs" :key="job.id">
          <strong>{{ job.kind }}</strong> · {{ job.status }}
          · {{ job.progress?.done ?? 0 }}/{{ job.progress?.total ?? '—' }}
          <span v-if="job.lastError"> · {{ job.lastError }}</span>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.tr-stack { display: grid; gap: 16px; min-width: 0; }
.tr-card { padding: 22px; min-width: 0; }
.tr-card h2 { font-size: 18px; font-weight: 650; line-height: 1.35; color: #1e293b; }
.tr-section-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.tr-muted { color: #64748b; font-size: 14px; line-height: 1.55; }
.tr-btn { min-height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; padding: 8px 14px; background: white; color: #334155; border-radius: 8px; border: 1px solid #dbe2ea; font-size: 13px; font-weight: 650; cursor: pointer; }
.tr-alert { border-radius: 9px; padding: 12px 14px; color: #334155; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 13px; line-height: 1.5; }
.tr-alert[data-tone="danger"] { color: #991b1b; background: #fef2f2; border-color: #fecaca; }
.tr-empty { margin-top: 17px; border: 1px dashed #cbd5e1; background: #f8fafc; border-radius: 10px; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 26px 16px; gap: 5px; font-size: 13px; color: #64748b; }
.tr-metadata { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px; font-size: 13px; margin-top: 16px; }
.tr-metadata dt { color: #64748b; margin-bottom: 3px; font-size: 12px; }
.tr-plain-list { list-style: none; padding: 0; margin: 14px 0 0; display: grid; gap: 8px; font-size: 13px; }
@media (max-width: 700px) {
  .tr-card { padding: 17px; }
  .tr-metadata { grid-template-columns: minmax(0,1fr); }
}
</style>
