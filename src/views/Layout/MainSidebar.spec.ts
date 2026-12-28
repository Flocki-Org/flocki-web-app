import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { provideNavigationMenu } from '@/composables/useNavigationMenu'
import { accessIdentity } from '@/accessSession'
import { RouterLinkStub } from '@vue/test-utils'
import MainSidebar from './MainSidebar.vue'

const { get, put, close } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), close: vi.fn() }))
vi.mock('@/axios', () => ({ axios: { get, put } }))
vi.mock('@/accessSession', () => ({ accessIdentity: ref({ user: { id: 1 } }), canOpenRoute: () => true }))
vi.mock('@/composables/useSidebar', () => ({ useSidebar: () => ({ isOpen: ref(true), close }) }))
vi.mock('@/imageUtils', () => ({ getFullImageUrl: () => '/demo-logo.png' }))
vi.mock('vue-router', () => ({ useRoute: () => ({ name: 'songs', path: '/worship', params: {} }) }))

it('keeps the ministry Groups and Roster links under Worship without the old Worship Group shortcut', async () => {
  get.mockImplementation((path: string) => Promise.resolve({ data: path.endsWith('menu-order')
    ? { sections: [{ key: 'worship', links: ['ministry-12-roster'], pinned: true }] }
    : [{ id: 12, name: 'Worship', worship: true, groups: [{ id: 9 }, { id: 10 }], events: true, tasks: true, roster: true, ministryMap: true }] }))
  const Shell = defineComponent({ setup() { provideNavigationMenu(); return () => h(MainSidebar) } })
  const view = mount(Shell, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  await flushPromises()
  const worship = view.findAll('[aria-label="Main navigation"] ul.tree > li').find(row => row.find('[aria-expanded="true"]').exists() && row.get('[aria-expanded="true"]').text() === 'Worship')
  expect(worship).toBeDefined()
  expect(view.get('[aria-label="Main navigation"] ul.tree > li:first-child').text()).toBe('Dashboard')
  expect(view.findAll('.group-heading').map(heading => heading.text())).toEqual(['Personal', 'Church', 'Administration'])
  expect(worship!.element.closest('.sidebar-group')?.querySelector('h2')?.textContent).toBe('Church')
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
  const sections = view.findAll('[aria-label="Main navigation"] ul.tree > li')
  const section = (title: string) => sections.find(row => row.find('button').exists() && row.get('button').text() === title)!
  for (const name of ['People', 'Ministries', 'Events', 'Services', 'Settings']) {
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
    ? { sections: [{ key: 'ministry-23', links: [], pinned: true }, { key: 'ministry-24', links: [], pinned: true }] }
    : [{ id: 23, name: 'Sunday welcome', ministryType: 'hospitality', icon: null, groups: [], overview: true },
       { id: 24, name: 'Facilities', ministryType: 'maintenance', icon: 'heart', groups: [], overview: true }] }))
  const Shell = defineComponent({ setup() { provideNavigationMenu(); return () => h(MainSidebar) } })
  const view = mount(Shell, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  await flushPromises()
  const row = (name: string) => view.findAll('[aria-label="Main navigation"] ul.tree > li').find(item => item.find('button').exists() && item.get('button').text() === name)!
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
  expect(get).toHaveBeenCalledWith('/ministry-rosters/mine', { params: { count_only: true }, timeout: 30000 })
  expect(get).toHaveBeenCalledWith('/attendance/outstanding', { params: { count_only: true }, timeout: 30000 })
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

it('renders permitted basic links immediately and retries the startup 503s without a reload', async () => {
  vi.useFakeTimers()
  const requests = new Map<string, number>()
  get.mockImplementation(async (path: string) => {
    requests.set(path, (requests.get(path) ?? 0) + 1)
    if (requests.get(path) === 1) throw { response: { status: 503 } }
    if (path === '/navigation/pinned-ministries') return { data: [{ id: 44, name: 'Youth ministry', groups: [], overview: true }] }
    if (path === '/navigation/menu-order') return { data: { sections: [{ key: 'ministry-44', links: [], pinned: true }] } }
    if (path === '/notification-rules') return { data: { canManage: true } }
    return { data: { count: 2 } }
  })
  const Shell = defineComponent({ setup() { provideNavigationMenu(); return () => h(MainSidebar) } })
  const view = mount(Shell, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  try {
    await flushPromises()
    expect(view.get('[aria-label="Main navigation"]').text()).toContain('Dashboard')
    expect(view.text()).not.toContain('Youth ministry')
    expect(view.text()).toContain('Loading additional navigation')
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(view.get('[aria-label="Main navigation"] ul.tree > li:first-child').text()).toBe('Dashboard')
    expect(view.findAll('.group-heading').map(heading => heading.text())).toEqual(['Personal', 'Church', 'Administration'])
    expect(view.text()).toContain('Youth ministry')
    expect(view.get('[aria-label="2 assignments awaiting reply"]').text()).toBe('2')
    expect(view.get('[aria-label="2 attendance registers outstanding"]').text()).toBe('2')
    expect(view.get('[aria-label="2 tasks outstanding"]').text()).toBe('2')
    expect(view.text()).not.toContain('Some navigation information could not load')
    expect([...requests.values()]).toEqual([2, 2, 2, 2, 2, 2])
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})

it('offers a recovery action after bounded retries and never retries an access denial automatically', async () => {
  vi.useFakeTimers()
  const requests = new Map<string, number>()
  let recovered = false
  get.mockImplementation(async (path: string) => {
    requests.set(path, (requests.get(path) ?? 0) + 1)
    if (path === '/navigation/pinned-ministries') {
      if (!recovered) throw { response: { status: 503 } }
      return { data: [{ id: 45, name: 'Back online', groups: [], overview: true }] }
    }
    if (path === '/navigation/menu-order') return { data: { sections: [] } }
    if (path === '/notification-rules') return { data: { canManage: false } }
    if (path === '/attendance/outstanding') throw { response: { status: 403 } }
    return { data: { count: 1 } }
  })
  const Shell = defineComponent({ setup() { provideNavigationMenu(); return () => h(MainSidebar) } })
  const view = mount(Shell, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  try {
    await flushPromises()
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    expect(requests.get('/navigation/pinned-ministries')).toBe(3)
    expect(requests.get('/attendance/outstanding')).toBe(1)
    expect(view.text()).toContain('Some navigation information could not load')
    expect(view.get('[aria-label="Main navigation"]').text()).toContain('Dashboard')
    expect(view.find('[aria-label$="attendance registers outstanding"]').exists()).toBe(false)
    recovered = true
    await view.findAll('button').find(b => b.text() === 'Retry')!.trigger('click')
    await flushPromises()
    await view.findAll('button').find(b => b.text() === 'Ministries')!.trigger('click')
    expect(view.text()).toContain('Back online')
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})

it('keeps unpinned ministries nested; pins and unpins a shortcut without losing its nested links', async () => {
  const catalog = [{ id: 8, name: 'Bible Study', overview: true, events: true, groups: [], ministryMap: true },
    { id: 9, name: 'Hospitality', overview: true, groups: [] }]
  let saved = { sections: [] as any[] }
  get.mockImplementation(async (path: string) => ({ data: path.endsWith('menu-order') ? saved :
    path === '/navigation/pinned-ministries' ? catalog : { count: 0 } }))
  put.mockImplementation(async (_path, payload) => { saved = payload; return { data: payload } })
  const Shell = defineComponent({ setup() { provideNavigationMenu(); return () => h(MainSidebar) } })
  const view = mount(Shell, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
  await flushPromises()
  const top = () => view.findAll('[aria-label="Main navigation"] ul.tree > li')
  expect(top().some(row => row.find('button').exists() && row.get('button').text() === 'Bible Study')).toBe(false)
  const root = top().find(row => row.find('button').exists() && row.get('button').text() === 'Ministries')!
  await root.get('button').trigger('click')
  const bible = root.findAll('button').find(b => b.text() === 'Bible Study')!
  await bible.trigger('click')
  expect(root.findAllComponents(RouterLinkStub).some(link => link.text() === 'Address map')).toBe(true)
  await root.get('button[aria-label="Pin Bible Study"]').trigger('click')
  await flushPromises()
  expect(saved.sections.find(row => row.key === 'ministry-8')).toEqual({ key: 'ministry-8', links: ['ministry-8-groups', 'ministry-8-events', 'ministry-8-map'], pinned: true })
  expect(top()[0]!.text()).toBe('Dashboard')
  const shortcut = top().find(row => row.find('button').exists() && row.get('button').text() === 'Bible Study')!
  expect(shortcut.exists()).toBe(true)
  expect(root.get('button[aria-label="Unpin Bible Study"]').attributes('aria-pressed')).toBe('true')
  await shortcut.get('button[aria-label="Unpin Bible Study"]').trigger('click')
  await flushPromises()
  expect(top().some(row => row.find('button').exists() && row.get('button').text() === 'Bible Study')).toBe(false)
  expect(root.find('button[aria-label="Pin Bible Study"]').exists()).toBe(true)
  view.unmount()
})
