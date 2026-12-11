<script setup lang="ts">
import { computed } from 'vue'
import {
  assignmentResponseLabels, currentAssignmentResponse, serviceItemAssignee,
  type AssignmentResponse, type AssignmentResponseStatus, type PlanItem,
} from '@/api/events'

const props = defineProps<{ item: PlanItem; worshipTeamGroupId?: number | null }>()
const emit = defineEmits<{ 'update:response': [response: AssignmentResponse | null] }>()

const assignee = computed(() => serviceItemAssignee(props.item, props.worshipTeamGroupId))
const response = computed(() => currentAssignmentResponse(props.item, props.worshipTeamGroupId))

function updateStatus(event: Event) {
  const status = (event.target as HTMLSelectElement).value as AssignmentResponseStatus | ''
  emit('update:response', status && assignee.value ? { status, assignee: assignee.value, note: response.value?.note } : null)
}

function updateNote(event: Event) {
  if (!response.value) return
  emit('update:response', { ...response.value, note: (event.target as HTMLTextAreaElement).value })
}
</script>

<template>
  <section v-if="assignee" class="space-y-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
    <div>
      <p class="text-sm font-medium text-slate-800">Assignment response</p>
      <p class="text-xs text-slate-500">Record what the person or team told you. This doesn’t track who opened Flocki.</p>
    </div>
    <div class="grid gap-3 sm:grid-cols-2">
      <label class="block text-sm text-slate-700">
        Response received
        <select class="app-field mt-1" :value="response?.status ?? ''" @change="updateStatus">
          <option value="">No response recorded</option>
          <option v-for="(label, status) in assignmentResponseLabels" :key="status" :value="status">{{ label }}</option>
        </select>
      </label>
      <label v-if="response" class="block text-sm text-slate-700">
        Response note (optional)
        <textarea class="app-field mt-1" :value="response.note ?? ''" rows="2" maxlength="500"
          placeholder="e.g. Happy to read, but please send the passage." @input="updateNote" />
      </label>
    </div>
  </section>
</template>
