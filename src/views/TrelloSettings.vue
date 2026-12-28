<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { axios } from '@/axios'
import trelloMark from '@/assets/trello-mark.svg'
import TrelloMappingWizard from '@/views/TrelloMappingWizard.vue'
import TrelloPeopleMapping from '@/views/TrelloPeopleMapping.vue'
import TrelloPreviewActivate from '@/views/TrelloPreviewActivate.vue'
import TrelloConflicts from '@/views/TrelloConflicts.vue'
import TrelloHistory from '@/views/TrelloHistory.vue'
import {
  CONFLICT_POLICY_LABELS,
  classifyTrelloHealth,
  connectionLabel,
  connectionTone,
  mappingStatusLabel,
  trelloApi,
  trelloError,
  type TrelloBoardMapping,
  type TrelloConflictPolicy,
  type TrelloConnection,
  type TrelloStatus,
  type TrelloSyncJob,
} from '@/api/trello'
import { DIRECTION_LABELS } from '@/trelloMapping'

type Tab = 'Connection' | 'Board mapping' | 'Conflicts' | 'History'
type MinistryOption = { id: number; name: string }

const route = useRoute()
const router = useRouter()
const tab = ref<Tab>('Connection')
const state = ref<TrelloStatus | null>(null)
const loading = ref(true)
const busy = ref(false)
const loadError = ref('')
const loadKind = ref<'configuration' | 'operational' | 'permission' | 'unknown'>('unknown')
const notice = ref('')
const actionError = ref('')
const actionKind = ref<'configuration' | 'operational' | 'permission' | 'unknown'>('unknown')
const mappings = ref<TrelloBoardMapping[]>([])
const mappingsError = ref('')
const mappingLoading = ref(false)
const ministries = ref<MinistryOption[]>([])
const wizardOpen = ref(false)
const editingMappingId = ref<string | null>(null)
const peopleMappingId = ref<string | null>(null)
const previewMapping = ref<TrelloBoardMapping | null>(null)

const canManage = computed(() => Boolean(state.value?.manage))
const connections = computed(() => state.value?.connections ?? [])
const liveConnections = computed(() => connections.value.filter(item => item.status !== 'disconnected'))
const pendingConnections = computed(() => connections.value.filter(item => item.status === 'pending'))
const headerConnection = computed(() => liveConnections.value[0] || connections.value[0] || null)
const health = computed(() => classifyTrelloHealth(headerConnection.value))
const mappedMinistryIds = computed(() => mappings.value.map(item => item.ministryId))
const setupSteps = computed(() => [
  { get label() { return tr('Connect Trello') }, done: liveConnections.value.some(item => item.status !== 'pending') },
  { get label() { return tr('Map a board') }, done: mappings.value.length > 0 },
  { get label() { return tr('Map columns') }, done: mappings.value.some(item => item.columns.length > 0) },
  { get label() { return tr('Activate sync') }, done: mappings.value.some(item => item.status === 'active' || item.status === 'paused') },
])
const ministryName = (id: number) => ministries.value.find(item => item.id === id)?.name || `Ministry ${id}`
const connectionName = (connection: TrelloConnection) =>
  connection.displayName || connection.username || (connection.status === 'pending' ? 'Authorisation in progress' : 'Trello account')

function showActionError(error: unknown) {
  const info = trelloError(error)
  actionError.value = info.message
  actionKind.value = info.kind
}

async function loadStatus() {
  loading.value = true
  loadError.value = ''
  try {
    state.value = await trelloApi.status()
  } catch (error) {
    state.value = null
    const info = trelloError(error, 'Could not load Trello settings. Try again.')
    loadError.value = info.message
    loadKind.value = info.kind
  } finally {
    loading.value = false
  }
}

async function loadMappings() {
  if (!canManage.value || mappingLoading.value) return
  mappingLoading.value = true
  mappingsError.value = ''
  try {
    mappings.value = await trelloApi.mappings()
  } catch (error) {
    mappings.value = []
    mappingsError.value = trelloError(error, 'Could not load Trello board mappings.').message
  } finally {
    mappingLoading.value = false
  }
}

async function loadMinistries() {
  try {
    const { data } = await axios.get<MinistryOption[]>('/departments')
    ministries.value = Array.isArray(data) ? data : []
  } catch {
    ministries.value = []
  }
}

async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  notice.value = ''
  actionError.value = ''
  try {
    await action()
  } catch (error) {
    showActionError(error)
  } finally {
    busy.value = false
  }
}

function rememberAuthorisation(url: string, connectionId: string) {
  const nonce = new URL(url).searchParams.get('state')
  if (nonce) sessionStorage.setItem('trello-state', nonce)
  sessionStorage.setItem('trello-connection', connectionId)
}

async function startAuthorisation(existingId?: string) {
  return run(async () => {
    const started = existingId ? await trelloApi.reauthorise(existingId) : await trelloApi.authorize()
    rememberAuthorisation(started.url, started.connectionId)
    window.location.assign(started.url)
  })
}

async function finishCallback() {
  const code = typeof route.query.code === 'string' ? route.query.code : ''
  const nonce = typeof route.query.state === 'string' ? route.query.state : ''
  const denied = typeof route.query.error === 'string' ? route.query.error : ''
  if (denied) {
    sessionStorage.removeItem('trello-state')
    sessionStorage.removeItem('trello-connection')
    await router.replace({ query: {} })
    actionError.value = 'Trello authorisation was denied'
    actionKind.value = 'configuration'
    return
  }
  if (!code || !nonce) return
  if (sessionStorage.getItem('trello-state') !== nonce) {
    actionError.value = tr('Restart Trello connection')
    actionKind.value = 'configuration'
    await router.replace({ query: {} })
    return
  }
  sessionStorage.removeItem('trello-state')
  sessionStorage.removeItem('trello-connection')
  await router.replace({ query: {} })
  try {
    await trelloApi.completeCallback(code, nonce)
    notice.value = 'Trello connected.'
  } catch (error) {
    showActionError(error)
  }
}

function pause(connection: TrelloConnection) {
  if (!connection.id) return
  return run(async () => {
    await trelloApi.pause(connection.id!)
    await loadStatus()
    notice.value = 'Trello connection paused.'
  })
}

function resume(connection: TrelloConnection) {
  if (!connection.id) return
  return run(async () => {
    await trelloApi.resume(connection.id!)
    await loadStatus()
    notice.value = 'Trello connection resumed.'
  })
}

function refresh(connection: TrelloConnection) {
  if (!connection.id) return
  return run(async () => {
    await trelloApi.refresh(connection.id!)
    await loadStatus()
    notice.value = 'Trello access refreshed.'
  })
}

function revoke(connection: TrelloConnection) {
  if (!connection.id) return
  if (!window.confirm(tr('Revoke stored Trello tokens? The Trello user can also remove the grant from the Atlassian account.'))) return
  return run(async () => {
    await trelloApi.revoke(connection.id!)
    await loadStatus()
    notice.value = tr('Stored Trello tokens were cleared. Reauthorise to reconnect.')
  })
}

function disconnect(connection: TrelloConnection) {
  if (!connection.id) return
  if (!window.confirm(tr('Disconnect this Trello account? Board mappings stay until you unlink them, and native tasks are unchanged.'))) return
  return run(async () => {
    await trelloApi.disconnect(connection.id!)
    await loadStatus()
    notice.value = 'Trello disconnected.'
  })
}

function unlink(mapping: TrelloBoardMapping) {
  if (!window.confirm(tr('Unlink this Trello board? Native ministry tasks stay in Flocki.'))) return
  return run(async () => {
    await trelloApi.deleteMapping(mapping.id)
    await loadMappings()
    notice.value = tr('Board mapping unlinked.')
  })
}

function rememberJob(job: TrelloSyncJob) {
  try {
    const stored = JSON.parse(sessionStorage.getItem('trello-jobs') || '[]') as Array<{ id: string; mappingId: string; kind: string }>
    const nextJobs = [{ id: job.id, mappingId: job.mappingId, kind: job.kind }, ...stored.filter(item => item.id !== job.id)].slice(0, 20)
    sessionStorage.setItem('trello-jobs', JSON.stringify(nextJobs))
  } catch { /* Storage may be disabled. */ }
}

function openWizard(mappingId: string | null = null) {
  peopleMappingId.value = null
  previewMapping.value = null
  editingMappingId.value = mappingId
  wizardOpen.value = true
  tab.value = 'Board mapping'
}

function openPeople(mapping: TrelloBoardMapping) {
  wizardOpen.value = false
  previewMapping.value = null
  peopleMappingId.value = mapping.id
  tab.value = 'Board mapping'
}

function openPreview(mapping: TrelloBoardMapping) {
  wizardOpen.value = false
  peopleMappingId.value = null
  previewMapping.value = mapping
  tab.value = 'Board mapping'
}

async function onWizardSaved() {
  wizardOpen.value = false
  editingMappingId.value = null
  await loadMappings()
  notice.value = tr('Board mapping saved. Confirm people, then preview and activate.')
}

async function onPeopleSaved() {
  peopleMappingId.value = null
  notice.value = tr('People mappings confirmed.')
}

async function onActivated() {
  previewMapping.value = null
  await loadMappings()
  notice.value = tr('Mapping activation finished.')
}

function pauseMapping(mapping: TrelloBoardMapping) {
  return run(async () => {
    await trelloApi.pauseMapping(mapping.id)
    await loadMappings()
    notice.value = tr('Board mapping paused.')
  })
}

function resumeMapping(mapping: TrelloBoardMapping) {
  return run(async () => {
    await trelloApi.resumeMapping(mapping.id)
    await loadMappings()
    notice.value = tr('Board mapping resumed.')
  })
}

function reconcile(mapping: TrelloBoardMapping, full = false) {
  return run(async () => {
    const job = await trelloApi.reconcile(mapping.id, full)
    rememberJob(job)
    notice.value = full ? tr('Full reconciliation queued.') : tr('Incremental reconciliation queued.')
  })
}

function changeConflictPolicy(mapping: TrelloBoardMapping, policy: string) {
  return run(async () => {
    await trelloApi.updateMapping(mapping.id, { conflictPolicy: policy as TrelloConflictPolicy })
    await loadMappings()
    notice.value = tr('Conflict policy saved.')
  })
}

async function openTab(name: Tab) {
  tab.value = name
  notice.value = ''
  actionError.value = ''
  wizardOpen.value = false
  peopleMappingId.value = null
  previewMapping.value = null
  if (name === 'Board mapping' || name === 'Conflicts' || name === 'History') {
    await Promise.all([loadMappings(), loadMinistries()])
  }
}

function refreshExternal() {
  if (busy.value || loading.value) return
  void loadStatus()
  if (canManage.value && tab.value === 'Board mapping') void loadMappings()
}

onMounted(async () => {
  window.addEventListener('focus', refreshExternal)
  await finishCallback()
  await loadStatus()
  if (state.value?.manage) await Promise.all([loadMappings(), loadMinistries()])
})
onUnmounted(() => window.removeEventListener('focus', refreshExternal))
</script>

<template>
  <main class="app-page tr-page">
    <div class="app-page-section tr-shell">
      <div class="tr-breadcrumb">
        <RouterLink :to="{ name: 'integrations' }">{{ tr('Integrations') }}</RouterLink>
        <span aria-hidden="true">/</span><span>Trello</span>
      </div>
      <header class="tr-header">
        <div class="tr-brand">
          <img :src="trelloMark" alt="" width="48" height="48" />
          <div class="min-w-0">
            <h1>Trello</h1>
            <p>{{ tr('Connect church Trello accounts and map ministry boards.') }}</p>
          </div>
        </div>
        <span v-if="headerConnection && !loading" class="tr-pill" :data-tone="connectionTone(headerConnection)">
          <span class="tr-dot" aria-hidden="true"></span>{{ connectionLabel(headerConnection) }}
        </span>
        <span v-else-if="state && !loading" class="tr-pill" data-tone="neutral">
          <span class="tr-dot" aria-hidden="true"></span>{{ tr('Disconnected') }}
        </span>
      </header>

      <div v-if="loading" class="app-panel tr-skeleton" role="status" :aria-label="tr('Loading Trello settings')">
        <span class="tr-skeleton-line w-1/3"></span><span class="tr-skeleton-line w-2/3"></span>
        <span class="tr-skeleton-field"></span>
        <span class="sr-only">{{ tr('Loading Trello settings…') }}</span>
      </div>
      <div v-else-if="loadError" class="app-panel tr-card" role="alert">
        <div class="tr-alert" :data-tone="loadKind === 'operational' ? 'warning' : 'danger'">
          <p class="font-semibold">{{ loadKind === 'operational' ? tr('Operational error') : loadKind === 'permission' ? tr('Permission error') : tr('Configuration error') }}</p>
          <p>{{ loadError }}</p>
        </div>
        <button type="button" class="tr-btn mt-4" @click="loadStatus">{{ tr('Try again') }}</button>
      </div>

      <template v-else-if="state">
        <div v-if="canManage && (!state.configured || !mappings.length)" class="app-panel tr-progress">
          <div class="tr-progress-label">{{ tr('Setup checklist') }}</div>
          <ol class="tr-steps" aria-label="Trello setup progress">
            <li v-for="(step, index) in setupSteps" :key="step.label" :class="{ 'tr-step-done': step.done, 'tr-step-current': !step.done && setupSteps.slice(0, index).every(item => item.done) }">
              <span class="tr-step-number" aria-hidden="true">
                <svg v-if="step.done" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><path d="m5 10 3 3 7-7" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <template v-else>{{ index + 1 }}</template>
              </span>
              <span>{{ step.label }}<span v-if="step.done" class="sr-only"> {{ tr('complete') }}</span></span>
            </li>
          </ol>
        </div>

        <nav v-if="canManage" class="tr-tabs" aria-label="Trello settings">
          <button v-for="name in (['Connection', 'Board mapping', 'Conflicts', 'History'] as Tab[])" :key="name" type="button"
            :aria-pressed="tab === name" :class="{ 'tr-tab-active': tab === name }" @click="openTab(name)">
            <span>{{ tr(name) }}</span>
          </button>
        </nav>

        <p v-if="notice" role="status" class="tr-alert" data-tone="success">{{ notice }}</p>
        <p v-if="actionError" role="alert" class="tr-alert" :data-tone="actionKind === 'operational' ? 'warning' : 'danger'">
          {{ actionKind === 'operational' ? tr('Operational error: ') : actionKind === 'configuration' ? tr('Configuration error: ') : '' }}{{ actionError }}
        </p>
        <p v-if="pendingConnections.length" class="tr-alert" data-tone="warning">
          {{ tr('Finish Trello consent, then return here and refresh. Authorisation returns on this church host.') }}
        </p>

        <div v-if="!canManage" class="app-panel tr-card">
          <h2>{{ liveConnections.length ? 'Trello connections' : tr('No Trello account connected') }}</h2>
          <p class="tr-muted">{{ health.message }}</p>
          <ul v-if="liveConnections.length" class="tr-list" aria-label="Trello connections">
            <li v-for="connection in liveConnections" :key="connection.id || connection.username || 'connection'" class="tr-list-row">
              <div class="tr-list-main">
                <p class="font-semibold text-slate-800">{{ connectionName(connection) }}</p>
                <p class="tr-help">{{ connectionLabel(connection) }}</p>
              </div>
            </li>
          </ul>
          <p class="tr-alert mt-4" data-tone="neutral">{{ tr('An administrator with integration access can connect Trello and map boards.') }}</p>
        </div>

        <section v-if="canManage && tab === 'Connection'" class="tr-stack" :aria-busy="busy">
          <div v-if="!liveConnections.length" class="app-panel tr-onboarding">
            <div class="tr-card">
              <p class="tr-eyebrow">{{ tr('Get started') }}</p>
              <h2>{{ tr('Connect a Trello account') }}</h2>
              <p class="tr-muted mt-2">{{ tr('Authorise a church-controlled Trello account. Flocki stores tokens on the server and never shows them here.') }}</p>
              <div class="tr-actions">
                <button type="button" class="tr-btn tr-primary" :disabled="busy" @click="startAuthorisation()">{{ tr('Connect Trello') }}</button>
              </div>
            </div>
            <aside class="tr-guide">
              <div class="tr-guide-icon"><img :src="trelloMark" alt="" width="32" height="32" /></div>
              <h3>{{ tr('Before you connect') }}</h3>
              <ol class="tr-instructions">
                <li><span>1</span><div><strong>{{ tr('Use a church Trello account') }}</strong><p>{{ tr('Sign in with the account that can open the boards you want to map.') }}</p></div></li>
                <li><span>2</span><div><strong>{{ tr('Approve board access') }}</strong><p>{{ tr('Flocki asks for board read, board write, and offline access. It does not request member emails.') }}</p></div></li>
                <li><span>3</span><div><strong>{{ tr('Map one board at a time') }}</strong><p>{{ tr('After connecting, map a ministry board to one Trello board and choose column destinations.') }}</p></div></li>
              </ol>
            </aside>
          </div>

          <template v-else>
            <div class="app-panel tr-card">
              <div class="tr-section-header">
                <div>
                  <h2>{{ tr('Connected accounts') }}</h2>
                  <p class="tr-muted mt-1">{{ tr('Each church can keep more than one Trello connection.') }}</p>
                </div>
                <button type="button" class="tr-btn tr-primary" :disabled="busy" @click="startAuthorisation()">{{ tr('Connect another account') }}</button>
              </div>
              <ul class="tr-list" aria-label="Trello connections">
                <li v-for="connection in connections" :key="connection.id || connection.username || connection.status" class="tr-list-row">
                  <div class="tr-list-icon"><img :src="trelloMark" alt="" width="25" height="25" /></div>
                  <div class="tr-list-main">
                    <p class="font-semibold text-slate-800 break-words">{{ connectionName(connection) }}</p>
                    <p class="tr-help">
                      <span v-if="connection.username">@{{ connection.username }} · </span>{{ classifyTrelloHealth(connection).message }}
                    </p>
                    <p v-if="connection.lastError" class="tr-error-detail">{{ connection.lastError }}</p>
                  </div>
                  <div class="tr-list-actions">
                    <span class="tr-pill" :data-tone="connectionTone(connection)">{{ connectionLabel(connection) }}</span>
                    <button v-if="connection.status === 'connected' || connection.status === 'degraded'" type="button" class="tr-btn tr-small" :disabled="busy" @click="pause(connection)">{{ tr('Pause') }}</button>
                    <button v-if="connection.status === 'paused'" type="button" class="tr-btn tr-small" :disabled="busy" @click="resume(connection)">{{ tr('Resume') }}</button>
                    <button v-if="['connected', 'degraded', 'paused'].includes(connection.status)" type="button" class="tr-btn tr-small" :disabled="busy" @click="refresh(connection)">{{ tr('Refresh') }}</button>
                    <button v-if="connection.status === 'reauthorisation_required' || connection.status === 'pending'" type="button" class="tr-btn tr-small tr-primary" :disabled="busy" @click="startAuthorisation(connection.id || undefined)">{{ tr('Reauthorise') }}</button>
                    <button v-if="connection.status !== 'disconnected'" type="button" class="tr-btn tr-small" :disabled="busy" @click="revoke(connection)">{{ tr('Revoke') }}</button>
                    <button v-if="connection.status !== 'disconnected'" type="button" class="tr-btn tr-small tr-danger" :disabled="busy" @click="disconnect(connection)">{{ tr('Disconnect') }}</button>
                    <button v-if="connection.status === 'disconnected'" type="button" class="tr-btn tr-small tr-primary" :disabled="busy" @click="startAuthorisation()">{{ tr('Connect again') }}</button>
                  </div>
                </li>
              </ul>
            </div>
          </template>
        </section>

        <section v-if="canManage && tab === 'Board mapping'" class="tr-stack" :aria-busy="busy || mappingLoading">
          <TrelloMappingWizard
            v-if="wizardOpen"
            :connections="connections"
            :mapping-id="editingMappingId"
            :mapped-ministry-ids="editingMappingId ? mappedMinistryIds.filter(id => mappings.find(item => item.id === editingMappingId)?.ministryId !== id) : mappedMinistryIds"
            @close="wizardOpen = false"
            @saved="onWizardSaved"
          />
          <TrelloPeopleMapping
            v-else-if="peopleMappingId"
            :mapping-id="peopleMappingId"
            @close="peopleMappingId = null"
            @saved="onPeopleSaved"
          />
          <TrelloPreviewActivate
            v-else-if="previewMapping"
            :mapping="previewMapping"
            @close="previewMapping = null"
            @activated="onActivated"
          />
          <div v-else class="app-panel tr-card">
            <div class="tr-section-header">
              <div>
                <h2>{{ tr('Mapped boards') }}</h2>
                <p class="tr-muted mt-1">{{ tr('One ministry board maps to one Trello board. Unmapped lists and columns stay valid.') }}</p>
              </div>
              <button type="button" class="tr-btn tr-primary" :disabled="busy || !liveConnections.some(item => ['connected', 'degraded', 'paused'].includes(item.status))" @click="openWizard()">
                {{ tr('Map a board') }}
              </button>
            </div>
            <p v-if="mappingsError" role="alert" class="tr-alert mt-4" data-tone="danger">{{ mappingsError }}</p>
            <p v-else-if="mappingLoading && !mappings.length" class="tr-empty" role="status">{{ tr('Loading board mappings…') }}</p>
            <div v-else-if="!mappings.length" class="tr-empty">
              <strong>{{ tr('No ministry boards are mapped yet.') }}</strong>
              <p>{{ tr('Connect Trello, then map a ministry board to a Trello board.') }}</p>
            </div>
            <ul v-else class="tr-list" :aria-label="tr('Mapped Trello boards')">
              <li v-for="mapping in mappings" :key="mapping.id" class="tr-list-row">
                <div class="tr-list-icon"><img :src="trelloMark" alt="" width="25" height="25" /></div>
                <div class="tr-list-main">
                  <p class="font-semibold text-slate-800 break-words">{{ ministryName(mapping.ministryId) }} → {{ mapping.trelloBoardName || mapping.trelloBoardId }}</p>
                  <p class="tr-help">{{ DIRECTION_LABELS[mapping.direction] }} · {{ mapping.columns.length }} {{ tr('mapped') }} {{ mapping.columns.length === 1 ? 'list' : 'lists' }} · {{ mappingStatusLabel(mapping.status) }}</p>
                  <label class="tr-help" :for="'conflict-policy-' + mapping.id">{{ tr('Conflict policy') }}</label>
                  <select
                    :id="'conflict-policy-' + mapping.id"
                    class="app-field tr-input tr-policy"
                    :value="mapping.conflictPolicy || 'manual'"
                    :disabled="busy"
                    @change="changeConflictPolicy(mapping, ($event.target as HTMLSelectElement).value)"
                  >
                    <option v-for="(label, value) in CONFLICT_POLICY_LABELS" :key="value" :value="value">{{ label }}</option>
                  </select>
                </div>
                <div class="tr-list-actions">
                  <button type="button" class="tr-btn tr-small" :disabled="busy" @click="openWizard(mapping.id)">{{ tr('Edit mapping') }}</button>
                  <button type="button" class="tr-btn tr-small" :disabled="busy" @click="openPeople(mapping)">{{ tr('People') }}</button>
                  <button v-if="mapping.status === 'draft' || mapping.status === 'importing'" type="button" class="tr-btn tr-small tr-primary" :disabled="busy" @click="openPreview(mapping)">{{ tr('Preview and activate') }}</button>
                  <button v-if="mapping.status === 'active'" type="button" class="tr-btn tr-small" :disabled="busy" @click="pauseMapping(mapping)">{{ tr('Pause mapping') }}</button>
                  <button v-if="mapping.status === 'paused'" type="button" class="tr-btn tr-small" :disabled="busy" @click="resumeMapping(mapping)">{{ tr('Resume mapping') }}</button>
                  <button v-if="mapping.status === 'active'" type="button" class="tr-btn tr-small" :disabled="busy" @click="reconcile(mapping)">{{ tr('Reconcile') }}</button>
                  <button v-if="mapping.status === 'active'" type="button" class="tr-btn tr-small" :disabled="busy" @click="reconcile(mapping, true)">{{ tr('Full reconcile') }}</button>
                  <button type="button" class="tr-btn tr-small tr-danger" :disabled="busy" @click="unlink(mapping)">{{ tr('Unlink') }}</button>
                </div>
              </li>
            </ul>
          </div>
        </section>

        <section v-if="canManage && tab === 'Conflicts'" class="tr-stack" :aria-busy="busy || mappingLoading">
          <TrelloConflicts :mappings="mappings" />
        </section>

        <section v-if="canManage && tab === 'History'" class="tr-stack" :aria-busy="busy || mappingLoading">
          <TrelloHistory :mappings="mappings" />
        </section>
      </template>
    </div>
  </main>
</template>

<style scoped>
.tr-shell { max-width: 1160px; margin-inline: auto; display: flex; flex-direction: column; gap: 18px; min-width: 0; }
.tr-breadcrumb { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #64748b; }
.tr-breadcrumb a { text-decoration: none; font-weight: 600; }
.tr-breadcrumb a:hover { text-decoration: underline; }
.tr-header, .tr-section-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.tr-brand { display: flex; align-items: center; gap: 14px; min-width: 0; }
.tr-brand > img { flex: none; border-radius: 12px; }
.tr-brand p { color: #64748b; font-size: 14px; margin-top: 3px; }
.tr-card { padding: 22px; min-width: 0; }
.tr-card h2 { font-size: 18px; font-weight: 650; line-height: 1.35; color: #1e293b; }
.tr-card h3, .tr-guide h3 { font-size: 15px; font-weight: 650; color: #1e293b; }
.tr-muted { color: #64748b; font-size: 14px; line-height: 1.55; }
.tr-help { color: #64748b; font-size: 12.5px; line-height: 1.5; }
.tr-eyebrow { font-size: 11px; font-weight: 700; color: #64748b; letter-spacing: .075em; text-transform: uppercase; margin-bottom: 5px; }
.tr-progress { padding: 14px 20px; display: flex; align-items: center; flex-wrap: wrap; gap: 14px 22px; }
.tr-progress-label { color: #64748b; font-size: 12px; font-weight: 650; flex: none; }
.tr-steps { display: flex; align-items: center; flex: 1; gap: 14px; list-style: none; min-width: 0; margin: 0; padding: 0; }
.tr-steps li { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: #64748b; flex: 1; min-width: 0; }
.tr-steps li:not(:last-child)::after { content: ""; flex: 1; height: 1px; background: #e2e8f0; margin-left: 4px; }
.tr-step-number { flex: none; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; color: #475569; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 12px; }
.tr-step-done .tr-step-number { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
.tr-step-done { color: #334155 !important; }
.tr-step-current .tr-step-number { background: #e0f2fe; border-color: #7dd3fc; color: #075985; }
.tr-step-current { color: #075985 !important; }
.tr-tabs { display: flex; align-items: stretch; gap: 4px; border-bottom: 1px solid #dbe2ea; }
.tr-tabs button { display: flex; align-items: center; gap: 8px; padding: 12px 18px; border-bottom: 2px solid transparent; color: #64748b; font-size: 14px; font-weight: 600; margin-bottom: -1px; cursor: pointer; }
.tr-tabs button:hover { color: #0369a1; background: #f0f9ff; }
.tr-tabs button.tr-tab-active { color: #0369a1; border-bottom-color: #0284c7; }
.tr-stack { display: grid; gap: 16px; min-width: 0; }
.tr-onboarding { display: grid; grid-template-columns: minmax(0,1.35fr) minmax(0,1fr); }
.tr-guide { background: #f8fafc; border-left: 1px solid #e2e8f0; padding: 22px; min-width: 0; }
.tr-guide-icon { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; background: white; border: 1px solid #e2e8f0; margin-bottom: 12px; }
.tr-instructions { display: grid; gap: 16px; margin: 15px 0 0; padding: 0; list-style: none; }
.tr-instructions li { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; line-height: 1.45; color: #64748b; min-width: 0; }
.tr-instructions li > span { flex: none; display: grid; place-items: center; background: #e0f2fe; color: #0369a1; border-radius: 8px; width: 25px; height: 25px; font-size: 12px; font-weight: 700; }
.tr-instructions strong { display: block; font-weight: 650; color: #334155; margin: 2px 0 3px; }
.tr-form { display: flex; flex-direction: column; gap: 8px; margin-top: 20px; min-width: 0; }
.tr-label { font-size: 13px; color: #334155; font-weight: 650; }
.tr-input { min-height: 43px; min-width: 0; max-width: 100%; border-radius: 8px; font-size: 14px; }
.tr-policy { margin-top: 6px; max-width: 220px; }
.tr-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.tr-btn { min-height: 40px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex: none; padding: 8px 14px; background: white; color: #334155; border-radius: 8px; border: 1px solid #dbe2ea; font-size: 13px; font-weight: 650; text-decoration: none; cursor: pointer; }
.tr-btn:hover:not(:disabled) { background: #f8fafc; border-color: #94a3b8; color: #1e293b; }
.tr-btn:disabled { color: #94a3b8; cursor: not-allowed; opacity: .7; }
.tr-primary { background: #0369a1; border-color: #0369a1; color: white; }
.tr-primary:hover:not(:disabled) { background: #075985; border-color: #075985; color: white; }
.tr-primary:disabled { color: white; background: #94a3b8; border-color: #94a3b8; }
.tr-small { min-height: 34px; padding: 6px 10px; font-size: 12px; }
.tr-danger { color: #b91c1c; border-color: #fecaca; }
.tr-danger:hover:not(:disabled) { color: #991b1b; background: #fef2f2; border-color: #fca5a5; }
.tr-btn:focus-visible, .tr-tabs button:focus-visible { outline: 2px solid #0284c7; outline-offset: 3px; }
.tr-pill { display: inline-flex; align-items: center; flex: none; gap: 6px; border-radius: 999px; padding: 5px 10px; font-size: 11.5px; line-height: 1.2; font-weight: 650; background: #f1f5f9; color: #475569; }
.tr-pill[data-tone="success"] { background: #dcfce7; color: #166534; }
.tr-pill[data-tone="warning"] { background: #fef3c7; color: #92400e; }
.tr-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.tr-alert { border-radius: 9px; padding: 12px 14px; color: #334155; background: #f1f5f9; border: 1px solid #e2e8f0; font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
.tr-alert[data-tone="success"] { color: #166534; background: #f0fdf4; border-color: #bbf7d0; }
.tr-alert[data-tone="warning"] { color: #92400e; background: #fffbeb; border-color: #fde68a; }
.tr-alert[data-tone="danger"] { color: #991b1b; background: #fef2f2; border-color: #fecaca; }
.tr-list-icon { flex: none; border-radius: 11px; display: grid; place-items: center; width: 36px; height: 36px; background: #f8fafc; border: 1px solid #e2e8f0; }
.tr-empty { margin-top: 17px; border: 1px dashed #cbd5e1; background: #f8fafc; border-radius: 10px; display: flex; flex-direction: column; align-items: center; text-align: center; padding: 26px 16px; gap: 5px; font-size: 13px; color: #64748b; }
.tr-empty strong { color: #334155; font-size: 14px; }
.tr-list { display: grid; list-style: none; padding: 0; margin-top: 14px; }
.tr-list-row { display: flex; align-items: flex-start; gap: 12px; padding: 16px 0; border-top: 1px solid #e2e8f0; font-size: 13px; }
.tr-list-main { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.tr-list-actions { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.tr-error-detail { margin-top: 7px; color: #991b1b; background: #fef2f2; padding: 6px 9px; border-radius: 5px; overflow-wrap: anywhere; }
.tr-skeleton { padding: 24px; display: grid; gap: 12px; }
.tr-skeleton-line, .tr-skeleton-field { display: block; background: #e2e8f0; height: 16px; border-radius: 6px; }
.tr-skeleton-field { height: 44px; margin-top: 12px; }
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
.tr-metadata dd { color: #334155; font-weight: 550; }
.tr-review-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; font-size: 13px; }
.tr-wizard :deep(.tr-form), .tr-wizard .tr-form { margin-top: 16px; }
@media (max-width: 700px) {
  .tr-shell { gap: 14px; }
  .tr-brand > img { width: 40px; height: 40px; }
  .tr-card, .tr-guide { padding: 17px; }
  .tr-onboarding { grid-template-columns: minmax(0,1fr); }
  .tr-guide { border-top: 1px solid #e2e8f0; border-left: 0; }
  .tr-progress { padding: 13px; gap: 10px; align-items: stretch; flex-direction: column; }
  .tr-steps { gap: 9px; }
  .tr-steps li { flex-direction: column; align-items: flex-start; gap: 6px; font-size: 11px; }
  .tr-steps li::after { display: none; }
  .tr-tabs button { flex: 1; justify-content: center; padding: 10px 8px; }
  .tr-actions .tr-btn { flex: 1; }
  .tr-input { font-size: 16px; }
  .tr-list-row { display: grid; grid-template-columns: 34px minmax(0,1fr); gap: 9px; }
  .tr-list-actions { grid-column: 2; justify-content: flex-start; }
  .tr-map-head { display: none; }
  .tr-map-row { grid-template-columns: minmax(0,1fr); }
  .tr-metadata { grid-template-columns: minmax(0,1fr); }
}
</style>
