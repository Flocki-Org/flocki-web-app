<script setup lang="ts">
import { computed } from 'vue'

defineEmits<{ members: [] }>()
const props = defineProps<{
  ministryId: number
  ministryType: string
  groups: { id: number; name: string; automatic?: boolean; rosterable?: boolean }[]
}>()
const groups = computed(() => props.groups.filter(group => !group.automatic))
const duties: Record<string, string> = {
  'service-leading': 'Service leader',
  preaching: 'Preacher',
  'corporate-bible-reading': 'Scripture reader',
}
const duty = computed(() => duties[props.ministryType])
const schedule = computed(() => ({ name: 'ministry-schedule', params: { id: props.ministryId } }))
</script>

<template>
  <section aria-label="Coordinator setup" class="mb-5 grid gap-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-slate-700 sm:grid-cols-3">
    <div>
      <h3 class="font-semibold text-sky-950">1 · Choose who serves</h3>
      <p class="mt-1">{{ groups.length }} {{ groups.length === 1 ? 'group' : 'groups' }}{{ groups.length ? ' · Manage members in each group below.' : ' · Ask a ministry administrator to add a group.' }}</p>
      <p v-if="groups.length !== props.groups.length">The automatic list combines everyone for messages.</p>
      <a v-if="groups.length" class="mt-1 inline-block font-semibold text-sky-800 underline" href="#ministry-members" @click="$emit('members')">View groups</a>
    </div>
    <div>
      <h3 class="font-semibold text-sky-950">2 · {{ duty ? 'Fixed duty' : 'Set team defaults' }}</h3>
      <p v-if="duty" class="mt-1">{{ duty }} is already set up. Choose a person for each service on the roster.</p>
      <template v-else>
        <p class="my-1">Choose which groups can be scheduled and set their usual positions.</p>
        <RouterLink class="font-semibold text-sky-800 underline" :to="{ ...schedule, query: { setup: '1' } }">Teams &amp; duties</RouterLink>
      </template>
    </div>
    <div>
      <h3 class="font-semibold text-sky-950">3 · Schedule and publish</h3>
      <p class="my-1">Save drafts privately. Check dates and availability before publishing.</p>
      <RouterLink class="font-semibold text-sky-800 underline" :to="schedule">Open roster →</RouterLink>
    </div>
  </section>
</template>
