import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import TrelloPreviewActivate from './TrelloPreviewActivate.vue'

const api = vi.hoisted(() => ({ preview: vi.fn(), activate: vi.fn(), job: vi.fn() }))
vi.mock('@/api/trello', async () => {
  const actual = await vi.importActual<typeof import('@/api/trello')>('@/api/trello')
  return { ...actual, trelloApi: api }
})

const mapping = {
  id: 'map-1', connectionId: 'conn-1', ministryId: 4, trelloBoardId: 'board-1',
  trelloBoardName: 'Ops', trelloOrganizationId: 'org-1', direction: 'bidirectional' as const,
  mappingRevision: 2, status: 'draft', columns: [],
}

const preview = {
  previewId: 'prev-1', mode: 'map', baseline: 'trello', mappingRevision: 2,
  creations: [{ side: 'flocki', trelloCardId: 'card-new', title: 'New card', action: 'create' }],
  updates: [],
  duplicates: [{ trelloCardId: 'card-hymn', title: 'Hymn', localTaskIds: [9], autoLink: false }],
  exclusions: [{ trelloCardId: 'card-old', reason: 'archived' }],
  privacy: ['Trello board members can edit cards that sync into this ministry board.'],
  decisions: { baseline: 'trello', items: [] },
  fingerprint: 'abc', remoteCardIds: ['card-hymn', 'card-new'],
}

beforeEach(() => {
  vi.resetAllMocks()
  sessionStorage.clear()
  api.preview.mockImplementation(async (_id, payload) => ({
    ...preview,
    decisions: { baseline: payload.baseline || 'trello', items: payload.decisions || [] },
  }))
  api.activate.mockResolvedValue({
    id: 'job-1', mappingId: 'map-1', kind: 'import', mode: 'map', status: 'pending',
    mappingRevision: 2, previewFingerprint: 'abc', progress: { total: 2, done: 0 }, lastError: null,
  })
  api.job.mockResolvedValue({
    id: 'job-1', mappingId: 'map-1', kind: 'import', mode: 'map', status: 'done',
    mappingRevision: 2, previewFingerprint: 'abc', progress: { total: 2, done: 2, created: 1, linked: 1, excluded: 0 }, lastError: null,
  })
})

it('does not activate until title candidates are decided and the preview is rebuilt', async () => {
  const view = mount(TrelloPreviewActivate, { props: { mapping }, attachTo: document.body })
  await flushPromises()
  expect(view.text()).toContain('They are not linked automatically')
  expect(view.findAll('button').find(button => button.text() === 'Activate mapping')!.attributes('disabled')).toBeDefined()
  await view.findAll('button').find(button => button.text() === 'Link to task 9')!.trigger('click')
  await view.findAll('button').find(button => button.text() === 'Rebuild preview with decisions')!.trigger('click')
  await flushPromises()
  expect(api.preview).toHaveBeenLastCalledWith('map-1', {
    mode: 'map',
    baseline: 'trello',
    decisions: [{ trelloCardId: 'card-hymn', localTaskId: 9, action: 'link', baseline: 'trello' }],
  })
  await view.get('input[type="checkbox"]').setValue(true)
  await view.findAll('button').find(button => button.text() === 'Activate mapping')!.trigger('click')
  await flushPromises()
  expect(api.activate).toHaveBeenCalledWith('map-1', 'prev-1', 2)
  view.unmount()
})

it('invalidates an approved preview when the mode or baseline is changed', async () => {
  const view = mount(TrelloPreviewActivate, { props: { mapping }, attachTo: document.body })
  await flushPromises()
  await view.findAll('button').find(button => button.text() === 'Keep both')!.trigger('click')
  await view.findAll('button').find(button => button.text() === 'Rebuild preview with decisions')!.trigger('click')
  await flushPromises()
  await view.get('input[type="checkbox"]').setValue(true)
  expect(view.findAll('button').find(button => button.text() === 'Activate mapping')!.attributes('disabled')).toBeUndefined()
  await view.get('#trello-preview-mode').setValue('new_only')
  expect(view.findAll('button').find(button => button.text() === 'Activate mapping')!.attributes('disabled')).toBeDefined()
  expect(api.activate).not.toHaveBeenCalled()
  view.unmount()
})
