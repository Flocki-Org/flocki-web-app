<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { eventsApi, type Plan, type PlanItem } from '@/api/events'
import ReplyBadge from '@/views/Ministries/ReplyBadge.vue'
import { groupMinistryRosters, ministriesCoveredSummary, type MinistryRosterGroup, type ReaderConflict } from '@/utils/serviceMinistryRosters'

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
const groups = computed(() => groupMinistryRosters(props.plan, props.items, props.readerConflicts))
const summary = computed(() => ministriesCoveredSummary(groups.value))

watch(() => props.plan.occurrence.key, () => { userOpen.value = {} })

function isOpen(group: MinistryRosterGroup) {
  return group.key in userOpen.value ? userOpen.value[group.key] : group.needsAttention
}

function onToggle(group: MinistryRosterGroup, event: Event) {
  userOpen.value = { ...userOpen.value, [group.key]: (event.target as HTMLDetailsElement).open }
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
    error.value = typeof detail === 'string' ? detail : 'Could not request cover. Refresh the plan and try again.'
  } finally {
    pending.value = null
  }
}
</script>

<template>
  <section class="app-panel space-y-3 p-4" aria-label="Ministry Rosters">
    <div class="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 class="font-semibold text-slate-900">Ministry Rosters</h2>
        <p class="mt-1 text-sm text-slate-600">Assignments come from each ministry's roster. Coverage is separate from individual replies.</p>
      </div>
      <p v-if="summary" class="text-sm text-slate-600">{{ summary }}</p>
    </div>
    <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
    <ul v-if="readerConflicts.length" class="space-y-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-950">
      <li v-for="{ item, match, assigned } in readerConflicts" :key="item.editorId ?? item.id ?? assigned" class="flex flex-wrap items-center justify-between gap-2">
        <span><strong>{{ item.scriptureReference || item.title || 'Scripture reading' }}:</strong>
          {{ assigned }} is on the plan<span v-if="match">; {{ match.personName }} is on the roster.</span><span v-else>, but their roster assignment is no longer available.</span>
        </span>
        <button v-if="match && canEdit" type="button" class="rounded-md border border-orange-300 bg-white px-3 py-2 font-semibold text-orange-950 hover:bg-orange-100 disabled:opacity-50"
          :disabled="saving" @click="emit('use-rostered-reader', { item, dutyId: match.id })">Use rostered reader</button>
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
                :to="{ name: 'ministry-schedule', params: { id: group.ministryId }, query: { start: plan.occurrence.date } }">Open roster</RouterLink>
              <button v-if="group.canRequest" type="button"
                class="rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-800 disabled:opacity-50"
                :disabled="pending !== null" @click="request(group)">{{ pending === group.ministryId ? 'Requesting…' : 'Request cover' }}</button>
            </div>
          </summary>
          <ul class="mt-2 space-y-1.5 text-sm text-slate-700">
            <li v-for="person in group.people" :key="person.key" class="flex flex-wrap items-center gap-2">
              <strong>{{ person.name }}</strong>
              <span v-if="person.duty">· {{ person.duty }}</span>
              <ReplyBadge v-if="person.personId" :response="person.response" :expected="person.responseExpected" />
              <span v-else-if="person.needsCover" class="text-amber-800">Needs cover</span>
              <button v-if="person.linked && person.linkedEditorId != null" type="button" class="text-sky-800"
                @click="emit('open-item', person.linkedEditorId)">Linked</button>
              <span v-else-if="person.linked" class="text-sky-800">Linked</span>
            </li>
          </ul>
        </details>
      </li>
    </ul>
  </section>
</template>
