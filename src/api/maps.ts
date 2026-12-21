import { axios } from '@/axios'
import type { MemberArea } from '@/components/people/MemberAreaMap.vue'

export type MapPersonPin = {
  latitude: number
  longitude: number
  names: string[]
  personIds?: number[]
}

export type MapVenuePin = {
  id?: number
  name: string
  latitude: number
  longitude: number
  home?: boolean
  seriesTitle?: string | null
}

export type UnplacedRecord = { id?: number; name: string; reason?: string | null }

export type VenueArea = {
  south: number
  west: number
  names: string[]
  seriesTitle?: string | null
}

export type AddressMapData = {
  studyPlanning?: boolean
  name: string
  precision: 'exact' | 'area'
  people: MapPersonPin[]
  venues: MapVenuePin[]
  areas: MemberArea[]
  venueAreas: VenueArea[]
  unplacedPeople: UnplacedRecord[]
  unplacedVenues: UnplacedRecord[]
  unplacedCount: number
  rotatingVenues: { seriesTitle: string; venues: { id?: number; name: string }[] }[]
  listOnly: { name: string; detail?: string | null }[]
  group: { id: number; name: string } | null
}

type RawMap = Record<string, unknown>

const asArray = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

function namesOf(row: Record<string, unknown>) {
  if (Array.isArray(row.names)) return row.names.map(String)
  if (Array.isArray(row.members)) return row.members.map(String)
  if (typeof row.name === 'string') return [row.name]
  return []
}

function pinFrom(row: Record<string, unknown>): MapPersonPin | null {
  const latitude = Number(row.latitude)
  const longitude = Number(row.longitude)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  return { latitude, longitude, names: namesOf(row), personIds: asArray<number>(row.personIds) }
}

function venueFrom(row: Record<string, unknown>): MapVenuePin | null {
  const latitude = Number(row.latitude)
  const longitude = Number(row.longitude)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
  return {
    id: typeof row.id === 'number' ? row.id : undefined,
    name: String(row.name ?? 'Venue'),
    latitude,
    longitude,
    home: Boolean(row.home),
    seriesTitle: typeof row.seriesTitle === 'string' ? row.seriesTitle : null,
  }
}

function unplacedFrom(value: unknown): UnplacedRecord[] {
  return asArray<Record<string, unknown> | string>(value).map((row) =>
    typeof row === 'string' ? { name: row } : { id: typeof row.id === 'number' ? row.id : undefined, name: String(row.name ?? 'Unnamed'), reason: typeof row.reason === 'string' ? row.reason : null },
  )
}

export function normalizeMap(raw: RawMap | null | undefined): AddressMapData {
  const data = raw ?? {}
  const people = asArray<Record<string, unknown>>(data.people).map(pinFrom).filter((pin): pin is MapPersonPin => Boolean(pin))
  const venues = asArray<Record<string, unknown>>(data.venues).map(venueFrom).filter((pin): pin is MapVenuePin => Boolean(pin))
  const unplacedPeople = unplacedFrom(data.unplacedPeople)
  const unplacedVenues = unplacedFrom(data.unplacedVenues)
  const group = data.group && typeof data.group === 'object' ? data.group as { id?: number; name?: string } : null
  return {
    studyPlanning: data.studyPlanning === true,
    name: String(data.name ?? 'Address map'),
    precision: data.precision === 'exact' ? 'exact' : 'area',
    people,
    venues,
    areas: asArray<MemberArea>(data.areas),
    venueAreas: asArray<Record<string, unknown>>(data.venueAreas).map((row) => ({
      south: Number(row.south),
      west: Number(row.west),
      names: namesOf(row),
      seriesTitle: typeof row.seriesTitle === 'string' ? row.seriesTitle : null,
    })).filter((row) => Number.isFinite(row.south) && Number.isFinite(row.west)),
    unplacedPeople,
    unplacedVenues,
    unplacedCount: typeof data.unplaced === 'number' ? data.unplaced : unplacedPeople.length,
    rotatingVenues: asArray<{ seriesTitle?: string; venues?: { id?: number; name: string }[] }>(data.rotatingVenues).map((row) => ({
      seriesTitle: String(row.seriesTitle ?? 'Rotating series'),
      venues: row.venues ?? [],
    })),
    listOnly: asArray<{ name?: string; detail?: string }>(data.listOnly).map((row) => ({
      name: String(row.name ?? 'Location'),
      detail: row.detail ?? null,
    })),
    group: group && typeof group.id === 'number' ? { id: group.id, name: String(group.name ?? 'Group') } : null,
  }
}

export const mapsApi = {
  choices: (departmentId?: number | string) =>
    axios.get<{ groups: { id: number; name: string }[]; ministries: { id: number; name: string }[] }>('/member-maps', {
      params: { department_id: departmentId },
    }).then((r) => r.data),
  load: (path: string, params?: Record<string, unknown>, signal?: AbortSignal) =>
    axios.get<RawMap>('/member-maps/' + path, { params, signal }).then((r) => normalizeMap(r.data)),
}
