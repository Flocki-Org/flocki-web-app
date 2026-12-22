<script setup lang="ts">
import { ref } from "vue";
import { axios } from "@/axios";
const props = defineProps<{ series: number; day: string; date: string }>();
type Row = {
  id: number;
  name: string;
  editable: boolean;
  duties: {
    names: string[];
    source: string;
    label: string;
    needed: number;
    assigned: number;
    confirmed: number;
    needs_cover?: boolean;
  }[];
};
const adjust = ref<{
  id: number;
  label: string;
  count: number;
  scope: string;
}>();
function selectDuty(row: Row, label?: string) {
  const duty = label
    ? row.duties.find((d) => d.label === label)
    : row.duties[0];
  if (duty)
    adjust.value = {
      id: row.id,
      label: duty.label,
      count: duty.needed,
      scope: "date",
    };
}
async function save(reset = false) {
  const draft = adjust.value;
  if (!draft || busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    rows.value = (
      await axios.put<Row[]>(
        "/ministry-rosters/" +
          draft.id +
          "/events/" +
          props.series +
          "/" +
          props.day +
          "/staffing",
        {
          scope: draft.scope,
          duty: draft.label,
          count: reset ? null : draft.count,
        },
      )
    ).data;
    adjust.value = undefined;
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
const rows = ref<Row[]>();
const busy = ref(false);
const failed = ref(false);
async function load() {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    rows.value = (
      await axios.get<Row[]>(
        "/ministry-rosters/events/" +
          props.series +
          "/" +
          props.day +
          "/staffing",
      )
    ).data;
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <details
    class="app-panel app-panel-pad"
    @toggle="($event.target as HTMLDetailsElement).open && load()"
  >
    <summary class="cursor-pointer font-semibold">Roster</summary>
    <p class="my-2 text-sm text-slate-600">
      Published assignments for this event
    </p>
    <p v-if="busy" role="status">Loading…</p>
    <button v-else-if="failed" class="app-link-btn" @click="load">
      Could not load staffing. Retry
    </button>
    <p v-else-if="!rows?.length">No published duties to show.</p>
    <div v-else v-for="row in rows" :key="row.id" class="border-t py-3 text-sm">
      <div class="flex flex-wrap items-center justify-between gap-2 pb-2">
        <h3 class="text-base font-semibold">{{ row.name }}</h3>
        <div class="flex flex-wrap items-center gap-3">
          <button
            v-if="row.editable && adjust?.id !== row.id && row.duties.length"
            type="button"
            class="min-h-10 text-slate-600 underline underline-offset-2"
            @click="selectDuty(row)"
          >
            Edit requirements
          </button>
          <RouterLink
            class="app-link-btn font-semibold text-sky-800"
            :to="{
              name: 'ministry-schedule',
              params: { id: row.id },
              query: { start: date },
            }"
            >Open roster ›</RouterLink
          >
        </div>
      </div>
      <form
        v-if="adjust && adjust.id === row.id"
        class="mb-3 flex w-full flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-3"
        @submit.prevent="save()"
      >
        <label
          >Duty<select
            class="app-field"
            :value="adjust.label"
            @change="
              selectDuty(row, ($event.target as HTMLSelectElement).value)
            "
          >
            <option v-for="d in row.duties" :key="d.label" :value="d.label">
              {{ d.label }}
            </option>
          </select></label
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
        <button
          v-if="
            adjust.scope ===
            row.duties.find((d) => d.label === adjust?.label)?.source
          "
          class="app-link-btn"
          type="button"
          @click="save(true)"
        >
          Use default
        </button>
        <button type="button" class="app-link-btn" @click="adjust = undefined">
          Cancel
        </button>
        <p class="w-full text-xs">
          Changes the required number only. Existing assignments stay in place.
          Date exceptions take priority.
        </p>
      </form>
      <div
        v-for="d in row.duties"
        :key="d.label"
        class="grid gap-1 rounded-lg px-3 py-2 sm:grid-cols-[1fr_1fr_2fr] sm:items-center sm:gap-3"
        :class="d.needs_cover ? 'bg-rose-50' : 'even:bg-slate-50'"
      >
        <b>{{ d.label }}</b>
        <p class="text-slate-600">{{ d.names.join(", ") || "Unassigned" }}</p>
        <div class="sm:text-right">
          <b v-if="d.needs_cover" class="mr-2 text-rose-800">Needs cover</b>
          <b v-if="d.needed > d.assigned" class="mr-2 text-amber-800"
            >{{ d.needed - d.assigned }} open</b
          >
          <span>{{ d.assigned }} assigned · {{ d.confirmed }} confirmed</span>
        </div>
      </div>
    </div>
  </details>
</template>
