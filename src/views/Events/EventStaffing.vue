<script setup lang="ts">
import { ref } from 'vue'
import { axios } from '@/axios'
const props = defineProps<{ series: number; day: string; date: string }>()
type Row = {
  id: number
  name: string
  editable: boolean
  duties: {
    names: string[]
    source: string
    label: string
    needed: number
    assigned: number
    confirmed: number
    needs_cover?: boolean
  }[]
}
const adjust = ref<{ id: number; label: string; count: number; scope: string }>()
async function save(reset = false) {
  const draft = adjust.value
  if (!draft || busy.value) return
  busy.value = true
  failed.value = false
  try {
    rows.value = (
      await axios.put<Row[]>(
        '/ministry-rosters/' + draft.id + '/events/' + props.series + '/' + props.day + '/staffing',
        { scope: draft.scope, duty: draft.label, count: reset ? null : draft.count },
      )
    ).data
    adjust.value = undefined
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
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
        <div>
          <b>{{ d.label }}</b>
          <p class="text-slate-600">{{ d.names.join(', ') || 'Unassigned' }}</p>
        </div>
        <span
          >{{ d.assigned }} assigned · {{ d.confirmed }} confirmed
          <b v-if="d.needs_cover" class="text-rose-800">· Needs cover</b>
          <b v-if="d.needed > d.assigned" class="text-amber-800">· {{ d.needed - d.assigned }} open</b></span
        >
        <button
          v-if="row.editable"
          class="text-sky-800"
          @click="adjust = { id: row.id, label: d.label, count: d.needed, scope: 'date' }"
        >
          Adjust staffing
        </button>
        <form
          v-if="adjust && adjust.id === row.id && adjust.label === d.label"
          class="flex w-full flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3"
          @submit.prevent="save()"
        >
          <label
            >Needed<input
              type="number"
              required
              min="0"
              max="100"
              class="app-field"
              v-model.number="adjust.count"
          /></label>
          <label
            >Applies to<select v-model="adjust.scope" class="app-field">
              <option value="date">This date only</option>
              <option value="series">Entire series</option>
            </select></label
          >
          <button class="app-link-btn">Save</button>
          <button v-if="adjust.scope === d.source" class="app-link-btn" type="button" @click="save(true)">
            Use default
          </button>
          <button type="button" class="app-link-btn" @click="adjust = undefined">Cancel</button>
          <p class="w-full text-xs">
            Changes the required number only. Existing assignments stay in place. Date exceptions take
            priority.
          </p>
        </form>
      </div>
    </div>
  </details>
</template>
