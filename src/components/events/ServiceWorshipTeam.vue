<script setup lang="ts">
import { computed } from 'vue'
import { serviceWorshipTeam, type WorshipTeamPlan } from '@/utils/serviceWorshipTeam'

const props = defineProps<{ plan: WorshipTeamPlan; modelValue: number | null; canEdit: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [id: number | null] }>()
const selection = computed({
  get: () => props.modelValue,
  set: (id: number | null) => emit('update:modelValue', id),
})
const team = computed(() => serviceWorshipTeam(props.plan, props.modelValue))
const rostered = computed(() => props.plan.rosteredWorshipTeam)
const options = computed(() => props.plan.worshipTeamOptions ?? [])
const outsideMinistry = computed(() => props.modelValue != null && !options.value.some(option => option.id === props.modelValue))
const mismatch = computed(() => !!rostered.value && props.modelValue != null && props.modelValue !== rostered.value.id)
const automatic = computed(() => !!rostered.value && (props.plan.status !== 'final' || props.plan.worshipTeamGroupId != null))
function useRostered() {
  if (rostered.value && props.canEdit) selection.value = props.plan.status === 'final' ? rostered.value.id : null
}
</script>

<template>
  <section class="rounded-xl border border-slate-200 bg-white p-4" aria-label="Service worship team">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0">
        <label v-if="canEdit" for="service-worship-team" class="block text-sm font-semibold text-slate-800">Worship team</label>
        <h2 v-else class="text-sm font-semibold text-slate-800">Worship team</h2>
        <p id="service-worship-team-help" class="mt-1 text-sm text-slate-600">The default for songs on this plan. Individual songs can have a different team.</p>
      </div>
      <select v-if="canEdit" id="service-worship-team" v-model="selection" class="app-field w-full sm:w-64"
        aria-describedby="service-worship-team-help">
        <option :value="null">{{ automatic ? 'Follow roster: ' + rostered?.name : 'No team selected' }}</option>
        <option v-if="outsideMinistry" :value="modelValue" disabled>{{ team?.name }} (existing selection)</option>
        <option v-for="group in options" :key="group.id" :value="group.id">{{ group.name }}</option>
      </select>
      <p v-else class="text-sm font-medium text-slate-800">{{ team?.name || 'No team selected' }}</p>
    </div>
    <p v-if="canEdit && !options.length" class="mt-2 text-xs text-slate-500">No active teams are available in the Worship ministry.</p>
    <div v-if="mismatch" class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <p role="status">The Worship roster has <strong>{{ rostered?.name }}</strong> for this service. The plan is using <strong>{{ team?.name }}</strong>.</p>
      <button v-if="canEdit" type="button" class="font-semibold underline decoration-amber-600 underline-offset-2 hover:text-amber-950" @click="useRostered">Use rostered team</button>
    </div>
    <div v-else-if="canEdit && rostered && !team" class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
      <p><strong>{{ rostered.name }}</strong> is rostered for this service.</p>
      <button type="button" class="font-semibold text-indigo-700 underline underline-offset-2" @click="useRostered">Use rostered team</button>
    </div>
  </section>
</template>
