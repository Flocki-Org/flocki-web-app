import { tr } from '@/i18n'
export const fieldKinds = [
  ['text', 'Short text'], ['long_text', 'Long text'], ['number', 'Whole number'],
  ['decimal', 'Decimal'], ['date', 'Date'], ['boolean', 'Yes / no'],
  ['single_select', 'Dropdown'], ['multi_select', 'Multiple choices'],
  ['url', 'Website'], ['email', 'Email'], ['phone', 'Phone'],
] as const
export type FieldOption = { id?: number; value: string; label: string; displayOrder: number; active: boolean }
export type Definition = {
  id: number; tabId: number | null; name: string; description?: string | null; fieldType: string
  required: boolean; active: boolean; displayOrder: number; defaultValue?: string | null
  selfService: string; revision: number; options: FieldOption[]
}
export type Answer = Definition & { value: unknown; canEdit: boolean }
export type Section = { id: number | null; name: string; displayOrder: number; fields: Answer[] }
export type FieldProfile = { sections: Section[]; revision: string }
export type Tab = {
  id: number; name: string; displayOrder: number; active: boolean; sensitive: boolean
  readerRoleIds: number[]; editorRoleIds: number[]; revision: number
}
export function emptyField(tabId: number | null): Definition {
  return { id: 0, tabId, name: '', description: '', fieldType: 'text', required: false, active: true,
    displayOrder: 0, selfService: 'hidden', revision: 0, options: [] }
}
export function emptyTab(): Tab {
  return { id: 0, name: '', displayOrder: 0, active: true, sensitive: true, readerRoleIds: [], editorRoleIds: [], revision: 0 }
}
export function formatAnswer(field: Answer) {
  const label = (value: unknown) => field.options.find(option => option.value === value)?.label || String(value)
  if (Array.isArray(field.value)) return field.value.length ? field.value.map(label).join(', ') : 'Not answered'
  if (field.value === true) return 'Yes'
  if (field.value === false) return 'No'
  return field.value === null || field.value === undefined || field.value === '' ? 'Not answered' : label(field.value)
}
export function errorMessage(error: unknown) {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : tr('Something went wrong. Please try again.')
}
