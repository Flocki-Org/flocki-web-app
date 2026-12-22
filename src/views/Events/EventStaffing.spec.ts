import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils'
import { it, expect, vi } from 'vitest'
import EventStaffing from './EventStaffing.vue'
import { axios } from '@/axios'
vi.mock('@/axios', () => ({ axios: { get: vi.fn(), put: vi.fn() } }))
const props = { series: 4, day: '2027-01-10', date: '2027-01-11' }
const global = { stubs: { RouterLink: RouterLinkStub } }
it('shows actual positions and highlights the duty that needs cover', async () => {
  vi.mocked(axios.get).mockResolvedValue({
    data: [
      {
        id: 2,
        name: 'Worship',
        editable: true,
        state: 'cover',
        duties: [
          { label: 'Piano', assigned: 1, confirmed: 0, needsCover: true, needed: 1, names: ['James'] },
        ],
      },
    ],
  })
  const view = mount(EventStaffing, { props, global })
  await flushPromises()
  expect(view.text()).toContain('James')
  expect(view.text()).toContain('Needs cover')
  expect(view.get('details').attributes('open')).toBeDefined()
  expect(view.find('button').exists()).toBe(false)
  expect(view.getComponent(RouterLinkStub).props('to')).toMatchObject({ query: {
    start: props.date,
    day: props.day,
    series: '4',
  } })
})
it('skips and restores only this occurrence, keeping read-only ministries visible', async () => {
  const row = { id: 2, name: 'Worship', editable: true, state: 'unassigned', duties: [] }
  const guest = { ...row, id: 3, name: 'Hosts', editable: false }
  vi.mocked(axios.get).mockResolvedValue({ data: [row, guest] })
  vi.mocked(axios.put)
    .mockResolvedValueOnce({ data: [{ ...row, state: 'not_required' }, guest] })
    .mockResolvedValueOnce({ data: [row, guest] })
  const view = mount(EventStaffing, { props, global })
  await flushPromises()
  expect(view.findAll('button')).toHaveLength(1)
  await view.get('button').trigger('click')
  await flushPromises()
  expect(axios.put).toHaveBeenCalledWith('/ministry-rosters/2/events/4/2027-01-10/participation', {
    required: false,
  })
  expect(view.get('button').text()).toContain('Restore')
  await view.get('button').trigger('click')
  await flushPromises()
  expect(axios.put).toHaveBeenLastCalledWith('/ministry-rosters/2/events/4/2027-01-10/participation', {
    required: true,
  })
})

it('counts positions with optional replies as staffed without marking them confirmed', async () => {
  vi.mocked(axios.get).mockResolvedValue({ data: [{
    id: 2, name: 'Welcome', state: 'rostered', editable: true,
    duties: [
      { label: 'Door', assigned: 1, confirmed: 0, optional: 1, needed: 1, names: ['Jordan'] },
      { label: 'Coffee', assigned: 1, confirmed: 1, optional: 0, needed: 1, names: ['Eli'] },
    ],
  }] })
  const view = mount(EventStaffing, { props, global })
  await flushPromises()
  expect(view.text()).toContain('1 of 1 ministry staffed')
  expect(view.text()).toContain('Rostered')
  expect(view.get('details').attributes('open')).toBeUndefined()
  expect(view.get('summary').text()).toContain('1 of 1 confirmed · 1 optional')
  expect(view.text()).toContain('Reply optional')
  expect(view.text()).not.toMatch(/Awaiting confirmation|Needs cover|Invitation failed|0 of 1/)
})
