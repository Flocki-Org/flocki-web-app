<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ministryRosters, rosterError, type RosterPerson } from '@/api/ministryRosters'
import { accessIdentity, hasPermission } from '@/accessSession'
import { eventsApi, type Plan } from '@/api/events'
import { axios } from '@/axios'
import ReplyBadge from '@/views/Ministries/ReplyBadge.vue'
import Button from '@/components/Forms/Button.vue'

const props = defineProps<{ seriesId: string; date: string; plan: Plan }>()
const emit = defineEmits<{ updated: [plan: Plan] }>()
const people = ref<RosterPerson[]>([])
const choice = ref<number | ''>('')
const pending = ref(false)
const saving = ref(false)
const message = ref('')
const error = ref('')
const canSchedule = computed(() => !props.plan.leadingRoster && props.plan.canAssignLeader && props.plan.occurrence.status !== 'cancelled')
const canOpen = computed(() => props.plan.leadingRoster && (hasPermission('departments.view') ||
  hasPermission('departments.edit') || accessIdentity.value?.rosterMinistryIds?.includes(props.plan.leadingMinistryId!)))
const unavailable = computed(() => ['declined','unavailable'].includes(props.plan.leaderReply ?? ''))
watch(() => props.plan.serviceLeader?.id, id => { choice.value = id ?? '' }, { immediate: true })

async function load() {
  if (!canSchedule.value) return
  pending.value = true
  error.value = ''
  try { people.value = (await ministryRosters.read()).members }
  catch (err) { error.value = rosterError(err, 'Could not load eligible leaders.') }
  finally { pending.value = false }
}
onMounted(load)
async function save(review = false) {
  if (saving.value) return
  const { seriesId, date, plan } = props
  const personId = (review ? plan.serviceLeader?.id : choice.value) || null
  if (!review && plan.leadingRoster && !confirm(personId
    ? 'Publish this assignment and invite the selected leader? This replaces any current assignment.'
    : 'Cancel this assignment and invalidate the invitation?')) return
  saving.value = true
  error.value = message.value = ''
  try {
    if (review) {
      await axios.post('/events/occurrences/' + seriesId + '/' + date + '/service-leader/confirm',
        { personId, slotId: plan.leaderSlotId })
    } else {
      await ministryRosters.assign(seriesId, date, personId, plan.leaderSlotId, plan.leaderRevision)
    }
    emit('updated', await eventsApi.plan(seriesId, date))
    message.value = review ? 'Leader change confirmed.' : 'Service leader updated.'
  } catch (err) { error.value = rosterError(err, 'Refresh the plan to check the latest assignment.') }
  finally { saving.value = false }
}
</script>

<template>
  <section class="app-panel space-y-3 p-4" aria-label="Service leader">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="font-semibold">Service leader</h2>
      <RouterLink v-if="canOpen" class="app-link-btn" :to="{ name: 'ministry-schedule',
        params: { id: plan.leadingMinistryId! }, query: { start: plan.occurrence.date } }">Open roster</RouterLink>
    </div>
    <p v-if="unavailable" class="text-sm text-amber-800">{{ plan.leaderReply === 'declined' ? 'Declined' : 'No longer eligible' }} · Needs replacement</p>
    <p v-else class="text-sm text-slate-700">
      {{ plan.serviceLeader?.name || 'Unassigned' }}
      <ReplyBadge v-if="plan.leaderSlotId" class="ml-2" :response="plan.leaderReply" :expected="plan.leaderResponseExpected" />
      <span v-else-if="plan.leadingRoster && plan.serviceLeader" class="text-amber-800"> · Existing manual assignment</span>
    </p>
    <div v-if="plan.leaderReview" class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
      <span>The final plan still shows {{ plan.finalLeaderName || 'no leader' }}. Review the change.</span>
      <button v-if="plan.canFinalise && !unavailable" class="app-link-btn" :disabled="saving" @click="save(true)">Confirm change</button>
    </div>
    <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }} <button v-if="!people.length" class="underline" @click="load">Retry</button></p>
    <p v-if="message" role="status" class="text-sm text-emerald-800">{{ message }}</p>
    <template v-if="canSchedule && !pending">
      <p v-if="!people.length && !error" class="text-sm text-slate-600">Add members in the Service Leading ministry to schedule a leader.</p>
      <form v-else-if="people.length" class="flex flex-wrap items-center gap-3" @submit.prevent="save()">
        <select v-model="choice" aria-label="Choose a leader" class="app-field max-w-sm" :disabled="saving">
          <option value="">Unassigned</option>
          <option v-for="person in people" :key="person.id" :value="person.id">{{ person.name }}</option>
        </select>
        <Button type="submit" :disabled="saving || (choice || null) === (plan.serviceLeader?.id || null)">{{ plan.leadingRoster ? 'Publish change' : 'Save leader' }}</Button>
      </form>
    </template>
  </section>
</template>
