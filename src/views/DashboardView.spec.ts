import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import DashboardView from './DashboardView.vue'
import { setAccessIdentity, type AccessIdentity } from "@/accessSession"
import { eventsApi } from "@/api/events"
import { afterEach } from "vitest"
vi.mock("@/api/events", () => ({ eventsApi: { occurrences: vi.fn(async () => []), upcomingServices: vi.fn(async () => []), songUsage: vi.fn(async () => []) } }))
function signIn(permissions: string[], extra: Partial<AccessIdentity> = {}) {
  setAccessIdentity({ user: { id: 4, firstName: "Alex", lastName: "Test", email: "a@example.org" }, roles: [], superadmin: false, grants: permissions.map(permission => ({ permission, scope: "global" })), ...extra })
}
function dashboardGet(get: (...args: any[]) => any) {
  return (url: string, ...args: unknown[]) => {
    if (url === '/my-tasks') return Promise.resolve({data:{flowTasks:[],ministryTasks:[]}})
    if (url === '/ministry-rosters/dashboard/declines') return Promise.resolve({data:{count:0}})
    return get(url,...args)
  }
}
afterEach(() => { setAccessIdentity(null); vi.clearAllMocks() })
it('does not fetch restricted data and preserves the chosen layout when reset fails', async () => {
  signIn(["services.view", "services.edit"])
  const widgets = [{ id: 'this_week', visible: false }, { id: 'services_to_plan', visible: true }]
  const layout = { customised: true, widgets, catalogue: [{ id: 'this_week', label: 'This week' }, { id: 'services_to_plan', label: 'Plans to finish' }] }
  const get = vi.fn().mockResolvedValue({ data: layout })
  const reset = vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({ data: { widgets: [{ id: 'this_week', visible: true }] } })
  const view = mount(DashboardView, { global: { provide: { axios: { get: dashboardGet(get), delete: reset } },
    stubs: { PersonAvatar: true, UserProfilePopup: true, RouterLink: true } } })
  const button = (label: string) => view.findAll('button').find(item => item.text() === label)!
  await flushPromises()
  expect(get.mock.calls).toEqual([['/dashboard/layout']])
  expect(view.findAll('h2').map(h => h.text())).toEqual(['Plans to finish'])
  await button('Arrange').trigger('click')
  await button('Show').trigger('click')
  await button('Cancel').trigger('click')
  expect(view.findAll('h2').map(h => h.text())).toEqual(['Plans to finish'])
  await button('Arrange').trigger('click')
  await button('Reset').trigger('click')
  await flushPromises()
  expect(view.text()).toContain("Couldn't reset the layout.")
  expect(view.findAll('h2').map(h => h.text())).toEqual(['This week', 'Plans to finish'])
  await button('Reset').trigger('click')
  await flushPromises()
  expect(view.findAll('h2').map(h => h.text())).toEqual(['Upcoming events'])
  expect(view.text()).toContain('Default layout')
  expect(view.text()).not.toContain("Couldn't reset the layout.")
})

const layoutFor = (...ids: string[]) => ({
  catalogue: ids.map(id => ({ id, label: id })),
  widgets: ids.map(id => ({ id, visible: true })),
  customised: true,
})
function render(get: (...args: any[]) => any, put = vi.fn()) {
  return mount(DashboardView, { global: {
    provide: { axios: { get: dashboardGet(get), put } },
    stubs: { PersonAvatar: true, UserProfilePopup: true, RouterLink: { template: '<a><slot/></a>' } },
  } })
}
it('limits a roster coordinator to services in scope and keeps private cards out of Arrange', async () => {
  signIn([], { grants: [{ permission: 'services.view', scope: 'team' }], rosterMinistryIds: [7] })
  const data = layoutFor('people_overview', 'birthdays', 'this_week', 'services_to_plan', 'top_songs', 'unknown')
  const get = vi.fn().mockResolvedValue({ data })
  const view = render(get)
  await flushPromises()
  expect(view.text()).toContain('Ministry rosters')
  expect(view.text()).not.toContain('Plan services')
  expect(eventsApi.occurrences).toHaveBeenCalledWith(expect.objectContaining({ servicesOnly: true }))
  expect(eventsApi.upcomingServices).not.toHaveBeenCalled()
  expect(eventsApi.songUsage).not.toHaveBeenCalled()
  await view.get('button').trigger('click')
  expect(view.findAll('h2').map(h => h.text())).toEqual(['this_week'])
  expect(get.mock.calls).toEqual([['/dashboard/layout']])
  view.unmount()
})

it('fetches hidden cards only after saving and preserves inaccessible positions', async () => {
  signIn(['people.view'])
  const data = layoutFor('birthdays', 'top_songs', 'anniversaries')
  data.widgets.forEach(w => { w.visible = false })
  const get = vi.fn().mockResolvedValueOnce({ data }).mockResolvedValue({ data: [] })
  const put = vi.fn(async (_, body) => ({ data: body }))
  const view = render(get, put)
  await flushPromises()
  await view.get('button').trigger('click')
  await view.get('[aria-label="Move birthdays down"]').trigger('click')
  await view.get('[aria-label="Show birthdays"]').trigger('click')
  expect(get).toHaveBeenCalledTimes(1)
  await view.findAll('button').find(b => b.text() === 'Save layout')!.trigger('click')
  await flushPromises()
  expect(put.mock.calls[0][1].widgets.map((w: {id: string}) => w.id)).toEqual(['anniversaries', 'top_songs', 'birthdays'])
  expect(get.mock.calls.map(call => call[0])).toEqual(['/dashboard/layout', '/people/upcoming-birthdays'])
  view.unmount()
})

it('retries one failed source while leaving other cards available and deduplicates totals', async () => {
  signIn(['dashboard.view', 'people.view', 'groups.view'])
  const data = layoutFor('people_overview', 'groups_overview', 'birthdays')
  const get = vi.fn().mockResolvedValueOnce({ data }).mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({ data: [] }).mockResolvedValue({ data: { peopleTotal: 35, groupsActive: 4 } })
  const view = render(get)
  await flushPromises()
  expect(view.text()).toContain('No birthdays')
  await view.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('35 people')
  expect(view.text()).toContain('4 active groups')
  expect(get).toHaveBeenCalledTimes(4)
  view.unmount()
})

it('drops outstanding responses when grants are revoked and handles a user with no cards', async () => {
  signIn(['dashboard.view', 'people.view'], { canRecordAttendance: true })
  let finish!: (value: unknown) => void
  const get = vi.fn(async (url: string) => url === '/attendance/outstanding'
    ? new Promise(resolve => { finish = resolve })
    : { data: layoutFor('people_overview', 'groups_overview') })
  const view = render(get)
  await flushPromises()
  signIn([])
  finish({ data: [{ key: '1', title: 'Private meeting', date: '2026-12-20' }] })
  await flushPromises()
  expect(view.text()).not.toContain('Private meeting')
  expect(view.text()).not.toContain('Arrange')
  expect(view.text()).toContain('My tasks')
  expect(get.mock.calls.map(call => call[0])).not.toContain('/dashboard/summary')
  view.unmount()
})

it('measures each card independently and disconnects on unmount', async () => {
  signIn(['dashboard.view', 'people.view', 'groups.view'])
  const observe = vi.fn()
  const disconnect = vi.fn()
  let measure = () => {}
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { measure = callback }
    observe = observe
    disconnect = disconnect
  })
  try {
    const get = vi.fn().mockResolvedValueOnce({ data: layoutFor('people_overview', 'groups_overview') })
      .mockResolvedValue({ data: { peopleTotal: 35, groupsActive: 4 } })
    const view = render(get)
    await flushPromises()
    const grid = view.get('.dashboard-columns').element as HTMLElement
    grid.style.setProperty('--row-step', '4px')
    grid.style.columnGap = '16px'
    const cards = Array.from(grid.children) as HTMLElement[]
    expect(cards).toHaveLength(2)
    cards.forEach((card, i) => {
      expect(observe).toHaveBeenCalledWith(card, { box: 'border-box' })
      card.getBoundingClientRect = () => ({ height: i ? 100 : 301 } as DOMRect)
    })
    measure()
    expect(cards.map(card => card.style.getPropertyValue('--rows'))).toEqual(['80', '29'])
    view.unmount()
    expect(disconnect).toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('previews a pinned report and flags matches only after saving', async () => {
  signIn(['reports.view'])
  const layout = layoutFor()
  const get = vi.fn(async (path:string) => ({ data: path === '/reports'
    ? [{ id:7, title:'Weekly absences', available:true, definition:{dataset:'attendance'} }] : layout }))
  const post = vi.fn(async () => ({data:{columns:[],rows:[{key:1}],next_offset:null}}))
  const view = mount(DashboardView, {global:{
    provide:{axios:{get:dashboardGet(get),put:async()=>({data:layout}),post}},
    stubs:{RouterLink:{template:'<a><slot/></a>'}}
  }})
  await flushPromises()
  await view.get('button').trigger('click')
  await view.get('input[type=checkbox]').setValue(true)
  await view.findAll('input[type=checkbox]')[2].setValue(true)
  expect(post).not.toHaveBeenCalled()
  await view.findAll('button').find(b=>b.text()==='Save layout')!.trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Needs attention')
  expect(view.text()).toContain('Weekly absences')
  expect(post).toHaveBeenCalledTimes(1)
  view.unmount()
  localStorage.removeItem('flocki.dashboard.v1.4')
})

it('keeps both celebration sections visible and retries only the failed section', async () => {
  signIn(['people.view'])
  const get = vi.fn().mockResolvedValueOnce({data:layoutFor('birthdays','anniversaries')})
    .mockResolvedValueOnce({data:[]}).mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce({data:[]})
  const view = render(get)
  await flushPromises()
  expect(view.findAll('.celebration-section h3').map(h => h.text())).toEqual(['Birthdays','Anniversaries'])
  expect(view.text()).toContain('No birthdays')
  expect(view.text()).toContain("Couldn't load anniversaries")
  await view.get('[role=alert] button').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('No anniversaries')
  expect(get.mock.calls.map(call=>call[0])).toEqual(['/dashboard/layout','/people/upcoming-birthdays','/people/upcoming-anniversaries','/people/upcoming-anniversaries'])
  view.unmount()
})
