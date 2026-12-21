import { mapsApi, normalizeMap, type AddressMapData } from '@/api/maps'
import { axios } from '@/axios'
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import { setAccessIdentity } from '@/accessSession'
import MemberMapsView from './MemberMapsView.vue'

vi.mock('@/axios', () => ({
  axios: {
    get: vi.fn(async (url: string) => {
      if (url === '/member-maps') return { data: { ministries: [{ id: 1, name: 'Bible Study' }], groups: [{ id: 4, name: 'Cedar' }] } }
      if (url === '/member-maps/people') return { data: {
        name: 'People', precision: 'exact',
        people: [{ latitude: -26.1, longitude: 28.04, names: ['Ann Bee', 'Cal Bee'] }],
        venues: [{ id: 1, name: 'Church', latitude: -26.2, longitude: 28.05 }],
        unplacedPeople: [{ name: 'No Pin' }],
      } }
      if (url === '/member-maps/ministries/1') return { data: {
        name: 'Bible Study',
        unplaced: 1,
        areas: [{ south: -26.1, west: 28.0, precision: 'area', members: ['Ann Bee'] }],
      } }
      return { data: [] }
    }),
  },
}))

vi.mock('@/api/maps', async () => {
  const actual = await vi.importActual<typeof import('@/api/maps')>('@/api/maps')
  return {
    ...actual,
    mapsApi: {
      load: vi.fn(async (path: string) => actual.normalizeMap(
        path === 'people'
          ? {
              name: 'People', precision: 'exact',
              people: [{ latitude: -26.1, longitude: 28.04, names: ['Ann Bee', 'Cal Bee'] }],
              venues: [{ id: 1, name: 'Church', latitude: -26.2, longitude: 28.05 }],
              unplacedPeople: [{ name: 'No Pin' }],
            }
          : {
              name: 'Bible Study',
              precision: 'area',
              people: [],
              unplaced: 1,
              areas: [{ south: -26.1, west: 28.0, precision: 'area', members: ['Ann Bee'] }],
              venues: [{ id: 1, name: 'Church', latitude: -26.2, longitude: 28.05, home: false }],
              venueAreas: [{ south: -26.12, west: 28.11, names: ['Private home'] }],
              unplacedPeople: [{ name: 'No Pin' }],
            },
      )),
    },
  }
})

afterEach(() => setAccessIdentity(null))

async function mountMap(path: string, name: string) {
  const empty = { template: '<div />' }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { name: 'people-address-map', path: '/people/address-map', component: MemberMapsView },
    { name: 'ministry-address-map', path: '/ministries/:ministryId/address-map/:groupId?', component: MemberMapsView },
    { name: 'member-maps', path: '/member-maps', component: empty },
  ] })
  await router.push(path)
  const view = mount(MemberMapsView, {
    global: {
      plugins: [router],
      provide: { axios: { get: vi.fn(async () => ({ data: [] })) } },
      stubs: { MemberPinMap: { template: '<div>Exact pins</div>' }, MemberAreaMap: { template: '<div>Approximate areas</div>' }, PeopleDirectoryControls: { template: '<div>Directory filters</div>' } },
    },
  })
  await flushPromises()
  return view
}

it('shows directory filters, shared exact pins and a named unplaced list on the People map', async () => {
  setAccessIdentity({
    user: { id: 1, firstName: 'Pat', lastName: 'Smith', email: 'pat@example.org' },
    grants: [{ permission: 'addresses.view', scope: 'global' }], roles: [], superadmin: false,
  })
  const view = await mountMap('/people/address-map', 'people-address-map')
  expect(view.text()).toContain('Directory filters')
  expect(view.text()).toContain('Exact pins')
  expect(view.text()).toContain('No Pin')
  expect(view.text()).toContain('Show venues and the church')
  view.unmount()
})

it('keeps approximate areas on a ministry map when the viewer cannot see addresses', async () => {
  setAccessIdentity({
    user: { id: 1, firstName: 'Pat', lastName: 'Smith', email: 'pat@example.org' },
    grants: [{ permission: 'departments.view', scope: 'global' }], roles: [], superadmin: false,
  })
  const view = await mountMap('/ministries/1/address-map', 'ministry-address-map')
  expect(view.text()).toContain('Ministry or group')
  expect(view.text()).toContain('Approximate areas')
  expect(view.text()).toContain('Exact pins')
  expect(view.text()).toContain('Approximate home venues')
  expect(view.text()).toContain('No Pin')
  view.unmount()
})

it('keeps the map and choices mounted while switching groups and ignores late results', async () => {
  const view = await mountMap('/ministries/1/address-map', 'ministry-address-map')
  const select = view.get('select')
  const initialMap = view.get('.map-content > div').element
  const calls = vi.mocked(axios.get).mock.calls.length
  let resolve!: (data: AddressMapData) => void
  vi.mocked(mapsApi.load).mockImplementationOnce(() => new Promise(done => { resolve = done }))
  await select.setValue('groups/4')
  await flushPromises()
  expect(view.text()).toContain('Updating map')
  expect(view.get('select').element).toBe(select.element)
  expect(view.get('.map-content > div').element).toBe(initialMap)
  expect(mapsApi.load).toHaveBeenLastCalledWith('ministries/1', expect.objectContaining({ group_id: '4' }), expect.any(AbortSignal))
  await select.setValue('ministries/1')
  await flushPromises()
  resolve(normalizeMap({ unplacedPeople: ['Stale result'] }))
  await flushPromises()
  expect(view.text()).not.toContain('Stale result')
  expect(view.get('.map-content > div').element).toBe(initialMap)
  expect(vi.mocked(axios.get).mock.calls).toHaveLength(calls)
  vi.mocked(mapsApi.load).mockRejectedValueOnce({ response: { status: 403 } })
  await select.setValue('groups/4')
  await flushPromises()
  expect(view.get('[role=alert]').text()).toContain('does not have access')
  expect(view.text()).not.toContain('Approximate areas')
  expect(view.text()).not.toContain('No Pin')
  view.unmount()
})
