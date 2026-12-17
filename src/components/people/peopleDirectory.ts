export const DIRECTORY_COLUMNS = [
  { key: 'firstName', label: 'First name' },
  { key: 'lastName', label: 'Last name' },
  { key: 'preferredName', label: 'Preferred name' },
  { key: 'lifecycleStatus', label: 'Status' },
  { key: 'membershipStatus', label: 'Membership' },
  { key: 'email', label: 'Email' },
  { key: 'mobileNumber', label: 'Phone' },
  { key: 'registeredDate', label: 'Created' },
  { key: 'categories', label: 'Categories' },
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
  ageMin?: number
  ageMax?: number
  birthdayMonth?: number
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
  departmentId: 'department_id', ageMin: 'age_min', ageMax: 'age_max', birthdayMonth: 'birthday_month',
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
