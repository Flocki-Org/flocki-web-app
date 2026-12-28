<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ ministryId: number; ministryType: string; canConfigure: boolean }>()
const schedule = computed(() => ({ name: 'ministry-schedule', params: { id: props.ministryId } }))
const configurable = computed(() => props.canConfigure &&
  !['service-leading', 'preaching', 'corporate-bible-reading'].includes(props.ministryType))
</script>

<template>
  <RouterLink v-if="configurable" class="app-link-btn" :to="{ ...schedule, query: { setup: '1' } }">Teams &amp; duties</RouterLink>
  <RouterLink class="app-action-primary" :to="schedule">Roster</RouterLink>
</template>
