export type VenueSource = 'church' | 'manual' | 'person' | 'online'

export type Venue = {
  id: number
  name: string
  addressSource: VenueSource
  address?: string | null
  personId?: number | null
  hasImage?: boolean
}

export const CHURCH_VENUE_ID = 0
export const ONLINE_VENUE_ID = -1

export const venueSourceLabel: Record<VenueSource, string> = {
  church: 'Church',
  manual: 'Entered address',
  person: 'Private home',
  online: 'Online',
}

export function readVenueId(value: string): number | null {
  return value === '' ? null : Number(value)
}
