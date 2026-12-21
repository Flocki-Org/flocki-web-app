import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { expect, it, vi } from 'vitest'
import MinistryTasksView from './MinistryTasksView.vue'

it('shows the ministry board and lets a member move a card', async () => {
  const put = vi.fn(async () => ({ data: {} }))
  const get = vi.fn(async (url: string) => {
    if (url === '/departments/4') return { data: { id: 4, name: 'Buildings', tasksEnabled: true } }
    if (url === '/ministry-tasks/4') return { data: {
      ministryId: 4, name: 'Buildings', canManage: false, canMove: true,
      columns: [{ id: 1, name: 'To Do', position: 0 }, { id: 2, name: 'In Progress', position: 1 }, { id: 3, name: 'Done', position: 2 }],
      cards: [{ id: 9, columnId: 1, title: 'Fix the hall light', description: '', assigneePersonId: null, assigneeName: null, dueOn: null, position: 0, version: 1 }],
      people: [],
    } }
    return { data: [] }
  })
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'ministry', path: '/ministries/:id', component: { template: '<div />' } },
    { name: 'ministry-tasks', path: '/ministries/:ministryId/tasks', component: MinistryTasksView },
  ] })
  await router.push('/ministries/4/tasks')
  const view = mount(MinistryTasksView, { global: { plugins: [router], provide: { axios: { get, put, post: vi.fn() } } } })
  await flushPromises()
  expect(view.text()).toContain('To Do')
  expect(view.text()).toContain('In Progress')
  expect(view.text()).toContain('Done')
  expect(view.text()).toContain('Fix the hall light')
  expect(view.text()).not.toContain('Add task')
  await view.get('article.card').trigger('click')
  await flushPromises()
  const column = view.get('dialog select')
  await column.setValue('2')
  await flushPromises()
  expect(put).toHaveBeenCalledWith('/ministry-tasks/4/cards/9', { columnId: 2, version: 1 })
  view.unmount()
})
