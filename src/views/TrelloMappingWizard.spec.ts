import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import TrelloMappingWizard from './TrelloMappingWizard.vue'

const api = vi.hoisted(() => ({
  boards: vi.fn(), mapping: vi.fn(), createMapping: vi.fn(), updateMapping: vi.fn(), saveColumns: vi.fn(),
}))
const http = vi.hoisted(() => ({ get: vi.fn() }))

vi.mock('@/api/trello', async () => {
  const actual = await vi.importActual<typeof import('@/api/trello')>('@/api/trello')
  return { ...actual, trelloApi: api }
})
vi.mock('@/axios', () => ({ axios: http }))

const connection = {
  id: 'conn-1', status: 'connected' as const, manage: true, memberId: 'member-1', username: 'church',
  displayName: 'Church', scopes: [], accessExpiresAt: null, refreshExpiresAt: null, lastError: null, paused: false,
}

const workspace = {
  id: 'map-1', connectionId: 'conn-1', ministryId: 4, trelloBoardId: 'board-1', trelloBoardName: 'Ops',
  trelloOrganizationId: 'org-1', direction: 'bidirectional' as const, mappingRevision: 1, status: 'draft',
  columns: [],
  localColumns: [
    { id: 1, name: 'To Do', marksCompleted: false, position: 0 },
    { id: 2, name: 'In Progress', marksCompleted: false, position: 1 },
    { id: 3, name: 'Done', marksCompleted: true, position: 2 },
  ],
  trelloLists: [
    { id: 'list-ideas', name: 'Ideas', closed: false, position: 1 },
    { id: 'list-ready', name: 'Ready', closed: false, position: 2 },
    { id: 'list-doing', name: 'Doing', closed: false, position: 3 },
    { id: 'list-done', name: 'Done', closed: false, position: 4 },
    { id: 'list-old', name: 'Someday', closed: false, position: 5 },
  ],
  unmappedLists: [],
  unmappedColumns: [],
  suggestions: [{ localColumnId: 3, trelloListId: 'list-done', reason: 'name' }],
}

beforeEach(() => {
  vi.resetAllMocks()
  http.get.mockResolvedValue({ data: [
    { id: 4, name: 'Music', tasksEnabled: true, active: true },
    { id: 5, name: 'Youth', tasksEnabled: true, active: true },
  ] })
  api.boards.mockResolvedValue({
    boards: [{ id: 'board-1', name: 'Ops', closed: false, organizationId: 'org-1', organizationName: 'Parish', url: null }],
    workspaces: [{ id: 'org-1', name: 'Parish', boards: ['board-1'] }],
  })
  api.createMapping.mockResolvedValue(workspace)
  api.mapping.mockResolvedValue(workspace)
  api.saveColumns.mockImplementation(async (_id, revision, mappings) => ({
    ...workspace, mappingRevision: revision + 1, columns: mappings, suggestions: workspace.suggestions,
  }))
})

async function render(mappingId: string | null = null) {
  const view = mount(TrelloMappingWizard, {
    props: { connections: [connection], mappingId, mappedMinistryIds: [] },
    attachTo: document.body,
  })
  await flushPromises()
  return view
}

it('does not apply name suggestions until the administrator chooses them', async () => {
  const view = await render('map-1')
  expect(view.text()).toContain('Name suggestions')
  expect(view.text()).toContain('These matches are not applied until you choose them.')
  expect((view.get('#map-column-list-done').element as HTMLSelectElement).value).toBe('')
  await view.findAll('button').find(button => button.text() === 'Use suggestion')!.trigger('click')
  expect((view.get('#map-column-list-done').element as HTMLSelectElement).value).toBe('3')
  view.unmount()
})

it('saves many-to-one mappings with one default outbound and leaves lists unmapped', async () => {
  const view = await render('map-1')
  await view.get('#map-column-list-ideas').setValue('1')
  await view.get('#map-column-list-ready').setValue('1')
  await view.get('#map-column-list-doing').setValue('2')
  await view.get('#map-column-list-done').setValue('3')
  const writes = view.findAll('input[type="checkbox"]').filter(input => input.element.parentElement?.textContent?.includes('Write'))
  await writes[1]!.setValue(true)
  await writes[2]!.setValue(true)
  await writes[3]!.setValue(true)
  await view.findAll('button').find(button => button.text() === 'Review mapping')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Unmapped lists stay valid: Someday')
  await view.findAll('button').find(button => button.text() === 'Save mapping')!.trigger('click')
  await flushPromises()
  expect(api.saveColumns).toHaveBeenCalled()
  const payload = api.saveColumns.mock.calls[0]![2] as Array<{ trelloListId: string; defaultOutbound: boolean; localColumnId: number }>
  expect(payload.map(item => item.trelloListId)).toEqual(['list-ideas', 'list-ready', 'list-doing', 'list-done'])
  expect(payload.filter(item => item.localColumnId === 1 && item.defaultOutbound)).toHaveLength(1)
  expect(payload.some(item => item.trelloListId === 'list-old')).toBe(false)
  view.unmount()
})

it('walks the create wizard and posts permanent board IDs', async () => {
  const view = await render()
  await view.get('[name="trello-ministry"]').setValue('4')
  await view.findAll('button').find(button => button.text() === 'Continue')!.trigger('click')
  await flushPromises()
  await view.get('[name="trello-board"]').setValue('board-1')
  await view.findAll('button').find(button => button.text() === 'Continue')!.trigger('click')
  await view.findAll('button').find(button => button.text() === 'Create draft mapping')!.trigger('click')
  await flushPromises()
  expect(api.createMapping).toHaveBeenCalledWith({
    connectionId: 'conn-1', ministryId: 4, trelloBoardId: 'board-1', direction: 'bidirectional',
  })
  expect(view.text()).toContain('Map Trello lists to Flocki columns')
  view.unmount()
})
