<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, ref, watch } from 'vue'
import { eventsApi, type Plan, type PlanItem } from '@/api/events'
import ReplyBadge from '@/views/Ministries/ReplyBadge.vue'
import {
  groupMinistryRosters,
  ministriesAttentionSummary,
  ministriesCoveredSummary,
  ministriesNeedAttention,
  type MinistryRosterGroup,
  type ReaderConflict,
} from '@/utils/serviceMinistryRosters'

const props = defineProps<{
  plan: Plan
  seriesId: string | number
  date: string
  items: Array<PlanItem & { editorId?: number }>
  readerConflicts: ReaderConflict[]
  canEdit: boolean
  saving: boolean
}>()
const emit = defineEmits<{
  updated: [plan: Plan]
  'use-rostered-reader': [payload: { item: ReaderConflict['item']; dutyId: number }]
  'open-item': [editorId: number]
}>()

const pending = ref<number | null>(null)
const error = ref('')
const userOpen = ref<Record<string, boolean>>({})
const sectionUserOpen = ref<boolean | null>(null)
const groups = computed(() => groupMinistryRosters(props.plan, props.items, props.readerConflicts))
const summary = computed(() => ministriesCoveredSummary(groups.value))
const attentionSummary = computed(() => ministriesAttentionSummary(groups.value))
const sectionOpen = computed(() => sectionUserOpen.value ?? ministriesNeedAttention(groups.value))

watch(() => props.plan.occurrence.key, () => {
  userOpen.value = {}
  sectionUserOpen.value = null
})

function isOpen(group: MinistryRosterGroup) {
  return group.key in userOpen.value ? userOpen.value[group.key] : group.needsAttention
}

function onToggle(group: MinistryRosterGroup, event: Event) {
  if (event.target !== event.currentTarget) return
  userOpen.value = { ...userOpen.value, [group.key]: (event.target as HTMLDetailsElement).open }
}

function onSectionToggle(event: Event) {
  if (event.target !== event.currentTarget) return
  sectionUserOpen.value = (event.target as HTMLDetailsElement).open
}

function coverageClass(group: MinistryRosterGroup) {
  if (group.coverageTone === 'ok') return 'bg-emerald-50 text-emerald-800'
  if (group.coverageTone === 'muted') return 'bg-slate-100 text-slate-600'
  return 'bg-amber-50 text-amber-900'
}

async function request(group: MinistryRosterGroup) {
  if (pending.value !== null || !group.canRequest || group.ministryId == null) return
  pending.value = group.ministryId
  error.value = ''
  const key = props.plan.occurrence.key
  try {
    const updated = await eventsApi.requestCoverage(props.seriesId, props.date, group.ministryId)
    if (props.plan.occurrence.key === key) emit('updated', updated)
  } catch (err) {
    const detail = (err as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
    error.value = typeof detail === 'string' ? detail : tr('Could not request cover. Refresh the plan and try again.')
  } finally {
    pending.value = null
  }
}
</script>

<template>
  <details class="rounded-xl border border-slate-200 bg-white" :aria-label="tr('Ministry Rosters')"
    :open="sectionOpen" @toggle="onSectionToggle">
    <summary class="cursor-pointer rounded-xl px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-50">
      {{ tr('Ministry Rosters') }}
      <span v-if="summary" class="ml-2 font-normal text-slate-600">{{ summary }}</span>
      <span v-if="attentionSummary" class="ml-2 font-normal text-amber-900">{{ attentionSummary }}</span>
    </summary>
    <div class="space-y-3 px-3 pb-3">
      <p class="px-1 text-sm text-slate-600">{{ tr('Assignments come from each ministry\'s roster. Coverage is separate from individual replies.') }}</p>
      <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
      <ul v-if="readerConflicts.length" class="space-y-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-950">
        <li v-for="{ item, match, assigned } in readerConflicts" :key="item.editorId ?? item.id ?? assigned" class="flex flex-wrap items-center justify-between gap-2">
          <span><strong>{{ item.scriptureReference || item.title || tr('Scripture reading') }}:</strong>
            {{ assigned }} {{ tr('is on the plan') }}<span v-if="match">; {{ match.personName }} {{ tr('is on the roster.') }}</span><span v-else>{{ tr(', but their roster assignment is no longer available.') }}</span>
          </span>
          <button v-if="match && canEdit" type="button" class="rounded-md border border-orange-300 bg-white px-3 py-2 font-semibold text-orange-950 hover:bg-orange-100 disabled:opacity-50"
            :disabled="saving" @click="emit('use-rostered-reader', { item, dutyId: match.id })">{{ tr('Use rostered reader') }}</button>
        </li>
      </ul>
      <ul class="divide-y divide-slate-200">
        <li v-for="group in groups" :key="group.key" class="py-2">
          <details :open="isOpen(group)" @toggle="onToggle(group, $event)">
            <summary class="flex cursor-pointer flex-wrap items-start justify-between gap-2 py-1">
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="font-medium text-slate-800">{{ group.name }}</h3>
                  <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="coverageClass(group)">{{ group.coverageLabel }}</span>
                </div>
                <p class="mt-1 text-sm text-slate-600">
                  <template v-if="group.collapsedDetail">{{ group.collapsedDetail }} · </template>{{ group.staffingSummary }}
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-2" @click.stop>
                <RouterLink v-if="group.canOpenRoster && group.ministryId" class="app-link-btn"
                  :to="{ name: 'ministry-schedule', params: { id: group.ministryId }, query: { start: plan.occurrence.date } }">{{ tr('Open roster') }}</RouterLink>
                <button v-if="group.canRequest" type="button"
                  class="rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-800 disabled:opacity-50"
                  :disabled="pending !== null" @click="request(group)">{{ pending === group.ministryId ? tr('Requesting…') : tr('Request cover') }}</button>
              </div>
            </summary>
            <ul class="mt-2 space-y-1.5 text-sm text-slate-700">
              <li v-for="person in group.people" :key="person.key" class="flex flex-wrap items-center gap-2">
                <strong>{{ person.name }}</strong>
                <span v-if="person.duty">· {{ person.duty }}</span>
                <ReplyBadge v-if="person.personId" :response="person.response" :expected="person.responseExpected" />
                <span v-else-if="person.needsCover" class="text-amber-800">{{ tr('Needs cover') }}</span>
                <button v-if="person.linked && person.linkedEditorId != null" type="button" class="text-sky-800"
                  @click="emit('open-item', person.linkedEditorId)">{{ tr('Linked') }}</button>
                <span v-else-if="person.linked" class="text-sky-800">{{ tr('Linked') }}</span>
                <p v-if="person.note" class="basis-full whitespace-pre-line break-words text-xs text-slate-600">{{ tr('Note:') }} {{ person.note }}</p>
              </li>
            </ul>
          </details>
        </li>
      </ul>
    </div>
  </details>
</template>
