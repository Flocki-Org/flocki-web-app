import { mount, flushPromises, RouterLinkStub } from '@vue/test-utils'
import { it, expect, vi } from 'vitest'
import EventStaffing from './EventStaffing.vue'
import { axios } from '@/axios'
vi.mock('@/axios', () => ({ axios: { get: vi.fn(), put: vi.fn() } }))
it('shows names and defaults a staffing change to this occurrence', async () => {
  const duty = { label: 'Piano', assigned: 1, confirmed: 0, needs_cover: true, needed: 1, names: ['James'] }
  const data = [{ id: 2, name: 'Worship', editable: true, duties: [duty] }]
  vi.mocked(axios.get).mockResolvedValue({ data })
  vi.mocked(axios.put).mockResolvedValue({ data })
  const view = mount(EventStaffing, {
    props: { series: 4, day: '2027-01-10', date: '2027-01-11' },
    global: { stubs: { RouterLink: RouterLinkStub } },
  })
  const details = view.get('details')
  ;(details.element as HTMLDetailsElement).open = true
  await details.trigger('toggle')
  await flushPromises()
  expect(view.text()).toContain('James')
  expect(view.text()).toContain('Needs cover')
  await view.get('button').trigger('click')
  await view.get('input').setValue('2')
  await view.get('form').trigger('submit')
  expect(axios.put).toHaveBeenCalledWith('/ministry-rosters/2/events/4/2027-01-10/staffing', {
    scope: 'date',
    duty: 'Piano',
    count: 2,
  })
})
