<script setup lang="ts">
import { accessIdentity, hasPermission } from '@/accessSession'
import MemberHomeAddress from '@/components/people/MemberHomeAddress.vue'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosInstance } from 'axios'
import { computed, inject, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import UserProfilePopup from '@/components/people/UserProfilePopup.vue'
import PersonSearch, { type PersonHit } from '@/components/people/PersonSearch.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import Button from '@/components/Forms/Button.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import { eventsApi, type EventSeries } from '@/api/events'

const axios = inject<AxiosInstance>('axios')!
const route = useRoute()
const router = useRouter()
const group = ref<Record<string, any> | null>(null)
const series = ref<EventSeries[]>([])
const loadingSeries = ref(true)
const seriesFailed = ref(false)
let seriesSequence = 0
const tab = ref<'members' | 'events'>('members')
const memberQuery = ref('')
const filteredMembers = computed(() => {
  const words = memberQuery.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return (group.value?.members ?? []).filter((member: { person: { firstName?: string; preferredName?: string; lastName?: string } }) => {
    const person = member.person
    const name = [person.firstName, person.preferredName, person.lastName].filter(Boolean).join(' ').toLocaleLowerCase()
    return words.every(word => name.includes(word))
  })
})
const isLoading = ref(true)
const showError = ref(false)
const notice = ref('')
const actionError = ref('')
const roles = ref<{ id: number; name: string; isLeader: boolean }[]>([])
const categories = ref<{ id: number; name: string }[]>([])
const ministries = ref<{ id: number; name: string }[]>([])
const ledStudy = computed(() => accessIdentity.value?.ledStudyIds?.includes(Number(route.params.id)))
const canAssign = computed(() => hasPermission('groups.assign_leaders') || accessIdentity.value?.administeredGroupIds?.includes(Number(route.params.id)))
const selectableRoles = computed(() => roles.value.filter(role => role.isLeader ? canAssign.value : hasPermission('groups.edit')))
const addressMember = ref<{ id: number; firstName: string; lastName: string } | null>(null)
const adminName = ref('')
const renamingAdmin = ref(false)
const pickedAdmin = ref<PersonHit | null>(null)
const addingAdmin = ref(false)
const editing = ref(false)
const saving = ref(false)
const adding = ref(false)
const roleName = ref(hasPermission('groups.edit') ? 'Member' : 'Leader')
const draft = ref({
  name: '',
  description: '',
  categoryId: '' as number | '',
  status: 'active',
  contactEmail: '',
  contactPhone: '',
})

const messageOf = (err: unknown, fallback: string) => {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

const loadGroup = (id) => {
  isLoading.value = true
  axios
    .get(`/groups/${id}`, { params: { include_members: true } })
    .then((response) => {
      group.value = response.data
      adminName.value = response.data.administratorRoleName || 'Group Administrator'
      isLoading.value = false
    })
    .catch(() => {
      showError.value = true
      isLoading.value = false
    })
  void loadSeries(id)
}

const loadSeries = async (id: unknown) => {
  const request = ++seriesSequence
  loadingSeries.value = true
  seriesFailed.value = false
  try {
    const rows = await eventsApi.seriesList({ groupId: Number(id) })
    if (request === seriesSequence) series.value = rows
  } catch {
    if (request === seriesSequence) seriesFailed.value = true
  } finally {
    if (request === seriesSequence) loadingSeries.value = false
  }
}

loadGroup(route.params.id)
axios.get('/groups/roles').then((response) => {
  roles.value = response.data || []
}).catch(() => {
  roles.value = []
})
axios.get('/groups/categories').then((response) => {
  categories.value = response.data || []
}).catch(() => {
  categories.value = []
})
axios.get('/departments').then((response) => {
  ministries.value = response.data || []
}).catch(() => {
  ministries.value = []
})

const openEdit = () => {
  if (!group.value) return
  draft.value = {
    name: group.value.name || '',
    description: group.value.description || '',
    categoryId: group.value.category?.id || '',
    status: group.value.status || 'active',
    contactEmail: group.value.contactEmail || '',
    contactPhone: group.value.contactPhone || '',
  }
  editing.value = true
}

const saveGroup = async () => {
  if (!group.value || !draft.value.name.trim()) {
    actionError.value = 'A group needs a name.'
    return
  }
  saving.value = true
  try {
    const response = await axios.patch(`/groups/${group.value.id}`, {
      name: draft.value.name.trim(),
      description: draft.value.description.trim() || null,
      categoryId: draft.value.categoryId ? Number(draft.value.categoryId) : null,
      status: draft.value.status,
      contactEmail: draft.value.contactEmail.trim() || null,
      contactPhone: draft.value.contactPhone.trim() || null,
    })
    group.value = { ...response.data, members: group.value.members }
    editing.value = false
    notice.value = 'Group saved.'
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't save this group.")
  } finally {
    saving.value = false
  }
}

const memberIds = () => (group.value?.members || []).map((member: { person: { id: number } }) => member.person.id)

const addMember = async (person: PersonHit) => {
  if (!group.value || adding.value) return
  adding.value = true
  actionError.value = ''
  try {
    await axios.post(`/groups/${group.value.id}/members`, {
      personId: person.id,
      roleName: roleName.value || 'Member',
    })
    notice.value = `${person.firstName} ${person.lastName} added.`
    const response = await axios.get(`/groups/${group.value.id}`, { params: { include_members: true } })
    group.value = response.data
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't add that person.")
  } finally {
    adding.value = false
  }
}

const changeRole = async (personId: number, nextRole: string) => {
  if (!group.value) return
  try {
    await axios.put(`/groups/${group.value.id}/members/${personId}`, { roleName: nextRole })
    notice.value = 'Role updated.'
    loadGroup(group.value.id)
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't change that role.")
  }
}

const removeMember = async (personId: number, name: string) => {
  if (!group.value || !confirm(`Remove ${name} from this group?`)) return
  try {
    await axios.delete(`/groups/${group.value.id}/members/${personId}`)
    notice.value = 'Person removed.'
    loadGroup(group.value.id)
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't remove that person.")
  }
}

const assignMinistry = async (event: Event) => {
  if (!group.value) return
  const value = (event.target as HTMLSelectElement).value
  try {
    const response = await axios.patch(`/groups/${group.value.id}`, {
      departmentId: value ? Number(value) : null,
    })
    group.value = { ...response.data, members: response.data.members || group.value.members }
    notice.value = value ? 'Ministry assigned.' : 'Group removed from its ministry.'
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't update the ministry.")
  }
}

const adminIds = () => (group.value?.administrators || []).map((admin: { person: { id: number } }) => admin.person.id)

const addAdministrator = async () => {
  if (!group.value || !pickedAdmin.value) return
  addingAdmin.value = true
  try {
    const response = await axios.post(`/groups/${group.value.id}/administrators`, { personId: pickedAdmin.value.id })
    group.value = response.data
    pickedAdmin.value = null
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't add that administrator.")
  } finally {
    addingAdmin.value = false
  }
}

const removeAdministrator = async (personId: number, name: string) => {
  if (!group.value || !confirm(`Remove ${name} as an administrator of this group?`)) return
  try {
    const response = await axios.delete(`/groups/${group.value.id}/administrators/${personId}`)
    group.value = response.data
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't remove that administrator.")
  }
}

const renameAdministratorRole = async () => {
  const name = adminName.value.trim()
  if (!name) return
  renamingAdmin.value = true
  try {
    await axios.patch('/groups/administrator-role', { name })
    notice.value = 'Role renamed for every group.'
    if (group.value) loadGroup(group.value.id)
  } catch (err) {
    actionError.value = messageOf(err, "Couldn't rename that role.")
  } finally {
    renamingAdmin.value = false
  }
}

const addEvent = () => {
  if (!group.value) return
  router.push({ name: 'events', query: { group: String(group.value.id), create: '1' } })
}
</script>

<template>
  <Toaster message="Couldn't retrieve this group." type="error" :show="showError" @close="showError = false"></Toaster>
  <Toaster :message="notice" type="success" :show="Boolean(notice)" @close="notice = ''"></Toaster>
  <Toaster :message="actionError" type="error" :show="Boolean(actionError)" @close="actionError = ''"></Toaster>
  <LoadingIndicator v-if="isLoading" label="Loading group…" />
  <div v-else class="app-page">
    <div class="app-page-header">
      <router-link class="inline-flex shrink-0 text-gray-600 no-underline hover:text-sky-600" :to="{ name: 'groups' }" aria-label="Back to groups">
        <svg class="h-6 w-6" viewBox="0 0 24 24"><path fill="currentColor" d="M21,11H6.83L10.41,7.41L9,6L3,12L9,18L10.41,16.58L6.83,13H21V11Z"></path></svg>
      </router-link>
      <h1 class="grow min-w-0">
        {{ group?.name }}
      </h1>
      <span v-if="group?.status" class="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium capitalize text-sky-800">{{ group.status }}</span>
      <RouterLink v-if="group?.status === 'active' && (ledStudy || hasPermission('addresses.view'))" class="app-link-btn" :to="{ name: 'member-maps', params: { kind: 'groups', id: group.id } }">Address map</RouterLink>
      <Button v-if="group && hasPermission('groups.edit')" stealth @click="openEdit">Edit group</Button>
    </div>
    <div class="app-detail-grid" v-if="group">
      <div class="app-detail-primary">
        <div class="app-panel">
          <div class="app-panel-pad flex items-center gap-2 py-4">
            <div class="app-segmented">
              <button type="button" :class="{ 'is-active': tab === 'members' }" @click="tab = 'members'">Members</button>
              <button type="button" :class="{ 'is-active': tab === 'events' }" @click="tab = 'events'">Events</button>
            </div>
          </div>
          <template v-if="tab === 'events'">
            <div class="app-panel-pad flex items-center justify-between gap-3 pb-4">
              <p class="text-sm text-gray-500">Events linked to this group.</p>
              <Button @click="addEvent">Add event</Button>
            </div>
            <LoadingIndicator v-if="loadingSeries" variant="section" label="Loading group events…" />
            <p v-else-if="seriesFailed" class="app-panel-pad pb-6 text-sm text-red-700" role="alert">
              Couldn't load group events. <button type="button" class="app-link-btn" @click="loadSeries(route.params.id)">Try again</button>
            </p>
            <p v-else-if="series.length === 0" class="app-panel-pad pb-6 text-sm text-gray-400">This group has no events yet.</p>
            <ul v-else class="divide-y divide-gray-100">
              <li v-for="item in series" :key="item.id" class="px-4 py-3 sm:px-6">
                <router-link v-if="item.nextDate" class="font-medium no-underline" :to="{ name: 'event-occurrence', params: { seriesId: item.id, date: item.nextDate } }">{{ item.title }}</router-link>
                <p v-else class="font-medium text-gray-900">{{ item.title }}</p>
                <p class="text-xs text-gray-500">{{ item.scheduleLabel }}</p>
              </li>
            </ul>
          </template>
          <template v-else>
            <div v-if="canAssign || hasPermission('groups.edit')" class="app-panel-pad space-y-3 border-b border-gray-100 pb-4">
              <p class="text-sm font-medium text-gray-700">Add a person</p>
              <div class="flex flex-wrap items-center gap-2">
                <label class="text-sm text-gray-500" for="new-member-role">Role</label>
                <select id="new-member-role" v-model="roleName" class="app-field max-w-48" :disabled="adding">
                  <option v-for="role in selectableRoles" :key="role.id" :value="role.name">{{ role.name }}</option>
                  <option v-if="roles.length === 0" value="Member">Member</option>
                </select>
              </div>
              <PersonSearch :assignment-lookup="!hasPermission('people.view')" :exclude-ids="memberIds()" @select="addMember" />
              <p class="text-xs text-gray-400">{{ adding ? 'Adding…' : 'Click a name to add them.' }}</p>
            </div>
            <div v-if="group.members?.length" class="app-panel-pad flex flex-wrap items-end justify-between gap-2 border-b border-slate-100 py-3">
              <label class="block min-w-0 max-w-sm grow text-sm font-medium text-slate-700">Find a group member
                <input v-model="memberQuery" type="search" class="app-field mt-1" placeholder="Search by name" />
              </label>
              <p class="pb-1 text-xs text-slate-600" role="status">
                {{ memberQuery.trim() ? filteredMembers.length + ' of ' : '' }}{{ group.members.length }} members
              </p>
            </div>
            <p v-if="!group.members?.length" class="app-panel-pad py-4 text-sm text-slate-600">No members yet.</p>
            <p v-else-if="!filteredMembers.length" class="app-panel-pad py-4 text-sm text-slate-600">No group members match that name.</p>
            <ul v-else class="divide-y divide-slate-100">
              <li v-for="member in filteredMembers" :key="member.person.id" class="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <component :is="hasPermission('people.view') ? UserProfilePopup : 'div'" v-bind="hasPermission('people.view') ? { person: member.person } : {}" class="min-w-0">
                  <span class="flex min-w-0 items-center gap-2.5">
                    <PersonAvatar :person="member.person" size="md" />
                    <span class="min-w-0">
                      <span class="block break-words text-sm font-semibold text-slate-900">{{ member.person.preferredName || member.person.firstName }} {{ member.person.lastName }}</span>
                      <span v-if="member.role?.name" class="block text-xs text-slate-600">{{ member.role.name }}</span>
                    </span>
                  </span>
                </component>
                <div class="flex min-w-0 flex-wrap items-center gap-2 pl-11 sm:justify-end sm:pl-0">
                  <button v-if="ledStudy || hasPermission('addresses.view')" type="button" class="app-link-btn" @click="addressMember = member.person">Address</button>
                  <select v-if="canAssign || (hasPermission('groups.edit') && !member.role?.isLeader)"
                    class="app-field w-auto max-w-full text-xs" :value="member.role?.name"
                    :aria-label="'Role for ' + member.person.firstName + ' ' + member.person.lastName"
                    @change="changeRole(member.person.id, ($event.target as HTMLSelectElement).value)">
                    <option v-for="role in (member.role?.isLeader && canAssign ? roles : selectableRoles)" :key="role.id" :value="role.name">{{ role.name }}</option>
                  </select>
                  <button type="button" class="px-1 py-2 text-xs text-slate-500 hover:text-red-700"
                    v-if="member.role?.isLeader ? canAssign : hasPermission('groups.edit')"
                    :aria-label="'Remove ' + member.person.firstName + ' ' + member.person.lastName"
                    @click="removeMember(member.person.id, `${member.person.firstName} ${member.person.lastName}`)">Remove</button>
                </div>
              </li>
            </ul>
          </template>
        </div>
      </div>
      <div class="app-detail-aside space-y-4">
        <div class="app-panel app-panel-pad py-6">
          <h2>Ministry</h2>
          <p class="mt-1 text-sm text-gray-500">Leave this empty until the group should belong to a ministry.</p>
          <select v-if="hasPermission('groups.edit')" class="app-field mt-3" :value="group.ministry?.id || ''" aria-label="Ministry" @change="assignMinistry">
            <option value="">No ministry</option>
            <option v-for="ministry in ministries" :key="ministry.id" :value="ministry.id">{{ ministry.name }}</option>
          </select>
        </div>
        <div class="app-panel app-panel-pad py-6">
          <h2>{{ group.administratorRoleName || 'Group Administrator' }}</h2>
          <p class="mt-1 text-sm text-gray-500">Who can manage this group. Assigning someone here does not add them to the member list. The role name is shared by every group.</p>
          <form class="mt-3 flex gap-2" v-if="hasPermission('groups.edit')" @submit.prevent="renameAdministratorRole">
            <input v-model="adminName" class="app-field" :placeholder="group.administratorRoleName" aria-label="Administrator role name" />
            <Button type="submit" stealth :show-loader="renamingAdmin">Rename</Button>
          </form>
          <ul class="mt-4 space-y-2">
            <li v-for="admin in group.administrators || []" :key="admin.person.id" class="flex items-center gap-2 text-sm">
              <UserProfilePopup class="min-w-0 grow" :person="admin.person">
                <span class="inline-flex min-w-0 items-center gap-2">
                  <PersonAvatar :person="admin.person" />
                  <span class="truncate font-medium text-gray-800">{{ admin.person.firstName }} {{ admin.person.lastName }}</span>
                </span>
              </UserProfilePopup>
              <button type="button" class="text-gray-400 hover:text-red-600" v-if="hasPermission('roles.assign')" @click="removeAdministrator(admin.person.id, `${admin.person.firstName} ${admin.person.lastName}`)">Remove</button>
            </li>
          </ul>
          <div v-if="hasPermission('roles.assign')" class="mt-3 space-y-2">
            <PersonSearch :exclude-ids="adminIds()" @select="pickedAdmin = $event" />
            <p v-if="pickedAdmin" class="text-sm text-gray-700">{{ pickedAdmin.firstName }} {{ pickedAdmin.lastName }}</p>
            <Button :show-loader="addingAdmin" :disabled="!pickedAdmin" @click="addAdministrator">Add administrator</Button>
          </div>
        </div>
        <div class="app-panel app-panel-pad py-6">
          <h2>About</h2>
          <p v-if="group.category" class="mt-3 text-sm text-gray-600">{{ group.category.name }}</p>
          <p v-if="group.description" class="mt-2 text-sm leading-6 text-gray-600">{{ group.description }}</p>
          <p v-if="series.length" class="mt-3 text-sm text-gray-700">{{ series.map((item) => item.scheduleLabel).join(' · ') }}</p>
          <p v-if="group.contactEmail" class="mt-3 break-all text-sm text-gray-600">{{ group.contactEmail }}</p>
          <p v-if="group.contactPhone" class="break-all text-sm text-gray-600">{{ group.contactPhone }}</p>
        </div>
      </div>
    </div>
  </div>
  <Dialog :show="editing" title="Edit group" :is-form="true" @close="editing = false" @submit="saveGroup">
    <div class="space-y-3">
      <label class="block text-sm"><span class="app-label">Name</span><input v-model="draft.name" class="app-field" /></label>
      <label class="block text-sm"><span class="app-label">Description</span><textarea v-model="draft.description" class="app-field" rows="3"></textarea></label>
      <label class="block text-sm">
        <span class="app-label">Category</span>
        <select v-model="draft.categoryId" class="app-field">
          <option value="">None</option>
          <option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option>
        </select>
      </label>
      <label class="block text-sm">
        <span class="app-label">Status</span>
        <select v-model="draft.status" class="app-field">
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="archived">Archived</option>
        </select>
      </label>
      <label class="block text-sm"><span class="app-label">Contact email</span><input v-model="draft.contactEmail" type="email" class="app-field" /></label>
      <label class="block text-sm"><span class="app-label">Contact phone</span><input v-model="draft.contactPhone" class="app-field" /></label>
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="editing = false">Cancel</Button></div>
        <Button type="submit" :show-loader="saving">Save</Button>
      </div>
    </template>
  </Dialog>
  <MemberHomeAddress v-if="addressMember" :key="addressMember.id" :member="addressMember" :editable="!!ledStudy || hasPermission('addresses.edit')" @close="addressMember = null" />
</template>
