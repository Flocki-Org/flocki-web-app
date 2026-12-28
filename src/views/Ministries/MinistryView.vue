<script setup lang="ts">
import { tr } from '@/i18n'
import { accessIdentity, hasPermission, canOpenRoute } from '@/accessSession'
import './ministryDirectory.css'
import CoordinatorSetup from './CoordinatorSetup.vue'
import LeadershipPanel from './LeadershipPanel.vue'
import LeaderMigration from './LeaderMigration.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosInstance } from 'axios'
import { computed, inject, ref } from 'vue'
import { useRoute } from 'vue-router'
import MinistryMemberList, { type MinistryMember } from '@/components/ministries/MinistryMemberList.vue'
import Button from '@/components/Forms/Button.vue'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import PersonSearch, { type PersonHit } from '@/components/people/PersonSearch.vue'
import UserProfilePopup from '@/components/people/UserProfilePopup.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import MinistryIcon from '@/components/ministries/MinistryIcon.vue'
import MinistryIconPicker from '@/components/ministries/MinistryIconPicker.vue'
import MinistrySettingsFields from './MinistrySettingsFields.vue'
import MinistryEventTypeLinks from '@/components/ministries/MinistryEventTypeLinks.vue'
import { eventsApi, type EventType } from '@/api/events'
import { eventTypeIdsOf } from '@/utils/eventTypeMinistries'
import Toaster from '@/components/Widgets/Toaster.vue'

const axios = inject<AxiosInstance>('axios')!
const route = useRoute()
const sections = ['Overview', 'Leadership'] as const
const section = ref<typeof sections[number]>(route.query.tab === 'leadership' ? 'Leadership' : 'Overview')
const eventTypes = ref<EventType[]>([])

const ministry = ref<Record<string, any> | null>(null)
const memberView = ref<'groups' | 'members'>('groups')
const memberQuery = ref('')
const groupQuery = ref('')
const visibleGroups = computed(() => {
  const term = groupQuery.value.trim().toLocaleLowerCase()
  return (ministry.value?.groups ?? []).filter((group: { name: string; members?: MinistryMember[] }) =>
    group.name.toLocaleLowerCase().includes(term) ||
    group.members?.some(member => [member.firstName, member.lastName].join(' ').toLocaleLowerCase().includes(term)))
})
const combinedGroup = computed(() => ministry.value?.groups?.find((g: { automatic?: boolean }) => g.automatic))
const visibleMembers = computed(() => {
  const words = memberQuery.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return ((ministry.value?.members ?? []) as MinistryMember[]).filter(person => {
    const name = [person.firstName, person.lastName].filter(Boolean).join(' ').toLocaleLowerCase()
    return words.every(word => name.includes(word))
  })
})
const unassigned = ref<Record<string, any>[]>([])
const isLoading = ref(true)

const notice = ref('')
const actionError = ref('')
const addingLeader = ref(false)
const pickedLeader = ref<PersonHit | null>(null)
const editing = ref(false)
const saving = ref(false)
const draft = ref({ active: true, name: '', description: '', icon: null as string | null, addressMapEnabled: false, rosterEnabled: false, eventsEnabled: false, tasksEnabled: false, ministryType: '', customTypeLabel: '', eventTypeIds: [] as number[] })
const addingGroup = ref(false)
const groupMode = ref<'new' | 'existing'>('new')
const groupDraft = ref({ name: '', description: '', rosterable: true })
const existingGroupId = ref<number | ''>('')

const messageOf = (err: unknown, fallback: string) => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

function canViewGroup(id: number) {
  return hasPermission('groups.view') || accessIdentity.value?.ledStudyIds?.includes(id) ||
    accessIdentity.value?.managedGroupIds?.includes(id) || accessIdentity.value?.coordinatedGroupIds?.includes(id) || accessIdentity.value?.administeredGroupIds?.includes(id)
}

function canManageMembers(id: number) {
  return hasPermission('groups.edit') || hasPermission('groups.assign_leaders') ||
    accessIdentity.value?.managedGroupIds?.includes(id) || accessIdentity.value?.coordinatedGroupIds?.includes(id) || accessIdentity.value?.administeredGroupIds?.includes(id)
}

const groupLoadFailed = ref(false)
const loadingGroups = ref(false)
const groupSearch = ref('')
const matchingGroups = computed(() => unassigned.value.filter(group =>
  group.name.toLowerCase().includes(groupSearch.value.trim().toLowerCase())))
const loadUnassigned = async () => {
  if (loadingGroups.value) return
  loadingGroups.value = true
  groupLoadFailed.value = false
  try {
    const groups = []
    for (let page = 1; ; page++) {
      const { data } = await axios.get('/groups', { params: { unassigned: true, page, page_size: 100 } })
      groups.push(...data.items)
      if (!data.items.length || groups.length >= (data.total ?? groups.length)) break
    }
    unassigned.value = groups
  } catch {
    groupLoadFailed.value = true
  } finally {
    loadingGroups.value = false
  }
}

const loadMinistry = (id) => {
  isLoading.value = true
  axios
    .get(`/departments/${id}`)
    .then((response) => {
      ministry.value = response.data
      isLoading.value = false
    })
    .catch(() => {
      ministry.value = null
      isLoading.value = false
    })
}

loadMinistry(route.params.id)

const leaderIds = () => (ministry.value?.leaders || []).map((person: { personId: number }) => person.personId)

const addLeader = async () => {
  if (!ministry.value || !pickedLeader.value) return
  addingLeader.value = true
  try {
    const response = await axios.post(`/departments/${ministry.value.id}/leaders`, { personId: pickedLeader.value.id })
    ministry.value = response.data
    pickedLeader.value = null
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't add that coordinator.")
  } finally {
    addingLeader.value = false
  }
}

const removeLeader = async (personId: number, name: string) => {
  if (!ministry.value || !confirm(`Remove ${name} as a coordinator of this ministry?`)) return
  try {
    const response = await axios.delete(`/departments/${ministry.value.id}/leaders/${personId}`)
    ministry.value = response.data
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't remove that coordinator.")
  }
}

const typeStatus = ref<'loading' | 'ready' | 'failed'>('loading')
let typeRequest = 0
async function loadTypes() {
  const request = ++typeRequest
  typeStatus.value = 'loading'
  try {
    const rows = await eventsApi.types(true)
    if (request !== typeRequest) return
    eventTypes.value = rows
    typeStatus.value = 'ready'
  } catch {
    if (request === typeRequest) typeStatus.value = 'failed'
  }
}

const openEdit = () => {
  if (!ministry.value) return
  draft.value = {
    active: ministry.value.active !== false,
    name: ministry.value.name || '',
    description: ministry.value.description || '',
    icon: ministry.value.icon ?? null,
    addressMapEnabled: !!ministry.value.addressMapEnabled,
    rosterEnabled: !!ministry.value.rosterEnabled,
    eventsEnabled: ministry.value.eventsEnabled !== false,
    tasksEnabled: ministry.value.tasksEnabled === true,
    ministryType: '', customTypeLabel: '',
    eventTypeIds: eventTypeIdsOf(ministry.value),
  }
  editing.value = true
  void loadTypes()
}

const saveMinistry = async () => {
  if (!ministry.value || !draft.value.name.trim()) {
    actionError.value = tr('A ministry needs a name.')
    return
  }
  saving.value = true
  const previousLinks = eventTypeIdsOf(ministry.value)
  const linksChanged = JSON.stringify(previousLinks) !== JSON.stringify(draft.value.eventTypeIds)
  let detailsSaved = false
  try {
    const response = await axios.put(`/departments/${ministry.value.id}`, {
      name: draft.value.name.trim(),
      description: draft.value.description.trim() || null,
      icon: draft.value.icon,
      ...(accessIdentity.value?.superadmin ? { active: draft.value.active } : {}),
      addressMapEnabled: draft.value.addressMapEnabled,
      rosterEnabled: draft.value.rosterEnabled,
      eventsEnabled: draft.value.eventsEnabled,
      tasksEnabled: draft.value.tasksEnabled,
      ...(draft.value.ministryType ? { ministryType: draft.value.ministryType } : {}),
      ...(draft.value.ministryType === 'custom' ? { customTypeLabel: draft.value.customTypeLabel.trim() } : {}),
    })
    ministry.value = { ...response.data, eventTypeIds: previousLinks }
    detailsSaved = true
    window.dispatchEvent(new Event('flocki-pinned-ministries-changed'))
    if (linksChanged) {
      await axios.put(`/departments/${ministry.value.id}/event-types`, { eventTypeIds: draft.value.eventTypeIds })
      ministry.value = { ...ministry.value, eventTypeIds: draft.value.eventTypeIds }
    }
    editing.value = false
  } catch (err) {
    actionError.value = detailsSaved
      ? tr('Ministry details saved. Couldn\'t save event types. Check your selections and save again.')
      : messageOf(err, "Couldn't save this ministry.")
  } finally {
    saving.value = false
  }
}

const openAddGroup = () => {
  groupSearch.value = ''
  void loadUnassigned()
  groupMode.value = 'new'
  groupDraft.value = { name: '', description: '', rosterable: true }
  existingGroupId.value = ''
  addingGroup.value = true
}

const closeAddGroup = () => {
  addingGroup.value = false
}

const submitGroup = () => {
  if (groupMode.value === 'existing') {
    assignExisting()
    return
  }
  createGroup()
}

const createGroup = async () => {
  if (!ministry.value || !groupDraft.value.name.trim()) {
    actionError.value = tr('A group needs a name.')
    return
  }
  saving.value = true
  try {
    const response = await axios.post(`/departments/${ministry.value.id}/groups`, {
      name: groupDraft.value.name.trim(),
      ...(ministry.value.rosterEnabled ? { rosterable: groupDraft.value.rosterable } : {}),
      description: groupDraft.value.description.trim() || null,
    })
    ministry.value = response.data
    groupDraft.value = { name: '', description: '', rosterable: true }
    closeAddGroup()
    loadUnassigned()
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't create that group.")
  } finally {
    saving.value = false
  }
}

const assignExisting = async () => {
  if (!ministry.value || !existingGroupId.value) return
  try {
    const response = await axios.post(`/departments/${ministry.value.id}/groups`, { groupId: Number(existingGroupId.value) })
    ministry.value = response.data
    existingGroupId.value = ''
    closeAddGroup()
    loadUnassigned()
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't assign that group.")
  }
}

const unassignGroup = async (groupId: number, name: string) => {
  if (!ministry.value || !confirm(`Remove ${name} from this ministry? The group itself stays.`)) return
  try {
    const response = await axios.delete(`/departments/${ministry.value.id}/groups/${groupId}`)
    ministry.value = response.data
    loadUnassigned()
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't remove that group.")
  }
}
</script>

<template>
  <Toaster :message="notice" type="success" :show="Boolean(notice)" @close="notice = ''"></Toaster>
  <Toaster :message="actionError" type="error" :show="Boolean(actionError)" @close="actionError = ''"></Toaster>
  <LoadingIndicator v-if="isLoading" :label="tr('Loading ministry…')" />
  <div v-else-if="!ministry" class="app-empty-state" role="alert">
    {{ tr('Couldn\'t load this ministry.') }} <button class="app-link-btn" @click="loadMinistry(route.params.id)">{{ tr('Try again') }}</button>
  </div>
  <div v-else class="app-page">
    <div class="app-page-header ministry-heading">
      <router-link class="inline-flex shrink-0 text-gray-600 no-underline hover:text-sky-600" :to="{ name: 'ministries' }" :aria-label="tr('Back to ministries')">
        <svg class="h-6 w-6" viewBox="0 0 24 24"><path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z"></path></svg>
      </router-link>
      <div class="grow min-w-0">
        <h1 class="flex min-w-0 items-center gap-2"><MinistryIcon :icon="ministry?.icon" :ministry-type="ministry?.ministryType" class="size-6 shrink-0 text-sky-800" /><span class="min-w-0 break-words">{{ ministry?.name }}</span></h1>
        <p v-if="ministry?.ministryTypeLabel" class="mt-1 text-sm text-slate-600">{{ ministry.ministryTypeLabel }}</p>
        <p v-if="ministry.description" class="mt-1 max-w-prose break-words text-sm text-slate-600">{{ ministry.description }}</p>
      </div>
      <RouterLink v-if="ministry?.eventsEnabled !== false && (hasPermission('events.view') || hasPermission('services.view') || hasPermission('departments.view'))" class="app-link-btn" :to="{ name: 'ministry-events', params: { ministryId: ministry.id } }">{{ tr('Events') }}</RouterLink>
      <RouterLink v-if="ministry?.tasksEnabled && ministry.active !== false" class="app-link-btn" :to="{ name: 'ministry-tasks', params: { ministryId: ministry.id } }">{{ tr('Ministry Tasks') }}</RouterLink>
      <CoordinatorSetup v-if="ministry.rosterEnabled && ministry.active !== false"
        :ministry-id="ministry.id" :ministry-type="ministry.ministryType"
        :can-configure="Boolean(hasPermission('departments.edit') || accessIdentity?.ledMinistryIds?.includes(ministry.id) || accessIdentity?.rosterMinistryIds?.includes(ministry.id))" />
      <RouterLink v-if="ministry?.addressMapEnabled && (hasPermission('addresses.view') || hasPermission('departments.view'))" class="app-link-btn" :to="{ name: 'ministry-address-map', params: { ministryId: ministry.id } }">{{ tr('Address map') }}</RouterLink>
      <RouterLink v-if="ministry && accessIdentity?.superadmin" class="app-link-btn" :to="{ name: 'users-and-access', query: { ministryType: ministry.ministryType } }">{{ tr('Ministry access') }}</RouterLink>
      <Button v-if="ministry && hasPermission('departments.edit')" stealth @click="openEdit">{{ tr('Edit ministry') }}</Button>
    </div>

    <template v-if="ministry && accessIdentity?.superadmin">
      <p v-if="ministry.accessConfigured === false" class="mb-4 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
        {{ tr('Automatic roles have not been configured.') }} <RouterLink class="underline" :to="{ name: 'users-and-access', query: { ministryType: ministry.ministryType } }">{{ tr('Review suggested roles') }}</RouterLink>
      </p>
      <LeaderMigration v-if="ministry.active !== false && ministry.ministryType === 'service-leading'" @linked="loadMinistry(route.params.id)" />
    </template>
    <nav v-if="ministry" :aria-label="tr('Ministry sections')" class="mx-main-lr mb-4 flex flex-wrap items-center gap-2 border-b border-slate-200">
      <button v-for="tab in sections" :key="tab" type="button" class="border-b-2 px-4 py-3 text-sm font-semibold" :aria-pressed="section === tab"
        :class="section === tab ? 'border-sky-700 text-sky-800' : 'border-transparent text-slate-600'" @click="section = tab">{{ tab }}</button>
      <RouterLink v-if="ministry.ministryType === 'preaching' && canOpenRoute('sermons')" :to="{ name: 'sermons' }" class="border-b-2 border-transparent px-4 py-3 text-sm font-semibold text-slate-600 no-underline hover:text-sky-700">{{ tr('Sermons') }}</RouterLink>
    </nav>

    <section v-if="ministry && section === 'Leadership'" class="space-y-4">
        <div class="app-panel app-panel-pad py-6">
          <h2>{{ tr('Ministry coordinators') }}</h2>
          <p class="mt-1 text-sm text-gray-500">{{ tr('Coordinators oversee this ministry and its groups. Add them to a group separately if they also serve.') }}</p>
          <ul class="mt-4 space-y-2">
            <li v-for="person in ministry.leaders" :key="person.personId" class="flex items-center gap-2 text-sm">
              <UserProfilePopup class="min-w-0 grow" :person="{ ...person, id: person.personId }">
                <span class="inline-flex min-w-0 items-center gap-2">
                  <PersonAvatar :person="person" />
                  <span class="truncate font-medium text-gray-800">{{ person.firstName }} {{ person.lastName }}</span>
                </span>
              </UserProfilePopup>
              <button v-if="hasPermission('departments.assign_leaders')" type="button" class="text-gray-400 hover:text-red-600" @click="removeLeader(person.personId, `${person.firstName} ${person.lastName}`)">{{ tr('Remove') }}</button>
            </li>
          </ul>
          <div v-if="hasPermission('departments.assign_leaders')" class="mt-4 space-y-2">
            <PersonSearch inline :exclude-ids="leaderIds()" @select="pickedLeader = $event" />
            <p v-if="pickedLeader" class="text-sm text-gray-700">{{ pickedLeader.firstName }} {{ pickedLeader.lastName }}</p>
            <Button :show-loader="addingLeader" :disabled="!pickedLeader" @click="addLeader">{{ tr('Add coordinator') }}</Button>
          </div>
        </div>
      <LeadershipPanel :ministry-id="ministry.id" @changed="loadMinistry(ministry.id)" />
    </section>
    <div class="app-page-section ministry-directory" v-else-if="ministry">
      <div class="space-y-4">
        <section class="app-panel">
          <header id="ministry-members" tabindex="-1" class="directory-head">
            <div class="flex flex-wrap gap-1" role="group" :aria-label="tr('Membership view')">
            <button type="button" :aria-pressed="memberView === 'groups'"
              class="rounded-lg px-3 py-2 text-sm font-semibold"
              :class="memberView === 'groups' ? 'bg-sky-100 text-sky-900' : 'text-slate-600 hover:bg-slate-50'"
              @click="memberView = 'groups'">{{ tr('Groups') }} <span class="ml-1 text-xs">{{ (ministry.groups?.length || 0) - (combinedGroup ? 1 : 0) }}</span></button>
            <button type="button" :aria-pressed="memberView === 'members'"
              class="rounded-lg px-3 py-2 text-sm font-semibold"
              :class="memberView === 'members' ? 'bg-sky-100 text-sky-900' : 'text-slate-600 hover:bg-slate-50'"
              @click="memberView = 'members'">{{ tr('All members') }} <span class="ml-1 text-xs">{{ ministry.members?.length || 0 }}</span></button>
            </div>
            <input v-if="memberView === 'groups' && ministry.groups?.length" v-model="groupQuery" type="search" class="app-field" :aria-label="tr('Find a group or member')" :placeholder="tr('Search groups or members')" />
            <Button v-if="hasPermission('departments.edit')" @click="openAddGroup">{{ tr('Add group') }}</Button>
          </header>
          <div v-if="memberView === 'groups'">
            <p v-if="!ministry.groups?.length" class="p-5 text-sm text-slate-600">{{ tr('No groups yet.') }}</p>
            <p v-else-if="!visibleGroups.length" class="p-5 text-sm text-slate-600">{{ tr('No matching groups.') }} <button class="app-link-btn" @click="groupQuery = ''">{{ tr('Clear search') }}</button></p>
            <ul v-else class="divide-y divide-slate-100">
              <li v-for="group in visibleGroups" :key="group.id">
                <details class="group">
                  <summary class="flex cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-3.5 hover:bg-slate-50 [&::-webkit-details-marker]:hidden sm:px-4">
                    <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-sky-50 text-sky-800" aria-hidden="true">
                      <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
                        <circle cx="10" cy="8" r="3" /><path d="M4 19v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1m0-14a3 3 0 0 1 0 6m2 3a4 4 0 0 1 3 4v1" />
                      </svg>
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-slate-900">
                        <span class="min-w-0 break-words">{{ group.name }}</span>
                        <span v-if="group.automatic" class="rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-900">{{ tr('Automatic') }}</span>
                      </span>
                      <span v-if="group.automatic" class="block py-1 text-xs text-sky-900">{{ tr('Combined mailing list') }}</span>
                      <span v-else-if="ministry.rosterEnabled && group.rosterable === false" class="text-xs text-slate-500">{{ tr('Not rostered') }}</span>
                      <span class="block text-xs text-slate-600">{{ group.memberCount ?? group.members?.length ?? 0 }} {{ (group.memberCount ?? group.members?.length) === 1 ? 'member' : 'members' }}</span>
                    </span>
                    <span class="hidden shrink-0 -space-x-1 sm:flex" aria-hidden="true">
                      <PersonAvatar v-for="person in (group.members || []).slice(0, 3)"
                        :key="person.personId" :person="person" />
                    </span>
                    <svg viewBox="0 0 24 24" class="size-5 shrink-0 text-slate-500 group-open:rotate-180" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                  </summary>
                  <div class="border-t border-slate-100 px-3 pb-3 sm:px-4">
                    <p v-if="group.automatic" class="pt-3 text-sm text-slate-700">{{ tr('This list includes active members of all active groups.') }} <span v-if="ministry.rosterEnabled">{{ tr('Only individual groups can be rostered.') }}</span></p>
                    <MinistryMemberList v-if="group.members?.length" :members="group.members" :profile-links="hasPermission('people.view')" />
                    <p v-else class="py-3 text-sm text-slate-600">{{ tr('No members in this group yet.') }}</p>
                    <div v-if="canViewGroup(group.id) || hasPermission('departments.edit')" class="flex flex-wrap items-center gap-2 pt-2">
                      <RouterLink v-if="canViewGroup(group.id)" class="app-link-btn" :to="{ name: 'group', params: { id: group.id } }">
                        {{ !group.automatic && canManageMembers(group.id) ? tr('Manage members') : tr('View members') }}<span class="sr-only"> {{ tr('of') }} {{ group.name }}</span>
                      </RouterLink>
                      <button v-if="!group.automatic && hasPermission('departments.edit')" type="button" class="ml-auto text-xs text-slate-500 hover:text-red-700"
                        :aria-label="tr('Remove ') + group.name + tr(' from ministry')" @click="unassignGroup(group.id, group.name)">{{ tr('Remove group from ministry') }}</button>
                    </div>
                  </div>
                </details>
              </li>
            </ul>
          </div>
          <div v-else class="app-panel-pad space-y-3 py-4">
            <label class="block max-w-md text-sm font-medium text-slate-700">{{ tr('Find a member') }}
              <input v-model="memberQuery" type="search" class="app-field mt-1" :placeholder="tr('Search by name')" />
            </label>
            <p v-if="memberQuery.trim()" class="text-xs text-slate-600" role="status">{{ visibleMembers.length }} {{ visibleMembers.length === 1 ? 'match' : 'matches' }}</p>
            <MinistryMemberList v-if="visibleMembers.length" :members="visibleMembers" :profile-links="hasPermission('people.view')" />
            <p v-else class="text-sm text-slate-600">{{ memberQuery.trim() ? tr('No members match that name.') : tr('No ministry members yet.') }}</p>
          </div>
        </section>
      </div>
    </div>
  </div>

  <Dialog :show="editing" :title="tr('Edit ministry')" :is-form="true" @close="editing = false" @submit="saveMinistry">
    <div class="space-y-3">
      <label class="block text-sm"><span class="app-label">{{ tr('Name') }}</span><input v-model="draft.name" class="app-field" /></label>
      <label class="block text-sm"><span class="app-label">{{ tr('Description') }}</span><textarea v-model="draft.description" class="app-field" rows="3"></textarea></label>
      <label v-if="accessIdentity?.superadmin" class="flex items-start gap-2 text-sm">
        <input v-model="draft.active" type="checkbox" class="mt-1 accent-sky-700">
        <span>{{ tr('Active ministry') }}<span class="block text-xs text-slate-600">{{ tr('Deactivation suspends inherited roles and hides the ministry from the menu. Reactivating restores current members’ roles.') }}</span></span>
      </label>
      <MinistryIconPicker v-if="editing" v-model="draft.icon" :ministry-type="draft.ministryType || ministry?.ministryType" />
      <MinistrySettingsFields v-if="editing" v-model:ministry-type="draft.ministryType" v-model:custom-type-label="draft.customTypeLabel"
        v-model:address-map-enabled="draft.addressMapEnabled"
        v-model:roster-enabled="draft.rosterEnabled" v-model:events-enabled="draft.eventsEnabled" v-model:tasks-enabled="draft.tasksEnabled"
        :current-label="ministry?.ministryTypeLabel || 'Unclassified'" />
      <p v-if="typeStatus === 'loading'" role="status">{{ tr('Loading event types…') }}</p>
      <p v-else-if="typeStatus === 'failed'" role="alert">{{ tr('Event types unavailable. Existing links will be kept.') }}
        <button type="button" class="app-link-btn" @click="loadTypes">{{ tr('Retry') }}</button>
      </p>
      <MinistryEventTypeLinks v-else-if="editing" v-model="draft.eventTypeIds" :ministry-type="ministry?.ministryType" :types="eventTypes" />
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="editing = false">{{ tr('Cancel') }}</Button></div>
        <Button type="submit" :show-loader="saving">{{ tr('Save') }}</Button>
      </div>
    </template>
  </Dialog>

  <Dialog :show="addingGroup" :title="tr('Add group')" size="lg" :is-form="true" @close="closeAddGroup" @submit="submitGroup">
    <div class="space-y-4">
      <div class="app-segmented">
        <button type="button" :class="{ 'is-active': groupMode === 'new' }" @click="groupMode = 'new'">{{ tr('New group') }}</button>
        <button type="button" :class="{ 'is-active': groupMode === 'existing' }" @click="groupMode = 'existing'">{{ tr('Existing group') }}</button>
      </div>
      <div v-if="groupMode === 'new'" class="space-y-3">
        <p class="text-sm text-gray-500">{{ tr('This group will belong to') }} {{ ministry?.name }}.</p>
        <label class="block text-sm"><span class="app-label">{{ tr('Name') }}</span><input v-model="groupDraft.name" class="app-field" /></label>
        <label class="block text-sm"><span class="app-label">{{ tr('Description') }}</span><textarea v-model="groupDraft.description" class="app-field" rows="2"></textarea></label>
        <label v-if="ministry?.rosterEnabled" class="block rounded-lg border p-3 text-sm"><span class="flex gap-2 font-semibold"><input type="checkbox" v-model="groupDraft.rosterable" /> {{ tr('Can be rostered for events') }}</span><span class="mt-1 block text-slate-600">{{ tr('Turn off for a full ministry group used for announcements or membership.') }}</span></label>
      </div>
      <div v-else class="space-y-2">
        <p v-if="loadingGroups" role="status">{{ tr('Loading groups…') }}</p>
        <p v-else-if="groupLoadFailed" role="alert">{{ tr('Couldn\'t load groups.') }} <button type="button" class="app-link-btn" @click="loadUnassigned">{{ tr('Retry') }}</button></p>
        <template v-else>
          <input v-if="unassigned.length" v-model="groupSearch" type="search" class="app-field" :aria-label="tr('Find an unassigned group')" :placeholder="tr('Find an unassigned group')" />
          <p v-if="!matchingGroups.length">{{ unassigned.length ? tr('No matching groups.') : tr('No unassigned groups available.') }}</p>
        </template>
        <label
          v-for="group in loadingGroups || groupLoadFailed ? [] : matchingGroups"
          :key="group.id"
          class="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm"
          :class="existingGroupId === group.id ? 'border-sky-500 bg-sky-50' : 'border-gray-200'"
        >
          <input v-model="existingGroupId" type="radio" name="existing-group" :value="group.id" />
          <span class="text-gray-800">{{ group.name }}</span>
        </label>
      </div>
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth type="button" @click="closeAddGroup">{{ tr('Cancel') }}</Button></div>
        <Button type="submit" :show-loader="saving" :disabled="groupMode === 'existing' && !existingGroupId">
          {{ groupMode === 'existing' ? tr('Add to ministry') : tr('Create group') }}
        </Button>
      </div>
    </template>
  </Dialog>
</template>
