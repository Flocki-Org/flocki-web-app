import { tr } from '@/i18n'
export const DIRECTORY_COLUMNS = [
  { key: 'firstName', get label() { return tr('First name') } },
  { key: 'lastName', get label() { return tr('Last name') } },
  { key: 'preferredName', get label() { return tr('Preferred name') } },
  { key: 'lifecycleStatus', get label() { return tr('Status') } },
  { key: 'membershipStatus', get label() { return tr('Membership') } },
  { key: 'email', get label() { return tr('Email') } },
  { key: 'mobileNumber', get label() { return tr('Phone') } },
  { key: 'registeredDate', get label() { return tr('Created') } },
  { key: 'categories', get label() { return tr('Categories') } },
] as const

export type DirectoryColumn = typeof DIRECTORY_COLUMNS[number]['key']
export const DEFAULT_DIRECTORY_COLUMNS: DirectoryColumn[] = [
  'firstName', 'lastName', 'lifecycleStatus', 'email', 'mobileNumber', 'registeredDate',
]

export interface DirectoryFilters {
  phone?: string
  membershipStatus?: string
  categoryId?: number
  groupId?: number
  departmentId?: number
  householdId?: number
  ageMin?: number
  ageMax?: number
  birthdayMonth?: number
  gender?: string
  maritalStatus?: string
  baptismStatus?: string
  baptismDateFrom?: string
  baptismDateTo?: string
  memberSinceFrom?: string
  memberSinceTo?: string
  dateFirstAttendedFrom?: string
  dateFirstAttendedTo?: string
  registeredDateFrom?: string
  registeredDateTo?: string
  dateJoinedFrom?: string
  dateJoinedTo?: string
  volunteerStatus?: string
  serviceTypeId?: number
  schoolGrade?: string
  preferredLanguage?: string
  nationality?: string
  customFieldId?: number
  customFieldValue?: string
  customFieldMin?: string
  customFieldMax?: string
}

export type DirectorySettings = {
  search: string
  status: string
  filters: DirectoryFilters
  columns: DirectoryColumn[]
}

export type SavedDirectoryView = { id: number; name: string; settings: DirectorySettings }

export const initialDirectorySettings = (): DirectorySettings => ({
  search: '', status: '', filters: {}, columns: [...DEFAULT_DIRECTORY_COLUMNS],
})

const filterKeys = {
  phone: 'phone', membershipStatus: 'membership_status', categoryId: 'category_id', groupId: 'group_id',
  departmentId: 'department_id', householdId: 'household_id', ageMin: 'age_min', ageMax: 'age_max',
  birthdayMonth: 'birthday_month', gender: 'gender', maritalStatus: 'marital_status',
  baptismStatus: 'baptism_status', baptismDateFrom: 'baptism_date_from', baptismDateTo: 'baptism_date_to',
  memberSinceFrom: 'member_since_from', memberSinceTo: 'member_since_to',
  dateFirstAttendedFrom: 'date_first_attended_from', dateFirstAttendedTo: 'date_first_attended_to',
  registeredDateFrom: 'registered_date_from', registeredDateTo: 'registered_date_to',
  dateJoinedFrom: 'date_joined_from', dateJoinedTo: 'date_joined_to',
  volunteerStatus: 'volunteer_status', serviceTypeId: 'service_type_id', schoolGrade: 'school_grade',
  preferredLanguage: 'preferred_language', nationality: 'nationality',
  customFieldId: 'custom_field_id', customFieldValue: 'custom_field_value',
  customFieldMin: 'custom_field_min', customFieldMax: 'custom_field_max',
} as const

export function directoryQuery(settings: DirectorySettings) {
  const params: Record<string, string | number> = {}
  const term = settings.search.trim()
  if (term) params[term.includes('@') ? 'email' : 'full_name'] = term
  if (settings.status === 'archived') params.archived = 'true'
  else if (settings.status) params.lifecycle_status = settings.status
  for (const key of Object.keys(filterKeys) as (keyof DirectoryFilters)[]) {
    const value = settings.filters[key]
    const clean = typeof value === 'string' ? value.trim() : value
    if (clean != null && clean !== '') params[filterKeys[key]] = clean
  }
  return params
}

export function directoryColumns(columns: readonly DirectoryColumn[]) {
  return DIRECTORY_COLUMNS.filter(({ key }) => columns.includes(key))
}

export function copyDirectorySettings(settings: DirectorySettings): DirectorySettings {
  const { search, status, filters, columns } = settings
  return { search: search ?? '', status: status ?? '', filters: { ...filters },
    columns: directoryColumns(columns ?? DEFAULT_DIRECTORY_COLUMNS).map(({ key }) => key) }
}

export function downloadPeopleCsv(blob: Blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'people.csv'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
