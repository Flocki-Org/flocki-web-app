<script setup lang="ts">
import { formatLocale, tr } from '@/i18n'
import { computed, inject, ref, toRaw, watch } from 'vue'
import type { AxiosInstance } from 'axios'
import { canOpenRoute, hasPermission } from '@/accessSession'
import Dialog from '@/components/Widgets/Dialog.vue'
import {
  DEFAULT_DIRECTORY_COLUMNS, DIRECTORY_COLUMNS, copyDirectorySettings, directoryColumns, directoryQuery,
  downloadPeopleCsv, initialDirectorySettings,
  type DirectoryColumn, type DirectoryFilters, type DirectorySettings, type SavedDirectoryView,
} from './peopleDirectory'

const props = defineProps<{ settings: DirectorySettings; extended?: boolean }>()
const emit = defineEmits<{
  'update:settings': [settings: DirectorySettings]
  notice: [message: string]
  error: [message: string]
}>()
const axios = inject<AxiosInstance>('axios')!
type Option = { id: number; name: string }

const search = ref(props.settings.search)
watch(() => props.settings.search, (value) => { search.value = value })
const editSettings = (patch: Partial<DirectorySettings>) => {
  emit('update:settings', copyDirectorySettings({ ...props.settings, ...patch }))
}
const applySearch = () => editSettings({ search: search.value.trim() })

const showFilters = ref(false)
const categories = ref<Option[]>([])
const groups = ref<Option[]>([])
const departments = ref<Option[]>([])
const households = ref<Option[]>([])
const serviceTypes = ref<Option[]>([])
const customFields = ref<{ id: number; name: string; fieldType: string; options?: { value: string; label?: string | null }[] }[]>([])
const filtersLoading = ref(false)
const optionsError = ref('')
const filtersError = ref('')
const filtersDraft = ref<DirectoryFilters>({})
const canFilterGroups = computed(() => canOpenRoute('groups'))
const canFilterMinistries = computed(() => hasPermission('departments.view'))

async function groupOptions() {
  let page = 1
  const rows: Option[] = []
  while (true) {
    const { data } = await axios.get('/groups', { params: { page, page_size: 100, status: 'active' } })
    const batch: Option[] = data.items ?? []
    rows.push(...batch)
    if (!batch.length || rows.length >= (data.total ?? 0)) return rows
    page += 1
  }
}

async function openFilters() {
  filtersDraft.value = { ...toRaw(props.settings.filters) }
  filtersError.value = ''
  showFilters.value = true
  optionsError.value = ''
  filtersLoading.value = true
  const results = await Promise.allSettled([
    axios.get<Option[]>('/people/categories').then(({ data }) => { categories.value = data }),
    canFilterGroups.value ? groupOptions().then(data => { groups.value = data }) : Promise.resolve(),
    canFilterMinistries.value ? axios.get<Option[]>('/departments').then(({ data }) => { departments.value = data }) : Promise.resolve(),
    props.extended ? axios.get('/households', { params: { page: 1, page_size: 100 } }).then(({ data }) => {
      households.value = (data.items ?? data ?? []).map((item: { id: number; name: string }) => ({ id: item.id, name: item.name }))
    }) : Promise.resolve(),
    props.extended ? axios.get<Option[]>('/service-types').then(({ data }) => { serviceTypes.value = data }).catch(() => { serviceTypes.value = [] }) : Promise.resolve(),
    props.extended ? axios.get('/custom-fields', { params: { entity_type: 'person' } }).then(({ data }) => { customFields.value = data }).catch(() => { customFields.value = [] }) : Promise.resolve(),
  ])
  filtersLoading.value = false
  if (results.some(result => result.status === 'rejected')) {
    optionsError.value = tr('Some filter options could not be loaded. You can still use the other filters.')
  }
}

const optionalNumber = (value: unknown) => value === '' || value == null ? undefined : Number(value)
const selectedCustomField = computed(() => customFields.value.find(field => field.id === Number(filtersDraft.value.customFieldId)))
const customFieldKind = computed(() => selectedCustomField.value?.fieldType ?? '')
const advancedFilterCount = computed(() => Object.keys(directoryQuery({ ...props.settings, search: '', status: '' })).length)
const months = computed(() => Array.from({ length: 12 }, (_, index) =>
  new Intl.DateTimeFormat(formatLocale.value, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, index, 1)))))
function applyFilters() {
  const draft = filtersDraft.value
  const ageMin = optionalNumber(draft.ageMin)
  const ageMax = optionalNumber(draft.ageMax)
  const isValidAge = (age?: number) => age === undefined || Number.isInteger(age) && age >= 0 && age <= 150
  if (!isValidAge(ageMin) || !isValidAge(ageMax) || ageMin != null && ageMax != null && ageMin > ageMax) {
    filtersError.value = tr('Enter ages from 0 to 150, with the minimum no greater than the maximum.')
    return
  }
  editSettings({ filters: {
    phone: draft.phone?.trim() || undefined,
    membershipStatus: draft.membershipStatus?.trim() || undefined,
    categoryId: optionalNumber(draft.categoryId),
    groupId: optionalNumber(draft.groupId),
    departmentId: optionalNumber(draft.departmentId),
    birthdayMonth: optionalNumber(draft.birthdayMonth),
    ageMin, ageMax,
    ...(props.extended ? {
      householdId: optionalNumber(draft.householdId),
      gender: draft.gender?.trim() || undefined,
      maritalStatus: draft.maritalStatus?.trim() || undefined,
      baptismStatus: draft.baptismStatus?.trim() || undefined,
      baptismDateFrom: draft.baptismDateFrom || undefined,
      baptismDateTo: draft.baptismDateTo || undefined,
      memberSinceFrom: draft.memberSinceFrom || undefined,
      memberSinceTo: draft.memberSinceTo || undefined,
      dateFirstAttendedFrom: draft.dateFirstAttendedFrom || undefined,
      dateFirstAttendedTo: draft.dateFirstAttendedTo || undefined,
      registeredDateFrom: draft.registeredDateFrom || undefined,
      registeredDateTo: draft.registeredDateTo || undefined,
      dateJoinedFrom: draft.dateJoinedFrom || undefined,
      dateJoinedTo: draft.dateJoinedTo || undefined,
      volunteerStatus: draft.volunteerStatus?.trim() || undefined,
      serviceTypeId: optionalNumber(draft.serviceTypeId),
      schoolGrade: draft.schoolGrade?.trim() || undefined,
      preferredLanguage: draft.preferredLanguage?.trim() || undefined,
      nationality: draft.nationality?.trim() || undefined,
      customFieldId: optionalNumber(draft.customFieldId),
      customFieldValue: draft.customFieldValue?.trim() || undefined,
      customFieldMin: draft.customFieldMin?.trim() || undefined,
      customFieldMax: draft.customFieldMax?.trim() || undefined,
    } : {}),
  } })
  showFilters.value = false
}

const showColumns = ref(false)
const columnsDraft = ref<DirectoryColumn[]>([])
const openColumns = () => {
  columnsDraft.value = [...props.settings.columns]
  showColumns.value = true
}
const applyColumns = () => {
  if (!columnsDraft.value.length) return
  editSettings({ columns: columnsDraft.value })
  showColumns.value = false
}

const showViews = ref(false)
const savedViews = ref<SavedDirectoryView[]>([])
const viewsLoading = ref(false)
const savingView = ref(false)
const viewsError = ref('')
const viewName = ref('')
const activeView = ref<SavedDirectoryView | null>(null)

async function loadViews() {
  viewsLoading.value = true
  viewsError.value = ''
  try {
    const { data } = await axios.get<SavedDirectoryView[]>('/people/directory/views')
    savedViews.value = data
  } catch {
    viewsError.value = tr('Could not load saved views. Try again.')
  } finally {
    viewsLoading.value = false
  }
}

function openViews() {
  showViews.value = true
  viewName.value = activeView.value?.name ?? ''
  void loadViews()
}

function applyView(view: SavedDirectoryView) {
  activeView.value = view
  search.value = view.settings.search ?? ''
  emit('update:settings', copyDirectorySettings(view.settings))
  showViews.value = false
}

function resetView() {
  activeView.value = null
  viewName.value = ''
  search.value = ''
  emit('update:settings', initialDirectorySettings())
  showViews.value = false
}

function closeViews() {
  if (!savingView.value) showViews.value = false
}

async function saveView(updateExisting: boolean) {
  if (savingView.value) return
  const name = viewName.value.trim()
  if (!name || updateExisting && !activeView.value) return
  savingView.value = true
  viewsError.value = ''
  const payload = { name, settings: copyDirectorySettings(props.settings) }
  try {
    const { data } = updateExisting
      ? await axios.put<SavedDirectoryView>(`/people/directory/views/${activeView.value!.id}`, payload)
      : await axios.post<SavedDirectoryView>('/people/directory/views', payload)
    activeView.value = data
    showViews.value = false
    emit('notice', `Saved “${data.name}”.`)
  } catch (error) {
    const response = (error as { response?: { status?: number; data?: { detail?: unknown } } })?.response
    viewsError.value = response?.status === 409 && typeof response.data?.detail === 'string'
      ? response.data.detail : tr('Could not save this view. Try again.')
  } finally {
    savingView.value = false
  }
}

const deletionPending = ref<SavedDirectoryView | null>(null)
async function deleteView() {
  const view = deletionPending.value
  if (!view || savingView.value) return
  savingView.value = true
  viewsError.value = ''
  try {
    await axios.delete(`/people/directory/views/${view.id}`)
    savedViews.value = savedViews.value.filter(item => item.id !== view.id)
    deletionPending.value = null
    if (activeView.value?.id === view.id) {
      activeView.value = null
      viewName.value = ''
    }
  } catch {
    viewsError.value = tr('Could not delete this view. Try again.')
  } finally {
    savingView.value = false
  }
}

const canExport = computed(() => hasPermission('people.export'))
const exporting = ref(false)
async function exportCsv() {
  if (!canExport.value || exporting.value) return
  exporting.value = true
  try {
    const { data } = await axios.get<Blob>('/people/directory/export', {
      params: { ...directoryQuery(props.settings), columns: directoryColumns(props.settings.columns).map(({ key }) => key).join(',') },
      responseType: 'blob',
    })
    downloadPeopleCsv(data)
  } catch (error) {
    const response = (error as { response?: { status?: number; data?: Blob } })?.response
    const problem = response?.status === 422 && response.data instanceof Blob
      ? await response.data.text().then(raw => JSON.parse(raw) as { detail?: unknown }).catch(() => null)
      : null
    emit('error', response?.status === 403 ? 'You don’t have permission to export people.'
      : typeof problem?.detail === 'string' ? problem.detail : 'Could not export people. Try again.')
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <div :class="$slots.location ? 'map-tools' : 'directory-tools flex min-w-0 flex-col gap-2 border-b border-gray-100 px-4 py-3 sm:px-6'">
    <form class="flex min-w-0 flex-wrap items-center gap-2" role="search" @submit.prevent="applySearch">
      <label class="min-w-0 grow basis-36">
        <span class="sr-only">{{ tr('Search people') }}</span>
        <input v-model="search" type="search" maxlength="180" :placeholder="tr('Search name or email')" class="app-field w-full">
      </label>
      <label>
        <span class="sr-only">{{ tr('Filter by status') }}</span>
        <select :value="settings.status" class="app-field" @change="editSettings({ status: ($event.target as HTMLSelectElement).value })">
          <option value="">{{ tr('All statuses') }}</option>
          <option value="unknown">{{ tr('No status') }}</option>
          <option value="visitor">{{ tr('Visitors') }}</option>
          <option value="regular_attender">{{ tr('Regular attenders') }}</option>
          <option value="member">{{ tr('Members') }}</option>
          <option value="inactive">{{ tr('Inactive') }}</option>
          <option value="archived">{{ tr('Archived') }}</option>
          <option value="deceased">{{ tr('Deceased') }}</option>
        </select>
      </label>
      <button v-if="$slots.location" type="submit" class="directory-button map-search" :aria-label="tr('Search people')" :title="tr('Search people')">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
        </svg>
      </button>
      <slot name="location" />
      <button v-if="!$slots.location" type="submit" class="directory-button">{{ tr('Search') }}</button>
    </form>
    <div class="flex flex-wrap items-center gap-2" :aria-label="tr('Directory tools')">
      <button type="button" class="directory-button" @click="openFilters">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
          <path d="M3 7h3m6 0h9M3 17h9m6 0h3"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>
        </svg>
        {{ tr('Filters') }}<span v-if="advancedFilterCount" class="ml-1 rounded-full bg-sky-100 px-1.5 text-sky-800">{{ advancedFilterCount }}</span>
      </button>
      <button v-if="!extended" type="button" class="directory-button" @click="openColumns">{{ tr('Columns') }}</button>
      <button type="button" class="directory-button" @click="openViews">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
          <path d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5z"/>
        </svg>
        {{ tr('Saved views') }}
      </button>
      <span v-if="activeView" class="min-w-0 break-words text-xs font-medium text-gray-600">{{ activeView.name }}</span>
      <button v-if="canExport && !extended" type="button" class="directory-button sm:ml-auto" :disabled="exporting"
        :title="tr('Download all matching rows using the selected columns')" @click="exportCsv">
        {{ exporting ? tr('Exporting…') : tr('Export CSV') }}
      </button>
    </div>
  </div>

  <Dialog :title="tr('Filter people')" :show="showFilters" size="lg" is-form @close="showFilters = false" @submit="applyFilters">
    <p class="mb-3 text-sm text-gray-600">{{ tr('People must match all the filters you set.') }}</p>
    <p v-if="optionsError" role="status" class="mb-3 text-sm text-amber-800">{{ optionsError }}</p>
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <label><span class="app-label">{{ tr('Phone contains') }}</span><input v-model="filtersDraft.phone" class="app-field w-full" type="tel" maxlength="100"></label>
      <label><span class="app-label">{{ tr('Membership status') }}</span>
        <select v-model="filtersDraft.membershipStatus" class="app-field w-full">
          <option :value="undefined">{{ tr('Any membership status') }}</option>
          <option value="member">{{ tr('Member') }}</option><option value="none">{{ tr('None') }}</option>
          <option value="adherent">{{ tr('Adherent') }}</option><option value="former">{{ tr('Former member') }}</option>
        </select>
      </label>
      <label><span class="app-label">{{ tr('Category') }}</span>
        <select v-model.number="filtersDraft.categoryId" class="app-field w-full" :disabled="filtersLoading">
          <option :value="undefined">{{ tr('Any category') }}</option>
          <option v-if="filtersDraft.categoryId && !categories.some(o => o.id === filtersDraft.categoryId)" :value="filtersDraft.categoryId">{{ tr('Saved category') }}</option>
          <option v-for="item in categories" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select>
      </label>
      <label v-if="canFilterGroups || filtersDraft.groupId"><span class="app-label">{{ tr('Group') }}</span>
        <select v-model.number="filtersDraft.groupId" class="app-field w-full" :disabled="filtersLoading">
          <option :value="undefined">{{ tr('Any group') }}</option>
          <option v-if="filtersDraft.groupId && !groups.some(o => o.id === filtersDraft.groupId)" :value="filtersDraft.groupId">{{ tr('Saved group') }}</option>
          <option v-for="item in groups" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select>
      </label>
      <label v-if="canFilterMinistries || filtersDraft.departmentId"><span class="app-label">{{ tr('Ministry') }}</span>
        <select v-model.number="filtersDraft.departmentId" class="app-field w-full" :disabled="filtersLoading">
          <option :value="undefined">{{ tr('Any ministry') }}</option>
          <option v-if="filtersDraft.departmentId && !departments.some(o => o.id === filtersDraft.departmentId)" :value="filtersDraft.departmentId">{{ tr('Saved ministry') }}</option>
          <option v-for="item in departments" :key="item.id" :value="item.id">{{ item.name }}</option>
        </select>
      </label>
      <label><span class="app-label">{{ tr('Birthday month') }}</span>
        <select v-model.number="filtersDraft.birthdayMonth" class="app-field w-full">
          <option :value="undefined">{{ tr('Any month') }}</option>
          <option v-for="(month, index) in months" :key="month" :value="index + 1">{{ month }}</option>
        </select>
      </label>
      <div class="grid grid-cols-2 gap-3 sm:col-span-2">
        <label><span class="app-label">{{ tr('Minimum age') }}</span><input v-model.number="filtersDraft.ageMin" class="app-field min-w-0 w-full" type="number" min="0" max="150"></label>
        <label><span class="app-label">{{ tr('Maximum age') }}</span><input v-model.number="filtersDraft.ageMax" class="app-field min-w-0 w-full" type="number" min="0" max="150"></label>
      </div>
      <template v-if="extended">
        <label><span class="app-label">{{ tr('Household') }}</span>
          <select v-model.number="filtersDraft.householdId" class="app-field w-full">
            <option :value="undefined">{{ tr('Any household') }}</option>
            <option v-for="item in households" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
        <label><span class="app-label">{{ tr('Gender') }}</span><input v-model="filtersDraft.gender" class="app-field w-full" maxlength="40"></label>
        <label><span class="app-label">{{ tr('Marital status') }}</span><input v-model="filtersDraft.maritalStatus" class="app-field w-full" maxlength="40"></label>
        <label><span class="app-label">{{ tr('Baptism status') }}</span><input v-model="filtersDraft.baptismStatus" class="app-field w-full" maxlength="40"></label>
        <label><span class="app-label">{{ tr('Baptism from') }}</span><input v-model="filtersDraft.baptismDateFrom" class="app-field w-full" type="date"></label>
        <label><span class="app-label">{{ tr('Baptism to') }}</span><input v-model="filtersDraft.baptismDateTo" class="app-field w-full" type="date"></label>
        <label><span class="app-label">{{ tr('Member since from') }}</span><input v-model="filtersDraft.memberSinceFrom" class="app-field w-full" type="date"></label>
        <label><span class="app-label">{{ tr('Member since to') }}</span><input v-model="filtersDraft.memberSinceTo" class="app-field w-full" type="date"></label>
        <label><span class="app-label">{{ tr('First attended from') }}</span><input v-model="filtersDraft.dateFirstAttendedFrom" class="app-field w-full" type="date"></label>
        <label><span class="app-label">{{ tr('First attended to') }}</span><input v-model="filtersDraft.dateFirstAttendedTo" class="app-field w-full" type="date"></label>
        <label><span class="app-label">{{ tr('Registered from') }}</span><input v-model="filtersDraft.registeredDateFrom" class="app-field w-full" type="date"></label>
        <label><span class="app-label">{{ tr('Registered to') }}</span><input v-model="filtersDraft.registeredDateTo" class="app-field w-full" type="date"></label>
        <label><span class="app-label">{{ tr('Joined from') }}</span><input v-model="filtersDraft.dateJoinedFrom" class="app-field w-full" type="date"></label>
        <label><span class="app-label">{{ tr('Joined to') }}</span><input v-model="filtersDraft.dateJoinedTo" class="app-field w-full" type="date"></label>
        <label><span class="app-label">{{ tr('Volunteer status') }}</span>
          <select v-model="filtersDraft.volunteerStatus" class="app-field w-full">
            <option :value="undefined">{{ tr('Any volunteer status') }}</option>
            <option value="volunteer">{{ tr('Volunteer') }}</option>
            <option value="not_volunteering">{{ tr('Not volunteering') }}</option>
          </select>
        </label>
        <label><span class="app-label">{{ tr('Service type') }}</span>
          <select v-model.number="filtersDraft.serviceTypeId" class="app-field w-full">
            <option :value="undefined">{{ tr('Any service type') }}</option>
            <option v-for="item in serviceTypes" :key="item.id" :value="item.id">{{ item.name }}</option>
          </select>
        </label>
        <label><span class="app-label">{{ tr('School grade') }}</span><input v-model="filtersDraft.schoolGrade" class="app-field w-full" maxlength="40"></label>
        <label><span class="app-label">{{ tr('Preferred language') }}</span><input v-model="filtersDraft.preferredLanguage" class="app-field w-full" maxlength="40"></label>
        <label><span class="app-label">{{ tr('Nationality') }}</span><input v-model="filtersDraft.nationality" class="app-field w-full" maxlength="40"></label>
        <label><span class="app-label">{{ tr('Custom field') }}</span>
          <select v-model.number="filtersDraft.customFieldId" class="app-field w-full">
            <option :value="undefined">{{ tr('No custom field') }}</option>
            <option v-for="field in customFields" :key="field.id" :value="field.id">{{ field.name }}</option>
          </select>
        </label>
        <label v-if="filtersDraft.customFieldId && customFieldKind === 'boolean'"><span class="app-label">{{ tr('Custom field value') }}</span>
          <select v-model="filtersDraft.customFieldValue" class="app-field w-full">
            <option :value="undefined">{{ tr('Any') }}</option>
            <option value="true">{{ tr('Yes') }}</option>
            <option value="false">{{ tr('No') }}</option>
          </select>
        </label>
        <label v-if="filtersDraft.customFieldId && (customFieldKind === 'single_select' || customFieldKind === 'multi_select' || selectedCustomField?.options?.length)"><span class="app-label">{{ tr('Custom field value') }}</span>
          <select v-model="filtersDraft.customFieldValue" class="app-field w-full">
            <option :value="undefined">{{ tr('Any') }}</option>
            <option v-for="option in selectedCustomField?.options ?? []" :key="option.value" :value="option.value">{{ option.label || option.value }}</option>
          </select>
        </label>
        <label v-if="filtersDraft.customFieldId && customFieldKind === 'date'"><span class="app-label">{{ tr('Custom field from') }}</span>
          <input v-model="filtersDraft.customFieldMin" class="app-field w-full" type="date">
        </label>
        <label v-if="filtersDraft.customFieldId && customFieldKind === 'date'"><span class="app-label">{{ tr('Custom field to') }}</span>
          <input v-model="filtersDraft.customFieldMax" class="app-field w-full" type="date">
        </label>
        <label v-if="filtersDraft.customFieldId && (customFieldKind === 'number' || customFieldKind === 'decimal' || customFieldKind === 'integer')"><span class="app-label">{{ tr('Custom field minimum') }}</span>
          <input v-model="filtersDraft.customFieldMin" class="app-field w-full" type="number">
        </label>
        <label v-if="filtersDraft.customFieldId && (customFieldKind === 'number' || customFieldKind === 'decimal' || customFieldKind === 'integer')"><span class="app-label">{{ tr('Custom field maximum') }}</span>
          <input v-model="filtersDraft.customFieldMax" class="app-field w-full" type="number">
        </label>
        <label v-if="filtersDraft.customFieldId && !['boolean', 'single_select', 'multi_select', 'date', 'number', 'decimal'].includes(customFieldKind) && !selectedCustomField?.options?.length"><span class="app-label">{{ tr('Custom field value') }}</span>
          <input v-model="filtersDraft.customFieldValue" class="app-field w-full">
        </label>
      </template>
    </div>
    <p v-if="filtersError" role="alert" class="mt-3 text-sm text-red-700">{{ filtersError }}</p>
    <template #controls>
      <div class="flex flex-wrap justify-between gap-2">
        <button type="button" class="directory-button" @click="filtersDraft = {}; applyFilters()">{{ tr('Clear filters') }}</button>
        <button type="submit" class="directory-button border-sky-600 text-sky-800">{{ tr('Apply filters') }}</button>
      </div>
    </template>
  </Dialog>

  <Dialog :title="tr('Directory columns')" :show="showColumns" is-form @close="showColumns = false" @submit="applyColumns">
    <p class="mb-3 text-sm text-gray-600">{{ tr('Choose what appears in the desktop table and CSV. The compact phone list stays unchanged.') }}</p>
    <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <label v-for="column in DIRECTORY_COLUMNS" :key="column.key" class="flex min-h-8 items-center gap-2 text-sm">
        <input v-model="columnsDraft" class="size-4 accent-sky-600" type="checkbox" :value="column.key"> {{ column.label }}
      </label>
    </div>
    <p v-if="!columnsDraft.length" class="mt-2 text-sm text-amber-800">{{ tr('Choose at least one column.') }}</p>
    <template #controls>
      <div class="flex justify-between gap-2">
        <button type="button" class="directory-button" @click="columnsDraft = [...DEFAULT_DIRECTORY_COLUMNS]">{{ tr('Reset columns') }}</button>
        <button type="submit" class="directory-button border-sky-600 text-sky-800" :disabled="!columnsDraft.length">{{ tr('Apply columns') }}</button>
      </div>
    </template>
  </Dialog>

  <Dialog :title="tr('Saved views')" :show="showViews" @close="closeViews">
    <p class="mb-3 text-sm text-gray-600">{{ tr('Save your current filters and columns to reuse on any signed-in device. These views are private to your account.') }}</p>
    <p v-if="viewsLoading" role="status" class="mb-3 text-sm">{{ tr('Loading views…') }}</p>
    <p v-if="viewsError" role="alert" class="mb-3 text-sm text-red-700">{{ viewsError }}
      <button class="app-link-btn" type="button" :disabled="savingView || viewsLoading" @click="loadViews">{{ tr('Reload views') }}</button>
    </p>
    <p v-if="!viewsLoading && !viewsError && !savedViews.length" class="mb-3 text-sm text-gray-500">{{ tr('No saved views yet.') }}</p>
    <ul v-if="savedViews.length" class="mb-4 divide-y divide-gray-100 rounded-lg border border-gray-200">
      <li v-for="view in savedViews" :key="view.id" class="flex min-w-0 flex-wrap items-center justify-between gap-2 p-2">
        <button type="button" class="min-w-0 grow text-left text-sm font-medium break-words text-sky-800" :disabled="savingView" @click="applyView(view)">{{ view.name }}</button>
        <template v-if="deletionPending?.id === view.id">
          <button type="button" class="directory-button text-red-700" :disabled="savingView" @click="deleteView">{{ tr('Confirm delete') }}</button>
          <button type="button" class="directory-button" :disabled="savingView" @click="deletionPending = null">{{ tr('Cancel') }}</button>
        </template>
        <button v-else type="button" class="directory-button" :disabled="savingView" :aria-label="`Delete ${view.name}`" @click="deletionPending = view">{{ tr('Delete') }}</button>
      </li>
    </ul>
    <form class="space-y-3" @submit.prevent="saveView(false)">
      <label><span class="app-label">{{ tr('View name') }}</span><input v-model="viewName" class="app-field w-full" maxlength="80" :placeholder="tr('e.g. Recent visitors')"></label>
      <div class="flex flex-wrap gap-2">
        <button type="submit" class="directory-button text-sky-800" :disabled="!viewName.trim() || savingView">{{ tr('Save as new view') }}</button>
        <button v-if="activeView" type="button" class="directory-button" :disabled="!viewName.trim() || savingView" @click="saveView(true)">{{ tr('Update current view') }}</button>
      </div>
    </form>
    <template #controls><button type="button" class="directory-button" :disabled="savingView" @click="resetView">{{ tr('Reset to default view') }}</button></template>
  </Dialog>
</template>

<style scoped>
.directory-tools { container-type: inline-size; }
@container (max-width: 480px) {
  .directory-tools form { display: grid; grid-template-columns: minmax(0,1fr) auto; }
  .directory-tools form label:first-child { grid-column: 1 / -1; }
  .directory-tools form > * { min-width: 0; }
}
@media (pointer: coarse) {
  .directory-tools .directory-button { min-height: 44px; }
}
.directory-button {
  display: inline-flex;
  min-height: 2.375rem;
  min-width: 0;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: #e2e8f0;
  border-radius: .5rem;
  padding: .25rem .625rem;
  font-size: .8125rem;
  font-weight: 600;
}
.directory-button:hover:not(:disabled) {
  background: #f8fafc;
  border-color: #94a3b8;
}
.directory-button:disabled {
  cursor: not-allowed;
  opacity: .5;
}
.map-tools {
  display:flex; align-items:center; gap:10px; padding:12px;
  border:1px solid #dbe4ed; border-radius:14px; background:white; color:#18354a;
}
.map-tools form { display:grid; flex:1; grid-template-columns:minmax(0,1fr) 42px 161px 164px; gap:8px }
.map-tools :deep(label) { min-width:0 }
.map-tools :deep(.app-field), .map-tools .directory-button {
  height:42px; border-radius:9px; border-color:#d5dfe7; color:inherit; gap:7px;
}
.map-tools :deep(.app-field:focus) { outline:2px solid #036e91; outline-offset:-2px }
.map-tools .map-search { grid-area:1/2; background:#036e91; color:white; border:0; cursor:pointer }
.map-tools .map-search:hover { background:#025775 }
.map-tools > div { max-width:240px }
@container (max-width:820px) {
  .map-tools { display:grid; gap:8px }
  .map-tools > div { max-width:none }
  .map-tools > div button { flex:1 }
}
@container (max-width:570px) {
  .map-tools form { grid-template-columns:repeat(2,minmax(0,1fr)) }
  .map-tools form label:first-child { grid-area:1/1/2/3; margin-right:50px }
  .map-tools .map-search { width:42px; justify-self:end }
  .map-tools :deep(select) { padding-inline:6px; font-size:13px }
  .map-tools { padding:10px }
}
</style>
