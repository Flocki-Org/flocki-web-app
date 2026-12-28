<script setup lang="ts">
import { tr } from '@/i18n'
import './eventDirectory.css'
import { hasPermission } from '@/accessSession'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import { ref } from 'vue'
import { axios } from '@/axios'
import { eventsApi, type EventType } from '@/api/events'
import Button from '@/components/Forms/Button.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import EventTypeMinistryLinks from '@/components/events/EventTypeMinistryLinks.vue'
import { ministryIdsOf, type MinistryOption } from '@/utils/eventTypeMinistries'

const adding = ref(false)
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
    adding.value = false
    draft.value.name = ''
    draft.value.ministryIds = []
    notice.value = tr('Event type added.')
    await load()
  } catch (err) {
    error.value = detail(err)
  }
}

const save = async (type: EventType) => {
  try {
    await eventsApi.updateType(type.id, { ...type, ministryIds: type.ministryIds ?? [] })
    notice.value = tr('Saved.')
    await load()
  } catch (err) {
    error.value = detail(err)
  }
}

const remove = async (type: EventType) => {
  if (!window.confirm(tr('Delete “') + type.name + '”? If it is in use, it will be deactivated.')) return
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
  return typeof message === 'string' ? message : tr('Couldn\'t save the event type.')
}
</script>

<template>
  <Toaster :message="error" type="error" :show="Boolean(error)" @close="error = ''" />
  <Toaster :message="notice" type="success" :show="Boolean(notice)" :timeout="2500" @close="notice = ''" />
  <div class="app-page event-directory">
    <div class="app-page-header">
      <router-link class="inline-flex text-gray-600 no-underline" :to="{ name: 'events' }" :aria-label="tr('Back to events')">
        <svg class="h-6 w-6" viewBox="0 0 24 24"><path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z" /></svg>
      </router-link>
      <h1 class="grow">{{ tr('Event types') }}</h1>
      <button v-if="hasPermission('events.create') && !loading && !loadFailed" class="app-action-primary" :aria-expanded="adding" @click="adding=!adding">{{ adding ? tr('Cancel') : tr('+ Add event type') }}</button>
    </div>
    <div class="app-page-section space-y-5">
      <form v-if="!loading && !loadFailed && hasPermission('events.create')" v-show="adding" class="app-panel app-panel-pad grid gap-3 py-5 md:grid-cols-6" @submit.prevent="addType">
        <input v-model="draft.name" class="app-field md:col-span-2" :placeholder="tr('New type name')" :aria-label="tr('New type name')" required />
        <input v-model="draft.colour" class="app-field" type="color" :aria-label="tr('Colour')" />
        <select v-model="draft.defaultLocation" :aria-label="tr('Default location')" class="app-field">
          <option value="church">{{ tr('At the church') }}</option>
          <option value="address">{{ tr('At an address') }}</option>
        </select>
        <label class="inline-flex items-center gap-2 text-sm text-gray-700"><input v-model="draft.hasOrderOfService" type="checkbox" /> {{ tr('Order of service') }}</label>
        <label class="inline-flex items-center gap-2 text-sm text-gray-700"><input v-model="draft.tracksAttendance" type="checkbox" /> {{ tr('Attendance') }}</label>
        <div class="md:col-span-6">
          <EventTypeMinistryLinks v-model="draft.ministryIds" :type-name="draft.name" :ministries="ministries" />
        </div>
        <div class="md:col-span-6"><Button type="submit">{{ tr('Add type') }}</Button></div>
      </form>

      <LoadingIndicator v-if="loading" :label="tr('Loading event types…')" />
      <div v-else-if="loadFailed" class="app-empty-state" role="alert">
        {{ tr('Couldn\'t load event types or ministry links.') }} <button type="button" class="app-link-btn" @click="load">{{ tr('Try again') }}</button>
      </div>
      <div v-else class="app-panel divide-y divide-slate-100">
        <p v-if="!types.length" class="app-empty-state">{{ tr('No event types yet.') }}</p>
        <details v-for="type in types" :key="type.id" class="type-entry">
          <summary>
            <span class="size-3 shrink-0 rounded-full" :style="{background:type.colour || '#64748b'}"></span>
            <span class="min-w-0 grow">
              <strong>{{ type.name }}</strong>
              <span class="mt-1 block text-xs text-slate-500">{{ type.defaultLocation === 'church' ? tr('Church') : tr('Address') }} · {{ type.ministryIds?.length || 0 }} {{ type.ministryIds?.length === 1 ? 'ministry' : 'ministries' }}</span>
            </span>
            <span class="flex flex-wrap gap-2 text-xs">
              <span v-if="!type.active" class="rounded-full bg-slate-100 px-2 py-1">{{ tr('Inactive') }}</span>
              <span v-if="type.hasOrderOfService" class="rounded-full bg-sky-50 px-2 py-1 text-sky-800">{{ tr('Order of service') }}</span>
              <span v-if="type.tracksAttendance" class="rounded-full bg-teal-50 px-2 py-1 text-teal-800">{{ tr('Attendance') }}</span>
            </span>
          </summary>
          <div class="space-y-4 bg-slate-50 p-4">
          <fieldset :disabled="!hasPermission('events.edit')" class="min-w-0 space-y-3">
          <div class="grid gap-3 md:grid-cols-6">
            <input v-model="type.name" :aria-label="tr('Event type name')" class="app-field md:col-span-2" />
            <input v-model="type.colour" :aria-label="tr('Colour')" class="h-9 w-14" type="color" />
            <select v-model="type.defaultLocation" :aria-label="tr('Default location')" class="app-field">
              <option value="church">{{ tr('Church') }}</option>
              <option value="address">{{ tr('Address') }}</option>
            </select>
            <label class="inline-flex items-center gap-2 text-sm"><input v-model="type.hasOrderOfService" type="checkbox" /> {{ tr('Order of service') }}</label>
            <label class="inline-flex items-center gap-2 text-sm"><input v-model="type.tracksAttendance" type="checkbox" /> {{ tr('Attendance') }}</label>
            <label class="inline-flex items-center gap-2 text-sm"><input v-model="type.active" type="checkbox" /> {{ tr('Active') }}</label>
          </div>
          <EventTypeMinistryLinks v-model="type.ministryIds!" :type-name="type.name" :default-ministry-keys="type.defaultMinistryKeys" :ministries="ministries" />
          </fieldset>
          <div>
            <button v-if="hasPermission('events.edit')" type="button" class="app-action-primary" @click="save(type)">{{ tr('Save') }}</button>
            <button type="button" v-if="hasPermission('events.delete')" class="app-danger-btn ml-2" @click="remove(type)">{{ tr('Delete') }}</button>
          </div>
        </div>
        </details>
      </div>
    </div>
  </div>
</template>
