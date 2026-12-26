import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import TrelloPeopleMapping from './TrelloPeopleMapping.vue'

const api = vi.hoisted(() => ({ members: vi.fn(), saveMembers: vi.fn() }))
vi.mock('@/api/trello', async () => {
  const actual = await vi.importActual<typeof import('@/api/trello')>('@/api/trello')
  return { ...actual, trelloApi: api }
})

beforeEach(() => {
  vi.resetAllMocks()
  api.members.mockResolvedValue({
    mappingId: 'map-1',
    people: [{ id: 5, name: 'Jo Smith' }, { id: 6, name: 'Sam Lee' }],
    members: [
      { id: 'mem-1', username: 'jo', fullName: 'Jo Smith' },
      { id: 'mem-2', username: 'sam', fullName: 'Sam Lee' },
    ],
    mappings: [],
    suggestions: [],
    unmappedPeople: [{ id: 5, name: 'Jo Smith' }, { id: 6, name: 'Sam Lee' }],
    unmappedMembers: [
      { id: 'mem-1', username: 'jo', fullName: 'Jo Smith' },
      { id: 'mem-2', username: 'sam', fullName: 'Sam Lee' },
    ],
  })
  api.saveMembers.mockImplementation(async (_id, mappings) => ({
    mappingId: 'map-1',
    people: [{ id: 5, name: 'Jo Smith' }, { id: 6, name: 'Sam Lee' }],
    members: [
      { id: 'mem-1', username: 'jo', fullName: 'Jo Smith' },
      { id: 'mem-2', username: 'sam', fullName: 'Sam Lee' },
    ],
    mappings,
    suggestions: [],
    unmappedPeople: [],
    unmappedMembers: [],
  }))
})

it('requires administrator confirmation and does not auto-map matching names', async () => {
  const view = mount(TrelloPeopleMapping, { props: { mappingId: 'map-1' }, attachTo: document.body })
  await flushPromises()
  expect((view.get('#trello-person-5').element as HTMLSelectElement).value).toBe('')
  expect((view.get('#trello-person-6').element as HTMLSelectElement).value).toBe('')
  await view.get('#trello-person-5').setValue('mem-1')
  await view.findAll('button').find(button => button.text() === 'Confirm mappings')!.trigger('click')
  await flushPromises()
  expect(api.saveMembers).toHaveBeenCalledWith('map-1', [{ personId: 5, trelloMemberId: 'mem-1' }])
  view.unmount()
})
