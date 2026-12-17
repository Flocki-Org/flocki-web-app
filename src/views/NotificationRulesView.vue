<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { axios } from '@/axios'

type TargetKind = 'person' | 'channel' | 'slack_dm'
type Option = { id: string | number; label: string; scopeIds?: number[] }
type EventType = { key: string; label: string; scopeKind: 'global' | 'group' | 'optional' }
type RuleInput = { eventType: string; scopeId: number | null; targetKind: TargetKind; targetId: string; enabled: boolean }
type Rule = RuleInput & { id: number }
type RulesPage = {
  canManage: boolean
  admin: boolean
  types: EventType[]
  rules: Rule[]
  people: Option[]
  groups: Option[]
  channels: Option[]
  directMessages?: Option[]
}

const path = '/notification-rules'
const state = ref<RulesPage | null>(null)
const loading = ref(true)
const busy = ref(false)
const forbidden = ref(false)
const loadError = ref('')
const feedback = ref('')
const actionError = ref('')
const draft = ref<RuleInput | null>(null)
const editing = ref<number | null>(null)
const removing = ref<number | null>(null)
const editorHeading = ref<HTMLElement | null>(null)
const addButton = ref<HTMLButtonElement | null>(null)

const selectedType = computed(() => state.value?.types.find(type => type.key === draft.value?.eventType))
const permitsGlobal = computed(() => Boolean(state.value?.admin && selectedType.value?.scopeKind !== 'group'))
const permitsGroup = computed(() => selectedType.value?.scopeKind !== 'global')
function destinations(kind: TargetKind) {
  if (kind === 'channel') return state.value?.channels ?? []
  if (kind === 'slack_dm') return state.value?.directMessages ?? []
  return state.value?.people ?? []
}

const targets = computed(() => {
  const current = draft.value
  const choices = destinations(current?.targetKind ?? 'person')
  return current?.scopeId == null ? choices : choices.filter(option => option.scopeIds?.includes(current.scopeId!))
})
const canAdd = computed(() => Boolean(state.value?.canManage && state.value.types.length
  && (state.value.admin || state.value.groups.length)))
const valid = computed(() => {
  const row = draft.value
  const page = state.value
  return Boolean(row && page?.canManage && selectedType.value
    && (row.scopeId === null ? permitsGlobal.value : permitsGroup.value && page.groups.some(group => Number(group.id) === row.scopeId))
    && targets.value.some(target => String(target.id) === row.targetId))
})

function errorStatus(err: unknown) {
  return (err as { response?: { status?: number } })?.response?.status
}

function errorMessage(err: unknown, fallback: string) {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' && detail.length <= 250 ? detail : fallback
}

async function load() {
  loading.value = true
  loadError.value = ''
  forbidden.value = false
  try {
    state.value = (await axios.get<RulesPage>(path)).data
    forbidden.value = !state.value.canManage
  } catch (err) {
    state.value = null
    if ([401, 403].includes(errorStatus(err) ?? 0)) forbidden.value = true
    else loadError.value = errorMessage(err, 'Could not load notification rules. Try again.')
  } finally {
    loading.value = false
  }
}

function newDraft(): RuleInput {
  const page = state.value!
  const scopeId = page.admin ? null : page.groups[0] ? Number(page.groups[0].id) : null
  return { eventType: '', scopeId, targetKind: 'person', targetId: '', enabled: true }
}

function changeActivity() {
  if (!draft.value || !state.value) return
  if (!permitsGroup.value) draft.value.scopeId = null
  else if (!permitsGlobal.value && draft.value.scopeId === null) {
    const group = state.value.groups[0]
    draft.value.scopeId = group ? Number(group.id) : null
  }
  clearIneligibleTarget()
}

function clearIneligibleTarget() {
  if (draft.value && !targets.value.some(option => String(option.id) === draft.value?.targetId)) draft.value.targetId = ''
}

async function openEditor(rule?: Rule) {
  if (busy.value) return
  removing.value = null
  actionError.value = ''
  feedback.value = ''
  editing.value = rule?.id ?? null
  draft.value = rule ? {
    eventType: rule.eventType, scopeId: rule.scopeId, targetKind: rule.targetKind,
    targetId: String(rule.targetId), enabled: rule.enabled,
  } : newDraft()
  await nextTick()
  editorHeading.value?.focus()
}

function closeEditor() {
  draft.value = null
  editing.value = null
  actionError.value = ''
}

function cancelEditor() {
  closeEditor()
  addButton.value?.focus()
}

async function save() {
  if (busy.value || !draft.value || !valid.value) return
  const id = editing.value
  const rule = { ...draft.value }
  feedback.value = ''
  actionError.value = ''
  busy.value = true
  try {
    if (id === null) await axios.post(path, rule)
    else await axios.put(`${path}/${id}`, rule)
    closeEditor()
    feedback.value = id === null ? 'Notification rule added.' : 'Notification rule updated.'
    await load()
  } catch (err) {
    actionError.value = errorMessage(err, 'Could not save this rule. Your changes are still here.')
  } finally {
    busy.value = false
  }
}

function confirmRemove(rule: Rule) {
  if (busy.value) return
  closeEditor()
  feedback.value = ''
  removing.value = rule.id
}

async function remove(rule: Rule) {
  if (busy.value || removing.value !== rule.id) return
  feedback.value = ''
  actionError.value = ''
  busy.value = true
  try {
    await axios.delete(`${path}/${rule.id}`)
    removing.value = null
    feedback.value = 'Notification rule removed.'
    await load()
  } catch (err) {
    actionError.value = errorMessage(err, 'Could not remove this rule. Try again.')
  } finally {
    busy.value = false
  }
}

function eventLabel(key: string) {
  return state.value?.types.find(row => row.key === key)?.label ?? 'Unavailable activity'
}

function scopeLabel(id: number | null) {
  return id === null ? 'Whole church' : state.value?.groups.find(row => Number(row.id) === id)?.label ?? 'Unavailable group'
}

const targetLabels: Record<TargetKind, string> = { person: 'Flocki inbox', channel: 'Slack channel', slack_dm: 'Slack DM' }

function destinationLabel(rule: Rule) {
  const destination = destinations(rule.targetKind).find(row => String(row.id) === String(rule.targetId))?.label
  return destination ?? (rule.targetKind === 'channel' ? 'Unavailable channel' : 'Unavailable person')
}

onMounted(load)
</script>

<template>
  <main class="app-page">
    <header class="app-page-header justify-between">
      <div class="min-w-0">
        <p class="text-sm font-medium text-slate-500">Settings</p>
        <h1>Notification rules</h1>
        <p class="mt-1 text-sm text-slate-600">Choose which Flocki activity sends a notification, and where it goes.</p>
      </div>
      <button v-if="canAdd && !loading && !forbidden" ref="addButton" type="button" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
        :disabled="busy" @click="openEditor()">Add rule</button>
    </header>

    <div class="app-page-section max-w-5xl space-y-4">
      <p v-if="loading" role="status" class="text-sm text-slate-600">Loading notification rules…</p>
      <p v-else-if="forbidden" role="alert" class="rounded-lg border border-slate-200 p-4">
        You do not have permission to manage notification rules.
      </p>
      <div v-else-if="loadError" class="rounded-lg border border-red-200 p-4 text-red-700">
        <p role="alert">{{ loadError }}</p>
        <button class="app-link-btn disabled:opacity-50 mt-2" type="button" @click="load">Try again</button>
      </div>

      <template v-else-if="state?.canManage">
        <p v-if="!state.admin" class="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          You can manage rules for the groups you oversee. Only available groups and destinations are listed.
        </p>
        <p v-if="feedback" role="status" class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{{ feedback }}</p>

        <form v-if="draft" class="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
          aria-labelledby="notification-rule-editor" @submit.prevent="save">
          <h2 id="notification-rule-editor" ref="editorHeading" tabindex="-1" class="mb-4 text-lg font-semibold">
            {{ editing === null ? 'New notification rule' : 'Edit notification rule' }}
          </h2>
          <fieldset :disabled="busy" class="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            <label class="block min-w-0 text-sm font-medium">
              When this happens
              <select v-model="draft.eventType" required class="app-field mt-1 w-full" @change="changeActivity">
                <option disabled value="">Choose a Flocki activity</option>
                <option v-for="type in state.types" :key="type.key" :value="type.key">{{ type.label }}</option>
              </select>
            </label>
            <label class="block min-w-0 text-sm font-medium">
              Applies to
              <select v-model="draft.scopeId" class="app-field mt-1 w-full" :disabled="!permitsGroup" @change="clearIneligibleTarget">
                <option v-if="permitsGlobal" :value="null">Whole church</option>
                <option v-for="group in permitsGroup ? state.groups : []" :key="group.id" :value="Number(group.id)">{{ group.label }}</option>
              </select>
            </label>
            <label class="block min-w-0 text-sm font-medium">
              Deliver to
              <select v-model="draft.targetKind" class="app-field mt-1 w-full" @change="draft.targetId = ''">
                <option value="person">A person’s Flocki inbox</option>
                <option value="slack_dm">A person’s Slack DM</option>
                <option value="channel">An approved Slack channel</option>
              </select>
            </label>
            <label class="block min-w-0 text-sm font-medium">
              {{ draft.targetKind === 'channel' ? 'Slack channel' : draft.targetKind === 'slack_dm' ? 'Slack DM recipient' : 'Recipient' }}
              <select v-model="draft.targetId" required class="app-field mt-1 w-full">
                <option disabled value="">{{ targets.length ? 'Choose a destination' : 'No destinations available' }}</option>
                <option v-for="target in targets" :key="target.id" :value="String(target.id)">{{ target.label }}</option>
              </select>
            </label>
            <p v-if="draft.targetKind === 'channel' && !targets.length" class="text-sm text-slate-600 sm:col-span-2">
              No approved Slack channels are available. A Flocki admin can check the Slack settings.
            </p>
            <p v-if="draft.targetKind === 'slack_dm' && !targets.length" class="text-sm text-slate-600 sm:col-span-2">
              No Slack DM recipients are available. Recipients must link their Slack account and enable Slack DMs.
            </p>
            <label class="flex items-center gap-2 text-sm font-medium sm:col-span-2">
              <input v-model="draft.enabled" type="checkbox" class="size-4 rounded border-slate-300" />
              Enable this rule
            </label>
          </fieldset>
          <p v-if="actionError" role="alert" class="mt-3 text-sm text-red-700">{{ actionError }}</p>
          <div class="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" class="app-link-btn disabled:opacity-50" :disabled="busy" @click="cancelEditor">Cancel</button>
            <button type="submit" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50" :disabled="!valid || busy">{{ busy ? 'Saving…' : 'Save rule' }}</button>
          </div>
        </form>

        <div v-if="!state.rules.length" class="rounded-xl border border-dashed border-slate-300 p-6">
          <h2 class="font-semibold">No notification rules yet</h2>
          <p class="mt-1 text-sm text-slate-600">
            {{ canAdd ? 'Add a rule to send a Flocki inbox notification, Slack DM, or channel post.' : 'No activities or group scopes are available for your account.' }}
          </p>
        </div>
        <ul v-else class="space-y-3" aria-label="Configured notification rules">
          <li v-for="rule in state.rules" :key="rule.id" class="rounded-xl border border-slate-200 bg-white p-4">
            <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div class="min-w-0 break-words">
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="font-semibold">{{ eventLabel(rule.eventType) }}</h2>
                  <span class="rounded-full px-2 py-0.5 text-xs font-medium"
                    :class="rule.enabled ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700'">
                    {{ rule.enabled ? 'Enabled' : 'Paused' }}
                  </span>
                </div>
                <p class="mt-1 text-sm text-slate-600">
                  {{ scopeLabel(rule.scopeId) }} <span aria-hidden="true">·</span>
                  {{ targetLabels[rule.targetKind] }}: {{ destinationLabel(rule) }}
                </p>
              </div>
              <div class="flex shrink-0 flex-wrap gap-2">
                <button type="button" class="app-link-btn disabled:opacity-50" :disabled="busy" @click="openEditor(rule)">Edit</button>
                <button type="button" class="app-link-btn disabled:opacity-50" :disabled="busy" @click="confirmRemove(rule)">Remove</button>
              </div>
            </div>
            <div v-if="removing === rule.id" class="mt-3 border-t border-slate-200 pt-3">
              <p class="text-sm text-slate-700">Remove this rule? Previously sent notifications will stay where they are.</p>
              <p v-if="actionError" role="alert" class="mt-2 text-sm text-red-700">{{ actionError }}</p>
              <div class="mt-2 flex flex-wrap gap-2">
                <button type="button" class="app-link-btn disabled:opacity-50" :disabled="busy" @click="removing = null; actionError = ''">Cancel</button>
                <button type="button" class="app-danger-btn disabled:opacity-50" :disabled="busy" @click="remove(rule)">
                  {{ busy ? 'Removing…' : 'Remove rule' }}
                </button>
              </div>
            </div>
          </li>
        </ul>
      </template>
    </div>
  </main>
</template>
