<script setup lang="ts">
import { language, tr } from '@/i18n'
import LoadingIndicator from '@/components/Widgets/LoadingIndicator.vue'
import type { AxiosInstance } from 'axios'
import dayjs from 'dayjs'
import { ref, reactive, inject, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useRepo } from 'pinia-orm'
import PersonAvatar from '@/components/people/PersonAvatar.vue'
import PeopleDirectoryControls from '@/components/people/PeopleDirectoryControls.vue'
import PeopleMergeDialog from '@/components/people/PeopleMergeDialog.vue'
import CategoryDialog from '@/components/people/CategoryDialog.vue'
import { accessIdentity, hasPermission } from '@/accessSession'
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
const categoryTargets = ref<number[] | null>(null)
const showMerge = ref(false)
const mergeCandidates = ref<{ id: number; firstName: string; lastName: string; preferredName: string | null }[]>([])
const showHousehold = ref(false)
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

const displayStatus = (value: string) => tr(value.replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase()))

const compactDate = (value?: string | null) => (value ? dayjs(value).locale(language.value).format("D MMM YYYY") : '')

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
  actionError.value = tr('Select at least one person.')
  return false
}

const archiveSelected = async () => {
  if (!requireSelection() || !confirm(`Archive ${selectedIds.value.length} ${selectedIds.value.length === 1 ? 'person' : 'people'}?`)) return
  working.value = true
  try {
    await Promise.all(selectedIds.value.map((id) => axios.post(`/people/${id}/archive`)))
    selectedIds.value = []
    actionNotice.value = tr('Archived.')
    loadPeople(page.value, perPage.value)
  } catch {
    actionError.value = tr('Couldn\'t archive the selected people.')
  } finally {
    working.value = false
  }
}

function categorySaved(message: string) {
  if (categoryTargets.value?.length) {
    selectedIds.value = []
    loadPeople(page.value, perPage.value)
  }
  categoryTargets.value = null
  actionNotice.value = message
}
function categoryPartial(remaining: number[]) {
  categoryTargets.value = remaining
  selectedIds.value = [...remaining]
  loadPeople(page.value, perPage.value)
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
    actionError.value = tr('Couldn\'t create that household.')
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
      <h1 class="grow min-w-0">{{ tr('All People') }} <span v-if="!isLoadingPeople && !loadFailed" class="directory-total">{{ total }}</span></h1>
      <button type="button" class="app-action-secondary" @click="categoryTargets = []">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
          <path d="M3 4h10l8 8-9 9-9-9z" stroke-linejoin="round"/><circle cx="8" cy="9" r="1.4"/>
        </svg>{{ tr('Categories') }}
      </button>
      <router-link v-if="accessIdentity?.superadmin" :to="{ name: 'people-settings' }" class="app-action-secondary">{{ tr('Custom fields') }}</router-link>
      <Button class="add-person" v-if="hasPermission('people.create')" @click="toggleAddPersonDialog(true)">
        <svg class="mr-2" style="width:16px;height:16px" viewBox="0 0 24 24">
          <path fill="currentColor" d="M15,4A4,4 0 0,0 11,8A4,4 0 0,0 15,12A4,4 0 0,0 19,8A4,4 0 0,0 15,4M15,5.9C16.16,5.9 17.1,6.84 17.1,8C17.1,9.16 16.16,10.1 15,10.1A2.1,2.1 0 0,1 12.9,8A2.1,2.1 0 0,1 15,5.9M4,7V10H1V12H4V15H6V12H9V10H6V7H4M15,13C12.33,13 7,14.33 7,17V20H23V17C23,14.33 17.67,13 15,13M15,14.9C17.97,14.9 21.1,16.36 21.1,17V18.1H8.9V17C8.9,16.36 12,14.9 15,14.9Z"></path>
        </svg>{{ tr('Add person') }}
      </Button>
    </div>
    <div class="app-page-section">
      <div ref="resultsPanel" class="app-panel">
        <PeopleDirectoryControls v-model:settings="directorySettings" @notice="actionNotice = $event" @error="actionError = $event" />
        <div v-if="selectedIds.length" class="bulk-actions" role="group" :aria-label="tr('Selected people')">
          <strong aria-live="polite">{{ selectedIds.length }} {{ tr('selected') }}</strong>
          <button v-if="hasPermission('people.edit')" type="button" :disabled="working" @click="categoryTargets = [...selectedIds]">{{ tr('Assign category') }}</button>
          <button v-if="hasPermission('households.create')" type="button" :disabled="working" @click="openHousehold">{{ tr('Create household') }}</button>
          <button v-if="mayMerge" type="button" :aria-label="tr('Review duplicate profiles')" :disabled="working || !canMergeSelected"
            :title="canMergeSelected ? tr('Review duplicate profiles') : tr('Select exactly two profiles on this page')" @click="openMerge">{{ tr('Review duplicates') }}</button>
          <button v-if="hasPermission('people.delete')" type="button" class="archive" :disabled="working" @click="archiveSelected">{{ tr('Archive selected') }}</button>
          <button type="button" class="clear" :disabled="working" @click="selectedIds = []">{{ tr('Clear selection') }}</button>
        </div>
        <LoadingIndicator v-if="isLoadingPeople" :label="tr('Loading people…')" />
        <div v-else-if="loadFailed" class="app-empty-state" role="alert">
          {{ tr('Couldn\'t retrieve people.') }} <button type="button" class="app-link-btn" @click="loadPeople(page, perPage)">{{ tr('Try again') }}</button>
        </div>
        <div v-else-if="people.length === 0 && !hasDirectoryFilters" class="app-empty-state">
          <img class="h-24 w-auto opacity-80" src="@/assets/no-list-found.svg" alt="">
          <div>
            <p class="font-medium text-gray-800">{{ tr('No people yet') }}</p>
            <p class="mt-1 text-sm text-gray-500">{{ tr('Add the first person in your church directory.') }}</p>
          </div>
        </div>
        <p v-else-if="people.length === 0" class="px-4 py-8 text-center text-sm text-gray-500 sm:px-6">{{ tr('No people match these filters.') }}</p>
        <div v-else-if="!showDesktopTable" class="people-results-compact">
          <label class="flex min-h-11 items-center gap-2.5 border-b border-gray-100 px-4 text-sm text-gray-600">
            <input type="checkbox" class="size-4 shrink-0 accent-sky-600"
              :indeterminate="!allOnPageSelected && selectedPeople.length > 0" :checked="allOnPageSelected" @change="togglePage(($event.target as HTMLInputElement).checked)">
            {{ tr('Select all on this page') }}
          </label>
          <ul role="list" :aria-label="tr('People')" class="divide-y divide-gray-100">
            <li v-for="person in people" :key="person.id" :class="{ chosen: selectedIds.includes(person.id) }" class="flex items-start px-3 py-2">
              <label class="flex size-11 shrink-0 cursor-pointer items-center justify-center">
                <span class="sr-only">{{ tr('Select') }} {{ person.displayName }}</span>
                <input type="checkbox" class="size-4 accent-sky-600"
                  :checked="selectedIds.includes(person.id)" @change="togglePerson(person.id, ($event.target as HTMLInputElement).checked)">
              </label>
              <router-link
                :to="{ name: 'person', params: { id: person.id } }"
                class="flex min-w-0 flex-1 items-start gap-2.5 rounded-md py-2 pr-1 no-underline hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-sky-600"
              >
                <PersonAvatar :person="person" />
                <div class="min-w-0 flex-1">
                  <span class="flex flex-wrap items-center gap-1.5 text-sm font-semibold leading-5 text-gray-900">
                    <span class="wrap-anywhere">{{ person.displayName }}</span>
                    <span v-if="person.lifecycleStatus" class="person-status" :data-status="person.lifecycleStatus">{{ displayStatus(person.lifecycleStatus) }}</span>
                  </span>
                  <p v-if="person.preferredName && person.preferredName !== person.firstName" class="wrap-anywhere text-xs text-gray-500">
                    {{ person.firstName }}
                  </p>
                  <p v-if="person.email || person.mobileNumber || person.lifecycleStatus" class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-600">
                    <span v-if="person.email" class="min-w-0 wrap-anywhere">{{ person.email }}</span>
                    <span v-if="person.mobileNumber">{{ person.mobileNumber }}</span>
                    <span v-if="directorySettings.columns.includes('categories') && person.categories.length" class="w-full text-sky-800">{{ columnText(person, 'categories') }}</span>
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
                    <input class="size-4 cursor-pointer accent-sky-700" type="checkbox" :indeterminate="!allOnPageSelected && selectedPeople.length > 0" :checked="allOnPageSelected" :aria-label="tr('Select all')" @change="togglePage(($event.target as HTMLInputElement).checked)">
                  </div>
                </th>
                <th v-for="column in activeColumns" :key="column.key">{{ column.label }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr class="group" v-for="person in people" :key="person.id" :class="{ chosen: selectedIds.includes(person.id) }">
                <td class="w-12">
                  <div class="flex items-center justify-center">
                    <input class="size-4 cursor-pointer accent-sky-700" type="checkbox" :checked="selectedIds.includes(person.id)" :aria-label="`Select ${person.displayName}`" @change="togglePerson(person.id, ($event.target as HTMLInputElement).checked)">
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
                    class="person-status" :data-status="person.lifecycleStatus">{{ columnText(person, column.key) }}</span>
                  <span v-else-if="column.key === 'categories' && person.categories.length" class="category-list">
                    <span v-for="c in person.categories" :key="c.id">{{ c.name }}</span>
                  </span>
                  <template v-else>{{ columnText(person, column.key) || '—' }}</template>
                </td>
                <td class="w-12 text-right">
                  <router-link :aria-label="tr('Open ') + person.displayName" class="profile-link" :to="{ name: 'person', params: { id: person.id } }"><svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m8 5 5 5-5 5"/></svg></router-link>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <Paginator v-if="!isLoadingPeople && !loadFailed && totalPages > 1" :page="page" :total-pages="totalPages" :items-per-page="perPage" :load-page="loadPeople"/>
      </div>
    </div>
  </div>
  <Dialog :show="isOpenAddPersonDialog" :title="tr('Add Person')" :is-form="true" :initial-focus="initialFocusRef" @close="toggleAddPersonDialog(false)" @submit="createPerson">
    <template #default>
      <div class="mb-4">
        <Label for-id="first_name">{{ tr('First name') }}</Label>
        <Input class="w-full" id="first_name" type="text" v-model="newPerson.firstName" ref="initialFocusRef"></Input>
      </div>
      <div class="mb-4">
        <Label for-id="last_name">{{ tr('Last name') }}</Label>
        <Input class="w-full" id="last_name" type="text" v-model="newPerson.lastName"></Input>
      </div>
      <div class="mb-4">
        <Label for-id="email">{{ tr('Email') }}</Label>
        <Input class="w-full" id="email" type="email" v-model="newPerson.email"></Input>
      </div>
      <div class="mb-4">
        <Label for-id="phone_number">{{ tr('Phone number') }}</Label>
        <Input class="w-full" id="phone_number" type="text" v-model="newPerson.mobileNumber"></Input>
      </div>
    </template>
    <template #controls>
      <div class="flex items-center">
        <div class="grow">
          <Button stealth @click="toggleAddPersonDialog(false)">{{ tr('Cancel') }}</Button>
        </div>
        <Button type="submit" :show-loader="isCreatingPerson">{{ tr('Create') }}</Button>
      </div>
    </template>
  </Dialog>
  <PeopleMergeDialog :show="showMerge" :people="mergeCandidates" @close="closeMerge" @merged="onMerged" />
  <CategoryDialog v-if="categoryTargets" :ids="categoryTargets" @close="categoryTargets = null"
    @saved="categorySaved" @partial="categoryPartial" />
  <Dialog :show="showHousehold" :title="tr('Create household')" :is-form="true" @close="showHousehold = false" @submit="createHousehold">
    <div class="space-y-3">
      <label class="block text-sm"><span class="app-label">{{ tr('Name') }}</span><input v-model="householdName" class="app-field" /></label>
      <label class="block text-sm">
        <span class="app-label">{{ tr('Leader') }}</span>
        <select v-model="householdLeaderId" class="app-field">
          <option v-for="person in selectedPeople" :key="person.id" :value="person.id">{{ person.firstName }} {{ person.lastName }}</option>
        </select>
      </label>
    </div>
    <template #controls>
      <div class="flex items-center">
        <div class="grow"><Button stealth @click="showHousehold = false">{{ tr('Cancel') }}</Button></div>
        <Button type="submit" :show-loader="working">{{ tr('Create') }}</Button>
      </div>
    </template>
  </Dialog>
</template>

<style scoped>
.directory-total {display:inline-block;vertical-align:middle;padding:3px 10px;background:#e3f3ff;color:#096796;font-size:14px;font-weight:600;letter-spacing:0;line-height:1.45;border-radius:18px}
#people-list .app-panel {container-type:inline-size}
#people-list :deep(.directory-button) {color:#344960;border-radius:8px;gap:5px}
#people-list :deep([role=search] button) {background:#edf7ff;border-color:#d6eaf9;color:#075985}
#people-list :deep([role=search] button:hover) {background:#dcedfa}
.bulk-actions {display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:10px 18px;background:#eff8ff;color:#075985;font-size:13px;border-bottom:1px solid #dbeaf7}
.bulk-actions strong {margin-right:6px}
.bulk-actions button,.profile-link {display:inline-flex;align-items:center;justify-content:center;border-radius:7px;min-height:34px;font-weight:600}
.bulk-actions button {background:white;color:#215471;padding:6px 11px;border:1px solid #cfe2ef}
.bulk-actions .archive {color:#a63530}
.bulk-actions .clear {background:transparent;border-color:transparent;margin-left:auto}
.bulk-actions button:hover:not(:disabled),.profile-link:hover {background:#e2f0fb}
.bulk-actions button:disabled {opacity:.5;cursor:default}
.profile-link {width:30px;color:#557087}
#people-list th {background:#f7f9fc;color:#52657c;font-weight:600;font-size:12px;text-transform:none;letter-spacing:0}
#people-list td {font-size:14px;height:58px;border-color:#edf1f5}
#people-list tr:hover td {background:#f7fbff}
#people-list .chosen td,#people-list li.chosen {background:#edf7ff}
.person-status,.category-list span {display:inline-block;max-width:100%;font-size:12px;font-weight:500;border-radius:6px;padding:3px 8px;background:#eff2f6;color:#52657c;line-height:1.45;overflow:hidden;text-overflow:ellipsis;vertical-align:middle}
.person-status[data-status=member] {background:#def6ed;color:#13634e}
.person-status[data-status=visitor] {background:#f1ebff;color:#68469c}
.person-status[data-status=regular_attender] {background:#e4efff;color:#1d5998}
.category-list {display:flex;flex-wrap:wrap;gap:4px;padding:5px 0}
@container (min-width:1120px) {
  #people-list :deep(.directory-tools) {flex-direction:row;align-items:center;gap:10px}
  #people-list :deep(.directory-tools form) {flex:1}
}
@container (max-width:620px) {
  .bulk-actions {padding:12px;gap:6px}
  .bulk-actions strong {flex:1}
  .bulk-actions .clear {order:-1;margin:0}
  .bulk-actions strong {order:-2}
  .bulk-actions button {min-height:40px;font-size:12px}
  #people-list :deep([aria-label="Directory tools"] button) {flex:1 1 42%;margin-left:0}
  #people-list :deep(.directory-tools form label:first-child) {flex-basis:100%}
  #people-list :deep(.directory-tools form select) {width:100%}
  #people-list :deep(.directory-tools form label:nth-child(2)) {flex:1}
}
@media(max-width:640px) {
  #people-list .app-page-header h1 {order:-2;flex:1 1 162px}
  #people-list .app-page-header .add-person {order:-1}
  #people-list .app-page-header .app-action-secondary {flex:1 1 130px}
  #people-list .app-page-header {display:flex;flex-wrap:wrap}
  #people-list .people-results-compact p span:not(.person-status) {flex-basis:100%}
  #people-list .app-page-header {gap:8px}
}
</style>
