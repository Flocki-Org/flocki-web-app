import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { provideNavigationMenu } from '@/composables/useNavigationMenu'
import { accessIdentity } from '@/accessSession'
import { RouterLinkStub } from '@vue/test-utils'
import MainSidebar from './MainSidebar.vue'

const { get, close } = vi.hoisted(() => ({ get: vi.fn(), close: vi.fn() }))
vi.mock('@/axios', () => ({ axios: { get } }))
vi.mock('@/accessSession', () => ({ accessIdentity: ref({ user: { id: 1 } }), canOpenRoute: () => true }))
vi.mock('@/composables/useSidebar', () => ({ useSidebar: () => ({ isOpen: ref(true), close }) }))
vi.mock('@/imageUtils', () => ({ getFullImageUrl: () => '/demo-logo.png' }))
vi.mock('vue-router', () => ({ useRoute: () => ({ name: 'songs', path: '/worship', params: {} }) }))

it('keeps the ministry Groups and Roster links under Worship without the old Worship Group shortcut', async () => {
  get.mockImplementation((path: string) => Promise.resolve({ data: path.endsWith('menu-order')
    ? { sections: [{ key: 'worship', links: ['ministry-12-roster'] }] }
    : [{ id: 12, name: 'Worship', worship: true, groups: [{ id: 9 }, { id: 10 }], events: true, tasks: true, roster: true, ministryMap: true }] }))
  const Shell = defineComponent({ setup() { provideNavigationMenu(); return () => h(MainSidebar) } })
  const view = mount(Shell, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  await flushPromises()
  const worship = view.findAll('li').find(row => row.find('[aria-expanded="true"]').exists() && row.get('[aria-expanded="true"]').text() === 'Worship')
  expect(worship).toBeDefined()
  expect(view.get('ul[aria-label="Main navigation"] > li:first-child > button').text()).toBe('Worship')
  const links = worship!.findAllComponents(RouterLinkStub).map(link => ({ text: link.text(), to: link.props('to') }))
  expect(links[0]?.text).toBe('Roster')
  expect(links.filter(link => link.text === 'Groups')).toEqual([{
    text: 'Groups', to: { name: 'ministry-groups', params: { ministryId: 12 } },
  }])
  expect(links.find(link => link.text === 'Events')?.to).toEqual({ name: 'ministry-events', params: { ministryId: 12 } })
  expect(links.find(link => link.text === 'Ministry Tasks')?.to).toEqual({ name: 'ministry-tasks', params: { ministryId: 12 } })
  expect(links.find(link => link.text === 'Roster')?.to).toEqual({ name: 'ministry-schedule', params: { id: 12 } })
  expect(links.find(link => link.text === 'Address map')?.to).toEqual({ name: 'ministry-address-map', params: { ministryId: 12 } })
  expect(links.some(link => link.text === 'Song library')).toBe(true)
  expect(links.some(link => /worship group/i.test(link.text))).toBe(false)
  view.unmount()
})

it('toggles section buttons without closing the drawer, and keeps Venues only under Events', async () => {
  close.mockClear()
  get.mockImplementation(async (path: string) => ({ data: path.endsWith('menu-order')
    ? { sections: [{ key: 'settings', links: ['venue-settings', 'menu-order'] }] }
    : [{ id: 12, name: 'Worship', worship: true, groups: [] }] }))
  const Shell = defineComponent({ setup() { provideNavigationMenu(); return () => h(MainSidebar) } })
  const view = mount(Shell, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  await flushPromises()
  const sections = view.findAll('ul[aria-label="Main navigation"] > li')
  const section = (title: string) => sections.find(row => row.find('button').exists() && row.get('button').text() === title)!
  for (const name of ['People', 'Worship', 'Ministries', 'Events', 'Services', 'Settings']) {
    const heading = section(name).get('button')
    const expanded = heading.attributes('aria-expanded')
    expect(heading.attributes()).not.toHaveProperty('to')
    await heading.trigger('click')
    expect(heading.attributes('aria-expanded')).toBe(expanded === 'true' ? 'false' : 'true')
    if (expanded === 'true') await heading.trigger('click')
  }
  expect(close).not.toHaveBeenCalled()
  expect(section('People').text()).not.toContain('My Tasks')
  const dashboard = sections.findIndex(item => item.text() === 'Dashboard')
  expect(sections[dashboard + 1]?.text()).toBe('My Tasks')
  expect(section('Settings').text()).not.toContain('Venues')
  const venues = section('Events').findAllComponents(RouterLinkStub).find(link => link.text() === 'Venues')!
  expect(venues.props('to')).toEqual({ name: 'venue-settings' })
  await venues.trigger('click')
  expect(close).toHaveBeenCalledTimes(1)
  expect(view.findAllComponents(RouterLinkStub).some(link => link.text() === 'Dashboard')).toBe(true)
  view.unmount()
})

it('renders a pinned ministry by stable type, with custom icon overrides intact', async () => {
  get.mockImplementation(async (path: string) => ({ data: path.endsWith('menu-order')
    ? { sections: [] }
    : [{ id: 23, name: 'Sunday welcome', ministryType: 'hospitality', icon: null, groups: [], overview: true },
       { id: 24, name: 'Facilities', ministryType: 'maintenance', icon: 'heart', groups: [], overview: true }] }))
  const Shell = defineComponent({ setup() { provideNavigationMenu(); return () => h(MainSidebar) } })
  const view = mount(Shell, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  await flushPromises()
  const row = (name: string) => view.findAll('ul[aria-label="Main navigation"] > li').find(item => item.text().includes(name))!
  expect(row('Sunday welcome').get('ministry-icon-stub').attributes('icon')).toBe('coffee')
  expect(row('Facilities').get('ministry-icon-stub').attributes('icon')).toBe('heart')
  view.unmount()
})

it('shows only outstanding counts, refreshes on successful changes and hides zero badges', async () => {
  get.mockImplementation(async (path: string) => ({ data:
    path.endsWith('menu-order') ? { sections: [] } :
      path === '/my-tasks' ? { count: 3 } :
      path === '/ministry-rosters/mine' ? { count: 2 } :
      path === '/attendance/outstanding' ? { count: 1 } : [] }))
  const Shell = defineComponent({ setup() { provideNavigationMenu(); return () => h(MainSidebar) } })
  const view = mount(Shell, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  await flushPromises()
  expect(view.get('[aria-label="3 tasks outstanding"]').text()).toBe('3')
  expect(view.get('[aria-label="2 assignments awaiting reply"]').text()).toBe('2')
  expect(view.get('[aria-label="1 attendance registers outstanding"]').text()).toBe('1')
  expect(get).toHaveBeenCalledWith('/ministry-rosters/mine', { params: { count_only: true }, timeout: 15000 })
  expect(get).toHaveBeenCalledWith('/attendance/outstanding', { params: { count_only: true }, timeout: 15000 })
  get.mockImplementation(async () => ({ data: { count: 0 } }))
  window.dispatchEvent(new CustomEvent('flocki-navigation-count-changed', { detail: 'my-assignments' }))
  window.dispatchEvent(new CustomEvent('flocki-navigation-count-changed', { detail: 'attendance' }))
  await flushPromises()
  expect(view.find('[aria-label$="assignments awaiting reply"]').exists()).toBe(false)
  expect(view.find('[aria-label$="attendance registers outstanding"]').exists()).toBe(false)
  expect(view.find('[aria-label="3 tasks outstanding"]').exists()).toBe(true)
  view.unmount()
})

it('ignores a stale count when the signed-in user changes', async () => {
  let resolveOld!: (value: unknown) => void
  const old = new Promise(resolve => { resolveOld = resolve })
  get.mockImplementation(async (path: string) => {
    if (path === '/ministry-rosters/mine') return accessIdentity.value?.user.id === 1 ? old : { data: { count: 1 } }
    return { data: path.endsWith('menu-order') ? { sections: [] } :
      path === '/attendance/outstanding' ? { count: 0 } : [] }
  })
  const Shell = defineComponent({ setup() { provideNavigationMenu(); return () => h(MainSidebar) } })
  const view = mount(Shell, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  await flushPromises()
  const previous = accessIdentity.value!
  accessIdentity.value = { ...previous, user: { ...previous.user, id: 2 } }
  await flushPromises()
  expect(view.get('[aria-label="1 assignments awaiting reply"]').text()).toBe('1')
  resolveOld({ data: { count: 9 } })
  await flushPromises()
  expect(view.find('[aria-label="9 assignments awaiting reply"]').exists()).toBe(false)
  view.unmount()
  accessIdentity.value = previous
})
