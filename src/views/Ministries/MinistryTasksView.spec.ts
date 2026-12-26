import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import MinistryTasksView from './MinistryTasksView.vue'
import type { Board } from './ministryTasks'

const rulesApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }))
vi.mock('@/axios', () => ({ axios: rulesApi }))

const card = {
  id: 9, columnId: 1, title: 'Fix the hall light', description: 'Use an LED bulb',
  assigneePersonId: 5, assigneeName: 'Jo Smith', dueOn: '2026-12-21', position: 0, version: 1,
}

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
  document.body.replaceChildren()
})

async function setup(canManage = false, tasksEnabled = true) {
  const board: Board = {
    ministryId: 4, name: 'Buildings', canManage, canMove: true,
    columns: [{ id: 1, name: 'To Do', position: 0, marksCompleted: false }, { id: 2, name: 'In Progress', position: 1, marksCompleted: false }, { id: 3, name: 'Done', position: 2, marksCompleted: true }],
    cards: [{ ...card }, { ...card, id: 10, title: 'Paint the wall', description: '', assigneeName: null, assigneePersonId: null }],
    people: [{ id: 5, name: 'Jo Smith' }],
  }
  const get = vi.fn(async (url: string) => {
    if (url === '/departments/4') return { data: { tasksEnabled } }
    if (url === '/ministry-tasks/4') return { data: board }
    return { data: [] }
  })
  const put = vi.fn().mockResolvedValue({ data: { ...card, columnId: 2, version: 2 } })
  const post = vi.fn()
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'ministry', path: '/ministries/:id', component: { template: '<div />' } },
    { name: 'ministry-tasks', path: '/ministries/:ministryId/tasks', component: MinistryTasksView },
  ] })
  await router.push('/ministries/4/tasks')
  const view = mount(MinistryTasksView, {
    attachTo: document.body, global: { plugins: [router], provide: { axios: { get, put, post } } },
  })
  await flushPromises()
  return { view, get, put, post, router, board }
}

it('redirects disabled ministries without loading tasks', async () => {
  const { view, get, router } = await setup(false, false)
  expect(router.currentRoute.value.name).toBe('ministry')
  expect(get).toHaveBeenCalledTimes(1)
  view.unmount()
})

it('shows task details and lets a member move a card without editing it', async () => {
  const { view, put } = await setup()
  expect(view.findAll('h2').map(h => h.text())).toEqual(['To Do', 'In Progress', 'Done'])
  expect(view.text()).not.toContain('Add task')
  expect(view.text()).not.toContain('Open in Trello')
  expect(view.find('.actions').exists()).toBe(false)
  await view.get('button.card').trigger('click')
  await flushPromises()
  const dialog = view.get('dialog')
  expect(dialog.text()).toContain('Jo Smith')
  expect(dialog.text()).toContain('21 December 2026')
  expect(dialog.text()).not.toContain('Edit task')
  await dialog.get('select').setValue('2')
  await flushPromises()
  expect(put).toHaveBeenCalledWith('/ministry-tasks/4/cards/9', { columnId: 2, version: 1 })
  expect(view.get('[aria-label="In Progress"] .card').text()).toContain(card.title)
  view.unmount()
})

it('targets only the hovered column, ignores a same-column drop and keeps cards on failed moves', async () => {
  const { view, put } = await setup()
  const task = view.get('.card')
  await task.trigger('dragstart')
  await view.get('.lane').trigger('drop')
  expect(put).not.toHaveBeenCalled()
  put.mockRejectedValueOnce({ response: { data: { detail: 'Task changed' } } })
  await task.trigger('dragstart')
  const destination = view.get('[aria-label="In Progress"]')
  await destination.trigger('dragover')
  expect(view.findAll('.lane.drop')).toHaveLength(1)
  expect(destination.classes()).toContain('drop')
  await destination.trigger('drop')
  await flushPromises()
  expect(view.get('[role="alert"]').text()).toContain('Task changed')
  expect(view.get('.lane').text()).toContain(card.title)
  expect(view.find('.drop').exists()).toBe(false)
  view.unmount()
})

it('remembers compact mode and searches hidden detail and assignee fields', async () => {
  const { view } = await setup()
  expect(view.get('.preview').text()).toBe(card.description)
  await view.get('.modes button').trigger('click')
  expect(view.find('.preview').exists()).toBe(false)
  expect(view.get('.avatar').text()).toBe('JS')
  for (const term of ['LED', 'smith']) {
    await view.get('input[type=search]').setValue(term)
    expect(view.findAll('.card')).toHaveLength(1)
    expect(view.get('.count').text()).toBe('1')
  }
  view.unmount()
  const next = await setup()
  expect(next.view.get('.modes button').attributes('aria-pressed')).toBe('true')
  next.view.unmount()
})

it('creates directly in the chosen column and retains input after an error', async () => {
  const { view, post } = await setup(true)
  await view.get('[aria-label="Add task to Done"]').trigger('click')
  const form = view.get('dialog form')
  await form.get('input').setValue('  Hang sign  ')
  post.mockRejectedValueOnce(new Error())
  await form.trigger('submit')
  await flushPromises()
  expect(view.get('dialog [role="alert"]').text()).toContain("Couldn't save")
  expect(form.get('input').element.value).toContain('Hang sign')
  post.mockResolvedValueOnce({ data: { ...card, id: 11, title: 'Hang sign', columnId: 3 } })
  await form.trigger('submit')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/ministry-tasks/4/cards', {
    title: 'Hang sign', columnId: 3, assigneePersonId: null, dueOn: null, description: '',
  })
  expect(view.get('[aria-label="Done"] .card').text()).toContain('Hang sign')
  expect(view.find('dialog').exists()).toBe(false)
  view.unmount()
})

it('does not re-position a task on a title-only edit and saves column and title edits together', async () => {
  const { view, put } = await setup(true)
  await view.get('.card').trigger('click')
  await view.get('.controls button').trigger('click')
  const form = view.get('dialog form')
  await form.get('input').setValue('New title')
  put.mockRejectedValueOnce(new Error())
  await form.trigger('submit')
  await flushPromises()
  expect(put.mock.calls[0]?.[1]).not.toHaveProperty('columnId')
  await form.get('label > select:not(.fields select)').setValue('2')
  expect(put).toHaveBeenCalledTimes(1)
  await form.trigger('submit')
  await flushPromises()
  expect(put).toHaveBeenLastCalledWith('/ministry-tasks/4/cards/9',
    expect.objectContaining({ title: 'New title', columnId: 2, version: 1 }))
  view.unmount()
})

it('keeps a card accessible on comment load failure and retries posting without losing the draft', async () => {
  const { view, get, post } = await setup()
  get.mockRejectedValueOnce(new Error())
  await view.get('.card').trigger('click')
  await flushPromises()
  expect(view.get('dialog [role="alert"]').text()).toContain("Couldn't load comments")
  await view.get('dialog [role="alert"] button').trigger('click')
  await flushPromises()
  const draft = view.get('textarea')
  await draft.setValue('Ordered bulbs')
  post.mockRejectedValueOnce(new Error())
  await view.get('.comment-form').trigger('submit')
  await flushPromises()
  expect(draft.element.value).toBe('Ordered bulbs')
  post.mockResolvedValueOnce({ data: { id: 1, author: 'Jo Smith', body: 'Ordered bulbs', at: '2026-12-20T10:00:00Z' } })
  await view.get('.comment-form').trigger('submit')
  await flushPromises()
  expect(view.get('dialog article').text()).toContain('Ordered bulbs')
  expect(draft.element.value).toBe('')
  view.unmount()
})

it('lets a manager open column notification rules from the column menu', async () => {
  const { view } = await setup(true)
  rulesApi.get.mockResolvedValue({ data: {
    canManage: true, admin: true, types: [{ key: 'ministry_task.column_entered', label: 'Column entered', scopeKind: 'global', filterKinds: [] }],
    taskColumns: [{ id: 1, ministryId: 4, label: 'Buildings / To Do' }],
    rules: [], people: [], groups: [], channels: [],
  } })
  await view.get('[aria-label="Options for To Do"]').trigger('click')
  await view.get('button.rules').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('To Do rules')
  expect(view.text()).toContain('Column notifications')
  view.unmount()
})

it('creates and renames a column without affecting its cards', async () => {
  const { view, post, put } = await setup(true)
  await view.get('.add-column').trigger('click')
  await view.get('dialog input').setValue('Waiting')
  await view.get('dialog input[type=checkbox]').setValue(true)
  post.mockResolvedValueOnce({ data: { id: 4, name: 'Waiting', position: 3, marksCompleted: true } })
  await view.get('dialog form').trigger('submit')
  await flushPromises()
  expect(post).toHaveBeenCalledWith('/ministry-tasks/4/columns', { name: 'Waiting', marksCompleted: true })
  expect(view.get('[aria-label="Waiting"]').text()).toContain('No tasks yet')
  expect(view.find('dialog').exists()).toBe(false)
  await view.get('[aria-label="Options for To Do"]').trigger('click')
  await view.get('.options button').trigger('click')
  await view.get('dialog input').setValue('Planned')
  put.mockResolvedValueOnce({ data: { id: 1, name: 'Planned', position: 0, marksCompleted: false } })
  await view.get('dialog form').trigger('submit')
  await flushPromises()
  expect(put).toHaveBeenCalledWith('/ministry-tasks/4/columns/1', { name: 'Planned' })
  expect(view.get('[aria-label="Planned"]').text()).toContain(card.title)
  view.unmount()
})

it('shows Trello status on mapped cards and the dialog without warning on local-only tasks', async () => {
  const board: Board = {
    ministryId: 4, name: 'Music', canManage: true, canMove: true,
    columns: [{ id: 1, name: 'To Do', position: 0, marksCompleted: false }, { id: 2, name: 'Waiting', position: 1, marksCompleted: false }],
    cards: [
      { ...card, trello: { status: 'synced', url: 'https://trello.com/c/cardHymn' } },
      { ...card, id: 10, title: 'Queue lights', trello: { status: 'pending' } },
      { ...card, id: 11, title: 'Title clash', trello: { status: 'conflict', url: 'https://trello.com/c/cardClash' } },
      { ...card, id: 12, title: 'Create failed', trello: { status: 'failed', url: 'https://trello.com/c/cardFail' } },
      { ...card, id: 13, title: 'Moved out', columnId: 2, trello: { status: 'outside_scope', url: 'https://trello.com/c/cardOut' } },
      { ...card, id: 14, title: 'Local only', columnId: 2 },
    ],
    people: [{ id: 5, name: 'Jo Smith' }],
  }
  const get = vi.fn(async (url: string) => {
    if (url === '/departments/4') return { data: { tasksEnabled: true } }
    if (url === '/ministry-tasks/4') return { data: board }
    if (url.endsWith('/comments')) return { data: [] }
    return { data: [] }
  })
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'ministry', path: '/ministries/:id', component: { template: '<div />' } },
    { name: 'ministry-tasks', path: '/ministries/:ministryId/tasks', component: MinistryTasksView },
  ] })
  await router.push('/ministries/4/tasks')
  const view = mount(MinistryTasksView, {
    attachTo: document.body, global: { plugins: [router], provide: { axios: { get, put: vi.fn(), post: vi.fn() } } },
  })
  await flushPromises()
  const cards = view.findAll('.card')
  expect(cards[0]!.text()).toContain('Synced with Trello')
  expect(cards[0]!.text()).not.toContain('Open in Trello')
  expect(view.get('a.trello-card-link').attributes('href')).toBe('https://trello.com/c/cardHymn')
  expect(cards[1]!.text()).toContain('Trello sync pending')
  expect(cards[1]!.element.parentElement?.querySelector('a.trello-card-link')).toBeNull()
  expect(cards[2]!.text()).toContain('Trello conflict')
  expect(cards[3]!.text()).toContain('Trello sync failed')
  expect(cards[4]!.text()).toContain('Outside Trello scope')
  expect(cards[5]!.text()).not.toContain('Trello')
  expect(cards[5]!.text()).not.toContain('Open in Trello')
  expect(new Set(view.findAll('.trello-status').map(node => node.attributes('data-status')))).toEqual(
    new Set(['synced', 'pending', 'conflict', 'failed', 'outside_scope']),
  )
  await cards[0]!.trigger('click')
  await flushPromises()
  const dialog = view.get('dialog')
  expect(dialog.text()).toContain('Synced with Trello')
  expect(dialog.get('a.trello-open').attributes('href')).toBe('https://trello.com/c/cardHymn')
  expect(dialog.get('a.trello-open').text()).toBe('Open in Trello')
  view.unmount()
})

it('lets managers toggle completion without renaming the column', async () => {
  const { view, put } = await setup(true)
  const done = view.get('[aria-label="Done"]')
  expect(done.find('[aria-label="Marks task as completed"]').exists()).toBe(true)
  await done.get('.actions button').trigger('click')
  await done.get('.options button').trigger('click')
  const checkbox = view.get<HTMLInputElement>('dialog input[type=checkbox]')
  expect(checkbox.element.checked).toBe(true)
  await checkbox.setValue(false)
  put.mockResolvedValueOnce({ data: { id: 3, name: 'Done', position: 2, marksCompleted: false } })
  await view.get('dialog form').trigger('submit')
  await flushPromises()
  expect(put).toHaveBeenCalledWith('/ministry-tasks/4/columns/3', { marksCompleted: false })
  expect(done.find('[aria-label="Marks task as completed"]').exists()).toBe(false)
  view.unmount()
})

it('refreshes pending Trello badges in place, keeps the search and stops polling after sync', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const next = await setup()
  const { view: boardView, get: boardGet, put: boardPut, board } = next
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  let unmounted = false
  try {
    boardPut.mockResolvedValueOnce({ data: { ...card, columnId: 2, version: 2, trello: { status: 'pending' } } })
    await boardView.get('input[type=search]').setValue('hall')
    await boardView.get('.card').trigger('dragstart')
    await boardView.get('[aria-label="In Progress"]').trigger('drop')
    await flushPromises()
    expect(boardView.get('.card').text()).toContain('Trello sync pending')
    const fresh: Board = {
      ...board,
      cards: [{ ...card, columnId: 2, version: 2, trello: { status: 'synced', url: 'https://trello.com/c/cardHymn' } }],
    }
    boardGet.mockResolvedValueOnce({ data: fresh })
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()
    expect(boardView.get('.card').text()).toContain('Synced with Trello')
    expect(boardView.get<HTMLInputElement>('input[type=search]').element.value).toBe('hall')
    const requests = boardGet.mock.calls.length
    await vi.advanceTimersByTimeAsync(10000)
    expect(boardGet.mock.calls).toHaveLength(requests)
    boardView.unmount()
    unmounted = true
    await vi.advanceTimersByTimeAsync(10000)
    expect(boardGet.mock.calls).toHaveLength(requests)
  } finally {
    if (!unmounted) boardView.unmount()
    hidden.mockRestore()
  }
})
