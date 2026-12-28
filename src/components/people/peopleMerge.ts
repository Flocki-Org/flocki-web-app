import { language } from '@/i18n'
import dayjs from 'dayjs'
import { getFullImageUrl } from '@/imageUtils'

export type Side = 'survivor' | 'archived'

export type MergeCandidate = {
  id: number
  firstName?: string | null
  lastName?: string | null
  preferredName?: string | null
}

export type FieldRow = {
  key: string
  label: string
  survivor: unknown
  archived: unknown
  conflict: boolean
  value: unknown
}

export type MergeEmail = {
  id: number
  email: string
  label: string | null
  isPrimary: boolean
  side: Side | null
}

export type MergePhone = {
  id: number
  number: string
  phoneType: string | null
  isPrimary: boolean
  side: Side | null
}

export type MergeAddress = {
  id: number
  isPrimary: boolean
  side: Side | null
  summary: string
}

export type MergePhoto = {
  id: number
  imageId: number | null
  url: string
  side: Side | null
}

export type MergeSocialLink = {
  key: string
  type: string
  survivorId: number | null
  archivedId: number | null
  survivorUrl: string
  archivedUrl: string
  conflict: boolean
}

export type NamedItem = { id: number | null; name: string }

export type MergePreview = {
  token: string
  survivorId: number
  archivedId: number
  fields: FieldRow[]
  customFields: FieldRow[]
  emails: MergeEmail[]
  phones: MergePhone[]
  addresses: MergeAddress[]
  photos: MergePhoto[]
  socialLinks: MergeSocialLink[]
  categories: NamedItem[]
  serviceTypes: NamedItem[]
  choicesRequired: string[]
  effects: { label: string; move: number; leaveOnArchived: number }[]
  blockers: string[]
}

export type MergeChoices = {
  fields: Record<string, Side>
  customFields: Record<string, Side>
  socialLinks: Record<string, number>
  photoIds: number[]
  primaryEmailId: number | null
  primaryPhoneId: number | null
  primaryAddressId: number | null
}

const DATE_FIELDS = new Set([
  'date_of_birth', 'marriage_date', 'member_since', 'registered_date', 'date_first_attended',
  'baptism_date', 'confirmation_date', 'date_joined', 'date_membership_ended',
  'dateOfBirth', 'marriageDate', 'memberSince', 'registeredDate', 'dateFirstAttended',
  'baptismDate', 'confirmationDate', 'dateJoined', 'dateMembershipEnded',
])

export function personName(person: { preferredName?: string | null; firstName?: string | null; lastName?: string | null }) {
  return [person.preferredName || person.firstName, person.lastName].filter(Boolean).join(' ') || 'Unnamed profile'
}

export function fieldLabel(field: string) {
  const words = field.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase()
}

export function isBlank(value: unknown) {
  if (value == null) return true
  if (typeof value === 'string') return !value.trim()
  if (Array.isArray(value)) return value.length === 0
  return false
}

export function formatMergeValue(value: unknown, field?: string) {
  if (isBlank(value)) return ''
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (Array.isArray(value)) return value.map((item) => formatMergeValue(item)).filter(Boolean).join(', ')
  if (field && DATE_FIELDS.has(field) && typeof value === 'string' && dayjs(value).isValid()) {
    return dayjs(value).locale(language.value).format('D MMM YYYY')
  }
  if (typeof value === 'string' && /_/.test(value) && value === value.toLowerCase()) {
    return value.replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase())
  }
  return String(value)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function asList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value)
  return null
}

function str(value: unknown): string | null {
  return typeof value === 'string' ? value : value == null ? null : String(value)
}

function sideOf(value: unknown): Side | null {
  return value === 'survivor' || value === 'archived' ? value : null
}

function sameValue(left: unknown, right: unknown) {
  if (isBlank(left) && isBlank(right)) return true
  if (typeof left === 'string' && typeof right === 'string') return left.trim() === right.trim()
  return JSON.stringify(left) === JSON.stringify(right)
}

function addressSummary(row: Record<string, unknown>) {
  const nested = asRecord(row.address) || row
  return [
    nested.building, nested.unit, [nested.streetNumber, nested.street].filter(Boolean).join(' '),
    nested.suburb, nested.city, nested.province, nested.postalCode, nested.country,
  ].map((part) => (typeof part === 'string' ? part.trim() : '')).filter(Boolean).join(', ')
    || str(row.summary) || str(row.label) || 'Address'
}

function photoUrl(row: Record<string, unknown>) {
  const imageId = num(row.imageId) ?? num(row.id)
  if (imageId) return getFullImageUrl(`/images/${imageId}`)
  const external = str(row.url) || ''
  return /^https?:\/\//i.test(external) ? external : ''
}

function fieldValue(value: unknown) {
  const row = asRecord(value)
  return row && 'value' in row ? row.value : value
}

function parseFieldRows(raw: unknown, custom = false): FieldRow[] {
  return asList(raw).flatMap((item) => {
    const row = asRecord(item)
    if (!row) return []
    const key = custom
      ? String(num(row.fieldId) ?? num(row.id) ?? str(row.name) ?? '')
      : str(row.name) || str(row.field) || ''
    if (!key) return []
    const survivor = fieldValue(row.survivor)
    const archived = fieldValue(row.archived)
    const conflict = !isBlank(survivor) && !isBlank(archived) && !sameValue(survivor, archived)
    return [{
      key,
      label: custom ? (str(row.name) || `Field ${key}`) : fieldLabel(key),
      survivor,
      archived,
      conflict,
      value: fieldValue(row.value),
    }]
  })
}

function sidedList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  const row = asRecord(raw)
  if (!row) return []
  return [
    ...asList(row.survivor).map((item) => ({ ...(asRecord(item) || {}), source: 'survivor' })),
    ...asList(row.archived).map((item) => ({ ...(asRecord(item) || {}), source: 'archived' })),
    ...asList(row.items),
  ]
}

function parseEmails(raw: unknown): MergeEmail[] {
  return sidedList(raw).flatMap((item) => {
    const row = asRecord(item)
    const id = num(row?.id)
    const email = str(row?.email)?.trim()
    if (!row || id == null || !email) return []
    return [{ id, email, label: str(row.label), isPrimary: Boolean(row.isPrimary), side: sideOf(row.source) || sideOf(row.side) }]
  })
}

function parsePhones(raw: unknown): MergePhone[] {
  return sidedList(raw).flatMap((item) => {
    const row = asRecord(item)
    const id = num(row?.id)
    const number = str(row?.number)?.trim()
    if (!row || id == null || !number) return []
    return [{
      id, number, phoneType: str(row.phoneType), isPrimary: Boolean(row.isPrimary),
      side: sideOf(row.source) || sideOf(row.side),
    }]
  })
}

function parseAddresses(raw: unknown): MergeAddress[] {
  return sidedList(raw).flatMap((item) => {
    const row = asRecord(item)
    const id = num(row?.id) ?? num(row?.addressId)
    if (!row || id == null) return []
    return [{ id, isPrimary: Boolean(row.isPrimary), side: sideOf(row.source) || sideOf(row.side), summary: addressSummary(row) }]
  })
}

function parsePhotos(raw: unknown): MergePhoto[] {
  return sidedList(raw).flatMap((item) => {
    const row = asRecord(item)
    const id = num(row?.id) ?? num(row?.imageId)
    if (!row || id == null) return []
    return [{ id, imageId: num(row.imageId) ?? id, url: photoUrl(row), side: sideOf(row.source) || sideOf(row.side) }]
  })
}

function parseSocialLinks(raw: unknown): MergeSocialLink[] {
  const rows = asList(raw)
  if (!rows.length && asRecord(raw)) {
    return Object.entries(asRecord(raw)!).flatMap(([type, value]) => {
      const row = asRecord(value)
      if (!row) return []
      return parseSocialLinks([{ type, ...row }])
    })
  }
  return rows.flatMap((item) => {
    const row = asRecord(item)
    const type = str(row?.type) || str(row?.name)
    if (!row || !type) return []
    const survivor = asRecord(row.survivor) || row
    const archived = asRecord(row.archived) || row
    const survivorId = num(row.survivorId) ?? num(survivor.id)
    const archivedId = num(row.archivedId) ?? num(archived.id)
    const survivorUrl = str(row.survivorUrl) || str(survivor.url) || ''
    const archivedUrl = str(row.archivedUrl) || str(archived.url) || ''
    const conflict = Boolean(row.conflict) || Boolean(survivorUrl && archivedUrl && survivorUrl !== archivedUrl)
    return [{ key: type, type, survivorId, archivedId, survivorUrl, archivedUrl, conflict }]
  })
}

function parseNamed(raw: unknown): NamedItem[] {
  return asList(raw).flatMap((item) => {
    if (typeof item === 'string') return [{ id: null, name: item }]
    const row = asRecord(item)
    const name = str(row?.name) || str(row?.label)
    if (!name) return []
    return [{ id: num(row?.id), name }]
  })
}

function parseEffects(raw: unknown) {
  return asList(raw).flatMap((item) => {
    const row = asRecord(item)
    const label = str(row?.label)
    if (!row || !label) return []
    return [{ label, move: num(row.move) ?? 0, leaveOnArchived: num(row.leaveOnArchived) ?? 0 }]
  })
}

function parseRequired(raw: unknown) {
  const row = asRecord(raw)
  if (row) {
    return [
      ...parseRequired(row.fields),
      ...parseRequired(row.customFields),
      ...parseRequired(row.socialLinks),
    ]
  }
  return asList(raw).flatMap((item) => {
    if (typeof item === 'string' || typeof item === 'number') return [String(item)]
    const nested = asRecord(item)
    const name = str(nested?.name) || str(nested?.field) || (num(nested?.fieldId) != null ? String(nested!.fieldId) : null)
    return name ? [name] : []
  })
}

export function parseMergePreview(data: unknown): MergePreview | null {
  const row = asRecord(data)
  const token = str(row?.token)
  const survivorId = num(row?.survivorId)
  const archivedId = num(row?.archivedId)
  if (!row || !token || survivorId == null || archivedId == null) return null
  return {
    token,
    survivorId,
    archivedId,
    fields: parseFieldRows(row.fields),
    customFields: parseFieldRows(row.customFields, true),
    emails: parseEmails(row.emails),
    phones: parsePhones(row.phones),
    addresses: parseAddresses(row.addresses),
    photos: parsePhotos(row.photos),
    socialLinks: parseSocialLinks(row.socialLinks),
    categories: parseNamed(row.categories),
    serviceTypes: parseNamed(row.serviceTypes),
    choicesRequired: parseRequired(row.choicesRequired),
    effects: parseEffects(row.effects),
    blockers: asList(row.blockers).filter((item): item is string => typeof item === 'string'),
  }
}

function autoSide(row: FieldRow): Side | null {
  if (row.conflict) return null
  if (isBlank(row.survivor) && isBlank(row.archived)) return 'survivor'
  if (!isBlank(row.value)) {
    if (sameValue(row.value, row.survivor) && !isBlank(row.survivor)) return 'survivor'
    if (sameValue(row.value, row.archived) && !isBlank(row.archived)) return 'archived'
  }
  if (!isBlank(row.survivor) && (isBlank(row.archived) || sameValue(row.survivor, row.archived))) return 'survivor'
  if (isBlank(row.survivor) && !isBlank(row.archived)) return 'archived'
  return null
}

function defaultPrimary<T extends { id: number; isPrimary: boolean }>(items: T[]) {
  const marked = items.filter((item) => item.isPrimary)
  if (marked.length === 1) return marked[0]!.id
  if (items.length === 1) return items[0]!.id
  return null
}

export function initialChoices(preview: MergePreview): MergeChoices {
  const fields: Record<string, Side> = {}
  for (const row of preview.fields) {
    const side = autoSide(row)
    if (side) fields[row.key] = side
  }
  const customFields: Record<string, Side> = {}
  for (const row of preview.customFields) {
    const side = autoSide(row)
    if (side) customFields[row.key] = side
  }
  const socialLinks: Record<string, number> = {}
  for (const link of preview.socialLinks) {
    if (link.conflict) continue
    const id = link.survivorId ?? link.archivedId
    if (id != null) socialLinks[link.key] = id
  }
  return {
    fields,
    customFields,
    socialLinks,
    photoIds: preview.photos.map((photo) => photo.id),
    primaryEmailId: defaultPrimary(preview.emails),
    primaryPhoneId: defaultPrimary(preview.phones),
    primaryAddressId: defaultPrimary(preview.addresses),
  }
}

function requiredKeys(preview: MergePreview) {
  if (preview.choicesRequired.length) return preview.choicesRequired
  return [
    ...preview.fields.filter((row) => row.conflict).map((row) => row.key),
    ...preview.customFields.filter((row) => row.conflict).map((row) => row.key),
    ...preview.socialLinks.filter((row) => row.conflict).map((row) => row.key),
  ]
}

export function unresolvedConflicts(preview: MergePreview, choices: MergeChoices) {
  return requiredKeys(preview).filter((key) => {
    if (preview.fields.some((row) => row.key === key)) return choices.fields[key] == null
    if (preview.customFields.some((row) => row.key === key)) return choices.customFields[key] == null
    if (preview.socialLinks.some((row) => row.key === key)) return choices.socialLinks[key] == null
    return choices.fields[key] == null && choices.customFields[key] == null && choices.socialLinks[key] == null
  }).length
}

export function listsReady(preview: MergePreview, choices: MergeChoices) {
  if (preview.emails.length && !preview.emails.some((item) => item.id === choices.primaryEmailId)) return false
  if (preview.phones.length && !preview.phones.some((item) => item.id === choices.primaryPhoneId)) return false
  if (preview.addresses.length && !preview.addresses.some((item) => item.id === choices.primaryAddressId)) return false
  return true
}

export function sideForPerson(preview: MergePreview, personId: number): Side {
  return personId === preview.survivorId ? 'survivor' : 'archived'
}

export function valueForPerson(row: FieldRow, preview: MergePreview, personId: number) {
  return personId === preview.survivorId ? row.survivor : row.archived
}

export function chosenValue(row: FieldRow, side: Side | undefined) {
  if (!side) return undefined
  return side === 'survivor' ? row.survivor : row.archived
}

export function buildMergeConfirm(preview: MergePreview, choices: MergeChoices) {
  return {
    survivorId: preview.survivorId,
    archivedId: preview.archivedId,
    token: preview.token,
    choices: {
      fields: choices.fields,
      customFields: choices.customFields,
      socialLinks: choices.socialLinks,
      primaryEmailId: choices.primaryEmailId,
      primaryPhoneId: choices.primaryPhoneId,
      primaryAddressId: choices.primaryAddressId,
      photoIds: choices.photoIds,
    },
  }
}
