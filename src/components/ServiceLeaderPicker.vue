<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ministryRosters, rosterError, type Roster, type RosterPerson } from '@/api/ministryRosters'
import Button from '@/components/Forms/Button.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'

const props = defineProps<{ seriesId: string; date: string; assigned: RosterPerson | null; cancelled: boolean }>()
const emit = defineEmits<{ assigned: [leader: RosterPerson | null] }>()
const roster = ref<Roster | null>(null)
const choice = ref<number | ''>(props.assigned?.id ?? '')
const pending = ref(true)
const saving = ref(false)
const error = ref('')
const saved = ref(false)

async function load() {
  pending.value = true
  error.value = ''
  try {
    roster.value = await ministryRosters.read('serviceLeaders')
  } catch (err) {
    error.value = rosterError(err, "Couldn't load eligible service leaders.")
  } finally {
    pending.value = false
  }
}

async function save() {
  if (saving.value || props.cancelled) return
  saving.value = true
  error.value = ''
  saved.value = false
  try {
    const result = await ministryRosters.assign(props.seriesId, props.date, choice.value || null)
    emit('assigned', result)
    saved.value = true
  } catch (err) {
    error.value = rosterError(err, "Couldn't save the service leader.")
  } finally {
    saving.value = false
  }
}
onMounted(load)
</script>

<template>
  <section class="app-panel space-y-3 p-4" aria-label="Service leader">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="font-semibold">Service leader</h2>
      <router-link class="app-link-btn" :to="{ name: 'service-leaders' }">Manage service leaders</router-link>
    </div>
    <p v-if="assigned" class="text-sm text-slate-600">Assigned: {{ assigned.name }}</p>
    <p v-if="error" class="text-sm text-red-700" role="alert">{{ error }} <button v-if="!roster" type="button" class="app-link-btn" @click="load">Try again</button></p>
    <LoadingIndicator v-if="pending" variant="section" label="Loading service leaders…" />
    <p v-else-if="cancelled" class="text-sm text-slate-600">This service is cancelled.</p>
    <p v-else-if="roster && !roster.groupId && !assigned" class="text-sm text-slate-600">Set up a service leaders group before assigning someone.</p>
    <p v-else-if="roster && !roster.members.length && !assigned" class="text-sm text-slate-600">Add people to the group before assigning a leader.</p>
    <form v-else-if="roster" class="flex flex-wrap items-end gap-3" @submit.prevent="save">
      <label class="grow text-sm">Choose a leader
        <select v-model="choice" :disabled="saving" class="app-field mt-1">
          <option value="">Unassigned</option>
          <option v-if="assigned && !roster.members.some(member => member.id === assigned?.id)" :value="assigned.id" disabled>{{ assigned.name }} (no longer in group)</option>
          <option v-for="member in roster.members" :key="member.id" :value="member.id">{{ member.name }}</option>
        </select>
      </label>
      <Button type="submit" :disabled="saving || (choice || null) === (assigned?.id ?? null)">Save leader</Button>
      <span v-if="saved" class="text-sm" role="status">Service leader saved.</span>
    </form>
  </section>
</template>
