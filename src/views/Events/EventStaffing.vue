<script setup lang="ts">
import { tr } from '@/i18n'
import { computed, onMounted, ref } from 'vue'
import { confirmationSummary } from '@/views/Ministries/rosterAnswers'
import { axios } from '@/axios'

const props = defineProps<{ series: number; day: string; date: string }>()
const labels = {
  cover: 'Needs cover',
  delivery: 'Invitation failed',
  unassigned: 'Not rostered',
  draft: 'Draft',
  pending: 'Awaiting confirmation',
  confirmed: 'Confirmed',
  rostered: 'Rostered',
  not_required: 'Not needed',
}
type Row = {
  id: number
  name: string
  state: keyof typeof labels
  editable: boolean
  duties: {
    names: string[]
    label: string
    needed: number
    assigned: number
    confirmed: number
    optional?: number
    needsCover?: boolean
    failed?: boolean
  }[]
}
const rows = ref<Row[]>([])
const loading = ref(true)
const saving = ref<number>()
const error = ref('')
const notice = ref('')
const scheduled = computed(() => rows.value.filter((r) => r.state !== 'not_required'))
const path = '/events/' + props.series + '/' + props.day
const total = (row: Row, key: 'confirmed' | 'needed' | 'optional') =>
  row.duties.reduce((n, d) => n + (d[key] ?? 0), 0)
async function load() {
  loading.value = true
  error.value = ''
  try {
    const { data } = await axios.get<Row[]>('/ministry-rosters' + path + '/staffing')
    rows.value = Array.isArray(data) ? data : []
  } catch {
    error.value = tr('Could not load the roster.')
  } finally {
    loading.value = false
  }
}
onMounted(load)
async function toggle(row: Row) {
  if (saving.value || !row.editable) return
  const required = row.state === 'not_required'
  saving.value = row.id
  error.value = notice.value = ''
  try {
    const { data } = await axios.put<Row[]>('/ministry-rosters/' + row.id + path + '/participation', {
      required,
    })
    rows.value = data
    notice.value =
      row.name + (required ? ' is back on this date.' : ' is marked as not needed for this date only.')
  } catch (e) {
    const detail = (e as { response?: { data?: { detail?: unknown } } }).response?.data?.detail
    error.value = typeof detail === 'string' ? detail : tr('Could not save this change. Please retry.')
  } finally {
    saving.value = undefined
  }
}
</script>
<template>
  <section
    v-if="loading || error || rows.length"
    class="app-panel app-panel-pad py-5"
    :aria-label="tr('Event roster')"
  >
    <header class="flex flex-wrap items-center justify-between gap-2">
      <h2>{{ tr('Roster') }}</h2>
      <span v-if="scheduled.length" class="text-sm text-slate-600">
        {{ scheduled.filter((r) => ['confirmed', 'rostered', 'pending', 'delivery'].includes(r.state)).length }} {{ tr('of') }} {{ scheduled.length }} {{ scheduled.length === 1 ? 'ministry' : 'ministries' }} {{ tr('staffed') }}
      </span>
    </header>
    <p v-if="loading" class="mt-3 text-sm text-slate-600" role="status">{{ tr('Checking roster…') }}</p>
    <p v-if="error" class="mt-2 text-sm text-rose-800" role="alert">
      {{ error }} <button class="app-link-btn" @click="load">{{ tr('Refresh') }}</button>
    </p>
    <p v-if="notice" role="status" class="mt-3 text-sm text-emerald-800">{{ notice }}</p>
    <div class="mt-3 divide-y divide-slate-200 text-sm">
      <div v-for="row in rows" :key="row.id" class="py-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex min-w-0 flex-wrap items-center gap-2">
            <h3 class="break-words font-semibold">{{ row.name }}</h3>
            <span
              class="rounded-full px-2.5 py-1 text-xs font-semibold"
              :class="{
                'bg-rose-50 text-rose-800': ['cover', 'delivery'].includes(row.state),
                'bg-emerald-50 text-emerald-800': row.state === 'confirmed',
                'bg-amber-50 text-amber-900': ['pending', 'unassigned'].includes(row.state),
                'bg-slate-100 text-slate-700': ['draft', 'not_required', 'rostered'].includes(row.state),
              }"
              >{{ labels[row.state] }}</span
            >
          </div>
          <RouterLink
            v-if="row.state !== 'not_required'"
            class="app-link-btn text-sky-800"
            :to="{
              name: 'ministry-schedule',
              params: { id: row.id },
              query: { start: date, series: String(series), day },
            }"
          >
            {{ row.editable && row.state === 'unassigned' ? tr('Schedule') : tr('Open roster') }} ›
          </RouterLink>
        </div>
        <button
          v-if="row.editable && ['unassigned', 'not_required'].includes(row.state)"
          type="button"
          :disabled="!!saving"
          class="min-h-10 text-sky-800 underline underline-offset-2"
          @click="toggle(row)"
        >
          {{
            saving === row.id
              ? tr('Saving…')
              : row.state === 'not_required'
                ? tr('Restore for this date')
                : tr('Not needed for this date')
          }}
        </button>
        <details v-if="row.duties.length" :open="['cover', 'delivery'].includes(row.state)" class="mt-1">
          <summary class="cursor-pointer py-2 text-slate-600">
            {{ row.state === 'rostered' && total(row, 'optional') === total(row, 'needed')
              ? tr('Reply optional') : confirmationSummary(total(row, 'confirmed'), total(row, 'needed'), total(row, 'optional')) }} {{ tr('· View duties') }}
          </summary>
          <div
            v-for="d in row.duties"
            :key="d.label"
            class="flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2"
            :class="d.needsCover || d.failed ? 'bg-rose-50' : 'even:bg-slate-50'"
          >
            <div>
              <b>{{ d.label }}</b>
              <p class="text-slate-600">{{ d.names.join(', ') || tr('Unassigned') }}</p>
            </div>
            <span v-if="d.needed > d.assigned" class="font-semibold text-rose-800"
              >{{ d.needed - d.assigned }} {{ tr('open') }}</span
            >
            <span v-else-if="d.needsCover" class="font-semibold text-rose-800">{{ tr('Needs cover') }}</span>
            <span v-else-if="d.failed" class="font-semibold text-rose-800">{{ tr('Invitation failed') }}</span>
            <span v-else-if="d.optional === d.needed" class="text-slate-600">{{ tr('Reply optional') }}</span>
            <span v-else :class="d.confirmed + (d.optional || 0) < d.needed ? 'text-amber-900' : 'text-slate-600'">
              {{ d.needed === 1 ? (d.confirmed ? tr('Confirmed') : tr('Awaiting confirmation')) : confirmationSummary(d.confirmed, d.needed, d.optional) }}
            </span>
          </div>
        </details>
      </div>
    </div>
  </section>
</template>
