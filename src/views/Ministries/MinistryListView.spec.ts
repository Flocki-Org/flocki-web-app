import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { setAccessIdentity } from '@/accessSession'
import MinistryListView from './MinistryListView.vue'

afterEach(() => setAccessIdentity(null))

const featureBox = (view: ReturnType<typeof mount>, label: string) => {
  const row = view.findAll('label').find(item => item.text().includes(label))
  if (!row) throw new Error(`Missing ${label} setting`)
  return row.get('input[type="checkbox"]').element as HTMLInputElement
}

it('leaves Events off for a new ministry and turns them on only for Bible Study', async () => {
  setAccessIdentity({
    user: { id: 1, firstName: 'Pat', lastName: 'Smith', email: 'pat@example.org' },
    grants: [
      { permission: 'departments.view', scope: 'global' },
      { permission: 'departments.create', scope: 'global' },
    ],
    roles: [], superadmin: false,
  })
  const get = vi.fn(async (url: string) => ({
    data: url === '/departments/types'
      ? [
          { key: 'hospitality', label: 'Hospitality', inUse: false },
          { key: 'bible-study', label: 'Bible Study', inUse: false },
          { key: 'worship', label: 'Worship', inUse: false },
          { key: 'maintenance', label: 'Maintenance', inUse: false },
        ]
      : [],
  }))
  const empty = { template: '<div />' }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'ministries', path: '/ministries', component: MinistryListView },
    { name: 'ministry', path: '/ministries/:id', component: empty },
  ] })
  await router.push('/ministries')
  const view = mount(MinistryListView, { global: { plugins: [router], provide: { axios: { get } },
    stubs: {
      Dialog: { props: ['show'], template: '<div v-if="show"><slot /></div>' },
      PersonSearch: true, Toaster: true, MinistryIconPicker: true,
    } } })
  await flushPromises()
  await view.get('button').trigger('click')
  await flushPromises()

  expect(featureBox(view, 'Events').checked).toBe(false)
  expect(featureBox(view, 'Roster').checked).toBe(false)
  expect(featureBox(view, 'Address map').checked).toBe(false)
  expect(featureBox(view, 'Tasks').checked).toBe(false)

  const type = view.get('select')
  await type.setValue('hospitality')
  expect(featureBox(view, 'Events').checked).toBe(false)

  await type.setValue('bible-study')
  expect(featureBox(view, 'Events').checked).toBe(true)

  await type.setValue('worship')
  expect(featureBox(view, 'Events').checked).toBe(false)
  expect(featureBox(view, 'Tasks').checked).toBe(false)

  await type.setValue('maintenance')
  expect(featureBox(view, 'Tasks').checked).toBe(true)
  expect(featureBox(view, 'Events').checked).toBe(false)
  view.unmount()
})
