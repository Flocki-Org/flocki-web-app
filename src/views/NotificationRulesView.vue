<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, nextTick, onMounted, ref } from 'vue'
import { axios } from '@/axios'

import type { RuleInput } from '@/api/peopleFlows'
import EmailBuilder from './EmailBuilder.vue'

type TargetKind = 'email' | 'email_group' | 'person' | 'group' | 'slack_dm' | 'slack_dm_group' | 'channel' | 'telegram_dm' | 'telegram_dm_group' | 'telegram_chat' | 'telegram_both'
type Delivery = 'email' | 'inbox' | 'slack_dm' | 'channel' | 'telegram_dm' | 'telegram_dm_group' | 'telegram_chat' | 'telegram_both'
type RecipientKind = 'person' | 'group'
const routing: Record<'email' | 'inbox' | 'slack_dm', Record<RecipientKind, TargetKind>> = {
  email: { person: 'email', group: 'email_group' },
  inbox: { person: 'person', group: 'group' },
  slack_dm: { person: 'slack_dm', group: 'slack_dm_group' },
}
const telegramDelivery = (kind: TargetKind): Delivery | null =>
  kind === 'telegram_dm' || kind === 'telegram_dm_group' || kind === 'telegram_chat' || kind === 'telegram_both' ? kind : null
const deliveryFor = (kind: TargetKind): Delivery =>
  kind.startsWith('email') ? 'email' : kind === 'channel' ? 'channel' : kind.startsWith('slack_dm') ? 'slack_dm' : telegramDelivery(kind) ?? 'inbox'
const recipientFor = (kind: TargetKind): RecipientKind =>
  kind === 'email_group' || kind === 'group' || kind === 'slack_dm_group' || kind === 'telegram_dm_group' || kind === 'telegram_chat' || kind === 'telegram_both' ? 'group' : 'person'
const groupOnlyDelivery = (value: Delivery) => value === 'channel' || value === 'telegram_dm_group' || value === 'telegram_chat' || value === 'telegram_both'
const personOnlyDelivery = (value: Delivery) => value === 'telegram_dm'
type Option = { id: string | number; label: string; scopeIds?: number[] }
type EventType = { variables?: string[]; key: string; label: string; scopeKind: 'global' | 'group' | 'optional' | 'party'; filterKinds?: 'group'[] }
type Rule = Omit<RuleInput, 'scopeRoleId'> & { id: number; scopeRoleId?: number | null; needsReview?: boolean }
const props = defineProps<{ stepId?: number; columnId?: number; staged?: RuleInput[] }>()
const emit = defineEmits<{ 'update:staged': [rules: RuleInput[]] }>()
const embedded = computed(() => props.stepId !== undefined || props.columnId !== undefined)
const creatingStep = computed(() => props.stepId === 0)
const isStep = (key?: string) => key === 'people_flow.step_entered' || key === 'people_flow.step_completed'
const isColumn = (key?: string) => key === 'ministry_task.column_entered' || key === 'ministry_task.column_left'
type RulesPage = {
  flowSteps?: { id: number; flowId: number; label: string; state: string }[]
  taskColumns?: { id: number; ministryId: number; label: string }[]
  emailConfigured?: boolean
  emailTemplates?: { id:number; variables:string[]; name:string; subject:string; heading:string; body:string; button:string; footer:string; accent:string }[]
  canManage: boolean
  admin: boolean
  types: EventType[]
  rules: Rule[]
  people: Option[]
  groups: Option[]
  channels: Option[]
  directMessages?: Option[]
  telegramPeople?: Option[]
  telegramGroups?: Option[]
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
const reviewingFilter = ref(false)
const removing = ref<number | null>(null)
const editorHeading = ref<HTMLElement | null>(null)
const addButton = ref<HTMLButtonElement | null>(null)

function filtersFor(type: EventType): 'group'[] {
  return type.filterKinds ?? (type.scopeKind === 'global' ? [] : type.scopeKind === 'party' ? ['group'] : ['group'])
}
const activityTypes = computed(() => state.value?.types.filter(type =>
  props.columnId !== undefined ? isColumn(type.key)
    : props.stepId !== undefined ? isStep(type.key)
      : state.value?.admin || filtersFor(type).includes('group') || isColumn(type.key)) ?? [])
const visibleRules = computed<Rule[]>(() => creatingStep.value
  ? (props.staged ?? []).map((rule, index) => ({ ...rule, id: index + 1 }))
  : state.value?.rules.filter(row => props.columnId !== undefined ? row.columnId === props.columnId : !embedded.value || row.stepId === props.stepId) ?? [])
const steps = computed(() => state.value?.flowSteps ?? [])
const columns = computed(() => state.value?.taskColumns ?? [])
const stepLabel = (id: number) => {
  const step = steps.value.find(item => item.id === id)
  return step ? step.label + (step.state === 'published' ? '' : ' (' + step.state + ')') : 'Unavailable step'
}
const columnLabel = (id: number) => columns.value.find(item => item.id === id)?.label ?? 'Unavailable column'
const selectedType = computed(() => activityTypes.value.find(type => type.key === draft.value?.eventType))
const permitGroup = computed(() => Boolean(selectedType.value && filtersFor(selectedType.value).includes('group')))
const permitAny = computed(() => Boolean(state.value?.admin && selectedType.value?.scopeKind !== 'group'))
const showFilter = permitGroup
const activityFilter = computed<string>({
  get: () => {
    const current = draft.value
    if (current?.scopeId != null) return `group:${current.scopeId}`
    return permitAny.value ? 'any' : ''
  },
  set: (choice) => {
    if (!draft.value) return
    draft.value.scopeId = choice.startsWith('group:') ? Number(choice.slice(6)) : null
    draft.value.scopeRoleId = null
    clearIneligibleTarget()
  },
})
const delivery = computed<Delivery>({
  get: () => deliveryFor(draft.value?.targetKind ?? 'person'),
  set: (value) => {
    if (!draft.value) return
    delete draft.value.templateId
    draft.value.targetKind = value === 'channel' || telegramDelivery(value as TargetKind)
      ? value as TargetKind
      : routing[value as 'email' | 'inbox' | 'slack_dm'][recipientFor(draft.value.targetKind)]
    draft.value.targetId = ''
  },
})
const recipientKind = computed<RecipientKind>({
  get: () => recipientFor(draft.value?.targetKind ?? 'person'),
  set: (value) => {
    const route = delivery.value
    if (!draft.value || groupOnlyDelivery(route) || personOnlyDelivery(route)) return
    draft.value.targetKind = routing[route as 'email' | 'inbox' | 'slack_dm'][value]
    draft.value.targetId = ''
  },
})

function destinations(kind: TargetKind) {
  if (kind === 'channel') return state.value?.channels ?? []
  if (kind === 'telegram_dm') return state.value?.telegramPeople ?? []
  if (kind === 'telegram_chat' || kind === 'telegram_both') return state.value?.telegramGroups ?? []
  const recipient = recipientFor(kind)
  if (recipient === 'group') return state.value?.groups ?? []
  return kind === 'slack_dm' ? state.value?.directMessages ?? [] : state.value?.people ?? []
}

const targets = computed(() => {
  const current = draft.value
  const choices = destinations(current?.targetKind ?? 'person')
  const scope = current?.scopeId
  if (scope == null) return choices
  return recipientKind.value === 'group' && delivery.value !== 'channel'
    ? choices.filter(option => Number(option.id) === scope)
    : choices.filter(option => option.scopeIds?.includes(scope))
})
const canAdd = computed(() => Boolean(state.value?.canManage && activityTypes.value.length
  && (state.value.admin || state.value.groups.length || props.columnId !== undefined)))
const templates = computed(()=>state.value?.emailTemplates ?? [])
const variables = computed(()=>[...new Set(activityTypes.value.flatMap(t=>t.variables ?? []))])
const chosen = computed(()=>templates.value.find(t=>t.id===draft.value?.templateId))
const missing = computed(()=>chosen.value?.variables.filter(v=>!selectedType.value?.variables?.includes(v)) ?? [])
async function templateSaved(id:number|null){
  if (draft.value && delivery.value==='email' && id) draft.value.templateId=id
  feedback.value=id?tr('Email template saved.'):tr('Email template deleted.')
  await load()
}
const valid = computed(() => {
  const row = draft.value
  const page = state.value
  if (!row || !page?.canManage || !selectedType.value) return false
  if (delivery.value==='email' && (!chosen.value || missing.value.length || (row.enabled && !page.emailConfigured))) return false
  if (isStep(row.eventType) && !creatingStep.value && !steps.value.some(s => s.id === row.stepId && s.state !== 'archived')) return false
  if (isColumn(row.eventType) && !columns.value.some(column => column.id === row.columnId)) return false
  const validScope = row.scopeId != null
    ? row.scopeRoleId == null && permitGroup.value && page.groups.some(group => Number(group.id) === row.scopeId)
    : row.scopeRoleId == null && (permitAny.value || isColumn(row.eventType) || isStep(row.eventType))
  return Boolean(validScope && targets.value.some(target => String(target.id) === row.targetId))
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
  return { eventType: props.columnId !== undefined ? 'ministry_task.column_entered' : embedded.value ? 'people_flow.step_entered' : '',
    ...(props.columnId !== undefined ? { columnId: props.columnId, notifyActor: false } : embedded.value ? { stepId: props.stepId || undefined, notifyActor: false } : {}), scopeId: null, scopeRoleId: null, targetKind: 'person', targetId: '', enabled: true }
}

function changeActivity() {
  if (!draft.value) return
  if (isStep(draft.value.eventType)) {
    draft.value.notifyActor ??= false
    delete draft.value.columnId
  } else if (isColumn(draft.value.eventType)) {
    draft.value.columnId = props.columnId ?? draft.value.columnId
    draft.value.notifyActor ??= false
    delete draft.value.stepId
  } else {
    delete draft.value.stepId
    delete draft.value.columnId
    delete draft.value.notifyActor
  }
  draft.value.scopeId = null
  draft.value.scopeRoleId = null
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
  reviewingFilter.value = rule?.needsReview === true
  draft.value = rule ? {
    ...(rule.templateId ? { templateId: rule.templateId } : {}),
    ...(isStep(rule.eventType) ? { stepId: rule.stepId, notifyActor: rule.notifyActor } : {}),
    ...(isColumn(rule.eventType) ? { columnId: rule.columnId, notifyActor: rule.notifyActor } : {}),
    eventType: rule.eventType,
    scopeId: reviewingFilter.value ? null : rule.scopeId,
    scopeRoleId: reviewingFilter.value ? null : rule.scopeRoleId ?? null,
    targetKind: rule.targetKind, targetId: String(rule.targetId),
    enabled: !reviewingFilter.value && rule.enabled,
  } : newDraft()
  await nextTick()
  editorHeading.value?.focus()
}

function closeEditor() {
  draft.value = null
  editing.value = null
  reviewingFilter.value = false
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
  if (creatingStep.value) {
    const pending = [...(props.staged ?? [])]
    if (id === null) pending.push(rule)
    else pending[id - 1] = rule
    emit('update:staged', pending)
    closeEditor()
    return
  }
  feedback.value = ''
  actionError.value = ''
  busy.value = true
  try {
    if (id === null) await axios.post(path, rule)
    else await axios.put(`${path}/${id}`, rule)
    closeEditor()
    feedback.value = id === null ? tr('Notification rule added.') : tr('Notification rule updated.')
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
  if (creatingStep.value) {
    emit('update:staged', (props.staged ?? []).filter((_, i) => i + 1 !== rule.id))
    removing.value = null
    return
  }
  feedback.value = ''
  actionError.value = ''
  busy.value = true
  try {
    await axios.delete(`${path}/${rule.id}`)
    removing.value = null
    feedback.value = tr('Notification rule removed.')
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

function scopeLabel(rule: Rule) {
  if (rule.needsReview) return null
  if (rule.scopeId != null) return state.value?.groups.find(row => Number(row.id) === rule.scopeId)?.label ?? 'Unavailable group'
  if (rule.scopeRoleId != null) return null
  const type = state.value?.types.find(row => row.key === rule.eventType)
  return type && filtersFor(type).length ? 'Any activity' : null
}

const targetLabels: Record<Delivery, string> = {
  email: 'Email', inbox: 'Flocki inbox', channel: 'Slack channel', slack_dm: 'Slack DM',
  telegram_dm: 'Telegram private message', telegram_dm_group: 'Telegram linked members',
  telegram_chat: 'Telegram mapped chat', telegram_both: 'Telegram chat and linked members',
}

function destinationLabel(rule: Rule) {
  const destination = destinations(rule.targetKind).find(row => String(row.id) === String(rule.targetId))?.label
  const recipient = recipientFor(rule.targetKind)
  const type = rule.targetKind === 'channel' ? 'channel' : recipient
  if (!destination) return `Unavailable ${type}`
  return recipient === 'person' ? destination : `${destination} (${recipient})`
}

onMounted(load)
</script>

<template>
  <section :class="embedded ? 'mt-5 border-t pt-4' : 'app-page'">
    <header :class="embedded ? 'flex items-start justify-between gap-3' : 'app-page-header justify-between'">
      <div v-if="embedded" class="min-w-0">
        <h3 class="font-semibold">{{ props.columnId !== undefined ? tr('Column notifications') : tr('Step notifications') }}</h3>
        <p v-if="creatingStep" class="text-sm text-slate-600">{{ tr('Rules for this new step are created when you save the flow.') }}</p>
        <p v-else-if="props.columnId !== undefined" class="text-sm text-slate-600">{{ tr('These rules run when a task enters or leaves this column. Changes also appear in Settings → Notification rules.') }}</p>
        <p v-else class="text-sm text-slate-600">{{ tr('Rule changes save immediately in Settings → Notification rules. Draft flows stay silent.') }}</p>
      </div>
      <div v-else class="min-w-0">
        <p class="text-sm font-medium text-slate-500">{{ tr('Settings') }}</p>
        <h1>{{ tr('Notification rules') }}</h1>
        <p class="mt-1 text-sm text-slate-600">{{ tr('Choose which Flocki activity sends a notification, and where it goes.') }}</p>
      </div>
      <button v-if="canAdd && !loading && !forbidden" ref="addButton" type="button" class="shrink-0 whitespace-nowrap rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50"
        :disabled="busy" @click="openEditor()">{{ tr('Add rule') }}</button>
    </header>

    <div :class="embedded ? 'mt-3 space-y-3' : 'app-page-section max-w-5xl space-y-4'">
      <p v-if="loading" role="status" class="text-sm text-slate-600">{{ tr('Loading notification rules…') }}</p>
      <p v-else-if="forbidden" role="alert" class="rounded-lg border border-slate-200 p-4">
        {{ tr('You do not have permission to manage notification rules.') }}
      </p>
      <div v-else-if="loadError" class="rounded-lg border border-red-200 p-4 text-red-700">
        <p role="alert">{{ loadError }}</p>
        <button class="app-link-btn disabled:opacity-50 mt-2" type="button" @click="load">{{ tr('Try again') }}</button>
      </div>

      <template v-else-if="state?.canManage">
        <p v-if="embedded && !activityTypes.length" class="text-sm text-slate-600">{{ props.columnId !== undefined ? tr('Managing column rules requires ministry task management.') : tr('Managing step rules requires People Flows and notification management permissions.') }}</p>
        <p v-else-if="!state.admin" class="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          {{ tr('You can manage rules for the groups you oversee. Only available groups and destinations are listed.') }}
        </p>
        <p v-if="feedback" role="status" class="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{{ feedback }}</p>

        <EmailBuilder v-if="!embedded && state.admin && state.emailTemplates" :templates="templates" :variables="variables" @saved="templateSaved" />
        <form v-if="draft" class="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
          aria-labelledby="notification-rule-editor" @submit.prevent="save">
          <h2 id="notification-rule-editor" ref="editorHeading" tabindex="-1" class="mb-4 text-lg font-semibold">
            {{ editing === null ? tr('New notification rule') : tr('Edit notification rule') }}
          </h2>
          <p v-if="reviewingFilter" class="mb-4 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            {{ tr('The previous filter no longer applies to this activity. This rule is paused. Review the filter and enable it if you want it to send again.') }}
          </p>
          <fieldset :disabled="busy" class="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            <label class="block min-w-0 text-sm font-medium">
              {{ tr('When this happens') }}
              <select v-model="draft.eventType" name="activity-type" required class="app-field mt-1 w-full" @change="changeActivity">
                <option disabled value="">{{ tr('Choose a Flocki activity') }}</option>
                <option v-for="type in activityTypes" :key="type.key" :value="type.key">{{ type.label }}</option>
              </select>
            </label>
            <label v-if="isStep(draft.eventType) && !embedded" class="block text-sm font-medium">
              {{ tr('Flow and step') }}
              <select v-model="draft.stepId" name="flow-step" class="app-field mt-1 w-full" required>
                <option disabled :value="undefined">{{ tr('Choose a flow step') }}</option>
                <option v-for="step in steps" :key="step.id" :value="step.id" :disabled="step.state === 'archived'">
                  {{ stepLabel(step.id) }}
                </option>
              </select>
            </label>
            <label v-if="isColumn(draft.eventType) && props.columnId === undefined" class="block text-sm font-medium">
              {{ tr('Ministry and column') }}
              <select v-model="draft.columnId" name="task-column" class="app-field mt-1 w-full" required>
                <option disabled :value="undefined">{{ tr('Choose a column') }}</option>
                <option v-for="column in columns" :key="column.id" :value="column.id">{{ column.label }}</option>
              </select>
            </label>
            <label v-if="showFilter" class="block min-w-0 text-sm font-medium">
              {{ tr('Filter activity') }}
              <select v-model="activityFilter" name="event-scope" aria-describedby="notification-rule-scope-help"
                class="app-field mt-1 w-full" required>
                <option v-if="permitAny" value="any">{{ tr('Any') }}</option>
                <option v-else value="" disabled>{{ tr('Choose a group') }}</option>
                <optgroup v-if="permitGroup && state.groups.length" :label="tr('Groups')">
                  <option v-for="group in state.groups" :key="group.id" :value="'group:' + group.id">{{ group.label }}</option>
                </optgroup>
              </select>
              <span id="notification-rule-scope-help" class="mt-1 block text-xs font-normal text-slate-600">
                {{ tr('This filters what triggers the rule. It does not choose who receives it.') }}
                {{ activityFilter === 'any' ? tr('Any includes all matching activity in this church.') : '' }}
              </span>
            </label>
            <label class="block min-w-0 text-sm font-medium">
              {{ tr('Deliver to') }}
              <select v-model="delivery" name="delivery" class="app-field mt-1 w-full">
                <option value="inbox">Flocki inbox</option>
                <option v-if="state.emailTemplates" value="email">{{ tr('Email') }}</option>
                <option value="slack_dm">Slack DM</option>
                <option value="channel">{{ tr('An approved Slack channel') }}</option>
                <option value="telegram_dm">Telegram private message</option>
                <option value="telegram_dm_group">Telegram linked members</option>
                <option value="telegram_chat">Telegram mapped chat</option>
                <option value="telegram_both">Telegram chat and linked members</option>
              </select>
            </label>
            <label v-if="!groupOnlyDelivery(delivery) && !personOnlyDelivery(delivery)" class="block min-w-0 text-sm font-medium">
              {{ tr('Recipient type') }}
              <select v-model="recipientKind" name="recipient-kind" class="app-field mt-1 w-full">
                <option value="person">{{ tr('Person') }}</option>
                <option value="group">{{ tr('Group') }}</option>
              </select>
            </label>
            <label class="block min-w-0 text-sm font-medium" :class="{ 'sm:col-span-2': !groupOnlyDelivery(delivery) }">
              {{ delivery === 'channel' ? 'Slack channel' : recipientKind === 'group' ? tr('Recipient group') : tr('Recipient') }}
              <select v-model="draft.targetId" name="recipient" required class="app-field mt-1 w-full">
                <option disabled value="">{{ targets.length ? tr('Choose a destination') : tr('No destinations available') }}</option>
                <option v-for="target in targets" :key="target.id" :value="String(target.id)">{{ target.label }}</option>
              </select>
            </label>
            <p v-if="delivery === 'channel' && !targets.length" class="text-sm text-slate-600 sm:col-span-2">
              {{ tr('No approved Slack channels are available. A Flocki admin can check the Slack settings.') }}
            </p>
            <p v-if="delivery === 'slack_dm' && recipientKind === 'person' && !targets.length" class="text-sm text-slate-600 sm:col-span-2">
              {{ tr('No Slack DM recipients are available. Recipients must link their Slack account and enable Slack DMs.') }}
            </p>
            <p v-if="delivery === 'slack_dm' && recipientKind !== 'person'" class="text-sm text-slate-600 sm:col-span-2">
              {{ tr('Only eligible members of the selected') }} {{ recipientKind }} {{ tr('who linked Slack and enabled Slack DMs will receive this.') }}
            </p>
            <p v-if="delivery === 'telegram_dm' && !targets.length" class="text-sm text-slate-600 sm:col-span-2">
              {{ tr('No Telegram recipients are available. Recipients need an approved private Telegram link.') }}
            </p>
            <p v-if="delivery === 'telegram_dm_group'" class="text-sm text-slate-600 sm:col-span-2">
              {{ tr('Linked members of the selected group receive a private Telegram message, including people without a Flocki account.') }}
            </p>
            <p v-if="delivery === 'telegram_chat' || delivery === 'telegram_both'" class="text-sm text-slate-600 sm:col-span-2">
              {{ tr('Shared Telegram chats can include people outside Flocki. Messages stay minimal and include an authenticated Flocki link.') }}
            </p>
            <p v-if="(delivery === 'telegram_chat' || delivery === 'telegram_both') && !targets.length" class="text-sm text-slate-600 sm:col-span-2">
              {{ tr('No mapped Telegram groups are available. Map a group in Telegram settings, then choose it here.') }}
            </p>
            <div v-if="delivery==='email'" class="space-y-2 text-sm sm:col-span-2">
              <label>{{ tr('Email template') }}
                <select v-model="draft.templateId" name="email-template" class="app-field w-full" required>
                  <option disabled :value="undefined">{{ tr('Choose a template') }}</option>
                  <option v-for="t in templates" :key="t.id" :value="t.id">{{t.name}}</option>
                </select>
              </label>
              <p v-if="!templates.length">{{state.admin?tr('Create a template in Settings → Notification rules.'):tr('Ask an administrator to create a template.')}}</p>
              <p v-if="selectedType && missing.length" role="alert" class="text-amber-800">{{ tr('Unavailable for this activity —') }} {{ missing.join(', ') }}{{ tr('. Choose another template.') }}</p>
              <p v-if="!state.emailConfigured" class="text-amber-800">{{ tr('Email delivery is off or incomplete. Uncheck Enable this rule to save it paused.') }}</p>
              <p>{{ tr('Only accounts subscribed to email notifications receive messages. Recipients without access receive a generic message with a sign-in link.') }}</p>
            </div>
            <label class="flex items-center gap-2 text-sm font-medium sm:col-span-2">
              <input v-model="draft.enabled" type="checkbox" class="size-4 rounded border-slate-300" />
              {{ tr('Enable this rule') }}
            </label>
            <label v-if="(isStep(draft.eventType) || isColumn(draft.eventType)) && delivery !== 'channel' && delivery !== 'telegram_chat'" class="flex items-center gap-2 text-sm sm:col-span-2">
              <input v-model="draft.notifyActor" type="checkbox" name="notify-actor" />
              {{ tr('Include the person making the change if they are a recipient') }}
            </label>
            <p v-if="draft.eventType === 'people_flow.step_entered' && delivery === 'inbox'" class="text-xs text-slate-600 sm:col-span-2">
              {{ tr('Recipients without board access can see the name, current step, flow, instructions and due date while this step is active.') }}
            </p>
          </fieldset>
          <p v-if="actionError" role="alert" class="mt-3 text-sm text-red-700">{{ actionError }}</p>
          <div class="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" class="app-link-btn disabled:opacity-50" :disabled="busy" @click="cancelEditor">{{ tr('Cancel') }}</button>
            <button type="submit" class="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50" :disabled="!valid || busy">{{ busy ? tr('Saving…') : tr('Save rule') }}</button>
          </div>
        </form>

        <div v-if="!visibleRules.length" class="rounded-xl border border-dashed border-slate-300 p-6">
          <h2 class="font-semibold">{{ tr('No notification rules yet') }}</h2>
          <p class="mt-1 text-sm text-slate-600">
            {{ canAdd ? tr('Add a rule to send a Flocki inbox notification, email, Slack DM, channel post, or Telegram message.') : tr('No activities or group scopes are available for your account.') }}
          </p>
        </div>
        <ul v-else class="space-y-3" :aria-label="tr('Configured notification rules')">
          <li v-for="rule in visibleRules" :key="rule.id" class="rounded-xl border border-slate-200 bg-white p-4">
            <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div class="min-w-0 break-words">
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="font-semibold">{{ eventLabel(rule.eventType) }}</h2>
                  <span class="rounded-full px-2 py-0.5 text-xs font-medium"
                     :class="rule.needsReview ? 'bg-amber-100 text-amber-900' : rule.enabled ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-700'">
                    {{ rule.needsReview ? tr('Paused · Review activity filter') : rule.enabled ? tr('Enabled') : tr('Paused') }}
                  </span>
                </div>
                <p class="mt-1 text-sm text-slate-600">
                  <template v-if="rule.stepId">{{ stepLabel(rule.stepId) }} · </template>
                  <template v-if="rule.columnId">{{ columnLabel(rule.columnId) }} · </template>
                  <template v-if="scopeLabel(rule)">{{ scopeLabel(rule) }} <span aria-hidden="true">·</span> </template>
                  {{ targetLabels[deliveryFor(rule.targetKind)] }}: {{ destinationLabel(rule) }} <span v-if="rule.templateId"> · {{ templates.find(t=>t.id===rule.templateId)?.name }}</span>
                </p>
              </div>
              <div class="flex shrink-0 flex-wrap gap-2">
                <button type="button" class="app-link-btn disabled:opacity-50" :disabled="busy" @click="openEditor(rule)">{{ tr('Edit') }}</button>
                <button type="button" class="app-link-btn disabled:opacity-50" :disabled="busy" @click="confirmRemove(rule)">{{ tr('Remove') }}</button>
              </div>
            </div>
            <div v-if="removing === rule.id" class="mt-3 border-t border-slate-200 pt-3">
              <p class="text-sm text-slate-700">{{ tr('Remove this rule? Previously sent notifications will stay where they are.') }}</p>
              <p v-if="actionError" role="alert" class="mt-2 text-sm text-red-700">{{ actionError }}</p>
              <div class="mt-2 flex flex-wrap gap-2">
                <button type="button" class="app-link-btn disabled:opacity-50" :disabled="busy" @click="removing = null; actionError = ''">{{ tr('Cancel') }}</button>
                <button type="button" class="app-danger-btn disabled:opacity-50" :disabled="busy" @click="remove(rule)">
                  {{ busy ? tr('Removing…') : tr('Remove rule') }}
                </button>
              </div>
            </div>
          </li>
        </ul>
      </template>
    </div>
  </section>
</template>
