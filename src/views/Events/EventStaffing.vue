<script setup lang="ts">
import { ref } from 'vue'
import { axios } from '@/axios'
const props = defineProps<{ series: number; day: string; date: string }>()
type Row = {
  id: number
  name: string
  duties: { label: string; needed: number; assigned: number; confirmed: number }[]
}
const rows = ref<Row[]>()
const busy = ref(false)
const failed = ref(false)
async function load() {
  if (busy.value) return
  busy.value = true
  failed.value = false
  try {
    rows.value = (
      await axios.get<Row[]>('/ministry-rosters/events/' + props.series + '/' + props.day + '/staffing')
    ).data
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <details class="app-panel app-panel-pad" @toggle="($event.target as HTMLDetailsElement).open && load()">
    <summary class="cursor-pointer font-semibold">Roster</summary>
    <p class="my-2 text-sm text-slate-600">Published assignments for ministries you can view</p>
    <p v-if="busy" role="status">Loading…</p>
    <button v-else-if="failed" class="app-link-btn" @click="load">Could not load staffing. Retry</button>
    <p v-else-if="!rows?.length">No staffing information available.</p>
    <div v-else v-for="row in rows" :key="row.id" class="border-t py-3 text-sm">
      <RouterLink
        class="font-semibold text-sky-800"
        :to="{ name: 'ministry-schedule', params: { id: row.id }, query: { start: date } }"
        >{{ row.name }} ›</RouterLink
      >
      <div v-for="d in row.duties" :key="d.label" class="flex flex-wrap justify-between gap-1 pt-2">
        <span>{{ d.label }}</span>
        <span
          >{{ d.assigned }} assigned · {{ d.confirmed }} confirmed
          <b v-if="d.needed > d.assigned" class="text-amber-800">· {{ d.needed - d.assigned }} open</b></span
        >
      </div>
    </div>
  </details>
</template>
