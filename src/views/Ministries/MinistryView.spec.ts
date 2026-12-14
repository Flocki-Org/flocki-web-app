import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { type AccessIdentity, setAccessIdentity } from '@/accessSession'
import MinistryView from './MinistryView.vue'

afterEach(() => setAccessIdentity(null))

it('links to member management or viewing according to access to each group', async () => {
  const identity: AccessIdentity = {
    user: { id: 1, firstName: 'Pat', lastName: 'Smith', email: 'pat@example.org' },
    grants: [{ permission: 'departments.view', scope: 'global' }], roles: [], superadmin: false,
    administeredGroupIds: [4], ledStudyIds: [5],
  }
  setAccessIdentity(identity)
  const groups = [{ id: 4, name: 'Monday' }, { id: 5, name: 'Tuesday' }, { id: 6, name: 'Friday' }]
  const get = vi.fn(async (url: string) => ({ data: url === '/groups' ? { items: [] } : { id: 1, name: 'Studies', groups } }))
  const empty = { template: '<div />' }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'ministries', path: '/ministries', component: empty },
    { name: 'ministry', path: '/ministries/:id', component: MinistryView },
    { name: 'group', path: '/groups/:id', component: empty },
  ] })
  await router.push('/ministries/1')
  const view = mount(MinistryView, { global: { plugins: [router], provide: { axios: { get } },
    stubs: { PersonSearch: true, Dialog: true, Toaster: true } } })
  await flushPromises()
  expect(view.get('a.app-link-btn[href="/groups/4"]').text()).toContain('Manage members')
  expect(view.get('a.app-link-btn[href="/groups/5"]').text()).toContain('View members')
  expect(view.find('a[href="/groups/6"]').exists()).toBe(false)

  setAccessIdentity({ ...identity, grants: ['groups.view', 'groups.edit'].map(permission => ({ permission, scope: 'global' })) })
  await flushPromises()
  const manage = view.get('a.app-link-btn[href="/groups/6"]')
  expect(manage.text()).toContain('Manage members')
  await manage.trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.fullPath).toBe('/groups/6')
  view.unmount()
})
