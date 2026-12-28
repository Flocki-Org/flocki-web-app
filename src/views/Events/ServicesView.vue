<script setup lang="ts">
import { language, tr } from '@/i18n'
import { hasPermission } from '@/accessSession'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import ReplyBadge from '@/views/Ministries/ReplyBadge.vue'
import dayjs from 'dayjs'
import './serviceDirectory.css'
import ServicePreview from './ServicePreview.vue'
import { computed, ref } from 'vue'
import { eventsApi, type Occurrence } from '@/api/events'
import { planRoute, timeRange, typeColour } from '@/utils/events'

const services = ref<Occurrence[]>([])
const past = ref(false)
const filter = ref('all')
const expanded = ref('')
const query = ref('')
const needsLeader = (s: Occurrence) => s.status !== 'cancelled' && s.leaderEnabled &&
  (!s.leaderName || s.leaderReply === 'declined' || s.leaderReply === 'unavailable')
const visible = computed(() => services.value.filter(s => {
  const state = s.status === 'cancelled' ? 'cancelled' : s.planState || 'not_started'
  return (filter.value === 'all' || filter.value === state || (filter.value === 'leader' && needsLeader(s))) &&
    [s.title, s.eventType.name, s.leaderName].some(v => v?.toLowerCase().includes(query.value.trim().toLowerCase()))
}))
function changePeriod(history: boolean) {
  if (past.value === history) return
  past.value = history
  filter.value = 'all'
  void load()
}
const days = ref(28)
const loadError = ref('')
const loading = ref(true)
let loadSequence = 0

const load = async () => {
  expanded.value = ''
  const request = ++loadSequence
  loading.value = true
  loadError.value = ''
  try {
    const result = past.value ? await eventsApi.pastServices(days.value) : await eventsApi.upcomingServices(days.value)
    if (request === loadSequence) services.value = result
  } catch {
    if (request === loadSequence) loadError.value = tr('Couldn\'t load services.')
  } finally {
    if (request === loadSequence) loading.value = false
  }
}

load()

const statusLabel: Record<string, string> = {
  not_started: 'Not started',
  draft: 'Draft',
  final: 'Final',
}
</script>

<template>
  <main class="app-page service-directory">
    <header class="app-page-header">
      <h1 class="grow">{{ tr('Services') }}</h1>
      <router-link v-if="hasPermission('service_templates.view')" class="app-action-secondary" :to="{name:'named-service-templates'}">{{ tr('Service templates') }}</router-link>
      <router-link v-else-if="hasPermission('service_templates.create')" class="app-action-secondary" :to="{name:'new-service-template'}">{{ tr('Create template') }}</router-link>
      <router-link v-if="hasPermission('events.create')" class="app-action-primary" :to="{name:'new-service-plan'}">{{ tr('+ Create service plan') }}</router-link>
    </header>
    <div class="app-page-section">
      <div class="app-panel">
        <div class="directory-tools">
          <div class="period">
            <button :aria-pressed="!past" @click="changePeriod(false)">{{ tr('Upcoming') }}</button>
            <button :aria-pressed="past" @click="changePeriod(true)">{{ tr('Past') }}</button>
          </div>
          <input v-model="query" type="search" class="app-field" :aria-label="tr('Search services')" :placeholder="tr('Search services or leaders')" />
          <select v-model.number="days" class="app-field" :aria-label="tr('Date range')" @change="load">
            <option v-for="(label,n) in {14:'2 weeks',28:'4 weeks',90:'3 months'}" :key="n" :value="Number(n)">{{ past ? tr('Last') : tr('Next') }} {{ label }}</option>
          </select>
          <select v-model="filter" class="app-field" :aria-label="tr('Filter services')">
            <option value="all">{{ tr('All statuses') }}</option>
            <option v-for="(label,key) in statusLabel" :key="key" :value="key">{{ label }}</option>
            <option v-if="!past" value="leader">{{ tr('Needs a leader') }}</option>
            <option value="cancelled">{{ tr('Cancelled') }}</option>
          </select>
        </div>
        <LoadingIndicator v-if="loading" :label="tr('Loading services…')" />
        <div v-else-if="loadError" class="app-empty-state" role="alert">{{ loadError }} <button class="app-link-btn" @click="load">{{ tr('Try again') }}</button></div>
        <div v-else-if="!visible.length" class="app-empty-state">
          <p v-if="!services.length">{{ tr('No services in this date range.') }}</p>
          <p v-else>{{ tr('No services match these filters.') }} <button class="app-link-btn" @click="query = ''; filter = 'all'">{{ tr('Clear filters') }}</button></p>
        </div>
        <ul v-else>
          <li v-for="s in visible" :key="s.key">
            <div class="service-row">
              <div class="date-tile"><span>{{ dayjs(s.date).locale(language).format('MMM') }}</span><strong>{{ dayjs(s.date).format('D') }}</strong></div>
              <div>
                <router-link :class="['directory-name',{'line-through':s.status==='cancelled'}]" :to="planRoute(s)">{{ s.title }}</router-link>
                <p class="directory-meta">{{ dayjs(s.date).locale(language).format('ddd') }} · {{ timeRange(s) }} · <span class="inline-block size-2 rounded-full" :style="{background:typeColour(s.eventType.colour)}" /> {{ s.eventType.name }}</p>
              </div>
              <div class="leader">
                <template v-if="s.leaderEnabled && s.status !== 'cancelled'">
                  <span class="directory-meta">{{ tr('Leader') }}</span>
                  <div v-if="needsLeader(s)" class="font-medium text-amber-800">{{ s.leaderName ? tr('Needs replacement') : tr('Unassigned') }}</div>
                  <div v-else class="flex flex-wrap items-center gap-2">{{ s.leaderName }} <ReplyBadge v-if="s.leaderReply || s.leaderResponseExpected != null" :response="s.leaderReply" :expected="s.leaderResponseExpected" /></div>
                </template>
              </div>
              <div class="plan-state">
                <span v-if="s.status === 'cancelled'" class="pill bg-red-50 text-red-800">{{ tr('Cancelled') }}</span>
                <span v-else class="pill" :class="s.planState==='final'?'bg-teal-50 text-teal-800':s.planState==='draft'?'bg-sky-50 text-sky-800':'bg-slate-100 text-slate-600'">{{ statusLabel[s.planState || 'not_started'] }}</span>
                <span class="directory-meta">{{ s.planItemCount }} {{ s.planItemCount===1?'item':'items' }}</span>
              </div>
              <div class="row-actions">
                <button v-if="s.status !== 'cancelled'" class="directory-toggle" :aria-expanded="expanded===s.key" @click="expanded=expanded===s.key?'':s.key">{{ tr('Roster') }}</button>
                <router-link class="app-action-secondary" :to="planRoute(s)">{{ tr('Open plan') }}</router-link>
              </div>
            </div>
            <ServicePreview v-if="expanded===s.key" :service="s" />
          </li>
        </ul>
      </div>
    </div>
  </main>
</template>
