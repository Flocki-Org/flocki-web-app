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
  const groups = [{ id: 7, name: 'All Studies Members', automatic: true, rosterable: false }, { id: 4, name: 'Monday' }, { id: 5, name: 'Tuesday' }, { id: 6, name: 'Friday' }]
  const get = vi.fn(async (url: string) => ({ data: url === '/groups' ? { items: [] } : { id: 1, name: 'Studies', groups } }))
  const empty = { template: '<div />' }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'ministries', path: '/ministries', component: empty },
    { name: 'ministry', path: '/ministries/:id', component: MinistryView },
    { name: 'ministry-events', path: '/ministries/:ministryId/events', component: empty },
    { name: 'group', path: '/groups/:id', component: empty },
  ] })
  await router.push('/ministries/1')
  const view = mount(MinistryView, { global: { plugins: [router], provide: { axios: { get } },
    stubs: { PersonSearch: true, Dialog: true, Toaster: true } } })
  await flushPromises()
  expect(view.get('a.app-link-btn[href="/groups/4"]').text()).toContain('Manage members')
  expect(view.get('a.app-link-btn[href="/groups/5"]').text()).toContain('View members')
  expect(view.find('a[href="/groups/6"]').exists()).toBe(false)

  setAccessIdentity({ ...identity, grants: ['groups.view', 'groups.edit', 'departments.edit'].map(permission => ({ permission, scope: 'global' })) })
  await flushPromises()
  expect(view.text()).toContain('Automatic')
  expect(view.get('a.app-link-btn[href="/groups/7"]').text()).toContain('View members')
  expect(view.find('[aria-label="Remove All Studies Members from ministry"]').exists()).toBe(false)
  expect(view.find('[aria-label="Remove Monday from ministry"]').exists()).toBe(true)
  const manage = view.get('a.app-link-btn[href="/groups/6"]')
  expect(manage.text()).toContain('Manage members')
  await manage.trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.fullPath).toBe('/groups/6')
  view.unmount()
})

it('lets leaders browse compact group lists or search the unique list of members', async () => {
  setAccessIdentity({
    user: { id: 1, firstName: 'Pat', lastName: 'Smith', email: 'pat@example.org' },
    grants: [{ permission: 'departments.view', scope: 'global' }], roles: [], superadmin: false,
  })
  const people = [{ personId: 1, firstName: 'Amelia', lastName: 'Adams' },
    { personId: 2, firstName: 'Benjamin', lastName: 'Baker' }]
  const get = vi.fn(async (url: string) => ({ data: url === '/groups' ? { items: [] } : {
    id: 1, name: 'Bible Study',
    groups: [{ id: 4, name: 'Cedar', memberCount: 2, members: people }], members: people,
  } }))
  const empty = { template: '<div />' }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'ministries', path: '/ministries', component: empty },
    { name: 'ministry', path: '/ministries/:id', component: MinistryView },
    { name: 'ministry-events', path: '/ministries/:ministryId/events', component: empty },
  ] })
  await router.push('/ministries/1')
  const view = mount(MinistryView, { global: { plugins: [router], provide: { axios: { get } },
    stubs: { PersonSearch: true, Dialog: true, Toaster: true } } })
  await flushPromises()
  expect(view.get('summary').text()).toContain('2 members')
  expect(view.get('details').attributes('open')).toBeUndefined()
  await view.get('[aria-label="Find a group or member"]').setValue('baker')
  expect(view.get('summary').text()).toContain('Cedar')
  await view.get('[aria-label="Find a group or member"]').setValue('absent')
  expect(view.text()).toContain('No matching groups')
  const members = view.findAll('button').find(button => button.text().startsWith('All members'))
  await members?.trigger('click')
  expect(view.find('summary').exists()).toBe(false)
  await view.get('input[type=search]').setValue('baker ben')
  expect(view.text()).toContain('1 match')
  expect(view.text()).toContain('Benjamin Baker')
  expect(view.text()).not.toContain('Amelia Adams')
  await view.get('input[type=search]').setValue('no result')
  expect(view.text()).toContain('No members match that name.')
  view.unmount()
})

it('links to Events as its own ministry page and keeps the address map available without address permission', async () => {
  setAccessIdentity({
    user: { id: 1, firstName: 'Pat', lastName: 'Smith', email: 'pat@example.org' },
    grants: [{ permission: 'departments.view', scope: 'global' }], roles: [], superadmin: false,
  })
  const get = vi.fn(async (url: string) => ({ data: url === '/groups' ? { items: [] } : {
    id: 1, name: 'Bible Study', addressMapEnabled: true, eventsEnabled: true, groups: [], members: [],
  } }))
  const empty = { template: '<div />' }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'ministries', path: '/ministries', component: empty },
    { name: 'ministry', path: '/ministries/:id', component: MinistryView },
    { name: 'ministry-events', path: '/ministries/:ministryId/events', component: empty },
    { name: 'ministry-address-map', path: '/ministries/:ministryId/address-map/:groupId?', component: empty },
  ] })
  await router.push('/ministries/1')
  const view = mount(MinistryView, { global: { plugins: [router], provide: { axios: { get } },
    stubs: { PersonSearch: true, Dialog: true, Toaster: true } } })
  await flushPromises()
  expect(view.findAll('button').some(button => button.text() === 'Events')).toBe(false)
  expect(view.get('a.app-link-btn[href="/ministries/1/events"]').text()).toContain('Events')
  expect(view.get('a.app-link-btn[href="/ministries/1/address-map"]').text()).toContain('Address map')
  view.unmount()
})

it('recovers a failed ministry request and shows setup only for the coordinated ministry', async () => {
  const get = vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValue({ data: {
    id: 7, name: 'Music', ministryType: 'worship', rosterEnabled: true, groups: [],
  } })
  const identity: AccessIdentity = {
    user: { id: 1, firstName: 'Pat', lastName: 'Smith', email: 'pat@example.org' },
    grants: [], roles: [], superadmin: false, ledMinistryIds: [8],
  }
  setAccessIdentity(identity)
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'ministry', path: '/ministries/:id', component: MinistryView },
  ] })
  await router.push('/ministries/7')
  const view = mount(MinistryView, { global: { plugins: [router], provide: { axios: { get } },
    stubs: { RouterLink: true, PersonSearch: true, Dialog: true, Toaster: true } } })
  await flushPromises()
  await view.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(view.get('h1').text()).toContain('Music')
  expect(view.find('[aria-label="Coordinator setup"]').exists()).toBe(false)
  setAccessIdentity({ ...identity, ledMinistryIds: [7] })
  await flushPromises()
  expect(view.find('[aria-label="Coordinator setup"]').exists()).toBe(false)
  expect(view.getComponent({ name: 'CoordinatorSetup' }).props('canConfigure')).toBe(true)
  view.unmount()
})
