import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import TrelloSettings from './TrelloSettings.vue'

const api = vi.hoisted(() => ({
  status: vi.fn(), authorize: vi.fn(), completeCallback: vi.fn(), reauthorise: vi.fn(), refresh: vi.fn(),
  revoke: vi.fn(), pause: vi.fn(), resume: vi.fn(), disconnect: vi.fn(), boards: vi.fn(), lists: vi.fn(),
  mappings: vi.fn(), createMapping: vi.fn(), mapping: vi.fn(), updateMapping: vi.fn(), deleteMapping: vi.fn(),
  saveColumns: vi.fn(), members: vi.fn(), saveMembers: vi.fn(), preview: vi.fn(), activate: vi.fn(),
  reconcile: vi.fn(), pauseMapping: vi.fn(), resumeMapping: vi.fn(), job: vi.fn(), conflicts: vi.fn(),
  resolveConflict: vi.fn(), queueStatus: vi.fn(),
}))
const http = vi.hoisted(() => ({ get: vi.fn() }))
const route = vi.hoisted(() => ({ query: {} as Record<string, string> }))
const router = vi.hoisted(() => ({ replace: vi.fn() }))

vi.mock('@/api/trello', async () => {
  const actual = await vi.importActual<typeof import('@/api/trello')>('@/api/trello')
  return { ...actual, trelloApi: api }
})
vi.mock('@/axios', () => ({ axios: http }))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => router,
}))

const disconnected = {
  configured: false, manage: true, connections: [],
}
const church = {
  id: 'conn-1', status: 'connected', manage: true, memberId: 'member-1', username: 'church',
  displayName: 'Church Board', scopes: ['read:board:trello'], accessExpiresAt: null, refreshExpiresAt: null,
  lastError: null, paused: false,
}
const chapel = {
  ...church, id: 'conn-2', memberId: 'member-2', username: 'chapel', displayName: 'Chapel Board',
}

beforeEach(() => {
  vi.resetAllMocks()
  route.query = {}
  api.status.mockResolvedValue(disconnected)
  api.mappings.mockResolvedValue([])
  api.conflicts.mockResolvedValue([])
  api.queueStatus.mockResolvedValue({
    outboxPending: 0, inboxPending: 0, outboxDead: 0, inboxDead: 0,
    oldestOutboxAgeSeconds: 0, oldestInboxAgeSeconds: 0, hasPending: false,
  })
  http.get.mockResolvedValue({ data: [{ id: 4, name: 'Music', tasksEnabled: true, active: true }] })
  sessionStorage.clear()
})

async function render() {
  const view = mount(TrelloSettings, {
    attachTo: document.body,
    global: { stubs: { RouterLink: RouterLinkStub, TrelloMappingWizard: true } },
  })
  await flushPromises()
  return view
}

it('starts Trello authorisation and stores the church-host callback state', async () => {
  const assign = vi.fn()
  vi.stubGlobal('location', { assign })
  api.authorize.mockResolvedValue({
    url: 'https://auth.atlassian.com/authorize?state=nonce-1',
    connectionId: 'conn-1', expiresIn: 600, status: 'pending',
  })
  const view = await render()
  expect(view.text()).toContain('Use a church Trello account')
  await view.findAll('button').find(button => button.text() === 'Connect Trello')!.trigger('click')
  await flushPromises()
  expect(api.authorize).toHaveBeenCalled()
  expect(sessionStorage.getItem('trello-state')).toBe('nonce-1')
  expect(assign).toHaveBeenCalledWith('https://auth.atlassian.com/authorize?state=nonce-1')
  view.unmount()
  vi.unstubAllGlobals()
})

it('lists multiple connections and hides management tabs without manage access', async () => {
  api.status.mockResolvedValue({ configured: true, manage: true, connections: [church, chapel] })
  const view = await render()
  expect(view.text()).toContain('Church Board')
  expect(view.text()).toContain('Chapel Board')
  expect(view.text()).toContain('Connect another account')
  view.unmount()

  api.status.mockResolvedValue({ configured: true, manage: false, connections: [{ ...church, manage: false, lastError: null }] })
  const member = await render()
  expect(member.text()).toContain('An administrator with integration access')
  expect(member.text()).not.toContain('Board mapping')
  member.unmount()
})

it('completes a matching OAuth return on the Trello settings route', async () => {
  route.query = { code: 'ok', state: 'nonce-1' }
  sessionStorage.setItem('trello-state', 'nonce-1')
  api.completeCallback.mockResolvedValue(church)
  api.status.mockResolvedValue({ configured: true, manage: true, connections: [church] })
  const view = await render()
  expect(api.completeCallback).toHaveBeenCalledWith('ok', 'nonce-1')
  expect(router.replace).toHaveBeenCalledWith({ query: {} })
  expect(view.text()).toContain('Trello connected.')
  view.unmount()
})

it('opens the mapping tab and lists saved board mappings', async () => {
  api.status.mockResolvedValue({ configured: true, manage: true, connections: [church] })
  api.mappings.mockResolvedValue([{
    id: 'map-1', connectionId: 'conn-1', ministryId: 4, trelloBoardId: 'board-1',
    trelloBoardName: 'Ops', trelloOrganizationId: 'org-1', direction: 'bidirectional',
    mappingRevision: 2, status: 'draft', columns: [{ id: 1, localColumnId: 1, trelloListId: 'list-ready', inboundEnabled: true, outboundEnabled: true, defaultOutbound: true }],
  }])
  const view = await render()
  await view.findAll('button').find(button => button.text() === 'Board mapping')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Music → Ops')
  expect(view.text()).toContain('Bidirectional')
  expect(view.text()).toContain('People')
  expect(view.text()).toContain('Preview and activate')
  view.unmount()
})

it('opens people mapping without applying name suggestions', async () => {
  api.status.mockResolvedValue({ configured: true, manage: true, connections: [church] })
  api.mappings.mockResolvedValue([{
    id: 'map-1', connectionId: 'conn-1', ministryId: 4, trelloBoardId: 'board-1',
    trelloBoardName: 'Ops', trelloOrganizationId: 'org-1', direction: 'bidirectional',
    mappingRevision: 2, status: 'draft', columns: [],
  }])
  api.members.mockResolvedValue({
    mappingId: 'map-1',
    people: [{ id: 5, name: 'Jo Smith' }],
    members: [{ id: 'mem-1', username: 'jo', fullName: 'Jo Smith' }],
    mappings: [],
    suggestions: [],
    unmappedPeople: [{ id: 5, name: 'Jo Smith' }],
    unmappedMembers: [{ id: 'mem-1', username: 'jo', fullName: 'Jo Smith' }],
  })
  const view = await render()
  await view.findAll('button').find(button => button.text() === 'Board mapping')!.trigger('click')
  await flushPromises()
  await view.findAll('button').find(button => button.text() === 'People')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Names and emails are never matched automatically')
  expect(view.text()).toContain('The API returned 0 suggestions')
  expect((view.get('#trello-person-5').element as HTMLSelectElement).value).toBe('')
  view.unmount()
})

it('lists conflicts and queue health from the current API', async () => {
  api.status.mockResolvedValue({ configured: true, manage: true, connections: [church] })
  api.mappings.mockResolvedValue([{
    id: 'map-1', connectionId: 'conn-1', ministryId: 4, trelloBoardId: 'board-1',
    trelloBoardName: 'Ops', trelloOrganizationId: 'org-1', direction: 'bidirectional',
    mappingRevision: 2, status: 'active', columns: [],
  }])
  api.conflicts.mockResolvedValue([{
    id: 'conf-1', taskMappingId: 'link-1', field: 'title', baseline: 'Hymn',
    localValue: 'Hymn night', externalValue: 'Hymn evening', localVersion: 3, status: 'open',
  }])
  api.queueStatus.mockResolvedValue({
    outboxPending: 2, inboxPending: 1, outboxDead: 0, inboxDead: 0,
    oldestOutboxAgeSeconds: 12, oldestInboxAgeSeconds: 4, hasPending: true,
  })
  const view = await render()
  await view.findAll('button').find(button => button.text() === 'Conflicts')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Hymn night')
  expect(view.text()).toContain('Keep Flocki')
  await view.findAll('button').find(button => button.text() === 'History')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Outbox pending')
  expect(view.text()).toContain('2')
  view.unmount()
})
