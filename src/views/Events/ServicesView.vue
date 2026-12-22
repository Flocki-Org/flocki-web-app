<script setup lang="ts">
import { hasPermission } from '@/accessSession'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import ReplyBadge from '@/views/Ministries/ReplyBadge.vue'
import dayjs from 'dayjs'
import { ref } from 'vue'
import { eventsApi, type Occurrence } from '@/api/events'
import { planRoute, timeRange, typeColour } from '@/utils/events'

const services = ref<Occurrence[]>([])
const days = ref(28)
const loadError = ref('')
const loading = ref(true)
let loadSequence = 0

const load = async () => {
  const request = ++loadSequence
  loading.value = true
  loadError.value = ''
  try {
    const result = await eventsApi.upcomingServices(days.value)
    if (request === loadSequence) services.value = result
  } catch {
    if (request === loadSequence) loadError.value = "Couldn't load services."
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
  <div class="app-page">
    <div class="app-page-header">
      <h1 class="grow">Services</h1>
      <router-link v-if="hasPermission('service_templates.view')" class="app-link-btn" :to="{ name: 'named-service-templates' }">Manage templates</router-link>
      <router-link v-if="hasPermission('events.create')" class="rounded-md bg-sky-600 px-3.5 py-2 text-sm font-medium text-white no-underline hover:bg-sky-700" :to="{ name: 'new-service-plan' }">Create service plan</router-link>
      <router-link v-if="hasPermission('service_templates.create')" class="app-link-btn" :to="{ name: 'new-service-template' }">Create template</router-link>
      <select v-model.number="days" class="app-field-sm" @change="load">
        <option :value="14">Next 2 weeks</option>
        <option :value="28">Next 4 weeks</option>
        <option :value="90">Next 3 months</option>
      </select>
    </div>
    <div class="app-page-section">
      <LoadingIndicator v-if="loading" label="Loading services…" />
      <div v-else-if="loadError" class="app-empty-state" role="alert">
        {{ loadError }} <button type="button" class="app-link-btn" @click="load">Try again</button>
      </div>
      <div v-else-if="services.length === 0" class="app-empty-state">
        <p>No services with an order of service in this range.</p>
      </div>
      <div v-else class="app-panel">
        <div class="app-table-wrap">
          <table class="app-data-table min-w-[40rem]">
            <thead>
              <tr>
                <th>Date</th>
                <th>Service</th>
                <th v-if="services.some(s => s.leaderEnabled)">Leader</th>
                <th>Plan</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="service in services" :key="service.key">
                <td class="whitespace-nowrap">
                  <p>{{ dayjs(service.date).format('ddd D MMM') }}</p>
                  <p class="text-xs text-gray-500">{{ timeRange(service) }}</p>
                </td>
                <td>
                  <p class="font-medium" :class="{ 'line-through': service.status === 'cancelled' }">{{ service.title }}</p>
                  <p class="text-xs text-gray-500">
                    <span class="mr-1 inline-block h-2 w-2 rounded-full" :style="{ background: typeColour(service.eventType.colour) }" />
                    {{ service.eventType.name }}
                  </p>
                </td>
                <td v-if="services.some(s => s.leaderEnabled)">
                  <span v-if="service.leaderReply === 'declined' || service.leaderReply === 'unavailable'" class="text-amber-800">Needs replacement</span>
                  <template v-else>{{ service.leaderName || 'Unassigned' }}
                    <div v-if="service.leaderReply || service.leaderResponseExpected != null">
                      <ReplyBadge :response="service.leaderReply" :expected="service.leaderResponseExpected" />
                    </div>
                  </template>
                </td>
                <td>
                  <span class="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
                    {{ statusLabel[service.planState || 'not_started'] }}
                  </span>
                  <span class="ml-2 text-xs text-gray-500">{{ service.planItemCount }} items</span>
                </td>
                <td>
                  <router-link class="app-link-btn" :to="planRoute(service)">Open plan</router-link>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
