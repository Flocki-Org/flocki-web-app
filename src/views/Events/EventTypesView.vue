<script setup lang="ts">
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import { ref } from 'vue'
import { axios } from '@/axios'
import { eventsApi, type EventType } from '@/api/events'
import Button from '@/components/Forms/Button.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import EventTypeMinistryLinks from '@/components/events/EventTypeMinistryLinks.vue'
import { ministryIdsOf, type MinistryOption } from '@/utils/eventTypeMinistries'

const types = ref<EventType[]>([])
const ministries = ref<MinistryOption[]>([])
const error = ref('')
const loading = ref(true)
const loadFailed = ref(false)
let loadSequence = 0
const notice = ref('')
const draft = ref({
  name: '',
  colour: '#0369A1',
  hasOrderOfService: false,
  tracksAttendance: false,
  defaultLocation: 'address' as 'church' | 'address',
  ministryIds: [] as number[],
})

const load = async () => {
  const request = ++loadSequence
  loading.value = true
  loadFailed.value = false
  try {
    const [result, ministryRows] = await Promise.all([
      eventsApi.types(true),
      axios.get<MinistryOption[]>('/departments').then((r) => r.data),
    ])
    if (request === loadSequence) {
      ministries.value = Array.isArray(ministryRows) ? ministryRows : []
      types.value = result.map((type) => ({ ...type, ministryIds: ministryIdsOf(type) }))
    }
  } catch {
    if (request === loadSequence) loadFailed.value = true
  } finally {
    if (request === loadSequence) loading.value = false
  }
}

void load()

const addType = async () => {
  if (!draft.value.name.trim()) return
  try {
    await eventsApi.createType(draft.value)
    draft.value.name = ''
    draft.value.ministryIds = []
    notice.value = 'Event type added.'
    await load()
  } catch (err) {
    error.value = detail(err)
  }
}

const save = async (type: EventType) => {
  try {
    await eventsApi.updateType(type.id, { ...type, ministryIds: type.ministryIds ?? [] })
    notice.value = 'Saved.'
    await load()
  } catch (err) {
    error.value = detail(err)
  }
}

const remove = async (type: EventType) => {
  try {
    const result = await eventsApi.deleteType(type.id)
    notice.value = result && 'active' in result && result.active === false ? `${type.name} is in use, so it was deactivated.` : `${type.name} deleted.`
    await load()
  } catch (err) {
    error.value = detail(err)
  }
}

function detail(err: unknown) {
  const message = (err as { response?: { data?: { detail?: string } } }).response?.data?.detail
  return typeof message === 'string' ? message : "Couldn't save the event type."
}
</script>

<template>
  <Toaster :message="error" type="error" :show="Boolean(error)" @close="error = ''" />
  <Toaster :message="notice" type="success" :show="Boolean(notice)" :timeout="2500" @close="notice = ''" />
  <div class="app-page">
    <div class="app-page-header">
      <router-link class="inline-flex text-gray-600 no-underline" :to="{ name: 'events' }" aria-label="Back to events">
        <svg class="h-6 w-6" viewBox="0 0 24 24"><path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z" /></svg>
      </router-link>
      <h1 class="grow">Event types</h1>
    </div>
    <div class="app-page-section space-y-5">
      <form v-if="!loading && !loadFailed" class="app-panel app-panel-pad grid gap-3 py-5 md:grid-cols-6" @submit.prevent="addType">
        <input v-model="draft.name" class="app-field md:col-span-2" placeholder="New type name" />
        <input v-model="draft.colour" class="app-field" type="color" aria-label="Colour" />
        <select v-model="draft.defaultLocation" class="app-field">
          <option value="church">At the church</option>
          <option value="address">At an address</option>
        </select>
        <label class="inline-flex items-center gap-2 text-sm text-gray-700"><input v-model="draft.hasOrderOfService" type="checkbox" /> Order of service</label>
        <label class="inline-flex items-center gap-2 text-sm text-gray-700"><input v-model="draft.tracksAttendance" type="checkbox" /> Attendance</label>
        <div class="md:col-span-6">
          <EventTypeMinistryLinks v-model="draft.ministryIds" :type-name="draft.name" :ministries="ministries" />
        </div>
        <div class="md:col-span-6"><Button type="submit">Add type</Button></div>
      </form>

      <LoadingIndicator v-if="loading" label="Loading event types…" />
      <div v-else-if="loadFailed" class="app-empty-state" role="alert">
        Couldn't load event types or ministry links. <button type="button" class="app-link-btn" @click="load">Try again</button>
      </div>
      <div v-else class="space-y-4">
        <article v-for="type in types" :key="type.id" class="app-panel app-panel-pad space-y-3 py-5">
          <div class="grid gap-3 md:grid-cols-6">
            <input v-model="type.name" class="app-field md:col-span-2" />
            <input v-model="type.colour" class="h-9 w-14" type="color" />
            <select v-model="type.defaultLocation" class="app-field">
              <option value="church">Church</option>
              <option value="address">Address</option>
            </select>
            <label class="inline-flex items-center gap-2 text-sm"><input v-model="type.hasOrderOfService" type="checkbox" /> Order of service</label>
            <label class="inline-flex items-center gap-2 text-sm"><input v-model="type.tracksAttendance" type="checkbox" /> Attendance</label>
            <label class="inline-flex items-center gap-2 text-sm"><input v-model="type.active" type="checkbox" /> Active</label>
          </div>
          <EventTypeMinistryLinks v-model="type.ministryIds!" :type-name="type.name" :default-ministry-keys="type.defaultMinistryKeys" :ministries="ministries" />
          <div>
            <button type="button" class="app-link-btn" @click="save(type)">Save</button>
            <button type="button" class="app-danger-btn ml-2" @click="remove(type)">Delete</button>
          </div>
        </article>
      </div>
    </div>
  </div>
</template>
