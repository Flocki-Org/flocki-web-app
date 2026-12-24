<script setup lang="ts">
import { accessIdentity, hasPermission } from '@/accessSession'
import MinistryIcon from '@/components/ministries/MinistryIcon.vue'
import MinistryIconPicker from '@/components/ministries/MinistryIconPicker.vue'
import MinistrySettingsFields from './MinistrySettingsFields.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosInstance } from 'axios'
import { computed, inject, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import Button from '@/components/Forms/Button.vue'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import PersonSearch, { type PersonHit } from '@/components/people/PersonSearch.vue'
import UserProfilePopup from '@/components/people/UserProfilePopup.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import Toaster from '@/components/Widgets/Toaster.vue'

const axios = inject<AxiosInstance>('axios')!
const router = useRouter()

const ministries = ref<Record<string, any>[]>([])
const isLoading = ref(true)
const loadFailed = ref(false)
let loadSequence = 0
const showError = ref(false)
const errorMessage = ref("Couldn't load ministries. Please try again.")
const creating = ref(false)
const isSaving = ref(false)
const useDefaults = ref(true)
const leader = ref<PersonHit | null>(null)
const draft = reactive({
  name: '',
  description: '',
  icon: null as string | null,
  ministryType: '', customTypeLabel: '', pinPreference: null as boolean | null, addressMapEnabled: false, rosterEnabled: false, eventsEnabled: false, tasksEnabled: false,
  groupNames: [''],
})

watch(() => draft.ministryType, (type, previous) => {
  if (type === 'service-leading') {
    if (!draft.name.trim()) draft.name = 'Service Leaders'
    draft.rosterEnabled = true
  } else if (previous === 'service-leading') {
    if (draft.name === 'Service Leaders') draft.name = ''
    draft.rosterEnabled = false
  }
  if (type === 'bible-study') draft.eventsEnabled = true
  else if (previous === 'bible-study') draft.eventsEnabled = false
  if (type === 'maintenance') draft.tasksEnabled = true
  else if (previous === 'maintenance') draft.tasksEnabled = false
})
const showInMainMenu = computed({
  get: () => draft.pinPreference ?? ['worship', 'service-leading'].includes(draft.ministryType),
  set: value => { draft.pinPreference = value },
})

const messageOf = (err: unknown, fallback: string) => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

const loadMinistries = () => {
  const request = ++loadSequence
  isLoading.value = true
  loadFailed.value = false
  axios
    .get('/departments', accessIdentity.value?.superadmin ? { params: { include_inactive: true } } : undefined)
    .then((response) => {
      if (request !== loadSequence) return
      ministries.value = response.data || []
    })
    .catch(() => {
      if (request !== loadSequence) return
      loadFailed.value = true
      errorMessage.value = "Couldn't load ministries. Please try again."
    })
    .finally(() => {
      if (request === loadSequence) isLoading.value = false
    })
}

loadMinistries()

const resetDraft = () => {
  draft.name = ''
  draft.description = ''
  draft.icon = null
  draft.ministryType = draft.customTypeLabel = ''
  draft.pinPreference = null
  draft.addressMapEnabled = draft.rosterEnabled = draft.eventsEnabled = draft.tasksEnabled = false
  draft.groupNames = []
  leader.value = null
}

const openCreate = () => {
  resetDraft()
  useDefaults.value = true
  creating.value = true
}

const closeCreate = () => {
  creating.value = false
  resetDraft()
}

const addGroupRow = () => {
  draft.groupNames.push('')
}

const removeGroupRow = (index: number) => {
  draft.groupNames.splice(index, 1)
}

const createMinistry = async () => {
  if (isSaving.value) return
  if (!draft.name.trim() || !draft.ministryType || !leader.value) {
    errorMessage.value = 'A ministry needs a name, a type and a coordinator.'
    showError.value = true
    return
  }
  isSaving.value = true
  try {
    const response = await axios.post('/departments', {
      name: draft.name.trim(),
      description: draft.description.trim() || null,
      ministryType: draft.ministryType,
      icon: draft.icon,
      ...(draft.ministryType === 'custom' ? { customTypeLabel: draft.customTypeLabel.trim() } : {}),
      ...(accessIdentity.value?.superadmin && draft.pinPreference !== null ? { showInMainMenu: draft.pinPreference } : {}),
      addressMapEnabled: draft.addressMapEnabled,
      rosterEnabled: draft.rosterEnabled,
      eventsEnabled: draft.eventsEnabled,
      tasksEnabled: draft.tasksEnabled,
      leaderPersonId: leader.value.id,
      applyRoleDefaults: Boolean(accessIdentity.value?.superadmin && useDefaults.value),
      groupNames: draft.groupNames.map((name) => name.trim()).filter(Boolean),
    })
    window.dispatchEvent(new Event('flocki-pinned-ministries-changed'))
    router.push({ name: 'ministry', params: { id: response.data.id } })
  } catch (err) {
    errorMessage.value = messageOf(err, "Couldn't create this ministry.")
    showError.value = true
    isSaving.value = false
  }
}
</script>

<template>
  <Toaster :message="errorMessage" type="error" :show="showError" @close="showError = false"></Toaster>
  <div class="app-page">
    <div class="app-page-header">
      <h1 class="grow min-w-0">Ministries</h1>
      <Button v-if="hasPermission('departments.create')" @click="openCreate">Add ministry</Button>
    </div>

    <LoadingIndicator v-if="isLoading" label="Loading ministries…" />
    <div v-else-if="loadFailed" class="app-page-section app-empty-state" role="alert">
      Couldn't retrieve ministries. <button type="button" class="app-link-btn" @click="loadMinistries()">Try again</button>
    </div>
    <div class="app-page-section" v-if="!isLoading && !loadFailed && ministries.length === 0">
      <div class="app-empty-state">
        <div>
          <p class="font-medium text-gray-800">No ministries yet</p>
          <p class="mt-1 text-sm text-gray-500">Create a ministry such as Bible Study, Fundamentals of the Faith, or Elders. Groups are added inside it.</p>
        </div>
      </div>
    </div>

    <div class="app-page-section" v-if="!loadFailed && ministries.length > 0">
      <div class="app-panel">
        <div class="app-table-wrap">
          <table class="app-data-table min-w-[40rem]">
            <thead>
              <tr>
                <th>Name</th>
                <th>Coordinator</th>
                <th>Groups</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="ministry in ministries" :key="ministry.id">
                <td>
                  <div class="flex items-center gap-2.5">
                    <MinistryIcon :icon="ministry.icon" :ministry-type="ministry.ministryType" class="size-5 shrink-0 text-sky-800" />
                    <div>
                      <router-link class="font-medium no-underline" :to="{ name: 'ministry', params: { id: ministry.id } }">{{ ministry.name }}</router-link>
                      <span v-if="ministry.active === false" class="ml-2 rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600">Inactive</span>
                      <p v-if="ministry.ministryTypeLabel" class="mt-0.5 text-xs text-slate-600">{{ ministry.ministryTypeLabel }}</p>
                    </div>
                  </div>
                </td>
                <td class="text-gray-600">
                  <div v-if="ministry.leaders?.length" class="flex flex-col gap-1.5">
                    <UserProfilePopup v-for="person in ministry.leaders" :key="person.personId" :person="{ ...person, id: person.personId }">
                      <span class="inline-flex min-w-0 items-center gap-2">
                        <PersonAvatar :person="person" />
                        <span class="truncate text-sm font-medium text-gray-800">{{ person.firstName }} {{ person.lastName }}</span>
                      </span>
                    </UserProfilePopup>
                  </div>
                </td>
                <td class="text-gray-600">{{ ministry.groupCount }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>

  <Dialog :show="creating" title="Add ministry" size="lg" :is-form="true" @close="closeCreate" @submit="createMinistry">
    <div class="space-y-4">
      <p class="text-sm text-gray-500">Name the ministry and who leads it. Groups are optional and can be added afterwards.</p>
      <label class="block text-sm">
        <span class="app-label">Name</span>
        <input v-model="draft.name" class="app-field" required />
      </label>
      <label class="block text-sm">
        <span class="app-label">Description</span>
        <textarea v-model="draft.description" class="app-field" rows="2"></textarea>
      </label>
      <MinistryIconPicker v-if="creating" v-model="draft.icon" :ministry-type="draft.ministryType" />
      <MinistrySettingsFields v-if="creating" v-model:ministry-type="draft.ministryType" v-model:custom-type-label="draft.customTypeLabel"
        v-model:show-in-main-menu="showInMainMenu" v-model:address-map-enabled="draft.addressMapEnabled"
        v-model:roster-enabled="draft.rosterEnabled" v-model:events-enabled="draft.eventsEnabled" v-model:tasks-enabled="draft.tasksEnabled" :can-pin="accessIdentity?.superadmin" />
      <label v-if="accessIdentity?.superadmin && draft.ministryType" class="flex gap-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-950">
        <input v-model="useDefaults" type="checkbox" class="mt-1 self-start accent-sky-700">
        <span><strong>Use suggested roles if no mapping exists</strong>
          <span class="block">Coordinators manage groups and rosters for this ministry. Members receive Ministry Member{{ draft.ministryType === 'eldership' ? ' and Elder' : draft.ministryType === 'diaconate' ? ' and Deacon' : draft.ministryType === 'preaching' ? ' and Preacher' : ['worship','corporate-bible-reading'].includes(draft.ministryType) ? ' and Team Member' : draft.ministryType === 'service-leading' ? ' and Service Leader' : '' }}.</span>
          <span v-if="draft.ministryType === 'service-leading'" class="mt-1 block font-medium text-amber-900">Service Leader can edit and finalise all services. Use Ministry access to choose rostered services only.</span>
        </span>
      </label>
      <div class="text-sm">
        <span class="app-label">Ministry coordinator</span>
        <div v-if="leader" class="flex items-center gap-3 rounded-md border border-gray-200 px-3 py-2">
          <PersonAvatar :person="leader" />
          <span class="min-w-0 grow text-gray-800">{{ leader.firstName }} {{ leader.lastName }}</span>
          <button type="button" class="text-sm text-gray-500 hover:text-gray-800" @click="leader = null">Change</button>
        </div>
        <PersonSearch v-else inline @select="leader = $event" />
      </div>
      <div class="text-sm">
        <span class="app-label">Groups</span>
        <p v-if="draft.groupNames.length === 0" class="text-gray-500">None yet. A group created here belongs to this ministry.</p>
        <div v-else class="space-y-2">
          <div v-for="(name, index) in draft.groupNames" :key="index" class="flex items-center gap-2">
            <input v-model="draft.groupNames[index]" class="app-field" placeholder="Group name" />
            <button type="button" class="shrink-0 text-sm text-gray-400 hover:text-red-600" @click="removeGroupRow(index)">Remove</button>
          </div>
        </div>
        <button type="button" class="mt-2 text-sm font-medium text-sky-700" @click="addGroupRow">Add a group</button>
      </div>
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth type="button" @click="closeCreate">Cancel</Button></div>
        <Button type="submit" :show-loader="isSaving">Create ministry</Button>
      </div>
    </template>
  </Dialog>
</template>
