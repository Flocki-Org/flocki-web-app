<script setup lang="ts">
import { ref } from 'vue'
import { eventsApi, type Plan, type CoverageView } from '@/api/events'

const props = defineProps<{ plan: Plan; seriesId: string | number; date: string }>()
const emit = defineEmits<{ updated: [plan: Plan] }>()
const pending = ref<number | null>(null)
const error = ref('')
function status(entry: CoverageView) {
  if (entry.requested) return 'Coverage requested'
  return { rostered: 'Roster published', unassigned: 'Not rostered', cover: 'Needs cover', not_required: 'Not required' }[entry.state]
}
async function request(entry: CoverageView) {
  if (pending.value !== null || !entry.canRequest) return
  pending.value = entry.ministryId
  error.value = ''
  const key = props.plan.occurrence.key
  try {
    const updated = await eventsApi.requestCoverage(props.seriesId, props.date, entry.ministryId)
    if (props.plan.occurrence.key === key) emit('updated', updated)
  } catch (err: any) {
    error.value = err?.response?.data?.detail || 'Could not request cover. Refresh the plan and try again.'
  } finally { pending.value = null }
}
</script>

<template>
  <section class="app-panel space-y-3 p-4" aria-label="Ministry roster coverage">
    <div>
      <h2 class="font-semibold text-slate-900">Ministry coverage</h2>
      <p class="mt-1 text-sm text-slate-600">Assignments come from each ministry's roster. Request coverage if staffing is missing.</p>
    </div>
    <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
    <ul class="divide-y divide-slate-200">
      <li v-for="entry in plan.rosterCoverage" :key="entry.ministryId" class="flex flex-wrap items-start justify-between gap-2 py-3">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="font-medium text-slate-800">{{ entry.name }}</h3>
            <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="entry.state === 'rostered' ? 'bg-emerald-50 text-emerald-800' : entry.state === 'not_required' ? 'bg-slate-100 text-slate-600' : 'bg-amber-50 text-amber-900'">{{ status(entry) }}</span>
          </div>
          <ul v-if="entry.duties.length" class="mt-1 space-y-0.5 text-sm text-slate-600">
            <li v-for="duty in entry.duties" :key="duty.label">
              {{ duty.label }}: {{ duty.names.join(', ') || 'Unfilled' }}
              <span v-if="duty.needsCover" class="text-amber-800"> · Needs cover</span>
              <span v-else-if="duty.confirmed === duty.needed" class="text-emerald-800"> · Confirmed</span>
              <span v-else-if="duty.confirmed + duty.optional === duty.needed"> · Reply optional</span>
              <span v-else> · Awaiting reply</span>
            </li>
          </ul>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <RouterLink v-if="entry.canOpenRoster" class="app-link-btn" :to="{ name: 'ministry-schedule', params: { id: entry.ministryId }, query: { start: plan.occurrence.date } }">Open roster</RouterLink>
          <button v-if="entry.canRequest && !entry.requested" type="button" class="rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-semibold text-indigo-800 disabled:opacity-50" :disabled="pending !== null" @click="request(entry)">{{ pending === entry.ministryId ? 'Requesting…' : 'Request cover' }}</button>
        </div>
      </li>
    </ul>
  </section>
</template>
