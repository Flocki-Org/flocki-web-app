import { expect, it } from 'vitest'
import { normalizeMap } from './maps'

it('reads approximate people areas and named unplaced people', () => {
  const map = normalizeMap({
    name: 'People',
    precision: 'area',
    unplaced: 2,
    areas: [{ south: -26.1, west: 28.0, precision: 'area', members: ['Ann Bee'] }],
    unplacedPeople: [{ id: 9, name: 'No Pin', reason: 'No home address' }],
  })
  expect(map.precision).toBe('area')
  expect(map.areas).toHaveLength(1)
  expect(map.unplacedCount).toBe(2)
  expect(map.people).toEqual([])
  expect(map.unplacedPeople[0]?.name).toBe('No Pin')
})

it('reads exact people and venue pins, including a shared address', () => {
  const map = normalizeMap({
    name: 'Bible Study',
    precision: 'exact',
    people: [{ latitude: -26.1, longitude: 28.04, names: ['Ann Bee', 'Cal Bee'] }],
    venues: [{ id: 3, name: 'Church', latitude: -26.2, longitude: 28.05 }],
    unplacedPeople: [{ id: 9, name: 'No Pin' }],
    unplacedVenues: ['Hall'],
    group: { id: 4, name: 'Cedar' },
  })
  expect(map.precision).toBe('exact')
  expect(map.people[0]?.names).toEqual(['Ann Bee', 'Cal Bee'])
  expect(map.venues[0]?.name).toBe('Church')
  expect(map.unplacedPeople[0]?.name).toBe('No Pin')
  expect(map.unplacedVenues[0]?.name).toBe('Hall')
  expect(map.group).toEqual({ id: 4, name: 'Cedar' })
})

it('keeps public venue pins and home venue areas for an approximate ministry map', () => {
  const map = normalizeMap({
    name: 'Bible Study',
    precision: 'area',
    people: [],
    venues: [{ id: 3, name: 'Church', latitude: -26.2, longitude: 28.05, home: false }],
    venueAreas: [{ south: -26.12, west: 28.11, names: ['Private home'] }],
    areas: [{ south: -26.12, west: 28.11, precision: 'area', members: ['Lydia Example'] }],
  })
  expect(map.precision).toBe('area')
  expect(map.venues[0]?.name).toBe('Church')
  expect(map.venueAreas[0]?.names).toEqual(['Private home'])
})
