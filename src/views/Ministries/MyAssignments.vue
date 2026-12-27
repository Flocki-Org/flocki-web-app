<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { rostersApi, type AssignmentWindow, type MyAssignment, type RosterAnswer } from '@/api/rosters'
import { answerLabel, answerTone, displayDate, options } from './rosterAnswers'

const route = useRoute()
const router = useRouter()
const offset = computed(() => {
  const value = Number(route.query.offset)
  return Number.isInteger(value) && value >= 0 && value <= 3650 ? value : 0
})
const schedule = ref<AssignmentWindow>()
const loading = ref(false)
const saving = ref<number>()
const changing = ref<number>()
const error = ref('')
const notice = ref('')
const pending = computed(() => schedule.value?.assignments.filter(a => !a.response).length ?? 0)
const pendingOnly = computed(() => route.query.pending === '1')
const displayedAssignments = computed(() => schedule.value?.assignments.filter(a => !pendingOnly.value || !a.response) ?? [])
const from = ref('')
const until = ref('')
const updating = ref(false)
async function availability(id?:number) {
  const window = schedule.value
  if (!window?.absences || updating.value) return
  updating.value = true
  error.value = notice.value = ''
  try {
    let message = "Availability updated."
    if (id) {
      await rostersApi.removeAbsence(id)
      window.absences = window.absences.filter(r=>r.id!==id)
    } else {
      const period = await rostersApi.addAbsence(from.value,until.value)
      window.absences.push(period)
      if(period.conflicts?.length) message = "Your coordinator has been alerted. Review your reply for " +
        period.conflicts.map(c=>c.label+" on "+displayDate(c.date)).join(", ")+"."
      from.value = until.value = ''
    }
    await load()
    notice.value = message
  } catch {error.value = id ? "Couldn't remove this absence. Try again." : "Couldn't save your availability. Check the dates and try again."}
  finally {updating.value = false}
}
let sequence = 0

function navigate(days: number) {
  void router.push({ name: 'my-assignments', query: days ? { offset: days } : {} })
}

async function load() {
  const request = ++sequence
  loading.value = true
  changing.value = undefined
  error.value = notice.value = ''
  try {
    const result = await rostersApi.mine(offset.value)
    if (request === sequence) schedule.value = result
  } catch {
    if (request === sequence) error.value = 'Couldn’t load your assignments.'
  } finally {
    if (request === sequence) loading.value = false
  }
}
watch(offset, load, { immediate: true })

async function answer(item: MyAssignment, choice: RosterAnswer) {
  if (saving.value || item.response === choice) return
  saving.value = item.id
  const request = sequence
  error.value = notice.value = ''
  try {
    const result = await rostersApi.answer(item, choice)
    window.dispatchEvent(new CustomEvent("flocki-navigation-count-changed", { detail: "my-assignments" }))
    if (request !== sequence) return
    item.response = result.response
    changing.value = undefined
    notice.value = item.label + ' · ' + answerLabel(result.response)
  } catch (e) {
    if (request !== sequence) return
    const status = (e as { response?: { status?: number } }).response?.status
    error.value = status === 404 || status === 409
      ? 'This assignment changed. Refresh to see your latest schedule.'
      : 'Couldn’t save your response. Try again.'
  } finally { saving.value = undefined }
}
</script>

<template>
  <main class="app-page">
    <div class="mx-auto max-w-3xl space-y-5 px-4 py-5 sm:px-6">
      <header class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">My Assignments</h1>
          <p class="mt-1 text-sm text-slate-600">Your published duties across all ministries</p>
        </div>
        <span v-if="pending && !loading" class="rounded-full bg-sky-50 px-3 py-1 text-sm font-semibold text-sky-800">
          {{ pending }} awaiting reply
        </span>
      </header>
      <details v-if="schedule?.absences" class="rounded-xl border bg-white p-4 text-sm">
        <summary class="cursor-pointer font-semibold">My unavailable dates</summary>
        <p class="my-2 text-slate-600">Use South African time. Existing commitments stay in place until you change your reply.</p>
        <form @submit.prevent="availability()" class="flex flex-wrap items-end gap-2">
          <label>From<input required class="app-field" type="datetime-local" v-model="from"></label>
          <label>Until<input required class="app-field" type="datetime-local" v-model="until"></label>
          <button class="app-link-btn" :disabled="updating || !from || until<=from">Mark unavailable</button>
        </form>
        <p v-for="a in schedule.absences" :key="a.id" class="mt-3">{{a.start.slice(0,16).replace('T',' ')}} – {{a.finish.slice(0,16).replace('T',' ')}}
          <button class="app-link-btn" :disabled="updating" @click="availability(a.id)">Remove</button>
        </p>
      </details>
      <nav class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3" aria-label="Schedule dates">
        <button type="button" class="app-link-btn disabled:opacity-40" aria-label="Previous 30 days"
          :disabled="!offset || !!saving" @click="navigate(Math.max(0, offset - 30))">‹</button>
        <div class="text-center text-sm font-medium text-slate-800">
          <template v-if="schedule && !loading">
            <button v-if="offset" class="block w-full text-xs font-semibold text-sky-700 underline" @click="navigate(0)">Back to today</button>
            <span v-else class="block text-xs font-semibold text-sky-700">Next 30 days</span>
            {{ displayDate(schedule.start) }} – {{ displayDate(schedule.end) }}
          </template>
        </div>
        <button type="button" class="app-link-btn disabled:opacity-40" aria-label="Next 30 days"
          :disabled="offset + 30 > 3650 || !!saving" @click="navigate(offset + 30)">›</button>
      </nav>
      <p v-if="error" role="alert" class="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
        {{ error }} <button type="button" class="font-semibold underline" @click="load">Refresh</button>
      </p>
      <p v-if="notice" role="status" class="text-sm font-semibold text-emerald-800">{{ notice }}</p>
      <p v-if="loading" role="status" class="py-6 text-center text-slate-500">Loading your assignments…</p>
      <template v-else-if="schedule">
        <p v-if="pendingOnly && schedule.linked" class="flex items-center justify-between text-sm">
          {{ pending ? 'Awaiting your reply' : 'All caught up for these dates.' }}
          <button class="app-link-btn" @click="router.replace({ name:'my-assignments', query:{ offset } })">Show all assignments</button>
        </p>
        <p v-if="!schedule.linked" class="rounded-xl bg-slate-50 p-6">Ask your church administrator to link your account to your People profile to see your assignments.</p>
        <p v-else-if="!pendingOnly && !schedule.assignments.length" class="rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-600">You have no assignments during these dates.</p>
        <ul v-else class="space-y-4">
          <li v-for="item in displayedAssignments" :key="item.id" class="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <time :datetime="item.date" class="text-sm font-semibold text-sky-800">{{ displayDate(item.date, true) }} {{ item.time?.slice(0, 5) }}</time>
              <span class="rounded-full px-2.5 py-1 text-xs font-semibold" :class="answerTone(item.response)">{{ answerLabel(item.response) }}</span>
            </div>
            <div class="break-words">
              <h2 class="text-lg font-semibold text-slate-900">{{ item.label }}</h2>
              <p class="text-sm text-slate-600">{{ [item.ministry, item.team, item.service].filter(Boolean).join(' · ') }}</p>
              <p v-if="item.note" class="mt-2 whitespace-pre-line break-words rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800"><strong class="block text-xs text-slate-600">Assignment note</strong>{{ item.note }}</p>
            </div>
            <p v-if="item.unavailable && item.response!=='declined'" class="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">You marked this time as unavailable. Decline here or update your unavailable dates to accept.</p>
            <div v-if="!item.response || changing === item.id" class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="group" :aria-label="'Your response for ' + item.label">
              <button v-for="option in options" :key="option.value" type="button"
                class="min-h-11 rounded-lg px-3 text-sm font-semibold hover:brightness-95 disabled:opacity-50"
                :class="[option.tone, { 'col-span-2 row-start-2': option.value === 'tentative' }]" :disabled="!!saving || item.response === option.value || (item.unavailable && option.value!=='declined')"
                @click="answer(item, option.value)">{{ option.action }}</button>
              <button v-if="item.response" type="button" class="col-span-2 py-2 text-sm text-slate-600 underline" :disabled="!!saving" @click="changing = undefined">Cancel</button>
            </div>
            <button v-else type="button" class="text-sm font-semibold text-sky-700 underline underline-offset-4"
              :disabled="!!saving" @click="changing = item.id">Change response</button>
            <RouterLink v-if="item.seriesId && item.originalDate && item.response !== 'declined'" class="app-link-btn"
              :to="{ name: 'service-plan', params: { seriesId: item.seriesId, date: item.originalDate } }">Open service plan</RouterLink>
            <p v-if="saving === item.id" role="status" class="text-sm text-slate-500">Saving…</p>
          </li>
        </ul>
      </template>
    </div>
  </main>
</template>
