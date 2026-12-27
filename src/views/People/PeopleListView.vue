<script setup lang="ts">
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { ref, reactive, inject, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useRepo } from 'pinia-orm'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import PeopleDirectoryControls from '@/components/people/PeopleDirectoryControls.vue'
import PeopleMergeDialog from '@/components/people/PeopleMergeDialog.vue'
import { accessIdentity } from '@/accessSession'
import { directoryColumns, directoryQuery, initialDirectorySettings, type DirectoryColumn } from '@/components/people/peopleDirectory'
import UserProfilePopup from '../../components/people/UserProfilePopup.vue';

import Button from '@/components/Forms/Button.vue'
import Label from '@/components/Forms/Label.vue'
import Input from '@/components/Forms/Input.vue'
import Dialog from '@/components/Widgets/Dialog.vue'
import Toaster from '@/components/Widgets/Toaster.vue'
import Person from '@/models/Person'
import Paginator from "@/components/Paginator.vue";

const axios = inject<AxiosInstance>('axios')

const router = useRouter()

const isOpenAddPersonDialog = ref(false)
const isCreatingPerson = ref(false)
const isLoadingPeople = ref(true)
const loadFailed = ref(false)
let loadSequence = 0
const initialFocusRef = ref(null)

const page = ref(1)
const perPage = ref(10)
const total = ref(0)
const totalPages = ref(0)
const directorySettings = ref(initialDirectorySettings())
const dashboardStatus = router.currentRoute?.value?.query?.status
if (typeof dashboardStatus === 'string') directorySettings.value.status = dashboardStatus
const activeColumns = computed(() => directoryColumns(directorySettings.value.columns))
const hasDirectoryFilters = computed(() => Object.keys(directoryQuery(directorySettings.value)).length > 0)
const resultsPanel = ref<HTMLElement | null>(null)
const showDesktopTable = ref(false)
watch(resultsPanel, (panel, _, onCleanup) => {
  if (!panel) return
  // Match the Song Library breakpoint against the available space (after sidebar and gutters).
  const threshold = 53 * (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)
  showDesktopTable.value = panel.clientWidth >= threshold
  const observer = new ResizeObserver(([entry]) => {
    if (entry) showDesktopTable.value = entry.contentRect.width >= threshold
  })
  observer.observe(panel)
  onCleanup(() => observer.disconnect())
})

const selectedIds = ref<number[]>([])
watch(() => JSON.stringify(directoryQuery(directorySettings.value)), () => {
  selectedIds.value = []
  loadPeople(1, perPage.value)
})
const actionError = ref('')
const actionNotice = ref('')
const showTag = ref(false)
const showMerge = ref(false)
const mergeCandidates = ref<{ id: number; firstName: string; lastName: string; preferredName: string | null }[]>([])
const showHousehold = ref(false)
const categories = ref<{ id: number; name: string }[]>([])
const tagCategoryId = ref<number | ''>('')
const householdName = ref('')
const householdLeaderId = ref<number | ''>('')
const working = ref(false)

const newPerson = reactive({
  firstName: '',
  lastName: '',
  email: '',
  mobileNumber: ''
})

const people = computed(() => {
  return useRepo(Person).all()
})

const displayStatus = (value: string) => value.replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase())

const compactDate = (value?: string | null) => (value ? dayjs(value).format("D MMM YYYY") : '')

const columnText = (person: Person, key: DirectoryColumn) => {
  if (key === 'categories') return person.categories.map(category => category.name).join(', ')
  if (key === 'registeredDate') return compactDate(person.registeredDate)
  if (key === 'lifecycleStatus' || key === 'membershipStatus') return person[key] ? displayStatus(person[key]) : ''
  return person[key] || ''
}

const loadPeople = (currentPage: number, itemsPerPage: number) => {
  const request = ++loadSequence
  isLoadingPeople.value = true
  loadFailed.value = false
  const params = { ...directoryQuery(directorySettings.value), page: currentPage, page_size: itemsPerPage }

  axios
    .get('/people',{
      params,
    })
    .then(response => {
      if (request !== loadSequence) return
      const personRepo = useRepo(Person);

      personRepo.flush();
      // Save new data
      personRepo.save(response.data.items);

      page.value = response.data.page;
      total.value = response.data.total;
      totalPages.value = Math.ceil( total.value/ response.data.size);
    })
    .catch(() => {
      if (request !== loadSequence) return
      loadFailed.value = true
    })
    .finally(() => {
      if (request === loadSequence) isLoadingPeople.value = false
    })
}

loadPeople(1, perPage.value)

const toggleAddPersonDialog = (val: boolean) => {
  isOpenAddPersonDialog.value = val
}

const selectedPeople = computed(() => people.value.filter((person) => selectedIds.value.includes(person.id)))
const mayMerge = computed(() => accessIdentity.value?.superadmin === true)
const canMergeSelected = computed(() => selectedIds.value.length === 2 && selectedPeople.value.length === 2)
function openMerge() {
  if (!mayMerge.value || !canMergeSelected.value) return
  mergeCandidates.value = selectedPeople.value.flatMap(({ id, firstName, lastName, preferredName }) =>
    id == null ? [] : [{ id, firstName, lastName, preferredName }])
  showMerge.value = mergeCandidates.value.length === 2
}
function closeMerge() {
  showMerge.value = false
  mergeCandidates.value = []
}
function onMerged(id: number) {
  closeMerge()
  selectedIds.value = []
  void router.push({ name: 'person', params: { id } })
}

const allOnPageSelected = computed(() => people.value.length > 0 && people.value.every((person) => selectedIds.value.includes(person.id)))

const togglePerson = (id: number, checked: boolean) => {
  selectedIds.value = checked ? [...new Set([...selectedIds.value, id])] : selectedIds.value.filter((value) => value !== id)
}

const togglePage = (checked: boolean) => {
  const pageIds = people.value.map((person) => person.id)
  selectedIds.value = checked
    ? [...new Set([...selectedIds.value, ...pageIds])]
    : selectedIds.value.filter((id) => !pageIds.includes(id))
}

const requireSelection = () => {
  if (selectedIds.value.length) return true
  actionError.value = 'Select at least one person.'
  return false
}

const archiveSelected = async () => {
  if (!requireSelection() || !confirm(`Archive ${selectedIds.value.length} ${selectedIds.value.length === 1 ? 'person' : 'people'}?`)) return
  working.value = true
  try {
    await Promise.all(selectedIds.value.map((id) => axios.post(`/people/${id}/archive`)))
    selectedIds.value = []
    actionNotice.value = 'Archived.'
    loadPeople(page.value, perPage.value)
  } catch {
    actionError.value = "Couldn't archive the selected people."
  } finally {
    working.value = false
  }
}

const openTag = async () => {
  if (!requireSelection()) return
  if (categories.value.length === 0) {
    const response = await axios.get('/people/categories')
    categories.value = response.data || []
  }
  if (categories.value.length === 0) {
    actionError.value = 'Add a category before tagging people.'
    return
  }
  tagCategoryId.value = categories.value[0].id
  showTag.value = true
}

const applyTag = async () => {
  if (!tagCategoryId.value) return
  working.value = true
  try {
    await Promise.all(selectedIds.value.map(async (id) => {
      const response = await axios.get(`/people/${id}`)
      const categoryId = Number(tagCategoryId.value)
      const ids = (response.data.categories || []).map((category: { id: number }) => category.id)
      if (!ids.includes(categoryId)) ids.push(categoryId)
      await axios.patch(`/people/${id}`, { id, categoryIds: ids })
    }))
    showTag.value = false
    actionNotice.value = 'Category added.'
  } catch {
    actionError.value = "Couldn't tag the selected people."
  } finally {
    working.value = false
  }
}

const openHousehold = () => {
  if (!requireSelection()) return
  householdLeaderId.value = selectedIds.value[0]
  const leader = selectedPeople.value[0]
  householdName.value = leader ? `${leader.lastName} household` : 'Household'
  showHousehold.value = true
}

const createHousehold = async () => {
  if (!householdLeaderId.value) return
  working.value = true
  try {
    const response = await axios.post('/households', {
      name: householdName.value.trim() || null,
      peopleIds: selectedIds.value,
      leaderId: Number(householdLeaderId.value),
    })
    showHousehold.value = false
    await router.push({ name: 'household', params: { id: response.data.id } })
  } catch {
    actionError.value = "Couldn't create that household."
  } finally {
    working.value = false
  }
}

const createPerson = () => {
  if (!isCreatingPerson.value) {
    isCreatingPerson.value = true
    if (newPerson.email == '')
      newPerson.email=null;

    axios
      .post('/people', newPerson, {params: {create_login: false}})
      .then(response => {
        //console.log(response)

        router.push({
          name: 'person',
          params: {
            id: response.data.id
          }
        })
      })
  }
}


</script>

<template>  
  <Toaster :message="actionError" type="error" :show="Boolean(actionError)" @close="actionError = ''"></Toaster>
  <Toaster :message="actionNotice" type="success" :show="Boolean(actionNotice)" @close="actionNotice = ''"></Toaster>
  <div class="app-page" id="people-list">
    <div class="app-page-header">
      <h1 class="grow min-w-0">All People</h1>
      <router-link v-if="accessIdentity?.superadmin" :to="{ name: 'people-settings' }" class="app-action-secondary">Custom fields</router-link>
      <Button @click="toggleAddPersonDialog(true)">
        <svg class="mr-2" style="width:16px;height:16px" viewBox="0 0 24 24">
          <path fill="currentColor" d="M15,4A4,4 0 0,0 11,8A4,4 0 0,0 15,12A4,4 0 0,0 19,8A4,4 0 0,0 15,4M15,5.9C16.16,5.9 17.1,6.84 17.1,8C17.1,9.16 16.16,10.1 15,10.1A2.1,2.1 0 0,1 12.9,8A2.1,2.1 0 0,1 15,5.9M4,7V10H1V12H4V15H6V12H9V10H6V7H4M15,13C12.33,13 7,14.33 7,17V20H23V17C23,14.33 17.67,13 15,13M15,14.9C17.97,14.9 21.1,16.36 21.1,17V18.1H8.9V17C8.9,16.36 12,14.9 15,14.9Z"></path>
        </svg>Add person
      </Button>
    </div>
    <div class="app-page-section">
      <div ref="resultsPanel" class="app-panel">
        <PeopleDirectoryControls v-model:settings="directorySettings" @notice="actionNotice = $event" @error="actionError = $event" />
        <div v-if="!isLoadingPeople && !loadFailed && people.length" class="flex flex-wrap gap-2 border-b border-gray-100 px-4 py-2 sm:px-6">
          <div class="flex grow flex-wrap gap-1.5">
            <button type="button" class="app-toolbar-btn" aria-label="Archive selected" @click="archiveSelected">
              <svg class="h-4 w-4" viewBox="0 0 24 24"><path fill="currentColor" d="M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19M8,9H16V19H8V9M15.5,4L14.5,3H9.5L8.5,4H5V6H19V4H15.5Z"></path></svg>
            </button>
            <button v-if="mayMerge" type="button" class="app-toolbar-btn disabled:opacity-50" aria-label="Review duplicate profiles"
              :disabled="!canMergeSelected" :title="canMergeSelected ? 'Review duplicate profiles' : 'Select exactly two profiles on this page'" @click="openMerge">
              <svg class="h-4 w-4 rotate-90" viewBox="0 0 24 24"><path fill="currentColor" d="M17,20.41L18.41,19L15,15.59L13.59,17M7.5,8H11V13.59L5.59,19L7,20.41L13,14.41V8H16.5L12,3.5"></path></svg>
            </button>
            <button type="button" class="app-toolbar-btn" aria-label="Tag selected" @click="openTag">
              <svg class="h-4 w-4" viewBox="0 0 24 24"><path fill="currentColor" d="M16,17H5V7H16L19.55,12M17.63,5.84C17.27,5.33 16.67,5 16,5H5A2,2 0 0,0 3,7V17A2,2 0 0,0 5,19H16C16.67,19 17.27,18.66 17.63,18.15L22,12L17.63,5.84Z"></path></svg>
            </button>
            <button type="button" class="app-toolbar-btn" aria-label="Create household" @click="openHousehold">
              <svg class="h-4 w-4" viewBox="0 0 24 24"><path fill="currentColor" d="M12 5.69L17 10.19V18H15V12H9V18H7V10.19L12 5.69M12 3L2 12H5V20H11V14H13V20H19V12H22"></path></svg>
            </button>
          </div>
        </div>
        <LoadingIndicator v-if="isLoadingPeople" label="Loading people…" />
        <div v-else-if="loadFailed" class="app-empty-state" role="alert">
          Couldn't retrieve people. <button type="button" class="app-link-btn" @click="loadPeople(page, perPage)">Try again</button>
        </div>
        <div v-else-if="people.length === 0 && !hasDirectoryFilters" class="app-empty-state">
          <img class="h-24 w-auto opacity-80" src="@/assets/no-list-found.svg" alt="">
          <div>
            <p class="font-medium text-gray-800">No people yet</p>
            <p class="mt-1 text-sm text-gray-500">Add the first person in your church directory.</p>
          </div>
        </div>
        <p v-else-if="people.length === 0" class="px-4 py-8 text-center text-sm text-gray-500 sm:px-6">No people match these filters.</p>
        <div v-else-if="!showDesktopTable" class="people-results-compact">
          <label class="flex min-h-11 items-center gap-2.5 border-b border-gray-100 px-4 text-sm text-gray-600">
            <input type="checkbox" class="size-4 shrink-0 accent-sky-600"
              :checked="allOnPageSelected" @change="togglePage(($event.target as HTMLInputElement).checked)">
            Select all on this page
          </label>
          <ul role="list" aria-label="People" class="divide-y divide-gray-100">
            <li v-for="person in people" :key="person.id" class="flex items-start px-3 py-2">
              <label class="flex size-11 shrink-0 cursor-pointer items-center justify-center">
                <span class="sr-only">Select {{ person.displayName }}</span>
                <input type="checkbox" class="size-4 accent-sky-600"
                  :checked="selectedIds.includes(person.id)" @change="togglePerson(person.id, ($event.target as HTMLInputElement).checked)">
              </label>
              <router-link
                :to="{ name: 'person', params: { id: person.id } }"
                class="flex min-w-0 flex-1 items-start gap-2.5 rounded-md py-2 pr-1 no-underline hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-sky-600"
              >
                <PersonAvatar :person="person" />
                <div class="min-w-0 flex-1">
                  <span class="block wrap-anywhere text-sm font-semibold leading-5 text-gray-900">{{ person.displayName }}</span>
                  <p v-if="person.preferredName && person.preferredName !== person.firstName" class="wrap-anywhere text-xs text-gray-500">
                    {{ person.firstName }}
                  </p>
                  <p v-if="person.email || person.mobileNumber || person.lifecycleStatus" class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-600">
                    <span v-if="person.lifecycleStatus" class="rounded-full bg-gray-100 px-2 py-0.5 font-medium text-gray-700">{{ displayStatus(person.lifecycleStatus) }}</span>
                    <span v-if="person.email" class="min-w-0 wrap-anywhere">{{ person.email }}</span>
                    <span v-if="person.mobileNumber">{{ person.mobileNumber }}</span>
                  </p>
                </div>
                <svg aria-hidden="true" class="mt-0.5 size-4 shrink-0 text-gray-400" viewBox="0 0 20 20" fill="none">
                  <path d="m8 5 5 5-5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </router-link>
            </li>
          </ul>
        </div>
        <div v-else class="app-table-wrap">
          <table class="app-data-table table-fixed [&_td]:overflow-hidden [&_th]:overflow-hidden [&_td]:px-2.5 [&_th]:px-2.5 sm:[&_td]:px-2.5 sm:[&_th]:px-2.5">
            <colgroup>
              <col class="w-12">
              <col v-for="column in activeColumns" :key="column.key" :class="column.key === 'firstName' ? 'w-[17%]' : ''">
              <col class="w-12">
            </colgroup>
            <thead>
              <tr>
                <th>
                  <div class="flex items-center justify-center">
                    <input class="form-check-input appearance-none w-4 h-4 bg-white checked:bg-sky-600 rounded border border-gray-300 hover:border-sky-500 transition-all align-top bg-no-repeat bg-center bg-contain checked:bg-check" type="checkbox" :checked="allOnPageSelected" aria-label="Select all" @change="togglePage(($event.target as HTMLInputElement).checked)">
                  </div>
                </th>
                <th v-for="column in activeColumns" :key="column.key">{{ column.label }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr class="group" v-for="person in people" :key="person.id">
                <td class="w-12">
                  <div class="flex items-center justify-center">
                    <input class="form-check-input appearance-none w-4 h-4 bg-white checked:bg-sky-600 rounded border border-gray-300 hover:border-sky-500 transition-all align-top bg-no-repeat bg-center bg-contain checked:bg-check" type="checkbox" :checked="selectedIds.includes(person.id)" :aria-label="`Select ${person.displayName}`" @change="togglePerson(person.id, ($event.target as HTMLInputElement).checked)">
                  </div>
                </td>
                <td v-for="column in activeColumns" :key="column.key" class="truncate leading-none text-gray-600"
                  :title="columnText(person, column.key)">
                  <UserProfilePopup v-if="column.key === 'firstName'"
                      :person="person"
                      :includeName="true">
                    <template v-slot:default>
                      <span class="flex items-center gap-2.5 leading-none">
                        <PersonAvatar :person="person" />
                        <span class="min-w-0">
                          <span class="block truncate text-sm font-medium leading-none text-gray-900">{{ person.preferredName || person.firstName }}</span>
                          <span v-if="person.preferredName && person.preferredName !== person.firstName" class="mt-0.5 block truncate text-xs leading-none text-gray-400">{{ person.firstName }}</span>
                        </span>
                      </span>
                    </template>
                  </UserProfilePopup>
                  <span v-else-if="column.key === 'lifecycleStatus' && person.lifecycleStatus"
                    class="block max-w-full truncate rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">{{ columnText(person, column.key) }}</span>
                  <template v-else>{{ columnText(person, column.key) }}</template>
                </td>
                <td class="w-12 text-right">
                  <router-link class="invisible text-xs font-medium text-sky-700 no-underline group-hover:visible" :to="{ name: 'person', params: { id: person.id } }">Edit</router-link>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Paginator v-if="!isLoadingPeople && !loadFailed && totalPages > 1" :page="page" :total-pages="totalPages" :items-per-page="perPage" :load-page="loadPeople"/>
      </div>
    </div>
  </div>
  <Dialog :show="isOpenAddPersonDialog" title="Add Person" :is-form="true" :initial-focus="initialFocusRef" @close="toggleAddPersonDialog(false)" @submit="createPerson">
    <template #default>
      <div class="mb-4">
        <Label for-id="first_name">First name</Label>
        <Input class="w-full" id="first_name" type="text" v-model="newPerson.firstName" ref="initialFocusRef"></Input>
      </div>
      <div class="mb-4">
        <Label for-id="last_name">Last name</Label>
        <Input class="w-full" id="last_name" type="text" v-model="newPerson.lastName"></Input>
      </div>
      <div class="mb-4">
        <Label for-id="email">Email</Label>
        <Input class="w-full" id="email" type="email" v-model="newPerson.email"></Input>
      </div>
      <div class="mb-4">
        <Label for-id="phone_number">Phone number</Label>
        <Input class="w-full" id="phone_number" type="text" v-model="newPerson.mobileNumber"></Input>
      </div>
    </template>
    <template #controls>
      <div class="flex items-center">
        <div class="grow">
          <Button stealth @click="toggleAddPersonDialog(false)">Cancel</Button>
        </div>
        <Button type="submit" :show-loader="isCreatingPerson">Create</Button>
      </div>
    </template>
  </Dialog>
  <PeopleMergeDialog :show="showMerge" :people="mergeCandidates" @close="closeMerge" @merged="onMerged" />
  <Dialog :show="showTag" title="Add a category" :is-form="true" @close="showTag = false" @submit="applyTag">
    <label class="block text-sm">
      <span class="app-label">Category</span>
      <select v-model="tagCategoryId" class="app-field">
        <option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option>
      </select>
    </label>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="showTag = false">Cancel</Button></div>
        <Button type="submit" :show-loader="working">Add</Button>
      </div>
    </template>
  </Dialog>
  <Dialog :show="showHousehold" title="Create household" :is-form="true" @close="showHousehold = false" @submit="createHousehold">
    <div class="space-y-3">
      <label class="block text-sm"><span class="app-label">Name</span><input v-model="householdName" class="app-field" /></label>
      <label class="block text-sm">
        <span class="app-label">Leader</span>
        <select v-model="householdLeaderId" class="app-field">
          <option v-for="person in selectedPeople" :key="person.id" :value="person.id">{{ person.firstName }} {{ person.lastName }}</option>
        </select>
      </label>
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="showHousehold = false">Cancel</Button></div>
        <Button type="submit" :show-loader="working">Create</Button>
      </div>
    </template>
  </Dialog>
</template>
