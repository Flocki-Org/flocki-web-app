import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import TrelloConflicts from './TrelloConflicts.vue'

const api = vi.hoisted(() => ({ conflicts: vi.fn(), resolveConflict: vi.fn() }))
vi.mock('@/api/trello', async () => {
  const actual = await vi.importActual<typeof import('@/api/trello')>('@/api/trello')
  return { ...actual, trelloApi: api }
})

const mapping = {
  id: 'map-1', connectionId: 'conn-1', ministryId: 4, trelloBoardId: 'board-1',
  trelloBoardName: 'Ops', trelloOrganizationId: 'org-1', direction: 'bidirectional' as const,
  mappingRevision: 2, status: 'active', columns: [],
}

beforeEach(() => {
  vi.resetAllMocks()
  api.conflicts.mockResolvedValue([{
    id: 'conf-1', taskMappingId: 'link-1', field: 'title', baseline: 'Hymn',
    localValue: 'Hymn night', externalValue: 'Hymn evening', localVersion: 3, status: 'open',
  }])
  api.resolveConflict.mockResolvedValue({ id: 'conf-1', status: 'resolved' })
})

it('resolves a conflict with the local or external choice', async () => {
  const view = mount(TrelloConflicts, { props: { mappings: [mapping] }, attachTo: document.body })
  await flushPromises()
  expect(view.text()).toContain('Hymn night')
  await view.findAll('button').find(button => button.text() === 'Use Trello')!.trigger('click')
  await flushPromises()
  expect(api.resolveConflict).toHaveBeenCalledWith('conf-1', 'external')
  view.unmount()
})
