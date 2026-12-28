<script setup lang="ts">
import { language, tr } from '@/i18n'
import dayjs from 'dayjs'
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
const showAvailability = ref(false)
const filter = computed(() => route.query.pending === '1' ? 'pending' :
  options.find(option => option.value === route.query.reply)?.value ?? 'all')
const filters = computed(() => {
  const rows = schedule.value?.assignments ?? []
  return [
    { key: 'all', get label() { return tr('All assignments') }, count: rows.length },
    { key: 'pending', get label() { return tr('Awaiting reply') }, count: pending.value },
    ...options.map(o => ({ key: o.value, label: o.label, count: rows.filter(row => row.response === o.value).length })),
  ]
})
function scheduleQuery(days: number, key: string) {
  return {
    ...(days ? { offset: days } : {}),
    ...(key === 'pending' ? { pending: '1' } : key === 'all' ? {} : { reply: key }),
  }
}
function selectFilter(key: string) {
  changing.value = undefined
  void router.replace({ name: 'my-assignments', query: scheduleQuery(offset.value, key) })
}
const displayedAssignments = computed(() => (schedule.value?.assignments ?? [])
  .filter(item => filter.value === 'all' || (item.response || 'pending') === filter.value)
  .sort((a,b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '')))
const dateTime = (value: string) => dayjs(value.slice(0,16)).locale(language.value).format('D MMM YYYY, HH:mm')
const from = ref('')
const until = ref('')
const updating = ref(false)
const savingChanges = computed(() => !!saving.value || updating.value)
async function availability(id?:number) {
  const window = schedule.value
  if (!window?.absences || savingChanges.value || loading.value) return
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
      if(period.conflicts?.length) message = tr('Your coordinator has been alerted. Review your reply for ') +
        period.conflicts.map(c=>c.label+" on "+displayDate(c.date)).join(", ")+"."
      from.value = until.value = ''
    }
    await load()
    notice.value = message
  } catch {error.value = id ? tr('Couldn\'t remove this absence. Try again.') : tr('Couldn\'t save your availability. Check the dates and try again.')}
  finally {updating.value = false}
}
let sequence = 0

function navigate(days: number) {
  void router.push({ name: 'my-assignments', query: scheduleQuery(days, filter.value) })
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
    if (request === sequence) {
      schedule.value = undefined
      error.value = tr('Couldn’t load your assignments.')
    }
  } finally {
    if (request === sequence) loading.value = false
  }
}
watch(offset, load, { immediate: true })

async function answer(item: MyAssignment, choice: RosterAnswer) {
  if (savingChanges.value || item.response === choice || (item.unavailable && choice !== 'declined')) return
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
      ? tr('This assignment changed. Refresh to see your latest schedule.')
      : tr('Couldn’t save your response. Try again.')
  } finally { saving.value = undefined }
}
</script>

<template>
  <main class="app-page">
    <div class="assignments">
      <header>
        <h1>{{ tr('My Assignments') }}</h1>
        <button v-if="schedule?.linked && schedule.absences" class="availability" :aria-expanded="showAvailability"
          aria-controls="availability" @click="showAvailability = !showAvailability">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M10 13l4 5m0-5-4 5"/>
          </svg>
          {{ tr('My unavailable dates') }} <span v-if="schedule.absences.length">{{ schedule.absences.length }}</span>
        </button>
      </header>
      <section v-if="schedule?.linked && schedule.absences" v-show="showAvailability" id="availability" class="panel">
        <h2>{{ tr('When are you unavailable?') }}</h2>
        <p>{{ tr('Use South African time. Existing commitments stay in place until you change your reply.') }}</p>
        <form @submit.prevent="availability()">
          <label>{{ tr('From') }}<input required class="app-field" type="datetime-local" v-model="from"></label>
          <label>{{ tr('Until') }}<input required class="app-field" type="datetime-local" v-model="until" :min="from"></label>
          <button class="solid" :disabled="loading || savingChanges || !from || until <= from">{{ tr('Mark unavailable') }}</button>
        </form>
        <p v-if="from && until && until <= from" class="warning">{{ tr('Choose an end time after the start time.') }}</p>
        <div v-for="a in schedule.absences" :key="a.id" class="absence">
          <span>{{ dateTime(a.start) }} – {{ dateTime(a.finish) }}</span>
          <button class="quiet" :disabled="savingChanges || loading" @click="availability(a.id)">{{ tr('Remove') }}</button>
        </div>
      </section>
      <div v-if="schedule?.linked" class="panel tools">
        <nav :aria-label="tr('Schedule dates')">
          <button :aria-label="tr('Previous 30 days')" class="arrow" :disabled="!offset || savingChanges || loading" @click="navigate(Math.max(0, offset - 30))">‹</button>
          <div class="dates">
            <span v-if="!offset">{{ tr('Next 30 days') }}</span>
            <button v-else class="quiet" :disabled="savingChanges || loading" @click="navigate(0)">{{ tr('Back to today') }}</button>
            <strong>{{ dayjs(schedule.start).locale(language).format('D MMM' + (schedule.start.slice(0,4) === schedule.end.slice(0,4) ? '' : ' YYYY')) }} – {{ dayjs(schedule.end).locale(language).format('D MMM YYYY') }}</strong>
          </div>
          <button :aria-label="tr('Next 30 days')" class="arrow" :disabled="offset + 30 > 3650 || savingChanges || loading" @click="navigate(offset + 30)">›</button>
          <span v-if="pending" class="pending-count">{{ pending }} {{ tr('awaiting reply') }}</span>
        </nav>
        <div class="filters" role="group" :aria-label="tr('Filter by response')">
          <button v-for="f in filters" :key="f.key" :aria-pressed="filter === f.key" :disabled="savingChanges || loading" @click="selectFilter(f.key)">
            {{ f.label }} <span :class="f.key">{{ f.count }}</span>
          </button>
        </div>
        <select :aria-label="tr('Filter assignments by response')" :value="filter" :disabled="savingChanges || loading" @change="selectFilter(($event.target as HTMLSelectElement).value)">
          <option v-for="f in filters" :key="f.key" :value="f.key">{{ f.label }} ({{ f.count }})</option>
        </select>
      </div>
      <p v-if="error" role="alert" class="warning">{{ error }} <button class="quiet" :disabled="savingChanges" @click="load">{{ tr('Refresh') }}</button></p>
      <p v-if="notice" role="status" class="notice">{{ notice }}</p>
      <p v-if="loading" role="status" class="empty">{{ tr('Loading your assignments…') }}</p>
      <template v-else-if="schedule">
        <p v-if="!schedule.linked" class="panel empty">{{ tr('Ask your church administrator to link your account to your People profile to see your assignments.') }}</p>
        <div v-else-if="!displayedAssignments.length" class="panel empty">
          <p>{{ filter === 'pending' ? tr('All caught up for these dates.') : schedule.assignments.length ? tr('No assignments match this response.') : tr('You have no assignments during these dates.') }}</p>
          <button v-if="filter !== 'all'" class="quiet" @click="selectFilter('all')">{{ tr('Show all assignments') }}</button>
        </div>
        <ul v-else class="panel duties">
          <li v-for="item in displayedAssignments" :key="item.id">
            <time :datetime="item.date" :aria-label="displayDate(item.date,true)">
              <span>{{ dayjs(item.date).locale(language).format('MMM') }}</span>
              <strong>{{ dayjs(item.date).format('D') }}</strong>
            </time>
            <div class="duty">
              <div class="when">{{ dayjs(item.date).locale(language).format('dddd') }}<template v-if="item.time"> · {{ item.time.slice(0,5) }}</template></div>
              <h2>{{ item.label }}</h2>
              <p>{{ [item.ministry, item.team, item.service].filter(Boolean).join(' · ') }}</p>
              <RouterLink v-if="item.seriesId && item.originalDate && item.response !== 'declined'"
                :to="{name:'service-plan', params:{seriesId:item.seriesId,date:item.originalDate}}">{{ tr('Open service plan') }}</RouterLink>
            </div>
            <span class="status" :class="[answerTone(item.response), item.response || 'pending']">{{ answerLabel(item.response) }}</span>
            <p v-if="item.note" class="note"><strong>{{ tr('Assignment note') }}</strong> {{ item.note }}</p>
            <p v-if="item.unavailable && item.response !== 'declined'" class="warning">{{ tr('You marked this time as unavailable. Decline here or update your unavailable dates to accept.') }}</p>
            <div class="actions">
              <div v-if="!item.response || changing === item.id" class="choices" role="group" :aria-label="tr('Your response for ') + item.label">
                <button v-for="option in options" :key="option.value" :class="'choose-'+option.value"
                  :disabled="savingChanges || item.response === option.value || (item.unavailable && option.value !== 'declined')"
                  @click="answer(item, option.value)">{{ option.action }}</button>
                <button v-if="item.response" class="quiet" :disabled="savingChanges" @click="changing = undefined">{{ tr('Cancel') }}</button>
              </div>
              <button v-else class="change" :disabled="savingChanges" @click="changing = item.id">{{ tr('Change response') }}</button>
              <p v-if="saving === item.id" role="status">{{ tr('Saving…') }}</p>
            </div>
          </li>
        </ul>
      </template>
    </div>
  </main>
</template>

<style scoped>
.assignments {container-type:inline-size;max-width:1480px;margin:auto;padding:0 clamp(14px,3vw,40px) 32px;font-size:14px;color:#17293e;overflow-wrap:anywhere}
.assignments * {min-width:0;box-sizing:border-box}
header,nav,.filters,.choices,form,.absence,button {display:flex;align-items:center;gap:10px}
header,.absence {justify-content:space-between;flex-wrap:wrap}
header {margin-bottom:20px}
h1 {font-size:27px;font-weight:700;letter-spacing:-.035em}
h2 {font-size:16px;font-weight:650;letter-spacing:-.015em}
p,.when {color:#586e85;line-height:1.55}
button,select {border:1px solid #d5e0eb;background:white;color:#304963;border-radius:8px;cursor:pointer;font:inherit;font-size:13px;font-weight:600;padding:8px 12px;justify-content:center;min-height:38px}
button:hover:not(:disabled) {background:#edf7fe;color:#055985;border-color:#abcee6}
button:disabled {opacity:.5;cursor:default}
:focus-visible {outline:3px solid #3599cd;outline-offset:2px}
button.quiet,a {color:#076b98;text-decoration:none;font-size:13px}
button.quiet {display:inline-flex;border:0;background:transparent;min-height:0;padding:5px}
a:hover,button.quiet:hover:not(:disabled) {text-decoration:underline}
.panel {background:white;border:1px solid #e0e6ee;border-radius:13px;box-shadow:0 1px 2px #102a4306;margin-bottom:18px}
#availability {padding:18px}
form {align-items:end;flex-wrap:wrap;margin-top:12px}
label {font-size:13px;font-weight:600}
label input {display:block;width:100%;margin-top:4px;font-weight:400}
.absence {margin-top:10px;padding-top:10px;border-top:1px solid #edf1f5}
nav {padding:15px 18px}
.arrow {font-size:23px;line-height:1;width:38px;font-weight:400}
.dates {text-align:center;min-width:220px}
.dates span,.dates button.quiet {display:block;color:#086899;font-size:12px;font-weight:600;padding:0;margin:auto}
.dates strong {font-size:15px;font-weight:600}
.pending-count {margin-left:auto;color:#935005;font-size:13px;font-weight:600}
.filters {border-top:1px solid #edf1f5;padding:0 18px;gap:22px;flex-wrap:wrap}
.filters button {color:#52677f;border:0;border-bottom:2px solid transparent;border-radius:0;padding:13px 2px;gap:7px}
.filters [aria-pressed=true] {color:#076b98;border-bottom-color:#076b98}
.filters span,.status,.availability span {padding:3px 8px;border-radius:7px;font-size:12px;line-height:1.45;font-weight:600}
.all,.availability span {background:#e4f3ff;color:#086598}
.pending {color:#945006;background:#fff3d6}
.tentative {color:#6942a0;background:#f2edff}
.accepted {color:#14664e;background:#dff5ed}
.declined {color:#aa332d;background:#ffedeb}
select {display:none}
.empty {padding:36px;text-align:center}
.notice,.warning,.note {padding:10px 13px;margin-bottom:14px;border-radius:8px;font-size:13px}
.notice {background:#e1f7ed;color:#106349}
.warning {background:#ffeff0;color:#96332d}
.duties {list-style:none;padding:0}
li {display:grid;grid-template-columns:56px minmax(0,1fr) 135px 360px;align-items:center;gap:10px 18px;padding:18px 20px}
li + li {border-top:1px solid #e9eef3}
time {grid-column:1;grid-row:1;align-self:start;display:grid;background:#f3f8fd;border:1px solid #dceaf7;border-radius:10px;text-align:center;padding:6px 0}
time span {text-transform:uppercase;font-size:11px;letter-spacing:.06em;color:#11699b;font-weight:700}
time strong {font-size:22px;line-height:1.25;font-variant-numeric:tabular-nums}
.when,.duty p {font-size:13px}
.when {font-weight:500}
.status {justify-self:start;white-space:nowrap}
.actions {grid-column:4;grid-row:1;justify-self:end}
.choices {justify-content:flex-end;flex-wrap:wrap;gap:7px}
.choose-accepted,.solid {background:#076b98;color:white;border-color:#076b98}
.choose-accepted:hover:not(:disabled),.solid:hover:not(:disabled) {background:#055478;color:white}
.choose-declined {color:#a23730}
.choose-declined:hover:not(:disabled) {color:#922c25;background:#fff0ed;border-color:#efb6b6}
li .note,li .warning {grid-column:2/-1;margin:0}
.note {background:#f5f7fa;white-space:pre-line}
.note strong {margin-right:6px;font-weight:600;color:#304963}
@container (max-width:1000px) {
  li {grid-template-columns:54px minmax(0,1fr) auto}
  .status {justify-self:end}
  .actions {grid-column:2/-1;grid-row:auto;justify-self:start}
  .choices {justify-content:flex-start}
  .filters {gap:0 14px}
}
@container (max-width:735px) {
  .filters,.pending-count {display:none}
  select {display:block;width:100%;min-height:42px}
  .tools {padding:12px}
  nav {padding:0 0 12px;justify-content:space-between;gap:5px}
  .dates {min-width:0}
  .dates strong {font-size:13px}
  label,form .solid {width:100%}
  .actions button {min-height:42px}
  .choices {width:100%}
  li {padding:15px;gap:10px}
  .actions,li .warning,li .note {grid-column:1/-1;width:100%}
}
@container (max-width:520px) {
  h1 {font-size:24px}
  header {margin-bottom:14px}
  li {grid-template-columns:46px minmax(0,1fr) auto;align-items:start}
  .duty {grid-column:2/-1}
  .when {padding-right:113px;min-height:26px}
  .status {grid-column:3;grid-row:1;align-self:start;font-size:11px}
  .duty {grid-row:1}
  .choices {display:grid;grid-template-columns:1fr 1fr}
  .choose-tentative {grid-row:2;grid-column:1/-1}
  .choices .quiet {grid-column:1/-1}
  .change {width:100%}
  .arrow {flex:none}
}
</style>
