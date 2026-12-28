import type { VueDraggable } from 'vue-draggable-plus'
import { defaultMenu, groupSidebarItems, sectionKey } from '@/utils/sidebarMenu'
import type { MenuLink, MenuSection } from '@/utils/sidebarMenu'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { accessIdentity } from '@/accessSession'
import { provideNavigationMenu } from '@/composables/useNavigationMenu'
import MenuOrderView from './MenuOrderView.vue'
import MainSidebar from './MainSidebar.vue'

const sermonAccess = vi.hoisted(() => ({ allowed: false }))
const { get, put, remove } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), remove: vi.fn() }))
vi.mock('@/axios', () => ({ axios: { get, put, delete: remove } }))
vi.mock('@/accessSession', () => ({
  accessIdentity: ref({ user: { id: 1 } }),
  canOpenRoute: (name: string) => name !== 'users-and-access' && (name !== 'sermons' || sermonAccess.allowed),
}))
vi.mock('vue-router', () => ({ useRoute: () => ({ name: 'menu-order', path: '/settings/menu', params: {} }) }))
vi.mock('@/composables/useSidebar', () => ({ useSidebar: () => ({ isOpen: ref(false), close: vi.fn() }) }))
vi.mock('@/imageUtils', () => ({ getFullImageUrl: () => '/logo.png' }))

const PATH = '/navigation/menu-order'
const sections = [
  { key: 'services', links: ['sermons', 'services', 'bible-reading'] },
  { key: 'ministry-90', links: ['ministry-90-roster'] },
  { key: 'dashboard', links: [] },
]
const pins = [{ id: 4, name: 'Scripture Team', groups: [{ id: 2 }], roster: true }]
beforeEach(() => {
  sermonAccess.allowed = false
  vi.resetAllMocks()
  get.mockImplementation(async (url: string) => ({ data: url === PATH ? { sections } : pins }))
  put.mockImplementation(async (_path, payload) => ({ data: payload }))
  remove.mockResolvedValue({ data: { sections: [] } })
})
function render() {
  const Host = defineComponent({ setup() { provideNavigationMenu(); return () => [h(MainSidebar), h(MenuOrderView)] } })
  return mount(Host, { global: { stubs: { RouterLink: RouterLinkStub, MinistryIcon: true } } })
}
function button(wrapper: ReturnType<typeof render>, label: string) {
  return wrapper.get(`button[aria-label="${label}"]`)
}
function clickText(wrapper: ReturnType<typeof render>, label: string) {
  return wrapper.findAll('main button').find(b => b.text() === label)!.trigger('click')
}
function firstInSidebar(view: ReturnType<typeof render>) {
  return view.get('[aria-label="Main navigation"] ul > li:first-child').text()
}
function firstInChurch(view: ReturnType<typeof render>) {
  const church = view.findAll('.sidebar-group').find(group => group.get('h2').text() === 'Church')
  return church!.get('ul.tree > li').text()
}
function namesInSection(view: ReturnType<typeof render>, key: string) {
  return view.findAll(`#menu-links-${key} > li > div > span, #menu-links-${key} > li > span`).map(li => li.text())
}

it('reorders sections and their own links on save, preserving invisible saved keys without exposing them', async () => {
  const view = render()
  await flushPromises()
  expect(firstInSidebar(view)).toBe('Dashboard')
  expect(firstInChurch(view)).toBe('Services')
  expect(view.get('main').text()).not.toContain('Users & Access')
  expect(namesInSection(view, 'services')).not.toContain('Sermons')
  expect(namesInSection(view, 'settings')).toEqual(['Church details', 'Integrations', 'People custom fields', 'Flow defaults', 'Menu order'])
  expect(namesInSection(view, 'people')).toContain('People Flows')
  expect(namesInSection(view, 'events')).toEqual(['Calendar', 'Event list', 'Venues', 'Event types'])
  await clickText(view, 'Services2 links')
  await button(view, 'Move Services down').trigger('click')
  await button(view, 'Move Service templates in Services up').trigger('click')
  expect(firstInSidebar(view)).toBe('Dashboard')
  expect(firstInChurch(view)).toBe('Services')
  expect(put).not.toHaveBeenCalled()
  expect(namesInSection(view, 'services').slice(0, 2)).toEqual(['Service templates', 'All Services'])
  await clickText(view, 'Save order')
  await flushPromises()
  expect(firstInSidebar(view)).toBe('Dashboard')
  const saved = put.mock.calls[0]![1].sections
  expect(saved.findIndex((s: { key: string }) => s.key === 'dashboard')).toBeLessThan(saved.findIndex((s: { key: string }) => s.key === 'services'))
  expect(saved.find((s: { key: string }) => s.key === 'services').links).toEqual(['sermons', 'named-service-templates', 'bible-reading', 'services'])
  expect(saved.some((s: { key: string }) => s.key === 'ministry-90')).toBe(true)
  expect(saved.some((s: { key: string }) => s.key === 'ministry-4')).toBe(true)
  view.unmount()
})

it('keeps the sidebar unchanged on save failure and restores defaults only after saving', async () => {
  const view = render()
  await flushPromises()
  await button(view, 'Move Services down').trigger('click')
  put.mockRejectedValueOnce(new Error('offline'))
  await clickText(view, 'Save order')
  await flushPromises()
  expect(view.get('[role="alert"]').text()).toContain('Your changes are still here')
  expect(firstInSidebar(view)).toBe('Dashboard')
  expect(firstInChurch(view)).toBe('Services')
  await clickText(view, 'Restore default')
  expect(remove).not.toHaveBeenCalled()
  expect(firstInSidebar(view)).toBe('Dashboard')
  expect(firstInChurch(view)).toBe('Services')
  await clickText(view, 'Save order')
  await flushPromises()
  expect(remove.mock.calls[0]![0]).toBe(PATH)
  expect(firstInSidebar(view)).toBe('Dashboard')
  view.unmount()
})

it('ignores stale saved order from a previous account after switching', async () => {
  let resolve: (data: { data: { sections: typeof sections } }) => void = () => {}
  get.mockImplementationOnce(async () => ({ data: pins }))
    .mockImplementationOnce(() => new Promise(r => { resolve = r }))
    .mockImplementation(async (url: string) => ({ data: url === PATH ? { sections: [] } : [] }))
  const view = render()
  accessIdentity.value = { user: { id: 2 } } as typeof accessIdentity.value
  await flushPromises()
  resolve({ data: { sections } })
  await flushPromises()
  expect(firstInSidebar(view)).toBe('Dashboard')
  expect(view.get('main').text()).not.toContain('Scripture Team')
  view.unmount()
})

it('keeps a pinned ministry’s order when its name changes and does not move its links to another parent', async () => {
  const renamed = { ...pins[0]!, name: 'Renamed Reading Team' }
  get.mockImplementation(async (url: string) => ({ data: url === PATH
    ? { sections: [{ key: 'ministry-4', links: ['ministry-4-roster'], pinned: true }] }
    : [renamed] }))
  const view = render()
  await flushPromises()
  expect(firstInSidebar(view)).toBe('Dashboard')
  expect(firstInChurch(view)).toBe('Renamed Reading Team')
  await clickText(view, 'Ministries4 links')
  expect(namesInSection(view, 'ministry-4')).toEqual(['Roster', 'Groups'])
  expect(namesInSection(view, 'services')).not.toContain('Roster')
  await button(view, 'Move Renamed Reading Team up').trigger('click')
  expect(put).not.toHaveBeenCalled()
  expect(view.findAll('main button').find(item => item.text() === 'Save order')!.attributes()).toHaveProperty('disabled')
  view.unmount()
})

it('only shows Notification rules after capability is confirmed for the current account', async () => {
  let first: ((value: object) => void) | undefined
  const original = accessIdentity.value
  accessIdentity.value = { ...original!, user: { ...original!.user, id: 1 } }
  get.mockImplementation((url: string) => {
    if (url === '/notification-rules') {
      if (accessIdentity.value?.user.id === 1) return new Promise(resolve => { first = resolve })
      return Promise.resolve({ data: { canManage: true } })
    }
    return Promise.resolve({ data: url === PATH ? { sections } : pins })
  })
  const view = render()
  await flushPromises()
  expect(namesInSection(view, 'settings')).not.toContain('Notification rules')
  accessIdentity.value = { ...original!, user: { ...original!.user, id: 2 } }
  await flushPromises()
  expect(namesInSection(view, 'settings')).toContain('Notification rules')
  first?.({ data: { canManage: false } })
  await flushPromises()
  expect(namesInSection(view, 'settings')).toContain('Notification rules')
  expect(get).toHaveBeenCalledWith('/notification-rules', expect.objectContaining({
    params: { capability_only: true },
  }))
  accessIdentity.value = original
  view.unmount()
})

it('drafts multi-position drops on separate section and link lists, then saves the result', async () => {
  const view = render()
  await flushPromises()
  await clickText(view, 'People4 links')
  const top = view.getComponent<typeof VueDraggable>('ol[aria-label="Church menu sections"]')
  const people = view.getComponent<typeof VueDraggable>('#menu-links-people')
  expect(top.props('handle')).toBe('.section-handle')
  expect(people.props('handle')).toBe('.link-handle')
  const rows = top.props('modelValue') as MenuSection[]
  const personIndex = rows.findIndex(row => row.name === 'People')
  const reordered = [...rows]
  reordered.unshift(...reordered.splice(personIndex, 1))
  top.vm.$emit('update:modelValue', reordered)
  await flushPromises()
  const links = people.props('modelValue') as MenuLink[]
  people.vm.$emit('update:modelValue', [...links.slice(1), links[0]])
  await flushPromises()
  expect(namesInSection(view, 'people')).toEqual(['People Flows', 'Address map', 'Households', 'All people'])
  expect(namesInSection(view, 'services')).toEqual(['All Services', 'Service templates'])
  expect(firstInSidebar(view)).toBe('Dashboard')
  expect(firstInChurch(view)).toBe('Services')
  expect(put).not.toHaveBeenCalled()
  await clickText(view, 'Save order')
  await flushPromises()
  expect(firstInSidebar(view)).toBe('Dashboard')
  expect(firstInChurch(view)).toBe('People')
  const saved = put.mock.calls[0]![1].sections as { key: string; links: string[] }[]
  expect(saved.find(section => section.key === 'people')).toEqual({
    key: 'people', links: ['people-flows', 'people-address-map', 'households', 'people'],
  })
  expect(saved.findIndex(section => section.key === 'dashboard')).toBeLessThan(saved.findIndex(section => section.key === 'people'))
  view.unmount()
})

it('discards a drop and disables dragging while saving', async () => {
  const view = render()
  await flushPromises()
  const top = view.getComponent<typeof VueDraggable>('ol[aria-label="Church menu sections"]')
  const rows = top.props('modelValue') as MenuSection[]
  top.vm.$emit('update:modelValue', [...rows].reverse())
  await flushPromises()
  await clickText(view, 'Discard')
  expect(top.props('modelValue')).toEqual(rows)
  expect(put).not.toHaveBeenCalled()
  let finish: () => void
  put.mockImplementationOnce((_path, payload) => new Promise(resolve => {
    finish = () => resolve({ data: payload })
  }))
  await button(view, 'Move Services down').trigger('click')
  await clickText(view, 'Save order')
  expect(top.props('disabled')).toBe(true)
  expect(view.getComponent<typeof VueDraggable>('#menu-links-people').props('disabled')).toBe(true)
  finish!()
  await flushPromises()
  expect(top.props('disabled')).toBe(false)
  view.unmount()
})

it('recovers a failed rules check on focus after bounded automatic retries and stops once confirmed', async () => {
  vi.useFakeTimers()
  const probe = vi.fn().mockRejectedValueOnce(Error('timeout')).mockRejectedValueOnce(Error('timeout'))
    .mockRejectedValueOnce(Error('timeout')).mockResolvedValue({ data: { canManage: true } })
  get.mockImplementation((url: string) => url === '/notification-rules' ? probe() : Promise.resolve({ data: url === PATH ? { sections } : pins }))
  const view = render()
  try {
    await flushPromises()
    expect(namesInSection(view, 'settings')).not.toContain('Notification rules')
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    expect(probe).toHaveBeenCalledTimes(3)
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(namesInSection(view, 'settings')).toContain('Notification rules')
    window.dispatchEvent(new Event('focus'))
    expect(probe).toHaveBeenCalledTimes(4)
  } finally {
    view.unmount()
    vi.useRealTimers()
  }
})

it('reorders ministry children and third-level features and saves their separate positions', async () => {
  const view = render()
  await flushPromises()
  await clickText(view, 'Ministries4 links')
  await button(view, 'Move Scripture Team in Ministries up').trigger('click')
  await button(view, 'Move Roster in Scripture Team up').trigger('click')
  await clickText(view, 'Save order')
  await flushPromises()
  const saved = put.mock.calls[0]![1].sections
  expect(saved.find((s: any) => s.key === 'ministries').links).toEqual(['ministry-rosters', 'ministries', 'ministry-4', 'groups'])
  expect(saved.find((s: any) => s.key === 'ministry-4').links).toEqual(['ministry-4-roster', 'ministry-4-groups'])
  view.unmount()
})

it.each([true,false])('keeps sermons reachable with a visible preaching ministry %s', async visible => {
  sermonAccess.allowed = true
  get.mockImplementation(async url => ({data: url === PATH ? { sections } : visible
    ? [{id:12, name:'Pulpit team', ministryType:'preaching', overview:true, groups:[]}]
    : []}))
  let navigation!: ReturnType<typeof provideNavigationMenu>
  const view = mount(defineComponent({setup() { navigation = provideNavigationMenu(); return () => null }}))
  await flushPromises()
  const menu = navigation.visibleMenu.value
  const links = menu.find(item => item.key === 'ministries')!.subMenu!
  const parent = links.find(link => link.ministryId === 12)
  expect((visible ? parent!.subMenu! : links).some(link => link.to.name === 'sermons')).toBe(true)
  expect(links.some(link => link.to.name === 'sermons')).toBe(!visible)
  expect(menu.find(item => item.key === 'services')?.subMenu?.some(link => link.to.name === 'sermons')).toBe(false)
  view.unmount()
})

it('groups the default sidebar and omits sections with no visible links', () => {
  const groups = groupSidebarItems(defaultMenu)
  expect(groups.map(group => group.label)).toEqual(['Personal', 'Church', 'Administration'])
  expect(groups[0]!.items.map(sectionKey)).toEqual(['dashboard','my-tasks','my-assignments'])
  expect(groups[2]!.items.map(sectionKey)).toEqual(['settings','website'])
  expect(groupSidebarItems([])).toEqual([])
  expect(groupSidebarItems(groups[1]!.items).map(group => group.label)).toEqual(['Church'])
})

it('keeps menu-order moves inside Personal, Church and Administration', async () => {
  const view = render()
  await flushPromises()
  expect(view.findAll('main h2').map(heading => heading.text())).toEqual(['Personal', 'Church', 'Administration'])
  expect(view.get('ol[aria-label="Personal menu sections"]').text()).toContain('Dashboard')
  expect(view.get('ol[aria-label="Church menu sections"]').text()).toContain('Services')
  expect(view.get('ol[aria-label="Administration menu sections"]').text()).toContain('Settings')
  expect(button(view, 'Move Dashboard up').attributes('aria-disabled')).toBe('true')
  expect(button(view, 'Move Services up').attributes('aria-disabled')).toBe('true')
  await button(view, 'Move Dashboard down').trigger('click')
  await button(view, 'Move Services down').trigger('click')
  const names = (label: string) => view.get(`ol[aria-label="${label} menu sections"]`).findAll(':scope > li').map(row => row.get('span.font-semibold').text())
  expect(names('Personal').slice(0, 2)).toEqual(['My Tasks', 'Dashboard'])
  expect(names('Church')[0]).not.toBe('Services')
  expect(names('Church')).toContain('Services')
  expect(firstInSidebar(view)).toBe('Dashboard')
  view.unmount()
})

it('keeps Personal first, then Church, then Administration, even when a pin or custom order comes first', () => {
  const pin = { name: 'Hospitality', key: 'ministry-1', shortcut: true, svgIcon: '' }
  const services = defaultMenu.find(item => sectionKey(item) === 'services')!
  const items = [pin, defaultMenu[0]!, services, defaultMenu.find(item => sectionKey(item) === 'settings')!]
  const groups = groupSidebarItems(items)
  expect(groups.map(group => group.label)).toEqual(['Personal', 'Church', 'Administration'])
  expect(groups[0]!.items.map(sectionKey)).toEqual(['dashboard'])
  expect(groups[1]!.items.map(item => item.name)).toEqual(['Hospitality', 'Services'])
  expect(groups[2]!.items.map(sectionKey)).toEqual(['settings'])
  expect(new Set(groups.map(group => group.id)).size).toBe(3)
})
